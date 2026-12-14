// Laboratório, C1: biblioteca do SIGO (agentes, skills, pipelines e perfis prontos) e instalação de kits.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/shared/labPerso');
const BS = require('../lib/shared/labBibliotecaSigo');

test('C1: a biblioteca do SIGO passa na validação e cabe nos limites do órgão', () => {
    const b = BS.BIBLIOTECA_SIGO;
    assert.deepEqual([b.agentes.length, b.skills.length, b.pipelines.length, b.perfis.length], [26, 43, 20, 7]);
    const limpa = P.persoLimpa(JSON.parse(JSON.stringify(b)), null);
    assert.deepEqual(limpa.perfis.map((f) => f.agentes.length), b.perfis.map((f) => f.agentes.length), 'perfis só citam agentes que existem');
    assert.deepEqual(limpa.agentes.map((a) => a.skills), b.agentes.map((a) => a.skills), 'agentes só citam skills que existem');
    for (const x of [...b.agentes, ...b.skills, ...b.pipelines, ...b.perfis]) assert.ok(x.id.startsWith('sigo-'), x.id);
    for (const a of b.agentes) {
        assert.ok(a.descricao.length >= 40, `"quando usar" claro: ${a.nome}`);
        assert.match(P.sistemaAgente(a, []), /ACHADOS:[\s\S]*LACUNAS:[\s\S]*CONFIANÇA:/, 'C2: devolve síntese no contrato');
        assert.match(a.instrucoes, /Nunca invente/);
        assert.deepEqual(a.modelos, [], 'sem modelo (D2)');
    }
    for (const x of b.pipelines) for (const ps of x.passos) {
        for (const m of ps.instrucao.matchAll(/\{passo:([a-z0-9_-]+)\}/g)) {
            const i = x.passos.findIndex((y) => y.id === m[1]);
            assert.ok(i >= 0 && i < x.passos.indexOf(ps), `${x.nome}/${ps.id} usa passo anterior ${m[1]}`);
            assert.ok(!(ps.paralelo && i === x.passos.indexOf(ps) - 1), `${x.nome}/${ps.id} não usa o passo com que roda junto`);
        }
    }
    assert.ok(b.skills.every((s) => s.referencias.length === 0));
    for (const x of b.pipelines) assert.equal(x.passos.at(-1).agente, 'redator', `${x.nome}: a saída é a peça do redator`);
    assert.equal(b.pipelines.find((x) => x.id === 'sigo-pip-contrato').passos.find((p) => p.id === 'complemento').se.tipo, 'confianca_baixa');
});

