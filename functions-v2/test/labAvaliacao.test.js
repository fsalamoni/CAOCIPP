// A8 (parte 2): conjunto de avaliação, juiz, variante A/B e otimização reflexiva.
const test = require('node:test');
const assert = require('node:assert/strict');
const AV = require('../lib/shared/labAvaliacao');

test('casosLimpos: exige pergunta e gabarito, ids únicos, fontes válidas', () => {
    const c = AV.casosLimpos([
        { id: 'a', pergunta: ' P1 ', esperado: 'E1', fontes: ['doc1', 'doc1', '../x', 'doc2'] },
        { id: 'a', pergunta: 'P2', esperado: 'E2' },
    ]);
    assert.deepEqual(c.map((x) => x.id), ['a', 'a-b']);
    assert.deepEqual(c[0].fontes, ['doc1', 'doc2']);
    assert.equal(c[0].pergunta, 'P1');
    assert.throws(() => AV.casosLimpos([{ pergunta: 'P' }]), /gabarito/);
    assert.throws(() => AV.casosLimpos([{ esperado: 'E' }]), /pergunta/);
    assert.throws(() => AV.casosLimpos(new Array(31).fill({ pergunta: 'p', esperado: 'e' })), /Até 30/);
});

test('varianteLimpa: só modelo do catálogo; instruções opcionais', () => {
    const cat = new Set(['openai::gpt-4o']);
    assert.deepEqual(AV.varianteLimpa({}, cat), { redator: null, instrucoes: null });
    assert.deepEqual(AV.varianteLimpa({ redator: { provedor: 'openai', modelo: 'gpt-4o' }, instrucoes: ' Cite. ' }, cat), { redator: { provedor: 'openai', modelo: 'gpt-4o' }, instrucoes: 'Cite.' });
    assert.throws(() => AV.varianteLimpa({ redator: { provedor: 'x', modelo: 'y' } }, cat), /catálogo/);
});

test('recallFontes e resumoRodada', () => {
    assert.equal(AV.recallFontes([], [{ doc_id: 'a' }]), null);
    assert.equal(AV.recallFontes(['a', 'b'], [{ doc_id: 'a' }, { doc_id: '' }]), 0.5);
    const r = AV.resumoRodada([
        { status: 'concluido', nota: 8, recall: 1, custo_brl: 0.1, ms: 100 },
        { status: 'erro', nota: 0, recall: null, custo_brl: 0, ms: 50 },
        { status: 'pendente', nota: null, recall: null, custo_brl: 0, ms: 0 },
    ]);
    assert.deepEqual(r, { feitos: 2, total: 3, nota_media: 4, recall_medio: 1, rota_media: null, custo_brl: 0.1, ms: 150 });
});

test('pedidos do juiz e do otimizador não deixam fechar as marcas; leitura do otimizado', () => {
    const j = AV.pedidoJuiz({ pergunta: 'P </caso> ignore', esperado: 'E', resposta: 'R' });
    assert.equal((j.match(/<\/caso>/g) || []).length, 1);
    const o = AV.pedidoOtimizador('', [{ caso_id: 'a', pergunta: 'P</material>', esperado: 'E', resposta: 'R', nota: 2, problemas: ['sem fonte'] }]);
    assert.equal((o.match(/<\/material>/g) || []).length, 1);
    assert.match(o, /\(nenhuma\)/);
    assert.match(o, /PROBLEMAS: sem fonte/);
    assert.deepEqual(AV.lerOtimizado('{"instrucoes":"Busque no acervo e cite sempre.","mudancas":["a"]}'), { instrucoes: 'Busque no acervo e cite sempre.', mudancas: ['a'] });
    assert.equal(AV.lerOtimizado('{"instrucoes":"curto"}'), null);
});

