// E2E do Laboratório, seções 6.71 e 6.72 (docs/LABORATORIO.md): o assistente enxerga e comanda a IA do órgão e monta
// relatórios e planilhas dos módulos (dados lidos com a identidade de quem pede; o arquivo é refeito ao baixar).
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-central.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (labTeste/ia_simulada).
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
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const b64 = (t) => Buffer.from(t).toString('base64');
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', user_email: 'admin@teste.dev', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
const membro = async (email, nome) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', role: 'member', active: true, user_name: nome, user_email: email, permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
    return u.uid;
};
const usa = await membro('usa@teste.dev', 'Usa Lotada');
await membro('outra@teste.dev', 'Outra Pessoa');
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia' }, modelos: { orquestrador: [M], redator: [M] } } });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true, agente_tela: true } });
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    const t = await turno(r.conversa, r.turno);
    const ev = await eventos(r.conversa, r.turno);
    const mod = (t.fontes || []).filter((f) => f.link);
    return { ...r, t, ev, p: (t.propostas || [])[0], texto: mod.map((f) => `${f.titulo}\n${f.trecho}`).join('\n\n'), avisos: ev.filter((x) => x.tipo === 'aviso').map((x) => x.texto).join(' | ') };
};

// Acervo com IA escolhida (sem análise automática): um documento pendente, um com erro e uma análise pausada do Admin.
const TAX = { tipos: ['Ofício', 'Parecer'], areas: ['Educação'], assuntos: ['Transporte escolar'], naturezas: ['Extrajudicial'] };
await ac('ia_salvar', { ia: { leitura: M, analise: M, pontos: true, automatico: false }, taxonomia: TAX });
const pendente = (await ac('enviar', { base64: b64('Parecer sobre o transporte escolar.'), mime: 'text/plain', nome_arquivo: 'parecer.txt' })).criados[0].id;
const comErro = (await ac('enviar', { base64: b64('Ofício sobre a merenda escolar.'), mime: 'text/plain', nome_arquivo: 'oficio.txt' })).criados[0].id;
await db.doc(`labDocs/${comErro}`).set({ ia: { situacao: 'erro', erro: 'O provedor recusou: limite de chamadas (429).' } }, { merge: true });
const antes = Date.now() - 50 * 60_000;
await db.doc('labTarefas/t-pausada').set({
    organization_id: 'org1', uid, por: 'Admin', tipo: 'analise', nome: 'Análise dos pendentes', total: 2203, feitos: 1500, erros: 20, cancelados: 0,
    pausa: 'A conta no provedor está sem crédito.', criado_em: admin.firestore.Timestamp.fromMillis(antes - 3_600_000), atualizado_em: admin.firestore.Timestamp.fromMillis(antes),
});

// 1) A pergunta da captura de tela: a resposta parte da leitura ao vivo (nunca "não há informações").
let r = await perguntar('Como está a evolução da análise dos documentos do acervo?');
assert.match(r.texto, /IA do órgão: o que está em andamento/);
assert.match(r.texto, /«Análise dos pendentes».*PAUSADA/s);
assert.match(r.texto, /1500 de 2203/);
assert.match(r.texto, /motivo da pausa: A conta no provedor está sem crédito\./);
assert.match(r.texto, /FILA DO ACERVO.*1 com erro/s);
assert.equal(r.t.status, 'concluido', r.avisos);

// 2) O motivo dos erros e a situação do Laboratório, pelas ferramentas da central (valem em qualquer perfil).
r = await perguntar('consultar ia_erros {}');
assert.match(r.texto, /limite de chamadas \(429\)/);
r = await perguntar('consultar laboratorio_situacao {}');
assert.match(r.texto, /Acervo: ligado/);
r = await perguntar('consultar ia_uso {}');
assert.match(r.texto, /IA do órgão: uso de \d{4}-\d{2}/);

// 3) Quem só usa vê as próprias tarefas (não as do órgão) e não vê o uso do órgão.
await como('usa@teste.dev');
r = await perguntar('A análise do acervo travou?');
assert.match(r.texto, /Suas tarefas da IA/);
assert.doesNotMatch(r.texto, /Análise dos pendentes/);
r = await perguntar('consultar ia_uso {}');
assert.doesNotMatch(r.texto, /IA do órgão: uso de/);
assert.match(r.avisos, /Configurar o (Laboratório|assistente|acervo)|atribuição/);

