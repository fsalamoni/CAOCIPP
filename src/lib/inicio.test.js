// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    isoDe, diasUteis, itensConsultas, itensExpedientes, itensParcerias, itensPE, ordenarFila,
    resumoDaFila, filtrarFila, agenda, quando, registrarUso, maisUsados,
} from './inicio.js';

const org = { id: 'o1', name: 'Órgão' };
const hoje = '2026-12-07'; // segunda-feira
const ctx = { org, hoje, uid: 'eu' };

test('isoDe aceita Timestamp, ISO e DD/MM/AAAA; inválido vira null', () => {
    assert.equal(isoDe('2026-12-01T10:00:00Z'), '2026-12-01');
    assert.equal(isoDe('05/12/2026'), '2026-12-05');
    assert.equal(isoDe({ seconds: Date.parse('2026-12-03T15:00:00Z') / 1000 }), '2026-12-03');
    assert.equal(isoDe('ontem'), null);
    assert.equal(isoDe(null), null);
});

test('diasUteis pula sábado e domingo', () => {
    assert.equal(diasUteis('2026-12-04', '2026-12-07'), 1, 'sexta até segunda: um dia útil');
    assert.equal(diasUteis('2026-11-30', '2026-12-07'), 5);
});

test('Consultas: arquivada sai; urgente sobe; em revisão do assessor só aguarda; decisor e secretaria veem as do órgão', () => {
    const itens = itensConsultas({
        minhas: [
            { id: 'a', status: 'Na pasta' },
            { id: 'b', status: 'Em elaboração', urgency_request: 'Sim', process_number: '1' },
            { id: 'c', status: 'Em revisão' },
            { id: 'd', status: 'Pendente', entry_date: '2026-11-01' },
        ],
        revisao: [{ id: 'r', status: 'Em revisão' }],
        distribuir: [{ id: 'x', status: 'Pendente' }, { id: 'y', status: 'Pendente', responsible_user_id: 'outro' }],
    }, { ...ctx, metaDias: 10 });
    const por = Object.fromEntries(itens.map((i) => [i.id, i]));
    assert.equal(por.a, undefined);
    assert.equal(por.b.motivo, 'urgente');
    assert.equal(por.c.motivo, 'aguardando');
    assert.equal(por.d.motivo, 'comigo');
    assert.ok(por.d.selos.some((s) => s.includes('meta')), 'passou da meta do órgão');
    assert.equal(por.r.motivo, 'revisar');
    assert.equal(por.x.motivo, 'distribuir');
    assert.equal(por.y, undefined, 'já tem responsável: não é para distribuir');
});

test('Expedientes: só os abertos da pessoa', () => {
    const itens = itensExpedientes([{ id: 'e1', status: 'Na pasta' }, { id: 'e2', status: 'Pendente', expediente_number: 'E-2' }], ctx);
    assert.deepEqual(itens.map((i) => [i.id, i.motivo, i.numero]), [['e2', 'comigo', 'E-2']]);
});

test('Parcerias: data perto entra, longe ou extinta fica fora, passada há pouco é vencida', () => {
    const itens = itensParcerias([
        { id: 'p1', renewal_notice_date: '2026-12-20', end_date: '2027-06-01' },
        { id: 'p2', end_date: '2027-12-01' },
        { id: 'p3', end_date: '2026-12-01' },
        { id: 'p4', end_date: '2026-12-10', extinguished: true },
        { id: 'p5', end_date: '2026-09-01' },
    ], ctx);
    const por = Object.fromEntries(itens.map((i) => [i.id, i]));
    assert.equal(por.p1.motivo, 'vence');
    assert.equal(por.p1.prazoRotulo, 'Aviso de renovação');
    assert.equal(por.p2, undefined);
    assert.equal(por.p3.motivo, 'vencido');
    assert.equal(por.p4, undefined);
    assert.equal(por.p5, undefined, 'passou há mais de 30 dias');
});

