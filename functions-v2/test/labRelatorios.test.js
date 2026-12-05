// Laboratório, 6.72: relatórios e planilhas pelo assistente (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../lib/shared/labRelatorios');
const G = require('../lib/shared/labAgente');

const linhas = [
    { 'Número PGEA': '1/2026', 'Situação': 'Pendente', 'Entrada': '2026-01-10', 'Responsável': 'Ana', 'Arquivamento': '', 'Urgente': 'Sim', 'Objeto': 'Merenda' },
    { 'Número PGEA': '2/2026', 'Situação': 'Arquivado', 'Entrada': '2026-01-20', 'Responsável': 'Ana', 'Arquivamento': '2026-01-30', 'Urgente': 'Não', 'Objeto': 'Transporte' },
    { 'Número PGEA': '3/2026', 'Situação': 'Arquivado', 'Entrada': '2026-02-01', 'Responsável': 'Bruno', 'Arquivamento': '2026-02-21', 'Urgente': 'Não', 'Objeto': '=SOMA(A1)' },
    { 'Número PGEA': '4/2026', 'Situação': 'Pendente', 'Entrada': '2026-02-05', 'Responsável': '', 'Arquivamento': '', 'Urgente': 'Não', 'Objeto': 'Obra; "ponte"' },
];

test('pedido: tema por id ou apelido; sem tema, nada', () => {
    assert.equal(R.temaDe('consultas'), 'consultas');
    assert.equal(R.temaDe('Processo Eletrônico'), 'processo_eletronico');
    assert.equal(R.temaDe('convênios'), 'parcerias');
    assert.equal(R.temaDe('qualquer coisa'), null);
    assert.equal(R.specLimpa({ sobre: 'x' }), null);
    assert.deepEqual(R.specLimpa({ sobre: 'expedientes', desde: '2026-01-01', ate: 'ontem', texto: 7 }), { sobre: 'expedientes', texto: '7', situacao: '', responsavel: '', agrupar: '', desde: '2026-01-01', ate: '' });
});

test('pergunta que pede relatório roda a ferramenta antes do modelo', () => {
    assert.equal(R.pedidoDeRelatorio('Faça uma planilha das consultas pendentes').sobre, 'consultas');
    assert.equal(R.pedidoDeRelatorio('Relatório de desempenho por responsável').sobre, 'desempenho');
    assert.equal(R.pedidoDeRelatorio('Quantas parcerias temos?').sobre, 'parcerias');
    assert.equal(R.pedidoDeRelatorio('Resuma a consulta 12/2026'), null, 'sem pedido de relatório');
    assert.equal(R.pedidoDeRelatorio('Quantos documentos faltam na fila da IA?'), null, 'sem tema');
    assert.equal(R.pedidoDeRelatorio('Faça um relatório automático'), null, '"automático" não é "autos"');
});

test('filtro, agrupamentos e resumo que vai ao modelo', () => {
    const s = R.specLimpa({ sobre: 'consultas', situacao: 'arquivado', agrupar: 'responsavel' });
    const f = R.filtrar(linhas, s, 'Entrada');
    assert.deepEqual(f.map((l) => l['Número PGEA']), ['2/2026', '3/2026']);
    assert.equal(R.filtrar(linhas, R.specLimpa({ sobre: 'consultas', desde: '2026-02-01', ate: '2026-02-03' }), 'Entrada').length, 1);
    assert.equal(R.filtrar(linhas, R.specLimpa({ sobre: 'consultas', responsavel: 'ana', texto: 'merenda' }), 'Entrada').length, 1);
    const gs = R.grupos(linhas, s, 'Entrada');
    assert.equal(gs[0].titulo, 'Por responsável');
    assert.deepEqual(gs[0].itens, [['Ana', 2], ['(sem valor)', 1], ['Bruno', 1]]);
    assert.deepEqual(gs.find((g) => g.titulo === 'Por mês (entrada)').itens, [['2026-01', 2], ['2026-02', 2]]);
    const txt = R.textoResumo(R.tituloDe(s), linhas, gs, ['nota']);
    assert.match(txt, /Total: 4 linha\(s\)/);
    assert.match(txt, /Amostra \(4 de 4\)/);
    assert.ok(txt.length < 2500, 'o modelo recebe resumo, não a planilha');
});

test('desempenho por responsável', () => {
    const d = R.desempenho([{ modulo: 'Consultas', linhas }], '2026-03-01');
    const ana = d.find((x) => x['Responsável'] === 'Ana');
    assert.deepEqual([ana['Recebidos'], ana['Concluídos'], ana['Em aberto'], ana['Urgentes em aberto'], ana['Tempo médio até arquivar (dias)'], ana['Mais antigo em aberto (dias)']], [2, 1, 1, 1, 10, 50]);
    assert.equal(d.find((x) => x['Responsável'] === 'Bruno')['Tempo médio até arquivar (dias)'], 20);
    assert.ok(d.some((x) => x['Responsável'] === '(sem responsável)'));
});

test('arquivos: abas da planilha, CSV seguro e Markdown', () => {
    const s = R.specLimpa({ sobre: 'consultas' });
    const ab = R.abas('T', linhas, R.grupos(linhas, s, 'Entrada'), [], 'hoje');
    assert.deepEqual(ab.map((x) => x.nome), ['Resumo', 'Dados']);
    assert.equal(ab[1].aoa.length, 5);
    const c = R.csv(linhas);
    assert.ok(c.startsWith('﻿Número PGEA;Situação'));
    assert.match(c, /;'=SOMA\(A1\)/, 'fórmula neutralizada');
    assert.match(c, /"Obra; ""ponte"""/);
    assert.match(R.markdown(linhas, R.grupos(linhas, s, 'Entrada'), [], 'hoje'), /## Por situação[\s\S]*## Registros/);
});

test('cor da barra do painel: opcional, com o mesmo contraste', () => {
    const base = { formato: 'circulo', cor: '#4338ca', paginas: 'todas' };
    assert.equal(G.agenteDe({}).cor_barra, '');
    assert.equal(G.agenteLimpo({ ...base, cor_barra: '#0f766e' }).agente.cor_barra, '#0f766e');
    assert.equal(G.agenteLimpo(base).agente.cor_barra, '');
    assert.throws(() => G.agenteLimpo({ ...base, cor_barra: '#fde047' }), /barra clara demais/);
    assert.throws(() => G.agenteLimpo({ ...base, cor_barra: 'azul' }), /#RRGGBB/);
});
