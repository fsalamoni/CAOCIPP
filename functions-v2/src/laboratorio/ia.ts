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
export interface Resposta {
    texto: string; tokens_entrada: number; tokens_saida: number; ms: number; tokens_cache_leitura?: number; tokens_cache_escrita?: number;
    /** 6.73: quanto o provedor diz ter cobrado por esta chamada, em US$ (hoje o OpenRouter, em `usage.cost`). */
    custo_usd_provedor?: number;
    /** Parou no limite de saída (max_tokens): a resposta veio cortada ou vazia (modelo que raciocina gasta o limite pensando). */
    cortada?: boolean;
}

/** O valor cobrado que o provedor informa na resposta; undefined quando não informa. */
export function custoDoProvedor(usage: any): number | undefined {
    const c = usage?.cost;
    return typeof c === 'number' && Number.isFinite(c) && c >= 0 ? c : undefined;
}
const comCusto = (usage: any) => { const c = custoDoProvedor(usage); return c === undefined ? {} : { custo_usd_provedor: c }; };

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

function cabecalhos(d: Destino, formulario = false): Record<string, string> {
    // A5: o envio de arquivo (lote da OpenAI) é multipart; o fetch põe o Content-Type com a fronteira.
    const h: Record<string, string> = formulario ? {} : { 'Content-Type': 'application/json' };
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

/**
 * A3: lê a resposta em eventos (SSE) e devolve no mesmo formato da resposta inteira, chamando `aoVivo` com o texto
 * acumulado a cada pedaço. Anthropic: message_start (entrada e cache), content_block_delta (texto), message_delta
 * (saída). OpenAI e compatíveis: choices[0].delta.content e, no último pedaço, usage.
 */
async function lerEventos(res: Response, formato: string, aoVivo: (parcial: string) => void): Promise<any> {
    const leitor = res.body!.getReader();
    const dec = new TextDecoder();
    let resto = '';
    let texto = '';
    let usage: Record<string, any> = {};
    let parada = '';
    const linha = (l: string) => {
        if (!l.startsWith('data:')) return;
        const dado = l.slice(5).trim();
        if (!dado || dado === '[DONE]') return;
        let j: any;
        try { j = JSON.parse(dado); } catch { return; }
        if (formato === 'anthropic') {
            if (j.type === 'error') throw new ErroIA(`O provedor interrompeu a resposta: ${String(j.error?.message || '').slice(0, 160)}`, j.error?.type === 'overloaded_error');
            if (j.type === 'message_start') usage = { ...usage, ...(j.message?.usage || {}) };
            if (j.type === 'message_delta') { usage = { ...usage, ...(j.usage || {}) }; if (j.delta?.stop_reason) parada = j.delta.stop_reason; }
            if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta') { texto += j.delta.text || ''; aoVivo(texto); }
        } else {
            const pedaco = j.choices?.[0]?.delta?.content;
            if (pedaco) { texto += pedaco; aoVivo(texto); }
            if (j.choices?.[0]?.finish_reason) parada = j.choices[0].finish_reason;
            if (j.usage) usage = j.usage;
        }
    };
    for (;;) {
        const { done, value } = await leitor.read();
        resto += dec.decode(value || new Uint8Array(), { stream: !done });
        const linhas = resto.split(/\r?\n/);
        resto = done ? '' : linhas.pop() || '';
        linhas.forEach(linha);
        if (done) break;
    }
    return formato === 'anthropic'
        ? { content: [{ type: 'text', text: texto }], usage, stop_reason: parada }
        : { choices: [{ message: { content: texto }, finish_reason: parada }], usage };
}

async function pedir(d: Destino, url: string, init: RequestInit, buscar: Buscar, ms: number, aoVivo?: (parcial: string) => void, bruto = false): Promise<any> {
    if (personalizado(d)) await conferirHost(url);
    let res: Response;
    try {
        res = await buscar(url, { ...init, headers: cabecalhos(d, init.body instanceof FormData), redirect: 'error', signal: AbortSignal.timeout(ms) });
    } catch (e: any) {
        const tempo = e?.name === 'TimeoutError' || e?.name === 'AbortError';
        throw new ErroIA(tempo ? 'O provedor demorou demais para responder.' : 'Não foi possível falar com o provedor.', true);
    }
    if (res.ok && aoVivo && res.body && /text\/event-stream/i.test(res.headers.get('content-type') || '')) {
        try { return await lerEventos(res, d.prov.formato, aoVivo); } catch (e: any) {
            if (e instanceof ErroIA) throw e;
            const tempo = e?.name === 'TimeoutError' || e?.name === 'AbortError';
            throw new ErroIA(tempo ? 'O provedor demorou demais para responder.' : 'A resposta do provedor foi interrompida.', true);
        }
    }
    const corpo = (await res.text()).slice(0, 5_000_000);
    if (!res.ok) {
        const m = motivoHttp(res.status);
        const det = semChave(corpo, d.chave).replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new ErroIA(det ? `${m.msg} Detalhe: ${det}` : m.msg, m.temporario, res.status);
    }
    if (bruto) return corpo;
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
    return { texto: '', vetores, tokens_entrada: Number(r.usage?.prompt_tokens ?? r.usage?.total_tokens) || 0, tokens_saida: 0, ms: Date.now() - t, ...comCusto(r.usage) };
}

/**
 * A2 e A3: modelos (endereço + id) que recusaram o modo JSON ou a resposta ao vivo nesta instância; nas próximas
 * chamadas vão sem eles. ponytail: memória do processo, some ao reiniciar; o custo é uma recusa a mais por modelo.
 */
const simples = new Set<string>();

/**
 * Chamada de texto (chat).
 * - `json` (A2): pede saída JSON garantida a quem aceita `response_format` (OpenAI e compatíveis). A Anthropic segue
 *   só pelas instruções.
 * - `aoVivo` (A3): pede a resposta em eventos e chama a função com o texto acumulado. Quem devolve a resposta inteira
 *   continua funcionando (a função só não é chamada).
 * Se um servidor compatível recusar o pedido com 400, repete sem os dois e lembra o modelo.
 * - 14/12/2026: limite de saída acima do que o modelo aceita (400 "max_tokens … at most 16384") repete uma vez com o
 *   limite que o provedor disse (ou 8.192, depois 4.096), em vez de falhar.
 */
export async function chamarTexto(d: Destino, a: { modelo: string; mensagens: Mensagem[]; sistema?: string; max_tokens?: number; temperatura?: number; json?: boolean; aoVivo?: (parcial: string) => void }, buscar: Buscar = fetch): Promise<Resposta> {
    try {
        return await chamarTextoUmaVez(d, a, buscar);
    } catch (e) {
        const menor = e instanceof ErroIA && e.status === 400 ? limiteDoErro(e.message, a.max_tokens ?? 2000) : 0;
        if (!menor) throw e;
        return chamarTextoUmaVez(d, { ...a, max_tokens: menor }, buscar);
    }
}

/** O provedor recusou o limite de saída pedido: o maior limite que ele aceita (tirado da mensagem), ou 0 se o erro é outro. */
export function limiteDoErro(msg: string, pedido: number): number {
    if (!/max[_ ]?(completion_|output_)?tokens|output tokens|completion tokens/i.test(msg)) return 0;
    const nums = [...msg.matchAll(/\d{3,6}/g)].map((m) => Number(m[0])).filter((n) => n >= 256 && n < pedido);
    if (nums.length) return Math.max(...nums);
    return pedido > 8192 ? 8192 : pedido > 4096 ? 4096 : 0;
}

async function chamarTextoUmaVez(d: Destino, a: { modelo: string; mensagens: Mensagem[]; sistema?: string; max_tokens?: number; temperatura?: number; json?: boolean; aoVivo?: (parcial: string) => void }, buscar: Buscar): Promise<Resposta> {
    if (d.prov.formato === 'voz' || d.prov.formato === 'video') throw new ErroIA('Este provedor não gera texto.', false);
    if (!d.base_url) throw new ErroIA('Falta o endereço do servidor deste provedor.', false);
    const t = Date.now();
    const max = a.max_tokens ?? 2000;
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages`, {
            method: 'POST',
            // A1: as instruções (o começo estável do pedido) vão marcadas para o cache do provedor.
            // Abaixo do mínimo do modelo (cerca de 1.024 tokens) o provedor só ignora a marca.
            body: JSON.stringify({ model: a.modelo, max_tokens: max, temperature: a.temperatura ?? 0.3, ...(a.aoVivo ? { stream: true } : {}), ...(a.sistema ? { system: sistemaComCache(a.sistema) } : {}), messages: mensagensPara('anthropic', a.mensagens) }),
        }, buscar, 120_000, a.aoVivo);
        return respostaAnthropic(r, Date.now() - t);
    }
    const chave = `${d.base_url}|${a.modelo}`;
    const extras = !simples.has(chave) && (!!a.json || !!a.aoVivo);
    const corpo = (comExtras: boolean) => JSON.stringify({
        model: a.modelo, max_tokens: max, temperature: a.temperatura ?? 0.3,
        ...(comExtras && a.aoVivo ? { stream: true, stream_options: { include_usage: true } } : { stream: false }),
        // 6.73: o OpenRouter devolve o valor cobrado em `usage.cost`; pedir explicitamente é inofensivo e garante o campo.
        ...(d.prov.lista_formato === 'openrouter' && !personalizado(d) ? { usage: { include: true } } : {}),
        ...(comExtras && a.json ? { response_format: { type: 'json_object' } } : {}),
        messages: [...(a.sistema ? [{ role: 'system', content: a.sistema }] : []), ...mensagensPara('openai', a.mensagens)],
    });
    let r: any;
    try {
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(extras) }, buscar, 120_000, extras ? a.aoVivo : undefined);
    } catch (e) {
        // Recusa do limite de saída não é recusa do modo JSON: quem trata é chamarTexto.
        if (!extras || !(e instanceof ErroIA) || e.status !== 400 || limiteDoErro(e.message, max)) throw e;
        simples.add(chave);
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(false) }, buscar, 120_000);
    }
    return respostaOpenAI(r, Date.now() - t);
}

const respostaAnthropic = (r: any, ms: number): Resposta => ({
    texto: (r?.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join(''),
    tokens_entrada: Number(r?.usage?.input_tokens) || 0,
    tokens_saida: Number(r?.usage?.output_tokens) || 0,
    tokens_cache_leitura: Number(r?.usage?.cache_read_input_tokens) || 0,
    tokens_cache_escrita: Number(r?.usage?.cache_creation_input_tokens) || 0,
    ms,
    ...(r?.stop_reason === 'max_tokens' ? { cortada: true } : {}),
});

/** A1: OpenAI, Google e outros compatíveis guardam o começo repetido sozinhos e informam quanto veio do cache. */
function respostaOpenAI(r: any, ms: number): Resposta {
    const entrada = Number(r?.usage?.prompt_tokens) || 0;
    const lidos = Math.min(entrada, Number(r?.usage?.prompt_tokens_details?.cached_tokens) || 0);
    return { texto: String(r?.choices?.[0]?.message?.content ?? ''), tokens_entrada: entrada - lidos, tokens_saida: Number(r?.usage?.completion_tokens) || 0, tokens_cache_leitura: lidos, ms, ...comCusto(r?.usage), ...(r?.choices?.[0]?.finish_reason === 'length' ? { cortada: true } : {}) };
}

// ── A5: lote (Message Batches da Anthropic e Batch API da OpenAI) ───────────

/** Um pedido do lote; `id` volta junto com a resposta. */
export interface ItemLote { id: string; sistema?: string; max_tokens?: number; mensagens: Mensagem[]; json?: boolean }
export type ResultadoLote = Resposta | { erro: string };
export interface EstadoLote { situacao: 'andando' | 'pronto' | 'falhou'; resultados: Record<string, ResultadoLote>; motivo?: string }

/** Só as APIs oficiais da Anthropic e da OpenAI (endereço do cadastro): as demais seguem pela chamada comum. */
export const aceitaLote = (d: Destino) => !personalizado(d) && (d.prov.id === 'anthropic' || d.prov.id === 'openai');

/** Envia o lote e devolve o identificador no provedor. Até 24 h para ficar pronto, pela metade do preço. */
export async function enviarLote(d: Destino, modelo: string, itens: ItemLote[], buscar: Buscar = fetch): Promise<string> {
    if (!aceitaLote(d)) throw new ErroIA(`${d.prov.nome} não recebe pedidos em lote aqui.`, false);
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages/batches`, {
            method: 'POST',
            body: JSON.stringify({
                requests: itens.map((i) => ({
                    custom_id: i.id,
                    params: { model: modelo, max_tokens: i.max_tokens ?? 2000, temperature: 0.3, ...(i.sistema ? { system: sistemaComCache(i.sistema) } : {}), messages: mensagensPara('anthropic', i.mensagens) },
                })),
            }),
        }, buscar, 120_000);
        if (!r?.id) throw new ErroIA('O provedor não devolveu o número do lote.', true);
        return String(r.id);
    }
    const linhas = itens.map((i) => JSON.stringify({
        custom_id: i.id, method: 'POST', url: '/v1/chat/completions',
        body: {
            model: modelo, max_tokens: i.max_tokens ?? 2000, temperature: 0.3, ...(i.json ? { response_format: { type: 'json_object' } } : {}),
            messages: [...(i.sistema ? [{ role: 'system', content: i.sistema }] : []), ...mensagensPara('openai', i.mensagens)],
        },
    })).join('\n');
    const form = new FormData();
    form.append('purpose', 'batch');
    form.append('file', new Blob([linhas], { type: 'application/jsonl' }), 'lote.jsonl');
    const arq = await pedir(d, `${d.base_url}/files`, { method: 'POST', body: form }, buscar, 120_000);
    if (!arq?.id) throw new ErroIA('O provedor não recebeu o arquivo do lote.', true);
    const r = await pedir(d, `${d.base_url}/batches`, { method: 'POST', body: JSON.stringify({ input_file_id: arq.id, endpoint: '/v1/chat/completions', completion_window: '24h' }) }, buscar, 60_000);
    if (!r?.id) throw new ErroIA('O provedor não devolveu o número do lote.', true);
    return String(r.id);
}

