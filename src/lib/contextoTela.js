import { useEffect, useSyncExternalStore } from 'react';

/**
 * Contexto da tela para o Agente na tela do Laboratório (docs/LABORATORIO.md, etapa 8):
 * o último registro aberto na página (processo eletrônico, consulta, expediente ou
 * parceria). Fica depois de fechar o registro, porque as janelas dos módulos travam o
 * resto da tela enquanto abertas; some ao trocar de página (o agente limpa) ou quando a
 * pessoa tira o selo. Só a referência ({modulo, id, rotulo}); o servidor lê o conteúdo
 * conferindo o acesso.
 */
let atual = null;
const ouvintes = new Set();
const definir = (v) => { atual = v; ouvintes.forEach((f) => f()); };

export function useContextoTela() {
    return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => atual);
}

export const limparContextoTela = () => { if (atual) definir(null); };

/** Marca o registro aberto (id vazio = nada a marcar). */
export function useMarcarContextoTela(modulo, id, rotulo) {
    useEffect(() => {
        if (id) definir({ modulo, id: String(id), rotulo: String(rotulo || 'Registro aberto') });
    }, [modulo, id, rotulo]);
}
