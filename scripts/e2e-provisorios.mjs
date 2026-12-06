// E2E dos membros provisórios, nos emuladores (auth, firestore, functions):
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-provisorios.mjs"
// Confere: só a administração cria; nomes já membros não se repetem; o provisório é lotado nas unidades pedidas e vale
// como responsável na importação; não conta na cota; o e-mail anotado faz a conta que entra com o código assumir
// lotações e processos (e o provisório some); ligar a um membro com conta faz o mesmo na hora.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { ligarFluxoRecursal } = await import('../src/lib/fluxoRecursalLigar.js');

const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();

const pessoa = async (email, nome, membro = true) => {
    const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' }, email);
    const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const { user } = await createUserWithEmailAndPassword(auth, email, 'segredo123');
    await db.doc(`users/${user.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
    const fn = (nomeFn) => (dados) => httpsCallable(fns, nomeFn, { timeout: 300000 })(dados).then((r) => r.data);
    const chamar = (nomeFn) => (action, extra) => fn(nomeFn)({ organizationId: 'org1', action, ...extra });
    if (membro) await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: membro, active: true, user_name: nome, user_email: email, joined_at: new Date().toISOString() });
    return { uid: user.uid, nome, renovar: () => user.getIdToken(true), proc: chamar('secretariaProcesso'), cfg: chamar('secretariaConfig'), prov: chamar('membrosProvisorios'), entrar: fn('joinOrganization'), remover: (u) => fn('removeMember')({ organizationId: 'org1', userIdToRemove: u }) };
};
await db.doc('organizations/org1').set({ name: 'PROCREC', invite_code: 'PROC01' });
const adm = await pessoa('admin@teste.dev', 'Flávia Coordenadora', 'creator');
const gus = await pessoa('gustavo@teste.dev', 'Gustavo Promotor', 'member');

const { tipo_id: tipoId } = await ligarFluxoRecursal(adm.cfg, { peLigado: false, atual: null });
const unidades = (await db.collection('secUnidades').where('organization_id', '==', 'org1').get()).docs;
const todas = unidades.map((u) => u.id);
const [u1, u2] = todas;

// 1) Criar: só a administração; quem já é membro (mesmo nome, sem acento) não se repete; lotado nas unidades pedidas.
await assert.rejects(gus.prov('criar', { nomes: ['Ana'] }), /administração/);
const r = await adm.prov('criar', { nomes: ['Ana Lúcia Souza', 'gustavo promotor', 'Bruno Lima', 'Ana Lucia Souza'], unidade_ids: todas });
const ana = r.membros.find((m) => m.nome === 'Ana Lúcia Souza');
const bruno = r.membros.find((m) => m.nome === 'Bruno Lima');
assert.deepEqual(r.membros.map((m) => m.criado), [true, false, true, false], 'gustavo já é membro; "Ana Lucia" repete Ana Lúcia');
assert.equal(r.membros[1].uid, gus.uid);
assert.match(ana.uid, /^prov[a-f0-9]{20}$/);
for (const id of [u1, u2]) assert.ok((await db.doc(`secUnidades/${id}`).get()).data().membros_uids.includes(ana.uid));
const estado = await adm.cfg('estado');
assert.equal(estado.membros.find((m) => m.uid === ana.uid)?.provisorio, true, 'aparece nas telas do PE, marcado');
await assert.rejects(adm.prov('criar', { nomes: ['X'], unidade_ids: ['nao-existe'] }), /Unidade/);

// 2) Vale como responsável na importação (está lotado na unidade do caso).
await adm.proc('importarLote', { tipo_id: tipoId, unidade_id: u1, casos: [
    { chave: '5001111-11.2026.8.21.0001', campos: {}, responsavel_uid: ana.uid },
    { chave: '5002222-22.2026.8.21.0002', campos: {}, responsavel_uid: bruno.uid },
] });
const proc = async (k) => (await db.collection('secProcessos').where('importacao_chave', '==', k).get()).docs[0];
assert.equal((await proc('50011111120268210001')).data().responsavel_uid, ana.uid);

// 3) E-mail anotado; a pessoa entra com o código (provisório não conta na cota) e assume lotações e processos.
await db.doc('platformConfig/quotas').set({ values: { max_members_per_org: 3 } }); // 2 com conta + 2 provisórios: só cabe se provisório não contar
await assert.rejects(adm.prov('email', { uid: ana.uid, email: 'nao-e-email' }), /E-mail/);
assert.deepEqual(await adm.prov('email', { uid: ana.uid, email: 'Ana@Teste.dev' }), { efetivado: false });
assert.equal((await db.doc(`userOrganizations/${ana.uid}_org1`).get()).data().email_pendente, 'ana@teste.dev');
// Só com e-mail confirmado: conta criada com o e-mail de outra pessoa, sem confirmar, entra mas não herda o lugar.
const impostora = await pessoa('ana@teste.dev', 'Ana Lúcia Souza', false);
await impostora.entrar({ inviteCode: 'PROC01' });
assert.equal((await db.doc(`userOrganizations/${ana.uid}_org1`).get()).exists, true, 'sem e-mail confirmado o provisório fica');
assert.equal((await proc('50011111120268210001')).data().responsavel_uid, ana.uid);
await db.doc(`userOrganizations/${impostora.uid}_org1`).delete();
await admin.auth().updateUser(impostora.uid, { emailVerified: true });
await impostora.renovar();
const anaReal = impostora;
await anaReal.entrar({ inviteCode: 'PROC01' });
assert.equal((await db.doc(`userOrganizations/${ana.uid}_org1`).get()).exists, false, 'o provisório some');
assert.equal((await proc('50011111120268210001')).data().responsavel_uid, anaReal.uid);
for (const id of [u1, u2]) {
    const u = (await db.doc(`secUnidades/${id}`).get()).data();
    assert.ok(u.membros_uids.includes(anaReal.uid) && !u.membros_uids.includes(ana.uid));
    assert.deepEqual(u.lotacoes.map((l) => l.uid), u.membros_uids);
}

// 4) Ligar a um membro com conta, na hora (e só a membro com conta).
await assert.rejects(adm.prov('efetivar', { uid: bruno.uid, membro_uid: ana.uid }), /conta/);
const lig = await adm.prov('efetivar', { uid: bruno.uid, membro_uid: gus.uid });
assert.deepEqual([lig.efetivado, lig.processos, lig.unidades], [true, 1, todas.length]);
assert.equal((await proc('50022222220268210002')).data().responsavel_uid, gus.uid);
const u1d = (await db.doc(`secUnidades/${u1}`).get()).data();
assert.equal(u1d.membros_uids.filter((x) => x === gus.uid).length, 1, 'quem já estava lotado não se repete');
await assert.rejects(adm.prov('efetivar', { uid: bruno.uid, membro_uid: gus.uid }), /não encontrado/);

// 5) Remover um provisório: vira ex-membro e não mexe na contagem de membros.
const { membros: [carla] } = await adm.prov('criar', { nomes: ['Carla Dias'] });
const contagem = async () => (await db.doc('organizations/org1').get()).data().stats?.members_count ?? 0;
const antes = await contagem();
await adm.remover(carla.uid);
assert.equal((await db.doc(`userOrganizations/${carla.uid}_org1`).get()).data().active, false);
assert.equal(await contagem(), antes);
const audit = (await db.collection('auditLogs').where('action', 'in', ['CRIAR_PROVISORIOS', 'EFETIVAR_PROVISORIO']).get()).size;
assert.ok(audit >= 4, 'auditoria');
console.log('e2e-provisorios: ok');
process.exit(0);
