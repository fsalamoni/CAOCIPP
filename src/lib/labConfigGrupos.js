// Configuração do assistente e do acervo no Painel Administrativo (docs/LABORATORIO.md, seção 6.87):
// cada grupo é uma seção do Painel (o `id` é a chave da seção, ?secao=) e cada aba mantém o id de
// antes no endereço (?aba=), então links, guia e diagnóstico continuam valendo. Sem React, para testar com node --test.

/**
 * Seções na ordem do Painel. `parte`: submódulo que a seção pede ligado (o liga/desliga fica no alto
 * da seção quando `liga` é true). `permissao`: atribuição que abre a seção (configure_laboratorio vale por todas).
 */
export const GRUPOS_CONFIG = [
    { id: 'assistente', titulo: 'Assistente', permissao: 'configure_assistente', resumo: 'Como o assistente responde, com que agentes e skills, o que lembra, o personagem na tela, o que pode fazer nos módulos e as fontes externas.', parte: 'assistente', liga: true, abas: [['acesso', 'Quem usa e limites'], ['assistente', 'Respostas e modelos'], ['perso', 'Agentes e skills'], ['memoria', 'Memória e retenção'], ['agente', 'Agente na tela'], ['acoes', 'Ações do assistente'], ['conectores', 'Conectores']] },
    { id: 'acervo', titulo: 'Acervo', permissao: 'configure_acervo', resumo: 'Regras dos documentos, leitura e busca com IA e de onde vêm os documentos.', parte: 'acervo', liga: true, abas: [['acervo', 'Regras'], ['acervo_ia', 'IA do acervo'], ['fontes', 'Fontes internas'], ['pastas', 'Pastas da rede e Drive']] },
    { id: 'qualidade_ia', titulo: 'Qualidade e governança', permissao: 'configure_assistente', resumo: 'Medir as respostas do assistente, acompanhar a qualidade e prestar contas.', parte: 'assistente', abas: [['avaliacao', 'Avaliação'], ['qualidade', 'Qualidade'], ['governanca', 'Governança']] },
    { id: 'automacoes_assistente', titulo: 'Automações do assistente', permissao: 'configure_assistente', resumo: 'Pedidos fixos ao assistente que rodam por agenda, por registro novo ou por botão, e os scripts publicados.', parte: 'assistente', abas: [['automacao', 'Ações automáticas e scripts']] },
];

/**
 * Abas da IA do órgão: saíram do Laboratório para Painel Administrativo › Inteligência artificial
 * (docs/IA_DO_ORGAO.md). Um link antigo (?secao=laboratorio&aba=provedores) leva para lá com a mesma aba.
 */
export const ABAS_IA = [['provedores', 'Provedores e chaves'], ['modelos', 'Modelos'], ['orcamento', 'Orçamento'], ['uso', 'Uso']];
export const ehAbaIA = (aba) => ABAS_IA.some(([v]) => v === aba);

/** Todas as abas, na ordem das seções. */
export const ABAS_CONFIG = GRUPOS_CONFIG.flatMap((g) => g.abas);

/** Seções do órgão: a Análise preliminar (função reservada) entra em Qualidade e governança só onde foi concedida. */
export const gruposDoOrgao = ({ apoio = false } = {}) => (apoio
    ? GRUPOS_CONFIG.map((g) => (g.id === 'qualidade_ia' ? { ...g, abas: [...g.abas, ['analise', 'Análise preliminar']] } : g))
    : GRUPOS_CONFIG);

export const grupoDaAba = (grupos, aba) => grupos.find((g) => g.abas.some(([v]) => v === aba)) || null;

/** `?aba=` da seção vence; senão a primeira aba da seção. */
export const abaValida = (grupo, pedida) => (grupo.abas.some(([v]) => v === pedida) ? pedida : grupo.abas[0][0]);

/** Submódulo que a aba pede ligado: 'acervo', 'assistente', 'agente_tela' ou null. */
// "Quem usa e limites" (6.92) se decide antes de ligar o assistente: não pede a parte ligada.
export const requisitoDaAba = (grupos, aba) => (aba === 'agente' ? 'agente_tela' : aba === 'acesso' ? null : grupoDaAba(grupos, aba)?.parte || null);

/**
 * Onde fica, no Painel, uma aba de configuração de antes (?secao=laboratorio&aba=…): a seção nova e a aba.
 * IA do órgão vai para `ia`; o fechamento do mês para Jurimetria; o resto (e a antiga aba Módulo) para a seção dela.
 */
export function destinoConfig(aba) {
    if (ehAbaIA(aba)) return { secao: 'ia', aba };
    if (aba === 'tribunal_jurimetria') return { secao: 'jurimetria', aba: 'fechamento' };
    const g = grupoDaAba(gruposDoOrgao({ apoio: true }), aba);
    return g ? { secao: g.id, aba } : { secao: 'assistente', aba: null };
}

/**
 * Passos da implantação, com o que já está feito, pelo resumo `ia` de laboratorioConfig/estado
 * (contagens do servidor; chave e orçamento da plataforma contam para o órgão autorizado). A mesma
 * lista aparece no aviso das páginas do Assistente e do Acervo.
 */
export function passosImplantacao(estado) {
    const lab = estado?.laboratorio || {};
    const ia = estado?.ia || {};
    const assistente = !!lab.ativo && !!lab.assistente?.ativo;
    return [
        { id: 'ia', aba: 'provedores', titulo: 'Ligar a IA do órgão', feito: !!estado?.ia_ativa, obrigatorio: true },
        { id: 'provedor', aba: 'provedores', titulo: 'Provedor e chave', feito: (ia.provedores || 0) > 0, obrigatorio: true },
        { id: 'modelos', aba: 'modelos', titulo: 'Modelos marcados', feito: (ia.modelos || 0) > 0, obrigatorio: true },
        { id: 'orcamento', aba: 'orcamento', titulo: 'Orçamento do mês', feito: !!ia.orcamento, obrigatorio: true },
        { id: 'acervo', aba: 'acervo', titulo: 'Acervo ligado', feito: !!lab.ativo && !!lab.acervo?.ativo, obrigatorio: false },
        { id: 'assistente', aba: 'assistente', titulo: 'Assistente ligado', feito: assistente, obrigatorio: false },
        // Com o Assistente ligado, escolher orquestrador e redator passa a ser essencial (sem eles, nada responde).
        ...(assistente ? [{ id: 'assistente_modelos', aba: 'assistente', titulo: 'Modelos do assistente', feito: !!ia.assistente_pronto, obrigatorio: true }] : []),
    ];
}

/** Primeiro passo essencial que falta (ou null): o que a pessoa deve fazer agora. */
export const proximoPasso = (estado) => passosImplantacao(estado).find((p) => p.obrigatorio && !p.feito) || null;
