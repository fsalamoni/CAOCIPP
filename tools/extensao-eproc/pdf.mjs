// Documento fora da tela da extensão: tira o texto de um PDF com o pdf.js, aqui no computador.
// Agrupa as linhas e monta o texto do MESMO jeito do servidor e do Conector de PC (shared/pdfLinhas,
// shared/labAcervo), para que o mesmo documento dê o mesmo texto. Sem OCR: PDF digitalizado volta vazio.
import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
import { estruturaDoPdf, linhasDaPagina } from '../../functions-v2/src/shared/pdfLinhas';
import { paraTexto, textoVazio } from '../../functions-v2/src/shared/labAcervo';

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.mjs');
const MAX_PAGINAS = 1000;

async function texto(base64, max = MAX_PAGINAS) {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
    try {
        const paginas = [];
        for (let i = 1; i <= Math.min(doc.numPages, max, MAX_PAGINAS); i++) {
            const pg = await doc.getPage(i);
            paginas.push(linhasDaPagina((await pg.getTextContent()).items));
        }
        const t = estruturaDoPdf(paginas);
        return textoVazio(t) ? null : paraTexto(t);
    } finally {
        await doc.destroy();
    }
}

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
    if (msg?.alvo !== 'pdf') return false;
    // PDF que não abre conta como sem texto (como no Conector): o júri fica "documento ilegível".
    texto(String(msg.base64 || ''), Number(msg.maxPaginas) > 0 ? Number(msg.maxPaginas) : MAX_PAGINAS).then((t) => responder({ texto: t }), () => responder({ texto: null }));
    return true;
});
