// Integridade da importação de júris: o dado entra como veio, só com os
// ajustes de forma; nada de padrão inventado nem de palpite em empate.
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const j = require('../lib/shared/jurimetria');

const R = j.JURIMETRIA_RESULTADOS;

test('realização: vazio e valor estranho não viram "realizado" na importação', () => {
    assert.equal(j.reconhecerRealizacao(''), null);
    assert.equal(j.reconhecerRealizacao('   '), null);
    assert.equal(j.reconhecerRealizacao('Dissolvido'), null);
    assert.equal(j.reconhecerRealizacao('xpto'), null);
    assert.equal(j.reconhecerRealizacao('Realizada'), 'realizado');
    assert.equal(j.reconhecerRealizacao('Remarcado'), 'redesignado');
    assert.equal(j.reconhecerRealizacao('Pendente'), 'pendente');
    // O formulário manual continua com o padrão de sempre.
    assert.equal(j.normalizeRealizacao(''), 'realizado');
});

test('realização: opção do órgão é reconhecida pelo rótulo', () => {
    const opcoes = [
        ...j.JURIMETRIA_REALIZACOES_PADRAO,
        { value: 'cancelado:dissolvido', label: 'Dissolvido', comportamento: 'cancelado', ativa: true },
    ];
    assert.equal(j.reconhecerRealizacao('dissolvido', opcoes), 'cancelado:dissolvido');
});

test('espécie: "Parcial procedência" sozinha é ambígua, não vira QUALIFICADORA', () => {
    const m = j.normalizeResultado('Parcial procedência', R, 0.7);
    assert.equal(m.matched, false);
    assert.equal(m.value, 'Parcial procedência');
    assert.ok(m.ambiguo.includes('PARCIAL PROCEDÊNCIA (QUALIFICADORA)'));
    assert.ok(m.ambiguo.includes('PARCIAL PROCEDÊNCIA (OUTROS)'));
});

test('espécie: grafias claras continuam reconhecidas', () => {
    const casos = {
        'procedência': 'PROCEDÊNCIA',
        'Procedente': 'PROCEDÊNCIA',
        'Improcedente': 'IMPROCEDÊNCIA',
        'improcedencia mp': 'IMPROCEDÊNCIA-MP',
        'Desclassificação MP': 'DESCLASSIFICAÇÃO-MP',
        'desclassificacao': 'DESCLASSIFICAÇÃO',
        'Parcial (qualificadora)': 'PARCIAL PROCEDÊNCIA (QUALIFICADORA)',
        'parcial procedência (outros)': 'PARCIAL PROCEDÊNCIA (OUTROS)',
        'Parcial procedência - MP': 'PARCIAL PROCEDÊNCIA – MP',
        'dissolução': 'DISSOLUÇÃO',
    };
    for (const [entrada, esperado] of Object.entries(casos)) {
        const m = j.normalizeResultado(entrada, R, 0.7);
        assert.equal(m.value, esperado, entrada);
        assert.equal(m.matched, true, entrada);
    }
});

test('lista: código numérico some no prefixo, empate não escolhe ninguém', () => {
    const comarcas = ['Agudo (0154)', 'Porto Alegre (0001)', 'Canoas (0008)'];
    assert.equal(j.fuzzyMatchFromList('PORTO ALEGRE', comarcas).value, 'Porto Alegre (0001)');
    assert.equal(j.fuzzyMatchFromList('Porto Alegr', comarcas).value, 'Porto Alegre (0001)');
    const fora = j.fuzzyMatchFromList('Viamão', comarcas);
    assert.equal(fora.matched, false);
    assert.equal(fora.value, 'Viamão');
    // Duas opções iguais de perto: nada é escolhido.
    const empate = j.fuzzyMatchFromList('Santa Maria', ['Santa Maria (0027)', 'Santa Maria (0099)']);
    assert.equal(empate.matched, false);
    assert.equal(empate.ambiguo.length, 2);
});

test('matéria: sigla e descrição continuam; empate na descrição não escolhe', () => {
    const tipos = j.JURIMETRIA_TIPOS;
    assert.equal(j.normalizeTipo('fc', tipos).value, 'FC');
    const t = tipos[0];
    assert.equal(j.normalizeTipo(t.descricao.toLowerCase(), tipos).value, t.sigla);
    const amb = j.normalizeTipo('Fato X', [
        { sigla: 'A', descricao: 'FATO A' }, { sigla: 'B', descricao: 'FATO B' },
    ]);
    assert.equal(amb.matched, false);
    assert.deepEqual(amb.ambiguo.sort(), ['A', 'B']);
});

test('horário: célula de hora do Excel e fração do dia viram HHhMM', () => {
    assert.equal(j.normalizeHorario(0.6458333333), '15h30');
    assert.equal(j.normalizeHorario(0), '00h00');
    assert.equal(j.normalizeHorario('15:30'), '15h30');
    assert.equal(j.normalizeHorario('9h'), '09h00');
    // Como chega do leitor de planilhas (cellDates), no fuso deste processo.
    const ws = XLSX.utils.aoa_to_sheet([['Hora'], [0.6458333333], [0.75]]);
    ws.A2.t = 'n'; ws.A2.z = 'hh:mm';
    ws.A3.t = 'n'; ws.A3.z = 'hh:mm';
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'A');
    const lido = XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellDates: true });
    const linhas = XLSX.utils.sheet_to_json(lido.Sheets.A, { defval: '' });
    assert.ok(linhas[0].Hora instanceof Date);
    assert.equal(j.normalizeHorario(linhas[0].Hora), '15h30');
    assert.equal(j.normalizeHorario(linhas[1].Hora), '18h00');
});

test('histórico: fato sem situação fica "não informada" e não duplica', () => {
    const meta = { userId: 'u', userName: 'U', agora: '2026-12-07T00:00:00Z' };
    const fatos = j.historicoDosFatos(
        [{ data: '2026-03-10', realizacao: '', origem: 'planilha, linha 2' }], '2026-05-10', [], meta
    );
    assert.equal(fatos.length, 1);
    assert.equal(fatos[0].realizacao, '');
    assert.equal(fatos[0].to, '2026-05-10');
    assert.match(fatos[0].justificativa, /situação não informada/);
    // Reimportar: já registrado (inclusive se antes entrou como "realizado").
    assert.equal(j.historicoDosFatos(
        [{ data: '2026-03-10', realizacao: '', origem: 'x' }], '2026-05-10', fatos, meta
    ).length, 0);
    assert.equal(j.historicoDosFatos(
        [{ data: '2026-03-10', realizacao: '', origem: 'x' }], '2026-05-10',
        [{ from: '2026-03-10', realizacao: 'realizado' }], meta
    ).length, 0);
    // Situação informada continua registrando normalmente.
    assert.equal(j.historicoDosFatos(
        [{ data: '2026-03-10', realizacao: 'redesignado', origem: 'x' }], '2026-05-10', [], meta
    )[0].realizacao, 'redesignado');
});
