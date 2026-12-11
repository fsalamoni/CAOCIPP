// E2E da etapa 2 do Laboratório (docs/LABORATORIO.md): provedores, chaves, catálogo e orçamento,
// nos emuladores, com a tela. Mesma forma de rodar do e2e-laboratorio.mjs:
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-laboratorio-ia.mjs"
// Confere: ciência obrigatória; a chave nunca volta nem fica legível no banco; endereço interno recusado;
// sem orçamento nenhuma chamada (D1) e a chamada que falha fica registrada sem a chave; quem só usa não
// configura; a plataforma só serve o órgão com autorização expressa, orçamento e motivo, e só os modelos
// que liberou; revogar vale na hora; as telas do órgão e da plataforma.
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
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome)({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const platIA = chamar('platformLaboratorioIA');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message)); };
const CHAVE = 'sk-e2e-orgao-0123456789ABCDEF';
const CHAVE_PLAT = 'gsk_e2e_plataforma_0123456789XYZW';
const semChave = async (caminho) => {
    const s = JSON.stringify((await db.doc(caminho).get()).data() || {});
    assert.ok(!s.includes(CHAVE) && !s.includes(CHAVE_PLAT), `${caminho} não guarda a chave legível`);
};

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const membro = await admin.auth().createUser({ email: 'membro@teste.dev', password: 'segredo123' });
await db.doc(`users/${membro.uid}`).set({ email: 'membro@teste.dev', full_name: 'Membro', ...termos });
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`userOrganizations/${membro.uid}_org1`).set({ id: `${membro.uid}_org1`, user_id: membro.uid, organization_id: 'org1', role: 'member', active: true, user_name: 'Membro', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });

// 1) Com a IA do órgão desligada (sem ia gravada, segue o Laboratório), a IA não se configura.
await recusa(ia('salvar_chave', { provedor: 'openai', chave: CHAVE, ciencia: true }), /inteligência artificial está desligada/);
await cfg('ligar', { aceite_versao: 1 });

// 2) Chave do órgão: ciência obrigatória, cifrada, só o final volta.
await recusa(ia('salvar_chave', { provedor: 'openai', chave: CHAVE }), /ciência/);
await recusa(ia('salvar_chave', { provedor: 'openai', chave: 'curta', ciencia: true }), /Chave inválida/);
await ia('salvar_chave', { provedor: 'openai', chave: CHAVE, ciencia: true });
await recusa(ia('salvar_chave', { provedor: 'personalizado', base_url: 'https://169.254.169.254/v1', ciencia: true }), /interno/);
await recusa(ia('salvar_chave', { provedor: 'personalizado', base_url: 'http://ia.exemplo.dev/v1', ciencia: true }), /https/);
let o = await ia('obter');
assert.equal(o.configurados.openai.final, CHAVE.slice(-4));
assert.ok(!JSON.stringify(o).includes(CHAVE), 'obter não devolve a chave');
assert.equal(o.provedores.length, 20); // B3: + Maritaca
await semChave('labConfig/org1');
await semChave('labChaves/org1__openai');
assert.ok((await db.doc('labChaves/org1__openai').get()).data().dado, 'chave cifrada gravada');

// 3) Catálogo e orçamento obrigatório (D1): sem orçamento, a chamada mínima de teste é recusada.
await ia('salvar_chave', { provedor: 'qwen', chave: CHAVE, ciencia: true });
await ia('salvar_catalogo', { provedor: 'qwen', modelos: [{ id: 'qwen-plus', nome: 'Qwen Plus', entrada: 0.4, saida: 1.2 }] });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o', nome: 'GPT-4o', entrada: 2.5, saida: 10 },
    { id: 'gpt-4o-mini', nome: 'GPT-4o mini', entrada: 0.15, saida: 0.6, notas: { extracao: 9, sintese: 6, raciocinio: 6, redacao: 6 }, notas_estimadas: { extracao: 1 } },
    { id: 'o3', nome: 'o3', entrada: 2, saida: 8 }] });
