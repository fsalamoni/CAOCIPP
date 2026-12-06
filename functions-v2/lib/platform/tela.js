"use strict";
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
exports.telaRegistro = exports.aparelhoDe = exports.METRICAS = void 0;
exports.mascarar = mascarar;
exports.paginaDe = paginaDe;
exports.pilhaCurta = pilhaCurta;
exports.impressao = impressao;
exports.medidasValidas = medidasValidas;
exports.resumirDesempenho = resumirDesempenho;
exports.lerDesempenho = lerDesempenho;
const admin = require("../shared/admin");
const crypto_1 = require("crypto");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("./helpers");
const ocorrencias_1 = require("./ocorrencias");
/**
 * telaRegistro — o que o navegador de quem usa conta ao servidor, sem
 * conteúdo de processo:
 *
 *  - `erro`: erro de tela que ninguém tratou (o "Ops! Algo deu errado", uma
 *    promessa rejeitada solta). Vira ocorrência da categoria `tela`, agrupada
 *    pela impressão digital (mensagem sem números + primeira linha da pilha).
 *    Baixa (só no painel) até 3 pessoas diferentes terem o mesmo erro; aí
 *    média, que avisa quando se repete (regras das Ocorrências).
 *  - `desempenho`: tempos medidos pelo web-vitals na abertura de uma página
 *    (LCP, FCP, TTFB, INP, CLS), somados por dia, página e aparelho em
 *    `platformDesempenho/{AAAA-MM-DD}`. Diagnóstico e saúde mostra os 7 dias.
 *
 * Só conta autenticada. Nada de texto livre de quem usa é guardado: a
 * mensagem de erro passa por `mascarar` (e-mails e sequências de números) e
 * a página é só o primeiro trecho do endereço. Coleções só das Functions.
 */
