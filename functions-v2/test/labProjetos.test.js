// Laboratório, etapa 12: projetos e memória (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const PJ = require('../lib/shared/labProjetos');

test('projeto: nome obrigatório, limites, ids e registros limpos', () => {
    assert.throws(() => PJ.projetoLimpo({ nome: '  ' }), PJ.InvalidoProjeto);
    const p = PJ.projetoLimpo({
        nome: ' Força-tarefa  nepotismo ', instrucoes: 'Cite a Súmula 13.\r\n', docs: ['d1', 'd1', '../x'], colecoes: ['c1'], membros: ['u2', 'u2'],
        registros: [{ modulo: 'pe', registro: ' 12/2026 ' }, { modulo: 'pe', registro: '12/2026' }, { modulo: 'inventado', registro: 'x' }, { modulo: 'consultas', registro: '' }],
    });
    assert.equal(p.nome, 'Força-tarefa nepotismo');
    assert.equal(p.instrucoes, 'Cite a Súmula 13.');
    assert.deepEqual(p.docs, ['d1']);
    assert.deepEqual(p.membros, ['u2']);
    assert.deepEqual(p.registros.map((r) => [r.modulo, r.registro]), [['pe', '12/2026']]);
    assert.throws(() => PJ.projetoLimpo({ nome: 'x', docs: Array.from({ length: 21 }, (_, i) => `d${i}`) }), /Até 20 documentos/);
    assert.throws(() => PJ.projetoLimpo({ nome: 'x', colecoes: ['a', 'b', 'c', 'd'] }), /Até 3 coleções/);
    assert.ok(PJ.participa({ dono: 'u1', membros: ['u2'] }, 'u2'));
    assert.ok(!PJ.participa({ dono: 'u1', membros: ['u2'] }, 'u3'));
});

test('memória: itens limpos, sem repetir, mantêm id e origem', () => {
    const antes = [{ id: 'm1', texto: 'Use ABNT.', origem: 'assistente', em: '2026-12-01' }];
    const m = PJ.memoriaLimpa([{ id: 'm1', texto: 'Use ABNT.' }, { texto: 'use abnt.' }, { texto: ' Prefiro tabelas. ' }, { texto: '' }], antes, '2026-12-03', 'pessoa');
    assert.equal(m.length, 2);
    assert.deepEqual(m[0], antes[0]);
    assert.equal(m[1].texto, 'Prefiro tabelas.');
    assert.equal(m[1].origem, 'pessoa');
    assert.throws(() => PJ.memoriaLimpa(Array.from({ length: 51 }, (_, i) => ({ texto: `x${i}` })), [], 'a', 'pessoa'), /Até 50/);
    assert.deepEqual(PJ.configMemoria(undefined), { orgao: [], pessoal: true });
    assert.equal(PJ.configMemoria({ pessoal: false }).pessoal, false);
    assert.equal(PJ.blocoMemoria([], []), '');
    assert.match(PJ.blocoMemoria([{ texto: 'Timbrado X.' }], [{ texto: 'Sou da 2ª PJ.' }]), /MEMÓRIA DO ÓRGÃO[\s\S]*Timbrado X[\s\S]*PREFERÊNCIAS DA PESSOA[\s\S]*2ª PJ/);
});

test('"lembre que…": só pedido explícito, nunca pergunta', () => {
    assert.equal(PJ.pedidoDeLembrar('Lembre que eu trabalho na 2ª Promotoria'), 'Eu trabalho na 2ª Promotoria.');
    assert.equal(PJ.pedidoDeLembrar('lembre-se de que prefiro respostas curtas.'), 'Prefiro respostas curtas.');
    assert.equal(PJ.pedidoDeLembrar('Por favor, anote: cito o STJ antes do STF'), 'Cito o STJ antes do STF.');
    assert.equal(PJ.pedidoDeLembrar('Memorize que o prazo padrão é 10 dias'), 'O prazo padrão é 10 dias.');
    assert.equal(PJ.pedidoDeLembrar('Lembra o que falamos ontem?'), null);
    assert.equal(PJ.pedidoDeLembrar('Lembre que dia é hoje?'), null);
    assert.equal(PJ.pedidoDeLembrar('lembre-me amanhã do prazo'), null);
    assert.equal(PJ.pedidoDeLembrar('Qual o prazo para lembrar a parte?'), null);
});

test('busca no texto das conversas: sem acento, todos os termos, guarda o fim', () => {
    const t = PJ.textoBuscaCom('', 'Transporte ESCOLAR em Canoas?', 'É dever do Município [1].');
    assert.equal(t, 'transporte escolar em canoas e dever do municipio 1');
    assert.ok(PJ.casaBusca(t, PJ.termosBusca('município transporte')));
    assert.ok(!PJ.casaBusca(t, PJ.termosBusca('município saúde')));
    assert.ok(!PJ.casaBusca(t, PJ.termosBusca('')));
    const longo = PJ.textoBuscaCom('a '.repeat(20000), 'fim', 'final');
    assert.ok(longo.length <= PJ.LIMITES.texto_busca && longo.endsWith('fim final'));
});
