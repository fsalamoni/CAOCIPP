// ============================================================================
// Quem usa o assistente (docs/LABORATORIO.md 6.92). Regras puras, sem Firestore.
//
// Tem acesso quem: é o criador do órgão; OU tem a atribuição "Usar o assistente"
// (laboratorio_usar, marcada por pessoa); OU entra pela regra do órgão
// (`organizations/{id}.laboratorio.acesso`): "todos" os membros ou os lotados nas
// "lotacoes" marcadas. Quem está em `bloqueados` não usa, nem pela atribuição nem
// pela regra (o criador nunca é bloqueado). O que a pessoa pode FAZER pelo
// assistente segue as Ações do assistente (labAcoes.ts) e quanto pode gastar
// segue o orçamento por pessoa (labProvedores.ts).
// ============================================================================

export const MODOS_ACESSO = ['pessoas', 'lotacoes', 'todos'] as const;
export type ModoAcesso = typeof MODOS_ACESSO[number];

export interface AcessoAssistente { modo: ModoAcesso; unidades: string[]; bloqueados: string[] }

/** Por que a pessoa usa (ou 'bloqueado'); null = sem acesso. */
export type MotivoAcesso = 'dono' | 'atribuicao' | 'todos' | 'lotacao' | 'bloqueado' | null;

/** Limite próprio de gasto com IA de uma pessoa (substitui o padrão do órgão; 0 = sem limite). */
export interface LimitePessoa { mes_brl: number; dia_brl: number }

export class InvalidoAcesso extends Error {}

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const ids = (v: unknown, max: number): string[] => (Array.isArray(v)
    ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, max) : []);

/** A regra gravada no órgão. Sem regra = 'pessoas' (o comportamento de antes: só quem tem a atribuição). */
export function acessoDe(org: Record<string, any> | null | undefined): AcessoAssistente {
    const a = org?.laboratorio?.acesso || {};
    const modo: ModoAcesso = (MODOS_ACESSO as readonly string[]).includes(a.modo) ? a.modo : 'pessoas';
    return { modo, unidades: modo === 'lotacoes' ? ids(a.unidades, 200) : [], bloqueados: ids(a.bloqueados, 2000) };
}

/** Regra enviada pela tela (bloqueados chegam à parte, pessoa a pessoa). */
export function regraLimpa(o: unknown): Pick<AcessoAssistente, 'modo' | 'unidades'> {
    const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
    if (!(MODOS_ACESSO as readonly string[]).includes(String(r.modo))) throw new InvalidoAcesso('Escolha quem pode usar o assistente.');
    const modo = r.modo as ModoAcesso;
    const unidades = modo === 'lotacoes' ? ids(r.unidades, 200) : [];
    if (modo === 'lotacoes' && !unidades.length) throw new InvalidoAcesso('Marque ao menos uma lotação, ou escolha outra opção.');
    return { modo, unidades };
}

/** A regra precisa saber onde a pessoa está lotada? */
export const precisaUnidades = (a: AcessoAssistente): boolean => a.modo === 'lotacoes';

/**
 * Por que a pessoa usa o assistente. `vinculo`: documento de userOrganizations (role, permissions, user_id).
 * Bloqueado vence a atribuição e a regra; o criador sempre usa.
 */
export function motivoAcesso(acesso: AcessoAssistente, vinculo: Record<string, any> | null | undefined, unidadesDaPessoa: readonly string[] = []): MotivoAcesso {
    if (!vinculo) return null;
    if (vinculo.role === 'creator') return 'dono';
    const uid = String(vinculo.user_id || '');
    if (uid && acesso.bloqueados.includes(uid)) return 'bloqueado';
    if (vinculo.permissions?.laboratorio_usar === true) return 'atribuicao';
    if (acesso.modo === 'todos') return 'todos';
    if (acesso.modo === 'lotacoes' && acesso.unidades.some((u) => unidadesDaPessoa.includes(u))) return 'lotacao';
    return null;
}

export const liberado = (m: MotivoAcesso): boolean => !!m && m !== 'bloqueado';

/** Frase para a recusa no servidor (o motivo de quem não usa). */
export const recusaAcesso = (m: MotivoAcesso): string => (m === 'bloqueado'
    ? 'A administração do órgão bloqueou o seu acesso ao assistente.'
    : 'O assistente não foi liberado para você neste órgão. Peça a quem administra o órgão (Painel Administrativo › Assistente › Quem usa e limites).');

/** Escolha da tela para cada pessoa: seguir a regra, liberar (atribuição) ou bloquear. */
export const ESCOLHAS_PESSOA = ['regra', 'liberar', 'bloquear'] as const;
export type EscolhaPessoa = typeof ESCOLHAS_PESSOA[number];

export function escolhaDe(acesso: AcessoAssistente, vinculo: Record<string, any>): EscolhaPessoa {
    if (acesso.bloqueados.includes(String(vinculo.user_id || ''))) return 'bloquear';
    return vinculo.permissions?.laboratorio_usar === true ? 'liberar' : 'regra';
}

/** Escolhas enviadas pela tela: { uid: 'regra' | 'liberar' | 'bloquear' }. */
export function escolhasLimpas(o: unknown): Record<string, EscolhaPessoa> {
    const out: Record<string, EscolhaPessoa> = {};
    if (!o || typeof o !== 'object') return out;
    for (const [uid, v] of Object.entries(o as Record<string, unknown>).slice(0, 2000)) {
        if (ID.test(uid) && (ESCOLHAS_PESSOA as readonly string[]).includes(String(v))) out[uid] = v as EscolhaPessoa;
    }
    return out;
}

const brl = (v: unknown, campo: string): number => {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new InvalidoAcesso(`${campo}: informe um valor em reais (0 ou mais).`);
    return +n.toFixed(2);
};

/**
 * Limites próprios enviados pela tela: { uid: { mes_brl, dia_brl } | null }. null tira o limite próprio
 * (volta ao padrão do órgão). Nenhum passa do orçamento mensal do órgão; o do dia não passa o do mês.
 */
export function limitesLimpos(o: unknown, mensalOrgao: number): Record<string, LimitePessoa | null> {
    const out: Record<string, LimitePessoa | null> = {};
    if (!o || typeof o !== 'object') return out;
    for (const [uid, v] of Object.entries(o as Record<string, unknown>).slice(0, 2000)) {
        if (!ID.test(uid)) continue;
        if (v === null) { out[uid] = null; continue; }
        const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
        const mes = brl(x.mes_brl, 'Limite no mês');
        const dia = brl(x.dia_brl, 'Limite no dia');
        if (mensalOrgao > 0 && mes > mensalOrgao) throw new InvalidoAcesso('O limite de uma pessoa no mês não pode passar do orçamento mensal do órgão.');
        if (mes && dia > mes) throw new InvalidoAcesso('O limite de uma pessoa no dia não pode passar do limite dela no mês.');
        out[uid] = { mes_brl: mes, dia_brl: dia };
    }
    return out;
}

/** Limites próprios gravados (labConfig/{org}.limites_pessoa), já limpos. */
export function limitesDe(o: unknown): Record<string, LimitePessoa> {
    const out: Record<string, LimitePessoa> = {};
    if (!o || typeof o !== 'object') return out;
    for (const [uid, v] of Object.entries(o as Record<string, any>)) {
        if (!ID.test(uid) || !v || typeof v !== 'object') continue;
        out[uid] = { mes_brl: Math.max(0, Number(v.mes_brl) || 0), dia_brl: Math.max(0, Number(v.dia_brl) || 0) };
    }
    return out;
}
