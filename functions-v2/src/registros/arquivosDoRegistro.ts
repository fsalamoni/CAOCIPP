import * as admin from '../shared/admin';

/** Pasta dos arquivos dos documentos de um registro (ou de um aditivo de Parceria) no Storage. */
export function caminhoRegistro(orgId: string, modulo: string, regId: string, aditivoId?: string) {
    return `registros/${orgId}/${modulo}/${regId}${aditivoId ? `/aditivos/${aditivoId}` : ''}`;
}

/**
 * Apaga os arquivos dos documentos do registro excluído (o banco já sai com o
 * recursiveDelete). Nunca falha a exclusão: arquivo que ficar é só espaço.
 */
export async function apagarArquivosDoRegistro(orgId: string, modulo: string, regId: string, aditivoId?: string) {
    await admin.storage().bucket().deleteFiles({ prefix: `${caminhoRegistro(orgId, modulo, regId, aditivoId)}/` })
        .catch((e) => console.warn('[registros] arquivos não apagados', modulo, regId, e));
}
