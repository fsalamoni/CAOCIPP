// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarConferidor, versaoNoAr } from './novaVersao.js';

const resposta = (corpo, ok = true) => async () => ({ ok, json: async () => corpo });

test('lê a versão publicada; falha vira null', async () => {
    assert.equal(await versaoNoAr(resposta({ versao: 'abc' })), 'abc');
    assert.equal(await versaoNoAr(resposta({}, false)), null);
    assert.equal(await versaoNoAr(resposta({ versao: '' })), null);
    assert.equal(await versaoNoAr(async () => { throw new Error('offline'); }), null);
});

test('avisa uma vez só, e só quando muda', async () => {
    let avisos = 0;
    let noAr = 'v1';
    const conferir = criarConferidor('v1', () => { avisos += 1; }, async () => ({ ok: true, json: async () => ({ versao: noAr }) }));
    assert.equal(await conferir(), false);
    noAr = 'v2';
    assert.equal(await conferir(), true);
    assert.equal(await conferir(), false);
    assert.equal(avisos, 1);
    assert.equal(await criarConferidor('', () => { avisos += 1; }, resposta({ versao: 'v9' }))(), false, 'sem versão no código, não confere');
});
