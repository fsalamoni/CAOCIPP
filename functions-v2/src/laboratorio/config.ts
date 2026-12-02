import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado, orgSuspensa } from '../shared/vinculo';
import {
    FLAG_LABORATORIO, TERMO_TEXTO, TERMO_VERSAO, aplicarSubmodulos, labDoOrgao, mesclarPlataforma, motivoBloqueio,
} from '../shared/laboratorio';
import { DONO_PLATAFORMA } from '../shared/labProvedores';
import { lerConfig } from './motor';
import { configAssistente, pronto } from '../shared/labAssistente';

/**
 * laboratorioConfig — liga, desliga e mostra o estado do Laboratório no órgão
 * (docs/LABORATORIO.md). Grava só `organizations/{id}.laboratorio`.
 *
 * Ações:
 *  - estado:     o que o órgão tem ligado, se a plataforma permite e o termo de aceite.
 *  - ligar:      exige `configure_laboratorio`, a plataforma permitir e o aceite do termo na versão atual.
 *  - desligar:   esconde as telas; nada é apagado.
 *  - submodulos: liga/desliga Acervo, Assistente e Agente na tela (este exige o Assistente).
 */

interface Pedido {
    organizationId?: string;
    action?: 'estado' | 'ligar' | 'desligar' | 'submodulos';
    aceite_versao?: number;
    submodulos?: Record<string, unknown>;
}

export const laboratorioConfig = onCall<Pedido>({ region: REGION }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;

    const [vinculoSnap, orgSnap, flagsSnap, platSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('featureFlags').get(),
        db.collection('platformConfig').doc('laboratorio').get(),
    ]);
    const vinculo = vinculoSnap.data();
    if (!vinculoSnap.exists || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!orgSnap.exists) throw new HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgSnap.data() || {};
    const plataforma = mesclarPlataforma(platSnap.data());
    const bloqueio = motivoBloqueio({
        flagLigada: flagsSnap.data()?.flags?.[FLAG_LABORATORIO] === true,
        plataforma,
        orgId,
        orgSuspensa: orgSuspensa(org),
    });
    const podeConfigurar = hasOrgPermission(vinculo, 'configure_laboratorio');
    const atual = labDoOrgao(org);

    if (p.action === 'estado') {
        // Passos de implantação da IA (só contagens; nada de chave nem preço).
        const [cfgIA, platIA, labDoc] = await Promise.all([lerConfig(db, orgId), lerConfig(db, DONO_PLATAFORMA), db.collection('labConfig').doc(orgId).get()]);
        const aut = platIA.autorizacoes?.[orgId];
        const provedoresIA = new Set([...Object.keys(cfgIA.provedores), ...(aut?.provedores || []).filter((id) => platIA.provedores[id])]);
        return {
            ia: {
                provedores: provedoresIA.size,
                modelos: Object.entries(cfgIA.catalogo).filter(([id]) => provedoresIA.has(id)).reduce((t, [, l]) => t + l.length, 0),
                orcamento: Number(cfgIA.orcamento?.mensal_brl) > 0 || Number(aut?.orcamento_brl) > 0,
                plataforma_autorizou: !!aut,
                assistente_pronto: pronto(configAssistente(labDoc.data()?.assistente)),
            },
            laboratorio: atual,
            disponivel: !bloqueio,
            motivo: bloqueio,
            situacao: plataforma.situacao,
            pode_configurar: podeConfigurar,
            termo: { versao: TERMO_VERSAO, texto: TERMO_TEXTO },
            aceite: org.laboratorio?.aceite ? {
                versao: org.laboratorio.aceite.versao,
                por: org.laboratorio.aceite.por,
                em: org.laboratorio.aceite.em?.toDate?.()?.toISOString() || null,
            } : null,
        };
    }

    if (!podeConfigurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera o módulo.');
    const nome = String(vinculo?.user_name || request.auth.token.name || 'Usuário');
    const ref = db.collection('organizations').doc(orgId);
    const auditar = (acao: string, detalhes: Record<string, unknown>) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp(),
    });

    if (p.action === 'ligar') {
        if (bloqueio) throw new HttpsError('failed-precondition', bloqueio);
        if (p.aceite_versao !== TERMO_VERSAO) throw new HttpsError('failed-precondition', 'Leia e aceite o termo para ligar o Laboratório.');
        await ref.update({
            'laboratorio.ativo': true,
            'laboratorio.aceite': { versao: TERMO_VERSAO, por: nome, por_uid: uid, em: FieldValue.serverTimestamp() },
            'laboratorio.atualizado_em': FieldValue.serverTimestamp(),
            'laboratorio.atualizado_por': nome,
        });
        await auditar('LABORATORIO_LIGADO', { termo_versao: TERMO_VERSAO });
        return { success: true };
    }

    if (p.action === 'desligar') {
        // Desligar vale mesmo com a plataforma bloqueando: é sempre seguro.
        await ref.update({ 'laboratorio.ativo': false, 'laboratorio.atualizado_em': FieldValue.serverTimestamp(), 'laboratorio.atualizado_por': nome });
        await auditar('LABORATORIO_DESLIGADO', {});
        return { success: true };
    }

    if (p.action === 'submodulos') {
        const prox = aplicarSubmodulos(atual, p.submodulos || {});
        const ligando = (['acervo', 'assistente', 'agente_tela'] as const).some((k) => prox[k].ativo && !atual[k].ativo);
        if (ligando && (bloqueio || !atual.ativo)) throw new HttpsError('failed-precondition', bloqueio || 'Ligue o Laboratório antes dos submódulos.');
        await ref.update({
            'laboratorio.acervo': prox.acervo,
            'laboratorio.assistente': prox.assistente,
            'laboratorio.agente_tela': prox.agente_tela,
            'laboratorio.atualizado_em': FieldValue.serverTimestamp(),
            'laboratorio.atualizado_por': nome,
        });
        await auditar('LABORATORIO_SUBMODULOS', { acervo: prox.acervo.ativo, assistente: prox.assistente.ativo, agente_tela: prox.agente_tela.ativo });
        return { success: true, laboratorio: prox };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
