// E2E do aprimoramento B3 do Laboratório (docs/LABORATORIO.md 6.23): onde os dados são tratados, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-residencia.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: país de cada provedor e a Maritaca no cadastro; declaração "servidor no Brasil" (só servidor do órgão);
// regra do órgão (livre, restritos no Brasil, tudo no Brasil) aplicada pelo servidor, com reserva e recusa; tela.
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
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const b64 = (x) => Buffer.from(x).toString('base64');
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    return { ...r, t: await turno(r.conversa, r.turno) };
};
const provsDoTurno = async (c, t) => new Set((await eventos(c, t)).filter((x) => x.tipo === 'chamada').map((x) => x.tecnico.split('/')[0]));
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
const BR = { provedor: 'personalizado', modelo: 'modelo-br' };
const US = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });

// 1) Cadastro: país de cada provedor; a Maritaca com modelos -br-sp e preço em reais.
let o = await ia('obter');
const prov = (id) => o.provedores.find((p) => p.id === id);
assert.equal(prov('openai').tratamento.nome_pais, 'Estados Unidos');
assert.equal(prov('maritaca').tratamento.nome_pais, 'Brasil');
assert.deepEqual(prov('maritaca').modelos.filter((m) => m.pais === 'BR').map((m) => m.id), ['sabia-4-br-sp', 'sabiazinho-4-br-sp', 'sabia-4-thinking-br-sp']);
assert.equal(prov('personalizado').tratamento.pais, '');
assert.equal(o.residencia, 'livre');

// 2) Servidor do órgão declarado no Brasil (auditado); a declaração não vale para provedor de nuvem.
await ia('salvar_chave', { provedor: 'personalizado', base_url: 'https://8.8.8.8/v1', chave: 'chave-local-123456', ciencia: true, no_brasil: true });
await ia('salvar_catalogo', { provedor: 'personalizado', modelos: [{ id: 'modelo-br', nome: 'Modelo BR', entrada: 1, saida: 2, moeda: 'BRL', pais: 'US', capacidades: ['texto'] }] });
await ia('salvar_chave', { provedor: 'openai', ciencia: true, no_brasil: true });
o = await ia('obter');
assert.equal(o.configurados.personalizado.no_brasil, true);
assert.equal(o.configurados.openai.no_brasil, undefined);
assert.equal(o.catalogo.personalizado[0].moeda, 'BRL');
assert.equal(o.catalogo.personalizado[0].pais, undefined, 'país não vem da tela');
assert.ok((await auditoria('LABORATORIO_CHAVE_SALVA')).some((a) => a.details.no_brasil === true));

// Acervo: um documento restrito e um comum, com palavras diferentes.
const enviar = async (nome, texto, extra = {}) => (await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: nome, ...extra })).criados[0].id;
await enviar('nota-sigilosa.txt', `Nota sigilosa sobre a apuração do convênio. ${'Detalhes da apuração do convênio em curso. '.repeat(60)}`, { acesso: { modo: 'restrito' } });
await enviar('cartilha-publica.txt', `Cartilha pública sobre merenda escolar. ${'A merenda escolar deve ser servida todos os dias. '.repeat(60)}`);
await ac('processar_fila');
await cv('config_salvar', { config: { identidade: { nome: 'Lia', descricao: 'Ajuda' }, modelos: { orquestrador: [US, BR], redator: [US, BR] } } });

// 3) Livre: tudo pelo primeiro modelo.
let r = await perguntar('apuração do convênio');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.deepEqual([...await provsDoTurno(r.conversa, r.turno)], ['openai']);

// 4) Restritos no Brasil: com o documento restrito nas fontes, o servidor pula o modelo de fora e usa a reserva no Brasil;
// pergunta sem restrito segue no primeiro modelo.
await ia('salvar_residencia', { residencia: 'sensivel' });
assert.equal((await ia('obter')).residencia, 'sensivel');
assert.equal((await auditoria('LABORATORIO_RESIDENCIA_SALVA'))[0].details.modo, 'sensivel');
r = await perguntar('apuração do convênio');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.ok(r.t.fontes.some((f) => /nota-sigilosa/.test(f.titulo)));
let ev = await eventos(r.conversa, r.turno);
assert.ok(ev.some((x) => x.tipo === 'fallback' && /não tem tratamento declarado no Brasil/.test(x.texto)));
assert.ok((await provsDoTurno(r.conversa, r.turno)).has('personalizado'));
const usoBr = (await db.collection('labUso').where('provedor', '==', 'personalizado').get()).docs.map((d) => d.data());
assert.ok(usoBr.length && usoBr.every((u) => u.custo_brl > 0), 'preço em reais contabilizado');
r = await perguntar('merenda escolar');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.ok(!r.t.fontes.some((f) => /nota-sigilosa/.test(f.titulo)));
assert.deepEqual([...await provsDoTurno(r.conversa, r.turno)], ['openai'], 'sem restrito, sem exigência');

// 5) Tudo no Brasil: sem modelo que atenda, a resposta para com o aviso.
await ia('salvar_residencia', { residencia: 'tudo' });
r = await perguntar('merenda escolar');
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.deepEqual([...await provsDoTurno(r.conversa, r.turno)], ['personalizado']);
await cv('config_salvar', { config: { identidade: { nome: 'Lia', descricao: 'Ajuda' }, modelos: { orquestrador: [US], redator: [US] } } });
r = await perguntar('merenda escolar');
assert.equal(r.t.status, 'erro');
assert.match(r.t.erro, /tratamento no Brasil/);

// 6) Ficha e RIPD mostram onde os dados são tratados.
await cv('config_salvar', { config: { identidade: { nome: 'Lia', descricao: 'Ajuda' }, modelos: { orquestrador: [US, BR], redator: [US, BR] } } });
const ficha = await cv('gov_ficha');
assert.match(ficha.markdown, /Onde os dados são tratados/);
assert.match(ficha.markdown, /Personalizado \/ modelo-br: tratamento declarado no Brasil/);
assert.match(ficha.markdown, /OpenAI \/ gpt-4o-mini: Estados Unidos/);
const ripd = await plat('ripd');
assert.match(ripd.markdown, /Personalizado \(do órgão; servidor declarado no Brasil\)/);
assert.match(ripd.markdown, /Tudo só com tratamento no Brasil/);

// 7) Tela.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-residencia-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=provedores');
    await page.getByRole('tab', { name: 'Provedores e chaves', exact: true }).click();
    await page.locator('#lab-residencia').waitFor();
    assert.equal(await page.locator('#lab-residencia').inputValue(), 'tudo');
    await page.locator('[data-provedor="openai"] [data-tratamento]').getByText('Estados Unidos').waitFor();
    await page.locator('[data-provedor="maritaca"] [data-tratamento]').getByText('Brasil', { exact: true }).waitFor();
    await page.locator('[data-provedor="personalizado"] [data-tratamento]').getByText(/servidor declarado no Brasil pelo órgão/).waitFor();
    await foto(page, 'provedores');
    await page.locator('#lab-residencia').selectOption('sensivel');
    await page.getByRole('button', { name: 'Salvar regra' }).click();
    await page.getByText('Regra de tratamento no Brasil salva.').waitFor();
    assert.equal((await ia('obter')).residencia, 'sensivel');
    await page.locator('[data-provedor="personalizado"]').getByRole('button', { name: 'Trocar' }).click();
    assert.equal(await page.locator('#lab-no-brasil').getAttribute('data-state'), 'checked');
    await foto(page, 'servidor');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
console.log('e2e laboratório residência: ok');
process.exit(0);
