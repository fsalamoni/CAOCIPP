// Laboratório, etapa 8: Agente na tela. Aparência, validação das imagens e contexto da tela.
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../lib/shared/labAgente');

const PNG = 'data:image/png;base64,' + Buffer.from('png-falso').toString('base64');
const base = { formato: 'gota', cor: '#1e3a8a', tamanho: 'g', posicao: 'esquerda', animacao: false, balao: { texto: ' Oi  ', quando: 'dia' }, paginas: ['info', 'processo-eletronico'] };

test('agenteDe: padrão e lixo viram valores válidos', () => {
    assert.deepEqual(G.agenteDe(undefined), { ...G.AGENTE_PADRAO, balao: { texto: '', quando: 'nunca' }, imagens: {} });
    const a = G.agenteDe({ formato: 'estrela', cor: 'azul', tamanho: 'xg', paginas: ['ok', 'não ok!'], imagens: { principal: 'x', outra: 'y', erro: 3 } });
    assert.equal(a.formato, 'circulo');
    assert.equal(a.cor, '#4338ca');
    assert.equal(a.tamanho, 'm');
    assert.deepEqual(a.paginas, ['ok']);
    assert.deepEqual(a.imagens, { principal: 'x' });
});

test('agenteLimpo: valida cor, balão, páginas e imagens', () => {
    const { agente, novas, tirar } = G.agenteLimpo({ ...base, imagens: { principal: PNG, erro: null } });
    assert.equal(agente.formato, 'gota');
    assert.equal(agente.balao.texto, 'Oi');
    assert.deepEqual(agente.paginas, ['info', 'processo-eletronico']);
    assert.equal('imagens' in agente, false);
    assert.deepEqual(Object.keys(novas), ['principal']);
    assert.deepEqual(tirar, ['erro']);
    assert.throws(() => G.agenteLimpo({ ...base, cor: '#ffff00' }), /clara demais/);
    assert.throws(() => G.agenteLimpo({ ...base, cor: 'red' }), /#RRGGBB/);
    assert.throws(() => G.agenteLimpo({ ...base, balao: { texto: '<script>', quando: 'dia' } }), /só texto/);
    assert.throws(() => G.agenteLimpo({ ...base, balao: { texto: 'x'.repeat(141) } }), /140/);
    assert.throws(() => G.agenteLimpo({ ...base, paginas: [] }), /páginas/);
    assert.throws(() => G.agenteLimpo({ ...base, imagens: { principal: 'data:image/svg+xml;base64,PHN2Zz4=' } }), /SVG/);
    const grande = 'data:image/png;base64,' + Buffer.alloc(G.IMAGEM_MAX_BYTES + 1).toString('base64');
    assert.throws(() => G.agenteLimpo({ ...base, imagens: { principal: grande } }), /220 KB/);
    assert.equal(G.agenteLimpo({ ...base, paginas: 'todas' }).agente.paginas, 'todas');
});

test('contraste e páginas', () => {
    assert.ok(G.contrasteComBranco('#000000') > 20);
    assert.ok(G.contrasteComBranco('#ffffff') < 1.1);
    assert.ok(G.contrasteComBranco('#4338ca') >= 4.5, 'a cor padrão passa');
    assert.equal(G.apareceEm({ paginas: 'todas' }, 'qualquer'), true);
    assert.equal(G.apareceEm({ paginas: ['info'] }, 'laboratorio'), false);
});

test('contextoLimpo: só módulo conhecido e id seguro; rótulo limpo', () => {
    assert.deepEqual(G.contextoLimpo({ modulo: 'pe', id: 'abc_1', rotulo: ' Processo  <b>1</b> ' }), { modulo: 'pe', id: 'abc_1', rotulo: 'Processo b1/b' });
    assert.equal(G.contextoLimpo({ modulo: 'usuarios', id: 'x' }), null);
    assert.equal(G.contextoLimpo({ modulo: 'pe', id: '../x' }), null);
    assert.equal(G.contextoLimpo(null), null);
    assert.equal(G.contextoLimpo({ modulo: 'consultas', id: 'c1' }).rotulo, 'Registro aberto');
});
