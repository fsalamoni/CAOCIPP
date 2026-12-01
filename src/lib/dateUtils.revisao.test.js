// Revisão periódica da parceria: espelha proximaRevisao do servidor. Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReviewNoticeDate } from './dateUtils.js';

test('revisão: uma vez, ou a próxima depois da tratada quando periódica', () => {
    assert.equal(calculateReviewNoticeDate('2024-01-31', null, 'signature_date', 12, 'meses'), '2025-01-31');
    assert.equal(calculateReviewNoticeDate('2024-01-31', null, 'signature_date', 12, 'meses', false, '2025-01-31'), '2025-01-31');
    assert.equal(calculateReviewNoticeDate('2024-01-31', null, 'signature_date', 12, 'meses', true, '2025-01-31'), '2026-01-31');
    assert.equal(calculateReviewNoticeDate('2024-01-31', null, 'signature_date', 1, 'meses', true, '2024-02-29'), '2024-03-31');
});
