// ============================================================================
// adminSections — mapa do Painel Administrativo do órgão.
// ----------------------------------------------------------------------------
// Fonte única de: quais seções existem, em que grupo ficam, quem pode abrir
// cada uma (criador ou permissão delegada) e de quais flags globais dependem.
// A interface (AdminManagement) só desenha o que sai daqui; a autorização de
// verdade continua nas Cloud Functions.
// ============================================================================

import {
    Building2, LayoutGrid, Gauge, Users, ShieldCheck, Search, FileText, Handshake,
    Scale, Telescope, Gavel, Timer, Zap, Replace, Lock, AlertTriangle, Network, Workflow, Monitor, Webhook, Sparkles, Bot, Library, ClipboardCheck, Crown, Inbox,
} from 'lucide-react';
import { hasOrgPermission, hasAnyAdminPermission } from '../constants/orgPermissions.js';
import { passosConfiguracao } from './passosConfiguracao.js';
import { proximoPasso, destinoConfig } from './labConfigGrupos.js';

export const ADMIN_GROUPS = [
    { key: 'orgao', label: 'Órgão', description: 'Quem é o órgão e o que aparece para a equipe.' },
    { key: 'pessoas', label: 'Pessoas e acesso', description: 'Quem faz parte do órgão e o que cada pessoa pode fazer.' },
    { key: 'modulos', label: 'Módulos de trabalho', description: 'Listas, campos e regras de cada página de trabalho.' },
    { key: 'regras', label: 'Regras e automação', description: 'Prazos, metas, alertas e relatórios automáticos.' },
    { key: 'integracoes', label: 'Computadores e integrações', description: 'Computadores que leem o eproc e pastas da rede, extensão do navegador e envio a sistemas externos.' },
    { key: 'ia', label: 'Inteligência artificial', description: 'IA do órgão (liga e desliga, provedores, modelos, orçamento e uso), o assistente e o acervo.' },
    { key: 'dados', label: 'Dados e segurança', description: 'Correção em massa, auditoria, retenção, integrações e exclusão.' },
];

