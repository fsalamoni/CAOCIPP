// Jurimetria no menu lateral e na página, para o criador e para um membro comum:
//   sh scripts/vite-emulador.sh &   (em outro terminal)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-jurimetria-acesso.mjs"
// Semeia o próprio cenário: órgão sem moduleConfig (legado) e órgão com a Jurimetria ligada em Páginas e módulos.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();

async function pessoa(email, nome) {
    const u = await admin.auth().createUser({ email, password: 'segredo123', displayName: nome }).catch(() => admin.auth().getUserByEmail(email));
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: agora });
    return u.uid;
}
const dono = await pessoa('dono@teste.dev', 'Dono');
const membro = await pessoa('membro@teste.dev', 'Membro');
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, laboratorio_enabled: true } });
const orgs = {
    legado: {},
    ligado: { moduleConfig: { processes: { enabled: true, order: 0 }, jurimetria: { enabled: true, order: 3 } } },
    // Como um órgão de júri real: módulos sem ordem gravada e o Assistente com o Agente na tela.
    juri: {
        moduleConfig: { processes: { enabled: true }, expedientes: { enabled: true }, parcerias: { enabled: false }, jurimetria: { enabled: true }, summary: { enabled: false }, calendar: { enabled: false }, panorama: { enabled: false } },
        laboratorio: { ativo: true, assistente: { ativo: true }, agente_tela: { ativo: true }, acervo: { ativo: false } },
    },
};
for (const [id, extra] of Object.entries(orgs)) {
    await db.doc(`organizations/${id}`).set({ name: `Órgão ${id}`, created_by: dono, stats: {}, ...extra });
    for (const [uid, role, nome] of [[dono, 'creator', 'Dono'], [membro, 'member', 'Membro']]) {
        await db.doc(`userOrganizations/${uid}_${id}`).set({ id: `${uid}_${id}`, user_id: uid, organization_id: id, role, active: true, user_name: nome, joined_at: agora });
    }
    await db.doc(`juris/${id}-j1`).set({ organization_id: id, numero_processo: '5000001-11.2025.8.21.0001', numero_processo_norm: '50000011120258210001', data_juri: '2026-03-10', realizacao: 'realizado', comarca: 'Canoas (0008)', tipo: 'FC', resultado: 'PROCEDÊNCIA', created_by: dono, created_at: agora });
}

const falhas = [];
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const email of ['dono@teste.dev', 'membro@teste.dev']) {
        for (const org of Object.keys(orgs)) {
            const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
            if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
            await page.goto(`${SITE}/`);
            await page.waitForLoadState('load');
            // Como na tela de entrada: o site fica aberto sem login tempo bastante para a leitura das
            // flags ser recusada pelas regras; só então a pessoa entra.
            await page.waitForTimeout(3000);
            await page.evaluate(async (e) => {
                const cfg = await import('/src/config/firebase.js');
                const fonte = await (await fetch('/src/config/firebase.js')).text();
                const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
                const { signInWithEmailAndPassword } = await import(url);
                await signInWithEmailAndPassword(cfg.auth, e, 'segredo123');
            }, email);
            // Sem recarregar, como quem entra pela tela de login: as flags recusadas antes do login
            // não podem continuar valendo depois dele.
            await page.waitForTimeout(1500);
            await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, `/Organization?id=${org}&tab=jurimetria`);
            const caso = `${email.split('@')[0]}-${org}`;
            const menu = await page.locator('aside, nav').getByText('Jurimetria', { exact: true }).first()
                .waitFor({ timeout: 30000 }).then(() => true, () => false);
            const tabela = await page.getByText('Base de júris do órgão').first()
                .waitFor({ timeout: 30000 }).then(() => true, () => false);
            await page.screenshot({ path: `${SHOTS}/jurimetria-acesso-${caso}.png` });
            console.log(caso, 'menu:', menu, 'página:', tabela, 'url:', page.url().replace(SITE, ''));
            if (!menu || !tabela) falhas.push(caso);
            await page.close();
        }
    }
} finally {
    await browser.close();
}
if (falhas.length) { console.error('FALHOU:', falhas.join(', ')); process.exit(1); }
console.log('OK: Jurimetria no menu e na página para criador e membro');
