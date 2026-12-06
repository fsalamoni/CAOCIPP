// E2E da wiki do órgão (docs/LABORATORIO.md 6.79), nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-wiki.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: só quem cura compila e publica; fonte sem_ia, página da wiki como fonte e falta de analista são recusadas;
// o rascunho não grava nada e o custo entra no uso do órgão; publicar recusa trecho sem fonte; a página vai para a
// coleção "Wiki" com a seção Fontes; fonte restrita deixa a página restrita; o assistente põe a wiki na frente.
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
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const b64 = (s) => Buffer.from(s).toString('base64');
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const usos = async () => (await db.collection('labUso').get()).docs.map((d) => d.data());
const nDocs = async () => (await db.collection('labDocs').get()).size;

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
await pessoa('envia@teste.dev', 'Quem Envia', { role: 'member', permissions: { acervo_enviar: true, laboratorio_usar: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o', nome: 'GPT-4o', entrada: 2.5, saida: 10, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o' };
const TAX = { tipos: ['Parecer', 'Nota'], areas: ['Licitações'], assuntos: ['Dispensa'], naturezas: ['Extrajudicial'] };

const enviar = async (nome, texto, extra = {}) => (await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: nome, ...extra })).criados[0].id;
const idParecer = await enviar('Parecer 12 dispensa.txt', 'Parecer 12. A dispensa de licitação por valor exige pesquisa de preços com três fornecedores e justificativa da escolha.');
const idNota = await enviar('Nota técnica 3 dispensa.txt', 'Nota técnica 3. Na dispensa de licitação, o parecer jurídico é prévio e o extrato é publicado em cinco dias úteis.');
const idSemIA = await enviar('Rascunho interno dispensa.txt', 'Rascunho interno sobre dispensa que não deve ir à IA.', { sem_ia: true });
const idRestrito = await enviar('Informação reservada dispensa.txt', 'Informação reservada: a dispensa do contrato 9 teve preço acima da pesquisa.', { acesso: { modo: 'restrito', uids: [] } });

// 1) Sem analista escolhido, a compilação é recusada com o caminho da configuração.
const TEMA = 'Dispensa de licitação por valor';
await recusa(ac('wiki_compilar', { tema: TEMA, fontes: [idParecer] }), /Escolha o analista/);
await ac('ia_salvar', { ia: { leitura: M, analise: M, pontos: false, automatico: false }, taxonomia: TAX });

// 2) Quem só envia não compila nem publica; a recusa vem do servidor.
await como('envia@teste.dev');
await recusa(ac('wiki_compilar', { tema: TEMA, fontes: [idParecer] }), /Curar o acervo/);
await recusa(ac('wiki_publicar', { titulo: TEMA, texto: 'Texto com fonte [1].', fontes: [idParecer] }), /Curar o acervo/);
await como('admin@teste.dev');

// 3) Entradas recusadas: tema curto, sem fonte, fonte demais, documento marcado para não ir à IA.
await recusa(ac('wiki_compilar', { tema: 'abc', fontes: [idParecer] }), /tema/);
await recusa(ac('wiki_compilar', { tema: TEMA, fontes: [] }), /ao menos um documento/);
await recusa(ac('wiki_compilar', { tema: TEMA, fontes: Array.from({ length: 13 }, (_, i) => `doc${i}`) }), /Até 12/);
await recusa(ac('wiki_compilar', { tema: TEMA, fontes: [idParecer, idSemIA] }), /não ir à IA/);

