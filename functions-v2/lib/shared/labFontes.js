"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CARACTERES_MEDIOS_CAPA = exports.CARACTERES_MEDIOS_DOC = exports.assinatura = exports.idFonte = exports.COM_TIPO = exports.NOME_SITUACAO_PE = exports.SITUACOES_FONTE = exports.COLECAO_FONTE = exports.NOME_FONTE = exports.MODULOS_FONTE = exports.InvalidoFonte = void 0;
exports.regraLimpa = regraLimpa;
exports.restrito = restrito;
exports.fichaDe = fichaDe;
exports.registroEntra = registroEntra;
exports.documentoEntra = documentoEntra;
exports.numeroDe = numeroDe;
exports.capaDe = capaDe;
// ============================================================================
// Fontes internas do Laboratório (docs/LABORATORIO.md, etapa 6): regras que
// põem no acervo processos eletrônicos, consultas, expedientes e parcerias,
// por VÍNCULO (decisão D7): o acervo guarda só o índice (texto, análise e
// trechos); o registro e os arquivos continuam no módulo, e o acesso é
// conferido no módulo a cada leitura. Regras puras, testadas em
// test/labFontes.test.js.
// ============================================================================
const crypto_1 = require("crypto");
const registroDocumentos_1 = require("./registroDocumentos");
const panoramaModulos_1 = require("./panoramaModulos");
class InvalidoFonte extends Error {
}
exports.InvalidoFonte = InvalidoFonte;
exports.MODULOS_FONTE = ['pe', 'consultas', 'expedientes', 'parcerias'];
exports.NOME_FONTE = {
    pe: 'Processo Eletrônico', consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias',
};
exports.COLECAO_FONTE = {
    pe: 'secProcessos', consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias',
};
/** Situações que a regra filtra, por módulo (PE: situação do processo; os outros: a fase do quadro). */
exports.SITUACOES_FONTE = {
    pe: ['em_tramitacao', 'arquivado'],
    consultas: registroDocumentos_1.FASES.processes,
    expedientes: registroDocumentos_1.FASES.expedientes,
    parcerias: registroDocumentos_1.FASES.parcerias,
};
exports.NOME_SITUACAO_PE = { em_tramitacao: 'Em tramitação', arquivado: 'Arquivado' };
/** Módulos com filtro por tipo (PE: tipo de processo; Consultas: matéria; Parcerias: tipo de parceria). */
exports.COM_TIPO = ['pe', 'consultas', 'parcerias'];
const lista = (v, max = 50, tam = 120) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x !== null && x !== void 0 ? x : '').trim().slice(0, tam)).filter(Boolean))].slice(0, max);
const data = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
function regraLimpa(v) {
    const modulo = exports.MODULOS_FONTE.find((m) => m === (v === null || v === void 0 ? void 0 : v.modulo));
    if (!modulo)
        throw new InvalidoFonte('Escolha o módulo da fonte.');
    const nome = String((v === null || v === void 0 ? void 0 : v.nome) || '').trim().slice(0, 100);
    if (!nome)
        throw new InvalidoFonte('Dê um nome à regra.');
    const situacoes = lista(v === null || v === void 0 ? void 0 : v.situacoes).filter((s) => exports.SITUACOES_FONTE[modulo].includes(s));
    const documentos = (v === null || v === void 0 ? void 0 : v.documentos) === 'todos' || (v === null || v === void 0 ? void 0 : v.documentos) === 'especies' ? v.documentos : 'nenhum';
    let especies = lista(v === null || v === void 0 ? void 0 : v.especies, 30, 60);
    if (modulo !== 'pe')
        especies = especies.filter((e) => e === 'aprovados' || e === 'anexos');
    if (documentos === 'especies' && !especies.length)
        throw new InvalidoFonte(modulo === 'pe' ? 'Escreva ao menos um tipo de documento.' : 'Marque documentos aprovados, anexos ou ambos.');
    const desde = data(v === null || v === void 0 ? void 0 : v.desde);
    const ate = data(v === null || v === void 0 ? void 0 : v.ate);
    if (desde && ate && desde > ate)
        throw new InvalidoFonte('O período começa depois de terminar.');
    return {
        nome, modulo, ativa: (v === null || v === void 0 ? void 0 : v.ativa) !== false, situacoes,
        tipos: exports.COM_TIPO.includes(modulo) ? lista(v === null || v === void 0 ? void 0 : v.tipos) : [],
        unidades: modulo === 'pe' ? lista(v === null || v === void 0 ? void 0 : v.unidades, 100, 64) : [],
        desde, ate, documentos, especies: documentos === 'especies' ? especies : [],
        incluir_restrito: (modulo === 'pe' || modulo === 'consultas') && (v === null || v === void 0 ? void 0 : v.incluir_restrito) === true,
        analisar: (v === null || v === void 0 ? void 0 : v.analisar) === true,
    };
}
const norm = (s) => String(s !== null && s !== void 0 ? s : '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Registro com sigilo: PE com sigilo restrito; Consulta com restrição de acesso ou anonimizada. */
function restrito(modulo, d) {
    if (modulo === 'pe')
        return d.sigilo === 'restrito';
    if (modulo !== 'consultas')
        return false;
    const r = d.access_restriction;
    // Na dúvida, restrito: a importação grava texto ("Restrição de Acesso", "Sim").
    return d.anonymized === true || r === true || (typeof r === 'string' && !!r.trim() && !/^(n[aã]o|false|0)$/i.test(r.trim()));
}
function fichaDe(modulo, d, situacaoQuadro) {
    if (modulo === 'pe') {
        return {
            situacao: String(d.status || ''), tipo: String(d.tipo_id || ''), unidade: String(d.unidade_atual || ''),
            entrada: (0, panoramaModulos_1.dataIso)(d.autuado_em) || (0, panoramaModulos_1.dataIso)(d.created_at), restrito: restrito(modulo, d), excluido: d.status === 'excluido',
        };
    }
    const tipo = modulo === 'consultas' ? d.matter_category : modulo === 'parcerias' ? d.partnership_type : '';
    const entrada = modulo === 'parcerias' ? (0, panoramaModulos_1.dataIso)(d.pgea_date) || (0, panoramaModulos_1.dataIso)(d.created_at) : (0, panoramaModulos_1.dataIso)(d.entry_date) || (0, panoramaModulos_1.dataIso)(d.created_at);
    return { situacao: String(situacaoQuadro || ''), tipo: String(tipo || ''), unidade: '', entrada, restrito: restrito(modulo, d), excluido: false };
}
/** O registro entra pela regra? (Sem filtro, entra.) */
function registroEntra(r, f) {
    if (f.excluido)
        return false;
    if (f.restrito && !r.incluir_restrito)
        return false;
    if (r.situacoes.length && !r.situacoes.includes(f.situacao))
        return false;
    if (r.tipos.length && !r.tipos.some((t) => norm(t) === norm(f.tipo)))
        return false;
    if (r.unidades.length && !r.unidades.includes(f.unidade))
        return false;
    if (r.desde && (!f.entrada || f.entrada < r.desde))
        return false;
    if (r.ate && (!f.entrada || f.entrada > r.ate))
        return false;
    return true;
}
/** Documento de PE (juntado, não desentranhado) ou de registro (aprovado ou anexo) que a regra põe no acervo. */
function documentoEntra(r, d) {
    if (r.documentos === 'nenhum')
        return false;
    if (r.modulo === 'pe') {
        if (d.status !== 'juntado' || d.desentranhado)
            return false;
        return r.documentos === 'todos' || r.especies.some((e) => norm(e) === norm(d.tipo));
    }
    const aprovado = d.papel === 'minuta' && d.situacao === 'aprovado';
    const anexo = d.papel === 'anexo';
    if (!aprovado && !anexo)
        return false;
    return r.documentos === 'todos' || (aprovado && r.especies.includes('aprovados')) || (anexo && r.especies.includes('anexos'));
}
/** Número e rótulo do registro, para mostrar no acervo. */
function numeroDe(modulo, d) {
    const n = modulo === 'pe' ? d.numero : modulo === 'consultas' ? d.process_number : modulo === 'expedientes' ? d.expediente_number : d.pgea || d.partnership_number;
    return String(n || 'sem número').slice(0, 80);
}
/** Texto da capa do registro: "Rótulo: valor", um por linha (o que a busca e a IA leem). */
function capaDe(modulo, id, d, extras = {}) {
    let pares;
    if (modulo === 'pe') {
        const campos = d.campos && typeof d.campos === 'object' ? Object.entries(d.campos).filter(([, v]) => ['string', 'number'].includes(typeof v)) : [];
        pares = [
            ['Processo', d.numero], ['Tipo', extras.tipo || d.tipo_nome], ['Rito', d.rito_nome], ['Assunto', d.assunto], ['Descrição', d.descricao],
            ['Situação', exports.NOME_SITUACAO_PE[d.status] || d.status], ['Unidade', extras.unidade], ['Autuação', (0, panoramaModulos_1.dataIso)(d.autuado_em) || (0, panoramaModulos_1.dataIso)(d.created_at)],
            ['Partes', Array.isArray(d.partes) ? d.partes.map((p) => [p === null || p === void 0 ? void 0 : p.nome, p === null || p === void 0 ? void 0 : p.polo].filter(Boolean).join(', ')).filter(Boolean).join('; ') : ''],
            ...campos.map(([k, v]) => [k.replace(/_/g, ' '), v]),
        ];
    }
    else {
        const linha = (0, panoramaModulos_1.linhaDoRegistro)(modulo, id, d, false);
        pares = Object.entries(linha).filter(([k]) => k !== 'Registro no SIGO');
    }
    return pares.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '').map(([k, v]) => `${k}: ${String(v).trim()}`).join('\n');
}
/** Identificador do documento do acervo para um item da fonte (fixo: a sincronização é idempotente). */
const idFonte = (regraId, registroId, docId, aditivoId = null) => `f_${(0, crypto_1.createHash)('sha1').update(`${regraId}|${registroId}|${aditivoId || ''}|${docId || 'capa'}`).digest('hex').slice(0, 24)}`;
exports.idFonte = idFonte;
const assinatura = (...partes) => (0, crypto_1.createHash)('sha1').update(JSON.stringify(partes)).digest('hex').slice(0, 20);
exports.assinatura = assinatura;
/** ponytail: tamanho médio de um documento ainda não lido, para a prévia de custo; o valor real fica em Uso. */
exports.CARACTERES_MEDIOS_DOC = 8000;
exports.CARACTERES_MEDIOS_CAPA = 1200;
//# sourceMappingURL=labFontes.js.map