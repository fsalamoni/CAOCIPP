import { TextoEstruturado } from './labAcervo';
import { Escolha } from './labAnalise';

/**
 * Busca por sentido do acervo (docs/LABORATORIO.md, etapa 5): regras puras.
 * Trechos com sobreposição, vetores do modelo de embedding do órgão e fusão
 * das listas por Reciprocal Rank Fusion (k = 60).
 */

export class InvalidoVetores extends Error {}

export interface Trecho { n: number; pag_ini: number; pag_fim: number; texto: string }

/** Dimensões com índice vetorial em firestore.indexes.json (campo `vetor_{dim}`). */
export const DIMENSOES = [384, 768, 1024, 1536] as const;
/** Modelos que aceitam vetor cortado (Matryoshka): o corte vale e não estraga a busca. */
const CORTAVEL = /text-embedding-3|gemini-embedding|qwen3-embedding|nomic-embed-text-v1\.5|jina-embeddings-v3|voyage-3/i;

export const PALAVRAS_TRECHO = 700;
export const SOBREPOSICAO = 100;
export const MAX_TRECHOS_DOC = 2000;
export const LOTE_EMBEDDING = 64;
/** ponytail: tokens estimados por caractere de português (~4 caracteres por token). */
export const tokensDe = (caracteres: number) => Math.ceil(caracteres / 4);

/** Divide o texto em trechos de ~700 palavras com 100 de sobreposição, cortando em fim de parágrafo quando dá. */
export function trechosDe(t: TextoEstruturado, alvo = PALAVRAS_TRECHO, sobra = SOBREPOSICAO): Trecho[] {
    const palavras: Array<{ w: string; pag: number; fim: boolean }> = [];
    for (const p of t.paginas) {
        for (const b of p.blocos) {
            const ws = String(b.texto || '').split(/\s+/).filter(Boolean);
            ws.forEach((w, i) => palavras.push({ w, pag: p.n, fim: i === ws.length - 1 }));
        }
    }
    const saida: Trecho[] = [];
    let i = 0;
    while (i < palavras.length && saida.length < MAX_TRECHOS_DOC) {
        let fim = Math.min(i + alvo, palavras.length);
        if (fim < palavras.length) {
            for (let k = fim - 1; k >= i + Math.floor(alvo * 0.6); k--) if (palavras[k].fim) { fim = k + 1; break; }
        }
        const pedaco = palavras.slice(i, fim);
        saida.push({
            n: saida.length, pag_ini: pedaco[0].pag, pag_fim: pedaco[pedaco.length - 1].pag,
            texto: pedaco.map((x) => x.w + (x.fim ? '\n' : ' ')).join('').trim(),
        });
        if (fim >= palavras.length) break;
        i = Math.max(fim - sobra, i + 1);
    }
    return saida;
}

/** Chave do modelo de embedding gravada em cada trecho: só se compara vetor do mesmo modelo. */
export const chaveModelo = (e: Escolha) => `${e.provedor}::${e.modelo}`;

/** Vetor no tamanho de um índice: igual, ou cortado e renormalizado se o modelo permite. */
export function ajustarVetor(v: number[], modelo: string): number[] {
    if (!v.length || v.some((x) => typeof x !== 'number' || !Number.isFinite(x))) throw new InvalidoVetores('O provedor devolveu um vetor inválido.');
    if ((DIMENSOES as readonly number[]).includes(v.length)) return v;
    const menor = [...DIMENSOES].reverse().find((d) => d < v.length);
    if (!menor || !CORTAVEL.test(modelo)) {
        throw new InvalidoVetores(`O modelo devolve vetores de ${v.length} posições; a busca aceita ${DIMENSOES.join(', ')}. Escolha outro modelo de busca por sentido.`);
    }
    const c = v.slice(0, menor);
    const norma = Math.sqrt(c.reduce((s, x) => s + x * x, 0)) || 1;
    return c.map((x) => x / norma);
}

/** Pede a dimensão no provedor quando o modelo aceita (OpenAI text-embedding-3). */
export const dimensaoPedida = (modelo: string): number | undefined => (/text-embedding-3/i.test(modelo) ? 1536 : undefined);

export interface ConfigVetores {
    /** Modelo dos vetores que a busca usa. */
    ativo: Escolha | null;
    /** Modelo novo durante a troca: os documentos são revetorizados com ele e a busca segue no ativo até acabar. */
    alvo: Escolha | null;
    peso_palavras: number;
    peso_sentido: number;
}
export const CONFIG_VETORES_PADRAO: ConfigVetores = { ativo: null, alvo: null, peso_palavras: 1, peso_sentido: 1 };

const escolhaOk = (v: any): Escolha | null => {
    const provedor = String(v?.provedor || '').trim();
    const modelo = String(v?.modelo || '').trim();
    return provedor && modelo && /^[a-z0-9_-]{1,40}$/.test(provedor) && modelo.length <= 200 ? { provedor, modelo } : null;
};
const peso = (v: unknown, padrao: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 10 ? n : padrao;
};
export function configVetoresLimpa(v: any): ConfigVetores {
    return { ativo: escolhaOk(v?.ativo), alvo: escolhaOk(v?.alvo), peso_palavras: peso(v?.peso_palavras, 1), peso_sentido: peso(v?.peso_sentido, 1) };
}

/** Modelo com que se vetoriza agora: o da troca, se houver; senão o ativo. */
export const modeloParaVetorizar = (c: ConfigVetores): Escolha | null => c.alvo || c.ativo;

/**
 * Nova escolha do modelo de busca. Sem ativo, o novo vale na hora. Com ativo
 * diferente, vira alvo (troca): a busca continua no antigo até a revetorização terminar.
 */
export function trocarModelo(atual: ConfigVetores, novo: Escolha | null): { config: ConfigVetores; troca: boolean } {
    if (!novo) return { config: { ...atual, ativo: null, alvo: null }, troca: false };
    if (!atual.ativo) return { config: { ...atual, ativo: novo, alvo: null }, troca: false };
    if (chaveModelo(atual.ativo) === chaveModelo(novo)) return { config: { ...atual, alvo: null }, troca: false };
    return { config: { ...atual, alvo: novo }, troca: true };
}

/** Reciprocal Rank Fusion: soma de peso / (k + posição) de cada lista em que o documento aparece. */
export function fundir(listas: Array<{ ids: string[]; peso: number }>, k = 60): Array<{ id: string; pontos: number }> {
    const pontos = new Map<string, number>();
    for (const l of listas) {
        if (!l.peso) continue;
        l.ids.forEach((id, i) => pontos.set(id, (pontos.get(id) || 0) + l.peso / (k + i + 1)));
    }
    return [...pontos.entries()].map(([id, p]) => ({ id, pontos: p })).sort((a, b) => b.pontos - a.pontos);
}

/** Custo estimado (R$) de vetorizar um texto: só entrada. */
export function estimarVetoresBrl(caracteres: number, precoEntradaUsdM: number, dolar: number): number {
    return (tokensDe(caracteres) * (precoEntradaUsdM || 0) / 1e6) * dolar;
}
