"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACOES_AVALIACAO = exports.COL_RODADAS = void 0;
exports.acoesAvaliacao = acoesAvaliacao;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const A = require("../shared/labAssistente");
const AV = require("../shared/labAvaliacao");
const P = require("../shared/labPerso");
const motor_1 = require("./motor");
const ia_1 = require("./ia");
const tarefasAcao_1 = require("./tarefasAcao");
exports.COL_RODADAS = 'labAvalRodadas';
const COL_CONVERSAS = 'labConversas';
const iso = (t) => ((t === null || t === void 0 ? void 0 : t.toDate) ? t.toDate().toISOString() : null);
const resumoDe = (d) => ({ id: d.id, nome: d.nome, criada_em: iso(d.criada_em), status: d.status, variante: d.variante, resumo: AV.resumoRodada(d.casos || []), otimizacao: d.otimizacao || null, de_otimizacao: d.de_otimizacao || null });
/** Chama os modelos em ordem (reserva) e devolve o texto; erro de IA vira mensagem para a tela. */
async function chamarLista(ctx, lista, finalidade, sistema, pedido, max_tokens) {
    for (let i = 0; i < lista.length; i++) {
        try {
            return await (0, motor_1.executarIA)(ctx.db, { orgId: ctx.orgId, uid: ctx.uid, nome: ctx.nome, finalidade, provedor: lista[i].provedor, modelo: lista[i].modelo, sistema, mensagens: [{ role: 'user', content: pedido }], max_tokens, json: true });
        }
        catch (e) {
            if (e instanceof ia_1.ErroIA && i < lista.length - 1)
                continue;
            throw e;
        }
    }
    throw new ia_1.ErroIA('Nenhum modelo configurado para esta tarefa.', false);
}
async function acoesAvaliacao(ctx, p) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l;
    const { db, orgId, uid, nome } = ctx;
    const cfgRef = db.collection('labConfig').doc(orgId);
    const rodadas = db.collection(exports.COL_RODADAS);
    const auditar = (action, details) => db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: firestore_1.FieldValue.serverTimestamp() });
    const rodadaDo = async (id) => {
        var _a;
        const s = /^[A-Za-z0-9]{1,40}$/.test(String(id !== null && id !== void 0 ? id : '')) ? await rodadas.doc(String(id)).get() : null;
        if (!(s === null || s === void 0 ? void 0 : s.exists) || ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId)
            throw new https_1.HttpsError('not-found', 'Rodada não encontrada.');
        return s;
    };
    // 6.81: a otimização (vários ciclos) tem a sua tarefa na barra; os ciclos de teste não abrem tarefa própria.
    const naBarraOtim = (id, d, o, extra) => (0, tarefasAcao_1.tarefaDaAcao)(db, `otim_${id}`, Object.assign({ organization_id: orgId, uid: String(o.por || d.uid), por: nome, tipo: 'otimizacao', nome: `Otimização das instruções: ${String(d.nome || '').slice(0, 60)}`, total: Math.max(1, Number(o.ciclos) || 1), feitos: Math.max(0, (o.candidatas || []).filter((c) => c.nota_media !== null).length - 1), abre: { tipo: 'avaliacao' } }, extra));
    if (p.action === 'aval_obter') {
        const [cfgSnap, snap] = await Promise.all([cfgRef.get(), rodadas.where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(10).get()]);
        const casos = AV.casosLimpos(((_b = (_a = cfgSnap.data()) === null || _a === void 0 ? void 0 : _a.avaliacao) === null || _b === void 0 ? void 0 : _b.casos) || []);
        // C4: o que o órgão tem para indicar na rota esperada (agentes, skills e pipelines).
        const pe = P.persoDe((_c = cfgSnap.data()) === null || _c === void 0 ? void 0 : _c.perso);
        const rotas = [...pe.agentes.map((x) => ({ id: x.id, nome: x.nome, tipo: 'Agente' })), ...pe.skills.map((x) => ({ id: x.id, nome: x.nome, tipo: 'Skill' })), ...pe.pipelines.map((x) => ({ id: x.id, nome: x.nome, tipo: 'Pipeline' }))];
        return { casos, rotas, nomes_docs: await ctx.nomesDocs([...new Set(casos.flatMap((c) => c.fontes))]), rodadas: snap.docs.map((d) => resumoDe(Object.assign({ id: d.id }, d.data()))) };
    }
    if (p.action === 'aval_casos_salvar') {
        const casos = AV.casosLimpos(p.casos);
        await cfgRef.set({ avaliacao: { casos, por: uid, em: firestore_1.FieldValue.serverTimestamp() } }, { merge: true });
        await auditar('LABORATORIO_AVALIACAO_CASOS_SALVOS', { casos: casos.length });
        return { success: true, casos };
    }
    if (p.action === 'aval_iniciar') {
        const [cfg, casos, catalogo] = await Promise.all([
            ctx.lerConfig(), cfgRef.get().then((s) => { var _a, _b; return AV.casosLimpos(((_b = (_a = s.data()) === null || _a === void 0 ? void 0 : _a.avaliacao) === null || _b === void 0 ? void 0 : _b.casos) || []); }),
            (0, motor_1.modelosDoOrgao)(db, orgId).then((ms) => new Set(ms.map((m) => `${m.provedor}::${m.id}`))),
        ]);
        if (!casos.length)
            throw new AV.InvalidoAvaliacao('Cadastre ao menos um caso antes de rodar a avaliação.');
        if (!A.pronto(cfg))
            throw new AV.InvalidoAvaliacao('Configure o assistente (orquestrador e redator) antes de avaliar.');
        const variante = AV.varianteLimpa(p.variante, catalogo);
        const emCurso = await rodadas.where('organization_id', '==', orgId).where('status', '==', 'rodando').limit(1).get();
        if (!emCurso.empty)
            throw new AV.InvalidoAvaliacao('Já há uma rodada em andamento. Continue ou espere ela terminar.');
        const ref = rodadas.doc();
        const rotulo = String(p.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80)
            || (variante.redator || variante.instrucoes !== null ? `Variante${variante.redator ? ` (${variante.redator.modelo})` : ''}${variante.instrucoes !== null ? ' com instruções novas' : ''}` : 'Configuração atual');
        await ref.set(Object.assign({ organization_id: orgId, uid, nome: rotulo, variante, redator_efetivo: variante.redator || cfg.modelos.redator[0] || null, instrucoes_base: (_d = variante.instrucoes) !== null && _d !== void 0 ? _d : cfg.identidade.instrucoes, status: 'rodando', esforco: A.ESFORCOS.includes(p.esforco) ? p.esforco : cfg.esforco_padrao, casos: casos.map((c) => ({ caso_id: c.id, pergunta: c.pergunta, esperado: c.esperado, fontes_esperadas: c.fontes, rota_esperada: c.rota, status: 'pendente', resposta: '', fontes: [], nota: null, problemas: [], recall: null, custo_brl: 0, ms: 0, erro: null })), criada_em: firestore_1.FieldValue.serverTimestamp(), pulso: firestore_1.FieldValue.serverTimestamp() }, (p.de_otimizacao ? { de_otimizacao: String(p.de_otimizacao).slice(0, 40) } : {})));
        if (!p.de_otimizacao)
            await (0, tarefasAcao_1.tarefaDaAcao)(db, `aval_${ref.id}`, { organization_id: orgId, uid, por: nome, tipo: 'avaliacao', nome: `Avaliação: ${rotulo}`, total: casos.length, feitos: 0, etapa: `Caso 1 de ${casos.length}`, abre: { tipo: 'avaliacao' }, nova: true });
        await auditar('LABORATORIO_AVALIACAO_INICIADA', { rodada: ref.id, casos: casos.length, redator: ((_e = variante.redator) === null || _e === void 0 ? void 0 : _e.modelo) || null, instrucoes_novas: variante.instrucoes !== null });
        return { rodada: ref.id, total: casos.length };
    }
    if (p.action === 'aval_rodar') {
        const s = await rodadaDo(p.rodada);
        // Reserva o próximo caso pendente (duas abas não rodam o mesmo).
        const i = await db.runTransaction(async (tx) => {
            const d = (await tx.get(s.ref)).data();
            if (d.status !== 'rodando')
                return -1;
            const k = d.casos.findIndex((c) => c.status === 'pendente');
            if (k < 0)
                return -1;
            const casos = [...d.casos];
            casos[k] = Object.assign(Object.assign({}, casos[k]), { status: 'rodando' });
            tx.update(s.ref, { casos, pulso: firestore_1.FieldValue.serverTimestamp() });
            return k;
        });
        if (i >= 0) {
            const d = s.data();
            const caso = d.casos[i];
            const conv = db.collection(COL_CONVERSAS).doc();
            const turno = conv.collection('turnos').doc();
            const inicio = Date.now();
            let resultado;
            try {
                await conv.set({ organization_id: orgId, uid, nome, titulo: 'Avaliação', avaliacao: s.id, fixada: false, anexos: [], turnos: 1, custo_brl: 0, projeto: null, texto_busca: '', status_turno: 'na_fila', turno_atual: turno.id, criada_em: firestore_1.FieldValue.serverTimestamp(), atualizada_em: firestore_1.FieldValue.serverTimestamp() });
                await turno.set({ pergunta: caso.pergunta, esforco: d.esforco, contexto: null, perfil: null, pipeline: null, modo: 'perguntar', propostas: [], status: 'na_fila', seq: 0, resposta: '', fontes: [], plano: [], custo_brl: 0, parar: false, avaliacao: { rodada: s.id, variante: d.variante }, criado_em: firestore_1.FieldValue.serverTimestamp() });
                await ctx.executarTurno(conv.id, turno.id, Date.now() + 420000);
                const t = (await turno.get()).data();
                const fontes = (t.fontes || []);
                resultado = { resposta: String(t.resposta || ''), fontes: fontes.map((f) => ({ n: f.n, doc_id: f.doc_id, titulo: f.titulo })), recall: AV.recallFontes(caso.fontes_esperadas, fontes), rota_usada: (t.rota || []), rota_acerto: AV.acertoRota(caso.rota_esperada, t.rota), custo_brl: Number(t.custo_brl) || 0, erro: t.status === 'concluido' ? null : String(t.erro || 'O turno não terminou.') };
                if (t.status === 'concluido') {
                    const cfg = await ctx.lerConfig();
                    const juiz = cfg.modelos.critico.length ? cfg.modelos.critico : cfg.modelos.orquestrador;
                    const r = await chamarLista(ctx, juiz, 'laboratorio:avaliacao', AV.SISTEMA_JUIZ, AV.pedidoJuiz({ pergunta: caso.pergunta, esperado: caso.esperado, resposta: String(t.resposta || '') }), 600);
                    const nota = A.lerNota(r.texto);
                    resultado = Object.assign(Object.assign({}, resultado), { custo_brl: resultado.custo_brl + r.custo_brl, nota: (_f = nota === null || nota === void 0 ? void 0 : nota.nota) !== null && _f !== void 0 ? _f : null, problemas: nota ? nota.problemas : ['O juiz não deu uma nota legível.'] });
                }
                else
                    resultado = Object.assign(Object.assign({}, resultado), { nota: 0, problemas: [resultado.erro] });
            }
            catch (e) {
                if (!(e instanceof ia_1.ErroIA || e instanceof motor_1.Recusa))
                    console.error('laboratorio: avaliação', s.id, e);
                const msg = e instanceof ia_1.ErroIA || e instanceof motor_1.Recusa ? e.message : 'Erro inesperado neste caso.';
                resultado = { nota: 0, problemas: [msg], erro: msg };
            }
            finally {
                await db.recursiveDelete(conv).catch((e) => console.error('laboratorio: apagar conversa de avaliação', conv.id, e));
            }
            await db.runTransaction(async (tx) => {
                const atual = (await tx.get(s.ref)).data();
                const casos = [...atual.casos];
                casos[i] = Object.assign(Object.assign(Object.assign({}, casos[i]), resultado), { status: resultado.erro ? 'erro' : 'concluido', ms: Date.now() - inicio });
                const fim = !casos.some((c) => c.status === 'pendente' || c.status === 'rodando');
                tx.update(s.ref, Object.assign({ casos, pulso: firestore_1.FieldValue.serverTimestamp() }, (fim ? { status: 'concluida', concluida_em: firestore_1.FieldValue.serverTimestamp() } : {})));
            });
        }
        const d = (await s.ref.get()).data();
        const restantes = d.status === 'rodando' ? d.casos.filter((c) => c.status === 'pendente').length : 0;
        // 6.68: o andamento da rodada também fica na barra "IA" de quem a iniciou.
        if (i >= 0 && !d.de_otimizacao) {
            const prontos = d.casos.filter((c) => c.status === 'concluido' || c.status === 'erro').length;
            await (0, tarefasAcao_1.tarefaDaAcao)(db, `aval_${s.id}`, Object.assign({ organization_id: orgId, uid: String(d.uid), por: nome, tipo: 'avaliacao', nome: `Avaliação: ${d.nome}`, total: d.casos.length, feitos: prontos, etapa: `Caso ${Math.min(prontos + 1, d.casos.length)} de ${d.casos.length}`, abre: { tipo: 'avaliacao' } }, (d.status === 'concluida' ? { fim: 'ok' } : {})));
        }
        if (!restantes && d.status === 'concluida' && i >= 0)
            await auditar('LABORATORIO_AVALIACAO_CONCLUIDA', Object.assign({ rodada: s.id }, AV.resumoRodada(d.casos)));
        return { restantes, rodada: Object.assign(Object.assign({}, resumoDe(Object.assign({ id: s.id }, d))), { casos: d.casos }) };
    }
    if (p.action === 'aval_ver') {
        const s = await rodadaDo(p.rodada);
        return { rodada: Object.assign(Object.assign({}, resumoDe(Object.assign({ id: s.id }, s.data()))), { casos: s.data().casos }) };
    }
    if (p.action === 'aval_parar') {
        const s = await rodadaDo(p.rodada);
        await s.ref.update({ status: 'parada', concluida_em: firestore_1.FieldValue.serverTimestamp() });
        const d = s.data();
        if (!d.de_otimizacao)
            await (0, tarefasAcao_1.tarefaDaAcao)(db, `aval_${s.id}`, { organization_id: orgId, uid: String(d.uid), por: nome, tipo: 'avaliacao', nome: `Avaliação: ${d.nome}`, total: d.casos.length, feitos: d.casos.filter((c) => c.status === 'concluido' || c.status === 'erro').length, abre: { tipo: 'avaliacao' }, fim: 'parada' });
        return { success: true };
    }
    // Otimização reflexiva: propõe instruções novas a partir dos casos com nota abaixo da mínima. Nada muda sem "Aplicar".
    if (p.action === 'aval_sugerir') {
        const s = await rodadaDo(p.rodada);
        const cfg = await ctx.lerConfig();
        const falhas = s.data().casos.filter((c) => { var _a; return c.status !== 'pendente' && ((_a = c.nota) !== null && _a !== void 0 ? _a : 0) < cfg.nota_minima; });
        if (!falhas.length)
            throw new AV.InvalidoAvaliacao(`Nenhum caso ficou abaixo da nota mínima (${cfg.nota_minima}): não há o que corrigir.`);
        const base = typeof ((_g = s.data().variante) === null || _g === void 0 ? void 0 : _g.instrucoes) === 'string' ? s.data().variante.instrucoes : cfg.identidade.instrucoes;
        const r = await (0, tarefasAcao_1.comTarefa)(db, 'sugerir', { organization_id: orgId, uid, por: nome, nome: `Instruções novas sugeridas: ${String(s.data().nome || '').slice(0, 60)}`, etapa: `A IA está lendo ${falhas.length} caso(s) abaixo da nota`, abre: { tipo: 'avaliacao' } }, () => chamarLista(ctx, cfg.modelos.redator, 'laboratorio:otimizador', AV.SISTEMA_OTIMIZADOR, AV.pedidoOtimizador(base, falhas), 3000));
        const o = AV.lerOtimizado(r.texto);
        if (!o)
            throw new AV.InvalidoAvaliacao('O modelo não devolveu as instruções no formato pedido. Tente de novo.');
        return Object.assign(Object.assign({}, o), { atuais: base, custo_brl: r.custo_brl, casos: falhas.length });
    }
    // B5: otimização iterativa a partir de uma rodada concluída. Cada ciclo: o otimizador reflete sobre os erros da melhor
    // candidata (com as tentativas anteriores), a candidata nova roda o conjunto inteiro e o juiz dá a nota. Para no teto
    // em reais, no número de ciclos ou quando todos os casos passam. Nada muda no assistente sem "Aplicar".
    if (p.action === 'aval_otimizar_iniciar') {
        const s = await rodadaDo(p.rodada);
        const d = s.data();
        if (d.de_otimizacao)
            throw new AV.InvalidoAvaliacao('Comece a otimização a partir de uma rodada normal, não de um ciclo de otimização.');
        if (d.status === 'rodando' || !AV.resumoRodada(d.casos).feitos)
            throw new AV.InvalidoAvaliacao('Espere a rodada terminar antes de otimizar.');
        const [emCurso, otimEmCurso, cfg] = await Promise.all([
            rodadas.where('organization_id', '==', orgId).where('status', '==', 'rodando').limit(1).get(),
            rodadas.where('organization_id', '==', orgId).where('otimizacao.status', '==', 'rodando').limit(1).get(),
            ctx.lerConfig(),
        ]);
        if (!emCurso.empty || !otimEmCurso.empty)
            throw new AV.InvalidoAvaliacao('Já há uma rodada ou otimização em andamento.');
        const { teto_brl, ciclos } = AV.otimLimpa(p);
        const r = AV.resumoRodada(d.casos);
        const instrucoes = typeof d.instrucoes_base === 'string' ? d.instrucoes_base : typeof ((_h = d.variante) === null || _h === void 0 ? void 0 : _h.instrucoes) === 'string' ? d.variante.instrucoes : cfg.identidade.instrucoes;
        const otimizacao = {
            status: 'rodando', teto_brl, ciclos, gasto_brl: 0, motivo: null, atual: null, por: uid, nota_minima: cfg.nota_minima,
            candidatas: [{ rodada: s.id, instrucoes, mudancas: [], nota_media: r.nota_media, recall_medio: r.recall_medio, custo_brl: r.custo_brl, custo_otimizador: 0 }],
        };
        await s.ref.update({ otimizacao, pulso: firestore_1.FieldValue.serverTimestamp() });
        await naBarraOtim(s.id, d, otimizacao, { nova: true });
        await auditar('LABORATORIO_OTIMIZACAO_INICIADA', { rodada: s.id, teto_brl, ciclos });
        return { otimizacao };
    }
    if (p.action === 'aval_otimizar_passo') {
        const s = await rodadaDo(p.rodada);
        const fim = async (motivo, extra = {}) => {
            var _a, _b;
            const o = Object.assign(Object.assign(Object.assign({}, (await s.ref.get()).data().otimizacao), extra), { status: 'concluida', motivo, atual: null });
            const melhor = AV.melhorCandidata(o.candidatas);
            // 6.80: antes e depois caso a caso da melhor versão, para a pessoa ver o que piorou antes de aplicar.
            if (melhor && melhor.rodada !== s.id)
                o.comparacao = AV.compararCasos(s.data().casos || [], ((_a = (await db.collection(exports.COL_RODADAS).doc(melhor.rodada).get()).data()) === null || _a === void 0 ? void 0 : _a.casos) || []);
            await s.ref.update({ otimizacao: o });
            await naBarraOtim(s.id, s.data(), o, motivo.startsWith('parou com erro') || motivo.startsWith('o modelo não') ? { fim: 'erro', motivo } : { fim: 'ok' });
            await auditar('LABORATORIO_OTIMIZACAO_CONCLUIDA', { rodada: s.id, motivo, ciclos: o.candidatas.length - 1, gasto_brl: o.gasto_brl, nota_base: o.candidatas[0].nota_media, nota_melhor: (_b = melhor === null || melhor === void 0 ? void 0 : melhor.nota_media) !== null && _b !== void 0 ? _b : null });
            return { otimizacao: o };
        };
        let o = s.data().otimizacao;
        if (!o || o.status !== 'rodando' || o.atual === 'gerando')
            return { otimizacao: o || null };
        await s.ref.update({ pulso: firestore_1.FieldValue.serverTimestamp() });
        // 1) Um caso da candidata em teste; terminada, entra a nota e o custo dela no gasto.
        if (o.atual) {
            const r = await acoesAvaliacao(ctx, { action: 'aval_rodar', rodada: o.atual });
            const k = o.candidatas.findIndex((c) => c.rodada === o.atual);
            const custoAgora = r.rodada.resumo.custo_brl;
            if (r.restantes > 0) {
                if (o.gasto_brl + custoAgora <= o.teto_brl) {
                    await naBarraOtim(s.id, s.data(), o, { etapa: `Ciclo ${o.candidatas.length - 1} de ${o.ciclos}: testando, faltam ${r.restantes} caso(s)` });
                    return { otimizacao: o, ciclo: r.rodada };
                }
                await db.collection(exports.COL_RODADAS).doc(o.atual).update({ status: 'parada', concluida_em: firestore_1.FieldValue.serverTimestamp() });
            }
            const candidatas = [...o.candidatas];
            candidatas[k] = Object.assign(Object.assign({}, candidatas[k]), { nota_media: r.rodada.status === 'concluida' && r.restantes === 0 ? r.rodada.resumo.nota_media : null, recall_medio: r.rodada.resumo.recall_medio, custo_brl: custoAgora });
            o = Object.assign(Object.assign({}, o), { candidatas, atual: null, gasto_brl: +(o.gasto_brl + custoAgora).toFixed(6) });
            await s.ref.update({ otimizacao: o });
            if (o.gasto_brl >= o.teto_brl)
                return fim(`chegou ao teto de R$ ${o.teto_brl.toFixed(2)}`);
            if (r.rodada.status === 'parada')
                return fim('o ciclo em teste foi parado');
        }
        // 2) Segue ou para; seguindo, reserva a geração (duas abas não geram duas candidatas).
        const melhor = AV.melhorCandidata(o.candidatas);
        if (!melhor)
            return fim('nenhuma rodada teve nota');
        const rodMelhor = (await db.collection(exports.COL_RODADAS).doc(melhor.rodada).get()).data();
        const falhas = rodMelhor.casos.filter((c) => { var _a; return c.status !== 'pendente' && ((_a = c.nota) !== null && _a !== void 0 ? _a : 0) < o.nota_minima; });
        const ultima = o.candidatas[o.candidatas.length - 1];
        const estimativa = Math.max(...o.candidatas.map((c) => c.custo_brl || 0)) + (ultima.custo_otimizador || 0);
        const motivo = AV.motivoFimOtim({ ciclos_feitos: o.candidatas.length - 1, ciclos: o.ciclos, gasto_brl: o.gasto_brl, teto_brl: o.teto_brl, estimativa_brl: estimativa, falhas_da_melhor: falhas.length });
        if (motivo)
            return fim(motivo);
        const reservou = await db.runTransaction(async (tx) => {
            const atual = (await tx.get(s.ref)).data().otimizacao;
            if (atual.status !== 'rodando' || atual.atual)
                return false;
            tx.update(s.ref, { 'otimizacao.atual': 'gerando' });
            return true;
        });
        if (reservou)
            await naBarraOtim(s.id, s.data(), o, { etapa: `Ciclo ${o.candidatas.length} de ${o.ciclos}: a IA está escrevendo instruções novas` });
        if (!reservou)
            return { otimizacao: (await s.ref.get()).data().otimizacao };
        try {
            const cfg = await ctx.lerConfig();
            const tentativas = o.candidatas.filter((c) => c.rodada !== melhor.rodada).map((c) => ({ instrucoes: c.instrucoes, nota: c.nota_media }));
            // 6.80: cada candidata segue um caminho; "combinar" junta a melhor com a segunda melhor, guiada pelos casos em
            // que a segunda ganha.
            const segunda = AV.melhorCandidata(o.candidatas.filter((c) => c.rodada !== melhor.rodada));
            const estrategia = AV.estrategiaDoCiclo(o.candidatas.length, !!segunda);
            let outra;
            if (estrategia === 'combinar' && segunda) {
                const casosSegunda = ((_j = (await db.collection(exports.COL_RODADAS).doc(segunda.rodada).get()).data()) === null || _j === void 0 ? void 0 : _j.casos) || [];
                const cmp = AV.compararCasos(rodMelhor.casos, casosSegunda);
                outra = { instrucoes: segunda.instrucoes, nota: segunda.nota_media, ganha_em: cmp.casos.filter((c) => c.depois > c.antes).map((c) => c.pergunta).slice(0, 5) };
            }
            const r = await chamarLista(ctx, cfg.modelos.redator, 'laboratorio:otimizador', AV.SISTEMA_OTIMIZADOR, AV.pedidoOtimizador(melhor.instrucoes, falhas, tentativas, { estrategia, outra }), 3000);
            o = Object.assign(Object.assign({}, o), { gasto_brl: +(o.gasto_brl + r.custo_brl).toFixed(6), atual: null });
            const nova = AV.lerOtimizado(r.texto);
            if (!nova)
                return fim('o modelo não devolveu instruções no formato pedido', { gasto_brl: o.gasto_brl });
            const base = s.data();
            const ini = await acoesAvaliacao(ctx, { action: 'aval_iniciar', esforco: base.esforco, nome: `Otimização de "${base.nome}": ciclo ${o.candidatas.length}`, variante: { instrucoes: nova.instrucoes, redator: ((_k = base.variante) === null || _k === void 0 ? void 0 : _k.redator) || null }, de_otimizacao: s.id });
            o = Object.assign(Object.assign({}, o), { atual: ini.rodada, candidatas: [...o.candidatas, { rodada: ini.rodada, instrucoes: nova.instrucoes, mudancas: nova.mudancas, estrategia, nota_media: null, recall_medio: null, custo_brl: 0, custo_otimizador: r.custo_brl }] });
            await s.ref.update({ otimizacao: o });
            return { otimizacao: o };
        }
        catch (e) {
            await s.ref.update({ 'otimizacao.atual': null });
            if (e instanceof ia_1.ErroIA || e instanceof motor_1.Recusa || e instanceof AV.InvalidoAvaliacao)
                return fim(`parou com erro: ${e.message}`);
            throw e;
        }
    }
    if (p.action === 'aval_otimizar_parar') {
        const s = await rodadaDo(p.rodada);
        const o = s.data().otimizacao;
        if (!o || o.status !== 'rodando')
            return { otimizacao: o || null };
        if (o.atual && o.atual !== 'gerando')
            await db.collection(exports.COL_RODADAS).doc(o.atual).update({ status: 'parada', concluida_em: firestore_1.FieldValue.serverTimestamp() });
        const otimizacao = Object.assign(Object.assign({}, o), { status: 'parada', motivo: 'parada por quem configura', atual: null });
        await s.ref.update({ otimizacao });
        await naBarraOtim(s.id, s.data(), otimizacao, { fim: 'parada' });
        await auditar('LABORATORIO_OTIMIZACAO_CONCLUIDA', { rodada: s.id, motivo: otimizacao.motivo, ciclos: o.candidatas.length - 1, gasto_brl: o.gasto_brl });
        return { otimizacao };
    }
    if (p.action === 'aval_aplicar') {
        const instrucoes = String((_l = p.instrucoes) !== null && _l !== void 0 ? _l : '').replace(/\r\n?/g, '\n').trim().slice(0, 6000);
        if (instrucoes.length < 20)
            throw new AV.InvalidoAvaliacao('Instruções curtas demais.');
        const antes = (await ctx.lerConfig()).identidade.instrucoes;
        await cfgRef.set({ assistente: { identidade: { instrucoes } } }, { merge: true });
        await auditar('LABORATORIO_AVALIACAO_INSTRUCOES_APLICADAS', { rodada: String(p.rodada || '') || null, antes: antes.slice(0, 500), depois: instrucoes.slice(0, 500) });
        return { success: true };
    }
    return undefined;
}
exports.ACOES_AVALIACAO = ['aval_obter', 'aval_casos_salvar', 'aval_iniciar', 'aval_rodar', 'aval_ver', 'aval_parar', 'aval_sugerir', 'aval_aplicar', 'aval_otimizar_iniciar', 'aval_otimizar_passo', 'aval_otimizar_parar'];
//# sourceMappingURL=avaliacao.js.map