// 4) Compilar: devolve o rascunho com as fontes numeradas e o trecho sem fonte; não grava documento; o custo entra no uso.
const docsAntes = await nDocs();
const usoAntes = (await usos()).length;
let r = await ac('wiki_compilar', { tema: TEMA, fontes: [idParecer, idNota] });
assert.equal(r.titulo, TEMA);
assert.deepEqual(r.fontes.map((f) => [f.n, f.id, f.restrito, f.cortado]), [[1, idParecer, false, false], [2, idNota, false, false]]);
assert.match(r.texto, /\[1\]\[2\]/);
assert.doesNotMatch(r.texto, /^# /m, 'o título de nível 1 da IA sai do rascunho');
assert.deepEqual(r.sem_fonte, ['Frase simulada que a IA escreveu sem indicar a fonte.']);
assert.equal(r.restrita, false);
assert.ok(r.custo_brl > 0);
assert.equal(await nDocs(), docsAntes, 'compilar não guarda nada no acervo');
const novos = (await usos()).slice(0).filter((u) => u.finalidade === 'acervo_wiki');
assert.equal(novos.length, 1, 'uma chamada de IA, registrada no uso do órgão');
assert.equal((await usos()).length, usoAntes + 1);
const rascunho = r.texto;

// 5) Publicar: do jeito que a IA deixou é recusado (trecho sem fonte); corrigido, vira documento da coleção "Wiki".
await recusa(ac('wiki_publicar', { titulo: TEMA, texto: rascunho, fontes: [idParecer, idNota] }), /1 trecho\(s\) sem fonte válida/);
assert.equal(await nDocs(), docsAntes, 'recusa não cria documento nem coleção');
assert.equal((await db.collection('labColecoes').get()).size, 0);
const corrigido = rascunho.replace('Frase simulada que a IA escreveu sem indicar a fonte.', 'O extrato é publicado em cinco dias úteis [2].');
// Fonte que não existe na lista (a pessoa tirou um documento e deixou o [2]) também é recusada.
await recusa(ac('wiki_publicar', { titulo: TEMA, texto: corrigido, fontes: [idParecer] }), /sem fonte válida/);
r = await ac('wiki_publicar', { titulo: TEMA, texto: corrigido, fontes: [idParecer, idNota] });
assert.equal(r.criados.length, 1);
assert.equal(r.wiki.restrita, false);
const idPagina = r.criados[0].id;
let pag = (await db.doc(`labDocs/${idPagina}`).get()).data();
assert.deepEqual([pag.titulo, pag.colecoes, pag.etiquetas, pag.arquivo.mime, pag.acesso?.modo || 'orgao'], [TEMA, [r.wiki.colecao], ['wiki'], 'text/markdown', 'orgao']);
const col = (await db.doc(`labColecoes/${r.wiki.colecao}`).get()).data();
assert.deepEqual([col.nome, col.wiki], ['Wiki', true]);
const est = await ac('estado');
assert.ok(est.colecoes.some((c) => c.id === r.wiki.colecao && c.wiki === true), 'a tela reconhece a coleção da wiki');
const aberto = await ac('texto', { id: idPagina });
assert.match(JSON.stringify(aberto), /## Fontes[\s\S]*\[1\] Parecer 12 dispensa[\s\S]*\[2\] Nota técnica 3 dispensa/, 'a página traz a lista de fontes');
// Mesmo texto de novo: o acervo avisa o repetido; a coleção não se repete.
r = await ac('wiki_publicar', { titulo: TEMA, texto: corrigido, fontes: [idParecer, idNota] });
assert.deepEqual([r.criados.length, r.duplicados.length], [0, 1]);
assert.equal((await db.collection('labColecoes').get()).size, 1);
// Página da wiki não serve de fonte de outra página.
await recusa(ac('wiki_compilar', { tema: 'Outra página', fontes: [idPagina] }), /é uma página da wiki/);

// 6) Sigilo herdado: com fonte restrita o rascunho avisa e a página nasce restrita.
r = await ac('wiki_compilar', { tema: 'Dispensa do contrato 9', fontes: [idRestrito, idParecer] });
assert.equal(r.restrita, true);
assert.deepEqual(r.fontes.map((f) => f.restrito), [true, false]);
const usoRestrito = (await usos()).filter((u) => u.finalidade === 'acervo_wiki');
assert.equal(usoRestrito.length, 2);
r = await ac('wiki_publicar', { titulo: 'Dispensa do contrato 9', texto: r.texto.replace('Frase simulada que a IA escreveu sem indicar a fonte.', ''), fontes: [idRestrito, idParecer] });
assert.equal(r.wiki.restrita, true);
const idPaginaRestrita = r.criados[0].id;
assert.deepEqual((await db.doc(`labDocs/${idPaginaRestrita}`).get()).data().acesso, { modo: 'restrito', uids: [] });
// Quem não cura não vê a página restrita nem consegue usá-la.
await como('envia@teste.dev');
const lista = await ac('listar', { q: 'dispensa', por_pagina: 20 });
assert.ok(lista.itens.some((i) => i.id === idPagina), 'a página comum aparece para o órgão');
assert.ok(!lista.itens.some((i) => i.id === idPaginaRestrita), 'a página restrita não aparece');
await assert.rejects(ac('abrir', { id: idPaginaRestrita }));
await como('admin@teste.dev');

// 7) Auditoria: compilação e publicação ficam no histórico do órgão.
const acoes = (await db.collection('auditLogs').get()).docs.map((d) => d.data().action);
assert.ok(acoes.includes('LABORATORIO_WIKI_COMPILADA') && acoes.includes('LABORATORIO_WIKI_PUBLICADA'), acoes.filter((a) => /WIKI/.test(a || '')).join());

// 8) O assistente consulta a wiki primeiro: a página vem antes dos documentos de origem, com o rótulo "Wiki do órgão".
await ac('processar_fila').catch(() => null);
const base = { identidade: { nome: 'Lia', descricao: 'Assistente do órgão.', saudacao: 'Olá!', tom: 'formal' }, modelos: { orquestrador: [M], redator: [M], critico: [M] }, nota_minima: 7 };
await cv('config_salvar', { config: base });
const t = await cv('enviar', { pergunta: 'dispensa de licitação' });
await cv('rodar', { conversa: t.conversa, turno: t.turno });
const turno = (await db.doc(`labConversas/${t.conversa}/turnos/${t.turno}`).get()).data();
assert.equal(turno.status, 'concluido', turno.erro);
assert.ok(turno.fontes.length >= 2, JSON.stringify(turno.fontes.map((f) => f.titulo)));
const iWiki = turno.fontes.findIndex((f) => f.doc_id === idPagina || f.doc_id === idPaginaRestrita);
const iOrigem = turno.fontes.findIndex((f) => f.doc_id === idParecer || f.doc_id === idNota);
assert.equal(iWiki, 0, `a wiki é a primeira fonte: ${JSON.stringify(turno.fontes.map((f) => f.titulo))}`);
assert.ok(iOrigem === -1 || iOrigem > iWiki);
assert.equal(turno.fontes[0].rotulo, 'Wiki do órgão');

// Telas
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-wiki-${nome}.png`, fullPage: true }); };
const semRolagem = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sem rolagem lateral');
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio&lab=acervo');
    const nova = page.getByRole('button', { name: 'Nova página da wiki' });
    await nova.waitFor();
    // "Ver a wiki" filtra a lista pela coleção.
    await page.getByRole('button', { name: 'Ver a wiki' }).click();
    await page.getByText(TEMA).first().waitFor();
    await page.getByRole('button', { name: 'Ver tudo' }).waitFor();
    await foto(page, 'lista');
    await page.getByRole('button', { name: 'Ver tudo' }).click();

    // Passo 1: tema e fontes. O botão só libera com tema e ao menos uma fonte.
    await nova.click();
    const dlg = page.locator('[data-wiki]');
    const escrever = dlg.getByRole('button', { name: 'Escrever o rascunho com IA' });
    assert.ok(await escrever.isDisabled());
    await dlg.locator('#wiki-tema').fill('Passo a passo da dispensa por valor');
    await dlg.getByLabel('Buscar documentos do acervo').fill('dispensa');
    await dlg.getByRole('button', { name: 'Buscar' }).click();
    const achados = dlg.locator('[data-wiki-achados]');
    await achados.waitFor();
    // O que não serve de fonte aparece com o motivo e sem botão ativo.
    const linha = (txt) => achados.locator('li', { hasText: txt });
    await linha('Rascunho interno dispensa').getByText('marcado para não ir à IA').waitFor();
    assert.ok(await linha('Rascunho interno dispensa').getByRole('button').isDisabled());
    await linha(TEMA).first().getByText('já é página da wiki').waitFor();
    await linha('Informação reservada').getByText('acesso restrito').waitFor();
    await linha('Parecer 12 dispensa').getByRole('button', { name: 'Adicionar' }).click();
    await linha('Nota técnica 3 dispensa').getByRole('button', { name: 'Adicionar' }).click();
    await dlg.locator('[data-wiki-fontes] li').nth(1).waitFor();
    await semRolagem(page);
    await foto(page, 'fontes');

    // Passo 2: o rascunho abre para revisão, com o aviso do trecho sem fonte; publicar assim mostra a recusa na tela.
    await escrever.click();
    await dlg.locator('[data-wiki-sem-fonte]').waitFor({ timeout: 60_000 });
    await dlg.getByText('A IA deixou 1 trecho(s) sem fonte').waitFor();
    await semRolagem(page);
    await foto(page, 'rascunho');
    await dlg.getByRole('button', { name: 'Publicar na wiki' }).click();
    await dlg.getByRole('alert').filter({ hasText: 'sem fonte válida' }).waitFor();
    // O rascunho sobrevive a fechar e abrir o diálogo (fica neste navegador).
    await dlg.getByRole('button', { name: 'Fechar' }).first().click();
    await nova.click();
    const texto = dlg.locator('#wiki-texto');
    assert.match(await texto.inputValue(), /Frase simulada/);
    await texto.fill((await texto.inputValue()).replace('Frase simulada que a IA escreveu sem indicar a fonte.', 'O parecer jurídico é prévio [2].'));
    await dlg.getByRole('button', { name: 'Publicar na wiki' }).click();
    await page.getByText('Página publicada na wiki.').waitFor({ timeout: 60_000 });
    await dlg.waitFor({ state: 'hidden' });
    await page.getByText('Passo a passo da dispensa por valor').first().waitFor();
    await foto(page, 'publicada');

    // Quem não cura vê "Ver a wiki", mas não tem "Nova página da wiki".
    const outra = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await entrar(outra, 'envia@teste.dev', '/Organization?id=org1&tab=laboratorio&lab=acervo');
    await outra.getByRole('button', { name: 'Ver a wiki' }).waitFor();
    assert.equal(await outra.getByRole('button', { name: 'Nova página da wiki' }).count(), 0);

    // Celular: o diálogo cabe na tela.
    const cel = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await entrar(cel, 'admin@teste.dev', '/Organization?id=org1&tab=laboratorio&lab=acervo');
    await cel.getByRole('button', { name: 'Nova página da wiki' }).click();
    await cel.locator('[data-wiki] #wiki-tema').waitFor();
    await semRolagem(cel);
    await cel.screenshot({ path: `${SHOTS}/laboratorio-wiki-celular.png` });
} finally { await browser.close(); }
console.log('OK e2e-laboratorio-wiki');
process.exit(0);
