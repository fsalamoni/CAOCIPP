// Análise preliminar, etapa 2: pedido, quem vê, estimativa e leitura das respostas. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/shared/labApoio');
const M = require('../lib/shared/labApoioMotor');

const cfg = (x = {}) => A.configApoio({ modulos: { processes: { ligado: true } }, ...x });
const CTX = 'Município pergunta se pode prorrogar contrato emergencial de transporte escolar.';

test('pedido: contexto mínimo, questões, base e restrição', () => {
    assert.throws(() => M.pedidoLimpo({ contexto: 'curto' }, cfg(), false), /contexto/);
    assert.throws(() => M.pedidoLimpo({ contexto: 'x'.repeat(8001) }, cfg(), false), /8000/);
    const p = M.pedidoLimpo({ contexto: CTX, questoes: 'Pode prorrogar?\n\n  Por quanto tempo?  ' }, cfg(), false);
    assert.deepEqual(p.questoes, ['Pode prorrogar?', 'Por quanto tempo?']);
    assert.equal(p.base, 'acervo');
    assert.equal(p.profundidade, 'padrao');
    assert.throws(() => M.pedidoLimpo({ contexto: CTX, questoes: Array(11).fill('q') }, cfg(), false), /10 questões/);
    assert.throws(() => M.pedidoLimpo({ contexto: CTX, base: 'acervo_web' }, cfg(), false), /web/);
    assert.throws(() => M.pedidoLimpo({ contexto: CTX, base: 'acervo_geral' }, cfg({ permitir_geral: false }), false), /conhecimento geral/);
    assert.throws(() => M.pedidoLimpo({ contexto: CTX }, cfg(), true), /restrição de acesso/);
    assert.equal(M.pedidoLimpo({ contexto: CTX, confirmo_restrita: true }, cfg(), true).confirmo_restrita, true);
    // Sem coleções no pedido, valem as do órgão.
    assert.deepEqual(M.pedidoLimpo({ contexto: CTX }, cfg({ colecoes: ['c1'] }), false).colecoes, ['c1']);
});

test('quem vê: grupo, todos e restrita', () => {
    const a = { por: 'pede', restrita: false };
    const q = (x) => ({ uid: 'u', configura: false, responsavel: 'resp', atribuicao: false, ...x });
    assert.equal(M.podeVerAnalise(cfg(), a, q({ uid: 'pede' })), true);
    assert.equal(M.podeVerAnalise(cfg(), a, q({ uid: 'resp' })), true);
    assert.equal(M.podeVerAnalise(cfg(), a, q({ configura: true })), true);
    assert.equal(M.podeVerAnalise(cfg(), a, q()), false);
    assert.equal(M.podeVerAnalise(cfg(), a, q({ atribuicao: true })), true);
    assert.equal(M.podeVerAnalise(cfg({ quem_ve: 'todos' }), a, q()), true);
    // Restrita: só quem pediu, o responsável e quem configura, mesmo com "todos" e com atribuição.
    const r = { por: 'pede', restrita: true };
    assert.equal(M.podeVerAnalise(cfg({ quem_ve: 'todos' }), r, q({ atribuicao: true })), false);
    assert.equal(M.podeVerAnalise(cfg(), r, q({ uid: 'resp' })), true);
});

test('estimativa: cresce com as semelhantes e a profundidade; sem preço, zero', () => {
    const preco = { entrada: 3, saida: 15 };
    const p = { orquestrador: preco, pesquisador: null, redator: preco };
    const e = (x) => M.estimarApoioBrl({ contexto: 2000, questoes: 2, semelhantes: 10, profundidade: 'padrao', ...x }, p, 5.5);
    assert.ok(e() > 0);
    assert.ok(e({ semelhantes: 20 }) > e());
    assert.ok(e({ profundidade: 'profunda' }) > e());
    assert.equal(M.estimarApoioBrl({ contexto: 1, questoes: 1, semelhantes: 1, profundidade: 'padrao' }, { orquestrador: null, pesquisador: null, redator: null }, 5), 0);
    // Preço em reais não multiplica pela cotação.
    const brl = M.estimarApoioBrl({ contexto: 0, questoes: 1, semelhantes: 0, profundidade: 'padrao' }, { orquestrador: { entrada: 1, saida: 1, moeda: 'BRL' }, pesquisador: null, redator: null }, 100);
    assert.ok(brl < 0.01);
});

