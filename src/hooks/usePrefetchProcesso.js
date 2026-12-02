import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { secProcesso } from '@/services/secretariaService';

// Espera curta: só quem para o mouse sobre o processo dispara a leitura (passar por cima não).
const INTENCAO_MS = 150;

/**
 * Lê os autos de um processo antes do clique: ao parar o mouse ou focar com o teclado na
 * linha ou no cartão, a tela do processo já abre com os dados no cache (mesma chave de
 * `ProcessoView`). Devolve as props para espalhar no elemento.
 */
export function usePrefetchProcesso(orgId) {
    const qc = useQueryClient();
    const timer = useRef(null);
    return (id) => {
        const ler = () => qc.prefetchQuery({ queryKey: ['sec-proc', orgId, id], queryFn: () => secProcesso(orgId, 'obter', { id }), staleTime: 15000 });
        return {
            onMouseEnter: () => { clearTimeout(timer.current); timer.current = setTimeout(ler, INTENCAO_MS); },
            onMouseLeave: () => clearTimeout(timer.current),
            onFocus: () => { clearTimeout(timer.current); timer.current = setTimeout(ler, INTENCAO_MS); },
        };
    };
}
