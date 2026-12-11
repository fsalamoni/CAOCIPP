// E2E do Google Drive no acervo (docs/LABORATORIO.md, seção 6.49), nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-drive.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Um servidor falso faz o papel do Google (labTeste/google, só nos emuladores):
// login com PKCE, renovação do acesso, revogação, lista de pastas, download e exportação de Documentos do Google.
// Confere: só o administrador da plataforma cadastra o cliente OAuth (segredo cifrado, nunca devolvido); só quem configura o
// Laboratório conecta; pedido de conexão forjado ou sem acesso permanente é recusado; o refresh token fica cifrado; a pasta
// precisa existir e ser pasta; a leitura extrai PDF, Documento do Google (exportado em .docx) e texto, ignora formulário e zip,
// subpastas viram coleções; arquivo mudado é refeito, arquivo apagado vai para a lixeira; o original vem do Drive na hora;
// acesso revogado aparece na tela; desconectar revoga no Google; telas da plataforma, do órgão e do item.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import http from 'node:http';
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const pa = (action, extra) => chamar('laboratorioPastas')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const google = chamar('platformLaboratorioGoogle');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const itensDa = async (regra) => (await db.collection('labDocs').where('pasta.regra_id', '==', regra).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
const porRel = (itens, rel) => itens.find((x) => x.pasta.rel === rel);
const auditorias = async (acao) => (await db.collection('auditLogs').where('action', '==', acao).get()).docs.map((x) => x.data());

// ---- O "Google" falso: um Drive com uma pasta, uma subpasta, PDF, Documento do Google, texto, formulário e zip.
const { PDFDocument, StandardFonts } = req('pdf-lib');
const JSZip = req('jszip');
const pdf = await PDFDocument.create();
const fonte = await pdf.embedFont(StandardFonts.Helvetica);
pdf.addPage().drawText('Parecer sobre licitacao de merenda escolar', { x: 50, y: 700, size: 14, font: fonte });
const z = new JSZip();
z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
z.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Contrato de transporte escolar</w:t></w:r></w:p></w:body></w:document>');
const PASTA = 'application/vnd.google-apps.folder';
const RAIZ = '1RaizDoAcervoNoDrive0123456789';
const arquivos = new Map([
    [RAIZ, { name: 'Acervo do Drive', mimeType: PASTA, parent: null }],
    ['1SubPasta2024xxxxxxxxxxxxxx', { name: '2024', mimeType: PASTA, parent: RAIZ }],
    ['1ArqParecerPdfxxxxxxxxxxxxx', { name: 'parecer-merenda.pdf', mimeType: 'application/pdf', parent: '1SubPasta2024xxxxxxxxxxxxxx', conteudo: Buffer.from(await pdf.save()), modifiedTime: '2026-11-01T10:00:00Z' }],
    ['1DocContratoGooglexxxxxxxxx', { name: 'Contrato', mimeType: 'application/vnd.google-apps.document', parent: RAIZ, conteudo: await z.generateAsync({ type: 'nodebuffer' }), modifiedTime: '2026-11-02T10:00:00Z', version: '3' }],
    ['1ArqNotaTxtxxxxxxxxxxxxxxxx', { name: 'nota.txt', mimeType: 'text/plain', parent: RAIZ, conteudo: Buffer.from('Nota simples sobre diárias de viagem.'), modifiedTime: '2026-11-03T10:00:00Z' }],
    ['1FormularioGooglexxxxxxxxxx', { name: 'Pesquisa', mimeType: 'application/vnd.google-apps.form', parent: RAIZ, modifiedTime: '2026-11-03T10:00:00Z' }],
    ['1PacoteZipxxxxxxxxxxxxxxxxx', { name: 'pacote.zip', mimeType: 'application/zip', parent: RAIZ, conteudo: Buffer.from('PK'), modifiedTime: '2026-11-03T10:00:00Z' }],
    ['1ArquivoSoltoxxxxxxxxxxxxxx', { name: 'solto.pdf', mimeType: 'application/pdf', parent: null }],
]);
const g = { revogado: false, revogacoes: 0, pedidos: [], tokens: new Set() };
const meta = (id) => { const f = arquivos.get(id); return { id, name: f.name, mimeType: f.mimeType, trashed: false, modifiedTime: f.modifiedTime, version: f.version, size: f.conteudo && !f.mimeType.startsWith('application/vnd.google-apps.') ? String(f.conteudo.length) : undefined, webViewLink: `https://drive.google.com/file/d/${id}/view` }; };
const servidor = http.createServer(async (rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    let corpo = ''; for await (const c of rq) corpo += c;
    const f = Object.fromEntries(new URLSearchParams(corpo));
    const json = (st, j) => { rs.writeHead(st, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify(j)); };
    g.pedidos.push(`${rq.method} ${u.pathname}`);
    if (u.pathname === '/token') {
        if (f.client_secret !== 'GOCSPX-segredo_de_teste') return json(401, { error: 'invalid_client' });
        if (f.grant_type === 'authorization_code') {
            if (!f.code_verifier || f.code_verifier.length < 43) return json(400, { error: 'invalid_grant', error_description: 'sem PKCE' });
            if (!f.redirect_uri.endsWith('/laboratorio/google-retorno.html')) return json(400, { error: 'redirect_uri_mismatch' });
            if (f.code === 'sem-refresh') return json(200, { access_token: 'at-x', expires_in: 1, scope: 'openid email https://www.googleapis.com/auth/drive.readonly' });
            if (f.code === 'sem-drive') return json(200, { access_token: 'at-x', refresh_token: 'rt-x', expires_in: 1, scope: 'openid email' });
            if (f.code !== 'codigo-bom') return json(400, { error: 'invalid_grant', error_description: 'código inválido' });
            g.revogado = false;
            g.tokens.add('at-1');
            // expires_in curto: cada chamada renova, e a revogação aparece na hora.
            return json(200, { access_token: 'at-1', refresh_token: 'rt-segredo-do-orgao', expires_in: 1, scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.readonly' });
        }
        if (f.grant_type === 'refresh_token') {
            if (g.revogado || f.refresh_token !== 'rt-segredo-do-orgao') return json(400, { error: 'invalid_grant' });
            g.tokens.add('at-2');
            return json(200, { access_token: 'at-2', expires_in: 1 });
        }
        return json(400, { error: 'unsupported_grant_type' });
    }
    if (u.pathname === '/revoke') { g.revogado = true; g.revogacoes++; return json(200, {}); }
    const tok = String(rq.headers.authorization || '').replace(/^Bearer /, '');
    if (!g.tokens.has(tok)) return json(401, { error: { message: 'Invalid Credentials' } });
    if (u.pathname === '/oauth2/v3/userinfo') return json(200, { email: 'acervo@orgao.gov.br' });
    if (u.pathname === '/drive/v3/files') {
        const pai = /^'([^']+)' in parents/.exec(u.searchParams.get('q') || '')?.[1];
        return json(200, { files: [...arquivos.keys()].filter((id) => arquivos.get(id).parent === pai).map(meta) });
    }
    const m = /^\/drive\/v3\/files\/([^/]+)(\/export)?$/.exec(u.pathname);
    const arq = m && arquivos.get(decodeURIComponent(m[1]));
    if (!arq) return json(404, { error: { message: 'File not found' } });
    if (m[2]) {
        if (u.searchParams.get('mimeType') !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return json(400, { error: { message: 'tipo' } });
        rs.writeHead(200); return rs.end(arq.conteudo);
    }
    if (u.searchParams.get('alt') === 'media') { rs.writeHead(200); return rs.end(arq.conteudo); }
    return json(200, meta(m[1]));
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
await db.doc('labTeste/google').set({ base: `http://127.0.0.1:${servidor.address().port}` });

// ---- Órgão, pessoas, Laboratório com Acervo.
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${user.uid}`).set({ active: true });
const leitora = await admin.auth().createUser({ email: 'leitor@teste.dev', password: 'segredo123' });
await db.doc(`users/${leitora.uid}`).set({ email: 'leitor@teste.dev', full_name: 'Leitora', ...termos });
await db.doc(`userOrganizations/${leitora.uid}_org1`).set({ id: `${leitora.uid}_org1`, user_id: leitora.uid, organization_id: 'org1', role: 'member', permissions: { laboratorio_usar: true }, active: true, user_name: 'Leitora', joined_at: new Date().toISOString() });
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true, theme_switcher: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true } });

// 1) Antes do cadastro na plataforma: o Drive aparece como não disponível e não conecta.
let est = await pa('estado');
assert.deepEqual(est.drive, { configurado: false, conexao: null });
await recusa(pa('drive_iniciar', { origem: SITE }), /ainda não foi configurado na plataforma/);

// 2) Cliente OAuth da plataforma: só o administrador da plataforma; formato conferido; segredo cifrado e nunca devolvido.
await como('leitor@teste.dev');
await recusa(google('obter'), /permission|admin|plataforma/i);
await recusa(pa('drive_iniciar', { origem: SITE }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
const CLIENTE = '123456789012-abcdefghijk.apps.googleusercontent.com';
await recusa(google('salvar', { client_id: 'qualquer', segredo: 'GOCSPX-segredo_de_teste' }), /apps\.googleusercontent\.com/);
await recusa(google('salvar', { client_id: CLIENTE }), /chave secreta/);
await google('salvar', { client_id: CLIENTE, segredo: 'GOCSPX-segredo_de_teste' });
const obtido = await google('obter');
assert.equal(obtido.client_id, CLIENTE);
assert.equal(obtido.tem_segredo, true);
assert.ok(!JSON.stringify(obtido).includes('segredo_de_teste'), 'o segredo não volta para a tela');
assert.ok(!JSON.stringify((await db.doc('labChaves/plataforma__google_oauth').get()).data()).includes('segredo_de_teste'), 'segredo cifrado no banco');
await google('salvar', { client_id: CLIENTE }); // sem segredo novo: mantém o anterior
assert.equal((await google('obter')).tem_segredo, true);
assert.equal((await auditorias('PLATFORM_LABORATORIO_GOOGLE_SALVO')).length, 2);
assert.equal((await pa('estado')).drive.configurado, true);

// 3) Conexão: endereço do Google com PKCE; pedido forjado, de outra pessoa, sem acesso permanente ou sem o Drive é recusado.
await recusa(pa('drive_iniciar', { origem: 'http://exemplo.com' }), /Endereço do site inválido/);
const iniciar = async () => new URL((await pa('drive_iniciar', { origem: SITE })).url);
let url = await iniciar();
assert.equal(url.origin, 'https://accounts.google.com');
assert.equal(url.searchParams.get('client_id'), CLIENTE);
assert.equal(url.searchParams.get('redirect_uri'), `${SITE}/laboratorio/google-retorno.html`);
assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
await recusa(pa('drive_concluir', { state: 'forjado-0123456789', code: 'codigo-bom' }), /venceu ou não é seu/);
await como('leitor@teste.dev');
await recusa(pa('drive_concluir', { state: url.searchParams.get('state'), code: 'codigo-bom' }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
await recusa(pa('drive_concluir', { state: url.searchParams.get('state'), code: 'sem-refresh' }), /acesso permanente/);
await recusa(pa('drive_concluir', { state: url.searchParams.get('state'), code: 'codigo-bom' }), /venceu ou não é seu/, 'o pedido vale uma vez');
url = await iniciar();
await recusa(pa('drive_concluir', { state: url.searchParams.get('state'), code: 'sem-drive' }), /ver os arquivos do Google Drive/);
url = await iniciar();
assert.deepEqual(await pa('drive_concluir', { state: url.searchParams.get('state'), code: 'codigo-bom' }), { email: 'acervo@orgao.gov.br' });
const con = (await db.doc('labChaves/org1__google_drive').get()).data();
assert.equal(con.email, 'acervo@orgao.gov.br');
assert.equal(con.por, 'Admin');
assert.ok(!JSON.stringify(con).includes('rt-segredo-do-orgao'), 'refresh token cifrado');
est = await pa('estado');
assert.equal(est.drive.conexao.email, 'acervo@orgao.gov.br');
assert.ok(!JSON.stringify(est).includes('rt-segredo'), 'sem token na tela');
assert.equal((await auditorias('LABORATORIO_DRIVE_CONECTADO')).length, 1);
assert.equal((await db.collection('labDriveEstados').get()).size, 0, 'nenhum pedido de conexão sobra');

// 4) Pasta: o link é conferido (existe, é pasta, a conta vê).
await recusa(pa('drive_pasta', { link: 'https://exemplo.com/x' }), /Cole o link da pasta/);
await recusa(pa('drive_pasta', { link: 'https://drive.google.com/drive/folders/1NaoExisteNoDrivexxxxxxxxx' }), /Não encontrado no Google Drive/);
await recusa(pa('drive_pasta', { link: 'https://drive.google.com/drive/folders/1ArquivoSoltoxxxxxxxxxxxxxx' }), /não é de uma pasta/);
assert.deepEqual(await pa('drive_pasta', { link: `https://drive.google.com/drive/folders/${RAIZ}?usp=sharing` }), { id: RAIZ, nome: 'Acervo do Drive' });
const regra = { origem: 'drive', nome: 'Acervo do Drive', caminho: `https://drive.google.com/drive/folders/${RAIZ}`, etiquetas: ['drive'] };
await recusa(pa('salvar', { regra: { ...regra, caminho: 'https://drive.google.com/drive/folders/1ArquivoSoltoxxxxxxxxxxxxxx' } }), /não é de uma pasta/);
const { id: R } = await pa('salvar', { regra });
assert.equal((await db.doc(`labPastas/${R}`).get()).data().drive_pedido_em > 0, true, 'primeira leitura pedida');
await recusa(pa('salvar', { id: R, regra: { ...regra, origem: 'rede', dispositivo_id: 'x', caminho: '/a' } }), /origem de uma pasta não muda/);

// 5) Leitura: PDF, Documento do Google exportado e texto entram; formulário e zip ficam de fora; subpasta vira coleção.
let r = (await pa('varrer', { id: R })).drive;
assert.deepEqual([r.arquivos, r.enviados_varredura, r.removidos_varredura, r.erro], [3, 3, 0, null], JSON.stringify(r));
let itens = await itensDa(R);
assert.deepEqual(itens.map((x) => x.pasta.rel).sort(), ['2024/parecer-merenda.pdf', 'Contrato.docx', 'nota.txt']);
assert.equal(porRel(itens, 'Contrato.docx').pasta.drive_mime, 'application/vnd.google-apps.document');
assert.equal(porRel(itens, 'nota.txt').pasta.caminho, 'https://drive.google.com/file/d/1ArqNotaTxtxxxxxxxxxxxxxxxx/view');
assert.ok(itens.every((x) => !x.arquivo?.original_path), 'nada do original fica no SIGO');
assert.ok((await ac('buscar', { q: 'transporte escolar' })).itens.some((x) => x.id === porRel(itens, 'Contrato.docx').id), 'texto do Documento do Google');
assert.ok((await ac('buscar', { q: 'merenda' })).itens.some((x) => x.id === porRel(itens, '2024/parecer-merenda.pdf').id), 'texto do PDF');
const idNota = porRel(itens, 'nota.txt').id;
let aberto = await ac('abrir', { id: idNota });
assert.equal(aberto.pasta.drive, true);
assert.equal(aberto.arquivo.tem_original, true);
assert.equal(aberto.pode_editar, false);
r = (await pa('varrer', { id: R })).drive;
assert.equal(r.enviados_varredura, 0, 'sem mudança, nada é refeito');

// 6) O original vem do Drive na hora (também para quem só usa o acervo).
await como('leitor@teste.dev');
assert.equal(Buffer.from((await ac('baixar', { id: idNota, formato: 'original' })).base64, 'base64').toString(), 'Nota simples sobre diárias de viagem.');
await como('admin@teste.dev');
assert.equal((await auditorias('LABORATORIO_DRIVE_ORIGINAL_BAIXADO')).length, 1);

// 7) Mudou e saiu: refeito e lixeira.
Object.assign(arquivos.get('1ArqNotaTxtxxxxxxxxxxxxxxxx'), { conteudo: Buffer.from('Nota revista sobre hospedagem.'), modifiedTime: '2026-12-01T10:00:00Z' });
arquivos.delete('1DocContratoGooglexxxxxxxxx');
r = (await pa('varrer', { id: R })).drive;
assert.deepEqual([r.arquivos, r.enviados_varredura, r.removidos_varredura], [2, 1, 1], JSON.stringify(r));
itens = await itensDa(R);
assert.equal(porRel(itens, 'Contrato.docx').excluido, true);
assert.ok((await ac('buscar', { q: 'hospedagem' })).itens.some((x) => x.id === idNota));

// 8) Acesso revogado no Google: a leitura para com o aviso, que aparece na tela; conectar de novo resolve.
g.revogado = true;
r = (await pa('varrer', { id: R })).drive;
assert.match(r.erro, /revogada ou venceu/);
est = await pa('estado');
assert.match(est.drive.conexao.erro, /revogada ou venceu/);
assert.match(est.pastas[0].situacao.erro, /revogada ou venceu/);
await recusa(ac('baixar', { id: idNota, formato: 'original' }), /revogada ou venceu/);
url = await iniciar();
await pa('drive_concluir', { state: url.searchParams.get('state'), code: 'codigo-bom' });
assert.equal((await pa('estado')).drive.conexao.erro, null);
assert.equal((await pa('varrer', { id: R })).drive.erro, null);

// 9) Telas: plataforma (cliente OAuth), órgão (conexão pela janela do Google e nova pasta) e o item no acervo.
const entrar = async (page, email, destino) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const c = await import('/src/config/firebase.js');
        const fonteJs = await (await fetch('/src/config/firebase.js')).text();
        const u = fonteJs.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, em, 'segredo123');
    }, email);
    await page.goto(`${SITE}${destino}`);
};
const tirar = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-drive-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    // A tela do Google (accounts.google.com) é simulada: devolve o código para a página de retorno do SIGO.
    await ctx.route('https://accounts.google.com/**', (rota) => {
        const u = new URL(rota.request().url());
        return rota.fulfill({ status: 302, headers: { location: `${u.searchParams.get('redirect_uri')}?code=codigo-bom&state=${u.searchParams.get('state')}` } });
    });
    const page = await ctx.newPage();
    await entrar(page, 'admin@teste.dev', '/Admin?secao=laboratorio');
    await page.locator('#google-client-id').waitFor();
    assert.equal(await page.locator('#google-client-id').inputValue(), CLIENTE);
    await page.locator('#google-client-id').scrollIntoViewIfNeeded();
    await tirar(page, 'plataforma');

    await pa('drive_desconectar');
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=pastas`);
    await page.locator('#drive-conectar').waitFor();
    await tirar(page, 'desconectado');
    await page.locator('#drive-conectar').click();
    await page.getByText('acervo@orgao.gov.br').first().waitFor({ timeout: 30_000 });
    await page.locator('#drive-desconectar').waitFor();
    await page.locator('#pasta-nova').click();
    await page.locator('#pasta-origem-drive').click();
    await page.locator('#pasta-drive-link').fill(`https://drive.google.com/drive/folders/${RAIZ}`);
    await page.locator('#pasta-drive-conferir').click();
    await page.getByText('Pasta encontrada: Acervo do Drive').waitFor();
    await page.locator('#pasta-nome').fill('Acervo do Drive (cópia)');
    await tirar(page, 'nova');
    await page.locator('#pasta-salvar').click();
    await page.getByText('Acervo do Drive (cópia)').first().waitFor();
    await page.getByText(/Aguardando a primeira leitura/).first().waitFor();
    await tirar(page, 'lista');

    await page.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await page.getByRole('tab', { name: 'Acervo' }).click();
    await page.getByText(/Google Drive/).first().waitFor();
    await page.getByRole('button', { name: /nota/ }).first().click();
    await page.locator('#acervo-abrir-drive').waitFor();
    assert.equal(await page.locator('#acervo-abrir-drive').getAttribute('href'), 'https://drive.google.com/file/d/1ArqNotaTxtxxxxxxxxxxxxxxxx/view');
    await tirar(page, 'item');

    const celular = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await celular.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); } catch { /* */ } });
    await entrar(celular, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=pastas');
    await celular.locator('#drive-conexao').waitFor();
    await tirar(celular, 'celular');
} finally {
    await browser.close();
}

// 10) Desconectar revoga no Google e apaga a conexão; a leitura passa a avisar; excluir tira do acervo.
const revogacoes = g.revogacoes;
await pa('drive_desconectar');
assert.equal(g.revogacoes, revogacoes + 1, 'revogado no Google');
assert.equal((await db.doc('labChaves/org1__google_drive').get()).exists, false);
assert.match((await pa('varrer', { id: R })).drive.erro, /não está conectado/);
assert.equal((await auditorias('LABORATORIO_DRIVE_DESCONECTADO')).length, 2);
for (const p of (await pa('estado')).pastas) await pa('excluir', { id: p.id });
const { manterPastas } = req('./lib/laboratorio/pastas.js');
await manterPastas(db, Date.now() + 60_000);
assert.equal((await itensDa(R)).length, 0);
assert.deepEqual((await pa('estado')).pastas, []);
assert.ok(!g.pedidos.some((p) => !p.startsWith('GET') && /drive\/v3/.test(p)), 'o SIGO só lê o Drive');
servidor.close();
console.log('E2E Laboratório (Google Drive): ok');
process.exit(0);
