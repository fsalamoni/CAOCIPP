// Laboratório, 6.79: wiki do órgão (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../lib/shared/labWiki');

const fontes = [{ n: 1, id: 'a', titulo: 'Parecer 12' }, { n: 2, id: 'b', titulo: 'Nota   técnica 3' }];
const bom = [
    'A dispensa de licitação exige justificativa do preço [1].',
    '## Requisitos',
    '- Pesquisa com três fornecedores [1][2]\n- Parecer jurídico prévio [2]',
    '1. Primeiro passo [1]\n2. Segundo passo [2]',
].join('\n\n');

test('afirmações sem fonte: parágrafo e item de lista precisam de [N] válido; títulos não', () => {
    assert.deepEqual(W.afirmacoesSemFonte(bom, 2), []);
    assert.deepEqual(W.afirmacoesSemFonte('Sem fonte nenhuma.\n\nCom fonte [1].\n\n- item solto\n- item com fonte [2]', 2), ['Sem fonte nenhuma.', '- item solto']);
    assert.deepEqual(W.afirmacoesSemFonte('Fonte que não existe [3].\n\nZero também não [0].', 2), ['Fonte que não existe [3].', 'Zero também não [0].']);
    assert.deepEqual(W.afirmacoesSemFonte('# Título\n\n## Outro\n\n---\n\n[1]', 2), [], 'título, régua e número solto não são afirmação');
    assert.equal(W.afirmacoesSemFonte(`${'x'.repeat(300)} sem fonte`, 1)[0].length, 120);
});

test('rascunho limpo: sem cerca, sem título de nível 1 e sem a seção de fontes da IA', () => {
    assert.equal(W.rascunhoLimpo('```markdown\n# Dispensa\n\nTexto [1].\n\n## Fontes\n- [1] Parecer\n```'), 'Texto [1].');
    assert.equal(W.rascunhoLimpo('Texto [1].\r\n\r\n## Referências\n[1] x'), 'Texto [1].');
});

test('página: recusa sem fonte, título curto, texto curto ou longo; acrescenta a seção Fontes', () => {
    const texto = `${bom}\n\nO prazo de publicação é de cinco dias úteis [2].`;
    const p = W.paginaWiki('  Dispensa de   licitação ', texto, fontes);
    assert.equal(p.titulo, 'Dispensa de licitação');
    assert.equal(p.nome_arquivo, 'Dispensa de licitação.md');
    assert.ok(p.md.startsWith('# Dispensa de licitação\n\nA dispensa'));
    assert.ok(p.md.endsWith('## Fontes\n\n- [1] Parecer 12\n- [2] Nota técnica 3\n'));
    assert.deepEqual(W.afirmacoesSemFonte(p.md, 2), [], 'a página publicada passa na própria conferência');
    assert.throws(() => W.paginaWiki('Dispensa de licitação', `${texto}\n\nFrase que alguém acrescentou sem fonte.`, fontes), /1 trecho\(s\) sem fonte válida.*Frase que alguém/);
    assert.throws(() => W.paginaWiki('Dispensa de licitação', texto.replace('[2].', '[7].'), fontes), /sem fonte válida/);
    assert.throws(() => W.paginaWiki('abc', texto, fontes), /título/);
    assert.throws(() => W.paginaWiki('Dispensa de licitação', 'Curto [1].', fontes), /curto/);
    assert.throws(() => W.paginaWiki('Dispensa de licitação', texto, []), /ao menos um documento/);
    assert.throws(() => W.paginaWiki('Dispensa de licitação', `${'Frase longa com fonte [1]. '.repeat(1300)}`, fontes), /Divida/);
});

test('pedido à IA: tema, documentos numerados e cortados; instrução fixa não muda com o pedido', () => {
    const p = W.pedidoWiki('Dispensa', [{ n: 1, titulo: 'Parecer "12"', texto: 'x'.repeat(W.MAX_CHARS_FONTE + 50) }]);
    assert.match(p, /^Tema da página: Dispensa/);
    assert.match(p, /<documento n="1" titulo="Parecer '12'">/);
    assert.equal(p.match(/x+/)[0].length, W.MAX_CHARS_FONTE);
    assert.ok(!W.SISTEMA_WIKI.includes('Dispensa'));
});
