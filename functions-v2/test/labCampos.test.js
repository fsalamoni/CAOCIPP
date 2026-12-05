const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/shared/labCampos');

const DOC = `MINISTÉRIO PÚBLICO DO ESTADO
OFÍCIO Nº 123/2024-CAO
Porto Alegre, 12 de março de 2024.

Senhor Prefeito,
Nos autos do processo 0000001-83.2024.8.21.0001 e do inválido 1234567-00.2024.8.21.0001, a empresa de CNPJ 11.222.333/0001-81
(e o CNPJ errado 11.222.333/0001-00) recebeu R$ 1.234,56 e R$ 10.000,00, conforme a Lei nº 8.666/1993, a Lei Complementar 101/2000
e a Súmula Vinculante 13. CPF 529.982.247-25 e CPF inválido 111.111.111-11. Reunião em 05/04/2024.

Documento assinado digitalmente por Fulano de Tal
Código verificador: ABC123
https://exemplo.gov.br/verifica?x=1`;

test('dígitos: CNJ, CNPJ e CPF', () => {
    assert.equal(C.cnjValido('0000001-83.2024.8.21.0001'), true);
    assert.equal(C.cnjValido('1234567-00.2024.8.21.0001'), false);
    assert.equal(C.cnpjValido('11.222.333/0001-81'), true);
    assert.equal(C.cnpjValido('11.222.333/0001-00'), false);
    assert.equal(C.cpfValido('529.982.247-25'), true);
    assert.equal(C.cpfValido('111.111.111-11'), false);
});

test('extrai tipo, número, data, processos, CNPJ, valores e normas; CPF só conta', () => {
    const c = C.extrairCampos(DOC);
    assert.equal(c.tipo_documento, 'Ofício');
    assert.equal(c.numero, '123/2024-CAO');
    assert.equal(c.data, '2024-03-12');
    assert.deepEqual(c.processos, ['0000001-83.2024.8.21.0001']);
    assert.deepEqual(c.cnpjs, ['11.222.333/0001-81']);
    assert.equal(c.cpfs, 1);
    assert.deepEqual(c.valores, ['R$ 1.234,56', 'R$ 10.000,00']);
    assert.deepEqual(c.normas, ['Lei nº 8.666/1993', 'Lei Complementar nº 101/2000', 'Súmula Vinculante nº 13']);
    assert.ok(!JSON.stringify(c).includes('529.982'));
});

test('tipo: o mais específico, pelo título, e frase comum não vira tipo', () => {
    assert.equal(C.extrairCampos('NOTA TÉCNICA nº 5/2023\nAssunto: x').tipo_documento, 'Nota Técnica');
    assert.equal(C.extrairCampos('texto sem cabeçalho', 'Parecer 12-2022 transporte').tipo_documento, 'Parecer');
    assert.equal(C.extrairCampos('Informação sobre o andamento do pedido que foi feito ao órgão no mês passado pela parte.').tipo_documento, '');
    assert.equal(C.extrairCampos('Atas e outros papéis reunidos na pasta do setor em ordem.').tipo_documento, '');
});

test('datas: inválida fora; sem fecho, vale a primeira', () => {
    assert.deepEqual(C.datasDe('31/02/2024 e 1º de maio de 2023').map((d) => d.data), ['2023-05-01']);
    assert.equal(C.extrairCampos('Reunião em 05/04/2024 na sede.').data, '2024-04-05');
});

test('taxonomia do órgão e busca', () => {
    assert.equal(C.tipoDaTaxonomia('Ofício', ['Pareceres', 'Ofícios']), 'Ofícios');
    assert.equal(C.tipoDaTaxonomia('Nota Técnica', ['Nota técnica', 'Outro']), 'Nota técnica');
    assert.equal(C.tipoDaTaxonomia('Edital', ['Parecer']), null);
    assert.match(C.textoDosCampos(C.extrairCampos(DOC)), /00000018320248210001/);
});

test('limpeza para o analista e ementa completada', () => {
    const limpo = C.limparParaAnalise(`${DOC}\nRodapé fixo do órgão\nA\nRodapé fixo do órgão\nB\nRodapé fixo do órgão`);
    assert.ok(!/assinado digitalmente|verificador|https:/.test(limpo));
    assert.equal(limpo.match(/Rodapé fixo/g).length, 1);
    assert.match(limpo, /Senhor Prefeito/);
    const c = C.extrairCampos(DOC);
    assert.deepEqual(C.completarEmenta({ tipo_documento: '', numero: '9', data: '' }, c), { tipo_documento: 'Ofício', numero: '9', data: '2024-03-12' });
});
