// Carga do Fluxo Recursal nos emuladores: importa N casos ativos (CARGA, padrão 2700) e mede
// o painel (listarFluxo): tempo, tamanho da resposta e tamanho médio do documento do caso; com
// ARQUIVADOS (padrão 3000), também os arquivados e a lista "todos" do PE. Não roda no CI.
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/carga-fluxo-recursal.mjs"
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('firebase-admin');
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
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Adm', accepted_terms: true });
await db.doc('organizations/org1').set({ name: 'PROCREC', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Adm' });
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
const t2 = Date.now();
const arq = await proc('listarFluxo', { arquivados: true }).catch((e) => ({ erro: e.message }));
console.log(`listarFluxo arquivados: ${((Date.now() - t2) / 1000).toFixed(1)} s, ${arq.erro ? `erro ${arq.erro}` : `${arq.casos.length} casos`}`);
await db.doc('organizations/org1').update({ 'fluxoRecursal.modo': 'processo_eletronico' });
const caixa = await proc('listar', { escopo: 'todos' }).catch((e) => ({ erro: e.message }));
console.log(`listar todos (PE): ${caixa.erro ? `erro ${caixa.erro}` : `${caixa.processos.length} processos`}`);
process.exit(0);
