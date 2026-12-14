import React, { Suspense } from 'react';
import { Bot } from 'lucide-react';
import { useQueries } from '@tanstack/react-query';
import { labConfig } from '@/services/laboratorioService';
import { useOrganizations } from '@/hooks/useFirestore';
import { useLabEstado } from './comum';

// Função reservada: o código do pedido só é baixado no órgão concedido com a função ligada no módulo
// (ou, no órgão concedido, quando o registro já tem uma análise). docs/ANALISE_PRELIMINAR.md, seção 1.
const Ficha = React.lazy(() => import('./PedidoApoio').then((m) => ({ default: m.ApoioNaFicha })));
const Cadastro = React.lazy(() => import('./PedidoApoio').then((m) => ({ default: m.SecaoPedidoNoCadastro })));

/** Etapa 8: o que muda nas telas de um módulo para outro (o servidor tem o par em shared/labApoio.ts). */
export const PERFIL_APOIO = {
    processes: { singular: 'consulta', plural: 'consultas', Singular: 'Consulta', Plural: 'Consultas', da: 'da consulta', nesta: 'nesta consulta', peca: 'minuta de parecer preliminar', Peca: 'Minuta de parecer preliminar', tipo: 'Parecer', objeto: 'matter_object', numero: (r) => r?.process_number },
    expedientes: { singular: 'expediente', plural: 'expedientes', Singular: 'Expediente', Plural: 'Expedientes', da: 'do expediente', nesta: 'neste expediente', peca: 'minuta preliminar de resposta ou manifestação', Peca: 'Minuta preliminar de resposta', tipo: 'Ofício', objeto: 'object', numero: (r) => r?.expediente_number },
    parcerias: { singular: 'parceria', plural: 'parcerias', Singular: 'Parceria', Plural: 'Parcerias', da: 'da parceria', nesta: 'nesta parceria', peca: 'minuta de parecer preliminar sobre a parceria', Peca: 'Minuta de parecer preliminar', tipo: 'Parecer', objeto: 'object', numero: (r) => r?.pgea || r?.partnership_number },
};
export const perfilApoio = (modulo) => PERFIL_APOIO[modulo] || PERFIL_APOIO.processes;

/** `apoio` só vem no estado do Laboratório quando o órgão tem a concessão. */
export function useApoio(orgId, modulo = 'processes') {
    const apoio = useLabEstado(orgId).data?.apoio;
    return { concedido: !!apoio, ligado: !!apoio?.modulos?.[modulo]?.ligado };
}
export const useApoioLigado = (orgId, modulo = 'processes') => useApoio(orgId, modulo).ligado;

export function ApoioNaFichaLazy({ organization, registro, modulo = 'processes' }) {
    const { concedido, ligado } = useApoio(organization?.id, modulo);
    if (!ligado && !(concedido && registro?.ia_analise)) return null;
    return <Suspense fallback={null}><Ficha organization={organization} registro={registro} modulo={modulo} /></Suspense>;
}

export function SecaoPedidoLazy(props) {
    const ligado = useApoioLigado(props.orgId, props.modulo);
    if (!ligado) return null;
    return <Suspense fallback={null}><Cadastro {...props} /></Suspense>;
}

/**
 * Central de Ajuda: a parte da análise preliminar só é desenhada se algum órgão da pessoa tem a concessão.
 * ponytail: lê o `estado` dos primeiros 10 órgãos (mesma chave de cache das outras telas).
 */
export function SeAlgumOrgaoConcedido({ children }) {
    const { organizations } = useOrganizations();
    const qs = useQueries({
        queries: organizations.slice(0, 10).map((o) => ({ queryKey: ['lab-estado', o.id], queryFn: () => labConfig(o.id, 'estado'), retry: false, staleTime: 30_000 })),
    });
    return qs.some((q) => q.data?.apoio) ? children : null;
}

const SELO = { na_fila: 'na fila', rodando: 'em andamento', parada: 'parada', concluida: 'pronta', concluida_aviso: 'pronta', erro: 'com erro', cancelada: 'cancelada' };

/** Selo no cartão e na tabela: só no órgão concedido (some se a concessão for retirada). */
export function SeloApoio({ orgId, registro }) {
    const { concedido } = useApoio(orgId);
    const s = registro?.ia_analise;
    if (!concedido || !s?.status) return null;
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-900 dark:bg-indigo-900/60 dark:text-indigo-100"
            title={`${s.tipo === 'triagem' ? 'Triagem' : 'Análise preliminar'} do assistente, versão ${s.versao || 1}: ${SELO[s.status] || s.status}`}>
            <Bot className="h-3 w-3" aria-hidden />{s.tipo === 'triagem' ? 'Triagem' : 'Análise'} {SELO[s.status] || s.status}
        </span>
    );
}
