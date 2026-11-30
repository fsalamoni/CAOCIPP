import type { No } from './documento';

/**
 * Texto do editor (JSON do ProseMirror, já saneado) em Markdown, para baixar
 * o documento em .md: títulos, negrito, itálico, tachado, código, links,
 * listas (com recuo), citação, tabela (linha de cabeçalho no padrão GFM),
 * linha horizontal e quebra de página (como linha horizontal). Imagens viram
 * só o texto alternativo, para o .md não carregar o base64.
 */
export function docParaMarkdown(doc: No): string {
    return blocos(doc.content || [], '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const escapar = (t: string) => t.replace(/([\\`*_[\]|])/g, '\\$1');

function inline(nos: No[] = []): string {
    return nos.map((n) => {
        if (n.type === 'hardBreak') return '  \n';
        if (n.type === 'image') return n.attrs?.alt ? `[imagem: ${escapar(String(n.attrs.alt))}]` : '[imagem]';
        if (n.type !== 'text') return inline(n.content);
        const marcas = new Set((n.marks || []).map((m) => m.type));
        let t = marcas.has('code') ? `\`${(n.text || '').replace(/`/g, "'")}\`` : escapar(n.text || '');
        if (!t.trim()) return t;
        if (marcas.has('bold')) t = `**${t}**`;
        if (marcas.has('italic')) t = `*${t}*`;
        if (marcas.has('strike')) t = `~~${t}~~`;
        const link = (n.marks || []).find((m) => m.type === 'link')?.attrs?.href;
        if (typeof link === 'string') t = `[${t}](${link})`;
        return t;
    }).join('');
}

function blocos(nos: No[], recuo: string): string {
    return nos.map((n) => bloco(n, recuo)).filter((s) => s !== '').join('\n\n');
}

function bloco(n: No, recuo: string): string {
    switch (n.type) {
        case 'paragraph': return recuo + inline(n.content);
        case 'heading': return `${'#'.repeat(Number(n.attrs?.level) || 1)} ${inline(n.content)}`;
        case 'blockquote': return blocos(n.content || [], '').split('\n').map((l) => `> ${l}`).join('\n');
        case 'horizontalRule': case 'pageBreak': return '---';
        case 'bulletList': case 'orderedList': {
            const inicio = Number(n.attrs?.start) || 1;
            return (n.content || []).map((item, i) => {
                const marca = n.type === 'orderedList' ? `${inicio + i}. ` : '- ';
                const [primeiro, ...resto] = item.content || [];
                const cabeca = primeiro ? bloco(primeiro, '').trimStart() : '';
                const sub = resto.map((r) => bloco(r, `${recuo}  `)).filter(Boolean).join('\n');
                return `${recuo}${marca}${cabeca}${sub ? `\n${sub}` : ''}`;
            }).join('\n');
        }
        case 'table': {
            const linhas = (n.content || []).map((tr) => (tr.content || []).map((c) => blocos(c.content || [], '').replace(/\n+/g, ' ').trim()));
            if (!linhas.length) return '';
            const largura = Math.max(...linhas.map((l) => l.length));
            const fmt = (l: string[]) => `| ${[...l, ...Array(largura - l.length).fill('')].join(' | ')} |`;
            return [fmt(linhas[0]), `|${' --- |'.repeat(largura)}`, ...linhas.slice(1).map(fmt)].join('\n');
        }
        case 'image': return inline([n]);
        default: return n.content ? blocos(n.content, recuo) : '';
    }
}
