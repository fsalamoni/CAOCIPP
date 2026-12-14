// E2E de "Quem usa e limites" do assistente (docs/LABORATORIO.md, seção 6.90).
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-assistente-acesso.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (`labTeste/ia_simulada`).
// Confere: sem regra só o criador e quem tem a atribuição; "todos" com bloqueio; "lotações"; "liberar" grava a
// atribuição do vínculo; quem pode ver e salvar; limite próprio de gasto vale no servidor; o menu do membro
// mostra o Assistente pela regra; tela do Painel no PC (claro e escuro) e no celular.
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
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const vinculo = async (id) => (await db.doc(`userOrganizations/${id}_org1`).get()).data();

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const dono = user.uid;
await db.doc(`users/${dono}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: dono, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${dono}_org1`).set({ id: `${dono}_org1`, user_id: dono, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', user_email: 'admin@teste.dev', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${dono}`).set({ active: true });
const membro = async (email, nome, permissions = {}) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', role: 'member', active: true, user_name: nome, user_email: email, permissions, joined_at: new Date().toISOString() });
    return u.uid;
};
const ana = await membro('ana@teste.dev', 'Ana Lotada');
const bia = await membro('bia@teste.dev', 'Bia Gabinete');
const caio = await membro('caio@teste.dev', 'Caio Configura', { configure_assistente: true });
const dora = await membro('dora@teste.dev', 'Dora Custos', { configure_ia: true });
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria Regional', ativa: true, lotacoes: [{ uid: ana }], membros_uids: [ana] });
await db.doc('secUnidades/u2').set({ organization_id: 'org1', nome: 'Gabinete', ativa: true, lotacoes: [{ uid: bia }], membros_uids: [bia] });

await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true, theme_switcher: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50, pessoa_mes_brl: 5 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Cofrito' }, modelos: { orquestrador: [M], redator: [M] } } });

// 1) Sem regra: só o criador (e quem tem a atribuição). Antes desta mudança, o caso do órgão do Flavio.
assert.equal((await cfg('estado')).uso_assistente, 'dono');
assert.equal((await cfg('estado')).acesso_definido, false);
await como('ana@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, null);
assert.equal((await cv('estado')).pode.usar, false);
await recusa(cv('enviar', { pergunta: 'oi' }), /não foi liberado para você/);
await recusa(cfg('acesso'), /configura o assistente ou a inteligência artificial/);

// 2) Quem configura o assistente vê e muda; quem só configura a IA vê e muda limites, não a regra.
await como('caio@teste.dev');
let a = await cfg('acesso');
assert.equal(a.regra.modo, 'pessoas');
assert.equal(a.membros.length, 5);
assert.deepEqual(a.membros.find((m) => m.uid === ana).unidades, ['u1']);
assert.equal(a.membros.find((m) => m.dono).uid, dono);
assert.deepEqual(a.pode, { regra: true, limites: false });
await recusa(cfg('acesso_salvar', { limites: { [ana]: { mes_brl: 1 } } }), /Configurar a inteligência artificial/);
await recusa(cfg('acesso_salvar', { regra: { modo: 'lotacoes', unidades: [] } }), /ao menos uma lotação/);
await recusa(cfg('acesso_salvar', { regra: { modo: 'lotacoes', unidades: ['nao-existe'] } }), /ao menos uma lotação/);

// 3) Todos, menos a Bia (bloqueada). O criador não é bloqueável.
await cfg('acesso_salvar', { regra: { modo: 'todos' }, pessoas: { [bia]: 'bloquear', [dono]: 'bloquear' } });
const org = (await db.doc('organizations/org1').get()).data();
assert.deepEqual(org.laboratorio.acesso.bloqueados, [bia]);
assert.equal(org.laboratorio.assistente.ativo, true, 'salvar o acesso não mexe no liga/desliga');
// Quem ganhou o acesso recebe aviso e entra na auditoria; a Bia (sem acesso antes e depois) não.
const avisos = async (u) => (await db.collection('notifications').where('user_id', '==', u).where('subtype', '==', 'acesso_assistente').get()).docs.map((d) => d.data().title);
assert.deepEqual(await avisos(ana), ['O assistente foi liberado para você']);
assert.deepEqual(await avisos(bia), []);
const aud3 = (await db.collection('auditLogs').where('action', '==', 'LABORATORIO_ACESSO_SALVO').get()).docs.map((d) => d.data().details).find((x) => x.modo === 'todos');
assert.ok(aud3.ganharam.some((x) => x.uid === ana && x.nome === 'Ana Lotada') && aud3.perderam_total === 0, JSON.stringify(aud3));
await como('ana@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, 'todos');
assert.equal((await cv('estado')).pode.usar, true);
await como('bia@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, 'bloqueado');
await recusa(cv('enviar', { pergunta: 'oi' }), /bloqueou o seu acesso/);
await como('admin@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, 'dono');
assert.equal((await cfg('estado')).acesso_definido, true);

// 4) Lotações: só a Promotoria Regional. "Liberar" o Caio grava a atribuição do vínculo (a mesma de Atribuições).
await cfg('acesso_salvar', { regra: { modo: 'lotacoes', unidades: ['u1'] }, pessoas: { [bia]: 'regra', [caio]: 'liberar' } });
assert.equal((await vinculo(caio)).permissions.laboratorio_usar, true);
assert.equal((await vinculo(caio)).permissions.configure_assistente, true, 'as outras atribuições ficam');
a = await cfg('acesso');
assert.equal(a.membros.find((m) => m.uid === caio).escolha, 'liberar');
assert.equal(a.membros.find((m) => m.uid === bia).escolha, 'regra');
await como('ana@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, 'lotacao');
await como('bia@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, null);
await como('caio@teste.dev');
assert.equal((await cfg('estado')).uso_assistente, 'atribuicao');
// A colega compartilha conversa só com quem usa: a Bia (fora da lotação) não aparece.
await como('ana@teste.dev');
const conv = await cv('enviar', { pergunta: 'Qual o prazo de resposta de uma consulta?' });
await cv('rodar', { conversa: conv.conversa, turno: conv.turno });
const comp = await cv('compartilhar_opcoes', { conversa: conv.conversa });
assert.ok(!comp.colegas.some((x) => x.uid === bia) && comp.colegas.some((x) => x.uid === caio), JSON.stringify(comp.colegas));

// 5) Limite próprio de gasto (Dora: só Configurar a IA). Não passa do orçamento do órgão; vale no servidor.
await como('dora@teste.dev');
a = await cfg('acesso');
assert.deepEqual(a.pode, { regra: false, limites: true });
assert.deepEqual(a.orcamento, { mensal_brl: 50, pessoa_mes_brl: 5, pessoa_dia_brl: 0 });
await recusa(cfg('acesso_salvar', { regra: { modo: 'todos' } }), /Configurar o assistente/);
await recusa(cfg('acesso_salvar', { limites: { [ana]: { mes_brl: 80 } } }), /orçamento mensal/);
const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
await db.doc(`labUsoMensal/org1_${mes}`).set({ pessoas: { [ana]: { mes_brl: 0.01 } } }, { merge: true });
await cfg('acesso_salvar', { limites: { [ana]: { mes_brl: 0.01, dia_brl: 0 } } });
assert.deepEqual((await db.doc('labConfig/org1').get()).data().limites_pessoa[ana], { mes_brl: 0.01, dia_brl: 0 });
await como('ana@teste.dev');
const g = (await cv('estado')).meu_gasto;
assert.ok(g.mes_brl === 0.01 && g.limite_mes_brl === 0.01 && g.limite_dia_brl === 0, JSON.stringify(g));
const t = await cv('enviar', { pergunta: 'Outra pergunta para gastar' });
await cv('rodar', { conversa: t.conversa, turno: t.turno });
const turno = (await db.doc(`labConversas/${t.conversa}/turnos/${t.turno}`).get()).data();
const evs = (await db.collection(`labConversas/${t.conversa}/turnos/${t.turno}/eventos`).get()).docs.map((d) => d.data().texto).join(' | ');
assert.match(`${turno.erro || ''} ${evs}`, /limite de gasto com IA neste mês acabou/, JSON.stringify({ status: turno.status, erro: turno.erro, evs }));
// Voltar ao padrão tira o limite próprio.
await como('dora@teste.dev');
await cfg('acesso_salvar', { limites: { [ana]: null } });
assert.equal((await db.doc('labConfig/org1').get()).data().limites_pessoa?.[ana], undefined);
const audit = (await db.collection('auditLogs').where('action', '==', 'LABORATORIO_ACESSO_SALVO').get()).size;
assert.ok(audit >= 4, `auditoria: ${audit}`);

// 6) Telas: o Painel (PC claro e escuro, celular) e o menu do membro liberado pela lotação.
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
const foto = async (page, nome) => { await page.waitForTimeout(800); await page.screenshot({ path: `${SHOTS}/assistente-acesso-${nome}.png`, fullPage: true }); };
const semRolagemLateral = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'rolagem lateral na página');
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
const erros = [];
try {
    const URL_ACESSO = '/Organization?id=org1&tab=admin&secao=assistente&aba=acesso';
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(String(e)));
    await entrar(page, 'admin@teste.dev', URL_ACESSO);
    await page.getByRole('heading', { name: 'Quem pode conversar com o assistente' }).waitFor({ timeout: 60_000 });
    await page.getByText('Pessoas das lotações escolhidas').waitFor();
    await page.getByRole('combobox', { name: 'Acesso de Bia Gabinete' }).waitFor();
    await foto(page, 'pc');
    // Mudar para "todos" pela tela e salvar.
    await page.getByText('Todos os membros do órgão').click();
    await page.getByText(/5 de 5/).waitFor();
    await page.getByRole('combobox', { name: 'Acesso de Bia Gabinete' }).selectOption('bloquear');
    await page.getByText(/4 de 5/).waitFor();
    await page.locator('#acesso-salvar').click();
    await page.getByText(/foi salvo/).waitFor();
    assert.equal((await db.doc('organizations/org1').get()).data().laboratorio.acesso.modo, 'todos');
    await semRolagemLateral(page);

    const escuro = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    await escuro.addInitScript(() => localStorage.setItem('theme', 'dark'));
    await entrar(escuro, 'admin@teste.dev', URL_ACESSO);
    await escuro.getByRole('heading', { name: 'Pessoas' }).waitFor({ timeout: 60_000 });
    await foto(escuro, 'pc-escuro');

    const cel = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(cel, 'admin@teste.dev', URL_ACESSO);
    await cel.getByRole('heading', { name: 'Quem pode conversar com o assistente' }).waitFor({ timeout: 60_000 });
    await semRolagemLateral(cel);
    await foto(cel, 'celular');

    // A Ana não tem a atribuição: entra pela regra e vê o Assistente no menu.
    const ana1 = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
    await entrar(ana1, 'ana@teste.dev', '/Organization?id=org1&tab=assistente');
    await ana1.locator('#assistente-pergunta').waitFor({ timeout: 60_000 });
    await foto(ana1, 'membro-assistente');
    assert.deepEqual(erros, []);
    console.log('E2E Quem usa e limites do assistente: ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
