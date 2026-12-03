// B2: qualidade contínua do assistente (docs/LABORATORIO.md 6.22). Regras puras: configuração, sorteio da amostra,
// resumo do dia, semanas e alerta. O juiz é o crítico do assistente (A.SISTEMA_CRITICO), sem gabarito.

export class InvalidoQualidade extends Error {}

export interface ConfigQualidade {
    ligada: boolean;
    /** Parte das respostas do dia que o juiz lê (1 a 100%). */
    amostra_pct: number;
    /** Teto de respostas julgadas por noite (custo previsível). */
    max_noite: number;
    /** Alerta quando a nota média da semana fica abaixo disso. */
    alerta_nota: number;
    /** Alerta quando a parte das frases com fonte a conferir (B1) passa disso, em %. */
    alerta_conferencia_pct: number;
    /** D5: quem ligou responde pelas chamadas da rotina. */
    por?: string;
    por_uid?: string;
}

export const QUALIDADE_PADRAO: ConfigQualidade = { ligada: false, amostra_pct: 5, max_noite: 10, alerta_nota: 6, alerta_conferencia_pct: 20 };

const faixa = (v: unknown, min: number, max: number, padrao: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
};

export function configQualidade(v: any): ConfigQualidade {
    const s = v && typeof v === 'object' ? v : {};
    return {
        ligada: s.ligada === true,
        amostra_pct: faixa(s.amostra_pct, 1, 100, QUALIDADE_PADRAO.amostra_pct),
        max_noite: faixa(s.max_noite, 1, 50, QUALIDADE_PADRAO.max_noite),
        alerta_nota: faixa(s.alerta_nota, 0, 10, QUALIDADE_PADRAO.alerta_nota),
        alerta_conferencia_pct: faixa(s.alerta_conferencia_pct, 0, 100, QUALIDADE_PADRAO.alerta_conferencia_pct),
        ...(s.por_uid ? { por: String(s.por || ''), por_uid: String(s.por_uid) } : {}),
    };
}

/** Sorteio estável pelo id do turno: o mesmo turno sempre cai (ou não) na amostra. */
export function sorteado(id: string, pct: number): boolean {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 100) < pct;
}

const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Dia (AAAA-MM-DD, horário de Brasília) de uma data. */
export const diaDe = (d: Date) => FMT.format(d);
/** Dia anterior ao de `agora`, com início e fim em ms (Brasília, UTC-3 sem horário de verão). */
export function diaAnterior(agora: Date): { dia: string; ini: number; fim: number } {
    const hoje = diaDe(agora);
    const fim = Date.parse(`${hoje}T00:00:00-03:00`);
    const ini = fim - 86_400_000;
    return { dia: diaDe(new Date(ini + 3_600_000 * 12)), ini, fim };
}
/** Valida um dia AAAA-MM-DD vindo da tela e devolve o intervalo. */
export function intervaloDia(dia: unknown): { dia: string; ini: number; fim: number } {
    const s = String(dia || '');
    const ini = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00-03:00`) : NaN;
    if (!Number.isFinite(ini)) throw new InvalidoQualidade('Dia inválido.');
    return { dia: s, ini, fim: ini + 86_400_000 };
}

export interface TurnoQualidade {
    id: string;
    conferencia?: { frases?: number; problemas?: unknown[] } | null;
    avaliacao?: { util?: boolean } | null;
}
export interface Julgamento { turno: string; nota: number; problemas: string[] }
export interface DiaQualidade {
    dia: string;
    respostas: number;
    julgadas: number;
    soma_notas: number;
    frases: number;
    frases_problema: number;
    uteis: number;
    nao_uteis: number;
    custo_brl: number;
    piores: Julgamento[];
    parou?: string;
}

/** Turnos da amostra: sorteados pelo id, até o teto da noite. */
export const amostra = <T extends TurnoQualidade>(turnos: T[], cfg: ConfigQualidade): T[] =>
    turnos.filter((t) => sorteado(t.id, cfg.amostra_pct)).slice(0, cfg.max_noite);

export function resumoDia(dia: string, turnos: TurnoQualidade[], julg: Julgamento[], custo_brl: number, parou?: string): DiaQualidade {
    const conf = turnos.map((t) => t.conferencia).filter(Boolean) as Array<{ frases?: number; problemas?: unknown[] }>;
    return {
        dia, respostas: turnos.length, julgadas: julg.length,
        soma_notas: julg.reduce((s, j) => s + j.nota, 0),
        frases: conf.reduce((s, c) => s + (Number(c.frases) || 0), 0),
        frases_problema: conf.reduce((s, c) => s + (Array.isArray(c.problemas) ? c.problemas.length : 0), 0),
        uteis: turnos.filter((t) => t.avaliacao?.util === true).length,
        nao_uteis: turnos.filter((t) => t.avaliacao && t.avaliacao.util === false).length,
        custo_brl: +custo_brl.toFixed(6),
        piores: [...julg].sort((a, b) => a.nota - b.nota).slice(0, 5),
        ...(parou ? { parou } : {}),
    };
}

/** Segunda-feira (AAAA-MM-DD) da semana de um dia. */
export function semanaDe(dia: string): string {
    const d = new Date(`${dia}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}

export interface SemanaQualidade {
    semana: string; dias: number; respostas: number; julgadas: number; nota_media: number | null;
    frases: number; pct_conferir: number | null; uteis: number; nao_uteis: number; custo_brl: number;
}

/** Junta os dias por semana (mais recente primeiro). */
export function semanas(dias: DiaQualidade[]): SemanaQualidade[] {
    const m = new Map<string, DiaQualidade[]>();
    for (const d of dias) m.set(semanaDe(d.dia), [...(m.get(semanaDe(d.dia)) || []), d]);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([semana, ds]) => {
        const soma = (k: keyof DiaQualidade) => ds.reduce((s, d) => s + (Number(d[k]) || 0), 0);
        const julgadas = soma('julgadas'); const frases = soma('frases');
        return {
            semana, dias: ds.length, respostas: soma('respostas'), julgadas,
            nota_media: julgadas ? +(soma('soma_notas') / julgadas).toFixed(1) : null,
            frases, pct_conferir: frases ? Math.round((soma('frases_problema') / frases) * 100) : null,
            uteis: soma('uteis'), nao_uteis: soma('nao_uteis'), custo_brl: +soma('custo_brl').toFixed(4),
        };
    });
}

/** Motivos de alerta para uma semana (vazio quando está tudo dentro dos limites). */
export function alertas(s: SemanaQualidade | undefined, cfg: ConfigQualidade): string[] {
    if (!s) return [];
    const r: string[] = [];
    if (s.nota_media !== null && s.nota_media < cfg.alerta_nota) r.push(`nota média ${s.nota_media} abaixo de ${cfg.alerta_nota}`);
    if (s.pct_conferir !== null && s.pct_conferir > cfg.alerta_conferencia_pct) r.push(`${s.pct_conferir}% das frases com fonte a conferir (limite ${cfg.alerta_conferencia_pct}%)`);
    return r;
}
