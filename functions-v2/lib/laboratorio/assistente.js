"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioConversa = exports.laboratorioFilaAvaliacao = exports.COL_CACHE_SEMANTICO = exports.COL_CACHE_RESPOSTAS = exports.COL_PREFS = exports.COL_PERSO_USO = exports.COL_CONVERSAS = void 0;
exports.lerConfigAssistente = lerConfigAssistente;
exports.lerPerso = lerPerso;
exports.motivoUso = motivoUso;
exports.executarTurno = executarTurno;
exports.retomarTurnos = retomarTurnos;
exports.retomarAvaliacoes = retomarAvaliacoes;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const zlib_1 = require("zlib");
const crypto_1 = require("crypto");
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const rotinas_1 = require("../shared/rotinas");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const laboratorio_1 = require("../shared/laboratorio");
const labAcesso_1 = require("../shared/labAcesso");
const acesso_1 = require("./acesso");
const A = require("../shared/labAssistente");
const labAcervo_1 = require("../shared/labAcervo");
const arquivos_1 = require("../secretaria/arquivos");
const motor_1 = require("./motor");
const ia_1 = require("./ia");
const acervo_1 = require("./acervo");
const acervoDados_1 = require("./acervoDados");
const labProvedores_1 = require("../shared/labProvedores");
const extrair_1 = require("./extrair");
const labAgente_1 = require("../shared/labAgente");
const labFontes_1 = require("../shared/labFontes");
const P = require("../shared/labPerso");
const CK = require("../shared/labChecagem");
const BS = require("../shared/labBibliotecaSigo");
const PR = require("../shared/labParecerista");
const F = require("../shared/labFerramentas");
const ferramentas_1 = require("./ferramentas");
const central_1 = require("./central");
const CT = require("../shared/labCentral");
const RL = require("../shared/labRelatorios");
const relatorios_1 = require("./relatorios");
const labWiki_1 = require("../shared/labWiki");
const L = require("../shared/labAcoes");
const acoes_1 = require("./acoes");
const PJ = require("../shared/labProjetos");
const projetos_1 = require("./projetos");
const conversasOperacao_1 = require("./conversasOperacao");
const K = require("../shared/labConectores");
const AR = require("../shared/labArtefatos");
const U = require("../shared/labAutomacoes");
const conectores_1 = require("./conectores");
const autos_1 = require("../secretaria/autos");
const pdfDocumento_1 = require("../secretaria/pdfDocumento");
const docxExportar_1 = require("../secretaria/docxExportar");
const XLSX = require("xlsx");
const AV = require("../shared/labAvaliacao");
const SG = require("../shared/labSeguranca");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const avaliacao_1 = require("./avaliacao");
const labGovernanca_1 = require("../shared/labGovernanca");
const CF = require("../shared/labConferencia");
const governanca_1 = require("./governanca");
const qualidade_1 = require("./qualidade");
const labQualidade_1 = require("../shared/labQualidade");
const vetores_1 = require("./vetores");
const tarefasAcao_1 = require("./tarefasAcao");
const motor_2 = require("./motor");
const labTrechos_1 = require("../shared/labTrechos");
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
    configurar: (0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ASSISTENTE),
});
async function lerConfigAssistente(db, orgId) {
    var _a;
    return A.configAssistente((_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.assistente);
}
/** Agentes, skills, pipelines e perfis do órgão (etapa 9). */
async function lerPerso(db, orgId) {
    var _a;
    return P.persoDe((_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.perso);
}
/** Registro de auditoria de uma ação do assistente (etapa 11), com a conversa e o turno de origem. */
/** `automacao`: nome da ação automática que agiu (etapa 14) — o registro diz "Ação automática «X», sob responsabilidade de Fulano". */
async function auditarAcao(db, orgId, uid, nome, action, p, conversa, turno, extra = {}, automacao) {
    await db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: automacao ? `Ação automática «${automacao}», sob responsabilidade de ${nome}` : `${nome} (pelo assistente)`, action,
        details: Object.assign({ acao: p.acao, nome: p.nome, conversa, turno, automatica: p.automatica === true, feitos: p.itens.filter((x) => x.situacao === 'feito').map((x) => x.rotulo), erros: p.itens.filter((x) => x.situacao === 'erro').map((x) => `${x.rotulo}: ${x.erro}`) }, extra),
        timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
}
/** Por que a pessoa não pode usar o assistente agora (null = pode). */
/** 6.91: atribuição "Usar o assistente" OU regra do órgão (todos, lotações), menos os bloqueados (acesso.ts). */
async function motivoUso(db, orgId, org, vinculo) {
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        return 'Você não faz parte deste órgão.';
    if (!(0, laboratorio_1.labDoOrgao)(org).assistente.ativo)
        return 'O Assistente está desligado neste órgão.';
    const m = await (0, acesso_1.motivoAcessoDe)(db, orgId, org, vinculo);
    return (0, labAcesso_1.liberado)(m) ? null : (0, labAcesso_1.recusaAcesso)(m);
}
// ---------------------------------------------------------------- o turno
/**
 * Roda um turno que está na fila. Idempotente: só quem passa o turno de
 * `na_fila` para `rodando` (transação) executa. `ate`: prazo em ms.
 */
async function executarTurno(db, convId, turnoId, ate) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s;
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
    // Etapa 14: turno de uma ação automática (conversa em nome da pessoa responsável).
    const au = turno.automacao;
    // C4: rota do turno (agentes, skills e pipelines usados), para a avaliação do roteamento.
    const rota = new Set();
    // 6.68: o turno aparece na barra "IA" (menos os casos de avaliação, que têm a tarefa da rodada).
    let etapasBarra = 1;
    const naBarra = (extra) => (turno.avaliacao ? Promise.resolve() : (0, tarefasAcao_1.tarefaDaAcao)(db, `turno_${turnoId}`, Object.assign({ organization_id: orgId, uid, por: String(conv.nome || ''), tipo: 'assistente', nome: au ? `${au.simular ? 'Simulação da ação automática' : 'Ação automática'}: ${String(au.nome || '').slice(0, 70)}` : `Assistente: ${String(turno.pergunta || '').slice(0, 80)}`, total: etapasBarra, feitos: 0, abre: { tipo: 'conversa', id: convId } }, extra)));
    await naBarra({ etapa: 'Entendendo o pedido', nova: true });
    const fechar = async (status, extra) => {
        await naBarra(status === 'concluido' ? { fim: 'ok' } : status === 'parado' ? { fim: 'parada' } : { fim: 'erro', motivo: String(extra.erro || '') });
        await tRef.update(Object.assign(Object.assign({ status, custo_brl: +custo.toFixed(6), ms: Date.now() - inicio, concluido_em: firestore_1.FieldValue.serverTimestamp(), parcial: firestore_1.FieldValue.delete() }, (rota.size ? { rota: [...rota] } : {})), extra));
        await cRef.update(Object.assign({ status_turno: null, atualizada_em: firestore_1.FieldValue.serverTimestamp(), custo_brl: firestore_1.FieldValue.increment(+custo.toFixed(6)) }, (status === 'concluido' ? { texto_busca: PJ.textoBuscaCom(conv.texto_busca || '', String(turno.pergunta || ''), String(extra.resposta || '')) } : {})));
        if (au) {
            const { fecharExecucao } = require('./automacoes');
            await fecharExecucao(db, au, tRef).catch((e) => console.error('laboratorio: fechar execução', au, e));
        }
        return status;
    };
    const parou = async () => { var _a; return ((_a = (await tRef.get()).data()) === null || _a === void 0 ? void 0 : _a.parar) === true; };
    try {
        const [vinculoSnap, { motivo, org }, cfgSalva] = await Promise.all([
            db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
            (0, motor_1.bloqueioDoOrgao)(db, orgId),
            lerConfigAssistente(db, orgId),
        ]);
        // A8: turno de avaliação — a variante (A/B) troca o redator e/ou as instruções; sem cache e sem roteador.
        const va = turno.avaliacao;
        const cfg = !va ? cfgSalva : Object.assign(Object.assign({}, cfgSalva), { cache_respostas: false, cache_semantico: Object.assign(Object.assign({}, cfgSalva.cache_semantico), { ligado: false }), identidade: Object.assign(Object.assign({}, cfgSalva.identidade), (typeof ((_b = va.variante) === null || _b === void 0 ? void 0 : _b.instrucoes) === 'string' ? { instrucoes: va.variante.instrucoes } : {})), modelos: Object.assign(Object.assign({}, cfgSalva.modelos), (((_c = va.variante) === null || _c === void 0 ? void 0 : _c.redator) ? { redator: [va.variante.redator, ...cfgSalva.modelos.redator], simples: [] } : {})) });
        const perso = await lerPerso(db, orgId);
        const vinculo = vinculoSnap.data();
        const impedimento = motivo || await motivoUso(db, orgId, org, vinculo);
        if (impedimento) {
            await ev('erro', impedimento);
            return await fechar('erro', { erro: impedimento });
        }
        const nome = String(vinculo.user_name || 'Usuário');
        const pergunta = String(turno.pergunta || '');
        // 10/12/2026: pedido de parecer ou manifestação leva o método do parecerista ao redator (sem custo para decidir).
        const metodoParecer = PR.pedeParecer(pergunta) ? PR.METODO_PARECERISTA : '';
        const esforcoId = A.ESFORCOS.includes(turno.esforco) ? turno.esforco : cfg.esforco_padrao;
        // Ação automática: a pesquisa usa até 60% do teto por execução (o resto fica para o redator).
        const esf = au ? Object.assign(Object.assign({}, cfg.esforcos[esforcoId]), { teto_brl: Math.min(cfg.esforcos[esforcoId].teto_brl, au.teto_brl * 0.6) }) : cfg.esforcos[esforcoId];
        // Atalho "quem é você": responde pela identidade, sem IA.
        if (A.perguntaIdentidade(pergunta)) {
            await ev('entendimento', 'Pergunta sobre o próprio assistente: respondi pela identidade configurada, sem IA.');
            return await fechar('concluido', { resposta: A.respostaIdentidade(cfg.identidade), fontes: [] });
        }
        // Etapa 12: "lembre que…" vai à memória pessoal, sem IA (o aprendizado é só explícito e visível).
        const lembrete = PJ.pedidoDeLembrar(pergunta);
        if (lembrete) {
            await ev('memoria', 'Pedido para guardar na sua memória: anotei sem chamar a IA.');
            return await fechar('concluido', { resposta: await (0, projetos_1.lembrar)(db, orgId, uid, lembrete), fontes: [] });
        }
        // E2: termo fora do escopo do órgão: responde com a mensagem do órgão, sem IA (não vale em avaliação nem em ação automática).
        const termoFora = !au && !va ? A.foraDoEscopo(pergunta, cfg.fora_escopo.termos) : null;
        if (termoFora) {
            await ev('entendimento', `Pedido fora do escopo definido pelo órgão (termo "${termoFora}"): respondi com a mensagem do órgão, sem IA.`);
            return await fechar('concluido', { resposta: A.respostaForaEscopo(cfg), fontes: [], fora_escopo: termoFora });
        }
        if (!A.pronto(cfg)) {
            const m = 'O assistente ainda não foi configurado: falta escolher os modelos do orquestrador e do redator (Painel Administrativo › Assistente).';
            await ev('erro', m);
            return await fechar('erro', { erro: m });
        }
        const capacidades = new Map((await (0, motor_1.modelosDoOrgao)(db, orgId)).map((m) => [`${m.provedor}::${m.id}`, m.capacidades || []]));
        // B3: com a regra "restritos só no Brasil", a chamada é sensível quando as fontes têm documento restrito do acervo
        // ou registro de módulo lido com a marcação de sigilo (D4). Com "tudo no Brasil", o motor recusa qualquer outro.
        const fontes = [];
        const labCfgDoc = (await db.collection('labConfig').doc(orgId).get()).data() || {};
        const exigeBrasil = (0, labProvedores_1.residenciaDe)((_d = labCfgDoc.residencia) === null || _d === void 0 ? void 0 : _d.modo) === 'sensivel';
        const restritos = new Map();
        const sensivel = async () => {
            var _a, _b, _c;
            if (!exigeBrasil)
                return false;
            if (((_a = labCfgDoc.ferramentas) === null || _a === void 0 ? void 0 : _a.restrito) === true && fontes.some((f) => f.link && !f.externa))
                return true;
            const novos = [...new Set(fontes.map((f) => f.doc_id).filter((id) => id && !restritos.has(id)))];
            if (novos.length) {
                const snaps = await db.getAll(...novos.map((id) => db.collection('labDocs').doc(id)), { fieldMask: ['acesso'] });
                for (const s of snaps)
                    restritos.set(s.id, ((_c = (_b = s.data()) === null || _b === void 0 ? void 0 : _b.acesso) === null || _c === void 0 ? void 0 : _c.modo) === 'restrito');
            }
            return fontes.some((f) => restritos.get(f.doc_id) === true);
        };
        // E3: com a pseudonimização ligada, CPF, CNPJ, e-mail e telefone viram marcas em tudo o que vai ao provedor
        // (instruções, histórico, fontes, anexos de texto) e voltam no que o modelo devolve. O mapa vive só neste turno.
        const pseud = cfg.pseudonimizar ? SG.novosPseudonimos() : null;
        const chamarCom = async (lista, rotulo, finalidade, sistemaBruto, mensagensBrutas, max_tokens, json = false, aoVivoBruto, temperatura) => {
            // Com a IA local no ar, nomes de pessoas e endereços também viram marcas ([NOME_1], [END_2]).
            await (0, servicosDocumento_1.aprenderNomes)(pseud, [sistemaBruto, ...mensagensBrutas.flatMap((m) => (typeof m.content === 'string' ? [m.content] : m.content.map((x) => (x.tipo === 'texto' ? x.texto : ''))))]);
            const sistema = pseud ? SG.pseudonimizar(sistemaBruto, pseud) : sistemaBruto;
            const mensagens = pseud ? mensagensBrutas.map((m) => (Object.assign(Object.assign({}, m), { content: typeof m.content === 'string' ? SG.pseudonimizar(m.content, pseud) : m.content.map((x) => (x.tipo === 'texto' ? Object.assign(Object.assign({}, x), { texto: SG.pseudonimizar(x.texto, pseud) }) : x)) }))) : mensagensBrutas;
            const aoVivo = pseud && aoVivoBruto ? (parcial) => aoVivoBruto(SG.restaurarParcial(parcial, pseud)) : aoVivoBruto;
            const sens = await sensivel();
            for (let i = 0; i < lista.length; i++) {
                const m = lista[i];
                try {
                    const r = await (0, motor_1.executarIA)(db, Object.assign({ orgId, uid, nome, finalidade, provedor: m.provedor, modelo: m.modelo, mensagens, sistema, max_tokens, json, aoVivo, sensivel: sens }, (typeof temperatura === 'number' ? { temperatura } : {})));
                    custo += r.custo_brl;
                    await ev('chamada', `${rotulo}: ${m.modelo}`, `${m.provedor}/${m.modelo} · ${r.tokens_entrada} + ${r.tokens_saida} tokens · ${brl(r.custo_brl)} · ${r.ms} ms · chave ${r.fonte === 'orgao' ? 'do órgão' : 'da plataforma'}`);
                    return pseud ? SG.restaurar(r.texto, pseud) : r.texto;
                }
                catch (e) {
                    if (e instanceof ia_1.ErroIA && i < lista.length - 1) {
                        await ev('fallback', `O modelo ${m.modelo} não respondeu agora; continuei com ${lista[i + 1].modelo}.`, e.message);
                        continue;
                    }
                    if (e instanceof motor_1.RecusaResidencia && i < lista.length - 1) {
                        await ev('fallback', `${m.modelo} não tem tratamento declarado no Brasil (regra do órgão); continuei com ${lista[i + 1].modelo}.`, e.message);
                        continue;
                    }
                    throw e;
                }
            }
            throw new ia_1.ErroIA('Nenhum modelo configurado para esta tarefa.', false);
        };
        const avisarPseud = async () => { if (pseud === null || pseud === void 0 ? void 0 : pseud.volta.size)
            await ev('seguranca', `Proteção de dados: ${pseud.volta.size} dado(s) pessoal(is) (${[...pseud.tipos].join(', ')}) foram ao provedor de IA como marcas e voltaram ao lugar na resposta.`); };
        const modelosDe = (papel) => {
            const reserva = papel === 'pesquisador' || papel === 'critico' ? 'orquestrador' : 'redator';
            return cfg.modelos[papel].length ? cfg.modelos[papel] : cfg.modelos[reserva];
        };
        const chamar = (papel, sistema, mensagens, max_tokens, json = false) => chamarCom(modelosDe(papel), A.NOME_PAPEL[papel], `assistente:${papel}`, sistema, mensagens, max_tokens, json);
        // Turnos anteriores (contexto). A6: os que vieram depois do resumo; passando de 10, os mais antigos viram resumo
        // (pelo modelo do orquestrador) e só os 6 últimos seguem inteiros. O compactador também sugere memória (para aprovar).
        // ponytail: a primeira compactação de uma conversa antiga parte dos 11 turnos mais recentes; os de antes ficam fora.
        const resumoAntes = A.resumoDe(conv.resumo);
        const depoisDoResumo = (await cRef.collection('turnos').orderBy('criado_em', 'desc').limit(A.JANELA_MAX + 2).get()).docs
            .filter((x) => { var _a, _b; return x.id !== turnoId && x.data().status === 'concluido' && (((_b = (_a = x.data().criado_em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) > resumoAntes.ate_ms; })
            .slice(0, A.JANELA_MAX + 1).reverse().map((x) => x.data());
        let resumoConversa = resumoAntes.texto;
        let anteriores = depoisDoResumo.slice(-A.JANELA_MAX);
        if (depoisDoResumo.length > A.JANELA_MAX && !au) {
            const velhos = depoisDoResumo.slice(0, depoisDoResumo.length - A.JANELA);
            try {
                // B4: o compactador vê a memória vigente da pessoa para apontar o item que um fato novo substitui.
                const vigente = (await (0, projetos_1.lerMemoria)(db, orgId, uid)).pessoal;
                const lido = A.lerCompactacao(await chamarCom(modelosDe('orquestrador'), 'Compactador', 'assistente:compactar', A.SISTEMA_COMPACTAR, [{ role: 'user', content: A.pedidoCompactar(resumoConversa, velhos, vigente) }], 1500, true));
                if (!lido)
                    throw new ia_1.ErroIA('O compactador não devolveu o resumo no formato pedido.', false);
                resumoConversa = lido.resumo;
                anteriores = depoisDoResumo.slice(-A.JANELA);
                await cRef.update({ resumo: { texto: lido.resumo, ate_ms: velhos[velhos.length - 1].criado_em.toMillis(), turnos: resumoAntes.turnos + velhos.length, em: firestore_1.FieldValue.serverTimestamp() } });
                const comoSugestao = (tipo) => (x) => (Object.assign({ texto: x.texto, tipo }, (x.substitui && vigente[x.substitui - 1] ? { substitui: vigente[x.substitui - 1].id } : {})));
                const sugeridas = await (0, projetos_1.sugerirMemoria)(db, orgId, uid, convId, [...lido.fatos.map(comoSugestao('fato')), ...lido.procedimentos.map(comoSugestao('procedimento'))]);
                await ev('memoria', `Conversa longa: resumi ${velhos.length} turno(s) antigo(s); os ${A.JANELA} últimos seguem inteiros.${sugeridas ? ` Sugeri ${sugeridas} item(ns) para a sua memória: aprove ou descarte em "Sua memória".` : ''}`);
            }
            catch (e) {
                if (!(e instanceof ia_1.ErroIA) && !(e instanceof motor_1.Recusa))
                    throw e;
                await ev('aviso', `Não consegui resumir a conversa agora (${e.message}); segui com os últimos ${A.JANELA_MAX} turnos.`);
            }
        }
        const blocoResumo = resumoConversa ? `RESUMO DA CONVERSA ANTERIOR (turnos mais antigos):\n${resumoConversa}` : '';
        const historico = [blocoResumo, ...anteriores.map((t) => `Pessoa: ${String(t.pergunta).slice(0, 400)}\nAssistente: ${String(t.resposta || '').slice(0, 800)}`)].filter(Boolean).join('\n\n');
        const historicoMsgs = [
            ...(blocoResumo ? [{ role: 'user', content: blocoResumo }, { role: 'assistant', content: 'Entendido: vou considerar o resumo.' }] : []),
            ...anteriores.flatMap((t) => [
                { role: 'user', content: String(t.pergunta).slice(0, 3000) },
                { role: 'assistant', content: String(t.resposta || '').slice(0, 3000) },
            ]),
        ];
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
        // Etapa 9: o perfil da conversa diz quais agentes, skills, pipelines e ferramentas valem.
        // C6: perfil restrito a unidades ou pessoas só vale para quem está nelas; os outros caem no padrão.
        const quemT = perso.perfis.some((f) => f.unidades.length || f.pessoas.length) ? { uid, unidades: await (0, acoes_1.unidadesDa)(db, orgId, uid) } : undefined;
        // Meu assistente: sem escolha na conversa vale o perfil da pessoa, e o que ela escondeu não entra.
        const R = P.resolverComPrefs(perso, turno.perfil, quemT, await lerPrefs(db, orgId, uid, perso, quemT));
        if (turno.perfil && R.perfil && R.perfil.id !== turno.perfil)
            await ev('aviso', `O perfil escolhido não está disponível para você; usei o perfil ${R.perfil.nome}.`);
        const podeBuscar = !!leitor && R.ferramentas.includes('acervo_buscar');
        const podeLer = !!leitor && R.ferramentas.includes('acervo_ler');
        const notas = [];
        /** G2: lacunas declaradas pelos agentes (contrato de saída), levadas à rodada de complemento. */
        const lacunasAgentes = [];
        /** G3: agentes que saíram com confiança baixa ou lacunas, e a nota do crítico (uso agregado, só números). */
        const usoBaixas = new Set();
        const usoLacunas = new Set();
        let notaCritico = null;
        const skillsEmUso = [];
        /** Método do parecerista para o redator, sem repetir quando uma skill em uso já o traz (a "Parecer" da biblioteca v6). */
        const metodo = () => (skillsEmUso.some((k) => k.instrucoes.includes(PR.METODO_PARECERISTA)) ? '' : metodoParecer);
        let plano = [];
        const buscas = [];
        // G1: a taxonomia do órgão dá os filtros que o orquestrador pode pedir na busca.
        const taxonomia = podeBuscar ? (await (0, acervoDados_1.lerIAdoAcervo)(db, orgId)).taxonomia : null;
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
                    trecho: String(((_e = d.ementa) === null || _e === void 0 ? void 0 : _e.assunto) || d.descricao || '').slice(0, 1200), rotulo: ((_f = d.fonte) === null || _f === void 0 ? void 0 : _f.rotulo) || null,
                });
            }
            await ev('contexto', doRegistro.length
                ? `Tela aberta: ${ctx.rotulo}. ${doRegistro.length} documento(s) dele no acervo entraram como fonte: ${fontes.map((f) => `[${f.n}] ${f.titulo}`).join('; ')}.`
                : `Tela aberta: ${ctx.rotulo}. O registro não está no acervo (ou você não o vê por lá); só as ferramentas dos módulos, se ligadas no perfil, o leem ao vivo.`);
        }
        // ---- Etapa 12: memória (órgão + pessoal) vai ao redator; o projeto da conversa dá instruções e fontes fixas.
        const memoria = await (0, projetos_1.lerMemoria)(db, orgId, uid);
        const blocoMem = PJ.blocoMemoria(memoria.orgao, memoria.pessoal);
        if (blocoMem)
            await ev('memoria', `Memória considerada: ${memoria.orgao.length} item(ns) do órgão e ${memoria.pessoal.length} seu(s).`);
        // ---- B6: cache por sentido (desligado por padrão). Só a primeira pergunta da conversa, da mesma pessoa, sem anexos,
        // tela, pipeline nem ações, com o mesmo esforço, perfil, projeto, memória, instruções e redator. As fontes da resposta
        // guardada são conferidas agora: se alguma sumiu, mudou depois ou a pessoa não a vê mais, responde de novo.
        const sc = cfg.cache_semantico;
        let semantico = null;
        if (sc.ligado && !au && !va && turno.sem_cache !== true && !anteriores.length && !resumoConversa && !anexos.length && !imagens.length
            && !turno.contexto && !turno.pipeline && (turno.modo || 'perguntar') === 'perguntar') {
            const vet = await (0, vetores_1.lerVetores)(db, orgId);
            if (!vet.ativo)
                await ev('aviso', 'O cache por sentido está ligado, mas o órgão não escolheu o modelo de vetores (IA do acervo): segui sem ele.');
            else {
                const emb = await (0, motor_2.executarEmbedding)(db, Object.assign(Object.assign({ orgId, uid, nome, finalidade: 'assistente:cache' }, vet.ativo), { textos: [pergunta.slice(0, 2000)], dimensao: (0, labTrechos_1.dimensaoPedida)(vet.ativo.modelo) }));
                custo += emb.custo_brl;
                const vetor = (0, labTrechos_1.ajustarVetor)(emb.vetores[0] || [], vet.ativo.modelo);
                const chave = (0, crypto_1.createHash)('sha256').update(JSON.stringify([esforcoId, ((_g = R.perfil) === null || _g === void 0 ? void 0 : _g.id) || null, R.skills.map((k) => k.id).join(), R.pipelines.map((x) => x.id).join(), conv.projeto || null, blocoMem, cfg.identidade, cfg.modelos.redator, (0, labTrechos_1.chaveModelo)(vet.ativo)])).digest('hex');
                const guardadas = (await db.collection(exports.COL_CACHE_SEMANTICO).where('organization_id', '==', orgId).where('uid', '==', uid).where('chave', '==', chave).orderBy('criado_em', 'desc').limit(100).get())
                    .docs.map((d) => { var _a, _b, _c, _d; return (Object.assign(Object.assign({}, d.data()), { vetor: (d.data().vetor || []), expira_ms: ((_b = (_a = d.data().expira_em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0, criado_ms: ((_d = (_c = d.data().criado_em) === null || _c === void 0 ? void 0 : _c.toMillis) === null || _d === void 0 ? void 0 : _d.call(_c)) || 0 })); });
                const achada = A.maisParecida(vetor, guardadas, 1 - (1 - sc.limiar) * (0, labTrechos_1.escalaDistancia)(vet.ativo), Date.now());
                semantico = { ref: db.collection(exports.COL_CACHE_SEMANTICO).doc(), chave, vetor };
                if (achada === null || achada === void 0 ? void 0 : achada.resposta) {
                    const ids = [...new Set((achada.fontes || []).map((f) => f.doc_id).filter(Boolean))];
                    const vivos = (await Promise.all(ids.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id).get())))
                        .filter((x) => {
                        var _a, _b;
                        return x.exists && x.data().organization_id === orgId && !x.data().excluido
                            && (((_b = (_a = x.data().atualizado_em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) <= achada.criado_ms;
                    })
                        .map((x) => ({ id: x.id, d: x.data() }));
                    if (leitor && vivos.length)
                        await leitor.conferirFontes(vivos);
                    const fontesOk = vivos.length === ids.length && (!ids.length || (!!leitor && vivos.every((x) => leitor.ve(x.id, x.d))));
                    if (fontesOk) {
                        const quando = new Date(achada.criado_ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
                        await ev('cache', `Resposta reaproveitada de uma pergunta parecida (${Math.round(achada.similaridade * 100)}% de semelhança) que você fez em ${quando}: "${String(achada.pergunta || '').slice(0, 200)}". As fontes foram conferidas agora. O redator não foi chamado. Para gerar outra, use "Responder de novo".`);
                        return await fechar('concluido', Object.assign({ resposta: achada.resposta, fontes: achada.fontes || [], plano: [], cache_semantico: { pergunta: String(achada.pergunta || ''), similaridade: achada.similaridade } }, (achada.conferencia ? { conferencia: achada.conferencia } : {})));
                    }
                    await ev('cache', 'Havia uma resposta para uma pergunta parecida, mas alguma fonte dela mudou, saiu do acervo ou você não a vê mais: respondi de novo.');
                }
            }
        }
        let projeto = null;
        const leitoresProjeto = [];
        if (conv.projeto) {
            const r = await (0, projetos_1.projetoDe)(db, orgId, uid, conv.projeto);
            if ('aviso' in r)
                await ev('aviso', r.aviso);
            else {
                projeto = r;
                const pj = r.d;
                if (pj.instrucoes)
                    perguntaComTela = `${perguntaComTela}\n(Conversa do projeto «${pj.nome}». Instruções do projeto: ${pj.instrucoes})`;
                let fixos = [];
                if (leitor && (pj.docs || []).length) {
                    const snaps = await db.getAll(...pj.docs.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id)));
                    const vivos = snaps.filter((x) => x.exists && x.data().organization_id === orgId && !x.data().excluido).map((x) => ({ id: x.id, d: x.data() }));
                    await leitor.conferirFontes(vivos);
                    fixos = vivos.filter((x) => leitor.ve(x.id, x.d));
                    for (const { id, d } of fixos) {
                        if (vistas.has(`${id}:0`))
                            continue;
                        vistas.add(`${id}:0`);
                        fontes.push({ n: fontes.length + 1, doc_id: id, titulo: String(d.titulo || 'Documento'), pag_ini: 0, pag_fim: 0, trecho: String(((_h = d.ementa) === null || _h === void 0 ? void 0 : _h.assunto) || d.descricao || d.inicio || '').slice(0, 1200), rotulo: ((_j = d.fonte) === null || _j === void 0 ? void 0 : _j.rotulo) || null });
                    }
                }
                if (leitor)
                    for (const col of pj.colecoes || [])
                        leitoresProjeto.push((0, acervo_1.leitorDoAcervo)(db, orgId, vinculo, eu, { colecao: col }));
                const fora = (pj.docs || []).length - fixos.length;
                await ev('projeto', `Projeto: ${pj.nome}.${fixos.length ? ` ${fixos.length} documento(s) fixo(s) entraram como fonte.` : ''}${leitoresProjeto.length ? ` As buscas olham primeiro ${leitoresProjeto.length} coleção(ões) do projeto.` : ''}${fora > 0 ? ` ${fora} documento(s) do projeto ficaram de fora (você não os vê ou o acervo está desligado).` : ''}`);
            }
        }
        await ev('entendimento', `Pedido recebido. Esforço: ${A.NOME_ESFORCO[esforcoId]} (até ${esf.iteracoes} passos e ${brl(esf.teto_brl)} na pesquisa).`);
        /** Busca híbrida com o acesso de quem pergunta; novas fontes entram numeradas. */
        const buscar = async (consulta, quem, filtros = null) => {
            var _a, _b;
            if (!leitor || !podeBuscar) {
                buscas.push({ consulta, achou: 0 });
                return 0;
            }
            await ev('busca', `${quem}: buscando "${consulta}"${filtros ? ` (filtros: ${A.textoFiltros(filtros)})` : ''}.`);
            // Etapa 12: as coleções do projeto vêm primeiro; depois o acervo todo (sempre com o acesso de quem pergunta).
            const achados = [];
            const rodar = async (f) => {
                for (const l of [...leitoresProjeto, leitor]) {
                    try {
                        const r = await l.buscarHibrido(consulta, f || undefined);
                        if (r.aviso && l === leitor)
                            await ev('aviso', r.aviso);
                        achados.push(...r.itens);
                    }
                    catch (e) {
                        if (!(e instanceof labAcervo_1.InvalidoAcervo))
                            throw e;
                    }
                }
            };
            await rodar(filtros);
            // G1: filtro que não acha nada é tentado de novo sem filtro, uma vez.
            if (filtros && !achados.length) {
                await ev('aviso', 'Nada com esses filtros: refiz a busca sem eles.');
                filtros = null;
                await rodar(null);
            }
            // 6.79: páginas da wiki do órgão (revistas por quem cura) vêm antes dos demais achados da mesma busca.
            const daWiki = (it) => (it.etiquetas || []).includes(labWiki_1.ETIQUETA_WIKI);
            achados.sort((a, b) => Number(daWiki(b)) - Number(daWiki(a)));
            let novas = 0;
            for (const it of achados) {
                if (novas >= esf.fontes)
                    break;
                const t = (_a = it.achado) === null || _a === void 0 ? void 0 : _a.trecho;
                const chave = `${it.id}:${(t === null || t === void 0 ? void 0 : t.pag_ini) || 0}`;
                if (vistas.has(chave))
                    continue;
                vistas.add(chave);
                novas++;
                fontes.push({
                    n: fontes.length + 1, doc_id: it.id, titulo: it.titulo, pag_ini: (t === null || t === void 0 ? void 0 : t.pag_ini) || 0, pag_fim: (t === null || t === void 0 ? void 0 : t.pag_fim) || 0,
                    trecho: ((t === null || t === void 0 ? void 0 : t.texto) || it.trecho || it.ementa_assunto || it.descricao || '').slice(0, 1200), rotulo: ((_b = it.fonte) === null || _b === void 0 ? void 0 : _b.rotulo) || (daWiki(it) ? 'Wiki do órgão' : null),
                });
            }
            buscas.push(Object.assign({ consulta, achou: novas }, (filtros ? { filtros: A.textoFiltros(filtros) } : {})));
            await ev('fonte', novas ? `Encontrei ${novas} fonte(s): ${fontes.slice(-novas).map((f) => `[${f.n}] ${f.titulo}`).join('; ')}` : 'A busca não trouxe fontes novas.');
            return novas;
        };
        /** Agente do órgão: busca própria (se a ferramenta dele e a do perfil estiverem ligadas) e uma chamada com as instruções e skills dele. */
        const rodarAgente = async (ag, tarefa, extra, buscarAntes = true) => {
            rota.add(ag.id);
            await ev('agente', `Agente ${ag.nome}: ${tarefa.slice(0, 200)}`);
            if (buscarAntes && ag.ferramentas.includes('acervo_buscar'))
                await buscar(tarefa.slice(0, 300), `Agente ${ag.nome}`);
            const sks = perso.skills.filter((k) => k.ativo && ag.skills.includes(k.id));
            // C2: contexto isolado — o agente recebe a tarefa, o pedido e as fontes, sem as notas dos outros agentes (o que
            // ele precisar de outro passo vem na tarefa); devolve no contrato de saída, e a trilha mostra a confiança.
            const lista = ag.modelos.length ? ag.modelos : cfg.modelos.orquestrador;
            const msgs = [{ role: 'user', content: `TAREFA: ${tarefa}\n\nPEDIDO DA PESSOA: ${perguntaComTela}${extra ? `\n\n${extra}` : ''}\n\n${A.blocoFontes(fontes, leituras, anexos)}` }];
            let texto = (await chamarCom(lista, `Agente ${ag.nome}`, `assistente:agente:${ag.id}`, P.sistemaAgente(ag, sks), msgs, 1500, false, undefined, ag.temperatura)).trim().slice(0, 6000);
            let nota = A.lerNotaAgente(texto);
            // D3 (supervisor, como no Lexio): saída fora do contrato com reserva configurada → uma nova tentativa no modelo reserva.
            if (!nota.confianca && lista.length > 1 && !(await parou())) {
                await ev('agente', `Agente ${ag.nome}: a resposta veio fora do formato; tentando de novo com o modelo reserva.`);
                const outra = (await chamarCom(lista.slice(1), `Agente ${ag.nome} (reserva)`, `assistente:agente:${ag.id}`, P.sistemaAgente(ag, sks), msgs, 1500, false, undefined, ag.temperatura)).trim().slice(0, 6000);
                const n2 = A.lerNotaAgente(outra);
                if (outra && (n2.confianca || !texto)) {
                    texto = outra;
                    nota = n2;
                }
            }
            lacunasAgentes.push(...nota.lacunas.map((x) => `${ag.nome}: ${x}`));
            if (nota.confianca === 'baixa')
                usoBaixas.add(ag.id);
            if (nota.lacunas.length)
                usoLacunas.add(ag.id);
            if (nota.confianca)
                await ev('agente', `Agente ${ag.nome}: confiança ${A.NOME_CONFIANCA[nota.confianca]}${nota.lacunas.length ? `; lacunas: ${nota.lacunas.join('; ').slice(0, 200)}` : ''}.`);
            return texto;
        };
        /** Skill: instruções vão ao redator; documentos de referência entram como fontes (com o acesso de quem pergunta). */
        const carregarSkill = async (sk) => {
            var _a, _b;
            rota.add(sk.id);
            await ev('skill', `Skill em uso: ${sk.nome}.`);
            if (!leitor || !sk.referencias.length)
                return;
            const snaps = await Promise.all(sk.referencias.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id).get()));
            const vivos = snaps.filter((x) => x.exists && x.data().organization_id === orgId && !x.data().excluido).map((x) => ({ id: x.id, d: x.data() }));
            await leitor.conferirFontes(vivos);
            for (const { id, d } of vivos.filter((x) => leitor.ve(x.id, x.d))) {
                if (vistas.has(`${id}:0`))
                    continue;
                vistas.add(`${id}:0`);
                fontes.push({ n: fontes.length + 1, doc_id: id, titulo: String(d.titulo || 'Documento'), pag_ini: 0, pag_fim: 0, trecho: String(((_a = d.ementa) === null || _a === void 0 ? void 0 : _a.assunto) || d.descricao || d.inicio || '').slice(0, 1200), rotulo: ((_b = d.fonte) === null || _b === void 0 ? void 0 : _b.rotulo) || null });
            }
            const fora = sk.referencias.length - vivos.filter((x) => leitor.ve(x.id, x.d)).length;
            if (fora)
                await ev('aviso', `${fora} documento(s) de referência da skill ${sk.nome} não estão acessíveis para você e ficaram de fora.`);
        };
        /** Pipeline: grupos de passos em sequência; passos "junto com o anterior" em paralelo. Devolve a saída do último passo. */
        const rodarPipeline = async (pl, entrada) => {
            rota.add(pl.id);
            await ev('pipeline', `Pipeline ${pl.nome}: ${pl.passos.length} passo(s).`);
            // D1: a skill da peça final vai ao redator dos passos (e traz a checagem dela).
            const skPl = pl.skill ? R.skills.find((k) => k.id === pl.skill) : undefined;
            if (skPl && !skillsEmUso.includes(skPl)) {
                skillsEmUso.push(skPl);
                await carregarSkill(skPl);
            }
            const saidas = {};
            let ultima = '';
            for (const grupo of P.gruposDePassos(pl.passos)) {
                if (await parou())
                    break;
                if (custo >= esf.teto_brl) {
                    await ev('aviso', `O teto de custo do esforço (${brl(esf.teto_brl)}) foi atingido no meio do pipeline: parei nos passos feitos.`);
                    break;
                }
                if (Date.now() > ate - 120000) {
                    await ev('aviso', 'O tempo do turno está acabando: parei o pipeline nos passos feitos.');
                    break;
                }
                // C3: passo com condição pula sem custo quando a saída do passo anterior não a atende.
                const rodam = [];
                for (const ps of grupo) {
                    const c = P.passoRoda(ps, saidas);
                    if (c.roda) {
                        rodam.push(ps);
                        if (c.motivo)
                            await ev('pipeline', `Passo «${ps.titulo}»: roda, porque ${c.motivo}.`);
                    }
                    else {
                        saidas[ps.id] = '';
                        await ev('pipeline', `Passo «${ps.titulo}» pulado: ${c.motivo}.`);
                    }
                }
                for (const ps of rodam)
                    if (ps.buscar)
                        await buscar(P.preencher(ps.buscar, entrada, saidas).slice(0, 300), `Pipeline ${pl.nome}, ${ps.titulo}`);
                const feitos = await Promise.all(rodam.map(async (ps) => {
                    const anteriores = P.anterioresNaoUsados(ps.instrucao, saidas);
                    const instr = `PASSO DO PIPELINE «${ps.titulo}»: ${P.preencher(ps.instrucao, entrada, saidas)}${anteriores ? `\n\n${anteriores}` : ''}`;
                    const ag = perso.agentes.find((x) => x.id === ps.agente);
                    if (ag)
                        return [ps.id, await rodarAgente(ag, instr, `ENTRADA: ${entrada}`)];
                    await ev('agente', `Pipeline ${pl.nome}, ${ps.titulo}: ${ps.agente === 'redator' ? 'Redator' : 'Pesquisador'}.`);
                    const papel = ps.agente === 'pesquisador' ? 'pesquisador' : 'redator';
                    const sistema = papel === 'redator' ? [A.sistemaRedator(cfg.identidade), blocoMem, metodo(), ...skillsEmUso.map(P.blocoSkill)].filter(Boolean).join('\n\n')
                        : 'Você é o PESQUISADOR. Extraia das fontes só o que a instrução pede, fiel ao original, citando [N] e a página. Até 400 palavras.';
                    const t = await chamar(papel, sistema, [{ role: 'user', content: `ENTRADA: ${entrada}\n\n${instr}\n\n${A.blocoFontes(fontes, leituras, anexos, notas)}` }], esf.max_tokens);
                    return [ps.id, t.trim()];
                }));
                for (const [id, t] of feitos) {
                    saidas[id] = t;
                    if (t)
                        ultima = t;
                }
            }
            return ultima;
        };
        const marcarPasso = async (passo) => {
            var _a;
            if (!passo || !plano.length)
                return;
            plano = plano.map((p, i) => (Object.assign(Object.assign({}, p), { feito: p.feito || i < passo - 1 })));
            await tRef.update({ plano });
            await naBarra({ feitos: plano.filter((x) => x.feito).length, etapa: ((_a = plano.find((x) => !x.feito)) === null || _a === void 0 ? void 0 : _a.texto) || 'Escrevendo a resposta' });
        };
        // ---- Etapa 10: ferramentas de leitura dos módulos, com a identidade de quem pergunta.
        const ativosMod = await (0, ferramentas_1.gruposAtivos)(db, org);
        const ops = F.operacoesDe(R.ferramentas, ativosMod);
        const ctxF = Object.assign({ db, orgId, uid, nome, org, restrito: ((_l = (_k = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _k === void 0 ? void 0 : _k.ferramentas) === null || _l === void 0 ? void 0 : _l.restrito) === true }, (au ? { rotulo: `${nome} (ação automática «${au.nome}»)` } : {}));
        // ---- Etapa 13: conectores que o órgão ligou (só se o perfil tiver a ferramenta "conectores"); até 6 chamadas por turno.
        const cfgCon = R.ferramentas.includes('conectores') ? await (0, conectores_1.lerConectores)(db, orgId) : null;
        const opsCon = cfgCon ? K.operacoesConectores(cfgCon) : [];
        let usosCon = 0;
        const conectar = async (op, bruto, quem) => {
            let a = bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {};
            // A10 (LLM02): dados pessoais não saem do SIGO para web, páginas, GitHub ou MCP (o DataJud recebe só o número CNJ).
            if (op !== 'datajud_processo') {
                const m = SG.mascararArgs(a);
                if (m.tipos.length) {
                    a = m.valor;
                    await ev('aviso', `Proteção de dados: tirei ${m.tipos.join(', ')} do que ia para fora do SIGO (${op}).`);
                }
            }
            const desc = Object.entries(a).filter(([k]) => k !== 'args').map(([k, v]) => `${k}=${String(v).slice(0, 80)}`).join(', ');
            await ev('ferramenta', `${quem === 'Consulta ao módulo' ? 'Conector externo' : quem}: ${op}${desc ? ` (${desc})` : ''}.`);
            try {
                if (!cfgCon || !opsCon.some((o) => o.id === op))
                    throw new ferramentas_1.AvisoFerramenta('Este conector não está disponível neste perfil ou no órgão.');
                if (++usosCon > 6)
                    throw new ferramentas_1.AvisoFerramenta('Até 6 chamadas a conectores por resposta.');
                const r = await (0, conectores_1.usarConector)({ db, orgId, uid, nome }, cfgCon, op, a);
                const n = fontes.length + 1;
                fontes.push({ n, doc_id: '', titulo: r.titulo, pag_ini: 0, pag_fim: 0, trecho: r.texto.slice(0, 2000), rotulo: null, link: r.link, externa: true });
                leituras[String(n)] = r.texto;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 1 });
                await ev('fonte', `[${n}] ${r.titulo}`);
            }
            catch (e) {
                if (!(e instanceof ferramentas_1.AvisoFerramenta))
                    throw e;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 0 });
                await ev('aviso', e.message);
            }
        };
        // 6.72: relatórios pedidos neste turno (só o pedido; o arquivo é refeito quando a pessoa baixa).
        const relatorios = [];
        /** Uma consulta a um módulo: o resultado vira fonte numerada com o link da tela; falta de acesso vira aviso. */
        const consultar = async (op, bruto, quem) => {
            if (K.OPS_CONECTORES.has(op))
                return conectar(op, bruto, quem);
            const a = F.argsLimpos(bruto);
            const spec = op === 'relatorio' ? RL.specLimpa(bruto) : null;
            const desc = Object.entries(spec || a).filter(([k, v]) => v && !(k === 'dias' && v === 30)).map(([k, v]) => `${k}=${v}`).join(', ');
            await ev('ferramenta', `${quem}: ${op}${desc ? ` (${desc})` : ''}.`);
            try {
                // 6.71: as operações da central (andamento da IA, erros, uso, situação) valem em qualquer perfil.
                if (op === 'relatorio' && relatorios.length >= 4)
                    throw new ferramentas_1.AvisoFerramenta('Até 4 relatórios por resposta: peça o resto em seguida.');
                const r = op === 'relatorio' ? await (0, relatorios_1.consultarRelatorio)(ctxF, bruto, { permitidos: R.ferramentas, ativos: ativosMod })
                    : CT.OP_OPERACAO.has(op) ? await (0, central_1.consultarCentral)(ctxF, op, a, bruto) : await (0, ferramentas_1.consultarModulo)(ctxF, op, a, R.ferramentas, ativosMod);
                const rel = r.relatorio;
                // O mesmo pedido duas vezes (a pré-consulta e o modelo) vira um cartão só.
                if (rel && !relatorios.some((x) => JSON.stringify(x.spec) === JSON.stringify(rel.spec))) {
                    relatorios.push(Object.assign({ id: `r${relatorios.length + 1}` }, rel));
                    await tRef.update({ relatorios });
                }
                const n = fontes.length + 1;
                fontes.push({ n, doc_id: '', titulo: r.titulo, pag_ini: 0, pag_fim: 0, trecho: r.texto.slice(0, 2000), rotulo: null, link: r.link });
                leituras[String(n)] = r.texto;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 1 });
                await ev('fonte', `[${n}] ${r.titulo}`);
                return 1;
            }
            catch (e) {
                if (!(e instanceof ferramentas_1.AvisoFerramenta))
                    throw e;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 0 });
                await ev('aviso', e.message);
                return 0;
            }
        };
        // ---- Etapa 11 (D5): ações nos módulos que a pessoa pode comandar agora (órgão ligou + atribuição; a tela confere o resto).
        const modo = L.modoDe(turno.modo);
        const cfgAcoes = await (0, acoes_1.lerConfigAcoes)(db, orgId);
        const minhasUnidades = await (0, acoes_1.unidadesDa)(db, orgId, uid);
        const minhasAcoes = L.acoesDa(cfgAcoes, uid, minhasUnidades, ativosMod);
        const propostas = [];
        // Etapa 14: emergência do órgão ou da plataforma faz tudo virar proposta; o modo da ação automática decide o que roda sozinho.
        const trava = minhasAcoes.length ? await require('./automacoes').motivoAgirParado(db, orgId) : null;
        if ((trava === null || trava === void 0 ? void 0 : trava.motivo) && (au || modo === 'automatico'))
            await ev('aviso', `${trava.motivo} Nada roda sozinho: as ações ficam como propostas.`);
        let itensAuto = 0;
        // A10 (LLM01 e LLM06): conteúdo de fora do SIGO, ou com cara de ordem para a IA, deixa o turno "contaminado":
        // daí em diante nenhuma ação roda sozinha (nem no modo automático, nem em ação automática); vira proposta.
        const conferidas = new Set();
        let contaminado = '';
        let avisouContaminado = false;
        const conferirSeguranca = async () => {
            for (const x of anexos) {
                const k = `anexo:${x.n}`;
                if (conferidas.has(k))
                    continue;
                conferidas.add(k);
                if (SG.suspeitaInjecao(x.texto)) {
                    contaminado = 'texto com cara de ordem para a IA';
                    await ev('aviso', `O anexo ${x.n} (${x.nome}) tem texto que parece uma ordem para a IA. Tratei como dado, sem segui-lo; confira a resposta.`);
                }
            }
            for (const f of fontes) {
                const t = leituras[String(f.n)] || f.trecho;
                const k = `${f.n}:${t.length}`;
                if (conferidas.has(k))
                    continue;
                conferidas.add(k);
                if (f.externa && !contaminado)
                    contaminado = 'conteúdo de fora do SIGO';
                if (SG.suspeitaInjecao(`${f.titulo}\n${t}`)) {
                    contaminado = 'texto com cara de ordem para a IA';
                    await ev('aviso', `A fonte [${f.n}] tem texto que parece uma ordem para a IA. Tratei como dado, sem segui-lo; confira a resposta.`);
                }
            }
        };
        const propor = async (id, bruto) => {
            const acao = minhasAcoes.find((x) => x.id === id);
            if (!acao) {
                await ev('aviso', L.podeComandar(cfgAcoes, id, uid, minhasUnidades) || `A ação "${id}" não está disponível.`);
                return;
            }
            if (propostas.length >= 5) {
                await ev('aviso', 'Até 5 propostas de ação por resposta: peça o resto em seguida.');
                return;
            }
            try {
                let pr = await (0, acoes_1.prepararProposta)(ctxF, acao, L.argsAcao(acao, bruto));
                if (au) {
                    // Limite de itens da ação automática: o que passar fica de fora (aviso na trilha).
                    const livres = Math.max(0, au.max_itens - itensAuto);
                    const pend = pr.itens.filter((x) => x.situacao === 'pendente');
                    if (pend.length > livres) {
                        const fora = new Set(pend.slice(livres));
                        pr = Object.assign(Object.assign({}, pr), { itens: pr.itens.filter((x) => !fora.has(x)) });
                        await ev('aviso', `Limite da ação automática: ${fora.size} registro(s) ficaram de fora (até ${au.max_itens} por execução).`);
                    }
                    itensAuto += Math.min(pend.length, livres);
                    if (!pr.itens.some((x) => x.situacao === 'pendente'))
                        return;
                }
                const validos = pr.itens.filter((x) => x.situacao === 'pendente').length;
                await conferirSeguranca();
                const sozinhaAntes = !(trava === null || trava === void 0 ? void 0 : trava.motivo) && (au ? !au.simular && U.rodaNaAutomacao(au.modo, acao, (trava === null || trava === void 0 ? void 0 : trava.irreversiveis) === true) : L.rodaSozinha(cfgAcoes, acao.id, modo));
                if (sozinhaAntes && contaminado && !avisouContaminado) {
                    avisouContaminado = true;
                    await ev('aviso', `Proteção contra injeção: entrou ${contaminado} nesta resposta, então as ações ficam como propostas para aprovação, sem rodar sozinhas.`);
                }
                const sozinha = (trava === null || trava === void 0 ? void 0 : trava.motivo) || contaminado ? false
                    : au ? !au.simular && U.rodaNaAutomacao(au.modo, acao, (trava === null || trava === void 0 ? void 0 : trava.irreversiveis) === true)
                        : L.rodaSozinha(cfgAcoes, acao.id, modo);
                if (sozinha) {
                    pr = Object.assign(Object.assign({}, (await (0, acoes_1.executarProposta)(ctxF, pr))), { automatica: true });
                    await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_EXECUTADA', pr, convId, turnoId, au ? { automacao: au.id, execucao: au.exec } : {}, au === null || au === void 0 ? void 0 : au.nome);
                    await ev('acao', `Feito ${au ? `pela ação automática «${au.nome}»` : 'no modo automático'}: ${pr.nome} em ${pr.itens.filter((x) => x.situacao === 'feito').length} de ${validos} registro(s).`);
                }
                else if (au === null || au === void 0 ? void 0 : au.simular) {
                    pr = Object.assign(Object.assign({}, pr), { situacao: 'simulada' });
                    await ev('acao', `Simulação: faria ${pr.nome} em ${validos} registro(s). Nada foi executado.`);
                }
                else
                    await ev('acao', `Proposta preparada: ${pr.nome} em ${validos} registro(s). Aguarda ${au ? 'a aprovação da pessoa responsável' : 'sua aprovação'}${pr.irreversivel ? ' (irreversível: pede confirmação expressa)' : ''}.`);
                propostas.push(pr);
                await tRef.update({ propostas });
                notas.push({ de: 'Ações nos módulos', texto: (0, acoes_1.resumoProposta)(pr) });
            }
            catch (e) {
                if (!(e instanceof L.InvalidoAcao || e instanceof ferramentas_1.AvisoFerramenta))
                    throw e;
                await ev('aviso', `Não deu para preparar "${acao.nome}": ${e.message}`);
            }
        };
        const blocoAcoes = minhasAcoes.length ? `${L.blocoAcoes(minhasAcoes)}\nMODO DA CONVERSA: ${L.NOME_MODO[modo]}.${modo === 'planejar' ? ' Proponha todas as ações do pedido; a pessoa aprova o plano inteiro de uma vez.' : ''}` : '';
        // Contexto da tela: com a ferramenta do módulo ligada, o registro é lido ao vivo (o acervo só tem o que a fonte interna pôs).
        if (ctx && F.OPERACAO.get(ferramentas_1.ABRIR_DO_MODULO[ctx.modulo] || '') && ops.some((o) => o.id === ferramentas_1.ABRIR_DO_MODULO[ctx.modulo])) {
            await consultar(ferramentas_1.ABRIR_DO_MODULO[ctx.modulo], { registro: ctx.id }, 'Tela aberta');
        }
        // 6.71: pergunta sobre o andamento da IA já chega ao orquestrador com a leitura ao vivo (nunca "não sei").
        const labAgora = (0, laboratorio_1.labDoOrgao)(org);
        const mapa = CT.mapaSigo(ativosMod, { acervo: labAgora.acervo.ativo, assistente: labAgora.assistente.ativo, agente: labAgora.agente_tela.ativo });
        if (CT.perguntaSobreAndamento(pergunta))
            await consultar('ia_andamento', {}, 'IA do órgão');
        // 6.72: pedido de relatório ou planilha de um tema já chega com os números lidos (o modelo não copia registros).
        else {
            const pr = RL.pedidoDeRelatorio(pergunta);
            if (pr)
                await consultar('relatorio', pr, 'Relatório');
        }
        // Etapa 12: registros fixos do projeto, lidos ao vivo pela função da tela com o acesso de quem pergunta.
        for (const r of ((projeto === null || projeto === void 0 ? void 0 : projeto.d.registros) || [])) {
            if (await parou())
                break;
            await ev('ferramenta', `Projeto: abrindo ${PJ.NOME_MODULO_REGISTRO[r.modulo]}, ${r.titulo}.`);
            try {
                const a = await (0, projetos_1.abrirRegistro)(ctxF, r, ativosMod);
                const n = fontes.length + 1;
                fontes.push({ n, doc_id: '', titulo: a.titulo, pag_ini: 0, pag_fim: 0, trecho: a.texto.slice(0, 2000), rotulo: null, link: a.link });
                leituras[String(n)] = a.texto;
                await ev('fonte', `[${n}] ${a.titulo}`);
            }
            catch (e) {
                if (!(e instanceof ferramentas_1.AvisoFerramenta))
                    throw e;
                await ev('aviso', `Registro do projeto fora: ${r.titulo} (${e.message})`);
            }
        }
        const comPerso = R.agentes.length + R.skills.length + R.pipelines.length > 0;
        if (R.perfil)
            await ev('entendimento', `Perfil: ${R.perfil.nome}.`);
        // ---- B1: conferência das citações frase a frase (regras sem custo; verificador de IA se o órgão ligou e `comIA`).
        const conferirTexto = async (r, comIA) => {
            if (cfg.conferencia === 'desligada')
                return null;
            const textosFontes = Object.fromEntries(fontes.map((f) => [f.n, leituras[String(f.n)] || f.trecho]));
            const afs = CF.afirmacoes(r);
            const regras = CF.conferirRegras(afs, textosFontes, fontes.length);
            let ia = null;
            if (cfg.conferencia === 'ia' && afs.length && comIA) {
                ia = CF.lerVerificador(await chamar('critico', CF.SISTEMA_VERIFICADOR, [{ role: 'user', content: CF.pedidoVerificador(afs, A.blocoFontes(fontes, leituras, [])) }], 1200, true), afs);
                if (!ia)
                    await ev('aviso', 'O verificador de citações não respondeu de forma legível; ficou só a conferência por regras.');
            }
            const c = CF.juntar(cfg.conferencia, afs.length, regras, ia);
            await ev('conferencia', CF.resumoConferencia(c));
            return c;
        };
        // ---- D1: checagem da peça sem IA (regras das skills em uso e normas revogadas).
        const checarPeca = async (r) => {
            const c = CK.checar(r, skillsEmUso);
            // Etapa 5 da legislação: artigo citado que não existe na lei e lei revogada, pelo acervo (docs/LEGISLACAO.md).
            if (ativosMod.legislacao)
                c.avisos.push(...await (0, ferramentas_1.avisosLegislacao)(r, c.avisos));
            if (!skillsEmUso.some((k) => k.checagem.length) && !c.avisos.length)
                return null;
            await ev('conferencia', CK.resumoChecagem(c));
            return c;
        };
        const motivosChecagem = (c) => [...((c === null || c === void 0 ? void 0 : c.falhas.length) ? [`checagem da peça: ${c.falhas.join('; ')}`] : []), ...((c === null || c === void 0 ? void 0 : c.avisos.length) ? [`confira: ${c.avisos.join('; ')}`] : [])];
        // Pipeline escolhido pela pessoa: roda a receita direto, sem orquestrador nem redator (C3: com revisão final, se ligada).
        if (turno.pipeline) {
            const pl = R.pipelines.find((x) => x.id === turno.pipeline);
            if (!pl) {
                const m = 'Este pipeline não está mais disponível no perfil.';
                await ev('erro', m);
                return await fechar('erro', { erro: m });
            }
            let resposta = await rodarPipeline(pl, perguntaComTela);
            if (await parou()) {
                await ev('parado', 'Parado por você.');
                return await fechar('parado', { fontes });
            }
            if (!resposta)
                throw new ia_1.ErroIA('O pipeline não produziu saída.', false);
            // C3: revisão final do pipeline rodado direto — conferência das citações (como o órgão configurou) e crítico;
            // abaixo da nota mínima ou com citação a conferir, o redator reescreve uma vez.
            let conferenciaP = null;
            let checagemP = await checarPeca(resposta);
            if (pl.revisar && !(await parou())) {
                await ev('critica', `Revisão final do pipeline ${pl.nome}.`);
                conferenciaP = await conferirTexto(resposta, true);
                const baseP = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos)}`;
                const nota = A.lerNota(await chamar('critico', A.SISTEMA_CRITICO, [{ role: 'user', content: `${baseP}\n\nRESPOSTA:\n${resposta}` }], 600, true));
                if (!nota)
                    await ev('aviso', 'O crítico não deu uma nota legível; mantive a saída do pipeline.');
                else
                    await ev('critica', `Crítico: ${A.textoNota(nota)}${nota.problemas.length ? `. Observações: ${nota.problemas.join('; ')}` : '.'}`);
                const motivos = [...(nota && nota.nota < cfg.nota_minima ? nota.problemas : []), ...((conferenciaP === null || conferenciaP === void 0 ? void 0 : conferenciaP.problemas.length) ? [`citações a conferir: ${CF.pedidoCorrecao(conferenciaP)}`] : []), ...motivosChecagem(checagemP)];
                if ((nota && nota.nota < cfg.nota_minima) || (conferenciaP === null || conferenciaP === void 0 ? void 0 : conferenciaP.problemas.length) || (checagemP === null || checagemP === void 0 ? void 0 : checagemP.falhas.length)) {
                    const nova = (await chamar('redator', [A.sistemaRedator(cfg.identidade), blocoMem, metodo()].filter(Boolean).join('\n\n'), [{ role: 'user', content: `${baseP}\n\nRASCUNHO DO PIPELINE:\n${resposta}\n\nREESCREVA mantendo a estrutura e corrigindo: ${motivos.join('; ') || 'fidelidade às fontes'}. Cada número, data, artigo e norma tem de estar na fonte que você cita; se não estiver, tire a afirmação ou marque "(sem fonte)".` }], esf.max_tokens)).trim();
                    if (nova) {
                        resposta = nova;
                        await ev('critica', 'Saída do pipeline reescrita com as observações da revisão.');
                        conferenciaP = await conferirTexto(resposta, true);
                        checagemP = await checarPeca(resposta);
                    }
                }
            }
            const usadasP = new Set(A.citacoesUsadas(resposta, fontes.length));
            await avisarPseud();
            await ev('fim', `Pronto em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}. Fontes citadas: ${usadasP.size}.`);
            return await fechar('concluido', Object.assign({ resposta, fontes: fontes.map((f) => (Object.assign(Object.assign({}, f), { usada: usadasP.has(f.n) }))), plano }, (conferenciaP ? { conferencia: conferenciaP } : {})));
        }
        // A7: o orquestrador classifica o pedido ao finalizar (só quando há redator de pedidos simples).
        const roteador = cfg.modelos.simples.length > 0;
        let complexidade = null;
        // E1: pergunta de esclarecimento só no primeiro passo, fora de avaliação e de ação automática, e nunca duas vezes
        // seguidas (se o turno anterior já foi uma pergunta do assistente, agora ele responde com o que tem).
        const podeEsclarecer = cfg.esclarecer && !au && !va && !((_m = anteriores[anteriores.length - 1]) === null || _m === void 0 ? void 0 : _m.esclarecimento);
        /** Ações de pesquisa (busca, leitura, agentes); usadas no laço e na rodada de complemento (G2). false = não é pesquisa. */
        const pesquisar = async (acao) => {
            if (acao.acao === 'buscar_acervo') {
                const filtros = taxonomia ? A.filtrosDaTaxonomia(acao.filtros, taxonomia) : null;
                for (const c of [acao.consulta, ...(acao.mais || [])]) {
                    if (custo >= esf.teto_brl || await parou())
                        break;
                    await buscar(c, 'Pesquisador do acervo', filtros);
                }
                return true;
            }
            if (acao.acao === 'delegar') {
                const ag = R.agentes.find((x) => x.id === acao.agente);
                if (!ag) {
                    await ev('aviso', `O agente "${acao.agente}" não está disponível neste perfil.`);
                    return true;
                }
                notas.push({ de: `Agente ${ag.nome}`, texto: await rodarAgente(ag, acao.tarefa, '') });
                return true;
            }
            // A9: subagentes em paralelo — as buscas de cada um rodam antes, em ordem (a numeração das fontes não se
            // embaralha); as chamadas aos modelos, ao mesmo tempo.
            if (acao.acao === 'delegar_varios') {
                const pares = acao.tarefas.map((t) => ({ t, ag: R.agentes.find((x) => x.id === t.agente) }));
                for (const x of pares.filter((y) => !y.ag))
                    await ev('aviso', `O agente "${x.t.agente}" não está disponível neste perfil.`);
                const ok = pares.filter((y) => !!y.ag);
                if (!ok.length)
                    return true;
                await ev('agente', `Em paralelo: ${ok.map((x) => x.ag.nome).join(', ')}.`);
                for (const x of ok)
                    if (x.ag.ferramentas.includes('acervo_buscar'))
                        await buscar(x.t.tarefa.slice(0, 300), `Agente ${x.ag.nome}`);
                const textos = await Promise.all(ok.map((x) => rodarAgente(x.ag, x.t.tarefa, '', false)));
                ok.forEach((x, k) => notas.push({ de: `Agente ${x.ag.nome}`, texto: textos[k] }));
                return true;
            }
            if (acao.acao === 'ler') {
                const f = fontes.find((x) => x.n === acao.fonte);
                if (!f || !f.doc_id || !leitor || !podeLer || leituras[String(f.n)])
                    return true;
                const s = await db.collection(acervoDados_1.COL_DOCS).doc(f.doc_id).get();
                const d = s.data();
                if (d && d.organization_id === orgId)
                    await leitor.conferirFontes([{ id: s.id, d }]);
                if (!d || d.organization_id !== orgId || d.excluido || !leitor.ve(s.id, d)) {
                    await ev('aviso', `A fonte [${f.n}] não está mais acessível.`);
                    return true;
                }
                const t = await (0, acervoDados_1.textoGuardado)(d.arquivo).catch(() => null);
                if (!t)
                    return true;
                const base = Math.max(1, f.pag_ini || 1);
                const texto = t.paginas.filter((p) => p.n >= base - 1 && p.n <= base + 2)
                    .map((p) => `[p. ${p.n}]\n${p.blocos.map((b) => b.texto).join('\n\n')}`).join('\n\n').slice(0, MAX_LEITURA_CHARS);
                await ev('leitura', `Lendo [${f.n}] ${f.titulo}${f.pag_ini ? `, páginas em volta da ${f.pag_ini}` : ''}.`);
                leituras[String(f.n)] = texto.length > 4000 && (cfg.modelos.pesquisador.length > 0)
                    ? await chamar('pesquisador', 'Você é o PESQUISADOR. Extraia do texto só o que interessa ao pedido, fiel ao original, indicando a página [p. N]. Até 300 palavras.', [{ role: 'user', content: `PEDIDO: ${pergunta}\n\nTEXTO:\n${texto}` }], 900)
                    : texto;
                return true;
            }
            return false;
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
            const estado = A.estadoParaOrquestrador(Object.assign({ pergunta: perguntaComTela, historico, plano: plano.map((p) => p.texto), buscas, fontes, lidas: Object.keys(leituras).map((n) => `[${n}]`), anexos: anexos.map((a) => ({ n: a.n, nome: a.nome })), passo: i, total: esf.iteracoes }, (comPerso || propostas.length ? { notas, skills: skillsEmUso.map((k) => k.nome) } : {})));
            const sistema = A.sistemaOrquestrador(Object.assign({ nome: cfg.identidade.nome, acervo: podeBuscar, anexos: anexos.length + imagens.length, ler: podeLer, agentes: R.agentes, skills: R.skills.filter((k) => !skillsEmUso.includes(k)), pipelines: R.pipelines, ferramentas: [...ops, ...CT.OPS_OPERACAO, RL.OP_RELATORIO, ...opsCon], acoes: blocoAcoes, central: `${CT.REGRA_OPERACAO}\n${RL.REGRA_RELATORIO}\n${mapa}`, roteador, esclarecer: podeEsclarecer && i === 1 }, (taxonomia ? { taxonomia: A.blocoTaxonomia(taxonomia) } : {})));
            let acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: estado }], 600, true));
            if (!acao)
                acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: `${estado}\n\nLEMBRETE: responda APENAS com um objeto JSON de uma das ações.` }], 600, true));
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
            if (acao.acao === 'finalizar') {
                complexidade = acao.complexidade || null;
                break;
            }
            if (acao.acao === 'perguntar') {
                if (!podeEsclarecer || i > 1)
                    continue;
                await ev('esclarecimento', `Antes de pesquisar, perguntei: ${acao.pergunta}`);
                await ev('fim', `Pergunta feita em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}.`);
                const resposta = [acao.pergunta, ...(acao.opcoes.length ? ['', ...acao.opcoes.map((o) => `- ${o}`)] : []), '', '*(Pergunta do assistente para entender o pedido antes de pesquisar. Escolha uma opção ou responda com suas palavras.)*'].join('\n');
                return await fechar('concluido', { resposta, fontes: [], plano: [], esclarecimento: { pergunta: acao.pergunta, opcoes: acao.opcoes } });
            }
            if (acao.acao === 'plano') {
                if (plano.length)
                    continue;
                plano = acao.passos.map((texto) => ({ texto, feito: false }));
                await tRef.update({ plano });
                etapasBarra = plano.length + 1;
                await naBarra({ etapa: ((_o = plano[0]) === null || _o === void 0 ? void 0 : _o.texto) || 'Pesquisando' });
                await ev('plano', `Plano: ${acao.passos.map((p, k) => `${k + 1}. ${p}`).join('; ')}`);
                continue;
            }
            await marcarPasso(acao.passo);
            if (await pesquisar(acao))
                continue;
            if (acao.acao === 'usar_skill') {
                const sk = R.skills.find((x) => x.id === acao.skill);
                if (!sk) {
                    await ev('aviso', `A skill "${acao.skill}" não está disponível neste perfil.`);
                    continue;
                }
                if (!skillsEmUso.includes(sk)) {
                    skillsEmUso.push(sk);
                    await carregarSkill(sk);
                }
                continue;
            }
            if (acao.acao === 'consultar') {
                await consultar(acao.ferramenta, acao.args, 'Consulta ao módulo');
                continue;
            }
            if (acao.acao === 'propor') {
                await propor(acao.ferramenta, acao.args);
                continue;
            }
            if (acao.acao === 'rodar_pipeline') {
                const pl = R.pipelines.find((x) => x.id === acao.pipeline);
                if (!pl) {
                    await ev('aviso', `O pipeline "${acao.pipeline}" não está disponível neste perfil.`);
                    continue;
                }
                notas.push({ de: `Pipeline ${pl.nome}`, texto: await rodarPipeline(pl, acao.entrada || pergunta) });
                continue;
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
        let conteudo = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos, notas)}`;
        /** G2: rodada de complemento (até MAX_COMPLEMENTO ações de pesquisa), dentro do teto e do tempo; true se trouxe algo. */
        const complementar = async (lacunas) => {
            const tamanho = () => fontes.length + notas.length + Object.keys(leituras).length;
            const antes = tamanho();
            await ev('replanejar', `A revisão apontou lacunas: ${lacunas.join('; ').slice(0, 400)}. Pesquisa curta de complemento (até ${A.MAX_COMPLEMENTO} passos).`);
            for (let k = 1; k <= A.MAX_COMPLEMENTO; k++) {
                if (custo >= esf.teto_brl) {
                    await ev('aviso', 'Teto de custo do esforço atingido: o complemento parou.');
                    break;
                }
                if (Date.now() > ate - 150000 || await parou())
                    break;
                const estado = A.estadoParaOrquestrador({
                    pergunta: perguntaComTela, historico, plano: plano.map((p) => p.texto), buscas, fontes,
                    lidas: Object.keys(leituras).map((n) => `[${n}]`), anexos: anexos.map((a) => ({ n: a.n, nome: a.nome })), passo: k, total: A.MAX_COMPLEMENTO,
                    notas,
                }) + A.blocoLacunas(lacunas);
                const sistema = A.sistemaOrquestrador(Object.assign({ nome: cfg.identidade.nome, acervo: podeBuscar, anexos: anexos.length + imagens.length, ler: podeLer, agentes: R.agentes }, (taxonomia ? { taxonomia: A.blocoTaxonomia(taxonomia) } : {})));
                const acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: estado }], 600, true));
                if (!acao || acao.acao === 'finalizar')
                    break;
                const ass = A.assinaturaAcao(acao);
                if (feitas.has(ass))
                    break;
                feitas.add(ass);
                if (!(await pesquisar(acao)))
                    break;
            }
            const novos = tamanho() - antes;
            await ev('replanejar', novos ? `O complemento trouxe ${novos} item(ns) novo(s) (fontes, leituras ou notas); a resposta será reescrita com eles.` : 'O complemento não trouxe nada novo.');
            return novos > 0;
        };
        const pedidoFinal = (texto) => ({ role: 'user', content: imagens.length ? [{ tipo: 'texto', texto }, ...imagens] : texto });
        // 6.80 (cache de prompt): do que menos muda para o que mais muda. Regras fixas e do órgão, mapa do órgão, memória
        // (órgão, depois pessoa), e só então o que é do turno (skills em uso, relatório, ações).
        const sistemaRedator = [A.sistemaRedator(cfg.identidade), CT.REGRA_REDATOR, mapa, blocoMem, metodo(), ...skillsEmUso.map(P.blocoSkill), relatorios.length ? RL.REGRA_REDATOR_RELATORIO : '',
            propostas.length ? 'AÇÕES: a nota "Ações nos módulos" diz o que foi preparado ou feito. Conte isso à pessoa em uma ou duas frases; se está aguardando aprovação, diga que ela aprova ou recusa no cartão logo abaixo. Nunca diga que fez o que só foi preparado.' : '',
        ].filter(Boolean).join('\n\n');
        // A3: o texto do redator aparece na tela enquanto é escrito (campo `parcial` do turno, gravado no máximo a cada
        // 0,8 s; a resposta final o substitui). Um modelo reserva recomeça o texto do zero.
        let ultimaGravacao = 0;
        let gravando = Promise.resolve();
        const aoVivo = (parcial) => {
            if (Date.now() - ultimaGravacao < 800)
                return;
            ultimaGravacao = Date.now();
            gravando = gravando.then(() => tRef.update({ parcial: parcial.slice(0, 60000) })).catch(() => undefined);
        };
        // A7: cache de respostas — só da mesma pessoa, com o mesmo pedido, histórico, memória, skills, fontes (texto lido
        // agora, com o acesso de hoje) e esforço. Imagens e ações automáticas ficam de fora.
        await conferirSeguranca();
        const chaveCache = cfg.cache_respostas && !au && !imagens.length
            ? (0, crypto_1.createHash)('sha256').update(JSON.stringify([orgId, uid, sistemaRedator, historicoMsgs, conteudo, esforcoId, cfg.modelos.redator, cfg.modelos.simples, cfg.nota_minima])).digest('hex')
            : '';
        const refCache = chaveCache ? db.collection(exports.COL_CACHE_RESPOSTAS).doc(chaveCache) : null;
        const guardado = refCache ? (await refCache.get()).data() : undefined;
        let resposta = '';
        if (guardado && guardado.uid === uid && (((_q = (_p = guardado.expira_em) === null || _p === void 0 ? void 0 : _p.toMillis) === null || _q === void 0 ? void 0 : _q.call(_p)) || 0) > Date.now() && guardado.resposta) {
            resposta = String(guardado.resposta);
            await ev('cache', `Resposta reaproveitada: você fez este mesmo pedido, com as mesmas fontes, há ${Math.max(1, Math.round((Date.now() - (((_s = (_r = guardado.criado_em) === null || _r === void 0 ? void 0 : _r.toMillis) === null || _s === void 0 ? void 0 : _s.call(_r)) || Date.now())) / 60000))} min. O redator não foi chamado (sem custo). Para outra versão, mude o pedido ou o esforço.`);
        }
        else {
            // A7: pedido marcado como simples vai ao redator de pedidos simples; o redator principal fica de reserva.
            const simples = roteador && complexidade === 'simples';
            if (roteador)
                await ev('roteador', simples ? 'Pedido simples: redigido pelo redator de pedidos simples.' : 'Pedido complexo: redigido pelo redator principal.');
            resposta = (await chamarCom(simples ? [...cfg.modelos.simples, ...cfg.modelos.redator] : modelosDe('redator'), simples ? A.NOME_PAPEL.simples : A.NOME_PAPEL.redator, simples ? 'assistente:simples' : 'assistente:redator', sistemaRedator, [...historicoMsgs, pedidoFinal(conteudo)], esf.max_tokens, false, aoVivo)).trim();
        }
        await gravando;
        if (!resposta)
            throw new ia_1.ErroIA('O modelo devolveu uma resposta vazia.', false);
        // ---- B1: conferência das citações (o verificador de IA não roda de novo sobre resposta vinda do cache).
        const conferir = (r) => conferirTexto(r, !(guardado === null || guardado === void 0 ? void 0 : guardado.resposta));
        let conferencia = await conferir(resposta);
        let checagem = await checarPeca(resposta);
        // ---- Crítico (B1: com crítico ligado, frases não confirmadas também levam à reescrita)
        if (esf.critico && !(guardado === null || guardado === void 0 ? void 0 : guardado.resposta) && !(await parou())) {
            const nota = A.lerNota(await chamar('critico', A.SISTEMA_CRITICO, [{ role: 'user', content: `${conteudo}\n\nRESPOSTA:\n${resposta}` }], 600, true));
            notaCritico = nota;
            if (!nota)
                await ev('aviso', 'O crítico não deu uma nota legível; mantive a resposta.');
            else
                await ev('critica', `Crítico: ${A.textoNota(nota)}${nota.problemas.length ? `. Observações: ${nota.problemas.join('; ')}` : '.'}`);
            // G2: lacuna de completude → rodada curta de pesquisa; o que vier entra nas fontes da reescrita.
            const lacunas = cfg.replanejar ? A.lacunasDoCritico(nota, cfg.nota_minima) : [];
            const complementou = lacunas.length ? await complementar([...lacunas, ...lacunasAgentes.slice(0, 3)]) : false;
            if (complementou)
                conteudo = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos, notas)}`;
            const motivos = [...(nota && nota.nota < cfg.nota_minima ? nota.problemas : []), ...(complementou ? ['use as fontes e notas novas para cobrir o que faltava'] : []), ...((conferencia === null || conferencia === void 0 ? void 0 : conferencia.problemas.length) ? [`citações a conferir: ${CF.pedidoCorrecao(conferencia)}`] : []), ...motivosChecagem(checagem)];
            if ((nota && nota.nota < cfg.nota_minima) || complementou || (conferencia === null || conferencia === void 0 ? void 0 : conferencia.problemas.length) || (checagem === null || checagem === void 0 ? void 0 : checagem.falhas.length)) {
                const nova = (await chamar('redator', sistemaRedator, [...historicoMsgs, pedidoFinal(`${conteudo}\n\nRASCUNHO ANTERIOR:\n${resposta}\n\nREESCREVA corrigindo: ${motivos.join('; ') || 'fidelidade às fontes e completude'}. Cada número, data, artigo e norma tem de estar na fonte que você cita; se não estiver, tire a afirmação ou marque "(sem fonte)".`)], esf.max_tokens)).trim();
                if (nova) {
                    resposta = nova;
                    await ev('critica', (conferencia === null || conferencia === void 0 ? void 0 : conferencia.problemas.length) ? 'Resposta reescrita com as observações do crítico e da conferência das citações.' : 'Resposta reescrita com as observações do crítico.');
                    conferencia = await conferir(resposta);
                    checagem = await checarPeca(resposta);
                }
            }
        }
        if (refCache && !(guardado === null || guardado === void 0 ? void 0 : guardado.resposta)) {
            await refCache.set({ organization_id: orgId, uid, resposta, criado_em: firestore_1.FieldValue.serverTimestamp(), expira_em: new Date(Date.now() + CACHE_RESPOSTAS_MS) })
                .catch((e) => console.error('laboratorio: cache de respostas', e));
        }
        const usadas = new Set(A.citacoesUsadas(resposta, fontes.length));
        await avisarPseud();
        if (semantico) {
            await semantico.ref.set(Object.assign(Object.assign({ organization_id: orgId, uid, chave: semantico.chave, pergunta: pergunta.slice(0, 2000), vetor: semantico.vetor, resposta, fontes: fontes.map((f) => (Object.assign(Object.assign({}, f), { usada: usadas.has(f.n) }))) }, (conferencia ? { conferencia } : {})), { criado_em: firestore_1.FieldValue.serverTimestamp(), expira_em: new Date(Date.now() + A.CACHE_SEMANTICO_MS) })).catch((e) => console.error('laboratorio: cache por sentido', e));
        }
        if (rota.size && !va)
            await registrarUsoPerso(db, orgId, [...rota], { nota: notaCritico, baixas: usoBaixas, lacunas: usoLacunas });
        await ev('fim', `Pronto em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}. Fontes citadas: ${usadas.size}.`);
        return await fechar('concluido', Object.assign({ resposta, fontes: fontes.map((f) => (Object.assign(Object.assign({}, f), { usada: usadas.has(f.n) }))), plano }, (conferencia ? { conferencia } : {})));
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
/** G3: uso agregado de agentes, skills e pipelines por órgão (só números; só Functions). */
exports.COL_PERSO_USO = 'labPersoUso';
/** Meu assistente: preferências de cada pessoa, `{org}_{uid}` (só pelas funções). */
exports.COL_PREFS = 'labPrefs';
async function lerPrefs(db, orgId, uid, perso, quem) {
    return P.prefsLimpas((await db.collection(exports.COL_PREFS).doc(`${orgId}_${uid}`).get()).data(), perso, quem);
}
async function registrarUsoPerso(db, orgId, ids, a) {
    const inc = firestore_1.FieldValue.increment;
    const itens = Object.fromEntries(ids.map((id) => {
        var _a, _b, _c, _d;
        return [id, Object.assign(Object.assign(Object.assign({ usos: inc(1) }, (a.nota ? { criticas: inc(1), nota_soma: inc(a.nota.nota), completude_soma: inc((_b = (_a = a.nota.eixos) === null || _a === void 0 ? void 0 : _a.completude) !== null && _b !== void 0 ? _b : a.nota.nota), fidelidade_soma: inc((_d = (_c = a.nota.eixos) === null || _c === void 0 ? void 0 : _c.fidelidade) !== null && _d !== void 0 ? _d : a.nota.nota) } : {})), (a.baixas.has(id) ? { conf_baixa: inc(1) } : {})), (a.lacunas.has(id) ? { lacunas: inc(1) } : {}))];
    }));
    await db.collection(exports.COL_PERSO_USO).doc(orgId).set({ organization_id: orgId, itens, atualizado_em: firestore_1.FieldValue.serverTimestamp() }, { merge: true })
        .catch((e) => console.error('laboratorio: uso dos itens', e));
}
/** A7: respostas guardadas por pessoa (só Functions; o TTL do Firestore apaga depois de `expira_em`). */
exports.COL_CACHE_RESPOSTAS = 'labCacheRespostas';
exports.COL_CACHE_SEMANTICO = 'labCacheSemantico';
const CACHE_RESPOSTAS_MS = 24 * 3600000;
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
            if (!d.avaliacao)
                await (0, tarefasAcao_1.tarefaDaAcao)(db, `turno_${tId}`, { organization_id: String(c.data().organization_id), uid: String(c.data().uid), por: String(c.data().nome || ''), tipo: 'assistente', nome: `Assistente: ${String(d.pergunta || '').slice(0, 80)}`, total: 1, feitos: 0, fim: 'erro', motivo: erro });
            await c.ref.update({ status_turno: null });
        }
    }
}
/**
 * 6.81: a avaliação e a otimização andam com a tela fechada. A rotina pega a rodada (ou a otimização) em andamento que
 * ninguém tocou há 8 minutos (`pulso`: a tela aberta e outra execução da rotina renovam a cada caso) e segue em nome de
 * quem a iniciou, enquanto a pessoa continuar no órgão com a atribuição de configurar. Um caso leva até 7 minutos.
 */
const PRAZO_PULSO_AVAL_MS = 8 * 60000;
async function retomarAvaliacoes(db, ate) {
    var _a, _b;
    const rodadas = db.collection(avaliacao_1.COL_RODADAS);
    const [soltas, otims] = await Promise.all([rodadas.where('status', '==', 'rodando').limit(20).get(), rodadas.where('otimizacao.status', '==', 'rodando').limit(20).get()]);
    const largada = (d) => { var _a, _b, _c, _d; return Date.now() - (((_b = (_a = d.pulso) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || ((_d = (_c = d.criada_em) === null || _c === void 0 ? void 0 : _c.toMillis) === null || _d === void 0 ? void 0 : _d.call(_c)) || 0) > PRAZO_PULSO_AVAL_MS; };
    let feitos = 0;
    for (const s of [...otims.docs, ...soltas.docs.filter((x) => !x.data().de_otimizacao)]) {
        if (Date.now() > ate - 440000)
            break;
        const d = s.data();
        const otim = ((_a = d.otimizacao) === null || _a === void 0 ? void 0 : _a.status) === 'rodando';
        if (!largada(d))
            continue;
        if (otim && d.otimizacao.atual && d.otimizacao.atual !== 'gerando' && !largada((await rodadas.doc(String(d.otimizacao.atual)).get()).data() || {}))
            continue;
        const orgId = String(d.organization_id);
        const uid = String(otim ? d.otimizacao.por || d.uid : d.uid);
        const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
        const nome = String((vinculo === null || vinculo === void 0 ? void 0 : vinculo.user_name) || 'Usuário');
        const ctx = { db, orgId, uid, nome, lerConfig: () => lerConfigAssistente(db, orgId), executarTurno: (c, t, a) => executarTurno(db, c, t, a), nomesDocs: async () => ({}) };
        const semAcesso = !vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo) || !(0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ASSISTENTE) ? 'quem iniciou não configura mais o Laboratório deste órgão' : (await (0, motor_1.bloqueioDoOrgao)(db, orgId)).motivo;
        try {
            if (semAcesso) {
                await (0, avaliacao_1.acoesAvaliacao)(ctx, { action: otim ? 'aval_otimizar_parar' : 'aval_parar', rodada: s.id });
                continue;
            }
            // Caso que ficou "rodando" numa execução interrompida, e geração do otimizador largada: voltam para a vez.
            const presos = (alvo) => db.runTransaction(async (tx) => {
                var _a;
                const casos = (((_a = (await tx.get(alvo.ref)).data()) === null || _a === void 0 ? void 0 : _a.casos) || []);
                if (casos.some((c) => c.status === 'rodando'))
                    tx.update(alvo.ref, { casos: casos.map((c) => (c.status === 'rodando' ? Object.assign(Object.assign({}, c), { status: 'pendente' }) : c)) });
            });
            if (otim) {
                if (d.otimizacao.atual === 'gerando')
                    await s.ref.update({ 'otimizacao.atual': null });
                else if (d.otimizacao.atual)
                    await presos(await rodadas.doc(String(d.otimizacao.atual)).get());
            }
            else
                await presos(s);
            while (Date.now() < ate - 440000) {
                const r = await (0, avaliacao_1.acoesAvaliacao)(ctx, { action: otim ? 'aval_otimizar_passo' : 'aval_rodar', rodada: s.id });
                feitos++;
                if (otim ? ((_b = r.otimizacao) === null || _b === void 0 ? void 0 : _b.status) !== 'rodando' : !r.restantes)
                    break;
            }
        }
        catch (e) {
            console.error('laboratorio: avaliação com a tela fechada', s.id, e);
        }
    }
    return feitos;
}
exports.laboratorioFilaAvaliacao = (0, scheduler_1.onSchedule)({ schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 1800, memory: '1GiB' }, (0, rotinas_1.comRegistro)('laboratorioFilaAvaliacao', async () => {
    const n = await retomarAvaliacoes(admin.firestore(), Date.now() + 1700000);
    if (n)
        console.log('laboratorio: avaliação com a tela fechada, passos', n);
}));
// ---------------------------------------------------------------- a função
exports.laboratorioConversa = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 540, memory: '1GiB' }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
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
    const configurar = (0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ASSISTENTE);
    const usar = await (0, acesso_1.podeUsarAssistente)(db, orgId, org, vinculo);
    const convs = db.collection(exports.COL_CONVERSAS);
    try {
        const perso = await lerPerso(db, orgId);
        if (p.action === 'estado') {
            const cfg = await lerConfigAssistente(db, orgId);
            return Object.assign(Object.assign(Object.assign(Object.assign({ disponivel: !motivo && (0, laboratorio_1.labDoOrgao)(org).assistente.ativo, motivo: motivo || ((0, laboratorio_1.labDoOrgao)(org).assistente.ativo ? null : 'O Assistente está desligado neste órgão.'), 
                // E6: guardar a resposta como tese no acervo pede o acervo ligado e a atribuição de enviar (ou curar).
                pode: { usar, configurar, guardar_tese: usar && (0, laboratorio_1.labDoOrgao)(org).acervo.ativo && ((0, permissions_1.hasOrgPermission)(vinculo, 'acervo_enviar') || (0, permissions_1.hasOrgPermission)(vinculo, 'acervo_curar')) }, identidade: cfg.identidade, esforcos: A.ESFORCOS.map((id) => (Object.assign({ id, nome: A.NOME_ESFORCO[id] }, cfg.esforcos[id]))), esforco_padrao: cfg.esforco_padrao, pronto: A.pronto(cfg), acervo: (0, laboratorio_1.labDoOrgao)(org).acervo.ativo }, (await (async () => {
                // C6: só os perfis que esta pessoa vê (por unidade ou pessoa).
                const quem = perso.perfis.some((f) => f.unidades.length || f.pessoas.length) ? { uid, unidades: await (0, acoes_1.unidadesDa)(db, orgId, uid) } : null;
                const vis = perso.perfis.filter((f) => P.perfilVisivel(f, quem));
                const prefs = await lerPrefs(db, orgId, uid, perso, quem);
                const perfis = vis.map((f) => ({ id: f.id, nome: f.nome, descricao: f.descricao, padrao: f.padrao }));
                const pipelines = Object.fromEntries((vis.length ? vis : [null]).map((f) => [(f === null || f === void 0 ? void 0 : f.id) || '', P.resolverComPrefs(perso, f === null || f === void 0 ? void 0 : f.id, undefined, prefs).pipelines.map((x) => ({ id: x.id, nome: x.nome, descricao: x.descricao }))]));
                // Meu assistente: o que a pessoa pode escolher para si (tudo o que está ligado nos perfis que ela vê).
                const ligados = vis.length ? vis.map((f) => P.resolverPerfil(perso, f.id)) : [P.resolverPerfil(perso, null)];
                const lista = (k) => [...new Map(ligados.flatMap((r) => r[k]).map((x) => [x.id, { id: x.id, nome: x.nome, descricao: x.descricao }])).values()];
                return { perfis, pipelines, meu: Object.assign(Object.assign({}, prefs), { pipelines: lista('pipelines'), skills: lista('skills') }) };
            })())), { 
                // Etapa 11: ações que esta pessoa pode comandar agora (a tela mostra o modo só se houver alguma).
                acoes: await (async () => {
                    if (!usar)
                        return [];
                    const [cfgA, uns, ativos] = await Promise.all([(0, acoes_1.lerConfigAcoes)(db, orgId), (0, acoes_1.unidadesDa)(db, orgId, uid), (0, ferramentas_1.gruposAtivos)(db, org)]);
                    return L.acoesDa(cfgA, uid, uns, ativos).map((a) => ({ id: a.id, nome: a.nome, irreversivel: a.irreversivel, automatico: cfgA[a.id].automatico }));
                })(), modos: L.MODOS.map((id) => ({ id, nome: L.NOME_MODO[id] })), 
                // 6.91: o gasto desta pessoa e os limites que valem para ela (a tela mostra quando há limite).
                meu_gasto: usar ? await (0, acesso_1.meuGasto)(db, orgId, uid) : null }), (await (async () => {
                const pol = await (0, governanca_1.lerPolitica)(db, orgId);
                if (!pol)
                    return { politica: null, politica_aceita: true };
                const ac = (await db.collection(governanca_1.COL_ACEITES).doc(`${orgId}_${uid}`).get()).data();
                return { politica: pol, politica_aceita: (ac === null || ac === void 0 ? void 0 : ac.versao) === pol.versao };
            })())), (configurar ? { config: cfg, modelos: await (0, motor_1.modelosParaEscolha)(db, orgId) } : {}));
        }
        // ---- Etapa 9: agentes, skills, pipelines, perfis, biblioteca e pacote (quem configura).
        // ---- Etapa 11: ações do assistente e quem pode comandá-las (D5; quem configura).
        if (p.action === 'acoes_obter' || p.action === 'acoes_salvar') {
            if (!configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura as ações do assistente.');
            if (p.action === 'acoes_salvar') {
                const itens = L.configAcoesLimpa(p.itens);
                await db.collection('labConfig').doc(orgId).set({ acoes: { itens, por: uid, em: firestore_1.FieldValue.serverTimestamp() } }, { merge: true });
                const ligadas = Object.entries(itens).filter(([, c]) => c.ligada);
                await db.collection('auditLogs').add({
                    organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_ACOES_SALVAS',
                    details: { ligadas: ligadas.map(([k, c]) => ({ acao: k, automatico: c.automatico, pessoas: c.pessoas.length, unidades: c.unidades.length })) },
                    timestamp: firestore_1.FieldValue.serverTimestamp(),
                });
                return { success: true, itens };
            }
            const [itens, membros, unidades, ativos] = await Promise.all([
                (0, acoes_1.lerConfigAcoes)(db, orgId), (0, acoes_1.membrosDo)(db, orgId),
                db.collection('secUnidades').where('organization_id', '==', orgId).get(), (0, ferramentas_1.gruposAtivos)(db, org),
            ]);
            return {
                catalogo: L.ACOES.map((a) => (Object.assign(Object.assign({}, a), { modulo_nome: L.NOME_MODULO[a.modulo], desligado: !ativos[a.modulo] }))),
                itens,
                membros: membros.sort((a, b) => a.nome.localeCompare(b.nome)),
                unidades: unidades.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') }))
                    .sort((a, b) => a.nome.localeCompare(b.nome)),
            };
        }
        /** Títulos de documentos do acervo, só os que esta pessoa vê (skills e casos de avaliação). */
        const nomesDocs = async (refs) => {
            const nomes = {};
            if (!refs.length)
                return nomes;
            const leitor = (0, acervo_1.leitorDoAcervo)(db, orgId, vinculo, pessoaDe(uid, vinculo, nome), {});
            const vivos = (await Promise.all(refs.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id).get())))
                .filter((x) => x.exists && x.data().organization_id === orgId && !x.data().excluido).map((x) => ({ id: x.id, d: x.data() }));
            await leitor.conferirFontes(vivos);
            vivos.filter((x) => leitor.ve(x.id, x.d)).forEach((x) => { nomes[x.id] = String(x.d.titulo || 'Documento'); });
            return nomes;
        };
        // ---- A8: conjunto de avaliação, A/B e otimização reflexiva (quem configura).
        if (avaliacao_1.ACOES_AVALIACAO.includes(p.action)) {
            if (!configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" avalia o assistente.');
            return await (0, avaliacao_1.acoesAvaliacao)({ db, orgId, uid, nome, lerConfig: () => lerConfigAssistente(db, orgId), executarTurno: (c, t, ate) => executarTurno(db, c, t, ate), nomesDocs }, p);
        }
        // ---- B2: qualidade contínua (quem configura).
        if (qualidade_1.ACOES_QUALIDADE.includes(p.action))
            return await (0, qualidade_1.acoesQualidade)({ db, orgId, uid, nome, configurar }, p);
        // ---- A11: governança (política com aceite, ficha do assistente, relatório mensal).
        if (governanca_1.ACOES_GOV.includes(p.action)) {
            return await (0, governanca_1.acoesGovernanca)({
                db, orgId, uid, nome, org: org || {}, usar, configurar,
                lerConfigAssistente: () => lerConfigAssistente(db, orgId), lerPerso: async () => perso,
                lerConectores: () => (0, conectores_1.lerConectores)(db, orgId), lerConfigAcoes: () => (0, acoes_1.lerConfigAcoes)(db, orgId),
            }, p);
        }
        // Meu assistente: cada pessoa escolhe o próprio perfil padrão e esconde pipelines e skills (só para ela).
        if (p.action === 'prefs_salvar') {
            if (!usar)
                throw new https_1.HttpsError('permission-denied', 'Você não tem a atribuição "Usar o assistente".');
            const quem = perso.perfis.some((f) => f.unidades.length || f.pessoas.length) ? { uid, unidades: await (0, acoes_1.unidadesDa)(db, orgId, uid) } : null;
            const prefs = P.prefsLimpas(p.prefs, perso, quem);
            await db.collection(exports.COL_PREFS).doc(`${orgId}_${uid}`).set(Object.assign(Object.assign({ organization_id: orgId, user_id: uid }, prefs), { atualizado_em: firestore_1.FieldValue.serverTimestamp() }));
            return { success: true, prefs };
        }
        if (['perso_obter', 'perso_salvar', 'perso_exportar', 'perso_gerar', 'perso_importar', 'biblioteca_copiar', 'ferramentas_salvar'].includes(p.action)) {
            const lerBiblioteca = async () => { var _a; return BS.bibliotecaCompleta(P.persoDe((_a = (await db.collection('labConfig').doc(labProvedores_1.DONO_PLATAFORMA).get()).data()) === null || _a === void 0 ? void 0 : _a.biblioteca)); };
            if (!configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura agentes, skills e pipelines.');
            const labRef = db.collection('labConfig').doc(orgId);
            const catalogo = async () => new Set((await (0, motor_1.modelosDoOrgao)(db, orgId)).map((m) => `${m.provedor}::${m.id}`));
            const gravar = async (novo, acao, detalhes) => {
                await labRef.set({ perso: novo }, { merge: true });
                await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: firestore_1.FieldValue.serverTimestamp() });
            };
            const contagem = (x) => ({ agentes: x.agentes.length, skills: x.skills.length, pipelines: x.pipelines.length, perfis: x.perfis.length });
            if (p.action === 'perso_obter') {
                const bib = await lerBiblioteca();
                // Títulos dos documentos de referência das skills, só os que esta pessoa vê no acervo.
                const nomes_docs = await nomesDocs([...new Set(perso.skills.flatMap((k) => k.referencias))]);
                const [ativos, membros, uns] = await Promise.all([(0, ferramentas_1.gruposAtivos)(db, org), (0, acoes_1.membrosDo)(db, orgId), db.collection('secUnidades').where('organization_id', '==', orgId).get()]);
                return {
                    // C6: para "Quem vê" do perfil (nome e uid; nunca e-mail).
                    membros: membros.sort((a, b) => a.nome.localeCompare(b.nome)),
                    unidades: uns.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') })).sort((a, b) => a.nome.localeCompare(b.nome)),
                    perso, nomes_docs, modelos: await (0, motor_1.modelosParaEscolha)(db, orgId), biblioteca: bib, biblioteca_sigo_versao: BS.VERSAO_BIBLIOTECA_SIGO, limites: P.LIMITES,
                    // Etapa 10: módulo desligado no órgão aparece com o aviso (a ferramenta não roda).
                    ferramentas: P.FERRAMENTAS.map((id) => (Object.assign({ id, nome: P.NOME_FERRAMENTA[id] }, (F.GRUPOS.includes(id) && !ativos[id] ? { desligado: true } : {})))),
                    ferramentas_restrito: ((_b = (_a = (await labRef.get()).data()) === null || _a === void 0 ? void 0 : _a.ferramentas) === null || _b === void 0 ? void 0 : _b.restrito) === true,
                    // Revisar e enxugar: uso agregado por item (só números).
                    uso: ((_c = (await db.collection(exports.COL_PERSO_USO).doc(orgId).get()).data()) === null || _c === void 0 ? void 0 : _c.itens) || {},
                };
            }
            if (p.action === 'ferramentas_salvar') {
                // D4: registros com sigilo ou acesso restrito só vão à IA pelas ferramentas com esta marcação do órgão.
                const restrito = p.restrito === true;
                await labRef.set({ ferramentas: { restrito, por: uid, em: firestore_1.FieldValue.serverTimestamp() } }, { merge: true });
                await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_FERRAMENTAS_SALVAS', details: { restrito }, timestamp: firestore_1.FieldValue.serverTimestamp() });
                return { success: true, restrito };
            }
            if (p.action === 'perso_salvar') {
                const novo = P.persoLimpa(p.perso, await catalogo());
                await gravar(novo, 'LABORATORIO_PERSONALIZACAO_SALVA', contagem(novo));
                return { success: true, perso: novo };
            }
            // A8: o gerador escreve (ou melhora) as instruções de um agente ou skill; nada é salvo aqui — quem
            // configura revisa na tela e só vale depois de Salvar. Usa os modelos do redator do assistente.
            if (p.action === 'perso_gerar') {
                const tipo = p.tipo === 'skill' ? 'skill' : p.tipo === 'assistente' ? 'assistente' : 'agente';
                const cfgA = await lerConfigAssistente(db, orgId);
                if (tipo === 'assistente') {
                    p.nome = cfgA.identidade.nome;
                    p.descricao = cfgA.identidade.descricao;
                }
                else if (String(p.descricao || '').trim().length < 10)
                    throw new P.InvalidoPerso('Descreva em "Quando usar" o que ele deve fazer (ao menos 10 caracteres).');
                if (!cfgA.modelos.redator.length)
                    throw new P.InvalidoPerso('Escolha o redator do assistente (aba Assistente): o gerador usa os modelos dele.');
                // G3: evidências de uso — números agregados do item (ou de todos, para o assistente) e falhas das últimas
                // rodadas de avaliação em que ele foi usado ou esperado. Nenhum texto de conversa.
                const item = tipo === 'assistente' ? '' : String(p.item || '').slice(0, 64);
                const [usoSnap, rodSnap] = await Promise.all([
                    db.collection(exports.COL_PERSO_USO).doc(orgId).get(),
                    db.collection(avaliacao_1.COL_RODADAS).where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(5).get(),
                ]);
                const itensUso = ((_d = usoSnap.data()) === null || _d === void 0 ? void 0 : _d.itens) || {};
                const uso = item ? itensUso[item] : null;
                const falhas = rodSnap.docs.flatMap((r) => (r.data().casos || []))
                    .filter((c) => typeof c.nota === 'number' && c.nota < cfgA.nota_minima && (tipo === 'assistente' || (c.rota_usada || []).includes(item) || (c.rota_esperada || []).includes(item)))
                    .map((c) => `pergunta "${String(c.pergunta).slice(0, 160)}", nota ${c.nota}: ${(c.problemas || []).join('; ') || 'sem detalhe'}`);
                const evidencias = P.textoEvidencias(uso, falhas);
                const mensagens = [{ role: 'user', content: P.pedidoGerador({ tipo, nome: p.nome, descricao: p.descricao, rascunho: p.rascunho, evidencias }) }];
                for (let i = 0; i < cfgA.modelos.redator.length; i++) {
                    const m = cfgA.modelos.redator[i];
                    try {
                        const r = await (0, tarefasAcao_1.comTarefa)(db, 'gerador', { organization_id: orgId, uid, por: nome, nome: `Instruções geradas pela IA${p.nome ? `: ${String(p.nome).slice(0, 60)}` : ''}`, abre: { tipo: 'config', aba: 'perso' } }, () => (0, motor_1.executarIA)(db, { orgId, uid, nome, finalidade: 'laboratorio:gerador', provedor: m.provedor, modelo: m.modelo, sistema: P.SISTEMA_GERADOR, mensagens, max_tokens: 3000, json: true }));
                        const g = P.lerGerado(r.texto, tipo);
                        if (!g)
                            throw new P.InvalidoPerso('O modelo não devolveu as instruções no formato pedido. Tente de novo.');
                        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_INSTRUCOES_GERADAS', details: { tipo, item: item || null, com_evidencias: !!evidencias, custo_brl: r.custo_brl }, timestamp: firestore_1.FieldValue.serverTimestamp() });
                        return { gerado: g, custo_brl: r.custo_brl, modelo: m.modelo, evidencias };
                    }
                    catch (e) {
                        if (e instanceof ia_1.ErroIA && i < cfgA.modelos.redator.length - 1)
                            continue;
                        if (e instanceof motor_1.Recusa || e instanceof ia_1.ErroIA)
                            throw new https_1.HttpsError('failed-precondition', e.message);
                        throw e;
                    }
                }
            }
            if (p.action === 'perso_exportar') {
                // A9: uma skill no padrão aberto (SKILL.md), para usar em outras ferramentas de IA.
                if (p.skill) {
                    const s = perso.skills.find((x) => x.id === String(p.skill));
                    if (!s)
                        throw new P.InvalidoPerso('Skill não encontrada.');
                    return { arquivo: { nome: 'SKILL.md', pasta: s.id, texto: P.skillParaMd(s) } };
                }
                return { pacote: P.pacoteDe(perso, String(org.name || 'Órgão')) };
            }
            if (p.action === 'perso_importar') {
                const { perso: novo, relatorio } = P.juntarPacote(perso, typeof p.skill_md === 'string' ? P.pacoteDeSkillMd(p.skill_md) : p.pacote);
                await gravar(novo, 'LABORATORIO_PACOTE_IMPORTADO', Object.assign(Object.assign({}, relatorio), (typeof p.skill_md === 'string' ? { formato: 'SKILL.md' } : {})));
                return { success: true, relatorio };
            }
            // biblioteca_copiar: itens escolhidos da biblioteca (do SIGO e da plataforma), com o que eles usam. C1: um perfil
            // leva o kit inteiro; `ligar` instala já ligado (escolha de quem configura). Item já instalado (mesmo id) não duplica.
            const bib = await lerBiblioteca();
            const escolhido = BS.escolherDaBiblioteca(bib, p.itens || {});
            const ja = { agentes: new Set(perso.agentes.map((x) => x.id)), skills: new Set(perso.skills.map((x) => x.id)), pipelines: new Set(perso.pipelines.map((x) => x.id)), perfis: new Set(perso.perfis.map((x) => x.id)) };
            const faltam = {
                agentes: escolhido.agentes.filter((x) => !ja.agentes.has(x.id)), skills: escolhido.skills.filter((x) => !ja.skills.has(x.id)),
                pipelines: escolhido.pipelines.filter((x) => !ja.pipelines.has(x.id)), perfis: escolhido.perfis.filter((x) => !ja.perfis.has(x.id)),
            };
            if (!escolhido.agentes.length && !escolhido.skills.length && !escolhido.pipelines.length && !escolhido.perfis.length)
                throw new P.InvalidoPerso('Escolha ao menos um item da biblioteca.');
            if (!faltam.agentes.length && !faltam.skills.length && !faltam.pipelines.length && !faltam.perfis.length)
                throw new P.InvalidoPerso('Tudo o que você escolheu já está no órgão.');
            const ligar = p.ligar === true;
            const { perso: novo, relatorio } = P.juntarPacote(perso, P.pacoteDe(faltam, 'Biblioteca'), { ligar });
            await gravar(novo, 'LABORATORIO_BIBLIOTECA_COPIADA', Object.assign(Object.assign({}, relatorio), { ligado: ligar, ja_tinha: escolhido.agentes.length + escolhido.skills.length + escolhido.pipelines.length + escolhido.perfis.length - (relatorio.agentes + relatorio.skills + relatorio.pipelines + relatorio.perfis) }));
            return { success: true, relatorio: Object.assign(Object.assign({}, relatorio), { ligado: ligar }) };
        }
        // ---- Etapa 13: conectores (quem configura).
        if (['conectores_obter', 'conectores_salvar', 'conector_chave', 'conector_testar', 'mcp_ferramentas'].includes(p.action)) {
            if (!configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura os conectores.');
            return await (0, conectores_1.acoesConectores)({ db, orgId, uid, nome }, p);
        }
        if (p.action === 'config_salvar') {
            if (!configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura o assistente.');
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
        // ---- Etapa 12: projetos, memória e busca nas conversas (a memória do órgão é de quem configura).
        const ctxProjetos = async () => {
            var _a, _b;
            return ({
                db, orgId, uid, nome, org, configurar,
                restrito: p.action === 'projeto_salvar' && ((_b = (_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.ferramentas) === null || _b === void 0 ? void 0 : _b.restrito) === true,
                leitor: (0, laboratorio_1.labDoOrgao)(org).acervo.ativo ? (0, acervo_1.leitorDoAcervo)(db, orgId, vinculo, pessoaDe(uid, vinculo, nome), {}) : null,
            });
        };
        if (p.action === 'memoria_orgao_obter' || p.action === 'memoria_orgao_salvar')
            return await (0, projetos_1.acoesProjetos)(await ctxProjetos(), p);
        // ---- Etapa 15: retenção (quem configura), lixeira e compartilhamento das conversas.
        const ctxConversas = { db, orgId, uid, nome, org, configurar };
        if (p.action === 'retencao_obter' || p.action === 'retencao_salvar')
            return await (0, conversasOperacao_1.acoesConversas)(ctxConversas, p);
        // Daqui em diante: usar o assistente.
        const impedimento = motivo || await motivoUso(db, orgId, org, vinculo);
        if (impedimento)
            throw new https_1.HttpsError(motivo ? 'failed-precondition' : 'permission-denied', impedimento);
        const deProjetos = await (0, projetos_1.acoesProjetos)(await ctxProjetos(), p);
        if (deProjetos !== undefined)
            return deProjetos;
        /** Conversa da pessoa (dona) no órgão. */
        const conversa = async (id) => {
            var _a, _b, _c;
            const cid = idValido(id);
            const s = cid ? await convs.doc(cid).get() : null;
            if (!(s === null || s === void 0 ? void 0 : s.exists) || ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId || ((_b = s.data()) === null || _b === void 0 ? void 0 : _b.uid) !== uid)
                throw new https_1.HttpsError('not-found', 'Conversa não encontrada.');
            if ((_c = s.data()) === null || _c === void 0 ? void 0 : _c.lixeira_em)
                throw new https_1.HttpsError('failed-precondition', 'Esta conversa está na lixeira. Restaure-a para continuar.');
            return { ref: s.ref, d: s.data() };
        };
        const deConversas = await (0, conversasOperacao_1.acoesConversas)(ctxConversas, p);
        if (deConversas !== undefined)
            return deConversas;
        const nova = async (titulo, projeto = null) => {
            const ref = convs.doc();
            await ref.set({
                organization_id: orgId, uid, nome, titulo, fixada: false, anexos: [], turnos: 0, custo_brl: 0, projeto, texto_busca: '',
                status_turno: null, turno_atual: null, criada_em: firestore_1.FieldValue.serverTimestamp(), atualizada_em: firestore_1.FieldValue.serverTimestamp(),
            });
            return { ref, d: { titulo, turnos: 0, anexos: [], status_turno: null } };
        };
        if (p.action === 'listar') {
            const snap = await convs.where('organization_id', '==', orgId).where('uid', '==', uid)
                .select('titulo', 'fixada', 'turnos', 'status_turno', 'atualizada_em', 'anexos', 'projeto', 'lixeira_em', 'compartilhada_com', 'avaliacao').limit(300).get();
            // ponytail: até 300 conversas por pessoa, ordenadas aqui; paginação quando alguém passar disso.
            return {
                conversas: snap.docs.filter((c) => !c.data().lixeira_em && !c.data().avaliacao).map((c) => ({
                    id: c.id, titulo: c.data().titulo, fixada: !!c.data().fixada, turnos: c.data().turnos || 0,
                    compartilhada_com: (c.data().compartilhada_com || []).map((x) => x.nome),
                    status_turno: c.data().status_turno || null, atualizada_em: iso(c.data().atualizada_em), projeto: c.data().projeto || null,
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
            const semAceite = await (0, governanca_1.faltaAceite)(db, orgId, uid);
            if (semAceite)
                throw new https_1.HttpsError('failed-precondition', semAceite);
            const esforco = A.ESFORCOS.includes(p.esforco) ? p.esforco : (await lerConfigAssistente(db, orgId)).esforco_padrao;
            let projetoNovo = null;
            if (!p.conversa && p.projeto) {
                const r = await (0, projetos_1.projetoDe)(db, orgId, uid, p.projeto);
                if ('aviso' in r)
                    throw new A.InvalidoAssistente(r.aviso.replace(': a conversa seguiu sem ele', ''));
                projetoNovo = r.id;
            }
            await (0, conversasOperacao_1.contarTurno)(db, orgId, uid);
            const c = p.conversa ? await conversa(p.conversa) : await nova(A.tituloDaPergunta(pergunta), projetoNovo);
            const turnoRef = c.ref.collection('turnos').doc();
            // Etapa 15: a conferência das fontes valia para o que existia; pergunta nova desfaz o compartilhamento.
            const descompartilhou = (c.d.leitores || []).length > 0;
            await db.runTransaction(async (tx) => {
                const atual = (await tx.get(c.ref)).data();
                if (ATIVOS.includes(atual.status_turno))
                    throw new A.InvalidoAssistente('Espere a resposta anterior terminar (ou pare).');
                tx.set(turnoRef, Object.assign(Object.assign({ pergunta, esforco }, (p.sem_cache === true ? { sem_cache: true } : {})), { contexto: (0, labAgente_1.contextoLimpo)(p.contexto), perfil: idValido(p.perfil) || null, pipeline: idValido(p.pipeline) || null, modo: L.modoDe(p.modo), propostas: [], status: 'na_fila', seq: 0, resposta: '', fontes: [], plano: [], custo_brl: 0, parar: false, criado_em: firestore_1.FieldValue.serverTimestamp() }));
                tx.update(c.ref, Object.assign(Object.assign({ status_turno: 'na_fila', turno_atual: turnoRef.id, turnos: firestore_1.FieldValue.increment(1), atualizada_em: firestore_1.FieldValue.serverTimestamp() }, (!atual.turnos && atual.titulo === 'Nova conversa' ? { titulo: A.tituloDaPergunta(pergunta) } : {})), (descompartilhou ? { leitores: [], compartilhada_com: [] } : {})));
            });
            return Object.assign({ conversa: c.ref.id, turno: turnoRef.id }, (descompartilhou ? { descompartilhada: true } : {}));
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
        // ---- Etapa 11: decidir as propostas de ação de um turno (só a dona da conversa).
        if (p.action === 'acao_executar' || p.action === 'acao_recusar' || p.action === 'acao_desfazer') {
            const c = await conversa(p.conversa);
            const tId = idValido(p.turno);
            const tRef = c.ref.collection('turnos').doc(tId || '-');
            const quer = new Set((Array.isArray(p.propostas) ? p.propostas : [p.proposta]).map((x) => idValido(x)).filter(Boolean));
            if (!quer.size)
                throw new A.InvalidoAssistente('Diga qual proposta.');
            /** Grava as propostas mudadas no turno (as outras ficam como estão). */
            const gravar = (mudadas) => db.runTransaction(async (tx) => {
                const t = (await tx.get(tRef)).data();
                tx.update(tRef, { propostas: ((t === null || t === void 0 ? void 0 : t.propostas) || []).map((x) => mudadas.find((m) => m.id === x.id) || x) });
            });
            if (p.action === 'acao_recusar') {
                const r = await db.runTransaction(async (tx) => {
                    var _a;
                    const lista = (((_a = (await tx.get(tRef)).data()) === null || _a === void 0 ? void 0 : _a.propostas) || []);
                    const sel = lista.filter((x) => quer.has(x.id) && x.situacao === 'pendente');
                    if (!sel.length)
                        throw new A.InvalidoAssistente('Esta proposta já foi decidida.');
                    tx.update(tRef, { propostas: lista.map((x) => (sel.includes(x) ? Object.assign(Object.assign({}, x), { situacao: 'recusada', itens: x.itens.map((i) => (i.situacao === 'pendente' ? Object.assign(Object.assign({}, i), { situacao: 'recusado' }) : i)) }) : x)) });
                    return sel;
                });
                for (const x of r)
                    await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_RECUSADA', x, c.ref.id, tId);
                return { success: true, recusadas: r.length };
            }
            // Chaves 1 e 2 de novo na hora de agir (o órgão pode ter desligado ou tirado a atribuição); a 3 é a function da tela.
            const [cfgA, uns, ativos, labCfg] = await Promise.all([(0, acoes_1.lerConfigAcoes)(db, orgId), (0, acoes_1.unidadesDa)(db, orgId, uid), (0, ferramentas_1.gruposAtivos)(db, org), db.collection('labConfig').doc(orgId).get()]);
            const ctxA = { db, orgId, uid, nome, org, restrito: ((_f = (_e = labCfg.data()) === null || _e === void 0 ? void 0 : _e.ferramentas) === null || _f === void 0 ? void 0 : _f.restrito) === true };
            const bloqueio = (x) => L.podeComandar(cfgA, x.acao, uid, uns) || (!ativos[x.modulo] ? `${L.NOME_MODULO[x.modulo]} foi desligado no órgão.` : null);
            if (p.action === 'acao_desfazer') {
                const lista = (((_g = (await tRef.get()).data()) === null || _g === void 0 ? void 0 : _g.propostas) || []);
                const x = lista.find((y) => quer.has(y.id));
                if (!x)
                    throw new https_1.HttpsError('not-found', 'Proposta não encontrada.');
                const b = bloqueio(x);
                if (b)
                    throw new A.InvalidoAssistente(b);
                const so = Number.isInteger(p.item) ? Number(p.item) : null;
                const r = await (0, acoes_1.desfazerProposta)(ctxA, x, so);
                if (!r.feitos)
                    throw new A.InvalidoAssistente(r.erros.join(' ') || 'Nada a desfazer (passou o prazo de 24 horas ou já foi desfeito).');
                await gravar([r.proposta]);
                await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_DESFEITA', r.proposta, c.ref.id, tId, { desfeitos: r.feitos, erros_desfazer: r.erros });
                return { success: true, desfeitos: r.feitos, erros: r.erros };
            }
            // acao_executar: reserva (pendente → executando) para não rodar duas vezes.
            const sel = await db.runTransaction(async (tx) => {
                var _a;
                const lista = (((_a = (await tx.get(tRef)).data()) === null || _a === void 0 ? void 0 : _a.propostas) || []);
                const escolhidas = lista.filter((x) => quer.has(x.id) && x.situacao === 'pendente');
                if (!escolhidas.length)
                    throw new A.InvalidoAssistente('Esta proposta já foi decidida.');
                if (escolhidas.some((x) => x.irreversivel) && p.confirmo !== true)
                    throw new A.InvalidoAssistente('Há ação irreversível: confirme expressamente para seguir.');
                tx.update(tRef, { propostas: lista.map((x) => (escolhidas.includes(x) ? Object.assign(Object.assign({}, x), { situacao: 'executando' }) : x)) });
                return escolhidas;
            });
            const feitas = [];
            for (const x of sel) {
                const b = bloqueio(x);
                if (b) {
                    feitas.push(Object.assign(Object.assign({}, x), { situacao: 'erro', itens: x.itens.map((i) => (i.situacao === 'pendente' ? Object.assign(Object.assign({}, i), { situacao: 'erro', erro: b }) : i)) }));
                    continue;
                }
                try {
                    const r = await (0, acoes_1.executarProposta)(ctxA, x);
                    feitas.push(r);
                    await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_EXECUTADA', r, c.ref.id, tId);
                }
                catch (e) {
                    console.error('laboratorio: ação do assistente', x.acao, e);
                    feitas.push(Object.assign(Object.assign({}, x), { situacao: 'erro', itens: x.itens.map((i) => (i.situacao === 'pendente' ? Object.assign(Object.assign({}, i), { situacao: 'erro', erro: 'Erro inesperado. Confira na tela do módulo.' }) : i)) }));
                }
            }
            await gravar(feitas);
            return {
                success: true,
                resultado: feitas.map((x) => ({ id: x.id, situacao: x.situacao, feitos: x.itens.filter((i) => i.situacao === 'feito').length, erros: x.itens.filter((i) => i.situacao === 'erro').map((i) => `${i.rotulo}: ${i.erro}`) })),
            };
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
            // Etapa 15: vai à lixeira (30 dias) e deixa de estar compartilhada; apagar de vez é na lixeira.
            await c.ref.update({ lixeira_em: firestore_1.FieldValue.serverTimestamp(), leitores: [], compartilhada_com: [] });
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
            // Etapa 15: `em` e `anexo_mais_antigo` para a rotina de retenção apagar o anexo aos 30 dias.
            const anexo = { id, nome: nomeArq, mime, tamanho: buf.length, imagem, caracteres, texto_path, original_path: `${base}/original`, em: new Date().toISOString() };
            await c.ref.update(Object.assign({ anexos: firestore_1.FieldValue.arrayUnion(anexo), atualizada_em: firestore_1.FieldValue.serverTimestamp() }, (c.d.anexo_mais_antigo ? {} : { anexo_mais_antigo: new Date() })));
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
            const antes = await tRef.get();
            if (!antes.exists)
                throw new https_1.HttpsError('not-found', 'Resposta não encontrada.');
            await tRef.update({ avaliacao: { util: p.util === true, motivo: String(p.motivo || '').trim().slice(0, 500), em: firestore_1.FieldValue.serverTimestamp() } });
            // G3: a primeira avaliação conta para os itens da rota (só o número; a nova avaliação do mesmo turno não conta de novo).
            const rotaT = Array.isArray(antes.data().rota) ? antes.data().rota : [];
            if (rotaT.length && !antes.data().avaliacao) {
                await db.collection(exports.COL_PERSO_USO).doc(orgId).set({ organization_id: orgId, itens: Object.fromEntries(rotaT.map((id) => [id, { [p.util === true ? 'util' : 'nao_util']: firestore_1.FieldValue.increment(1) }])), atualizado_em: firestore_1.FieldValue.serverTimestamp() }, { merge: true })
                    .catch((e) => console.error('laboratorio: uso dos itens', e));
            }
            // A11: contagem do mês para o relatório (troca de opinião move de um lado para o outro).
            const velho = antes.data().avaliacao;
            const campo = (u) => (u ? 'uteis' : 'nao_uteis');
            if (!velho || velho.util !== (p.util === true)) {
                await db.collection('labUsoMensal').doc(`${orgId}_${(0, labProvedores_1.mesDe)(new Date())}`).set({ avaliacoes: Object.assign({ [campo(p.util === true)]: firestore_1.FieldValue.increment(1) }, (velho ? { [campo(velho.util === true)]: firestore_1.FieldValue.increment(-1) } : {})) }, { merge: true });
            }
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
        // ---- Etapa 13: a resposta como arquivo (.docx e .pdf com o timbre do órgão, .xlsx com as tabelas, .md).
        // 6.72: baixar um relatório do turno. Os dados são lidos de novo, com a identidade e os acessos de agora.
        if (p.action === 'relatorio') {
            const c = await conversa(p.conversa);
            const t = (await c.ref.collection('turnos').doc(idValido(p.turno) || '-').get()).data();
            const rel = ((t === null || t === void 0 ? void 0 : t.relatorios) || []).find((x) => x.id === p.relatorio);
            const spec = rel ? RL.specLimpa(rel.spec) : null;
            if (!spec)
                throw new A.InvalidoAssistente('Relatório não encontrado nesta resposta.');
            const formato = RL.FORMATOS_RELATORIO.includes(p.formato) ? p.formato : null;
            if (!formato)
                throw new A.InvalidoAssistente('Formato não aceito.');
            const ctx = { db, orgId, uid, nome, org, restrito: ((_j = (_h = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _h === void 0 ? void 0 : _h.ferramentas) === null || _j === void 0 ? void 0 : _j.restrito) === true };
            let arq;
            try {
                arq = await (0, relatorios_1.arquivoRelatorio)(ctx, spec, formato, { permitidos: F.GRUPOS, ativos: await (0, ferramentas_1.gruposAtivos)(db, org) });
            }
            catch (e) {
                if (e instanceof ferramentas_1.AvisoFerramenta)
                    throw new A.InvalidoAssistente(e.message);
                throw e;
            }
            const base = arq.titulo.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'relatorio';
            const sai = (mime, buf) => ({ nome: `${base}.${formato}`, mime, base64: buf.toString('base64') });
            if (formato === 'csv')
                return sai('text/csv;charset=utf-8', arq.buffer);
            if (formato === 'xlsx')
                return sai('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', arq.buffer);
            const doc = AR.markdownParaDoc(arq.markdown, arq.titulo);
            const cfgDoc = await (0, autos_1.lerConfigDocumento)(db, orgId);
            if (formato === 'docx')
                return sai('application/vnd.openxmlformats-officedocument.wordprocessingml.document', await (0, docxExportar_1.docParaDocx)(doc, cfgDoc, { titulo: arq.titulo }));
            return sai('application/pdf', (await (0, pdfDocumento_1.renderizarDocumento)(doc, cfgDoc, {})).buffer);
        }
        if (p.action === 'artefato') {
            const c = await conversa(p.conversa);
            const t = (await c.ref.collection('turnos').doc(idValido(p.turno) || '-').get()).data();
            if (!t || t.status !== 'concluido' || !t.resposta)
                throw new A.InvalidoAssistente('Só uma resposta pronta pode ser baixada.');
            const formato = AR.FORMATOS.includes(p.formato) ? p.formato : null;
            if (!formato)
                throw new A.InvalidoAssistente('Formato não aceito.');
            const titulo = String(c.d.titulo || 'Resposta do assistente');
            const usadas = (t.fontes || []).filter((f) => f.usada);
            const md = `${String(t.resposta).trim()}${usadas.length ? `\n\n## Fontes\n\n${usadas.map((f) => `- [${f.n}] ${f.titulo}${f.pag_ini ? `, p. ${f.pag_ini}` : ''}${f.link && /^https:\/\//.test(f.link) ? ` (${f.link})` : ''}`).join('\n')}` : ''}\n`;
            // Nome do arquivo: só letras, números, espaço, ponto, hífen e sublinhado (navegadores descartam nomes estranhos).
            const base = titulo.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'resposta';
            const sai = (ext, mime, buf) => ({ nome: `${base}.${ext}`, mime, base64: buf.toString('base64') });
            if (formato === 'md')
                return sai('md', 'text/markdown', Buffer.from(`# ${titulo}\n\n${md}`, 'utf8'));
            if (formato === 'xlsx') {
                const wb = XLSX.utils.book_new();
                AR.tabelasDoMarkdown(String(t.resposta)).forEach((x) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(x.linhas), x.nome));
                return sai('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
            }
            const doc = AR.markdownParaDoc(md, titulo);
            const cfgDoc = await (0, autos_1.lerConfigDocumento)(db, orgId);
            if (formato === 'docx')
                return sai('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await (0, docxExportar_1.docParaDocx)(doc, cfgDoc, { titulo }));
            return sai('pdf', 'application/pdf', (await (0, pdfDocumento_1.renderizarDocumento)(doc, cfgDoc, {})).buffer);
        }
        throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
    }
    catch (e) {
        if (e instanceof A.InvalidoAssistente || e instanceof labAcervo_1.InvalidoAcervo || e instanceof P.InvalidoPerso || e instanceof L.InvalidoAcao || e instanceof PJ.InvalidoProjeto || e instanceof K.InvalidoConector || e instanceof AV.InvalidoAvaliacao || e instanceof labGovernanca_1.InvalidoGovernanca || e instanceof labQualidade_1.InvalidoQualidade)
            throw new https_1.HttpsError('invalid-argument', e.message);
        if (e instanceof motor_1.Recusa)
            throw new https_1.HttpsError('failed-precondition', e.message);
        throw e;
    }
});
//# sourceMappingURL=assistente.js.map