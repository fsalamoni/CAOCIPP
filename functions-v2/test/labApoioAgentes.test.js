// Análise preliminar, rodada 2: agentes e skills do motor, reordenador, marcações e lições (docs/ANALISE_PRELIMINAR.md 12).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../lib/shared/labApoioAgentes');
const A = require('../lib/shared/labApoio');
const M = require('../lib/shared/labApoioMotor');
const CH = require('../lib/shared/labChecagem');

test('catálogo: doze agentes (três da triagem), cada um com papel, temperatura e limite; uma skill por módulo', () => {
    assert.equal(G.AGENTES_APOIO.length, 12);
    assert.equal(G.agenteApoio('leitor').temperatura, 0, 'quem lê os autos não inventa');
    assert.deepEqual(G.AGENTES_APOIO.map((a) => a.id), [...G.AGENTES_IDS]);
    for (const a of G.AGENTES_APOIO) {
        assert.ok(['orquestrador', 'pesquisador', 'redator', 'critico'].includes(a.papel), a.id);
        assert.ok(a.temperatura >= 0 && a.temperatura <= 1 && a.max_tokens >= 500 && a.descricao.length > 30, a.id);
    }
    assert.equal(G.agenteApoio('fichador').temperatura, 0, 'quem copia trecho não inventa');
    assert.ok(G.agenteApoio('redator').temperatura > G.agenteApoio('verificador').temperatura);
    assert.deepEqual(Object.keys(G.SKILLS_APOIO), [...A.MODULOS_APOIO]);
});

test('configuração do motor: padrão, limites e o que o órgão ajusta', () => {
    const p = G.configMotor(null);
    assert.deepEqual(p.agentes, {});
    assert.equal(p.reordenar, true);
    assert.deepEqual(p.licoes, []);
    const c = G.configMotor({
        agentes: { redator: { instrucoes: '  Trate o consulente por Vossa Senhoria. ', temperatura: '0.456' }, fichador: { instrucoes: '', temperatura: null }, invasor: { instrucoes: 'x' }, juiz: { temperatura: 7 } },
        pecas: { processes: { estrutura: ' I. FATOS; II. DIREITO. ', checagem: [{ tipo: 'deve_ter', texto: 'opina-se', motivo: 'fecho' }, { tipo: 'x', texto: '' }] } },
        licoes: [' Cite a norma interna. ', '', 'Cite a norma interna.', 'x'.repeat(400)], reordenar: false,
    });
    assert.deepEqual(Object.keys(c.agentes), ['redator', 'juiz'], 'sem ajuste não fica gravado; id desconhecido some');
    assert.equal(c.agentes.redator.instrucoes, 'Trate o consulente por Vossa Senhoria.');
    assert.equal(c.agentes.redator.temperatura, 0.46);
    assert.equal(c.agentes.juiz.temperatura, 1, 'temperatura fica entre 0 e 1');
    assert.equal(c.pecas.processes.estrutura, 'I. FATOS; II. DIREITO.');
    assert.equal(c.pecas.processes.checagem.length, 1);
    assert.equal(c.pecas.parcerias.estrutura, '');
    assert.deepEqual(c.licoes.slice(0, 1), ['Cite a norma interna.']);
    assert.equal(c.licoes.length, 2);
    assert.equal(c.licoes[1].length, G.LIMITES_AGENTES.licao);
    assert.equal(c.reordenar, false);
    assert.equal(G.temperaturaDe(c, 'redator'), 0.46);
    assert.equal(G.temperaturaDe(c, 'fichador'), 0);
    // Pela configuração da função: recusa o que passa do limite, em vez de cortar calado.
    assert.equal(A.configApoio({}).motor.reordenar, true);
    assert.throws(() => A.configApoioLimpa({ motor: { agentes: { redator: { instrucoes: 'x'.repeat(1501) } } } }), /1500/);
    assert.throws(() => A.configApoioLimpa({ motor: { licoes: Array.from({ length: 21 }, (_, i) => `lição ${i}`) } }), /até 20/);
    assert.throws(() => A.configApoioLimpa({ motor: { licoes: ['x'.repeat(301)] } }), /300/);
    assert.throws(() => A.configApoioLimpa({ motor: { pecas: { expedientes: { estrutura: 'x'.repeat(2501) } } } }), /2500/);
});

