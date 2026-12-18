import { limiteImportacao } from '../shared/cotas';
import { vinculoBloqueado } from '../shared/vinculo';
import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as XLSX from 'xlsx';
import { historyEntryId } from '../shared/history';
import {
    resolveJurimetriaSettings,
    JurimetriaSettings,
    normalizeText,
    normalizeProcessNumber,
    parseJuriDate,
    normalizeHorario,
    fuzzyMatchFromList,
    normalizeTipo,
    normalizeResultado,
    normalizeRealizacao,
    reconhecerRealizacao,
    comportamentoDaRealizacao,
    JURI_COMPARABLE_FIELDS,
    JURI_CAMPOS_DA_SESSAO,
    FatoJuri,
    historicoDosFatos,
    JURI_MAX_REUS,
    JURI_SEPARADOR_REUS,
    lerQuantidadeReus,
    separarResultados,
    resultadoGeralDosReus,
    sanitizeNomesDosReus,
    valorComparavelDoJuri,
    valorParaGravarNoJuri,
} from '../shared/jurimetria';
import { agruparPorMaisRecente, compararComAtual, dataBr } from '../shared/maisRecente';

interface ImportJurisRequest {
    organizationId: string;
    /** Conteúdo do arquivo em base64 (.xlsx, .xls, .csv ou JSON). */
    fileData: string;
    fileName?: string;
    /**
     * 'preview' apenas analisa e devolve o relatório (nada é gravado);
     * 'commit' grava os registros aprovados. O cliente chama nesta ordem.
     */
    mode?: 'preview' | 'commit';
    /**
     * Sobrepõe a política de conflito do órgão só para esta importação:
     * 'preserve' mantém o que está no banco; 'update' sobrescreve com a planilha.
     */
    policy?: 'preserve' | 'update';
    /**
     * Linhas que a pessoa escolheu gravar, por situação (aba da prévia). Em
     * cada situação: `todas: true` grava todas EXCETO as `linhas` listadas;
     * `todas: false` grava SÓ as `linhas` listadas. Situação ausente = nenhuma.
     * Sem `selecao`, vale o comportamento antigo (grava tudo o que é gravável).
     */
    selecao?: Record<string, { todas?: boolean; linhas?: number[] }>;
    /**
     * Júris já gravados que a pessoa decidiu MANTER (a planilha só completa o
     * que falta), por situação, no mesmo formato de `selecao`. O que não está
     * aqui é SUBSTITUÍDO: a última planilha prevalece (regra de 18/12/2026).
     * Ausente (chamada antiga): conflito segue `policy`, data mais recente
     * substitui e data mais antiga é mantida, como antes.
     */
    manter?: Record<string, { todas?: boolean; linhas?: number[] }>;
}

/** Situações em que a pessoa escolhe linha a linha o que entra. */
const SELECIONAVEIS = new Set(['novo', 'atualizacao', 'conflito', 'mais_recente', 'mais_antiga', 'historico']);

/** Situações em que o júri já gravado muda e a pessoa decide: substituir ou manter. */
export const DECIDIVEIS = ['conflito', 'mais_recente', 'mais_antiga'] as const;

/**
 * Monta o teste "esta linha mantém o júri gravado?". Sem `manter` (chamada
 * antiga), vale a regra anterior: conflito conforme a política, data mais
 * antiga mantém, data mais recente substitui.
 */
export function criarDecisao(
    manter: unknown,
    policyLegada: 'preserve' | 'update'
): (row: number, status: string) => boolean {
    if (!manter || typeof manter !== 'object') {
        return (_row, status) => status === 'mais_antiga' || (status === 'conflito' && policyLegada !== 'update');
    }
    const regras = new Map<string, { todas: boolean; linhas: Set<number> }>();
    for (const [status, regra] of Object.entries(manter as Record<string, unknown>)) {
        if (!(DECIDIVEIS as readonly string[]).includes(status) || !regra || typeof regra !== 'object') continue;
        const r = regra as { todas?: unknown; linhas?: unknown };
        const linhas = new Set(
            (Array.isArray(r.linhas) ? r.linhas : [])
                .slice(0, MAX_ROWS + 10)
                .map((n) => Number(n))
                .filter((n) => Number.isInteger(n) && n > 0)
        );
        regras.set(status, { todas: r.todas === true, linhas });
    }
    return (row, status) => {
        const regra = regras.get(status);
        if (!regra) return false;
        return regra.todas ? !regra.linhas.has(row) : regra.linhas.has(row);
    };
}

/** Monta o teste "esta linha foi escolhida?" a partir da seleção enviada. */
export function criarSelecao(
    selecao: unknown
): (row: number, status: string) => boolean {
    if (!selecao || typeof selecao !== 'object') return () => true;
    const regras = new Map<string, { todas: boolean; linhas: Set<number> }>();
    for (const [status, regra] of Object.entries(selecao as Record<string, unknown>)) {
        if (!SELECIONAVEIS.has(status) || !regra || typeof regra !== 'object') continue;
        const r = regra as { todas?: unknown; linhas?: unknown };
        const linhas = new Set(
            (Array.isArray(r.linhas) ? r.linhas : [])
                .slice(0, MAX_ROWS + 10)
                .map((n) => Number(n))
                .filter((n) => Number.isInteger(n) && n > 0)
        );
        regras.set(status, { todas: r.todas === true, linhas });
    }
    return (row, status) => {
        // "Sem mudança" não grava dado próprio; só leva os fatos anteriores escolhidos.
        if (status === 'sem_mudanca') return true;
        const regra = regras.get(status);
        if (!regra) return false;
        return regra.todas ? !regra.linhas.has(row) : regra.linhas.has(row);
    };
}

/**
 * mais_recente → o processo já existe e esta linha tem data MAIS RECENTE.
 * mais_antiga  → o processo já existe e esta linha tem data MAIS ANTIGA que a
 *                gravada. Nas três situações de júri já gravado que muda
 *                (conflito, mais_recente, mais_antiga) a pessoa decide, linha a
 *                linha ou em bloco: substituir (padrão: a última planilha
 *                prevalece; o estado gravado vai ao histórico de datas) ou manter.
 * historico    → linha de data mais antiga que OUTRA linha do mesmo processo no
 *                arquivo: entra como fato anterior do júri.
 * outro_reu    → mesma sessão (processo e data) de outra linha, com outro réu:
 *                vira um resultado a mais no júri daquela linha.
 */
type RowStatus = 'novo' | 'sem_mudanca' | 'atualizacao' | 'conflito' | 'mais_recente' | 'mais_antiga'
    | 'historico' | 'outro_reu' | 'invalido';
