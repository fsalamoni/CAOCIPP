// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACOES_EM_BLOCO, emPartes, membrosComuns, podeSelecionar } from './emBloco.js';

test('em bloco: só a administração ou quem gere a unidade do processo marca', () => {
    const p = { id: '1', unidade_atual: 'u1', status: 'em_tramitacao' };
    assert.equal(podeSelecionar({ isAdmin: true }, p), true);
    assert.equal(podeSelecionar({ gestorDe: ['u1'] }, p), true);
    assert.equal(podeSelecionar({ gestorDe: ['u2'] }, p), false);
    assert.equal(podeSelecionar({ isAdmin: true }, { ...p, status: 'excluido' }), false);
    assert.equal(podeSelecionar(null, p), false);
});

test('em bloco: responsável só entre os lotados em todas as unidades marcadas', () => {
    const estado = {
        unidades: [{ id: 'u1', membros_uids: ['a', 'b'] }, { id: 'u2', membros_uids: ['b', 'c'] }],
        membros: [{ uid: 'a', nome: 'A' }, { uid: 'b', nome: 'B' }, { uid: 'c', nome: 'C' }],
    };
    assert.deepEqual(membrosComuns(estado, [{ unidade_atual: 'u1' }, { unidade_atual: 'u2' }]).map((m) => m.uid), ['b']);
    assert.deepEqual(membrosComuns(estado, [{ unidade_atual: 'u1' }]).map((m) => m.uid), ['a', 'b']);
    assert.deepEqual(membrosComuns(estado, []), []);
});

test('em bloco: partes de 20 e dados de cada ato', () => {
    assert.deepEqual(emPartes([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
    const ac = Object.fromEntries(ACOES_EM_BLOCO.map((a) => [a.id, a]));
    assert.equal(ac.tramitar.falta({}), 'Escolha a unidade de destino.');
    assert.equal(ac.situacao.falta({ status: 'arquivado', motivo: '  ' }), 'Informe o motivo.');
    assert.deepEqual(ac.situacao.dados({ status: 'arquivado', motivo: 'fim' }), { status: 'arquivado', motivo: 'fim' });
    assert.deepEqual(ac.atribuir.dados({}), { responsavel_uid: null });
    assert.equal(ac.avancar.servidor, 'avancarFase');
});
