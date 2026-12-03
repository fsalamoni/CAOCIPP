"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lerConectores = lerConectores;
exports.buscarSeguro = buscarSeguro;
exports.usarConector = usarConector;
exports.acoesConectores = acoesConectores;
const firestore_1 = require("firebase-admin/firestore");
const promises_1 = require("dns/promises");
const K = require("../shared/labConectores");
const cofre_1 = require("./cofre");
const ferramentas_1 = require("./ferramentas");
const EMULADOR = process.env.FUNCTIONS_EMULATOR === 'true';
const MAX_BYTES = 2 * 1024 * 1024;
const PRAZO_MS = 15000;
const MAX_TEXTO = 12000;
const UA = 'SIGO-Laboratorio/1.0';
async function lerConectores(db, orgId) {
    var _a;
    return K.configConectores((_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.conectores);
}
const refChave = (db, orgId, id) => db.collection('labChaves').doc(`${orgId}__conector_${id}`);
async function chaveDe(db, orgId, id) {
    const s = await refChave(db, orgId, id).get();
    return s.exists ? (0, cofre_1.decifrar)(db, s.data()) : '';
}
/** No emulador, o teste aponta os provedores para um servidor local (labTeste/conectores.base). */
async function baseTeste(db) {
    var _a;
    if (!EMULADOR)
        return null;
    return String(((_a = (await db.collection('labTeste').doc('conectores').get()).data()) === null || _a === void 0 ? void 0 : _a.base) || '') || null;
}
/**
 * fetch com as travas: só https (http só no emulador), host sem IP interno
 * (confere o DNS), redirecionamento seguido à mão (até 3, cada um conferido),
 * prazo e teto de tamanho. `dominios` restringe o host (leitura de endereço).
 * ponytail: o DNS é conferido antes do fetch, não no socket (janela de rebinding); agente HTTP próprio se virar risco real.
 */
async function buscarSeguro(url, init = {}, dominios) {
    var _a;
    let atual = url;
    for (let salto = 0; salto < 4; salto++) {
        let u;
        try {
            u = new URL(atual);
        }
        catch (_b) {
            throw new ferramentas_1.AvisoFerramenta('Endereço inválido.');
        }
        if (u.protocol !== 'https:' && !(EMULADOR && u.protocol === 'http:'))
            throw new ferramentas_1.AvisoFerramenta('Só endereços https.');
        if (u.username || u.password)
            throw new ferramentas_1.AvisoFerramenta('Endereço com usuário e senha não é aceito.');
        if (dominios && !K.dominioPermitido(u.hostname, dominios))
            throw new ferramentas_1.AvisoFerramenta(`O domínio ${u.hostname} não está na lista permitida pelo órgão.`);
        if (!EMULADOR) {
            const ips = await (0, promises_1.lookup)(u.hostname, { all: true }).catch(() => []);
            if (!ips.length)
                throw new ferramentas_1.AvisoFerramenta(`Não achei o endereço ${u.hostname}.`);
            if (ips.some((x) => K.ipProibido(x.address)))
                throw new ferramentas_1.AvisoFerramenta('Endereço de rede interna não é aceito.');
        }
        const r = await fetch(u, Object.assign(Object.assign({}, init), { redirect: 'manual', signal: AbortSignal.timeout(PRAZO_MS), headers: Object.assign({ 'User-Agent': UA }, (init.headers || {})) }))
            .catch((e) => { throw new ferramentas_1.AvisoFerramenta((e === null || e === void 0 ? void 0 : e.name) === 'TimeoutError' ? `${u.hostname} não respondeu em 15 s.` : `Não consegui falar com ${u.hostname}.`); });
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
            atual = new URL(r.headers.get('location'), u).toString();
            continue;
        }
        const leitor = (_a = r.body) === null || _a === void 0 ? void 0 : _a.getReader();
        const partes = [];
        let total = 0;
        while (leitor) {
            const { done, value } = await leitor.read();
            if (done)
                break;
            total += value.length;
            if (total > MAX_BYTES) {
                await leitor.cancel();
                throw new ferramentas_1.AvisoFerramenta('Resposta maior que 2 MB: não li.');
            }
            partes.push(value);
        }
        return { status: r.status, tipo: r.headers.get('content-type') || '', corpo: Buffer.concat(partes).toString('utf8'), url: u.toString(), headers: r.headers };
    }
    throw new ferramentas_1.AvisoFerramenta('Redirecionamentos demais.');
}
const json = (corpo) => { try {
    return JSON.parse(corpo);
}
catch (_a) {
    return null;
} };
const falha = (nome, status) => new ferramentas_1.AvisoFerramenta(status === 401 || status === 403 ? `${nome} recusou a chave (confira em Painel Administrativo › Laboratório › Conectores).`
    : status === 429 ? `${nome} limitou as chamadas agora (cota do plano). Tente mais tarde.` : `${nome} respondeu com erro ${status}.`);
