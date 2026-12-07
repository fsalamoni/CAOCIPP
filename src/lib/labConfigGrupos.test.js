// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABAS_CONFIG, abaValida, buscarConfig, grupoDaAba, gruposDoOrgao, passosImplantacao, proximoPasso, requisitoDaAba } from './labConfigGrupos.js';

const ANTIGAS = ['modulo', 'provedores', 'modelos', 'orcamento', 'acervo', 'acervo_ia', 'fontes', 'pastas', 'assistente', 'perso', 'avaliacao',
    'qualidade', 'acoes', 'memoria', 'conectores', 'automacao', 'agente', 'governanca', 'uso'];

test('toda aba de antes continua no endereço, em um só grupo', () => {
    const ids = ABAS_CONFIG.map(([v]) => v);
    assert.deepEqual([...ids].sort(), [...ANTIGAS].sort());
    assert.equal(new Set(ids).size, ids.length, 'sem aba repetida');
});

test('Análise preliminar só no órgão concedido, em Qualidade e governança', () => {
    assert.equal(grupoDaAba(gruposDoOrgao(), 'analise'), null);
    assert.equal(grupoDaAba(gruposDoOrgao({ apoio: true }), 'analise').id, 'qualidade');
    assert.equal(abaValida(gruposDoOrgao(), 'analise'), 'modulo');
    assert.equal(abaValida(gruposDoOrgao(), 'xyz'), 'modulo');
    assert.equal(abaValida(gruposDoOrgao(), 'uso'), 'uso');
});

test('requisito de cada aba', () => {
    const g = gruposDoOrgao();
    assert.equal(requisitoDaAba(g, 'modulo'), null);
    assert.equal(requisitoDaAba(g, 'modelos'), 'modulo');
    assert.equal(requisitoDaAba(g, 'pastas'), 'acervo');
    assert.equal(requisitoDaAba(g, 'conectores'), 'assistente');
    assert.equal(requisitoDaAba(g, 'agente'), 'agente_tela');
});

test('busca por nome, por texto do guia e sem acento', () => {
    const g = gruposDoOrgao();
    assert.deepEqual(buscarConfig(g, 'orcamento').map((r) => r.aba), ['orcamento']);
    assert.deepEqual(buscarConfig(g, 'cpf', { assistente: 'troca de CPF, CNPJ' }).map((r) => r.aba), ['assistente']);
    const r = buscarConfig(g, 'modelos', { acervo_ia: 'Modelos que leem imagens' }).map((x) => x.aba);
    assert.equal(r[0], 'modelos', 'nome da aba vem antes do texto do guia');
    assert.ok(r.includes('acervo_ia'));
    assert.deepEqual(buscarConfig(g, ' '), []);
});

test('passos da implantação e próximo passo', () => {
    assert.deepEqual(passosImplantacao({}).filter((p) => p.feito), []);
    assert.equal(proximoPasso({}).aba, 'modulo');
    const ia = { provedores: 1, modelos: 3, orcamento: true, assistente_pronto: false };
    const estado = { laboratorio: { ativo: true, acervo: { ativo: true }, assistente: { ativo: false } }, ia };
    assert.deepEqual(passosImplantacao(estado).filter((p) => p.feito).map((p) => p.id), ['modulo', 'provedor', 'modelos', 'orcamento', 'acervo']);
    assert.equal(proximoPasso(estado), null, 'sem o Assistente, os modelos dele não são essenciais');
    const comAssistente = { ...estado, laboratorio: { ...estado.laboratorio, assistente: { ativo: true } } };
    assert.equal(proximoPasso(comAssistente).id, 'assistente_modelos');
    assert.equal(proximoPasso({ ...comAssistente, ia: { ...ia, assistente_pronto: true } }), null);
    assert.equal(proximoPasso({ ...estado, ia: { ...ia, orcamento: false } }).aba, 'orcamento');
});

test('Automações do tribunal: grupo só com a flag, depois dos outros, pede o módulo', () => {
    assert.equal(grupoDaAba(gruposDoOrgao(), 'tribunal_jurimetria'), null);
    assert.equal(abaValida(gruposDoOrgao(), 'tribunal_jurimetria'), 'modulo');
    const g = gruposDoOrgao({ tribunal: true });
    assert.equal(g.at(-1).id, 'tribunal');
    assert.equal(abaValida(g, 'tribunal_jurimetria'), 'tribunal_jurimetria');
    assert.equal(requisitoDaAba(g, 'tribunal_jurimetria'), 'modulo');
    assert.ok(!ABAS_CONFIG.some(([a]) => a === 'tribunal_jurimetria'));
});
