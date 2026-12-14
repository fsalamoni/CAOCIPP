// Laboratório, etapa 2: provedores, chaves, catálogo e orçamento. Provedores simulados (sem rede).
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/shared/labProvedores');
const ia = require('../lib/laboratorio/ia');

const CHAVE = 'sk-teste-1234567890abcdefWXYZ';

test('cadastro: provedores do Lexio e do cofrito, mais o Personalizado', () => {
    for (const id of ['openrouter', 'anthropic', 'openai', 'google', 'deepseek', 'kimi', 'qwen', 'groq', 'nvidia', 'mistral', 'xai', 'cohere', 'together', 'fireworks', 'perplexity', 'ollama', 'elevenlabs', 'fal', 'maritaca', 'personalizado']) {
        assert.ok(L.PROVEDORES[id], id);
    }
    assert.equal(L.ORDEM_PROVEDORES.length, 20);
    assert.equal(L.PROVEDORES.personalizado.url_editavel, true);
    assert.equal(L.PROVEDORES.ollama.base_url, '', 'Ollama exige endereço do órgão');
});

test('chave: limpa, mostra só o final e nunca vaza em mensagem', () => {
    assert.equal(L.limparChave(`  ${CHAVE} `), CHAVE);
    assert.throws(() => L.limparChave('curta'), L.Invalido);
    assert.throws(() => L.limparChave('sk com espaço longo'), L.Invalido);
    assert.equal(L.finalDaChave(CHAVE), 'WXYZ');
    const msg = L.semChave(`erro: chave ${CHAVE} recusada; outra sk-proj-ABCDEFGHIJKLMNOP`, CHAVE);
    assert.ok(!msg.includes(CHAVE));
    assert.ok(!msg.includes('ABCDEFGHIJKLMNOP'));
});

test('endereço: só https público (SSRF)', () => {
    assert.equal(L.validarUrl('https://ia.mp.br/v1/'), 'https://ia.mp.br/v1');
    for (const ruim of ['http://ia.mp.br/v1', 'https://localhost/v1', 'https://127.0.0.1/v1', 'https://169.254.169.254', 'https://10.0.0.2',
        'https://192.168.1.1', 'https://metadata.google.internal', 'https://[::1]/v1', 'https://u:s@ia.mp.br', 'https://2130706433', 'nada']) {
        assert.throws(() => L.validarUrl(ruim), L.Invalido, ruim);
    }
    assert.equal(L.ipPrivado('8.8.8.8'), false);
    assert.equal(L.ipPrivado('::ffff:10.1.1.1'), true);
    assert.equal(L.ipPrivado('fd00::1'), true);
});

test('catálogo: modelo limpo e normalização das listas de cada provedor', () => {
    const m = L.limparModelo({ id: ' gpt-x ', nome: '', entrada: -1, saida: '2', capacidades: ['texto', 'hack'] });
    assert.deepEqual(m, { id: 'gpt-x', nome: 'gpt-x', capacidades: ['texto'], saida: 2 });
    assert.throws(() => L.limparModelo({ id: '' }), L.Invalido);

    const or = L.normalizarModelos(L.PROVEDORES.openrouter, { data: [{ id: 'a/b', name: 'B', context_length: 1000, pricing: { prompt: '0.000001', completion: '0.000002' }, architecture: { input_modalities: ['text', 'image'] } }] });
    assert.deepEqual(or[0], { id: 'a/b', nome: 'B', contexto: 1000, entrada: 1, saida: 2, capacidades: ['texto', 'imagem'] });

    const oa = L.normalizarModelos(L.PROVEDORES.openai, { data: [{ id: 'gpt-4o' }, { id: 'text-embedding-3-small' }] });
    assert.equal(oa.find((x) => x.id === 'gpt-4o').entrada, 2.5, 'preço vem do cadastro');
    assert.deepEqual(oa.find((x) => x.id === 'text-embedding-3-small').capacidades, ['embedding']);

    const g = L.normalizarModelos(L.PROVEDORES.google, { data: [{ id: 'models/gemini-2.5-flash' }] });
    assert.equal(g[0].id, 'gemini-2.5-flash');
    assert.equal(L.normalizarModelos(L.PROVEDORES.ollama, { models: [{ name: 'llama3.2' }] })[0].id, 'llama3.2');
    assert.equal(L.normalizarModelos(L.PROVEDORES.anthropic, { data: [{ id: 'c', display_name: 'C' }] })[0].nome, 'C');
});

