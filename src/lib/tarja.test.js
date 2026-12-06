// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { emPixels, resumoTarjas, retangulo } from './tarja.js';

test('retângulo em qualquer direção, preso à página, e clique solto não vira tarja', () => {
    assert.deepEqual(retangulo({ x: 0.5, y: 0.6 }, { x: 0.25, y: 0.25 }), { x: 0.25, y: 0.25, w: 0.25, h: 0.35 });
    assert.deepEqual(retangulo({ x: -0.2, y: 0.5 }, { x: 0.5, y: 1.4 }), { x: 0, y: 0.5, w: 0.5, h: 0.5 });
    assert.equal(retangulo({ x: 0.3, y: 0.3 }, { x: 0.302, y: 0.5 }), null);
});

test('em pixels, arredonda para fora', () => {
    assert.deepEqual(emPixels({ x: 0.25, y: 0.5, w: 0.25, h: 0.125 }, 800, 800), { x: 200, y: 400, w: 200, h: 100 });
    const p = emPixels({ x: 0.1234, y: 0.5678, w: 0.0011, h: 0.0011 }, 999, 777);
    assert.ok(p.x <= 0.1234 * 999 && p.x + p.w >= (0.1234 + 0.0011) * 999);
    assert.ok(p.y <= 0.5678 * 777 && p.y + p.h >= (0.5678 + 0.0011) * 777);
});

test('resumo', () => {
    assert.equal(resumoTarjas({}), 'Nenhuma tarja');
    assert.equal(resumoTarjas({ 1: [{}], 3: [{}, {}], 4: [] }), '3 tarjas em 2 páginas');
    assert.equal(resumoTarjas({ 2: [{}] }), '1 tarja em 1 página');
});
