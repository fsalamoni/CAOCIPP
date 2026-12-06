// E2E da importação da base do Fluxo Recursal, nos emuladores (auth, firestore, functions), com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-importar-base.mjs"
// Confere: ligar pelo mesmo caminho de Páginas e módulos implanta o rito; importarLote só para a administração,
// cria cada caso na fase dada ou arquivado, com o histórico nos autos, e não repete; na tela, um arquivo com
// várias abas vira um caso por processo, "FINALIZADO" vira arquivo, "CR" entra na lista Área como está, a coluna "Fase no fluxo" decide a fase, o membro é
// achado pelo nome; a planilha mostra os arquivados só quando pedidos.
// ARQUIVOS_REAIS (opcional, separados por vírgula): arquivos de verdade só para conferir quantos processos
// distintos a tela acha (nada deles é gravado). Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const XLSX = raiz('xlsx');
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
const gus = await pessoa('gustavo@teste.dev', 'Gustavo Promotor');
await db.doc('organizations/org1').set({ name: 'PROCREC', created_by: adm.uid });
for (const [x, role] of [[adm, 'creator'], [gus, 'member']]) {
    await db.doc(`userOrganizations/${x.uid}_org1`).set({ id: `${x.uid}_org1`, user_id: x.uid, organization_id: 'org1', role, active: true, user_name: x.nome, joined_at: new Date().toISOString() });
}

// 1) Ligar como em Páginas e módulos: PE desligado, sem rito. Liga o PE, implanta o rito e o módulo.
const r = await ligarFluxoRecursal(adm.cfg, { peLigado: false, atual: null });
assert.equal(r.implantou, true);
let org = (await db.doc('organizations/org1').get()).data();
assert.equal(org.secretariaConfig.enabled, true);
assert.equal(org.fluxoRecursal.ativo, true);
const tipoId = r.tipo_id;
const unidades = (await db.collection('secUnidades').where('organization_id', '==', 'org1').get()).docs;
for (const u of unidades) await u.ref.update({ lotacoes: [{ uid: adm.uid, gestor: true }, { uid: gus.uid, atribuicao: 'Promotor de Justiça' }], membros_uids: [adm.uid, gus.uid] });
const sec = unidades.find((u) => u.data().nome === 'Secretaria').id;
const estado = await adm.cfg('estado');
const fases = estado.ritos.find((x) => x.id === estado.tipos.find((t) => t.id === tipoId).rito_id).fases;

// 2) Servidor: só a administração; fase dada, arquivado na fase final, histórico, sem repetir.
const lote = [
    { chave: '5001111-11.2026.8.21.0001', campos: { processo_judicial: '5001111-11.2026.8.21.0001', area: 'Criminal (CR)', reu_preso: 'sim' }, fase_id: fases[2].id, historico: ['Planilha (linha 2): Situação: ASSESSOR'] },
    { chave: '5002222-22.2026.8.21.0002', campos: { area: 'CR' }, arquivado: true, historico: ['Controle (linha 3): Providência: FINALIZADO'] },
    { chave: '5003333-33.2026.8.21.0003', campos: {}, responsavel_uid: gus.uid },
];
await assert.rejects(gus.proc('importarLote', { tipo_id: tipoId, unidade_id: sec, casos: lote }), /permissão|administra/i);
const r1 = await adm.proc('importarLote', { tipo_id: tipoId, unidade_id: sec, casos: lote });
assert.deepEqual([r1.criados, r1.repetidos], [3, 0]);
const r2 = await adm.proc('importarLote', { tipo_id: tipoId, unidade_id: sec, casos: lote });
assert.deepEqual([r2.criados, r2.repetidos], [0, 3], 'importar de novo não duplica');
const porChave = async (k) => (await db.collection('secProcessos').where('importacao_chave', '==', k).get()).docs[0];
const p1 = await porChave('50011111120268210001');
assert.equal(p1.data().fase_atual, fases[2].id);
assert.equal(p1.data().status, 'em_tramitacao');
const mov1 = (await p1.ref.collection('movimentos').get()).docs.map((d) => d.data());
assert.deepEqual(mov1.map((m) => m.tipo), ['autuacao', 'efeitos_fase']);
assert.match(mov1[1].descricao, /ASSESSOR/);
const p2 = await porChave('50022222220268210002');
assert.equal(p2.data().status, 'arquivado');
assert.equal(p2.data().fase_atual, (fases.find((f) => f.final) || fases[fases.length - 1]).id);
assert.match((await p2.ref.collection('movimentos').get()).docs.map((d) => d.data().descricao).join(' '), /Área: CR/, '"CR" fora das opções vai ao histórico');
assert.equal((await porChave('50033333320268210003')).data().responsavel_uid, gus.uid);
// O painel mostra o que anda; os arquivados, só quando pedidos.
assert.equal((await adm.proc('listarFluxo')).casos.length, 2);
assert.equal((await adm.proc('listarFluxo', { arquivados: true })).casos.length, 1);

