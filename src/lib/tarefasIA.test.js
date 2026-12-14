import { test } from 'node:test';
import assert from 'node:assert/strict';
import { andamento, duracao, visiveis } from './tarefasIA.js';

const MIN = 60_000;
const agora = 1_000 * MIN;

test('6.61 andamento: porcentagem, tempo restante pelo ritmo e situação', () => {
    const a = andamento({ total: 10, feitos: 3, erros: 1, criado_em: agora - 8 * MIN, atualizado_em: agora - MIN }, agora);
    assert.deepEqual([a.prontos, a.faltam, a.pct, a.restante, a.situacao], [4, 6, 40, 12 * MIN, 'andando']);
    assert.equal(andamento({ total: 10, feitos: 3, criado_em: agora - 60 * MIN, atualizado_em: agora - 20 * MIN }, agora).situacao, 'parada');
    assert.equal(andamento({ total: 10, feitos: 3, lote: true, criado_em: agora - 60 * MIN, atualizado_em: agora - 20 * MIN }, agora).situacao, 'lote');
    assert.equal(andamento({ total: 2, feitos: 2, criado_em: agora - MIN }, agora).situacao, 'concluida');
    assert.equal(andamento({ total: 2, feitos: 1, erros: 1, criado_em: agora - MIN }, agora).situacao, 'com_erros');
    assert.equal(andamento({ total: 5, feitos: 1, cancelados: 4, cancelada_em: agora, criado_em: agora - MIN }, agora).situacao, 'cancelada');
    assert.equal(andamento({ total: 5, criado_em: agora - MIN }, agora).restante, null, 'sem ritmo ainda');
    // 6.62: pausa dita pelo servidor vale enquanto falta documento; terminada a tarefa, não.
    assert.equal(andamento({ total: 5, feitos: 1, pausa: 'O orçamento acabou.', criado_em: agora - MIN, atualizado_em: agora }, agora).situacao, 'pausada');
    assert.equal(andamento({ total: 1, feitos: 1, pausa: 'x', criado_em: agora - MIN }, agora).situacao, 'concluida');
});

test('6.61 duração e tarefas visíveis', () => {
    assert.deepEqual([duracao(40_000), duracao(3 * MIN), duracao(65 * MIN)], ['40 s', '3 min', '1 h 05 min']);
    const v = visiveis([
        { id: 'velha', total: 1, feitos: 1, criado_em: agora - 5000 * MIN, atualizado_em: agora - 4000 * MIN },
        { id: 'a', total: 3, feitos: 1, criado_em: agora - 10 * MIN },
        { id: 'resposta-velha', tipo: 'assistente', total: 2, feitos: 2, criado_em: agora - 30 * MIN, atualizado_em: agora - 20 * MIN },
        { id: 'apoio-parado', tipo: 'apoio', total: 10, feitos: 3, criado_em: agora - 5000 * MIN, atualizado_em: agora - 4000 * MIN },
        { id: 'auto-parada', origem: 'envio', total: 3, feitos: 1, criado_em: agora - 5000 * MIN, atualizado_em: agora - 4000 * MIN },
        { id: 'b', total: 1, feitos: 1, criado_em: agora - 5 * MIN, atualizado_em: agora - 4 * MIN },
    ], agora);
    assert.deepEqual(v.map((t) => t.id), ['b', 'a'], 'a terminada há dias some; mais nova primeiro');
});