test('instruções: o acréscimo do órgão vem depois e as lições só vão ao redator e ao analista', () => {
    const c = G.configMotor({ agentes: { fichador: { instrucoes: 'Dê preferência a pareceres do Conselho.' } }, licoes: ['Feche com "É o parecer."'] });
    const f = G.comAjustes('BASE', c, 'fichador');
    assert.ok(f.startsWith('BASE\n\n'));
    assert.match(f, /INSTRUÇÕES DO ÓRGÃO PARA ESTE AGENTE[^\n]*não mudam o formato[^\n]*\nDê preferência/);
    assert.ok(!f.includes('LIÇÕES DO ÓRGÃO'));
    assert.match(G.comAjustes('BASE', c, 'redator'), /LIÇÕES DO ÓRGÃO[^\n]*\n- Feche com "É o parecer\."/);
    assert.match(G.comAjustes('BASE', c, 'analista'), /LIÇÕES DO ÓRGÃO/);
    assert.equal(G.comAjustes('BASE', G.configMotor(null), 'redator'), 'BASE', 'sem ajuste, a instrução é a do código');
});

test('peça do módulo: skill padrão, estrutura do órgão e checagem sem IA', () => {
    const p = G.pecaEmUso(G.configMotor(null), 'parcerias');
    assert.equal(p.do_orgao, false);
    assert.match(p.estrutura, /plano de trabalho/);
    assert.match(M.sistemaMinuta('acervo', '', p.estrutura), /Estrutura da peça[^\n]*plano de trabalho[^\n]*Comece pela palavra "MINUTA"/);
    assert.match(M.sistemaMinuta('acervo', ''), /Estrutura da peça: Sem cabeçalho, ementa/, 'sem estrutura, a do método do parecerista');
    const o = G.pecaEmUso(G.configMotor({ pecas: { processes: { estrutura: 'I. FATOS; II. DIREITO.', checagem: [{ tipo: 'deve_ter', texto: 'opina-se', motivo: 'fecho do órgão' }] } } }), 'processes');
    assert.equal(o.do_orgao, true);
    assert.equal(o.estrutura, 'I. FATOS; II. DIREITO.');
    const boa = CH.checar('MINUTA\nEMENTA...\nIII. CONCLUSÃO\nAnte o exposto, opina-se pela legalidade.', [{ nome: o.nome, checagem: o.checagem }]);
    assert.deepEqual(boa.falhas, []);
    const ruim = CH.checar('Como modelo de linguagem, não posso opinar. Lei 8.666/93.', [{ nome: o.nome, checagem: o.checagem }]);
    assert.equal(ruim.falhas.length, 4, 'sem MINUTA, sem conclusão, sem o fecho do órgão e com fala do modelo');
    assert.equal(ruim.avisos.length, 1, 'norma revogada');
    assert.match(G.SKILLS_APOIO.expedientes.estrutura, /Sem destinatário, referência, número, ementa nem fecho/);
});

test('reordenador: lê a ordem, ignora lixo e nunca some com candidata por omissão', () => {
    const p = G.pedidoReordenar('Prorrogação de contrato emergencial.', ['Pode prorrogar?'], [{ k: 1, numero: '00010/2025', titulo: 'Prorrogação de contrato', categoria: 'Contratos', ano: '2025' }, { k: 2, numero: '', titulo: 'Férias' }]);
    assert.match(p, /1\. 00010\/2025 · 2025 · Contratos — Prorrogação de contrato\n2\.  — Férias/);
    assert.equal(G.lerOrdem('não sei', 3), null);
    assert.equal(G.lerOrdem('{"ordem": []}', 3), null);
    assert.equal(G.lerOrdem('{"ordem": "x"}', 3), null);
    const o = G.lerOrdem('Segue: {"ordem": [{"k": 3, "relacao": "Alta"}, {"k": 3, "relacao": "baixa"}, {"k": 9, "relacao": "alta"}, {"k": 1, "relacao": "NENHUMA"}, {"k": "2x"}]}', 4);
    assert.deepEqual(o, [{ k: 3, relacao: 'alta' }, { k: 1, relacao: 'nenhuma' }, { k: 2, relacao: 'baixa' }, { k: 4, relacao: 'baixa' }]);
    assert.equal(G.lerOrdem('{"ordem": [{"k": 1, "relacao": "média"}]}', 1)[0].relacao, 'media');
});

test('memória das marcações: "não pertinente" sai, "pertinente" vai para o começo', () => {
    const l = [{ registro_id: 'a' }, { registro_id: 'b' }, { registro_id: 'c' }, { registro_id: 'd' }];
    const r = G.aplicarMarcas(l, { b: 'nao', d: 'sim', z: 'nao' });
    assert.deepEqual(r.lista.map((x) => x.registro_id), ['d', 'a', 'c']);
    assert.equal(r.tiradas, 1);
    assert.equal(r.fixadas, 1);
    assert.deepEqual(G.aplicarMarcas(l, {}).lista, l);
});

