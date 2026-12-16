// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARGEM, janelaDoPersonagem, lugarDaJanela, lugarDoPersonagem, normalizarLugar, pertoDoPe, pontoJanela, pontoPersonagem, tamanhoJanela } from './agenteLugar.js';

const PC = { w: 1440, h: 900 };
const lado = 80;

test('sem lugar guardado, fica no canto do órgão', () => {
    assert.deepEqual(pontoPersonagem(null, PC, lado, false), { left: 1440 - 80 - 24, top: 900 - 80 - 24 });
    assert.deepEqual(pontoPersonagem(null, PC, lado, true), { left: 24, top: 796 });
});

test('solto num ponto, volta ao mesmo ponto', () => {
    const tam = tamanhoJanela(null, PC);
    const l = lugarDoPersonagem({ left: 600, top: 300 }, lado, tam, PC);
    assert.deepEqual(pontoPersonagem(l, PC, lado, false), { left: 600, top: 300 });
    assert.equal(l.jx, null);
});

test('janela abre por cima do personagem, presa ao canto da borda mais próxima', () => {
    const tam = { w: 420, h: 600 };
    // embaixo à direita: os cantos de baixo-direita coincidem
    let j = janelaDoPersonagem({ left: 1300, top: 780 }, lado, tam, PC);
    assert.deepEqual(j, { left: 1300 + 80 - 420, top: 780 + 80 - 600 });
    // em cima à esquerda: cantos de cima-esquerda coincidem
    j = janelaDoPersonagem({ left: 100, top: 90 }, lado, tam, PC);
    assert.deepEqual(j, { left: 100, top: 90 });
});

test('janela arrastada: reabre no mesmo ponto e o personagem fica no canto dela', () => {
    const tam = { w: 420, h: 600 };
    const l = lugarDaJanela({ left: 200, top: 120 }, tam, lado, PC);
    const p = pontoPersonagem(l, PC, lado, false);
    assert.deepEqual(pontoJanela(l, PC, tamanhoJanela(l, PC), p, lado), { left: 200, top: 120 });
    assert.deepEqual(p, { left: 200, top: 120 }); // janela no alto à esquerda: personagem no canto de cima-esquerda
    const l2 = lugarDaJanela({ left: 900, top: 250 }, tam, lado, PC);
    assert.deepEqual(pontoPersonagem(l2, PC, lado, false), { left: 900 + 420 - 80, top: 250 + 600 - 80 });
});

test('tela menor: o mesmo lugar relativo e nunca fora da tela', () => {
    const tam = tamanhoJanela(null, PC);
    const l = lugarDoPersonagem({ left: 1440 - 80 - MARGEM, top: 400 }, lado, tam, PC);
    const pequena = { w: 1024, h: 600 };
    const p = pontoPersonagem(l, pequena, lado, false);
    assert.equal(p.left, 1024 - 80 - MARGEM);
    assert.ok(p.top >= MARGEM && p.top + lado <= pequena.h - MARGEM);
    const t = tamanhoJanela({ w: 2000, h: 2000 }, pequena);
    assert.deepEqual(t, { w: 1024 - 16, h: 600 - 16 });
    const j = pontoJanela(lugarDaJanela({ left: 5000, top: -50 }, t, lado, pequena), pequena, t, p, lado);
    assert.deepEqual(j, { left: MARGEM, top: MARGEM });
});

test('dado estranho do servidor é ignorado', () => {
    assert.equal(normalizarLugar(null), null);
    assert.equal(normalizarLugar('x'), null);
    assert.equal(normalizarLugar({}), null);
    assert.deepEqual(normalizarLugar({ px: 7, py: -1, jx: 0.5, w: 'a', h: 500 }), { px: 1, py: 0, jx: null, jy: null, w: null, h: 500 });
});

test('respiro embaixo só com o personagem perto do pé', () => {
    assert.equal(pertoDoPe({ left: 0, top: 796 }, lado, PC), true);
    assert.equal(pertoDoPe({ left: 0, top: 300 }, lado, PC), false);
});
