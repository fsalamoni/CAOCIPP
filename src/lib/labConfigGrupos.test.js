// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABAS_CONFIG, abaValida, buscarConfig, grupoDaAba, gruposDoOrgao, passosImplantacao, requisitoDaAba } from './labConfigGrupos.js';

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

test('passos da implantação', () => {
    assert.deepEqual(passosImplantacao({}, null).filter((p) => p.feito), []);
    const estado = { laboratorio: { ativo: true, acervo: { ativo: true }, assistente: { ativo: false } } };
    const ia = { configurados: { groq: {} }, catalogo: { groq: [{ id: 'm' }] }, orcamento: { mensal_brl: 50 } };
    const feitos = passosImplantacao(estado, ia).filter((p) => p.feito).map((p) => p.id);
    assert.deepEqual(feitos, ['modulo', 'provedor', 'modelos', 'orcamento', 'acervo']);
    // Chave, modelos e orçamento da plataforma contam para o órgão autorizado.
    const plat = { configurados: {}, catalogo: {}, plataforma: { provedores: ['groq'], catalogo: { groq: [{ id: 'm' }] }, orcamento_brl: 10 } };
    assert.equal(passosImplantacao(estado, plat).filter((p) => p.obrigatorio && !p.feito).length, 0);
});