const STATUS: RowStatus[] = [
    'novo', 'sem_mudanca', 'atualizacao', 'conflito', 'mais_recente', 'mais_antiga', 'historico', 'outro_reu', 'invalido',
];

interface ParsedRow {
    row: number;
    status: RowStatus;
    numero_processo: string;
    numero_processo_norm: string;
    core: Record<string, string>;
    values: Record<string, unknown>;
    /** Id do documento existente (quando o processo já está no banco). */
    existingId?: string;
    /** Campos em que a planilha SOBRESCREVE um valor já preenchido. */
    diffs?: Array<{ field: string; current: string; incoming: string }>;
    /** Campos VAZIOS no banco que a planilha preenche (ganho puro). */
    fills?: Array<{ field: string; current: string; incoming: string }>;
    /** Data do júri gravada antes desta importação (para o histórico). */
    currentDate?: string;
    /** Realização gravada antes desta importação. */
    currentRealizacao?: string;
    /** Histórico de datas já gravado (para não repetir fatos). */
    currentHistory?: Array<Record<string, unknown>>;
    /** Linhas do mesmo processo no arquivo com data mais antiga (viram fatos anteriores). */
    anteriores?: ParsedRow[];
    /** Linha (ou "banco") que prevaleceu sobre esta, quando o status é historico. */
    prevaleceu?: string;
    /** Identificação do réu na planilha: só separa as linhas, nunca é gravada. */
    reuId?: string;
    /** Identificação do réu como veio na planilha (coluna do réu ou observação). */
    reuNome?: string;
    /** Linhas de outros réus da mesma sessão que viraram resultados deste júri. */
    reusLinhas?: number[];
    /** O júri gravado tem resultado por réu. */
    tinhaResultadosPorReu?: boolean;
    /** Coluna "Substituir" da planilha, quando existe: a decisão inicial desta linha. */
    decisaoPlanilha?: 'substituir' | 'manter';
    error?: string;
}

/** Resultados por réu de uma linha: a lista da célula ou, sem ela, o resultado único. */
function resultadosDaLinha(p: Pick<ParsedRow, 'core'>): string[] {
    return p.core.resultados_reus ? p.core.resultados_reus.split(JURI_SEPARADOR_REUS) : [p.core.resultado || ''];
}

/**
 * Junta as linhas de réus diferentes da mesma sessão (processo + data) num só
 * júri: a primeira linha fica com `reus` e `resultados_reus`; as outras viram
 * `outro_reu`. Réus distintos = coluna do réu com valores diferentes, ou, sem a
 * coluna, todas as linhas com resultado e nem todos iguais. Exportada para teste.
 */
export function juntarReusDaMesmaSessao(
    parsed: Array<Pick<ParsedRow, 'row' | 'status' | 'numero_processo_norm' | 'core' | 'values' | 'reuId' | 'reuNome' | 'reusLinhas' | 'prevaleceu'>>,
    temColunaReu: boolean
): void {
    const porSessao = new Map<string, typeof parsed>();
    for (const p of parsed) {
        if (p.status === 'invalido' || !p.core.data_juri) continue;
        const chave = `${p.numero_processo_norm}|${p.core.data_juri}`;
        if (!porSessao.has(chave)) porSessao.set(chave, []);
        porSessao.get(chave)!.push(p);
    }
    for (const linhas of porSessao.values()) {
        if (linhas.length < 2) continue;
        // Cada réu fica com a ÚLTIMA linha que o traz (repetição do mesmo réu = correção).
        const porReu = new Map<string, (typeof parsed)[number]>();
        // Nome de cada réu: o da coluna do réu ou, sem ela, a observação da linha.
        let nomeDe = (l: (typeof parsed)[number]) => l.reuNome || '';
        if (temColunaReu && linhas.some((l) => l.reuId)) {
            linhas.forEach((l, i) => porReu.set(l.reuId || `sem-identificacao-${i}`, l));
        } else {
            nomeDe = (l) => String(l.core.observacoes || '');
            // Sem a coluna do réu: observações diferentes em todas as linhas (em
            // regra, o nome de cada réu) também indicam réus distintos, mesmo com
            // o mesmo resultado. Senão, só resultados diferentes indicam réus.
            const obs = linhas.map((l) => normalizeText(String(l.core.observacoes || '')));
            if (obs.every(Boolean) && new Set(obs).size === linhas.length) {
                linhas.forEach((l, i) => porReu.set(String(i), l));
            } else {
                nomeDe = () => '';
                const resultados = linhas.map((l) => resultadosDaLinha(l).join(JURI_SEPARADOR_REUS));
                if (resultados.some((r) => !r.replace(/\s|\|/g, '')) || new Set(resultados).size < 2) continue;
                linhas.forEach((l, i) => porReu.set(String(i), l));
            }
        }
        if (porReu.size < 2) continue;

        const principal = linhas[0];
        const resultados = [...porReu.values()].flatMap(resultadosDaLinha);
        // Um nome por resultado: a linha com vários resultados repete o nome.
        const nomes = [...porReu.values()].flatMap((l) => resultadosDaLinha(l).map(() => nomeDe(l)));
        const informada = Math.max(...linhas.map((l) => lerQuantidadeReus(l.core.reus)));
        const reus = Math.min(JURI_MAX_REUS, Math.max(informada, resultados.length));
        while (resultados.length < reus) resultados.push('');
        // Dados da sessão: os da primeira linha; o que ela deixou vazio vem das outras.
        for (const outra of linhas.slice(1)) {
            for (const [campo, valor] of Object.entries(outra.core)) {
                if (!principal.core[campo] && valor) principal.core[campo] = valor;
            }
            for (const [campo, valor] of Object.entries(outra.values)) {
                if ((principal.values[campo] === '' || principal.values[campo] === undefined) && valor !== '') {
                    principal.values[campo] = valor;
                }
            }
            outra.status = 'outro_reu';
            outra.prevaleceu = `linha ${principal.row}`;
        }
        principal.core.reus = String(reus);
        principal.core.resultados_reus = resultados.slice(0, reus).some(Boolean)
            ? resultados.slice(0, reus).join(JURI_SEPARADOR_REUS)
            : '';
        principal.core.resultado = resultadoGeralDosReus(resultados);
        principal.core.reus_nomes = sanitizeNomesDosReus(nomes, reus).join(JURI_SEPARADOR_REUS);
        principal.reusLinhas = linhas.slice(1).map((l) => l.row);
    }
}

interface Correction {
    row: number;
    field: string;
    from: string;
    to: string;
}