test('fonte da chave (D1): órgão, senão plataforma autorizada com orçamento, senão nada', () => {
    const aut = { provedores: ['openai'], orcamento_brl: 100 };
    assert.equal(L.resolverFonte({ provedor: 'openai', orgTemChave: true, plataformaTemChave: true, autorizacao: aut }), 'orgao');
    assert.equal(L.resolverFonte({ provedor: 'openai', orgTemChave: false, plataformaTemChave: true, autorizacao: aut }), 'plataforma');
    assert.equal(L.resolverFonte({ provedor: 'groq', orgTemChave: false, plataformaTemChave: true, autorizacao: aut }), null);
    assert.equal(L.resolverFonte({ provedor: 'openai', orgTemChave: false, plataformaTemChave: false, autorizacao: aut }), null);
    assert.equal(L.resolverFonte({ provedor: 'openai', orgTemChave: false, plataformaTemChave: true, autorizacao: { ...aut, orcamento_brl: 0 } }), null);
    assert.equal(L.resolverFonte({ provedor: 'openai', orgTemChave: false, plataformaTemChave: true, autorizacao: null }), null);
});

test('orçamento obrigatório e limites por pessoa', () => {
    assert.throws(() => L.limparOrcamento({}), L.Invalido);
    assert.throws(() => L.limparOrcamento({ mensal_brl: 100, pessoa_mes_brl: 200 }), L.Invalido);
    assert.deepEqual(L.limparOrcamento({ mensal_brl: '100.456', pessoa_dia_brl: 5 }), { mensal_brl: 100.46, pessoa_mes_brl: 0, pessoa_dia_brl: 5 });

    const base = { fonte: 'orgao', uid: 'u1', dia: '02', uso: {} };
    assert.match(L.motivoSemOrcamento({ ...base, orcamento: null }), /não definiu o orçamento/);
    assert.equal(L.motivoSemOrcamento({ ...base, orcamento: { mensal_brl: 10 } }), null);
    assert.match(L.motivoSemOrcamento({ ...base, orcamento: { mensal_brl: 10 }, uso: { orgao_brl: 10 } }), /acabou/);
    assert.match(L.motivoSemOrcamento({ ...base, orcamento: { mensal_brl: 10, pessoa_dia_brl: 1 }, uso: { pessoas: { u1: { dias: { '02': 1 } } } } }), /hoje/);
    assert.equal(L.motivoSemOrcamento({ ...base, orcamento: { mensal_brl: 10, pessoa_dia_brl: 1 }, uso: { pessoas: { u1: { dias: { '01': 1 } } } } }), null);
    assert.match(L.motivoSemOrcamento({ ...base, orcamento: { mensal_brl: 10, pessoa_mes_brl: 2 }, uso: { pessoas: { u1: { mes_brl: 2 } } } }), /neste mês/);

    const plat = { ...base, fonte: 'plataforma', orcamento: null };
    assert.equal(L.motivoSemOrcamento({ ...plat, autorizacao: { provedores: ['openai'], orcamento_brl: 50 } }), null, 'chave da plataforma usa o orçamento da plataforma');
    assert.match(L.motivoSemOrcamento({ ...plat, autorizacao: { provedores: ['openai'], orcamento_brl: 50 }, uso: { plataforma_brl: 50, orgao_brl: 0 } }), /plataforma/);
});

test('custo, mês de Brasília e avisos de 50/80/100%', () => {
    assert.equal(L.custoUsd({ entrada: 2, saida: 8 }, 1_000_000, 500_000), 6);
    assert.equal(L.custoUsd({}, 1000, 1000), 0);
    assert.equal(L.mesDe(new Date('2026-12-01T02:00:00Z')), '2026-11', '23h de 30/11 em Brasília');
    assert.equal(L.diaDe(new Date('2026-12-02T12:00:00Z')), '02');
    assert.deepEqual(L.avisosCruzados(40, 85, 100), [50, 80]);
    assert.deepEqual(L.avisosCruzados(40, 85, 100, [50]), [80]);
    assert.deepEqual(L.avisosCruzados(99, 120, 100, [50, 80]), [100]);
    assert.deepEqual(L.avisosCruzados(1, 2, 0), []);
});

