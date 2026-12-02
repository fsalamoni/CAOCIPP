import type { No } from '../shared/documento';
import { Bloco, TextoEstruturado, paraTexto, rtfParaTexto, textoEmBlocos } from '../shared/labAcervo';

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
const MIME_PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

const textoDoNo = (n: No): string => (n.text || '') + (n.content || []).map(textoDoNo).join(n.type === 'tableRow' ? ' | ' : '');

/** Árvore do editor (Word, LibreOffice) em blocos. */
export function blocosDoDoc(doc: No): Bloco[] {
    const out: Bloco[] = [];
    const visitar = (n: No) => {
        if (n.type === 'heading') { out.push({ t: 'h', texto: textoDoNo(n).trim(), nivel: Number(n.attrs?.level) || 2 }); return; }
        if (n.type === 'paragraph') { const t = textoDoNo(n).trim(); if (t) out.push({ t: 'p', texto: t }); return; }
        if (n.type === 'table') { out.push({ t: 'tabela', texto: (n.content || []).map((r) => (r.content || []).map((c) => textoDoNo(c).trim().replace(/\s+/g, ' ')).join(' | ')).join('\n') }); return; }
        (n.content || []).forEach(visitar);
    };
    visitar(doc);
    return out.filter((b) => b.texto);
}

async function dePdf(buf: Buffer): Promise<TextoEstruturado> {
    const { linhasPdf } = require('../secretaria/importarModelo') as typeof import('../secretaria/importarModelo');
    const { paginas } = await linhasPdf(buf, MAX_PAGINAS_PDF);
    return { versao: 2, paginas: paginas.map((ls, i) => ({ n: i + 1, blocos: ls.length ? [{ t: 'p' as const, texto: ls.map((l) => l.texto).join('\n') }] : [] })) };
}

function dePlanilha(buf: Buffer): TextoEstruturado {
    const XLSX = require('xlsx') as typeof import('xlsx');
    const wb = XLSX.read(buf, { type: 'buffer', cellDates: true, sheetRows: 5000 });
    return {
        versao: 2,
        paginas: wb.SheetNames.slice(0, 50).map((nome, i) => {
            const linhas = XLSX.utils.sheet_to_csv(wb.Sheets[nome], { FS: ' | ', blankrows: false }).split('\n').filter((l) => l.replace(/[\s|]/g, ''));
            return { n: i + 1, blocos: [{ t: 'h' as const, texto: nome, nivel: 2 }, ...(linhas.length ? [{ t: 'tabela' as const, texto: linhas.join('\n') }] : [])] };
        }),
    };
}

async function deApresentacao(buf: Buffer): Promise<TextoEstruturado> {
    const { abrirZip } = require('../secretaria/conversaoComum') as typeof import('../secretaria/conversaoComum');
    const zip = await abrirZip(buf);
    const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1])).slice(0, MAX_SLIDES);
    const paginas = [];
    for (const [i, nome] of slides.entries()) {
        const xml = await zip.file(nome)!.async('string');
        // Cada <a:p> é um parágrafo; o texto fica nos <a:t>.
        const paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) || [])
            .map((p) => (p.match(/<a:t>([^<]*)<\/a:t>/g) || []).map((t) => t.slice(5, -6)).join(''))
            .map((t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim())
            .filter(Boolean);
        paginas.push({ n: i + 1, blocos: paras.map((t, j) => (j === 0 ? { t: 'h' as const, texto: t, nivel: 2 } : { t: 'p' as const, texto: t })) });
    }
    return { versao: 2, paginas };
}

function deHtml(buf: Buffer): TextoEstruturado {
    const { parse } = require('node-html-parser') as typeof import('node-html-parser');
    const raiz = parse(buf.toString('utf8'));
    raiz.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
    return textoEmBlocos(raiz.structuredText.replace(/\n/g, '\n\n'));
}

/**
 * Texto estruturado do arquivo, ou null quando não há o que extrair sem IA
 * (imagem). Lança quando o arquivo não abre (corrompido, protegido).
 */
export async function extrairTexto(buf: Buffer, mime: string): Promise<TextoEstruturado | null> {
    if (mime.startsWith('image/')) return null;
    if (mime === 'application/pdf') return dePdf(buf);
    if (PLANILHAS.has(mime)) return dePlanilha(buf);
    if (mime === MIME_PPTX) return deApresentacao(buf);
    if (mime === 'text/html') return deHtml(buf);
    if (mime === 'application/rtf') return textoEmBlocos(rtfParaTexto(buf.toString('latin1')));
    if (mime === 'text/csv') return dePlanilha(buf);
    if (mime.startsWith('text/')) return textoEmBlocos(buf.toString('utf8'));
    if (mime === MIME_DOCX || mime === MIME_ODT || mime === MIME_DOC) {
        const { officeParaDoc } = require('../secretaria/conversao') as typeof import('../secretaria/conversao');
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
export async function leituraDe(buf: Buffer, mime: string, titulo: string, texto: TextoEstruturado | null): Promise<Uint8Array | null> {
    const { versaoDeLeitura } = require('../secretaria/autos') as typeof import('../secretaria/autos');
    const nativos = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain', MIME_DOCX, MIME_ODT, MIME_DOC, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    if (mime === 'application/pdf') return null;
    if (nativos.has(mime)) return versaoDeLeitura(buf, { mime, titulo });
    if (mime.startsWith('image/')) {
        const sharp = require('sharp') as typeof import('sharp').default;
        const jpeg = await sharp(buf, { failOn: 'none' }).rotate().jpeg({ quality: 90 }).toBuffer();
        return versaoDeLeitura(jpeg, { mime: 'image/jpeg', titulo });
    }
    if (!texto) return null;
    const { renderizarDocumento, textoParaDoc } = require('../secretaria/pdfDocumento') as typeof import('../secretaria/pdfDocumento');
    return (await renderizarDocumento(textoParaDoc(paraTexto(texto).replace(/\f/g, '')), {}, { semCabecalho: true })).buffer;
}
