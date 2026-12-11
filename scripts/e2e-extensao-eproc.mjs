// Fechamento do mês pelo modo EXTENSÃO, de ponta a ponta, contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-extensao-eproc.mjs"
// A extensão (tools/extensao-eproc, montada com --dev) roda de verdade num Chromium de verdade (sem janela).
// A "tela do SIGO" é uma página local que usa o src/lib/extensaoEproc.js de verdade; o servidor é a função
// jurisFechamento de verdade (o endereço do eproc vira o do servidor sintético). O "eproc" é SINTÉTICO, com
// login por cookie e a sentença em PDF. Confere: sem login nada é reservado e a extensão abre o eproc; com
// login lê pela pesquisa rápida, decodifica ISO-8859-1, tira o texto do PDF no documento fora da tela, recusa
// a página de outro processo; a outra pessoa não conduz a leitura; outra página não fala com a extensão.
import { createRequire } from 'module';
import http from 'node:http';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { jsPDF } from 'jspdf';
const { chromium } = createRequire(import.meta.url)('playwright');
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const { jurisFechamento } = req('./lib/juris/fechamento');
const run = promisify(execFile);

// ---- "eproc" sintético
const NUM_A = '5000001-11.2025.8.21.0001';
const NUM_B = '5000002-22.2025.8.21.0001';
const form = '<form action="/pesquisa" method="get"><input id="txtNumProcessoPesquisaRapida" name="n"></form>';
const PROC_A = `<html><body>${form}<h1>Processo ${NUM_A}</h1><table id="tblEventos">
<tr><td>12</td><td>15/12/2026 19:05</td><td>Juntada de ata</td><td><a class="infraLinkDocumento" href="/doc?d=ata">ATAJURI1</a></td></tr>
<tr><td>11</td><td>15/12/2026 19:00</td><td>Julgado procedente</td><td><a class="infraLinkDocumento" href="/doc?d=sent">SENT1</a></td></tr>
<tr><td>10</td><td>15/12/2026 18:50</td><td>Sess&atilde;o do Tribunal do J&uacute;ri realizada</td><td></td></tr>
<tr><td>1</td><td>05/01/2025 09:00</td><td>Distribu&iacute;do</td><td><a class="infraLinkDocumento" href="/doc?d=den">DENUNCIA1</a></td></tr></table></body></html>`;
const ATA = '<html><body><p>4. PREGÃO</p><p>Feito o pregão, compareceram: o Promotor de Justiça JOÃO DA SILVA, o réu.</p><p>8. DEBATES</p><p>MINISTÉRIO PÚBLICO: postulou a condenação do réu.</p><p>9. INCIDENTES</p><p>Não houve.</p><p>Encerrada a sessão às 18h45.</p></body></html>';
const pdf = new jsPDF();
pdf.text(pdf.splitTextToSize('SENTENÇA. Ante o exposto, CONDENO o réu às penas do art. 121, § 2º, II.', 180), 10, 20);
const SENTENCA_PDF = Buffer.from(pdf.output('arraybuffer'));
const pedidosEproc = [];
const eproc = http.createServer((rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    const logado = /sessao=ok/.test(rq.headers.cookie || '');
    pedidosEproc.push(`${u.pathname}${u.search}`);
    const html = (t) => { rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); rs.end(t); };
    if (u.pathname === '/favicon.ico') { rs.writeHead(404); return rs.end(); }
    if (u.pathname === '/entrar') { rs.writeHead(302, { 'Set-Cookie': 'sessao=ok; Path=/', Location: '/' }); return rs.end(); }
    if (!logado) return html('<html><body><h1>Login</h1><a href="/entrar">Entrar</a></body></html>');
    if (u.pathname === '/') return html(`<html><body>${form}<p>Painel</p></body></html>`);
    if (u.pathname === '/pesquisa') return html(u.searchParams.get('n') === NUM_A ? PROC_A : `<html><body>${form}<p>Nenhum processo encontrado.</p></body></html>`);
    if (u.pathname === '/doc' && u.searchParams.get('d') === 'ata') {
        rs.writeHead(200, { 'Content-Type': 'text/html; charset=iso-8859-1' });
        return rs.end(Buffer.from(ATA, 'latin1'));
    }
    if (u.pathname === '/doc' && u.searchParams.get('d') === 'sent') { rs.writeHead(200, { 'Content-Type': 'application/pdf' }); return rs.end(SENTENCA_PDF); }
    if (u.pathname === '/doc' && u.searchParams.get('d') === 'den') return html('<html><body><p>O MINISTÉRIO PÚBLICO oferece DENÚNCIA: após discussão em um bar, matou a vítima (art. 121 do CP).</p></body></html>');
    rs.writeHead(404); rs.end();
});
await new Promise((ok) => eproc.listen(0, '127.0.0.1', ok));
const EPROC = `http://127.0.0.1:${eproc.address().port}/`;

