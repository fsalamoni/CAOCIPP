// E2E do Laboratório 6.73 (docs/LABORATORIO.md): catálogo conferido com o provedor e custo cobrado, nos emuladores, com a tela.
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-laboratorio-catalogo.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (labTeste/ia_simulada, com `lista_modelos` e `custo_usd`).
// Confere: o preço do catálogo passa a ser o que o provedor publica; modelo que saiu é tirado (sem uso) ou marcado (em uso);
// quem configura é avisado do aumento; quem só usa não atualiza; provedor sem lista diz que não confere; o órgão que usa a
// chave da plataforma segue o preço dela; a rotina diária faz o mesmo; o custo cobrado pelo provedor vale no lugar da estimativa.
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
const CHAVE = 'sk-or-v1-e2e-0123456789ABCDEF';
const SIM = db.doc('labTeste/ia_simulada');
// A lista do provedor, no formato do OpenRouter (preço por token, em texto).
const lista = (...ms) => ({ data: ms.map(([id, name, ent, sai]) => ({ id, name, context_length: 128000, pricing: { prompt: String(ent / 1e6), completion: String(sai / 1e6) }, architecture: { input_modalities: ['text'] } })) });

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
await cfg('ligar', { aceite_versao: 1 });
await SIM.set({ ligada: true, lista_modelos: lista(['x/barato', 'Barato', 2, 4], ['x/novo', 'Novo', 1, 1]) });

// 1) Catálogo guardado com preço antigo (10 vezes menor que o do provedor), um modelo em uso que saiu e um sem uso que saiu.
await ia('salvar_chave', { provedor: 'openrouter', chave: CHAVE, ciencia: true });
await ia('salvar_catalogo', { provedor: 'openrouter', modelos: [
    { id: 'x/barato', nome: 'Barato', entrada: 0.2, saida: 0.4, notas: { extracao: 9, sintese: 9, raciocinio: 9, redacao: 9 } },
    { id: 'x/usado-sumiu', nome: 'Usado que saiu', entrada: 1, saida: 1 },
    { id: 'x/livre-sumiu', nome: 'Livre que saiu', entrada: 1, saida: 1 }] });
await db.doc('labConfig/org1').set({ acervo_ia: { analise: { provedor: 'openrouter', modelo: 'x/barato' }, reserva: { provedor: 'openrouter', modelo: 'x/usado-sumiu' } } }, { merge: true });

// 2) Quem só usa o assistente não atualiza o catálogo.
await signInWithEmailAndPassword(auth, 'membro@teste.dev', 'segredo123');
await recusa(ia('atualizar_catalogo', { provedor: 'openrouter' }), /Configurar a inteligência artificial/);
await signInWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');

// 3) Atualizar agora: o preço passa a ser o do provedor; o sem uso sai; o em uso fica marcado; quem configura é avisado.
let r = await ia('atualizar_catalogo', { provedor: 'openrouter' });
assert.deepEqual(r.modelos.map((m) => m.id), ['x/barato', 'x/usado-sumiu']);
assert.deepEqual([r.modelos[0].entrada, r.modelos[0].saida, r.modelos[0].contexto, r.modelos[0].notas.extracao], [2, 4, 128000, 9], 'preço e contexto do provedor; a nota ajustada fica');
assert.deepEqual(r.mudancas.map((m) => [m.id, m.tipo]), [['x/barato', 'preco'], ['x/usado-sumiu', 'saiu'], ['x/livre-sumiu', 'removido']]);
assert.deepEqual([r.mudancas[0].fator, r.mudancas[0].em_uso, r.fora, r.publica_preco], [10, true, ['x/usado-sumiu'], true]);
let o = await ia('obter');
assert.deepEqual([o.catalogo_estado.openrouter.por, o.catalogo_estado.openrouter.mudancas.length, o.catalogo_estado.openrouter.fora], ['Admin', 3, ['x/usado-sumiu']]);
const avisos = await db.collection('notifications').where('user_id', '==', uid).where('subtype', '==', 'catalogo').get();
assert.equal(avisos.size, 1, 'quem configura é avisado');
assert.match(avisos.docs[0].data().message, /10 vezes o preço anterior.*Usado que saiu/s);
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_CATALOGO_ATUALIZADO').get()).size, 1, 'auditado');
r = await ia('atualizar_catalogo', { provedor: 'openrouter' });
assert.deepEqual([r.mudancas.length, r.fora], [0, ['x/usado-sumiu']], 'conferir de novo não repete o aviso');

// 4) Provedor sem lista pela API: diz que não confere, não inventa preço.
await ia('salvar_chave', { provedor: 'qwen', chave: 'sk-e2e-qwen-0123456789', ciencia: true });
await ia('salvar_catalogo', { provedor: 'qwen', modelos: [{ id: 'qwen-plus', nome: 'Qwen Plus', entrada: 0.4, saida: 1.2 }] });
await recusa(ia('atualizar_catalogo', { provedor: 'qwen' }), /não oferece lista de modelos/);

// 5) Chave da plataforma: o órgão segue o preço que a plataforma definiu.
await platIA('salvar_chave', { provedor: 'groq', chave: 'gsk_e2e_plataforma_0123456789XYZW' });
await platIA('salvar_catalogo', { provedor: 'groq', modelos: [{ id: 'llama-3.3-70b-versatile', nome: 'Llama 3.3 70B', entrada: 0.59, saida: 0.79 }] });
await platIA('autorizar', { orgId: 'org1', provedores: ['groq'], orcamento_brl: 20, motivo: 'Piloto' });
await ia('salvar_catalogo', { provedor: 'groq', modelos: [{ id: 'llama-3.3-70b-versatile' }] });
await platIA('salvar_catalogo', { provedor: 'groq', modelos: [{ id: 'llama-3.3-70b-versatile', nome: 'Llama 3.3 70B', entrada: 0.9, saida: 1.1 }] });
r = await ia('atualizar_catalogo', { provedor: 'groq' });
assert.deepEqual([r.modelos[0].entrada, r.modelos[0].saida, r.mudancas[0].tipo], [0.9, 1.1, 'preco'], 'o órgão segue o preço da plataforma');

