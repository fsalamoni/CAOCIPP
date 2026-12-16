// Entrada do SIM pelo Conector de PC, de ponta a ponta, contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-conector-sim.mjs"
// (precisa de public/laboratorio/conector-pc.mjs: node tools/conector-pc/build.mjs)
// A tela (simEntrada: pc_pedir/pc_resposta) põe pedidos na fila; o conector roda de verdade (--uma-vez) e abre um
// Chromium de verdade (sem janela, perfil próprio). O "SIM" é um servidor https local SINTÉTICO em sim.teste.gov.br
// (o Chromium resolve o nome para 127.0.0.1 e aceita o certificado de teste), com login por cookie.
// Confere: sem login a resposta pede o login; com login lê a lista (no quadro, como o SIM), a página do PGEA
// e um documento; endereço fora do SIM e computador de outra pessoa são recusados.
import { createRequire } from 'module';
import http from 'node:http';
import https from 'node:https';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, chmod, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const { laboratorioPC } = req('./lib/laboratorio/conectorPC');
const { simEntrada } = req('./lib/registros/simEntrada');
const { hashToken } = req('./lib/laboratorio/automacoes');
const run = promisify(execFile);
const CHROMIUM = process.env.E2E_CHROMIUM || '/opt/pw-browsers/chromium';
const dir = await mkdtemp(path.join(os.tmpdir(), 'conector-sim-'));

// ---- "SIM" sintético (https, certificado de teste)
await run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=sim.teste.gov.br',
    '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')]);
const NUM = '12345.000.001/2026';
const LOGIN = '<html><body><form><input name="u"><input type="password" name="s"></form><a href="/entrar">Entrar</a></body></html>';
const QUADRO = `<html><body><div>Processo eletrônico</div><div>${NUM} — Pedido de parecer sobre tema de exemplo</div>
<div>Promotoria de Justiça de Exemplo</div><div>Grupo: GRUPO EXEMPLO</div></body></html>`;
// Como o SIM real: a página do PGEA traz, escondido, o diálogo de login (campo de senha) para quando a sessão vence.
const PGEA = `<html><body><a id="comandos:lnkSair" href="#">Sair</a><div id="loginPopup" style="display:none"><input type="password" name="loginPopup:senhaUsuario"></div><h1>PGEA ${NUM}</h1><table id="tabView:eventoTable"><tr><td>1</td><td>Registro</td>
<td><a href="/sim-adm/download?docId=7">Ofício</a></td></tr></table></body></html>`;
const pedidosSim = [];
const sim = https.createServer({ key: await readFile(path.join(dir, 'k.pem')), cert: await readFile(path.join(dir, 'c.pem')) }, (rq, rs) => {
    const u = new URL(rq.url, 'https://x');
    pedidosSim.push(`${u.pathname}${u.search}`);
    const html = (t, ct = 'text/html; charset=utf-8') => { rs.writeHead(200, { 'Content-Type': ct }); rs.end(t); };
    if (u.pathname === '/entrar') { rs.writeHead(302, { 'Set-Cookie': 'sessao=ok; Path=/; Secure', Location: '/sim/tarefas/lista.xhtml' }); return rs.end(); }
    if (!/sessao=ok/.test(rq.headers.cookie || '')) return html(LOGIN);
    if (u.pathname === '/sim/tarefas/lista.xhtml') return html('<html><body><h1>Tarefas</h1><iframe id="vueLista" src="/lista-tarefas/"></iframe></body></html>');
    if (u.pathname === '/lista-tarefas/') return html(QUADRO);
    if (u.pathname === '/p.xhtml' && u.searchParams.get('procedimentoId') === NUM) return html(PGEA);
    if (u.pathname === '/sim-adm/download' && u.searchParams.get('docId') === '7') {
        return html(Buffer.from('<html><body><p>Ofício. Solicita orientação sobre o tema de exemplo.</p></body></html>', 'latin1'), 'text/html; charset=iso-8859-1');
    }
    rs.writeHead(404); rs.end();
});
await new Promise((ok) => sim.listen(0, '127.0.0.1', ok));
const SIM = `https://sim.teste.gov.br:${sim.address().port}`;

// ---- ponte HTTP para laboratorioPC
const ponte = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', async () => {
        let resp;
        try { resp = { result: await laboratorioPC.run({ data: JSON.parse(corpo).data }) }; } catch (e) { resp = { error: { message: e.message } }; }
        rs.writeHead(200, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify(resp));
    });
});
await new Promise((ok) => ponte.listen(0, '127.0.0.1', ok));

