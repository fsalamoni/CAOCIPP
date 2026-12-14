// ============================================================================
// organizationModules — fonte única de verdade das ABAS/MÓDULOS de um órgão
// ----------------------------------------------------------------------------
// Objetivo (zero quebra):
//   - Com a flag CUSTOM_ENTITIES DESLIGADA, getOrganizationTabs() devolve a
//     lista COMPLETA de abas built-in, na MESMA ordem de hoje. Ou seja, a UI
//     fica idêntica ao comportamento atual.
//   - Com a flag LIGADA, a visibilidade dos módulos built-in (Consultas /
//     Expedientes / Resumos) passa a respeitar organization.moduleConfig.
//
// Retrocompatibilidade do moduleConfig:
//   - Órgão SEM moduleConfig (todos os órgãos existentes hoje) => built-ins
//     LIGADOS por padrão. Nada some.
//   - Órgão COM moduleConfig (apenas órgãos novos criados em modo mínimo, ou
//     órgãos cujo admin já salvou preferências) => respeita os booleanos
//     explícitos; chave ausente é tratada como DESLIGADA.
//
// As abas custom (entityTypes) entram aqui em fases seguintes via customTypes.
// ============================================================================

import {
    Building2,
    LayoutDashboard,
    Search,
    FileText,
    Handshake,
    Sparkles,
    Settings,
    CalendarDays,
    Scale,
    Telescope,
    Gavel,
    Workflow,
    Bot,
    Library,
} from 'lucide-react';

/** Chave da aba do Processo Eletrônico (página própria, fora de /Organization). */
export const PROCESSO_ELETRONICO_TAB = 'processo-eletronico';

/** Abas do Fluxo Recursal (painel e planilha), dentro de /Organization. */
export const FLUXO_RECURSAL_TABS = { painel: 'fluxo-recursal-painel', planilha: 'fluxo-recursal' };

/**
 * Endereço de uma aba do órgão. As abas comuns vivem em /Organization?tab=…;
 * as que têm página própria (`page`, hoje só o Processo Eletrônico) abrem nela.
 */
export function orgTabUrl(tab, orgId) {
    if (tab.page === 'ProcessoEletronico') return `/ProcessoEletronico?org=${orgId}`;
    return `/Organization?id=${orgId}&tab=${vistaLembrada(tab)}`;
}

/**
 * Uma entrada por assunto (docs/FEATURES_REFERENCE.md, seção 3): a aba pode ter `vistas`
 * ([{ key, rotulo }], a primeira é a padrão), que trocam no alto da página. A última vista escolhida
 * fica neste navegador (`lembrar`), e o menu abre nela.
 */
const chaveVista = (tab) => `sigo.vista.${tab.key}`;
/** Vista que a pessoa escolheu por último nesta aba (ou null, se nunca escolheu). */
export function vistaEscolhida(tab) {
    if (!tab?.vistas || tab.lembrar === false) return null;
    try {
        const v = globalThis.localStorage?.getItem(chaveVista(tab));
        if (tab.vistas.some((x) => x.key === v)) return v;
    } catch { /* sem armazenamento */ }
    return null;
}
export function vistaLembrada(tab) {
    return vistaEscolhida(tab) || tab?.key;
}
export function lembrarVista(tab, key) {
    if (!tab?.vistas || tab.lembrar === false || !tab.vistas.some((x) => x.key === key)) return;
    try { globalThis.localStorage?.setItem(chaveVista(tab), key); } catch { /* sem armazenamento */ }
}
/** A aba do menu está ativa na chave pedida (ela mesma ou uma das suas vistas). */
export const abaAtiva = (tab, activeTab) => tab.key === activeTab || !!tab.vistas?.some((v) => v.key === activeTab);
const listaQuadro = (lista, quadro) => [{ key: lista, rotulo: 'Lista' }, { key: quadro, rotulo: 'Quadro' }];

// Chaves de módulo built-in (cada módulo pode gerar 1+ abas).
export const BUILTIN_MODULES = {
    PROCESSES: 'processes',
    EXPEDIENTES: 'expedientes',
    PARCERIAS: 'parcerias',
    JURIMETRIA: 'jurimetria',
    PANORAMA: 'panorama',
    SUMMARY: 'summary',
    CALENDAR: 'calendar',
    FLUXO_RECURSAL: 'fluxo_recursal',
};

