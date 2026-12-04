// B1: conferência da resposta frase a frase contra o trecho que cada frase cita (docs/LABORATORIO.md 6.21).
// Regras sem IA: números, datas, artigos, leis e números CNJ da frase têm de aparecer na fonte citada. Com o modo "ia",
// um verificador julga se o trecho sustenta a frase. Regras puras, testadas em test/labConferencia.test.js.
import { REGRA_DADOS } from './labSeguranca';

export const MODOS_CONFERENCIA = ['desligada', 'regras', 'ia'] as const;
export type ModoConferencia = typeof MODOS_CONFERENCIA[number];
export const NOME_MODO_CONFERENCIA: Record<ModoConferencia, string> = {
    desligada: 'Desligada', regras: 'Só regras (sem custo)', ia: 'Regras e IA (usa os modelos do crítico)',
};
export const modoConferencia = (v: unknown): ModoConferencia => ((MODOS_CONFERENCIA as readonly string[]).includes(v as string) ? v as ModoConferencia : 'regras');

export interface Afirmacao { i: number; frase: string; fontes: number[] }
export interface ProblemaConferencia { frase: string; fontes: number[]; motivo: string; tipo: 'regra' | 'ia' }
export interface Conferencia { modo: ModoConferencia; frases: number; conferidas: number; problemas: ProblemaConferencia[] }

export const MAX_FRASES = 40;
export const MAX_FRASES_IA = 25;

const semCitacao = (s: string) => s.replace(/\[(\d{1,3})\](\([^)]*\))?/g, ' ').replace(/https?:\/\/\S+/g, ' ');

