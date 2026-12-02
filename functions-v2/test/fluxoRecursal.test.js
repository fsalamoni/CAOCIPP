// Fluxo Recursal: configuração do módulo, casos do módulo, listas do PE, documentos e colunas.
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const fr = require('../lib/shared/fluxoRecursal');

const org = (fluxo, pe = true) => ({ secretariaConfig: { enabled: pe }, fluxoRecursal: fluxo });
const BASE = { ativo: true, tipos: ['t1'], colunas: [{ nome: 'Triagem', fases: ['f1'] }] };

test('config: saneia, aplica padrões e recusa ligar sem tipo ou sem coluna', () => {
    const c = fr.sanitizeConfig({ ...BASE, modo: 'x', documentos: 'sim', colunas: [{ nome: ' Triagem ', cor: '#ABC', fases: ['f1', 'f1', ''] }] });
    assert.equal(c.modo, 'painel');
    assert.equal(c.documentos, false);
    assert.deepEqual(c.colunas, [{ id: 'col1', nome: 'Triagem', cor: '#aabbcc', fases: ['f1'] }]);
    assert.deepEqual(c.alertas.dias, [15, 10, 5]);
    assert.equal(c.prazo_cores.faixas.length, 2);
    assert.throws(() => fr.sanitizeConfig({ ...BASE, tipos: [] }), /tipo de processo/);
    assert.throws(() => fr.sanitizeConfig({ ...BASE, colunas: [] }), /ao menos uma coluna/);
    assert.throws(() => fr.sanitizeConfig({ ...BASE, colunas: [{ nome: '' }] }), /nome à coluna 1/);
    // Desligado, pode ficar sem tipo e sem colunas.
    assert.equal(fr.sanitizeConfig({ ativo: false }).ativo, false);
    // Lixo nos ids e nas cores não passa.
    const d = fr.sanitizeConfig({ ...BASE, tipos: ['t1', '../x'], colunas: [{ id: 'A B', nome: 'X', cor: 'red' }, { id: 'col1', nome: 'Y' }] });
    assert.deepEqual(d.tipos, ['t1']);
    assert.equal(d.colunas[0].cor, fr.COR_NEUTRA);
    assert.notEqual(d.colunas[0].id, d.colunas[1].id);
});

test('config: cartão, etiquetas, faixas de prazo e alertas', () => {
    const c = fr.sanitizeConfig({
        ...BASE,
        cartao: { campos: ['area', 'area', 'Área!', 'peca', 'a', 'b', 'c'], prazo: 'prazo_fatal' },
        etiquetas: [{ campo: 'reu_preso', valor: 'sim', rotulo: 'Réu preso', cor: '#991B1B' }, { campo: '', valor: 'x' }],
        prazo_cores: { vencido: '#000', faixas: [{ dias: 10, cor: '#c2410c' }, { dias: 5, cor: '#991b1b' }, { dias: -1 }] },
        alertas: { dias: [5, 30, 99, 5, 0] },
    });
    assert.deepEqual(c.cartao.campos, ['area', 'peca', 'a', 'b']);
    assert.equal(c.cartao.prazo, 'prazo_fatal');
    assert.deepEqual(c.etiquetas, [{ campo: 'reu_preso', valor: 'sim', rotulo: 'Réu preso', cor: '#991b1b' }]);
    assert.deepEqual(c.prazo_cores, { vencido: '#000000', faixas: [{ dias: 5, cor: '#991b1b' }, { dias: 10, cor: '#c2410c' }] });
    assert.deepEqual(c.alertas.dias, [30, 5, 0]);
});

test('casos do módulo: só com o módulo e o PE ligados, e do tipo escolhido', () => {
    assert.equal(fr.ehDoFluxo(org(BASE), { tipo_id: 't1' }), true);
    assert.equal(fr.ehDoFluxo(org(BASE), { tipo_id: 't2' }), false);
    assert.equal(fr.ehDoFluxo(org(BASE, false), { tipo_id: 't1' }), false);
    assert.equal(fr.ehDoFluxo(org({ ...BASE, ativo: false }), { tipo_id: 't1' }), false);
    assert.equal(fr.ehDoFluxo({}, { tipo_id: 't1' }), false);
    // Configuração gravada estragada não liga nada.
    assert.equal(fr.ehDoFluxo(org({ ativo: true, tipos: [] }), { tipo_id: 't1' }), false);
});

