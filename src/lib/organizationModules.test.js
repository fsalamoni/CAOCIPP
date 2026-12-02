// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getOrganizationTabs, orgTabUrl, PROCESSO_ELETRONICO_TAB, resolveBuiltinModules, BUILTIN_MODULE_META, paginaPEVisivel } from './organizationModules.js';

const chaves = (org, opts) => getOrganizationTabs(org, opts).map((t) => t.key);

test('Laboratório: só com a chave geral e o órgão ligado; órgão antigo sem moduleConfig fica sem', () => {
    assert.equal(chaves({}, { laboratorioOn: true }).includes('laboratorio'), false, 'legado não ganha IA');
    assert.equal(chaves({ laboratorio: { ativo: true } }, { laboratorioOn: false }).includes('laboratorio'), false, 'chave geral desligada');
    const abas = getOrganizationTabs({ laboratorio: { ativo: true } }, { laboratorioOn: true, nomeLaboratorio: 'Lab IA' });
    assert.equal(abas.find((t) => t.key === 'laboratorio')?.label, 'Lab IA', 'nome vem da plataforma');
    assert.equal(abas.at(-1).key, 'admin');
});

test('Processo Eletrônico entra nas abas do órgão só quando o módulo está ligado', () => {
    assert.ok(!chaves({}).includes(PROCESSO_ELETRONICO_TAB));
    assert.ok(!chaves({ secretariaConfig: { enabled: false } }).includes(PROCESSO_ELETRONICO_TAB));
    const ligado = chaves({ secretariaConfig: { enabled: true } });
    assert.ok(ligado.includes(PROCESSO_ELETRONICO_TAB));
    // Fica antes do Painel Administrativo, que segue sendo a última.
    assert.equal(ligado.at(-1), 'admin');
    assert.equal(ligado.at(-2), PROCESSO_ELETRONICO_TAB);
    // Independe do moduleConfig e da flag de páginas personalizadas.
    assert.ok(chaves({ secretariaConfig: { enabled: true }, moduleConfig: {} }, { customEntitiesOn: true }).includes(PROCESSO_ELETRONICO_TAB));
});

test('orgTabUrl leva o Processo Eletrônico à página própria e as demais a /Organization', () => {
    const [pe] = getOrganizationTabs({ secretariaConfig: { enabled: true } }).filter((t) => t.key === PROCESSO_ELETRONICO_TAB);
    assert.equal(orgTabUrl(pe, 'o1'), '/ProcessoEletronico?org=o1');
    assert.equal(orgTabUrl({ key: 'kanban' }, 'o1'), '/Organization?id=o1&tab=kanban');
});

test('Fluxo Recursal está em Páginas e módulos de todo órgão, desligado até o admin ligar', () => {
    assert.ok(BUILTIN_MODULE_META.some((m) => m.key === 'fluxo_recursal'));
    // Legado (sem moduleConfig) não liga sozinho.
    assert.equal(resolveBuiltinModules({}).fluxo_recursal, false);
    assert.equal(resolveBuiltinModules({ moduleConfig: { fluxo_recursal: { enabled: true } } }).fluxo_recursal, false);
    const ligado = { secretariaConfig: { enabled: true }, fluxoRecursal: { ativo: true } };
    assert.equal(resolveBuiltinModules(ligado).fluxo_recursal, true);
    assert.equal(resolveBuiltinModules({ fluxoRecursal: { ativo: true } }).fluxo_recursal, false, 'exige o PE');
    for (const ce of [false, true]) {
        const k = chaves({ ...ligado, moduleConfig: {} }, { customEntitiesOn: ce });
        assert.ok(k.includes('fluxo-recursal-painel') && k.includes('fluxo-recursal'));
    }
    // A ordem gravada em moduleConfig vale (com páginas personalizadas ligadas).
    const k = chaves({ ...ligado, moduleConfig: { processes: { enabled: true, order: 1 }, fluxo_recursal: { enabled: true, order: 0 } } }, { customEntitiesOn: true });
    assert.ok(k.indexOf('fluxo-recursal-painel') < k.indexOf('kanban'));
});

test('calendário aparece só com o Processo Eletrônico ativo (sem Consultas/Expedientes/Parcerias)', () => {
    const org = { moduleConfig: {}, secretariaConfig: { enabled: true } };
    const tem = (o, on = true) => getOrganizationTabs(o, { customEntitiesOn: true, deadlineCalendarOn: on }).some((t) => t.key === 'calendar');
    assert.equal(tem(org), true);
    assert.equal(tem({ moduleConfig: {} }), false);
    assert.equal(tem(org, false), false);
    assert.equal(tem({ moduleConfig: {}, secretariaConfig: { enabled: true, suspensa_plataforma: true } }), false);
});

test('página do Processo Eletrônico: o admin a esconde em Páginas e módulos sem desligar o Fluxo Recursal', () => {
    const fr = { ativo: true, tipos: ['t1'], modo: 'painel' };
    // Só o Fluxo Recursal: motor ligado, página escondida; as abas do Fluxo aparecem.
    const soFluxo = chaves({ secretariaConfig: { enabled: true }, moduleConfig: { processo_eletronico: { enabled: false } }, fluxoRecursal: fr });
    assert.ok(!soFluxo.includes(PROCESSO_ELETRONICO_TAB));
    assert.ok(soFluxo.includes('fluxo-recursal'));
    // Os dois: página e Fluxo.
    const ambos = chaves({ secretariaConfig: { enabled: true }, moduleConfig: { processo_eletronico: { enabled: true } }, fluxoRecursal: fr });
    assert.ok(ambos.includes(PROCESSO_ELETRONICO_TAB) && ambos.includes('fluxo-recursal'));
    // Só o PE: sem Fluxo.
    const soPE = chaves({ secretariaConfig: { enabled: true }, moduleConfig: {} });
    assert.ok(soPE.includes(PROCESSO_ELETRONICO_TAB) && !soPE.includes('fluxo-recursal'));
    assert.equal(paginaPEVisivel({ secretariaConfig: { enabled: false }, moduleConfig: { processo_eletronico: { enabled: true } } }), false);
});
