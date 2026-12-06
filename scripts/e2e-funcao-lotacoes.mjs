// Função da pessoa pela gestão do órgão e pelas lotações (30/11/2026), nos emuladores com o site em :5173:
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-funcao-lotacoes.mjs"
// Confere: o Perfil não muda mais a função (nem no órgão, nem ao entrar em outro); a aprovação com a
// regra "decisória" vale para quem gere o gabinete; o Perfil não tem o campo; no Kanban de Consultas,
// a lista de assessores traz quem está lotado na Assessoria e não quem está sem lotação. Capturas em E2E_SHOTS.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = raiz('playwright');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome, dados) => httpsCallable(fns, nome)(dados).then((r) => r.data);

const nomes = { admin: 'Ana Admin', rita: 'Rita Assessora', beto: 'Beto Sem Lotação', pro: 'Paula Promotora' };
const contas = {};
for (const [k, nome] of Object.entries(nomes)) {
    const { user } = await createUserWithEmailAndPassword(auth, `${k}@fun.dev`, 'segredo123');
    contas[k] = user.uid;
    await db.doc(`users/${user.uid}`).set({ email: `${k}@fun.dev`, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    await db.doc(`userOrganizations/${user.uid}_orgf`).set({ id: `${user.uid}_orgf`, user_id: user.uid, organization_id: 'orgf', role: k === 'admin' ? 'creator' : 'member', function: 'Membro', active: true, user_name: nome, user_email: `${k}@fun.dev`, joined_at: new Date().toISOString() });
}
await db.doc('organizations/orgf').set({ name: 'Órgão Função', created_by: contas.admin, invite_code: 'FUNC01' });
await db.doc('organizations/orgg').set({ name: 'Outro Órgão', created_by: contas.admin, invite_code: 'OUTRO1' });
await db.collection('secUnidades').doc('uA').set({ organization_id: 'orgf', nome: 'Assessoria', tipo: 'assessoria', ativa: true, lotacoes: [{ uid: contas.rita, atribuicao: 'Analista' }], membros_uids: [contas.rita] });
await db.collection('secUnidades').doc('uG').set({ organization_id: 'orgf', nome: 'Gabinete', tipo: 'gabinete', ativa: true, lotacoes: [{ uid: contas.pro, gestor: true }], membros_uids: [contas.pro] });
const hoje = new Date().toISOString().slice(0, 10);
await db.doc('processes/pf1').set({ organization_id: 'orgf', process_number: '9/2026', subject: 'Consulta pendente', status: 'Pendente', entry_date: hoje, activity_log: [], created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp() });

// 1) O Perfil não muda mais a função: nem no perfil, nem no órgão, nem ao entrar em outro órgão.
await signInWithEmailAndPassword(auth, 'beto@fun.dev', 'segredo123');
await chamar('updateProfile', { platform_name: 'Beto', function: 'decisória' });
assert.equal((await db.doc(`users/${contas.beto}`).get()).data().function, undefined);
assert.equal((await db.doc(`userOrganizations/${contas.beto}_orgf`).get()).data().function, 'Membro');
await db.doc(`users/${contas.beto}`).update({ function: 'decisória' }); // valor antigo gravado pelo Perfil
await chamar('joinOrganization', { inviteCode: 'OUTRO1' });
assert.equal((await db.doc(`userOrganizations/${contas.beto}_orgg`).get()).data().function, 'Membro');
console.log('ok 1: o Perfil não dá função no órgão');

// 1b) Quem saiu do órgão e continua lotado não conta: nem para designar, nem para avisar.
const { lotacoesAtivas } = req('./lib/secretaria/avisosEquipe');
await db.doc(`userOrganizations/${contas.pro}_orgf`).update({ active: false });
const lots = [{ uid: contas.pro, gestor: true, atribuicao: '' }, { uid: contas.rita, gestor: false, atribuicao: 'Analista' }];
assert.deepEqual((await lotacoesAtivas(db, 'orgf', lots)).map((l) => l.uid), [contas.rita]);
await db.doc(`userOrganizations/${contas.pro}_orgf`).update({ active: true });
console.log('ok 1b: lotação de quem saiu não conta');

// 2) Regra "decisória": quem gere o gabinete aprova; o membro sem função não.
await db.doc('organizations/orgf').update({ documentosRegistros: { processes: { enabled: true, fases_aprovacao: ['Em revisão'], quem_aprova: 'decisoria' } } });
await db.doc('processes/pf2').set({ organization_id: 'orgf', process_number: '10/2026', subject: 'Em revisão', status: 'Em revisão', analysis_start_date: hoje, review_submission_date: hoje, responsible_user_id: contas.rita, entry_date: hoje, activity_log: [] });
const doc = (quem) => signInWithEmailAndPassword(auth, `${quem}@fun.dev`, 'segredo123').then(() => chamar('registroDocumento', { organizationId: 'orgf', modulo: 'processes', registroId: 'pf2', action: 'listar' }));
const listaPro = await doc('pro');
const listaBeto = await doc('beto');
assert.equal(listaPro.pode?.aprova, true, JSON.stringify([listaPro.fase, listaPro.pode]));
assert.equal(listaBeto.pode?.aprova, false, JSON.stringify(listaBeto.pode));
console.log('ok 2: gestor do gabinete aprova pela regra decisória');

async function entrar(page, email) {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra, signOut } = await import(url);
        await signOut(cfg.auth);
        await entra(cfg.auth, em, 'segredo123');
    }, email);
}
const erro = (page, nome) => async (e) => { await page.screenshot({ path: `${SHOTS}/funcao-erro-${nome}.png`, fullPage: true }); throw e; };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
    // 3) Perfil sem o campo Função, com o aviso.
    await entrar(page, 'beto@fun.dev');
    await page.goto(`${SITE}/Profile`);
    await page.getByText('são definidas pela gestão do órgão').waitFor({ timeout: 60000 }).catch(erro(page, 'perfil'));
    assert.equal(await page.getByLabel('Função', { exact: true }).count(), 0);
    await page.screenshot({ path: `${SHOTS}/funcao-perfil-pc.png` });
    console.log('ok 3: Perfil sem o campo Função');

    // 4) Kanban de Consultas: arrastar para "Em Análise" lista a assessora lotada, não quem está sem lotação.
    await entrar(page, 'admin@fun.dev');
    await page.goto(`${SITE}/Organization?id=orgf&tab=kanban`);
    const card = page.getByText('9/2026').first();
    await card.waitFor({ timeout: 60000 }).catch(erro(page, 'kanban'));
    const alvo = page.getByText('Em Análise', { exact: true }).first();
    const a = await page.getByText('Sem responsável').first().boundingBox();
    const b = await alvo.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8);
    for (let i = 1; i <= 15; i++) await page.mouse.move(a.x + (b.x + 40 - a.x) * i / 15, a.y + (b.y + 120 - a.y) * i / 15);
    await page.mouse.move(b.x + 60, b.y + 140, { steps: 5 });
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.locator('#assessor-select').click({ timeout: 30000 }).catch(erro(page, 'dialogo'));
    await page.getByRole('option', { name: /Rita Assessora · Analista/ }).waitFor({ timeout: 30000 }).catch(erro(page, 'opcao'));
    assert.equal(await page.getByRole('option', { name: /Beto/ }).count(), 0);
    await page.screenshot({ path: `${SHOTS}/funcao-assessores-pc.png` });
    console.log('ok 4: assessores pela lotação no Kanban, com a atribuição');

    // 5) Início mostra a lotação da pessoa no lugar da função antiga.
    await page.keyboard.press('Escape');
    await entrar(page, 'rita@fun.dev');
    await page.goto(`${SITE}/Dashboard`);
    await page.getByText(/^Lotação:/).first().waitFor({ timeout: 60000 }).catch(erro(page, 'inicio'));
    await page.getByText('Assessoria · Analista').first().waitFor({ timeout: 30000 });
    await page.screenshot({ path: `${SHOTS}/funcao-inicio-pc.png` });
    console.log('ok 5: início mostra a lotação');
    await page.close();
} finally {
    await browser.close();
}
process.exit(0);
