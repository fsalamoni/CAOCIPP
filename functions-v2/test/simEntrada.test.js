// Entrada do SIM: lista de tarefas, classificação e proposta. Rodar: npm --prefix functions-v2 test
// Dados SINTÉTICOS (números, órgãos e textos inventados): caso real nunca entra no repositório.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../lib/shared/simEntrada');

// Texto como o navegador copia da página "Tarefas" do SIM (innerText), com o painel de filtros no fim.
const LISTA = `Tarefas
Exibindo tarefas dos grupos: GRUPO EXEMPLO
Lista de tarefas
Escaninhos
Selecionar todos
Analisar procedimento
01111.000.001/2026 — Solicitação de parecer sobre contratação direta
PROMOTORIA DE JUSTIÇA DE SANTA CRUZ DO SUL
Grupo: CAOEXEMPLO
1. Consultas
Pendente
Desde 03/11/26
Analisar procedimento
02222.000.002/2025 — ACOMPANHAMENTO PERMANENTE DOS PLANEJAMENTOS ANUAIS - AÇÕES DE...
CAOEXEMPLO - Centro de Apoio Exemplo
Grupo: Gab. Exemplo
Pendente
Desde 20/07/26
Analisar procedimento
03333.000.003/2026 — Destinação de Bens Apreendidos
PROMOTORIA DE JUSTIÇA DE PELOTAS
Grupo: CAOEXEMPLO
4. Parcerias
Pendente
Desde 09/11/26
Analisar procedimento
01111.000.001/2026 — Solicitação de parecer sobre contratação direta
PROMOTORIA DE JUSTIÇA DE SANTA CRUZ DO SUL
Grupo: CAOEXEMPLO
Pendente
Desde 05/11/26
LIMPAR FILTROS
Busca detalhada
Ações em lote`;

test('lista de tarefas pelo texto da página', () => {
    const t = S.lerTarefas(LISTA);
    assert.equal(t.length, 3, 'mesmo PGEA em duas tarefas vale uma vez');
    const [a, b, c] = t;
    assert.equal(a.numero, '01111.000.001/2026');
    assert.equal(a.descricao, 'Solicitação de parecer sobre contratação direta');
    assert.equal(a.origem, 'PROMOTORIA DE JUSTIÇA DE SANTA CRUZ DO SUL');
    assert.equal(a.grupo, 'CAOEXEMPLO');
    assert.equal(a.escaninho, '1. Consultas');
    assert.equal(a.situacao, 'Pendente');
    assert.equal(a.desde, '2026-11-03', 'fica a tarefa mais antiga');
    assert.equal(a.tarefa, 'Analisar procedimento');
    assert.equal(b.escaninho, '', 'sem escaninho');
    assert.equal(b.grupo, 'Gab. Exemplo');
    assert.equal(b.desde, '2026-07-20');
    assert.equal(c.escaninho, '4. Parcerias');
    assert.deepEqual(S.lerTarefas(''), []);
});

test('datas do SIM', () => {
    assert.equal(S.dataBr('Desde 23/03/26'), '2026-03-23');
    assert.equal(S.dataBr('1/2/2025'), '2025-02-01');
    assert.equal(S.dataBr('31/02/26'), '');
});

test('fora da entrada: grupo e escaninho', () => {
    const c = S.configSim({ grupos: ['caoexemplo'] });
    const [a, b, c3] = S.lerTarefas(LISTA);
    assert.equal(S.foraDaEntrada(a, c), '');
    assert.match(S.foraDaEntrada(b, c), /Grupo/);
    assert.match(S.foraDaEntrada(c3, c), /Parcerias/);
});

test('classificação: escaninho, descrição, documento', () => {
    const c = S.configSim({});
    const [a, b] = S.lerTarefas(LISTA);
    assert.deepEqual([S.classificar(a, '', c).tipo, S.classificar(a, '', c).certeza], ['consulta', 'certo']);
    const sem = { descricao: 'Solicitação de parecer sobre contratação direta', escaninho: '' };
    assert.deepEqual([S.classificar(sem, '', c).tipo, S.classificar(sem, '', c).certeza], ['consulta', 'provavel']);
    const exp = S.classificar(b, '', c);
    assert.equal(exp.tipo, 'expediente');
    const nada = S.classificar({ descricao: 'Procedimento 123', escaninho: '' }, '', c);
    assert.deepEqual([nada.tipo, nada.certeza], ['', 'conferir']);
    const doc = S.classificar({ descricao: 'Procedimento 123', escaninho: '' }, 'Solicito orientação deste Centro de Apoio quanto à dúvida.', c);
    assert.deepEqual([doc.tipo, doc.certeza], ['consulta', 'conferir'], 'só o documento decide: a conferir');
    assert.match(doc.trecho, /orientação/);
});

