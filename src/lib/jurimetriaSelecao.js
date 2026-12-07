// Escolha, na prévia da importação de júris, do que de fato será gravado.
// Por situação: `todas` = todas as linhas EXCETO as de `linhas`; sem `todas`,
// SÓ as de `linhas`. Assim "marcar todos" vale também para as linhas além das
// mostradas na prévia. O servidor aplica a mesma regra (criarSelecao).

/** Situações em que a pessoa escolhe linha a linha. */
export const SITUACOES_SELECIONAVEIS = ['novo', 'atualizacao', 'conflito', 'mais_recente', 'historico'];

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

export function alternarLinha(selecao, status, row) {
    const r = selecao[status];
    const linhas = new Set(r.linhas);
    if (linhas.has(row)) linhas.delete(row); else linhas.add(row);
    return { ...selecao, [status]: { todas: r.todas, linhas } };
}

/** Marca (true) ou desmarca (false) todas as linhas de uma situação, ou de todas (status nulo). */
export function marcarTodas(selecao, status, valor) {
    const alvo = status ? [status] : SITUACOES_SELECIONAVEIS;
    const proxima = { ...selecao };
    for (const s of alvo) proxima[s] = { todas: !!valor, linhas: new Set() };
    return proxima;
}

/** Formato enviado ao servidor. */
export function selecaoParaEnvio(selecao) {
    return Object.fromEntries(
        SITUACOES_SELECIONAVEIS.map((s) => [
            s, { todas: !!selecao?.[s]?.todas, linhas: [...(selecao?.[s]?.linhas || [])] },
        ])
    );
}
