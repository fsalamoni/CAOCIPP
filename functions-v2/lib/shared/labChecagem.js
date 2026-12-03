"use strict";
// D1: checagem da peça sem IA (docs/LABORATORIO.md 6.34). Inspirada nas "quality rules" do Lexio: cada skill traz
// regras simples (o texto deve ter / não pode ter) e a plataforma avisa quando a peça cita norma revogada. Custo zero:
// nenhuma chamada à IA. Testado em test/labChecagem.test.js.
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_REGRAS = exports.NOME_TIPO_REGRA = exports.TIPOS_REGRA = void 0;
exports.regrasDe = regrasDe;
exports.checar = checar;
exports.resumoChecagem = resumoChecagem;
exports.TIPOS_REGRA = ['deve_ter', 'nao_pode_ter'];
exports.NOME_TIPO_REGRA = { deve_ter: 'A peça deve ter', nao_pode_ter: 'A peça não pode ter' };
exports.MAX_REGRAS = 15;
const linha = (v, max) => String(v !== null && v !== void 0 ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);
const normal = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
/** Regras gravadas, sem as vazias; nunca lança. */
function regrasDe(v) {
    return (Array.isArray(v) ? v : []).map((r) => ({
        tipo: exports.TIPOS_REGRA.includes(r === null || r === void 0 ? void 0 : r.tipo) ? r.tipo : 'deve_ter',
        texto: linha(r === null || r === void 0 ? void 0 : r.texto, 200), motivo: linha(r === null || r === void 0 ? void 0 : r.motivo, 200),
    })).filter((r) => r.texto.split('|').some((t) => t.trim())).slice(0, exports.MAX_REGRAS);
}
const termos = (r) => r.texto.split('|').map((t) => normal(t.trim())).filter(Boolean);
const temAlgum = (t, r) => termos(r).some((x) => t.includes(x));
const nomeRegra = (r) => r.texto.split('|').map((x) => x.trim()).filter(Boolean).join(' ou ');
/**
 * Normas revogadas citadas com frequência. Não é erro automático: contratos e atos antigos seguem regidos por elas; a
 * checagem só pede para conferir. ponytail: lista curta e fixa; ampliar quando a plataforma tiver tabela de vigência.
 */
const REVOGADAS = [
    { re: /lei\s*(n[ºo°.]*\s*)?8\.?666/i, aviso: 'cita a Lei 8.666/1993, revogada (Lei 14.133/2021); só cabe para contrato ou licitação ainda regidos por ela' },
    { re: /lei\s*(n[ºo°.]*\s*)?10\.?520/i, aviso: 'cita a Lei 10.520/2002 (pregão), revogada (Lei 14.133/2021); só cabe para certame ainda regido por ela' },
    { re: /lei\s*(n[ºo°.]*\s*)?12\.?462/i, aviso: 'cita a Lei 12.462/2011 (RDC), cujos artigos de licitação foram revogados (Lei 14.133/2021); conferir o regime aplicável' },
];
/** Confere o texto contra as regras das skills em uso e a lista de normas revogadas. */
function checar(texto, skills) {
    const t = normal(texto);
    const falhas = [];
    for (const s of skills)
        for (const r of s.checagem || []) {
            const tem = temAlgum(t, r);
            if (r.tipo === 'deve_ter' && !tem)
                falhas.push(`falta ${nomeRegra(r)}${r.motivo ? ` (${r.motivo})` : ''} [skill ${s.nome}]`);
            if (r.tipo === 'nao_pode_ter' && tem)
                falhas.push(`tem ${nomeRegra(r)}, que não pode${r.motivo ? ` (${r.motivo})` : ''} [skill ${s.nome}]`);
        }
    const avisos = REVOGADAS.filter((x) => x.re.test(texto)).map((x) => x.aviso);
    return { falhas: [...new Set(falhas)], avisos };
}
function resumoChecagem(c) {
    if (!c.falhas.length && !c.avisos.length)
        return 'Checagem da peça: tudo certo.';
    return `Checagem da peça: ${[...c.falhas, ...c.avisos.map((a) => `atenção, ${a}`)].join('; ')}.`;
}
//# sourceMappingURL=labChecagem.js.map