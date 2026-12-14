"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.modeloPadraoDocx = exports.MAX_MODELO_DOCX = void 0;
exports.camposDoDocx = camposDoDocx;
exports.conferirModeloDocx = conferirModeloDocx;
exports.preencherDocx = preencherDocx;
/**
 * Despacho de devolução em Word, preenchido no PRÓPRIO modelo .docx do órgão (14/12/2026, pedido do Flavio: o despacho
 * tem de sair "exatamente o mesmo, no mesmo modelo, com os mesmos padrões de formatação, parágrafo e tudo mais").
 *
 * Só o texto dos lugares {{campo}} muda: página, margens, cabeçalho com o brasão, rodapé, estilos, recuos, citações em
 * corpo 10 e negritos continuam os do arquivo. Sem IA. O modelo padrão é o do CAOCIPP (modeloDevolucaoDocx.ts); o órgão
 * pode trocar pelo seu no Painel (Análise preliminar › Triagem).
 *
 * Regras do preenchimento:
 * - campo dentro de uma frase: o texto entra no run onde o {{ começa (com a formatação dele, ex.: itálico);
 * - campo sozinho no parágrafo com valor de várias linhas: o parágrafo se repete, uma linha em cada (pedido em mais de
 *   um parágrafo, assinatura); na assinatura, só a primeira linha (o nome) fica em negrito, como no modelo;
 * - campo sem valor sai como [o que falta]; campo desconhecido fica como está.
 */
