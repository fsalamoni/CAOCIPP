import { test } from 'node:test';
import assert from 'node:assert/strict';
import { separarAvisos } from './avisosApoio.js';

test('pontos de revisão antigos viram observação; falhas seguem aviso', () => {
    const r = separarAvisos({
        avisos: [
            'Sem modelo de estilo nem guia de estilo: a minuta segue a estrutura padrão.',
            'A conferência apontou 1 ponto(s) para revisar na minuta.',
            'A resposta do passo "minuta" chegou ao limite de saída do modelo (8.000 tokens) e pode ter ficado incompleta.',
        ],
        observacoes: ['A checagem da peça apontou 2 ponto(s) para revisar.'],
    });
    assert.deepEqual(r.avisos, ['A resposta do passo "minuta" chegou ao limite de saída do modelo (8.000 tokens) e pode ter ficado incompleta.']);
    assert.equal(r.obs.length, 3);
    assert.equal(r.obs[0], 'A checagem da peça apontou 2 ponto(s) para revisar.');
    assert.deepEqual(separarAvisos(undefined), { avisos: [], obs: [] });
});
