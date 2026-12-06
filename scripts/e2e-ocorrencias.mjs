// E2E das Ocorrências da plataforma nos emuladores (auth, firestore, functions), com o site em modo dev:
//   VITE_USE_EMULATORS=true VITE_FIREBASE_PROJECT_ID=demo-sigo (e as outras VITE_FIREBASE_* com valores demo) npx vite --port 5173 &
//   (sem o projeto demo-sigo o site fala com outro projeto nos emuladores e a tela fica sem dados)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-ocorrencias.mjs"
// Confere: conta comum chamando o painel da plataforma soma numa ocorrência média que vira alta na
// 10ª vez na mesma hora (e avisa no sino do super-admin); o aviso de teste chega no sino; a tela
// mostra as ocorrências por gravidade e resolve com nota. Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const PROJ = 'demo-sigo';
const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const FN = `http://127.0.0.1:5001/${PROJ}/southamerica-east1`;
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();

const criar = async (email) => (await admin.auth().createUser({ email, password: 'segredo123', emailVerified: true, displayName: email.split('@')[0] })).uid;
const adminUid = await criar('super@teste.dev');
const comumUid = await criar('comum@teste.dev');
await db.doc(`platformAdmins/${adminUid}`).set({ active: true, email: 'super@teste.dev' });
await admin.auth().setCustomUserClaims(adminUid, { platformAdmin: true });
await db.doc(`users/${adminUid}`).set({ email: 'super@teste.dev', full_name: 'Super Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });

async function token(email) {
    const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=x`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'segredo123', returnSecureToken: true }),
    }).then((x) => x.json());
    return r.idToken;
}
const chamar = (tok, nome, data) => fetch(`${FN}/${nome}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` }, body: JSON.stringify({ data }),
}).then(async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) }));

const sinosDoAdmin = async () => (await db.collection('notifications').where('user_id', '==', adminUid).get()).docs.map((d) => d.data());

// 1) Conta comum batendo no painel da plataforma: média, que acumula.
const tComum = await token('comum@teste.dev');
for (let i = 0; i < 9; i++) assert.equal((await chamar(tComum, 'platformOcorrencias', { action: 'listar' })).status, 403);
let oc = (await db.doc(`platformOcorrencias/seguranca:painel-negado:${comumUid}`).get()).data();
assert.equal(oc.gravidade, 'media');
assert.equal(oc.contagem, 9);
assert.equal((await sinosDoAdmin()).length, 0, 'média isolada não avisa');
console.log('ok 1: 9 negativas na mesma hora = 1 ocorrência média, sem aviso');

await chamar(tComum, 'platformOcorrencias', { action: 'listar' });
oc = (await db.doc(`platformOcorrencias/seguranca:painel-negado:${comumUid}`).get()).data();
assert.equal(oc.gravidade, 'alta');
assert.equal(oc.gravidade_original, 'media');
let sinos = await sinosDoAdmin();
assert.equal(sinos.length, 1, 'a 10ª vira alta e avisa');
assert.equal(sinos[0].entity_type, 'plataforma_ocorrencia');
console.log('ok 2: a 10ª negativa sobe para alta e avisa no sino');

// 2) Aviso de teste pelo super-admin.
const tAdmin = await token('super@teste.dev');
assert.equal((await chamar(tAdmin, 'platformOcorrencias', { action: 'testar' })).status, 200);
sinos = await sinosDoAdmin();
assert.equal(sinos.length, 2);
console.log('ok 3: aviso de teste chega no sino');

// Uma média solta e uma rotina que falhou, para a tela ter de tudo.
await db.doc('platformOcorrencias/custos:leituras').set({
    chave: 'custos:leituras', categoria: 'custos', gravidade: 'media', gravidade_original: 'media', status: 'aberta', contagem: 3,
    titulo: 'Leituras do banco nas últimas 24 h: 71.240', detalhe: 'Degraus: franquia 50.000, alta 250.000, crítica 1.000.000. Inclui os outros apps do projeto.',
    primeira_em: admin.firestore.Timestamp.fromMillis(Date.now() - 3 * 3600000), ultima_em: admin.firestore.Timestamp.now(), avisada: false, janela: [],
});

// 3) Tela.
async function entrar(page, email) {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async ([e]) => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(url);
        await signInWithEmailAndPassword(cfg.auth, e, 'segredo123');
    }, [email]);
}
const browser = await chromium.launch();
try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await entrar(p, 'super@teste.dev');
    await p.goto(`${SITE}/Admin?secao=ocorrencias`);
    await p.getByText('Aviso de teste pedido').waitFor({ timeout: 60000 })
        .catch(async (e) => { await p.screenshot({ path: `${SHOTS}/ocorrencias-falha.png` }); throw e; });
    await p.getByText('Acesso negado ao painel da plataforma').waitFor();
    await p.getByText('subiu de média por repetição').waitFor();
    await p.screenshot({ path: `${SHOTS}/ocorrencias-pc.png`, fullPage: true });
    console.log('ok 4: a tela lista as ocorrências por gravidade');

    const linha = p.locator('li', { hasText: 'Aviso de teste pedido' });
    await linha.getByRole('button', { name: 'Resolvida' }).click();
    await linha.getByLabel('O que foi feito (opcional)').fill('Aviso conferido no sino.');
    await linha.getByRole('button', { name: 'Confirmar' }).click();
    await p.getByText('Ocorrência resolvida.').waitFor();
    const teste = (await db.collection('platformOcorrencias').where('categoria', '==', 'teste').get()).docs[0].data();
    assert.equal(teste.status, 'resolvida');
    assert.equal(teste.nota, 'Aviso conferido no sino.');
    console.log('ok 5: resolver com nota grava quem e o que foi feito');

    const cel = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
    const m = await cel.newPage();
    await entrar(m, 'super@teste.dev');
    await m.goto(`${SITE}/Admin?secao=ocorrencias`);
    await m.getByText('Acesso negado ao painel da plataforma').waitFor({ timeout: 60000 });
    const largura = await m.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largura <= 390, `sem rolagem lateral no celular (${largura})`);
    await m.screenshot({ path: `${SHOTS}/ocorrencias-celular.png`, fullPage: true });
    console.log('ok 6: celular sem rolagem lateral');
} finally {
    await browser.close();
}
console.log('e2e-ocorrencias: tudo certo');
process.exit(0);
