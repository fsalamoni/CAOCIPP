// E2E da tarja em PDF antes do envio, nos emuladores (auth, firestore, functions, storage), com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-tarja.mjs"
// Confere: no "Novo documento", um PDF ganha "Tarjar trechos"; arrastar sobre o CPF cria a tarja; a cópia tarjada
// substitui o arquivo; o que chega ao processo não tem mais o texto (nem escondido) e mantém o número de páginas;
// "Desfazer" volta ao original.
import { createRequire } from 'module';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { PDFDocument, StandardFonts } = req('pdf-lib');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const agora = new Date().toISOString();

const uid = (await admin.auth().createUser({ email: 'ana@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Ana' })).uid;
await db.doc(`users/${uid}`).set({ email: 'ana@teste.dev', full_name: 'Ana Assessora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Ana Assessora', joined_at: agora });
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria', sigla: 'PJ', tipo: 'secretaria', ativa: true, lotacoes: [{ uid, gestor: true }], membros_uids: [uid] });
await db.doc('secRitos/r1').set({ organization_id: 'org1', nome: 'Rito simples', ativo: true, versao: 1, fases: [{ id: 'f1', nome: 'Única', unidade_id: 'u1', acoes: [] }] });
await db.doc('secTipos/t1').set({ organization_id: 'org1', nome: 'Ofício avulso', sigla: 'OF', rito_id: 'r1', ativo: true, versao: 1, unidade_inicial: 'u1' });

// PDF de 2 páginas: o CPF no alto da primeira; a segunda só com texto comum.
const pdf = await PDFDocument.create();
const fonte = await pdf.embedFont(StandardFonts.Helvetica);
const p1 = pdf.addPage([595, 842]);
p1.drawText('CPF 123.456.789-00 SEGREDO', { x: 50, y: 780, size: 20, font: fonte });
p1.drawText('Texto que fica', { x: 50, y: 400, size: 14, font: fonte });
pdf.addPage([595, 842]).drawText('Pagina dois', { x: 50, y: 400, size: 14, font: fonte });
const original = Buffer.from(await pdf.save());

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonteJs = await (await fetch('/src/config/firebase.js')).text();
        const u = fonteJs.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
    // O processo é autuado pela própria função (já logado na tela) e aberto.
    const procId = await page.evaluate(async () => {
        const s = await import('/src/services/secretariaService.js');
        const r = await s.secProcesso('org1', 'autuar', { tipo_id: 't1', rito_id: 'r1', unidade_id: 'u1', assunto: 'Teste da tarja', partes: [] });
        return r.id;
    });
    await page.goto(`${SITE}/ProcessoEletronico?org=org1&p=${procId}`);
    await page.getByRole('button', { name: /Novo documento/ }).first().click({ timeout: 90000 });
    await page.locator('#novo-arquivo').setInputFiles({ name: 'oficio.pdf', mimeType: 'application/pdf', buffer: original });
    await page.getByRole('button', { name: 'Tarjar trechos' }).click();
    const tarjar = page.getByRole('dialog', { name: 'Tarjar trechos' });
    const area = tarjar.locator('canvas').first();
    await area.waitFor({ timeout: 30000 });
    await page.waitForTimeout(1500);
    const b = await area.boundingBox();
    await page.mouse.move(b.x + b.width * 0.05, b.y + b.height * 0.03);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.08, { steps: 5 });
    await page.mouse.move(b.x + b.width * 0.9, b.y + b.height * 0.12, { steps: 5 });
    await page.mouse.up();
    await tarjar.getByText('1 tarja em 1 página').waitFor();
    await page.screenshot({ path: `${SHOTS}/tarja-editor.png` });
    console.log('ok 1: arrastar sobre o CPF cria a tarja');

    await tarjar.getByRole('button', { name: 'Usar a cópia tarjada' }).click();
    await page.getByText(/Tarjado \(1 tarja em 1 página\)/).waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Desfazer' }).click();
    await page.getByRole('button', { name: 'Tarjar trechos' }).waitFor();
    await page.getByRole('button', { name: 'Tarjar trechos' }).click();
    const b2 = await tarjar.locator('canvas').first().boundingBox();
    await page.waitForTimeout(1500);
    await page.mouse.move(b2.x + b2.width * 0.05, b2.y + b2.height * 0.03);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.width * 0.9, b2.y + b2.height * 0.12, { steps: 8 });
    await page.mouse.up();
    await tarjar.getByRole('button', { name: 'Usar a cópia tarjada' }).click();
    await page.getByText(/Tarjado \(1 tarja em 1 página\)/).waitFor({ timeout: 60000 });
    console.log('ok 2: "Desfazer" volta ao original e dá para tarjar de novo');

    await page.getByText('Deixar como minuta').first().click();
    await page.getByRole('button', { name: 'Deixar como minuta' }).click();
    await page.getByText('Arquivo enviado como minuta').first().waitFor({ timeout: 120000 });
    let d = null;
    for (let i = 0; i < 40 && !d; i++) {
        d = (await db.collection(`secProcessos/${procId}/documentos`).where('nome_arquivo', '==', 'oficio-tarjado.pdf').get()).docs[0]?.data();
        if (!d) await page.waitForTimeout(500);
    }
    assert.ok(d, 'chegou a cópia tarjada');
    let bytes = (await admin.storage().bucket().file(d.storage_path).download())[0];
    if (d.compactado) bytes = zlib.gunzipSync(bytes);
    const pdfjs = await import(new URL('../functions-v2/node_modules/pdfjs-dist/legacy/build/pdf.mjs', import.meta.url).href);
    const lido = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    assert.equal(lido.numPages, 2, 'mesmo número de páginas');
    let texto = '';
    for (let n = 1; n <= lido.numPages; n++) texto += (await (await lido.getPage(n)).getTextContent()).items.map((x) => x.str).join(' ');
    assert.ok(!/SEGREDO|123\.456/.test(texto), `texto sobrou: ${texto}`);
    assert.ok(!bytes.includes(Buffer.from('SEGREDO')), 'nem nos bytes');
    console.log('ok 3: no processo, só a cópia tarjada: 2 páginas, sem o CPF nem texto escondido');
} finally {
    await browser.close();
}
process.exit(0);
