"use strict";
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.importJurisFromExcel = void 0;
exports.criarSelecao = criarSelecao;
const cotas_1 = require("../shared/cotas");
const vinculo_1 = require("../shared/vinculo");
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const XLSX = require("xlsx");
const history_1 = require("../shared/history");
const jurimetria_1 = require("../shared/jurimetria");
const maisRecente_1 = require("../shared/maisRecente");
/** Situações em que a pessoa escolhe linha a linha o que entra. */
const SELECIONAVEIS = new Set(['novo', 'atualizacao', 'conflito', 'mais_recente', 'historico']);
/** Monta o teste "esta linha foi escolhida?" a partir da seleção enviada. */
function criarSelecao(selecao) {
    if (!selecao || typeof selecao !== 'object')
        return () => true;
    const regras = new Map();
    for (const [status, regra] of Object.entries(selecao)) {
        if (!SELECIONAVEIS.has(status) || !regra || typeof regra !== 'object')
            continue;
        const r = regra;
        const linhas = new Set((Array.isArray(r.linhas) ? r.linhas : [])
            .slice(0, MAX_ROWS + 10)
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n > 0));
        regras.set(status, { todas: r.todas === true, linhas });
    }
    return (row, status) => {
        // "Sem mudança" não grava dado próprio; só leva os fatos anteriores escolhidos.
        if (status === 'sem_mudanca')
            return true;
        const regra = regras.get(status);
        if (!regra)
            return false;
        return regra.todas ? !regra.linhas.has(row) : regra.linhas.has(row);
    };
}
const STATUS = ['novo', 'sem_mudanca', 'atualizacao', 'conflito', 'mais_recente', 'historico', 'invalido'];
/** Rótulos dos campos, para os registros de atividade ficarem legíveis. */
const FIELD_LABELS = {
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
const COLUMN_SYNONYMS = {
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
};
/** Cabeçalhos que só podem ser índice/numeração e devem ser ignorados. */
const IGNORED_HEADERS = new Set(['', '#', 'n', 'no', 'nº', 'num', 'item', 'ordem', 'seq']);
/**
 * Monta o mapa {cabeçalho original -> chave interna} para uma planilha.
 * Colunas não reconhecidas ficam disponíveis para casar com as COLUNAS
 * PERSONALIZADAS do órgão (pelo rótulo ou pela chave).
 */
function mapColumns(headers, settings) {
    const map = {};
    const used = new Set();
    for (const header of headers) {
        const norm = (0, jurimetria_1.normalizeText)(header);
        if (IGNORED_HEADERS.has(norm))
            continue;
        let target = '';
        for (const [key, synonyms] of Object.entries(COLUMN_SYNONYMS)) {
            if (used.has(key))
                continue;
            if (synonyms.includes(norm) || (0, jurimetria_1.normalizeText)(key) === norm) {
                target = key;
                break;
            }
        }
        if (!target) {
            for (const field of settings.customFields) {
                if (used.has(field.key))
                    continue;
                if ((0, jurimetria_1.normalizeText)(field.label) === norm || (0, jurimetria_1.normalizeText)(field.key) === norm) {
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
function readWorkbookRows(buffer) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const all = [];
    for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet)
            continue;
        const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
        for (const row of rows)
            all.push(row);
    }
    return all;
}
function isBlankRow(row) {
    return Object.values(row).every((v) => String(v !== null && v !== void 0 ? v : '').trim() === '');
}
exports.importJurisFromExcel = (0, https_1.onCall)({
    region: 'southamerica-east1',
    memory: '1GiB',
    timeoutSeconds: 540,
}, async (request) => {
    var _a, _b, _c, _d, _e;
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Usuário deve estar autenticado');
    }
    const { organizationId, fileData, fileName, mode = 'preview', policy, selecao, } = request.data || {};
    if (!organizationId || !fileData) {
        throw new https_1.HttpsError('invalid-argument', 'organizationId e fileData são obrigatórios');
    }
    const db = admin.firestore();
    const userId = request.auth.uid;
    const membershipSnap = await db
        .collection('userOrganizations')
        .doc(`${userId}_${organizationId}`)
        .get();
    if (!membershipSnap.exists || (0, vinculo_1.vinculoBloqueado)(membershipSnap.data())) {
        throw new https_1.HttpsError('permission-denied', 'Você não é membro desta organização');
    }
    const orgSnap = await db.collection('organizations').doc(organizationId).get();
    if (!orgSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Organização não encontrada');
    }
    const settings = (0, jurimetria_1.resolveJurimetriaSettings)(orgSnap.data());
    const effectivePolicy = policy === 'update' || policy === 'preserve' ? policy : settings.importPolicy;
    // 1. Leitura do arquivo -----------------------------------------------
    const buffer = Buffer.from(fileData, 'base64');
    let rawRows = [];
    try {
        // JSON primeiro (é o formato que o cliente usa para enviar tabelas
        // já extraídas de documentos .docx).
        const parsed = JSON.parse(buffer.toString('utf-8'));
        rawRows = Array.isArray(parsed) ? parsed : [parsed];
    }
    catch (_f) {
        try {
            rawRows = readWorkbookRows(buffer);
        }
        catch (_g) {
            throw new https_1.HttpsError('invalid-argument', 'Não foi possível ler o arquivo. Use Excel (.xlsx, .xls), CSV ou JSON.');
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
    const maxLinhas = await (0, cotas_1.limiteImportacao)(MAX_ROWS);
    if (rawRows.length > maxLinhas) {
        throw new https_1.HttpsError('invalid-argument', `Arquivo muito grande (${rawRows.length} linhas). Máximo: ${maxLinhas}.`);
    }
    // 2. Mapeamento de colunas --------------------------------------------
    const headers = [...new Set(rawRows.flatMap((r) => Object.keys(r)))];
    const columnMap = mapColumns(headers, settings);
    const unmappedHeaders = headers.filter((h) => !columnMap[h] && !IGNORED_HEADERS.has((0, jurimetria_1.normalizeText)(h)));
    if (!Object.values(columnMap).includes('numero_processo')) {
        throw new https_1.HttpsError('invalid-argument', 'Não foi encontrada uma coluna com o número do processo (CNJ). '
            + `Cabeçalhos lidos: ${headers.slice(0, 15).join(', ')}`);
    }
    // 3. Análise linha a linha --------------------------------------------
    const parsed = [];
    const corrections = [];
    const threshold = settings.fuzzyThreshold;
    const noteCorrection = (rowNum, field, from, to) => {
        if (!from || from === to)
            return;
        if (corrections.length >= 500)
            return;
        corrections.push({ row: rowNum, field, from, to });
    };
    // Avisos: o que NÃO foi ajustado e fica como veio (fora da lista,
    // ambíguo) ou ficou em branco por não ser legível. A pessoa vê na prévia.
    const avisos = [];
    const noteAviso = (rowNum, field, value, motivo) => {
        if (avisos.length < 500)
            avisos.push({ row: rowNum, field, value: value.slice(0, 120), motivo });
    };
    const noteForaDaLista = (rowNum, field, m) => {
        var _a;
        if (!m.value)
            return;
        noteAviso(rowNum, field, m.value, ((_a = m.ambiguo) === null || _a === void 0 ? void 0 : _a.length)
            ? `parecido com mais de uma opção (${m.ambiguo.slice(0, 4).join(' / ')}); entra como veio`
            : 'fora da lista do órgão; entra como veio');
    };
    rawRows.forEach((raw, index) => {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j;
        const rowNum = index + 2; // linha 1 é o cabeçalho
        const pick = (key) => {
            for (const [header, target] of Object.entries(columnMap)) {
                if (target === key && raw[header] !== undefined)
                    return raw[header];
            }
            return '';
        };
        const numeroOriginal = String((_a = pick('numero_processo')) !== null && _a !== void 0 ? _a : '').trim();
        const numeroNorm = (0, jurimetria_1.normalizeProcessNumber)(numeroOriginal);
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
        const dataJuri = (0, jurimetria_1.parseJuriDate)(dataOriginal);
        // Um júri cancelado não tem data — exigi-la rejeitaria linhas
        // legítimas. Nos demais casos a data continua obrigatória.
        // Realização: coluna opcional. Vazia não informa nada (o júri já
        // gravado mantém a sua). Valor fora da lista NÃO vira "realizado":
        // a linha é recusada para a pessoa corrigir a planilha ou cadastrar
        // a opção na lista da Realização.
        const realizacaoOriginal = String((_b = pick('realizacao')) !== null && _b !== void 0 ? _b : '').trim();
        const realizacao = (_c = (0, jurimetria_1.reconhecerRealizacao)(realizacaoOriginal, settings.realizacoes)) !== null && _c !== void 0 ? _c : '';
        if (realizacaoOriginal && !realizacao) {
            parsed.push({
                row: rowNum, status: 'invalido', numero_processo: numeroOriginal,
                numero_processo_norm: numeroNorm, core: {}, values: {},
                error: `Realização não reconhecida: "${realizacaoOriginal.slice(0, 60)}" (corrija a planilha ou cadastre a opção na lista da Realização)`,
            });
            return;
        }
        if (!dataJuri && (0, jurimetria_1.comportamentoDaRealizacao)(realizacao || 'realizado') !== 'cancelado') {
            parsed.push({
                row: rowNum, status: 'invalido', numero_processo: numeroOriginal,
                numero_processo_norm: numeroNorm, core: {}, values: {},
                error: String(dataOriginal !== null && dataOriginal !== void 0 ? dataOriginal : '').trim()
                    ? `Data inválida: "${String(dataOriginal).trim()}"`
                    : 'Data do júri vazia',
            });
            return;
        }
        if (realizacaoOriginal && (0, jurimetria_1.normalizeText)(realizacaoOriginal) !== realizacao) {
            noteCorrection(rowNum, 'Realização', realizacaoOriginal, realizacao);
        }
        const comarcaOriginal = String((_d = pick('comarca')) !== null && _d !== void 0 ? _d : '').trim();
        const comarcaMatch = (0, jurimetria_1.fuzzyMatchFromList)(comarcaOriginal, settings.comarcas, threshold);
        if (comarcaMatch.matched)
            noteCorrection(rowNum, 'Comarca', comarcaOriginal, comarcaMatch.value);
        else
            noteForaDaLista(rowNum, 'Comarca', comarcaMatch);
        const tipoOriginal = String((_e = pick('tipo')) !== null && _e !== void 0 ? _e : '').trim();
        const tipoMatch = (0, jurimetria_1.normalizeTipo)(tipoOriginal, settings.tipos, threshold);
        if (tipoMatch.matched)
            noteCorrection(rowNum, 'Matéria / Tipo', tipoOriginal, tipoMatch.value);
        else
            noteForaDaLista(rowNum, 'Matéria / Tipo', tipoMatch);
        const resultadoOriginal = String((_f = pick('resultado')) !== null && _f !== void 0 ? _f : '').trim();
        const resultadoMatch = (0, jurimetria_1.normalizeResultado)(resultadoOriginal, settings.resultados, threshold);
        if (resultadoMatch.matched)
            noteCorrection(rowNum, 'Espécie', resultadoOriginal, resultadoMatch.value);
        else
            noteForaDaLista(rowNum, 'Espécie', resultadoMatch);
        const core = {
            numero_processo: numeroOriginal.slice(0, 60),
            data_juri: dataJuri || '',
            realizacao,
            realizacao_justificativa: '',
            comarca: comarcaMatch.value.slice(0, 160),
            tipo: tipoMatch.value.slice(0, 40),
            resultado: resultadoMatch.value.slice(0, 80),
            promotor: String((_g = pick('promotor')) !== null && _g !== void 0 ? _g : '').trim().slice(0, 160),
            horario_inicio: (0, jurimetria_1.normalizeHorario)(pick('horario_inicio')),
            horario: (0, jurimetria_1.normalizeHorario)(pick('horario')),
            vara: String((_h = pick('vara')) !== null && _h !== void 0 ? _h : '').trim().slice(0, 160),
            observacoes: String((_j = pick('observacoes')) !== null && _j !== void 0 ? _j : '').trim().slice(0, 2000),
        };
        // Colunas personalizadas do órgão presentes na planilha.
        const values = {};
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
                    if (!Number.isFinite(n))
                        noteAviso(rowNum, field.label, String(rawValue).trim(), 'não é um número; ficou em branco');
                    break;
                }
                case 'boolean': {
                    const s = (0, jurimetria_1.normalizeText)(rawValue);
                    if (rawValue === true || ['sim', 'true', '1', 'yes', 'x', 's'].includes(s))
                        values[field.key] = true;
                    else if (rawValue === false || ['nao', 'false', '0', 'no', 'n'].includes(s))
                        values[field.key] = false;
                    else {
                        values[field.key] = '';
                        noteAviso(rowNum, field.label, String(rawValue).trim(), 'não é sim nem não; ficou em branco');
                    }
                    break;
                }
                case 'date':
                    values[field.key] = (0, jurimetria_1.parseJuriDate)(rawValue) || '';
                    if (!values[field.key])
                        noteAviso(rowNum, field.label, String(rawValue).trim(), 'data inválida; ficou em branco');
                    break;
                case 'select': {
                    const m = (0, jurimetria_1.fuzzyMatchFromList)(rawValue, field.options, threshold);
                    if (m.matched)
                        noteCorrection(rowNum, field.label, String(rawValue).trim(), m.value);
                    else
                        noteForaDaLista(rowNum, field.label, m);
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
        });
    });
    // 3b. Mesmo processo mais de uma vez no arquivo ------------------------
    // Vale a linha de data mais recente (empate: a mais abaixo); as outras
    // viram fatos anteriores desse júri (remarcado, cancelado...), seja qual
    // for a ordem em que aparecem. Ver shared/maisRecente.ts.
    for (const g of (0, maisRecente_1.agruparPorMaisRecente)(parsed.filter((p) => p.status !== 'invalido'), (p) => p.numero_processo_norm, (p) => p.core.data_juri)) {
        if (g.anteriores.length === 0)
            continue;
        g.atual.anteriores = g.anteriores;
        for (const a of g.anteriores) {
            a.status = 'historico';
            a.prevaleceu = `linha ${g.atual.row}`;
        }
    }
    // 4. Confronto com o banco --------------------------------------------
    const candidates = parsed.filter((p) => p.status === 'novo');
    const existingByNorm = new Map();
    for (let i = 0; i < candidates.length; i += LOOKUP_CHUNK) {
        const chunk = candidates.slice(i, i + LOOKUP_CHUNK);
        const keys = [...new Set(chunk.map((c) => c.numero_processo_norm))];
        if (keys.length === 0)
            continue;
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
        if (!existing)
            continue;
        // Duas situações MUITO diferentes se escondem em "o processo já
        // existe", e tratá-las igual é o que fazia uma reimportação mais
        // completa parecer um monte de conflito:
        //
        //   fills → o campo está VAZIO no banco e a planilha traz valor.
        //           É ganho puro de informação: nada se perde ao aplicar.
        //   diffs → o campo TEM valor no banco e a planilha traz outro.
        //           Aí sim é divergência, e quem decide é a política do órgão.
        const diffs = [];
        const fills = [];
        // Regra da data mais recente: o estado atual é o da data mais
        // recente, não o da última planilha importada.
        const comparacao = (0, maisRecente_1.compararComAtual)(item.core.data_juri, existing.data.data_juri);
        const maisAntiga = comparacao === 'mais_antiga';
        const classify = (field, current, incoming) => {
            // Célula vazia na planilha nunca apaga o que já está gravado.
            if (!incoming)
                return;
            // Dado mais antigo não mexe na sessão (data, realização,
            // resultado, horários, observações): isso vira fato anterior.
            if (maisAntiga && jurimetria_1.JURI_CAMPOS_DA_SESSAO.includes(field))
                return;
            if (!current)
                fills.push({ field, current, incoming });
            else if (current !== incoming && !maisAntiga)
                diffs.push({ field, current, incoming });
        };
        for (const field of jurimetria_1.JURI_COMPARABLE_FIELDS) {
            // `realizacao` ausente no banco significa "realizado" (registros
            // anteriores ao campo). Comparar contra '' marcaria toda a base
            // antiga como preenchível, gerando ruído sem informação nova.
            const raw = existing.data[field];
            const current = field === 'realizacao'
                ? String(raw !== null && raw !== void 0 ? raw : 'realizado').trim()
                : String(raw !== null && raw !== void 0 ? raw : '').trim();
            classify(field, current, String((_a = item.core[field]) !== null && _a !== void 0 ? _a : '').trim());
        }
        for (const field of settings.customFields) {
            classify(field.key, String((_c = (_b = existing.data.values) === null || _b === void 0 ? void 0 : _b[field.key]) !== null && _c !== void 0 ? _c : '').trim(), String((_d = item.values[field.key]) !== null && _d !== void 0 ? _d : '').trim());
        }
        item.existingId = existing.id;
        item.currentDate = String((_e = existing.data.data_juri) !== null && _e !== void 0 ? _e : '').trim();
        item.currentRealizacao = (0, jurimetria_1.normalizeRealizacao)(existing.data.realizacao, settings.realizacoes);
        item.currentHistory = Array.isArray(existing.data.date_history)
            ? existing.data.date_history
            : [];
        if (maisAntiga) {
            // A linha inteira é um fato anterior; só completa lacunas
            // que não são da sessão (comarca, matéria, vara...).
            item.status = 'historico';
            item.prevaleceu = 'registro já gravado (data mais recente)';
            if (fills.length > 0)
                item.fills = fills;
        }
        else if (comparacao === 'mais_recente' && (diffs.length > 0 || fills.length > 0)) {
            item.status = 'mais_recente';
            item.diffs = diffs;
            item.fills = fills;
        }
        else if (diffs.length > 0) {
            item.status = 'conflito';
            item.diffs = diffs;
            // Um conflito pode trazer lacunas junto; elas são aplicadas
            // quando a linha for gravada.
            if (fills.length > 0)
                item.fills = fills;
        }
        else if (fills.length > 0) {
            item.status = 'atualizacao';
            item.fills = fills;
        }
        else {
            item.status = 'sem_mudanca';
        }
    }
    const counts = Object.fromEntries(STATUS.map((s) => [s, parsed.filter((p) => p.status === s).length]));
    const sampleOf = (status) => parsed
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
        error: p.error || '',
    }));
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
    const logEntryFor = (action) => ({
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
    const propria = (item) => escolhida(item.row, item.status);
    const fatosDe = (item) => {
        const linha = (p) => ({
            data: p.core.data_juri || '',
            // Situação não informada na planilha fica não informada.
            realizacao: p.core.realizacao ? (0, jurimetria_1.normalizeRealizacao)(p.core.realizacao, settings.realizacoes) : '',
            origem: `"${sourceLabel}", linha ${p.row}`,
        });
        // Linhas mais antigas do mesmo processo no arquivo só entram se escolhidas.
        const fatos = (item.anteriores || []).filter((a) => escolhida(a.row, a.status)).map(linha);
        if (!propria(item))
            return fatos;
        if (item.status === 'historico' && item.existingId)
            fatos.push(linha(item));
        if (item.status === 'mais_recente' && item.existingId) {
            fatos.push({
                data: item.currentDate || '',
                realizacao: (0, jurimetria_1.normalizeRealizacao)(item.currentRealizacao),
                origem: 'registro anterior no SIGO',
            });
        }
        return fatos;
    };
    const dataAtualDe = (item) => !propria(item) || item.status === 'historico' || item.status === 'sem_mudanca'
        || (item.status === 'conflito' && effectivePolicy !== 'update')
        ? (item.currentDate || '')
        : (item.core.data_juri || '');
    const toCreate = parsed.filter((p) => p.status === 'novo' && escolhida(p.row, p.status));
    // Enriquecimento (preencher campos VAZIOS) é sempre aplicado: não
    // sobrescreve nada e a alternativa seria descartar informação que a
    // planilha tem e o banco não. Data MAIS RECENTE prevalece sob qualquer
    // política. Já SOBRESCREVER valor da MESMA data continua dependendo da
    // política do órgão. Dado mais antigo vira fato anterior.
    const toUpdate = parsed.filter((p) => !!p.existingId && p.status !== 'invalido'
        && (propria(p) || (p.anteriores || []).some((a) => escolhida(a.row, a.status))));
    let created = 0;
    let updated = 0;
    let enriched = 0;
    let fatosRegistrados = 0;
    const historyTargets = [];
    let batch = db.batch();
    let opCount = 0;
    const flush = async () => {
        if (opCount === 0)
            return;
        await batch.commit();
        batch = db.batch();
        opCount = 0;
    };
    const metaFato = { userId, userName, agora: now.toISOString() };
    for (const item of toCreate) {
        const ref = db.collection('juris').doc();
        const fatos = (0, jurimetria_1.historicoDosFatos)(fatosDe(item), item.core.data_juri || '', [], metaFato);
        fatosRegistrados += fatos.length;
        const log = fatos.length > 0
            ? [createEntry, logEntryFor(`${fatos.length} fato(s) anterior(es) de "${sourceLabel}" registrado(s) no histórico de datas`)]
            : [createEntry];
        const _h = item.core, { realizacao: realizacaoDaLinha } = _h, semRealizacao = __rest(_h, ["realizacao"]);
        batch.set(ref, Object.assign(Object.assign(Object.assign({ id: ref.id, organization_id: organizationId }, semRealizacao), (realizacaoDaLinha ? { realizacao: realizacaoDaLinha } : {})), { numero_processo_norm: item.numero_processo_norm, values: item.values, responsible_user_id: null, responsible_user_name: null, source: 'import', imported_from: sourceLabel, created_by: userId, created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp(), updated_by: userId, date_history: fatos, activity_log: log }));
        for (const entry of log)
            historyTargets.push({ ref, entry });
        created += 1;
        opCount += 1;
        if (opCount >= WRITE_BATCH)
            await flush();
    }
    for (const item of toUpdate) {
        if (!item.existingId)
            continue;
        const ref = db.collection('juris').doc(item.existingId);
        // Mais recente aplica tudo; conflito da mesma data, só se a política
        // mandar atualizar; nos demais casos, só as lacunas.
        const aplicaTudo = item.status === 'mais_recente'
            || (item.status === 'conflito' && effectivePolicy === 'update');
        const aplicados = !propria(item)
            ? []
            : aplicaTudo
                ? [...(item.diffs || []), ...(item.fills || [])]
                : (item.fills || []);
        const fatos = (0, jurimetria_1.historicoDosFatos)(fatosDe(item), dataAtualDe(item), item.currentHistory || [], metaFato);
        if (aplicados.length === 0 && fatos.length === 0)
            continue;
        const partes = [];
        if (aplicados.length > 0) {
            const rotulos = aplicados.map((d) => FIELD_LABELS[d.field] || d.field).join(', ');
            partes.push(item.status === 'mais_recente'
                ? `Dados de data mais recente (${(0, maisRecente_1.dataBr)(item.core.data_juri)}) da importação de "${sourceLabel}" passaram a valer: ${rotulos}`
                : aplicaTudo
                    ? `Dados atualizados pela importação de "${sourceLabel}": ${rotulos}`
                    : `Dados complementados pela importação de "${sourceLabel}": ${rotulos}`);
        }
        if (fatos.length > 0) {
            partes.push(`${fatos.length} fato(s) anterior(es) registrado(s) no histórico de datas`);
        }
        const entry = logEntryFor(partes.join(' · '));
        const update = {
            updated_at: admin.firestore.FieldValue.serverTimestamp(),
            updated_by: userId,
            imported_from: sourceLabel,
            activity_log: admin.firestore.FieldValue.arrayUnion(entry),
        };
        for (const campo of aplicados) {
            if (jurimetria_1.JURI_COMPARABLE_FIELDS.includes(campo.field)) {
                update[campo.field] = item.core[campo.field];
            }
            else {
                update[`values.${campo.field}`] = item.values[campo.field];
            }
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
            if (!aplicaTudo)
                enriched += 1;
        }
        opCount += 1;
        if (opCount >= WRITE_BATCH)
            await flush();
    }
    await flush();
    // Espelho do histórico (best-effort — nunca falha a importação).
    try {
        for (let i = 0; i < historyTargets.length; i += WRITE_BATCH) {
            const histBatch = db.batch();
            for (const target of historyTargets.slice(i, i + WRITE_BATCH)) {
                histBatch.set(target.ref.collection('history').doc((0, history_1.historyEntryId)(target.entry)), Object.assign(Object.assign({}, target.entry), { created_at: admin.firestore.FieldValue.serverTimestamp() }));
            }
            await histBatch.commit();
        }
    }
    catch (histErr) {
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
            prior_facts: fatosRegistrados,
            total: rawRows.length,
            selection: !!selecao,
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    return Object.assign(Object.assign({}, report), { created, updated, enriched, fatosRegistrados });
});
//# sourceMappingURL=fromExcelJuris.js.map