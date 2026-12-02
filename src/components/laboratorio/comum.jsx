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

/** Situação curta de um submódulo. */
export function Situacao({ ligado }) {
    return ligado
        ? <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Ligado</span>
        : <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Desligado</span>;
}
