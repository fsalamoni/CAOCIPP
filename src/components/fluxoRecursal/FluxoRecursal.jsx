import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { HelpCircle, LayoutDashboard, Loader2, Search, Settings, Table2, Upload, Workflow, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createPageUrl } from '@/utils';
import { secConfig, secProcesso } from '@/services/secretariaService';
import { useSinalProcessos } from '@/hooks/useSinalProcessos';
import { FLUXO_RECURSAL_TABS } from '@/lib/organizationModules';
import { configDe, diasAte, etiquetasDoCaso, fluxoAtivo, ordenarCasos, prazoDoCaso } from '@/lib/fluxoRecursal';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { ProvedorRegistros } from '@/components/secretaria/SeletorRegistro';
import { integracoesLigadas } from '@/lib/camposProcesso';
import { NovoProcesso } from '@/pages/ProcessoEletronico';
import PainelFluxo from './PainelFluxo';
import { Etiqueta } from './comum';
import PlanilhaFluxo from './PlanilhaFluxo';
import ResumoCaso from './ResumoCaso';
import AcoesEmBloco, { useSelecaoEmBloco } from '@/components/secretaria/AcoesEmBloco';
const ProcessoView = lazy(() => import('@/components/secretaria/ProcessoView'));
const ImportarCasos = lazy(() => import('./ImportarCasos'));
const ImportarBase = lazy(() => import('./ImportarBase'));

const Carregando = ({ texto = 'Carregando…' }) => (
    <div role="status" className="py-6 flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {texto}</div>
);

const FILTROS = [
    ['comigo', 'Comigo'],
    ['prazo', 'Prazo próximo'],
    ['vencidos', 'Vencidos'],
    ['urgentes', 'Urgentes'],
];

const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Fluxo Recursal: painel (kanban) e planilha dos casos. Cada caso é um
 * processo eletrônico de um tipo do módulo; abrir o caso mostra a tela do
 * processo (rito, ações, documentos e minutas, timeline e PDF).
 */
