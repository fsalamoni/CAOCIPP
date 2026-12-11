// E2E da etapa 5 do Laboratório (docs/LABORATORIO.md): busca por sentido e busca híbrida, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-busca.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Sem rede: `labTeste/ia_simulada` liga o provedor simulado do emulador, que dá vetores por palavras.
// Confere: sem modelo de busca, só palavras (com aviso); estimativa e vetorização do acervo; achado por
// sentido sem a palavra exata, com trecho e página; acesso conferido; troca de modelo (a busca segue no
// antigo até acabar); nova versão, "Não enviar à IA" e apagar de vez tiram os trechos; desligar; as telas.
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
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const b64 = (s) => Buffer.from(s).toString('base64');
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const trechos = async (docId) => (await db.collection('labTrechos').where('doc_id', '==', docId).get()).docs.map((x) => x.data());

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
await pessoa('le@teste.dev', 'Só Lê', { role: 'member', permissions: {} });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [
    { id: 'text-embedding-3-small', nome: 'Embedding pequeno', entrada: 0.02, capacidades: ['embedding'] },
    { id: 'text-embedding-3-large', nome: 'Embedding grande', entrada: 0.13, capacidades: ['embedding'] },
] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
await recusa(ac('vetores_salvar', { modelo: { provedor: 'anthropic', modelo: 'x' } }), /catálogo/);

// 1) Documentos (o texto do parecer está espalhado em duas páginas).
const enviar = async (nome, texto, extra = {}) => (await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: nome, ...extra })).criados[0].id;
const idParecer = await enviar('parecer-transporte.txt', 'Parecer sobre o contrato de transporte escolar do município. Conclusão: recomenda nova licitação para o transporte dos alunos das escolas rurais.');
const idLongo = await enviar('relatorio-rotas.txt', `Relatório das rotas. ${'Análise detalhada das rotas e dos veículos. '.repeat(200)}\n\nFim do relatório.`);
const idOficio = await enviar('oficio-saude.txt', 'Ofício encaminhando denúncia sobre falta de medicamentos na unidade básica de saúde.');
const idSigilo = await enviar('nota-reservada.txt', 'Nota reservada sobre a licitação escolar e o transporte de alunos.', { acesso: { modo: 'restrito' } });

// 2) Sem modelo de busca: só palavras, com aviso; nenhum trecho.
let b = await ac('buscar', { q: 'licitações escolares' });
assert.match(b.aviso, /não está ligada/);
assert.equal(b.itens.length, 0, 'sem a palavra exata, só palavras não acha');
assert.equal((await db.collection('labTrechos').get()).size, 0);

// 3) Estimativa e vetorização do acervo pelo modelo escolhido.
const M1 = { provedor: 'openai', modelo: 'text-embedding-3-small' };
const est = await ac('vetores_estimar', { modelo: M1, peso_palavras: 1, peso_sentido: 1 });
assert.deepEqual([est.documentos, est.troca], [4, false]);
assert.ok(est.estimativa_brl >= 0);
assert.equal((await ac('vetores_salvar', { modelo: M1, peso_palavras: 1, peso_sentido: 1 })).na_fila, 4);
await ac('processar_fila');
const tp = await trechos(idLongo);
assert.ok(tp.length >= 2, 'texto longo vira vários trechos');
assert.ok(tp.every((t) => t.modelo_chave === 'openai::text-embedding-3-small' && t.vetor_768), 'vetor no campo da dimensão');
assert.equal((await db.doc(`labDocs/${idLongo}`).get()).data().vetores.trechos, tp.length);
assert.ok((await db.collection('labUso').where('finalidade', '==', 'acervo_vetores').get()).size >= 4, 'vetorização registrada no uso');

