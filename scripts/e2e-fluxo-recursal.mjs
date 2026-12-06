// E2E do Fluxo Recursal, nos emuladores (auth, firestore, functions), com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-fluxo-recursal.mjs"
// Confere: o modelo da biblioteca implanta unidades, rito e tipo; só o admin salva a configuração; os casos
// são processos eletrônicos (número, timeline, PDF) que não aparecem nas listas do PE no modo "só pelo
// painel" e aparecem no outro modo; documentos desligados recusam minuta no servidor; a coluna do caso
// segue a fase do rito. Na tela: painel com as cores do órgão, arrastar que pede o que falta, planilha,
// importação com repetido de fora, ficha do caso, configuração do admin e celular sem rolagem lateral.
// Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');
const { bibliotecaDeModelos } = await import('../src/lib/bibliotecaRitos.js');
const { vincularProposta, montarPayload } = await import('../src/lib/propostaRito.js');
const { configInicial } = await import('../src/lib/fluxoRecursal.js');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();

const pessoa = async (email, nome) => {
    const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' }, email);
    const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const { user } = await createUserWithEmailAndPassword(auth, email, 'segredo123');
    await db.doc(`users/${user.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
    const chamar = (fn) => (action, extra) => httpsCallable(fns, fn, { timeout: 300000 })({ organizationId: 'org1', action, ...extra }).then((r) => r.data);
    return { uid: user.uid, nome, fn: (nome, dados) => httpsCallable(fns, nome, { timeout: 300000 })(dados).then((r) => r.data), proc: chamar('secretariaProcesso'), cfg: chamar('secretariaConfig'), doc: chamar('secretariaDocumento'), pdf: (processoId) => httpsCallable(fns, 'secretariaExportarPdf', { timeout: 300000 })({ organizationId: 'org1', processoId }).then((r) => r.data) };
};
const adm = await pessoa('admin@teste.dev', 'Flávia Coordenadora');
const ana = await pessoa('ana@teste.dev', 'Ana Assessora');
await db.doc('organizations/org1').set({ name: 'PROCREC', created_by: adm.uid, secretariaConfig: { enabled: true } });
for (const [x, role] of [[adm, 'creator'], [ana, 'member']]) {
    await db.doc(`userOrganizations/${x.uid}_org1`).set({ id: `${x.uid}_org1`, user_id: x.uid, organization_id: 'org1', role, active: true, user_name: x.nome, joined_at: new Date().toISOString() });
}

// 1) O modelo da biblioteca, pelo mesmo caminho da tela (PropostaRito): unidades, rito e tipo com os dados do caso.
// Sem o id da biblioteca (como a tela faz): com ele, a implantação tomaria o modelo por um rito gravado.
const { id: _idModelo, ...modelo } = bibliotecaDeModelos().find((m) => m.id === 'fluxo-recursal-mprs');
const p0 = { exigir_tipo: false, ...vincularProposta(modelo, await adm.cfg('estado')) };
const implantado = await adm.cfg('aplicarPropostaRito', { proposta: montarPayload(p0, { criar: true, nome: 'Caso recursal', sigla: 'CR', formulario: modelo.tipo, descricao: modelo.descricao }) });
const tipoId = implantado.tipo_id;
const unidades = (await db.collection('secUnidades').where('organization_id', '==', 'org1').get()).docs;
assert.deepEqual(unidades.map((u) => u.data().nome).sort(), ['Assessoria', 'Coordenação', 'Promotores de Justiça', 'Secretaria']);
// Lotações: a coordenadora gere todas; a assessora fica na Assessoria.
for (const u of unidades) {
    const assessoria = u.data().nome === 'Assessoria';
    await u.ref.update({
        lotacoes: [{ uid: adm.uid, gestor: true, atribuicao: 'Procuradora Coordenadora' }, ...(assessoria ? [{ uid: ana.uid, atribuicao: 'Assessor' }] : [])],
        membros_uids: [adm.uid, ...(assessoria ? [ana.uid] : [])],
    });
}
const sec = unidades.find((u) => u.data().nome === 'Secretaria').id;
const estado = await adm.cfg('estado');
const rito = estado.ritos.find((r) => r.id === implantado.rito_id);
const fase = Object.fromEntries(rito.fases.map((f) => [f.nome, f.id]));

// 2) Configuração: só o admin salva; ligada, as colunas seguem o rito.
const cfg = { ...configInicial(estado, tipoId), ativo: true };
assert.equal(cfg.colunas.length, 8);
await assert.rejects(ana.cfg('salvarFluxoRecursal', { config: cfg }), /permissão "Configurar Processo Eletrônico"/);
await adm.cfg('salvarFluxoRecursal', { config: cfg });
const salvo = (await db.doc('organizations/org1').get()).data().fluxoRecursal;
assert.equal(salvo.ativo, true);
assert.equal(salvo.cartao.prazo, 'prazo_fatal');

// 3) Casos: processos eletrônicos do tipo, com os dados do formulário.
const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dia = (n) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const caso = (pj, extra) => adm.proc('autuar', {
    tipo_id: tipoId, unidade_id: sec, assunto: extra.assunto,
    campos: { processo_judicial: pj, porta_entrada: 'Intimação no eproc (Vice-Presidências)', area: 'Cível (CV)', intimacao: 'Intimado', data_envio: dia(-2), ...extra.campos },
});
const portas = modelo.tipo.campos.find((c) => c.id === 'porta_entrada').opcoes;
assert.ok(portas.includes('Intimação no eproc (Vice-Presidências)'), `portas: ${portas.join(' | ')}`);
const A = await caso('5001234-11.2026.8.21.0001', { assunto: 'Contrarrazões ao recurso especial', campos: { reu_preso: 'sim', prazo_fatal: dia(3), peca: 'Contrarrazões', area: 'Criminal (CR)' } });
const B = await caso('5009876-22.2026.8.21.0010', { assunto: 'Recurso especial: honorários', campos: { prazo_fatal: dia(12), peca: 'Recurso especial' } });
await caso('5005555-33.2026.8.21.0020', { assunto: 'Manifestação de interesse institucional', campos: { porta_entrada: 'Manifestação de interesse institucional (SGR)', intimacao: 'Aguardando intimação' } });
let lista = await adm.proc('listarFluxo');
assert.equal(lista.casos.length, 3);
assert.ok(lista.casos.every((c) => c.coluna === 'col1' && c.pode_agir === true && c.destinos.length > 0));
assert.equal(lista.casos.find((c) => c.id === A.id).campos.find((x) => x.id === 'reu_preso').valor, true);

// 4) Modo "só pelo painel": fora das listas do PE; no outro modo, dentro.
const noPE = async () => (await adm.proc('listar', { escopo: 'todos' })).processos.map((x) => x.id);
assert.ok(!(await noPE()).includes(A.id));
await adm.cfg('salvarFluxoRecursal', { config: { ...cfg, modo: 'processo_eletronico' } });
assert.ok((await noPE()).includes(A.id));
// Página do PE escondida em Páginas e módulos: o modo volta a "só pelo painel" e o motor fica.
await adm.fn('updateOrganization', { organizationId: 'org1', data: { moduleConfig: { processo_eletronico: { enabled: false } } } });
let orgAgora = (await db.doc('organizations/org1').get()).data();
assert.equal(orgAgora.fluxoRecursal.modo, 'painel');
assert.equal(orgAgora.secretariaConfig.enabled, true);
assert.ok(!(await noPE()).includes(A.id));
await assert.rejects(adm.cfg('ativar', { enabled: false }), /Fluxo Recursal/);
// Voltar a tramitar também no PE mostra a página de novo, com os casos nas listas.
assert.equal((await adm.cfg('salvarFluxoRecursal', { config: { ...cfg, modo: 'processo_eletronico' } })).pagina_pe_ligada, true);
orgAgora = (await db.doc('organizations/org1').get()).data();
assert.equal(orgAgora.moduleConfig.processo_eletronico.enabled, true);
assert.ok((await noPE()).includes(A.id));
await adm.cfg('salvarFluxoRecursal', { config: cfg });

// 5) Documentos desligados: o servidor recusa minuta; ligados, a minuta entra.
const conteudo = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Minuta de contrarrazões.' }] }] };
await adm.cfg('salvarFluxoRecursal', { config: { ...cfg, documentos: false } });
assert.equal((await adm.proc('obter', { id: A.id })).processo.documentos_desligados ?? (await adm.proc('obter', { id: A.id })).documentos_desligados, true);
await assert.rejects(adm.doc('criarMinuta', { processoId: A.id, titulo: 'Contrarrazões', tipo: 'Contrarrazões', conteudo }), /desligados/);
await adm.cfg('salvarFluxoRecursal', { config: cfg });
await adm.doc('criarMinuta', { processoId: A.id, titulo: 'Contrarrazões', tipo: 'Contrarrazões', conteudo });

// 6) A coluna segue o rito: cumpridas as ações da entrada, o caso vai à Triagem (coluna 2).
const lido = async (id) => (await db.doc(`secProcessos/${id}`).get()).data();
const marcar = async (id, acao_idx, valor) => adm.proc('marcarAcao', { id, version: (await lido(id)).version, acao_idx, feita: true, ...(valor !== undefined ? { valor } : {}) });
for (const [i, v] of [[0], [1], [2], [3, true], [5, 'Enviar à triagem']]) await marcar(A.id, i, v);
await adm.proc('avancarFase', { id: A.id, version: (await lido(A.id)).version, fase_id: fase.Triagem });
lista = await adm.proc('listarFluxo');
assert.equal(lista.casos.find((c) => c.id === A.id).coluna, 'col2');
const movimentos = (await db.collection(`secProcessos/${A.id}/movimentos`).get()).docs.map((d) => d.data().tipo);
assert.ok(movimentos.length >= 3, `timeline com ${movimentos.length} eventos`);

// 7) O PDF dos autos sai mesmo sem o caso passar pelas listas do PE.
const pdf = await adm.pdf(A.id);
assert.ok(pdf && (pdf.url || pdf.base64 || pdf.dados || pdf.path), `PDF: ${JSON.stringify(pdf).slice(0, 120)}`);

// Planilha para a importação: uma linha repetida (o caso B) e uma nova.
const csv = `${SHOTS}/fluxo-importar.csv`;
writeFileSync(csv, [
    'Processo,Porta de entrada,Data de envio,Área,Situação da intimação,Réu preso,Prazo fatal,Resumo',
    `5009876-22.2026.8.21.0010,Intimação no eproc (Vice-Presidências),${dia(-2).split('-').reverse().join('/')},Cível (CV),Intimado,não,${dia(12).split('-').reverse().join('/')},Repetido`,
    `5007777-44.2026.8.21.0030,Intimação no eproc (Vice-Presidências),${dia(-1).split('-').reverse().join('/')},Criminal (CR),Intimado,sim,${dia(5).split('-').reverse().join('/')},Agravo em recurso especial`,
].join('\n'));

const entrar = async (page, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(c.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/fluxo-${nome}.png` }); };
const semRolagemLateral = async (page, onde) => {
    const m = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(m[0] <= m[1], `${onde}: a página tem ${m[0]} px numa tela de ${m[1]} px`);
};

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    // Painel no computador (1366x768): colunas com as cores, cartões com dados, etiquetas e prazo.
    let page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=fluxo-recursal-painel');
    await page.getByRole('heading', { name: 'Painel do Fluxo Recursal' }).waitFor({ timeout: 60000 });
    await page.getByText('5001234-11.2026.8.21.0001').first().waitFor();
    await page.locator('[data-caso] >> text=Réu preso').first().waitFor();
    await foto(page, 'painel-1366');

    // Arrastar o caso B para a Triagem: o servidor diz o que falta e a janela oferece abrir o caso.
    const cartao = page.locator('[data-caso]', { hasText: '5009876-22.2026.8.21.0010' }).first();
    const alvo = page.locator('[data-coluna="col2"]').first();
    const a = await cartao.boundingBox(); const b = await alvo.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 20, a.y + 30, { steps: 5 });
    await page.mouse.move(b.x + b.width / 2, b.y + 120, { steps: 15 });
    await foto(page, 'painel-arrastando');
    await page.mouse.up();
    await page.getByRole('dialog').waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Mover' }).click();
    // O servidor recusa (faltam as ações da entrada, ou a saída pede motivo) e a janela diz o que é.
    const aviso = page.getByRole('dialog').getByRole('alert');
    await aviso.waitFor({ timeout: 30000 });
    console.log('aviso ao mover:', await aviso.innerText());
    assert.equal((await lido(B.id)).fase_atual, fase['Entrada e classificação']);
    await foto(page, 'painel-falta');
    await page.keyboard.press('Escape');

    // Planilha: colunas do tipo, exportação e importação com o repetido de fora.
    await page.goto(`${SITE}/Organization?id=org1&tab=fluxo-recursal`);
    await page.getByRole('heading', { name: 'Fluxo Recursal', exact: true }).waitFor({ timeout: 60000 });
    await page.locator('tbody tr', { hasText: '5001234' }).waitFor();
    await foto(page, 'planilha-1366');
    // Planilha (TanStack Table): ordenar, esconder, mover e alargar coluna; a escolha fica depois de recarregar.
    const titulos = () => page.locator('thead th').allTextContents();
    const primeira = () => page.locator('tbody tr').first().innerText();
    const resumo = page.locator('thead th', { hasText: 'Resumo do caso' });
    await resumo.getByRole('button').click();
    assert.match(await primeira(), /Contrarrazões ao recurso especial/);
    assert.equal(await resumo.getAttribute('aria-sort'), 'ascending');
    await resumo.getByRole('button').click();
    assert.match(await primeira(), /Recurso especial: honorários/);
    await page.getByRole('button', { name: 'Tirar a ordenação' }).click();
    await page.getByRole('button', { name: 'Colunas', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Unidade', exact: true }).uncheck();
    const antes = (await titulos()).findIndex((t) => t.includes('Resumo do caso'));
    await page.getByRole('button', { name: 'Mover Resumo do caso para a esquerda' }).click();
    await page.keyboard.press('Escape');
    assert.ok(!(await titulos()).some((t) => t.includes('Unidade')), 'Unidade escondida');
    assert.equal((await titulos()).findIndex((t) => t.includes('Resumo do caso')), antes - 1);
    const largura = async () => (await resumo.boundingBox()).width;
    const l0 = await largura();
    await page.getByRole('separator', { name: 'Largura da coluna Resumo do caso' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    assert.ok(await largura() >= l0 + 30, `alargou de ${l0} para ${await largura()}`);
    await page.reload();
    await page.locator('tbody tr', { hasText: '5001234' }).waitFor({ timeout: 60000 });
    assert.ok(!(await titulos()).some((t) => t.includes('Unidade')), 'Unidade segue escondida');
    assert.equal((await titulos()).findIndex((t) => t.includes('Resumo do caso')), antes - 1, 'a ordem das colunas ficou');
    assert.ok(await largura() >= l0 + 30, 'a largura ficou');
    await foto(page, 'planilha-colunas');
    await page.getByRole('button', { name: 'Colunas', exact: true }).click();
    await page.getByRole('button', { name: 'Restaurar o padrão' }).click();
    await page.keyboard.press('Escape');
    assert.ok((await titulos()).some((t) => t.includes('Unidade')), 'o padrão voltou');
    console.log('ok planilha: ordena, esconde, move e alarga colunas, e guarda a escolha');
    await page.getByRole('button', { name: 'Importar', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles(csv);
    await page.waitForTimeout(2500); await foto(page, 'importar-antes'); await page.getByText('de 2 linha(s) prontas', { exact: false }).waitFor();
    await page.getByText('Já existe: fica de fora.').waitFor();
    await foto(page, 'importar');
    await page.getByRole('button', { name: /Importar 1 caso/ }).click();
    await page.getByText('1 caso(s) criado(s).').waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Fechar' }).click();
    const depois = (await adm.proc('listarFluxo')).casos;
    assert.equal(depois.length, 4);
    // Data do CSV em dd/mm/aaaa (como o Excel em português grava): não pode virar data americana.
    const importado = depois.find((c) => c.campos.some((x) => x.id === 'processo_judicial' && x.valor === '5007777-44.2026.8.21.0030'));
    assert.equal(importado.campos.find((x) => x.id === 'prazo_fatal').valor, dia(5));
    assert.equal(importado.campos.find((x) => x.id === 'reu_preso').valor, true);

    // Visualização rápida na lateral: dados, documentos dos autos e timeline, sem sair da planilha.
    await page.locator('tbody tr', { hasText: '5001234' }).click();
    const lateral = page.getByRole('dialog');
    await lateral.getByRole('heading', { name: 'Timeline' }).waitFor({ timeout: 60000 });
    await lateral.getByText(/Documentos nos autos \(\d+\)/).waitFor();
    await lateral.getByText('Principais informações').waitFor();
    assert.ok(await lateral.locator('ol li').count() > 0, 'timeline sem eventos');
    await foto(page, 'visualizacao-rapida');
    // Ficha do caso: a tela do processo, com timeline, documentos e PDF.
    await lateral.getByRole('button', { name: /Abrir o caso/ }).first().click();
    await page.getByText('Contrarrazões ao recurso especial').first().waitFor({ timeout: 60000 });
    await foto(page, 'ficha');

    // Configuração do admin: colunas com as cores, etiquetas, faixas de prazo.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=fluxo_recursal`);
    await page.getByRole('heading', { name: 'Colunas do painel' }).waitFor({ timeout: 60000 });
    await foto(page, 'config');

    // Páginas e módulos: esconder a página do PE deixa o Fluxo Recursal só pelo painel.
    await db.doc('platformConfig/featureFlags').set({ flags: { custom_entities: true } }, { merge: true });
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=modules`);
    const interruptorPE = page.getByRole('switch', { name: 'Mostrar a página Processo Eletrônico' });
    await interruptorPE.waitFor({ timeout: 60000 });
    await interruptorPE.click();
    await page.getByText(/Oculta\. O Fluxo Recursal continua funcionando/).waitFor();
    await foto(page, 'paginas-pe-oculta');
    await page.getByRole('button', { name: 'Salvar páginas' }).click();
    await page.getByText('Páginas atualizadas com sucesso!').waitFor({ timeout: 60000 });
    const depoisDeSalvar = (await db.doc('organizations/org1').get()).data();
    assert.equal(depoisDeSalvar.moduleConfig.processo_eletronico.enabled, false);
    assert.equal(depoisDeSalvar.secretariaConfig.enabled, true);
    assert.equal(depoisDeSalvar.fluxoRecursal.ativo, true);
    await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
    await page.getByRole('heading', { name: 'Página do Processo Eletrônico escondida' }).waitFor({ timeout: 60000 });
    await foto(page, 'pe-escondida');
    // O caso abre direto (link de aviso) e volta aos casos do Fluxo Recursal.
    await page.goto(`${SITE}/ProcessoEletronico?org=org1&p=${A.id}`);
    await page.getByRole('button', { name: 'Casos' }).click({ timeout: 60000 });
    await page.waitForURL(/tab=fluxo-recursal/, { timeout: 60000 });
    await page.close();

    // Tela larga e tema escuro.
    page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, colorScheme: 'dark', deviceScaleFactor: 1 });
    await entrar(page, '/Organization?id=org1&tab=fluxo-recursal-painel');
    await page.getByText('5001234-11.2026.8.21.0001').first().waitFor({ timeout: 60000 });
    await foto(page, 'painel-1920-escuro');
    // No painel, o cartão também abre a visualização rápida.
    await page.getByRole('button', { name: /5001234-11\.2026\.8\.21\.0001/ }).first().click();
    await page.getByRole('dialog').getByRole('heading', { name: 'Timeline' }).waitFor({ timeout: 60000 });
    await foto(page, 'visualizacao-rapida-1920-escuro');
    await page.keyboard.press('Escape');
    await page.close();

    // Celular: sem rolagem lateral da página (o quadro rola por dentro).
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=fluxo-recursal-painel');
    await page.getByText('5001234-11.2026.8.21.0001').first().waitFor({ timeout: 60000 });
    await semRolagemLateral(page, 'painel no celular');
    await foto(page, 'painel-celular');
    await page.close();
} finally {
    await browser.close();
}
console.log('e2e fluxo recursal: ok');
process.exit(0);
