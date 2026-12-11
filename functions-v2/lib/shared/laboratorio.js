"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MOTIVO_IA_DESLIGADA = exports.PERMISSOES_IA = exports.orgAutorizado = exports.SUBMODULOS = exports.PLATAFORMA_PADRAO = exports.TERMO_TEXTO = exports.TERMO_VERSAO = exports.FLAG_LABORATORIO = void 0;
exports.mesclarPlataforma = mesclarPlataforma;
exports.motivoBloqueio = motivoBloqueio;
exports.iaDoOrgao = iaDoOrgao;
exports.labDoOrgao = labDoOrgao;
exports.aplicarSubmodulos = aplicarSubmodulos;
exports.nomeSimples = nomeSimples;
// Laboratório (docs/LABORATORIO.md): regras puras de liga/desliga, autorização
// da plataforma e nomes. Sem Firestore aqui, para o teste rodar sem emulador.
const https_1 = require("firebase-functions/v2/https");
/** Chave da funcionalidade em platformConfig/featureFlags (o super-admin liga em Funcionalidades ou no painel do Laboratório). */
exports.FLAG_LABORATORIO = 'laboratorio_enabled';
/** Versão do termo de aceite. Subir a versão faz o administrador aceitar de novo para religar. */
exports.TERMO_VERSAO = 1;
/** Termo que o administrador do órgão aceita para ligar o módulo (o mesmo texto aparece na tela). */
exports.TERMO_TEXTO = [
    'O Laboratório está em fase piloto.',
    'Quando um provedor de inteligência artificial for configurado, o conteúdo dos documentos e das perguntas enviados ao Acervo e ao Assistente vai a esse provedor para ser processado, conforme o contrato do órgão (ou da plataforma, se autorizado) com ele.',
    'Nada usa inteligência artificial sem provedor, chave e orçamento configurados. Sem orçamento, nenhuma chamada é feita.',
    'O custo é cobrado pelo provedor na conta de quem é dono da chave.',
    'Recomenda-se começar com documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de Dados (RIPD) ser concluído.',
    'O módulo pode ser desligado a qualquer momento nesta mesma tela. Desligar não apaga nada.',
];
exports.PLATAFORMA_PADRAO = Object.freeze({
    orgaos_modo: 'lista',
    orgaos: [],
    situacao: 'piloto',
    emergencia: { ativa: false, motivo: '' },
    agir: { parado: false, motivo: '', irreversiveis_automaticas: false },
});
exports.SUBMODULOS = ['acervo', 'assistente', 'agente_tela'];
/** Junta o salvo com o padrão (doc ausente = padrão: piloto, nenhum órgão autorizado). */
function mesclarPlataforma(salvo) {
    var _a, _b, _c, _d, _e;
    const s = salvo || {};
    return {
        orgaos_modo: s.orgaos_modo === 'todos' ? 'todos' : 'lista',
        orgaos: Array.isArray(s.orgaos) ? s.orgaos.filter((x) => typeof x === 'string') : [],
        situacao: s.situacao === 'definitivo' ? 'definitivo' : 'piloto',
        emergencia: { ativa: ((_a = s.emergencia) === null || _a === void 0 ? void 0 : _a.ativa) === true, motivo: String(((_b = s.emergencia) === null || _b === void 0 ? void 0 : _b.motivo) || '') },
        agir: { parado: ((_c = s.agir) === null || _c === void 0 ? void 0 : _c.parado) === true, motivo: String(((_d = s.agir) === null || _d === void 0 ? void 0 : _d.motivo) || ''), irreversiveis_automaticas: ((_e = s.agir) === null || _e === void 0 ? void 0 : _e.irreversiveis_automaticas) === true },
    };
}
const orgAutorizado = (p, orgId) => p.orgaos_modo === 'todos' || p.orgaos.includes(orgId);
exports.orgAutorizado = orgAutorizado;
/**
 * Por que o órgão não pode usar o Laboratório agora (null = pode).
 * A ordem dá a explicação mais útil primeiro.
 */
function motivoBloqueio(args) {
    if (!args.flagLigada)
        return 'O Laboratório não está disponível na plataforma no momento.';
    if (args.orgSuspensa)
        return 'O órgão está suspenso pela administração da plataforma.';
    if (!(0, exports.orgAutorizado)(args.plataforma, args.orgId))
        return 'Este órgão ainda não foi autorizado pela administração da plataforma a usar o Laboratório.';
    if (args.plataforma.emergencia.ativa)
        return `O Laboratório foi pausado pela administração da plataforma${args.plataforma.emergencia.motivo ? `: ${args.plataforma.emergencia.motivo}` : '.'}`;
    return null;
}
/**
 * IA do órgão (docs/IA_DO_ORGAO.md): serviço comum a todos os módulos, separado do Laboratório.
 * `organizations.ia.ativo` manda quando existe; sem ele, vale o Laboratório (órgãos de antes da separação).
 */
/** Quem configura a IA do órgão (orgIA e laboratorioIA): a atribuição própria ou quem já configurava o Laboratório. */
exports.PERMISSOES_IA = ['configure_ia', 'configure_laboratorio'];
exports.MOTIVO_IA_DESLIGADA = 'A inteligência artificial está desligada neste órgão (Painel Administrativo › Inteligência artificial).';
function iaDoOrgao(org) {
    var _a, _b;
    const v = (_a = org === null || org === void 0 ? void 0 : org.ia) === null || _a === void 0 ? void 0 : _a.ativo;
    return typeof v === 'boolean' ? { ativo: v, explicita: true } : { ativo: ((_b = org === null || org === void 0 ? void 0 : org.laboratorio) === null || _b === void 0 ? void 0 : _b.ativo) === true, explicita: false };
}
/** Estado do órgão a partir do documento (ausente = tudo desligado). */
function labDoOrgao(org) {
    var _a, _b, _c;
    const l = (org === null || org === void 0 ? void 0 : org.laboratorio) || {};
    return {
        ativo: l.ativo === true,
        acervo: { ativo: ((_a = l.acervo) === null || _a === void 0 ? void 0 : _a.ativo) === true },
        assistente: { ativo: ((_b = l.assistente) === null || _b === void 0 ? void 0 : _b.ativo) === true },
        agente_tela: { ativo: ((_c = l.agente_tela) === null || _c === void 0 ? void 0 : _c.ativo) === true },
    };
}
/** Aplica o pedido de liga/desliga dos submódulos. O agente na tela exige o assistente. */
function aplicarSubmodulos(atual, pedido) {
    const prox = Object.assign({}, atual);
    for (const k of exports.SUBMODULOS) {
        if (typeof pedido[k] === 'boolean')
            prox[k] = { ativo: pedido[k] };
    }
    if (!prox.assistente.ativo)
        prox.agente_tela = { ativo: false };
    return prox;
}
/** Texto simples de nome (sem marcação), obrigatório, até `max` caracteres. */
function nomeSimples(v, campo, max = 40) {
    const s = String(v !== null && v !== void 0 ? v : '').replace(/\s+/g, ' ').trim();
    if (!s)
        throw new https_1.HttpsError('invalid-argument', `Preencha: ${campo}.`);
    if (s.length > max)
        throw new https_1.HttpsError('invalid-argument', `${campo}: até ${max} caracteres.`);
    if (/[<>{}]/.test(s))
        throw new https_1.HttpsError('invalid-argument', `${campo}: use só texto, sem os sinais < > { }.`);
    return s;
}
//# sourceMappingURL=laboratorio.js.map