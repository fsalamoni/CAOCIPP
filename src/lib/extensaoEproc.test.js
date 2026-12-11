import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerPelaExtensao, ouvirExtensaoPronta, pedirExtensao, versaoMenor } from './extensaoEproc.js';

const LEITOR = { eprocUrl: 'https://eproc1g.tjrs.jus.br/eproc/', campoPesquisa: 'txtNumProcessoPesquisaRapida', intervaloSegundos: 3, seletores: {}, regras: {} };

function cenario({ itens, estados = [], leituras = {} }) {
    const chamadas = []; const avisos = []; const fila = [...itens];
    let parar = false;
    const servidor = async (action, extra = {}) => {
        chamadas.push([action, extra]);
        if (action === 'proximo') return extra.sondar ? { item: null, leitor: LEITOR } : { item: fila.shift() || null, leitor: LEITOR };
        if (action === 'receber') { if (!fila.length) parar = true; return { ok: true }; }
        throw new Error(action);
    };
    const pedir = async (tipo, dados) => {
        if (tipo === 'versao') return { versao: '1.0.3' };
        if (tipo === 'estado') return estados.length ? estados.shift() : { ok: true };
        if (tipo === 'ler') return leituras[dados.item.id];
        throw new Error(tipo);
    };
    return { chamadas, avisos, args: { servidor, pedir, avisar: (t, k) => avisos.push([k, t]), deveParar: () => parar, esperar: async () => {} } };
}

test('lê um júri por vez, entrega proposta e erro, e só reserva com o login feito', async () => {
    const c = cenario({
        itens: [{ id: 'a', numero_processo: '5000001-11.2025.8.21.0001', data_juri: '2026-12-15' }, { id: 'b', numero_processo: '5000002-22.2025.8.21.0001', data_juri: '2026-12-16' }],
        estados: [{ problema: 'login', mensagem: 'Entre no eproc' }],
        leituras: { a: { proposta: { situacao: 'ok' } }, b: { erro: 'A página aberta não é a deste processo' } },
    });
    assert.equal(await lerPelaExtensao(c.args), 'parado');
    assert.deepEqual(c.chamadas.map(([a, e]) => a + (e.sondar ? ':sondar' : '')), ['proximo:sondar', 'proximo', 'receber', 'proximo', 'receber']);
    assert.deepEqual(c.chamadas[2][1], { itemId: 'a', proposta: { situacao: 'ok' } });
    assert.deepEqual(c.chamadas[4][1], { itemId: 'b', erro: 'A página aberta não é a deste processo' });
    assert.ok(c.avisos.some(([k, t]) => k === 'problema' && /Entre no eproc/.test(t)), 'avisou o login antes de reservar');
});

test('problema passageiro na leitura não vira erro do júri', async () => {
    const c = cenario({ itens: [{ id: 'a', numero_processo: '5000001-11.2025.8.21.0001', data_juri: '2026-12-15' }], leituras: { a: { problema: 'login', mensagem: 'login caiu' } } });
    let voltas = 0;
    c.args.deveParar = () => ++voltas > 3;
    await lerPelaExtensao(c.args);
    assert.ok(!c.chamadas.some(([a]) => a === 'receber'));
    assert.ok(c.avisos.some(([, t]) => /login caiu/.test(t)));
});

test('sem extensão ou extensão antiga: avisa e não chama o servidor', async () => {
    const semExt = cenario({ itens: [] });
    semExt.args.pedir = async () => { throw new Error('sem_extensao'); };
    assert.equal(await lerPelaExtensao(semExt.args), 'sem_extensao');
    const antiga = cenario({ itens: [] });
    antiga.args.pedir = async () => ({ versao: '0.9.0' });
    assert.equal(await lerPelaExtensao(antiga.args), 'extensao_antiga');
    assert.equal(semExt.chamadas.length + antiga.chamadas.length, 0);
});

test('pedirExtensao só aceita a resposta da própria janela com o mesmo id', async () => {
    const ouvintes = new Set();
    const janela = {
        location: { origin: 'https://sigo-caocipp.web.app' },
        addEventListener: (_t, f) => ouvintes.add(f),
        removeEventListener: (_t, f) => ouvintes.delete(f),
        postMessage: (m) => {
            const outro = { source: {}, origin: janela.location.origin, data: { sigoEproc: 'resposta', id: m.id, resposta: { versao: 'falsa' } } };
            const certo = { source: janela, origin: janela.location.origin, data: { sigoEproc: 'resposta', id: m.id, resposta: { versao: '1.0.0' } } };
            queueMicrotask(() => { for (const f of [...ouvintes]) f(outro); for (const f of [...ouvintes]) f(certo); });
        },
    };
    assert.deepEqual(await pedirExtensao('versao', null, 1000, janela), { versao: '1.0.0' });
    assert.equal(ouvintes.size, 0);
    await assert.rejects(pedirExtensao('versao', null, 10, { ...janela, postMessage: () => {} }), /sem_extensao/);
});

test('ouvirExtensaoPronta só aceita o aviso da própria janela e para de ouvir', () => {
    const ouvintes = new Set();
    const janela = { location: { origin: 'https://sigo-caocipp.web.app' }, addEventListener: (_t, f) => ouvintes.add(f), removeEventListener: (_t, f) => ouvintes.delete(f) };
    const vistos = [];
    const parar = ouvirExtensaoPronta((v) => vistos.push(v), janela);
    for (const f of ouvintes) {
        f({ source: {}, origin: janela.location.origin, data: { sigoEproc: 'pronta', versao: '9.9.9' } });
        f({ source: janela, origin: 'https://outro.site', data: { sigoEproc: 'pronta', versao: '9.9.8' } });
        f({ source: janela, origin: janela.location.origin, data: { sigoEproc: 'pronta', versao: '1.0.1' } });
    }
    assert.deepEqual(vistos, ['1.0.1']);
    parar();
    assert.equal(ouvintes.size, 0);
});

test('versaoMenor', () => {
    assert.ok(versaoMenor('1.8.0', '1.9.0'));
    assert.ok(!versaoMenor('1.10.0', '1.9.0'));
    assert.ok(versaoMenor('', '1.0.0'));
});
