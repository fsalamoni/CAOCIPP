// Escolha do que entra na importação de júris. Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    selecaoInicial, estaMarcada, quantasMarcadas, alternarLinha, marcarTodas, selecaoParaEnvio,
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