exports.METRICAS = ['LCP', 'FCP', 'TTFB', 'INP', 'CLS'];
const LIMITE = { LCP: 120000, FCP: 120000, TTFB: 120000, INP: 60000, CLS: 50 };
const NOTAS = ['good', 'needs-improvement', 'poor'];
const PESSOAS_PARA_MEDIA = 3;
const MAX_PESSOAS = 20;
/** Tira do texto o que pode identificar alguém ou um processo. Pura. */
function mascarar(s, max = 300) {
    return String(s !== null && s !== void 0 ? s : '')
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]')
        .replace(/\d{4,}/g, '#')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
}
/** Página = primeiro trecho do endereço (as páginas do SIGO são `/<Nome>`). Pura. */
function paginaDe(caminho) {
    const p = String(caminho !== null && caminho !== void 0 ? caminho : '').split(/[?#]/)[0].split('/').filter(Boolean)[0] || 'Inicio';
    return /^[A-Za-z][\w-]{0,39}$/.test(p) ? p : 'outra';
}
/** Linhas da pilha que são do próprio site, sem o endereço e sem o hash do arquivo. Pura. */
function pilhaCurta(pilha, linhas = 3) {
    return String(pilha !== null && pilha !== void 0 ? pilha : '').split('\n')
        .map((l) => l.trim())
        .filter((l) => /\.(js|jsx|ts|tsx)(\?[^:]*)?:\d+/.test(l) && !/node_modules|chrome-extension:|moz-extension:/.test(l))
        .map((l) => l.replace(/https?:\/\/[^/\s)]+/g, '').replace(/-[A-Za-z0-9_]{8}\.js/g, '.js').replace(/\?[^:)\s]*/g, ''))
        .slice(0, linhas)
        .map((l) => mascarar(l, 160));
}
/** Impressão digital do erro: mesma mensagem (sem números) no mesmo lugar do código. Pura. */
function impressao(mensagem, pilha) {
    return (0, crypto_1.createHash)('sha1').update(`${mascarar(mensagem, 200)}|${pilha[0] || ''}`).digest('hex').slice(0, 16);
}
/** Aparelho pela largura da janela: o computador é o que mais importa. Pura. */
const aparelhoDe = (largura) => (Number(largura) >= 1024 ? 'pc' : 'celular');
exports.aparelhoDe = aparelhoDe;
/** Valida as medidas que chegam; descarta o que não é número plausível. Pura. */
function medidasValidas(lista) {
    if (!Array.isArray(lista))
        return [];
    const vistas = new Set();
    const ok = [];
    for (const m of lista.slice(0, 10)) {
        const nome = m === null || m === void 0 ? void 0 : m.nome;
        const valor = Number(m === null || m === void 0 ? void 0 : m.valor);
        if (!exports.METRICAS.includes(nome) || vistas.has(nome) || !Number.isFinite(valor) || valor < 0 || valor > LIMITE[nome])
            continue;
        vistas.add(nome);
        ok.push({ nome, valor, nota: NOTAS.includes(m === null || m === void 0 ? void 0 : m.nota) ? m.nota : 'needs-improvement' });
    }
    return ok;
}
const dia = (ms = Date.now()) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10); // horário de Brasília
exports.telaRegistro = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 30, maxInstances: 5 }, async (request) => {
    var _a;
    const uid = (_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid;
    if (!uid)
        throw new https_1.HttpsError('unauthenticated', 'Entre na plataforma.');
    const p = request.data || {};
    const db = admin.firestore();
    const pagina = paginaDe(p.pagina);
    if (p.action === 'erro') {
        const mensagem = mascarar(p.mensagem, 200) || 'Erro sem mensagem';
        const pilha = pilhaCurta(p.pilha);
        const id = impressao(mensagem, pilha);
        const pessoa = (0, crypto_1.createHash)('sha256').update(uid).digest('hex').slice(0, 16);
        const ref = db.collection('platformTelaErros').doc(id);
        const pessoas = await db.runTransaction(async (t) => {
            const atual = (await t.get(ref)).data() || {};
            const lista = Array.isArray(atual.pessoas) ? atual.pessoas : [];
            const nova = lista.includes(pessoa) || lista.length >= MAX_PESSOAS ? lista : [...lista, pessoa];
            t.set(ref, { pessoas: nova, contagem: firestore_1.FieldValue.increment(1), ultima_em: firestore_1.Timestamp.now(), pagina }, { merge: true });
            return nova.length;
        });
        const navegador = mascarar(p.navegador, 60);
        const versao = String(p.versao || '').replace(/[^\w.-]/g, '').slice(0, 12);
        await (0, ocorrencias_1.registrarOcorrencia)({
            chave: `tela:${id}`,
            categoria: 'tela',
            gravidade: pessoas >= PESSOAS_PARA_MEDIA ? 'media' : 'baixa',
            titulo: `Erro na tela ${pagina}: ${mensagem}`,
            detalhe: [
                `Onde: ${p.origem === 'tela' ? 'a tela parou (Ops! Algo deu errado)' : 'erro sem tratamento, a tela seguiu'}.`,
                pilha.length ? `Código: ${pilha.join(' | ')}.` : '',
                `Pessoas diferentes com este erro: ${pessoas >= MAX_PESSOAS ? `${MAX_PESSOAS} ou mais` : pessoas}.`,
                navegador ? `Navegador: ${navegador}.` : '',
                versao ? `Versão do site: ${versao}.` : '',
            ].filter(Boolean).join(' '),
        });
        return { ok: true };
    }
    if (p.action === 'desempenho') {
        const medidas = medidasValidas(p.medidas);
        if (!medidas.length)
            return { ok: true };
        const aparelho = (0, exports.aparelhoDe)(p.largura);
        const campo = {};
        for (const m of medidas) {
            campo[m.nome] = {
                n: firestore_1.FieldValue.increment(1),
                soma: firestore_1.FieldValue.increment(m.valor),
                [m.nota === 'good' ? 'bom' : m.nota === 'poor' ? 'ruim' : 'melhorar']: firestore_1.FieldValue.increment(1),
            };
        }
        await db.collection('platformDesempenho').doc(dia()).set({ paginas: { [pagina]: { [aparelho]: campo } }, atualizado_em: firestore_1.Timestamp.now() }, { merge: true });
        return { ok: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
/** Soma os dias de `platformDesempenho` por página e aparelho. Pura, exportada para teste. */
function resumirDesempenho(dias) {
    const acc = new Map();
    for (const d of dias) {
        for (const [pagina, porAparelho] of Object.entries((d === null || d === void 0 ? void 0 : d.paginas) || {})) {
            for (const [aparelho, porMetrica] of Object.entries(porAparelho || {})) {
                const k = `${pagina}|${aparelho}`;
                const linha = acc.get(k) || { pagina, aparelho, medidas: {}, brutos: {} };
                for (const [nome, v] of Object.entries(porMetrica || {})) {
                    const b = linha.brutos[nome] || { n: 0, soma: 0, bom: 0 };
                    b.n += Number(v === null || v === void 0 ? void 0 : v.n) || 0;
                    b.soma += Number(v === null || v === void 0 ? void 0 : v.soma) || 0;
                    b.bom += Number(v === null || v === void 0 ? void 0 : v.bom) || 0;
                    linha.brutos[nome] = b;
                }
                acc.set(k, linha);
            }
        }
    }
    return [...acc.values()].map((_a) => {
        var { brutos } = _a, l = __rest(_a, ["brutos"]);
        return (Object.assign(Object.assign({}, l), { medidas: Object.fromEntries(Object.entries(brutos).filter(([, b]) => b.n > 0).map(([nome, b]) => [nome, { media: b.soma / b.n, n: b.n, bom: b.bom / b.n }])) }));
    }).sort((a, b) => { var _a, _b; return (a.aparelho === b.aparelho ? (((_a = b.medidas.LCP) === null || _a === void 0 ? void 0 : _a.n) || 0) - (((_b = a.medidas.LCP) === null || _b === void 0 ? void 0 : _b.n) || 0) : a.aparelho === 'pc' ? -1 : 1); });
}
/** Últimos 7 dias, para o Diagnóstico e saúde. Nunca lança. */
async function lerDesempenho() {
    try {
        const db = admin.firestore();
        const ids = Array.from({ length: 7 }, (_, i) => dia(Date.now() - i * 86400000));
        const docs = await db.getAll(...ids.map((id) => db.collection('platformDesempenho').doc(id)));
        return resumirDesempenho(docs.map((d) => d.data()).filter(Boolean));
    }
    catch (e) {
        console.error('[tela] desempenho', e === null || e === void 0 ? void 0 : e.message);
        return null;
    }
}
//# sourceMappingURL=tela.js.map