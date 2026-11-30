import { useQuery } from '@tanstack/react-query';
import { secConfig } from '@/services/secretariaService';

/** Estrutura do órgão (unidades e lotações), na mesma chave de cache das outras telas. Sem acesso, fica sem dados. */
export function useEstrutura(orgId) {
    return useQuery({
        queryKey: ['sec-estado', orgId, 'estrutura'],
        queryFn: () => secConfig(orgId, 'estrutura'),
        enabled: !!orgId,
        staleTime: 60_000,
        retry: false,
    }).data;
}
