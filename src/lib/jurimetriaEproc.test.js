// Configuração da busca de novos júris no eproc, no cliente.
// Espelha functions-v2/test/eprocPauta.test.js. Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveJurimetriaSettings, resolveEproc, JURIMETRIA_EPROC_PADRAO,
} from '../constants/jurimetria.js';

test('órgão sem configuração recebe a busca padrão (902 e 908, "sessão", Pendente)', () => {
    const s = resolveJurimetriaSettings({});
    assert.deepEqual(s.eproc, JURIMETRIA_EPROC_PADRAO);
    assert.deepEqual(resolveJurimetriaSettings({ jurimetriaSettings: { importPolicy: 'update' } }).eproc, JURIMETRIA_EPROC_PADRAO);
    assert.deepEqual(s.eproc.competencias.map((c) => c.codigo), ['902', '908']);
    assert.equal(s.eproc.termo, 'sessão');
    assert.equal(s.eproc.realizacao, 'pendente');
});

test('resolveEproc mantém o que o órgão configurou e completa o resto', () => {
    const e = resolveEproc({ ativa: false, competencias: [{ codigo: '909', rotulo: 'Júri (Poa)' }], termo: ' ' });
    assert.equal(e.ativa, false);
    assert.equal(e.url, JURIMETRIA_EPROC_PADRAO.url);
    assert.deepEqual(e.competencias, [{ codigo: '909', rotulo: 'Júri (Poa)' }]);
    assert.equal(e.termo, 'sessão');
    assert.deepEqual(resolveEproc({ competencias: [] }).competencias, []);
    // A cópia do padrão não pode ser alterada por quem a recebe.
    resolveEproc(undefined).competencias.push({ codigo: '1', rotulo: '' });
    assert.equal(JURIMETRIA_EPROC_PADRAO.competencias.length, 2);
});
