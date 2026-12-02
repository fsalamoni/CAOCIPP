// Importar a base do Fluxo Recursal (docs/FLUXO_RECURSAL.md, "Importar a base"):
// várias abas de uma planilha viram um caso por processo judicial. Esta parte é
// pura (sem tela nem servidor): juntar as linhas, sugerir as traduções e montar o
// caso que o servidor recebe (secretariaProcesso, importarLote).
import { normalizeHeader, parseDateCell, parseNumberCell } from './spreadsheet.js';

export const ARQUIVAR = '__arquivar__';
export const LOTE = 100;
const SIM = ['sim', 's', 'true', 'verdadeiro', 'yes', 'x', '1'];
const NAO = ['nao', 'n', 'false', 'falso', 'no', '0'];

/** Só os dígitos do número do processo: o mesmo processo em abas diferentes vira um caso só. */
// Número de 20 dígitos guardado como NÚMERO na planilha já perdeu os últimos dígitos
// (o Excel só guarda 15 com precisão): não serve de chave, para não juntar processos diferentes.
export const chaveProcesso = (v) => (typeof v === 'number' && !Number.isSafeInteger(v) ? '' : String(v ?? '').replace(/\D/g, '').slice(0, 40));
export const mascaraCnj = (d) => `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16, 20)}`;
export const norm =(s) => normalizeHeader(String(s ?? '').replace(/\s+/g, ' '));

const pad = (n) => String(n).padStart(2, '0');
/** Célula como texto legível (datas em dd/mm/aaaa). */
export function textoCelula(v) {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `${pad(v.getDate())}/${pad(v.getMonth() + 1)}/${v.getFullYear()}`;
    return String(v).replace(/\s+/g, ' ').trim();
}

/** Coluna que parece ser o número do processo (cabeçalho com "processo"; a que mais tem números longos). */
export function colunaDoProcesso(aba) {
    const cand = aba.columns.filter((c) => /processo|numero/.test(norm(c.name)) && !/fisic|tipo|solicit/.test(norm(c.name)));
    const nota = (c) => aba.rows.slice(0, 200).filter((r) => chaveProcesso(r[c.index]).length >= 10).length;
    const melhor = cand.map((c) => [c, nota(c)]).sort((a, b) => b[1] - a[1])[0];
    return melhor && melhor[1] > 0 ? melhor[0].index : null;
}

const temValor = (idx) => idx !== null && idx !== undefined && idx !== '';

/**
 * Data da linha (regra da data mais recente, docs/IMPORTACAO_DE_DADOS.md): a mais
 * recente entre as colunas de data da aba, que são as ligadas a campos de data
 * (camposData) e as que têm "data" no nome. '' quando a linha não traz data.
 */
export function dataDaLinha(aba, r, camposData = []) {
    const idx = new Set(camposData.map((c) => aba.mapa?.[c]).filter(temValor));
    for (const col of aba.columns) if (/\bdata\b|^dt\b/.test(norm(col.name))) idx.add(col.index);
    let max = '';
    for (const i of idx) { const d = parseDateCell(r[i]); if (d > max) max = d; }
    return max;
}

/**
 * Junta as abas: um caso por processo. Vale a DATA MAIS RECENTE: as linhas do
 * mesmo processo são lidas da data mais recente para a mais antiga (sem data por
 * último; no empate, na ordem das abas), e o primeiro valor não vazio de cada dado
 * vale. Situações, fases e responsáveis seguem essa mesma ordem, então a situação
 * de data mais recente decide a fase, mesmo que a aba dela venha depois. Toda linha
 * vira uma linha de histórico, em ordem cronológica (nada se perde).
 * abas: [{ sheetName, columns, rows, processo: idx, mapa: {campoId: idx}, situacao: idx|null, responsavel: idx|null }]
 * camposData: ids dos campos do tipo "data" (as colunas ligadas a eles datam a linha).
 */