// ---------------------------------------------------------------- operações
async function webBuscar(c, cfg, consulta) {
    var _a, _b, _c, _d;
    if (!consulta)
        throw new ferramentas_1.AvisoFerramenta('Diga o que pesquisar.');
    const chave = await chaveDe(c.db, c.orgId, 'web');
    const base = await baseTeste(c.db);
    const prov = cfg.web.provedor;
    const nomeP = K.PROVEDORES_WEB[prov];
    let itens = [];
    if (prov === 'tavily') {
        const r = await buscarSeguro(`${base || 'https://api.tavily.com'}/search`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` }, body: JSON.stringify({ query: consulta, max_results: 5 }) });
        if (r.status !== 200)
            throw falha(nomeP, r.status);
        itens = (((_a = json(r.corpo)) === null || _a === void 0 ? void 0 : _a.results) || []).map((x) => ({ titulo: x.title, url: x.url, resumo: x.content }));
    }
    else if (prov === 'serper') {
        const r = await buscarSeguro(`${base || 'https://google.serper.dev'}/search`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-KEY': chave }, body: JSON.stringify({ q: consulta, gl: 'br', hl: 'pt-br', num: 5 }) });
        if (r.status !== 200)
            throw falha(nomeP, r.status);
        itens = (((_b = json(r.corpo)) === null || _b === void 0 ? void 0 : _b.organic) || []).map((x) => ({ titulo: x.title, url: x.link, resumo: x.snippet }));
    }
    else {
        const r = await buscarSeguro(`${base || 'https://api.search.brave.com'}/res/v1/web/search?q=${encodeURIComponent(consulta)}&count=5&country=BR&search_lang=pt-br`, { headers: { Accept: 'application/json', 'X-Subscription-Token': chave } });
        if (r.status !== 200)
            throw falha(nomeP, r.status);
        itens = (((_d = (_c = json(r.corpo)) === null || _c === void 0 ? void 0 : _c.web) === null || _d === void 0 ? void 0 : _d.results) || []).map((x) => ({ titulo: x.title, url: x.url, resumo: x.description }));
    }
    itens = itens.filter((x) => x.url && /^https?:\/\//.test(x.url)).slice(0, 5);
    if (!itens.length)
        throw new ferramentas_1.AvisoFerramenta(`A pesquisa na web por "${consulta}" não trouxe resultados.`);
    const texto = itens.map((x, i) => `${i + 1}. ${String(x.titulo || x.url).slice(0, 200)}\n${x.url}\n${String(x.resumo || '').replace(/<[^>]+>/g, '').slice(0, 1500)}`).join('\n\n');
    return { titulo: `Web (${nomeP}): ${consulta.slice(0, 80)}`, texto, link: itens[0].url };
}
async function datajud(c, numero) {
    var _a, _b;
    const n = K.numeroCnj(numero);
    const chave = await chaveDe(c.db, c.orgId, 'datajud');
    const base = await baseTeste(c.db);
    const r = await buscarSeguro(`${base || 'https://api-publica.datajud.cnj.jus.br'}/api_publica_${n.alias}/_search`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `APIKey ${chave}` },
        body: JSON.stringify({ query: { match: { numeroProcesso: n.numero } }, size: 3 }),
    });
    if (r.status !== 200)
        throw falha('DataJud', r.status);
    const hits = (((_b = (_a = json(r.corpo)) === null || _a === void 0 ? void 0 : _a.hits) === null || _b === void 0 ? void 0 : _b.hits) || []).map((h) => h._source || {});
    if (!hits.length)
        throw new ferramentas_1.AvisoFerramenta(`O DataJud (${n.alias.toUpperCase()}) não tem o processo ${numero}. Processos em segredo de justiça não aparecem.`);
    const texto = hits.map((s) => {
        var _a, _b;
        const movs = (s.movimentos || []).slice().sort((a, b) => String(b.dataHora).localeCompare(String(a.dataHora))).slice(0, 15);
        return [
            `Processo ${s.numeroProcesso || n.numero} · ${s.tribunal || n.alias.toUpperCase()} · ${s.grau || ''}`,
            `Classe: ${((_a = s.classe) === null || _a === void 0 ? void 0 : _a.nome) || '—'}`, `Órgão julgador: ${((_b = s.orgaoJulgador) === null || _b === void 0 ? void 0 : _b.nome) || '—'}`,
            `Ajuizamento: ${String(s.dataAjuizamento || '—').slice(0, 10)}`,
            `Assuntos: ${(s.assuntos || []).map((a) => a === null || a === void 0 ? void 0 : a.nome).filter(Boolean).join('; ') || '—'}`,
            `Últimos movimentos:\n${movs.map((m) => `- ${String(m.dataHora || '').slice(0, 10)} ${m.nome || ''}`).join('\n') || '—'}`,
        ].join('\n');
    }).join('\n\n');
    return { titulo: `DataJud: ${numero}`, texto, link: null };
}
async function lerUrl(c, cfg, url) {
    if (!url)
        throw new ferramentas_1.AvisoFerramenta('Diga o endereço.');
    const base = await baseTeste(c.db);
    let alvo = url;
    if (base) {
        // Teste: confere o domínio do endereço pedido e lê do servidor local (/pagina/{host}{caminho}).
        const u = new URL(url);
        if (!K.dominioPermitido(u.hostname, cfg.url.dominios))
            throw new ferramentas_1.AvisoFerramenta(`O domínio ${u.hostname} não está na lista permitida pelo órgão.`);
        alvo = `${base}/pagina/${u.hostname}${u.pathname}`;
    }
    const r = await buscarSeguro(alvo, { headers: { Accept: 'text/html, text/plain, application/json' } }, base ? undefined : cfg.url.dominios);
    if (r.status !== 200)
        throw new ferramentas_1.AvisoFerramenta(`A página respondeu com erro ${r.status}.`);
    if (!/text\/|json|xml/.test(r.tipo))
        throw new ferramentas_1.AvisoFerramenta('O endereço não é uma página de texto (PDF e arquivos vão ao acervo).');
    const { titulo, texto } = /html/.test(r.tipo) ? K.htmlParaTexto(r.corpo) : { titulo: '', texto: r.corpo };
    return { titulo: titulo || new URL(url).hostname, texto: texto.slice(0, MAX_TEXTO), link: base ? url : r.url };
}
async function github(c, cfg, op, a) {
    var _a;
    const chave = await chaveDe(c.db, c.orgId, 'github');
    const base = (await baseTeste(c.db)) || 'https://api.github.com';
    const h = { Authorization: `Bearer ${chave}`, 'X-GitHub-Api-Version': '2022-11-28' };
    const repo = String(a.repo || '').trim();
    if (repo && !cfg.github.repos.includes(repo))
        throw new ferramentas_1.AvisoFerramenta(`O repositório ${repo} não está na lista do órgão.`);
    if (op === 'github_buscar') {
        const texto = String(a.texto || a.consulta || '').trim().slice(0, 200);
        if (!texto)
            throw new ferramentas_1.AvisoFerramenta('Diga o que buscar.');
        const q = `${texto} ${(repo ? [repo] : cfg.github.repos).map((x) => `repo:${x}`).join(' ')}`;
        const r = await buscarSeguro(`${base}/search/issues?q=${encodeURIComponent(q)}&per_page=5`, { headers: Object.assign(Object.assign({}, h), { Accept: 'application/vnd.github+json' }) });
        if (r.status !== 200)
            throw falha('GitHub', r.status);
        const itens = ((_a = json(r.corpo)) === null || _a === void 0 ? void 0 : _a.items) || [];
        if (!itens.length)
            throw new ferramentas_1.AvisoFerramenta(`Nada no GitHub para "${texto}".`);
        return {
            titulo: `GitHub: ${texto.slice(0, 80)}`, link: itens[0].html_url,
            texto: itens.map((x) => `#${x.number} ${x.title} (${x.state})\n${x.html_url}\n${String(x.body || '').slice(0, 1200)}`).join('\n\n'),
        };
    }
    const caminho = String(a.caminho || '').replace(/^\/+/, '');
    if (!repo || !caminho || caminho.includes('..'))
        throw new ferramentas_1.AvisoFerramenta('Diga o repositório e o caminho do arquivo.');
    const r = await buscarSeguro(`${base}/repos/${repo}/contents/${caminho.split('/').map(encodeURIComponent).join('/')}`, { headers: Object.assign(Object.assign({}, h), { Accept: 'application/vnd.github.raw+json' }) });
    if (r.status === 404)
        throw new ferramentas_1.AvisoFerramenta(`Não achei ${caminho} em ${repo}.`);
    if (r.status !== 200)
        throw falha('GitHub', r.status);
    return { titulo: `${repo}/${caminho}`, texto: r.corpo.slice(0, MAX_TEXTO), link: `https://github.com/${repo}/blob/HEAD/${caminho}` };
}
// A9: OAuth 2.1 com credenciais do cliente (servidor a servidor, sem tela de login). O endereço do token vem da
// configuração ou da descoberta (RFC 8414); o pedido leva `resource` (RFC 8707) e o escopo. O segredo nunca vai à IA.
// ponytail: token guardado na memória da instância até perto de expirar; cada instância nova pede o seu.
const tokensMcp = new Map();
async function tokenMcp(c, s, renovar = false) {
    var _a;
    const chave = await chaveDe(c.db, c.orgId, `mcp_${s.id}`);
    if (s.auth !== 'oauth')
        return chave;
    const cred = K.credenciaisOAuth(chave);
    if (!cred)
        throw new ferramentas_1.AvisoFerramenta(`Guarde as credenciais OAuth do servidor MCP ${s.nome} como id_do_cliente:segredo.`);
    const k = `${c.orgId}/${s.id}/${K.finalDe(chave)}`;
    const guardado = tokensMcp.get(k);
    if (guardado && !renovar && guardado.ate > Date.now())
        return guardado.token;
    let tokenUrl = s.token_url;
    if (!tokenUrl) {
        const meta = await buscarSeguro(`${new URL(s.url).origin}/.well-known/oauth-authorization-server`, { headers: { Accept: 'application/json' } });
        tokenUrl = meta.status === 200 ? K.urlServidor((_a = json(meta.corpo)) === null || _a === void 0 ? void 0 : _a.token_endpoint) : '';
        if (!tokenUrl)
            throw new ferramentas_1.AvisoFerramenta(`O servidor MCP ${s.nome} não informou o endereço do token: preencha-o na configuração.`);
    }
    const corpo = new URLSearchParams(Object.assign({ grant_type: 'client_credentials', client_id: cred.id, client_secret: cred.segredo, resource: s.url }, (s.escopo ? { scope: s.escopo } : {})));
    const r = await buscarSeguro(tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: corpo.toString() });
    const t = json(r.corpo);
    if (r.status !== 200 || !(t === null || t === void 0 ? void 0 : t.access_token))
        throw new ferramentas_1.AvisoFerramenta(`O servidor de autorização do MCP ${s.nome} recusou as credenciais (${r.status}).`);
    tokensMcp.set(k, { token: String(t.access_token), ate: Date.now() + Math.max(60, Number(t.expires_in) || 3600) * 1000 - 30000 });
    return String(t.access_token);
}
/** Cliente MCP (HTTP "streamable"): initialize → initialized → método. Resposta em JSON ou em SSE. */
async function mcpChamar(c, s, metodo, params) {
    const cab = (token) => (Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, (token ? { Authorization: `Bearer ${token}` } : {})));
    let h = cab(await tokenMcp(c, s));
    const ler = (r, id) => {
        const msgs = /event-stream/.test(r.tipo)
            ? r.corpo.split('\n').filter((l) => l.startsWith('data:')).map((l) => json(l.slice(5).trim())).filter(Boolean)
            : [json(r.corpo)].flat().filter(Boolean);
        const m = msgs.find((x) => x.id === id);
        if (!m)
            throw new ferramentas_1.AvisoFerramenta(`O servidor MCP ${s.nome} não respondeu no formato esperado.`);
        if (m.error)
            throw new ferramentas_1.AvisoFerramenta(`O servidor MCP ${s.nome} recusou: ${String(m.error.message || 'erro').slice(0, 200)}`);
        return m.result || {};
    };
    const iniciar = () => buscarSeguro(s.url, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'SIGO Laboratório', version: '1.0' } } }) });
    let ini = await iniciar();
    // Token OAuth vencido ou revogado antes da hora: pede outro uma vez.
    if (ini.status === 401 && s.auth === 'oauth') {
        h = cab(await tokenMcp(c, s, true));
        ini = await iniciar();
    }
    if (ini.status !== 200)
        throw falha(`O servidor MCP ${s.nome}`, ini.status);
    ler(ini, 1);
    const sessao = ini.headers.get('mcp-session-id');
    const h2 = Object.assign(Object.assign({}, h), (sessao ? { 'Mcp-Session-Id': sessao } : {}));
    await buscarSeguro(s.url, { method: 'POST', headers: h2, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
    const r = await buscarSeguro(s.url, { method: 'POST', headers: h2, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: metodo, params }) });
    if (r.status !== 200)
        throw falha(`O servidor MCP ${s.nome}`, r.status);
    return ler(r, 2);
}
async function mcp(c, cfg, a) {
    const s = cfg.mcp.servidores.find((x) => x.id === String(a.servidor || ''));
    const f = s === null || s === void 0 ? void 0 : s.ferramentas.find((x) => x.nome === String(a.ferramenta || ''));
    if (!s || !(f === null || f === void 0 ? void 0 : f.aprovada))
        throw new ferramentas_1.AvisoFerramenta(`A ferramenta MCP "${a.servidor}/${a.ferramenta}" não está aprovada no órgão.`);
    const args = a.args && typeof a.args === 'object' && !Array.isArray(a.args) ? a.args : {};
    if (JSON.stringify(args).length > 4000)
        throw new ferramentas_1.AvisoFerramenta('Argumentos grandes demais para a ferramenta MCP.');
    const r = await mcpChamar(c, s, 'tools/call', { name: f.nome, arguments: args });
    const texto = (Array.isArray(r.content) ? r.content : []).map((x) => (x.type === 'text' ? String(x.text || '') : `[${x.type}]`)).join('\n').slice(0, MAX_TEXTO);
    if (r.isError)
        throw new ferramentas_1.AvisoFerramenta(`A ferramenta ${f.nome} devolveu erro: ${texto.slice(0, 200)}`);
    return { titulo: `MCP ${s.nome}: ${f.nome}`, texto: texto || '(sem texto)', link: null };
}
/** Uma operação de conector pedida pelo orquestrador. Falta de configuração ou falha externa = aviso na trilha. */
async function usarConector(c, cfg, op, a) {
    const prontos = K.conectoresProntos(cfg);
    const conector = op === 'web_buscar' ? 'web' : op === 'datajud_processo' ? 'datajud' : op === 'ler_url' ? 'url' : op === 'mcp' ? 'mcp' : 'github';
    if (!prontos.includes(conector))
        throw new ferramentas_1.AvisoFerramenta(`O conector ${K.NOME_CONECTOR[conector]} não está ligado no órgão.`);
    let r;
    try {
        r = op === 'web_buscar' ? await webBuscar(c, cfg, String(a.consulta || a.texto || '').trim().slice(0, 300))
            : op === 'datajud_processo' ? await datajud(c, String(a.numero || a.registro || ''))
                : op === 'ler_url' ? await lerUrl(c, cfg, String(a.url || '').trim())
                    : op === 'mcp' ? await mcp(c, cfg, a)
                        : await github(c, cfg, op, a);
    }
    catch (e) {
        if (e instanceof K.InvalidoConector)
            throw new ferramentas_1.AvisoFerramenta(e.message);
        throw e;
    }
    await c.db.collection('auditLogs').add({
        organization_id: c.orgId, user_id: c.uid, user_name: `${c.nome} (pelo assistente)`, action: 'LABORATORIO_CONECTOR_USADO',
        details: Object.assign(Object.assign({ conector, operacao: op }, (r.link ? { host: new URL(r.link).hostname } : {})), (op === 'mcp' ? { servidor: a.servidor, ferramenta: a.ferramenta } : {})),
        timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    return r;
}
// ---------------------------------------------------------------- configuração (quem configura)
/** conectores_obter, conectores_salvar, conector_chave, conector_testar, mcp_ferramentas. undefined = não é daqui. */
async function acoesConectores(c, p) {
    const labRef = c.db.collection('labConfig').doc(c.orgId);
    const audit = (action, details) => c.db.collection('auditLogs').add({ organization_id: c.orgId, user_id: c.uid, user_name: c.nome, action, details, timestamp: firestore_1.FieldValue.serverTimestamp() });
    const gravar = (cfg) => labRef.set({ conectores: Object.assign(Object.assign({}, cfg), { por: c.uid, em: firestore_1.FieldValue.serverTimestamp() }) }, { merge: true });
    const atual = await lerConectores(c.db, c.orgId);
    const resumo = (x) => ({ prontos: K.conectoresProntos(x), provedor_web: x.web.provedor, dominios: x.url.dominios.length, repos: x.github.repos.length, servidores: x.mcp.servidores.length });
    const servidor = (id) => {
        const s = atual.mcp.servidores.find((x) => x.id === String(id || ''));
        if (!s)
            throw new K.InvalidoConector('Servidor MCP não encontrado: salve-o antes.');
        return s;
    };
    if (p.action === 'conectores_obter') {
        return { config: atual, provedores: K.PROVEDORES_WEB, nomes: K.NOME_CONECTOR, limites: K.LIMITES, prontos: K.conectoresProntos(atual) };
    }
    if (p.action === 'conectores_salvar') {
        const novo = K.configConectores(p.config);
        // O fim da chave é do servidor; servidor MCP removido leva a chave junto.
        novo.web.final = atual.web.final;
        novo.datajud.final = atual.datajud.final;
        novo.github.final = atual.github.final;
        for (const s of novo.mcp.servidores) {
            const velho = atual.mcp.servidores.find((x) => x.id === s.id);
            s.final = (velho === null || velho === void 0 ? void 0 : velho.final) || '';
            // Ferramentas só entram pela lista que o servidor devolveu (mcp_ferramentas): a tela só muda "aprovada".
            s.ferramentas = ((velho === null || velho === void 0 ? void 0 : velho.ferramentas) || []).map((f) => { var _a; return (Object.assign(Object.assign({}, f), { aprovada: f.somente_leitura && !!((_a = s.ferramentas.find((x) => x.nome === f.nome)) === null || _a === void 0 ? void 0 : _a.aprovada) })); });
            if (velho && velho.url !== s.url)
                s.ferramentas = [];
        }
        for (const s of atual.mcp.servidores)
            if (!novo.mcp.servidores.some((x) => x.id === s.id))
                await refChave(c.db, c.orgId, `mcp_${s.id}`).delete();
        await gravar(novo);
        await audit('LABORATORIO_CONECTORES_SALVOS', resumo(novo));
        return { success: true, config: novo, prontos: K.conectoresProntos(novo) };
    }
    if (p.action === 'conector_chave') {
        const id = String(p.conector || '');
        const chave = String(p.chave || '').trim();
        if (chave.length > 500)
            throw new K.InvalidoConector('Chave longa demais.');
        const final = chave ? K.finalDe(chave) : '';
        if (id === 'web' || id === 'datajud' || id === 'github')
            atual[id].final = final;
        else if (id.startsWith('mcp_'))
            servidor(id.slice(4)).final = final;
        else
            throw new K.InvalidoConector('Conector desconhecido.');
        if (chave)
            await refChave(c.db, c.orgId, id).set(await (0, cofre_1.cifrar)(c.db, chave));
        else
            await refChave(c.db, c.orgId, id).delete();
        await gravar(atual);
        await audit(chave ? 'LABORATORIO_CONECTOR_CHAVE_SALVA' : 'LABORATORIO_CONECTOR_CHAVE_REMOVIDA', { conector: id });
        return { success: true, config: atual, prontos: K.conectoresProntos(atual) };
    }
    if (p.action === 'mcp_ferramentas') {
        const s = servidor(p.servidor);
        const r = await mcpChamar(c, s, 'tools/list', {}).catch((e) => { throw e instanceof ferramentas_1.AvisoFerramenta ? new K.InvalidoConector(e.message) : e; });
        const lista = Array.isArray(r.tools) ? r.tools : [];
        s.ferramentas = lista.slice(0, K.LIMITES.ferramentas_mcp).map((t) => {
            var _a, _b;
            const somente_leitura = ((_a = t.annotations) === null || _a === void 0 ? void 0 : _a.readOnlyHint) === true;
            return { nome: String(t.name || '').slice(0, 80), descricao: String(t.description || '').slice(0, 300), somente_leitura, aprovada: somente_leitura && !!((_b = s.ferramentas.find((f) => f.nome === t.name)) === null || _b === void 0 ? void 0 : _b.aprovada) };
        }).filter((f) => f.nome);
        await gravar(atual);
        return { success: true, config: atual, prontos: K.conectoresProntos(atual), total: lista.length };
    }
    if (p.action === 'conector_testar') {
        const id = String(p.conector || '');
        const inicio = Date.now();
        const ok = (detalhe) => ({ ok: true, ms: Date.now() - inicio, detalhe });
        try {
            if (id === 'web') {
                if (!atual.web.final)
                    throw new ferramentas_1.AvisoFerramenta('Cole a chave antes de testar.');
                const r = await webBuscar(c, atual, 'Ministério Público');
                return ok(`Respondeu: ${r.texto.split('\n')[0].slice(3, 80)}…`);
            }
            if (id === 'datajud') {
                if (!atual.datajud.final)
                    throw new ferramentas_1.AvisoFerramenta('Cole a chave antes de testar.');
                const base = await baseTeste(c.db);
                const r = await buscarSeguro(`${base || 'https://api-publica.datajud.cnj.jus.br'}/api_publica_tjrs/_search`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `APIKey ${await chaveDe(c.db, c.orgId, 'datajud')}` }, body: JSON.stringify({ size: 0 }) });
                if (r.status !== 200)
                    throw falha('DataJud', r.status);
                return ok('O DataJud aceitou a chave.');
            }
            if (id === 'github') {
                if (!atual.github.final || !atual.github.repos.length)
                    throw new ferramentas_1.AvisoFerramenta('Cole o token e ponha ao menos um repositório.');
                const base = (await baseTeste(c.db)) || 'https://api.github.com';
                const r = await buscarSeguro(`${base}/repos/${atual.github.repos[0]}`, { headers: { Authorization: `Bearer ${await chaveDe(c.db, c.orgId, 'github')}`, Accept: 'application/vnd.github+json' } });
                if (r.status !== 200)
                    throw falha('GitHub', r.status);
                return ok(`O GitHub abriu ${atual.github.repos[0]}.`);
            }
            if (id === 'url') {
                const u = String(p.url || '').trim() || `https://${atual.url.dominios.find((d) => !d.startsWith('*.')) || ''}/`;
                const r = await lerUrl(c, atual, u);
                return ok(`Li "${r.titulo}" (${r.texto.length} caracteres).`);
            }
            throw new K.InvalidoConector('Conector desconhecido.');
        }
        catch (e) {
            if (e instanceof ferramentas_1.AvisoFerramenta)
                return { ok: false, ms: Date.now() - inicio, detalhe: e.message };
            throw e;
        }
    }
    return undefined;
}
//# sourceMappingURL=conectores.js.map