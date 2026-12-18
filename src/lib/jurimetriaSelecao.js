// Escolha, na prévia da importação de júris, do que de fato será gravado.
// Por situação: `todas` = todas as linhas EXCETO as de `linhas`; sem `todas`,
// SÓ as de `linhas`. Assim "marcar todos" vale também para as linhas além das
// mostradas na prévia. O servidor aplica a mesma regra (criarSelecao).

/** Situações em que a pessoa escolhe linha a linha. */
export const SITUACOES_SELECIONAVEIS = ['novo', 'atualizacao', 'conflito', 'mais_recente', 'mais_antiga', 'historico'];

/**
 * Seleção inicial. Busca do eproc: nada marcado (a pessoa decide o que entra).
 * Planilha: tudo marcado, como era antes da escolha linha a linha.
 */
export function selecaoInicial({ marcarTudo }) {
    return Object.fromEntries(
        SITUACOES_SELECIONAVEIS.map((s) => [s, { todas: !!marcarTudo, linhas: new Set() }])
    );
}

export function estaMarcada(selecao, status, row) {
    const r = selecao?.[status];
    if (!r) return false;
    return r.todas ? !r.linhas.has(row) : r.linhas.has(row);
}

export function quantasMarcadas(selecao, status, total) {
    const r = selecao?.[status];
    if (!r) return 0;
    return r.todas ? Math.max(0, total - r.linhas.size) : r.linhas.size;
}

/** Quantas linhas estão marcadas nas duas escolhas (ex.: importar E manter). */
export function quantasEmAmbas(a, b, status, total) {
    const ra = a?.[status];
    const rb = b?.[status];
    if (!ra || !rb) return 0;
    if (ra.todas && rb.todas) return Math.max(0, total - new Set([...ra.linhas, ...rb.linhas]).size);
    if (ra.todas) return [...rb.linhas].filter((r) => !ra.linhas.has(r)).length;
    if (rb.todas) return [...ra.linhas].filter((r) => !rb.linhas.has(r)).length;
    return [...ra.linhas].filter((r) => rb.linhas.has(r)).length;
}

export function alternarLinha(selecao, status, row) {
    const r = selecao[status];
    const linhas = new Set(r.linhas);
    if (linhas.has(row)) linhas.delete(row); else linhas.add(row);
    return { ...selecao, [status]: { todas: r.todas, linhas } };
}

/** Marca (true) ou desmarca (false) todas as linhas de uma situação, ou de todas (status nulo). */
export function marcarTodas(selecao, status, valor, situacoes = SITUACOES_SELECIONAVEIS) {
    const alvo = status ? [status] : situacoes;
    const proxima = { ...selecao };
    for (const s of alvo) proxima[s] = { todas: !!valor, linhas: new Set() };
    return proxima;
}

/** Formato enviado ao servidor. */
export function selecaoParaEnvio(selecao, situacoes = SITUACOES_SELECIONAVEIS) {
    return Object.fromEntries(
        situacoes.map((s) => [
            s, { todas: !!selecao?.[s]?.todas, linhas: [...(selecao?.[s]?.linhas || [])] },
        ])
    );
}

// Decisão "substituir ou manter" (a última planilha prevalece por padrão).
// Mesmo formato da seleção: marcada = MANTER o que está no SIGO. O servidor
// aplica a mesma regra (criarDecisao).

/** Situações em que a planilha diverge do que já está gravado. */
export const SITUACOES_DECIDIVEIS = ['conflito', 'mais_recente', 'mais_antiga'];

/**
 * Decisão inicial: o padrão (`substituir` ou `manter`) em bloco, com as
 * exceções que a própria planilha trouxe na coluna "Substituir".
 */
export function decisaoInicial({ padrao = 'substituir', planilha = {} } = {}) {
    const manterTudo = padrao === 'manter';
    const excecoes = planilha?.[manterTudo ? 'substituir' : 'manter'] || {};
    return Object.fromEntries(
        SITUACOES_DECIDIVEIS.map((s) => [s, { todas: manterTudo, linhas: new Set(excecoes[s] || []) }])
    );
}
