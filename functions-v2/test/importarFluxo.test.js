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
