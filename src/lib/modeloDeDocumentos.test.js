import test from 'node:test';
import assert from 'node:assert/strict';
import { modeloDeDocumentos, palavras, renomearCampos } from './modeloDeDocumentos.js';

const p = (...partes) => ({ type: 'paragraph', content: partes.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : x)) });
const doc = (...ps) => ({ type: 'doc', content: ps });
const textos = (d) => d.content.map((b) => (b.content || []).map((c) => c.text || '').join(''));

test('palavras: a pontuação das pontas vira palavra à parte', () => {
    assert.deepEqual(palavras('Ao Sr. João (Silva), em 05/03/2024.').map((x) => x.t), ['Ao', 'Sr', '.', 'João', '(', 'Silva', ')', ',', 'em', '05/03/2024', '.']);
});

test('o que muda vira campo; o que se repete fica; valor repetido é o mesmo campo', () => {
    const a = doc(p('OFÍCIO Nº 12/2024'), p('Ao Senhor João da Silva, matrícula 123.'), p('Comunico a decisão do processo 0001/2024.'), p('Atenciosamente, João da Silva.'));
    const b = doc(p('OFÍCIO Nº 15/2024'), p('Ao Senhor Maria de Souza Lima, matrícula 456.'), p('Comunico a decisão do processo 0002/2024.'), p('Atenciosamente, Maria de Souza Lima.'));
    const c = doc(p('OFÍCIO Nº 20/2024'), p('Ao Senhor Pedro Costa, matrícula 789.'), p('Comunico a decisão do processo 0003/2024.'), p('Atenciosamente, Pedro Costa.'));
    const r = modeloDeDocumentos([a, b, c]);
    assert.deepEqual(textos(r.conteudo), [
        'OFÍCIO Nº {{campo_1}}', 'Ao Senhor {{campo_2}}, matrícula {{campo_3}}.', 'Comunico a decisão do processo {{campo_4}}.', 'Atenciosamente, {{campo_2}}.',
    ]);
    assert.deepEqual(r.campos.map((x) => x.exemplos), [
        ['12/2024', '15/2024', '20/2024'], ['João da Silva', 'Maria de Souza Lima', 'Pedro Costa'], ['123', '456', '789'], ['0001/2024', '0002/2024', '0003/2024'],
    ]);
    assert.deepEqual([r.blocos, r.comuns], [4, 4]);
    assert.equal(textos(a)[1], 'Ao Senhor João da Silva, matrícula 123.', 'o documento de origem não muda');
    assert.equal(textos(renomearCampos(r.conteudo, { campo_2: 'nome_do_servidor', campo_3: '' }))[1], 'Ao Senhor {{nome_do_servidor}}, matrícula {{campo_3}}.');
});

test('palavra de ligação entre dois trechos que mudam fica dentro do campo', () => {
    const r = modeloDeDocumentos([doc(p('Notifico o servidor João da Silva para comparecer.')), doc(p('Notifico o servidor Maria da Costa para comparecer.'))]);
    assert.deepEqual(textos(r.conteudo), ['Notifico o servidor {{campo_1}} para comparecer.']);
    assert.deepEqual(r.campos[0].exemplos, ['João da Silva', 'Maria da Costa']);
});

test('formatação: o campo entra no trecho em que começa e o resto da formatação fica', () => {
    const negrito = { type: 'text', text: 'João Silva', marks: [{ type: 'bold' }] };
    const a = doc(p('Ao servidor ', negrito, ', lotado na Secretaria.'), p('Parágrafo só deste documento, sem par.'));
    const b = doc(p('Ao servidor ', { ...negrito, text: 'Ana Lima' }, ', lotado no Gabinete da Presidência.'));
    const r = modeloDeDocumentos([a, b]);
    assert.deepEqual(r.conteudo.content[0].content, [
        { type: 'text', text: 'Ao servidor ' }, { type: 'text', text: '{{campo_1}}', marks: [{ type: 'bold' }] }, { type: 'text', text: ', lotado {{campo_2}}.' },
    ]);
    assert.deepEqual(r.campos[1].exemplos, ['na Secretaria', 'no Gabinete da Presidência']);
    assert.deepEqual([r.blocos, r.comuns], [2, 1]);
    assert.equal(textos(r.conteudo)[1], 'Parágrafo só deste documento, sem par.', 'parágrafo sem par fica como na base');
});

test('trecho que só existe nos outros documentos vira campo entre as palavras', () => {
    const r = modeloDeDocumentos([doc(p('Defiro o pedido de férias.')), doc(p('Defiro parcialmente o pedido de férias.'))]);
    assert.deepEqual(textos(r.conteudo), ['Defiro {{campo_1}} o pedido de férias.']);
    assert.deepEqual(r.campos[0].exemplos, ['', 'parcialmente']);
});

test('recusas com mensagem', () => {
    assert.throws(() => modeloDeDocumentos([doc(p('um'))]), /ao menos 2/);
    assert.throws(() => modeloDeDocumentos(Array(11).fill(doc(p('um')))), /Até 10/);
    assert.throws(() => modeloDeDocumentos([doc(p('um texto')), doc()]), /não tem texto/);
    assert.throws(() => modeloDeDocumentos([doc(p('Portaria de nomeação do servidor efetivo.')), doc(p('Edital do pregão eletrônico número sete.'))]), /em comum/);
});
