// Espelho, para a tela, das regras de documentos dos registros
// (functions-v2/src/shared/registroDocumentos.ts): fases de cada módulo e a
// configuração padrão. O servidor confere tudo de novo.

export const FASES_DOCUMENTOS = {
    processes: ['Pendente', 'Em elaboração', 'Aguarda retorno de terceiros', 'Em revisão', 'Revisadas', 'Na pasta'],
    expedientes: ['Pendente', 'Em elaboração', 'Aguarda retorno de terceiros', 'Em revisão', 'Revisadas', 'Na pasta'],
    parcerias: ['Pendente', 'Em análise', 'Em revisão', 'Revisadas', 'Aguarda Terceiros', 'Parcerias', 'Extintos'],
};

/** Como a fase aparece no Kanban (Consultas e Expedientes chamam "Em elaboração" de "Em Análise"). */
export const nomeDaFase = (modulo, fase) => (modulo !== 'parcerias' && fase === 'Em elaboração' ? 'Em análise (Em elaboração)' : fase);

export function regraDocumentos(organization, modulo) {
    const salvo = organization?.documentosRegistros?.[modulo] || {};
    return {
        enabled: salvo.enabled === true,
        fases_elaboracao: salvo.fases_elaboracao || [modulo === 'parcerias' ? 'Em análise' : 'Em elaboração'],
        fases_aprovacao: salvo.fases_aprovacao || ['Em revisão'],
        quem_redige: salvo.quem_redige || 'equipe',
        atribuicoes_redige: salvo.atribuicoes_redige || [],
        quem_aprova: salvo.quem_aprova || 'gestor',
        atribuicoes_aprova: salvo.atribuicoes_aprova || [],
        assinatura: salvo.assinatura || 'opcional',
    };
}

/** "Chefe, Coordenador" → ['Chefe', 'Coordenador'] (sem vazios nem repetidos). */
export const listaDeAtribuicoes = (texto) => [...new Set(String(texto || '').split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 20);
