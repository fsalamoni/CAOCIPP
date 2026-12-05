"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.blocosDoDoc = blocosDoDoc;
exports.extrairTexto = extrairTexto;
exports.leituraDe = leituraDe;
const labAcervo_1 = require("../shared/labAcervo");
/**
 * Acervo do Laboratório (etapa 3): texto estruturado (JSON v2) e versão de
 * leitura em PDF de um arquivo enviado. Sem IA: imagem fica sem texto até o
 * órgão configurar um modelo de leitura de imagem (D2, "se não estiver
 * configurado, não tem").
 */
const MAX_PAGINAS_PDF = 1000;
const MAX_SLIDES = 300;
const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MIME_ODT = 'application/vnd.oasis.opendocument.text';
const MIME_DOC = 'application/msword';
const PLANILHAS = new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.oasis.opendocument.spreadsheet',
]);
const MIME_MSG = 'application/vnd.ms-outlook';
const MIME_PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const textoDoNo = (n) => (n.text || '') + (n.content || []).map(textoDoNo).join(n.type === 'tableRow' ? ' | ' : '');
const itensDaLista = (n, nivel) => (n.content || []).flatMap((li, i) => {
    const linhas = [];
    for (const f of li.content || []) {
        if (f.type === 'bulletList' || f.type === 'orderedList')
            linhas.push(...itensDaLista(f, nivel + 1));
        else {
            const t = textoDoNo(f).trim().replace(/\s*\n\s*/g, ' ');
            if (t)
                linhas.push(`${'  '.repeat(nivel)}${linhas.length ? '  ' : n.type === 'orderedList' ? `${i + 1}. ` : '- '}${t}`);
        }
    }
    return linhas;
});
/** Árvore do editor (Word, LibreOffice) em blocos. */
function blocosDoDoc(doc) {
    const out = [];
    const visitar = (n) => {
        var _a;
        if (n.type === 'heading') {
            out.push({ t: 'h', texto: textoDoNo(n).trim(), nivel: Number((_a = n.attrs) === null || _a === void 0 ? void 0 : _a.level) || 2 });
            return;
        }
        if (n.type === 'paragraph') {
            const t = textoDoNo(n).trim();
            if (t)
                out.push({ t: 'p', texto: t });
            return;
        }
        // 6.77: a lista fica como lista (um item por linha, com marcador), não como parágrafos soltos.
        if (n.type === 'bulletList' || n.type === 'orderedList') {
            const l = itensDaLista(n, 0);
            if (l.length)
                out.push({ t: 'p', texto: l.join('\n'), lista: true });
            return;
        }
        if (n.type === 'table') {
            out.push({ t: 'tabela', texto: (n.content || []).map((r) => (r.content || []).map((c) => textoDoNo(c).trim().replace(/\s+/g, ' ')).join(' | ')).join('\n') });
            return;
        }
        (n.content || []).forEach(visitar);
    };
    visitar(doc);
    return out.filter((b) => b.texto);
}
async function dePdf(buf) {
    const { linhasPdf } = require('../secretaria/importarModelo');
    const { paginas } = await linhasPdf(buf, MAX_PAGINAS_PDF);
    return { versao: 2, paginas: paginas.map((ls, i) => ({ n: i + 1, blocos: ls.length ? [{ t: 'p', texto: ls.map((l) => l.texto).join('\n') }] : [] })) };
}
function dePlanilha(buf) {
    const XLSX = require('xlsx');
    const wb = XLSX.read(buf, { type: 'buffer', cellDates: true, sheetRows: 5000 });
    return {
        versao: 2,
        paginas: wb.SheetNames.slice(0, 50).map((nome, i) => {
            const linhas = XLSX.utils.sheet_to_csv(wb.Sheets[nome], { FS: ' | ', blankrows: false }).split('\n').filter((l) => l.replace(/[\s|]/g, ''));
            return { n: i + 1, blocos: [{ t: 'h', texto: nome, nivel: 2 }, ...(linhas.length ? [{ t: 'tabela', texto: linhas.join('\n') }] : [])] };
        }),
    };
}
async function deApresentacao(buf) {
    const { abrirZip } = require('../secretaria/conversaoComum');
    const zip = await abrirZip(buf);
    const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1])).slice(0, MAX_SLIDES);
    const paginas = [];
    for (const [i, nome] of slides.entries()) {
        const xml = await zip.file(nome).async('string');
        // Cada <a:p> é um parágrafo; o texto fica nos <a:t>.
        const paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) || [])
            .map((p) => (p.match(/<a:t>([^<]*)<\/a:t>/g) || []).map((t) => t.slice(5, -6)).join(''))
            .map((t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim())
            .filter(Boolean);
        paginas.push({ n: i + 1, blocos: paras.map((t, j) => (j === 0 ? { t: 'h', texto: t, nivel: 2 } : { t: 'p', texto: t })) });
    }
    return { versao: 2, paginas };
}
function deHtml(buf) {
    const { parse } = require('node-html-parser');
    const raiz = parse(buf.toString('utf8'));
    raiz.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
    return (0, labAcervo_1.textoEmBlocos)(raiz.structuredText.replace(/\n/g, '\n\n'));
}
/** 6.77: e-mail (.eml e .msg do Outlook): assunto como título, cabeçalho, corpo; dos anexos, só os nomes. */
function deEmail(buf, mime) {
    const E = require('../shared/labEmail');
    let e;
    if (mime === MIME_MSG) {
        const XLSX = require('xlsx');
        const cfb = XLSX.CFB.read(buf, { type: 'buffer' });
        const fluxos = new Map();
        // Só a mensagem principal e os nomes dos anexos; mensagem anexada dentro de outra fica de fora.
        cfb.FullPaths.forEach((caminho, i) => {
            var _a;
            const rel = caminho.split('/').slice(1).join('/');
            const c = (_a = cfb.FileIndex[i]) === null || _a === void 0 ? void 0 : _a.content;
            if (rel && (c === null || c === void 0 ? void 0 : c.length) && rel.split('/').length <= 2)
                fluxos.set(rel, Buffer.from(c));
        });
        e = E.lerMsg(fluxos);
    }
    else
        e = E.lerEml(buf);
    const corpo = e.texto.trim() ? (0, labAcervo_1.textoEmBlocos)(e.texto).paginas[0].blocos : e.html ? deHtml(Buffer.from(e.html, 'utf8')).paginas[0].blocos : [];
    const cab = E.linhasDoEmail(e);
    return { versao: 2, paginas: [{ n: 1, blocos: [...(e.assunto ? [{ t: 'h', texto: e.assunto, nivel: 1 }] : []), ...(cab.length ? [{ t: 'p', texto: cab.join('\n'), lista: true }] : []), ...corpo] }] };
}
/**
 * Texto estruturado do arquivo, ou null quando não há o que extrair sem IA
 * (imagem). Lança quando o arquivo não abre (corrompido, protegido).
 */
