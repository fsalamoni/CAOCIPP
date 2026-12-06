import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { vinculoBloqueado } from '../shared/vinculo';

interface ClearDataRequest {
    organizationId: string;
}

/**
 * Cloud Function to permanently wipe all process data for an organization.
 * Restricted to the organization creator.
 */
export const clearOrganizationData = onCall<ClearDataRequest>(
    { region: 'southamerica-east1', cors: true },
    async (request) => {
        // 1. Authenticate user
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }

        const { organizationId } = request.data;
        if (!organizationId) {
            throw new HttpsError('invalid-argument', 'Organization ID is required');
        }

        const db = admin.firestore();
        const userId = request.auth.uid;

        // 2. Authorize - MUST be organization creator
        const membershipRef = db.collection('userOrganizations').doc(`${userId}_${organizationId}`);
        const membershipSnap = await membershipRef.get();

        if (!membershipSnap.exists || vinculoBloqueado(membershipSnap.data())) {
            throw new HttpsError('permission-denied', 'You are not a member of this organization');
        }

        const role = membershipSnap.data()?.role;
        if (role !== 'creator') {
            throw new HttpsError('permission-denied', 'Only the organization creator can wipe all data');
        }

        console.log(`[ClearData] Starting wipe for organization ${organizationId} by user ${userId}`);

        // 3. Delete processes in batches — recursivo (db.recursiveDelete) para
        // também remover as subcoleções history/comments de cada processo;
        // um `batch.delete()` simples as deixava órfãs (e, pela regra de
        // leitura delas depender de um get() no processo pai, permanentemente
        // inacessíveis) para sempre.
        const processesQuery = db.collection('processes')
            .where('organization_id', '==', organizationId);

        let deletedCount = 0;
        let hasMore = true;
        const bulkWriter = db.bulkWriter();

        // We use a loop to handle potential large data sets exceeding single batch limits
        while (hasMore) {
            const snapshot = await processesQuery.limit(500).get();

            if (snapshot.empty) {
                hasMore = false;
                break;
            }

            await Promise.all(
                snapshot.docs.map((doc) => db.recursiveDelete(doc.ref, bulkWriter))
            );
            deletedCount += snapshot.size;
            console.log(`[ClearData] Deleted ${deletedCount} processes so far...`);

            // Safety break to prevent infinite loops if something goes wrong with the query
            if (snapshot.size < 500) {
                hasMore = false;
            }
        }
        await bulkWriter.close();
        // Arquivos dos documentos das Consultas apagadas (minutas e anexos).
        await admin.storage().bucket().deleteFiles({ prefix: `registros/${organizationId}/processes/` }).catch((e) => console.warn('[ClearData] arquivos', e));

        // 4. Reset organization stats
        await db.collection('organizations').doc(organizationId).update({
            'stats.processes_count': 0,
            'stats.active_processes': 0,
            'updated_at': admin.firestore.FieldValue.serverTimestamp()
        });

        // 5. Audit Log
        await db.collection('auditLogs').add({
            organization_id: organizationId,
            user_id: userId,
            user_name: request.auth.token.name || '',
            action: 'CLEAR_ORGANIZATION_DATA',
            details: {
                processes_deleted: deletedCount,
                timestamp: new Date().toISOString()
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });

        return {
            success: true,
            deletedCount,
            message: `${deletedCount} processos foram removidos com sucesso da organização.`
        };
    }
);
