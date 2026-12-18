import React, { useMemo } from 'react';
import { Users } from 'lucide-react';
import { resumoDosReus, avisoVariosReus } from '@/lib/jurimetriaEngine';

/**
 * Aviso de que há júris com mais de um réu no recorte: com a contagem por réu,
 * o número de resultados pode ser maior que o de processos. Some quando todo
 * júri do recorte tem um réu só.
 */
export default function AvisoVariosReus({ juris, analysis, className = '' }) {
    const texto = useMemo(() => avisoVariosReus(resumoDosReus(juris, analysis)), [juris, analysis]);
    if (!texto) return null;
    return (
        <p
            role="note"
            className={`flex items-start gap-2 rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-xs text-sky-900 dark:text-sky-200 ${className}`}
        >
            <Users className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
                {texto} Para ver quais são, use o filtro <em>Vários réus</em> na aba Júris ou a
                dimensão <em>Quantidade de réus</em> nos Relatórios dinâmicos.
            </span>
        </p>
    );
}