// Metadados dos módulos built-in para a UI de administração (liga/desliga).
export const BUILTIN_MODULE_META = [
    {
        key: BUILTIN_MODULES.PROCESSES,
        label: 'Consultas',
        description: 'Painel de Consultas (kanban) + lista de Consultas.',
        icon: Search,
    },
    {
        key: BUILTIN_MODULES.EXPEDIENTES,
        label: 'Expedientes',
        description: 'Painel de Expedientes (kanban) + lista de Expedientes.',
        icon: FileText,
    },
    {
        key: BUILTIN_MODULES.PARCERIAS,
        label: 'Parcerias',
        description: 'Uma entrada com Lista e Quadro (kanban) das Parcerias. Convênio, Termo de Cooperação, Termo de Fomento. Suporta aditivos.',
        icon: Handshake,
    },
    {
        key: BUILTIN_MODULES.JURIMETRIA,
        label: 'Jurimetria',
        description: 'Base de júris do órgão: importação de planilha, cadastro e edição de júris, relatórios estáticos e dinâmicos, exportação em Excel, PDF, Word, Markdown, CSV e JSON.',
        icon: Scale,
    },
    {
        key: BUILTIN_MODULES.PANORAMA,
        label: 'Panorama',
        description: 'Bases analíticas do órgão, com as colunas definidas pela planilha importada — serve a qualquer área de atuação. A plataforma detecta as colunas e propõe o papel de cada uma; a partir daí entrega painel, relatórios, relatórios dinâmicos, prescrição e agrupamento por região.',
        icon: Telescope,
    },
    {
        key: BUILTIN_MODULES.SUMMARY,
        label: 'Resumos Inteligentes',
        description: 'Indicadores e gráficos consolidados do órgão, dentro de Informações Gerais (vista Resumos Inteligentes).',
        icon: Sparkles,
    },
    {
        key: BUILTIN_MODULES.CALENDAR,
        label: 'Calendário de Vencimentos',
        description: 'Prazos de Consultas, Expedientes e Parcerias num calendário. Aparece quando ao menos um desses três módulos estiver ativo.',
        icon: CalendarDays,
    },
    {
        key: BUILTIN_MODULES.FLUXO_RECURSAL,
        label: 'Fluxo Recursal',
        description: 'Painel (kanban) + planilha dos casos recursais. Cada caso é um processo eletrônico: ligar liga o motor do Processo Eletrônico (a página dele aparece ou não, conforme o interruptor abaixo) e, se o órgão ainda não tiver, implanta o rito "Fluxo Recursal" da biblioteca. Colunas, cores, etiquetas e prazo em Painel Administrativo, Fluxo Recursal.',
        icon: Workflow,
    },
];

/**
 * Página do Processo Eletrônico visível na navegação: o motor ligado
 * (secretariaConfig.enabled) e não escondida em Páginas e módulos
 * (moduleConfig.processo_eletronico.enabled === false). Ausente = visível.
 * Espelho de paginaPEVisivel em functions-v2/src/shared/fluxoRecursal.ts.
 */
export const paginaPEVisivel = (organization) => organization?.secretariaConfig?.enabled === true && organization?.moduleConfig?.processo_eletronico?.enabled !== false;

/**
 * Endereço antigo da página do Laboratório (?tab=laboratorio). A página saiu (docs/LABORATORIO.md 6.88):
 * o link leva ao Assistente ou ao Acervo (`destinoLaboratorio`).
 */
export const LABORATORIO_TAB = 'laboratorio';
/** Páginas próprias do Assistente e do Acervo no menu do órgão (docs/LABORATORIO.md 6.88). */
export const ASSISTENTE_TAB = 'assistente';
export const ACERVO_TAB = 'acervo';
/** Quem vê o Assistente no menu: quem conversa, escreve scripts ou o configura. */
export const PERMISSOES_PAGINA_ASSISTENTE = ['laboratorio_usar', 'laboratorio_scripts', 'configure_assistente', 'configure_laboratorio'];

/**
 * A pessoa conversa com o assistente? (docs/LABORATORIO.md 6.92) O servidor responde em laboratorioConfig/estado
 * (`uso_assistente`: 'dono', 'atribuicao', 'todos', 'lotacao', 'bloqueado' ou null), juntando a atribuição
 * "Usar o assistente" e a regra do órgão (todos, lotações). Enquanto o estado não chega, vale a atribuição.
 */
export function usaAssistente(estado, membership) {
    const m = estado?.uso_assistente;
    if (estado && m !== undefined) return !!m && m !== 'bloqueado';
    return membership?.role === 'creator' || membership?.permissions?.laboratorio_usar === true;
}

