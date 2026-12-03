"use strict";
// B2: qualidade contínua do assistente (docs/LABORATORIO.md 6.22). Regras puras: configuração, sorteio da amostra,
// resumo do dia, semanas e alerta. O juiz é o crítico do assistente (A.SISTEMA_CRITICO), sem gabarito.
Object.defineProperty(exports, "__esModule", { value: true });
exports.amostra = exports.diaDe = exports.QUALIDADE_PADRAO = exports.InvalidoQualidade = void 0;
exports.configQualidade = configQualidade;
exports.sorteado = sorteado;
exports.diaAnterior = diaAnterior;
exports.intervaloDia = intervaloDia;
exports.resumoDia = resumoDia;
exports.semanaDe = semanaDe;
exports.semanas = semanas;
exports.alertas = alertas;
class InvalidoQualidade extends Error {
}
exports.InvalidoQualidade = InvalidoQualidade;
exports.QUALIDADE_PADRAO = { ligada: false, amostra_pct: 5, max_noite: 10, alerta_nota: 6, alerta_conferencia_pct: 20 };
const faixa = (v, min, max, padrao) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
};
function configQualidade(v) {
    const s = v && typeof v === 'object' ? v : {};
    return Object.assign({ ligada: s.ligada === true, amostra_pct: faixa(s.amostra_pct, 1, 100, exports.QUALIDADE_PADRAO.amostra_pct), max_noite: faixa(s.max_noite, 1, 50, exports.QUALIDADE_PADRAO.max_noite), alerta_nota: faixa(s.alerta_nota, 0, 10, exports.QUALIDADE_PADRAO.alerta_nota), alerta_conferencia_pct: faixa(s.alerta_conferencia_pct, 0, 100, exports.QUALIDADE_PADRAO.alerta_conferencia_pct) }, (s.por_uid ? { por: String(s.por || ''), por_uid: String(s.por_uid) } : {}));
}
/** Sorteio estável pelo id do turno: o mesmo turno sempre cai (ou não) na amostra. */
function sorteado(id, pct) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 100) < pct;
}
const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Dia (AAAA-MM-DD, horário de Brasília) de uma data. */
const diaDe = (d) => FMT.format(d);
exports.diaDe = diaDe;
/** Dia anterior ao de `agora`, com início e fim em ms (Brasília, UTC-3 sem horário de verão). */
function diaAnterior(agora) {
    const hoje = (0, exports.diaDe)(agora);
    const fim = Date.parse(`${hoje}T00:00:00-03:00`);
    const ini = fim - 86400000;
    return { dia: (0, exports.diaDe)(new Date(ini + 3600000 * 12)), ini, fim };
}
/** Valida um dia AAAA-MM-DD vindo da tela e devolve o intervalo. */
function intervaloDia(dia) {
    const s = String(dia || '');
    const ini = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00-03:00`) : NaN;
    if (!Number.isFinite(ini))
        throw new InvalidoQualidade('Dia inválido.');
    return { dia: s, ini, fim: ini + 86400000 };
}
/** Turnos da amostra: sorteados pelo id, até o teto da noite. */
const amostra = (turnos, cfg) => turnos.filter((t) => sorteado(t.id, cfg.amostra_pct)).slice(0, cfg.max_noite);
exports.amostra = amostra;
function resumoDia(dia, turnos, julg, custo_brl, parou) {
    const conf = turnos.map((t) => t.conferencia).filter(Boolean);
    return Object.assign({ dia, respostas: turnos.length, julgadas: julg.length, soma_notas: julg.reduce((s, j) => s + j.nota, 0), frases: conf.reduce((s, c) => s + (Number(c.frases) || 0), 0), frases_problema: conf.reduce((s, c) => s + (Array.isArray(c.problemas) ? c.problemas.length : 0), 0), uteis: turnos.filter((t) => { var _a; return ((_a = t.avaliacao) === null || _a === void 0 ? void 0 : _a.util) === true; }).length, nao_uteis: turnos.filter((t) => t.avaliacao && t.avaliacao.util === false).length, custo_brl: +custo_brl.toFixed(6), piores: [...julg].sort((a, b) => a.nota - b.nota).slice(0, 5) }, (parou ? { parou } : {}));
}
/** Segunda-feira (AAAA-MM-DD) da semana de um dia. */
function semanaDe(dia) {
    const d = new Date(`${dia}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}
/** Junta os dias por semana (mais recente primeiro). */
function semanas(dias) {
    const m = new Map();
    for (const d of dias)
        m.set(semanaDe(d.dia), [...(m.get(semanaDe(d.dia)) || []), d]);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([semana, ds]) => {
        const soma = (k) => ds.reduce((s, d) => s + (Number(d[k]) || 0), 0);
        const julgadas = soma('julgadas');
        const frases = soma('frases');
        return {
            semana, dias: ds.length, respostas: soma('respostas'), julgadas,
            nota_media: julgadas ? +(soma('soma_notas') / julgadas).toFixed(1) : null,
            frases, pct_conferir: frases ? Math.round((soma('frases_problema') / frases) * 100) : null,
            uteis: soma('uteis'), nao_uteis: soma('nao_uteis'), custo_brl: +soma('custo_brl').toFixed(4),
        };
    });
}
/** Motivos de alerta para uma semana (vazio quando está tudo dentro dos limites). */
function alertas(s, cfg) {
    if (!s)
        return [];
    const r = [];
    if (s.nota_media !== null && s.nota_media < cfg.alerta_nota)
        r.push(`nota média ${s.nota_media} abaixo de ${cfg.alerta_nota}`);
    if (s.pct_conferir !== null && s.pct_conferir > cfg.alerta_conferencia_pct)
        r.push(`${s.pct_conferir}% das frases com fonte a conferir (limite ${cfg.alerta_conferencia_pct}%)`);
    return r;
}
//# sourceMappingURL=labQualidade.js.map