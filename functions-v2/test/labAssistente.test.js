// Laboratório, etapa 7: assistente. Configuração, atalho da identidade, protocolo do orquestrador, crítico, citações e exportação.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/shared/labAssistente');

test('config: padrão, limites e validação do nome', () => {
    const c = A.configAssistente(undefined);
    assert.equal(c.identidade.nome, 'Assistente');
    assert.equal(c.esforco_padrao, 'medio');
    assert.equal(A.pronto(c), false, 'sem modelos não está pronto');
    const x = A.configAssistente({
        identidade: { nome: '  Lia  ', tom: 'gritado', sugestoes: ['a', '', 'b', 'c', 'd', 'e', 'f', 'g'] },
        modelos: { orquestrador: [{ provedor: 'openai', modelo: 'm1' }, { provedor: 'openai', modelo: 'm1' }, { provedor: '', modelo: 'x' }], redator: [{ provedor: 'openai', modelo: 'm2' }] },
        esforcos: { rapido: { iteracoes: 99, teto_brl: -1, critico: true } },
        esforco_padrao: 'turbo', nota_minima: 50,
    });
    assert.equal(x.identidade.nome, 'Lia');
    assert.equal(x.identidade.tom, 'formal');
    assert.equal(x.identidade.sugestoes.length, 6);
    assert.equal(x.modelos.orquestrador.length, 1, 'sem repetir e sem vazio');
    assert.equal(x.esforcos.rapido.iteracoes, 20);
    assert.equal(x.esforcos.rapido.teto_brl, 0.05);
    assert.equal(x.esforcos.rapido.critico, true);
    assert.equal(x.esforco_padrao, 'medio');
    assert.equal(x.nota_minima, 10);
    assert.equal(A.pronto(x), true);
    assert.throws(() => A.configAssistenteLimpa({ identidade: { nome: '' } }), A.InvalidoAssistente);
    assert.throws(() => A.configAssistenteLimpa({ identidade: { nome: '<b>x</b>' } }), /sinais/);
});

test('atalho "quem é você": reconhece as formas comuns e não confunde perguntas de verdade', () => {
    for (const s of ['Quem é você?', 'quem e vc', 'Olá, quem é você?', 'Qual é o seu nome?', 'o que você faz?', 'Como você se chama']) assert.ok(A.perguntaIdentidade(s), s);
    for (const s of ['quem é você para decidir o prazo do processo 5/2026?', 'Quem é o promotor responsável?', 'resuma o parecer']) assert.ok(!A.perguntaIdentidade(s), s);
    const r = A.respostaIdentidade(A.configAssistente({ identidade: { nome: 'Lia', descricao: 'Ajuda o CAO.' } }).identidade);
    assert.match(r, /Sou Lia\. Ajuda o CAO\./);
    assert.match(r, /sem uso de IA/);
});

test('orquestrador: lê a ação em JSON (com cerca e texto em volta), recusa o resto, detecta repetição', () => {
    assert.deepEqual(A.lerAcao('Vou buscar.\n```json\n{"acao":"buscar_acervo","consulta":"nepotismo { cargo }","passo":1}\n```'), { acao: 'buscar_acervo', consulta: 'nepotismo { cargo }', passo: 1 });
    assert.deepEqual(A.lerAcao('{"acao":"ler","fonte":2}'), { acao: 'ler', fonte: 2 });
    assert.deepEqual(A.lerAcao('{"acao":"finalizar"}'), { acao: 'finalizar' });
    assert.equal(A.lerAcao('{"acao":"plano","passos":[]}'), null);
    assert.equal(A.lerAcao('{"acao":"apagar_tudo"}'), null);
    assert.equal(A.lerAcao('{"acao":"ler","fonte":"1"}'), null);
    assert.equal(A.lerAcao('sem json'), null);
    assert.equal(A.lerAcao('{"acao": "buscar_acervo", "consulta": '), null);
    assert.equal(A.assinaturaAcao({ acao: 'ler', fonte: 1, passo: 2 }), A.assinaturaAcao({ acao: 'ler', fonte: 1 }));
    const s = A.sistemaOrquestrador({ nome: 'Lia', acervo: false, anexos: 0 });
    assert.ok(!s.includes('"buscar_acervo"'), 'sem acervo não oferece busca');
    const e = A.estadoParaOrquestrador({ pergunta: 'p', historico: '', plano: [], buscas: [], fontes: [], lidas: [], anexos: [], passo: 1, total: 4 });
    assert.match(e, /PLANO: \(nenhum\)/);
    assert.match(e, /PASSO 1 de 4/);
});

