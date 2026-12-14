import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { lembrarVista } from '@/lib/organizationModules';

/**
 * Troca de vista de uma entrada do menu do órgão (Lista e Quadro, ou Visão geral e Resumos).
 * A vista escolhida aqui fica lembrada neste navegador: o menu e os links para um registro
 * (tarefas, análise preliminar, busca, Panorama) passam a abrir nela (ver Organization.jsx).
 */
export default function VistasDaAba({ tab, activeTab, orgId }) {
    if (!tab?.vistas) return null;
    return (
        <nav aria-label={`Vistas de ${tab.label}`} className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {tab.vistas.map((v) => {
                const ativa = v.key === activeTab;
                return (
                    <Link key={v.key} to={`/Organization?id=${orgId}&tab=${encodeURIComponent(v.key)}`} onClick={() => lembrarVista(tab, v.key)} aria-current={ativa ? 'page' : undefined}
                        className={cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                            ativa ? 'bg-primary text-primary-foreground' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800')}>
                        {v.rotulo}
                    </Link>
                );
            })}
        </nav>
    );
}
