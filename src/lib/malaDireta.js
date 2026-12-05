// Mala direta do Processo Eletrônico (docs/PROCESSO_ELETRONICO.md, "Mala direta"): a parte pura da tela.
// O servidor (`secretariaMalaDireta`) confere as linhas de novo.
import { chaveCampo } from './camposProcesso.js';

/** Igual a MAX_LINHAS_MALA em functions-v2/src/shared/malaDireta.ts. */
export const MAX_LINHAS = 100;

/** Colunas da planilha que dizem de qual processo é a linha. */
const COLUNAS_NUMERO = ['numero', 'processo', 'numero_do_processo', 'numero_processo', 'n_do_processo'];

const celula = (v) => {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
    if (typeof v === 'number') return String(v).replace('.', ',');
    return String(v).trim();
};

/**
 * Planilha lida (`parseSpreadsheetFile`) → uma linha por documento: { chave_da_coluna: texto }. A primeira linha
 * da planilha dá os nomes; linha toda vazia fica de fora; coluna repetida vale a primeira.
 */
export function linhasDaPlanilha({ columns = [], rows = [] }) {
    const chaves = columns.map((c) => chaveCampo(c.name));
    return rows.map((r) => {
        const l = {};
        chaves.forEach((k, i) => { const t = celula(r[columns[i].index ?? i]); if (k && t && !(k in l)) l[k] = t; });
        return l;
    }).filter((l) => Object.keys(l).length);
}

/** Número do processo que a linha indica, ou ''. */
export const numeroDaLinha = (l) => { const k = COLUNAS_NUMERO.find((c) => l[c]); return k ? String(l[k]).trim() : ''; };

/** Valores finais da linha: os do processo, e por cima o que a planilha traz. */
export const valoresDaLinha = (doProcesso, linha) => ({ ...(doProcesso || {}), ...(linha || {}) });

/** Resumo para a tela: quantas linhas, quantas com processo, quantas completas. */
export function resumo(linhas) {
    return {
        total: linhas.length,
        com_processo: linhas.filter((l) => l.processo?.id).length,
        com_posse: linhas.filter((l) => l.processo?.id && l.processo.posse).length,
        completas: linhas.filter((l) => !(l.faltam || []).length).length,
    };
}
