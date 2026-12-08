// Fechamento do mês: configuração do órgão, validação do que volta do computador
// e montagem das linhas da importação.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/shared/tribunal/fechamentoConfig');
const J = require('../lib/shared/jurimetria');

test('configuração: padrão desligado, valores fora do aceitável voltam ao padrão', () => {
    const p = C.sanitizeFechamento(undefined);
    assert.equal(p.ativo, false);
    assert.equal(p.campoPesquisa, 'txtNumProcessoPesquisaRapida');
    assert.equal(p.retencaoDias, 90);
    const c = C.sanitizeFechamento({
        ativo: true, eprocUrl: 'http://malicioso.com/', campoPesquisa: 'x" onload="y',
        intervaloSegundos: 0, retencaoDias: 9999, modos: { pc: false },
        seletores: { tabelaEventos: 'tblEventosNovo' },
    });
    assert.equal(c.ativo, true);
    assert.equal(c.eprocUrl, C.FECHAMENTO_PADRAO.eprocUrl);
    assert.equal(c.campoPesquisa, 'txtNumProcessoPesquisaRapida');
    assert.equal(c.intervaloSegundos, 3, 'nunca mais rápido que 3 s');
    assert.equal(c.retencaoDias, 365);
    assert.deepEqual(c.modos, { pc: false, extensao: true });
    assert.equal(c.seletores.tabelaEventos, 'tblEventosNovo');
    assert.equal(C.sanitizeFechamento({ eprocUrl: 'https://eproc2g.tjrs.jus.br/eproc/' }).eprocUrl, 'https://eproc2g.tjrs.jus.br/eproc/');
});

test('configuração: regras de tipo só com siglas do órgão e expressões seguras', () => {
    const c = C.sanitizeFechamento({ regras: { tipos: [
        { sigla: 'F', padroes: ['feminic[ií]dio', '(a+)+$', '['] },
        { sigla: 'XYZ', padroes: ['qualquer'] },
        { sigla: 'T', padroes: [] },
    ], tipoPadrao: 'FC', toleranciaDias: 50 } }, { siglas: ['F', 'FC', 'T'] });
    assert.deepEqual(c.regras.tipos, [{ sigla: 'F', padroes: ['feminic[ií]dio'] }]);
    assert.equal(c.regras.tipoPadrao, 'FC');
    assert.equal(c.regras.toleranciaDias, 30);
    assert.equal(C.padraoSeguro('(a+)+$'), false);
    assert.equal(C.padraoSeguro('tr[áa]fico'), true);
});

test('settings da Jurimetria levam o fechamento, com as listas do órgão', () => {
    const s = J.resolveJurimetriaSettings({ jurimetriaSettings: { fechamento: { ativo: true } } });
    assert.equal(s.fechamento.ativo, true);
    assert.ok(s.fechamento.regras.tipos.length >= 6);
    assert.equal(J.resolveJurimetriaSettings({}).fechamento.ativo, false);
});

test('proposta do computador: só o que o SIGO aceita', () => {
    const p = C.sanitizeProposta({
        situacao: 'hack', campos: {
            realizacao: { valor: 'realizado', certeza: 'certo', trecho: 'x'.repeat(5000), fonte: 'Evento 9' },
            horario: { valor: '25h99', certeza: 'certo' },
            promotor: { valor: '<script>alert(1)</script>', certeza: 'certo' },
            resultado: { valor: 'PROCEDÊNCIA', certeza: 'inventada', candidatos: ['A', 'B'] },
        }, avisos: ['a', 1, null], extra: 'ignorado',
    });
    assert.equal(p.situacao, 'sem_sessao');
    assert.equal(p.campos.realizacao.valor, 'realizado');
    assert.ok(p.campos.realizacao.trecho.length <= 810);
    assert.equal(p.campos.horario.valor, '');
    assert.equal(p.campos.horario.certeza, 'conferir');
    assert.equal(p.campos.promotor.valor, '');
    assert.equal(p.campos.resultado.certeza, 'conferir');
    assert.deepEqual(p.campos.resultado.candidatos, ['A', 'B']);
    assert.equal(p.campos.tipo.valor, '');
    assert.deepEqual(p.avisos, ['a', '1']);
    assert.equal('extra' in p, false);
});

test('proposta do computador: resultado e tipo do crime só das listas do órgão', () => {
    const listas = { resultados: ['PROCEDÊNCIA', 'IMPROCEDÊNCIA'], tipos: ['HQ', 'FEM'] };
    const p = C.sanitizeProposta({ situacao: 'ok', campos: {
        resultado: { valor: 'PROCEDÊNCIA', certeza: 'certo', candidatos: ['PROCEDÊNCIA', 'INVENTADO'] },
        tipo: { valor: 'XYZ', certeza: 'certo', trecho: 'art. 121' },
    } }, listas);
    assert.equal(p.campos.resultado.valor, 'PROCEDÊNCIA');
    assert.equal(p.campos.resultado.certeza, 'certo');
    assert.deepEqual(p.campos.resultado.candidatos, ['PROCEDÊNCIA']);
    assert.equal(p.campos.tipo.valor, '');
    assert.equal(p.campos.tipo.certeza, 'conferir');
    assert.equal(p.campos.tipo.trecho, 'art. 121');
});

test('linha da importação: "a conferir" fica de fora; ajuste da pessoa vale', () => {
    const campo = (valor, certeza) => ({ valor, certeza, trecho: '', fonte: '' });
    const proposta = { situacao: 'ok', avisos: [], campos: {
        realizacao: campo('realizado', 'certo'),
        resultado: campo('IMPROCEDÊNCIA', 'conferir'),
        promotor: campo('Fulano de Tal', 'certo'),
        horario: campo('18h45', 'provavel'),
        tipo: campo('FC', 'conferir'),
    } };
    const cfg = C.sanitizeFechamento({ realizacoes: { realizado: 'realizado' } });
    const item = { numero_processo: '5000001-11.2025.8.21.0001', data_juri: '2026-12-15', proposta };
    assert.deepEqual(C.linhaDaImportacao(item, cfg), {
        'Número do processo': '5000001-11.2025.8.21.0001', 'Data do júri': '2026-12-15',
        'Realização': 'realizado', 'Promotor': 'Fulano de Tal', 'Horário de conclusão': '18h45',
    });
    const ajustado = C.linhaDaImportacao({ ...item, ajustes: { resultado: 'IMPROCEDÊNCIA-MP', promotor: '' } }, cfg);
    assert.equal(ajustado['Espécie'], 'IMPROCEDÊNCIA-MP');
    assert.equal('Promotor' in ajustado, false, 'ajuste vazio = não usar');
    // Nada lido com segurança: sem linha.
    const nada = { situacao: 'sem_sessao', avisos: [], campos: { realizacao: campo('', 'conferir'), resultado: campo('', 'conferir'), promotor: campo('', 'conferir'), horario: campo('', 'conferir'), tipo: campo('', 'conferir') } };
    assert.equal(C.linhaDaImportacao({ ...item, proposta: nada }, cfg), null);
});

test('registro de automações: um módulo, extensível', () => {
    assert.equal(C.AUTOMACOES_TRIBUNAL[0].id, 'jurimetria.fechamento_mes');
    assert.deepEqual(C.AUTOMACOES_TRIBUNAL[0].modos, ['pc', 'extensao']);
    assert.equal(C.FLAG_AUTOMACOES_TRIBUNAL, 'automacoes_tribunal_enabled');
});
