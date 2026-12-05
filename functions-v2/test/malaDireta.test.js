const test = require('node:test');
const assert = require('node:assert/strict');
const { chaveColuna, linhasDaMala, camposDoDoc, preencherDoc, camposEmFalta, nomesDosArquivos, MAX_LINHAS_MALA } = require('../lib/shared/malaDireta');

const p = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const DOC = {
    type: 'doc',
    attrs: { layout: { cabecalho: { conteudo: [p('{{orgao}} · pág. {{pagina}} de {{paginas}}')] } } },
    content: [p('Ofício a {{ nome_do_servidor }}, matrícula {{matricula}}.'), p('Processo {{numero}}, em {{data}}. Atenciosamente, {{nome_do_servidor}}.')],
};

test('colunas viram chaves e linhas são conferidas', () => {
    assert.equal(chaveColuna(' Nome do Servidor '), 'nome_do_servidor');
    assert.equal(chaveColuna('Matrícula (nº)'), 'matricula_n');
    assert.deepEqual(linhasDaMala([{ 'Nome do Servidor': ' Ana ', Matrícula: 123, Vazio: '', obj: {}, '': 'x', 'nome do servidor': 'repetida' }]),
        [{ nome_do_servidor: 'Ana', matricula: '123' }]);
    assert.throws(() => linhasDaMala([]), /ao menos uma linha/);
    assert.throws(() => linhasDaMala(Array(MAX_LINHAS_MALA + 1).fill({ a: '1' })), /Até 100/);
    assert.throws(() => linhasDaMala(['x']), /Linha 1 inválida/);
});

test('campos do modelo, preenchimento e o que falta', () => {
    const campos = camposDoDoc(DOC);
    assert.deepEqual(campos, ['nome_do_servidor', 'matricula', 'numero', 'data', 'orgao'], 'página e total de páginas ficam para o Word');
    const feito = preencherDoc(DOC, { nome_do_servidor: 'Ana', numero: '1/2026', orgao: 'MP' });
    assert.equal(feito.content[0].content[0].text, 'Ofício a Ana, matrícula {{matricula}}.');
    assert.equal(feito.content[1].content[0].text, 'Processo 1/2026, em {{data}}. Atenciosamente, Ana.');
    assert.equal(feito.attrs.layout.cabecalho.conteudo[0].content[0].text, 'MP · pág. {{pagina}} de {{paginas}}');
    assert.equal(DOC.content[0].content[0].text.includes('{{ nome_do_servidor }}'), true, 'o modelo não muda');
    assert.deepEqual(camposEmFalta(campos, { nome_do_servidor: 'Ana', numero: '1' }), ['matricula', 'data', 'orgao']);
});

test('nomes de arquivo sem repetir e sem caractere proibido', () => {
    assert.deepEqual(nomesDosArquivos('Ofício: férias', [{ numero: '1/2026' }, { nome: 'Ana' }, {}, { nome: 'Ana' }, { arquivo: 'meu nome.' }]),
        ['Ofício- férias - 1-2026.docx', 'Ofício- férias - Ana.docx', 'Ofício- férias - 003.docx', 'Ofício- férias - Ana (4).docx', 'meu nome.docx']);
});
