"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.secretariaMalaDireta = void 0;
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const arquivo_1 = require("../shared/arquivo");
const malaDireta_1 = require("../shared/malaDireta");
const documento_1 = require("../shared/documento");
const secretaria_1 = require("../shared/secretaria");
const context_1 = require("./context");
const config_1 = require("./config");
const conversao_1 = require("./conversao");
const importarModelo_1 = require("./importarModelo");
const autos_1 = require("./autos");
const arquivos_1 = require("./arquivos");
const docxExportar_1 = require("./docxExportar");
const jszip = () => require('jszip');
/**
 * Mala direta do Processo Eletrônico (docs/PROCESSO_ELETRONICO.md, "Mala direta"): um modelo e até 100 linhas
 * viram um documento do Word por linha, num ZIP, sem IA. Quem usa: qualquer pessoa ativa do órgão, a mesma regra
 * de abrir e baixar um modelo. A minuta dentro de cada processo é criada pela tela, com `secretariaDocumento`
 * (`criarMinuta`), que confere a posse de cada processo.
 */
exports.secretariaMalaDireta = (0, https_1.onCall)({ region: context_1.REGION, memory: '1GiB', timeoutSeconds: 300 }, async (request) => {
    const auth = (0, context_1.exigirAuth)(request);
    const p = request.data || {};
    const c = await (0, context_1.carregarContexto)(auth, p.organizationId);
    if (p.action === 'processos') {
        // Número de processo da planilha → processo, só os que a pessoa enxerga; os demais saem como "não encontrado".
        const numeros = [...new Set((Array.isArray(p.numeros) ? p.numeros : []).map((n) => String(n !== null && n !== void 0 ? n : '').trim()).filter(Boolean))].slice(0, malaDireta_1.MAX_LINHAS_MALA);
        const achados = [];
        for (const numero of numeros) {
            const s = await c.db.collection(context_1.COL.processos).where('organization_id', '==', c.orgId).where('numero', '==', numero).limit(1).get();
            const d = s.docs[0];
            try {
                if (!d || d.data().status === 'excluido')
                    throw new Error('fora');
                const { data } = await (0, context_1.lerProcesso)(c, d.id);
                achados.push({ numero, id: d.id, posse: (0, secretaria_1.podeAgir)(data, c.ctx) });
            }
            catch (_a) {
                achados.push({ numero });
            }
        }
        return { processos: achados };
    }
    if (p.action !== 'previa' && p.action !== 'gerar')
        throw new https_1.HttpsError('invalid-argument', 'Ação inválida');
    const m = (await c.db.collection(context_1.COL.modelos).doc(String(p.modelo_id || '_')).get()).data();
    if (!m || m.organization_id !== c.orgId || m.excluido === true)
        throw new https_1.HttpsError('not-found', 'Modelo não encontrado');
    const original = (m.formato || 'editor') !== 'editor';
    if (original && m.arquivo_mime !== conversao_1.MIME_DOCX)
        throw new https_1.HttpsError('failed-precondition', 'Modelo guardado em PDF não é preenchido: use um modelo do editor ou em Word.');
    let linhas;
    try {
        linhas = (0, malaDireta_1.linhasDaMala)(p.linhas);
    }
    catch (e) {
        throw new https_1.HttpsError('invalid-argument', e.message);
    }
    const conteudo = original ? null : (0, arquivo_1.conteudoGravado)(m);
    if (!original && !conteudo)
        throw new https_1.HttpsError('failed-precondition', 'O modelo está vazio.');
    const nome = String(m.nome || 'Documento');
    const nomes = (0, malaDireta_1.nomesDosArquivos)(nome, linhas);
    if (p.action === 'previa') {
        // Modelo em Word: os campos só são lidos ao preencher; a prévia mostra o que a lista traz.
        const campos = conteudo ? (0, malaDireta_1.camposDoDoc)(conteudo) : null;
        return {
            modelo: { id: p.modelo_id, nome, formato: original ? 'docx' : 'editor' }, campos, maximo: malaDireta_1.MAX_LINHAS_MALA,
            linhas: linhas.map((l, i) => ({ arquivo: nomes[i], faltam: campos ? (0, malaDireta_1.camposEmFalta)(campos, l) : [] })),
            exemplo: conteudo ? (0, documento_1.docParaTexto)((0, malaDireta_1.preencherDoc)(conteudo, linhas[0])).slice(0, 1500) : null,
        };
    }
    const unidade = typeof p.unidade_id === 'string' && c.ctx.unidadeIds.includes(p.unidade_id) ? p.unidade_id : undefined;
    const zip = new (jszip())();
    if (original) {
        const [buf] = await admin.storage().bucket().file(String(m.storage_path)).download();
        for (let i = 0; i < linhas.length; i++)
            zip.file(nomes[i], await (0, importarModelo_1.preencherDocx)(buf, linhas[i]));
    }
    else {
        const cfg = await (0, autos_1.lerConfigDocumento)(c.db, c.orgId, unidade);
        for (let i = 0; i < linhas.length; i++)
            zip.file(nomes[i], await (0, docxExportar_1.docParaDocx)((0, malaDireta_1.preencherDoc)(conteudo, linhas[i]), cfg, { titulo: nome }));
    }
    const saida = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    // O registro guarda o modelo e a quantidade; os dados das linhas não.
    await (0, config_1.auditar)(c.db, c.orgId, auth.uid, c.userName, 'SECRETARIA_MALA_DIRETA', { modelo_id: p.modelo_id, modelo: nome, documentos: linhas.length, destino: 'zip' });
    return Object.assign(Object.assign({}, (await (0, arquivos_1.entregar)(saida, `${nomes.length} documentos - ${nome}.zip`.replace(/[\\/:*?"<>|]+/g, '-'), 'application/zip', auth.uid))), { documentos: linhas.length });
});
//# sourceMappingURL=malaDireta.js.map