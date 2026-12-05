"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.livreParaRegra = exports.SISTEMA_REGRAS = exports.AMOSTRA_REGRAS = exports.MAX_REGRAS = exports.ONDE = void 0;
exports.regrasLimpas = regrasLimpas;
exports.classificarPorRegras = classificarPorRegras;
exports.pedidoRegras = pedidoRegras;
exports.lerRegras = lerRegras;
/*
 * Regras de classificação do acervo (docs/LABORATORIO.md, 6.76): "a IA escreve a regra, o script executa".
 * Em vez de uma chamada de IA por documento, o órgão guarda regras ("se o nome, a pasta ou o começo do texto contém
 * X, o tipo é Y") e elas classificam todos os documentos sem IA. A IA entra uma vez: olha uma amostra e propõe as
 * regras; uma pessoa revisa e salva. Módulo puro: sem Firestore, sem rede.
 */
const labAcervo_1 = require("./labAcervo");
const labAnalise_1 = require("./labAnalise");
const labCampos_1 = require("./labCampos");
exports.ONDE = { qualquer: 'No nome, na pasta ou no começo do texto', nome: 'No nome do arquivo ou título', pasta: 'No caminho da pasta', texto: 'No começo do texto' };
exports.MAX_REGRAS = 80;
exports.AMOSTRA_REGRAS = 40;
const CAMPOS = [['tipo', 'tipos'], ['area', 'areas'], ['assunto', 'assuntos'], ['natureza', 'naturezas']];
const txt = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Regras válidas para a taxonomia do órgão. `tolerante` (resposta da IA): descarta o que não serve em vez de recusar. */
function regrasLimpas(v, tax, tolerante = false) {
    const out = [];
    const ids = new Set();
    for (const [i, x] of (Array.isArray(v) ? v : []).slice(0, tolerante ? 40 : exports.MAX_REGRAS + 1).entries()) {
        const contem = [...new Set((Array.isArray(x === null || x === void 0 ? void 0 : x.contem) ? x.contem : String((x === null || x === void 0 ? void 0 : x.contem) || '').split(/[,;\n]/)).map((s) => txt(s, 80)).filter((s) => (0, labAcervo_1.normalizar)(s).replace(/[^a-z0-9]/g, '').length >= 3))].slice(0, 12);
        const r = {
            id: /^[a-z0-9_-]{1,40}$/i.test(String((x === null || x === void 0 ? void 0 : x.id) || '')) && !ids.has(String(x.id)) ? String(x.id) : `r${Date.now().toString(36)}${i}`,
            nome: txt(x === null || x === void 0 ? void 0 : x.nome, 80) || contem.slice(0, 3).join(', '), onde: Object.keys(exports.ONDE).includes(x === null || x === void 0 ? void 0 : x.onde) ? x.onde : 'qualquer',
            contem, todas: (x === null || x === void 0 ? void 0 : x.todas) === true, tipo: null, area: null, assunto: null, natureza: null, origem: (x === null || x === void 0 ? void 0 : x.origem) === 'ia' ? 'ia' : 'pessoa',
        };
        let invalido = '';
        for (const [campo, lista] of CAMPOS) {
            const s = txt(x === null || x === void 0 ? void 0 : x[campo], 80);
            if (!s)
                continue;
            const achado = tax[lista].find((t) => t.toLowerCase() === s.toLowerCase());
            if (achado)
                r[campo] = achado;
            else
                invalido = `"${s}" não está na taxonomia do órgão (${campo}).`;
        }
        const semEfeito = !r.tipo && !r.area && !r.assunto && !r.natureza;
        if (tolerante) {
            if (!contem.length || semEfeito)
                continue;
        }
        else {
            if (invalido)
                throw new labAnalise_1.InvalidoAnalise(`Regra "${r.nome}": ${invalido}`);
            if (!contem.length)
                throw new labAnalise_1.InvalidoAnalise(`Regra "${r.nome || i + 1}": informe ao menos uma palavra com 3 letras ou mais.`);
            if (semEfeito)
                throw new labAnalise_1.InvalidoAnalise(`Regra "${r.nome}": escolha ao menos um valor da classificação.`);
        }
        ids.add(r.id);
        out.push(r);
    }
    if (!tolerante && out.length > exports.MAX_REGRAS)
        throw new labAnalise_1.InvalidoAnalise(`O limite é de ${exports.MAX_REGRAS} regras.`);
    return out;
}
const casa = (r, a) => {
    const onde = r.onde === 'qualquer' ? `${a.nome}\n${a.pasta}\n${a.texto}` : a[r.onde];
    const tem = (t) => onde.includes((0, labAcervo_1.normalizar)(t));
    return r.todas ? r.contem.every(tem) : r.contem.some(tem);
};
/**
 * Classifica por regra: as regras do órgão na ordem (a primeira que casa preenche cada campo ainda vazio) e, por
 * último, o tipo do cabeçalho (6.75) quando existe na taxonomia. Devolve null se nada casou.
 */
