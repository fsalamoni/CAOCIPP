// E2E da volta à página anterior, nos emuladores (auth, firestore), com o site em modo dev:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (em outro terminal)
//   (o Vite precisa das VITE_FIREBASE_* do projeto demo-sigo, senão o site lê o projeto de produção)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-voltar.mjs"
// Confere: (1) link direto sem login vai à entrada e, depois de entrar, volta à página pedida (não ao início);
// (2) a ficha da consulta entra no histórico: a seta do navegador a fecha, a de avançar a reabre, e fechar pela
// tela volta à entrada da lista (não empilha outra); (3) a seta do cabeçalho do órgão volta à página anterior;
// (4) com o Quadro escolhido, link para a ficha abre no Quadro (não troca para a Lista).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const PROJ = 'demo-sigo';
const SITE = process.env.E2E_SITE || 'http://localhost:5173';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();

const uid = (await admin.auth().createUser({ email: 'dono@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Dono' })).uid;
await db.doc(`users/${uid}`).set({ email: 'dono@teste.dev', full_name: 'Dono', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('platformConfig/featureFlags').set({ flags: {} });
await db.doc('organizations/org1').set({ name: 'Promotoria de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', user_name: 'Dono', user_email: 'dono@teste.dev', role: 'creator', active: true, joined_at: new Date().toISOString() });
await db.doc('processes/pp1').set({ organization_id: 'org1', process_number: '00001.000.001/2026', subject: 'Consulta de teste', status: 'Em andamento', created_date: new Date().toISOString(), updated_at: new Date().toISOString(), created_by: uid });

const LISTA = `/Organization?id=org1&tab=processes`;
const idx = (p) => p.evaluate(() => window.history.state?.idx ?? 0);

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const p = await ctx.newPage();
    if (process.env.E2E_DEBUG) p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });

    // 1) Link direto sem login → entrada → depois de entrar, a página pedida.
    await p.goto(`${SITE}${LISTA}`);
    await p.waitForURL(/\/Landing/, { timeout: 30000 });
    await p.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(url);
        await signInWithEmailAndPassword(cfg.auth, 'dono@teste.dev', 'segredo123');
    });
    await p.waitForURL((u) => u.pathname === '/Organization' && u.search.includes('tab=processes'), { timeout: 30000 });
    console.log('ok 1: depois de entrar, volta à página do link (não ao início)');

    // 2) Ficha da consulta no histórico.
    const linha = p.getByText('00001.000.001/2026').first();
    await linha.waitFor({ timeout: 30000 });
    const antes = await idx(p);
    await linha.click();
    const ficha = p.getByRole('dialog');
    await ficha.waitFor();
    await p.waitForURL(/abrir=pp1/);
    await p.goBack();
    await ficha.waitFor({ state: 'detached' });
    assert.doesNotMatch(p.url(), /abrir=/);
    assert.match(p.url(), /tab=processes/);
    console.log('ok 2a: a seta do navegador fecha a ficha e fica na lista');
    await p.goForward();
    await ficha.waitFor();
    console.log('ok 2b: a seta de avançar reabre a ficha');
    await p.keyboard.press('Escape');
    await ficha.waitFor({ state: 'detached' });
    await p.waitForFunction(() => !location.search.includes('abrir='));
    assert.equal(await idx(p), antes, 'fechar pela tela volta à entrada da lista, sem empilhar outra');
    console.log('ok 2c: fechar pela tela volta à entrada da lista');

    // 3) Seta do cabeçalho do órgão: volta à página anterior (aqui, a lista; a página de agora entra por cima dela).
    await p.evaluate(() => { window.history.pushState({ usr: null, key: 'x', idx: (window.history.state?.idx ?? 0) + 1 }, '', '/Organization?id=org1&tab=info'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await p.getByRole('button', { name: 'Voltar à página anterior' }).click();
    await p.waitForURL(/tab=processes/);
    console.log('ok 3: a seta do cabeçalho volta à página anterior');

    // 4) Quadro escolhido: um link para a ficha (tarefa, análise preliminar) abre no Quadro, não na Lista.
    await p.getByRole('navigation', { name: 'Vistas de Consultas' }).getByRole('link', { name: 'Quadro' }).click();
    await p.waitForURL(/tab=kanban/);
    await p.goto(`${SITE}${LISTA}&abrir=pp1`);
    await p.waitForURL(/tab=kanban/, { timeout: 30000 });
    await p.getByRole('dialog').waitFor({ timeout: 30000 });
    assert.match(p.url(), /abrir=pp1/);
    console.log('ok 4a: link para a ficha abre no Quadro escolhido, com a ficha aberta');
    await p.keyboard.press('Escape');
    await p.getByRole('dialog').waitFor({ state: 'detached' });
    await p.waitForFunction(() => !location.search.includes('abrir='));
    assert.match(p.url(), /tab=kanban/);
    console.log('ok 4b: fechar a ficha fica no Quadro');
    await p.getByRole('navigation', { name: 'Vistas de Consultas' }).getByRole('link', { name: 'Lista' }).click();
    await p.waitForURL(/tab=processes/);
    await p.reload();
    await p.getByText('00001.000.001/2026').first().waitFor({ timeout: 30000 });
    assert.match(p.url(), /tab=processes/);
    console.log('ok 4c: escolher a Lista vale também (recarregar fica na Lista)');
} catch (e) {
    const pg = browser.contexts()[0]?.pages()[0];
    if (pg) await pg.screenshot({ path: `${process.env.E2E_SHOTS || '/tmp'}/e2e-voltar-falha.png`, fullPage: true });
    throw e;
} finally {
    await browser.close();
}
