// E2E da etapa 6 do Laboratório (docs/LABORATORIO.md): fontes internas por vínculo, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-fontes.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: só quem configura cuida das regras; prévia e custo; a sincronização põe capa e documentos juntados
// (nunca minuta nem desentranhado) sem copiar o arquivo; sigilo restrito fora sem a marcação (D4); acesso ao
// vivo pelo módulo (lotação, sigilo, documento desentranhado depois, curador sem lotação não vê o PE);
// item de fonte não se edita; Consultas com documento aprovado; busca por sentido nos itens; excluir a regra
// tira os itens; as telas.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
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
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const fo = (action, extra) => chamar('laboratorioFontes')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const doc = (texto) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: texto }] }] });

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
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
const lotado = await pessoa('lotado@teste.dev', 'Lotado na Promotoria', { role: 'member', permissions: {} });
const outro = await pessoa('outro@teste.dev', 'Lotado no Gabinete', { role: 'member', permissions: {} });
await pessoa('curador@teste.dev', 'Curador sem lotação', { role: 'member', permissions: { acervo_curar: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true } });

// Dados dos módulos (como o PE e as Consultas gravam).
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria', ativa: true, lotacoes: [{ uid: lotado }] });
await db.doc('secUnidades/u2').set({ organization_id: 'org1', nome: 'Gabinete', ativa: true, lotacoes: [{ uid: outro }] });
await db.doc('secTipos/t1').set({ organization_id: 'org1', nome: 'Inquérito civil' });
const agora = admin.firestore.FieldValue.serverTimestamp();
await db.doc('secProcessos/p1').set({ organization_id: 'org1', numero: '000001/2026', assunto: 'Transporte escolar irregular', status: 'arquivado', sigilo: 'normal', tipo_id: 't1', unidade_atual: 'u1', unidades_historico: ['u1'], autuado_em: '2026-03-02T10:00:00Z', updated_at: agora });
await db.doc('secProcessos/p1/documentos/d1').set({ titulo: 'Parecer final', tipo: 'Parecer', status: 'juntado', origem: 'editor', conteudo_json: doc('Parecer sobre o transporte escolar: recomenda nova licitação das rotas rurais.'), juntado_em: '2026-03-05T10:00:00Z', sha256: 'a1' });
await db.doc('secProcessos/p1/documentos/d2').set({ titulo: 'Minuta em elaboração', tipo: 'Despacho', status: 'minuta', origem: 'editor', conteudo_json: doc('rascunho') });
await db.doc('secProcessos/p1/documentos/d3').set({ titulo: 'Ofício retirado', tipo: 'Ofício', status: 'juntado', origem: 'editor', conteudo_json: doc('ofício'), desentranhado: { em: '2026-03-06' } });
await db.doc('secProcessos/p2').set({ organization_id: 'org1', numero: '000002/2026', assunto: 'Investigação sigilosa', status: 'em_tramitacao', sigilo: 'restrito', tipo_id: 't1', unidade_atual: 'u1', unidades_historico: ['u1'], autuado_em: '2026-04-01T10:00:00Z', updated_at: agora });
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '00123/2026', matter_object: 'Contratação de merenda escolar', consultant: 'Prefeitura X', updated_at: agora });
await db.doc('processes/c1/documentos/m1').set({ titulo: 'Resposta à consulta', papel: 'minuta', situacao: 'aprovado', origem: 'editor', conteudo_json: doc('A contratação direta da merenda não se sustenta.') });
await db.doc('processes/c1/documentos/m2').set({ titulo: 'Minuta em correção', papel: 'minuta', situacao: 'elaboracao', origem: 'editor', conteudo_json: doc('rascunho') });

