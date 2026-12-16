/**
 * Entrada do SIM (docs/ENTRADA_SIM.md). A tela conduz: pede à extensão do navegador que leia o SIM com o
 * login da pessoa (lista de tarefas, página do PGEA, documentos) e manda o texto ao servidor (simEntrada),
 * que confere com Consultas/Expedientes e monta a proposta. Gravar é sempre pelo formulário normal.
 */

/** Versão da extensão que lê o SIM (1.1.2: login conferido só pelo campo de senha visível e sessão mantida). */
export const EXTENSAO_SIM_MINIMA = '1.1.2';

/** Versão do Conector de PC que lê o SIM (tools/conector-pc/sim.mjs). */
export const CONECTOR_SIM_MINIMO = '1.10.1';

/**
 * `pedir` pelo Conector de PC: põe o pedido na fila do computador escolhido (servidor) e espera a
 * resposta, conferindo a cada `passo` ms. Mesmo formato de resposta da extensão.
 */
export function pedirPeloConector({ servidor, dispositivo, passo = 1500 }) {
    return async (tipo, dados, tempo) => {
        const { pedido } = await servidor('pc_pedir', { dispositivo, tipo, dados });
        // A rodada do conector é de 10 s: tempo da leitura + folga para ele buscar o pedido.
        const fim = Date.now() + tempo + 30_000;
        let pegou = false;
        while (Date.now() < fim) {
            await new Promise((ok) => setTimeout(ok, passo));
            const r = await servidor('pc_resposta', { pedido });
            if (r.pronto) return r.resposta;
            if (r.sumiu) break;
            if (r.estado === 'lendo') pegou = true;
        }
        throw new ProblemaExtensao({
            problema: 'conector',
            mensagem: pegou
                ? 'O Conector de PC começou a ler, mas não terminou a tempo. Confira a janela do navegador dele e tente de novo.'
                : 'O Conector de PC não respondeu. Confira se o computador escolhido está ligado com o conector rodando (versão '
                    + `${CONECTOR_SIM_MINIMO} ou mais nova).`,
        });
    };
}

/** Endereço do PGEA no SIM: {numero} com a barra como o próprio SIM escreve (…?procedimentoId=12345.000.001/2026). */
export function urlDoPgea(cfg, numero) {
    return String(cfg?.procedimentoUrl || '').replace('{numero}', encodeURIComponent(String(numero)).replace(/%2F/gi, '/'));
}

const valor = (c) => (c && typeof c.valor === 'string' ? c.valor : '');

/** Campos do formulário de Nova consulta ou Novo expediente a partir da proposta (e da sugestão da IA, se escolhida). */
export function paraFormulario(tipo, tarefa, proposta, { sistema = 'SIM', ia = null } = {}) {
    const c = proposta?.campos || {};
    const pega = (k) => (ia && ia[k]) || valor(c[k]);
    const numero = tarefa?.numero || proposta?.numero || '';
    const entrada = valor(c.entrada);
    if (tipo === 'expediente') {
        return {
            expediente_number: numero,
            system: sistema || '',
            ...(entrada ? { entry_date: entrada } : {}),
            object: pega('objeto'),
        };
    }
    // Matéria vai em par: a subcategoria é a de quem deu a categoria (IA ou regra).
    const daIa = !!ia?.materia_categoria;
    return {
        process_number: numero,
        consultant: pega('consulente'),
        location: pega('local'),
        ...(entrada ? { entry_date: entrada } : {}),
        matter_category: daIa ? ia.materia_categoria : valor(c.materia_categoria),
        matter_subcategory: daIa ? (ia.materia_subcategoria || '') : valor(c.materia_subcategoria),
        matter_object: pega('objeto'),
    };
}

/** Problema que não é do PGEA (login, permissão, extensão): para a leitura e mostra à pessoa. */
export class ProblemaExtensao extends Error {
    constructor(r) { super(r?.mensagem || 'A extensão não respondeu.'); this.problema = r?.problema || 'extensao'; }
}

