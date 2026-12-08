"use strict";
// ============================================================================
// Automações de tribunal — registro dos módulos, configuração do órgão e
// validação do que volta do computador da pessoa.
// ----------------------------------------------------------------------------
// Cada automação é um MÓDULO: lê um sistema de tribunal com a sessão da própria
// pessoa (Conector de PC ou extensão do navegador) e devolve campos com trecho-
// fonte, que passam por conferência e pela importação do módulo dono. Hoje há
// um: o fechamento do mês dos júris (Jurimetria, eproc TJRS). Um módulo novo
// entra em AUTOMACOES_TRIBUNAL com o seu leitor em shared/tribunal/.
// ============================================================================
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
exports.CAMPOS_PROPOSTA = exports.FECHAMENTO_PADRAO = exports.FLAG_AUTOMACOES_TRIBUNAL = exports.AUTOMACOES_TRIBUNAL = void 0;
exports.padraoSeguro = padraoSeguro;
exports.sanitizeFechamento = sanitizeFechamento;
exports.sanitizeProposta = sanitizeProposta;
exports.linhaDaImportacao = linhaDaImportacao;
const juriFechamento_1 = require("./juriFechamento");
const eprocProcesso_1 = require("./eprocProcesso");
exports.AUTOMACOES_TRIBUNAL = [
    {
        id: 'jurimetria.fechamento_mes',
        modulo: 'jurimetria',
        sistema: 'eproc',
        rotulo: 'Fim do mês: resultados dos júris',
        descricao: 'Para cada júri Pendente do mês, abre o processo no eproc com o login da pessoa e propõe realização, resultado, promotor(a), horário de término e matéria, com o trecho de onde saiu cada um.',
        modos: ['pc', 'extensao'],
    },
];
/** Flag da plataforma que liga as automações de tribunal (desligada por padrão). */
exports.FLAG_AUTOMACOES_TRIBUNAL = 'automacoes_tribunal_enabled';
exports.FECHAMENTO_PADRAO = {
    ativo: false,
    modos: { pc: true, extensao: true },
    eprocUrl: 'https://eproc1g.tjrs.jus.br/eproc/',
    campoPesquisa: 'txtNumProcessoPesquisaRapida',
    seletores: eprocProcesso_1.EPROC_PROCESSO_SELETORES_PADRAO,
    regras: juriFechamento_1.FECHAMENTO_REGRAS_PADRAO,
    realizacoes: { realizado: 'realizado', redesignado: 'redesignado', cancelado: 'cancelado', pendente: 'pendente' },
    intervaloSegundos: 8,
    retencaoDias: 90,
};
const ID_HTML = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
const PREFIXO = /^[A-Za-z0-9]{1,20}$/;
function urlJusBr(raw) {
    try {
        const u = new URL(String(raw !== null && raw !== void 0 ? raw : '').trim());
        return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.toLowerCase().endsWith('.jus.br');
    }
    catch (_a) {
        return false;
    }
}
function prefixos(v, padrao) {
    if (!Array.isArray(v))
        return padrao;
    const out = [...new Set(v.map((x) => String(x !== null && x !== void 0 ? x : '').trim().toUpperCase()).filter((x) => PREFIXO.test(x)))].slice(0, 10);
    return out.length ? out : padrao;
}
/** Expressão válida, curta e sem retrocesso catastrófico óbvio (quantificador aninhado). */
function padraoSeguro(p) {
    if (!p || p.length > 300)
        return false;
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(p))
        return false;
    try {
        new RegExp(p, 'i');
        return true;
    }
    catch (_a) {
        return false;
    }
}
function sanitizeRegras(v, siglasValidas) {
    var _a, _b, _c;
    const c = (v && typeof v === 'object' ? v : {});
    const P = juriFechamento_1.FECHAMENTO_REGRAS_PADRAO;
    let tipos = P.tipos;
    if (Array.isArray(c.tipos)) {
        const vistos = new Set();
        tipos = [];
        for (const t of c.tipos) {
            const o = (t && typeof t === 'object' ? t : {});
            const sigla = String((_a = o.sigla) !== null && _a !== void 0 ? _a : '').trim().slice(0, 40);
            if (!sigla || vistos.has(sigla) || (siglasValidas.length && !siglasValidas.includes(sigla)))
                continue;
            const padroes = Array.isArray(o.padroes) ? o.padroes.map((p) => String(p !== null && p !== void 0 ? p : '').trim()).filter(padraoSeguro).slice(0, 20) : [];
            if (!padroes.length)
                continue;
            vistos.add(sigla);
            tipos.push({ sigla, padroes });
            if (tipos.length >= 30)
                break;
        }
    }
    else if (siglasValidas.length) {
        tipos = P.tipos.filter((t) => siglasValidas.includes(t.sigla));
    }
    const tipoPadrao = String((_b = c.tipoPadrao) !== null && _b !== void 0 ? _b : '').trim();
    const tol = Number(c.toleranciaDias);
    const evento = String((_c = c.eventoSessao) !== null && _c !== void 0 ? _c : '').trim().slice(0, 120);
    return {
        eventoSessao: evento.length >= 5 ? evento : P.eventoSessao,
        docSentenca: prefixos(c.docSentenca, P.docSentenca),
        docAta: prefixos(c.docAta, P.docAta),
        docDenuncia: prefixos(c.docDenuncia, P.docDenuncia),
        docDigitalizado: prefixos(c.docDigitalizado, P.docDigitalizado),
        tipos,
        tipoPadrao: tipoPadrao === '' && c.tipoPadrao !== undefined
            ? ''
            : (!siglasValidas.length || siglasValidas.includes(tipoPadrao || P.tipoPadrao) ? (tipoPadrao || P.tipoPadrao) : ''),
        toleranciaDias: Number.isFinite(tol) ? Math.min(30, Math.max(0, Math.round(tol))) : P.toleranciaDias,
    };
}
function sanitizeFechamento(input, opcoes = {}) {
    const c = (input && typeof input === 'object' ? input : {});
    const P = exports.FECHAMENTO_PADRAO;
    const modos = (c.modos && typeof c.modos === 'object' ? c.modos : {});
    const sel = (c.seletores && typeof c.seletores === 'object' ? c.seletores : {});
    const r = (c.realizacoes && typeof c.realizacoes === 'object' ? c.realizacoes : {});
    const validas = opcoes.realizacoes || [];
    const real = (k) => {
        var _a;
        const v = String((_a = r[k]) !== null && _a !== void 0 ? _a : '').trim();
        return v && (!validas.length || validas.includes(v)) ? v : P.realizacoes[k];
    };
    const id = (v, padrao) => (ID_HTML.test(String(v !== null && v !== void 0 ? v : '')) ? String(v) : padrao);
    const intervalo = Number(c.intervaloSegundos);
    const retencao = Number(c.retencaoDias);
    return {
        ativo: c.ativo === true,
        modos: { pc: modos.pc !== false, extensao: modos.extensao !== false },
        eprocUrl: urlJusBr(c.eprocUrl) ? String(c.eprocUrl).trim().slice(0, 300) : P.eprocUrl,
        campoPesquisa: id(c.campoPesquisa, P.campoPesquisa),
        seletores: {
            tabelaEventos: id(sel.tabelaEventos, P.seletores.tabelaEventos),
            classeDocumento: id(sel.classeDocumento, P.seletores.classeDocumento),
        },
        regras: sanitizeRegras(c.regras, opcoes.siglas || []),
        realizacoes: { realizado: real('realizado'), redesignado: real('redesignado'), cancelado: real('cancelado'), pendente: real('pendente') },
        // Nunca mais rápido que 3 s por processo: ritmo de gente, não de robô.
        intervaloSegundos: Number.isFinite(intervalo) ? Math.min(120, Math.max(3, Math.round(intervalo))) : P.intervaloSegundos,
        retencaoDias: Number.isFinite(retencao) ? Math.min(365, Math.max(7, Math.round(retencao))) : P.retencaoDias,
    };
}
// ---------------------------------------------------------------------------
// Validação do que o computador devolve (nunca confiar no cliente)
// ---------------------------------------------------------------------------
const CERTEZAS = ['certo', 'provavel', 'conferir'];
const SITUACOES = ['ok', 'sem_sessao', 'redesignado', 'cancelado', 'pendente', 'sem_ata', 'ilegivel'];
exports.CAMPOS_PROPOSTA = ['realizacao', 'resultado', 'promotor', 'horario', 'tipo'];
const texto = (v, max) => String(v !== null && v !== void 0 ? v : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
function campoLimpo(v, max, valido) {
    const o = (v && typeof v === 'object' ? v : {});
    const valor = texto(o.valor, max);
    const certeza = CERTEZAS.includes(o.certeza) ? o.certeza : 'conferir';
    const candidatos = Array.isArray(o.candidatos) ? o.candidatos.map((c) => texto(c, max)).filter(Boolean).slice(0, 6) : undefined;
    return Object.assign({ valor: valor && valido(valor) ? valor : '', certeza: valor && valido(valor) ? certeza : 'conferir', trecho: texto(o.trecho, juriFechamento_1.TRECHO_MAX * 2 + 10), fonte: texto(o.fonte, 120) }, (candidatos && candidatos.length ? { candidatos } : {}));
}
/** Só valores da lista: valor de fora vira "a conferir" (o trecho fica); candidatos de fora saem. */
function daLista(c, lista) {
    if (!lista)
        return c;
    const { candidatos: todos } = c, resto = __rest(c, ["candidatos"]);
    const candidatos = (todos || []).filter((x) => lista.includes(x));
    const fora = !!c.valor && !lista.includes(c.valor);
    return Object.assign(Object.assign(Object.assign({}, resto), (fora ? { valor: '', certeza: 'conferir' } : {})), (candidatos.length ? { candidatos } : {}));
}
/**
 * Proposta recebida do computador, só com o que o SIGO aceita. Com `listas`, resultado e matéria fora das
 * listas do órgão viram "a conferir", com o trecho para a pessoa escolher na lista.
 */
function sanitizeProposta(input, listas) {
    const o = (input && typeof input === 'object' ? input : {});
    const c = (o.campos && typeof o.campos === 'object' ? o.campos : {});
    const situacao = SITUACOES.includes(o.situacao) ? o.situacao : 'sem_sessao';
    return {
        situacao,
        campos: {
            realizacao: campoLimpo(c.realizacao, 20, (s) => ['realizado', 'redesignado', 'cancelado', 'pendente'].includes(s)),
            resultado: daLista(campoLimpo(c.resultado, 80, () => true), listas === null || listas === void 0 ? void 0 : listas.resultados),
            promotor: campoLimpo(c.promotor, 160, (s) => /^[\p{L}' .-]{3,160}$/u.test(s)),
            horario: campoLimpo(c.horario, 5, (s) => /^([01]\d|2[0-3])h[0-5]\d$/.test(s)),
            tipo: daLista(campoLimpo(c.tipo, 40, () => true), listas === null || listas === void 0 ? void 0 : listas.tipos),
        },
        avisos: Array.isArray(o.avisos) ? o.avisos.map((a) => texto(a, 300)).filter(Boolean).slice(0, 12) : [],
    };
}
/**
 * Linha da importação para um item lido. Entram só os campos com valor certo
 * ou provável, ou ajustados pela pessoa; "a conferir" sem ajuste fica de fora
 * (célula vazia não muda nada no júri gravado).
 */
function linhaDaImportacao(item, cfg) {
    const linha = {
        'Número do processo': item.numero_processo,
        'Data do júri': item.data_juri,
    };
    const valor = (campo) => {
        var _a;
        const ajuste = (_a = item.ajustes) === null || _a === void 0 ? void 0 : _a[campo];
        if (typeof ajuste === 'string')
            return ajuste;
        const c = item.proposta.campos[campo];
        return c.certeza === 'conferir' ? '' : c.valor;
    };
    const realizacao = valor('realizacao');
    const mapa = cfg.realizacoes;
    if (realizacao)
        linha['Realização'] = mapa[realizacao] || realizacao;
    const resultado = valor('resultado');
    if (resultado)
        linha['Espécie'] = resultado;
    const promotor = valor('promotor');
    if (promotor)
        linha['Promotor'] = promotor;
    const horario = valor('horario');
    if (horario)
        linha['Horário de conclusão'] = horario;
    const tipo = valor('tipo');
    if (tipo)
        linha['Matéria'] = tipo;
    return Object.keys(linha).length > 2 ? linha : null;
}
//# sourceMappingURL=fechamentoConfig.js.map