/**
 * Laboratório ligado no órgão. Ausente = desligado em todo órgão, inclusive os
 * antigos sem moduleConfig: nenhum órgão passa a ter IA sem o aceite do admin.
 * Liga e desliga pelo servidor (laboratorioConfig), com a chave geral da plataforma.
 */
export const laboratorioLigado = (organization) => organization?.laboratorio?.ativo === true;
/** Cada parte ligada pelo admin (Painel › Assistente / Acervo); exige o Laboratório ativo. */
export const assistenteLigado = (organization) => laboratorioLigado(organization) && organization?.laboratorio?.assistente?.ativo === true;
export const acervoLigado = (organization) => laboratorioLigado(organization) && organization?.laboratorio?.acervo?.ativo === true;

/**
 * Para onde vai um link antigo ?tab=laboratorio: &lab=acervo (ou só o acervo ligado) vai ao Acervo;
 * o resto (inclusive ?conversa=) vai ao Assistente. Devolve a chave da aba.
 */
export function destinoLaboratorio(organization, lab) {
    if (lab === 'acervo' && acervoLigado(organization)) return ACERVO_TAB;
    if (!assistenteLigado(organization) && acervoLigado(organization)) return ACERVO_TAB;
    return ASSISTENTE_TAB;
}

/** Fluxo Recursal ligado: exige o Processo Eletrônico ativo (os casos são processos eletrônicos). */
export const fluxoRecursalLigado = (organization) => organization?.secretariaConfig?.enabled === true && organization?.fluxoRecursal?.ativo === true;

/**
 * Resolve quais módulos built-in estão habilitados para um órgão.
 * @param {object} organization
 * @returns {{processes:boolean, expedientes:boolean, summary:boolean}}
 */
export function resolveBuiltinModules(organization) {
    const cfg = organization?.moduleConfig;
    // Legado: sem config => tudo ligado (comportamento atual, nada some).
    if (!cfg || typeof cfg !== 'object') {
        return {
            processes: true, expedientes: true, parcerias: true,
            jurimetria: true, panorama: true, summary: true, calendar: true,
            fluxo_recursal: fluxoRecursalLigado(organization),
        };
    }
    return {
        processes: cfg.processes?.enabled === true,
        expedientes: cfg.expedientes?.enabled === true,
        parcerias: cfg.parcerias?.enabled === true,
        jurimetria: cfg.jurimetria?.enabled === true,
        panorama: cfg.panorama?.enabled === true,
        summary: cfg.summary?.enabled === true,
        // O calendário existia ANTES de poder ser desligado, e nenhum órgão tem
        // a chave `calendar` gravada. Ausente, portanto, significa LIGADO — a
        // regra dos demais (ausente = desligado) faria o calendário sumir de
        // todos os órgãos no dia do deploy. Só um `false` explícito, gravado
        // pelo admin em Páginas e Módulos, o esconde.
        calendar: cfg.calendar?.enabled !== false,
        // O interruptor do Fluxo Recursal grava em organization.fluxoRecursal.ativo
        // (pelo servidor); moduleConfig.fluxo_recursal só guarda a ordem.
        fluxo_recursal: fluxoRecursalLigado(organization),
    };
}

/**
 * Ordem dos módulos built-in para o órgão: a padrão (BUILTIN_MODULE_META),
 * rearranjada pelos `order` gravados em moduleConfig. Sempre devolve TODAS as
 * chaves; módulo sem `order` fica na posição padrão.
 * @param {object} organization
 * @returns {string[]}
 */
export function getModuleOrder(organization) {
    const cfg = organization?.moduleConfig;
    return BUILTIN_MODULE_META
        .map((m, i) => ({ key: m.key, i, order: typeof cfg?.[m.key]?.order === 'number' ? cfg[m.key].order : i }))
        .sort((a, b) => a.order - b.order || a.i - b.i)
        .map((m) => m.key);
}

