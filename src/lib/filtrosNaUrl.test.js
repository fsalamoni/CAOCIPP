// Rodar: npm run test:lib
import test from 'node:test';
import assert from 'node:assert/strict';
import { paraParams, deParams } from './filtrosNaUrl.js';

const padrao = { search: '', statusFilter: 'all', isAniversarianteFilter: false, dateFilters: { entry: { start: '', end: '' } } };

test('só o que difere do padrão vai ao endereço', () => {
    assert.deepEqual(paraParams(padrao, padrao), []);
    const atual = { ...padrao, statusFilter: 'Pendente', isAniversarianteFilter: true, dateFilters: { entry: { start: '2026-01-01', end: '' } } };
    assert.deepEqual(paraParams(atual, padrao), [
        ['f.statusFilter', 'Pendente'],
        ['f.isAniversarianteFilter', 'true'],
        ['f.dateFilters.entry.start', '2026-01-01'],
    ]);
});

test('ida e volta pelo endereço', () => {
    const atual = { ...padrao, search: 'merenda escolar', dateFilters: { entry: { start: '', end: '2026-12-31' } }, isAniversarianteFilter: true };
    const params = new URLSearchParams([['id', 'org1'], ['tab', 'processes'], ...paraParams(atual, padrao)]);
    assert.deepEqual(deParams(new URLSearchParams(params.toString()), padrao), atual);
});

test('endereço sem filtro, ou com chave desconhecida', () => {
    assert.equal(deParams(new URLSearchParams('id=org1&tab=processes'), padrao), null);
    const f = deParams(new URLSearchParams('f.naoExiste=1&f.dateFilters.x.start=2&f.dateFilters=3&f.statusFilter=Arquivado'), padrao);
    assert.deepEqual(f, { ...padrao, statusFilter: 'Arquivado' });
    assert.deepEqual(padrao.dateFilters.entry, { start: '', end: '' }, 'o padrão não muda');
});
