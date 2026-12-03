/**
 * Acervo do Laboratório (docs/LABORATORIO.md, etapa 3): regras puras, sem
 * Firestore nem Storage, testadas em test/labAcervo.test.js.
 *
 * Texto estruturado (canônico, JSON v2): páginas com blocos de título,
 * parágrafo ou tabela. Markdown e texto simples saem dele na hora.
 */

export class InvalidoAcervo extends Error {}

/** Tipos aceitos: extensão → mime. Áudio, vídeo e e-mail ficam fora nesta etapa. */
export const TIPOS_ACERVO: Record<string, string> = {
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
export const MIMES_ACERVO = new Set(Object.values(TIPOS_ACERVO));
export const MIME_ZIP = 'application/zip';

export const mimeDoNome = (nome: string): string => TIPOS_ACERVO[String(nome).split('.').pop()!.toLowerCase()] || '';

/** Categoria para o filtro da tela. */
export function categoria(mime: string): 'pdf' | 'texto' | 'planilha' | 'apresentacao' | 'imagem' | 'outro' {
    if (mime === 'application/pdf') return 'pdf';
    if (mime.startsWith('image/')) return 'imagem';
    if (/spreadsheet|ms-excel|text\/csv/.test(mime)) return 'planilha';
    if (/presentation/.test(mime)) return 'apresentacao';
    if (/word|opendocument\.text|rtf|text\//.test(mime)) return 'texto';
    return 'outro';
}

// ── Texto estruturado ───────────────────────────────────────────────────────

export interface Bloco { t: 'h' | 'p' | 'tabela'; texto: string; nivel?: number }
export interface TextoEstruturado { versao: 2; paginas: Array<{ n: number; blocos: Bloco[] }> }

export const textoVazio = (t: TextoEstruturado | null | undefined) => !t || t.paginas.every((p) => p.blocos.every((b) => !b.texto.trim()));

export function paraMarkdown(t: TextoEstruturado): string {
    return t.paginas.map((p) => `<!-- página ${p.n} -->\n\n${p.blocos.map((b) => (b.t === 'h' ? `${'#'.repeat(Math.min(6, b.nivel || 2))} ${b.texto}` : b.texto)).join('\n\n')}`).join('\n\n');
}

export const paraTexto = (t: TextoEstruturado): string => t.paginas.map((p) => p.blocos.map((b) => b.texto).join('\n\n')).join('\n\n\f\n\n');

/** Texto corrido em blocos (txt, md, csv, html já limpo): um parágrafo por linha em branco; "#" vira título. */
export function textoEmBlocos(s: string): TextoEstruturado {
    const blocos: Bloco[] = String(s || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => {
        const h = /^(#{1,6})\s+(.*)$/.exec(x);
        return h ? { t: 'h', texto: h[2].trim(), nivel: h[1].length } : { t: 'p', texto: x };
    });
    return { versao: 2, paginas: [{ n: 1, blocos }] };
}

/** RTF para texto: tira grupos de controle e palavras de controle. ponytail: sem tabelas nem acentos em \u negativos. */
export function rtfParaTexto(rtf: string): string {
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
export const normalizar = (s: string): string => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Palavras únicas de busca (3+ letras, sem palavras vazias), até `max`. */
export function termosDe(s: string, max = 3000): string[] {
    const out = new Set<string>();
    for (const w of normalizar(s).split(/[^a-z0-9]+/)) {
        if (w.length < 3 || w.length > 40 || PARADAS.has(w)) continue;
        out.add(w);
        if (out.size >= max) break;
    }
    return [...out];
}

/** Termos da consulta da pessoa (o mais longo primeiro: costuma ser o mais raro e vai à consulta do banco). */
export const termosDaBusca = (q: string): string[] => termosDe(q, 8).sort((a, b) => b.length - a.length);

/** Trecho do texto em volta da primeira ocorrência de um termo. */
export function trechoCom(texto: string, termos: string[], tam = 220): string {
    const n = normalizar(texto);
    let i = -1;
    for (const t of termos) { i = n.indexOf(t); if (i >= 0) break; }
    if (i < 0) return texto.slice(0, tam);
    const ini = Math.max(0, i - Math.floor(tam / 3));
    return `${ini > 0 ? '…' : ''}${texto.slice(ini, ini + tam).trim()}${ini + tam < texto.length ? '…' : ''}`;
}

// ── Metadados e acesso ──────────────────────────────────────────────────────

export type ModoAcesso = 'orgao' | 'pessoas' | 'restrito';
export interface Acesso { modo: ModoAcesso; uids: string[] }

export function acessoLimpo(v: any): Acesso {
    const modo: ModoAcesso = v?.modo === 'pessoas' || v?.modo === 'restrito' ? v.modo : 'orgao';
    const uids = modo === 'pessoas' && Array.isArray(v.uids) ? [...new Set(v.uids.filter((u: unknown): u is string => typeof u === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(u)))].slice(0, 200) as string[] : [];
    if (modo === 'pessoas' && !uids.length) throw new InvalidoAcervo('Escolha ao menos uma pessoa para o acesso.');
    return { modo, uids };
}

/** Quem vê o documento: curador vê tudo; quem enviou sempre vê; o resto conforme o acesso. */
export function podeVer(doc: { acesso?: Acesso; enviado_por_uid?: string }, p: { uid: string; curador: boolean }): boolean {
    if (p.curador || doc.enviado_por_uid === p.uid) return true;
    const a = doc.acesso || { modo: 'orgao', uids: [] };
    if (a.modo === 'orgao') return true;
    if (a.modo === 'pessoas') return a.uids.includes(p.uid);
    return false;
}

/** Etiquetas: texto curto, sem repetir, até 20. */
/**
 * E6: banco de teses. Uma tese é um documento de texto do acervo (coleção "Teses"): a busca, a citação, o acesso e a
 * lixeira são os do acervo. Aqui só a limpeza do que a pessoa escreve.
 */
export const NOME_COLECAO_TESES = 'Teses';
export const ETIQUETA_TESE = 'tese';
export const MAX_TESE = 12_000;
export function teseLimpa(tituloBruto: unknown, textoBruto: unknown): { titulo: string; nome_arquivo: string; md: string } {
    // eslint-disable-next-line no-control-regex
    const semControle = (v: unknown) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const titulo = semControle(tituloBruto).replace(/\s+/g, ' ').trim().slice(0, 200);
    const texto = semControle(textoBruto).replace(/\r\n?/g, '\n').trim();
    if (titulo.length < 5) throw new InvalidoAcervo('Dê um título à tese (ao menos 5 letras).');
    if (texto.length < 40) throw new InvalidoAcervo('O texto da tese está curto demais para ser reaproveitado.');
    if (texto.length > MAX_TESE) throw new InvalidoAcervo(`A tese passa de ${MAX_TESE.toLocaleString('pt-BR')} caracteres. Guarde só o entendimento, não a peça inteira.`);
    return { titulo, nome_arquivo: `${titulo.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.md`, md: `# ${titulo}\n\n${texto}\n` };
}

export const etiquetasLimpas = (v: unknown): string[] =>
    Array.isArray(v) ? [...new Set(v.map((x) => String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean))].slice(0, 20) : [];

export const idsLimpos = (v: unknown, max = 20): string[] =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, max) : [];

export function dataLimpa(v: unknown): string | null {
    const s = String(v ?? '').trim();
    if (!s) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new InvalidoAcervo('Data do documento inválida.');
    return s;
}

export interface ConfigAcervo { max_mb: number; acesso_padrao: ModoAcesso; lixeira_dias: number }
export const CONFIG_ACERVO_PADRAO: ConfigAcervo = { max_mb: 50, acesso_padrao: 'orgao', lixeira_dias: 30 };

export function configAcervo(v: any): ConfigAcervo {
    const mb = Math.round(Number(v?.max_mb));
    const dias = Math.round(Number(v?.lixeira_dias));
    return {
        max_mb: mb >= 1 && mb <= 50 ? mb : 50,
        acesso_padrao: v?.acesso_padrao === 'restrito' ? 'restrito' : 'orgao',
        lixeira_dias: dias >= 1 && dias <= 365 ? dias : 30,
    };
}

/** Na lixeira há mais do que o prazo: sai de vez. */
export const lixeiraVencida = (excluidoEm: Date | null, dias: number, agora = new Date()): boolean =>
    !!excluidoEm && agora.getTime() - excluidoEm.getTime() > dias * 86_400_000;

/** Nome seguro para baixar (sem barras nem controle). */
export const nomeSeguro = (s: string): string => String(s || 'documento').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150) || 'documento';
