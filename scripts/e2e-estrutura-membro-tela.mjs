// Etapa 2 da estrutura (30/11/2026), depois do e2e-estrutura.mjs (mesmo emulador, site em :5173):
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-estrutura.mjs && node scripts/e2e-estrutura-membro-tela.mjs"
// Confere: o membro comum vê a Estrutura e equipes nas Informações Gerais (sem o PE) e a
// lista de responsável da Nova Consulta vem agrupada pela unidade. Capturas em E2E_SHOTS.
import { createRequire } from 'module';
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
        await entrar(page, 'outro@teste.dev');
        await page.goto(`${SITE}/Organization?id=org1&tab=info`);
        const titulo = page.getByRole('heading', { name: 'Estrutura e equipes' });
        await titulo.waitFor({ timeout: 60000 }).catch(async (e) => { await page.screenshot({ path: `${SHOTS}/membro-erro-${nome}.png`, fullPage: true }); throw e; });
        await page.getByText('Unidades do órgão').waitFor();
        await titulo.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/membro-estrutura-${nome}.png` });
        if (nome === 'pc') {
            await page.goto(`${SITE}/Organization?id=org1&tab=processes`);
            await page.getByRole('button', { name: /Adicionar Consulta/ }).click();
            const dlg = page.getByRole('dialog');
            await dlg.getByRole('combobox').filter({ hasText: 'Selecione o responsável' }).click();
            await page.getByRole('group').filter({ hasText: 'Assessoria Jurídica' }).first().waitFor({ timeout: 30000 });
            await page.getByText('Sem lotação').first().waitFor();
            await page.waitForTimeout(300);
            await page.screenshot({ path: `${SHOTS}/membro-responsavel-agrupado-${nome}.png` });
        }
        console.log(`ok: capturas ${nome}`);
        await page.close();
    }
} finally {
    await browser.close();
}
process.exit(0);
