// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { deslocar, juntarBlocos, noEditor, tipoLegivel } from './revisaoTexto.js';

const blocos = [{ pos: 1, texto: 'Eu vai na escola.' }, { pos: 20, texto: 'Os documento.' }];

test('junta os parágrafos e volta às posições do editor', () => {
    const { texto, mapa } = juntarBlocos(blocos);
    assert.equal(texto, 'Eu vai na escola.\n\nOs documento.');
    assert.deepEqual(noEditor({ inicio: 3, tamanho: 3 }, mapa), { from: 4, to: 7, original: 'vai' });
    const i = texto.indexOf('documento');
    assert.deepEqual(noEditor({ inicio: i, tamanho: 9 }, mapa), { from: 23, to: 32, original: 'documento' });
});

test('apontamento que atravessa parágrafos fica de fora', () => {
    const { mapa } = juntarBlocos(blocos);
    assert.equal(noEditor({ inicio: 15, tamanho: 6 }, mapa), null);
});

test('troca desloca só o que vem depois', () => {
    const l = deslocar([{ from: 4, to: 7 }, { from: 23, to: 32 }], 4, 7, 'vou');
    assert.deepEqual(l, [{ from: 4, to: 7 }, { from: 23, to: 32 }]);
    assert.deepEqual(deslocar([{ from: 23, to: 32 }], 4, 7, 'vamos'), [{ from: 25, to: 34 }]);
    assert.equal(tipoLegivel('misspelling'), 'Ortografia');
    assert.equal(tipoLegivel('?'), 'Sugestão');
});
