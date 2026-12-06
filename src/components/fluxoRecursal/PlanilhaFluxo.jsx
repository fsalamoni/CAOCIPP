import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Columns3, FileSpreadsheet, FileText, RotateCcw } from 'lucide-react';
import {
    columnOrderingFeature, columnResizingFeature, columnSizingFeature, columnVisibilityFeature,
    createSortedRowModel, rowSortingFeature, tableFeatures, useTable,
} from '@tanstack/react-table';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { exportRowsToExcel, exportRowsToPdf } from '@/lib/tableExport';
import { campoDoCaso, dataBr, diasAte, etiquetasDoCaso, prazoDoCaso } from '@/lib/fluxoRecursal';
import { guardarLayout, lerLayout, moverColuna, ordemValida } from '@/lib/planilhaLayout';
import { Etiqueta, SeloPrazo, textoPrazo } from './comum';
import { MarcarProcesso } from '@/components/secretaria/AcoesEmBloco';
import { usePrefetchProcesso } from '@/hooks/usePrefetchProcesso';

// Linhas desenhadas de cada vez: com milhares de casos, desenhar todas travava a tela.
const LINHAS_POR_VEZ = 100;
const LARGURA_SELECAO = 40;

const chaveColunas = (orgId) => `fr-planilha-colunas-${orgId}`;
const lerOcultas = (orgId) => {
    try { return JSON.parse(localStorage.getItem(chaveColunas(orgId)) || 'null'); } catch { return null; }
};

// Ordem de texto em português, com números na ordem natural (2 antes de 10); vazio vai sempre ao fim.
const compara = (a, b, id) => {
    const x = a.getValue(id); const y = b.getValue(id);
    return typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
};
// TanStack Table: ordenar (Shift + clique soma colunas), esconder, reordenar e redimensionar colunas.
const RECURSOS = tableFeatures({
    rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns: { ptBR: compara },
    columnVisibilityFeature, columnOrderingFeature, columnSizingFeature, columnResizingFeature,
});
const vazio = (v) => v === '' || v === null || v === undefined;

/**
 * Planilha do Fluxo Recursal: os mesmos casos do painel, uma linha por caso,
 * com os dados do tipo de processo como colunas. Ordena por uma ou mais
 * colunas, mostra, esconde, reordena e alarga colunas (guardado neste
 * navegador), mantém o número fixo ao rolar para o lado e exporta em Excel e
 * PDF o que está na tela, na ordem da tela.
 */
