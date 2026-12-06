// ============================================================================
// revisaoTexto — liga o texto corrido enviado ao LanguageTool às posições do
// editor (RevisaoTexto.jsx). Puro.
// ----------------------------------------------------------------------------
// Cada parágrafo entra como { pos, texto }: `pos` é a posição do editor onde o
// texto começa e cada caractere ocupa uma posição (o que não é texto, como
// imagem ou quebra de linha, entra como um caractere de marcação). Os
// parágrafos vão juntos, separados por linha em branco.
// ============================================================================

export const SEPARADOR = '\n\n';

/** Texto único e onde cada parágrafo começa nele. */
export function juntarBlocos(blocos) {
    let inicio = 0;
    const mapa = blocos.map((b) => {
        const m = { ...b, inicio };
        inicio += b.texto.length + SEPARADOR.length;
        return m;
    });
    return { texto: blocos.map((b) => b.texto).join(SEPARADOR), mapa };
}

/**
 * Onde o apontamento fica no editor ({ from, to, original }), ou null se ele
 * atravessa parágrafos (não dá para trocar com segurança).
 */
export function noEditor(ap, mapa) {
    const b = mapa.find((x) => ap.inicio >= x.inicio && ap.inicio + ap.tamanho <= x.inicio + x.texto.length);
    if (!b) return null;
    const local = ap.inicio - b.inicio;
    return { from: b.pos + local, to: b.pos + local + ap.tamanho, original: b.texto.slice(local, local + ap.tamanho) };
}

/** Depois de trocar [from, to) por `novo`, o que vem depois anda junto. */
export function deslocar(lista, from, to, novo) {
    const d = novo.length - (to - from);
    return lista.map((a) => (a.from >= to ? { ...a, from: a.from + d, to: a.to + d } : a));
}

const TIPOS = { misspelling: 'Ortografia', grammar: 'Gramática', typographical: 'Digitação', style: 'Estilo', whitespace: 'Espaços', duplication: 'Repetição' };
export const tipoLegivel = (t) => TIPOS[t] || 'Sugestão';
