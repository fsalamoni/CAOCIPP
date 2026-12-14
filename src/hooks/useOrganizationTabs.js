import { useMemo } from 'react';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { getOrganizationTabs, assistenteLigado, usaAssistente, ASSISTENTE_TAB } from '@/lib/organizationModules';
import { useLabEstado } from '@/components/laboratorio/comum';
import { useBranding } from '@/lib/BrandingContext';
import { hasAnyAdminPermission, hasOrgPermission } from '@/constants/orgPermissions';
import { useEntityTypes } from '@/hooks/useCustomEntities';
import { useEstruturaMembro, gereUnidades } from '@/hooks/useEstruturaMembro';

/**
 * Abas que a pessoa vê num órgão: as mesmas na barra horizontal, no sub-menu
 * lateral e no tour, em qualquer página do órgão (inclusive o Processo
 * Eletrônico). `membership` traz `role` e `permissions` do vínculo; o Painel
 * Administrativo só aparece para criador, quem tem permissão de admin ou quem
 * gere uma unidade (aí só com Minhas unidades).
 * Sem órgão, devolve lista vazia.
 */
export function useOrganizationTabs(organization, membership) {
    const customEntitiesOn = useFlag(FEATURE_FLAGS.CUSTOM_ENTITIES.key);
    const deadlineCalendarOn = useFlag(FEATURE_FLAGS.DEADLINE_CALENDAR.key);
    const parceriasOn = useFlag(FEATURE_FLAGS.PARCERIAS.key);
    const jurimetriaOn = useFlag(FEATURE_FLAGS.JURIMETRIA.key);
    const panoramaOn = useFlag(FEATURE_FLAGS.PANORAMA.key);
    const laboratorioOn = useFlag(FEATURE_FLAGS.LABORATORIO.key);
    const nomeAcervo = useBranding().modulos.laboratorio.acervo;
    // O menu leva o nome dado ao assistente (Painel › Assistente › Personalidade); a consulta é a mesma do Agente na tela.
    const estadoLab = useLabEstado(laboratorioOn && assistenteLigado(organization) ? organization.id : null);
    const nomeAssistente = estadoLab.data?.nome_assistente || 'Assistente';
    const { entityTypes: customTypes } = useEntityTypes(customEntitiesOn ? organization?.id : null);
    const role = membership?.role;
    const permissions = membership?.permissions;
    const adminDoOrgao = role === 'creator' || hasAnyAdminPermission({ role, permissions });
    // Quem gere uma unidade (sem outra atribuição) vê o Painel só com "Minhas unidades".
    const estrutura = useEstruturaMembro(organization?.id, !!organization && !adminDoOrgao);
    const gestor = !adminDoOrgao && gereUnidades(estrutura.data);

    // 6.92: o Assistente aparece também para quem a regra do órgão libera (todos ou a lotação), sem a atribuição.
    const usaPelaRegra = usaAssistente(estadoLab.data, { role, permissions });

    return useMemo(() => {
        if (!organization) return [];
        const podeAdmin = adminDoOrgao || gestor;
        return getOrganizationTabs(organization, { customEntitiesOn, customTypes, deadlineCalendarOn, parceriasOn, jurimetriaOn, panoramaOn, laboratorioOn, nomeAssistente, nomeAcervo })
            .filter((tab) => !tab.creatorOnly || podeAdmin)
            .filter((tab) => !tab.permissoes || (tab.key === ASSISTENTE_TAB && usaPelaRegra) || tab.permissoes.some((k) => hasOrgPermission({ role, permissions }, k)));
    }, [organization, role, permissions, adminDoOrgao, gestor, usaPelaRegra, customEntitiesOn, customTypes, deadlineCalendarOn, parceriasOn, jurimetriaOn, panoramaOn, laboratorioOn, nomeAssistente, nomeAcervo]);
}
