import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Crown, Loader2, Network, Plus, Search, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { secConfig, secProcesso } from '@/services/secretariaService';
import EstruturaOrgaos from '@/components/secretaria/Orgaos';
import GestaoUnidade, { NovaUnidade } from '@/components/secretaria/GestaoUnidade';
import { CartaoUnidade } from '@/components/secretaria/ConfiguracaoProcessoEletronico';
import { TIPOS_UNIDADE } from '@/components/secretaria/comum';
import { lotacoesDeExMembros, lotacoesPorPessoa, resumoEstrutura } from '@/lib/estruturaOrgao';

const ABAS = ['organograma', 'unidades', 'pessoas'];

/**
 * Painel Administrativo → Estrutura e equipes. Órgãos internos, unidades e a
 * equipe de cada uma valem para o órgão inteiro (Consultas, Expedientes,
 * Parcerias e Processo Eletrônico). Os dados continuam onde o Processo
 * Eletrônico os guardava (secConfig.orgaos e secUnidades): nada migra.
 * Com o PE ligado, quem também o configura vê na unidade e no órgão interno o
 * papel timbrado, os tipos e os modelos (que seguem sendo do PE).
 */
export default function EstruturaOrgao({ organization }) {
    const orgId = organization.id;
    const [params, setParams] = useSearchParams();
    const aba = ABAS.includes(params.get('aba')) ? params.get('aba') : 'organograma';
    const setAba = (v) => { const n = new URLSearchParams(params); n.set('aba', v); n.delete('unidade'); setParams(n, { replace: true }); };
    // Mesmo prefixo de chave do PE: tudo que salva na estrutura já invalida ['sec-estado', orgId].
    const q = useQuery({ queryKey: ['sec-estado', orgId, 'estrutura'], queryFn: () => secConfig(orgId, 'estrutura'), staleTime: 30_000 });
    const estado = q.data;
    const peQ = useQuery({ queryKey: ['sec-estado', orgId], queryFn: () => secConfig(orgId, 'estado'), staleTime: 60_000, enabled: estado?.pe_ativo === true });
    const estadoPE = estado?.pe_ativo && peQ.data?.enabled ? peQ.data : null;

    if (q.isLoading) return <p role="status" className="text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando a estrutura…</p>;
    if (q.error) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{q.error.message || 'Não foi possível carregar a estrutura.'}</p>;
    const r = resumoEstrutura(estado);

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="pb-3">
                    <div className="flex items-start gap-3">
                        <Network className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" aria-hidden />
                        <div className="min-w-0">
                            <CardTitle>Estrutura e equipes</CardTitle>
                            <CardDescription className="mt-1">
                                Como {estado.orgao || 'o órgão'} se organiza: órgãos internos, unidades e quem trabalha em cada uma, com a atribuição e a gestão de cada pessoa.
                                A estrutura vale para todo o órgão: Consultas, Expedientes, Parcerias e Processo Eletrônico usam as mesmas unidades e equipes.
                            </CardDescription>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <dl className="grid grid-cols-2 lg:grid-cols-5 gap-2 text-sm">
                        <Numero rotulo="Órgãos internos" valor={r.orgaos} />
                        <Numero rotulo="Unidades ativas" valor={r.unidades} />
                        <Numero rotulo="Pessoas lotadas" valor={r.lotados} />
                        <Numero rotulo="Sem lotação" valor={r.semLotacao} alerta={r.semLotacao > 0} />
                        <Numero rotulo="Pedidos de lotação" valor={r.pedidos} alerta={r.pedidos > 0} />
                    </dl>
                </CardContent>
            </Card>

            <Tabs value={aba} onValueChange={setAba} className="space-y-4">
                <TabsList className="flex w-full h-auto justify-start flex-wrap bg-slate-100 dark:bg-slate-800">
                    <TabsTrigger value="organograma" className="gap-2"><Network className="w-4 h-4" aria-hidden /> Organograma</TabsTrigger>
                    <TabsTrigger value="unidades" className="gap-2"><Building2 className="w-4 h-4" aria-hidden /> Unidades e equipes{r.pedidos > 0 && <Badge className="ml-1 bg-amber-500 hover:bg-amber-500">{r.pedidos}</Badge>}</TabsTrigger>
                    <TabsTrigger value="pessoas" className="gap-2"><Users className="w-4 h-4" aria-hidden /> Pessoas e lotações</TabsTrigger>
                </TabsList>
                <TabsContent value="organograma"><EstruturaOrgaos orgId={orgId} estado={estado} estadoPE={estadoPE} /></TabsContent>
                <TabsContent value="unidades"><Unidades orgId={orgId} estado={estado} estadoPE={estadoPE} /></TabsContent>
                <TabsContent value="pessoas"><Pessoas orgId={orgId} estado={estado} estadoPE={estadoPE} /></TabsContent>
            </Tabs>
        </div>
    );
}