const DOC = `SOLICITAÇÃO DE PARECER - PP 09999.000.111/2026
Requerente: Promotoria de Justiça Especializada de Santa Cruz do Sul;
Excelentíssimo(a) Senhor(a) Promotor(a) de Justiça:
De ordem da Promotora de Justiça, encaminho o presente expediente. Solicito parecer deste Centro de Apoio acerca da regularidade da dispensa de licitação realizada pelo Município de Vera Cruz para aquisição de merenda. Atenciosamente.`;

test('proposta completa a partir da tarefa e do documento', () => {
    const c = S.configSim({});
    const [a] = S.lerTarefas(LISTA);
    const p = S.proporCampos(a, DOC, c, S.MATERIAS_PADRAO);
    assert.equal(p.tipo.tipo, 'consulta');
    assert.equal(p.campos.consulente.valor, 'Promotoria de Justiça Especializada de Santa Cruz do Sul');
    assert.equal(p.campos.consulente.certeza, 'certo');
    assert.equal(p.campos.local.valor, 'Vera Cruz', 'o município dos fatos, não o da promotoria');
    assert.equal(p.campos.local.certeza, 'certo');
    assert.equal(p.campos.entrada.valor, '2026-11-03');
    assert.equal(p.campos.materia_categoria.valor, 'Proteção da moralidade e do patrimônio público');
    assert.equal(p.campos.materia_subcategoria.valor, 'Licitações');
    assert.match(p.campos.objeto.valor, /dispensa de licitação/);
    assert.ok(p.lido.documento);
});

test('proposta sem documento: origem, comarca e aviso', () => {
    const c = S.configSim({});
    const t = { numero: '1', descricao: 'Consulta sobre nepotismo', origem: 'PROMOTORIA DE JUSTIÇA DE PELOTAS', grupo: '', escaninho: '', desde: '', situacao: '', tarefa: '' };
    const p = S.proporCampos(t, '', c, S.MATERIAS_PADRAO);
    assert.equal(p.campos.consulente.valor, 'Promotoria de Justiça de Pelotas');
    assert.equal(p.campos.consulente.certeza, 'provavel');
    assert.equal(p.campos.local.valor, 'Pelotas');
    assert.equal(p.campos.local.certeza, 'provavel');
    assert.equal(p.campos.materia_subcategoria.valor, 'Agentes Públicos');
    assert.equal(p.campos.entrada.valor, '');
    assert.ok(p.avisos.some((a) => /Sem texto/.test(a)));
});

test('matéria fora das matérias do órgão é ignorada', () => {
    const c = S.configSim({});
    const t = { numero: '1', descricao: 'Consulta sobre licitação', origem: '', grupo: '', escaninho: '', desde: '', situacao: '', tarefa: '' };
    const p = S.proporCampos(t, '', c, { 'Outra matéria': [] });
    assert.equal(p.campos.materia_categoria.valor, '');
});

test('nomes institucionais e municípios', () => {
    assert.equal(S.tituloInstitucional('PROMOTORIA DE JUSTIÇA DE NOVA ESPERANÇA DO SUL'), 'Promotoria de Justiça de Nova Esperança do Sul');
    assert.equal(S.tituloInstitucional('CAO DO MPRS'), 'CAO do MPRS');
    assert.equal(S.municipioEm('Prefeitura de Santa Cruz do Sul'), 'Santa Cruz do Sul', 'o nome mais longo');
    assert.equal(S.municipioEm('nada aqui'), '');
    assert.equal(S.municipioEm('Tribunal de Contas do Estado do Rio Grande do Sul'), '', 'o estado não é o município de Rio Grande');
    assert.equal(S.municipioEm('Prefeitura de Rio Grande'), 'Rio Grande');
    assert.equal(S.tituloInstitucional('Controladoria - CGU, TCE/RS'), 'Controladoria - CGU, TCE/RS', 'já com minúsculas: fica como veio');
});

