// Fechamento do mês dos júris: leitura dos eventos do eproc e regras por script.
// Amostras SINTÉTICAS (nomes e números fictícios); as do fim seguem formatos
// conferidos numa página e em documentos reais do eproc (dez/2026).
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../lib/shared/tribunal/eprocProcesso');
const J = require('../lib/shared/tribunal/juriFechamento');

const NUM = '5002008-87.2025.8.21.0013';
const linha = (n, data, desc, docs = []) => `<tr id="trEvento${n}" class="infraTrClara">
  <td class="infraEventoNumero">${n}</td>
  <td>${data}</td>
  <td class="infraEventoDescricao">${desc}</td>
  <td>Fulano de Tal (MAG)</td>
  <td>${docs.map((d) => `<a class="infraLinkDocumento" href="controlador.php?acao=acessar_documento&amp;doc=${d}${n}&amp;evento=${n}">${d}</a>`).join(' ')}</td>
</tr>`;
const pagina = (linhas, num = NUM) => `<html><body><div id="divCapaProcesso">Processo ${num}</div>
<table id="tblEventos" class="infraTable"><tr><th>Evento</th><th>Data/Hora</th><th>Descri&ccedil;&atilde;o</th><th>Usu&aacute;rio</th><th>Documentos</th></tr>
${linhas.join('\n')}</table></body></html>`;

const EVENTOS = pagina([
    linha(312, '16/12/2026 10:12:00', 'Juntada de certid&atilde;o'),
    linha(311, '15/12/2026 19:05:00', 'Ato ordinat&oacute;rio praticado', ['ATAJURI1']),
    linha(310, '15/12/2026 19:00:00', 'Julgado procedente o pedido', ['SENT1']),
    linha(309, '15/12/2026 18:50:00', 'Sess&atilde;o do Tribunal do J&uacute;ri realizada'),
    linha(250, '01/10/2026 14:00:00', 'Sess&atilde;o do Tribunal do J&uacute;ri designada'),
    linha(120, '10/03/2026 15:00:00', 'Pron&uacute;ncia', ['SENT1']),
    linha(1, '05/01/2025 09:00:00', 'Distribu&iacute;do por sorteio', ['DENUNCIA1', 'INQ2']),
]);

test('eventos: número, data, descrição e documentos, em qualquer ordem de colunas', () => {
    const r = E.lerEventosDoProcesso(EVENTOS);
    assert.equal(r.achouTabela, true);
    assert.equal(r.eventos.length, 7);
    const e311 = r.eventos.find((e) => e.numero === 311);
    assert.equal(e311.data, '2026-12-15');
    assert.equal(e311.hora, '19:05');
    assert.equal(e311.descricao, 'Ato ordinatório praticado');
    assert.deepEqual(e311.documentos.map((d) => d.nome), ['ATAJURI1']);
    assert.match(e311.documentos[0].href, /doc=ATAJURI1311&evento=311/);
    assert.equal(r.faltamEventos, false);
    // Sem o evento 1 na página: avisa que faltam eventos.
    assert.equal(E.lerEventosDoProcesso(pagina([linha(309, '15/12/2026', 'x')])).faltamEventos, true);
    // Tabela ausente.
    assert.equal(E.lerEventosDoProcesso('<html><body>Login</body></html>').achouTabela, false);
});

test('leitura fantasma: a página tem de ser do processo pedido', () => {
    assert.equal(E.paginaDoProcesso(EVENTOS, NUM), true);
    assert.equal(E.paginaDoProcesso(EVENTOS, '50020088720258210013'), true);
    assert.equal(E.paginaDoProcesso(EVENTOS, '5002008-87.2025.8.21.0099'), false);
    assert.equal(E.paginaDoProcesso(pagina([], '50020088720258210013'), NUM), true);
});

