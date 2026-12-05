import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { secProcesso } from '@/services/secretariaService';
import { useEstrutura } from '@/hooks/useEstrutura';
import { useOrganizationTabs } from '@/hooks/useOrganizationTabs';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import { papeisDoMembro } from '@/lib/estruturaOrgao';
import { PROCESSO_ELETRONICO_TAB } from '@/lib/organizationModules';
import { isProcessUrgent, getProcessField } from '@/utils/processUtils';
import { getExpedienteField } from '@/utils/expedienteUtils';
import { getParceriaField } from '@/utils/parceriaUtils';
import { hojeIso, itensConsultas, itensExpedientes, itensParcerias, itensPE } from '@/lib/inicio';

// Leitura única (sem ficar escutando) dos registros da pessoa num órgão, para
// os painéis de início. Cada consulta pede só o que interessa e passa pelas
// regras do Firestore (membro ativo do órgão) ou pela Function do Processo
// Eletrônico (só as unidades em que a pessoa está lotada). Os registros ficam
// 2 minutos em cache: voltar ao início não lê o banco de novo.
const MEUS = 300; // ponytail: teto por módulo; quem tiver mais de 300 registros próprios vê os 300 mais recentes.
const DO_ORGAO = 100;
const CACHE = 120_000;

async function ler(col, filtros, ordem, teto) {
    const snap = await getDocs(query(collection(db, col), ...filtros, orderBy(...ordem), limit(teto)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

const naoArquivado = (s) => s !== 'Na pasta';

/**
 * Trabalho da pessoa num órgão: módulos que ela vê, papéis e a fila de itens.
 * `dados` (opcional) reaproveita listas inteiras já carregadas pela página do órgão.
 */
export function useTrabalhoDoOrgao(org, uid, dados = null) {
    const orgId = org?.id;
    const tabs = useOrganizationTabs(org, { role: org?.userRole, permissions: org?.userPermissions });
    const chaves = useMemo(() => new Set(tabs.map((t) => t.key)), [tabs]);
    const estrutura = useEstrutura(orgId);
    const papeis = papeisDoMembro({ user_id: uid, function: org?.userFunction }, estrutura);
    const metasOn = useFlag(FEATURE_FLAGS.ASSESSOR_GOALS.key);
    const metaDias = metasOn && org?.goalsConfig?.enabled ? Number(org.goalsConfig.withinDays) || 10 : null;

    const temConsultas = chaves.has('processes');
    const temExpedientes = chaves.has('expedientes');
    const temParcerias = chaves.has('parcerias');
    const peLigado = org?.secretariaConfig?.enabled === true && org?.secretariaConfig?.suspensa_plataforma !== true;
    const base = !!orgId && !!uid;

    const consultas = useQuery({
        queryKey: ['inicio', orgId, uid, 'consultas', papeis.decisoria, papeis.secretaria],
        enabled: base && temConsultas && !dados,
        staleTime: CACHE,
        queryFn: async () => {
            const doOrgao = [where('organization_id', '==', orgId)];
            const [minhas, revisao, distribuir] = await Promise.all([
                ler('processes', [...doOrgao, where('responsible_user_id', '==', uid)], ['updated_at', 'desc'], MEUS),
                papeis.decisoria ? ler('processes', [...doOrgao, where('status', '==', 'Em revisão')], ['entry_date', 'desc'], DO_ORGAO) : [],
                papeis.secretaria ? ler('processes', [...doOrgao, where('status', '==', 'Pendente')], ['entry_date', 'desc'], DO_ORGAO) : [],
            ]);
            return { minhas, revisao, distribuir };
        },
    });
    const expedientes = useQuery({
        queryKey: ['inicio', orgId, uid, 'expedientes'],
        enabled: base && temExpedientes && !dados,
        staleTime: CACHE,
        queryFn: () => ler('expedientes', [where('organization_id', '==', orgId), where('responsible_user_id', '==', uid)], ['updated_at', 'desc'], MEUS),
    });
    const parcerias = useQuery({
        queryKey: ['inicio', orgId, uid, 'parcerias'],
        enabled: base && temParcerias && !dados,
        staleTime: CACHE,
        queryFn: () => ler('parcerias', [where('organization_id', '==', orgId), where('responsible_user_id', '==', uid)], ['updated_at', 'desc'], MEUS),
    });
    // Mesma chave de cache do "Meu trabalho" do Processo Eletrônico: abrir um depois do outro não chama de novo.
    const pe = useQuery({
        queryKey: ['sec-processos', orgId, 'caixa'],
        enabled: base && peLigado,
        staleTime: CACHE,
        retry: false,
        queryFn: () => secProcesso(orgId, 'listar', { escopo: 'caixa' }),
    });

    const hoje = hojeIso();
    const itens = useMemo(() => {
        if (!orgId) return [];
        const ctxBase = { org, hoje, uid, metaDias };
        const doDado = (lista) => (lista || []);
        const listasConsultas = dados
            ? {
                minhas: doDado(dados.processes).filter((p) => p.responsible_user_id === uid && naoArquivado(p.status)),
                revisao: papeis.decisoria ? doDado(dados.processes).filter((p) => p.status === 'Em revisão') : [],
                distribuir: papeis.secretaria ? doDado(dados.processes).filter((p) => p.status === 'Pendente') : [],
            }
            : consultas.data || {};
        return [
            ...(temConsultas ? itensConsultas(listasConsultas, { ...ctxBase, ler: getProcessField, ehUrgente: isProcessUrgent }) : []),
            ...(temExpedientes ? itensExpedientes(dados ? doDado(dados.expedientes).filter((e) => e.responsible_user_id === uid) : expedientes.data || [], { ...ctxBase, ler: getExpedienteField, ehUrgente: (e) => String(getExpedienteField(e, 'urgency_request') || '').toLowerCase().trim() === 'sim' || getExpedienteField(e, 'urgency_request') === true }) : []),
            ...(temParcerias ? itensParcerias(dados ? doDado(dados.parcerias).filter((p) => p.responsible_user_id === uid) : parcerias.data || [], { ...ctxBase, ler: getParceriaField }) : []),
            ...(peLigado ? itensPE(pe.data?.processos || [], ctxBase) : []),
        ];
    }, [org, orgId, uid, hoje, metaDias, dados, papeis.decisoria, papeis.secretaria, consultas.data, expedientes.data, parcerias.data, pe.data, temConsultas, temExpedientes, temParcerias, peLigado]);

    const consultasDados = dados ? null : consultas;
    const fontes = [
        temConsultas && consultasDados && { nome: 'Consultas', q: consultasDados },
        temExpedientes && !dados && { nome: 'Expedientes', q: expedientes },
        temParcerias && !dados && { nome: 'Parcerias', q: parcerias },
        peLigado && { nome: 'Processo Eletrônico', q: pe },
    ].filter(Boolean);
    const isLoading = fontes.some((f) => f.q.isLoading);
    // Um módulo que falhou não derruba o resto: a tela diz qual não carregou.
    const falhas = fontes.filter((f) => f.q.error).map((f) => f.nome);
    const recarregar = () => fontes.forEach((f) => f.q.refetch());

    return {
        tabs, papeis, itens, isLoading, falhas, recarregar, hoje, metaDias,
        peLigado, pePagina: chaves.has(PROCESSO_ELETRONICO_TAB),
        truncado: !!pe.data?.truncado,
    };
}
