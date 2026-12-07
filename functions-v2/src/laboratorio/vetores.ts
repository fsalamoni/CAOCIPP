import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { createHash } from 'crypto';
import { TextoEstruturado } from '../shared/labAcervo';
import { Escolha } from '../shared/labAnalise';
import {
    ConfigVetores, LOTE_EMBEDDING, VETOR_LOCAL, ajustarVetor, chaveModelo, configVetoresLimpa, dimensaoPedida, escalaDistancia, textoParaVetor, trechosDe,
} from '../shared/labTrechos';
import { executarEmbedding } from './motor';
import { COL_DOCS } from './acervoDados';

/**
 * Busca por sentido (docs/LABORATORIO.md, etapa 5). Cada documento vira
 * trechos em `labTrechos` com o vetor do modelo do órgão (`vetor_{dimensão}`,
 * índice vetorial com pré-filtro por órgão e modelo). Trechos nunca vão ao
 * navegador: a busca roda aqui e confere o acesso de cada documento depois.
 */

export const COL_TRECHOS = 'labTrechos';
const LOTE_GRAVACAO = 100;

/**
 * Busca por sentido ligada desde o início (pedido de 07/12/2026): todo órgão com o Laboratório ligado e sem modelo
 * de busca recebe a IA local do SIGO, uma vez só (`vetores_padrao_local` marca a vez). Depois disso, o que o órgão
 * escolher, inclusive nenhum modelo, fica. Os documentos com texto entram na fila só para os vetores.
 */
export async function ligarBuscaLocalPadrao(db: admin.firestore.Firestore, ate: number): Promise<number> {
    const { urlDoServico } = require('../shared/servicosDocumento') as typeof import('../shared/servicosDocumento');
    if (!(await urlDoServico('ia_local'))) return 0;
    const { enfileirar } = require('./analise') as typeof import('./analise');
    const orgs = await db.collection('organizations').where('laboratorio.ativo', '==', true).select().limit(2000).get();
    let ligados = 0;
    for (const o of orgs.docs) {
        if (Date.now() > ate) break;
        const ref = db.collection('labConfig').doc(o.id);
        const c = (await ref.get()).data() || {};
        if (c.vetores_padrao_local) continue;
        const v = configVetoresLimpa(c.vetores);
        if (v.ativo || v.alvo) {
            await ref.set({ vetores_padrao_local: { em: FieldValue.serverTimestamp(), aplicado: false } }, { merge: true });
            continue;
        }
        await ref.set({ vetores: { ativo: VETOR_LOCAL }, vetores_padrao_local: { em: FieldValue.serverTimestamp(), aplicado: true } }, { merge: true });
        const docs = (await db.collection(COL_DOCS).where('organization_id', '==', o.id).where('excluido', '==', false).select('sem_ia', 'sem_texto', 'ia.situacao').get()).docs
            .filter((x) => !x.data().sem_ia && !x.data().sem_texto && !['na_fila', 'processando'].includes(x.data().ia?.situacao)).map((x) => x.id);
        await enfileirar(db, docs, { uid: '', nome: 'SIGO (busca por sentido padrão)' }, { soVetores: true });
        console.log(`laboratorio: busca por sentido local ligada no órgão ${o.id}; ${docs.length} documento(s) na fila`);
        ligados++;
    }
    return ligados;
}

export async function lerVetores(db: admin.firestore.Firestore, orgId: string): Promise<ConfigVetores> {
    return configVetoresLimpa((await db.collection('labConfig').doc(orgId).get()).data()?.vetores);
}

const idTrecho = (docId: string, chave: string, n: number) => `${docId}_${createHash('sha1').update(chave).digest('hex').slice(0, 8)}_${n}`;

async function apagar(q: admin.firestore.Query, limite = Infinity): Promise<number> {
    let total = 0;
    while (total < limite) {
        const s = await q.select().limit(400).get();
        if (s.empty) break;
        const b = q.firestore.batch();
        s.docs.forEach((x) => b.delete(x.ref));
        await b.commit();
        total += s.size;
    }
    return total;
}

/** Tira os trechos de um documento (todos os modelos, ou só um). */
export async function apagarTrechosDoDoc(db: admin.firestore.Firestore, docId: string, chave?: string): Promise<void> {
    let q: admin.firestore.Query = db.collection(COL_TRECHOS).where('doc_id', '==', docId);
    if (chave) q = q.where('modelo_chave', '==', chave);
    await apagar(q);
}

