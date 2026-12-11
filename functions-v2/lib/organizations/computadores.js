"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orgComputadores = void 0;
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const U = require("../shared/labAutomacoes");
const modulos_1 = require("../shared/modulos");
const jurimetria_1 = require("../shared/jurimetria");
const computadores_1 = require("../shared/computadores");
const automacoes_1 = require("../laboratorio/automacoes");
/**
 * orgComputadores — Computadores do órgão fora do Laboratório (docs/COMPUTADORES.md).
 * Painel Administrativo › Computadores e integrações e o Perfil de cada pessoa usam esta porta;
 * os dados continuam onde estavam (labDispositivos, labPareamentos, labConfig.automacao).
 */
exports.orgComputadores = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 60 }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = /^[A-Za-z0-9_-]{1,64}$/.test(String(p.organizationId || '')) ? String(p.organizationId) : '';
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const [vincS, orgS, flags] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(), db.collection('organizations').doc(orgId).get(), (0, modulos_1.lerFlags)(db),
    ]);
    const vinculo = vincS.data();
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!(0, computadores_1.secaoDisponivel)(flags))
        throw new https_1.HttpsError('failed-precondition', 'Nenhum módulo que usa o computador está liberado na plataforma.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const org = orgS.data() || {};
    const fech = (0, jurimetria_1.resolveJurimetriaSettings)(org).fechamento;
    const capacidades = (0, computadores_1.capacidadesDosComputadores)({ flags, org, jurimetriaAtiva: (0, modulos_1.modulosAtivos)(org, flags).juri, fechamento: { ativo: fech.ativo, modos: { pc: fech.modos.pc } } });
    if (p.action === 'estado') {
        const trava = await (0, automacoes_1.motivoAgirParado)(db, orgId);
        const em = (_b = (_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.automacao) === null || _b === void 0 ? void 0 : _b.emergencia;
        return {
            pode: { configurar: computadores_1.PERMISSOES_CONFIGURAR.some((k) => (0, permissions_1.hasOrgPermission)(vinculo, k)) },
            pc_ligado: trava.pc, parado: trava.motivo, endereco: (0, automacoes_1.enderecoPC)(),
            emergencia: (em === null || em === void 0 ? void 0 : em.ativa) ? { motivo: em.motivo || '', por: em.por || '' } : null,
            capacidades,
        };
    }
    if (!computadores_1.ACOES_COMPUTADORES.has(String(p.action)))
        throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
    try {
        const r = await (0, automacoes_1.acoesComputadores)(db, { orgId, uid, nome, vinculo }, p);
        // A pessoa vê no Perfil para que o computador serve neste órgão.
        return p.action === 'pc_meus' ? Object.assign(Object.assign({}, r), { capacidades }) : r;
    }
    catch (e) {
        if (e instanceof U.InvalidoAutomacao)
            throw new https_1.HttpsError('failed-precondition', e.message);
        throw e;
    }
});
//# sourceMappingURL=computadores.js.map