function falso(respostas) {
    const pedidos = [];
    const buscar = async (url, init) => {
        pedidos.push({ url, init });
        const r = respostas.shift();
        return new Response(typeof r.corpo === 'string' ? r.corpo : JSON.stringify(r.corpo), { status: r.status || 200 });
    };
    return { buscar, pedidos };
}

test('adaptador OpenAI: corpo, cabeçalho e tokens', async () => {
    const { buscar, pedidos } = falso([{ corpo: { choices: [{ message: { content: 'oi' } }], usage: { prompt_tokens: 10, completion_tokens: 3 } } }]);
    const d = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    const r = await ia.chamarTexto(d, { modelo: 'gpt-4o', mensagens: [{ role: 'user', content: 'olá' }], sistema: 'seja breve', max_tokens: 5 }, buscar);
    assert.equal(r.texto, 'oi');
    assert.equal(r.tokens_entrada, 10);
    assert.equal(pedidos[0].url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(pedidos[0].init.headers.Authorization, `Bearer ${CHAVE}`);
    assert.equal(pedidos[0].init.redirect, 'error');
    const corpo = JSON.parse(pedidos[0].init.body);
    assert.deepEqual(corpo.messages[0], { role: 'system', content: 'seja breve' });
    assert.equal(corpo.max_tokens, 5);
});

test('14/12: resposta parada no limite de saída vem marcada como cortada (OpenAI e Anthropic)', async () => {
    const op = falso([
        { corpo: { choices: [{ message: { content: '' }, finish_reason: 'length' }], usage: { prompt_tokens: 10, completion_tokens: 4000 } } },
        { corpo: { choices: [{ message: { content: 'inteira' }, finish_reason: 'stop' }], usage: {} } },
    ]);
    const d = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    const vazia = await ia.chamarTexto(d, { modelo: 'g', mensagens: [{ role: 'user', content: 'oi' }] }, op.buscar);
    assert.equal(vazia.cortada, true);
    assert.equal(vazia.texto, '');
    assert.equal((await ia.chamarTexto(d, { modelo: 'g', mensagens: [{ role: 'user', content: 'oi' }] }, op.buscar)).cortada, undefined);
    const an = falso([{ corpo: { content: [{ type: 'text', text: 'pela met' }], stop_reason: 'max_tokens', usage: {} } }]);
    const ra = await ia.chamarTexto({ prov: L.PROVEDORES.anthropic, base_url: L.PROVEDORES.anthropic.base_url, chave: CHAVE }, { modelo: 'c', mensagens: [{ role: 'user', content: 'oi' }] }, an.buscar);
    assert.equal(ra.cortada, true);
});

test('14/12: limite de saída acima do que o modelo aceita repete uma vez com o limite do provedor', async () => {
    assert.equal(ia.limiteDoErro('max_tokens: 16000 > 8192, which is the maximum allowed number of output tokens for claude-3-5-sonnet-20241022', 16000), 8192);
    assert.equal(ia.limiteDoErro('max_tokens is too large: 20000. This model supports at most 16384 completion tokens, whereas you provided 20000.', 20000), 16384);
    assert.equal(ia.limiteDoErro('max_output_tokens inválido', 16000), 8192);
    assert.equal(ia.limiteDoErro('Invalid API key', 16000), 0);
    const { buscar, pedidos } = falso([
        { status: 400, corpo: { error: { message: 'max_tokens is too large: 20000. This model supports at most 16384 completion tokens.' } } },
        { corpo: { choices: [{ message: { content: '{"ok":1}' } }], usage: {} } },
    ]);
    const d = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    const r = await ia.chamarTexto(d, { modelo: 'limite-teste', mensagens: [{ role: 'user', content: 'oi' }], max_tokens: 20000, json: true }, buscar);
    assert.equal(r.texto, '{"ok":1}');
    const segundo = JSON.parse(pedidos[1].init.body);
    assert.equal(segundo.max_tokens, 16384);
    assert.deepEqual(segundo.response_format, { type: 'json_object' }, 'o modo JSON continua: a recusa era do limite');
});

test('adaptador Anthropic: /messages, x-api-key e versão', async () => {
    const { buscar, pedidos } = falso([{ corpo: { content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 4, output_tokens: 1 } } }]);
    const d = { prov: L.PROVEDORES.anthropic, base_url: L.PROVEDORES.anthropic.base_url, chave: CHAVE };
    const r = await ia.chamarTexto(d, { modelo: 'claude-x', mensagens: [{ role: 'user', content: 'oi' }], sistema: 's' }, buscar);
    assert.equal(r.texto, 'ok');
    assert.equal(pedidos[0].url, 'https://api.anthropic.com/v1/messages');
    assert.equal(pedidos[0].init.headers['x-api-key'], CHAVE);
    assert.equal(pedidos[0].init.headers['anthropic-version'], '2023-06-01');
    assert.deepEqual(JSON.parse(pedidos[0].init.body).system, [{ type: 'text', text: 's', cache_control: { type: 'ephemeral' } }]);
});

