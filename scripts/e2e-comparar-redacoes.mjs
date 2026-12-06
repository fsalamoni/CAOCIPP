// E2E do "O que mudou" entre redações de uma minuta, nos emuladores (auth, firestore, functions, storage), com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-comparar-redacoes.mjs"
// A assessora redige, a procuradora revisa (a redação da assessora vira versão). Na tela, Versões → "O que mudou"
// mostra palavra a palavra o que entrou e o que saiu, com a contagem, no computador (1440 px) e no celular.
// Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
const BUCKET = `${PROJ}.appspot.com`;
admin.initializeApp({ projectId: PROJ, storageBucket: BUCKET });
const db = admin.firestore();

const pessoa = async (email, nome) => {
    const app = initializeApp({ apiKey: 'demo', projectId: PROJ, storageBucket: BUCKET, appId: 'x' }, email);
    const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const { user } = await createUserWithEmailAndPassword(auth, email, 'segredo123');
    await db.doc(`users/${user.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
    const doc = (action, extra) => httpsCallable(fns, 'secretariaDocumento', { timeout: 300000 })({ organizationId: 'org1', processoId: 'p1', action, ...extra }).then((r) => r.data);
    return { uid: user.uid, email, nome, doc };
};
const ana = await pessoa('ana@teste.dev', 'Ana Assessora');
const dra = await pessoa('dra@teste.dev', 'Paula Procuradora');
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: dra.uid, secretariaConfig: { enabled: true } });
for (const [x, role] of [[ana, 'member'], [dra, 'creator']]) {
    await db.doc(`userOrganizations/${x.uid}_org1`).set({ id: `${x.uid}_org1`, user_id: x.uid, organization_id: 'org1', role, active: true, user_name: x.nome, joined_at: new Date().toISOString() });
}
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Gabinete', sigla: 'GAB', ativa: true, lotacoes: [{ uid: ana.uid }, { uid: dra.uid, gestor: true }], membros_uids: [ana.uid, dra.uid] });
await db.doc('secProcessos/p1').set({ organization_id: 'org1', numero: '1/2026', assunto: 'Parecer sobre o recurso', unidade_atual: 'u1', unidades_historico: ['u1'], status: 'em_tramitacao', partes: [], partes_uids: [], fases: [], version: 1, doc_seq: 0, created_by: ana.uid });

const doc = (...pars) => ({ type: 'doc', content: pars.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });
const longo = 'Trata-se de recurso interposto contra a decisão que indeferiu o pedido inicial, cuja fundamentação será examinada a seguir com o cuidado que o caso exige. '.repeat(4);
const { id } = await ana.doc('criarMinuta', { titulo: 'Parecer', tipo: 'Parecer', conteudo: doc(longo, 'O réu deve pagar a multa.', 'Fica mantida a decisão.') });
await dra.doc('editarMinuta', { docId: id, conteudo: doc(longo, 'O investigado deve pagar a multa em 30 dias.', 'Fica mantida a decisão.') });
const versoes = (await dra.doc('versoes', { docId: id })).versoes;
assert.equal(versoes.length, 1, 'a redação da assessora ficou guardada');
console.log('ok 1: a revisão por outra pessoa guarda a redação anterior');

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (e) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, e, 'segredo123');
    }, dra.email);
    await page.goto(`${SITE}/ProcessoEletronico?org=org1&p=p1`);
    await page.getByRole('button', { name: /Versões/ }).first().click({ timeout: 90000 });
    await page.getByRole('button', { name: /Ver o que mudou da redação original para a redação atual/ }).click();
    const caixa = page.locator('[data-comparacao]');
    await caixa.waitFor({ timeout: 30000 });
    await page.getByText('4 palavras entraram e 1 saiu.').waitFor();
    assert.deepEqual(await caixa.locator('del').allTextContents(), ['[saiu: réu]']);
    const entrou = (await caixa.locator('ins').allTextContents()).join(' ');
    assert.ok(/investigado/.test(entrou) && /30 dias/.test(entrou), entrou);
    assert.ok(await caixa.getByText('· · · trecho sem mudança · · ·').count() >= 1, 'o trecho longo igual fica encurtado');
    console.log('ok 2: na tela, o que entrou e o que saiu, com a contagem e o trecho igual encurtado');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/comparar-redacoes-pc.png` });

    await page.getByLabel('Só os trechos com mudança').click();
    assert.equal(await caixa.getByText('· · · trecho sem mudança · · ·').count(), 0, 'com o texto inteiro, nada é omitido');
    console.log('ok 3: desligar "Só os trechos com mudança" mostra o texto inteiro');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sem rolagem lateral no celular');
    await page.screenshot({ path: `${SHOTS}/comparar-redacoes-celular.png` });
    console.log('ok 4: no celular, sem rolagem lateral');
} finally {
    await browser.close();
}
process.exit(0);
