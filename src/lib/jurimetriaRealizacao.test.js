// Realização do júri no cliente: lista do órgão, "Pendente" e aparência.
// Espelha functions-v2/test/realizacao.test.js. Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveJurimetriaSettings, resolveRealizacoes, realizacaoMeta, realizacoesDoOrgao,
    comportamentoDaRealizacao, valorDeNovaRealizacao, JURIMETRIA_REALIZACOES_PADRAO,
} from '../constants/jurimetria.js';

test('órgão sem configuração e órgão configurado antes desta versão têm Pendente', () => {
    assert.deepEqual(resolveJurimetriaSettings({}).realizacoes.map((o) => o.value),
        ['realizado', 'pendente', 'redesignado', 'cancelado']);
    const antigo = resolveJurimetriaSettings({ jurimetriaSettings: { comarcas: ['X'] } });
    assert.ok(antigo.realizacoes.some((o) => o.value === 'pendente'));
});

test('lista do órgão: nativas não somem, comportamento vem do valor, ordem é a do órgão', () => {
    const lista = resolveRealizacoes([
        { value: 'pendente:aguardando_pauta', label: 'Aguardando pauta', comportamento: 'cancelado' },
        { value: 'realizado', label: 'Julgado' },
        { value: 'lixo' },
    ]);
    assert.equal(lista[0].value, 'pendente:aguardando_pauta');
    assert.equal(lista[0].comportamento, 'pendente');
    assert.equal(lista[1].label, 'Julgado');
    assert.equal(lista.length, 5);
});

test('aparência e rótulo seguem a lista do órgão; valor fora da lista não some', () => {
    const settings = { realizacoes: resolveRealizacoes([{ value: 'realizado', label: 'Julgado' }]) };
    assert.equal(realizacaoMeta('', settings).label, 'Julgado', 'ausente = realizado');
    assert.equal(realizacaoMeta('pendente', settings).label, 'Pendente');
    assert.match(realizacaoMeta('pendente', settings).badge, /sky/);
    const orfa = realizacaoMeta('cancelado:reu_falecido', settings);
    assert.equal(orfa.comportamento, 'cancelado');
    assert.equal(orfa.label, 'reu_falecido');
    assert.equal(realizacoesDoOrgao(undefined).length, JURIMETRIA_REALIZACOES_PADRAO.length);
});

test('nova opção: valor carrega o comportamento', () => {
    assert.equal(valorDeNovaRealizacao('Aguardando Pauta!', 'pendente'), 'pendente:aguardando_pauta');
    assert.equal(valorDeNovaRealizacao('', 'pendente'), '');
    assert.equal(valorDeNovaRealizacao('x', 'outro'), '');
    assert.equal(comportamentoDaRealizacao('redesignado:pedido_defesa'), 'redesignado');
    assert.equal(comportamentoDaRealizacao(undefined), 'realizado');
});
