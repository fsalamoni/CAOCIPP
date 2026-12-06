// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarIcs, dobrar } from './ics.js';

test('evento de dia inteiro, com escape e fim no dia seguinte', () => {
    const t = gerarIcs([{ uid: 'pe-1-d', dia: '2026-12-31', titulo: 'Prazo; recurso, PJ', descricao: 'linha 1\nlinha 2' }], { nome: 'Órgão', agora: new Date('2026-12-06T10:00:00Z') });
    assert.ok(t.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(t.endsWith('END:VCALENDAR\r\n'));
    assert.match(t, /DTSTART;VALUE=DATE:20261231\r\n/);
    assert.match(t, /DTEND;VALUE=DATE:20270101\r\n/, 'vira o ano');
    assert.match(t, /SUMMARY:Prazo\\; recurso\\, PJ\r\n/);
    assert.match(t, /DESCRIPTION:linha 1\\nlinha 2\r\n/);
    assert.match(t, /DTSTAMP:20261206T100000Z\r\n/);
    assert.equal(gerarIcs([{ uid: 'x', dia: '31/12/2026', titulo: 'x' }]).includes('VEVENT'), false, 'data inválida fica de fora');
});

test('linha longa dobra em até 75 bytes, também com acento', () => {
    const l = `SUMMARY:${'ação '.repeat(40)}`;
    const partes = dobrar(l).split('\r\n');
    assert.ok(partes.length > 1);
    for (const p of partes) assert.ok(new TextEncoder().encode(p).length <= 75);
    assert.equal(partes.map((p, i) => (i ? p.slice(1) : p)).join(''), l);
});