test('âncora: sessão realizada da data do júri; documentos só depois dela (nunca a pronúncia)', () => {
    const { eventos } = E.lerEventosDoProcesso(EVENTOS);
    const s = J.sessaoDoJuri(eventos, '2026-12-15');
    assert.equal(s.situacao, 'realizada');
    assert.equal(s.ancora.numero, 309);
    const d = J.documentosDoJulgamento(eventos, s);
    assert.equal(d.sentenca.nome, 'SENT1');
    assert.equal(d.sentenca.evento, 310);
    assert.equal(d.ata.evento, 311);
    assert.equal(J.documentoDaDenuncia(eventos).doc.nome, 'DENUNCIA1');
    // Data do júri que não casa com a sessão realizada: sem âncora.
    assert.equal(J.sessaoDoJuri(eventos, '2026-11-10').ancora, null);
    // Prefixo exato: "SENTPRON1" não é SENT; "SENT12" é.
    assert.equal(J.documentoDoTipo('SENTPRON1', ['SENT']), false);
    assert.equal(J.documentoDoTipo('SENT12', ['SENT']), true);
    assert.equal(J.documentoDoTipo('DEN1', ['DENUNCIA', 'DEN']), true);
});

const ATA = `ATA DA SESSÃO DE JULGAMENTO DO TRIBUNAL DO JÚRI
1. ABERTURA
Aos quinze dias do mês de dezembro de 2026, às 09h, ...
4. PREGÃO, RECOLHIMENTO DAS TESTEMUNHAS E ADVERTÊNCIA AOS JURADOS
Feito o pregão de estilo, compareceram: o Promotor de Justiça CARLOS ALBERTO DA SILVA PEREIRA, o réu Fulano, acompanhado de seu defensor, Dr. Beltrano, OAB/RS 000.
5. SORTEIO DO CONSELHO DE SENTENÇA
...
8. DEBATES
MINISTÉRIO PÚBLICO (Art. 476 caput): O Ministério Público produziu a acusação, mostrou as provas usando da palavra das 15h30min às 17h, postulando a condenação do réu pelo delito de homicídio qualificado consumado.
DEFESA (Art. 476, § 3º): A defesa postulou a absolvição do réu.
9. INCIDENTES
Não houve.
10. ENCERRAMENTO
Nada mais havendo, foi encerrada a sessão às 18h45min, lavrando-se a presente ata.`;

test('ata: promotor (item 4), pedido do MP (debates), sem dissolução, término', () => {
    const a = J.lerAta(ATA, 'ATAJURI1');
    assert.equal(a.promotor.valor, 'Carlos Alberto da Silva Pereira');
    assert.equal(a.promotor.certeza, 'certo');
    assert.match(a.promotor.trecho, /compareceram/);
    assert.equal(a.pedidoMP.valor, 'condenacao');
    assert.equal(a.pedidoMP.certeza, 'certo');
    assert.equal(a.dissolucao.valor, 'nao');
    assert.equal(a.termino.valor, '18h45');
    assert.equal(a.termino.certeza, 'certo');
});

test('ata: dissolução nos incidentes e pedidos do MP de absolvição, desclassificação e parcial', () => {
    const dissolvida = ATA.replace('Não houve.', 'Em razão do mal súbito de um jurado, foi DISSOLVIDO o Conselho de Sentença, com redesignação.');
    assert.equal(J.dissolucaoNaAta(dissolvida).valor, 'sim');
    assert.equal(J.dissolucaoNaAta(dissolvida).certeza, 'certo');
    // Negação não conta.
    assert.equal(J.dissolucaoNaAta(ATA.replace('Não houve.', 'Não houve dissolução do Conselho de Sentença.')).valor, 'nao');
    const pedido = (txt) => J.pedidoDoMP(ATA.replace('postulando a condenação do réu pelo delito de homicídio qualificado consumado', txt)).valor;
    assert.equal(pedido('postulando a absolvição do réu por falta de provas'), 'absolvicao');
    assert.equal(pedido('postulando a desclassificação para lesão corporal'), 'desclassificacao');
    assert.equal(pedido('postulando a condenação do réu, com o afastamento da qualificadora do motivo fútil'), 'parcial');
});

const SENT = (dispositivo) => `SENTENÇA
Vistos. O Ministério Público ofereceu denúncia... Submetido a julgamento pelo Tribunal do Júri, o Conselho de Sentença respondeu aos quesitos.
Ante o exposto, ${dispositivo}
Porto Alegre, 15 de dezembro de 2026.`;

