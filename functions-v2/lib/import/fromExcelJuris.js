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
exports.importJurisFromExcel = exports.DECIDIVEIS = void 0;
exports.criarDecisao = criarDecisao;
exports.criarSelecao = criarSelecao;
exports.juntarReusDaMesmaSessao = juntarReusDaMesmaSessao;
const cotas_1 = require("../shared/cotas");
const vinculo_1 = require("../shared/vinculo");
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const XLSX = require("xlsx");
const history_1 = require("../shared/history");
const jurimetria_1 = require("../shared/jurimetria");
const maisRecente_1 = require("../shared/maisRecente");
/** Situações em que a pessoa escolhe linha a linha o que entra. */
const SELECIONAVEIS = new Set(['novo', 'atualizacao', 'conflito', 'mais_recente', 'mais_antiga', 'historico']);
/** Situações em que o júri já gravado muda e a pessoa decide: substituir ou manter. */
exports.DECIDIVEIS = ['conflito', 'mais_recente', 'mais_antiga'];
/**
 * Monta o teste "esta linha mantém o júri gravado?". Sem `manter` (chamada
 * antiga), vale a regra anterior: conflito conforme a política, data mais
 * antiga mantém, data mais recente substitui.
 */
function criarDecisao(manter, policyLegada) {
    if (!manter || typeof manter !== 'object') {
        return (_row, status) => status === 'mais_antiga' || (status === 'conflito' && policyLegada !== 'update');
    }
    const regras = new Map();
    for (const [status, regra] of Object.entries(manter)) {
        if (!exports.DECIDIVEIS.includes(status) || !regra || typeof regra !== 'object')
            continue;
        const r = regra;
        const linhas = new Set((Array.isArray(r.linhas) ? r.linhas : [])
            .slice(0, MAX_ROWS + 10)
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n > 0));
        regras.set(status, { todas: r.todas === true, linhas });
    }
    return (row, status) => {
        const regra = regras.get(status);
        if (!regra)
            return false;
        return regra.todas ? !regra.linhas.has(row) : regra.linhas.has(row);
    };
}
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
const STATUS = [
    'novo', 'sem_mudanca', 'atualizacao', 'conflito', 'mais_recente', 'mais_antiga', 'historico', 'outro_reu', 'invalido',
];
/** Resultados por réu de uma linha: a lista da célula ou, sem ela, o resultado único. */
function resultadosDaLinha(p) {
    return p.core.resultados_reus ? p.core.resultados_reus.split(jurimetria_1.JURI_SEPARADOR_REUS) : [p.core.resultado || ''];
}
/**
 * Junta as linhas de réus diferentes da mesma sessão (processo + data) num só
 * júri: a primeira linha fica com `reus` e `resultados_reus`; as outras viram
 * `outro_reu`. Réus distintos = coluna do réu com valores diferentes, ou, sem a
 * coluna, todas as linhas com resultado e nem todos iguais. Exportada para teste.
 */
