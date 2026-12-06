// E2E dos atalhos de teclado, nos emuladores (auth, firestore, functions), com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-atalhos.mjs"
// Confere, no computador (1440 px): "?" abre e fecha o painel de atalhos; "/" leva à busca da lista de Consultas;
// J e K andam nas linhas e Enter abre a consulta; nada disso age dentro de um campo de texto; na lista do
// Processo Eletrônico, J vai ao primeiro processo; com o processo aberto, J continua sendo "ir às pendências".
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
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Ana Assessora', joined_at: agora });
for (const [id, n, obj] of [['c1', '00001/2026', 'Merenda escolar'], ['c2', '00002/2026', 'Transporte escolar'], ['c3', '00003/2026', 'Iluminação pública']]) {
    await db.doc(`processes/${id}`).set({ organization_id: 'org1', process_number: n, matter_object: obj, consultant: 'Prefeitura X', status: 'Pendente', created_at: agora, updated_at: agora });
}
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Gabinete', sigla: 'GAB', ativa: true, lotacoes: [{ uid, gestor: true }], membros_uids: [uid] });
for (const [id, n] of [['p1', '1/2026'], ['p2', '2/2026']]) {
    await db.doc(`secProcessos/${id}`).set({ organization_id: 'org1', numero: n, assunto: `Assunto ${n}`, unidade_atual: 'u1', unidades_historico: ['u1'], status: 'em_tramitacao', partes: [], partes_uids: [], fases: [], version: 1, doc_seq: 0, created_by: uid, created_at: agora, responsavel_uid: uid });
}

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Organization?id=org1&tab=processes`);
    await page.getByText('00003/2026').waitFor({ timeout: 90000 });
    const foco = () => page.evaluate(() => { const a = document.activeElement; return `${a?.tagName} ${a?.getAttribute('placeholder') || a?.textContent?.slice(0, 60) || ''}`; });

    // 1) "?" abre o painel; Esc fecha.
    await page.locator('body').click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('Shift+Slash');
    const painel = page.getByRole('dialog', { name: 'Atalhos de teclado' });
    await painel.waitFor();
    await painel.getByText('Descer e subir nas linhas da lista').waitFor();
    await page.screenshot({ path: `${SHOTS}/atalhos-painel.png` });
    await page.keyboard.press('Escape');
    await painel.waitFor({ state: 'hidden' });
    console.log('ok 1: "?" abre o painel de atalhos e Esc fecha');

    // 2) "/" leva à busca; dentro do campo, J é só uma letra.
    await page.keyboard.press('Slash');
    assert.match(await foco(), /^INPUT Buscar por número/);
    await page.keyboard.type('j');
    assert.equal(await page.evaluate(() => document.activeElement.value), 'j', 'no campo, "/" não entra e J é texto');
    await page.keyboard.press('Backspace');
    console.log('ok 2: "/" vai à busca e, no campo, as letras são texto');

    // 3) J e K andam nas linhas; Enter abre.
    await page.locator('body').click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('j');
    const primeira = await foco();
    assert.match(primeira, /^TR /);
    await page.keyboard.press('j');
    const segunda = await foco();
    assert.match(segunda, /^TR /);
    assert.notEqual(primeira, segunda);
    await page.keyboard.press('k');
    assert.equal(await foco(), primeira);
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').first().waitFor();
    console.log('ok 3: J e K andam nas linhas da lista e Enter abre a consulta');
    await page.keyboard.press('Escape');

    // 4) Lista do Processo Eletrônico: J vai ao primeiro processo; aberto, J segue "ir às pendências".
    await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
    await page.locator('a[data-abrir]').first().waitFor({ timeout: 90000 });
    await page.locator('body').click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('j');
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-abrir')), true, 'J foca o link do processo');
    await page.keyboard.press('Enter');
    await page.getByRole('tab', { name: /^Andamento/ }).waitFor({ timeout: 90000 });
    const url = page.url();
    await page.locator('body').click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('j');
    await page.waitForTimeout(500);
    assert.equal(page.url(), url, 'com o processo aberto, J não sai do processo');
    console.log('ok 4: na lista do Processo Eletrônico, J e Enter abrem o processo; aberto, J não anda na lista');
} finally {
    await browser.close();
}
process.exit(0);
