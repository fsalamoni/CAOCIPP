import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Activity, AlertTriangle, ArrowUpRight, Check, CheckCircle2, ChevronDown, ChevronUp, CircleSlash2, Loader2, Maximize2, Minus, X } from 'lucide-react';
import { db } from '@/config/firebase';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labAcervo } from '@/services/laboratorioService';
import { ETAPAS_TAREFA, SITUACAO_ARQUIVO, UNIDADE_TAREFA, destinoDaTarefa, duracao, ehAnalise, etapaDaTarefa, etapasDoArquivo, visiveis } from '@/lib/tarefasIA';
import { Link, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { createPageUrl } from '@/utils';

/**
 * Tarefas da IA (docs/LABORATORIO.md, 6.61 e 6.65), inspirada na TaskBar do Lexio. A tarefa roda no servidor e a tela
 * só observa (labTarefas, ao vivo): minimizar, trocar de página ou fechar o navegador não interrompe nada.
 * Três tamanhos do mesmo acompanhamento: o botão no rodapé (minimizado), a lista da barra e a tarefa ampliada, que
 * mostra cada arquivo e em que etapa está. `AndamentoTarefa` é o cartão usado nos três e nas telas que pedem análise.
 */

const CHAVE = 'sigo.barraTarefas.aberta';
const ler = () => { try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; } };
const gravar = (v) => { try { localStorage.setItem(CHAVE, v ? '1' : '0'); } catch { /* sem armazenamento */ } };

const ROTULO = {
    andando: 'Em andamento',
    parada: 'Sem avanço há mais de 15 min',
    pausada: 'Parada: precisa de ajuste',
    lote: 'No lote do provedor (pode levar até 24 h)',
    concluida: 'Concluída',
    com_erros: 'Concluída com erros',
    cancelada: 'Cancelada',
};

/** Tarefas da pessoa, ao vivo, já com o andamento calculado (`a`). `agora` anda sozinho enquanto há tarefa. */
export function useTarefasIA() {
    const { user } = useAuth();
    const uid = user?.uid;
    const [brutas, setBrutas] = useState([]);
    const [agora, setAgora] = useState(Date.now());
    useEffect(() => {
        if (!uid) { setBrutas([]); return undefined; }
        return onSnapshot(query(collection(db, 'labTarefas'), where('uid', '==', uid), where('oculta', '==', false)),
            (s) => { setBrutas(s.docs.map((d) => ({ id: d.id, ...d.data() }))); setAgora(Date.now()); },
            () => setBrutas([]));
    }, [uid]);
    useEffect(() => {
        if (!brutas.length) return undefined;
        const t = setInterval(() => setAgora(Date.now()), 15_000);
        return () => clearInterval(t);
    }, [brutas.length]);
    return useMemo(() => visiveis(brutas, agora), [brutas, agora]);
}

/** Cancelar o que está na fila e tirar da barra, com o aviso de cada um. */
export function useAcoesTarefa() {
    const [agindo, setAgindo] = useState(null);
    const agir = async (t, acao) => {
        setAgindo(t.id);
        try {
            const r = await labAcervo(t.organization_id, acao, { id: t.id });
            if (acao === 'tarefa_cancelar') toast.success(`${r.cancelados} arquivo(s) tirados da fila. O que já estava em análise termina.`);
        } catch (e) { toast.error(e?.message || 'Não foi possível'); } finally { setAgindo(null); }
    };
    return { agindo, agir };
}

