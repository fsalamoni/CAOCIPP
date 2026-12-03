// B2: qualidade contínua (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../lib/shared/labQualidade');

test('configuração: padrão desligado e faixas', () => {
    assert.deepEqual(Q.configQualidade(null), Q.QUALIDADE_PADRAO);
    const c = Q.configQualidade({ ligada: true, amostra_pct: 500, max_noite: 0, alerta_nota: 'x', alerta_conferencia_pct: 30.4, por_uid: 'u1', por: 'Ana' });
    assert.deepEqual(c, { ligada: true, amostra_pct: 100, max_noite: 1, alerta_nota: 6, alerta_conferencia_pct: 30, por: 'Ana', por_uid: 'u1' });
});

test('amostra: sorteio estável, proporcional e com teto', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => ({ id: `t${i}` }));
    const n = ids.filter((t) => Q.sorteado(t.id, 10)).length;
    assert.ok(n > 140 && n < 260, `~10%: ${n}`);
    assert.equal(Q.sorteado('abc', 10), Q.sorteado('abc', 10));
    assert.equal(Q.amostra(ids, { ...Q.QUALIDADE_PADRAO, amostra_pct: 100, max_noite: 7 }).length, 7);
});

test('dias em Brasília e intervalo', () => {
    const d = Q.diaAnterior(new Date('2026-12-03T05:30:00Z')); // 02h30 de 03/12 em Brasília
    assert.equal(d.dia, '2026-12-02');
    assert.equal(new Date(d.ini).toISOString(), '2026-12-02T03:00:00.000Z');
    assert.equal(d.fim - d.ini, 86_400_000);
    assert.equal(Q.diaAnterior(new Date('2026-12-03T02:30:00Z')).dia, '2026-12-01'); // ainda 02/12 em Brasília
    assert.throws(() => Q.intervaloDia('02/12/2026'), /Dia inválido/);
    assert.equal(Q.semanaDe('2026-12-03'), '2026-11-30');
    assert.equal(Q.semanaDe('2026-11-30'), '2026-11-30');
});

test('resumo do dia, semanas e alerta', () => {
    const turnos = [
        { id: 'a', conferencia: { frases: 4, problemas: [1] }, avaliacao: { util: true } },
        { id: 'b', conferencia: { frases: 2, problemas: [] }, avaliacao: { util: false } },
        { id: 'c' },
    ];
    const d1 = Q.resumoDia('2026-12-01', turnos, [{ turno: 'a', nota: 8, problemas: [] }, { turno: 'b', nota: 4, problemas: ['x'] }], 0.0123456);
    assert.deepEqual([d1.respostas, d1.julgadas, d1.soma_notas, d1.frases, d1.frases_problema, d1.uteis, d1.nao_uteis, d1.custo_brl], [3, 2, 12, 6, 1, 1, 1, 0.012346]);
    assert.equal(d1.piores[0].turno, 'b');
    const d2 = Q.resumoDia('2026-12-02', [{ id: 'd', conferencia: { frases: 4, problemas: [1, 2, 3] } }], [{ turno: 'd', nota: 3, problemas: [] }], 0, 'Orçamento esgotado.');
    assert.equal(d2.parou, 'Orçamento esgotado.');
    const d0 = Q.resumoDia('2026-11-24', [], [], 0);
    const s = Q.semanas([d0, d1, d2]);
    assert.deepEqual(s.map((x) => [x.semana, x.dias, x.julgadas, x.nota_media, x.pct_conferir]), [['2026-11-30', 2, 3, 5, 40], ['2026-11-23', 1, 0, null, null]]);
    assert.deepEqual(Q.alertas(s[0], Q.QUALIDADE_PADRAO), ['nota média 5 abaixo de 6', '40% das frases com fonte a conferir (limite 20%)']);
    assert.deepEqual(Q.alertas(s[1], Q.QUALIDADE_PADRAO), []);
});
