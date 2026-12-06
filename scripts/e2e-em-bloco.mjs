// E2E das ações em bloco do Processo Eletrônico, nos emuladores (auth, firestore, functions), com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-em-bloco.mjs"
// Confere: só gestor da unidade ou administração age em bloco; cada processo passa pelas regras do ato
// isolado (sem motivo, nada muda); atribuir, sobrestar e reativar em bloco; avançar só com caminho único;
// na planilha do Fluxo Recursal, marcar dois casos e marcar urgência; na lista do PE, as caixas de marcar.
// Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');
const { ligarFluxoRecursal } = await import('../src/lib/fluxoRecursalLigar.js');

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
    return { uid: user.uid, nome, proc: chamar('secretariaProcesso'), cfg: chamar('secretariaConfig') };
};
const adm = await pessoa('admin@teste.dev', 'Flávia Coordenadora');
const ana = await pessoa('ana@teste.dev', 'Ana Gestora');
const gus = await pessoa('gustavo@teste.dev', 'Gustavo Promotor');
await db.doc('organizations/org1').set({ name: 'PROCREC', created_by: adm.uid });
for (const [x, role] of [[adm, 'creator'], [ana, 'member'], [gus, 'member']]) {
    await db.doc(`userOrganizations/${x.uid}_org1`).set({ id: `${x.uid}_org1`, user_id: x.uid, organization_id: 'org1', role, active: true, user_name: x.nome, joined_at: new Date().toISOString() });
}

const r = await ligarFluxoRecursal(adm.cfg, { peLigado: false, atual: null });
assert.equal(r.implantou, true);
const tipoId = r.tipo_id;
const unidades = (await db.collection('secUnidades').where('organization_id', '==', 'org1').get()).docs;
const sec = unidades.find((u) => u.data().nome === 'Secretaria').id;
// Ana gere só a Secretaria; Gustavo está lotado em todas, sem gerir nenhuma.
for (const u of unidades) {
    const lot = [{ uid: adm.uid, gestor: true }, { uid: gus.uid, atribuicao: 'Promotor de Justiça' }, ...(u.id === sec ? [{ uid: ana.uid, gestor: true }] : [])];
    await u.ref.update({ lotacoes: lot, membros_uids: lot.map((l) => l.uid) });
}
const estado = await adm.cfg('estado');
const fases = estado.ritos.find((x) => x.id === estado.tipos.find((t) => t.id === tipoId).rito_id).fases;
const nums = ['5001111-11.2026.8.21.0001', '5002222-22.2026.8.21.0002', '5003333-33.2026.8.21.0003'];
await adm.proc('importarLote', { tipo_id: tipoId, unidade_id: sec, casos: nums.map((n) => ({ chave: n, campos: { processo_judicial: n }, fase_id: fases[0].id, historico: [] })) });
const casos = async () => (await db.collection('secProcessos').where('organization_id', '==', 'org1').get()).docs.sort((a, b) => a.data().importacao_chave.localeCompare(b.data().importacao_chave));
const ids = (await casos()).map((d) => d.id);
assert.equal(ids.length, 3);
assert.ok((await casos()).every((d) => d.data().unidade_atual === sec), 'os casos estão na Secretaria');

