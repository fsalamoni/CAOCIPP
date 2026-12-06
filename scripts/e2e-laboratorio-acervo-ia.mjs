// E2E da etapa 4 do Laboratório (docs/LABORATORIO.md): IA no acervo, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-acervo-ia.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Sem rede: liga `labTeste/ia_simulada`, que só vale no emulador (laboratorio/motor.ts, provedorSimulado).
// Confere: sem modelos escolhidos nada vai à IA; configuração validada; imagem lida pela IA vira texto
// pesquisável; classificação só com a taxonomia; ementa; revisão de pessoa não é refeita pela IA;
// estimativa; "não enviar à IA"; quem não pode não processa nem revisa; uso registrado; as telas.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const sharp = req('sharp');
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
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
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
await pessoa('le@teste.dev', 'Só Lê', { role: 'member', permissions: {} });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });

// 1) Sem modelos escolhidos: o documento fica fora da fila e a análise é recusada com o caminho da configuração.
let r = await ac('enviar', { base64: b64('Parecer sobre o transporte escolar. Recomenda nova licitação.'), mime: 'text/plain', nome_arquivo: 'parecer.txt' });
const idParecer = r.criados[0].id;
assert.equal(r.na_fila, 0);
let est = await ac('estado');
assert.deepEqual([est.ia.leitura, est.ia.analise, est.ia.fila.na_fila], [null, null, 0]);
await recusa(ac('enfileirar', { escopo: 'doc', id: idParecer }), /IA do acervo/);

// 2) Provedor, catálogo e orçamento (etapa 2); a configuração só aceita modelos do catálogo.
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o', nome: 'GPT-4o', entrada: 2.5, saida: 10 }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const TAX = { tipos: ['Ofício', 'Parecer', 'Recomendação'], areas: ['Educação', 'Saúde'], assuntos: ['Licitação', 'Transporte escolar'], naturezas: ['Extrajudicial'] };
const IA = { leitura: { provedor: 'openai', modelo: 'gpt-4o' }, analise: { provedor: 'openai', modelo: 'gpt-4o' }, pontos: true, automatico: true };
await recusa(ac('ia_salvar', { ia: { ...IA, analise: { provedor: 'openai', modelo: 'fora-do-catalogo' } }, taxonomia: TAX }), /catálogo/);
await recusa(ac('ia_salvar', { ia: IA, taxonomia: { ...TAX, tipos: [] } }), /tipos|lista/i);
await como('envia@teste.dev');
await recusa(ac('ia_salvar', { ia: IA, taxonomia: TAX }), /Configurar|configura/i);
await como('admin@teste.dev');
await ac('ia_salvar', { ia: IA, taxonomia: TAX });
est = await ac('estado');
assert.deepEqual(est.ia.taxonomia.tipos, TAX.tipos);
assert.equal(est.modelos.length, 1, 'quem configura recebe os modelos do órgão');

// 3) Imagem enviada com "analisar sozinho": vai à fila; a IA lê, classifica e faz a ementa.
const png = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#fff' } }).png().toBuffer();
await como('envia@teste.dev');
r = await ac('enviar', { base64: png.toString('base64'), mime: 'image/png', nome_arquivo: 'oficio-digitalizado.png' });
const idImagem = r.criados[0].id;
assert.equal(r.na_fila, 1);
let f = await ac('processar_fila');
assert.equal(f.restantes, 0);
// 6.67: a análise automática do envio entra na barra de tarefas de quem enviou (uma tarefa por dia, que soma os envios).
{
    const ts = (await db.collection('labTarefas').where('origem', '==', 'envio').get()).docs;
    assert.equal(ts.length, 1);
    assert.deepEqual([ts[0].data().total, ts[0].data().feitos, ts[0].data().erros], [1, 1, 0]);
    assert.match(ts[0].data().nome, /^Análise dos envios de \d\d\/\d\d$/);
    assert.equal((await ac('tarefa_detalhe', { id: ts[0].id })).itens[0].id, idImagem);
}
let d = await ac('abrir', { id: idImagem });
assert.equal(d.analise.ia.situacao, 'concluido');
assert.equal(d.arquivo.tem_texto, true, 'a leitura da imagem virou texto');
assert.match((await ac('texto', { id: idImagem, formato: 'texto' })).conteudo, /OFÍCIO Nº 45\/2026/);
assert.equal(d.analise.classificacao.tipo, 'Ofício', 'só valores da taxonomia do órgão');
assert.equal(d.analise.ementa.numero, '12/2026');
assert.ok(d.analise.pontos, 'pontos relevantes ligados');
assert.ok(d.analise.ia.custo_brl > 0);
assert.equal(d.pode_revisar, false, 'quem só envia não revisa');
await recusa(ac('revisar', { id: idImagem, tipo: 'classificacao', valor: { tipo: 'Parecer' } }), /cura o acervo/);
assert.deepEqual((await ac('listar', { q: 'transporte escolar' })).itens.map((i) => i.id).includes(idImagem), true, 'texto lido entra na busca');
assert.equal((await ac('listar', { tipo: 'Ofício' })).itens.length, 1);

