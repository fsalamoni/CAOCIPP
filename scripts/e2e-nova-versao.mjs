// E2E do aviso de versão nova, sobre o build de produção (sem emuladores):
//   npm run build && node scripts/e2e-nova-versao.mjs        (ou E2E_DIST=<pasta do build>)
// Serve a pasta do build, abre a tela, troca o /versao.json como se houvesse um deploy novo e volta à aba:
// o aviso "Há uma versão nova do SIGO" aparece uma vez, com "Atualizar"; sem troca, nada aparece.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');

const DIST = path.resolve(process.env.E2E_DIST || 'dist');
const SHOTS = process.env.E2E_SHOTS || '/tmp';
let versao = JSON.parse(fs.readFileSync(path.join(DIST, 'versao.json'), 'utf8')).versao;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const servidor = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/versao.json') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ versao })); }
    let arq = path.join(DIST, p);
    if (!arq.startsWith(DIST) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) arq = path.join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': TIPOS[path.extname(arq)] || 'application/octet-stream' });
    fs.createReadStream(arq).pipe(res);
}).listen(0);
const SITE = `http://127.0.0.1:${servidor.address().port}`;

const browser = await chromium.launch();
try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.waitForTimeout(2000);
    const voltarAAba = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await voltarAAba();
    await page.waitForTimeout(1000);
    assert.equal(await page.getByText('Há uma versão nova do SIGO').count(), 0, 'sem deploy novo, sem aviso');
    console.log('ok 1: mesma versão no ar, nenhum aviso');

    versao = `${versao}-novo`;
    await voltarAAba();
    await page.getByText('Há uma versão nova do SIGO').waitFor({ timeout: 10000 });
    await voltarAAba();
    await page.waitForTimeout(1000);
    assert.equal(await page.getByText('Há uma versão nova do SIGO').count(), 1, 'avisa uma vez só');
    await page.screenshot({ path: `${SHOTS}/nova-versao.png` });
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Atualizar' }).click()]);
    console.log('ok 2: deploy novo gera um aviso só, e "Atualizar" recarrega a página');
} finally {
    await browser.close();
    servidor.close();
}
process.exit(0);
