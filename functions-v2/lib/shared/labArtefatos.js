"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FORMATOS = void 0;
exports.graficoDe = graficoDe;
exports.inlineMd = inlineMd;
exports.markdownParaDoc = markdownParaDoc;
exports.tabelasDoMarkdown = tabelasDoMarkdown;
// ============================================================================
// Laboratório, etapa 13: artefatos (docs/LABORATORIO.md, seção 6.16).
// A resposta do assistente (Markdown) vira documento do editor (para o .docx e
// o .pdf com o timbre do órgão) e tabelas (para o .xlsx). O bloco ```grafico
// vira tabela no documento (o gráfico desenhado é só na tela).
// ============================================================================
exports.FORMATOS = ['docx', 'pdf', 'xlsx', 'md'];
/** Bloco ```grafico: JSON {tipo, titulo, dados:[{rotulo, valor}]}; inválido = null (a tela mostra o texto). */
function graficoDe(json) {
    try {
        const g = JSON.parse(json);
        const dados = (Array.isArray(g === null || g === void 0 ? void 0 : g.dados) ? g.dados : []).slice(0, 50)
            .map((d) => { var _a; return ({ rotulo: String((_a = d === null || d === void 0 ? void 0 : d.rotulo) !== null && _a !== void 0 ? _a : '').slice(0, 80), valor: Number(d === null || d === void 0 ? void 0 : d.valor) }); })
            .filter((d) => d.rotulo && Number.isFinite(d.valor));
        if (!dados.length)
            return null;
        const tipo = ['barras', 'linhas', 'pizza'].includes(g.tipo) ? g.tipo : 'barras';
        return { tipo, titulo: String(g.titulo || '').slice(0, 120), dados };
    }
    catch (_a) {
        return null;
    }
}
const txt = (text, marks = [], href) => (Object.assign({ type: 'text', text }, (marks.length || href ? { marks: [...marks.map((type) => ({ type })), ...(href ? [{ type: 'link', attrs: { href } }] : [])] } : {})));
/** Linha de Markdown → nós de texto: **negrito**, *itálico*, ~~tachado~~, `código` e [link](https://…). */
function inlineMd(s, marks = []) {
    const out = [];
    const re = /(\*\*|__)(.+?)\1|~~(.+?)~~|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(\*|_)(?!\s)(.+?)\7/g;
    let i = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
        if (m.index > i)
            out.push(txt(s.slice(i, m.index), marks));
        if (m[2] !== undefined)
            out.push(...inlineMd(m[2], [...marks, 'bold']));
        else if (m[3] !== undefined)
            out.push(...inlineMd(m[3], [...marks, 'strike']));
        else if (m[4] !== undefined)
            out.push(txt(m[4], [...marks, 'code']));
        else if (m[5] !== undefined)
            out.push(txt(m[5], marks, m[6]));
        else
            out.push(...inlineMd(m[8], [...marks, 'italic']));
        i = m.index + m[0].length;
    }
    if (i < s.length)
        out.push(txt(s.slice(i), marks));
    return out.filter((n) => n.text);
}
const par = (s) => (Object.assign({ type: 'paragraph' }, (s.trim() ? { content: inlineMd(s.trim()) } : {})));
const celula = (s, cab) => ({ type: cab ? 'tableHeader' : 'tableCell', content: [par(s)] });
const linhaTabela = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const separador = (l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l);
function tabela(linhas) {
    return { type: 'table', content: linhas.map((l, i) => ({ type: 'tableRow', content: l.map((c) => celula(c, i === 0)) })) };
}
/** Markdown (o que o redator escreve) → documento do editor. */
function markdownParaDoc(md, titulo) {
    const L = md.replace(/\r\n?/g, '\n').split('\n');
    const out = titulo ? [{ type: 'heading', attrs: { level: 1 }, content: [txt(titulo)] }] : [];
    let i = 0;
    while (i < L.length) {
        const l = L[i];
        if (!l.trim()) {
            i++;
            continue;
        }
        const cerca = /^\s*```\s*(\w*)/.exec(l);
        if (cerca) {
            const corpo = [];
            for (i++; i < L.length && !/^\s*```/.test(L[i]); i++)
                corpo.push(L[i]);
            i++;
            const g = cerca[1] === 'grafico' ? graficoDe(corpo.join('\n')) : null;
            if (g) {
                if (g.titulo)
                    out.push({ type: 'paragraph', content: [txt(g.titulo, ['bold'])] });
                out.push(tabela([['Item', 'Valor'], ...g.dados.map((d) => [d.rotulo, String(d.valor).replace('.', ',')])]));
            }
            else
                corpo.forEach((c) => out.push(Object.assign({ type: 'paragraph' }, (c ? { content: [txt(c, ['code'])] } : {}))));
            continue;
        }
        const h = /^(#{1,6})\s+(.*)$/.exec(l);
        if (h) {
            out.push({ type: 'heading', attrs: { level: Math.min(h[1].length, 3) }, content: inlineMd(h[2].trim()) });
            i++;
            continue;
        }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
            out.push({ type: 'horizontalRule' });
            i++;
            continue;
        }
        if (l.includes('|') && i + 1 < L.length && separador(L[i + 1])) {
            const linhas = [linhaTabela(l)];
            for (i += 2; i < L.length && L[i].includes('|') && L[i].trim(); i++)
                linhas.push(linhaTabela(L[i]));
            const larg = linhas[0].length;
            out.push(tabela(linhas.map((x) => [...x, ...Array(Math.max(0, larg - x.length)).fill('')].slice(0, larg))));
            continue;
        }
        if (/^\s*>/.test(l)) {
            const q = [];
            for (; i < L.length && /^\s*>/.test(L[i]); i++)
                q.push(L[i].replace(/^\s*>\s?/, ''));
            out.push({ type: 'blockquote', content: (markdownParaDoc(q.join('\n')).content || []) });
            continue;
        }
        const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l);
        if (item) {
            const ordenada = /\d/.test(item[2]);
            const itens = [];
            for (; i < L.length; i++) {
                const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(L[i]);
                if (!m || /\d/.test(m[2]) !== ordenada)
                    break;
                // ponytail: sublista vira item do mesmo nível com recuo no texto; listas aninhadas se alguém precisar.
                itens.push({ type: 'listItem', content: [par(`${m[1].length >= 2 ? '– ' : ''}${m[3]}`)] });
            }
            out.push(Object.assign(Object.assign({ type: ordenada ? 'orderedList' : 'bulletList' }, (ordenada ? { attrs: { start: Number(/\d+/.exec(item[2])[0]) || 1 } } : {})), { content: itens }));
            continue;
        }
        const p = [];
        for (; i < L.length && L[i].trim() && !/^(#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+[.)])\s)/.test(L[i]) && !(L[i].includes('|') && i + 1 < L.length && separador(L[i + 1])); i++)
            p.push(L[i].trim());
        out.push(par(p.join(' ')));
    }
    return { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] };
}
/** Tabelas do Markdown (e gráficos) para a planilha: uma aba por tabela. Sem tabela = uma aba com o texto. */
function tabelasDoMarkdown(md) {
    const doc = markdownParaDoc(md);
    const texto = (n) => (n.text || '') + (n.content || []).map(texto).join('');
    const num = (s) => (/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(s.trim()) ? Number(s.trim().replace(/\./g, '').replace(',', '.')) : s);
    const abas = (doc.content || []).filter((n) => n.type === 'table').map((t, i) => ({
        nome: `Tabela ${i + 1}`,
        linhas: (t.content || []).map((tr) => (tr.content || []).map((c) => num(texto(c)))),
    }));
    if (abas.length)
        return abas;
    return [{ nome: 'Resposta', linhas: md.split('\n').filter((l) => l.trim()).map((l) => [l.trim()]) }];
}
//# sourceMappingURL=labArtefatos.js.map