// Nota dos modelos do catálogo: estimada, ajustada, medida e custo-benefício.
const test = require('node:test');
const assert = require('node:assert/strict');
const NM = require('../lib/shared/labNotasModelos');
const PV = require('../lib/shared/labProvedores');

const m = (id, extra = {}) => ({ id, nome: id, capacidades: ['texto'], ...extra });

test('nota estimada: nível, tamanho, raciocínio, contexto e quem não tem nota', () => {
    assert.equal(NM.nivelDe(m('openai/gpt-4o-mini')), 'rapido');
    assert.equal(NM.nivelDe(m('anthropic/claude-opus-4')), 'premium');
    assert.equal(NM.nivelDe(m('x/qualquer', { nivel: 'premium' })), 'premium', 'o cadastro manda');
    assert.equal(NM.tamanhoDe(m('google/gemma-3-27b-it')), 27);
    assert.equal(NM.tamanhoDe(m('qwen/qwen3-235b-a22b')), 235);
    assert.equal(NM.tamanhoDe(m('openai/gpt-4.1')), null);
    assert.deepEqual(NM.notasEstimadas(m('anthropic/claude-opus-4')), { extracao: 7, sintese: 9, raciocinio: 9, redacao: 9 });
    const pequeno = NM.notasEstimadas(m('google/gemma-3-4b-it'));
    assert.ok(Object.values(pequeno).every((x) => x <= 5), 'modelo de 4B tem teto');
    const rac = NM.notasEstimadas(m('deepseek/deepseek-r1'));
    assert.ok(rac.raciocinio === 10 && rac.extracao === 6);
    assert.equal(NM.notasEstimadas(m('x/y', { recursos: ['json'] })).extracao, 8);
    assert.equal(NM.notasEstimadas(m('x/y', { contexto: 1_000_000 })).sintese, 8);
    assert.equal(NM.notasEstimadas({ id: 'text-embedding-3-small', nome: 'e', capacidades: ['embedding'] }), null);
    assert.equal(NM.geral({ extracao: 10, sintese: 10, raciocinio: 0, redacao: 0 }), 4);
});

test('nota ajustada passa pela limpeza do catálogo; recursos vêm do OpenRouter', () => {
    const limpo = PV.limparModelo({ id: 'a/b', capacidades: ['texto'], notas: { extracao: 5, sintese: 6, raciocinio: 7, redacao: 8 }, recursos: ['json', 'xyz'], notas_estimadas: { extracao: 1 } });
    assert.deepEqual(limpo.notas, { extracao: 5, sintese: 6, raciocinio: 7, redacao: 8 });
    assert.deepEqual(limpo.recursos, ['json']);
    assert.equal(limpo.notas_estimadas, undefined, 'a estimada não é gravada');
    assert.equal(PV.limparModelo({ id: 'a/b', notas: { extracao: 11, sintese: 6, raciocinio: 7, redacao: 8 } }).notas, undefined, 'fora de 1 a 10');
    const prov = Object.values(PV.PROVEDORES).find((p) => p.lista_formato === 'openrouter');
    const [x] = PV.normalizarModelos(prov, { data: [{ id: 'a/b', name: 'B', supported_parameters: ['tools', 'reasoning', 'structured_outputs'], pricing: { prompt: '0.000001', completion: '0.000002' } }] });
    assert.deepEqual(x.recursos, ['ferramentas', 'raciocinio', 'json']);
});

test('custo-benefício: nota² ÷ custo típico, em escala de 0 a 10 dentro da lista', () => {
    assert.equal(NM.custoTipico({ entrada: 1, saida: 5 }), 2);
    assert.equal(NM.custoTipico({}), null);
    assert.equal(NM.valorBruto(8, null), null);
    assert.equal(NM.valorBruto(5, 0), 2500, 'de graça conta como US$ 0,01');
    // Fraco e barato não ganha de bom e um pouco mais caro: 3²/0,1 = 90 < 9²/0,5 = 162.
    const cb = NM.custoBeneficio([NM.valorBruto(3, 0.1), NM.valorBruto(9, 0.5), NM.valorBruto(9, 15), null]);
    assert.deepEqual([cb[1], cb[2], cb[3]], [10, 0, null]);
    assert.ok(cb[0] > 0 && cb[0] < 10);
    assert.deepEqual(NM.custoBeneficio([null]), [null]);
});

test('nota medida: média das rodadas por modelo redator', () => {
    const r = NM.notasMedidas([
        { redator: { provedor: 'openrouter', modelo: 'a/b' }, nota_media: 8 },
        { redator: { provedor: 'openrouter', modelo: 'a/b' }, nota_media: 7 },
        { redator: null, nota_media: 9 },
        { redator: { provedor: 'openrouter', modelo: 'c/d' }, nota_media: null },
    ]);
    assert.deepEqual(r, { 'openrouter::a/b': { nota: 7.5, rodadas: 2 } });
});
