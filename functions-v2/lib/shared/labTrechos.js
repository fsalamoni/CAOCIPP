"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.modeloParaVetorizar = exports.CONFIG_VETORES_PADRAO = exports.dimensaoPedida = exports.chaveModelo = exports.tokensDe = exports.LOTE_EMBEDDING = exports.MAX_TRECHOS_DOC = exports.SOBREPOSICAO = exports.PALAVRAS_TRECHO = exports.DIMENSOES = exports.InvalidoVetores = void 0;
exports.trechosDe = trechosDe;
exports.ajustarVetor = ajustarVetor;
exports.configVetoresLimpa = configVetoresLimpa;
exports.trocarModelo = trocarModelo;
exports.fundir = fundir;
exports.estimarVetoresBrl = estimarVetoresBrl;
/**
 * Busca por sentido do acervo (docs/LABORATORIO.md, etapa 5): regras puras.
 * Trechos com sobreposição, vetores do modelo de embedding do órgão e fusão
 * das listas por Reciprocal Rank Fusion (k = 60).
 */
class InvalidoVetores extends Error {
}
exports.InvalidoVetores = InvalidoVetores;
/** Dimensões com índice vetorial em firestore.indexes.json (campo `vetor_{dim}`). */
exports.DIMENSOES = [384, 768, 1024, 1536];
/** Modelos que aceitam vetor cortado (Matryoshka): o corte vale e não estraga a busca. */
const CORTAVEL = /text-embedding-3|gemini-embedding|qwen3-embedding|nomic-embed-text-v1\.5|jina-embeddings-v3|voyage-3/i;
exports.PALAVRAS_TRECHO = 700;
exports.SOBREPOSICAO = 100;
exports.MAX_TRECHOS_DOC = 2000;
exports.LOTE_EMBEDDING = 64;
/** ponytail: tokens estimados por caractere de português (~4 caracteres por token). */
const tokensDe = (caracteres) => Math.ceil(caracteres / 4);
exports.tokensDe = tokensDe;
/** Divide o texto em trechos de ~700 palavras com 100 de sobreposição, cortando em fim de parágrafo quando dá. */
function trechosDe(t, alvo = exports.PALAVRAS_TRECHO, sobra = exports.SOBREPOSICAO) {
    const palavras = [];
    for (const p of t.paginas) {
        for (const b of p.blocos) {
            const ws = String(b.texto || '').split(/\s+/).filter(Boolean);
            ws.forEach((w, i) => palavras.push({ w, pag: p.n, fim: i === ws.length - 1 }));
        }
    }
    const saida = [];
    let i = 0;
    while (i < palavras.length && saida.length < exports.MAX_TRECHOS_DOC) {
        let fim = Math.min(i + alvo, palavras.length);
        if (fim < palavras.length) {
            for (let k = fim - 1; k >= i + Math.floor(alvo * 0.6); k--)
                if (palavras[k].fim) {
                    fim = k + 1;
                    break;
                }
        }
        const pedaco = palavras.slice(i, fim);
        saida.push({
            n: saida.length, pag_ini: pedaco[0].pag, pag_fim: pedaco[pedaco.length - 1].pag,
            texto: pedaco.map((x) => x.w + (x.fim ? '\n' : ' ')).join('').trim(),
        });
        if (fim >= palavras.length)
            break;
        i = Math.max(fim - sobra, i + 1);
    }
    return saida;
}
/** Chave do modelo de embedding gravada em cada trecho: só se compara vetor do mesmo modelo. */
const chaveModelo = (e) => `${e.provedor}::${e.modelo}`;
exports.chaveModelo = chaveModelo;
/** Vetor no tamanho de um índice: igual, ou cortado e renormalizado se o modelo permite. */
function ajustarVetor(v, modelo) {
    if (!v.length || v.some((x) => typeof x !== 'number' || !Number.isFinite(x)))
        throw new InvalidoVetores('O provedor devolveu um vetor inválido.');
    if (exports.DIMENSOES.includes(v.length))
        return v;
    const menor = [...exports.DIMENSOES].reverse().find((d) => d < v.length);
    if (!menor || !CORTAVEL.test(modelo)) {
        throw new InvalidoVetores(`O modelo devolve vetores de ${v.length} posições; a busca aceita ${exports.DIMENSOES.join(', ')}. Escolha outro modelo de busca por sentido.`);
    }
    const c = v.slice(0, menor);
    const norma = Math.sqrt(c.reduce((s, x) => s + x * x, 0)) || 1;
    return c.map((x) => x / norma);
}
/** Pede a dimensão no provedor quando o modelo aceita (OpenAI text-embedding-3). */
const dimensaoPedida = (modelo) => (/text-embedding-3/i.test(modelo) ? 1536 : undefined);
exports.dimensaoPedida = dimensaoPedida;
exports.CONFIG_VETORES_PADRAO = { ativo: null, alvo: null, peso_palavras: 1, peso_sentido: 1 };
const escolhaOk = (v) => {
    const provedor = String((v === null || v === void 0 ? void 0 : v.provedor) || '').trim();
    const modelo = String((v === null || v === void 0 ? void 0 : v.modelo) || '').trim();
    return provedor && modelo && /^[a-z0-9_-]{1,40}$/.test(provedor) && modelo.length <= 200 ? { provedor, modelo } : null;
};
const peso = (v, padrao) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 10 ? n : padrao;
};
function configVetoresLimpa(v) {
    return { ativo: escolhaOk(v === null || v === void 0 ? void 0 : v.ativo), alvo: escolhaOk(v === null || v === void 0 ? void 0 : v.alvo), peso_palavras: peso(v === null || v === void 0 ? void 0 : v.peso_palavras, 1), peso_sentido: peso(v === null || v === void 0 ? void 0 : v.peso_sentido, 1) };
}
/** Modelo com que se vetoriza agora: o da troca, se houver; senão o ativo. */
const modeloParaVetorizar = (c) => c.alvo || c.ativo;
exports.modeloParaVetorizar = modeloParaVetorizar;
/**
 * Nova escolha do modelo de busca. Sem ativo, o novo vale na hora. Com ativo
 * diferente, vira alvo (troca): a busca continua no antigo até a revetorização terminar.
 */
function trocarModelo(atual, novo) {
    if (!novo)
        return { config: Object.assign(Object.assign({}, atual), { ativo: null, alvo: null }), troca: false };
    if (!atual.ativo)
        return { config: Object.assign(Object.assign({}, atual), { ativo: novo, alvo: null }), troca: false };
    if ((0, exports.chaveModelo)(atual.ativo) === (0, exports.chaveModelo)(novo))
        return { config: Object.assign(Object.assign({}, atual), { alvo: null }), troca: false };
    return { config: Object.assign(Object.assign({}, atual), { alvo: novo }), troca: true };
}
/** Reciprocal Rank Fusion: soma de peso / (k + posição) de cada lista em que o documento aparece. */
function fundir(listas, k = 60) {
    const pontos = new Map();
    for (const l of listas) {
        if (!l.peso)
            continue;
        l.ids.forEach((id, i) => pontos.set(id, (pontos.get(id) || 0) + l.peso / (k + i + 1)));
    }
    return [...pontos.entries()].map(([id, p]) => ({ id, pontos: p })).sort((a, b) => b.pontos - a.pontos);
}
/** Custo estimado (R$) de vetorizar um texto: só entrada. */
function estimarVetoresBrl(caracteres, precoEntradaUsdM, dolar) {
    return ((0, exports.tokensDe)(caracteres) * (precoEntradaUsdM || 0) / 1e6) * dolar;
}
//# sourceMappingURL=labTrechos.js.map