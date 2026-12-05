import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { labConfig } from '@/services/laboratorioService';

/** Estado do Laboratório no órgão, pelo servidor (autorização da plataforma, termo, aceite). */
export const useLabEstado = (orgId) => useQuery({
    queryKey: ['lab-estado', orgId],
    queryFn: () => labConfig(orgId, 'estado'),
    enabled: !!orgId,
    retry: false,
    staleTime: 30_000,
});

/** Selo "Piloto" enquanto a plataforma não declarar o módulo definitivo (docs/LABORATORIO.md, D8). */
export function SeloPiloto({ situacao }) {
    if (situacao === 'definitivo') return null;
    return (
        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
            title="Fase piloto: use de preferência documentos sem dados pessoais sensíveis até o RIPD ser concluído.">
            Piloto
        </span>
    );
}

/**
 * Linha do Salvar de uma configuração longa. Com mudanças não salvas ela gruda no pé da tela (sem rolar até o fim
 * para salvar) e marca `data-lab-sujo`, que a configuração usa para avisar antes de trocar de aba e perder o que mudou.
 */
export function BarraSalvar({ sujo, topo, children }) {
    // `topo`: a linha fica no alto da tela (gruda sob o cabeçalho); senão, no pé.
    const gruda = topo ? 'top-[4.5rem] lg:top-20' : 'bottom-3';
    return (
        <div data-lab-sujo={sujo ? '1' : undefined}
            className={`flex flex-wrap items-center gap-2 ${sujo ? `sticky ${gruda} z-20 rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2 shadow-lg backdrop-blur dark:border-amber-700 dark:bg-amber-950/95` : ''}`}>
            {sujo && <span role="status" className="text-sm font-medium text-amber-950 dark:text-amber-100">Há mudanças não salvas.</span>}
            {children}
        </div>
    );
}

/** Há configuração com mudanças não salvas na tela? Pergunta antes de sair dela. */
export const podeSairSemSalvar = () => !document.querySelector('[data-lab-sujo="1"]')
    || window.confirm('Há alterações não salvas nesta configuração. Sair sem salvar?');

/** Situação curta de um submódulo. */
export function Situacao({ ligado }) {
    return ligado
        ? <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Ligado</span>
        : <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Desligado</span>;
}
