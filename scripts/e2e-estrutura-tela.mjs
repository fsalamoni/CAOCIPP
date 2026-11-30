// Capturas da Estrutura e equipes (Painel Administrativo), depois do e2e-estrutura.mjs (mesmo emulador):
//   VITE_USE_EMULATORS=true VITE_FIREBASE_PROJECT_ID=demo-sigo (e as outras VITE_FIREBASE_* com valores quaisquer) npx vite --port 5173 &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-estrutura.mjs && node scripts/e2e-estrutura-tela.mjs"
// Confere: quem só tem "Gerir a estrutura e as equipes" abre a seção e vê organograma, unidades e
// pessoas; a unidade abre com Equipe e Dados; o PE mostra o aviso com o caminho; a lista de membros
// mostra a lotação. Capturas em E2E_SHOTS.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';

async function entrar(page, email) {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(url);
        await signInWithEmailAndPassword(cfg.auth, em, 'segredo123');
    }, email);
}

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 768 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
        // Quem só gere a estrutura.
        await entrar(page, 'gestora@teste.dev');
        await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=estrutura`);
        await page.getByRole('heading', { name: 'Estrutura e equipes' }).first().waitFor({ timeout: 60000 })
            .catch(async (e) => { await page.screenshot({ path: `${SHOTS}/estrutura-erro-${nome}.png` }); throw e; });
        await page.getByText('Diretoria Administrativa').first().waitFor({ timeout: 30000 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/estrutura-organograma-${nome}.png`, fullPage: true });
        await page.getByRole('tab', { name: /Unidades e equipes/ }).click();
        await page.getByRole('button', { name: /Assessoria Jurídica/ }).first().click();
        const dlg = page.getByRole('dialog');
        await dlg.getByRole('tab', { name: 'Equipe' }).waitFor();
        assert.equal(await dlg.getByRole('tab', { name: 'Timbrado e tipos' }).count(), 0, 'sem PE de quem só gere a estrutura');
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/estrutura-unidade-${nome}.png` });
        await page.keyboard.press('Escape');
        await page.getByRole('tab', { name: 'Pessoas e lotações' }).click();
        await page.getByText('Carlos Membro').first().waitFor();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/estrutura-pessoas-${nome}.png`, fullPage: true });
        if (nome === 'pc') {
            // O criador: aviso na configuração do PE e lotação na lista de membros.
            await entrar(page, 'admin@teste.dev');
            await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=secretaria&aba=unidades`);
            await page.getByText('Estrutura e equipes agora valem para todo o órgão').waitFor({ timeout: 60000 });
            await page.waitForTimeout(300);
            await page.screenshot({ path: `${SHOTS}/estrutura-aviso-pe-${nome}.png` });
            await page.getByRole('link', { name: 'Abrir Estrutura e equipes' }).click();
            await page.getByRole('tab', { name: /Unidades e equipes/, selected: true }).waitFor();
            await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=members`);
            await page.getByText('Assessoria Jurídica · Analista').waitFor({ timeout: 60000 });
            await page.waitForTimeout(300);
            await page.screenshot({ path: `${SHOTS}/estrutura-membros-${nome}.png` });
        }
        console.log(`ok: capturas ${nome}`);
        await page.close();
    }
} finally {
    await browser.close();
}
process.exit(0);