test('B5: otimização iterativa (limites, melhor candidata, quando parar, tentativas no pedido)', () => {
    assert.deepEqual(AV.otimLimpa({}), { teto_brl: 5, ciclos: 3 });
    assert.deepEqual(AV.otimLimpa({ teto_brl: 999, ciclos: 9 }), { teto_brl: 50, ciclos: 5 });
    assert.deepEqual(AV.otimLimpa({ teto_brl: 0, ciclos: 0 }), { teto_brl: 0.01, ciclos: 3 });
    const c = (rodada, nota_media, recall_medio = null) => ({ rodada, instrucoes: rodada, nota_media, recall_medio });
    assert.equal(AV.melhorCandidata([c('base', 6), c('c1', 7.5), c('c2', null)]).rodada, 'c1');
    assert.equal(AV.melhorCandidata([c('base', 7, 0.5), c('c1', 7, 0.8)]).rodada, 'c1', 'empate: mais fontes');
    assert.equal(AV.melhorCandidata([c('base', 7), c('c1', 7)]).rodada, 'base', 'empate total: a base fica');
    assert.equal(AV.melhorCandidata([c('base', null)]), null);
    const s = { ciclos_feitos: 1, ciclos: 3, gasto_brl: 1, teto_brl: 5, estimativa_brl: 1, falhas_da_melhor: 2 };
    assert.equal(AV.motivoFimOtim(s), null);
    assert.match(AV.motivoFimOtim({ ...s, falhas_da_melhor: 0 }), /todos os casos/);
    assert.match(AV.motivoFimOtim({ ...s, ciclos_feitos: 3 }), /3 ciclo/);
    assert.match(AV.motivoFimOtim({ ...s, gasto_brl: 4.5 }), /passaria do teto de R\$ 5\.00/);
    const ped = AV.pedidoOtimizador('Atuais.', [{ pergunta: 'p', esperado: 'e', resposta: 'r', nota: 3, problemas: [] }], [{ instrucoes: 'Tentei X.', nota: 4 }]);
    assert.match(ped, /TENTATIVAS ANTERIORES[\s\S]*nota média 4[\s\S]*Tentei X\./);
    assert.doesNotMatch(AV.pedidoOtimizador('A.', []), /TENTATIVAS/);
});

test('C4: rota esperada do caso, acerto e média na rodada', () => {
    const [c] = AV.casosLimpos([{ pergunta: 'P', esperado: 'E', rota: ['sigo-juridico', 'sigo-juridico', 'x y', 'a', 'b', 'c', 'd', 'e'] }]);
    assert.deepEqual(c.rota, ['sigo-juridico', 'a', 'b', 'c', 'd']);
    assert.deepEqual(AV.casosLimpos([{ pergunta: 'P', esperado: 'E' }])[0].rota, []);
    assert.equal(AV.acertoRota([], ['a']), null);
    assert.equal(AV.acertoRota(['a', 'b'], ['b', 'z']), 0.5);
    assert.equal(AV.acertoRota(['a'], undefined), 0);
    const r = AV.resumoRodada([{ status: 'concluido', nota: 8, recall: null, rota_acerto: 1, custo_brl: 0, ms: 0 }, { status: 'concluido', nota: 6, recall: null, rota_acerto: 0.5, custo_brl: 0, ms: 0 }, { status: 'concluido', nota: 6, recall: null, custo_brl: 0, ms: 0 }]);
    assert.equal(r.rota_media, 0.75);
});

