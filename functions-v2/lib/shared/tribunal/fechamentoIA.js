"use strict";
// ============================================================================
// IA de apoio às automações do tribunal (Painel Administrativo › Jurimetria › Fechamento do mês).
// Primeiro módulo: Jurimetria, fechamento do mês. A IA só SUGERE valor para
// campo que a leitura deixou "a conferir", a partir dos trechos já lidos
// (nunca do documento inteiro), pseudonimizados e como dado sensível. A
// sugestão fica ao lado do campo; só a pessoa a usa (ajuste) — nada é gravado
// nos júris sem a conferência e a importação normais. Puro: testável.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.SISTEMA_SUGESTAO = exports.PADRAO_IA_FECHAMENTO = exports.MAX_MODELOS = void 0;
exports.configTribunalIA = configTribunalIA;
exports.camposParaSugerir = camposParaSugerir;
exports.pedidoSugestao = pedidoSugestao;
exports.nomesNosTrechos = nomesNosTrechos;
exports.lerSugestao = lerSugestao;
const fechamentoConfig_1 = require("./fechamentoConfig");
exports.MAX_MODELOS = 3;
exports.PADRAO_IA_FECHAMENTO = { ativo: false, modelos: [], campos: ['realizacao', 'resultado', 'tipo', 'horario', 'promotor'] };
const escolhaLimpa = (v) => {
    var _a, _b;
    const o = (v && typeof v === 'object' ? v : {});
    const provedor = String((_a = o.provedor) !== null && _a !== void 0 ? _a : '').trim().slice(0, 60);
    const modelo = String((_b = o.modelo) !== null && _b !== void 0 ? _b : '').trim().slice(0, 200);
    return provedor && modelo ? { provedor, modelo } : null;
};
/** Configuração gravada em labConfig/{org}.tribunal_ia (ou o que o cliente mandou), limpa. */
function configTribunalIA(v) {
    const o = (v && typeof v === 'object' ? v : {});
    const f = (o.jurimetria_fechamento && typeof o.jurimetria_fechamento === 'object' ? o.jurimetria_fechamento : {});
    const vistos = new Set();
    const modelos = (Array.isArray(f.modelos) ? f.modelos : []).map(escolhaLimpa)
        .filter((m) => !!m && !vistos.has(`${m.provedor}::${m.modelo}`) && !!vistos.add(`${m.provedor}::${m.modelo}`))
        .slice(0, exports.MAX_MODELOS);
    const campos = Array.isArray(f.campos)
        ? fechamentoConfig_1.CAMPOS_PROPOSTA.filter((c) => f.campos.includes(c))
        : [...exports.PADRAO_IA_FECHAMENTO.campos];
    return { jurimetria_fechamento: { ativo: f.ativo === true && modelos.length > 0, modelos, campos } };
}
/** Campos da proposta em que cabe pedir sugestão: "a conferir", sem ajuste da pessoa, com trecho lido. */
function camposParaSugerir(proposta, ajustes, permitidos) {
    return permitidos.filter((c) => {
        var _a;
        const x = (_a = proposta === null || proposta === void 0 ? void 0 : proposta.campos) === null || _a === void 0 ? void 0 : _a[c];
        return x && x.certeza === 'conferir' && typeof (ajustes === null || ajustes === void 0 ? void 0 : ajustes[c]) !== 'string' && String(x.trecho || '').trim().length > 0;
    });
}
const DESCRICAO = {
    realizacao: 'realização da sessão do júri',
    resultado: 'resultado do julgamento (espécie)',
    promotor: 'nome do(a) promotor(a) de justiça que atuou na sessão',
    horario: 'horário de término da sessão, no formato 18h45',
    tipo: 'matéria do processo (sigla)',
};
exports.SISTEMA_SUGESTAO = [
    'Você ajuda a conferir o resultado de sessões do Tribunal do Júri a partir de trechos de documentos do processo (ata, sentença, denúncia, eventos).',
    'Use SOMENTE os trechos dados. Não invente. Se os trechos não bastam para um campo, devolva valor vazio para ele.',
    'Para campos com lista de valores, responda exatamente um valor da lista (ou vazio).',
    'Marcas como [NOME_1] ou [CPF_1] substituem dados pessoais: mantenha-as exatamente como estão (para o promotor, responda a marca).',
    'Responda só com JSON: {"campos": {"<campo>": {"valor": "...", "motivo": "frase curta citando o trecho"}}}.',
].join('\n');
/** Pedido ao modelo: só os campos escolhidos, com os trechos e as listas do órgão. */
function pedidoSugestao(campos, proposta, settings, dataJuri) {
    const listas = {
        realizacao: ['realizado', 'redesignado', 'cancelado', 'pendente'],
        resultado: settings.resultados,
        tipo: settings.tipos.map((t) => t.sigla),
    };
    const partes = campos.map((c) => {
        var _a, _b;
        const x = (_a = proposta.campos) === null || _a === void 0 ? void 0 : _a[c];
        const lista = listas[c];
        const candidatos = ((_b = x === null || x === void 0 ? void 0 : x.candidatos) === null || _b === void 0 ? void 0 : _b.length) ? `\nCandidatos que a leitura achou: ${x.candidatos.join(' | ')}` : '';
        return `### ${c} — ${DESCRICAO[c]}${lista ? `\nValores aceitos: ${lista.join(' | ')}` : ''}${candidatos}\nFonte: ${(x === null || x === void 0 ? void 0 : x.fonte) || '-'}\nTrecho:\n"""\n${String((x === null || x === void 0 ? void 0 : x.trecho) || '').slice(0, 1200)}\n"""`;
    });
    return `Júri de ${dataJuri.split('-').reverse().join('/')}.\nCampos a sugerir: ${campos.join(', ')}.\n\n${partes.join('\n\n')}`;
}
// Papéis que vêm antes de um nome nas atas, sentenças e denúncias.
const PAPEL = /(?<!\p{L})(?:(?:promotora?|promotor\(a\))(?: de justiça)?|defensora?(?: pública| público)?|advogad[oa]|ju[ií]za?(?: de direito| presidente)?|r[ée]us?|acusad[oa]s?|denunciad[oa]s?|v[ií]timas?|testemunhas?|jurad[oa]s?|escriv[ãa]o?|assistente(?: de acusação)?)(?!\p{L})/giu;
const LIGA = /^(?:d[aeo]s?|e|di|du)$/u;
/**
 * Nomes de pessoas nos trechos, sem depender do reconhecimento de entidades (que pode estar fora do ar):
 * os nomes que a leitura já achou (valor e candidatos) e as palavras com inicial maiúscula logo depois de
 * um papel ("Promotor de Justiça CARLOS DA SILVA", "o réu João de Tal"). Vai para registrarNomes.
 */
