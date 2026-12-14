"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ErroIA = exports.FATOR_LOTE = exports.dolar = exports.provedorOuErro = exports.RecusaResidencia = exports.Recusa = exports.COL = void 0;
exports.lerConfig = lerConfig;
exports.salvarChave = salvarChave;
exports.removerChave = removerChave;
exports.destino = destino;
exports.bloqueioDoOrgao = bloqueioDoOrgao;
exports.bloqueioIA = bloqueioIA;
exports.modelosDoOrgao = modelosDoOrgao;
exports.medidasDoOrgao = medidasDoOrgao;
exports.modelosParaEscolha = modelosParaEscolha;
exports.escolher = escolher;
exports.executarIA = executarIA;
exports.executarEmbedding = executarEmbedding;
exports.aceitaLoteIA = aceitaLoteIA;
exports.enviarLoteIA = enviarLoteIA;
exports.lerLoteIA = lerLoteIA;
exports.registrarUsoLote = registrarUsoLote;
exports.notificarConfiguradores = notificarConfiguradores;
exports.provedorSimulado = provedorSimulado;
const labCatalogo_1 = require("../shared/labCatalogo");
const ocorrencias_1 = require("../platform/ocorrencias");
const firestore_1 = require("firebase-admin/firestore");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const email_1 = require("../shared/email");
const laboratorio_1 = require("../shared/laboratorio");
const labProvedores_1 = require("../shared/labProvedores");
const cofre_1 = require("./cofre");
const labTrechos_1 = require("../shared/labTrechos");
const labAcesso_1 = require("../shared/labAcesso");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const NM = require("../shared/labNotasModelos");
const labAvaliacao_1 = require("../shared/labAvaliacao");
const ia_1 = require("./ia");
Object.defineProperty(exports, "ErroIA", { enumerable: true, get: function () { return ia_1.ErroIA; } });
/**
 * Motor de IA do Laboratório: chaves, catálogo e a única porta de chamada
 * (`executarIA`), que confere tudo antes (módulo ligado, plataforma, chave,
 * catálogo, orçamento) e registra o uso depois. Toda etapa seguinte chama por aqui.
 *
 * Dados (só as Functions leem e gravam; regra nenhuma libera ao navegador):
 *  - labConfig/{orgId | _plataforma}: provedores (sem a chave), catálogo,
 *    orçamento (órgão) e autorizações (plataforma)
 *  - labChaves/{dono}__{provedor}: a chave cifrada (cofre.ts)
 *  - labUsoMensal/{orgId}_{AAAA-MM}: totais do mês em R$, por pessoa e por dia
 *  - labUso/{auto}: uma linha por chamada
 */
exports.COL = { config: 'labConfig', chaves: 'labChaves', mensal: 'labUsoMensal', uso: 'labUso' };
class Recusa extends Error {
}
exports.Recusa = Recusa;
/** B3: o modelo não atende à regra de tratamento no Brasil (quem chama pode tentar o próximo da lista). */
class RecusaResidencia extends Recusa {
}
exports.RecusaResidencia = RecusaResidencia;
async function lerConfig(db, dono) {
    var _a;
    const d = (await db.collection(exports.COL.config).doc(dono).get()).data() || {};
    return { provedores: d.provedores || {}, catalogo: d.catalogo || {}, catalogo_estado: d.catalogo_estado || {}, orcamento: d.orcamento, autorizacoes: d.autorizacoes || {}, residencia: (0, labProvedores_1.residenciaDe)((_a = d.residencia) === null || _a === void 0 ? void 0 : _a.modo), limites_pessoa: (0, labAcesso_1.limitesDe)(d.limites_pessoa) };
}
const provedorOuErro = (id) => {
    const p = labProvedores_1.PROVEDORES[String(id || '')];
    if (!p)
        throw new Recusa('Provedor desconhecido.');
    return p;
};
exports.provedorOuErro = provedorOuErro;
const refChave = (db, dono, prov) => db.collection(exports.COL.chaves).doc(`${dono}__${prov}`);
/** Grava (ou troca) a chave de um provedor. Chave vazia mantém a atual (padrão do cofrito). */
async function salvarChave(db, dono, prov, a) {
    const atual = (await lerConfig(db, dono)).provedores[prov.id];
    if (!a.chave && !atual && !prov.chave_opcional)
        throw new Recusa('Cole a chave do provedor.');
    if (prov.url_editavel && !a.base_url && !prov.base_url)
        throw new Recusa('Informe o endereço do servidor.');
    if (a.chave)
        await refChave(db, dono, prov.id).set(await (0, cofre_1.cifrar)(db, a.chave));
    const registro = Object.assign(Object.assign({ final: a.chave ? (0, labProvedores_1.finalDaChave)(a.chave) : ((atual === null || atual === void 0 ? void 0 : atual.final) || ''), base_url: a.base_url, por: a.ator.nome, por_uid: a.ator.uid, em: firestore_1.FieldValue.serverTimestamp() }, ((0, labProvedores_1.servidorDoOrgao)(prov.id) ? { no_brasil: a.no_brasil === true } : {})), (dono !== labProvedores_1.DONO_PLATAFORMA ? { ciencia_em: firestore_1.FieldValue.serverTimestamp() } : {}));
    await db.collection(exports.COL.config).doc(dono).set({ provedores: { [prov.id]: registro } }, { merge: true });
}
async function removerChave(db, dono, prov) {
    await refChave(db, dono, prov.id).delete();
    await db.collection(exports.COL.config).doc(dono).set({ provedores: { [prov.id]: firestore_1.FieldValue.delete() }, catalogo: { [prov.id]: firestore_1.FieldValue.delete() } }, { merge: true });
}
/** Destino de chamada com a chave decifrada. Nunca sai da function. */
async function destino(db, dono, prov, cfg) {
    const pc = cfg.provedores[prov.id];
    if (!pc)
        throw new Recusa(`${prov.nome} não está configurado.`);
    const s = await refChave(db, dono, prov.id).get();
    const chave = s.exists ? await (0, cofre_1.decifrar)(db, s.data()) : '';
    return { prov, base_url: pc.base_url || prov.base_url, chave };
}
/** Situação do órgão para usar IA: módulo ligado e plataforma permitindo. */
async function bloqueioDoOrgao(db, orgId) {
    const { motivo, org } = await bloqueioIA(db, orgId);
    // Laboratório desligado explica melhor que "IA desligada" (que, sem ia.ativo gravado, é o mesmo fato).
    if (!motivo || motivo === laboratorio_1.MOTIVO_IA_DESLIGADA)
        return { motivo: (0, laboratorio_1.labDoOrgao)(org).ativo ? motivo : 'O Laboratório está desligado neste órgão.', org };
    return { motivo, org };
}
/**
 * Porta da IA do órgão, sem exigir o Laboratório (docs/IA_DO_ORGAO.md): flag e autorização da plataforma,
 * órgão suspenso, emergência da plataforma e a IA ligada no órgão. Usada por toda chamada a provedor e
 * pelos módulos fora do Laboratório (fechamento do mês); o Laboratório soma a isso o próprio liga/desliga.
 */
