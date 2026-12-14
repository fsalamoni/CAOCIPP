// 6.91: quem usa o assistente (regra do órgão + atribuição + bloqueio) e limite próprio de gasto.
const test = require('node:test');
const assert = require('node:assert/strict');
const AC = require('../lib/shared/labAcesso');
const { motivoSemOrcamento } = require('../lib/shared/labProvedores');

const membro = (uid, extra = {}) => ({ user_id: uid, role: 'member', permissions: {}, ...extra });

test('sem regra gravada: só quem tem a atribuição (comportamento de antes) e o criador', () => {
    const a = AC.acessoDe({});
    assert.deepEqual(a, { modo: 'pessoas', unidades: [], bloqueados: [] });
    assert.equal(AC.motivoAcesso(a, membro('u1')), null);
    assert.equal(AC.motivoAcesso(a, membro('u1', { permissions: { laboratorio_usar: true } })), 'atribuicao');
    assert.equal(AC.motivoAcesso(a, { user_id: 'dono', role: 'creator' }), 'dono');
    assert.equal(AC.motivoAcesso(a, null), null);
});

test('todos: qualquer membro; bloqueado vence a regra e a atribuição, nunca o criador', () => {
    const a = AC.acessoDe({ laboratorio: { acesso: { modo: 'todos', bloqueados: ['u2', 'dono', '../x'] } } });
    assert.deepEqual(a.bloqueados, ['u2', 'dono']);
    assert.equal(AC.motivoAcesso(a, membro('u1')), 'todos');
    assert.equal(AC.motivoAcesso(a, membro('u2', { permissions: { laboratorio_usar: true } })), 'bloqueado');
    assert.equal(AC.liberado('bloqueado'), false);
    assert.equal(AC.motivoAcesso(a, { user_id: 'dono', role: 'creator' }), 'dono');
});

test('lotações: só quem está lotado numa unidade marcada', () => {
    const a = AC.acessoDe({ laboratorio: { acesso: { modo: 'lotacoes', unidades: ['un1'] } } });
    assert.equal(AC.precisaUnidades(a), true);
    assert.equal(AC.motivoAcesso(a, membro('u1'), ['un2', 'un1']), 'lotacao');
    assert.equal(AC.motivoAcesso(a, membro('u1'), ['un2']), null);
    // Unidades só valem no modo lotações.
    assert.deepEqual(AC.acessoDe({ laboratorio: { acesso: { modo: 'todos', unidades: ['un1'] } } }).unidades, []);
});

test('regra da tela: modo obrigatório; lotações pedem ao menos uma', () => {
    assert.throws(() => AC.regraLimpa({ modo: 'x' }), AC.InvalidoAcesso);
    assert.throws(() => AC.regraLimpa({ modo: 'lotacoes', unidades: [] }), /ao menos uma lotação/);
    assert.deepEqual(AC.regraLimpa({ modo: 'todos', unidades: ['un1'] }), { modo: 'todos', unidades: [] });
    assert.deepEqual(AC.regraLimpa({ modo: 'lotacoes', unidades: ['un1', 'un1'] }), { modo: 'lotacoes', unidades: ['un1'] });
});

test('escolha por pessoa: regra, liberar (atribuição) ou bloquear', () => {
    const a = AC.acessoDe({ laboratorio: { acesso: { modo: 'pessoas', bloqueados: ['u3'] } } });
    assert.equal(AC.escolhaDe(a, membro('u1')), 'regra');
    assert.equal(AC.escolhaDe(a, membro('u2', { permissions: { laboratorio_usar: true } })), 'liberar');
    assert.equal(AC.escolhaDe(a, membro('u3')), 'bloquear');
    assert.deepEqual(AC.escolhasLimpas({ u1: 'liberar', u2: 'nada', '../x': 'bloquear', u3: 'bloquear' }), { u1: 'liberar', u3: 'bloquear' });
});

test('limite próprio: até o orçamento do órgão; o do dia não passa o do mês; null volta ao padrão', () => {
    assert.deepEqual(AC.limitesLimpos({ u1: { mes_brl: '50', dia_brl: 5 }, u2: null }, 1000), { u1: { mes_brl: 50, dia_brl: 5 }, u2: null });
    assert.throws(() => AC.limitesLimpos({ u1: { mes_brl: 2000 } }, 1000), /orçamento mensal/);
    assert.throws(() => AC.limitesLimpos({ u1: { mes_brl: 10, dia_brl: 20 } }, 1000), /no dia/);
    assert.throws(() => AC.limitesLimpos({ u1: { mes_brl: -1 } }, 1000), AC.InvalidoAcesso);
});

test('orçamento: o limite próprio substitui o padrão por pessoa do órgão', () => {
    const base = { fonte: 'orgao', orcamento: { mensal_brl: 100, pessoa_mes_brl: 10, pessoa_dia_brl: 0 }, uid: 'u1', dia: '05', uso: { orgao_brl: 20, pessoas: { u1: { mes_brl: 15 } } } };
    assert.match(motivoSemOrcamento(base), /neste mês acabou/);
    assert.equal(motivoSemOrcamento({ ...base, limitePessoa: { mes_brl: 30, dia_brl: 0 } }), null);
    // Limite próprio 0 = sem limite para a pessoa (o do órgão continua valendo).
    assert.equal(motivoSemOrcamento({ ...base, limitePessoa: { mes_brl: 0, dia_brl: 0 } }), null);
    assert.match(motivoSemOrcamento({ ...base, limitePessoa: { mes_brl: 12, dia_brl: 0 } }), /neste mês acabou/);
});
