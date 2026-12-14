import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { irParaEntrar } from '@/lib/voltar';
import OrgSuspensaAviso from '@/components/organization/OrgSuspensaAviso';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { useOrganizations, useUserPreferences } from '@/hooks/useFirestore';
import { useTrabalhoDoOrgao } from '@/hooks/useTrabalhoDoOrgao';
import { useEstrutura } from '@/hooks/useEstrutura';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ArrowDown, ArrowRight, ArrowUp, Building2, Loader2, PlusCircle, Settings2 } from 'lucide-react';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { roleLabel } from '@/constants';
import { orgTabUrl } from '@/lib/organizationModules';
import { agenda, hojeIso, maisUsados, ordenarFila, resumoDaFila, saudacao } from '@/lib/inicio';
import { Agenda, Atalhos, FilaDeTrabalho, ResumoDoDia } from '@/components/inicio/PainelInicio';

// Meu Início: o que a pessoa precisa saber e fazer hoje, em todos os seus órgãos.
// Exceção primeiro (vencidos, urgentes, o que espera decisão), uma fila única,
// a agenda dos próximos dias, os atalhos mais usados e, por órgão, o que está
// ligado e os números dela. Regras em src/lib/inicio.js; docs/INICIO.md.

// Seções que a pessoa pode esconder e reordenar (flag `custom_dashboard`),
// salvas em userPreferences.dashboardWidgets (vale para todos os órgãos).
const SECOES = [
    { key: 'resumo', label: 'Resumo do dia (os cinco números)' },
    { key: 'fila', label: 'Fila de trabalho e agenda' },
    { key: 'atalhos', label: 'Você mais usa' },
    { key: 'orgaos', label: 'Meus órgãos' },
];
const ORDEM_PADRAO = SECOES.map((s) => s.key);

export function resolverSecoes(preferences) {
    const salvo = preferences?.dashboardWidgets;
    const ocultas = new Set(Array.isArray(salvo?.hidden) ? salvo.hidden.filter((k) => ORDEM_PADRAO.includes(k)) : []);
    // Chaves antigas (total, urgent, mine, expedientes) saem; as novas entram no fim.
    const ordem = (Array.isArray(salvo?.order) ? salvo.order : []).filter((k) => ORDEM_PADRAO.includes(k));
    ORDEM_PADRAO.forEach((k) => { if (!ordem.includes(k)) ordem.push(k); });
    return { ordem, ocultas };
}

const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const dataLonga = () => new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });

/** Lê o trabalho de um órgão e entrega ao painel (hooks não podem ficar dentro de um laço). */
function ColetorDoOrgao({ org, uid, onDados }) {
    const t = useTrabalhoDoOrgao(org, uid);
    const estrutura = useEstrutura(org.id);
    const lotacoes = useMemo(() => (estrutura?.unidades || []).filter((u) => u.ativa !== false)
        .flatMap((u) => (u.lotacoes || []).filter((l) => l.uid === uid).map((l) => [u.nome, l.atribuicao].filter(Boolean).join(' · '))), [estrutura, uid]);
    const falhas = t.falhas.join('|');
    useEffect(() => {
        onDados(org.id, { itens: t.itens, isLoading: t.isLoading, falhas: t.falhas, recarregar: t.recarregar, tabs: t.tabs, papeis: t.papeis, lotacoes });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [org.id, t.itens, t.isLoading, falhas, t.tabs, t.papeis.decisoria, t.papeis.secretaria, t.papeis.assessoria, lotacoes]);
    return null;
}

export default function Dashboard() {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, userProfile, isLoadingAuth, isAuthenticated } = useAuth();
    const { organizations, suspendedOrganizations, isLoading: orgsLoading } = useOrganizations();
    const personalizavel = useFlag(FEATURE_FLAGS.CUSTOM_DASHBOARD.key);
    const { preferences, updatePreferences } = useUserPreferences();
    const [ajustes, setAjustes] = useState(false);
    const [filtro, setFiltro] = useState('todos');
    const [porOrgao, setPorOrgao] = useState({});

    const onDados = useCallback((id, d) => setPorOrgao((s) => ({ ...s, [id]: d })), []);

    useEffect(() => {
        if (!isLoadingAuth && !isAuthenticated) irParaEntrar(navigate, location);
    }, [isLoadingAuth, isAuthenticated, navigate]);

    const secoes = useMemo(() => resolverSecoes(preferences), [preferences]);
    const visiveis = personalizavel ? secoes.ordem.filter((k) => !secoes.ocultas.has(k)) : ORDEM_PADRAO;

    const hoje = hojeIso();
    const ativos = organizations.map((o) => porOrgao[o.id]).filter(Boolean);
    const itens = useMemo(() => ordenarFila(ativos.flatMap((d) => d.itens)), [ativos]);
    const carregando = ativos.length < organizations.length || ativos.some((d) => d.isLoading);
    const falhas = organizations.flatMap((o) => (porOrgao[o.id]?.falhas || []).map((f) => (organizations.length > 1 ? `${f} (${o.name})` : f)));
    const recarregar = () => ativos.forEach((d) => d.recarregar());
    const varios = organizations.length > 1;

    const atalhos = useMemo(() => organizations
        .flatMap((org, oi) => maisUsados(user?.uid, org.id, (porOrgao[org.id]?.tabs || []).filter((t) => t.key !== 'info' && t.key !== 'admin'), 6)
            .map((a, i) => ({ ...a, org, peso: a.usos * 1000 - oi * 10 - i })))
        .sort((a, b) => b.peso - a.peso).slice(0, 6), [organizations, porOrgao, user?.uid]);

    if (isLoadingAuth || orgsLoading) {
        return (
            <div role="status" className="min-h-[60vh] flex items-center justify-center gap-2 text-slate-600 dark:text-slate-300">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" aria-hidden /> Carregando seu início…
            </div>
        );
    }

    if (organizations.length === 0 && suspendedOrganizations.length > 0) {
        return <div className="max-w-3xl mx-auto p-6"><OrgSuspensaAviso orgs={suspendedOrganizations} /></div>;
    }

    if (organizations.length === 0) {
        return (
            <div className="min-h-[60vh] p-6 flex items-center justify-center text-center">
                <Card className="max-w-md w-full p-8">
                    <div className="mx-auto w-16 h-16 bg-indigo-50 dark:bg-indigo-950 rounded-full flex items-center justify-center mb-5">
                        <Building2 className="w-8 h-8 text-indigo-500 dark:text-indigo-300" aria-hidden />
                    </div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Bem-vindo(a)!</h1>
                    <p className="text-slate-600 dark:text-slate-300 mb-6">Você ainda não faz parte de nenhum órgão. Entre com o código de convite que o administrador do órgão lhe passou, ou crie um órgão novo, no seu Perfil.</p>
                    <Button onClick={() => navigate('/Profile')} className="w-full h-11 gap-2"><PlusCircle className="w-5 h-5" aria-hidden /> Ir para o Perfil</Button>
                </Card>
            </div>
        );
    }

    const r = resumoDaFila(itens, hoje);
    const nome = primeiroNome(userProfile?.platform_name || userProfile?.full_name || user?.displayName);
    const frase = carregando ? 'Reunindo o que espera por você…'
        : r.vencidos > 0 ? `${r.vencidos} ${r.vencidos === 1 ? 'prazo vencido pede' : 'prazos vencidos pedem'} atenção primeiro.`
            : r.total > 0 ? `${r.total} ${r.total === 1 ? 'item espera' : 'itens esperam'} por você${varios ? ` em ${organizations.length} órgãos` : ''}.`
                : 'Nada esperando por você agora.';

    const blocos = {
        resumo: <ResumoDoDia key="resumo" itens={itens} hoje={hoje} filtro={filtro} onFiltro={setFiltro} isLoading={carregando && itens.length === 0} />,
        fila: (
            <div key="fila" className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] items-start">
                <FilaDeTrabalho itens={itens} hoje={hoje} filtro={filtro} onFiltro={setFiltro} mostrarOrgao={varios} isLoading={carregando} falhas={falhas} onRecarregar={recarregar}
                    vazio="Consultas e Expedientes com você, Parcerias com aviso perto, processos eletrônicos da sua unidade e o que espera sua decisão aparecem aqui." />
                <div className="space-y-5">
                    <Agenda grupos={agenda(itens, hoje)} hoje={hoje} isLoading={carregando} />
                    {visiveis.includes('atalhos') && <Atalhos atalhos={atalhos} mostrarOrgao={varios} />}
                </div>
            </div>
        ),
        // Atalhos ficam ao lado da fila quando ela aparece; sozinhos, viram uma faixa.
        atalhos: visiveis.includes('fila') ? null : <Atalhos key="atalhos" atalhos={atalhos} mostrarOrgao={varios} />,
        orgaos: (
            <section key="orgaos" aria-labelledby="orgaos-titulo" className="space-y-3">
                <h2 id="orgaos-titulo" className="text-base font-semibold text-slate-900 dark:text-white">{varios ? 'Meus órgãos' : 'Meu órgão'}</h2>
                <div className={`grid gap-4 ${varios ? 'lg:grid-cols-2' : ''}`}>
                    {organizations.map((org) => <CartaoOrgao key={org.id} org={org} dados={porOrgao[org.id]} hoje={hoje} />)}
                </div>
            </section>
        ),
    };

    return (
        <div className="max-w-screen-2xl mx-auto space-y-6">
            {organizations.map((org) => <ColetorDoOrgao key={org.id} org={org} uid={user?.uid} onDados={onDados} />)}

            <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400 first-letter:uppercase">{dataLonga()}</p>
                    <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">{saudacao()}{nome ? `, ${nome}` : ''}</h1>
                    <p className="text-slate-600 dark:text-slate-300" aria-live="polite">{frase}</p>
                </div>
                {personalizavel && (
                    <Button variant="outline" size="sm" className="gap-2 shrink-0 self-start sm:self-auto" onClick={() => setAjustes(true)}>
                        <Settings2 className="w-4 h-4" aria-hidden /> Personalizar
                    </Button>
                )}
            </header>

            <OrgSuspensaAviso orgs={suspendedOrganizations} />

            {visiveis.map((k) => blocos[k])}

            {personalizavel && (
                <Dialog open={ajustes} onOpenChange={setAjustes}>
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2"><Settings2 className="w-4 h-4" aria-hidden /> Personalizar o início</DialogTitle>
                            <DialogDescription>Escolha o que aparece no seu início e em que ordem. Vale para todos os seus órgãos.</DialogDescription>
                        </DialogHeader>
                        <ul className="space-y-2">
                            {secoes.ordem.map((key, idx) => {
                                const def = SECOES.find((s) => s.key === key);
                                const oculta = secoes.ocultas.has(key);
                                const salvar = (ordem, ocultas) => updatePreferences({ dashboardWidgets: { order: ordem, hidden: [...ocultas] } });
                                const mover = (d) => { const o = [...secoes.ordem]; [o[idx], o[idx + d]] = [o[idx + d], o[idx]]; salvar(o, secoes.ocultas); };
                                return (
                                    <li key={key} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800">
                                        <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                                            <Checkbox checked={!oculta} onCheckedChange={() => { const s = new Set(secoes.ocultas); if (oculta) s.delete(key); else s.add(key); salvar(secoes.ordem, s); }} />
                                            <span className={`text-sm font-medium ${oculta ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'}`}>{def.label}</span>
                                        </label>
                                        <span className="flex gap-1 shrink-0">
                                            <Button variant="ghost" size="icon" className="h-8 w-8" disabled={idx === 0} onClick={() => mover(-1)} aria-label={`Subir "${def.label}"`}><ArrowUp className="w-4 h-4" /></Button>
                                            <Button variant="ghost" size="icon" className="h-8 w-8" disabled={idx === secoes.ordem.length - 1} onClick={() => mover(1)} aria-label={`Descer "${def.label}"`}><ArrowDown className="w-4 h-4" /></Button>
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}

const PAPEL = { decisoria: 'Decisória', secretaria: 'Secretaria', assessoria: 'Assessoria' };

/** Um órgão da pessoa: como ela está nele, o que tem ligado e os números dela ali. */
function CartaoOrgao({ org, dados, hoje }) {
    const itens = dados?.itens || [];
    const r = resumoDaFila(itens, hoje);
    const foraDaMeta = itens.filter((i) => i.selos.some((s) => s.startsWith('Passou da meta'))).length;
    const papeis = Object.entries(PAPEL).filter(([k]) => dados?.papeis?.[k]).map(([, v]) => v);
    const paginas = (dados?.tabs || []).filter((t) => t.key !== 'info');
    const numeros = [
        ['Na sua mesa', r.total, ''],
        ['Vencidos', r.vencidos, r.vencidos ? 'text-red-700 dark:text-red-300' : ''],
        ['Esperam decisão', r.decidir, r.decidir ? 'text-amber-700 dark:text-amber-300' : ''],
        ...(foraDaMeta ? [['Passaram da meta', foraDaMeta, 'text-amber-700 dark:text-amber-300']] : []),
    ];
    return (
        <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0"><Building2 className="w-5 h-5" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">{org.name}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        {[org.userRole && org.userRole !== 'member' ? roleLabel(org.userRole) : '', ...papeis].filter(Boolean).join(' · ') || 'Membro'}
                        {dados?.lotacoes?.length > 0 && <span className="block truncate" title={dados.lotacoes.join('; ')}>Lotação: {dados.lotacoes.join('; ')}</span>}
                    </p>
                </div>
                <Button asChild variant="outline" size="sm" className="gap-1 shrink-0">
                    <Link to={`/Organization?id=${org.id}&tab=info`}>Início do órgão <ArrowRight className="w-4 h-4" aria-hidden /></Link>
                </Button>
            </div>
            <dl className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {numeros.map(([rot, n, cor]) => (
                    <div key={rot} className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
                        <dt className="text-xs text-slate-600 dark:text-slate-400">{rot}</dt>
                        <dd className={`text-xl font-bold tabular-nums ${cor || 'text-slate-900 dark:text-white'}`}>{dados?.isLoading ? '…' : n}</dd>
                    </div>
                ))}
            </dl>
            {paginas.length > 0 && (
                <nav aria-label={`Páginas de ${org.name}`}>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">Ligado para você</p>
                    <ul className="flex flex-wrap gap-2">
                        {paginas.map((t) => (
                            <li key={t.key}>
                                <Link to={orgTabUrl(t, org.id)} className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                    <t.icon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden /> {t.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>
            )}
        </article>
    );
}
