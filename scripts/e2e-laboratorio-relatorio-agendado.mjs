// E2E do relatório agendado do Laboratório (docs/LABORATORIO.md, seção 6.78):
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-relatorio-agendado.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). A rotina de 5 minutos é chamada direto (rodarAutomacoes), porque o
// emulador não dispara agendamentos. Não há provedor de e-mail no emulador: o envio é pedido e cai no aviso do sino.
// Confere: só quem configura cria; relatório não aceita evento; a agenda gera a conversa já concluída, sem chamada de IA
// e sem custo; período em dias; aviso no sino; e-mail que não sai vira aviso; só a responsável baixa a planilha; quem
// dispara pelo botão recebe só o total; simulação não avisa; módulo desligado falha com o motivo; telas.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const XLSX = req('xlsx');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const { rodarAutomacoes } = req('./lib/laboratorio/automacoes.js');
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const au = (action, extra) => chamar('laboratorioAutomacoes')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const execs = async (id) => (await db.collection(`labAutomacoes/${id}/execucoes`).orderBy('em', 'desc').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const avisos = async (uid) => (await db.collection('notifications').where('user_id', '==', uid).where('subtype', '==', 'automacao').get()).docs.map((d) => d.data());

// ---- Órgão, pessoas e três consultas (uma antiga, fora dos últimos 7 dias).
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uidAdmin = user.uid;
await db.doc(`users/${uidAdmin}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uidAdmin, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uidAdmin}_org1`).set({ id: `${uidAdmin}_org1`, user_id: uidAdmin, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', user_email: 'admin@teste.dev', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uidAdmin}`).set({ active: true });
const membro = async (email, nome) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', role: 'member', active: true, user_name: nome, user_email: email, permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
    return u.uid;
};
const chefe = await membro('chefe@teste.dev', 'Chefe da Unidade');
const outra = await membro('outra@teste.dev', 'Outra Pessoa');
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
const dia = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const consulta = (id, numero, objeto, status, entrada) => db.doc(`processes/${id}`).set({
    organization_id: 'org1', process_number: numero, matter_object: objeto, consultant: 'Prefeitura X', status, entry_date: entrada,
    created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp(),
});
await consulta('c1', '00001/2026', 'Merenda escolar', 'Pendente', dia(1));
await consulta('c2', '00002/2026', 'Transporte escolar', 'Pendente', dia(3));
await consulta('c3', '00003/2026', 'Obra antiga', 'Arquivado', dia(60));

// 1) Só quem configura cria; relatório não roda por evento; nada de pedido, perfil ou script.
const nova = (extra) => ({ nome: 'Consultas da semana', finalidade: 'Resumo semanal das consultas', ativa: true, gatilho: { tipo: 'agenda', dias: [0, 1, 2, 3, 4, 5, 6], hora: '08:00' }, responsavel: chefe, disparam: [outra],
    relatorio: { spec: { sobre: 'consultas' }, periodo_dias: 7, entrega: 'notificacao' }, ...extra });
await como('chefe@teste.dev');
await recusa(au('auto_salvar', { automacao: nova() }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
await recusa(au('auto_salvar', { automacao: nova({ gatilho: { tipo: 'evento', evento: 'consulta_criada' } }) }), /não por evento/);
await recusa(au('auto_salvar', { automacao: nova({ relatorio: { spec: { sobre: 'coisa nenhuma' } } }) }), /sobre o que/);
const A = (await au('auto_salvar', { automacao: nova() })).automacao;
assert.deepEqual([A.pedido, A.perfil, A.script, A.modo, A.relatorio.periodo_dias], ['', '', '', 'propor', 7]);
const lista = await au('auto_listar');
assert.ok(lista.temas.some((t) => t.id === 'consultas') && lista.entregas.length === 3);

// 2) Agenda: a rotina gera a conversa concluída da responsável, sem chamada de IA, com aviso no sino.
await db.doc(`labAutomacoes/${A.id}`).update({ proxima_em: Date.now() - 1000 });
await rodarAutomacoes(db, Date.now() + 60_000);
let [ex] = await execs(A.id);
assert.deepEqual([ex.status, ex.gatilho, ex.custo_brl, ex.erro], ['concluido', 'agenda', 0, '']);
assert.match(ex.resumo, /^Relatório: Consultas · desde \d{4}-\d{2}-\d{2}: 2 linha\(s\)\.$/, 'só o total; a consulta de 60 dias atrás fica de fora');
const conv = (await db.doc(`labConversas/${ex.conversa}`).get()).data();
assert.deepEqual([conv.uid, conv.titulo, conv.status_turno, conv.custo_brl], [chefe, 'Relatório agendado: Consultas da semana', null, 0]);
const turno = (await db.doc(`labConversas/${ex.conversa}/turnos/${ex.turno}`).get()).data();
assert.equal(turno.status, 'concluido');
assert.match(turno.resposta, /Total: 2 linha\(s\)/);
assert.match(turno.resposta, /Pendentes: 2/);
assert.equal(turno.relatorios[0].linhas, 2);
assert.equal((await db.collection('labUso').where('organization_id', '==', 'org1').get()).size, 0, 'nenhuma chamada a modelo');
assert.ok((await db.doc(`labAutomacoes/${A.id}`).get()).data().proxima_em > Date.now(), 'a próxima rodada foi marcada');
let sino = await avisos(chefe);
assert.equal(sino.length, 1);
assert.match(sino[0].title, /Relatório agendado: Consultas da semana/);
assert.equal(sino[0].entity_id, ex.conversa);
assert.equal((await avisos(outra)).length, 0, 'só a responsável é avisada');

// 3) A planilha é da responsável: ela baixa (refeita na hora); outra pessoa, não.
await como('chefe@teste.dev');
const arq = await cv('relatorio', { conversa: ex.conversa, turno: ex.turno, relatorio: 'r1', formato: 'xlsx' });
const dados = XLSX.utils.sheet_to_json(XLSX.read(Buffer.from(arq.base64, 'base64')).Sheets.Dados);
assert.deepEqual(dados.map((l) => l['Número PGEA']).sort(), ['00001/2026', '00002/2026']);
await como('outra@teste.dev');
await assert.rejects(cv('relatorio', { conversa: ex.conversa, turno: ex.turno, relatorio: 'r1', formato: 'xlsx' }));

// 4) Quem dispara pelo botão sem ser a responsável recebe só o total, sem a conversa.
let r = await au('auto_rodar', { id: A.id });
assert.deepEqual([r.status, r.conversa, r.custo_brl], ['concluido', null, 0]);
assert.match(r.resumo, /2 linha\(s\)\.$/);
assert.ok(!/Pendente|00001/.test(JSON.stringify(r)), 'nem agrupamentos nem registros');
assert.equal((await avisos(chefe)).length, 2);

// 5) Simulação: gera para conferir, sem aviso. E-mail sem provedor: vira aviso no sino. Tudo, sem período.
await como('admin@teste.dev');
r = await au('auto_simular', { id: A.id });
assert.equal(r.status, 'concluido');
assert.equal((await avisos(chefe)).length, 2, 'simulação não avisa');
await au('auto_salvar', { automacao: { ...A, relatorio: { spec: { sobre: 'consultas', agrupar: 'situação' }, periodo_dias: 0, entrega: 'email' } } });
r = await au('auto_rodar', { id: A.id });
assert.match(r.resumo, /^Relatório: Consultas: 3 linha\(s\)\.$/);
[ex] = await execs(A.id);
assert.equal(ex.email, 'nao_enviado');
sino = await avisos(chefe);
assert.equal(sino.length, 3);
assert.ok(sino.some((n) => /O e-mail não pôde ser enviado/.test(n.message)));

// 6) Tema que a responsável não alcança: a execução falha com o motivo (uso da IA é de quem configura).
const B = (await au('auto_salvar', { automacao: nova({ nome: 'Uso da IA', gatilho: { tipo: 'comando' }, relatorio: { spec: { sobre: 'ia' }, periodo_dias: 0, entrega: 'notificacao' } }) })).automacao;
r = await au('auto_rodar', { id: B.id });
assert.equal(r.status, 'erro');
assert.ok(r.erro, 'o motivo aparece');
console.log(`tema sem acesso: ${r.erro}`);

// 7) Telas: a configuração (quem configura) e a conversa da responsável com o cartão do relatório.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-relatorio-agendado-${nome}.png` }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const adm = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(adm, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=automacao');
    await adm.waitForURL(/secao=automacoes_assistente/, { timeout: 90_000 });
    await adm.getByRole('heading', { name: 'Consultas da semana' }).waitFor({ timeout: 60_000 });
    await adm.getByText(/Relatório sem IA: Consultas · E-mail · para: Chefe da Unidade/).waitFor();
    await adm.getByRole('button', { name: 'Nova ação automática' }).click();
    await adm.getByLabel(/Relatório do órgão/).check();
    const rel = adm.locator('[data-auto-relatorio]');
    await rel.waitFor();
    assert.equal(await adm.locator('#auto-pedido').count(), 0, 'sem pedido ao assistente');
    assert.equal(await adm.locator('select[aria-label="Gatilho"] option').count(), 2, 'sem o gatilho por evento');
    await adm.locator('#auto-nome').fill('Processos do mês');
    await rel.locator('#rel-sobre').selectOption('processo_eletronico');
    await rel.locator('#rel-periodo').selectOption('30');
    await rel.locator('#rel-entrega').selectOption('ambos');
    await adm.locator('#auto-resp').selectOption(chefe);
    await rel.scrollIntoViewIfNeeded();
    await foto(adm, 'config');
    await adm.getByRole('button', { name: 'Salvar', exact: true }).click();
    await adm.getByText('Ação automática salva.').waitFor();
    const salva = (await db.collection('labAutomacoes').where('nome', '==', 'Processos do mês').get()).docs[0].data();
    assert.deepEqual([salva.relatorio.spec.sobre, salva.relatorio.periodo_dias, salva.relatorio.entrega, salva.pedido], ['processo_eletronico', 30, 'ambos', '']);

    const pg = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(pg, 'chefe@teste.dev', `/Organization?id=org1&tab=laboratorio&conversa=${ex.conversa}`);
    await pg.getByText('Total: 3 linha(s)').first().waitFor({ timeout: 90_000 });
    const cartao = pg.getByRole('list', { name: 'Relatórios desta resposta' });
    await cartao.getByRole('button', { name: /Excel/ }).waitFor();
    await foto(pg, 'conversa');
} finally { await browser.close(); }
console.log('E2E relatório agendado: ok');
process.exit(0);
