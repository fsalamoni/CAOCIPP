// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { textoDoConteudo, compararTextos, soAsMudancas } from './diffMinuta.js';

const doc = (...pars) => ({ type: 'doc', content: pars.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });

test('texto do editor: parágrafos, listas e tabela', () => {
    const d = {
        type: 'doc', content: [
            { type: 'heading', content: [{ type: 'text', text: 'DOS FATOS' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Primeira ' }, { type: 'text', text: 'linha', marks: [{ type: 'bold' }] }, { type: 'hardBreak' }, { type: 'text', text: 'segunda' }] },
            { type: 'paragraph' },
            { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item 1' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'item 2' }] }] }] },
            { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }, { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] }] }] },
        ],
    };
    assert.equal(textoDoConteudo(d), 'DOS FATOS\n\nPrimeira linha\nsegunda\n\nitem 1\n\nitem 2\n\na b');
    assert.equal(textoDoConteudo(null), '');
});

test('compara palavra a palavra e conta', () => {
    const r = compararTextos(textoDoConteudo(doc('O réu deve pagar a multa.')), textoDoConteudo(doc('O investigado deve pagar a multa em 30 dias.')));
    assert.equal(r.igual, false);
    assert.equal(r.tiradas, 1);
    assert.equal(r.novas, 4);
    assert.deepEqual(r.trechos.filter((t) => t.tipo === 'tirado').map((t) => t.texto), ['réu']);
    assert.equal(r.trechos.map((t) => (t.tipo === 'tirado' ? '' : t.texto)).join(''), 'O investigado deve pagar a multa em 30 dias.');
});

test('textos iguais', () => {
    assert.equal(compararTextos('a b', 'a b').igual, true);
});

test('só as mudanças encurta o que ficou igual', () => {
    const longo = 'x'.repeat(1000);
    const r = soAsMudancas([{ tipo: 'igual', texto: longo }, { tipo: 'novo', texto: 'NOVO' }, { tipo: 'igual', texto: longo }], 10);
    assert.deepEqual(r.map((t) => t.tipo), ['pulo', 'igual', 'novo', 'igual', 'pulo']);
    assert.equal(r[1].texto.length, 10);
});
