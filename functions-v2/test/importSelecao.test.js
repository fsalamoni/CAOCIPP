// Escolha linha a linha do que a importação de júris grava.
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarSelecao } = require('../lib/import/fromExcelJuris');

test('sem seleção, vale o comportamento antigo (tudo)', () => {
    const sel = criarSelecao(undefined);
    assert.equal(sel(2, 'novo'), true);
    assert.equal(sel(9, 'conflito'), true);
});

test('todas exceto e somente as listadas, por situação', () => {
    const sel = criarSelecao({
        novo: { todas: true, linhas: [3] },
        mais_recente: { todas: false, linhas: [7, '8'] },
        invalido: { todas: true },
    });
    assert.equal(sel(2, 'novo'), true);
    assert.equal(sel(3, 'novo'), false);
    assert.equal(sel(7, 'mais_recente'), true);
    assert.equal(sel(8, 'mais_recente'), true);
    assert.equal(sel(9, 'mais_recente'), false);
    // Situação não enviada = nenhuma linha.
    assert.equal(sel(4, 'atualizacao'), false);
    assert.equal(sel(4, 'historico'), false);
    // Inválido nunca é gravável; "sem mudança" não grava dado próprio.
    assert.equal(sel(5, 'invalido'), false);
    assert.equal(sel(6, 'sem_mudanca'), true);
});

test('seleção vazia não grava nada', () => {
    const sel = criarSelecao({});
    for (const s of ['novo', 'atualizacao', 'conflito', 'mais_recente', 'historico']) {
        assert.equal(sel(2, s), false);
    }
});
