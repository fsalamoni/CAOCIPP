"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COL_TRECHOS = void 0;
exports.ligarBuscaLocalPadrao = ligarBuscaLocalPadrao;
exports.lerVetores = lerVetores;
exports.apagarTrechosDoDoc = apagarTrechosDoDoc;
exports.vetorizarDoc = vetorizarDoc;
exports.buscarSentido = buscarSentido;
exports.concluirTroca = concluirTroca;
exports.limparTrechos = limparTrechos;
const firestore_1 = require("firebase-admin/firestore");
const crypto_1 = require("crypto");
const labTrechos_1 = require("../shared/labTrechos");
const motor_1 = require("./motor");
const acervoDados_1 = require("./acervoDados");
/**
 * Busca por sentido (docs/LABORATORIO.md, etapa 5). Cada documento vira
 * trechos em `labTrechos` com o vetor do modelo do órgão (`vetor_{dimensão}`,
 * índice vetorial com pré-filtro por órgão e modelo). Trechos nunca vão ao
 * navegador: a busca roda aqui e confere o acesso de cada documento depois.
 */
exports.COL_TRECHOS = 'labTrechos';
const LOTE_GRAVACAO = 100;
/**
 * Busca por sentido ligada desde o início (pedido de 07/12/2026): todo órgão com o Laboratório ligado e sem modelo
 * de busca recebe a IA local do SIGO, uma vez só (`vetores_padrao_local` marca a vez). Depois disso, o que o órgão
 * escolher, inclusive nenhum modelo, fica. Os documentos com texto entram na fila só para os vetores.
 */
