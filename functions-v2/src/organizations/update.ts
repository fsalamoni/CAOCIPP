import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { hasOrgPermission, MembershipLike, OrgPermissionKey } from '../shared/permissions';
import { sanitizeJurimetriaSettings } from '../shared/jurimetria';
import { vinculoBloqueado } from '../shared/vinculo';

interface UpdateOrganizationRequest {
    organizationId: string;
    data: {
        name?: string;
        description?: string;
        contactInfo?: Record<string, unknown>;
        matterSettings?: {
            custom: boolean;
            categories: string[];
            subcategories: Record<string, string[]>;
        };
        summarySettings?: Record<string, any>;
        expedienteSettings?: {
            systems: string[];
            origins: string[];
        };
        // Lista de terceiros (fase "Aguarda retorno de terceiros" do Kanban),
        // independente por painel — mesma razão de matterSettings/expedienteSettings
        // serem campos separados: permissões delegadas diferentes por painel.
        thirdPartiesSettingsConsultas?: string[];
        thirdPartiesSettingsExpedientes?: string[];
        // Configuração do módulo de Parcerias (Convênio, Termo de Cooperação,
        // Termo de Fomento). Cada campo é customizável pelo admin do órgão e
        // tem default no backend (compatibilidade com órgãos existentes que
        // nunca mexeram nestas configurações).
        parceriaSettings?: {
            tipos?: string[];
            aditivoTipos?: string[];
            vigenciaOptions?: string[];
            categorias?: string[];
            thirdPartyPhaseEnabled?: boolean;
            autoExtinguishOnEnd?: boolean;
        };
        // Lista de terceiros do painel de Parcerias (independente das listas
        // de Consultas/Expedientes; mesmo padrão).
        thirdPartiesSettingsParcerias?: string[];
        // Configuração do módulo de Jurimetria (flag `jurimetria_enabled`):
        // listas oficiais (comarcas, matérias, espécies de resultado), tabela
        // de pontuação de aproveitamento, colunas personalizadas da base de
        // júris e política de importação. Sanitizada em shared/jurimetria.ts,
        // que também aplica os defaults — um órgão que nunca configurou o
        // módulo continua funcionando com as listas padrão do CAOJúri.
        jurimetriaSettings?: Record<string, unknown>;
        // Liga/desliga a fase "Aguarda retorno de terceiros" — apenas para o
        // painel de Consultas (Expedientes sempre a tem disponível). Ausente/
        // undefined equivale a habilitada (comportamento atual preservado
        // para órgãos que nunca mexeram nesta configuração).
        thirdPartyPhaseEnabledConsultas?: boolean;
        moduleConfig?: Record<string, { enabled: boolean; order?: number }>;
        // Configuração de métricas/painel por página (Informações Gerais).
        dashboardConfig?: { pages?: Record<string, { metrics?: any[] }> };
        // Metas de conclusão por assessor (flag `assessor_goals`).
        goalsConfig?: { enabled?: boolean; targetPercent?: number; withinDays?: number };
        // Escalonamento automático de urgentes parados (flag `auto_escalation`).
        escalationConfig?: { enabled?: boolean; maxDaysStalled?: number };
        // Relatórios agendados por e-mail (flag `scheduled_email_reports`).
        reportsConfig?: { dailySummaryEnabled?: boolean; weeklyReportEnabled?: boolean };
        // Política de retenção e anonimização (flag `data_retention_policy`).
        retentionConfig?: { enabled?: boolean; anonymizeAfterDays?: number };
        // Webhooks de integração externa (flag `outbound_webhooks`).
        webhookConfig?: { enabled?: boolean; url?: string; events?: string[] };
        // Indicador de tempo na etapa atual (flag `stage_time_indicator`):
        // limiares de dias e cores do selo, personalizáveis por órgão.
        stageTimeConfig?: {
            dayType?: string;
            okMaxDays?: number;
            warnMaxDays?: number;
            colors?: { ok?: string; warn?: string; risk?: string };
        };
    };
}

