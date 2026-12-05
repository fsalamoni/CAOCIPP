// "O que este órgão tem": cada módulo ligado no órgão que a pessoa pode abrir,
// com o que serve e as páginas dele. Para quem administra, também o que está
// disponível na plataforma mas desligado aqui. Documentação: docs/INICIO.md.
import React from 'react';
import { Link } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { orgTabUrl, BUILTIN_MODULE_META, resolveBuiltinModules } from '@/lib/organizationModules';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';

const NOMES = {
    processes: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias', jurimetria: 'Jurimetria', panorama: 'Panorama',
    summary: 'Resumos Inteligentes', calendar: 'Calendário', fluxo_recursal: 'Fluxo Recursal', secretaria: 'Processo Eletrônico',
};
const PARA_QUE = {
    processes: 'Pedidos de consulta, do cadastro à pasta: distribuição, elaboração, revisão.',
    expedientes: 'Expedientes administrativos e o andamento de cada um.',
    parcerias: 'Convênios e termos, aditivos, vigência e avisos de renovação.',
    jurimetria: 'Base de júris do órgão, relatórios e exportação.',
    panorama: 'Bases analíticas importadas de planilha, com painel e relatórios.',
    summary: 'Indicadores e gráficos consolidados do órgão.',
    calendar: 'Datas e prazos de todos os módulos num calendário.',
    fluxo_recursal: 'Casos recursais em painel e planilha, cada um um processo eletrônico.',
    secretaria: 'Processos com rito, autos, prazos, comunicações e assinaturas.',
    laboratorio: 'Acervo do órgão e assistente com inteligência artificial.',
    core: 'Configuração do órgão: pessoas, módulos, regras e dados.',
};

/**
 * @param {{org: object, tabs: object[], contagens?: Record<string, string>, podeAdmin?: boolean}} props
 *   contagens: texto curto por módulo (ex.: { processes: '12 abertas' }).
 */
export default function ModulosDoOrgao({ org, tabs, contagens = {}, podeAdmin = false }) {
    const parceriasOn = useFlag(FEATURE_FLAGS.PARCERIAS.key);
    const jurimetriaOn = useFlag(FEATURE_FLAGS.JURIMETRIA.key);
    const panoramaOn = useFlag(FEATURE_FLAGS.PANORAMA.key);
    const customOn = useFlag(FEATURE_FLAGS.CUSTOM_ENTITIES.key);

    const grupos = [];
    for (const t of tabs) {
        if (t.key === 'info') continue;
        // O calendário e o Painel Administrativo vêm marcados como 'core' nas abas.
        const modulo = t.key === 'calendar' ? 'calendar' : t.key === 'admin' ? 'core' : t.module;
        const id = t.custom ? `custom:${t.typeId}` : modulo || t.key;
        let g = grupos.find((x) => x.id === id);
        if (!g) {
            g = { id, nome: t.custom ? t.label.replace(/^Painel de /, '') : t.key === 'admin' ? 'Painel Administrativo' : NOMES[modulo] || t.label, icone: t.icon, tabs: [], modulo };
            grupos.push(g);
        }
        g.tabs.push(t);
        // O ícone do módulo é o da lista (a última aba), não o do painel genérico.
        g.icone = t.icon;
    }

    // Desligados aqui (só faz sentido com Páginas e módulos ativo, que é onde se liga).
    const ligados = resolveBuiltinModules(org);
    const globais = { parcerias: parceriasOn, jurimetria: jurimetriaOn, panorama: panoramaOn };
    const desligados = podeAdmin && customOn
        ? BUILTIN_MODULE_META.filter((m) => !ligados[m.key] && globais[m.key] !== false && m.key !== 'fluxo_recursal').map((m) => m.label)
        : [];

    return (
        <section aria-labelledby="modulos-titulo" className="space-y-3">
            <div>
                <h2 id="modulos-titulo" className="text-base font-semibold text-slate-900 dark:text-white">O que este órgão tem</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">Os módulos ligados aqui que você pode abrir.</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {grupos.map((g) => {
                    const Icone = g.icone;
                    return (
                        <li key={g.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col">
                            <div className="flex items-start gap-3">
                                <span className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center shrink-0"><Icone className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden /></span>
                                <div className="min-w-0 flex-1">
                                    <h3 className="font-semibold text-slate-900 dark:text-white">{g.nome}</h3>
                                    <p className="text-sm text-slate-600 dark:text-slate-400">{PARA_QUE[g.modulo] || 'Página criada pelo órgão.'}</p>
                                </div>
                                {contagens[g.modulo] && <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">{contagens[g.modulo]}</span>}
                            </div>
                            <div className="mt-3 flex flex-wrap gap-2">
                                {g.tabs.map((t) => (
                                    <Link key={t.key} to={orgTabUrl(t, org.id)} className="inline-flex items-center h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 hover:border-slate-300 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                                        {t.label}
                                    </Link>
                                ))}
                            </div>
                        </li>
                    );
                })}
            </ul>
            {desligados.length > 0 && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                    <Settings className="w-4 h-4" aria-hidden />
                    Disponíveis, mas desligados neste órgão: {desligados.join(', ')}.
                    <Link to={`/Organization?id=${org.id}&tab=admin&secao=modules`} className="font-semibold text-indigo-700 dark:text-indigo-300 hover:underline">Ligar em Páginas e módulos</Link>
                </p>
            )}
        </section>
    );
}
