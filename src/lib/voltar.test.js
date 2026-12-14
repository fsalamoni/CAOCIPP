import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destinoDepoisDeEntrar, temPaginaAnterior } from './voltar.js';

test('depois de entrar, volta à página que pediu o login', () => {
    assert.equal(destinoDepoisDeEntrar({ de: '/Organization?id=a&tab=processes' }), '/Organization?id=a&tab=processes');
    assert.equal(destinoDepoisDeEntrar({ de: '/ProcessoEletronico?org=a&p=b#autos' }), '/ProcessoEletronico?org=a&p=b#autos');
});

test('sem página de origem válida, vai ao início', () => {
    for (const de of [undefined, '', 'Organization', '//outro-site.com/x', 'https://outro-site.com', '/Landing', '/Landing?x=1', '/']) {
        assert.equal(destinoDepoisDeEntrar(de === undefined ? undefined : { de }), '/Dashboard', String(de));
    }
});

test('página anterior no SIGO: pelo índice do histórico do React Router', () => {
    globalThis.window = { history: { state: null } };
    assert.equal(temPaginaAnterior(), false);
    window.history.state = { idx: 0 };
    assert.equal(temPaginaAnterior(), false);
    window.history.state = { idx: 3 };
    assert.equal(temPaginaAnterior(), true);
    delete globalThis.window;
});
