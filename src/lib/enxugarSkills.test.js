import test from 'node:test';
import assert from 'node:assert/strict';
import { semelhanca, skillsParecidas, revisao, alternar, juntarSkills, referenciasDe, MAX_INSTRUCOES_SKILL } from './enxugarSkills.js';

const sk = (id, nome, descricao, extra = {}) => ({ id, nome, descricao, instrucoes: `Instruções de ${nome}.`, modelo_saida: '', referencias: [], ativo: true, checagem: [], ...extra });
const perso = () => ({
    skills: [
        sk('parecer-licitacao', 'Parecer sobre licitação', 'Quando pedirem parecer sobre licitação e contratos', { referencias: ['d1', 'd2'], checagem: [{ tipo: 'contem', texto: 'Lei 14.133' }] }),
        sk('parecer-contratos', 'Parecer sobre contratos', 'Quando pedirem parecer sobre contratos e licitação', { referencias: ['d2', 'd3', 'd4'], checagem: [{ tipo: 'contem', texto: 'Lei 14.133' }, { tipo: 'contem', texto: 'TCE' }] }),
        sk('ementa', 'Ementa de jurisprudência', 'Resumir julgados em ementa'),
    ],
    agentes: [{ id: 'pesquisador', nome: 'Pesquisador', ativo: true, skills: ['parecer-licitacao', 'ementa'] }],
    pipelines: [{ id: 'pl', nome: 'Parecer completo', ativo: true, skill: 'parecer-contratos', passos: [{ agente: 'pesquisador' }] }],
    perfis: [{ id: 'f1', nome: 'Contratos', skills: ['parecer-licitacao', 'parecer-contratos'], agentes: [], pipelines: ['pl'] }],
});

test('semelhança e skills parecidas', () => {
    const p = perso();
    assert.ok(semelhanca(p.skills[0], p.skills[1]) > 0.5);
    assert.equal(semelhanca(p.skills[0], p.skills[2]), 0);
    const pares = skillsParecidas(p.skills);
    assert.deepEqual(pares.map((x) => [x.a, x.b]), [['parecer-licitacao', 'parecer-contratos']]);
    // Skill desligada não entra.
    assert.equal(skillsParecidas(alternar(p, 'skill', 'parecer-contratos', false).skills).length, 0);
});

test('revisão: uso, nota e sugestão', () => {
    const p = perso();
    const uso = { 'parecer-licitacao': { usos: 4, criticas: 2, nota_soma: 10 }, ementa: { usos: 3, criticas: 1, nota_soma: 9 } };
    const l = Object.fromEntries(revisao(p, uso).map((x) => [x.id, x]));
    assert.equal(l['parecer-licitacao'].nota, 5);
    assert.equal(l['parecer-licitacao'].sugestao, 'nota_baixa');
    assert.equal(l['parecer-contratos'].sugestao, 'sem_uso');
    assert.equal(l.ementa.sugestao, null);
    assert.deepEqual(l['parecer-contratos'].usado_por, ['pipeline Parecer completo', 'perfil Contratos']);
    assert.deepEqual(referenciasDe(p).pesquisador, ['pipeline Parecer completo']);
});

test('juntar skills: seções, soma, remapeia e desliga as originais', () => {
    const { perso: n, skill, excede } = juntarSkills(perso(), ['parecer-licitacao', 'parecer-contratos'], { nome: 'Parecer de contratações' });
    assert.equal(skill.nome, 'Parecer de contratações');
    assert.match(skill.instrucoes, /## Parecer sobre licitação[\s\S]*## Parecer sobre contratos/);
    assert.deepEqual(skill.referencias, ['d1', 'd2', 'd3']);
    assert.equal(skill.checagem.length, 2);
    assert.equal(excede, false);
    assert.deepEqual(n.skills.filter((s) => s.ativo).map((s) => s.id), ['ementa', skill.id]);
    assert.deepEqual(n.agentes[0].skills, [skill.id, 'ementa']);
    assert.equal(n.pipelines[0].skill, skill.id);
    assert.deepEqual(n.perfis[0].skills, [skill.id]);
    assert.equal(n.skills.length, 4);
    assert.throws(() => juntarSkills(perso(), ['ementa']), /duas skills/);
    const longa = perso();
    longa.skills[0].instrucoes = 'x'.repeat(MAX_INSTRUCOES_SKILL);
    const j = juntarSkills(longa, ['parecer-licitacao', 'ementa']);
    assert.equal(j.excede, true);
    assert.equal(revisao(j.perso).find((l) => l.id === j.skill.id).sugestao, 'longa');
});
