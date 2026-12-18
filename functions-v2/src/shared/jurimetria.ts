// ============================================================================
// JURIMETRIA — regras compartilhadas do módulo (flag: jurimetria_enabled)
// ----------------------------------------------------------------------------
// Espelha `src/constants/jurimetria.js` no frontend. O SERVIDOR é a fonte da
// verdade: tudo que chega do cliente passa pelos sanitizadores daqui antes de
// ser gravado.
//
// Mantenha as chaves e os defaults em sincronia entre os dois arquivos.
// ============================================================================

import { EprocConfig, EPROC_PADRAO, sanitizeEproc } from './eprocPauta';
import { FechamentoConfig, FECHAMENTO_PADRAO, sanitizeFechamento } from './tribunal/fechamentoConfig';

// ----------------------------------------------------------------------------
// Listas oficiais (origem: planilha do CAOJúri — MP/RS)
// ----------------------------------------------------------------------------

export const JURIMETRIA_RESULTADOS: string[] = [
    'PROCEDÊNCIA',
    'PARCIAL PROCEDÊNCIA (QUALIFICADORA)',
    'PARCIAL PROCEDÊNCIA (OUTROS)',
    'PARCIAL PROCEDÊNCIA – MP',
    'IMPROCEDÊNCIA',
    'IMPROCEDÊNCIA-MP',
    'DESCLASSIFICAÇÃO',
    'DESCLASSIFICAÇÃO-MP',
    'DISSOLUÇÃO',
];

/**
 * Variações de grafia aceitas na importação. As chaves são comparadas já
 * normalizadas (sem acento, minúsculas, espaços colapsados).
 */
export const JURIMETRIA_RESULTADO_ALIASES: Record<string, string> = {
    'parcial (qualificadora)': 'PARCIAL PROCEDÊNCIA (QUALIFICADORA)',
    'parcial qualificadora': 'PARCIAL PROCEDÊNCIA (QUALIFICADORA)',
    'parcial (outros)': 'PARCIAL PROCEDÊNCIA (OUTROS)',
    'parcial outros': 'PARCIAL PROCEDÊNCIA (OUTROS)',
    'parcial-mp': 'PARCIAL PROCEDÊNCIA – MP',
    'parcial mp': 'PARCIAL PROCEDÊNCIA – MP',
    'parcial procedencia - mp': 'PARCIAL PROCEDÊNCIA – MP',
    'parcial procedencia mp': 'PARCIAL PROCEDÊNCIA – MP',
    'procedencia': 'PROCEDÊNCIA',
    'improcedencia': 'IMPROCEDÊNCIA',
    'improcedencia-mp': 'IMPROCEDÊNCIA-MP',
    'improcedencia mp': 'IMPROCEDÊNCIA-MP',
    'desclassificacao': 'DESCLASSIFICAÇÃO',
    'desclassificacao-mp': 'DESCLASSIFICAÇÃO-MP',
    'desclassificacao mp': 'DESCLASSIFICAÇÃO-MP',
    'dissolucao': 'DISSOLUÇÃO',
    'dissolvido': 'DISSOLUÇÃO',
    'dissolvida': 'DISSOLUÇÃO',
    'conselho dissolvido': 'DISSOLUÇÃO',
};

export interface JurimetriaTipo {
    sigla: string;
    descricao: string;
}

export const JURIMETRIA_TIPOS: JurimetriaTipo[] = [
    { sigla: 'CM', descricao: 'CONTRA MENOR' },
    { sigla: 'CP', descricao: 'CONTRA POLICIAIS' },
    { sigla: 'D', descricao: 'DOMÉSTICO (GERAL)' },
    { sigla: 'F', descricao: 'FEMINICÍDIO' },
    { sigla: 'FC', descricao: 'FATOS DO COTIDIANO' },
    { sigla: 'PP', descricao: 'PRATICADO POR POLICIAL' },
    { sigla: 'T', descricao: 'TRÁFICO' },
];

export const JURIMETRIA_PONTUACAO_PADRAO: Record<string, number> = {
    'PROCEDÊNCIA': 1.0,
    'PARCIAL PROCEDÊNCIA (QUALIFICADORA)': 0.75,
    'PARCIAL PROCEDÊNCIA (OUTROS)': 0.5,
    'PARCIAL PROCEDÊNCIA – MP': 1.0,
    'IMPROCEDÊNCIA': 0.0,
    'IMPROCEDÊNCIA-MP': 1.0,
    'DESCLASSIFICAÇÃO': 0.25,
    'DESCLASSIFICAÇÃO-MP': 1.0,
    'DISSOLUÇÃO': 0.0,
};

export const JURIMETRIA_DISSOLUCAO_RESULTADOS: string[] = ['DISSOLUÇÃO'];

/**
 * Comarcas do Rio Grande do Sul, no formato "Nome (código)". Usada como lista
 * oficial padrão quando o órgão não configurou a sua.
 */