/** Frases da resposta que citam fontes [N] (as que não citam ficam de fora: não há com o que conferir). */
export function afirmacoes(resposta: string): Afirmacao[] {
    const linhas = String(resposta || '').replace(/```[\s\S]*?```/g, ' ').split(/\n+/);
    // Trecho entre aspas não se divide: "Objeto: Prorrogação" dentro de uma transcrição deixaria o [N] numa sobra curta,
    // descartada, e a frase sairia da conferência (docs/LABORATORIO.md 6.69).
    const frases = linhas.flatMap((l) => l.replace(/^\s*(?:[-*+>]|\d{1,3}[.)]|#{1,6})\s+/, '')
        .replace(/"[^"]*"|“[^”]*”/g, (q) => q.replace(/\s/g, '\u0000'))
        .split(/(?<=[.!?;:])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ"“(])/)
        .map((f) => f.replace(/\u0000/g, ' ')));
    const out: Afirmacao[] = [];
    for (const f of frases) {
        const fontes = [...new Set([...f.matchAll(/\[(\d{1,3})\]/g)].map((m) => Number(m[1])))];
        const limpa = f.replace(/\s+/g, ' ').trim();
        if (fontes.length && limpa.replace(/\[\d+\]/g, '').trim().length >= 8) out.push({ i: out.length + 1, frase: limpa.slice(0, 600), fontes });
        if (out.length >= MAX_FRASES) break;
    }
    return out;
}

// ── números por extenso (0 a 999), para "trinta dias" na fonte valer como "30 dias" na resposta ─────────────
const UN = ['zero', 'um', 'dois', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
export function extenso(n: number): string {
    if (n === 100) return 'cem';
    const c = Math.floor(n / 100); const r = n % 100;
    const dezena = r < 20 ? (r || c ? (r ? UN[r] : '') : UN[0]) : `${DEZ[Math.floor(r / 10)]}${r % 10 ? ` e ${UN[r % 10]}` : ''}`;
    return [CEN[c], dezena].filter(Boolean).join(' e ');
}

const sem = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const RE_CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g;
const RE_DATA = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g;
const RE_DATA_EXT = new RegExp(`\\b(\\d{1,2})[ºo°]?\\s+de\\s+(${MESES.join('|')})\\s+de\\s+(\\d{4})\\b`, 'g');
const RE_ART = /\bart(?:igo)?s?\.?\s*(\d{1,4})/g;
const RE_NORMA = /\b(?:lei|decreto|resolucao|portaria|instrucao normativa|lei complementar|lc|emenda constitucional|sumula)\s*(?:n[ºo°.]*\s*)?(\d{1,3}(?:\.\d{3})*|\d+)(?:\s*\/\s*(\d{2,4}))?/g;
const RE_NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g;

const ano = (a: string) => (a.length === 2 ? `20${a}` : a);
const pad = (n: string | number) => String(n).padStart(2, '0');
const digitos = (s: string) => s.replace(/\D/g, '');
const numero = (s: string) => s.replace(/\.(?=\d{3}\b)/g, '').replace(/,0+$/, '');

interface Entidades { cnj: string[]; datas: string[]; artigos: string[]; normas: string[]; numeros: string[] }
/** Números, datas, artigos, normas e números CNJ de um texto, já normalizados. */
export function entidades(textoOriginal: string): Entidades {
    let t = sem(semCitacao(textoOriginal));
    const cnj = (t.match(RE_CNJ) || []).map(digitos); t = t.replace(RE_CNJ, ' ');
    const datas: string[] = [];
    t = t.replace(RE_DATA, (_m, d, m, a) => { datas.push(`${ano(a)}-${pad(m)}-${pad(d)}`); return ' '; });
    t = t.replace(RE_DATA_EXT, (_m, d, mes, a) => { datas.push(`${a}-${pad(MESES.indexOf(mes) + 1)}-${pad(d)}`); return ' '; });
    const normas: string[] = [];
    t = t.replace(RE_NORMA, (_m, n) => { normas.push(digitos(n)); return ' '; });
    const artigos: string[] = [];
    t = t.replace(RE_ART, (_m, n) => { artigos.push(n); return ' '; });
    const numeros = (t.match(RE_NUM) || []).map(numero);
    return { cnj, datas, artigos, normas, numeros };
}

/** O texto da fonte contém este número (em algarismos, em qualquer formato, ou por extenso até 999)? */
function temNumero(e: Entidades, textoSem: string, n: string): boolean {
    const todos = new Set([...e.numeros, ...e.artigos, ...e.normas, ...e.datas.flatMap((d) => d.split('-').map((x) => String(Number(x))))]);
    if (todos.has(n) || todos.has(numero(n))) return true;
    const v = Number(n.replace(',', '.'));
    return Number.isInteger(v) && v >= 0 && v <= 999 && new RegExp(`\\b${extenso(v)}\\b`).test(textoSem);
}

/** Regras sem IA: o que a frase afirma em números, datas, artigos, normas e CNJ tem de estar em alguma fonte citada. */
export function conferirRegras(afs: Afirmacao[], textos: Record<number, string>, total: number): { conferidas: number; problemas: ProblemaConferencia[] } {
    const cache = new Map<number, { e: Entidades; s: string }>();
    const daFonte = (n: number) => {
        if (!cache.has(n)) cache.set(n, { e: entidades(textos[n] || ''), s: sem(textos[n] || '') });
        return cache.get(n)!;
    };
    let conferidas = 0;
    const problemas: ProblemaConferencia[] = [];
    for (const a of afs) {
        const inexistentes = a.fontes.filter((n) => n < 1 || n > total);
        if (inexistentes.length) {
            problemas.push({ frase: a.frase, fontes: a.fontes, tipo: 'regra', motivo: `cita ${inexistentes.map((n) => `[${n}]`).join(', ')}, que não existe entre as fontes` });
            continue;
        }
        const e = entidades(a.frase);
        const itens = e.cnj.length + e.datas.length + e.artigos.length + e.normas.length + e.numeros.length;
        if (!itens) continue;
        conferidas++;
        const fs = a.fontes.map(daFonte);
        const falta: string[] = [];
        for (const c of e.cnj) if (!fs.some((f) => f.e.cnj.includes(c) || digitos(f.s).includes(c))) falta.push(`processo ${c.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, '$1-$2.$3.$4.$5.$6')}`);
        for (const d of e.datas) if (!fs.some((f) => f.e.datas.includes(d))) falta.push(`data ${d.split('-').reverse().join('/')}`);
        for (const n of e.normas) if (!fs.some((f) => f.e.normas.includes(n) || f.e.numeros.map(digitos).includes(n))) falta.push(`norma nº ${n}`);
        for (const n of e.artigos) if (!fs.some((f) => f.e.artigos.includes(n))) falta.push(`art. ${n}`);
        for (const n of e.numeros) if (!fs.some((f) => temNumero(f.e, f.s, n))) falta.push(n);
        if (falta.length) {
            problemas.push({ frase: a.frase, fontes: a.fontes, tipo: 'regra', motivo: `não localizei na fonte ${a.fontes.map((n) => `[${n}]`).join(', ')}: ${[...new Set(falta)].slice(0, 6).join(', ')}` });
        }
    }
    return { conferidas, problemas };
}

export const SISTEMA_VERIFICADOR = [
    'Você é o VERIFICADOR de citações. Recebe FONTES numeradas e FRASES de uma resposta, cada uma com as fontes que cita.',
    'Para cada frase, diga se o conteúdo das fontes citadas sustenta o que a frase afirma: "sim" (sustenta), "parcial" (sustenta só parte, ou exagera) ou "nao" (não sustenta ou contradiz). Não julgue estilo nem o que a frase não afirma.',
    'Responda só com JSON: {"frases":[{"i":1,"apoio":"sim|parcial|nao","motivo":"até 20 palavras, só quando não for sim"}]}.',
    REGRA_DADOS,
].join('\n');

export function pedidoVerificador(afs: Afirmacao[], blocoFontes: string): string {
    return `${blocoFontes}\n\nFRASES:\n${afs.slice(0, MAX_FRASES_IA).map((a) => `${a.i}. (cita ${a.fontes.map((n) => `[${n}]`).join(' ')}) ${semCitacao(a.frase).replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim()}`).join('\n')}`;
}

/** Lê o JSON do verificador; frases "parcial" ou "nao" viram problema. */
export function lerVerificador(t: string, afs: Afirmacao[]): { conferidas: number; problemas: ProblemaConferencia[] } | null {
    const m = /\{[\s\S]*\}/.exec(String(t || ''));
    if (!m) return null;
    try {
        const o = JSON.parse(m[0]);
        if (!Array.isArray(o.frases)) return null;
        const problemas: ProblemaConferencia[] = [];
        let conferidas = 0;
        for (const x of o.frases) {
            const a = afs.find((y) => y.i === Number(x?.i));
            if (!a) continue;
            conferidas++;
            const apoio = sem(String(x.apoio || ''));
            if (apoio === 'nao' || apoio === 'parcial') {
                const motivo = String(x.motivo || '').replace(/\s+/g, ' ').trim().slice(0, 200);
                problemas.push({ frase: a.frase, fontes: a.fontes, tipo: 'ia', motivo: `${apoio === 'nao' ? 'a fonte não sustenta' : 'a fonte sustenta só em parte'}${motivo ? `: ${motivo}` : ''}` });
            }
        }
        return { conferidas, problemas };
    } catch { return null; }
}

/** Junta regras e IA (a mesma frase não aparece duas vezes; a regra, que é objetiva, fica). */
export function juntar(modo: ModoConferencia, frases: number, regras: { conferidas: number; problemas: ProblemaConferencia[] }, ia: { conferidas: number; problemas: ProblemaConferencia[] } | null): Conferencia {
    const problemas = [...regras.problemas, ...(ia?.problemas || []).filter((p) => !regras.problemas.some((r) => r.frase === p.frase))];
    return { modo, frases, conferidas: Math.max(regras.conferidas, ia?.conferidas || 0), problemas: problemas.slice(0, 20) };
}

/** Uma linha para a trilha. */
export function resumoConferencia(c: Conferencia): string {
    if (!c.frases) return 'Conferência: nenhuma frase cita fonte.';
    return c.problemas.length
        ? `Conferência das citações: ${c.problemas.length} de ${c.frases} frase(s) com fonte a conferir. ${c.problemas.slice(0, 3).map((p) => `"${p.frase.slice(0, 80)}${p.frase.length > 80 ? '…' : ''}": ${p.motivo}`).join(' | ')}`
        : `Conferência das citações: ${c.frases} frase(s) com fonte, nenhuma divergência${c.modo === 'regras' ? ' em números, datas, artigos e normas' : ''}.`;
}

/** Instrução de correção para o redator. */
export const pedidoCorrecao = (c: Conferencia) => c.problemas.map((p) => `"${p.frase.slice(0, 200)}": ${p.motivo}`).join('; ');
