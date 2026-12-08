"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DIM_VETORES_LOCAL = exports.MODELO_VETORES_LOCAL = exports.DOC_SERVICOS = void 0;
exports.urlValida = urlValida;
exports.urlDoServico = urlDoServico;
exports._limparCache = _limparCache;
exports.chamarServico = chamarServico;
exports.pdfPelaConversao = pdfPelaConversao;
exports.pdfComOcr = pdfComOcr;
exports.apontamentosDe = apontamentosDe;
exports.revisarComLanguageTool = revisarComLanguageTool;
exports.aprenderNomes = aprenderNomes;
exports.entidadesDe = entidadesDe;
exports.chamarLegislacao = chamarLegislacao;
exports.vetoresLocais = vetoresLocais;
// ============================================================================
// Serviços de documento no Cloud Run (docs/SERVICOS_DOCUMENTOS.md)
// ----------------------------------------------------------------------------
// Três serviços privados, implantados pelo workflow "Serviços de documento":
//   conversao    → Gotenberg (LibreOffice): Word/planilha/apresentação em PDF fiel
//   ocr          → OCRmyPDF (Tesseract, português): texto em PDF digitalizado
//   languagetool → revisão de ortografia e gramática em pt-BR
//   ia_local     → nomes (NER) e vetores e5, sem IA externa
//   legislacao   → busca por artigo nas leis (workflow "Legislação", docs/LEGISLACAO.md)
// O workflow grava os endereços em platformConfig/servicosDocumento. Sem o
// endereço, cada uso cai no caminho de antes (nada quebra). Variáveis
// SIGO_SERVICO_<NOME> valem por cima (emulador e testes).
// Chamada autenticada com o token de identidade da conta das Functions
// (servidor de metadados do Google); em http://localhost vai sem token.
// ============================================================================
const admin = require("./admin");
const labSeguranca_1 = require("./labSeguranca");
exports.DOC_SERVICOS = 'servicosDocumento';
let cache = null;
const VALIDADE = 5 * 60 * 1000;
/** Só https de *.run.app, ou http local (emulador). Qualquer outra coisa é ignorada. */
function urlValida(v) {
    const s = String(v || '').trim().replace(/\/+$/, '');
    return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.run\.app$/.test(s) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(s) ? s : null;
}
async function urlDoServico(nome) {
    const env = urlValida(process.env[`SIGO_SERVICO_${nome.toUpperCase()}`]);
    if (env)
        return env;
    if (!cache || Date.now() - cache.em > VALIDADE) {
        let urls = {};
        try {
            const d = (await admin.firestore().collection('platformConfig').doc(exports.DOC_SERVICOS).get()).data() || {};
            urls = d.urls || {};
        }
        catch (e) {
            console.warn('[servicos] endereços não lidos', e);
        }
        cache = { em: Date.now(), urls };
    }
    return urlValida(cache.urls[nome]);
}
function _limparCache() { cache = null; }
async function tokenPara(url) {
    if (url.startsWith('http://'))
        return null;
    const r = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(url)}`, {
        headers: { 'Metadata-Flavor': 'Google' },
    });
    if (!r.ok)
        throw new Error(`token de identidade: HTTP ${r.status}`);
    return r.text();
}
/** POST ao serviço. Lança em erro de rede ou HTTP fora de 2xx (quem chama decide o caminho de reserva). */
async function chamarServico(nome, caminho, init) {
    var _a;
    const url = await urlDoServico(nome);
    if (!url)
        throw new Error(`serviço ${nome} não configurado`);
    const token = await tokenPara(url);
    const r = await fetch(`${url}${caminho}`, {
        method: 'POST',
        body: init.body,
        headers: Object.assign(Object.assign({}, (init.headers || {})), (token ? { Authorization: `Bearer ${token}` } : {})),
        signal: AbortSignal.timeout((_a = init.tempoMs) !== null && _a !== void 0 ? _a : 120000),
    });
    if (!r.ok)
        throw new Error(`serviço ${nome}: HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 300)}`);
    return r;
}
const EXT = {
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/msword': 'doc',
    'application/vnd.oasis.opendocument.text': 'odt',
};
/** Word, planilha e ODT em PDF pelo LibreOffice do Gotenberg; null se o serviço não existe ou falhou. */
async function pdfPelaConversao(buf, mime) {
    const ext = EXT[mime];
    if (!ext || !(await urlDoServico('conversao')))
        return null;
    try {
        const f = new FormData();
        f.append('files', new Blob([new Uint8Array(buf)], { type: mime }), `documento.${ext}`);
        const r = await chamarServico('conversao', '/forms/libreoffice/convert', { body: f, tempoMs: 120000 });
        return new Uint8Array(await r.arrayBuffer());
    }
    catch (e) {
        console.warn('[servicos] conversão falhou; segue a conversão própria', e);
        return null;
    }
}
/** O PDF com camada de texto (OCR em português); null se o serviço não existe ou falhou. */
async function pdfComOcr(buf) {
    if (!(await urlDoServico('ocr')))
        return null;
    try {
        const r = await chamarServico('ocr', '/ocr', { body: new Uint8Array(buf), headers: { 'Content-Type': 'application/pdf' }, tempoMs: 300000 });
        return new Uint8Array(await r.arrayBuffer());
    }
    catch (e) {
        console.warn('[servicos] OCR falhou', e);
        return null;
    }
}
/** O que o LanguageTool devolve, só com o que a tela usa (até 5 sugestões por apontamento). */
function apontamentosDe(r) {
    return (r.matches || []).map((m) => {
        var _a, _b;
        return ({
            inicio: Number(m.offset) || 0,
            tamanho: Number(m.length) || 0,
            mensagem: String(m.message || '').slice(0, 300),
            sugestoes: (m.replacements || []).slice(0, 5).map((x) => { var _a; return String((_a = x.value) !== null && _a !== void 0 ? _a : ''); }).filter((x) => x.length <= 200),
            regra: String(((_a = m.rule) === null || _a === void 0 ? void 0 : _a.id) || ''),
            tipo: String(((_b = m.rule) === null || _b === void 0 ? void 0 : _b.issueType) || ''),
        });
    }).filter((a) => a.tamanho > 0);
}
/** Revisão de ortografia e gramática (pt-BR). Lança se o serviço falhar. */
async function revisarComLanguageTool(texto) {
    const corpo = new URLSearchParams({ language: 'pt-BR', text: texto, level: 'default' });
    const r = await chamarServico('languagetool', '/v2/check', { body: corpo, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, tempoMs: 60000 });
    return apontamentosDe(await r.json());
}
// ---- IA local (servicos/ia-local): nomes para a pseudonimização e vetores e5-small.
const MAX_NOMES = 150000;
/**
 * Com a IA local no ar, acha nomes de pessoas e endereços nos textos e os registra no mapa da
 * pseudonimização (o pseudonimizar troca depois). Cada texto vai uma vez por turno. Falha do
 * serviço não trava a resposta: fica a troca de CPF, CNPJ, e-mail e telefone.
 */
async function aprenderNomes(p, textos) {
    if (!p)
        return;
    const novos = [...new Set(textos.map((t) => String(t || '')).filter((t) => t.trim() && !p.lidos.has(t)))];
    if (!novos.length || !(await urlDoServico('ia_local')))
        return;
    novos.forEach((t) => p.lidos.add(t));
    let lote = '';
    const lotes = [];
    for (const t of novos) {
        for (let i = 0; i < t.length; i += MAX_NOMES) {
            const pedaco = t.slice(i, i + MAX_NOMES);
            if (lote && lote.length + pedaco.length > MAX_NOMES) {
                lotes.push(lote);
                lote = '';
            }
            lote += (lote ? '\n\n' : '') + pedaco;
        }
    }
    if (lote)
        lotes.push(lote);
    try {
        for (const texto of lotes) {
            const r = await chamarServico('ia_local', '/nomes', { body: JSON.stringify({ texto }), headers: { 'Content-Type': 'application/json' }, tempoMs: 60000 });
            (0, labSeguranca_1.registrarNomes)(p, (await r.json()).entidades || []);
        }
    }
    catch (e) {
        console.warn('[servicos] nomes não reconhecidos; segue só a troca de CPF, CNPJ, e-mail e telefone', e);
    }
}
/** Entidades do texto (posições no próprio texto), ou null se a IA local não está no ar ou falhou. */
async function entidadesDe(texto) {
    if (!texto.trim() || !(await urlDoServico('ia_local')))
        return null;
    try {
        const r = await chamarServico('ia_local', '/nomes', { body: JSON.stringify({ texto: texto.slice(0, MAX_NOMES) }), headers: { 'Content-Type': 'application/json' }, tempoMs: 60000 });
        return (await r.json()).entidades || [];
    }
    catch (e) {
        console.warn('[servicos] entidades não reconhecidas', e);
        return null;
    }
}
// ---- Legislação (servicos/legislacao): busca por artigo, leitura e conferência de citações.
/** Chama o serviço de legislação; null se ele não está no ar ou se a norma pedida não existe (HTTP 404). Lança nos outros erros. */
async function chamarLegislacao(caminho, corpo) {
    if (!(await urlDoServico('legislacao')))
        return null;
    try {
        const r = await chamarServico('legislacao', caminho, { body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' }, tempoMs: 20000 });
        return (await r.json());
    }
    catch (e) {
        if (/HTTP 404/.test(String(e === null || e === void 0 ? void 0 : e.message)))
            return null;
        throw e;
    }
}
exports.MODELO_VETORES_LOCAL = 'multilingual-e5-small';
exports.DIM_VETORES_LOCAL = 384;
/** Vetores e5-small (384, normalizados). `query` para a pergunta, `passage` para o trecho. Lança se o serviço falhar. */
async function vetoresLocais(textos, tipo) {
    const out = [];
    for (let i = 0; i < textos.length; i += 32) {
        const r = await chamarServico('ia_local', '/vetores', {
            body: JSON.stringify({ textos: textos.slice(i, i + 32), tipo }), headers: { 'Content-Type': 'application/json' }, tempoMs: 120000,
        });
        out.push(...(await r.json()).vetores);
    }
    return out;
}
//# sourceMappingURL=servicosDocumento.js.map