test('C1: escolher um perfil leva o kit inteiro; instalar respeita o que o órgão já tinha', () => {
    const bib = BS.bibliotecaCompleta(P.persoDe({ skills: [{ id: 'da-plataforma', nome: 'Da plataforma', descricao: 'x', instrucoes: 'y' }, { id: 'sigo-parecer', nome: 'Imitação', descricao: 'x', instrucoes: 'y' }] }));
    assert.equal(bib.skills.filter((s) => s.id === 'sigo-parecer').length, 1, 'o SIGO tem prioridade no mesmo id');
    assert.equal(bib.skills.find((s) => s.id === 'sigo-parecer').nome, 'Parecer');
    assert.ok(bib.skills.some((s) => s.id === 'da-plataforma'));

    const kit = BS.escolherDaBiblioteca(bib, { perfis: ['sigo-contratos'] });
    assert.deepEqual(kit.perfis.map((f) => f.id), ['sigo-contratos']);
    assert.ok(kit.agentes.some((a) => a.id === 'sigo-contratos'));
    assert.ok(kit.skills.some((s) => s.id === 'sigo-checklist-contrato'), 'skill do agente vem junto');
    assert.ok(kit.pipelines.some((x) => x.id === 'sigo-pip-contrato'));
    const doPipe = BS.escolherDaBiblioteca(bib, { pipelines: ['sigo-pip-cidadao'] });
    assert.deepEqual(doPipe.agentes.map((a) => a.id).sort(), ['sigo-lgpd'], 'agentes do pipeline (redator é padrão)');
    assert.ok(doPipe.skills.some((s) => s.id === 'sigo-anonimizar'));

    // Órgão com item próprio e sem perfis: o perfil "Tudo do órgão" entra como padrão e mantém o que já valia.
    const atual = P.persoDe({ agentes: [{ id: 'meu', nome: 'Meu agente', descricao: 'quando usar', instrucoes: 'faça' }] });
    const { perso, relatorio } = P.juntarPacote(atual, P.pacoteDe(kit, 'Biblioteca'), { ligar: true });
    assert.equal(relatorio.perfis, 1);
    const tudo = perso.perfis.find((f) => f.id === P.PERFIL_TUDO);
    assert.ok(tudo.padrao && tudo.agentes.includes('meu') && tudo.agentes.includes('sigo-contratos'));
    assert.ok(perso.agentes.find((a) => a.id === 'sigo-contratos').ativo, 'instalado já ligado');
    assert.equal(P.resolverPerfil(perso).perfil.id, P.PERFIL_TUDO);
    assert.equal(P.resolverPerfil(perso, 'sigo-contratos').agentes.length, kit.agentes.length);
    P.persoLimpa(JSON.parse(JSON.stringify(perso)), null);

    const { perso: desl } = P.juntarPacote(P.persoDe({}), P.pacoteDe(kit, 'Biblioteca'));
    assert.ok(desl.agentes.every((a) => !a.ativo), 'sem ligar, entra desligado');
    // O kit inteiro cabe num órgão vazio.
    const todo = BS.escolherDaBiblioteca(bib, { perfis: BS.BIBLIOTECA_SIGO.perfis.map((f) => f.id) });
    const { perso: cheio } = P.juntarPacote(P.persoDe({}), P.pacoteDe(todo, 'Biblioteca'), { ligar: true });
    assert.deepEqual([cheio.agentes.length, cheio.skills.length, cheio.pipelines.length, cheio.perfis.length], [26, 43, 20, 8]);
});

test('D2: biblioteca v2 — skill da peça final, checagem sem IA e o pipeline leva a skill', () => {
    const CK = require('../lib/shared/labChecagem');
    const b = BS.BIBLIOTECA_SIGO;
    assert.equal(BS.VERSAO_BIBLIOTECA_SIGO, 8);
    const limpa = P.persoLimpa(JSON.parse(JSON.stringify(b)), null);
    for (const x of b.pipelines) if (x.skill) {
        assert.ok(b.skills.some((k) => k.id === x.skill), `${x.nome}: skill existe`);
        assert.equal(limpa.pipelines.find((y) => y.id === x.id).skill, x.skill, 'a validação mantém a skill');
    }
    assert.deepEqual(limpa.skills.map((k) => k.checagem.length), b.skills.map((k) => k.checagem.length), 'regras válidas');
    const acp = b.skills.find((k) => k.id === 'sigo-acp');
    const boa = 'Lei 7.347/1985; CF, art. 129, III.\nDOS FATOS\n…\nDO DIREITO\n…\nDOS PEDIDOS\n…\nDO VALOR DA CAUSA: R$ 1.000,00';
    assert.deepEqual(CK.checar(boa, [acp]), { falhas: [], avisos: [] });
    const ruim = CK.checar('DOS FATOS\nContrato pela Lei 8.666/93.', [acp]);
    assert.ok(ruim.falhas.some((f) => /falta 7\.347/.test(f)) && ruim.avisos.length === 1, 'falta a lei e avisa a revogada');
    const kit = BS.escolherDaBiblioteca(b, { pipelines: ['sigo-pip-acp'] });
    assert.ok(kit.skills.some((k) => k.id === 'sigo-acp'), 'o pipeline traz a skill da peça');
    assert.deepEqual(kit.agentes.map((a) => a.id).sort(), ['sigo-citacoes', 'sigo-contraditorio', 'sigo-estrutura', 'sigo-fatos', 'sigo-juridico', 'sigo-questoes']);
    for (const k of b.skills.filter((x) => ['sigo-acp', 'sigo-tac', 'sigo-arquivamento-ic', 'sigo-recurso', 'sigo-embargos-declaracao', 'sigo-linha-tempo'].includes(x.id))) {
        assert.match(k.instrucoes, /Próximos passos/); assert.match(k.instrucoes, /Esta skill não faz/);
    }
});