test('configuração: limpa, padrão e arquivo para outro órgão', () => {
    const c = S.configSim({ ativo: true, listaUrl: 'http://inseguro', procedimentoUrl: 'https://x.br/p', maxCaracteres: 10, palavras: { consulta: ['  a  ', 'a', ''] } });
    assert.equal(c.ativo, true);
    assert.equal(c.listaUrl, S.SIM_PADRAO.listaUrl, 'só https');
    assert.equal(c.procedimentoUrl, S.SIM_PADRAO.procedimentoUrl, 'precisa de {numero}');
    assert.equal(c.maxCaracteres, 5000);
    assert.deepEqual(c.palavras.consulta, ['a']);
    assert.equal(c.ia.ativo, false);
    const comIa = S.configSim({ ia: { ativo: true, modelos: [{ provedor: 'p', modelo: 'm' }, { provedor: 'p', modelo: 'm' }] } });
    assert.equal(comIa.ia.modelos.length, 1);
    assert.equal(comIa.ia.ativo, true);
    const arq = S.paraExportar(comIa);
    assert.equal(arq.config.ativo, undefined);
    assert.equal(arq.config.ia, undefined);
    const aqui = S.configSim({ ativo: true });
    const novo = S.deArquivo(JSON.parse(JSON.stringify({ ...arq, config: { ...arq.config, sistemaExpediente: 'SIM-X' } })), aqui);
    assert.equal(novo.sistemaExpediente, 'SIM-X');
    assert.equal(novo.ativo, true, 'mantém o liga/desliga daqui');
    assert.throws(() => S.deArquivo({ formato: 'outro' }, aqui));
});

test('matérias do órgão personalizadas', () => {
    assert.equal(S.materiasDoOrgao({}), S.MATERIAS_PADRAO);
    assert.deepEqual(S.materiasDoOrgao({ matterSettings: { custom: true, categories: ['A'], subcategories: { A: ['x', ''] } } }), { A: ['x'] });
});

test('resposta da IA só com valores válidos', () => {
    const r = S.lerRespostaIA('texto {"tipo":"Consulta","consulente":"Promotoria X","local":"pelotas","materia_categoria":"cível","materia_subcategoria":"Família","objeto":"Pede parecer.","motivo":"diz"} fim', S.MATERIAS_PADRAO);
    assert.equal(r.tipo, 'consulta');
    assert.equal(r.local, 'Pelotas');
    assert.equal(r.materia_categoria, 'Cível');
    assert.equal(r.materia_subcategoria, 'Família');
    const ruim = S.lerRespostaIA('{"tipo":"talvez","local":"Lisboa","materia_categoria":"Inventada"}', S.MATERIAS_PADRAO);
    assert.deepEqual([ruim.tipo, ruim.local, ruim.materia_categoria], ['', '', '']);
    assert.equal(S.lerRespostaIA('sem json', S.MATERIAS_PADRAO).tipo, '');
});

// Página do procedimento com a MESMA estrutura da real (ids do SIM conferidos em 14/12/2026), dados inventados.
const linhaEvento = (i, ordem, data, descr, mov, doc) => `<tr data-ri="${i}"><td><div class="mp-descr-int"><span id="tabView:eventoTable:${i}:outDataEvento" class="mp-descr-title">${data}</span> <br><span id="tabView:eventoTable:${i}:pgDescricaoEvento" class="mp-descr-text"><span id="tabView:eventoTable:${i}:j_idt9:0:outDescricaoEvento" class="mp-textohtml" title="${descr}">${descr}</span></span> <br>${mov ? `<span id="tabView:eventoTable:${i}:linkMovimentos" class="mp-descr-text">${mov}</span>` : ''}</div></td><td><span id="tabView:eventoTable:${i}:outNumeroOrdemEvento">${ordem}</span></td><td>${doc ? `<span id="tabView:eventoTable:${i}:panelDocumentosAnexados"><a id="tabView:eventoTable:${i}:lnkDownloadDocumento" href="${doc.href}" target="_blank"><span id="tabView:eventoTable:${i}:outNomeDocumentoAnexado">${doc.nome}</span></a></span>` : ''}</td></tr>`;
const PAGINA = `<html><head><title>SIM - Pedido de orienta&ccedil;&atilde;o - PP 09999.000.111/2026</title></head><body>
<input id="tabView:accInformacoes:inTituloProcedimento:input" type="text" value="Pedido de orientação - PP 09999.000.111/2026">
<span id="tabView:accInformacoes:linkClasseAssunto" class="mp-descr-text">Procedimento de Gestão Administrativa (1) / Apoio Jurídico (2)</span>
<table><tbody>
${linhaEvento(0, '0003', '12/12/2026', '', 'Encaminhamento a Órgão Interno (3)', { nome: 'Encaminhamento', href: 'https://sistemas.mp.rs.gov.br/sim-adm/download?docId=3%40SIN&amp;docNome=Encaminhamento' })}
${linhaEvento(1, '0002', '10/12/2026', ' ', 'Requerimento / Solicitação (4)', { nome: 'Registro', href: 'https://sistemas.mp.rs.gov.br/sim-adm/download?docId=2%40SIN&amp;docNome=Registro' })}
${linhaEvento(2, '0001', '10/12/2026', 'Promotor de Justiça da Promotoria de Justiça de Ijuí - Fulano', '', null)}
${linhaEvento(3, '0004', '13/12/2026', 'Outro', 'Juntada (5)', { nome: 'Ofício', href: 'https://outro.site/download?x=1' })}
</tbody></table>
<tbody id="tabView:sujeitos:sujeitosTable:tablefield_data"><tr><td><span id="tabView:sujeitos:sujeitosTable:tablefield:0:nomeSujeitoOut" class="mp-descr-title">Promotoria de Justiça de Ijuí</span></td>
<td><input id="tabView:sujeitos:sujeitosTable:tablefield:0:tipoSujeito:combo" type="text" value="Requerente" readonly></td></tr></tbody>
</body></html>`;