function nomesNosTrechos(proposta) {
    var _a, _b, _c;
    const achados = new Set();
    const p = (_a = proposta === null || proposta === void 0 ? void 0 : proposta.campos) === null || _a === void 0 ? void 0 : _a.promotor;
    for (const n of [p === null || p === void 0 ? void 0 : p.valor, ...((p === null || p === void 0 ? void 0 : p.candidatos) || [])])
        if (n && String(n).trim())
            achados.add(String(n).trim());
    for (const c of fechamentoConfig_1.CAMPOS_PROPOSTA) {
        const t = String(((_c = (_b = proposta === null || proposta === void 0 ? void 0 : proposta.campos) === null || _b === void 0 ? void 0 : _b[c]) === null || _c === void 0 ? void 0 : _c.trecho) || '');
        for (const m of t.matchAll(PAPEL)) {
            const resto = t.slice((m.index || 0) + m[0].length).replace(/^[\s,:]+/, '').split(/\s+/);
            const nome = [];
            for (const w0 of resto) {
                const w = w0.replace(/[,.;:)]+$/, '');
                if (/^\p{Lu}/u.test(w))
                    nome.push(w);
                else if (nome.length && LIGA.test(w))
                    nome.push(w);
                else
                    break;
                if (w !== w0 || nome.length >= 8)
                    break;
            }
            while (nome.length && LIGA.test(nome[nome.length - 1]))
                nome.pop();
            if (nome.length)
                achados.add(nome.join(' '));
        }
    }
    return [...achados].map((texto) => ({ tipo: 'PESSOA', texto }));
}
/**
 * Lê a resposta do modelo e fica só com o que é válido para o campo (valor de
 * lista do órgão, horário no formato, nome com letras). O resto é descartado.
 */
function lerSugestao(resposta, campos, valido) {
    var _a, _b;
    const ini = resposta.indexOf('{');
    const fim = resposta.lastIndexOf('}');
    let o = {};
    try {
        o = ini >= 0 && fim > ini ? JSON.parse(resposta.slice(ini, fim + 1)) : {};
    }
    catch (_c) {
        o = {};
    }
    const dentro = (o && typeof o.campos === 'object' && o.campos) || {};
    const r = {};
    for (const c of campos) {
        const s = dentro[c];
        const valor = String((_a = (s && typeof s === 'object' ? s.valor : s)) !== null && _a !== void 0 ? _a : '').replace(/\s+/g, ' ').trim().slice(0, 160);
        if (!valor || !valido(c, valor))
            continue;
        r[c] = { valor, motivo: String((_b = s === null || s === void 0 ? void 0 : s.motivo) !== null && _b !== void 0 ? _b : '').replace(/\s+/g, ' ').trim().slice(0, 300) };
    }
    return r;
}
//# sourceMappingURL=fechamentoIA.js.map