// Nota dos modelos: estimada (servidor), ajustada (gravada) e medida (rodada concluída da Avaliação com o modelo como redator).
await db.collection('labAvalRodadas').add({ organization_id: 'org1', status: 'concluida', redator_efetivo: { provedor: 'openai', modelo: 'gpt-4o' }, criada_em: new Date(),
    casos: [{ status: 'concluido', nota: 8, recall: null, custo_brl: 0, ms: 0 }, { status: 'concluido', nota: 9, recall: null, custo_brl: 0, ms: 0 }] });
{
    const ob = await ia('obter');
    const [g4o, mini, o3] = ob.catalogo.openai;
    assert.deepEqual(g4o.notas_estimadas, { extracao: 7, sintese: 7, raciocinio: 7, redacao: 7 });
    assert.deepEqual(mini.notas, { extracao: 9, sintese: 6, raciocinio: 6, redacao: 6 }, 'ajustada gravada');
    assert.equal(o3.notas_estimadas.raciocinio, 10, 'modelo de raciocínio');
    assert.ok(!(await db.doc('labConfig/org1').get()).data().catalogo.openai[1].notas_estimadas, 'a estimada não é gravada');
    assert.deepEqual(ob.medidas, { 'openai::gpt-4o': { nota: 8.5, rodadas: 1 } });
}
await recusa(ia('testar', { provedor: 'qwen' }), /orçamento/);
await recusa(ia('salvar_orcamento', { orcamento: {} }), /orçamento mensal/);
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50, pessoa_dia_brl: 5 } });
// Com orçamento, o teste chama o provedor; no emulador não há rede, então falha e fica registrado sem a chave.
await recusa(ia('testar', { provedor: 'qwen' }), /provedor/);
const usos = await db.collection('labUso').where('organization_id', '==', 'org1').get();
assert.equal(usos.size, 1, 'chamada registrada');
assert.ok(usos.docs[0].data().erro, 'com o erro');
assert.ok(!JSON.stringify(usos.docs[0].data()).includes(CHAVE), 'registro sem a chave');
const est = await cfg('estado');
assert.deepEqual([est.ia.provedores, est.ia.modelos, est.ia.orcamento], [2, 4, true]);

// 4) Quem só usa o assistente não vê nem configura a IA.
await signInWithEmailAndPassword(auth, 'membro@teste.dev', 'segredo123');
await recusa(ia('obter'), /Configurar a inteligência artificial/);
await signInWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');

// 5) Chave da plataforma: só com autorização expressa, orçamento e motivo; só os modelos liberados.
await platIA('salvar_chave', { provedor: 'groq', chave: CHAVE_PLAT });
await platIA('salvar_catalogo', { provedor: 'groq', modelos: [{ id: 'llama-3.3-70b-versatile', nome: 'Llama 3.3 70B', entrada: 0.59, saida: 0.79 }] });
await semChave('labConfig/_plataforma');
assert.equal((await ia('obter')).plataforma, null, 'sem autorização, o órgão não vê a chave da plataforma');
await recusa(ia('salvar_catalogo', { provedor: 'groq', modelos: [{ id: 'llama-3.3-70b-versatile' }] }), /autorização da plataforma/);
await recusa(platIA('autorizar', { orgId: 'org1', provedores: ['groq'], orcamento_brl: 0, motivo: 'piloto' }), /orçamento/);
await recusa(platIA('autorizar', { orgId: 'org1', provedores: ['groq'], orcamento_brl: 20, motivo: '' }), /motivo/);
await platIA('autorizar', { orgId: 'org1', provedores: ['groq'], orcamento_brl: 20, motivo: 'Piloto do CAO' });
o = await ia('obter');
assert.deepEqual(o.plataforma.provedores, ['groq']);
assert.equal(o.plataforma.orcamento_brl, 20);
assert.ok(!JSON.stringify(o).includes(CHAVE_PLAT));
const cat = await ia('salvar_catalogo', { provedor: 'groq', modelos: [{ id: 'llama-3.3-70b-versatile', entrada: 0 }, { id: 'nao-liberado' }] });
assert.deepEqual(cat.modelos.map((m) => m.id), ['llama-3.3-70b-versatile'], 'só o que a plataforma liberou');
assert.equal(cat.modelos[0].entrada, 0.59, 'com o preço da plataforma');
const pi = await platIA('obter');
assert.equal(pi.autorizacoes[0].nome, 'Órgão de Teste');
const auditP = await db.collection('auditLogs').where('action', '==', 'PLATFORM_LABORATORIO_AUTORIZADO').get();
assert.equal(auditP.size, 1, 'autorização auditada');

