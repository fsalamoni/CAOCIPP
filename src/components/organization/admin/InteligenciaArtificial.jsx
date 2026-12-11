import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { labIA, orgIA } from '@/services/laboratorioService';
import { CatalogoIA, OrcamentoIA, ProvedoresIA, UsoIA } from '@/components/laboratorio/ConfigIA';
import { podeSairSemSalvar } from '@/components/laboratorio/comum';
import { ABAS_IA, ehAbaIA } from '@/lib/labConfigGrupos';

/**
 * Painel Administrativo › Inteligência artificial (docs/IA_DO_ORGAO.md): a IA do órgão para todos os
 * módulos, fora do Laboratório. Liga/desliga com o aceite do termo (orgIA) e as abas que antes ficavam
 * em Laboratório › IA e custos (laboratorioIA), com os mesmos ids no endereço (?aba=).
 */
const cartao = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const ajuda = 'text-sm text-slate-600 dark:text-slate-300';
const Carregando = () => <div role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>;
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

function LigaIA({ orgId, e, recarregar }) {
    const [termo, setTermo] = useState(false);
    const [aceito, setAceito] = useState(false);
    const [ocupado, setOcupado] = useState('');
    const rodar = async (acao, extra, ok) => {
        setOcupado(acao);
        try {
            await orgIA(orgId, acao, extra);
            await recarregar();
            toast.success(ok);
            setTermo(false); setAceito(false);
        } catch (err) { toast.error(err?.message || 'Não foi possível concluir'); } finally { setOcupado(''); }
    };
    return (
        <section aria-labelledby="ia-liga" className={`${cartao} space-y-2`}>
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-[16rem] flex-1">
                    <h3 id="ia-liga" className="font-semibold text-slate-900 dark:text-white">IA do órgão {e.ativo ? 'ligada' : 'desligada'}</h3>
                    <p className={ajuda}>
                        {e.ativo
                            ? 'Os módulos que usam IA (Laboratório, sugestão do fechamento do mês da Jurimetria) podem chamar os provedores abaixo, dentro do orçamento. Desligar para toda chamada de IA do órgão na hora; nada é apagado.'
                            : 'Nenhum módulo chama provedor de IA. Ligar pede a leitura e o aceite do termo, uma vez. O assistente e o acervo precisam da IA ligada; a sugestão do fechamento do mês, não do assistente.'}
                    </p>
                    {e.segue_laboratorio && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Hoje a IA acompanha o Laboratório (ligado = IA ligada). Usar este botão separa as duas coisas.</p>}
                    {e.aceite && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Termo (versão {e.aceite.versao}) aceito por {e.aceite.por}{e.aceite.em ? ` em ${dataHora(e.aceite.em)}` : ''}.</p>}
                </div>
                {e.ativo
                    ? <Button variant="outline" disabled={!!ocupado} onClick={() => rodar('desligar', {}, 'IA do órgão desligada. Nada foi apagado.')}>{ocupado === 'desligar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Desligar a IA</Button>
                    : <Button disabled={!!ocupado || !e.disponivel} onClick={() => setTermo(true)}>Ler o termo e ligar</Button>}
            </div>
            {!e.disponivel && <Alert><AlertDescription>{e.motivo}</AlertDescription></Alert>}
            <Dialog open={termo} onOpenChange={(v) => { if (!v) { setTermo(false); setAceito(false); } }}>
                <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Termo de uso da inteligência artificial</DialogTitle>
                        <DialogDescription>Versão {e.termo.versao}. O aceite fica registrado na auditoria do órgão.</DialogDescription>
                    </DialogHeader>
                    <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700 dark:text-slate-200">{e.termo.texto.map((t) => <li key={t}>{t}</li>)}</ul>
                    <label className="flex items-start gap-2 text-sm text-slate-900 dark:text-white">
                        <Checkbox checked={aceito} onCheckedChange={(v) => setAceito(v === true)} className="mt-0.5" />
                        Li e aceito o termo em nome do órgão.
                    </label>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setTermo(false)}>Cancelar</Button>
                        <Button disabled={!aceito || !!ocupado} onClick={() => rodar('ligar', { aceite_versao: e.termo.versao }, 'IA do órgão ligada.')}>{ocupado === 'ligar' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}Aceitar e ligar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}

export default function InteligenciaArtificial({ organization }) {
    const orgId = organization.id;
    const qc = useQueryClient();
    const [params, setParams] = useSearchParams();
    const aba = ehAbaIA(params.get('aba')) ? params.get('aba') : 'provedores';
    const est = useQuery({ queryKey: ['org-ia', orgId], queryFn: () => orgIA(orgId, 'estado'), retry: false });
    const ia = useQuery({ queryKey: ['lab-ia', orgId], queryFn: () => labIA(orgId, 'obter'), enabled: !!est.data?.pode_configurar, retry: false });
    const chamar = (action, extra) => labIA(orgId, action, extra);
    // Mudou chave, modelos ou orçamento: os passos da implantação do Laboratório também mudam.
    const recarregar = () => { qc.invalidateQueries({ queryKey: ['lab-estado', orgId] }); return ia.refetch(); };
    const recarregarTudo = async () => { await est.refetch(); await qc.invalidateQueries({ queryKey: ['lab-estado', orgId] }); return ia.refetch(); };

    if (est.isLoading) return <Carregando />;
    if (est.isError) return <ErroQuery q={est} />;
    if (!est.data.pode_configurar) return <Alert><AlertDescription>Só quem tem a atribuição “Configurar a inteligência artificial” muda esta seção.</AlertDescription></Alert>;

    const mudarAba = (v) => {
        if (v === aba || !podeSairSemSalvar()) return;
        const next = new URLSearchParams(params);
        next.set('aba', v);
        setParams(next, { replace: true });
    };
    const conteudo = (filho) => {
        if (ia.isLoading) return <Carregando />;
        if (ia.isError) return <ErroQuery q={ia} />;
        return (
            <div className="space-y-3">
                {ia.data.bloqueio && <Alert><AlertDescription>{ia.data.bloqueio}</AlertDescription></Alert>}
                {filho(ia.data)}
            </div>
        );
    };
    return (
        <div className="space-y-4">
            <LigaIA orgId={orgId} e={est.data} recarregar={recarregarTudo} />
            <Tabs value={aba} onValueChange={mudarAba}>
                <TabsList aria-label="Configurações da inteligência artificial" className="flex h-auto flex-wrap justify-start">
                    {ABAS_IA.map(([v, rotulo]) => <TabsTrigger key={v} value={v}>{rotulo}</TabsTrigger>)}
                </TabsList>
                <TabsContent value={aba} className="mt-4">
                    {aba === 'provedores' && conteudo((d) => <ProvedoresIA dados={d} modo="orgao" chamar={chamar} recarregar={recarregar} />)}
                    {aba === 'modelos' && conteudo((d) => <CatalogoIA dados={d} modo="orgao" chamar={chamar} recarregar={recarregar} />)}
                    {aba === 'orcamento' && conteudo((d) => <OrcamentoIA dados={d} chamar={chamar} recarregar={recarregar} />)}
                    {aba === 'uso' && conteudo(() => <UsoIA chamar={chamar} />)}
                </TabsContent>
            </Tabs>
        </div>
    );
}
