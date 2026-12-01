// Avisos automáticos das Parcerias: cada data dispara uma vez só. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const { avisoDevido, proximaRevisao } = require('../lib/scheduled/checkPartnershipNoticeDeadlines');

test('revisão periódica: próxima depois da tratada, contando da base sem escorregar o dia', () => {
    assert.equal(proximaRevisao('2024-01-31', 12, 'meses', null), '2025-01-31');
    assert.equal(proximaRevisao('2024-01-31', 12, 'meses', '2025-01-31'), '2026-01-31');
    assert.equal(proximaRevisao('2024-01-31', 1, 'meses', '2024-02-29'), '2024-03-31');
    assert.equal(proximaRevisao('2024-01-31', 0, 'meses', null), null);
});

const hoje = '2026-12-01';
const base = { extinguished: false, renewal_notice_date: '2026-11-30', renewal_notice_period: 3 };

test('renovação atingida dispara; tratada não repete; data nova dispara de novo', () => {
    assert.equal(avisoDevido(base, hoje), 'renewal_notice');
    assert.equal(avisoDevido({ ...base, renewal_notice_handled_date: '2026-11-30' }, hoje), null);
    assert.equal(avisoDevido({ ...base, renewal_notice_date: '2026-12-01', renewal_notice_handled_date: '2026-11-30' }, hoje), 'renewal_notice');
});

test('revisão só com vigência indeterminada e não tratada', () => {
    const r = { extinguished: false, review_notice_date: '2026-11-01', review_notice_period: 1, validity_period: 'Indeterminada' };
    assert.equal(avisoDevido(r, hoje), 'review_notice');
    assert.equal(avisoDevido({ ...r, review_notice_handled_date: '2026-11-01' }, hoje), null);
    assert.equal(avisoDevido({ ...r, validity_period: '12 meses' }, hoje), null);
});

test('nada com aditivo em andamento, extinta, data futura ou período zero', () => {
    assert.equal(avisoDevido({ ...base, current_additive_id: 'x' }, hoje), null);
    assert.equal(avisoDevido({ ...base, extinguished: true }, hoje), null);
    assert.equal(avisoDevido({ ...base, renewal_notice_date: '2026-12-02' }, hoje), null);
    assert.equal(avisoDevido({ ...base, renewal_notice_period: 0 }, hoje), null);
});
