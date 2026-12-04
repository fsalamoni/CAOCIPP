// B1: conferência frase a frase (regras sem IA e leitura do verificador).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/shared/labConferencia');

test('frases: só as que citam [N], sem marcadores de lista e sem blocos de código', () => {
    const a = C.afirmacoes('# Resposta\n\nO prazo é de 30 dias [1]. Isso vale para todos.\n- O art. 37 trata da moralidade [2][1].\n```grafico\n{"x":[1]}\n```\nTexto (sem fonte).');
    assert.deepEqual(a.map((x) => [x.frase, x.fontes]), [['O prazo é de 30 dias [1].', [1]], ['O art. 37 trata da moralidade [2][1].', [2, 1]]]);
});

test('frases: trecho entre aspas com dois-pontos ou ponto não se divide (a citação fica na frase)', () => {
    const a = C.afirmacoes('Como já assentado, "Número PGEA: 00010/2025 Situação: Pendentes Objeto: Pro" [1]. Diz o parecer: “Art. 75. Vedada a prorrogação. Fica mantido” [2].');
    assert.deepEqual(a.map((x) => [x.frase, x.fontes]), [
        ['Como já assentado, "Número PGEA: 00010/2025 Situação: Pendentes Objeto: Pro" [1].', [1]],
        ['“Art. 75. Vedada a prorrogação. Fica mantido” [2].', [2]],
    ]);
});

test('extenso de 0 a 999', () => {
    assert.deepEqual([0, 1, 15, 20, 30, 45, 100, 101, 120, 365, 999].map(C.extenso),
        ['zero', 'um', 'quinze', 'vinte', 'trinta', 'quarenta e cinco', 'cem', 'cento e um', 'cento e vinte', 'trezentos e sessenta e cinco', 'novecentos e noventa e nove']);
});

test('entidades: CNJ, datas (nos dois formatos), normas, artigos e números', () => {
    const e = C.entidades('Processo 5001234-56.2024.8.21.0001, de 12/03/2024 e 1º de abril de 2025, Lei nº 8.429/1992, art. 37, § 4º, multa de R$ 1.500,00 em 30 dias [3].');
    assert.deepEqual(e.cnj, ['50012345620248210001']);
    assert.deepEqual(e.datas, ['2024-03-12', '2025-04-01']);
    assert.deepEqual(e.normas, ['8429']);
    assert.deepEqual(e.artigos, ['37']);
    assert.deepEqual(e.numeros, ['4', '1500', '30']);
});

test('regras: o que está na fonte passa, inclusive por extenso e em outro formato; o que falta vira problema', () => {
    const fontes = {
        1: 'O prazo para resposta é de trinta dias, contados de 1º de março de 2024, nos termos do artigo 37 da Lei n. 8.429, de 1992.',
        2: 'A multa foi fixada em R$ 1.500,00.',
    };
    const afs = C.afirmacoes([
        'O prazo é de 30 dias, desde 01/03/2024 [1].',
        'Isso decorre do art. 37 da Lei 8.429/1992 [1].',
        'A multa é de R$ 2.000,00 [2].',
        'O prazo é de 45 dias segundo o art. 9 [1].',
        'Ver também [7].',
        'Frase sem números nem datas, só conceito [2].',
    ].join(' '));
    const r = C.conferirRegras(afs, fontes, 2);
    assert.equal(r.conferidas, 4);
    assert.deepEqual(r.problemas.map((p) => p.motivo), [
        'não localizei na fonte [2]: 2000',
        'não localizei na fonte [1]: art. 9, 45',
        'cita [7], que não existe entre as fontes',
    ]);
});

test('verificador: lê JSON, "parcial" e "nao" viram problema; juntar não repete a frase', () => {
    const afs = C.afirmacoes('A lei exige licitação [1]. O prefeito foi condenado [2]. Há multa [1].');
    assert.match(C.pedidoVerificador(afs, 'FONTES: x'), /1\. \(cita \[1\]\) A lei exige licitação\./);
    const ia = C.lerVerificador('ok {"frases":[{"i":1,"apoio":"sim"},{"i":2,"apoio":"não","motivo":"a fonte fala em denúncia, não condenação"},{"i":3,"apoio":"parcial"},{"i":9,"apoio":"nao"}]}', afs);
    assert.equal(ia.conferidas, 3);
    assert.deepEqual(ia.problemas.map((p) => p.motivo), ['a fonte não sustenta: a fonte fala em denúncia, não condenação', 'a fonte sustenta só em parte']);
    assert.equal(C.lerVerificador('nada', afs), null);
    const regras = { conferidas: 1, problemas: [{ frase: afs[2].frase, fontes: [1], motivo: 'x', tipo: 'regra' }] };
    const c = C.juntar('ia', 3, regras, ia);
    assert.deepEqual(c.problemas.map((p) => p.tipo), ['regra', 'ia']);
    assert.match(C.resumoConferencia(c), /2 de 3 frase\(s\) com fonte a conferir/);
    assert.match(C.resumoConferencia(C.juntar('regras', 2, { conferidas: 2, problemas: [] }, null)), /nenhuma divergência em números/);
    assert.equal(C.modoConferencia('x'), 'regras');
});
