// Júri com mais de um réu e "a última planilha prevalece" (18/12/2026).
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const j = require('../lib/shared/jurimetria');
const { criarDecisao, juntarReusDaMesmaSessao } = require('../lib/import/fromExcelJuris');

const settings = { resultados: j.JURIMETRIA_RESULTADOS, fuzzyThreshold: 0.8 };

test('quantidade de réus: inteiro de 1 a 50; o resto é ilegível', () => {
    assert.equal(j.lerQuantidadeReus('2'), 2);
    assert.equal(j.lerQuantidadeReus(3), 3);
    assert.equal(j.lerQuantidadeReus(''), 0);
    assert.equal(j.lerQuantidadeReus('dois'), 0);
    assert.equal(j.lerQuantidadeReus('1,5'), 0);
    assert.equal(j.lerQuantidadeReus(0), 0);
    assert.equal(j.lerQuantidadeReus(999), 50);
});

test('célula com vários resultados e resultado geral', () => {
    assert.deepEqual(j.separarResultados('Procedência; Improcedência'), ['Procedência', 'Improcedência']);
    assert.deepEqual(j.separarResultados('A | B\nC'), ['A', 'B', 'C']);
    // O travessão de "PARCIAL PROCEDÊNCIA – MP" não separa.
    assert.deepEqual(j.separarResultados('PARCIAL PROCEDÊNCIA – MP'), ['PARCIAL PROCEDÊNCIA – MP']);
    assert.equal(j.resultadoGeralDosReus(['X', 'X']), 'X');
    assert.equal(j.resultadoGeralDosReus(['X', 'Y']), '');
    assert.equal(j.resultadoGeralDosReus(['X', '']), 'X');
});

test('sanitizeReus: um réu não tem lista; a lista acompanha a quantidade', () => {
    assert.deepEqual(j.sanitizeReus({ reus: 1, resultados_reus: ['A', 'B'] }, settings), { reus: 1, resultados_reus: [], reus_nomes: [] });
    assert.deepEqual(j.sanitizeReus({}, settings), { reus: 1, resultados_reus: [], reus_nomes: [] });
    assert.deepEqual(j.sanitizeReus({ reus: 3, resultados_reus: ['A', 'B'] }, settings), { reus: 3, resultados_reus: ['A', 'B', ''], reus_nomes: [] });
    assert.deepEqual(j.sanitizeReus({ reus: 2, resultados_reus: ['A', 'B', 'C'] }, settings), { reus: 2, resultados_reus: ['A', 'B'], reus_nomes: [] });
    assert.deepEqual(j.sanitizeReus({ reus: 2, resultados_reus: ['', ''] }, settings), { reus: 2, resultados_reus: [], reus_nomes: [] });
    assert.deepEqual(
        j.sanitizeReus({ reus: 2, resultados_reus: 'procedencia; improcedencia' }, settings, { fuzzy: true }).resultados_reus,
        ['PROCEDÊNCIA', 'IMPROCEDÊNCIA']
    );
});

test('valor comparável: réus ausentes = 1; lista vira texto e volta', () => {
    assert.equal(j.valorComparavelDoJuri('reus', {}), '1');
    assert.equal(j.valorComparavelDoJuri('resultados_reus', { resultados_reus: ['A', 'B'] }), 'A | B');
    assert.equal(j.valorComparavelDoJuri('realizacao', {}), 'realizado');
    assert.deepEqual(j.valorParaGravarNoJuri('resultados_reus', 'A | B'), ['A', 'B']);
    assert.equal(j.valorParaGravarNoJuri('reus', '2'), 2);
});

test('decisão: padrão substitui; manter linha a linha ou em bloco', () => {
    const d = criarDecisao({ conflito: { todas: false, linhas: [4] }, mais_antiga: { todas: true, linhas: [9] } }, 'preserve');
    assert.equal(d(4, 'conflito'), true);
    assert.equal(d(5, 'conflito'), false);
    assert.equal(d(8, 'mais_antiga'), true);
    assert.equal(d(9, 'mais_antiga'), false);
    assert.equal(d(2, 'mais_recente'), false, 'situação ausente = substituir');
    assert.equal(criarDecisao({}, 'preserve')(2, 'conflito'), false, 'nada mantido = a planilha prevalece');
});

test('decisão sem `manter` (chamada antiga): regra de antes', () => {
    const preservar = criarDecisao(undefined, 'preserve');
    assert.equal(preservar(2, 'conflito'), true);
    assert.equal(preservar(2, 'mais_antiga'), true);
    assert.equal(preservar(2, 'mais_recente'), false);
    assert.equal(criarDecisao(undefined, 'update')(2, 'conflito'), false);
});

