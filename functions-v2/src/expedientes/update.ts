import * as admin from '../shared/admin';
import { avisarSeEntrouEmAprovacao } from '../registros/avisosDocumentos';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { calculateStatus } from '../shared/status';
import { historyEntryId } from '../shared/history';
import { formatPersonName } from '../shared/normalization';
import { fireOrgWebhook } from '../shared/webhooks';
import { vinculoBloqueado } from '../shared/vinculo';
import { protegerVinculo, propagarNumero, conferirEdicaoEntrada } from '../registros/aditivos';

interface UpdateExpedienteRequest {
    id: string;
    organizationId: string;
    changes: Record<string, any>;
}

export const updateExpediente = onCall<UpdateExpedienteRequest>(
    { region: 'southamerica-east1' },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Authenticated user required');
        }

        const { id, organizationId, changes } = request.data;
        if (!id || !organizationId || !changes) {
            throw new HttpsError('invalid-argument', 'Missing required fields');
        }

        const db = admin.firestore();
        const userId = request.auth.uid;

        // 1. Verify permissions
        const membershipRef = db.collection('userOrganizations').doc(`${userId}_${organizationId}`);
        const membershipSnap = await membershipRef.get();

        if (!membershipSnap.exists || vinculoBloqueado(membershipSnap.data())) {
            throw new HttpsError('permission-denied', 'You are not a member of this organization');
        }

        // 2. Read existing expediente
        const expedienteRef = db.collection('expedientes').doc(id);
        const expedienteSnap = await expedienteRef.get();

        if (!expedienteSnap.exists) {
            throw new HttpsError('not-found', 'Expediente not found');
        }

        const expedienteData = expedienteSnap.data();
        if (expedienteData?.organization_id !== organizationId) {
            throw new HttpsError('permission-denied', 'Expediente belongs to another organization');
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
        protegerVinculo(changes, expedienteData, 'expediente_number');
        await conferirEdicaoEntrada('expedientes', expedienteData, changes);
        const numeroMudou = !expedienteData.aditivo_de && typeof changes.expediente_number === 'string'
            && changes.expediente_number.trim() !== '' && changes.expediente_number !== expedienteData.expediente_number;

        if (typeof changes.responsible_user_name === 'string') {
            changes.responsible_user_name = formatPersonName(changes.responsible_user_name);
        }

        changes.updated_at = FieldValue.serverTimestamp();
        changes.updated_by = userId;

        // Auto-fill distribution_date when responsible changes
        if (
            changes.responsible_user_id &&
            changes.responsible_user_id !== expedienteData.responsible_user_id &&
            !changes.distribution_date
        ) {
            const today = new Date().toISOString().split('T')[0];
            changes.distribution_date = today;
        }

        // Recalculate status
        const mergedData = { ...expedienteData, ...changes };
        const statusInChanges = changes.status;
        const currentStatus = expedienteData.status;

        if (statusInChanges && statusInChanges !== currentStatus) {
            // Respect manual status override
        } else {
            const newStatus = calculateStatus(mergedData);
            if (newStatus && newStatus !== currentStatus) {
                changes.status = newStatus;
            }
        }

        // 4. Build activity log entry
        const now = new Date();
        const logDate = now.toISOString().split('T')[0];
        const logTime = now.toTimeString().split(' ')[0];
        const userName = request.auth.token.name || 'Usuário desconhecido';

        const fieldLabels: Record<string, string> = {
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
        } else if (changedFields.length > 0) {
            actionDesc = `Campos atualizados: ${changedFields.join(', ')}`;
        } else {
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

        changes.activity_log = FieldValue.arrayUnion(logEntry);

        await expedienteRef.update(changes);
        if (numeroMudou) await propagarNumero('expedientes', organizationId, id, 'expediente_number', changes.expediente_number, userId, userName);

        // Fase 3 (escrita dupla, ADITIVA): espelha a entrada de log na subcoleção
        // expedientes/{id}/history. Best-effort: NUNCA falha a atualização principal.
        // ID determinístico => idempotente (não duplica; mantém paridade com o array).
        try {
            await expedienteRef.collection('history').doc(historyEntryId(logEntry)).set({
                ...logEntry,
                created_at: FieldValue.serverTimestamp(),
            });
        } catch (histErr) {
            console.error('[history dual-write] expediente update', id, histErr);
        }

        // 5. Global Audit Log
        await db.collection('auditLogs').add({
            organization_id: organizationId,
            user_id: userId,
            user_name: userName,
            action: 'UPDATE_EXPEDIENTE',
            details: { expediente_id: id, changes: Object.keys(changes) },
            timestamp: FieldValue.serverTimestamp()
        });

        // Webhooks de integração externa (flag `outbound_webhooks`).
        if (changes.archived_date && !expedienteData.archived_date) {
            await fireOrgWebhook(organizationId, 'archived', {
                entity_type: 'expediente',
                entity_id: id,
                expediente_number: expedienteData.expediente_number,
            });
        }

        // Entrou na fase de aprovação com minuta: avisa quem aprova (documentos do registro).
        await avisarSeEntrouEmAprovacao(db, organizationId, 'expedientes', id, expedienteData || {}, { ...expedienteData, ...changes }, userId);

        return { success: true };
    }
);
