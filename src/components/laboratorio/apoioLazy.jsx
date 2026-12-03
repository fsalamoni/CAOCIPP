import React, { Suspense } from 'react';
import { useLabEstado } from './comum';

// Função reservada: o código do pedido só é baixado no órgão concedido com a função ligada nas Consultas
// (ou quando a consulta já tem uma análise). docs/ANALISE_PRELIMINAR.md, seção 1.
const Ficha = React.lazy(() => import('./PedidoApoio').then((m) => ({ default: m.ApoioNaFicha })));
const Cadastro = React.lazy(() => import('./PedidoApoio').then((m) => ({ default: m.SecaoPedidoNoCadastro })));

export const useApoioLigado = (orgId) => !!useLabEstado(orgId).data?.apoio?.modulos?.processes;

export function ApoioNaFichaLazy({ organization, registro }) {
    const ligado = useApoioLigado(organization?.id);
    if (!ligado && !registro?.ia_analise) return null;
    return <Suspense fallback={null}><Ficha organization={organization} registro={registro} /></Suspense>;
}

export function SecaoPedidoLazy(props) {
    const ligado = useApoioLigado(props.orgId);
    if (!ligado) return null;
    return <Suspense fallback={null}><Cadastro {...props} /></Suspense>;
}