test('lições: o aprendiz propõe, a pessoa aceita, e só então a lista muda', () => {
    const licoes = ['Seja claro.', 'Cite a Resolução 1/2020 em contratos.'];
    const pedido = G.pedidoAprendiz(licoes, [{ nota: 6, problemas: ['Não respondeu a questão 2.'] }, { nota: null, problemas: [] }]);
    assert.match(pedido, /LIÇÕES ATUAIS:\n1\. Seja claro\.\n2\. Cite/);
    assert.match(pedido, /Ensaio 1 \(nota 6\): Não respondeu a questão 2\.\nEnsaio 2 \(nota s\/n\): sem problemas apontados/);
    assert.deepEqual(G.lerOperacoes('nada', licoes), []);
    const ops = G.lerOperacoes(JSON.stringify({ operacoes: [
        { op: 'incluir', texto: 'Responda cada questão na conclusão.', motivo: 'faltou em 2 ensaios' },
        { op: 'incluir', texto: 'Seja claro.' },
        { op: 'trocar', indice: 1, texto: 'Use frases de até 3 linhas.' },
        { op: 'tirar', indice: 1 },
        { op: 'tirar', indice: 9 },
        { op: 'trocar', indice: 2, texto: '' },
        { op: 'apagar_tudo' },
    ] }), licoes);
    assert.deepEqual(ops.map((o) => [o.op, o.indice]), [['incluir', null], ['trocar', 1]], 'repetida, índice fora, texto vazio e operação desconhecida saem');
    assert.deepEqual(G.aplicarOperacoes(licoes, ops), ['Use frases de até 3 linhas.', 'Cite a Resolução 1/2020 em contratos.', 'Responda cada questão na conclusão.']);
    assert.deepEqual(G.aplicarOperacoes(licoes, [{ op: 'tirar', indice: 1, texto: '', motivo: '' }]), ['Cite a Resolução 1/2020 em contratos.']);
    assert.deepEqual(G.aplicarOperacoes(licoes, []), licoes);
    assert.equal(G.lerOperacoes(JSON.stringify({ operacoes: Array.from({ length: 10 }, (_, i) => ({ op: 'incluir', texto: `Lição ${i}` })) }), []).length, 6);
});

test('14/12: limites de saída que cabem o parecer ponto a ponto; resposta cortada pede o dobro, até o teto', () => {
    assert.ok(G.agenteApoio('redator').max_tokens >= 16000, 'o parecer ponto a ponto não cabia em 4.000');
    assert.ok(G.agenteApoio('enquadrador').max_tokens >= 8000, 'o JSON do enquadramento saía cortado em 2.500');
    assert.equal(G.novoLimite({ cortada: true }, 16000), 32000);
    assert.equal(G.novoLimite({ cortada: true }, 20000), G.MAX_SAIDA);
    assert.equal(G.novoLimite({ cortada: true }, G.MAX_SAIDA), 0, 'no teto não tenta de novo');
    assert.equal(G.novoLimite({}, 4000), 0, 'resposta inteira não repete');
    assert.match(G.notaDaData(new Date('2026-12-14T15:00:00Z')), /DATA DE HOJE: 14\/12\/2026\./);
    assert.match(G.notaDaData(new Date('2027-01-01T01:00:00Z')), /31\/12\/2026/, 'fuso de Brasília');
});

test('14/12: parecer da triagem — roteiro ponto a ponto, sem repetir, e a ressalva quando a triagem apontou devolução', () => {
    const e = { cenario: 'devolucao', consulta: 'generica', quesitos: ['i) É possível X?', 'ii) E Y?'], questoes_implicitas: ['É possível X?', 'Z depende de W?'], topicos_parecer: ['Prazo de Z'] };
    const r = M.roteiroDaTriagem(e, []);
    assert.deepEqual(r.itens.map((x) => x.tipo), ['quesito', 'quesito', 'questao', 'topico'], 'a questão igual ao quesito i) não repete');
    assert.equal(r.devolucao, true);
    const b = M.blocoRoteiro(r);
    assert.match(b, /PONTO A PONTO/);
    assert.match(b, /1\. \[Quesito\] i\) É possível X\?/);
    assert.match(b, /4\. \[Tópico apontado na triagem\] Prazo de Z/);
    assert.match(b, /como exceção/);
    // As questões que a pessoa confirmou no pedido mandam (ela pode ter editado).
    const p = M.roteiroDaTriagem({ ...e, cenario: 'atendimento', consulta: 'objetiva' }, ['Só esta?']);
    assert.deepEqual(p.itens.map((x) => x.texto), ['Só esta?', 'Prazo de Z']);
    assert.doesNotMatch(M.blocoRoteiro(p), /exceção/);
    assert.equal(M.blocoRoteiro(null), '');
    assert.ok(M.roteiroDaTriagem({ quesitos: Array.from({ length: 30 }, (_, i) => `Quesito ${i}`) }, []).itens.length <= M.MAX_ROTEIRO);
});