const conferir = (r) => {
    if (r && r.problema) throw new ProblemaExtensao(r);
    if (r && r.erro) throw new Error(r.erro);
    return r || {};
};

/**
 * Pede à extensão a lista de Tarefas. A extensão confere o endereço do SIM em `base` (como nos outros
 * pedidos): sem ele, recusava com "não é de um órgão público".
 */
export function lerListaDoSim({ cfg, pedir }) {
    // Tempo largo de propósito: o SIM às vezes é muito lento, e quem decide que a lista acabou é a paciência do órgão.
    return pedir('sim_lista', { url: cfg.listaUrl, base: cfg.listaUrl, espera: cfg.esperaSegundos }, 900_000);
}

/** De quanto em quanto tempo a janela "Buscar no SIM", aberta e parada, mantém a sessão do SIM viva. */
export const MANTER_SESSAO_MS = 4 * 60_000;

/** Pedido leve ao SIM com a sessão da pessoa, para ela não vencer enquanto a janela está aberta. */
export function manterSessao({ cfg, pedir }) {
    return pedir('sim_manter', { url: cfg.listaUrl, base: cfg.listaUrl }, 60_000);
}

/**
 * Lê um PGEA: página (extensão) → documentos a baixar (servidor) → textos (extensão) → proposta (servidor).
 * pedir(tipo, dados, tempo) fala com a extensão; servidor(action, extra) chama simEntrada.
 * Devolve { proposta, html, documentos, avisos } (html e documentos ficam só na memória da tela, para a IA).
 */
export async function lerPgea({ tarefa, cfg, pedir, servidor, avisar = () => {}, pausa = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
    const base = cfg.listaUrl;
    const avisos = [];
    // Página do PGEA: se veio sem nenhum evento (SIM lento, página pela metade), lê de novo uma vez.
    let html = '';
    let plano = null;
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
        avisar(tentativa === 1 ? `Abrindo o PGEA ${tarefa.numero} no SIM` : `O PGEA ${tarefa.numero} veio sem eventos: lendo de novo`);
        const r = conferir(await pedir('sim_pagina', { url: urlDoPgea(cfg, tarefa.numero), base, espera: cfg.esperaSegundos }, 300_000));
        html = r.html || '';
        plano = await servidor('plano', { html });
        if (plano.procedimento?.eventos > 0) break;
        if (tentativa === 1) await pausa(5000);
        else avisos.push('A página do PGEA veio sem eventos duas vezes: a proposta usa só a lista de Tarefas. Confira no SIM.');
    }
    const documentos = [];
    const previstos = plano.documentos || [];
    for (const d of previstos) {
        avisar(`Lendo "${d.nome}" do PGEA ${tarefa.numero}`);
        // Documento que falhou (SIM lento, rede) tem uma segunda tentativa; problema de login para tudo.
        for (let tentativa = 1; tentativa <= 2; tentativa++) {
            try {
                const r = conferir(await pedir('sim_baixar', { href: d.href, base, maxPaginas: plano.max_paginas }, 300_000));
                if (r.aviso) avisos.push(`${d.nome}: ${r.aviso}`);
                if (r.texto) documentos.push({ nome: `${d.nome} (evento ${d.evento})`, texto: r.texto });
                break;
            } catch (e) {
                if (e instanceof ProblemaExtensao) throw e;
                if (tentativa === 2) avisos.push(`${d.nome}: ${e.message}`);
                else await pausa(3000);
            }
        }
    }
    const { proposta } = await servidor('analisar', { tarefa, html, documentos });
    proposta.avisos = [...avisos, ...(proposta.avisos || [])];
    // O que foi lido, para a pessoa ver que a leitura foi completa (ou o que faltou).
    proposta.leitura = { eventos: plano.procedimento?.eventos || 0, documentos: documentos.length, previstos: previstos.length };
    return { proposta, html, documentos };
}