// 1) Só quem configura cuida das regras; regra inválida é recusada.
await como('lotado@teste.dev');
await recusa(fo('estado'), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
let e = await fo('estado');
assert.deepEqual([e.regras.length, e.opcoes.pe_ativo, e.opcoes.tipos_pe[0].nome], [0, true, 'Inquérito civil']);
await recusa(fo('salvar', { regra: { nome: 'x', modulo: 'pe', documentos: 'especies' } }), /tipo de documento/);

// 2) Prévia: o sigilo restrito fica fora; sem modelo, custo zero.
const regraPE = { nome: 'Processos do PE', modulo: 'pe', documentos: 'todos' };
const pv = await fo('previa', { regra: regraPE });
assert.deepEqual([pv.registros, pv.restritos_fora, pv.documentos, pv.estimativa_brl], [1, 1, 1, 0]);

// 3) Sincronização: capa e documento juntado, sem minuta, sem desentranhado, sem o restrito; nada copiado.
const { id: rPE } = await fo('salvar', { regra: regraPE });
assert.equal((await fo('sincronizar', { id: rPE })).terminou, true);
let itens = (await db.collection('labDocs').where('fonte.regra_id', '==', rPE).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
assert.deepEqual(itens.map((x) => x.fonte.documento_id || 'capa').sort(), ['capa', 'd1']);
const capa = itens.find((x) => !x.fonte.documento_id);
const parecer = itens.find((x) => x.fonte.documento_id === 'd1');
assert.match(capa.titulo, /Processo Eletrônico 000001\/2026/);
assert.equal(capa.arquivo.original_path, null, 'vínculo: nenhum arquivo copiado');
assert.ok(capa.inicio.includes('Tipo: Inquérito civil'));
assert.equal((await fo('estado')).regras[0].situacao.registros, 1);
// Sincronizar de novo não refaz nada (assinatura igual).
const antes = parecer.atualizado_em.toMillis();
await fo('sincronizar', { id: rPE });
assert.equal((await db.doc(`labDocs/${parecer.id}`).get()).data().atualizado_em.toMillis(), antes, 'sem mudança, sem regravação');

// 4) Acesso ao vivo pelo módulo.
const ve = async (email, id, q = '') => { await como(email); return (await ac('listar', { q })).itens.some((i) => i.id === id); };
assert.equal(await ve('lotado@teste.dev', parecer.id), true, 'lotado vê processo de sigilo normal');
assert.equal(await ve('outro@teste.dev', parecer.id), true, 'qualquer lotado vê sigilo normal');
assert.equal(await ve('curador@teste.dev', parecer.id), false, 'curador do acervo sem lotação não vê o PE');
await como('curador@teste.dev');
await recusa(ac('abrir', { id: parecer.id }), /não encontrado/);
await como('lotado@teste.dev');
const aberto = await ac('abrir', { id: parecer.id });
assert.deepEqual([aberto.fonte.modulo, aberto.fonte.registro_id, aberto.pode_editar, aberto.arquivo.tem_original], ['pe', 'p1', false, false]);
assert.match((await ac('texto', { id: parecer.id, formato: 'texto' })).conteudo, /nova licitação/);
await recusa(ac('baixar', { id: parecer.id, formato: 'original' }), /não tem arquivo/);
await como('admin@teste.dev');
await recusa(ac('editar', { id: parecer.id, titulo: 'x' }), /módulo de origem/);
await recusa(ac('excluir', { id: parecer.id }), /módulo de origem/);
assert.equal((await ac('listar', { origem: 'envio' })).itens.length, 0, 'filtro de origem');
// Sigilo muda para restrito no módulo: some na hora para quem não passou pela unidade, mesmo antes de sincronizar.
await db.doc('secProcessos/p1').update({ sigilo: 'restrito' });
assert.equal(await ve('outro@teste.dev', parecer.id), false, 'sigilo restrito sem a marcação: some na hora');
await como('admin@teste.dev');
await fo('salvar', { id: rPE, regra: { ...regraPE, incluir_restrito: true } });
assert.equal(await ve('lotado@teste.dev', parecer.id), true, 'com a marcação, quem passou pela unidade vê');
assert.equal(await ve('outro@teste.dev', parecer.id), false, 'e quem não passou continua sem ver');
await como('admin@teste.dev');
await fo('sincronizar', { id: rPE });
assert.equal((await db.collection('labDocs').where('fonte.regra_id', '==', rPE).get()).size, 3, 'com a marcação, o processo restrito também entra');
// Desentranhado no módulo: some na hora; sai do índice na sincronização.
await db.doc('secProcessos/p1/documentos/d1').update({ desentranhado: { em: '2026-03-07' } });
assert.equal(await ve('lotado@teste.dev', parecer.id), false, 'desentranhado some na hora');
await como('admin@teste.dev');
await db.doc('secProcessos/p1').update({ updated_at: admin.firestore.FieldValue.serverTimestamp() });
await fo('sincronizar', { id: rPE });
assert.equal((await db.doc(`labDocs/${parecer.id}`).get()).exists, false, 'desentranhado sai do índice');
await db.doc('secProcessos/p1/documentos/d1').update({ desentranhado: admin.firestore.FieldValue.delete() });
await db.doc('secProcessos/p1').update({ sigilo: 'normal', updated_at: admin.firestore.FieldValue.serverTimestamp() });

// 5) Consultas: capa e documento aprovado (a minuta em correção fica fora); membro do órgão vê.
const regraC = { nome: 'Consultas respondidas', modulo: 'consultas', documentos: 'especies', especies: ['aprovados'] };
const { id: rC } = await fo('salvar', { regra: regraC });
await fo('sincronizar', { id: rC });
itens = (await db.collection('labDocs').where('fonte.regra_id', '==', rC).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
assert.deepEqual(itens.map((x) => x.fonte.documento_id || 'capa').sort(), ['capa', 'm1']);
assert.equal(await ve('curador@teste.dev', itens.find((x) => x.fonte.documento_id === 'm1').id, 'merenda'), true);
await db.doc('processes/c1').update({ access_restriction: 'Sim' });
assert.equal(await ve('curador@teste.dev', itens.find((x) => x.fonte.documento_id === 'm1').id, 'merenda'), false, 'restrição de acesso: some na hora');
await db.doc('processes/c1').update({ access_restriction: false });

// 6) Busca por sentido nos itens de fonte (provedor simulado), com o acesso conferido.
await como('admin@teste.dev');
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'text-embedding-3-small', nome: 'Embedding pequeno', entrada: 0.02, capacidades: ['embedding'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
await ac('vetores_salvar', { modelo: { provedor: 'openai', modelo: 'text-embedding-3-small' }, peso_palavras: 1, peso_sentido: 1 });
await fo('sincronizar', { id: rPE });
await ac('processar_fila');
const novoParecer = (await db.collection('labDocs').where('fonte.documento_id', '==', 'd1').get()).docs[0];
assert.ok(novoParecer.data().vetores?.trechos >= 1, 'item de fonte vetorizado');
await como('lotado@teste.dev');
assert.ok((await ac('buscar', { q: 'licitações rurais' })).itens.some((i) => i.id === novoParecer.id && i.achado.sentido), 'achado por sentido');
await como('curador@teste.dev');
assert.ok(!(await ac('buscar', { q: 'licitações rurais' })).itens.some((i) => i.id === novoParecer.id), 'sentido também confere o acesso do módulo');

// 7) Telas.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-fontes-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=fontes');
    await page.getByRole('tab', { name: 'Fontes internas' }).click();
    await page.getByText('Processos do PE').waitFor();
    await foto(page, 'lista');
    await page.locator('#fonte-nova').click();
    await page.locator('#fonte-nome').fill('Pareceres arquivados');
    await page.locator('#fonte-situacoes').getByText('Arquivado').click();
    await page.locator('#fonte-documentos').selectOption('especies');
    await page.locator('#fonte-especies').fill('Parecer');
    await page.getByRole('button', { name: 'Ver prévia e custo' }).click();
    await page.getByText(/Entram/).waitFor();
    await foto(page, 'previa');
    await page.getByRole('button', { name: 'Confirmar e salvar' }).click();
    await page.getByText('Pareceres arquivados').waitFor();

    await entrar(page, 'lotado@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await page.getByText(/De Processo Eletrônico 000001\/2026/).first().waitFor();
    await foto(page, 'acervo');
    await page.getByRole('button', { name: /Parecer final/ }).first().click();
    await page.getByRole('link', { name: /Abrir em Processo Eletrônico/ }).waitFor();
    await foto(page, 'item');

    // 8) Excluir a regra tira os itens dela do acervo.
    await como('admin@teste.dev');
    await fo('excluir', { id: rC });
    assert.equal((await db.collection('labDocs').where('fonte.regra_id', '==', rC).get()).size, 0);
    assert.equal((await db.doc(`labFontes/${rC}`).get()).exists, false);
    console.log('E2E Laboratório (etapa 6): ok');
} finally {
    await browser.close();
}
process.exit(0);
