// ============================================================================
// planilhaLayout — ordem e largura das colunas da planilha, guardadas neste
// navegador (por órgão). Puro, exceto ler/guardar no localStorage.
// ============================================================================

/** Ordem completa: a guardada (só ids que ainda existem), com as colunas novas no fim. Pura. */
export function ordemValida(guardada, ids) {
    const conhecidas = (guardada || []).filter((id) => ids.includes(id));
    return [...conhecidas, ...ids.filter((id) => !conhecidas.includes(id))];
}

/**
 * Troca a coluna `id` de lugar com a vizinha visível (passo -1 ou 1), pulando as escondidas;
 * `fixas` não saem do lugar nem trocam com outra. Pura.
 */
export function moverColuna(ordem, id, passo, fixas = [], visivel = () => true) {
    const i = ordem.indexOf(id);
    let j = i + passo;
    while (j >= 0 && j < ordem.length && !visivel(ordem[j])) j += passo;
    if (i < 0 || j < 0 || j >= ordem.length || fixas.includes(id) || fixas.includes(ordem[j])) return ordem;
    const n = [...ordem];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
}

export function lerLayout(chave) {
    try { return JSON.parse(localStorage.getItem(chave) || 'null') || {}; } catch { return {}; }
}

export function guardarLayout(chave, layout) {
    try { localStorage.setItem(chave, JSON.stringify(layout)); } catch { /* sem armazenamento */ }
}
