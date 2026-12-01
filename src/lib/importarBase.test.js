// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARQUIVAR, chaveProcesso, colunaDoProcesso, consolidar, montarCaso, sugerirFase, sugerirMembro, sugerirOpcao, valorTraduzido } from './importarBase.js';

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

test('sugestões: sigla entre parênteses, começo do nome, membro pelo primeiro nome', () => {
    assert.equal(sugerirOpcao(['Cível (CV)', 'Criminal (CR)'], 'CR'), 'Criminal (CR)');
    assert.equal(sugerirOpcao(['Intimado', 'Aguardando intimação'], 'aguardando'), 'Aguardando intimação');
    assert.equal(sugerirOpcao(['A', 'B'], 'zzz'), '');
    const membros = [{ uid: 'u1', nome: 'Gustavo Silva' }, { uid: 'u2', nome: 'Louise Souza' }];
    assert.equal(sugerirMembro(membros, 'DR. GUSTAVO'), 'u1');
    assert.equal(sugerirMembro(membros, 'LOUISE'), 'u2');
    assert.equal(sugerirMembro(membros, 'MARJORIE'), '');
});

test('tradução escolhida vence a sugestão, e "não usar" não usa', () => {
    const area = { id: 'area', tipo: 'lista', opcoes: ['Cível (CV)', 'Criminal (CR)'] };
    assert.equal(valorTraduzido(area, 'CR'), 'Criminal (CR)');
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
    const base = { traducoes: {}, responsaveis: { 'dr gustavo': 'u1' } };
    const arq = montarCaso(c, campos, { ...base, situacao: { finalizado: ARQUIVAR }, semSituacao: 'f1' });
    assert.deepEqual([arq.arquivado, arq.fase_id, arq.responsavel_uid, arq.campos.area], [true, '', 'u1', 'Criminal (CR)']);
    const emFase = montarCaso(c, campos, { ...base, situacao: { intimacao: 'f3', finalizado: ARQUIVAR }, semSituacao: 'f1' });
    assert.deepEqual([emFase.arquivado, emFase.fase_id], [false, 'f3']);
    const padrao = montarCaso(c, campos, { ...base, situacao: {}, semSituacao: 'f1' });
    assert.equal(padrao.fase_id, 'f1');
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