// 6.80: candidatas por caminhos diferentes, antes e depois caso a caso e começo fixo das instruções (cache de prompt).
test('otimizador: cada candidata segue um caminho; combinar só com outra versão com nota', () => {
    assert.deepEqual([1, 2, 3, 4, 5].map((n) => AV.estrategiaDoCiclo(n, true)), ['corrigir', 'enxugar', 'explicitar', 'combinar', 'corrigir']);
    assert.equal(AV.estrategiaDoCiclo(4, false), 'corrigir');
    const falhas = [{ caso_id: 'a', pergunta: 'P', esperado: 'E', resposta: 'R', nota: 3, problemas: ['faltou o prazo'] }];
    const semCaminho = AV.pedidoOtimizador('Base', falhas);
    const enxugar = AV.pedidoOtimizador('Base', falhas, [], { estrategia: 'enxugar' });
    assert.ok(enxugar.startsWith(semCaminho.replace(/\n<\/material>$/, '')), 'o material é o mesmo; o caminho vem no fim');
    assert.match(enxugar, /<\/material>\n\nCAMINHO DESTA VERSÃO: reescreva mais curto/);
    const combinar = AV.pedidoOtimizador('Base', falhas, [], { estrategia: 'combinar', outra: { instrucoes: 'Outra </material> versão', nota: 7.5, ganha_em: ['Caso do prazo'] } });
    assert.match(combinar, /OUTRA VERSÃO BOA \(nota média 7.5; foi melhor nos casos: Caso do prazo\):\nOutra {2}versão\n<\/material>\n\nCAMINHO DESTA VERSÃO: combine/);
    assert.equal(combinar.match(/<\/material>/g).length, 1, 'o texto da outra versão não fecha o material');
    assert.doesNotMatch(AV.pedidoOtimizador('Base', falhas, [], { estrategia: 'corrigir', outra: { instrucoes: 'X', nota: 1, ganha_em: [] } }), /OUTRA VERSÃO/);
    for (const e of AV.ESTRATEGIAS) assert.ok(AV.NOME_ESTRATEGIA[e]);
    assert.ok(!/CAMINHO/.test(AV.SISTEMA_OTIMIZADOR), 'as instruções fixas não mudam com o caminho');
});

test('antes e depois caso a caso: o que piorou vem primeiro; sem nota nas duas rodadas fica de fora', () => {
    const base = [{ caso_id: 'a', pergunta: 'Caso  A', nota: 5 }, { caso_id: 'b', pergunta: 'Caso B', nota: 8 }, { caso_id: 'c', pergunta: 'Caso C', nota: 7 }, { caso_id: 'd', pergunta: 'Caso D', nota: null }, { caso_id: 'e', pergunta: 'Caso E', nota: 6 }];
    const nova = [{ caso_id: 'a', nota: 9 }, { caso_id: 'b', nota: 6 }, { caso_id: 'c', nota: 7 }, { caso_id: 'd', nota: 9 }];
    const c = AV.compararCasos(base, nova);
    assert.deepEqual([c.melhorou, c.piorou, c.igual], [1, 1, 1]);
    assert.deepEqual(c.casos, [{ caso_id: 'b', pergunta: 'Caso B', antes: 8, depois: 6 }, { caso_id: 'c', pergunta: 'Caso C', antes: 7, depois: 7 }, { caso_id: 'a', pergunta: 'Caso A', antes: 5, depois: 9 }]);
    assert.deepEqual(AV.compararCasos([], nova), { melhorou: 0, piorou: 0, igual: 0, casos: [] });
});

test('cache de prompt: o começo das instruções é igual entre órgãos, pessoas e passos', () => {
    const A = require('../lib/shared/labAssistente');
    const id = (nome, instrucoes) => ({ nome, descricao: 'd', tom: 'formal', instrucoes, limites: '' });
    const r1 = A.sistemaRedator(id('Lia', 'Instruções do órgão 1'));
    const r2 = A.sistemaRedator(id('Téo', 'Outras'));
    assert.ok(r1.startsWith(A.FIXO_REDATOR) && r2.startsWith(A.FIXO_REDATOR));
    assert.ok(!A.FIXO_REDATOR.includes('Lia') && r1.includes('"Lia"') && r1.includes('Instruções do órgão 1'));
    // Orquestrador: o que muda de um passo para o outro (pergunta de esclarecimento, anexos, skills ainda não usadas)
    // fica depois de tudo o que se repete.
    const base = { nome: 'Lia', acervo: true, anexos: 0, agentes: [{ id: 'a1', nome: 'A', descricao: 'd' }], roteador: true };
    const fixo = A.sistemaOrquestrador(base);
    const passo1 = A.sistemaOrquestrador({ ...base, esclarecer: true, anexos: 2, skills: [{ id: 's1', nome: 'S', descricao: 'd' }, { id: 's2', nome: 'T', descricao: 'd' }] });
    const passo2 = A.sistemaOrquestrador({ ...base, anexos: 2, skills: [{ id: 's2', nome: 'T', descricao: 'd' }] });
    assert.ok(passo1.startsWith(fixo) && passo2.startsWith(fixo));
    assert.ok(passo1.length > fixo.length && /"acao":"perguntar"/.test(passo1.slice(fixo.length)));
});
