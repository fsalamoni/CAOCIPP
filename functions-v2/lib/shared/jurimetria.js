"use strict";
// ============================================================================
// JURIMETRIA — regras compartilhadas do módulo (flag: jurimetria_enabled)
// ----------------------------------------------------------------------------
// Espelha `src/constants/jurimetria.js` no frontend. O SERVIDOR é a fonte da
// verdade: tudo que chega do cliente passa pelos sanitizadores daqui antes de
// ser gravado.
//
// Mantenha as chaves e os defaults em sincronia entre os dois arquivos.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.JURI_CAMPOS_DA_SESSAO = exports.JURI_COMPARABLE_FIELDS = exports.JURI_SEPARADOR_REUS = exports.JURI_MAX_REUS = exports.FUZZY_MARGEM = exports.JURIMETRIA_DEFAULT_SETTINGS = exports.JURIMETRIA_EXPEDIENTE_PADRAO = exports.JURIMETRIA_RESULTADO_CORES_PADRAO = exports.JURIMETRIA_CUSTOM_FIELD_TYPES = exports.JURIMETRIA_LOCKED_FIELD_KEYS = exports.JURIMETRIA_CORE_FIELD_KEYS = exports.JURIMETRIA_REALIZACOES_PADRAO = exports.JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA = exports.JURIMETRIA_REALIZACAO_VALUES = exports.JURIMETRIA_COMPORTAMENTOS = exports.JURIMETRIA_REALIZACAO_PADRAO = exports.JURIMETRIA_COMARCAS = exports.JURIMETRIA_DISSOLUCAO_RESULTADOS = exports.JURIMETRIA_PONTUACAO_PADRAO = exports.JURIMETRIA_TIPOS = exports.JURIMETRIA_RESULTADO_ALIASES = exports.JURIMETRIA_RESULTADOS = void 0;
exports.comportamentoDaRealizacao = comportamentoDaRealizacao;
exports.normalizeRealizacao = normalizeRealizacao;
exports.reconhecerRealizacao = reconhecerRealizacao;
exports.opcaoDaRealizacao = opcaoDaRealizacao;
exports.sanitizeRealizacoes = sanitizeRealizacoes;
exports.resolveRealizacaoChange = resolveRealizacaoChange;
exports.normalizeText = normalizeText;
exports.similarity = similarity;
exports.fuzzyMatchFromList = fuzzyMatchFromList;
exports.normalizeResultado = normalizeResultado;
exports.normalizeTipo = normalizeTipo;
exports.normalizeProcessNumber = normalizeProcessNumber;
exports.parseJuriDate = parseJuriDate;
exports.normalizeHorario = normalizeHorario;
exports.sanitizeFieldKey = sanitizeFieldKey;
exports.sanitizeJurimetriaSettings = sanitizeJurimetriaSettings;
exports.resolveJurimetriaSettings = resolveJurimetriaSettings;
exports.sanitizeJuriInput = sanitizeJuriInput;
exports.lerQuantidadeReus = lerQuantidadeReus;
exports.separarResultados = separarResultados;
exports.resultadoGeralDosReus = resultadoGeralDosReus;
exports.sanitizeReus = sanitizeReus;
exports.sanitizeNomesDosReus = sanitizeNomesDosReus;
exports.valorComparavelDoJuri = valorComparavelDoJuri;
exports.valorParaGravarNoJuri = valorParaGravarNoJuri;
exports.historicoDosFatos = historicoDosFatos;
const eprocPauta_1 = require("./eprocPauta");
const fechamentoConfig_1 = require("./tribunal/fechamentoConfig");
// ----------------------------------------------------------------------------
// Listas oficiais (origem: planilha do CAOJúri — MP/RS)
// ----------------------------------------------------------------------------
exports.JURIMETRIA_RESULTADOS = [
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
exports.JURIMETRIA_RESULTADO_ALIASES = {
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
exports.JURIMETRIA_TIPOS = [
    { sigla: 'CM', descricao: 'CONTRA MENOR' },
    { sigla: 'CP', descricao: 'CONTRA POLICIAIS' },
    { sigla: 'D', descricao: 'DOMÉSTICO (GERAL)' },
    { sigla: 'F', descricao: 'FEMINICÍDIO' },
    { sigla: 'FC', descricao: 'FATOS DO COTIDIANO' },
    { sigla: 'PP', descricao: 'PRATICADO POR POLICIAL' },
    { sigla: 'T', descricao: 'TRÁFICO' },
];
exports.JURIMETRIA_PONTUACAO_PADRAO = {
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
exports.JURIMETRIA_DISSOLUCAO_RESULTADOS = ['DISSOLUÇÃO'];
/**
 * Comarcas do Rio Grande do Sul, no formato "Nome (código)". Usada como lista
 * oficial padrão quando o órgão não configurou a sua.
 */
exports.JURIMETRIA_COMARCAS = [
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
exports.JURIMETRIA_REALIZACAO_PADRAO = 'realizado';
exports.JURIMETRIA_COMPORTAMENTOS = [
    'realizado', 'pendente', 'redesignado', 'cancelado',
];
/** Valores nativos (um por comportamento). */
exports.JURIMETRIA_REALIZACAO_VALUES = [...exports.JURIMETRIA_COMPORTAMENTOS];
/** Comportamentos em que a sessão NÃO aconteceu na data prevista. */
exports.JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA = [
    'redesignado', 'cancelado',
];
exports.JURIMETRIA_REALIZACOES_PADRAO = [
    { value: 'realizado', label: 'Realizado', comportamento: 'realizado', descricao: 'A sessão ocorreu e produziu um resultado.', ativa: true },
    { value: 'pendente', label: 'Pendente', comportamento: 'pendente', descricao: 'A sessão ainda não ocorreu: a data informada é a data prevista.', ativa: true },
    { value: 'redesignado', label: 'Redesignado', comportamento: 'redesignado', descricao: 'A sessão não ocorreu na data prevista e foi remarcada para uma nova data.', ativa: true },
    { value: 'cancelado', label: 'Cancelado', comportamento: 'cancelado', descricao: 'A sessão foi cancelada e não tem nova data marcada.', ativa: true },
];
const VALOR_PERSONALIZADO = /^(realizado|pendente|redesignado|cancelado):([a-z0-9_]{1,40})$/;
/** Comportamento de um valor de realização (ausente ou desconhecido = realizado). */
function comportamentoDaRealizacao(value) {
    const v = String(value !== null && value !== void 0 ? value : '').trim();
    if (exports.JURIMETRIA_COMPORTAMENTOS.includes(v))
        return v;
    const m = VALOR_PERSONALIZADO.exec(v);
    return m ? m[1] : 'realizado';
}
/**
 * Normaliza o valor recebido para um valor de opção. Aceita o valor gravado,
 * o rótulo da opção (útil na planilha) e as variações comuns de planilha;
 * qualquer coisa fora disso vira o padrão.
 */
function normalizeRealizacao(raw, opcoes = exports.JURIMETRIA_REALIZACOES_PADRAO) {
    var _a;
    return (_a = reconhecerRealizacao(raw, opcoes)) !== null && _a !== void 0 ? _a : exports.JURIMETRIA_REALIZACAO_PADRAO;
}
/**
 * Como `normalizeRealizacao`, mas sem padrão: vazio ou irreconhecível devolve
 * null. A importação usa esta: célula vazia não informa nada e valor estranho
 * não pode virar "realizado" calado.
 */
function reconhecerRealizacao(raw, opcoes = exports.JURIMETRIA_REALIZACOES_PADRAO) {
    const bruto = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!bruto)
        return null;
    if (opcoes.some((o) => o.value === bruto))
        return bruto;
    if (exports.JURIMETRIA_COMPORTAMENTOS.includes(bruto) || VALOR_PERSONALIZADO.test(bruto)) {
        return bruto;
    }
    const norm = normalizeText(raw);
    const porRotulo = opcoes.find((o) => normalizeText(o.label) === norm);
    if (porRotulo)
        return porRotulo.value;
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
function opcaoDaRealizacao(value, opcoes = exports.JURIMETRIA_REALIZACOES_PADRAO) {
    const v = String(value !== null && value !== void 0 ? value : '').trim() || exports.JURIMETRIA_REALIZACAO_PADRAO;
    const achada = opcoes.find((o) => o.value === v);
    if (achada)
        return achada;
    const comportamento = comportamentoDaRealizacao(v);
    const nativa = exports.JURIMETRIA_REALIZACOES_PADRAO.find((o) => o.value === comportamento);
    return Object.assign(Object.assign({}, nativa), { value: v, label: v.includes(':') ? v.split(':')[1] : nativa.label });
}
/**
 * Lista de opções do órgão. As quatro nativas estão sempre presentes (podem
 * ser renomeadas e desativadas, nunca removidas), e pelo menos uma fica ativa.
 * O comportamento vem do valor, nunca do que o cliente mandou.
 */
function sanitizeRealizacoes(value) {
    var _a, _b, _c;
    const raw = Array.isArray(value) ? value : [];
    const out = [];
    const vistos = new Set();
    for (const item of raw.slice(0, 40)) {
        if (!item || typeof item !== 'object')
            continue;
        const it = item;
        const v = String((_a = it.value) !== null && _a !== void 0 ? _a : '').trim();
        const nativa = exports.JURIMETRIA_REALIZACOES_PADRAO.find((o) => o.value === v);
        if (!nativa && !VALOR_PERSONALIZADO.test(v))
            continue;
        if (vistos.has(v))
            continue;
        vistos.add(v);
        const label = String((_b = it.label) !== null && _b !== void 0 ? _b : '').trim().slice(0, 60);
        out.push({
            value: v,
            label: label || (nativa === null || nativa === void 0 ? void 0 : nativa.label) || v.split(':')[1],
            comportamento: comportamentoDaRealizacao(v),
            descricao: String((_c = it.descricao) !== null && _c !== void 0 ? _c : '').trim().slice(0, 300),
            ativa: it.ativa !== false,
        });
    }
    for (const nativa of exports.JURIMETRIA_REALIZACOES_PADRAO) {
        if (!vistos.has(nativa.value))
            out.push(Object.assign({}, nativa));
    }
    if (!out.some((o) => o.ativa)) {
        out.find((o) => o.value === exports.JURIMETRIA_REALIZACAO_PADRAO).ativa = true;
    }
    return out;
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
function resolveRealizacaoChange(params) {
    var _a, _b, _c;
    const opcoes = params.opcoes || exports.JURIMETRIA_REALIZACOES_PADRAO;
    const currentRealizacao = normalizeRealizacao((_a = params.currentRealizacao) !== null && _a !== void 0 ? _a : exports.JURIMETRIA_REALIZACAO_PADRAO, opcoes);
    const currentDate = parseJuriDate(params.currentDate) || '';
    const realizacao = normalizeRealizacao((_b = params.nextRealizacao) !== null && _b !== void 0 ? _b : currentRealizacao, opcoes);
    const nextDate = parseJuriDate(params.nextDate) || '';
    const justificativa = String((_c = params.justificativa) !== null && _c !== void 0 ? _c : '').trim().slice(0, 1000);
    const comportamentoAtual = comportamentoDaRealizacao(currentRealizacao);
    const comportamento = comportamentoDaRealizacao(realizacao);
    const opcao = opcaoDaRealizacao(realizacao, opcoes);
    const exigeJustificativa = exports.JURIMETRIA_REALIZACOES_COM_JUSTIFICATIVA.includes(comportamento);
    const mudouRealizacao = realizacao !== currentRealizacao;
    const mudouComportamento = comportamento !== comportamentoAtual;
    const fail = (error) => ({
        error, realizacao, dataJuri: currentDate, justificativa, historyEntry: null, logAction: '',
    });
    if ((mudouRealizacao || params.isCreate) && !opcao.ativa) {
        return fail(`A opção de realização "${opcao.label}" está desativada nas configurações do órgão.`);
    }
    // A justificativa é cobrada ao ENTRAR no estado. Quem já estava redesignado
    // e só edita a comarca não precisa redigitá-la.
    if (exigeJustificativa && mudouRealizacao && !justificativa) {
        return fail(comportamento === 'cancelado'
            ? 'Informe a justificativa do cancelamento.'
            : 'Informe a justificativa da redesignação.');
    }
    let dataJuri;
    if (comportamento === 'cancelado') {
        // Cancelado não tem data: a sessão não vai acontecer.
        dataJuri = '';
    }
    else if (comportamento === 'redesignado') {
        if (!nextDate)
            return fail('Informe a nova data do júri para a redesignação.');
        if (!params.isCreate && mudouComportamento && nextDate === currentDate) {
            return fail('A nova data da redesignação deve ser diferente da data anterior.');
        }
        dataJuri = nextDate;
    }
    else if (comportamento === 'pendente') {
        if (!nextDate)
            return fail('Informe a data prevista do júri.');
        dataJuri = nextDate;
    }
    else {
        if (!nextDate)
            return fail('A data do júri é obrigatória e deve ser válida.');
        dataJuri = nextDate;
    }
    const mudouData = dataJuri !== currentDate;
    const historyEntry = (mudouData && !params.isCreate)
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
    const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : 'sem data');
    let logAction = '';
    if (mudouRealizacao && comportamento === 'redesignado') {
        logAction = `Júri redesignado de ${fmt(currentDate)} para ${fmt(dataJuri)}`;
    }
    else if (mudouRealizacao && comportamento === 'cancelado') {
        logAction = `Júri cancelado (data anterior: ${fmt(currentDate)})`;
    }
    else if (mudouRealizacao && comportamento === 'pendente') {
        logAction = `Júri marcado como pendente (sessão prevista para ${fmt(dataJuri)})`;
    }
    else if (mudouRealizacao && comportamento === 'realizado') {
        logAction = `Júri marcado como realizado em ${fmt(dataJuri)}`;
    }
    else if (mudouData) {
        logAction = `Data do júri alterada de ${fmt(currentDate)} para ${fmt(dataJuri)}`;
    }
    // Opção criada pelo órgão: o rótulo dela também vai para o registro.
    if (logAction && mudouRealizacao && realizacao !== comportamento)
        logAction += ` [${opcao.label}]`;
    if (logAction && justificativa)
        logAction += ` — ${justificativa}`;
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
exports.JURIMETRIA_CORE_FIELD_KEYS = [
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
];
/** Campos obrigatórios que o admin nunca pode ocultar. */
exports.JURIMETRIA_LOCKED_FIELD_KEYS = [
    'numero_processo', 'data_juri', 'realizacao', 'realizacao_justificativa',
];
exports.JURIMETRIA_CUSTOM_FIELD_TYPES = new Set([
    'text', 'textarea', 'number', 'date', 'boolean', 'select',
]);
/**
 * Cor de fundo da etiqueta de cada espécie de resultado.
 * Espelha `JURIMETRIA_RESULTADO_CORES_PADRAO` em src/constants/jurimetria.js.
 */
exports.JURIMETRIA_RESULTADO_CORES_PADRAO = {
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
exports.JURIMETRIA_EXPEDIENTE_PADRAO = {
    inicio: '12:00',
    fim: '19:00',
    dias: [1, 2, 3, 4, 5],
    feriadosNacionais: true,
    feriados: [],
};
exports.JURIMETRIA_DEFAULT_SETTINGS = {
    comarcas: exports.JURIMETRIA_COMARCAS,
    tipos: exports.JURIMETRIA_TIPOS,
    resultados: exports.JURIMETRIA_RESULTADOS,
    pontuacao: exports.JURIMETRIA_PONTUACAO_PADRAO,
    dissolucaoResultados: exports.JURIMETRIA_DISSOLUCAO_RESULTADOS,
    customFields: [],
    labelOverrides: {},
    hiddenFields: [],
    importPolicy: 'preserve',
    importDecisao: 'substituir',
    fuzzyThreshold: 0.7,
    requireResponsible: false,
    resultadoCores: exports.JURIMETRIA_RESULTADO_CORES_PADRAO,
    expediente: exports.JURIMETRIA_EXPEDIENTE_PADRAO,
    realizacoes: exports.JURIMETRIA_REALIZACOES_PADRAO,
    eproc: eprocPauta_1.EPROC_PADRAO,
    fechamento: fechamentoConfig_1.FECHAMENTO_PADRAO,
};
// ----------------------------------------------------------------------------
// Normalização de texto e correspondência aproximada
// ----------------------------------------------------------------------------
/** Minúsculas, sem acento, sem pontuação redundante, espaços colapsados. */
function normalizeText(value) {
    return String(value !== null && value !== void 0 ? value : '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[–—]/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
}
/** Distância de Levenshtein entre duas strings já normalizadas. */
function levenshtein(a, b) {
    if (a === b)
        return 0;
    if (!a.length)
        return b.length;
    if (!b.length)
        return a.length;
    let prev = new Array(b.length + 1);
    let curr = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++)
        prev[j] = j;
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
function similarity(a, b) {
    const na = normalizeText(a);
    const nb = normalizeText(b);
    if (!na || !nb)
        return 0;
    if (na === nb)
        return 1;
    const maxLen = Math.max(na.length, nb.length);
    return 1 - levenshtein(na, nb) / maxLen;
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
function fuzzyMatchFromList(raw, list, threshold = 0.7) {
    var _a;
    const original = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!original)
        return { value: '', matched: false, score: 0 };
    const norm = normalizeText(original);
    const lista = [...new Set(list)];
    const etapa = (achados, score) => {
        if (achados.length === 1)
            return { value: achados[0], matched: true, score };
        if (achados.length > 1)
            return { value: original, matched: false, score, ambiguo: achados };
        return null;
    };
    const exato = etapa(lista.filter((item) => normalizeText(item) === norm), 1);
    if (exato)
        return exato;
    const compacto = compactar(norm);
    const porCompacto = compacto
        ? etapa(lista.filter((item) => compactar(normalizeText(item)) === compacto), 0.98)
        : null;
    if (porCompacto)
        return porCompacto;
    // Só código numérico: "Parcial procedência" NÃO vira "(QUALIFICADORA)".
    const porPrefixo = etapa(lista.filter((item) => normalizeText(semCodigo(item)) === norm), 0.95);
    if (porPrefixo)
        return porPrefixo;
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
        return { value: original, matched: false, score: (_a = melhor === null || melhor === void 0 ? void 0 : melhor.score) !== null && _a !== void 0 ? _a : 0 };
    }
    const empatados = notas.filter((n) => melhor.score - n.score < exports.FUZZY_MARGEM);
    if (empatados.length > 1) {
        return { value: original, matched: false, score: melhor.score, ambiguo: empatados.map((n) => n.item) };
    }
    return { value: melhor.item, matched: true, score: melhor.score };
}
/** Vantagem mínima do melhor candidato sobre o segundo na aproximação. */
exports.FUZZY_MARGEM = 0.08;
function compactar(norm) {
    return norm.replace(/[^a-z0-9]+/g, '');
}
/** Tira só um código numérico final entre parênteses: "Agudo (0154)" → "Agudo". */
function semCodigo(item) {
    return item.replace(/\s*\(\s*\d[^)]*\)\s*$/, '');
}
/**
 * Normaliza uma espécie de resultado: aceita a forma canônica, os apelidos
 * conhecidos e variações de grafia (via fuzzy).
 */
function normalizeResultado(raw, resultados, threshold = 0.7) {
    const original = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!original)
        return { value: '', matched: false, score: 0 };
    const alias = exports.JURIMETRIA_RESULTADO_ALIASES[normalizeText(original)];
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
function normalizeTipo(raw, tipos, threshold = 0.7) {
    var _a;
    const original = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!original)
        return { value: '', matched: false, score: 0 };
    const norm = normalizeText(original);
    for (const t of tipos) {
        if (normalizeText(t.sigla) === norm)
            return { value: t.sigla, matched: true, score: 1 };
    }
    for (const t of tipos) {
        if (normalizeText(t.descricao) === norm)
            return { value: t.sigla, matched: true, score: 1 };
    }
    // Formato combinado "SIGLA - DESCRIÇÃO" ou "SIGLA = DESCRIÇÃO".
    const parts = norm.split(/\s*[-=:]\s*/);
    if (parts.length > 1) {
        for (const t of tipos) {
            if (normalizeText(t.sigla) === parts[0])
                return { value: t.sigla, matched: true, score: 0.95 };
        }
    }
    // Aproximação pela descrição, com a mesma proteção contra empate.
    const porDescricao = fuzzyMatchFromList(original, tipos.map((t) => t.descricao), threshold);
    if (porDescricao.matched) {
        const t = tipos.find((x) => x.descricao === porDescricao.value);
        return { value: t.sigla, matched: true, score: porDescricao.score };
    }
    const ambiguo = (_a = porDescricao.ambiguo) === null || _a === void 0 ? void 0 : _a.map((d) => { var _a; return ((_a = tipos.find((x) => x.descricao === d)) === null || _a === void 0 ? void 0 : _a.sigla) || d; });
    return Object.assign({ value: original, matched: false, score: porDescricao.score }, (ambiguo ? { ambiguo } : {}));
}
// ----------------------------------------------------------------------------
// Datas e número de processo
// ----------------------------------------------------------------------------
/** Chave de deduplicação: só os dígitos do número do processo. */
function normalizeProcessNumber(raw) {
    return String(raw !== null && raw !== void 0 ? raw : '').replace(/\D+/g, '');
}
const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);
/**
 * Converte data em texto BR (dd/mm/aaaa, com `/`, `-` ou `.`), ISO
 * (aaaa-mm-dd) ou serial do Excel para `YYYY-MM-DD`. Devolve `null` quando a
 * data é inválida.
 */
function parseJuriDate(raw) {
    if (raw === null || raw === undefined || raw === '')
        return null;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
        return toIsoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    }
    // Serial do Excel (dias desde 30/12/1899).
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (raw < 1 || raw > 80000)
            return null;
        const d = new Date(EXCEL_EPOCH_UTC + Math.round(raw) * 86400000);
        return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    const s = String(raw).trim();
    if (!s)
        return null;
    // Serial numérico vindo como texto.
    if (/^\d{5}$/.test(s))
        return parseJuriDate(Number(s));
    // ISO: aaaa-mm-dd (aceita sufixo de hora).
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
    if (m)
        return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    // BR: dd/mm/aaaa ou dd/mm/aa.
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
    if (m) {
        let year = Number(m[3]);
        if (year < 100)
            year += year <= 79 ? 2000 : 1900;
        return toIsoDate(year, Number(m[2]), Number(m[1]));
    }
    return null;
}
function toIsoDate(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day))
        return null;
    if (year < 1900 || year > 2200)
        return null;
    if (month < 1 || month > 12)
        return null;
    if (day < 1 || day > 31)
        return null;
    // Rejeita datas que "transbordam" (31/02, por exemplo).
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day)
        return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
