import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { USOS4, USOS_NOTA } from '@/lib/labModelos';

/**
 * Tabela de modelos com as informações do catálogo (aba Modelos): usa, contexto, preços, cache, nota e
 * custo-benefício, com colunas ordenáveis. Serve ao catálogo (marcar e ajustar) e a todo lugar onde se escolhe
 * um modelo (EscolhaModelo.jsx), para que a escolha mostre exatamente o mesmo que o catálogo.
 */
export const CAPS = { texto: 'Texto', imagem: 'Imagem', audio: 'Áudio', video: 'Vídeo', embedding: 'Embedding' };
export const corNota = (n) => (n >= 8.5 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
    : n >= 7 ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
        : n >= 5 ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
            : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200');
export const num1 = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
/** Primeiro clique: números do maior para o menor (nota, custo-benefício, contexto); textos e preços do menor para o maior. */
export const proximaOrdem = (o, id) => (o?.id === id ? { id, asc: !o.asc } : { id, asc: !['nota', 'cb', 'contexto'].includes(id) });

/** Nota com a origem (estimada, medida, ajustada) e o detalhe dos quatro usos no título. */
export function CelulaNota({ nota, children }) {
    if (!nota) return <span className="text-xs text-slate-400" title="Modelo que não gera texto (embedding, imagem, voz) não tem nota de uso.">—</span>;
    return (
        <span className="inline-flex flex-col items-start" title={nota.base ? USOS4.map((u) => `${USOS_NOTA.find((x) => x.id === u).rotulo}: ${nota.base[u]}`).join(' · ') : undefined}>
            <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${corNota(nota.valor)}`}>{num1(nota.valor)}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{nota.origem === 'medida' ? `medida (${nota.rodadas} rodada${nota.rodadas > 1 ? 's' : ''})` : nota.origem}</span>
            {children}
        </span>
    );
}

export function TabelaModelos({ linhas, ordem, ordenar, uso, primeira, preco, abaixoDaNota, depois, comProvedor = false, marca, linhaProps, altura = 'max-h-[28rem]' }) {
    const colunas = [
        ['nome', 'Modelo'], ['usa', 'Usa'], ['contexto', 'Contexto'], ['entrada', 'Entrada'], ['saida', 'Saída'],
        ['cache', 'Cache', 'Preço da entrada reaproveitada do cache do provedor. Vazio: 10% da entrada na Anthropic, 50% nos outros.'],
        ['nota', 'Nota', `Nota de 1 a 10 para: ${USOS_NOTA.find((u) => u.id === uso).rotulo.toLowerCase()}. Ajustada pelo órgão, medida na Avaliação ou estimada.`],
        ['cb', 'Custo-benefício', 'De 0 a 10 entre os modelos da lista: nota ao quadrado dividida pelo custo típico (3 partes de entrada para 1 de saída).'],
    ];
    return (
        <div className={`relative ${altura} overflow-auto rounded-lg border border-slate-100 dark:border-slate-800`}>
            <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                        {primeira && <th className="p-2 w-8"><span className="sr-only">{primeira.rotulo}</span></th>}
                        {colunas.map(([id, rotulo, dica]) => (
                            <th key={id} scope="col" className="p-2 align-bottom" title={dica} aria-sort={ordem?.id === id ? (ordem.asc ? 'ascending' : 'descending') : 'none'}>
                                <button type="button" data-ordem={id} onClick={() => ordenar(id)} className="inline-flex items-center gap-1 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                    {rotulo}
                                    {ordem?.id === id ? (ordem.asc ? <ArrowUp className="w-3 h-3" aria-hidden /> : <ArrowDown className="w-3 h-3" aria-hidden />) : <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden />}
                                </button>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {linhas.map((l) => {
                        const { m, v, nota, cb } = l;
                        const chave = `${m.provedor || ''}::${m.id}`;
                        return (
                            <React.Fragment key={chave}>
                                <tr className="border-t border-slate-100 dark:border-slate-800" data-modelo={m.id} {...(linhaProps?.(l) || {})}>
                                    {primeira && <td className="p-2">{primeira.celula(l)}</td>}
                                    <td className="p-2 min-w-[9rem]">
                                        {comProvedor && m.provedor_nome && <span className="block text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{m.provedor_nome}</span>}
                                        <span className="font-medium text-slate-900 dark:text-white">{m.nome || m.id}</span>
                                        {m.nome && m.nome !== m.id && <span className="block text-xs text-slate-500">{m.id}</span>}
                                        {/:batch$/i.test(m.id) && (
                                            <span data-so-lote className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                                title={'Variante "só em lote" do provedor: não aceita chamada direta. Nas chamadas diretas o SIGO usa o mesmo modelo sem ":batch", ao preço normal dele.'}>
                                                só em lote: em uso direto vale o modelo sem ":batch", a preço normal
                                            </span>
                                        )}
                                        {(m.pais === 'BR' || m.moeda === 'BRL') && <span className="block text-xs text-emerald-700 dark:text-emerald-300">{[m.pais === 'BR' && 'tratamento declarado no Brasil', m.moeda === 'BRL' && 'preço em R$'].filter(Boolean).join(' · ')}</span>}
                                        {marca?.(l)}
                                    </td>
                                    <td className="p-2 text-xs">{(m.capacidades || []).map((c) => CAPS[c] || c).join(', ')}</td>
                                    <td className="p-2 text-xs">{m.contexto ? `${Math.round(m.contexto / 1000)} mil` : ''}</td>
                                    {['entrada', 'saida', 'cache_leitura'].map((campo) => (
                                        <td key={campo} className="p-2">
                                            {preco?.(l, campo) ?? <span className="text-xs whitespace-nowrap">{v[campo] != null ? `US$ ${v[campo]}` : '—'}</span>}
                                        </td>
                                    ))}
                                    <td className="p-2 whitespace-nowrap" data-nota={nota ? nota.valor : ''}>
                                        <CelulaNota nota={nota}>{abaixoDaNota?.(l)}</CelulaNota>
                                    </td>
                                    <td className="p-2 text-xs whitespace-nowrap" data-cb={cb ?? ''}>
                                        {cb != null ? <span className="font-semibold">{num1(cb)}</span> : <span className="text-slate-400" title={nota ? 'Sem preço: preencha a entrada e a saída.' : undefined}>—</span>}
                                        {nota && v.entrada === 0 && v.saida === 0 && <span className="ml-1 text-emerald-700 dark:text-emerald-300">grátis</span>}
                                    </td>
                                </tr>
                                {depois?.(l)}
                            </React.Fragment>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

/** Explicação da nota e do custo-benefício, igual no catálogo e na escolha. */
export const ExplicaNota = ({ comAjuste = true }) => (
    <p className="text-xs text-slate-600 dark:text-slate-300" {...(comAjuste ? { id: 'explica-nota' } : {})}>
        <strong>Nota</strong> (1 a 10): <em>estimada</em> pelo SIGO a partir do nome e do que o provedor informa (nível, tamanho, contexto, raciocínio, saída estruturada), como no Lexio: é ponto de partida, não ranking oficial;
        {' '}<em>medida</em>: média das rodadas da aba Avaliação com o modelo como redator (uso geral e redação);
        {' '}<em>ajustada</em>: a que o órgão gravou {comAjuste ? 'em "Ajustar" (modelo marcado)' : 'na aba Modelos'}. <strong>Custo-benefício</strong> (0 a 10): compara os modelos da lista pela nota ao quadrado dividida pelo custo típico; 10 é a melhor relação. Clique no título da coluna para ordenar.
    </p>
);
