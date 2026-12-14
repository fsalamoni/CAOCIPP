import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumo, situacao, textoMeuGasto, usa } from './acessoAssistente.js';
import { usaAssistente } from './organizationModules.js';

test('textoMeuGasto: só com limite, mês e dia', () => {
    assert.equal(textoMeuGasto(null), '');
    assert.equal(textoMeuGasto({ mes_brl: 3, hoje_brl: 1, limite_mes_brl: 0, limite_dia_brl: 0 }), '');
    assert.equal(textoMeuGasto({ mes_brl: 3.5, hoje_brl: 1, limite_mes_brl: 20, limite_dia_brl: 0 }), ' Seu gasto com IA: R$ 3,50 de R$ 20,00 neste mês.');
    assert.match(textoMeuGasto({ mes_brl: 3, hoje_brl: 1, limite_mes_brl: 20, limite_dia_brl: 2 }), /neste mês; R\$ 1,00 de R\$ 2,00 hoje\.$/);
});

test('situação: dono sempre; bloquear vence; liberar vale fora da regra; lotação só nas marcadas', () => {
    const pessoas = { modo: 'pessoas', unidades: [] };
    const lot = { modo: 'lotacoes', unidades: ['un1'] };
    assert.equal(situacao(pessoas, { dono: true }, 'bloquear'), 'dono');
    assert.equal(situacao({ modo: 'todos', unidades: [] }, { unidades: [] }, 'bloquear'), 'bloqueado');
    assert.equal(situacao(pessoas, { unidades: [] }, 'liberar'), 'atribuicao');
    assert.equal(situacao(pessoas, { unidades: [] }, 'regra'), null);
    assert.equal(situacao(lot, { unidades: ['un2', 'un1'] }, 'regra'), 'lotacao');
    assert.equal(situacao(lot, { unidades: ['un2'] }, 'regra'), null);
    assert.equal(usa('bloqueado'), false);
});

test('resumo conta quem usa e por quê, com as escolhas da tela por cima das gravadas', () => {
    const membros = [
        { uid: 'a', dono: true, unidades: [], escolha: 'regra' },
        { uid: 'b', unidades: ['un1'], escolha: 'regra' },
        { uid: 'c', unidades: [], escolha: 'liberar' },
        { uid: 'd', unidades: ['un1'], escolha: 'regra' },
    ];
    assert.deepEqual(resumo({ modo: 'lotacoes', unidades: ['un1'] }, membros, { d: 'bloquear' }), { total: 4, usam: 3, pela_regra: 1, por_nome: 1, bloqueados: 1 });
});

test('menu e agente: vale o estado do servidor; sem ele, a atribuição', () => {
    assert.equal(usaAssistente({ uso_assistente: 'todos' }, { role: 'member' }), true);
    assert.equal(usaAssistente({ uso_assistente: 'bloqueado' }, { role: 'member', permissions: { laboratorio_usar: true } }), false);
    assert.equal(usaAssistente({ uso_assistente: null }, { role: 'member', permissions: { laboratorio_usar: true } }), false);
    assert.equal(usaAssistente(undefined, { role: 'member', permissions: { laboratorio_usar: true } }), true);
    assert.equal(usaAssistente(undefined, { role: 'creator' }), true);
    assert.equal(usaAssistente(undefined, { role: 'member' }), false);
});
