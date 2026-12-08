// Varredura de acessibilidade (axe-core) das telas principais, nos emuladores (auth, firestore, functions), com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-acessibilidade.mjs"
// Entra como super-admin que também cria o órgão (vê tudo) e passa o axe (WCAG 2.1 A e AA) em cada tela, no
// tema claro e no escuro, no computador (1440 px). Falha se alguma tela tiver problema sério ou crítico;
// os moderados e leves só aparecem na lista. A_SO=/Dashboard,... limita às telas pedidas.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const { AxeBuilder } = raiz('@axe-core/playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();

const uid = (await admin.auth().createUser({ email: 'super@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Super Admin' })).uid;
await db.doc(`platformAdmins/${uid}`).set({ active: true, email: 'super@teste.dev' });
await db.doc(`users/${uid}`).set({ email: 'super@teste.dev', full_name: 'Super Admin', accepted_terms: true, terms_accepted_at: agora });
await db.doc('platformConfig/featureFlags').set({ flags: { parcerias_enabled: true, deadline_calendar: true, custom_dashboard: true, jurimetria_enabled: true, panorama_enabled: true } });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true }, fluxoRecursal: { ativo: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Super Admin', joined_at: agora });
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Gabinete', sigla: 'GAB', ativa: true, lotacoes: [{ uid, gestor: true }], membros_uids: [uid] });
await db.doc('secProcessos/p1').set({ organization_id: 'org1', numero: '1/2026', assunto: 'Parecer sobre o recurso', unidade_atual: 'u1', unidades_historico: ['u1'], status: 'em_tramitacao', partes: [], partes_uids: [], fases: [], version: 1, doc_seq: 0, created_by: uid, created_at: agora });
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '5000001-00.2026.8.21.0001', subject: 'Consulta de teste', status: 'Em andamento', created_date: agora, created_by: uid });

const ORG = '/Organization?id=org1';
const TELAS = [
    '/Dashboard', '/Profile', '/Help', '/Terms', '/Privacidade', '/Cookies', '/Acessibilidade', '/MeusProcessosEletronicos',
    `${ORG}&tab=info`, `${ORG}&tab=kanban`, `${ORG}&tab=processes`, `${ORG}&tab=kanban-expedientes`, `${ORG}&tab=expedientes`,
    `${ORG}&tab=kanban-parcerias`, `${ORG}&tab=parcerias`, `${ORG}&tab=summary`, `${ORG}&tab=calendar`, `${ORG}&tab=panorama`,
    `${ORG}&tab=jurimetria`, `${ORG}&tab=fluxo-recursal-painel`, `${ORG}&tab=fluxo-recursal`, `${ORG}&tab=admin`,
    '/ProcessoEletronico?org=org1', '/ProcessoEletronico?org=org1&p=p1',
    '/Admin', '/Admin?secao=ocorrencias', '/Admin?secao=health', '/Admin?secao=seguranca',
].filter((t) => !process.env.A_SO || process.env.A_SO.split(',').some((s) => t.startsWith(s)));

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
const graves = [];
try {
    for (const escuro of [false, true].filter((e) => !process.env.A_TEMA || process.env.A_TEMA === (e ? 'escuro' : 'claro'))) {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: escuro ? 'dark' : 'light' });
        const page = await ctx.newPage();
        await page.addInitScript((t) => localStorage.setItem('theme', t), escuro ? 'dark' : 'light');
        await page.goto(`${SITE}/`);
        await page.waitForLoadState('load');
        await page.evaluate(async () => {
            const cfg = await import('/src/config/firebase.js');
            const fonte = await (await fetch('/src/config/firebase.js')).text();
            const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
            const { signInWithEmailAndPassword } = await import(u);
            await signInWithEmailAndPassword(cfg.auth, 'super@teste.dev', 'segredo123');
        });
        for (const tela of TELAS) {
            await page.goto(`${SITE}${tela}`);
            await page.waitForLoadState('load');
            await page.waitForTimeout(2500);
            // O Vite recarrega a página quando descobre uma dependência nova (primeira visita de uma tela,
            // comum no CI): se a varredura cair no meio da recarga, espera e repete.
            const varrer = () => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
            const r = await varrer().catch(async (e) => {
                if (!/context was destroyed|navigation/i.test(String(e))) throw e;
                await page.waitForLoadState('load');
                await page.waitForTimeout(4000);
                return varrer();
            });
            const tema = escuro ? 'escuro' : 'claro';
            for (const v of r.violations) {
                const grave = v.impact === 'serious' || v.impact === 'critical';
                // A_HTML=1 mostra o começo do HTML de cada elemento (para achar o componente).
                const html = async (n) => (process.env.A_HTML ? await page.evaluate((s) => (document.querySelector(s)?.outerHTML || '').replace(/class="[^"]*"/, (c) => c.slice(-160)).slice(0, 400), n.target[0]).catch(() => n.html) : '');
                const alvos = (await Promise.all(v.nodes.slice(0, 4).map(async (n) => `${n.target.join(' ')} ${await html(n)}`))).join(' | ');
                console.log(`${grave ? 'GRAVE' : 'leve '} ${tema} ${tela} ${v.id} (${v.impact}, ${v.nodes.length}): ${alvos}`);
                if (grave) graves.push(`${tema} ${tela} ${v.id}`);
            }
            console.log(`ok ${tema} ${tela}: ${r.violations.length} tipo(s) de problema`);
        }
        await ctx.close();
    }
} finally {
    await browser.close();
}
if (graves.length) {
    console.log(`\nFALHOU: ${graves.length} problema(s) sério(s) ou crítico(s).`);
    process.exit(1);
}
console.log('\ntudo certo: nenhuma tela com problema sério ou crítico');
process.exit(0);
