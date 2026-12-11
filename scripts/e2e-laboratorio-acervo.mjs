// E2E da etapa 3 do Laboratório (docs/LABORATORIO.md): acervo básico, sem IA, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-acervo.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: envio de texto, PDF e ZIP; tipo que não confere e tipo não aceito recusados; duplicado avisado
// e enviado só com "mesmo assim"; busca por palavra do conteúdo; acesso restrito escondido de quem não
// pode ver; downloads (original, leitura, JSON, Markdown, texto); nova versão; quem não enviou não edita;
// lixeira só para quem cura; apagar de vez remove os arquivos; coleções; configuração; as telas.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const JSZip = req('jszip');
const { PDFDocument, StandardFonts } = req('pdf-lib');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const bucket = admin.storage().bucket();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const b64 = (s) => Buffer.from(s).toString('base64');
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const pessoa = async (email, nome, extra) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123' });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', active: true, user_name: nome, joined_at: new Date().toISOString(), ...extra });
    return u.uid;
};
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
await pessoa('envia@teste.dev', 'Quem Envia', { role: 'member', permissions: { acervo_enviar: true } });
const leitor = await pessoa('le@teste.dev', 'Só Lê', { role: 'member', permissions: {} });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });

// 1) Acervo desligado: nada funciona.
await cfg('ligar', { aceite_versao: 1 });
await recusa(ac('estado'), /Acervo está desligado/);
await cfg('submodulos', { submodulos: { acervo: true } });

// 2) Envio: texto com metadados; PDF de duas páginas; tipo que não confere; tipo não aceito.
const col = await ac('colecao_salvar', { nome: 'Pareceres' });
let r = await ac('enviar', {
    base64: b64('# Parecer sobre ANPC\n\nO acordo de não persecução civil foi homologado.\n\nConclusão favorável.'), mime: 'text/markdown', nome_arquivo: 'parecer.md',
    titulo: 'Parecer ANPC 12/2026', etiquetas: ['ANPC', 'improbidade'], colecoes: [col.id], data_documento: '2026-11-30',
});
assert.equal(r.criados.length, 1);
const idParecer = r.criados[0].id;
const pdf = await PDFDocument.create();
const fonte = await pdf.embedFont(StandardFonts.Helvetica);
for (const t of ['Contrato de prestacao de servicos', 'Clausula de vigencia ate dezembro']) pdf.addPage().drawText(t, { x: 50, y: 700, font: fonte, size: 14 });
const pdfBytes = Buffer.from(await pdf.save());
r = await ac('enviar', { base64: pdfBytes.toString('base64'), mime: 'application/pdf', nome_arquivo: 'contrato.pdf' });
const idContrato = r.criados[0].id;
await recusa(ac('enviar', { base64: b64('MZ executável'), mime: 'application/pdf', nome_arquivo: 'falso.pdf' }), /não confere/);
await recusa(ac('enviar', { base64: b64('x'), mime: 'application/x-msdownload', nome_arquivo: 'a.exe' }), /não aceito/);

// 3) Duplicado: avisa e só envia com "mesmo assim".
r = await ac('enviar', { base64: pdfBytes.toString('base64'), mime: 'application/pdf', nome_arquivo: 'copia.pdf' });
assert.equal(r.criados.length, 0);
assert.equal(r.duplicados[0].existente.id, idContrato);

// 4) ZIP: um documento por arquivo aceito; o resto vem recusado com o motivo.
const zip = new JSZip();
zip.file('pasta/oficio.txt', 'Ofício encaminhando a representação do município.');
zip.file('planilha.csv', 'item,valor\nnotebook,4500\n');
zip.file('programa.exe', 'MZ');
zip.file('__MACOSX/._oficio.txt', 'lixo');
r = await ac('enviar', { base64: (await zip.generateAsync({ type: 'nodebuffer' })).toString('base64'), mime: 'application/zip', nome_arquivo: 'lote.zip' });
assert.deepEqual(r.criados.map((c) => c.titulo).sort(), ['oficio', 'planilha']);
assert.deepEqual(r.recusados.map((x) => x.nome), ['programa.exe']);