/** Normaliza o horário para "HHhMM" quando reconhecível; senão devolve o texto. */
function normalizeHorario(raw) {
    // Célula de hora do Excel lida com cellDates: Date em 30/12/1899, montada
    // no fuso local pelo leitor; por isso os getters locais.
    if (raw instanceof Date) {
        if (Number.isNaN(raw.getTime()))
            return '';
        const total = Math.round((raw.getHours() * 3600 + raw.getMinutes() * 60 + raw.getSeconds()) / 60) % 1440;
        return hhmm(Math.floor(total / 60), total % 60);
    }
    // Hora como fração do dia (0,6458 = 15h30).
    if (typeof raw === 'number' && raw >= 0 && raw < 1) {
        const total = Math.round(raw * 1440) % 1440;
        return hhmm(Math.floor(total / 60), total % 60);
    }
    const s = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!s)
        return '';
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
function hhmm(h, min) {
    return `${String(h).padStart(2, '0')}h${String(min).padStart(2, '0')}`;
}
// ----------------------------------------------------------------------------
// Sanitização da configuração do órgão
// ----------------------------------------------------------------------------
function sanitizeStringList(input, max, fallback) {
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
        const s = String(item !== null && item !== void 0 ? item : '').trim().slice(0, 160);
        if (!s || seen.has(s))
            continue;
        seen.add(s);
        out.push(s);
        if (out.length >= max)
            break;
    }
    return out.length > 0 ? out : fallback;
}
function sanitizeTipos(input) {
    var _a, _b;
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
        if (!item || typeof item !== 'object')
            continue;
        const sigla = String((_a = item.sigla) !== null && _a !== void 0 ? _a : '').trim().slice(0, 10).toUpperCase();
        const descricao = String((_b = item.descricao) !== null && _b !== void 0 ? _b : '').trim().slice(0, 120);
        if (!sigla || seen.has(sigla))
            continue;
        seen.add(sigla);
        out.push({ sigla, descricao: descricao || sigla });
        if (out.length >= 60)
            break;
    }
    return out.length > 0 ? out : exports.JURIMETRIA_TIPOS;
}
/** Chave de campo personalizada: snake_case seguro, sem colidir com os fixos. */
function sanitizeFieldKey(raw) {
    const base = normalizeText(raw)
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
    if (!base)
        return '';
    if (exports.JURIMETRIA_CORE_FIELD_KEYS.includes(base))
        return `${base}_extra`;
    return base;
}
function sanitizeCustomFields(input) {
    var _a;
    const arr = Array.isArray(input) ? input : [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
        if (!item || typeof item !== 'object')
            continue;
        const key = sanitizeFieldKey(item.key || item.label);
        if (!key || seen.has(key))
            continue;
        const type = exports.JURIMETRIA_CUSTOM_FIELD_TYPES.has(item.type)
            ? String(item.type)
            : 'text';
        const options = type === 'select'
            ? sanitizeStringList(item.options, 100, [])
            : [];
        seen.add(key);
        out.push({
            key,
            label: String((_a = item.label) !== null && _a !== void 0 ? _a : key).trim().slice(0, 80) || key,
            type,
            options,
            required: item.required === true,
        });
        if (out.length >= 40)
            break;
    }
    return out;
}
function sanitizePontuacao(input, resultados) {
    var _a;
    const source = (input && typeof input === 'object' ? input : {});
    const out = {};
    for (const especie of resultados) {
        const raw = Number(source[especie]);
        const fallback = (_a = exports.JURIMETRIA_PONTUACAO_PADRAO[especie]) !== null && _a !== void 0 ? _a : 0;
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
function sanitizeHexColor(value) {
    const raw = String(value !== null && value !== void 0 ? value : '').trim().replace(/^#/, '');
    const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex))
        return null;
    return `#${hex.toLowerCase()}`;
}
/**
 * Cores das espécies. Só entram chaves que são espécies do órgão — assim o
 * mapa não vira depósito de chaves arbitrárias vindas do cliente.
 */
function sanitizeResultadoCores(value, resultados) {
    const out = {};
    for (const especie of resultados) {
        const padrao = exports.JURIMETRIA_RESULTADO_CORES_PADRAO[especie];
        if (padrao)
            out[especie] = padrao.toLowerCase();
    }
    const raw = (value && typeof value === 'object' ? value : {});
    for (const especie of resultados) {
        const cor = sanitizeHexColor(raw[especie]);
        if (cor)
            out[especie] = cor;
    }
    return out;
}
/** Janela de expediente, com os defaults onde o admin não mexeu. */
function sanitizeExpediente(value) {
    const base = exports.JURIMETRIA_EXPEDIENTE_PADRAO;
    const cfg = (value && typeof value === 'object' ? value : {});
    const hora = (v, fallback) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v !== null && v !== void 0 ? v : '')) ? String(v) : fallback);
    const dias = Array.isArray(cfg.dias)
        ? [...new Set(cfg.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
        : base.dias;
    const feriados = Array.isArray(cfg.feriados)
        ? [...new Set(cfg.feriados
                .map((d) => String(d !== null && d !== void 0 ? d : '').trim())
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
function sanitizeJurimetriaSettings(input) {
    var _a;
    const cfg = (input && typeof input === 'object' ? input : {});
    const comarcas = sanitizeStringList(cfg.comarcas, 800, exports.JURIMETRIA_COMARCAS);
    const tipos = sanitizeTipos(cfg.tipos);
    const resultados = sanitizeStringList(cfg.resultados, 60, exports.JURIMETRIA_RESULTADOS);
    const customFields = sanitizeCustomFields(cfg.customFields);
    // Rótulos personalizados: só para chaves de campo conhecidas.
    const knownKeys = new Set([
        ...exports.JURIMETRIA_CORE_FIELD_KEYS,
        ...customFields.map((f) => f.key),
    ]);
    const labelOverrides = {};
    const rawLabels = (cfg.labelOverrides && typeof cfg.labelOverrides === 'object'
        ? cfg.labelOverrides
        : {});
    for (const key of Object.keys(rawLabels)) {
        if (!knownKeys.has(key))
            continue;
        if (exports.JURIMETRIA_LOCKED_FIELD_KEYS.includes(key))
            continue;
        const label = String((_a = rawLabels[key]) !== null && _a !== void 0 ? _a : '').trim().slice(0, 80);
        if (label)
            labelOverrides[key] = label;
    }
    const hiddenFields = (Array.isArray(cfg.hiddenFields) ? cfg.hiddenFields : [])
        .map((k) => String(k !== null && k !== void 0 ? k : '').trim())
        .filter((k) => knownKeys.has(k) && !exports.JURIMETRIA_LOCKED_FIELD_KEYS.includes(k))
        .slice(0, 40);
    const fuzzyRaw = Number(cfg.fuzzyThreshold);
    const realizacoes = sanitizeRealizacoes(cfg.realizacoes);
    return {
        comarcas,
        tipos,
        resultados,
        pontuacao: sanitizePontuacao(cfg.pontuacao, resultados),
        dissolucaoResultados: sanitizeStringList(cfg.dissolucaoResultados, 20, exports.JURIMETRIA_DISSOLUCAO_RESULTADOS).filter((r) => resultados.includes(r)),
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
        eproc: (0, eprocPauta_1.sanitizeEproc)(cfg.eproc, realizacoes.filter((o) => o.ativa).map((o) => o.value)),
        fechamento: (0, fechamentoConfig_1.sanitizeFechamento)(cfg.fechamento, {
            siglas: tipos.map((t) => t.sigla),
            realizacoes: realizacoes.map((o) => o.value),
        }),
    };
}
/**
 * Configuração efetiva do módulo em um órgão, aplicando os defaults onde o
 * admin nunca mexeu. Usada por todas as Cloud Functions do módulo.
 */
function resolveJurimetriaSettings(orgData) {
    const cfg = orgData === null || orgData === void 0 ? void 0 : orgData.jurimetriaSettings;
    if (!cfg || typeof cfg !== 'object') {
        return Object.assign(Object.assign({}, exports.JURIMETRIA_DEFAULT_SETTINGS), { realizacoes: sanitizeRealizacoes([]) });
    }
    return sanitizeJurimetriaSettings(cfg);
}
/**
 * Sanitiza e normaliza os campos de um júri vindos do cliente ou da planilha.
 * `strict = true` (formulário) aplica as listas oficiais com correspondência
 * exata; `strict = false` (importação) usa correspondência aproximada.
 */
function sanitizeJuriInput(input, settings, opts = {}) {
    const fuzzy = opts.fuzzy === true;
    const threshold = settings.fuzzyThreshold;
    const text = (v, max) => String(v !== null && v !== void 0 ? v : '').trim().slice(0, max);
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
    const core = {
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
        : {});
    const values = {};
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
exports.JURI_MAX_REUS = 50;
/** Separador dos resultados por réu em texto (planilha, comparação, exportação). */
exports.JURI_SEPARADOR_REUS = ' | ';
/** Quantidade de réus lida de um valor qualquer: inteiro de 1 a 50, ou 0 se ilegível/vazio. */
function lerQuantidadeReus(raw) {
    const s = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!s)
        return 0;
    const n = Number(s.replace(',', '.'));
    if (!Number.isInteger(n) || n < 1)
        return 0;
    return Math.min(n, exports.JURI_MAX_REUS);
}
/** Separa uma célula com vários resultados ("Procedência; Improcedência"). */
function separarResultados(raw) {
    return String(raw !== null && raw !== void 0 ? raw : '')
        .split(/\s*(?:;|\||\r?\n)\s*/)
        .map((r) => r.trim())
        .filter(Boolean);
}
/**
 * Resultado geral do júri a partir dos resultados por réu: todos iguais = esse
 * resultado; diferentes = '' (o júri teve resultados distintos por réu).
 */
function resultadoGeralDosReus(resultados) {
    const preenchidos = resultados.filter(Boolean);
    if (preenchidos.length === 0)
        return '';
    return preenchidos.every((r) => r === preenchidos[0]) ? preenchidos[0] : '';
}
/**
 * Sanitiza réus e resultados por réu. `resultados_reus` só existe com mais de
 * um réu; com um réu, o resultado é o campo `resultado`. `fuzzy` (importação)
 * aproxima cada resultado da lista do órgão.
 */
function sanitizeReus(input, settings, opts = {}) {
    const reus = lerQuantidadeReus(input.reus) || 1;
    if (reus === 1)
        return { reus, resultados_reus: [], reus_nomes: [] };
    const nomes = sanitizeNomesDosReus(input.reus_nomes, reus);
    const brutos = Array.isArray(input.resultados_reus)
        ? input.resultados_reus
        : separarResultados(input.resultados_reus);
    const resultados = brutos.slice(0, reus).map((r) => {
        const valor = String(r !== null && r !== void 0 ? r : '').trim();
        if (!valor)
            return '';
        return opts.fuzzy
            ? normalizeResultado(valor, settings.resultados, settings.fuzzyThreshold).value.slice(0, 80)
            : valor.slice(0, 80);
    });
    if (!resultados.some(Boolean))
        return { reus, resultados_reus: [], reus_nomes: nomes };
    while (resultados.length < reus)
        resultados.push('');
    return { reus, resultados_reus: resultados, reus_nomes: nomes };
}
/** Identificação de cada réu (lista ou texto com o separador); [] se nenhum tem. */
function sanitizeNomesDosReus(raw, reus) {
    const brutos = Array.isArray(raw) ? raw : String(raw !== null && raw !== void 0 ? raw : '').split(exports.JURI_SEPARADOR_REUS);
    // `|` dentro do nome quebraria o texto com o separador.
    const nomes = brutos.slice(0, reus).map((n) => String(n !== null && n !== void 0 ? n : '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim().slice(0, 120));
    if (!nomes.some(Boolean))
        return [];
    while (nomes.length < reus)
        nomes.push('');
    return nomes;
}
/** Campos comparados para decidir se um registro importado diverge do banco. */
exports.JURI_COMPARABLE_FIELDS = [
    'data_juri', 'realizacao', 'comarca', 'tipo', 'resultado',
    'promotor', 'horario_inicio', 'horario', 'vara', 'observacoes',
    'reus', 'resultados_reus', 'reus_nomes',
];
/**
 * Valor gravado de um campo comparável, como texto. `realizacao` ausente =
 * realizado; `reus` ausente = 1; `resultados_reus` vira texto com o separador.
 */
function valorComparavelDoJuri(field, data) {
    const raw = data[field];
    if (field === 'realizacao')
        return String(raw !== null && raw !== void 0 ? raw : 'realizado').trim();
    if (field === 'reus')
        return String(lerQuantidadeReus(raw) || 1);
    if (field === 'resultados_reus' || field === 'reus_nomes') {
        return Array.isArray(raw) ? raw.map((r) => String(r !== null && r !== void 0 ? r : '').trim()).join(exports.JURI_SEPARADOR_REUS) : '';
    }
    return String(raw !== null && raw !== void 0 ? raw : '').trim();
}
/** Converte o texto de um campo comparável no valor gravado no documento. */
function valorParaGravarNoJuri(field, texto) {
    if (field === 'reus')
        return lerQuantidadeReus(texto) || 1;
    if (field === 'resultados_reus' || field === 'reus_nomes')
        return texto ? texto.split(exports.JURI_SEPARADOR_REUS) : [];
    return texto;
}
/**
 * Campos que descrevem a SESSÃO (mudam de uma data para outra). Um dado de data
 * mais antiga nunca os toca; os demais (comarca, matéria, vara, promotor e
 * colunas próprias) ele só completa quando estão vazios.
 */
exports.JURI_CAMPOS_DA_SESSAO = [
    'data_juri', 'realizacao', 'resultado', 'resultados_reus', 'reus_nomes', 'horario_inicio', 'horario', 'observacoes',
];
const ROTULO_REALIZACAO = {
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
function historicoDosFatos(fatos, dataAtual, existentes, meta) {
    // Já registrado = mesma data e mesma situação; situação não informada
    // (de um lado ou do outro) casa com qualquer situação da mesma data.
    const vistos = new Map();
    const registrar = (data, realizacao) => {
        if (!vistos.has(data))
            vistos.set(data, new Set());
        vistos.get(data).add(realizacao);
    };
    const jaVisto = (data, realizacao) => {
        const daData = vistos.get(data);
        if (!daData)
            return false;
        return !realizacao || daData.has('') || daData.has(realizacao);
    };
    for (const e of existentes || []) {
        registrar(String(e.from || ''), String(e.realizacao || '').trim() ? normalizeRealizacao(e.realizacao) : '');
    }
    const ordenados = fatos
        .filter((f) => !(f.data && f.data === dataAtual))
        .sort((a, b) => (a.data === b.data ? 0 : a.data < b.data ? -1 : 1));
    const out = [];
    ordenados.forEach((fato, i) => {
        if (jaVisto(fato.data, fato.realizacao))
            return;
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
//# sourceMappingURL=jurimetria.js.map