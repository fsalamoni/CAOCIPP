// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARQUIVAR, chaveProcesso, colunaDoProcesso, consolidar, montarCaso, sugerirFase, comoEsta, distintos, novasOpcoes, opcaoIgual, sugerirMembro, valorTraduzido } from './importarBase.js';

const col = (nomes) => nomes.map((name, index) => ({ index, name, letter: String.fromCharCode(65 + index) }));

test('chave do processo: só os dígitos, o mesmo processo em formatos diferentes', () => {
    assert.equal(chaveProcesso('5010847-29.2024.8.21.0016'), chaveProcesso('50108472920248210016'));
    assert.equal(chaveProcesso(70037838208), '70037838208');
    // 20 dígitos guardados como número já vêm arredondados: não servem de chave.
    assert.equal(chaveProcesso(80077126620258200000), '');
});

test('coluna do processo é a de cabeçalho "processo" com números longos', () => {
    const aba = { columns: col(['Processo', 'Órgão', 'Processo']), rows: [[777, 'JGG', '777'], ['5010847-29.2024.8.21.0016', 'X', '50108472920248210016']] };
    assert.ok([0, 2].includes(colunaDoProcesso(aba)));
    // Coluna "PROCESSO" com números arredondados perde para a "NÚMERO" em texto.
    const solic = { columns: col(['NÚMERO SOLICITAÇÃO', 'PROCESSO', 'NÚMERO']), rows: [[61784, 80077126620258200000, '80077126620258210001']] };
    assert.equal(colunaDoProcesso(solic), 2);
    assert.equal(colunaDoProcesso({ columns: col(['Nome']), rows: [['a']] }), null);
});

test('consolida as abas num caso por processo, com o histórico de toda linha', () => {
    const a1 = { sheetName: 'Prazos', columns: col(['Processo', 'Área', 'Situação']), rows: [['5002221-58.2023.8.21.0015', 'CR', 'ASSESSOR']], processo: 0, mapa: { area: 1 }, situacao: 2, responsavel: null };
    const a2 = { sheetName: 'Controle', columns: col(['Processo', 'Área', 'Triagem', 'Promotor']), rows: [['50022215820238210015', 'CV', 'RECURSO', 'DR GUSTAVO'], ['123', '', '', '']], processo: 0, mapa: { area: 1 }, situacao: 2, responsavel: 3 };
    const casos = consolidar([a1, a2]);
    assert.equal(casos.length, 1, 'mesmo processo nas duas abas; número curto demais fica de fora');
    const [c] = casos;
    assert.equal(c.brutos.area, 'CR', 'a primeira aba vale');
    assert.deepEqual(c.situacoes.map((s) => s.valor), ['ASSESSOR', 'RECURSO']);
    assert.deepEqual(c.responsaveis, ['DR GUSTAVO']);
    assert.equal(c.historico.length, 2);
    assert.match(c.historico[1], /^Controle \(linha 2\): Processo: 50022215820238210015; Área: CV; Triagem: RECURSO; Promotor: DR GUSTAVO$/);
});

test('data mais recente vale, seja qual for a ordem das abas; as antigas ficam no histórico', () => {
    const cols = col(['Processo', 'Data de envio', 'Situação', 'Área']);
    // A aba mais nova vem DEPOIS: mesmo assim ela vale.
    const antiga = { sheetName: 'Março', columns: cols, rows: [['5002221-58.2023.8.21.0015', '10/03/2026', 'ASSESSOR', 'CR']], processo: 0, mapa: { envio: 1, area: 3 }, situacao: 2, responsavel: null };
    const nova = { sheetName: 'Junho', columns: cols, rows: [['50022215820238210015', '05/06/2026', 'RECURSO', '']], processo: 0, mapa: { envio: 1, area: 3 }, situacao: 2, responsavel: null };
    for (const abas of [[antiga, nova], [nova, antiga]]) {
        const [c] = consolidar(abas, ['envio']);
        assert.equal(c.data, '2026-06-05');
        assert.equal(c.brutos.envio, '05/06/2026', 'o dado da data mais recente vale');
        assert.equal(c.brutos.area, 'CR', 'o que a mais recente deixou vazio vem da anterior');
        assert.deepEqual(c.situacoes.map((s) => s.valor), ['RECURSO', 'ASSESSOR'], 'a situação mais recente decide primeiro');
        assert.match(c.historico[0], /^10\/03\/2026, Março/, 'histórico em ordem cronológica');
        assert.match(c.historico[1], /^05\/06\/2026, Junho/);
    }
    // Coluna com "data" no nome conta mesmo sem estar ligada a um campo.
    const [c] = consolidar([nova, antiga]);
    assert.equal(c.data, '2026-06-05');
});

