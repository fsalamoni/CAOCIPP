"use strict";
// ============================================================================
// Quem usa o assistente (docs/LABORATORIO.md 6.91). Regras puras, sem Firestore.
//
// Tem acesso quem: é o criador do órgão; OU tem a atribuição "Usar o assistente"
// (laboratorio_usar, marcada por pessoa); OU entra pela regra do órgão
// (`organizations/{id}.laboratorio.acesso`): "todos" os membros ou os lotados nas
// "lotacoes" marcadas. Quem está em `bloqueados` não usa, nem pela atribuição nem
// pela regra (o criador nunca é bloqueado). O que a pessoa pode FAZER pelo
// assistente segue as Ações do assistente (labAcoes.ts) e quanto pode gastar
// segue o orçamento por pessoa (labProvedores.ts).
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.ESCOLHAS_PESSOA = exports.recusaAcesso = exports.liberado = exports.precisaUnidades = exports.InvalidoAcesso = exports.MODOS_ACESSO = void 0;
exports.acessoDe = acessoDe;
exports.regraLimpa = regraLimpa;
exports.motivoAcesso = motivoAcesso;
exports.escolhaDe = escolhaDe;
exports.escolhasLimpas = escolhasLimpas;
exports.limitesLimpos = limitesLimpos;
exports.limitesDe = limitesDe;
exports.MODOS_ACESSO = ['pessoas', 'lotacoes', 'todos'];
class InvalidoAcesso extends Error {
}
exports.InvalidoAcesso = InvalidoAcesso;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const ids = (v, max) => (Array.isArray(v)
    ? [...new Set(v.filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, max) : []);
/** A regra gravada no órgão. Sem regra = 'pessoas' (o comportamento de antes: só quem tem a atribuição). */
function acessoDe(org) {
    var _a;
    const a = ((_a = org === null || org === void 0 ? void 0 : org.laboratorio) === null || _a === void 0 ? void 0 : _a.acesso) || {};
    const modo = exports.MODOS_ACESSO.includes(a.modo) ? a.modo : 'pessoas';
    return { modo, unidades: modo === 'lotacoes' ? ids(a.unidades, 200) : [], bloqueados: ids(a.bloqueados, 2000) };
}
/** Regra enviada pela tela (bloqueados chegam à parte, pessoa a pessoa). */
function regraLimpa(o) {
    const r = (o && typeof o === 'object' ? o : {});
    if (!exports.MODOS_ACESSO.includes(String(r.modo)))
        throw new InvalidoAcesso('Escolha quem pode usar o assistente.');
    const modo = r.modo;
    const unidades = modo === 'lotacoes' ? ids(r.unidades, 200) : [];
    if (modo === 'lotacoes' && !unidades.length)
        throw new InvalidoAcesso('Marque ao menos uma lotação, ou escolha outra opção.');
    return { modo, unidades };
}
/** A regra precisa saber onde a pessoa está lotada? */
const precisaUnidades = (a) => a.modo === 'lotacoes';
exports.precisaUnidades = precisaUnidades;
/**
 * Por que a pessoa usa o assistente. `vinculo`: documento de userOrganizations (role, permissions, user_id).
 * Bloqueado vence a atribuição e a regra; o criador sempre usa.
 */
function motivoAcesso(acesso, vinculo, unidadesDaPessoa = []) {
    var _a;
    if (!vinculo)
        return null;
    if (vinculo.role === 'creator')
        return 'dono';
    const uid = String(vinculo.user_id || '');
    if (uid && acesso.bloqueados.includes(uid))
        return 'bloqueado';
    if (((_a = vinculo.permissions) === null || _a === void 0 ? void 0 : _a.laboratorio_usar) === true)
        return 'atribuicao';
    if (acesso.modo === 'todos')
        return 'todos';
    if (acesso.modo === 'lotacoes' && acesso.unidades.some((u) => unidadesDaPessoa.includes(u)))
        return 'lotacao';
    return null;
}
const liberado = (m) => !!m && m !== 'bloqueado';
exports.liberado = liberado;
/** Frase para a recusa no servidor (o motivo de quem não usa). */
const recusaAcesso = (m) => (m === 'bloqueado'
    ? 'A administração do órgão bloqueou o seu acesso ao assistente.'
    : 'O assistente não foi liberado para você neste órgão. Peça a quem administra o órgão (Painel Administrativo › Assistente › Quem usa e limites).');
exports.recusaAcesso = recusaAcesso;
/** Escolha da tela para cada pessoa: seguir a regra, liberar (atribuição) ou bloquear. */
exports.ESCOLHAS_PESSOA = ['regra', 'liberar', 'bloquear'];
function escolhaDe(acesso, vinculo) {
    var _a;
    if (acesso.bloqueados.includes(String(vinculo.user_id || '')))
        return 'bloquear';
    return ((_a = vinculo.permissions) === null || _a === void 0 ? void 0 : _a.laboratorio_usar) === true ? 'liberar' : 'regra';
}
/** Escolhas enviadas pela tela: { uid: 'regra' | 'liberar' | 'bloquear' }. */
function escolhasLimpas(o) {
    const out = {};
    if (!o || typeof o !== 'object')
        return out;
    for (const [uid, v] of Object.entries(o).slice(0, 2000)) {
        if (ID.test(uid) && exports.ESCOLHAS_PESSOA.includes(String(v)))
            out[uid] = v;
    }
    return out;
}
const brl = (v, campo) => {
    if (v === null || v === undefined || v === '')
        return 0;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 10000000)
        throw new InvalidoAcesso(`${campo}: informe um valor em reais (0 ou mais).`);
    return +n.toFixed(2);
};
/**
 * Limites próprios enviados pela tela: { uid: { mes_brl, dia_brl } | null }. null tira o limite próprio
 * (volta ao padrão do órgão). Nenhum passa do orçamento mensal do órgão; o do dia não passa o do mês.
 */
function limitesLimpos(o, mensalOrgao) {
    const out = {};
    if (!o || typeof o !== 'object')
        return out;
    for (const [uid, v] of Object.entries(o).slice(0, 2000)) {
        if (!ID.test(uid))
            continue;
        if (v === null) {
            out[uid] = null;
            continue;
        }
        const x = (v && typeof v === 'object' ? v : {});
        const mes = brl(x.mes_brl, 'Limite no mês');
        const dia = brl(x.dia_brl, 'Limite no dia');
        if (mensalOrgao > 0 && mes > mensalOrgao)
            throw new InvalidoAcesso('O limite de uma pessoa no mês não pode passar do orçamento mensal do órgão.');
        if (mes && dia > mes)
            throw new InvalidoAcesso('O limite de uma pessoa no dia não pode passar do limite dela no mês.');
        out[uid] = { mes_brl: mes, dia_brl: dia };
    }
    return out;
}
/** Limites próprios gravados (labConfig/{org}.limites_pessoa), já limpos. */
function limitesDe(o) {
    const out = {};
    if (!o || typeof o !== 'object')
        return out;
    for (const [uid, v] of Object.entries(o)) {
        if (!ID.test(uid) || !v || typeof v !== 'object')
            continue;
        out[uid] = { mes_brl: Math.max(0, Number(v.mes_brl) || 0), dia_brl: Math.max(0, Number(v.dia_brl) || 0) };
    }
    return out;
}
//# sourceMappingURL=labAcesso.js.map