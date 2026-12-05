import React, { Suspense, lazy, useMemo, useState } from 'react';
const MalaDireta = lazy(() => import('@/components/secretaria/MalaDireta'));
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { secProcesso } from '@/services/secretariaService';
import { ACOES_EM_BLOCO, BLOCO, MAX_SELECAO, emPartes, membrosComuns, podeSelecionar } from '@/lib/emBloco';

const sel = 'h-9 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 text-sm';

/** Seleção em bloco de uma lista de processos: quem pode marcar, o que está marcado. */
export function useSelecaoEmBloco(estado, processos) {
    const [ids, setIds] = useState(() => new Set());
    const ativo = !!estado && (estado.isAdmin || (estado.gestorDe || []).length > 0);
    const podeMarcar = (p) => ativo && podeSelecionar(estado, p);
    // Só ficam marcados os que ainda estão na lista (filtro, atualização) e que a pessoa pode mexer.
    const marcados = useMemo(() => (processos || []).filter((p) => ids.has(p.id) && podeMarcar(p)),
        [processos, ids, estado]);
    const marcaveis = useMemo(() => (processos || []).filter(podeMarcar),
        [processos, estado]);
    const alternar = (id) => setIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else if (n.size < MAX_SELECAO) n.add(id); return n; });
    const todos = marcaveis.length > 0 && marcaveis.every((p) => ids.has(p.id));
    const alternarTodos = () => setIds(todos ? new Set() : new Set(marcaveis.slice(0, MAX_SELECAO).map((p) => p.id)));
    /** Marca ou desmarca uma parte da lista (a coluna do painel, o que o filtro mostra). */
    const marcarVarios = (lista, marcar) => setIds((s) => {
        const n = new Set(s);
        for (const p of lista.filter(podeMarcar)) { if (!marcar) n.delete(p.id); else if (n.size < MAX_SELECAO) n.add(p.id); }
        return n;
    });
    return { ativo, podeMarcar, marcados, marcado: (id) => ids.has(id), alternar, todos, alternarTodos, marcarVarios, algum: marcados.length > 0, limpar: () => setIds(new Set()), total: marcaveis.length };
}

/** Caixa de marcar de uma linha ou cartão (não abre o processo ao clicar). */
export function MarcarProcesso({ selecao, p, className = '' }) {
    if (!selecao.ativo || !selecao.podeMarcar(p)) return null;
    return (
        <input type="checkbox" className={`h-4 w-4 shrink-0 accent-indigo-600 ${className}`} checked={selecao.marcado(p.id)}
            onChange={() => selecao.alternar(p.id)} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
            aria-label={`Selecionar ${p.numero}`} />
    );
}

/**
 * Barra das ações em bloco (gestor da unidade ou administração): o mesmo ato, sem dado próprio
 * de cada processo, a todos os marcados. Cada processo passa pelas regras do ato feito um a um
 * no servidor (`secretariaProcesso` `emBloco`); o que não pode fica de fora, com o motivo.
 */