// ---- "tela do SIGO": serve a lib de verdade
const LIB = await readFile(new URL('../src/lib/extensaoEproc.js', import.meta.url));
const sigo = http.createServer((rq, rs) => {
    if (rq.url === '/lib.js') { rs.writeHead(200, { 'Content-Type': 'text/javascript' }); return rs.end(LIB); }
    rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    rs.end('<!doctype html><title>SIGO</title><script type="module">import * as lib from "/lib.js"; window.lib = lib;</script>');
});
await new Promise((ok) => sigo.listen(0, '127.0.0.1', ok));
const SIGO = `http://127.0.0.1:${sigo.address().port}/`;

// ---- dados
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, automacoes_tribunal_enabled: true } });
await db.doc('organizations/org1').set({ name: 'Órgão', stats: {}, jurimetriaSettings: { fechamento: { ativo: true, intervaloSegundos: 3, modos: { pc: false, extensao: true } } } });
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });
await db.doc('userOrganizations/u2_org1').set({ user_id: 'u2', organization_id: 'org1', role: 'creator', active: true, user_name: 'Outra' });
for (const [id, num, data] of [['a', NUM_A, '2026-12-15'], ['b', NUM_B, '2026-12-16']]) {
    await db.doc(`juris/${id}`).set({ id, organization_id: 'org1', numero_processo: num, numero_processo_norm: num.replace(/\D/g, ''), data_juri: data, realizacao: 'pendente' });
}
const chamar = (uid, data) => jurisFechamento.run({ auth: { uid, token: { name: uid } }, data: { organizationId: 'org1', ...data } });
const { execucaoId } = await chamar('u1', { action: 'criar', mes: '2026-12', modo: 'extensao' });
const itens = async () => Object.fromEntries((await db.collection(`tribunalExecucoes/${execucaoId}/itens`).get()).docs.map((d) => [d.id, d.data()]));
await assert.rejects(chamar('u2', { action: 'proximo', execucaoId }), /Só quem iniciou/);
console.log('ok: só quem iniciou conduz a leitura pela extensão');

