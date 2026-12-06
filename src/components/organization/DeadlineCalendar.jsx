// ============================================================================
// DeadlineCalendar — vista de calendário mensal de datas relevantes
// (flag `deadline_calendar`).
// ----------------------------------------------------------------------------
// Mostra, num calendário mensal, os dias em que há entrada, distribuição,
// remessa/devolução de revisão ou arquivamento de Consultas, Expedientes e
// Parcerias (PGEA, assinatura, termo final, aviso de renovação) do órgão, e
// os prazos abertos dos processos eletrônicos (`pe`, resumo de `listar`).
// Clicar num dia lista os itens daquele dia; clicar num item leva à lista
// (Consultas/Expedientes/Parcerias) com o número/PGEA já preenchido na busca,
// ou abre o processo eletrônico. A legenda mostra só o que há no calendário.
// ============================================================================

import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, CalendarDays, Download, X } from 'lucide-react';
import { baixarIcs, gerarIcs } from '@/lib/ics';
import { parseLocalDate } from '@/lib/dateUtils';
import { createPageUrl } from '@/utils';
import { cn } from '@/lib/utils';

const PT_MONTHS_FULL = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const WEEKDAY_LABELS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

const EVENT_FIELDS = [
    { field: 'entry_date', label: 'Entrada', dot: 'bg-slate-400' },
    { field: 'distribution_date', label: 'Distribuição', dot: 'bg-sky-500' },
    { field: 'review_submission_date', label: 'Remessa p/ revisão', dot: 'bg-amber-500' },
    { field: 'review_return_date', label: 'Devolução da revisão', dot: 'bg-emerald-500' },
    { field: 'archived_date', label: 'Arquivamento', dot: 'bg-slate-600' },
];

// Parcerias usam nomes de campos próprios.
const PARCERIA_EVENT_FIELDS = [
    { field: 'signature_date', label: 'Assinatura', dot: 'bg-amber-500' },
    { field: 'end_date', label: 'Termo final', dot: 'bg-rose-500' },
    { field: 'renewal_notice_date', label: 'Aviso de renovação', dot: 'bg-emerald-500' },
];

const PE_DOT = 'bg-indigo-500';
const DIAS_AGENDA = 60;
const dataBr = (k) => k.split('-').reverse().join('/');
const TIPO = { processo: 'Consulta', expediente: 'Expediente', parceria: 'Parceria', pe: 'Processo eletrônico' };

function ItemDoDia({ evt, onClick }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-100 dark:border-slate-800 hover:border-primary/40 hover:bg-primary/5 transition-colors text-left"
        >
            <div className="flex items-center gap-2 min-w-0">
                <span className={cn('w-2 h-2 rounded-full shrink-0', evt.dot)} />
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {evt.number || '(sem número)'}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                    {TIPO[evt.kind] || 'Expediente'}
                </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate min-w-0">{evt.label}</span>
        </button>
    );
}

function dayKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function DeadlineCalendar({ organization, processes = [], expedientes = [], parcerias = [], pe = [], onAbrirPe, peEstado = 'ok', compacto = false }) {
    // compacto: em telas largas o dia deixa de ser quadrado (um mês vazio ocupava a tela toda).
    const celula = compacto ? 'aspect-square sm:aspect-auto sm:h-20' : 'aspect-square';
    const navigate = useNavigate();
    const [cursor, setCursor] = useState(() => {
        const d = new Date();
        d.setDate(1);
        d.setHours(0, 0, 0, 0);
        return d;
    });
    const [selectedDayKey, setSelectedDayKey] = useState(null);
    // Mês (grade) ou Agenda (lista dos próximos 60 dias).
    const [vista, setVista] = useState('mes');

    const eventsByDay = useMemo(() => {
        const map = new Map();
        const addRecord = (record, kind, fields, getNumber) => {
            fields.forEach(({ field, label, dot }) => {
                const raw = record[field];
                if (!raw) return;
                const date = parseLocalDate(raw);
                if (isNaN(date.getTime())) return;
                const key = dayKey(date);
                const list = map.get(key) || [];
                list.push({
                    kind,
                    id: record.id,
                    number: getNumber(record),
                    field,
                    label,
                    dot,
                });
                map.set(key, list);
            });
        };
        processes.forEach((p) => addRecord(p, 'processo', EVENT_FIELDS, (r) => r.process_number));
        expedientes.forEach((e) => addRecord(e, 'expediente', EVENT_FIELDS, (r) => r.expediente_number));
        parcerias.forEach((p) => addRecord(p, 'parceria', PARCERIA_EVENT_FIELDS, (r) => r.pgea));
        // Processo eletrônico: um evento por prazo aberto (servidor antigo: só o próximo vencimento).
        pe.forEach((p) => {
            const prazos = p.prazos_abertos ?? (p.proximo_vencimento && p.status === 'em_tramitacao' ? [{ vence_em: p.proximo_vencimento }] : []);
            prazos.forEach((x) => addRecord({ id: p.id, numero: p.numero, d: x.vence_em }, 'pe',
                [{ field: 'd', label: x.descricao ? `Prazo: ${x.descricao}` : 'Prazo', dot: PE_DOT }], (r) => r.numero));
        });
        return map;
    }, [processes, expedientes, parcerias, pe]);

    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = useMemo(() => {
        const arr = [];
        for (let i = 0; i < firstWeekday; i++) arr.push(null);
        for (let d = 1; d <= daysInMonth; d++) arr.push(new Date(year, month, d));
        return arr;
    }, [firstWeekday, daysInMonth, year, month]);

    // Legenda só com o que aparece no mês da tela (no Painel do PE não há Entrada nem Distribuição).
    const legenda = useMemo(() => {
        const vistos = new Map();
        for (const d of cells) {
            for (const e of (d && eventsByDay.get(dayKey(d))) || []) {
                const label = e.kind === 'pe' ? 'Prazo do processo eletrônico' : e.label;
                if (!vistos.has(label)) vistos.set(label, e.dot);
            }
        }
        return [...vistos.entries()];
    }, [cells, eventsByDay]);

    const todayKey = dayKey(new Date());
    const mesKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const fimAgenda = dayKey(new Date(Date.now() + DIAS_AGENDA * 864e5));
    const diasDaVista = useMemo(() => [...eventsByDay.entries()]
        .filter(([k]) => (vista === 'mes' ? k.startsWith(mesKey) : k >= todayKey && k <= fimAgenda))
        .sort(([a], [b]) => (a < b ? -1 : 1)), [eventsByDay, vista, mesKey, todayKey, fimAgenda]);
    // .ics só com número, tipo e o que vence (nada de partes nem assunto), gerado no navegador.
    const exportarIcs = () => {
        const org = organization?.name ? ` · ${organization.name}` : '';
        const eventos = diasDaVista.flatMap(([dia, lista]) => lista.map((e) => ({
            uid: `${e.kind}-${e.id}-${e.field}-${dia}`, dia,
            titulo: `${e.label}: ${e.number || '(sem número)'}`,
            descricao: `${TIPO[e.kind] || 'Expediente'}${org}`,
        })));
        baixarIcs(gerarIcs(eventos, { nome: `SIGO${org}` }), `sigo-${vista === 'mes' ? mesKey : 'proximos-60-dias'}.ics`);
    };
    const selectedEvents = selectedDayKey ? (eventsByDay.get(selectedDayKey) || []) : [];

    const goToRecord = (evt) => {
        if (!organization?.id) return;
        if (evt.kind === 'pe') {
            if (onAbrirPe) onAbrirPe(evt.id);
            else navigate(`${createPageUrl('ProcessoEletronico')}?org=${organization.id}&p=${encodeURIComponent(evt.id)}`);
        } else if (evt.kind === 'processo') {
            localStorage.setItem('processSearchTerm', evt.number || '');
            navigate(`${createPageUrl('Organization')}?id=${organization.id}&tab=processes`);
        } else if (evt.kind === 'expediente') {
            localStorage.setItem('expedienteSearchTerm', evt.number || '');
            navigate(`${createPageUrl('Organization')}?id=${organization.id}&tab=expedientes`);
        } else if (evt.kind === 'parceria') {
            localStorage.setItem('parceriaSearchTerm', evt.number || '');
            navigate(`${createPageUrl('Organization')}?id=${organization.id}&tab=parcerias`);
        }
    };

    return (
        <div className="space-y-4">
            <Card className="shadow-sm border-slate-200 dark:border-slate-800">
                <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
                    <CardTitle className="text-lg flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
                        <CalendarDays className="w-5 h-5 text-primary" />
                        {vista === 'mes' ? `${PT_MONTHS_FULL[month]} de ${year}` : `Próximos ${DIAS_AGENDA} dias`}
                    </CardTitle>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                        <div role="group" aria-label="Vista" className="flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 mr-1">
                            {[['mes', 'Mês'], ['agenda', 'Agenda']].map(([v, r]) => (
                                <Button key={v} size="sm" variant={vista === v ? 'secondary' : 'ghost'} className="h-7 px-2" aria-pressed={vista === v} onClick={() => { setVista(v); setSelectedDayKey(null); }}>{r}</Button>
                            ))}
                        </div>
                        <Button variant="outline" size="sm" className="h-8 gap-1" onClick={exportarIcs} disabled={!diasDaVista.length}
                            title={vista === 'mes' ? 'Baixar os itens deste mês para o Outlook, Google Agenda ou celular' : `Baixar os itens dos próximos ${DIAS_AGENDA} dias para o Outlook, Google Agenda ou celular`}>
                            <Download className="w-4 h-4" aria-hidden /> .ics
                        </Button>
                        {vista === 'mes' && <>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setCursor(new Date(year, month - 1, 1))}
                            aria-label="Mês anterior"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-8"
                            onClick={() => { const d = new Date(); d.setDate(1); setCursor(d); }}
                        >
                            Hoje
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setCursor(new Date(year, month + 1, 1))}
                            aria-label="Próximo mês"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                        </>}
                    </div>
                </CardHeader>
                <CardContent className="pt-4">
                    {vista === 'agenda' ? (
                        <div className="space-y-4">
                            {!diasDaVista.length && peEstado === 'ok' && <p className="text-sm text-slate-600 dark:text-slate-400">Nada com data nos próximos {DIAS_AGENDA} dias.</p>}
                            {diasDaVista.map(([dia, lista]) => (
                                <section key={dia} aria-label={dataBr(dia)}>
                                    <h3 className={cn('text-sm font-semibold mb-1.5', dia === todayKey ? 'text-primary' : 'text-slate-700 dark:text-slate-200')}>
                                        {dataBr(dia)}{dia === todayKey ? ' (hoje)' : ''}
                                    </h3>
                                    <div className="space-y-1.5">{lista.map((evt, idx) => <ItemDoDia key={`${evt.kind}-${evt.id}-${evt.field}-${idx}`} evt={evt} onClick={() => goToRecord(evt)} />)}</div>
                                </section>
                            ))}
                            {peEstado !== 'ok' && <p role="status" className="text-xs text-slate-600 dark:text-slate-400">{peEstado === 'carregando' ? 'Carregando os prazos dos processos eletrônicos…' : 'Não foi possível carregar os prazos dos processos eletrônicos.'}</p>}
                        </div>
                    ) : (<>
                    <div className="grid grid-cols-7 mb-1">
                        {WEEKDAY_LABELS.map((w, idx) => (
                            <div key={idx} className="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-400 py-1">
                                {w}
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                        {cells.map((date, idx) => {
                            if (!date) return <div key={`empty-${idx}`} className={celula} />;
                            const key = dayKey(date);
                            const dayEvents = eventsByDay.get(key) || [];
                            const isToday = key === todayKey;
                            const isSelected = key === selectedDayKey;
                            const uniqueDots = Array.from(new Set(dayEvents.map((e) => e.dot))).slice(0, 4);
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    aria-label={`${date.getDate()} de ${PT_MONTHS_FULL[month]}${dayEvents.length ? `: ${dayEvents.length} evento(s)` : ''}`}
                                    aria-pressed={isSelected}
                                    onClick={() => setSelectedDayKey(dayEvents.length > 0 ? key : null)}
                                    className={cn(
                                        celula, 'rounded-lg border p-1.5 flex flex-col items-start justify-between text-left transition-colors',
                                        dayEvents.length > 0 ? 'cursor-pointer hover:border-primary/50 hover:bg-primary/5' : 'cursor-default',
                                        isSelected ? 'border-primary bg-primary/5' : 'border-slate-100 dark:border-slate-800',
                                        isToday && !isSelected && 'border-slate-300 dark:border-slate-600'
                                    )}
                                >
                                    <span className={cn(
                                        'text-xs font-semibold',
                                        isToday ? 'text-primary' : 'text-slate-600 dark:text-slate-300'
                                    )}>
                                        {date.getDate()}
                                    </span>
                                    {uniqueDots.length > 0 && (
                                        <div className="flex flex-wrap gap-0.5">
                                            {uniqueDots.map((dot, i) => (
                                                <span key={i} className={cn('w-1.5 h-1.5 rounded-full', dot)} />
                                            ))}
                                        </div>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                        {peEstado === 'carregando' && <p role="status" className="text-xs text-slate-500 dark:text-slate-400">Carregando os prazos dos processos eletrônicos…</p>}
                        {peEstado === 'erro' && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">Não foi possível carregar os prazos dos processos eletrônicos.</p>}
                        {!legenda.length && peEstado === 'ok' && <p className="text-xs text-slate-500 dark:text-slate-400">Nada com data neste mês.</p>}
                        {legenda.map(([label, dot]) => (
                            <div key={label} className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <span className={cn('w-2 h-2 rounded-full', dot)} />
                                {label}
                            </div>
                        ))}
                    </div>
                    </>)}
                </CardContent>
            </Card>

            {vista === 'mes' && selectedDayKey && (
                <Card className="shadow-sm border-slate-200 dark:border-slate-800">
                    <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800">
                        <CardTitle className="text-base font-bold text-slate-800 dark:text-slate-100">
                            {selectedEvents.length} evento(s) em {selectedDayKey.split('-').reverse().join('/')}
                        </CardTitle>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSelectedDayKey(null)} aria-label="Fechar detalhes do dia">
                            <X className="w-4 h-4" />
                        </Button>
                    </CardHeader>
                    <CardContent className="pt-4 space-y-1.5">
                        {selectedEvents.map((evt, idx) => <ItemDoDia key={`${evt.kind}-${evt.id}-${evt.field}-${idx}`} evt={evt} onClick={() => goToRecord(evt)} />)}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
