"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.termosDoDoc = exports.bucket = exports.COL_COLECOES = exports.COL_DOCS = void 0;
exports.textoGuardado = textoGuardado;
exports.guardarTexto = guardarTexto;
exports.lerIAdoAcervo = lerIAdoAcervo;
const admin = require("firebase-admin");
const zlib_1 = require("zlib");
const labAcervo_1 = require("../shared/labAcervo");
const labCampos_1 = require("../shared/labCampos");
const labAnalise_1 = require("../shared/labAnalise");
/** Peças do acervo usadas pelo envio (acervo.ts) e pela IA (analise.ts). */
exports.COL_DOCS = 'labDocs';
exports.COL_COLECOES = 'labColecoes';
const bucket = () => admin.storage().bucket();
exports.bucket = bucket;
/** Palavras de busca de um documento: metadados, nome do arquivo, texto e o que a análise preencheu. */
const termosDoDoc = (d, plano) => 
// 6.75: os números achados por regra (processo, CNPJ) entram também só com os dígitos.
(0, labAcervo_1.termosDe)([d.titulo, d.descricao, (d.etiquetas || []).join(' '), d.nome, (0, labCampos_1.textoDosCampos)((0, labCampos_1.extrairCampos)(plano, d.titulo)), plano].filter(Boolean).join(' '));
exports.termosDoDoc = termosDoDoc;
async function textoGuardado(arquivo) {
    if (!(arquivo === null || arquivo === void 0 ? void 0 : arquivo.texto_path))
        return null;
    const [buf] = await (0, exports.bucket)().file(arquivo.texto_path).download();
    // 6.56: o PDF guardado linha por linha sai em leitura limpa (sem cabeçalho e rodapé, parágrafos, notas).
    return (0, labAcervo_1.limparTexto)(JSON.parse((0, zlib_1.gunzipSync)(buf).toString('utf8')));
}
async function guardarTexto(path, t) {
    await (0, exports.bucket)().file(path).save((0, zlib_1.gzipSync)(Buffer.from(JSON.stringify(t), 'utf8')), { resumable: false, contentType: 'application/gzip' });
}
/** IA do acervo e taxonomia do órgão (labConfig/{orgId}.acervo_ia e .taxonomia). */
async function lerIAdoAcervo(db, orgId) {
    const d = (await db.collection('labConfig').doc(orgId).get()).data() || {};
    return { ia: (0, labAnalise_1.configIALimpa)(d.acervo_ia), taxonomia: (0, labAnalise_1.taxonomiaLimpa)(d.taxonomia) };
}
//# sourceMappingURL=acervoDados.js.map