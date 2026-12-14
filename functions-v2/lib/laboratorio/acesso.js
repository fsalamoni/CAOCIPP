"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unidadesDa = unidadesDa;
exports.unidadesPorPessoa = unidadesPorPessoa;
exports.motivoAcessoDe = motivoAcessoDe;
exports.podeUsarAssistente = podeUsarAssistente;
exports.quemUsa = quemUsa;
exports.orgDoc = orgDoc;
const labAcesso_1 = require("../shared/labAcesso");
/** Unidades em que a pessoa está lotada (ativas). */
async function unidadesDa(db, orgId, uid) {
    const s = await db.collection('secUnidades').where('organization_id', '==', orgId).where('membros_uids', 'array-contains', uid).get();
    return s.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => d.id);
}
/** uid → unidades em que está lotado (uma leitura para o órgão inteiro). */
async function unidadesPorPessoa(db, orgId) {
    const s = await db.collection('secUnidades').where('organization_id', '==', orgId).get();
    const m = new Map();
    for (const d of s.docs) {
        if (d.data().ativa === false || d.data().excluida)
            continue;
        for (const uid of (d.data().membros_uids || []))
            m.set(uid, [...(m.get(uid) || []), d.id]);
    }
    return m;
}
/** Por que esta pessoa usa o assistente (null = não usa). Lê as lotações só quando a regra pede. */
async function motivoAcessoDe(db, orgId, org, vinculo) {
    const acesso = (0, labAcesso_1.acessoDe)(org);
    const uid = String((vinculo === null || vinculo === void 0 ? void 0 : vinculo.user_id) || '');
    const unidades = vinculo && uid && (0, labAcesso_1.precisaUnidades)(acesso) && vinculo.role !== 'creator' ? await unidadesDa(db, orgId, uid) : [];
    return (0, labAcesso_1.motivoAcesso)(acesso, vinculo, unidades);
}
async function podeUsarAssistente(db, orgId, org, vinculo) {
    return (0, labAcesso_1.liberado)(await motivoAcessoDe(db, orgId, org, vinculo));
}
/** Filtra uma lista de vínculos do órgão: só quem usa o assistente (uma leitura de lotações, se a regra pedir). */
async function quemUsa(db, orgId, org, vinculos) {
    const acesso = (0, labAcesso_1.acessoDe)(org);
    const lot = (0, labAcesso_1.precisaUnidades)(acesso) ? await unidadesPorPessoa(db, orgId) : new Map();
    return vinculos.filter((v) => (0, labAcesso_1.liberado)((0, labAcesso_1.motivoAcesso)(acesso, v, lot.get(String(v.user_id || '')) || [])));
}
/** Documento do órgão (para quem só tem o id). */
async function orgDoc(db, orgId) {
    return (await db.collection('organizations').doc(orgId).get()).data() || {};
}
//# sourceMappingURL=acesso.js.map