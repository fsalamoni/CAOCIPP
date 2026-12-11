// Gestão da unidade no Painel (Minhas unidades) e "O que falta configurar", nos emuladores, com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-minhas-unidades.mjs"
// Confere: quem só gere uma unidade (sem atribuição de admin) vê o Painel no menu, com só "Minhas unidades";
// a aba Unidades do PE mostra o atalho; a gestão abre com a Equipe. O criador vê "O que falta configurar"
// na visão geral, e o item leva à seção certa. PC claro e celular escuro; capturas em E2E_SHOTS.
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

const pessoa = async (email, nome) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', emailVerified: true, displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: agora });
    return u.uid;
};
const criador = await pessoa('criador@teste.dev', 'Criadora');
const gestor = await pessoa('gestor@teste.dev', 'Gestor da Unidade');
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: criador, secretariaConfig: { enabled: true } });
for (const [uid, role, nome] of [[criador, 'creator', 'Criadora'], [gestor, 'member', 'Gestor da Unidade']]) {
    await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role, active: true, user_name: nome, joined_at: agora });
}
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Gabinete', sigla: 'GAB', tipo: 'gabinete', ativa: true, lotacoes: [{ uid: gestor, gestor: true }], membros_uids: [gestor] });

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

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 768 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));

        // 1) Gestor sem atribuição: atalho na aba Unidades do PE.
        await entrar(page, 'gestor@teste.dev');
        await page.goto(`${SITE}/ProcessoEletronico?org=org1&aba=unidades`);
        const atalho = page.getByRole('button', { name: 'Gerir no Painel Administrativo' });
        await atalho.waitFor({ timeout: 60000 })
            .catch(async (e) => { await page.screenshot({ path: `${SHOTS}/minhas-unidades-erro-${nome}.png` }); throw e; });
        assert.equal(await page.getByText('Unidade que você gere').count(), 0, 'a gestão saiu da página do PE');
        await page.screenshot({ path: `${SHOTS}/minhas-unidades-atalho-${nome}.png` });

        // 2) Painel só com Minhas unidades, e a gestão da unidade.
        await atalho.click();
        await page.getByRole('heading', { name: 'Minhas unidades' }).waitFor({ timeout: 60000 });
        await page.getByText('Unidade que você gere').waitFor({ timeout: 60000 });
        await page.getByRole('tab', { name: 'Equipe' }).first().waitFor({ timeout: 60000 });
        if (nome === 'pc') {
            const secoes = await page.getByRole('navigation', { name: 'Seções do Painel Administrativo' }).getByRole('button').allTextContents();
            assert.deepEqual(secoes.map((t) => t.trim()), ['Visão geral', 'Minhas unidades'], 'gestor vê só Minhas unidades');
        }
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/minhas-unidades-painel-${nome}.png`, fullPage: true });

        // 3) Criador: O que falta configurar, com o caminho certo.
        await entrar(page, 'criador@teste.dev');
        await page.goto(`${SITE}/Organization?id=org1&tab=admin`);
        await page.getByRole('heading', { name: 'O que falta configurar' }).waitFor({ timeout: 60000 })
            .catch(async (e) => { await page.screenshot({ path: `${SHOTS}/falta-configurar-erro-${nome}.png` }); throw e; });
        await page.getByRole('button', { name: /Processo Eletrônico: ter um rito ativo/ }).waitFor({ timeout: 60000 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/falta-configurar-${nome}.png` });
        await page.getByRole('button', { name: /Processo Eletrônico: ter um rito ativo/ }).click();
        await page.waitForURL(/secao=secretaria&aba=ritos/, { timeout: 30000 });
        console.log(`ok: minhas unidades e o que falta configurar (${nome})`);
        await page.close();
    }
} finally {
    await browser.close();
}
process.exit(0);