export const updateOrganization = onCall<UpdateOrganizationRequest>(
    { region: 'southamerica-east1' },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }

        const { organizationId, data } = request.data;
        const requesterId = request.auth.uid;
        const db = admin.firestore();

        // 1. Verify access.
        // O CRIADOR pode tudo. Membros podem alterar apenas os campos cujas
        // permissões especiais lhes foram delegadas (ver shared/permissions.ts).
        // Memberships are stored in 'userOrganizations' collection as {userId}_{orgId}
        const membershipRef = db.collection('userOrganizations').doc(`${requesterId}_${organizationId}`);
        const membershipSnap = await membershipRef.get();

        if (!membershipSnap.exists || vinculoBloqueado(membershipSnap.data())) {
            throw new HttpsError('permission-denied', 'User is not a member of this organization');
        }

        const membership = membershipSnap.data() as MembershipLike;
        const isCreator = membership?.role === 'creator';

        // 2. Validate Data
        if (!organizationId) {
            throw new HttpsError('invalid-argument', 'Organization ID is required');
        }

        // Mapa: campo de dados -> permissão necessária para alterá-lo.
        // `summarySettings` permanece exclusivo do criador (não é delegável).
        const FIELD_PERMISSION: Record<string, OrgPermissionKey | null> = {
            name: 'edit_details',
            description: 'edit_details',
            matterSettings: 'manage_matters',
            expedienteSettings: 'configure_expedientes',
            parceriaSettings: 'configure_parcerias',
            jurimetriaSettings: 'configure_jurimetria',
            thirdPartiesSettingsConsultas: 'manage_matters',
            thirdPartiesSettingsExpedientes: 'configure_expedientes',
            thirdPartiesSettingsParcerias: 'configure_parcerias',
            thirdPartyPhaseEnabledConsultas: 'manage_matters',
            moduleConfig: 'manage_modules',
            dashboardConfig: 'manage_metrics',
            contactInfo: 'edit_details',
            summarySettings: null,
            goalsConfig: 'configure_automation',
            escalationConfig: 'configure_automation',
            reportsConfig: 'configure_automation',
            retentionConfig: null,
            webhookConfig: null,
            stageTimeConfig: 'configure_automation',
        };

        if (!isCreator) {
            for (const field of Object.keys(data || {})) {
                if (data[field as keyof typeof data] === undefined) continue;
                const required = FIELD_PERMISSION[field];
                if (!required || !hasOrgPermission(membership, required)) {
                    throw new HttpsError('permission-denied', 'You do not have permission to update these settings');
                }
            }
        }

        // 3. Update Organization
        // Only allow specific fields to be updated
        const updates: any = {};
        if (data.name !== undefined) {
            const name = String(data.name ?? '').trim().slice(0, 150);
            if (!name) throw new HttpsError('invalid-argument', 'O nome do órgão não pode ficar vazio.');
            updates.name = name;
        }
        if (data.description !== undefined) updates.description = String(data.description ?? '').trim().slice(0, 2000);
        if (data.contactInfo !== undefined) updates.contactInfo = sanitizeContactInfo(data.contactInfo);
        if (data.matterSettings !== undefined) updates.matterSettings = data.matterSettings;
        if (data.summarySettings !== undefined) updates.summarySettings = data.summarySettings;
        if (data.expedienteSettings !== undefined) updates.expedienteSettings = data.expedienteSettings;
        if (data.parceriaSettings !== undefined) updates.parceriaSettings = sanitizeParceriaSettings(data.parceriaSettings);
        if (data.thirdPartiesSettingsConsultas !== undefined) updates.thirdPartiesSettingsConsultas = sanitizeThirdParties(data.thirdPartiesSettingsConsultas);
        if (data.thirdPartiesSettingsExpedientes !== undefined) updates.thirdPartiesSettingsExpedientes = sanitizeThirdParties(data.thirdPartiesSettingsExpedientes);
        if (data.thirdPartiesSettingsParcerias !== undefined) updates.thirdPartiesSettingsParcerias = sanitizeThirdParties(data.thirdPartiesSettingsParcerias);
        if (data.jurimetriaSettings !== undefined) updates.jurimetriaSettings = sanitizeJurimetriaSettings(data.jurimetriaSettings);
        if (data.thirdPartyPhaseEnabledConsultas !== undefined) updates.thirdPartyPhaseEnabledConsultas = data.thirdPartyPhaseEnabledConsultas === true;
        if (data.moduleConfig !== undefined) {
            // Grava módulo a módulo (caminho pontuado), nunca o mapa inteiro.
            // Substituir o mapa apagava todo módulo que não viesse no payload —
            // e um admin com o site antigo em cache (que não conhece o Calendário
            // ou o Panorama) religaria ou desligaria esses módulos sem saber.
            // Assim, o que não foi enviado fica exatamente como estava. As chaves
            // vêm da lista fixa de sanitizeModuleConfig, então o caminho é seguro.
            const sanitizado = sanitizeModuleConfig(data.moduleConfig);
            for (const [modulo, valor] of Object.entries(sanitizado)) {
                updates[`moduleConfig.${modulo}`] = valor;
            }
            // Sem a página do Processo Eletrônico, os casos do Fluxo Recursal tramitam só pelo painel.
            if (sanitizado.processo_eletronico?.enabled === false && (await db.collection('organizations').doc(organizationId).get()).data()?.fluxoRecursal?.modo === 'processo_eletronico') {
                updates['fluxoRecursal.modo'] = 'painel';
            }
        }
        if (data.dashboardConfig !== undefined) updates.dashboardConfig = sanitizeDashboardConfig(data.dashboardConfig);
        if (data.goalsConfig !== undefined) updates.goalsConfig = sanitizeGoalsConfig(data.goalsConfig);
        if (data.escalationConfig !== undefined) updates.escalationConfig = sanitizeEscalationConfig(data.escalationConfig);
        if (data.reportsConfig !== undefined) updates.reportsConfig = sanitizeReportsConfig(data.reportsConfig);
        if (data.retentionConfig !== undefined) updates.retentionConfig = sanitizeRetentionConfig(data.retentionConfig);
        if (data.webhookConfig !== undefined) updates.webhookConfig = sanitizeWebhookConfig(data.webhookConfig);
        if (data.stageTimeConfig !== undefined) updates.stageTimeConfig = sanitizeStageTimeConfig(data.stageTimeConfig);

        updates.updated_at = FieldValue.serverTimestamp();

        if (Object.keys(updates).length === 0) {
            return { success: true, message: 'No changes detected' };
        }

        await db.collection('organizations').doc(organizationId).update(updates);

        // 4. Audit Log
        await db.collection('auditLogs').add({
            organization_id: organizationId,
            user_id: requesterId,
            user_name: request.auth.token.name || 'Unknown',
            action: 'UPDATE_ORGANIZATION',
            details: {
                fields_updated: Object.keys(updates).filter(k => k !== 'updated_at')
            },
            timestamp: FieldValue.serverTimestamp()
        });

        return { success: true, message: 'Organization updated successfully' };
    }
);

