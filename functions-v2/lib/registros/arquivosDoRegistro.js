"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.caminhoRegistro = caminhoRegistro;
exports.apagarArquivosDoRegistro = apagarArquivosDoRegistro;
const admin = require("../shared/admin");
/** Pasta dos arquivos dos documentos de um registro (ou de um aditivo de Parceria) no Storage. */
function caminhoRegistro(orgId, modulo, regId, aditivoId) {
    return `registros/${orgId}/${modulo}/${regId}${aditivoId ? `/aditivos/${aditivoId}` : ''}`;
}
/**
 * Apaga os arquivos dos documentos do registro excluído (o banco já sai com o
 * recursiveDelete). Nunca falha a exclusão: arquivo que ficar é só espaço.
 */
async function apagarArquivosDoRegistro(orgId, modulo, regId, aditivoId) {
    await admin.storage().bucket().deleteFiles({ prefix: `${caminhoRegistro(orgId, modulo, regId, aditivoId)}/` })
        .catch((e) => console.warn('[registros] arquivos não apagados', modulo, regId, e));
}
//# sourceMappingURL=arquivosDoRegistro.js.map