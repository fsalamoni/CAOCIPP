// E2E do aprimoramento B2 do Laboratório (docs/LABORATORIO.md 6.22): qualidade contínua, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-qualidade.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: só quem configura; desligada por padrão; julgar um dia (amostra, conferência B1, úteis, fora as conversas da
// avaliação e os turnos de outro dia); chamadas em nome de quem ligou; alerta uma vez por semana; rotina só para quem
// ligou; a aba Qualidade.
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
const auditoria = async (a) => (await db.collection('auditLogs').where('action', '==', a).get()).docs.map((d) => d.data());
const mes = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7);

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
await pessoa('usa@teste.dev', 'Usa o Assistente', { role: 'member', permissions: { laboratorio_usar: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'], nivel: 'rapido' }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia', descricao: 'Ajuda nas consultas' }, modelos: { orquestrador: [M], redator: [M] } } });

// Turnos de ontem (Brasília) gravados direto: dois reais, um da avaliação (fora) e um de hoje (fora).
const { diaAnterior, diaDe } = req('./lib/shared/labQualidade.js');
const ontem = diaAnterior(new Date());
const T = admin.firestore.Timestamp;
const fonte = [{ n: 1, titulo: 'parecer', trecho: 'O prazo é de trinta dias.', usada: true }];
const turno = (extra) => ({ pergunta: 'Qual o prazo?', status: 'concluido', resposta: 'O prazo é de 30 dias [1].', fontes: fonte, criado_em: T.fromMillis(ontem.ini + 36e6), concluido_em: T.fromMillis(ontem.ini + 36e6), ...extra });
const conversa = async (id, extra, turnos) => {
    await db.doc(`labConversas/${id}`).set({ organization_id: 'org1', uid, titulo: id, atualizada_em: T.now(), ...extra });
    for (const [i, t] of turnos.entries()) await db.doc(`labConversas/${id}/turnos/t${id}${i}`).set(t);
};
await conversa('c1', {}, [
    turno({ conferencia: { modo: 'regras', frases: 3, conferidas: 3, problemas: [{ frase: 'x', fontes: [1], motivo: 'm', tipo: 'regra' }] }, avaliacao: { util: true } }),
    turno({ conferencia: { modo: 'regras', frases: 1, conferidas: 1, problemas: [] }, avaliacao: { util: false } }),
    turno({ concluido_em: T.now() }),
]);
await conversa('c2', { avaliacao: 'rodada1' }, [turno({})]);

// 1) Só quem configura.
await como('usa@teste.dev');
await recusa(cv('qual_obter'), /Configurar o (Laboratório|assistente|acervo)/);
await recusa(cv('qual_rodar'), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
let q = await cv('qual_obter');
assert.deepEqual([q.config.ligada, q.config.amostra_pct, q.semanas.length, q.ontem], [false, 5, 0, ontem.dia]);

// 2) Liga (amostra de 100%, alerta abaixo de 7) e julga ontem agora.
await cv('qual_salvar', { config: { ligada: true, amostra_pct: 100, max_noite: 10, alerta_nota: 7, alerta_conferencia_pct: 50 } });
q = await cv('qual_obter');
assert.deepEqual([q.config.ligada, q.config.por, q.config.por_uid], [true, 'Admin', uid]);
assert.equal((await auditoria('LABORATORIO_QUALIDADE_SALVA')).length, 1);
await recusa(cv('qual_rodar', { dia: diaDe(new Date()) }), /dia que já terminou/);
await recusa(cv('qual_rodar', { dia: '31/12/2026' }), /Dia inválido/);
const r = await cv('qual_rodar', {});
assert.deepEqual([r.dia.dia, r.dia.respostas, r.dia.julgadas, r.dia.soma_notas, r.dia.frases, r.dia.frases_problema, r.dia.uteis, r.dia.nao_uteis], [ontem.dia, 2, 2, 12, 4, 1, 1, 1]);
assert.ok(r.dia.custo_brl > 0);
const usos = (await db.collection('labUso').where('finalidade', '==', 'laboratorio:qualidade').get()).docs.map((d) => d.data());
assert.ok(usos.length === 2 && usos.every((u) => u.uid === uid), 'chamadas em nome de quem julgou');
assert.equal((await auditoria('LABORATORIO_QUALIDADE_JULGADA')).length, 1);
const doc = (await db.doc(`labQualidade/org1_${ontem.dia}`).get()).data();
assert.ok(doc && !JSON.stringify(doc).includes('O prazo é de 30 dias'), 'não guarda o texto das respostas');
q = await cv('qual_obter');
assert.equal(q.semanas[0].nota_media, 6);
assert.deepEqual(q.alerta, ['nota média 6 abaixo de 7']);
const avisos = async () => (await db.collection('notifications').where('subtype', '==', 'qualidade').get()).size;
assert.equal(await avisos(), 1, 'alerta a quem configura');
await cv('qual_rodar', {});
assert.equal(await avisos(), 1, 'um alerta por semana');

// 3) Rotina: só órgãos que ligaram; usa quem ligou (D5).
process.env.FUNCTIONS_EMULATOR = 'true'; // o provedor simulado vale também para a rotina chamada daqui
const { qualidadeDaNoite } = req('./lib/laboratorio/qualidade.js');
await db.doc('labConfig/org2').set({ qualidade: { ligada: false } });
assert.equal(await qualidadeDaNoite(db, new Date()), 1);
await cv('qual_salvar', { config: { ...q.config, ligada: false } });
assert.equal(await qualidadeDaNoite(db, new Date()), 0);
await cv('qual_salvar', { config: { ...q.config, ligada: true } });

// 4) Tela.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-qualidade-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=qualidade');
    await page.getByRole('tab', { name: 'Qualidade', exact: true }).click();
    await page.locator('#qual-semanas').waitFor();
    assert.equal(await page.locator('#qual-ligada').getAttribute('data-state'), 'checked');
    await page.locator('#qual-alerta').getByText(/nota média 6 abaixo de 7/).waitFor();
    await page.locator('#qual-semanas').getByText('25% de 4').waitFor();
    await page.getByText(/Ligada por Admin/).waitFor();
    await foto(page, 'aba');
    await page.locator('#qual-amostra_pct').fill('20');
    await page.locator('#qual-salvar').click();
    await page.getByText(/Qualidade contínua ligada/).waitFor();
    assert.equal((await cv('qual_obter')).config.amostra_pct, 20);
    await page.locator('#qual-rodar').click();
    await page.getByText(/resposta\(s\) julgada\(s\)/).waitFor();

    const p3 = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p3, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=qualidade');
    await p3.getByRole('tab', { name: 'Qualidade', exact: true }).click();
    await p3.locator('#qual-semanas').waitFor();
    await p3.screenshot({ path: `${SHOTS}/laboratorio-qualidade-celular-escuro.png`, fullPage: true });
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
console.log('e2e laboratório qualidade: ok');
process.exit(0);
