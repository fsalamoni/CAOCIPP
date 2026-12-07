// Fechamento do mês pelo eproc: os padrões do cliente são os mesmos do servidor.
// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolveJurimetriaSettings, resolveFechamento, JURIMETRIA_FECHAMENTO_PADRAO } from '../constants/jurimetria.js';

const require = createRequire(import.meta.url);
const { FECHAMENTO_PADRAO } = require('../../functions-v2/lib/shared/tribunal/fechamentoConfig.js');

test('padrão do cliente = padrão do servidor (regras de tipo inclusive)', () => {
    assert.deepEqual(JURIMETRIA_FECHAMENTO_PADRAO, JSON.parse(JSON.stringify(FECHAMENTO_PADRAO)));
});

test('órgão sem configuração: fechamento desligado com os padrões', () => {
    const s = resolveJurimetriaSettings({});
    assert.equal(s.fechamento.ativo, false);
    assert.deepEqual(resolveFechamento(undefined), JURIMETRIA_FECHAMENTO_PADRAO);
});

test('o que o órgão gravou prevalece; o resto vem do padrão', () => {
    const f = resolveFechamento({ ativo: true, modos: { pc: false }, regras: { tipos: [{ sigla: 'F', padroes: ['x'] }] }, retencaoDias: 30 });
    assert.equal(f.ativo, true);
    assert.deepEqual(f.modos, { pc: false, extensao: true });
    assert.deepEqual(f.regras.tipos, [{ sigla: 'F', padroes: ['x'] }]);
    assert.deepEqual(f.regras.docAta, ['ATAJURI', 'ATA']);
    assert.equal(f.retencaoDias, 30);
    assert.equal(f.campoPesquisa, 'txtNumProcessoPesquisaRapida');
});
