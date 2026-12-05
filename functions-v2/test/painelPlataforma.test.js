// Painel da plataforma (Visão geral do super-admin). Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const { resumirOrgaos, resumirOcorrencias } = require('../lib/platform/overview');

const agora = Date.parse('2026-12-05T12:00:00Z');
const ts = (iso) => ({ toMillis: () => Date.parse(iso) });

test('órgãos: legado sem moduleConfig conta os módulos comuns; PE suspenso não conta; Fluxo Recursal exige PE', () => {
    const r = resumirOrgaos([
        { id: 'a', data: { name: 'Antigo', created_at: ts('2025-01-01'), stats: { active_processes: 5, processes_count: 50 } } },
        { id: 'b', data: { name: 'Novo', created_at: ts('2026-11-20'), moduleConfig: { processes: { enabled: true } }, secretariaConfig: { enabled: true }, fluxoRecursal: { ativo: true }, laboratorio: { ativo: true }, stats: { active_processes: 9 } } },
        { id: 'c', data: { name: 'Suspenso', platform_suspension: { ativa: true }, secretariaConfig: { enabled: true, suspensa_plataforma: true }, fluxoRecursal: { ativo: true }, stats: { active_processes: 99 } } },
    ], agora);
    assert.equal(r.total, 3);
    assert.equal(r.suspensos, 1);
    assert.equal(r.novos30, 1);
    assert.equal(r.modulos.consultas, 3, 'a e c sem moduleConfig, b ligado');
    assert.equal(r.modulos.expedientes, 2, 'b tem moduleConfig sem expedientes');
    assert.equal(r.modulos.processo_eletronico, 1);
    assert.equal(r.modulos.fluxo_recursal, 1);
    assert.equal(r.modulos.laboratorio, 1);
    assert.deepEqual(r.maisAtivos.map((o) => o.id), ['b', 'a'], 'suspenso fica fora; ordem por processos ativos');
});

test('ocorrências: conta por gravidade e põe as críticas primeiro', () => {
    const r = resumirOcorrencias([
        { id: '1', data: { titulo: 'Custo', gravidade: 'media', status: 'aberta', ultima_em: ts('2026-12-05T10:00:00Z') } },
        { id: '2', data: { titulo: 'Rotina', gravidade: 'critica', status: 'reconhecida', ultima_em: ts('2026-12-01T10:00:00Z') } },
        { id: '3', data: { titulo: 'Sem gravidade' } },
    ]);
    assert.equal(r.abertas, 3);
    assert.deepEqual(r.porGravidade, { critica: 1, alta: 0, media: 2, baixa: 0 });
    assert.equal(r.principais[0].id, '2');
    assert.equal(r.principais[1].id, '1', 'entre as médias, a mais recente antes');
});
