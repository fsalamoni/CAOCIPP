// E2E da etapa 8 do Laboratório (docs/LABORATORIO.md): o Agente na tela, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-agente.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (`labTeste/ia_simulada`).
// Confere: aparência só com o submódulo ligado; quem configura; validação (cor, balão, páginas, SVG,
// tamanho); imagem reduzida no servidor e tirada; contexto da tela no turno (registro no acervo entra
// como fonte; registro fora do acervo é avisado; contexto inválido ignorado); telas (personagem, Alt+L,
// Esc, painel com o selo do contexto, tela cheia, esconder e mostrar, páginas escolhidas, configuração).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const sharp = req('sharp');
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
const fo = (action, extra) => chamar('laboratorioFontes')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    return { ...r, t: await turno(r.conversa, r.turno), ev: await eventos(r.conversa, r.turno) };
};
const doc = (texto) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: texto }] }] });

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
const u2 = await admin.auth().createUser({ email: 'usa@teste.dev', password: 'segredo123' });
await db.doc(`users/${u2.uid}`).set({ email: 'usa@teste.dev', full_name: 'Usa', ...termos });
await db.doc(`userOrganizations/${u2.uid}_org1`).set({ id: `${u2.uid}_org1`, user_id: u2.uid, organization_id: 'org1', role: 'member', active: true, user_name: 'Usa', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia', saudacao: 'Olá! Pergunte sobre a tela aberta.' }, modelos: { orquestrador: [M], redator: [M] } } });
// Uma consulta respondida, posta no acervo por uma fonte interna (vínculo, sem cópia).
const agora = admin.firestore.FieldValue.serverTimestamp();
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '00123/2026', matter_object: 'Contratação de merenda escolar', consultant: 'Prefeitura X', status: 'Na pasta', created_at: agora, updated_at: agora });
await db.doc('processes/c1/documentos/m1').set({ titulo: 'Resposta à consulta', papel: 'minuta', situacao: 'aprovado', origem: 'editor', conteudo_json: doc('A contratação direta da merenda escolar não se sustenta.') });
const { id: rC } = await fo('salvar', { regra: { nome: 'Consultas respondidas', modulo: 'consultas', documentos: 'especies', especies: ['aprovados'] } });
await fo('sincronizar', { id: rC });
assert.ok((await db.collection('labDocs').where('fonte.registro_id', '==', 'c1').get()).size >= 1);