// 5) Busca por palavra do conteúdo, sem acento; trecho; filtros por coleção, etiqueta e tipo.
let l = await ac('listar', { q: 'persecucao' });
assert.deepEqual(l.itens.map((i) => i.id), [idParecer]);
assert.match(l.itens[0].trecho, /persecução/);
assert.equal((await ac('listar', { q: 'vigencia dezembro' })).itens[0].id, idContrato, 'palavra da 2ª página do PDF');
assert.equal((await ac('listar', { colecao: col.id })).itens.length, 1);
assert.equal((await ac('listar', { etiqueta: 'ANPC' })).itens.length, 1);
assert.equal((await ac('listar', { categoria: 'pdf' })).itens.length, 1);
assert.equal((await ac('listar', {})).total, 4);

// 6) Downloads e texto: original intacto (SHA-256), leitura, JSON, Markdown, texto.
const orig = await ac('baixar', { id: idContrato, formato: 'original' });
assert.ok(Buffer.from(orig.base64, 'base64').equals(pdfBytes), 'original intacto');
assert.match(Buffer.from((await ac('baixar', { id: idParecer, formato: 'leitura' })).base64, 'base64').subarray(0, 5).toString(), /%PDF-/);
const json = JSON.parse(Buffer.from((await ac('baixar', { id: idContrato, formato: 'json' })).base64, 'base64').toString());
assert.equal(json.versao, 2);
assert.equal(json.paginas.length, 2);
assert.match((await ac('texto', { id: idParecer, formato: 'markdown' })).conteudo, /# Parecer sobre ANPC/);
assert.match(Buffer.from((await ac('baixar', { id: idParecer, formato: 'texto' })).base64, 'base64').toString(), /homologado/);

// 7) Acesso restrito: quem envia marca "restrito"; quem só lê não vê, nem por busca nem pelo endereço.
await como('envia@teste.dev');
r = await ac('enviar', { base64: b64('Nota sigilosa sobre investigação preliminar.'), mime: 'text/plain', nome_arquivo: 'nota.txt', acesso: { modo: 'restrito' } });
const idNota = r.criados[0].id;
await recusa(ac('colecao_salvar', { nome: 'X' }), /cura o acervo/);
await recusa(ac('editar', { id: idParecer, titulo: 'Outro' }), /Só quem enviou/);
await como('le@teste.dev');
assert.equal((await ac('listar', { q: 'sigilosa' })).itens.length, 0, 'restrito escondido na busca');
await recusa(ac('abrir', { id: idNota }), /não encontrado/);
await recusa(ac('baixar', { id: idNota, formato: 'original' }), /não encontrado/);
await recusa(ac('enviar', { base64: b64('x'), mime: 'text/plain', nome_arquivo: 'x.txt' }), /Enviar ao acervo/);
assert.equal((await ac('listar', {})).total, 4, 'quem só lê vê o que é do órgão');
await como('admin@teste.dev');
assert.equal((await ac('listar', { q: 'sigilosa' })).itens.length, 1, 'quem cura vê');
await ac('editar', { id: idNota, titulo: 'Nota', acesso: { modo: 'pessoas', uids: [leitor] } });
await como('le@teste.dev');
assert.equal((await ac('listar', { q: 'sigilosa' })).itens.length, 1, 'pessoa escolhida passa a ver');
await recusa(ac('lixeira', {}), /cura o acervo/);
await como('admin@teste.dev');

// 8) Nova versão: a anterior fica baixável; a busca passa a achar o texto novo.
await ac('enviar', { base64: b64('# Parecer sobre ANPC\n\nVersão revisada com ressarcimento integral.'), mime: 'text/markdown', nome_arquivo: 'parecer-v2.md', doc_id: idParecer });
const ab = await ac('abrir', { id: idParecer });
assert.equal(ab.versao, 2);
assert.equal(ab.versoes.length, 1);
assert.deepEqual(ab.historico.map((h) => h.acao), ['nova_versao', 'enviado']);
assert.equal((await ac('listar', { q: 'ressarcimento' })).itens[0].id, idParecer);
assert.match(Buffer.from((await ac('baixar', { id: idParecer, formato: 'original', versao_id: ab.versoes[0].id })).base64, 'base64').toString(), /homologado/);

// 9) Lixeira: some da lista; restaura; apagar de vez remove os arquivos do Storage.
await ac('excluir', { id: idContrato });
assert.equal((await ac('listar', { q: 'vigencia' })).itens.length, 0);
assert.equal((await ac('lixeira', {})).itens.length, 1);
await ac('restaurar', { id: idContrato });
assert.equal((await ac('listar', { q: 'vigencia' })).itens.length, 1);
await ac('excluir', { id: idContrato });
await ac('excluir_de_vez', { id: idContrato });
const [restos] = await bucket.getFiles({ prefix: `laboratorio/org1/acervo/${idContrato}/` });
assert.equal(restos.length, 0, 'arquivos apagados');
assert.equal((await db.doc(`labDocs/${idContrato}`).get()).exists, false);

// 10) Coleção excluída: os documentos ficam, só saem dela. Configuração.
await ac('colecao_excluir', { id: col.id });
assert.deepEqual((await db.doc(`labDocs/${idParecer}`).get()).data().colecoes, []);
await ac('colecao_salvar', { nome: 'Contratos' });
await ac('config_salvar', { config: { max_mb: 10, acesso_padrao: 'restrito', lixeira_dias: 60 } });
assert.deepEqual((await ac('estado')).config, { max_mb: 10, acesso_padrao: 'restrito', lixeira_dias: 60 });

// 10b) 6.56: paginação da lista (20, 50, 100 ou 200 por página) e texto do PDF em leitura contínua.
for (let i = 1; i <= 23; i++) await ac('enviar', { base64: b64(`Nota de serviço ${i} sobre a rotina do órgão.`), mime: 'text/plain', nome_arquivo: `nota-${String(i).padStart(2, '0')}.txt` });
let pg = await ac('listar', { por_pagina: 20 });
assert.deepEqual([pg.pagina, pg.por_pagina, pg.itens.length], [1, 20, 20]);
const totalLista = pg.total;
assert.ok(totalLista > 20, 'mais de uma página');
pg = await ac('listar', { por_pagina: 20, pagina: 2 });
assert.equal(pg.itens.length, totalLista - 20, 'segunda página com o resto');
assert.equal((await ac('listar', { por_pagina: 20, pagina: 99 })).pagina, 2, 'página fora do fim vai para a última');
assert.equal((await ac('listar', { por_pagina: 7 })).por_pagina, 50, 'tamanho fora da lista: 50');
const livro = await PDFDocument.create();
const fonteLivro = await livro.embedFont(StandardFonts.Helvetica);
for (const [i, linhas] of [['Na primeira página o parágrafo começa e', 'ainda não terminou quando a página acaba'], ['no meio da frase, e segue aqui até o ponto final.']].entries()) {
    const p = livro.addPage([595, 842]);
    p.drawText(`REVISTA DE TESTE - PARTE GERAL - DOUTRINA ...................... ${10 + i}`, { x: 50, y: 800, font: fonteLivro, size: 9 });
    linhas.forEach((l, k) => p.drawText(l, { x: 50, y: 700 - k * 14, font: fonteLivro, size: 11 }));
    p.drawText(`Aviso: reproducao proibida. Arquivo revista.indd ${10 + i}`, { x: 50, y: 40, font: fonteLivro, size: 7 });
}
r = await ac('enviar', { base64: Buffer.from(await livro.save()).toString('base64'), mime: 'application/pdf', nome_arquivo: 'revista.pdf' });
const respTexto = await ac('texto', { id: r.criados[0].id, formato: 'markdown' });
const md = respTexto.conteudo;
assert.equal(md, 'Na primeira página o parágrafo começa e ainda não terminou quando a página acaba no meio da frase, e segue aqui até o ponto final.', 'sem cabeçalho, rodapé e quebra de página');

const entrar = async (page, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-acervo-${nome}.png`, fullPage: true }); };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=laboratorio');

    // 11) Lista, busca e documento aberto (visor, texto, dados, histórico).
    await page.getByRole('button', { name: /Parecer ANPC 12\/2026/ }).waitFor();
    await foto(page, 'lista');
    // 6.56: 20 por página e a segunda página.
    await page.getByRole('combobox', { name: 'documentos por página' }).click();
    await page.getByRole('option', { name: '20 por página' }).click();
    await page.getByText(`1–20 de ${totalLista + 1} documentos`).waitFor();
    await page.getByRole('button', { name: '2', exact: true }).click();
    await page.getByText(`21–${totalLista + 1} de ${totalLista + 1} documentos`).waitFor();
    await foto(page, 'paginacao');
    await page.getByRole('combobox', { name: 'documentos por página' }).click();
    await page.getByRole('option', { name: '50 por página' }).click();
    await page.getByRole('button', { name: /Parecer ANPC 12\/2026/ }).waitFor();
    await page.getByRole('button', { name: /^revista/ }).click();
    await page.getByRole('tab', { name: 'Texto extraído' }).click();
    await page.getByRole('dialog').locator('pre').getByText(/até o ponto final/).waitFor();
    await foto(page, 'texto-continuo');
    await page.keyboard.press('Escape');
    await page.getByLabel('Palavras').fill('ressarcimento');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByText(/ressarcimento integral/).first().waitFor();
    await foto(page, 'busca');
    await page.getByRole('button', { name: /Parecer ANPC 12\/2026/ }).click();
    await page.getByRole('dialog').getByText('versão 2', { exact: false }).waitFor();
    await page.waitForTimeout(1500);
    await foto(page, 'documento');
    await page.getByRole('tab', { name: 'Texto extraído' }).click();
    await page.getByRole('dialog').locator('pre').waitFor();
    await foto(page, 'texto');
    await page.getByRole('tab', { name: 'Versões e histórico' }).click();
    await page.getByText('Versão 1').waitFor();
    await page.keyboard.press('Escape');

    // 12) Envio pela tela, com duplicado.
    await page.getByRole('button', { name: 'Enviar documentos' }).click();
    await page.getByRole('dialog').locator('input[type=file]').setInputFiles([
        { name: 'memorando.txt', mimeType: 'text/plain', buffer: Buffer.from('Memorando sobre a fiscalização do convênio.') },
        { name: 'oficio-copia.txt', mimeType: 'text/plain', buffer: Buffer.from('Ofício encaminhando a representação do município.') },
    ]);
    await page.getByLabel('Etiquetas (separe por vírgula)').fill('convênios');
    await foto(page, 'enviar');
    await page.getByRole('dialog').getByRole('button', { name: 'Enviar', exact: true }).click();
    await page.getByText('Já estão no acervo (mesmo conteúdo):').waitFor();
    await foto(page, 'enviado');
    await page.getByRole('button', { name: 'Concluir' }).click();
    await page.getByLabel('Palavras').fill('');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByRole('button', { name: /memorando/ }).waitFor();
    const memo = (await db.collection('labDocs').where('titulo', '==', 'memorando').get()).docs[0].data();
    assert.deepEqual([memo.etiquetas, memo.acesso.modo], [['convênios'], 'restrito'], 'metadados e acesso padrão do órgão');

    // 13) Coleções e lixeira.
    await page.getByRole('button', { name: 'Coleções' }).click();
    await page.getByRole('dialog').getByText('Contratos').waitFor();
    await foto(page, 'colecoes');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Lixeira' }).click();
    await page.getByText('A lixeira está vazia').waitFor();
    await foto(page, 'lixeira');

    // 14) Quem só lê: sem botões de envio, coleções e lixeira.
    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await p2.goto(`${SITE}/`);
    await p2.waitForLoadState('load');
    await p2.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, 'le@teste.dev', 'segredo123');
    });
    await p2.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await p2.getByRole('button', { name: /oficio/ }).waitFor();
    assert.equal(await p2.getByRole('button', { name: 'Enviar documentos' }).count(), 0);
    assert.equal(await p2.getByRole('button', { name: 'Lixeira' }).count(), 0);
    await p2.screenshot({ path: `${SHOTS}/laboratorio-acervo-leitor-escuro.png`, fullPage: true });

    // 15) Configuração do acervo no Painel Administrativo.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=acervo`);
    await page.waitForURL(/secao=acervo/);
    await page.getByRole('tab', { name: 'Regras', exact: true, selected: true }).waitFor();
    await page.locator('#acervo-max-mb').waitFor();
    assert.equal(await page.locator('#acervo-max-mb').inputValue(), '10');
    await foto(page, 'config');
    console.log('E2E Laboratório (etapa 3): ok');
} finally {
    await browser.close();
}
process.exit(0);
