"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioConversa = exports.COL_CONVERSAS = void 0;
exports.lerConfigAssistente = lerConfigAssistente;
exports.executarTurno = executarTurno;
exports.retomarTurnos = retomarTurnos;
const admin = require("firebase-admin");
const firestore_1 = require("firebase-admin/firestore");
const zlib_1 = require("zlib");
const crypto_1 = require("crypto");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const laboratorio_1 = require("../shared/laboratorio");
const A = require("../shared/labAssistente");
const labAcervo_1 = require("../shared/labAcervo");
const arquivos_1 = require("../secretaria/arquivos");
const motor_1 = require("./motor");
const ia_1 = require("./ia");
const acervo_1 = require("./acervo");
const acervoDados_1 = require("./acervoDados");
const extrair_1 = require("./extrair");
const labAgente_1 = require("../shared/labAgente");
const labFontes_1 = require("../shared/labFontes");
/**
 * laboratorioConversa — o Assistente do Laboratório (docs/LABORATORIO.md, etapa 7).
 *
 * Um turno não roda dentro do envio: `enviar` grava o turno `na_fila` e a tela
 * chama `rodar` em seguida (chamada longa, até 9 min). Se a tela fechar, o
 * servidor segue até o fim; se nem `rodar` chegar, a rotina laboratorioFilaAcervo
 * pega o turno parado (retomarTurnos). A trilha vai em
 * labConversas/{c}/turnos/{t}/eventos, que só o dono lê (regra), ao vivo.
 *
 * Laço: o orquestrador escolhe um passo por vez em JSON (plano, buscar no
 * acervo, ler mais de uma fonte, finalizar); o redator escreve com citações [N];
 * o crítico (conforme o esforço) dá nota e manda reescrever uma vez. Cada papel
 * tem modelo principal e reservas: erro temporário troca de modelo (fallback);
 * recusa por orçamento ou bloqueio para tudo. Toda chamada passa por executarIA.
 */
