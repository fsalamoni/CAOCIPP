// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getOrganizationTabs, destinoLaboratorio, orgTabUrl, isTabVisible, abaAtiva, vistaLembrada, vistaEscolhida, lembrarVista, PROCESSO_ELETRONICO_TAB, resolveBuiltinModules, BUILTIN_MODULE_META, paginaPEVisivel } from './organizationModules.js';

const chaves = (org, opts) => getOrganizationTabs(org, opts).map((t) => t.key);

test('Assistente e Acervo: páginas próprias, só com a chave geral e a parte ligada; Laboratório não aparece', () => {
    const tudo = { laboratorio: { ativo: true, assistente: { ativo: true }, acervo: { ativo: true } } };
    assert.deepEqual(chaves({}, { laboratorioOn: true }).filter((k) => ['assistente', 'acervo', 'laboratorio'].includes(k)), [], 'legado não ganha IA');
    assert.equal(chaves(tudo, { laboratorioOn: false }).includes('assistente'), false, 'chave geral desligada');
    assert.equal(chaves({ laboratorio: { ativo: false, assistente: { ativo: true } } }, { laboratorioOn: true }).includes('assistente'), false, 'Laboratório desligado');
    const abas = getOrganizationTabs(tudo, { laboratorioOn: true, nomeAssistente: 'Lia', nomeAcervo: 'Biblioteca' });
    assert.equal(abas.find((t) => t.key === 'assistente')?.label, 'Lia', 'o menu leva o nome do assistente');
    assert.ok(abas.find((t) => t.key === 'assistente').permissoes.includes('laboratorio_usar'));
    assert.equal(abas.find((t) => t.key === 'acervo')?.label, 'Biblioteca');
    assert.ok(!abas.some((t) => t.key === 'laboratorio'));
    assert.equal(abas.at(-1).key, 'admin');
    const soAcervo = { laboratorio: { ativo: true, acervo: { ativo: true } } };
    assert.deepEqual(chaves(soAcervo, { laboratorioOn: true }).filter((k) => ['assistente', 'acervo'].includes(k)), ['acervo']);
});

test('link antigo ?tab=laboratorio vai ao Assistente ou ao Acervo', () => {
    const tudo = { laboratorio: { ativo: true, assistente: { ativo: true }, acervo: { ativo: true } } };
    assert.equal(destinoLaboratorio(tudo, 'acervo'), 'acervo');
    assert.equal(destinoLaboratorio(tudo, null), 'assistente');
    assert.equal(destinoLaboratorio(tudo, 'automacao'), 'assistente');
    assert.equal(destinoLaboratorio({ laboratorio: { ativo: true, acervo: { ativo: true } } }, null), 'acervo');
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
        assert.ok(k.includes('fluxo-recursal') && !k.includes('fluxo-recursal-painel'), 'uma entrada só, com Lista e Quadro');
    }
    // A ordem gravada em moduleConfig vale (com páginas personalizadas ligadas).
    const k = chaves({ ...ligado, moduleConfig: { processes: { enabled: true, order: 1 }, fluxo_recursal: { enabled: true, order: 0 } } }, { customEntitiesOn: true });
    assert.ok(k.indexOf('fluxo-recursal') < k.indexOf('processes'));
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

test('uma entrada por assunto: Lista e Quadro na mesma aba, a última vista lembrada', () => {
    const org = { secretariaConfig: { enabled: true }, fluxoRecursal: { ativo: true } };
    const abas = getOrganizationTabs(org, { parceriasOn: true });
    const k = abas.map((t) => t.key);
    for (const fora of ['kanban', 'kanban-expedientes', 'kanban-parcerias', 'summary', 'fluxo-recursal-painel']) assert.ok(!k.includes(fora), `${fora} não tem entrada própria`);
    const consultas = abas.find((t) => t.key === 'processes');
    assert.deepEqual(consultas.vistas.map((v) => v.rotulo), ['Lista', 'Quadro']);
    assert.ok(abaAtiva(consultas, 'kanban') && abaAtiva(consultas, 'processes') && !abaAtiva(consultas, 'expedientes'));
    // O quadro continua um endereço válido (não volta ao início).
    assert.ok(isTabVisible('kanban', org) && isTabVisible('fluxo-recursal-painel', org) && isTabVisible('summary', org));
    // Resumos ficam dentro de Informações Gerais, sem lembrar (o menu sempre abre a visão geral).
    const info = abas.find((t) => t.key === 'info');
    assert.deepEqual(info.vistas.map((v) => v.key), ['info', 'summary']);
    assert.equal(info.lembrar, false);
    // Sem armazenamento: abre na primeira vista. Com armazenamento: na última escolhida.
    assert.equal(orgTabUrl(consultas, 'o1'), '/Organization?id=o1&tab=processes');
    const mem = new Map();
    globalThis.localStorage = { getItem: (x) => mem.get(x) ?? null, setItem: (x, v) => mem.set(x, v) };
    try {
        assert.equal(vistaEscolhida(consultas), null, 'sem escolha, a página do órgão não troca a vista do link');
        lembrarVista(consultas, 'kanban');
        assert.equal(vistaEscolhida(consultas), 'kanban');
        assert.equal(orgTabUrl(consultas, 'o1'), '/Organization?id=o1&tab=kanban');
        lembrarVista(consultas, 'qualquer');
        assert.equal(vistaLembrada(consultas), 'kanban', 'vista desconhecida não é gravada');
        lembrarVista(info, 'summary');
        assert.equal(vistaEscolhida(info), null, 'Informações Gerais não lembra a vista');
        assert.equal(orgTabUrl(info, 'o1'), '/Organization?id=o1&tab=info');
    } finally { delete globalThis.localStorage; }
    // Com Resumos desligados em Páginas e módulos, Informações Gerais não tem vistas.
    const semResumo = getOrganizationTabs({ moduleConfig: { summary: { enabled: false } } }, { customEntitiesOn: true });
    assert.equal(semResumo.find((t) => t.key === 'info').vistas, undefined);
});