test('G1: busca com várias consultas e filtros da taxonomia; estado enxuto do orquestrador', () => {
    assert.deepEqual(A.lerAcao('{"acao":"buscar_acervo","consultas":["a","b","a","c","d"],"filtros":{"tipo":"parecer","area":"","de":"2020","ate":"2024","x":"y"}}'),
        { acao: 'buscar_acervo', consulta: 'a', mais: ['b', 'c'], filtros: { tipo: 'parecer', de: '2020-01-01', ate: '2024-12-31' } });
    assert.deepEqual(A.lerAcao('{"acao":"buscar_acervo","consulta":"x","filtros":{"de":"ontem"}}'), { acao: 'buscar_acervo', consulta: 'x' });
    assert.equal(A.lerAcao('{"acao":"buscar_acervo","consultas":[]}'), null);
    const tax = { tipos: ['Parecer', 'Ofício'], areas: ['Saúde'], assuntos: [], naturezas: [] };
    assert.deepEqual(A.filtrosDaTaxonomia({ tipo: 'oficio', area: 'Educação', de: '2020-01-01' }, tax), { tipo: 'Ofício', de: '2020-01-01' });
    assert.equal(A.filtrosDaTaxonomia({ area: 'Educação' }, tax), null);
    assert.equal(A.textoFiltros({ tipo: 'Ofício', de: '2020-01-01' }), 'tipo Ofício, de 2020-01-01');
    const s = A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0, taxonomia: A.blocoTaxonomia(tax) });
    assert.match(s, /"consultas"/);
    assert.match(s, /FILTROS POSSÍVEIS .*tipo: Parecer; Ofício/);
    assert.ok(!A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0 }).includes('FILTROS POSSÍVEIS'));
    // Só as 10 fontes mais novas ainda não lidas levam trecho; lidas e antigas vão como referência.
    const fontes = Array.from({ length: 13 }, (_, i) => ({ n: i + 1, doc_id: `d${i}`, titulo: `Doc ${i + 1}`, pag_ini: 0, pag_fim: 0, trecho: `trecho ${i + 1}`, rotulo: null }));
    const e = A.estadoParaOrquestrador({ pergunta: 'p', historico: '', plano: [], buscas: [{ consulta: 'q', achou: 13, filtros: 'tipo Parecer' }], fontes, lidas: ['[13]'], anexos: [], passo: 2, total: 4 });
    assert.match(e, /"q" \[tipo Parecer\] → 13/);
    assert.match(e, /\[1\] Doc 1 — trecho já visto/);
    assert.match(e, /\[13\] Doc 13 — lida/);
    assert.ok(e.includes('trecho 3') && !e.includes('trecho 2\n'), 'a partir da 3ª (10 mais novas não lidas) vai trecho');
});

test('G2: lacunas do crítico só com completude abaixo da mínima; opção desligada por padrão', () => {
    assert.equal(A.configAssistente({}).replanejar, false);
    assert.equal(A.configAssistente({ replanejar: true }).replanejar, true);
    const n = { nota: 6, eixos: { fidelidade: 6, completude: 5 }, problemas: ['fidelidade: número errado', 'completude: faltou o prazo', 'Não trata da multa'] };
    assert.deepEqual(A.lacunasDoCritico(n, 7), ['completude: faltou o prazo', 'Não trata da multa']);
    assert.deepEqual(A.lacunasDoCritico({ ...n, eixos: { fidelidade: 6, completude: 8 } }, 7), [], 'completude boa: só a reescrita de sempre');
    assert.deepEqual(A.lacunasDoCritico({ nota: 5, eixos: { completude: 4 }, problemas: ['clareza: confuso'] }, 7), ['a resposta não cobre tudo o que o pedido pede']);
    assert.deepEqual(A.lacunasDoCritico({ nota: 5, problemas: ['fidelidade: inventou'] }, 7), [], 'sem eixos, só problemas de conteúdo');
    assert.deepEqual(A.lacunasDoCritico(null, 7), []);
    assert.match(A.blocoLacunas(['faltou o prazo']), /LACUNAS: faltou o prazo\nFaça UMA ação/);
});

