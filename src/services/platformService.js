// ============================================================================
// platformService - Chamadas às Cloud Functions de plataforma (super-admin)
// ----------------------------------------------------------------------------
// Todas as funções revalidam o papel de super-admin no servidor.
// ============================================================================

import { httpsCallable } from 'firebase/functions';
import { functions } from '@/config/firebase';
import { logger } from '@/utils/logger';

async function call(name, payload, options) {
    try {
        const fn = httpsCallable(functions, name, options);
        const result = await fn(payload);
        return result.data;
    } catch (error) {
        logger.error(`Error calling ${name}:`, error);
        throw error;
    }
}

// Visão geral / KPIs globais
export const getPlatformOverview = () => call('getPlatformOverview');

// Feature flags
export const getFeatureFlags = () => call('getFeatureFlags');
export const setFeatureFlag = (flagKey, enabled) =>
    call('setFeatureFlag', { flagKey, enabled });

// Provedor de e-mail (relatórios agendados, flag `scheduled_email_reports`)
export const getEmailProviderConfig = () => call('getEmailProviderConfig');
export const setEmailProviderConfig = (fromEmail, fromName) =>
    call('setEmailProviderConfig', { fromEmail, fromName });

// Checklist de configuração de infraestrutura (secrets/APIs fora do Firestore)
export const getSetupStatus = () => call('getSetupStatus');

// Super-admins
export const grantPlatformAdmin = (email) => call('grantPlatformAdmin', { email });
export const revokePlatformAdmin = (uid) => call('revokePlatformAdmin', { uid });
export const listPlatformAdmins = () => call('listPlatformAdmins');

// Custos (Billing via BigQuery)
export const getCostReport = (days = 30) =>
    call('getCostReport', { days }, { timeout: 120000 });

// --- Onda 2: Órgãos, Usuários, Movimentações, Footprint ---
export const getOrgsReport = (limit = 200) =>
    call('getOrgsReport', { limit }, { timeout: 120000 });
// Identidade da plataforma: action = salvar ({ identidade }) | publicarTermos ({ texto, exigir_aceite }).
export const platformBranding = (action, extra = {}) => call('platformBranding', { action, ...extra });
// Aviso para todos e modo manutenção: publicarAviso | encerrarAviso | ligarManutencao | desligarManutencao.
export const platformAvisos = (action, extra = {}) => call('platformAvisos', { action, ...extra });
// Central de segurança: action = painel | confirmar ({ item, confirmado }) | auditoria ({ acao, de, ate, cursor, limite }).
export const platformSecurity = (action, extra = {}) => call('platformSecurity', { action, ...extra });
// Cópias e exportação: copias | ligarCopiaDiaria ({ retencaoDias }) | ligarProtecao | exportarOrgao ({ organizationId, colecao, cursor }) | exportarPlataforma.
// Uso e custos: painel | salvarAlerta ({ leiturasDia, escritasDia, ativo }).
export const platformUso = (action, extra = {}) => call('platformUso', { action, ...extra }, { timeout: 120000 });
// Ocorrências da plataforma: action = listar | reconhecer | resolver | testar.
export const platformOcorrencias = (action, extra = {}) => call('platformOcorrencias', { action, ...extra }, { timeout: 60000 });
export const platformDados = (action, extra = {}) => call('platformDados', { action, ...extra }, { timeout: 300000 });
// Pessoas do SIGO: action = listar | ficha | bloquear | desbloquear.
export const platformUser = (action, uid, extra = {}) =>
    call('platformUser', { action, uid, ...extra }, { timeout: 120000 });
export const getActivityFeed = (params = {}) =>
    call('getActivityFeed', params);
export const getStorageFootprint = () =>
    call('getStorageFootprint', undefined, { timeout: 120000 });

// --- Onda 3: Cotas, Diagnóstico, Ferramentas de dados ---
export const getPlatformQuotas = () => call('getPlatformQuotas');
export const setPlatformQuota = (quotaKey, value) =>
    call('setPlatformQuota', { quotaKey, value });
// Diagnóstico e saúde: rotinas agendadas, erros das Functions (24 h), serviços, arquivos e versão.
export const platformDiagnostico = () =>
    call('platformDiagnostico', { action: 'painel' }, { timeout: 120000 });
export const runIntegrityAudit = (limit = 200) =>
    call('runIntegrityAudit', { limit }, { timeout: 120000 });
export const recalcOrgStats = (organizationId) =>
    call('recalcOrgStats', { organizationId });

// Exclusão permanente de um órgão e todo o seu banco de dados (super-admin).
// A mesma Cloud Function valida criador OU super-admin e exige o nome exato.
export const deleteOrganization = (organizationId, confirmName) =>
    call('deleteOrganization', { organizationId, confirmName }, { timeout: 540000 });

// Ficha e controles de um órgão: action = ficha | suspender | reativar | trocarCriador.
export const platformOrg = (action, organizationId, extra = {}) =>
    call('platformOrg', { action, organizationId, ...extra }, { timeout: 120000 });

// --- Fase 3: backfill do histórico (array activity_log -> subcoleção history) ---
// verifyOnly=true não escreve nada (apenas audita paridade). Sem verifyOnly,
// copia as entradas (idempotente). Paginação por lote via startAfter/lastDocId.
export const backfillHistory = ({ organizationId, collection, startAfter = null, batchDocs = 200, verifyOnly = false }) =>
    call('backfillHistory', { organizationId, collection, startAfter, batchDocs, verifyOnly }, { timeout: 540000 });
