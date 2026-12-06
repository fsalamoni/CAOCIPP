// Erros e rapidez das telas (telaRegistro): o que entra e como é resumido. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const { mascarar, paginaDe, pilhaCurta, impressao, aparelhoDe, medidasValidas, resumirDesempenho } = require('../lib/platform/tela');

test('mascarar tira e-mail e números longos', () => {
    assert.equal(mascarar('Falha para joao@mp.rs.gov.br no processo 5001234-12.2025'), 'Falha para [e-mail] no processo #-12.#');
    assert.equal(mascarar('x'.repeat(500)).length, 300);
});

test('página é só o primeiro trecho do endereço', () => {
    assert.equal(paginaDe('/ProcessoEletronico?id=abc123'), 'ProcessoEletronico');
    assert.equal(paginaDe('/'), 'Inicio');
    assert.equal(paginaDe('/../../x'), 'outra');
    assert.equal(paginaDe(undefined), 'Inicio');
});

test('pilha fica só com o código do site, sem endereço nem hash', () => {
    const pilha = 'TypeError: x\n    at Ab (https://sigo-caocipp.web.app/assets/Organization-BxYz12Ab.js:12:345)\n    at chrome-extension://abc/inject.js:1:1\n    at y (https://sigo-caocipp.web.app/assets/index-Qw3rTy9u.js?v=1:3:4)';
    assert.deepEqual(pilhaCurta(pilha), ['at Ab (/assets/Organization.js:12:345)', 'at y (/assets/index.js:3:4)']);
});

test('impressão digital ignora números variáveis', () => {
    const a = impressao('Falhou o item 123456', ['at f (/a.js:1:2)']);
    const b = impressao('Falhou o item 999999', ['at f (/a.js:1:2)']);
    const c = impressao('Falhou o item 999999', ['at g (/b.js:1:2)']);
    assert.equal(a, b);
    assert.notEqual(a, c);
});

test('aparelho pela largura', () => {
    assert.equal(aparelhoDe(1366), 'pc');
    assert.equal(aparelhoDe(390), 'celular');
});

test('medidas: só as conhecidas, plausíveis e uma de cada', () => {
    const r = medidasValidas([
        { nome: 'LCP', valor: 1800, nota: 'good' },
        { nome: 'LCP', valor: 9000, nota: 'poor' },
        { nome: 'CLS', valor: 0.05, nota: 'xx' },
        { nome: 'XYZ', valor: 1 },
        { nome: 'INP', valor: -3 },
        { nome: 'TTFB', valor: 'abc' },
    ]);
    assert.deepEqual(r, [{ nome: 'LCP', valor: 1800, nota: 'good' }, { nome: 'CLS', valor: 0.05, nota: 'needs-improvement' }]);
    assert.deepEqual(medidasValidas('x'), []);
});

test('resumo soma os dias, calcula média e % bom, computador primeiro', () => {
    const dias = [
        { paginas: { Inicio: { pc: { LCP: { n: 2, soma: 3000, bom: 2 } }, celular: { LCP: { n: 5, soma: 20000, bom: 1 } } } } },
        { paginas: { Inicio: { pc: { LCP: { n: 2, soma: 5000, bom: 0 }, CLS: { n: 0, soma: 0 } } } } },
    ];
    const r = resumirDesempenho(dias);
    assert.equal(r[0].aparelho, 'pc');
    assert.deepEqual(r[0].medidas, { LCP: { media: 2000, n: 4, bom: 0.5 } });
    assert.equal(r[1].aparelho, 'celular');
    assert.equal(r[1].medidas.LCP.media, 4000);
});
