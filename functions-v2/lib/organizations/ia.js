"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orgIA = exports.PERMISSOES_IA = void 0;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const laboratorio_1 = require("../shared/laboratorio");
/** Quem liga e desliga a IA do órgão: a atribuição própria ou quem já configurava o Laboratório. */
exports.PERMISSOES_IA = ['configure_ia', 'configure_laboratorio'];
/**
 * orgIA — liga/desliga da IA do órgão, separado do Laboratório (docs/IA_DO_ORGAO.md).
 * `estado` serve a qualquer membro; `ligar` (com o aceite do termo) e `desligar` exigem PERMISSOES_IA.
 * Grava `organizations.ia`; enquanto o órgão não gravou, a IA segue o Laboratório (iaDoOrgao).
 */
exports.orgIA = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 30 }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = /^[A-Za-z0-9_-]{1,64}$/.test(String(p.organizationId || '')) ? String(p.organizationId) : '';
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const [vincS, orgS, flagsS, platS] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('featureFlags').get(),
        db.collection('platformConfig').doc('laboratorio').get(),
    ]);
    const vinculo = vincS.data();
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!orgS.exists)
        throw new https_1.HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgS.data() || {};
    const bloqueio = (0, laboratorio_1.motivoBloqueio)({
        flagLigada: ((_b = (_a = flagsS.data()) === null || _a === void 0 ? void 0 : _a.flags) === null || _b === void 0 ? void 0 : _b[laboratorio_1.FLAG_LABORATORIO]) === true, plataforma: (0, laboratorio_1.mesclarPlataforma)(platS.data()), orgId, orgSuspensa: (0, vinculo_1.orgSuspensa)(org),
    });
    const pode = exports.PERMISSOES_IA.some((k) => (0, permissions_1.hasOrgPermission)(vinculo, k));
    const ia = (0, laboratorio_1.iaDoOrgao)(org);
    if (p.action === 'estado') {
        const aceite = ((_c = org.ia) === null || _c === void 0 ? void 0 : _c.aceite) || ((_d = org.laboratorio) === null || _d === void 0 ? void 0 : _d.aceite);
        return {
            ativo: ia.ativo, segue_laboratorio: !ia.explicita, disponivel: !bloqueio, motivo: bloqueio,
            laboratorio_ativo: (0, laboratorio_1.labDoOrgao)(org).ativo, pode_configurar: pode,
            termo: { versao: laboratorio_1.TERMO_VERSAO, texto: laboratorio_1.TERMO_TEXTO },
            aceite: aceite ? { versao: aceite.versao, por: aceite.por, em: ((_g = (_f = (_e = aceite.em) === null || _e === void 0 ? void 0 : _e.toDate) === null || _f === void 0 ? void 0 : _f.call(_e)) === null || _g === void 0 ? void 0 : _g.toISOString()) || null } : null,
        };
    }
    if (!pode)
        throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar a inteligência artificial" liga ou desliga a IA do órgão.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const auditar = (action, details) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    const ref = db.collection('organizations').doc(orgId);
    if (p.action === 'ligar') {
        if (bloqueio)
            throw new https_1.HttpsError('failed-precondition', bloqueio);
        if (p.aceite_versao !== laboratorio_1.TERMO_VERSAO)
            throw new https_1.HttpsError('failed-precondition', 'Leia e aceite o termo para ligar a inteligência artificial.');
        await ref.update({
            'ia.ativo': true,
            'ia.aceite': { versao: laboratorio_1.TERMO_VERSAO, por: nome, por_uid: uid, em: firestore_1.FieldValue.serverTimestamp() },
            'ia.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'ia.atualizado_por': nome,
        });
        await auditar('IA_LIGADA', { termo_versao: laboratorio_1.TERMO_VERSAO });
        return { success: true };
    }
    if (p.action === 'desligar') {
        // Desligar vale mesmo com a plataforma bloqueando. Para toda chamada de IA do órgão, inclusive o Laboratório.
        await ref.update({ 'ia.ativo': false, 'ia.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'ia.atualizado_por': nome });
        await auditar('IA_DESLIGADA', {});
        return { success: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=ia.js.map