// Identidade e contato do órgão (Painel Administrativo → Identidade e contato):
// sigla, e-mail, telefone, endereço e site, exibidos em Informações Gerais.
// Tudo opcional; valor inválido vira vazio em vez de ser gravado.
export function sanitizeContactInfo(input: unknown): {
    acronym: string; email: string; phone: string; address: string; website: string;
} {
    const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
    const email = str(src.email, 120);
    const website = str(src.website, 200);
    return {
        acronym: str(src.acronym, 20),
        email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
        phone: str(src.phone, 40),
        address: str(src.address, 300),
        website: /^https?:\/\/[^\s]+$/i.test(website) ? website : '',
    };
}

// Metas de conclusão por assessor (flag `assessor_goals`): percentual-alvo de
// processos concluídos/dentro-do-prazo em até N dias úteis.
function sanitizeGoalsConfig(
    input: { enabled?: boolean; targetPercent?: number; withinDays?: number }
): { enabled: boolean; targetPercent: number; withinDays: number } {
    const targetPercent = Number(input?.targetPercent);
    const withinDays = Number(input?.withinDays);
    return {
        enabled: input?.enabled === true,
        targetPercent: Number.isFinite(targetPercent) ? Math.min(100, Math.max(1, Math.round(targetPercent))) : 80,
        withinDays: Number.isFinite(withinDays) ? Math.min(365, Math.max(1, Math.round(withinDays))) : 10,
    };
}