/** Rótulos dos campos, para os registros de atividade ficarem legíveis. */
const FIELD_LABELS: Record<string, string> = {
    data_juri: 'Data do júri',
    realizacao: 'Realização',
    comarca: 'Comarca',
    tipo: 'Matéria / Tipo',
    resultado: 'Espécie de resultado',
    promotor: 'Promotor(a)',
    horario_inicio: 'Horário de início',
    horario: 'Horário de conclusão',
    vara: 'Vara / Órgão julgador',
    observacoes: 'Observações',
    reus: 'Quantidade de réus',
    resultados_reus: 'Resultado por réu',
    reus_nomes: 'Identificação dos réus',
};

const MAX_ROWS = 20000;
// A prévia lista as linhas para a pessoa escolher uma a uma: até 1.000 por situação.
const SAMPLE_LIMIT = 1000;
const LOOKUP_CHUNK = 30;
const WRITE_BATCH = 400;

// ----------------------------------------------------------------------------
// Mapeamento flexível de colunas
// ----------------------------------------------------------------------------
// Cada campo aceita várias grafias de cabeçalho. A comparação é feita sobre o
// cabeçalho normalizado (minúsculo, sem acento, espaços colapsados).

const COLUMN_SYNONYMS: Record<string, string[]> = {
    numero_processo: [
        'cnj', 'numero cnj', 'n cnj', 'no cnj', 'nº cnj', 'processo', 'numero do processo',
        'numero processo', 'n processo', 'no processo', 'nº processo', 'num processo',
        'numero', 'autos', 'numero dos autos', 'process_number', 'numero_processo',
    ],
    data_juri: [
        'data', 'data do juri', 'data do júri', 'data juri', 'data da sessao',
        'data da sessão', 'data sessao', 'dt', 'data_juri', 'date',
    ],
    realizacao: [
        'realizacao', 'realização', 'situacao', 'situação', 'status',
        'situacao da sessao', 'situação da sessão', 'sessao', 'sessão',
        'realizado', 'status do juri', 'status do júri',
    ],
    comarca: ['comarca', 'comarca (codigo)', 'municipio', 'município', 'foro'],
    tipo: [
        'tipo', 'materia', 'matéria', 'tipo de juri', 'tipo de júri', 'tipo juri',
        'materia/tipo', 'materia tipo', 'sigla', 'classificacao', 'classificação',
    ],
    resultado: [
        'resultado', 'especie', 'espécie', 'especie de resultado',
        'espécie de resultado', 'decisao', 'decisão', 'resultado do juri',
        'resultado do júri', 'veredito',
    ],
    promotor: [
        'promotor', 'promotora', 'promotor(a)', 'promotor de justica',
        'promotor de justiça', 'promotoria', 'responsavel mp', 'membro',
    ],
    // O `horario` das planilhas do CAOJúri sempre foi o de ENCERRAMENTO da
    // sessão; os sinônimos genéricos continuam apontando para ele, para que
    // uma planilha antiga importe exatamente como antes.
    horario_inicio: [
        'horario de inicio', 'horário de início', 'hora de inicio', 'hora de início',
        'inicio', 'início', 'horario inicial', 'horário inicial', 'hora inicial',
        'abertura', 'horario de abertura', 'horário de abertura', 'inicio da sessao',
        'início da sessão',
    ],
    horario: [
        'horario', 'horário', 'hora', 'hr', 'horario da sessao', 'horário da sessão',
        'horario de conclusao', 'horário de conclusão', 'hora de conclusao',
        'hora de conclusão', 'horario final', 'horário final', 'hora final',
        'encerramento', 'termino', 'término', 'horario de termino', 'horário de término',
        'fim', 'fim da sessao', 'fim da sessão',
    ],
    vara: [
        'vara', 'orgao', 'órgão', 'orgao julgador', 'órgão julgador', 'juizo',
        'juízo', 'vara criminal', 'unidade',
    ],
    observacoes: [
        'obs', 'obs.', 'observacao', 'observação', 'observacoes', 'observações',
        'anotacoes', 'anotações', 'comentario', 'comentário', 'notas',
    ],
    // Quantos réus o júri teve (número). Ausente = a planilha não informa.
    reus: [
        'reus', 'réus', 'quantidade de reus', 'quantidade de réus', 'qtd de reus', 'qtd reus',
        'qtde de reus', 'qtde reus', 'numero de reus', 'número de réus', 'n de reus', 'nº de reus',
        'nº de réus', 'no de reus', 'n reus', 'total de reus', 'total de réus',
    ],
    // Quem é o réu da linha: só serve para separar os réus da mesma sessão em
    // linhas diferentes. Nunca é gravado (a Jurimetria não guarda nomes).
    reu: [
        'reu', 'réu', 'acusado', 'acusada', 'acusado(a)', 'denunciado', 'denunciada', 'pronunciado',
        'pronunciada', 'nome do reu', 'nome do réu', 'nome do acusado', 'reu/acusado', 'réu/acusado',
        'parte re', 'parte ré', 'identificacao do reu', 'identificação do réu',
    ],
    // Decisão da própria planilha para o júri já gravado: sim = substituir, não = manter.
    decisao: [
        'substituir', 'substitui', 'atualizar', 'sobrescrever', 'substituir dados', 'atualizar dados',
        'substituir o gravado', 'prevalece', 'planilha prevalece',
    ],
};

/** Cabeçalhos que só podem ser índice/numeração e devem ser ignorados. */
const IGNORED_HEADERS = new Set(['', '#', 'n', 'no', 'nº', 'num', 'item', 'ordem', 'seq']);

/**
 * Monta o mapa {cabeçalho original -> chave interna} para uma planilha.
 * Colunas não reconhecidas ficam disponíveis para casar com as COLUNAS
 * PERSONALIZADAS do órgão (pelo rótulo ou pela chave).
 */
function mapColumns(
    headers: string[],
    settings: JurimetriaSettings
): Record<string, string> {
    const map: Record<string, string> = {};
    const used = new Set<string>();

    for (const header of headers) {
        const norm = normalizeText(header);
        if (IGNORED_HEADERS.has(norm)) continue;

        let target = '';
        for (const [key, synonyms] of Object.entries(COLUMN_SYNONYMS)) {
            if (used.has(key)) continue;
            if (synonyms.includes(norm) || normalizeText(key) === norm) {
                target = key;
                break;
            }
        }

        if (!target) {
            for (const field of settings.customFields) {
                if (used.has(field.key)) continue;
                if (normalizeText(field.label) === norm || normalizeText(field.key) === norm) {
                    target = field.key;
                    break;
                }
            }
        }

        if (target) {
            map[header] = target;
            used.add(target);
        }
    }

    return map;
}

