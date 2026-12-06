import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, AlertCircle, RefreshCw, CheckCircle2, Eye, BellRing, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { platformOcorrencias } from '@/services/platformService';

/**
 * Ocorrências da plataforma (super-admin): fatos que pediram atenção, com
 * gravidade, repetições e quem cuidou. Os avisos saem pelo servidor conforme a
 * política (functions-v2/src/platform/ocorrencias.ts); aqui se reconhece,
 * resolve e testa o aviso.
 */

const caixa = 'bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800';
const fmtData = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

const GRAV = {
    critica: { rotulo: 'Crítica', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200 border-red-300 dark:border-red-800' },
    alta: { rotulo: 'Alta', cls: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-800' },
    media: { rotulo: 'Média', cls: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200 border-sky-300 dark:border-sky-800' },
    baixa: { rotulo: 'Baixa', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700' },
};
const CATEGORIA = { custos: 'Custos e uso', rotinas: 'Rotinas', seguranca: 'Segurança', tela: 'Erro de tela', teste: 'Teste' };
const STATUS = { aberta: 'Aberta', reconhecida: 'Em análise', resolvida: 'Resolvida' };
const ORDEM = { critica: 0, alta: 1, media: 2, baixa: 3 };

function Politica() {
    return (
        <details className={`${caixa} p-4 text-sm`}>
            <summary className="cursor-pointer font-medium text-slate-900 dark:text-white rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">Como os avisos funcionam</summary>
            <div className="mt-3 space-y-2 text-slate-700 dark:text-slate-200">
                <p>O aviso sai quando algo acontece, não por horário. Cada fato vira uma ocorrência; o mesmo fato repetido soma na mesma ocorrência enquanto ela não for resolvida.</p>
                <ul className="list-disc pl-5 space-y-1">
                    <li><strong>Crítica:</strong> aviso na hora, no sino e por e-mail; repete a cada 1 hora enquanto continuar acontecendo.</li>
                    <li><strong>Alta:</strong> aviso na hora; repete a cada 24 horas se continuar.</li>
                    <li><strong>Média:</strong> sem aviso isolado. Vira alta se acontecer 10 vezes em 1 hora. Quando 5 médias se juntam sem aviso, sai um aviso único com todas.</li>
                    <li><strong>Baixa:</strong> só fica registrada aqui.</li>
                    <li><strong>Erro de tela:</strong> erro no navegador de alguém que a tela não tratou. Fica baixa até 3 pessoas diferentes terem o mesmo erro; aí vira média e segue as regras acima. Guarda a página, o trecho do código, o navegador e a versão do site, nunca o conteúdo de processos.</li>
                </ul>
                <p>Uma alta que acontece 5 vezes em 1 hora vira crítica. Os custos são lidos por um sensor a cada hora, que só abre ocorrência quando as últimas 24 horas passam da franquia gratuita (média), de 5 vezes ela (alta) ou de 20 vezes (crítica).</p>
            </div>
        </details>
    );
}

function Linha({ o, onAcao, ocupado }) {
    const g = GRAV[o.gravidade] || GRAV.baixa;
    const [resolvendo, setResolvendo] = useState(false);
    const [nota, setNota] = useState('');
    return (
        <li className="p-4 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold ${g.cls}`}>{g.rotulo}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">{CATEGORIA[o.categoria] || o.categoria} · {STATUS[o.status] || o.status}</span>
                    </p>
                    <p className="font-medium text-slate-900 dark:text-white break-words">{o.titulo}</p>
                    {o.detalhe && <p className="text-sm text-slate-600 dark:text-slate-300 break-words">{o.detalhe}</p>}
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {o.contagem > 1 ? `${o.contagem} vezes, de ${fmtData(o.primeira_em)} a ${fmtData(o.ultima_em)}` : fmtData(o.ultima_em)}
                        {o.gravidade_original && o.gravidade_original !== o.gravidade ? ` · subiu de ${GRAV[o.gravidade_original]?.rotulo.toLowerCase()} por repetição` : ''}
                        {o.aviso_em ? ` · avisada em ${fmtData(o.aviso_em)}` : ' · sem aviso enviado'}
                        {o.resolvida_por ? ` · resolvida por ${o.resolvida_por.nome}` : o.reconhecida_por ? ` · em análise com ${o.reconhecida_por.nome}` : ''}
                        {o.nota ? ` · ${o.nota}` : ''}
                    </p>
                </div>
                {o.status !== 'resolvida' && !resolvendo && (
                    <div className="flex gap-2 shrink-0">
                        {o.status === 'aberta' && (
                            <Button variant="outline" size="sm" className="gap-1.5" disabled={ocupado} onClick={() => onAcao('reconhecer', o)}><Eye className="w-4 h-4" aria-hidden />Estou vendo</Button>
                        )}
                        <Button size="sm" className="gap-1.5" disabled={ocupado} onClick={() => setResolvendo(true)}><CheckCircle2 className="w-4 h-4" aria-hidden />Resolvida</Button>
                    </div>
                )}
            </div>
            {resolvendo && (
                <form className="flex flex-wrap items-end gap-2" onSubmit={(ev) => { ev.preventDefault(); onAcao('resolver', o, nota); }}>
                    <div className="flex-1 min-w-[14rem] space-y-1">
                        <Label htmlFor={`nota-${o.id}`}>O que foi feito (opcional)</Label>
                        <Input id={`nota-${o.id}`} value={nota} onChange={(ev) => setNota(ev.target.value)} maxLength={500} autoFocus />
                    </div>
                    <Button type="submit" size="sm" disabled={ocupado}>Confirmar</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setResolvendo(false)}>Cancelar</Button>
                </form>
            )}
        </li>
    );
}

export default function OcorrenciasPanel() {
    const { data, isLoading, error, refetch, isFetching } = useQuery({ queryKey: ['platformOcorrencias'], queryFn: () => platformOcorrencias('listar') });
    const [verResolvidas, setVerResolvidas] = useState(false);
    const [ocupado, setOcupado] = useState(false);

    const lista = useMemo(() => {
        const todas = data?.ocorrencias || [];
        const abertas = todas.filter((o) => o.status !== 'resolvida').sort((a, b) => (ORDEM[a.gravidade] - ORDEM[b.gravidade]) || b.ultima_em.localeCompare(a.ultima_em));
        return { abertas, resolvidas: todas.filter((o) => o.status === 'resolvida') };
    }, [data]);

    const acao = async (action, o, nota) => {
        setOcupado(true);
        try {
            await platformOcorrencias(action, { id: o.id, nota });
            toast.success(action === 'resolver' ? 'Ocorrência resolvida.' : 'Marcada como em análise.');
            refetch();
        } catch (err) {
            toast.error(err?.message || 'Não foi possível salvar.');
        } finally {
            setOcupado(false);
        }
    };

    const testar = async () => {
        setOcupado(true);
        try {
            await platformOcorrencias('testar');
            toast.success('Aviso de teste enviado. Confira o sino e o e-mail.');
            refetch();
        } catch (err) {
            toast.error(err?.message || 'Não foi possível testar.');
        } finally {
            setOcupado(false);
        }
    };

    if (isLoading) return <div role="status" className="flex items-center justify-center py-16 text-slate-500 dark:text-slate-400"><Loader2 className="w-5 h-5 animate-spin mr-2" aria-hidden />Lendo as ocorrências...</div>;
    if (error || !data) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center text-red-700 dark:text-red-400">
                <AlertCircle className="w-6 h-6" aria-hidden />{error?.message || 'Erro ao ler as ocorrências.'}
                <Button variant="outline" size="sm" onClick={() => refetch()}>Tentar de novo</Button>
            </div>
        );
    }

    const criticas = lista.abertas.filter((o) => o.gravidade === 'critica').length;

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-700 dark:text-slate-200" aria-live="polite">
                    {lista.abertas.length
                        ? `${lista.abertas.length} ${lista.abertas.length === 1 ? 'ocorrência pede' : 'ocorrências pedem'} atenção${criticas ? `, ${criticas} crítica${criticas > 1 ? 's' : ''}` : ''}.`
                        : 'Nenhuma ocorrência em aberto.'}
                </p>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={testar} disabled={ocupado} className="gap-1.5"><BellRing className="w-4 h-4" aria-hidden />Enviar aviso de teste</Button>
                    <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1.5"><RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} aria-hidden />Atualizar</Button>
                </div>
            </div>

            <Politica />

            <section aria-labelledby="oc-abertas" className="space-y-2">
                <h3 id="oc-abertas" className="font-semibold text-slate-900 dark:text-white">Em aberto</h3>
                {lista.abertas.length ? (
                    <ol className={`${caixa} divide-y divide-slate-100 dark:divide-slate-800`}>
                        {lista.abertas.map((o) => <Linha key={o.id} o={o} onAcao={acao} ocupado={ocupado} />)}
                    </ol>
                ) : (
                    <div className={`${caixa} p-6 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300`}>
                        <ShieldAlert className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden />
                        Tudo calmo. Quando algo acontecer, a ocorrência aparece aqui e, se for alta ou crítica, chega no sino e por e-mail.
                    </div>
                )}
            </section>

            {lista.resolvidas.length > 0 && (
                <section aria-labelledby="oc-resolvidas" className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <h3 id="oc-resolvidas" className="font-semibold text-slate-900 dark:text-white">Resolvidas ({lista.resolvidas.length})</h3>
                        <Button variant="ghost" size="sm" onClick={() => setVerResolvidas((v) => !v)} aria-expanded={verResolvidas}>{verResolvidas ? 'Esconder' : 'Mostrar'}</Button>
                    </div>
                    {verResolvidas && (
                        <ol className={`${caixa} divide-y divide-slate-100 dark:divide-slate-800`}>
                            {lista.resolvidas.map((o) => <Linha key={o.id} o={o} onAcao={acao} ocupado={ocupado} />)}
                        </ol>
                    )}
                </section>
            )}
        </div>
    );
}
