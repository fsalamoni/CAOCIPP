import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SelectGroup, SelectItem, SelectLabel } from '@/components/ui/select';
import { secConfig } from '@/services/secretariaService';
import { responsaveisPorUnidade } from '@/lib/estruturaOrgao';

/**
 * Itens de um Select de responsável (Consultas, Expedientes, Parcerias),
 * agrupados pela unidade de lotação da Estrutura e equipes. Os valores são os
 * mesmos de sempre (`user_id`); sem estrutura montada, ou se ela não carregar,
 * a lista fica simples, como antes.
 */
export default function ItensResponsavel({ orgId, members, rotulo }) {
    const q = useQuery({
        queryKey: ['sec-estado', orgId, 'estrutura'],
        queryFn: () => secConfig(orgId, 'estrutura'),
        enabled: !!orgId,
        staleTime: 60_000,
        retry: false,
    });
    const grupos = useMemo(() => responsaveisPorUnidade(members, q.data), [members, q.data]);
    const item = (m) => <SelectItem key={m.user_id} value={m.user_id}>{rotulo ? rotulo(m) : m.user_name}</SelectItem>;
    if (!grupos) return (members || []).map(item);
    return grupos.map((g) => (
        <SelectGroup key={g.id || 'sem-lotacao'}>
            <SelectLabel className="text-xs text-slate-500 dark:text-slate-400">{g.nome}</SelectLabel>
            {g.membros.map(item)}
        </SelectGroup>
    ));
}
