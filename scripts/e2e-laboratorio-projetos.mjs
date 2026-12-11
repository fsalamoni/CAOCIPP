// E2E da etapa 12 do Laboratório (docs/LABORATORIO.md, seção 6.15): projetos e memória.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-projetos.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (`labTeste/ia_simulada`), cujo redator
// diz quando recebeu a memória do órgão, as preferências da pessoa e as instruções do projeto.
// Confere: memória do órgão só por quem configura; "lembre que…" guarda sem IA; memória pessoal desligável; projeto com
// documento fixo, coleção, registro do PE e membro; o projeto não abre acesso (documento restrito recusado); só a dona
// altera e exclui; membro sai; quem não participa não usa; busca no texto das conversas (com conversa antiga); telas.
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
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const b64 = (s) => Buffer.from(s).toString('base64');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, esforco: 'rapido', ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    const t = (await db.doc(`labConversas/${r.conversa}/turnos/${r.turno}`).get()).data();
    const ev = await eventos(r.conversa, r.turno);
    return { ...r, t, ev, trilha: ev.map((x) => `${x.tipo}: ${x.texto}`).join('\n') };
};
const auditoria = async (acao) => (await db.collection('auditLogs').where('action', '==', acao).get()).docs.map((d) => d.data());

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
const outra = await membro('outra@teste.dev', 'Outra Pessoa');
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

const agora = admin.firestore.FieldValue.serverTimestamp();
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria Regional', ativa: true, lotacoes: [{ uid: usa }], membros_uids: [usa] });
await db.doc('secProcessos/p1').set({ organization_id: 'org1', numero: '000001/2026', assunto: 'Nomeação de parentes na prefeitura', status: 'em_tramitacao', sigilo: 'normal', tipo_id: 't1', unidade_atual: 'u1', unidades_historico: ['u1'], autuado_em: '2026-03-02T10:00:00Z', updated_at: agora, version: 1 });

// Acervo (pelo admin, que cura): uma coleção, um parecer público nela e uma nota restrita ao admin.
const col = (await ac('colecao_salvar', { nome: 'Nepotismo', descricao: 'Peças sobre nepotismo' })).id;
const enviar = async (nome, texto, extra = {}) => (await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: nome, ...extra })).criados[0].id;
const idParecer = await enviar('parecer-nepotismo.txt', `Parecer sobre nepotismo na prefeitura. ${'A nomeação de parentes viola a Súmula Vinculante 13. '.repeat(40)}`, { colecoes: [col] });
const idRestrito = await enviar('nota-reservada.txt', `Nota reservada sobre a apuração de nepotismo. ${'Detalhes reservados. '.repeat(60)}`, { acesso: { modo: 'restrito' } });

