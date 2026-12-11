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
assert.equal(salvo.config.modulos.expedientes.ligado, true, 'etapa 8: Expedientes liga');
assert.equal(salvo.config.modulos.parcerias.ligado, false, 'o que não veio fica desligado');
assert.equal(salvo.config.teto_analise_brl, 2.5);
c = await apoio('org1', 'config_obter');
assert.equal(c.diagnostico.find((i) => i.id === 'modulo').ok, true);
assert.equal(c.diagnostico.find((i) => i.id === 'estilo').ok, true);
assert.equal(c.atualizado.por, 'Admin');
assert.equal((await db.collection('auditLogs').where('organization_id', '==', 'org1').where('action', '==', 'ANALISE_PRELIMINAR_CONFIG').get()).size, 1);
assert.deepEqual((await cfg('org1', 'estado')).apoio.modulos.processes, { ligado: true });

await como('membro@teste.dev');
await recusa(apoio('org1', 'config_obter'), /Configurar o (Laboratório|assistente|acervo)/);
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

    // Órgão sem concessão: nenhuma aba, e o endereço direto cai na primeira aba de Qualidade e governança.
    await page.goto(`${SITE}/Organization?id=org2&tab=admin&secao=laboratorio&aba=analise`);
    await page.waitForURL(/secao=qualidade_ia/);
    await page.getByRole('tab', { name: 'Avaliação', exact: true, selected: true }).waitFor();
    assert.equal(await page.getByRole('tab', { name: 'Análise preliminar' }).count(), 0, 'org2 sem a aba');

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