export default function FluxoRecursal({ organization, vista }) {
    const orgId = organization.id;
    const [params, setParams] = useSearchParams();
    const procId = params.get('p');
    const cfg = configDe(organization);
    const ativo = fluxoAtivo(organization);
    const estadoQ = useQuery({ queryKey: ['sec-estado', orgId], queryFn: () => secConfig(orgId, 'estado'), enabled: ativo, staleTime: 60000 });
    const estado = estadoQ.data;
    useSinalProcessos(orgId, ativo && !!estado?.enabled);
    // Arquivados (a base importada, sobretudo) só na planilha e quando pedidos.
    const [arquivados, setArquivados] = useState(false);
    const verArquivados = arquivados && vista !== 'painel';
    const casosQ = useQuery({
        queryKey: ['sec-processos', orgId, 'fluxo', verArquivados],
        queryFn: () => secProcesso(orgId, 'listarFluxo', verArquivados ? { arquivados: true } : {}),
        // Junto com o estado, não depois dele (o órgão já diz se o módulo está ligado): uma ida
        // ao servidor a menos ao abrir. Fica no cache por 30 min: voltar de um caso ou de outra
        // aba mostra a lista na hora e atualiza por trás.
        enabled: ativo && !procId,
        staleTime: 15000,
        gcTime: 30 * 60 * 1000,
    });
    const [busca, setBusca] = useState('');
    const [filtros, setFiltros] = useState([]);
    const [etiqueta, setEtiqueta] = useState('');
    const [unidade, setUnidade] = useState('');
    const [importar, setImportar] = useState(false);
    const [importarBase, setImportarBase] = useState(false);
    const [rapido, setRapido] = useState(null); // caso na visualização rápida (lateral)
    const alternar = (k) => setFiltros((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]));

    const abrir = (id) => {
        const n = new URLSearchParams(params);
        if (id) n.set('p', id); else n.delete('p');
        setRapido(null);
        setParams(n);
    };

    const casos = useMemo(() => {
        const lista = casosQ.data?.casos || [];
        const limite = cfg.prazo_cores.faixas.length ? Math.max(...cfg.prazo_cores.faixas.map((f) => f.dias)) : 5;
        const t = norm(busca.trim());
        return ordenarCasos(cfg, lista.filter((c) => {
            if (t && !norm([c.numero, c.assunto, c.fase_nome, ...(c.campos || []).map((x) => x.texto)].join(' ')).includes(t)) return false;
            if (unidade && c.unidade_atual !== unidade) return false;
            if (etiqueta && !etiquetasDoCaso(cfg, c).some((e) => `${e.campo}=${e.valor}` === etiqueta)) return false;
            const dias = diasAte(prazoDoCaso(cfg, c));
            if (filtros.includes('comigo') && c.responsavel_uid !== estado?.uid) return false;
            if (filtros.includes('prazo') && !(dias !== null && dias >= 0 && dias <= limite)) return false;
            if (filtros.includes('vencidos') && !(dias !== null && dias < 0 && c.status === 'em_tramitacao')) return false;
            if (filtros.includes('urgentes') && !c.urgente) return false;
            return true;
        }));
    }, [casosQ.data, busca, filtros, etiqueta, unidade, organization?.fluxoRecursal, estado?.uid]);
    // Ações em bloco (gestor da unidade ou administração): a mesma seleção no painel e na planilha.
    const selecao = useSelecaoEmBloco(estado, casos);

    if (!ativo) {
        return (
            <div className="py-2 space-y-3 max-w-xl">
                <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Fluxo Recursal desligado</h1>
                <p className="text-slate-600 dark:text-slate-300">
                    {organization?.secretariaConfig?.enabled !== true
                        ? 'O Fluxo Recursal usa o rito do Processo Eletrônico, que está desligado neste órgão.'
                        : 'O responsável pelo órgão liga o módulo em Painel Administrativo, Fluxo Recursal.'}
                </p>
            </div>
        );
    }
    if (estadoQ.isLoading) return <Carregando texto="Carregando o Fluxo Recursal…" />;
    if (estadoQ.error) return <ErroQuery q={estadoQ} />;
    if (!estado?.enabled) return <p className="py-4 text-slate-600 dark:text-slate-300">O Processo Eletrônico deste órgão está desligado ou suspenso.</p>;

    if (procId) {
        return (
            <ProvedorRegistros orgId={orgId} ligadas={integracoesLigadas(estado)} unidades={estado.unidades} listas={estado.listas}>
                <Suspense fallback={<Carregando />}>
                    <ProcessoView orgId={orgId} procId={procId} estado={estado} onVoltar={() => abrir(null)} rotuloVoltar="Casos" />
                </Suspense>
            </ProvedorRegistros>
        );
    }

    const opcoesEtiqueta = [...new Map(cfg.etiquetas.map((e) => [`${e.campo}=${e.valor}`, e])).values()];
    const unidadesComCasos = estado.unidades.filter((u) => (casosQ.data?.casos || []).some((c) => c.unidade_atual === u.id));
    const outraVista = vista === 'painel'
        ? { tab: FLUXO_RECURSAL_TABS.planilha, rotulo: 'Planilha', icone: Table2 }
        : { tab: FLUXO_RECURSAL_TABS.painel, rotulo: 'Painel', icone: LayoutDashboard };
    const temFiltro = busca || filtros.length || etiqueta || unidade;

    return (
        <ProvedorRegistros orgId={orgId} ligadas={integracoesLigadas(estado)} unidades={estado.unidades} listas={estado.listas}>
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <div className="flex items-center gap-3 min-w-0">
                        <Workflow className="w-6 h-6 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden />
                        <div className="min-w-0">
                            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{vista === 'painel' ? 'Painel do Fluxo Recursal' : 'Fluxo Recursal'}</h1>
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                {cfg.modo === 'painel' ? 'Os casos andam por aqui, pelo rito do Processo Eletrônico.' : 'Os casos andam por aqui e também nas listas do Processo Eletrônico.'}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="ghost" size="icon" aria-label="Ajuda do Fluxo Recursal">
                            <Link to={`${createPageUrl('Help')}#fluxo-recursal`}><HelpCircle className="w-5 h-5" aria-hidden /></Link>
                        </Button>
                        <Button asChild variant="outline" className="gap-2">
                            <Link to={`${createPageUrl('Organization')}?id=${orgId}&tab=${outraVista.tab}`}><outraVista.icone className="w-4 h-4" aria-hidden /> {outraVista.rotulo}</Link>
                        </Button>
                        {estado.minhasUnidades.length > 0 && (
                            <Button variant="outline" className="gap-2" onClick={() => setImportar(true)}><Upload className="w-4 h-4" aria-hidden /> Importar</Button>
                        )}
                        {estado.isAdmin && (
                            <Button variant="outline" className="gap-2" onClick={() => setImportarBase(true)}><Upload className="w-4 h-4" aria-hidden /> Importar a base</Button>
                        )}
                        {estado.isAdmin && (
                            <Button asChild variant="outline" className="gap-2" aria-label="Configurar o Fluxo Recursal">
                                <Link to={`${createPageUrl('Organization')}?id=${orgId}&tab=admin&secao=fluxo_recursal`}><Settings className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">Configurar</span></Link>
                            </Button>
                        )}
                        <NovoProcesso orgId={orgId} estado={estado} onCriado={abrir} tiposPermitidos={cfg.tipos} rotulo="Novo caso" />
                    </div>
                </div>

                {estado.minhasUnidades.length === 0 && (
                    <p role="status" className="rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/50 p-3 text-sm text-indigo-900 dark:text-indigo-100">
                        Você não está lotado em nenhuma unidade do órgão: vê os casos que o rito deixa ver, mas não cadastra nem movimenta. Peça lotação ao gestor da unidade.
                    </p>
                )}

                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtros">
                    <div className="relative w-full sm:w-72">
                        <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
                        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Número, processo, assunto…" className="pl-8" aria-label="Buscar casos" />
                    </div>
                    {FILTROS.map(([k, rotulo]) => (
                        <Button key={k} size="sm" variant={filtros.includes(k) ? 'default' : 'outline'} aria-pressed={filtros.includes(k)} onClick={() => alternar(k)}>{rotulo}</Button>
                    ))}
                    {opcoesEtiqueta.length > 0 && (
                        <select aria-label="Etiqueta" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} className="h-9 rounded-md border border-input bg-transparent dark:bg-slate-900 px-2 text-sm">
                            <option value="">Todas as etiquetas</option>
                            {opcoesEtiqueta.map((e) => <option key={`${e.campo}=${e.valor}`} value={`${e.campo}=${e.valor}`}>{e.rotulo || e.valor}</option>)}
                        </select>
                    )}
                    {unidadesComCasos.length > 1 && (
                        <select aria-label="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} className="h-9 rounded-md border border-input bg-transparent dark:bg-slate-900 px-2 text-sm">
                            <option value="">Todas as unidades</option>
                            {unidadesComCasos.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                        </select>
                    )}
                    {vista !== 'painel' && (
                        <Button size="sm" variant={arquivados ? 'default' : 'outline'} aria-pressed={arquivados} onClick={() => setArquivados((v) => !v)}>Arquivados</Button>
                    )}
                    {temFiltro && (
                        <Button size="sm" variant="ghost" className="gap-1" onClick={() => { setBusca(''); setFiltros([]); setEtiqueta(''); setUnidade(''); }}><X className="w-4 h-4" aria-hidden /> Limpar</Button>
                    )}
                    <span className="text-sm text-slate-600 dark:text-slate-400 ml-auto" role="status">{casosQ.isSuccess ? `${casos.length} ${casos.length === 1 ? 'caso' : 'casos'}` : ''}</span>
                </div>
                {opcoesEtiqueta.length > 0 && (
                    <div className="flex flex-wrap gap-1.5" aria-label="Legenda das etiquetas">
                        {opcoesEtiqueta.map((e) => <Etiqueta key={`${e.campo}=${e.valor}`} e={e} />)}
                    </div>
                )}

                <AcoesEmBloco orgId={orgId} estado={estado} selecao={selecao} />
                {casosQ.isLoading ? <Carregando texto="Carregando os casos…" />
                    : casosQ.error ? <ErroQuery q={casosQ} />
                        : vista === 'painel'
                            ? <PainelFluxo orgId={orgId} cfg={cfg} casos={casos} estado={estado} onAbrir={abrir} onVer={setRapido} selecao={selecao} />
                            : <PlanilhaFluxo orgId={orgId} cfg={cfg} casos={casos} estado={estado} onAbrir={abrir} onVer={setRapido} selecao={selecao} />}
                {casosQ.data?.truncado && <p className="text-sm text-amber-800 dark:text-amber-300" role="status">A lista passou do limite e mostra só parte dos casos. Use a busca e os filtros.</p>}
            </div>
            <ResumoCaso orgId={orgId} procId={rapido} cfg={cfg} caso={(casosQ.data?.casos || []).find((c) => c.id === rapido)} estado={estado} onFechar={() => setRapido(null)} onAbrir={abrir} />
            {importar && (
                <Suspense fallback={null}>
                    <ImportarCasos orgId={orgId} cfg={cfg} estado={estado} casos={casosQ.data?.casos || []} onFechar={() => setImportar(false)} />
                </Suspense>
            )}
            {importarBase && (
                <Suspense fallback={null}>
                    <ImportarBase orgId={orgId} cfg={cfg} estado={estado} onFechar={() => setImportarBase(false)} />
                </Suspense>
            )}
        </ProvedorRegistros>
    );
}
