// ============================================================================
// tarja — contas das tarjas sobre páginas de PDF (TarjarPdf.jsx).
// ----------------------------------------------------------------------------
// As tarjas ficam em frações da página (0 a 1), para valer em qualquer
// tamanho de tela e na resolução da exportação. Puro.
// ============================================================================

const entre = (v) => Math.min(1, Math.max(0, v));

/** Retângulo (frações) entre dois pontos; null se ficou pequeno demais para ser intencional. */
export function retangulo(a, b, minimo = 0.005) {
    const x = entre(Math.min(a.x, b.x));
    const y = entre(Math.min(a.y, b.y));
    const w = entre(Math.max(a.x, b.x)) - x;
    const h = entre(Math.max(a.y, b.y)) - y;
    return w < minimo || h < minimo ? null : { x, y, w, h };
}

/** O mesmo retângulo em pixels de uma página de `largura` × `altura`, arredondado para fora (nada escapa). */
export function emPixels(r, largura, altura) {
    const x0 = Math.floor(r.x * largura);
    const y0 = Math.floor(r.y * altura);
    return { x: x0, y: y0, w: Math.ceil((r.x + r.w) * largura) - x0, h: Math.ceil((r.y + r.h) * altura) - y0 };
}

/** Resumo para a tela: "3 tarjas em 2 páginas". */
export function resumoTarjas(porPagina) {
    const paginas = Object.values(porPagina).filter((l) => l.length).length;
    const total = Object.values(porPagina).reduce((t, l) => t + l.length, 0);
    if (!total) return 'Nenhuma tarja';
    return `${total} ${total > 1 ? 'tarjas' : 'tarja'} em ${paginas} ${paginas > 1 ? 'páginas' : 'página'}`;
}
