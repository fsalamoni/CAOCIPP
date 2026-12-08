// Tela Legislação logada (docs/LEGISLACAO.md), com o servidor de legislação real sobre um acervo sintético:
//   PORT=8099 python3 -I servicos/legislacao/servir_teste.py &
//   sh scripts/vite-emulador.sh &
//   SIGO_SERVICO_LEGISLACAO=http://127.0.0.1:8099 npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-legislacao-tela.mjs"
// Confere: menu só para membro, busca por lei e artigo, leitura com aviso da versão, link do assistente
// (?caminho=&artigo=) abrindo direto, norma inexistente e quem não é membro recusado. E2E_FOTOS=pasta salva capturas.
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const FOTOS = process.env.E2E_FOTOS;
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();

// O emulador de Functions pode não herdar a variável: o endereço também vai ao documento da plataforma.
await db.doc('platformConfig/servicosDocumento').set({ urls: { legislacao: 'http://127.0.0.1:8099' } }, { merge: true });
for (const [uid, email] of [['leg1', 'membro@teste.dev'], ['leg2', 'sem@teste.dev']]) {
    await admin.auth().createUser({ uid, email, password: 'segredo123', emailVerified: true, displayName: `Pessoa ${uid}` });
    await db.doc(`users/${uid}`).set({ email, full_name: `Pessoa ${uid}` });
}
await db.doc('organizations/orgL').set({ name: 'Órgão L', created_by: 'leg1' });
await db.doc('userOrganizations/leg1_orgL').set({ id: 'leg1_orgL', user_id: 'leg1', organization_id: 'orgL', role: 'creator', active: true, user_name: 'Pessoa leg1', joined_at: agora });

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
async function entrar(email) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (e) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, e, 'segredo123');
    }, email);
    return page;
}
try {
    const page = await entrar('membro@teste.dev');
    await page.goto(`${SITE}/Dashboard`);
    await page.getByRole('link', { name: 'Legislação' }).first().click({ timeout: 20000 });
    await page.getByRole('heading', { level: 1, name: 'Legislação' }).waitFor();

    // 1) Busca por lei e artigo.
    await page.getByLabel('Lei, artigo ou palavras').fill('Lei 8.429/1992, art. 10');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByText('lesão ao erário').first().waitFor({ timeout: 20000 });
    console.log('ok: busca por lei e artigo');

    // 2) Leitura pelo link do assistente, com o aviso da versão.
    await page.goto(`${SITE}/Legislacao?caminho=${encodeURIComponent('federal/leis-ordinarias/1985/lei-7347.md')}&artigo=1`);
    await page.getByText('redação ORIGINAL, sem as alterações posteriores').first().waitFor({ timeout: 20000 });
    await page.getByText('ações de responsabilidade por danos morais').first().waitFor();
    if (FOTOS) await page.screenshot({ path: `${FOTOS}/legislacao-leitura.png`, fullPage: true });
    console.log('ok: leitura pelo link com aviso da versão');

    // 3) Norma que não existe: aviso de nada achado, sem erro.
    await page.goto(`${SITE}/Legislacao`);
    await page.getByLabel('Lei, artigo ou palavras').fill('Lei 99.999/2099');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByText('Não achar aqui não prova que a norma não exista').waitFor({ timeout: 20000 });
    console.log('ok: norma inexistente');

    // 4) Quem não é membro de órgão: sem item no menu e recusado pelo servidor.
    const fora = await entrar('sem@teste.dev');
    await fora.goto(`${SITE}/Dashboard`);
    await fora.waitForTimeout(3000);
    assert.equal(await fora.getByRole('link', { name: 'Legislação' }).count(), 0);
    await fora.goto(`${SITE}/Legislacao`);
    await fora.getByLabel('Lei, artigo ou palavras').fill('Lei 8.429/1992');
    await fora.getByRole('button', { name: 'Buscar' }).click();
    await fora.getByText('A legislação é para membros de um órgão.').waitFor({ timeout: 20000 });
    console.log('ok: quem não é membro é recusado');
} finally {
    await browser.close();
}
process.exit(0);
