// npm run test:lib
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_GROUPS, ADMIN_SECTIONS, resolveAdminSections, searchAdminSections, oQueFaltaConfigurar } from './adminSections.js';
import { ORG_PERMISSION_KEYS, ORG_PERMISSIONS, ORG_PERMISSION_GROUPS } from '../constants/orgPermissions.js';
import { getOrganizationTabs, getModuleOrder } from './organizationModules.js';

const TODAS = {
    customEntities: true, jurimetria: true, panorama: true, stageTime: true, goals: true,
    escalation: true, reports: true, accessLog: true, retention: true, webhooks: true, laboratorio: true,
};
const chaves = (args) => resolveAdminSections(args).map((s) => s.key);

test('toda seção pertence a um grupo conhecido e toda permissão usada existe', () => {
    const grupos = ADMIN_GROUPS.map((g) => g.key);
    for (const s of ADMIN_SECTIONS) {
        assert.ok(grupos.includes(s.group), s.key);
        if (s.permission) assert.ok(ORG_PERMISSION_KEYS.includes(s.permission), s.key);
    }
    const gruposPerm = ORG_PERMISSION_GROUPS.map((g) => g.key);
    for (const p of ORG_PERMISSIONS) assert.ok(gruposPerm.includes(p.group), p.key);
});

test('criador vê tudo; quem não tem atribuição não vê nada', () => {
    assert.equal(chaves({ membership: { role: 'creator' }, organization: {}, flags: TODAS }).length, ADMIN_SECTIONS.filter((s) => !s.gestor).length);
    assert.deepEqual(chaves({ membership: { role: 'member' }, organization: {}, flags: TODAS }), []);
    assert.deepEqual(chaves({ membership: null, organization: {}, flags: TODAS }), []);
});

test('membro delegado vê só as áreas liberadas e nunca as exclusivas do criador', () => {
    const membership = { role: 'member', permissions: { configure_automation: true, manage_matters: true } };
    assert.deepEqual(chaves({ membership, organization: {}, flags: TODAS }), ['matters', 'stagetime', 'automation']);
    const tudo = { role: 'member', permissions: Object.fromEntries(ORG_PERMISSION_KEYS.map((k) => [k, true])) };
    const vistas = chaves({ membership: tudo, organization: {}, flags: TODAS });
    for (const exclusiva of ['members', 'permissions', 'security', 'webhooks', 'danger']) assert.ok(!vistas.includes(exclusiva), exclusiva);
});

test('Assistente, Acervo, Qualidade e Automações: cada um com a sua atribuição; configure_laboratorio abre todos', () => {
    const com = (permissions, flags = TODAS) => chaves({ membership: { role: 'member', permissions }, organization: {}, flags });
    assert.ok(!ADMIN_SECTIONS.some((s) => s.key === 'laboratorio'), 'a seção Laboratório saiu do Painel');
    assert.deepEqual(com({ configure_laboratorio: true }), ['automacoes_assistente', 'computadores', 'sim', 'ia', 'assistente', 'acervo', 'qualidade_ia']);
    assert.deepEqual(com({ configure_assistente: true }), ['automacoes_assistente', 'assistente', 'qualidade_ia']);
    assert.deepEqual(com({ configure_acervo: true }), ['acervo']);
    assert.deepEqual(com({ configure_laboratorio: true }, { ...TODAS, laboratorio: false }), ['sim']);
    assert.deepEqual(com({ laboratorio_usar: true, acervo_enviar: true, acervo_curar: true, laboratorio_scripts: true }), []);
    assert.equal(ADMIN_SECTIONS.find((s) => s.key === 'automacoes_assistente').group, 'regras');
    for (const k of ['assistente', 'acervo', 'qualidade_ia']) assert.equal(ADMIN_SECTIONS.find((s) => s.key === k).group, 'ia');
});

test('Inteligência artificial: seção própria com configure_ia (ou configure_laboratorio), pede a flag do Laboratório', () => {
    const com = (permissions, flags = TODAS) => chaves({ membership: { role: 'member', permissions }, organization: {}, flags });
    assert.deepEqual(com({ configure_ia: true }), ['ia']);
    assert.deepEqual(com({ configure_ia: true }, { ...TODAS, laboratorio: false }), []);
});

