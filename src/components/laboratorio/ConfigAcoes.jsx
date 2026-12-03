import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConversa } from '@/services/laboratorioService';

/**
 * Painel Administrativo › Laboratório › Ações do assistente (etapa 11, D5).
 * Por ação: ligada, se pode rodar no modo automático e quem pode comandá-la
 * (pessoas ou unidades de lotação). Tudo começa desligado e sem ninguém.
 */
export function ConfigAcoes({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const q = useQuery({ queryKey: ['lab-acoes', orgId], queryFn: () => labConversa(orgId, 'acoes_obter'), retry: false });
    const [itens, setItens] = useState(null);
    const [mudou, setMudou] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const [busca, setBusca] = useState({});
    useEffect(() => { if (q.data) { setItens(q.data.itens); setMudou(false); } }, [q.data]);
    const porModulo = useMemo(() => {
        const m = new Map();
        for (const a of q.data?.catalogo || []) { if (!m.has(a.modulo_nome)) m.set(a.modulo_nome, []); m.get(a.modulo_nome).push(a); }
        return [...m.entries()];
    }, [q.data]);

    if (q.isLoading || (!itens && !q.isError)) return <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
    if (q.isError) return <ErroQuery q={q} />;
    const { membros, unidades } = q.data;
    const mudar = (id, patch) => { setItens((x) => ({ ...x, [id]: { ...x[id], ...patch } })); setMudou(true); };
    const alternar = (id, campo, valor) => {
        const atual = itens[id][campo];
        mudar(id, { [campo]: atual.includes(valor) ? atual.filter((v) => v !== valor) : [...atual, valor] });
    };
    const salvar = async () => {
        setSalvando(true);
        try {
            await labConversa(orgId, 'acoes_salvar', { itens });
            toast.success('Ações do assistente salvas.');
            qc.invalidateQueries({ queryKey: ['lab-acoes', orgId] });
            qc.invalidateQueries({ queryKey: ['lab-assist-estado', orgId] });
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };
    const ligadasSemNinguem = Object.entries(itens).filter(([, c]) => c.ligada && !c.pessoas.length && !c.unidades.length).length;

    return (
        <div className="space-y-4">
            <Alert><AlertDescription>
                O assistente só age quando as três chaves estão abertas: a ação está ligada aqui, a pessoa está marcada (por nome ou pela unidade de lotação)
                e ela já pode fazer aquilo pela tela. Ter acesso ao Laboratório não dá direito de agir, nem a quem criou o órgão. Cada ato fica no histórico do
                módulo como "Fulano (pelo assistente)". Assinar, votar, dar lance e aprovar minuta nunca são feitos pelo assistente.
            </AlertDescription></Alert>
            <div className="flex flex-wrap items-center gap-2">
                <Button id="acoes-salvar" onClick={salvar} disabled={salvando || !mudou} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                {mudou && <span className="text-sm text-amber-700 dark:text-amber-300" role="status">Há mudanças não salvas.</span>}
                {ligadasSemNinguem > 0 && <span className="text-sm text-slate-600 dark:text-slate-300">{ligadasSemNinguem} ação(ões) ligada(s) sem ninguém marcado: ninguém pode comandá-las ainda.</span>}
            </div>
            {porModulo.map(([modulo, acoes]) => (
                <fieldset key={modulo} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                    <legend className="px-1 text-sm font-semibold text-slate-900 dark:text-white">{modulo}{acoes[0].desligado ? ' (módulo desligado no órgão)' : ''}</legend>
                    {acoes.map((a) => {
                        const c = itens[a.id];
                        const filtro = (busca[a.id] || '').trim().toLowerCase();
                        const pessoas = membros.filter((m) => c.pessoas.includes(m.uid) || (filtro && m.nome.toLowerCase().includes(filtro))).slice(0, 30);
                        return (
                            <div key={a.id} className="rounded-md border border-slate-200 p-3 dark:border-slate-700" data-acao={a.id}>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                    <label className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                                        <Checkbox id={`acao-${a.id}`} checked={c.ligada} onCheckedChange={(v) => mudar(a.id, { ligada: v === true })} /> {a.nome}
                                    </label>
                                    {a.irreversivel ? (
                                        <span className="flex items-center gap-1 text-xs text-amber-800 dark:text-amber-200"><AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Irreversível: sempre pede confirmação expressa</span>
                                    ) : (
                                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                                            <Checkbox checked={c.automatico} disabled={!c.ligada} onCheckedChange={(v) => mudar(a.id, { automatico: v === true })} aria-label={`${a.nome}: permitir no modo automático`} /> Permitir no modo automático
                                        </label>
                                    )}
                                    {a.reversivel && <span className="text-xs text-slate-500 dark:text-slate-400">Pode ser desfeita por 24 horas</span>}
                                </div>
                                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.descricao.charAt(0).toUpperCase() + a.descricao.slice(1)}.{a.lote ? ' Aceita vários registros de uma vez, com prévia em tabela.' : ''}</p>
                                {c.ligada && (
                                    <div className="mt-2 grid gap-3 md:grid-cols-2">
                                        <div>
                                            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Unidades (quem está lotado nelas)</p>
                                            {!unidades.length && <p className="text-xs text-slate-500 dark:text-slate-400">O órgão não tem unidades cadastradas.</p>}
                                            <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                                                {unidades.map((u) => (
                                                    <li key={u.id}><label className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-100">
                                                        <Checkbox checked={c.unidades.includes(u.id)} onCheckedChange={() => alternar(a.id, 'unidades', u.id)} aria-label={`${a.nome}: unidade ${u.nome}`} /> {u.nome}
                                                    </label></li>
                                                ))}
                                            </ul>
                                        </div>
                                        <div>
                                            <label htmlFor={`acao-busca-${a.id}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Pessoas</label>
                                            <Input id={`acao-busca-${a.id}`} className="mt-1 h-8 text-xs" placeholder="Buscar pelo nome para marcar" value={busca[a.id] || ''} onChange={(ev) => setBusca((b) => ({ ...b, [a.id]: ev.target.value }))} />
                                            <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                                                {pessoas.map((m) => (
                                                    <li key={m.uid}><label className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-100">
                                                        <Checkbox checked={c.pessoas.includes(m.uid)} onCheckedChange={() => alternar(a.id, 'pessoas', m.uid)} aria-label={`${a.nome}: ${m.nome}`} /> {m.nome}
                                                    </label></li>
                                                ))}
                                                {!pessoas.length && <li className="text-xs text-slate-500 dark:text-slate-400">{filtro ? 'Ninguém com esse nome.' : 'Ninguém marcado. Busque pelo nome.'}</li>}
                                            </ul>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </fieldset>
            ))}
        </div>
    );
}
