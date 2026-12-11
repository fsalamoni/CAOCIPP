// Configuração do Laboratório em grupos (docs/LABORATORIO.md, seção 6.66): as abas
// conexas ficam juntas e cada aba mantém o id de antes no endereço (?aba=), então
// links, guia e diagnóstico continuam valendo. Sem React, para testar com node --test.

/**
 * Grupos na ordem da implantação. `parte`: submódulo que o grupo pede ligado
 * (o liga/desliga fica no próprio grupo quando `liga` é true).
 */
export const GRUPOS_CONFIG = [
    { id: 'inicio', titulo: 'Início', resumo: 'Ligar o módulo, escolher as partes e ver o que falta configurar.', abas: [['modulo', 'Módulo']] },
    { id: 'acervo', titulo: 'Acervo', resumo: 'Regras dos documentos, leitura e busca com IA e de onde vêm os documentos.', parte: 'acervo', liga: true, abas: [['acervo', 'Acervo'], ['acervo_ia', 'IA do acervo'], ['fontes', 'Fontes internas'], ['pastas', 'Pastas da rede']] },
    { id: 'assistente', titulo: 'Assistente', resumo: 'Como o assistente responde, com que agentes e skills, o que lembra e o personagem na tela.', parte: 'assistente', liga: true, abas: [['assistente', 'Assistente'], ['perso', 'Agentes e skills'], ['memoria', 'Memória e retenção'], ['agente', 'Agente na tela']] },
    { id: 'acoes', titulo: 'Ações e integrações', resumo: 'O que o assistente pode fazer nos módulos, as fontes externas e as automações.', parte: 'assistente', abas: [['acoes', 'Ações do assistente'], ['conectores', 'Conectores'], ['automacao', 'Automação']] },
    { id: 'qualidade', titulo: 'Qualidade e governança', resumo: 'Medir as respostas, acompanhar a qualidade e prestar contas.', parte: 'assistente', abas: [['avaliacao', 'Avaliação'], ['qualidade', 'Qualidade'], ['governanca', 'Governança']] },
];

/**
 * Abas da IA do órgão: saíram do Laboratório para Painel Administrativo › Inteligência artificial
 * (docs/IA_DO_ORGAO.md). Um link antigo (?secao=laboratorio&aba=provedores) leva para lá com a mesma aba.
 */
export const ABAS_IA = [['provedores', 'Provedores e chaves'], ['modelos', 'Modelos'], ['orcamento', 'Orçamento'], ['uso', 'Uso']];
export const ehAbaIA = (aba) => ABAS_IA.some(([v]) => v === aba);

/** Todas as abas, na ordem dos grupos. */
export const ABAS_CONFIG = GRUPOS_CONFIG.flatMap((g) => g.abas);

/**
 * Automações do tribunal (docs/AUTOMACOES_TRIBUNAL.md): IA de apoio às leituras do eproc, um módulo por aba
 * (hoje, Jurimetria: fim do mês). Só aparece com a flag da plataforma `automacoes_tribunal_enabled`.
 */
export const GRUPO_TRIBUNAL = {
    id: 'tribunal', titulo: 'Automações do tribunal', parte: 'modulo',
    resumo: 'IA de apoio às leituras feitas no eproc pelo computador de cada pessoa: modelos e campos, por módulo.',
    abas: [['tribunal_jurimetria', 'Jurimetria: fim do mês']],
};

/** Grupos do órgão: a Análise preliminar (função reservada) entra em Qualidade e governança só onde foi concedida. */
export const gruposDoOrgao = ({ apoio = false, tribunal = false } = {}) => [
    ...(apoio
        ? GRUPOS_CONFIG.map((g) => (g.id === 'qualidade' ? { ...g, abas: [...g.abas, ['analise', 'Análise preliminar']] } : g))
        : GRUPOS_CONFIG),
    ...(tribunal ? [GRUPO_TRIBUNAL] : []),
];

export const grupoDaAba = (grupos, aba) => grupos.find((g) => g.abas.some(([v]) => v === aba)) || null;

/** `?aba=` válido vence; senão Início. */
export const abaValida = (grupos, pedida) => (grupoDaAba(grupos, pedida) ? pedida : 'modulo');

/** Submódulo que a aba pede ligado: 'modulo', 'acervo', 'assistente', 'agente_tela' ou null. */
export const requisitoDaAba = (grupos, aba) => (aba === 'agente' ? 'agente_tela' : grupoDaAba(grupos, aba)?.parte || null);

const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Procura configurações pelo nome da aba e pelo texto do guia (`textos[aba]`).
 * Cada palavra precisa aparecer; nome da aba vem antes de texto do guia.
 */
export function buscarConfig(grupos, termo, textos = {}) {
    const palavras = normal(termo).split(/\s+/).filter((p) => p.length > 1);
    if (!palavras.length) return [];
    const achados = [];
    for (const g of grupos) {
        for (const [aba, rotulo] of g.abas) {
            const nome = normal(`${rotulo} ${g.titulo}`);
            const tudo = `${nome} ${normal(textos[aba])}`;
            if (!palavras.every((p) => tudo.includes(p))) continue;
            achados.push({ aba, rotulo, grupo: g.titulo, peso: palavras.every((p) => nome.includes(p)) ? 0 : 1 });
        }
    }
    return achados.sort((a, b) => a.peso - b.peso).map(({ peso, ...r }) => r);
}

/**
 * Passos da implantação, com o que já está feito, pelo resumo `ia` de laboratorioConfig/estado
 * (contagens do servidor; chave e orçamento da plataforma contam para o órgão autorizado). A mesma
 * lista aparece em Início da configuração e no aviso da página do Laboratório.
 */
export function passosImplantacao(estado) {
    const lab = estado?.laboratorio || {};
    const ia = estado?.ia || {};
    const assistente = !!lab.ativo && !!lab.assistente?.ativo;
    return [
        { id: 'modulo', aba: 'modulo', titulo: 'Ligar o módulo', feito: !!lab.ativo, obrigatorio: true },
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