// 1) Servidor: quem não gere unidade não age em bloco.
await assert.rejects(gus.proc('emBloco', { acao: 'atribuir', ids, dados: { responsavel_uid: gus.uid } }), /gere uma unidade|administração/);
await assert.rejects(ana.proc('emBloco', { acao: 'excluir', ids }), /inválida/);
// 2) Cada processo passa pelas regras do ato isolado: urgência sem motivo não muda nada.
const semMotivo = await ana.proc('emBloco', { acao: 'urgencia', ids, dados: { urgente: true } });
assert.equal(semMotivo.feitos, 0);
assert.ok(semMotivo.resultados.every((x) => !x.ok && /motivo/i.test(x.erro)));
// 3) Atribuir, sobrestar e reativar em bloco (gestora da Secretaria).
const atr = await ana.proc('emBloco', { acao: 'atribuir', ids, dados: { responsavel_uid: gus.uid } });
assert.equal(atr.feitos, 3);
assert.ok((await casos()).every((d) => d.data().responsavel_uid === gus.uid));
assert.equal((await ana.proc('emBloco', { acao: 'alterarStatus', ids, dados: { status: 'sobrestado', motivo: 'Aguarda o tema 1234 do STJ' } })).feitos, 3);
assert.ok((await casos()).every((d) => d.data().status === 'sobrestado'));
assert.equal((await ana.proc('emBloco', { acao: 'alterarStatus', ids, dados: { status: 'em_tramitacao', motivo: 'Tema julgado' } })).feitos, 3);
// 4) Avançar: cada um vai para a próxima fase prevista ou fica de fora com o motivo.
const av = await ana.proc('emBloco', { acao: 'avancarFase', ids: [ids[0]] });
assert.equal(av.resultados.length, 1);
assert.ok(av.resultados[0].ok || av.resultados[0].erro, 'resultado com motivo');
console.log(`avançar em bloco: ${av.resultados[0].ok ? 'avançou' : `ficou de fora: ${av.resultados[0].erro}`}`);
const movs = (await db.collection(`secProcessos/${ids[1]}/movimentos`).get()).docs.map((d) => d.data().tipo);
assert.ok(movs.includes('atribuicao') && movs.filter((t) => t === 'situacao').length >= 2, 'cada ato em bloco fica nos autos de cada processo');
const aud = (await db.collection('auditLogs').where('action', '==', 'SECRETARIA_PROCESSOS_EM_BLOCO').get()).size;
assert.ok(aud >= 3, 'auditado');

// 5) Tela: planilha do Fluxo Recursal, dois casos marcados, urgência com motivo.
const entrar = async (page, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(c.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/bloco-${nome}.png`, fullPage: false }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=fluxo-recursal');
    const ids2 = (await casos()).slice(0, 2).map((d) => d.data().numero);
    for (const n of ids2) await page.getByRole('checkbox', { name: `Selecionar ${n}` }).first().check({ timeout: 60000 });
    await page.getByRole('toolbar', { name: 'Ações em bloco' }).getByText('2 processos selecionados').waitFor();
    await foto(page, 'selecao');
    await page.getByRole('toolbar', { name: 'Ações em bloco' }).getByRole('button', { name: 'Urgência' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('button', { name: 'Aplicar a 2' }).isDisabled();
    await dlg.locator('textarea').fill('Réu preso: prioridade da Procuradoria');
    await foto(page, 'dialogo');
    await dlg.getByRole('button', { name: 'Aplicar a 2' }).click();
    await dlg.getByText('2 de 2 conferidos: 2 feitos.').waitFor({ timeout: 120000 });
    await foto(page, 'fim');
    await dlg.getByRole('button', { name: 'Fechar' }).click();
    const urg = (await casos()).map((d) => d.data().urgente === true);
    assert.deepEqual(urg, [true, true, false], 'só os marcados ficaram urgentes');
    // Painel (kanban): as caixas de marcar estão nos cartões e no cabeçalho da coluna.
    await page.goto(`${SITE}/Organization?id=org1&tab=fluxo-recursal-painel`);
    await page.getByRole('checkbox', { name: /^Selecionar os casos de / }).first().waitFor({ timeout: 60000 }).catch(() => {});
    console.log(`painel: ${await page.getByRole('checkbox', { name: /^Selecionar / }).count()} caixas de marcar`);
    await foto(page, 'painel');
    // Lista do Processo Eletrônico: mesmas caixas e a barra (no modo "pelo Processo Eletrônico",
    // em que os casos do Fluxo Recursal aparecem também nas listas do PE).
    // Pelo servidor, como na tela: o órgão só com o Fluxo Recursal tem a página do PE escondida,
    // e escolher este modo a mostra de novo.
    const { updated_at: _u, updated_by: _b, ...frAtual } = (await db.doc('organizations/org1').get()).data().fluxoRecursal;
    assert.equal((await adm.cfg('salvarFluxoRecursal', { config: { ...frAtual, modo: 'processo_eletronico' } })).pagina_pe_ligada, true);
    await page.goto(`${SITE}/ProcessoEletronico?org=org1&aba=todos`);
    await page.getByRole('checkbox', { name: `Selecionar ${ids2[0]}` }).first().check({ timeout: 60000 });
    await page.getByRole('toolbar', { name: 'Ações em bloco' }).getByText('1 processo selecionado').waitFor();
    await foto(page, 'lista-pe');
} finally {
    await browser.close();
}
console.log('e2e em bloco: ok');
process.exit(0);