test('6.65 etapas da tarefa e de cada arquivo', async () => {
    const { etapaDaTarefa, etapasDoArquivo } = await import('./tarefasIA.js');
    assert.equal(etapaDaTarefa({ total: 3, criado_em: agora, atualizado_em: agora }), 1);
    assert.equal(etapaDaTarefa({ total: 3, criado_em: agora - MIN, atualizado_em: agora }), 2);
    assert.equal(etapaDaTarefa({ total: 3, feitos: 3, criado_em: agora }), 3);
    const estados = (it) => etapasDoArquivo(it).map((e) => e.estado);
    assert.deepEqual(estados({ situacao: 'na_fila' }), ['agora', 'espera', 'espera', 'espera']);
    assert.deepEqual(estados({ situacao: 'processando' }), ['feito', 'agora', 'agora', 'agora']);
    assert.deepEqual(estados({ situacao: 'erro' }), ['feito', 'pulado', 'erro', 'pulado']);
    const pronto = etapasDoArquivo({ situacao: 'concluido', passos: { analise: { situacao: 'feito', modelo: 'm', reserva: true }, vetores: { situacao: 'nao_configurado' } } });
    assert.deepEqual(pronto.map((e) => e.estado), ['feito', 'pulado', 'feito', 'pulado']);
    assert.equal(pronto[2].detalhe, 'm · modelo reserva');
    assert.equal(pronto[3].detalhe, 'sem modelo escolhido');
});

test('6.68 destino da tarefa: conversa, avaliação e registro; nada fora do padrão', async () => {
    const { destinoDaTarefa, ehAnalise } = await import('./tarefasIA.js');
    const t = (abre) => ({ organization_id: 'org1', abre });
    assert.equal(destinoDaTarefa(t({ tipo: 'conversa', id: 'c1' }), '/Organization'), '/Organization?id=org1&tab=assistente&conversa=c1');
    assert.equal(destinoDaTarefa(t({ tipo: 'avaliacao' }), '/Organization'), '/Organization?id=org1&tab=admin&secao=qualidade_ia&aba=avaliacao');
    assert.equal(destinoDaTarefa(t({ tipo: 'registro', modulo: 'processes' }), '/Organization'), '/Organization?id=org1&tab=processes');
    assert.equal(destinoDaTarefa(t({ tipo: 'conversa', id: 'a&b=1' }), '/Organization'), null);
    // 6.81: o atalho do apoio abre o registro; as ações de uma chamada abrem a aba da configuração ou o acervo.
    assert.equal(destinoDaTarefa(t({ tipo: 'registro', modulo: 'processes', id: 'abc123' }), '/Organization'), '/Organization?id=org1&tab=processes&abrir=abc123');
    assert.equal(destinoDaTarefa(t({ tipo: 'registro', modulo: 'processes', id: 'a&b' }), '/Organization'), '/Organization?id=org1&tab=processes');
    // A análise preliminar ou a triagem reabre a janela da própria análise; id inválido fica só no registro.
    assert.equal(destinoDaTarefa(t({ tipo: 'registro', modulo: 'processes', id: 'abc123', analise: 'an9' }), '/Organization'), '/Organization?id=org1&tab=processes&abrir=abc123&analise=an9');
    assert.equal(destinoDaTarefa(t({ tipo: 'registro', modulo: 'processes', id: 'abc123', analise: 'x&y' }), '/Organization'), '/Organization?id=org1&tab=processes&abrir=abc123');
    assert.equal(destinoDaTarefa(t({ tipo: 'secao', secao: 'jurimetria' }), '/Organization'), '/Organization?id=org1&tab=admin&secao=jurimetria');
    assert.equal(destinoDaTarefa(t({ tipo: 'secao', secao: 'a&b' }), '/Organization'), null);
    assert.equal(destinoDaTarefa(t({ tipo: 'config', aba: 'acervo_ia' }), '/Organization'), '/Organization?id=org1&tab=admin&secao=acervo&aba=acervo_ia');
    assert.equal(destinoDaTarefa(t({ tipo: 'config', aba: 'x&y' }), '/Organization'), null);
    assert.equal(destinoDaTarefa(t({ tipo: 'acervo' }), '/Organization'), '/Organization?id=org1&tab=acervo');
    assert.equal(destinoDaTarefa(t(undefined), '/Organization'), '/Organization?id=org1&tab=acervo', '6.70: análise do acervo abre o acervo');
    assert.equal(destinoDaTarefa({ organization_id: 'org1', tipo: 'assistente' }, '/Organization'), null);
    assert.deepEqual([ehAnalise({}), ehAnalise({ tipo: 'analise' }), ehAnalise({ tipo: 'apoio' })], [true, true, false]);
});
