import { HttpsError } from 'firebase-functions/v2/https';

/**
 * Ações em bloco (docs/PROCESSO_ELETRONICO.md, "Ações em bloco"): a parte pura.
 * O laço que aplica o ato a cada processo fica em `processos.ts` (`emBloco`), que
 * reusa a movimentação de um processo, com todas as regras dela.
 */
export const ACOES_EM_BLOCO = ['atribuir', 'tramitar', 'avancarFase', 'alterarStatus', 'urgencia'] as const;
/** Processos por chamada: cada um é uma transação; a tela manda em partes e mostra o andamento. */
export const MAX_BLOCO = 20;

/** Os ids pedidos, sem repetir; vazio ou acima do teto é recusado. */
export function idsDoBloco(v: unknown): string[] {
    const ids = [...new Set((Array.isArray(v) ? v : []).map((x) => String(x || '').slice(0, 128)).filter(Boolean))];
    if (!ids.length) throw new HttpsError('invalid-argument', 'Selecione os processos');
    if (ids.length > MAX_BLOCO) throw new HttpsError('invalid-argument', `Envie até ${MAX_BLOCO} processos por vez`);
    return ids;
}

/** Só os dados que cada ato em bloco usa, iguais para todos os processos (nada de fase escolhida: o rito decide). */
export function dadosDoBloco(acao: string, d: unknown): Record<string, unknown> {
    const x = d && typeof d === 'object' && !Array.isArray(d) ? d as Record<string, unknown> : {};
    const s = (v: unknown) => (typeof v === 'string' ? v.slice(0, 4000) : '');
    switch (acao) {
        case 'atribuir': return { responsavel_uid: s(x.responsavel_uid) || null };
        case 'tramitar': return { unidade_destino: s(x.unidade_destino), motivo: s(x.motivo) };
        case 'avancarFase': return { motivo: s(x.motivo) };
        case 'alterarStatus': return { status: s(x.status), motivo: s(x.motivo) };
        case 'urgencia': return { urgente: x.urgente === true, motivo: s(x.motivo) };
        default: throw new HttpsError('invalid-argument', 'Ação em bloco inválida');
    }
}
