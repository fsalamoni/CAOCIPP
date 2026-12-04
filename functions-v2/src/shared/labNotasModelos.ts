/**
 * Nota dos modelos do catálogo (pedido do Flavio, 03/12/2026; ideia das "fit scores" do Lexio).
 *
 * Quatro usos, de 1 a 10, como no Lexio: extração (triagem, busca, conferência), síntese (compilar, revisar),
 * raciocínio (fundamentação jurídica) e redação (peça longa em português). A nota tem três origens, nesta ordem:
 *   1. ajustada: a que o órgão (ou a plataforma) gravou no catálogo;
 *   2. medida: a média das rodadas da Avaliação do próprio órgão com aquele modelo como redator (geral e redação);
 *   3. estimada: regras sobre o nome e os dados que o provedor informa (nível, tamanho, contexto, recursos).
 * A estimada é um ponto de partida, não um ranking oficial: o SIGO não recomenda modelo (D2).
 */
import type { Modelo } from './labProvedores';

export const USOS = ['extracao', 'sintese', 'raciocinio', 'redacao'] as const;
export type Uso = typeof USOS[number];
export type Notas = Record<Uso, number>;
/** Peso de cada uso na nota geral: o trabalho do MP pesa mais em fundamentar e redigir. */
export const PESOS: Notas = { extracao: 0.2, sintese: 0.2, raciocinio: 0.3, redacao: 0.3 };

const limita = (n: number) => Math.max(1, Math.min(10, Math.round(n)));

/** Nível pelo que o cadastro diz ou pelo nome (como `inferTier` do Lexio). */
export function nivelDe(m: Pick<Modelo, 'id' | 'nome' | 'nivel'>): 'rapido' | 'equilibrado' | 'premium' {
    if (m.nivel) return m.nivel;
    const s = `${m.id} ${m.nome}`.toLowerCase();
    if (/\bmini\b|nano|lite|\bflash\b|haiku|small|tiny|turbo|swift|\bair\b/.test(s)) return 'rapido';
    if (/\bopus\b|\bpro\b|ultra|\blarge\b|\bmax\b|\bo[134]\b|\br1\b|thinking|reason/.test(s)) return 'premium';
    return 'equilibrado';
}

/** Tamanho em bilhões de parâmetros, quando o nome diz (ex.: "gemma-3-27b", "llama-3.3-70b", "qwen3-235b-a22b"). */
export function tamanhoDe(m: Pick<Modelo, 'id' | 'nome'>): number | null {
    const r = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z])/i.exec(`${m.id} ${m.nome}`);
    return r ? Number(r[1]) : null;
}

/** Modelos que não geram texto (embedding, só imagem, voz) não têm nota de uso. */
export function temNota(m: Pick<Modelo, 'capacidades'>): boolean {
    return (m.capacidades || []).includes('texto');
}

export function notasEstimadas(m: Modelo): Notas | null {
    if (!temNota(m)) return null;
    const s = `${m.id} ${m.nome}`.toLowerCase();
    const nivel = nivelDe(m);
    const n: Notas = nivel === 'rapido' ? { extracao: 8, sintese: 5, raciocinio: 4, redacao: 5 }
        : nivel === 'premium' ? { extracao: 7, sintese: 9, raciocinio: 9, redacao: 9 }
            : { extracao: 7, sintese: 7, raciocinio: 7, redacao: 7 };
    // Modelo de raciocínio: raciocina melhor; costuma ser lento e prolixo para extração.
    if ((m.recursos || []).includes('raciocinio') || /\bo[134]\b|\br1\b|think|reason/.test(s)) { n.raciocinio += 2; n.extracao -= 1; }
    // Saída estruturada (JSON) ajuda na extração.
    if ((m.recursos || []).includes('json')) n.extracao += 1;
    // Tamanho declarado no nome: modelo pequeno tem teto.
    const t = tamanhoDe(m);
    if (t !== null) {
        const teto = t <= 9 ? 4 : t <= 15 ? 5 : t <= 35 ? 6 : t <= 80 ? 7 : 10;
        for (const u of USOS) n[u] = Math.min(n[u], u === 'extracao' ? teto + 1 : teto);
    }
    // Contexto: documento longo pede janela grande.
    if (m.contexto && m.contexto >= 200_000) n.sintese += 1;
    if (m.contexto && m.contexto < 16_000) { n.sintese -= 2; n.redacao -= 1; }
    for (const u of USOS) n[u] = limita(n[u]);
    return n;
}

