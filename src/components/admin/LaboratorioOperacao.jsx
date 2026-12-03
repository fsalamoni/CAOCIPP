import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Activity, Download, FileText, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { platformLaboratorio } from '@/services/laboratorioService';
import { baixarBase64 } from '@/services/secretariaService';

/**
 * Etapa 15 (docs/LABORATORIO.md 6.18): operação do Laboratório para o super-admin.
 * Uso e custo por órgão, saúde dos modelos, resumo do RIPD e exclusão dos dados
 * de órgão excluído ou com o módulo desligado. Só números e nomes: nada de acervo ou conversa.
 */
const reais = (n) => `R$ ${(Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nomeMes = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const SEL = 'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white';
const COR_SAUDE = { ok: 'secondary', instavel: 'outline', fora: 'destructive' };
const PARTES = { acervo: 'Acervo', assistente: 'Assistente', agente: 'Agente na tela' };

function Numero({ rotulo, valor, destaque }) {
    return (
        <div className={`rounded-lg border p-3 ${destaque ? 'border-indigo-300 bg-indigo-50 dark:border-indigo-700 dark:bg-indigo-950' : 'border-slate-200 dark:border-slate-700'}`}>
            <p className="text-xs text-slate-600 dark:text-slate-300">{rotulo}</p>
            <p className="text-lg font-semibold text-slate-900 dark:text-white">{valor}</p>
        </div>
    );
}

export default function LaboratorioOperacao() {
    const qc = useQueryClient();
    const [mes, setMes] = useState('');
    const [dias, setDias] = useState(1);
    const [excluir, setExcluir] = useState(null);
    const [confirmacao, setConfirmacao] = useState('');
    const [ocupado, setOcupado] = useState('');
    const op = useQuery({ queryKey: ['plat-lab-operacao', mes], queryFn: () => platformLaboratorio('operacao', mes ? { mes } : {}), retry: false });
    const saude = useQuery({ queryKey: ['plat-lab-saude', dias], queryFn: () => platformLaboratorio('saude', { dias }), retry: false });

    const baixarRipd = async () => {
        setOcupado('ripd');
        try {
            const r = await platformLaboratorio('ripd');
            baixarBase64(btoa(unescape(encodeURIComponent(r.markdown))), `laboratorio-ripd-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown;charset=utf-8');
            toast.success('Resumo do RIPD baixado. Complete os pontos marcados e leve ao encarregado de dados.');
        } catch (e) { toast.error(e?.message || 'Não foi possível gerar o resumo.'); } finally { setOcupado(''); }
    };
    const apagar = async () => {
        setOcupado('excluir');
        try {
            const r = await platformLaboratorio('excluir_dados', { orgId: excluir.id, confirmacao });
            toast.success(`Dados do Laboratório apagados (${r.total} registro(s)).`);
            setExcluir(null); setConfirmacao('');
            await qc.invalidateQueries({ queryKey: ['plat-lab-operacao'] });
            await qc.invalidateQueries({ queryKey: ['plat-lab'] });
        } catch (e) { toast.error(e?.message || 'Não foi possível apagar.'); } finally { setOcupado(''); }
    };

    const d = op.data;
    return (
        <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                <div>
                    <CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5 text-indigo-600" aria-hidden /> Operação</CardTitle>
                    <CardDescription>Uso e custo de IA por órgão, saúde dos modelos e resumo para o RIPD. Os números vêm do registro de uso; o conteúdo do acervo e das conversas não aparece aqui.</CardDescription>
                </div>
                <Button size="sm" variant="outline" className="shrink-0 gap-1" onClick={() => { op.refetch(); saude.refetch(); }} disabled={op.isFetching || saude.isFetching}>
                    <RefreshCw className={`h-4 w-4 ${op.isFetching || saude.isFetching ? 'animate-spin' : ''}`} aria-hidden /> Atualizar
                </Button>
            </CardHeader>
            <CardContent className="space-y-6">
                <section className="space-y-3" aria-labelledby="op-uso">
                    <div className="flex flex-wrap items-center gap-2">
                        <h4 id="op-uso" className="font-semibold text-slate-900 dark:text-white">Uso e custo por órgão</h4>
                        {d && (
                            <label className="ml-auto flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">Mês
                                <select id="op-mes" className={SEL} value={d.mes} onChange={(e) => setMes(e.target.value)}>
                                    {d.meses.map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
                                </select>
                            </label>
                        )}
                    </div>
                    {op.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                    {op.isError && <p role="alert" className="text-sm text-red-600">{op.error.message}</p>}
                    {d && (
                        <>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                                <Numero rotulo="Gasto com chaves dos órgãos" valor={reais(d.totais.gasto_orgao_brl)} />
                                <Numero rotulo="Gasto com a chave da plataforma" valor={reais(d.totais.gasto_plataforma_brl)} destaque />
                                <Numero rotulo="Chamadas de IA" valor={d.totais.chamadas.toLocaleString('pt-BR')} />
                                <Numero rotulo="Documentos no acervo · conversas" valor={`${d.totais.docs.toLocaleString('pt-BR')} · ${d.totais.conversas.toLocaleString('pt-BR')}`} />
                            </div>
                            {!d.orgaos.length ? <p className="text-sm text-slate-500">Nenhum órgão configurou o Laboratório ainda.</p> : (
                                <div className="relative overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
                                    <table className="w-full min-w-[56rem] text-sm">
                                        <caption className="sr-only">Uso e custo do Laboratório por órgão em {nomeMes(d.mes)}</caption>
                                        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                            <tr>
                                                <th scope="col" className="px-3 py-2">Órgão</th>
                                                <th scope="col" className="px-3 py-2">Situação</th>
                                                <th scope="col" className="px-3 py-2 text-right">Gasto do órgão / orçamento</th>
                                                <th scope="col" className="px-3 py-2 text-right">Chave da plataforma / orçamento</th>
                                                <th scope="col" className="px-3 py-2 text-right">Chamadas · pessoas</th>
                                                <th scope="col" className="px-3 py-2 text-right">Docs · conversas</th>
                                                <th scope="col" className="px-3 py-2 text-right">Retenção</th>
                                                <th scope="col" className="px-3 py-2"><span className="sr-only">Ações</span></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {d.orgaos.map((o) => (
                                                <tr key={o.id} className="text-slate-800 dark:text-slate-100">
                                                    <th scope="row" className="px-3 py-2 text-left font-medium">
                                                        {o.nome}
                                                        {o.apoio && (
                                                            <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">
                                                                Análise preliminar: {o.apoio.analises} análise(s){o.apoio.ensaios ? `, ${o.apoio.ensaios} de ensaio` : ''} · {reais(o.apoio.custo_brl)} (média {reais(o.apoio.custo_medio_brl)})
                                                            </span>
                                                        )}
                                                    </th>
                                                    <td className="px-3 py-2">
                                                        <span className="flex flex-wrap gap-1">
                                                            {!o.existe ? <Badge variant="destructive">Órgão excluído</Badge> : o.ligado ? <Badge variant="secondary">Ligado</Badge> : <Badge variant="outline">Desligado</Badge>}
                                                            {o.existe && !o.autorizado && <Badge variant="outline">Sem autorização</Badge>}
                                                            {o.emergencia && <Badge variant="destructive">Automação pausada</Badge>}
                                                            {o.ligado && o.partes.map((x) => <Badge key={x} variant="outline">{PARTES[x] || x}</Badge>)}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2 text-right tabular-nums">{reais(o.gasto_orgao_brl)} / {o.orcamento_brl ? reais(o.orcamento_brl) : '—'}</td>
                                                    <td className={`px-3 py-2 text-right tabular-nums ${o.gasto_plataforma_brl ? 'font-semibold text-indigo-700 dark:text-indigo-300' : ''}`}>{reais(o.gasto_plataforma_brl)} / {o.orcamento_plataforma_brl ? reais(o.orcamento_plataforma_brl) : '—'}</td>
                                                    <td className="px-3 py-2 text-right tabular-nums">{o.chamadas.toLocaleString('pt-BR')} · {o.pessoas}</td>
                                                    <td className="px-3 py-2 text-right tabular-nums">{o.docs.toLocaleString('pt-BR')} · {o.conversas.toLocaleString('pt-BR')}</td>
                                                    <td className="px-3 py-2 text-right tabular-nums">{o.retencao_dias} dias</td>
                                                    <td className="px-3 py-2 text-right">
                                                        {(!o.existe || !o.ligado) && (
                                                            <Button size="sm" variant="ghost" className="gap-1 text-red-700 dark:text-red-300" onClick={() => { setExcluir(o); setConfirmacao(''); }} aria-label={`Apagar os dados do Laboratório de ${o.nome}`}>
                                                                <Trash2 className="h-4 w-4" aria-hidden /> Apagar dados
                                                            </Button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            <p className="text-xs text-slate-500">"Apagar dados" só aparece para órgão excluído ou com o módulo desligado. Para guardar uma cópia antes, use Cópias e exportação › Exportar órgão (inclui o acervo, as conversas e a configuração do Laboratório).</p>
                        </>
                    )}
                </section>

                <section className="space-y-3" aria-labelledby="op-saude">
                    <div className="flex flex-wrap items-center gap-2">
                        <h4 id="op-saude" className="font-semibold text-slate-900 dark:text-white">Saúde dos modelos</h4>
                        <label className="ml-auto flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">Período
                            <select id="op-dias" className={SEL} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                                <option value={1}>Últimas 24 horas</option>
                                <option value={7}>Últimos 7 dias</option>
                            </select>
                        </label>
                    </div>
                    {saude.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</p>}
                    {saude.isError && <p role="alert" className="text-sm text-red-600">{saude.error.message}</p>}
                    {saude.data && !saude.data.modelos.length && <p className="text-sm text-slate-500">Nenhuma chamada de IA no período.</p>}
                    {saude.data?.cortado && <Alert><AlertDescription>Muitas chamadas no período: a conta usa as 5.000 mais recentes.</AlertDescription></Alert>}
                    {saude.data?.modelos.length > 0 && (
                        <ul className="grid gap-2 md:grid-cols-2">
                            {saude.data.modelos.map((m) => (
                                <li key={`${m.provedor}:${m.modelo}`} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium text-slate-900 dark:text-white">{m.modelo}</span>
                                        <span className="text-xs text-slate-500">{m.provedor_nome}</span>
                                        <Badge variant={COR_SAUDE[m.situacao]} className="ml-auto">{m.situacao_nome}</Badge>
                                    </div>
                                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                                        {m.chamadas} chamada(s) · {m.erros} erro(s) ({Math.round(m.taxa_erro * 100)}%) · {m.ms_medio ? `${(m.ms_medio / 1000).toFixed(1)} s em média` : 'sem resposta'} · {m.orgaos} órgão(s)
                                    </p>
                                    {m.ultimo_erro && <p className="mt-1 truncate text-xs text-red-700 dark:text-red-300" title={m.ultimo_erro}>Último erro ({new Date(m.ultimo_erro_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}): {m.ultimo_erro}</p>}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="space-y-2" aria-labelledby="op-ripd">
                    <h4 id="op-ripd" className="font-semibold text-slate-900 dark:text-white">Resumo para o RIPD</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-300">Um texto em Markdown montado a partir da configuração de hoje: dados tratados, provedores e conectores por órgão (para onde os dados vão), retenção e controles. O encarregado de dados completa os pontos marcados e aprova.</p>
                    <Button id="op-ripd-baixar" variant="outline" className="gap-1.5" disabled={ocupado === 'ripd'} onClick={baixarRipd}>
                        {ocupado === 'ripd' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileText className="h-4 w-4" aria-hidden />} <Download className="h-4 w-4" aria-hidden /> Baixar resumo do RIPD
                    </Button>
                </section>
            </CardContent>

            <Dialog open={!!excluir} onOpenChange={(o) => !o && setExcluir(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Apagar os dados do Laboratório de {excluir?.nome}?</DialogTitle>
                        <DialogDescription>
                            Apaga de vez o acervo (documentos e arquivos), as conversas, projetos, memórias, automações, scripts, computadores pareados, chaves de IA e a configuração do Laboratório deste órgão. O registro de uso e custo também sai. Não dá para desfazer. Se quiser uma cópia, exporte o órgão antes.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-1">
                        <Label htmlFor="op-confirmacao">Para confirmar, digite o nome do órgão: <strong>{excluir?.existe ? excluir?.nome : excluir?.id}</strong></Label>
                        <Input id="op-confirmacao" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="off" />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setExcluir(null)}>Cancelar</Button>
                        <Button variant="destructive" disabled={ocupado === 'excluir' || confirmacao.trim() !== (excluir?.existe ? excluir?.nome : excluir?.id)} onClick={apagar}>
                            {ocupado === 'excluir' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />} Apagar de vez
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
