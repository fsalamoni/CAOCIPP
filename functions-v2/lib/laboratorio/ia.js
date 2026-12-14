"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sistemaComCache = exports.aceitaLote = exports.ErroIA = void 0;
exports.conteudoPara = conteudoPara;
exports.custoDoProvedor = custoDoProvedor;
exports.urlDaLista = urlDaLista;
exports.listarModelos = listarModelos;
exports.testarPelaLista = testarPelaLista;
exports.chamarEmbedding = chamarEmbedding;
exports.chamarTexto = chamarTexto;
exports.limiteDoErro = limiteDoErro;
exports.enviarLote = enviarLote;
exports.lerLote = lerLote;
const dns_1 = require("dns");
const labProvedores_1 = require("../shared/labProvedores");
/** Conteúdo no formato de cada API: texto puro passa igual; imagens viram o bloco de cada formato. */
function conteudoPara(formato, c) {
    if (typeof c === 'string')
        return c;
    return c.map((x) => (x.tipo === 'texto'
        ? { type: 'text', text: x.texto }
        : formato === 'anthropic'
            ? { type: 'image', source: { type: 'base64', media_type: x.mime, data: x.base64 } }
            : { type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.base64}` } }));
}
const mensagensPara = (formato, ms) => ms.map((m) => ({ role: m.role, content: conteudoPara(formato, m.content) }));
/** O valor cobrado que o provedor informa na resposta; undefined quando não informa. */
function custoDoProvedor(usage) {
    const c = usage === null || usage === void 0 ? void 0 : usage.cost;
    return typeof c === 'number' && Number.isFinite(c) && c >= 0 ? c : undefined;
}
const comCusto = (usage) => { const c = custoDoProvedor(usage); return c === undefined ? {} : { custo_usd_provedor: c }; };
class ErroIA extends Error {
    /** Erro temporário: vale tentar de novo ou usar o modelo reserva. */
    constructor(message, temporario, status) {
        super(message);
        this.temporario = temporario;
        this.status = status;
    }
}
exports.ErroIA = ErroIA;
const personalizado = (d) => d.base_url !== d.prov.base_url;
/** Endereço informado pelo órgão: o nome tem de resolver só para IP público (SSRF). */
async function conferirHost(url) {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    const ips = await dns_1.promises.lookup(host, { all: true }).catch(() => []);
    if (!ips.length)
        throw new ErroIA('O endereço do servidor não foi encontrado.', true);
    if (ips.some((i) => (0, labProvedores_1.ipPrivado)(i.address)))
        throw new ErroIA('Endereço interno não é permitido.', false);
}
function cabecalhos(d, formulario = false) {
    // A5: o envio de arquivo (lote da OpenAI) é multipart; o fetch põe o Content-Type com a fronteira.
    const h = formulario ? {} : { 'Content-Type': 'application/json' };
    if (d.chave)
        h[d.prov.auth_cabecalho] = `${d.prov.auth_prefixo}${d.chave}`;
    if (d.prov.formato === 'anthropic')
        h['anthropic-version'] = '2023-06-01';
    return h;
}
function motivoHttp(status) {
    if (status === 401 || status === 403)
        return { msg: 'O provedor recusou a chave.', temporario: false };
    if (status === 402)
        return { msg: 'A conta no provedor está sem crédito.', temporario: false };
    if (status === 404)
        return { msg: 'Endereço ou modelo não encontrado no provedor.', temporario: false };
    if (status === 408 || status === 429)
        return { msg: 'O provedor limitou as requisições agora.', temporario: true };
    if (status >= 500)
        return { msg: 'O provedor está fora do ar ou com erro.', temporario: true };
    return { msg: `O provedor recusou o pedido (${status}).`, temporario: false };
}
/**
 * A3: lê a resposta em eventos (SSE) e devolve no mesmo formato da resposta inteira, chamando `aoVivo` com o texto
 * acumulado a cada pedaço. Anthropic: message_start (entrada e cache), content_block_delta (texto), message_delta
 * (saída). OpenAI e compatíveis: choices[0].delta.content e, no último pedaço, usage.
 */
async function lerEventos(res, formato, aoVivo) {
    const leitor = res.body.getReader();
    const dec = new TextDecoder();
    let resto = '';
    let texto = '';
    let usage = {};
    let parada = '';
    const linha = (l) => {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
        if (!l.startsWith('data:'))
            return;
        const dado = l.slice(5).trim();
        if (!dado || dado === '[DONE]')
            return;
        let j;
        try {
            j = JSON.parse(dado);
        }
        catch (_l) {
            return;
        }
        if (formato === 'anthropic') {
            if (j.type === 'error')
                throw new ErroIA(`O provedor interrompeu a resposta: ${String(((_a = j.error) === null || _a === void 0 ? void 0 : _a.message) || '').slice(0, 160)}`, ((_b = j.error) === null || _b === void 0 ? void 0 : _b.type) === 'overloaded_error');
            if (j.type === 'message_start')
                usage = Object.assign(Object.assign({}, usage), (((_c = j.message) === null || _c === void 0 ? void 0 : _c.usage) || {}));
            if (j.type === 'message_delta') {
                usage = Object.assign(Object.assign({}, usage), (j.usage || {}));
                if ((_d = j.delta) === null || _d === void 0 ? void 0 : _d.stop_reason)
                    parada = j.delta.stop_reason;
            }
            if (j.type === 'content_block_delta' && ((_e = j.delta) === null || _e === void 0 ? void 0 : _e.type) === 'text_delta') {
                texto += j.delta.text || '';
                aoVivo(texto);
            }
        }
        else {
            const pedaco = (_h = (_g = (_f = j.choices) === null || _f === void 0 ? void 0 : _f[0]) === null || _g === void 0 ? void 0 : _g.delta) === null || _h === void 0 ? void 0 : _h.content;
            if (pedaco) {
                texto += pedaco;
                aoVivo(texto);
            }
            if ((_k = (_j = j.choices) === null || _j === void 0 ? void 0 : _j[0]) === null || _k === void 0 ? void 0 : _k.finish_reason)
                parada = j.choices[0].finish_reason;
            if (j.usage)
                usage = j.usage;
        }
    };
    for (;;) {
        const { done, value } = await leitor.read();
        resto += dec.decode(value || new Uint8Array(), { stream: !done });
        const linhas = resto.split(/\r?\n/);
        resto = done ? '' : linhas.pop() || '';
        linhas.forEach(linha);
        if (done)
            break;
    }
    return formato === 'anthropic'
        ? { content: [{ type: 'text', text: texto }], usage, stop_reason: parada }
        : { choices: [{ message: { content: texto }, finish_reason: parada }], usage };
}
async function pedir(d, url, init, buscar, ms, aoVivo, bruto = false) {
    if (personalizado(d))
        await conferirHost(url);
    let res;
    try {
        res = await buscar(url, Object.assign(Object.assign({}, init), { headers: cabecalhos(d, init.body instanceof FormData), redirect: 'error', signal: AbortSignal.timeout(ms) }));
    }
    catch (e) {
        const tempo = (e === null || e === void 0 ? void 0 : e.name) === 'TimeoutError' || (e === null || e === void 0 ? void 0 : e.name) === 'AbortError';
        throw new ErroIA(tempo ? 'O provedor demorou demais para responder.' : 'Não foi possível falar com o provedor.', true);
    }
    if (res.ok && aoVivo && res.body && /text\/event-stream/i.test(res.headers.get('content-type') || '')) {
        try {
            return await lerEventos(res, d.prov.formato, aoVivo);
        }
        catch (e) {
            if (e instanceof ErroIA)
                throw e;
            const tempo = (e === null || e === void 0 ? void 0 : e.name) === 'TimeoutError' || (e === null || e === void 0 ? void 0 : e.name) === 'AbortError';
            throw new ErroIA(tempo ? 'O provedor demorou demais para responder.' : 'A resposta do provedor foi interrompida.', true);
        }
    }
    const corpo = (await res.text()).slice(0, 5000000);
    if (!res.ok) {
        const m = motivoHttp(res.status);
        const det = (0, labProvedores_1.semChave)(corpo, d.chave).replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new ErroIA(det ? `${m.msg} Detalhe: ${det}` : m.msg, m.temporario, res.status);
    }
    if (bruto)
        return corpo;
    try {
        return JSON.parse(corpo);
    }
    catch (_a) {
        throw new ErroIA('Resposta do provedor em formato inesperado.', false);
    }
}
/** Onde listar os modelos; '' quando o provedor não lista. */
function urlDaLista(d) {
    if (d.prov.lista_formato === 'ollama')
        return d.base_url ? `${d.base_url.replace(/\/v1$/, '')}/api/tags` : '';
    if (personalizado(d))
        return d.base_url ? `${d.base_url}/models` : '';
    return d.prov.lista_url;
}
/** "Buscar modelos": o que a API do provedor devolve, ou os modelos do cadastro quando ele não lista. */
async function listarModelos(d, buscar = fetch) {
    const url = urlDaLista(d);
    if (!url || d.prov.lista_formato === 'static') {
        if (url)
            await pedir(d, url, { method: 'GET' }, buscar, 15000); // confere a chave
        return [...d.prov.modelos];
    }
    return (0, labProvedores_1.normalizarModelos)(d.prov, await pedir(d, url, { method: 'GET' }, buscar, 15000));
}
/** Teste de conexão sem gastar: listagem. Devolve null quando o provedor não lista (aí o teste é uma chamada mínima, em uso.ts). */
async function testarPelaLista(d, buscar = fetch) {
    const url = urlDaLista(d);
    if (!url)
        return null;
    const t = Date.now();
    const lista = await listarModelos(d, buscar);
    return { ms: Date.now() - t, modelos: lista.length };
}
/** Vetores (embeddings) de textos, no formato compatível com OpenAI (OpenAI, Google, Mistral, Ollama, Personalizado…). */
async function chamarEmbedding(d, a, buscar = fetch) {
    var _a, _b, _c;
    if (d.prov.formato !== 'openai' && d.prov.formato !== 'ollama')
        throw new ErroIA(`${d.prov.nome} não gera vetores de busca.`, false);
    if (!d.base_url)
        throw new ErroIA('Falta o endereço do servidor deste provedor.', false);
    const t = Date.now();
    const r = await pedir(d, `${d.base_url}/embeddings`, {
        method: 'POST',
        body: JSON.stringify(Object.assign({ model: a.modelo, input: a.textos }, (a.dimensao ? { dimensions: a.dimensao } : {}))),
    }, buscar, 120000);
    const dados = Array.isArray(r.data) ? [...r.data].sort((x, y) => (Number(x.index) || 0) - (Number(y.index) || 0)) : [];
    const vetores = dados.map((x) => (Array.isArray(x.embedding) ? x.embedding.map(Number) : []));
    if (vetores.length !== a.textos.length)
        throw new ErroIA('O provedor devolveu uma quantidade de vetores diferente da pedida.', false);
    return Object.assign({ texto: '', vetores, tokens_entrada: Number((_b = (_a = r.usage) === null || _a === void 0 ? void 0 : _a.prompt_tokens) !== null && _b !== void 0 ? _b : (_c = r.usage) === null || _c === void 0 ? void 0 : _c.total_tokens) || 0, tokens_saida: 0, ms: Date.now() - t }, comCusto(r.usage));
}
/**
 * A2 e A3: modelos (endereço + id) que recusaram o modo JSON ou a resposta ao vivo nesta instância; nas próximas
 * chamadas vão sem eles. ponytail: memória do processo, some ao reiniciar; o custo é uma recusa a mais por modelo.
 */
const simples = new Set();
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
async function chamarTexto(d, a, buscar = fetch) {
    var _a;
    try {
        return await chamarTextoUmaVez(d, a, buscar);
    }
    catch (e) {
        const menor = e instanceof ErroIA && e.status === 400 ? limiteDoErro(e.message, (_a = a.max_tokens) !== null && _a !== void 0 ? _a : 2000) : 0;
        if (!menor)
            throw e;
        return chamarTextoUmaVez(d, Object.assign(Object.assign({}, a), { max_tokens: menor }), buscar);
    }
}
/** O provedor recusou o limite de saída pedido: o maior limite que ele aceita (tirado da mensagem), ou 0 se o erro é outro. */
function limiteDoErro(msg, pedido) {
    if (!/max[_ ]?(completion_|output_)?tokens|output tokens|completion tokens/i.test(msg))
        return 0;
    const nums = [...msg.matchAll(/\d{3,6}/g)].map((m) => Number(m[0])).filter((n) => n >= 256 && n < pedido);
    if (nums.length)
        return Math.max(...nums);
    return pedido > 8192 ? 8192 : pedido > 4096 ? 4096 : 0;
}
async function chamarTextoUmaVez(d, a, buscar) {
    var _a, _b;
    if (d.prov.formato === 'voz' || d.prov.formato === 'video')
        throw new ErroIA('Este provedor não gera texto.', false);
    if (!d.base_url)
        throw new ErroIA('Falta o endereço do servidor deste provedor.', false);
    const t = Date.now();
    const max = (_a = a.max_tokens) !== null && _a !== void 0 ? _a : 2000;
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages`, {
            method: 'POST',
            // A1: as instruções (o começo estável do pedido) vão marcadas para o cache do provedor.
            // Abaixo do mínimo do modelo (cerca de 1.024 tokens) o provedor só ignora a marca.
            body: JSON.stringify(Object.assign(Object.assign(Object.assign({ model: a.modelo, max_tokens: max, temperature: (_b = a.temperatura) !== null && _b !== void 0 ? _b : 0.3 }, (a.aoVivo ? { stream: true } : {})), (a.sistema ? { system: (0, exports.sistemaComCache)(a.sistema) } : {})), { messages: mensagensPara('anthropic', a.mensagens) })),
        }, buscar, 120000, a.aoVivo);
        return respostaAnthropic(r, Date.now() - t);
    }
    const chave = `${d.base_url}|${a.modelo}`;
    const extras = !simples.has(chave) && (!!a.json || !!a.aoVivo);
    const corpo = (comExtras) => {
        var _a;
        return JSON.stringify(Object.assign(Object.assign(Object.assign(Object.assign({ model: a.modelo, max_tokens: max, temperature: (_a = a.temperatura) !== null && _a !== void 0 ? _a : 0.3 }, (comExtras && a.aoVivo ? { stream: true, stream_options: { include_usage: true } } : { stream: false })), (d.prov.lista_formato === 'openrouter' && !personalizado(d) ? { usage: { include: true } } : {})), (comExtras && a.json ? { response_format: { type: 'json_object' } } : {})), { messages: [...(a.sistema ? [{ role: 'system', content: a.sistema }] : []), ...mensagensPara('openai', a.mensagens)] }));
    };
    let r;
    try {
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(extras) }, buscar, 120000, extras ? a.aoVivo : undefined);
    }
    catch (e) {
        // Recusa do limite de saída não é recusa do modo JSON: quem trata é chamarTexto.
        if (!extras || !(e instanceof ErroIA) || e.status !== 400 || limiteDoErro(e.message, max))
            throw e;
        simples.add(chave);
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(false) }, buscar, 120000);
    }
    return respostaOpenAI(r, Date.now() - t);
}
const respostaAnthropic = (r, ms) => {
    var _a, _b, _c, _d;
    return (Object.assign({ texto: ((r === null || r === void 0 ? void 0 : r.content) || []).filter((c) => c.type === 'text').map((c) => c.text).join(''), tokens_entrada: Number((_a = r === null || r === void 0 ? void 0 : r.usage) === null || _a === void 0 ? void 0 : _a.input_tokens) || 0, tokens_saida: Number((_b = r === null || r === void 0 ? void 0 : r.usage) === null || _b === void 0 ? void 0 : _b.output_tokens) || 0, tokens_cache_leitura: Number((_c = r === null || r === void 0 ? void 0 : r.usage) === null || _c === void 0 ? void 0 : _c.cache_read_input_tokens) || 0, tokens_cache_escrita: Number((_d = r === null || r === void 0 ? void 0 : r.usage) === null || _d === void 0 ? void 0 : _d.cache_creation_input_tokens) || 0, ms }, ((r === null || r === void 0 ? void 0 : r.stop_reason) === 'max_tokens' ? { cortada: true } : {})));
};
/** A1: OpenAI, Google e outros compatíveis guardam o começo repetido sozinhos e informam quanto veio do cache. */
function respostaOpenAI(r, ms) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    const entrada = Number((_a = r === null || r === void 0 ? void 0 : r.usage) === null || _a === void 0 ? void 0 : _a.prompt_tokens) || 0;
    const lidos = Math.min(entrada, Number((_c = (_b = r === null || r === void 0 ? void 0 : r.usage) === null || _b === void 0 ? void 0 : _b.prompt_tokens_details) === null || _c === void 0 ? void 0 : _c.cached_tokens) || 0);
    return Object.assign(Object.assign({ texto: String((_g = (_f = (_e = (_d = r === null || r === void 0 ? void 0 : r.choices) === null || _d === void 0 ? void 0 : _d[0]) === null || _e === void 0 ? void 0 : _e.message) === null || _f === void 0 ? void 0 : _f.content) !== null && _g !== void 0 ? _g : ''), tokens_entrada: entrada - lidos, tokens_saida: Number((_h = r === null || r === void 0 ? void 0 : r.usage) === null || _h === void 0 ? void 0 : _h.completion_tokens) || 0, tokens_cache_leitura: lidos, ms }, comCusto(r === null || r === void 0 ? void 0 : r.usage)), (((_k = (_j = r === null || r === void 0 ? void 0 : r.choices) === null || _j === void 0 ? void 0 : _j[0]) === null || _k === void 0 ? void 0 : _k.finish_reason) === 'length' ? { cortada: true } : {}));
}
/** Só as APIs oficiais da Anthropic e da OpenAI (endereço do cadastro): as demais seguem pela chamada comum. */
const aceitaLote = (d) => !personalizado(d) && (d.prov.id === 'anthropic' || d.prov.id === 'openai');
exports.aceitaLote = aceitaLote;
/** Envia o lote e devolve o identificador no provedor. Até 24 h para ficar pronto, pela metade do preço. */
async function enviarLote(d, modelo, itens, buscar = fetch) {
    if (!(0, exports.aceitaLote)(d))
        throw new ErroIA(`${d.prov.nome} não recebe pedidos em lote aqui.`, false);
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages/batches`, {
            method: 'POST',
            body: JSON.stringify({
                requests: itens.map((i) => {
                    var _a;
                    return ({
                        custom_id: i.id,
                        params: Object.assign(Object.assign({ model: modelo, max_tokens: (_a = i.max_tokens) !== null && _a !== void 0 ? _a : 2000, temperature: 0.3 }, (i.sistema ? { system: (0, exports.sistemaComCache)(i.sistema) } : {})), { messages: mensagensPara('anthropic', i.mensagens) }),
                    });
                }),
            }),
        }, buscar, 120000);
        if (!(r === null || r === void 0 ? void 0 : r.id))
            throw new ErroIA('O provedor não devolveu o número do lote.', true);
        return String(r.id);
    }
    const linhas = itens.map((i) => {
        var _a;
        return JSON.stringify({
            custom_id: i.id, method: 'POST', url: '/v1/chat/completions',
            body: Object.assign(Object.assign({ model: modelo, max_tokens: (_a = i.max_tokens) !== null && _a !== void 0 ? _a : 2000, temperature: 0.3 }, (i.json ? { response_format: { type: 'json_object' } } : {})), { messages: [...(i.sistema ? [{ role: 'system', content: i.sistema }] : []), ...mensagensPara('openai', i.mensagens)] }),
        });
    }).join('\n');
    const form = new FormData();
    form.append('purpose', 'batch');
    form.append('file', new Blob([linhas], { type: 'application/jsonl' }), 'lote.jsonl');
    const arq = await pedir(d, `${d.base_url}/files`, { method: 'POST', body: form }, buscar, 120000);
    if (!(arq === null || arq === void 0 ? void 0 : arq.id))
        throw new ErroIA('O provedor não recebeu o arquivo do lote.', true);
    const r = await pedir(d, `${d.base_url}/batches`, { method: 'POST', body: JSON.stringify({ input_file_id: arq.id, endpoint: '/v1/chat/completions', completion_window: '24h' }) }, buscar, 60000);
    if (!(r === null || r === void 0 ? void 0 : r.id))
        throw new ErroIA('O provedor não devolveu o número do lote.', true);
    return String(r.id);
}
const jsonl = (t) => String(t || '').split('\n').map((l) => { try {
    return l.trim() ? JSON.parse(l) : null;
}
catch (_a) {
    return null;
} }).filter(Boolean);
/** Consulta o lote; quando terminou, traz a resposta (ou o erro) de cada pedido. */
async function lerLote(d, id, buscar = fetch) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q;
    var _r;
    const seguro = encodeURIComponent(id);
    if (d.prov.formato === 'anthropic') {
        const r = await pedir(d, `${d.base_url}/messages/batches/${seguro}`, { method: 'GET' }, buscar, 30000);
        if ((r === null || r === void 0 ? void 0 : r.processing_status) !== 'ended')
            return { situacao: 'andando', resultados: {} };
        if (!r.results_url)
            return { situacao: 'falhou', resultados: {}, motivo: 'O lote terminou sem resultados.' };
        const resultados = {};
        for (const l of jsonl(await pedir(d, `${d.base_url}/messages/batches/${seguro}/results`, { method: 'GET' }, buscar, 120000, undefined, true))) {
            const res = l.result || {};
            resultados[String(l.custom_id)] = res.type === 'succeeded' ? respostaAnthropic(res.message, 0)
                : { erro: res.type === 'expired' ? 'O lote venceu antes deste pedido.' : `O provedor não respondeu este pedido (${String(((_b = (_a = res.error) === null || _a === void 0 ? void 0 : _a.error) === null || _b === void 0 ? void 0 : _b.message) || res.type || 'erro').slice(0, 160)}).` };
        }
        return { situacao: 'pronto', resultados };
    }
    const r = await pedir(d, `${d.base_url}/batches/${seguro}`, { method: 'GET' }, buscar, 30000);
    if (['validating', 'in_progress', 'finalizing', 'cancelling'].includes(r === null || r === void 0 ? void 0 : r.status))
        return { situacao: 'andando', resultados: {} };
    if ((r === null || r === void 0 ? void 0 : r.status) === 'failed')
        return { situacao: 'falhou', resultados: {}, motivo: String(((_e = (_d = (_c = r.errors) === null || _c === void 0 ? void 0 : _c.data) === null || _d === void 0 ? void 0 : _d[0]) === null || _e === void 0 ? void 0 : _e.message) || 'O provedor recusou o lote.').slice(0, 300) };
    // completed, expired ou cancelled: o que ficou pronto está no arquivo de saída; o resto, no de erros.
    const resultados = {};
    if (r === null || r === void 0 ? void 0 : r.output_file_id) {
        for (const l of jsonl(await pedir(d, `${d.base_url}/files/${encodeURIComponent(r.output_file_id)}/content`, { method: 'GET' }, buscar, 120000, undefined, true))) {
            const ok = l.response && Number(l.response.status_code) < 300;
            resultados[String(l.custom_id)] = ok ? respostaOpenAI(l.response.body, 0) : { erro: `O provedor não respondeu este pedido (${String(((_f = l.error) === null || _f === void 0 ? void 0 : _f.message) || ((_j = (_h = (_g = l.response) === null || _g === void 0 ? void 0 : _g.body) === null || _h === void 0 ? void 0 : _h.error) === null || _j === void 0 ? void 0 : _j.message) || ((_k = l.response) === null || _k === void 0 ? void 0 : _k.status_code) || 'erro').slice(0, 160)}).` };
        }
    }
    if (r === null || r === void 0 ? void 0 : r.error_file_id) {
        for (const l of jsonl(await pedir(d, `${d.base_url}/files/${encodeURIComponent(r.error_file_id)}/content`, { method: 'GET' }, buscar, 120000, undefined, true))) {
            (_l = resultados[_r = String(l.custom_id)]) !== null && _l !== void 0 ? _l : (resultados[_r] = { erro: `O provedor não respondeu este pedido (${String(((_m = l.error) === null || _m === void 0 ? void 0 : _m.message) || ((_q = (_p = (_o = l.response) === null || _o === void 0 ? void 0 : _o.body) === null || _p === void 0 ? void 0 : _p.error) === null || _q === void 0 ? void 0 : _q.message) || 'erro').slice(0, 160)}).` });
        }
    }
    return { situacao: 'pronto', resultados };
}
/** Instruções em bloco com a marca de cache da Anthropic. */
const sistemaComCache = (sistema) => [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }];
exports.sistemaComCache = sistemaComCache;
//# sourceMappingURL=ia.js.map