// Quem usa o assistente, para a prévia da tela Painel › Assistente › Quem usa e limites (docs/LABORATORIO.md 6.92).
// Espelho de functions-v2/src/shared/labAcesso.ts (motivoAcesso): quem decide de verdade é o servidor.

export const MODOS_ACESSO = [
    {
        id: 'pessoas',
        titulo: 'Só as pessoas que eu liberar',
        texto: 'Ninguém usa até ser liberado por nome na lista abaixo (quem criou o órgão sempre usa). Bom para o começo do piloto, com poucas pessoas.',
    },
    {
        id: 'lotacoes',
        titulo: 'Pessoas das lotações escolhidas',
        texto: 'Usa quem está lotado em uma das unidades marcadas. Quem entra ou sai da unidade (Painel › Estrutura do órgão) ganha ou perde o acesso sozinho.',
    },
    {
        id: 'todos',
        titulo: 'Todos os membros do órgão',
        texto: 'Todo membro ativo usa, inclusive quem entrar depois. Para uma exceção, escolha "Bloquear" na pessoa.',
    },
];

export const ESCOLHAS = [
    { id: 'regra', rotulo: 'Seguir a regra' },
    { id: 'liberar', rotulo: 'Liberar' },
    { id: 'bloquear', rotulo: 'Bloquear' },
];

/**
 * Situação de uma pessoa com a regra e a escolha da tela: 'dono', 'atribuicao', 'todos', 'lotacao', 'bloqueado' ou null.
 * `membro`: { dono, unidades }; `escolha`: 'regra' | 'liberar' | 'bloquear'.
 */
export function situacao(regra, membro, escolha) {
    if (membro.dono) return 'dono';
    if (escolha === 'bloquear') return 'bloqueado';
    if (escolha === 'liberar') return 'atribuicao';
    if (regra.modo === 'todos') return 'todos';
    if (regra.modo === 'lotacoes' && (membro.unidades || []).some((u) => regra.unidades.includes(u))) return 'lotacao';
    return null;
}

export const usa = (s) => !!s && s !== 'bloqueado';

export const TEXTO_SITUACAO = {
    dono: 'Usa: criou o órgão',
    atribuicao: 'Usa: liberada por nome',
    todos: 'Usa: todos os membros',
    lotacao: 'Usa: pela lotação',
    bloqueado: 'Bloqueada',
};

/** Quantos usam, e por quê, com a regra e as escolhas da tela. */
export function resumo(regra, membros, escolhas) {
    const r = { total: membros.length, usam: 0, pela_regra: 0, por_nome: 0, bloqueados: 0 };
    for (const m of membros) {
        const s = situacao(regra, m, escolhas[m.uid] || m.escolha);
        if (usa(s)) r.usam++;
        if (s === 'todos' || s === 'lotacao') r.pela_regra++;
        if (s === 'atribuicao') r.por_nome++;
        if (s === 'bloqueado') r.bloqueados++;
    }
    return r;
}

const brl = (n) => `R$ ${(Number(n) || 0).toFixed(2).replace('.', ',')}`;

/** Frase do Assistente sobre o gasto da própria pessoa; vazia quando não há limite para ela. */
export function textoMeuGasto(g) {
    if (!g) return '';
    const partes = [];
    if (g.limite_mes_brl > 0) partes.push(`${brl(g.mes_brl)} de ${brl(g.limite_mes_brl)} neste mês`);
    if (g.limite_dia_brl > 0) partes.push(`${brl(g.hoje_brl)} de ${brl(g.limite_dia_brl)} hoje`);
    return partes.length ? ` Seu gasto com IA: ${partes.join('; ')}.` : '';
}
