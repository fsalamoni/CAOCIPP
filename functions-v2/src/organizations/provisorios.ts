import * as admin from '../shared/admin';
import { randomBytes } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { formatPersonName } from '../shared/normalization';
import { vinculoBloqueado } from '../shared/vinculo';
import { lotacoesDe, sanitizeLotacoes } from '../shared/secretaria';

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

export const ehProvisorio = (uid: string) => /^prov[a-f0-9]{20}$/.test(uid);
const chaveNome = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

interface Pedido {
    organizationId: string;
    action: 'criar' | 'email' | 'efetivar';
    nomes?: unknown;
    unidade_ids?: unknown;
    uid?: unknown;
    email?: unknown;
    membro_uid?: unknown;
}

/** Passa lotações e responsáveis do provisório para a conta real e apaga o provisório. */
export async function efetivarProvisorio(db: admin.firestore.Firestore, orgId: string, provUid: string, realUid: string, por: string) {
    const provRef = db.collection('userOrganizations').doc(`${provUid}_${orgId}`);
    const realRef = db.collection('userOrganizations').doc(`${realUid}_${orgId}`);
    const [prov, real] = await Promise.all([provRef.get(), realRef.get()]);
    if (!prov.exists || prov.data()?.provisorio !== true) throw new HttpsError('not-found', 'Membro provisório não encontrado');
    if (!real.exists || real.data()?.active === false || real.data()?.provisorio === true) throw new HttpsError('failed-precondition', 'A pessoa precisa ser membro ativo do órgão, com conta');

    const [unidades, processos] = await Promise.all([
        db.collection('secUnidades').where('organization_id', '==', orgId).where('membros_uids', 'array-contains', provUid).get(),
        db.collection('secProcessos').where('organization_id', '==', orgId).where('responsavel_uid', '==', provUid).get(),
    ]);
    const escritas: Array<(b: admin.firestore.WriteBatch) => void> = [];
    for (const u of unidades.docs) {
        const lotacoes = sanitizeLotacoes(lotacoesDe(u.data()).map((l) => (l.uid === provUid ? { ...l, uid: realUid } : l)));
        escritas.push((b) => b.update(u.ref, { lotacoes, membros_uids: lotacoes.map((l) => l.uid), updated_at: FieldValue.serverTimestamp() }));
    }
    for (const p of processos.docs) escritas.push((b) => b.update(p.ref, { responsavel_uid: realUid }));
    const funcao = String(prov.data()?.function || '');
    const funcaoReal = String(real.data()?.function || '');
    if (funcao && (!funcaoReal || funcaoReal === 'Membro')) escritas.push((b) => b.update(realRef, { function: funcao }));
    escritas.push((b) => b.delete(provRef));
    for (let i = 0; i < escritas.length; i += GRAVACOES) {
        const b = db.batch();
        escritas.slice(i, i + GRAVACOES).forEach((f) => f(b));
        await b.commit();
    }
    await db.collection('auditLogs').add({
        organization_id: orgId, user_id: por, action: 'EFETIVAR_PROVISORIO',
        details: { provisorio: provUid, nome: prov.data()?.user_name || '', membro: realUid, unidades: unidades.size, processos: processos.size },
        timestamp: FieldValue.serverTimestamp(),
    });
    return { unidades: unidades.size, processos: processos.size };
}

/** Quem entrou com o e-mail anotado num provisório assume o lugar dele (falha não impede a entrada). */
export async function efetivarPorEmail(db: admin.firestore.Firestore, orgId: string, realUid: string, email: string) {
    const e = String(email || '').trim().toLowerCase();
    if (!e) return 0;
    const snap = await db.collection('userOrganizations').where('organization_id', '==', orgId).where('email_pendente', '==', e).get();
    let n = 0;
    for (const d of snap.docs) {
        if (d.data().provisorio !== true) continue;
        try { await efetivarProvisorio(db, orgId, String(d.data().user_id), realUid, realUid); n++; } catch (err) { console.error('[provisorios] efetivar ao entrar', err); }
    }
    return n;
}

