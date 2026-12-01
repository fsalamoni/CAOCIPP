// npm test (functions-v2)
const test = require('node:test');
const assert = require('node:assert/strict');
const b = require('../lib/secretaria/emBloco');

test('em bloco: ids sem repetir, com teto, e nada vazio', () => {
    assert.deepEqual(b.idsDoBloco(['a', 'b', 'a', '', null]), ['a', 'b']);
    assert.throws(() => b.idsDoBloco([]), /Selecione/);
    assert.throws(() => b.idsDoBloco('x'), /Selecione/);
    assert.throws(() => b.idsDoBloco(Array.from({ length: b.MAX_BLOCO + 1 }, (_, i) => `p${i}`)), /até 20/);
});

test('em bloco: só os dados do ato, os mesmos para todos (sem fase escolhida)', () => {
    assert.deepEqual(b.dadosDoBloco('atribuir', { responsavel_uid: 'u1', fase_id: 'f9' }), { responsavel_uid: 'u1' });
    assert.deepEqual(b.dadosDoBloco('atribuir', {}), { responsavel_uid: null }, 'tirar o responsável');
    assert.deepEqual(b.dadosDoBloco('tramitar', { unidade_destino: 'u2', fase_id: 'f9', minutas: ['d1'] }), { unidade_destino: 'u2', motivo: '' });
    assert.deepEqual(b.dadosDoBloco('avancarFase', { fase_id: 'f9', motivo: 'm' }), { motivo: 'm' });
    assert.deepEqual(b.dadosDoBloco('alterarStatus', { status: 'sobrestado', motivo: 'aguarda STF' }), { status: 'sobrestado', motivo: 'aguarda STF' });
    assert.deepEqual(b.dadosDoBloco('urgencia', { urgente: 'sim', motivo: 'm' }), { urgente: false, motivo: 'm' });
    assert.throws(() => b.dadosDoBloco('excluir', {}), /inválida/);
    assert.ok(b.ACOES_EM_BLOCO.includes('tramitar'));
});
