/**
 * Extração de texto no próprio computador (modo acervo do Conector de PC).
 * Usa o MESMO extrator do servidor (functions-v2/src/laboratorio/extrair.ts),
 * empacotado pelo build.mjs. O pdfjs vai junto e é entregue ao extrator por
 * globalThis.__sigoPdfjs (o servidor o carrega por import dinâmico).
 */
import './antes';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { extrairTexto } from '../../functions-v2/src/laboratorio/extrair';
import { mimeDoNome, paraTexto, textoVazio } from '../../functions-v2/src/shared/labAcervo';

(globalThis as any).pdfjsWorker = pdfjsWorker;
(globalThis as any).__sigoPdfjs = pdfjs;

export { mimeDoNome, paraTexto, textoVazio };

/** Texto estruturado do arquivo, ou null quando o tipo não tem texto (imagem, PDF digitalizado sem camada de texto). */
export async function extrair(buf: Buffer, nome: string) {
    const mime = mimeDoNome(nome);
    if (!mime) return null;
    const t = await extrairTexto(buf, mime);
    return t && !textoVazio(t) ? t : null;
}
