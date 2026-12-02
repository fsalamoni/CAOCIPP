"use strict";
// ============================================================================
// Fluxo Recursal: configuração do módulo no órgão e as regras que o resto do
// servidor consulta. Cada caso do Fluxo Recursal é um processo eletrônico de um
// tipo escolhido pelo órgão: o rito, a timeline, os documentos e o PDF são os
// do Processo Eletrônico. Aqui só fica o que é do módulo: se está ligado, em
// que modo os casos andam, quais tipos são dele, as colunas do painel, as cores
// e se documentos e minutas são permitidos. Lógica pura, testada em
// test/fluxoRecursal.test.js; o cliente tem o espelho em src/lib/fluxoRecursal.js.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.MSG_DOCUMENTOS = exports.nomeFase = exports.ALERTAS_PADRAO = exports.PRAZO_PADRAO = exports.COR_NEUTRA = exports.MAX_ALERTAS = exports.MAX_FAIXAS = exports.MAX_ETIQUETAS = exports.MAX_CAMPOS_CARTAO = exports.MAX_FASES_COLUNA = exports.MAX_COLUNAS = exports.MAX_TIPOS = exports.MODOS = void 0;
exports.cor = cor;
exports.sanitizeConfig = sanitizeConfig;
exports.paginaPEVisivel = paginaPEVisivel;
exports.configDe = configDe;
exports.ativoNoOrgao = ativoNoOrgao;
exports.ehDoFluxo = ehDoFluxo;
exports.ocultoNasListasDoPE = ocultoNasListasDoPE;
exports.documentosDesligados = documentosDesligados;
exports.colunaDaFase = colunaDaFase;
exports.diasAte = diasAte;
exports.alertaDoPrazo = alertaDoPrazo;
exports.MODOS = ['painel', 'processo_eletronico'];
exports.MAX_TIPOS = 5;
exports.MAX_COLUNAS = 20;
exports.MAX_FASES_COLUNA = 40;
exports.MAX_CAMPOS_CARTAO = 4;
exports.MAX_ETIQUETAS = 12;
exports.MAX_FAIXAS = 4;
exports.MAX_ALERTAS = 5;
/** Cores do padrão do SIGO (docs/DESIGN_SYSTEM_V2.md): navy, cinzas e a paleta de status. */
exports.COR_NEUTRA = '#64748b';
exports.PRAZO_PADRAO = { vencido: '#7f1d1d', faixas: [{ dias: 5, cor: '#991b1b' }, { dias: 10, cor: '#c2410c' }] };
exports.ALERTAS_PADRAO = [15, 10, 5];
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const idValido = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
/** `#rgb` ou `#rrggbb` em minúsculas com seis dígitos; outra coisa, null. */
function cor(v) {
    if (typeof v !== 'string')
        return null;
    const s = v.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s))
        return s;
    if (/^#[0-9a-f]{3}$/.test(s))
        return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    return null;
}
/** Nome da fase para comparar: sem acento, sem caixa, espaços únicos. */
const nomeFase = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
exports.nomeFase = nomeFase;
/**
 * Configuração saneada, como vai ao banco. Lança Error com mensagem para a
 * pessoa quando falta o essencial (ligar sem tipo, coluna sem nome).
 */
