// Regra da data mais recente nas importações (docs/IMPORTACAO_DE_DADOS.md).
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../lib/shared/maisRecente');
const j = require('../lib/shared/jurimetria');

test('datas: ISO, dd/mm/aaaa, Date e Timestamp viram AAAA-MM-DD; o resto vira vazio', () => {
    assert.equal(m.dataComparavel('2026-05-10'), '2026-05-10');
    assert.equal(m.dataComparavel('2026-05-10T13:00:00Z'), '2026-05-10');
    assert.equal(m.dataComparavel('5/3/2026'), '2026-03-05');
    assert.equal(m.dataComparavel(new Date('2026-01-02T12:00:00Z')), '2026-01-02');
    assert.equal(m.dataComparavel({ toDate: () => new Date('2026-02-03T12:00:00Z') }), '2026-02-03');
    assert.equal(m.dataComparavel('sem data'), '');
    assert.equal(m.dataComparavel(null), '');
    assert.equal(m.dataMaisRecente('2026-01-01', null, '10/05/2026', ''), '2026-05-10');
});

test('comparação: mais recente, mais antiga e mesma data; sem data não prevalece', () => {
    assert.equal(m.compararComAtual('2026-06-01', '2026-05-01'), 'mais_recente');
    assert.equal(m.compararComAtual('2026-04-01', '2026-05-01'), 'mais_antiga');
    assert.equal(m.compararComAtual('01/05/2026', '2026-05-01'), 'mesma_data');
    assert.equal(m.compararComAtual('', '2026-05-01'), 'mais_antiga');
    assert.equal(m.compararComAtual('2026-05-01', ''), 'mais_recente');
    assert.equal(m.compararComAtual('', ''), 'mesma_data');
});

test('agrupar: vale a data mais recente, qualquer que seja a ordem do arquivo', () => {
    const linhas = [
        { k: 'A', d: '2026-03-01', n: 1 },
        { k: 'B', d: '2026-01-01', n: 2 },
        { k: 'A', d: '2026-08-01', n: 3 },
        { k: 'A', d: '2026-05-01', n: 4 },
        { k: '', d: '', n: 5 },
    ];
    for (const ordem of [linhas, [...linhas].reverse()]) {
        const grupos = m.agruparPorMaisRecente(ordem, (x) => x.k, (x) => x.d);
        const a = grupos.find((g) => g.atual.k === 'A');
        assert.equal(a.atual.n, 3);
        assert.deepEqual(a.anteriores.map((x) => x.n), [4, 1], 'da mais recente para a mais antiga');
        assert.equal(grupos.length, 3, 'linha sem chave fica sozinha');
    }
    // Empate de data: vale a que vem por último no arquivo.
    const empate = m.agruparPorMaisRecente([{ k: 'X', d: '2026-01-01', n: 1 }, { k: 'X', d: '2026-01-01', n: 2 }], (x) => x.k, (x) => x.d);
    assert.equal(empate[0].atual.n, 2);
});

test('decidirLinha: a mais antiga só completa lacunas e vira fato; a mais recente vale e guarda o que substituiu', () => {
    const opts = { camposData: ['entrada', 'arquivo'], rotulos: { situacao: 'Situação', obs: 'Observações', arquivo: 'Arquivamento' }, origem: 'planilha, linha 7' };
    assert.equal(m.decidirLinha(null, { situacao: 'Nova' }, opts).modo, 'criar');

    const atual = { entrada: '2026-01-10', arquivo: '2026-06-01', situacao: 'Arquivada', obs: '' };
    const antiga = m.decidirLinha(atual, { entrada: '2026-01-10', arquivo: null, situacao: 'Em análise', obs: 'pedido urgente' }, opts);
    assert.equal(antiga.modo, 'lacunas');
    assert.deepEqual(antiga.patch, { obs: 'pedido urgente' }, 'nunca sobrescreve, só completa');
    assert.match(antiga.fato, /^Fato anterior \(planilha, linha 7, data 10\/01\/2026\): Situação: Em análise$/);

    const recente = m.decidirLinha(atual, { entrada: '2026-01-10', arquivo: '2026-09-01', situacao: 'Reaberta', obs: '' }, opts);
    assert.equal(recente.modo, 'sobrescrever');
    assert.equal(recente.comparacao, 'mais_recente');
    assert.match(recente.fato, /valores anteriores no SIGO, data 01\/06\/2026\): Situação: Arquivada; Arquivamento: 2026-06-01/);

    const mesma = m.decidirLinha(atual, { ...atual, situacao: 'Outra' }, opts);
    assert.equal(mesma.modo, 'sobrescrever', 'mesma data: comportamento de sempre');
    assert.equal(mesma.fato, '');
});

test('júri: remarcado e cancelado de datas antigas viram fatos anteriores, mesmo importados depois', () => {
    const meta = { userId: 'u', userName: 'Ana', agora: '2026-12-02T10:00:00.000Z' };
    const fatos = [
        { data: '2026-05-10', realizacao: 'redesignado', origem: '"maio.xlsx", linha 3' },
        { data: '2026-03-01', realizacao: 'cancelado', origem: '"marco.xlsx", linha 9' },
    ];
    const h = j.historicoDosFatos(fatos, '2026-08-20', [], meta);
    assert.equal(h.length, 2);
    assert.deepEqual([h[0].from, h[0].to, h[0].realizacao], ['2026-03-01', '', 'cancelado'], 'cronológico; cancelado aponta para "sem data"');
    assert.deepEqual([h[1].from, h[1].to, h[1].realizacao], ['2026-05-10', '2026-08-20', 'redesignado'], 'remarcado aponta para a data seguinte');
    assert.match(h[1].justificativa, /^Fato anterior \("maio.xlsx", linha 3\): júri de 10\/05\/2026, redesignado \(remarcado\)\.$/);
    // Reimportar não repete; fato da mesma data do estado atual é a mesma sessão.
    assert.equal(j.historicoDosFatos(fatos, '2026-08-20', h, meta).length, 0);
    assert.equal(j.historicoDosFatos([{ data: '2026-08-20', realizacao: 'redesignado', origem: 'x' }], '2026-08-20', [], meta).length, 0);
});

test('júri: campos da sessão nunca são tocados por dado mais antigo', () => {
    for (const c of ['data_juri', 'realizacao', 'resultado', 'horario_inicio', 'horario']) {
        assert.ok(j.JURI_CAMPOS_DA_SESSAO.includes(c), c);
    }
    assert.ok(!j.JURI_CAMPOS_DA_SESSAO.includes('comarca'), 'comarca ele pode completar');
});
