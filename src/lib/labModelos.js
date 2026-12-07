/**
 * Modelos de IA do Laboratório na tela: nota, custo-benefício e tipo indicado para cada tarefa.
 *
 * A nota e o custo-benefício espelham functions-v2/src/shared/labNotasModelos.ts (a nota estimada e o nível
 * estimado vêm do servidor em `notas_estimadas` e `nivel_estimado`). Servem à aba Modelos (catálogo) e a todo
 * lugar onde se escolhe um modelo (EscolhaModelo.jsx), para que a escolha mostre as mesmas informações.
 *
 * Tipo indicado (pedido do Flavio, 04/12/2026): em cada ponto de escolha o SIGO diz o TIPO de modelo que convém
 * à tarefa (raciocínio forte, rápido e barato, contexto longo...), nunca um nome: a escolha do modelo segue do órgão (D2).
 */

export const USOS_NOTA = [
    { id: 'geral', rotulo: 'Uso geral', dica: 'média ponderada: raciocínio e redação 30% cada, extração e síntese 20% cada' },
    { id: 'extracao', rotulo: 'Extração e triagem', dica: 'triagem, busca de dados, conferência' },
    { id: 'sintese', rotulo: 'Síntese e revisão', dica: 'compilar documentos longos, revisar' },
    { id: 'raciocinio', rotulo: 'Raciocínio jurídico', dica: 'fundamentação, teses, contraditório' },
    { id: 'redacao', rotulo: 'Redação de peças', dica: 'peça longa em português' },
];
export const USOS4 = ['extracao', 'sintese', 'raciocinio', 'redacao'];
const PESOS = { extracao: 0.2, sintese: 0.2, raciocinio: 0.3, redacao: 0.3 };
export const geralDe = (n) => +USOS4.reduce((s, u) => s + n[u] * PESOS[u], 0).toFixed(1);
export const custoTipico = (m) => (m.entrada == null && m.saida == null ? null : ((m.entrada ?? 0) * 3 + (m.saida ?? 0)) / 4);
export const valorBruto = (nota, custo) => (nota == null || custo == null ? null : (nota * nota) / Math.max(custo, 0.01));
export function custoBeneficio(valores) {
    const ok = valores.filter((x) => x != null && x > 0).map(Math.log);
    if (!ok.length) return valores.map(() => null);
    const min = Math.min(...ok); const max = Math.max(...ok);
    return valores.map((x) => (x == null || x <= 0 ? null : max === min ? 10 : +((10 * (Math.log(x) - min)) / (max - min)).toFixed(1)));
}

/** Nota do modelo para o uso: ajustada pelo órgão; senão a medida na Avaliação (uso geral e redação); senão a estimada. */
export function notaDoModelo(m, uso, medida) {
    if (!m.notas && medida && (uso === 'geral' || uso === 'redacao')) return { valor: medida.nota, origem: 'medida', rodadas: medida.rodadas };
    const base = m.notas || m.notas_estimadas;
    if (!base) return null;
    return { valor: uso === 'geral' ? geralDe(base) : base[uso], origem: m.notas ? 'ajustada' : 'estimada', base };
}

/**
 * Linhas da tabela de modelos: nota do uso, custo típico, custo-benefício (comparado entre as linhas) e ordem.
 * `versao(m)` devolve os dados em edição (preço, nota ajustada); `medida(m)` a nota medida na Avaliação.
 * Vazio fica sempre no fim, em qualquer sentido.
 */
