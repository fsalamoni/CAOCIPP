// ============================================================================
// Fluxo Recursal: configuração do módulo no órgão e as regras que o resto do
// servidor consulta. Cada caso do Fluxo Recursal é um processo eletrônico de um
// tipo escolhido pelo órgão: o rito, a timeline, os documentos e o PDF são os
// do Processo Eletrônico. Aqui só fica o que é do módulo: se está ligado, em
// que modo os casos andam, quais tipos são dele, as colunas do painel, as cores
// e se documentos e minutas são permitidos. Lógica pura, testada em
// test/fluxoRecursal.test.js; o cliente tem o espelho em src/lib/fluxoRecursal.js.
// ============================================================================

export const MODOS = ['painel', 'processo_eletronico'] as const;
export type Modo = typeof MODOS[number];
export const MAX_TIPOS = 5;
export const MAX_COLUNAS = 20;
export const MAX_FASES_COLUNA = 40;
export const MAX_CAMPOS_CARTAO = 4;
export const MAX_ETIQUETAS = 12;
export const MAX_FAIXAS = 4;
export const MAX_ALERTAS = 5;

export interface Coluna { id: string; nome: string; cor: string; fases: string[] }
export interface Etiqueta { campo: string; valor: string; rotulo: string; cor: string }
export interface Config {
    ativo: boolean;
    modo: Modo;
    tipos: string[];
    colunas: Coluna[];
    documentos: boolean;
    cartao: { campos: string[]; prazo: string };
    etiquetas: Etiqueta[];
    prazo_cores: { vencido: string; faixas: Array<{ dias: number; cor: string }> };
    alertas: { dias: number[] };
}

/** Cores do padrão do SIGO (docs/DESIGN_SYSTEM_V2.md): navy, cinzas e a paleta de status. */
export const COR_NEUTRA = '#64748b';
export const PRAZO_PADRAO = { vencido: '#7f1d1d', faixas: [{ dias: 5, cor: '#991b1b' }, { dias: 10, cor: '#c2410c' }] };
export const ALERTAS_PADRAO = [15, 10, 5];

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const idValido = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);

/** `#rgb` ou `#rrggbb` em minúsculas com seis dígitos; outra coisa, null. */
export function cor(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    return null;
}

/** Nome da fase para comparar: sem acento, sem caixa, espaços únicos. */
export const nomeFase = (s: unknown) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Configuração saneada, como vai ao banco. Lança Error com mensagem para a
 * pessoa quando falta o essencial (ligar sem tipo, coluna sem nome).
 */
export function sanitizeConfig(input: unknown): Config {
    const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const tipos = [...new Set((Array.isArray(o.tipos) ? o.tipos : []).filter(idValido) as string[])];
    if (tipos.length > MAX_TIPOS) throw new Error(`O Fluxo Recursal aceita até ${MAX_TIPOS} tipos de processo`);
    const ativo = o.ativo === true;
    if (ativo && !tipos.length) throw new Error('Escolha o tipo de processo do Fluxo Recursal antes de ligar o módulo');
    const colunasIn = Array.isArray(o.colunas) ? o.colunas : [];
    if (colunasIn.length > MAX_COLUNAS) throw new Error(`O painel aceita até ${MAX_COLUNAS} colunas`);
    const ids = new Set<string>();
    const colunas = colunasIn.map((x, i) => {
        const c = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
        const nome = texto(c.nome, 60);
        if (!nome) throw new Error(`Dê um nome à coluna ${i + 1}`);
        let id = typeof c.id === 'string' && /^[a-z0-9_-]{1,40}$/.test(c.id) ? c.id : '';
        if (!id || ids.has(id)) id = `col${i + 1}`;
        while (ids.has(id)) id = `${id}x`;
        ids.add(id);
        const fases = [...new Set((Array.isArray(c.fases) ? c.fases : []).map((f) => texto(f, 128)).filter(Boolean))].slice(0, MAX_FASES_COLUNA);
        return { id, nome, cor: cor(c.cor) || COR_NEUTRA, fases };
    });
    if (ativo && !colunas.length) throw new Error('Monte ao menos uma coluna do painel antes de ligar o módulo');
    const cartaoIn = (o.cartao && typeof o.cartao === 'object' ? o.cartao : {}) as Record<string, unknown>;
    const campoId = (v: unknown) => (typeof v === 'string' && /^[a-z0-9_]{1,24}$/.test(v) ? v : '');
    const etiquetasIn = Array.isArray(o.etiquetas) ? o.etiquetas : [];
    if (etiquetasIn.length > MAX_ETIQUETAS) throw new Error(`O cartão aceita até ${MAX_ETIQUETAS} etiquetas`);
    const etiquetas = etiquetasIn.map((x) => {
        const e = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
        return { campo: campoId(e.campo), valor: texto(e.valor, 80), rotulo: texto(e.rotulo, 40), cor: cor(e.cor) || COR_NEUTRA };
    }).filter((e) => e.campo && e.valor);
    const pc = (o.prazo_cores && typeof o.prazo_cores === 'object' ? o.prazo_cores : {}) as Record<string, unknown>;
    const faixas = (Array.isArray(pc.faixas) ? pc.faixas : PRAZO_PADRAO.faixas).slice(0, MAX_FAIXAS)
        .map((x) => {
            const f = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
            return { dias: Math.round(Number(f.dias)), cor: cor(f.cor) || COR_NEUTRA };
        })
        .filter((f) => Number.isFinite(f.dias) && f.dias >= 0 && f.dias <= 365)
        .sort((a, b) => a.dias - b.dias);
    const al = (o.alertas && typeof o.alertas === 'object' ? o.alertas : {}) as Record<string, unknown>;
    const dias = [...new Set((Array.isArray(al.dias) ? al.dias : ALERTAS_PADRAO).map((d) => Math.round(Number(d))).filter((d) => Number.isFinite(d) && d >= 0 && d <= 60))]
        .sort((a, b) => b - a).slice(0, MAX_ALERTAS);
    return {
        ativo,
        modo: MODOS.includes(o.modo as Modo) ? (o.modo as Modo) : 'painel',
        tipos,
        colunas,
        documentos: o.documentos === true,
        cartao: {
            campos: [...new Set((Array.isArray(cartaoIn.campos) ? cartaoIn.campos : []).map(campoId).filter(Boolean))].slice(0, MAX_CAMPOS_CARTAO),
            prazo: campoId(cartaoIn.prazo),
        },
        etiquetas,
        prazo_cores: { vencido: cor(pc.vencido) || PRAZO_PADRAO.vencido, faixas },
        alertas: { dias },
    };
}

