// Ações em bloco do Processo Eletrônico (docs/PROCESSO_ELETRONICO.md, "Ações em bloco"):
// a parte pura da tela. O servidor (`secretariaProcesso` `emBloco`) confere tudo de novo.

/** Processos por chamada ao servidor (igual a MAX_BLOCO em functions-v2/src/secretaria/emBloco.ts). */
export const BLOCO = 20;
/** Teto da seleção na tela: o envio vai em partes de BLOCO, com andamento. */
export const MAX_SELECAO = 500;

/**
 * Atos que não pedem dado próprio de cada processo. `servidor`: a ação de movimentação;
 * `motivo`: 'sim' (o servidor exige), 'opcional' (o rito pode exigir) ou nada.
 */
export const ACOES_EM_BLOCO = [
    {
        id: 'atribuir', servidor: 'atribuir', rotulo: 'Atribuir', titulo: 'Atribuir responsável', botao: 'Atribuir',
        explica: 'Quem você escolher passa a responder pelos processos marcados. Só vale para quem está lotado na unidade de cada processo.',
        dados: (d) => ({ responsavel_uid: d.responsavel_uid || null }),
    },
    {
        id: 'tramitar', servidor: 'tramitar', rotulo: 'Remeter', titulo: 'Remeter a outra unidade', botao: 'Remeter', motivo: 'opcional',
        explica: 'Os processos marcados seguem para a unidade escolhida, na mesma fase, com as minutas que estão com a sua unidade quando a fase é de elaboração.',
        dados: (d) => ({ unidade_destino: d.unidade_destino, motivo: d.motivo || '' }),
        falta: (d) => (d.unidade_destino ? '' : 'Escolha a unidade de destino.'),
    },
    {
        id: 'avancar', servidor: 'avancarFase', rotulo: 'Avançar fase', titulo: 'Avançar para a próxima fase', botao: 'Avançar', motivo: 'opcional',
        explica: 'Cada processo vai para a próxima fase prevista no rito. Fica de fora o que tem ação obrigatória pendente, pendência aberta ou mais de um caminho possível: esses avançam pela tela do processo.',
        dados: (d) => ({ motivo: d.motivo || '' }),
    },
    {
        id: 'situacao', servidor: 'alterarStatus', rotulo: 'Sobrestar, arquivar ou reativar', titulo: 'Mudar a situação', botao: 'Aplicar a', motivo: 'sim', padrao: { status: 'sobrestado' },
        explica: 'O motivo vale para todos e fica registrado em cada processo. Arquivar com exigência em aberto usa o motivo como dispensa, como no ato feito um a um.',
        dados: (d) => ({ status: d.status, motivo: d.motivo || '' }),
        falta: (d) => (String(d.motivo || '').trim() ? '' : 'Informe o motivo.'),
    },
    {
        id: 'urgencia', servidor: 'urgencia', rotulo: 'Urgência', titulo: 'Marcar ou retirar a urgência', botao: 'Aplicar a', motivo: 'sim', padrao: { urgente: true },
        explica: 'O motivo vale para todos e fica registrado em cada processo.',
        dados: (d) => ({ urgente: d.urgente === true, motivo: d.motivo || '' }),
        falta: (d) => (String(d.motivo || '').trim() ? '' : 'Informe o motivo.'),
    },
];

/** Quem pode marcar o processo: a administração, ou quem gere a unidade que o tem; nunca excluído. */
export function podeSelecionar(estado, p) {
    if (!estado || !p || p.status === 'excluido') return false;
    return !!estado.isAdmin || (estado.gestorDe || []).includes(p.unidade_atual);
}

/** Membros lotados em todas as unidades dos processos marcados (o responsável precisa estar lotado). */
export function membrosComuns(estado, processos) {
    const unidades = [...new Set((processos || []).map((p) => p.unidade_atual))];
    if (!unidades.length) return [];
    const lotados = unidades.map((id) => new Set((estado.unidades || []).find((u) => u.id === id)?.membros_uids || []));
    return (estado.membros || []).filter((m) => lotados.every((s) => s.has(m.uid)));
}

/** Divide a lista em partes de `n`. */
export function emPartes(lista, n) {
    const out = [];
    for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
    return out;
}
