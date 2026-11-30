// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lotacoesPorPessoa, resumoEstrutura } from './estruturaOrgao.js';

const estado = {
    orgaos: [{ id: 'o1', ativo: true }, { id: 'o2', ativo: false }],
    membros: [{ uid: 'a', nome: 'Bruna' }, { uid: 'b', nome: 'Ana' }, { uid: 'c', nome: 'Carlos' }],
    unidades: [
        { id: 'u1', nome: 'Secretaria', ativa: true, lotacoes: [{ uid: 'a', atribuicao: 'Chefe', gestor: true }], pedidos: [{ uid: 'c' }] },
        { id: 'u2', nome: 'Assessoria', ativa: true, lotacoes: [{ uid: 'a' }, { uid: 'b', atribuicao: 'Analista' }] },
        { id: 'u3', nome: 'Antiga', ativa: false, lotacoes: [{ uid: 'c' }], pedidos: [{ uid: 'x' }] },
    ],
};

test('resumo: órgãos ativos, unidades ativas, lotados e pedidos só de unidade ativa', () => {
    assert.deepEqual(resumoEstrutura(estado), { orgaos: 1, unidades: 2, lotados: 2, semLotacao: 1, pedidos: 1 });
    assert.deepEqual(resumoEstrutura(null), { orgaos: 0, unidades: 0, lotados: 0, semLotacao: 0, pedidos: 0 });
});

test('pessoas em ordem de nome, com as lotações (ativas primeiro) e quem está sem', () => {
    const l = lotacoesPorPessoa(estado);
    assert.deepEqual(l.map((p) => p.nome), ['Ana', 'Bruna', 'Carlos']);
    assert.deepEqual(l[1].lotacoes.map((x) => [x.unidade, x.gestor]), [['Assessoria', false], ['Secretaria', true]]);
    assert.deepEqual(l[2].lotacoes.map((x) => [x.unidade, x.ativa]), [['Antiga', false]]);
});
