// Sugestão por IA do fechamento do mês: configuração, campos elegíveis, pedido e leitura da resposta.
const test = require('node:test');
const assert = require('node:assert/strict');
const IA = require('../lib/shared/tribunal/fechamentoIA');
const { linhasDaPagina, estruturaDoPdf } = require('../lib/shared/pdfLinhas');

test('configuração: desligada sem modelo, sem repetidos, até 3, campos só os conhecidos', () => {
    assert.deepEqual(IA.configTribunalIA(undefined).jurimetria_fechamento, { ...IA.PADRAO_IA_FECHAMENTO });
    const m = (x) => ({ provedor: 'p', modelo: x });
    const c = IA.configTribunalIA({ jurimetria_fechamento: { ativo: true, modelos: [m('a'), m('a'), m('b'), m('c'), m('d'), { provedor: '' }], campos: ['resultado', 'xss', 'tipo'] } }).jurimetria_fechamento;
    assert.equal(c.ativo, true);
    assert.deepEqual(c.modelos.map((x) => x.modelo), ['a', 'b', 'c']);
    assert.deepEqual(c.campos, ['resultado', 'tipo']);
    assert.equal(IA.configTribunalIA({ jurimetria_fechamento: { ativo: true, modelos: [] } }).jurimetria_fechamento.ativo, false);
});

const PROPOSTA = { campos: {
    resultado: { valor: '', certeza: 'conferir', trecho: 'Ante o exposto, CONDENO o réu.', fonte: 'SENT1', candidatos: ['PROCEDÊNCIA', 'PARCIAL'] },
    tipo: { valor: 'FC', certeza: 'provavel', trecho: 'matou', fonte: 'DEN1' },
    promotor: { valor: '', certeza: 'conferir', trecho: '', fonte: '' },
    horario: { valor: '', certeza: 'conferir', trecho: 'Encerrada às 18h45.', fonte: 'ATA1' },
} };

test('campos para sugerir: só "a conferir", com trecho, sem ajuste, permitidos', () => {
    assert.deepEqual(IA.camposParaSugerir(PROPOSTA, {}, ['resultado', 'tipo', 'promotor', 'horario']), ['resultado', 'horario']);
    assert.deepEqual(IA.camposParaSugerir(PROPOSTA, { resultado: 'PROCEDÊNCIA' }, ['resultado', 'horario']), ['horario']);
    assert.deepEqual(IA.camposParaSugerir(PROPOSTA, {}, ['tipo']), []);
});

test('pedido leva só os trechos dos campos e as listas do órgão', () => {
    const t = IA.pedidoSugestao(['resultado'], PROPOSTA, { resultados: ['PROCEDÊNCIA', 'IMPROCEDÊNCIA'], tipos: [{ sigla: 'FC' }] }, '2026-12-15');
    assert.match(t, /15\/12\/2026/);
    assert.match(t, /Valores aceitos: PROCEDÊNCIA \| IMPROCEDÊNCIA/);
    assert.match(t, /CONDENO/);
    assert.match(t, /Candidatos que a leitura achou: PROCEDÊNCIA \| PARCIAL/);
    assert.doesNotMatch(t, /Encerrada/);
});

test('resposta: só valores válidos dos campos pedidos; JSON quebrado não sugere nada', () => {
    const valido = (c, v) => (c === 'resultado' ? ['PROCEDÊNCIA'].includes(v) : /^\d\dh\d\d$/.test(v));
    const r = IA.lerSugestao('Claro! {"campos": {"resultado": {"valor": "PROCEDÊNCIA", "motivo": "CONDENO"}, "horario": {"valor": "às 18:45"}, "tipo": {"valor": "FC"}}}', ['resultado', 'horario'], valido);
    assert.deepEqual(r, { resultado: { valor: 'PROCEDÊNCIA', motivo: 'CONDENO' } });
    assert.deepEqual(IA.lerSugestao('não sei', ['resultado'], valido), {});
    assert.deepEqual(IA.lerSugestao('{"campos": {"resultado": "INVENTADO"}}', ['resultado'], valido), {});
});

test('nomes nos trechos: depois do papel, do jeito que estão escritos, e os já lidos', () => {
    const SG = require('../lib/shared/labSeguranca');
    const proposta = { campos: {
        promotor: { valor: '', certeza: 'conferir', candidatos: ['Ana Beatriz Lima'], trecho: 'compareceram: o Promotor de Justiça CARLOS DA SILVA, o réu João de Tal e a Defensoria Pública.' },
        resultado: { valor: '', certeza: 'conferir', trecho: 'CONDENO o réu às penas; a vítima Maria Souza e o Juiz Presidente.' },
    } };
    const nomes = IA.nomesNosTrechos(proposta).map((n) => n.texto).sort();
    assert.deepEqual(nomes, ['Ana Beatriz Lima', 'CARLOS DA SILVA', 'João de Tal', 'Maria Souza']);
    const p = SG.novosPseudonimos();
    SG.registrarNomes(p, IA.nomesNosTrechos(proposta));
    const ida = SG.pseudonimizar(proposta.campos.promotor.trecho, p);
    assert.doesNotMatch(ida, /CARLOS|João/);
    assert.equal(SG.restaurar(ida, p), proposta.campos.promotor.trecho);
});

test('linhas do PDF: mesma linha por y, ordem por x, espaço onde há vão', () => {
    const it = (str, x, y, w = 10) => ({ str, transform: [1, 0, 0, 1, x, y], width: w, height: 10 });
    const linhas = linhasDaPagina([it('Nome', 40, 700), it('2.', 10, 701, 8), it('Segunda', 10, 680), it('', 0, 0)]);
    assert.deepEqual(linhas.map((l) => l.texto), ['2. Nome', 'Segunda']);
    assert.deepEqual(estruturaDoPdf([linhas, []]).paginas.map((p) => p.blocos.length), [1, 0]);
});
