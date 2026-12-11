import React from 'react';
import { useEstruturaMembro } from '@/hooks/useEstruturaMembro';
import UnidadesDoUsuario from '@/components/secretaria/UnidadesDoUsuario';

/**
 * Estrutura e equipes vista por qualquer membro, nas Informações Gerais do
 * órgão: organograma, unidades com as equipes e pedido de lotação. Quem gere
 * uma unidade tem um atalho para Painel › Minhas unidades. Vale com o Processo Eletrônico ligado
 * ou não; sem órgão interno nem unidade, não aparece.
 */
export default function EstruturaDoMembro({ orgId }) {
    const q = useEstruturaMembro(orgId);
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