// Escalonamento automático de urgentes parados (flag `auto_escalation`):
// limite de dias úteis sem movimentação de um urgente antes de notificar
// criador/admins delegados além do responsável.
function sanitizeEscalationConfig(
    input: { enabled?: boolean; maxDaysStalled?: number }
): { enabled: boolean; maxDaysStalled: number } {
    const maxDaysStalled = Number(input?.maxDaysStalled);
    return {
        enabled: input?.enabled === true,
        maxDaysStalled: Number.isFinite(maxDaysStalled) ? Math.min(365, Math.max(1, Math.round(maxDaysStalled))) : 5,
    };
}

// Relatórios agendados por e-mail (flag `scheduled_email_reports`): liga/desliga
// por órgão o resumo diário e/ou o relatório semanal (o envio de fato também
// depende do provedor de e-mail estar configurado na Administração da Plataforma).
function sanitizeReportsConfig(
    input: { dailySummaryEnabled?: boolean; weeklyReportEnabled?: boolean }
): { dailySummaryEnabled: boolean; weeklyReportEnabled: boolean } {
    return {
        dailySummaryEnabled: input?.dailySummaryEnabled === true,
        weeklyReportEnabled: input?.weeklyReportEnabled === true,
    };
}

// Política de retenção e anonimização (flag `data_retention_policy`, alto
// risco): apenas liga/desliga e define o prazo — a anonimização em si
// acontece via Cloud Functions dedicadas (preview/run), nunca aqui.
function sanitizeRetentionConfig(
    input: { enabled?: boolean; anonymizeAfterDays?: number }
): { enabled: boolean; anonymizeAfterDays: number } {
    const days = Number(input?.anonymizeAfterDays);
    return {
        enabled: input?.enabled === true,
        anonymizeAfterDays: Number.isFinite(days) ? Math.min(3650, Math.max(1, Math.round(days))) : 365,
    };
}

// Indicador de tempo na etapa atual (flag `stage_time_indicator`): tipo de
// contagem de dias, limiares e cor de cada faixa de severidade — cada órgão
// define do jeito que melhor entender. Cores restritas a um preset fixo
// (mesma lista de STAGE_TIME_COLOR_PRESETS no frontend) para garantir que as
// classes Tailwind existam no bundle.
const STAGE_TIME_VALID_COLORS = new Set([
    'emerald', 'lime', 'amber', 'orange', 'rose', 'sky', 'violet', 'fuchsia', 'slate',
]);

function sanitizeStageTimeConfig(
    input: { dayType?: string; okMaxDays?: number; warnMaxDays?: number; colors?: { ok?: string; warn?: string; risk?: string } }
): { dayType: 'business' | 'calendar'; okMaxDays: number; warnMaxDays: number; colors: { ok: string; warn: string; risk: string } } {
    const dayType = input?.dayType === 'calendar' ? 'calendar' : 'business';

    const okMaxDaysRaw = Number(input?.okMaxDays);
    const okMaxDays = Number.isFinite(okMaxDaysRaw) ? Math.min(365, Math.max(1, Math.round(okMaxDaysRaw))) : 5;

    const warnMaxDaysRaw = Number(input?.warnMaxDays);
    let warnMaxDays = Number.isFinite(warnMaxDaysRaw) ? Math.min(365, Math.max(1, Math.round(warnMaxDaysRaw))) : 10;
    if (warnMaxDays <= okMaxDays) warnMaxDays = okMaxDays + 1;

    const colorOf = (value: unknown, fallback: string): string =>
        typeof value === 'string' && STAGE_TIME_VALID_COLORS.has(value) ? value : fallback;

    return {
        dayType,
        okMaxDays,
        warnMaxDays,
        colors: {
            ok: colorOf(input?.colors?.ok, 'emerald'),
            warn: colorOf(input?.colors?.warn, 'amber'),
            risk: colorOf(input?.colors?.risk, 'rose'),
        },
    };
}

const WEBHOOK_VALID_EVENTS = new Set([
    'urgent_created', 'archived',
    'parceria_created', 'parceria_extinguished',
]);