// 3b) 6.75: campos por regra, sem IA. O texto lido da imagem já tem os seus; o documento de texto entra com tipo,
// número, data, processo (dígito conferido), CNPJ, valores e normas; CPF só é contado; a busca acha pelos dígitos.
assert.deepEqual([d.campos.tipo_documento, d.campos.numero], ['Ofício', '45/2026']);
{
    const usoAntes = (await db.collection('labUso').get()).size;
    const texto = 'RECOMENDAÇÃO Nº 7/2025\nPorto Alegre, 3 de fevereiro de 2025.\n\nNo processo 0000001-83.2024.8.21.0001 (e no inválido 1234567-00.2024.8.21.0001), a empresa de CNPJ 11.222.333/0001-81 recebeu R$ 1.234,56, em desacordo com a Lei nº 14.133/2021. CPF 529.982.247-25.\n\nDocumento assinado digitalmente por Fulano.';
    r = await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: 'rec.txt', sem_ia: true });
    const idRec = r.criados[0].id;
    let c = await ac('abrir', { id: idRec });
    assert.deepEqual([c.campos.tipo_documento, c.campos.numero, c.campos.data, c.data_documento], ['Recomendação', '7/2025', '2025-02-03', '2025-02-03']);
    assert.deepEqual([c.campos.processos, c.campos.cnpjs, c.campos.valores, c.campos.normas, c.campos.cpfs], [['0000001-83.2024.8.21.0001'], ['11.222.333/0001-81'], ['R$ 1.234,56'], ['Lei nº 14.133/2021'], 1]);
    assert.ok(!JSON.stringify((await db.doc(`labDocs/${idRec}`).get()).data().campos).includes('529'), 'CPF não é guardado nos campos');
    assert.deepEqual((await ac('listar', { q: '00000018320248210001' })).itens.map((i) => i.id), [idRec], 'acha pelo número só com dígitos');
    assert.equal((await db.collection('labUso').get()).size, usoAntes, 'nenhuma chamada de IA');
    // Documento de antes da regra: quem cura extrai em bloco; quem só envia, não; abrir também preenche.
    await db.doc(`labDocs/${idRec}`).update({ campos: admin.firestore.FieldValue.delete(), data_documento: null });
    await recusa(ac('campos_regra', {}), /cura o acervo/);
    await como('admin@teste.dev');
    const cr = await ac('campos_regra', {});
    assert.equal(cr.proximo, null);
    assert.ok(cr.feitos >= 1);
    assert.equal((await db.doc(`labDocs/${idRec}`).get()).data().campos.numero, '7/2025');
    assert.equal((await ac('campos_regra', {})).feitos, 0, 'quem já tem não é refeito');
    await db.doc(`labDocs/${idRec}`).update({ campos: admin.firestore.FieldValue.delete() });
    c = await ac('abrir', { id: idRec });
    assert.equal(c.campos.numero, '7/2025', 'abrir preenche o documento antigo');
    await ac('excluir', { id: idRec });

    // 3c) 6.76: "a IA escreve a regra, o script executa". Uma chamada propõe regras a partir da amostra; nada é
    // gravado até salvar; aplicar classifica sem IA só o que não tem classificação da IA nem de pessoa.
    await recusa(ac('regras_salvar', { regras: [{ contem: ['transporte'], tipo: 'Inexistente' }] }), /taxonomia/);
    r = await ac('enviar', { base64: b64('Anotações sobre o transporte escolar rural e as rotas.'), mime: 'text/plain', nome_arquivo: 'anotacoes.txt', sem_ia: true });
    const idNota = r.criados[0].id;
    assert.ok(!(await ac('abrir', { id: idNota })).analise.classificacao, 'sem cabeçalho e sem regra, fica sem classificação');
    r = await ac('enviar', { base64: b64('Comunicado interno sobre as férias coletivas.'), mime: 'text/plain', nome_arquivo: 'interno.txt' });
    const idInterno = r.criados[0].id;
    assert.equal((await ac('processar_fila')).restantes, 0);
    const usoRegras = async () => (await db.collection('labUso').where('finalidade', '==', 'acervo_regras').get()).size;
    const s = await ac('regras_sugerir', {});
    assert.deepEqual(s.propostas.map((x) => [x.assunto, x.area, x.tipo, x.origem]), [['Transporte escolar', 'Educação', null, 'ia']], 'a regra com valor fora da taxonomia é descartada');
    assert.ok(s.amostra >= 3 && s.custo_brl > 0);
    assert.equal(await usoRegras(), 1, 'uma chamada de IA para o lote todo');
    const sim = await ac('regras_aplicar', { simular: true, regras: s.propostas });
    assert.ok(sim.classificados >= 1 && sim.exemplos.some((x) => x.assunto === 'Transporte escolar'));
    assert.ok(!(await ac('abrir', { id: idNota })).analise.classificacao, 'testar não grava');
    await como('envia@teste.dev');
    await recusa(ac('regras_salvar', { regras: s.propostas }), /Configurar/);
    await recusa(ac('regras_sugerir', {}), /Configurar/);
    await recusa(ac('regras_aplicar', {}), /cura o acervo/);
    await como('admin@teste.dev');
    await ac('regras_salvar', { regras: s.propostas });
    assert.equal((await ac('estado')).regras.length, 1);
    const ap = await ac('regras_aplicar', {});
    assert.ok(ap.classificados >= 1 && ap.proximo === null);
    c = await ac('abrir', { id: idNota });
    assert.deepEqual([c.analise.classificacao.assunto, c.analise.classificacao.area, c.analise.classificacao.por_regra, c.analise.classificacao.regra], ['Transporte escolar', 'Educação', true, ['Transporte escolar']]);
    const img = (await ac('abrir', { id: idImagem })).analise.classificacao;
    assert.ok(img.modelo && !img.por_regra, 'a classificação da IA não é trocada pela regra');
    r = await ac('enviar', { base64: b64('RECOMENDAÇÃO Nº 9/2025\n\nRotas do transporte escolar.'), mime: 'text/plain', nome_arquivo: 'rotas.txt', sem_ia: true });
    c = await ac('abrir', { id: r.criados[0].id });
    assert.deepEqual([c.analise.classificacao.tipo, c.analise.classificacao.assunto, c.analise.classificacao.regra], ['Recomendação', 'Transporte escolar', ['Transporte escolar', 'Tipo do cabeçalho']], 'documento novo entra classificado, sem IA');
    assert.equal(await usoRegras(), 1, 'aplicar e classificar na entrada não chamam a IA');
    for (const id of [idNota, idInterno, r.criados[0].id]) await ac('excluir', { id });
    await como('envia@teste.dev');
}