test('listas do PE: no modo só pelo painel, os casos saem das listas; no modo PE, ficam', () => {
    assert.equal(fr.ocultoNasListasDoPE(org(BASE), { tipo_id: 't1' }), true);
    assert.equal(fr.ocultoNasListasDoPE(org({ ...BASE, modo: 'processo_eletronico' }), { tipo_id: 't1' }), false);
    assert.equal(fr.ocultoNasListasDoPE(org(BASE), { tipo_id: 'outro' }), false);
});

test('página do PE escondida: o modo vale "só pelo painel" e os casos saem das listas', () => {
    const oculta = (fluxo) => ({ ...org(fluxo), moduleConfig: { processo_eletronico: { enabled: false } } });
    const modoPE = { ...BASE, modo: 'processo_eletronico' };
    assert.equal(fr.paginaPEVisivel(org(BASE)), true); // ausente = visível (órgãos antigos)
    assert.equal(fr.paginaPEVisivel(oculta(BASE)), false);
    assert.equal(fr.paginaPEVisivel(org(BASE, false)), false); // motor desligado
    assert.equal(fr.configDe(oculta(modoPE)).modo, 'painel');
    assert.equal(fr.ocultoNasListasDoPE(oculta(modoPE), { tipo_id: 't1' }), true);
    assert.equal(fr.configDe(org(modoPE)).modo, 'processo_eletronico');
});

test('documentos: desligados por padrão nos casos do módulo, nunca nos outros processos', () => {
    assert.equal(fr.documentosDesligados(org(BASE), { tipo_id: 't1' }), true);
    assert.equal(fr.documentosDesligados(org({ ...BASE, documentos: true }), { tipo_id: 't1' }), false);
    assert.equal(fr.documentosDesligados(org(BASE), { tipo_id: 't2' }), false);
    assert.equal(fr.documentosDesligados(org({ ...BASE, ativo: false }), { tipo_id: 't1' }), false);
});

test('coluna da fase: pelo id e, sem ele, pelo nome (sem acento e sem caixa)', () => {
    const colunas = fr.sanitizeConfig({ ...BASE, colunas: [{ id: 'a', nome: 'A', fases: ['f1'] }, { id: 'b', nome: 'B', fases: ['Revisão final'] }] }).colunas;
    assert.equal(fr.colunaDaFase(colunas, { id: 'f1', nome: 'Outra' }), 'a');
    assert.equal(fr.colunaDaFase(colunas, { id: 'zz', nome: 'revisao  FINAL' }), 'b');
    assert.equal(fr.colunaDaFase(colunas, { id: 'zz', nome: 'Nada' }), null);
    assert.equal(fr.colunaDaFase(colunas, null), null);
});

test('dias até a data', () => {
    assert.equal(fr.diasAte('2026-12-10', '2026-12-01'), 9);
    assert.equal(fr.diasAte('2026-11-30', '2026-12-01'), -1);
    assert.equal(fr.diasAte('', '2026-12-01'), null);
});

test('alerta do prazo: só nos dias marcados e no dia do vencimento', () => {
    const cfg = fr.sanitizeConfig({ ...BASE, cartao: { campos: [], prazo: 'prazo_fatal' }, alertas: { dias: [10, 5] } });
    const caso = (v) => ({ campos: [{ id: 'prazo_fatal', valor: v }] });
    assert.deepEqual(fr.alertaDoPrazo(cfg, caso('2026-12-11'), '2026-12-01'), { data: '2026-12-11', dias: 10 });
    assert.equal(fr.alertaDoPrazo(cfg, caso('2026-12-10'), '2026-12-01'), null);
    assert.equal(fr.alertaDoPrazo(cfg, caso('2026-12-01'), '2026-12-01').dias, 0);
    assert.equal(fr.alertaDoPrazo(cfg, { campos: [] }, '2026-12-01'), null);
    assert.equal(fr.alertaDoPrazo({ ...cfg, cartao: { campos: [], prazo: '' } }, caso('2026-12-11'), '2026-12-01'), null);
});
