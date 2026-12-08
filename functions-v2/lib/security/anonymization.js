"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runAnonymization = exports.previewAnonymization = exports.CAMPOS_LIVRES = void 0;
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const vinculo_1 = require("../shared/vinculo");
const labSeguranca_1 = require("../shared/labSeguranca");
const servicosDocumento_1 = require("../shared/servicosDocumento");
/** Campos de texto livre das Consultas que a anonimização também limpa. */
exports.CAMPOS_LIVRES = ['matter_object', 'decision', 'observations'];
// Política de retenção e anonimização (flag `data_retention_policy`, alto
// risco). Duas etapas OBRIGATÓRIAS e distintas — nunca automáticas:
//   1. previewAnonymization: lista o que SERIA anonimizado, sem alterar nada.
//   2. runAnonymization: anonimiza APENAS os IDs explicitamente confirmados
//      pelo Criador (não "todos os elegíveis" — a lista vem da preview).
// Nenhuma rotina agendada dispara isto sozinha.
async function assertIsCreator(db, userId, organizationId) {
    var _a;
    const membershipSnap = await db.collection('userOrganizations').doc(`${userId}_${organizationId}`).get();
    if (!membershipSnap.exists || (0, vinculo_1.vinculoBloqueado)(membershipSnap.data()) || ((_a = membershipSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'creator') {
        throw new https_1.HttpsError('permission-denied', 'Apenas o Criador do órgão pode gerenciar a política de retenção.');
    }
}
function isEligible(data, cutoff) {
    if (data.anonymized === true)
        return false;
    if (!data.archived_date)
        return false;
    const archived = new Date(data.archived_date);
    if (isNaN(archived.getTime()))
        return false;
    return archived <= cutoff;
}
exports.previewAnonymization = (0, https_1.onCall)({ region: 'southamerica-east1' }, async (request) => {
    var _a;
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authenticated user required');
    }
    const { organizationId } = request.data || {};
    if (!organizationId) {
        throw new https_1.HttpsError('invalid-argument', 'organizationId é obrigatório.');
    }
    const db = admin.firestore();
    await assertIsCreator(db, request.auth.uid, organizationId);
    const orgSnap = await db.collection('organizations').doc(organizationId).get();
    const retentionConfig = (_a = orgSnap.data()) === null || _a === void 0 ? void 0 : _a.retentionConfig;
    const anonymizeAfterDays = Number(retentionConfig === null || retentionConfig === void 0 ? void 0 : retentionConfig.anonymizeAfterDays) || 365;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - anonymizeAfterDays);
    const snap = await db.collection('processes')
        .where('organization_id', '==', organizationId)
        .limit(2000)
        .get();
    const eligible = snap.docs
        .filter((d) => isEligible(d.data(), cutoff))
        .map((d) => ({
        id: d.id,
        process_number: d.data().process_number || '',
        consultant: d.data().consultant || '',
        archived_date: d.data().archived_date || '',
    }));
    return {
        anonymizeAfterDays,
        totalEligible: eligible.length,
        items: eligible.slice(0, 300),
    };
});
exports.runAnonymization = (0, https_1.onCall)(
// Até 300 registros com 3 textos cada no reconhecimento de nomes.
{ region: 'southamerica-east1', timeoutSeconds: 540 }, async (request) => {
    var _a;
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authenticated user required');
    }
    const { organizationId, ids } = request.data || {};
    if (!organizationId || !Array.isArray(ids) || ids.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'organizationId e ids são obrigatórios.');
    }
    if (ids.length > 300) {
        throw new https_1.HttpsError('invalid-argument', 'Máximo de 300 registros por execução.');
    }
    const db = admin.firestore();
    const userId = request.auth.uid;
    await assertIsCreator(db, userId, organizationId);
    const orgSnap = await db.collection('organizations').doc(organizationId).get();
    const retentionConfig = (_a = orgSnap.data()) === null || _a === void 0 ? void 0 : _a.retentionConfig;
    const anonymizeAfterDays = Number(retentionConfig === null || retentionConfig === void 0 ? void 0 : retentionConfig.anonymizeAfterDays) || 365;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - anonymizeAfterDays);
    // Revalida no servidor: só anonimiza o que ainda é elegível AGORA (evita
    // que uma lista de IDs desatualizada/manipulada anonimize algo indevido).
    const refs = ids.map((id) => db.collection('processes').doc(id));
    const snaps = await db.getAll(...refs);
    const batch = db.bulkWriter();
    let anonymizedCount = 0;
    const now = admin.firestore.FieldValue.serverTimestamp();
    for (const snap of snaps) {
        const data = snap.data();
        if (!snap.exists || !data || data.organization_id !== organizationId)
            continue;
        if (!isEligible(data, cutoff))
            continue;
        // Textos livres: CPF, CNPJ, e-mail e telefone sempre; nomes de pessoas e endereços
        // quando a IA local está no ar (docs/SERVICOS_DOCUMENTOS.md).
        // O nome do consulente é conhecido: sai dos textos mesmo sem a IA local.
        const consulente = String(data.consultant || '');
        const textos = {};
        for (const campo of exports.CAMPOS_LIVRES) {
            if (typeof data[campo] !== 'string' || !data[campo].trim())
                continue;
            const r = (0, labSeguranca_1.anonimizarTexto)(data[campo], [...((await (0, servicosDocumento_1.entidadesDe)(data[campo])) || []), { tipo: 'PESSOA', texto: consulente }]);
            if (r.texto !== data[campo])
                textos[campo] = r.texto;
        }
        // Histórico (lista no registro e subcoleção) e comentários: o nome antigo do consulente
        // e os dados pessoais de formato fixo saem também de lá.
        const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const historico = Array.isArray(data.activity_log) ? { activity_log: (0, labSeguranca_1.limparEntrada)(data.activity_log, consulente) } : {};
        for (const sub of ['history', 'comments']) {
            const itens = await snap.ref.collection(sub).get();
            for (const d of itens.docs) {
                const novo = (0, labSeguranca_1.limparEntrada)(d.data(), consulente);
                if (!igual(novo, d.data()))
                    void batch.set(d.ref, novo);
            }
        }
        void batch.update(snap.ref, Object.assign(Object.assign(Object.assign({}, textos), historico), { consultant: 'Consulente anonimizado (LGPD)', anonymized: true, anonymized_at: now, anonymized_by: userId }));
        anonymizedCount += 1;
    }
    if (anonymizedCount === 0) {
        return { success: true, anonymizedCount: 0 };
    }
    await batch.close();
    await db.collection('auditLogs').add({
        organization_id: organizationId,
        user_id: userId,
        user_name: request.auth.token.name || 'Usuário',
        action: 'ANONYMIZE_RECORDS',
        details: { count: anonymizedCount },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { success: true, anonymizedCount };
});
//# sourceMappingURL=anonymization.js.map