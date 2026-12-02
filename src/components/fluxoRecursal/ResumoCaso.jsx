import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Cpu, FileText, Loader2, Stamp } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { secDocumento, secProcesso } from '@/services/secretariaService';
import { unidadeComOrgao } from '@/lib/orgaos';
import ErroQuery from '@/components/secretaria/ErroQuery';
import LeitorAutos from '@/components/secretaria/LeitorAutos';
import { DadosCampos } from '@/components/secretaria/CamposProcesso';
import { POLOS, STATUS_ROTULO, SeloUrgente, dataHora } from '@/components/secretaria/comum';
import { SeloPrazo } from './comum';

const ULTIMOS_EVENTOS = 8;

/**
 * Visualização rápida do caso, na lateral: dados principais, documentos dos
 * autos e os últimos eventos, sem sair do painel ou da planilha. Lê com a
 * mesma consulta da tela do caso (`obter`), que já fica no cache para
 * "Abrir o caso". Só leitura: agir no caso é na tela dele.
 */
export default function ResumoCaso({ orgId, procId, cfg, caso, estado, onFechar, onAbrir }) {
    const q = useQuery({
        queryKey: ['sec-proc', orgId, procId],
        queryFn: () => secProcesso(orgId, 'obter', { id: procId }),
        enabled: !!procId,
        staleTime: 15000,
    });
    const [leitura, setLeitura] = useState(null);
    const p = q.data?.processo;
    const nomeUnidade = (id) => unidadeComOrgao(estado, id, id);
    const responsavel = p?.responsavel_uid ? estado.membros.find((m) => m.uid === p.responsavel_uid)?.nome || 'Responsável' : null;
    const autos = (q.data?.documentos || []).filter((d) => d.status === 'juntado');
    const minutas = (q.data?.documentos || []).filter((d) => d.status === 'minuta').length;
    const eventos = (q.data?.movimentos || []).filter((m) => m.dados?.oculto !== true);
    const ultimos = eventos.slice(-ULTIMOS_EVENTOS).reverse();
    const partes = (p?.partes || []).filter((x) => !x.retirada);
    const numero = p?.numero || caso?.numero || '';

    return (
        <Sheet open={!!procId} onOpenChange={(v) => { if (!v) onFechar(); }}>
            <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto p-0">
                <SheetHeader className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900 dark:to-slate-950 text-left">
                    <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
                        <div className="min-w-0 space-y-1">
                            <SheetTitle className="font-mono text-lg font-bold text-slate-900 dark:text-white break-all">{numero}</SheetTitle>
                            <SheetDescription className="text-sm text-slate-600 dark:text-slate-300">
                                {[p?.tipo_nome || null, p ? STATUS_ROTULO[p.status] : null].filter(Boolean).join(' · ') || 'Visualização rápida do caso'}
                            </SheetDescription>
                        </div>
                        <Button className="gap-2 shrink-0" onClick={() => onAbrir(procId)}>Abrir o caso <ArrowRight className="w-4 h-4" aria-hidden /></Button>
                    </div>
                    {p && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {p.urgente && <SeloUrgente motivo={p.urgencia?.motivo} />}
                            {caso && <SeloPrazo cfg={cfg} caso={caso} />}
                        </div>
                    )}
                </SheetHeader>

                <div className="px-6 py-5 space-y-6">
                    {q.isLoading && <p role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando o caso…</p>}
                    {q.error && <ErroQuery q={q} />}
                    {p && (
                        <>
                            <Secao titulo="Principais informações">
                                <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                                    <Item rotulo="Fase">{p.fase_nome}</Item>
                                    <Item rotulo="Com">{nomeUnidade(p.unidade_atual)}</Item>
                                    <Item rotulo="Responsável">{responsavel || 'Sem responsável'}</Item>
                                    <Item rotulo="Autuado em">{dataHora(p.autuado_em)}</Item>
                                    {p.assunto && <Item rotulo="Assunto" largo>{p.assunto}</Item>}
                                </dl>
                                <DadosCampos campos={p.campos} className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 text-sm" />
                                {partes.length > 0 && (
                                    <ul className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 text-sm">
                                        {partes.map((x, i) => (
                                            <li key={i}><span className="text-slate-600 dark:text-slate-400">{p.nomes_polos?.[x.polo] || POLOS[x.polo] || x.polo}:</span> {x.nome}</li>
                                        ))}
                                    </ul>
                                )}
                            </Secao>

                            <Secao titulo={`Documentos nos autos (${autos.length})`}>
                                {autos.length === 0
                                    ? <p className="text-sm text-slate-600 dark:text-slate-400">Nenhum documento juntado ainda.</p>
                                    : (
                                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {autos.map((d) => (
                                                <li key={d.id}>
                                                    <button type="button" onClick={() => setLeitura(d.id)} className="w-full flex items-start gap-2 py-2 text-left text-sm rounded hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                                        <FileText className="w-4 h-4 mt-0.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden />
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block font-medium text-slate-900 dark:text-slate-100 break-words">{d.titulo}</span>
                                                            <span className="block text-xs text-slate-600 dark:text-slate-400">{[dataHora(d.juntado_em || d.criado_em), d.autor_nome].filter(Boolean).join(' · ')}</span>
                                                        </span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                {minutas > 0 && <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{minutas === 1 ? '1 minuta' : `${minutas} minutas`} da sua unidade, na tela do caso.</p>}
                            </Secao>

                            <Secao titulo="Timeline">
                                {ultimos.length === 0
                                    ? <p className="text-sm text-slate-600 dark:text-slate-400">Sem eventos.</p>
                                    : (
                                        <ol className="space-y-0">
                                            {ultimos.map((m, i) => {
                                                const I = m.origem !== 'usuario' ? Cpu : m.documento_id ? FileText : Stamp;
                                                return (
                                                    <li key={m.seq} className="flex gap-3">
                                                        <div className="flex flex-col items-center">
                                                            <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-100"><I className="w-3.5 h-3.5" aria-hidden /></span>
                                                            {i < ultimos.length - 1 && <span className="w-0.5 flex-1 min-h-4 bg-indigo-100 dark:bg-indigo-900" aria-hidden />}
                                                        </div>
                                                        <div className="pb-4 min-w-0">
                                                            <p className={`text-sm font-medium text-slate-800 dark:text-slate-200 ${m.sem_efeito || m.desentranhado ? 'line-through decoration-slate-400' : ''}`}>
                                                                {m.numero != null && <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-1">{m.numero}</span>}{m.titulo}
                                                            </p>
                                                            {m.descricao && <p className="text-sm text-slate-700 dark:text-slate-300 line-clamp-2 break-words">{m.descricao}</p>}
                                                            <p className="text-xs text-slate-600 dark:text-slate-400">{[dataHora(m.em), m.autor_nome, m.unidade_id ? nomeUnidade(m.unidade_id) : ''].filter(Boolean).join(' · ')}</p>
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                        </ol>
                                    )}
                                {eventos.length > ULTIMOS_EVENTOS && (
                                    <Button variant="link" className="px-0" onClick={() => onAbrir(procId)}>Ver os {eventos.length} eventos no caso</Button>
                                )}
                            </Secao>
                        </>
                    )}
                </div>
                {p && (
                    <LeitorAutos documentos={autos} abertoId={leitura} onFechar={() => setLeitura(null)} titulo={`Processo ${p.numero}`} chaveLido={`autos-lidos-${procId}`}
                        carregar={(d) => secDocumento(orgId, procId, 'pdf', { docId: d.id })} />
                )}
            </SheetContent>
        </Sheet>
    );
}

function Secao({ titulo, children }) {
    return (
        <section>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">{titulo}</h3>
            {children}
        </section>
    );
}

function Item({ rotulo, largo = false, children }) {
    return (
        <div className={largo ? 'sm:col-span-2' : ''}>
            <dt className="text-xs text-slate-600 dark:text-slate-400">{rotulo}</dt>
            <dd className="text-slate-900 dark:text-slate-100 break-words">{children || '—'}</dd>
        </div>
    );
}
