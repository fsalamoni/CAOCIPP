import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    AlertTriangle, Building2, CheckCircle2, ChevronRight, FileText, Gavel, Handshake, HardDrive, Loader2, RefreshCw,
    Scale, ScrollText, Siren, Users, Activity, FlaskConical, Workflow, Telescope, Search,
} from 'lucide-react';
import { getPlatformOverview } from '@/services/platformService';
import { logger } from '@/utils/logger';
import { cn } from '@/lib/utils';

// Visão geral da Administração da plataforma (super-admin). Exceção primeiro:
// o que pede atenção (ocorrências abertas, órgãos suspensos), depois quem usa,
// o volume, a adoção de cada módulo e os órgãos mais movimentados. Tudo vem de
// getPlatformOverview (count() e campos mínimos). docs/ADMIN_PLATAFORMA.md.

function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let i = 0;
    while (value >= 1024 && i < units.length - 1) {
        value /= 1024;
        i += 1;
    }
    return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

const num = (n) => new Intl.NumberFormat('pt-BR').format(n || 0);

const GRAVIDADE = {
    critica: { rotulo: 'crítica', plural: 'críticas', cor: 'bg-red-600 text-white' },
    alta: { rotulo: 'alta', plural: 'altas', cor: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200' },
    media: { rotulo: 'média', plural: 'médias', cor: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
    baixa: { rotulo: 'baixa', plural: 'baixas', cor: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
};

const MODULOS = [
    ['consultas', 'Consultas', Search],
    ['expedientes', 'Expedientes', ScrollText],
    ['parcerias', 'Parcerias', Handshake],
    ['processo_eletronico', 'Processo Eletrônico', Gavel],
    ['fluxo_recursal', 'Fluxo Recursal', Workflow],
    ['jurimetria', 'Jurimetria', Scale],
    ['panorama', 'Panorama', Telescope],
    ['laboratorio', 'Laboratório', FlaskConical],
];

const Caixa = ({ titulo, icone: Icone, acao, children, className }) => (
    <section className={cn('rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4', className)}>
        <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Icone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden /> {titulo}</h3>
            {acao}
        </div>
        {children}
    </section>
);

const Abrir = ({ onClick, children }) => (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 dark:text-indigo-300 hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded">
        {children} <ChevronRight className="w-4 h-4" aria-hidden />
    </button>
);

const Numero = ({ rotulo, valor, detalhe, alerta }) => (
    <div>
        <dt className="text-xs text-slate-600 dark:text-slate-400">{rotulo}</dt>
        <dd className={cn('text-2xl font-bold tabular-nums', alerta ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-white')}>{valor}</dd>
        {detalhe && <dd className="text-xs text-slate-500 dark:text-slate-400">{detalhe}</dd>}
    </div>
);

/** @param {{ onOpen?: (secao: string) => void }} props  Abre uma seção da administração. */
export default function PlatformOverview({ onOpen = () => {} }) {
    const [data, setData] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const load = async () => {
        setIsLoading(true);
        setError(null);
        try {
            setData(await getPlatformOverview());
        } catch (err) {
            logger.error('Falha ao carregar visão geral:', err);
            setError(err?.message || 'Erro ao carregar dados.');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    if (isLoading && !data) {
        return <div role="status" className="flex items-center justify-center py-16 gap-2 text-slate-600 dark:text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-hidden /> Carregando a visão geral…</div>;
    }
    if (error && !data) {
        return (
            <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900 p-6 text-center space-y-3">
                <p className="text-red-700 dark:text-red-300">Não deu para carregar a visão geral: {error}</p>
                <Button onClick={load} variant="outline" size="sm" className="gap-2"><RefreshCw className="w-4 h-4" aria-hidden /> Tentar de novo</Button>
            </div>
        );
    }

    const totals = data?.totals || {};
    const storage = data?.storageEstimate || { totalBytes: 0 };
    const painel = data?.painel || {};
    const orgaos = painel.orgaos || { total: totals.organizations, suspensos: 0, novos30: 0, modulos: {}, maisAtivos: [] };
    const ocorr = painel.ocorrencias || { abertas: 0, porGravidade: {}, principais: [] };
    const pessoas = painel.pessoas || {};
    const totalOrgaos = orgaos.total || totals.organizations || 0;
    const graves = (ocorr.porGravidade?.critica || 0) + (ocorr.porGravidade?.alta || 0);

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-slate-600 dark:text-slate-400">Atualizado em {new Date(data?.generatedAt).toLocaleString('pt-BR')}</p>
                <Button onClick={load} variant="outline" size="sm" className="gap-2" disabled={isLoading}>
                    <RefreshCw className={cn('w-4 h-4', isLoading && 'animate-spin')} aria-hidden /> Atualizar
                </Button>
            </div>

            {/* Precisa de atenção: ocorrências abertas e órgãos suspensos. */}
            {ocorr.abertas > 0 || orgaos.suspensos > 0 ? (
                <section aria-labelledby="atencao-titulo" className={cn('rounded-xl border p-4 space-y-3', graves ? 'border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30' : 'border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30')}>
                    <h2 id="atencao-titulo" className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <Siren className={cn('w-4 h-4', graves ? 'text-red-600' : 'text-amber-600')} aria-hidden /> Precisa de atenção
                    </h2>
                    {ocorr.abertas > 0 && (
                        <div className="space-y-2">
                            <p className="flex flex-wrap items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                                {ocorr.abertas === 1 ? '1 ocorrência sem resolver' : `${ocorr.abertas} ocorrências sem resolver`}:
                                {Object.entries(GRAVIDADE).filter(([g]) => ocorr.porGravidade?.[g]).map(([g, v]) => (
                                    <span key={g} className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', v.cor)}>{ocorr.porGravidade[g]} {ocorr.porGravidade[g] === 1 ? v.rotulo : v.plural}</span>
                                ))}
                            </p>
                            <ul className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                {ocorr.principais.map((o) => (
                                    <li key={o.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', GRAVIDADE[o.gravidade]?.cor)}>{GRAVIDADE[o.gravidade]?.rotulo}</span>
                                        <span className="flex-1 min-w-0 text-slate-800 dark:text-slate-100">{o.titulo}</span>
                                        <span className="text-xs text-slate-500 dark:text-slate-400">{o.status === 'reconhecida' ? 'reconhecida · ' : ''}{o.ultima_em ? new Date(o.ultima_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span>
                                    </li>
                                ))}
                            </ul>
                            <Abrir onClick={() => onOpen('ocorrencias')}>Ver e resolver em Ocorrências</Abrir>
                        </div>
                    )}
                    {orgaos.suspensos > 0 && (
                        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-800 dark:text-slate-100">
                            <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden />
                            {orgaos.suspensos === 1 ? '1 órgão está suspenso pela plataforma.' : `${orgaos.suspensos} órgãos estão suspensos pela plataforma.`}
                            <Abrir onClick={() => onOpen('orgs')}>Ver em Órgãos</Abrir>
                        </p>
                    )}
                </section>
            ) : (
                <p className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4" aria-hidden /> Nenhuma ocorrência aberta e nenhum órgão suspenso.
                </p>
            )}

            {/* Quem usa e quanto há. */}
            <div className="grid gap-4 lg:grid-cols-3">
                <Caixa titulo="Órgãos" icone={Building2} acao={<Abrir onClick={() => onOpen('orgs')}>Órgãos</Abrir>}>
                    <dl className="grid grid-cols-3 gap-3">
                        <Numero rotulo="No SIGO" valor={num(totalOrgaos)} />
                        <Numero rotulo="Novos (30 dias)" valor={num(orgaos.novos30)} />
                        <Numero rotulo="Suspensos" valor={num(orgaos.suspensos)} alerta={orgaos.suspensos > 0} />
                    </dl>
                </Caixa>
                <Caixa titulo="Pessoas" icone={Users} acao={<Abrir onClick={() => onOpen('users')}>Usuários</Abrir>}>
                    <dl className="grid grid-cols-3 gap-3">
                        <Numero rotulo="Contas" valor={num(totals.users)} detalhe={`${num(pessoas.novas30)} novas em 30 dias`} />
                        <Numero rotulo="Entraram (7 dias)" valor={num(pessoas.ativas7)} />
                        <Numero rotulo="Entraram (30 dias)" valor={num(pessoas.ativas30)} detalhe={totals.users ? `${Math.round(((pessoas.ativas30 || 0) / totals.users) * 100)}% das contas` : ''} />
                    </dl>
                </Caixa>
                <Caixa titulo="Movimento" icone={Activity} acao={<Abrir onClick={() => onOpen('activity')}>Movimentações</Abrir>}>
                    <dl className="grid grid-cols-3 gap-3">
                        <Numero rotulo="Vínculos" valor={num(totals.memberships)} />
                        <Numero rotulo="Registros" valor={num((totals.processes || 0) + (totals.expedientes || 0) + (totals.parcerias || 0) + (totals.juris || 0))} />
                        <Numero rotulo="Movimentações" valor={num(totals.auditLogs)} />
                    </dl>
                </Caixa>
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
                <Caixa titulo="Módulos ligados nos órgãos" icone={Gavel}>
                    <ul className="space-y-2">
                        {MODULOS.map(([k, rotulo, Icone]) => {
                            const n = orgaos.modulos?.[k] || 0;
                            const pct = totalOrgaos ? Math.round((n / totalOrgaos) * 100) : 0;
                            return (
                                <li key={k}>
                                    <div className="flex items-center justify-between text-sm mb-1">
                                        <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200"><Icone className="w-3.5 h-3.5 text-slate-400" aria-hidden /> {rotulo}</span>
                                        <span className="tabular-nums text-slate-600 dark:text-slate-300">{n} de {totalOrgaos} <span className="text-xs">({pct}%)</span></span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden>
                                        <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Órgão antigo sem a configuração de páginas conta com Consultas, Expedientes, Parcerias, Jurimetria e Panorama ligados, como ele vê. As chaves gerais ficam em Funcionalidades.</p>
                </Caixa>

                <div className="space-y-4">
                    <Caixa titulo="Órgãos mais movimentados" icone={FileText} acao={<Abrir onClick={() => onOpen('orgs')}>Todos</Abrir>}>
                        {orgaos.maisAtivos?.length ? (
                            <ol className="divide-y divide-slate-100 dark:divide-slate-800">
                                {orgaos.maisAtivos.map((o, i) => (
                                    <li key={o.id} className="flex items-center gap-3 py-2 text-sm">
                                        <span className="w-5 text-right tabular-nums text-slate-400">{i + 1}</span>
                                        <span className="flex-1 min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">{o.nome}</span>
                                        <span className="tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">{num(o.ativos)} Consultas em andamento, de {num(o.processos)}</span>
                                    </li>
                                ))}
                            </ol>
                        ) : <p className="text-sm text-slate-600 dark:text-slate-400">Ainda não há Consultas registradas nos órgãos.</p>}
                    </Caixa>

                    <Caixa titulo="Volume por módulo" icone={ScrollText}>
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <Numero rotulo="Consultas" valor={num(totals.processes)} />
                            <Numero rotulo="Expedientes" valor={num(totals.expedientes)} />
                            <Numero rotulo="Parcerias" valor={num(totals.parcerias)} />
                            <Numero rotulo="Júris" valor={num(totals.juris)} />
                        </dl>
                    </Caixa>

                    <Caixa titulo="Espaço estimado no banco" icone={HardDrive} acao={<Abrir onClick={() => onOpen('footprint')}>Armazenamento</Abrir>}>
                        <p className="text-2xl font-bold text-slate-900 dark:text-white">{formatBytes(storage.totalBytes)}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Estimativa pelo número de documentos e pelo tamanho médio de cada coleção. O valor medido está em Armazenamento.</p>
                    </Caixa>
                </div>
            </div>
        </div>
    );
}