export function consolidar(abas, camposData = []) {
    const linhas = new Map();
    let ordem = 0;
    for (const aba of abas) {
        if (!temValor(aba.processo)) continue;
        aba.rows.forEach((r, i) => {
            const chave = chaveProcesso(r[aba.processo]);
            if (chave.length < 5) return;
            if (!linhas.has(chave)) linhas.set(chave, []);
            linhas.get(chave).push({ aba, r, i, ordem: ordem++, data: dataDaLinha(aba, r, camposData) });
        });
    }
    const casos = [];
    for (const [chave, doCaso] of linhas) {
        // Mais recente primeiro; sem data por último; empate na ordem das abas.
        const recentes = [...doCaso].sort((a, b) => (a.data === b.data ? a.ordem - b.ordem : a.data < b.data ? 1 : -1));
        const primeira = doCaso[0];
        const c = { chave, numero: textoCelula(primeira.r[primeira.aba.processo]), data: recentes[0].data, brutos: {}, situacoes: [], fases: [], responsaveis: [], historico: [] };
        for (const { aba, r } of recentes) {
            for (const [campo, idx] of Object.entries(aba.mapa || {})) {
                if (!temValor(idx)) continue;
                if (c.brutos[campo] === undefined && textoCelula(r[idx])) c.brutos[campo] = r[idx];
            }
            if (temValor(aba.situacao) && textoCelula(r[aba.situacao])) c.situacoes.push({ aba: aba.sheetName, valor: textoCelula(r[aba.situacao]) });
            if (temValor(aba.fase) && textoCelula(r[aba.fase])) c.fases.push(textoCelula(r[aba.fase]));
            if (temValor(aba.responsavel) && textoCelula(r[aba.responsavel])) c.responsaveis.push(textoCelula(r[aba.responsavel]));
        }
        // Histórico em ordem cronológica: as linhas sem data, na ordem das abas, no fim.
        const cronologica = [...doCaso].sort((a, b) => (a.data === b.data ? a.ordem - b.ordem : !a.data ? 1 : !b.data ? -1 : a.data < b.data ? -1 : 1));
        for (const { aba, r, i, data } of cronologica) {
            const cel = aba.columns.map((col) => [col.name, textoCelula(r[col.index])]).filter(([, v]) => v);
            const quando = data ? `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}, ` : '';
            c.historico.push(`${quando}${aba.sheetName} (linha ${i + 2}): ${cel.map(([k, v]) => `${k}: ${v}`).join('; ')}`.slice(0, 2000));
        }
        casos.push(c);
    }
    return casos;
}

/** Tamanho máximo de uma opção de lista (igual ao servidor, shared/camposProcesso.ts). */
export const MAX_OPCAO = 80;
const compacto = (s) => norm(s).replace(/\s/g, '');
/**
 * Opção que já é o mesmo nome (só muda maiúscula, acento ou espaço), ou ''. Nada de
 * parecido: o nome da planilha é usado em outras ferramentas e não pode ser trocado.
 */
export function opcaoIgual(opcoes, cru) {
    const v = compacto(cru);
    return v ? (opcoes || []).find((o) => compacto(o) === v) || '' : '';
}
/** O valor como está na planilha, para entrar na lista (só junta quebras de linha e espaços). */
export const comoEsta = (cru) => { const s = textoCelula(cru); return s.length <= MAX_OPCAO ? s : ''; };

