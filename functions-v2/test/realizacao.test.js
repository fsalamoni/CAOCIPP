// Realização do júri: opções do órgão, "Pendente" e regra de data/justificativa.
// Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const j = require('../lib/shared/jurimetria');

const base = { userId: 'u1', userName: 'Fulano' };

test('lista padrão tem as quatro opções nativas, inclusive Pendente', () => {
    const lista = j.resolveJurimetriaSettings({}).realizacoes;
    assert.deepEqual(lista.map((o) => o.value), ['realizado', 'pendente', 'redesignado', 'cancelado']);
    // Órgão já configurado antes desta versão (sem a chave) também recebe Pendente.
    const antigo = j.resolveJurimetriaSettings({ jurimetriaSettings: { comarcas: ['X'] } }).realizacoes;
    assert.ok(antigo.some((o) => o.value === 'pendente'));
});

test('sanitização: nativas nunca somem, comportamento vem do valor, lixo é descartado', () => {
    const lista = j.sanitizeRealizacoes([
        { value: 'realizado', label: 'Julgado', ativa: true },
        { value: 'pendente:aguardando_pauta', label: 'Aguardando pauta', comportamento: 'cancelado' },
        { value: 'qualquer', label: 'Inválida' },
        { value: 'pendente:aguardando_pauta', label: 'Duplicada' },
        { value: 'cancelado', ativa: false },
    ]);
    assert.equal(lista.find((o) => o.value === 'realizado').label, 'Julgado');
    const custom = lista.find((o) => o.value === 'pendente:aguardando_pauta');
    assert.equal(custom.comportamento, 'pendente', 'cliente não escolhe o comportamento');
    assert.equal(custom.label, 'Aguardando pauta');
    assert.ok(!lista.some((o) => o.value === 'qualquer'));
    assert.equal(lista.filter((o) => o.value === 'pendente:aguardando_pauta').length, 1);
    assert.equal(lista.find((o) => o.value === 'cancelado').ativa, false);
    assert.ok(lista.some((o) => o.value === 'redesignado'), 'nativa omitida volta');
    // Ninguém fica sem opção ativa.
    const todasInativas = j.sanitizeRealizacoes(j.JURIMETRIA_REALIZACOES_PADRAO.map((o) => ({ ...o, ativa: false })));
    assert.equal(todasInativas.find((o) => o.value === 'realizado').ativa, true);
});

test('normalização: valor, rótulo do órgão e variações de planilha', () => {
    const opcoes = j.sanitizeRealizacoes([{ value: 'pendente:aguardando_pauta', label: 'Aguardando pauta' }]);
    assert.equal(j.normalizeRealizacao('pendente', opcoes), 'pendente');
    assert.equal(j.normalizeRealizacao('Pendente', opcoes), 'pendente');
    assert.equal(j.normalizeRealizacao('A realizar', opcoes), 'pendente');
    assert.equal(j.normalizeRealizacao('aguardando PAUTA', opcoes), 'pendente:aguardando_pauta');
    assert.equal(j.normalizeRealizacao('', opcoes), 'realizado');
    assert.equal(j.normalizeRealizacao('xpto', opcoes), 'realizado');
    assert.equal(j.comportamentoDaRealizacao('cancelado:sem_reu'), 'cancelado');
    assert.equal(j.comportamentoDaRealizacao(undefined), 'realizado');
});

test('pendente: exige a data prevista, dispensa justificativa e registra no histórico', () => {
    const semData = j.resolveRealizacaoChange({ ...base, currentRealizacao: 'realizado', currentDate: '2026-05-01', nextRealizacao: 'pendente', nextDate: '' });
    assert.match(semData.error, /data prevista/);
    const ok = j.resolveRealizacaoChange({ ...base, currentRealizacao: 'realizado', currentDate: '2026-05-01', nextRealizacao: 'pendente', nextDate: '2026-09-10' });
    assert.equal(ok.error, undefined);
    assert.equal(ok.realizacao, 'pendente');
    assert.equal(ok.dataJuri, '2026-09-10');
    assert.equal(ok.justificativa, '');
    assert.match(ok.logAction, /pendente/);
    assert.equal(ok.historyEntry.from, '2026-05-01');
    // Pendente → realizado na mesma data: sem mudança de data, sem histórico.
    const feito = j.resolveRealizacaoChange({ ...base, currentRealizacao: 'pendente', currentDate: '2026-09-10', nextRealizacao: 'realizado', nextDate: '2026-09-10' });
    assert.equal(feito.historyEntry, null);
    assert.match(feito.logAction, /realizado/);
});

test('opção do órgão segue o comportamento; opção desativada não pode ser escolhida', () => {
    const opcoes = j.sanitizeRealizacoes([
        { value: 'cancelado:reu_falecido', label: 'Réu falecido' },
        { value: 'redesignado', ativa: false },
    ]);
    const semJust = j.resolveRealizacaoChange({ ...base, opcoes, currentDate: '2026-05-01', nextRealizacao: 'cancelado:reu_falecido' });
    assert.match(semJust.error, /justificativa do cancelamento/);
    const cancelado = j.resolveRealizacaoChange({ ...base, opcoes, currentDate: '2026-05-01', nextRealizacao: 'cancelado:reu_falecido', justificativa: 'Certidão de óbito' });
    assert.equal(cancelado.dataJuri, '');
    assert.match(cancelado.logAction, /Réu falecido/);
    const inativa = j.resolveRealizacaoChange({ ...base, opcoes, currentDate: '2026-05-01', nextRealizacao: 'redesignado', nextDate: '2026-06-01', justificativa: 'x' });
    assert.match(inativa.error, /desativada/);
    // Quem já está na opção desativada continua editável (ex.: corrigir a data).
    const mantida = j.resolveRealizacaoChange({ ...base, opcoes, currentRealizacao: 'redesignado', currentDate: '2026-05-01', nextRealizacao: 'redesignado', nextDate: '2026-05-02' });
    assert.equal(mantida.error, undefined);
    // Na criação também vale.
    const criar = j.resolveRealizacaoChange({ ...base, opcoes, isCreate: true, currentRealizacao: 'realizado', nextRealizacao: 'redesignado', nextDate: '2026-06-01', justificativa: 'x' });
    assert.match(criar.error, /desativada/);
});

test('histórico de fatos da importação aceita pendente e opções do órgão', () => {
    const meta = { userId: 'u', userName: 'n', agora: '2026-12-07T00:00:00Z' };
    const h = j.historicoDosFatos([
        { data: '2026-03-01', realizacao: 'pendente', origem: 'a' },
        { data: '2026-04-01', realizacao: 'cancelado:reu_falecido', origem: 'b' },
    ], '2026-08-20', [], meta);
    assert.match(h[0].justificativa, /pendente/);
    assert.equal(h[1].to, '', 'opção de comportamento cancelado aponta para "sem data"');
});
