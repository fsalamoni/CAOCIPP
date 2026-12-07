// Busca de novos júris na pauta pública do eproc, contra o emulador e um eproc FALSO local:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-eproc-juris.mjs"
// As funções rodam aqui no próprio processo, com `.run()`. O eproc falso imita o real: o GET abre
// a sessão (cookie) e mostra o formulário; o POST devolve a tabela da competência pedida.
// Confere: os campos enviados (como o navegador), o filtro pelo evento, a junção das competências
// sem repetição, a passagem pela importação (prévia e gravação como Pendente, com data, horário e
// comarca), a data mais recente prevalecendo, a página salva enviada em windows-1252, e as recusas
// (não membro, intervalo acima de 365 dias, eproc fora do ar, busca desligada).
import { createRequire } from 'module';
import http from 'node:http';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.GCLOUD_PROJECT = 'demo-sigo';
process.env.FUNCTIONS_EMULATOR = 'true';
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const { buscarJurisEproc } = req('./lib/juris/eproc');
const { importJurisFromExcel } = req('./lib/import/fromExcelJuris');
const db = admin.firestore();
const auth = { uid: 'u1', token: { name: 'Admin' } };
const call = (fn, data, a = auth) => fn.run({ auth: a, data: { organizationId: 'org1', ...data } });
const erro = async (p) => { try { await p; } catch (e) { return e.message; } throw new Error('devia falhar'); };

// ---------------------------------------------------------------- eproc falso
const linha = (data, hora, numero, comarca, evento) => `<tr class="infraTrEscura" id="${numero.replace(/\D/g, '')}"><td align="center"><span>${data}</span> <span>${hora}</span></td><td><a href="#"><span>${numero}</span></a><br><span>Classe: </span>A&Ccedil;&Atilde;O PENAL<br><span>R&eacute;u: </span>FULANO</td><td>Ju&iacute;zo da Vara Judicial da Comarca de ${comarca}<br>J&uacute;ri</td><td><span>Sala: </span>Sal&atilde;o</td><td><span>Evento: </span>${evento}<br><span>Observa&ccedil;&atilde;o: </span></td><td>DESIGNADA</td><td>E-Proc</td></tr>`;
const formulario = (comp = '') => `<form id="frmRelatorioAudiencia" method="post" action="/eproc"><input type="hidden" name="hdnInfraTipoPagina" value="1"><select name="selConsultarPor"><option selected="selected" value="1">Intervalo</option></select><input name="txtDataInicio" type="text"><input name="txtDataTermino" type="text"><select name="selCompetencia"><option value="">---</option><option ${comp === '902' ? 'selected="selected" ' : ''}value="902">902 - J&uacute;ri</option><option ${comp === '908' ? 'selected="selected" ' : ''}value="908">908 - J&uacute;ri - Feminic&iacute;dio</option></select></form>`;
const pagina = (comp, linhas) => `<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"></head><body>${formulario(comp)}<table id="tblAudienciasEproc"><thead><tr><th>Data/Hora</th><th>Processo</th><th>Ju&iacute;zo/Compet&ecirc;ncia</th><th>Sala</th><th>Evento/Observa&ccedil;&atilde;o</th><th>Status</th><th>Sistema</th></tr></thead><tbody>${linhas.join('')}</tbody></table></body></html>`;
const PAUTA = {
    902: [
        linha('15/12/2026', '09:00', '5000001-11.2025.8.21.0001', 'Porto Alegre', 'Sess&atilde;o do Tribunal do Juri designada'),
        linha('16/12/2026', '13:30', '5000002-22.2025.8.21.0148', 'Ronda Alta', 'Sess&atilde;o do Tribunal do J&uacute;ri designada'),
        linha('17/12/2026', '14:00', '5000003-33.2025.8.21.0001', 'Porto Alegre', 'Audi&ecirc;ncia de instru&ccedil;&atilde;o designada'),
    ],
    908: [
        linha('18/12/2026', '10:15', '5000004-44.2025.8.21.0027', 'Santa Maria', 'Sess&atilde;o do Tribunal do Juri designada'),
        // O mesmo júri nas duas competências: entra uma vez só.
        linha('15/12/2026', '09:00', '5000001-11.2025.8.21.0001', 'Porto Alegre', 'Sess&atilde;o do Tribunal do Juri designada'),
    ],
};
let modo = 'normal';
const pedidos = [];
const servidor = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
        pedidos.push({ metodo: rq.method, cookie: rq.headers.cookie || '', corpo, agente: rq.headers['user-agent'] });
        const enviar = (html, extra = {}) => {
            rs.writeHead(200, { 'Content-Type': 'text/html; charset=ISO-8859-1', ...extra });
            rs.end(Buffer.from(html, 'latin1'));
        };
        if (modo === 'fora') return enviar('<html><body>O sistema eproc encontra-se indispon&iacute;vel para atualiza&ccedil;&atilde;o.</body></html>');
        if (rq.method === 'GET') return enviar(`<html><body>${formulario('')}</body></html>`, { 'Set-Cookie': 'TJRS_Eproc_sessao=abc123; path=/; HttpOnly' });
        const p = new URLSearchParams(corpo);
        const comp = p.get('selCompetencia');
        return enviar(pagina(comp, PAUTA[comp] || []));
    });
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
process.env.EPROC_URL_TESTE = `http://127.0.0.1:${servidor.address().port}/eproc`;