export function linhasDeModelos(modelos, { uso = 'geral', ordem = null, versao = (m) => m, medida = (m) => m.nota_medida } = {}) {
    const ls = modelos.map((m) => {
        const v = versao(m);
        const nota = notaDoModelo(v, uso, medida(m));
        return { m, v, nota, custo: custoTipico(v) };
    });
    const cb = custoBeneficio(ls.map((l) => valorBruto(l.nota?.valor ?? null, l.custo)));
    ls.forEach((l, i) => { l.cb = cb[i]; });
    if (!ordem) return ls;
    const chave = {
        nome: (l) => (l.m.nome || l.m.id).toLowerCase(), usa: (l) => (l.m.capacidades || []).join(','), contexto: (l) => l.m.contexto ?? null,
        entrada: (l) => l.v.entrada ?? null, saida: (l) => l.v.saida ?? null, cache: (l) => l.v.cache_leitura ?? null,
        nota: (l) => l.nota?.valor ?? null, cb: (l) => l.cb,
    }[ordem.id];
    return [...ls].sort((a, b) => {
        const x = chave(a); const y = chave(b);
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return (x < y ? -1 : x > y ? 1 : 0) * (ordem.asc ? 1 : -1);
    });
}

// ── Tipo de modelo indicado para cada tarefa ─────────────────────────────────

const notasDe = (m) => m.notas || m.notas_estimadas || null;

/**
 * Tipos de modelo. `combina(m)` diz, pelos dados do catálogo (nota, nível, contexto, capacidades, preço),
 * se o modelo é desse tipo; `uso` é a nota que a lista compara primeiro.
 */
export const TIPOS_MODELO = {
    raciocinio: {
        nome: 'Raciocínio forte', uso: 'raciocinio',
        criterio: 'premium ou com raciocínio estendido: nota de raciocínio jurídico 8 ou mais',
        combina: (m) => (notasDe(m)?.raciocinio ?? 0) >= 8,
    },
    redacao: {
        nome: 'Boa redação', uso: 'redacao',
        criterio: 'equilibrado ou premium que escreve bem peça longa em português: nota de redação 7 ou mais',
        combina: (m) => (notasDe(m)?.redacao ?? 0) >= 7,
    },
    equilibrado: {
        nome: 'Equilibrado', uso: 'geral',
        criterio: 'bom em tudo, a custo médio: nota geral 6,5 ou mais e não é premium',
        combina: (m) => { const n = notasDe(m); return !!n && geralDe(n) >= 6.5 && m.nivel_estimado !== 'premium'; },
    },
    rapido: {
        nome: 'Rápido e barato', uso: 'extracao',
        criterio: 'modelo leve (nível rápido) ou de custo típico até US$ 0,50 por milhão, com nota de extração 7 ou mais',
        combina: (m) => {
            const n = notasDe(m); if (!n || n.extracao < 7) return false;
            const c = custoTipico(m);
            return m.nivel_estimado === 'rapido' || (c != null && c <= 0.5);
        },
    },
    contexto: {
        nome: 'Contexto longo', uso: 'sintese',
        criterio: 'lê documento grande de uma vez: janela de 128 mil tokens ou mais',
        combina: (m) => (m.contexto ?? 0) >= 128_000,
    },
    visao: {
        nome: 'Lê imagem (visão)', uso: 'extracao',
        criterio: 'o catálogo indica leitura de imagem',
        combina: (m) => (m.capacidades || []).includes('imagem'),
    },
    embedding: {
        nome: 'Vetores (embedding)', uso: 'geral',
        criterio: 'modelo de embedding: não tem nota de uso; compare pelo preço de entrada',
        combina: (m) => (m.capacidades || []).includes('embedding') || /embed/i.test(m.id || ''),
    },
};

/**
 * Tarefas de cada ponto de escolha: tipo(s) indicado(s) e o porquê, deduzidos da finalidade do lugar.
 * Com mais de um tipo, o modelo precisa atender a todos.
 */