/** Valores distintos de um dado, com em quantos casos aparece cada um (uma vez por caso). */
export function distintos(casos, ler) {
    const m = new Map();
    for (const c of casos) {
        const doCaso = new Set();
        for (const v of ler(c)) {
            const k = norm(v);
            if (!k || doCaso.has(k)) continue;
            doCaso.add(k);
            const x = m.get(k) || { valor: v, n: 0 }; x.n += 1; m.set(k, x);
        }
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
}

/** Valores escolhidos que ainda não estão na lista do campo: entram nela antes de importar (ampliarListas). */
export function novasOpcoes(campos, traducoes) {
    const out = {};
    for (const c of campos) {
        if (!['lista', 'multipla'].includes(c.tipo)) continue;
        const novas = [...new Set(Object.values(traducoes?.[c.id] || {}).filter((v) => v && !(c.opcoes || []).includes(v)))];
        if (novas.length) out[c.id] = novas;
    }
    return out;
}
/** Os valores brutos de um campo, já partidos quando o campo aceita vários. */
export const brutosDoCampo = (campo) => (c) => {
    const v = c.brutos[campo.id];
    if (v === undefined) return [];
    return campo.tipo === 'multipla' ? textoCelula(v).split(/[;,|]/).map((x) => x.trim()).filter(Boolean) : [textoCelula(v)];
};

/** Valor no formato do campo, com a tradução escolhida para listas. undefined = não usar. */
export function valorTraduzido(campo, cru, traducao = {}) {
    const s = textoCelula(cru);
    if (!s) return undefined;
    switch (campo.tipo) {
        case 'data': return parseDateCell(cru) || undefined;
        case 'numero': { const n = parseNumberCell(cru); return n === null ? undefined : n; }
        case 'sim_nao': {
            if (norm(s) in traducao) return traducao[norm(s)] || undefined;
            return SIM.includes(norm(s)) ? 'sim' : NAO.includes(norm(s)) ? 'nao' : undefined;
        }
        // Tradução escolhida ('' = não usar) vale antes da sugestão.
        case 'lista': return norm(s) in traducao ? traducao[norm(s)] || undefined : opcaoIgual(campo.opcoes, s) || undefined;
        case 'multipla': {
            const l = s.split(/[;,|]/).map((x) => (norm(x) in traducao ? traducao[norm(x)] : opcaoIgual(campo.opcoes, x))).filter(Boolean);
            return l.length ? [...new Set(l)] : undefined;
        }
        default: return s;
    }
}

/** Situação que já é o nome de uma fase do rito vira essa fase; "Arquivar…" vira arquivar (planilha já padronizada). */
export function sugerirFase(fases, cru) {
    const n = norm(cru);
    if (!n) return '';
    if (n.startsWith('arquivar')) return ARQUIVAR;
    return (fases || []).find((f) => norm(f.nome) === n)?.id || '';
}

/** Membro do órgão pelo nome escrito na planilha ("DR. GUSTAVO", "LOUISE"): primeiro nome ou nome inteiro. */
export function sugerirMembro(membros, cru) {
    const v = norm(cru).replace(/^(dra?|sra?)\.?\s+/, '').trim();
    if (v.length < 3) return '';
    const m = membros.find((x) => norm(x.nome) === v)
        || membros.find((x) => norm(x.nome).split(' ')[0] === v.split(' ')[0] && (v.split(' ').length === 1 || norm(x.nome).includes(v)));
    return m?.uid || '';
}

/**
 * Caso pronto para o servidor. regras: { fases: [fases do rito], situacao: {norm(valor): faseId|ARQUIVAR}, semSituacao: faseId|ARQUIVAR,
 * traducoes: {campoId: {norm(valor): opção}}, responsaveis: {norm(nome): uid} }.
 */
export function montarCaso(c, campos, regras) {
    const valores = {};
    for (const campo of campos) {
        if (c.brutos[campo.id] === undefined) continue;
        const v = valorTraduzido(campo, c.brutos[campo.id], regras.traducoes?.[campo.id]);
        // O número do processo (20 dígitos) entra na máscara do CNJ, igual em todas as abas.
        if (v !== undefined) valores[campo.id] = campo.tipo === 'texto' && c.chave.length === 20 && chaveProcesso(v) === c.chave ? mascaraCnj(c.chave) : v;
    }
    // A coluna "Fase no fluxo" (nome de fase ou "Arquivar…") decide primeiro; depois, a primeira
    // situação (na ordem das abas) que tem regra; sem nenhuma, vale a regra de "sem situação".
    const decidida = (c.fases || []).map((f) => sugerirFase(regras.fases, f)).find(Boolean)
        || c.situacoes.map((s) => regras.situacao?.[norm(s.valor)]).find(Boolean) || regras.semSituacao || '';
    const resp = c.responsaveis.map((n) => regras.responsaveis?.[norm(n)]).find(Boolean) || null;
    return {
        chave: c.chave,
        campos: valores,
        fase_id: decidida === ARQUIVAR ? '' : decidida,
        arquivado: decidida === ARQUIVAR,
        responsavel_uid: resp,
        historico: c.historico,
    };
}
