// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { deveRelatar, resumoNavegador } from './telaRegistro.js';

test('erro do SIGO é relatado; ruído e extensão não', () => {
    assert.equal(deveRelatar({ mensagem: "Cannot read properties of undefined (reading 'id')", pilha: 'at x (/assets/index.js:1:2)' }), true);
    assert.equal(deveRelatar({ mensagem: 'ResizeObserver loop completed with undelivered notifications.' }), false);
    assert.equal(deveRelatar({ mensagem: 'Script error.' }), false);
    assert.equal(deveRelatar({ mensagem: 'x', pilha: 'at chrome-extension://abc/a.js:1:1' }), false);
    assert.equal(deveRelatar({ mensagem: '' }), false);
});

test('sem internet, falha de rede não é relatada', () => {
    assert.equal(deveRelatar({ mensagem: 'Failed to fetch', online: false }), false);
    assert.equal(deveRelatar({ mensagem: 'Failed to fetch', online: true }), true);
});

test('navegador resumido', () => {
    assert.equal(resumoNavegador('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), 'Chrome 131 · Windows');
    assert.equal(resumoNavegador('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge 131 · Windows');
    assert.equal(resumoNavegador('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'), 'Safari 17 · iOS');
    assert.equal(resumoNavegador(''), 'Outro navegador');
});
