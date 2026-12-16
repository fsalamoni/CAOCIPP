// Entrada do SIM pela EXTENSÃO, num Chromium de verdade (sem emulador):  node scripts/e2e-extensao-sim.mjs
// A extensão (tools/extensao-eproc, montada com --dev, que aceita http em 127.0.0.1) roda de verdade; a "tela do
// SIGO" é uma página local que usa o src/lib/extensaoEproc.js de verdade. O "SIM" é SINTÉTICO, com login por cookie
// e, como o real, um diálogo de login ESCONDIDO na página do PGEA. Confere: sem login a extensão pede o login; com
// login lê a lista no quadro, a página do PGEA (o diálogo escondido não vira "o login caiu"), o documento em
// ISO-8859-1 e mantém a sessão (sim_manter); depois de sair do SIM, sim_manter avisa que o login caiu.
import { createRequire } from 'module';
import http from 'node:http';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const run = promisify(execFile);

// ---- "SIM" sintético
const NUM = '12345.000.001/2026';
const LOGIN = '<html><body><form><input name="u"><input type="password" name="s"></form><a href="/entrar">Entrar</a></body></html>';
const SAIR = '<a id="comandos:lnkSair" href="/sair">Sair</a>';
const POPUP = '<div id="loginPopup" style="display:none"><input type="password" name="loginPopup:senhaUsuario"></div>';
const pedidosSim = [];
const sim = http.createServer((rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    pedidosSim.push(u.pathname);
    const html = (t, ct = 'text/html; charset=utf-8') => { rs.writeHead(200, { 'Content-Type': ct }); rs.end(t); };
    if (u.pathname === '/entrar') { rs.writeHead(302, { 'Set-Cookie': 'sessao=ok; Path=/', Location: '/sim/tarefas/lista.xhtml' }); return rs.end(); }
    if (u.pathname === '/sair') { rs.writeHead(302, { 'Set-Cookie': 'sessao=; Path=/; Max-Age=0', Location: '/sim/tarefas/lista.xhtml' }); return rs.end(); }
    if (!/sessao=ok/.test(rq.headers.cookie || '')) return html(LOGIN);
    if (u.pathname === '/sim/tarefas/lista.xhtml') return html(`<html><body>${SAIR}${POPUP}<h1>Tarefas</h1><iframe id="vueLista" src="/lista-tarefas/"></iframe></body></html>`);
    if (u.pathname === '/lista-tarefas/') return html(`<html><body><div>${NUM} — Pedido de parecer de exemplo</div><div>Grupo: GRUPO EXEMPLO</div></body></html>`);
    if (u.pathname === '/p.xhtml') return html(`<html><body>${SAIR}${POPUP}<h1>PGEA ${NUM}</h1><table id="tabView:eventoTable"><tr><td><a href="/sim-adm/download?docId=7">Registro</a></td></tr></table></body></html>`);
    if (u.pathname === '/sim-adm/download') return html(Buffer.from('<html><body><p>Ofício. Solicita orientação.</p></body></html>', 'latin1'), 'text/html; charset=iso-8859-1');
    rs.writeHead(404); rs.end();
});
await new Promise((ok) => sim.listen(0, '127.0.0.1', ok));
const SIM = `http://127.0.0.1:${sim.address().port}`;
const base = `${SIM}/sim/tarefas/lista.xhtml`;

// ---- "tela do SIGO"
const LIB = await readFile(new URL('../src/lib/extensaoEproc.js', import.meta.url));
const sigo = http.createServer((rq, rs) => {
    if (rq.url === '/lib.js') { rs.writeHead(200, { 'Content-Type': 'text/javascript' }); return rs.end(LIB); }
    rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    rs.end('<!doctype html><title>SIGO</title><script type="module">import * as lib from "/lib.js"; window.lib = lib;</script>');
});
await new Promise((ok) => sigo.listen(0, '127.0.0.1', ok));

const dir = await mkdtemp(path.join(os.tmpdir(), 'extensao-sim-'));
const ext = path.join(dir, 'ext');
await run(process.execPath, [new URL('../tools/extensao-eproc/build.mjs', import.meta.url).pathname, '--dev', ext]);
const ctx = await chromium.launchPersistentContext(path.join(dir, 'perfil'), {
    channel: 'chromium', headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
try {
    const pagina = await ctx.newPage();
    await pagina.goto(`http://127.0.0.1:${sigo.address().port}/`);
    await pagina.waitForFunction(() => window.lib);
    const pedir = (tipo, dados) => pagina.evaluate(([t, d]) => window.lib.pedirExtensao(t, d, 240_000), [tipo, dados]);

    // 1) Sem login: pede o login (e a extensão abre a aba do SIM).
    let r = await pedir('sim_lista', { url: base, base });
    assert.equal(r.problema, 'login', JSON.stringify(r));
    console.log('ok: sem login, pede o login');

    // 2) A "pessoa" entra no SIM na aba que a extensão abriu.
    const aba = ctx.pages().find((p) => p.url().startsWith(SIM));
    await aba.goto(`${SIM}/entrar`);

    r = await pedir('sim_lista', { url: base, base });
    assert.match(r.texto || '', /12345\.000\.001\/2026/, JSON.stringify(r).slice(0, 300));
    r = await pedir('sim_pagina', { url: `${SIM}/p.xhtml?procedimentoId=${NUM}`, base });
    assert.ok(!r.problema, `o diálogo de login escondido não é "sem login": ${JSON.stringify(r).slice(0, 200)}`);
    assert.match(r.html || '', /eventoTable/);
    r = await pedir('sim_baixar', { href: `${SIM}/sim-adm/download?docId=7`, base, maxPaginas: 5 });
    assert.match(r.texto || '', /Ofício\. Solicita orientação/, 'ISO-8859-1 decodificado');
    assert.deepEqual(await pedir('sim_manter', { url: base, base }), { ok: true });
    // Mais leituras seguidas: a sessão continua (antes, cada PGEA dizia que o login tinha caído).
    for (let i = 0; i < 3; i++) assert.ok(!(await pedir('sim_pagina', { url: `${SIM}/p.xhtml?procedimentoId=${NUM}`, base })).problema);
    console.log('ok: lista, PGEA (com o login escondido), documento e sessão mantida');

    // 3) Sessão encerrada no SIM: manter avisa.
    await aba.goto(`${SIM}/sair`);
    r = await pedir('sim_manter', { url: base, base });
    assert.equal(r.problema, 'login', JSON.stringify(r));
    console.log('ok: sessão encerrada, manter avisa que o login caiu');
} finally {
    await ctx.close();
    sim.close(); sigo.close();
}
process.exit(0);