/**
 * Página do Processo Eletrônico visível na navegação do órgão: o motor ligado
 * (secretariaConfig.enabled) e o admin não a escondeu em Páginas e módulos
 * (moduleConfig.processo_eletronico.enabled === false). Ausente = visível.
 */
export function paginaPEVisivel(org: unknown): boolean {
    const o = org as { secretariaConfig?: { enabled?: unknown }; moduleConfig?: { processo_eletronico?: { enabled?: unknown } } } | null;
    return o?.secretariaConfig?.enabled === true && o?.moduleConfig?.processo_eletronico?.enabled !== false;
}

/**
 * O que está gravado no órgão, lido sem lançar (o que não serve vira o padrão).
 * Com a página do Processo Eletrônico escondida, o modo vale "só pelo painel",
 * seja qual for o gravado: não há listas do PE por onde tramitar.
 */
export function configDe(org: unknown): Config {
    const fr = (org as { fluxoRecursal?: unknown } | null)?.fluxoRecursal;
    let c: Config;
    try { c = sanitizeConfig(fr); } catch { c = { ...sanitizeConfig({ ...(fr as object), ativo: false }), ativo: false }; }
    return c.modo === 'processo_eletronico' && !paginaPEVisivel(org) ? { ...c, modo: 'painel' } : c;
}

/** Módulo ligado e o motor do rito (Processo Eletrônico) também. */
export function ativoNoOrgao(org: unknown): boolean {
    const o = org as { secretariaConfig?: { enabled?: unknown } } | null;
    return o?.secretariaConfig?.enabled === true && configDe(org).ativo;
}

/** O processo é um caso do Fluxo Recursal do órgão (módulo ligado e tipo do módulo)? */
export function ehDoFluxo(org: unknown, proc: { tipo_id?: unknown } | null | undefined): boolean {
    const t = proc?.tipo_id;
    return typeof t === 'string' && !!t && ativoNoOrgao(org) && configDe(org).tipos.includes(t);
}

/** No modo "só pelo painel", os casos não aparecem nas listas do Processo Eletrônico. */
export function ocultoNasListasDoPE(org: unknown, proc: { tipo_id?: unknown } | null | undefined): boolean {
    return ehDoFluxo(org, proc) && configDe(org).modo === 'painel';
}

/** Documentos e minutas desligados pelo responsável do órgão para os casos do Fluxo Recursal. */
export function documentosDesligados(org: unknown, proc: { tipo_id?: unknown } | null | undefined): boolean {
    return ehDoFluxo(org, proc) && !configDe(org).documentos;
}

export const MSG_DOCUMENTOS = 'Documentos e minutas estão desligados no Fluxo Recursal deste órgão. O responsável pelo órgão liga em Painel Administrativo, Fluxo Recursal.';

/**
 * Coluna do painel em que a fase aparece: pelo id da fase e, se o id não
 * estiver em nenhuma (rito de outra versão, modelo implantado depois), pelo
 * nome. Sem coluna, null (a tela mostra o caso em "Sem coluna").
 */
export function colunaDaFase(colunas: Coluna[], fase: { id?: unknown; nome?: unknown } | null | undefined): string | null {
    if (!fase) return null;
    const id = String(fase.id || '');
    const porId = colunas.find((c) => c.fases.includes(id));
    if (porId) return porId.id;
    const n = nomeFase(fase.nome);
    return (n && colunas.find((c) => c.fases.some((f) => nomeFase(f) === n))?.id) || null;
}

/** Dias corridos de `hoje` até a data `aaaa-mm-dd` (negativo = vencido); null sem data. */
export function diasAte(data: unknown, hoje: string): number | null {
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(data)) return null;
    const a = Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10));
    const b = Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10));
    return Math.round((b - a) / 86400000);
}

/**
 * Prazo do caso que pede aviso hoje: o campo de data escolhido para o cartão,
 * faltando exatamente um dos dias de antecedência configurados, ou vencendo hoje.
 * Um aviso por marca, sem repetir nos dias entre elas.
 */
export function alertaDoPrazo(cfg: Config, proc: { campos?: unknown }, hoje: string): { data: string; dias: number } | null {
    if (!cfg.cartao.prazo) return null;
    const campo = (Array.isArray(proc.campos) ? proc.campos : []).find((c) => (c as { id?: unknown })?.id === cfg.cartao.prazo) as { valor?: unknown } | undefined;
    const data = typeof campo?.valor === 'string' ? campo.valor.slice(0, 10) : '';
    const dias = diasAte(data, hoje);
    if (dias === null) return null;
    return dias === 0 || cfg.alertas.dias.includes(dias) ? { data, dias } : null;
}
