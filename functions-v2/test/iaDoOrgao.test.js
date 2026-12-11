// IA do órgão separada do Laboratório (docs/IA_DO_ORGAO.md). Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const { iaDoOrgao, MOTIVO_IA_DESLIGADA } = require('../lib/shared/laboratorio');

test('sem ia gravada, a IA segue o Laboratório (órgãos de antes)', () => {
    assert.deepEqual(iaDoOrgao({ laboratorio: { ativo: true } }), { ativo: true, explicita: false });
    assert.deepEqual(iaDoOrgao({ laboratorio: { ativo: false } }), { ativo: false, explicita: false });
    assert.deepEqual(iaDoOrgao({}), { ativo: false, explicita: false });
    assert.deepEqual(iaDoOrgao(null), { ativo: false, explicita: false });
});

test('ia.ativo gravado manda, com ou sem Laboratório', () => {
    assert.deepEqual(iaDoOrgao({ ia: { ativo: true }, laboratorio: { ativo: false } }), { ativo: true, explicita: true });
    assert.deepEqual(iaDoOrgao({ ia: { ativo: false }, laboratorio: { ativo: true } }), { ativo: false, explicita: true });
    assert.deepEqual(iaDoOrgao({ ia: { ativo: 'sim' }, laboratorio: { ativo: true } }), { ativo: true, explicita: false }, 'valor estranho = não gravado');
});

test('motivo aponta para o Painel', () => {
    assert.match(MOTIVO_IA_DESLIGADA, /Painel Administrativo › Inteligência artificial/);
});
