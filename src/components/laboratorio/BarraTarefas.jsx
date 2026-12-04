import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { toast } from 'sonner';
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, CircleSlash2, Loader2, X } from 'lucide-react';
import { db } from '@/config/firebase';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { labAcervo } from '@/services/laboratorioService';
import { duracao, visiveis } from '@/lib/tarefasIA';

/**
 * Barra de tarefas da IA (docs/LABORATORIO.md, 6.61), inspirada na TaskBar do Lexio: um botão pequeno no canto que se
 * abre numa lista com o andamento de cada análise pedida. Diferente do Lexio, a tarefa roda no servidor e a barra só
 * observa (labTarefas, ao vivo): minimizar, trocar de página ou fechar o navegador não interrompe nada, e ao voltar
 * o andamento está lá. Nada é bloqueado: a barra fica por cima, sem fundo escurecido.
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

function Linha({ t, agindo, agir }) {
    const a = t.a;
    const ativa = a.faltam > 0;
    const Icone = a.situacao === 'andando' ? Loader2 : a.situacao === 'concluida' ? CheckCircle2 : a.situacao === 'cancelada' ? CircleSlash2 : AlertTriangle;
    const cor = a.situacao === 'concluida' ? 'text-emerald-600 dark:text-emerald-400' : a.situacao === 'andando' ? 'text-indigo-600 dark:text-indigo-400' : 'text-amber-600 dark:text-amber-400';
    return (
        <li data-tarefa={t.id} data-situacao={a.situacao} className="space-y-1.5 border-b border-slate-100 px-3 py-2.5 last:border-b-0 dark:border-slate-800">
            <div className="flex items-center gap-2">
                <Icone className={`h-4 w-4 shrink-0 ${cor} ${a.situacao === 'andando' ? 'animate-spin' : ''}`} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900 dark:text-white">{t.nome}</span>
                <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400" title="Tempo desde o pedido">{duracao(a.decorrido)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
                <span className={cor}>{ROTULO[a.situacao]}</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{a.pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.pct} aria-label={`Andamento de ${t.nome}`}>
                <div className={`h-full rounded-full transition-all duration-500 ${a.erros ? 'bg-amber-500' : 'bg-indigo-600 dark:bg-indigo-400'}`} style={{ width: `${a.pct}%` }} />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
                {a.feitos} de {a.total} analisado(s){a.erros ? `, ${a.erros} com erro` : ''}{a.cancelados ? `, ${a.cancelados} cancelado(s)` : ''}
                {ativa && ` · último avanço há ${duracao(a.desde_ultimo)}`}
                {ativa && a.restante !== null && ` · faltam cerca de ${duracao(a.restante)}`}
            </p>
            {a.situacao === 'pausada' && (
                <p data-pausa className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <strong>Motivo:</strong> {t.pausa} Os arquivos continuam na fila; depois do ajuste a análise volta sozinha em até 5 minutos.
                </p>
            )}
            {a.erros > 0 && t.ultimo_erro && a.situacao !== 'pausada' && (
                <p data-ultimo-erro className="rounded bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950 dark:text-red-300"><strong>Último erro:</strong> {t.ultimo_erro}</p>
            )}
            {a.situacao === 'parada' && <p className="text-xs text-amber-700 dark:text-amber-400">A fila anda a cada 5 minutos. Se continuar parada, confira o orçamento e os modelos em Laboratório › IA do acervo.</p>}
            <div className="flex justify-end gap-1">
                {ativa && !t.cancelada_em && (
                    <button type="button" disabled={!!agindo} onClick={() => agir(t, 'tarefa_cancelar')}
                        className="rounded px-2 py-0.5 text-xs text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-400 dark:hover:bg-amber-950">
                        Cancelar o que está na fila
                    </button>
                )}
                <button type="button" disabled={!!agindo} onClick={() => agir(t, 'tarefa_ocultar')}
                    className="rounded px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
                    title={ativa ? 'Some da barra; a análise continua' : 'Tirar da barra'}>
                    <X className="mr-0.5 inline h-3 w-3" aria-hidden />{ativa ? 'Tirar da barra (continua)' : 'Tirar da barra'}
                </button>
            </div>
        </li>
    );
}

export default function BarraTarefas() {
    const { user } = useAuth();
    const uid = user?.uid;
    const [brutas, setBrutas] = useState([]);
    const [aberta, setAberta] = useState(ler);
    const [agora, setAgora] = useState(Date.now());
    const [agindo, setAgindo] = useState(null);

    useEffect(() => {
        if (!uid) { setBrutas([]); return undefined; }
        return onSnapshot(query(collection(db, 'labTarefas'), where('uid', '==', uid), where('oculta', '==', false)),
            (s) => setBrutas(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
            () => setBrutas([]));
    }, [uid]);
    // Relógio para "último avanço há…" e "parada"; só roda com tarefa na tela.
    useEffect(() => {
        if (!brutas.length) return undefined;
        const t = setInterval(() => setAgora(Date.now()), 30_000);
        return () => clearInterval(t);
    }, [brutas.length]);

    const tarefas = useMemo(() => visiveis(brutas, agora), [brutas, agora]);
    if (!tarefas.length) return null;
    const ativas = tarefas.filter((t) => t.a.faltam > 0);
    const travadas = ativas.filter((t) => t.a.situacao === 'parada' || t.a.situacao === 'pausada').length;
    const pct = ativas.length ? Math.round(ativas.reduce((s, t) => s + t.a.prontos, 0) / Math.max(1, ativas.reduce((s, t) => s + t.a.total, 0)) * 100) : 100;
    const alternar = () => { setAberta(!aberta); gravar(!aberta); };
    const agir = async (t, acao) => {
        setAgindo(t.id);
        try {
            const r = await labAcervo(t.organization_id, acao, { id: t.id });
            if (acao === 'tarefa_cancelar') toast.success(`${r.cancelados} arquivo(s) tirados da fila. O que já estava em análise termina.`);
        } catch (e) { toast.error(e?.message || 'Não foi possível'); } finally { setAgindo(null); }
    };

    return (
        <div id="barra-tarefas" className="pointer-events-none fixed bottom-4 left-1/2 z-[45] flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center gap-2">
            {aberta && (
                <section aria-label="Tarefas da IA" className="pointer-events-auto w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                    <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Tarefas da IA</h2>
                        <button type="button" onClick={alternar} aria-label="Minimizar" className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"><ChevronDown className="h-4 w-4" aria-hidden /></button>
                    </header>
                    <p className="border-b border-slate-100 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">Roda no servidor: pode minimizar, trocar de página ou fechar o navegador.</p>
                    <ul className="max-h-[60vh] overflow-y-auto">{tarefas.map((t) => <Linha key={t.id} t={t} agindo={agindo} agir={agir} />)}</ul>
                </section>
            )}
            <button type="button" id="barra-tarefas-botao" onClick={alternar} aria-expanded={aberta}
                className={`pointer-events-auto flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm shadow-lg transition-colors ${ativas.length
                    ? 'border-indigo-700 bg-indigo-600 text-white hover:bg-indigo-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
                {ativas.length ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Activity className="h-4 w-4" aria-hidden />}
                <span>{ativas.length ? `IA: ${ativas.length} tarefa(s) · ${pct}%` : `${tarefas.length} tarefa(s) da IA concluída(s)`}</span>
                {travadas > 0 && <AlertTriangle className="h-4 w-4 text-amber-300" aria-label={`${travadas} sem avanço`} />}
                {aberta ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronUp className="h-4 w-4" aria-hidden />}
            </button>
        </div>
    );
}
