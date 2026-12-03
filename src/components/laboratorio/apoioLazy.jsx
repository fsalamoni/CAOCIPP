import React, { Suspense } from 'react';
import { Bot } from 'lucide-react';
import { useLabEstado } from './comum';

// Função reservada: o código do pedido só é baixado no órgão concedido com a função ligada nas Consultas
// (ou, no órgão concedido, quando a consulta já tem uma análise). docs/ANALISE_PRELIMINAR.md, seção 1.
const Ficha = React.lazy(() => import('./PedidoApoio').then((m) => ({ default: m.ApoioNaFicha })));
const Cadastro = React.lazy(() => import('./PedidoApoio').then((m) => ({ default: m.SecaoPedidoNoCadastro })));

/** `apoio` só vem no estado do Laboratório quando o órgão tem a concessão. */
export function useApoio(orgId) {
    const apoio = useLabEstado(orgId).data?.apoio;
    return { concedido: !!apoio, ligado: !!apoio?.modulos?.processes?.ligado };
}
export const useApoioLigado = (orgId) => useApoio(orgId).ligado;

export function ApoioNaFichaLazy({ organization, registro }) {
    const { concedido, ligado } = useApoio(organization?.id);
    if (!ligado && !(concedido && registro?.ia_analise)) return null;
    return <Suspense fallback={null}><Ficha organization={organization} registro={registro} /></Suspense>;
}

export function SecaoPedidoLazy(props) {
    const ligado = useApoioLigado(props.orgId);
    if (!ligado) return null;
    return <Suspense fallback={null}><Cadastro {...props} /></Suspense>;
}

const SELO = { na_fila: 'na fila', rodando: 'em andamento', parada: 'parada', concluida: 'pronta', concluida_aviso: 'pronta', erro: 'com erro', cancelada: 'cancelada' };

/** Selo no cartão e na tabela: só no órgão concedido (some se a concessão for retirada). */
export function SeloApoio({ orgId, registro }) {
    const { concedido } = useApoio(orgId);
    const s = registro?.ia_analise;
    if (!concedido || !s?.status) return null;
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-900 dark:bg-indigo-900/60 dark:text-indigo-100"
            title={`Análise preliminar do assistente, versão ${s.versao || 1}: ${SELO[s.status] || s.status}`}>
            <Bot className="h-3 w-3" aria-hidden />Análise {SELO[s.status] || s.status}
        </span>
    );
}