export const TAREFAS = {
    orquestrador: { tipos: ['equilibrado'], porque: 'entende o pedido, planeja e decide cada passo; é chamado várias vezes por pergunta, então raciocínio razoável a custo médio rende mais.' },
    redator: { tipos: ['redacao'], porque: 'escreve a resposta final com as citações: é onde a qualidade do texto mais aparece.' },
    simples: { tipos: ['rapido'], porque: 'responde pedidos simples (definição, dado pontual); rapidez e preço baixo valem mais que profundidade.' },
    pesquisador: { tipos: ['rapido', 'contexto'], porque: 'lê e resume páginas longas do acervo muitas vezes por pergunta: precisa de janela grande e custo baixo.' },
    critico: { tipos: ['raciocinio'], porque: 'confere se a resposta é fiel às fontes e aponta lacunas: exige raciocínio cuidadoso sobre o texto.' },
    leitura: { tipos: ['visao'], porque: 'transcreve imagens e PDF digitalizado: só serve modelo que lê imagem.' },
    analise: { tipos: ['rapido'], porque: 'classifica e escreve a ementa de cada documento do acervo: roda em volume, então custo e rapidez pesam mais.' },
    vetores: { tipos: ['embedding'], porque: 'gera os vetores da busca por sentido: só serve modelo de embedding, e o mesmo guarda e busca.' },
    reordenar: { tipos: ['rapido'], porque: 'lê os 20 primeiros resultados a cada busca e os põe em ordem: roda muito, deve ser rápido e barato.' },
    avaliacao: { tipos: ['redacao'], porque: 'compara redatores na Avaliação: escolha outro modelo do mesmo tipo do redator para o A/B valer.' },
    fechamento: { tipos: ['equilibrado'], porque: 'lê trechos curtos da ata e da sentença e escolhe um valor das listas do órgão: precisa entender o texto jurídico, sem raciocínio caro.' },
};

/**
 * Agente do órgão: tipo deduzido do que ele faz (nome, descrição de quando usar e instruções). Ganha o tipo com
 * mais pistas no texto; no empate, vale a ordem abaixo. Sem pista, equilibrado.
 */
const PISTAS_AGENTE = [
    ['visao', /(imagem|imagens|fotografia|digitalizad|\bocr\b|escanead)/g],
    ['raciocinio', /(fundament|\bteses?\b|jurisprud|analis|argument|contradit|controv[eé]rs|racioc[ií]n|precedent|nulidade|legalidade|constitucional)/g],
    ['redacao', /(redig|reda[cç][aã]o|minuta|\bpe[cç]as?\b|of[ií]cio|despacho|escrev|peti[cç]|parecer|recomenda[cç])/g],
    ['contexto', /(resum|sintetiz|s[ií]ntese|compil|consolid|autos inteiros|documentos? longos?|[ií]ntegra)/g],
    ['rapido', /(extra[ií]|classific|triag|\blista|confer|checa|verific|tabela|planilha|\bcampos\b|identific|localiz)/g],
];
export function tarefaDoAgente(a) {
    const s = `${a?.nome || ''} ${a?.descricao || ''} ${a?.instrucoes || ''}`.toLowerCase();
    let melhor = null; let max = 0;
    for (const [tipo, re] of PISTAS_AGENTE) {
        const n = (s.match(re) || []).length;
        if (n > max) { max = n; melhor = tipo; }
    }
    if (!melhor) return { tipos: ['equilibrado'], porque: 'o texto do agente não indica uma especialidade; um modelo equilibrado atende à maioria das tarefas.' };
    return { tipos: [melhor], porque: `deduzido do que o agente faz (nome, descrição e instruções). Mude o texto do agente e a indicação acompanha.` };
}

/** O modelo atende a todos os tipos da tarefa? */
export const combinaComTarefa = (m, tarefa) => !!tarefa && tarefa.tipos.every((t) => TIPOS_MODELO[t].combina(m));
/** Nome do tipo indicado ("Rápido e barato + Contexto longo"). */
export const nomeDaTarefa = (tarefa) => (tarefa?.tipos || []).map((t) => TIPOS_MODELO[t].nome).join(' + ');
/** Nota que a lista compara primeiro para a tarefa (a do primeiro tipo). */
export const usoDaTarefa = (tarefa) => TIPOS_MODELO[tarefa?.tipos?.[0]]?.uso || 'geral';
