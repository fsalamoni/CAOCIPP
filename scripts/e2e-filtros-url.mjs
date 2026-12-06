// E2E dos filtros no endereço da página, nos emuladores (auth, firestore, functions), com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-filtros-url.mjs"
// Confere, em Consultas: um link com ?f.statusFilter=… abre a lista já filtrada; filtrar pela tela põe o
// filtro no endereço; recarregar a página mantém; Limpar tira; em Expedientes, o mesmo com a busca.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();

const uid = (await admin.auth().createUser({ email: 'ana@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Ana' })).uid;
await db.doc(`users/${uid}`).set({ email: 'ana@teste.dev', full_name: 'Ana Assessora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Ana Assessora', joined_at: agora });
for (const [id, n, obj, status] of [['c1', '00001/2026', 'Merenda escolar', 'Pendente'], ['c2', '00002/2026', 'Transporte escolar', 'Pendente'], ['c3', '00003/2026', 'Iluminação pública', 'Na pasta']]) {
    await db.doc(`processes/${id}`).set({ organization_id: 'org1', process_number: n, matter_object: obj, consultant: 'Prefeitura X', status, created_at: agora, updated_at: agora });
}
for (const [id, n, assunto] of [['e1', 'EXP-1', 'Ofício da Câmara'], ['e2', 'EXP-2', 'Pedido de informações']]) {
    await db.doc(`expedientes/${id}`).set({ organization_id: 'org1', expediente_number: n, subject: assunto, status: 'Pendente', created_at: agora, updated_at: agora });
}

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'ana@teste.dev', 'segredo123');
    });
    const linhas = () => page.locator('tbody tr[tabindex="0"]').count();
    const param = (k) => new URL(page.url()).searchParams.get(k);

    // 1) Link com o filtro abre a lista filtrada.
    await page.goto(`${SITE}/Organization?id=org1&tab=processes&f.statusFilter=${encodeURIComponent('Na pasta')}`);
    await page.getByText('00003/2026').waitFor({ timeout: 90000 });
    await page.waitForTimeout(800);
    assert.equal(await linhas(), 1, 'só a consulta Na pasta');
    assert.equal(param('f.statusFilter'), 'Na pasta');
    console.log('ok 1: link com ?f.statusFilter abre a lista já filtrada');

    // 2) Filtrar pela tela põe no endereço; recarregar mantém.
    await page.getByPlaceholder(/^Buscar por número/).fill('Iluminação');
    await page.waitForFunction(() => new URL(location.href).searchParams.get('f.search') === 'Iluminação');
    await page.reload();
    await page.getByText('00003/2026').waitFor({ timeout: 90000 });
    await page.waitForTimeout(800);
    assert.equal(await page.getByPlaceholder(/^Buscar por número/).inputValue(), 'Iluminação');
    assert.equal(await linhas(), 1);
    assert.equal(param('id'), 'org1');
    assert.equal(param('tab'), 'processes');
    console.log('ok 2: a busca vai ao endereço e volta depois de recarregar, sem mexer no resto do endereço');

    // 3) Sem filtro, o endereço fica limpo.
    await page.getByPlaceholder(/^Buscar por número/).fill('');
    await page.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Todos os status' }).click();
    await page.waitForFunction(() => ![...new URL(location.href).searchParams.keys()].some((k) => k.startsWith('f.')));
    await page.waitForTimeout(500);
    assert.equal(await linhas(), 3);
    console.log('ok 3: sem filtro, nada de f.* no endereço e a lista inteira');

    // 4) Expedientes: a busca também vai ao endereço.
    await page.goto(`${SITE}/Organization?id=org1&tab=expedientes&f.search=${encodeURIComponent('Câmara')}`);
    await page.getByText('EXP-1').waitFor({ timeout: 90000 });
    await page.waitForTimeout(800);
    assert.equal(await page.getByText('EXP-2').count(), 0);
    await page.screenshot({ path: `${SHOTS}/filtros-url-expedientes.png` });
    console.log('ok 4: em Expedientes, o link com a busca abre filtrado');
} finally {
    await browser.close();
}
process.exit(0);