/** Notas gravadas no catálogo: só os quatro usos, inteiros de 1 a 10. Sem nada válido, undefined. */
export function notasLimpas(v: unknown): Notas | undefined {
    if (!v || typeof v !== 'object') return undefined;
    const o = v as Record<string, unknown>;
    if (!USOS.every((u) => Number.isInteger(Number(o[u])) && Number(o[u]) >= 1 && Number(o[u]) <= 10)) return undefined;
    return Object.fromEntries(USOS.map((u) => [u, Number(o[u])])) as Notas;
}

export function geral(n: Notas): number {
    return +USOS.reduce((s, u) => s + n[u] * PESOS[u], 0).toFixed(1);
}

/** Custo típico (US$ por milhão): o assistente lê bem mais do que escreve, então 3 partes de entrada para 1 de saída. */
export function custoTipico(m: Pick<Modelo, 'entrada' | 'saida'>): number | null {
    if (m.entrada == null && m.saida == null) return null;
    return +(((m.entrada ?? 0) * 3 + (m.saida ?? 0)) / 4).toFixed(4);
}

/**
 * Valor bruto da relação custo-benefício: nota² ÷ custo típico. A nota ao quadrado evita que um modelo fraco e
 * quase de graça fique no topo. Sem preço, null; de graça, conta como US$ 0,01.
 */
export function valorBruto(nota: number, custo: number | null): number | null {
    if (custo === null) return null;
    return (nota * nota) / Math.max(custo, 0.01);
}

/** Custo-benefício de 0 a 10 dentro da lista (escala logarítmica): 10 é a melhor relação entre os modelos comparados. */
export function custoBeneficio(valores: Array<number | null>): Array<number | null> {
    const ok = valores.filter((x): x is number => x !== null && x > 0).map(Math.log);
    if (!ok.length) return valores.map(() => null);
    const min = Math.min(...ok); const max = Math.max(...ok);
    return valores.map((x) => (x === null || x <= 0 ? null : max === min ? 10 : +((10 * (Math.log(x) - min)) / (max - min)).toFixed(1)));
}

/** Acrescenta a estimada a cada modelo (para a tela); não grava nada. */
export function comEstimadas<T extends Modelo>(lista: T[]): Array<T & { notas_estimadas?: Notas; nivel_estimado?: string }> {
    return lista.map((m) => { const e = notasEstimadas(m); return e ? { ...m, notas_estimadas: e, nivel_estimado: nivelDe(m) } : m; });
}

/** Média por modelo (`provedor::modelo`) das rodadas concluídas da Avaliação; a nota da rodada já vai de 0 a 10. */
export function notasMedidas(rodadas: Array<{ redator: { provedor: string; modelo: string } | null; nota_media: number | null }>): Record<string, { nota: number; rodadas: number }> {
    const soma: Record<string, { s: number; n: number }> = {};
    for (const r of rodadas) {
        if (!r.redator || typeof r.nota_media !== 'number') continue;
        const k = `${r.redator.provedor}::${r.redator.modelo}`;
        soma[k] = { s: (soma[k]?.s || 0) + r.nota_media, n: (soma[k]?.n || 0) + 1 };
    }
    return Object.fromEntries(Object.entries(soma).map(([k, v]) => [k, { nota: +(v.s / v.n).toFixed(1), rodadas: v.n }]));
}