// 3) Tela: arquivo com duas abas, o mesmo processo nas duas.
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Prazo fatal', 'Situação', 'Fase no fluxo', 'Processo', 'Área', 'Membro Responsável'],
    [new Date(Date.UTC(2026, 11, 20, 12)), 'ASSESSOR', '', '50044444420268210004', 'CR', 'DR. GUSTAVO'],
    [new Date(Date.UTC(2026, 11, 22, 12)), 'PROMOTOR', fases[3].nome, '50055555520268210005', 'CV', 'MARJORIE'],
]), 'Prazos');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Processo', 'Triagem', 'Providência'],
    ['5004444-44.2026.8.21.0004', 'RECURSO', 'PENDENTE'],
    ['5006666-66.2026.8.21.0006', 'INTIMAÇÃO', 'FINALIZADO'],
    ['5001111-11.2026.8.21.0001', 'INTIMAÇÃO', 'FINALIZADO'],
]), 'Controle');
const arquivo = `${SHOTS}/base-teste.xlsx`;
XLSX.writeFile(wb, arquivo);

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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/base-${nome}.png`, fullPage: false }); };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=fluxo-recursal');
    await page.getByRole('heading', { name: 'Fluxo Recursal', exact: true }).waitFor({ timeout: 60000 });
    const dlg = page.getByRole('dialog');
    const abrir = async () => { await page.getByRole('button', { name: 'Importar a base' }).click(); await dlg.waitFor(); };

    for (const real of (process.env.ARQUIVOS_REAIS || '').split(',').filter(Boolean)) {
        await abrir();
        await dlg.locator('input[type=file]').setInputFiles(real);
        const st = dlg.getByText(/processos distintos nas abas marcadas/);
        await st.waitFor({ timeout: 120000 });
        console.log(`arquivo real (${real.slice(-12)}): ${await st.innerText()} | ${await dlg.getByText(/^\d+ casos:/).innerText().catch(() => '')}`);
        await foto(page, `real-${real.slice(-6)}`);
        await dlg.getByRole('button', { name: 'Cancelar' }).click();
    }

    await abrir();
    await dlg.locator('input[type=file]').setInputFiles(arquivo);
    await dlg.getByText('4 processos distintos nas abas marcadas.').waitFor({ timeout: 60000 });
    // Na aba Controle, a situação é a Providência (a sugestão pegou a Triagem).
    const abaControle = dlg.locator('li', { hasText: 'Controle' });
    await abaControle.locator('label', { hasText: 'Situação (vira fase ou arquivo)' }).locator('select').selectOption({ label: 'C: Providência' });
    await dlg.locator('label', { hasText: /^FINALIZADO/ }).locator('select').selectOption('__arquivar__');
    // PROMOTOR já vem com a fase pela coluna "Fase no fluxo": não aparece nas regras.
    await dlg.getByText(/1 casos já vêm com a fase/).waitFor();
    assert.equal(await dlg.locator('label', { hasText: /^PROMOTOR/ }).count(), 0);
    // Área: "CR" e "CV" entram na lista como estão (nada de "Criminal (CR)").
    assert.equal(await dlg.locator('label', { hasText: /^CR/ }).locator('select').inputValue(), 'CR');
    await dlg.getByText(/2 valores novos entram na lista/).waitFor();
    // MARJORIE não é membro: vira membro provisório (lotado nas unidades do rito) e responsável.
    await dlg.getByRole('button', { name: 'Incluir 1 nome sem membro como provisórios' }).click();
    await dlg.locator('label', { hasText: /^MARJORIE/ }).locator('select option:checked', { hasText: 'Marjorie (provisório)' }).waitFor({ state: 'attached', timeout: 60000 });
    await foto(page, 'regras');
    await dlg.getByText(/^4 casos:/).waitFor();
    await dlg.getByRole('button', { name: /Importar 4 casos/ }).click();
    await dlg.getByText('4 de 4 conferidos: 3 importados, 1 já estavam na base.').waitFor({ timeout: 120000 });
    await foto(page, 'fim');
    await dlg.getByRole('button', { name: 'Fechar' }).click();

    const p4 = (await porChave('50044444420268210004')).data();
    assert.equal(p4.status, 'em_tramitacao');
    assert.equal(p4.fase_atual, fases[0].id, 'ASSESSOR e PENDENTE sem regra: fase padrão');
    assert.equal(p4.campos.find((c) => c.id === 'area').valor, 'CR', 'o nome da planilha, como está');
    const areaDoTipo = (await db.doc(`secTipos/${tipoId}`).get()).data().formulario.campos.find((c) => c.id === 'area').opcoes;
    assert.deepEqual(areaDoTipo.slice(-2), ['CR', 'CV'], 'a lista do tipo ganhou os valores da base');
    assert.equal(p4.campos.find((c) => c.id === 'processo_judicial').valor, '5004444-44.2026.8.21.0004');
    assert.equal(p4.campos.find((c) => c.id === 'prazo_fatal').valor, '2026-12-20');
    assert.equal(p4.responsavel_uid, gus.uid, 'DR. GUSTAVO é o membro Gustavo');
    const p5 = (await porChave('50055555520268210005')).data();
    assert.equal(p5.fase_atual, fases[3].id);
    const marjorie = (await db.collection('userOrganizations').where('organization_id', '==', 'org1').where('user_name', '==', 'Marjorie').get()).docs[0].data();
    assert.deepEqual([marjorie.provisorio, p5.responsavel_uid], [true, marjorie.user_id], 'o provisório é o responsável');
    assert.equal((await porChave('50066666620268210006')).data().status, 'arquivado');
    assert.equal((await porChave('50011111120268210001')).data().status, 'em_tramitacao', 'o que já estava na base não muda');

    // Planilha: arquivados só com o botão.
    await page.getByRole('button', { name: 'Arquivados' }).click();
    await page.locator('tbody tr', { hasText: '5006666' }).waitFor({ timeout: 60000 });
    await foto(page, 'arquivados');
    org = (await db.doc('organizations/org1').get()).data();
    assert.ok(org.fluxoRecursal.ativo);

    // Membros: o provisório aparece marcado; "Tornar definitivo" anota o e-mail.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=members`);
    const linha = page.locator('tr', { hasText: 'Marjorie' });
    await linha.getByText('provisório').waitFor({ timeout: 60000 });
    await foto(page, 'membros');
    await linha.getByRole('button', { name: 'Tornar Marjorie definitivo' }).click();
    await dlg.getByLabel('E-mail da pessoa').fill('marjorie@teste.dev');
    await foto(page, 'definitivo');
    await dlg.getByRole('button', { name: 'Salvar e-mail' }).click();
    await page.locator('tr', { hasText: 'Aguarda entrar com marjorie@teste.dev' }).waitFor({ timeout: 60000 });
} finally {
    await browser.close();
}
console.log('e2e importar base: ok');
process.exit(0);