exports.COL_CONVERSAS = 'labConversas';
const MAX_ANEXOS = 10;
const MAX_ANEXO_CHARS = 15000;
const MAX_LEITURA_CHARS = 12000;
const PRAZO_FILA_MS = 90000;
const PRAZO_PULSO_MS = 10 * 60000;
const ATIVOS = ['na_fila', 'rodando'];
const iso = (v) => { var _a, _b, _c; return ((_c = (_b = (_a = v === null || v === void 0 ? void 0 : v.toDate) === null || _a === void 0 ? void 0 : _a.call(v)) === null || _b === void 0 ? void 0 : _b.toISOString) === null || _c === void 0 ? void 0 : _c.call(_b)) || null; };
const idValido = (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');
const brl = (n) => `R$ ${n.toFixed(2).replace('.', ',')}`;
const pessoaDe = (uid, vinculo, nome) => ({
    uid, nome,
    curador: (0, permissions_1.hasOrgPermission)(vinculo, 'acervo_curar'),
    enviar: (0, permissions_1.hasOrgPermission)(vinculo, 'acervo_enviar'),
    configurar: (0, permissions_1.hasOrgPermission)(vinculo, 'configure_laboratorio'),
});
async function lerConfigAssistente(db, orgId) {
    var _a;
    return A.configAssistente((_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.assistente);
}
/** Por que a pessoa não pode usar o assistente agora (null = pode). */
function motivoUso(org, vinculo) {
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        return 'Você não faz parte deste órgão.';
    if (!(0, laboratorio_1.labDoOrgao)(org).assistente.ativo)
        return 'O Assistente está desligado neste órgão.';
    if (!(0, permissions_1.hasOrgPermission)(vinculo, 'laboratorio_usar'))
        return 'Você não tem a atribuição "Usar o assistente".';
    return null;
}
// ---------------------------------------------------------------- o turno
/**
 * Roda um turno que está na fila. Idempotente: só quem passa o turno de
 * `na_fila` para `rodando` (transação) executa. `ate`: prazo em ms.
 */
async function executarTurno(db, convId, turnoId, ate) {
    var _a, _b, _c, _d, _e;
    const cRef = db.collection(exports.COL_CONVERSAS).doc(convId);
    const tRef = cRef.collection('turnos').doc(turnoId);
    const assumiu = await db.runTransaction(async (tx) => {
        var _a;
        const t = await tx.get(tRef);
        if (((_a = t.data()) === null || _a === void 0 ? void 0 : _a.status) !== 'na_fila')
            return false;
        tx.update(tRef, { status: 'rodando', iniciado_em: firestore_1.FieldValue.serverTimestamp(), pulso: firestore_1.FieldValue.serverTimestamp() });
        tx.update(cRef, { status_turno: 'rodando' });
        return true;
    });
    if (!assumiu)
        return ((_a = (await tRef.get()).data()) === null || _a === void 0 ? void 0 : _a.status) || 'desconhecido';
    const inicio = Date.now();
    const conv = (await cRef.get()).data();
    const turno = (await tRef.get()).data();
    const orgId = String(conv.organization_id);
    const uid = String(conv.uid);
    let seq = Number(turno.seq) || 0;
    let custo = 0;
    const ev = async (tipo, texto, tecnico = null) => {
        seq++;
        await tRef.collection('eventos').doc(String(seq).padStart(4, '0')).set({ seq, tipo, texto, tecnico, em: firestore_1.FieldValue.serverTimestamp() });
        await tRef.update({ seq, pulso: firestore_1.FieldValue.serverTimestamp() });
    };
    const fechar = async (status, extra) => {
        await tRef.update(Object.assign({ status, custo_brl: +custo.toFixed(6), ms: Date.now() - inicio, concluido_em: firestore_1.FieldValue.serverTimestamp() }, extra));
        await cRef.update({ status_turno: null, atualizada_em: firestore_1.FieldValue.serverTimestamp(), custo_brl: firestore_1.FieldValue.increment(+custo.toFixed(6)) });
        return status;
    };
    const parou = async () => { var _a; return ((_a = (await tRef.get()).data()) === null || _a === void 0 ? void 0 : _a.parar) === true; };
    try {
        const [vinculoSnap, { motivo, org }, cfg] = await Promise.all([
            db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
            (0, motor_1.bloqueioDoOrgao)(db, orgId),
            lerConfigAssistente(db, orgId),
        ]);
        const vinculo = vinculoSnap.data();
        const impedimento = motivo || motivoUso(org, vinculo);
        if (impedimento) {
            await ev('erro', impedimento);
            return await fechar('erro', { erro: impedimento });
        }
        const nome = String(vinculo.user_name || 'Usuário');
        const pergunta = String(turno.pergunta || '');
        const esforcoId = A.ESFORCOS.includes(turno.esforco) ? turno.esforco : cfg.esforco_padrao;
        const esf = cfg.esforcos[esforcoId];
        // Atalho "quem é você": responde pela identidade, sem IA.
        if (A.perguntaIdentidade(pergunta)) {
            await ev('entendimento', 'Pergunta sobre o próprio assistente: respondi pela identidade configurada, sem IA.');
            return await fechar('concluido', { resposta: A.respostaIdentidade(cfg.identidade), fontes: [] });
        }
        if (!A.pronto(cfg)) {
            const m = 'O assistente ainda não foi configurado: falta escolher os modelos do orquestrador e do redator (Painel Administrativo › Laboratório › Assistente).';
            await ev('erro', m);
            return await fechar('erro', { erro: m });
        }
        // Turnos anteriores (contexto).
        const anteriores = (await cRef.collection('turnos').orderBy('criado_em', 'desc').limit(7).get()).docs
            .filter((x) => x.id !== turnoId && x.data().status === 'concluido').slice(0, 6).reverse().map((x) => x.data());
        const historico = anteriores.map((t) => `Pessoa: ${String(t.pergunta).slice(0, 400)}\nAssistente: ${String(t.resposta || '').slice(0, 800)}`).join('\n\n');
        const historicoMsgs = anteriores.flatMap((t) => [
            { role: 'user', content: String(t.pergunta).slice(0, 3000) },
            { role: 'assistant', content: String(t.resposta || '').slice(0, 3000) },
        ]);
        const capacidades = new Map((await (0, motor_1.modelosDoOrgao)(db, orgId)).map((m) => [`${m.provedor}::${m.id}`, m.capacidades || []]));
        const chamar = async (papel, sistema, mensagens, max_tokens) => {
            const reserva = papel === 'pesquisador' || papel === 'critico' ? 'orquestrador' : 'redator';
            const lista = cfg.modelos[papel].length ? cfg.modelos[papel] : cfg.modelos[reserva];
            for (let i = 0; i < lista.length; i++) {
                const m = lista[i];
                try {
                    const r = await (0, motor_1.executarIA)(db, { orgId, uid, nome, finalidade: `assistente:${papel}`, provedor: m.provedor, modelo: m.modelo, mensagens, sistema, max_tokens });
                    custo += r.custo_brl;
                    await ev('chamada', `${A.NOME_PAPEL[papel]}: ${m.modelo}`, `${m.provedor}/${m.modelo} · ${r.tokens_entrada} + ${r.tokens_saida} tokens · ${brl(r.custo_brl)} · ${r.ms} ms · chave ${r.fonte === 'orgao' ? 'do órgão' : 'da plataforma'}`);
                    return r.texto;
                }
                catch (e) {
                    if (e instanceof ia_1.ErroIA && e.temporario && i < lista.length - 1) {
                        await ev('fallback', `O modelo ${m.modelo} não respondeu agora; continuei com ${lista[i + 1].modelo}.`, e.message);
                        continue;
                    }
                    throw e;
                }
            }
            throw new ia_1.ErroIA('Nenhum modelo configurado para esta tarefa.', false);
        };
        // Anexos: texto inteiro (cortado) e imagens, que vão ao redator.
        const anexos = [];
        const imagens = [];
        const lerAnexos = async () => {
            const lista = conv.anexos || [];
            const redator = cfg.modelos.redator[0];
            const leImagem = (capacidades.get(`${redator.provedor}::${redator.modelo}`) || []).includes('imagem');
            for (let i = 0; i < lista.length; i++) {
                const a = lista[i];
                if (a.imagem) {
                    if (!leImagem) {
                        await ev('aviso', `A imagem "${a.nome}" não foi lida: o catálogo não indica leitura de imagem no modelo do redator.`);
                        continue;
                    }
                    const [buf] = await (0, acervoDados_1.bucket)().file(a.original_path).download();
                    imagens.push({ tipo: 'imagem', mime: a.mime, base64: buf.toString('base64') });
                }
                else if (a.texto_path) {
                    const [buf] = await (0, acervoDados_1.bucket)().file(a.texto_path).download();
                    anexos.push({ n: i + 1, nome: a.nome, texto: (0, zlib_1.gunzipSync)(buf).toString('utf8').slice(0, MAX_ANEXO_CHARS) });
                }
            }
        };
        await lerAnexos();
        if (anexos.length || imagens.length)
            await ev('anexo', `Anexos considerados: ${anexos.length + imagens.length}.`);
        // ---- Orquestrador
        const acervoLigado = (0, laboratorio_1.labDoOrgao)(org).acervo.ativo;
        const eu = pessoaDe(uid, vinculo, nome);
        const leitor = acervoLigado ? (0, acervo_1.leitorDoAcervo)(db, orgId, vinculo, eu, {}) : null;
        let plano = [];
        const buscas = [];
        const fontes = [];
        const leituras = {};
        const vistas = new Set();
        const feitas = new Set();
        // Contexto da tela (etapa 8): o registro aberto entra como fonte inicial, se estiver
        // no acervo e a pessoa o vir pelo módulo de origem (mesma conferência da busca).
        const ctx = (0, labAgente_1.contextoLimpo)(turno.contexto);
        let perguntaComTela = pergunta;
        if (ctx) {
            perguntaComTela = `${pergunta}\n(A pessoa está com esta tela aberta: ${labFontes_1.NOME_FONTE[ctx.modulo]}, ${ctx.rotulo}.)`;
            let doRegistro = [];
            if (leitor) {
                const snap = await db.collection(acervoDados_1.COL_DOCS).where('organization_id', '==', orgId)
                    .where('fonte.modulo', '==', ctx.modulo).where('fonte.registro_id', '==', ctx.id).limit(30).get();
                const vivos = snap.docs.map((x) => ({ id: x.id, d: x.data() })).filter((x) => !x.d.excluido);
                await leitor.conferirFontes(vivos);
                doRegistro = vivos.filter((x) => leitor.ve(x.id, x.d)).slice(0, esf.fontes);
            }
            for (const { id, d } of doRegistro) {
                vistas.add(`${id}:0`);
                fontes.push({
                    n: fontes.length + 1, doc_id: id, titulo: String(d.titulo || 'Documento'), pag_ini: 0, pag_fim: 0,
                    trecho: String(((_b = d.ementa) === null || _b === void 0 ? void 0 : _b.assunto) || d.descricao || '').slice(0, 1200), rotulo: ((_c = d.fonte) === null || _c === void 0 ? void 0 : _c.rotulo) || null,
                });
            }
            await ev('contexto', doRegistro.length
                ? `Tela aberta: ${ctx.rotulo}. ${doRegistro.length} documento(s) dele no acervo entraram como fonte: ${fontes.map((f) => `[${f.n}] ${f.titulo}`).join('; ')}.`
                : `Tela aberta: ${ctx.rotulo}. O registro não está no acervo (ou você não o vê por lá): respondi sem o conteúdo dele.`);
        }
        await ev('entendimento', `Pedido recebido. Esforço: ${A.NOME_ESFORCO[esforcoId]} (até ${esf.iteracoes} passos e ${brl(esf.teto_brl)} na pesquisa).`);
        const marcarPasso = async (passo) => {
            if (!passo || !plano.length)
                return;
            plano = plano.map((p, i) => (Object.assign(Object.assign({}, p), { feito: p.feito || i < passo - 1 })));
            await tRef.update({ plano });
        };
        for (let i = 1; i <= esf.iteracoes; i++) {
            if (await parou()) {
                await ev('parado', 'Parado por você.');
                return await fechar('parado', { fontes });
            }
            if (custo >= esf.teto_brl) {
                await ev('aviso', `O teto de custo do esforço (${brl(esf.teto_brl)}) foi atingido: fechei a pesquisa com o que já havia.`);
                break;
            }
            if (Date.now() > ate - 120000) {
                await ev('aviso', 'O tempo do turno está acabando: fechei a pesquisa com o que já havia.');
                break;
            }
            const estado = A.estadoParaOrquestrador({
                pergunta: perguntaComTela, historico, plano: plano.map((p) => p.texto), buscas, fontes,
                lidas: Object.keys(leituras).map((n) => `[${n}]`), anexos: anexos.map((a) => ({ n: a.n, nome: a.nome })), passo: i, total: esf.iteracoes,
            });
            const sistema = A.sistemaOrquestrador({ nome: cfg.identidade.nome, acervo: !!leitor, anexos: anexos.length + imagens.length });
            let acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: estado }], 600));
            if (!acao)
                acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: `${estado}\n\nLEMBRETE: responda APENAS com um objeto JSON de uma das ações.` }], 600));
            if (!acao) {
                await ev('aviso', 'O orquestrador não indicou um passo válido: segui para a resposta.');
                break;
            }
            const ass = A.assinaturaAcao(acao);
            if (feitas.has(ass)) {
                await ev('aviso', 'O mesmo passo se repetiu: segui para a resposta.');
                break;
            }
            feitas.add(ass);
            if (acao.acao === 'finalizar')
                break;
            if (acao.acao === 'plano') {
                if (plano.length)
                    continue;
                plano = acao.passos.map((texto) => ({ texto, feito: false }));
                await tRef.update({ plano });
                await ev('plano', `Plano: ${acao.passos.map((p, k) => `${k + 1}. ${p}`).join('; ')}`);
                continue;
            }
            await marcarPasso(acao.passo);
            if (acao.acao === 'buscar_acervo') {
                if (!leitor) {
                    buscas.push({ consulta: acao.consulta, achou: 0 });
                    continue;
                }
                await ev('busca', `Pesquisador do acervo: buscando "${acao.consulta}".`);
                let r;
                try {
                    r = await leitor.buscarHibrido(acao.consulta);
                }
                catch (e) {
                    if (!(e instanceof labAcervo_1.InvalidoAcervo))
                        throw e;
                    buscas.push({ consulta: acao.consulta, achou: 0 });
                    continue;
                }
                if (r.aviso)
                    await ev('aviso', r.aviso);
                let novas = 0;
                for (const it of r.itens) {
                    if (novas >= esf.fontes)
                        break;
                    const t = (_d = it.achado) === null || _d === void 0 ? void 0 : _d.trecho;
                    const chave = `${it.id}:${(t === null || t === void 0 ? void 0 : t.pag_ini) || 0}`;
                    if (vistas.has(chave))
                        continue;
                    vistas.add(chave);
                    novas++;
                    fontes.push({
                        n: fontes.length + 1, doc_id: it.id, titulo: it.titulo, pag_ini: (t === null || t === void 0 ? void 0 : t.pag_ini) || 0, pag_fim: (t === null || t === void 0 ? void 0 : t.pag_fim) || 0,
                        trecho: ((t === null || t === void 0 ? void 0 : t.texto) || it.trecho || it.ementa_assunto || it.descricao || '').slice(0, 1200), rotulo: ((_e = it.fonte) === null || _e === void 0 ? void 0 : _e.rotulo) || null,
                    });
                }
                buscas.push({ consulta: acao.consulta, achou: novas });
                await ev('fonte', novas ? `Encontrei ${novas} fonte(s): ${fontes.slice(-novas).map((f) => `[${f.n}] ${f.titulo}`).join('; ')}` : 'A busca não trouxe fontes novas.');
                continue;
            }
            if (acao.acao === 'ler') {
                const f = fontes.find((x) => x.n === acao.fonte);
                if (!f || !leitor || leituras[String(f.n)])
                    continue;
                const s = await db.collection(acervoDados_1.COL_DOCS).doc(f.doc_id).get();
                const d = s.data();
                if (d && d.organization_id === orgId)
                    await leitor.conferirFontes([{ id: s.id, d }]);
                if (!d || d.organization_id !== orgId || d.excluido || !leitor.ve(s.id, d)) {
                    await ev('aviso', `A fonte [${f.n}] não está mais acessível.`);
                    continue;
                }
                const t = await (0, acervoDados_1.textoGuardado)(d.arquivo).catch(() => null);
                if (!t)
                    continue;
                const base = Math.max(1, f.pag_ini || 1);
                const texto = t.paginas.filter((p) => p.n >= base - 1 && p.n <= base + 2)
                    .map((p) => `[p. ${p.n}]\n${p.blocos.map((b) => b.texto).join('\n\n')}`).join('\n\n').slice(0, MAX_LEITURA_CHARS);
                await ev('leitura', `Lendo [${f.n}] ${f.titulo}${f.pag_ini ? `, páginas em volta da ${f.pag_ini}` : ''}.`);
                leituras[String(f.n)] = texto.length > 4000 && (cfg.modelos.pesquisador.length > 0)
                    ? await chamar('pesquisador', 'Você é o PESQUISADOR. Extraia do texto só o que interessa ao pedido, fiel ao original, indicando a página [p. N]. Até 300 palavras.', [{ role: 'user', content: `PEDIDO: ${pergunta}\n\nTEXTO:\n${texto}` }], 900)
                    : texto;
            }
        }
        // ---- Redator
        if (await parou()) {
            await ev('parado', 'Parado por você.');
            return await fechar('parado', { fontes });
        }
        if (plano.length) {
            plano = plano.map((p) => (Object.assign(Object.assign({}, p), { feito: true })));
            await tRef.update({ plano });
        }
        await ev('redacao', fontes.length ? `Redator escrevendo com ${fontes.length} fonte(s).` : 'Redator escrevendo (sem fontes do acervo).');
        const conteudo = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos)}`;
        const pedidoFinal = (texto) => ({ role: 'user', content: imagens.length ? [{ tipo: 'texto', texto }, ...imagens] : texto });
        const sistemaRedator = A.sistemaRedator(cfg.identidade);
        let resposta = (await chamar('redator', sistemaRedator, [...historicoMsgs, pedidoFinal(conteudo)], esf.max_tokens)).trim();
        if (!resposta)
            throw new ia_1.ErroIA('O modelo devolveu uma resposta vazia.', false);
        // ---- Crítico
        if (esf.critico && !(await parou())) {
            const nota = A.lerNota(await chamar('critico', A.SISTEMA_CRITICO, [{ role: 'user', content: `${conteudo}\n\nRESPOSTA:\n${resposta}` }], 600));
            if (!nota)
                await ev('aviso', 'O crítico não deu uma nota legível; mantive a resposta.');
            else {
                await ev('critica', `Crítico: nota ${nota.nota}/10${nota.problemas.length ? `. Observações: ${nota.problemas.join('; ')}` : '.'}`);
                if (nota.nota < cfg.nota_minima) {
                    const nova = (await chamar('redator', sistemaRedator, [...historicoMsgs, pedidoFinal(`${conteudo}\n\nRASCUNHO ANTERIOR:\n${resposta}\n\nREESCREVA corrigindo: ${nota.problemas.join('; ') || 'fidelidade às fontes e completude'}`)], esf.max_tokens)).trim();
                    if (nova) {
                        resposta = nova;
                        await ev('critica', 'Resposta reescrita com as observações do crítico.');
                    }
                }
            }
        }
        const usadas = new Set(A.citacoesUsadas(resposta, fontes.length));
        await ev('fim', `Pronto em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}. Fontes citadas: ${usadas.size}.`);
        return await fechar('concluido', { resposta, fontes: fontes.map((f) => (Object.assign(Object.assign({}, f), { usada: usadas.has(f.n) }))), plano });
    }
    catch (e) {
        const msg = e instanceof motor_1.Recusa ? e.message
            : e instanceof ia_1.ErroIA ? `O provedor de IA falhou: ${e.message}`
                : 'Erro inesperado ao montar a resposta. Tente de novo.';
        if (!(e instanceof motor_1.Recusa || e instanceof ia_1.ErroIA))
            console.error('laboratorio: turno do assistente', convId, turnoId, e);
        await ev('erro', msg).catch(() => undefined);
        return fechar('erro', { erro: msg });
    }
}
/** Turnos largados: na fila sem quem rodasse (tela fechou antes) e rodando sem pulso (function interrompida). */
async function retomarTurnos(db, ate) {
    var _a, _b, _c, _d;
    const snap = await db.collection(exports.COL_CONVERSAS).where('status_turno', 'in', ATIVOS).limit(20).get();
    for (const c of snap.docs) {
        if (Date.now() > ate)
            break;
        const tId = String(c.data().turno_atual || '');
        const t = tId ? await c.ref.collection('turnos').doc(tId).get() : null;
        const d = t === null || t === void 0 ? void 0 : t.data();
        if (!d || !ATIVOS.includes(d.status)) {
            await c.ref.update({ status_turno: null });
            continue;
        }
        if (d.status === 'na_fila' && Date.now() - (((_b = (_a = d.criado_em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) > PRAZO_FILA_MS) {
            if (d.parar) {
                await t.ref.update({ status: 'parado', concluido_em: firestore_1.FieldValue.serverTimestamp() });
                await c.ref.update({ status_turno: null });
            }
            else
                await executarTurno(db, c.id, tId, ate);
        }
        else if (d.status === 'rodando' && Date.now() - (((_d = (_c = d.pulso) === null || _c === void 0 ? void 0 : _c.toMillis) === null || _d === void 0 ? void 0 : _d.call(_c)) || 0) > PRAZO_PULSO_MS) {
            const erro = 'O turno foi interrompido no servidor antes de terminar. Envie a pergunta de novo.';
            await t.ref.update({ status: 'interrompido', erro, concluido_em: firestore_1.FieldValue.serverTimestamp() });
            await c.ref.update({ status_turno: null });
        }
    }
}
// ---------------------------------------------------------------- a função
exports.laboratorioConversa = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 540, memory: '1GiB' }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const uid = request.auth.uid;
    const orgId = String(p.organizationId || '');
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    const { motivo, org } = await (0, motor_1.bloqueioDoOrgao)(db, orgId);
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const configurar = (0, permissions_1.hasOrgPermission)(vinculo, 'configure_laboratorio');
    const usar = (0, permissions_1.hasOrgPermission)(vinculo, 'laboratorio_usar');
    const convs = db.collection(exports.COL_CONVERSAS);
    try {
        if (p.action === 'estado') {
            const cfg = await lerConfigAssistente(db, orgId);
            return Object.assign({ disponivel: !motivo && (0, laboratorio_1.labDoOrgao)(org).assistente.ativo, motivo: motivo || ((0, laboratorio_1.labDoOrgao)(org).assistente.ativo ? null : 'O Assistente está desligado neste órgão.'), pode: { usar, configurar }, identidade: cfg.identidade, esforcos: A.ESFORCOS.map((id) => (Object.assign({ id, nome: A.NOME_ESFORCO[id] }, cfg.esforcos[id]))), esforco_padrao: cfg.esforco_padrao, pronto: A.pronto(cfg), acervo: (0, laboratorio_1.labDoOrgao)(org).acervo.ativo }, (configurar ? { config: cfg, modelos: await (0, motor_1.modelosDoOrgao)(db, orgId) } : {}));
        }
        if (p.action === 'config_salvar') {
            if (!configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" configura o assistente.');
            const cfg = A.configAssistenteLimpa(p.config);
            const existe = new Set((await (0, motor_1.modelosDoOrgao)(db, orgId)).map((m) => `${m.provedor}::${m.id}`));
            for (const papel of A.PAPEIS) {
                for (const m of cfg.modelos[papel]) {
                    if (!existe.has(`${m.provedor}::${m.modelo}`))
                        throw new A.InvalidoAssistente(`${A.NOME_PAPEL[papel]}: o modelo ${m.modelo} não está no catálogo do órgão.`);
                }
            }
            await db.collection('labConfig').doc(orgId).set({ assistente: cfg }, { merge: true });
            await db.collection('auditLogs').add({
                organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_ASSISTENTE_SALVO',
                details: { nome: cfg.identidade.nome, modelos: Object.fromEntries(A.PAPEIS.map((k) => [k, cfg.modelos[k].map((m) => m.modelo)])) },
                timestamp: firestore_1.FieldValue.serverTimestamp(),
            });
            return { success: true };
        }
        // Daqui em diante: usar o assistente.
        const impedimento = motivo || motivoUso(org, vinculo);
        if (impedimento)
            throw new https_1.HttpsError(motivo ? 'failed-precondition' : 'permission-denied', impedimento);
        /** Conversa da pessoa (dona) no órgão. */
        const conversa = async (id) => {
            var _a, _b;
            const cid = idValido(id);
            const s = cid ? await convs.doc(cid).get() : null;
            if (!(s === null || s === void 0 ? void 0 : s.exists) || ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId || ((_b = s.data()) === null || _b === void 0 ? void 0 : _b.uid) !== uid)
                throw new https_1.HttpsError('not-found', 'Conversa não encontrada.');
            return { ref: s.ref, d: s.data() };
        };
        const nova = async (titulo) => {
            const ref = convs.doc();
            await ref.set({
                organization_id: orgId, uid, nome, titulo, fixada: false, anexos: [], turnos: 0, custo_brl: 0,
                status_turno: null, turno_atual: null, criada_em: firestore_1.FieldValue.serverTimestamp(), atualizada_em: firestore_1.FieldValue.serverTimestamp(),
            });
            return { ref, d: { titulo, turnos: 0, anexos: [], status_turno: null } };
        };
        if (p.action === 'listar') {
            const snap = await convs.where('organization_id', '==', orgId).where('uid', '==', uid).limit(300).get();
            // ponytail: até 300 conversas por pessoa, ordenadas aqui; paginação quando alguém passar disso.
            return {
                conversas: snap.docs.map((c) => ({
                    id: c.id, titulo: c.data().titulo, fixada: !!c.data().fixada, turnos: c.data().turnos || 0,
                    status_turno: c.data().status_turno || null, atualizada_em: iso(c.data().atualizada_em),
                    anexos: (c.data().anexos || []).map((a) => ({ id: a.id, nome: a.nome, mime: a.mime, tamanho: a.tamanho, imagem: !!a.imagem, caracteres: a.caracteres || 0 })),
                })).sort((a, b) => Number(b.fixada) - Number(a.fixada) || String(b.atualizada_em).localeCompare(String(a.atualizada_em))),
            };
        }
        if (p.action === 'enviar') {
            const pergunta = String(p.pergunta || '').trim();
            if (!pergunta)
                throw new A.InvalidoAssistente('Escreva a pergunta.');
            if (pergunta.length > 8000)
                throw new A.InvalidoAssistente('Pergunta longa demais (até 8.000 caracteres). Anexe o texto como arquivo.');
            const esforco = A.ESFORCOS.includes(p.esforco) ? p.esforco : (await lerConfigAssistente(db, orgId)).esforco_padrao;
            const c = p.conversa ? await conversa(p.conversa) : await nova(A.tituloDaPergunta(pergunta));
            const turnoRef = c.ref.collection('turnos').doc();
            await db.runTransaction(async (tx) => {
                const atual = (await tx.get(c.ref)).data();
                if (ATIVOS.includes(atual.status_turno))
                    throw new A.InvalidoAssistente('Espere a resposta anterior terminar (ou pare).');
                tx.set(turnoRef, {
                    pergunta, esforco, contexto: (0, labAgente_1.contextoLimpo)(p.contexto), status: 'na_fila', seq: 0, resposta: '', fontes: [], plano: [], custo_brl: 0, parar: false,
                    criado_em: firestore_1.FieldValue.serverTimestamp(),
                });
                tx.update(c.ref, Object.assign({ status_turno: 'na_fila', turno_atual: turnoRef.id, turnos: firestore_1.FieldValue.increment(1), atualizada_em: firestore_1.FieldValue.serverTimestamp() }, (!atual.turnos && atual.titulo === 'Nova conversa' ? { titulo: A.tituloDaPergunta(pergunta) } : {})));
            });
            return { conversa: c.ref.id, turno: turnoRef.id };
        }
        if (p.action === 'rodar') {
            const c = await conversa(p.conversa);
            const tId = idValido(p.turno);
            if (!tId)
                throw new https_1.HttpsError('invalid-argument', 'Turno inválido.');
            return { status: await executarTurno(db, c.ref.id, tId, Date.now() + 520000) };
        }
        if (p.action === 'parar') {
            const c = await conversa(p.conversa);
            const tRef = c.ref.collection('turnos').doc(idValido(p.turno) || '-');
            const parado = await db.runTransaction(async (tx) => {
                const t = (await tx.get(tRef)).data();
                if (!t || !ATIVOS.includes(t.status))
                    return false;
                if (t.status === 'na_fila') {
                    tx.update(tRef, { parar: true, status: 'parado', concluido_em: firestore_1.FieldValue.serverTimestamp() });
                    tx.update(c.ref, { status_turno: null });
                }
                else
                    tx.update(tRef, { parar: true });
                return true;
            });
            return { success: parado };
        }
        if (p.action === 'renomear') {
            const c = await conversa(p.conversa);
            const titulo = String(p.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            if (!titulo)
                throw new A.InvalidoAssistente('Dê um nome à conversa.');
            await c.ref.update({ titulo });
            return { success: true };
        }
        if (p.action === 'fixar') {
            const c = await conversa(p.conversa);
            await c.ref.update({ fixada: p.fixada === true });
            return { success: true };
        }
        if (p.action === 'apagar') {
            const c = await conversa(p.conversa);
            if (ATIVOS.includes(c.d.status_turno))
                throw new A.InvalidoAssistente('Pare a resposta em andamento antes de apagar.');
            await (0, acervoDados_1.bucket)().deleteFiles({ prefix: `laboratorio/${orgId}/conversas/${c.ref.id}/` }).catch(() => undefined);
            await db.recursiveDelete(c.ref);
            return { success: true };
        }
        if (p.action === 'anexar') {
            const mime = String(p.mime || '');
            if (!labAcervo_1.MIMES_ACERVO.has(mime) || mime === labAcervo_1.MIME_ZIP)
                throw new A.InvalidoAssistente('Tipo de arquivo não aceito como anexo.');
            const imagem = mime.startsWith('image/');
            if (imagem && mime !== 'image/png' && mime !== 'image/jpeg')
                throw new A.InvalidoAssistente('Anexe imagens em PNG ou JPEG.');
            const c = p.conversa ? await conversa(p.conversa) : await nova('Nova conversa');
            if ((c.d.anexos || []).length >= MAX_ANEXOS)
                throw new A.InvalidoAssistente(`Até ${MAX_ANEXOS} anexos por conversa.`);
            if (ATIVOS.includes(c.d.status_turno))
                throw new A.InvalidoAssistente('Espere a resposta em andamento terminar para anexar.');
            const buf = await (0, arquivos_1.lerArquivoEnviado)(p, uid, mime);
            if (buf.length > 20 * 1024 * 1024)
                throw new A.InvalidoAssistente('Anexo acima de 20 MB. Para documentos grandes, use o acervo.');
            const id = (0, crypto_1.randomBytes)(8).toString('hex');
            const base = `laboratorio/${orgId}/conversas/${c.ref.id}/anexos/${id}`;
            const nomeArq = (0, labAcervo_1.nomeSeguro)(String(p.nome_arquivo || 'anexo')).slice(0, 200);
            await (0, acervoDados_1.bucket)().file(`${base}/original`).save(buf, { resumable: false, contentType: mime });
            let caracteres = 0;
            let texto_path = null;
            if (!imagem) {
                const t = await (0, extrair_1.extrairTexto)(buf, mime).catch(() => null);
                const plano = t ? t.paginas.map((pg) => pg.blocos.map((b) => b.texto).join('\n\n')).join('\n\n') : '';
                if (!plano.trim())
                    throw new A.InvalidoAssistente('Não foi possível ler o texto deste arquivo (PDF digitalizado ou arquivo sem texto). Envie ao acervo, onde o leitor de imagens pode lê-lo.');
                caracteres = plano.length;
                texto_path = `${base}/texto.txt.gz`;
                await (0, acervoDados_1.bucket)().file(texto_path).save((0, zlib_1.gzipSync)(Buffer.from(plano, 'utf8')), { resumable: false, contentType: 'application/gzip' });
            }
            const anexo = { id, nome: nomeArq, mime, tamanho: buf.length, imagem, caracteres, texto_path, original_path: `${base}/original` };
            await c.ref.update({ anexos: firestore_1.FieldValue.arrayUnion(anexo), atualizada_em: firestore_1.FieldValue.serverTimestamp() });
            return { conversa: c.ref.id, anexo: { id, nome: nomeArq, mime, tamanho: buf.length, imagem, caracteres, cortado: caracteres > MAX_ANEXO_CHARS } };
        }
        if (p.action === 'anexo_remover') {
            const c = await conversa(p.conversa);
            const a = (c.d.anexos || []).find((x) => x.id === p.anexo);
            if (!a)
                throw new https_1.HttpsError('not-found', 'Anexo não encontrado.');
            if (ATIVOS.includes(c.d.status_turno))
                throw new A.InvalidoAssistente('Espere a resposta em andamento terminar.');
            await (0, acervoDados_1.bucket)().deleteFiles({ prefix: `laboratorio/${orgId}/conversas/${c.ref.id}/anexos/${a.id}/` }).catch(() => undefined);
            await c.ref.update({ anexos: firestore_1.FieldValue.arrayRemove(a) });
            return { success: true };
        }
        if (p.action === 'avaliar') {
            const c = await conversa(p.conversa);
            const tRef = c.ref.collection('turnos').doc(idValido(p.turno) || '-');
            if (!(await tRef.get()).exists)
                throw new https_1.HttpsError('not-found', 'Resposta não encontrada.');
            await tRef.update({ avaliacao: { util: p.util === true, motivo: String(p.motivo || '').trim().slice(0, 500), em: firestore_1.FieldValue.serverTimestamp() } });
            return { success: true };
        }
        if (p.action === 'exportar') {
            const c = await conversa(p.conversa);
            const ts = (await c.ref.collection('turnos').orderBy('criado_em').get()).docs;
            const eventos = {};
            if (p.trilha === true) {
                for (let i = 0; i < ts.length; i++) {
                    eventos[i] = (await ts[i].ref.collection('eventos').orderBy('seq').get()).docs.map((e) => ({ texto: e.data().texto, tecnico: e.data().tecnico || null }));
                }
            }
            const cfg = await lerConfigAssistente(db, orgId);
            const markdown = A.conversaEmMarkdown({ titulo: c.d.titulo, assistente: cfg.identidade.nome }, ts.map((t) => {
                var _a;
                return ({
                    pergunta: t.data().pergunta, resposta: t.data().resposta || '', status: t.data().status, fontes: t.data().fontes || [],
                    custo_brl: Number(t.data().custo_brl) || 0, em: ((_a = iso(t.data().criado_em)) === null || _a === void 0 ? void 0 : _a.slice(0, 16).replace('T', ' ')) || null, erro: t.data().erro || null,
                });
            }), eventos);
            return { nome: `${(0, labAcervo_1.nomeSeguro)(c.d.titulo || 'conversa').slice(0, 80)}.md`, markdown };
        }
        throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
    }
    catch (e) {
        if (e instanceof A.InvalidoAssistente || e instanceof labAcervo_1.InvalidoAcervo)
            throw new https_1.HttpsError('invalid-argument', e.message);
        if (e instanceof motor_1.Recusa)
            throw new https_1.HttpsError('failed-precondition', e.message);
        throw e;
    }
});
//# sourceMappingURL=assistente.js.map