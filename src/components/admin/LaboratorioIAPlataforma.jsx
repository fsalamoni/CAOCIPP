import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Building2, Cpu, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { platformLabIA } from '@/services/laboratorioService';
import { CatalogoIA, ProvedoresIA, reais } from '@/components/laboratorio/ConfigIA';

/**
 * Administração da plataforma › Laboratório › IA da plataforma (etapa 2):
 * chaves da plataforma, catálogo liberado e autorização expressa de órgãos
 * para usar essa chave, com orçamento mensal que só o super-admin define (D1).
 */
export default function LaboratorioIAPlataforma({ orgs = [] }) {
    const q = useQuery({ queryKey: ['plat-lab-ia'], queryFn: () => platformLabIA('obter'), retry: false });
    const chamar = (action, extra) => platformLabIA(action, extra);
    const recarregar = () => q.refetch();
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><Cpu className="w-5 h-5 text-indigo-600" aria-hidden /> IA da plataforma</CardTitle>
                <CardDescription>Chaves e modelos da plataforma e os órgãos autorizados a usá-los. Os órgãos com chave própria não dependem disto.</CardDescription>
            </CardHeader>
            <CardContent>
                {q.isLoading && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>}
                {q.isError && <Alert variant="destructive"><AlertDescription>{q.error?.message || 'Não foi possível carregar.'}</AlertDescription></Alert>}
                {q.data && (
                    <Tabs defaultValue="chaves">
                        <TabsList className="flex h-auto flex-wrap justify-start">
                            <TabsTrigger value="chaves">Chaves</TabsTrigger>
                            <TabsTrigger value="modelos">Modelos liberados</TabsTrigger>
                            <TabsTrigger value="orgaos">Órgãos que usam a chave da plataforma</TabsTrigger>
                        </TabsList>
                        <TabsContent value="chaves" className="space-y-3">
                            {q.data.cofre === 'banco' && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    As chaves ficam cifradas com uma chave-mestra guardada no banco. Para mais proteção, cadastre o secret LAB_CHAVE_MESTRA no GitHub (veja docs/LABORATORIO.md) e salve as chaves de novo.
                                </p>
                            )}
                            <ProvedoresIA dados={q.data} modo="plataforma" chamar={chamar} recarregar={recarregar} />
                        </TabsContent>
                        <TabsContent value="modelos"><CatalogoIA dados={q.data} modo="plataforma" chamar={chamar} recarregar={recarregar} /></TabsContent>
                        <TabsContent value="orgaos"><Autorizacoes dados={q.data} orgs={orgs} chamar={chamar} recarregar={recarregar} /></TabsContent>
                    </Tabs>
                )}
            </CardContent>
        </Card>
    );
}