/**
 * Monta a lista ordenada de abas que devem aparecer para o órgão.
 *
 * @param {object} organization  Documento do órgão (pode conter moduleConfig).
 * @param {object} [opts]
 * @param {boolean} [opts.customEntitiesOn=false]  Estado da flag CUSTOM_ENTITIES.
 * @param {Array}  [opts.customTypes=[]]  Tipos de entidade custom (fases futuras).
 * @param {boolean} [opts.deadlineCalendarOn=false]  Estado da flag DEADLINE_CALENDAR.
 * @param {boolean} [opts.parceriasOn=false]  Estado da flag PARCERIAS (Módulo de Parcerias).
 *   Quando DESLIGADA, as abas de Parcerias nunca aparecem, mesmo com
 *   `moduleConfig.parcerias.enabled = true` no órgão (defesa em profundidade).
 * @param {boolean} [opts.jurimetriaOn=false]  Estado da flag JURIMETRIA.
 *   Mesma defesa em profundidade das Parcerias: com a flag global desligada, a
 *   aba de Jurimetria nunca aparece, mesmo que o órgão a tenha ligada.
 * @returns {Array<{key:string,label:string,icon:Function,creatorOnly?:boolean,module?:string,custom?:boolean,typeId?:string}>}
 */
export function getOrganizationTabs(organization, opts = {}) {
    const {
        customEntitiesOn = false,
        customTypes = [],
        deadlineCalendarOn = false,
        parceriasOn = false,
        jurimetriaOn = false,
        panoramaOn = false,
        laboratorioOn = false,
        nomeAssistente = 'Assistente',
        nomeAcervo = 'Acervo',
    } = opts;
    const enabled = resolveBuiltinModules(organization);

    // Quando a flag está DESLIGADA, todos os built-ins aparecem (idêntico a hoje).
    // Parcerias também exige a flag global `parceriasOn` ligada, além do
    // respeitar o moduleConfig (comportamento custom-entities-ligado).
    const showProcesses = !customEntitiesOn || enabled.processes;
    const showExpedientes = !customEntitiesOn || enabled.expedientes;
    const showParcerias = parceriasOn && (!customEntitiesOn || enabled.parcerias);
    const showJurimetria = jurimetriaOn && (!customEntitiesOn || enabled.jurimetria);
    const showPanorama = panoramaOn && (!customEntitiesOn || enabled.panorama);
    const showSummary = !customEntitiesOn || enabled.summary;
    const showCalendar = !customEntitiesOn || enabled.calendar;

    const tabs = [];

    // Página obrigatória e permanente. Os Resumos Inteligentes ficam dentro dela, como segunda vista.
    tabs.push({
        key: 'info', label: 'Informações Gerais', icon: Building2, module: 'core',
        ...(showSummary ? { vistas: [{ key: 'info', rotulo: 'Visão geral' }, { key: 'summary', rotulo: 'Resumos Inteligentes' }], lembrar: false } : {}),
    });

    // Blocos de abas por módulo, na ordem padrão. Com a flag de páginas
    // personalizadas ligada, o admin pode reordená-los em Páginas e módulos
    // (moduleConfig.<módulo>.order); módulo sem ordem gravada mantém a posição padrão.
    const blocks = [];
    if (showProcesses) {
        blocks.push({ module: BUILTIN_MODULES.PROCESSES, tabs: [
            { key: 'processes', label: 'Consultas', icon: Search, module: BUILTIN_MODULES.PROCESSES, vistas: listaQuadro('processes', 'kanban') },
        ] });
    }
    if (showExpedientes) {
        blocks.push({ module: BUILTIN_MODULES.EXPEDIENTES, tabs: [
            { key: 'expedientes', label: 'Expedientes', icon: FileText, module: BUILTIN_MODULES.EXPEDIENTES, vistas: listaQuadro('expedientes', 'kanban-expedientes') },
        ] });
    }
    if (showParcerias) {
        blocks.push({ module: BUILTIN_MODULES.PARCERIAS, tabs: [
            { key: 'parcerias', label: 'Parcerias', icon: Handshake, module: BUILTIN_MODULES.PARCERIAS, vistas: listaQuadro('parcerias', 'kanban-parcerias') },
        ] });
    }
    if (showJurimetria) {
        blocks.push({ module: BUILTIN_MODULES.JURIMETRIA, tabs: [
            { key: 'jurimetria', label: 'Jurimetria', icon: Scale, module: BUILTIN_MODULES.JURIMETRIA },
        ] });
    }
    if (showPanorama) {
        blocks.push({ module: BUILTIN_MODULES.PANORAMA, tabs: [
            { key: 'panorama', label: 'Panorama', icon: Telescope, module: BUILTIN_MODULES.PANORAMA },
        ] });
    }
    // Calendário de vencimentos (flag `deadline_calendar`): só faz sentido se
    // houver ao menos um módulo de Consultas/Expedientes/Parcerias ativo no órgão
    // ou o Processo Eletrônico (prazos), e o admin pode ocultá-lo em Páginas e módulos.
    if (deadlineCalendarOn && showCalendar && (showProcesses || showExpedientes || showParcerias || (organization?.secretariaConfig?.enabled === true && organization.secretariaConfig.suspensa_plataforma !== true))) {
        blocks.push({ module: BUILTIN_MODULES.CALENDAR, tabs: [
            { key: 'calendar', label: 'Calendário de Vencimentos', icon: CalendarDays, module: 'core' },
        ] });
    }
    // Fluxo Recursal (docs/FLUXO_RECURSAL.md): desligado em todo órgão, inclusive
    // os antigos sem moduleConfig, até o admin ligar (Páginas e módulos ou a
    // configuração do módulo). Não depende da flag de páginas personalizadas.
    if (enabled.fluxo_recursal) {
        blocks.push({ module: BUILTIN_MODULES.FLUXO_RECURSAL, tabs: [
            { key: FLUXO_RECURSAL_TABS.planilha, label: 'Fluxo Recursal', icon: Workflow, module: BUILTIN_MODULES.FLUXO_RECURSAL, vistas: listaQuadro(FLUXO_RECURSAL_TABS.planilha, FLUXO_RECURSAL_TABS.painel) },
        ] });
    }
    if (customEntitiesOn) {
        const order = getModuleOrder(organization);
        blocks.sort((a, b) => order.indexOf(a.module) - order.indexOf(b.module));
    }
    blocks.forEach((b) => tabs.push(...b.tabs));

    // Assistente e Acervo: chave geral da plataforma + a parte ligada pelo admin (Painel › Assistente / Acervo).
    // Não entram em Páginas e módulos. O Assistente leva o nome dado a ele; `permissoes` filtra quem o vê.
    if (laboratorioOn && assistenteLigado(organization)) {
        tabs.push({ key: ASSISTENTE_TAB, label: nomeAssistente, icon: Bot, module: 'laboratorio', permissoes: PERMISSOES_PAGINA_ASSISTENTE });
    }
    if (laboratorioOn && acervoLigado(organization)) {
        tabs.push({ key: ACERVO_TAB, label: nomeAcervo, icon: Library, module: 'laboratorio' });
    }

    // Reservado para fases B+ (tipos de entidade custom geram cpanel:/clist:/csummary:).
    if (customEntitiesOn && Array.isArray(customTypes)) {
        customTypes
            .filter((t) => t && t.enabled !== false)
            .forEach((t) => {
                // Placeholder de contrato; componentes genéricos chegam nas fases B/C/E.
                tabs.push({ key: `clist:${t.id}`, label: t.label_plural || t.label_singular || 'Personalizado', icon: FileText, custom: true, typeId: t.id, vistas: listaQuadro(`clist:${t.id}`, `cpanel:${t.id}`) });
            });
    }

    // Processo Eletrônico: tem página própria (/ProcessoEletronico), mas entra
    // na mesma navegação do órgão (barra horizontal e sub-menu lateral). Aparece
    // quando o admin do órgão ativa o módulo (secretariaConfig.enabled); não
    // depende de moduleConfig nem de flag global.
    // O admin pode escondê-la em Páginas e módulos (o motor segue ligado, por exemplo para o Fluxo Recursal).
    if (paginaPEVisivel(organization)) {
        tabs.push({ key: PROCESSO_ELETRONICO_TAB, label: 'Processo Eletrônico', icon: Gavel, module: 'secretaria', page: 'ProcessoEletronico' });
    }

    // Página obrigatória e permanente (somente Criador).
    tabs.push({ key: 'admin', label: 'Painel Administrativo', icon: Settings, module: 'core', creatorOnly: true });

    return tabs;
}

/**
 * Conjunto das chaves de aba built-in conhecidas (para validação de navegação).
 */
export const BUILTIN_TAB_KEYS = [
    'info',
    'kanban',
    'processes',
    'kanban-expedientes',
    'expedientes',
    'kanban-parcerias',
    'parcerias',
    'jurimetria',
    'panorama',
    'summary',
    'calendar',
    'fluxo-recursal-painel',
    'fluxo-recursal',
    'assistente',
    'acervo',
    'admin',
];

/**
 * Indica se a aba ativa é válida (visível) para o órgão dado o estado da flag.
 * Útil para redirecionar para "info" caso o módulo esteja desligado.
 */
export function isTabVisible(activeTab, organization, opts = {}) {
    const tabs = getOrganizationTabs(organization, opts);
    return tabs.some((t) => abaAtiva(t, activeTab));
}