export const membrosProvisorios = onCall<Pedido>({ region: 'southamerica-east1' }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta');
    const { organizationId: orgId, action } = request.data || ({} as Pedido);
    if (!orgId || typeof orgId !== 'string') throw new HttpsError('invalid-argument', 'Órgão não informado');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const meu = await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get();
    if (!meu.exists || vinculoBloqueado(meu.data()) || !['creator', 'admin'].includes(meu.data()?.role)) {
        throw new HttpsError('permission-denied', 'Só a administração do órgão gere membros provisórios');
    }
    const membros = db.collection('userOrganizations').where('organization_id', '==', orgId);

    if (action === 'criar') {
        const nomes = [...new Set((Array.isArray(request.data.nomes) ? request.data.nomes : []).map((n) => formatPersonName(String(n || '').slice(0, 120))).filter(Boolean))];
        if (!nomes.length || nomes.length > MAX_NOMES) throw new HttpsError('invalid-argument', `Informe de 1 a ${MAX_NOMES} nomes`);
        const unidadeIds = [...new Set((Array.isArray(request.data.unidade_ids) ? request.data.unidade_ids : []).map(String))].slice(0, MAX_UNIDADES);
        const unidades = unidadeIds.length ? await db.getAll(...unidadeIds.map((id) => db.collection('secUnidades').doc(id))) : [];
        if (unidades.some((u) => !u.exists || u.data()?.organization_id !== orgId || u.data()?.excluida)) throw new HttpsError('invalid-argument', 'Unidade inválida');

        // Quem já é membro ativo com o mesmo nome não é criado de novo.
        const ativos = new Map<string, string>();
        (await membros.get()).docs.forEach((d) => { if (d.data().active !== false) ativos.set(chaveNome(String(d.data().user_name || '')), String(d.data().user_id || d.id.split('_')[0])); });
        const agora = FieldValue.serverTimestamp();
        const batch = db.batch();
        const resultado = nomes.map((nome) => {
            const ja = ativos.get(chaveNome(nome));
            if (ja) return { nome, uid: ja, criado: false };
            const novo = `prov${randomBytes(10).toString('hex')}`;
            ativos.set(chaveNome(nome), novo);
            batch.set(db.collection('userOrganizations').doc(`${novo}_${orgId}`), {
                id: `${novo}_${orgId}`, user_id: novo, organization_id: orgId, role: 'member', active: true, provisorio: true,
                user_name: nome, user_email: '', function: '', joined_at: agora, criado_por: uid,
            });
            return { nome, uid: novo, criado: true };
        });
        const criados = resultado.filter((r) => r.criado).map((r) => r.uid);
        for (const u of unidades) {
            const lotacoes = sanitizeLotacoes([...lotacoesDe(u.data() || {}), ...criados.map((x) => ({ uid: x, atribuicao: '', gestor: false }))]);
            batch.update(u.ref, { lotacoes, membros_uids: lotacoes.map((l) => l.uid), updated_at: agora, updated_by: uid });
        }
        await batch.commit();
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, action: 'CRIAR_PROVISORIOS', details: { criados: criados.length, unidades: unidadeIds }, timestamp: FieldValue.serverTimestamp() });
        return { membros: resultado };
    }

    const provUid = String(request.data.uid || '');
    if (!ehProvisorio(provUid)) throw new HttpsError('invalid-argument', 'Membro provisório inválido');
    const provRef = db.collection('userOrganizations').doc(`${provUid}_${orgId}`);
    const prov = await provRef.get();
    if (!prov.exists || prov.data()?.provisorio !== true) throw new HttpsError('not-found', 'Membro provisório não encontrado');

    if (action === 'email') {
        const email = String(request.data.email || '').trim().toLowerCase();
        if (email && (!EMAIL.test(email) || email.length > 200)) throw new HttpsError('invalid-argument', 'E-mail inválido');
        // Já é membro com conta? Liga agora. Senão, fica anotado até a pessoa entrar com o código de convite.
        const real = email ? (await membros.where('user_email', '==', email).get()).docs.find((d) => d.data().active !== false && d.data().provisorio !== true) : undefined;
        if (real) return { efetivado: true, ...(await efetivarProvisorio(db, orgId, provUid, String(real.data().user_id), uid)) };
        await provRef.update({ email_pendente: email || FieldValue.delete(), updated_at: FieldValue.serverTimestamp() });
        return { efetivado: false };
    }
    if (action === 'efetivar') {
        const alvo = String(request.data.membro_uid || '');
        if (!alvo || ehProvisorio(alvo)) throw new HttpsError('invalid-argument', 'Escolha um membro com conta');
        return { efetivado: true, ...(await efetivarProvisorio(db, orgId, provUid, alvo, uid)) };
    }
    throw new HttpsError('invalid-argument', 'Ação inválida');
});
