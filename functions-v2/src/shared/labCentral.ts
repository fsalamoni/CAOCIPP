// ============================================================================
// Laboratório, 6.71: o assistente enxerga a própria operação (docs/LABORATORIO.md).
// O assistente é a IA central do órgão: tem de saber o que a IA está fazendo
// (tarefas, fila do acervo, erros, custo), como o Laboratório está configurado e
// o que existe na plataforma. Aqui fica só o que é puro: o catálogo das operações,
// a conta do andamento (a mesma da barra "IA", src/lib/tarefasIA.js), o texto que
// vai aos modelos e o mapa do SIGO. Quem lê o banco é laboratorio/central.ts,
// com a identidade de quem perguntou. Testado em test/labCentral.test.js.
// ============================================================================

export interface OperacaoIA { id: string; args: string; descricao: string }

/** Sempre disponíveis ao orquestrador (não dependem do perfil): o que cada pessoa vê é conferido na leitura. */
export const OPS_OPERACAO: OperacaoIA[] = [
    { id: 'ia_andamento', args: '{"texto":"nome da tarefa (opcional)"}', descricao: 'o que a IA do órgão está fazendo AGORA: tarefas em andamento, paradas ou terminadas (análise do acervo, respostas, análise preliminar, avaliação), fila do acervo, pausas e o motivo, e o diagnóstico (andando, parada, travada)' },
    { id: 'ia_tarefa', args: '{"tarefa":"id ou nome da tarefa"}', descricao: 'uma tarefa de análise arquivo por arquivo: em que etapa cada um está, quais deram erro e por quê' },
    { id: 'ia_erros', args: '{"dias":7}', descricao: 'erros recentes da IA: documentos do acervo com erro (com o motivo) e chamadas a modelos que falharam' },
    { id: 'ia_uso', args: '{"mes":"AAAA-MM (opcional)"}', descricao: 'gasto e chamadas de IA no mês, orçamento, por pessoa, modelo e finalidade (só para quem configura o Laboratório)' },
    { id: 'laboratorio_situacao', args: '{}', descricao: 'como o Laboratório está no órgão: partes ligadas, passos que faltam, modelos escolhidos, ações que o assistente pode fazer, automações, pastas da rede e fontes internas' },
];
export const OP_OPERACAO = new Map(OPS_OPERACAO.map((o) => [o.id, o]));

/** Instrução ao orquestrador: nada sobre o andamento da IA fica sem consulta. */
export const REGRA_OPERACAO = 'Você é a IA central do órgão. Pergunta sobre o andamento, a situação, os erros, o custo ou a configuração da IA, das análises do acervo ou do Laboratório: consulte ia_andamento (e ia_tarefa, ia_erros, ia_uso, laboratorio_situacao) ANTES de finalizar. Nunca finalize dizendo que não há informação sem ter consultado.';

/** Ao redator: o resultado dessas consultas é fato do sistema, lido agora. */
export const REGRA_REDATOR = 'Fontes "IA do órgão" e "Laboratório" são leituras AO VIVO do sistema: responda com os números e a situação que elas trazem (andando, pausada, travada, concluída), diga o motivo quando houver e o que a pessoa pode fazer. Se a pessoa pedir para retomar, cancelar ou ajustar e não houver ação preparada, diga onde isso se faz na tela.';

