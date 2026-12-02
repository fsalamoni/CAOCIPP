import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Columns3, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { exportRowsToExcel, exportRowsToPdf } from '@/lib/tableExport';
import { campoDoCaso, dataBr, diasAte, etiquetasDoCaso, prazoDoCaso } from '@/lib/fluxoRecursal';
import { Etiqueta, SeloPrazo, textoPrazo } from './comum';
import { MarcarProcesso } from '@/components/secretaria/AcoesEmBloco';
import { usePrefetchProcesso } from '@/hooks/usePrefetchProcesso';

// Linhas desenhadas de cada vez: com milhares de casos, desenhar todas travava a tela.
const LINHAS_POR_VEZ = 100;

const chaveColunas = (orgId) => `fr-planilha-colunas-${orgId}`;
const lerOcultas = (orgId) => {
    try { return JSON.parse(localStorage.getItem(chaveColunas(orgId)) || 'null'); } catch { return null; }
};

/**
 * Planilha do Fluxo Recursal: os mesmos casos do painel, uma linha por caso,
 * com os dados do tipo de processo como colunas. Ordena por qualquer coluna,
 * mostra e esconde colunas (guardado neste navegador) e exporta em Excel e PDF
 * o que está na tela.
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

    // Colunas escondidas: as que a pessoa escondeu; sem escolha, só as de campos fora do cartão a partir da 6ª.
    const [ocultas, setOcultas] = useState(() => lerOcultas(orgId) || camposTipo.slice(5).map((d) => `campo:${d.id}`).filter((id) => !cfg.cartao.campos.includes(id.slice(6))));
    const alternar = (id) => setOcultas((o) => {
        const n = o.includes(id) ? o.filter((x) => x !== id) : [...o, id];
        try { localStorage.setItem(chaveColunas(orgId), JSON.stringify(n)); } catch { /* sem armazenamento */ }
        return n;
    });
    const visiveis = colunas.filter((c) => !ocultas.includes(c.id));
    const [ordem, setOrdem] = useState(null); // { id, asc }
    const linhas = useMemo(() => {
        if (!ordem) return casos;
        const col = colunas.find((c) => c.id === ordem.id);
        if (!col) return casos;
        const v = (c) => { const x = col.valor(c); return x === '' || x === null || x === undefined ? null : x; };
        return [...casos].sort((a, b) => {
            const x = v(a); const y = v(b);
            if (x === null) return y === null ? 0 : 1;
            if (y === null) return -1;
            const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
            return ordem.asc ? r : -r;
        });
    }, [casos, ordem, colunas]);
    const [ate, setAte] = useState(LINHAS_POR_VEZ);
    const antecipar = usePrefetchProcesso(orgId);
    const ordenar = (id) => setOrdem((o) => (o?.id === id ? (o.asc ? { id, asc: false } : null) : { id, asc: true }));
    const exportar = (fmt) => {
        const cols = visiveis.map((c) => ({ label: c.rotulo, value: c.texto || c.valor }));
        const base = `fluxo-recursal-${new Date().toISOString().slice(0, 10)}`;
        if (fmt === 'xlsx') exportRowsToExcel({ rows: linhas, columns: cols, filenameBase: base });
        else exportRowsToPdf({ rows: linhas, columns: cols, filenameBase: base, title: 'Fluxo Recursal' });
    };

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
                <Popover>
                    <PopoverTrigger asChild><Button size="sm" variant="outline" className="gap-1"><Columns3 className="w-4 h-4" aria-hidden /> Colunas</Button></PopoverTrigger>
                    <PopoverContent align="start" className="w-72 max-h-80 overflow-y-auto">
                        <p className="text-sm font-medium mb-2">Mostrar colunas</p>
                        {colunas.map((c) => (
                            <label key={c.id} className="flex items-center gap-2 py-0.5 text-sm">
                                <input type="checkbox" checked={!ocultas.includes(c.id)} disabled={c.id === 'numero'} onChange={() => alternar(c.id)} /> {c.rotulo}
                            </label>
                        ))}
                    </PopoverContent>
                </Popover>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => exportar('xlsx')} disabled={!linhas.length}><FileSpreadsheet className="w-4 h-4" aria-hidden /> Excel</Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => exportar('pdf')} disabled={!linhas.length}><FileText className="w-4 h-4" aria-hidden /> PDF</Button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                        <tr>
                            {selecao?.ativo && (
                                <th scope="col" className="px-3 py-2 w-8">
                                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={selecao.todos} disabled={!selecao.total} onChange={selecao.alternarTodos} aria-label="Selecionar todos os casos que você pode movimentar em bloco" />
                                </th>
                            )}
                            {visiveis.map((c) => (
                                <th key={c.id} scope="col" aria-sort={ordem?.id === c.id ? (ordem.asc ? 'ascending' : 'descending') : 'none'} className="px-3 py-2 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                    <button type="button" onClick={() => ordenar(c.id)} className="inline-flex items-center gap-1 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                        {c.rotulo}
                                        {ordem?.id === c.id && (ordem.asc ? <ArrowUp className="w-3 h-3" aria-hidden /> : <ArrowDown className="w-3 h-3" aria-hidden />)}
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {linhas.slice(0, ate).map((caso) => (
                            <tr key={caso.id} className="border-t border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                                onClick={() => onVer(caso.id)} onKeyDown={(e) => { if (e.key === 'Enter') onVer(caso.id); }} tabIndex={0} aria-label={`Ver ${caso.numero}`} {...antecipar(caso.id)}>
                                {selecao?.ativo && <td className="px-3 py-2 align-top"><MarcarProcesso selecao={selecao} p={caso} /></td>}
                                {visiveis.map((c) => (
                                    <td key={c.id} className="px-3 py-2 align-top text-slate-800 dark:text-slate-100 max-w-[22rem]">
                                        {c.celula ? c.celula(caso) : <span className="line-clamp-2">{(c.texto || c.valor)(caso)}</span>}
                                    </td>
                                ))}
                            </tr>
                        ))}
                        {!linhas.length && (
                            <tr><td colSpan={visiveis.length + (selecao?.ativo ? 1 : 0)} className="px-3 py-8 text-center text-slate-600 dark:text-slate-300">Nenhum caso aqui. Use "Novo caso" ou "Importar", ou limpe os filtros.</td></tr>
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
