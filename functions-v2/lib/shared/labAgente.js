"use strict";
// Agente na tela do Laboratório (docs/LABORATORIO.md, etapa 8): aparência do
// personagem e contexto da tela. Regras puras, testadas sem emulador.
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODULOS_CONTEXTO = exports.apareceEm = exports.AGENTE_PADRAO = exports.IMAGEM_MAX_BYTES = exports.ESTADOS_IMAGEM = exports.QUANDO_BALAO = exports.TAMANHOS = exports.FORMATOS = exports.InvalidoAgente = void 0;
exports.contrasteComBranco = contrasteComBranco;
exports.agenteDe = agenteDe;
exports.agenteLimpo = agenteLimpo;
exports.contextoLimpo = contextoLimpo;
class InvalidoAgente extends Error {
}
exports.InvalidoAgente = InvalidoAgente;
exports.FORMATOS = ['circulo', 'quadrado', 'gota', 'livre'];
exports.TAMANHOS = { p: 56, m: 80, g: 128 };
exports.QUANDO_BALAO = ['nunca', 'dia', 'sempre'];
exports.ESTADOS_IMAGEM = ['ocioso', 'pensando', 'erro', 'concluido'];
/** Imagem enviada: PNG, JPEG ou WebP (SVG recusado: pode levar script), até 220 KB. */
exports.IMAGEM_MAX_BYTES = 220 * 1024;
const IMAGEM_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const PAGINA_RE = /^[A-Za-z0-9_:-]{1,60}$/;
exports.AGENTE_PADRAO = Object.freeze({
    formato: 'circulo', cor: '#4338ca', cor_barra: '', tamanho: 'm', posicao: 'direita', animacao: true,
    balao: { texto: '', quando: 'nunca' }, paginas: 'todas', imagens: {},
});
/** Contraste WCAG entre a cor e o branco (o ícone e o texto do cabeçalho são brancos). */
function contrasteComBranco(hex) {
    const canal = (i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 1.05 / (0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5) + 0.05);
}
const um = (lista, v, padrao) => (lista.includes(String(v)) ? String(v) : padrao);
/** O que está gravado, com o padrão no que faltar. Nunca lança. */
function agenteDe(salvo) {
    var _a, _b;
    const s = salvo || {};
    const P = exports.AGENTE_PADRAO;
    return {
        formato: um(exports.FORMATOS, s.formato, P.formato),
        cor: HEX_RE.test(String(s.cor)) ? String(s.cor) : P.cor,
        cor_barra: HEX_RE.test(String(s.cor_barra)) ? String(s.cor_barra) : '',
        tamanho: um(['p', 'm', 'g'], s.tamanho, P.tamanho),
        posicao: s.posicao === 'esquerda' ? 'esquerda' : 'direita',
        animacao: typeof s.animacao === 'boolean' ? s.animacao : P.animacao,
        balao: { texto: String(((_a = s.balao) === null || _a === void 0 ? void 0 : _a.texto) || '').slice(0, 140), quando: um(exports.QUANDO_BALAO, (_b = s.balao) === null || _b === void 0 ? void 0 : _b.quando, 'nunca') },
        paginas: Array.isArray(s.paginas) ? s.paginas.filter((x) => PAGINA_RE.test(String(x))).slice(0, 60) : 'todas',
        imagens: Object.fromEntries(Object.entries(s.imagens || {}).filter(([k, v]) => (k === 'principal' || exports.ESTADOS_IMAGEM.includes(k)) && typeof v === 'string')),
    };
}
/**
 * Valida o que o administrador salva. Imagens: `undefined` mantém a atual, `null` tira,
 * data URL nova é conferida aqui e redimensionada depois pelo servidor (sharp).
 * Devolve a aparência (sem imagens) e as imagens novas a processar.
 */
function agenteLimpo(p) {
    var _a, _b, _c;
    const cor = String((p === null || p === void 0 ? void 0 : p.cor) || '').trim();
    if (!HEX_RE.test(cor))
        throw new InvalidoAgente('Cor: use o formato #RRGGBB.');
    if (contrasteComBranco(cor) < 4.5)
        throw new InvalidoAgente('Cor clara demais: o ícone branco fica ilegível. Escolha um tom mais escuro.');
    const barra = String((p === null || p === void 0 ? void 0 : p.cor_barra) || '').trim();
    if (barra && !HEX_RE.test(barra))
        throw new InvalidoAgente('Cor da barra: use o formato #RRGGBB.');
    if (barra && contrasteComBranco(barra) < 4.5)
        throw new InvalidoAgente('Cor da barra clara demais: o texto branco fica ilegível. Escolha um tom mais escuro.');
    const texto = String(((_a = p === null || p === void 0 ? void 0 : p.balao) === null || _a === void 0 ? void 0 : _a.texto) || '').replace(/\s+/g, ' ').trim();
    if (texto.length > 140)
        throw new InvalidoAgente('Balão de saudação: até 140 caracteres.');
    if (/[<>]/.test(texto))
        throw new InvalidoAgente('Balão de saudação: use só texto, sem os sinais < >.');
    if ((p === null || p === void 0 ? void 0 : p.paginas) !== 'todas' && (!Array.isArray(p === null || p === void 0 ? void 0 : p.paginas) || !p.paginas.length))
        throw new InvalidoAgente('Escolha em que páginas o agente aparece.');
    const base = agenteDe(Object.assign(Object.assign({}, p), { cor, cor_barra: barra, balao: { texto, quando: (_b = p === null || p === void 0 ? void 0 : p.balao) === null || _b === void 0 ? void 0 : _b.quando } }));
    const novas = {};
    const tirar = [];
    for (const k of ['principal', ...exports.ESTADOS_IMAGEM]) {
        const v = (_c = p === null || p === void 0 ? void 0 : p.imagens) === null || _c === void 0 ? void 0 : _c[k];
        if (v === undefined)
            continue;
        if (v === null) {
            tirar.push(k);
            continue;
        }
        const m = IMAGEM_RE.exec(String(v));
        if (!m)
            throw new InvalidoAgente('Imagem: use PNG, JPEG ou WebP (SVG não é aceito).');
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > exports.IMAGEM_MAX_BYTES)
            throw new InvalidoAgente('Imagem: até 220 KB.');
        novas[k] = buf;
    }
    const { imagens: _sem } = base, agente = __rest(base, ["imagens"]);
    return { agente, novas, tirar };
}
/** O agente aparece nesta página? `pagina`: chave da aba do órgão (o Processo Eletrônico é `processo-eletronico`). */
const apareceEm = (a, pagina) => a.paginas === 'todas' || a.paginas.includes(pagina);
exports.apareceEm = apareceEm;
// ---------- Contexto da tela
exports.MODULOS_CONTEXTO = ['pe', 'consultas', 'expedientes', 'parcerias'];
/** Contexto enviado pela tela: só a referência (o conteúdo é lido com a conferência de acesso). */
function contextoLimpo(v) {
    if (!v)
        return null;
    const modulo = String(v.modulo || '');
    const id = String(v.id || '');
    if (!exports.MODULOS_CONTEXTO.includes(modulo) || !/^[A-Za-z0-9_-]{1,64}$/.test(id))
        return null;
    const rotulo = String(v.rotulo || '').replace(/\s+/g, ' ').replace(/[<>{}]/g, '').trim().slice(0, 120) || 'Registro aberto';
    return { modulo: modulo, id, rotulo };
}
//# sourceMappingURL=labAgente.js.map