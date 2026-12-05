// Laboratório 6.73: catálogo conferido com o provedor (preço, o que saiu) e custo cobrado pelo provedor.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/shared/labCatalogo');
const ia = require('../lib/laboratorio/ia');

const M = (id, entrada, saida, extra = {}) => ({ id, nome: id.toUpperCase(), capacidades: ['texto'], entrada, saida, ...extra });
const usados = (...ids) => (id) => ids.includes(id);

test('preço do provedor substitui o do catálogo e a mudança diz quantas vezes', () => {
    const r = C.atualizarCatalogo([M('a', 1, 2, { notas: { extracao: 9, sintese: 9, raciocinio: 9, redacao: 9 }, cache_leitura: 0.1 })], [M('a', 10, 20, { contexto: 200000 })], { publicaPreco: true, emUso: usados('a') });
    assert.deepEqual([r.catalogo[0].entrada, r.catalogo[0].saida, r.catalogo[0].contexto], [10, 20, 200000]);
    assert.equal(r.catalogo[0].cache_leitura, undefined, 'preço de cache que o provedor não informa mais sai');
    assert.equal(r.catalogo[0].notas.extracao, 9, 'a nota ajustada pelo órgão fica');
    assert.deepEqual(r.mudancas, [{ id: 'a', nome: 'A', tipo: 'preco', em_uso: true, de: [1, 2], para: [10, 20], fator: 10 }]);
    assert.equal(C.mudancasGraves(r.mudancas).length, 1);
    assert.match(C.textoDaMudanca(r.mudancas[0]), /entrada de US\$ 1 para US\$ 10.*10 vezes o preço anterior/);
});

test('sem preço na lista do provedor, o preço guardado fica', () => {
    const r = C.atualizarCatalogo([M('a', 1, 2)], [{ id: 'a', nome: 'a', capacidades: ['texto'] }], { publicaPreco: false, emUso: usados() });
    assert.deepEqual([r.catalogo[0].entrada, r.catalogo[0].saida, r.mudancas.length], [1, 2, 0]);
});

test('modelo que saiu: sem uso é tirado; em uso fica marcado, uma vez só; e volta', () => {
    const atual = [M('fica', 1, 1), M('saiu-usado', 1, 1), M('saiu-livre', 1, 1)];
    const r = C.atualizarCatalogo(atual, [M('fica', 1, 1)], { publicaPreco: true, emUso: usados('saiu-usado') });
    assert.deepEqual(r.catalogo.map((m) => m.id), ['fica', 'saiu-usado']);
    assert.deepEqual(r.fora, ['saiu-usado']);
    assert.deepEqual(r.mudancas.map((m) => [m.id, m.tipo]), [['saiu-usado', 'saiu'], ['saiu-livre', 'removido']]);
    const r2 = C.atualizarCatalogo(r.catalogo, [M('fica', 1, 1)], { publicaPreco: true, emUso: usados('saiu-usado'), foraAntes: r.fora });
    assert.deepEqual([r2.mudancas.length, r2.fora], [0, ['saiu-usado']], 'não avisa de novo todo dia');
    const r3 = C.atualizarCatalogo(r.catalogo, [M('fica', 1, 1), M('saiu-usado', 1, 1)], { publicaPreco: true, emUso: usados('saiu-usado'), foraAntes: r.fora });
    assert.deepEqual([r3.mudancas.map((m) => m.tipo), r3.fora], [['voltou'], []]);
});

test('lista vazia do provedor não apaga o catálogo', () => {
    assert.throws(() => C.atualizarCatalogo([M('a', 1, 1)], [], { publicaPreco: true, emUso: usados() }), /lista vazia/);
});

test('queda de preço e modelo sem uso não pedem aviso', () => {
    const r = C.atualizarCatalogo([M('a', 10, 10), M('b', 1, 1)], [M('a', 5, 5), M('b', 9, 9)], { publicaPreco: true, emUso: usados('a') });
    assert.deepEqual(C.mudancasGraves(r.mudancas), []);
    assert.match(C.textoDaMudanca(r.mudancas[0]), /50% mais barato/);
});

test('custo cobrado: lido da resposta do provedor; divergência do estimado', () => {
    assert.equal(ia.custoDoProvedor({ cost: 0.0123 }), 0.0123);
    assert.equal(ia.custoDoProvedor({ cost: 0 }), 0, 'modelo gratuito cobra zero de verdade');
    assert.equal(ia.custoDoProvedor({ prompt_tokens: 10 }), undefined);
    assert.equal(ia.custoDoProvedor({ cost: '0.5' }), undefined);
    assert.equal(ia.custoDoProvedor({ cost: -1 }), undefined);
    assert.equal(C.diverge(1, 0.1), true);
    assert.equal(C.diverge(0.1, 1), true);
    assert.equal(C.diverge(1, 0.9), false);
    assert.equal(C.diverge(0.5, 0), true, 'cobrado com tabela zerada');
    assert.equal(C.diverge(0.0001, 0), false, 'centésimos de centavo não contam');
});