async function extrairTexto(buf, mime) {
    if (mime.startsWith('image/'))
        return null;
    if (mime === 'application/pdf')
        return dePdf(buf);
    if (PLANILHAS.has(mime))
        return dePlanilha(buf);
    if (mime === MIME_PPTX)
        return deApresentacao(buf);
    if (mime === 'text/html')
        return deHtml(buf);
    if (mime === 'application/rtf')
        return (0, labAcervo_1.textoEmBlocos)((0, labAcervo_1.rtfParaTexto)(buf.toString('latin1')));
    if (mime === 'text/csv')
        return dePlanilha(buf);
    if (mime === 'message/rfc822' || mime === MIME_MSG)
        return deEmail(buf, mime);
    if (mime.startsWith('text/'))
        return (0, labAcervo_1.textoEmBlocos)(buf.toString('utf8'));
    if (mime === MIME_DOCX || mime === MIME_ODT || mime === MIME_DOC) {
        const { officeParaDoc } = require('../secretaria/conversao');
        const doc = await officeParaDoc(buf, mime);
        return { versao: 2, paginas: [{ n: 1, blocos: doc ? blocosDoDoc(doc) : [] }] };
    }
    return null;
}
/**
 * Versão de leitura em PDF para o visor. null = o original já serve (PDF) ou
 * não há como mostrar. PDF, Word, xlsx, txt, png e jpeg usam a mesma
 * conversão do Processo Eletrônico; imagem de outro tipo vira JPEG antes; o
 * resto (planilha antiga, apresentação, HTML, RTF, Markdown) vira PDF do texto extraído.
 */
async function leituraDe(buf, mime, titulo, texto) {
    const { versaoDeLeitura } = require('../secretaria/autos');
    const nativos = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain', MIME_DOCX, MIME_ODT, MIME_DOC, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    if (mime === 'application/pdf')
        return null;
    if (nativos.has(mime))
        return versaoDeLeitura(buf, { mime, titulo });
    if (mime.startsWith('image/')) {
        const sharp = require('sharp');
        const jpeg = await sharp(buf, { failOn: 'none' }).rotate().jpeg({ quality: 90 }).toBuffer();
        return versaoDeLeitura(jpeg, { mime: 'image/jpeg', titulo });
    }
    if (!texto)
        return null;
    const { renderizarDocumento, textoParaDoc } = require('../secretaria/pdfDocumento');
    return (await renderizarDocumento(textoParaDoc((0, labAcervo_1.paraTexto)(texto).replace(/\f/g, '')), {}, { semCabecalho: true })).buffer;
}
//# sourceMappingURL=extrair.js.map