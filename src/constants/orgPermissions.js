// ============================================================================
// Permissões especiais delegáveis pelo CRIADOR da organização.
//
// O criador (role === 'creator') sempre possui TODAS as permissões de forma
// implícita. Membros comuns (role !== 'creator') só possuem uma permissão
// quando ela está explicitamente marcada como `true` no mapa
// `permissions` do documento de membership (userOrganizations/{userId}_{orgId}).
//
// Este arquivo é a ÚNICA fonte da verdade no frontend. O equivalente no
// backend é `functions-v2/src/shared/permissions.ts` — mantenha as chaves
// em sincronia entre os dois arquivos.
// ============================================================================

/**
 * Definição das permissões delegáveis. A ordem é usada na interface.
 * @type {Array<{key:string,label:string,description:string}>}
 */
export const ORG_PERMISSIONS = [
    {
        key: 'edit_details',
        group: 'orgao',
        label: 'Editar detalhes',
        description: 'Editar nome, sigla, descrição e dados de contato do órgão.',
    },
    {
        key: 'manage_matters',
        group: 'modulos',
        label: 'Configurar consultas e matérias',
        description: 'Criar, editar e excluir a classificação de matérias (configuração de consultas).',
    },
    {
        key: 'configure_expedientes',
        group: 'modulos',
        label: 'Configurar expedientes',
        description: 'Gerenciar os sistemas e as origens dos expedientes.',
    },
    {
        key: 'configure_parcerias',
        group: 'modulos',
        label: 'Configurar parcerias',
        description: 'Gerenciar os tipos de parceria e a lista de terceiros do módulo de Parcerias.',
    },
    {
        key: 'configure_jurimetria',
        group: 'modulos',
        label: 'Configurar jurimetria',
        description: 'Gerenciar as listas oficiais, a tabela de pontuação e as colunas da base de júris (módulo de Jurimetria).',
    },
    {
        key: 'configure_panorama',
        group: 'modulos',
        label: 'Configurar Panorama',
        description: 'Criar e configurar as bases analíticas do módulo Panorama: colunas, papéis, desfechos, regiões e regras de prescrição.',
    },
    {
        key: 'configure_secretaria',
        group: 'modulos',
        label: 'Configurar Processo Eletrônico',
        description: 'Ligar o Processo Eletrônico e definir tipos de processo, ritos, papel timbrado e modelos. Quem tem esta permissão também consulta todos os processos do órgão e gere a estrutura e as equipes.',
    },
    {
        key: 'manage_structure',
        group: 'orgao',
        label: 'Gerir a estrutura e as equipes',
        description: 'Criar órgãos internos e unidades, montar as equipes (lotação, atribuição e gestão de cada pessoa) e decidir pedidos de lotação. A estrutura vale para todo o órgão. Não dá acesso aos processos eletrônicos.',
    },
    {
        key: 'manage_metrics',
        group: 'orgao',
        label: 'Gerenciar métricas',
        description: 'Criar, editar e excluir as métricas do painel.',
    },
    {
        key: 'manage_modules',
        group: 'orgao',
        label: 'Gerenciar páginas e módulos',
        description: 'Ligar, desligar e ordenar as páginas do órgão e criar páginas personalizadas.',
    },
    {
        key: 'configure_automation',
        group: 'regras',
        label: 'Configurar regras e automação',
        description: 'Definir o indicador de tempo na etapa, as metas de conclusão, o escalonamento de urgentes e os relatórios por e-mail.',
    },
    {
        key: 'bulk_standardize',
        group: 'dados',
        label: 'Padronização em bloco',
        description: 'Padronizar valores de campos em bloco.',
    },
    {
        key: 'delete_records',
        group: 'dados',
        label: 'Excluir registros',
        description: 'Excluir consultas (processos), expedientes, parcerias, júris e registros do Panorama.',
    },
    // Computadores e integrações (docs/COMPUTADORES.md). Quem tem "Configurar o Laboratório" também abre.
    {
        key: 'configure_integracoes',
        group: 'integracoes',
        label: 'Configurar computadores e integrações',
        description: 'Ligar o Conector de PC, ver e revogar os computadores pareados no órgão e acionar a parada de emergência do que age sozinho. Parear o próprio computador não precisa desta atribuição.',
    },
    // Inteligência artificial do órgão (docs/IA_DO_ORGAO.md). Quem tem "Configurar o Laboratório" também configura.
    {
        key: 'configure_ia',
        group: 'ia',
        label: 'Configurar a inteligência artificial',
        description: 'Ligar ou desligar a IA do órgão (com o aceite do termo), escolher provedores, chaves, modelos e o orçamento, e ver o uso. Usar a IA em cada módulo segue a atribuição daquele módulo.',
    },
    // Assistente e Acervo (docs/LABORATORIO.md): cada um com a sua atribuição, conferida no servidor.
    {
        key: 'configure_assistente',
        group: 'ia',
        label: 'Configurar o assistente',
        description: 'Ligar e desligar o assistente e o agente na tela, como ele responde, agentes e skills, memória, ações, conectores, qualidade e governança, e publicar automações e scripts.',
    },
    {
        key: 'configure_acervo',
        group: 'ia',
        label: 'Configurar o acervo',
        description: 'Ligar e desligar o acervo, as regras dos documentos, a leitura e a busca com IA, as fontes internas e as pastas da rede e do Drive.',
    },
    // Atribuição antiga: vale por "Configurar a inteligência artificial", "Configurar o assistente" e "Configurar o acervo".
    {
        key: 'configure_laboratorio',
        group: 'ia',
        label: 'Configurar IA, assistente e acervo (tudo)',
        description: 'Vale pelas três atribuições acima juntas. Prefira dar só a que a pessoa precisa.',
    },
    {
        key: 'acervo_enviar',
        group: 'laboratorio',
        label: 'Enviar ao acervo',
        description: 'Enviar documentos ao acervo do órgão e editar os dados e a pasta dos documentos que enviou.',
    },
    {
        key: 'acervo_curar',
        group: 'laboratorio',
        label: 'Curar o acervo',
        description: 'Revisar classificação e ementa de qualquer documento do acervo, reprocessar, retirar e gerir as coleções.',
    },
    {
        key: 'laboratorio_usar',
        group: 'laboratorio',
        label: 'Usar o assistente',
        description: 'Conversar com o assistente, mesmo fora da regra do órgão. É o mesmo que "Liberar" em Painel › Assistente › Quem usa e limites, onde também se libera por lotação ou para todos. Agir nos módulos pelo assistente exige, além disso, a atribuição de cada ação.',
    },
    {
        key: 'laboratorio_scripts',
        group: 'laboratorio',
        label: 'Criar scripts e automações',
        description: 'Escrever, testar e propor scripts de web e de computador e ações automáticas. Publicar exige "Configurar o assistente".',
    },
];

