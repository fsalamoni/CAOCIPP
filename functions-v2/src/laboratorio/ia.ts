import { promises as dns } from 'dns';
import { Modelo, Provedor, ipPrivado, normalizarModelos, semChave } from '../shared/labProvedores';

/**
 * Adaptadores de chamada aos provedores de IA, um por formato de API (como o
 * cofrito): compatível com OpenAI (a maioria, inclusive Google, OpenRouter,
 * Ollama e Personalizado) e Anthropic. Voz e vídeo só listam e testam por
 * enquanto (geração chega com os artefatos).
 *
 * Nada aqui lê Firestore nem orçamento: quem chama é `uso.ts`, que confere
 * orçamento e registra o uso. `buscar` é injetável para os testes não usarem rede.
 */

export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export interface Destino {
    prov: Provedor;
    /** Endereço efetivo (o do cadastro ou o informado pelo órgão). */
    base_url: string;
    chave: string;
}

/** Parte de uma mensagem com imagem (leitura de imagens, etapa 4). */
export type Parte = { tipo: 'texto'; texto: string } | { tipo: 'imagem'; mime: 'image/jpeg' | 'image/png'; base64: string };
export interface Mensagem { role: 'user' | 'assistant'; content: string | Parte[] }

/** Conteúdo no formato de cada API: texto puro passa igual; imagens viram o bloco de cada formato. */
export function conteudoPara(formato: string, c: string | Parte[]): unknown {
    if (typeof c === 'string') return c;
    return c.map((x) => (x.tipo === 'texto'
        ? { type: 'text', text: x.texto }
        : formato === 'anthropic'
            ? { type: 'image', source: { type: 'base64', media_type: x.mime, data: x.base64 } }
            : { type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.base64}` } }));
}
const mensagensPara = (formato: string, ms: Mensagem[]) => ms.map((m) => ({ role: m.role, content: conteudoPara(formato, m.content) }));
/**
 * Tokens de entrada SEM cache em `tokens_entrada`; os lidos do cache e os gravados nele vêm à parte
 * (A1: o preço de cada um é diferente). OpenAI e compatíveis contam o cache dentro de prompt_tokens:
 * aqui ele é tirado de lá, para as três parcelas somarem a entrada total.
 */
export interface Resposta { texto: string; tokens_entrada: number; tokens_saida: number; ms: number; tokens_cache_leitura?: number; tokens_cache_escrita?: number }

export class ErroIA extends Error {
    /** Erro temporário: vale tentar de novo ou usar o modelo reserva. */
    constructor(message: string, readonly temporario: boolean, readonly status?: number) { super(message); }
}

const personalizado = (d: Destino) => d.base_url !== d.prov.base_url;

/** Endereço informado pelo órgão: o nome tem de resolver só para IP público (SSRF). */
async function conferirHost(url: string): Promise<void> {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    const ips = await dns.lookup(host, { all: true }).catch(() => []);
    if (!ips.length) throw new ErroIA('O endereço do servidor não foi encontrado.', true);
    if (ips.some((i) => ipPrivado(i.address))) throw new ErroIA('Endereço interno não é permitido.', false);
}

function cabecalhos(d: Destino): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (d.chave) h[d.prov.auth_cabecalho] = `${d.prov.auth_prefixo}${d.chave}`;
    if (d.prov.formato === 'anthropic') h['anthropic-version'] = '2023-06-01';
    return h;
}

function motivoHttp(status: number): { msg: string; temporario: boolean } {
    if (status === 401 || status === 403) return { msg: 'O provedor recusou a chave.', temporario: false };
    if (status === 402) return { msg: 'A conta no provedor está sem crédito.', temporario: false };
    if (status === 404) return { msg: 'Endereço ou modelo não encontrado no provedor.', temporario: false };
    if (status === 408 || status === 429) return { msg: 'O provedor limitou as requisições agora.', temporario: true };
    if (status >= 500) return { msg: 'O provedor está fora do ar ou com erro.', temporario: true };
    return { msg: `O provedor recusou o pedido (${status}).`, temporario: false };
}

async function pedir(d: Destino, url: string, init: RequestInit, buscar: Buscar, ms: number): Promise<any> {
    if (personalizado(d)) await conferirHost(url);
    let res: Response;
    try {
        res = await buscar(url, { ...init, headers: cabecalhos(d), redirect: 'error', signal: AbortSignal.timeout(ms) });
    } catch (e: any) {
        const tempo = e?.name === 'TimeoutError' || e?.name === 'AbortError';
        throw new ErroIA(tempo ? 'O provedor demorou demais para responder.' : 'Não foi possível falar com o provedor.', true);
    }
    const corpo = (await res.text()).slice(0, 5_000_000);
    if (!res.ok) {
        const m = motivoHttp(res.status);
        const det = semChave(corpo, d.chave).replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new ErroIA(det ? `${m.msg} Detalhe: ${det}` : m.msg, m.temporario, res.status);
    }
    try { return JSON.parse(corpo); } catch { throw new ErroIA('Resposta do provedor em formato inesperado.', false); }
}

/** Onde listar os modelos; '' quando o provedor não lista. */
export function urlDaLista(d: Destino): string {
    if (d.prov.lista_formato === 'ollama') return d.base_url ? `${d.base_url.replace(/\/v1$/, '')}/api/tags` : '';
    if (personalizado(d)) return d.base_url ? `${d.base_url}/models` : '';
    return d.prov.lista_url;
}

/** "Buscar modelos": o que a API do provedor devolve, ou os modelos do cadastro quando ele não lista. */
export async function listarModelos(d: Destino, buscar: Buscar = fetch): Promise<Modelo[]> {
    const url = urlDaLista(d);
    if (!url || d.prov.lista_formato === 'static') {
        if (url) await pedir(d, url, { method: 'GET' }, buscar, 15_000); // confere a chave
        return [...d.prov.modelos];
    }
    return normalizarModelos(d.prov, await pedir(d, url, { method: 'GET' }, buscar, 15_000));
}

/** Teste de conexão sem gastar: listagem. Devolve null quando o provedor não lista (aí o teste é uma chamada mínima, em uso.ts). */
export async function testarPelaLista(d: Destino, buscar: Buscar = fetch): Promise<{ ms: number; modelos: number } | null> {
    const url = urlDaLista(d);
    if (!url) return null;
    const t = Date.now();
    const lista = await listarModelos(d, buscar);
    return { ms: Date.now() - t, modelos: lista.length };
}

/** Vetores (embeddings) de textos, no formato compatível com OpenAI (OpenAI, Google, Mistral, Ollama, Personalizado…). */
export async function chamarEmbedding(d: Destino, a: { modelo: string; textos: string[]; dimensao?: number }, buscar: Buscar = fetch): Promise<Resposta & { vetores: number[][] }> {
    if (d.prov.formato !== 'openai' && d.prov.formato !== 'ollama') throw new ErroIA(`${d.prov.nome} não gera vetores de busca.`, false);
    if (!d.base_url) throw new ErroIA('Falta o endereço do servidor deste provedor.', false);
    const t = Date.now();
    const r = await pedir(d, `${d.base_url}/embeddings`, {
        method: 'POST',
        body: JSON.stringify({ model: a.modelo, input: a.textos, ...(a.dimensao ? { dimensions: a.dimensao } : {}) }),
    }, buscar, 120_000);
    const dados = Array.isArray(r.data) ? [...r.data].sort((x: any, y: any) => (Number(x.index) || 0) - (Number(y.index) || 0)) : [];
    const vetores = dados.map((x: any) => (Array.isArray(x.embedding) ? x.embedding.map(Number) : []));
    if (vetores.length !== a.textos.length) throw new ErroIA('O provedor devolveu uma quantidade de vetores diferente da pedida.', false);
    return { texto: '', vetores, tokens_entrada: Number(r.usage?.prompt_tokens ?? r.usage?.total_tokens) || 0, tokens_saida: 0, ms: Date.now() - t };
}

/** Chamada de texto (chat). */
/**
 * A2: modelos (endereço + id) que recusaram o modo JSON nesta instância; nas próximas chamadas vão sem ele.
 * ponytail: memória do processo, some ao reiniciar; o custo é uma recusa a mais por modelo.
 */
const semModoJson = new Set<string>();

/**
 * Chamada de texto (chat). `json`: pede saída JSON garantida (A2) a quem aceita `response_format` (OpenAI e
 * compatíveis); se o servidor recusar com 400, repete sem e lembra. A Anthropic segue só pelas instruções.
 */
export async function chamarTexto(d: Destino, a: { modelo: string; mensagens: Mensagem[]; sistema?: string; max_tokens?: number; temperatura?: number; json?: boolean }, buscar: Buscar = fetch): Promise<Resposta> {
    if (d.prov.formato === 'voz' || d.prov.formato === 'video') throw new ErroIA('Este provedor não gera texto.', false);
    if (!d.base_url) throw new ErroIA('Falta o endereço do servidor deste provedor.', false);
    const t = Date.now();
    const max = a.max_tokens ?? 2000;
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages`, {
            method: 'POST',
            // A1: as instruções (o começo estável do pedido) vão marcadas para o cache do provedor.
            // Abaixo do mínimo do modelo (cerca de 1.024 tokens) o provedor só ignora a marca.
            body: JSON.stringify({ model: a.modelo, max_tokens: max, temperature: a.temperatura ?? 0.3, ...(a.sistema ? { system: sistemaComCache(a.sistema) } : {}), messages: mensagensPara('anthropic', a.mensagens) }),
        }, buscar, 120_000);
        return {
            texto: (r.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join(''),
            tokens_entrada: Number(r.usage?.input_tokens) || 0,
            tokens_saida: Number(r.usage?.output_tokens) || 0,
            tokens_cache_leitura: Number(r.usage?.cache_read_input_tokens) || 0,
            tokens_cache_escrita: Number(r.usage?.cache_creation_input_tokens) || 0,
            ms: Date.now() - t,
        };
    }
    const chaveJson = `${d.base_url}|${a.modelo}`;
    const corpo = (json: boolean) => JSON.stringify({
        model: a.modelo, max_tokens: max, temperature: a.temperatura ?? 0.3, stream: false,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        messages: [...(a.sistema ? [{ role: 'system', content: a.sistema }] : []), ...mensagensPara('openai', a.mensagens)],
    });
    const comJson = !!a.json && !semModoJson.has(chaveJson);
    let r: any;
    try {
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(comJson) }, buscar, 120_000);
    } catch (e) {
        if (!comJson || !(e instanceof ErroIA) || e.status !== 400) throw e;
        semModoJson.add(chaveJson);
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(false) }, buscar, 120_000);
    }
    // A1: OpenAI, Google e outros compatíveis guardam o começo repetido sozinhos e informam quanto veio do cache.
    const entrada = Number(r.usage?.prompt_tokens) || 0;
    const lidos = Math.min(entrada, Number(r.usage?.prompt_tokens_details?.cached_tokens) || 0);
    return {
        texto: String(r.choices?.[0]?.message?.content ?? ''),
        tokens_entrada: entrada - lidos,
        tokens_saida: Number(r.usage?.completion_tokens) || 0,
        tokens_cache_leitura: lidos,
        ms: Date.now() - t,
    };
}

/** Instruções em bloco com a marca de cache da Anthropic. */
export const sistemaComCache = (sistema: string) => [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }];