test('sentença: condenação, absolvição, desclassificação, parcial e vários réus', () => {
    const d = (txt) => J.lerSentenca(SENT(txt)).desfecho.valor;
    assert.equal(d('nos termos da decisão do Conselho de Sentença, CONDENO o réu FULANO às penas do art. 121, § 2º, II, do CP.'), 'condenacao');
    assert.equal(d('ABSOLVO o réu FULANO, com fundamento no art. 492, II, do CPP.'), 'absolvicao');
    assert.equal(d('tendo os jurados operado a desclassificação, passo a julgar e reconheço a lesão corporal.'), 'desclassificacao');
    const parc = J.lerSentenca(SENT('CONDENO o réu por homicídio simples, afastada a qualificadora do motivo fútil pelos jurados.'));
    assert.equal(parc.desfecho.valor, 'parcial');
    assert.equal(parc.qualificadoraAfastada, true);
    // Vários réus: vale o resultado geral da sessão.
    assert.equal(d('CONDENO os réus FULANO e BELTRANO às penas do art. 121, § 2º, II, do CP.'), 'condenacao');
    assert.equal(d('CONDENO o réu FULANO às penas do art. 121 e ABSOLVO o réu BELTRANO, com fundamento no art. 386, VII, do CPP.'), 'parcial');
    assert.equal(d('ABSOLVO os réus FULANO e BELTRANO, com fundamento no art. 492, II, do CPP.'), 'absolvicao');
    assert.equal('variosReus' in J.lerSentenca(SENT('CONDENO os réus.')), false);
});

test('espécie do resultado: as nove hipóteses pela sentença e pelo pedido do MP', () => {
    const ata = (pedido, dissolvido = false) => ({
        promotor: { valor: '', certeza: 'conferir', trecho: '', fonte: '' },
        pedidoMP: { valor: pedido, certeza: 'certo', trecho: 'MP', fonte: 'ata' },
        dissolucao: { valor: dissolvido ? 'sim' : 'nao', certeza: 'certo', trecho: 'dissolvido', fonte: 'ata' },
        termino: { valor: '', certeza: 'conferir', trecho: '', fonte: '' },
    });
    const sent = (valor, qualif = false) => ({
        desfecho: { valor, certeza: 'certo', trecho: 'S', fonte: 'SENT1' }, qualificadoraAfastada: qualif,
    });
    const R = (a, s) => J.especieDoResultado(a, s);
    assert.equal(R(ata('condenacao'), sent('condenacao')).valor, 'PROCEDÊNCIA');
    assert.equal(R(ata('condenacao'), sent('condenacao')).certeza, 'certo');
    assert.equal(R(ata('condenacao'), sent('parcial', true)).valor, 'PARCIAL PROCEDÊNCIA (QUALIFICADORA)');
    assert.equal(R(ata('condenacao'), sent('parcial', false)).valor, 'PARCIAL PROCEDÊNCIA (OUTROS)');
    assert.equal(R(ata('parcial'), sent('parcial', true)).valor, 'PARCIAL PROCEDÊNCIA – MP');
    assert.equal(R(ata('condenacao'), sent('absolvicao')).valor, 'IMPROCEDÊNCIA');
    assert.equal(R(ata('absolvicao'), sent('absolvicao')).valor, 'IMPROCEDÊNCIA-MP');
    assert.equal(R(ata('condenacao'), sent('desclassificacao')).valor, 'DESCLASSIFICAÇÃO');
    assert.equal(R(ata('desclassificacao'), sent('desclassificacao')).valor, 'DESCLASSIFICAÇÃO-MP');
    assert.equal(R(ata('condenacao', true), null).valor, 'DISSOLUÇÃO');
    // Sem o pedido do MP, não dá para saber se é "-MP": fica para conferir com os candidatos.
    const semPedido = R(ata(''), sent('absolvicao'));
    assert.equal(semPedido.certeza, 'conferir');
    assert.deepEqual(semPedido.candidatos, ['IMPROCEDÊNCIA', 'IMPROCEDÊNCIA-MP']);
});