export default function AcoesEmBloco({ orgId, estado, selecao }) {
    const qc = useQueryClient();
    const [acao, setAcao] = useState(null);
    const [dados, setDados] = useState({});
    const [andamento, setAndamento] = useState(null); // { feitos, total, resultados: [] }
    const [mala, setMala] = useState(false);
    const marcados = selecao.marcados;
    const def = ACOES_EM_BLOCO.find((a) => a.id === acao);
    const comuns = useMemo(() => membrosComuns(estado, marcados), [estado, marcados]);
    const unidades = (estado.unidades || []).filter((u) => u.ativa !== false && !u.excluida);
    if (!selecao.ativo || (!selecao.algum && !andamento)) return null;

    const abrir = (id) => { setAcao(id); setDados(ACOES_EM_BLOCO.find((a) => a.id === id).padrao || {}); setAndamento(null); };
    const fechar = () => {
        if (andamento && andamento.feitos < andamento.total) return;
        if (andamento) { selecao.limpar(); qc.invalidateQueries({ queryKey: ['sec-processos', orgId] }); }
        setAcao(null); setAndamento(null);
    };
    const falta = def?.falta?.(dados) || '';
    const executar = async () => {
        const st = { feitos: 0, total: marcados.length, resultados: [] };
        setAndamento({ ...st });
        for (const parte of emPartes(marcados.map((p) => p.id), BLOCO)) {
            try {
                const r = await secProcesso(orgId, 'emBloco', { acao: def.servidor, ids: parte, dados: def.dados(dados) });
                st.resultados.push(...r.resultados);
            } catch (e) {
                st.resultados.push(...parte.map((id) => ({ id, numero: marcados.find((p) => p.id === id)?.numero || id, ok: false, erro: e?.message || 'Não foi possível' })));
            }
            st.feitos += parte.length;
            setAndamento({ ...st, resultados: [...st.resultados] });
        }
    };
    const rodando = andamento && andamento.feitos < andamento.total;
    const ok = andamento?.resultados.filter((r) => r.ok).length || 0;
    const falhas = andamento?.resultados.filter((r) => !r.ok) || [];

    return (
        <>
            {selecao.algum && (
                <div role="toolbar" aria-label="Ações em bloco" className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/80 px-3 py-2 shadow-sm">
                    <span className="text-sm font-medium text-indigo-950 dark:text-indigo-100" aria-live="polite">{marcados.length} {marcados.length === 1 ? 'processo selecionado' : 'processos selecionados'}</span>
                    {ACOES_EM_BLOCO.map((a) => <Button key={a.id} size="sm" variant="outline" className="bg-white dark:bg-slate-900" onClick={() => abrir(a.id)}>{a.rotulo}</Button>)}
                    <Button size="sm" variant="outline" className="bg-white dark:bg-slate-900" onClick={() => setMala(true)}>Documento de modelo</Button>
                    <Button size="sm" variant="ghost" className="gap-1 ml-auto" onClick={selecao.limpar}><X className="w-4 h-4" aria-hidden /> Limpar seleção</Button>
                </div>
            )}
            {mala && <Suspense fallback={null}><MalaDireta orgId={orgId} estado={estado} aberto processos={marcados} onFechar={() => setMala(false)} /></Suspense>}
            <Dialog open={!!def} onOpenChange={(v) => { if (!v) fechar(); }}>
                {def && (
                    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>{def.titulo} · {marcados.length || andamento?.total} {(marcados.length || andamento?.total) === 1 ? 'processo' : 'processos'}</DialogTitle>
                            <DialogDescription>{def.explica}</DialogDescription>
                        </DialogHeader>
                        {!andamento && (
                            <div className="space-y-3 text-sm">
                                {acao === 'atribuir' && (
                                    <label className="block space-y-1"><span className="font-medium">Responsável</span>
                                        <select className={sel} value={dados.responsavel_uid || ''} onChange={(e) => setDados({ responsavel_uid: e.target.value })}>
                                            <option value="">Ninguém (tirar o responsável)</option>
                                            {comuns.map((m) => <option key={m.uid} value={m.uid}>{m.nome}</option>)}
                                        </select>
                                        <span className="block text-xs text-slate-600 dark:text-slate-400">Aparece quem está lotado em todas as unidades dos processos marcados.</span>
                                    </label>
                                )}
                                {acao === 'tramitar' && (
                                    <label className="block space-y-1"><span className="font-medium">Unidade de destino</span>
                                        <select className={sel} value={dados.unidade_destino || ''} onChange={(e) => setDados({ ...dados, unidade_destino: e.target.value })}>
                                            <option value="">Escolha</option>
                                            {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                                        </select>
                                    </label>
                                )}
                                {(acao === 'situacao' || acao === 'urgencia') && (
                                    <label className="block space-y-1"><span className="font-medium">{acao === 'situacao' ? 'Nova situação' : 'Urgência'}</span>
                                        <select className={sel} value={acao === 'situacao' ? dados.status : String(dados.urgente)} onChange={(e) => setDados({ ...dados, ...(acao === 'situacao' ? { status: e.target.value } : { urgente: e.target.value === 'true' }) })}>
                                            {acao === 'situacao'
                                                ? [['sobrestado', 'Sobrestar'], ['arquivado', 'Arquivar'], ['em_tramitacao', 'Reativar']].map(([v, r]) => <option key={v} value={v}>{r}</option>)
                                                : [['true', 'Marcar como urgente'], ['false', 'Retirar a urgência']].map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                                        </select>
                                    </label>
                                )}
                                {def.motivo && (
                                    <label className="block space-y-1"><span className="font-medium">Motivo{def.motivo === 'opcional' ? ' (se o rito pedir)' : ''}</span>
                                        <Textarea rows={3} value={dados.motivo || ''} onChange={(e) => setDados({ ...dados, motivo: e.target.value })} placeholder="Vale para todos os processos marcados e fica registrado em cada um." />
                                    </label>
                                )}
                                {falta && <p className="text-sm text-amber-800 dark:text-amber-200">{falta}</p>}
                            </div>
                        )}
                        {andamento && (
                            <div className="space-y-2" role="status" aria-live="polite">
                                <div className="h-2 rounded bg-slate-200 dark:bg-slate-700 overflow-hidden"><div className="h-full bg-indigo-600" style={{ width: `${Math.round((andamento.feitos / Math.max(andamento.total, 1)) * 100)}%` }} /></div>
                                <p className="text-sm flex items-center gap-2">
                                    {rodando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : falhas.length ? <TriangleAlert className="w-4 h-4 text-amber-600" aria-hidden /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden />}
                                    {andamento.feitos} de {andamento.total} conferidos: {ok} {ok === 1 ? 'feito' : 'feitos'}{falhas.length ? `, ${falhas.length} ficaram de fora` : ''}.
                                </p>
                                {falhas.length > 0 && (
                                    <ul className="max-h-56 overflow-y-auto space-y-1 text-sm">
                                        {falhas.map((f) => <li key={f.id}><span className="font-mono text-xs">{f.numero}</span>: {f.erro}</li>)}
                                    </ul>
                                )}
                                {!rodando && falhas.length > 0 && <p className="text-xs text-slate-600 dark:text-slate-400">Os que ficaram de fora seguem iguais; trate-os um a um na tela do processo.</p>}
                            </div>
                        )}
                        <DialogFooter>
                            <Button variant="outline" onClick={fechar} disabled={!!rodando}>{andamento ? 'Fechar' : 'Cancelar'}</Button>
                            {!andamento && <Button onClick={executar} disabled={!!falta || !marcados.length}>{def.botao} {marcados.length}</Button>}
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>
        </>
    );
}