export default function PlanilhaFluxo({ orgId, cfg, casos, estado, onAbrir, onVer = onAbrir, selecao = null }) {
    const nomes = useMemo(() => Object.fromEntries((estado.membros || []).map((m) => [m.uid, m.nome])), [estado.membros]);
    const unidades = useMemo(() => Object.fromEntries((estado.unidades || []).map((u) => [u.id, u.nome])), [estado.unidades]);
    const nomeColuna = useMemo(() => Object.fromEntries(cfg.colunas.map((c) => [c.id, c.nome])), [cfg.colunas]);
    // Campos dos tipos do módulo, sem repetir (o mesmo id em dois tipos vira uma coluna só).
    const camposTipo = useMemo(() => {
        const vistos = new Map();
        for (const t of (estado.tipos || []).filter((x) => cfg.tipos.includes(x.id))) {
            for (const c of t.formulario?.campos || []) if (!vistos.has(c.id)) vistos.set(c.id, c);
        }
        return [...vistos.values()];
    }, [estado.tipos, cfg.tipos]);

    const colunas = useMemo(() => [
        { id: 'numero', rotulo: 'Número', valor: (c) => c.numero, celula: (c) => <span className="font-mono text-xs">{c.numero}</span> },
        { id: 'coluna', rotulo: 'Coluna do painel', valor: (c) => nomeColuna[c.coluna] || 'Sem coluna' },
        { id: 'fase', rotulo: 'Etapa atual', valor: (c) => (c.status === 'arquivado' ? `${c.fase_nome} (arquivado)` : c.fase_nome) },
        {
            id: 'prazo', rotulo: 'Prazo', valor: (c) => prazoDoCaso(cfg, c) || '',
            texto: (c) => { const d = prazoDoCaso(cfg, c); return d ? `${dataBr(d)}${c.status === 'em_tramitacao' ? ` (${textoPrazo(diasAte(d))})` : ''}` : ''; },
            celula: (c) => <SeloPrazo cfg={cfg} caso={c} />,
        },
        { id: 'etiquetas', rotulo: 'Etiquetas', valor: (c) => etiquetasDoCaso(cfg, c).map((e) => e.rotulo || e.valor).join(', '), celula: (c) => <span className="flex flex-wrap gap-1">{etiquetasDoCaso(cfg, c).map((e) => <Etiqueta key={`${e.campo}=${e.valor}`} e={e} />)}</span> },
        ...camposTipo.map((d) => ({
            id: `campo:${d.id}`, rotulo: d.rotulo,
            valor: (c) => { const x = campoDoCaso(c, d.id); return d.tipo === 'data' || d.tipo === 'numero' ? x?.valor ?? '' : x?.texto || ''; },
            texto: (c) => campoDoCaso(c, d.id)?.texto || '',
        })),
        { id: 'assunto', rotulo: 'Resumo do caso', valor: (c) => c.assunto || '' },
        { id: 'unidade', rotulo: 'Unidade', valor: (c) => unidades[c.unidade_atual] || '' },
        { id: 'responsavel', rotulo: 'Responsável', valor: (c) => (c.responsavel_uid ? nomes[c.responsavel_uid] || '' : 'Sem responsável') },
        { id: 'recebido', rotulo: 'Na unidade desde', valor: (c) => String(c.recebido_em || '').slice(0, 10), texto: (c) => dataBr(String(c.recebido_em || '').slice(0, 10)) },
        { id: 'urgente', rotulo: 'Urgente', valor: (c) => (c.urgente ? 'Sim' : '') },
    ], [cfg, camposTipo, nomes, unidades, nomeColuna]);

    const ids = useMemo(() => colunas.map((c) => c.id), [colunas]);
    const defs = useMemo(() => colunas.map((c) => ({
        id: c.id,
        accessorFn: (caso) => { const v = c.valor(caso); return vazio(v) ? undefined : v; },
        sortFn: 'ptBR', sortUndefined: 'last', sortDescFirst: false,
        enableHiding: c.id !== 'numero',
        size: { assunto: 280, prazo: 210, numero: 170 }[c.id] || 160, minSize: 80, maxSize: 640,
        meta: c,
    })), [colunas]);

    // Colunas escondidas: as que a pessoa escondeu; sem escolha, só as de campos fora do cartão a partir da 6ª.
    const ocultasPadrao = () => Object.fromEntries(camposTipo.slice(5).map((d) => `campo:${d.id}`).filter((id) => !cfg.cartao.campos.includes(id.slice(6))).map((id) => [id, false]));
    const chaveLayout = `fr-planilha-layout-${orgId}`;
    // A tabela guarda o estado; aqui só entra o que estava salvo neste navegador.
    const [inicial] = useState(() => {
        const l = lerLayout(chaveLayout);
        const o = lerOcultas(orgId);
        return { columnVisibility: o ? Object.fromEntries(o.map((id) => [id, false])) : ocultasPadrao(), columnOrder: l.ordem || [], columnSizing: l.larguras || {} };
    });
    const table = useTable({ features: RECURSOS, columns: defs, data: casos, getRowId: (c) => c.id, columnResizeMode: 'onChange', initialState: inicial });
    const { sorting: ordenacao, columnVisibility: visibilidade, columnOrder, columnSizing } = table.state;
    const ordem = ordemValida(columnOrder, ids);
    const vis = (id) => visibilidade[id] !== false;
    // Guarda a escolha a cada mudança (não na abertura: sem escolha, o padrão segue o tipo de processo).
    const abriu = useRef(false);
    useEffect(() => {
        if (!abriu.current) { abriu.current = true; return; }
        guardarLayout(chaveLayout, { ordem: columnOrder, larguras: columnSizing });
        try { localStorage.setItem(chaveColunas(orgId), JSON.stringify(Object.keys(visibilidade).filter((k) => visibilidade[k] === false))); } catch { /* sem armazenamento */ }
    }, [columnOrder, columnSizing, visibilidade, chaveLayout, orgId]);
    const restaurar = () => { table.setColumnVisibility(ocultasPadrao()); table.setColumnOrder([]); table.setColumnSizing({}); };
    const linhas = table.getRowModel().rows;
    const visiveis = table.getVisibleLeafColumns();
    const [ate, setAte] = useState(LINHAS_POR_VEZ);
    const antecipar = usePrefetchProcesso(orgId);
    const sel = !!selecao?.ativo;
    // O número fica preso à esquerda ao rolar para o lado (depois da caixa de seleção, se houver).
    const fixa = (id) => (id === 'numero' ? { position: 'sticky', left: sel ? LARGURA_SELECAO : 0, zIndex: 1 } : undefined);
    const exportar = (fmt) => {
        const cols = visiveis.map((col) => ({ label: col.columnDef.meta.rotulo, value: col.columnDef.meta.texto || col.columnDef.meta.valor }));
        const base = `fluxo-recursal-${new Date().toISOString().slice(0, 10)}`;
        const rows = linhas.map((r) => r.original);
        if (fmt === 'xlsx') exportRowsToExcel({ rows, columns: cols, filenameBase: base });
        else exportRowsToPdf({ rows, columns: cols, filenameBase: base, title: 'Fluxo Recursal' });
    };
    const alargar = (col, d) => table.setColumnSizing((s) => ({ ...s, [col.id]: Math.min(640, Math.max(80, col.getSize() + d)) }));
    const multipla = ordenacao.length > 1;

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
                <Popover>
                    <PopoverTrigger asChild><Button size="sm" variant="outline" className="gap-1"><Columns3 className="w-4 h-4" aria-hidden /> Colunas</Button></PopoverTrigger>
                    <PopoverContent align="start" className="w-80 max-h-96 overflow-y-auto">
                        <p className="text-sm font-medium">Mostrar e ordenar colunas</p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mb-2">As setas mudam a posição. Para alargar, arraste a borda do título da coluna (ou use as setas do teclado nela).</p>
                        <ul>
                            {ordem.map((id) => {
                                const c = colunas.find((x) => x.id === id);
                                return (
                                    <li key={id} className="flex items-center gap-2 py-0.5 text-sm">
                                        <label className="flex flex-1 min-w-0 items-center gap-2">
                                            <input type="checkbox" checked={visibilidade[id] !== false} disabled={id === 'numero'} onChange={() => table.setColumnVisibility((v) => ({ ...v, [id]: v[id] === false }))} />
                                            <span className="truncate">{c.rotulo}</span>
                                        </label>
                                        {id !== 'numero' && (
                                            <>
                                                <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={moverColuna(ordem, id, -1, ['numero'], vis) === ordem} aria-label={`Mover ${c.rotulo} para a esquerda`} onClick={() => table.setColumnOrder(moverColuna(ordem, id, -1, ['numero'], vis))}><ArrowLeft className="w-3.5 h-3.5" aria-hidden /></Button>
                                                <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={moverColuna(ordem, id, 1, ['numero'], vis) === ordem} aria-label={`Mover ${c.rotulo} para a direita`} onClick={() => table.setColumnOrder(moverColuna(ordem, id, 1, ['numero'], vis))}><ArrowRight className="w-3.5 h-3.5" aria-hidden /></Button>
                                            </>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                        <Button type="button" size="sm" variant="ghost" className="mt-2 gap-1" onClick={restaurar}><RotateCcw className="w-3.5 h-3.5" aria-hidden /> Restaurar o padrão</Button>
                    </PopoverContent>
                </Popover>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => exportar('xlsx')} disabled={!linhas.length}><FileSpreadsheet className="w-4 h-4" aria-hidden /> Excel</Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => exportar('pdf')} disabled={!linhas.length}><FileText className="w-4 h-4" aria-hidden /> PDF</Button>
                {ordenacao.length > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => table.setSorting([])}>Tirar a ordenação</Button>
                )}
                <span className="text-xs text-slate-600 dark:text-slate-400 max-sm:hidden">Clique no título para ordenar; Shift + clique soma outra coluna à ordem.</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="text-sm table-fixed" style={{ width: table.getTotalSize() + (sel ? LARGURA_SELECAO : 0), minWidth: '100%' }}>
                    <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                        <tr>
                            {sel && (
                                <th scope="col" className="px-3 py-2 bg-slate-50 dark:bg-slate-800" style={{ width: LARGURA_SELECAO, position: 'sticky', left: 0, zIndex: 1 }}>
                                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={selecao.todos} disabled={!selecao.total} onChange={selecao.alternarTodos} aria-label="Selecionar todos os casos que você pode movimentar em bloco" />
                                </th>
                            )}
                            {table.getHeaderGroups()[0].headers.map((h) => {
                                const col = h.column;
                                const c = col.columnDef.meta;
                                const dir = col.getIsSorted();
                                return (
                                    <th key={col.id} scope="col" aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
                                        className="relative px-3 py-2 font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800" style={{ width: col.getSize(), ...fixa(col.id) }}>
                                        <button type="button" onClick={col.getToggleSortingHandler()} className="inline-flex max-w-full items-center gap-1 rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                            <span className="truncate">{c.rotulo}</span>
                                            {dir && (dir === 'asc' ? <ArrowUp className="w-3 h-3 shrink-0" aria-hidden /> : <ArrowDown className="w-3 h-3 shrink-0" aria-hidden />)}
                                            {dir && multipla && <span className="text-[10px] text-slate-500 dark:text-slate-400">{col.getSortIndex() + 1}</span>}
                                        </button>
                                        <div role="separator" aria-orientation="vertical" aria-label={`Largura da coluna ${c.rotulo}`} aria-valuenow={col.getSize()} aria-valuemin={80} aria-valuemax={640} tabIndex={0}
                                            onMouseDown={h.getResizeHandler()} onTouchStart={h.getResizeHandler()} onClick={(e) => e.stopPropagation()}
                                            onDoubleClick={() => col.resetSize()}
                                            onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); alargar(col, e.key === 'ArrowRight' ? 20 : -20); } }}
                                            className={`absolute right-0 top-0 h-full w-1.5 cursor-col-resize select-none touch-none hover:bg-indigo-400 focus-visible:outline-none focus-visible:bg-indigo-500 ${col.getIsResizing() ? 'bg-indigo-500' : ''}`} />
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {linhas.slice(0, ate).map((row) => {
                            const caso = row.original;
                            return (
                                <tr key={row.id} className="group border-t border-slate-200 dark:border-slate-700 cursor-pointer"
                                    onClick={() => onVer(caso.id)} onKeyDown={(e) => { if (e.key === 'Enter') onVer(caso.id); }} tabIndex={0} aria-label={`Ver ${caso.numero}`} {...antecipar(caso.id)}>
                                    {sel && <td className="px-3 py-2 align-top bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800" style={{ position: 'sticky', left: 0, zIndex: 1 }}><MarcarProcesso selecao={selecao} p={caso} /></td>}
                                    {row.getVisibleCells().map((cell) => {
                                        const c = cell.column.columnDef.meta;
                                        return (
                                            <td key={cell.id} className="px-3 py-2 align-top text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 break-words" style={fixa(cell.column.id)}>
                                                {c.celula ? c.celula(caso) : <span className="line-clamp-2">{(c.texto || c.valor)(caso)}</span>}
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                        {!linhas.length && (
                            <tr><td colSpan={visiveis.length + (sel ? 1 : 0)} className="px-3 py-8 text-center text-slate-600 dark:text-slate-300">Nenhum caso aqui. Use "Novo caso" ou "Importar", ou limpe os filtros.</td></tr>
                        )}
                    </tbody>
                </table>
            </div>
            {linhas.length > ate && (
                <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
                    <span>Mostrando {ate.toLocaleString('pt-BR')} de {linhas.length.toLocaleString('pt-BR')} linhas. Busca, filtros, ordem, Excel e PDF usam todas.</span>
                    <Button size="sm" variant="outline" onClick={() => setAte((n) => n + LINHAS_POR_VEZ * 5)}>Mostrar mais {Math.min(linhas.length - ate, LINHAS_POR_VEZ * 5)}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAte(linhas.length)}>Mostrar todas</Button>
                </div>
            )}
        </div>
    );
}
