import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Há uma página anterior do próprio SIGO nesta aba? O React Router numera as
 * entradas do histórico (`idx`): 0 é a primeira que a aba abriu no sistema.
 */
export const temPaginaAnterior = () => (window.history.state?.idx ?? 0) > 0;

/**
 * Botão "voltar" da tela: faz o mesmo que a seta do navegador (volta exatamente à
 * página anterior). Só quando a pessoa chegou por link direto, sem página anterior
 * no SIGO, vai ao destino de reserva, trocando a entrada atual em vez de empilhar
 * outra (assim a seta do navegador não traz de volta a tela que se fechou).
 * `reserva` é um endereço ou uma função que recebe `navigate`.
 */
export function useVoltar() {
    const navigate = useNavigate();
    return useCallback((reserva) => {
        if (temPaginaAnterior()) { navigate(-1); return; }
        if (typeof reserva === 'function') reserva(navigate);
        else navigate(reserva || '/Dashboard', { replace: true });
    }, [navigate]);
}

/** Página que pediu login: guardada no `state` da ida ao /Landing e devolvida depois de entrar. */
export const irParaEntrar = (navigate, location) => navigate('/Landing', {
    replace: true,
    state: { de: `${location.pathname}${location.search}${location.hash}` },
});

export function destinoDepoisDeEntrar(state) {
    const de = state?.de;
    // Só caminho interno (nunca "//outro-site"), e nunca a própria tela de entrar.
    if (typeof de === 'string' && de.startsWith('/') && !de.startsWith('//') && !/^\/(Landing)?(\?|#|$)/.test(de)) return de;
    return '/Dashboard';
}