// -------------------------------------------------------------------- cenário
await db.doc('organizations/org1').set({ name: 'Órgão', stats: {} });
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });
// Já cadastrado com data mais antiga: a pauta traz a data nova.
await db.doc('juris/antigo').set({
    id: 'antigo', organization_id: 'org1', numero_processo: '5000004-44.2025.8.21.0027',
    numero_processo_norm: '50000044420258210027', data_juri: '2026-10-01', realizacao: 'redesignado',
    comarca: 'Santa Maria (0027)', created_by: 'u1',
});

try {
    // 1) Busca: dois POSTs (902 e 908), com cookie, datas no formato do eproc e o formulário inteiro.
    const r = await call(buscarJurisEproc, { dataInicio: '2026-12-01', dataFim: '2027-01-06' });
    const posts = pedidos.filter((p) => p.metodo === 'POST');
    assert.equal(posts.length, 2);
    for (const [i, comp] of ['902', '908'].entries()) {
        const p = new URLSearchParams(posts[i].corpo);
        assert.equal(p.get('selCompetencia'), comp);
        assert.equal(p.get('selConsultarPor'), '1');
        assert.equal(p.get('txtDataInicio'), '01/12/2026');
        assert.equal(p.get('txtDataTermino'), '06/01/2027');
        assert.equal(p.get('hdnInfraTipoPagina'), '1');
        assert.equal(posts[i].cookie, 'TJRS_Eproc_sessao=abc123');
        assert.match(posts[i].agente, /^SIGO-Jurimetria/);
    }
    assert.deepEqual(r.resumo, [
        { codigo: '902', rotulo: 'Júri', registros: 3, sessoes: 2 },
        { codigo: '908', rotulo: 'Júri - Feminicídio', registros: 2, sessoes: 2 },
    ]);
    assert.equal(r.linhas.length, 3, 'sessões sem repetição');
    assert.deepEqual(r.linhas[1], {
        'Número do processo': '5000002-22.2025.8.21.0148', 'Data do júri': '2026-12-16',
        'Horário de início': '13:30', Comarca: 'Ronda Alta', 'Realização': 'pendente',
    });
    assert.match(r.fileName, /01\/12\/2026 a 06\/01\/2027 \(902, 908\)/);
    console.log('ok: busca no eproc falso, 2 competências, 3 sessões sem repetição');

    // 2) Importação: prévia e gravação com o mesmo conteúdo.
    const fileData = Buffer.from(JSON.stringify(r.linhas)).toString('base64');
    const previa = await call(importJurisFromExcel, { fileData, fileName: r.fileName, mode: 'preview' });
    assert.equal(previa.counts.novo, 2);
    assert.equal(previa.counts.mais_recente, 1);
    assert.equal(await db.collection('juris').count().get().then((s) => s.data().count), 1, 'prévia não grava');
    // Só entra o que foi marcado: nada marcado não grava nada; uma linha, só ela.
    const total = () => db.collection('juris').count().get().then((s) => s.data().count);
    const nada = await call(importJurisFromExcel, { fileData, fileName: r.fileName, mode: 'commit', selecao: {} });
    assert.equal(nada.created + nada.updated + nada.fatosRegistrados, 0, 'nada marcado, nada gravado');
    assert.equal(await total(), 1);
    const linhaPoa = previa.samples.novo.find((s) => s.numero_processo === '5000001-11.2025.8.21.0001').row;
    assert.equal(previa.samples.novo.find((s) => s.row === linhaPoa).horario_inicio, '09h00');
    const uma = await call(importJurisFromExcel, {
        fileData, fileName: r.fileName, mode: 'commit', selecao: { novo: { todas: false, linhas: [linhaPoa] } },
    });
    assert.equal(uma.created, 1);
    assert.equal(uma.updated, 0);
    assert.equal(await total(), 2);
    assert.equal((await db.doc('juris/antigo').get()).data().data_juri, '2026-10-01', 'não marcado, não muda');
    const todas = Object.fromEntries(['novo', 'atualizacao', 'conflito', 'mais_recente', 'historico'].map((s) => [s, { todas: true }]));
    const fim = await call(importJurisFromExcel, { fileData, fileName: r.fileName, mode: 'commit', selecao: todas });
    assert.equal(fim.created, 1, 'a linha já gravada agora é "sem mudança"');
    console.log('ok: só entra o que foi marcado (nada, uma linha, todas)');
    const novos = (await db.collection('juris').where('source', '==', 'import').get()).docs.map((d) => d.data());
    const poa = novos.find((j) => j.numero_processo === '5000001-11.2025.8.21.0001');
    assert.equal(poa.realizacao, 'pendente');
    assert.equal(poa.data_juri, '2026-12-15');
    assert.equal(poa.horario_inicio, '09h00');
    assert.equal(poa.comarca, 'Porto Alegre (0001)', 'comarca casada com a lista do órgão');
    assert.equal(poa.imported_from, r.fileName);
    const antigo = (await db.doc('juris/antigo').get()).data();
    assert.equal(antigo.data_juri, '2026-12-18', 'data mais recente da pauta prevalece');
    assert.equal(antigo.realizacao, 'pendente');
    assert.equal(antigo.horario_inicio, '10h15');
    assert.ok(antigo.date_history.some((f) => f.from === '2026-10-01' && f.realizacao === 'redesignado'), 'data antiga vai ao histórico');
    // Buscar e importar de novo não duplica nada.
    const r2 = await call(buscarJurisEproc, { dataInicio: '2026-12-01', dataFim: '2027-01-06' });
    const previa2 = await call(importJurisFromExcel, { fileData: Buffer.from(JSON.stringify(r2.linhas)).toString('base64'), fileName: r2.fileName });
    assert.equal(previa2.counts.novo, 0);
    assert.equal(previa2.counts.sem_mudanca, 3);
    console.log('ok: importação como Pendente com data, horário e comarca; reimportar não duplica');

    // 3) Página salva pelo navegador (windows-1252), sem acesso ao eproc.
    const salva = Buffer.from(pagina('908', PAUTA[908]).replace(/&atilde;/g, 'ã').replace(/&iacute;/g, 'í'), 'latin1');
    const rs = await call(buscarJurisEproc, { html: salva.toString('base64'), fileName: 'pauta.html' });
    assert.deepEqual(rs.resumo, [{ codigo: '908', rotulo: 'Júri - Feminicídio', registros: 2, sessoes: 2 }]);
    assert.equal(rs.linhas[0].Comarca, 'Santa Maria');
    assert.match(await erro(call(buscarJurisEproc, { html: Buffer.from('<html>outra</html>').toString('base64') })), /não é a página de pauta/);
    console.log('ok: página salva lida (windows-1252); arquivo que não é a pauta recusado');

    // 4) Recusas.
    assert.match(await erro(call(buscarJurisEproc, { dataInicio: '2026-01-01', dataFim: '2027-01-02' })), /365/);
    assert.match(await erro(call(buscarJurisEproc, { dataInicio: '2026-12-01', dataFim: '2027-01-06' }, { uid: 'intruso', token: {} })), /não é membro/);
    modo = 'fora';
    assert.match(await erro(call(buscarJurisEproc, { dataInicio: '2026-12-01', dataFim: '2027-01-06' })), /não respondeu/);
    modo = 'normal';
    await db.doc('organizations/org1').set({ jurimetriaSettings: { eproc: { ativa: false } } }, { merge: true });
    assert.match(await erro(call(buscarJurisEproc, { dataInicio: '2026-12-01', dataFim: '2027-01-06' })), /desligada/);
    console.log('ok: recusas (365 dias, não membro, eproc fora do ar, busca desligada)');
} finally {
    servidor.close();
}
process.exit(0);
