// Direitos do titular no Perfil (functions-v2/src/user/minhaConta.ts), nos emuladores:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-minha-conta.mjs"
// Baixar meus dados traz só o que é da conta; a criadora de órgão não encerra; o membro encerra:
// sai dos órgãos, perfil, preferências e avisos apagados, identidade do Auth mantida.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();
const ts = admin.firestore.FieldValue.serverTimestamp();

async function conta(email, nome) {
    const uid = (await admin.auth().createUser({ email, password: 'segredo123', emailVerified: true, displayName: nome })).uid;
    await db.doc(`users/${uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: agora });
    return uid;
}
const dona = await conta('dona-mc@teste.dev', 'Dona do Órgão');
const membro = await conta('membro-mc@teste.dev', 'Membro Que Sai');
const outra = await conta('outra-mc@teste.dev', 'Outra Pessoa');
await db.doc('organizations/orgmc').set({ name: 'Órgão da Conta', created_by: dona, stats: { members_count: 3 } });
const vinc = (uid, role, nome) => db.doc(`userOrganizations/${uid}_orgmc`).set({ id: `${uid}_orgmc`, user_id: uid, organization_id: 'orgmc', role, active: true, user_name: nome, joined_at: agora });
await vinc(dona, 'creator', 'Dona do Órgão');
await vinc(membro, 'member', 'Membro Que Sai');
await vinc(outra, 'member', 'Outra Pessoa');
await db.doc(`userPreferences/${membro}`).set({ tema: 'escuro' });
await db.collection('notifications').add({ user_id: membro, title: 'Aviso do membro', read: false, created_at: ts });
await db.collection('notifications').add({ user_id: outra, title: 'Aviso de outra pessoa', read: false, created_at: ts });
await db.collection('auditLogs').add({ organization_id: 'orgmc', user_id: membro, action: 'EXPORT_TABLE', timestamp: ts });
await db.doc('processes/mc1').set({ organization_id: 'orgmc', process_number: '1/2026', subject: 'Fica no órgão', responsible_user_id: membro, responsible_user_name: 'Membro Que Sai', entry_date: agora.slice(0, 10), activity_log: [], created_at: ts, updated_at: ts });

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
async function entrar(email) {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (e) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, e, 'segredo123');
    }, email);
    await page.goto(`${SITE}/Profile`);
    await page.getByText('Meus dados e privacidade').waitFor({ timeout: 30000 });
    return page;
}
async function pedirEncerramento(page) {
    await page.getByRole('button', { name: 'Encerrar conta' }).click();
    const d = page.getByRole('dialog');
    const confirmar = d.getByRole('button', { name: 'Encerrar a conta' });
    assert.ok(await confirmar.isDisabled(), 'sem digitar, não confirma');
    await d.getByLabel('Digite ENCERRAR para confirmar').fill('ENCERRAR');
    await confirmar.click();
}

try {
    // 1) A criadora do órgão não encerra a conta.
    const pDona = await entrar('dona-mc@teste.dev');
    await pedirEncerramento(pDona);
    await pDona.getByText('criadora de um órgão').waitFor({ timeout: 15000 });
    assert.equal((await db.doc(`userOrganizations/${dona}_orgmc`).get()).data().active, true);
    console.log('ok: a criadora de órgão não encerra a conta');

    // 2) Baixar meus dados: só o que é da conta.
    const page = await entrar('membro-mc@teste.dev');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar', exact: true }).click()]);
    const dados = JSON.parse(readFileSync(await download.path(), 'utf8'));
    assert.equal(dados.conta.email, 'membro-mc@teste.dev');
    assert.equal(dados.perfil.full_name, 'Membro Que Sai');
    assert.equal(dados.preferencias.tema, 'escuro');
    assert.deepEqual(dados.vinculos_com_orgaos.map((v) => v.orgao), ['Órgão da Conta']);
    assert.deepEqual(dados.avisos_recebidos.map((a) => a.title), ['Aviso do membro']);
    assert.deepEqual(dados.acoes_registradas.map((a) => a.acao), ['EXPORT_TABLE']);
    assert.ok(!JSON.stringify(dados).includes('Fica no órgão'), 'registro do órgão não entra');
    assert.ok(!JSON.stringify(dados).includes('outra pessoa'), 'dado de outra conta não entra');
    console.log('ok: o arquivo traz cadastro, preferências, vínculos, avisos e ações, e nada do órgão ou de outra conta');

    // 3) O membro encerra a conta.
    await pedirEncerramento(page);
    await page.waitForURL(/Landing|\/$/, { timeout: 20000 });
    const v = (await db.doc(`userOrganizations/${membro}_orgmc`).get()).data();
    assert.equal(v.active, false);
    assert.equal(v.saiu_por, 'conta_encerrada');
    assert.equal((await db.doc(`users/${membro}`).get()).exists, false);
    assert.equal((await db.doc(`userPreferences/${membro}`).get()).exists, false);
    assert.equal((await db.collection('notifications').where('user_id', '==', membro).get()).size, 0);
    assert.equal((await db.collection('notifications').where('user_id', '==', outra).get()).size, 1, 'aviso de outra conta fica');
    assert.equal((await db.doc('organizations/orgmc').get()).data().stats.members_count, 2);
    assert.equal((await db.doc('processes/mc1').get()).data().responsible_user_name, 'Membro Que Sai', 'o registro do órgão fica');
    assert.equal((await db.collection('auditLogs').where('action', '==', 'ACCOUNT_CLOSED').get()).size, 1);
    assert.ok((await admin.auth().getUser(membro)).uid, 'a identidade do Auth não é apagada (projeto compartilhado)');
    console.log('ok: conta encerrada, vínculo inativo, perfil, preferências e avisos apagados; registros do órgão e Auth mantidos');
    console.log('\ntudo certo');
} finally {
    await browser.close();
}