// `permission`: permissão delegável que abre a seção (o criador sempre abre).
// Sem `permission`, a seção é exclusiva do criador.
// `flags`: basta UMA das flags globais estar ligada; todas desligadas esconde a seção.
// `module`: módulo de Páginas e módulos ao qual a configuração pertence.
// `hideWhenModuleOff`: com o módulo desligado, mostra só o aviso (sem a configuração).
export const ADMIN_SECTIONS = [
    {
        key: 'details', group: 'orgao', label: 'Identidade e contato', icon: Building2, permission: 'edit_details',
        description: 'Nome oficial, sigla, descrição e dados de contato exibidos em Informações Gerais.',
        keywords: 'nome sigla descrição competência e-mail telefone endereço site detalhes',
    },
    {
        key: 'modules', group: 'orgao', label: 'Páginas e módulos', icon: LayoutGrid, permission: 'manage_modules', flags: ['customEntities'],
        description: 'Ligue, desligue e ordene as páginas do órgão e crie páginas personalizadas.',
        keywords: 'abas navegação ordem páginas personalizadas módulos ativar desativar',
    },
    {
        key: 'metrics', group: 'orgao', label: 'Métricas das páginas', icon: Gauge, permission: 'manage_metrics',
        description: 'Indicadores que cada página mostra em Informações Gerais.',
        keywords: 'indicadores painel cartões dashboard contagem soma',
    },
    {
        key: 'members', group: 'pessoas', label: 'Membros e convite', icon: Users,
        description: 'Quem faz parte do órgão, função e papel de cada pessoa e o código de convite.',
        keywords: 'convidar código convite remover função papel administrador assessoria secretaria decisória ex-membro',
    },
    {
        // Quem gere uma unidade (ou, sem ser admin do PE, administra um órgão interno) cuida dela aqui,
        // só das que gere. Aparece mesmo sem nenhuma atribuição de admin (`gestor` em resolveAdminSections).
        key: 'minhas_unidades', group: 'pessoas', label: 'Minhas unidades', icon: Crown, gestor: true,
        description: 'Equipe, atribuições, pedidos de lotação, convites, papel timbrado, tipos de documento e modelos das unidades que você gere.',
        keywords: 'gestor gestão unidade equipe lotação pedido convite timbrado modelos tipos de documento órgão interno',
    },
    {
        // Vale para o órgão inteiro (Consultas, Expedientes, Parcerias e Processo Eletrônico).
        // Quem já configurava o PE continua gerindo a estrutura (`configure_secretaria`).
        key: 'estrutura', group: 'pessoas', label: 'Estrutura e equipes', icon: Network,
        permission: 'manage_structure', alsoPermissions: ['configure_secretaria'],
        description: 'Órgãos internos, unidades e a equipe de cada uma (lotação, atribuição e gestão), para todo o órgão.',
        keywords: 'organograma órgãos internos unidades lotação equipe gestor atribuição setor departamento secretaria gabinete assessoria pedido de lotação',
    },
    {
        key: 'permissions', group: 'pessoas', label: 'Atribuições especiais', icon: ShieldCheck,
        description: 'Delegue a membros, uma a uma ou por área, as tarefas que hoje são só do criador.',
        keywords: 'permissões delegar poderes acesso excluir registros',
    },
    {
        key: 'matters', group: 'modulos', label: 'Consultas', icon: Search, permission: 'manage_matters', module: 'processes',
        description: 'Classificação por matérias e a lista de terceiros da fase de retorno.',
        keywords: 'matérias categorias subcategorias classificação terceiros aguarda retorno processos',
    },
    {
        key: 'expedientes', group: 'modulos', label: 'Expedientes', icon: FileText, permission: 'configure_expedientes', module: 'expedientes',
        description: 'Sistemas, origens e terceiros dos expedientes administrativos.',
        keywords: 'sistemas origens terceiros',
    },
    {
        key: 'parcerias', group: 'modulos', label: 'Parcerias', icon: Handshake, permission: 'configure_parcerias', module: 'parcerias',
        description: 'Tipos de parceria e de aditivo, vigências, categorias e comportamento do módulo.',
        keywords: 'convênio termo cooperação fomento aditivos vigência extinção terceiros',
    },
    {
        key: 'jurimetria', group: 'modulos', label: 'Jurimetria', icon: Scale, permission: 'configure_jurimetria', module: 'jurimetria',
        flags: ['jurimetria'], hideWhenModuleOff: true,
        description: 'Listas oficiais, tabela de pontuação e colunas da base de júris.',
        keywords: 'júri comarcas espécies resultado pontuação colunas importação',
    },
    {
        key: 'panorama', group: 'modulos', label: 'Panorama', icon: Telescope, permission: 'configure_panorama', module: 'panorama',
        flags: ['panorama'], hideWhenModuleOff: true,
        description: 'Bases analíticas: colunas, papéis, desfechos, regiões e regras de prescrição.',
        keywords: 'bases planilha colunas desfechos regiões prescrição',
    },
    {
        key: 'secretaria', group: 'modulos', label: 'Processo Eletrônico', icon: Gavel, permission: 'configure_secretaria',
        description: 'Liga o módulo e configura unidades, equipes, tipos de processo, ritos, documentos e calendário.',
        keywords: 'unidades equipes secretaria gabinete assessoria ritos tipos modelos papel timbrado calendário feriados portal partes',
    },
    {
        // Usa o rito do Processo Eletrônico: mesma permissão, e o servidor exige o PE ligado.
        key: 'fluxo_recursal', group: 'modulos', label: 'Fluxo Recursal', icon: Workflow, permission: 'configure_secretaria',
        description: 'Painel e planilha dos casos recursais: tipo e rito, colunas, cores, etiquetas, prazo e documentos.',
        keywords: 'recurso recursal kanban painel planilha colunas cores etiquetas prazo fatal réu preso minutas',
    },
    {
        key: 'stagetime', group: 'regras', label: 'Indicador de tempo', icon: Timer, permission: 'configure_automation', flags: ['stageTime'],
        description: 'Limites de dias e cores do selo que mostra há quanto tempo um item está na etapa.',
        keywords: 'dias úteis corridos cores selo etapa prazo alerta',
    },
    {
        // Pedidos fixos ao assistente (docs/LABORATORIO.md 6.17): exigem o Assistente ligado.
        key: 'automacoes_assistente', group: 'regras', label: 'Automações do assistente', icon: Bot,
        permission: 'configure_assistente', alsoPermissions: ['configure_laboratorio'], flags: ['laboratorio'],
        description: 'Pedidos fixos ao assistente que rodam por agenda, por registro novo ou por botão, com responsável e tetos, e os scripts publicados.',
        keywords: 'automação automática agenda registro novo botão script cofre credenciais simular propor',
    },
    {
        key: 'automation', group: 'regras', label: 'Metas, alertas e relatórios', icon: Zap, permission: 'configure_automation',
        flags: ['goals', 'escalation', 'reports'],
        description: 'Metas de conclusão por assessor, escalonamento de urgentes parados e relatórios por e-mail.',
        keywords: 'metas escalonamento urgentes parados resumo diário relatório semanal e-mail',
    },
    {
        // Fora do Laboratório (docs/COMPUTADORES.md): serve à Jurimetria, ao Acervo e aos scripts.
        // Quem já configurava o Laboratório continua abrindo (`configure_laboratorio`).
        key: 'computadores', group: 'integracoes', label: 'Computadores do órgão', icon: Monitor,
        permission: 'configure_integracoes', alsoPermissions: ['configure_laboratorio'], flags: ['laboratorio', 'automacoesTribunal'],
        description: 'Liga o Conector de PC, mostra os computadores pareados e o que cada um pode fazer, o instalador e a extensão do eproc.',
        keywords: 'conector pc computador parear pareamento instalador proxy extensão eproc navegador edge chrome revogar emergência parar',
    },
    {
        // Entrada do SIM (docs/ENTRADA_SIM.md): a extensão lê as Tarefas do SIM e propõe consultas e expedientes.
        key: 'sim', group: 'integracoes', label: 'Entrada do SIM', icon: Inbox,
        permission: 'configure_integracoes', alsoPermissions: ['configure_laboratorio'],
        description: 'Liga o “Buscar no SIM” nos painéis de Consultas e Expedientes e ajusta endereços, escaninhos, palavras, matérias e a IA opcional.',
        keywords: 'sim pgea tarefas entrada extensão navegador consultas expedientes classificar matéria escaninho importar exportar',
    },
    {
        key: 'webhooks', group: 'integracoes', label: 'Webhooks', icon: Webhook, flags: ['webhooks'],
        description: 'Avisos automáticos a um sistema externo quando algo acontece no órgão.',
        keywords: 'webhook integração externa url eventos',
    },
    {
        // IA do órgão (docs/IA_DO_ORGAO.md): serve ao Laboratório e a módulos fora dele (fechamento do mês).
        key: 'ia', group: 'ia', label: 'Inteligência artificial', icon: Sparkles,
        permission: 'configure_ia', alsoPermissions: ['configure_laboratorio'], flags: ['laboratorio'],
        description: 'Liga a IA do órgão com aceite do termo, provedores e chaves, modelos, orçamento do mês e quanto já foi gasto.',
        keywords: 'ia inteligência artificial provedor chave api openai anthropic gemini modelos catálogo orçamento custo gasto uso termo',
    },
    {
        // Configuração do assistente (docs/LABORATORIO.md 6.87). Rótulo trocado pelo nome do assistente na tela.
        key: 'assistente', group: 'ia', label: 'Assistente', icon: Bot,
        permission: 'configure_assistente', alsoPermissions: ['configure_laboratorio'], flags: ['laboratorio'],
        description: 'Liga o assistente e define como ele responde, agentes e skills, memória, agente na tela, ações nos módulos e conectores.',
        keywords: 'assistente chatbot conversa orquestrador redator identidade saudação agentes skills pipelines memória retenção personagem agente na tela ações conectores web datajud mcp github cpf pseudonimização',
    },
    {
        // Rótulo trocado pelo nome do acervo (platformConfig/branding) na tela.
        key: 'acervo', group: 'ia', label: 'Acervo', icon: Library,
        permission: 'configure_acervo', alsoPermissions: ['configure_laboratorio'], flags: ['laboratorio'],
        description: 'Liga o acervo e define as regras dos documentos, a leitura e a busca com IA, as fontes internas e as pastas da rede e do Drive.',
        keywords: 'acervo documentos biblioteca lixeira tamanho classificação taxonomia ementa busca por sentido embedding fontes internas pastas rede drive google',
    },
    {
        key: 'qualidade_ia', group: 'ia', label: 'Qualidade e governança', icon: ClipboardCheck,
        permission: 'configure_assistente', alsoPermissions: ['configure_laboratorio'], flags: ['laboratorio'],
        description: 'Avaliação com gabarito, nota das respostas reais, política de uso, ficha do assistente e relatório para o encarregado de dados.',
        keywords: 'avaliação gabarito nota qualidade governança política de uso ficha ripd lgpd owasp relatório encarregado análise preliminar',
    },
    {
        key: 'padronizacao', group: 'dados', label: 'Padronização em bloco', icon: Replace, permission: 'bulk_standardize',
        description: 'Corrija de uma vez valores escritos de formas diferentes nos registros.',
        keywords: 'substituir valores campos em massa corrigir',
    },
    {
        key: 'security', group: 'dados', label: 'Auditoria e retenção', icon: Lock, flags: ['accessLog', 'retention'],
        description: 'Log de acesso e política de retenção e anonimização dos dados.',
        keywords: 'log auditoria lgpd anonimização retenção segurança',
    },
    {
        key: 'danger', group: 'dados', label: 'Manutenção e zona de perigo', icon: AlertTriangle, danger: true,
        description: 'Gerar logs retroativos, limpar os dados ou excluir o órgão. Ações sem volta.',
        keywords: 'excluir apagar limpar dados logs retroativos',
    },
];