// 6) Rotina diária: o provedor muda o preço de novo e o modelo que tinha saído volta.
await SIM.set({ lista_modelos: lista(['x/barato', 'Barato', 3, 6], ['x/usado-sumiu', 'Usado que saiu', 1, 1]) }, { merge: true });
process.env.FUNCTIONS_EMULATOR = 'true';
const { conferirCatalogosDoDia } = req('./lib/laboratorio/catalogo.js');
const dia = await conferirCatalogosDoDia(db, Date.now() + 120_000);
assert.equal(dia.erros, 0, JSON.stringify(dia));
o = await ia('obter');
const est = o.catalogo_estado.openrouter;
assert.deepEqual([est.por, est.fora, o.catalogo.openrouter[0].entrada], ['rotina diária', [], 3]);
assert.deepEqual(est.mudancas.slice(0, 2).map((m) => m.tipo).sort(), ['preco', 'voltou']);

// 7) Custo cobrado: o provedor informa US$ 0,05 numa chamada que a tabela estimava em US$ 0,001; vale o cobrado.
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50, pessoa_dia_brl: 5 } });
await SIM.set({ custo_usd: 0.05 }, { merge: true });
const t = await ia('testar', { provedor: 'qwen' });
assert.equal(t.ok, true, JSON.stringify(t));
const usos = (await db.collection('labUso').where('organization_id', '==', 'org1').get()).docs.map((d) => d.data());
assert.equal(usos.length, 1);
assert.equal(usos[0].custo_origem, 'provedor');
assert.ok(Math.abs(usos[0].custo_usd - 0.05) < 1e-6, `custo cobrado gravado: ${usos[0].custo_usd}`);
assert.ok(usos[0].custo_estimado_brl > 0 && usos[0].custo_estimado_brl < usos[0].custo_brl / 10, 'a estimativa pela tabela fica guardada ao lado');
const uso = await ia('uso');
assert.deepEqual([uso.linhas[0].cobrado, uso.linhas[0].custo_estimado_brl], [true, usos[0].custo_estimado_brl]);
// Sem o valor do provedor, segue a conta pela tabela.
await SIM.set({ custo_usd: admin.firestore.FieldValue.delete() }, { merge: true });
await ia('testar', { provedor: 'qwen' });
assert.equal((await ia('uso')).linhas.filter((l) => !l.cobrado).length, 1);

// 8) A tela.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-catalogo-${nome}.png`, fullPage: true }); };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=admin&secao=laboratorio&aba=provedores');
    await page.getByRole('tab', { name: 'Modelos' }).click();
    await page.getByRole('tab', { name: /OpenRouter/ }).click();
    await page.locator('#catalogo-conferido-em').getByText(/Última conferência: .*por rotina diária/).waitFor();
    await page.locator('#catalogo-conferencia').getByText('Preços conferidos com o provedor').waitFor();
    await foto(page, 'antes');
    // O provedor sobe o preço 10 vezes e tira o modelo em uso: o botão traz tudo e mostra o que mudou.
    await SIM.set({ lista_modelos: lista(['x/barato', 'Barato', 30, 60]) }, { merge: true });
    await page.locator('#catalogo-atualizar').click();
    await page.locator('#catalogo-mudancas li[data-mudanca="preco"]').getByText(/entrada de US\$ 3 para US\$ 30.*10 vezes o preço anterior.*Está em uso/).waitFor();
    await page.locator('#catalogo-fora').getByText(/x\/usado-sumiu/).waitFor();
    await page.waitForFunction(() => document.querySelector('tr[data-modelo="x/barato"] input')?.value === '30');
    assert.equal((await db.doc('labConfig/org1').get()).data().catalogo.openrouter[0].entrada, 30, 'gravado pela tela');
    await foto(page, 'mudou');
    await page.locator('#catalogo-conferencia').screenshot({ path: `${SHOTS}/laboratorio-catalogo-quadro.png` });
    // Provedor que não publica preço: a tela diz, e o botão explica.
    await page.getByRole('tab', { name: /Qwen/ }).click();
    await page.locator('#catalogo-conferencia').getByText('Este provedor não informa preço pela API').waitFor();
    await page.locator('#catalogo-atualizar').click();
    await page.getByText(/não oferece lista de modelos/).first().waitFor();
    await foto(page, 'sem-preco');
    // Uso: de onde vem o custo.
    await page.getByRole('tab', { name: 'Uso' }).click();
    await page.locator('#uso-origem-custo').waitFor();
    await foto(page, 'uso');
    await page.locator('#uso-origem-custo', { hasText: /provedor informou ter cobrado \(1 chamada\(s\)\).*tabela de preços do catálogo \(1\).*A tabela está longe do cobrado/s }).waitFor();
    await foto(page, 'uso');
    // Plataforma: o mesmo botão no catálogo da plataforma.
    await page.goto(`${SITE}/Admin?secao=laboratorio`);
    await page.getByText('IA da plataforma').waitFor();
    await page.getByRole('tab', { name: 'Modelos liberados' }).click();
    await page.locator('#catalogo-atualizar').waitFor();
    await foto(page, 'plataforma');
    console.log('E2E Laboratório (catálogo e custo cobrado): ok');
} finally {
    await browser.close();
}
process.exit(0);
