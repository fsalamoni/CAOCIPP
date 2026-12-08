import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';

// Direitos do titular no próprio Perfil (LGPD art. 18, II e VI; docs/POLITICAS.md):
//   exportar: devolve o que a PLATAFORMA guarda sobre a conta (cadastro, preferências,
//             vínculos, avisos, registro de ações). Os registros de trabalho são do órgão
//             controlador e não entram: o pedido é ao órgão.
//   encerrar: sai de todos os órgãos e apaga perfil, preferências e avisos. NÃO apaga a
//             identidade no Firebase Auth: o projeto é compartilhado com outros apps e a
//             mesma conta Google pode estar em uso neles. O nome que consta nos registros
//             e no histórico dos órgãos fica (guarda do controlador, art. 16, I).

type Pedido = { acao: 'exportar' | 'encerrar'; confirmacao?: string };

const LIMITE = 500;
const iso = (v: any) => (v?.toDate ? v.toDate().toISOString() : v ?? null);
/** Troca Timestamp por texto ISO, em qualquer profundidade, para o arquivo ficar legível. */
function limpo(v: any): any {
    if (v?.toDate) return v.toDate().toISOString();
    if (Array.isArray(v)) return v.map(limpo);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpo(x)]));
    return v;
}

async function apagarConsulta(q: admin.firestore.Query): Promise<number> {
    let total = 0;
    for (;;) {
        const snap = await q.limit(400).get();
        if (snap.empty) return total;
        const lote = q.firestore.batch();
        snap.docs.forEach((d) => lote.delete(d.ref));
        await lote.commit();
        total += snap.size;
    }
}

export const minhaConta = onCall<Pedido>({ region: 'southamerica-east1', timeoutSeconds: 120 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const uid = request.auth.uid;
    const { acao, confirmacao } = request.data || ({} as Pedido);
    const db = admin.firestore();
    const vinculosSnap = await db.collection('userOrganizations').where('user_id', '==', uid).get();

    if (acao === 'exportar') {
        const [conta, perfil, prefs, avisos, acoes, partes] = await Promise.all([
            admin.auth().getUser(uid),
            db.collection('users').doc(uid).get(),
            db.collection('userPreferences').doc(uid).get(),
            db.collection('notifications').where('user_id', '==', uid).limit(LIMITE).get(),
            db.collection('auditLogs').where('user_id', '==', uid).limit(LIMITE).get(),
            db.collection('secProcessos').where('partes_uids', 'array-contains', uid).limit(LIMITE).get(),
        ]);
        const orgIds = [...new Set(vinculosSnap.docs.map((d) => String(d.data().organization_id)))];
        const orgs = orgIds.length ? await db.getAll(...orgIds.map((id) => db.collection('organizations').doc(id))) : [];
        const nomeOrg = Object.fromEntries(orgs.map((o) => [o.id, o.data()?.name || '']));
        return {
            gerado_em: new Date().toISOString(),
            aviso: 'Este arquivo traz o que a plataforma SIGO guarda sobre a sua conta. Os registros de trabalho '
                + '(consultas, expedientes, parcerias, processos e documentos) pertencem a cada órgão, que é o controlador: '
                + 'peça a cópia deles à administração do órgão. Cada lista traz no máximo ' + LIMITE + ' itens.',
            conta: {
                uid,
                email: conta.email || null,
                nome: conta.displayName || null,
                email_confirmado: conta.emailVerified,
                formas_de_entrada: conta.providerData.map((p) => p.providerId),
                criada_em: conta.metadata.creationTime || null,
                ultimo_acesso: conta.metadata.lastSignInTime || null,
            },
            perfil: limpo(perfil.data() || null),
            preferencias: limpo(prefs.data() || null),
            vinculos_com_orgaos: vinculosSnap.docs.map((d) => ({ orgao: nomeOrg[d.data().organization_id] || '', ...limpo(d.data()) })),
            avisos_recebidos: avisos.docs.map((d) => limpo(d.data())),
            acoes_registradas: acoes.docs.map((d) => ({ orgao: nomeOrg[d.data().organization_id] || '', acao: d.data().action, quando: iso(d.data().timestamp) })),
            processos_em_que_e_parte: partes.docs.map((d) => ({ numero: d.data().numero || '', assunto: d.data().assunto || '', organization_id: d.data().organization_id })),
        };
    }

    if (acao === 'encerrar') {
        if (confirmacao !== 'ENCERRAR') throw new HttpsError('failed-precondition', 'Digite ENCERRAR para confirmar.');
        const ativos = vinculosSnap.docs.filter((d) => d.data().active !== false);
        const criadora = ativos.filter((d) => d.data().role === 'creator');
        if (criadora.length) {
            throw new HttpsError('failed-precondition', 'Você é a criadora de um órgão. Antes de encerrar a conta, exclua o órgão ou peça à administração da plataforma para passar a criação a outra pessoa.');
        }
        if ((await db.collection('platformAdmins').doc(uid).get()).exists) {
            throw new HttpsError('failed-precondition', 'Contas da administração da plataforma não são encerradas por aqui.');
        }
        for (const d of ativos) {
            const v = d.data();
            const lote = db.batch();
            lote.update(d.ref, { active: false, left_at: FieldValue.serverTimestamp(), saiu_por: 'conta_encerrada' });
            if (v.provisorio !== true) lote.update(db.collection('organizations').doc(v.organization_id), { 'stats.members_count': FieldValue.increment(-1) });
            lote.set(db.collection('auditLogs').doc(), {
                organization_id: v.organization_id, user_id: uid, user_name: v.user_name || '',
                action: 'ACCOUNT_CLOSED', details: {}, timestamp: FieldValue.serverTimestamp(),
            });
            await lote.commit();
        }
        const avisos = await apagarConsulta(db.collection('notifications').where('user_id', '==', uid));
        await apagarConsulta(db.collection('presence').where('user_id', '==', uid));
        await Promise.all([
            db.collection('users').doc(uid).delete(),
            db.collection('userPreferences').doc(uid).delete(),
            db.collection('otpCodes').doc(uid).delete(),
        ]);
        // Sem revogar sessões do Auth: valeria para os outros apps do projeto (test/seguranca.test.js).
        // A tela sai da conta em seguida; sem vínculo ativo, a sessão não lê nada dos órgãos.
        return { ok: true, orgaos: ativos.length, avisos };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
