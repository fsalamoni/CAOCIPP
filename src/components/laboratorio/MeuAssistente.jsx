import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { labConversa } from '@/services/laboratorioService';

const SEL = 'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-600 dark:bg-slate-900';

function Lista({ titulo, itens, ocultos, mudar }) {
    if (!itens.length) return null;
    return (
        <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium text-slate-900 dark:text-white">{titulo}</legend>
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-slate-700">
                {itens.map((x) => (
                    <li key={x.id}>
                        <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100" title={x.descricao}>
                            <Checkbox className="mt-0.5" checked={!ocultos.includes(x.id)} onCheckedChange={(v) => mudar(v === true ? ocultos.filter((y) => y !== x.id) : [...ocultos, x.id])} />
                            <span>{x.nome}{x.descricao && <span className="block text-xs text-slate-500 dark:text-slate-400">{x.descricao}</span>}</span>
                        </label>
                    </li>
                ))}
            </ul>
        </fieldset>
    );
}

/**
 * Meu assistente: cada pessoa escolhe o perfil que abre por padrão e desmarca pipelines e skills que não quer.
 * Vale só para ela; o órgão continua decidindo o que existe (Laboratório › Agentes e skills).
 */
export default function MeuAssistenteDialog({ orgId, aberto, fechar, perfis, meu }) {
    const qc = useQueryClient();
    const [v, setV] = useState(null);
    const [salvando, setSalvando] = useState(false);
    useEffect(() => { if (aberto && meu) setV({ perfil: meu.perfil, ocultar_pipelines: meu.ocultar_pipelines, ocultar_skills: meu.ocultar_skills }); }, [aberto, meu]);
    const salvar = async () => {
        setSalvando(true);
        try {
            await labConversa(orgId, 'prefs_salvar', { prefs: v });
            await qc.invalidateQueries({ queryKey: ['lab-assist-estado', orgId] });
            toast.success('Seu assistente foi ajustado.');
            fechar();
        } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };
    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Meu assistente</DialogTitle>
                    <DialogDescription>Ajustes só seus. Desmarque o que você não usa para o assistente ficar mais enxuto nas suas conversas; o órgão continua decidindo o que existe.</DialogDescription>
                </DialogHeader>
                {!v || !meu ? <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Carregando…</p> : (
                    <div className="space-y-4">
                        {perfis.length > 1 && (
                            <label className="block space-y-1 text-sm font-medium text-slate-900 dark:text-white">Perfil que abre por padrão
                                <select id="meu-perfil" className={SEL} value={v.perfil} onChange={(e) => setV({ ...v, perfil: e.target.value })}>
                                    <option value="">O padrão do órgão ({perfis.find((f) => f.padrao)?.nome || 'nenhum'})</option>
                                    {perfis.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                                </select>
                            </label>
                        )}
                        <Lista titulo="Pipelines que aparecem em “Responder com”" itens={meu.pipelines} ocultos={v.ocultar_pipelines} mudar={(l) => setV({ ...v, ocultar_pipelines: l })} />
                        <Lista titulo="Skills que o assistente pode usar" itens={meu.skills} ocultos={v.ocultar_skills} mudar={(l) => setV({ ...v, ocultar_skills: l })} />
                        {!meu.pipelines.length && !meu.skills.length && perfis.length <= 1 && <p className="text-sm text-slate-600 dark:text-slate-300">O órgão ainda não ligou perfis, pipelines nem skills para ajustar.</p>}
                    </div>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={fechar}>Cancelar</Button>
                    <Button onClick={salvar} disabled={!v || salvando} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
