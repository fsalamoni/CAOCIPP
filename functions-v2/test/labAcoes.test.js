// Laboratório, etapa 11: o assistente age nos módulos (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/shared/labAcoes');
const A = require('../lib/shared/labAssistente');

test('configuração: tudo desligado por padrão; automático nunca em ação irreversível', () => {
    const vazio = L.configAcoesLimpa(null);
    for (const a of L.ACOES) assert.deepEqual(vazio[a.id], { ligada: false, automatico: false, pessoas: [], unidades: [] });
    const c = L.configAcoesLimpa({
        pe_tramitar: { ligada: true, automatico: true, pessoas: ['u1', '../x'] },
        consultas_preencher: { ligada: true, automatico: true, unidades: ['un1'] },
        inventada: { ligada: true },
    });
    assert.equal(c.pe_tramitar.automatico, false);
    assert.deepEqual(c.pe_tramitar.pessoas, ['u1']);
    assert.equal(c.consultas_preencher.automatico, true);
    assert.equal(c.inventada, undefined);
});

test('três chaves: ligada e atribuição por pessoa ou unidade (nem o criador por padrão)', () => {
    const c = L.configAcoesLimpa({ pe_atribuir: { ligada: true, pessoas: ['u1'], unidades: ['gab'] }, pe_urgencia: { ligada: false, pessoas: ['u1'] } });
    assert.equal(L.podeComandar(c, 'pe_atribuir', 'u1', []), null);
    assert.equal(L.podeComandar(c, 'pe_atribuir', 'u2', ['gab']), null);
    assert.match(L.podeComandar(c, 'pe_atribuir', 'u2', ['outra']), /atribuição/);
    assert.match(L.podeComandar(c, 'pe_urgencia', 'u1', []), /não está ligada/);
    assert.match(L.podeComandar(c, 'nada', 'u1', []), /não existe/);
    const minhas = L.acoesDa(c, 'u1', [], { processo_eletronico: true });
    assert.deepEqual(minhas.map((a) => a.id), ['pe_atribuir']);
    assert.deepEqual(L.acoesDa(c, 'u1', [], { processo_eletronico: false }), []);
});

test('argumentos: lote só onde cabe, campos só da lista, datas e sim/não', () => {
    const pre = L.ACAO.get('consultas_preencher');
    const a = L.argsAcao(pre, { registros: ['1/2026', '2/2026', '1/2026'], campos: { 'Data de Arquivamento': '31/12/2026', urgency_request: 'sim', observations: 'ok' } });
    assert.deepEqual(a.registros, ['1/2026', '2/2026']);
    assert.deepEqual(a.campos, { archived_date: '2026-12-31', urgency_request: true, observations: 'ok' });
    assert.throws(() => L.argsAcao(pre, { registro: '1', campos: { process_number: 'x' } }), /não pode ser preenchido/);
    assert.throws(() => L.argsAcao(pre, { registro: '1', campos: { archived_date: 'ontem' } }), /data/);
    assert.throws(() => L.argsAcao(pre, { registro: '1', campos: {} }), /quais campos/);
    assert.throws(() => L.argsAcao(L.ACAO.get('pe_tramitar'), { registros: ['1', '2'], unidade: 'x' }), /um registro por vez/);
    assert.throws(() => L.argsAcao(pre, { registros: Array.from({ length: 31 }, (_, i) => String(i)), campos: { observations: 'x' } }), /Até 30/);
    assert.throws(() => L.argsAcao(L.ACAO.get('pe_urgencia'), { registro: '1' }), /motivo/);
    assert.throws(() => L.argsAcao(L.ACAO.get('pe_minuta'), { registro: '1', titulo: 'T' }), /título e texto/);
});

test('modo, prazo de desfazer, automático e minuta em parágrafos', () => {
    assert.equal(L.modoDe('x'), 'perguntar');
    assert.equal(L.modoDe('planejar'), 'planejar');
    const agora = Date.parse('2026-12-03T12:00:00Z');
    assert.ok(L.podeDesfazer('2026-12-02T13:00:00Z', agora));
    assert.ok(!L.podeDesfazer('2026-12-02T11:00:00Z', agora));
    assert.ok(!L.podeDesfazer(null, agora));
    const c = L.configAcoesLimpa({ consultas_preencher: { ligada: true, automatico: true } });
    assert.ok(L.rodaSozinha(c, 'consultas_preencher', 'automatico'));
    assert.ok(!L.rodaSozinha(c, 'consultas_preencher', 'perguntar'));
    assert.ok(!L.rodaSozinha(c, 'pe_tramitar', 'automatico'));
    assert.deepEqual(L.docDoTexto('Um\n\nDois').content.map((p) => p.content[0].text), ['Um', 'Dois']);
});

test('orquestrador: ação propor e o bloco das ações', () => {
    assert.deepEqual(A.lerAcao('{"acao":"propor","ferramenta":"pe_atribuir","args":{"registros":["1"]}}'),
        { acao: 'propor', ferramenta: 'pe_atribuir', args: { registros: ['1'] } });
    const b = L.blocoAcoes([L.ACAO.get('pe_tramitar')]);
    assert.match(b, /pe_tramitar/);
    assert.match(b, /irreversível/);
    assert.match(b, /Assinar, votar/);
    assert.equal(L.blocoAcoes([]), '');
    assert.match(A.sistemaOrquestrador({ nome: 'Lia', acervo: false, anexos: 0, acoes: b }), /AÇÕES NOS MÓDULOS/);
});
