import type { Modelo } from './labProvedores';

/**
 * 6.73: atualização do catálogo de modelos contra a lista do provedor (pura; testada em test/labCatalogo.test.js).
 * O catálogo guarda uma cópia do que o provedor informou no dia em que o modelo foi marcado. Sem atualizar, o preço
 * fica velho e o SIGO estima o custo errado. Aqui: preço, contexto e capacidades voltam a valer o que o provedor
 * publica; modelo que saiu do provedor é tirado do catálogo, ou fica marcado quando ainda está escolhido em alguma
 * configuração (assim o modelo reserva entra, em vez de a tarefa ser recusada).
 */

export type TipoMudanca = 'preco' | 'saiu' | 'removido' | 'voltou';
export interface Mudanca {
    id: string; nome: string; tipo: TipoMudanca;
    /** Preço de entrada e de saída (por milhão de tokens), antes e depois. */
    de?: [number, number]; para?: [number, number];
    /** Quantas vezes o preço novo é o antigo (pelo custo típico: 3 de entrada para 1 de saída). */
    fator?: number;
    em_uso?: boolean;
}
export interface ResultadoCatalogo { catalogo: Modelo[]; mudancas: Mudanca[]; fora: string[]; conferidos: number }

const tipico = (m: Pick<Modelo, 'entrada' | 'saida'>) => 3 * (Number(m.entrada) || 0) + (Number(m.saida) || 0);
const difere = (a?: number, b?: number) => Math.abs((Number(a) || 0) - (Number(b) || 0)) > 1e-6;

/** Aumento que vale um aviso a quem configura (20% no custo típico). */
export const AUMENTO_AVISO = 1.2;
/** Diferença entre o cobrado e o estimado que vira ocorrência (uma vez e meia, para mais ou para menos). */
export const DIVERGENCIA = 1.5;
export const MAX_MUDANCAS = 30;

/**
 * @param atual        catálogo guardado
 * @param lista        o que o provedor lista agora (já normalizado)
 * @param publicaPreco a lista traz preço (agregadores como o OpenRouter, ou o catálogo da plataforma)
 * @param emUso        o modelo está escolhido em alguma configuração do dono?
 * @param foraAntes    modelos que já estavam marcados como fora do provedor
 */
export function atualizarCatalogo(atual: Modelo[], lista: Modelo[], a: { publicaPreco: boolean; emUso: (id: string) => boolean; foraAntes?: string[] }): ResultadoCatalogo {
    // Lista vazia é falha do provedor, não "todos os modelos saíram": nada muda.
    if (!lista.length) throw new Error('O provedor devolveu uma lista vazia de modelos; o catálogo ficou como estava.');
    const novos = new Map(lista.map((m) => [m.id, m]));
    const foraAntes = new Set(a.foraAntes || []);
    const catalogo: Modelo[] = [];
    const mudancas: Mudanca[] = [];
    const fora: string[] = [];
    for (const m of atual) {
        const n = novos.get(m.id);
        const uso = a.emUso(m.id);
        if (!n) {
            if (uso) {
                catalogo.push(m); fora.push(m.id);
                if (!foraAntes.has(m.id)) mudancas.push({ id: m.id, nome: m.nome, tipo: 'saiu', em_uso: true });
            } else mudancas.push({ id: m.id, nome: m.nome, tipo: 'removido' });
            continue;
        }
        if (foraAntes.has(m.id)) mudancas.push({ id: m.id, nome: m.nome, tipo: 'voltou', em_uso: uso });
        // Notas ajustadas pelo órgão, nível e nome escolhido ficam; o que o provedor declara é atualizado.
        const v: Modelo = { ...m };
        if (n.contexto) v.contexto = n.contexto;
        if (n.recursos?.length) v.recursos = n.recursos;
        if (a.publicaPreco) {
            v.capacidades = n.capacidades?.length ? n.capacidades : m.capacidades;
            const mudou = difere(m.entrada, n.entrada) || difere(m.saida, n.saida);
            for (const k of ['entrada', 'saida', 'cache_leitura', 'cache_escrita'] as const) {
                if (n[k] === undefined) delete v[k]; else v[k] = n[k];
            }
            if (n.moeda) v.moeda = n.moeda; else delete v.moeda;
            if (mudou) {
                const antes = tipico(m);
                mudancas.push({
                    id: m.id, nome: m.nome, tipo: 'preco', em_uso: uso,
                    de: [Number(m.entrada) || 0, Number(m.saida) || 0], para: [Number(n.entrada) || 0, Number(n.saida) || 0],
                    ...(antes > 0 ? { fator: +(tipico(n) / antes).toFixed(2) } : {}),
                });
            }
        }
        catalogo.push(v);
    }
    return { catalogo, mudancas, fora, conferidos: atual.length };
}

/** As mudanças que pedem aviso: modelo em uso que saiu ou que ficou mais caro. */
export const mudancasGraves = (ms: Mudanca[]): Mudanca[] => ms.filter((m) => m.em_uso && (m.tipo === 'saiu' || (m.tipo === 'preco' && (m.fator === undefined || m.fator >= AUMENTO_AVISO))));

const us = (n: number) => `US$ ${n.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}`;
/** Uma linha em português para o aviso e para a tela. */
export function textoDaMudanca(m: Mudanca): string {
    if (m.tipo === 'saiu') return `${m.nome} saiu da lista do provedor e ainda está escolhido numa configuração: troque o modelo.`;
    if (m.tipo === 'removido') return `${m.nome} saiu da lista do provedor e foi tirado do catálogo (não estava em uso).`;
    if (m.tipo === 'voltou') return `${m.nome} voltou à lista do provedor.`;
    const f = m.fator === undefined ? '' : m.fator >= 1 ? ` (${m.fator.toLocaleString('pt-BR')} vezes o preço anterior)` : ` (${Math.round((1 - m.fator) * 100)}% mais barato)`;
    return `${m.nome}: entrada de ${us(m.de![0])} para ${us(m.para![0])}, saída de ${us(m.de![1])} para ${us(m.para![1])} por milhão de tokens${f}.`;
}

/** O custo cobrado diverge do estimado pela tabela a ponto de merecer ocorrência? (valores muito pequenos não contam) */
export function diverge(cobrado: number, estimado: number): boolean {
    if (!(cobrado > 0.0005) && !(estimado > 0.0005)) return false;
    if (!(estimado > 0) || !(cobrado > 0)) return true;
    const r = cobrado / estimado;
    return r >= DIVERGENCIA || r <= 1 / DIVERGENCIA;
}