function sanitizeConfig(input) {
    const o = (input && typeof input === 'object' ? input : {});
    const tipos = [...new Set((Array.isArray(o.tipos) ? o.tipos : []).filter(idValido))];
    if (tipos.length > exports.MAX_TIPOS)
        throw new Error(`O Fluxo Recursal aceita até ${exports.MAX_TIPOS} tipos de processo`);
    const ativo = o.ativo === true;
    if (ativo && !tipos.length)
        throw new Error('Escolha o tipo de processo do Fluxo Recursal antes de ligar o módulo');
    const colunasIn = Array.isArray(o.colunas) ? o.colunas : [];
    if (colunasIn.length > exports.MAX_COLUNAS)
        throw new Error(`O painel aceita até ${exports.MAX_COLUNAS} colunas`);
    const ids = new Set();
    const colunas = colunasIn.map((x, i) => {
        const c = (x && typeof x === 'object' ? x : {});
        const nome = texto(c.nome, 60);
        if (!nome)
            throw new Error(`Dê um nome à coluna ${i + 1}`);
        let id = typeof c.id === 'string' && /^[a-z0-9_-]{1,40}$/.test(c.id) ? c.id : '';
        if (!id || ids.has(id))
            id = `col${i + 1}`;
        while (ids.has(id))
            id = `${id}x`;
        ids.add(id);
        const fases = [...new Set((Array.isArray(c.fases) ? c.fases : []).map((f) => texto(f, 128)).filter(Boolean))].slice(0, exports.MAX_FASES_COLUNA);
        return { id, nome, cor: cor(c.cor) || exports.COR_NEUTRA, fases };
    });
    if (ativo && !colunas.length)
        throw new Error('Monte ao menos uma coluna do painel antes de ligar o módulo');
    const cartaoIn = (o.cartao && typeof o.cartao === 'object' ? o.cartao : {});
    const campoId = (v) => (typeof v === 'string' && /^[a-z0-9_]{1,24}$/.test(v) ? v : '');
    const etiquetasIn = Array.isArray(o.etiquetas) ? o.etiquetas : [];
    if (etiquetasIn.length > exports.MAX_ETIQUETAS)
        throw new Error(`O cartão aceita até ${exports.MAX_ETIQUETAS} etiquetas`);
    const etiquetas = etiquetasIn.map((x) => {
        const e = (x && typeof x === 'object' ? x : {});
        return { campo: campoId(e.campo), valor: texto(e.valor, 80), rotulo: texto(e.rotulo, 40), cor: cor(e.cor) || exports.COR_NEUTRA };
    }).filter((e) => e.campo && e.valor);
    const pc = (o.prazo_cores && typeof o.prazo_cores === 'object' ? o.prazo_cores : {});
    const faixas = (Array.isArray(pc.faixas) ? pc.faixas : exports.PRAZO_PADRAO.faixas).slice(0, exports.MAX_FAIXAS)
        .map((x) => {
        const f = (x && typeof x === 'object' ? x : {});
        return { dias: Math.round(Number(f.dias)), cor: cor(f.cor) || exports.COR_NEUTRA };
    })
        .filter((f) => Number.isFinite(f.dias) && f.dias >= 0 && f.dias <= 365)
        .sort((a, b) => a.dias - b.dias);
    const al = (o.alertas && typeof o.alertas === 'object' ? o.alertas : {});
    const dias = [...new Set((Array.isArray(al.dias) ? al.dias : exports.ALERTAS_PADRAO).map((d) => Math.round(Number(d))).filter((d) => Number.isFinite(d) && d >= 0 && d <= 60))]
        .sort((a, b) => b - a).slice(0, exports.MAX_ALERTAS);
    return {
        ativo,
        modo: exports.MODOS.includes(o.modo) ? o.modo : 'painel',
        tipos,
        colunas,
        documentos: o.documentos === true,
        cartao: {
            campos: [...new Set((Array.isArray(cartaoIn.campos) ? cartaoIn.campos : []).map(campoId).filter(Boolean))].slice(0, exports.MAX_CAMPOS_CARTAO),
            prazo: campoId(cartaoIn.prazo),
        },
        etiquetas,
        prazo_cores: { vencido: cor(pc.vencido) || exports.PRAZO_PADRAO.vencido, faixas },
        alertas: { dias },
    };
}
/**
 * Página do Processo Eletrônico visível na navegação do órgão: o motor ligado
 * (secretariaConfig.enabled) e o admin não a escondeu em Páginas e módulos
 * (moduleConfig.processo_eletronico.enabled === false). Ausente = visível.
 */
function paginaPEVisivel(org) {
    var _a, _b, _c;
    const o = org;
    return ((_a = o === null || o === void 0 ? void 0 : o.secretariaConfig) === null || _a === void 0 ? void 0 : _a.enabled) === true && ((_c = (_b = o === null || o === void 0 ? void 0 : o.moduleConfig) === null || _b === void 0 ? void 0 : _b.processo_eletronico) === null || _c === void 0 ? void 0 : _c.enabled) !== false;
}
/**
 * O que está gravado no órgão, lido sem lançar (o que não serve vira o padrão).
 * Com a página do Processo Eletrônico escondida, o modo vale "só pelo painel",
 * seja qual for o gravado: não há listas do PE por onde tramitar.
 */
