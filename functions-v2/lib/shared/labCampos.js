"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.textoDosCampos = exports.VERSAO_CAMPOS = void 0;
exports.cnjValido = cnjValido;
exports.cnpjValido = cnpjValido;
exports.cpfValido = cpfValido;
exports.datasDe = datasDe;
exports.extrairCampos = extrairCampos;
exports.tipoDaTaxonomia = tipoDaTaxonomia;
exports.limparParaAnalise = limparParaAnalise;
exports.completarEmenta = completarEmenta;
/*
 * Campos por regra (docs/LABORATORIO.md, 6.74): o que tem padrão fixo sai do texto sem IA, antes da análise.
 * Tipo e número do documento, data, números de processo (CNJ, dígito conferido), CNPJ (dígitos conferidos), valores
 * em reais e normas citadas. CPF é dado pessoal: conta quantos há, não guarda. Também tira do texto que vai ao
 * analista o que não é conteúdo (assinatura digital, código de verificação, linha repetida), para gastar menos tokens.
 * Módulo puro: sem Firestore, sem rede.
 */
const labAcervo_1 = require("./labAcervo");
exports.VERSAO_CAMPOS = 1;
const unicos = (v, max) => [...new Set(v.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, max);
/** Número único do CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO): confere o dígito (módulo 97, Resolução CNJ 65/2008). */
function cnjValido(s) {
    const m = /^(\d{7})-?(\d{2})\.?(\d{4})\.?(\d)\.?(\d{2})\.?(\d{4})$/.exec(s.trim());
    if (!m)
        return false;
    const [, n, dd, a, j, tr, o] = m;
    const r1 = Number(n) % 97;
    const r2 = Number(`${r1}${a}${j}${tr}`) % 97;
    return 98 - (Number(`${r2}${o}00`) % 97) === Number(dd);
}
const digito = (nums, pesos) => { const r = nums.reduce((s, n, i) => s + n * pesos[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
function cnpjValido(s) {
    const d = s.replace(/\D/g, '').split('').map(Number);
    if (d.length !== 14 || d.every((x) => x === d[0]))
        return false;
    const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    return digito(d.slice(0, 12), p1) === d[12] && digito(d.slice(0, 13), [6, ...p1]) === d[13];
}
function cpfValido(s) {
    const d = s.replace(/\D/g, '').split('').map(Number);
    if (d.length !== 11 || d.every((x) => x === d[0]))
        return false;
    const dv = (n) => { const r = (d.slice(0, n).reduce((t, x, i) => t + x * (n + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === d[9] && dv(10) === d[10];
}
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const iso = (a, m, d) => {
    const dt = new Date(Date.UTC(a, m - 1, d));
    return a >= 1900 && a <= 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : '';
};
/** Datas do trecho, na ordem em que aparecem: "12 de março de 2024", "1º de maio de 2023", "12/03/2024". */
function datasDe(s) {
    const out = [];
    const n = (0, labAcervo_1.normalizar)(s);
    for (const m of n.matchAll(/\b(\d{1,2})[ºo°]?\s+de\s+([a-z]+)\s+de\s+(\d{4})\b/g)) {
        const mes = MESES.indexOf(m[2]) + 1;
        const data = mes ? iso(Number(m[3]), mes, Number(m[1])) : '';
        if (data)
            out.push({ data, extenso: true, i: m.index });
    }
    for (const m of n.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) {
        const data = iso(Number(m[3]), Number(m[2]), Number(m[1]));
        if (data)
            out.push({ data, extenso: false, i: m.index });
    }
    return out.sort((a, b) => a.i - b.i);
}
/** Data do documento: a do fecho ("Cidade, 12 de março de 2024") no começo ou no fim; senão a primeira do começo. */
function dataDoDocumento(texto) {
    var _a, _b, _c;
    const ini = datasDe(texto.slice(0, 2500));
    const fim = texto.length > 2500 ? datasDe(texto.slice(-1500)) : [];
    return ((_a = ini.find((d) => d.extenso)) === null || _a === void 0 ? void 0 : _a.data) || ((_b = fim.filter((d) => d.extenso).pop()) === null || _b === void 0 ? void 0 : _b.data) || ((_c = ini[0]) === null || _c === void 0 ? void 0 : _c.data) || '';
}
// O tipo mais específico vem antes ("nota técnica" antes de "nota"; "termo de ajustamento" antes de "termo").
const TIPOS = [
    'Promoção de Arquivamento', 'Termo de Ajustamento de Conduta', 'Termo de Cooperação', 'Termo de Fomento', 'Termo de Colaboração', 'Termo de Referência',
    'Acordo de Cooperação', 'Instrução Normativa', 'Ordem de Serviço', 'Nota Técnica', 'Nota Informativa', 'Ofício Circular', 'Ofício', 'Memorando', 'Parecer',
    'Portaria', 'Resolução', 'Recomendação', 'Provimento', 'Despacho', 'Informação', 'Edital', 'Contrato', 'Convênio', 'Decisão', 'Sentença', 'Acórdão', 'Ata', 'Certidão',
    'Relatório', 'Requerimento', 'Notificação', 'Enunciado', 'Súmula',
];
const NUM = String.raw `(?:n[ºo°.]{0,2}\s*)?(\d[\d.]*(?:\s?[/-]\s?\d{2,4})?(?:[-/][A-Z][A-Z0-9/-]{1,20})?)`;
/** Tipo e número do cabeçalho: só o começo do documento, linha que começa pelo nome do tipo. */
function tipoENumero(texto, titulo) {
    const linhas = [...texto.slice(0, 1200).split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 15), titulo];
    for (const l of linhas) {
        const n = (0, labAcervo_1.normalizar)(l);
        for (const t of TIPOS) {
            const nt = (0, labAcervo_1.normalizar)(t);
            if (!n.startsWith(nt) || /[a-z]/.test(n[nt.length] || ''))
                continue;
            const resto = l.slice(t.length, t.length + 80);
            const m = new RegExp(`^[\\s:–-]*(?:[A-Za-zÀ-ú./-]{1,20}\\s+){0,3}?${NUM}`, 'i').exec(resto);
            const numero = m && /\d/.test(m[1]) && (/n[ºo°.]/i.test(resto.slice(0, m[0].length)) || /[/-]\d{2,4}/.test(m[1])) ? m[1].replace(/\s/g, '') : '';
            // Sem número, só vale como tipo se a linha é curta (cabeçalho), não frase que começa por "Informação…".
            if (numero || l.length <= 60)
                return { tipo_documento: t, numero };
        }
    }
    // Cabeçalho que a leitura do PDF juntou numa linha só: vale o tipo seguido de "nº" no começo do texto.
    const ini = texto.slice(0, 800);
    for (const t of TIPOS) {
        const m = new RegExp(`(?:^|[^\\p{L}])${t}\\s+(?:[A-Za-zÀ-ú./-]{1,20}\\s+){0,2}?n[ºo°.]{1,2}\\s*(\\d[\\d.]*(?:\\s?[/-]\\s?\\d{2,4})?(?:[-/][A-Z][A-Z0-9/-]{1,20})?)`, 'iu').exec(ini);
        if (m)
            return { tipo_documento: t, numero: m[1].replace(/\s/g, '') };
    }
    return { tipo_documento: '', numero: '' };
}
const RE_NORMA = /\b(Lei(?:\s+Complementar|\s+Federal|\s+Estadual|\s+Municipal|\s+Orgânica)?|Decreto(?:-Lei|\s+Federal|\s+Estadual|\s+Municipal)?|Medida\s+Provisória|Emenda\s+Constitucional|Resolução(?:\s+[A-Z]{2,8})?|Súmula(?:\s+Vinculante)?(?:\s+do\s+[A-Z]{2,4})?|Instrução\s+Normativa|Provimento)\s+(?:n[ºo°.]{0,2}\s*)?(\d{1,3}(?:\.\d{3})*|\d+)(?:\s?\/\s?(\d{2,4}))?/g;
function extrairCampos(texto, titulo = '') {
    const t = String(texto || '');
    const processos = unicos([...t.matchAll(/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g)].map((m) => m[0]).filter(cnjValido), 30);
    const cnpjs = unicos([...t.matchAll(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g)].map((m) => m[0]).filter(cnpjValido), 30);
    const cpfs = new Set([...t.matchAll(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g)].map((m) => m[0]).filter(cpfValido)).size;
    const valores = unicos([...t.matchAll(/R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?(?!\d)/g)].map((m) => m[0].replace(/R\$\s?/, 'R$ ')), 20);
    const normas = unicos([...t.matchAll(RE_NORMA)].map((m) => `${m[1].replace(/\s+/g, ' ')} nº ${m[2]}${m[3] ? `/${m[3]}` : ''}`), 40);
    return Object.assign(Object.assign({ v: exports.VERSAO_CAMPOS }, tipoENumero(t, titulo)), { data: dataDoDocumento(t), processos, cnpjs, cpfs, valores, normas });
}
/** O que os campos acrescentam à busca por palavras: os números também só com os dígitos. */
const textoDosCampos = (c) => [c === null || c === void 0 ? void 0 : c.tipo_documento, c === null || c === void 0 ? void 0 : c.numero, ...((c === null || c === void 0 ? void 0 : c.processos) || []), ...((c === null || c === void 0 ? void 0 : c.processos) || []).map((p) => p.replace(/\D/g, '')), ...((c === null || c === void 0 ? void 0 : c.cnpjs) || []).map((p) => p.replace(/\D/g, ''))].filter(Boolean).join(' ');
exports.textoDosCampos = textoDosCampos;
/** Tipo da taxonomia do órgão que corresponde ao tipo do cabeçalho (igual ou contido), ou null. */
function tipoDaTaxonomia(tipoDocumento, tipos) {
    const n = (0, labAcervo_1.normalizar)(tipoDocumento).trim();
    if (!n)
        return null;
    const sing = (s) => (0, labAcervo_1.normalizar)(s).trim().replace(/s$/, '');
    return tipos.find((x) => sing(x) === sing(n)) || tipos.find((x) => sing(x).length >= 4 && (n.startsWith(sing(x)) || sing(x).startsWith(n))) || null;
}
const RUIDO = [
    /assinad[oa]\s+(digital|eletronica)mente/i, /documento\s+assinado/i, /assinatura\s+(digital|eletr[oô]nica)/i, /c[oó]digo\s+(verificador|de\s+verifica[cç][aã]o|crc)/i,
    /autenticidade\s+(deste|do)\s+documento/i, /confer[eê]ncia\s+de\s+autenticidade/i, /chave\s+de\s+(acesso|verifica[cç][aã]o)/i, /este\s+documento\s+[eé]\s+c[oó]pia/i,
    /icp-?brasil/i, /^https?:\/\/\S+$/i, /^[A-Fa-f0-9]{24,}$/, /^[A-Za-z0-9+/=]{48,}$/,
];
/** Texto para o analista: sem linhas de assinatura digital e verificação, sem linha idêntica repetida 3+ vezes. */
function limparParaAnalise(plano) {
    const linhas = String(plano || '').split('\n');
    const vezes = new Map();
    for (const l of linhas) {
        const k = l.trim();
        if (k.length >= 12)
            vezes.set(k, (vezes.get(k) || 0) + 1);
    }
    const vistas = new Set();
    const out = [];
    for (const l of linhas) {
        const k = l.trim();
        if (k.length <= 300 && RUIDO.some((r) => r.test(k)))
            continue;
        if ((vezes.get(k) || 0) >= 3) {
            if (vistas.has(k))
                continue;
            vistas.add(k);
        }
        out.push(l);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
/** Preenche só o que o analista deixou vazio; não troca o que ele (ou uma pessoa) escreveu. */
function completarEmenta(ementa, c) {
    return Object.assign(Object.assign({}, ementa), { tipo_documento: ementa.tipo_documento || c.tipo_documento, numero: ementa.numero || c.numero, data: ementa.data || c.data });
}
//# sourceMappingURL=labCampos.js.map