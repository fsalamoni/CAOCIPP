// E2E da análise preliminar, etapa 1 (função reservada; docs/ANALISE_PRELIMINAR.md), nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-apoio.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: sem concessão, nada existe (estado sem o bloco, servidor "não encontrado", sem aba); o super-admin concede
// e revoga com auditoria; só quem configura o Laboratório lê e grava a configuração; validações; revogar não apaga;
// as telas no PC (claro e escuro) e no celular.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('firebase-admin');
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
const cfg = (org, action, extra) => chamar('laboratorioConfig')(action, { organizationId: org, ...extra });
const apoio = (org, action, extra) => chamar('laboratorioApoio')(action, { organizationId: org, ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const NAO = /Não encontrado/;

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
for (const [org, nome] of [['org1', 'Órgão Concedido'], ['org2', 'Órgão Sem Concessão']]) {
    await db.doc(`organizations/${org}`).set({ name: nome, created_by: uid });
    await db.doc(`userOrganizations/${uid}_${org}`).set({ id: `${uid}_${org}`, user_id: uid, organization_id: org, role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
}
await db.doc(`platformAdmins/${uid}`).set({ active: true });
const membro = await admin.auth().createUser({ email: 'membro@teste.dev', password: 'segredo123' });
await db.doc(`users/${membro.uid}`).set({ email: 'membro@teste.dev', full_name: 'Membro', ...termos });
await db.doc(`userOrganizations/${membro.uid}_org1`).set({ id: `${membro.uid}_org1`, user_id: membro.uid, organization_id: 'org1', active: true, role: 'member', user_name: 'Membro', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });

await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1', 'org2'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
for (const org of ['org1', 'org2']) {
    await cfg(org, 'ligar', { aceite_versao: 1 });
    await cfg(org, 'submodulos', { submodulos: { acervo: true, assistente: true } });
}

// 1) Sem concessão: nada existe.
assert.equal((await cfg('org1', 'estado')).apoio, undefined, 'estado sem o bloco antes da concessão');
await recusa(apoio('org1', 'config_obter'), NAO);
await recusa(apoio('org1', 'config_salvar', { config: {} }), NAO);
await recusa(apoio('org-que-nao-existe', 'config_obter'), NAO);

// 2) O super-admin concede ao org1 (com motivo) e só a ele.
await plat('reservada', { funcao: 'analise_preliminar', orgId: 'org1', conceder: true, motivo: 'Piloto do CAOCIPP' });
await recusa(plat('reservada', { funcao: 'outra', orgId: 'org1', conceder: true }), /desconhecida/);
await recusa(plat('reservada', { funcao: 'analise_preliminar', orgId: 'nao-existe', conceder: true }), /não encontrado/i);
let o = await plat('obter');
assert.deepEqual(o.reservadas.analise_preliminar.orgaos, ['org1']);
assert.equal(o.orgs.find((x) => x.id === 'org1').apoio, true);
assert.equal(o.orgs.find((x) => x.id === 'org2').apoio, false);
const aud = await db.collection('auditLogs').where('action', '==', 'PLATFORM_RESERVADA_CONCEDIDA').get();
assert.equal(aud.size, 1, 'concessão auditada');
assert.equal(aud.docs[0].data().details.motivo, 'Piloto do CAOCIPP');

const est = await cfg('org1', 'estado');
assert.deepEqual(est.apoio, { modulos: { processes: { ligado: false }, expedientes: { ligado: false }, parcerias: { ligado: false } } });
assert.equal((await cfg('org2', 'estado')).apoio, undefined, 'org2 continua sem nada');
await recusa(apoio('org2', 'config_obter'), NAO);

// 3) Configuração e diagnóstico (só quem configura o Laboratório).
let c = await apoio('org1', 'config_obter');
assert.equal(c.config.modulos.processes.ligado, false);
const diag = Object.fromEntries(c.diagnostico.map((i) => [i.id, i]));
assert.equal(diag.laboratorio.ok, true);
assert.equal(diag.acervo.ok, true);
assert.equal(diag.assistente.ok, false, 'sem modelos do orquestrador e do redator');
assert.equal(diag.orcamento.ok, false);
assert.equal(diag.consultas_no_acervo.aba, 'fontes');
assert.equal(diag.modulo.ok, false);
assert.ok(c.membros.some((m) => m.nome === 'Membro'));
assert.ok(!JSON.stringify(c.membros).includes('@'), 'sem e-mails na lista');

await recusa(apoio('org1', 'config_salvar', { config: { modulos: { processes: { ligado: true } }, quem_pede: { modo: 'lista' } } }), /ao menos uma pessoa/);
await recusa(apoio('org1', 'config_salvar', { config: { base_padrao: 'acervo_web' } }), /pesquisa na web/);
await recusa(apoio('org1', 'config_salvar', { config: { estilo: { docs: ['doc-de-outro-orgao'] } } }), /não encontrado no acervo/);
const salvo = await apoio('org1', 'config_salvar', { config: {
    modulos: { processes: { ligado: true }, expedientes: { ligado: true } },
    quem_pede: { modo: 'lista', pessoas: [membro.uid], unidades: [] }, quem_ve: 'grupo', permitir_geral: true, base_padrao: 'acervo',
    teto_analise_brl: 2.5, teto_mes_brl: 80, max_semelhantes: 8, estilo: { guia: 'Conclusão: "Ante o exposto, opina-se".' },
} });
assert.equal(salvo.config.modulos.processes.ligado, true);
assert.equal(salvo.config.modulos.expedientes.ligado, false, 'Expedientes ainda não liberado');
assert.equal(salvo.config.teto_analise_brl, 2.5);
c = await apoio('org1', 'config_obter');
assert.equal(c.diagnostico.find((i) => i.id === 'modulo').ok, true);
assert.equal(c.diagnostico.find((i) => i.id === 'estilo').ok, true);
assert.equal(c.atualizado.por, 'Admin');
assert.equal((await db.collection('auditLogs').where('organization_id', '==', 'org1').where('action', '==', 'ANALISE_PRELIMINAR_CONFIG').get()).size, 1);
assert.deepEqual((await cfg('org1', 'estado')).apoio.modulos.processes, { ligado: true });

await como('membro@teste.dev');
await recusa(apoio('org1', 'config_obter'), /Configurar o Laboratório/);
await recusa(apoio('org2', 'config_obter'), NAO);
await recusa(plat('reservada', { funcao: 'analise_preliminar', orgId: 'org2', conceder: true }), /permiss|super|plataforma/i);
await como('admin@teste.dev');

// 4) Revogar: some de novo, nada é apagado; conceder de novo devolve a configuração.
await plat('reservada', { funcao: 'analise_preliminar', orgId: 'org1', conceder: false, motivo: 'teste' });
assert.equal((await cfg('org1', 'estado')).apoio, undefined);
await recusa(apoio('org1', 'config_obter'), NAO);
assert.equal((await db.doc('labConfig/org1').get()).data().apoio.teto_analise_brl, 2.5, 'configuração guardada');
await plat('reservada', { funcao: 'analise_preliminar', orgId: 'org1', conceder: true });
assert.equal((await apoio('org1', 'config_obter')).config.teto_analise_brl, 2.5);
assert.equal((await db.collection('auditLogs').where('action', '==', 'PLATFORM_RESERVADA_REVOGADA').get()).size, 1);
console.log('E2E análise preliminar etapa 1 (servidor): ok');

// 5) Telas.
const entrar = async (page, email, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const cf = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(cf.auth, em, 'segredo123');
    }, email);
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/apoio-${nome}.png`, fullPage: true }); };
const erros = [];
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(e.message));
    // Órgão concedido: a aba existe, com o diagnóstico e o formulário.
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=analise');
    await page.getByRole('heading', { name: 'Diagnóstico de prontidão' }).waitFor();
    await page.getByText('Faltam 2 item(ns) obrigatório(s)').waitFor();
    assert.equal(await page.locator('#apoio-teto').inputValue(), '2.5');
    await page.locator('#apoio-ve-todos').click();
    await page.getByRole('button', { name: 'Salvar' }).last().click();
    await page.getByText('Análise preliminar salva.').waitFor();
    assert.equal((await db.doc('labConfig/org1').get()).data().apoio.quem_ve, 'todos');
    await foto(page, 'config-pc');
    // O botão Abrir do diagnóstico leva à aba que resolve.
    await page.getByRole('listitem').filter({ hasText: 'Orçamento de IA' }).getByRole('button', { name: 'Abrir' }).click();
    await page.waitForURL(/aba=orcamento/);

    // Órgão sem concessão: nenhuma aba, e o endereço direto cai na aba Módulo.
    await page.goto(`${SITE}/Organization?id=org2&tab=admin&secao=laboratorio&aba=analise`);
    await page.getByRole('tab', { name: 'Módulo' }).waitFor();
    assert.equal(await page.getByRole('tab', { name: 'Análise preliminar' }).count(), 0, 'org2 sem a aba');
    assert.equal(await page.getByRole('tab', { name: 'Módulo' }).getAttribute('aria-selected'), 'true');

    // Plataforma: cartão das funções reservadas, revogar e conceder pela tela.
    await page.goto(`${SITE}/Admin?secao=laboratorio`);
    await page.getByRole('heading', { name: 'Análise preliminar do assistente' }).waitFor();
    const linha = page.getByRole('listitem').filter({ hasText: 'Órgão Sem Concessão' });
    await linha.getByRole('button', { name: 'Conceder' }).click();
    await page.getByRole('dialog').getByText('passa a ver a aba Análise preliminar').waitFor();
    await page.locator('#reservada-motivo').fill('Teste pela tela');
    await page.getByRole('dialog').getByRole('button', { name: 'Conceder' }).click();
    await page.getByText('Análise preliminar concedida a Órgão Sem Concessão.').waitFor();
    assert.equal((await cfg('org2', 'estado')).apoio !== undefined, true);
    await page.getByRole('heading', { name: 'Análise preliminar do assistente' }).scrollIntoViewIfNeeded();
    await foto(page, 'plataforma');

    // Escuro.
    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    p2.on('pageerror', (e) => erros.push(e.message));
    await entrar(p2, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=analise');
    await p2.getByRole('heading', { name: 'Diagnóstico de prontidão' }).waitFor();
    await p2.locator('#apoio-pede-lista').click();
    await p2.getByText('Ninguém com esse nome.').count();
    await foto(p2, 'config-escuro');

    // Celular: sem rolagem lateral.
    const p3 = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    p3.on('pageerror', (e) => erros.push(e.message));
    await entrar(p3, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=analise');
    await p3.getByRole('heading', { name: 'Diagnóstico de prontidão' }).waitFor();
    const largura = await p3.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largura <= 400, `sem rolagem lateral no celular (${largura}px)`);
    await p3.screenshot({ path: `${SHOTS}/apoio-config-celular.png` });
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar etapa 1 (telas): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((cx) => cx.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
