import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { secConfig } from '@/services/secretariaService';
import UnidadesDoUsuario from '@/components/secretaria/UnidadesDoUsuario';

/**
 * Estrutura e equipes vista por qualquer membro, nas Informações Gerais do
 * órgão: organograma, unidades com as equipes, pedido de lotação e, para quem
 * gere uma unidade, a gestão da equipe. Vale com o Processo Eletrônico ligado
 * ou não; sem órgão interno nem unidade, não aparece.
 */
export default function EstruturaDoMembro({ orgId }) {
    const q = useQuery({
        queryKey: ['sec-estado', orgId, 'estrutura'],
        queryFn: () => secConfig(orgId, 'estrutura'),
        enabled: !!orgId,
        staleTime: 60_000,
        retry: false,
    });
    const e = q.data;
    if (!e || (!(e.unidades || []).some((u) => u.ativa) && !(e.orgaos || []).length)) return null;
    return (
        <section aria-labelledby="estrutura-membro" className="space-y-1">
            <h2 id="estrutura-membro" className="text-lg font-semibold text-slate-900 dark:text-white">Estrutura e equipes</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">Como o órgão se organiza e quem trabalha em cada unidade. Vale para Consultas, Expedientes, Parcerias e Processo Eletrônico.</p>
            <UnidadesDoUsuario orgId={orgId} estado={e} />
        </section>
    );
}
