// E2E das pastas da rede no acervo (docs/LABORATORIO.md, seção 6.46), nos emuladores e na tela.
//   node tools/conector-pc/build.mjs   (empacota o conector em public/laboratorio/conector-pc.mjs)
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-pastas.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). O Conector de PC roda de verdade, sobre uma pasta temporária.
// Confere: só quem configura cuida das pastas; regra inválida recusada; a pasta precisa estar autorizada no computador;
// o conector extrai o texto de PDF, Word, planilha e texto no próprio computador (imagem entra só pelo nome; .exe,
// .env e temporário do Office ficam de fora); subpastas viram coleções; nada do original sobe; busca por palavras e
// por sentido; item da pasta não se edita e o "original" aponta o caminho; arquivo mudado é refeito, arquivo removido
// vai para a lixeira e volta se reaparecer; sem a lista local, nada é reenviado; pedido forjado (caminho com "..",
// pasta de outro computador, token errado) é recusado; mudar o acesso reaplica; desligar e excluir tiram do acervo; telas.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('firebase-admin');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');
const run = promisify(execFile);

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const { manterPastas } = req('./lib/laboratorio/pastas.js');
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const pa = (action, extra) => chamar('laboratorioPastas')(action, { organizationId: 'org1', ...extra });
const au = (action, extra) => chamar('laboratorioAutomacoes')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const itensDa = async (regra) => (await db.collection('labDocs').where('pasta.regra_id', '==', regra).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
const porRel = (itens, rel) => itens.find((x) => x.pasta.rel === rel);

// ---- Órgão, pessoas, Laboratório com Acervo e busca por sentido (provedor simulado).
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const pessoa = async (email, nome, extra) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123' });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', active: true, user_name: nome, joined_at: new Date().toISOString(), ...extra });
    return u.uid;
};
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${user.uid}`).set({ active: true });
await pessoa('leitor@teste.dev', 'Leitora do Acervo', { role: 'member', permissions: { laboratorio_usar: true } });
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true, theme_switcher: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'text-embedding-3-small', nome: 'Embedding pequeno', entrada: 0.02, capacidades: ['embedding'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
await ac('vetores_salvar', { modelo: { provedor: 'openai', modelo: 'text-embedding-3-small' }, peso_palavras: 1, peso_sentido: 1 });

// ---- A "pasta da rede": PDF, Word, planilha, texto, imagem e o que fica de fora.
const { PDFDocument, StandardFonts } = req('pdf-lib');
const JSZip = req('jszip');
const XLSX = req('xlsx');
const dir = await mkdtemp(path.join(os.tmpdir(), 'pasta-rede-'));
const rede = path.join(dir, 'acervo');
await mkdir(path.join(rede, 'Pareceres', '2024'), { recursive: true });
await mkdir(path.join(rede, 'Contratos'), { recursive: true });
const pdf = await PDFDocument.create();
const fonte = await pdf.embedFont(StandardFonts.Helvetica);
const pg = pdf.addPage();
pg.drawText('Parecer sobre licitacao de merenda escolar', { x: 50, y: 700, size: 14, font: fonte });
pg.drawText('Conclusao: o contrato pode ser prorrogado.', { x: 50, y: 650, size: 12, font: fonte });
await writeFile(path.join(rede, 'Pareceres', '2024', 'parecer-merenda.pdf'), await pdf.save());
const z = new JSZip();
z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
z.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Contrato de transporte escolar</w:t></w:r></w:p><w:p><w:r><w:t>Cláusula primeira: do objeto.</w:t></w:r></w:p></w:body></w:document>');
await writeFile(path.join(rede, 'Contratos', 'contrato-transporte.docx'), await z.generateAsync({ type: 'nodebuffer' }));
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Item', 'Valor'], ['Diárias', 1000]]), 'Planilha');
await writeFile(path.join(rede, 'Contratos', 'valores.xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
await writeFile(path.join(rede, 'nota.txt'), 'Nota simples sobre diárias de viagem.');
await writeFile(path.join(rede, 'foto.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
await writeFile(path.join(rede, 'programa.exe'), 'MZ');
await writeFile(path.join(rede, '.env'), 'SENHA=123');
await writeFile(path.join(rede, 'Contratos', '~$contrato-transporte.docx'), 'temp');

// 1) Só quem configura cuida das pastas.
await como('leitor@teste.dev');
await recusa(pa('estado'), /Configurar o Laboratório/);
await como('admin@teste.dev');
let est = await pa('estado');
assert.deepEqual([est.pastas, est.dispositivos, est.pc_ligado], [[], [], false]);

// 2) Computador pareado (o da pasta) e um segundo computador, que não lê a pasta.
await au('pc_config', { ligado: true });
const CONECTOR = new URL('../public/laboratorio/conector-pc.mjs', import.meta.url).pathname;
const cfgPC = path.join(dir, 'cfg', 'config.json');
const conector = (...a) => run(process.execPath, [CONECTOR, ...a, '--config', cfgPC], { timeout: 120_000 }).then((x) => x.stdout + x.stderr, (x) => `${x.stdout}${x.stderr}[saiu ${x.code}]`);
let cod = await au('pc_codigo');
assert.match(await conector('parear', cod.codigo, '--servidor', cod.endereco, '--nome', 'Servidor de arquivos'), /Pareado/);
const { dispositivo: disp1, token: token1 } = JSON.parse(await readFile(cfgPC, 'utf8'));
cod = await au('pc_codigo');
const outroPC = await (await fetch(cod.endereco, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { action: 'parear', codigo: cod.codigo, nome: 'Notebook' } }) })).json();
est = await pa('estado');
assert.deepEqual(est.dispositivos.map((d) => d.nome).sort(), ['Notebook', 'Servidor de arquivos']);
assert.ok(!JSON.stringify(est).includes('token'), 'sem token na tela');

// 3) Regra inválida; regra válida.
const regra = { nome: 'Acervo antigo', dispositivo_id: disp1, caminho: rede, etiquetas: ['rede'] };
await recusa(pa('salvar', { regra: { ...regra, caminho: 'acervo' } }), /caminho completo/);
await recusa(pa('salvar', { regra: { ...regra, dispositivo_id: 'naoexiste' } }), /Computador não encontrado/);
const { id: R } = await pa('salvar', { regra });
assert.equal((await db.doc(`labDispositivos/${disp1}`).get()).data().acervo_pedido_em > 0, true, 'o computador é avisado');
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PASTA_SALVA').get()).size, 1);

// 4) Sem autorizar a pasta no computador: a leitura para com o aviso de como autorizar.
let saida = await conector('acervo');
assert.match(saida, /Autorize a pasta neste computador/);
assert.match((await db.doc(`labPastas/${R}`).get()).data().situacao.erro, /Autorize a pasta/);

// 5) Autorizada: o conector extrai o texto ali e manda só texto e metadados.
await conector('pastas', 'adicionar', rede);
saida = await conector('acervo');
assert.match(saida, /5 arquivo\(s\), 5 novo\(s\) ou mudado\(s\), 0 removido\(s\)/, saida);
let itens = await itensDa(R);
assert.deepEqual(itens.map((x) => x.pasta.rel).sort(), ['Contratos/contrato-transporte.docx', 'Contratos/valores.xlsx', 'Pareceres/2024/parecer-merenda.pdf', 'foto.png', 'nota.txt']);
assert.match(porRel(itens, 'Pareceres/2024/parecer-merenda.pdf').inicio, /merenda escolar/);
assert.match(porRel(itens, 'Contratos/contrato-transporte.docx').inicio, /Cláusula primeira/);
assert.match(porRel(itens, 'Contratos/valores.xlsx').inicio, /Diárias \| 1000/);
const foto = porRel(itens, 'foto.png');
assert.equal(foto.sem_texto, true);
assert.match(foto.arquivo.aviso, /só pelo nome/);
assert.ok(itens.every((x) => x.arquivo.original_path === null && x.enviado_por_uid === 'pasta' && x.etiquetas.includes('rede') && x.acesso.modo === 'orgao'), 'nada do original sobe');
assert.equal(porRel(itens, 'nota.txt').pasta.caminho, path.join(rede, 'nota.txt'));
const [{ files: noBucket }] = await Promise.all([admin.storage().bucket().getFiles({ prefix: 'laboratorio/org1/acervo/' }).then(([files]) => ({ files }))]);
assert.ok(noBucket.every((f) => f.name.endsWith('/pasta/texto.json.gz')), 'no Storage só o texto extraído');
const cols = (await db.collection('labColecoes').where('organization_id', '==', 'org1').get()).docs.map((x) => [x.data().nome, x.id]);
const colDe = Object.fromEntries(cols);
assert.deepEqual(Object.keys(colDe).sort(), ['Contratos', 'Pareceres']);
assert.deepEqual(porRel(itens, 'Contratos/valores.xlsx').colecoes, [colDe.Contratos]);
assert.deepEqual(porRel(itens, 'nota.txt').colecoes, [], 'arquivo da raiz fica sem coleção');
let sit = (await db.doc(`labPastas/${R}`).get()).data().situacao;
assert.deepEqual([sit.arquivos, sit.erro, sit.ultima.enviados_varredura, sit.ultima.sem_texto_varredura], [5, null, 5, 1]);
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PASTA_VARRIDA').get()).size, 2, 'erro e leitura auditados');

// 6) Acervo: busca por palavras e por sentido, item não se edita, "original" aponta o caminho.
await ac('processar_fila');
assert.ok((await db.doc(`labDocs/${porRel(itens, 'nota.txt').id}`).get()).data().vetores?.trechos >= 1, 'item da pasta vetorizado');
await como('leitor@teste.dev');
let lista = await ac('listar', { origem: 'pasta' });
assert.equal(lista.itens.length, 5);
assert.ok(lista.itens.every((x) => x.pasta?.nome === 'Acervo antigo'));
assert.equal((await ac('listar', { origem: 'envio' })).itens.length, 0);
assert.ok((await ac('buscar', { q: 'merenda escolar' })).itens.some((x) => x.id === porRel(itens, 'Pareceres/2024/parecer-merenda.pdf').id));
const idNota = porRel(itens, 'nota.txt').id;
assert.equal((await ac('abrir', { id: idNota })).pode_editar, false);
await recusa(ac('baixar', { id: idNota, formato: 'original' }), /O original está na pasta da rede/);
assert.match((await ac('baixar', { id: idNota, formato: 'texto' })).nome || 'ok', /./);
await como('admin@teste.dev');
await recusa(ac('editar', { id: idNota, titulo: 'Outro' }), /vem da pasta Acervo antigo/);
await recusa(ac('excluir', { id: idNota }), /vem da pasta/);

// 7) Mudanças na pasta: mudado é refeito, removido vai para a lixeira, novo entra.
await writeFile(path.join(rede, 'nota.txt'), 'Nota revista sobre passagens aéreas.');
await utimes(path.join(rede, 'nota.txt'), new Date(), new Date(Date.now() + 5000));
await rm(path.join(rede, 'Contratos', 'valores.xlsx'));
await writeFile(path.join(rede, 'Contratos', 'aditivo.txt'), 'Primeiro termo aditivo do contrato de transporte.');
saida = await conector('acervo');
assert.match(saida, /5 arquivo\(s\), 2 novo\(s\) ou mudado\(s\), 1 removido\(s\)/, saida);
itens = await itensDa(R);
assert.match(porRel(itens, 'nota.txt').inicio, /passagens aéreas/);
const valores = porRel(itens, 'Contratos/valores.xlsx');
assert.equal(valores.excluido, true);
assert.match(valores.excluido_por, /saiu da pasta/);
assert.ok(porRel(itens, 'Contratos/aditivo.txt'));
// Reaparece: sai da lixeira.
await writeFile(path.join(rede, 'Contratos', 'valores.xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
await conector('acervo');
assert.equal(porRel(await itensDa(R), 'Contratos/valores.xlsx').excluido, false);

// 8) Sem a lista local (computador trocado, arquivo apagado): a lista vem do SIGO e nada é reenviado.
await rm(path.join(dir, 'cfg', `acervo-${R}.json`));
saida = await conector('acervo');
assert.match(saida, /6 arquivo\(s\), 0 novo\(s\) ou mudado\(s\), 0 removido\(s\)/, saida);

// 9) Pedidos forjados.
const pc = (data) => fetch(cod.endereco, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }).then((r) => r.json());
let r = await pc({ action: 'acervo_enviar', dispositivo: disp1, token: token1, pasta: R, itens: [{ rel: '../segredo.pdf', ass: 'x' }, { rel: 'C:/Windows/x.txt', ass: 'x' }, { rel: 'a.exe', ass: 'x' }] });
assert.deepEqual(r.result.gravados, []);
assert.equal(r.result.recusados.length, 3);
r = await pc({ action: 'acervo_enviar', dispositivo: outroPC.result.dispositivo, token: outroPC.result.token, pasta: R, itens: [{ rel: 'falso.txt', ass: 'x', texto: { versao: 2, paginas: [{ blocos: [{ t: 'p', texto: 'falso' }] }] } }] });
assert.match(r.error?.message || '', /não está mais configurada para este computador/);
r = await pc({ action: 'acervo_conhecidos', dispositivo: disp1, token: 'errado', pasta: R });
assert.match(r.error?.message || '', /não pareado ou revogado/);
assert.equal((await itensDa(R)).length, 6, 'nada entrou pelos pedidos forjados');

// 9b) Buscar o original (6.47): só se a pasta permite; o computador manda; vale 24 h; depois some do SIGO.
await como('leitor@teste.dev');
await recusa(ac('pedir_original', { id: idNota }), /não permite buscar o original/);
assert.equal((await ac('abrir', { id: idNota })).pasta.pode_buscar, false);
await como('admin@teste.dev');
regra.permitir_original = true;
await pa('salvar', { id: R, regra });
await como('leitor@teste.dev');
assert.equal((await ac('abrir', { id: idNota })).pasta.pode_buscar, true);
await ac('pedir_original', { id: idNota });
let aberto = await ac('abrir', { id: idNota });
assert.ok(aberto.pasta.original_pedido && !aberto.arquivo.tem_original, 'pedido aguardando o computador');
assert.ok((await db.doc(`labDispositivos/${disp1}`).get()).data().original_pedido_em > 0, 'o computador é avisado');
r = await pc({ action: 'acervo_original', dispositivo: outroPC.result.dispositivo, token: outroPC.result.token, id: idNota, base64: Buffer.from('falso').toString('base64') });
assert.ok(r.error, 'outro computador não responde pelo pedido');
saida = await conector('acervo');
assert.match(saida, /original/i, saida);
aberto = await ac('abrir', { id: idNota });
assert.ok(aberto.arquivo.tem_original && aberto.pasta.original_ate && !aberto.pasta.original_pedido, JSON.stringify(aberto.pasta));
const baixado = await ac('baixar', { id: idNota, formato: 'original' });
assert.equal(Buffer.from(baixado.base64, 'base64').toString('utf8'), 'Nota revista sobre passagens aéreas.');
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PASTA_ORIGINAL_BAIXADO').get()).size, 1);
// Arquivo que saiu da pasta: o computador avisa e o pedido termina com o erro.
const idAditivo = porRel(await itensDa(R), 'Contratos/aditivo.txt').id;
await ac('pedir_original', { id: idAditivo });
await rm(path.join(rede, 'Contratos', 'aditivo.txt'));
await pc({ action: 'buscar', dispositivo: disp1, token: token1 });
const { result: pend } = await pc({ action: 'acervo_originais', dispositivo: disp1, token: token1 });
assert.deepEqual(pend.originais.map((x) => x.id), [idAditivo]);
await pc({ action: 'acervo_original', dispositivo: disp1, token: token1, id: idAditivo, erro: 'O arquivo não está mais na pasta.' });
assert.match((await ac('abrir', { id: idAditivo })).pasta.original_erro, /não está mais na pasta/);
await writeFile(path.join(rede, 'Contratos', 'aditivo.txt'), 'Primeiro termo aditivo do contrato de transporte.');
// Vencido: a rotina apaga a cópia e o original volta a ficar só na pasta.
const caminhoOriginal = (await db.doc(`labDocs/${idNota}`).get()).data().arquivo.original_path;
await db.doc(`labDocs/${idNota}`).update({ 'pasta.original_expira_em': Date.now() - 1000 });
await manterPastas(db, Date.now() + 60_000);
assert.equal((await db.doc(`labDocs/${idNota}`).get()).data().arquivo.original_path, null);
assert.equal((await admin.storage().bucket().file(caminhoOriginal).exists())[0], false, 'cópia apagada do Storage');
await recusa(ac('baixar', { id: idNota, formato: 'original' }), /O original está na pasta da rede/);
await como('admin@teste.dev');

// 10) Mudar o acesso reaplica nos itens; a leitora deixa de ver.
await pa('salvar', { id: R, regra: { ...regra, acesso: 'restrito' } });
await recusa(pa('salvar', { id: R, regra: { ...regra, caminho: path.join(dir, 'outra') } }), /caminho de uma pasta não muda/);
assert.equal((await db.doc(`labPastas/${R}`).get()).data().pendente, true);
await manterPastas(db, Date.now() + 60_000);
assert.ok((await itensDa(R)).every((x) => x.acesso.modo === 'restrito'));
assert.equal((await db.doc(`labPastas/${R}`).get()).data().pendente, false);
await como('leitor@teste.dev');
assert.equal((await ac('listar', { origem: 'pasta' })).itens.length, 0, 'restrito: só quem cura');
await como('admin@teste.dev');
assert.equal((await ac('listar', { origem: 'pasta' })).itens.length, 6);

// 11) Telas (antes de desligar): configuração e o item no acervo.
const entrar = async (page, email, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const c = await import('/src/config/firebase.js');
        const fonteJs = await (await fetch('/src/config/firebase.js')).text();
        const u = fonteJs.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, em, 'segredo123');
    }, email);
    await page.goto(`${SITE}${url}`);
};
const tirar = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-pastas-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=pastas');
    await page.getByText('Acervo antigo').waitFor();
    await page.getByText(/6 arquivo\(s\) na pasta/).waitFor();
    await tirar(page, 'lista');
    await page.locator('#pasta-nova').click();
    await page.locator('#pasta-nome').fill('Pareceres novos');
    await page.locator('#pasta-dispositivo').selectOption(outroPC.result.dispositivo);
    await page.locator('#pasta-caminho').fill('\\\\servidor\\pareceres');
    await tirar(page, 'nova');
    await page.locator('#pasta-salvar').click();
    await page.getByText('\\\\servidor\\pareceres').waitFor();
    await page.getByText('Aguardando o computador', { exact: false }).first().waitFor();
    await page.getByRole('button', { name: 'Ler agora' }).first().click();
    await page.getByText(/Pedido enviado/).waitFor();

    await page.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await page.getByRole('tab', { name: 'Acervo' }).click();
    await page.getByText('Da pasta Acervo antigo (rede)').first().waitFor();
    await tirar(page, 'acervo');
    await page.getByRole('button', { name: /nota/ }).first().click();
    await page.locator('#acervo-copiar-caminho').waitFor();
    await tirar(page, 'item');
    // Buscar o original pela tela: o pedido aparece, o computador manda, a tela se atualiza sozinha.
    await page.locator('#acervo-buscar-original').click();
    await page.getByText('Buscando o original…').waitFor();
    await tirar(page, 'original-pedido');
    await conector('acervo');
    await page.getByText(/Original disponível no SIGO até/).waitFor({ timeout: 20_000 });
    await tirar(page, 'original-pronto');

    const celular = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await celular.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); } catch { /* */ } });
    await entrar(celular, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=pastas');
    await celular.getByText('Acervo antigo').waitFor();
    await tirar(celular, 'celular');
} finally {
    await browser.close();
}

// 12) Desligar tira do acervo; religar faz o conector refazer a lista e mandar de novo. Excluir tira a regra.
const pastas2 = (await pa('estado')).pastas;
const R2 = pastas2.find((p) => p.nome === 'Pareceres novos').id;
await pa('salvar', { id: R, regra: { ...regra, ativa: false } });
assert.deepEqual((await pc({ action: 'acervo_pastas', dispositivo: disp1, token: token1 })).result.pastas, [], 'desligada: o computador não a lê');
await manterPastas(db, Date.now() + 60_000);
assert.equal((await itensDa(R)).length, 0, 'desligada: saem do acervo');
assert.equal((await db.doc(`labPastas/${R}`).get()).data().geracao, 2);
await pa('salvar', { id: R, regra });
saida = await conector('acervo');
assert.match(saida, /6 arquivo\(s\), 6 novo\(s\) ou mudado\(s\)/, saida);
assert.equal((await itensDa(R)).length, 6);

// 13) Entrada SIGO (6.50): o envio pelo acervo vai para a pasta, o computador grava (sem sobrescrever) e a leitura o põe no acervo.
const entradas = async () => (await db.collection('labPastaEntradas').get()).docs;
assert.deepEqual((await ac('estado')).destinos_pasta, [], 'desligado por padrão');
const envio = (nome, texto, destino = R) => ac('enviar', { base64: Buffer.from(texto).toString('base64'), mime: 'text/plain', nome_arquivo: nome, pasta_destino: destino });
await recusa(envio('x.txt', 'x'), /não recebe envios/);
await pa('salvar', { id: R, regra: { ...regra, receber_envios: true } });
assert.deepEqual((await ac('estado')).destinos_pasta, [{ id: R, nome: 'Acervo antigo' }]);
{
    const b = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
    try {
        const page = await b.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
        await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio');
        await page.getByRole('tab', { name: 'Acervo' }).click();
        await page.getByRole('button', { name: 'Enviar documentos' }).first().click();
        await page.locator('#acervo-destino').selectOption(R);
        await tirar(page, 'entrada-envio');
        await page.locator('input[type=file]').setInputFiles({ name: 'oficio-tela.txt', mimeType: 'text/plain', buffer: Buffer.from('Ofício enviado pela tela.') });
        await page.getByRole('button', { name: 'Enviar', exact: true }).click();
        await page.locator('#acervo-entrada-resultado').waitFor();
        await tirar(page, 'entrada-resultado');
    } finally { await b.close(); }
}
let ent = await envio('C:\\temp\\oficio-entrada.txt', 'Ofício de entrada sobre merenda.');
assert.deepEqual([ent.pasta, ent.computador, ent.entradas, ent.criados], ['Acervo antigo', 'Servidor de arquivos', [{ nome: 'oficio-entrada.txt' }], []]);
assert.equal((await entradas()).length, 2, 'o da tela e este');
assert.equal((await db.collection('labDocs').where('titulo', '==', 'oficio-entrada').get()).size, 0, 'nada entra no SIGO antes da pasta');
const idEnt = (await entradas())[0].id;
assert.equal((await pc({ action: 'acervo_entrada', id: idEnt, parte: 0, dispositivo: outroPC.result.dispositivo, token: outroPC.result.token })).error?.status, 'NOT_FOUND', 'outro computador não baixa');
await envio('oficio-entrada.txt', 'Segundo ofício, mesmo nome.');
saida = await conector('acervo');
assert.match(saida, /Gravado na pasta: Entrada SIGO\/oficio-entrada\.txt/, saida);
assert.equal(await readFile(path.join(rede, 'Entrada SIGO', 'oficio-entrada.txt'), 'utf8'), 'Ofício de entrada sobre merenda.');
assert.equal(await readFile(path.join(rede, 'Entrada SIGO', 'oficio-entrada (2).txt'), 'utf8'), 'Segundo ofício, mesmo nome.', 'nunca sobrescreve');
assert.equal((await entradas()).length, 0, 'a cópia no SIGO é apagada');
assert.equal((await admin.storage().bucket().getFiles({ prefix: 'laboratorio/org1/entradas/' }))[0].length, 0);
itens = await itensDa(R);
assert.ok(porRel(itens, 'Entrada SIGO/oficio-entrada.txt'), 'a leitura da pasta põe no acervo');
assert.ok(porRel(itens, 'Entrada SIGO/oficio-tela.txt'), 'o enviado pela tela também');
assert.match((await db.doc(`labPastas/${R}`).get()).data().ultima_entrada.rel, /^Entrada SIGO\//);
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PASTA_ENTRADA_GRAVADA').get()).size, 3);
// Envio que o computador não grava em 7 dias sai do SIGO com aviso na pasta.
await envio('esquecido.txt', 'x');
await (await entradas())[0].ref.update({ em: Date.now() - 8 * 86_400_000 });
await manterPastas(db, Date.now() + 60_000);
assert.equal((await entradas()).length, 0);
assert.match((await pa('estado')).pastas.find((p) => p.id === R).ultima_entrada.erro, /não gravou o arquivo em 7 dias/);
await pa('salvar', { id: R, regra: { ...regra, receber_envios: false } });
await pa('excluir', { id: R });
await pa('excluir', { id: R2 });
await manterPastas(db, Date.now() + 60_000);
assert.equal((await itensDa(R)).length, 0);
assert.equal((await db.doc(`labPastas/${R}`).get()).exists, false);
assert.deepEqual((await pa('estado')).pastas, []);
assert.ok((await readdir(rede)).includes('nota.txt'), 'nada muda na pasta da rede');
console.log('E2E Laboratório (pastas da rede): ok');
process.exit(0);