// ---- dados
await db.doc('platformConfig/featureFlags').set({ flags: {} });
await db.doc('organizations/org1').set({
    name: 'Órgão', stats: {},
    simEntrada: { ativo: true, listaUrl: `${SIM}/sim/tarefas/lista.xhtml`, procedimentoUrl: `${SIM}/p.xhtml?procedimentoId={numero}` },
});
await db.doc('labConfig/org1').set({ automacao: { pc_ligado: true } });
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });
await db.doc('userOrganizations/u2_org1').set({ user_id: 'u2', organization_id: 'org1', role: 'member', active: true, user_name: 'Outra' });
const TOKEN = 'token-de-teste-1234567890';
await db.doc('labDispositivos/pc1').set({ organization_id: 'org1', uid: 'u1', pessoa_nome: 'Admin', nome: 'Gabinete', ativo: true, token_hash: hashToken(TOKEN) });
const tela = (uid, action, extra = {}) => simEntrada.run({ auth: { uid, token: { name: 'X' } }, data: { organizationId: 'org1', action, ...extra } });
const base = `${SIM}/sim/tarefas/lista.xhtml`;

const { computadores } = await tela('u1', 'computadores');
assert.deepEqual(computadores.map((c) => c.id), ['pc1']);
await assert.rejects(tela('u2', 'pc_pedir', { dispositivo: 'pc1', tipo: 'sim_lista', dados: { url: base, base } }), /computadores pareados/);
await assert.rejects(tela('u1', 'pc_pedir', { dispositivo: 'pc1', tipo: 'sim_lista', dados: { url: 'https://outro.gov.br/', base } }), /fora do SIM/);
console.log('ok: computador de outra pessoa e endereço fora do SIM recusados');

// ---- conector
const nav = path.join(dir, 'navegador.sh');
// NO_PROXY: num ambiente com proxy de saída, o nome sintético não pode ir para o proxy.
await writeFile(nav, `#!/bin/sh\nexport NO_PROXY="sim.teste.gov.br,$NO_PROXY" no_proxy="sim.teste.gov.br,$no_proxy"\nexec "${CHROMIUM}" --headless=new --no-sandbox --ignore-certificate-errors "--host-resolver-rules=MAP sim.teste.gov.br 127.0.0.1" "$@"\n`);
await chmod(nav, 0o755);
const cfgPC = path.join(dir, 'cfg.json');
await writeFile(cfgPC, JSON.stringify({ servidor: `http://127.0.0.1:${ponte.address().port}/`, dispositivo: 'pc1', token: TOKEN, nome: 'Gabinete', pastas: [], navegador: nav }));
const CONECTOR = new URL('../public/laboratorio/conector-pc.mjs', import.meta.url).pathname;
const conector = () => run(process.execPath, [CONECTOR, '--uma-vez', '--config', cfgPC], { timeout: 240_000 }).then((x) => x.stdout + x.stderr, (x) => `${x.stdout}${x.stderr}[saiu ${x.code}]`);
const resposta = async (pedido) => {
    const r = await tela('u1', 'pc_resposta', { pedido });
    assert.ok(r.pronto, JSON.stringify(r));
    return r.resposta;
};

try {
    // 1) Sem login: a resposta pede o login na janela do conector.
    let { pedido } = await tela('u1', 'pc_pedir', { dispositivo: 'pc1', tipo: 'sim_lista', dados: { url: base, base } });
    assert.equal((await tela('u1', 'pc_resposta', { pedido })).pronto, false, 'ainda na fila');
    let saida = await conector();
    let r = await resposta(pedido);
    assert.equal(r.problema, 'login', saida);
    assert.equal((await tela('u1', 'pc_resposta', { pedido })).sumiu, true, 'apagado na entrega');
    console.log('ok: sem login, pede o login');

    // 2) A "pessoa" entra no SIM na janela aberta pelo conector.
    const porta = Number((await readFile(path.join(dir, 'navegador-eproc', 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
    const alvo = (await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json()).find((t) => t.type === 'page' && t.url.startsWith(SIM));
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url: `${SIM}/entrar` } }));
    await new Promise((ok) => setTimeout(ok, 1500));
    ws.close();

    // 3) Com login: lista (no quadro), página do PGEA e documento.
    const ids = [];
    for (const [tipo, dados] of [
        ['sim_lista', { url: base, base }],
        ['sim_pagina', { url: `${SIM}/p.xhtml?procedimentoId=${NUM}`, base }],
        ['sim_baixar', { href: `${SIM}/sim-adm/download?docId=7`, base, maxPaginas: 5 }],
        ['sim_manter', { url: base, base }],
    ]) ids.push((await tela('u1', 'pc_pedir', { dispositivo: 'pc1', tipo, dados })).pedido);
    saida = await conector();
    r = await resposta(ids[0]);
    assert.match(r.texto || '', /12345\.000\.001\/2026/, `${JSON.stringify(r)}\n${saida}`);
    r = await resposta(ids[1]);
    assert.match(r.html || '', /eventoTable/, JSON.stringify(r).slice(0, 300));
    assert.ok(!r.problema, 'o diálogo de login escondido não conta como "sem login"');
    r = await resposta(ids[2]);
    assert.match(r.texto || '', /Ofício\. Solicita orientação/, 'ISO-8859-1 decodificado');
    assert.deepEqual(await resposta(ids[3]), { ok: true }, 'sessão mantida');
    console.log('ok: lista, página e documento lidos pelo conector');
} finally {
    await run('pkill', ['-f', path.join(dir, 'navegador-eproc')]).catch(() => undefined);
    sim.close(); ponte.close();
}
process.exit(0);
