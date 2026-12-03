import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertTriangle, Check, Loader2, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { labConversa } from '@/services/laboratorioService';

// Laboratório, etapa 11 (docs/LABORATORIO.md, seção 6.14): cartões das ações que o
// assistente preparou num turno. A pessoa aprova, recusa ou desfaz; o servidor
// executa pela mesma função do botão da tela, com a identidade dela.

const PRAZO_DESFAZER_MS = 24 * 60 * 60 * 1000;
const SITUACAO = {
    pendente: 'Aguardando sua aprovação', executando: 'Executando…', executada: 'Feito', parcial: 'Feito em parte',
    recusada: 'Recusada', erro: 'Não foi feito', simulada: 'Simulação: nada foi executado',
};
const ITEM = { pendente: '', invalido: 'fica de fora', feito: 'feito', erro: 'erro', recusado: 'recusado', desfeito: 'desfeito' };
const COR = {
    executada: 'text-emerald-700 dark:text-emerald-300', parcial: 'text-amber-700 dark:text-amber-300', erro: 'text-red-700 dark:text-red-300',
    recusada: 'text-slate-500 dark:text-slate-400', pendente: 'text-indigo-700 dark:text-indigo-300', executando: 'text-indigo-700 dark:text-indigo-300',
};
const desfazivel = (it) => it.situacao === 'feito' && !!it.desfazer && it.feito_em && Date.now() - Date.parse(it.feito_em) <= PRAZO_DESFAZER_MS;

