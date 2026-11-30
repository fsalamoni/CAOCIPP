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

/**
 * Lotações em unidade ativa de quem já não é membro ativo do órgão (saiu ou
 * foi desativado): a equipe continua a listá-las até a gestão tirar.
 */
export function lotacoesDeExMembros(estado) {
    const ativos = new Set((estado?.membros || []).map((m) => m.uid));
    return (estado?.unidades || []).filter((u) => u.ativa !== false)
        .flatMap((u) => (u.lotacoes || []).filter((l) => !ativos.has(l.uid)).map((l) => ({ unidade_id: u.id, unidade: u.nome, uid: l.uid })));
}

/**
 * Lista de responsáveis (membros do órgão, `{user_id, ...}`) agrupada pela
 * unidade de lotação, para as listas de escolha de Consultas, Expedientes e
 * Parcerias. Cada pessoa aparece uma vez (o Select não aceita valor repetido),
 * na primeira unidade ativa em ordem de nome; quem não está lotado vai para
 * "Sem lotação". Sem unidade com equipe, devolve null e a lista segue simples.
 */
export function responsaveisPorUnidade(members, estado) {
    const unidades = (estado?.unidades || []).filter((u) => u.ativa !== false && (u.lotacoes || []).length)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!unidades.length) return null;
    const grupo = new Map();
    for (const u of unidades) for (const l of u.lotacoes) if (!grupo.has(l.uid)) grupo.set(l.uid, u.id);
    return [...unidades.map((u) => ({ id: u.id, nome: u.nome })), { id: '', nome: 'Sem lotação' }]
        .map((g) => ({ ...g, membros: (members || []).filter((m) => (grupo.get(m.user_id) || '') === g.id) }))
        .filter((g) => g.membros.length);
}

const semAcento = (v) => (typeof v === 'string' ? v : '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Papéis da pessoa nos painéis (assessoria, secretaria, decisória), somando a
 * função dada pela gestão em Membros e as lotações da Estrutura e equipes:
 * unidade do tipo assessoria ou atribuição com "assessor" contam como
 * assessoria; gestão de unidade que decide (padrão: gabinete) ou atribuição de
 * promotor/procurador, como decisória. Sem estrutura, vale só a função.
 */
export function papeisDoMembro(member, estado) {
    const uid = member?.user_id;
    const lot = (estado?.unidades || []).filter((u) => u.ativa !== false)
        .flatMap((u) => (u.lotacoes || []).filter((l) => l.uid === uid).map((l) => ({ u, l })));
    const textos = [member?.function, ...lot.map((x) => x.l.atribuicao)].map(semAcento);
    const tem = (re) => textos.some((t) => re.test(t));
    return {
        assessoria: tem(/assessor/) || lot.some((x) => x.u.tipo === 'assessoria'),
        secretaria: tem(/secretari|apoio/),
        decisoria: tem(/decis|promotor|procurador/) || lot.some((x) => x.u.decide === true && x.l.gestor === true),
    };
}