/** Linha de etapas da tarefa: Pedido, Na fila, Analisando, Concluída. */
function Etapas({ t }) {
    const atual = etapaDaTarefa(t, t.a);
    const travada = t.a.situacao === 'pausada' || t.a.situacao === 'parada';
    return (
        <ol className="flex items-center gap-1" aria-label="Etapas da tarefa">
            {ETAPAS_TAREFA.map((nome, i) => {
                const feita = i < atual || (i === 3 && atual === 3);
                const agora = i === atual && atual < 3;
                const cor = feita ? 'bg-emerald-600 text-white' : agora ? (travada ? 'bg-amber-500 text-white' : 'bg-indigo-600 text-white') : 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400';
                return (
                    <li key={nome} className="flex min-w-0 flex-1 items-center gap-1" aria-current={agora ? 'step' : undefined}>
                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${cor}`}>
                            {feita ? <Check className="h-3 w-3" aria-hidden /> : agora && !travada ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : i + 1}
                        </span>
                        <span className={`truncate text-[11px] ${agora ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>{i === 2 && !ehAnalise(t) ? 'Rodando' : nome}</span>
                        {i < 3 && <span className={`h-px flex-1 ${i < atual ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} aria-hidden />}
                    </li>
                );
            })}
        </ol>
    );
}

/**
 * O cartão de andamento de uma tarefa: etapas, barra, contagem, motivo de parada ou do último erro e as ações.
 * `aoAmpliar` mostra o botão que abre a tarefa arquivo por arquivo; `semTirar` esconde "Tirar da barra".
 */
export function AndamentoTarefa({ t, agindo, agir, aoAmpliar, semTirar = false }) {
    const a = t.a;
    const ativa = a.faltam > 0;
    // 6.68: assistente, apoio à decisão e avaliação usam o mesmo cartão; o que muda é a unidade, a etapa atual e o atalho.
    const analise = ehAnalise(t);
    const destino = analise ? null : destinoDaTarefa(t, createPageUrl('Organization'));
    const Icone = a.situacao === 'andando' ? Loader2 : a.situacao === 'concluida' ? CheckCircle2 : a.situacao === 'cancelada' ? CircleSlash2 : AlertTriangle;
    const cor = a.situacao === 'concluida' ? 'text-emerald-600 dark:text-emerald-400' : a.situacao === 'andando' ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-600 dark:text-amber-400';
    return (
        <div data-tarefa={t.id} data-situacao={a.situacao} className="space-y-2">
            <div className="flex items-center gap-2">
                <Icone className={`h-4 w-4 shrink-0 ${cor} ${a.situacao === 'andando' ? 'animate-spin' : ''}`} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 dark:text-white">{t.nome}</span>
                <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400" title="Tempo desde o pedido">{duracao(a.decorrido)}</span>
            </div>
            <Etapas t={t} />
            <div className="flex items-center justify-between gap-2 text-xs">
                <span className={cor}>{ROTULO[a.situacao]}</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{a.pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.pct} aria-label={`Andamento de ${t.nome}`}>
                <div className={`h-full rounded-full transition-all duration-500 ${a.erros ? 'bg-amber-500' : 'bg-indigo-600 dark:bg-indigo-400'}`} style={{ width: `${a.pct}%` }} />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
                {a.feitos} de {a.total} {UNIDADE_TAREFA[t.tipo] || UNIDADE_TAREFA.analise}{a.erros ? `, ${a.erros} com erro` : ''}{a.cancelados ? `, ${a.cancelados} cancelado(s)` : ''}
                {ativa && ` · último avanço há ${duracao(a.desde_ultimo)}`}
                {ativa && a.restante !== null && ` · faltam cerca de ${duracao(a.restante)}`}
            </p>
            {ativa && t.etapa && <p data-etapa className="truncate text-xs font-medium text-slate-800 dark:text-slate-100" title={t.etapa}>Agora: {t.etapa}</p>}
            {a.situacao === 'pausada' && (
                <p data-pausa className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <strong>Motivo:</strong> {t.pausa} Os arquivos continuam na fila; depois do ajuste a análise volta sozinha em até 5 minutos.
                </p>
            )}
            {a.erros > 0 && t.ultimo_erro && a.situacao !== 'pausada' && (
                <p data-ultimo-erro className="rounded bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950 dark:text-red-300"><strong>Último erro:</strong> {t.ultimo_erro}</p>
            )}
            {a.situacao === 'parada' && !analise && <p className="text-xs text-amber-700 dark:text-amber-400">{t.tipo === 'avaliacao' || t.tipo === 'otimizacao' ? 'Com a tela fechada o SIGO retoma sozinho em alguns minutos. Para ir mais rápido, abra a avaliação e clique em Continuar.' : 'Abra a tela de origem para ver o que houve.'}</p>}
            {a.situacao === 'parada' && analise && <p className="text-xs text-amber-700 dark:text-amber-400">A fila anda a cada 5 minutos. Se continuar parada, confira o orçamento e os modelos em Painel Administrativo › Acervo › IA do acervo.</p>}
            <div className="flex flex-wrap justify-end gap-1">
                {destino && (
                    <Link data-abrir to={destino} className="rounded px-2 py-0.5 text-xs text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950">
                        <ArrowUpRight className="mr-0.5 inline h-3 w-3" aria-hidden />{t.abre?.tipo === 'conversa' ? 'Abrir a conversa' : t.abre?.tipo === 'avaliacao' ? 'Abrir a avaliação' : t.abre?.tipo === 'config' ? 'Abrir a configuração' : t.abre?.tipo === 'acervo' ? 'Abrir o acervo' : t.abre?.tipo === 'secao' ? 'Abrir no Painel' : t.abre?.analise ? 'Abrir a análise' : t.abre?.id ? 'Abrir o registro' : 'Abrir o módulo'}
                    </Link>
                )}
                {aoAmpliar && analise && (
                    <button type="button" data-ampliar onClick={() => aoAmpliar(t)} className="rounded px-2 py-0.5 text-xs text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950">
                        <Maximize2 className="mr-0.5 inline h-3 w-3" aria-hidden />Ver arquivo por arquivo
                    </button>
                )}
                {ativa && !t.cancelada_em && analise && (
                    <button type="button" disabled={!!agindo} onClick={() => agir(t, 'tarefa_cancelar')}
                        className="rounded px-2 py-0.5 text-xs text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-400 dark:hover:bg-amber-950">
                        Cancelar o que está na fila
                    </button>
                )}
                {!semTirar && (
                    <button type="button" disabled={!!agindo} onClick={() => agir(t, 'tarefa_ocultar')}
                        className="rounded px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
                        title={ativa ? 'Some da barra; a análise continua' : 'Tirar da barra'}>
                        <X className="mr-0.5 inline h-3 w-3" aria-hidden />{ativa ? 'Tirar da barra (continua)' : 'Tirar da barra'}
                    </button>
                )}
            </div>
        </div>
    );
}

const COR_ETAPA = {
    feito: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    agora: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    erro: 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-300',
    espera: 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400',
    pulado: 'border-dashed border-slate-300 bg-transparent text-slate-400 dark:border-slate-600 dark:text-slate-500',
};
const ICONE_ETAPA = { feito: Check, agora: Loader2, erro: AlertTriangle, espera: null, pulado: Minus };
const NOME_ESTADO = { feito: 'feito', agora: 'agora', erro: 'erro', espera: 'aguardando', pulado: 'não feito' };
const GRUPOS = [['todos', 'Todos'], ['andando', 'Em andamento'], ['prontos', 'Concluídos'], ['erro', 'Com erro']];
const grupoDe = (s) => (s === 'erro' ? 'erro' : s === 'na_fila' || s === 'processando' || s === 'em_lote' ? 'andando' : 'prontos');

/** A tarefa ampliada: o cartão de andamento e cada arquivo com as suas etapas. Fechar só minimiza. */
export function TarefaDetalhe({ t, fechar, agindo, agir }) {
    const [grupo, setGrupo] = useState('todos');
    // Recarrega a cada avanço da tarefa (a chave muda com as contagens) e, com ela ativa, de 10 em 10 s.
    const q = useQuery({
        queryKey: ['lab-tarefa-detalhe', t.id, t.a.feitos, t.a.erros, t.a.cancelados, t.pausa || ''],
        queryFn: () => labAcervo(t.organization_id, 'tarefa_detalhe', { id: t.id }),
        placeholderData: (antes) => antes, refetchInterval: t.a.faltam > 0 ? 10_000 : false, retry: false,
    });
    const itens = q.data?.itens || [];
    const conta = (g) => (g === 'todos' ? itens.length : itens.filter((x) => grupoDe(x.situacao) === g).length);
    const vistos = useMemo(() => (grupo === 'todos' ? itens : itens.filter((x) => grupoDe(x.situacao) === grupo))
        .slice().sort((x, y) => (x.situacao === 'processando' ? -1 : 0) - (y.situacao === 'processando' ? -1 : 0) || x.nome.localeCompare(y.nome, 'pt-BR')), [itens, grupo]);
    return (
        <Dialog open onOpenChange={(v) => !v && fechar()}>
            <DialogContent id="tarefa-detalhe" className="max-h-[90vh] max-w-4xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Tarefa da IA: arquivo por arquivo</DialogTitle>
                    <DialogDescription>Roda no servidor. Pode minimizar esta janela, trocar de página ou fechar o navegador: a tarefa continua e fica no botão do rodapé.</DialogDescription>
                </DialogHeader>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"><AndamentoTarefa t={t} agindo={agindo} agir={agir} semTirar /></div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mostrar">
                    {GRUPOS.map(([g, nome]) => (
                        <button key={g} type="button" aria-pressed={grupo === g} onClick={() => setGrupo(g)}
                            className={`rounded-full border px-2.5 py-0.5 text-xs ${grupo === g ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
                            {nome} <span className="opacity-75">{conta(g)}</span>
                        </button>
                    ))}
                    <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">Etapas: <Check className="inline h-3 w-3 text-emerald-600" aria-hidden /> feito · <Loader2 className="inline h-3 w-3 text-indigo-600" aria-hidden /> agora · <Minus className="inline h-3 w-3" aria-hidden /> não feito</span>
                </div>
                {q.isLoading && <p role="status" className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden />Carregando os arquivos…</p>}
                {q.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{q.error?.message || 'Não foi possível carregar os arquivos da tarefa.'}</p>}
                {q.data && !itens.length && <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhum arquivo ligado a esta tarefa agora (cancelados ou pedidos de novo em outra tarefa saem daqui).</p>}
                {!!vistos.length && (
                    <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-700" aria-label="Arquivos da tarefa">
                        {vistos.map((x) => (
                            <li key={x.id} data-arquivo={x.id} data-situacao={x.situacao} className="space-y-1.5 p-2.5">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span className="min-w-0 break-all font-mono text-xs text-slate-800 dark:text-slate-100">{x.nome}</span>
                                    <span className={`shrink-0 text-xs font-medium ${x.situacao === 'erro' ? 'text-red-700 dark:text-red-400' : x.situacao === 'concluido' ? 'text-emerald-700 dark:text-emerald-400' : 'text-indigo-700 dark:text-indigo-300'}`}>{SITUACAO_ARQUIVO[x.situacao] || x.situacao}</span>
                                </div>
                                <ol className="flex flex-wrap gap-1.5">
                                    {etapasDoArquivo(x).map((e) => {
                                        const I = ICONE_ETAPA[e.estado];
                                        return (
                                            <li key={e.k} title={e.detalhe || NOME_ESTADO[e.estado]} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${COR_ETAPA[e.estado]}`}>
                                                {I && <I className={`h-3 w-3 ${e.estado === 'agora' ? 'animate-spin' : ''}`} aria-hidden />}
                                                {e.nome}<span className="sr-only">: {NOME_ESTADO[e.estado]}</span>
                                                {e.detalhe && <span className="opacity-75">({e.detalhe})</span>}
                                            </li>
                                        );
                                    })}
                                </ol>
                                {(x.erro || (x.motivo && x.situacao !== 'concluido')) && <p className={`text-xs ${x.erro ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>{x.erro || x.motivo}</p>}
                            </li>
                        ))}
                    </ul>
                )}
                {q.data?.limitado && <p className="text-xs text-slate-500 dark:text-slate-400">Mostrando os 300 primeiros arquivos da tarefa.</p>}
                <DialogFooter><Button variant="outline" onClick={fechar}><ChevronDown className="mr-1 h-4 w-4" aria-hidden />Minimizar (continua na barra)</Button></DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Lugar do botão: a barra do topo (`data-slot-tarefas`, ao lado do sino), que não cobre o conteúdo (antes, no rodapé,
 * tapava a caixa de pergunta do assistente). Sem barra do topo visível (login, termos), fica no rodapé.
 */
function useSlotTarefas(ativo) {
    const { pathname } = useLocation();
    const [slot, setSlot] = useState(null);
    useEffect(() => {
        if (!ativo) return undefined;
        const achar = () => setSlot([...document.querySelectorAll('[data-slot-tarefas]')].find((s) => s.parentElement?.offsetParent) || null);
        achar();
        const t = setTimeout(achar, 500);
        window.addEventListener('resize', achar);
        return () => { clearTimeout(t); window.removeEventListener('resize', achar); };
    }, [ativo, pathname]);
    return slot;
}

export default function BarraTarefas() {
    const tarefas = useTarefasIA();
    const { agindo, agir } = useAcoesTarefa();
    const [aberta, setAberta] = useState(ler);
    const [ampliada, setAmpliada] = useState(null);
    const slot = useSlotTarefas(tarefas.length > 0);
    if (!tarefas.length) return null;
    const ativas = tarefas.filter((t) => t.a.faltam > 0);
    const travadas = ativas.filter((t) => t.a.situacao === 'parada' || t.a.situacao === 'pausada').length;
    const pct = ativas.length ? Math.round(ativas.reduce((s, t) => s + t.a.prontos, 0) / Math.max(1, ativas.reduce((s, t) => s + t.a.total, 0)) * 100) : 100;
    const alternar = () => { setAberta(!aberta); gravar(!aberta); };
    const detalhe = ampliada && tarefas.find((t) => t.id === ampliada);

    const botao = (
        <button type="button" id="barra-tarefas-botao" onClick={alternar} aria-expanded={aberta} aria-controls="barra-tarefas"
            title={ativas.length ? 'Tarefas da IA em andamento' : 'Tarefas da IA'}
            className={`pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-full border text-sm transition-colors ${slot ? 'px-2.5 py-1' : 'px-3 py-1.5 shadow-lg'} ${ativas.length
                ? 'border-indigo-700 bg-indigo-600 text-white hover:bg-indigo-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
            {ativas.length ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Activity className="h-4 w-4" aria-hidden />}
            {/* Na barra do topo o texto é curto; o completo fica para leitor de tela. */}
            <span className={slot ? 'sr-only' : ''}>{ativas.length ? `IA: ${ativas.length} tarefa(s) · ${pct}%` : `${tarefas.length} tarefa(s) da IA concluída(s)`}</span>
            {slot && <span aria-hidden className="whitespace-nowrap">{ativas.length ? `IA ${pct}%` : `IA ${tarefas.length}`}</span>}
            {travadas > 0 && <AlertTriangle className="h-4 w-4 text-amber-300" aria-label={`${travadas} sem avanço`} />}
            {aberta ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
        </button>
    );

    return (
        <>
            {slot && createPortal(botao, slot)}
            <div id="barra-tarefas" className={`pointer-events-none fixed z-[45] flex w-[min(26rem,calc(100vw-2rem))] flex-col gap-2 ${slot
                ? 'right-4 top-[4.5rem] items-end'
                : 'bottom-4 left-1/2 -translate-x-1/2 items-center'}`}>
                {aberta && (
                    <section aria-label="Tarefas da IA" className="pointer-events-auto w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                        <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Tarefas da IA</h2>
                            <button type="button" onClick={alternar} aria-label="Minimizar" className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"><ChevronDown className="h-4 w-4" aria-hidden /></button>
                        </header>
                        <p className="border-b border-slate-100 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">Roda no servidor: pode minimizar, trocar de página ou fechar o navegador.</p>
                        <ul className="max-h-[60vh] overflow-y-auto">
                            {tarefas.map((t) => (
                                <li key={t.id} className="border-b border-slate-100 px-3 py-2.5 last:border-b-0 dark:border-slate-800">
                                    <AndamentoTarefa t={t} agindo={agindo} agir={agir} aoAmpliar={(x) => setAmpliada(x.id)} />
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                {!slot && botao}
            </div>
            {detalhe && <TarefaDetalhe t={detalhe} fechar={() => setAmpliada(null)} agindo={agindo} agir={agir} />}
        </>
    );
}
