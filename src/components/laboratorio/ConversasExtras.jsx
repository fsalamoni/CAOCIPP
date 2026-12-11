import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, RotateCcw, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labConversa } from '@/services/laboratorioService';

/**
 * Etapa 15: lixeira das conversas (restaurar ou apagar de vez) e compartilhamento
 * só de leitura com colegas do órgão (docs/LABORATORIO.md 6.18).
 */
const SEL = 'block w-full rounded-md border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const diasRestantes = (iso, dias) => Math.max(0, Math.ceil((Date.parse(iso) + dias * 86400000 - Date.now()) / 86400000));

export function LixeiraDialog({ orgId, aberto, fechar, aoMudar }) {
    const q = useQuery({ queryKey: ['lab-conversas-lixeira', orgId], queryFn: () => labConversa(orgId, 'lixeira'), enabled: aberto, retry: false });
    const [ocupado, setOcupado] = useState('');
    const [confirmar, setConfirmar] = useState(null);
    const agir = async (action, c, ok) => {
        setOcupado(`${action}:${c.id}`);
        try { await labConversa(orgId, action, { conversa: c.id }); toast.success(ok); setConfirmar(null); await q.refetch(); aoMudar?.(); } catch (err) { toast.error(err?.message || 'Não foi possível concluir.'); } finally { setOcupado(''); }
    };
    const itens = q.data?.conversas || [];
    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Lixeira de conversas</DialogTitle>
                    <DialogDescription>Conversas apagadas ficam aqui por {q.data?.dias || 30} dias e depois somem sozinhas. Só você vê a sua lixeira.</DialogDescription>
                </DialogHeader>
                {q.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                {q.isError && <ErroQuery q={q} />}
                {q.isSuccess && !itens.length && <p className="text-sm text-slate-500 dark:text-slate-400">A lixeira está vazia.</p>}
                {itens.length > 0 && (
                    <ul className="max-h-80 space-y-1 overflow-y-auto" aria-label="Conversas na lixeira">
                        {itens.map((c) => (
                            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 p-2 dark:border-slate-700">
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-slate-900 dark:text-white">{c.titulo}</span>
                                    <span className="block text-xs text-slate-500 dark:text-slate-400">Apagada em {quando(c.lixeira_em)} · some em {diasRestantes(c.lixeira_em, q.data.dias)} dia(s)</span>
                                </span>
                                {confirmar === c.id ? (
                                    <span className="flex items-center gap-1">
                                        <Button size="sm" variant="destructive" disabled={!!ocupado} onClick={() => agir('apagar_de_vez', c, 'Conversa apagada de vez.')}>
                                            {ocupado === `apagar_de_vez:${c.id}` && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />} Confirmar
                                        </Button>
                                        <Button size="sm" variant="ghost" onClick={() => setConfirmar(null)}>Cancelar</Button>
                                    </span>
                                ) : (
                                    <span className="flex items-center gap-1">
                                        <Button size="sm" variant="outline" className="gap-1" disabled={!!ocupado} onClick={() => agir('restaurar', c, 'Conversa restaurada.')}>
                                            {ocupado === `restaurar:${c.id}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />} Restaurar
                                        </Button>
                                        <Button size="sm" variant="ghost" className="gap-1 text-red-700 dark:text-red-300" disabled={!!ocupado} onClick={() => setConfirmar(c.id)} aria-label={`Apagar de vez ${c.titulo}`}>
                                            <Trash2 className="h-4 w-4" aria-hidden /> Apagar de vez
                                        </Button>
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                <DialogFooter><Button variant="outline" onClick={fechar}>Fechar</Button></DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function CompartilharDialog({ orgId, conversa, fechar, aoMudar }) {
    const q = useQuery({ queryKey: ['lab-compartilhar', orgId, conversa?.id], queryFn: () => labConversa(orgId, 'compartilhar_opcoes', { conversa: conversa.id }), enabled: !!conversa, retry: false });
    const [com, setCom] = useState('');
    const [ocupado, setOcupado] = useState('');
    const [erro, setErro] = useState('');
    const mudar = async (uid, remover) => {
        setOcupado(uid); setErro('');
        try {
            await labConversa(orgId, 'compartilhar', { conversa: conversa.id, com: uid, ...(remover ? { remover: true } : {}) });
            toast.success(remover ? 'Compartilhamento retirado.' : 'Conversa compartilhada. A pessoa recebeu um aviso.');
            setCom(''); await q.refetch(); aoMudar?.();
        } catch (err) { setErro(err?.message || 'Não foi possível compartilhar.'); } finally { setOcupado(''); }
    };
    const livres = (q.data?.colegas || []).filter((x) => !x.compartilhada);
    return (
        <Dialog open={!!conversa} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Compartilhar "{conversa?.titulo}"</DialogTitle>
                    <DialogDescription>
                        A pessoa só lê: vê as perguntas, as respostas, as fontes e a trilha, mas não pergunta nem age. Só dá para compartilhar com quem tem a atribuição "Usar o assistente" e pode ver todas as fontes citadas. Se você fizer uma nova pergunta, o compartilhamento acaba.
                    </DialogDescription>
                </DialogHeader>
                {q.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                {q.isError && <ErroQuery q={q} />}
                {q.isSuccess && (
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-end gap-2">
                            <label className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">Pessoa
                                <select id="compartilhar-com" className={`${SEL} mt-1`} value={com} onChange={(ev) => { setCom(ev.target.value); setErro(''); }}>
                                    <option value="">{livres.length ? 'Escolha…' : 'Ninguém mais pode receber'}</option>
                                    {livres.map((x) => <option key={x.uid} value={x.uid}>{x.nome}</option>)}
                                </select>
                            </label>
                            <Button id="compartilhar-enviar" className="gap-1.5" disabled={!com || !!ocupado} onClick={() => mudar(com, false)}>
                                {ocupado === com && com ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserPlus className="h-4 w-4" aria-hidden />} Compartilhar
                            </Button>
                        </div>
                        {erro && <Alert variant="destructive"><AlertDescription role="alert">{erro}</AlertDescription></Alert>}
                        <section className="space-y-1">
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Quem já pode ler</h4>
                            {!q.data.leitores.length && <p className="text-sm text-slate-500 dark:text-slate-400">Ninguém. A conversa é só sua.</p>}
                            <ul className="space-y-1">
                                {q.data.leitores.map((x) => (
                                    <li key={x.uid} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1 text-sm dark:border-slate-700">
                                        <span className="min-w-0 flex-1 truncate text-slate-900 dark:text-white">{x.nome}<span className="text-xs text-slate-500 dark:text-slate-400">{x.em ? ` · desde ${quando(x.em)}` : ''}</span></span>
                                        <Button size="sm" variant="ghost" className="gap-1" disabled={!!ocupado} onClick={() => mudar(x.uid, true)} aria-label={`Retirar ${x.nome}`}>
                                            {ocupado === x.uid ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserMinus className="h-4 w-4" aria-hidden />} Retirar
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>
                )}
                <DialogFooter><Button variant="outline" onClick={fechar}>Fechar</Button></DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** Painel Administrativo › Assistente › Memória e retenção: por quanto tempo as conversas ficam guardadas. */
export function ConfigRetencao({ orgId }) {
    const q = useQuery({ queryKey: ['lab-retencao', orgId], queryFn: () => labConversa(orgId, 'retencao_obter'), retry: false });
    const [dias, setDias] = useState(null);
    const [salvando, setSalvando] = useState(false);
    if (q.isLoading) return <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>;
    if (q.isError) return <ErroQuery q={q} />;
    const valor = dias ?? q.data.conversas_dias;
    const invalido = !(Number(valor) >= q.data.conversas_min && Number(valor) <= q.data.conversas_max);
    const salvar = async () => {
        setSalvando(true);
        try { await labConversa(orgId, 'retencao_salvar', { retencao: { conversas_dias: Number(valor) } }); toast.success('Retenção salva.'); setDias(null); await q.refetch(); } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };
    return (
        <section className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700" aria-labelledby="retencao-titulo">
            <h4 id="retencao-titulo" className="text-sm font-semibold text-slate-900 dark:text-white">Por quanto tempo guardar as conversas</h4>
            <p className="text-sm text-slate-600 dark:text-slate-300">
                Uma conversa parada há mais tempo que isso é apagada sozinha, de madrugada (conversa respondendo nunca). A lixeira guarda {q.data.lixeira_dias} dias, os anexos das conversas valem {q.data.anexos_dias} dias e o registro de uso e custo fica {q.data.uso_anos} anos, para a prestação de contas.
            </p>
            <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm text-slate-700 dark:text-slate-200">Dias ({q.data.conversas_min} a {q.data.conversas_max})
                    <input id="retencao-dias" type="number" min={q.data.conversas_min} max={q.data.conversas_max} value={valor} onChange={(ev) => setDias(ev.target.value)}
                        aria-invalid={invalido} className={`${SEL} mt-1 w-32`} />
                </label>
                <Button id="retencao-salvar" onClick={salvar} disabled={salvando || invalido || dias === null} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                {invalido && <span className="text-sm text-red-700 dark:text-red-300" role="alert">Use de {q.data.conversas_min} a {q.data.conversas_max} dias.</span>}
            </div>
        </section>
    );
}
