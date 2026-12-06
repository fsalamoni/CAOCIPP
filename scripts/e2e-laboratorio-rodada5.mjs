// E2E da rodada 5 do Laboratório (docs/LABORATORIO.md 6.37 a 6.41 e 6.43), nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-rodada5.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: E1 pergunta de esclarecimento (uma chamada, sem redator, nunca duas seguidas, desligável, botões na tela);
// E2 fora do escopo sem IA; E3 pseudonimização (o provedor não vê o CPF, a resposta volta com ele); E4 temperatura
// do agente chega ao provedor; E5 crítico por eixos (nota limitada pela fidelidade leva à reescrita).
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
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const usos = async () => (await db.collection('labUso').get()).size;
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    return { ...r, t: await turno(r.conversa, r.turno), ev: await eventos(r.conversa, r.turno) };
};

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'], nivel: 'rapido' }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
const base = { identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá!', tom: 'formal' }, modelos: { orquestrador: [M], redator: [M], critico: [M] }, nota_minima: 7 };
const salvar = (extra = {}) => cv('config_salvar', { config: { ...base, ...extra } });
await salvar();
let e = await cv('estado');
assert.deepEqual([e.config.esclarecer, e.config.pseudonimizar, e.config.fora_escopo.termos], [true, false, []], 'padrões da rodada 5');

// E1) Pedido ambíguo: uma chamada (o orquestrador), sem redator; a resposta é a pergunta, com as opções no turno.
let antes = await usos();
let r = await perguntar('Pedido ambíguo: faça a peça do caso.');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.deepEqual(r.t.esclarecimento, { pergunta: 'Qual peça você quer?', opcoes: ['Parecer', 'Ofício'] });
assert.match(r.t.resposta, /^Qual peça você quer\?\n\n- Parecer\n- Ofício/);
assert.equal(await usos() - antes, 1, 'só o orquestrador foi chamado');
assert.ok(r.ev.some((x) => x.tipo === 'esclarecimento' && /Antes de pesquisar, perguntei/.test(x.texto)));
assert.ok(!r.ev.some((x) => x.tipo === 'redacao'), 'o redator não rodou');
// Em seguida, mesmo com pedido ambíguo, não pergunta de novo: responde.
const convE1 = r.conversa;
r = await perguntar('Ainda ambíguo: Parecer', { conversa: convE1 });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.equal(r.t.esclarecimento, undefined, 'nunca duas perguntas seguidas');
assert.ok(r.ev.some((x) => x.tipo === 'redacao'));
// Desligado pelo órgão, o orquestrador nem conhece a ação.
await salvar({ esclarecer: false });
r = await perguntar('Outro pedido ambíguo.');
assert.equal(r.t.esclarecimento, undefined);
assert.ok(r.ev.some((x) => x.tipo === 'redacao'));

// E2) Fora do escopo: responde com a mensagem do órgão, sem IA; expressão parecida não barra.
await salvar({ fora_escopo: { termos: ['previsão do tempo', 'futebol'], mensagem: 'Só trato de assuntos do órgão.' } });
antes = await usos();
r = await perguntar('Qual a previsao do TEMPO para amanhã?');
assert.equal(r.t.status, 'concluido');
assert.match(r.t.resposta, /^Só trato de assuntos do órgão\.\n\n\*\(Resposta definida pelo órgão, sem uso de IA\.\)\*$/);
assert.equal(r.t.fora_escopo, 'previsão do tempo');
assert.equal(await usos(), antes, 'nenhuma chamada de IA');
r = await perguntar('Qual o tempo de serviço exigido?');
assert.equal(r.t.fora_escopo, undefined, 'só a expressão inteira barra');
assert.ok(await usos() > antes);

// E3) Pseudonimização: desligada, o CPF chega em claro ao provedor; ligada, vai a marca e a resposta volta com o CPF.
r = await perguntar('O CPF 123.456.789-09 consta do cadastro?');
assert.match(r.t.resposta, /CPF em claro chegou ao provedor/);
await salvar({ pseudonimizar: true });
r = await perguntar('O CPF 123.456.789-09 consta do cadastro?');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.doesNotMatch(r.t.resposta, /CPF em claro/, 'o provedor não viu o CPF');
assert.match(r.t.resposta, /O CPF informado é 123\.456\.789-09\./, 'a marca voltou a ser o CPF na resposta');
assert.doesNotMatch(r.t.resposta, /\[CPF_1\]/);
assert.ok(r.ev.some((x) => x.tipo === 'seguranca' && /1 dado\(s\) pessoal\(is\) \(CPF\)/.test(x.texto)));
await salvar();

// E4) Temperatura do agente chega ao provedor; valor fora da faixa é ajustado ao salvar.
await cv('perso_salvar', { perso: { agentes: [{ nome: 'Extrator', descricao: 'Extrai dados das fontes para o redator.', instrucoes: 'Extraia os dados.', temperatura: 0.14, ferramentas: [] }], skills: [], pipelines: [], perfis: [] } });
assert.equal((await cv('perso_obter')).perso.agentes[0].temperatura, 0.1);
r = await perguntar('Extraia os dados do caso.');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.match(r.t.resposta, /Agente com temperatura 0\.1\./);
await cv('perso_salvar', { perso: { agentes: [], skills: [], pipelines: [], perfis: [] } });

// E5) Crítico por eixos: nota 8 com fidelidade 6 vale 6 (abaixo da mínima 7) e leva à reescrita; a trilha mostra os eixos.
r = await perguntar('Explique a regra.', { esforco: 'profundo' });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.match(r.t.resposta, /^Resposta revisada\./);
assert.ok(r.ev.some((x) => x.tipo === 'critica' && /Crítico: nota 6\/10 \(fidelidade 6, citações 7, completude 8, clareza 9\)/.test(x.texto)), JSON.stringify(r.ev.filter((x) => x.tipo === 'critica')));

// E6) Banco de teses: a tese vira documento de texto do acervo, na coleção "Teses" (criada na primeira vez).
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const TESE = 'Aplica-se quando o aditivo contratual supera o limite legal de acréscimo. Fundamento: a alteração descaracteriza o objeto licitado.';
assert.equal((await cv('estado')).pode.guardar_tese, true);
let g = await ac('tese_guardar', { titulo: '  Aditivo acima do limite exige nova licitação ', texto: TESE });
assert.equal(g.criados.length, 1);
assert.equal(g.tese.restrita, false);
const colTeses = (await db.collection('labColecoes').where('organization_id', '==', 'org1').get()).docs.filter((c) => c.data().banco_teses);
assert.deepEqual(colTeses.map((c) => [c.id, c.data().nome]), [[g.tese.colecao, 'Teses']]);
const docTese = (await db.doc(`labDocs/${g.criados[0].id}`).get()).data();
assert.deepEqual([docTese.titulo, docTese.colecoes, docTese.etiquetas, docTese.arquivo.mime], ['Aditivo acima do limite exige nova licitação', [g.tese.colecao], ['tese'], 'text/markdown']);
assert.match(docTese.inicio, /Aplica-se quando o aditivo/);
// Igual de novo: avisa o repetido, sem criar; a coleção não se repete. Texto curto e título vazio são recusados.
g = await ac('tese_guardar', { titulo: 'Aditivo acima do limite exige nova licitação', texto: TESE });
assert.deepEqual([g.criados.length, g.duplicados.length], [0, 1]);
await assert.rejects(ac('tese_guardar', { titulo: 'Tese', texto: TESE }), /título/);
await assert.rejects(ac('tese_guardar', { titulo: 'Tese curta demais', texto: 'pouco' }), /curto demais/);
// Resposta que usou documento restrito: a tese nasce restrita a quem guardou.
await db.doc(`labDocs/${g.duplicados[0].existente.id}`).update({ acesso: { modo: 'restrito', uids: [] } });
g = await ac('tese_guardar', { titulo: 'Tese derivada de documento restrito', texto: `${TESE} Segunda versão.`, fontes: [g.duplicados[0].existente.id] });
assert.equal(g.tese.restrita, true);
assert.deepEqual((await db.doc(`labDocs/${g.criados[0].id}`).get()).data().acesso, { modo: 'restrito', uids: [] });
assert.equal((await db.collection('labColecoes').where('organization_id', '==', 'org1').get()).size, 1, 'uma coleção Teses só');
// Quem só usa o assistente não guarda tese (não tem "Enviar ao acervo").
const u2 = await admin.auth().createUser({ email: 'usa@teste.dev', password: 'segredo123' });
await db.doc(`users/${u2.uid}`).set({ email: 'usa@teste.dev', full_name: 'Usa', ...termos });
await db.doc(`userOrganizations/${u2.uid}_org1`).set({ id: `${u2.uid}_org1`, user_id: u2.uid, organization_id: 'org1', role: 'member', active: true, user_name: 'Usa', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
await signInWithEmailAndPassword(auth, 'usa@teste.dev', 'segredo123');
assert.equal((await cv('estado')).pode.guardar_tese, false);
await assert.rejects(ac('tese_guardar', { titulo: 'Tese de quem não envia', texto: TESE }), /Enviar ao acervo/);
await signInWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');

// Telas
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
const semRolagem = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sem rolagem lateral');
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    // A conversa da pergunta de esclarecimento: no último turno as opções viram botões; clicar envia a opção.
    const nova = await perguntar('Novo pedido ambíguo, para a tela.');
    assert.ok(nova.t.esclarecimento);
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 1 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await page.getByRole('button', { name: /^Novo pedido ambíguo/ }).click();
    const grupo = page.locator('[data-esclarecimento]');
    await grupo.getByRole('button', { name: 'Ofício' }).waitFor();
    await page.screenshot({ path: `${SHOTS}/laboratorio-r5-esclarecimento.png`, fullPage: true });
    await semRolagem(page);
    await grupo.getByRole('button', { name: 'Parecer' }).click();
    await page.getByText(/Não encontrei fontes no acervo|Segundo o acervo/).first().waitFor({ timeout: 60_000 });
    await page.locator('[data-esclarecimento]').waitFor({ state: 'detached' });

    // E6: "Guardar tese" abre o texto da resposta para revisar; salvo, vai para o Acervo.
    await page.locator('[data-guardar-tese]').last().click();
    await page.locator('#tese-titulo').fill('Tese guardada pela tela');
    assert.ok((await page.locator('#tese-texto').inputValue()).length > 40, 'o texto vem da resposta');
    await page.screenshot({ path: `${SHOTS}/laboratorio-r5-tese.png` });
    await semRolagem(page);
    await page.locator('#tese-guardar').click();
    await page.getByText('Tese guardada no Acervo, coleção Teses.').waitFor();
    const teseTela = (await db.collection('labDocs').where('titulo', '==', 'Tese guardada pela tela').get()).docs;
    assert.equal(teseTela.length, 1);

    // F2 (rodada 6): com a busca por sentido ligada, a tela avisa da tese parecida e só guarda com a confirmação.
    await ia('salvar_catalogo', { provedor: 'openai', modelos: [
        { id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'], nivel: 'rapido' },
        { id: 'text-embedding-3-small', nome: 'Embedding', entrada: 0.02, capacidades: ['embedding'] },
    ] });
    await ac('vetores_salvar', { modelo: { provedor: 'openai', modelo: 'text-embedding-3-small' }, peso_palavras: 1, peso_sentido: 1 });
    await teseTela[0].ref.update({ 'ia.situacao': 'na_fila', 'ia.so_vetores': true, 'ia.pedido_por_uid': uid, 'ia.pedido_por': 'Admin' });
    await ac('processar_fila');
    await page.locator('[data-guardar-tese]').last().click();
    await page.locator('#tese-titulo').fill('Tese guardada pela tela, outra');
    await page.locator('#tese-guardar').click();
    await page.locator('#tese-parecidas').getByText('Tese guardada pela tela', { exact: false }).waitFor();
    await page.screenshot({ path: `${SHOTS}/laboratorio-r6-tese-parecida.png` });
    await semRolagem(page);
    assert.equal((await db.collection('labDocs').where('titulo', '==', 'Tese guardada pela tela, outra').get()).size, 0, 'nada guardado antes da confirmação');
    await page.getByRole('button', { name: 'Guardar mesmo assim' }).click();
    await page.locator('#tese-titulo').waitFor({ state: 'detached' });
    assert.equal((await db.collection('labDocs').where('titulo', '==', 'Tese guardada pela tela, outra').get()).size, 1);
    await ac('vetores_salvar', { modelo: null, peso_palavras: 1, peso_sentido: 1 });

    // Configuração: a seção nova salva e volta; a temperatura aparece no editor de agente.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=assistente`);
    await page.locator('#asst-fora-termos').waitFor();
    await page.locator('#asst-fora-termos').fill('receita de bolo\nfutebol');
    await page.locator('#asst-pseudonimizar').click();
    await page.locator('#asst-salvar').click();
    await page.getByText('Assistente salvo.').waitFor();
    e = await cv('estado');
    assert.deepEqual([e.config.fora_escopo.termos, e.config.pseudonimizar, e.config.esclarecer], [['receita de bolo', 'futebol'], true, true]);
    await page.locator('#asst-economia').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/laboratorio-r5-config.png`, fullPage: true });
    await semRolagem(page);
    const escuro = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 1 });
    await entrar(escuro, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=assistente');
    await escuro.locator('#asst-fora-termos').waitFor();
    await escuro.locator('#asst-economia').scrollIntoViewIfNeeded();
    await escuro.screenshot({ path: `${SHOTS}/laboratorio-r5-config-celular-escuro.png` });
    await semRolagem(escuro);

    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=perso`);
    await page.locator('#perso-novo-agentes').click();
    await page.locator('#agente-temperatura').selectOption('0.1');
    await page.screenshot({ path: `${SHOTS}/laboratorio-r5-agente.png`, fullPage: true });
    await semRolagem(page);
    console.log('E2E Laboratório (rodada 5): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