// 4) Quem só lê não pede análise nem roda a fila.
await como('le@teste.dev');
await recusa(ac('processar_fila'), /atribuição/);
await recusa(ac('enfileirar', { escopo: 'todos' }), /cura|editar|atribuição/);
await como('admin@teste.dev');

// 5) Estimativa e análise em lote dos pendentes (o parecer de antes).
const e1 = await ac('estimar', { escopo: 'pendentes' });
assert.equal(e1.documentos, 1);
assert.ok(e1.estimativa_brl >= 0);
assert.equal((await ac('enfileirar', { escopo: 'pendentes' })).na_fila, 1);
await ac('processar_fila');
d = await ac('abrir', { id: idParecer });
assert.equal(d.analise.ia.situacao, 'concluido');

// 6) Revisão de quem cura fica: a IA refaz a ementa, mas não toca a classificação revisada.
await recusa(ac('revisar', { id: idParecer, tipo: 'classificacao', valor: { tipo: 'Inventado' } }), /taxonomia/);
await ac('revisar', { id: idParecer, tipo: 'classificacao', valor: { tipo: 'Parecer', area: 'Educação', assunto: 'Transporte escolar', natureza: 'Extrajudicial' } });
await ac('enfileirar', { escopo: 'doc', id: idParecer });
await ac('processar_fila');
d = await ac('abrir', { id: idParecer });
assert.equal(d.analise.classificacao.tipo, 'Parecer');
assert.equal(d.analise.classificacao.revisado.por, 'Admin');
assert.equal(d.analise.ementa.revisado, undefined);
assert.ok(d.historico.some((h) => h.acao === 'revisado'));

