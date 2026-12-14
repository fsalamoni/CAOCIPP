// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABAS_CONFIG, ABAS_IA, GRUPOS_CONFIG, abaValida, destinoConfig, ehAbaIA, grupoDaAba, gruposDoOrgao, passosImplantacao, proximoPasso, requisitoDaAba } from './labConfigGrupos.js';

const ANTIGAS = ['acervo', 'acervo_ia', 'fontes', 'pastas', 'assistente', 'perso', 'avaliacao',
    'qualidade', 'acoes', 'memoria', 'conectores', 'automacao', 'agente', 'governanca', 'acesso'];

test('as abas de antes continuam, cada uma numa seção do Painel; a IA ficou na seção dela', () => {
    assert.deepEqual(GRUPOS_CONFIG.map((g) => g.id), ['assistente', 'acervo', 'qualidade_ia', 'automacoes_assistente']);
    assert.deepEqual(ABAS_IA.map(([v]) => v), ['provedores', 'modelos', 'orcamento', 'uso']);
    assert.ok(ABAS_IA.every(([v]) => ehAbaIA(v) && !grupoDaAba(gruposDoOrgao({ apoio: true }), v)));
    const ids = ABAS_CONFIG.map(([v]) => v);
    assert.deepEqual([...ids].sort(), [...ANTIGAS].sort());
    assert.equal(new Set(ids).size, ids.length, 'sem aba repetida');
    assert.deepEqual(GRUPOS_CONFIG.find((g) => g.id === 'assistente').abas.map(([v]) => v), ['acesso', 'assistente', 'perso', 'memoria', 'agente', 'acoes', 'conectores']);
});

test('Análise preliminar só no órgão concedido, em Qualidade e governança', () => {
    assert.equal(grupoDaAba(gruposDoOrgao(), 'analise'), null);
    assert.equal(grupoDaAba(gruposDoOrgao({ apoio: true }), 'analise').id, 'qualidade_ia');
    const acervo = gruposDoOrgao().find((g) => g.id === 'acervo');
    assert.equal(abaValida(acervo, 'xyz'), 'acervo', 'aba desconhecida abre a primeira da seção');
    assert.equal(abaValida(acervo, 'assistente'), 'acervo', 'aba de outra seção não vale aqui');
    assert.equal(abaValida(acervo, 'acervo_ia'), 'acervo_ia');
});

test('requisito de cada aba', () => {
    const g = gruposDoOrgao();
    assert.equal(requisitoDaAba(g, 'acervo_ia'), 'acervo');
    assert.equal(requisitoDaAba(g, 'pastas'), 'acervo');
    assert.equal(requisitoDaAba(g, 'conectores'), 'assistente');
    assert.equal(requisitoDaAba(g, 'automacao'), 'assistente');
    assert.equal(requisitoDaAba(g, 'agente'), 'agente_tela');
    assert.equal(requisitoDaAba(g, 'acesso'), null);
});

test('link antigo (?secao=laboratorio&aba=…) acha a seção nova', () => {
    assert.deepEqual(destinoConfig('pastas'), { secao: 'acervo', aba: 'pastas' });
    assert.deepEqual(destinoConfig('conectores'), { secao: 'assistente', aba: 'conectores' });
    assert.deepEqual(destinoConfig('governanca'), { secao: 'qualidade_ia', aba: 'governanca' });
    assert.deepEqual(destinoConfig('analise'), { secao: 'qualidade_ia', aba: 'analise' });
    assert.deepEqual(destinoConfig('automacao'), { secao: 'automacoes_assistente', aba: 'automacao' });
    assert.deepEqual(destinoConfig('orcamento'), { secao: 'ia', aba: 'orcamento' });
    assert.deepEqual(destinoConfig('tribunal_jurimetria'), { secao: 'jurimetria', aba: 'fechamento' });
    assert.deepEqual(destinoConfig('modulo'), { secao: 'assistente', aba: null });
    assert.deepEqual(destinoConfig(null), { secao: 'assistente', aba: null });
});

test('passos da implantação e próximo passo', () => {
    assert.deepEqual(passosImplantacao({}).filter((p) => p.feito), []);
    assert.equal(proximoPasso({}).id, 'ia');
    const ia = { provedores: 1, modelos: 3, orcamento: true, assistente_pronto: false };
    const estado = { ia_ativa: true, laboratorio: { ativo: true, acervo: { ativo: true }, assistente: { ativo: false } }, ia };
    assert.deepEqual(passosImplantacao(estado).filter((p) => p.feito).map((p) => p.id), ['ia', 'provedor', 'modelos', 'orcamento', 'acervo']);
    assert.equal(proximoPasso(estado), null, 'sem o Assistente, os modelos dele não são essenciais');
    const comAssistente = { ...estado, laboratorio: { ...estado.laboratorio, assistente: { ativo: true } } };
    assert.equal(proximoPasso(comAssistente).id, 'assistente_modelos');
    assert.equal(proximoPasso({ ...comAssistente, ia: { ...ia, assistente_pronto: true } }), null);
    assert.equal(proximoPasso({ ...estado, ia: { ...ia, orcamento: false } }).aba, 'orcamento');
    assert.equal(destinoConfig(proximoPasso({}).aba).secao, 'ia', 'ligar a IA leva à seção da IA');
});