// ---------------------------------------------------------------- Etapa 2: o motor em passos (servidor)
// Provedor simulado. O motor também roda aqui no script (rotina), por isso o processo se declara no emulador.
process.env.FUNCTIONS_EMULATOR = 'true';
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const fo = (action, extra) => chamar('laboratorioFontes')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const M = (modelo) => ({ provedor: 'openai', modelo });
const doc = (texto) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: texto }] }] });
const PARECER = 'O prazo máximo do contrato emergencial é de um ano, vedada a prorrogação, conforme o art. 75, VIII, da Lei 14.133.';
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [
    { id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'], nivel: 'rapido' },
    { id: 'gpt-fora-do-ar', nome: 'Fora do ar', entrada: 1, saida: 1, capacidades: ['texto'] },
] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
await cv('config_salvar', { config: {
    identidade: { nome: 'Lia', descricao: 'Assistente.', saudacao: 'Olá.', sugestoes: [], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-fora-do-ar'), M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
} });
const agora = admin.firestore.FieldValue.serverTimestamp();
await db.doc('processes/antiga').set({ organization_id: 'org1', process_number: '00010/2025', matter_object: 'Prorrogação de contrato emergencial de transporte escolar', consultant: 'Prefeitura A', updated_at: agora });
await db.doc('processes/antiga/documentos/p1').set({ titulo: 'Parecer', papel: 'minuta', situacao: 'aprovado', origem: 'editor', conteudo_json: doc(PARECER) });
await db.doc('processes/outra').set({ organization_id: 'org1', process_number: '00011/2025', matter_object: 'Concurso público para professores', consultant: 'Prefeitura B', updated_at: agora });
await db.doc('processes/nova').set({ organization_id: 'org1', process_number: '00042/2026', matter_object: 'Contrato emergencial de transporte escolar: prorrogação', consultant: 'Prefeitura C', responsible_user_id: uid, updated_at: agora });
await db.doc('processes/sigilosa').set({ organization_id: 'org1', process_number: '00043/2026', matter_object: 'Contrato emergencial de transporte escolar', access_restriction: 'Sim', updated_at: agora });
const { id: regra } = await fo('salvar', { regra: { nome: 'Consultas', modulo: 'consultas', documentos: 'especies', especies: ['aprovados'] } });
await fo('sincronizar', { id: regra });
// Etapa 3: consulta parecida que ainda não está no acervo (criada depois da sincronização): só a busca estruturada acha.
await db.doc('processes/fora').set({ organization_id: 'org1', process_number: '00020/2025', matter_object: 'Pode prorrogar contrato emergencial de transporte escolar rural?', consultant: 'Prefeitura D', updated_at: agora });
const outro = await admin.auth().createUser({ email: 'outro@teste.dev', password: 'segredo123' });
await db.doc(`userOrganizations/${outro.uid}_org1`).set({ id: `${outro.uid}_org1`, user_id: outro.uid, organization_id: 'org1', active: true, role: 'member', user_name: 'Outro', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
const salvarCfg = async (x) => apoio('org1', 'config_salvar', { config: { ...(await apoio('org1', 'config_obter')).config, ...x } });
await salvarCfg({ quem_ve: 'grupo', quem_pede: { modo: 'lista', pessoas: [membro.uid], unidades: [] } });
const PEDIDO = { contexto: 'A Prefeitura C pergunta se pode prorrogar o contrato emergencial de transporte escolar por mais seis meses.', questoes: ['Pode prorrogar o contrato emergencial?', 'Qual o prazo máximo?'] };
const ap = (action, extra) => apoio('org1', action, extra);
const mesAtual = `org1_${new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7)}`;

// 1) Quem pede: só quem está na lista (o admin configura, mas não pede).
await recusa(ap('pedir', { registroId: 'nova', pedido: PEDIDO }), /não está entre/);
await como('membro@teste.dev');
await recusa(ap('pedir', { registroId: 'nova', pedido: { contexto: 'curto' } }), /contexto/);
await recusa(ap('pedir', { registroId: 'nao-existe', pedido: PEDIDO }), /Registro não encontrado/);
const e1 = await ap('estimar', { registroId: 'nova', pedido: PEDIDO });
assert.ok(e1.estimado_brl > 0 && e1.estimado_brl <= e1.teto_brl, `estimativa ${e1.estimado_brl}`);
const { id: a1, versao } = await ap('pedir', { registroId: 'nova', pedido: PEDIDO });
assert.equal(versao, 1);
await recusa(ap('pedir', { registroId: 'nova', pedido: PEDIDO }), /em andamento/);
assert.equal((await db.doc('processes/nova').get()).data().ia_analise.status, 'na_fila');
assert.equal((await ap('obter', { registroId: 'nova' })).analise.status, 'na_fila');

// 2) Roda os 10 passos (o orquestrador começa no modelo fora do ar e passa ao reserva).
assert.equal((await ap('rodar', { id: a1 })).status, 'concluida_aviso');
let r = (await ap('obter', { registroId: 'nova' })).analise;
assert.equal(r.passo, 10);
assert.ok(r.avisos.some((x) => /busca por sentido/.test(x)), `aviso da busca só por palavras: ${r.avisos}`);
assert.equal(r.saidas.entendimento.materia, 'Contrato emergencial de transporte escolar');
const sem = r.saidas.semelhantes.itens.map((x) => x.registro_id);
assert.ok(sem.includes('antiga'), `achou a consulta antiga: ${sem}`);
assert.ok(!sem.includes('nova') && !sem.includes('sigilosa'), 'nem a própria nem a restrita');
assert.ok(sem.includes('fora'), 'a busca estruturada acha a consulta fora do acervo');
assert.equal(r.saidas.semelhantes.itens.find((x) => x.registro_id === 'fora').no_acervo, false);
assert.equal(r.saidas.semelhantes.itens.find((x) => x.registro_id === 'antiga').no_acervo, true, JSON.stringify(r.saidas.semelhantes.itens));
assert.ok(r.saidas.fichas.fichas.some((f) => f.registro_id === 'fora'), 'ficha pela capa do registro');
assert.ok(r.avisos.some((x) => /restrição de acesso ficaram de fora/.test(x)), 'avisa a restrita deixada de fora');
assert.equal(r.saidas.fichas.do_cache, 0);
const ficha = r.saidas.fichas.fichas.find((f) => f.registro_id === 'antiga');
assert.equal(ficha.semelhanca, 'alta');
assert.equal(ficha.pontos[0].literal, true, 'trecho copiado do texto lido');
assert.equal(ficha.texto, undefined, 'o texto lido fica no servidor');
assert.equal(r.saidas.questoes.questoes.length, 2);
assert.match(r.saidas.minuta.texto, /^MINUTA/);
assert.match(r.saidas.minuta.texto, /\[1\]/);
// Etapa 4 (T9): o parecer aprovado da consulta semelhante vira modelo de estilo (o texto fica no servidor).
assert.deepEqual(r.saidas.estilo.modelos.map((x) => x.origem), ['semelhante'], JSON.stringify(r.saidas.estilo));
assert.equal(r.saidas.estilo.modelos[0].texto, undefined);
assert.match(r.saidas.minuta.texto, /simulado: 1 modelo\(s\) de estilo/);
// Etapa 4 (T10): a transcrição entre aspas confere com a fonte.
assert.ok(r.saidas.conferencia.transcricao.transcricoes >= 1, JSON.stringify(r.saidas.conferencia.transcricao));
assert.equal(r.saidas.conferencia.transcricao.problemas.length, 0);
assert.equal(r.saidas.conferencia.corrigida, false);
assert.equal(r.saidas.conferencia.modo, 'regras');
assert.equal(r.saidas.conferencia.problemas.length, 0, JSON.stringify(r.saidas.conferencia.problemas));
assert.equal(r.saidas.entrega.fontes[0].tipo, 'consulta');
assert.ok(r.custo_brl > 0);
assert.equal((await db.doc('processes/nova').get()).data().ia_analise.status, 'concluida_aviso');
// 6.68: a análise preliminar na barra "IA" de quem pediu, com os 10 passos e o atalho do módulo.
{
    const tb = (await db.doc(`labTarefas/apoio_${a1}`).get()).data();
    assert.deepEqual([tb.tipo, tb.total, tb.feitos, tb.erros, tb.oculta], ['apoio', 10, 10, 0, false]);
    assert.deepEqual(tb.abre, { tipo: 'registro', modulo: 'processes', id: 'nova' }, '6.81: o atalho leva ao registro');
}
const hist = (await db.collection('processes/nova/history').get()).docs.map((x) => x.data().action);
assert.ok(hist.some((x) => /pedida por Membro/.test(x)) && hist.some((x) => /concluída \(versão 1\)/.test(x)), hist.join(' | '));
const sino = (await db.collection('notifications').where('type', '==', 'analise_preliminar').get()).docs.map((x) => x.data().user_id).sort();
assert.deepEqual(sino, [membro.uid, uid].sort(), 'avisa quem pediu e o responsável');
const fins = new Set((await db.collection('labUso').where('organization_id', '==', 'org1').get()).docs.map((x) => x.data().finalidade));
for (const f of ['entendimento', 'fichas', 'questoes', 'minuta']) assert.ok(fins.has(`analise_preliminar:${f}`), f);
for (const acao of ['ANALISE_PRELIMINAR_PEDIDA', 'ANALISE_PRELIMINAR_CONCLUIDA']) assert.equal((await db.collection('auditLogs').where('action', '==', acao).get()).size, 1, acao);
const refMes = db.doc(`labApoioMes/${mesAtual}`);
assert.ok((await refMes.get()).data().custo_brl > 0);

// 3) Quem vê: "grupo" esconde de quem não tem atribuição; "todos" mostra; o responsável e quem configura sempre.
await como('outro@teste.dev');
assert.deepEqual((await ap('obter', { registroId: 'nova' })).versoes, []);
await recusa(ap('rodar', { id: a1 }), /Análise não encontrada/);
await como('admin@teste.dev');
assert.equal((await ap('obter', { registroId: 'nova' })).versoes.length, 1);
await salvarCfg({ quem_ve: 'todos' });
await como('outro@teste.dev');
assert.equal((await ap('obter', { registroId: 'nova' })).versoes.length, 1);
await recusa(ap('cancelar', { id: a1 }), /Só quem pediu/);

// 4) Cancelar na fila; versão 2.
await como('membro@teste.dev');
const { id: a2, versao: v2 } = await ap('pedir', { registroId: 'nova', pedido: PEDIDO });
assert.equal(v2, 2);
assert.equal((await ap('cancelar', { id: a2 })).status, 'cancelada');
assert.equal((await ap('obter', { registroId: 'nova', id: a2 })).analise.status, 'cancelada');
assert.ok((await db.doc(`labTarefas/apoio_${a2}`).get()).data().cancelada_em, '6.68: cancelada também na barra');

// 5) Teto do mês: para no meio e retoma depois; a profunda usa o verificador.
const { id: a3 } = await ap('pedir', { registroId: 'nova', pedido: { ...PEDIDO, profundidade: 'profunda' } });
const gasto = (await refMes.get()).data().custo_brl;
await refMes.update({ custo_brl: 1000 });
assert.equal((await ap('rodar', { id: a3 })).status, 'parada');
r = (await ap('obter', { registroId: 'nova' })).analise;
assert.match(r.motivo, /teto do mês/);
assert.equal(r.pode_retomar, true);
await recusa(ap('pedir', { registroId: 'antiga', pedido: PEDIDO }), /teto do mês/);
await refMes.update({ custo_brl: gasto });
assert.equal((await ap('retomar', { id: a3 })).status, 'na_fila');
assert.equal((await ap('rodar', { id: a3 })).status, 'concluida_aviso');
const r3 = (await ap('obter', { registroId: 'nova', id: a3 })).analise;
assert.equal(r3.saidas.conferencia.modo, 'ia');
assert.ok(r3.saidas.fichas.do_cache >= 2, `T8: fichas reaproveitadas (${r3.saidas.fichas.do_cache})`);
// T6: com "incluir restritos", a consulta restrita parecida entra e a análise fica restrita.
const { id: a6 } = await ap('pedir', { registroId: 'antiga', pedido: { ...PEDIDO, incluir_restritos: true } });
assert.equal((await db.doc(`labApoio/${a6}`).get()).data().restrita, true);
await ap('rodar', { id: a6 });
assert.ok((await ap('obter', { registroId: 'antiga', id: a6 })).analise.saidas.semelhantes.itens.some((x) => x.registro_id === 'sigilosa'), 'restrita entra com a marcação');

// 6) Concessão revogada no meio: para com o motivo; prazo vencido volta à fila; a rotina termina.
const { id: a4 } = await ap('pedir', { registroId: 'antiga', pedido: PEDIDO });
await como('admin@teste.dev');
await plat('reservada', { funcao: 'analise_preliminar', orgId: 'org1', conceder: false });
const { rodarApoio, retomarApoios } = req('./lib/laboratorio/apoioMotor.js');
assert.equal(await rodarApoio(db, a4, Date.now() + 60_000), 'parada');
assert.match((await db.doc(`labApoio/${a4}`).get()).data().motivo, /Pausada pela administração/);
await plat('reservada', { funcao: 'analise_preliminar', orgId: 'org1', conceder: true });
await ap('retomar', { id: a4 });
assert.equal(await rodarApoio(db, a4, Date.now() - 1), 'na_fila');
await retomarApoios(db, Date.now() + 120_000);
assert.equal((await db.doc(`labApoio/${a4}`).get()).data().status, 'concluida_aviso');

// 7) Consulta com restrição de acesso: exige a marcação; a análise fica restrita (só quem pediu, responsável e quem configura).
await como('membro@teste.dev');
await recusa(ap('pedir', { registroId: 'sigilosa', pedido: PEDIDO }), /restrição de acesso/);
const { id: a5 } = await ap('pedir', { registroId: 'sigilosa', pedido: { ...PEDIDO, confirmo_restrita: true } });
assert.equal((await db.doc(`labApoio/${a5}`).get()).data().restrita, true);
await ap('cancelar', { id: a5 });
await como('outro@teste.dev');
assert.deepEqual((await ap('obter', { registroId: 'sigilosa' })).versoes, [], 'restrita some mesmo com "todos"');
console.log('E2E análise preliminar etapas 2 e 3 (motor e semelhantes): ok');

// ---------------------------------------------------------------- Etapa 4: estilo do órgão e conferência de transcrição
// 1) Candidatos a documento de estilo: o parecer aprovado entra; a capa não.
await como('admin@teste.dev');
const co = await ap('config_obter');
const parecerAntiga = (await db.collection('labDocs').where('fonte.registro_id', '==', 'antiga').get()).docs.find((x) => x.data().fonte.documento_id);
assert.ok(co.estilo_candidatos.some((x) => x.id === parecerAntiga.id), 'parecer aprovado é candidato');
assert.ok(!co.estilo_candidatos.some((x) => /capa/.test(x.origem)), 'capa não é candidata');
// 2) Gerar guia: só quem configura; lê o documento fixado, não grava, audita e conta no mês.
await como('membro@teste.dev');
await recusa(ap('config_gerar_guia', {}), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
const g = await ap('config_gerar_guia', { docs: [parecerAntiga.id] });
assert.match(g.guia, /Guia simulado a partir de 1 parecer/);
assert.equal(g.lidos.length, 1);
assert.equal((await ap('config_obter')).config.estilo.guia, co.config.estilo.guia, 'gerar não grava');
assert.equal((await db.collection('auditLogs').where('action', '==', 'ANALISE_PRELIMINAR_GUIA').get()).size, 1);
assert.ok((await db.collection('labUso').where('finalidade', '==', 'analise_preliminar:guia').get()).size >= 1);
await salvarCfg({ estilo: { docs: [parecerAntiga.id], guia: g.guia, skill: '' } });
// 3) Citação inventada entre aspas: a conferência acha, a minuta é reescrita uma vez e a nova confere.
await como('membro@teste.dev');
const { id: a7 } = await ap('pedir', { registroId: 'nova', pedido: { ...PEDIDO, contexto: `${PEDIDO.contexto} ASPAS-FALSAS` } });
await ap('rodar', { id: a7 });
const r7 = (await ap('obter', { registroId: 'nova', id: a7 })).analise;
assert.equal(r7.saidas.conferencia.transcricao_antes, 1, JSON.stringify(r7.saidas.conferencia));
assert.equal(r7.saidas.conferencia.corrigida, true);
assert.equal(r7.saidas.conferencia.transcricao.problemas.length, 0);
assert.doesNotMatch(r7.saidas.minuta.texto, /inventado/);
assert.equal(r7.saidas.estilo.modelos[0].origem, 'fixado', 'o fixado vem antes; a semelhante repetida não duplica');
assert.equal(r7.saidas.estilo.modelos.length, 1);
console.log('E2E análise preliminar etapa 4 (estilo e transcrição): ok');

// ---------------------------------------------------------------- Etapa 5: o pedido (servidor e telas)
// 1) formulario: quem não está em "quem pede" recebe só pode: false; quem está recebe bases, limites e impedimento.
await como('outro@teste.dev');
assert.deepEqual(await ap('formulario'), { pode: false });
await como('membro@teste.dev');
const fm = await ap('formulario');
assert.equal(fm.pode, true);
assert.equal(fm.impedimento, null);
assert.ok(fm.bases.some((b) => b.id === 'acervo'));
assert.equal(fm.limites.anexos, 5);
// 2) Estimar no cadastro (sem consulta ainda): anexos pesam; restrita avisa.
const semAnexo = await ap('estimar', { pedido: PEDIDO });
const comAnexo = await ap('estimar', { pedido: PEDIDO, anexos_qtd: 3 });
assert.ok(comAnexo.estimado_brl > semAnexo.estimado_brl, `anexos pesam (${semAnexo.estimado_brl} < ${comAnexo.estimado_brl})`);
assert.equal((await ap('estimar', { pedido: PEDIDO, restrita: true })).restrita, true);
// 3) Anexo do registro: só anexo da própria consulta; o texto entra na análise e fica no servidor.
await db.doc('processes/outra/documentos/ax1').set({ titulo: 'Ofício do consulente', papel: 'anexo', origem: 'editor', conteudo_json: doc('O ofício pede a prorrogação por mais seis meses do contrato emergencial.') });
await db.doc('processes/outra/documentos/mn1').set({ titulo: 'Minuta', papel: 'minuta', origem: 'editor', conteudo_json: doc('Rascunho.') });
await recusa(ap('pedir', { registroId: 'outra', pedido: { ...PEDIDO, anexos: ['mn1'] } }), /não é anexo deste registro/);
const { id: a8 } = await ap('pedir', { registroId: 'outra', pedido: { ...PEDIDO, anexos: ['ax1'] } });
await ap('rodar', { id: a8 });
const r8 = (await ap('obter', { registroId: 'outra', id: a8 })).analise;
assert.deepEqual(r8.saidas.preparo.anexos, [{ id: 'ax1', titulo: 'Ofício do consulente' }], JSON.stringify(r8.saidas.preparo));
assert.deepEqual(r8.pedido.anexos, ['ax1']);
console.log('E2E análise preliminar etapa 5 (servidor): ok');

// 4) Telas: cadastro com pedido, pedido pela ficha, escuro e celular.
await como('admin@teste.dev');
await salvarCfg({ quem_pede: { modo: 'todos', pessoas: [], unidades: [] } });
const browser5 = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser5.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(e.message));
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=processes');
    await page.getByRole('button', { name: 'Adicionar Consulta' }).click();
    const dlg = page.getByRole('dialog', { name: 'Nova Consulta' });
    await dlg.locator('#process_number').fill('00099/2026');
    await dlg.locator('#consultant').fill('Prefeitura E');
    await dlg.getByRole('combobox').filter({ hasText: 'Selecione a cidade' }).click();
    await page.getByPlaceholder('Buscar cidade...').fill('Porto Alegre');
    await page.getByRole('option', { name: 'Porto Alegre', exact: true }).click();
    await dlg.locator('#matter_object').fill('Prorrogação de contrato emergencial de transporte escolar por seis meses');
    await dlg.getByRole('heading', { name: 'Pedir análise preliminar ao assistente' }).waitFor();
    await dlg.getByRole('button', { name: 'Pedir', exact: true }).click();
    assert.match(await dlg.locator('#apoio-contexto').inputValue(), /Prorrogação de contrato emergencial/, 'contexto vem do objeto');
    await dlg.locator('#apoio-questoes').fill('Pode prorrogar o contrato emergencial?');
    await dlg.getByText(/Custo estimado: cerca de/).waitFor({ timeout: 30_000 });
    await dlg.getByRole('button', { name: 'Opções avançadas' }).click();
    await dlg.getByRole('heading', { name: 'Pedir análise preliminar ao assistente' }).scrollIntoViewIfNeeded();
    await foto(page, 'cadastro-pc');
    await dlg.getByRole('button', { name: 'Cadastrar e pedir análise' }).click();
    await page.getByText('Análise preliminar pedida.').first().waitFor({ timeout: 60_000 });
    const nova5 = (await db.collection('processes').where('process_number', '==', '00099/2026').get()).docs[0];
    assert.ok(nova5, 'consulta criada');
    const an5 = (await db.collection('labApoio').where('registro_id', '==', nova5.id).get()).docs;
    assert.equal(an5.length, 1, 'análise pedida para a consulta nova');
    assert.match(an5[0].data().pedido.questoes[0], /Pode prorrogar/);

    // Pedido pela ficha (consulta sem análise).
    await page.goto(`${SITE}/Organization?id=org1&tab=processes&abrir=fora`);
    const ficha = page.getByRole('dialog').filter({ hasText: 'Análise preliminar do assistente' });
    await ficha.getByText('Nenhuma análise pedida.').waitFor({ timeout: 60_000 });
    await ficha.getByRole('button', { name: 'Pedir análise preliminar' }).click();
    const dp = page.getByRole('dialog', { name: 'Pedir análise preliminar ao assistente' });
    assert.match(await dp.locator('#apoio-contexto').inputValue(), /prorrogar contrato emergencial/);
    await dp.getByText(/Custo estimado: cerca de/).waitFor({ timeout: 30_000 });
    await foto(page, 'ficha-pedido-pc');
    await dp.getByRole('button', { name: 'Pedir análise' }).click();
    await page.getByText('Análise preliminar pedida.').first().waitFor({ timeout: 60_000 });
    assert.equal((await db.collection('labApoio').where('registro_id', '==', 'fora').get()).size, 1);

    // Escuro e celular: o cadastro com a seção aberta.
    for (const [nome, vp, esquema] of [['cadastro-escuro', { width: 1366, height: 768 }, 'dark'], ['cadastro-celular', { width: 390, height: 844 }, 'light']]) {
        const pg = await browser5.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        pg.on('pageerror', (e) => erros.push(e.message));
        await entrar(pg, 'admin@teste.dev', '/Organization?id=org1&tab=processes');
        await pg.getByRole('button', { name: 'Adicionar Consulta' }).click();
        const d = pg.getByRole('dialog', { name: 'Nova Consulta' });
        await d.locator('#matter_object').fill('Contrato emergencial de transporte escolar');
        await d.getByRole('button', { name: 'Pedir', exact: true }).click();
        await d.locator('#apoio-contexto').scrollIntoViewIfNeeded();
        if (nome === 'cadastro-celular') {
            const larg = await pg.evaluate(() => document.documentElement.scrollWidth);
            assert.ok(larg <= 400, `sem rolagem lateral no celular (${larg}px)`);
        }
        await pg.waitForTimeout(500);
        await pg.screenshot({ path: `${SHOTS}/apoio-${nome}.png` });
    }
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar etapa 5 (telas): ok');
} catch (err) {
    for (const [i, pg] of browser5.contexts().flatMap((cx) => cx.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha5-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser5.close();
}

// ── Etapa 6: resultado na consulta, levar ao editor, refazer só a minuta ──
await como('admin@teste.dev');
const rd = (action, extra) => chamar('registroDocumento')(action, { organizationId: 'org1', modulo: 'processes', registroId: 'outra', ...extra });
await rd('salvarConfig', { config: { enabled: true, fases_elaboracao: ['Em revisão'], fases_aprovacao: ['Em revisão'], assinatura: 'nao' } });
await db.doc('processes/outra').update({ review_submission_date: '2026-12-01' });
// 1) Levar ao editor: o texto vem da análise (o conteúdo mandado é ignorado), com o selo e a trilha.
const minuta8 = r8.saidas.minuta.texto;
assert.ok(minuta8.length > 20, 'a análise da etapa 5 tem minuta');
await recusa(rd('criarMinuta', { titulo: 'X', assistente: a8 + 'x' }), /não está pronta/);
const { id: dm } = await rd('criarMinuta', { titulo: 'Minuta preliminar do assistente (versão 1)', tipo: 'Parecer', assistente: a8, conteudo: doc('IGNORADO') });
const gravado = (await db.doc(`processes/outra/documentos/${dm}`).get()).data();
assert.equal(gravado.assistente.analise_id, a8);
assert.ok(!JSON.stringify(gravado).includes('IGNORADO'), 'conteúdo da tela ignorado');
const item6 = (await rd('listar')).documentos.find((d) => d.id === dm);
assert.deepEqual(item6.assistente, { versao: r8.versao, sem_edicao: true });
assert.ok((await db.collection('auditLogs').where('action', '==', 'ANALISE_PRELIMINAR_LEVADA_AO_EDITOR').get()).size >= 1);
// 2) Aprovar sem editar pede "Revisei".
await recusa(rd('aprovar', { docId: dm, assinar: false }), /Revisei esta minuta/);
// 3) Refazer só a minuta: nova versão, mesma pesquisa copiada, roda a partir da minuta.
await recusa(ap('refazer_minuta', { id: a8 + 'x' }), /não encontrada|Não encontrad/i);
const { id: a9, versao: v9 } = await ap('refazer_minuta', { id: a8 });
assert.equal(v9, r8.versao + 1);
const n9 = (await db.doc(`labApoio/${a9}`).get()).data();
assert.equal(n9.passo, 7, 'começa na minuta');
assert.equal(n9.refeita_de.id, a8);
assert.ok((await db.doc(`labApoio/${a9}/saidas/fichas`).get()).exists, 'fichas copiadas');
assert.ok(!(await db.doc(`labApoio/${a9}/saidas/minuta`).get()).exists, 'minuta não copiada');
await recusa(ap('refazer_minuta', { id: a8 }), /em andamento/);
await ap('rodar', { id: a9 });
const r9 = (await ap('obter', { registroId: 'outra', id: a9 })).analise;
assert.ok(['concluida', 'concluida_aviso'].includes(r9.status), r9.status);
assert.ok(r9.saidas.minuta.texto.length > 20);
assert.ok((await db.collection('auditLogs').where('action', '==', 'ANALISE_PRELIMINAR_REPROCESSADA').get()).docs.some((x) => x.data().details.so_minuta));
// 4) Quem não pede não refaz.
await salvarCfg({ quem_pede: { modo: 'lista', pessoas: [uid], unidades: [] } });
await como('outro@teste.dev');
await recusa(ap('refazer_minuta', { id: a8 }), /Não encontrado|não está entre/);
await como('admin@teste.dev');
console.log('E2E análise preliminar etapa 6 (servidor): ok');

// 5) Telas: selo na tabela, resultado com fontes ao lado, levar ao editor, revisei.
const browser6 = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser6.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(e.message));
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=processes&abrir=outra');
    const ficha = page.getByRole('dialog').filter({ hasText: 'Análise preliminar do assistente' }).first();
    await ficha.getByRole('button', { name: 'Ver a análise' }).click();
    const res = page.getByRole('dialog', { name: 'Análise preliminar do assistente' });
    await res.getByRole('tab', { name: 'Minuta' }).waitFor({ timeout: 60_000 });
    const cita = res.getByRole('button', { name: /^Fonte \d+$/ }).first();
    await cita.hover();
    const n = (await cita.getAttribute('aria-label')).replace('Fonte ', '');
    await res.locator(`#apoio-fonte-${n}.border-indigo-500`).waitFor();
    await foto(page, 'resultado-pc');
    await res.getByRole('tab', { name: /Consultas semelhantes/ }).click();
    await res.getByText('Pontos pertinentes para esta consulta').first().waitFor();
    await res.getByRole('tab', { name: 'Conferência' }).click();
    await res.getByText(/afirmações com fonte/).waitFor();
    await res.getByRole('tab', { name: 'Minuta' }).click();
    await res.getByRole('button', { name: 'Levar ao editor' }).click();
    await page.getByText(/Minuta criada nos documentos da consulta/).first().waitFor({ timeout: 60_000 });
    const docs6 = (await db.collection('processes/outra/documentos').where('papel', '==', 'minuta').get()).docs.filter((x) => x.data().assistente);
    assert.ok(docs6.length >= 2, 'segunda minuta do assistente criada pela tela');
    // Celular: o resultado cabe sem rolagem lateral.
    const cel = await browser6.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    cel.on('pageerror', (e) => erros.push(e.message));
    await entrar(cel, 'admin@teste.dev', '/Organization?id=org1&tab=processes&abrir=outra');
    await cel.getByRole('button', { name: 'Ver a análise' }).click();
    await cel.getByRole('dialog', { name: 'Análise preliminar do assistente' }).getByRole('tab', { name: 'Minuta' }).waitFor({ timeout: 60_000 });
    const larg = await cel.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(larg <= 400, `sem rolagem lateral no celular (${larg}px)`);
    await cel.waitForTimeout(500);
    await cel.screenshot({ path: `${SHOTS}/apoio-resultado-celular.png` });
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar etapa 6 (telas): ok');
} catch (err) {
    for (const [i, pg] of browser6.contexts().flatMap((cx) => cx.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha6-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser6.close();
}

// ── Documentos enviados no próprio pedido (ficha): texto lido uma vez, guardado estruturado e compactado ──
await como('admin@teste.dev');
await salvarCfg({ quem_pede: { modo: 'todos', pessoas: [], unidades: [] } });
{
    const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
    // 1) Servidor: o envio grava o original e o texto em páginas e blocos (JSON com gzip) ao lado; a lista diz quantos caracteres.
    const { id: ap1 } = await rd('upload', { papel: 'anexo', titulo: 'Prova do consulente', mime: 'text/plain', nomeArquivo: 'prova.txt', base64: b64('A prova mostra que o contrato emergencial venceu em março e não houve nova licitação.') });
    const g1 = (await db.doc(`processes/outra/documentos/${ap1}`).get()).data();
    assert.match(g1.texto_path, /\.texto\.json\.gz$/, JSON.stringify(g1));
    assert.ok(g1.texto_caracteres > 40, `caracteres lidos: ${g1.texto_caracteres}`);
    const [gz] = await admin.storage().bucket().file(g1.texto_path).download();
    const lido = JSON.parse(createRequire(import.meta.url)('zlib').gunzipSync(gz).toString('utf8'));
    assert.ok(lido.paginas?.[0]?.blocos?.length >= 1, 'texto estruturado em páginas e blocos');
    assert.equal((await rd('listar')).documentos.find((d) => d.id === ap1).texto_caracteres, g1.texto_caracteres);
    // 2) Documento longo: a análise lê o começo e avisa; o texto inteiro segue guardado.
    const longo = `${'Fato relevante do caso, com detalhes da prova documental. '.repeat(900)}FIM-DO-DOCUMENTO`;
    const { id: ap2 } = await rd('upload', { papel: 'anexo', titulo: 'Documento longo', mime: 'text/plain', nomeArquivo: 'longo.txt', base64: b64(longo) });
    assert.ok((await db.doc(`processes/outra/documentos/${ap2}`).get()).data().texto_caracteres >= longo.length - 10);
    const { id: a12 } = await ap('pedir', { registroId: 'outra', pedido: { ...PEDIDO, anexos: [ap1, ap2] } });
    await ap('rodar', { id: a12 });
    const r12 = (await ap('obter', { registroId: 'outra', id: a12 })).analise;
    assert.deepEqual(r12.saidas.preparo.anexos.map((x) => x.id), [ap1, ap2], JSON.stringify(r12.saidas.preparo));
    assert.ok((r12.avisos || []).some((a) => /Documento longo.*primeiros 40\.000 caracteres/.test(a)), JSON.stringify(r12.avisos));
    console.log('E2E análise preliminar, documentos no pedido (servidor): ok');
}
// 3) Tela: na ficha, o pedido escolhe anexos já na consulta E envia arquivos novos, no mesmo lugar.
const browserDocs = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browserDocs.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(e.message));
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=processes&abrir=outra');
    const ficha = page.getByRole('dialog').filter({ hasText: 'Análise preliminar do assistente' }).first();
    await ficha.getByRole('button', { name: 'Pedir nova versão' }).click({ timeout: 60_000 });
    const dp = page.getByRole('dialog', { name: 'Pedir análise preliminar ao assistente' });
    await dp.getByText('Já anexados da consulta').waitFor({ timeout: 30_000 });
    await dp.getByRole('checkbox', { name: /Prova do consulente/ }).click();
    await dp.locator('#apoio-arquivos').setInputFiles({ name: 'oficio-do-consulente.txt', mimeType: 'text/plain', buffer: Buffer.from('Ofício do consulente: pede parecer sobre a prorrogação do contrato emergencial de transporte escolar.') });
    await dp.getByText('oficio-do-consulente.txt').waitFor();
    await dp.getByText(/Custo estimado: cerca de/).waitFor({ timeout: 30_000 });
    await foto(page, 'ficha-pedido-documentos-pc');
    await dp.getByRole('button', { name: 'Pedir análise' }).click();
    await page.getByText('Análise preliminar pedida.').first().waitFor({ timeout: 60_000 });
    const novo = (await db.collection('processes/outra/documentos').where('nome_arquivo', '==', 'oficio-do-consulente.txt').get()).docs[0];
    assert.ok(novo, 'arquivo enviado pela ficha virou anexo da consulta');
    assert.match(novo.data().texto_path, /\.texto\.json\.gz$/);
    const ult = (await db.collection('labApoio').where('registro_id', '==', 'outra').get()).docs.map((x) => x.data()).sort((a, b) => b.versao - a.versao)[0];
    assert.equal(ult.pedido.anexos.length, 2, JSON.stringify(ult.pedido.anexos));
    assert.ok(ult.pedido.anexos.includes(novo.id), 'o novo arquivo entrou no pedido');
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar, documentos no pedido (tela): ok');
} catch (err) {
    for (const [i, pg] of browserDocs.contexts().flatMap((cx) => cx.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-docs-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browserDocs.close();
}

// ── Etapa 7: ensaio, pertinente/não pertinente, linha de uso ──
await como('admin@teste.dev');
await salvarCfg({ quem_pede: { modo: 'todos', pessoas: [], unidades: [] } });
await como('membro@teste.dev');
await recusa(ap('ensaio_listar'), /Só quem configura/);
await como('admin@teste.dev');
const cand = (await ap('ensaio_candidatos')).itens.map((x) => x.id);
assert.ok(cand.includes('antiga'), `antiga é candidata: ${cand}`);
await recusa(ap('ensaio_iniciar', { registros: ['outra'] }), /parecer aprovado/);
await recusa(ap('ensaio_iniciar', { registros: [] }), /de 1 a 5/);
const seloAntes = (await db.doc('processes/antiga').get()).data().ia_analise || null;
const { ids: [en1] } = await ap('ensaio_iniciar', { registros: ['antiga'] });
await ap('rodar', { id: en1 });
const en = (await ap('ensaio_listar')).itens.find((x) => x.id === en1);
assert.ok(['concluida', 'concluida_aviso'].includes(en.status), JSON.stringify(en));
assert.equal(en.resultado.nota, 8, JSON.stringify(en.resultado));
assert.ok(en.resultado.parecer_id, 'achou o parecer real');
const fEn = (await db.doc(`labApoio/${en1}/saidas/fichas`).get()).data().fichas.map((f) => f.registro_id);
assert.ok(!fEn.includes('antiga'), 'o ensaio não vê a própria consulta');
assert.deepEqual((await db.doc('processes/antiga').get()).data().ia_analise || null, seloAntes, 'sem selo na consulta');
assert.ok(!(await ap('obter', { registroId: 'antiga' })).versoes.some((v) => v.id === en1), 'fora das versões da consulta');
assert.ok((await db.collection('auditLogs').where('action', '==', 'ANALISE_PRELIMINAR_ENSAIO').get()).size >= 1);
// Pertinente / não pertinente.
const sem9 = r9.saidas.fichas.fichas[0].registro_id;
await recusa(ap('marcar', { id: a9, registroId: 'nova-x', valor: 'sim' }), /não está entre as semelhantes/);
await recusa(ap('marcar', { id: en1, registroId: 'nova', valor: 'sim' }), /não encontrada/i);
await ap('marcar', { id: a9, registroId: sem9, valor: 'nao' });
assert.equal((await ap('obter', { registroId: 'outra', id: a9 })).analise.marcas[sem9].valor, 'nao');
await ap('marcar', { id: a9, registroId: sem9, valor: null });
assert.deepEqual((await ap('obter', { registroId: 'outra', id: a9 })).analise.marcas, {});
// Linha de uso do mês (órgão e plataforma).
const uso = await ia('uso');
assert.ok(uso.apoio.analises >= 1 && uso.apoio.ensaios === 1, JSON.stringify(uso.apoio));
const op = await plat('operacao');
assert.ok(op.orgaos.find((o) => o.id === 'org1').apoio, 'linha na Operação');
console.log('E2E análise preliminar etapa 7 (servidor): ok');

const browser7 = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser7.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(e.message));
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=analise');
    const sec = page.getByRole('region', { name: /Ensaio com consultas já respondidas/ });
    await sec.getByText(/Nota média/).waitFor({ timeout: 60_000 });
    await sec.getByRole('button', { name: 'Escolher consultas para o ensaio' }).click();
    await sec.getByText('00010/2025').waitFor({ timeout: 30_000 });
    await sec.scrollIntoViewIfNeeded();
    await foto(page, 'ensaio-pc');
    // Marcação na ficha.
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=processes&abrir=outra');
    await page.getByRole('button', { name: 'Ver a análise' }).click();
    const res = page.getByRole('dialog', { name: 'Análise preliminar do assistente' });
    await res.getByRole('tab', { name: /Consultas semelhantes/ }).click();
    await res.getByRole('button', { name: 'Pertinente', exact: true }).first().click();
    await res.getByText(/marcado por Admin/).first().waitFor({ timeout: 30_000 });
    assert.equal(await res.getByRole('button', { name: 'Pertinente', exact: true }).first().getAttribute('aria-pressed'), 'true');
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar etapa 7 (telas): ok');
} catch (err) {
    for (const [i, pg] of browser7.contexts().flatMap((cx) => cx.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha7-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser7.close();
}

// ── Etapa 8: Expedientes e Parcerias ──
await como('admin@teste.dev');
await salvarCfg({ modulos: { processes: { ligado: true }, expedientes: { ligado: true }, parcerias: { ligado: false } } });
await db.doc('expedientes/ex-antigo').set({ organization_id: 'org1', expediente_number: 'EXP-1/2025', object: 'Pedido de informações sobre contrato emergencial de transporte escolar', origin: 'Câmara Municipal', updated_at: agora });
await db.doc('expedientes/ex-outro').set({ organization_id: 'org1', expediente_number: 'EXP-2/2025', object: 'Convite para audiência pública sobre saneamento', origin: 'Prefeitura B', updated_at: agora });
await db.doc('expedientes/ex-novo').set({ organization_id: 'org1', expediente_number: 'EXP-9/2026', object: 'Câmara pede informações sobre contrato emergencial de transporte escolar', origin: 'Câmara Municipal', responsible_user_id: uid, updated_at: agora });
await db.doc('parcerias/pa1').set({ organization_id: 'org1', pgea: 'PGEA 1/2026', object: 'Fomento a oficinas culturais', partnership_type: 'Termo de fomento', updated_at: agora });
const PED_EX = { contexto: 'A Câmara Municipal pede informações sobre o contrato emergencial de transporte escolar e os prazos.', questoes: [] };
const ax8 = (action, extra) => ap(action, { modulo: 'expedientes', ...extra });
await recusa(ap('pedir', { modulo: 'parcerias', registroId: 'pa1', pedido: PED_EX }), /não está ligada em Parcerias/);
await recusa(ax8('pedir', { registroId: 'nova', pedido: PED_EX }), /Registro não encontrado/);
const { id: ex1, versao: vx } = await ax8('pedir', { registroId: 'ex-novo', pedido: PED_EX });
assert.equal(vx, 1, 'versões contam por registro');
await recusa(ap('rodar', { id: ex1 }), /Análise não encontrada/);
assert.ok(['concluida', 'concluida_aviso'].includes((await ax8('rodar', { id: ex1 })).status));
const rx = (await ax8('obter', { registroId: 'ex-novo' })).analise;
const semx = rx.saidas.semelhantes.itens.map((x) => x.registro_id);
assert.ok(semx.includes('ex-antigo'), `achou o expediente anterior: ${semx}`);
assert.ok(!semx.includes('ex-novo') && !semx.some((x) => ['antiga', 'nova', 'fora'].includes(x)), `só expedientes, sem o próprio: ${semx}`);
assert.equal(rx.saidas.semelhantes.itens.find((x) => x.registro_id === 'ex-antigo').numero, 'EXP-1/2025');
assert.ok(rx.saidas.minuta.texto.length > 20, 'tem minuta');
assert.equal((await db.doc('expedientes/ex-novo').get()).data().ia_analise.status, rx.status);
assert.ok((await db.collection('expedientes/ex-novo/history').get()).docs.some((x) => /Análise preliminar/.test(x.data().action)), 'histórico do expediente');
const sinoX = (await db.collection('notifications').where('entity_id', '==', 'ex-novo').get()).docs.map((x) => x.data());
assert.ok(sinoX.length && sinoX.every((n) => n.entity_type === 'expediente' && /do expediente EXP-9\/2026/.test(n.message)), JSON.stringify(sinoX));
// Levar ao editor nos Expedientes; a análise de um módulo não serve a outro.
const rdx = (action, extra) => chamar('registroDocumento')(action, { organizationId: 'org1', modulo: 'expedientes', registroId: 'ex-novo', ...extra });
await rdx('salvarConfig', { config: { enabled: true, fases_elaboracao: ['Pendente'], fases_aprovacao: [], assinatura: 'nao' } });
await recusa(rd('criarMinuta', { titulo: 'X', assistente: ex1 }), /não está pronta/);
const { id: dmx } = await rdx('criarMinuta', { titulo: 'Minuta preliminar do assistente (versão 1)', tipo: 'Ofício', assistente: ex1 });
assert.equal((await db.doc(`expedientes/ex-novo/documentos/${dmx}`).get()).data().assistente.analise_id, ex1);
// Ensaio e diagnóstico seguem; o diagnóstico vê o módulo ligado.
assert.ok((await ap('config_obter')).diagnostico.find((i) => i.id === 'modulo').ok);
console.log('E2E análise preliminar etapa 8 (servidor): ok');

await salvarCfg({ modulos: { processes: { ligado: true }, expedientes: { ligado: true }, parcerias: { ligado: true } } });
const browser8 = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser8.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page.on('pageerror', (e) => erros.push(e.message));
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=expedientes&abrir=ex-novo');
    const sec = page.getByRole('region', { name: 'Análise preliminar do assistente' });
    await sec.getByRole('button', { name: 'Ver a análise' }).click();
    const res = page.getByRole('dialog', { name: 'Análise preliminar do assistente' });
    await res.getByText(/Minuta preliminar de resposta/).first().waitFor({ timeout: 60_000 });
    await res.getByRole('tab', { name: /Expedientes semelhantes/ }).click();
    await res.getByText('EXP-1/2025').first().waitFor({ timeout: 30_000 });
    await foto(page, 'expediente-resultado-pc');
    await page.keyboard.press('Escape');
    // Parceria: pedido pela ficha.
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=parcerias&abrir=pa1');
    const secP = page.getByRole('region', { name: 'Análise preliminar do assistente' });
    await secP.getByRole('button', { name: 'Pedir análise preliminar' }).click();
    const dlg = page.getByRole('dialog', { name: 'Pedir análise preliminar ao assistente' });
    await dlg.getByText(/Parceria PGEA 1\/2026/).waitFor({ timeout: 30_000 });
    assert.equal(await dlg.locator('#apoio-contexto').inputValue(), 'Fomento a oficinas culturais', 'contexto começa com o objeto da parceria');
    await foto(page, 'parceria-pedido-pc');
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar etapa 8 (telas): ok');
} catch (err) {
    for (const [i, pg] of browser8.contexts().flatMap((cx) => cx.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha8-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser8.close();
}

// ── Etapa 9: acabamento (RIPD, Guia e Ajuda ocultos, passeio por papel) ──
await como('admin@teste.dev');
const ripd9 = (await plat('ripd')).markdown;
assert.match(ripd9, /Análise preliminar do assistente \(função reservada\)/);
assert.match(ripd9, /\| Órgão Concedido \| Consultas, Expedientes, Parcerias \| \d+ \|/);
assert.ok(!/\| Órgão Sem Concessão \|[^\n]*Consultas/.test(ripd9.split('função reservada)')[1] || ''), 'só o concedido na tabela da função');
const sem9u = await admin.auth().createUser({ email: 'semconcessao@teste.dev', password: 'segredo123' });
await db.doc(`users/${sem9u.uid}`).set({ email: 'semconcessao@teste.dev', full_name: 'Sem Concessão', ...termos });
await db.doc(`userOrganizations/${sem9u.uid}_org2`).set({ id: `${sem9u.uid}_org2`, user_id: sem9u.uid, organization_id: 'org2', active: true, role: 'member', user_name: 'Sem Concessão', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
// "Quem pede" volta a ser só o membro: "outro" vê a ficha sem o botão de pedir.
await salvarCfg({ quem_pede: { modo: 'lista', pessoas: [membro.uid], unidades: [] } });
// O org2 ganhou a concessão pela tela na etapa 1: volta a ser órgão sem concessão para o passeio.
await como('admin@teste.dev');
await plat('reservada', { funcao: 'analise_preliminar', orgId: 'org2', conceder: false });
assert.equal((await cfg('org2', 'estado')).apoio, undefined);
// O tema escuro só existe com a opção "Alternância de tema" ligada (padrão desligada): liga para o passeio no escuro.
await db.doc('platformConfig/featureFlags').set({ flags: { theme_switcher: true } }, { merge: true });
console.log('E2E análise preliminar etapa 9 (servidor): ok');

const browser9 = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const ctx = async (scheme = 'light', vp = { width: 1440, height: 900 }) => {
        const pg = await browser9.newPage({ viewport: vp, colorScheme: scheme, deviceScaleFactor: 2 });
        pg.on('pageerror', (e) => erros.push(e.message));
        // O padrão do site é claro (não segue o sistema): escolhe o escuro como a pessoa faria no seletor de tema.
        if (scheme === 'dark') await pg.addInitScript(() => localStorage.setItem('theme', 'dark'));
        return pg;
    };
    const guia = async (pg) => {
        await pg.getByRole('button', { name: 'Guia do Laboratório' }).first().click();
        return pg.getByRole('dialog', { name: 'Guia do Laboratório' });
    };
    // Quem configura, órgão concedido: o Guia tem a parte da análise preliminar, com o atalho para a configuração.
    let pg = await ctx();
    await entrar(pg, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio');
    let g = await guia(pg);
    await g.getByText('Análise preliminar do assistente').click();
    await g.getByRole('button', { name: 'Abrir a configuração da análise preliminar' }).waitFor({ timeout: 30_000 });
    await foto(pg, 'passeio-guia-configura');
    await g.getByRole('button', { name: 'Abrir a configuração da análise preliminar' }).click();
    await pg.getByText('Onde fica ligada').waitFor({ timeout: 30_000 });
    // Mesma pessoa, órgão sem concessão: o Guia não tem a parte.
    await entrar(pg, 'admin@teste.dev', '/Organization?id=org2&tab=admin&secao=laboratorio');
    g = await guia(pg);
    await g.getByText('Quando algo não funciona').waitFor({ timeout: 30_000 });
    assert.equal(await g.getByText('Análise preliminar do assistente').count(), 0, 'sem a parte no órgão sem concessão');
    // Central de Ajuda: aparece para quem está num órgão concedido.
    await entrar(pg, 'admin@teste.dev', '/Help');
    await pg.getByText('Análise preliminar do assistente').first().waitFor({ timeout: 30_000 });
    await pg.getByText('Análise preliminar do assistente').first().scrollIntoViewIfNeeded();
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: `${SHOTS}/apoio-passeio-ajuda.png` });
    await pg.close();
    // Pessoa só do órgão sem concessão: nada na Ajuda.
    pg = await ctx();
    await entrar(pg, 'semconcessao@teste.dev', '/Help');
    await pg.getByText('Central de Ajuda').waitFor({ timeout: 30_000 });
    await pg.waitForTimeout(3000);
    assert.equal(await pg.getByText('Análise preliminar do assistente').count(), 0, 'Ajuda sem a função para quem não tem concessão');
    await pg.close();
    // Quem não está em "quem pede": vê o bloco (a consulta tem análise), sem o botão de pedir.
    pg = await ctx();
    await entrar(pg, 'outro@teste.dev', '/Organization?id=org1&tab=processes&abrir=nova');
    const bloco = pg.getByRole('region', { name: 'Análise preliminar do assistente' });
    await bloco.getByRole('button', { name: 'Ver a análise' }).waitFor({ timeout: 60_000 });
    assert.equal(await bloco.getByRole('button', { name: /Pedir/ }).count(), 0, 'sem botão de pedir');
    await foto(pg, 'passeio-nao-pede');
    await pg.close();
    // Quem pede, no escuro e no celular: ficha do expediente.
    pg = await ctx('dark');
    await entrar(pg, 'membro@teste.dev', '/Organization?id=org1&tab=expedientes&abrir=ex-novo');
    await pg.getByRole('region', { name: 'Análise preliminar do assistente' }).getByRole('button', { name: 'Pedir nova versão' }).waitFor({ timeout: 60_000 });
    await foto(pg, 'passeio-pede-escuro');
    await pg.close();
    pg = await ctx('light', { width: 390, height: 844 });
    await entrar(pg, 'membro@teste.dev', '/Organization?id=org1&tab=expedientes&abrir=ex-novo');
    const blocoC = pg.getByRole('region', { name: 'Análise preliminar do assistente' });
    await blocoC.getByRole('button', { name: 'Ver a análise' }).click();
    const resC = pg.getByRole('dialog', { name: 'Análise preliminar do assistente' });
    await resC.getByText(/Minuta preliminar de resposta/).first().waitFor({ timeout: 60_000 });
    const larg = await pg.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(larg <= 400, `sem rolagem lateral no celular (${larg}px)`);
    await pg.screenshot({ path: `${SHOTS}/apoio-passeio-celular.png` });
    await pg.close();
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar etapa 9 (passeio): ok');
} catch (err) {
    for (const [i, p] of browser9.contexts().flatMap((cx) => cx.pages()).entries()) await p.screenshot({ path: `${SHOTS}/falha9-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser9.close();
}

// ── Rodada 2: agentes e skills do motor (catálogo, reordenador, marcações, lições, peça e checagem) ──
await como('admin@teste.dev');
const c10 = await ap('config_obter');
assert.equal(c10.agentes.length, 9);
assert.deepEqual(c10.pecas.map((p) => p.modulo), ['processes', 'expedientes', 'parcerias']);
assert.equal(c10.config.motor.reordenar, true);
assert.deepEqual(c10.config.motor.licoes, []);
await recusa(salvarCfg({ motor: { agentes: { redator: { instrucoes: 'x'.repeat(1501) } } } }), /1500/);
// Lições: saem dos ensaios (ao menos 2); o aprendiz propõe, nada é gravado.
await recusa(ap('config_propor_licoes'), /ao menos 2 ensaios/);
const { ids: [en2] } = await ap('ensaio_iniciar', { registros: ['antiga'] });
await ap('rodar', { id: en2 });
const pl = await ap('config_propor_licoes', { licoes: ['Seja claro.'] });
assert.deepEqual(pl.operacoes.map((x) => [x.op, x.indice]), [['incluir', null], ['tirar', 1]]);
assert.equal(pl.ensaios, 2);
assert.deepEqual((await ap('config_obter')).config.motor.licoes, [], 'propor não grava');
assert.ok((await db.collection('auditLogs').where('action', '==', 'ANALISE_PRELIMINAR_LICOES').get()).size >= 1);
await como('membro@teste.dev');
await recusa(ap('config_propor_licoes'), /Só quem tem a atribuição/);
// Memória das marcações: "não pertinente" numa versão anterior tira a consulta da próxima análise do mesmo registro.
await ap('marcar', { id: a1, registroId: 'fora', valor: 'nao' });
await como('admin@teste.dev');
const s10 = await salvarCfg({ teto_analise_brl: 3, teto_mes_brl: 100, max_semelhantes: 10, motor: {
    agentes: { redator: { instrucoes: 'Trate o consulente por Vossa Senhoria.', temperatura: 0.2 } },
    pecas: { processes: { estrutura: '', checagem: [{ tipo: 'deve_ter', texto: 'opina-se', motivo: 'fecho do órgão' }] } },
    licoes: [pl.operacoes[0].texto, ''], reordenar: true,
} });
assert.deepEqual(s10.config.motor.licoes, ['Responda cada questão na conclusão, na ordem em que foi feita.']);
assert.equal(s10.config.motor.agentes.redator.temperatura, 0.2);
// Candidatas novas: duas parecidas e uma cuja capa o reordenador (simulado) diz não ter relação.
for (const [id, objeto] of [['r10a', 'Prorrogação de contrato emergencial de transporte escolar urbano'], ['r10b', 'Contrato emergencial de transporte escolar: prazo e prorrogação'], ['r10x', 'Prorrogação de contrato emergencial de transporte escolar SEM-RELACAO']]) {
    await db.doc(`processes/${id}`).set({ organization_id: 'org1', process_number: `10${id.slice(-1)}/2025`, matter_object: objeto, consultant: 'Prefeitura R', updated_at: agora });
}
await como('membro@teste.dev');
const { id: a10 } = await ap('pedir', { registroId: 'nova', pedido: PEDIDO });
await ap('rodar', { id: a10 });
const r10 = (await ap('obter', { registroId: 'nova', id: a10 })).analise;
assert.equal(r10.status, 'concluida_aviso', JSON.stringify(r10.avisos));
const s = r10.saidas.semelhantes;
const ids10 = s.itens.map((x) => x.registro_id);
assert.equal(s.reordenada, true, JSON.stringify(s));
assert.ok(s.descartadas >= 1 && !ids10.includes('r10x'), `o reordenador tirou a sem relação: ${ids10}`);
assert.ok(ids10.includes('r10a') && ids10.includes('antiga'), `as parecidas ficaram: ${ids10}`);
assert.equal(s.tiradas, 1);
assert.ok(!ids10.includes('fora'), 'a marcada "não pertinente" ficou de fora');
assert.ok(r10.avisos.some((x) => /não pertinente/.test(x)), String(r10.avisos));
assert.equal(s.itens[0].relacao, 'alta');
assert.equal(r10.saidas.minuta.peca, 'Parecer preliminar de consulta');
assert.match(r10.saidas.minuta.texto, /simulado: lições do órgão/);
assert.match(r10.saidas.minuta.texto, /simulado: instruções do órgão/);
assert.match(r10.saidas.minuta.texto, /Como já assentado, "/, 'o redator leu as fontes (agora no fim das instruções)');
assert.equal(r10.saidas.conferencia.checagem.falhas.length, 1, JSON.stringify(r10.saidas.conferencia.checagem));
assert.match(r10.saidas.conferencia.checagem.falhas[0], /falta opina-se/);
assert.ok(r10.avisos.some((x) => /checagem da peça/.test(x)));
console.log('E2E análise preliminar rodada 2 (servidor): ok');

const browser10 = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const pg = await browser10.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    pg.on('pageerror', (e) => erros.push(e.message));
    await entrar(pg, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=analise');
    await pg.getByText('Agentes do motor').waitFor({ timeout: 60_000 });
    const redator = pg.locator('details').filter({ hasText: 'Redator da minuta' }).first();
    await redator.locator('summary').click();
    assert.equal(await redator.getByLabel('Instruções do órgão para este agente').inputValue(), 'Trate o consulente por Vossa Senhoria.');
    await redator.getByText('ajustado pelo órgão').waitFor();
    assert.equal(await pg.getByLabel('Lição 1', { exact: true }).inputValue(), 'Responda cada questão na conclusão, na ordem em que foi feita.');
    await pg.getByText('A peça de cada módulo').scrollIntoViewIfNeeded();
    await foto(pg, 'motor-agentes');
    // Propor lições: a inclusão repetida some (a lição já existe); aceitar a retirada da lição 1 e ver a lista mudar.
    await pg.getByRole('button', { name: 'Propor lições a partir dos ensaios' }).click();
    const prop = pg.getByRole('region', { name: 'Lições propostas' });
    await prop.getByText('Tirar a lição 1').waitFor({ timeout: 60_000 });
    await prop.getByRole('switch').first().click();
    assert.equal(await pg.getByLabel('Lição 1', { exact: true }).count(), 0, 'a lição 1 saiu da lista em revisão');
    await prop.getByRole('switch').first().click();
    await prop.scrollIntoViewIfNeeded();
    await foto(pg, 'motor-licoes');
    await prop.getByRole('button', { name: 'Concluir a revisão' }).click();
    assert.equal(await pg.getByLabel('Lição 1', { exact: true }).inputValue(), 'Responda cada questão na conclusão, na ordem em que foi feita.');
    await pg.close();
    // O resultado mostra o que o reordenador e a checagem fizeram.
    const p2 = await browser10.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    p2.on('pageerror', (e) => erros.push(e.message));
    await entrar(p2, 'membro@teste.dev', '/Organization?id=org1&tab=processes&abrir=nova');
    await p2.getByRole('region', { name: 'Análise preliminar do assistente' }).getByRole('button', { name: 'Ver a análise' }).click();
    const res = p2.getByRole('dialog', { name: 'Análise preliminar do assistente' });
    await res.getByRole('tab', { name: /semelhantes/i }).click();
    await res.getByText(/o reordenador leu as capas e tirou 1 sem relação/).waitFor({ timeout: 60_000 });
    await res.getByText(/1 marcada\(s\) "não pertinente" ficaram de fora/).waitFor();
    await res.getByRole('tab', { name: 'Conferência' }).click();
    await res.getByText('Checagem da peça (sem IA)').waitFor();
    await res.getByText(/falta opina-se \(fecho do órgão\)/).waitFor();
    await p2.screenshot({ path: `${SHOTS}/apoio-motor-conferencia.png` });
    await p2.close();
    assert.deepEqual(erros, [], 'sem erros de página');
    console.log('E2E análise preliminar rodada 2 (telas): ok');
} catch (err) {
    for (const [i, p] of browser10.contexts().flatMap((cx) => cx.pages()).entries()) await p.screenshot({ path: `${SHOTS}/falha10-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser10.close();
}
