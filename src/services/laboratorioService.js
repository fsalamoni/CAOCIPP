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