test('listas: só o mesmo nome casa; o resto entra como está na planilha', () => {
    assert.equal(opcaoIgual(['Recurso especial'], 'RECURSO ESPEC IAL'), 'Recurso especial', 'maiúscula e espaço não mudam o nome');
    assert.equal(opcaoIgual(['Cível (CV)', 'Criminal (CR)'], 'CR'), '', 'sigla não vira outro nome');
    assert.equal(opcaoIgual(['Petição'], 'PETIÇÃO CRIME'), '');
    assert.equal(comoEsta('CONTRARRAZÃO EM\nRECURSO EXTRAORDINÁRIO'), 'CONTRARRAZÃO EM RECURSO EXTRAORDINÁRIO');
    assert.equal(comoEsta('x'.repeat(81)), '', 'maior que uma opção: fica no histórico');
    const campos = [{ id: 'peca', tipo: 'lista', opcoes: ['Petição'] }, { id: 'n', tipo: 'texto' }];
    assert.deepEqual(novasOpcoes(campos, { peca: { a: 'PETIÇÃO CRIME', b: 'Petição', c: '', d: 'PETIÇÃO CRIME' } }), { peca: ['PETIÇÃO CRIME'] });
    assert.deepEqual(novasOpcoes(campos, {}), {});
    // Um caso com o mesmo valor em várias linhas conta uma vez.
    assert.deepEqual(distintos([{ v: ['A', 'a', 'B'] }, { v: ['A'] }], (c) => c.v), [{ valor: 'A', n: 2 }, { valor: 'B', n: 1 }]);
    const membros = [{ uid: 'u1', nome: 'Gustavo Silva' }, { uid: 'u2', nome: 'Louise Souza' }];
    assert.equal(sugerirMembro(membros, 'DR. GUSTAVO'), 'u1');
    assert.equal(sugerirMembro(membros, 'LOUISE'), 'u2');
    assert.equal(sugerirMembro(membros, 'MARJORIE'), '');
});

test('tradução escolhida vence a sugestão, e "não usar" não usa', () => {
    const area = { id: 'area', tipo: 'lista', opcoes: ['Cível (CV)', 'Criminal (CR)'] };
    assert.equal(valorTraduzido(area, 'CR'), undefined, 'sem escolha, só o mesmo nome entra');
    assert.equal(valorTraduzido(area, 'criminal (cr)'), 'Criminal (CR)');
    assert.equal(valorTraduzido(area, 'CR', { cr: 'CR' }), 'CR');
    assert.equal(valorTraduzido(area, 'CR', { cr: '' }), undefined);
    assert.equal(valorTraduzido(area, 'CR', { cr: 'Cível (CV)' }), 'Cível (CV)');
    const preso = { id: 'p', tipo: 'sim_nao' };
    assert.equal(valorTraduzido(preso, 'SIM'), 'sim');
    assert.equal(valorTraduzido(preso, 'preso', { preso: 'sim' }), 'sim');
    assert.equal(valorTraduzido({ id: 'd', tipo: 'data' }, '05/11/2026'), '2026-11-05');
});

test('montarCaso: a primeira situação com regra decide; sem regra vale a padrão', () => {
    const c = { chave: '123456', brutos: { area: 'CR' }, situacoes: [{ valor: 'INTIMAÇÃO' }, { valor: 'FINALIZADO' }], responsaveis: ['DR GUSTAVO'], historico: ['x'] };
    const campos = [{ id: 'area', tipo: 'lista', opcoes: ['Criminal (CR)'] }];
    const base = { traducoes: { area: { cr: 'Criminal (CR)' } }, responsaveis: { 'dr gustavo': 'u1' } };
    const arq = montarCaso(c, campos, { ...base, situacao: { finalizado: ARQUIVAR }, semSituacao: 'f1' });
    assert.deepEqual([arq.arquivado, arq.fase_id, arq.responsavel_uid, arq.campos.area], [true, '', 'u1', 'Criminal (CR)']);
    const emFase = montarCaso(c, campos, { ...base, situacao: { intimacao: 'f3', finalizado: ARQUIVAR }, semSituacao: 'f1' });
    assert.deepEqual([emFase.arquivado, emFase.fase_id], [false, 'f3']);
    const padrao = montarCaso(c, campos, { ...base, situacao: {}, semSituacao: 'f1' });
    assert.equal(padrao.fase_id, 'f1');
    // Coluna "Fase no fluxo" decide antes da situação; valor que não é fase não decide.
    const fases = [{ id: 'f1', nome: 'Entrada e classificação' }, { id: 'f3', nome: 'Triagem' }];
    const porFase = montarCaso({ ...c, fases: ['Triagem'] }, campos, { ...base, fases, situacao: { finalizado: ARQUIVAR } });
    assert.deepEqual([porFase.arquivado, porFase.fase_id], [false, 'f3']);
    const arqFase = montarCaso({ ...c, fases: ['Arquivar (intimação com mais de 30 dias)'] }, campos, { ...base, fases, situacao: {} });
    assert.equal(arqFase.arquivado, true);
    const semFase = montarCaso({ ...c, fases: ['qualquer'] }, campos, { ...base, fases, situacao: { finalizado: ARQUIVAR } });
    assert.equal(semFase.arquivado, true);
    const cnj = montarCaso({ ...c, chave: '50108472920248210016', brutos: { pj: '50108472920248210016' } }, [{ id: 'pj', tipo: 'texto' }], { ...base, situacao: {} });
    assert.equal(cnj.campos.pj, '5010847-29.2024.8.21.0016');
});

test('situação já padronizada: nome da fase vira a fase; "Arquivar" vira arquivar', () => {
    const fases = [{ id: 'f1', nome: 'Triagem' }, { id: 'f2', nome: 'Análise e elaboração' }];
    assert.equal(sugerirFase(fases, 'ANÁLISE E ELABORAÇÃO'), 'f2');
    assert.equal(sugerirFase(fases, 'Arquivar (finalizado)'), ARQUIVAR);
    assert.equal(sugerirFase(fases, 'INTIMAÇÃO'), '');
    assert.equal(sugerirFase(fases, ''), '');
});