test('entendimento: lê o JSON e, sem formato, cai no pedido', () => {
    const p = M.pedidoLimpo({ contexto: CTX, questoes: ['Pode prorrogar?'] }, cfg(), false);
    const e = M.lerEntendimento('ok {"materia":"Contrato emergencial","resumo":"r","questoes":["Q1","Q2"],"palavras_chave":["prorrogação","transporte escolar"],"normas":["Lei 14.133, art. 75"],"lacunas":[]}', p);
    assert.equal(e.materia, 'Contrato emergencial');
    assert.deepEqual(e.questoes, ['Q1', 'Q2']);
    assert.match(M.consultaDeBusca(e, CTX), /Contrato emergencial prorrogação transporte escolar/);
    const vazio = M.lerEntendimento('sem json', p);
    assert.deepEqual(vazio.questoes, ['Pode prorrogar?']);
    assert.equal(M.consultaDeBusca(vazio, CTX), CTX);
});

test('ficha: semelhança, pontos e trecho literal', () => {
    const f = M.lerFicha('{"resumo":"r","semelhanca":"Média","porque":"p","conclusao":"c","pontos":[{"texto":"t","trecho":"o prazo máximo é de um ano","pagina":2},{"texto":""}]}');
    assert.equal(f.semelhanca, 'media');
    assert.equal(f.pontos.length, 1);
    assert.equal(f.pontos[0].pagina, 2);
    assert.equal(M.lerFicha('nada'), null);
    const texto = '[p. 2]\nConclui-se que o   prazo máximo\né de um ano, improrrogável.';
    assert.equal(M.trechoLiteral('o prazo máximo é de um ano', texto), true);
    assert.equal(M.trechoLiteral('o prazo é de dois anos', texto), false);
    assert.equal(M.trechoLiteral('um ano', texto), false); // curto demais para valer como transcrição
});

test('questões: fontes fora do intervalo saem; sem formato, uma linha por questão', () => {
    const e = { questoes: ['A?', 'B?'] };
    const q = M.lerQuestoes('{"questoes":[{"questao":"A?","fontes_dizem":"diz [1]","fontes":[1,9],"convergem":"sim","lacunas":""}]}', e, 2);
    assert.deepEqual(q[0].fontes, [1]);
    assert.equal(q[0].convergem, 'sim');
    const f = M.lerQuestoes('x', e, 2);
    assert.equal(f.length, 2);
    assert.equal(f[1].convergem, 'sem_fontes');
});

test('etapa 3: termos, nota estruturada e fusão', () => {
    assert.deepEqual(M.termosDe('Prorrogação do Contrato de transporte'), ['prorrogacao', 'contrato', 'transporte']);
    const t = M.termosDe('contrato emergencial prorrogação');
    assert.equal(M.notaEstruturada(t, 'Concurso público', false), 0);
    assert.equal(M.notaEstruturada(t, 'Pode prorrogar contrato emergencial?', false), 1, 'prefixo acha prorrogar');
    assert.ok(M.notaEstruturada(t, 'Contrato de obra', true) > M.notaEstruturada(t, 'Contrato de obra', false));
    assert.equal(M.notaEstruturada([], 'x', true), 0);
    assert.deepEqual(M.fundirListas([['a', 'b'], ['b', 'c']]).map((x) => x.id), ['b', 'a', 'c']);
    assert.equal(M.pedidoLimpo({ contexto: CTX, incluir_restritos: true }, cfg(), false).incluir_restritos, true);
    assert.equal(M.pedidoLimpo({ contexto: CTX }, cfg(), false).incluir_restritos, false);
});

test('minuta: base e guia entram nas instruções; passos na ordem', () => {
    assert.match(M.sistemaMinuta('acervo', ''), /só o acervo/);
    assert.match(M.sistemaMinuta('acervo_geral', 'Use "Senhor Prefeito".'), /Senhor Prefeito/);
    assert.equal(M.PASSOS[0], 'preparo');
    assert.equal(M.PASSOS[M.PASSOS.length - 1], 'entrega');
    assert.equal(M.PASSOS.length, 10);
});

test('etapa 4 (T10): transcrição entre aspas confere com a fonte, sem acento, caixa e marca de página', () => {
    const fontes = { 1: '[p. 1]\nA prorrogação do contrato emergencial é VEDADA pelo art. 75, VIII.\n[p. 2]\nTexto da página dois sobre o prazo.' };
    assert.equal(M.trechoLiteral('a prorrogacao do contrato emergencial e vedada', fontes[1]), true);
    assert.equal(M.trechoLiteral('é vedada pelo art. 75, VIII. Texto da página dois', fontes[1]), true, 'atravessa a marca [p. N]');
    assert.equal(M.trechoLiteral('A prorrogação do contrato [...] vedada pelo art. 75', fontes[1]), true, 'supressão divide em partes');
    assert.equal(M.trechoLiteral('curto', fontes[1]), false);
    const ok = M.conferirTranscricoes('Como já dito, “A prorrogação do contrato emergencial é vedada” [1].', fontes);
    assert.deepEqual([ok.transcricoes, ok.problemas.length], [1, 0]);
    const ruim = M.conferirTranscricoes('Diz "a prorrogação é sempre permitida pela lei" [1] e "texto de fonte que não existe aqui" [2], mas "sem citação nenhuma aqui".', fontes);
    assert.equal(ruim.transcricoes, 2);
    assert.deepEqual(ruim.problemas.map((p) => p.fontes), [[1], [2]]);
    assert.match(M.pedidoCorrecaoTranscricao(ruim.problemas), /sempre permitida/);
});

