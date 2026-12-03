"use strict";
/**
 * Acervo do Laboratório (docs/LABORATORIO.md, etapa 3): regras puras, sem
 * Firestore nem Storage, testadas em test/labAcervo.test.js.
 *
 * Texto estruturado (canônico, JSON v2): páginas com blocos de título,
 * parágrafo ou tabela. Markdown e texto simples saem dele na hora.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.nomeSeguro = exports.lixeiraVencida = exports.CONFIG_ACERVO_PADRAO = exports.idsLimpos = exports.etiquetasLimpas = exports.MAX_TESE = exports.ETIQUETA_TESE = exports.NOME_COLECAO_TESES = exports.termosDaBusca = exports.normalizar = exports.paraTexto = exports.textoVazio = exports.mimeDoNome = exports.MIME_ZIP = exports.MIMES_ACERVO = exports.TIPOS_ACERVO = exports.InvalidoAcervo = void 0;
exports.categoria = categoria;
exports.paraMarkdown = paraMarkdown;
exports.textoEmBlocos = textoEmBlocos;
exports.rtfParaTexto = rtfParaTexto;
exports.termosDe = termosDe;
exports.trechoCom = trechoCom;
exports.acessoLimpo = acessoLimpo;
exports.podeVer = podeVer;
exports.teseLimpa = teseLimpa;
exports.dataLimpa = dataLimpa;
exports.configAcervo = configAcervo;
class InvalidoAcervo extends Error {
}
exports.InvalidoAcervo = InvalidoAcervo;
/** Tipos aceitos: extensão → mime. Áudio, vídeo e e-mail ficam fora nesta etapa. */
exports.TIPOS_ACERVO = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    odt: 'application/vnd.oasis.opendocument.text',
    rtf: 'application/rtf',
    txt: 'text/plain',
    md: 'text/markdown',
    html: 'text/html',
    htm: 'text/html',
    csv: 'text/csv',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    ods: 'application/vnd.oasis.opendocument.spreadsheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    heic: 'image/heic',
    zip: 'application/zip',
};
exports.MIMES_ACERVO = new Set(Object.values(exports.TIPOS_ACERVO));
exports.MIME_ZIP = 'application/zip';
const mimeDoNome = (nome) => exports.TIPOS_ACERVO[String(nome).split('.').pop().toLowerCase()] || '';
exports.mimeDoNome = mimeDoNome;
/** Categoria para o filtro da tela. */
function categoria(mime) {
    if (mime === 'application/pdf')
        return 'pdf';
    if (mime.startsWith('image/'))
        return 'imagem';
    if (/spreadsheet|ms-excel|text\/csv/.test(mime))
        return 'planilha';
    if (/presentation/.test(mime))
        return 'apresentacao';
    if (/word|opendocument\.text|rtf|text\//.test(mime))
        return 'texto';
    return 'outro';
}
const textoVazio = (t) => !t || t.paginas.every((p) => p.blocos.every((b) => !b.texto.trim()));
exports.textoVazio = textoVazio;
function paraMarkdown(t) {
    return t.paginas.map((p) => `<!-- página ${p.n} -->\n\n${p.blocos.map((b) => (b.t === 'h' ? `${'#'.repeat(Math.min(6, b.nivel || 2))} ${b.texto}` : b.texto)).join('\n\n')}`).join('\n\n');
}
const paraTexto = (t) => t.paginas.map((p) => p.blocos.map((b) => b.texto).join('\n\n')).join('\n\n\f\n\n');
exports.paraTexto = paraTexto;
/** Texto corrido em blocos (txt, md, csv, html já limpo): um parágrafo por linha em branco; "#" vira título. */
function textoEmBlocos(s) {
    const blocos = String(s || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => {
        const h = /^(#{1,6})\s+(.*)$/.exec(x);
        return h ? { t: 'h', texto: h[2].trim(), nivel: h[1].length } : { t: 'p', texto: x };
    });
    return { versao: 2, paginas: [{ n: 1, blocos }] };
}
/** RTF para texto: tira grupos de controle e palavras de controle. ponytail: sem tabelas nem acentos em \u negativos. */
function rtfParaTexto(rtf) {
    return rtf
        .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
        .replace(/\{\\\*[^{}]*\}/g, '')
        .replace(/\\par[d]?\b ?/g, '\n\n')
        .replace(/\\line ?/g, '\n')
        .replace(/\\[a-z]+-?\d* ?/gi, '')
        .replace(/[{}]/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
// ── Busca por palavras ──────────────────────────────────────────────────────
const PARADAS = new Set('a o e de da do das dos em no na nos nas um uma para por com sem que se ao aos as os ou the and of to in'.split(' '));
/** Minúsculas, sem acento, só letras e números. */
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
exports.normalizar = normalizar;
/** Palavras únicas de busca (3+ letras, sem palavras vazias), até `max`. */
function termosDe(s, max = 3000) {
    const out = new Set();
    for (const w of (0, exports.normalizar)(s).split(/[^a-z0-9]+/)) {
        if (w.length < 3 || w.length > 40 || PARADAS.has(w))
            continue;
        out.add(w);
        if (out.size >= max)
            break;
    }
    return [...out];
}
/** Termos da consulta da pessoa (o mais longo primeiro: costuma ser o mais raro e vai à consulta do banco). */
const termosDaBusca = (q) => termosDe(q, 8).sort((a, b) => b.length - a.length);
exports.termosDaBusca = termosDaBusca;
/** Trecho do texto em volta da primeira ocorrência de um termo. */
function trechoCom(texto, termos, tam = 220) {
    const n = (0, exports.normalizar)(texto);
    let i = -1;
    for (const t of termos) {
        i = n.indexOf(t);
        if (i >= 0)
            break;
    }
    if (i < 0)
        return texto.slice(0, tam);
    const ini = Math.max(0, i - Math.floor(tam / 3));
    return `${ini > 0 ? '…' : ''}${texto.slice(ini, ini + tam).trim()}${ini + tam < texto.length ? '…' : ''}`;
}
function acessoLimpo(v) {
    const modo = (v === null || v === void 0 ? void 0 : v.modo) === 'pessoas' || (v === null || v === void 0 ? void 0 : v.modo) === 'restrito' ? v.modo : 'orgao';
    const uids = modo === 'pessoas' && Array.isArray(v.uids) ? [...new Set(v.uids.filter((u) => typeof u === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(u)))].slice(0, 200) : [];
    if (modo === 'pessoas' && !uids.length)
        throw new InvalidoAcervo('Escolha ao menos uma pessoa para o acesso.');
    return { modo, uids };
}
/** Quem vê o documento: curador vê tudo; quem enviou sempre vê; o resto conforme o acesso. */
function podeVer(doc, p) {
    if (p.curador || doc.enviado_por_uid === p.uid)
        return true;
    const a = doc.acesso || { modo: 'orgao', uids: [] };
    if (a.modo === 'orgao')
        return true;
    if (a.modo === 'pessoas')
        return a.uids.includes(p.uid);
    return false;
}
/** Etiquetas: texto curto, sem repetir, até 20. */
/**
 * E6: banco de teses. Uma tese é um documento de texto do acervo (coleção "Teses"): a busca, a citação, o acesso e a
 * lixeira são os do acervo. Aqui só a limpeza do que a pessoa escreve.
 */
exports.NOME_COLECAO_TESES = 'Teses';
exports.ETIQUETA_TESE = 'tese';
exports.MAX_TESE = 12000;
function teseLimpa(tituloBruto, textoBruto) {
    // eslint-disable-next-line no-control-regex
    const semControle = (v) => String(v !== null && v !== void 0 ? v : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const titulo = semControle(tituloBruto).replace(/\s+/g, ' ').trim().slice(0, 200);
    const texto = semControle(textoBruto).replace(/\r\n?/g, '\n').trim();
    if (titulo.length < 5)
        throw new InvalidoAcervo('Dê um título à tese (ao menos 5 letras).');
    if (texto.length < 40)
        throw new InvalidoAcervo('O texto da tese está curto demais para ser reaproveitado.');
    if (texto.length > exports.MAX_TESE)
        throw new InvalidoAcervo(`A tese passa de ${exports.MAX_TESE.toLocaleString('pt-BR')} caracteres. Guarde só o entendimento, não a peça inteira.`);
    return { titulo, nome_arquivo: `${titulo.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.md`, md: `# ${titulo}\n\n${texto}\n` };
}
const etiquetasLimpas = (v) => Array.isArray(v) ? [...new Set(v.map((x) => String(x !== null && x !== void 0 ? x : '').trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean))].slice(0, 20) : [];
exports.etiquetasLimpas = etiquetasLimpas;
const idsLimpos = (v, max = 20) => Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, max) : [];
exports.idsLimpos = idsLimpos;
function dataLimpa(v) {
    const s = String(v !== null && v !== void 0 ? v : '').trim();
    if (!s)
        return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)))
        throw new InvalidoAcervo('Data do documento inválida.');
    return s;
}
exports.CONFIG_ACERVO_PADRAO = { max_mb: 50, acesso_padrao: 'orgao', lixeira_dias: 30 };
function configAcervo(v) {
    const mb = Math.round(Number(v === null || v === void 0 ? void 0 : v.max_mb));
    const dias = Math.round(Number(v === null || v === void 0 ? void 0 : v.lixeira_dias));
    return {
        max_mb: mb >= 1 && mb <= 50 ? mb : 50,
        acesso_padrao: (v === null || v === void 0 ? void 0 : v.acesso_padrao) === 'restrito' ? 'restrito' : 'orgao',
        lixeira_dias: dias >= 1 && dias <= 365 ? dias : 30,
    };
}
/** Na lixeira há mais do que o prazo: sai de vez. */
const lixeiraVencida = (excluidoEm, dias, agora = new Date()) => !!excluidoEm && agora.getTime() - excluidoEm.getTime() > dias * 86400000;
exports.lixeiraVencida = lixeiraVencida;
/** Nome seguro para baixar (sem barras nem controle). */
const nomeSeguro = (s) => String(s || 'documento').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150) || 'documento';
exports.nomeSeguro = nomeSeguro;
//# sourceMappingURL=labAcervo.js.map