import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado, orgSuspensa } from '../shared/vinculo';
import { FLAG_LABORATORIO, TERMO_TEXTO, TERMO_VERSAO, iaDoOrgao, labDoOrgao, mesclarPlataforma, motivoBloqueio } from '../shared/laboratorio';

/** Quem liga e desliga a IA do órgão: a atribuição própria ou quem já configurava o Laboratório. */
export const PERMISSOES_IA = ['configure_ia', 'configure_laboratorio'] as const;

/**
 * orgIA — liga/desliga da IA do órgão, separado do Laboratório (docs/IA_DO_ORGAO.md).
 * `estado` serve a qualquer membro; `ligar` (com o aceite do termo) e `desligar` exigem PERMISSOES_IA.
 * Grava `organizations.ia`; enquanto o órgão não gravou, a IA segue o Laboratório (iaDoOrgao).
 */
export const orgIA = onCall<{ organizationId?: string; action?: string; aceite_versao?: number }>({ region: REGION, timeoutSeconds: 30 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = /^[A-Za-z0-9_-]{1,64}$/.test(String(p.organizationId || '')) ? String(p.organizationId) : '';
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const [vincS, orgS, flagsS, platS] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('featureFlags').get(),
        db.collection('platformConfig').doc('laboratorio').get(),
    ]);
    const vinculo = vincS.data();
    if (!vinculo || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!orgS.exists) throw new HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgS.data() || {};
    const bloqueio = motivoBloqueio({
        flagLigada: flagsS.data()?.flags?.[FLAG_LABORATORIO] === true, plataforma: mesclarPlataforma(platS.data()), orgId, orgSuspensa: orgSuspensa(org),
    });
    const pode = PERMISSOES_IA.some((k) => hasOrgPermission(vinculo as any, k));
    const ia = iaDoOrgao(org);

    if (p.action === 'estado') {
        const aceite = org.ia?.aceite || org.laboratorio?.aceite;
        return {
            ativo: ia.ativo, segue_laboratorio: !ia.explicita, disponivel: !bloqueio, motivo: bloqueio,
            laboratorio_ativo: labDoOrgao(org).ativo, pode_configurar: pode,
            termo: { versao: TERMO_VERSAO, texto: TERMO_TEXTO },
            aceite: aceite ? { versao: aceite.versao, por: aceite.por, em: aceite.em?.toDate?.()?.toISOString() || null } : null,
        };
    }
    if (!pode) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar a inteligência artificial" liga ou desliga a IA do órgão.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const auditar = (action: string, details: Record<string, unknown>) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: FieldValue.serverTimestamp(),
    });
    const ref = db.collection('organizations').doc(orgId);

    if (p.action === 'ligar') {
        if (bloqueio) throw new HttpsError('failed-precondition', bloqueio);
        if (p.aceite_versao !== TERMO_VERSAO) throw new HttpsError('failed-precondition', 'Leia e aceite o termo para ligar a inteligência artificial.');
        await ref.update({
            'ia.ativo': true,
            'ia.aceite': { versao: TERMO_VERSAO, por: nome, por_uid: uid, em: FieldValue.serverTimestamp() },
            'ia.atualizado_em': FieldValue.serverTimestamp(), 'ia.atualizado_por': nome,
        });
        await auditar('IA_LIGADA', { termo_versao: TERMO_VERSAO });
        return { success: true };
    }
    if (p.action === 'desligar') {
        // Desligar vale mesmo com a plataforma bloqueando. Para toda chamada de IA do órgão, inclusive o Laboratório.
        await ref.update({ 'ia.ativo': false, 'ia.atualizado_em': FieldValue.serverTimestamp(), 'ia.atualizado_por': nome });
        await auditar('IA_DESLIGADA', {});
        return { success: true };
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