function Numero({ rotulo, valor, alerta = false }) {
    return (
        <div className={`rounded-md border p-2 ${alerta ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950' : 'border-slate-200 dark:border-slate-700'}`}>
            <dt className="text-xs text-slate-600 dark:text-slate-400">{rotulo}</dt>
            <dd className="text-lg font-semibold text-slate-900 dark:text-white">{valor}</dd>
        </div>
    );
}

/** Unidade aberta pelo endereço (`&unidade=`), para links do Histórico e do PE. */
function useUnidadeAberta(estado) {
    const [params, setParams] = useSearchParams();
    const pedida = params.get('unidade');
    const [aberta, setAberta] = useState(null);
    useEffect(() => {
        if (pedida && (estado.unidades || []).some((u) => u.id === pedida)) setAberta(pedida);
    }, [pedida, estado.unidades]);
    const fechar = () => {
        setAberta(null);
        if (pedida) { const n = new URLSearchParams(params); n.delete('unidade'); setParams(n, { replace: true }); }
    };
    return [aberta, setAberta, fechar];
}

function Unidades({ orgId, estado, estadoPE }) {
    const [aberta, setAberta, fechar] = useUnidadeAberta(estado);
    const [nova, setNova] = useState(false);
    // Carga por unidade (processos eletrônicos em andamento): só para quem configura o PE.
    const cargaQ = useQuery({ queryKey: ['sec-contadores', orgId], queryFn: () => secProcesso(orgId, 'contadores'), staleTime: 60_000, enabled: !!estadoPE?.isAdmin });
    const carga = cargaQ.data?.por_unidade;
    const orgaos = estado.orgaos || [];
    // Entidade composta: agrupa por órgão interno; singular: por papel da unidade.
    const grupos = (orgaos.length
        ? [...orgaos.map((o) => [o.nome, estado.unidades.filter((u) => u.orgao_id === o.id)]), ['Ligadas direto ao órgão', estado.unidades.filter((u) => !orgaos.some((o) => o.id === u.orgao_id))]]
        : Object.keys(TIPOS_UNIDADE).map((t) => [null, estado.unidades.filter((u) => (u.tipo || 'secretaria') === t), t])
    ).filter(([, l]) => l.length);
    return (
        <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                <div className="min-w-[14rem] flex-1">
                    <CardTitle className="text-base">Unidades e equipes</CardTitle>
                    <CardDescription>
                        Cada unidade tem equipe, gestores e atribuições. Lote as pessoas, marque quem gere a unidade, admita pedidos de lotação e convide por e-mail.
                        O gestor de cada unidade também monta a própria equipe.
                    </CardDescription>
                </div>
                {estado.isAdmin && <Button size="sm" className="gap-1 shrink-0" onClick={() => setNova(true)}><Plus className="w-4 h-4" aria-hidden /> Nova unidade</Button>}
            </CardHeader>
            <CardContent className="space-y-4">
                {estado.unidades.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhuma unidade ainda. Crie a primeira (uma secretaria, um gabinete, uma assessoria) e monte a equipe.</p>}
                {grupos.map(([nome, lista, tipo]) => (
                    <section key={nome || tipo} aria-label={nome || TIPOS_UNIDADE[tipo].rotulo}>
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-2">{nome || `${TIPOS_UNIDADE[tipo].rotulo}${lista.length > 1 ? 's' : ''}`}</h3>
                        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2">
                            {lista.map((u) => <CartaoUnidade key={u.id} u={u} estado={estado} carga={carga ? carga[u.id] || 0 : undefined} onAbrir={() => setAberta(u.id)} />)}
                        </div>
                    </section>
                ))}
            </CardContent>
            {aberta && <GestaoUnidade orgId={orgId} estado={estado} estadoPE={estadoPE} unidadeId={aberta} onFechar={fechar} />}
            <NovaUnidade orgId={orgId} orgaos={orgaos} aberto={nova} onFechar={() => setNova(false)} onCriada={(id) => { setNova(false); setAberta(id); }} />
        </Card>
    );
}