function juntarReusDaMesmaSessao(parsed, temColunaReu) {
    const porSessao = new Map();
    for (const p of parsed) {
        if (p.status === 'invalido' || !p.core.data_juri)
            continue;
        const chave = `${p.numero_processo_norm}|${p.core.data_juri}`;
        if (!porSessao.has(chave))
            porSessao.set(chave, []);
        porSessao.get(chave).push(p);
    }
    for (const linhas of porSessao.values()) {
        if (linhas.length < 2)
            continue;
        // Cada réu fica com a ÚLTIMA linha que o traz (repetição do mesmo réu = correção).
        const porReu = new Map();
        // Nome de cada réu: o da coluna do réu ou, sem ela, a observação da linha.
        let nomeDe = (l) => l.reuNome || '';
        if (temColunaReu && linhas.some((l) => l.reuId)) {
            linhas.forEach((l, i) => porReu.set(l.reuId || `sem-identificacao-${i}`, l));
        }
        else {
            nomeDe = (l) => String(l.core.observacoes || '');
            // Sem a coluna do réu: observações diferentes em todas as linhas (em
            // regra, o nome de cada réu) também indicam réus distintos, mesmo com
            // o mesmo resultado. Senão, só resultados diferentes indicam réus.
            const obs = linhas.map((l) => (0, jurimetria_1.normalizeText)(String(l.core.observacoes || '')));
            if (obs.every(Boolean) && new Set(obs).size === linhas.length) {
                linhas.forEach((l, i) => porReu.set(String(i), l));
            }
            else {
                nomeDe = () => '';
                const resultados = linhas.map((l) => resultadosDaLinha(l).join(jurimetria_1.JURI_SEPARADOR_REUS));
                if (resultados.some((r) => !r.replace(/\s|\|/g, '')) || new Set(resultados).size < 2)
                    continue;
                linhas.forEach((l, i) => porReu.set(String(i), l));
            }
        }
        if (porReu.size < 2)
            continue;
        const principal = linhas[0];
        const resultados = [...porReu.values()].flatMap(resultadosDaLinha);
        // Um nome por resultado: a linha com vários resultados repete o nome.
        const nomes = [...porReu.values()].flatMap((l) => resultadosDaLinha(l).map(() => nomeDe(l)));
        const informada = Math.max(...linhas.map((l) => (0, jurimetria_1.lerQuantidadeReus)(l.core.reus)));
        const reus = Math.min(jurimetria_1.JURI_MAX_REUS, Math.max(informada, resultados.length));
        while (resultados.length < reus)
            resultados.push('');
        // Dados da sessão: os da primeira linha; o que ela deixou vazio vem das outras.
        for (const outra of linhas.slice(1)) {
            for (const [campo, valor] of Object.entries(outra.core)) {
                if (!principal.core[campo] && valor)
                    principal.core[campo] = valor;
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
            ? resultados.slice(0, reus).join(jurimetria_1.JURI_SEPARADOR_REUS)
            : '';
        principal.core.resultado = (0, jurimetria_1.resultadoGeralDosReus)(resultados);
        principal.core.reus_nomes = (0, jurimetria_1.sanitizeNomesDosReus)(nomes, reus).join(jurimetria_1.JURI_SEPARADOR_REUS);
        principal.reusLinhas = linhas.slice(1).map((l) => l.row);
    }
}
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
    const { organizationId, fileData, fileName, mode = 'preview', policy, selecao, manter, } = request.data || {};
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
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l;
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
        // Uma célula pode trazer o resultado de cada réu ("Procedência; Improcedência").
        const resultadoOriginal = String((_f = pick('resultado')) !== null && _f !== void 0 ? _f : '').trim();
        const partesResultado = (0, jurimetria_1.separarResultados)(resultadoOriginal);
        const resultadosLidos = (partesResultado.length > 1 ? partesResultado : [resultadoOriginal]).map((r) => {
            const m = (0, jurimetria_1.normalizeResultado)(r, settings.resultados, threshold);
            if (m.matched)
                noteCorrection(rowNum, 'Espécie', r, m.value);
            else
                noteForaDaLista(rowNum, 'Espécie', m);
            return m.value.slice(0, 80);
        });
        const resultadoMatch = {
            value: resultadosLidos.length > 1 ? (0, jurimetria_1.resultadoGeralDosReus)(resultadosLidos) : resultadosLidos[0],
        };
        // Réus: quantidade informada na coluna e/ou um resultado por réu na célula.
        const reusOriginal = String((_g = pick('reus')) !== null && _g !== void 0 ? _g : '').trim();
        const reusColuna = (0, jurimetria_1.lerQuantidadeReus)(reusOriginal);
        if (reusOriginal && !reusColuna) {
            noteAviso(rowNum, 'Quantidade de réus', reusOriginal, 'não é um número inteiro de 1 a 50; ficou em branco');
        }
        const reus = Math.max(reusColuna, resultadosLidos.length > 1 ? resultadosLidos.length : 0);
        const resultadosReus = resultadosLidos.length > 1 ? [...resultadosLidos] : [];
        while (resultadosReus.length > 0 && resultadosReus.length < reus)
            resultadosReus.push('');
        const decisaoOriginal = (0, jurimetria_1.normalizeText)(pick('decisao'));
        const decisaoPlanilha = ['sim', 's', 'x', 'true', '1', 'substituir', 'atualizar'].includes(decisaoOriginal) ? 'substituir'
            : ['nao', 'n', 'false', '0', 'manter', 'preservar'].includes(decisaoOriginal) ? 'manter'
                : undefined;
        const core = {
            numero_processo: numeroOriginal.slice(0, 60),
            data_juri: dataJuri || '',
            realizacao,
            realizacao_justificativa: '',
            comarca: comarcaMatch.value.slice(0, 160),
            tipo: tipoMatch.value.slice(0, 40),
            resultado: resultadoMatch.value.slice(0, 80),
            promotor: String((_h = pick('promotor')) !== null && _h !== void 0 ? _h : '').trim().slice(0, 160),
            horario_inicio: (0, jurimetria_1.normalizeHorario)(pick('horario_inicio')),
            horario: (0, jurimetria_1.normalizeHorario)(pick('horario')),
            vara: String((_j = pick('vara')) !== null && _j !== void 0 ? _j : '').trim().slice(0, 160),
            observacoes: String((_k = pick('observacoes')) !== null && _k !== void 0 ? _k : '').trim().slice(0, 2000),
            // '' = a planilha não informa (não mexe no gravado).
            reus: reus ? String(reus) : '',
            resultados_reus: resultadosReus.join(jurimetria_1.JURI_SEPARADOR_REUS),
            reus_nomes: '',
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
            reuId: (0, jurimetria_1.normalizeText)(pick('reu')).slice(0, 200) || undefined,
            reuNome: String((_l = pick('reu')) !== null && _l !== void 0 ? _l : '').trim().slice(0, 120) || undefined,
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
    for (const g of (0, maisRecente_1.agruparPorMaisRecente)(parsed.filter((p) => p.status !== 'invalido' && p.status !== 'outro_reu'), (p) => p.numero_processo_norm, (p) => p.core.data_juri)) {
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
        // A data só classifica a linha (mesma, mais recente, mais antiga);
        // quem decide o que vale é a pessoa: por padrão a última planilha
        // prevalece (substituir), e o estado gravado vai ao histórico.
        const comparacao = (0, maisRecente_1.compararComAtual)(item.core.data_juri, existing.data.data_juri);
        const maisAntiga = comparacao === 'mais_antiga';
        const classify = (field, current, incoming) => {
            // Célula vazia na planilha nunca apaga o que já está gravado.
            if (!incoming)
                return;
            if (!current)
                fills.push({ field, current, incoming });
            else if (current !== incoming)
                diffs.push({ field, current, incoming });
        };
        for (const field of jurimetria_1.JURI_COMPARABLE_FIELDS) {
            // `realizacao` ausente no banco significa "realizado" e `reus`
            // ausente, 1 réu (registros anteriores aos campos). Comparar
            // contra '' marcaria a base antiga inteira como preenchível.
            classify(field, (0, jurimetria_1.valorComparavelDoJuri)(field, existing.data), String((_a = item.core[field]) !== null && _a !== void 0 ? _a : '').trim());
        }
        for (const field of settings.customFields) {
            classify(field.key, String((_c = (_b = existing.data.values) === null || _b === void 0 ? void 0 : _b[field.key]) !== null && _c !== void 0 ? _c : '').trim(), String((_d = item.values[field.key]) !== null && _d !== void 0 ? _d : '').trim());
        }
        item.existingId = existing.id;
        item.tinhaResultadosPorReu = (0, jurimetria_1.valorComparavelDoJuri)('resultados_reus', existing.data) !== '';
        item.currentDate = String((_e = existing.data.data_juri) !== null && _e !== void 0 ? _e : '').trim();
        item.currentRealizacao = (0, jurimetria_1.normalizeRealizacao)(existing.data.realizacao, settings.realizacoes);
        item.currentHistory = Array.isArray(existing.data.date_history)
            ? existing.data.date_history
            : [];
        if (maisAntiga) {
            // Substituir: a linha passa a valer. Manter: vira fato anterior
            // e só completa lacunas que não são da sessão.
            item.status = 'mais_antiga';
            item.prevaleceu = 'registro já gravado (data mais recente)';
            item.diffs = diffs;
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
        reus: p.core.reus || '',
        resultados_reus: p.core.resultados_reus || '',
        reus_nomes: p.core.reus_nomes || '',
        reusLinhas: p.reusLinhas || [],
        decisaoPlanilha: p.decisaoPlanilha || '',
        error: p.error || '',
    }));
    // Decisões da coluna "Substituir" da planilha, completas (não só as da
    // amostra): a tela parte delas para marcar o que é mantido.
    const decisoesPlanilha = { manter: {}, substituir: {} };
    for (const p of parsed) {
        if (!p.decisaoPlanilha || !exports.DECIDIVEIS.includes(p.status))
            continue;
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
            && (0, jurimetria_1.lerQuantidadeReus)(p.core.reus) > 1).length,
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
    // Júri já gravado que muda: substituir (padrão, a última planilha
    // prevalece) ou manter (a planilha só completa o que falta).
    const mantem = criarDecisao(manter, effectivePolicy);
    const substitui = (item) => exports.DECIDIVEIS.includes(item.status) && !mantem(item.row, item.status);
    const fatosDe = (item) => {
        const linha = (p) => ({
            data: p.core.data_juri || '',
            // Situação não informada na planilha fica não informada.
            realizacao: p.core.realizacao ? (0, jurimetria_1.normalizeRealizacao)(p.core.realizacao, settings.realizacoes) : '',
            origem: `"${sourceLabel}", linha ${p.row}`,
        });
        // Linhas mais antigas do mesmo processo no arquivo só entram se escolhidas.
        const fatos = (item.anteriores || []).filter((a) => escolhida(a.row, a.status)).map(linha);
        if (!propria(item) || !item.existingId)
            return fatos;
        // Manter o gravado diante de outra data: a linha da planilha não se
        // perde, fica registrada no histórico de datas do júri.
        if ((item.status === 'mais_antiga' || item.status === 'mais_recente') && !substitui(item)) {
            fatos.push(linha(item));
        }
        // Substituir por outra data: o estado gravado vai ao histórico.
        if ((item.status === 'mais_recente' || item.status === 'mais_antiga') && substitui(item)) {
            fatos.push({
                data: item.currentDate || '',
                realizacao: (0, jurimetria_1.normalizeRealizacao)(item.currentRealizacao),
                origem: item.status === 'mais_antiga'
                    ? `registro anterior no SIGO, substituído pela planilha "${sourceLabel}"`
                    : 'registro anterior no SIGO',
            });
        }
        return fatos;
    };
    const dataAtualDe = (item) => propria(item) && substitui(item) && item.core.data_juri
        ? item.core.data_juri
        : (item.currentDate || '');
    const toCreate = parsed.filter((p) => p.status === 'novo' && escolhida(p.row, p.status));
    // Enriquecimento (preencher campos VAZIOS) é sempre aplicado: não
    // sobrescreve nada e a alternativa seria descartar informação que a
    // planilha tem e o banco não. SOBRESCREVER depende da decisão de cada
    // linha (substituir é o padrão: a última planilha prevalece).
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
        const _h = item.core, { realizacao: realizacaoDaLinha, reus: reusDaLinha, resultados_reus: resultadosReus, reus_nomes: nomesDosReus } = _h, resto = __rest(_h, ["realizacao", "reus", "resultados_reus", "reus_nomes"]);
        batch.set(ref, Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({ id: ref.id, organization_id: organizationId }, resto), (realizacaoDaLinha ? { realizacao: realizacaoDaLinha } : {})), (reusDaLinha ? { reus: (0, jurimetria_1.valorParaGravarNoJuri)('reus', reusDaLinha) } : {})), (resultadosReus ? { resultados_reus: (0, jurimetria_1.valorParaGravarNoJuri)('resultados_reus', resultadosReus) } : {})), (nomesDosReus ? { reus_nomes: (0, jurimetria_1.valorParaGravarNoJuri)('reus_nomes', nomesDosReus) } : {})), { numero_processo_norm: item.numero_processo_norm, values: item.values, responsible_user_id: null, responsible_user_name: null, source: 'import', imported_from: sourceLabel, created_by: userId, created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp(), updated_by: userId, date_history: fatos, activity_log: log }));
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
        // Substituir aplica tudo o que a linha traz. Manter (e atualização)
        // só completa lacunas; numa data diferente da gravada, manter não
        // toca nos dados da sessão (data, realização, resultado, horários).
        const aplicaTudo = substitui(item);
        const outraData = item.status === 'mais_recente' || item.status === 'mais_antiga';
        const aplicados = !propria(item)
            ? []
            : aplicaTudo
                ? [...(item.diffs || []), ...(item.fills || [])]
                : (item.fills || []).filter((f) => !outraData || !jurimetria_1.JURI_CAMPOS_DA_SESSAO.includes(f.field));
        const fatos = (0, jurimetria_1.historicoDosFatos)(fatosDe(item), dataAtualDe(item), item.currentHistory || [], metaFato);
        if (aplicados.length === 0 && fatos.length === 0)
            continue;
        const partes = [];
        if (aplicados.length > 0) {
            const rotulos = aplicados.map((d) => FIELD_LABELS[d.field] || d.field).join(', ');
            partes.push(item.status === 'mais_recente' && aplicaTudo
                ? `Dados de data mais recente (${(0, maisRecente_1.dataBr)(item.core.data_juri)}) da importação de "${sourceLabel}" passaram a valer: ${rotulos}`
                : item.status === 'mais_antiga' && aplicaTudo
                    ? `A última planilha importada ("${sourceLabel}", júri de ${(0, maisRecente_1.dataBr)(item.core.data_juri)}) substituiu os dados gravados: ${rotulos}`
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
                update[campo.field] = (0, jurimetria_1.valorParaGravarNoJuri)(campo.field, item.core[campo.field]);
            }
            else {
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
            older_than_saved: counts.mais_antiga,
            extra_defendant_rows: counts.outro_reu,
            keep_choice: !!manter,
            prior_facts: fatosRegistrados,
            total: rawRows.length,
            selection: !!selecao,
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    return Object.assign(Object.assign({}, report), { created, updated, enriched, fatosRegistrados });
});
//# sourceMappingURL=fromExcelJuris.js.map