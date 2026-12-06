import * as admin from '../shared/admin';
import { avisarSeEntrouEmAprovacao } from '../registros/avisosDocumentos';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { calculateStatus } from '../shared/status';
import { formatPersonName } from '../shared/normalization';
import { historyEntryId } from '../shared/history';
import { fireOrgWebhook } from '../shared/webhooks';
import { vinculoBloqueado } from '../shared/vinculo';
import { protegerVinculo, propagarNumero, conferirEdicaoEntrada } from '../registros/aditivos';

interface UpdateProcessRequest {
    id: string;
    organizationId: string;
    changes: Record<string, any>;
}

export const updateProcess = onCall<UpdateProcessRequest>(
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

        // Check if user is owner of process or admin/creator
        // For simplicity, we trust the membership logic here, but stricter rule would read process first.
        // Let's read process to be safe and also to update logs.
        const processRef = db.collection('processes').doc(id);
        const processSnap = await processRef.get();

        if (!processSnap.exists) {
            throw new HttpsError('not-found', 'Process not found');
        }

        const processData = processSnap.data();
        if (processData?.organization_id !== organizationId) {
            throw new HttpsError('permission-denied', 'Process belongs to another organization');
        }

        // Allow update if user is an authenticated member of the organization
        // We already verified membershipSnap.exists above
        const isMember = membershipSnap.exists;

        if (!isMember) {
            throw new HttpsError('permission-denied', 'Insufficient permissions to update this process');
        }

        // 2. Apply updates
        // Sanitize changes to prevent overwriting critical fields like id, organization_id
        delete changes.id;
        delete changes.organization_id;
        delete changes.created_at;
        delete changes.created_by;
        delete changes.activity_log; // Prevent manual log manipulation
        // Só a Cloud Function runAnonymization pode marcar um registro como
        // anonimizado — do contrário, qualquer membro poderia setar
        // `anonymized: true` manualmente para isentar o próprio registro da
        // política de retenção/anonimização do órgão (previewAnonymization
        // usa exatamente este campo para decidir o que já está isento).
        delete changes.anonymized;
        delete changes.anonymized_at;
        delete changes.anonymized_by;
        // Vínculo original/aditivo só pelo servidor; aditivo segue o nº do original.
        protegerVinculo(changes, processData, 'process_number');
        await conferirEdicaoEntrada('processes', processData, changes);
        const numeroMudou = !processData.aditivo_de && typeof changes.process_number === 'string'
            && changes.process_number.trim() !== '' && changes.process_number !== processData.process_number;

        if (typeof changes.responsible_user_name === 'string') {
            changes.responsible_user_name = formatPersonName(changes.responsible_user_name);
        }

        changes.updated_at = FieldValue.serverTimestamp();
        changes.updated_by = userId;

        // Auto-fill distribution_date when responsible changes
        if (
            changes.responsible_user_id &&
            changes.responsible_user_id !== processData.responsible_user_id &&
            !changes.distribution_date
        ) {
            const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
            changes.distribution_date = today;
        }

        // Recalculate status
        const mergedData = { ...processData, ...changes };
        const statusInChanges = changes.status;
        const currentStatus = processData.status;

        if (statusInChanges && statusInChanges !== currentStatus) {
            // Respect manual status override
        } else {
            const newStatus = calculateStatus(mergedData);
            if (newStatus && newStatus !== currentStatus) {
                changes.status = newStatus;
            }
        }

        // 3. Build per-process activity log entry
        const now = new Date();
        const logDate = now.toISOString().split('T')[0]; // YYYY-MM-DD
        const logTime = now.toTimeString().split(' ')[0]; // HH:MM:SS
        const userName = request.auth.token.name || 'Usuário desconhecido';

        // Build human-readable action description
        const fieldLabels: Record<string, string> = {
            process_number: 'Nº da Consulta - PGEA',
            consultant: 'Consulente',
            location: 'Local dos Fatos',
            entry_date: 'Data de Entrada',
            matter_object: 'Objeto da Consulta',
            matter_category: 'Matéria (Geral)',
            matter_subcategory: 'Matéria (Específica)',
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
            review_return_date: 'Retorno da Revisão',
            archived_date: 'Data de Arquivamento',
            access_restriction: 'Restrição de Acesso',
            network_folder: 'Pasta na Rede',
            decision: 'Decisão',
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
            actionDesc = 'Processo atualizado';
        }

        const logEntry = {
            date: logDate,
            time: logTime,
            user_id: userId,
            user_name: userName,
            action: actionDesc,
            timestamp: now.toISOString(),
        };

        // Append to activity_log array
        changes.activity_log = FieldValue.arrayUnion(logEntry);

        await processRef.update(changes);
        if (numeroMudou) await propagarNumero('processes', organizationId, id, 'process_number', changes.process_number, userId, userName);

        // Fase 3 (escrita dupla, ADITIVA): espelha a entrada de log na subcoleção
        // processes/{id}/history. Best-effort: NUNCA falha a atualização principal.
        // A leitura continua vindo do array activity_log (flag controla a troca futura).
        // ID determinístico => idempotente (não duplica; mantém paridade com o array).
        try {
            await processRef.collection('history').doc(historyEntryId(logEntry)).set({
                ...logEntry,
                created_at: FieldValue.serverTimestamp(),
            });
        } catch (histErr) {
            console.error('[history dual-write] process update', id, histErr);
        }

        // 4. Global Audit Log (keep for backward compat)
        await db.collection('auditLogs').add({
            organization_id: organizationId,
            user_id: userId,
            user_name: userName,
            action: 'UPDATE_PROCESS',
            details: { process_id: id, changes: Object.keys(changes) },
            timestamp: FieldValue.serverTimestamp()
        });

        // Entrou na fase de aprovação com minuta: avisa quem aprova (documentos do registro).
        await avisarSeEntrouEmAprovacao(db, organizationId, 'processes', id, processData, { ...processData, ...changes }, userId);

        // Webhooks de integração externa (flag `outbound_webhooks`).
        if (changes.archived_date && !processData.archived_date) {
            await fireOrgWebhook(organizationId, 'archived', {
                entity_type: 'process',
                entity_id: id,
                process_number: processData.process_number,
            });
        }

        return { success: true };
    }
);