function configDe(org) {
    const fr = org === null || org === void 0 ? void 0 : org.fluxoRecursal;
    let c;
    try {
        c = sanitizeConfig(fr);
    }
    catch (_a) {
        c = Object.assign(Object.assign({}, sanitizeConfig(Object.assign(Object.assign({}, fr), { ativo: false }))), { ativo: false });
    }
    return c.modo === 'processo_eletronico' && !paginaPEVisivel(org) ? Object.assign(Object.assign({}, c), { modo: 'painel' }) : c;
}
/** Módulo ligado e o motor do rito (Processo Eletrônico) também. */
function ativoNoOrgao(org) {
    var _a;
    const o = org;
    return ((_a = o === null || o === void 0 ? void 0 : o.secretariaConfig) === null || _a === void 0 ? void 0 : _a.enabled) === true && configDe(org).ativo;
}
/** O processo é um caso do Fluxo Recursal do órgão (módulo ligado e tipo do módulo)? */
function ehDoFluxo(org, proc) {
    const t = proc === null || proc === void 0 ? void 0 : proc.tipo_id;
    return typeof t === 'string' && !!t && ativoNoOrgao(org) && configDe(org).tipos.includes(t);
}
/** No modo "só pelo painel", os casos não aparecem nas listas do Processo Eletrônico. */
function ocultoNasListasDoPE(org, proc) {
    return ehDoFluxo(org, proc) && configDe(org).modo === 'painel';
}
/** Documentos e minutas desligados pelo responsável do órgão para os casos do Fluxo Recursal. */
function documentosDesligados(org, proc) {
    return ehDoFluxo(org, proc) && !configDe(org).documentos;
}
exports.MSG_DOCUMENTOS = 'Documentos e minutas estão desligados no Fluxo Recursal deste órgão. O responsável pelo órgão liga em Painel Administrativo, Fluxo Recursal.';
/**
 * Coluna do painel em que a fase aparece: pelo id da fase e, se o id não
 * estiver em nenhuma (rito de outra versão, modelo implantado depois), pelo
 * nome. Sem coluna, null (a tela mostra o caso em "Sem coluna").
 */
function colunaDaFase(colunas, fase) {
    var _a;
    if (!fase)
        return null;
    const id = String(fase.id || '');
    const porId = colunas.find((c) => c.fases.includes(id));
    if (porId)
        return porId.id;
    const n = (0, exports.nomeFase)(fase.nome);
    return (n && ((_a = colunas.find((c) => c.fases.some((f) => (0, exports.nomeFase)(f) === n))) === null || _a === void 0 ? void 0 : _a.id)) || null;
}
/** Dias corridos de `hoje` até a data `aaaa-mm-dd` (negativo = vencido); null sem data. */
function diasAte(data, hoje) {
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(data))
        return null;
    const a = Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10));
    const b = Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10));
    return Math.round((b - a) / 86400000);
}
/**
 * Prazo do caso que pede aviso hoje: o campo de data escolhido para o cartão,
 * faltando exatamente um dos dias de antecedência configurados, ou vencendo hoje.
 * Um aviso por marca, sem repetir nos dias entre elas.
 */
function alertaDoPrazo(cfg, proc, hoje) {
    if (!cfg.cartao.prazo)
        return null;
    const campo = (Array.isArray(proc.campos) ? proc.campos : []).find((c) => (c === null || c === void 0 ? void 0 : c.id) === cfg.cartao.prazo);
    const data = typeof (campo === null || campo === void 0 ? void 0 : campo.valor) === 'string' ? campo.valor.slice(0, 10) : '';
    const dias = diasAte(data, hoje);
    if (dias === null)
        return null;
    return dias === 0 || cfg.alertas.dias.includes(dias) ? { data, dias } : null;
}
//# sourceMappingURL=fluxoRecursal.js.map