export const JURIMETRIA_COMARCAS: string[] = [
    'Agudo (0154)', 'Alegrete (0002)', 'Alvorada (0003)', 'Antônio Prado (0079)',
    'Arroio do Meio (0080)', 'Arroio do Tigre (0143)', 'Arroio Grande (0081)',
    'Arvorezinha (0082)', 'Augusto Pestana (0149)', 'Bagé (0004)',
    'Barra do Ribeiro (0140)', 'Bento Gonçalves (0005)', 'Bom Jesus (0083)',
    'Butiá (0084)', 'Caçapava do Sul (0040)', 'Cacequi (0085)',
    'Cachoeira do Sul (0006)', 'Cachoeirinha (0086)', 'Camaquã (0007)',
    'Campina das Missões (0150)', 'Campo Bom (0087)', 'Campo Novo (0088)',
    'Candelária (0089)', 'Canela (0041)', 'Canguçu (0042)', 'Canoas (0008)',
    'Capão da Canoa (0141)', 'Carazinho (0009)', 'Carlos Barbosa (0144)',
    'Casca (0090)', 'Catuípe (0091)', 'Caxias do Sul (0010)', 'Cerro Largo (0043)',
    'Charqueadas (0156)', 'Constantina (0092)', 'Coronel Bicaco (0093)',
    'Crissiumal (0094)', 'Cruz Alta (0011)', 'Dois Irmãos (0145)',
    'Dom Pedrito (0012)', 'Eldorado do Sul (0165)', 'Encantado (0044)',
    'Encruzilhada do Sul (0045)', 'Erechim (0013)', 'Espumoso (0046)',
    'Estância Velha (0095)', 'Esteio (0014)', 'Estrela (0047)',
    'Farroupilha (0048)', 'Faxinal do Soturno (0096)', 'Feliz (0146)',
    'Flores da Cunha (0097)', 'Frederico Westphalen (0049)', 'Garibaldi (0051)',
    'Gaurama (0098)', 'General Câmara (0099)', 'Getúlio Vargas (0050)',
    'Giruá (0100)', 'Gramado (0101)', 'Gravataí (0015)', 'Guaíba (0052)',
    'Guaporé (0053)', 'Guarani das Missões (0102)', 'Herval (0103)',
    'Horizontina (0104)', 'Ibirubá (0105)', 'Igrejinha (0142)', 'Ijuí (0016)',
    'Iraí (0106)', 'Itaqui (0054)', 'Ivoti (0166)', 'Jaguarão (0055)',
    'Jaguari (0107)', 'Júlio de Castilhos (0056)', 'Lagoa Vermelha (0057)',
    'Lajeado (0017)', 'Lavras do Sul (0108)', 'Marau (0109)',
    'Marcelino Ramos (0110)', 'Montenegro (0018)', 'Mostardas (0111)',
    'Não-Me-Toque (0112)', 'Nonoai (0113)', 'Nova Petrópolis (0114)',
    'Nova Prata (0058)', 'Novo Hamburgo (0019)', 'Osório (0059)',
    'Palmares do Sul (0151)', 'Palmeira das Missões (0020)', 'Panambi (0060)',
    'Parobé (0157)', 'Passo Fundo (0021)', 'Pedro Osório (0115)',
    'Pelotas (0022)', 'Pinheiro Machado (0117)', 'Piratini (0118)',
    'Planalto (0116)', 'Portão (0155)', 'Porto Alegre (0001)',
    'Porto Xavier (0119)', 'Quaraí (0061)', 'Restinga Seca (0147)',
    'Rio Grande (0023)', 'Rio Pardo (0024)', 'Rodeio Bonito (0158)',
    'Ronda Alta (0148)', 'Rosário do Sul (0062)', 'Salto do Jacuí (0161)',
    'Sananduva (0120)', 'Santa Bárbara do Sul (0121)', 'Santa Cruz do Sul (0026)',
    'Santa Maria (0027)', 'Santa Rosa (0028)', 'Santa Vitória do Palmar (0063)',
    'Santana do Livramento (0025)', 'Santiago (0064)', 'Santo Ângelo (0029)',
    'Santo Antônio da Patrulha (0065)', 'Santo Antônio das Missões (0122)',
    'Santo Augusto (0123)', 'Santo Cristo (0124)', 'São Borja (0030)',
    'São Francisco de Assis (0125)', 'São Francisco de Paula (0066)',
    'São Gabriel (0031)', 'São Jerônimo (0032)', 'São José do Norte (0126)',
    'São José do Ouro (0127)', 'São Leopoldo (0033)', 'São Lourenço do Sul (0067)',
    'São Luiz Gonzaga (0034)', 'São Marcos (0128)', 'São Pedro do Sul (0129)',
    'São Sebastião do Caí (0068)', 'São Sepé (0130)', 'São Valentim (0152)',
    'São Vicente do Sul (0131)', 'Sapiranga (0132)', 'Sapucaia do Sul (0035)',
    'Sarandi (0069)', 'Seberi (0133)', 'Sobradinho (0134)', 'Soledade (0036)',
    'Tapejara (0135)', 'Tapera (0136)', 'Tapes (0137)', 'Taquara (0070)',
    'Taquari (0071)', 'Tenente Portela (0138)', 'Terra de Areia (0163)',
    'Teutônia (0159)', 'Torres (0072)', 'Tramandaí (0073)', 'Três Coroas (0164)',
    'Três de Maio (0074)', 'Três Passos (0075)', 'Tribunal de Justiça (0700)',
    'Triunfo (0139)', 'Tucunduva (0153)', 'Tupanciretã (0076)',
    'Turmas Recursais (0710)', 'Uruguaiana (0037)', 'Vacaria (0038)',
    'Venâncio Aires (0077)', 'Vera Cruz (0160)', 'Veranópolis (0078)',
    'Viamão (0039)',
];

// ----------------------------------------------------------------------------
// Realização da sessão
// ----------------------------------------------------------------------------
// Espelha JURIMETRIA_REALIZACOES no frontend. Ausente = 'realizado', que era o
// comportamento antes do campo existir: nenhum júri já gravado muda de sentido.
//
// A LISTA de opções é do órgão (`jurimetriaSettings.realizacoes`), mas o
// COMPORTAMENTO de cada opção é sempre um dos quatro abaixo — é ele que decide
// a regra de data, de justificativa e se a sessão entra nas análises.
//   - opções nativas: o valor gravado é o próprio comportamento;
//   - opções criadas pelo órgão: o valor é `comportamento:chave`. O
//     comportamento faz parte do valor, então nunca muda depois de gravado e
//     nenhum júri antigo é reclassificado por uma edição da lista.
// Opções não são apagadas, só desativadas: júris gravados nunca ficam órfãos.

export const JURIMETRIA_REALIZACAO_PADRAO = 'realizado';

export type JuriComportamento = 'realizado' | 'pendente' | 'redesignado' | 'cancelado';

/** Valor gravado no júri: um comportamento ou `comportamento:chave`. */
export type JuriRealizacao = string;

export const JURIMETRIA_COMPORTAMENTOS: JuriComportamento[] = [
    'realizado', 'pendente', 'redesignado', 'cancelado',
];

/** Valores nativos (um por comportamento). */
export const JURIMETRIA_REALIZACAO_VALUES: JuriRealizacao[] = [...JURIMETRIA_COMPORTAMENTOS];

/** Comportamentos em que a sessão NÃO aconteceu na data prevista. */
export const JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA: JuriComportamento[] = [
    'redesignado', 'cancelado',
];

export interface JurimetriaRealizacaoOpcao {
    value: string;
    label: string;
    comportamento: JuriComportamento;
    descricao: string;
    ativa: boolean;
}

export const JURIMETRIA_REALIZACOES_PADRAO: JurimetriaRealizacaoOpcao[] = [
    { value: 'realizado', label: 'Realizado', comportamento: 'realizado', descricao: 'A sessão ocorreu e produziu um resultado.', ativa: true },
    { value: 'pendente', label: 'Pendente', comportamento: 'pendente', descricao: 'A sessão ainda não ocorreu: a data informada é a data prevista.', ativa: true },
    { value: 'redesignado', label: 'Redesignado', comportamento: 'redesignado', descricao: 'A sessão não ocorreu na data prevista e foi remarcada para uma nova data.', ativa: true },
    { value: 'cancelado', label: 'Cancelado', comportamento: 'cancelado', descricao: 'A sessão foi cancelada e não tem nova data marcada.', ativa: true },
];

const VALOR_PERSONALIZADO = /^(realizado|pendente|redesignado|cancelado):([a-z0-9_]{1,40})$/;

/** Comportamento de um valor de realização (ausente ou desconhecido = realizado). */
export function comportamentoDaRealizacao(value: unknown): JuriComportamento {
    const v = String(value ?? '').trim();
    if ((JURIMETRIA_COMPORTAMENTOS as string[]).includes(v)) return v as JuriComportamento;
    const m = VALOR_PERSONALIZADO.exec(v);
    return m ? (m[1] as JuriComportamento) : 'realizado';
}

/**
 * Normaliza o valor recebido para um valor de opção. Aceita o valor gravado,
 * o rótulo da opção (útil na planilha) e as variações comuns de planilha;
 * qualquer coisa fora disso vira o padrão.
 */
export function normalizeRealizacao(
    raw: unknown,
    opcoes: JurimetriaRealizacaoOpcao[] = JURIMETRIA_REALIZACOES_PADRAO
): JuriRealizacao {
    return reconhecerRealizacao(raw, opcoes) ?? JURIMETRIA_REALIZACAO_PADRAO;
}

/**
 * Como `normalizeRealizacao`, mas sem padrão: vazio ou irreconhecível devolve
 * null. A importação usa esta: célula vazia não informa nada e valor estranho
 * não pode virar "realizado" calado.
 */
