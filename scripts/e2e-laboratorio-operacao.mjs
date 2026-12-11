// E2E da etapa 15 do Laboratório (docs/LABORATORIO.md 6.18): operação, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-operacao.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: compartilhar conversa só de leitura (atribuição, fonte que a colega não vê, nova pergunta
// descompartilha); lixeira (restaurar, apagar de vez); retenção do órgão e a rotina diária; cota de
// perguntas por pessoa por dia; painel da plataforma (uso por órgão, saúde dos modelos, RIPD) e
// exclusão dos dados do órgão; as telas no PC, no escuro e no celular.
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
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const b64 = (s) => Buffer.from(s).toString('base64');
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    return r;
};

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
const usa = await pessoa('usa@teste.dev', 'Usa o Assistente', { role: 'member', permissions: { laboratorio_usar: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
const leId = (await admin.auth().getUserByEmail('le@teste.dev')).uid;

// 1) Compartilhar: só com quem usa o assistente; a colega lê e não pergunta na conversa.
const conv = (await perguntar('Quem é você?')).conversa;
const opcoes = await cv('compartilhar_opcoes', { conversa: conv });
assert.deepEqual(opcoes.colegas.map((x) => x.nome), ['Usa o Assistente'], 'só quem tem "Usar o assistente" aparece');
assert.ok(!JSON.stringify(opcoes).includes('@'), 'sem e-mail na lista de colegas');
await recusa(cv('compartilhar', { conversa: conv, com: leId }), /Usar o assistente/);
await cv('compartilhar', { conversa: conv, com: usa });
let lista = (await cv('listar')).conversas;
assert.deepEqual(lista.find((c) => c.id === conv).compartilhada_com, ['Usa o Assistente']);
assert.ok((await db.collection('notifications').where('user_id', '==', usa).where('entity_type', '==', 'lab_conversa').get()).size === 1, 'a colega recebeu aviso');
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_CONVERSA_COMPARTILHADA').get()).size === 1);
await como('usa@teste.dev');
const delas = (await cv('compartilhadas')).conversas;
assert.equal(delas.length, 1);
assert.equal(delas[0].dona, 'Admin');
await recusa(cv('enviar', { conversa: conv, pergunta: 'posso perguntar?' }), /não encontrada/);
await recusa(cv('compartilhar', { conversa: conv, com: uid }), /não encontrada/);
await como('admin@teste.dev');

// 2) Fonte que a colega não vê: o compartilhamento é recusado, com o nome da fonte.
const idSigilo = (await ac('enviar', { base64: b64('Nota reservada da apuração.'), mime: 'text/plain', nome_arquivo: 'nota-reservada.txt', acesso: { modo: 'restrito' } })).criados[0].id;
const convSigilo = (await perguntar('Quem é você?')).conversa;
const t0 = (await db.collection(`labConversas/${convSigilo}/turnos`).get()).docs[0];
await t0.ref.update({ fontes: [{ n: 1, doc_id: idSigilo, titulo: 'nota-reservada.txt', usada: true }] });
await recusa(cv('compartilhar', { conversa: convSigilo, com: usa }), /não vê esta fonte citada: nota-reservada\. A conversa não foi compartilhada/);
await t0.ref.update({ fontes: [{ n: 1, link: '/Organization?id=org1&tab=panorama', titulo: 'Panorama do órgão', usada: true }] });
await recusa(cv('compartilhar', { conversa: convSigilo, com: usa }), /Panorama do órgão/);

// 3) Nova pergunta descompartilha (a resposta pode trazer o que a colega não vê).
const nova = await cv('enviar', { conversa: conv, pergunta: 'Quem é você?' });
assert.equal(nova.descompartilhada, true);
await cv('rodar', { conversa: nova.conversa, turno: nova.turno });
await como('usa@teste.dev');
assert.equal((await cv('compartilhadas')).conversas.length, 0);
await como('admin@teste.dev');
await cv('compartilhar', { conversa: conv, com: usa });
await cv('compartilhar', { conversa: conv, com: usa, remover: true });
assert.equal((await cv('compartilhar_opcoes', { conversa: conv })).leitores.length, 0, 'retirar funciona');
await cv('compartilhar', { conversa: conv, com: usa });

// 4) Lixeira: apagar esconde e tira o compartilhamento; restaurar volta; apagar de vez só da lixeira.
await recusa(cv('apagar_de_vez', { conversa: conv }), /lixeira antes/);
await cv('apagar', { conversa: conv });
assert.ok(!(await cv('listar')).conversas.some((c) => c.id === conv));
assert.ok((await cv('lixeira')).conversas.some((c) => c.id === conv));
await recusa(cv('enviar', { conversa: conv, pergunta: 'oi' }), /na lixeira. Restaure/);
await como('usa@teste.dev');
assert.equal((await cv('compartilhadas')).conversas.length, 0, 'na lixeira, a colega deixa de ver');
await como('admin@teste.dev');
await cv('restaurar', { conversa: conv });
assert.ok((await cv('listar')).conversas.some((c) => c.id === conv));
await cv('apagar', { conversa: convSigilo });
await cv('apagar_de_vez', { conversa: convSigilo });
assert.equal((await db.doc(`labConversas/${convSigilo}`).get()).exists, false);
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_CONVERSA_APAGADA').get()).size === 1);

// 5) Retenção: só quem configura; limites; a rotina diária apaga o que passou do prazo.
await como('usa@teste.dev');
await recusa(cv('retencao_obter'), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
assert.equal((await cv('retencao_obter')).conversas_dias, 365);
await recusa(cv('retencao_salvar', { retencao: { conversas_dias: 10 } }), /30 a 1825/);
await cv('retencao_salvar', { retencao: { conversas_dias: 90 } });
assert.equal((await cv('retencao_obter')).conversas_dias, 90);
const velha = (await perguntar('Quem é você?')).conversa;
const lixoVelho = (await perguntar('Quem é você?')).conversa;
await cv('apagar', { conversa: lixoVelho });
const DIA = 86400_000;
await db.doc(`labConversas/${velha}`).update({ atualizada_em: new Date(Date.now() - 91 * DIA) });
await db.doc(`labConversas/${lixoVelho}`).update({ lixeira_em: new Date(Date.now() - 31 * DIA) });
await db.doc(`labConversas/${conv}`).update({ anexos: [{ id: 'a1', nome: 'velho.txt', texto: 'x', em: new Date(Date.now() - 31 * DIA).toISOString() }], anexo_mais_antigo: new Date(Date.now() - 31 * DIA) });
await db.collection('labUso').add({ organization_id: 'org1', provedor: 'openai', modelo: 'x', em: new Date(Date.now() - 6 * 366 * DIA), custo_brl: 0 });
const usoAntes = (await db.collection('labUso').get()).size;
const { aplicarRetencao } = req('./lib/laboratorio/conversasOperacao.js');
await aplicarRetencao(db, Date.now() + 120_000);
assert.equal((await db.doc(`labConversas/${velha}`).get()).exists, false, 'conversa parada além da retenção');
assert.equal((await db.doc(`labConversas/${lixoVelho}`).get()).exists, false, 'lixeira com mais de 30 dias');
assert.equal(((await db.doc(`labConversas/${conv}`).get()).data().anexos || []).length, 0, 'anexo com mais de 30 dias');
assert.equal((await db.doc(`labConversas/${conv}`).get()).exists, true, 'conversa recente fica');
assert.equal((await db.collection('labUso').get()).size, usoAntes - 1, 'uso com mais de 5 anos');

// 6) Cota de perguntas por pessoa por dia.
// Conta no horário de Brasília (labUsoMensal/{org}_{AAAA-MM}.turnos[DD][uid]); a cota padrão é 300.
const sp = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
const contador = db.doc(`labUsoMensal/org1_${sp.year}-${sp.month}`);
await contador.set({ turnos: { [sp.day]: { [usa]: 300 } } }, { merge: true });
await como('usa@teste.dev');
await recusa(cv('enviar', { pergunta: 'Quem é você?' }), /Limite da plataforma atingido: 300 perguntas/);
await como('admin@teste.dev');
await contador.set({ turnos: { [sp.day]: { [usa]: 0 } } }, { merge: true });

// 7) Painel da plataforma: uso por órgão, saúde dos modelos, RIPD; exclusão só com o módulo desligado.
await db.collection('labUso').add({ organization_id: 'org1', provedor: 'openai', modelo: 'gpt-4o-mini', em: new Date(), ms: 1200, custo_brl: 0.01, erro: null });
for (let i = 0; i < 3; i++) await db.collection('labUso').add({ organization_id: 'org1', provedor: 'openai', modelo: 'gpt-quebrado', em: new Date(), ms: 0, custo_brl: 0, erro: 'HTTP 503' });
const op = await plat('operacao');
const linha = op.orgaos.find((o) => o.id === 'org1');
assert.ok(linha && linha.ligado && linha.existe && linha.autorizado);
assert.equal(linha.retencao_dias, 90);
assert.ok(linha.conversas >= 1 && linha.docs >= 1);
assert.equal(op.meses.length, 12);
const sd = await plat('saude', { dias: 1 });
assert.equal(sd.modelos.find((m) => m.modelo === 'gpt-quebrado').situacao, 'fora');
assert.equal(sd.modelos.find((m) => m.modelo === 'gpt-4o-mini').situacao, 'ok');
const ripd = await plat('ripd');
assert.match(ripd.markdown, /RIPD/);
assert.match(ripd.markdown, /Órgão de Teste/);
assert.match(ripd.markdown, /\| Conformidade \(matriz\) \|/, 'B7: coluna da matriz');
assert.ok(!ripd.markdown.includes('Nota reservada'), 'sem conteúdo do acervo');
await recusa(plat('excluir_dados', { orgId: 'org1', confirmacao: 'Órgão de Teste' }), /desligado|excluído/);
// A colega não chega ao painel da plataforma.
await como('usa@teste.dev');
await recusa(plat('operacao'), /permiss|super|plataforma/i);
await como('admin@teste.dev');

// 8) Telas.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-operacao-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    // Dona: menu da conversa › Compartilhar, lixeira.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await page.getByRole('tab', { name: 'Assistente', exact: true }).click();
    await page.getByRole('button', { name: /Ações da conversa/ }).first().click();
    await page.getByRole('menuitem', { name: /Compartilhar/ }).click();
    await page.getByRole('dialog').getByText('Quem já pode ler').waitFor();
    await page.locator('#compartilhar-com').selectOption({ label: 'Usa o Assistente' });
    await page.locator('#compartilhar-enviar').click();
    await page.getByText('Conversa compartilhada. A pessoa recebeu um aviso.').waitFor();
    await page.getByRole('button', { name: 'Retirar Usa o Assistente' }).waitFor();
    await foto(page, 'compartilhar');
    await page.keyboard.press('Escape');
    const tmp = (await perguntar('Quem é você?')).conversa;
    await cv('apagar', { conversa: tmp });
    await page.locator('#assistente-lixeira').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restaurar' }).first().waitFor();
    await foto(page, 'lixeira');
    await page.getByRole('dialog').getByRole('button', { name: 'Restaurar' }).first().click();
    await page.getByText('Conversa restaurada.').waitFor();
    await page.getByRole('dialog').getByText('A lixeira está vazia.').waitFor();
    await page.keyboard.press('Escape');

    // Configuração: retenção.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=memoria`);
    await page.getByRole('tab', { name: 'Memória e retenção' }).click();
    await page.locator('#retencao-dias').waitFor();
    assert.equal(await page.locator('#retencao-dias').inputValue(), '90');
    await page.locator('#retencao-dias').fill('20');
    await page.getByText('Use de 30 a 1825 dias.').waitFor();
    await page.locator('#retencao-dias').fill('120');
    await page.locator('#retencao-salvar').click();
    await page.getByText('Retenção salva.').waitFor();
    await foto(page, 'retencao');

    // Plataforma: painel de operação.
    await page.goto(`${SITE}/Admin?secao=laboratorio`);
    await page.getByRole('heading', { name: 'Uso e custo por órgão' }).waitFor();
    await page.getByRole('rowheader', { name: 'Órgão de Teste' }).waitFor();
    await page.getByText('Fora do ar').first().waitFor();
    const download = page.waitForEvent('download');
    await page.locator('#op-ripd-baixar').click();
    assert.match((await download).suggestedFilename(), /^laboratorio-ripd-\d{4}-\d{2}-\d{2}\.md$/);
    await page.getByRole('heading', { name: 'Uso e custo por órgão' }).scrollIntoViewIfNeeded();
    await foto(page, 'plataforma');

    // Colega: "Compartilhadas comigo", só leitura, no escuro.
    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'usa@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await p2.getByRole('tab', { name: 'Assistente', exact: true }).click();
    await p2.getByText('Compartilhadas comigo').waitFor();
    await p2.getByRole('button', { name: /Quem é você\?.*De Admin/ }).click();
    await p2.getByText('De Admin · só leitura').waitFor();
    await p2.getByText(/compartilhou esta conversa com você para leitura/).waitFor();
    assert.equal(await p2.locator('#assistente-pergunta').count(), 0, 'sem caixa de pergunta na conversa da colega');
    await foto(p2, 'leitura-escuro');

    // Celular: painel de operação rola na horizontal sem quebrar a página.
    const p3 = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(p3, 'admin@teste.dev', '/Admin?secao=laboratorio');
    await p3.getByRole('heading', { name: 'Uso e custo por órgão' }).waitFor();
    const largura = await p3.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largura <= 400, `página sem rolagem lateral no celular (${largura}px)`);
    await p3.getByRole('heading', { name: 'Uso e custo por órgão' }).scrollIntoViewIfNeeded();
    await p3.screenshot({ path: `${SHOTS}/laboratorio-operacao-celular.png` });
    console.log('E2E Laboratório (etapa 15): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}

// 9) Desligado, o super-admin apaga os dados do Laboratório do órgão (confirmação pelo nome).
await cfg('desligar');
await recusa(plat('excluir_dados', { orgId: 'org1', confirmacao: 'outro nome' }), /digite exatamente: Órgão de Teste/);
const ex = await plat('excluir_dados', { orgId: 'org1', confirmacao: 'Órgão de Teste' });
assert.ok(ex.total > 0);
assert.equal((await db.collection('labConversas').where('organization_id', '==', 'org1').get()).size, 0);
assert.equal((await db.collection('labDocs').where('organization_id', '==', 'org1').get()).size, 0);
assert.equal((await db.doc('labConfig/org1').get()).exists, false);
assert.ok((await db.collection('auditLogs').where('action', '==', 'PLATFORM_LABORATORIO_DADOS_EXCLUIDOS').get()).size === 1);
console.log('E2E Laboratório (etapa 15, exclusão): ok');
process.exit(0);
