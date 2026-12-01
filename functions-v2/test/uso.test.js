// Uso e custos: séries diárias e limites do alerta. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const { somarPorDia, limitesPassados, resumirUso, repartirPorOrgao } = require('../lib/platform/uso');

test('custo estimado: só o que passa da franquia diária, convertido em reais', () => {
    const precos = { leitura: 0.06, escrita: 0.18, exclusao: 0.02, dolar: 5 };
    const r = resumirUso([
        { dia: '2026-11-29', leituras: 40000, escritas: 1000, exclusoes: 0 },
        { dia: '2026-11-30', leituras: 150000, escritas: 30000, exclusoes: 0 },
    ], precos);
    // 100 mil leituras acima (0,06) + 10 mil gravações acima (0,018) = US$ 0,078
    assert.ok(Math.abs(r.custoReais - 0.078 * 5) < 1e-9);
    assert.deepEqual(r.ultimas24h, { leituras: 150000, escritas: 30000, exclusoes: 0 });
    assert.equal(r.ultimos30d.leituras, 190000);
    assert.ok(Math.abs(r.semFranquiaReais - ((190000 * 0.06 + 31000 * 0.18) / 100000) * 5) < 1e-9);
});

test('por órgão: total repartido pela parte nas ações; sem ações, zero', () => {
    const r = repartirPorOrgao([{ acoes30d: 30 }, { acoes30d: 10 }, { acoes30d: null }], 1000, 8);
    assert.deepEqual(r.map((o) => o.leiturasEstimadas), [750, 250, 0]);
    assert.deepEqual(r.map((o) => o.custoEstimadoReais), [6, 2, 0]);
    assert.equal(repartirPorOrgao([{ acoes30d: 0 }], 1000, 8)[0].parte, 0);
});

test('séries do Monitoring somadas por dia', () => {
    const m = somarPorDia([
        { points: [{ interval: { endTime: '2026-11-16T00:00:00Z' }, value: { int64Value: '100' } }, { interval: { endTime: '2026-11-17T00:00:00Z' }, value: { int64Value: '5' } }] },
        { points: [{ interval: { endTime: '2026-11-16T00:00:00Z' }, value: { doubleValue: 50 } }] },
    ]);
    assert.deepEqual([...m.entries()].sort(), [['2026-11-16', 150], ['2026-11-17', 5]]);
    assert.equal(somarPorDia(undefined).size, 0);
});

test('alerta: só os limites definidos e ultrapassados', () => {
    assert.deepEqual(limitesPassados({ leituras: 60000, escritas: 100 }, { leiturasDia: 50000, escritasDia: 20000 }), ['leituras: 60000 (limite 50000)']);
    assert.deepEqual(limitesPassados({ leituras: 60000, escritas: 30000 }, { leiturasDia: 0, escritasDia: 20000 }), ['gravações: 30000 (limite 20000)']);
    assert.deepEqual(limitesPassados({ leituras: 1, escritas: 1 }, {}), []);
});
