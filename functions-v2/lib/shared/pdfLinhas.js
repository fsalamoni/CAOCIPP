"use strict";
// Linhas de uma página de PDF a partir dos pedaços de texto do pdf.js. Puro: o
// servidor, o Conector de PC e a extensão do navegador agrupam do mesmo jeito,
// para que o mesmo documento dê o mesmo texto em qualquer um deles.
Object.defineProperty(exports, "__esModule", { value: true });
exports.linhasDaPagina = linhasDaPagina;
exports.estruturaDoPdf = estruturaDoPdf;
function linhasDaPagina(itens) {
    var _a;
    const porY = new Map();
    for (const it of itens) {
        if (!it.str)
            continue;
        const y = Math.round(it.transform[5]);
        const chave = (_a = [...porY.keys()].find((k) => Math.abs(k - y) <= 2)) !== null && _a !== void 0 ? _a : y;
        porY.set(chave, [...(porY.get(chave) || []), { x: it.transform[4], w: it.width || 0, s: it.str, h: it.height || Math.abs(it.transform[3]) }]);
    }
    return [...porY.entries()].sort((a, b) => b[0] - a[0]).map(([y, ps]) => {
        ps.sort((a, b) => a.x - b.x);
        // Pedaços separados por um vão visível ganham espaço ("2." + "Nome" → "2. Nome").
        const texto = ps.reduce((acc, p, i) => {
            const ant = ps[i - 1];
            const vao = ant ? p.x - (ant.x + ant.w) : 0;
            return acc + (ant && vao > Math.max(1, p.h * 0.15) && !/\s$/.test(acc) && !/^\s/.test(p.s) ? ' ' : '') + p.s;
        }, '');
        return { y, x: ps[0].x, texto: texto.replace(/\s+/g, ' ').trim(), altura: Math.max(...ps.map((p) => p.h)) };
    }).filter((l) => l.texto);
}
/** Páginas de linhas no formato de texto do acervo (uma página, um parágrafo de linhas). */
function estruturaDoPdf(paginas) {
    return { versao: 2, paginas: paginas.map((ls, i) => ({ n: i + 1, blocos: ls.length ? [{ t: 'p', texto: ls.map((l) => l.texto).join('\n') }] : [] })) };
}
//# sourceMappingURL=pdfLinhas.js.map