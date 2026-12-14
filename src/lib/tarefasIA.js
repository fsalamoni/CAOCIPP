/**
 * Barra de tarefas da IA (docs/LABORATORIO.md, 6.61): contas puras do andamento de uma tarefa (labTarefas), testadas
 * em tarefasIA.test.js. A tarefa é gravada pelo servidor; a tela só observa, então fechar ou sair da página não
 * interrompe nada.
 */
import { destinoConfig } from './labConfigGrupos.js';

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

/** 6.68: a tarefa é da fila do acervo (análise) ou de outra ação de IA (assistente, apoio, avaliação)? */
export const ehAnalise = (t) => !t?.tipo || t.tipo === 'analise';
/** O que a contagem da tarefa conta, por tipo. */
export const UNIDADE_TAREFA = { analise: 'analisado(s)', assistente: 'etapa(s) do plano', apoio: 'passo(s)', avaliacao: 'caso(s) avaliado(s)', otimizacao: 'ciclo(s)', ia: 'pedido(s)' };
/** Endereço da tela onde a ação é acompanhada, a partir de `abre` (gravado pelo servidor). `base` é a página do órgão. */
export function destinoDaTarefa(t, base) {
    const a = t?.abre;
    const org = `${base}?id=${encodeURIComponent(t?.organization_id || '')}`;
    if (a?.tipo === 'conversa' && /^[A-Za-z0-9_-]{1,64}$/.test(a.id || '')) return `${org}&tab=assistente&conversa=${a.id}`;
    if (a?.tipo === 'avaliacao') return `${org}&tab=admin&secao=qualidade_ia&aba=avaliacao`;
    // 6.81: com o id, a ficha do registro abre direto (`useAbrirDaUrl` na aba do módulo).
    // Com a análise (análise preliminar ou triagem), a ficha abre já com a janela da análise daquela tarefa.
    if (a?.tipo === 'registro' && /^[a-z_]{1,40}$/.test(a.modulo || '')) {
        const okId = (x) => /^[A-Za-z0-9_-]{1,64}$/.test(x || '');
        return `${org}&tab=${a.modulo}${okId(a.id) ? `&abrir=${a.id}${okId(a.analise) ? `&analise=${a.analise}` : ''}` : ''}`;
    }
    if (a?.tipo === 'secao' && /^[a-z_]{1,40}$/.test(a.secao || '')) return `${org}&tab=admin&secao=${a.secao}`;
    if (a?.tipo === 'config' && /^[a-z_]{1,30}$/.test(a.aba || '')) {
        const d = destinoConfig(a.aba);
        return `${org}&tab=admin&secao=${d.secao}${d.aba ? `&aba=${d.aba}` : ''}`;
    }
    if (a?.tipo === 'acervo') return `${org}&tab=acervo`;
    // Análise do acervo: abre a lista do acervo (6.70), onde aparece a situação de cada documento.
    if (!a && ehAnalise(t) && t?.organization_id) return `${org}&tab=acervo`;
    return null;
}

/**
 * 6.68: a resposta do assistente concluída sai da barra em 10 minutos (são muitas por dia), e as tarefas que não são
 * da fila do acervo saem depois de 2 dias sem movimento.
 * Tarefas para mostrar: as que faltam e as terminadas nos últimos 2 dias, mais novas primeiro.
 * 6.67: a automática (envio, pasta, fonte: tem `origem`) que ficou 2 dias sem movimento também sai da barra.
 */
export function visiveis(tarefas, agora = Date.now()) {
    return (tarefas || [])
        .map((t) => ({ ...t, a: andamento(t, agora) }))
        .filter((t) => (t.a.faltam > 0 && !t.origem && ehAnalise(t)) || agora - (ms(t.atualizado_em) || 0) < ((t.tipo === 'assistente' || t.tipo === 'ia') && t.a.faltam === 0 ? 10 * 60_000 : 2 * 86_400_000))
        .sort((x, y) => ms(y.criado_em) - ms(x.criado_em));
}

/** 6.65: em que ponto a tarefa está, para a linha de etapas: 1 na fila, 2 analisando, 3 terminou (0 é o pedido). */
export function etapaDaTarefa(t, a = andamento(t)) {
    if (a.faltam === 0) return 3;
    return a.feitos + a.erros > 0 || ms(t.atualizado_em) > ms(t.criado_em) + 2000 ? 2 : 1;
}
export const ETAPAS_TAREFA = ['Pedido', 'Na fila', 'Analisando', 'Concluída'];

const ROTULO_PASSO = { leitura: 'Leitura de imagem', analise: 'Classificação e ementa', vetores: 'Busca por sentido' };
const MOTIVO_PULADO = { nao_configurado: 'sem modelo escolhido', sem_texto: 'sem texto', sem_imagem: 'sem imagem legível', sem_original: 'original só na pasta da rede' };

/**
 * 6.65: etapas de um arquivo da tarefa (fila, leitura, análise, vetores), cada uma com o estado:
 * feito, agora, espera, pulado ou erro. O servidor só grava os passos quando o arquivo termina; enquanto está em
 * análise, as três etapas da IA aparecem como "agora".
 */
export function etapasDoArquivo(it) {
    const s = it?.situacao;
    const linha = (fila, de) => [{ k: 'fila', nome: 'Fila', estado: fila }, ...['leitura', 'analise', 'vetores'].map((k) => ({ k, nome: ROTULO_PASSO[k], ...de(k) }))];
    if (s === 'na_fila') return linha('agora', () => ({ estado: 'espera' }));
    if (s === 'processando') return linha('feito', () => ({ estado: 'agora' }));
    if (s === 'cancelado') return linha('pulado', () => ({ estado: 'pulado' }));
    if (s === 'erro') return linha('feito', (k) => ({ estado: k === 'analise' ? 'erro' : 'pulado' }));
    return linha('feito', (k) => {
        const p = it?.passos?.[k];
        if (!p) return { estado: 'pulado', detalhe: k === 'leitura' ? 'não precisou' : 'não feito' };
        if (p.situacao === 'feito') return { estado: 'feito', detalhe: [p.modelo, p.reserva ? 'modelo reserva' : ''].filter(Boolean).join(' · ') };
        if (p.situacao === 'em_lote') return { estado: 'agora', detalhe: 'no lote do provedor' };
        return { estado: 'pulado', detalhe: MOTIVO_PULADO[p.situacao] || p.motivo || p.situacao };
    });
}

export const SITUACAO_ARQUIVO = {
    na_fila: 'Na fila', processando: 'Em análise agora', concluido: 'Concluído', erro: 'Erro', em_lote: 'No lote do provedor',
    sem_ia: 'Fora da IA', nao_configurado: 'Nada a fazer', cancelado: 'Cancelado',
};