const linha = (row, extra = {}, core = {}) => ({
    row, status: 'novo', numero_processo_norm: '1', values: {},
    core: { data_juri: '2026-09-05', resultado: '', resultados_reus: '', reus: '', comarca: '', ...core },
    ...extra,
});

test('juntar réus: resultados diferentes na mesma sessão viram um júri', () => {
    const p = [linha(2, {}, { resultado: 'A', comarca: '' }), linha(3, {}, { resultado: 'B', comarca: 'X' })];
    juntarReusDaMesmaSessao(p, false);
    assert.equal(p[0].core.reus, '2');
    assert.equal(p[0].core.resultados_reus, 'A | B');
    assert.equal(p[0].core.resultado, '');
    assert.equal(p[0].core.comarca, 'X', 'o que a primeira deixou vazio vem da outra');
    assert.deepEqual(p[0].reusLinhas, [3]);
    assert.equal(p[1].status, 'outro_reu');
});

test('juntar réus: linhas idênticas, sem resultado ou de datas diferentes não juntam', () => {
    const iguais = [linha(2, {}, { resultado: 'A' }), linha(3, {}, { resultado: 'A' })];
    juntarReusDaMesmaSessao(iguais, false);
    assert.equal(iguais[1].status, 'novo');
    const semResultado = [linha(2, {}, { resultado: 'A' }), linha(3)];
    juntarReusDaMesmaSessao(semResultado, false);
    assert.equal(semResultado[1].status, 'novo');
    const datas = [linha(2, {}, { resultado: 'A' }), linha(3, {}, { resultado: 'B', data_juri: '2026-01-01' })];
    juntarReusDaMesmaSessao(datas, false);
    assert.equal(datas[1].status, 'novo');
});

test('juntar réus: observações diferentes (nome de cada réu) indicam dois réus, mesmo com o mesmo resultado', () => {
    const p = [
        linha(2, {}, { resultado: 'A', observacoes: 'Réu João da Silva' }),
        linha(3, {}, { resultado: 'A', observacoes: 'Réu Pedro Souza' }),
    ];
    juntarReusDaMesmaSessao(p, false);
    assert.equal(p[0].core.reus, '2');
    assert.equal(p[0].core.resultado, 'A');
    assert.equal(p[0].core.reus_nomes, 'Réu João da Silva | Réu Pedro Souza', 'cada réu identificado pela observação');
    assert.equal(p[1].status, 'outro_reu');
    // Mesma observação (ou uma vazia) com o mesmo resultado continua sendo repetição.
    const mesma = [linha(2, {}, { resultado: 'A', observacoes: 'João' }), linha(3, {}, { resultado: 'A', observacoes: 'joão' })];
    juntarReusDaMesmaSessao(mesma, false);
    assert.equal(mesma[1].status, 'novo');
    const umaVazia = [linha(2, {}, { resultado: 'A', observacoes: 'João' }), linha(3, {}, { resultado: 'A' })];
    juntarReusDaMesmaSessao(umaVazia, false);
    assert.equal(umaVazia[1].status, 'novo');
});

test('juntar réus: coluna do réu separa e a quantidade informada vale se for maior', () => {
    const p = [
        linha(2, { reuId: 'fulano', reuNome: 'Fulano' }, { resultado: 'A', reus: '3' }),
        linha(3, { reuId: 'beltrano', reuNome: 'Beltrano' }, { resultado: 'A' }),
        linha(4, { reuId: 'fulano', reuNome: 'Fulano' }, { resultado: 'B' }),
    ];
    juntarReusDaMesmaSessao(p, true);
    assert.equal(p[0].core.reus, '3');
    assert.equal(p[0].core.resultados_reus, 'B | A | ', 'fulano: a última linha dele vale; réu 3 sem resultado');
    assert.equal(p[0].core.reus_nomes, 'Fulano | Beltrano | ', 'nome de cada réu na ordem dos resultados');
    assert.equal(p[2].status, 'outro_reu');
});

test('identificação dos réus: separador vira barra, um réu não guarda nome, menos nomes completa', () => {
    assert.deepEqual(j.sanitizeNomesDosReus(['A | B', '  C  '], 3), ['A / B', 'C', '']);
    assert.deepEqual(j.sanitizeNomesDosReus('', 2), []);
    const r = j.sanitizeReus({ reus: 2, resultados_reus: ['Condenação', 'Absolvição'], reus_nomes: ['X', 'Y'] }, settings);
    assert.deepEqual(r.reus_nomes, ['X', 'Y']);
    assert.deepEqual(j.sanitizeReus({ reus: 1, reus_nomes: ['X'] }, settings).reus_nomes, []);
    assert.equal(j.valorComparavelDoJuri('reus_nomes', { reus_nomes: ['X', 'Y'] }), 'X | Y');
    assert.deepEqual(j.valorParaGravarNoJuri('reus_nomes', 'X | Y'), ['X', 'Y']);
});