test('A1: cache de prompt — tokens lidos e gravados vêm à parte e o custo usa o preço de cada um', async () => {
    const an = falso([{ corpo: { content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 900, cache_creation_input_tokens: 50 } } }]);
    const ra = await ia.chamarTexto({ prov: L.PROVEDORES.anthropic, base_url: L.PROVEDORES.anthropic.base_url, chave: CHAVE }, { modelo: 'c', mensagens: [{ role: 'user', content: 'oi' }], sistema: 's' }, an.buscar);
    assert.deepEqual([ra.tokens_entrada, ra.tokens_cache_leitura, ra.tokens_cache_escrita], [100, 900, 50]);
    // OpenAI conta o cache dentro de prompt_tokens: sai de lá.
    const op = falso([{ corpo: { choices: [{ message: { content: 'oi' } }], usage: { prompt_tokens: 2000, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 1536 } } } }]);
    const ro = await ia.chamarTexto({ prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE }, { modelo: 'g', mensagens: [{ role: 'user', content: 'oi' }] }, op.buscar);
    assert.deepEqual([ro.tokens_entrada, ro.tokens_cache_leitura], [464, 1536]);
    // Preço: entrada 10, saída 20 (US$ por milhão). Anthropic: leitura a 10%, gravação a 125%.
    const m = { entrada: 10, saida: 20 };
    assert.equal(L.custoUsd(m, 1_000_000, 0, { leitura: 1_000_000, escrita: 1_000_000, formato: 'anthropic' }), 10 + 1 + 12.5);
    // Outros formatos: leitura a 50%, sem gravação paga; preço do catálogo vence o padrão.
    assert.equal(L.custoUsd(m, 0, 0, { leitura: 1_000_000, formato: 'openai' }), 5);
    assert.equal(L.custoUsd({ ...m, cache_leitura: 1 }, 0, 0, { leitura: 1_000_000, formato: 'openai' }), 1);
    // Sem cache, igual ao de antes.
    assert.equal(L.custoUsd(m, 1_000_000, 1_000_000), 30);
});

