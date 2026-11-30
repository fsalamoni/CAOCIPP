// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listaDeAtribuicoes, nomeDaFase, regraDocumentos } from './registroDocumentos.js';

test('regra: padrão desligado e com as fases de cada módulo; o salvo prevalece', () => {
    assert.deepEqual(regraDocumentos({}, 'parcerias').fases_elaboracao, ['Em análise']);
    assert.equal(regraDocumentos(undefined, 'processes').enabled, false);
    const r = regraDocumentos({ documentosRegistros: { expedientes: { enabled: true, assinatura: 'nao', fases_aprovacao: [] } } }, 'expedientes');
    assert.equal(r.enabled, true); assert.equal(r.assinatura, 'nao'); assert.deepEqual(r.fases_aprovacao, []);
});

test('atribuições e nome da fase', () => {
    assert.deepEqual(listaDeAtribuicoes(' Chefe, , Coordenador,Chefe '), ['Chefe', 'Coordenador']);
    assert.equal(nomeDaFase('processes', 'Em elaboração'), 'Em análise (Em elaboração)');
    assert.equal(nomeDaFase('parcerias', 'Em análise'), 'Em análise');
});
