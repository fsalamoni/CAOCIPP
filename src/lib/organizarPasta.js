/**
 * Organizar com IA (docs/LABORATORIO.md, 6.55 e 6.57): o que fazer com cada arquivo da proposta.
 * Regras puras, testadas em organizarPasta.test.js. O servidor guarda as regras (regrasOrganizar) e confere cada
 * movimento; aqui só se decide a ação sugerida, que quem revisa pode trocar linha a linha.
 *
 * Ordem: aguardando o computador > descarte > sem análise / já no lugar > fora do filtro > organizar.
 * Depois, a prioridade ordena a lista e o limite corta o que passa do pedido.
 */

export const MAX_PEDIDO = 500;
export const PRIORIDADES = [
    ['caminho', 'Pelo caminho (A a Z)'],
    ['recentes', 'Mais recentes primeiro'],
    ['antigos', 'Mais antigos primeiro'],
    ['maiores', 'Maiores primeiro'],
    ['menores', 'Menores primeiro'],
    ['tipo', 'Por tipo de documento'],
];
export const SEM_TIPO = 'Sem tipo';

export const REGRAS_PADRAO = {
    filtros: { tipos: [], areas: [], temas: [], extensoes: [], de: '', ate: '', min_kb: null, max_kb: null, contem: '', nao_contem: '' },
    prioridade: 'caminho',
    limite: MAX_PEDIDO,
    descarte: { duplicados: false, sem_texto: false, menor_kb: null, tipos: [], nomes: '' },
    // 6.76: arquivo sem análise da IA entra com a proposta por regra (tipo, número e data do cabeçalho), sem IA.
    usar_regra: false,
};

/** Regras vindas do servidor (ou nenhuma) completadas com o padrão. */
export const regrasCompletas = (r) => ({
    ...REGRAS_PADRAO, ...(r || {}),
    filtros: { ...REGRAS_PADRAO.filtros, ...(r?.filtros || {}) },
    descarte: { ...REGRAS_PADRAO.descarte, ...(r?.descarte || {}) },
});

