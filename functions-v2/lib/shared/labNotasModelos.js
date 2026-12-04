"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PESOS = exports.USOS = void 0;
exports.nivelDe = nivelDe;
exports.tamanhoDe = tamanhoDe;
exports.temNota = temNota;
exports.notasEstimadas = notasEstimadas;
exports.notasLimpas = notasLimpas;
exports.geral = geral;
exports.custoTipico = custoTipico;
exports.valorBruto = valorBruto;
exports.custoBeneficio = custoBeneficio;
exports.comEstimadas = comEstimadas;
exports.notasMedidas = notasMedidas;
exports.USOS = ['extracao', 'sintese', 'raciocinio', 'redacao'];
/** Peso de cada uso na nota geral: o trabalho do MP pesa mais em fundamentar e redigir. */
exports.PESOS = { extracao: 0.2, sintese: 0.2, raciocinio: 0.3, redacao: 0.3 };
const limita = (n) => Math.max(1, Math.min(10, Math.round(n)));
/** Nível pelo que o cadastro diz ou pelo nome (como `inferTier` do Lexio). */
function nivelDe(m) {
    if (m.nivel)
        return m.nivel;
    const s = `${m.id} ${m.nome}`.toLowerCase();
    if (/\bmini\b|nano|lite|\bflash\b|haiku|small|tiny|turbo|swift|\bair\b/.test(s))
        return 'rapido';
    if (/\bopus\b|\bpro\b|ultra|\blarge\b|\bmax\b|\bo[134]\b|\br1\b|thinking|reason/.test(s))
        return 'premium';
    return 'equilibrado';
}
/** Tamanho em bilhões de parâmetros, quando o nome diz (ex.: "gemma-3-27b", "llama-3.3-70b", "qwen3-235b-a22b"). */
function tamanhoDe(m) {
    const r = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z])/i.exec(`${m.id} ${m.nome}`);
    return r ? Number(r[1]) : null;
}
/** Modelos que não geram texto (embedding, só imagem, voz) não têm nota de uso. */
function temNota(m) {
    return (m.capacidades || []).includes('texto');
}
function notasEstimadas(m) {
    if (!temNota(m))
        return null;
    const s = `${m.id} ${m.nome}`.toLowerCase();
    const nivel = nivelDe(m);
    const n = nivel === 'rapido' ? { extracao: 8, sintese: 5, raciocinio: 4, redacao: 5 }
        : nivel === 'premium' ? { extracao: 7, sintese: 9, raciocinio: 9, redacao: 9 }
            : { extracao: 7, sintese: 7, raciocinio: 7, redacao: 7 };
    // Modelo de raciocínio: raciocina melhor; costuma ser lento e prolixo para extração.
    if ((m.recursos || []).includes('raciocinio') || /\bo[134]\b|\br1\b|think|reason/.test(s)) {
        n.raciocinio += 2;
        n.extracao -= 1;
    }
    // Saída estruturada (JSON) ajuda na extração.
    if ((m.recursos || []).includes('json'))
        n.extracao += 1;
    // Tamanho declarado no nome: modelo pequeno tem teto.
    const t = tamanhoDe(m);
    if (t !== null) {
        const teto = t <= 9 ? 4 : t <= 15 ? 5 : t <= 35 ? 6 : t <= 80 ? 7 : 10;
        for (const u of exports.USOS)
            n[u] = Math.min(n[u], u === 'extracao' ? teto + 1 : teto);
    }
    // Contexto: documento longo pede janela grande.
    if (m.contexto && m.contexto >= 200000)
        n.sintese += 1;
    if (m.contexto && m.contexto < 16000) {
        n.sintese -= 2;
        n.redacao -= 1;
    }
    for (const u of exports.USOS)
        n[u] = limita(n[u]);
    return n;
}
/** Notas gravadas no catálogo: só os quatro usos, inteiros de 1 a 10. Sem nada válido, undefined. */
function notasLimpas(v) {
    if (!v || typeof v !== 'object')
        return undefined;
    const o = v;
    if (!exports.USOS.every((u) => Number.isInteger(Number(o[u])) && Number(o[u]) >= 1 && Number(o[u]) <= 10))
        return undefined;
    return Object.fromEntries(exports.USOS.map((u) => [u, Number(o[u])]));
}
function geral(n) {
    return +exports.USOS.reduce((s, u) => s + n[u] * exports.PESOS[u], 0).toFixed(1);
}
/** Custo típico (US$ por milhão): o assistente lê bem mais do que escreve, então 3 partes de entrada para 1 de saída. */
function custoTipico(m) {
    var _a, _b;
    if (m.entrada == null && m.saida == null)
        return null;
    return +((((_a = m.entrada) !== null && _a !== void 0 ? _a : 0) * 3 + ((_b = m.saida) !== null && _b !== void 0 ? _b : 0)) / 4).toFixed(4);
}
/**
 * Valor bruto da relação custo-benefício: nota² ÷ custo típico. A nota ao quadrado evita que um modelo fraco e
 * quase de graça fique no topo. Sem preço, null; de graça, conta como US$ 0,01.
 */
function valorBruto(nota, custo) {
    if (custo === null)
        return null;
    return (nota * nota) / Math.max(custo, 0.01);
}
/** Custo-benefício de 0 a 10 dentro da lista (escala logarítmica): 10 é a melhor relação entre os modelos comparados. */
function custoBeneficio(valores) {
    const ok = valores.filter((x) => x !== null && x > 0).map(Math.log);
    if (!ok.length)
        return valores.map(() => null);
    const min = Math.min(...ok);
    const max = Math.max(...ok);
    return valores.map((x) => (x === null || x <= 0 ? null : max === min ? 10 : +((10 * (Math.log(x) - min)) / (max - min)).toFixed(1)));
}
/** Acrescenta a estimada a cada modelo (para a tela); não grava nada. */
function comEstimadas(lista) {
    return lista.map((m) => { const e = notasEstimadas(m); return e ? Object.assign(Object.assign({}, m), { notas_estimadas: e, nivel_estimado: nivelDe(m) }) : m; });
}
/** Média por modelo (`provedor::modelo`) das rodadas concluídas da Avaliação; a nota da rodada já vai de 0 a 10. */
function notasMedidas(rodadas) {
    var _a, _b;
    const soma = {};
    for (const r of rodadas) {
        if (!r.redator || typeof r.nota_media !== 'number')
            continue;
        const k = `${r.redator.provedor}::${r.redator.modelo}`;
        soma[k] = { s: (((_a = soma[k]) === null || _a === void 0 ? void 0 : _a.s) || 0) + r.nota_media, n: (((_b = soma[k]) === null || _b === void 0 ? void 0 : _b.n) || 0) + 1 };
    }
    return Object.fromEntries(Object.entries(soma).map(([k, v]) => [k, { nota: +(v.s / v.n).toFixed(1), rodadas: v.n }]));
}
//# sourceMappingURL=labNotasModelos.js.map