// Escolha do que entra na importação de júris. Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    selecaoInicial, estaMarcada, quantasMarcadas, alternarLinha, marcarTodas, selecaoParaEnvio,
    decisaoInicial, SITUACOES_DECIDIVEIS, quantasEmAmbas,
} from './jurimetriaSelecao.js';

test('busca do eproc começa sem nada marcado; planilha, com tudo', () => {
    const eproc = selecaoInicial({ marcarTudo: false });
    assert.equal(estaMarcada(eproc, 'novo', 2), false);
    assert.equal(quantasMarcadas(eproc, 'novo', 10), 0);
    const planilha = selecaoInicial({ marcarTudo: true });
    assert.equal(estaMarcada(planilha, 'historico', 7), true);
    assert.equal(quantasMarcadas(planilha, 'novo', 10), 10);
});

test('linha a linha, por situação e geral', () => {
    let sel = selecaoInicial({ marcarTudo: false });
    sel = alternarLinha(sel, 'novo', 3);
    sel = alternarLinha(sel, 'novo', 4);
    assert.equal(quantasMarcadas(sel, 'novo', 10), 2);
    sel = alternarLinha(sel, 'novo', 3);
    assert.equal(estaMarcada(sel, 'novo', 3), false);

    sel = marcarTodas(sel, 'novo', true);
    sel = alternarLinha(sel, 'novo', 5); // desmarca uma
    assert.equal(quantasMarcadas(sel, 'novo', 10), 9);
    assert.equal(estaMarcada(sel, 'novo', 5), false);
    assert.equal(estaMarcada(sel, 'novo', 999), true); // além da prévia

    sel = marcarTodas(sel, null, false);
    assert.equal(quantasMarcadas(sel, 'novo', 10), 0);
    assert.deepEqual(selecaoParaEnvio(sel).novo, { todas: false, linhas: [] });

    sel = marcarTodas(sel, null, true);
    sel = alternarLinha(sel, 'conflito', 8);
    assert.deepEqual(selecaoParaEnvio(sel).conflito, { todas: true, linhas: [8] });
});

test('decisão substituir/manter: padrão em bloco e exceções da coluna Substituir', () => {
    let d = decisaoInicial({ padrao: 'substituir', planilha: { manter: { conflito: [4] } } });
    assert.equal(estaMarcada(d, 'conflito', 4), true); // manter
    assert.equal(estaMarcada(d, 'conflito', 5), false); // substituir
    assert.equal(estaMarcada(d, 'mais_antiga', 9), false);
    d = marcarTodas(d, null, true, SITUACOES_DECIDIVEIS);
    assert.equal(quantasMarcadas(d, 'mais_recente', 3), 3);
    assert.deepEqual(Object.keys(selecaoParaEnvio(d, SITUACOES_DECIDIVEIS)), SITUACOES_DECIDIVEIS);

    const m = decisaoInicial({ padrao: 'manter', planilha: { substituir: { mais_antiga: [7] } } });
    assert.equal(estaMarcada(m, 'mais_antiga', 7), false);
    assert.equal(estaMarcada(m, 'conflito', 2), true);

    // Importar todas menos a 3; manter só a 3 e a 4 → só a 4 é importada e mantida.
    const sel = { conflito: { todas: true, linhas: new Set([3]) } };
    const man = { conflito: { todas: false, linhas: new Set([3, 4]) } };
    assert.equal(quantasEmAmbas(sel, man, 'conflito', 10), 1);
    assert.equal(quantasEmAmbas(sel, { conflito: { todas: true, linhas: new Set([5]) } }, 'conflito', 10), 8);
});