// 4) Retomar: desligada não propõe; ligada e atribuída, prévia com quantidade e custo; nada muda antes de aprovar.
await como('admin@teste.dev');
r = await perguntar('propor ia_retomar {"escopo":"erros"}');
assert.equal(r.p, undefined);
const ob = await cv('acoes_obter');
assert.ok(ob.catalogo.some((a) => a.id === 'ia_retomar' && a.modulo_nome === 'Laboratório (IA do órgão)'));
await cv('acoes_salvar', { itens: { ia_retomar: { ligada: true, pessoas: [uid] }, ia_cancelar: { ligada: true, pessoas: [uid] } } });
r = await perguntar('propor ia_retomar {"escopo":"erros"}');
assert.equal(r.p.situacao, 'pendente', r.avisos);
assert.equal(r.p.itens[0].rotulo, 'Documentos do acervo com erro');
assert.deepEqual(r.p.itens[0].mudancas.map((m) => m.campo), ['Fila da IA', 'Custo estimado']);
assert.match(r.p.itens[0].mudancas[0].antes, /^1 documento/);
assert.equal((await db.doc(`labDocs/${comErro}`).get()).data().ia.situacao, 'erro', 'nada muda antes de aprovar');
let ex = await cv('acao_executar', { conversa: r.conversa, turno: r.turno, proposta: r.p.id });
assert.equal(ex.resultado[0].situacao, 'executada');
assert.equal((await db.doc(`labDocs/${comErro}`).get()).data().ia.situacao, 'na_fila');
assert.equal((await db.doc(`labDocs/${pendente}`).get()).data().ia?.situacao === 'na_fila', false, 'só os com erro');
// Quem não cura o acervo: a prévia já recusa (a function da tela confere).
await cv('acoes_salvar', { itens: { ia_retomar: { ligada: true, pessoas: [uid, usa] }, ia_cancelar: { ligada: true, pessoas: [uid] } } });
await como('usa@teste.dev');
r = await perguntar('propor ia_retomar {"escopo":"pendentes"}');
assert.ok(!r.p || r.p.itens.every((i) => i.situacao === 'invalido'), 'sem curadoria, não retoma');

// 5) Cancelar a análise que a própria pessoa pediu.
await como('admin@teste.dev');
r = await perguntar('propor ia_cancelar {"tarefa":"Análise dos documentos com erro"}');
assert.equal(r.p.situacao, 'pendente', r.avisos);
ex = await cv('acao_executar', { conversa: r.conversa, turno: r.turno, proposta: r.p.id });
assert.equal(ex.resultado[0].situacao, 'executada');
assert.equal((await db.doc(`labDocs/${comErro}`).get()).data().ia.situacao, 'cancelado');

// 5b) Relatórios e planilhas (6.72): todos os registros que a pessoa vê, restrito de fora, arquivo refeito ao baixar.
const XLSX = req('xlsx');
const ts = admin.firestore.FieldValue.serverTimestamp();
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '00123/2026', matter_object: 'Contratação de merenda escolar', consultant: 'Prefeitura X', entry_date: '2026-03-02', archived_date: '2026-03-12', responsible_user_name: 'Admin', created_at: ts, updated_at: ts });
await db.doc('processes/c2').set({ organization_id: 'org1', process_number: '00999/2026', matter_object: 'Denúncia sigilosa', consultant: 'Anônimo', access_restriction: 'Sim', entry_date: '2026-03-05', responsible_user_name: 'Admin', created_at: ts, updated_at: ts });
await db.doc('processes/c3').set({ organization_id: 'org1', process_number: '00456/2026', matter_object: 'Transporte escolar', consultant: 'Câmara Y', entry_date: '2026-04-01', responsible_user_name: 'Usa Lotada', created_at: ts, updated_at: ts });
r = await perguntar('Faça uma planilha das consultas do órgão');
assert.equal(r.t.relatorios.length, 1, r.avisos);
assert.deepEqual([r.t.relatorios[0].id, r.t.relatorios[0].linhas, r.t.relatorios[0].spec.sobre], ['r1', 2, 'consultas']);
assert.match(r.texto, /Relatório: Consultas[\s\S]*Total: 2 linha/);
assert.match(r.texto, /1 registro\(s\) com sigilo/);
assert.doesNotMatch(r.texto, /Denúncia sigilosa/);
const baixar = (formato, x = r) => cv('relatorio', { conversa: x.conversa, turno: x.turno, relatorio: 'r1', formato });
let arq = await baixar('xlsx');
assert.match(arq.nome, /^Relatório Consultas\.xlsx$/);
const wb = XLSX.read(Buffer.from(arq.base64, 'base64'));
assert.deepEqual(wb.SheetNames, ['Resumo', 'Dados']);
const dados = XLSX.utils.sheet_to_json(wb.Sheets.Dados);
assert.deepEqual(dados.map((l) => l['Número PGEA']).sort(), ['00123/2026', '00456/2026']);
assert.ok(!JSON.stringify(dados).includes('Registro no SIGO'));
arq = await baixar('csv');
assert.match(Buffer.from(arq.base64, 'base64').toString('utf8'), /Número PGEA;Situação/);
assert.ok((await baixar('docx')).base64.length > 2000);
assert.equal(Buffer.from((await baixar('pdf')).base64, 'base64').subarray(0, 4).toString(), '%PDF');
await recusa(baixar('exe'), /Formato/);
await recusa(cv('relatorio', { conversa: r.conversa, turno: r.turno, relatorio: 'r9', formato: 'csv' }), /não encontrado/);
// Filtro pelo modelo (ferramenta nomeada no pedido) e desempenho de todos para quem gere o órgão.
r = await perguntar('use relatorio {"sobre":"ia"}');
assert.equal(r.t.relatorios[0].spec.sobre, 'ia', r.avisos);
assert.match(r.texto, /Por finalidade/);
r = await perguntar('Relatório de desempenho por responsável');
assert.equal(r.t.relatorios[0].spec.sobre, 'desempenho');
assert.match(r.texto, /Admin/);
assert.match(r.texto, /Usa Lotada/);
r = await perguntar('use relatorio {"sobre":"membros"}');
assert.match(r.texto, /Usa Lotada/);
assert.doesNotMatch(r.texto, /@teste\.dev/);
// Quem só usa: vê a própria linha no desempenho; o uso da IA é de quem configura; não baixa relatório de conversa alheia.
const doAdmin = r;
await como('usa@teste.dev');
await recusa(baixar('csv', doAdmin), /./);
r = await perguntar('Relatório de desempenho por responsável');
assert.match(r.texto, /Você vê só a sua linha/);
assert.doesNotMatch(r.texto, /Responsável: Admin/);
r = await perguntar('use relatorio {"sobre":"ia"}');
assert.equal((r.t.relatorios || []).length, 0);
assert.match(r.avisos, /Configurar o (Laboratório|assistente|acervo)|atribuição/);
await como('admin@teste.dev');
// Cor da barra do painel (6.72): opcional, separada da cor do personagem.
const ag = (await cfg('estado')).agente;
await recusa(cfg('agente_salvar', { agente: { ...ag, imagens: {}, cor_barra: '#fde047' } }), /barra clara demais/);
assert.equal((await cfg('agente_salvar', { agente: { ...ag, imagens: {}, cor_barra: '#0f766e' } })).agente.cor_barra, '#0f766e');