test('Computadores do órgão: fora do Laboratório, com a flag do Laboratório ou a das automações do tribunal', () => {
    const com = (permissions, flags) => chaves({ membership: { role: 'member', permissions }, organization: {}, flags });
    assert.deepEqual(com({ configure_integracoes: true }, TODAS), ['computadores', 'sim']);
    // Só a Jurimetria lê o eproc: a seção aparece sem o Laboratório liberado na plataforma.
    assert.deepEqual(com({ configure_integracoes: true }, { automacoesTribunal: true }), ['computadores', 'sim']);
    assert.deepEqual(com({ configure_integracoes: true }, { webhooks: true }), ['sim']);
    assert.deepEqual(com({ configure_laboratorio: true }, { automacoesTribunal: true }), ['computadores', 'sim']);
});

test('Entrada do SIM: sem flag global (Consultas e Expedientes são do núcleo), com configure_integracoes ou configure_laboratorio', () => {
    const com = (permissions) => chaves({ membership: { role: 'member', permissions }, organization: {}, flags: {} });
    assert.deepEqual(com({ configure_integracoes: true }), ['sim']);
    assert.deepEqual(com({ configure_laboratorio: true }), ['sim']);
    assert.deepEqual(com({ manage_matters: true }), ['matters']);
    assert.equal(ADMIN_SECTIONS.find((s) => s.key === 'sim').group, 'integracoes');
});

test('estrutura e equipes: abre com manage_structure ou com configure_secretaria', () => {
    const com = (permissions) => chaves({ membership: { role: 'member', permissions }, organization: {}, flags: TODAS });
    assert.deepEqual(com({ manage_structure: true }), ['estrutura']);
    // O Fluxo Recursal usa o rito do PE: mesma permissão.
    assert.deepEqual(com({ configure_secretaria: true }), ['estrutura', 'secretaria', 'fluxo_recursal']);
    for (const s of ADMIN_SECTIONS) for (const k of s.alsoPermissions || []) assert.ok(ORG_PERMISSION_KEYS.includes(k), s.key);
});

test('flag global desligada esconde a seção; módulo desligado só marca moduleOff', () => {
    const criador = { role: 'creator' };
    const semFlags = chaves({ membership: criador, organization: {}, flags: {} });
    for (const k of ['modules', 'jurimetria', 'panorama', 'stagetime', 'automation', 'security', 'computadores', 'webhooks', 'ia']) assert.ok(!semFlags.includes(k), k);
    assert.ok(chaves({ membership: criador, organization: {}, flags: { reports: true } }).includes('automation'));

    const org = { moduleConfig: { processes: { enabled: true }, expedientes: { enabled: false } } };
    const por = Object.fromEntries(resolveAdminSections({ membership: criador, organization: org, flags: TODAS }).map((s) => [s.key, s]));
    assert.equal(por.matters.moduleOff, false);
    assert.equal(por.expedientes.moduleOff, true);
    assert.equal(por.jurimetria.moduleOff, true);
    // Órgão legado (sem moduleConfig) e flag de páginas desligada: nada desligado.
    assert.ok(resolveAdminSections({ membership: criador, organization: {}, flags: TODAS }).every((s) => !s.moduleOff));
    assert.ok(resolveAdminSections({ membership: criador, organization: org, flags: { ...TODAS, customEntities: false } }).every((s) => !s.moduleOff));
});

test('busca ignora acento e caixa e olha palavras-chave', () => {
    const todas = resolveAdminSections({ membership: { role: 'creator' }, organization: {}, flags: TODAS });
    assert.deepEqual(searchAdminSections(todas, 'CONVITE').map((s) => s.key), ['members']);
    assert.ok(searchAdminSections(todas, 'materias').some((s) => s.key === 'matters'));
    assert.deepEqual(searchAdminSections(todas, 'xyzzy'), []);
    assert.equal(searchAdminSections(todas, '  ').length, todas.length);
});