// Webhooks de integração externa (flag `outbound_webhooks`).
function sanitizeWebhookConfig(
    input: { enabled?: boolean; url?: string; events?: string[] }
): { enabled: boolean; url: string; events: string[] } {
    const url = String(input?.url || '').trim().slice(0, 500);
    const validUrl = /^https:\/\/.+/.test(url) ? url : '';
    // Sem fallback para "todos" quando vazio: um array vazio é uma escolha
    // válida e explícita do admin (desmarcou todos os eventos), não deve ser
    // silenciosamente substituído.
    const events = (Array.isArray(input?.events) ? input.events : [])
        .filter((e) => WEBHOOK_VALID_EVENTS.has(e));
    return {
        enabled: input?.enabled === true && Boolean(validUrl),
        url: validUrl,
        events,
    };
}

// Lista de terceiros (fase "Aguarda retorno de terceiros" do Kanban): apenas
// strings não-vazias, aparadas, deduplicadas e limitadas em tamanho/contagem.
function sanitizeThirdParties(input: unknown): string[] {
    if (!Array.isArray(input)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of input) {
        const name = String(item ?? '').trim().slice(0, 200);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        out.push(name);
        if (out.length >= 100) break;
    }
    return out;
}

// Aceita apenas módulos built-in conhecidos, com booleano enabled e order numérico.
function sanitizeModuleConfig(
    input: Record<string, { enabled: boolean; order?: number }>
): Record<string, { enabled: boolean; order?: number }> {
    // fluxo_recursal: só a ordem vale; ligar e desligar é fluxoRecursal.ativo (secretariaConfig).
    // processo_eletronico: só a visibilidade da página (o motor é secretariaConfig.enabled).
    const allowed = ['processes', 'expedientes', 'parcerias', 'jurimetria', 'panorama', 'summary', 'calendar', 'fluxo_recursal', 'processo_eletronico'];
    const out: Record<string, { enabled: boolean; order?: number }> = {};
    for (const key of allowed) {
        const entry = input?.[key];
        if (entry && typeof entry === 'object') {
            out[key] = {
                enabled: entry.enabled === true,
                ...(typeof entry.order === 'number' ? { order: entry.order } : {}),
            };
        }
    }
    return out;
}

// ParceriaSettings: configurações do módulo de Parcerias customizáveis por
// órgão. Cada lista é saneada para strings não-vazias, únicas e limitadas em
// tamanho/contagem. Defaults são SEMPRE aplicados quando o admin não
// configurou um campo (preserva o comportamento de órgãos existentes que
// nunca mexeram nestas configurações).
const PARCERIA_DEFAULT_TIPOS = ['Convênio', 'Termo de Cooperação', 'Termo de Fomento'];
const PARCERIA_DEFAULT_ADITIVO_TIPOS = [
    'Aditivo de Prazo',
    'Aditivo de Valor',
    'Aditivo de Alteração',
    'Aditivo de Reequilíbrio',
    'Aditivo de Execução',
];
const PARCERIA_DEFAULT_VIGENCIA_OPTIONS = [
    '6 meses', '12 meses', '24 meses', '36 meses', '60 meses', 'Indeterminado',
];
const PARCERIA_DEFAULT_CATEGORIAS: string[] = [];

// Deduplica + limita uma lista de strings. Retorna o default se o array
// resultante ficar vazio (apenas para listas obrigatórias).
function sanitizeStringList(
    input: unknown,
    max: number,
    defaultValue: string[]
): string[] {
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of arr) {
        const s = String(item ?? '').trim().slice(0, 100);
        if (!s || seen.has(s)) continue;
        seen.add(s);
        out.push(s);
        if (out.length >= max) break;
    }
    return out.length > 0 ? out : defaultValue;
}

function sanitizeParceriaSettings(
    input: {
        tipos?: string[];
        aditivoTipos?: string[];
        vigenciaOptions?: string[];
        categorias?: string[];
        thirdPartyPhaseEnabled?: boolean;
        autoExtinguishOnEnd?: boolean;
    }
): {
    tipos: string[];
    aditivoTipos: string[];
    vigenciaOptions: string[];
    categorias: string[];
    thirdPartyPhaseEnabled: boolean;
    autoExtinguishOnEnd: boolean;
} {
    return {
        tipos: sanitizeStringList(input?.tipos, 50, PARCERIA_DEFAULT_TIPOS),
        aditivoTipos: sanitizeStringList(input?.aditivoTipos, 30, PARCERIA_DEFAULT_ADITIVO_TIPOS),
        vigenciaOptions: sanitizeStringList(input?.vigenciaOptions, 30, PARCERIA_DEFAULT_VIGENCIA_OPTIONS),
        // categorias é opcional — pode ficar vazio sem cair no default.
        categorias: sanitizeStringList(input?.categorias, 30, PARCERIA_DEFAULT_CATEGORIAS),
        // Toggles: default ON para não quebrar comportamento (a fase "Aguarda
        // Terceiros" sempre existiu). O admin desliga se não quiser usá-la.
        thirdPartyPhaseEnabled: input?.thirdPartyPhaseEnabled !== false,
        autoExtinguishOnEnd: input?.autoExtinguishOnEnd === true,
    };
}

