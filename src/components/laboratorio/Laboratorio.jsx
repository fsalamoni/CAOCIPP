import React, { Suspense, lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Bot, Library, Loader2, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { useBranding } from '@/lib/BrandingContext';
import { hasOrgPermission } from '@/constants/orgPermissions';
import { usaAssistente } from '@/lib/organizationModules';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { labAutomacoes } from '@/services/laboratorioService';
import { SeloPiloto, useLabEstado } from './comum';
import { MostrarAgenteEscondido } from './AgenteNaTela';
import { useAuth } from '@/lib/FirebaseAuthContext';
import GuiaLaboratorio from './GuiaLaboratorio';
import { proximoPasso } from '@/lib/labConfigGrupos';

const Acervo = lazy(() => import('./Acervo'));
const Assistente = lazy(() => import('./Assistente'));
const Automacao = lazy(() => import('./Automacao'));

const algum = (membership, chaves) => chaves.some((k) => hasOrgPermission(membership, k));

/**
 * Página do Assistente ou do Acervo no menu do órgão (docs/LABORATORIO.md 6.88). O Assistente abre
 * pronto para digitar, com as conversas recentes; a aba Automações só aparece para quem tem ações
 * automáticas, scripts ou pode escrevê-los. O Acervo abre na busca. A configuração fica no Painel.
 */
export default function Laboratorio({ organization, membership, parte, onGoToAdmin }) {
    const { acervo: nomeAcervo } = useBranding().modulos.laboratorio;
    const q = useLabEstado(organization?.id);
    const { user } = useAuth();
    const [params, setParams] = useSearchParams();
    // "Abrir em tela cheia" do Agente na tela e o histórico das automações chegam com ?conversa=ID.
    const conversaUrl = /^[A-Za-z0-9_-]{1,64}$/.test(params.get('conversa') || '') ? params.get('conversa') : null;
    const ehAssistente = parte === 'assistente';
    const podeConfigurar = algum(membership, ehAssistente ? ['configure_assistente', 'configure_laboratorio'] : ['configure_acervo', 'configure_laboratorio']);
    const podeUsar = usaAssistente(q.data, membership);
    const podeEscreverScripts = hasOrgPermission(membership, 'laboratorio_scripts') || podeConfigurar;
    const lab = q.data?.laboratorio;
    const aberto = !!q.data?.disponivel && !!lab?.ativo && !!lab?.[parte]?.ativo;
    // Quem só conversa vê Automações quando é responsável por alguma ação ou há script publicado (mesmas consultas da aba).
    const verAuto = ehAssistente && aberto && podeUsar && !podeEscreverScripts;
    const minhas = useQuery({ queryKey: ['lab-auto-minhas', organization?.id], queryFn: () => labAutomacoes(organization.id, 'auto_minhas'), enabled: verAuto, retry: false });
    const scripts = useQuery({ queryKey: ['lab-scripts', organization?.id], queryFn: () => labAutomacoes(organization.id, 'scripts_listar'), enabled: verAuto, retry: false });
    const temAutomacoes = ehAssistente && aberto && (podeEscreverScripts || (podeUsar && ((minhas.data?.automacoes?.length || 0) + (scripts.data?.scripts?.length || 0) > 0)));
    const aba = temAutomacoes && !conversaUrl && params.get('lab') === 'automacao' ? 'automacao' : 'conversa';
    const setAba = (v) => setParams((p) => { const n = new URLSearchParams(p); if (v === 'automacao') n.set('lab', v); else n.delete('lab'); n.delete('conversa'); return n; }, { replace: true });

    if (q.isLoading) {
        return <div role="status" className="py-8 flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    }
    if (q.isError) return <ErroQuery q={q} />;

    const e = q.data;
    const nome = ehAssistente ? (e.nome_assistente || 'Assistente') : nomeAcervo;
    const Icone = ehAssistente ? Bot : Library;
    const proximo = aberto ? proximoPasso(e) : null;
    // "Configurar" leva à seção do Painel do que está na tela.
    const configDaTela = !ehAssistente ? 'acervo' : aba === 'automacao' ? 'automacao' : 'assistente';
    const carregando = <div role="status" className="py-4 text-slate-600 dark:text-slate-300">Carregando…</div>;

    return (
        <div className="max-w-6xl space-y-4">
            <header className="flex flex-wrap items-center gap-3">
                <Icone className="w-6 h-6 text-indigo-600 dark:text-indigo-300" aria-hidden />
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{nome}</h2>
                <SeloPiloto situacao={e.situacao} />
                <GuiaLaboratorio orgId={organization.id} rotulo="Guia de uso" className="ml-auto" onIr={podeConfigurar ? (abaConfig) => onGoToAdmin?.(abaConfig) : undefined} />
                {podeConfigurar && (
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onGoToAdmin?.(configDaTela)} title={`Abre a configuração de ${nome} no Painel Administrativo`}>
                        <Settings className="w-4 h-4" aria-hidden /> Configurar
                    </Button>
                )}
            </header>

            {!e.disponivel && <Alert><AlertDescription>{e.motivo} O que já existe continua guardado.</AlertDescription></Alert>}
            {e.disponivel && !aberto && (
                <p role="status" className="text-sm text-slate-700 dark:text-slate-200">
                    {nome} está desligado neste órgão.{' '}
                    {podeConfigurar
                        ? <Button size="sm" variant="link" className="h-auto p-0" onClick={() => onGoToAdmin?.(parte)}>Ligar no Painel Administrativo</Button>
                        : 'Quem configura o órgão liga no Painel Administrativo.'}
                </p>
            )}
            {proximo && (
                <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 dark:border-amber-700 dark:bg-amber-950">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
                    <p className="min-w-[14rem] flex-1 text-sm text-amber-950 dark:text-amber-100">
                        A IA ainda não responde: falta {proximo.titulo.toLowerCase()}.{' '}
                        {podeConfigurar ? '' : ehAssistente ? 'Quem configura o assistente resolve.' : 'Listar, abrir e buscar por palavras funcionam; quem configura o acervo resolve o resto.'}
                    </p>
                    {podeConfigurar && <Button size="sm" onClick={() => onGoToAdmin?.(proximo.aba)}>Configurar agora</Button>}
                </div>
            )}

            {aberto && !ehAssistente && (
                <Suspense fallback={carregando}><Acervo organization={organization} nomeAcervo={nomeAcervo} /></Suspense>
            )}
            {aberto && ehAssistente && (() => {
                const conversa = (
                    <>
                        {lab.agente_tela.ativo && user?.uid && <div className="mb-2"><MostrarAgenteEscondido orgId={organization.id} uid={user.uid} /></div>}
                        <Suspense fallback={carregando}><Assistente organization={organization} conversaInicial={conversaUrl} /></Suspense>
                    </>
                );
                if (!temAutomacoes) return conversa;
                return (
                    <Tabs value={aba} onValueChange={setAba}>
                        <TabsList className="h-auto max-w-full flex-wrap justify-start">
                            <TabsTrigger value="conversa">Conversa</TabsTrigger>
                            <TabsTrigger value="automacao">Automações</TabsTrigger>
                        </TabsList>
                        <TabsContent value="conversa">{conversa}</TabsContent>
                        <TabsContent value="automacao"><Suspense fallback={carregando}><Automacao organization={organization} /></Suspense></TabsContent>
                    </Tabs>
                );
            })()}
        </div>
    );
}
