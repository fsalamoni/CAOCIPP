// Peças dos painéis de início (Meu Início e Início do órgão). As regras de
// cada número e da fila estão em src/lib/inicio.js; aqui só o desenho.
// Documentação: docs/INICIO.md.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertTriangle, CalendarClock, CalendarDays, ChevronRight, Gavel, Handshake, FileText, Search, Siren, PenLine,
    Inbox, Loader2, RefreshCw, CheckCircle2, Star,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MOTIVOS, MODULOS_FILA, filtrarFila, quando, resumoDaFila } from '@/lib/inicio';
import { orgTabUrl } from '@/lib/organizationModules';
import { cn } from '@/lib/utils';

export const ICONE_MODULO = { consultas: Search, expedientes: FileText, parcerias: Handshake, pe: Gavel };

const TOM = {
    vermelho: 'bg-red-50 text-red-800 ring-red-200 dark:bg-red-950/60 dark:text-red-200 dark:ring-red-900',
    ambar: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-900',
    azul: 'bg-sky-50 text-sky-900 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:ring-sky-900',
    neutro: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700',
};
const BORDA = { vermelho: 'border-l-red-500', ambar: 'border-l-amber-500', azul: 'border-l-sky-500', neutro: 'border-l-slate-300 dark:border-l-slate-600' };

const dataBr = (iso) => String(iso || '').split('-').reverse().join('/');
const SEMANA = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const diaDaSemana = (iso) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/** Endereço do item: o processo eletrônico abre direto; os demais abrem a lista do módulo já buscando o número. */
export function linkDoItem(it) {
    if (it.modulo === 'pe') return { to: `/ProcessoEletronico?org=${it.orgId}&p=${encodeURIComponent(it.id)}` };
    const [chave, tab] = { consultas: ['processSearchTerm', 'processes'], expedientes: ['expedienteSearchTerm', 'expedientes'], parcerias: ['parceriaSearchTerm', 'parcerias'] }[it.modulo];
    return {
        to: `/Organization?id=${it.orgId}&tab=${tab}`,
        onClick: () => { try { localStorage.setItem(chave, it.numero === 'Sem número' ? '' : it.numero); } catch { /* sem armazenamento: abre a lista sem busca */ } },
    };
}

export function SeloMotivo({ motivo, className }) {
    const m = MOTIVOS[motivo];
    return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap', TOM[m.tom], className)}>{m.rotulo}</span>;
}

const TILES = [
    { id: 'vencidos', rotulo: 'Prazos vencidos', icone: AlertTriangle, alerta: 'text-red-700 dark:text-red-300', ajuda: 'Prazo já passou' },
    { id: 'vencem7', rotulo: 'Vencem em 7 dias', icone: CalendarClock, alerta: 'text-amber-700 dark:text-amber-300', ajuda: 'De hoje a 7 dias' },
    { id: 'urgentes', rotulo: 'Urgentes', icone: Siren, alerta: 'text-red-700 dark:text-red-300', ajuda: 'Pedido de urgência' },
    { id: 'decidir', rotulo: 'Esperam sua decisão', icone: PenLine, alerta: 'text-amber-700 dark:text-amber-300', ajuda: 'Assinar, revisar, apreciar, distribuir' },
    { id: 'total', rotulo: 'Na sua mesa', icone: Inbox, alerta: 'text-indigo-700 dark:text-indigo-300', ajuda: 'Tudo o que pede algo seu' },
];

/** Os cinco números do topo. Clicar filtra a fila; clicar de novo mostra tudo. */
export function ResumoDoDia({ itens, hoje, filtro, onFiltro, isLoading }) {
    const r = resumoDaFila(itens, hoje);
    return (
        <div role="group" aria-label="Resumo do seu trabalho" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {TILES.map((t) => {
                const n = r[t.id];
                const ativo = filtro === t.id;
                return (
                    <button
                        key={t.id} type="button" aria-pressed={ativo} onClick={() => onFiltro(ativo ? 'todos' : t.id)}
                        className={cn('text-left rounded-xl border bg-white dark:bg-slate-900 p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                            ativo ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700',
                            t.id === 'total' && 'col-span-2 sm:col-span-1')}
                    >
                        <span className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                            <t.icone className={cn('w-4 h-4 shrink-0', n > 0 ? t.alerta : 'text-slate-400')} aria-hidden /> {t.rotulo}
                        </span>
                        <span className={cn('block mt-1 text-3xl font-bold tabular-nums', n > 0 && t.id !== 'total' ? t.alerta : 'text-slate-900 dark:text-white')}>
                            {isLoading ? <Loader2 className="w-6 h-6 my-1.5 animate-spin text-slate-300" aria-label="Carregando" /> : n}
                        </span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{t.ajuda}</span>
                    </button>
                );
            })}
        </div>
    );
}

