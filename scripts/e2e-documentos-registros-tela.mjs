// Etapa 4 dos documentos dos registros (30/11/2026), nos emuladores com o site em :5173:
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-documentos-registros-tela.mjs"
// Confere na tela: a regra no Painel Administrativo (Consultas) liga os documentos; na Consulta
// em análise, a responsável envia um anexo pela aba Documentos e vê o rótulo; o card do Kanban
// mostra o resumo. Capturas em E2E_SHOTS.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = raiz('playwright');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const auth = getAuth(initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' }));
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

const nomes = { admin: 'Ana Admin', resp: 'Rita Responsável' };
const contas = {};
for (const [k, nome] of Object.entries(nomes)) {
    const { user } = await createUserWithEmailAndPassword(auth, `${k}@tela.dev`, 'segredo123');
    contas[k] = user.uid;
    await db.doc(`users/${user.uid}`).set({ email: `${k}@tela.dev`, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    await db.doc(`userOrganizations/${user.uid}_orgt`).set({ id: `${user.uid}_orgt`, user_id: user.uid, organization_id: 'orgt', role: k === 'admin' ? 'creator' : 'member', active: true, user_name: nome, user_email: `${k}@tela.dev`, joined_at: new Date().toISOString() });
}
await db.doc('organizations/orgt').set({ name: 'Órgão Tela', created_by: contas.admin, invite_code: 'TELA01' });
await db.collection('secUnidades').doc('uT').set({ organization_id: 'orgt', nome: 'Assessoria', tipo: 'assessoria', ativa: true, lotacoes: [{ uid: contas.resp, atribuicao: 'Analista' }, { uid: contas.admin, gestor: true, atribuicao: 'Coordenador' }], membros_uids: [contas.resp, contas.admin] });
const hoje = new Date().toISOString().slice(0, 10);
await db.doc('processes/ct1').set({ organization_id: 'orgt', process_number: '7/2026', subject: 'Consulta de teste', status: 'Em elaboração', analysis_start_date: hoje, responsibility_date: hoje, responsible_user_id: contas.resp, responsible_user_name: nomes.resp, entry_date: hoje, activity_log: [], created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp() });

async function entrar(page, email) {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword, signOut } = await import(url);
        await signOut(cfg.auth);
        await signInWithEmailAndPassword(cfg.auth, em, 'segredo123');
    }, email);
}
const erro = (page, nome) => async (e) => { await page.screenshot({ path: `${SHOTS}/docs-erro-${nome}.png`, fullPage: true }); throw e; };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
    if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));

    // 1) Admin liga os documentos de Consultas no Painel Administrativo.
    await entrar(page, 'admin@tela.dev');
    await page.goto(`${SITE}/Organization?id=orgt&tab=admin&secao=matters`);
    const cartao = page.getByText('Documentos: minuta, anexos e aprovação');
    await cartao.waitFor({ timeout: 60000 }).catch(erro(page, 'regra'));
    await page.getByRole('switch', { name: 'Ligar os documentos em Consultas' }).click();
    await page.getByText('Atribuições usadas na Estrutura e equipes').waitFor({ timeout: 30000 });
    await cartao.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/docs-regra-pc.png` });
    await page.getByRole('button', { name: 'Salvar regra' }).click();
    await page.getByText('Regra dos documentos de Consultas salva').waitFor({ timeout: 60000 }).catch(erro(page, 'salvar'));
    assert.equal((await db.doc('organizations/orgt').get()).data().documentosRegistros.processes.enabled, true);
    console.log('ok 1: regra salva pelo Painel Administrativo');

    // 2) A responsável abre a Consulta, aba Documentos, e envia um anexo.
    await entrar(page, 'resp@tela.dev');
    await page.goto(`${SITE}/Organization?id=orgt&tab=kanban`);
    await page.getByText('7/2026').first().waitFor({ timeout: 60000 }).catch(erro(page, 'kanban'));
    await page.getByText('7/2026').first().hover();
    await page.getByRole('button').filter({ has: page.locator('svg.lucide-eye') }).last().click();
    await page.getByRole('button', { name: 'Editar', exact: true }).click({ timeout: 30000 }).catch(erro(page, 'detalhe'));
    await page.getByRole('tab', { name: 'Documentos' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('button', { name: /Inserir anexos/ }).waitFor({ timeout: 60000 }).catch(erro(page, 'aba'));
    const [escolha] = await Promise.all([page.waitForEvent('filechooser'), dlg.getByRole('button', { name: /Inserir anexos/ }).click()]);
    await escolha.setFiles({ name: 'oficio.txt', mimeType: 'text/plain', buffer: Buffer.from('Ofício recebido\nlinha 2\n') });
    await dlg.getByText('Anexo 1 de 1').waitFor({ timeout: 120000 }).catch(erro(page, 'anexo'));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/docs-aba-pc.png` });
    const r = (await db.doc('processes/ct1').get()).data();
    assert.equal(r.documentos_resumo.anexos, 1);
    console.log('ok 2: anexo enviado pela aba Documentos, com rótulo');

    // 3) O card do Kanban mostra o resumo.
    await page.keyboard.press('Escape');
    await page.goto(`${SITE}/Organization?id=orgt&tab=kanban`);
    const card = page.getByText('7/2026').first();
    await card.waitFor({ timeout: 60000 });
    await page.getByText(/1 anexo/).first().waitFor({ timeout: 30000 }).catch(erro(page, 'selo'));
    await page.screenshot({ path: `${SHOTS}/docs-kanban-pc.png` });
    console.log('ok 3: resumo no card do Kanban');
    await page.close();
} finally {
    await browser.close();
}
process.exit(0);