async function bloqueioIA(db, orgId) {
    var _a, _b;
    const [orgS, flags, plat] = await Promise.all([
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('featureFlags').get(),
        db.collection('platformConfig').doc('laboratorio').get(),
    ]);
    const org = orgS.data() || {};
    const motivo = (0, laboratorio_1.motivoBloqueio)({ flagLigada: ((_b = (_a = flags.data()) === null || _a === void 0 ? void 0 : _a.flags) === null || _b === void 0 ? void 0 : _b[laboratorio_1.FLAG_LABORATORIO]) === true, plataforma: (0, laboratorio_1.mesclarPlataforma)(plat.data()), orgId, orgSuspensa: (0, vinculo_1.orgSuspensa)(org) })
        || ((0, laboratorio_1.iaDoOrgao)(org).ativo ? null : laboratorio_1.MOTIVO_IA_DESLIGADA);
    return { motivo, org };
}
/**
 * Modelos que o órgão pode escolher para uma tarefa: os do catálogo do órgão
 * nos provedores com chave do órgão ou da plataforma (com autorização).
 */
async function modelosDoOrgao(db, orgId) {
    var _a;
    const [cfg, plat] = await Promise.all([lerConfig(db, orgId), lerConfig(db, labProvedores_1.DONO_PLATAFORMA)]);
    const aut = (_a = plat.autorizacoes) === null || _a === void 0 ? void 0 : _a[orgId];
    const usaveis = new Set([...Object.keys(cfg.provedores), ...((aut === null || aut === void 0 ? void 0 : aut.provedores) || []).filter((id) => plat.provedores[id])]);
    return Object.entries(cfg.catalogo).filter(([id]) => usaveis.has(id) && labProvedores_1.PROVEDORES[id])
        .flatMap(([id, ms]) => ms.map((m) => (Object.assign(Object.assign({}, m), { provedor: id, provedor_nome: labProvedores_1.PROVEDORES[id].nome }))));
}
/** Nota medida de cada modelo (`provedor::modelo`): média das 30 últimas rodadas concluídas da Avaliação do órgão. */
async function medidasDoOrgao(db, orgId) {
    const rs = await db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(30).get();
    return NM.notasMedidas(rs.docs.map((d) => d.data()).filter((d) => d.status === 'concluida').map((d) => {
        var _a;
        return ({
            redator: d.redator_efetivo || ((_a = d.variante) === null || _a === void 0 ? void 0 : _a.redator) || null, nota_media: (0, labAvaliacao_1.resumoRodada)(d.casos || []).nota_media
        });
    }));
}
/**
 * Modelos para as telas de escolha (assistente, agentes, IA do acervo, busca, Avaliação): os do catálogo do órgão
 * com as mesmas informações da aba Modelos (nota e nível estimados, nota medida). Só para exibir; a execução usa modelosDoOrgao.
 */
async function modelosParaEscolha(db, orgId) {
    const [ms, medidas] = await Promise.all([modelosDoOrgao(db, orgId), medidasDoOrgao(db, orgId)]);
    return NM.comEstimadas(ms).map((m) => {
        const med = medidas[`${m.provedor}::${m.id}`];
        return med ? Object.assign(Object.assign({}, m), { nota_medida: med }) : m;
    });
}
const dolar = async (db) => { var _a, _b; return Number((_b = (_a = (await db.collection('platformConfig').doc('custos').get()).data()) === null || _a === void 0 ? void 0 : _a.precos) === null || _b === void 0 ? void 0 : _b.dolar) || 5.4; };
exports.dolar = dolar;
/** Fonte da chave e o modelo do catálogo que vale para o órgão. */
function escolher(cfgOrg, cfgPlat, orgId, prov, modeloId) {
    var _a;
    const autorizacao = ((_a = cfgPlat.autorizacoes) === null || _a === void 0 ? void 0 : _a[orgId]) || null;
    const fonte = (0, labProvedores_1.resolverFonte)({ provedor: prov.id, orgTemChave: !!cfgOrg.provedores[prov.id], plataformaTemChave: !!cfgPlat.provedores[prov.id], autorizacao });
    if (!fonte)
        throw new Recusa(`${prov.nome} não está disponível para o órgão: sem chave do órgão e sem autorização da plataforma.`);
    const doOrgao = (cfgOrg.catalogo[prov.id] || []).find((m) => m.id === modeloId);
    if (!doOrgao)
        throw new Recusa('Este modelo não está no catálogo do órgão.');
    if (fonte === 'orgao')
        return { fonte, modelo: doOrgao, autorizacao };
    const daPlat = (cfgPlat.catalogo[prov.id] || []).find((m) => m.id === modeloId);
    if (!daPlat)
        throw new Recusa('A plataforma não liberou este modelo.');
    return { fonte, modelo: daPlat, autorizacao };
}
/**
 * A porta única de IA. Recusa (Recusa) sem módulo ligado, chave, modelo no
 * catálogo ou orçamento; chama; registra o uso e dá os avisos de 50/80/100%.
 * ponytail: a conferência de orçamento é antes da chamada, sem trava; chamadas
 * simultâneas podem passar do limite pelo valor das que estavam em curso.
 */
