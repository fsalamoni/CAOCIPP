// E2E de "Importar vários" (modelos em bloco) na configuração de Documentos, nos emuladores, com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-modelos-em-bloco.mjs"
// Confere: três ofícios parecidos e um arquivo de tipo não aceito; um modelo por arquivo (o recusado fica de fora);
// um modelo do que eles têm em comum, com campo renomeado, revisado no editor e salvo; quem não é gestor não lê arquivo.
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
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();

const pessoa = async (email, nome, role) => {
    const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' }, email);
    const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const { user } = await createUserWithEmailAndPassword(auth, email, 'segredo123');
    await db.doc(`users/${user.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role, active: true, user_name: nome, joined_at: new Date().toISOString() });
    const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
    return { uid: user.uid, cfg: (action, extra) => httpsCallable(fns, 'secretariaConfig')({ organizationId: 'org1', action, ...extra }).then((r) => r.data) };
};
const adm = await pessoa('admin@teste.dev', 'Flávia Coordenadora', 'creator');
const ana = await pessoa('ana@teste.dev', 'Ana Servidora', 'member');
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: adm.uid, secretariaConfig: { enabled: true } });

const oficio = (n, nome, mat, proc) => Buffer.from([
    `OFÍCIO Nº ${n}/2026`, '', `Ao Senhor ${nome}, matrícula ${mat}.`, '',
    `Comunico a decisão proferida no processo ${proc}/2026, para ciência e cumprimento no prazo de dez dias.`, '',
    `Atenciosamente, ${nome}.`,
].join('\n'), 'utf8');
const txt = (name, buffer) => ({ name, mimeType: 'text/plain', buffer });
const arquivos = [
    txt('oficio-joao.txt', oficio(12, 'João da Silva', 123, '0001')), txt('oficio-maria.txt', oficio(15, 'Maria de Souza Lima', 456, '0002')),
    txt('oficio-pedro.txt', oficio(20, 'Pedro Costa', 789, '0003')), { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('nao e modelo') },
];

// Quem não é gestor nem admin não lê arquivo como modelo (a regra de sempre da importação).
await assert.rejects(ana.cfg('importarModelo', { unidade_id: null, arquivo: { base64: arquivos[0].buffer.toString('base64'), mime: 'text/plain', nome: 'a.txt' } }));

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(c.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=secretaria&aba=documentos`);
    await page.getByRole('button', { name: 'Importar vários' }).first().click({ timeout: 90000 });
    const dlg = page.locator('[data-modelos-bloco]');
    await dlg.waitFor();
    await dlg.locator('#bloco-arquivos').setInputFiles(arquivos);
    const lista = dlg.locator('[data-bloco-lista]');
    await lista.getByText('Tipo não aceito').waitFor({ timeout: 120000 });
    await dlg.getByRole('button', { name: 'Criar 3 modelos' }).waitFor({ timeout: 120000 });
    await page.screenshot({ path: `${SHOTS}/modelos-bloco-lista.png` });

    // 1) O que eles têm em comum: campos com o valor de cada documento; um ganha nome e vai ao editor.
    await dlg.getByText('Um modelo do que eles têm em comum').click();
    const comum = dlg.locator('[data-bloco-comum]');
    await comum.getByText('4 campos encontrados').waitFor();
    const texto = await comum.innerText();
    assert.match(texto, /4 de 4 parágrafos existem em todos/);
    for (const v of ['Maria de Souza Lima', '456', '0003/2026', '15/2026']) assert.ok(texto.includes(v), `exemplo ${v}`);
    await comum.getByLabel('Nome do campo_2').fill('Nome do servidor');
    await comum.getByText('{{nome_do_servidor}}').waitFor();
    await comum.locator('#bloco-nome').fill('Ofício de ciência');
    await page.screenshot({ path: `${SHOTS}/modelos-bloco-comum.png` });
    await dlg.getByRole('button', { name: 'Revisar no editor' }).click();
    const ed = page.locator('.ProseMirror').filter({ hasText: 'Ao Senhor' }).first();
    await ed.waitFor({ timeout: 60000 });
    assert.match(await ed.innerText(), /Ao Senhor \{\{nome_do_servidor\}\}, matrícula \{\{campo_3\}\}\./);
    await page.screenshot({ path: `${SHOTS}/modelos-bloco-editor.png` });
    await page.getByRole('button', { name: 'Salvar', exact: true }).first().click();
    await page.getByText('Modelo salvo').first().waitFor({ timeout: 60000 });
    const modelos = async () => (await db.collection('secModelos').where('organization_id', '==', 'org1').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
    let salvos = await modelos();
    assert.deepEqual(salvos.map((m) => m.nome), ['Ofício de ciência']);
    assert.match(JSON.stringify((await adm.cfg('obterModelo', { id: salvos[0].id })).conteudo),/Atenciosamente, \{\{nome_do_servidor\}\}\./);
    console.log('ok 1: modelo do que os documentos têm em comum, revisado e salvo');

    // 2) Um modelo por arquivo: três criados, o arquivo recusado fica de fora.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=secretaria&aba=documentos`);
    await page.getByRole('button', { name: 'Importar vários' }).first().click({ timeout: 90000 });
    await dlg.locator('#bloco-arquivos').setInputFiles(arquivos);
    await dlg.getByRole('button', { name: 'Criar 3 modelos' }).click({ timeout: 120000 });
    await dlg.getByText('Modelo criado.').nth(2).waitFor({ timeout: 120000 });
    await dlg.getByRole('button', { name: 'Criar 0 modelos' }).waitFor();
    salvos = await modelos();
    assert.deepEqual(salvos.map((m) => m.nome).sort(), ['Ofício de ciência', 'oficio-joao', 'oficio-maria', 'oficio-pedro']);
    await dlg.getByRole('button', { name: 'Fechar' }).first().click();
    await page.getByText('oficio-pedro').first().waitFor({ timeout: 60000 });
    console.log('ok 2: um modelo por arquivo, com o arquivo recusado de fora');
} finally { await browser.close(); }
console.log('E2E modelos em bloco: ok');
process.exit(0);
