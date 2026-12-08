// ============================================================================
// Serviços de documento no Cloud Run (docs/SERVICOS_DOCUMENTOS.md)
// ----------------------------------------------------------------------------
// Três serviços privados, implantados pelo workflow "Serviços de documento":
//   conversao    → Gotenberg (LibreOffice): Word/planilha/apresentação em PDF fiel
//   ocr          → OCRmyPDF (Tesseract, português): texto em PDF digitalizado
//   languagetool → revisão de ortografia e gramática em pt-BR
//   ia_local     → nomes (NER) e vetores e5, sem IA externa
//   legislacao   → busca por artigo nas leis (workflow "Legislação", docs/LEGISLACAO.md)
// O workflow grava os endereços em platformConfig/servicosDocumento. Sem o
// endereço, cada uso cai no caminho de antes (nada quebra). Variáveis
// SIGO_SERVICO_<NOME> valem por cima (emulador e testes).
// Chamada autenticada com o token de identidade da conta das Functions
// (servidor de metadados do Google); em http://localhost vai sem token.
// ============================================================================
import * as admin from './admin';
import { registrarNomes, type Pseudonimos } from './labSeguranca';

export type Servico = 'conversao' | 'ocr' | 'languagetool' | 'ia_local' | 'legislacao';
export const DOC_SERVICOS = 'servicosDocumento';

let cache: { em: number; urls: Partial<Record<Servico, string>> } | null = null;
const VALIDADE = 5 * 60 * 1000;

/** Só https de *.run.app, ou http local (emulador). Qualquer outra coisa é ignorada. */
export function urlValida(v: unknown): string | null {
    const s = String(v || '').trim().replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.run\.app$/.test(s) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(s) ? s : null;
}

export async function urlDoServico(nome: Servico): Promise<string | null> {
    const env = urlValida(process.env[`SIGO_SERVICO_${nome.toUpperCase()}`]);
    if (env) return env;
    if (!cache || Date.now() - cache.em > VALIDADE) {
        let urls: Partial<Record<Servico, string>> = {};
        try {
            const d = (await admin.firestore().collection('platformConfig').doc(DOC_SERVICOS).get()).data() || {};
            urls = d.urls || {};
        } catch (e) { console.warn('[servicos] endereços não lidos', e); }
        cache = { em: Date.now(), urls };
    }
    return urlValida(cache.urls[nome]);
}

export function _limparCache() { cache = null; }