test('tipo pela denúncia: prioridade, padrão e conflito', () => {
    const t = (txt) => J.tipoDaDenuncia(txt);
    assert.equal(t('matou a vítima, sua ex-companheira, por razões da condição de sexo feminino, incorrendo no art. 121, § 2º, VI, do CP').valor, 'F');
    assert.equal(t('desferiu disparos contra a vítima, policial militar em serviço').valor, 'CP');
    assert.equal(t('o denunciado, policial militar, efetuou disparos e matou a vítima').valor, 'PP');
    assert.equal(t('matou a vítima, criança de 8 anos').valor, 'CM');
    assert.equal(t('em contexto de violência doméstica, matou seu marido, incidindo no art. 121 do CP').valor, 'D');
    assert.equal(t('em razão de disputa por território do tráfico de drogas, matou a vítima (art. 121, § 2º, I)').valor, 'T');
    const fc = t('após discussão em um bar, matou a vítima a facadas, incorrendo no art. 121, caput, do CP');
    assert.equal(fc.valor, 'FC');
    assert.equal(fc.certeza, 'provavel');
    // Dois contextos distintos: conferir, com candidatos.
    const dois = t('o denunciado, policial militar, matou a vítima, criança de 8 anos');
    assert.equal(dois.certeza, 'conferir');
    assert.ok(dois.candidatos.includes('PP') && dois.candidatos.includes('CM'));
    // Texto sem homicídio: nada.
    assert.equal(t('certidão de antecedentes').valor, '');
});

test('proposta completa: ok, sem ata, redesignado, sem sessão e dissolvido', () => {
    const { eventos } = E.lerEventosDoProcesso(EVENTOS);
    const denuncia = 'O MINISTÉRIO PÚBLICO vem oferecer DENÚNCIA contra FULANO: após discussão em um bar, matou a vítima, incorrendo no art. 121, § 2º, II, do CP.';
    const sentenca = SENT('CONDENO o réu FULANO às penas do art. 121, § 2º, II, do CP.');
    const ok = J.propostaDoJuri('2026-12-15', eventos, { ata: ATA, sentenca, denuncia });
    assert.equal(ok.situacao, 'ok');
    assert.equal(ok.campos.realizacao.valor, 'realizado');
    assert.equal(ok.campos.resultado.valor, 'PROCEDÊNCIA');
    assert.equal(ok.campos.resultado.certeza, 'certo');
    assert.equal(ok.campos.promotor.valor, 'Carlos Alberto da Silva Pereira');
    assert.equal(ok.campos.horario.valor, '18h45');
    assert.equal(ok.campos.tipo.valor, 'FC');
    for (const c of Object.values(ok.campos)) assert.ok(c.trecho.length <= J.TRECHO_MAX * 2 + 2);

    const semAta = J.propostaDoJuri('2026-12-15', eventos, { ata: null, sentenca, denuncia });
    assert.equal(semAta.situacao, 'sem_ata');
    assert.ok(semAta.avisos.some((a) => /Ata do júri/.test(a)));

    const ilegivel = J.propostaDoJuri('2026-12-15', eventos, { ata: '', sentenca, denuncia });
    assert.equal(ilegivel.situacao, 'ilegivel');

    const redes = E.lerEventosDoProcesso(pagina([
        linha(320, '15/12/2026 10:00', 'Sess&atilde;o do Tribunal do J&uacute;ri redesignada'),
        linha(250, '01/10/2026 14:00', 'Sess&atilde;o do Tribunal do J&uacute;ri designada'),
        linha(1, '05/01/2025 09:00', 'Distribu&iacute;do', ['DENUNCIA1']),
    ])).eventos;
    const r = J.propostaDoJuri('2026-12-15', redes, { ata: null, sentenca: null, denuncia });
    assert.equal(r.situacao, 'redesignado');
    assert.equal(r.campos.realizacao.valor, 'redesignado');

    const sem = J.propostaDoJuri('2027-01-20', eventos, { ata: null, sentenca: null, denuncia });
    assert.equal(sem.situacao, 'sem_sessao');
    assert.equal(sem.campos.realizacao.valor, '');

    const diss = J.propostaDoJuri('2026-12-15', eventos, {
        ata: ATA.replace('Não houve.', 'Foi dissolvido o Conselho de Sentença.'), sentenca: null, denuncia,
    });
    assert.equal(diss.campos.resultado.valor, 'DISSOLUÇÃO');
    assert.equal(diss.avisos.some((a) => /Sentença/.test(a)), false);
});

test('sessão não realizada conta como adiamento, não como realizada', () => {
    assert.equal(J.situacaoDoTexto('Sessão do Tribunal do Júri não realizada'), 'redesignada');
    assert.equal(J.situacaoDoTexto('Sessão do Tribunal do Júri realizada'), 'realizada');
});

