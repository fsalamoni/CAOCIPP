// ============================================================================
// diffMinuta — o que mudou entre duas redações de um documento do editor.
// ----------------------------------------------------------------------------
// Tira o texto do conteúdo do editor (parágrafo por parágrafo) e compara palavra
// a palavra com o jsdiff, como o controle de alterações do Word: trecho novo,
// trecho retirado e o que ficou igual. Puro; a tela é VersoesMinuta.jsx.
// ============================================================================
import { diffWordsWithSpace } from 'diff';

/** Texto do conteúdo do editor (JSON do TipTap), um parágrafo por linha em branco. Pura. */
export function textoDoConteudo(no) {
    if (!no) return '';
    if (typeof no === 'string') return no;
    if (no.type === 'text') return no.text || '';
    if (no.type === 'hardBreak') return '\n';
    const filhos = (no.content || []).map(textoDoConteudo);
    const bloco = ['doc', 'bulletList', 'orderedList', 'table', 'blockquote'].includes(no.type);
    if (bloco) return filhos.filter((t) => t.trim() !== '').join('\n\n');
    if (['tableRow', 'tableCell', 'tableHeader'].includes(no.type)) return filhos.join(' ');
    return filhos.join(no.type === 'listItem' ? '\n' : '');
}

/**
 * Compara dois textos palavra a palavra. Devolve os trechos ({tipo: 'igual' | 'novo' | 'tirado', texto})
 * e quantas palavras entraram e saíram. Pura.
 */
export function compararTextos(antes, depois) {
    const partes = diffWordsWithSpace(String(antes || ''), String(depois || ''));
    const palavras = (t) => (t.match(/\S+/g) || []).length;
    let novas = 0;
    let tiradas = 0;
    const trechos = partes.map((p) => {
        if (p.added) { novas += palavras(p.value); return { tipo: 'novo', texto: p.value }; }
        if (p.removed) { tiradas += palavras(p.value); return { tipo: 'tirado', texto: p.value }; }
        return { tipo: 'igual', texto: p.value };
    });
    return { trechos, novas, tiradas, igual: novas === 0 && tiradas === 0 };
}

/**
 * Encurta os trechos iguais longos, deixando `contexto` caracteres antes e depois de cada mudança,
 * para ler só o que mudou. Trecho encurtado vira {tipo: 'pulo', texto: '…'}. Pura.
 */
export function soAsMudancas(trechos, contexto = 160) {
    return trechos.map((t, i) => {
        if (t.tipo !== 'igual' || t.texto.length <= contexto * 2 + 40) return t;
        const primeiro = i === 0;
        const ultimo = i === trechos.length - 1;
        const inicio = primeiro ? '' : t.texto.slice(0, contexto);
        const fim = ultimo ? '' : t.texto.slice(-contexto);
        return [
            ...(inicio ? [{ tipo: 'igual', texto: inicio }] : []),
            { tipo: 'pulo', texto: '…' },
            ...(fim ? [{ tipo: 'igual', texto: fim }] : []),
        ];
    }).flat();
}
