// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAREFAS, TIPOS_MODELO, combinaComTarefa, linhasDeModelos, nomeDaTarefa, notaDoModelo, tarefaDoAgente, usoDaTarefa } from './labModelos.js';

const premium = { id: 'opus', nome: 'Opus', capacidades: ['texto', 'imagem'], contexto: 200_000, entrada: 15, saida: 75, nivel_estimado: 'premium', notas_estimadas: { extracao: 7, sintese: 10, raciocinio: 9, redacao: 9 } };
const leve = { id: 'mini', nome: 'Mini', capacidades: ['texto'], contexto: 128_000, entrada: 0.15, saida: 0.6, nivel_estimado: 'rapido', notas_estimadas: { extracao: 8, sintese: 5, raciocinio: 4, redacao: 5 } };
const medio = { id: 'medio', nome: 'Médio', capacidades: ['texto'], contexto: 32_000, entrada: 3, saida: 15, nivel_estimado: 'equilibrado', notas_estimadas: { extracao: 7, sintese: 7, raciocinio: 7, redacao: 7 } };
const vetor = { id: 'text-embedding-3-small', nome: 'Embedding', capacidades: ['embedding'], entrada: 0.02 };

test('tipos: cada modelo combina pelos dados do catálogo', () => {
    assert.equal(TIPOS_MODELO.raciocinio.combina(premium), true);
    assert.equal(TIPOS_MODELO.raciocinio.combina(medio), false);
    assert.equal(TIPOS_MODELO.redacao.combina(medio), true);
    assert.equal(TIPOS_MODELO.equilibrado.combina(medio), true);
    assert.equal(TIPOS_MODELO.equilibrado.combina(premium), false);
    assert.equal(TIPOS_MODELO.rapido.combina(leve), true);
    assert.equal(TIPOS_MODELO.rapido.combina(medio), false);
    assert.equal(TIPOS_MODELO.contexto.combina(leve), true);
    assert.equal(TIPOS_MODELO.contexto.combina(medio), false);
    assert.equal(TIPOS_MODELO.visao.combina(premium), true);
    assert.equal(TIPOS_MODELO.embedding.combina(vetor), true);
    assert.equal(TIPOS_MODELO.embedding.combina(leve), false);
});

test('tipos: nota ajustada pelo órgão vale no lugar da estimada', () => {
    assert.equal(TIPOS_MODELO.raciocinio.combina({ ...medio, notas: { extracao: 7, sintese: 7, raciocinio: 9, redacao: 7 } }), true);
});

test('tarefa com dois tipos exige os dois', () => {
    assert.equal(nomeDaTarefa(TAREFAS.pesquisador), 'Rápido e barato + Contexto longo');
    assert.equal(combinaComTarefa(leve, TAREFAS.pesquisador), true);
    assert.equal(combinaComTarefa({ ...leve, contexto: 16_000 }, TAREFAS.pesquisador), false);
    assert.equal(usoDaTarefa(TAREFAS.critico), 'raciocinio');
    assert.equal(combinaComTarefa(leve, null), false);
});

test('agente: tipo deduzido do texto, equilibrado sem pista', () => {
    assert.deepEqual(tarefaDoAgente({ nome: 'Extrator', descricao: 'extrai e classifica os campos da planilha' }).tipos, ['rapido']);
    assert.deepEqual(tarefaDoAgente({ nome: 'Pesquisa de jurisprudência', descricao: 'analisa teses e precedentes' }).tipos, ['raciocinio']);
    assert.deepEqual(tarefaDoAgente({ nome: 'Redator de ofício', descricao: 'redige a minuta do ofício' }).tipos, ['redacao']);
    assert.deepEqual(tarefaDoAgente({ nome: 'Leitor', descricao: 'lê a imagem digitalizada' }).tipos, ['visao']);
    assert.deepEqual(tarefaDoAgente({ nome: 'Ajudante', descricao: '' }).tipos, ['equilibrado']);
});

test('linhas: nota, custo-benefício e ordem com vazio no fim', () => {
    const ls = linhasDeModelos([medio, premium, leve, vetor], { uso: 'raciocinio', ordem: { id: 'nota', asc: false } });
    assert.deepEqual(ls.map((l) => l.m.id), ['opus', 'medio', 'mini', 'text-embedding-3-small']);
    assert.equal(ls[3].nota, null);
    const cb = Object.fromEntries(ls.map((l) => [l.m.id, l.cb]));
    assert.equal(cb.mini, 10);
    assert.equal(cb['text-embedding-3-small'], null);
});

test('nota medida vale para uso geral e redação, a ajustada passa à frente', () => {
    assert.deepEqual(notaDoModelo(medio, 'geral', { nota: 8.2, rodadas: 3 }), { valor: 8.2, origem: 'medida', rodadas: 3 });
    assert.equal(notaDoModelo(medio, 'raciocinio', { nota: 8.2, rodadas: 3 }).origem, 'estimada');
    assert.equal(notaDoModelo({ ...medio, notas: medio.notas_estimadas }, 'geral', { nota: 8.2, rodadas: 3 }).origem, 'ajustada');
});