const entrar = async (page, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-ia-${nome}.png`, fullPage: true }); };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=admin&secao=laboratorio&aba=provedores');

    // 6) Provedores e chaves: configurados, da plataforma e não configurados; ciência no diálogo.
    await page.getByRole('tab', { name: 'Provedores e chaves' }).click();
    await page.getByText(`Configurado, chave terminada em ${CHAVE.slice(-4)}`).first().waitFor();
    await page.getByText('Pela chave da plataforma (autorizado)').waitFor();
    await foto(page, 'provedores');
    await page.locator('[data-provedor="anthropic"]').getByRole('button', { name: 'Configurar' }).click();
    await page.locator('#lab-chave').fill('sk-ant-teste-123456789');
    const salvar = page.getByRole('dialog').getByRole('button', { name: 'Salvar' });
    assert.equal(await salvar.isDisabled(), true, 'sem ciência, não salva');
    await foto(page, 'chave');
    await page.getByRole('dialog').getByRole('checkbox').click();
    await salvar.click();
    await page.getByText('Anthropic salvo.').waitFor();
    assert.ok((await db.doc('labConfig/org1').get()).data().provedores.anthropic.ciencia_em, 'ciência registrada');

    // 7) Modelos.
    await page.getByRole('tab', { name: 'Modelos' }).click();
    await page.getByRole('tab', { name: /OpenAI/ }).click();
    await page.getByText('GPT-4o').first().waitFor();
    // Nota e custo-benefício: medida no 4o (8,5), ajustada no mini, estimada no o3; ordenar por custo-benefício põe o mini no topo.
    const nota = (id) => page.locator(`tr[data-modelo="${id}"] td[data-nota]`);
    await nota('gpt-4o').getByText('medida (1 rodada)').waitFor();
    await nota('gpt-4o-mini').getByText('ajustada').waitFor();
    await nota('o3').getByText('estimada').waitFor();
    await page.locator('button[data-ordem="cb"]').click();
    const ordem = async () => page.locator('tbody tr[data-modelo]').evaluateAll((ts) => ts.map((t) => t.dataset.modelo));
    assert.equal((await ordem())[0], 'gpt-4o-mini', 'melhor custo-benefício primeiro');
    assert.equal(await page.locator('th[aria-sort="descending"]').count(), 1);
    await page.locator('button[data-ordem="nota"]').click();
    assert.deepEqual(await ordem(), ['o3', 'gpt-4o', 'gpt-4o-mini'], 'maior nota geral primeiro: o3 estimada 8,7, 4o medida 8,5, mini ajustada 6,6');
    // Comparar para extração: o mini (ajustada 9) passa à frente.
    await page.locator('#uso-nota').selectOption('extracao');
    assert.equal((await ordem())[0], 'gpt-4o-mini');
    await page.locator('tr[data-modelo="o3"]').getByRole('button', { name: 'Ajustar' }).click();
    await page.locator('#ajuste-o3').getByLabel('Raciocínio jurídico').fill('8');
    await nota('o3').getByText('ajustada').waitFor();
    const caixaModelos = page.locator('#explica-nota').locator('..');
    const sobra = await caixaModelos.locator('table').evaluate((t) => t.parentElement.scrollWidth - t.parentElement.clientWidth);
    assert.ok(sobra <= 2, `a tabela cabe sem rolagem lateral no PC (sobra ${sobra}px)`);
    await foto(page, 'modelos');
    await caixaModelos.screenshot({ path: `${SHOTS}/laboratorio-ia-modelos-tabela.png` });
    await page.getByRole('button', { name: 'Salvar catálogo de OpenAI' }).click();
    await page.getByText(/Catálogo salvo/).waitFor();
    assert.equal((await db.doc('labConfig/org1').get()).data().catalogo.openai.find((m) => m.id === 'o3').notas.raciocinio, 8, 'ajuste gravado pela tela');

    // 8) Orçamento: barras do órgão e da plataforma.
    await page.getByRole('tab', { name: 'Orçamento' }).click();
    await page.getByText('Chave da plataforma (orçamento definido pela plataforma)').waitFor();
    await page.locator('#orc-mensal_brl').fill('80');
    await page.getByRole('button', { name: 'Salvar orçamento' }).click();
    await page.getByText('Orçamento salvo.').waitFor();
    assert.equal((await db.doc('labConfig/org1').get()).data().orcamento.mensal_brl, 80);
    await foto(page, 'orcamento');

    // 9) Uso: a chamada com erro aparece.
    await page.getByRole('tab', { name: 'Uso' }).click();
    await page.getByText('Chamadas com erro').waitFor();
    await foto(page, 'uso');

    // 10) Página do Laboratório: passos de IA feitos.
    await page.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await page.getByText('Modelos marcados', { exact: true }).waitFor();
    await foto(page, 'inicio');

    // 11) Plataforma: chaves, modelos liberados e órgãos autorizados; revogar vale na hora.
    await page.goto(`${SITE}/Admin?secao=laboratorio`);
    await page.getByText('IA da plataforma').waitFor();
    await page.getByRole('tab', { name: 'Órgãos que usam a chave da plataforma' }).click();
    await page.getByText(/Piloto do CAO/).waitFor();
    await foto(page, 'plataforma');
    await page.getByRole('button', { name: 'Revogar' }).click();
    await page.getByText('Autorização revogada.').waitFor();
    assert.equal((await ia('obter')).plataforma, null, 'revogada na hora');
    console.log('E2E Laboratório (etapa 2): ok');
} finally {
    await browser.close();
}
process.exit(0);