async function executarIA(db, p, buscar) {
    return porta(db, p, (dest, b, modelo) => (0, ia_1.chamarTexto)(dest, Object.assign({ modelo, mensagens: p.mensagens, sistema: p.sistema, max_tokens: p.max_tokens, json: p.json, aoVivo: p.aoVivo }, (typeof p.temperatura === 'number' ? { temperatura: p.temperatura } : {})), b), buscar);
}
/** Vetores de busca (embeddings) pela mesma porta: módulo, catálogo, orçamento e registro de uso. */
async function executarEmbedding(db, p, buscar) {
    // Vetores locais (serviço de IA local do projeto): sem provedor, sem chave e sem custo; o texto não sai do projeto.
    if ((0, labTrechos_1.ehVetorLocal)(p)) {
        const { motivo } = await bloqueioIA(db, p.orgId);
        if (motivo)
            throw new Recusa(motivo);
        return { vetores: await (0, servicosDocumento_1.vetoresLocais)(p.textos, p.finalidade === 'acervo_vetores' ? 'passage' : 'query'), custo_brl: 0, fonte: 'plataforma' };
    }
    return porta(db, p, (dest, b, modelo) => (0, ia_1.chamarEmbedding)(dest, { modelo, textos: p.textos, dimensao: p.dimensao }, b), buscar);
}
/** Conferências antes de qualquer chamada (módulo, chave, catálogo, orçamento) e o destino com a chave. */
async function preparar(db, p, conferirOrcamento = true, direto = false) {
    var _a;
    const prov = (0, exports.provedorOuErro)(p.provedor);
    const { motivo } = await bloqueioIA(db, p.orgId);
    if (motivo)
        throw new Recusa(motivo);
    const agora = new Date();
    const mes = (0, labProvedores_1.mesDe)(agora);
    const dia = (0, labProvedores_1.diaDe)(agora);
    const refMes = db.collection(exports.COL.mensal).doc(`${p.orgId}_${mes}`);
    const [cfgOrg, cfgPlat, usoSnap, cotacao] = await Promise.all([lerConfig(db, p.orgId), lerConfig(db, labProvedores_1.DONO_PLATAFORMA), refMes.get(), (0, exports.dolar)(db)]);
    const escolhido = escolher(cfgOrg, cfgPlat, p.orgId, prov, p.modelo);
    const { fonte, autorizacao } = escolhido;
    // 6.63: modelo "só em lote" (":batch") numa chamada direta: chama o mesmo modelo sem o sufixo. O preço é o do
    // modelo direto no catálogo; sem ele, o do lote desfeito o desconto (estimativa).
    const chamado = direto && (0, labProvedores_1.soLote)(p.modelo) ? (0, labProvedores_1.idDireto)(p.modelo) : p.modelo;
    const lote = escolhido.modelo;
    const modelo = chamado === p.modelo ? lote
        : ((fonte === 'orgao' ? cfgOrg : cfgPlat).catalogo[prov.id] || []).find((m) => m.id === chamado)
            || Object.assign(Object.assign({}, lote), { entrada: (lote.entrada || 0) / exports.FATOR_LOTE, saida: (lote.saida || 0) / exports.FATOR_LOTE });
    // B3: regra do órgão de tratamento no Brasil (vale para a chave do órgão e para a da plataforma).
    const provCfg = (fonte === 'orgao' ? cfgOrg : cfgPlat).provedores[prov.id];
    const recRes = (0, labProvedores_1.recusaResidencia)(cfgOrg.residencia || 'livre', p.sensivel === true, (0, labProvedores_1.noBrasil)(prov.id, (0, labProvedores_1.modeloDoCadastro)(prov.id, p.modelo), provCfg === null || provCfg === void 0 ? void 0 : provCfg.no_brasil), modelo.nome || p.modelo);
    if (recRes)
        throw new RecusaResidencia(recRes);
    const semOrc = conferirOrcamento && (0, labProvedores_1.motivoSemOrcamento)({ fonte, orcamento: cfgOrg.orcamento, autorizacao, uso: (usoSnap.data() || {}), uid: p.uid, dia, limitePessoa: ((_a = cfgOrg.limites_pessoa) === null || _a === void 0 ? void 0 : _a[p.uid]) || null });
    if (semOrc)
        throw new Recusa(semOrc);
    const dest = await destino(db, fonte === 'orgao' ? p.orgId : labProvedores_1.DONO_PLATAFORMA, prov, fonte === 'orgao' ? cfgOrg : cfgPlat);
    return { prov, mes, dia, refMes, cfgOrg, cotacao, fonte, modelo, autorizacao, dest, chamado };
}
async function porta(db, p, chamar, buscar) {
    const pr = await preparar(db, p, true, true);
    const { prov, mes, fonte, dest } = pr;
    let r;
    try {
        r = await chamar(dest, buscar !== null && buscar !== void 0 ? buscar : await provedorSimulado(db), pr.chamado);
    }
    catch (e) {
        await db.collection(exports.COL.uso).add({
            organization_id: p.orgId, mes, uid: p.uid, nome: p.nome, finalidade: p.finalidade, provedor: prov.id, modelo: p.modelo, fonte,
            tokens_entrada: 0, tokens_saida: 0, custo_usd: 0, custo_brl: 0, ms: 0,
            erro: (0, labProvedores_1.semChave)(e instanceof Error ? e.message : String(e), dest.chave), em: firestore_1.FieldValue.serverTimestamp(),
        });
        // Etapa 15: falha do provedor vira ocorrência (baixa; repetida, sobe de gravidade e avisa).
        await (0, ocorrencias_1.registrarOcorrencia)({
            chave: `laboratorio:modelo:${prov.id}:${p.modelo}`, categoria: 'rotinas', gravidade: 'baixa',
            titulo: `Laboratório: ${prov.nome}, modelo ${p.modelo}, respondeu com erro`,
            detalhe: (0, labProvedores_1.semChave)(e instanceof Error ? e.message : String(e), dest.chave).slice(0, 500),
        });
        throw e;
    }
    return Object.assign(Object.assign({}, r), { custo_brl: await contabilizar(db, p, pr, r), fonte });
}
/** A5: lote sai pela metade do preço nas duas APIs aceitas (Anthropic e OpenAI). */
exports.FATOR_LOTE = 0.5;
/** Registro de uso, total do mês e avisos de orçamento de uma resposta. Devolve o custo em R$. */
async function contabilizar(db, p, pr, r, lote = false) {
    var _a;
    const { prov, mes, dia, refMes, cfgOrg, cotacao, fonte, modelo, autorizacao } = pr;
    const fator = lote ? exports.FATOR_LOTE : 1;
    const cache = { leitura: r.tokens_cache_leitura || 0, escrita: r.tokens_cache_escrita || 0, formato: prov.formato };
    const estimado = +((0, labProvedores_1.custoBrl)(modelo, r.tokens_entrada, r.tokens_saida, cotacao, cache) * fator).toFixed(6);
    // 6.73: quando o provedor diz quanto cobrou, vale o cobrado (não a conta pela tabela de preços do catálogo).
    const cobrado = !lote && r.custo_usd_provedor !== undefined;
    const brl = cobrado ? +(r.custo_usd_provedor * cotacao).toFixed(6) : estimado;
    const usd = brl / cotacao;
    // A1 e A5: quanto a mesma chamada custaria sem cache e fora do lote (toda a entrada a preço cheio).
    const cheioBrl = +(0, labProvedores_1.custoBrl)(modelo, r.tokens_entrada + cache.leitura + cache.escrita, r.tokens_saida, cotacao).toFixed(6);
    await db.collection(exports.COL.uso).add(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({ organization_id: p.orgId, mes, uid: p.uid, nome: p.nome, finalidade: p.finalidade, provedor: prov.id, modelo: p.modelo, fonte, tokens_entrada: r.tokens_entrada, tokens_saida: r.tokens_saida, custo_usd: usd, custo_brl: brl, ms: r.ms }, (cache.leitura || cache.escrita ? { tokens_cache_leitura: cache.leitura, tokens_cache_escrita: cache.escrita } : {})), (cache.leitura || cache.escrita || lote ? { economia_brl: +(cheioBrl - brl).toFixed(6) } : {})), (lote ? { lote: true } : {})), (pr.chamado !== p.modelo ? { modelo_chamado: pr.chamado } : {})), (cobrado ? { custo_origem: 'provedor', custo_estimado_brl: estimado } : {})), { sem_preco: !cobrado && !(modelo.entrada || modelo.saida), em: firestore_1.FieldValue.serverTimestamp() }));
    // O cobrado ficou longe do estimado: o preço do catálogo está errado para este modelo (a rotina diária corrige; aqui avisa).
    if (cobrado && (0, labCatalogo_1.diverge)(brl, estimado)) {
        await (0, ocorrencias_1.registrarOcorrencia)({
            chave: `laboratorio:preco:${prov.id}:${p.modelo}`, categoria: 'custos', gravidade: 'media',
            titulo: `Laboratório: ${prov.nome} cobrou diferente do preço do catálogo no modelo ${p.modelo}`,
            detalhe: `Órgão ${p.orgId}. Cobrado R$ ${brl.toFixed(4)}, estimado pela tabela R$ ${estimado.toFixed(4)} (${r.tokens_entrada} tokens de entrada, ${r.tokens_saida} de saída). O gasto registrado é o cobrado. Atualize o catálogo em IA e custos › Modelos.`,
        }).catch((e) => console.error('laboratorio: ocorrência de preço', e));
    }
    const avisos = await registrarNoMes(db, refMes, { fonte, uid: p.uid, dia, brl, limite: fonte === 'orgao' ? Number((_a = cfgOrg.orcamento) === null || _a === void 0 ? void 0 : _a.mensal_brl) || 0 : Number(autorizacao === null || autorizacao === void 0 ? void 0 : autorizacao.orcamento_brl) || 0 });
    if (avisos.length)
        await avisarAdmins(db, p.orgId, fonte, Math.max(...avisos)).catch((e) => console.error('laboratorio: aviso de orçamento não enviado', e));
    // Etapa 15: orçamento esgotado vira ocorrência (a da plataforma é dinheiro da plataforma: gravidade alta).
    if (avisos.includes(100)) {
        await (0, ocorrencias_1.registrarOcorrencia)({
            chave: `laboratorio:orcamento:${fonte}:${p.orgId}:${mes}`, categoria: 'custos', gravidade: fonte === 'plataforma' ? 'alta' : 'media',
            titulo: `Laboratório: ${fonte === 'plataforma' ? 'o orçamento da chave da plataforma' : 'o orçamento do órgão'} se esgotou em ${mes}`,
            detalhe: `Órgão ${p.orgId}. Novas chamadas de IA estão recusadas até o próximo mês ou até o orçamento subir.`,
        });
    }
    return brl;
}
/** A5: o provedor e o modelo aceitam lote com a chave que o órgão usaria agora? (sem conferir orçamento) */
async function aceitaLoteIA(db, p) {
    try {
        return (0, ia_1.aceitaLote)((await preparar(db, p, false)).dest);
    }
    catch (_a) {
        return false;
    }
}
/**
 * A5: envia um lote pela porta (módulo, catálogo e orçamento conferidos no envio). O uso é registrado ao colher.
 * ponytail: o orçamento é conferido no envio; o custo entra até 24 h depois e pode passar do limite pelo valor do lote.
 */
