// Telas da realização "Pendente", da lista do órgão e da alteração em massa de vários campos:
//   bash scripts/vite-emulador.sh &   (em outro terminal)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-realizacao-juri-tela.mjs"
// Semeia o próprio cenário. Confere: a aba Realização da configuração lista as quatro nativas
// (com Pendente), o cadastro oferece Pendente com "Data prevista", a tabela mostra a etiqueta
// e a alteração em massa aceita dois campos de uma vez. Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();

const user = await admin.auth().createUser({ email: 'admin@teste.dev', password: 'segredo123' })
    .catch(() => admin.auth().getUserByEmail('admin@teste.dev'));
const uid = user.uid;
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true } });
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('organizations/org1').set({ name: 'CAOJÚRI', created_by: uid, stats: {} });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
const realizacoes = ['realizado', 'pendente', 'realizado', 'redesignado', 'pendente', 'cancelado', 'realizado', 'pendente'];
for (let i = 0; i < realizacoes.length; i++) {
    const r = realizacoes[i];
    await db.doc(`juris/j${i}`).set({
        organization_id: 'org1', numero_processo: `500000${i}-11.2025.8.21.0001`, numero_processo_norm: `500000${i}1120258210001`,
        data_juri: r === 'cancelado' ? '' : `2026-${String(3 + i).padStart(2, '0')}-1${i}`, realizacao: r,
        realizacao_justificativa: ['redesignado', 'cancelado'].includes(r) ? 'Réu não intimado' : '',
        comarca: i % 2 ? 'Canoas (0008)' : 'Caxias do Sul (0010)', tipo: 'FC', resultado: r === 'realizado' ? 'PROCEDÊNCIA' : '',
        promotor: 'Promotor A', created_by: uid, created_at: new Date().toISOString(),
    });
}

const shot = (page, nome) => page.screenshot({ path: `${SHOTS}/${nome}.png` });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 900 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
        await page.goto(`${SITE}/`);
        await page.waitForLoadState('load');
        await page.evaluate(async () => {
            const cfg = await import('/src/config/firebase.js');
            const fonte = await (await fetch('/src/config/firebase.js')).text();
            const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
            const { signInWithEmailAndPassword } = await import(url);
            await signInWithEmailAndPassword(cfg.auth, 'admin@teste.dev', 'segredo123');
        });

        // 1) Configuração: aba Realização.
        await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=jurimetria`);
        await page.getByRole('tab', { name: 'Realização' }).click({ timeout: 60000 })
            .catch(async (e) => { await shot(page, `realizacao-erro-config-${nome}`); throw e; });
        await page.getByLabel('Nome da nova opção').fill('Aguardando pauta');
        await page.getByRole('button', { name: 'Adicionar' }).click();
        await page.getByText('Opções da coluna Realização').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await shot(page, `realizacao-config-${nome}`);
        if (await page.locator('input[value="Pendente"]').count() !== 1) throw new Error('Pendente não está na lista');

        // 2) Tabela de júris com a etiqueta Pendente; seleção e alteração em massa.
        await page.goto(`${SITE}/Organization?id=org1&tab=jurimetria`);
        await page.getByRole('tab', { name: /Júris/ }).first().click({ timeout: 60000 })
            .catch(async (e) => { await shot(page, `realizacao-erro-tabela-${nome}`); throw e; });
        await page.getByText('Pendente', { exact: true }).first().waitFor({ timeout: 30000 });
        await page.getByLabel('Selecionar todos desta página').click();
        await page.waitForTimeout(300);
        await shot(page, `realizacao-tabela-${nome}`);
        await page.getByRole('button', { name: 'Alterar em massa' }).click();
        const dlg = page.getByRole('dialog');
        await dlg.getByText('Selecione a realização').click();
        await page.getByRole('option', { name: 'Pendente' }).click();
        await dlg.getByRole('button', { name: 'Alterar outro campo' }).click();
        await page.waitForTimeout(300);
        await shot(page, `realizacao-massa-${nome}`);
        await page.keyboard.press('Escape');

        // 3) Cadastro com Pendente: rótulo "Data prevista do júri".
        await page.getByRole('button', { name: /Novo júri/ }).first().click();
        const form = page.getByRole('dialog');
        await form.getByRole('combobox').first().click();
        await page.getByRole('option', { name: 'Pendente' }).click();
        await form.getByText('Data prevista do júri').waitFor();
        await shot(page, `realizacao-cadastro-${nome}`);
        await page.keyboard.press('Escape');
        console.log(`ok: telas da realização ${nome}`);
        await page.close();
    }
} finally {
    await browser.close();
}
process.exit(0);