/** A pergunta é sobre o andamento do que a IA está fazendo? (consulta ia_andamento antes do orquestrador) */
export function perguntaSobreAndamento(pergunta: string): boolean {
    const p = String(pergunta || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const estado = /(andamento|evolucao|progresso|situacao|status|trav|parou|parad|pausad|fila|como (esta|estao|vai|vao|anda|andam)|termin|acabou|falt|retom|demor|erro)/.test(p);
    const alvo = /(analis|acervo|tarefa|\bia\b|inteligencia artificial|fila|indexa|processamento|organizar)/.test(p);
    return estado && alvo;
}

// ---------------------------------------------------------------- andamento (igual a src/lib/tarefasIA.js)

export const PARADA_MS = 15 * 60_000;
export const ms = (t: any): number => (t?.toMillis ? t.toMillis() : t instanceof Date ? t.getTime() : Number(t) || 0);

export type SituacaoTarefa = 'andando' | 'parada' | 'lote' | 'pausada' | 'concluida' | 'com_erros' | 'cancelada';
export interface Andamento { total: number; feitos: number; erros: number; cancelados: number; prontos: number; faltam: number; pct: number; decorrido: number; desde_ultimo: number; restante: number | null; situacao: SituacaoTarefa }

export function andamento(t: Record<string, any>, agora: number): Andamento {
    const total = Math.max(0, Number(t.total) || 0);
    const feitos = Number(t.feitos) || 0;
    const erros = Number(t.erros) || 0;
    const cancelados = Number(t.cancelados) || 0;
    const prontos = Math.min(total, feitos + erros + cancelados);
    const faltam = total - prontos;
    const inicio = ms(t.criado_em) || agora;
    const ultimo = ms(t.atualizado_em) || inicio;
    const decorrido = Math.max(0, agora - inicio);
    const ritmo = feitos + erros > 0 ? decorrido / (feitos + erros) : null;
    const situacao: SituacaoTarefa = faltam === 0 ? (erros ? 'com_erros' : t.cancelada_em ? 'cancelada' : 'concluida')
        : t.pausa ? 'pausada' : agora - ultimo > PARADA_MS ? (t.lote ? 'lote' : 'parada') : 'andando';
    return { total, feitos, erros, cancelados, prontos, faltam, pct: total ? Math.round((prontos / total) * 100) : 100, decorrido, desde_ultimo: Math.max(0, agora - ultimo), restante: faltam && ritmo ? Math.round(ritmo * faltam) : null, situacao };
}

export function duracao(msTotal: number): string {
    const s = Math.round((Number(msTotal) || 0) / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    return h < 48 ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${Math.round(h / 24)} dia(s)`;
}

const NOME_TIPO: Record<string, string> = { analise: 'Análise do acervo', assistente: 'Resposta do assistente', apoio: 'Análise preliminar', avaliacao: 'Avaliação' };
const UNIDADE: Record<string, string> = { analise: 'documento(s)', assistente: 'etapa(s)', apoio: 'passo(s)', avaliacao: 'caso(s)' };
const DIAGNOSTICO: Record<SituacaoTarefa, string> = {
    andando: 'ANDANDO',
    parada: 'TRAVADA? sem avanço há mais de 15 minutos',
    lote: 'NO LOTE DO PROVEDOR (mais barato; pode levar até 24 h, é esperado)',
    pausada: 'PAUSADA pelo servidor',
    concluida: 'CONCLUÍDA',
    com_erros: 'TERMINOU COM ERROS',
    cancelada: 'CANCELADA',
};

/** Uma tarefa em uma linha, para os modelos. */
export function linhaTarefa(t: Record<string, any> & { id: string }, agora: number, comDono: boolean): string {
    const a = andamento(t, agora);
    const tipo = String(t.tipo || 'analise');
    return [
        `«${t.nome || NOME_TIPO[tipo] || 'Tarefa'}» (${NOME_TIPO[tipo] || tipo}${comDono && t.por ? `, pedida por ${t.por}` : ''}${t.origem ? ', automática' : ''}; id ${t.id})`,
        `${DIAGNOSTICO[a.situacao]}`,
        `${a.pct}%: ${a.feitos} de ${a.total} ${UNIDADE[tipo] || 'item(ns)'} feito(s)${a.erros ? `, ${a.erros} com erro` : ''}${a.cancelados ? `, ${a.cancelados} cancelado(s)` : ''}${a.faltam ? `, faltam ${a.faltam}` : ''}`,
        `pedida há ${duracao(a.decorrido)}`,
        a.faltam ? `último avanço há ${duracao(a.desde_ultimo)}` : '',
        a.faltam && a.restante && a.situacao === 'andando' ? `previsão de término em ${duracao(a.restante)}` : '',
        a.faltam && t.etapa ? `agora: ${String(t.etapa).slice(0, 120)}` : '',
        t.pausa && a.faltam ? `motivo da pausa: ${String(t.pausa).slice(0, 300)}` : '',
        t.ultimo_erro ? `erro: ${String(t.ultimo_erro).slice(0, 300)}` : '',
    ].filter(Boolean).join(' | ');
}

/** O que fazer com uma tarefa que não anda, para a resposta orientar (e o assistente propor a ação certa). */
export function orientacao(a: Andamento, t: Record<string, any>): string {
    if (a.situacao === 'pausada') return 'A fila volta sozinha em até 5 minutos depois que a causa for corrigida (orçamento do mês, limite da pessoa, chave ou modelo); os documentos continuam na fila.';
    if (a.situacao === 'parada') return ehAnalise(t) ? 'Pode ser a fila aguardando a próxima rodada (roda a cada poucos minutos) ou documentos presos: a ação ia_retomar repõe na fila o que ficou com erro ou sem análise.' : 'A ação pode ter sido interrompida (página fechada ou tempo esgotado); peça de novo se precisar.';
    if (a.situacao === 'com_erros') return ehAnalise(t) ? 'A ação ia_retomar repõe na fila os documentos com erro, depois de corrigida a causa.' : '';
    return '';
}
export const ehAnalise = (t: Record<string, any>) => !t?.tipo || t.tipo === 'analise';

/** Tarefas que interessam: as que faltam e as terminadas há menos de `dias`, mais novas primeiro. */
export function tarefasRecentes<T extends Record<string, any>>(l: T[], agora: number, dias = 3): T[] {
    return l.filter((t) => andamento(t, agora).faltam > 0 || agora - (ms(t.atualizado_em) || ms(t.criado_em)) < dias * 86_400_000)
        .sort((x, y) => ms(y.criado_em) - ms(x.criado_em));
}

/** Motivos de erro agrupados (os documentos costumam falhar pelo mesmo motivo). */
export function agruparMotivos(motivos: string[], max = 6): Array<[string, number]> {
    const m = new Map<string, number>();
    for (const x of motivos) { const k = String(x || 'sem motivo registrado').replace(/\s+/g, ' ').trim().slice(0, 160); m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, max);
}

// ---------------------------------------------------------------- mapa do SIGO

/** O que cada parte da plataforma faz e onde fica, para o assistente orientar (sem inventar tela). */
const MAPA: Array<[string, string, string]> = [
    ['consultas', 'Consultas', 'registros de consultas recebidas, com painel por fase (aba Consultas e Painel de Consultas do órgão)'],
    ['expedientes', 'Expedientes', 'expedientes do órgão, com painel por fase (abas Expedientes e Painel de Expedientes)'],
    ['parcerias', 'Parcerias', 'termos, convênios e acordos com vigência e avisos de vencimento (abas Parcerias e Painel de Parcerias)'],
    ['processo_eletronico', 'Processo Eletrônico', 'processos com rito em fases, autos, minutas, assinatura, prazos, tramitação entre unidades, sessões e audiências (página Processo Eletrônico)'],
    ['fluxo_recursal', 'Fluxo Recursal', 'painel dos recursos em andamento por coluna, ligado ao Processo Eletrônico'],
    ['jurimetria', 'Jurimetria', 'base de júris com resultados e contagens'],
    ['panorama', 'Panorama', 'bases de dados do órgão em tabelas e gráficos, próprias ou ligadas aos módulos'],
    ['calendario', 'Calendário de Vencimentos', 'datas e prazos dos módulos num calendário'],
    ['estrutura', 'Estrutura e equipes', 'órgãos internos, unidades, lotações e funções (Painel Administrativo › Estrutura e equipes)'],
];
const MAPA_LAB = 'Laboratório: Acervo (biblioteca de documentos com análise por IA, busca por palavras e por sentido, pastas da rede e Google Drive), Assistente (esta conversa; perfis, agentes, skills, memória, projetos), Agente na tela (o assistente num painel sobre qualquer página), Automação (ações automáticas, scripts e Conector de PC). Tudo se configura em Painel Administrativo › Laboratório, em 6 grupos: Início, IA e custos, Acervo, Assistente, Ações e integrações, Qualidade e governança. O botão "IA" do cabeçalho mostra as tarefas da IA ao vivo.';

/** Bloco fixo e curto: o que o órgão tem ligado e onde cada coisa fica. `ativos`: grupos ligados no órgão. */
export function mapaSigo(ativos: Record<string, boolean>, lab: { acervo: boolean; assistente: boolean; agente: boolean }): string {
    const on = MAPA.filter(([k]) => ativos[k] === true);
    const off = MAPA.filter(([k]) => ativos[k] !== true).map(([, n]) => n);
    return [
        'MAPA DO SIGO (a plataforma em que você roda; use para orientar onde cada coisa fica, sem inventar telas):',
        ...on.map(([, n, d]) => `- ${n}: ${d}.`),
        off.length ? `- Desligados neste órgão: ${off.join(', ')}.` : '',
        `- ${MAPA_LAB} Ligados aqui: ${[lab.acervo && 'Acervo', lab.assistente && 'Assistente', lab.agente && 'Agente na tela'].filter(Boolean).join(', ') || 'nada'}.`,
        '- Painel Administrativo do órgão: identidade, páginas e módulos, membros e convites, atribuições especiais, regras e automação. Ajuda (menu lateral) tem os guias.',
    ].filter(Boolean).join('\n');
}
