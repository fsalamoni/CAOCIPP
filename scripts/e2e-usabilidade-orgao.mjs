// Passeio de usabilidade do órgão inteiro, por perfil (revisão da reorganização "SIGO mais direto", dez/2026).
// Cada conta abre o que o próprio menu mostra (páginas, vistas Lista/Quadro, seções do Painel, abas do PE),
// no PC (1440 claro e 1366 escuro) e no celular (390). Em cada tela confere: rolagem lateral, botões sem nome,
// erros no console e link que cai noutra página (aba que não existe); tira foto. Lista tudo e falha se achar algo.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-usabilidade-orgao.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). CONTAS=criador,membro e VISTAS=pc limitam o passeio.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword } = raiz('firebase/auth');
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

// Cenário: órgão com todos os módulos, PE com unidades, Laboratório ligado e papéis variados.
const agora = new Date().toISOString();
const termos = { accepted_terms: true, terms_accepted_at: agora };
const pessoa = async (email, nome, extra) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', emailVerified: true, displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', active: true, user_name: nome, joined_at: agora, ...extra });
    return u.uid;
};
await db.doc('platformConfig/featureFlags').set({ flags: { parcerias_enabled: true, deadline_calendar: true, custom_dashboard: true, jurimetria_enabled: true, panorama_enabled: true, laboratorio_enabled: true, custom_entities: true } });
const criador = (await admin.auth().createUser({ email: 'criador@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Criadora' })).uid;
await db.doc(`users/${criador}`).set({ email: 'criador@teste.dev', full_name: 'Criadora', ...termos });
await db.doc(`platformAdmins/${criador}`).set({ active: true });
await db.doc('organizations/org1').set({ name: 'Promotoria de Justiça de Teste', created_by: criador, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${criador}_org1`).set({ id: `${criador}_org1`, user_id: criador, organization_id: 'org1', role: 'creator', active: true, user_name: 'Criadora', joined_at: agora });
const membro = await pessoa('membro@teste.dev', 'Membro Comum', { role: 'member', permissions: {} });
const gestor = await pessoa('gestor@teste.dev', 'Gestor da Unidade', { role: 'member', permissions: {} });
await pessoa('delegado@teste.dev', 'Admin Delegado', { role: 'member', permissions: { manage_matters: true, configure_panorama: true, configure_secretaria: true, laboratorio_usar: true } });
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Gabinete', sigla: 'GAB', tipo: 'gabinete', ativa: true, lotacoes: [{ uid: gestor, gestor: true }, { uid: membro }], membros_uids: [gestor, membro] });
await db.doc('secUnidades/u2').set({ organization_id: 'org1', nome: 'Secretaria', sigla: 'SEC', tipo: 'secretaria', ativa: true, lotacoes: [{ uid: criador, gestor: true }], membros_uids: [criador] });
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '5000001-00.2026.8.21.0001', subject: 'Consulta de teste', status: 'Pendente', created_date: agora, created_by: criador, consultant: 'Membro Comum' });
await db.doc('expedientes/e1').set({ organization_id: 'org1', numero: 'EXP-1/2026', assunto: 'Expediente de teste', status: 'Pendente', created_date: agora, created_by: criador });
await db.doc('parcerias/p1').set({ organization_id: 'org1', numero: 'PAR-1/2026', objeto: 'Parceria de teste', status: 'Pendente', created_date: agora, created_by: criador });
await signInWithEmailAndPassword(auth, 'criador@teste.dev', 'segredo123');
await chamar('platformLaboratorio')('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true, agente_tela: true } });

const CONTAS = ['criador', 'delegado', 'gestor', 'membro'];
const VISTAS = [
    { nome: 'pc', viewport: { width: 1440, height: 900 }, escuro: false },
    { nome: 'pc-escuro', viewport: { width: 1366, height: 768 }, escuro: true },
    { nome: 'celular', viewport: { width: 390, height: 844 }, escuro: false },
];
const so = (env, x) => !process.env[env] || process.env[env].split(',').includes(x);
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
const problemas = [];
const resumo = [];
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });

async function conferir(page, erros, onde, arquivo, celular) {
    const achado = await page.evaluate(() => {
        const largura = document.documentElement.scrollWidth - window.innerWidth;
        const semNome = [...document.querySelectorAll('button, [role="button"], a[href]')]
            .filter((b) => b.offsetParent !== null && !(b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent.trim() || b.getAttribute('aria-labelledby') || b.querySelector('[aria-label], img[alt]:not([alt=""])') || b.closest('label') || (b.id && document.querySelector(`label[for="${b.id}"]`))))
            .map((b) => `${b.getAttribute('role') || b.tagName} ${b.querySelector('svg')?.getAttribute('class')?.match(/lucide-[\w-]+/g)?.pop() || ''}`);
        const vw = window.innerWidth;
        const largos = largura > 1 ? [...document.querySelectorAll('body *')].filter((el) => {
            const p = el.parentElement;
            return getComputedStyle(el).position !== 'fixed' && el.getBoundingClientRect().right > vw + 1 && p && p.getBoundingClientRect().right <= vw + 1;
        }).slice(0, 3).map((el) => `${el.tagName}.${String(el.className).slice(0, 60)} «${(el.textContent || '').trim().slice(0, 30)}»`) : [];
        const texto = document.querySelector('main')?.innerText || document.body.innerText;
        return { largura, semNome, largos, vazio: texto.trim().length < 40, restrito: /Acesso restrito|não tem permissão|Página não encontrada/i.test(texto) };
    });
    if (achado.largura > 1) problemas.push(`${onde}: rolagem lateral de ${achado.largura}px (${achado.largos.join(' | ')})`);
    if (achado.semNome.length) problemas.push(`${onde}: ${achado.semNome.length} botão(ões) sem nome: ${[...new Set(achado.semNome)].join(' ; ')}`);
    if (achado.restrito) problemas.push(`${onde}: a tela diz acesso restrito ou não encontrada`);
    if (achado.vazio) problemas.push(`${onde}: tela quase vazia`);
    if (erros.length) { problemas.push(`${onde}: erro no console: ${erros.slice(0, 2).join(' ; ')}`); erros.length = 0; }
    await page.screenshot({ path: `${SHOTS}/usab-orgao-${arquivo}.png`, fullPage: !celular });
}

try {
    for (const conta of CONTAS.filter((c) => so('CONTAS', c))) {
        for (const v of VISTAS.filter((x) => so('VISTAS', x.nome))) {
            const ctx = await browser.newContext({ viewport: v.viewport, colorScheme: v.escuro ? 'dark' : 'light', deviceScaleFactor: 1 });
            const page = await ctx.newPage();
            if (v.escuro) await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
            const erros = [];
            page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Download the React DevTools|net::ERR|Failed to load resource/.test(m.text())) erros.push(m.text().slice(0, 200)); });
            page.on('pageerror', (e) => erros.push(String(e.message).slice(0, 200)));
            await page.goto(`${SITE}/`);
            await page.waitForLoadState('load');
            await page.evaluate(async (em) => {
                const c = await import('/src/config/firebase.js');
                const fonte = await (await fetch('/src/config/firebase.js')).text();
                const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
                const { signInWithEmailAndPassword: entra } = await import(u);
                await entra(c.auth, em, 'segredo123');
            }, `${conta}@teste.dev`);
            const celular = v.nome === 'celular';
            const visita = async (url, nome) => {
                await page.goto(`${SITE}${url}`);
                await page.waitForTimeout(2200);
                const pedida = new URL(`${SITE}${url}`).searchParams.get('tab');
                const caiu = new URL(page.url()).searchParams.get('tab');
                if (pedida && caiu && pedida !== caiu && !['laboratorio'].includes(pedida)) problemas.push(`${conta} · ${v.nome} · ${nome}: pediu tab=${pedida}, caiu em tab=${caiu}`);
                await conferir(page, erros, `${conta} · ${v.nome} · ${nome}`, `${conta}-${v.nome}-${slug(nome)}`, celular);
            };

            // Páginas que o menu do órgão mostra (o mesmo para a barra e o menu lateral).
            await visita('/Dashboard', 'inicio');
            await page.goto(`${SITE}/Organization?id=org1&tab=info`);
            await page.waitForTimeout(2500);
            const abas = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="Organization?id=org1"]')]
                .map((a) => new URL(a.href).searchParams.get('tab')).filter(Boolean))]);
            if (!celular) resumo.push(`${conta}: menu com ${abas.length} entradas (${abas.join(', ')})`);
            for (const aba of abas) {
                await visita(`/Organization?id=org1&tab=${aba}`, `aba-${aba}`);
                const vistas = await page.evaluate(() => [...document.querySelectorAll('nav[aria-label^="Vistas de"] a')]
                    .map((a) => new URL(a.href).searchParams.get('tab')).filter(Boolean));
                for (const vista of vistas.filter((x) => x !== aba)) await visita(`/Organization?id=org1&tab=${vista}`, `vista-${vista}`);
            }
            // Seções do Painel que a pessoa abre.
            if (abas.includes('admin')) {
                await page.goto(`${SITE}/Organization?id=org1&tab=admin`);
                await page.waitForTimeout(2500);
                const secoes = await page.evaluate(() => [...document.querySelectorAll('#admin-secao option')].map((o) => o.value).filter(Boolean));
                if (!celular) resumo.push(`${conta}: Painel com ${secoes.length} seções (${secoes.join(', ')})`);
                for (const s of celular ? secoes.slice(0, 3) : secoes) await visita(`/Organization?id=org1&tab=admin&secao=${s}`, `painel-${s}`);
            }
            // Processo Eletrônico e as abas dele.
            await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
            await page.waitForTimeout(2500);
            const abasPE = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim()));
            for (const t of abasPE) {
                await page.getByRole('tab', { name: t }).first().click().catch(() => {});
                await page.waitForTimeout(1500);
                await conferir(page, erros, `${conta} · ${v.nome} · pe-${t}`, `${conta}-${v.nome}-pe-${slug(t)}`, celular);
            }
            await visita('/Profile', 'perfil');
            await ctx.close();
        }
    }
} finally {
    await browser.close();
}
console.log(resumo.join('\n'));
console.log(problemas.length ? `PROBLEMAS (${problemas.length}):\n${problemas.join('\n')}` : 'Passeio do órgão: nenhum problema');
process.exit(problemas.length ? 1 : 0);
