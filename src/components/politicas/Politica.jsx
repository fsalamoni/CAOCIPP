import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Logo from '@/components/Logo';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { useBranding } from '@/lib/BrandingContext';
import { cn } from '@/lib/utils';

// Páginas públicas de políticas (docs/POLITICAS.md). Abrem sem login; logado, o
// Layout põe o menu ao redor. O texto descreve o que o código faz hoje; papéis
// da LGPD: órgão usuário controlador, autor da plataforma operador.

export const POLITICAS = [
    { pagina: 'Terms', rotulo: 'Termos de uso' },
    { pagina: 'Privacidade', rotulo: 'Privacidade e LGPD' },
    { pagina: 'Cookies', rotulo: 'Cookies e armazenamento' },
    { pagina: 'Acessibilidade', rotulo: 'Acessibilidade' },
];

/** Data da versão destas páginas (mudar junto com o texto). */
export const VERSAO_POLITICAS = '08/12/2026';

/**
 * Canal da plataforma: o suporte cadastrado em Admin › Identidade (platformConfig/branding.suporte).
 * Sem suporte cadastrado, o canal é a administração do órgão, que todo usuário tem.
 */
export function CanalContato() {
    const { suporte } = useBranding();
    const meios = [
        suporte?.email && <a key="e" href={`mailto:${suporte.email}`}>{suporte.email}</a>,
        suporte?.telefone && <span key="t">{suporte.telefone}</span>,
        suporte?.site && <a key="s" href={suporte.site} target="_blank" rel="noopener noreferrer">{suporte.site.replace(/^https:\/\//, '')}</a>,
    ].filter(Boolean);
    if (!meios.length) return <span>Canal da plataforma: a administração do seu órgão, que encaminha ao autor do SIGO.</span>;
    return <span>Canal da plataforma: {meios.reduce((acc, m, i) => (i ? [...acc, ' · ', m] : [m]), [])}.</span>;
}

export function Secao({ id, titulo, children }) {
    return (
        <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-24 space-y-3">
            <h2 id={`${id}-titulo`} className="text-xl font-semibold text-slate-900 dark:text-white">{titulo}</h2>
            <div className="space-y-3 text-slate-700 dark:text-slate-200 leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-slate-950 dark:[&_a:hover]:text-white">
                {children}
            </div>
        </section>
    );
}

/** Links das políticas para rodapés e telas de entrada. */
export function LinksPoliticas({ className }) {
    return (
        <nav aria-label="Políticas da plataforma" className={cn('flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm', className)}>
            {POLITICAS.map((p) => (
                <Link key={p.pagina} to={`/${p.pagina}`} className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-white">{p.rotulo}</Link>
            ))}
        </nav>
    );
}

export default function Politica({ pagina, titulo, resumo, children }) {
    const { isAuthenticated } = useAuth();
    const { nome_curto } = useBranding();
    const { hash } = useLocation();
    // Link com âncora (/Privacidade#ia) leva à seção; o roteador sozinho não rola.
    useEffect(() => {
        if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
    }, [hash, pagina]);
    return (
        <div className={cn(!isAuthenticated && 'min-h-screen bg-slate-50 dark:bg-slate-950 px-4 py-6 sm:py-10')}>
            <div className="max-w-4xl mx-auto space-y-6">
                {!isAuthenticated && (
                    <header className="flex items-center justify-between gap-3">
                        <Link to="/" aria-label={`Início do ${nome_curto}`}><Logo size="md" showText /></Link>
                        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200 underline underline-offset-2">
                            <ArrowLeft className="w-4 h-4" aria-hidden />Entrar
                        </Link>
                    </header>
                )}
                <nav aria-label="Políticas" className="flex flex-wrap gap-2">
                    {POLITICAS.map((p) => (
                        <Link
                            key={p.pagina} to={`/${p.pagina}`} aria-current={p.pagina === pagina ? 'page' : undefined}
                            className={cn(
                                'rounded-full border px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                                p.pagina === pagina
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                            )}
                        >{p.rotulo}</Link>
                    ))}
                </nav>
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">{titulo}</h1>
                    <p className="text-slate-600 dark:text-slate-300">{nome_curto} · versão de {VERSAO_POLITICAS}</p>
                    {resumo && <p className="mt-3 text-slate-700 dark:text-slate-200">{resumo}</p>}
                </div>
                <article className="space-y-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-8">
                    {children}
                </article>
            </div>
        </div>
    );
}
