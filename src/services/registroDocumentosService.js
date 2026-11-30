// Documentos de Consultas, Expedientes e Parcerias (minuta, anexos e documento
// aprovado): tudo pela function registroDocumento, que confere fase e atribuição.
// A subcoleção e os arquivos são fechados ao navegador.
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/config/firebase';
import { paraEnvio } from '@/lib/paraEnvio';

/** `alvo`: `{ modulo: 'processes'|'expedientes'|'parcerias', registroId, aditivoId? }`. */
export async function regDocumento(organizationId, alvo, action, extra = {}) {
    const fn = httpsCallable(functions, 'registroDocumento', { timeout: 300000 });
    const r = await fn(paraEnvio({ organizationId, action, ...alvo, ...extra }));
    return r.data;
}

/** Regra de um módulo (Painel Administrativo). */
export const salvarRegraDocumentos = (organizationId, modulo, config) =>
    regDocumento(organizationId, { modulo }, 'salvarConfig', { config });