function Proposta({ p, ocupado, decidir, desfazer, confirmado, setConfirmado, sozinha }) {
    const navigate = useNavigate();
    const validos = p.itens.filter((it) => it.situacao !== 'invalido');
    const algumDesfazivel = p.itens.some(desfazivel);
    return (
        <section className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60" aria-label={`Ação: ${p.nome}`} data-proposta={p.id}>
            <div className="flex flex-wrap items-baseline gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{p.nome}</h4>
                <span className={`text-xs font-medium ${COR[p.situacao] || ''}`}>{p.automatica ? 'Feito sozinho' : SITUACAO[p.situacao] || p.situacao}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{validos.length} registro(s)</span>
            </div>
            <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400">
                        <tr><th scope="col" className="py-1 pr-2 font-medium">Registro</th><th scope="col" className="py-1 pr-2 font-medium">O que muda</th><th scope="col" className="py-1 font-medium">Situação</th></tr>
                    </thead>
                    <tbody className="text-slate-800 dark:text-slate-100">
                        {p.itens.map((it, i) => (
                            <tr key={`${it.registro}-${i}`} className="border-t border-slate-200 align-top dark:border-slate-700">
                                <td className="py-1 pr-2">
                                    {it.link ? <button type="button" className="text-left text-indigo-700 underline-offset-2 hover:underline dark:text-indigo-300" onClick={() => navigate(it.link)}>{it.rotulo}</button> : it.rotulo}
                                </td>
                                <td className="py-1 pr-2">
                                    {it.situacao === 'invalido' ? <span className="text-slate-500 dark:text-slate-400">{it.erro}</span> : (
                                        <ul>{it.mudancas.map((m, k) => <li key={k}><span className="font-medium">{m.campo}:</span> {m.antes ? <><s className="text-slate-500 dark:text-slate-400">{m.antes}</s> → </> : null}{m.depois}</li>)}</ul>
                                    )}
                                    {it.texto && (
                                        <details className="mt-1"><summary className="cursor-pointer text-indigo-700 dark:text-indigo-300">Ver o texto da minuta</summary>
                                            <p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">{it.texto}</p>
                                        </details>
                                    )}
                                </td>
                                <td className="py-1">
                                    {ITEM[it.situacao]}{it.situacao === 'erro' && it.erro ? `: ${it.erro}` : ''}
                                    {desfazivel(it) && p.itens.filter(desfazivel).length > 1 && (
                                        <Button size="sm" variant="ghost" className="ml-1 h-6 px-1.5 text-xs" disabled={!!ocupado} onClick={() => desfazer(p, i)}>Desfazer</Button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {p.situacao === 'pendente' && p.irreversivel && (
                <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" role="note">
                    <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Ação irreversível</p>
                    <p>Vai aos autos ou tira o processo da unidade e não pode ser desfeita pelo assistente.</p>
                    {sozinha && (
                        <label className="mt-1 flex items-center gap-2"><Checkbox checked={confirmado} onCheckedChange={(v) => setConfirmado(v === true)} aria-label="Confirmo esta ação irreversível" /> Confirmo esta ação</label>
                    )}
                </div>
            )}
            {sozinha && p.situacao === 'pendente' && (
                <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" className="gap-1.5" disabled={!!ocupado || (p.irreversivel && !confirmado)} onClick={() => decidir('acao_executar', [p.id])}>
                        {ocupado === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />} Aprovar e fazer
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" disabled={!!ocupado} onClick={() => decidir('acao_recusar', [p.id])}><X className="h-3.5 w-3.5" aria-hidden /> Recusar</Button>
                </div>
            )}
            {algumDesfazivel && (
                <Button size="sm" variant="outline" className="mt-2 gap-1.5" disabled={!!ocupado} onClick={() => desfazer(p, null)}>
                    <Undo2 className="h-3.5 w-3.5" aria-hidden /> Desfazer{p.itens.filter(desfazivel).length > 1 ? ' tudo' : ''} (até 24 horas)
                </Button>
            )}
        </section>
    );
}

/** Propostas do turno. No modo Planejar, com mais de uma pendente, o plano é aprovado inteiro. */
export default function Propostas({ orgId, conversa, turno }) {
    const [ocupado, setOcupado] = useState('');
    const [confirmados, setConfirmados] = useState({});
    const lista = turno.propostas || [];
    const pendentes = lista.filter((p) => p.situacao === 'pendente');
    const plano = turno.modo === 'planejar' && pendentes.length > 1;
    const irrevNoPlano = pendentes.some((p) => p.irreversivel);
    const decidir = async (acao, ids) => {
        setOcupado(ids.length > 1 ? 'plano' : ids[0]);
        try {
            const r = await labConversa(orgId, acao, { conversa, turno: turno.id, propostas: ids, confirmo: ids.every((id) => !lista.find((p) => p.id === id)?.irreversivel || confirmados[plano ? 'plano' : id]) });
            if (acao === 'acao_recusar') toast.success('Recusada. Nada foi feito.');
            else {
                const erros = (r.resultado || []).flatMap((x) => x.erros);
                if (erros.length) toast.error(`Parte não foi feita: ${erros.slice(0, 3).join('; ')}`);
                else toast.success('Feito. O histórico do módulo registra "pelo assistente".');
            }
        } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); } finally { setOcupado(''); }
    };
    const desfazer = async (p, item) => {
        setOcupado(p.id);
        try {
            const r = await labConversa(orgId, 'acao_desfazer', { conversa, turno: turno.id, proposta: p.id, ...(item !== null ? { item } : {}) });
            if (r.erros?.length) toast.error(`Desfeito em parte: ${r.erros.slice(0, 3).join('; ')}`);
            else toast.success('Desfeito.');
        } catch (err) { toast.error(err?.message || 'Não foi possível desfazer.'); } finally { setOcupado(''); }
    };
    if (!lista.length) return null;
    return (
        <div className="mt-3 space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{plano ? 'Plano de ações' : 'Ações nos módulos'}</p>
            {lista.map((p) => (
                <Proposta key={p.id} p={p} ocupado={ocupado} decidir={decidir} desfazer={desfazer} sozinha={!plano}
                    confirmado={!!confirmados[p.id]} setConfirmado={(v) => setConfirmados((c) => ({ ...c, [p.id]: v }))} />
            ))}
            {plano && (
                <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-2 dark:border-indigo-800 dark:bg-indigo-950">
                    <p className="text-sm text-slate-800 dark:text-slate-100">{pendentes.length} ações neste plano. Revise e diga se pode seguir.</p>
                    {irrevNoPlano && (
                        <label className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-100">
                            <Checkbox checked={!!confirmados.plano} onCheckedChange={(v) => setConfirmados((c) => ({ ...c, plano: v === true }))} aria-label="Confirmo as ações irreversíveis do plano" /> Confirmo as ações irreversíveis do plano
                        </label>
                    )}
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" className="gap-1.5" disabled={!!ocupado || (irrevNoPlano && !confirmados.plano)} onClick={() => decidir('acao_executar', pendentes.map((p) => p.id))}>
                            {ocupado === 'plano' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />} Pode seguir
                        </Button>
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => decidir('acao_recusar', pendentes.map((p) => p.id))}>Recusar o plano</Button>
                    </div>
                </div>
            )}
        </div>
    );
}
