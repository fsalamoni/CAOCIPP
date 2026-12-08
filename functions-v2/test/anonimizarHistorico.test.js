// Anonimização das Consultas: histórico e comentários (shared/labSeguranca.limparEntrada).
const test = require('node:test');
const assert = require('node:assert/strict');
const { limparEntrada } = require('../lib/shared/labSeguranca');

test('tira o consulente e dados de formato fixo, em qualquer profundidade', () => {
    const e = limparEntrada({
        action: 'Alterou Consulente de "Maria da Silva Souza" para "Maria Souza"; CPF 123.456.789-09',
        changes: [{ campo: 'consultant', de: 'Maria da Silva Souza', para: 'x' }],
        nota: 'contato maria@exemplo.com',
    }, 'Maria da Silva Souza');
    const s = JSON.stringify(e);
    assert.ok(!s.includes('Maria da Silva Souza'));
    assert.ok(!s.includes('123.456.789-09'));
    assert.ok(!s.includes('maria@exemplo.com'));
    assert.match(e.action, /\[nome removido\]/);
});

test('quem agiu fica: autor, data e menções não são tocados', () => {
    const quando = { seconds: 1 };
    const e = limparEntrada({ user_name: 'Maria da Silva Souza', author_name: 'Maria da Silva Souza', date: '01/02/2026', created_at: quando, text: 'Falei com Maria da Silva Souza' }, 'Maria da Silva Souza');
    assert.equal(e.user_name, 'Maria da Silva Souza');
    assert.equal(e.author_name, 'Maria da Silva Souza');
    assert.equal(e.date, '01/02/2026');
    assert.equal(e.created_at, quando);
    assert.equal(e.text, 'Falei com [nome removido]');
});

test('consulente vazio não quebra nem apaga texto', () => {
    assert.equal(limparEntrada({ action: 'Criou o registro' }, '').action, 'Criou o registro');
});