function Autorizacoes({ dados, orgs, chamar, recarregar }) {
    const [form, setForm] = useState(null);
    const [ocupado, setOcupado] = useState('');
    const provs = dados.provedores.filter((p) => dados.configurados[p.id]);
    const rodar = async (chave, fn, ok) => {
        setOcupado(chave);
        try { await fn(); toast.success(ok); await recarregar(); return true; } catch (e) { toast.error(e?.message || 'Não foi possível concluir'); return false; } finally { setOcupado(''); }
    };
    const abrir = (a) => setForm(a
        ? { orgId: a.orgId, provedores: a.provedores, orcamento_brl: a.orcamento_brl, motivo: a.motivo, editando: true }
        : { orgId: '', provedores: [], orcamento_brl: '', motivo: '', editando: false });
    const pode = form && form.orgId && form.provedores.length && Number(form.orcamento_brl) > 0 && form.motivo.trim();

    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
                Um órgão só usa a chave da plataforma com a sua autorização expressa: provedores, orçamento mensal em reais (o órgão vê, mas não altera) e motivo. Revogar vale na hora.
            </p>
            {!provs.length && <Alert><AlertDescription>Cadastre ao menos uma chave da plataforma na aba Chaves antes de autorizar órgãos.</AlertDescription></Alert>}
            <Button disabled={!provs.length} onClick={() => abrir(null)}><Plus className="w-4 h-4 mr-1" aria-hidden />Autorizar órgão</Button>
            {!dados.autorizacoes.length
                ? <p className="text-sm text-slate-500 dark:text-slate-400">Nenhum órgão autorizado.</p>
                : (
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                        {dados.autorizacoes.map((a) => (
                            <li key={a.orgId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                                <div className="flex-1 min-w-[16rem]">
                                    <p className="flex items-center gap-2 font-medium text-slate-900 dark:text-white"><Building2 className="w-4 h-4" aria-hidden />{a.nome}</p>
                                    <p className="text-sm text-slate-600 dark:text-slate-300">
                                        {a.provedores.map((id) => dados.provedores.find((p) => p.id === id)?.nome || id).join(', ')} · {reais(a.gasto_brl)} de {reais(a.orcamento_brl)} neste mês
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">Motivo: {a.motivo}{a.por ? ` · ${a.por}` : ''}{a.em ? `, ${new Date(a.em).toLocaleDateString('pt-BR')}` : ''}</p>
                                </div>
                                <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => abrir(a)}>Alterar</Button>
                                <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => rodar(`rev-${a.orgId}`, () => chamar('revogar', { orgId: a.orgId }), 'Autorização revogada.')}>
                                    {ocupado === `rev-${a.orgId}` && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Revogar
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}

            {form && (
                <Dialog open onOpenChange={(v) => { if (!v) setForm(null); }}>
                    <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
                        <DialogHeader>
                            <DialogTitle>{form.editando ? 'Alterar autorização' : 'Autorizar órgão'}</DialogTitle>
                            <DialogDescription>O órgão passa a ver estes provedores com a chave da plataforma, dentro do orçamento.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3 text-sm">
                            <div>
                                <label htmlFor="aut-org" className="font-medium text-slate-900 dark:text-white">Órgão</label>
                                <select id="aut-org" disabled={form.editando} value={form.orgId} onChange={(e) => setForm({ ...form, orgId: e.target.value })}
                                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 dark:border-slate-600 dark:bg-slate-900">
                                    <option value="">Escolha o órgão</option>
                                    {orgs.map((o) => <option key={o.id} value={o.id}>{o.nome}{o.autorizado ? '' : ' (não autorizado a ligar o Laboratório)'}</option>)}
                                </select>
                            </div>
                            <fieldset>
                                <legend className="font-medium text-slate-900 dark:text-white">Provedores</legend>
                                <div className="mt-1 grid gap-1 sm:grid-cols-2">
                                    {provs.map((p) => (
                                        <label key={p.id} className="flex items-center gap-2">
                                            <Checkbox checked={form.provedores.includes(p.id)} onCheckedChange={(v) => setForm({ ...form, provedores: v === true ? [...form.provedores, p.id] : form.provedores.filter((x) => x !== p.id) })} />
                                            {p.nome}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                            <div>
                                <label htmlFor="aut-orc" className="font-medium text-slate-900 dark:text-white">Orçamento da plataforma para o órgão (R$ por mês)</label>
                                <Input id="aut-orc" type="number" min="0" step="0.01" value={form.orcamento_brl} onChange={(e) => setForm({ ...form, orcamento_brl: e.target.value })} className="max-w-[12rem]" />
                            </div>
                            <div>
                                <label htmlFor="aut-motivo" className="font-medium text-slate-900 dark:text-white">Motivo</label>
                                <Textarea id="aut-motivo" rows={2} maxLength={300} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
                            <Button disabled={!pode || !!ocupado} onClick={() => rodar('aut', () => chamar('autorizar', { ...form, orcamento_brl: Number(form.orcamento_brl) }), 'Autorização salva.').then((ok) => { if (ok) setForm(null); })}>
                                {ocupado === 'aut' && <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden />}Salvar
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
