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
const admin = req('./lib/shared/admin.js');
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
await recusa(pa('estado'), /Configurar o (Laboratório|assistente|acervo)/);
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
// 13) Organizar com IA (6.55): a análise propõe subpasta e nome; quem cura revisa; o computador move sem sobrescrever;
//     o item vai junto, com análise e trechos; Desfazer devolve.
await mkdir(path.join(rede, 'A organizar'), { recursive: true });
await writeFile(path.join(rede, 'A organizar', 'scan 01.txt'), 'Parecer sobre o aditivo do contrato de merenda escolar.');
await writeFile(path.join(rede, 'A organizar', 'doc sem nome.txt'), 'Outro parecer sobre o mesmo aditivo.');
await writeFile(path.join(rede, 'A organizar', 'sem analise.txt'), 'Ainda sem análise.');
await conector('acervo');
await ac('processar_fila');
let org = await itensDa(R);
const a1 = porRel(org, 'A organizar/scan 01.txt');
const a2 = porRel(org, 'A organizar/doc sem nome.txt');
const ementa = { tipo_documento: 'Parecer', numero: '12/2025', data: '2025-03-12', assunto: 'Aditivo da merenda', autor: '', destinatario: '', sintese: 'Síntese.', fundamentacao: '', conclusao: '', palavras_chave: [] };
for (const a of [a1, a2]) await db.doc(`labDocs/${a.id}`).update({ classificacao: { tipo: 'Parecer', area: null, assunto: null, natureza: null }, ementa });
const trechosA1 = (await db.collection('labTrechos').where('doc_id', '==', a1.id).get()).size;
assert.ok(trechosA1 >= 1, 'item vetorizado antes de mover');
await como('leitor@teste.dev');
await recusa(pa('organizar_propor', { id: R, origem: 'A organizar' }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
const prop = await pa('organizar_propor', { id: R, origem: 'A organizar' });
assert.deepEqual(prop.resumo, { pronto: 2, sem_analise: 1, igual: 0, movendo: 0 });
const alvo = 'Parecer/2025-03-12 - Parecer nº 12-2025 - Aditivo da merenda.txt';
assert.deepEqual(prop.itens.filter((x) => x.situacao === 'pronto').map((x) => x.para).sort(), [alvo, alvo.replace('.txt', ' (2).txt')].sort(), 'nomes repetidos ganham (2)');
r = await pa('organizar_aplicar', { id: R, itens: [{ doc_id: a1.id, para: '../fora.txt' }, { doc_id: a2.id, para: 'Parecer/x.pdf' }] });
assert.deepEqual([r.agendados, r.recusados.length], [0, 2], 'destino fora da pasta ou com outra extensão é recusado');
// Já existe um arquivo com o nome proposto: o computador não sobrescreve.
await mkdir(path.join(rede, 'Parecer'), { recursive: true });
await writeFile(path.join(rede, 'Parecer', path.basename(alvo)), 'Já existia.');
r = await pa('organizar_aplicar', { id: R, itens: [{ doc_id: a1.id, para: alvo }, { doc_id: a2.id, para: 'Parecer/Outro parecer.txt' }] });
assert.equal(r.agendados, 2);
assert.equal((await pa('organizar_propor', { id: R, origem: 'A organizar' })).resumo.movendo, 2, 'pendentes aparecem como aguardando');
saida = await conector('acervo');
const movido = alvo.replace('.txt', ' (2).txt');
assert.match(saida, /Movido: A organizar\/scan 01\.txt -> Parecer\/2025-03-12 - Parecer nº 12-2025 - Aditivo da merenda \(2\)\.txt/, saida);
assert.match(saida, /Pasta "Acervo antigo": \d+ arquivo\(s\), 1 novo\(s\) ou mudado\(s\), 0 removido\(s\)/, 'só o arquivo que já existia é novo; nada sai da pasta');
assert.equal(await readFile(path.join(rede, 'Parecer', path.basename(alvo)), 'utf8'), 'Já existia.');
assert.equal(await readFile(path.join(rede, movido), 'utf8'), 'Parecer sobre o aditivo do contrato de merenda escolar.');
org = await itensDa(R);
assert.equal(porRel(org, 'A organizar/scan 01.txt'), undefined, 'o item antigo sai');
const n1 = porRel(org, movido);
assert.equal(n1.classificacao.tipo, 'Parecer', 'a análise vai junto');
assert.equal(n1.titulo, path.basename(movido, '.txt'), 'o título acompanha o nome');
assert.equal(n1.excluido, false);
assert.equal((await db.collection('labTrechos').where('doc_id', '==', n1.id).get()).size, trechosA1, 'os trechos vão junto');
assert.equal((await db.collection('labTrechos').where('doc_id', '==', a1.id).get()).size, 0);
const colParecer = (await db.collection('labColecoes').where('organization_id', '==', 'org1').where('nome', '==', 'Parecer').get()).docs[0].id;
assert.deepEqual(n1.colecoes, [colParecer], 'a subpasta nova vira coleção');
assert.ok(porRel(org, 'Parecer/Outro parecer.txt'));
assert.ok((await ac('buscar', { q: 'aditivo do contrato de merenda' })).itens.some((x) => x.id === n1.id), 'a busca acha no lugar novo');
let lotes = (await pa('organizar_lotes', { id: R })).lotes;
assert.deepEqual([lotes[0].total, lotes[0].feitos, lotes[0].pendentes, lotes[0].erros], [2, 2, 0, 0]);
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PASTA_ORGANIZADA').get()).size, 1);
// Desfazer: volta ao lugar de antes.
r = await pa('organizar_desfazer', { id: R, lote: lotes[0].lote });
assert.equal(r.agendados, 2);
await recusa(pa('organizar_desfazer', { id: R, lote: lotes[0].lote }), /Nada deste pedido para desfazer/);
saida = await conector('acervo');
assert.equal(await readFile(path.join(rede, 'A organizar', 'scan 01.txt'), 'utf8'), 'Parecer sobre o aditivo do contrato de merenda escolar.');
org = await itensDa(R);
assert.equal(porRel(org, 'A organizar/doc sem nome.txt').classificacao.tipo, 'Parecer');
lotes = (await pa('organizar_lotes', { id: R })).lotes;
assert.equal(lotes.find((l) => l.desfaz).feitos, 2);
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PASTA_ORGANIZACAO_DESFEITA').get()).size, 1);
// Arquivo que sumiu antes do computador mover: erro no pedido, nada quebra.
r = await pa('organizar_aplicar', { id: R, itens: [{ doc_id: porRel(org, 'A organizar/sem analise.txt').id, para: 'Outros/sem analise.txt' }] });
await rm(path.join(rede, 'A organizar', 'sem analise.txt'));
saida = await conector('acervo');
assert.match(saida, /Não movido \(A organizar\/sem analise\.txt\): O arquivo não está mais na pasta/, saida);
assert.equal((await pa('organizar_lotes', { id: R })).lotes[0].erros, 1);
// 6.57: regras guardadas, duplicado provável e descarte para "_Descartados SIGO" (nada é apagado); Desfazer traz de volta.
await writeFile(path.join(rede, 'A organizar', 'zz copia.txt'), 'Parecer sobre o aditivo do contrato de merenda escolar.');
await conector('acervo');
await ac('processar_fila');
await pa('organizar_regras', { id: R, regras: { prioridade: 'recentes', limite: 9999, descarte: { duplicados: true, nomes: 'copia' }, filtros: { tipos: ['Parecer', 7] } } });
let p2 = await pa('organizar_propor', { id: R, origem: 'A organizar' });
assert.equal(p2.descarte, '_Descartados SIGO');
assert.deepEqual([p2.regras.prioridade, p2.regras.limite, p2.regras.descarte.duplicados, p2.regras.filtros.tipos], ['recentes', 500, true, ['Parecer']], 'regras guardadas e saneadas');
const copia = p2.itens.find((x) => x.de === 'A organizar/zz copia.txt');
assert.equal(copia.duplicado_de, 'A organizar/scan 01.txt', 'o mesmo texto aponta o que fica');
assert.equal(p2.itens.find((x) => x.de === 'A organizar/scan 01.txt').duplicado_de, null);
assert.ok(Number.isFinite(copia.tamanho) && 'tipo' in copia && 'data' in copia && 'sem_texto' in copia);
await recusa(pa('organizar_aplicar', { id: R, itens: [{ doc_id: copia.doc_id, para: '_Descartados SIGO/x.txt' }] }).then((x) => { if (x.recusados.length) throw new Error(x.recusados[0].motivo); }), /escolha a ação Descartar/);
r = await pa('organizar_aplicar', { id: R, itens: [{ doc_id: copia.doc_id, acao: 'descartar' }] });
assert.equal(r.agendados, 1);
saida = await conector('acervo');
assert.equal(await readFile(path.join(rede, '_Descartados SIGO', 'A organizar', 'zz copia.txt'), 'utf8'), 'Parecer sobre o aditivo do contrato de merenda escolar.', 'descartar move, não apaga');
org = await itensDa(R);
const desc = org.filter((x) => x.pasta.rel.startsWith('_Descartados SIGO/'));
assert.equal(desc.length, 1, 'o computador não lê a pasta de descartados como novos arquivos');
assert.equal(desc[0].excluido, true, 'o item vai para a lixeira do acervo');
await recusa(ac('restaurar', { id: desc[0].id }), /Desfazer/);
assert.equal((await pa('organizar_propor', { id: R, origem: '' })).itens.some((x) => x.de.startsWith('_Descartados')), false, 'descartados ficam fora da proposta');
lotes = (await pa('organizar_lotes', { id: R })).lotes;
r = await pa('organizar_desfazer', { id: R, lote: lotes[0].lote });
assert.equal(r.agendados, 1);
await conector('acervo');
assert.equal(await readFile(path.join(rede, 'A organizar', 'zz copia.txt'), 'utf8'), 'Parecer sobre o aditivo do contrato de merenda escolar.');
org = await itensDa(R);
assert.equal(porRel(org, 'A organizar/zz copia.txt').excluido, false, 'Desfazer tira da lixeira');
// 6.58: extensão e tamanho filtram já na leitura (antes do corte de 2.000); as extensões da origem voltam contadas;
// os arquivos escolhidos vão para a fila da IA pela lista de ids.
p2 = await pa('organizar_propor', { id: R, origem: 'A organizar', regras: { filtros: { extensoes: ['.md'] } } });
assert.equal(p2.itens.length, 0, 'extensão filtrada já na leitura');
assert.deepEqual(p2.regras.filtros.extensoes, ['.md'], 'as regras da tela valem nesta proposta');
assert.ok(p2.extensoes_origem.some((x) => x.valor === '.txt' && x.n >= 3));
// 6.82: lista vazia vem com o motivo; a subpasta vale sem diferenciar maiúsculas; subpasta errada mostra onde há arquivo.
assert.ok(p2.vazio.filtrados >= 3, 'o filtro escondeu tudo: a resposta diz quantos');
const exata = await pa('organizar_propor', { id: R, origem: 'A organizar' });
assert.equal(exata.vazio, undefined, 'com arquivos não há motivo de vazio');
assert.equal((await pa('organizar_propor', { id: R, origem: 'a ORGANIZAR' })).itens.length, exata.itens.length, 'maiúsculas não importam');
const errada = await pa('organizar_propor', { id: R, origem: 'Não existe' });
assert.equal(errada.itens.length, 0);
assert.equal(errada.vazio.filtrados, 0);
assert.ok(errada.vazio.subpastas.some((x) => x.nome === 'A organizar' && x.n >= 3), 'mostra as subpastas com arquivos');
const idsIA = (await pa('organizar_propor', { id: R, origem: 'A organizar' })).itens.map((x) => x.doc_id);
await db.doc(`labDocs/${idsIA[0]}`).update({ 'ia.situacao': 'erro' });
const estIA = await ac('estimar', { escopo: 'ids', ids: [...idsIA, 'pasta_de_outro_orgao'] });
assert.equal(estIA.documentos, idsIA.length - (await Promise.all(idsIA.map((i) => db.doc(`labDocs/${i}`).get()))).filter((x) => x.data().ia?.situacao === 'concluido').length, 'só os ainda sem análise, do próprio órgão');
const pedidoIA = await ac('enfileirar', { escopo: 'ids', ids: idsIA });
assert.equal(pedidoIA.na_fila, estIA.documentos);
assert.equal((await db.doc(`labDocs/${idsIA[0]}`).get()).data().ia.lote, undefined, 'o pedido do Organizar vai pela fila comum, não pelo lote do provedor');
// 6.61: o pedido vira tarefa (barra de tarefas), contada pelo servidor a cada documento que termina.
const tarefaRef = db.doc(`labTarefas/${pedidoIA.tarefa}`);
assert.deepEqual((({ total, feitos, erros, oculta, lote, tipo }) => ({ total, feitos, erros, oculta, lote, tipo }))((await tarefaRef.get()).data()),
    { total: estIA.documentos, feitos: 0, erros: 0, oculta: false, lote: false, tipo: 'analise' });
await como('leitor@teste.dev');
await recusa(ac('enfileirar', { escopo: 'ids', ids: idsIA }), /cura o acervo/);
await recusa(ac('tarefa_ocultar', { id: pedidoIA.tarefa }), /Tarefa não encontrada/);
await como('admin@teste.dev');
await ac('processar_fila');
{
    const t = (await tarefaRef.get()).data();
    assert.equal(t.feitos + t.erros, estIA.documentos, 'cada documento que termina soma na tarefa');
    assert.equal(t.feitos, estIA.documentos, 'no emulador todos concluem');
}
// 6.62: recusa que vale para o órgão inteiro (orçamento acabou) pausa a fila; nenhum documento vira erro nem gasta
// tentativa, o motivo vai para a tarefa, e com o orçamento de volta a mesma tarefa conclui.
{
    const uso = (await db.collection('labUsoMensal').get()).docs.find((x) => x.id.startsWith('org1_'));
    assert.ok(uso, 'há uso do mês');
    const antes = uso.data().orgao_brl || 0;
    await uso.ref.update({ orgao_brl: 999 });
    await Promise.all(idsIA.map((i) => db.doc(`labDocs/${i}`).update({ 'ia.situacao': 'erro' })));
    const pausada = await ac('enfileirar', { escopo: 'ids', ids: idsIA });
    const r = await ac('processar_fila');
    assert.match(r.pausa, /orçamento do órgão/);
    assert.equal(r.processados, 0);
    assert.equal(r.restantes, idsIA.length, 'todos seguem na fila');
    const docs = (await Promise.all(idsIA.map((i) => db.doc(`labDocs/${i}`).get()))).map((x) => x.data().ia);
    assert.ok(docs.every((x) => x.situacao === 'na_fila' && !x.erro), 'ninguém vira erro');
    assert.ok(docs.every((x) => !x.tentativas), 'a recusa não gasta tentativa');
    let t = (await db.doc(`labTarefas/${pausada.tarefa}`).get()).data();
    assert.match(t.pausa, /orçamento do órgão/);
    assert.equal(t.erros, 0);
    await uso.ref.update({ orgao_brl: antes });
    assert.equal((await ac('processar_fila')).pausa, '');
    t = (await db.doc(`labTarefas/${pausada.tarefa}`).get()).data();
    assert.equal(t.feitos, idsIA.length);
    assert.equal(t.pausa, undefined, 'quem conclui limpa a pausa');
    await ac('tarefa_ocultar', { id: pausada.tarefa });
}
// 6.62: o mesmo erro do provedor em 3 documentos seguidos para a fila; o resto fica na fila e a tarefa diz o motivo.
{
    await db.doc('labTeste/ia_simulada').update({ falha: 'modelo recusou o pedido' });
    await Promise.all(idsIA.map((i) => db.doc(`labDocs/${i}`).update({ 'ia.situacao': 'erro' })));
    const falha = await ac('enfileirar', { escopo: 'ids', ids: idsIA });
    const r = await ac('processar_fila');
    assert.match(r.pausa, /mesmo erro se repetiu em 3 documentos/);
    assert.equal(r.processados, 3);
    assert.equal(r.restantes, Math.max(0, idsIA.length - 3));
    const t = (await db.doc(`labTarefas/${falha.tarefa}`).get()).data();
    assert.equal(t.erros, 3);
    assert.match(t.pausa, /mesmo erro/);
    assert.ok(t.ultimo_erro, 'o motivo do erro fica na tarefa');
    await db.doc('labTeste/ia_simulada').update({ falha: null });
    assert.equal((await ac('processar_fila')).restantes, 0);
    await ac('tarefa_ocultar', { id: falha.tarefa });
    // 6.74: (a) imagem de pasta da rede não tem original no SIGO: entra só pelo nome, sem o erro "No such object .../null";
    // (b) resposta cortada (fora do formato) ganha uma nova tentativa com o dobro do limite de saída, em vez de virar erro.
    const cfgRef = db.doc('labConfig/org1');
    const antes = (await cfgRef.get()).data().acervo_ia || null;
    const mod = { provedor: 'openai', modelo: 'gpt-4o-mini' };
    await cfgRef.update({ acervo_ia: { ...(antes || {}), leitura: mod, analise: mod }, 'catalogo.openai': admin.firestore.FieldValue.arrayUnion({ id: 'gpt-4o-mini', nome: 'GPT-4o mini', capacidades: ['texto', 'imagem'], entrada: 0.15, saida: 0.6 }) });
    const [img, txt] = idsIA;
    const mimeAntes = (await db.doc(`labDocs/${img}`).get()).data().arquivo.mime;
    await db.doc(`labDocs/${img}`).update({ 'arquivo.mime': 'image/png', 'ia.situacao': 'erro' });
    await db.doc(`labDocs/${txt}`).update({ 'ia.situacao': 'erro' });
    await db.doc('labTeste/ia_simulada').update({ cortar_abaixo: 4500 });
    const p74 = await ac('enfileirar', { escopo: 'ids', ids: [img, txt] });
    await ac('processar_fila');
    const t74 = (await db.doc(`labTarefas/${p74.tarefa}`).get()).data();
    assert.deepEqual([t74.feitos, t74.erros], [2, 0], `sem erro: ${JSON.stringify([t74.ultimo_erro, t74.pausa, (await db.doc(`labDocs/${txt}`).get()).data().ia])}`);
    const dImg = (await db.doc(`labDocs/${img}`).get()).data();
    assert.equal(dImg.ia.passos.leitura.situacao, 'sem_original');
    assert.equal((await db.doc(`labDocs/${txt}`).get()).data().ia.passos.analise.situacao, 'feito', 'a segunda tentativa, com mais limite, passou');
    await db.doc('labTeste/ia_simulada').update({ cortar_abaixo: null });
    await db.doc(`labDocs/${img}`).update({ 'arquivo.mime': mimeAntes });
    await cfgRef.update({ acervo_ia: antes });
    await ac('tarefa_ocultar', { id: p74.tarefa });
}
// Cancelar tira da fila o que ainda não começou.
await db.doc(`labDocs/${idsIA[0]}`).update({ 'ia.situacao': 'erro' });
const outraTarefa = (await ac('enfileirar', { escopo: 'ids', ids: idsIA.slice(0, 1) })).tarefa;
assert.deepEqual(await ac('tarefa_cancelar', { id: outraTarefa }), { cancelados: 1 });
assert.equal((await db.doc(`labDocs/${idsIA[0]}`).get()).data().ia.situacao, 'cancelado');
assert.equal((await db.doc(`labTarefas/${outraTarefa}`).get()).data().cancelados, 1);
await ac('tarefa_ocultar', { id: outraTarefa });
assert.equal((await db.doc(`labTarefas/${outraTarefa}`).get()).data().oculta, true);
// 6.82: documento excluído enquanto esperava sai da fila e fecha a tarefa como cancelado.
await db.doc(`labDocs/${idsIA[0]}`).update({ 'ia.situacao': 'erro' });
const tExc = (await ac('enfileirar', { escopo: 'ids', ids: idsIA.slice(0, 1) })).tarefa;
await db.doc(`labDocs/${idsIA[0]}`).update({ excluido: true });
await ac('processar_fila');
const dExc = (await db.doc(`labDocs/${idsIA[0]}`).get()).data();
assert.equal(dExc.ia.situacao, 'cancelado');
assert.match(dExc.ia.motivo, /excluído antes da análise/);
const tExcD = (await db.doc(`labTarefas/${tExc}`).get()).data();
assert.deepEqual([tExcD.total, tExcD.cancelados, tExcD.feitos], [1, 1, 0], 'a tarefa fecha');
await db.doc(`labDocs/${idsIA[0]}`).update({ excluido: false });
await ac('tarefa_ocultar', { id: tExc });
await pa('organizar_regras', { id: R, regras: {} });
// 6.65: o detalhe da tarefa (arquivo por arquivo) é só de quem pediu.
{
    const det = await ac('tarefa_detalhe', { id: pedidoIA.tarefa });
    assert.ok(Array.isArray(det.itens) && det.limitado === false);
    await como('leitor@teste.dev');
    await recusa(ac('tarefa_detalhe', { id: pedidoIA.tarefa }), /Tarefa não encontrada/);
    await como('admin@teste.dev');
    const semAnalise = (await pa('organizar_propor', { id: R, origem: 'A organizar' })).itens.filter((x) => x.situacao === 'sem_analise');
    await Promise.all(semAnalise.map((x) => db.doc(`labDocs/${x.doc_id}`).update({ 'ia.situacao': 'erro' })));
}
// Tela: proposta e pedidos.
{
    const b = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
    try {
        const page = await b.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
        await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=pastas');
        await page.locator(`[data-organizar-pasta="${R}"]`).click();
        await page.getByText('Organizações pedidas').waitFor();
        // 6.65: quatro passos; o primeiro em destaque até ler a subpasta.
        assert.match(await page.locator('#organizar-passos [aria-current="step"]').innerText(), /Escolher a pasta/);
        // 6.82: subpasta errada explica o motivo e oferece as que têm arquivo, a um clique.
        await page.locator('#organizar-origem').fill('Não existe');
        await page.locator('#organizar-propor').click();
        await page.locator('#organizar-vazio').waitFor();
        assert.match(await page.locator('#organizar-vazio').innerText(), /Nenhum arquivo na subpasta "Não existe"[\s\S]*A organizar \(\d+\)/);
        assert.equal(await page.locator('#organizar-tarefa').count(), 0, 'análise de outros arquivos não aparece sobre a lista vazia');
        await tirar(page, 'organizar-vazio');
        await page.locator('[data-subpasta="A organizar"]').click();
        await page.locator('#organizar-resumo').waitFor();
        assert.equal(await page.locator('#organizar-origem').inputValue(), 'A organizar');
        await page.locator('#organizar-propor').click();
        await page.locator('#organizar-resumo').waitFor();
        assert.match(await page.locator('#organizar-resumo').innerText(), /^2 organizar · 0 descartar · 1 manter · 0 aguardando/);
        assert.equal(await page.locator('[data-resumo="organizar"]').locator('span').first().innerText(), '2');
        assert.equal(await page.locator('[data-resumo="sem_analise"]').locator('span').first().innerText(), '1');
        assert.match(await page.locator('#organizar-analisar-info').innerText(), /os 1 que entram no filtro/, 'o sem análise pode ir para a IA daqui');
        // 6.76: o sem análise tem o tipo no cabeçalho; marcando a opção, entra com a proposta por regra, sem IA.
        await page.locator('#organizar-usar-regra').check();
        assert.match(await page.locator('#organizar-resumo').innerText(), /^3 organizar · 0 descartar · 0 manter/);
        assert.equal(await page.getByText('Proposta por regra, sem IA: confira o nome').count(), 1);
        assert.equal(await page.locator('#organizar-analisar-info').count(), 0, 'nada mais para a IA');
        await page.locator('#organizar-usar-regra').uncheck();
        assert.match(await page.locator('#organizar-resumo').innerText(), /^2 organizar · 0 descartar · 1 manter/);
        // O cartão do resumo filtra a lista; clicar de novo mostra todos.
        await page.locator('[data-resumo="sem_analise"]').click();
        assert.equal(await page.locator('[data-organizar]').count(), 1);
        await page.locator('[data-resumo="sem_analise"]').click();
        assert.equal(await page.locator('[data-organizar]').count(), 3);
        // Regra de descarte por nome: a cópia passa a "Descartar" na hora, sem ir ao servidor. Os filtros abrem no botão.
        assert.equal(await page.locator('#org-nomes').count(), 0, 'filtros recolhidos ao abrir');
        await page.locator('#organizar-filtros').click();
        await page.locator('#org-nomes').fill('copia');
        assert.match(await page.locator('#organizar-resumo').innerText(), /^2 organizar · 1 descartar/);
        assert.equal(await page.locator('[data-acao="descartar"]').count(), 1);
        assert.match(await page.locator('#organizar-aplicar').innerText(), /mover 2, descartar 1/);
        assert.equal(await page.locator('#organizar-aplicar[data-principal]').count(), 1, '6.74: com o sem análise descartado pela regra, o principal já é aplicar');
        await page.locator('[data-lote]').first().waitFor();
        await tirar(page, 'organizar');
        await page.locator('#org-nomes').fill('');
        await page.locator('#organizar-filtros').click();
        // 6.65: a análise pedida aqui aparece ao vivo dentro da janela (sem "Propor de novo") e abre arquivo por arquivo.
        // 6.74: um botão principal que evolui. Com arquivo sem análise, o principal é iniciar a análise; aplicar o que já está pronto fica ao lado.
        assert.match(await page.locator('[data-principal]').innerText(), /Iniciar análise de organização/);
        assert.equal(await page.locator('#organizar-aplicar[data-principal]').count(), 0);
        assert.match(await page.locator('#organizar-depois').innerText(), /Deixar para depois/);
        await page.locator('#organizar-analisar').click();
        assert.match(await page.locator('#organizar-analisar-confirmar[data-principal]').innerText(), /Confirmar: 1 arquivo\(s\)/);
        await tirar(page, 'organizar-confirmar');
        await page.locator('#organizar-analisar-confirmar').click();
        // O acompanhamento começa no clique: primeiro o aviso de que está pondo na fila, depois a tarefa ao vivo.
        await page.locator('#organizar-inicio, #organizar-tarefa').first().waitFor();
        await page.locator('#organizar-tarefa [data-situacao="concluida"]').waitFor({ timeout: 60_000 });
        assert.match(await page.locator('#organizar-tarefa').innerText(), /1 de 1 analisado/);
        assert.match(await page.locator('#organizar-tarefa').innerText(), /Análise terminada/);
        // No fim, o botão principal vira a ação recomendada: aplicar.
        await page.locator('#organizar-aplicar[data-principal]').waitFor();
        assert.equal(await page.locator('[data-principal]').count(), 1);
        await tirar(page, 'organizar-analise');
        await page.locator('#organizar-tarefa [data-ampliar]').click();
        await page.locator('#tarefa-detalhe [data-arquivo]').waitFor();
        assert.equal(await page.locator('#tarefa-detalhe [data-arquivo]').count(), 1);
        assert.match(await page.locator('#tarefa-detalhe [data-arquivo]').innerText(), /Concluído[\s\S]*Fila[\s\S]*Classificação e ementa[\s\S]*Busca por sentido/);
        await tirar(page, 'tarefa-detalhe');
        await page.getByRole('button', { name: /Minimizar \(continua na barra\)/ }).click();
        await page.locator('#tarefa-detalhe').waitFor({ state: 'detached' });
        // 6.61: barra de tarefas da IA, por cima de qualquer página; abre, mostra o andamento e minimiza.
        await page.keyboard.press('Escape');
        await page.locator('#barra-tarefas-botao').waitFor();
        assert.match(await page.locator('#barra-tarefas-botao').innerText(), /IA: 1 tarefa\(s\)/, '6.67: a leitura da pasta também é tarefa (os do lote do provedor ainda esperam)');
        // 6.68: assistente, apoio à decisão e avaliação usam o mesmo cartão, com a etapa atual e o atalho da tela de origem.
        {
            const agora = admin.firestore.FieldValue.serverTimestamp();
            const base = { organization_id: 'org1', uid: user.uid, por: 'Admin', erros: 0, cancelados: 0, lote: false, oculta: false, criado_em: agora, atualizado_em: agora };
            await db.doc('labTarefas/turno_e2e').set({ ...base, tipo: 'assistente', nome: 'Assistente: pode prorrogar o contrato emergencial?', total: 4, feitos: 1, etapa: 'Ler os pareceres sobre contrato emergencial', abre: { tipo: 'conversa', id: 'conv1' } });
            await db.doc('labTarefas/apoio_e2e').set({ ...base, tipo: 'apoio', nome: 'Análise preliminar 00123/2026', total: 10, feitos: 3, etapa: 'Fichas das semelhantes', abre: { tipo: 'registro', modulo: 'processes', id: 'reg123' } });
            // 6.81: otimização (ciclos) e ação de uma chamada (regras propostas pela IA) no mesmo cartão.
            await db.doc('labTarefas/otim_e2e').set({ ...base, tipo: 'otimizacao', nome: 'Otimização das instruções: Configuração atual', total: 3, feitos: 1, etapa: 'Ciclo 2 de 3: testando, faltam 4 caso(s)', abre: { tipo: 'avaliacao' } });
            await db.doc('labTarefas/ia_e2e').set({ ...base, tipo: 'ia', nome: 'Regras de classificação propostas pela IA', total: 1, feitos: 0, etapa: 'A IA está lendo 30 documento(s) de amostra', abre: { tipo: 'config', aba: 'acervo_ia' } });
            await db.doc('labTarefas/aval_e2e').set({ ...base, tipo: 'avaliacao', nome: 'Avaliação: Configuração atual', total: 5, feitos: 5, abre: { tipo: 'avaliacao' } });
        }
        await page.locator('#barra-tarefas-botao').click();
        await page.locator(`[data-tarefa="${pedidoIA.tarefa}"]`).waitFor();
        {
            const ap = page.locator('[data-tarefa="apoio_e2e"]');
            await ap.waitFor();
            assert.match(await ap.innerText(), /3 de 10 passo\(s\)[\s\S]*Agora: Fichas das semelhantes/);
            assert.match(await ap.innerText(), /Rodando/);
            assert.equal(await ap.locator('[data-ampliar]').count(), 0, 'arquivo por arquivo é só da análise do acervo');
            assert.equal(await ap.getByText('Cancelar o que está na fila').count(), 0);
            assert.match(await ap.locator('[data-abrir]').getAttribute('href'), /\?id=org1&tab=processes&abrir=reg123$/, '6.81: o atalho abre o registro');
            assert.match(await ap.locator('[data-abrir]').innerText(), /Abrir o registro/);
            const ot = page.locator('[data-tarefa="otim_e2e"]');
            assert.match(await ot.innerText(), /1 de 3 ciclo\(s\)[\s\S]*Agora: Ciclo 2 de 3: testando/);
            assert.match(await ot.locator('[data-abrir]').getAttribute('href'), /secao=qualidade_ia&aba=avaliacao$/);
            const ia = page.locator('[data-tarefa="ia_e2e"]');
            assert.match(await ia.innerText(), /0 de 1 pedido\(s\)[\s\S]*Agora: A IA está lendo 30 documento/);
            assert.match(await ia.locator('[data-abrir]').getAttribute('href'), /secao=acervo&aba=acervo_ia$/);
            assert.match(await ia.locator('[data-abrir]').innerText(), /Abrir a configuração/);
            assert.match(await page.locator('[data-tarefa="turno_e2e"] [data-abrir]').getAttribute('href'), /tab=laboratorio&conversa=conv1$/);
            assert.match(await page.locator('[data-tarefa="turno_e2e"]').innerText(), /1 de 4 etapa\(s\) do plano/);
            assert.match(await page.locator('[data-tarefa="aval_e2e"]').innerText(), /5 de 5 caso\(s\) avaliado\(s\)/);
            assert.match(await page.locator('[data-tarefa="aval_e2e"] [data-abrir]').getAttribute('href'), /secao=qualidade_ia&aba=avaliacao$/);
        }
        assert.match(await page.locator(`[data-tarefa="${pedidoIA.tarefa}"]`).innerText(), /100%/);
        await tirar(page, 'barra-tarefas');
        await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=acervo');
        await page.locator(`[data-tarefa="${pedidoIA.tarefa}"]`).waitFor();
        await page.locator('#barra-tarefas-botao').click();
        assert.equal(await page.locator(`[data-tarefa="${pedidoIA.tarefa}"]`).count(), 0, 'minimizada continua minimizada em outra página');
    } finally { await b.close(); }
}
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
