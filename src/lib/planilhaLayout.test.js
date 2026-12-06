// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { ordemValida, moverColuna } from './planilhaLayout.js';

test('ordem guardada, sem colunas que sumiram e com as novas no fim', () => {
    assert.deepEqual(ordemValida(['c', 'x', 'a'], ['a', 'b', 'c']), ['c', 'a', 'b']);
    assert.deepEqual(ordemValida(null, ['a', 'b']), ['a', 'b']);
});

test('mover coluna', () => {
    const o = ['numero', 'a', 'b', 'c'];
    assert.deepEqual(moverColuna(o, 'b', -1, ['numero']), ['numero', 'b', 'a', 'c']);
    assert.deepEqual(moverColuna(o, 'c', 1, ['numero']), o, 'não passa do fim');
    assert.deepEqual(moverColuna(o, 'a', -1, ['numero']), o, 'não troca com a fixa');
    assert.deepEqual(moverColuna(o, 'numero', 1, ['numero']), o, 'a fixa não sai');
    assert.deepEqual(moverColuna(o, 'c', -1, ['numero'], (id) => id !== 'b'), ['numero', 'c', 'b', 'a'], 'pula a escondida');
    assert.deepEqual(moverColuna(o, 'a', 1, ['numero'], (id) => id === 'a' || id === 'numero'), o, 'nenhuma visível adiante');
});