export function reconhecerRealizacao(
    raw: unknown,
    opcoes: JurimetriaRealizacaoOpcao[] = JURIMETRIA_REALIZACOES_PADRAO
): JuriRealizacao | null {
    const bruto = String(raw ?? '').trim();
    if (!bruto) return null;
    if (opcoes.some((o) => o.value === bruto)) return bruto;
    if ((JURIMETRIA_COMPORTAMENTOS as string[]).includes(bruto) || VALOR_PERSONALIZADO.test(bruto)) {
        return bruto;
    }
    const norm = normalizeText(raw);
    const porRotulo = opcoes.find((o) => normalizeText(o.label) === norm);
    if (porRotulo) return porRotulo.value;
    // Variações comuns de planilha.
    if (['realizada', 'realizado', 'sim', 'ok', 'concluido', 'concluida', 'julgado'].includes(norm)) {
        return 'realizado';
    }
    if (['pendente', 'a realizar', 'aguardando', 'aguardando sessao', 'agendado', 'agendada',
        'designado', 'designada', 'previsto', 'prevista'].includes(norm)) {
        return 'pendente';
    }
    if (['redesignada', 'redesignado', 'remarcado', 'remarcada', 'adiado', 'adiada'].includes(norm)) {
        return 'redesignado';
    }
    if (['cancelada', 'cancelado', 'nao realizado', 'nao realizada', 'desmarcado', 'desmarcada'].includes(norm)) {
        return 'cancelado';
    }
    return null;
}

/** Opção correspondente a um valor (nativa como rede de segurança). */
export function opcaoDaRealizacao(
    value: unknown,
    opcoes: JurimetriaRealizacaoOpcao[] = JURIMETRIA_REALIZACOES_PADRAO
): JurimetriaRealizacaoOpcao {
    const v = String(value ?? '').trim() || JURIMETRIA_REALIZACAO_PADRAO;
    const achada = opcoes.find((o) => o.value === v);
    if (achada) return achada;
    const comportamento = comportamentoDaRealizacao(v);
    const nativa = JURIMETRIA_REALIZACOES_PADRAO.find((o) => o.value === comportamento)!;
    return { ...nativa, value: v, label: v.includes(':') ? v.split(':')[1] : nativa.label };
}

/**
 * Lista de opções do órgão. As quatro nativas estão sempre presentes (podem
 * ser renomeadas e desativadas, nunca removidas), e pelo menos uma fica ativa.
 * O comportamento vem do valor, nunca do que o cliente mandou.
 */
export function sanitizeRealizacoes(value: unknown): JurimetriaRealizacaoOpcao[] {
    const raw = Array.isArray(value) ? value : [];
    const out: JurimetriaRealizacaoOpcao[] = [];
    const vistos = new Set<string>();
    for (const item of raw.slice(0, 40)) {
        if (!item || typeof item !== 'object') continue;
        const it = item as Record<string, unknown>;
        const v = String(it.value ?? '').trim();
        const nativa = JURIMETRIA_REALIZACOES_PADRAO.find((o) => o.value === v);
        if (!nativa && !VALOR_PERSONALIZADO.test(v)) continue;
        if (vistos.has(v)) continue;
        vistos.add(v);
        const label = String(it.label ?? '').trim().slice(0, 60);
        out.push({
            value: v,
            label: label || nativa?.label || v.split(':')[1],
            comportamento: comportamentoDaRealizacao(v),
            descricao: String(it.descricao ?? '').trim().slice(0, 300),
            ativa: it.ativa !== false,
        });
    }
    for (const nativa of JURIMETRIA_REALIZACOES_PADRAO) {
        if (!vistos.has(nativa.value)) out.push({ ...nativa });
    }
    if (!out.some((o) => o.ativa)) {
        out.find((o) => o.value === JURIMETRIA_REALIZACAO_PADRAO)!.ativa = true;
    }
    return out;
}

/** Uma entrada do histórico de datas do júri. */
export interface JuriDateHistoryEntry {
    /** Data que valia antes da mudança ('' quando não havia). */
    from: string;
    /** Data que passou a valer ('' no cancelamento). */
    to: string;
    /** Realização que motivou a mudança ('' = não informada na importação). */
    realizacao: JuriRealizacao | '';
    /** Justificativa informada por quem alterou. */
    justificativa: string;
    changed_at: string;
    user_id: string;
    user_name: string;
}

/** Resultado de uma transição de realização já validada. */
export interface RealizacaoTransition {
    /** Mensagem de erro quando a transição é inválida (nada mais é usado). */
    error?: string;
    /** Realização final. */
    realizacao: JuriRealizacao;
    /** Data do júri final ('' quando cancelado). */
    dataJuri: string;
    /** Justificativa final (vazia quando realizado). */
    justificativa: string;
    /** Entrada a acrescentar ao histórico de datas (null quando a data não mudou). */
    historyEntry: JuriDateHistoryEntry | null;
    /** Descrição para o registro de atividades do júri. */
    logAction: string;
}

/**
 * Regra central do campo Realização.
 *
 * Cada opção tem um de quatro comportamentos, e cada um trata a DATA de um jeito:
 *   - realizado   → a data é a data em que a sessão ocorreu;
 *   - pendente    → a sessão ainda não ocorreu: a data é a data PREVISTA;
 *   - redesignado → a sessão não ocorreu e foi remarcada: a data passa a ser a
 *                   NOVA data, e a anterior vai para o histórico;
 *   - cancelado   → a sessão não ocorreu e não tem nova data: a data fica
 *                   VAZIA e a anterior vai para o histórico.
 *
 * Em redesignação e cancelamento a justificativa é obrigatória — é o que
 * explica, meses depois, por que aquela pauta não virou julgamento.
 *
 * TODA mudança de data gera entrada no histórico, inclusive a simples correção
 * de uma data digitada errada: o histórico é o registro do que foi alterado.
 *
 * Uma opção desativada pelo órgão não pode ser escolhida de novo, mas o júri
 * que já a tem continua editável normalmente.
 */
