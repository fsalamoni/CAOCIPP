// Laboratório, 6.71: o assistente enxerga a operação da IA do órgão (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/shared/labCentral');
const L = require('../lib/shared/labAcoes');
const A = require('../lib/shared/labAssistente');

const MIN = 60_000;
const agora = 10_000 * MIN;

test('andamento: mesma conta da barra (porcentagem, parada, lote, pausa, fim)', () => {
    const a = C.andamento({ total: 10, feitos: 3, erros: 1, criado_em: agora - 8 * MIN, atualizado_em: agora - MIN }, agora);
    assert.deepEqual([a.prontos, a.faltam, a.pct, a.restante, a.situacao], [4, 6, 40, 12 * MIN, 'andando']);
    assert.equal(C.andamento({ total: 10, feitos: 3, criado_em: agora - 60 * MIN, atualizado_em: agora - 20 * MIN }, agora).situacao, 'parada');
    assert.equal(C.andamento({ total: 10, feitos: 3, lote: true, criado_em: agora - 60 * MIN, atualizado_em: agora - 20 * MIN }, agora).situacao, 'lote');
    assert.equal(C.andamento({ total: 5, feitos: 1, pausa: 'O orçamento acabou.', criado_em: agora - MIN, atualizado_em: agora }, agora).situacao, 'pausada');
    assert.equal(C.andamento({ total: 2, feitos: 1, erros: 1, criado_em: agora - MIN }, agora).situacao, 'com_erros');
    assert.equal(C.andamento({ total: 2, feitos: 2, criado_em: agora - MIN }, agora).situacao, 'concluida');
});

test('linha da tarefa: diz se anda, por que parou e o que fazer', () => {
    const pausada = { id: 't1', nome: 'Análise dos pendentes', total: 2203, feitos: 1500, erros: 20, pausa: 'A conta no provedor está sem crédito.', por: 'Flávio', criado_em: agora - 300 * MIN, atualizado_em: agora - 40 * MIN };
    const l = C.linhaTarefa(pausada, agora, true);
    assert.match(l, /«Análise dos pendentes»/);
    assert.match(l, /pedida por Flávio/);
    assert.match(l, /PAUSADA/);
    assert.match(l, /69%: 1500 de 2203 documento\(s\) feito\(s\), 20 com erro, faltam 683/);
    assert.match(l, /motivo da pausa: A conta no provedor está sem crédito\./);
    assert.doesNotMatch(C.linhaTarefa(pausada, agora, false), /pedida por/);
    assert.match(C.orientacao(C.andamento(pausada, agora), pausada), /volta sozinha/);
    const travada = { id: 't2', total: 10, feitos: 3, criado_em: agora - 90 * MIN, atualizado_em: agora - 30 * MIN };
    assert.match(C.linhaTarefa(travada, agora, false), /TRAVADA\?/);
    assert.match(C.orientacao(C.andamento(travada, agora), travada), /ia_retomar/);
    const resposta = { id: 't3', tipo: 'assistente', nome: 'Pergunta', total: 3, feitos: 1, etapa: 'Buscando no acervo', criado_em: agora - MIN, atualizado_em: agora };
    assert.match(C.linhaTarefa(resposta, agora, false), /Resposta do assistente.*agora: Buscando no acervo/);
});

test('tarefas recentes e motivos agrupados', () => {
    const l = C.tarefasRecentes([
        { id: 'velha', total: 1, feitos: 1, criado_em: agora - 9000 * MIN, atualizado_em: agora - 8000 * MIN },
        { id: 'aberta-antiga', total: 5, feitos: 1, criado_em: agora - 9000 * MIN, atualizado_em: agora - 8000 * MIN },
        { id: 'nova', total: 1, feitos: 1, criado_em: agora - 5 * MIN, atualizado_em: agora - 4 * MIN },
    ], agora);
    assert.deepEqual(l.map((t) => t.id), ['nova', 'aberta-antiga'], 'a terminada há dias sai; a que falta fica');
    assert.deepEqual(C.agruparMotivos(['limite 429', 'limite  429', 'sem crédito', '']), [['limite 429', 2], ['sem crédito', 1], ['sem motivo registrado', 1]]);
});

test('pergunta sobre o andamento: consulta antes do orquestrador', () => {
    for (const p of ['Como está a evolução da análise dos documentos do acervo?', 'a análise travou?', 'Quantos documentos faltam na fila da IA?', 'a tarefa de organizar parou', 'Tem erro na análise do acervo?']) {
        assert.equal(C.perguntaSobreAndamento(p), true, p);
    }
    for (const p of ['Resuma o parecer sobre transporte escolar', 'Qual o prazo do processo 12/2026?', 'Faça uma análise jurídica da licitação']) {
        assert.equal(C.perguntaSobreAndamento(p), false, p);
    }
});

test('orquestrador recebe as operações da central, a regra e o mapa do SIGO', () => {
    const mapa = C.mapaSigo({ consultas: true, processo_eletronico: true, parcerias: false }, { acervo: true, assistente: true, agente: false });
    assert.match(mapa, /Consultas: /);
    assert.match(mapa, /Desligados neste órgão: .*Parcerias/);
    assert.match(mapa, /Ligados aqui: Acervo, Assistente\./);
    const s = A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0, ferramentas: C.OPS_OPERACAO, central: `${C.REGRA_OPERACAO}\n${mapa}` });
    for (const o of C.OPS_OPERACAO) assert.ok(s.includes(`- ${o.id} `), o.id);
    assert.match(s, /Nunca finalize dizendo que não há informação sem ter consultado/);
    assert.match(s, /MAPA DO SIGO/);
});

test('ações sobre a IA: catálogo, argumentos e as três chaves', () => {
    const retomar = L.ACAO.get('ia_retomar');
    const cancelar = L.ACAO.get('ia_cancelar');
    assert.equal(retomar.modulo, 'laboratorio');
    assert.deepEqual([L.argsAcao(retomar, {}).escopo, L.argsAcao(retomar, { escopo: 'pendentes' }).escopo, L.argsAcao(retomar, { escopo: 'tudo' }).escopo], ['erros', 'pendentes', 'erros']);
    assert.deepEqual(L.argsAcao(retomar, {}).registros, ['erros']);
    assert.equal(L.argsAcao(cancelar, { tarefa: 'Análise dos pendentes' }).tarefa, 'Análise dos pendentes');
    const cfg = L.configAcoesLimpa({ ia_retomar: { ligada: true, automatico: true, pessoas: ['u1'] } });
    assert.equal(cfg.ia_cancelar.ligada, false, 'tudo começa desligado');
    assert.equal(L.podeComandar(cfg, 'ia_retomar', 'u1', []), null);
    assert.match(L.podeComandar(cfg, 'ia_retomar', 'u2', []), /não tem a atribuição/);
    assert.deepEqual(L.acoesDa(cfg, 'u1', [], { laboratorio: true }).map((a) => a.id), ['ia_retomar']);
    assert.deepEqual(L.acoesDa(cfg, 'u1', [], { laboratorio: false }), [], 'Acervo desligado: sem a ação');
    assert.match(L.blocoAcoes([retomar]), /ia_retomar/);
});