test('etapa 5: anexos no pedido e no texto ao modelo', () => {
    assert.deepEqual(M.pedidoLimpo({ contexto: CTX, anexos: ['a1', 'a1', 'x/y', 3] }, cfg(), false).anexos, ['a1']);
    assert.deepEqual(M.pedidoLimpo({ contexto: CTX }, cfg(), false).anexos, []);
    assert.throws(() => M.pedidoLimpo({ contexto: CTX, anexos: ['a', 'b', 'c', 'd', 'e', 'f'] }, cfg(), false), /Até 5 documentos/);
    const p = M.pedidoLimpo({ contexto: CTX }, cfg(), false);
    assert.match(M.pedidoEntendimento('capa', p, [{ titulo: 'Ofício', texto: 'Fatos do caso.' }]), /<documento n="anexo 1" origem="anexo">\nOfício/);
    assert.doesNotMatch(M.pedidoEntendimento('capa', p), /ANEXADOS/);
    assert.equal(M.blocoAnexos([], 10), '');
});

test('etapa 4 (T9): modelos de estilo e guia', () => {
    const m = M.modelosDeEstilo(['fix1'], [{ modelo_id: 'a' }, { modelo_id: null }, { modelo_id: 'fix1' }, { modelo_id: 'b' }, { modelo_id: 'c' }, { modelo_id: 'd' }]);
    assert.deepEqual(m.map((x) => `${x.origem}:${x.id}`), ['fixado:fix1', 'semelhante:a', 'semelhante:b', 'semelhante:c']);
    assert.equal(M.ehModeloDeEstilo({ documento_id: 'x', tipo_documento: 'parecer' }), true);
    assert.equal(M.ehModeloDeEstilo({ documento_id: 'x', tipo_documento: 'anexo' }), false);
    assert.equal(M.ehModeloDeEstilo({ tipo_documento: 'capa' }), false);
    assert.match(M.pedidoGuia([{ titulo: 'Parecer 1', texto: 'É o parecer.' }]), /<documento n="parecer 1"/);
    assert.match(M.SISTEMA_GUIA, /GUIA DE ESTILO/);
});

test('etapa 7: contexto do ensaio só da capa e linha de uso do mês', () => {
    const t = M.contextoDoEnsaio({ process_number: '00042/2026', consultant: 'Prefeitura A', matter_object: 'Prorrogação de contrato emergencial', conclusao: 'NÃO ENTRA' });
    assert.match(t, /00042\/2026/);
    assert.match(t, /Prefeitura A/);
    assert.ok(!t.includes('NÃO ENTRA'));
    assert.ok(M.pedidoLimpo({ contexto: M.contextoDoEnsaio({}), questoes: [] }, cfg(), false).contexto.length >= 30, 'capa vazia ainda passa no mínimo');
    assert.deepEqual(A.resumoApoioMes({ analises: 3, ensaios: 1, custo_brl: 2 }), { analises: 3, ensaios: 1, custo_brl: 2, custo_medio_brl: 0.5 });
    assert.deepEqual(A.resumoApoioMes(undefined), { analises: 0, ensaios: 0, custo_brl: 0, custo_medio_brl: 0 });
});

test('etapa 8: contexto do ensaio de parceria e de expediente usa os campos do módulo', () => {
    const p = M.contextoDoEnsaio({ object: 'Fomento a oficinas culturais', partnership_type: 'Termo de fomento', subject: 'Cultura' }, A.PERFIL_MODULO.parcerias, 'PGEA 77/2026');
    assert.match(p, /da parceria PGEA 77\/2026/);
    assert.match(p, /Tipo de parceria: Termo de fomento/);
    assert.match(p, /Objeto: Fomento a oficinas culturais/);
    const e = M.contextoDoEnsaio({ object: 'Pedido de informações', origin: 'Câmara Municipal' }, A.PERFIL_MODULO.expedientes, '123');
    assert.match(e, /do expediente 123/);
    assert.match(e, /Origem: Câmara Municipal/);
    assert.ok(!/Matéria/.test(e), 'origem não se repete como matéria');
});