/** Extrai as linhas de todas as abas da planilha, com os cabeçalhos originais. */
function readWorkbookRows(buffer: Buffer): Array<Record<string, unknown>> {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const all: Array<Record<string, unknown>> = [];
    for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        for (const row of rows) all.push(row);
    }
    return all;
}

function isBlankRow(row: Record<string, unknown>): boolean {
    return Object.values(row).every((v) => String(v ?? '').trim() === '');
}

export const importJurisFromExcel = onCall<ImportJurisRequest>(
    {
        region: 'southamerica-east1',
        memory: '1GiB',
        timeoutSeconds: 540,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Usuário deve estar autenticado');
        }

        const {
            organizationId,
            fileData,
            fileName,
            mode = 'preview',
            policy,
            selecao,
            manter,
        } = request.data || ({} as ImportJurisRequest);

        if (!organizationId || !fileData) {
            throw new HttpsError('invalid-argument', 'organizationId e fileData são obrigatórios');
        }

        const db = admin.firestore();
        const userId = request.auth.uid;

        const membershipSnap = await db
            .collection('userOrganizations')
            .doc(`${userId}_${organizationId}`)
            .get();
        if (!membershipSnap.exists || vinculoBloqueado(membershipSnap.data())) {
            throw new HttpsError('permission-denied', 'Você não é membro desta organização');
        }

        const orgSnap = await db.collection('organizations').doc(organizationId).get();
        if (!orgSnap.exists) {
            throw new HttpsError('not-found', 'Organização não encontrada');
        }
        const settings = resolveJurimetriaSettings(orgSnap.data());
        const effectivePolicy: 'preserve' | 'update' =
            policy === 'update' || policy === 'preserve' ? policy : settings.importPolicy;

        // 1. Leitura do arquivo -----------------------------------------------
        const buffer = Buffer.from(fileData, 'base64');
        let rawRows: Array<Record<string, unknown>> = [];
        try {
            // JSON primeiro (é o formato que o cliente usa para enviar tabelas
            // já extraídas de documentos .docx).
            const parsed = JSON.parse(buffer.toString('utf-8'));
            rawRows = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
            try {
                rawRows = readWorkbookRows(buffer);
            } catch {
                throw new HttpsError(
                    'invalid-argument',
                    'Não foi possível ler o arquivo. Use Excel (.xlsx, .xls), CSV ou JSON.'
                );
            }
        }

        rawRows = rawRows.filter((r) => r && typeof r === 'object' && !isBlankRow(r));

        if (rawRows.length === 0) {
            return {
                success: true,
                mode,
                total: 0,
                counts: Object.fromEntries(STATUS.map((s) => [s, 0])),
                message: 'Arquivo vazio — nenhum júri encontrado.',
                samples: Object.fromEntries(STATUS.map((s) => [s, []])),
                corrections: [],
                unmappedHeaders: [],
            };
        }
        const maxLinhas = await limiteImportacao(MAX_ROWS);
        if (rawRows.length > maxLinhas) {
            throw new HttpsError(
                'invalid-argument',
                `Arquivo muito grande (${rawRows.length} linhas). Máximo: ${maxLinhas}.`
            );
        }

        // 2. Mapeamento de colunas --------------------------------------------
        const headers = [...new Set(rawRows.flatMap((r) => Object.keys(r)))];
        const columnMap = mapColumns(headers, settings);
        const unmappedHeaders = headers.filter(
            (h) => !columnMap[h] && !IGNORED_HEADERS.has(normalizeText(h))
        );

        if (!Object.values(columnMap).includes('numero_processo')) {
            throw new HttpsError(
                'invalid-argument',
                'Não foi encontrada uma coluna com o número do processo (CNJ). '
                + `Cabeçalhos lidos: ${headers.slice(0, 15).join(', ')}`
            );
        }

        // 3. Análise linha a linha --------------------------------------------
        const parsed: ParsedRow[] = [];
        const corrections: Correction[] = [];
        const threshold = settings.fuzzyThreshold;

        const noteCorrection = (rowNum: number, field: string, from: string, to: string) => {
            if (!from || from === to) return;
            if (corrections.length >= 500) return;
            corrections.push({ row: rowNum, field, from, to });
        };
        // Avisos: o que NÃO foi ajustado e fica como veio (fora da lista,
        // ambíguo) ou ficou em branco por não ser legível. A pessoa vê na prévia.
        const avisos: Array<{ row: number; field: string; value: string; motivo: string }> = [];
        const noteAviso = (rowNum: number, field: string, value: string, motivo: string) => {
            if (avisos.length < 500) avisos.push({ row: rowNum, field, value: value.slice(0, 120), motivo });
        };
        const noteForaDaLista = (rowNum: number, field: string, m: { value: string; ambiguo?: string[] }) => {
            if (!m.value) return;
            noteAviso(rowNum, field, m.value, m.ambiguo?.length
                ? `parecido com mais de uma opção (${m.ambiguo.slice(0, 4).join(' / ')}); entra como veio`
                : 'fora da lista do órgão; entra como veio');
        };

        rawRows.forEach((raw, index) => {
            const rowNum = index + 2; // linha 1 é o cabeçalho
            const pick = (key: string): unknown => {
                for (const [header, target] of Object.entries(columnMap)) {
                    if (target === key && raw[header] !== undefined) return raw[header];
                }
                return '';
            };

            const numeroOriginal = String(pick('numero_processo') ?? '').trim();
            const numeroNorm = normalizeProcessNumber(numeroOriginal);

            if (!numeroOriginal) {
                parsed.push({
                    row: rowNum, status: 'invalido', numero_processo: '', numero_processo_norm: '',
                    core: {}, values: {}, error: 'Número do processo (CNJ) vazio',
                });
                return;
            }
            if (!numeroNorm) {
                parsed.push({
                    row: rowNum, status: 'invalido', numero_processo: numeroOriginal,
                    numero_processo_norm: '', core: {}, values: {},
                    error: 'Número do processo sem nenhum dígito',
                });
                return;
            }
            const dataOriginal = pick('data_juri');
            const dataJuri = parseJuriDate(dataOriginal);
            // Um júri cancelado não tem data — exigi-la rejeitaria linhas
            // legítimas. Nos demais casos a data continua obrigatória.
            // Realização: coluna opcional. Vazia não informa nada (o júri já
            // gravado mantém a sua). Valor fora da lista NÃO vira "realizado":
            // a linha é recusada para a pessoa corrigir a planilha ou cadastrar
            // a opção na lista da Realização.
            const realizacaoOriginal = String(pick('realizacao') ?? '').trim();
            const realizacao = reconhecerRealizacao(realizacaoOriginal, settings.realizacoes) ?? '';
            if (realizacaoOriginal && !realizacao) {
                parsed.push({
                    row: rowNum, status: 'invalido', numero_processo: numeroOriginal,
                    numero_processo_norm: numeroNorm, core: {}, values: {},
                    error: `Realização não reconhecida: "${realizacaoOriginal.slice(0, 60)}" (corrija a planilha ou cadastre a opção na lista da Realização)`,
                });
                return;
            }
            if (!dataJuri && comportamentoDaRealizacao(realizacao || 'realizado') !== 'cancelado') {
                parsed.push({
                    row: rowNum, status: 'invalido', numero_processo: numeroOriginal,
                    numero_processo_norm: numeroNorm, core: {}, values: {},
                    error: String(dataOriginal ?? '').trim()
                        ? `Data inválida: "${String(dataOriginal).trim()}"`
                        : 'Data do júri vazia',
                });
                return;
            }

            if (realizacaoOriginal && normalizeText(realizacaoOriginal) !== realizacao) {
                noteCorrection(rowNum, 'Realização', realizacaoOriginal, realizacao);
            }

            const comarcaOriginal = String(pick('comarca') ?? '').trim();
            const comarcaMatch = fuzzyMatchFromList(comarcaOriginal, settings.comarcas, threshold);
            if (comarcaMatch.matched) noteCorrection(rowNum, 'Comarca', comarcaOriginal, comarcaMatch.value);
            else noteForaDaLista(rowNum, 'Comarca', comarcaMatch);

            const tipoOriginal = String(pick('tipo') ?? '').trim();
            const tipoMatch = normalizeTipo(tipoOriginal, settings.tipos, threshold);
            if (tipoMatch.matched) noteCorrection(rowNum, 'Matéria / Tipo', tipoOriginal, tipoMatch.value);
            else noteForaDaLista(rowNum, 'Matéria / Tipo', tipoMatch);

            // Uma célula pode trazer o resultado de cada réu ("Procedência; Improcedência").
            const resultadoOriginal = String(pick('resultado') ?? '').trim();
            const partesResultado = separarResultados(resultadoOriginal);
            const resultadosLidos = (partesResultado.length > 1 ? partesResultado : [resultadoOriginal]).map((r) => {
                const m = normalizeResultado(r, settings.resultados, threshold);
                if (m.matched) noteCorrection(rowNum, 'Espécie', r, m.value);
                else noteForaDaLista(rowNum, 'Espécie', m);
                return m.value.slice(0, 80);
            });
            const resultadoMatch = {
                value: resultadosLidos.length > 1 ? resultadoGeralDosReus(resultadosLidos) : resultadosLidos[0],
            };

            // Réus: quantidade informada na coluna e/ou um resultado por réu na célula.
            const reusOriginal = String(pick('reus') ?? '').trim();
            const reusColuna = lerQuantidadeReus(reusOriginal);
            if (reusOriginal && !reusColuna) {
                noteAviso(rowNum, 'Quantidade de réus', reusOriginal, 'não é um número inteiro de 1 a 50; ficou em branco');
            }
            const reus = Math.max(reusColuna, resultadosLidos.length > 1 ? resultadosLidos.length : 0);
            const resultadosReus = resultadosLidos.length > 1 ? [...resultadosLidos] : [];
            while (resultadosReus.length > 0 && resultadosReus.length < reus) resultadosReus.push('');

            const decisaoOriginal = normalizeText(pick('decisao'));
            const decisaoPlanilha: ParsedRow['decisaoPlanilha'] =
                ['sim', 's', 'x', 'true', '1', 'substituir', 'atualizar'].includes(decisaoOriginal) ? 'substituir'
                    : ['nao', 'n', 'false', '0', 'manter', 'preservar'].includes(decisaoOriginal) ? 'manter'
                        : undefined;

            const core: Record<string, string> = {
                numero_processo: numeroOriginal.slice(0, 60),
                data_juri: dataJuri || '',
                realizacao,
                realizacao_justificativa: '',
                comarca: comarcaMatch.value.slice(0, 160),
                tipo: tipoMatch.value.slice(0, 40),
                resultado: resultadoMatch.value.slice(0, 80),
                promotor: String(pick('promotor') ?? '').trim().slice(0, 160),
                horario_inicio: normalizeHorario(pick('horario_inicio')),
                horario: normalizeHorario(pick('horario')),
                vara: String(pick('vara') ?? '').trim().slice(0, 160),
                observacoes: String(pick('observacoes') ?? '').trim().slice(0, 2000),
                // '' = a planilha não informa (não mexe no gravado).
                reus: reus ? String(reus) : '',
                resultados_reus: resultadosReus.join(JURI_SEPARADOR_REUS),
                reus_nomes: '',
            };

            // Colunas personalizadas do órgão presentes na planilha.
            const values: Record<string, unknown> = {};
            for (const field of settings.customFields) {
                const rawValue = pick(field.key);
                // Célula vazia não informa nada: nem "não" num campo sim/não.
                if (rawValue === '' || rawValue === null || rawValue === undefined) {
                    values[field.key] = '';
                    continue;
                }
                switch (field.type) {
                    case 'number': {
                        const n = Number(String(rawValue).replace(/\./g, '').replace(',', '.'));
                        values[field.key] = Number.isFinite(n) ? n : '';
                        if (!Number.isFinite(n)) noteAviso(rowNum, field.label, String(rawValue).trim(), 'não é um número; ficou em branco');
                        break;
                    }
                    case 'boolean': {
                        const s = normalizeText(rawValue);
                        if (rawValue === true || ['sim', 'true', '1', 'yes', 'x', 's'].includes(s)) values[field.key] = true;
                        else if (rawValue === false || ['nao', 'false', '0', 'no', 'n'].includes(s)) values[field.key] = false;
                        else {
                            values[field.key] = '';
                            noteAviso(rowNum, field.label, String(rawValue).trim(), 'não é sim nem não; ficou em branco');
                        }
                        break;
                    }
                    case 'date':
                        values[field.key] = parseJuriDate(rawValue) || '';
                        if (!values[field.key]) noteAviso(rowNum, field.label, String(rawValue).trim(), 'data inválida; ficou em branco');
                        break;
                    case 'select': {
                        const m = fuzzyMatchFromList(rawValue, field.options, threshold);
                        if (m.matched) noteCorrection(rowNum, field.label, String(rawValue).trim(), m.value);
                        else noteForaDaLista(rowNum, field.label, m);
                        values[field.key] = m.value.slice(0, 160);
                        break;
                    }
                    default:
                        values[field.key] = String(rawValue).trim().slice(0, 2000);
                }
            }

            parsed.push({
                row: rowNum, status: 'novo', numero_processo: core.numero_processo,
                numero_processo_norm: numeroNorm, core, values,
                reuId: normalizeText(pick('reu')).slice(0, 200) || undefined,
                reuNome: String(pick('reu') ?? '').trim().slice(0, 120) || undefined,
                decisaoPlanilha,
            });
        });

        // 3a. Vários réus na mesma sessão ---------------------------------------
        // Mesmo processo e mesma data em linhas diferentes são réus distintos
        // quando a coluna do réu os separa, ou, sem essa coluna, quando cada
        // linha traz um resultado e eles não são todos iguais. Viram UM júri,
        // com um resultado por réu. Linhas idênticas continuam sendo repetição.
        juntarReusDaMesmaSessao(parsed, Object.values(columnMap).includes('reu'));

        // 3b. Mesmo processo mais de uma vez no arquivo ------------------------
        // Vale a linha de data mais recente (empate: a mais abaixo); as outras
        // viram fatos anteriores desse júri (remarcado, cancelado...), seja qual
        // for a ordem em que aparecem. Ver shared/maisRecente.ts.
        for (const g of agruparPorMaisRecente(
            parsed.filter((p) => p.status !== 'invalido' && p.status !== 'outro_reu'),
            (p) => p.numero_processo_norm,
            (p) => p.core.data_juri
        )) {
            if (g.anteriores.length === 0) continue;
            g.atual.anteriores = g.anteriores;
            for (const a of g.anteriores) {
                a.status = 'historico';
                a.prevaleceu = `linha ${g.atual.row}`;
            }
        }

        // 4. Confronto com o banco --------------------------------------------
        const candidates = parsed.filter((p) => p.status === 'novo');
        const existingByNorm = new Map<string, { id: string; data: Record<string, unknown> }>();

        for (let i = 0; i < candidates.length; i += LOOKUP_CHUNK) {
            const chunk = candidates.slice(i, i + LOOKUP_CHUNK);
            const keys = [...new Set(chunk.map((c) => c.numero_processo_norm))];
            if (keys.length === 0) continue;
            const snap = await db
                .collection('juris')
                .where('organization_id', '==', organizationId)
                .where('numero_processo_norm', 'in', keys)
                .get();
            snap.docs.forEach((d) => {
                const data = d.data() || {};
                existingByNorm.set(String(data.numero_processo_norm || ''), { id: d.id, data });
            });
        }

        for (const item of candidates) {
            const existing = existingByNorm.get(item.numero_processo_norm);
            if (!existing) continue;

            // Duas situações MUITO diferentes se escondem em "o processo já
            // existe", e tratá-las igual é o que fazia uma reimportação mais
            // completa parecer um monte de conflito:
            //
            //   fills → o campo está VAZIO no banco e a planilha traz valor.
            //           É ganho puro de informação: nada se perde ao aplicar.
            //   diffs → o campo TEM valor no banco e a planilha traz outro.
            //           Aí sim é divergência, e quem decide é a política do órgão.
            const diffs: Array<{ field: string; current: string; incoming: string }> = [];
            const fills: Array<{ field: string; current: string; incoming: string }> = [];

            // A data só classifica a linha (mesma, mais recente, mais antiga);
            // quem decide o que vale é a pessoa: por padrão a última planilha
            // prevalece (substituir), e o estado gravado vai ao histórico.
            const comparacao = compararComAtual(item.core.data_juri, existing.data.data_juri);
            const maisAntiga = comparacao === 'mais_antiga';

            const classify = (field: string, current: string, incoming: string) => {
                // Célula vazia na planilha nunca apaga o que já está gravado.
                if (!incoming) return;
                if (!current) fills.push({ field, current, incoming });
                else if (current !== incoming) diffs.push({ field, current, incoming });
            };

            for (const field of JURI_COMPARABLE_FIELDS) {
                // `realizacao` ausente no banco significa "realizado" e `reus`
                // ausente, 1 réu (registros anteriores aos campos). Comparar
                // contra '' marcaria a base antiga inteira como preenchível.
                classify(field, valorComparavelDoJuri(field, existing.data), String(item.core[field] ?? '').trim());
            }
            for (const field of settings.customFields) {
                classify(
                    field.key,
                    String((existing.data.values as any)?.[field.key] ?? '').trim(),
                    String(item.values[field.key] ?? '').trim()
                );
            }

            item.existingId = existing.id;
            item.tinhaResultadosPorReu = valorComparavelDoJuri('resultados_reus', existing.data) !== '';
            item.currentDate = String(existing.data.data_juri ?? '').trim();
            item.currentRealizacao = normalizeRealizacao(existing.data.realizacao, settings.realizacoes);
            item.currentHistory = Array.isArray(existing.data.date_history)
                ? existing.data.date_history as Array<Record<string, unknown>>
                : [];
            if (maisAntiga) {
                // Substituir: a linha passa a valer. Manter: vira fato anterior
                // e só completa lacunas que não são da sessão.
                item.status = 'mais_antiga';
                item.prevaleceu = 'registro já gravado (data mais recente)';
                item.diffs = diffs;
                item.fills = fills;
            } else if (comparacao === 'mais_recente' && (diffs.length > 0 || fills.length > 0)) {
                item.status = 'mais_recente';
                item.diffs = diffs;
                item.fills = fills;
            } else if (diffs.length > 0) {
                item.status = 'conflito';
                item.diffs = diffs;
                // Um conflito pode trazer lacunas junto; elas são aplicadas
                // quando a linha for gravada.
                if (fills.length > 0) item.fills = fills;
            } else if (fills.length > 0) {
                item.status = 'atualizacao';
                item.fills = fills;
            } else {
                item.status = 'sem_mudanca';
            }
        }

        const counts = Object.fromEntries(
            STATUS.map((s) => [s, parsed.filter((p) => p.status === s).length])
        ) as Record<RowStatus, number>;

        const sampleOf = (status: RowStatus) =>
            parsed
                .filter((p) => p.status === status)
                .slice(0, SAMPLE_LIMIT)
                .map((p) => ({
                    row: p.row,
                    numero_processo: p.numero_processo,
                    data_juri: p.core.data_juri || '',
                    comarca: p.core.comarca || '',
                    tipo: p.core.tipo || '',
                    resultado: p.core.resultado || '',
                    promotor: p.core.promotor || '',
                    horario_inicio: p.core.horario_inicio || '',
                    realizacao: p.core.realizacao || '',
                    diffs: (p.diffs || []).slice(0, 12),
                    fills: (p.fills || []).slice(0, 12),
                    // Fatos anteriores que esta linha leva ao histórico, e quem prevaleceu.
                    anteriores: (p.anteriores || []).map((a) => ({
                        row: a.row, data_juri: a.core.data_juri || '', realizacao: a.core.realizacao || '',
                    })),
                    prevaleceu: p.prevaleceu || '',
                    reus: p.core.reus || '',
                    resultados_reus: p.core.resultados_reus || '',
                    reus_nomes: p.core.reus_nomes || '',
                    reusLinhas: p.reusLinhas || [],
                    decisaoPlanilha: p.decisaoPlanilha || '',
                    error: p.error || '',
                }));

        // Decisões da coluna "Substituir" da planilha, completas (não só as da
        // amostra): a tela parte delas para marcar o que é mantido.
        const decisoesPlanilha: Record<'manter' | 'substituir', Record<string, number[]>> = { manter: {}, substituir: {} };
        for (const p of parsed) {
            if (!p.decisaoPlanilha || !(DECIDIVEIS as readonly string[]).includes(p.status)) continue;
            const lista = decisoesPlanilha[p.decisaoPlanilha];
            lista[p.status] = [...(lista[p.status] || []), p.row];
        }

        const report = {
            success: true,
            mode,
            fileName: String(fileName || '').slice(0, 200),
            policy: effectivePolicy,
            total: rawRows.length,
            counts,
            samples: Object.fromEntries(STATUS.map((s) => [s, sampleOf(s)])),
            corrections: corrections.slice(0, 200),
            correctionsTotal: corrections.length,
            avisos: avisos.slice(0, 300),
            avisosTotal: avisos.length,
            unmappedHeaders: unmappedHeaders.slice(0, 30),
            mappedColumns: columnMap,
            decisaoPadrao: settings.importDecisao,
            decisoesPlanilha,
            // Júris com mais de um réu no arquivo (a prévia avisa: mais resultados que processos).
            jurisComVariosReus: parsed.filter((p) => p.status !== 'invalido' && p.status !== 'outro_reu'
                && lerQuantidadeReus(p.core.reus) > 1).length,
        };

        if (mode !== 'commit') {
            return report;
        }

        // 5. Gravação ----------------------------------------------------------
        const now = new Date();
        const logDate = now.toISOString().split('T')[0];
        const logTime = now.toTimeString().split(' ')[0];
        const userName = request.auth.token.name || 'Usuário desconhecido';
        const sourceLabel = String(fileName || 'planilha').slice(0, 200);

        const createEntry = {
            date: logDate, time: logTime, user_id: userId, user_name: userName,
            action: `Júri importado de "${sourceLabel}"`, timestamp: now.toISOString(),
        };
        const logEntryFor = (action: string) => ({
            date: logDate, time: logTime, user_id: userId, user_name: userName,
            action, timestamp: now.toISOString(),
        });

        // Fatos anteriores de um júri: as linhas mais antigas do mesmo processo
        // no arquivo, a própria linha quando ela é mais antiga que o banco, e o
        // estado que estava gravado quando uma data mais recente o substitui.
        // Só o que a pessoa marcou na prévia é gravado (ver criarSelecao).
        const escolhida = criarSelecao(selecao);

        // A própria linha pode ficar de fora e, mesmo assim, levar ao júri já
        // gravado os fatos anteriores (linhas mais antigas) que foram marcados.
        const propria = (item: ParsedRow) => escolhida(item.row, item.status);
        // Júri já gravado que muda: substituir (padrão, a última planilha
        // prevalece) ou manter (a planilha só completa o que falta).
        const mantem = criarDecisao(manter, effectivePolicy);
        const substitui = (item: ParsedRow) =>
            (DECIDIVEIS as readonly string[]).includes(item.status) && !mantem(item.row, item.status);
        const fatosDe = (item: ParsedRow): FatoJuri[] => {
            const linha = (p: ParsedRow): FatoJuri => ({
                data: p.core.data_juri || '',
                // Situação não informada na planilha fica não informada.
                realizacao: p.core.realizacao ? normalizeRealizacao(p.core.realizacao, settings.realizacoes) : '',
                origem: `"${sourceLabel}", linha ${p.row}`,
            });
            // Linhas mais antigas do mesmo processo no arquivo só entram se escolhidas.
            const fatos = (item.anteriores || []).filter((a) => escolhida(a.row, a.status)).map(linha);
            if (!propria(item) || !item.existingId) return fatos;
            // Manter o gravado diante de outra data: a linha da planilha não se
            // perde, fica registrada no histórico de datas do júri.
            if ((item.status === 'mais_antiga' || item.status === 'mais_recente') && !substitui(item)) {
                fatos.push(linha(item));
            }
            // Substituir por outra data: o estado gravado vai ao histórico.
            if ((item.status === 'mais_recente' || item.status === 'mais_antiga') && substitui(item)) {
                fatos.push({
                    data: item.currentDate || '',
                    realizacao: normalizeRealizacao(item.currentRealizacao),
                    origem: item.status === 'mais_antiga'
                        ? `registro anterior no SIGO, substituído pela planilha "${sourceLabel}"`
                        : 'registro anterior no SIGO',
                });
            }
            return fatos;
        };
        const dataAtualDe = (item: ParsedRow) =>
            propria(item) && substitui(item) && item.core.data_juri
                ? item.core.data_juri
                : (item.currentDate || '');

        const toCreate = parsed.filter((p) => p.status === 'novo' && escolhida(p.row, p.status));
        // Enriquecimento (preencher campos VAZIOS) é sempre aplicado: não
        // sobrescreve nada e a alternativa seria descartar informação que a
        // planilha tem e o banco não. SOBRESCREVER depende da decisão de cada
        // linha (substituir é o padrão: a última planilha prevalece).
        const toUpdate = parsed.filter(
            (p) => !!p.existingId && p.status !== 'invalido'
                && (propria(p) || (p.anteriores || []).some((a) => escolhida(a.row, a.status)))
        );

        let created = 0;
        let updated = 0;
        let enriched = 0;
        let fatosRegistrados = 0;
        const historyTargets: Array<{
            ref: FirebaseFirestore.DocumentReference;
            entry: ReturnType<typeof logEntryFor>;
        }> = [];

        let batch = db.batch();
        let opCount = 0;

        const flush = async () => {
            if (opCount === 0) return;
            await batch.commit();
            batch = db.batch();
            opCount = 0;
        };

        const metaFato = { userId, userName, agora: now.toISOString() };

        for (const item of toCreate) {
            const ref = db.collection('juris').doc();
            const fatos = historicoDosFatos(fatosDe(item), item.core.data_juri || '', [], metaFato);
            fatosRegistrados += fatos.length;
            const log = fatos.length > 0
                ? [createEntry, logEntryFor(`${fatos.length} fato(s) anterior(es) de "${sourceLabel}" registrado(s) no histórico de datas`)]
                : [createEntry];
            const {
                realizacao: realizacaoDaLinha, reus: reusDaLinha, resultados_reus: resultadosReus,
                reus_nomes: nomesDosReus, ...resto
            } = item.core;
            batch.set(ref, {
                id: ref.id,
                organization_id: organizationId,
                ...resto,
                ...(realizacaoDaLinha ? { realizacao: realizacaoDaLinha } : {}),
                ...(reusDaLinha ? { reus: valorParaGravarNoJuri('reus', reusDaLinha) } : {}),
                ...(resultadosReus ? { resultados_reus: valorParaGravarNoJuri('resultados_reus', resultadosReus) } : {}),
                ...(nomesDosReus ? { reus_nomes: valorParaGravarNoJuri('reus_nomes', nomesDosReus) } : {}),
                numero_processo_norm: item.numero_processo_norm,
                values: item.values,
                responsible_user_id: null,
                responsible_user_name: null,
                source: 'import',
                imported_from: sourceLabel,
                created_by: userId,
                created_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_by: userId,
                date_history: fatos,
                activity_log: log,
            });
            for (const entry of log) historyTargets.push({ ref, entry });
            created += 1;
            opCount += 1;
            if (opCount >= WRITE_BATCH) await flush();
        }

        for (const item of toUpdate) {
            if (!item.existingId) continue;
            const ref = db.collection('juris').doc(item.existingId);

            // Substituir aplica tudo o que a linha traz. Manter (e atualização)
            // só completa lacunas; numa data diferente da gravada, manter não
            // toca nos dados da sessão (data, realização, resultado, horários).
            const aplicaTudo = substitui(item);
            const outraData = item.status === 'mais_recente' || item.status === 'mais_antiga';
            const aplicados = !propria(item)
                ? []
                : aplicaTudo
                    ? [...(item.diffs || []), ...(item.fills || [])]
                    : (item.fills || []).filter((f) => !outraData || !JURI_CAMPOS_DA_SESSAO.includes(f.field));
            const fatos = historicoDosFatos(
                fatosDe(item), dataAtualDe(item), item.currentHistory || [], metaFato
            );
            if (aplicados.length === 0 && fatos.length === 0) continue;

            const partes: string[] = [];
            if (aplicados.length > 0) {
                const rotulos = aplicados.map((d) => FIELD_LABELS[d.field] || d.field).join(', ');
                partes.push(item.status === 'mais_recente' && aplicaTudo
                    ? `Dados de data mais recente (${dataBr(item.core.data_juri)}) da importação de "${sourceLabel}" passaram a valer: ${rotulos}`
                    : item.status === 'mais_antiga' && aplicaTudo
                        ? `A última planilha importada ("${sourceLabel}", júri de ${dataBr(item.core.data_juri)}) substituiu os dados gravados: ${rotulos}`
                        : aplicaTudo
                        ? `Dados atualizados pela importação de "${sourceLabel}": ${rotulos}`
                        : `Dados complementados pela importação de "${sourceLabel}": ${rotulos}`);
            }
            if (fatos.length > 0) {
                partes.push(`${fatos.length} fato(s) anterior(es) registrado(s) no histórico de datas`);
            }
            const entry = logEntryFor(partes.join(' · '));

            const update: Record<string, unknown> = {
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_by: userId,
                imported_from: sourceLabel,
                activity_log: admin.firestore.FieldValue.arrayUnion(entry),
            };

            for (const campo of aplicados) {
                if (JURI_COMPARABLE_FIELDS.includes(campo.field)) {
                    update[campo.field] = valorParaGravarNoJuri(campo.field, item.core[campo.field]);
                } else {
                    update[`values.${campo.field}`] = item.values[campo.field];
                }
            }
            // Substituir o resultado por um resultado único (sem um por réu):
            // ele passa a valer para todos os réus; a lista antiga sairia na frente.
            if (aplicaTudo && item.tinhaResultadosPorReu && !item.core.resultados_reus
                && aplicados.some((c) => c.field === 'resultado')) {
                update.resultados_reus = [];
                update.reus_nomes = [];
            }

            // Nenhuma data se perde: cada fato anterior vai ao histórico de datas.
            if (fatos.length > 0) {
                update.date_history = admin.firestore.FieldValue.arrayUnion(...fatos);
                fatosRegistrados += fatos.length;
            }

            batch.update(ref, update);
            historyTargets.push({ ref, entry });
            if (aplicados.length > 0) {
                updated += 1;
                if (!aplicaTudo) enriched += 1;
            }
            opCount += 1;
            if (opCount >= WRITE_BATCH) await flush();
        }

        await flush();

        // Espelho do histórico (best-effort — nunca falha a importação).
        try {
            for (let i = 0; i < historyTargets.length; i += WRITE_BATCH) {
                const histBatch = db.batch();
                for (const target of historyTargets.slice(i, i + WRITE_BATCH)) {
                    histBatch.set(
                        target.ref.collection('history').doc(historyEntryId(target.entry)),
                        { ...target.entry, created_at: admin.firestore.FieldValue.serverTimestamp() }
                    );
                }
                await histBatch.commit();
            }
        } catch (histErr) {
            console.error('[history dual-write] juris import', histErr);
        }

        if (created > 0) {
            await db.collection('organizations').doc(organizationId).update({
                'stats.juris_count': admin.firestore.FieldValue.increment(created),
            });
        }

        await db.collection('auditLogs').add({
            organization_id: organizationId,
            user_id: userId,
            user_name: userName,
            action: 'IMPORT_JURIS',
            details: {
                file: sourceLabel,
                policy: effectivePolicy,
                created,
                updated,
                enriched,
                unchanged: counts.sem_mudanca,
                conflicts: counts.conflito,
                invalid: counts.invalido,
                newer: counts.mais_recente,
                older: counts.historico,
                older_than_saved: counts.mais_antiga,
                extra_defendant_rows: counts.outro_reu,
                keep_choice: !!manter,
                prior_facts: fatosRegistrados,
                total: rawRows.length,
                selection: !!selecao,
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });

        return { ...report, created, updated, enriched, fatosRegistrados };
    }
);
