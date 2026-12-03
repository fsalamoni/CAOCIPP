"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sistemaComCache = exports.ErroIA = void 0;
exports.conteudoPara = conteudoPara;
exports.urlDaLista = urlDaLista;
exports.listarModelos = listarModelos;
exports.testarPelaLista = testarPelaLista;
exports.chamarEmbedding = chamarEmbedding;
exports.chamarTexto = chamarTexto;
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
function cabecalhos(d) {
    const h = { 'Content-Type': 'application/json' };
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
async function pedir(d, url, init, buscar, ms) {
    if (personalizado(d))
        await conferirHost(url);
    let res;
    try {
        res = await buscar(url, Object.assign(Object.assign({}, init), { headers: cabecalhos(d), redirect: 'error', signal: AbortSignal.timeout(ms) }));
    }
    catch (e) {
        const tempo = (e === null || e === void 0 ? void 0 : e.name) === 'TimeoutError' || (e === null || e === void 0 ? void 0 : e.name) === 'AbortError';
        throw new ErroIA(tempo ? 'O provedor demorou demais para responder.' : 'Não foi possível falar com o provedor.', true);
    }
    const corpo = (await res.text()).slice(0, 5000000);
    if (!res.ok) {
        const m = motivoHttp(res.status);
        const det = (0, labProvedores_1.semChave)(corpo, d.chave).replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new ErroIA(det ? `${m.msg} Detalhe: ${det}` : m.msg, m.temporario, res.status);
    }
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
    return { texto: '', vetores, tokens_entrada: Number((_b = (_a = r.usage) === null || _a === void 0 ? void 0 : _a.prompt_tokens) !== null && _b !== void 0 ? _b : (_c = r.usage) === null || _c === void 0 ? void 0 : _c.total_tokens) || 0, tokens_saida: 0, ms: Date.now() - t };
}
/** Chamada de texto (chat). */
/**
 * A2: modelos (endereço + id) que recusaram o modo JSON nesta instância; nas próximas chamadas vão sem ele.
 * ponytail: memória do processo, some ao reiniciar; o custo é uma recusa a mais por modelo.
 */
const semModoJson = new Set();
/**
 * Chamada de texto (chat). `json`: pede saída JSON garantida (A2) a quem aceita `response_format` (OpenAI e
 * compatíveis); se o servidor recusar com 400, repete sem e lembra. A Anthropic segue só pelas instruções.
 */
async function chamarTexto(d, a, buscar = fetch) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p;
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
            body: JSON.stringify(Object.assign(Object.assign({ model: a.modelo, max_tokens: max, temperature: (_b = a.temperatura) !== null && _b !== void 0 ? _b : 0.3 }, (a.sistema ? { system: (0, exports.sistemaComCache)(a.sistema) } : {})), { messages: mensagensPara('anthropic', a.mensagens) })),
        }, buscar, 120000);
        return {
            texto: (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''),
            tokens_entrada: Number((_c = r.usage) === null || _c === void 0 ? void 0 : _c.input_tokens) || 0,
            tokens_saida: Number((_d = r.usage) === null || _d === void 0 ? void 0 : _d.output_tokens) || 0,
            tokens_cache_leitura: Number((_e = r.usage) === null || _e === void 0 ? void 0 : _e.cache_read_input_tokens) || 0,
            tokens_cache_escrita: Number((_f = r.usage) === null || _f === void 0 ? void 0 : _f.cache_creation_input_tokens) || 0,
            ms: Date.now() - t,
        };
    }
    const chaveJson = `${d.base_url}|${a.modelo}`;
    const corpo = (json) => {
        var _a;
        return JSON.stringify(Object.assign(Object.assign({ model: a.modelo, max_tokens: max, temperature: (_a = a.temperatura) !== null && _a !== void 0 ? _a : 0.3, stream: false }, (json ? { response_format: { type: 'json_object' } } : {})), { messages: [...(a.sistema ? [{ role: 'system', content: a.sistema }] : []), ...mensagensPara('openai', a.mensagens)] }));
    };
    const comJson = !!a.json && !semModoJson.has(chaveJson);
    let r;
    try {
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(comJson) }, buscar, 120000);
    }
    catch (e) {
        if (!comJson || !(e instanceof ErroIA) || e.status !== 400)
            throw e;
        semModoJson.add(chaveJson);
        r = await pedir(d, `${d.base_url}/chat/completions`, { method: 'POST', body: corpo(false) }, buscar, 120000);
    }
    // A1: OpenAI, Google e outros compatíveis guardam o começo repetido sozinhos e informam quanto veio do cache.
    const entrada = Number((_g = r.usage) === null || _g === void 0 ? void 0 : _g.prompt_tokens) || 0;
    const lidos = Math.min(entrada, Number((_j = (_h = r.usage) === null || _h === void 0 ? void 0 : _h.prompt_tokens_details) === null || _j === void 0 ? void 0 : _j.cached_tokens) || 0);
    return {
        texto: String((_o = (_m = (_l = (_k = r.choices) === null || _k === void 0 ? void 0 : _k[0]) === null || _l === void 0 ? void 0 : _l.message) === null || _m === void 0 ? void 0 : _m.content) !== null && _o !== void 0 ? _o : ''),
        tokens_entrada: entrada - lidos,
        tokens_saida: Number((_p = r.usage) === null || _p === void 0 ? void 0 : _p.completion_tokens) || 0,
        tokens_cache_leitura: lidos,
        ms: Date.now() - t,
    };
}
/** Instruções em bloco com a marca de cache da Anthropic. */
const sistemaComCache = (sistema) => [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }];
exports.sistemaComCache = sistemaComCache;
//# sourceMappingURL=ia.js.map