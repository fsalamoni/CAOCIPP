import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { ACOES_AUDITADAS, registrarOcorrencia } from './ocorrencias';

/**
 * Região padrão das funções (São Paulo).
 */
export const REGION = 'southamerica-east1';

/**
 * E-mails de bootstrap do super-admin.
 * Permite conceder o primeiro acesso ANTES de existir qualquer registro na
 * allowlist (que é gravável apenas por Cloud Functions).
 *
 * Defina via variável de ambiente PLATFORM_ADMIN_EMAILS (lista separada por
 * vírgula). Mantido vazio por padrão (nenhum acesso implícito).
 */
function getBootstrapEmails(): string[] {
    const raw = process.env.PLATFORM_ADMIN_EMAILS || '';
    return raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
}

/**
 * Verifica se o solicitante é super-admin da plataforma.
 *
 * Aceita QUALQUER um dos mecanismos (decisão do projeto: claim + allowlist):
 *   1. Custom claim platformAdmin === true no token.
 *   2. Documento platformAdmins/{uid} com active === true.
 *   3. E-mail presente em PLATFORM_ADMIN_EMAILS (bootstrap).
 *
 * Lança HttpsError quando não autorizado.
 */
export async function assertPlatformAdmin(
    request: CallableRequest<unknown>,
    /** true quando só se pergunta "é super-admin?" (isPlatformAdmin): a negativa não vira ocorrência. */
    silencioso = false
): Promise<{ uid: string; email: string; name: string }> {
    if (!request.auth) {
        throw new HttpsError('unauthenticated', 'Usuário não autenticado.');
    }

    const uid = request.auth.uid;
    const token = request.auth.token || {};
    const email = String(token.email || '').toLowerCase();
    const name = String(token.name || 'Desconhecido');

    // A allowlist manda: acesso retirado (active === false) vale na hora, mesmo
    // com o claim ainda no token já emitido ou com o e-mail no bootstrap. Assim
    // não é preciso revogar tokens (o Auth é compartilhado com outros apps).
    const db = admin.firestore();
    const adminDoc = await db.collection('platformAdmins').doc(uid).get();
    if (adminDoc.exists && adminDoc.data()?.active === false) {
        if (!silencioso) await registrarNegativa(uid, email);
        throw new HttpsError('permission-denied', 'Acesso restrito ao super-administrador da plataforma.');
    }

    // 1. Custom claim
    if (token.platformAdmin === true) {
        return { uid, email, name };
    }

    // 2. Allowlist em Firestore
    if (adminDoc.exists && adminDoc.data()?.active === true) {
        return { uid, email, name };
    }

    // 3. Bootstrap por e-mail
    // Só e-mail confirmado pelo provedor: o Portal das partes aceita criar conta
    // de e-mail e senha, e um endereço não confirmado pode ser de outra pessoa.
    if (email && token.email_verified === true && getBootstrapEmails().includes(email)) {
        return { uid, email, name };
    }

    if (!silencioso) await registrarNegativa(uid, email);
    throw new HttpsError(
        'permission-denied',
        'Acesso restrito ao super-administrador da plataforma.'
    );
}

/** Conta logada tentou usar o painel da plataforma sem ser super-admin: média, que acumula (10 em 1 h vira alta). */
function registrarNegativa(uid: string, email: string) {
    return registrarOcorrencia({
        chave: `seguranca:painel-negado:${uid}`, categoria: 'seguranca', gravidade: 'media',
        titulo: `Acesso negado ao painel da plataforma para ${email || uid}`,
        detalhe: 'Uma conta sem permissão de super-administrador chamou uma função do painel da plataforma.',
    });
}

/**
 * Registra uma ação administrativa de plataforma no auditLogs global.
 * As ações de ACOES_AUDITADAS também viram ocorrência (ver ocorrencias.ts).
 */
export async function writePlatformAudit(
    actorUid: string,
    actorName: string,
    action: string,
    details: Record<string, unknown>
): Promise<void> {
    const db = admin.firestore();
    await db.collection('auditLogs').add({
        scope: 'platform',
        organization_id: null,
        user_id: actorUid,
        user_name: actorName,
        action,
        details,
        timestamp: FieldValue.serverTimestamp(),
    });
    const o = ACOES_AUDITADAS[action];
    if (o) {
        await registrarOcorrencia({
            chave: `seguranca:acao:${action}:${Date.now()}`, categoria: 'seguranca', gravidade: o.gravidade,
            titulo: `${o.titulo} (por ${actorName})`, detalhe: JSON.stringify(details || {}).slice(0, 500),
        });
    }
}