test('C2: nota no contrato, resumo para o orquestrador e passos sem repetição', () => {
    const A = require('../lib/shared/labAssistente');
    const n = A.lerNotaAgente('ACHADOS:\n- O contrato venceu em 2025 [2].\n- Houve 3 aditivos [3].\nLACUNAS:\n- data da publicação\n- parecer jurídico\nCONFIANÇA: **Média**, faltam documentos.');
    assert.equal(n.confianca, 'media');
    assert.deepEqual(n.lacunas, ['data da publicação', 'parecer jurídico']);
    assert.match(n.achados, /^- O contrato venceu em 2025 \[2\]\.\n- Houve 3 aditivos \[3\]\.$/);
    assert.deepEqual(A.lerNotaAgente('LACUNAS:\n- nenhuma\nCONFIANÇA: alta').lacunas, []);
    const solto = A.lerNotaAgente('Texto livre sem formato.');
    assert.deepEqual([solto.confianca, solto.lacunas, solto.achados], [null, [], 'Texto livre sem formato.']);
    const r = A.resumoNota('ACHADOS:\n- x [1]\nLACUNAS:\n- y\nCONFIANÇA: baixa');
    assert.match(r, /^\[confiança baixa\] - x \[1\] lacunas: y$/);
    assert.equal(A.resumoNota('a'.repeat(500)).length, 300, 'fora do formato, como antes');
    const saidas = { pesquisa: 'P', fatos: 'F', direito: 'D' };
    assert.equal(P.anterioresNaoUsados('Use {passo:fatos} e {passo:direito}', saidas), 'SAÍDA DO PASSO pesquisa:\nP');
    assert.equal(P.anterioresNaoUsados('Revise', { a: '1' }), 'SAÍDA DO PASSO a:\n1', 'sem {passo:} anexa tudo, como antes');
});

test('C3: condição do passo e revisão final na validação', () => {
    const passo = (id, extra = {}) => ({ id, titulo: id, agente: 'redator', instrucao: 'faça', ...extra });
    const pl = (passos, revisar) => ({ pipelines: [{ nome: 'P', descricao: 'd', revisar, passos }] });
    const ok = P.persoLimpa(pl([passo('a'), passo('b', { se: { tipo: 'contem', passo: 'a', texto: 'Contrato' } })], true), null);
    assert.equal(ok.pipelines[0].revisar, true);
    assert.deepEqual(ok.pipelines[0].passos[1].se, { tipo: 'contem', passo: 'a', texto: 'Contrato' });
    assert.deepEqual(ok.pipelines[0].passos[0].se, { tipo: 'sempre', passo: '', texto: '' });
    assert.equal(P.persoDe(pl([passo('a', { se: { tipo: 'contem', passo: 'x', texto: 'y' } })])).pipelines[0].passos[0].se.tipo, 'sempre', 'o 1º passo sempre roda');
    assert.throws(() => P.persoLimpa(pl([passo('a'), passo('b', { paralelo: true, se: { tipo: 'contem', passo: 'a', texto: 'x' } })]), null), /passo anterior/);
    assert.throws(() => P.persoLimpa(pl([passo('a'), passo('b', { se: { tipo: 'contem', passo: 'a' } })]), null), /texto da condição/);
    assert.throws(() => P.persoLimpa(pl([passo('a'), passo('b', { se: { tipo: 'confianca_baixa', passo: 'c' } })]), null), /passo anterior/);
    const b = ok.pipelines[0].passos[1];
    assert.equal(P.passoRoda(b, { a: 'O CONTRATO nº 5' }).roda, true, 'sem diferença de maiúsculas');
    assert.equal(P.passoRoda(b, { a: 'nada' }).roda, false);
    assert.equal(P.passoRoda({ ...b, se: { tipo: 'nao_contem', passo: 'a', texto: 'contrato' } }, { a: '' }).roda, true, 'passo pulado conta como vazio');
    const cb = { ...b, se: { tipo: 'confianca_baixa', passo: 'a', texto: '' } };
    assert.equal(P.passoRoda(cb, { a: 'ACHADOS:\n- x\nCONFIANÇA: baixa' }).roda, true);
    assert.equal(P.passoRoda(cb, { a: 'CONFIANÇA: alta' }).roda, false);
    assert.match(P.passoRoda(cb, { a: 'CONFIANÇA: média' }).motivo, /confiança média/);
});

