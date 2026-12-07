// E2E do instalador do Conector de PC sem administrador (docs/LABORATORIO.md, seção 6.48), nos emuladores e na tela.
//   node tools/conector-pc/build.mjs
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-instalador.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Roda o public/laboratorio/instalar.sh de verdade, com um HOME
// temporário e sem o Node.js no PATH: baixa o Node.js portátil de nodejs.org (conferido pelo SHA-256), baixa o conector
// do site, pareia, autoriza a pasta, liga o conector (sem systemd de usuário: autostart + segundo plano); a pasta da rede
// que o SIGO deu ao computador é autorizada pelo modo --pastas; --remover tira tudo. A tela entrega o .cmd do Windows e a
// linha do Terminal. O instalar.ps1 (Windows) não roda aqui: só a tela e o teste de src/lib/instaladorConector.test.js.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');
const run = promisify(execFile);

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const pa = (action, extra) => chamar('laboratorioPastas')(action, { organizationId: 'org1', ...extra });
const au = (action, extra) => chamar('laboratorioAutomacoes')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const existe = (p) => access(p).then(() => true, () => false);
const espera = async (fn, ms = 30_000) => { const fim = Date.now() + ms; for (;;) { if (await fn()) return; if (Date.now() > fim) throw new Error('tempo esgotado'); await new Promise((r) => setTimeout(r, 500)); } };

