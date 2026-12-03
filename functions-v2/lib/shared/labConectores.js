"use strict";
// ============================================================================
// Laboratório, etapa 13: conectores (docs/LABORATORIO.md, seção 6.16).
// Regras puras: configuração, domínios permitidos, número CNJ → tribunal do
// DataJud, HTML → texto e endereços proibidos. O servidor (laboratorio/conectores.ts) chama.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.finalDe = exports.OPS_CONECTORES = exports.LIMITES = exports.PROVEDORES_WEB = exports.NOME_CONECTOR = exports.CONECTORES = exports.InvalidoConector = void 0;
exports.dominioLimpo = dominioLimpo;
exports.dominioPermitido = dominioPermitido;
exports.configConectores = configConectores;
exports.credenciaisOAuth = credenciaisOAuth;
exports.urlServidor = urlServidor;
exports.conectoresProntos = conectoresProntos;
exports.operacoesConectores = operacoesConectores;
exports.numeroCnj = numeroCnj;
exports.ipProibido = ipProibido;
exports.htmlParaTexto = htmlParaTexto;
class InvalidoConector extends Error {
}
exports.InvalidoConector = InvalidoConector;
exports.CONECTORES = ['web', 'datajud', 'url', 'github', 'mcp'];
exports.NOME_CONECTOR = {
    web: 'Pesquisa na web', datajud: 'DataJud (CNJ)', url: 'Leitura de endereço', github: 'GitHub', mcp: 'Servidores MCP',
};
exports.PROVEDORES_WEB = { tavily: 'Tavily', serper: 'Serper (Google)', brave: 'Brave Search' };
exports.LIMITES = { dominios: 50, repos: 20, servidores: 5, ferramentas_mcp: 40 };
const txt = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const bool = (v) => v === true;
/** Domínio limpo: minúsculo, sem esquema, caminho ou porta; aceita "*.gov.br". */
function dominioLimpo(v) {
    const d = txt(v, 200).toLowerCase().replace(/^https?:\/\//, '').replace(/[/:?#].*$/, '').replace(/\.$/, '');
    return /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) ? d : '';
}
/** O host está na lista? "exemplo.gov.br" vale para ele e subdomínios; "*.gov.br" só para subdomínios. */
function dominioPermitido(host, lista) {
    const h = host.toLowerCase().replace(/\.$/, '');
    return lista.some((d) => (d.startsWith('*.') ? h.endsWith(d.slice(1)) : h === d || h.endsWith(`.${d}`)));
}
const repoLimpo = (v) => (/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(txt(v, 201)) ? txt(v, 201) : '');
const idMcp = (v, i) => (/^[a-z0-9_]{1,24}$/.test(String(v || '')) ? String(v) : `mcp${i + 1}`);
/** O que está guardado (tolerante a dado velho). `final` (fim da chave) só o servidor grava. */
function configConectores(v) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m;
    const prov = Object.keys(exports.PROVEDORES_WEB).includes((_a = v === null || v === void 0 ? void 0 : v.web) === null || _a === void 0 ? void 0 : _a.provedor) ? v.web.provedor : 'tavily';
    return {
        web: { ligado: bool((_b = v === null || v === void 0 ? void 0 : v.web) === null || _b === void 0 ? void 0 : _b.ligado), provedor: prov, final: txt((_c = v === null || v === void 0 ? void 0 : v.web) === null || _c === void 0 ? void 0 : _c.final, 8) },
        datajud: { ligado: bool((_d = v === null || v === void 0 ? void 0 : v.datajud) === null || _d === void 0 ? void 0 : _d.ligado), final: txt((_e = v === null || v === void 0 ? void 0 : v.datajud) === null || _e === void 0 ? void 0 : _e.final, 8) },
        url: { ligado: bool((_f = v === null || v === void 0 ? void 0 : v.url) === null || _f === void 0 ? void 0 : _f.ligado), dominios: [...new Set((Array.isArray((_g = v === null || v === void 0 ? void 0 : v.url) === null || _g === void 0 ? void 0 : _g.dominios) ? v.url.dominios : []).map(dominioLimpo).filter(Boolean))].slice(0, exports.LIMITES.dominios) },
        github: { ligado: bool((_h = v === null || v === void 0 ? void 0 : v.github) === null || _h === void 0 ? void 0 : _h.ligado), final: txt((_j = v === null || v === void 0 ? void 0 : v.github) === null || _j === void 0 ? void 0 : _j.final, 8), repos: [...new Set((Array.isArray((_k = v === null || v === void 0 ? void 0 : v.github) === null || _k === void 0 ? void 0 : _k.repos) ? v.github.repos : []).map(repoLimpo).filter(Boolean))].slice(0, exports.LIMITES.repos) },
        mcp: {
            ligado: bool((_l = v === null || v === void 0 ? void 0 : v.mcp) === null || _l === void 0 ? void 0 : _l.ligado),
            servidores: (Array.isArray((_m = v === null || v === void 0 ? void 0 : v.mcp) === null || _m === void 0 ? void 0 : _m.servidores) ? v.mcp.servidores : []).slice(0, exports.LIMITES.servidores).map((s, i) => ({
                id: idMcp(s === null || s === void 0 ? void 0 : s.id, i), nome: txt(s === null || s === void 0 ? void 0 : s.nome, 80) || `Servidor ${i + 1}`, url: urlServidor(s === null || s === void 0 ? void 0 : s.url), final: txt(s === null || s === void 0 ? void 0 : s.final, 8),
                auth: (s === null || s === void 0 ? void 0 : s.auth) === 'oauth' ? 'oauth' : 'token', token_url: (s === null || s === void 0 ? void 0 : s.token_url) ? urlServidor(s.token_url) : '',
                escopo: txt(s === null || s === void 0 ? void 0 : s.escopo, 200).replace(/[^\w:./ -]+/g, ''),
                ferramentas: (Array.isArray(s === null || s === void 0 ? void 0 : s.ferramentas) ? s.ferramentas : []).slice(0, exports.LIMITES.ferramentas_mcp).map((f) => ({
                    nome: txt(f === null || f === void 0 ? void 0 : f.nome, 80), descricao: txt(f === null || f === void 0 ? void 0 : f.descricao, 300), somente_leitura: bool(f === null || f === void 0 ? void 0 : f.somente_leitura),
                    // Só ferramenta de leitura é aprovada nesta etapa (as de escrita precisariam das três chaves da 6.14).
                    aprovada: bool(f === null || f === void 0 ? void 0 : f.aprovada) && bool(f === null || f === void 0 ? void 0 : f.somente_leitura),
                })).filter((f) => f.nome),
            })).filter((s, i, l) => s.url && l.findIndex((x) => x.id === s.id) === i),
        },
    };
}
/** A9: credenciais OAuth guardadas como "id_do_cliente:segredo" (o id não tem ":"). */
function credenciaisOAuth(chave) {
    const k = String(chave || '').indexOf(':');
    return k > 0 && k < chave.length - 1 ? { id: chave.slice(0, k), segredo: chave.slice(k + 1) } : null;
}
/** Endereço de servidor MCP: https (http://127.0.0.1 só serve ao teste: fora do emulador a busca recusa http e IP interno). */
function urlServidor(v) {
    const u = txt(v, 300);
    try {
        const x = new URL(u);
        if (x.protocol === 'https:' && !x.username && !x.password)
            return x.toString();
    }
    catch ( /* inválido */_a) { /* inválido */ }
    return /^http:\/\/127\.0\.0\.1:\d+\//.test(u) ? u : '';
}
/** Conectores prontos para o orquestrador: ligados e com o que precisam. */
function conectoresProntos(c) {
    return exports.CONECTORES.filter((k) => c[k].ligado && (k === 'web' ? !!c.web.final : k === 'datajud' ? !!c.datajud.final : k === 'url' ? c.url.dominios.length > 0
        : k === 'github' ? !!c.github.final && c.github.repos.length > 0 : c.mcp.servidores.some((s) => s.ferramentas.some((f) => f.aprovada))));
}
/** Operações para o orquestrador (mesmo formato das ferramentas dos módulos). */
function operacoesConectores(c) {
    const ops = [];
    for (const k of conectoresProntos(c)) {
        if (k === 'web')
            ops.push({ id: 'web_buscar', args: '{"consulta":"termos de busca"}', descricao: 'pesquisa na internet (até 5 resultados). Escreva só termos gerais: nunca nomes de pessoas, números de processos do órgão ou trechos do acervo' });
        if (k === 'datajud')
            ops.push({ id: 'datajud_processo', args: '{"numero":"NNNNNNN-DD.AAAA.J.TR.OOOO"}', descricao: 'dados públicos de um processo judicial no DataJud do CNJ: classe, órgão julgador, assuntos e movimentos' });
        if (k === 'url')
            ops.push({ id: 'ler_url', args: '{"url":"https://..."}', descricao: `texto de uma página, só destes domínios: ${c.url.dominios.join(', ')}` });
        if (k === 'github') {
            ops.push({ id: 'github_buscar', args: '{"texto":"palavras","repo":"dono/repositório (opcional)"}', descricao: `busca em issues e pull requests dos repositórios: ${c.github.repos.join(', ')}` });
            ops.push({ id: 'github_ler', args: '{"repo":"dono/repositório","caminho":"pasta/arquivo.md"}', descricao: 'conteúdo de um arquivo de um desses repositórios' });
        }
        if (k === 'mcp') {
            const lista = c.mcp.servidores.flatMap((s) => s.ferramentas.filter((f) => f.aprovada).map((f) => `${s.id}/${f.nome}${f.descricao ? ` (${f.descricao.slice(0, 120)})` : ''}`));
            ops.push({ id: 'mcp', args: '{"servidor":"id","ferramenta":"nome","args":{}}', descricao: `ferramenta aprovada de um servidor MCP do órgão: ${lista.join('; ')}` });
        }
    }
    return ops;
}
exports.OPS_CONECTORES = new Set(['web_buscar', 'datajud_processo', 'ler_url', 'github_buscar', 'github_ler', 'mcp']);
/** Número CNJ (com ou sem pontuação) → alias do DataJud (tribunais estaduais, federais, do trabalho e STJ). */
const UF = ['ac', 'al', 'ap', 'am', 'ba', 'ce', 'dft', 'es', 'go', 'ma', 'mt', 'ms', 'mg', 'pa', 'pb', 'pr', 'pe', 'pi', 'rj', 'rn', 'rs', 'ro', 'rr', 'sc', 'se', 'sp', 'to'];
function numeroCnj(v) {
    const d = String(v !== null && v !== void 0 ? v : '').replace(/\D/g, '');
    if (d.length !== 20)
        throw new InvalidoConector('Número CNJ inválido: são 20 dígitos (NNNNNNN-DD.AAAA.J.TR.OOOO).');
    const j = d[13];
    const tr = Number(d.slice(14, 16));
    let alias = '';
    if (j === '8' && tr >= 1 && tr <= 27)
        alias = `tj${UF[tr - 1]}`;
    else if (j === '4' && tr >= 1 && tr <= 6)
        alias = `trf${tr}`;
    else if (j === '5' && tr >= 1 && tr <= 24)
        alias = `trt${tr}`;
    else if (j === '3')
        alias = 'stj';
    if (!alias)
        throw new InvalidoConector('Tribunal fora do DataJud público nesta versão (estaduais, federais, do trabalho e STJ).');
    return { numero: d, alias };
}
/** IP privado, de loopback ou reservado (proteção contra o servidor ler a rede interna). */
function ipProibido(ip) {
    const v4 = ip.replace(/^::ffff:/, '');
    if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
        const [a, b] = v4.split('.').map(Number);
        return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
    }
    const x = ip.toLowerCase();
    return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('ff');
}
/** HTML → texto: tira script/style/nav, junta blocos, decodifica entidades comuns. */
function htmlParaTexto(html) {
    var _a;
    const titulo = (((_a = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)) === null || _a === void 0 ? void 0 : _a[1]) || '').replace(/\s+/g, ' ').trim();
    const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    const texto = html
        .replace(/<(script|style|noscript|svg|nav|footer|header|iframe)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => { var _a; return (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (_a = ent[e.toLowerCase()]) !== null && _a !== void 0 ? _a : m); })
        .replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { titulo: htmlParaTextoSimples(titulo), texto };
}
const htmlParaTextoSimples = (t) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
/** Fim da chave para mostrar na tela (nunca a chave). */
const finalDe = (chave) => chave.slice(-4);
exports.finalDe = finalDe;
//# sourceMappingURL=labConectores.js.map