// 1) Memória do órgão: só quem configura; auditada; vai a toda resposta.
await como('usa@teste.dev');
await recusa(cv('memoria_orgao_obter'), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
assert.deepEqual(await cv('memoria_orgao_obter').then((r) => [r.orgao, r.pessoal]), [[], true]);
await cv('memoria_orgao_salvar', { itens: [{ texto: 'Nossas peças citam o STJ antes do STF.' }, { texto: 'nossas peças citam o STJ antes do STF.' }], pessoal: true });
assert.equal((await cv('memoria_orgao_obter')).orgao.length, 1, 'sem repetir');
assert.equal((await auditoria('LABORATORIO_MEMORIA_SALVA')).length, 1);

// 2) Memória pessoal: "lembre que…" guarda sem IA e aparece na lista; a resposta seguinte usa as duas memórias.
await como('usa@teste.dev');
let r = await perguntar('Lembre que trabalho na Promotoria Regional de Canoas');
assert.match(r.t.resposta, /Anotado na sua memória: "Trabalho na Promotoria Regional de Canoas\."/);
assert.ok(!r.ev.some((x) => x.tipo === 'chamada'), 'sem chamar a IA');
const convLembrete = r.conversa;
let mem = await cv('memoria_obter');
assert.deepEqual(mem.pessoal.map((x) => [x.texto, x.origem]), [['Trabalho na Promotoria Regional de Canoas.', 'assistente']]);
assert.deepEqual(mem.orgao, ['Nossas peças citam o STJ antes do STF.']);
r = await perguntar('Lembre que trabalho na Promotoria Regional de Canoas');
assert.match(r.t.resposta, /já está na sua memória/);
await cv('memoria_salvar', { itens: [...mem.pessoal, { texto: 'Prefiro respostas em tópicos.' }] });
r = await perguntar('O que é nepotismo?');
assert.match(r.t.resposta, /Memória do órgão aplicada\. Suas preferências aplicadas\./);
assert.match(r.trilha, /Memória considerada: 1 item\(ns\) do órgão e 2 seu\(s\)/);

// 3) O órgão desliga a memória pessoal: nada pessoal vai à IA, nem se guarda.
await como('admin@teste.dev');
await cv('memoria_orgao_salvar', { itens: [{ texto: 'Nossas peças citam o STJ antes do STF.' }], pessoal: false });
await como('usa@teste.dev');
r = await perguntar('O que é nepotismo?');
assert.ok(!/Suas preferências/.test(r.t.resposta) && /Memória do órgão aplicada/.test(r.t.resposta));
assert.match((await perguntar('Anote: uso ABNT')).t.resposta, /desligada neste órgão/);
await recusa(cv('memoria_salvar', { itens: [] }), /desligada/);
assert.equal((await cv('memoria_obter')).pessoal_ligada, false);
await como('admin@teste.dev');
await cv('memoria_orgao_salvar', { itens: [{ texto: 'Nossas peças citam o STJ antes do STF.' }], pessoal: true });

// 4) Projeto: o projeto não abre acesso (documento restrito recusado); registro inexistente recusado; criado com fontes e membro.
await como('usa@teste.dev');
const base = { nome: 'Força-tarefa nepotismo 2027', descricao: 'Nomeações em comissão', instrucoes: 'Cite sempre a Súmula Vinculante 13.', colecoes: [col], registros: [{ modulo: 'pe', registro: '000001/2026' }], membros: [outra] };
await recusa(cv('projeto_salvar', { projeto: { ...base, docs: [idRestrito] } }), /não o vê no acervo/);
await recusa(cv('projeto_salvar', { projeto: { ...base, docs: [idParecer], registros: [{ modulo: 'pe', registro: '999999/2026' }] } }), /Processo Eletrônico, "999999\/2026"/);
await recusa(cv('projeto_salvar', { projeto: { ...base, nome: ' ' } }), /Dê um nome/);
const pid = (await cv('projeto_salvar', { projeto: { ...base, docs: [idParecer] } })).id;
let lp = await cv('projetos_listar');
assert.equal(lp.projetos.length, 1);
const pj = lp.projetos[0];
assert.deepEqual([pj.sou_dono, pj.docs.map((d) => d.titulo), pj.colecoes.map((c) => c.nome), pj.membros.map((m) => m.nome), pj.registros.length], [true, ['parecer-nepotismo'], ['Nepotismo'], ['Outra Pessoa'], 1]);
assert.match(pj.registros[0].titulo, /000001\/2026/);
assert.ok(pj.registros[0].link.startsWith('/ProcessoEletronico'));
assert.ok(!lp.membros_orgao.some((m) => m.uid === usa) && !JSON.stringify(lp).includes('@teste.dev'), 'sem e-mails e sem a própria pessoa');
assert.equal((await auditoria('LABORATORIO_PROJETO_SALVO')).length, 1);

// 5) Conversa no projeto: instruções, documento fixo, coleção primeiro e o processo lido ao vivo.
r = await perguntar('Resuma o caso de nepotismo', { projeto: pid });
assert.equal((await db.doc(`labConversas/${r.conversa}`).get()).data().projeto, pid);
assert.match(r.trilha, /Projeto: Força-tarefa nepotismo 2027\. 1 documento\(s\) fixo\(s\) entraram como fonte\. As buscas olham primeiro 1 coleção/);
assert.ok(r.t.fontes.some((f) => f.doc_id === idParecer), 'documento fixo');
assert.ok(r.t.fontes.some((f) => (f.link || '').startsWith('/ProcessoEletronico') && /000001\/2026/.test(f.titulo)), 'processo do projeto');
assert.match(r.t.resposta, /Instruções do projeto aplicadas/);
const convProjeto = r.conversa;
assert.equal((await cv('listar')).conversas.find((c) => c.id === convProjeto).projeto, pid);

// 6) Membro: vê o projeto, usa, não altera; sai e a conversa dele fica sem projeto.
await como('outra@teste.dev');
lp = await cv('projetos_listar');
assert.deepEqual([lp.projetos.length, lp.projetos[0].sou_dono, lp.projetos[0].dono_nome], [1, false, 'Usa Lotada']);
await recusa(cv('projeto_salvar', { id: pid, projeto: { ...base, docs: [] } }), /Só quem criou/);
await recusa(cv('projeto_excluir', { id: pid }), /Só quem criou/);
const ro = await perguntar('O que diz o parecer?', { projeto: pid });
assert.match(ro.trilha, /Projeto: Força-tarefa nepotismo 2027/);
await cv('projeto_sair', { id: pid });
assert.equal((await db.doc(`labConversas/${ro.conversa}`).get()).data().projeto, null);
assert.equal((await cv('projetos_listar')).projetos.length, 0);
await recusa(cv('enviar', { pergunta: 'oi', projeto: pid }), /não participa mais/);

// 7) Quem não participa não vê nem usa; não põe o projeto na própria conversa.
await como('admin@teste.dev');
assert.equal((await cv('projetos_listar')).projetos.length, 0);
const minha = await perguntar('Quem é você?');
await recusa(cv('conversa_projeto', { conversa: minha.conversa, projeto: pid }), /Projeto não encontrado/);
await recusa(cv('conversa_projeto', { conversa: convProjeto, projeto: null }), /Conversa não encontrada/);

// 8) Busca no texto das conversas, inclusive em conversa de antes da etapa 12 (sem o texto de busca guardado).
await como('usa@teste.dev');
let achou = (await cv('conversas_buscar', { q: 'promotoria canoas' })).ids;
assert.ok(achou.includes(convLembrete));
assert.ok(!achou.includes(convProjeto));
await db.doc(`labConversas/${convProjeto}`).update({ texto_busca: admin.firestore.FieldValue.delete() });
achou = (await cv('conversas_buscar', { q: 'resuma caso nepotismo' })).ids;
assert.ok(achou.includes(convProjeto), 'texto montado na hora');
assert.ok(typeof (await db.doc(`labConversas/${convProjeto}`).get()).data().texto_busca === 'string');
assert.deepEqual((await cv('conversas_buscar', { q: ' ' })).ids, []);

// 8b) A6: conversa longa. Passando de 10 turnos, os antigos viram resumo (6 seguem inteiros) e o compactador sugere
// memória; a sugestão só entra com aprovação. Descartar tira; a outra fica para a tela.
await como('usa@teste.dev');
r = await perguntar('Trabalho na Promotoria de Esteio. Nas peças, cite a lei antes da jurisprudência. O que é nepotismo?');
const convLonga = r.conversa;
for (let i = 2; i <= 11; i++) {
    r = await perguntar(`Pergunta ${i} sobre nepotismo`, { conversa: convLonga });
    assert.ok(!/Conversa longa/.test(r.trilha), `sem compactar no turno ${i}`);
}
r = await perguntar('Pergunta 12 sobre nepotismo', { conversa: convLonga });
assert.match(r.trilha, /Conversa longa: resumi 5 turno\(s\) antigo\(s\); os 6 últimos seguem inteiros\. Sugeri 2 item\(ns\)/);
assert.ok(r.ev.some((x) => x.tipo === 'chamada' && /Compactador/.test(x.texto)));
let resumo = (await db.doc(`labConversas/${convLonga}`).get()).data().resumo;
assert.deepEqual([resumo.texto, resumo.turnos], ['Resumo simulado de 5 turnos antigos.', 5]);
assert.ok((await db.collection('labUso').where('finalidade', '==', 'assistente:compactar').get()).size >= 1);
r = await perguntar('Pergunta 13 sobre nepotismo', { conversa: convLonga });
assert.ok(!/Conversa longa/.test(r.trilha), 'só 7 turnos depois do resumo: não compacta de novo');
mem = await cv('memoria_obter');
assert.deepEqual(mem.sugestoes.map((x) => [x.texto, x.tipo, x.conversa]), [['Trabalho na Promotoria de Esteio.', 'fato', convLonga], ['Citar a lei antes da jurisprudência.', 'procedimento', convLonga]]);
assert.equal(mem.pessoal.length, 2, 'nada entra sem aprovação');
await recusa(cv('memoria_sugestao', { id: 'nao-existe', aceitar: true }), /não existe/);
// B4: o fato novo contradiz o item "Trabalho na … Canoas" da memória; a sugestão aponta a troca.
assert.deepEqual(mem.sugestoes[0].substitui?.texto, 'Trabalho na Promotoria Regional de Canoas.');
assert.equal(mem.sugestoes[1].substitui, undefined);
assert.deepEqual(mem.historico, []);
// Descartar: some sem mexer na memória (outra sugestão do mesmo texto, criada à mão no documento).
const refMem = db.doc(`labMemoria/org1_${usa}`);
await refMem.update({ sugestoes: [...(await refMem.get()).data().sugestoes, { id: 'sx', texto: 'Uso PDF.', tipo: 'fato', conversa: convLonga, em: 'x' }] });
await cv('memoria_sugestao', { id: 'sx', aceitar: false });
mem = await cv('memoria_obter');
assert.deepEqual([mem.sugestoes.length, mem.pessoal.length], [2, 2]);

// 9) Telas.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-projetos-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'usa@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await page.getByRole('tab', { name: 'Assistente', exact: true }).waitFor();
    await page.locator('#assistente-filtro-projeto').selectOption(pid);
    await page.getByRole('button', { name: /^Resuma o caso de nepotismo/ }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Lembre que trabalho/ }).count(), 0, 'filtro por projeto');
    await page.locator('#assistente-filtro-projeto').selectOption('');
    await page.getByPlaceholder('Buscar no texto das conversas').fill('canoas');
    await page.getByRole('button', { name: /^Lembre que trabalho/ }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: /^Resuma o caso de nepotismo/ }).count(), 0, 'busca no texto');
    await page.getByPlaceholder('Buscar no texto das conversas').fill('');
    await page.getByRole('button', { name: /^Resuma o caso de nepotismo/ }).click();
    await page.getByText(/Instruções do projeto aplicadas/).waitFor();
    assert.equal(await page.locator('#assistente-projeto').inputValue(), pid);
    await foto(page, 'conversa');
    await page.getByRole('button', { name: 'Projetos', exact: true }).click();
    await page.locator('[data-projeto="Força-tarefa nepotismo 2027"]').waitFor();
    await foto(page, 'lista');
    await page.locator('[data-projeto="Força-tarefa nepotismo 2027"]').getByRole('button', { name: 'Editar' }).click();
    await page.locator('#projeto-nome').waitFor();
    assert.equal(await page.locator('#projeto-instrucoes').inputValue(), base.instrucoes);
    await page.locator('#projeto-instrucoes').fill('Cite sempre a Súmula Vinculante 13 e o STF.');
    await foto(page, 'editar');
    await page.locator('#projeto-salvar').click();
    await page.getByText('Projeto salvo.').waitFor();
    assert.equal((await db.doc(`labProjetos/${pid}`).get()).data().instrucoes, 'Cite sempre a Súmula Vinculante 13 e o STF.');
    assert.deepEqual((await db.doc(`labProjetos/${pid}`).get()).data().docs, [idParecer], 'documentos mantidos');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Sua memória' }).click();
    await page.getByRole('dialog').getByText('Nossas peças citam o STJ antes do STF.').waitFor();
    await page.getByRole('dialog').getByText('Sugestões do assistente (2)').waitFor();
    await page.locator('[data-substitui]').getByText('Substitui: "Trabalho na Promotoria Regional de Canoas."', { exact: false }).waitFor();
    await foto(page, 'memoria');
    // B4: aprovar a troca leva o item antigo ao histórico; só os vigentes ficam na lista.
    await page.getByRole('button', { name: 'Aprovar: Trabalho na Promotoria de Esteio.' }).click();
    await page.getByText('Troca aprovada: o item antigo foi para o histórico.').waitFor();
    assert.equal(await page.getByRole('dialog').locator('input[value="Trabalho na Promotoria Regional de Canoas."]').count(), 0);
    await page.getByRole('button', { name: 'Aprovar: Citar a lei antes da jurisprudência.' }).click();
    await page.getByText('Sugestão aprovada: já está na sua memória.').waitFor();
    await page.getByRole('button', { name: 'Tirar da memória: Prefiro respostas em tópicos.' }).click();
    await page.locator('#memoria-salvar').click();
    await page.getByText('Memória salva.').waitFor();
    mem = await cv('memoria_obter');
    assert.deepEqual(mem.pessoal.map((x) => [x.texto, x.tipo || null]), [['Trabalho na Promotoria de Esteio.', 'fato'], ['Citar a lei antes da jurisprudência.', 'procedimento']]);
    assert.equal(mem.sugestoes.length, 0);
    assert.deepEqual(mem.historico.map((x) => [x.texto, x.motivo, x.substituido_por || null, !!x.ate]), [
        ['Trabalho na Promotoria Regional de Canoas.', 'substituido', 'Trabalho na Promotoria de Esteio.', true],
        ['Prefiro respostas em tópicos.', 'encerrado', null, true],
    ]);
    // Só os vigentes vão ao assistente.
    r = await perguntar('Pergunta sobre nepotismo, depois da troca');
    assert.match(r.trilha, /Memória considerada: 1 item\(ns\) do órgão e 2 seu\(s\)/);
    // O histórico aparece na tela e pode ser apagado de vez.
    await page.getByRole('button', { name: 'Sua memória' }).click();
    await page.locator('#memoria-historico summary').getByText('Histórico (2)', { exact: false }).click();
    await page.locator('#memoria-historico').getByText('trocado por: "Trabalho na Promotoria de Esteio."', { exact: false }).waitFor();
    await foto(page, 'memoria-historico');
    await page.getByRole('button', { name: 'Apagar o histórico de vez' }).click();
    await page.getByText('Histórico apagado.').waitFor();
    assert.deepEqual((await cv('memoria_obter')).historico, []);
    await page.keyboard.press('Escape');

    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=memoria');
    await p2.getByRole('tab', { name: 'Memória e retenção', exact: true }).click();
    await p2.locator('#memoria-orgao-salvar').waitFor();
    await p2.getByRole('textbox', { name: 'Novo item da memória' }).fill('Use o timbrado institucional.');
    await p2.getByRole('button', { name: 'Adicionar' }).click();
    await p2.locator('#memoria-orgao-salvar').click();
    await p2.getByText('Memória do órgão salva.').waitFor();
    assert.equal((await db.doc('labConfig/org1').get()).data().memoria.orgao.length, 2);
    // B4: tirar um item do órgão o leva ao histórico (auditado com a contagem).
    await p2.getByRole('button', { name: 'Tirar da memória: Use o timbrado institucional.' }).click();
    await p2.locator('#memoria-orgao-salvar').click();
    await p2.getByText('Memória do órgão salva.').waitFor();
    await p2.locator('#memoria-historico summary').getByText('Histórico (1)', { exact: false }).waitFor();
    const memOrg = (await db.doc('labConfig/org1').get()).data().memoria;
    assert.deepEqual([memOrg.orgao.length, memOrg.historico.map((x) => [x.texto, x.motivo])], [1, [['Use o timbrado institucional.', 'encerrado']]]);
    assert.ok((await auditoria('LABORATORIO_MEMORIA_SALVA')).some((a) => a.details.encerrados === 1));
    await p2.screenshot({ path: `${SHOTS}/laboratorio-projetos-memoria-orgao-escuro.png`, fullPage: true });
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}

// 10) A dona exclui: as conversas ficam sem projeto; auditado.
await como('usa@teste.dev');
await cv('projeto_excluir', { id: pid });
assert.equal((await db.doc(`labConversas/${convProjeto}`).get()).data().projeto, null);
assert.ok(!(await db.doc(`labProjetos/${pid}`).get()).exists);
assert.equal((await auditoria('LABORATORIO_PROJETO_EXCLUIDO')).length, 1);
r = await perguntar('E agora?', { conversa: convProjeto });
assert.ok(!/Projeto:/.test(r.trilha));
console.log('E2E Laboratório (etapa 12): ok');
process.exit(0);