const conversaoComum_1 = require("../secretaria/conversaoComum");
const labApoioTriagem_1 = require("../shared/labApoioTriagem");
const modeloDevolucaoDocx_1 = require("./modeloDevolucaoDocx");
const xmldom = () => require('@xmldom/xmldom');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const CAMPO = /\{\{\s*([a-z_]+)\s*\}\}/g;
/** Partes do pacote onde pode haver campo: o corpo, os cabeçalhos e os rodapés. */
const PARTES = /^word\/(document|header\d*|footer\d*)\.xml$/;
exports.MAX_MODELO_DOCX = 5 * 1024 * 1024;
const modeloPadraoDocx = () => Buffer.from(modeloDevolucaoDocx_1.MODELO_DEVOLUCAO_DOCX_B64, 'base64');
exports.modeloPadraoDocx = modeloPadraoDocx;
const textos = (p) => Array.from(p.getElementsByTagNameNS(W, 't'));
const textoDe = (p) => textos(p).map((t) => t.textContent || '').join('');
const por = (t, s) => { t.textContent = s; t.setAttribute('xml:space', 'preserve'); };
/** Tira negrito dos runs (linhas da assinatura depois do nome). */
function semNegrito(p) {
    var _a;
    for (const tag of ['b', 'bCs'])
        for (const b of Array.from(p.getElementsByTagNameNS(W, tag)))
            (_a = b.parentNode) === null || _a === void 0 ? void 0 : _a.removeChild(b);
}
function preencherParagrafo(p, valor) {
    const ts = textos(p);
    const tudo = ts.map((t) => t.textContent || '').join('');
    const achados = [...tudo.matchAll(CAMPO)].filter((m) => valor(m[1]) !== null);
    if (!achados.length)
        return;
    // Campo sozinho no parágrafo, com várias linhas: um parágrafo por linha.
    const so = tudo.trim().match(/^\{\{\s*([a-z_]+)\s*\}\}$/);
    const v0 = so ? valor(so[1]) : null;
    if (so && v0 !== null && v0.includes('\n')) {
        const linhas = v0.split('\n').map((l) => l.trim()).filter(Boolean);
        linhas.forEach((linha, i) => {
            const novo = p.cloneNode(true);
            const nts = textos(novo);
            nts.forEach((t, j) => por(t, j === 0 ? linha : ''));
            if (i > 0 && so[1] === 'assinatura')
                semNegrito(novo);
            p.parentNode.insertBefore(novo, p);
        });
        p.parentNode.removeChild(p);
        return;
    }
    // Dentro da frase: de trás para a frente, para os deslocamentos valerem.
    const ini = [];
    let soma = 0;
    for (const t of ts) {
        ini.push(soma);
        soma += (t.textContent || '').length;
    }
    const noDe = (pos) => { let i = ts.length - 1; while (i > 0 && ini[i] > pos)
        i--; return i; };
    for (const m of achados.reverse()) {
        const a = m.index;
        const b = a + m[0].length;
        const ia = noDe(a);
        const ib = noDe(b - 1);
        const v = valor(m[1]).replace(/\s*\n\s*/g, ' ');
        const ta = ts[ia].textContent || '';
        if (ia === ib) {
            por(ts[ia], ta.slice(0, a - ini[ia]) + v + ta.slice(b - ini[ia]));
            continue;
        }
        por(ts[ia], ta.slice(0, a - ini[ia]) + v);
        for (let i = ia + 1; i < ib; i++)
            por(ts[i], '');
        const tb = ts[ib].textContent || '';
        por(ts[ib], tb.slice(b - ini[ib]));
    }
}
/** Campos {{x}} do modelo (corpo, cabeçalhos e rodapés), na ordem em que aparecem. */
async function camposDoDocx(buf) {
    const zip = await (0, conversaoComum_1.abrirZip)(buf, 'O modelo não é um arquivo do Word (.docx) válido.');
    if (!zip.file('word/document.xml'))
        throw new Error('O modelo não é um arquivo do Word (.docx) válido.');
    const out = [];
    for (const nome of Object.keys(zip.files).filter((n) => PARTES.test(n)).sort()) {
        const doc = (0, conversaoComum_1.xml)(await zip.file(nome).async('string'));
        for (const p of Array.from(doc.getElementsByTagNameNS(W, 'p'))) {
            for (const m of textoDe(p).matchAll(CAMPO))
                if (!out.includes(m[1]))
                    out.push(m[1]);
        }
    }
    return out;
}
/** Recusa (com a mensagem) modelo que não é .docx, que traz campo desconhecido ou que não tem o pedido. */
async function conferirModeloDocx(buf) {
    if (buf.length > exports.MAX_MODELO_DOCX)
        throw new Error('Modelo acima de 5 MB.');
    const campos = await camposDoDocx(buf);
    const fora = campos.filter((k) => !(k in labApoioTriagem_1.CAMPOS_DEVOLUCAO));
    if (fora.length)
        throw new Error(`O SIGO não preenche ${fora.map((k) => `{{${k}}}`).join(', ')}. Use só os campos da lista.`);
    if (!campos.includes('pedido') && !campos.includes('trecho_pedido'))
        throw new Error('O modelo precisa ter {{pedido}} ou {{trecho_pedido}}: é onde entra o pedido da consulta.');
    return campos;
}
/** Preenche o modelo. Devolve o .docx, o texto (para a tela) e os campos que ficaram por completar. */
async function preencherDocx(modelo, valores) {
    const zip = await (0, conversaoComum_1.abrirZip)(modelo, 'O modelo da devolução não abriu: troque-o no Painel.');
    const faltam = [];
    const valor = (k) => {
        var _a;
        if (!(k in labApoioTriagem_1.CAMPOS_DEVOLUCAO))
            return null;
        const v = String((_a = valores[k]) !== null && _a !== void 0 ? _a : '').trim();
        if (v)
            return v;
        if (!faltam.includes(k))
            faltam.push(k);
        return `[${labApoioTriagem_1.CAMPOS_DEVOLUCAO[k]}]`;
    };
    let texto = '';
    for (const nome of Object.keys(zip.files).filter((n) => PARTES.test(n)).sort()) {
        const doc = (0, conversaoComum_1.xml)(await zip.file(nome).async('string'));
        for (const p of Array.from(doc.getElementsByTagNameNS(W, 'p')))
            preencherParagrafo(p, valor);
        zip.file(nome, new (xmldom().XMLSerializer)().serializeToString(doc));
        if (nome === 'word/document.xml')
            texto = textoDoCorpo(doc);
    }
    const docx = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return { docx, texto, faltam };
}
/** Texto do corpo, um parágrafo por linha (tabulação vira espaço: "1.→Trata-se" sai "1. Trata-se"). */
function textoDoCorpo(doc) {
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body)
        return '';
    return Array.from(body.getElementsByTagNameNS(W, 'p')).map((p) => {
        let s = '';
        const andar = (n) => {
            for (let i = 0; i < n.childNodes.length; i++) {
                const c = n.childNodes[i];
                if (c.nodeType !== 1)
                    continue;
                if (c.localName === 't')
                    s += c.textContent || '';
                else if (c.localName === 'tab')
                    s += ' ';
                else if (c.localName === 'br')
                    s += '\n';
                else if (c.localName !== 'pPr' && c.localName !== 'rPr')
                    andar(c);
            }
        };
        andar(p);
        return s.replace(/[ \t]+$/g, '');
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
//# sourceMappingURL=devolucaoDocx.js.map