const jsonl = (t: string): any[] => String(t || '').split('\n').map((l) => { try { return l.trim() ? JSON.parse(l) : null; } catch { return null; } }).filter(Boolean);

/** Consulta o lote; quando terminou, traz a resposta (ou o erro) de cada pedido. */
export async function lerLote(d: Destino, id: string, buscar: Buscar = fetch): Promise<EstadoLote> {
    const seguro = encodeURIComponent(id);
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages/batches/${seguro}`, { method: 'GET' }, buscar, 30_000);
        if (r?.processing_status !== 'ended') return { situacao: 'andando', resultados: {} };
        if (!r.results_url) return { situacao: 'falhou', resultados: {}, motivo: 'O lote terminou sem resultados.' };
        const resultados: Record<string, ResultadoLote> = {};
        for (const l of jsonl(await pedir(d, `${d.base_url}/messages/batches/${seguro}/results`, { method: 'GET' }, buscar, 120_000, undefined, true))) {
            const res = l.result || {};
            resultados[String(l.custom_id)] = res.type === 'succeeded' ? respostaAnthropic(res.message, 0)
                : { erro: res.type === 'expired' ? 'O lote venceu antes deste pedido.' : `O provedor não respondeu este pedido (${String(res.error?.error?.message || res.type || 'erro').slice(0, 160)}).` };
        }
        return { situacao: 'pronto', resultados };
    }
    const r = await pedir(d, `${d.base_url}/batches/${seguro}`, { method: 'GET' }, buscar, 30_000);
    if (['validating', 'in_progress', 'finalizing', 'cancelling'].includes(r?.status)) return { situacao: 'andando', resultados: {} };
    if (r?.status === 'failed') return { situacao: 'falhou', resultados: {}, motivo: String(r.errors?.data?.[0]?.message || 'O provedor recusou o lote.').slice(0, 300) };
    // completed, expired ou cancelled: o que ficou pronto está no arquivo de saída; o resto, no de erros.
    const resultados: Record<string, ResultadoLote> = {};
    if (r?.output_file_id) {
        for (const l of jsonl(await pedir(d, `${d.base_url}/files/${encodeURIComponent(r.output_file_id)}/content`, { method: 'GET' }, buscar, 120_000, undefined, true))) {
            const ok = l.response && Number(l.response.status_code) < 300;
            resultados[String(l.custom_id)] = ok ? respostaOpenAI(l.response.body, 0) : { erro: `O provedor não respondeu este pedido (${String(l.error?.message || l.response?.body?.error?.message || l.response?.status_code || 'erro').slice(0, 160)}).` };
        }
    }
    if (r?.error_file_id) {
        for (const l of jsonl(await pedir(d, `${d.base_url}/files/${encodeURIComponent(r.error_file_id)}/content`, { method: 'GET' }, buscar, 120_000, undefined, true))) {
            resultados[String(l.custom_id)] ??= { erro: `O provedor não respondeu este pedido (${String(l.error?.message || l.response?.body?.error?.message || 'erro').slice(0, 160)}).` };
        }
    }
    return { situacao: 'pronto', resultados };
}

/** Instruções em bloco com a marca de cache da Anthropic. */
export const sistemaComCache = (sistema: string) => [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }];
