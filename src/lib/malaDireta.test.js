import test from 'node:test';
import assert from 'node:assert/strict';
import { linhasDaPlanilha, numeroDaLinha, resumo, valoresDaLinha } from './malaDireta.js';
import { valoresDoProcesso } from './camposProcesso.js';

test('planilha vira linhas com as chaves dos campos', () => {
    const columns = ['Nome do Servidor', 'Matrícula', 'Admissão', 'Valor', 'Coluna D', 'nome do servidor'].map((name, index) => ({ index, name }));
    const linhas = linhasDaPlanilha({ columns, rows: [
        [' Ana ', 123, new Date(Date.UTC(2024, 2, 5)), 1500.5, null, 'repetida'],
        [null, '', null, null, null, null],
        ['Bia', null, null, null, null, null],
    ] });
    assert.deepEqual(linhas, [{ nome_do_servidor: 'Ana', matricula: '123', admissao: '05/03/2024', valor: '1500,5' }, { nome_do_servidor: 'Bia' }]);
});

test('número do processo da linha e valores finais', () => {
    assert.equal(numeroDaLinha({ processo: ' 12/2026 ' }), '12/2026');
    assert.equal(numeroDaLinha({ nome: 'Ana' }), '');
    assert.deepEqual(valoresDaLinha({ numero: '12/2026', assunto: 'Do processo' }, { assunto: 'Da planilha', nome: 'Ana' }), { numero: '12/2026', assunto: 'Da planilha', nome: 'Ana' });
    assert.deepEqual(resumo([{ processo: { id: 'a', posse: true }, faltam: [] }, { processo: { id: 'b', posse: false }, faltam: ['x'] }, { faltam: [] }]),
        { total: 3, com_processo: 2, com_posse: 1, completas: 2 });
});

test('valoresDoProcesso: fixos ganham dos campos de mesmo nome', () => {
    const p = {
        numero: '1/2026', assunto: 'Diárias', tipo_nome: 'Administrativo', unidade_atual: 'u1', fase_nome: 'Instrução', nomes_polos: {},
        partes: [{ nome: 'Ana', polo: 'requerente' }, { nome: 'Saiu', polo: 'requerido', retirada: true }],
        campos: [{ rotulo: 'Assunto', valor: 'outro', visivel_partes: true, tipo: 'texto' }, { rotulo: 'Nº do contrato', valor: '7', visivel_partes: true, tipo: 'texto' }],
    };
    const v = valoresDoProcesso(p, [], { orgao: 'MP', uid: 'x', membros: [{ uid: 'x', nome: 'Flávia' }] }, () => 'Secretaria', new Date(2026, 11, 5));
    assert.equal(v.assunto, 'Diárias');
    assert.equal(v.n_do_contrato, '7');
    assert.equal(v.partes, 'Ana (requerente)');
    assert.deepEqual([v.unidade, v.orgao, v.usuario, v.data, v.partes_requerente], ['Secretaria', 'MP', 'Flávia', '05/12/2026', 'Ana']);
});