test('ordem dos módulos: padrão sem config, e moduleConfig.order reordena as abas', () => {
    assert.deepEqual(getModuleOrder({}), ['processes', 'expedientes', 'parcerias', 'jurimetria', 'panorama', 'summary', 'calendar', 'fluxo_recursal']);
    const org = { moduleConfig: {
        processes: { enabled: true, order: 1 }, expedientes: { enabled: true, order: 0 }, summary: { enabled: true },
    } };
    assert.deepEqual(getModuleOrder(org).slice(0, 2), ['expedientes', 'processes']);
    const abas = getOrganizationTabs(org, { customEntitiesOn: true }).map((t) => t.key);
    // Uma entrada por assunto: Quadro e Resumos são vistas da entrada, não abas próprias.
    assert.deepEqual(abas, ['info', 'expedientes', 'processes', 'admin']);
    // Com a flag de páginas personalizadas desligada, a ordem gravada é ignorada.
    assert.deepEqual(getOrganizationTabs(org).map((t) => t.key).slice(0, 3), ['info', 'processes', 'expedientes']);
});

test('gestor de unidade: sem atribuição vê só Minhas unidades; com atribuição, soma a seção', () => {
    assert.deepEqual(chaves({ membership: { role: 'member' }, organization: {}, flags: TODAS, gestor: true }), ['minhas_unidades']);
    const membership = { role: 'member', permissions: { manage_matters: true } };
    assert.deepEqual(chaves({ membership, organization: {}, flags: TODAS, gestor: true }), ['minhas_unidades', 'matters']);
    assert.ok(chaves({ membership: { role: 'creator' }, organization: {}, flags: TODAS, gestor: true }).includes('minhas_unidades'));
});

test('o que falta configurar: só nas seções que a pessoa abre, com o primeiro passo de cada assunto', () => {
    const sections = resolveAdminSections({ membership: { role: 'creator' }, organization: {}, flags: TODAS });
    const organization = { secretariaConfig: { enabled: true }, laboratorio: { ativo: true } };
    const falta = oQueFaltaConfigurar({
        sections, organization, ativos: 1,
        peEstado: { unidades: [] },
        labEstado: { ia_ativa: false },
        basesPanorama: 0,
    });
    assert.deepEqual(falta.map((f) => f.id), ['equipe', 'pe', 'ia', 'panorama']);
    assert.equal(falta.find((f) => f.id === 'pe').secao, 'estrutura');
    assert.equal(falta.find((f) => f.id === 'ia').secao, 'ia');
    // Dado ainda carregando (null) não vira pendência; quem não abre a seção não vê o item.
    assert.deepEqual(oQueFaltaConfigurar({ sections, organization, ativos: 3 }).map((f) => f.id), []);
    const so = sections.filter((s) => s.key === 'panorama');
    assert.deepEqual(oQueFaltaConfigurar({ sections: so, organization, ativos: 1, basesPanorama: 0 }).map((f) => f.id), ['panorama']);
});

test('o que falta configurar: assistente ligado sem ninguém decidir quem usa (6.91)', () => {
    const sections = resolveAdminSections({ membership: { role: 'creator' }, organization: {}, flags: TODAS });
    const organization = { laboratorio: { ativo: true, assistente: { ativo: true } } };
    const pronto = { ia_ativa: true, ia: { provedores: 1, modelos: 1, orcamento: true, assistente_pronto: true }, laboratorio: organization.laboratorio };
    const lista = (extra, ativos = 3) => oQueFaltaConfigurar({ sections, organization, ativos, labEstado: { ...pronto, ...extra } });
    assert.deepEqual(lista({ acesso_definido: false }).map((f) => f.id), ['assistente_acesso']);
    assert.equal(lista({ acesso_definido: false })[0].aba, 'acesso');
    assert.deepEqual(lista({ acesso_definido: true }).map((f) => f.id), []);
    // Sozinho no órgão: nada a liberar (o item da equipe vem antes).
    assert.deepEqual(lista({ acesso_definido: false }, 1).map((f) => f.id), ['equipe']);
});