test('Processo eletrônico: vencido à frente; assinatura, pendência, comigo; com outro responsável fica fora', () => {
    const base = { status: 'em_tramitacao' };
    const itens = itensPE([
        { ...base, id: 'v', proximo_vencimento: '2026-12-01', responsavel_uid: 'eu' },
        { ...base, id: 's', assinaturas_pendentes: [{ uid: 'eu', titulo: 'Despacho' }], responsavel_uid: 'outro' },
        { ...base, id: 'p', pendencias_abertas: 2, responsavel_uid: 'outro' },
        { ...base, id: 'c', responsavel_uid: 'eu' },
        { ...base, id: 'o', responsavel_uid: 'outro' },
        { ...base, id: 'n' },
        { id: 'arq', status: 'arquivado', responsavel_uid: 'eu' },
    ], ctx);
    const por = Object.fromEntries(itens.map((i) => [i.id, i]));
    assert.equal(por.v.motivo, 'vencido');
    assert.ok(por.v.selos.includes('Com você'));
    assert.equal(por.s.motivo, 'assinar');
    assert.deepEqual(por.s.assinar, ['Despacho']);
    assert.equal(por.p.motivo, 'pendencia');
    assert.equal(por.c.motivo, 'comigo');
    assert.equal(por.o, undefined);
    assert.equal(por.n.motivo, 'semdono');
    assert.equal(por.arq, undefined);
});

test('Fila: um item por chave (fica o motivo mais forte), ordem por motivo e prazo; resumo e agenda', () => {
    const fila = ordenarFila([
        { chave: 'k1', motivo: 'comigo', selos: [], prazo: null },
        { chave: 'k1', motivo: 'revisar', selos: [], prazo: null },
        { chave: 'k2', motivo: 'vence', selos: ['Urgente'], prazo: '2026-12-09' },
        { chave: 'k3', motivo: 'vencido', selos: [], prazo: '2026-12-02' },
        { chave: 'k4', motivo: 'vence', selos: [], prazo: '2026-12-08' },
        { chave: 'k5', motivo: 'aguardando', selos: [], prazo: null },
    ]);
    assert.deepEqual(fila.map((i) => i.chave), ['k3', 'k1', 'k4', 'k2', 'k5']);
    assert.equal(fila[1].motivo, 'revisar');
    assert.deepEqual(resumoDaFila(fila, hoje), { vencidos: 1, vencem7: 2, urgentes: 1, decidir: 1, total: 4, aguardando: 1 });
    for (const f of ['vencidos', 'vencem7', 'urgentes', 'decidir', 'total']) {
        assert.equal(filtrarFila(fila, f, hoje).length, resumoDaFila(fila, hoje)[f], `filtro ${f} bate com o número do resumo`);
    }
    assert.equal(filtrarFila(fila, 'todos', hoje).length, 5);
    assert.deepEqual(agenda(fila, hoje).map((g) => [g.data, g.itens.length]), [['vencidos', 1], ['2026-12-08', 1], ['2026-12-09', 1]]);
    assert.equal(quando('2026-12-08', hoje), 'amanhã');
    assert.equal(quando('2026-12-04', hoje), 'há 3 dias');
});

test('Mais usados: conta por pessoa e órgão; sem uso, vale a ordem do órgão', () => {
    const dados = {};
    const storage = { getItem: (k) => dados[k] ?? null, setItem: (k, v) => { dados[k] = v; } };
    const tabs = [{ key: 'kanban' }, { key: 'processes' }, { key: 'parcerias' }];
    assert.deepEqual(maisUsados('eu', 'o1', tabs, 2, storage).map((x) => x.tab.key), ['kanban', 'processes']);
    registrarUso('eu', 'o1', 'parcerias', storage, 1);
    registrarUso('eu', 'o1', 'parcerias', storage, 2);
    registrarUso('eu', 'o1', 'processes', storage, 3);
    registrarUso('outra', 'o1', 'kanban', storage, 4);
    const top = maisUsados('eu', 'o1', tabs, 3, storage);
    assert.deepEqual(top.map((x) => [x.tab.key, x.usos]), [['parcerias', 2], ['processes', 1], ['kanban', 0]]);
    const quebrado = { getItem: () => '{', setItem: () => { throw new Error('cheio'); } };
    assert.doesNotThrow(() => registrarUso('eu', 'o1', 'x', quebrado));
    assert.equal(maisUsados('eu', 'o1', tabs, 1, quebrado).length, 1);
});