const FILTROS = [['todos', 'Tudo'], ['vencidos', 'Vencidos'], ['vencem7', '7 dias'], ['urgentes', 'Urgentes'], ['decidir', 'Decidir'], ['total', 'Na mesa']];

/**
 * Fila única de trabalho. Cada linha diz o que é, de onde é, por que está aqui
 * e o prazo; o número abre o registro.
 */
export function FilaDeTrabalho({ itens, hoje, filtro, onFiltro, mostrarOrgao, isLoading, falhas = [], onRecarregar, vazio, passo = 12 }) {
    const [mostrar, setMostrar] = useState(passo);
    const lista = filtrarFila(itens, filtro, hoje);
    const visiveis = lista.slice(0, mostrar);
    return (
        <section aria-labelledby="fila-titulo" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                    <h2 id="fila-titulo" className="text-base font-semibold text-slate-900 dark:text-white">Sua fila de trabalho</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">Primeiro o que venceu e o urgente, depois o que espera você, depois o resto.</p>
                </div>
                <div role="group" aria-label="Filtrar a fila" className="flex flex-wrap gap-1">
                    {FILTROS.map(([id, rotulo]) => (
                        <button key={id} type="button" aria-pressed={filtro === id} onClick={() => { onFiltro(id); setMostrar(passo); }}
                            className={cn('h-8 px-3 rounded-full text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                                filtro === id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
                            {rotulo}
                        </button>
                    ))}
                </div>
            </header>

            {falhas.length > 0 && (
                <p role="alert" className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                    Não deu para carregar: {falhas.join(', ')}. O resto da fila está certo.
                    {onRecarregar && <Button variant="link" size="sm" className="h-auto p-0 gap-1" onClick={onRecarregar}><RefreshCw className="w-3 h-3" aria-hidden /> Tentar de novo</Button>}
                </p>
            )}

            {isLoading && itens.length === 0 ? (
                <div role="status" className="flex items-center gap-2 px-4 py-10 text-slate-600 dark:text-slate-400"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Reunindo seu trabalho…</div>
            ) : lista.length === 0 ? (
                <div className="px-4 py-10 text-center">
                    <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" aria-hidden />
                    <p className="mt-2 font-medium text-slate-800 dark:text-slate-100">{filtro === 'todos' ? 'Nada esperando por você.' : 'Nada neste filtro.'}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">{filtro === 'todos' ? vazio : 'Escolha "Tudo" para ver a fila inteira.'}</p>
                </div>
            ) : (
                <>
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {visiveis.map((it) => <LinhaFila key={it.chave} it={it} hoje={hoje} mostrarOrgao={mostrarOrgao} />)}
                    </ul>
                    <footer className="flex items-center justify-between gap-2 px-4 py-3 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-400">
                        <span>{visiveis.length} de {lista.length}</span>
                        {lista.length > visiveis.length && <Button variant="outline" size="sm" onClick={() => setMostrar((n) => n + 30)}>Mostrar mais</Button>}
                    </footer>
                </>
            )}
        </section>
    );
}

function LinhaFila({ it, hoje, mostrarOrgao }) {
    const Icone = ICONE_MODULO[it.modulo];
    const m = MOTIVOS[it.motivo];
    const link = linkDoItem(it);
    const vencido = it.prazo && it.prazo < hoje;
    return (
        <li className={cn('relative border-l-4 hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-within:bg-slate-50 dark:focus-within:bg-slate-800/60', BORDA[m.tom])}>
            <div className="grid gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] items-center">
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 min-w-0 text-xs text-slate-500 dark:text-slate-400">
                        <Icone className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span className="whitespace-nowrap">{MODULOS_FILA[it.modulo]}</span>
                        {it.situacao && <><span aria-hidden>·</span><span className="whitespace-nowrap">{it.situacao}</span></>}
                        {mostrarOrgao && it.orgNome && <><span aria-hidden>·</span><span className="truncate" title={it.orgNome}>{it.orgNome}</span></>}
                    </p>
                    <Link {...link} className="block mt-0.5 font-semibold text-slate-900 dark:text-white hover:underline underline-offset-2 focus-visible:outline-none after:absolute after:inset-0 after:content-['']">
                        {it.numero}
                        {it.titulo && <span className="font-normal text-slate-700 dark:text-slate-300"> · {it.titulo}</span>}
                    </Link>
                    {(it.selos.length > 0 || it.assinar?.length > 0) && (
                        <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                            {it.selos.map((s) => <span key={s} className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-700 dark:text-slate-300">{s}</span>)}
                            {it.assinar?.length > 0 && <span className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 text-amber-900 dark:text-amber-100 truncate max-w-xs">Assinar: {it.assinar.join(', ')}</span>}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-col sm:items-end sm:text-right text-sm">
                    <SeloMotivo motivo={it.motivo} />
                    {it.prazo ? (
                        <span className={cn('whitespace-nowrap', vencido ? 'text-red-700 dark:text-red-300 font-semibold' : 'text-slate-800 dark:text-slate-200')}>
                            {it.prazoRotulo ? <span className="sr-only">{it.prazoRotulo}: </span> : null}{dataBr(it.prazo)} <span className="text-xs font-normal">({quando(it.prazo, hoje)})</span>
                        </span>
                    ) : it.desde ? (
                        <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap">desde {dataBr(it.desde)}</span>
                    ) : null}
                </div>
            </div>
        </li>
    );
}

/** Prazos dos próximos 14 dias (e os vencidos), por dia. */
export function Agenda({ grupos, hoje, isLoading, dias = 14 }) {
    return (
        <section aria-labelledby="agenda-titulo" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <h2 id="agenda-titulo" className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><CalendarDays className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden /> Próximos {dias} dias</h2>
            {isLoading && grupos.length === 0 ? (
                <p role="status" className="mt-3 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando prazos…</p>
            ) : grupos.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Nenhum prazo seu nos próximos {dias} dias. Prazos do Processo Eletrônico e avisos das Parcerias aparecem aqui.</p>
            ) : (
                <ol className="mt-3 space-y-3">
                    {grupos.map((g) => (
                        <li key={g.data}>
                            <p className={cn('text-xs font-semibold uppercase tracking-wide', g.data === 'vencidos' ? 'text-red-700 dark:text-red-300' : g.data === hoje ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-500 dark:text-slate-400')}>
                                {g.data === 'vencidos' ? 'Vencidos' : `${diaDaSemana(g.data)} ${dataBr(g.data).slice(0, 5)} · ${quando(g.data, hoje)}`}
                            </p>
                            <ul className="mt-1 space-y-1">
                                {g.itens.map((it) => {
                                    const Icone = ICONE_MODULO[it.modulo];
                                    return (
                                        <li key={it.chave}>
                                            <Link {...linkDoItem(it)} className="group flex items-start gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                                <Icone className="w-3.5 h-3.5 mt-1 shrink-0 text-slate-400" aria-hidden />
                                                <span className="min-w-0">
                                                    <span className="font-medium text-slate-900 dark:text-white group-hover:underline">{it.numero}</span>
                                                    <span className="block text-xs text-slate-600 dark:text-slate-400 truncate">{[it.prazoRotulo, g.data === 'vencidos' ? dataBr(it.prazo) : '', it.orgNome].filter(Boolean).join(' · ')}</span>
                                                </span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}

/** Páginas mais abertas pela pessoa (contadas neste navegador). */
export function Atalhos({ atalhos, mostrarOrgao }) {
    if (!atalhos.length) return null;
    const algumUso = atalhos.some((a) => a.usos > 0);
    return (
        <section aria-labelledby="atalhos-titulo" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <h2 id="atalhos-titulo" className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white"><Star className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden /> {algumUso ? 'Você mais usa' : 'Atalhos'}</h2>
            {!algumUso && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">As páginas que você mais abrir passam a aparecer aqui.</p>}
            <ul className="mt-2 grid gap-1">
                {atalhos.map(({ tab, org }) => {
                    const Icone = tab.icon;
                    return (
                        <li key={`${org.id}|${tab.key}`}>
                            <Link to={orgTabUrl(tab, org.id)} className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                <span className="w-7 h-7 rounded-md bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center shrink-0"><Icone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block font-medium text-slate-800 dark:text-slate-100 truncate">{tab.label}</span>
                                    {mostrarOrgao && <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">{org.name}</span>}
                                </span>
                                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform motion-reduce:transition-none" aria-hidden />
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
