// laboratorioService — chamadas às Cloud Functions do Laboratório (docs/LABORATORIO.md).
// O estado do módulo no órgão vem no documento do órgão (organization.laboratorio);
// o resto (autorização da plataforma, termo) só pelo servidor.
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/config/firebase';

const call = async (name, payload) => (await httpsCallable(functions, name)(payload)).data;

export const labConfig = (organizationId, action, extra = {}) =>
    call('laboratorioConfig', { organizationId, action, ...extra });

export const platformLaboratorio = (action, extra = {}) =>
    call('platformLaboratorio', { action, ...extra });

/** IA do órgão: provedores, chaves, catálogo, orçamento e uso (laboratorioIA). */
export const labIA = (organizationId, action, extra = {}) =>
    call('laboratorioIA', { organizationId, action, ...extra });

/** IA da plataforma: chaves, catálogo e autorização de órgãos (platformLaboratorioIA). */
export const platformLabIA = (action, extra = {}) =>
    call('platformLaboratorioIA', { action, ...extra });
