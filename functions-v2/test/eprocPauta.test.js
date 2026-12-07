// Leitura da pauta pública do eproc (TJRS) para a busca de novos júris.
// A página abaixo reproduz a estrutura real (formulário frmRelatorioAudiencia
// e tabela tblAudienciasEproc), com nomes fictícios.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
    EPROC_PADRAO, sanitizeEproc, urlEprocPermitida, validarIntervalo, isoParaBr,
    decodificarPagina, camposDoFormulario, corpoDaConsulta, lerPautaEproc,
    comarcaDoJuizo, eventoTemTermo, sessoesDaPauta, linhasParaImportacao,
} = require('../lib/shared/eprocPauta');

const linha = (id, data, hora, numero, juizo, evento, obs = '') => `<tr class="infraTrClara"></tr><tr class="infraTrEscura" id="${id}"><td align="center"><span class="text-dark font-weight-bold">${data}</span> <span class="text-primary font-weight-bold">${hora}</span></td><td><a href="https://consulta.tjrs.jus.br/x?numeroProcesso=${id}" target="_blank"><span class="text-success font-weight-bold">${numero}</span></a><br><span class="text-dark font-weight-bold">Classe: </span>A&Ccedil;&Atilde;O PENAL DE COMPET&Ecirc;NCIA DO J&Uacute;RI<br><span class="text-dark font-weight-bold">R&eacute;u: </span>FULANO DE TAL</td><td>${juizo}<br>J&uacute;ri</td><td><span class="text-dark font-weight-bold">Sala: </span><span>Sal&atilde;o do J&uacute;ri</span></td><td><span class="x">Evento: </span>${evento}<br><span class="x">Observa&ccedil;&atilde;o: </span>${obs}</td><td align="center">DESIGNADA</td><td align="center">E-Proc</td></tr>`;

const PAGINA = `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"></head><body>
<form id="frmRelatorioAudiencia" method="post" action="https://eproc1g.tjrs.jus.br/eproc/externo_controlador.php?acao=pauta_audiencias">
<input type="hidden" id="hdnInfraTipoPagina" name="hdnInfraTipoPagina" value="1">
<select class="w-100" id="selConsultarPor" name="selConsultarPor"><option selected="selected" value="1">Intervalo de Data e Compet&ecirc;ncia</option><option value="2">N&uacute;mero do Processo</option></select>
<input class="form-control" id="txtDataInicio" name="txtDataInicio" type="text">
<input class="form-control" id="txtDataTermino" name="txtDataTermino" type="text">
<select class="w-100" id="selCompetencia" name="selCompetencia"><option value="">--- Selecione ---</option><option selected="selected" value="902">902 - J&uacute;ri</option><option value="908">908 - J&uacute;ri - Feminic&iacute;dio</option></select>
<input type="checkbox" name="chkNaoMarcado" value="S">
<button class="btn" id="btnConsultar" type="submit">Consultar</button>
<input type="hidden" id="hdnInfraPrefixoCookie" name="hdnInfraPrefixoCookie" value="TJRS_Eproc_">
</form>
<div id="divInfraAreaTabela"><table id="tblAudienciasEproc" class="infraTable"><caption>Lista de Audi&ecirc;ncias (6 registros):</caption><thead><tr id="trCabecalho"><th class="infraTh">Data/Hora</th>
<th class="infraTh">Processo</th><th class="infraTh">Ju&iacute;zo/Compet&ecirc;ncia</th><th class="infraTh">Sala</th><th class="infraTh">Evento/Observa&ccedil;&atilde;o</th><th class="infraTh">Status</th><th class="infraTh">Sistema</th></tr></thead><tbody>
${linha('50020675820258210148', '07/12/2026', '09:00', '5002067-58.2025.8.21.0148', 'Ju&iacute;zo da Vara Judicial da Comarca de Ronda Alta', 'Sess&atilde;o do Tribunal do Juri designada')}
${linha('50207501720168210001', '08/12/2026', '13:30', '5020750-17.2016.8.21.0001', '2&ordm; Ju&iacute;zo da 2&ordf; Vara do J&uacute;ri do Foro Central da Comarca de Porto Alegre', 'Sess&atilde;o do Tribunal do J&uacute;ri designada', 'julgamento do r&eacute;u preso')}
${linha('50148560520228210016', '09/12/2026', '15:15', '5014856-05.2022.8.21.0016', 'Ju&iacute;zo da 1&ordf; Vara Criminal da Comarca de Iju&iacute;', 'Audi&ecirc;ncia de instru&ccedil;&atilde;o designada', 'antes da sess&atilde;o do j&uacute;ri')}
${linha('50207501720168210001', '08/12/2026', '13:30', '5020750-17.2016.8.21.0001', '2&ordm; Ju&iacute;zo da 2&ordf; Vara do J&uacute;ri do Foro Central da Comarca de Porto Alegre', 'Sess&atilde;o do Tribunal do J&uacute;ri designada')}
${linha('50016109120268210115', '04/12/2026', '16:15', '5001610-91.2026.8.21.0115', 'Ju&iacute;zo da Vara Judicial da Comarca de Pedro Os&oacute;rio', '')}
${linha('50000000020268210099', '10/12/2026', '9:05', '5000000-00.2026.8.21.0099', 'Ju&iacute;zo do N&uacute;cleo de Justi&ccedil;a 4.0 do Projeto Tribunal do J&uacute;ri', 'SESSAO do Tribunal do Juri designada')}
</tbody></table></div></body></html>`;