/** Cada pessoa do órgão com as suas lotações; filtra quem está sem lotação. */
function Pessoas({ orgId, estado, estadoPE }) {
    const [busca, setBusca] = useState('');
    const [soSem, setSoSem] = useState(false);
    const [aberta, setAberta] = useState(null);
    const linhas = useMemo(() => lotacoesPorPessoa(estado), [estado]);
    const ex = useMemo(() => lotacoesDeExMembros(estado), [estado]);
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    const vistas = linhas.filter((l) => (!soSem || l.lotacoes.length === 0)
        && (!termo || `${l.nome} ${l.email} ${l.lotacoes.map((x) => `${x.unidade} ${x.atribuicao}`).join(' ')}`.toLocaleLowerCase('pt-BR').includes(termo)));
    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Pessoas e lotações</CardTitle>
                <CardDescription>Onde cada membro do órgão está lotado, com a atribuição e a gestão. Para mudar, abra a unidade.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="relative flex-1 min-w-[14rem] max-w-md">
                        <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
                        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa, unidade ou atribuição" className="pl-8" aria-label="Buscar pessoa, unidade ou atribuição" />
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={soSem} onChange={(e) => setSoSem(e.target.checked)} className="h-4 w-4" /> Só quem está sem lotação
                    </label>
                </div>
                {ex.length > 0 && (
                    <div role="status" className="rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-100">
                        <p className="font-medium">{ex.length === 1 ? '1 lotação é de quem já não é membro ativo do órgão.' : `${ex.length} lotações são de quem já não é membro ativo do órgão.`} Abra a unidade para tirar da equipe:</p>
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                            {[...new Map(ex.map((x) => [x.unidade_id, x])).values()].map((x) => (
                                <li key={x.unidade_id}><Button size="sm" variant="outline" onClick={() => setAberta(x.unidade_id)}>{x.unidade}</Button></li>
                            ))}
                        </ul>
                    </div>
                )}
                {vistas.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">{linhas.length ? 'Ninguém com esse filtro.' : 'O órgão ainda não tem membros.'}</p>}
                {vistas.length > 0 && (
                    <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 dark:bg-slate-800 text-left text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
                                <tr><th scope="col" className="p-2 font-semibold">Pessoa</th><th scope="col" className="p-2 font-semibold">Lotações</th></tr>
                            </thead>
                            <tbody>
                                {vistas.map((l) => (
                                    <tr key={l.uid} className="border-t border-slate-200 dark:border-slate-700 align-top">
                                        <td className="p-2 min-w-[12rem]">
                                            <p className="font-medium text-slate-900 dark:text-white">{l.nome}</p>
                                            {l.email && <p className="text-xs text-slate-600 dark:text-slate-400">{l.email}</p>}
                                        </td>
                                        <td className="p-2">
                                            {l.lotacoes.length === 0 ? <span className="text-amber-800 dark:text-amber-300">Sem lotação</span> : (
                                                <ul className="flex flex-wrap gap-1.5">
                                                    {l.lotacoes.map((x) => (
                                                        <li key={x.unidade_id}>
                                                            <button type="button" onClick={() => setAberta(x.unidade_id)}
                                                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                                                aria-label={`Abrir a unidade ${x.unidade}`}>
                                                                {x.gestor && <Crown className="w-3.5 h-3.5 text-amber-600" aria-label="Gestão" />}
                                                                <span className="font-medium">{x.unidade}</span>
                                                                {x.atribuicao && <span className="text-slate-600 dark:text-slate-400">· {x.atribuicao}</span>}
                                                                {!x.ativa && <span className="text-slate-500">(inativa)</span>}
                                                            </button>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </CardContent>
            {aberta && <GestaoUnidade orgId={orgId} estado={estado} estadoPE={estadoPE} unidadeId={aberta} onFechar={() => setAberta(null)} />}
        </Card>
    );
}
