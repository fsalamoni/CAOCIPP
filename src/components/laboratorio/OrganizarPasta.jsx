import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Sparkles, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labPastas } from '@/services/laboratorioService';

/**
 * Organizar com IA (docs/LABORATORIO.md, seção 6.55). A análise do acervo (classificação e ementa) propõe a
 * subpasta (o tipo) e o nome de cada arquivo; quem cura revisa, ajusta e aplica. O computador da pasta move os
 * arquivos (nunca sobrescreve nem apaga) e o item do acervo vai junto, com a análise e os trechos.
 */

const SITUACAO = {
    sem_analise: 'Sem análise: rode "Analisar com IA" no Acervo antes.',
    igual: 'Já está no lugar proposto.',
    movendo: 'Já tem um movimento pendente.',
};
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

function Lotes({ organization, pasta }) {
    const q = useQuery({ queryKey: ['labOrganizarLotes', pasta.id], queryFn: () => labPastas(organization.id, 'organizar_lotes', { id: pasta.id }), refetchInterval: 15_000 });
    const [ocupado, setOcupado] = useState(null);
    const desfazer = async (lote) => {
        setOcupado(lote);
        try {
            const r = await labPastas(organization.id, 'organizar_desfazer', { id: pasta.id, lote });
            toast.success(`${r.agendados} arquivo(s) voltam ao lugar de antes na próxima leitura do computador.`);
            await q.refetch();
        } catch (e) { toast.error(e?.message || 'Não foi possível desfazer'); } finally { setOcupado(null); }
    };
    if (q.isLoading) return <p role="status" className="text-sm text-slate-600 dark:text-slate-300"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden />Carregando…</p>;
    if (q.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{q.error?.message || 'Não foi possível carregar os pedidos.'}</p>;
    if (!q.data.lotes.length) return <p className="text-sm text-slate-600 dark:text-slate-300">Nenhuma organização pedida nesta pasta.</p>;
    return (
        <ul className="space-y-2" aria-label="Organizações pedidas">
            {q.data.lotes.map((l) => (
                <li key={l.lote} data-lote={l.lote} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-200 p-2 text-sm dark:border-slate-700">
                    <div className="space-y-0.5">
                        <p className="text-slate-900 dark:text-white">{l.desfaz ? 'Desfazer' : 'Organização'} de {dataHora(l.em)} por {l.por}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            {l.total} arquivo(s): {l.feitos} movido(s){l.pendentes ? `, ${l.pendentes} aguardando o computador` : ''}{l.erros ? `, ${l.erros} com erro` : ''}{l.desfeitos ? `, ${l.desfeitos} desfeito(s)` : ''}
                        </p>
                        {l.falhas.map((f) => <p key={f.de} className="text-xs text-red-700 dark:text-red-400">{f.de}: {f.erro}</p>)}
                    </div>
                    {!l.desfaz && l.feitos > l.desfeitos && (
                        <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => desfazer(l.lote)}>
                            {ocupado === l.lote ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Undo2 className="mr-1 h-4 w-4" aria-hidden />}Desfazer
                        </Button>
                    )}
                </li>
            ))}
        </ul>
    );
}

