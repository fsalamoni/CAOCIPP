// E2E dos erros e da rapidez das telas (telaRegistro) nos emuladores, com o site em modo dev e o relato ligado:
//   VITE_RELATAR_TELA=true sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-tela-registro.mjs"
// Confere: sem conta é recusado; o mesmo erro de 1 e 2 pessoas fica baixo e na 3ª vira médio; e-mail e números
// saem mascarados; um erro solto no navegador vira ocorrência; as medidas somam por página e aparelho e aparecem
// no Diagnóstico e saúde. Capturas em E2E_SHOTS (padrão: /tmp).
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
for (const e of ['a@teste.dev', 'b@teste.dev', 'c@teste.dev']) await criar(e);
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
const chamar = (tok, data) => fetch(`${FN}/telaRegistro`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify({ data }),
}).then(async (r) => ({ status: r.status, corpo: await r.json().catch(() => null) }));

// 1) Sem conta, recusado.
assert.equal((await chamar(null, { action: 'erro', mensagem: 'x' })).status, 401);
console.log('ok 1: sem conta é recusado');

// 2) O mesmo erro em 3 pessoas: baixa, baixa, média. E-mail e números mascarados.
const erro = { action: 'erro', origem: 'tela', mensagem: 'Falhou para fulano@mp.rs.gov.br no item 5001234', pilha: 'TypeError: x\n    at Ab (http://localhost:5173/src/pages/ProcessoEletronico.jsx:12:3)', pagina: '/ProcessoEletronico?id=123', navegador: 'Chrome 131 · Windows', versao: 'abc1234' };
const tokens = { a: await token('a@teste.dev'), b: await token('b@teste.dev'), c: await token('c@teste.dev') };
assert.equal((await chamar(tokens.a, erro)).status, 200);
assert.equal((await chamar(tokens.a, erro)).status, 200);
let ocs = (await db.collection('platformOcorrencias').where('categoria', '==', 'tela').get()).docs.map((d) => d.data());
assert.equal(ocs.length, 1);
assert.equal(ocs[0].gravidade, 'baixa');
assert.equal(ocs[0].contagem, 2);
assert.equal(ocs[0].titulo, 'Erro na tela ProcessoEletronico: Falhou para [e-mail] no item #');
assert.ok(!/fulano|5001234|id=123/.test(`${ocs[0].titulo} ${ocs[0].detalhe}`), 'nada do texto original');
await chamar(tokens.b, erro);
ocs = (await db.collection('platformOcorrencias').where('categoria', '==', 'tela').get()).docs.map((d) => d.data());
assert.equal(ocs[0].gravidade, 'baixa', '2 pessoas: ainda baixa');
await chamar(tokens.c, erro);
ocs = (await db.collection('platformOcorrencias').where('categoria', '==', 'tela').get()).docs.map((d) => d.data());
assert.equal(ocs[0].gravidade, 'media', '3 pessoas: média');
assert.match(ocs[0].detalhe, /Pessoas diferentes com este erro: 3/);
assert.match(ocs[0].detalhe, /\/src\/pages\/ProcessoEletronico\.jsx:12:3/);
console.log('ok 2: mesmo erro em 3 pessoas sobe de baixa para média, sem dado pessoal');

// 3) Medidas: só as válidas, somadas por página e aparelho.
const med = (largura, lcp) => chamar(tokens.a, { action: 'desempenho', pagina: '/Inicio', largura, medidas: [{ nome: 'LCP', valor: lcp, nota: lcp <= 2500 ? 'good' : 'poor' }, { nome: 'CLS', valor: 0.02, nota: 'good' }, { nome: 'XYZ', valor: 1 }] });
await med(1366, 1800);
await med(1920, 5200);
await med(390, 3000);
const hoje = (await db.collection('platformDesempenho').get()).docs[0].data();
assert.deepEqual(hoje.paginas.Inicio.pc.LCP, { n: 2, soma: 7000, bom: 1, ruim: 1 });
assert.equal(hoje.paginas.Inicio.celular.LCP.n, 1);
assert.equal(hoje.paginas.Inicio.pc.XYZ, undefined);
console.log('ok 3: medidas somam por página e aparelho, as inválidas ficam de fora');

// 4) Tela: erro solto no navegador vira ocorrência; Diagnóstico mostra a rapidez.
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
    await p.goto(`${SITE}/Admin?secao=health`);
    await p.getByText('Rapidez das telas nos últimos 7 dias').waitFor({ timeout: 60000 });
    await p.evaluate(() => { setTimeout(() => { throw new Error('Erro solto do e2e 987654'); }, 0); });
    let solto = null;
    for (let i = 0; i < 40 && !solto; i++) {
        await new Promise((r) => setTimeout(r, 500));
        solto = (await db.collection('platformOcorrencias').where('categoria', '==', 'tela').get()).docs.map((d) => d.data()).find((o) => /Erro solto do e2e #/.test(o.titulo));
    }
    assert.ok(solto, 'erro solto no navegador vira ocorrência');
    assert.equal(solto.titulo, 'Erro na tela Admin: Erro solto do e2e #');
    assert.match(solto.detalhe, /erro sem tratamento/);
    console.log('ok 4: erro solto no navegador vira ocorrência com a página');

    await p.reload();
    const tabela = p.getByRole('table', { name: /Rapidez de cada página/ });
    await tabela.waitFor({ timeout: 60000 });
    await tabela.getByRole('row', { name: /Inicio Computador/ }).getByText('3,5 s').waitFor();
    await p.getByText(/erros? de tela abertos?/).waitFor();
    await p.getByRole('heading', { name: 'Rapidez das telas nos últimos 7 dias' }).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/diagnostico-rapidez-pc.png`, fullPage: true });
    console.log('ok 5: Diagnóstico mostra a rapidez por página e os erros de tela abertos');

    await p.goto(`${SITE}/Admin?secao=ocorrencias`);
    await p.getByText('Erro na tela ProcessoEletronico').waitFor({ timeout: 60000 });
    await p.getByText(/^Erro de tela · /).first().waitFor();
    await p.screenshot({ path: `${SHOTS}/ocorrencias-tela-pc.png`, fullPage: true });
    console.log('ok 6: Ocorrências mostra os erros de tela com a categoria');
} finally {
    await browser.close();
}
console.log('e2e-tela-registro: tudo certo');
process.exit(0);