// ============================================================================
// dashboardConfig — métricas por página exibidas em "Informações Gerais".
// Estrutura: { pages: { [pageKey]: { metrics: MetricDef[] } } }
// O servidor é a fonte da verdade: tudo é saneado e limitado.
// ============================================================================
const DASH_VALID_AGGS = new Set(['count', 'sum', 'avg', 'min', 'max', 'percent']);
const DASH_VALID_OPS = new Set(['eq', 'neq', 'in', 'nin', 'gt', 'gte', 'lt', 'lte', 'filled', 'empty', 'truthy', 'falsy', 'contains']);
const DASH_VALID_FORMATS = new Set(['auto', 'number', 'currency', 'percent']);
const DASH_NO_VALUE_OPS = new Set(['filled', 'empty', 'truthy', 'falsy']);

function dashStr(v: unknown, max: number): string {
    return String(v ?? '').slice(0, max);
}

function sanitizeDashFilter(input: any): any | null {
    if (!input || typeof input !== 'object') return null;
    const field = dashStr(input.field, 60).trim();
    const op = String(input.op || '');
    if (!field || !DASH_VALID_OPS.has(op)) return null;
    const out: any = { field, op };
    if (op === 'in' || op === 'nin') {
        const arr = Array.isArray(input.value) ? input.value : [input.value];
        out.value = arr.slice(0, 50).map((x: unknown) => dashStr(x, 120));
    } else if (!DASH_NO_VALUE_OPS.has(op)) {
        const v = input.value;
        if (typeof v === 'number' && Number.isFinite(v)) out.value = v;
        else if (typeof v === 'boolean') out.value = v;
        else out.value = dashStr(v, 200);
    }
    return out;
}

function sanitizeDashMetric(input: any): any | null {
    if (!input || typeof input !== 'object') return null;
    const agg = DASH_VALID_AGGS.has(input.agg) ? input.agg : 'count';
    let size = Number(input.size);
    if (!Number.isInteger(size) || size < 1 || size > 4) size = 1;
    const needsField = ['sum', 'avg', 'min', 'max'].includes(agg);
    const filters = (Array.isArray(input.filters) ? input.filters : [])
        .slice(0, 12)
        .map(sanitizeDashFilter)
        .filter((f: any) => f !== null);
    return {
        id: dashStr(input.id, 60) || `m_${Math.random().toString(36).slice(2)}`,
        label: dashStr(input.label, 80) || 'Métrica',
        agg,
        field: needsField && input.field ? dashStr(input.field, 60) : null,
        filters,
        format: DASH_VALID_FORMATS.has(input.format) ? input.format : 'auto',
        icon: dashStr(input.icon, 40) || 'Hash',
        color: dashStr(input.color, 40) || 'indigo',
        size,
    };
}

function sanitizeDashboardConfig(input: any): { pages: Record<string, { metrics: any[] }> } {
    const out: { pages: Record<string, { metrics: any[] }> } = { pages: {} };
    const pages = input?.pages;
    if (!pages || typeof pages !== 'object') return out;
    let pageCount = 0;
    for (const key of Object.keys(pages)) {
        if (pageCount >= 50) break;
        const val = pages[key];
        if (!val || typeof val !== 'object' || !Array.isArray(val.metrics)) continue;
        const pageKey = dashStr(key, 120);
        if (!pageKey) continue;
        const metrics = val.metrics
            .slice(0, 24)
            .map(sanitizeDashMetric)
            .filter((m: any) => m !== null);
        out.pages[pageKey] = { metrics };
        pageCount += 1;
    }
    return out;
}