test('página do procedimento: eventos, documentos e sujeitos', () => {
    const p = S.lerProcedimento(PAGINA);
    assert.equal(p.titulo, 'Pedido de orientação - PP 09999.000.111/2026');
    assert.match(p.classeAssunto, /Apoio Jurídico/);
    assert.deepEqual(p.eventos.map((e) => e.ordem), ['0001', '0002', '0003', '0004']);
    assert.equal(p.eventos[1].movimento, 'Requerimento / Solicitação (4)');
    assert.equal(p.eventos[1].documentos[0].href, 'https://sistemas.mp.rs.gov.br/sim-adm/download?docId=2%40SIN&docNome=Registro');
    assert.equal(p.eventos[2].data, '2026-12-12');
    assert.deepEqual(p.sujeitos, [{ nome: 'Promotoria de Justiça de Ijuí', tipo: 'Requerente' }]);
    const docs = S.documentosParaLer(p, S.configSim({}));
    assert.deepEqual(docs.map((d) => d.nome), ['Registro'], 'sem encaminhamento e sem endereço de fora do SIM');
    const t = { numero: '09999.000.222/2026', descricao: p.titulo, origem: '', grupo: '', escaninho: '', desde: '', situacao: '', tarefa: '' };
    const prop = S.proporCampos(t, '', S.configSim({}), S.MATERIAS_PADRAO, p);
    assert.equal(prop.tipo.tipo, 'consulta');
    assert.deepEqual([prop.campos.consulente.valor, prop.campos.consulente.certeza], ['Promotoria de Justiça de Ijuí', 'certo']);
    assert.equal(prop.campos.local.valor, 'Ijuí');
    assert.deepEqual([prop.campos.entrada.valor, prop.campos.entrada.certeza], ['2026-12-12', 'provavel'], 'data do encaminhamento ao órgão');
    assert.equal(prop.lido.documento, false);
});

test('Conector de PC: pedido só com endereço do SIM configurado', () => {
    const P = require('../lib/registros/simPC');
    const cfg = S.configSim({});
    assert.deepEqual(P.origensDoSim(cfg), ['https://sistemas.mp.rs.gov.br']);
    const base = cfg.listaUrl;
    assert.deepEqual(P.dadosDoPedido('sim_lista', { url: base, base, extra: 'x', espera: 999 }, cfg), { base, url: base, espera: 60 });
    assert.equal(cfg.esperaSegundos, 15, 'padrão da paciência com o SIM');
    assert.equal(S.configSim({ esperaSegundos: 1 }).esperaSegundos, 5);
    const d = P.dadosDoPedido('sim_baixar', { href: 'https://sistemas.mp.rs.gov.br/sim-adm/download?docId=1', base, maxPaginas: 999 }, cfg);
    assert.equal(d.maxPaginas, 300);
    assert.throws(() => P.dadosDoPedido('sim_pagina', { url: 'https://exemplo.com/x', base }, cfg), /fora do SIM/);
    assert.throws(() => P.dadosDoPedido('sim_lista', { url: base }, cfg), /fora do SIM/, 'sem base');
    assert.throws(() => P.dadosDoPedido('outro', { url: base, base }, cfg), /desconhecido/);
});