export function resolveRealizacaoChange(params: {
    currentRealizacao?: unknown;
    currentDate?: unknown;
    nextRealizacao?: unknown;
    nextDate?: unknown;
    justificativa?: unknown;
    userId: string;
    userName: string;
    /** true na criação: não há data anterior, então não se cobra "data nova". */
    isCreate?: boolean;
    /** Opções do órgão (padrão: as nativas). */
    opcoes?: JurimetriaRealizacaoOpcao[];
}): RealizacaoTransition {
    const opcoes = params.opcoes || JURIMETRIA_REALIZACOES_PADRAO;
    const currentRealizacao = normalizeRealizacao(
        params.currentRealizacao ?? JURIMETRIA_REALIZACAO_PADRAO, opcoes
    );
    const currentDate = parseJuriDate(params.currentDate) || '';
    const realizacao = normalizeRealizacao(params.nextRealizacao ?? currentRealizacao, opcoes);
    const nextDate = parseJuriDate(params.nextDate) || '';
    const justificativa = String(params.justificativa ?? '').trim().slice(0, 1000);

    const comportamentoAtual = comportamentoDaRealizacao(currentRealizacao);
    const comportamento = comportamentoDaRealizacao(realizacao);
    const opcao = opcaoDaRealizacao(realizacao, opcoes);
    const exigeJustificativa = JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA.includes(comportamento);
    const mudouRealizacao = realizacao !== currentRealizacao;
    const mudouComportamento = comportamento !== comportamentoAtual;

    const fail = (error: string): RealizacaoTransition => ({
        error, realizacao, dataJuri: currentDate, justificativa, historyEntry: null, logAction: '',
    });

    if ((mudouRealizacao || params.isCreate) && !opcao.ativa) {
        return fail(`A opção de realização "${opcao.label}" está desativada nas configurações do órgão.`);
    }

    // A justificativa é cobrada ao ENTRAR no estado. Quem já estava redesignado
    // e só edita a comarca não precisa redigitá-la.
    if (exigeJustificativa && mudouRealizacao && !justificativa) {
        return fail(
            comportamento === 'cancelado'
                ? 'Informe a justificativa do cancelamento.'
                : 'Informe a justificativa da redesignação.'
        );
    }

    let dataJuri: string;
    if (comportamento === 'cancelado') {
        // Cancelado não tem data: a sessão não vai acontecer.
        dataJuri = '';
    } else if (comportamento === 'redesignado') {
        if (!nextDate) return fail('Informe a nova data do júri para a redesignação.');
        if (!params.isCreate && mudouComportamento && nextDate === currentDate) {
            return fail('A nova data da redesignação deve ser diferente da data anterior.');
        }
        dataJuri = nextDate;
    } else if (comportamento === 'pendente') {
        if (!nextDate) return fail('Informe a data prevista do júri.');
        dataJuri = nextDate;
    } else {
        if (!nextDate) return fail('A data do júri é obrigatória e deve ser válida.');
        dataJuri = nextDate;
    }

    const mudouData = dataJuri !== currentDate;

    const historyEntry: JuriDateHistoryEntry | null = (mudouData && !params.isCreate)
        ? {
            from: currentDate,
            to: dataJuri,
            realizacao,
            justificativa,
            changed_at: new Date().toISOString(),
            user_id: params.userId,
            user_name: params.userName,
        }
        : null;

    const fmt = (iso: string) => (iso ? iso.split('-').reverse().join('/') : 'sem data');

    let logAction = '';
    if (mudouRealizacao && comportamento === 'redesignado') {
        logAction = `Júri redesignado de ${fmt(currentDate)} para ${fmt(dataJuri)}`;
    } else if (mudouRealizacao && comportamento === 'cancelado') {
        logAction = `Júri cancelado (data anterior: ${fmt(currentDate)})`;
    } else if (mudouRealizacao && comportamento === 'pendente') {
        logAction = `Júri marcado como pendente (sessão prevista para ${fmt(dataJuri)})`;
    } else if (mudouRealizacao && comportamento === 'realizado') {
        logAction = `Júri marcado como realizado em ${fmt(dataJuri)}`;
    } else if (mudouData) {
        logAction = `Data do júri alterada de ${fmt(currentDate)} para ${fmt(dataJuri)}`;
    }
    // Opção criada pelo órgão: o rótulo dela também vai para o registro.
    if (logAction && mudouRealizacao && realizacao !== comportamento) logAction += ` [${opcao.label}]`;
    if (logAction && justificativa) logAction += ` — ${justificativa}`;

    return {
        realizacao,
        dataJuri,
        // A justificativa só faz sentido enquanto a sessão está redesignada ou
        // cancelada; ao voltar para realizado ela sai do documento (o histórico
        // preserva o texto de cada mudança).
        justificativa: exigeJustificativa ? justificativa : '',
        historyEntry,
        logAction,
    };
}

// ----------------------------------------------------------------------------
// Campos
// ----------------------------------------------------------------------------

/** Campos fixos gravados na raiz do documento `juris/{id}`. */
export const JURIMETRIA_CORE_FIELD_KEYS = [
    'numero_processo',
    'data_juri',
    'realizacao',
    'realizacao_justificativa',
    'comarca',
    'tipo',
    'resultado',
    'promotor',
    'horario_inicio',
    'horario',
    'vara',
    'observacoes',
] as const;

export type JurimetriaCoreFieldKey = (typeof JURIMETRIA_CORE_FIELD_KEYS)[number];

/** Campos obrigatórios que o admin nunca pode ocultar. */
export const JURIMETRIA_LOCKED_FIELD_KEYS: string[] = [
    'numero_processo', 'data_juri', 'realizacao', 'realizacao_justificativa',
];

export const JURIMETRIA_CUSTOM_FIELD_TYPES = new Set([
    'text', 'textarea', 'number', 'date', 'boolean', 'select',
]);

export interface JurimetriaCustomField {
    key: string;
    label: string;
    type: string;
    options: string[];
    required: boolean;
}

/**
 * Cor de fundo da etiqueta de cada espécie de resultado.
 * Espelha `JURIMETRIA_RESULTADO_CORES_PADRAO` em src/constants/jurimetria.js.
 */
export const JURIMETRIA_RESULTADO_CORES_PADRAO: Record<string, string> = {
    'PROCEDÊNCIA': '#93FFC4',
    'PARCIAL PROCEDÊNCIA (QUALIFICADORA)': '#41BFF1',
    'PARCIAL PROCEDÊNCIA (OUTROS)': '#A9DBF1',
    'PARCIAL PROCEDÊNCIA – MP': '#DFF4FD',
    'IMPROCEDÊNCIA': '#FFA3A3',
    'IMPROCEDÊNCIA-MP': '#FFDDDD',
    'DESCLASSIFICAÇÃO': '#F7C7AC',
    'DESCLASSIFICAÇÃO-MP': '#FAE2D6',
    'DISSOLUÇÃO': '#E2E8F0',
};

/** Janela de expediente forense. Espelha JURIMETRIA_EXPEDIENTE_PADRAO. */
export interface JurimetriaExpediente {
    inicio: string;
    fim: string;
    dias: number[];
    feriadosNacionais: boolean;
    feriados: string[];
}

export const JURIMETRIA_EXPEDIENTE_PADRAO: JurimetriaExpediente = {
    inicio: '12:00',
    fim: '19:00',
    dias: [1, 2, 3, 4, 5],
    feriadosNacionais: true,
    feriados: [],
};

export interface JurimetriaSettings {
    comarcas: string[];
    tipos: JurimetriaTipo[];
    resultados: string[];
    pontuacao: Record<string, number>;
    dissolucaoResultados: string[];
    customFields: JurimetriaCustomField[];
    labelOverrides: Record<string, string>;
    hiddenFields: string[];
    importPolicy: 'preserve' | 'update';
    /** Júri já gravado que a planilha muda: 'substituir' (a última planilha prevalece, padrão) ou 'manter'. */
    importDecisao: 'substituir' | 'manter';
    fuzzyThreshold: number;
    requireResponsible: boolean;
    resultadoCores: Record<string, string>;
    expediente: JurimetriaExpediente;
    realizacoes: JurimetriaRealizacaoOpcao[];
    /** Busca de novos júris na pauta pública do eproc (shared/eprocPauta.ts). */
    eproc: EprocConfig;
    /** Fechamento do mês pelo eproc logado (shared/tribunal/fechamentoConfig.ts). */
    fechamento: FechamentoConfig;
}

export const JURIMETRIA_DEFAULT_SETTINGS: JurimetriaSettings = {
    comarcas: JURIMETRIA_COMARCAS,
    tipos: JURIMETRIA_TIPOS,
    resultados: JURIMETRIA_RESULTADOS,
    pontuacao: JURIMETRIA_PONTUACAO_PADRAO,
    dissolucaoResultados: JURIMETRIA_DISSOLUCAO_RESULTADOS,
    customFields: [],
    labelOverrides: {},
    hiddenFields: [],
    importPolicy: 'preserve',
    importDecisao: 'substituir',
    fuzzyThreshold: 0.7,
    requireResponsible: false,
    resultadoCores: JURIMETRIA_RESULTADO_CORES_PADRAO,
    expediente: JURIMETRIA_EXPEDIENTE_PADRAO,
    realizacoes: JURIMETRIA_REALIZACOES_PADRAO,
    eproc: EPROC_PADRAO,
    fechamento: FECHAMENTO_PADRAO,
};

// ----------------------------------------------------------------------------
// Normalização de texto e correspondência aproximada
// ----------------------------------------------------------------------------