/** 6.65: quantas regras estão ligadas (filtros, prioridade, limite e descarte), para o contador do botão. */
export function contarRegras(regrasBrutas) {
    const r = regrasCompletas(regrasBrutas);
    const ligado = (v, padrao) => (Array.isArray(v) ? v.length > 0 : v !== padrao && v !== '' && v !== null && v !== undefined && v !== false);
    const de = (o, p) => Object.keys(p).filter((k) => ligado(o[k], p[k])).length;
    return de(r.filtros, REGRAS_PADRAO.filtros) + de(r.descarte, REGRAS_PADRAO.descarte) + (r.prioridade !== REGRAS_PADRAO.prioridade ? 1 : 0) + (Number(r.limite) !== REGRAS_PADRAO.limite ? 1 : 0);
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Palavras separadas por vírgula, ponto e vírgula ou linha. */
export const termos = (s) => String(s || '').split(/[,;\n]/).map(norm).filter(Boolean);
export const extensao = (rel) => (String(rel).match(/\.[^./]+$/)?.[0] || '').toLowerCase();
const nomeDe = (rel) => String(rel).split('/').at(-1);
const temNumero = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** Por que descartar (ou ''). */
export function motivoDescarte(it, d) {
    if (d.duplicados && it.duplicado_de) return `Duplicado provável de ${it.duplicado_de}`;
    if (d.sem_texto && it.sem_texto) return 'Sem texto legível';
    if (temNumero(d.menor_kb) && it.tamanho < Number(d.menor_kb) * 1024) return `Menor que ${d.menor_kb} KB`;
    if (d.tipos?.length && d.tipos.includes(it.tipo || SEM_TIPO)) return `Tipo: ${it.tipo || SEM_TIPO}`;
    const nome = norm(nomeDe(it.de));
    const t = termos(d.nomes).find((x) => nome.includes(x));
    return t ? `Nome com "${t}"` : '';
}

/** Por que fica de fora do filtro (ou ''). Lista vazia = todos. */
export function motivoFiltro(it, f) {
    if (f.tipos?.length && !f.tipos.includes(it.tipo || SEM_TIPO)) return 'Tipo fora do filtro';
    if (f.areas?.length && !f.areas.includes(it.area || SEM_TIPO)) return 'Área fora do filtro';
    if (f.temas?.length && !f.temas.includes(it.tema || SEM_TIPO)) return 'Assunto fora do filtro';
    if (f.extensoes?.length && !f.extensoes.includes(extensao(it.de))) return 'Extensão fora do filtro';
    if (f.de && (!it.data || it.data < f.de)) return it.data ? 'Data antes do período' : 'Sem data';
    if (f.ate && (!it.data || it.data > f.ate)) return it.data ? 'Data depois do período' : 'Sem data';
    if (temNumero(f.min_kb) && it.tamanho < Number(f.min_kb) * 1024) return 'Menor que o mínimo';
    if (temNumero(f.max_kb) && it.tamanho > Number(f.max_kb) * 1024) return 'Maior que o máximo';
    const texto = norm(`${it.de} ${it.assunto || ''} ${it.tipo || ''} ${it.tema || ''}`);
    const quer = termos(f.contem);
    if (quer.length && !quer.some((t) => texto.includes(t))) return 'Sem as palavras procuradas';
    const nao = termos(f.nao_contem).find((t) => texto.includes(t));
    return nao ? `Tem "${nao}"` : '';
}

const ORDEM = {
    caminho: (a, b) => a.de.localeCompare(b.de, 'pt-BR'),
    recentes: (a, b) => String(b.data || '').localeCompare(String(a.data || '')),
    antigos: (a, b) => (a.data ? (b.data ? a.data.localeCompare(b.data) : -1) : (b.data ? 1 : 0)),
    maiores: (a, b) => b.tamanho - a.tamanho,
    menores: (a, b) => a.tamanho - b.tamanho,
    tipo: (a, b) => String(a.tipo || '~').localeCompare(String(b.tipo || '~'), 'pt-BR'),
};

/** Ação sugerida para cada arquivo: organizar, descartar, manter ou nenhuma (aguardando o computador). */
export function classificar(itens, regrasBrutas) {
    const r = regrasCompletas(regrasBrutas);
    const out = (itens || []).map((bruto) => {
        // 6.76: com "usar a proposta por regra", o sem análise que a regra reconheceu entra como pronto, sem IA.
        const it = r.usar_regra && bruto.situacao === 'sem_analise' && bruto.para_regra ? { ...bruto, para: bruto.para_regra, por_regra: true } : bruto;
        if (it.situacao === 'movendo') return { ...it, acao: 'nenhuma', motivo: 'Aguardando o computador' };
        const desc = motivoDescarte(it, r.descarte);
        if (desc) return { ...it, acao: 'descartar', motivo: desc };
        if (it.situacao === 'sem_analise' && !it.por_regra) return { ...it, acao: 'manter', motivo: 'Sem análise: peça em "Analisar com IA", no passo 2' };
        if (it.situacao === 'igual') return { ...it, acao: 'manter', motivo: 'Já está no lugar proposto' };
        const fora = motivoFiltro(it, r.filtros);
        return fora ? { ...it, acao: 'manter', motivo: fora } : { ...it, acao: 'organizar', motivo: it.por_regra ? 'Proposta por regra, sem IA: confira o nome' : '' };
    });
    const cmp = ORDEM[r.prioridade] || ORDEM.caminho;
    out.sort((a, b) => cmp(a, b) || ORDEM.caminho(a, b));
    const limite = Math.min(MAX_PEDIDO, Math.max(1, Number(r.limite) || MAX_PEDIDO));
    let usados = 0;
    for (const it of out) {
        if (it.acao !== 'organizar' && it.acao !== 'descartar') continue;
        if (usados < limite) usados++;
        else Object.assign(it, { acao: 'manter', motivo: `Além do limite de ${limite} deste pedido` });
    }
    return out;
}

/** Valores presentes na proposta, com quantos arquivos cada um tem (para os filtros). */
export function facetas(itens) {
    const conta = (f) => {
        const m = new Map();
        for (const it of itens || []) { const v = f(it); m.set(v, (m.get(v) || 0) + 1); }
        return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'pt-BR')).map(([valor, n]) => ({ valor, n }));
    };
    return {
        tipos: conta((it) => it.tipo || SEM_TIPO),
        areas: conta((it) => it.area || SEM_TIPO).filter((x) => x.valor !== SEM_TIPO || (itens || []).some((it) => it.area)),
        temas: conta((it) => it.tema || SEM_TIPO).filter((x) => x.valor !== SEM_TIPO || (itens || []).some((it) => it.tema)),
        extensoes: conta((it) => extensao(it.de) || '(sem)'),
    };
}

