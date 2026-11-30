// Leitura da estrutura do órgão (secretariaConfig, ação `estrutura`) para as telas:
// números do resumo e a lista de pessoas com as lotações de cada uma.

/** Números do topo da Estrutura e equipes. */
export function resumoEstrutura(estado) {
    const unidades = (estado?.unidades || []).filter((u) => u.ativa !== false);
    const lotados = new Set(unidades.flatMap((u) => (u.lotacoes || []).map((l) => l.uid)));
    const membros = estado?.membros || [];
    return {
        orgaos: (estado?.orgaos || []).filter((o) => o.ativo !== false).length,
        unidades: unidades.length,
        lotados: membros.filter((m) => lotados.has(m.uid)).length,
        semLotacao: membros.filter((m) => !lotados.has(m.uid)).length,
        pedidos: unidades.reduce((n, u) => n + (u.pedidos || []).length, 0),
    };
}

/**
 * Cada membro ativo com as suas lotações (unidade, atribuição, gestão), em
 * ordem de nome; quem está sem lotação vem com a lista vazia.
 */
export function lotacoesPorPessoa(estado) {
    const unidades = estado?.unidades || [];
    return (estado?.membros || []).map((m) => ({
        ...m,
        lotacoes: unidades.flatMap((u) => (u.lotacoes || []).filter((l) => l.uid === m.uid).map((l) => ({
            unidade_id: u.id, unidade: u.nome, atribuicao: l.atribuicao || '', gestor: l.gestor === true, ativa: u.ativa !== false,
        }))).sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.unidade.localeCompare(b.unidade, 'pt-BR')),
    })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