/** Áreas em que as permissões se agrupam na interface (mesmos grupos do Painel Administrativo). */
export const ORG_PERMISSION_GROUPS = [
    { key: 'orgao', label: 'Órgão' },
    { key: 'modulos', label: 'Módulos de trabalho' },
    { key: 'regras', label: 'Regras e automação' },
    { key: 'integracoes', label: 'Computadores e integrações' },
    { key: 'ia', label: 'Inteligência artificial' },
    { key: 'dados', label: 'Dados' },
    { key: 'laboratorio', label: 'Assistente e acervo (uso)' },
];

/**
 * Atribuições de uso (Laboratório): dão acesso a telas de trabalho, não ao
 * Painel Administrativo. Quem só tem estas não vê o Painel.
 */
export const USO_SEM_PAINEL = new Set(['acervo_enviar', 'acervo_curar', 'laboratorio_usar', 'laboratorio_scripts']);

/** Conjunto das chaves válidas para validação rápida. */
export const ORG_PERMISSION_KEYS = ORG_PERMISSIONS.map((p) => p.key);

/**
 * Mapa: aba do Painel Administrativo -> permissão necessária para acessá-la.
 * Abas não listadas aqui (membros, ia, perigo, atribuições) permanecem
 * exclusivas do criador.
 */
export const ADMIN_TAB_PERMISSION = {
    details: 'edit_details',
    matters: 'manage_matters',
    expedientes: 'configure_expedientes',
    parcerias: 'configure_parcerias',
    jurimetria: 'configure_jurimetria',
    panorama: 'configure_panorama',
    metrics: 'manage_metrics',
    modules: 'manage_modules',
    padronizacao: 'bulk_standardize',
    secretaria: 'configure_secretaria',
    estrutura: 'manage_structure',
    stagetime: 'configure_automation',
    automation: 'configure_automation',
    assistente: 'configure_assistente',
    acervo: 'configure_acervo',
    qualidade_ia: 'configure_assistente',
    automacoes_assistente: 'configure_assistente',
    computadores: 'configure_integracoes',
    ia: 'configure_ia',
};

/**
 * Retorna o mapa de permissões efetivas para um membership.
 * O criador recebe todas as permissões; demais membros recebem apenas as
 * marcadas explicitamente.
 * @param {object|null|undefined} membership Documento de membership.
 * @returns {Record<string, boolean>}
 */
export function getEffectivePermissions(membership) {
    const result = {};
    const isCreator = membership?.role === 'creator';
    const granted = (membership && typeof membership.permissions === 'object' && membership.permissions) || {};
    for (const key of ORG_PERMISSION_KEYS) {
        result[key] = isCreator || granted[key] === true;
    }
    return result;
}

/**
 * Indica se o membership possui a permissão informada (criador sempre possui).
 * @param {object|null|undefined} membership
 * @param {string} key
 * @returns {boolean}
 */
export function hasOrgPermission(membership, key) {
    if (!key || !ORG_PERMISSION_KEYS.includes(key)) return false;
    if (membership?.role === 'creator') return true;
    return membership?.permissions?.[key] === true;
}

/**
 * Indica se o membership possui ao menos uma permissão administrativa
 * delegada (usado para liberar o acesso ao Painel Administrativo).
 * O criador sempre retorna true.
 * @param {object|null|undefined} membership
 * @returns {boolean}
 */
export function hasAnyAdminPermission(membership) {
    if (membership?.role === 'creator') return true;
    const granted = membership?.permissions;
    if (!granted || typeof granted !== 'object') return false;
    return ORG_PERMISSION_KEYS.some((key) => !USO_SEM_PAINEL.has(key) && granted[key] === true);
}

/**
 * Sanitiza um mapa de permissões vindo da UI, mantendo apenas chaves válidas
 * e valores booleanos. Útil antes de enviar ao backend.
 * @param {Record<string, any>} input
 * @returns {Record<string, boolean>}
 */
export function sanitizePermissions(input) {
    const out = {};
    for (const key of ORG_PERMISSION_KEYS) {
        out[key] = input?.[key] === true;
    }
    return out;
}