async function tokenPara(url: string): Promise<string | null> {
    if (url.startsWith('http://')) return null;
    const r = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(url)}`, {
        headers: { 'Metadata-Flavor': 'Google' },
    });
    if (!r.ok) throw new Error(`token de identidade: HTTP ${r.status}`);
    return r.text();
}

/** POST ao serviço. Lança em erro de rede ou HTTP fora de 2xx (quem chama decide o caminho de reserva). */
export async function chamarServico(nome: Servico, caminho: string, init: { body: BodyInit; headers?: Record<string, string>; tempoMs?: number }): Promise<Response> {
    const url = await urlDoServico(nome);
    if (!url) throw new Error(`serviço ${nome} não configurado`);
    const token = await tokenPara(url);
    const r = await fetch(`${url}${caminho}`, {
        method: 'POST',
        body: init.body,
        headers: { ...(init.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(init.tempoMs ?? 120_000),
    });
    if (!r.ok) throw new Error(`serviço ${nome}: HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 300)}`);
    return r;
}

const EXT: Record<string, string> = {
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/msword': 'doc',
    'application/vnd.oasis.opendocument.text': 'odt',
};

/** Word, planilha e ODT em PDF pelo LibreOffice do Gotenberg; null se o serviço não existe ou falhou. */
export async function pdfPelaConversao(buf: Buffer, mime: string): Promise<Uint8Array | null> {
    const ext = EXT[mime];
    if (!ext || !(await urlDoServico('conversao'))) return null;
    try {
        const f = new FormData();
        f.append('files', new Blob([new Uint8Array(buf)], { type: mime }), `documento.${ext}`);
        const r = await chamarServico('conversao', '/forms/libreoffice/convert', { body: f, tempoMs: 120_000 });
        return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
        console.warn('[servicos] conversão falhou; segue a conversão própria', e);
        return null;
    }
}

/** O PDF com camada de texto (OCR em português); null se o serviço não existe ou falhou. */
export async function pdfComOcr(buf: Buffer): Promise<Uint8Array | null> {
    if (!(await urlDoServico('ocr'))) return null;
    try {
        const r = await chamarServico('ocr', '/ocr', { body: new Uint8Array(buf), headers: { 'Content-Type': 'application/pdf' }, tempoMs: 300_000 });
        return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
        console.warn('[servicos] OCR falhou', e);
        return null;
    }
}

export interface Apontamento { inicio: number; tamanho: number; mensagem: string; sugestoes: string[]; regra: string; tipo: string }

/** O que o LanguageTool devolve, só com o que a tela usa (até 5 sugestões por apontamento). */
export function apontamentosDe(r: { matches?: Array<Record<string, any>> }): Apontamento[] {
    return (r.matches || []).map((m) => ({
        inicio: Number(m.offset) || 0,
        tamanho: Number(m.length) || 0,
        mensagem: String(m.message || '').slice(0, 300),
        sugestoes: (m.replacements || []).slice(0, 5).map((x: { value?: unknown }) => String(x.value ?? '')).filter((x: string) => x.length <= 200),
        regra: String(m.rule?.id || ''),
        tipo: String(m.rule?.issueType || ''),
    })).filter((a) => a.tamanho > 0);
}

/** Revisão de ortografia e gramática (pt-BR). Lança se o serviço falhar. */
export async function revisarComLanguageTool(texto: string): Promise<Apontamento[]> {
    const corpo = new URLSearchParams({ language: 'pt-BR', text: texto, level: 'default' });
    const r = await chamarServico('languagetool', '/v2/check', { body: corpo, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, tempoMs: 60_000 });
    return apontamentosDe(await r.json() as { matches?: Array<Record<string, any>> });
}

// ---- IA local (servicos/ia-local): nomes para a pseudonimização e vetores e5-small.

const MAX_NOMES = 150_000;

/**
 * Com a IA local no ar, acha nomes de pessoas e endereços nos textos e os registra no mapa da
 * pseudonimização (o pseudonimizar troca depois). Cada texto vai uma vez por turno. Falha do
 * serviço não trava a resposta: fica a troca de CPF, CNPJ, e-mail e telefone.
 */
export async function aprenderNomes(p: Pseudonimos | null, textos: string[]): Promise<void> {
    if (!p) return;
    const novos = [...new Set(textos.map((t) => String(t || '')).filter((t) => t.trim() && !p.lidos.has(t)))];
    if (!novos.length || !(await urlDoServico('ia_local'))) return;
    novos.forEach((t) => p.lidos.add(t));
    let lote = '';
    const lotes: string[] = [];
    for (const t of novos) {
        for (let i = 0; i < t.length; i += MAX_NOMES) {
            const pedaco = t.slice(i, i + MAX_NOMES);
            if (lote && lote.length + pedaco.length > MAX_NOMES) { lotes.push(lote); lote = ''; }
            lote += (lote ? '\n\n' : '') + pedaco;
        }
    }
    if (lote) lotes.push(lote);
    try {
        for (const texto of lotes) {
            const r = await chamarServico('ia_local', '/nomes', { body: JSON.stringify({ texto }), headers: { 'Content-Type': 'application/json' }, tempoMs: 60_000 });
            registrarNomes(p, ((await r.json()) as { entidades?: Array<{ tipo: string; texto: string }> }).entidades || []);
        }
    } catch (e) {
        console.warn('[servicos] nomes não reconhecidos; segue só a troca de CPF, CNPJ, e-mail e telefone', e);
    }
}

/** Entidades do texto (posições no próprio texto), ou null se a IA local não está no ar ou falhou. */
export async function entidadesDe(texto: string): Promise<Array<{ tipo: string; texto: string; inicio: number; fim: number }> | null> {
    if (!texto.trim() || !(await urlDoServico('ia_local'))) return null;
    try {
        const r = await chamarServico('ia_local', '/nomes', { body: JSON.stringify({ texto: texto.slice(0, MAX_NOMES) }), headers: { 'Content-Type': 'application/json' }, tempoMs: 60_000 });
        return ((await r.json()) as { entidades?: Array<{ tipo: string; texto: string; inicio: number; fim: number }> }).entidades || [];
    } catch (e) {
        console.warn('[servicos] entidades não reconhecidas', e);
        return null;
    }
}

// ---- Legislação (servicos/legislacao): busca por artigo, leitura e conferência de citações.

/** Chama o serviço de legislação; null se ele não está no ar ou se a norma pedida não existe (HTTP 404). Lança nos outros erros. */
export async function chamarLegislacao<T>(caminho: '/buscar' | '/ler' | '/conferir', corpo: Record<string, unknown>): Promise<T | null> {
    if (!(await urlDoServico('legislacao'))) return null;
    try {
        const r = await chamarServico('legislacao', caminho, { body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' }, tempoMs: 20_000 });
        return (await r.json()) as T;
    } catch (e) {
        if (/HTTP 404/.test(String((e as Error)?.message))) return null;
        throw e;
    }
}

export const MODELO_VETORES_LOCAL = 'multilingual-e5-small';
export const DIM_VETORES_LOCAL = 384;

/** Vetores e5-small (384, normalizados). `query` para a pergunta, `passage` para o trecho. Lança se o serviço falhar. */
export async function vetoresLocais(textos: string[], tipo: 'query' | 'passage'): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < textos.length; i += 32) {
        const r = await chamarServico('ia_local', '/vetores', {
            body: JSON.stringify({ textos: textos.slice(i, i + 32), tipo }), headers: { 'Content-Type': 'application/json' }, tempoMs: 120_000,
        });
        out.push(...((await r.json()) as { vetores: number[][] }).vetores);
    }
    return out;
}
