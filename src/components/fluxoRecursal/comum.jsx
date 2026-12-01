import React from 'react';
import { CalendarClock } from 'lucide-react';
import { corDoPrazo, dataBr, diasAte, prazoDoCaso, temaDaEtiqueta } from '@/lib/fluxoRecursal';

const CORES_ETIQUETA = 'bg-[var(--fr-e-bg)] text-[var(--fr-e-tx)] border-[var(--fr-e-bd)] dark:bg-[var(--fr-e-bg-d)] dark:text-[var(--fr-e-tx-d)] dark:border-[var(--fr-e-bd-d)]';

/** Etiqueta do caso na cor escolhida pelo órgão (texto e borda calculados para ficar legível). */
export function Etiqueta({ e }) {
    return (
        <span style={temaDaEtiqueta(e.cor)} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${CORES_ETIQUETA}`}>
            {e.rotulo || e.valor}
        </span>
    );
}

/** Texto do prazo: "vence hoje", "em 3 dias", "vencido há 2 dias". */
export function textoPrazo(dias) {
    if (dias === null || dias === undefined) return '';
    if (dias === 0) return 'vence hoje';
    if (dias > 0) return dias === 1 ? 'em 1 dia' : `em ${dias} dias`;
    return dias === -1 ? 'vencido há 1 dia' : `vencido há ${-dias} dias`;
}

/** Selo do prazo na cor da faixa configurada (fora das faixas, neutro). */
export function SeloPrazo({ cfg, caso }) {
    const data = prazoDoCaso(cfg, caso);
    if (!data) return null;
    const dias = diasAte(data);
    const corre = caso.status === 'em_tramitacao';
    const cor = corre ? corDoPrazo(cfg, dias) : null;
    return (
        <span style={cor ? temaDaEtiqueta(cor) : undefined} title={`Prazo: ${dataBr(data)}`}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-medium ${cor ? CORES_ETIQUETA : 'border-slate-200 text-slate-700 dark:border-slate-600 dark:text-slate-200'}`}>
            <CalendarClock className="w-3 h-3" aria-hidden /> {dataBr(data)}{corre ? ` · ${textoPrazo(dias)}` : ''}
        </span>
    );
}
