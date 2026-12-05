const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../lib/shared/labRegras');

const TAX = { tipos: ['Ofício', 'Parecer', 'Recomendação'], areas: ['Educação', 'Saúde'], assuntos: ['Licitação', 'Transporte escolar'], naturezas: ['Extrajudicial'] };
const regra = (x) => ({ nome: 'r', onde: 'qualquer', contem: ['transporte'], todas: false, ...x });

test('regras: valida com a taxonomia e recusa o que não serve', () => {
    const [r] = R.regrasLimpas([regra({ contem: 'Transporte Escolar; ônibus', area: 'educação', assunto: 'Transporte escolar' })], TAX);
    assert.deepEqual([r.contem, r.area, r.assunto, r.tipo, r.origem], [['Transporte Escolar', 'ônibus'], 'Educação', 'Transporte escolar', null, 'pessoa']);
    assert.throws(() => R.regrasLimpas([regra({ tipo: 'Inexistente' })], TAX), /taxonomia/);
    assert.throws(() => R.regrasLimpas([regra({ contem: ['ab'], tipo: 'Parecer' })], TAX), /3 letras/);
    assert.throws(() => R.regrasLimpas([regra({})], TAX), /ao menos um valor/);
    assert.throws(() => R.regrasLimpas(Array.from({ length: 81 }, () => regra({ tipo: 'Parecer' })), TAX), /limite/);
    assert.equal(new Set(R.regrasLimpas([regra({ id: 'a', tipo: 'Parecer' }), regra({ id: 'a', tipo: 'Ofício' })], TAX).map((x) => x.id)).size, 2);
});

test('classificar: ordem, campo vazio, todas/uma, onde, acento e tipo do cabeçalho', () => {
    const regras = R.regrasLimpas([
        regra({ nome: 'Transporte', contem: ['transporte escolar'], area: 'Educação', assunto: 'Transporte escolar' }),
        regra({ nome: 'Pregão', onde: 'texto', contem: ['pregao', 'edital'], todas: true, assunto: 'Licitação', area: 'Saúde' }),
        regra({ nome: 'Pasta de pareceres', onde: 'pasta', contem: ['pareceres'], tipo: 'Parecer' }),
    ], TAX);
    const c = R.classificarPorRegras(regras, { nome: 'doc 1.pdf', pasta: 'Antigos/Pareceres', texto: 'Sobre o TRANSPORTE ESCOLAR e o edital do pregão.' }, TAX);
    assert.deepEqual(c.classificacao, { tipo: 'Parecer', area: 'Educação', assunto: 'Transporte escolar', natureza: null });
    assert.deepEqual(c.regras, ['Transporte', 'Pasta de pareceres']);
    assert.equal(R.classificarPorRegras(regras, { nome: 'pareceres.pdf', texto: 'edital' }, TAX), null, 'pasta não é nome; todas exige as duas');
    assert.deepEqual(R.classificarPorRegras([], { nome: 'x', tipo_documento: 'Ofício' }, TAX), { classificacao: { tipo: 'Ofício', area: null, assunto: null, natureza: null }, regras: ['Tipo do cabeçalho'] });
    assert.equal(R.classificarPorRegras([], { nome: 'x', tipo_documento: 'Edital' }, TAX), null);
});

test('proposta da IA: lê tolerante, descarta inválida e repetida', () => {
    const existentes = R.regrasLimpas([regra({ contem: ['transporte'], area: 'Educação' })], TAX);
    const resposta = `Aqui: ${JSON.stringify({ regras: [
        { nome: 'Repetida', onde: 'qualquer', contem: ['Transporte'], area: 'Educação' },
        { nome: 'Boa', onde: 'nome', contem: ['parecer'], tipo: 'Parecer', area: 'Não existe' },
        { nome: 'Sem efeito', contem: ['oficio'], tipo: 'Inventado' },
        { nome: 'Sem palavra', contem: [], tipo: 'Ofício' },
    ] })} fim`;
    const lidas = R.lerRegras(resposta, TAX, existentes);
    assert.deepEqual(lidas.map((r) => [r.nome, r.tipo, r.area, r.origem]), [['Boa', 'Parecer', null, 'ia']]);
    assert.throws(() => R.lerRegras('nada', TAX), /formato/);
    const pedido = R.pedidoRegras({ taxonomia: TAX, existentes, amostra: [{ nome: 'a.pdf', pasta: 'P', inicio: 'x'.repeat(900), classificacao: { tipo: 'Parecer' } }, { nome: 'b.pdf', pasta: '', inicio: 'y' }] });
    assert.match(pedido, /REGRAS QUE JÁ EXISTEM/);
    assert.ok(pedido.length < 2500, 'só o começo de cada texto vai à IA');
});

test('só troca classificação vazia ou de regra', () => {
    assert.deepEqual([null, { por_regra: true }, { por_regra: true, revisado: {} }, { modelo: 'x' }, { tipo: 'Parecer' }].map(R.livreParaRegra), [true, true, false, false, false]);
});