// ---- extensão (montagem de teste) num Chromium de verdade
const dir = await mkdtemp(path.join(os.tmpdir(), 'extensao-eproc-'));
const ext = path.join(dir, 'ext');
await run(process.execPath, [new URL('../tools/extensao-eproc/build.mjs', import.meta.url).pathname, '--dev', ext]);
const ctx = await chromium.launchPersistentContext(path.join(dir, 'perfil'), {
    channel: 'chromium', headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
try {
    const avisos = [];
    await ctx.exposeBinding('servidor', async (_s, action, extra) => {
        const r = await chamar('u1', { action, execucaoId, ...extra });
        if (r?.leitor) r.leitor.eprocUrl = EPROC;
        return r;
    });
    await ctx.exposeBinding('avisar', (_s, texto, tipo) => { avisos.push([tipo, texto]); });
    let fim = false;
    await ctx.exposeBinding('fim', () => fim);
    const pagina = await ctx.newPage();
    await pagina.goto(SIGO);
    await pagina.waitForFunction(() => window.lib);
    const manifesto = JSON.parse(await readFile(new URL('../tools/extensao-eproc/manifest.json', import.meta.url), 'utf8'));
    assert.equal((await pagina.evaluate(() => window.lib.pedirExtensao('versao'))).versao, manifesto.version);
    console.log('ok: a tela do SIGO fala com a extensão');

    const lendo = pagina.evaluate(() => window.lib.lerPelaExtensao({
        servidor: (a, e) => window.servidor(a, e),
        pedir: window.lib.pedirExtensao,
        avisar: (t, k) => window.avisar(t, k),
        deveParar: () => window.__parar === true,
        esperar: (ms) => new Promise((ok) => setTimeout(ok, Math.min(ms, 1500))),
    }));

    // 1) Sem aba do eproc: a extensão abre uma; sem login, nada é reservado.
    const abaEproc = await ctx.waitForEvent('page', { predicate: (p) => p.url().startsWith(EPROC), timeout: 20_000 });
    await new Promise((ok) => setTimeout(ok, 3000));
    assert.ok(avisos.some(([k, t]) => k === 'problema' && /login/.test(t)), JSON.stringify(avisos));
    assert.deepEqual(Object.values(await itens()).map((i) => i.situacao), ['na_fila', 'na_fila']);
    console.log('ok: sem login no eproc, nada é reservado (a extensão abriu o eproc)');

    // 2) A "pessoa" entra no eproc nessa aba; a leitura anda sozinha.
    await abaEproc.goto(`${EPROC}entrar`);
    for (let i = 0; i < 120 && (await db.doc(`tribunalExecucoes/${execucaoId}`).get()).data().situacao !== 'concluida'; i++) {
        await new Promise((ok) => setTimeout(ok, 1000));
    }
    fim = true;
    await pagina.evaluate(() => { window.__parar = true; });
    assert.equal(await lendo, 'parado');
    const x = await itens();
    assert.equal(x.a.situacao, 'lido', JSON.stringify(avisos.slice(-5)));
    assert.equal(x.a.proposta.campos.promotor.valor, 'João da Silva', 'ISO-8859-1 decodificado');
    assert.equal(x.a.proposta.campos.resultado.valor, 'PROCEDÊNCIA', 'texto do PDF lido no documento fora da tela');
    assert.match(x.a.proposta.campos.resultado.trecho, /CONDENO/);
    assert.equal(x.a.proposta.campos.horario.valor, '18h45');
    assert.equal(x.a.proposta.campos.tipo.valor, 'FC');
    assert.equal(x.b.situacao, 'erro');
    assert.match(x.b.erro, /não é a deste processo/);
    assert.ok(pedidosEproc.includes('/doc?d=sent'));
    console.log('ok: leitura pela extensão (pesquisa rápida, ISO-8859-1, PDF, leitura fantasma recusada)');

    // 3) Página de outra origem (a montagem de teste só aceita o SIGO em 127.0.0.1) não fala com a extensão.
    const outra = await ctx.newPage();
    await outra.goto(SIGO.replace('127.0.0.1', 'localhost'));
    const resposta = await outra.evaluate(() => new Promise((ok) => {
        addEventListener('message', (ev) => { if (ev.data?.sigoEproc === 'resposta') ok('respondeu'); });
        postMessage({ sigoEproc: 'pedido', id: 'x', tipo: 'versao' }, location.origin);
        setTimeout(() => ok('calada'), 2000);
    }));
    assert.equal(resposta, 'calada');
    console.log('ok: fora do SIGO a extensão não responde');
} finally {
    await ctx.close();
    eproc.close();
    sigo.close();
}
console.log('e2e-extensao-eproc: tudo certo');
process.exit(0);