/** Vetoriza um documento com o modelo dado; troca os trechos daquele modelo. Devolve quantos e o custo. */
export async function vetorizarDoc(db: admin.firestore.Firestore, a: {
    id: string; orgId: string; titulo: string; texto: TextoEstruturado; escolha: Escolha; quem: { uid: string; nome: string }; sensivel?: boolean; contexto?: string;
}): Promise<{ trechos: number; custo_brl: number; dim: number }> {
    const chave = chaveModelo(a.escolha);
    const trechos = trechosDe(a.texto);
    let custo = 0;
    let dim = 0;
    const vetores: number[][] = [];
    for (let i = 0; i < trechos.length; i += LOTE_EMBEDDING) {
        const lote = trechos.slice(i, i + LOTE_EMBEDDING);
        const r = await executarEmbedding(db, {
            orgId: a.orgId, uid: a.quem.uid, nome: a.quem.nome, finalidade: 'acervo_vetores', ...a.escolha, sensivel: a.sensivel === true,
            textos: lote.map((t) => textoParaVetor(a.titulo, a.contexto || '', t.texto)), dimensao: dimensaoPedida(a.escolha.modelo),
        });
        custo += r.custo_brl;
        for (const v of r.vetores) vetores.push(ajustarVetor(v, a.escolha.modelo));
    }
    dim = vetores[0]?.length || 0;
    await apagarTrechosDoDoc(db, a.id, chave);
    for (let i = 0; i < trechos.length; i += LOTE_GRAVACAO) {
        const b = db.batch();
        trechos.slice(i, i + LOTE_GRAVACAO).forEach((t, j) => {
            b.set(db.collection(COL_TRECHOS).doc(idTrecho(a.id, chave, t.n)), {
                organization_id: a.orgId, doc_id: a.id, modelo_chave: chave, n: t.n, pag_ini: t.pag_ini, pag_fim: t.pag_fim, texto: t.texto,
                [`vetor_${dim}`]: FieldValue.vector(vetores[i + j]), em: FieldValue.serverTimestamp(),
            });
        });
        await b.commit();
    }
    return { trechos: trechos.length, custo_brl: custo, dim };
}

export interface Achado { doc_id: string; n: number; pag_ini: number; pag_fim: number; texto: string; distancia: number }

/** Trechos mais próximos da consulta (pré-filtro: órgão e modelo ativo). A conferência de acesso é de quem chama. */
export async function buscarSentido(db: admin.firestore.Firestore, a: { orgId: string; escolha: Escolha; consulta: string; quem: { uid: string; nome: string }; limite?: number }): Promise<{ achados: Achado[]; custo_brl: number }> {
    const r = await executarEmbedding(db, {
        orgId: a.orgId, uid: a.quem.uid, nome: a.quem.nome, finalidade: 'acervo_busca', ...a.escolha, textos: [a.consulta], dimensao: dimensaoPedida(a.escolha.modelo),
    });
    const v = ajustarVetor(r.vetores[0] || [], a.escolha.modelo);
    const snap = await db.collection(COL_TRECHOS)
        .where('organization_id', '==', a.orgId).where('modelo_chave', '==', chaveModelo(a.escolha))
        .findNearest({ vectorField: `vetor_${v.length}`, queryVector: v, limit: a.limite || 60, distanceMeasure: 'COSINE', distanceResultField: 'distancia' })
        .get();
    const achados = snap.docs.map((x) => {
        const d = x.data();
        return { doc_id: d.doc_id, n: d.n, pag_ini: d.pag_ini, pag_fim: d.pag_fim, texto: d.texto, distancia: Number(d.distancia) };
    });
    // O índice sempre devolve os mais próximos, mesmo sem relação. Corta o sem relação (quase ortogonal)
    // e o que fica muito atrás do melhor. ponytail: corte fixo; ajustar por modelo se a qualidade pedir.
    const melhor = Math.min(...achados.map((a) => a.distancia), 1);
    const k = escalaDistancia(a.escolha);
    return { achados: achados.filter((x) => x.distancia < 0.95 * k && x.distancia <= melhor + 0.35 * k), custo_brl: r.custo_brl };
}

/**
 * Fim da troca de modelo: quando nenhum documento tem mais vetores só do
 * modelo antigo, o novo passa a valer e os trechos antigos vão para a limpeza.
 */
export async function concluirTroca(db: admin.firestore.Firestore, orgId: string): Promise<boolean> {
    const cfg = await lerVetores(db, orgId);
    if (!cfg.alvo || !cfg.ativo) return false;
    const antiga = chaveModelo(cfg.ativo);
    const faltam = (await db.collection(COL_DOCS).where('organization_id', '==', orgId).where('vetores.chave', '==', antiga).count().get()).data().count;
    if (faltam) return false;
    await db.collection('labConfig').doc(orgId).set({ vetores: { ativo: cfg.alvo, alvo: null, limpar: FieldValue.arrayUnion(antiga), limpar_pendente: true } }, { merge: true });
    return true;
}

/** Trechos de modelos que saíram (troca concluída ou modelo removido): apaga aos poucos. */
export async function limparTrechos(db: admin.firestore.Firestore, ate: number): Promise<void> {
    const cfgs = await db.collection('labConfig').where('vetores.limpar_pendente', '==', true).limit(20).get();
    for (const c of cfgs.docs) {
        const lista: string[] = c.data().vetores?.limpar || [];
        const vigentes = [c.data().vetores?.ativo, c.data().vetores?.alvo].filter(Boolean).map((e: Escolha) => chaveModelo(e));
        const resto: string[] = [];
        for (const chave of lista) {
            if (vigentes.includes(chave)) continue;
            if (Date.now() >= ate) { resto.push(chave); continue; }
            const q = db.collection(COL_TRECHOS).where('organization_id', '==', c.id).where('modelo_chave', '==', chave);
            await apagar(q, 4000);
            if (!(await q.limit(1).get()).empty) resto.push(chave);
        }
        await c.ref.set({ vetores: { limpar: resto, limpar_pendente: resto.length > 0 } }, { merge: true });
    }
}