// ---- Órgão com Laboratório, Acervo e Conector de PC ligados.
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${user.uid}`).set({ active: true });
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true, theme_switcher: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await au('pc_config', { ligado: true });

// ---- Um "computador" novo: HOME temporário e PATH sem Node.js.
const casa = await mkdtemp(path.join(os.tmpdir(), 'casa-'));
const trabalho = path.join(casa, 'Trabalho');
const rede = path.join(casa, 'Rede', 'Acervo');
await mkdir(trabalho, { recursive: true });
await mkdir(rede, { recursive: true });
await writeFile(path.join(rede, 'nota.txt'), 'Nota da rede sobre diárias.');
const semNode = (process.env.PATH || '').split(':').filter((d) => d && !d.includes('node') && !d.includes('nvm')).filter((d) => !['/usr/local/bin'].includes(d));
const proxy = Object.fromEntries(Object.entries(process.env).filter(([k]) => /proxy|_CA_|CA_BUNDLE|CERT/i.test(k)));
const semProxyLocal = ['localhost', '127.0.0.1', proxy.NO_PROXY || proxy.no_proxy].filter(Boolean).join(',');
const env = { ...proxy, NO_PROXY: semProxyLocal, no_proxy: semProxyLocal, HOME: casa,PATH: [...new Set([...semNode, '/usr/bin', '/bin'])].join(':'), XDG_DATA_HOME: '', XDG_CONFIG_HOME: '', LANG: 'C.UTF-8' };
const dirInst = path.join(casa, '.local', 'share', 'sigo-conector');
const sh = (...a) => run('/bin/sh', a, { env, timeout: 600_000, maxBuffer: 10_000_000 }).then((x) => x.stdout + x.stderr, (x) => `${x.stdout}${x.stderr}[saiu ${x.code}]`);
assert.equal((await sh('-c', 'command -v node || echo sem-node')).trim(), 'sem-node', 'o computador de teste não tem Node.js');

// 1) A linha que a tela mostra, como a pessoa cola no Terminal (curl | sh).
const cod = await au('pc_codigo');
const { linhaUnix } = await import('../src/lib/instaladorConector.js');
const linha = linhaUnix({ site: SITE, codigo: cod.codigo, servidor: cod.endereco });
let saida = await sh('-c', `${linha.replace('| sh -s --', '| sh -s -- --pasta "$HOME/Trabalho"')}`);
assert.match(saida, /Baixando o Node\.js 24\.\d+\.\d+ portátil/, saida);
assert.match(saida, /Pareado como/, saida);
assert.match(saida, /Pronto/, saida);
assert.ok(await existe(path.join(dirInst, 'node', 'bin', 'node')), 'Node.js portátil no lugar');
assert.ok(await existe(path.join(dirInst, 'conector-pc.mjs')) && await existe(path.join(dirInst, 'instalar.sh')), 'conector e instalador salvos');
const conf = JSON.parse(await readFile(path.join(casa, '.sigo-conector', 'config.json'), 'utf8'));
assert.deepEqual(conf.pastas, [trabalho]);
const disp = conf.dispositivo;
// Ligado: autostart da sessão (aqui não há systemd de usuário) e o conector rodando em segundo plano.
assert.ok(await existe(path.join(casa, '.config', 'autostart', 'sigo-conector.desktop')) || await existe(path.join(casa, '.config', 'systemd', 'user', 'sigo-conector.service')));
const antes = (await db.doc(`labDispositivos/${disp}`).get()).data().ultimo_contato.toMillis();
await espera(async () => (await db.doc(`labDispositivos/${disp}`).get()).data().ultimo_contato.toMillis() > antes);
assert.equal((await db.doc(`labDispositivos/${disp}`).get()).data().versao, '1.9.0');

// 2) A pasta da rede que o SIGO deu ao computador: o modo --pastas pergunta e autoriza; o conector lê sem reiniciar.
const { id: R } = await pa('salvar', { regra: { nome: 'Rede', dispositivo_id: disp, caminho: rede } });
saida = await sh(path.join(dirInst, 'instalar.sh'), '--pastas', '--sim');
assert.ok(JSON.parse(await readFile(path.join(casa, '.sigo-conector', 'config.json'), 'utf8')).pastas.includes(rede), saida);
await pa('varrer', { id: R });
await espera(async () => (await db.collection('labDocs').where('pasta.regra_id', '==', R).get()).size === 1, 60_000);

// 3) Reinstalar (código novo) não duplica o processo; --remover tira tudo e o conector para.
const cod2 = await au('pc_codigo');
saida = await sh('-c', linhaUnix({ site: SITE, codigo: cod2.codigo, servidor: cod2.endereco }));
assert.doesNotMatch(saida, /Baixando o Node\.js/, 'o Node.js portátil já baixado é reaproveitado');
assert.match(saida, /Pronto/, saida);
const processos = async () => (await run('pgrep', ['-f', path.join(dirInst, 'conector-pc.mjs')]).then((x) => x.stdout, () => '')).trim().split('\n').filter(Boolean).length;
await espera(async () => (await processos()) === 1);
saida = await sh(path.join(dirInst, 'instalar.sh'), '--remover');
assert.match(saida, /Revogue também o computador/);
assert.equal(await existe(dirInst), false);
assert.equal(await existe(path.join(casa, '.sigo-conector')), false);
await espera(async () => (await processos()) === 0);
assert.ok(await existe(path.join(rede, 'nota.txt')), 'a pasta da pessoa fica como estava');

// 4) Tela: Windows baixa o .cmd pronto; Mac mostra a linha do Terminal.
const entrar = async (page, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonteJs = await (await fetch('/src/config/firebase.js')).text();
        const u = fonteJs.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}${url}`);
};
const tirar = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-instalador-${nome}.png`, fullPage: false }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130' });
    const page = await ctx.newPage();
    await entrar(page, '/Organization?id=org1&tab=laboratorio');
    await page.getByRole('tab', { name: 'Automação' }).click();
    await page.getByRole('tab', { name: 'Meus computadores' }).click();
    await page.locator('#pc-parear').click();
    await page.locator('#pc-baixar-instalador').waitFor({ timeout: 15_000 }).catch(async (e) => { await tirar(page, 'falha'); throw e; });
    await tirar(page, 'windows');
    const [baixado] = await Promise.all([page.waitForEvent('download'), page.locator('#pc-baixar-instalador').click()]);
    assert.equal(baixado.suggestedFilename(), 'Instalar Conector do SIGO.cmd');
    const cmd = await readFile(await baixado.path(), 'utf8');
    const codigoTela = await page.locator('[data-codigo]').getAttribute('data-codigo');
    assert.match(cmd, new RegExp(`-Codigo '${codigoTela}'`));
    assert.match(cmd, /laboratorio\/instalar\.ps1/);
    await page.locator('#pc-so-mac').click();
    await page.locator('#pc-linha-unix').waitFor();
    assert.match(await page.locator('#pc-linha-unix').innerText(), new RegExp(`curl -fsSL .*instalar\\.sh \\| sh -s -- .*--codigo ${codigoTela}`));
    await tirar(page, 'mac');
} finally {
    await browser.close();
}
console.log('E2E Laboratório (instalador do conector): ok');
process.exit(0);