function classificarPorRegras(regras, alvo, tax) {
    const a = { nome: (0, labAcervo_1.normalizar)(alvo.nome), pasta: (0, labAcervo_1.normalizar)(alvo.pasta || ''), texto: (0, labAcervo_1.normalizar)((alvo.texto || '').slice(0, 1500)) };
    const c = { tipo: null, area: null, assunto: null, natureza: null };
    const usadas = [];
    for (const r of regras) {
        if (!CAMPOS.some(([campo]) => r[campo] && !c[campo]) || !casa(r, a))
            continue;
        for (const [campo, lista] of CAMPOS)
            if (r[campo] && !c[campo] && tax[lista].includes(r[campo]))
                c[campo] = r[campo];
        usadas.push(r.nome);
    }
    if (!c.tipo && alvo.tipo_documento) {
        c.tipo = (0, labCampos_1.tipoDaTaxonomia)(alvo.tipo_documento, tax.tipos);
        if (c.tipo)
            usadas.push('Tipo do cabeçalho');
    }
    return usadas.length ? { classificacao: c, regras: usadas.slice(0, 6) } : null;
}
// ── A IA propõe as regras (uma chamada por amostra) ─────────────────────────
exports.SISTEMA_REGRAS = [
    'Você escreve regras simples de classificação de documentos para um órgão do Ministério Público brasileiro.',
    'As regras serão executadas por um programa, sem IA: cada regra procura palavras no nome do arquivo, no caminho da pasta ou no começo do texto e atribui valores da classificação.',
    'Responda APENAS com um objeto JSON válido {"regras":[...]}, sem texto antes ou depois.',
    'Use só valores das listas dadas. Prefira palavras específicas e estáveis (como aparecem nos documentos); evite palavras genéricas que casariam com quase tudo.',
    'Não use nomes de pessoas, CPF nem outros dados pessoais como palavra de regra.',
].join(' ');
function pedidoRegras(a) {
    const formato = { regras: [{ nome: 'rótulo curto', onde: 'nome | pasta | texto | qualquer', contem: ['palavra ou expressão'], todas: false, tipo: 'um de TIPOS ou vazio', area: 'uma de ÁREAS ou vazio', assunto: 'um de ASSUNTOS ou vazio', natureza: 'uma de NATUREZAS ou vazio' }] };
    return [
        `TIPOS: ${JSON.stringify(a.taxonomia.tipos)}`, `ÁREAS: ${JSON.stringify(a.taxonomia.areas)}`,
        `ASSUNTOS: ${JSON.stringify(a.taxonomia.assuntos)}`, `NATUREZAS: ${JSON.stringify(a.taxonomia.naturezas)}`,
        `FORMATO DA RESPOSTA: ${JSON.stringify(formato)}`,
        a.existentes.length ? `REGRAS QUE JÁ EXISTEM (não repita): ${JSON.stringify(a.existentes.map((r) => ({ onde: r.onde, contem: r.contem, tipo: r.tipo, area: r.area, assunto: r.assunto })))}` : '',
        'Proponha até 15 regras que classifiquem o maior número de documentos como os da amostra. Item com "classificacao" já foi classificado e serve de gabarito.',
        `AMOSTRA: ${JSON.stringify(a.amostra.map((x) => { var _a, _b, _c; return (Object.assign({ nome: x.nome.slice(0, 160), pasta: x.pasta.slice(0, 160), inicio: x.inicio.replace(/\s+/g, ' ').slice(0, 300) }, (((_a = x.classificacao) === null || _a === void 0 ? void 0 : _a.tipo) || ((_b = x.classificacao) === null || _b === void 0 ? void 0 : _b.area) || ((_c = x.classificacao) === null || _c === void 0 ? void 0 : _c.assunto) ? { classificacao: { tipo: x.classificacao.tipo || '', area: x.classificacao.area || '', assunto: x.classificacao.assunto || '' } } : {}))); }))}`,
    ].filter(Boolean).join('\n\n');
}
/** Lê a proposta do modelo: tolera texto em volta; fica só o que vale para a taxonomia e não repete regra existente. */
function lerRegras(texto, tax, existentes = []) {
    const ini = texto.indexOf('{');
    let j;
    try {
        j = JSON.parse(texto.slice(ini, texto.lastIndexOf('}') + 1));
    }
    catch (_a) {
        throw new labAnalise_1.InvalidoAnalise('O modelo não devolveu as regras no formato pedido.');
    }
    const chave = (r) => `${r.onde}|${r.contem.map(labAcervo_1.normalizar).sort().join(',')}|${r.tipo}|${r.area}|${r.assunto}|${r.natureza}`;
    const ja = new Set(existentes.map(chave));
    return regrasLimpas((Array.isArray(j === null || j === void 0 ? void 0 : j.regras) ? j.regras : []).map((r, i) => (Object.assign(Object.assign({}, r), { id: `ia${Date.now().toString(36)}${i}`, origem: 'ia' }))), tax, true)
        .filter((r) => !ja.has(chave(r)) && !!ja.add(chave(r))).slice(0, 20);
}
/** A classificação pode ser trocada pela regra? Só a que não existe ou veio de regra (nunca a da IA nem a revisada). */
const livreParaRegra = (c) => !c || (c.por_regra === true && !c.revisado && !c.modelo);
exports.livreParaRegra = livreParaRegra;
//# sourceMappingURL=labRegras.js.map