// 1) Sem o submódulo, nada de aparência; ligado, vem o padrão. Só quem configura salva.
assert.equal((await cfg('estado')).agente, null);
await cfg('submodulos', { submodulos: { acervo: true, assistente: true, agente_tela: true } });
let e = await cfg('estado');
assert.deepEqual([e.agente.formato, e.agente.paginas, e.nome_assistente], ['circulo', 'todas', 'Lia']);
await como('usa@teste.dev');
assert.equal((await cfg('estado')).agente.cor, '#4338ca', 'quem usa lê a aparência');
await recusa(cfg('agente_salvar', { agente: { cor: '#123456', paginas: 'todas' } }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');

// 2) Validação e imagens (reduzidas a WebP de até 256 px; tirar some de fato).
const base = { formato: 'gota', cor: '#14532d', tamanho: 'g', posicao: 'esquerda', animacao: true, balao: { texto: 'Posso ajudar?', quando: 'sempre' }, paginas: 'todas' };
await recusa(cfg('agente_salvar', { agente: { ...base, cor: '#fde047' } }), /clara demais/);
await recusa(cfg('agente_salvar', { agente: { ...base, paginas: [] } }), /páginas/);
await recusa(cfg('agente_salvar', { agente: { ...base, imagens: { principal: 'data:image/svg+xml;base64,PHN2Zz4=' } } }), /SVG/);
await recusa(cfg('agente_salvar', { agente: { ...base, imagens: { principal: 'data:image/png;base64,bm9wbmc=' } } }), /Não foi possível ler/);
const png = await sharp({ create: { width: 600, height: 400, channels: 4, background: '#14532d' } }).png().toBuffer();
const pngUrl = `data:image/png;base64,${png.toString('base64')}`;
let s = await cfg('agente_salvar', { agente: { ...base, imagens: { principal: pngUrl, pensando: pngUrl } } });
assert.match(s.agente.imagens.principal, /^data:image\/webp;base64,/);
const meta = await sharp(Buffer.from(s.agente.imagens.principal.split(',')[1], 'base64')).metadata();
assert.deepEqual([meta.format, meta.width <= 256, meta.height <= 256], ['webp', true, true]);
s = await cfg('agente_salvar', { agente: { ...base, imagens: { pensando: null } } });
assert.deepEqual(Object.keys(s.agente.imagens), ['principal'], 'manteve a principal e tirou a de pensando');
assert.deepEqual(Object.keys((await db.doc('labConfig/org1').get()).data().agente_tela.imagens), ['principal']);
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_AGENTE_SALVO').get()).size, 2);

// 3) Contexto da tela no turno.
let r = await perguntar('O que foi respondido nesta consulta?', { esforco: 'rapido', contexto: { modulo: 'consultas', id: 'c1', rotulo: 'Consulta 00123/2026' } });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.deepEqual(r.t.contexto, { modulo: 'consultas', id: 'c1', rotulo: 'Consulta 00123/2026' });
const evCtx = r.ev.find((x) => x.tipo === 'contexto');
assert.match(evCtx.texto, /entraram como fonte: \[1\]/);
assert.ok(r.t.fontes.length >= 1 && r.t.fontes[0].rotulo !== undefined);
assert.match(r.t.fontes[0].titulo, /Resposta à consulta|00123\/2026/);
r = await perguntar('E esta?', { conversa: r.conversa, esforco: 'rapido', contexto: { modulo: 'consultas', id: 'nao-existe', rotulo: 'Consulta X' } });
assert.match(r.ev.find((x) => x.tipo === 'contexto').texto, /não está no acervo/);
r = await perguntar('Sem contexto válido', { esforco: 'rapido', contexto: { modulo: 'usuarios', id: 'x' } });
assert.equal(r.t.contexto, null);
assert.ok(!r.ev.some((x) => x.tipo === 'contexto'));

// 4) Telas.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-agente-${nome}.png`, fullPage: false }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=processes&abrir=c1');
    const personagem = page.locator('[data-agente]');
    await personagem.waitFor();
    await page.getByText('Posso ajudar?').waitFor();
    await page.getByRole('dialog').getByText('00123/2026').first().waitFor();
    await foto(page, 'consulta-aberta');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    // Alt+L abre o painel com o selo do contexto (o último registro aberto na página).
    await page.keyboard.press('Alt+l');
    const painel = page.locator('[data-agente-painel]');
    await painel.waitFor();
    await painel.getByText('Contexto: Consulta 00123/2026').waitFor();
    await painel.locator('#assistente-pergunta').fill('Qual foi a resposta?');
    await painel.getByRole('button', { name: 'Enviar' }).click();
    await painel.getByText(/Segundo o acervo/).last().waitFor({ timeout: 60_000 });
    await foto(page, 'painel');
    // Arrastar e lembrar a posição.
    const cab = painel.locator('div.cursor-move');
    const b = await cab.boundingBox();
    await page.mouse.move(b.x + 60, b.y + 10); await page.mouse.down(); await page.mouse.move(300, 120, { steps: 5 }); await page.mouse.up();
    const caixa = await page.evaluate((u) => JSON.parse(localStorage.getItem(`sigo:agente:caixa:${u}:org1`)), uid);
    assert.ok(caixa.x < 400 && caixa.y < 200, 'posição lembrada');
    // Tirar o contexto; Esc fecha e devolve o foco ao personagem.
    await painel.getByRole('button', { name: 'Não usar a tela aberta nesta pergunta' }).click();
    assert.equal(await painel.locator('[data-contexto]').count(), 0);
    await painel.locator('#assistente-pergunta').press('Escape');
    await painel.waitFor({ state: 'detached' });
    await personagem.waitFor();
    // Tela cheia leva à conversa no Laboratório.
    await personagem.click();
    await painel.getByRole('button', { name: /tela cheia/ }).click();
    await page.waitForURL(/tab=laboratorio&conversa=/);
    await page.getByText(/Qual foi a resposta\?/).first().waitFor();
    // Na página do Laboratório o personagem não aparece (o assistente já está em tela cheia).
    assert.equal(await personagem.count(), 0);
    // Esconder numa página do órgão e mostrar de novo pelo Laboratório.
    const voltar = page.url();
    await page.goto(`${SITE}/Organization?id=org1&tab=processes`);
    await personagem.waitFor();
    await page.keyboard.press('Alt+l');
    await painel.getByRole('button', { name: 'Esconder o personagem' }).click();
    await personagem.waitFor({ state: 'detached' });
    await page.goto(voltar);
    await page.getByRole('button', { name: 'Mostrar o agente' }).click();
    await page.goto(`${SITE}/Organization?id=org1&tab=processes`);
    await personagem.waitFor();
    // Esconder e chamar de novo pelo botão fixo do topo: abre o painel e desfaz o "esconder".
    const topo = page.locator('[data-agente-topo]:visible');
    assert.equal(await topo.count(), 1);
    await page.keyboard.press('Alt+l');
    await painel.getByRole('button', { name: 'Esconder o personagem' }).click();
    await personagem.waitFor({ state: 'detached' });
    await page.getByText(/Personagem escondido/).waitFor();
    await page.screenshot({ path: `${SHOTS}/agente-escondido-botao-topo.png` });
    await topo.click();
    await painel.waitFor();
    await painel.getByRole('button', { name: 'Fechar', exact: true }).click();
    await personagem.waitFor();
    await page.reload();
    await personagem.waitFor();
    assert.equal(await topo.count(), 1);

    // Configuração: prévia e páginas escolhidas.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=agente`);
    await page.getByRole('tab', { name: 'Agente na tela' }).click();
    await page.locator('#agente-cor').waitFor();
    assert.equal(await page.locator('#agente-cor').inputValue(), '#14532d');
    await page.locator('#agente-cor').fill('#ffff99');
    await page.getByText(/Precisa de 4,5:1/).waitFor();
    assert.equal(await page.locator('#agente-salvar').isDisabled(), true);
    await page.locator('#agente-cor').fill('#7c2d12');
    await page.getByText('Só nestas páginas:').click();
    await foto(page, 'config');
    await page.locator('#agente-salvar').click();
    await page.getByText('Agente na tela salvo.').waitFor();
    const cfgAg = (await db.doc('labConfig/org1').get()).data().agente_tela;
    assert.deepEqual([cfgAg.cor, cfgAg.paginas], ['#7c2d12', ['info']]);
    await page.goto(`${SITE}/Organization?id=org1&tab=processes`);
    await page.getByRole('tab', { name: 'Consultas' }).first().waitFor().catch(() => undefined);
    await page.waitForTimeout(1500);
    assert.equal(await personagem.count(), 0, 'fora das páginas escolhidas');
    await page.goto(`${SITE}/Organization?id=org1&tab=info`);
    await personagem.waitFor();

    // Quem só usa, no escuro.
    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'usa@teste.dev', '/Organization?id=org1&tab=info');
    await p2.locator('[data-agente]').click();
    await p2.locator('[data-agente-painel]').getByText('Olá! Pergunte sobre a tela aberta.').waitFor();
    await p2.screenshot({ path: `${SHOTS}/laboratorio-agente-escuro.png` });
    console.log('E2E Laboratório (etapa 8): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
