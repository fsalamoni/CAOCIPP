// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lotacoesDeExMembros, lotacoesPorPessoa, papeisDoMembro, responsaveisPorUnidade, resumoEstrutura } from './estruturaOrgao.js';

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

test('lotações de quem já não é membro ativo, só em unidade ativa', () => {
    const e = { ...estado, unidades: [...estado.unidades, { id: 'u4', nome: 'Gabinete', ativa: true, lotacoes: [{ uid: 'z' }] }] };
    assert.deepEqual(lotacoesDeExMembros(e), [{ unidade_id: 'u4', unidade: 'Gabinete', uid: 'z' }]);
    assert.deepEqual(lotacoesDeExMembros(estado), []);
});

test('responsáveis agrupados pela unidade, cada um uma vez, e os sem lotação no fim', () => {
    const members = [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }, { user_id: 'd' }];
    const g = responsaveisPorUnidade(members, estado);
    assert.deepEqual(g.map((x) => [x.nome, x.membros.map((m) => m.user_id)]), [['Assessoria', ['a', 'b']], ['Sem lotação', ['c', 'd']]]);
    assert.equal(responsaveisPorUnidade(members, { unidades: [] }), null);
    assert.equal(responsaveisPorUnidade(members, undefined), null);
});

test('papéis: função de Membros somada às lotações (tipo, atribuição, gestão de unidade que decide)', () => {
    const e = { unidades: [
        { id: 'a', tipo: 'assessoria', ativa: true, lotacoes: [{ uid: 'ana' }] },
        { id: 'g', tipo: 'gabinete', decide: true, ativa: true, lotacoes: [{ uid: 'pro', gestor: true }, { uid: 'gil', atribuicao: 'Assessor Jurídico' }] },
        { id: 's', tipo: 'secretaria', ativa: true, lotacoes: [{ uid: 'sec', atribuicao: 'Secretário' }] },
        { id: 'x', tipo: 'assessoria', ativa: false, lotacoes: [{ uid: 'ex' }] },
    ] };
    const p = (uid, fn) => papeisDoMembro({ user_id: uid, function: fn }, e);
    assert.deepEqual(p('ana'), { assessoria: true, secretaria: false, decisoria: false });
    assert.deepEqual(p('gil'), { assessoria: true, secretaria: false, decisoria: false }, 'lotado no gabinete sem gestão não decide');
    assert.deepEqual(p('pro'), { assessoria: false, secretaria: false, decisoria: true });
    assert.deepEqual(p('sec'), { assessoria: false, secretaria: true, decisoria: false });
    assert.equal(p('ex').assessoria, false, 'unidade inativa não conta');
    assert.equal(p('zé', 'decisória').decisoria, true, 'a função de Membros continua valendo');
    assert.equal(papeisDoMembro({ user_id: 'q', function: 'Assessoria' }, undefined).assessoria, true, 'sem estrutura, só a função');
    assert.equal(papeisDoMembro({ user_id: 'q', function: { x: 1 } }, e).assessoria, false);
});
