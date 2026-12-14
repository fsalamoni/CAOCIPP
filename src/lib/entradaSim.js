/**
 * Entrada do SIM (docs/ENTRADA_SIM.md). A tela conduz: pede à extensão do navegador que leia o SIM com o
 * login da pessoa (lista de tarefas, página do PGEA, documentos) e manda o texto ao servidor (simEntrada),
 * que confere com Consultas/Expedientes e monta a proposta. Gravar é sempre pelo formulário normal.
 */

/** Versão da extensão que lê o SIM (a 1.1.0 juntou o SIM ao leitor do eproc). */
export const EXTENSAO_SIM_MINIMA = '1.1.0';

/** Versão do Conector de PC que lê o SIM (tools/conector-pc/sim.mjs). */
export const CONECTOR_SIM_MINIMO = '1.10.0';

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
    return pedir('sim_lista', { url: cfg.listaUrl, base: cfg.listaUrl }, 240_000);
}

/**
 * Lê um PGEA: página (extensão) → documentos a baixar (servidor) → textos (extensão) → proposta (servidor).
 * pedir(tipo, dados, tempo) fala com a extensão; servidor(action, extra) chama simEntrada.
 * Devolve { proposta, html, documentos, avisos } (html e documentos ficam só na memória da tela, para a IA).
 */
export async function lerPgea({ tarefa, cfg, pedir, servidor, avisar = () => {} }) {
    const base = cfg.listaUrl;
    avisar(`Abrindo o PGEA ${tarefa.numero} no SIM`);
    const { html } = conferir(await pedir('sim_pagina', { url: urlDoPgea(cfg, tarefa.numero), base }, 180_000));
    const plano = await servidor('plano', { html });
    const documentos = [];
    const avisos = [];
    for (const d of plano.documentos || []) {
        avisar(`Lendo "${d.nome}" do PGEA ${tarefa.numero}`);
        try {
            const r = conferir(await pedir('sim_baixar', { href: d.href, base, maxPaginas: plano.max_paginas }, 180_000));
            if (r.aviso) avisos.push(`${d.nome}: ${r.aviso}`);
            if (r.texto) documentos.push({ nome: `${d.nome} (evento ${d.evento})`, texto: r.texto });
        } catch (e) {
            if (e instanceof ProblemaExtensao) throw e;
            avisos.push(`${d.nome}: ${e.message}`);
        }
    }
    const { proposta } = await servidor('analisar', { tarefa, html, documentos });
    proposta.avisos = [...avisos, ...(proposta.avisos || [])];
    return { proposta, html, documentos };
}
