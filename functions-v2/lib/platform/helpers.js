"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REGION = void 0;
exports.assertPlatformAdmin = assertPlatformAdmin;
exports.writePlatformAudit = writePlatformAudit;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const ocorrencias_1 = require("./ocorrencias");
/**
 * Região padrão das funções (São Paulo).
 */
exports.REGION = 'southamerica-east1';
/**
 * E-mails de bootstrap do super-admin.
 * Permite conceder o primeiro acesso ANTES de existir qualquer registro na
 * allowlist (que é gravável apenas por Cloud Functions).
 *
 * Defina via variável de ambiente PLATFORM_ADMIN_EMAILS (lista separada por
 * vírgula). Mantido vazio por padrão (nenhum acesso implícito).
 */
function getBootstrapEmails() {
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
async function assertPlatformAdmin(request, 
/** true quando só se pergunta "é super-admin?" (isPlatformAdmin): a negativa não vira ocorrência. */
silencioso = false) {
    var _a, _b;
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Usuário não autenticado.');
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
    if (adminDoc.exists && ((_a = adminDoc.data()) === null || _a === void 0 ? void 0 : _a.active) === false) {
        if (!silencioso)
            await registrarNegativa(uid, email);
        throw new https_1.HttpsError('permission-denied', 'Acesso restrito ao super-administrador da plataforma.');
    }
    // 1. Custom claim
    if (token.platformAdmin === true) {
        return { uid, email, name };
    }
    // 2. Allowlist em Firestore
    if (adminDoc.exists && ((_b = adminDoc.data()) === null || _b === void 0 ? void 0 : _b.active) === true) {
        return { uid, email, name };
    }
    // 3. Bootstrap por e-mail
    // Só e-mail confirmado pelo provedor: o Portal das partes aceita criar conta
    // de e-mail e senha, e um endereço não confirmado pode ser de outra pessoa.
    if (email && token.email_verified === true && getBootstrapEmails().includes(email)) {
        return { uid, email, name };
    }
    if (!silencioso)
        await registrarNegativa(uid, email);
    throw new https_1.HttpsError('permission-denied', 'Acesso restrito ao super-administrador da plataforma.');
}
/** Conta logada tentou usar o painel da plataforma sem ser super-admin: média, que acumula (10 em 1 h vira alta). */
function registrarNegativa(uid, email) {
    return (0, ocorrencias_1.registrarOcorrencia)({
        chave: `seguranca:painel-negado:${uid}`, categoria: 'seguranca', gravidade: 'media',
        titulo: `Acesso negado ao painel da plataforma para ${email || uid}`,
        detalhe: 'Uma conta sem permissão de super-administrador chamou uma função do painel da plataforma.',
    });
}
/**
 * Registra uma ação administrativa de plataforma no auditLogs global.
 * As ações de ACOES_AUDITADAS também viram ocorrência (ver ocorrencias.ts).
 */
async function writePlatformAudit(actorUid, actorName, action, details) {
    const db = admin.firestore();
    await db.collection('auditLogs').add({
        scope: 'platform',
        organization_id: null,
        user_id: actorUid,
        user_name: actorName,
        action,
        details,
        timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    const o = ocorrencias_1.ACOES_AUDITADAS[action];
    if (o) {
        await (0, ocorrencias_1.registrarOcorrencia)({
            chave: `seguranca:acao:${action}:${Date.now()}`, categoria: 'seguranca', gravidade: o.gravidade,
            titulo: `${o.titulo} (por ${actorName})`, detalhe: JSON.stringify(details || {}).slice(0, 500),
        });
    }
}
//# sourceMappingURL=helpers.js.map