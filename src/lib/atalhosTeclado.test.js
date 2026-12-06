// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { ehCampo, proximoIndice } from './atalhosTeclado.js';

test('andar na lista: começa na primeira (J) ou na última (K) e para nas pontas', () => {
    assert.equal(proximoIndice(-1, 5, 1), 0);
    assert.equal(proximoIndice(-1, 5, -1), 4);
    assert.equal(proximoIndice(2, 5, 1), 3);
    assert.equal(proximoIndice(4, 5, 1), 4);
    assert.equal(proximoIndice(0, 5, -1), 0);
    assert.equal(proximoIndice(-1, 0, 1), -1);
});

test('campos de texto não recebem atalho de uma letra', () => {
    assert.equal(ehCampo({ tagName: 'INPUT' }), true);
    assert.equal(ehCampo({ tagName: 'SELECT' }), true);
    assert.equal(ehCampo({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(ehCampo({ tagName: 'TR' }), false);
    assert.equal(ehCampo(null), false);
});
