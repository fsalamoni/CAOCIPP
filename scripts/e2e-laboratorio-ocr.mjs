// E2E do e-mail no acervo, do Markdown com metadados e do OCR local do Conector de PC (docs/LABORATORIO.md, 6.77).
//   node tools/conector-pc/build.mjs
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-ocr.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). O Conector de PC roda de verdade sobre uma pasta temporária; o
// leitor de imagens é um `tesseract` de mentira posto no PATH (o conector não instala nada: usa o que o computador tem).
// Confere: .eml entra com cabeçalho, corpo e nome do anexo, e arquivo que não é e-mail é recusado; o Markdown baixado
// leva os metadados; sem a opção, imagem e PDF digitalizado entram só pelo nome; ligada, o conector relê só esses, com
// OCR, sem IA; o que o leitor não lê fica marcado e não é tentado de novo; computador sem leitor avisa na tela; OCR
// declarado para pasta que não o pediu é ignorado.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, readFile, chmod } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');
const run = promisify(execFile);

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const pa = (action, extra) => chamar('laboratorioPastas')(action, { organizationId: 'org1', ...extra });
const au = (action, extra) => chamar('laboratorioAutomacoes')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const itensDa = async (regra) => (await db.collection('labDocs').where('pasta.regra_id', '==', regra).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
const porRel = (itens, rel) => itens.find((x) => x.pasta.rel === rel);

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${user.uid}`).set({ active: true });
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true, theme_switcher: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });

// 1) E-mail enviado ao acervo: cabeçalho, corpo e nome do anexo; os campos por regra saem do texto.
const EML = [
    'From: =?utf-8?B?TWFyaWEgSm9zw6k=?= <maria@exemplo.org.br>', 'To: Promotoria <promotoria@exemplo.org.br>',
    'Subject: =?iso-8859-1?Q?Of=EDcio_n=BA_15/2024_-_transporte_escolar?=', 'Date: Tue, 12 Mar 2024 14:30:00 -0300',
    'Content-Type: multipart/mixed; boundary="lim"', '', '--lim', 'Content-Type: text/plain; charset=utf-8', '',
    'Senhor Promotor, segue o ofício sobre o transporte escolar, processo 0000001-83.2024.8.21.0001.',
    '--lim', 'Content-Type: application/pdf', 'Content-Disposition: attachment; filename="anexo-do-oficio.pdf"', 'Content-Transfer-Encoding: base64', '', 'JVBERi0xLjQK', '--lim--', '',
].join('\r\n');
let r = await ac('enviar', { base64: Buffer.from(EML, 'utf8').toString('base64'), mime: 'message/rfc822', nome_arquivo: 'oficio 15.eml' });
const idEmail = r.criados[0].id;
let doc = (await db.doc(`labDocs/${idEmail}`).get()).data();
assert.match(doc.inicio, /^Ofício nº 15\/2024 - transporte escolar\n\nDe: Maria José <maria@exemplo\.org\.br>/);
assert.match(doc.inicio, /Anexos: anexo-do-oficio\.pdf/);
assert.doesNotMatch(doc.inicio, /JVBERi0/, 'o conteúdo do anexo não entra');
assert.deepEqual([doc.campos.tipo_documento, doc.campos.numero, doc.campos.processos], ['Ofício', '15/2024', ['0000001-83.2024.8.21.0001']]);
await recusa(ac('enviar', { base64: Buffer.from([0, 1, 2, 0, 0]).toString('base64'), mime: 'message/rfc822', nome_arquivo: 'falso.eml' }), /não confere/);
await recusa(ac('enviar', { base64: Buffer.from('texto qualquer').toString('base64'), mime: 'application/vnd.ms-outlook', nome_arquivo: 'falso.msg' }), /não confere/);
// O Markdown baixado leva os metadados; o texto mostrado na tela não muda.
const md = Buffer.from((await ac('baixar', { id: idEmail, formato: 'markdown' })).base64, 'base64').toString('utf8');
assert.match(md, /^---\ntitulo: "oficio 15"\narquivo: "oficio 15\.eml"\ntipo: "Ofício"\nnumero: "15\/2024"\ndata: "2024-03-12"\nprocessos: \["0000001-83\.2024\.8\.21\.0001"\]\n---\n\n# Ofício nº 15\/2024/);
assert.doesNotMatch((await ac('texto', { id: idEmail, formato: 'markdown' })).conteudo, /^---/);

// 2) Pasta da rede com imagem, PDF digitalizado (sem camada de texto), texto e e-mail.
const { PDFDocument } = req('pdf-lib');
const dir = await mkdtemp(path.join(os.tmpdir(), 'pasta-ocr-'));
const rede = path.join(dir, 'acervo');
const bin = path.join(dir, 'bin');
await mkdir(rede, { recursive: true });
await mkdir(bin);
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const pdfVazio = await PDFDocument.create(); pdfVazio.addPage(); pdfVazio.addPage();
await writeFile(path.join(rede, 'oficio-digitalizado.png'), PNG);
await writeFile(path.join(rede, 'parecer-digitalizado.pdf'), await pdfVazio.save());
await writeFile(path.join(rede, 'ruim.png'), PNG);
await writeFile(path.join(rede, 'nota.txt'), 'Nota simples sobre diárias de viagem.');
await writeFile(path.join(rede, 'mensagem.eml'), EML);
// Leitor de mentira: `tesseract` lê qualquer imagem (menos a "ruim") e `pdftoppm` desenha duas páginas.
await writeFile(path.join(bin, 'tesseract'), '#!/bin/sh\nif [ "$1" = "--list-langs" ]; then echo "List of available languages (2):"; echo eng; echo por; exit 0; fi\ncase "$1" in *ruim*) echo "imagem ilegivel" >&2; exit 1;; esac\n[ "$4" = "por" ] || exit 3\nprintf \'MINISTERIO PUBLICO\\nOficio n 22/2023\\nCanoas, 5 de maio de 2023.\\nTexto lido de %s\\n\' "$(basename "$1")"\n');
await writeFile(path.join(bin, 'pdftoppm'), '#!/bin/sh\nfor a; do p=$a; done\n: > "$p-capa.png"\n: > "$p-fim.png"\n');
await chmod(path.join(bin, 'tesseract'), 0o755);
await chmod(path.join(bin, 'pdftoppm'), 0o755);

await au('pc_config', { ligado: true });
const CONECTOR = new URL('../public/laboratorio/conector-pc.mjs', import.meta.url).pathname;
const cfgPC = path.join(dir, 'cfg', 'config.json');
const conector = (env, ...a) => run(process.execPath, [CONECTOR, ...a, '--config', cfgPC], { timeout: 120_000, env: { ...process.env, ...env } }).then((x) => x.stdout + x.stderr, (x) => `${x.stdout}${x.stderr}[saiu ${x.code}]`);
const COM = { PATH: `${bin}:${process.env.PATH}`, SIGO_OCR: '' };
const SEM = { SIGO_OCR: 'nenhum' };
const cod = await au('pc_codigo');
assert.match(await conector(SEM, 'parear', cod.codigo, '--servidor', cod.endereco, '--nome', 'Servidor de arquivos'), /Pareado/);
const { dispositivo, token } = JSON.parse(await readFile(cfgPC, 'utf8'));
assert.equal((await db.doc(`labDispositivos/${dispositivo}`).get()).data().versao, '1.8.0');
const regra = { nome: 'Digitalizados', dispositivo_id: dispositivo, caminho: rede };
const { id: R } = await pa('salvar', { regra });
await conector(SEM, 'pastas', 'adicionar', rede);

// 3) Sem a opção: o leitor existe no computador, mas não é usado. Imagem e PDF digitalizado entram só pelo nome.
let saida = await conector(COM, 'acervo');
assert.match(saida, /5 arquivo\(s\), 5 novo\(s\) ou mudado\(s\)/, saida);
let itens = await itensDa(R);
assert.deepEqual(itens.filter((x) => x.sem_texto).map((x) => x.pasta.rel).sort(), ['oficio-digitalizado.png', 'parecer-digitalizado.pdf', 'ruim.png']);
assert.ok(itens.every((x) => !x.arquivo.ocr));
assert.match(porRel(itens, 'mensagem.eml').inicio, /^Ofício nº 15\/2024 - transporte escolar/, 'e-mail lido no próprio computador');
const geracao = (await db.doc(`labPastas/${R}`).get()).data().geracao;

// 4) Opção ligada: a geração muda e o conector relê só o que ficou sem texto, agora com o leitor do computador.
await pa('salvar', { id: R, regra: { ...regra, ocr_local: true } });
assert.equal((await db.doc(`labPastas/${R}`).get()).data().geracao, geracao + 1);
saida = await conector(COM, 'acervo');
assert.match(saida, /5 arquivo\(s\), 3 novo\(s\) ou mudado\(s\)/, saida);
itens = await itensDa(R);
const img = porRel(itens, 'oficio-digitalizado.png');
assert.equal(img.sem_texto, false);
assert.match(img.inicio, /Oficio n 22\/2023 Canoas, 5 de maio de 2023\.\n\nTexto lido de oficio-digitalizado\.png/, 'as linhas do leitor viram parágrafos, como no PDF');
assert.deepEqual([img.arquivo.ocr.motor, img.arquivo.ocr.paginas, img.arquivo.original_path], ['tesseract', 1, null], 'lido no computador; o original não sobe');
assert.match(img.arquivo.aviso, /lido por OCR no computador/);
assert.equal(img.campos.data, '2023-05-05', 'os campos por regra saem do texto lido');
const pdf = porRel(itens, 'parecer-digitalizado.pdf');
assert.deepEqual([pdf.sem_texto, pdf.arquivo.ocr.motor, pdf.arquivo.ocr.paginas, pdf.arquivo.paginas], [false, 'tesseract', 2, 2]);
const ruim = porRel(itens, 'ruim.png');
assert.deepEqual([ruim.sem_texto, ruim.arquivo.ocr.falhou], [true, true]);
assert.match(ruim.arquivo.aviso, /leitor de imagens \(Tesseract\) falhou/);
let sit = (await db.doc(`labPastas/${R}`).get()).data().situacao.ultima;
assert.deepEqual([sit.ocr_varredura, sit.ocr_sem_leitor, sit.sem_texto_varredura], [2, false, 1]);
assert.equal((await db.collection('labUso').where('organization_id', '==', 'org1').get()).size, 0, 'nenhuma chamada de IA');
// De novo: nada a mandar; o que o leitor não leu não volta à fila.
saida = await conector(COM, 'acervo');
assert.match(saida, /5 arquivo\(s\), 0 novo\(s\) ou mudado\(s\)/, saida);
await rmCache();
saida = await conector(COM, 'acervo');
assert.match(saida, /0 novo\(s\) ou mudado\(s\)/, `sem a lista local, a do SIGO não devolve o que já foi tentado: ${saida}`);

// 5) Computador sem leitor: o arquivo novo entra só pelo nome e a tela avisa.
await writeFile(path.join(rede, 'outra.png'), PNG);
saida = await conector(SEM, 'acervo');
assert.match(saida, /não tem leitor de imagens/);
sit = (await db.doc(`labPastas/${R}`).get()).data().situacao.ultima;
assert.deepEqual([sit.ocr_varredura, sit.ocr_sem_leitor], [0, true]);
assert.equal(porRel(await itensDa(R), 'outra.png').sem_texto, true);

// 6) Dado de fora: OCR declarado com leitor desconhecido, ou para pasta que não pediu OCR, não é gravado.
const pc = (data) => fetch(cod.endereco, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }).then((x) => x.json());
const texto = { versao: 2, paginas: [{ blocos: [{ t: 'p', texto: 'Texto mandado pelo computador.' }] }] };
await pc({ action: 'acervo_enviar', dispositivo, token, pasta: R, itens: [{ rel: 'forjado.png', ass: 'a', texto, ocr: { motor: 'outro', paginas: 9 } }] });
assert.equal(porRel(await itensDa(R), 'forjado.png').arquivo.ocr, null);
await pa('salvar', { id: R, regra: { ...regra, ocr_local: false } });
await pc({ action: 'acervo_enviar', dispositivo, token, pasta: R, itens: [{ rel: 'forjado2.png', ass: 'a', texto, ocr: { motor: 'tesseract', paginas: 1 } }] });
assert.equal(porRel(await itensDa(R), 'forjado2.png').arquivo.ocr, null);
await pa('salvar', { id: R, regra: { ...regra, ocr_local: true } });

// 7) Tela: a opção na pasta, o resumo da leitura e o aviso de computador sem leitor.
async function rmCache() { const { rm } = await import('node:fs/promises'); await rm(path.join(dir, 'cfg', `acervo-${R}.json`), { force: true }); }
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonteJs = await (await fetch('/src/config/firebase.js')).text();
        const u = fonteJs.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=pastas`);
    await page.getByText('Digitalizados').first().waitFor();
    await page.getByText(/OCR no computador/).first().waitFor();
    await page.locator('[data-ocr-sem-leitor]').waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/laboratorio-ocr-pasta.png`, fullPage: true });
    await page.getByRole('button', { name: /Editar/ }).first().click();
    await page.locator('#pasta-ocr-local').waitFor();
    assert.equal(await page.locator('#pasta-ocr-local').getAttribute('aria-checked'), 'true');
    await page.locator('#pasta-ocr-local').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/laboratorio-ocr-opcao.png` });
} finally { await browser.close(); }

console.log('OK: e-mail no acervo, Markdown com metadados e OCR local do conector (6.77)');
process.exit(0);