// 4) Busca híbrida: acha por sentido sem a palavra exata, com trecho e página; o restrito não aparece para quem não vê.
b = await ac('buscar', { q: 'licitações escolares' });
assert.equal(b.aviso, null);
const achou = (lista, id) => lista.find((i) => i.id === id);
assert.equal(achou(b.itens, idParecer)?.achado.sentido, true, 'achado por sentido');
assert.equal(achou(b.itens, idParecer).achado.palavras, false, 'sem a palavra exata');
assert.ok(achou(b.itens, idParecer).achado.trecho.pag_ini >= 1);
assert.ok(!achou(b.itens, idOficio), 'o que não tem relação fica de fora');
assert.ok(b.itens.some((i) => i.id === idSigilo), 'quem envia vê o próprio restrito');
assert.ok((await db.collection('labUso').where('finalidade', '==', 'acervo_busca').get()).size >= 1);
b = await ac('buscar', { q: 'medicamentos', tipo: 'Parecer' });
assert.equal(b.itens.length, 0, 'filtros valem também para o que vem por sentido');
await como('le@teste.dev');
b = await ac('buscar', { q: 'licitações escolares' });
assert.ok(!b.itens.some((i) => i.id === idSigilo), 'restrito escondido na busca por sentido');
await recusa(ac('vetores_salvar', { modelo: M1 }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');

// 5) Troca de modelo: alvo novo; a busca segue no antigo até terminar; no fim o novo vale e o antigo vai à limpeza.
const M2 = { provedor: 'openai', modelo: 'text-embedding-3-large' };
const est2 = await ac('vetores_estimar', { modelo: M2, peso_palavras: 1, peso_sentido: 2 });
assert.deepEqual([est2.documentos, est2.troca], [4, true]);
await ac('vetores_salvar', { modelo: M2, peso_palavras: 1, peso_sentido: 2 });
let e = await ac('estado');
assert.deepEqual([e.vetores.ativo, e.vetores.alvo, e.vetores.faltam_troca], [M1, M2, 4]);
assert.ok(achou((await ac('buscar', { q: 'licitações escolares' })).itens, idParecer), 'busca no modelo antigo durante a troca');
await ac('processar_fila');
e = await ac('estado');
assert.deepEqual([e.vetores.ativo, e.vetores.alvo, e.vetores.peso_sentido], [M2, null, 2]);
const vcfg = (await db.doc('labConfig/org1').get()).data().vetores;
assert.deepEqual([vcfg.limpar, vcfg.limpar_pendente], [['openai::text-embedding-3-small'], true]);
assert.ok(achou((await ac('buscar', { q: 'licitações escolares' })).itens, idParecer), 'busca no modelo novo');
assert.ok((await db.doc(`labDocs/${idParecer}`).get()).data().ia.passos.analise === undefined, 'só vetores: a análise não foi pedida');

// 5b) A4: reordenação por um modelo de texto do catálogo; modelo fora do catálogo é recusado.
await ia('salvar_catalogo', { provedor: 'openai', modelos: [
    { id: 'text-embedding-3-small', nome: 'Embedding pequeno', entrada: 0.02, capacidades: ['embedding'] },
    { id: 'text-embedding-3-large', nome: 'Embedding grande', entrada: 0.13, capacidades: ['embedding'] },
    { id: 'gpt-4.1-mini', nome: 'Mini', entrada: 0.4, saida: 1.6, capacidades: ['texto'] },
] });
const RE = { provedor: 'openai', modelo: 'gpt-4.1-mini' };
await recusa(ac('vetores_salvar', { modelo: M2, peso_palavras: 1, peso_sentido: 2, reordenar: { provedor: 'openai', modelo: 'nao-existe' } }), /reordenar/);
await ac('vetores_salvar', { modelo: M2, peso_palavras: 1, peso_sentido: 2, reordenar: RE });
assert.deepEqual((await ac('estado')).vetores.reordenar, RE);
const br = await ac('buscar', { q: 'licitações escolares' });
assert.equal(br.reordenado, true, 'resultados reordenados');
assert.ok(achou(br.itens, idParecer));
assert.ok((await db.collection('labUso').where('finalidade', '==', 'acervo_reordenar').get()).size >= 1, 'reordenação no registro de uso');
await ac('vetores_salvar', { modelo: M2, peso_palavras: 1, peso_sentido: 2, reordenar: null });
assert.equal((await ac('buscar', { q: 'licitações escolares' })).reordenado, false);

// 5c) F1: resumo do documento em cada trecho. Só entram os já vetorizados que têm análise; o trecho passa a ser
// achado pelo assunto do documento, que não está no texto dele. Desligar não refaz nada.
await db.doc(`labDocs/${idOficio}`).update({ ementa: { assunto: 'Fiscalização de frota municipal', sintese: 'Vistoria dos ônibus terceirizados.' }, classificacao: { tipo: 'Relatório' } });
assert.ok(!achou((await ac('buscar', { q: 'fiscalização frota ônibus terceirizados' })).itens, idOficio), 'sem o resumo, o assunto não acha o trecho');
const CTX = { modelo: M2, peso_palavras: 1, peso_sentido: 2, contexto: true };
assert.deepEqual([(await ac('vetores_estimar', CTX)).documentos, (await ac('vetores_estimar', { ...CTX, contexto: false })).documentos], [1, 0]);
assert.equal((await ac('vetores_salvar', CTX)).na_fila, 1);
await ac('processar_fila');
assert.equal((await ac('estado')).vetores.contexto, true);
assert.deepEqual([(await db.doc(`labDocs/${idOficio}`).get()).data().vetores.contexto, (await db.doc(`labDocs/${idParecer}`).get()).data().vetores.contexto], [true, false]);
assert.equal(achou((await ac('buscar', { q: 'fiscalização frota ônibus terceirizados' })).itens, idOficio)?.achado.sentido, true, 'com o resumo, o assunto acha o trecho');
assert.equal((await ac('vetores_estimar', CTX)).documentos, 0, 'nada a refazer');
assert.equal((await ac('vetores_salvar', { ...CTX, contexto: false })).na_fila, 0);

// 5d) F2: aviso de tese parecida (com a busca por sentido ligada). Quem não vê a tese parecida não é avisado dela.
const TESE = 'O aditivo que supera o limite legal de acréscimo do contrato exige nova licitação, salvo fato imprevisível comprovado nos autos.';
const t1 = await ac('tese_guardar', { titulo: 'Aditivo acima do limite exige nova licitação', texto: TESE });
assert.equal(t1.criados.length, 1);
await db.doc(`labDocs/${t1.criados[0].id}`).update({ 'ia.situacao': 'na_fila', 'ia.so_vetores': true, 'ia.pedido_por_uid': uid, 'ia.pedido_por': 'Admin' });
await ac('processar_fila');
let t2 = await ac('tese_guardar', { titulo: 'Aditivo além do limite legal pede nova licitação', texto: `${TESE} Vale também para obras.` });
assert.deepEqual(t2.parecidas, [{ id: t1.criados[0].id, titulo: 'Aditivo acima do limite exige nova licitação' }]);
assert.equal(t2.criados, undefined, 'nada guardado até a pessoa confirmar');
assert.equal((await ac('tese_guardar', { titulo: 'Prazo de resposta a ofício do órgão', texto: 'O prazo para responder requisição do órgão é de dez dias úteis, prorrogável uma vez mediante pedido fundamentado.' })).criados.length, 1, 'tese sem relação entra direto');
t2 = await ac('tese_guardar', { titulo: 'Aditivo além do limite legal pede nova licitação', texto: `${TESE} Vale também para obras.`, mesmo_assim: true });
assert.equal(t2.criados.length, 1, 'guardar mesmo assim');

// 6) Nova versão, "Não enviar à IA" e apagar de vez tiram os trechos.
await ac('enviar', { base64: b64('Ofício novo sobre vacinas.'), mime: 'text/plain', nome_arquivo: 'oficio-v2.txt', doc_id: idOficio });
assert.equal((await trechos(idOficio)).length, 0);
await ac('editar', { id: idSigilo, titulo: 'nota-reservada', acesso: { modo: 'restrito' }, sem_ia: true });
assert.equal((await trechos(idSigilo)).length, 0);
await ac('excluir', { id: idParecer });
assert.ok(!(await ac('buscar', { q: 'licitações escolares' })).itens.some((i) => i.id === idParecer), 'na lixeira, fora da busca');
await ac('restaurar', { id: idParecer });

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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-busca-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await page.getByLabel('Palavras').fill('licitações escolares');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByText(/Achado por .*sentido/).first().waitFor();
    await page.getByText('Por relevância: palavras e sentido', { exact: false }).waitFor();
    await foto(page, 'resultado');

    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=acervo_ia`);
    await page.getByRole('tab', { name: 'IA do acervo' }).click();
    await page.locator('#busca-modelo').waitFor();
    assert.equal(await page.locator('#busca-modelo').getAttribute('data-valor'), 'openai::text-embedding-3-large');
    assert.equal(await page.locator('#busca-contexto').isChecked(), false);
    await page.locator('#busca-contexto').check();
    // Escolha pela lista completa (a mesma tabela do catálogo), com o tipo indicado.
    await page.locator('#busca-modelo').click();
    await page.locator('[data-escolha-modelo="busca-modelo"] [data-tipo-indicado="embedding"]').waitFor();
    await page.locator('[data-escolha-modelo="busca-modelo"] tr[data-modelo="text-embedding-3-small"]').click();
    assert.equal(await page.locator('#busca-modelo').getAttribute('data-valor'), 'openai::text-embedding-3-small');
    await page.getByRole('button', { name: 'Salvar busca por sentido' }).click();
    await page.getByText(/vão receber vetores do modelo/).waitFor();
    await foto(page, 'config');
    await page.getByRole('button', { name: 'Cancelar' }).last().click();

    // 8) Desligar: sem modelo, a busca volta a ser só por palavras.
    await ac('vetores_salvar', { modelo: null, peso_palavras: 1, peso_sentido: 1 });
    b = await ac('buscar', { q: 'transporte' });
    assert.match(b.aviso, /não está ligada/);
    assert.equal(b.itens[0].id, idParecer, 'palavras continuam valendo');
    assert.equal((await db.collection('labDocs').where('vetores.chave', '==', 'openai::text-embedding-3-large').get()).size, 0);

    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'le@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await p2.getByRole('button', { name: /oficio-saude/ }).waitFor();
    await p2.screenshot({ path: `${SHOTS}/laboratorio-busca-leitor-escuro.png`, fullPage: true });
    console.log('E2E Laboratório (etapa 5): ok');
} finally {
    await browser.close();
}
process.exit(0);