/** Minúsculas, sem acento, sem pontuação redundante, espaços colapsados. */
export function normalizeText(value: unknown): string {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[–—]/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Distância de Levenshtein entre duas strings já normalizadas. */
function levenshtein(a: string, b: string): number {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;

    let prev = new Array<number>(b.length + 1);
    let curr = new Array<number>(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;

    for (let i = 1; i <= a.length; i++) {
        curr[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        }
        const tmp = prev;
        prev = curr;
        curr = tmp;
    }
    return prev[b.length];
}

/** Similaridade 0..1 entre dois textos (1 = idênticos após normalização). */
export function similarity(a: string, b: string): number {
    const na = normalizeText(a);
    const nb = normalizeText(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    const maxLen = Math.max(na.length, nb.length);
    return 1 - levenshtein(na, nb) / maxLen;
}

export interface FuzzyResult {
    value: string;
    matched: boolean;
    score: number;
    /** Candidatos empatados: nada é escolhido, a pessoa confere. */
    ambiguo?: string[];
}

/**
 * Casa um texto livre contra uma lista canônica. A ordem de tentativa é:
 *   1. igualdade exata após normalização;
 *   2. igualdade só de letras e dígitos ("Desclassificação MP" = "DESCLASSIFICAÇÃO-MP");
 *   3. o texto é o canônico sem o CÓDIGO numérico final ("Porto Alegre" → "Porto Alegre (0001)");
 *   4. similaridade de Levenshtein acima do limiar configurado pelo órgão,
 *      desde que o melhor candidato fique claramente à frente do segundo.
 * Em qualquer etapa, mais de um candidato = ambíguo: nada é escolhido.
 * Quando nada bate, devolve o texto original aparado (`matched: false`) — o
 * dado do usuário nunca é descartado nem trocado por um palpite.
 */
export function fuzzyMatchFromList(
    raw: unknown,
    list: string[],
    threshold = 0.7
): FuzzyResult {
    const original = String(raw ?? '').trim();
    if (!original) return { value: '', matched: false, score: 0 };
    const norm = normalizeText(original);
    const lista = [...new Set(list)];

    const etapa = (achados: string[], score: number): FuzzyResult | null => {
        if (achados.length === 1) return { value: achados[0], matched: true, score };
        if (achados.length > 1) return { value: original, matched: false, score, ambiguo: achados };
        return null;
    };

    const exato = etapa(lista.filter((item) => normalizeText(item) === norm), 1);
    if (exato) return exato;

    const compacto = compactar(norm);
    const porCompacto = compacto
        ? etapa(lista.filter((item) => compactar(normalizeText(item)) === compacto), 0.98)
        : null;
    if (porCompacto) return porCompacto;

    // Só código numérico: "Parcial procedência" NÃO vira "(QUALIFICADORA)".
    const porPrefixo = etapa(lista.filter((item) => normalizeText(semCodigo(item)) === norm), 0.95);
    if (porPrefixo) return porPrefixo;

    // O texto é o começo de MAIS DE UMA opção ("Parcial procedência" →
    // QUALIFICADORA, OUTROS, – MP): faltou a parte que as distingue.
    const comecoDe = lista.filter((item) => {
        const ni = normalizeText(item);
        return ni.length > norm.length && ni.startsWith(norm) && !/[a-z0-9]/.test(ni[norm.length]);
    });
    if (comecoDe.length > 1) {
        return { value: original, matched: false, score: 0, ambiguo: comecoDe };
    }

    const notas = lista
        .map((item) => ({ item, score: Math.max(similarity(original, item), similarity(original, semCodigo(item))) }))
        .sort((x, y) => y.score - x.score);
    const melhor = notas[0];
    if (!melhor || melhor.score < threshold) {
        return { value: original, matched: false, score: melhor?.score ?? 0 };
    }
    const empatados = notas.filter((n) => melhor.score - n.score < FUZZY_MARGEM);
    if (empatados.length > 1) {
        return { value: original, matched: false, score: melhor.score, ambiguo: empatados.map((n) => n.item) };
    }
    return { value: melhor.item, matched: true, score: melhor.score };
}

/** Vantagem mínima do melhor candidato sobre o segundo na aproximação. */
export const FUZZY_MARGEM = 0.08;

function compactar(norm: string): string {
    return norm.replace(/[^a-z0-9]+/g, '');
}

/** Tira só um código numérico final entre parênteses: "Agudo (0154)" → "Agudo". */
function semCodigo(item: string): string {
    return item.replace(/\s*\(\s*\d[^)]*\)\s*$/, '');
}

/**
 * Normaliza uma espécie de resultado: aceita a forma canônica, os apelidos
 * conhecidos e variações de grafia (via fuzzy).
 */
export function normalizeResultado(
    raw: unknown,
    resultados: string[],
    threshold = 0.7
): FuzzyResult {
    const original = String(raw ?? '').trim();
    if (!original) return { value: '', matched: false, score: 0 };

    const alias = JURIMETRIA_RESULTADO_ALIASES[normalizeText(original)];
    if (alias && resultados.includes(alias)) {
        return { value: alias, matched: true, score: 1 };
    }
    return fuzzyMatchFromList(original, resultados, threshold);
}

/**
 * Normaliza a matéria/tipo do júri. Aceita a sigla ("FC"), a descrição
 * ("FATOS DO COTIDIANO") ou o formato combinado ("FC - FATOS DO COTIDIANO").
 * O valor gravado é sempre a SIGLA.
 */
export function normalizeTipo(
    raw: unknown,
    tipos: JurimetriaTipo[],
    threshold = 0.7
): FuzzyResult {
    const original = String(raw ?? '').trim();
    if (!original) return { value: '', matched: false, score: 0 };
    const norm = normalizeText(original);

    for (const t of tipos) {
        if (normalizeText(t.sigla) === norm) return { value: t.sigla, matched: true, score: 1 };
    }
    for (const t of tipos) {
        if (normalizeText(t.descricao) === norm) return { value: t.sigla, matched: true, score: 1 };
    }
    // Formato combinado "SIGLA - DESCRIÇÃO" ou "SIGLA = DESCRIÇÃO".
    const parts = norm.split(/\s*[-=:]\s*/);
    if (parts.length > 1) {
        for (const t of tipos) {
            if (normalizeText(t.sigla) === parts[0]) return { value: t.sigla, matched: true, score: 0.95 };
        }
    }

    // Aproximação pela descrição, com a mesma proteção contra empate.
    const porDescricao = fuzzyMatchFromList(original, tipos.map((t) => t.descricao), threshold);
    if (porDescricao.matched) {
        const t = tipos.find((x) => x.descricao === porDescricao.value)!;
        return { value: t.sigla, matched: true, score: porDescricao.score };
    }
    const ambiguo = porDescricao.ambiguo
        ?.map((d) => tipos.find((x) => x.descricao === d)?.sigla || d);
    return { value: original, matched: false, score: porDescricao.score, ...(ambiguo ? { ambiguo } : {}) };
}

// ----------------------------------------------------------------------------
// Datas e número de processo
// ----------------------------------------------------------------------------

/** Chave de deduplicação: só os dígitos do número do processo. */
export function normalizeProcessNumber(raw: unknown): string {
    return String(raw ?? '').replace(/\D+/g, '');
}

const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);

/**
 * Converte data em texto BR (dd/mm/aaaa, com `/`, `-` ou `.`), ISO
 * (aaaa-mm-dd) ou serial do Excel para `YYYY-MM-DD`. Devolve `null` quando a
 * data é inválida.
 */
export function parseJuriDate(raw: unknown): string | null {
    if (raw === null || raw === undefined || raw === '') return null;

    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
        return toIsoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    }

    // Serial do Excel (dias desde 30/12/1899).
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (raw < 1 || raw > 80000) return null;
        const d = new Date(EXCEL_EPOCH_UTC + Math.round(raw) * 86400000);
        return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }

    const s = String(raw).trim();
    if (!s) return null;

    // Serial numérico vindo como texto.
    if (/^\d{5}$/.test(s)) return parseJuriDate(Number(s));

    // ISO: aaaa-mm-dd (aceita sufixo de hora).
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
    if (m) return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));

    // BR: dd/mm/aaaa ou dd/mm/aa.
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
    if (m) {
        let year = Number(m[3]);
        if (year < 100) year += year <= 79 ? 2000 : 1900;
        return toIsoDate(year, Number(m[2]), Number(m[1]));
    }

    return null;
}

