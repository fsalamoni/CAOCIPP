// Configuração do Laboratório em grupos (docs/LABORATORIO.md, seção 6.66): as abas
// conexas ficam juntas e cada aba mantém o id de antes no endereço (?aba=), então
// links, guia e diagnóstico continuam valendo. Sem React, para testar com node --test.

/**
 * Grupos na ordem da implantação. `parte`: submódulo que o grupo pede ligado
 * (o liga/desliga fica no próprio grupo quando `liga` é true).
 */
export const GRUPOS_CONFIG = [
    { id: 'inicio', titulo: 'Início', resumo: 'Ligar o módulo, escolher as partes e ver o que falta configurar.', abas: [['modulo', 'Módulo']] },
    { id: 'ia', titulo: 'IA e custos', resumo: 'Provedor e chave, modelos, orçamento e quanto já foi gasto. Vale para tudo que usa IA.', parte: 'modulo', abas: [['provedores', 'Provedores e chaves'], ['modelos', 'Modelos'], ['orcamento', 'Orçamento'], ['uso', 'Uso']] },
    { id: 'acervo', titulo: 'Acervo', resumo: 'Regras dos documentos, leitura e busca com IA e de onde vêm os documentos.', parte: 'acervo', liga: true, abas: [['acervo', 'Acervo'], ['acervo_ia', 'IA do acervo'], ['fontes', 'Fontes internas'], ['pastas', 'Pastas da rede']] },
    { id: 'assistente', titulo: 'Assistente', resumo: 'Como o assistente responde, com que agentes e skills, o que lembra e o personagem na tela.', parte: 'assistente', liga: true, abas: [['assistente', 'Assistente'], ['perso', 'Agentes e skills'], ['memoria', 'Memória e retenção'], ['agente', 'Agente na tela']] },
    { id: 'acoes', titulo: 'Ações e integrações', resumo: 'O que o assistente pode fazer nos módulos, as fontes externas e as automações.', parte: 'assistente', abas: [['acoes', 'Ações do assistente'], ['conectores', 'Conectores'], ['automacao', 'Automação']] },
    { id: 'qualidade', titulo: 'Qualidade e governança', resumo: 'Medir as respostas, acompanhar a qualidade e prestar contas.', parte: 'assistente', abas: [['avaliacao', 'Avaliação'], ['qualidade', 'Qualidade'], ['governanca', 'Governança']] },
];

/** Todas as abas, na ordem dos grupos. */
export const ABAS_CONFIG = GRUPOS_CONFIG.flatMap((g) => g.abas);

/** Grupos do órgão: a Análise preliminar (função reservada) entra em Qualidade e governança só onde foi concedida. */
export const gruposDoOrgao = ({ apoio = false } = {}) => (apoio
    ? GRUPOS_CONFIG.map((g) => (g.id === 'qualidade' ? { ...g, abas: [...g.abas, ['analise', 'Análise preliminar']] } : g))
    : GRUPOS_CONFIG);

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
 * Passos essenciais da implantação, com o que já está feito. `estado` vem de
 * laboratorioConfig/estado e `ia` de laboratorioIA/obter (null enquanto o módulo está desligado).
 */
export function passosImplantacao(estado, ia) {
    const lab = estado?.laboratorio || {};
    const plat = ia?.plataforma;
    const temProvedor = Object.keys(ia?.configurados || {}).length > 0 || (plat?.provedores?.length || 0) > 0;
    const listas = [...Object.values(ia?.catalogo || {}), ...Object.values(plat?.catalogo || {})];
    const temModelos = listas.some((l) => Array.isArray(l) && l.length > 0);
    const temOrcamento = Number(ia?.orcamento?.mensal_brl) > 0 || Number(plat?.orcamento_brl) > 0;
    return [
        { id: 'modulo', aba: 'modulo', titulo: 'Ligar o módulo', feito: !!lab.ativo, obrigatorio: true },
        { id: 'provedor', aba: 'provedores', titulo: 'Provedor e chave', feito: temProvedor, obrigatorio: true },
        { id: 'modelos', aba: 'modelos', titulo: 'Modelos marcados', feito: temModelos, obrigatorio: true },
        { id: 'orcamento', aba: 'orcamento', titulo: 'Orçamento do mês', feito: temOrcamento, obrigatorio: true },
        { id: 'acervo', aba: 'acervo', titulo: 'Acervo ligado', feito: !!lab.ativo && !!lab.acervo?.ativo, obrigatorio: false },
        { id: 'assistente', aba: 'assistente', titulo: 'Assistente ligado', feito: !!lab.ativo && !!lab.assistente?.ativo, obrigatorio: false },
    ];
}