test('G4: biblioteca v4 — agentes e skills novos, kits nos limites e notícia de fato com complemento', () => {
    const b = BS.BIBLIOTECA_SIGO;
    for (const id of ['verificador', 'consistencia', 'riscos', 'admissibilidade']) assert.ok(b.agentes.some((a) => a.id === `sigo-${id}`), id);
    for (const id of ['noticia-fato', 'procedimento-administrativo', 'matriz-riscos', 'mapa-prescricao', 'relatorio-inspecao', 'termo-declaracao', 'despacho-encaminhamento', 'prompt']) {
        assert.ok(b.skills.some((k) => k.id === `sigo-${id}`), id);
    }
    for (const f of b.perfis) {
        const kit = BS.escolherDaBiblioteca(b, { perfis: [f.id] });
        assert.ok(kit.agentes.length <= P.LIMITES.agentes && kit.skills.length <= P.LIMITES.skills && kit.pipelines.length <= P.LIMITES.pipelines, f.id);
    }
    const nf = b.pipelines.find((x) => x.id === 'sigo-pip-noticia-fato');
    assert.equal(nf.skill, 'sigo-noticia-fato');
    assert.equal(nf.passos.find((x) => x.id === 'complemento').se.tipo, 'confianca_baixa');
});

test('v7: triagem e devolução de consulta, kit do Centro de Apoio, nada cortado pelos limites', () => {
    const b = BS.BIBLIOTECA_SIGO;
    const tri = b.skills.find((k) => k.id === 'sigo-triagem-consulta');
    const dev = b.skills.find((k) => k.id === 'sigo-devolucao-consulta');
    assert.match(tri.modelo_saida, /## 1\. Identificação[\s\S]*## 2\. Admissibilidade[\s\S]*## 6\. Enquadramento/);
    assert.match(tri.instrucoes, /Provimento PGJ nº 33\/2017/);
    // A devolução traz o modelo inteiro, sem campo {{ }} e sem nome de quem assina.
    assert.match(dev.instrucoes, /INFORMAÇÃO TÉCNICO-JURÍDICA[\s\S]*\[assinatura\]$/);
    assert.doesNotMatch(dev.instrucoes, /\{\{/);
    // O que a validação do órgão guardaria é igual ao que está no código (nada passa do limite).
    const limpa = P.persoLimpa(JSON.parse(JSON.stringify(b)), null);
    for (const k of [tri, dev]) {
        const l = limpa.skills.find((x) => x.id === k.id);
        assert.equal(l.instrucoes, k.instrucoes, k.id);
        assert.equal(l.modelo_saida, k.modelo_saida, k.id);
    }
    assert.equal(b.pipelines.find((x) => x.id === 'sigo-pip-triagem-consulta').skill, tri.id);
    assert.equal(b.pipelines.find((x) => x.id === 'sigo-pip-devolucao-consulta').skill, dev.id);
    const kit = BS.escolherDaBiblioteca(b, { perfis: ['sigo-consultas-cao'] });
    assert.ok(kit.skills.length <= 15 && kit.agentes.length <= 15, 'kit enxuto');
    assert.ok(kit.skills.some((k) => k.id === tri.id) && kit.pipelines.some((x) => x.id === 'sigo-pip-devolucao-consulta'));
});