function toIsoDate(year: number, month: number, day: number): string | null {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
    if (year < 1900 || year > 2200) return null;
    if (month < 1 || month > 12) return null;
    if (day < 1 || day > 31) return null;
    // Rejeita datas que "transbordam" (31/02, por exemplo).
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Normaliza o horário para "HHhMM" quando reconhecível; senão devolve o texto. */
export function normalizeHorario(raw: unknown): string {
    // Célula de hora do Excel lida com cellDates: Date em 30/12/1899, montada
    // no fuso local pelo leitor; por isso os getters locais.
    if (raw instanceof Date) {
        if (Number.isNaN(raw.getTime())) return '';
        const total = Math.round((raw.getHours() * 3600 + raw.getMinutes() * 60 + raw.getSeconds()) / 60) % 1440;
        return hhmm(Math.floor(total / 60), total % 60);
    }
    // Hora como fração do dia (0,6458 = 15h30).
    if (typeof raw === 'number' && raw >= 0 && raw < 1) {
        const total = Math.round(raw * 1440) % 1440;
        return hhmm(Math.floor(total / 60), total % 60);
    }
    const s = String(raw ?? '').trim();
    if (!s) return '';
    const m = /^(\d{1,2})\s*[h:]\s*(\d{1,2})?/.exec(s);
    if (m) {
        const h = Number(m[1]);
        const min = m[2] === undefined ? 0 : Number(m[2]);
        if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
            return hhmm(h, min);
        }
    }
    return s.slice(0, 40);
}

function hhmm(h: number, min: number): string {
    return `${String(h).padStart(2, '0')}h${String(min).padStart(2, '0')}`;
}

// ----------------------------------------------------------------------------
// Sanitização da configuração do órgão
// ----------------------------------------------------------------------------

function sanitizeStringList(input: unknown, max: number, fallback: string[]): string[] {
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of arr) {
        const s = String(item ?? '').trim().slice(0, 160);
        if (!s || seen.has(s)) continue;
        seen.add(s);
        out.push(s);
        if (out.length >= max) break;
    }
    return out.length > 0 ? out : fallback;
}

function sanitizeTipos(input: unknown): JurimetriaTipo[] {
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set<string>();
    const out: JurimetriaTipo[] = [];
    for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const sigla = String((item as any).sigla ?? '').trim().slice(0, 10).toUpperCase();
        const descricao = String((item as any).descricao ?? '').trim().slice(0, 120);
        if (!sigla || seen.has(sigla)) continue;
        seen.add(sigla);
        out.push({ sigla, descricao: descricao || sigla });
        if (out.length >= 60) break;
    }
    return out.length > 0 ? out : JURIMETRIA_TIPOS;
}

/** Chave de campo personalizada: snake_case seguro, sem colidir com os fixos. */
export function sanitizeFieldKey(raw: unknown): string {
    const base = normalizeText(raw)
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
    if (!base) return '';
    if ((JURIMETRIA_CORE_FIELD_KEYS as readonly string[]).includes(base)) return `${base}_extra`;
    return base;
}

function sanitizeCustomFields(input: unknown): JurimetriaCustomField[] {
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set<string>();
    const out: JurimetriaCustomField[] = [];
    for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const key = sanitizeFieldKey((item as any).key || (item as any).label);
        if (!key || seen.has(key)) continue;
        const type = JURIMETRIA_CUSTOM_FIELD_TYPES.has((item as any).type)
            ? String((item as any).type)
            : 'text';
        const options = type === 'select'
            ? sanitizeStringList((item as any).options, 100, [])
            : [];
        seen.add(key);
        out.push({
            key,
            label: String((item as any).label ?? key).trim().slice(0, 80) || key,
            type,
            options,
            required: (item as any).required === true,
        });
        if (out.length >= 40) break;
    }
    return out;
}

function sanitizePontuacao(input: unknown, resultados: string[]): Record<string, number> {
    const source = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const especie of resultados) {
        const raw = Number(source[especie]);
        const fallback = JURIMETRIA_PONTUACAO_PADRAO[especie] ?? 0;
        out[especie] = Number.isFinite(raw)
            ? Math.min(1, Math.max(0, Math.round(raw * 100) / 100))
            : fallback;
    }
    return out;
}

/**
 * Sanitiza `organization.jurimetriaSettings` recebido do cliente. Sempre
 * devolve o objeto completo (com defaults onde o admin não configurou), de
 * modo que nenhuma chave desapareça de um salvamento para o outro.
 */
/** `#rgb`/`#rrggbb` -> `#rrggbb` minúsculo; `null` quando não é cor válida. */
function sanitizeHexColor(value: unknown): string | null {
    const raw = String(value ?? '').trim().replace(/^#/, '');
    const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
    return `#${hex.toLowerCase()}`;
}

/**
 * Cores das espécies. Só entram chaves que são espécies do órgão — assim o
 * mapa não vira depósito de chaves arbitrárias vindas do cliente.
 */
function sanitizeResultadoCores(value: unknown, resultados: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const especie of resultados) {
        const padrao = JURIMETRIA_RESULTADO_CORES_PADRAO[especie];
        if (padrao) out[especie] = padrao.toLowerCase();
    }
    const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    for (const especie of resultados) {
        const cor = sanitizeHexColor(raw[especie]);
        if (cor) out[especie] = cor;
    }
    return out;
}