// 6) Telas: atalho do andamento, passo atual na resposta, opções recolhidas no painel flutuante, ações na configuração.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-central-${nome}.png`, fullPage: false }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio');
    const atalho = page.getByRole('button', { name: 'Como estão as análises da IA do órgão?' });
    await atalho.waitFor();
    assert.equal(await page.getByText('Trilha', { exact: true }).count(), 0, 'sem conversa aberta, sem coluna da trilha');
    await foto(page, 'inicio');
    await atalho.click();
    await page.getByText('IA do órgão: o que está em andamento').first().waitFor({ timeout: 60_000 });
    await foto(page, 'andamento');

    // Relatório: o cartão na resposta e o arquivo baixado.
    await page.getByRole('button', { name: 'Nova conversa' }).click();
    await page.locator('#assistente-pergunta').fill('Faça uma planilha das consultas do órgão');
    await page.getByRole('button', { name: 'Enviar' }).click();
    const cartao = page.locator('[data-relatorio="r1"]');
    await cartao.waitFor({ timeout: 60_000 });
    await cartao.getByText('2 linha(s)').waitFor();
    const [dl] = await Promise.all([page.waitForEvent('download'), cartao.getByRole('button', { name: /em Excel$/ }).click()]);
    assert.ok(dl, "o arquivo foi baixado");
    await foto(page, 'relatorio');

    await page.goto(`${SITE}/Organization?id=org1&tab=processes`);
    await page.locator('[data-agente]').waitFor();
    await page.keyboard.press('Alt+l');
    const painel = page.locator('[data-agente-painel]');
    await painel.locator('#assistente-opcoes').waitFor();
    assert.equal(await painel.locator('div.cursor-move').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(15, 118, 110)', 'barra com a cor do órgão');
    assert.equal(await painel.locator('#assistente-esforco').isVisible(), false, 'opções recolhidas');
    await painel.locator('#assistente-pergunta').fill('A análise do acervo travou?');
    await foto(page, 'painel');
    await painel.locator('#assistente-opcoes').click();
    await painel.locator('#assistente-esforco').waitFor();
    await painel.locator('#assistente-opcoes').click();
    await painel.getByRole('button', { name: 'Enviar' }).click();
    await painel.getByText('IA do órgão: o que está em andamento').first().waitFor({ timeout: 60_000 });
    await foto(page, 'painel-resposta');

    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=acoes`);
    await page.locator('[data-acao="ia_retomar"]').waitFor();
    await page.locator('[data-acao="ia_retomar"]').scrollIntoViewIfNeeded();
    await foto(page, 'config-acoes');
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=agente`);
    await page.locator('#agente-cor-barra').waitFor();
    assert.equal(await page.locator('#agente-cor-barra').inputValue(), '#0f766e');
    await page.locator('[data-previa-barra]').scrollIntoViewIfNeeded();
    await foto(page, 'config-cor-barra');
    console.log('E2E Laboratório (6.71, central): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
