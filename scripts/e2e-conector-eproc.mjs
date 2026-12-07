// Fechamento do mês pelo Conector de PC, de ponta a ponta, contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-conector-eproc.mjs"
// (precisa de public/laboratorio/conector-pc.mjs: node tools/conector-pc/build.mjs)
// O conector roda de verdade (--uma-vez) e abre um Chromium de verdade (sem janela, perfil próprio). O "eproc" é um
// servidor local SINTÉTICO com login por cookie; a porta do SIGO (laboratorioPC) é servida por uma ponte HTTP local
// que chama a função. Confere: sem login nada é reservado; com login, lê o processo pela pesquisa rápida, segue a
// página que embrulha o documento, decodifica ISO-8859-1, recusa a página de outro processo (leitura fantasma) e
// devolve a proposta, que o servidor valida; leitura de outro computador é recusada.
import { createRequire } from 'module';
import http from 'node:http';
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
const { jurisFechamento } = req('./lib/juris/fechamento');
const { hashToken } = req('./lib/laboratorio/automacoes');
const run = promisify(execFile);
const CHROMIUM = process.env.E2E_CHROMIUM || '/opt/pw-browsers/chromium';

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
const pedidosEproc = [];
const eproc = http.createServer((rq, rs) => {
    const u = new URL(rq.url, 'http://x');
    const logado = /sessao=ok/.test(rq.headers.cookie || '');
    pedidosEproc.push(`${u.pathname}${u.search}`);
    const html = (t, extra = {}) => { rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...extra }); rs.end(t); };
    if (u.pathname === '/entrar') { rs.writeHead(302, { 'Set-Cookie': 'sessao=ok; Path=/', Location: '/' }); return rs.end(); }
    if (!logado) return html('<html><body><h1>Login</h1><a href="/entrar">Entrar</a></body></html>');
    if (u.pathname === '/') return html(`<html><body>${form}<p>Painel</p></body></html>`);
    if (u.pathname === '/pesquisa') {
        if (u.searchParams.get('n') === NUM_A) return html(PROC_A);
        return html(`<html><body>${form}<p>Nenhum processo encontrado.</p></body></html>`);
    }
    if (u.pathname === '/doc' && u.searchParams.get('d') === 'ata') {
        rs.writeHead(200, { 'Content-Type': 'text/html; charset=iso-8859-1' });
        return rs.end(Buffer.from(ATA, 'latin1'));
    }
    if (u.pathname === '/doc' && u.searchParams.get('d') === 'sent') return html('<html><body><iframe src="/arquivo?d=sent&amp;v=1"></iframe></body></html>');
    if (u.pathname === '/arquivo') return html('<html><body><p>SENTENÇA. Ante o exposto, CONDENO o réu às penas do art. 121, § 2º, II.</p></body></html>');
    if (u.pathname === '/doc' && u.searchParams.get('d') === 'den') return html('<html><body><p>O MINISTÉRIO PÚBLICO oferece DENÚNCIA: após discussão em um bar, matou a vítima (art. 121 do CP).</p></body></html>');
    rs.writeHead(404); rs.end();
});
await new Promise((ok) => eproc.listen(0, '127.0.0.1', ok));
const EPROC = `http://127.0.0.1:${eproc.address().port}/`;

// ---- ponte HTTP para laboratorioPC (o endereço do eproc vira o do servidor sintético)
const ponte = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', async () => {
        let resp;
        try {
            const result = await laboratorioPC.run({ data: JSON.parse(corpo).data });
            if (result?.leitor) result.leitor.eprocUrl = EPROC;
            resp = { result };
        } catch (e) { resp = { error: { message: e.message } }; }
        rs.writeHead(200, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify(resp));
    });
});
await new Promise((ok) => ponte.listen(0, '127.0.0.1', ok));