/**
 * 6.58: arquivos ainda sem análise que entram no filtro, na ordem da prioridade e até o limite: são os que a IA analisa
 * primeiro. Sem análise não há tipo, área, assunto nem data; valem extensão, tamanho e palavras (no nome).
 */
export function paraAnalisar(linhas, regrasBrutas) {
    const r = regrasCompletas(regrasBrutas);
    const f = { ...REGRAS_PADRAO.filtros, extensoes: r.filtros.extensoes, min_kb: r.filtros.min_kb, max_kb: r.filtros.max_kb, contem: r.filtros.contem, nao_contem: r.filtros.nao_contem };
    const limite = Math.min(MAX_PEDIDO, Math.max(1, Number(r.limite) || MAX_PEDIDO));
    return (linhas || []).filter((x) => x.situacao === 'sem_analise' && !x.por_regra && x.acao !== 'descartar' && !NA_IA.includes(x.ia) && !motivoFiltro(x, f)).slice(0, limite);
}

/** 6.60: situações da IA de quem já foi pedido e ainda não terminou. */
export const NA_IA = ['na_fila', 'processando', 'em_lote'];

/** Quantos arquivos sem análise estão na fila, sendo analisados, no lote do provedor ou com erro. */
export function andamentoIA(itens) {
    const c = { na_fila: 0, processando: 0, em_lote: 0, erro: 0 };
    for (const it of itens || []) if (it.situacao === 'sem_analise' && it.ia in c) c[it.ia]++;
    return c;
}

/** Itens a mandar ao servidor, na ordem da lista: organizar leva o destino revisado; descartar, só a ação. */
export function itensDoPedido(linhas, destinos) {
    return linhas.filter((x) => x.acao === 'organizar' || x.acao === 'descartar').slice(0, MAX_PEDIDO)
        .map((x) => (x.acao === 'descartar' ? { doc_id: x.doc_id, acao: 'descartar' } : { doc_id: x.doc_id, para: destinos[x.doc_id] ?? x.para }));
}

export const tamanhoLegivel = (b) => (b >= 1048576 ? `${(b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * 6.74: a ação principal do Organizar, que evolui com o pedido: iniciar a análise, confirmar o custo, atualizar
 * enquanto a IA analisa e, no fim, a ação recomendada (aplicar o que ficou pronto) ou fechar.
 */
export function acaoPrincipal({ proposta, analisando, paraAnalisar, estimativa, prontos, acabou }) {
    if (!proposta) return 'fechar';
    if (analisando) return 'atualizar';
    if (paraAnalisar > 0 && estimativa) return 'confirmar';
    // Terminada a análise pedida aqui, o recomendado é aplicar o que ficou pronto; o que sobrou sem análise pode ser pedido de novo ao lado.
    if (paraAnalisar > 0 && !(acabou && prontos > 0)) return 'iniciar';
    return prontos > 0 ? 'aplicar' : 'fechar';
}