test('urlEprocPermitida aceita só https de tribunal', () => {
    assert.equal(urlEprocPermitida(EPROC_PADRAO.url), true);
    assert.equal(urlEprocPermitida('http://eproc1g.tjrs.jus.br/eproc/'), false);
    assert.equal(urlEprocPermitida('https://exemplo.com/eproc'), false);
    assert.equal(urlEprocPermitida('https://jus.br.exemplo.com/'), false);
    assert.equal(urlEprocPermitida('https://eproc.tjrs.jus.br:8443/'), false);
    assert.equal(urlEprocPermitida('https://user:x@eproc.tjrs.jus.br/'), false);
    assert.equal(urlEprocPermitida('não é url'), false);
});

test('sanitizeEproc aplica padrões e limpa valores', () => {
    assert.deepEqual(sanitizeEproc(undefined), EPROC_PADRAO);
    const c = sanitizeEproc({
        ativa: false,
        url: 'https://malicioso.com/',
        competencias: [{ codigo: '902', rotulo: ' Júri ' }, { codigo: '902' }, { codigo: 'abc' }, { codigo: '9-08', rotulo: 'F' }],
        termo: '  ',
        realizacao: 'inexistente',
    }, ['realizado', 'pendente']);
    assert.equal(c.ativa, false);
    assert.equal(c.url, EPROC_PADRAO.url);
    assert.deepEqual(c.competencias, [{ codigo: '902', rotulo: 'Júri' }, { codigo: '908', rotulo: 'F' }]);
    assert.equal(c.termo, 'sessão');
    assert.equal(c.realizacao, 'pendente');
    // Lista vazia de competências é escolha do órgão (busca desligada na prática), não volta ao padrão.
    assert.deepEqual(sanitizeEproc({ competencias: [] }).competencias, []);
    assert.equal(sanitizeEproc({ realizacao: 'pendente:aguardando' }, ['pendente:aguardando']).realizacao, 'pendente:aguardando');
});

test('validarIntervalo segue as regras do formulário do eproc', () => {
    assert.equal(validarIntervalo('2026-12-01', '2027-01-06'), '');
    assert.equal(validarIntervalo('2026-12-01', '2026-12-01'), '');
    assert.match(validarIntervalo('', '2026-12-01'), /início/);
    assert.match(validarIntervalo('2026-02-30', '2026-12-01'), /início/);
    assert.match(validarIntervalo('2026-12-02', '2026-12-01'), /posterior/);
    assert.match(validarIntervalo('2026-01-01', '2027-01-02'), /365/);
    assert.equal(isoParaBr('2026-12-07'), '07/12/2026');
});

test('decodificarPagina respeita windows-1252', () => {
    const bytes = Buffer.from([0x4a, 0xfa, 0x72, 0x69]); // "Júri" em windows-1252
    assert.equal(decodificarPagina(bytes, 'text/html; charset=ISO-8859-1'), 'Júri');
    assert.equal(decodificarPagina(bytes), 'Júri');
    assert.equal(decodificarPagina(Buffer.from('<meta charset="utf-8">Júri', 'utf8')), '<meta charset="utf-8">Júri');
});

