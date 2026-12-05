"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.camposEmFalta = exports.chaveColuna = exports.MAX_LINHAS_MALA = void 0;
exports.linhasDaMala = linhasDaMala;
exports.camposDoDoc = camposDoDoc;
exports.preencherDoc = preencherDoc;
exports.nomesDosArquivos = nomesDosArquivos;
exports.MAX_LINHAS_MALA = 100;
const MAX_CAMPOS = 200;
const MAX_VALOR = 2000;
/** Nome de coluna → chave de campo ("Nome do Servidor" → nome_do_servidor), como nos modelos. */
const chaveColuna = (s) => String(s !== null && s !== void 0 ? s : '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
exports.chaveColuna = chaveColuna;
/** Linhas conferidas: de 1 a 100, cada uma { chave: texto }. Coluna sem nome e valor vazio ficam de fora. Lança Error. */
function linhasDaMala(v) {
    if (!Array.isArray(v) || !v.length)
        throw new Error('Informe ao menos uma linha (da planilha ou dos processos).');
    if (v.length > exports.MAX_LINHAS_MALA)
        throw new Error(`Até ${exports.MAX_LINHAS_MALA} documentos por vez: divida a lista.`);
    return v.map((l, i) => {
        if (!l || typeof l !== 'object' || Array.isArray(l))
            throw new Error(`Linha ${i + 1} inválida.`);
        const out = {};
        for (const [k, valor] of Object.entries(l).slice(0, MAX_CAMPOS)) {
            const chave = (0, exports.chaveColuna)(k);
            if (!chave || valor === null || valor === undefined || typeof valor === 'object')
                continue;
            const t = String(valor).trim().slice(0, MAX_VALOR);
            if (t && !(chave in out))
                out[chave] = t;
        }
        return out;
    });
}
const RE = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
// Preenchidos só na página (PDF e Word), não pela mala direta.
const DA_PAGINA = new Set(['pagina', 'paginas']);
function partes(doc) {
    var _a, _b, _c;
    const l = (_a = doc === null || doc === void 0 ? void 0 : doc.attrs) === null || _a === void 0 ? void 0 : _a.layout;
    return [doc, ...(((_b = l === null || l === void 0 ? void 0 : l.cabecalho) === null || _b === void 0 ? void 0 : _b.conteudo) || []), ...(((_c = l === null || l === void 0 ? void 0 : l.rodape) === null || _c === void 0 ? void 0 : _c.conteudo) || [])];
}
/** Campos {{chave}} que o modelo usa (corpo, cabeçalho e rodapé próprios), na ordem em que aparecem. */
function camposDoDoc(doc) {
    const out = new Set();
    const andar = (n) => {
        if (n.type === 'text' && typeof n.text === 'string')
            for (const m of n.text.matchAll(RE))
                if (!DA_PAGINA.has(m[1]))
                    out.add(m[1]);
        (n.content || []).forEach(andar);
    };
    partes(doc).forEach(andar);
    return [...out];
}
/** Troca {{chave}} pelos valores da linha; campo sem valor fica como está, para preencher à mão. */
function preencherDoc(doc, valores) {
    var _a, _b, _c;
    const troca = (t) => t.replace(RE, (m, k) => (valores[k] !== undefined ? valores[k] : m));
    const andar = (n) => (n.type === 'text' && typeof n.text === 'string' ? Object.assign(Object.assign({}, n), { text: troca(n.text) }) : n.content ? Object.assign(Object.assign({}, n), { content: n.content.map(andar) }) : n);
    const out = andar(doc);
    const l = (_a = doc === null || doc === void 0 ? void 0 : doc.attrs) === null || _a === void 0 ? void 0 : _a.layout;
    if (((_b = l === null || l === void 0 ? void 0 : l.cabecalho) === null || _b === void 0 ? void 0 : _b.conteudo) || ((_c = l === null || l === void 0 ? void 0 : l.rodape) === null || _c === void 0 ? void 0 : _c.conteudo)) {
        const f = (x) => ((x === null || x === void 0 ? void 0 : x.conteudo) ? Object.assign(Object.assign({}, x), { conteudo: x.conteudo.map(andar) }) : x);
        out.attrs = Object.assign(Object.assign({}, out.attrs), { layout: Object.assign(Object.assign({}, l), { cabecalho: f(l.cabecalho), rodape: f(l.rodape) }) });
    }
    return out;
}
/** O que falta em cada linha: campos do modelo sem valor. */
const camposEmFalta = (campos, valores) => campos.filter((c) => valores[c] === undefined);
exports.camposEmFalta = camposEmFalta;
/**
 * Nome do arquivo de cada linha: a coluna "arquivo" (ou "nome_do_arquivo"), senão o número do processo, senão o
 * nome, senão a ordem; sem caractere que o Windows recusa e sem repetir.
 */
function nomesDosArquivos(modelo, linhas, ext = 'docx') {
    const limpo = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80);
    const base = limpo(modelo) || 'documento';
    const usados = new Set();
    return linhas.map((l, i) => {
        const proprio = limpo(l.arquivo || l.nome_do_arquivo || '');
        const sufixo = limpo(l.numero || l.nome || '');
        let nome = proprio || (sufixo ? `${base} - ${sufixo}` : `${base} - ${String(i + 1).padStart(3, '0')}`);
        if (usados.has(nome.toLowerCase()))
            nome = `${nome} (${i + 1})`;
        usados.add(nome.toLowerCase());
        return `${nome}.${ext}`;
    });
}
//# sourceMappingURL=malaDireta.js.map