/** Janela de expediente, com os defaults onde o admin não mexeu. */
function sanitizeExpediente(value: unknown): JurimetriaExpediente {
    const base = JURIMETRIA_EXPEDIENTE_PADRAO;
    const cfg = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const hora = (v: unknown, fallback: string) => (
        /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? '')) ? String(v) : fallback
    );
    const dias = Array.isArray(cfg.dias)
        ? [...new Set(cfg.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
        : base.dias;
    const feriados = Array.isArray(cfg.feriados)
        ? [...new Set(cfg.feriados
            .map((d) => String(d ?? '').trim())
            .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(0, 400)
        : [];
    return {
        inicio: hora(cfg.inicio, base.inicio),
        fim: hora(cfg.fim, base.fim),
        dias: dias.length > 0 ? dias : base.dias,
        feriadosNacionais: cfg.feriadosNacionais !== false,
        feriados,
    };
}

export function sanitizeJurimetriaSettings(input: unknown): JurimetriaSettings {
    const cfg = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;

    const comarcas = sanitizeStringList(cfg.comarcas, 800, JURIMETRIA_COMARCAS);
    const tipos = sanitizeTipos(cfg.tipos);
    const resultados = sanitizeStringList(cfg.resultados, 60, JURIMETRIA_RESULTADOS);
    const customFields = sanitizeCustomFields(cfg.customFields);

    // Rótulos personalizados: só para chaves de campo conhecidas.
    const knownKeys = new Set<string>([
        ...(JURIMETRIA_CORE_FIELD_KEYS as readonly string[]),
        ...customFields.map((f) => f.key),
    ]);
    const labelOverrides: Record<string, string> = {};
    const rawLabels = (cfg.labelOverrides && typeof cfg.labelOverrides === 'object'
        ? cfg.labelOverrides
        : {}) as Record<string, unknown>;
    for (const key of Object.keys(rawLabels)) {
        if (!knownKeys.has(key)) continue;
        if (JURIMETRIA_LOCKED_FIELD_KEYS.includes(key)) continue;
        const label = String(rawLabels[key] ?? '').trim().slice(0, 80);
        if (label) labelOverrides[key] = label;
    }

    const hiddenFields = (Array.isArray(cfg.hiddenFields) ? cfg.hiddenFields : [])
        .map((k) => String(k ?? '').trim())
        .filter((k) => knownKeys.has(k) && !JURIMETRIA_LOCKED_FIELD_KEYS.includes(k))
        .slice(0, 40);

    const fuzzyRaw = Number(cfg.fuzzyThreshold);
    const realizacoes = sanitizeRealizacoes(cfg.realizacoes);

    return {
        comarcas,
        tipos,
        resultados,
        pontuacao: sanitizePontuacao(cfg.pontuacao, resultados),
        dissolucaoResultados: sanitizeStringList(
            cfg.dissolucaoResultados,
            20,
            JURIMETRIA_DISSOLUCAO_RESULTADOS
        ).filter((r) => resultados.includes(r)),
        customFields,
        labelOverrides,
        hiddenFields,
        importPolicy: cfg.importPolicy === 'update' ? 'update' : 'preserve',
        importDecisao: cfg.importDecisao === 'manter' ? 'manter' : 'substituir',
        fuzzyThreshold: Number.isFinite(fuzzyRaw)
            ? Math.min(1, Math.max(0.4, Math.round(fuzzyRaw * 100) / 100))
            : 0.7,
        requireResponsible: cfg.requireResponsible === true,
        resultadoCores: sanitizeResultadoCores(cfg.resultadoCores, resultados),
        expediente: sanitizeExpediente(cfg.expediente),
        realizacoes,
        eproc: sanitizeEproc(cfg.eproc, realizacoes.filter((o) => o.ativa).map((o) => o.value)),
        fechamento: sanitizeFechamento(cfg.fechamento, {
            siglas: tipos.map((t) => t.sigla),
            realizacoes: realizacoes.map((o) => o.value),
        }),
    };
}

/**
 * Configuração efetiva do módulo em um órgão, aplicando os defaults onde o
 * admin nunca mexeu. Usada por todas as Cloud Functions do módulo.
 */
export function resolveJurimetriaSettings(orgData: unknown): JurimetriaSettings {
    const cfg = (orgData as any)?.jurimetriaSettings;
    if (!cfg || typeof cfg !== 'object') {
        return { ...JURIMETRIA_DEFAULT_SETTINGS, realizacoes: sanitizeRealizacoes([]) };
    }
    return sanitizeJurimetriaSettings(cfg);
}

// ----------------------------------------------------------------------------
// Sanitização dos valores de um júri
// ----------------------------------------------------------------------------

export interface SanitizedJuriValues {
    /** Campos fixos, prontos para a raiz do documento. */
    core: Record<string, string>;
    /** Campos personalizados, prontos para `values`. */
    values: Record<string, string | number | boolean | null>;
}

/**
 * Sanitiza e normaliza os campos de um júri vindos do cliente ou da planilha.
 * `strict = true` (formulário) aplica as listas oficiais com correspondência
 * exata; `strict = false` (importação) usa correspondência aproximada.
 */
export function sanitizeJuriInput(
    input: Record<string, unknown>,
    settings: JurimetriaSettings,
    opts: { fuzzy?: boolean } = {}
): SanitizedJuriValues {
    const fuzzy = opts.fuzzy === true;
    const threshold = settings.fuzzyThreshold;

    const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

    const comarcaRaw = input.comarca;
    const comarca = fuzzy
        ? fuzzyMatchFromList(comarcaRaw, settings.comarcas, threshold).value
        : text(comarcaRaw, 160);

    const tipoRaw = input.tipo;
    const tipo = fuzzy
        ? normalizeTipo(tipoRaw, settings.tipos, threshold).value
        : text(tipoRaw, 40);

    const resultadoRaw = input.resultado;
    const resultado = fuzzy
        ? normalizeResultado(resultadoRaw, settings.resultados, threshold).value
        : text(resultadoRaw, 80);

    const core: Record<string, string> = {
        numero_processo: text(input.numero_processo, 60),
        data_juri: parseJuriDate(input.data_juri) || '',
        realizacao: normalizeRealizacao(input.realizacao, settings.realizacoes),
        realizacao_justificativa: text(input.realizacao_justificativa, 1000),
        comarca,
        tipo,
        resultado,
        promotor: text(input.promotor, 160),
        horario_inicio: normalizeHorario(input.horario_inicio),
        horario: normalizeHorario(input.horario),
        vara: text(input.vara, 160),
        observacoes: text(input.observacoes, 2000),
    };

    const rawValues = (input.values && typeof input.values === 'object'
        ? input.values
        : {}) as Record<string, unknown>;

    const values: Record<string, string | number | boolean | null> = {};
    for (const field of settings.customFields) {
        const raw = rawValues[field.key];
        if (raw === undefined || raw === null || raw === '') {
            values[field.key] = field.type === 'boolean' ? false : '';
            continue;
        }
        switch (field.type) {
            case 'number': {
                const n = Number(String(raw).replace(/\./g, '').replace(',', '.'));
                values[field.key] = Number.isFinite(n) ? n : null;
                break;
            }
            case 'boolean': {
                const s = normalizeText(raw);
                values[field.key] = raw === true || ['sim', 'true', '1', 'yes', 'x'].includes(s);
                break;
            }
            case 'date':
                values[field.key] = parseJuriDate(raw) || '';
                break;
            case 'select': {
                const match = fuzzy
                    ? fuzzyMatchFromList(raw, field.options, threshold).value
                    : String(raw).trim();
                values[field.key] = field.options.includes(match) ? match : (fuzzy ? match.slice(0, 160) : '');
                break;
            }
            case 'textarea':
                values[field.key] = text(raw, 2000);
                break;
            default:
                values[field.key] = text(raw, 300);
        }
    }

    return { core, values };
}

// ----------------------------------------------------------------------------
// Júri com mais de um réu (pedido do Flavio, 18/12/2026)
// ----------------------------------------------------------------------------
// O júri continua sendo UM registro por processo e sessão. `reus` guarda quantos
// réus foram julgados (ausente = 1) e `resultados_reus` o resultado de cada um,
// na ordem (réu 1, réu 2...). `reus_nomes` identifica cada réu na mesma ordem
// (nome ou iniciais, como vieram da planilha ou do formulário; pedido do Flavio
// de 18/12/2026). Nas métricas, cada réu conta um resultado (ver
// resultadosDoJuri no cliente).

export const JURI_MAX_REUS = 50;
/** Separador dos resultados por réu em texto (planilha, comparação, exportação). */
export const JURI_SEPARADOR_REUS = ' | ';

/** Quantidade de réus lida de um valor qualquer: inteiro de 1 a 50, ou 0 se ilegível/vazio. */
export function lerQuantidadeReus(raw: unknown): number {
    const s = String(raw ?? '').trim();
    if (!s) return 0;
    const n = Number(s.replace(',', '.'));
    if (!Number.isInteger(n) || n < 1) return 0;
    return Math.min(n, JURI_MAX_REUS);
}

/** Separa uma célula com vários resultados ("Procedência; Improcedência"). */
export function separarResultados(raw: unknown): string[] {
    return String(raw ?? '')
        .split(/\s*(?:;|\||\r?\n)\s*/)
        .map((r) => r.trim())
        .filter(Boolean);
}

/**
 * Resultado geral do júri a partir dos resultados por réu: todos iguais = esse
 * resultado; diferentes = '' (o júri teve resultados distintos por réu).
 */
export function resultadoGeralDosReus(resultados: string[]): string {
    const preenchidos = resultados.filter(Boolean);
    if (preenchidos.length === 0) return '';
    return preenchidos.every((r) => r === preenchidos[0]) ? preenchidos[0] : '';
}

/**
 * Sanitiza réus e resultados por réu. `resultados_reus` só existe com mais de
 * um réu; com um réu, o resultado é o campo `resultado`. `fuzzy` (importação)
 * aproxima cada resultado da lista do órgão.
 */
export function sanitizeReus(
    input: Record<string, unknown>,
    settings: Pick<JurimetriaSettings, 'resultados' | 'fuzzyThreshold'>,
    opts: { fuzzy?: boolean } = {}
): { reus: number; resultados_reus: string[]; reus_nomes: string[] } {
    const reus = lerQuantidadeReus(input.reus) || 1;
    if (reus === 1) return { reus, resultados_reus: [], reus_nomes: [] };
    const nomes = sanitizeNomesDosReus(input.reus_nomes, reus);
    const brutos: unknown[] = Array.isArray(input.resultados_reus)
        ? input.resultados_reus
        : separarResultados(input.resultados_reus);
    const resultados = brutos.slice(0, reus).map((r) => {
        const valor = String(r ?? '').trim();
        if (!valor) return '';
        return opts.fuzzy
            ? normalizeResultado(valor, settings.resultados, settings.fuzzyThreshold).value.slice(0, 80)
            : valor.slice(0, 80);
    });
    if (!resultados.some(Boolean)) return { reus, resultados_reus: [], reus_nomes: nomes };
    while (resultados.length < reus) resultados.push('');
    return { reus, resultados_reus: resultados, reus_nomes: nomes };
}

/** Identificação de cada réu (lista ou texto com o separador); [] se nenhum tem. */
export function sanitizeNomesDosReus(raw: unknown, reus: number): string[] {
    const brutos: unknown[] = Array.isArray(raw) ? raw : String(raw ?? '').split(JURI_SEPARADOR_REUS);
    // `|` dentro do nome quebraria o texto com o separador.
    const nomes = brutos.slice(0, reus).map((n) => String(n ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim().slice(0, 120));
    if (!nomes.some(Boolean)) return [];
    while (nomes.length < reus) nomes.push('');
    return nomes;
}

/** Campos comparados para decidir se um registro importado diverge do banco. */
export const JURI_COMPARABLE_FIELDS: string[] = [
    'data_juri', 'realizacao', 'comarca', 'tipo', 'resultado',
    'promotor', 'horario_inicio', 'horario', 'vara', 'observacoes',
    'reus', 'resultados_reus', 'reus_nomes',
];

/**
 * Valor gravado de um campo comparável, como texto. `realizacao` ausente =
 * realizado; `reus` ausente = 1; `resultados_reus` vira texto com o separador.
 */
export function valorComparavelDoJuri(field: string, data: Record<string, unknown>): string {
    const raw = data[field];
    if (field === 'realizacao') return String(raw ?? 'realizado').trim();
    if (field === 'reus') return String(lerQuantidadeReus(raw) || 1);
    if (field === 'resultados_reus' || field === 'reus_nomes') {
        return Array.isArray(raw) ? raw.map((r) => String(r ?? '').trim()).join(JURI_SEPARADOR_REUS) : '';
    }
    return String(raw ?? '').trim();
}

/** Converte o texto de um campo comparável no valor gravado no documento. */
export function valorParaGravarNoJuri(field: string, texto: string): unknown {
    if (field === 'reus') return lerQuantidadeReus(texto) || 1;
    if (field === 'resultados_reus' || field === 'reus_nomes') return texto ? texto.split(JURI_SEPARADOR_REUS) : [];
    return texto;
}

/**
 * Campos que descrevem a SESSÃO (mudam de uma data para outra). Um dado de data
 * mais antiga nunca os toca; os demais (comarca, matéria, vara, promotor e
 * colunas próprias) ele só completa quando estão vazios.
 */
export const JURI_CAMPOS_DA_SESSAO: string[] = [
    'data_juri', 'realizacao', 'resultado', 'resultados_reus', 'reus_nomes', 'horario_inicio', 'horario', 'observacoes',
];

// ----------------------------------------------------------------------------
// Fatos anteriores vindos de importação (regra da data mais recente)
// ----------------------------------------------------------------------------
// Ver shared/maisRecente.ts e docs/IMPORTACAO_DE_DADOS.md. O estado do júri é o
// da data mais recente; cada situação de data anterior (júri remarcado,
// cancelado, sessão antiga) vira uma entrada do histórico de datas.

export interface FatoJuri {
    /** Data do júri naquele fato (AAAA-MM-DD; '' quando a linha não trazia). */
    data: string;
    /** '' quando a planilha não informava a situação daquela sessão. */
    realizacao: JuriRealizacao | '';
    /** De onde veio: "planilha X, linha N" ou "registro anterior no SIGO". */
    origem: string;
}

const ROTULO_REALIZACAO: Record<JuriComportamento, string> = {
    realizado: 'realizado',
    pendente: 'pendente',
    redesignado: 'redesignado (remarcado)',
    cancelado: 'cancelado',
};

/**
 * Entradas do histórico de datas para os fatos anteriores ao estado atual.
 * Em ordem cronológica, cada fato aponta para a data seguinte (o cancelado,
 * para "sem data"). Fato da mesma data do estado atual é a mesma sessão e não
 * entra; fato que o histórico já tem (mesma data e situação) também não, para
 * que reimportar a mesma planilha não duplique nada.
 */
export function historicoDosFatos(
    fatos: FatoJuri[],
    dataAtual: string,
    existentes: Array<Partial<JuriDateHistoryEntry>>,
    meta: { userId: string; userName: string; agora: string }
): JuriDateHistoryEntry[] {
    // Já registrado = mesma data e mesma situação; situação não informada
    // (de um lado ou do outro) casa com qualquer situação da mesma data.
    const vistos = new Map<string, Set<string>>();
    const registrar = (data: string, realizacao: string) => {
        if (!vistos.has(data)) vistos.set(data, new Set());
        vistos.get(data)!.add(realizacao);
    };
    const jaVisto = (data: string, realizacao: string) => {
        const daData = vistos.get(data);
        if (!daData) return false;
        return !realizacao || daData.has('') || daData.has(realizacao);
    };
    for (const e of existentes || []) {
        registrar(String(e.from || ''), String(e.realizacao || '').trim() ? normalizeRealizacao(e.realizacao) : '');
    }
    const ordenados = fatos
        .filter((f) => !(f.data && f.data === dataAtual))
        .sort((a, b) => (a.data === b.data ? 0 : a.data < b.data ? -1 : 1));
    const out: JuriDateHistoryEntry[] = [];
    ordenados.forEach((fato, i) => {
        if (jaVisto(fato.data, fato.realizacao)) return;
        registrar(fato.data, fato.realizacao);
        const seguinte = i + 1 < ordenados.length ? ordenados[i + 1].data : dataAtual;
        const fmt = fato.data ? fato.data.split('-').reverse().join('/') : 'sem data';
        out.push({
            from: fato.data,
            to: fato.realizacao && comportamentoDaRealizacao(fato.realizacao) === 'cancelado' ? '' : seguinte,
            realizacao: fato.realizacao,
            justificativa: `Fato anterior (${fato.origem}): júri de ${fmt}, ${fato.realizacao ? ROTULO_REALIZACAO[comportamentoDaRealizacao(fato.realizacao)] : 'situação não informada'}.`.slice(0, 1000),
            changed_at: meta.agora,
            user_id: meta.userId,
            user_name: meta.userName,
        });
    });
    return out;
}
