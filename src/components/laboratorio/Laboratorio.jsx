import React, { Suspense, lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Bot, BookOpen, Check, Circle, FlaskConical, Loader2, PanelRightOpen, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { useBranding } from '@/lib/BrandingContext';
import { hasOrgPermission } from '@/constants/orgPermissions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SeloPiloto, Situacao, useLabEstado } from './comum';
import { MostrarAgenteEscondido } from './AgenteNaTela';
import { useAuth } from '@/lib/FirebaseAuthContext';
import GuiaLaboratorio from './GuiaLaboratorio';
import { passosImplantacao, proximoPasso } from '@/lib/labConfigGrupos';

const Acervo = lazy(() => import('./Acervo'));
const Assistente = lazy(() => import('./Assistente'));
const Automacao = lazy(() => import('./Automacao'));

/**
 * Início do Laboratório (docs/LABORATORIO.md): o que está ligado no órgão,
 * se a plataforma permite e o que falta configurar. PC primeiro.
 */
export default function Laboratorio({ organization, membership, onGoToAdmin }) {
    const { nome, acervo: nomeAcervo } = useBranding().modulos.laboratorio;
    const q = useLabEstado(organization?.id);
    const { user } = useAuth();
    // "Abrir em tela cheia" do Agente na tela chega com ?conversa=ID.
    const [params] = useSearchParams();
    const conversaUrl = /^[A-Za-z0-9_-]{1,64}$/.test(params.get('conversa') || '') ? params.get('conversa') : null;
    const podeConfigurar = ['configure_assistente', 'configure_acervo', 'configure_laboratorio'].some((k) => hasOrgPermission(membership, k));
    // Quem não usa o assistente abre no acervo (não numa tela que só diz "sem atribuição").
    const podeUsar = hasOrgPermission(membership, 'laboratorio_usar');
    const podeAutomacao =hasOrgPermission(membership, 'laboratorio_usar') || hasOrgPermission(membership, 'laboratorio_scripts');
    // A aba fica no endereço (&lab=): recarregar, voltar ou mandar o link abre a mesma. Abrir uma
    // conversa pelo endereço (?conversa=) volta ao Assistente.
    const [, setParams] = useSearchParams();
    const pedida = ['assistente', 'acervo', 'automacao', 'inicio'].includes(params.get('lab')) ? params.get('lab') : null;
    const aba = conversaUrl ? 'assistente' : pedida;
    const setAba = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set('lab', v); n.delete('conversa'); return n; }, { replace: true });

    if (q.isLoading) {
        return <div role="status" className="py-8 flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</div>;
    }
    if (q.isError) return <ErroQuery q={q} />;

    const e = q.data;
    const lab = e.laboratorio;
    const submodulos = [
        { key: 'acervo', icon: BookOpen, titulo: nomeAcervo, texto: 'Biblioteca de documentos do órgão, com classificação, ementa e busca.', ligado: lab.acervo.ativo },
        { key: 'assistente', icon: Bot, titulo: 'Assistente', texto: 'Conversa que consulta o acervo e os módulos do órgão e, com atribuição, age neles.', ligado: lab.assistente.ativo },
        { key: 'agente_tela', icon: PanelRightOpen, titulo: 'Agente na tela', texto: 'O assistente num painel flutuante sobre qualquer página.', ligado: lab.agente_tela.ativo },
    ];
    // Mesma lista de Início da configuração (src/lib/labConfigGrupos.js).
    const passos = passosImplantacao(e);
    const proximo = proximoPasso(e);
    const acervoAberto = lab.ativo && lab.acervo.ativo && e.disponivel;
    const assistenteAberto = lab.ativo && lab.assistente.ativo && e.disponivel;
    const abertas = [assistenteAberto && 'assistente', acervoAberto && 'acervo', assistenteAberto && podeAutomacao && 'automacao'].filter(Boolean);
    const abaAtual = abertas.includes(aba) ? aba : (assistenteAberto && (podeUsar || !acervoAberto) ? 'assistente' : acervoAberto ? 'acervo' : 'inicio');
    // "Configurar" leva à configuração do que está na tela (a aba do Acervo abre o grupo Acervo, e assim por diante).
    const configDaAba = { assistente: 'assistente', acervo: 'acervo', automacao: 'automacao' }[abaAtual];

    const cabecalho = (
        <header className="flex flex-wrap items-center gap-3">
            <FlaskConical className="w-6 h-6 text-indigo-600 dark:text-indigo-300" aria-hidden />
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{nome}</h2>
            <SeloPiloto situacao={e.situacao} />
            <GuiaLaboratorio orgId={organization.id} className="ml-auto" onIr={podeConfigurar ? (abaConfig) => onGoToAdmin?.(abaConfig) : undefined} />
            {podeConfigurar && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onGoToAdmin?.(configDaAba)}
                    title={configDaAba ? `Abre a configuração de ${configDaAba === 'acervo' ? nomeAcervo : configDaAba === 'automacao' ? 'Automação' : 'Assistente'}` : undefined}>
                    <Settings className="w-4 h-4" aria-hidden /> Configurar
                </Button>
            )}
        </header>
    );
    // O que falta para a IA responder, no alto, com o atalho ao passo (em vez de uma aba à parte).
    const aviso = proximo && lab.ativo && e.disponivel && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-700 dark:bg-amber-950">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
            <p className="min-w-[16rem] flex-1 text-sm text-amber-950 dark:text-amber-100">
                <span className="font-semibold">A IA ainda não está pronta: falta {proximo.titulo.toLowerCase()}.</span>{' '}
                {podeConfigurar
                    ? `Passo ${passos.filter((p) => p.obrigatorio && p.feito).length + 1} de ${passos.filter((p) => p.obrigatorio).length}. Enquanto isso, ${assistenteAberto ? 'o assistente não responde e ' : ''}a análise com IA não roda.`
                    : 'Quem configura o assistente ou o acervo resolve. O que não usa IA (listar, abrir e buscar por palavras) funciona normalmente.'}
            </p>
            {podeConfigurar && <Button size="sm" onClick={() => onGoToAdmin?.(proximo.aba)}>Configurar agora</Button>}
        </div>
    );
    const carregando = <div role="status" className="py-4 text-slate-600 dark:text-slate-300">Carregando…</div>;
    const inicio = (
        <div className="space-y-6">
            <section aria-labelledby="lab-sub" className="space-y-3">
                <h3 id="lab-sub" className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Partes do {nome}</h3>
                <ul className="grid gap-3 md:grid-cols-3">
                    {submodulos.map((s) => (
                        <li key={s.key} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex items-center gap-2">
                                <s.icon className="w-5 h-5 text-indigo-600 dark:text-indigo-300" aria-hidden />
                                <span className="font-semibold text-slate-900 dark:text-white">{s.titulo}</span>
                                <span className="ml-auto"><Situacao ligado={s.ligado} /></span>
                            </div>
                            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{s.texto}</p>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="lab-passos" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 id="lab-passos" className="font-semibold text-slate-900 dark:text-white">Implantação</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    Nada usa inteligência artificial sem provedor, chave e orçamento configurados. Se não está configurado, não existe.
                </p>
                <ol className="mt-3 space-y-2">
                    {passos.map((p) => (
                        <li key={p.id} className="flex items-center gap-2 text-sm">
                            {p.feito
                                ? <Check className="mt-0.5 w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-label="Feito" />
                                : <Circle className="mt-0.5 w-4 h-4 text-slate-400" aria-label="A fazer" />}
                            <span className={p.feito ? 'text-slate-700 dark:text-slate-200' : 'text-slate-900 dark:text-white'}>
                                {p.titulo}{!p.obrigatorio && <span className="text-slate-500 dark:text-slate-400"> (opcional)</span>}
                            </span>
                            {podeConfigurar && !p.feito && p.aba !== 'modulo' && <Button size="sm" variant="outline" className="h-7" onClick={() => onGoToAdmin?.(p.aba)}>Configurar</Button>}
                        </li>
                    ))}
                </ol>
                {!podeConfigurar && (
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Quem configura é a pessoa com a atribuição "Configurar o assistente" ou "Configurar o acervo".</p>
                )}
            </section>
        </div>
    );

    return (
        <div className="max-w-6xl space-y-6">
            {cabecalho}
            {!e.disponivel && (
                <Alert><AlertDescription>{e.motivo} O que já existe continua guardado.</AlertDescription></Alert>
            )}
            {(acervoAberto || assistenteAberto) && aviso}
            {acervoAberto || assistenteAberto ? (
                <Tabs value={abaAtual} onValueChange={setAba}>
                    <TabsList className="h-auto max-w-full flex-wrap justify-start">
                        {assistenteAberto && <TabsTrigger value="assistente">Assistente</TabsTrigger>}
                        {acervoAberto && <TabsTrigger value="acervo">{nomeAcervo}</TabsTrigger>}
                        {assistenteAberto && podeAutomacao && <TabsTrigger value="automacao">Automação</TabsTrigger>}
                    </TabsList>
                    {assistenteAberto && (
                        <TabsContent value="assistente">
                            {lab.agente_tela.ativo && user?.uid && <div className="mb-2"><MostrarAgenteEscondido orgId={organization.id} uid={user.uid} /></div>}
                            <Suspense fallback={carregando}><Assistente organization={organization} conversaInicial={conversaUrl} /></Suspense>
                        </TabsContent>
                    )}
                    {acervoAberto && (
                        <TabsContent value="acervo">
                            <Suspense fallback={carregando}><Acervo organization={organization} nomeAcervo={nomeAcervo} /></Suspense>
                        </TabsContent>
                    )}
                    {assistenteAberto && podeAutomacao && (
                        <TabsContent value="automacao">
                            <Suspense fallback={carregando}><Automacao organization={organization} /></Suspense>
                        </TabsContent>
                    )}
                </Tabs>
            ) : inicio}
        </div>
    );
}