export default function OrganizarPasta({ organization, pasta, fechar }) {
    const qc = useQueryClient();
    const [origem, setOrigem] = useState('A organizar');
    const [proposta, setProposta] = useState(null);
    const [marcados, setMarcados] = useState({});
    const [destinos, setDestinos] = useState({});
    const [ocupado, setOcupado] = useState(false);
    const propor = async () => {
        setOcupado(true);
        try {
            const r = await labPastas(organization.id, 'organizar_propor', { id: pasta.id, origem });
            setProposta(r);
            const prontos = r.itens.filter((x) => x.situacao === 'pronto');
            setMarcados(Object.fromEntries(prontos.map((x) => [x.doc_id, true])));
            setDestinos(Object.fromEntries(prontos.map((x) => [x.doc_id, x.para])));
        } catch (e) { toast.error(e?.message || 'Não foi possível montar a proposta'); } finally { setOcupado(false); }
    };
    const escolhidos = proposta ? proposta.itens.filter((x) => x.situacao === 'pronto' && marcados[x.doc_id]) : [];
    const aplicar = async () => {
        setOcupado(true);
        try {
            const r = await labPastas(organization.id, 'organizar_aplicar', { id: pasta.id, itens: escolhidos.map((x) => ({ doc_id: x.doc_id, para: destinos[x.doc_id] })) });
            if (r.recusados.length) toast.error(`${r.recusados.length} não agendado(s): ${r.recusados[0].motivo}.`);
            if (r.agendados) toast.success(`${r.agendados} arquivo(s) agendado(s). O computador move em até um minuto, se estiver ligado.`);
            setProposta(null);
            qc.invalidateQueries({ queryKey: ['labOrganizarLotes', pasta.id] });
        } catch (e) { toast.error(e?.message || 'Não foi possível aplicar'); } finally { setOcupado(false); }
    };
    return (
        <Dialog open onOpenChange={(v) => !v && !ocupado && fechar()}>
            <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Organizar com IA: {pasta.nome}</DialogTitle>
                    <DialogDescription>
                        A análise do acervo propõe uma subpasta (o tipo do documento, que vira coleção) e um nome padrão: data, tipo, número e assunto.
                        Você revisa e aplica; o computador da pasta move os arquivos, sem sobrescrever nem apagar. A análise e a busca acompanham.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-[16rem] flex-1 text-sm font-medium text-slate-900 dark:text-white">Subpasta a organizar (vazio = a pasta toda)
                        <Input id="organizar-origem" className="mt-1" value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="A organizar" />
                    </label>
                    <Button id="organizar-propor" onClick={propor} disabled={ocupado}>
                        {ocupado && !proposta ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="mr-2 h-4 w-4" aria-hidden />}Propor
                    </Button>
                </div>
                {proposta && (
                    <section className="space-y-2" aria-label="Proposta">
                        <p id="organizar-resumo" className="text-sm text-slate-700 dark:text-slate-200">
                            {proposta.resumo.pronto} para mover · {proposta.resumo.sem_analise} sem análise · {proposta.resumo.igual} já no lugar · {proposta.resumo.movendo} aguardando o computador
                            {proposta.limitado ? ' · mostrando os primeiros 2.000 arquivos' : ''}
                        </p>
                        {!!proposta.resumo.sem_analise && <Alert><AlertDescription>Arquivos sem análise ficam onde estão. Em Laboratório › Acervo, use "Analisar com IA" na coleção e proponha de novo.</AlertDescription></Alert>}
                        {!proposta.itens.length && <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Nenhum arquivo nessa subpasta no acervo. Confira o nome e se a pasta já foi lida (Ler agora).</p>}
                        {!!proposta.itens.length && (
                            <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 text-left text-xs uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                        <tr><th className="p-2"><span className="sr-only">Mover</span></th><th className="w-1/3 p-2">Hoje</th><th className="p-2">Proposta (Pasta/nome)</th></tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {proposta.itens.map((x) => (
                                            <tr key={x.doc_id} data-organizar={x.doc_id} className="align-top">
                                                <td className="p-2">
                                                    {x.situacao === 'pronto' && <Checkbox aria-label={`Mover ${x.de}`} checked={!!marcados[x.doc_id]} onCheckedChange={(v) => setMarcados((m) => ({ ...m, [x.doc_id]: !!v }))} />}
                                                </td>
                                                <td className="break-all p-2 font-mono text-xs text-slate-700 dark:text-slate-200">{x.de}</td>
                                                <td className="p-2">
                                                    {x.situacao === 'pronto'
                                                        ? <Input aria-label={`Destino de ${x.de}`} className="font-mono text-xs" value={destinos[x.doc_id] || ''} onChange={(e) => setDestinos((d) => ({ ...d, [x.doc_id]: e.target.value }))} />
                                                        : <span className="text-xs text-slate-600 dark:text-slate-300">{SITUACAO[x.situacao]}</span>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                )}
                <section className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Organizações pedidas</h4>
                    <Lotes organization={organization} pasta={pasta} />
                </section>
                <DialogFooter>
                    <Button variant="outline" onClick={fechar} disabled={ocupado}>Fechar</Button>
                    {proposta && <Button id="organizar-aplicar" onClick={aplicar} disabled={ocupado || !escolhidos.length}>
                        {ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}Mover {escolhidos.length} arquivo(s)
                    </Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
