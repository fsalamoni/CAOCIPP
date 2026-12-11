import { useQuery } from '@tanstack/react-query';
import { secConfig } from '@/services/secretariaService';

/**
 * Estrutura do órgão vista pela pessoa (unidades, equipes, órgãos internos e o
 * que ela gere). Vale com o Processo Eletrônico ligado ou não. A mesma consulta
 * serve às Informações Gerais, ao menu (o gestor de unidade vê o Painel) e ao
 * Painel › Minhas unidades.
 */
export const useEstruturaMembro = (orgId, enabled = true) => useQuery({
    queryKey: ['sec-estado', orgId, 'estrutura'],
    queryFn: () => secConfig(orgId, 'estrutura'),
    enabled: !!orgId && enabled,
    staleTime: 60_000,
    retry: false,
});

/** Unidades que a pessoa gere. */
export const unidadesGeridas = (e) => (e?.unidades || []).filter((u) => (e?.gestorDe || []).includes(u.id));

/** Gere alguma unidade ou, sem ser admin do PE, algum órgão interno: o Painel mostra "Minhas unidades". */
export const gereUnidades = (e) => unidadesGeridas(e).length > 0 || (!e?.isAdmin && (e?.adminOrgaos || []).length > 0);
