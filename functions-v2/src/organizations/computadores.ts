import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado } from '../shared/vinculo';
import * as U from '../shared/labAutomacoes';
import { lerFlags, modulosAtivos } from '../shared/modulos';
import { resolveJurimetriaSettings } from '../shared/jurimetria';
import { ACOES_COMPUTADORES, PERMISSOES_CONFIGURAR, capacidadesDosComputadores, secaoDisponivel } from '../shared/computadores';
import { acoesComputadores, enderecoPC, motivoAgirParado } from '../laboratorio/automacoes';

/**
 * orgComputadores — Computadores do órgão fora do Laboratório (docs/COMPUTADORES.md).
 * Painel Administrativo › Computadores e integrações e o Perfil de cada pessoa usam esta porta;
 * os dados continuam onde estavam (labDispositivos, labPareamentos, labConfig.automacao).
 */
export const orgComputadores = onCall<{ organizationId?: string; action?: string } & Record<string, unknown>>({ region: REGION, timeoutSeconds: 60 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = /^[A-Za-z0-9_-]{1,64}$/.test(String(p.organizationId || '')) ? String(p.organizationId) : '';
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const [vincS, orgS, flags] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(), db.collection('organizations').doc(orgId).get(), lerFlags(db),
    ]);
    const vinculo = vincS.data();
    if (!vinculo || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!secaoDisponivel(flags)) throw new HttpsError('failed-precondition', 'Nenhum módulo que usa o computador está liberado na plataforma.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const org = orgS.data() || {};
    const fech = resolveJurimetriaSettings(org).fechamento;
    const capacidades = capacidadesDosComputadores({ flags, org, jurimetriaAtiva: modulosAtivos(org, flags).juri, fechamento: { ativo: fech.ativo, modos: { pc: fech.modos.pc } } });

    if (p.action === 'estado') {
        const trava = await motivoAgirParado(db, orgId);
        const em = (await db.collection('labConfig').doc(orgId).get()).data()?.automacao?.emergencia;
        return {
            pode: { configurar: PERMISSOES_CONFIGURAR.some((k) => hasOrgPermission(vinculo as any, k)) },
            pc_ligado: trava.pc, parado: trava.motivo, endereco: enderecoPC(),
            emergencia: em?.ativa ? { motivo: em.motivo || '', por: em.por || '' } : null,
            capacidades,
        };
    }
    if (!ACOES_COMPUTADORES.has(String(p.action))) throw new HttpsError('invalid-argument', 'Ação desconhecida.');
    try {
        const r = await acoesComputadores(db, { orgId, uid, nome, vinculo }, p);
        // A pessoa vê no Perfil para que o computador serve neste órgão.
        return p.action === 'pc_meus' ? { ...r, capacidades } : r;
    } catch (e) {
        if (e instanceof U.InvalidoAutomacao) throw new HttpsError('failed-precondition', e.message);
        throw e;
    }
});