// Formatos conferidos numa página e em documentos reais do eproc TJRS (dez/2026); nomes trocados.
test('página real: descrição pela coluna marcada, mesmo com a célula do usuário mais longa', () => {
    const html = pagina([`<tr id="trEvento456"><td class="infraEventoNumero">456</td><td>10/12/2026 18:30:00</td>
<td class="infraEventoDescricao"><label class="infraEventoDescricao">Sess&atilde;o do Tribunal do Juri realizada - Local Sala do J&uacute;ri - 10/12/2026 09:00. Refer. Evento 386</label></td>
<td class="infraEventoUsuario"><label class="infraEventoUsuario">JUIZ1</label><span class="sr-only">Fulano de Tal da Silva Magistrado Juiz de Direito da Vara Criminal da Comarca de Exemplo, com um nome bem comprido para passar a descrição</span></td>
<td><a class="infraLinkDocumento" href="doc?d=a1">ATAJURI1</a> <a class="infraLinkDocumento" href="doc?d=a2">ATAJURI2</a></td></tr>`]);
    const { eventos } = E.lerEventosDoProcesso(html);
    assert.match(eventos[0].descricao, /^Sessão do Tribunal do Juri realizada/);
    const s = J.sessaoDoJuri(eventos, '2026-12-10');
    assert.equal(s.situacao, 'realizada');
    const d = J.documentosDoJulgamento(eventos, s);
    assert.deepEqual(d.atas.map((a) => a.nome), ['ATAJURI1', 'ATAJURI2']);
});

test('paginação dos eventos: endereço e total; juntar sem repetir', () => {
    const html = `<script>var urlPaginacao = 'controlador.php?acao=processo_selecionar_pagina&amp;num_processo=1&amp;hash=ab';
var totalPaginas = 1; totalPaginas = 4;</script>`;
    assert.deepEqual(E.paginacaoDosEventos(html), { url: 'controlador.php?acao=processo_selecionar_pagina&num_processo=1&hash=ab', totalPaginas: 4 });
    assert.equal(E.paginacaoDosEventos('<html></html>'), null);
    const ev = (numero) => ({ numero, data: '', hora: '', descricao: '', documentos: [] });
    assert.deepEqual(E.juntarEventos([ev(300), ev(200)], [ev(200), ev(1)]).map((e) => e.numero), [300, 200, 1]);
});

const ATA_REAL = `4. PREGÃO DAS TESTEMUNHAS E
ADVERTÊNCIAS
Feito o pregão de estilo, compareceram: Dr. Joaquim Exemplo, Promotor de
Justiça; Dr. FULANO DE TAL, defensor dativo; o réu.
8. DEBATES
MINISTÉRIO PÚBLICO (Art. 476 caput): sustentou que o réu dificultou a defesa da vítima e requereu a absolvição do réu.
Finda a acusação, usou da palavra a Defesa, que pediu a condenação por lesão.
Encerrados os trabalhos às 16 horas, lavrou-se a presente ata.
Jurados: ...
Documento assinado eletronicamente por Fulano, às 18:26:15.`;

test('ata real: promotor antes do cargo, quebra de linha, término explícito e não a assinatura', () => {
    const a = J.lerAta(ATA_REAL, 'ATAJURI1');
    assert.equal(a.promotor.valor, 'Joaquim Exemplo');
    assert.equal(a.promotor.certeza, 'certo');
    assert.equal(a.termino.valor, '16h00');
    assert.equal(a.termino.certeza, 'certo');
    // "defesa da vítima" não corta o pedido do MP; a fala da Defesa sim.
    assert.equal(a.pedidoMP.valor, 'absolvicao');
});

test('sentença real: dispositivo pela soberana decisão, DECLARO CONDENADO / ABSOLVIDO', () => {
    const s = J.lerSentenca(`Relatório e fundamentação.
Assim, de acordo com a soberana decisão do Conselho de Sentença:
a) DECLARO CONDENADO o réu FULANO pelo art. 121, § 2º;
b) DECLARO ABSOLVIDO o réu BELTRANO.`, 'SENT1');
    assert.equal(s.desfecho.valor, 'parcial');
});

