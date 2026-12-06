"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteExpediente = void 0;
const admin = require("../shared/admin");
const arquivosDoRegistro_1 = require("../registros/arquivosDoRegistro");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const aditivos_1 = require("../registros/aditivos");
exports.deleteExpediente = (0, https_1.onCall)({ region: 'southamerica-east1' }, async (request) => {
    var _a;
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Authenticated user required');
    }
    const { id, organizationId } = request.data;
    if (!id || !organizationId) {
        throw new https_1.HttpsError('invalid-argument', 'Missing ID');
    }
    const db = admin.firestore();
    const userId = request.auth.uid;
    // 1. Verify permissions (Creator only)
    const membershipRef = db.collection('userOrganizations').doc(`${userId}_${organizationId}`);
    const membershipSnap = await membershipRef.get();
    if (!membershipSnap.exists || (0, vinculo_1.vinculoBloqueado)(membershipSnap.data())) {
        throw new https_1.HttpsError('permission-denied', 'Not a member');
    }
    // O criador pode excluir; membros precisam da permissão `delete_records`.
    if (!(0, permissions_1.hasOrgPermission)(membershipSnap.data(), 'delete_records')) {
        throw new https_1.HttpsError('permission-denied', 'Only the organization creator can delete expedientes');
    }
    // 2. Verify the target record actually belongs to this organization —
    // sem isto, um usuário com delete_records no órgão A podia apagar
    // qualquer expediente de outro órgão (B) só informando o
    // organizationId de A (que passa na checagem de permissão) junto do
    // ID do documento de B.
    const expedienteRef = db.collection('expedientes').doc(id);
    const expedienteSnap = await expedienteRef.get();
    if (!expedienteSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Expediente not found');
    }
    if (((_a = expedienteSnap.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== organizationId) {
        throw new https_1.HttpsError('permission-denied', 'Expediente belongs to another organization');
    }
    // 3. Delete (recursivo: remove também as subcoleções history/comments,
    // mesma razão da correção equivalente em processes/delete.ts).
    const depois = await (0, aditivos_1.conferirExclusao)('expedientes', organizationId, id, expedienteSnap.data() || {});
    await db.recursiveDelete(expedienteRef);
    await (0, arquivosDoRegistro_1.apagarArquivosDoRegistro)(organizationId, 'expedientes', id);
    if (depois)
        await depois(userId, request.auth.token.name || 'Usuário desconhecido');
    // 4. Update stats
    await db.collection('organizations').doc(organizationId).update({
        'stats.expedientes_count': firestore_1.FieldValue.increment(-1),
        'stats.active_expedientes': firestore_1.FieldValue.increment(-1)
    });
    // 5. Audit
    await db.collection('auditLogs').add({
        organization_id: organizationId,
        user_id: userId,
        user_name: request.auth.token.name || '',
        action: 'DELETE_EXPEDIENTE',
        details: { expediente_id: id },
        timestamp: firestore_1.FieldValue.serverTimestamp()
    });
    return { success: true };
});
//# sourceMappingURL=delete.js.map