test('camposDoFormulario e corpoDaConsulta reproduzem o envio do navegador', () => {
    const campos = camposDoFormulario(PAGINA);
    assert.deepEqual(campos, {
        hdnInfraTipoPagina: '1', txtDataInicio: '', txtDataTermino: '', hdnInfraPrefixoCookie: 'TJRS_Eproc_',
        selConsultarPor: '1', selCompetencia: '902',
    });
    const corpo = new URLSearchParams(corpoDaConsulta(campos, '908', '2026-12-01', '2027-01-06'));
    assert.equal(corpo.get('selConsultarPor'), '1');
    assert.equal(corpo.get('selCompetencia'), '908');
    assert.equal(corpo.get('txtDataInicio'), '01/12/2026');
    assert.equal(corpo.get('txtDataTermino'), '06/01/2027');
    assert.equal(corpo.get('hdnInfraTipoPagina'), '1');
    assert.equal(corpo.get('chkNaoMarcado'), null);
});

test('comarcaDoJuizo devolve só a cidade', () => {
    assert.equal(comarcaDoJuizo('Juízo da Vara Judicial da Comarca de Ronda Alta\nJúri - Feminicídio'), 'Ronda Alta');
    assert.equal(comarcaDoJuizo('2º Juízo da 2ª Vara do Júri do Foro Central da Comarca de Porto Alegre'), 'Porto Alegre');
    assert.equal(comarcaDoJuizo('Juízo da 1ª Vara Criminal (Especializada em Júri) da Comarca de São Leopoldo'), 'São Leopoldo');
    assert.equal(comarcaDoJuizo('Juízo do Núcleo de Justiça 4.0'), '');
});

test('lerPautaEproc lê a tabela pelos títulos das colunas', () => {
    const r = lerPautaEproc(PAGINA);
    assert.equal(r.situacao, 'ok');
    assert.equal(r.competencia, '902');
    assert.equal(r.linhas.length, 6);
    assert.deepEqual(r.linhas[0], {
        numero_processo: '5002067-58.2025.8.21.0148', data: '2026-12-07', hora: '09:00',
        comarca: 'Ronda Alta', juizo: 'Juízo da Vara Judicial da Comarca de Ronda Alta',
        evento: 'Evento: Sessão do Tribunal do Juri designada\nObservação:',
    });
    assert.equal(r.linhas[5].hora, '09:05');
    assert.equal(r.linhas[5].comarca, '');
});

test('lerPautaEproc reconhece página sem tabela, fora do ar ou estranha', () => {
    assert.equal(lerPautaEproc(PAGINA.replace(/<table[\s\S]*<\/table>/, '')).situacao, 'sem_tabela');
    assert.equal(lerPautaEproc('<html><body>O sistema eproc encontra-se indisponível para atualização.</body></html>').situacao, 'indisponivel');
    assert.equal(lerPautaEproc('<html><body>Outra coisa</body></html>').situacao, 'desconhecida');
    assert.equal(lerPautaEproc(PAGINA.replace(/Evento\/Observa&ccedil;&atilde;o/, 'Coluna nova')).situacao, 'desconhecida');
});

test('só o evento conta, sem acento nem caixa, e sem repetir o mesmo júri', () => {
    assert.equal(eventoTemTermo('Evento: Sessão do Tribunal do Júri designada\nObservação:', 'sessão'), true);
    assert.equal(eventoTemTermo('Evento: SESSAO do Tribunal', 'Sessão'), true);
    assert.equal(eventoTemTermo('Evento: Audiência de instrução designada\nObservação: antes da sessão', 'sessão'), false);
    assert.equal(eventoTemTermo('Evento: Sessão', ''), false);

    const sessoes = sessoesDaPauta(lerPautaEproc(PAGINA).linhas, 'sessão');
    assert.deepEqual(sessoes.map((s) => s.numero_processo), [
        '5002067-58.2025.8.21.0148', '5020750-17.2016.8.21.0001', '5000000-00.2026.8.21.0099',
    ]);
});

test('linhasParaImportacao usa cabeçalhos que a importação reconhece e só os campos pedidos', () => {
    const [primeira] = linhasParaImportacao(sessoesDaPauta(lerPautaEproc(PAGINA).linhas, 'sessão'), 'pendente');
    assert.deepEqual(primeira, {
        'Número do processo': '5002067-58.2025.8.21.0148',
        'Data do júri': '2026-12-07',
        'Horário de início': '09:00',
        Comarca: 'Ronda Alta',
        'Realização': 'pendente',
    });
});
