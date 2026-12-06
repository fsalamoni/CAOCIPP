import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { formatPersonName } from '../shared/normalization';

interface UpdateProfileRequest {
    full_name?: string;
    platform_name?: string;
    function?: string;
    notification_email?: string;
    two_factor_enabled?: boolean;
}

export const updateProfile = onCall<UpdateProfileRequest>(
    { region: 'southamerica-east1' },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Authenticated user required');
        }

        // A função no órgão é da gestão do órgão (Membros), não do Perfil: `function` vinda de
        // um cliente antigo é ignorada, para ninguém se dar a função "decisória" sozinho.
        const { full_name, platform_name, notification_email, two_factor_enabled } = request.data as any;
        const userId = request.auth.uid;
        const db = admin.firestore();

        const updates: any = {};
        if (full_name !== undefined) updates.full_name = formatPersonName(full_name);
        if (platform_name !== undefined) updates.platform_name = formatPersonName(platform_name);
        if (notification_email !== undefined) {
            const trimmedEmail = String(notification_email || '').trim().slice(0, 200);
            if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
                throw new HttpsError('invalid-argument', 'notification_email inválido.');
            }
            updates.notification_email = trimmedEmail;
        }
        if (two_factor_enabled !== undefined) updates.two_factor_enabled = two_factor_enabled === true;

        updates.updated_at = FieldValue.serverTimestamp();

        // Update 'users' collection
        await db.collection('users').doc(userId).update(updates);

        // Also update all memberships to keep names in sync?
        // This is expensive (denormalization trade-off). 
        // For now, let's NOT update memberships automatically, or only if name changes.
        // If name changes, finding all userOrganizations where user_id == userId and updating user_name.

        if (full_name || platform_name) {
            const normalizedName = formatPersonName(full_name || platform_name);
            const modulesSnap = await db.collection('userOrganizations')
                .where('user_id', '==', userId)
                .get();

            if (!modulesSnap.empty) {
                const batch = db.batch();
                modulesSnap.docs.forEach(doc => {
                    batch.update(doc.ref, { user_name: normalizedName });
                });
                await batch.commit();
            }
        }

        return { success: true };
    }
);
