// Júri com mais de um réu nas métricas (18/12/2026): um resultado por réu.
// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveJurimetriaSettings } from '../constants/jurimetria.js';
import {
    quantidadeDeReus, resultadosDoJuri, resultadoGeral, porResultado, computeTotais,
    computeEspecies, computeRanking, computeSerieMensal, filtrarJuris, buildPivot,
    resumoDosReus, avisoVariosReus, dimensionValue, buildDescritivo, nomesDosReus, rotuloDoReu,
} from './jurimetriaEngine.js';

const settings = resolveJurimetriaSettings({});
const base = { realizacao: 'realizado', data_juri: '2026-09-05', comarca: 'X', horario_inicio: '09h00', horario: '11h00' };
const um = { ...base, id: 'a', resultado: 'PROCEDÊNCIA' };
const dois = { ...base, id: 'b', reus: 2, resultado: '', resultados_reus: ['PROCEDÊNCIA', 'IMPROCEDÊNCIA'] };
const doisIguais = { ...base, id: 'c', reus: 2, resultado: 'PROCEDÊNCIA' };
const juris = [um, dois, doisIguais];

test('réus: ausente = 1; sem lista, o resultado do júri vale para todos', () => {
    assert.equal(quantidadeDeReus({}), 1);
    assert.equal(quantidadeDeReus({ reus: '3' }), 3);
    assert.deepEqual(resultadosDoJuri(doisIguais), ['PROCEDÊNCIA', 'PROCEDÊNCIA']);
    assert.deepEqual(resultadosDoJuri(dois), ['PROCEDÊNCIA', 'IMPROCEDÊNCIA']);
    assert.equal(resultadoGeral(dois), '');
    assert.equal(resultadoGeral({ reus: 2, resultados_reus: ['A', 'A'] }), 'A');
});

test('por réu (padrão): 3 júris, 5 resultados; duração não conta duas vezes', () => {
    const unidades = porResultado(juris, {});
    assert.equal(unidades.length, 5);
    assert.equal(unidades.filter((u) => !u._reuExtra).length, 3);
    const t = computeTotais(juris, settings, {});
    assert.equal(t.total, 5);
    assert.equal(t.totalJuris, 3);
    assert.equal(t.jurisComVariosReus, 2);
    assert.equal(t.jurisComResultadosDiferentes, 1);
    const esp = computeEspecies(juris, settings, {});
    const qtd = Object.fromEntries(esp.linhas.map((l) => [l.especie, l.quantidade]));
    assert.equal(qtd['PROCEDÊNCIA'], 4);
    assert.equal(qtd['IMPROCEDÊNCIA'], 1);
    const pivot = buildPivot(juris, { rowDims: [], colDims: [], values: ['quantidade', 'juris', 'duracao_total'] }, settings, {});
    assert.equal(pivot.grandTotal.quantidade, 5);
    assert.equal(pivot.grandTotal.juris, 3);
    assert.equal(pivot.grandTotal.minutos, 3 * 120, 'duas horas por sessão, sem repetir por réu');
});

test('por júri: um resultado por processo, com o geral', () => {
    const t = computeTotais(juris, settings, { contarPorReu: false });
    assert.equal(t.total, 3);
    const esp = computeEspecies(juris, settings, { contarPorReu: false });
    const qtd = Object.fromEntries(esp.linhas.map((l) => [l.especie, l.quantidade]));
    assert.equal(qtd['PROCEDÊNCIA'], 2);
    assert.equal(qtd['(não informado)'], 1, 'resultados diferentes entre os réus');
});

test('ranking e série: resultados e júris lado a lado', () => {
    const r = computeRanking(juris, 'comarca', settings, {});
    assert.equal(r.linhas[0].total, 5);
    assert.equal(r.linhas[0].juris, 3);
    const s = computeSerieMensal(juris, settings, {});
    assert.equal(s[0].total, 3, 'júris por mês são sessões');
    assert.equal(s[0].resultados, 5);
});

test('filtro de espécie: o júri entra se algum réu tiver; conta só esses réus', () => {
    const f = filtrarJuris(juris, { resultados: ['IMPROCEDÊNCIA'] }, settings);
    assert.equal(f.length, 1);
    const esp = computeEspecies(f, settings, {});
    assert.deepEqual(esp.linhas.filter((l) => l.quantidade > 0).map((l) => [l.especie, l.quantidade]), [['IMPROCEDÊNCIA', 1]]);
});

test('aviso e dimensão de réus', () => {
    const resumo = resumoDosReus(juris, {});
    assert.match(avisoVariosReus(resumo), /5 resultados de 3 júris/);
    assert.equal(avisoVariosReus(resumoDosReus([um], {})), '');
    assert.equal(dimensionValue(dois, 'reus', settings), '2 réus');
    assert.equal(dimensionValue(um, 'reus', settings), '1 réu');
    const md = buildDescritivo(juris, { estilo: 'executivo' }, settings, {});
    assert.match(md, /cada réu conta um resultado/);
    assert.match(md, /Resultados \(um por réu\)/);
});

test('identificação dos réus: nome na ordem dos resultados; sem nome, "réu N"', () => {
    const juri = { reus: 3, resultados_reus: ['A', 'B', 'A'], reus_nomes: ['João', '', 'Maria'] };
    assert.deepEqual(nomesDosReus(juri), ['João', '', 'Maria']);
    assert.equal(rotuloDoReu(juri, 0), 'João');
    assert.equal(rotuloDoReu(juri, 1), 'réu 2');
    assert.deepEqual(nomesDosReus({ reus: 1, reus_nomes: ['X'] }), ['']);
});
