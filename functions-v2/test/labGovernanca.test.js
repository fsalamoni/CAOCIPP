// A11: política com versão, aceite, ficha do assistente e relatório mensal.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../lib/shared/labGovernanca');

test('política: versão sobe só quando o texto muda; aceite vale para a versão', () => {
    const v1 = G.politicaNova(null, '  Use com cuidado.\r\n');
    assert.deepEqual(v1, { texto: 'Use com cuidado.', versao: 1 });
    assert.equal(G.politicaNova(v1, 'Use com cuidado.').versao, 1);
    const v2 = G.politicaNova(v1, 'Use com muito cuidado.');
    assert.equal(v2.versao, 2);
    assert.equal(G.politicaNova(v2, '').texto, '');
    assert.throws(() => G.politicaNova(null, 'x'.repeat(G.MAX_POLITICA + 1)), G.InvalidoGovernanca);
    assert.equal(G.precisaAceitar(v2, 1), true);
    assert.equal(G.precisaAceitar(v2, 2), false);
    assert.equal(G.precisaAceitar(null, undefined), false);
    assert.equal(G.precisaAceitar({ texto: '', versao: 3 }, undefined), false);
});

test('mês: validação e mês anterior no fuso de Brasília', () => {
    assert.equal(G.mesValido('2026-12'), '2026-12');
    assert.equal(G.mesValido('2026-13'), '');
    assert.equal(G.mesValido('x'), '');
    assert.equal(G.mesAnterior(new Date('2026-12-01T07:00:00Z')), '2026-11');
    assert.equal(G.mesAnterior(new Date('2027-01-01T05:00:00Z')), '2026-12');
    // 1º/12 às 01h UTC ainda é 30/11 em Brasília: o mês anterior é outubro.
    assert.equal(G.mesAnterior(new Date('2026-12-01T01:00:00Z')), '2026-10');
});

const ficha = {
    orgao: 'Promotoria X', gerado_em: '2026-12-03T10:00:00Z', nome: 'Assistente | teste', descricao: 'Ajuda nas consultas',
    modelos: [{ papel: 'Redator', modelos: ['anthropic/m1'] }, { papel: 'Crítico', modelos: [] }],
    esforcos: [{ nome: 'Rápido', teto_brl: 0.5, critico: false }, { nome: 'Profundo', teto_brl: 3, critico: true }],
    agentes: [{ nome: 'Revisor', descricao: 'revisa', modelos: [] }], skills: ['Ofício'], pipelines: [], perfis: [],
    conectores: ['DataJud'], acoes: [{ nome: 'Criar tarefa', automatico: true }], automacoes: 2,
    orcamento_mensal_brl: 100, retencao_dias: 90, memoria_pessoal: false, cache_respostas: true, cache_semantico: { ligado: true, limiar: 0.95 }, politica_versao: 3,
    avaliacao: { nome: 'Base', nota_media: 7.5, em: '2026-12-02T00:00:00Z' },
};

test('ficha: mostra o que o assistente usa e pode fazer, escapando Markdown', () => {
    const m = G.fichaMarkdown(ficha);
    assert.match(m, /^# Ficha do assistente "Assistente \\\| teste"/);
    assert.match(m, /03\/12\/2026/);
    assert.match(m, /perguntas parecidas: ligado \(só para a mesma pessoa, até 7 dias, semelhança mínima de 95%/);
    assert.match(m, /Redator: anthropic\/m1/);
    assert.doesNotMatch(m, /Crítico:/);
    assert.match(m, /Profundo: teto de R\$ 3,00 por resposta, com crítico/);
    assert.match(m, /Criar tarefa \(pode rodar no modo automático\)/);
    assert.match(m, /Ações automáticas configuradas: 2/);
    assert.match(m, /Orçamento mensal: R\$ 100,00/);
    assert.match(m, /memória pessoal desligada/);
    assert.match(m, /versão 3, aceite exigido/);
    assert.match(m, /nota média 7,5 de 10/);
    const vazio = G.fichaMarkdown({ ...ficha, conectores: [], acoes: [], orcamento_mensal_brl: null, politica_versao: null, avaliacao: null });
    assert.match(vazio, /- nenhum ligado/);
    assert.match(vazio, /não definido/);
    assert.match(vazio, /Política de uso: não publicada/);
    assert.match(vazio, /Nenhuma avaliação feita ainda/);
});

test('relatório: uso, custo, qualidade, ações, conectores e aceites, sem conversa', () => {
    const m = G.relatorioMarkdown({
        orgao: 'Promotoria X', mes: '2026-11', gerado_em: '2026-12-01T07:00:00Z', turnos: 40, pessoas: 5,
        custo_brl: 12.345, economia_brl: 1.5, chamadas: 120, erros: 2,
        por_finalidade: [{ finalidade: 'assistente', chamadas: 100, custo_brl: 11 }], uteis: 9, nao_uteis: 3,
        acoes: { LABORATORIO_ACAO_EXECUTADA: 4, LABORATORIO_ACAO_RECUSADA: 1 }, conectores: { DataJud: 6 },
        aceites: 5, politica_versao: 2, avaliacoes: [{ nome: 'Base', nota_media: 8 }],
    });
    assert.match(m, /^# Relatório do Laboratório: 11\/2026/);
    assert.match(m, /Perguntas ao assistente: 40/);
    assert.match(m, /Custo: R\$ 12,35 \(economia com cache e lote: R\$ 1,50\)/);
    assert.match(m, /\| assistente \| 100 \| R\$ 11,00 \|/);
    assert.match(m, /12 \(75% úteis\)/);
    assert.match(m, /Executadas: 4/);
    assert.match(m, /Recusadas: 1/);
    assert.match(m, /Desfeitas: 0/);
    assert.match(m, /DataJud: 6 uso/);
    assert.match(m, /Versão 2: 5 aceite/);
    assert.match(m, /Avaliação "Base": nota média 8/);
});