test('crítico, citações, fontes e exportação', () => {
    assert.deepEqual(A.lerNota('```json\n{"nota":12,"problemas":["a"]}\n```'), { nota: 10, problemas: ['a'] });
    assert.equal(A.lerNota('nota boa'), null);
    assert.deepEqual(A.citacoesUsadas('a [2] b [1] c [2] d [9] [x]', 3), [1, 2]);
    const fontes = [{ n: 1, doc_id: 'd', titulo: 'Parecer 1', pag_ini: 3, pag_fim: 4, trecho: 'trecho curto', rotulo: null }];
    const b = A.blocoFontes(fontes, { 1: 'leitura longa' }, [{ n: 1, nome: 'a.txt', texto: 'texto do anexo' }]);
    assert.match(b, /\[1\] Parecer 1 \(p\. 3-4\)\n<documento n="1" origem="acervo">\nleitura longa\n<\/documento>/);
    assert.match(b, /ANEXO 1 \(a\.txt\)/);
    assert.equal(A.tituloDaPergunta('x'.repeat(80)).length, 58);
    assert.equal(A.tituloDaPergunta('   '), 'Nova conversa');
    const md = A.conversaEmMarkdown({ titulo: 'T', assistente: 'Lia' }, [
        { pergunta: 'P?', resposta: 'R [1]', status: 'concluido', fontes, custo_brl: 0.1234, em: '2026-12-02 10:00' },
        { pergunta: 'Q?', resposta: '', status: 'erro', fontes: [], custo_brl: 0, em: null, erro: 'sem orçamento' },
    ], { 0: [{ texto: 'Plano', tecnico: 'm1' }] });
    assert.match(md, /^# T/);
    assert.match(md, /1\. Parecer 1, p\. 3/);
    assert.match(md, /- Plano \(m1\)/);
    assert.match(md, /Sem resposta: sem orçamento/);
    assert.match(md, /R\$ 0,12/);
});

test('A7: roteador (complexidade ao finalizar, só com redator de pedidos simples) e cache de respostas na configuração', () => {
    assert.deepEqual(A.lerAcao('{"acao":"finalizar","complexidade":"simples"}'), { acao: 'finalizar', complexidade: 'simples' });
    assert.deepEqual(A.lerAcao('{"acao":"finalizar","complexidade":"talvez"}'), { acao: 'finalizar' });
    assert.match(A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0, roteador: true }), /"complexidade"/);
    assert.doesNotMatch(A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0 }), /complexidade/);
    const c = A.configAssistente({ modelos: { simples: [{ provedor: 'openai', modelo: 'mini' }] }, cache_respostas: true });
    assert.deepEqual([c.modelos.simples.length, c.cache_respostas], [1, true]);
    assert.deepEqual([A.configAssistente({}).modelos.simples, A.configAssistente({}).cache_respostas], [[], false]);
    assert.equal(A.NOME_PAPEL.simples, 'Redator de pedidos simples');
});

test('A9: delegar a vários agentes em paralelo (até 3, sem repetidos)', () => {
    const t = (o) => A.lerAcao(JSON.stringify(o));
    assert.deepEqual(t({ acao: 'delegar_varios', tarefas: [{ agente: 'a', tarefa: 'x' }, { agente: 'a', tarefa: 'y' }, { agente: 'b', tarefa: '' }, { agente: 'c', tarefa: 'z' }, { agente: 'd', tarefa: 'w' }, { agente: 'e', tarefa: 'v' }] }),
        { acao: 'delegar_varios', tarefas: [{ agente: 'a', tarefa: 'x' }, { agente: 'c', tarefa: 'z' }, { agente: 'd', tarefa: 'w' }] });
    assert.equal(t({ acao: 'delegar_varios', tarefas: [] }), null);
    const ag = (id) => ({ id, nome: id, descricao: id });
    assert.match(A.sistemaOrquestrador({ nome: 'X', acervo: true, anexos: 0, agentes: [ag('a'), ag('b')] }), /delegar_varios/);
    assert.doesNotMatch(A.sistemaOrquestrador({ nome: 'X', acervo: true, anexos: 0, agentes: [ag('a')] }), /delegar_varios/);
});

test('B6: cache por sentido (configuração, cosseno e a guardada mais parecida)', () => {
    assert.deepEqual(A.configAssistente({}).cache_semantico, { ligado: false, limiar: 0.95 }, 'desligado por padrão');
    assert.deepEqual(A.configAssistente({ cache_semantico: { ligado: true, limiar: 0.5 } }).cache_semantico, { ligado: true, limiar: 0.85 });
    assert.deepEqual(A.configAssistente({ cache_semantico: { ligado: 'sim', limiar: 2 } }).cache_semantico, { ligado: false, limiar: 0.99 });
    assert.equal(A.cosseno([1, 0], [1, 0]), 1);
    assert.equal(A.cosseno([1, 0], [0, 1]), 0);
    assert.equal(A.cosseno([1, 0], [1, 0, 0]), 0, 'dimensões diferentes não comparam');
    const agora = 1000;
    const g = [
        { id: 'a', vetor: [1, 0], expira_ms: 2000 },
        { id: 'b', vetor: [0.98, 0.2], expira_ms: 2000 },
        { id: 'velha', vetor: [1, 0], expira_ms: 500 },
    ];
    assert.equal(A.maisParecida([1, 0], g, 0.95, agora).id, 'a');
    assert.equal(A.maisParecida([0.98, 0.2], g, 0.95, agora).id, 'b');
    assert.equal(A.maisParecida([0, 1], g, 0.95, agora), null, 'abaixo do limiar');
    assert.equal(A.maisParecida([1, 0], [g[2]], 0.5, agora), null, 'vencida');
});
