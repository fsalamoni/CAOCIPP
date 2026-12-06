"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.membrosProvisorios = exports.ehProvisorio = void 0;
exports.efetivarProvisorio = efetivarProvisorio;
exports.efetivarPorEmail = efetivarPorEmail;
const admin = require("../shared/admin");
const crypto_1 = require("crypto");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const normalization_1 = require("../shared/normalization");
const vinculo_1 = require("../shared/vinculo");
const secretaria_1 = require("../shared/secretaria");
/**
 * Membros provisórios: pessoas que constam do órgão só pelo nome (vindas de uma
 * planilha importada, por exemplo), sem conta. Ficam em userOrganizations como
 * qualquer membro (`provisorio: true`, id `prov…`), então valem para lotação e
 * responsável no Processo Eletrônico. Não entram (não há conta). Viram
 * definitivos quando a pessoa entra no órgão com o e-mail anotado (joinOrganization)
 * ou quando a gestão liga o provisório a um membro que já existe: as lotações e
 * os processos de que é responsável passam para a conta real e o provisório some.
 */
const MAX_NOMES = 200;
const MAX_UNIDADES = 20;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GRAVACOES = 450;
const ehProvisorio = (uid) => /^prov[a-f0-9]{20}$/.test(uid);
exports.ehProvisorio = ehProvisorio;
const chaveNome = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Passa lotações e responsáveis do provisório para a conta real e apaga o provisório. */
async function efetivarProvisorio(db, orgId, provUid, realUid, por) {
    var _a, _b, _c, _d, _e, _f;
    const provRef = db.collection('userOrganizations').doc(`${provUid}_${orgId}`);
    const realRef = db.collection('userOrganizations').doc(`${realUid}_${orgId}`);
    const [prov, real] = await Promise.all([provRef.get(), realRef.get()]);
    if (!prov.exists || ((_a = prov.data()) === null || _a === void 0 ? void 0 : _a.provisorio) !== true)
        throw new https_1.HttpsError('not-found', 'Membro provisório não encontrado');
    if (!real.exists || ((_b = real.data()) === null || _b === void 0 ? void 0 : _b.active) === false || ((_c = real.data()) === null || _c === void 0 ? void 0 : _c.provisorio) === true)
        throw new https_1.HttpsError('failed-precondition', 'A pessoa precisa ser membro ativo do órgão, com conta');
    const [unidades, processos] = await Promise.all([
        db.collection('secUnidades').where('organization_id', '==', orgId).where('membros_uids', 'array-contains', provUid).get(),
        db.collection('secProcessos').where('organization_id', '==', orgId).where('responsavel_uid', '==', provUid).get(),
    ]);
    const escritas = [];
    for (const u of unidades.docs) {
        const lotacoes = (0, secretaria_1.sanitizeLotacoes)((0, secretaria_1.lotacoesDe)(u.data()).map((l) => (l.uid === provUid ? Object.assign(Object.assign({}, l), { uid: realUid }) : l)));
        escritas.push((b) => b.update(u.ref, { lotacoes, membros_uids: lotacoes.map((l) => l.uid), updated_at: firestore_1.FieldValue.serverTimestamp() }));
    }
    for (const p of processos.docs)
        escritas.push((b) => b.update(p.ref, { responsavel_uid: realUid }));
    const funcao = String(((_d = prov.data()) === null || _d === void 0 ? void 0 : _d.function) || '');
    const funcaoReal = String(((_e = real.data()) === null || _e === void 0 ? void 0 : _e.function) || '');
    if (funcao && (!funcaoReal || funcaoReal === 'Membro'))
        escritas.push((b) => b.update(realRef, { function: funcao }));
    escritas.push((b) => b.delete(provRef));
    for (let i = 0; i < escritas.length; i += GRAVACOES) {
        const b = db.batch();
        escritas.slice(i, i + GRAVACOES).forEach((f) => f(b));
        await b.commit();
    }
    await db.collection('auditLogs').add({
        organization_id: orgId, user_id: por, action: 'EFETIVAR_PROVISORIO',
        details: { provisorio: provUid, nome: ((_f = prov.data()) === null || _f === void 0 ? void 0 : _f.user_name) || '', membro: realUid, unidades: unidades.size, processos: processos.size },
        timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    return { unidades: unidades.size, processos: processos.size };
}
/** Quem entrou com o e-mail anotado num provisório assume o lugar dele (falha não impede a entrada). */
async function efetivarPorEmail(db, orgId, realUid, email) {
    const e = String(email || '').trim().toLowerCase();
    if (!e)
        return 0;
    const snap = await db.collection('userOrganizations').where('organization_id', '==', orgId).where('email_pendente', '==', e).get();
    let n = 0;
    for (const d of snap.docs) {
        if (d.data().provisorio !== true)
            continue;
        try {
            await efetivarProvisorio(db, orgId, String(d.data().user_id), realUid, realUid);
            n++;
        }
        catch (err) {
            console.error('[provisorios] efetivar ao entrar', err);
        }
    }
    return n;
}
exports.membrosProvisorios = (0, https_1.onCall)({ region: 'southamerica-east1' }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta');
    const { organizationId: orgId, action } = request.data || {};
    if (!orgId || typeof orgId !== 'string')
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const meu = await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get();
    if (!meu.exists || (0, vinculo_1.vinculoBloqueado)(meu.data()) || !['creator', 'admin'].includes((_a = meu.data()) === null || _a === void 0 ? void 0 : _a.role)) {
        throw new https_1.HttpsError('permission-denied', 'Só a administração do órgão gere membros provisórios');
    }
    const membros = db.collection('userOrganizations').where('organization_id', '==', orgId);
    if (action === 'criar') {
        const nomes = [...new Set((Array.isArray(request.data.nomes) ? request.data.nomes : []).map((n) => (0, normalization_1.formatPersonName)(String(n || '').slice(0, 120))).filter(Boolean))];
        if (!nomes.length || nomes.length > MAX_NOMES)
            throw new https_1.HttpsError('invalid-argument', `Informe de 1 a ${MAX_NOMES} nomes`);
        const unidadeIds = [...new Set((Array.isArray(request.data.unidade_ids) ? request.data.unidade_ids : []).map(String))].slice(0, MAX_UNIDADES);
        const unidades = unidadeIds.length ? await db.getAll(...unidadeIds.map((id) => db.collection('secUnidades').doc(id))) : [];
        if (unidades.some((u) => { var _a, _b; return !u.exists || ((_a = u.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId || ((_b = u.data()) === null || _b === void 0 ? void 0 : _b.excluida); }))
            throw new https_1.HttpsError('invalid-argument', 'Unidade inválida');
        // Quem já é membro ativo com o mesmo nome não é criado de novo.
        const ativos = new Map();
        (await membros.get()).docs.forEach((d) => { if (d.data().active !== false)
            ativos.set(chaveNome(String(d.data().user_name || '')), String(d.data().user_id || d.id.split('_')[0])); });
        const agora = firestore_1.FieldValue.serverTimestamp();
        const batch = db.batch();
        const resultado = nomes.map((nome) => {
            const ja = ativos.get(chaveNome(nome));
            if (ja)
                return { nome, uid: ja, criado: false };
            const novo = `prov${(0, crypto_1.randomBytes)(10).toString('hex')}`;
            ativos.set(chaveNome(nome), novo);
            batch.set(db.collection('userOrganizations').doc(`${novo}_${orgId}`), {
                id: `${novo}_${orgId}`, user_id: novo, organization_id: orgId, role: 'member', active: true, provisorio: true,
                user_name: nome, user_email: '', function: '', joined_at: agora, criado_por: uid,
            });
            return { nome, uid: novo, criado: true };
        });
        const criados = resultado.filter((r) => r.criado).map((r) => r.uid);
        for (const u of unidades) {
            const lotacoes = (0, secretaria_1.sanitizeLotacoes)([...(0, secretaria_1.lotacoesDe)(u.data() || {}), ...criados.map((x) => ({ uid: x, atribuicao: '', gestor: false }))]);
            batch.update(u.ref, { lotacoes, membros_uids: lotacoes.map((l) => l.uid), updated_at: agora, updated_by: uid });
        }
        await batch.commit();
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, action: 'CRIAR_PROVISORIOS', details: { criados: criados.length, unidades: unidadeIds }, timestamp: firestore_1.FieldValue.serverTimestamp() });
        return { membros: resultado };
    }
    const provUid = String(request.data.uid || '');
    if (!(0, exports.ehProvisorio)(provUid))
        throw new https_1.HttpsError('invalid-argument', 'Membro provisório inválido');
    const provRef = db.collection('userOrganizations').doc(`${provUid}_${orgId}`);
    const prov = await provRef.get();
    if (!prov.exists || ((_b = prov.data()) === null || _b === void 0 ? void 0 : _b.provisorio) !== true)
        throw new https_1.HttpsError('not-found', 'Membro provisório não encontrado');
    if (action === 'email') {
        const email = String(request.data.email || '').trim().toLowerCase();
        if (email && (!EMAIL.test(email) || email.length > 200))
            throw new https_1.HttpsError('invalid-argument', 'E-mail inválido');
        // Já é membro com conta? Liga agora. Senão, fica anotado até a pessoa entrar com o código de convite.
        const real = email ? (await membros.where('user_email', '==', email).get()).docs.find((d) => d.data().active !== false && d.data().provisorio !== true) : undefined;
        if (real)
            return Object.assign({ efetivado: true }, (await efetivarProvisorio(db, orgId, provUid, String(real.data().user_id), uid)));
        await provRef.update({ email_pendente: email || firestore_1.FieldValue.delete(), updated_at: firestore_1.FieldValue.serverTimestamp() });
        return { efetivado: false };
    }
    if (action === 'efetivar') {
        const alvo = String(request.data.membro_uid || '');
        if (!alvo || (0, exports.ehProvisorio)(alvo))
            throw new https_1.HttpsError('invalid-argument', 'Escolha um membro com conta');
        return Object.assign({ efetivado: true }, (await efetivarProvisorio(db, orgId, provUid, alvo, uid)));
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação inválida');
});
//# sourceMappingURL=provisorios.js.map