// ---- dados
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, laboratorio_enabled: true, automacoes_tribunal_enabled: true } });
await db.doc('platformConfig/laboratorio').set({ orgaos_modo: 'todos' });
await db.doc('organizations/org1').set({ name: 'Órgão', stats: {}, laboratorio: { ativo: true }, jurimetriaSettings: { fechamento: { ativo: true, intervaloSegundos: 3 } } });
await db.doc('labConfig/org1').set({ automacao: { pc_ligado: true } });
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });
const TOKEN = 'token-de-teste-1234567890';
await db.doc('labDispositivos/pc1').set({ organization_id: 'org1', uid: 'u1', pessoa_nome: 'Admin', nome: 'Gabinete', ativo: true, token_hash: hashToken(TOKEN) });
await db.doc('labDispositivos/pc2').set({ organization_id: 'org1', uid: 'u1', pessoa_nome: 'Admin', nome: 'Outro', ativo: true, token_hash: hashToken('outro-token-0987654321') });
for (const [id, num, data] of [['a', NUM_A, '2026-12-15'], ['b', NUM_B, '2026-12-16']]) {
    await db.doc(`juris/${id}`).set({ id, organization_id: 'org1', numero_processo: num, numero_processo_norm: num.replace(/\D/g, ''), data_juri: data, realizacao: 'pendente' });
}
const u1 = { uid: 'u1', token: { name: 'Admin' } };
const { execucaoId } = await jurisFechamento.run({ auth: u1, data: { organizationId: 'org1', action: 'criar', mes: '2026-12', modo: 'pc', dispositivo: 'pc1' } });
const itens = async () => Object.fromEntries((await db.collection(`tribunalExecucoes/${execucaoId}/itens`).get()).docs.map((d) => [d.id, d.data()]));

// Outro computador não pega esta leitura.
await assert.rejects(laboratorioPC.run({ data: { action: 'tribunal_proximo', dispositivo: 'pc2', token: 'outro-token-0987654321', execucao: execucaoId } }), /não é deste computador/);

// ---- conector
const dir = await mkdtemp(path.join(os.tmpdir(), 'conector-eproc-'));
const nav = path.join(dir, 'navegador.sh');
await writeFile(nav, `#!/bin/sh\nexec "${CHROMIUM}" --headless=new --no-sandbox "$@"\n`);
await chmod(nav, 0o755);
const cfgPC = path.join(dir, 'cfg.json');
await writeFile(cfgPC, JSON.stringify({ servidor: `http://127.0.0.1:${ponte.address().port}/`, dispositivo: 'pc1', token: TOKEN, nome: 'Gabinete', pastas: [], navegador: nav }));
const CONECTOR = new URL('../public/laboratorio/conector-pc.mjs', import.meta.url).pathname;
const conector = () => run(process.execPath, [CONECTOR, '--uma-vez', '--config', cfgPC], { timeout: 180_000 }).then((x) => x.stdout + x.stderr, (x) => `${x.stdout}${x.stderr}[saiu ${x.code}]`);

try {
    // 1) Sem login: avisa e não reserva nada.
    let saida = await conector();
    assert.match(saida, /entre no eproc na janela/, saida);
    assert.deepEqual(Object.values(await itens()).map((i) => i.situacao), ['na_fila', 'na_fila']);
    console.log('ok: sem login no eproc, nada é reservado');

    // 2) A "pessoa" entra no eproc na janela aberta pelo conector.
    const porta = Number((await readFile(path.join(dir, 'navegador-eproc', 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
    const alvo = (await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url: `${EPROC}entrar` } }));
    await new Promise((ok) => setTimeout(ok, 1500));
    ws.close();

    // 3) Com login: lê os dois (um certo, um que a pesquisa não acha).
    saida = await conector();
    const x = await itens();
    assert.equal(x.a.situacao, 'lido', saida);
    assert.equal(x.a.proposta.campos.promotor.valor, 'João da Silva', 'ISO-8859-1 decodificado');
    assert.equal(x.a.proposta.campos.resultado.valor, 'PROCEDÊNCIA');
    assert.equal(x.a.proposta.campos.horario.valor, '18h45');
    assert.equal(x.a.proposta.campos.tipo.valor, 'FC');
    assert.match(x.a.proposta.campos.resultado.trecho || x.a.proposta.campos.promotor.trecho, /\S/);
    assert.equal(x.b.situacao, 'erro');
    assert.match(x.b.erro, /não é a deste processo/);
    assert.ok(pedidosEproc.includes('/arquivo?d=sent&v=1'), 'seguiu a página que embrulha o documento');
    assert.ok(!pedidosEproc.some((p) => /pron/.test(p)));
    assert.equal((await db.doc(`tribunalExecucoes/${execucaoId}`).get()).data().situacao, 'concluida');
    console.log('ok: leitura pelo conector (pesquisa rápida, documentos, leitura fantasma recusada)');
} finally {
    await run('pkill', ['-f', path.join(dir, 'navegador-eproc')]).catch(() => undefined);
    eproc.close(); ponte.close();
}
process.exit(0);