/** Módulo ligado para o órgão? Órgão sem moduleConfig (legado) tem tudo ligado. */
function moduleEnabled(organization, moduleKey) {
    const cfg = organization?.moduleConfig;
    if (!cfg || typeof cfg !== 'object') return true;
    return cfg[moduleKey]?.enabled === true;
}

/**
 * Seções que a pessoa pode abrir, na ordem de exibição.
 * @param {object} args
 * @param {object} args.membership  Vínculo da pessoa ({ role, permissions }).
 * @param {object} args.organization  Documento do órgão.
 * @param {Record<string, boolean>} args.flags  Flags globais (customEntities, jurimetria, panorama,
 *   stageTime, goals, escalation, reports, accessLog, retention, webhooks).
 * @param {boolean} [args.gestor]  A pessoa gere alguma unidade: soma "Minhas unidades".
 * @returns {Array<object>} Seções com `moduleOff` (página desligada em Páginas e módulos)
 *   e `delegated` (aberta por permissão delegada, não por ser criador).
 */
export function resolveAdminSections({ membership, organization, flags = {}, gestor = false }) {
    const isCreator = membership?.role === 'creator';
    const admin = isCreator || hasAnyAdminPermission(membership);
    if (!admin && !gestor) return [];
    return ADMIN_SECTIONS
        .filter((s) => (s.gestor ? gestor : admin))
        .filter((s) => !s.flags || s.flags.some((f) => flags[f] === true))
        .filter((s) => s.gestor || isCreator || (s.permission && [s.permission, ...(s.alsoPermissions || [])].some((k) => hasOrgPermission(membership, k))))
        .map((s) => ({
            ...s,
            delegated: !isCreator,
            // O moduleConfig só vale com a flag de páginas personalizadas ligada.
            moduleOff: Boolean(s.module) && flags.customEntities === true && !moduleEnabled(organization, s.module),
        }));
}