// 7) "Não enviar à IA": fica fora da fila, mesmo com "analisar sozinho".
r = await ac('enviar', { base64: b64('Nota interna que não vai à IA.'), mime: 'text/plain', nome_arquivo: 'nota.txt', sem_ia: true });
assert.equal(r.na_fila, 0);

assert.equal((await ac('estimar', { escopo: 'todos' })).documentos, 2, 'todos menos o marcado');

// 8) Uso registrado no orçamento do órgão, por finalidade.
const usos = (await db.collection('labUso').where('organization_id', '==', 'org1').get()).docs.map((x) => x.data().finalidade);
assert.ok(usos.includes('acervo_leitura') && usos.includes('acervo_analise'), usos.join(','));

// 8b) A5: análise em lote. O envio (automático) espera o lote; o botão de um documento segue na hora; o lote é colhido,
// aplicado e cobrado pela metade do preço.
await ac('ia_salvar', { ia: { ...IA, lote: true }, taxonomia: TAX });
assert.equal((await ac('estado')).ia.lote, true);
r = await ac('enviar', { base64: b64('Parecer sobre licitação de merenda escolar no município.'), mime: 'text/plain', nome_arquivo: 'parecer-lote.txt' });
const idLote = r.criados[0].id;
await ac('processar_fila');
d = await ac('abrir', { id: idLote });
assert.equal(d.analise.ia.situacao, 'em_lote', 'a análise espera o lote');
const lote = (await db.collection('labLotes').where('organization_id', '==', 'org1').get()).docs.map((x) => x.data());
assert.equal(lote.length, 1);
assert.equal(lote[0].situacao, 'enviado');
assert.ok(lote[0].docs[idLote] !== undefined);
await ac('processar_fila');
d = await ac('abrir', { id: idLote });
assert.equal(d.analise.ia.situacao, 'concluido', 'o lote foi colhido');
assert.equal(d.analise.ementa.sintese, 'Síntese simulada para teste.');
assert.equal(d.analise.ia.passos.analise.lote, true);
assert.equal((await db.collection('labLotes').where('organization_id', '==', 'org1').get()).docs[0].data().situacao, 'concluido');
const analises = (await db.collection('labUso').where('finalidade', '==', 'acervo_analise').get()).docs.map((x) => x.data());
const doLote = analises.find((x) => x.lote);
const avulsa = analises.find((x) => !x.lote);
assert.ok(doLote && avulsa, 'uso do lote registrado');
assert.ok(Math.abs(doLote.custo_usd - avulsa.custo_usd / 2) < 1e-9, 'lote pela metade do preço');
assert.ok(doLote.economia_brl > 0);
await ac('enfileirar', { escopo: 'doc', id: idLote });
await ac('processar_fila');
assert.equal((await ac('abrir', { id: idLote })).analise.ia.passos.analise.lote, undefined, 'Analisar de um documento segue na hora');
await ac('ia_salvar', { ia: IA, taxonomia: TAX });