// Modelo de ata do TJRS com a sentença publicada em plenário (formato real, nomes trocados).
const ATA_TJRS = `ATA DA 1º SESSÃO DE JULGAMENTO DA 2ª REUNIÃO ORDINÁRIA DO TRIBUNAL DO JÚRI
1. ABERTURA DOS TRABALHOS
Aos 07/12/2026 09:00:00, presente o Exmo. Sr. Dr. Fulano Juiz, MM. Juiz-Presidente do
Tribunal do Júri, a Promotora de Justiça Dra. MARIA EXEMPLO SOUZA, e a advogada de defesa Dra. BELTRANA TAL.
4. PREGÃO, RECOLHIMENTO DAS TESTEMUNHAS E ADVERTÊNCIA AOS JURADOS
Feito o pregão de estilo, compareceram – a Promotora de Justiça, Dr(a). MARIA EXEMPLO SOUZA, a(o) Defensor(a) Dr(a). BELTRANA TAL e o acusado.
8. DEBATES
MINISTÉRIO PÚBLICO (Art. 476 caput) – usou da palavra das 14h07min às 15h37min, postulando a condenação nos termos da denúncia.
Finda a acusação usou a palavra a Defesa, postulando a desclassificação.
TERMO DE VOTAÇÃO DOS QUESITOS (Art. 488 do CPP)
Primeira Série: FEMINICÍDIO
2º quesito: O réu deu início à execução de crime de feminicídio? Resultado: ( ) SIM - ( X ) NÃO.
Encerrada a votação e, as portas abertas, o MM. Juiz-Presidente publicou a sentença que lavrara de
conformidade com a resposta do Colendo Conselho de Sentença que:
O MINISTÉRIO PÚBLICO ofereceu denúncia contra FULANO, dando-o como incurso nas sanções do artigo 121-A, c/c artigo 14, II, do Código Penal (tentativa de feminicídio).
${'Relatório e fundamentação. '.repeat(250)}
Realizado o julgamento perante o Tribunal do Júri nesta data, os jurados desclassificaram o crime de tentativa de feminicídio.
Ante o exposto, JULGO PROCEDENTES os pedidos e CONDENO o acusado pelo art. 129, § 13, do Código Penal.
Sala da Sessão do Tribunal do Júri, aos 07 dias do mês de dezembro do ano de 2026, às 20 horas.
Documento assinado eletronicamente por FULANO JUIZ, Juiz de Direito, em 07/12/2026, às 20:15:31.`;

test('ata do TJRS com a sentença dentro: promotora Dr(a)., término no fecho, desclassificação pelos jurados, matéria', () => {
    const a = J.lerAta(ATA_TJRS, 'ATAJURI1');
    assert.equal(a.promotor.valor, 'Maria Exemplo Souza');
    assert.equal(a.promotor.certeza, 'certo');
    assert.equal(a.termino.valor, '20h00');
    assert.equal(a.termino.certeza, 'certo');
    assert.equal(a.pedidoMP.valor, 'condenacao');
    const ev = [{ numero: 285, data: '2026-12-07', hora: '18:00', descricao: 'Sessão do Tribunal do Júri realizada', documentos: [] }];
    const p = J.propostaDoJuri('2026-12-07', ev, { ata: ATA_TJRS, ataNome: 'ATAJURI1', sentenca: null, denuncia: null });
    assert.equal(p.situacao, 'ok');
    assert.equal(p.campos.resultado.valor, 'DESCLASSIFICAÇÃO');
    assert.match(p.campos.resultado.trecho || '', /jurados desclassificaram/);
    assert.equal(p.campos.tipo.valor, 'F');
    assert.equal(p.campos.tipo.certeza, 'provavel');
    assert.ok(p.avisos.some((x) => /Matéria lida do resumo/.test(x)));
});

test('denúncia fora do Evento 1: a primeira juntada vale', () => {
    const ev = (numero, docs) => ({ numero, data: '', hora: '', descricao: '', documentos: docs.map((nome) => ({ nome, href: nome })) });
    const d = J.documentoDaDenuncia([ev(40, ['DENUNCIA1']), ev(12, ['DENUNCIA1']), ev(1, ['INQ1'])]);
    assert.equal(d.doc.evento, 12);
});
