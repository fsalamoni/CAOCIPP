// Kanban das Consultas pelo teclado (src/lib/kanbanTeclado.js), nos emuladores:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-kanban-teclado.mjs"
// Foca o cartão, Espaço pega, seta direita leva à coluna vizinha, Espaço solta: abre o diálogo da
// transição (o mesmo do arrasto com o mouse). Esc cancela sem abrir nada.
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();

const uid = (await admin.auth().createUser({ email: 'kanban@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Gestora' })).uid;
await db.doc(`users/${uid}`).set({ email: 'kanban@teste.dev', full_name: 'Gestora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/orgk').set({ name: 'Órgão do Kanban', created_by: uid });
await db.doc(`userOrganizations/${uid}_orgk`).set({ id: `${uid}_orgk`, user_id: uid, organization_id: 'orgk', role: 'creator', active: true, user_name: 'Gestora', joined_at: agora });
await db.doc('processes/k1').set({ organization_id: 'orgk', process_number: '5000009-00.2026.8.21.0001', subject: 'Consulta pelo teclado', consultant: 'Fulana', status: 'Pendente', entry_date: agora.slice(0, 10), activity_log: [], created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp(), created_by: uid });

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
        await signInWithEmailAndPassword(cfg.auth, 'kanban@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Organization?id=orgk&tab=kanban`);
    const cartao = page.locator('[aria-roledescription="sortable"]').filter({ hasText: '5000009' }).first();
    await cartao.waitFor({ timeout: 30000 });

    // Esc cancela: nenhum diálogo.
    await cartao.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    assert.equal(await page.getByRole('dialog').count(), 0, 'Esc não move');
    console.log('ok: Esc cancela');

    // Espaço, seta direita, Espaço: abre o diálogo de Pendente para Em elaboração.
    // Cada tecla espera o efeito da anterior (pausa fixa falhava no CI, que é mais lento): o cartão pego fica
    // aria-pressed; depois, o aviso do leitor de tela diz sobre que coluna ele está.
    const aviso = (re) => page.locator('[aria-live]').filter({ hasText: re }).first().waitFor({ state: 'attached', timeout: 10000 });
    // O quadro ainda pode se redesenhar (dados chegando) e tirar o foco do cartão: foca e pega de novo até pegar.
    const pego = page.locator('[aria-roledescription="sortable"][aria-pressed="true"]');
    for (let i = 0; i < 5 && !(await pego.count()); i++) {
        await cartao.focus();
        await page.keyboard.press('Space');
        await pego.waitFor({ timeout: 2000 }).catch(() => undefined);
    }
    await pego.waitFor({ timeout: 1000 });
    await aviso(/Sobre a coluna Pendente/);
    await page.keyboard.press('ArrowRight');
    await aviso(/Sobre a coluna Em elaboração/);
    await page.keyboard.press('Space');
    await aviso(/Cartão solto na coluna Em elaboração/);
    await page.getByRole('dialog').waitFor({ timeout: 10000 });
    console.log('ok: o cartão vai à coluna vizinha pelo teclado e abre a transição');
    console.log('\ntudo certo');
} finally {
    await browser.close();
}