const entrar = async (page, email, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, em, 'segredo123');
    }, email);
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-acervo-ia-${nome}.png`, fullPage: true }); };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio');

    // 9) Lista com a situação da IA e o tipo classificado; aba Análise; revisão pela tela.
    await page.getByRole('button', { name: /oficio-digitalizado/ }).waitFor();
    assert.ok(await page.getByText('Análise simulada do documento').count() > 0, 'assunto da ementa na lista');
    await foto(page, 'lista');
    await page.getByRole('button', { name: /oficio-digitalizado/ }).click();
    await page.getByRole('tab', { name: 'Análise' }).click();
    await page.getByRole('dialog').getByText('Síntese simulada para teste.').waitFor();
    await foto(page, 'analise');
    await page.getByRole('dialog').getByRole('button', { name: 'Revisar' }).first().click();
    await page.getByRole('dialog').getByLabel('Tipo').selectOption('Recomendação');
    await page.getByRole('button', { name: 'Salvar revisão' }).click();
    await page.getByRole('dialog').getByText(/Revisado por Admin/).waitFor();
    assert.equal((await db.doc(`labDocs/${idImagem}`).get()).data().classificacao.tipo, 'Recomendação');
    await page.keyboard.press('Escape');

    // 10) Análise em lote com estimativa.
    await page.getByRole('button', { name: 'Analisar com IA' }).click();
    await page.getByRole('dialog').getByText(/Custo estimado/).waitFor();
    await foto(page, 'lote');
    await page.keyboard.press('Escape');

    // 11) "Não enviar à IA" no documento.
    await page.getByRole('button', { name: /^nota/ }).click();
    await page.getByRole('tab', { name: 'Análise' }).click();
    await page.getByRole('dialog').getByText('Este documento está marcado para não ir à IA.').waitFor();
    await page.keyboard.press('Escape');

    // 12) Configuração no Painel Administrativo.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=acervo_ia`);
    await page.getByRole('tab', { name: 'IA do acervo' }).click();
    await page.locator('#ia-analise').waitFor();
    assert.equal(await page.locator('#ia-analise').getAttribute('data-valor'), 'openai::gpt-4o');
    assert.match(await page.locator('#tax-tipos').inputValue(), /Ofício\nParecer/);
    await foto(page, 'config');
    // 6.76: a regra salva aparece na configuração; "Testar sem gravar" mostra quantos seriam classificados.
    const regrasTela = page.locator('[data-regras-acervo]');
    await regrasTela.scrollIntoViewIfNeeded();
    assert.equal(await regrasTela.locator('[data-regra]').count(), 1);
    assert.match(await regrasTela.locator('[data-regra]').innerText(), /Proposta pela IA/);
    await regrasTela.locator('[data-testar-regras]').click();
    await regrasTela.locator('[data-teste-regras]').waitFor();
    assert.match(await regrasTela.locator('[data-teste-regras]').innerText(), /seriam classificados por regra/);
    assert.equal(await regrasTela.locator('[data-salvar-regras]').isDisabled(), true, 'sem mudança, não há o que salvar');
    await regrasTela.screenshot({ path: `${SHOTS}/laboratorio-acervo-ia-regras.png` });

    // 13) Quem só lê, no escuro: vê a análise, sem botão de lote nem de revisar.
    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'le@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await p2.getByRole('button', { name: /oficio-digitalizado/ }).waitFor();
    assert.equal(await p2.getByRole('button', { name: 'Analisar com IA' }).count(), 0);
    await p2.getByRole('button', { name: /oficio-digitalizado/ }).click();
    await p2.getByRole('tab', { name: 'Análise' }).click();
    await p2.getByRole('dialog').getByText('Síntese simulada para teste.').waitFor();
    assert.match(await p2.locator('[data-campos-regra]').innerText(), /Por regra, sem IA[\s\S]*45\/2026/);
    assert.equal(await p2.getByRole('dialog').getByRole('button', { name: 'Revisar' }).count(), 0);
    await p2.screenshot({ path: `${SHOTS}/laboratorio-acervo-ia-leitor-escuro.png`, fullPage: true });
    // 6.63: modelo "só em lote" (":batch") escolhido para a análise: a chamada direta usa o mesmo modelo sem o sufixo
    // (o provedor simulado recusa ":batch" com 404, como o real) e o uso registra o modelo chamado, a preço direto.
    await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o', nome: 'GPT-4o', entrada: 2.5, saida: 10 }, { id: 'gpt-4o:batch', nome: 'GPT-4o (lote)', entrada: 1.25, saida: 5 }] });
    await como('admin@teste.dev');
    await ac('ia_salvar', { ia: { ...IA, analise: { provedor: 'openai', modelo: 'gpt-4o:batch' } }, taxonomia: TAX });
    await ac('enfileirar', { escopo: 'doc', id: idParecer });
    const fb = await ac('processar_fila');
    assert.equal(fb.pausa, '');
    const pb = (await db.doc(`labDocs/${idParecer}`).get()).data();
    assert.equal(pb.ia.situacao, 'concluido', pb.ia.erro || '');
    assert.equal(pb.ia.passos.analise.modelo, 'gpt-4o:batch');
    const usoB = (await db.collection('labUso').where('modelo', '==', 'gpt-4o:batch').get()).docs.map((x) => x.data());
    assert.ok(usoB.length && usoB.every((u) => u.modelo_chamado === 'gpt-4o' && !u.erro), 'chamou o modelo direto');
    const usoD = (await db.collection('labUso').where('modelo', '==', 'gpt-4o').get()).docs.map((x) => x.data()).find((u) => u.finalidade === 'acervo_analise' && !u.lote && !u.erro);
    assert.equal(usoB[0].custo_brl, usoD.custo_brl, 'preço do modelo direto, não o do lote');
    // 6.64: modelos reserva na IA do acervo. O principal está sem crédito no provedor (402): a análise sai pela
    // reserva; sem reserva, a fila para com o motivo e o documento não vira erro.
    const CAT = [{ id: 'gpt-4o', nome: 'GPT-4o', entrada: 2.5, saida: 10 }, { id: 'gpt-sem-credito', nome: 'Sem crédito', entrada: 1, saida: 1 }];
    await ia('salvar_catalogo', { provedor: 'openai', modelos: CAT });
    const SEM = { provedor: 'openai', modelo: 'gpt-sem-credito' };
    await recusa(ac('ia_salvar', { ia: { ...IA, analise: SEM, analise_reservas: [{ provedor: 'openai', modelo: 'fora-do-catalogo' }] }, taxonomia: TAX }), /catálogo/);
    await ac('ia_salvar', { ia: { ...IA, analise: SEM, analise_reservas: [SEM, IA.analise, IA.analise] }, taxonomia: TAX });
    assert.deepEqual((await ac('estado')).ia.analise_reservas, [IA.analise], 'reserva sem repetir o principal nem a si mesma');
    await ac('enfileirar', { escopo: 'doc', id: idParecer });
    assert.equal((await ac('processar_fila')).pausa, '');
    const pr = (await db.doc(`labDocs/${idParecer}`).get()).data().ia;
    assert.equal(pr.situacao, 'concluido', pr.erro || '');
    assert.deepEqual([pr.passos.analise.modelo, pr.passos.analise.reserva], ['gpt-4o', true], 'a análise saiu pela reserva');
    await ac('ia_salvar', { ia: { ...IA, analise: SEM }, taxonomia: TAX });
    await ac('enfileirar', { escopo: 'doc', id: idParecer });
    assert.match((await ac('processar_fila')).pausa, /sem crédito/);
    const pp = (await db.doc(`labDocs/${idParecer}`).get()).data().ia;
    assert.deepEqual([pp.situacao, pp.erro || null], ['na_fila', null], 'conta sem crédito pausa a fila, sem erro no documento');
    await ac('ia_salvar', { ia: IA, taxonomia: TAX });
    assert.equal((await ac('processar_fila')).restantes, 0);
    console.log('E2E Laboratório (etapa 4): ok');
} finally {
    await browser.close();
}
process.exit(0);
