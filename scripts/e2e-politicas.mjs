// Páginas públicas de políticas (docs/POLITICAS.md), sem e com login, nos emuladores:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-politicas.mjs"
// Confere que abrem sem login, que a tela de entrada e o rodapé levam a elas, que a âncora
// rola até a seção e que, logado, aparecem com o menu. E2E_FOTOS=pasta salva capturas.
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const FOTOS = process.env.E2E_FOTOS;
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();

const PAGINAS = [
    ['/Terms', 'Termos de uso'],
    ['/Privacidade', 'Política de privacidade e proteção de dados'],
    ['/Cookies', 'Cookies e armazenamento no navegador'],
    ['/Acessibilidade', 'Declaração de acessibilidade'],
];

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1) Sem login: cada página abre, com as abas entre as políticas.
    for (const [rota, titulo] of PAGINAS) {
        await page.goto(`${SITE}${rota}`);
        await page.getByRole('heading', { level: 1, name: titulo }).waitFor({ timeout: 20000 });
        assert.equal(await page.getByRole('navigation', { name: 'Políticas' }).getByRole('link').count(), 4);
        assert.equal(await page.locator('aside').count(), 0, `${rota}: sem login não tem menu lateral`);
        if (FOTOS) await page.screenshot({ path: `${FOTOS}/sem-login${rota.replace('/', '-')}.png`, fullPage: true });
    }
    await page.goto(`${SITE}/Privacidade`);
    await page.getByText('protagonista-rpg').first().waitFor();
    assert.equal(await page.getByText('A preencher').count(), 0, 'nada pendente');
    await page.getByText('Controlador', { exact: true }).waitFor();
    await page.getByText('Canal da plataforma: a administração do seu órgão').first().waitFor();
    console.log('ok: as quatro páginas abrem sem login, papéis da LGPD e canal sem suporte cadastrado');

    // Com suporte cadastrado (Admin › Identidade), o canal mostra o e-mail.
    await db.doc('platformConfig/branding').set({ suporte: { email: 'suporte@exemplo.dev' } }, { merge: true });
    await page.goto(`${SITE}/Acessibilidade`);
    await page.getByRole('link', { name: 'suporte@exemplo.dev' }).waitFor({ timeout: 20000 });
    await db.doc('platformConfig/branding').set({ suporte: { email: '' } }, { merge: true });
    console.log('ok: canal com o suporte cadastrado');

    // 2) Tela de entrada: aviso com links e rodapé com as quatro políticas.
    await page.goto(`${SITE}/`);
    await page.getByRole('link', { name: 'Política de privacidade' }).waitFor({ timeout: 20000 });
    assert.equal(await page.getByRole('navigation', { name: 'Políticas da plataforma' }).getByRole('link').count(), 4);
    await page.getByRole('link', { name: 'Política de privacidade' }).click();
    await page.getByRole('heading', { level: 1, name: PAGINAS[1][1] }).waitFor();
    console.log('ok: a tela de entrada leva às políticas');

    // 3) Âncora: o termo de uso leva à seção de IA da privacidade.
    await page.goto(`${SITE}/Privacidade#ia`);
    await page.getByRole('heading', { name: '7. Inteligência artificial' }).waitFor();
    await page.waitForTimeout(500);
    const topo = await page.getByRole('heading', { name: '7. Inteligência artificial' }).evaluate((e) => e.getBoundingClientRect().top);
    assert.ok(topo < 300, `a seção deveria estar no topo (está em ${topo})`);
    console.log('ok: âncora rola até a seção');

    // 4) Com login: mesma página, com o menu e o item "Termos e políticas" ativo.
    await admin.auth().createUser({ uid: 'pol1', email: 'pol@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Pessoa Teste' });
    await db.doc('users/pol1').set({ email: 'pol@teste.dev', full_name: 'Pessoa Teste' });
    await page.goto(`${SITE}/`);
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'pol@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Cookies`);
    await page.getByRole('heading', { level: 1, name: PAGINAS[2][1] }).waitFor({ timeout: 20000 });
    await page.getByRole('link', { name: 'Termos e políticas' }).first().waitFor();
    if (FOTOS) await page.screenshot({ path: `${FOTOS}/logado-cookies.png`, fullPage: true });
    console.log('ok: logado, abre com o menu');
} finally {
    await browser.close();
}
process.exit(0);