async function enviarLoteIA(db, p, itens, buscar) {
    const { dest } = await preparar(db, p);
    return (0, ia_1.enviarLote)(dest, p.modelo, itens, buscar !== null && buscar !== void 0 ? buscar : await provedorSimulado(db));
}
async function lerLoteIA(db, p, id, buscar) {
    const { dest } = await preparar(db, p, false);
    return (0, ia_1.lerLote)(dest, id, buscar !== null && buscar !== void 0 ? buscar : await provedorSimulado(db));
}
/** A5: registra o uso de uma resposta do lote (metade do preço) em nome de quem pediu. */
async function registrarUsoLote(db, p, r) {
    return contabilizar(db, p, await preparar(db, p, false), r, true);
}
async function registrarNoMes(db, ref, a) {
    return db.runTransaction(async (tx) => {
        var _a, _b, _c, _d;
        const d = (await tx.get(ref)).data() || {};
        const campo = a.fonte === 'orgao' ? 'orgao_brl' : 'plataforma_brl';
        const antes = Number(d[campo]) || 0;
        const avisos = (0, labProvedores_1.avisosCruzados)(antes, antes + a.brl, a.limite, ((_a = d.avisos) === null || _a === void 0 ? void 0 : _a[a.fonte]) || []);
        const pessoa = ((_b = d.pessoas) === null || _b === void 0 ? void 0 : _b[a.uid]) || {};
        tx.set(ref, Object.assign(Object.assign({ [campo]: antes + a.brl, chamadas: (Number(d.chamadas) || 0) + 1, pessoas: { [a.uid]: { mes_brl: (Number(pessoa.mes_brl) || 0) + a.brl, dias: { [a.dia]: (Number((_c = pessoa.dias) === null || _c === void 0 ? void 0 : _c[a.dia]) || 0) + a.brl } } } }, (avisos.length ? { avisos: { [a.fonte]: [...(((_d = d.avisos) === null || _d === void 0 ? void 0 : _d[a.fonte]) || []), ...avisos] } } : {})), { atualizado_em: firestore_1.FieldValue.serverTimestamp() }), { merge: true });
        return avisos;
    });
}
/** Sino e e-mail para quem configura o Laboratório no órgão. */
async function avisarAdmins(db, orgId, fonte, nivel) {
    const qual = fonte === 'orgao' ? 'O orçamento do órgão' : 'O orçamento que a plataforma deu ao órgão';
    const titulo = nivel >= 100 ? 'Laboratório: orçamento do mês esgotado' : `Laboratório: ${nivel}% do orçamento do mês usado`;
    const mensagem = nivel >= 100
        ? `${qual} para o Laboratório acabou. Novas chamadas de IA estão recusadas até o próximo mês ou até o orçamento subir.`
        : `${qual} para o Laboratório chegou a ${nivel}% neste mês.`;
    await notificarConfiguradores(db, orgId, 'orcamento', titulo, mensagem, 'O uso aparece em Painel Administrativo › Inteligência artificial › Uso.');
}
/** Aviso no sino e por e-mail para quem configura a IA ou o assistente no órgão (orçamento, B2 qualidade). */
async function notificarConfiguradores(db, orgId, subtype, titulo, mensagem, onde) {
    const mems = await db.collection('userOrganizations').where('organization_id', '==', orgId).get();
    const alvos = mems.docs.map((d) => d.data()).filter((m) => !(0, vinculo_1.vinculoBloqueado)(m) && (0, permissions_1.hasAnyOrgPermission)(m, ['configure_ia', 'configure_assistente', 'configure_laboratorio']));
    if (!alvos.length)
        return;
    const batch = db.batch();
    for (const m of alvos) {
        batch.set(db.collection('notifications').doc(), {
            user_id: m.user_id, type: 'laboratorio', subtype, title: titulo, message: mensagem,
            organization_id: orgId, entity_type: 'laboratorio', entity_id: orgId, read: false, created_at: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    await batch.commit();
    for (const m of alvos)
        if (m.user_email)
            await (0, email_1.sendEmail)({ to: String(m.user_email), subject: titulo, html: `<p>${mensagem}</p><p>${onde}</p>` }).catch(() => false);
}
/**
 * Provedor simulado, só no emulador e só quando o teste liga `labTeste/ia_simulada`
 * (os e2e não têm rede). Em produção `FUNCTIONS_EMULATOR` não existe e nada muda.
 * Responde como um provedor compatível com OpenAI: transcrição fixa para imagem,
 * análise em JSON com o primeiro item de cada lista da taxonomia para texto.
 */
async function provedorSimulado(db) {
    if (process.env.FUNCTIONS_EMULATOR !== 'true')
        return undefined;
    const sim = (await db.collection('labTeste').doc('ia_simulada').get()).data();
    if (!(sim === null || sim === void 0 ? void 0 : sim.ligada))
        return undefined;
    const simular = async (url, init) => {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w;
        // 6.62: `falha` faz o provedor simulado recusar tudo (erro 400), para testar a parada por erro repetido.
        if (sim.falha)
            return new Response(JSON.stringify({ error: { message: String(sim.falha) } }), { status: 400 });
        // 6.73: a lista de modelos do provedor (`lista_modelos`, no formato dele), para conferir a atualização do catálogo.
        if (/\/models$/.test(url) && (!init.method || init.method === 'GET'))
            return new Response(JSON.stringify(sim.lista_modelos || { data: [] }), { status: 200 });
        if (init.body instanceof FormData) {
            const id = `arq-${simLote.size + 1}`;
            simLote.set(id, await init.body.get('file').text());
            return new Response(JSON.stringify({ id }), { status: 200 });
        }
        const lote = /\/batches(?:\/([^/]+))?$/.exec(url);
        if (lote && lote[1])
            return new Response(JSON.stringify({ id: lote[1], status: 'completed', output_file_id: `saida-${lote[1]}` }), { status: 200 });
        const arquivo = /\/files\/([^/]+)\/content$/.exec(url);
        if (arquivo)
            return new Response(simLote.get(decodeURIComponent(arquivo[1])) || '', { status: 200 });
        if (lote) {
            const id = `lote-${simLote.size + 1}`;
            const saida = await Promise.all(String(simLote.get(JSON.parse(String(init.body)).input_file_id) || '').split('\n').filter(Boolean).map(async (l) => {
                const j = JSON.parse(l);
                const r = await simular(url.replace(/\/batches$/, '/chat/completions'), { method: 'POST', body: JSON.stringify(j.body) });
                return JSON.stringify({ custom_id: j.custom_id, response: { status_code: 200, body: await r.json() } });
            }));
            simLote.set(`saida-${id}`, saida.join('\n'));
            return new Response(JSON.stringify({ id, status: 'validating' }), { status: 200 });
        }
        const corpo = JSON.parse(String(init.body || '{}'));
        // 6.63: como nos agregadores, a variante ":batch" não aceita chamada direta.
        if (/:batch$/.test(String(corpo.model)))
            return new Response(JSON.stringify({ error: { message: `${corpo.model} cannot be used with the chat/completions endpoint`, code: 404 } }), { status: 404 });
        if (url.endsWith('/embeddings')) {
            // Vetor por palavras (768 posições, sem acento): textos com palavras em comum ficam próximos.
            const vetor = (t) => {
                const v = new Array(768).fill(0);
                for (const w of t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || []) {
                    let h = 0;
                    for (const ch of w.slice(0, 6))
                        h = (h * 31 + ch.charCodeAt(0)) % 768;
                    v[h] += 1;
                }
                const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
                return v.map((x) => x / n);
            };
            const entradas = corpo.input || [];
            return new Response(JSON.stringify({ data: entradas.map((t, index) => ({ index, embedding: vetor(t) })), usage: { prompt_tokens: entradas.join(' ').length / 4 | 0 } }), { status: 200 });
        }
        const ultima = (_b = (_a = corpo.messages) === null || _a === void 0 ? void 0 : _a[corpo.messages.length - 1]) === null || _b === void 0 ? void 0 : _b.content;
        const sistema = String(((_d = (_c = corpo.messages) === null || _c === void 0 ? void 0 : _c.find((m) => m.role === 'system')) === null || _d === void 0 ? void 0 : _d.content) || '');
        const pedido = Array.isArray(ultima) ? String(((_e = ultima.find((x) => x.type === 'text')) === null || _e === void 0 ? void 0 : _e.text) || '') : String(ultima || '');
        // 6.73: `custo_usd` faz o provedor simulado informar o valor cobrado, como o OpenRouter (`usage.cost`).
        const usage = Object.assign({ prompt_tokens: 1000, completion_tokens: 500 }, (typeof sim.custo_usd === 'number' ? { cost: sim.custo_usd } : {}));
        // A3: com stream, responde em eventos (pedaços de 12 caracteres e o uso no fim), como os provedores.
        const responder = (texto) => (corpo.stream
            ? new Response([...(texto.match(/[\s\S]{1,12}/g) || []).map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`),
                `data: ${JSON.stringify({ choices: [], usage })}\n\n`, 'data: [DONE]\n\n'].join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } })
            : new Response(JSON.stringify({ choices: [{ message: { content: texto } }], usage }), { status: 200 }));
        // Modelo "fora do ar" de propósito, para o e2e conferir a troca pelo modelo reserva.
        if (String(corpo.model || '').includes('fora-do-ar'))
            return new Response('indisponível', { status: 503 });
        // 6.64: conta sem crédito (erro que não é passageiro), para o e2e conferir a reserva e a parada da fila.
        if (String(corpo.model || '').includes('sem-credito'))
            return new Response(JSON.stringify({ error: { message: 'This request requires more credits', code: 402 } }), { status: 402 });
        // Fechamento do mês (docs/AUTOMACOES_TRIBUNAL.md): resultado pelo "CONDENO", promotor pela marca do nome
        // ("Nome Exposto" se o nome chegou sem pseudônimo) e um término fora do formato, que deve ser descartado.
        if (sistema.includes('sessões do Tribunal do Júri')) {
            const marca = (_f = /\[NOME_\d+\]/.exec(pedido)) === null || _f === void 0 ? void 0 : _f[0];
            return responder(JSON.stringify({ campos: {
                    resultado: { valor: /CONDENO/.test(pedido) ? 'PROCEDÊNCIA' : '', motivo: 'O trecho diz "CONDENO".' },
                    promotor: { valor: marca || 'Nome Exposto', motivo: `Compareceu ${marca || ''}`.trim() },
                    horario: { valor: 'às 18:45', motivo: 'formato errado' },
                } }));
        }
        // Assistente (etapa 7): orquestrador planeja, busca, lê a fonte 1 e finaliza; crítico dá nota; redator cita [1].
        // Etapa 9: agente do órgão (também nos passos de pipeline) responde com a tarefa recebida.
        // 6.79: rascunho de página da wiki. Cita cada documento recebido e deixa uma frase sem fonte, para o e2e
        // conferir o aviso da tela e a recusa na publicação.
        if (sistema.includes('páginas da wiki interna')) {
            const docs = [...pedido.matchAll(/<documento n="(\d+)" titulo="([^"]*)">/g)];
            return responder([
                `# ${((_g = /Tema da página: (.*)/.exec(pedido)) === null || _g === void 0 ? void 0 : _g[1]) || 'Página'}`,
                `Resumo simulado do tema com base nos documentos ${docs.map((d) => `[${d[1]}]`).join('')}.`,
                '## O que os documentos dizem',
                docs.map((d) => `- Ponto tirado de "${d[2]}" [${d[1]}]`).join('\n'),
                'Frase simulada que a IA escreveu sem indicar a fonte.',
            ].join('\n\n'));
        }
        if (sistema.includes('Você é o AGENTE «')) {
            const nomeAg = ((_h = /AGENTE «([^»]+)»/.exec(sistema)) === null || _h === void 0 ? void 0 : _h[1]) || '';
            const passo = (_j = /PASSO DO PIPELINE «([^»]+)»/.exec(pedido)) === null || _j === void 0 ? void 0 : _j[1];
            const nota = `${passo ? `Saída simulada de "${passo}"` : `Nota simulada do agente ${nomeAg}`}${pedido.includes('[1] ') ? ' com base na fonte [1]' : ''}.${sistema.includes('SKILL «') ? ' (com skill)' : ''}${corpo.temperature !== 0.3 ? ` Temperatura ${corpo.temperature}.` : ''}`;
            // C2: com o contrato de saída, responde em ACHADOS / LACUNAS / CONFIANÇA (baixa quando não houve fonte).
            // D3: modelo "fora-do-formato" ignora o contrato, para o e2e conferir a nova tentativa no modelo reserva.
            if (!sistema.includes('FORMATO DA RESPOSTA') || String(corpo.model || '').includes('fora-do-formato'))
                return responder(nota);
            const comFonte = pedido.includes('[1] ');
            return responder(`ACHADOS:\n- ${nota}\nLACUNAS:\n- ${comFonte ? 'nenhuma' : 'não há fontes do acervo para esta tarefa'}\nCONFIANÇA: ${comFonte ? 'alta' : 'baixa'}, resposta simulada.`);
        }
        // Análise preliminar (função reservada): entendimento, ficha (trecho copiado do texto lido), questões e minuta citando [1].
        if (sistema.includes('ANÁLISE PRELIMINAR · ENTENDIMENTO')) {
            const qs = [...pedido.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
            return responder(JSON.stringify({ materia: 'Contrato emergencial de transporte escolar', resumo: 'Consulta sobre prorrogação de contrato emergencial.', questoes: qs.length ? qs : ['Pode prorrogar o contrato emergencial?'], palavras_chave: ['prorrogação', 'contrato emergencial', 'transporte escolar'], normas: ['Lei 14.133/2021, art. 75, VIII'], lacunas: [] }));
        }
        if (sistema.includes('ANÁLISE PRELIMINAR · FICHA')) {
            const linha = /\[p\. (\d+)\]\n([^\n]{20,})/.exec(pedido);
            const trecho = linha ? linha[2].slice(0, 80) : '';
            return responder(JSON.stringify({ resumo: 'Consulta anterior sobre contrato emergencial.', semelhanca: 'alta', porque: 'Mesmo objeto.', conclusao: 'Vedada a prorrogação.', pontos: trecho ? [{ texto: 'Prazo do contrato emergencial', trecho, pagina: Number(linha[1]) }] : [] }));
        }
        if (sistema.includes('ANÁLISE PRELIMINAR · QUESTÕES')) {
            const qs = [...(((_k = /QUESTÕES:\n([\s\S]*?)\n\n/.exec(pedido)) === null || _k === void 0 ? void 0 : _k[1]) || '').matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
            return responder(JSON.stringify({ questoes: qs.map((q) => ({ questao: q, fontes_dizem: pedido.includes('[1] ') ? 'A consulta anterior responde [1].' : '', fontes: pedido.includes('[1] ') ? [1] : [], convergem: pedido.includes('[1] ') ? 'sim' : 'sem_fontes', lacunas: '' })) }));
        }
        if (sistema.includes('ANÁLISE PRELIMINAR · MINUTA')) {
            // Rodada 2: as fontes vêm no fim das instruções (cache do provedor), não mais no pedido.
            const trecho = (_l = /— "([^"]+)"/.exec(`${sistema}\n${pedido}`)) === null || _l === void 0 ? void 0 : _l[1];
            const ajustes = `${sistema.includes('LIÇÕES DO ÓRGÃO') ? ' (simulado: lições do órgão)' : ''}${sistema.includes('INSTRUÇÕES DO ÓRGÃO PARA ESTE AGENTE') ? ' (simulado: instruções do órgão)' : ''}`;
            // Teste da conferência de transcrição: "ASPAS-FALSAS" no contexto põe uma citação inventada, que a correção tira.
            const falsa = pedido.includes('ASPAS-FALSAS') && !pedido.includes('não são cópia exata') ? ' Ainda: "este trecho inventado não está em fonte nenhuma do acervo" [1].' : '';
            const estilos = (pedido.match(/<documento n="estilo \d+"/g) || []).length;
            return responder(`MINUTA\n\nEMENTA: Contrato emergencial. Prorrogação.\n\nI. RELATÓRIO\nTrata-se de consulta sobre contrato emergencial.\n\nII. ANÁLISE\n${trecho ? `Como já assentado, "${trecho}" [1].${falsa}` : 'Não há consulta anterior no acervo [COMPLETAR: fundamento].'}\n\nIII. CONCLUSÃO\nÉ o parecer preliminar.${sistema.includes('Senhor Prefeito') ? ' Senhor Prefeito.' : ''}${estilos ? ` (simulado: ${estilos} modelo(s) de estilo)` : ''}${ajustes}`);
        }
        // Rodada 2: o reordenador tira a candidata cuja capa diz "SEM-RELACAO"; o aprendiz propõe uma lição e, se já há lição, tira a 1.
        if (sistema.includes('ANÁLISE PRELIMINAR · REORDENAR')) {
            const linhas = [...(pedido.split('REGISTROS ANTERIORES:\n')[1] || '').matchAll(/^(\d+)\. (.*)$/gm)];
            return responder(JSON.stringify({ ordem: linhas.map((m) => ({ k: Number(m[1]), relacao: m[2].includes('SEM-RELACAO') ? 'nenhuma' : 'alta' })) }));
        }
        if (sistema.includes('ANÁLISE PRELIMINAR · LIÇÕES')) {
            return responder(JSON.stringify({ operacoes: [
                    { op: 'incluir', texto: 'Responda cada questão na conclusão, na ordem em que foi feita.', motivo: 'O juiz apontou questões sem resposta em mais de um ensaio.' },
                    ...(/LIÇÕES ATUAIS:\n1\. /.test(pedido) ? [{ op: 'tirar', indice: 1, motivo: 'Lição vaga.' }] : []),
                ] }));
        }
        if (sistema.includes('ANÁLISE PRELIMINAR · GUIA DE ESTILO')) {
            const n = (pedido.match(/<documento n="parecer \d+"/g) || []).length;
            return responder(`- Estrutura: EMENTA; I. RELATÓRIO; II. ANÁLISE; III. CONCLUSÃO.\n- Fecho: "É o parecer."\n- Guia simulado a partir de ${n} parecer(es).`);
        }
        // A4: reordenação — nota pela quantidade de palavras da consulta que aparecem em cada resultado.
        if (sistema.includes('Você ordena resultados')) {
            const palavrasConsulta = (((_m = /CONSULTA: (.*)/.exec(pedido)) === null || _m === void 0 ? void 0 : _m[1]) || '').toLowerCase().split(/\s+/).filter((w) => w.length > 2);
            const blocos = [...pedido.matchAll(/<resultado n="(\d+)">([\s\S]*?)<\/resultado>/g)];
            return responder(JSON.stringify({ notas: blocos.map((b) => ({ n: Number(b[1]), nota: Math.min(10, palavrasConsulta.filter((w) => b[2].toLowerCase().includes(w)).length * 3) })) }));
        }
        // A8: gerador de instruções — devolve instruções simuladas a partir do pedido.
        if (sistema.includes('GERADOR DE INSTRUÇÕES')) {
            const quando = ((_o = /QUANDO USAR \/ O QUE DEVE FAZER: (.*)/.exec(pedido)) === null || _o === void 0 ? void 0 : _o[1]) || '';
            return responder(JSON.stringify({ nome: 'Revisor de TAC', descricao: quando.slice(0, 120), instrucoes: `Você revisa minutas. Tarefa: ${quando}. Cite as fontes [N]. Não invente.`, modelo_saida: pedido.includes('TIPO: skill') ? 'EMENTA. Análise. Conclusão.' : '',
                // G3: diagnóstico que mostra se as evidências de uso chegaram.
                diagnostico: [pedido.includes('EVIDÊNCIAS DE USO') ? `Evidências: ${((_p = /Usado em (\d+) resposta/.exec(pedido)) === null || _p === void 0 ? void 0 : _p[0]) || 'sem uso'}${pedido.includes('Falhas em casos de teste') ? '; falhas de teste' : ''}.` : 'Sem evidências de uso.'],
                mudancas: ['Passos numerados e limites explícitos.'] }));
        }
        // A8: juiz da avaliação (nota 8; 3 no caso de teste sobre Napoleão) e otimizador de instruções.
        if (sistema.includes('VERIFICADOR de citações'))
            return responder(JSON.stringify({ frases: [...pedido.matchAll(/^(\d+)\. \(cita.*$/gm)].map((m) => (m[0].includes('45 dias') ? { i: Number(m[1]), apoio: 'parcial', motivo: 'a fonte não fala em prazo' } : { i: Number(m[1]), apoio: 'sim' })) }));
        // B5: resposta escrita com a versão "otimizada" (segunda tentativa do otimizador) leva nota 9.
        if (sistema.includes('JUIZ DA AVALIAÇÃO'))
            return responder(JSON.stringify(pedido.includes('(versão otimizada)') ? { nota: 9, problemas: [] } : pedido.includes('napoleão') ? { nota: 3, problemas: ['Não usou o acervo.'] } : { nota: 8, problemas: [] }));
        if (sistema.includes('OTIMIZADOR DE INSTRUÇÕES'))
            return responder(JSON.stringify({ instrucoes: `Sempre busque no acervo antes de responder e cite as fontes [N].${pedido.includes('TENTATIVAS ANTERIORES') ? ' Responda só o que o gabarito pede.' : ''}`, mudancas: [`Corrige ${(pedido.match(/CASO \d+/g) || []).length} caso(s) sem fonte.`] }));
        // 6.76: regras de classificação — uma boa (assunto "Transporte escolar" se o órgão tem), uma com valor fora da taxonomia.
        if (sistema.includes('regras simples de classificação')) {
            const lista = (rotulo) => { var _a; try {
                return JSON.parse(((_a = new RegExp(`${rotulo}: (\\[.*\\])`).exec(pedido)) === null || _a === void 0 ? void 0 : _a[1]) || '[]');
            }
            catch (_b) {
                return [];
            } };
            const assuntos = lista('ASSUNTOS');
            return responder(JSON.stringify({ regras: [
                    { nome: 'Transporte escolar', onde: 'qualquer', contem: ['transporte escolar'], todas: false, tipo: '', area: lista('ÁREAS')[0] || '', assunto: assuntos.find((x) => /transporte/i.test(x)) || assuntos[0] || '', natureza: '' },
                    { nome: 'Inventada', onde: 'nome', contem: ['qualquer coisa'], tipo: 'Tipo que não existe' },
                ] }));
        }
        // A6: compactador — resumo com a quantidade de turnos; "Trabalho na …" dito pela pessoa vira fato sugerido.
        if (sistema.includes('COMPACTADOR')) {
            const turnos = (pedido.match(/<turno>/g) || []).length;
            const fato = (_q = /Pessoa: [^\n]*?(Trabalho na [^.\n]+\.)/.exec(pedido)) === null || _q === void 0 ? void 0 : _q[1];
            const antigo = fato ? (_r = /\nM(\d+)\. Trabalho na /.exec(pedido)) === null || _r === void 0 ? void 0 : _r[1] : undefined;
            return responder(JSON.stringify({ resumo: `Resumo simulado de ${turnos} turnos antigos.`, fatos: fato ? [antigo ? { texto: fato, substitui: `M${antigo}` } : fato] : [], procedimentos: pedido.includes('cite a lei antes') ? ['Citar a lei antes da jurisprudência.'] : [] }));
        }
        if (sistema.includes('ORQUESTRADOR')) {
            const item = (rotulo) => { var _a; return (_a = new RegExp(`${rotulo}:\\n- ([a-z0-9_-]+):`).exec(sistema)) === null || _a === void 0 ? void 0 : _a[1]; };
            const ag = item('AGENTES DISPONÍVEIS');
            const sk = item('SKILLS DISPONÍVEIS');
            const pl = item('PIPELINES DISPONÍVEIS');
            // Etapa 10: a ferramenta de módulo que o PEDIDO nomeia (ex.: "use consultas_buscar texto merenda"), uma vez.
            const ferr = [...sistema.matchAll(/\n- ([a-z]+_[a-z]+|calendario|estrutura|modelos|relatorio|mcp) \{/g)].map((m) => m[1]).find((id) => { var _a; return new RegExp(`\\b${id}\\b`).test((((_a = /PEDIDO: (.*)/.exec(pedido)) === null || _a === void 0 ? void 0 : _a[1]) || '')); });
            // Etapa 13: conector com argumentos em JSON logo após o nome ("use web_buscar {"consulta":"x"}").
            const argsCon = (() => { var _a; try {
                return ferr ? JSON.parse(((_a = new RegExp(`PEDIDO: .*?\\b${ferr} (\\{.*\\})`).exec(pedido)) === null || _a === void 0 ? void 0 : _a[1]) || 'null') : null;
            }
            catch (_b) {
                return null;
            } })();
            // Etapa 11: "propor <ação> {json}" no PEDIDO vira a proposta, uma vez (a nota "Ações nos módulos" volta no estado).
            const prop = /PEDIDO: .*?propor ([a-z_]+) (\{.*\})/.exec(pedido);
            const propArgs = (() => { try {
                return prop ? JSON.parse(prop[2]) : null;
            }
            catch (_a) {
                return null;
            } })();
            // E1: pedido com a palavra "ambíguo" vira pergunta de esclarecimento, quando o orquestrador conhece a ação.
            // G2: na rodada de complemento, busca "licitação do transporte" uma vez; depois finaliza.
            if (pedido.includes('LACUNAS:'))
                return responder(JSON.stringify(pedido.includes('"licitação do transporte"') ? { acao: 'finalizar' } : { acao: 'buscar_acervo', consulta: 'licitação do transporte' }));
            const acao = sistema.includes('"acao":"perguntar"') && /PEDIDO: .*ambíguo/i.test(pedido) ? { acao: 'perguntar', pergunta: 'Qual peça você quer?', opcoes: ['Parecer', 'Ofício'] }
                : prop && propArgs && !pedido.includes('Ações nos módulos') && !pedido.includes('PLANO: (nenhum)') ? { acao: 'propor', ferramenta: prop[1], args: propArgs }
                    : pedido.includes('PLANO: (nenhum)') ? { acao: 'plano', passos: ['Buscar no acervo', 'Ler a fonte principal', 'Responder'] }
                        // G1: "filtro tipo X" no pedido vira filtro (se a taxonomia foi oferecida); "e também Y" vira segunda consulta.
                        : pedido.includes('BUSCAS: (nenhuma)') && sistema.includes('buscar_acervo') ? (() => {
                            var _a;
                            const p = (((_a = /PEDIDO: (.*)/.exec(pedido)) === null || _a === void 0 ? void 0 : _a[1]) || '');
                            const f = /filtro (tipo|area|assunto|natureza) ([^;.]+)/.exec(p);
                            const [c1, c2] = p.replace(/ ?filtro .*$/, '').split(' e também ');
                            return Object.assign(Object.assign(Object.assign({ acao: 'buscar_acervo' }, (c2 ? { consultas: [c1.slice(0, 120), c2.slice(0, 120)] } : { consulta: c1.slice(0, 120) })), (f && sistema.includes('FILTROS POSSÍVEIS') ? { filtros: { [f[1]]: f[2].trim() } } : {})), { passo: 1 });
                        })()
                            : pedido.includes('[1] ') && pedido.includes('LEITURAS: (nenhuma)') ? { acao: 'ler', fonte: 1, passo: 2 }
                                : ferr && !prop && argsCon && !pedido.includes(`"${ferr} `) ? { acao: 'consultar', ferramenta: ferr, args: argsCon }
                                    : ferr && !prop && !pedido.includes(`"${ferr} `) ? { acao: 'consultar', ferramenta: ferr, args: { texto: ((_s = /texto (\S+)/.exec(pedido)) === null || _s === void 0 ? void 0 : _s[1]) || '', registro: ((_t = /registro (\S+)/.exec(pedido)) === null || _t === void 0 ? void 0 : _t[1]) || '', documento: ((_u = /documento (\S+)/.exec(pedido)) === null || _u === void 0 ? void 0 : _u[1]) || '' } }
                                        // A9: "em paralelo" no pedido delega aos dois primeiros agentes ao mesmo tempo.
                                        : ag && pedido.includes('NOTAS: (nenhuma)') && /PEDIDO: .*em paralelo/.test(pedido) && sistema.includes('delegar_varios')
                                            ? { acao: 'delegar_varios', tarefas: [...(sistema.split('AGENTES DISPONÍVEIS:\n')[1] || '').matchAll(/^- ([a-z0-9_-]+):/gm)].slice(0, 2).map((m) => ({ agente: m[1], tarefa: 'Analise as fontes encontradas.' })) }
                                            : ag && pedido.includes('NOTAS: (nenhuma)') ? { acao: 'delegar', agente: ag, tarefa: 'Analise as fontes encontradas.' }
                                                : sk && pedido.includes('SKILLS EM USO: (nenhuma)') ? { acao: 'usar_skill', skill: sk }
                                                    : pl && !pedido.includes('Pipeline ') ? { acao: 'rodar_pipeline', pipeline: pl, entrada: 'entrada simulada' }
                                                        // A7: com roteador, "o que é…" é simples; o resto, complexo.
                                                        : Object.assign({ acao: 'finalizar' }, (sistema.includes('"complexidade"') ? { complexidade: /PEDIDO: o que é/i.test(pedido) ? 'simples' : 'complexa' } : {}));
            return responder(JSON.stringify(acao));
        }
        if (sistema.includes('CRÍTICO'))
            return responder(JSON.stringify(pedido.includes('REESCREVA') ? { nota: 9, problemas: [] } : { nota: 8, eixos: { fidelidade: 6, citacoes: 7, completude: 8, clareza: 9 }, problemas: ['Faltou citar a página.'] }));
        if (sistema.includes('PESQUISADOR'))
            return responder('Trecho relevante simulado [p. 1].');
        if (sistema.includes('REDATOR')) {
            const temFonte = pedido.includes('[1] ');
            const imagem = Array.isArray(ultima) && ultima.some((x) => x.type === 'image_url');
            const extras9 = `${pedido.includes('NOTAS DOS AGENTES') ? ' As notas dos agentes foram consideradas.' : ''}${sistema.includes('SKILL «') ? ' Skill aplicada.' : ''}`
                + `${sistema.includes('MEMÓRIA DO ÓRGÃO') ? ' Memória do órgão aplicada.' : ''}${sistema.includes('PREFERÊNCIAS DA PESSOA') ? ' Suas preferências aplicadas.' : ''}${pedido.includes('Instruções do projeto:') ? ' Instruções do projeto aplicadas.' : ''}`;
            return responder(`${pedido.includes('REESCREVA') ? 'Resposta revisada. ' : ''}${sistema.includes('Responda só o que o gabarito pede.') ? '(versão otimizada) ' : ''}${extras9}${temFonte ? 'Segundo o acervo, o transporte escolar é dever do município [1].' : 'Não encontrei fontes no acervo.'} Regra geral do direito administrativo (sem fonte).${/PEDIDO: .*prazo/.test(pedido) && temFonte ? ' O prazo é de 45 dias [1].' : ''}${pedido.includes('ANEXO 1') ? ' O anexo 1 foi considerado.' : ''}${imagem ? ' A imagem foi lida.' : ''}`
                // E3: devolve a marca recebida (o servidor restaura) e denuncia CPF que chegou em claro.
                + `${((_v = /Temperatura [\d.]+\./.exec(pedido)) === null || _v === void 0 ? void 0 : _v[0]) ? ` Agente com ${/Temperatura [\d.]+\./.exec(pedido)[0].toLowerCase()}` : ''}${pedido.includes('[CPF_1]') ? ' O CPF informado é [CPF_1].' : ''}${/\d{3}\.\d{3}\.\d{3}-\d{2}/.test(pedido) ? ' (CPF em claro chegou ao provedor.)' : ''}`
                // Etapa 13: pedido com "gráfico" devolve tabela e bloco de gráfico (tela, .docx, .pdf e .xlsx).
                + (/PEDIDO: .*gráfico/.test(pedido) ? '\n\n| Mês | Casos |\n| --- | --- |\n| Janeiro | 3 |\n| Fevereiro | 5 |\n| Março | 2 |\n\n```grafico\n{"tipo":"barras","titulo":"Casos por mês","dados":[{"rotulo":"Janeiro","valor":3},{"rotulo":"Fevereiro","valor":5},{"rotulo":"Março","valor":2}]}\n```' : ''));
        }
        let texto;
        if (Array.isArray(ultima) || ((_w = ultima === null || ultima === void 0 ? void 0 : ultima[0]) === null || _w === void 0 ? void 0 : _w.type))
            texto = 'OFÍCIO Nº 45/2026\n\nEncaminha a representação sobre o transporte escolar do município.';
        else {
            const primeiro = (rotulo) => { var _a; const m = new RegExp(`${rotulo}: (\\[.*\\])`).exec(String(ultima)); return m ? (_a = JSON.parse(m[1])[0]) !== null && _a !== void 0 ? _a : null : null; };
            texto = '```json\n' + JSON.stringify({
                classificacao: { tipo: primeiro('TIPOS'), area: primeiro('ÁREAS'), assunto: primeiro('ASSUNTOS'), natureza: primeiro('NATUREZAS') },
                ementa: { tipo_documento: 'Parecer', numero: '12/2026', data: '2026-11-30', autor: 'Promotoria', destinatario: '', assunto: 'Análise simulada do documento', sintese: 'Síntese simulada para teste.', fundamentacao: 'Lei 8.429/1992', conclusao: 'Favorável', palavras_chave: ['simulado', 'teste'] },
                pontos: { pessoas: [{ nome: 'Fulano de Tal', papel: 'Prefeito' }], citacoes: ['Lei 8.429/1992, art. 10'], pontos: [{ ponto: 'Dano ao erário', tratamento: 'Afastado' }] },
            }) + '\n```';
        }
        // 6.74: `cortar_abaixo` corta a resposta em JSON quando o limite de saída pedido é menor (resposta truncada, como nos modelos que raciocinam).
        if (typeof sim.cortar_abaixo === 'number' && corpo.response_format && Number(corpo.max_tokens) < sim.cortar_abaixo)
            texto = texto.slice(0, 40);
        return new Response(JSON.stringify({ choices: [{ message: { content: texto } }], usage }), { status: 200 });
    };
    return simular;
}
/** Arquivos e saídas dos lotes do simulador (só emulador). */
const simLote = new Map();
//# sourceMappingURL=motor.js.map