// E2E do CNPJ que preenche a razão social (BrasilAPI), nos emuladores (auth, firestore, functions), com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-cnpj.mjs"
// A BrasilAPI é simulada pelo Playwright (page.route): nada sai para a internet.
// Confere, no "Novo processo": CNPJ válido com o nome vazio preenche o nome; empresa baixada avisa;
// nome já digitado não é trocado; CPF não é consultado.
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

const uid = (await admin.auth().createUser({ email: 'ana@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Ana' })).uid;
await db.doc(`users/${uid}`).set({ email: 'ana@teste.dev', full_name: 'Ana Assessora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Ana Assessora', joined_at: agora });
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria', sigla: 'PJ', tipo: 'secretaria', ativa: true, lotacoes: [{ uid, gestor: true }], membros_uids: [uid] });
await db.doc('secRitos/r1').set({ organization_id: 'org1', nome: 'Rito simples', ativo: true, versao: 1, fases: [{ id: 'f1', nome: 'Análise', unidade_id: 'u1', acoes: [] }] });
await db.doc('secTipos/t1').set({ organization_id: 'org1', nome: 'Procedimento administrativo', sigla: 'PA', rito_id: 'r1', ativo: true, versao: 1, unidade_inicial: 'u1' });

const RESPOSTAS = {
    '11222333000181': { razao_social: 'CONSTRUTORA EXEMPLO LTDA', descricao_situacao_cadastral: 'ATIVA', municipio: 'PORTO ALEGRE', uf: 'RS' },
    '11444777000161': { razao_social: 'EMPRESA BAIXADA SA', descricao_situacao_cadastral: 'BAIXADA', municipio: 'CANOAS', uf: 'RS' },
};
const consultas = [];

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page.route('https://brasilapi.com.br/api/cnpj/v1/*', (rota) => {
        const d = rota.request().url().split('/').pop();
        consultas.push(d);
        const r = RESPOSTAS[d];
        return rota.fulfill(r ? { status: 200, json: r, headers: { 'access-control-allow-origin': '*' } } : { status: 404, json: { message: 'não encontrado' }, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
    await page.getByRole('button', { name: 'Novo processo' }).first().click({ timeout: 90000 });
    const dlg = page.getByRole('dialog');
    const tipo = dlg.locator('select:has(option[value="t1"])').first();
    if (await tipo.count()) await tipo.selectOption('t1');
    const nome = (i) => dlg.getByLabel('Nome da parte').nth(i);
    const doc = (i) => dlg.getByLabel('CPF ou CNPJ').nth(i);
    const adicionar = () => dlg.getByRole('button', { name: 'Adicionar', exact: true }).click();

    // 1) CNPJ válido, nome vazio: o nome vem da Receita.
    await adicionar();
    await doc(0).fill('11.222.333/0001-81');
    await doc(0).blur();
    await page.waitForFunction(() => document.querySelector('[aria-label="Nome da parte"]')?.value === 'CONSTRUTORA EXEMPLO LTDA', null, { timeout: 10000 });
    console.log('ok 1: CNPJ válido com o nome vazio preenche a razão social');

    // 2) Empresa baixada: preenche e avisa.
    await adicionar();
    await doc(1).fill('11444777000161');
    await doc(1).blur();
    await page.getByText(/EMPRESA BAIXADA SA: situação na Receita baixada/).waitFor({ timeout: 10000 });
    assert.equal(await nome(1).inputValue(), 'EMPRESA BAIXADA SA');
    console.log('ok 2: empresa baixada preenche o nome e mostra o aviso');

    // 3) Nome já digitado fica; CPF não é consultado.
    await adicionar();
    await nome(2).fill('Nome que eu escolhi');
    await doc(2).fill('11222333000181');
    await doc(2).blur();
    await adicionar();
    await doc(3).fill('529.982.247-25');
    await doc(3).blur();
    await page.waitForTimeout(1000);
    assert.equal(await nome(2).inputValue(), 'Nome que eu escolhi');
    assert.equal(await nome(3).inputValue(), '');
    assert.deepEqual(consultas, ['11222333000181', '11444777000161'], 'o CNPJ repetido vem do cache e o CPF não sai');
    await page.screenshot({ path: `${SHOTS}/cnpj-partes.png` });
    console.log('ok 3: o nome digitado não é trocado; CPF não vai à BrasilAPI');
} finally {
    await browser.close();
}
process.exit(0);
