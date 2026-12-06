"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateExpediente = void 0;
const admin = require("../shared/admin");
const avisosDocumentos_1 = require("../registros/avisosDocumentos");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const status_1 = require("../shared/status");
const history_1 = require("../shared/history");
const normalization_1 = require("../shared/normalization");
const webhooks_1 = require("../shared/webhooks");
const vinculo_1 = require("../shared/vinculo");
const aditivos_1 = require("../registros/aditivos");
exports.updateExpediente = (0, https_1.onCall)({ region: 'southamerica-east1' }, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authenticated user required');
    }
    const { id, organizationId, changes } = request.data;
    if (!id || !organizationId || !changes) {
        throw new https_1.HttpsError('invalid-argument', 'Missing required fields');
    }
    const db = admin.firestore();
    const userId = request.auth.uid;
    // 1. Verify permissions
    const membershipRef = db.collection('userOrganizations').doc(`${userId}_${organizationId}`);
    const membershipSnap = await membershipRef.get();
    if (!membershipSnap.exists || (0, vinculo_1.vinculoBloqueado)(membershipSnap.data())) {
        throw new https_1.HttpsError('permission-denied', 'You are not a member of this organization');
    }
    // 2. Read existing expediente
    const expedienteRef = db.collection('expedientes').doc(id);
    const expedienteSnap = await expedienteRef.get();
    if (!expedienteSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Expediente not found');
    }
    const expedienteData = expedienteSnap.data();
    if ((expedienteData === null || expedienteData === void 0 ? void 0 : expedienteData.organization_id) !== organizationId) {
        throw new https_1.HttpsError('permission-denied', 'Expediente belongs to another organization');
    }
    // 3. Sanitize changes
    delete changes.id;
    delete changes.organization_id;
    delete changes.created_at;
    delete changes.created_by;
    delete changes.activity_log;
    // Só a Cloud Function runAnonymization pode marcar um registro como
    // anonimizado (ver mesma proteção em processes/update.ts).
    delete changes.anonymized;
    delete changes.anonymized_at;
    delete changes.anonymized_by;
    // Vínculo original/aditivo só pelo servidor; aditivo segue o nº do original.
    (0, aditivos_1.protegerVinculo)(changes, expedienteData, 'expediente_number');
    await (0, aditivos_1.conferirEdicaoEntrada)('expedientes', expedienteData, changes);
    const numeroMudou = !expedienteData.aditivo_de && typeof changes.expediente_number === 'string'
        && changes.expediente_number.trim() !== '' && changes.expediente_number !== expedienteData.expediente_number;
    if (typeof changes.responsible_user_name === 'string') {
        changes.responsible_user_name = (0, normalization_1.formatPersonName)(changes.responsible_user_name);
    }
    changes.updated_at = firestore_1.FieldValue.serverTimestamp();
    changes.updated_by = userId;
    // Auto-fill distribution_date when responsible changes
    if (changes.responsible_user_id &&
        changes.responsible_user_id !== expedienteData.responsible_user_id &&
        !changes.distribution_date) {
        const today = new Date().toISOString().split('T')[0];
        changes.distribution_date = today;
    }
    // Recalculate status
    const mergedData = Object.assign(Object.assign({}, expedienteData), changes);
    const statusInChanges = changes.status;
    const currentStatus = expedienteData.status;
    if (statusInChanges && statusInChanges !== currentStatus) {
        // Respect manual status override
    }
    else {
        const newStatus = (0, status_1.calculateStatus)(mergedData);
        if (newStatus && newStatus !== currentStatus) {
            changes.status = newStatus;
        }
    }
    // 4. Build activity log entry
    const now = new Date();
    const logDate = now.toISOString().split('T')[0];
    const logTime = now.toTimeString().split(' ')[0];
    const userName = request.auth.token.name || 'Usuário desconhecido';
    const fieldLabels = {
        expediente_number: 'Nº do Expediente - PGEA',
        system: 'Sistema',
        origin: 'Origem',
        entry_date: 'Data de Entrada',
        object: 'Objeto',
        urgency_request: 'Pedido de Urgência',
        distribution_date: 'Data de Distribuição',
        responsible_user_id: 'Responsável',
        responsible_user_name: 'Nome do Responsável',
        analysis_start_date: 'Início da Análise',
        observations: 'Observações',
        third_party_referral_date: 'Data da Remessa a Terceiros',
        third_party_recipient: 'Remetido para (Terceiro)',
        review_submission_date: 'Remessa para Revisão',
        reviewed_date: 'Revisão Concluída',
        review_return_date: 'Devolução após Revisão',
        archived_date: 'Data de Arquivamento',
        network_folder: 'Pasta na Rede',
        status: 'Status',
    };
    const changedFields = Object.keys(changes)
        .filter(k => !['updated_at', 'updated_by'].includes(k))
        .map(k => fieldLabels[k] || k);
    let actionDesc = '';
    if (changedFields.length === 1 && changes.status && changes.status !== currentStatus) {
        actionDesc = `Status alterado de "${currentStatus || 'Pendente'}" para "${changes.status}"`;
    }
    else if (changedFields.length > 0) {
        actionDesc = `Campos atualizados: ${changedFields.join(', ')}`;
    }
    else {
        actionDesc = 'Expediente atualizado';
    }
    const logEntry = {
        date: logDate,
        time: logTime,
        user_id: userId,
        user_name: userName,
        action: actionDesc,
        timestamp: now.toISOString(),
    };
    changes.activity_log = firestore_1.FieldValue.arrayUnion(logEntry);
    await expedienteRef.update(changes);
    if (numeroMudou)
        await (0, aditivos_1.propagarNumero)('expedientes', organizationId, id, 'expediente_number', changes.expediente_number, userId, userName);
    // Fase 3 (escrita dupla, ADITIVA): espelha a entrada de log na subcoleção
    // expedientes/{id}/history. Best-effort: NUNCA falha a atualização principal.
    // ID determinístico => idempotente (não duplica; mantém paridade com o array).
    try {
        await expedienteRef.collection('history').doc((0, history_1.historyEntryId)(logEntry)).set(Object.assign(Object.assign({}, logEntry), { created_at: firestore_1.FieldValue.serverTimestamp() }));
    }
    catch (histErr) {
        console.error('[history dual-write] expediente update', id, histErr);
    }
    // 5. Global Audit Log
    await db.collection('auditLogs').add({
        organization_id: organizationId,
        user_id: userId,
        user_name: userName,
        action: 'UPDATE_EXPEDIENTE',
        details: { expediente_id: id, changes: Object.keys(changes) },
        timestamp: firestore_1.FieldValue.serverTimestamp()
    });
    // Webhooks de integração externa (flag `outbound_webhooks`).
    if (changes.archived_date && !expedienteData.archived_date) {
        await (0, webhooks_1.fireOrgWebhook)(organizationId, 'archived', {
            entity_type: 'expediente',
            entity_id: id,
            expediente_number: expedienteData.expediente_number,
        });
    }
    // Entrou na fase de aprovação com minuta: avisa quem aprova (documentos do registro).
    await (0, avisosDocumentos_1.avisarSeEntrouEmAprovacao)(db, organizationId, 'expedientes', id, expedienteData || {}, Object.assign(Object.assign({}, expedienteData), changes), userId);
    return { success: true };
});
//# sourceMappingURL=update.js.map