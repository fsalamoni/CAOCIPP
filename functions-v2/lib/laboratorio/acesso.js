"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unidadesDa = unidadesDa;
exports.unidadesPorPessoa = unidadesPorPessoa;
exports.motivoAcessoDe = motivoAcessoDe;
exports.podeUsarAssistente = podeUsarAssistente;
exports.quemUsa = quemUsa;
exports.meuGasto = meuGasto;
exports.orgDoc = orgDoc;
const labAcesso_1 = require("../shared/labAcesso");
const labProvedores_1 = require("../shared/labProvedores");
const motor_1 = require("./motor");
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
/**
 * O gasto desta pessoa com IA no mês e hoje, e os limites que valem para ela (o próprio, se houver; senão o
 * padrão do órgão; 0 = sem limite). O Assistente mostra à pessoa para ela não ser pega de surpresa.
 */
async function meuGasto(db, orgId, uid) {
    var _a, _b, _c, _d, _e;
    const agora = new Date();
    const [cfg, uso] = await Promise.all([(0, motor_1.lerConfig)(db, orgId), db.collection('labUsoMensal').doc(`${orgId}_${(0, labProvedores_1.mesDe)(agora)}`).get()]);
    const p = (((_a = uso.data()) === null || _a === void 0 ? void 0 : _a.pessoas) || {})[uid] || {};
    const proprio = ((_b = cfg.limites_pessoa) === null || _b === void 0 ? void 0 : _b[uid]) || null;
    return {
        mes_brl: +(Number(p.mes_brl) || 0).toFixed(2),
        hoje_brl: +(Number((_c = p.dias) === null || _c === void 0 ? void 0 : _c[(0, labProvedores_1.diaDe)(agora)]) || 0).toFixed(2),
        limite_mes_brl: proprio ? proprio.mes_brl : Number((_d = cfg.orcamento) === null || _d === void 0 ? void 0 : _d.pessoa_mes_brl) || 0,
        limite_dia_brl: proprio ? proprio.dia_brl : Number((_e = cfg.orcamento) === null || _e === void 0 ? void 0 : _e.pessoa_dia_brl) || 0,
    };
}
/** Documento do órgão (para quem só tem o id). */
async function orgDoc(db, orgId) {
    return (await db.collection('organizations').doc(orgId).get()).data() || {};
}
//# sourceMappingURL=acesso.js.map