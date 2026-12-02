// Fluxo Recursal no cliente: colunas a partir do rito, configuração inicial, etiquetas e prazo.
// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { colunaDaFase, colunasParaRito, configDe, configInicial, corDoPrazo, etiquetasDoCaso, ordenarCasos, prazoDoCaso, temaDaColuna } from './fluxoRecursal.js';
import { modelos } from './modelos/recursal.js';

const rito = { id: 'r1', fases: modelos[0]().fases.map((f, i) => ({ id: `f${i}`, nome: f.nome })) };

test('colunas do rito: as 8 do modelo, e toda fase do rito numa coluna', () => {
    const colunas = colunasParaRito(rito);
    assert.deepEqual(colunas.slice(0, 8).map((c) => c.nome), ['Entrada e classificação', 'Triagem', 'Análise e elaboração', 'Revisão inicial', 'Revisão final', 'Protocolo judicial', 'Rotinas de secretaria', 'Arquivamento']);
    const todas = colunas.flatMap((c) => c.fases);
    assert.equal(new Set(todas).size, todas.length);
    assert.deepEqual([...todas].sort(), rito.fases.map((f) => f.id).sort());
    assert.ok(colunas.every((c) => /^#[0-9a-f]{6}$/.test(c.cor)));
});

test('configuração inicial: só sugere campos que o tipo tem', () => {
    const estado = { ritos: [rito], tipos: [{ id: 't1', rito_id: 'r1', formulario: { campos: [{ id: 'processo_judicial' }, { id: 'reu_preso' }] } }] };
    const c = configInicial(estado, 't1');
    assert.deepEqual(c.tipos, ['t1']);
    assert.deepEqual(c.cartao, { campos: ['processo_judicial'], prazo: '' });
    assert.deepEqual(c.etiquetas.map((e) => e.campo), ['reu_preso']);
    assert.equal(c.documentos, true);
    assert.equal(c.ativo, false);
});

test('etiquetas, prazo e cor do prazo', () => {
    const cfg = configDe({ fluxoRecursal: { cartao: { prazo: 'prazo_fatal' }, etiquetas: [{ campo: 'reu_preso', valor: 'sim', rotulo: 'Réu preso', cor: '#991b1b' }, { campo: 'area', valor: 'Cível', rotulo: 'Cível', cor: '#0284c7' }] } });
    const caso = { campos: [{ id: 'reu_preso', valor: true }, { id: 'area', valor: ['Cível', 'Penal'] }, { id: 'prazo_fatal', valor: '2026-12-05' }] };
    assert.deepEqual(etiquetasDoCaso(cfg, caso).map((e) => e.rotulo), ['Réu preso', 'Cível']);
    assert.equal(prazoDoCaso(cfg, caso), '2026-12-05');
    assert.equal(prazoDoCaso(cfg, { campos: [], proximo_vencimento: '2026-12-09T00:00' }), '2026-12-09');
    assert.equal(corDoPrazo(cfg, -1), cfg.prazo_cores.vencido);
    assert.equal(corDoPrazo(cfg, 3), '#991b1b');
    assert.equal(corDoPrazo(cfg, 8), '#c2410c');
    assert.equal(corDoPrazo(cfg, 30), null);
    assert.equal(corDoPrazo(cfg, null), null);
});

test('ordem: urgentes, depois prazo mais próximo, sem prazo no fim', () => {
    const cfg = configDe({ fluxoRecursal: { cartao: { prazo: 'p' } } });
    const c = (numero, p, urgente) => ({ numero, urgente, campos: p ? [{ id: 'p', valor: p }] : [] });
    const ordem = ordenarCasos(cfg, [c('A', null), c('B', '2026-12-20'), c('C', '2026-12-10'), c('D', '2026-12-30', true)]).map((x) => x.numero);
    assert.deepEqual(ordem, ['D', 'C', 'B', 'A']);
});

test('coluna da fase e tema da coluna', () => {
    const colunas = [{ id: 'a', fases: ['f1'] }, { id: 'b', fases: ['Triagem'] }];
    assert.equal(colunaDaFase(colunas, { id: 'f1' }), 'a');
    assert.equal(colunaDaFase(colunas, { id: 'x', nome: 'TRIAGEM' }), 'b');
    const t = temaDaColuna('nada');
    assert.match(t['--fr-cab'], /^#[0-9a-f]{6}$/);
});

test('modo: com a página do Processo Eletrônico escondida, vale "só pelo painel"', () => {
    const base = { secretariaConfig: { enabled: true }, fluxoRecursal: { ativo: true, modo: 'processo_eletronico' } };
    assert.equal(configDe(base).modo, 'processo_eletronico');
    assert.equal(configDe({ ...base, moduleConfig: { processo_eletronico: { enabled: false } } }).modo, 'painel');
});
