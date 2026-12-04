/**
 * Barra de tarefas da IA (docs/LABORATORIO.md, 6.61): contas puras do andamento de uma tarefa (labTarefas), testadas
 * em tarefasIA.test.js. A tarefa é gravada pelo servidor; a tela só observa, então fechar ou sair da página não
 * interrompe nada.
 */

export const PARADA_MS = 15 * 60_000;
const ms = (t) => (t?.toMillis ? t.toMillis() : t instanceof Date ? t.getTime() : Number(t) || 0);

/** Andamento de uma tarefa no instante `agora`. */
export function andamento(t, agora = Date.now()) {
    const total = Math.max(0, Number(t.total) || 0);
    const feitos = Number(t.feitos) || 0;
    const erros = Number(t.erros) || 0;
    const cancelados = Number(t.cancelados) || 0;
    const prontos = Math.min(total, feitos + erros + cancelados);
    const faltam = total - prontos;
    const inicio = ms(t.criado_em) || agora;
    const ultimo = ms(t.atualizado_em) || inicio;
    const decorrido = Math.max(0, agora - inicio);
    // Ritmo pelos que a IA terminou (cancelados não contam).
    const ritmo = feitos + erros > 0 ? decorrido / (feitos + erros) : null;
    const situacao = faltam === 0 ? (erros ? 'com_erros' : t.cancelada_em ? 'cancelada' : 'concluida')
        // 6.62: o servidor parou a fila e disse por quê (orçamento, chave, modelo, ou o mesmo erro repetido).
        : t.pausa ? 'pausada'
            : agora - ultimo > PARADA_MS ? (t.lote ? 'lote' : 'parada') : 'andando';
    return {
        total, feitos, erros, cancelados, prontos, faltam,
        pct: total ? Math.round((prontos / total) * 100) : 100,
        decorrido, desde_ultimo: Math.max(0, agora - ultimo),
        restante: faltam && ritmo ? Math.round(ritmo * faltam) : null,
        situacao,
    };
}

/** "3 min", "1 h 05 min", "40 s". */
export function duracao(msTotal) {
    const s = Math.round((Number(msTotal) || 0) / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** Tarefas para mostrar: as que faltam e as terminadas nos últimos 2 dias, mais novas primeiro. */
export function visiveis(tarefas, agora = Date.now()) {
    return (tarefas || [])
        .map((t) => ({ ...t, a: andamento(t, agora) }))
        .filter((t) => t.a.faltam > 0 || agora - (ms(t.atualizado_em) || 0) < 2 * 86_400_000)
        .sort((x, y) => ms(y.criado_em) - ms(x.criado_em));
}
