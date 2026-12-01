// Importação da base do Fluxo Recursal: saneamento do lote e dados do caso.
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const imp = require('../lib/secretaria/importarFluxo');

test('lote: chave só com dígitos, sem repetir, curta fica de fora, histórico limitado', () => {
    const lote = imp.sanitizeLote([
        { chave: '5010847-29.2024.8.21.0016', campos: { a: 1 }, fase_id: 'f2', arquivado: true, historico: ['x', '', 'y'] },
        { chave: '50108472920248210016' },
        { chave: '12' },
        { chave: '70037838208', campos: ['nao é objeto'], historico: Array(80).fill('h') },
    ]);
    assert.deepEqual(lote.map((c) => c.chave), ['50108472920248210016', '70037838208']);
    assert.deepEqual([lote[0].fase_id, lote[0].arquivado, lote[0].historico], ['f2', true, ['x', 'y']]);
    assert.deepEqual(lote[1].campos, {});
    assert.equal(lote[1].historico.length, 40);
    assert.equal(lote[1].arquivado, false);
    assert.throws(() => imp.sanitizeLote(Array(imp.MAX_LOTE + 1).fill({ chave: '123456' })), /até/);
    assert.throws(() => imp.sanitizeLote('x'), /Envie/);
});

test('dados do caso: o que o tipo aceita entra; o resto vai ao histórico como veio', () => {
    const form = { campos: [
        { id: 'area', rotulo: 'Área', tipo: 'lista', opcoes: ['Criminal (CR)'] },
        { id: 'prazo', rotulo: 'Prazo fatal', tipo: 'data', opcoes: [] },
        { id: 'preso', rotulo: 'Réu preso', tipo: 'sim_nao', opcoes: [] },
        { id: 'reg', rotulo: 'Registro', tipo: 'registro', opcoes: [] },
    ] };
    const r = imp.camposDoCaso(form, { area: 'CR', prazo: '2026-11-05', preso: 'sim', reg: 'x', outro: 'y' });
    assert.deepEqual(r.campos.map((c) => [c.id, c.valor]), [['prazo', '2026-11-05'], ['preso', true]]);
    assert.deepEqual(r.recusados, ['Área: CR']);
});

test('listas da base: os nomes entram como estão, só acrescentando, com teto e tamanho', () => {
    const form = { campos: [
        { id: 'peca', rotulo: 'Recurso ou peça', tipo: 'lista', opcoes: ['Petição'] },
        { id: 'nome', rotulo: 'Nome', tipo: 'texto', opcoes: [] },
    ] };
    const r = imp.acrescentarOpcoes(form, { peca: ['PETIÇÃO CRIME', 'Petição', ' RECURSO  ESPECIAL ', 'PETIÇÃO CRIME'], nome: ['x'], outro: ['y'] });
    assert.deepEqual(r.campos[0].opcoes, ['Petição', 'PETIÇÃO CRIME', 'RECURSO ESPECIAL']);
    assert.deepEqual(r.acrescentadas, { peca: ['PETIÇÃO CRIME', 'RECURSO ESPECIAL'] });
    assert.equal(r.campos[1], form.campos[1], 'campo que não é lista fica igual');
    assert.deepEqual(imp.acrescentarOpcoes(form, null).acrescentadas, {});
    assert.throws(() => imp.acrescentarOpcoes(form, { peca: ['x'.repeat(81)] }), /80 caracteres/);
    const cheio = { campos: [{ id: 'peca', rotulo: 'Peça', tipo: 'lista', opcoes: Array.from({ length: 100 }, (_, i) => `P${i}`) }] };
    assert.throws(() => imp.acrescentarOpcoes(cheio, { peca: ['nova'] }), /100 opções/);
});