/** Busca simples (sem acento, sem caixa) em rótulo, descrição e palavras-chave. */
const normalizar = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function searchAdminSections(sections, query) {
    const termos = normalizar(query).split(/\s+/).filter(Boolean);
    if (termos.length === 0) return sections;
    return sections.filter((s) => {
        const alvo = normalizar(`${s.label} ${s.description} ${s.keywords || ''}`);
        return termos.every((t) => alvo.includes(t));
    });
}

/**
 * "O que falta configurar", na visão geral do Painel: o primeiro passo pendente de
 * cada assunto, só nas seções que a pessoa abre. Dado que ainda não chegou (null)
 * não vira pendência. Cada item abre a seção (e a aba) onde se resolve.
 * @returns {Array<{id: string, secao: string, aba?: string, titulo: string, dica?: string}>}
 */
export function oQueFaltaConfigurar({ sections = [], organization, ativos = 0, peEstado = null, labEstado = null, basesPanorama = null }) {
    const ve = (k) => sections.some((s) => s.key === k && !s.moduleOff);
    const falta = [];
    if (ve('members') && ativos <= 1) {
        falta.push({ id: 'equipe', secao: 'members', titulo: 'Convidar a equipe', dica: 'Só você está no órgão. Convide quem vai trabalhar nele.' });
    }
    if (ve('secretaria') && organization?.secretariaConfig?.enabled === true && peEstado) {
        const p = passosConfiguracao(peEstado).find((x) => !x.feito);
        if (p) {
            const naEstrutura = p.aba === 'unidades' && ve('estrutura');
            falta.push({ id: 'pe', secao: naEstrutura ? 'estrutura' : 'secretaria', aba: naEstrutura ? undefined : p.aba, titulo: `Processo Eletrônico: ${p.titulo.toLowerCase()}`, dica: p.dica });
        }
    }
    if (organization?.laboratorio?.ativo === true && labEstado) {
        const p = proximoPasso(labEstado);
        const d = p ? destinoConfig(p.aba) : null;
        if (d && ve(d.secao)) falta.push({ id: 'ia', secao: d.secao, aba: d.aba || undefined, titulo: `Inteligência artificial: ${p.titulo.toLowerCase()}` });
        // 6.91: o assistente ligado, mais gente no órgão e ninguém decidiu quem usa: só o criador e quem tem a atribuição conversam.
        if (!p && labEstado.laboratorio?.assistente?.ativo && labEstado.acesso_definido === false && ativos > 1 && ve('assistente')) {
            falta.push({ id: 'assistente_acesso', secao: 'assistente', aba: 'acesso', titulo: 'Assistente: decidir quem usa', dica: 'Hoje só você e quem tem a atribuição "Usar o assistente" conversam com ele. Libere por pessoa, por lotação ou para todos.' });
        }
    }
    if (ve('panorama') && basesPanorama === 0) {
        falta.push({ id: 'panorama', secao: 'panorama', titulo: 'Panorama: criar a primeira base', dica: 'Com uma planilha ou ligada às funcionalidades do órgão.' });
    }
    return falta;
}