test('A2: modo JSON pedido a quem aceita; recusa 400 repete sem ele e lembra', async () => {
    const ok = { choices: [{ message: { content: '{"acao":"finalizar"}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
    const d = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    const a = falso([{ corpo: ok }]);
    await ia.chamarTexto(d, { modelo: 'aceita', mensagens: [{ role: 'user', content: 'JSON' }], json: true }, a.buscar);
    assert.deepEqual(JSON.parse(a.pedidos[0].init.body).response_format, { type: 'json_object' });
    const b = falso([{ status: 400, corpo: 'response_format not supported' }, { corpo: ok }, { corpo: ok }]);
    const r = await ia.chamarTexto(d, { modelo: 'recusa', mensagens: [{ role: 'user', content: 'JSON' }], json: true }, b.buscar);
    assert.equal(r.texto, '{"acao":"finalizar"}');
    assert.equal(JSON.parse(b.pedidos[1].init.body).response_format, undefined);
    await ia.chamarTexto(d, { modelo: 'recusa', mensagens: [{ role: 'user', content: 'JSON' }], json: true }, b.buscar);
    assert.equal(b.pedidos.length, 3, 'na segunda vez vai direto sem o modo JSON');
    // Sem json, nada muda no corpo.
    const c = falso([{ corpo: ok }]);
    await ia.chamarTexto(d, { modelo: 'x', mensagens: [{ role: 'user', content: 'oi' }] }, c.buscar);
    assert.equal(JSON.parse(c.pedidos[0].init.body).response_format, undefined);
});

test('A3: resposta ao vivo em eventos (OpenAI e Anthropic), com uso no fim; resposta inteira segue valendo', async () => {
    const sse = (linhas) => ({ buscar: async () => new Response(linhas.map((l) => `data: ${typeof l === 'string' ? l : JSON.stringify(l)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } }) });
    const vistos = [];
    const op = sse([{ choices: [{ delta: { content: 'Olá, ' } }] }, { choices: [{ delta: { content: 'mundo' } }] }, { choices: [], usage: { prompt_tokens: 50, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 20 } } }, '[DONE]']);
    const d = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    const r = await ia.chamarTexto(d, { modelo: 'g', mensagens: [{ role: 'user', content: 'oi' }], aoVivo: (t) => vistos.push(t) }, op.buscar);
    assert.deepEqual(vistos, ['Olá, ', 'Olá, mundo']);
    assert.deepEqual([r.texto, r.tokens_entrada, r.tokens_cache_leitura, r.tokens_saida], ['Olá, mundo', 30, 20, 2]);
    const an = sse([{ type: 'message_start', message: { usage: { input_tokens: 9, cache_read_input_tokens: 100 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } }, { type: 'message_delta', usage: { output_tokens: 1 } }]);
    const ra = await ia.chamarTexto({ prov: L.PROVEDORES.anthropic, base_url: L.PROVEDORES.anthropic.base_url, chave: CHAVE }, { modelo: 'c', mensagens: [{ role: 'user', content: 'oi' }], aoVivo: () => undefined }, an.buscar);
    assert.deepEqual([ra.texto, ra.tokens_entrada, ra.tokens_cache_leitura, ra.tokens_saida], ['ok', 9, 100, 1]);
    // Erro no meio do fluxo da Anthropic vira ErroIA.
    const er = sse([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]);
    const e = await ia.chamarTexto({ prov: L.PROVEDORES.anthropic, base_url: L.PROVEDORES.anthropic.base_url, chave: CHAVE }, { modelo: 'c', mensagens: [], aoVivo: () => undefined }, er.buscar).catch((x) => x);
    assert.ok(e instanceof ia.ErroIA && e.temporario);
    // Provedor que ignora o stream e devolve JSON: funciona igual, sem chamar aoVivo.
    const j = falso([{ corpo: { choices: [{ message: { content: 'inteira' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } }]);
    let chamado = false;
    const rj = await ia.chamarTexto(d, { modelo: 'h', mensagens: [{ role: 'user', content: 'oi' }], aoVivo: () => { chamado = true; } }, j.buscar);
    assert.equal(rj.texto, 'inteira');
    assert.equal(chamado, false);
    assert.equal(JSON.parse(j.pedidos[0].init.body).stream, true);
});

test('erro do provedor: mensagem clara, temporário ou não, sem a chave', async () => {
    const d = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    const e401 = await ia.chamarTexto(d, { modelo: 'm', mensagens: [] }, falso([{ status: 401, corpo: `Incorrect API key provided: ${CHAVE}` }]).buscar).catch((e) => e);
    assert.ok(e401 instanceof ia.ErroIA);
    assert.equal(e401.temporario, false);
    assert.match(e401.message, /recusou a chave/);
    assert.ok(!e401.message.includes(CHAVE));
    const e429 = await ia.chamarTexto(d, { modelo: 'm', mensagens: [] }, falso([{ status: 429, corpo: 'slow down' }]).buscar).catch((e) => e);
    assert.equal(e429.temporario, true);
});

test('listar e testar: lista do provedor, Ollama em /api/tags, voz e vídeo não geram texto', async () => {
    const d = { prov: L.PROVEDORES.groq, base_url: L.PROVEDORES.groq.base_url, chave: CHAVE };
    const { buscar } = falso([{ corpo: { data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'novo' }] } }]);
    const t = await ia.testarPelaLista(d, buscar);
    assert.equal(t.modelos, 2);
    assert.equal(ia.urlDaLista({ prov: L.PROVEDORES.ollama, base_url: 'https://ia.mp.br/v1', chave: '' }), 'https://ia.mp.br/api/tags');
    assert.equal(ia.urlDaLista({ prov: L.PROVEDORES.personalizado, base_url: 'https://ia.mp.br/v1', chave: '' }), 'https://ia.mp.br/v1/models');
    assert.equal(ia.urlDaLista({ prov: L.PROVEDORES.qwen, base_url: L.PROVEDORES.qwen.base_url, chave: CHAVE }), '');
    assert.equal(await ia.testarPelaLista({ prov: L.PROVEDORES.qwen, base_url: L.PROVEDORES.qwen.base_url, chave: CHAVE }), null);
    await assert.rejects(ia.chamarTexto({ prov: L.PROVEDORES.fal, base_url: L.PROVEDORES.fal.base_url, chave: CHAVE }, { modelo: 'x', mensagens: [] }), ia.ErroIA);
});

test('cofre: AES-256-GCM com a chave-mestra da variável', async () => {
    process.env.LAB_CHAVE_MESTRA = Buffer.alloc(32, 7).toString('base64');
    const cofre = require('../lib/laboratorio/cofre');
    assert.equal(cofre.cofreAtual(), 'env');
    const c = await cofre.cifrar(null, CHAVE);
    assert.equal(c.cofre, 'env');
    assert.ok(!JSON.stringify(c).includes(CHAVE));
    assert.equal(await cofre.decifrar(null, c), CHAVE);
    await assert.rejects(cofre.decifrar(null, { ...c, tag: Buffer.alloc(16).toString('base64') }));
    delete process.env.LAB_CHAVE_MESTRA;
});

test('A5: lote na Anthropic e na OpenAI (envio, consulta e resultados); outros provedores não aceitam', async () => {
    const an = { prov: L.PROVEDORES.anthropic, base_url: L.PROVEDORES.anthropic.base_url, chave: CHAVE };
    const op = { prov: L.PROVEDORES.openai, base_url: L.PROVEDORES.openai.base_url, chave: CHAVE };
    assert.equal(ia.aceitaLote(an), true);
    assert.equal(ia.aceitaLote(op), true);
    assert.equal(ia.aceitaLote({ prov: L.PROVEDORES.groq, base_url: L.PROVEDORES.groq.base_url, chave: CHAVE }), false);
    assert.equal(ia.aceitaLote({ ...op, base_url: 'https://outro.exemplo/v1' }), false, 'endereço personalizado não');
    const itens = [{ id: 'd1', sistema: 'S', max_tokens: 50, json: true, mensagens: [{ role: 'user', content: 'a' }] }, { id: 'd2', mensagens: [{ role: 'user', content: 'b' }] }];

    // Anthropic: um POST com os pedidos; consulta; resultados em JSONL.
    let f = falso([{ corpo: { id: 'msgbatch_1' } }]);
    assert.equal(await ia.enviarLote(an, 'claude-x', itens, f.buscar), 'msgbatch_1');
    const corpoA = JSON.parse(f.pedidos[0].init.body);
    assert.equal(f.pedidos[0].url, 'https://api.anthropic.com/v1/messages/batches');
    assert.deepEqual([corpoA.requests[0].custom_id, corpoA.requests[0].params.model, corpoA.requests[0].params.system[0].cache_control.type], ['d1', 'claude-x', 'ephemeral']);
    f = falso([{ corpo: { processing_status: 'in_progress' } }]);
    assert.equal((await ia.lerLote(an, 'msgbatch_1', f.buscar)).situacao, 'andando');
    f = falso([{ corpo: { processing_status: 'ended', results_url: 'https://x' } }, { corpo: [
        JSON.stringify({ custom_id: 'd1', result: { type: 'succeeded', message: { content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 10, output_tokens: 2 } } } }),
        JSON.stringify({ custom_id: 'd2', result: { type: 'expired' } }),
    ].join('\n') }]);
    let est = await ia.lerLote(an, 'msgbatch_1', f.buscar);
    assert.equal(f.pedidos[1].url, 'https://api.anthropic.com/v1/messages/batches/msgbatch_1/results', 'resultados pelo endereço oficial, não pelo informado');
    assert.deepEqual([est.situacao, est.resultados.d1.texto, est.resultados.d1.tokens_entrada], ['pronto', '{}', 10]);
    assert.match(est.resultados.d2.erro, /venceu/);

    // OpenAI: arquivo JSONL (multipart, sem Content-Type JSON) e o lote; saída e erros em arquivos.
    f = falso([{ corpo: { id: 'file-1' } }, { corpo: { id: 'batch_1' } }]);
    assert.equal(await ia.enviarLote(op, 'gpt-x', itens, f.buscar), 'batch_1');
    assert.ok(f.pedidos[0].init.body instanceof FormData);
    assert.equal(f.pedidos[0].init.headers['Content-Type'], undefined);
    const linhas = (await f.pedidos[0].init.body.get('file').text()).split('\n').map((l) => JSON.parse(l));
    assert.deepEqual([linhas[0].custom_id, linhas[0].url, linhas[0].body.response_format.type, linhas[1].body.response_format], ['d1', '/v1/chat/completions', 'json_object', undefined]);
    assert.deepEqual(JSON.parse(f.pedidos[1].init.body), { input_file_id: 'file-1', endpoint: '/v1/chat/completions', completion_window: '24h' });
    f = falso([{ corpo: { status: 'completed', output_file_id: 'out', error_file_id: 'err' } },
        { corpo: JSON.stringify({ custom_id: 'd1', response: { status_code: 200, body: { choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 8, completion_tokens: 1 } } } }) },
        { corpo: JSON.stringify({ custom_id: 'd2', error: { message: 'limite' } }) }]);
    est = await ia.lerLote(op, 'batch_1', f.buscar);
    assert.deepEqual([est.situacao, est.resultados.d1.texto, est.resultados.d1.tokens_entrada], ['pronto', 'ok', 8]);
    assert.match(est.resultados.d2.erro, /limite/);
    f = falso([{ corpo: { status: 'failed', errors: { data: [{ message: 'arquivo inválido' }] } } }]);
    est = await ia.lerLote(op, 'batch_1', f.buscar);
    assert.deepEqual([est.situacao, est.motivo], ['falhou', 'arquivo inválido']);
    await assert.rejects(ia.enviarLote({ prov: L.PROVEDORES.groq, base_url: L.PROVEDORES.groq.base_url, chave: CHAVE }, 'm', itens, f.buscar), /lote/);
});

test('B3: país de tratamento, declaração do servidor do órgão e regra do órgão', () => {
    for (const id of L.ORDEM_PROVEDORES) assert.ok(L.TRATAMENTO[id], `tratamento de ${id}`);
    const br = L.modeloDoCadastro('maritaca', 'sabia-4-br-sp');
    assert.equal(br.pais, 'BR');
    assert.equal(L.noBrasil('maritaca', br, undefined), true);
    assert.equal(L.noBrasil('maritaca', L.modeloDoCadastro('maritaca', 'sabia-4'), undefined), false, 'provedor brasileiro sem -br-sp não conta');
    assert.equal(L.noBrasil('openai', L.modeloDoCadastro('openai', 'gpt-4o-mini'), true), false, 'declaração só vale para servidor do órgão');
    assert.equal(L.noBrasil('personalizado', undefined, true), true);
    assert.equal(L.noBrasil('ollama', undefined, false), false);
    assert.equal(L.recusaResidencia('livre', true, false, 'x'), null);
    assert.equal(L.recusaResidencia('sensivel', false, false, 'x'), null);
    assert.match(L.recusaResidencia('sensivel', true, false, 'GPT'), /documento restrito.*GPT/);
    assert.match(L.recusaResidencia('tudo', false, false, 'GPT'), /todas as chamadas/);
    assert.equal(L.recusaResidencia('tudo', false, true, 'Sabiá'), null);
    assert.equal(L.residenciaDe('x'), 'livre');
});

test('B3: preço em reais não passa pela cotação; país não vem da tela', () => {
    const m = L.limparModelo({ id: 'sabia-4', entrada: 5, saida: 20, moeda: 'BRL', pais: 'BR' });
    assert.equal(m.moeda, 'BRL');
    assert.equal(m.pais, undefined);
    assert.equal(L.custoBrl(m, 1e6, 1e6, 5.5), 25);
    assert.equal(L.custoBrl({ entrada: 1, saida: 2 }, 1e6, 1e6, 5), 15);
});
