"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACOES_AVALIACAO = exports.COL_RODADAS = void 0;
exports.acoesAvaliacao = acoesAvaliacao;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const A = require("../shared/labAssistente");
const AV = require("../shared/labAvaliacao");
const motor_1 = require("./motor");
const ia_1 = require("./ia");
exports.COL_RODADAS = 'labAvalRodadas';
const COL_CONVERSAS = 'labConversas';
const iso = (t) => ((t === null || t === void 0 ? void 0 : t.toDate) ? t.toDate().toISOString() : null);
const resumoDe = (d) => ({ id: d.id, nome: d.nome, criada_em: iso(d.criada_em), status: d.status, variante: d.variante, resumo: AV.resumoRodada(d.casos || []) });
/** Chama os modelos em ordem (reserva) e devolve o texto; erro de IA vira mensagem para a tela. */
async function chamarLista(ctx, lista, finalidade, sistema, pedido, max_tokens) {
    for (let i = 0; i < lista.length; i++) {
        try {
            return await (0, motor_1.executarIA)(ctx.db, { orgId: ctx.orgId, uid: ctx.uid, nome: ctx.nome, finalidade, provedor: lista[i].provedor, modelo: lista[i].modelo, sistema, mensagens: [{ role: 'user', content: pedido }], max_tokens, json: true });
        }
        catch (e) {
            if (e instanceof ia_1.ErroIA && e.temporario && i < lista.length - 1)
                continue;
            throw e;
        }
    }
    throw new ia_1.ErroIA('Nenhum modelo configurado para esta tarefa.', false);
}
async function acoesAvaliacao(ctx, p) {
    var _a, _b, _c, _d, _e, _f;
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
    if (p.action === 'aval_obter') {
        const [cfgSnap, snap] = await Promise.all([cfgRef.get(), rodadas.where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(10).get()]);
        const casos = AV.casosLimpos(((_b = (_a = cfgSnap.data()) === null || _a === void 0 ? void 0 : _a.avaliacao) === null || _b === void 0 ? void 0 : _b.casos) || []);
        return { casos, nomes_docs: await ctx.nomesDocs([...new Set(casos.flatMap((c) => c.fontes))]), rodadas: snap.docs.map((d) => resumoDe(Object.assign({ id: d.id }, d.data()))) };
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
        await ref.set({
            organization_id: orgId, uid, nome: rotulo, variante, status: 'rodando', esforco: A.ESFORCOS.includes(p.esforco) ? p.esforco : cfg.esforco_padrao,
            casos: casos.map((c) => ({ caso_id: c.id, pergunta: c.pergunta, esperado: c.esperado, fontes_esperadas: c.fontes, status: 'pendente', resposta: '', fontes: [], nota: null, problemas: [], recall: null, custo_brl: 0, ms: 0, erro: null })),
            criada_em: firestore_1.FieldValue.serverTimestamp(),
        });
        await auditar('LABORATORIO_AVALIACAO_INICIADA', { rodada: ref.id, casos: casos.length, redator: ((_c = variante.redator) === null || _c === void 0 ? void 0 : _c.modelo) || null, instrucoes_novas: variante.instrucoes !== null });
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
            tx.update(s.ref, { casos });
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
                resultado = { resposta: String(t.resposta || ''), fontes: fontes.map((f) => ({ n: f.n, doc_id: f.doc_id, titulo: f.titulo })), recall: AV.recallFontes(caso.fontes_esperadas, fontes), custo_brl: Number(t.custo_brl) || 0, erro: t.status === 'concluido' ? null : String(t.erro || 'O turno não terminou.') };
                if (t.status === 'concluido') {
                    const cfg = await ctx.lerConfig();
                    const juiz = cfg.modelos.critico.length ? cfg.modelos.critico : cfg.modelos.orquestrador;
                    const r = await chamarLista(ctx, juiz, 'laboratorio:avaliacao', AV.SISTEMA_JUIZ, AV.pedidoJuiz({ pergunta: caso.pergunta, esperado: caso.esperado, resposta: String(t.resposta || '') }), 600);
                    const nota = A.lerNota(r.texto);
                    resultado = Object.assign(Object.assign({}, resultado), { custo_brl: resultado.custo_brl + r.custo_brl, nota: (_d = nota === null || nota === void 0 ? void 0 : nota.nota) !== null && _d !== void 0 ? _d : null, problemas: nota ? nota.problemas : ['O juiz não deu uma nota legível.'] });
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
                tx.update(s.ref, Object.assign({ casos }, (fim ? { status: 'concluida', concluida_em: firestore_1.FieldValue.serverTimestamp() } : {})));
            });
        }
        const d = (await s.ref.get()).data();
        const restantes = d.status === 'rodando' ? d.casos.filter((c) => c.status === 'pendente').length : 0;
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
        return { success: true };
    }
    // Otimização reflexiva: propõe instruções novas a partir dos casos com nota abaixo da mínima. Nada muda sem "Aplicar".
    if (p.action === 'aval_sugerir') {
        const s = await rodadaDo(p.rodada);
        const cfg = await ctx.lerConfig();
        const falhas = s.data().casos.filter((c) => { var _a; return c.status !== 'pendente' && ((_a = c.nota) !== null && _a !== void 0 ? _a : 0) < cfg.nota_minima; });
        if (!falhas.length)
            throw new AV.InvalidoAvaliacao(`Nenhum caso ficou abaixo da nota mínima (${cfg.nota_minima}): não há o que corrigir.`);
        const base = typeof ((_e = s.data().variante) === null || _e === void 0 ? void 0 : _e.instrucoes) === 'string' ? s.data().variante.instrucoes : cfg.identidade.instrucoes;
        const r = await chamarLista(ctx, cfg.modelos.redator, 'laboratorio:otimizador', AV.SISTEMA_OTIMIZADOR, AV.pedidoOtimizador(base, falhas), 3000);
        const o = AV.lerOtimizado(r.texto);
        if (!o)
            throw new AV.InvalidoAvaliacao('O modelo não devolveu as instruções no formato pedido. Tente de novo.');
        return Object.assign(Object.assign({}, o), { atuais: base, custo_brl: r.custo_brl, casos: falhas.length });
    }
    if (p.action === 'aval_aplicar') {
        const instrucoes = String((_f = p.instrucoes) !== null && _f !== void 0 ? _f : '').replace(/\r\n?/g, '\n').trim().slice(0, 6000);
        if (instrucoes.length < 20)
            throw new AV.InvalidoAvaliacao('Instruções curtas demais.');
        const antes = (await ctx.lerConfig()).identidade.instrucoes;
        await cfgRef.set({ assistente: { identidade: { instrucoes } } }, { merge: true });
        await auditar('LABORATORIO_AVALIACAO_INSTRUCOES_APLICADAS', { rodada: String(p.rodada || '') || null, antes: antes.slice(0, 500), depois: instrucoes.slice(0, 500) });
        return { success: true };
    }
    return undefined;
}
exports.ACOES_AVALIACAO = ['aval_obter', 'aval_casos_salvar', 'aval_iniciar', 'aval_rodar', 'aval_ver', 'aval_parar', 'aval_sugerir', 'aval_aplicar'];
//# sourceMappingURL=avaliacao.js.map