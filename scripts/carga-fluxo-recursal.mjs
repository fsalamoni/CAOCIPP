// Carga do Fluxo Recursal nos emuladores: importa N casos ativos (CARGA, padrão 2700) e mede
// o painel (listarFluxo): tempo, tamanho da resposta e tamanho médio do documento do caso; com
// ARQUIVADOS (padrão 3000), também os arquivados e a lista "todos" do PE. Não roda no CI.
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/carga-fluxo-recursal.mjs"
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { ligarFluxoRecursal } = await import('../src/lib/fluxoRecursalLigar.js');

const N = Number(process.env.CARGA || 2700);
const ARQ = Number(process.env.ARQUIVADOS || 3000);
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: 'demo-sigo', appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Adm', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('organizations/org1').set({ name: 'PROCREC', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Adm', joined_at: new Date().toISOString() });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (fn) => (action, extra) => httpsCallable(fns, fn, { timeout: 540000 })({ organizationId: 'org1', action, ...extra }).then((r) => r.data);
const proc = chamar('secretariaProcesso'); const cfg = chamar('secretariaConfig');

const r = await ligarFluxoRecursal(cfg, { peLigado: false, atual: null });
const estado = await cfg('estado');
const sec = estado.unidades.find((u) => u.nome === 'Secretaria').id;
const fases = estado.ritos.find((x) => x.id === estado.tipos.find((t) => t.id === r.tipo_id).rito_id).fases;
const t0 = Date.now();
for (let i = 0; i < N + ARQ; i += 100) {
    const casos = Array.from({ length: Math.min(100, N + ARQ - i) }, (_, k) => {
        const n = String(5000000 + i + k);
        return { chave: n, campos: { processo_judicial: `${n}-11.2026.8.21.0001` }, fase_id: fases[(i + k) % 4].id, arquivado: i + k >= N, historico: ['Linha de histórico da planilha com algum texto. '.repeat(20)] };
    });
    await proc('importarLote', { tipo_id: r.tipo_id, unidade_id: sec, casos });
}
console.log(`importados ${N} ativos e ${ARQ} arquivados em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const um = (await db.collection('secProcessos').limit(1).get()).docs[0];
console.log(`documento do caso: ${(JSON.stringify(um.data()).length / 1024).toFixed(1)} KB (fases: ${(JSON.stringify(um.data().fases).length / 1024).toFixed(1)} KB)`);
const t1 = Date.now();
const m0 = process.memoryUsage().rss;
const res = await proc('listarFluxo').catch((e) => ({ erro: e.message }));
console.log(`listarFluxo: ${((Date.now() - t1) / 1000).toFixed(1)} s, ${res.erro ? `erro ${res.erro}` : `${res.casos.length} casos, resposta ${(JSON.stringify(res).length / 1024 / 1024).toFixed(2)} MB`} (rss cliente ${((process.memoryUsage().rss - m0) / 1e6).toFixed(0)} MB)`);
// Quanto cada parte do resumo pesa na resposta do painel.
if (!res.erro) {
    const peso = {};
    for (const c of res.casos) for (const [k, v] of Object.entries(c)) peso[k] = (peso[k] || 0) + JSON.stringify(v ?? null).length + k.length + 4;
    const total = Object.values(peso).reduce((a, b) => a + b, 0);
    console.log('peso por campo: ' + Object.entries(peso).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${(100 * v / total).toFixed(0)}%`).join(', '));
}
// Tela (com o Vite nos emuladores em E2E_SITE): abrir o painel e a planilha, e filtrar.
if (process.env.TELA) {
    const { chromium } = createRequire(import.meta.url)('playwright');
    const SITE = process.env.E2E_SITE || 'http://localhost:5173';
    const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.goto(`${SITE}/`); await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(c.auth, 'admin@teste.dev', 'segredo123');
    });
    for (const [nome, tab] of [['painel', 'fluxo-recursal-painel'], ['planilha', 'fluxo-recursal']]) {
        const ta = Date.now();
        await page.goto(`${SITE}/Organization?id=org1&tab=${tab}`);
        await page.getByText(/^\d[\d.]* casos$/).first().waitFor({ timeout: 180000 }).catch(async (e) => { await page.screenshot({ path: '/tmp/claude-0/-home-user/97a93a43-13ca-53bb-ba35-5722065099b1/scratchpad/medir-falha.png' }); throw e; });
        await page.locator(nome === 'painel' ? '[data-caso]' : 'tbody tr[tabindex]').first().waitFor({ timeout: 180000 });
        const tb = Date.now();
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/carga-${nome}.png` });
        const nos = await page.evaluate(() => document.querySelectorAll('*').length);
        const tc = Date.now();
        await page.getByPlaceholder(/Número, processo/).fill('5000123');
        await page.getByText(/^1 caso/).first().waitFor({ timeout: 60000 }).catch(() => {});
        const td = Date.now();
        await page.getByPlaceholder(/Número, processo/).fill('');
        console.log(`tela ${nome}: abriu em ${((tb - ta) / 1000).toFixed(1)} s, ${nos} elementos, filtrar ${((td - tc) / 1000).toFixed(1)} s`);
    }
    await browser.close();
}
const t2 = Date.now();
const arq = await proc('listarFluxo', { arquivados: true }).catch((e) => ({ erro: e.message }));
console.log(`listarFluxo arquivados: ${((Date.now() - t2) / 1000).toFixed(1)} s, ${arq.erro ? `erro ${arq.erro}` : `${arq.casos.length} casos`}`);
await db.doc('organizations/org1').update({ 'fluxoRecursal.modo': 'processo_eletronico' });
const caixa = await proc('listar', { escopo: 'todos' }).catch((e) => ({ erro: e.message }));
console.log(`listar todos (PE): ${caixa.erro ? `erro ${caixa.erro}` : `${caixa.processos.length} processos`}`);
process.exit(0);
