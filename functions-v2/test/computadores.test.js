// Computadores do órgão: o que o Conector de PC serve em cada módulo. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../lib/shared/computadores');

const FECH_OK = { ativo: true, modos: { pc: true } };
const LAB_OK = { laboratorio: { ativo: true, acervo: { ativo: true }, assistente: { ativo: true } } };
const ids = (r) => r.map((x) => x.id);

test('sem flag nenhuma: seção some e não há capacidades', () => {
    assert.equal(c.secaoDisponivel({}), false);
    assert.deepEqual(c.capacidadesDosComputadores({ flags: {}, org: LAB_OK, jurimetriaAtiva: true, fechamento: FECH_OK }), []);
});

test('só a flag do tribunal: eproc sem Laboratório', () => {
    const flags = { automacoes_tribunal_enabled: true };
    assert.equal(c.secaoDisponivel(flags), true);
    const r = c.capacidadesDosComputadores({ flags, org: {}, jurimetriaAtiva: true, fechamento: FECH_OK });
    assert.deepEqual(ids(r), ['eproc']);
    assert.equal(r[0].ligada, true);
    assert.equal(r[0].falta, '');
});

test('eproc diz o primeiro passo que falta', () => {
    const flags = { automacoes_tribunal_enabled: true };
    const f = (jurimetriaAtiva, fechamento) => c.capacidadesDosComputadores({ flags, org: {}, jurimetriaAtiva, fechamento })[0];
    assert.match(f(false, FECH_OK).falta, /Jurimetria está desligada/);
    assert.match(f(true, { ativo: false, modos: { pc: true } }).falta, /Ligue o fechamento/);
    assert.match(f(true, { ativo: true, modos: { pc: false } }).falta, /Conector de PC/);
});

test('flag do Laboratório: pastas e scripts seguem o Laboratório do órgão', () => {
    const flags = { laboratorio_enabled: true };
    const lig = c.capacidadesDosComputadores({ flags, org: LAB_OK, jurimetriaAtiva: false, fechamento: FECH_OK });
    assert.deepEqual(ids(lig), ['pastas', 'scripts']);
    assert.ok(lig.every((x) => x.ligada));
    const des = c.capacidadesDosComputadores({ flags, org: {}, jurimetriaAtiva: false, fechamento: FECH_OK });
    assert.ok(des.every((x) => !x.ligada && /Laboratório está desligado/.test(x.falta)));
});

test('quem configura e ações repassadas', () => {
    assert.deepEqual([...c.PERMISSOES_CONFIGURAR], ['configure_integracoes', 'configure_laboratorio']);
    for (const a of ['pc_codigo', 'pc_revogar', 'emergencia', 'pc_config']) assert.ok(c.ACOES_COMPUTADORES.has(a));
    assert.equal(c.ACOES_COMPUTADORES.has('script_rodar'), false);
});