async function ligarBuscaLocalPadrao(db, ate) {
    const { urlDoServico } = require('../shared/servicosDocumento');
    if (!(await urlDoServico('ia_local')))
        return 0;
    const { enfileirar } = require('./analise');
    const orgs = await db.collection('organizations').where('laboratorio.ativo', '==', true).select().limit(2000).get();
    let ligados = 0;
    for (const o of orgs.docs) {
        if (Date.now() > ate)
            break;
        const ref = db.collection('labConfig').doc(o.id);
        const c = (await ref.get()).data() || {};
        if (c.vetores_padrao_local)
            continue;
        const v = (0, labTrechos_1.configVetoresLimpa)(c.vetores);
        if (v.ativo || v.alvo) {
            await ref.set({ vetores_padrao_local: { em: firestore_1.FieldValue.serverTimestamp(), aplicado: false } }, { merge: true });
            continue;
        }
        await ref.set({ vetores: { ativo: labTrechos_1.VETOR_LOCAL }, vetores_padrao_local: { em: firestore_1.FieldValue.serverTimestamp(), aplicado: true } }, { merge: true });
        const docs = (await db.collection(acervoDados_1.COL_DOCS).where('organization_id', '==', o.id).where('excluido', '==', false).select('sem_ia', 'sem_texto', 'ia.situacao').get()).docs
            .filter((x) => { var _a; return !x.data().sem_ia && !x.data().sem_texto && !['na_fila', 'processando'].includes((_a = x.data().ia) === null || _a === void 0 ? void 0 : _a.situacao); }).map((x) => x.id);
        await enfileirar(db, docs, { uid: '', nome: 'SIGO (busca por sentido padrão)' }, { soVetores: true });
        console.log(`laboratorio: busca por sentido local ligada no órgão ${o.id}; ${docs.length} documento(s) na fila`);
        ligados++;
    }
    return ligados;
}
async function lerVetores(db, orgId) {
    var _a;
    return (0, labTrechos_1.configVetoresLimpa)((_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.vetores);
}
const idTrecho = (docId, chave, n) => `${docId}_${(0, crypto_1.createHash)('sha1').update(chave).digest('hex').slice(0, 8)}_${n}`;
async function apagar(q, limite = Infinity) {
    let total = 0;
    while (total < limite) {
        const s = await q.select().limit(400).get();
        if (s.empty)
            break;
        const b = q.firestore.batch();
        s.docs.forEach((x) => b.delete(x.ref));
        await b.commit();
        total += s.size;
    }
    return total;
}
/** Tira os trechos de um documento (todos os modelos, ou só um). */
async function apagarTrechosDoDoc(db, docId, chave) {
    let q = db.collection(exports.COL_TRECHOS).where('doc_id', '==', docId);
    if (chave)
        q = q.where('modelo_chave', '==', chave);
    await apagar(q);
}
/** Vetoriza um documento com o modelo dado; troca os trechos daquele modelo. Devolve quantos e o custo. */
async function vetorizarDoc(db, a) {
    var _a;
    const chave = (0, labTrechos_1.chaveModelo)(a.escolha);
    const trechos = (0, labTrechos_1.trechosDe)(a.texto);
    let custo = 0;
    let dim = 0;
    const vetores = [];
    for (let i = 0; i < trechos.length; i += labTrechos_1.LOTE_EMBEDDING) {
        const lote = trechos.slice(i, i + labTrechos_1.LOTE_EMBEDDING);
        const r = await (0, motor_1.executarEmbedding)(db, Object.assign(Object.assign({ orgId: a.orgId, uid: a.quem.uid, nome: a.quem.nome, finalidade: 'acervo_vetores' }, a.escolha), { sensivel: a.sensivel === true, textos: lote.map((t) => (0, labTrechos_1.textoParaVetor)(a.titulo, a.contexto || '', t.texto)), dimensao: (0, labTrechos_1.dimensaoPedida)(a.escolha.modelo) }));
        custo += r.custo_brl;
        for (const v of r.vetores)
            vetores.push((0, labTrechos_1.ajustarVetor)(v, a.escolha.modelo));
    }
    dim = ((_a = vetores[0]) === null || _a === void 0 ? void 0 : _a.length) || 0;
    await apagarTrechosDoDoc(db, a.id, chave);
    for (let i = 0; i < trechos.length; i += LOTE_GRAVACAO) {
        const b = db.batch();
        trechos.slice(i, i + LOTE_GRAVACAO).forEach((t, j) => {
            b.set(db.collection(exports.COL_TRECHOS).doc(idTrecho(a.id, chave, t.n)), {
                organization_id: a.orgId, doc_id: a.id, modelo_chave: chave, n: t.n, pag_ini: t.pag_ini, pag_fim: t.pag_fim, texto: t.texto,
                [`vetor_${dim}`]: firestore_1.FieldValue.vector(vetores[i + j]), em: firestore_1.FieldValue.serverTimestamp(),
            });
        });
        await b.commit();
    }
    return { trechos: trechos.length, custo_brl: custo, dim };
}
/** Trechos mais próximos da consulta (pré-filtro: órgão e modelo ativo). A conferência de acesso é de quem chama. */
async function buscarSentido(db, a) {
    const r = await (0, motor_1.executarEmbedding)(db, Object.assign(Object.assign({ orgId: a.orgId, uid: a.quem.uid, nome: a.quem.nome, finalidade: 'acervo_busca' }, a.escolha), { textos: [a.consulta], dimensao: (0, labTrechos_1.dimensaoPedida)(a.escolha.modelo) }));
    const v = (0, labTrechos_1.ajustarVetor)(r.vetores[0] || [], a.escolha.modelo);
    const snap = await db.collection(exports.COL_TRECHOS)
        .where('organization_id', '==', a.orgId).where('modelo_chave', '==', (0, labTrechos_1.chaveModelo)(a.escolha))
        .findNearest({ vectorField: `vetor_${v.length}`, queryVector: v, limit: a.limite || 60, distanceMeasure: 'COSINE', distanceResultField: 'distancia' })
        .get();
    const achados = snap.docs.map((x) => {
        const d = x.data();
        return { doc_id: d.doc_id, n: d.n, pag_ini: d.pag_ini, pag_fim: d.pag_fim, texto: d.texto, distancia: Number(d.distancia) };
    });
    // O índice sempre devolve os mais próximos, mesmo sem relação. Corta o sem relação (quase ortogonal)
    // e o que fica muito atrás do melhor. ponytail: corte fixo; ajustar por modelo se a qualidade pedir.
    const melhor = Math.min(...achados.map((a) => a.distancia), 1);
    const k = (0, labTrechos_1.escalaDistancia)(a.escolha);
    return { achados: achados.filter((x) => x.distancia < 0.95 * k && x.distancia <= melhor + 0.35 * k), custo_brl: r.custo_brl };
}
/**
 * Fim da troca de modelo: quando nenhum documento tem mais vetores só do
 * modelo antigo, o novo passa a valer e os trechos antigos vão para a limpeza.
 */
async function concluirTroca(db, orgId) {
    const cfg = await lerVetores(db, orgId);
    if (!cfg.alvo || !cfg.ativo)
        return false;
    const antiga = (0, labTrechos_1.chaveModelo)(cfg.ativo);
    const faltam = (await db.collection(acervoDados_1.COL_DOCS).where('organization_id', '==', orgId).where('vetores.chave', '==', antiga).count().get()).data().count;
    if (faltam)
        return false;
    await db.collection('labConfig').doc(orgId).set({ vetores: { ativo: cfg.alvo, alvo: null, limpar: firestore_1.FieldValue.arrayUnion(antiga), limpar_pendente: true } }, { merge: true });
    return true;
}
/** Trechos de modelos que saíram (troca concluída ou modelo removido): apaga aos poucos. */
async function limparTrechos(db, ate) {
    var _a, _b, _c;
    const cfgs = await db.collection('labConfig').where('vetores.limpar_pendente', '==', true).limit(20).get();
    for (const c of cfgs.docs) {
        const lista = ((_a = c.data().vetores) === null || _a === void 0 ? void 0 : _a.limpar) || [];
        const vigentes = [(_b = c.data().vetores) === null || _b === void 0 ? void 0 : _b.ativo, (_c = c.data().vetores) === null || _c === void 0 ? void 0 : _c.alvo].filter(Boolean).map((e) => (0, labTrechos_1.chaveModelo)(e));
        const resto = [];
        for (const chave of lista) {
            if (vigentes.includes(chave))
                continue;
            if (Date.now() >= ate) {
                resto.push(chave);
                continue;
            }
            const q = db.collection(exports.COL_TRECHOS).where('organization_id', '==', c.id).where('modelo_chave', '==', chave);
            await apagar(q, 4000);
            if (!(await q.limit(1).get()).empty)
                resto.push(chave);
        }
        await c.ref.set({ vetores: { limpar: resto, limpar_pendente: resto.length > 0 } }, { merge: true });
    }
}
//# sourceMappingURL=vetores.js.map