// Liga ou desliga o Fluxo Recursal de um órgão pelas Cloud Functions (docs/FLUXO_RECURSAL.md).
// Usado por Páginas e módulos (tela) e por scripts/implantar-fluxo-recursal.mjs, pelo mesmo caminho.
// `cfg(action, extra)` chama secretariaConfig do órgão e devolve os dados.
import { bibliotecaDeModelos } from './bibliotecaRitos.js';
import { vincularProposta, montarPayload } from './propostaRito.js';
import { configInicial } from './fluxoRecursal.js';

export const MODELO_FLUXO_RECURSAL = 'fluxo-recursal-mprs';
export const TIPO_FLUXO_RECURSAL = 'Caso recursal';

/** Tipo de processo que veio do modelo da biblioteca (nome e campo do processo judicial). */
export const tipoDoModelo = (tipos) => (tipos || []).find((t) => t.nome === TIPO_FLUXO_RECURSAL && (t.formulario?.campos || []).some((c) => c.id === 'processo_judicial'));

/**
 * Liga o módulo sem apagar nada: liga o motor do PE se preciso (página escondida); se o órgão ainda não tem tipo
 * escolhido nem o tipo do modelo, implanta o rito "Fluxo Recursal" da biblioteca
 * (unidades casadas pelo nome); e salva a configuração ligada. Configuração que já
 * existia é mantida (só volta a ficar ativa).
 */
export async function ligarFluxoRecursal(cfg, { peLigado, atual, log = () => {} } = {}) {
    // Órgão sem Processo Eletrônico: liga só o motor, com a página dele escondida (os casos
    // andam só pelo painel). O admin mostra a página em Páginas e módulos se quiser.
    if (!peLigado) { await cfg('ativar', { enabled: true, so_motor: true }); log('Motor do Processo Eletrônico ligado (página escondida).'); }
    let estado = await cfg('estado');
    const existentes = (atual?.tipos || []).filter((id) => (estado.tipos || []).some((t) => t.id === id));
    if (existentes.length) {
        const config = { ...atual, ativo: true };
        delete config.updated_at; delete config.updated_by;
        await cfg('salvarFluxoRecursal', { config });
        log('Fluxo Recursal religado com a configuração que já existia.');
        return { implantou: false, tipo_id: existentes[0] };
    }
    let tipo = tipoDoModelo(estado.tipos);
    let implantou = false;
    if (!tipo) {
        const { id: _modelo, ...modelo } = bibliotecaDeModelos().find((m) => m.id === MODELO_FLUXO_RECURSAL);
        const proposta = { exigir_tipo: false, ...vincularProposta(modelo, estado) };
        log(`Unidades novas do rito: ${proposta.unidades.map((u) => u.nome).join(', ') || 'nenhuma'}.`);
        const r = await cfg('aplicarPropostaRito', { proposta: montarPayload(proposta, { criar: true, nome: TIPO_FLUXO_RECURSAL, sigla: 'CR', formulario: modelo.tipo, descricao: modelo.descricao }) });
        log(`Rito e tipo implantados (rito ${r.rito_id}, tipo ${r.tipo_id}).`);
        estado = await cfg('estado');
        tipo = estado.tipos.find((t) => t.id === r.tipo_id);
        implantou = true;
    } else log(`Tipo "${TIPO_FLUXO_RECURSAL}" já existe: implantação pulada.`);
    await cfg('salvarFluxoRecursal', { config: { ...configInicial(estado, tipo.id), ativo: true, modo: 'painel', documentos: true } });
    log('Fluxo Recursal ligado.');
    return { implantou, tipo_id: tipo.id };
}

/** Desliga só as abas; tipo, rito, casos e configuração ficam como estão. */
export async function desligarFluxoRecursal(cfg, atual) {
    if (!atual?.ativo) return;
    const config = { ...atual, ativo: false };
    delete config.updated_at; delete config.updated_by;
    await cfg('salvarFluxoRecursal', { config });
}
