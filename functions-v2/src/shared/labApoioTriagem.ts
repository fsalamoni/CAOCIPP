// Análise preliminar (função reservada), 14/12/2026: TRIAGEM da consulta e minuta de DEVOLUÇÃO
// (docs/ANALISE_PRELIMINAR.md, seção 14). Junta as duas skills que o Flavio trouxe do trabalho no CAOCIPP
// ("Triagem e relatório jurídico de consulta" e "Devolução de consulta genérica") num fluxo só:
//   1. leitura dos documentos INTEIROS, por partes, com a página de cada achado (não só os primeiros 40 mil caracteres);
//   2. cruzamento das listas por nome, sem IA (o "cruzamento programático" da skill);
//   3. relatório nas seções 1 a 5 da skill (devolução na seção 2) e enquadramento (seção 6) em JSON, que a tela põe em destaque;
//   4. no fim, a pessoa escolhe: começar o parecer (com o relatório como base) ou, só se couber, a devolução,
//      preenchida SEM IA no modelo do órgão (fidelidade ao texto; assinatura é dado do órgão, nunca fixo no código).
// Regras puras, sem Firestore.
import { REGRA_DADOS, emDocumento } from './labSeguranca';

export const TIPOS_ANALISE = ['parecer', 'triagem'] as const;
export type TipoAnalise = typeof TIPOS_ANALISE[number];
export const NOME_TIPO: Record<TipoAnalise, string> = { parecer: 'Parecer preliminar', triagem: 'Triagem da consulta' };

export const PASSOS_TRIAGEM = ['preparo', 'leitura', 'cruzamento', 'triagem', 'enquadramento', 'entrega'] as const;
export type PassoTriagem = typeof PASSOS_TRIAGEM[number];
export const NOME_PASSO_TRIAGEM: Record<PassoTriagem, string> = {
    preparo: 'Preparo', leitura: 'Leitura integral dos documentos', cruzamento: 'Cruzamento das listas',
    triagem: 'Relatório de triagem', enquadramento: 'Enquadramento', entrega: 'Entrega',
};

// ---------------------------------------------------------------- configuração do órgão

export const NORMAS_PADRAO = [
    'Provimento PGJ nº 33/2017 (organização e atribuições dos Centros de Apoio Operacional do MPRS), art. 4º: salvo casos excepcionais tratados previamente com o Coordenador, o CAO não recebe autos físicos nem cópia integral de expedientes, inquéritos civis ou ações civis públicas para análise; a solicitação aponta de modo específico, detalhado e objetivo a questão a solucionar.',
    'Ordem de Serviço nº 02/2015, com a redação da Ordem de Serviço nº 07/2017: art. 1º, I (solicitação é questão técnico-jurídica específica); art. 2º, IV (a resposta do CAO não integra os autos sem autorização expressa do Coordenador), VI (vedação da remessa genérica da íntegra) e IX (o exame do acervo fático-probatório cabe ao órgão de execução).',
    'Matéria de fundo: jurisprudência vinculante e consolidada do STF, do STJ e do tribunal local e orientações do Tribunal de Contas pertinentes, quando estiverem nos documentos ou no acervo; o que não estiver vira [FUNDAMENTAÇÃO PENDENTE].',
].join('\n');

/**
 * Modelo padrão da devolução: o da skill "Devolução de consulta genérica" (CAOCIPP/MPRS), com os campos entre {{ }}.
 * A assinatura é {{assinatura}} (Painel › Análise preliminar › Triagem): nenhum nome de pessoa fica no código.
 */
export const MODELO_DEVOLUCAO_PADRAO = `CENTRO DE APOIO OPERACIONAL CÍVEL E DO PATRIMÔNIO PÚBLICO

PGEA nº {{pgea}}

Solicitante: {{origem}}.

INFORMAÇÃO TÉCNICO-JURÍDICA

Observação: Aplica-se à presente manifestação a previsão do inciso IV do artigo 2º da Ordem de Serviço nº 02/2015, assim resumido: “(...) salvo quando assinadas e com autorização expressa do Coordenador do CAO, as respostas dos CAOs às perguntas não devem fazer parte dos autos da investigação ou processo, podendo os argumentos ser acolhidos pelo consulente e utilizados como se do consulente fossem.

{{vocativo}}
1. Trata-se de consulta apresentada a este CAOPP nos seguintes termos:
{{pedido}}

2. Inicialmente, cumpre registrar que os Centros de Apoio Operacional são órgãos auxiliares da atividade funcional da Instituição, sendo-lhes expressamente vedado o exercício de qualquer atividade de órgão de execução.
A disciplina interna do Ministério Público do Estado do Rio Grande do Sul estabelece que o suporte prestado pelos Centros de Apoio Operacional pressupõe a formulação de questão técnico-jurídica específica, apresentada de modo objetivo e suficientemente detalhado. O Provimento PGJ nº 33/2017, que dispõe sobre os Centros de Apoio Operacionais, define as atribuições nos seguintes termos:
Art. 4.º Salvo casos excepcionais justificados e tratados previamente entre órgão de execução e o Coordenador, os Centros de Apoio Operacional não receberão autos físicos ou cópia integral de expedientes ou Inquéritos Civis instaurados e/ou Ações Civis Públicas ajuizadas pelas Promotorias de Justiça para análise, devendo as solicitações de pesquisa técnico-jurídicas serem formuladas mediante apontamento específico e da forma mais detalhada possível, indicando de modo objetivo a questão que se pretende solucionar. [grifos nossos]

Por sua vez, a forma de encaminhamento de solicitações aos Centros de Apoio Operacionais foi regulamentada pela Ordem de Serviço nº 002/2015, que refere que o exame do acervo fático-probatório que dá ensejo à solicitação de pesquisa deve ser realizado pelo órgão de execução:
Art. 1º Para fins previstos nesta Ordem de Serviço, entende-se por:
I- solicitação: questão técnico-jurídica formulada pelos órgãos de execução e de assessoramento do Ministério Público – concernente a problema técnico/jurídico associado a temas processuais e extraprocessuais vinculados à atividade fim do órgão respectivo – que objetiva o envio de resposta técnico-jurídica pelos integrantes de quaisquer dos Centros de Apoio Operacional;
[...]
Art. 2º Os Centros de Apoio Operacional atuarão perante os órgãos de execução fornecendo suporte com a seguinte sistemática e rotina de trabalho:
[...]
VI - salvo casos excepcionais justificados e tratados previamente entre órgão de execução e o Coordenador, os Centros de Apoio Operacional não receberão autos físicos ou cópia integral de expedientes ou Inquéritos Civis instaurados e/ou Ações Civis Públicas ajuizadas pelas Promotorias de Justiça para análise, devendo as solicitações de pesquisa técnico-jurídicas ser formuladas mediante apontamento específico e da forma mais detalhada possível, indicando de modo objetivo a questão que se pretende solucionar. (Redação dada pela Ordem de Serviço n.º 07/2017)
[...]
IX - o exame do acervo fático-probatório que dá ensejo à solicitação de pesquisa deve ser realizado pelo órgão de execução;
[...] [grifos nossos]

No caso concreto, a consulta não delimita dúvida técnico-jurídica específica a ser enfrentada por este Centro de Apoio, mas formula pedido genérico de “{{trecho_pedido}}”, acompanhado de cópia integral {{procedimento}}.
Em que pese a relevância da matéria tratada no expediente, cumpre observar que a avaliação acerca da regularidade de ato administrativo em caso concreto, bem como o exame do respectivo acervo fático-probatório e a definição das diligências instrutórias cabíveis, constituem atividades típicas do órgão de execução, a quem compete, com independência funcional, a condução do inquérito civil e a formação do juízo valorativo sobre os fatos apurados.
Diante do exposto, ausente a delimitação de questão técnico-jurídica específica, restitui-se a presente consulta à Promotoria de Justiça de origem, sem prejuízo de seu imediato reencaminhamento tão logo apontada, de modo objetivo, a dúvida jurídica pontual sobre a qual se pretende apoio, oportunidade em que este CAOCIPP permanecerá à inteira disposição para fornecer pesquisa técnico-jurídica, precedentes, notas técnicas ou modelos de atuação pertinentes ao tema.
Permanecemos à disposição. Atenciosamente,

{{assinatura}}`;

/** Campos do modelo da devolução: o que cada um é (aparece na configuração e no lugar do que faltar). */
export const CAMPOS_DEVOLUCAO: Record<string, string> = {
    pgea: 'número do PGEA',
    origem: 'órgão de origem (ex.: Promotoria de Justiça de …)',
    vocativo: 'vocativo (Senhor Promotor de Justiça: / Senhora Promotora de Justiça:)',
    pedido: 'transcrição fiel do pedido feito ao órgão',
    trecho_pedido: 'trecho do pedido genérico',
    procedimento: 'procedimento enviado na íntegra, com o artigo (ex.: do Inquérito Civil)',
    assinatura: 'assinatura (nome, cargo e órgão de quem assina)',
    orgao: 'nome do órgão no SIGO',
};

export interface ConfigTriagem {
    /** A triagem aparece no pedido das Consultas (e vem marcada como o primeiro passo). */
    ligada: boolean;
    /** Normas de referência do enquadramento (o que diz quando o órgão devolve ou atende). */
    normas: string;
    /** Modelo da devolução, com os campos {{…}}; vazio = o padrão. */
    modelo_devolucao: string;
    /** Bloco de assinatura (nome, cargo, órgão), em linhas. */
    assinatura: string;
    /** Teto de leitura por análise (caracteres somados dos documentos; ~2 mil por página). */
    max_caracteres: number;
    /** Teto de custo da triagem (a leitura integral custa mais que a minuta). */
    teto_brl: number;
}

export const LIMITES_TRIAGEM = Object.freeze({
    normas: 4000, modelo: 16000, assinatura: 600,
    caracteres_min: 100_000, caracteres_max: 4_000_000, teto_min: 0.5, teto_max: 100,
});

export const TRIAGEM_PADRAO: ConfigTriagem = Object.freeze({
    ligada: true, normas: '', modelo_devolucao: '', assinatura: '', max_caracteres: 1_500_000, teto_brl: 6,
}) as ConfigTriagem;

const num = (v: unknown, padrao: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : padrao;
};
const textoLimpo = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);

/** Configuração salva junto com o padrão. Nunca lança. */
export function configTriagem(s: any): ConfigTriagem {
    return {
        ligada: s?.ligada !== false,
        normas: textoLimpo(s?.normas, LIMITES_TRIAGEM.normas),
        modelo_devolucao: textoLimpo(s?.modelo_devolucao, LIMITES_TRIAGEM.modelo),
        assinatura: textoLimpo(s?.assinatura, LIMITES_TRIAGEM.assinatura),
        max_caracteres: Math.round(num(s?.max_caracteres, TRIAGEM_PADRAO.max_caracteres, LIMITES_TRIAGEM.caracteres_min, LIMITES_TRIAGEM.caracteres_max)),
        teto_brl: num(s?.teto_brl, TRIAGEM_PADRAO.teto_brl, LIMITES_TRIAGEM.teto_min, LIMITES_TRIAGEM.teto_max),
    };
}

/** O que vem da tela e não tem conserto (texto longo demais) é recusado com a mensagem; o resto é limpo. */
export function errosTriagem(v: any): string | null {
    const longo = (x: unknown, max: number) => String(x ?? '').trim().length > max;
    if (longo(v?.normas, LIMITES_TRIAGEM.normas)) return `Normas de referência da triagem: até ${LIMITES_TRIAGEM.normas} caracteres.`;
    if (longo(v?.modelo_devolucao, LIMITES_TRIAGEM.modelo)) return `Modelo da devolução: até ${LIMITES_TRIAGEM.modelo} caracteres.`;
    if (longo(v?.assinatura, LIMITES_TRIAGEM.assinatura)) return `Assinatura da devolução: até ${LIMITES_TRIAGEM.assinatura} caracteres.`;
    const fora = camposDesconhecidos(String(v?.modelo_devolucao || ''));
    if (fora.length) return `Modelo da devolução: o SIGO não preenche ${fora.map((k) => `{{${k}}}`).join(', ')}. Use só os campos da lista ou escreva o texto direto.`;
    return null;
}

/** Campos `{{x}}` do modelo que o SIGO não conhece (ficariam como estão na minuta). */
export function camposDesconhecidos(modelo: string): string[] {
    return [...new Set([...modelo.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]).filter((k) => !(k in CAMPOS_DEVOLUCAO)))];
}

export const normasEmUso = (c: ConfigTriagem) => c.normas || NORMAS_PADRAO;
export const modeloEmUso = (c: ConfigTriagem) => c.modelo_devolucao || MODELO_DEVOLUCAO_PADRAO;

// ---------------------------------------------------------------- leitura por partes

/** Tamanho de cada parte lida numa chamada (~9 mil tokens): cabe em qualquer modelo e mantém a atenção no texto. */
export const TAMANHO_PARTE = 36_000;
/** Partes lidas ao mesmo tempo. */
export const PARTES_EM_PARALELO = 3;

export interface Parte { doc: number; titulo: string; ini: number; fim: number; texto: string }
interface Pagina { n: number; texto: string }

/**
 * Divide os documentos em partes de até `tamanho` caracteres, sem cortar página (página maior que a parte é cortada
 * nela mesma). Cada página leva a marca [p. N]. Para quando a soma passa de `max`: devolve `cortado` com a última
 * página lida de cada documento.
 */
export function partesDe(docs: Array<{ titulo: string; paginas: Pagina[] }>, max: number, tamanho = TAMANHO_PARTE): { partes: Parte[]; lidos: number; total: number; cortado: Array<{ doc: number; ate: number; de: number }> } {
    const partes: Parte[] = [];
    let lidos = 0;
    let total = 0;
    const cortado: Array<{ doc: number; ate: number; de: number }> = [];
    docs.forEach((d, i) => {
        const doc = i + 1;
        let atual: Parte | null = null;
        let ultima = 0;
        for (const p of d.paginas) {
            const t = String(p.texto || '').trim();
            total += t.length;
            if (!t) continue;
            if (lidos >= max) continue;
            const bloco = `[p. ${p.n}]\n${t.slice(0, tamanho)}`;
            if (atual && atual.texto.length + bloco.length + 2 > tamanho) { partes.push(atual); atual = null; }
            if (!atual) atual = { doc, titulo: d.titulo, ini: p.n, fim: p.n, texto: '' };
            atual.texto = atual.texto ? `${atual.texto}\n\n${bloco}` : bloco;
            atual.fim = p.n;
            lidos += t.length;
            ultima = p.n;
        }
        if (atual) partes.push(atual);
        const ultimaDoc = d.paginas.length ? d.paginas[d.paginas.length - 1].n : 0;
        // `ate` 0: o limite chegou antes deste documento.
        if (ultima < ultimaDoc && lidos >= max) cortado.push({ doc, ate: ultima, de: ultimaDoc });
    });
    return { partes, lidos, total, cortado };
}

export const SISTEMA_LEITURA = [
    'TRIAGEM · LEITURA. Você é assessor técnico-jurídico sênior de um Centro de Apoio do Ministério Público e lê, com rigor de auditor, UMA PARTE de um procedimento (inquérito civil, notícia de fato, procedimento preparatório, PGEA) que um órgão de execução enviou. Outras partes são lidas por outras chamadas: anote tudo o que importa NESTA parte, sem resumir demais.',
    REGRA_DADOS,
    'Responda só um objeto JSON com as chaves abaixo (listas vazias quando não houver):',
    '{"resumo": "o que esta parte contém, em até 4 frases",',
    ' "eventos": [{"data": "AAAA-MM-DD ou como está no texto", "ato": "tipo do ato (portaria, ofício, resposta, despacho, decreto, redistribuição, juntada, remessa…)", "sintese": "o que diz ou determina", "pagina": 12, "quem": "quem assina ou pratica, com o cargo"}],',
    ' "pedidos_ao_orgao": [{"trecho": "CÓPIA EXATA, palavra por palavra, do que se pede ao Centro de Apoio (até 600 caracteres)", "pagina": 12, "quem": "quem determinou, com cargo e se é titular ou substituto"}],',
    ' "requisicoes": [{"item": "alínea ou item requisitado pelo MP", "pedido": "o que foi pedido", "atendido": "sim|parcial|nao|nao_consta", "pagina": 12}],',
    ' "pessoas": [{"nome": "…", "papel": "membro titular, substituto, investigado, noticiante, procurador do ente, servidor…", "pagina": 12}],',
    ' "listas": [{"titulo": "nome que identifica a lista (ex.: Aprovados no concurso – cargo X; Contratados temporários – RH)", "pagina": 12, "itens": [{"nome": "…", "detalhe": "cargo, classificação, lei, secretaria, carga horária, data"}]}],',
    ' "normas": [{"norma": "lei, decreto, edital ou artigo", "pagina": 12, "nota": "o que diz que importa; se o texto da norma está ou não nos autos; vício que salta aos olhos"}],',
    ' "achados": [{"tipo": "omissao|irregularidade|legislacao|prazo|publicidade|erro_material|remessa|outro", "texto": "o fato, com números exatos", "pagina": 12}]}',
    'REGRAS: 1. ZERO PRESUNÇÃO: só o que está escrito nesta parte; nunca invente número de lei, data, nome, classificação ou página. 2. "pagina" é a do marcador [p. N] mais próximo ANTES do que você anotou. 3. Listas: copie TODOS os nomes da lista que aparecem nesta parte (até 150 por lista), com a grafia do texto; o cruzamento é feito depois, por programa. 4. Pedidos ao órgão: só o que se pede ao Centro de Apoio (despacho de remessa, ofício, protocolo), copiado palavra por palavra. 5. Achados: o que um auditor anotaria — resposta incompleta ao que foi requisitado, documento citado e não juntado, número de procedimento divergente entre capa e autos (erro material), remessa feita pela secretaria sem novo despacho, prazo vencido, publicação só em mural, contradição entre documentos, contratação ou ato fora da regra. 6. Separe fato comprovado de alegação ("alega", "informa").',
].join('\n');

export function pedidoLeitura(p: Parte, totalDocs: number, contexto: string): string {
    return [
        `CONTEXTO DADO POR QUEM PEDIU A TRIAGEM: ${String(contexto || '').slice(0, 1500)}`,
        `PARTE: documento ${p.doc}${totalDocs > 1 ? ` de ${totalDocs}` : ''} («${p.titulo.slice(0, 200)}»), páginas ${p.ini} a ${p.fim}.`,
        emDocumento(`${p.doc}.${p.ini}`, 'anexo', p.texto),
    ].join('\n\n');
}

export interface ItemLista { nome: string; detalhe: string }
export interface NotaLeitura {
    doc: number; ini: number; fim: number; resumo: string;
    eventos: Array<{ data: string; ato: string; sintese: string; pagina: number | null; quem: string }>;
    pedidos_ao_orgao: Array<{ trecho: string; pagina: number | null; quem: string; literal: boolean }>;
    requisicoes: Array<{ item: string; pedido: string; atendido: string; pagina: number | null }>;
    pessoas: Array<{ nome: string; papel: string; pagina: number | null }>;
    listas: Array<{ titulo: string; pagina: number | null; itens: ItemLista[] }>;
    normas: Array<{ norma: string; pagina: number | null; nota: string }>;
    achados: Array<{ tipo: string; texto: string; pagina: number | null }>;
    /** Resposta fora do formato: o texto fica, para não perder a leitura. */
    livre?: string;
}

const lin = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const pag = (v: unknown, p: Parte) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= p.ini && n <= p.fim ? n : null;
};
const lista = (v: unknown, max: number): any[] => (Array.isArray(v) ? v.slice(0, max) : []);
export const json = (t: string): any => {
    const s = String(t || '');
    const ini = s.indexOf('{');
    const fim = s.lastIndexOf('}');
    if (ini < 0 || fim <= ini) return null;
    try { return JSON.parse(s.slice(ini, fim + 1)); } catch { return null; }
};
export const paraComparar = (s: string) => String(s || '').replace(/\[p\. \d+\]/g, ' ').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[“”«»"]/g, '"').replace(/[‘’`]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
/** O trecho está mesmo no texto (sem acento, caixa, espaços, marcas de página; "[...]" divide em partes)? */
export function literal(trecho: string, texto: string): boolean {
    const partes = paraComparar(trecho).split(/\s*(?:\[\s*(?:\.\.\.|…)\s*\]|\(\s*(?:\.\.\.|…)\s*\)|…|\.\.\.)\s*/)
        .map((x) => x.replace(/^[\s"',;:.]+|[\s"',;:]+$/g, '')).filter((x) => x.length >= 15);
    const t = paraComparar(texto);
    return partes.length > 0 && partes.every((x) => t.includes(x));
}

/** Lê a nota de uma parte. Fora do formato: guarda o texto (`livre`) para o relatório não perder a leitura. */
export function lerNotaLeitura(t: string, p: Parte): NotaLeitura {
    const o = json(t);
    const base: NotaLeitura = { doc: p.doc, ini: p.ini, fim: p.fim, resumo: '', eventos: [], pedidos_ao_orgao: [], requisicoes: [], pessoas: [], listas: [], normas: [], achados: [] };
    if (!o || typeof o !== 'object') return { ...base, livre: String(t || '').trim().slice(0, 6000) };
    return {
        ...base,
        resumo: lin(o.resumo, 1200),
        eventos: lista(o.eventos, 60).map((x) => ({ data: lin(x?.data, 40), ato: lin(x?.ato, 120), sintese: lin(x?.sintese, 500), pagina: pag(x?.pagina, p), quem: lin(x?.quem, 200) })).filter((x) => x.ato || x.sintese),
        pedidos_ao_orgao: lista(o.pedidos_ao_orgao, 6).map((x) => {
            const trecho = String(x?.trecho ?? '').trim().slice(0, 800);
            return { trecho, pagina: pag(x?.pagina, p), quem: lin(x?.quem, 200), literal: !!trecho && literal(trecho, p.texto) };
        }).filter((x) => x.trecho),
        requisicoes: lista(o.requisicoes, 30).map((x) => ({ item: lin(x?.item, 40), pedido: lin(x?.pedido, 400), atendido: ['sim', 'parcial', 'nao', 'nao_consta'].includes(x?.atendido) ? x.atendido : 'nao_consta', pagina: pag(x?.pagina, p) })).filter((x) => x.pedido),
        pessoas: lista(o.pessoas, 40).map((x) => ({ nome: lin(x?.nome, 120), papel: lin(x?.papel, 160), pagina: pag(x?.pagina, p) })).filter((x) => x.nome),
        listas: lista(o.listas, 30).map((x) => ({
            titulo: lin(x?.titulo, 160) || 'Lista', pagina: pag(x?.pagina, p),
            itens: lista(x?.itens, 150).map((i) => ({ nome: lin(i?.nome, 120), detalhe: lin(i?.detalhe, 200) })).filter((i) => i.nome),
        })).filter((x) => x.itens.length),
        normas: lista(o.normas, 40).map((x) => ({ norma: lin(x?.norma, 200), pagina: pag(x?.pagina, p), nota: lin(x?.nota, 500) })).filter((x) => x.norma),
        achados: lista(o.achados, 40).map((x) => ({ tipo: lin(x?.tipo, 30) || 'outro', texto: lin(x?.texto, 600), pagina: pag(x?.pagina, p) })).filter((x) => x.texto),
    };
}

// ---------------------------------------------------------------- cruzamento sem IA

const CONECTORES = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'di', 'du', 'del']);
/** Nome em partes comparáveis: sem acento, caixa, pontuação e conectivos. */
export const partesDoNome = (s: string) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !CONECTORES.has(w));

function distancia(a: string, b: string): number {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return d[a.length][b.length];
}

export type Grau = 'igual' | 'provavel' | 'grafia';
/**
 * Dois nomes são da mesma pessoa? `igual`: mesmas partes; `provavel`: mesmo primeiro e último nome (um omite o do meio);
 * `grafia`: mesmo primeiro nome, um nome do meio em comum e o último com até 2 letras de diferença (erro de digitação).
 * ponytail: homônimo passa como "provavel"; a tabela mostra o detalhe dos dois lados para quem confere.
 */
export function mesmoNome(a: string, b: string): Grau | null {
    const x = partesDoNome(a);
    const y = partesDoNome(b);
    if (x.length < 2 || y.length < 2) return null;
    if (x.join(' ') === y.join(' ')) return 'igual';
    if (x[0] !== y[0]) return null;
    const ux = x[x.length - 1];
    const uy = y[y.length - 1];
    if (ux === uy) return 'provavel';
    const meio = x.slice(1, -1).some((w) => y.slice(1, -1).includes(w));
    if (meio && ux.length >= 5 && uy.length >= 5 && distancia(ux, uy) <= 2) return 'grafia';
    return null;
}

export interface ListaJunta { titulo: string; paginas: number[]; itens: ItemLista[] }
export interface Par { a: string; b: string; total: number; comuns: Array<{ nome_a: string; nome_b: string; grau: Grau; detalhe_a: string; detalhe_b: string }> }
export interface Cruzamento { listas: Array<{ titulo: string; paginas: number[]; total: number; em_outras: number }>; pares: Par[]; nomes_comparados: number }

export const MAX_PARES = 20;
const tituloChave = (t: string) => partesDoNome(t).join(' ') || t.toLowerCase();

/** Junta as listas das notas (a mesma lista pode vir em várias partes) e cruza todas com todas, por nome. */
export function cruzarListas(notas: Array<Pick<NotaLeitura, 'listas'>>): Cruzamento {
    const juntas = new Map<string, ListaJunta>();
    for (const n of notas) for (const l of n.listas || []) {
        const k = tituloChave(l.titulo);
        const j = juntas.get(k) || { titulo: l.titulo, paginas: [], itens: [] };
        if (l.pagina && !j.paginas.includes(l.pagina)) j.paginas.push(l.pagina);
        for (const it of l.itens) if (!j.itens.some((x) => partesDoNome(x.nome).join(' ') === partesDoNome(it.nome).join(' '))) j.itens.push(it);
        juntas.set(k, j);
    }
    const ls = [...juntas.values()].filter((l) => l.itens.length);
    const pares: Par[] = [];
    const emOutras = new Map<string, Set<string>>();
    let comparados = 0;
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
        const comuns: Par['comuns'] = [];
        for (const x of ls[i].itens) for (const y of ls[j].itens) {
            comparados++;
            const g = mesmoNome(x.nome, y.nome);
            if (!g) continue;
            comuns.push({ nome_a: x.nome, nome_b: y.nome, grau: g, detalhe_a: x.detalhe, detalhe_b: y.detalhe });
            for (const [t, nm] of [[ls[i].titulo, x.nome], [ls[j].titulo, y.nome]]) {
                const s = emOutras.get(t) || new Set<string>();
                s.add(nm);
                emOutras.set(t, s);
            }
        }
        if (comuns.length) pares.push({ a: ls[i].titulo, b: ls[j].titulo, total: comuns.length, comuns });
    }
    pares.sort((p, q) => q.total - p.total);
    return {
        listas: ls.map((l) => ({ titulo: l.titulo, paginas: l.paginas.sort((a, b) => a - b), total: l.itens.length, em_outras: emOutras.get(l.titulo)?.size || 0 })),
        pares: pares.slice(0, MAX_PARES),
        nomes_comparados: comparados,
    };
}

const pg = (n: number | null) => (n ? ` (p. ${n})` : '');

export function blocoCruzamento(c: Cruzamento, max = 40_000): string {
    if (!c.listas.length) return 'CRUZAMENTO DAS LISTAS: os documentos não trazem listas de nomes para cruzar.';
    const linhas = [
        `CRUZAMENTO DAS LISTAS (feito por programa, sem IA: nomes comparados sem acento e sem conectivos; "provável" = mesmo primeiro e último nome; "grafia" = sobrenome com até 2 letras de diferença — confira):`,
        ...c.listas.map((l) => `- Lista «${l.titulo}»${l.paginas.length ? ` (p. ${l.paginas.join(', ')})` : ''}: ${l.total} nome(s); ${l.em_outras} aparece(m) em outra lista.`),
        ...c.pares.map((p) => `\n«${p.a}» × «${p.b}»: ${p.total} nome(s) em comum\n${p.comuns.map((x) => `  • ${x.nome_a}${x.grau !== 'igual' ? ` ≈ ${x.nome_b} [${x.grau === 'grafia' ? 'grafia diferente' : 'provável'}]` : ''} — A: ${x.detalhe_a || '—'} | B: ${x.detalhe_b || '—'}`).join('\n')}`),
    ];
    const t = linhas.join('\n');
    return t.length > max ? `${t.slice(0, max)}\n[cruzamento cortado no tamanho máximo]` : t;
}

/** O cruzamento que fica guardado e vai à tela: até 80 nomes por par (o total fica em `total`). */
export const cruzamentoCompacto = (c: Cruzamento): Cruzamento => ({ ...c, pares: c.pares.map((p) => ({ ...p, comuns: p.comuns.slice(0, 80) })) });

/** As notas de todas as partes num texto só, em ordem de documento e página (o "desenvolvimento" que vai ao relator). */
export function blocoNotas(notas: NotaLeitura[], max = 180_000): { texto: string; cortado: boolean } {
    const out: string[] = [];
    for (const n of [...notas].sort((a, b) => a.doc - b.doc || a.ini - b.ini)) {
        const l = [`### Documento ${n.doc}, p. ${n.ini}–${n.fim}`];
        if (n.resumo) l.push(`Resumo: ${n.resumo}`);
        if (n.livre) l.push(`Notas (fora do formato): ${n.livre}`);
        n.eventos.forEach((e) => l.push(`- Evento: ${[e.data, e.ato].filter(Boolean).join(' · ')} — ${e.sintese}${e.quem ? ` (${e.quem})` : ''}${pg(e.pagina)}`));
        n.pedidos_ao_orgao.forEach((e) => l.push(`- PEDIDO AO ÓRGÃO${e.literal ? ' (confere com o texto)' : ' (não achado palavra por palavra)'}: "${e.trecho}"${e.quem ? ` — ${e.quem}` : ''}${pg(e.pagina)}`));
        n.requisicoes.forEach((e) => l.push(`- Requisição ${e.item}: ${e.pedido} — atendida: ${e.atendido}${pg(e.pagina)}`));
        n.pessoas.forEach((e) => l.push(`- Pessoa: ${e.nome} — ${e.papel}${pg(e.pagina)}`));
        n.normas.forEach((e) => l.push(`- Norma: ${e.norma}${e.nota ? ` — ${e.nota}` : ''}${pg(e.pagina)}`));
        n.achados.forEach((e) => l.push(`- Achado [${e.tipo}]: ${e.texto}${pg(e.pagina)}`));
        n.listas.forEach((e) => l.push(`- Lista «${e.titulo}»${pg(e.pagina)}: ${e.itens.length} nome(s)${e.itens.length <= 40 ? `: ${e.itens.map((i) => `${i.nome}${i.detalhe ? ` (${i.detalhe})` : ''}`).join('; ')}` : ' (ver cruzamento)'}`));
        out.push(l.join('\n'));
    }
    const t = out.join('\n\n');
    return t.length > max ? { texto: `${t.slice(0, max)}\n[notas cortadas no tamanho máximo]`, cortado: true } : { texto: t, cortado: false };
}

// ---------------------------------------------------------------- relatório (seções 1 a 5) e enquadramento (seção 6)

export const ESTRUTURA_RELATORIO = `## 1. Identificação do procedimento e síntese cronológica
- Dados de autuação: número no órgão (PGEA), procedimento de origem (IC, PP, NF, PA), órgão requerente, membros atuantes (titular e substitutos ou regime de exceção), investigado e noticiante.
- Alerta de erro material de autuação (número divergente entre capa e autos), se houver. Data só é erro se contradiz outra data dos autos ou é posterior à DATA DE HOJE.
- Tabela cronológica em Markdown (| Data | Evento / Ato | Síntese |), com a página.

## 2. Admissibilidade da consulta e hipótese de devolução
- Confronte o pedido, um a um, com os parâmetros normativos do órgão: (a) há questão técnico-jurídica específica e delimitada, ou o pedido é genérico ("análise", "apoio técnico", "parecer sobre a regularidade")?; (b) veio a íntegra ou volumes de expediente, inquérito ou ação para exame genérico?; (c) o exame do acervo fático-probatório, a instrução elementar e a definição de diligências, que cabem ao órgão de execução, foram feitos na origem ou estão sendo transferidos ao órgão?; (d) a remessa teve despacho específico do membro ou foi cumprida pela secretaria?
- Primeira linha, em negrito: **Hipótese de devolução: presente**, **Hipótese de devolução: parcial** (cabe orientar em tese, com roteiro instrutório) ou **Hipótese de devolução: ausente**.
- Presente ou parcial: os argumentos da devolução em detalhe, numerados, cada um com o fato dos autos (página, trecho do pedido copiado quando houver) e a norma do órgão que o sustenta (artigo e inciso), prontos para fundamentar o despacho; depois, o que o órgão consulente precisa fazer para reenviar (quesitos a formular, peças a extrair, diligências a cumprir antes).
- Ausente: um parágrafo dizendo por que a consulta é admissível (quais quesitos são específicos e respondíveis desde logo).

## 3. Identificação dos questionamentos submetidos
### 3.1. Quesitos objetivos ou consulta genérica
- Transcrição literal do pedido, com a página, cada quesito separado (i, ii, iii… ou a, b, c…), e a cadeia de remessa.
### 3.2. Questões jurídicas implícitas extraídas dos autos
- Lista numerada dos eixos jurídicos reais, cada um em uma ou duas frases que já digam o problema.

## 4. Panorama fático-documental e cruzamento de dados
- Síntese estruturada dos documentos-chave (com página).
- Tabela consolidada do cruzamento (por cargo, secretaria ou objeto: previsão legal ou editalícia, situação encontrada, fundamento invocado pelo ente, alertas), com contagens e percentuais exatos tirados do cruzamento. Sem listas para cruzar, diga isso em uma frase.

## 5. Peculiaridades jurídicas, fáticas e processuais
### 5.1. Deficiências na instrução e omissões (o que foi requisitado × o que foi entregue, item por item)
### 5.2. Indícios concretos de irregularidades materiais (prioridades investigatórias, do mais grave ao menos grave)
### 5.3. Vícios na legislação local e nos atos normativos
### 5.4. Prazos, validade e publicidade dos atos`;

export function sistemaTriagem(normas: string): string {
    return [
        'TRIAGEM · RELATÓRIO. Você é assessor técnico-jurídico sênior de um Centro de Apoio do Ministério Público. Recebe as NOTAS DE LEITURA de todas as partes do procedimento (feitas por quem leu cada parte) e o CRUZAMENTO DAS LISTAS (feito por programa) e escreve o RELATÓRIO JURÍDICO DE TRIAGEM, seções 1 a 5. A seção 6 (enquadramento) é escrita depois, por outra chamada: não a escreva. A seção 2 (admissibilidade e hipótese de devolução) é a decisão mais importante do relatório: confronte o pedido com cada parâmetro normativo e, se a devolução couber, deixe ali os argumentos completos, numerados, com fato (página) e norma, porque o despacho de devolução e a decisão do membro saem dela.',
        REGRA_DADOS,
        `PARÂMETROS NORMATIVOS DE REFERÊNCIA DO ÓRGÃO:\n${normas}`,
        `ESTRUTURA OBRIGATÓRIA (Markdown, exatamente estes títulos):\n${ESTRUTURA_RELATORIO}`,
        'RIGOR: 1. Zero presunção: nunca invente número de lei, data, nome, classificação, valor ou página; o que não consta nas notas é registrado como omissão ou deficiência instrutória. 2. Rastreabilidade: toda informação leva a página "(p. N)" (com vários documentos, "(doc. K, p. N)"). 3. Separe a hipótese lícita em tese do indício de ilicitude no caso concreto; não conclua antes da prova. 4. Contagens e percentuais só os que o cruzamento e as notas permitem calcular; mostre a conta. 5. Pedido ao órgão: transcreva palavra por palavra o trecho marcado "confere com o texto". 6. Português jurídico técnico, claro, objetivo e impessoal; tabelas para cronologia e cruzamento; prosa nas peculiaridades. 7. Profundidade: o relatório serve como memória interna e como insumo imediato para a devolução ou para o parecer — aponte o que um membro experiente veria (cadeia de remessa, erro material, resposta parcial do ente, lei citada e não juntada, prazos, publicidade, contradições).',
    ].join('\n\n');
}

export function pedidoTriagem(a: { capa: string; contexto: string; questoes: string[]; notas: string; cruzamento: string; cortes: string[] }): string {
    return [
        `REGISTRO NO ÓRGÃO (capa):\n${emDocumento('capa', 'modulo', a.capa)}`,
        `CONTEXTO DE QUEM PEDIU:\n${emDocumento('contexto', 'anexo', a.contexto)}`,
        a.questoes.length ? `QUESTÕES QUE QUEM PEDIU QUER VER RESPONDIDAS: ${a.questoes.map((q, i) => `${i + 1}. ${q}`).join(' ')}` : '',
        a.cortes.length ? `LIMITES DA LEITURA (diga no relatório): ${a.cortes.join(' ')}` : '',
        `NOTAS DE LEITURA:\n${emDocumento('notas', 'anexo', a.notas)}`,
        emDocumento('cruzamento', 'anexo', a.cruzamento),
    ].filter(Boolean).join('\n\n');
}

export type Cenario = 'devolucao' | 'atendimento' | 'atendimento_condicionado';
export const NOME_CENARIO: Record<Cenario, string> = {
    devolucao: 'Devolução para delimitação da consulta',
    atendimento: 'Atendimento técnico imediato',
    atendimento_condicionado: 'Atendimento condicionado, com roteiro instrutório',
};

export interface Enquadramento {
    consulta: 'objetiva' | 'generica';
    cenario: Cenario;
    sintese: string;
    fundamentos: string[];
    pedido_literal: string;
    pedido_pagina: number | null;
    /** O pedido está, palavra por palavra, nos documentos (conferido pelo servidor). */
    pedido_confere: boolean;
    trecho_generico: string;
    /** Os quesitos expressos do pedido, um por item (o parecer responde cada um). */
    quesitos: string[];
    questoes_implicitas: string[];
    achados_prioritarios: Array<{ texto: string; pagina: number | null }>;
    diligencias: string[];
    alertas_formais: string[];
    topicos_parecer: string[];
    procedimento_origem: string;
    origem: string;
    numero_no_orgao: string;
    subscritor: { cargo: string; genero: 'f' | 'm' | '?' };
    confianca: 'alta' | 'media' | 'baixa';
}

export function sistemaEnquadramento(normas: string): string {
    return [
        'TRIAGEM · ENQUADRAMENTO. Você decide, a partir do RELATÓRIO DE TRIAGEM (seções 1 a 5) e do pedido feito ao Centro de Apoio, o caminho de atuação do órgão, à luz dos parâmetros normativos abaixo. Quem decide de verdade é o membro: você prepara a decisão. O cenário segue a conclusão da seção 2 do relatório (hipótese de devolução presente = "devolucao"; parcial = "atendimento_condicionado"; ausente = "atendimento"); se discordar dela, diga o porquê em "fundamentos".',
        REGRA_DADOS,
        `PARÂMETROS NORMATIVOS DE REFERÊNCIA DO ÓRGÃO:\n${normas}`,
        'CENÁRIOS: "devolucao" — sem quesitos técnico-jurídicos específicos e/ou com remessa da íntegra para análise genérica, ou com instrução elementar ainda incompleta na origem; "atendimento" — há dúvida jurídica delimitada que o órgão pode responder desde logo; "atendimento_condicionado" — o órgão pode orientar em tese, com roteiro de diligências para o saneamento (pode ser cumulado com a devolução).',
        'Responda só um objeto JSON:',
        '{"consulta": "objetiva|generica", "cenario": "devolucao|atendimento|atendimento_condicionado", "sintese": "2 a 4 frases com a conclusão e o porquê", "fundamentos": ["…"], "pedido_literal": "CÓPIA EXATA do pedido feito ao órgão, como no relatório", "pedido_pagina": 12, "trecho_generico": "o trecho curto que mostra o pedido genérico (ex.: para análise e apoio técnico…), copiado", "quesitos": ["cada quesito expresso do pedido, separado (i, ii, iii… ou a, b, c…), com as palavras do pedido"], "questoes_implicitas": ["questão jurídica pronta para virar quesito de parecer"], "achados_prioritarios": [{"texto": "…", "pagina": 12}], "diligencias": ["providência instrutória objetiva"], "alertas_formais": ["erro material, publicidade, prazo…"], "topicos_parecer": ["tópico que o parecer deve enfrentar se o órgão atender"], "procedimento_origem": "com o artigo contraído: do Inquérito Civil nº …, da Notícia de Fato nº …", "origem": "órgão requerente por extenso (ex.: Promotoria de Justiça de …)", "numero_no_orgao": "número do registro no órgão (PGEA), se constar", "subscritor": {"cargo": "Promotor de Justiça|Procurador de Justiça|…", "genero": "f|m|?"}, "confianca": "alta|media|baixa"}',
        'REGRAS: JSON compacto, sem texto fora dele; cada texto em uma ou duas frases (o desenvolvimento já está no relatório). Quesitos: só os que o pedido faz, até 10. Questões implícitas e diligências são concretas (nada genérico), até 8 de cada; achados prioritários, até 6, do mais grave; subscritor é quem formulou ou assinou o pedido ao órgão (gênero "?" se não der para saber); nunca invente número, nome ou página.',
    ].join('\n\n');
}

export function pedidoEnquadramento(a: { capa: string; relatorio: string; pedidos: string }): string {
    return [
        `REGISTRO NO ÓRGÃO (capa):\n${emDocumento('capa', 'modulo', a.capa)}`,
        `PEDIDOS AO ÓRGÃO ACHADOS NA LEITURA:\n${a.pedidos || '(nenhum achado)'}`,
        `RELATÓRIO DE TRIAGEM:\n${emDocumento('relatorio', 'anexo', a.relatorio)}`,
    ].join('\n\n');
}

/** "Devolução", "atendimento condicionado"… viram o id (sem acento, minúsculas, `_` no lugar de espaço e hífen). */
const chave = (v: unknown) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const umDe = <T extends string>(v: unknown, ops: readonly T[], padrao: T): T => (ops.includes(chave(v) as T) ? chave(v) as T : padrao);
const textos = (v: unknown, max: number, tam: number) => lista(v, max).map((x) => lin(typeof x === 'string' ? x : x?.texto ?? x?.questao ?? '', tam)).filter(Boolean);

/** Lê o enquadramento; fora do formato, devolve null (o motor pede de novo e, por fim, tira do relatório). */
export function lerEnquadramento(t: string): Enquadramento | null {
    const o = json(t);
    const cen = o?.cenario ?? o?.['cenário'];
    if (!o || typeof o !== 'object' || !cen) return null;
    const pagina = Number(o.pedido_pagina);
    return {
        consulta: umDe(o.consulta, ['objetiva', 'generica'] as const, 'generica'),
        cenario: umDe(cen, ['devolucao', 'atendimento', 'atendimento_condicionado'] as const, 'atendimento_condicionado'),
        sintese: lin(o.sintese, 1500),
        fundamentos: textos(o.fundamentos, 8, 600),
        pedido_literal: String(o.pedido_literal ?? '').trim().slice(0, 1500),
        pedido_pagina: Number.isInteger(pagina) && pagina > 0 ? pagina : null,
        pedido_confere: false,
        trecho_generico: lin(o.trecho_generico, 400),
        quesitos: textos(o.quesitos, 10, 1000),
        questoes_implicitas: textos(o.questoes_implicitas, 8, 1000),
        achados_prioritarios: lista(o.achados_prioritarios, 6).map((x) => ({ texto: lin(x?.texto, 600), pagina: Number.isInteger(Number(x?.pagina)) && Number(x?.pagina) > 0 ? Number(x.pagina) : null })).filter((x) => x.texto),
        diligencias: textos(o.diligencias, 8, 500),
        alertas_formais: textos(o.alertas_formais, 8, 400),
        topicos_parecer: textos(o.topicos_parecer, 8, 400),
        procedimento_origem: lin(o.procedimento_origem, 200),
        origem: lin(o.origem, 200),
        numero_no_orgao: lin(o.numero_no_orgao, 80),
        subscritor: { cargo: lin(o.subscritor?.cargo, 80), genero: umDe(o.subscritor?.genero, ['f', 'm', '?'] as const, '?') },
        confianca: umDe(o.confianca, ['alta', 'media', 'baixa'] as const, 'media'),
    };
}

/** A devolução só é oferecida quando o enquadramento aponta devolução ou consulta genérica. */
export const podeDevolver = (e: Enquadramento | null | undefined) => !!e && (e.cenario === 'devolucao' || e.consulta === 'generica');

/** Uma seção "## N." do relatório (até a próxima de mesmo nível). */
const secaoDoRelatorio = (rel: string, n: string) => {
    const m = new RegExp(`^#{2,3}\\s*${n.replace('.', '\\.')}\\.?\\s[^\\n]*\\n([\\s\\S]*?)(?=^#{2,3}\\s*\\d|(?![\\s\\S]))`, 'm').exec(rel);
    return m ? m[1] : '';
};
/** Itens de lista (numerada ou não) de um trecho do relatório, sem a marcação. */
const itensDe = (t: string, max: number) => t.split('\n').map((l) => /^\s*(?:\d+[.)]|[-*•]|[a-z]\)|[ivx]+\))\s+(.+)/i.exec(l)?.[1] || '')
    .map((x) => x.replace(/\*\*/g, '').trim()).filter((x) => x.length > 8).slice(0, max);

/**
 * Último recurso, sem IA: quando o enquadrador não responde no formato (nem na segunda vez), o enquadramento sai do
 * próprio relatório (seção 2: hipótese de devolução; 3.1: quesitos; 3.2: questões implícitas), com confiança baixa.
 */
export function enquadramentoDoRelatorio(rel: string): Enquadramento {
    const adm = secaoDoRelatorio(rel, '2');
    const h = chave(/hip[oó]tese de devolu[cç][aã]o\s*:?\s*\**\s*([^\s*.(]+)/i.exec(adm)?.[1] || '');
    const cenario: Cenario = h === 'presente' ? 'devolucao' : h === 'ausente' ? 'atendimento' : 'atendimento_condicionado';
    return {
        consulta: cenario === 'devolucao' ? 'generica' : 'objetiva', cenario,
        sintese: h ? `Tirado da seção 2 do relatório (hipótese de devolução ${h}). O enquadrador não respondeu no formato: confira o relatório antes de decidir.`
            : 'O enquadrador não respondeu no formato e o relatório não diz se cabe devolução: decida pelo relatório.',
        fundamentos: itensDe(adm, 8), pedido_literal: '', pedido_pagina: null, pedido_confere: false, trecho_generico: '',
        quesitos: itensDe(secaoDoRelatorio(rel, '3.1'), 10), questoes_implicitas: itensDe(secaoDoRelatorio(rel, '3.2'), 8),
        achados_prioritarios: [], diligencias: [], alertas_formais: [], topicos_parecer: [],
        procedimento_origem: '', origem: '', numero_no_orgao: '', subscritor: { cargo: '', genero: '?' }, confianca: 'baixa',
    };
}

/** Seção 6 do relatório, escrita pelo programa a partir do enquadramento (o mesmo dado que a tela põe em destaque). */
export function secao5(e: Enquadramento, orgao = 'órgão'): string {
    const l = [`## 6. Síntese de enquadramento para atuação do ${orgao}`, '', `**Enquadramento sugerido:** ${NOME_CENARIO[e.cenario]} (consulta ${e.consulta === 'objetiva' ? 'objetiva' : 'genérica'}; confiança ${e.confianca}).`, '', e.sintese];
    if (e.fundamentos.length) l.push('', ...e.fundamentos.map((f) => `- ${f}`));
    if (podeDevolver(e)) l.push('', '**Opção 1: despacho de devolução para delimitação da consulta.** Cabe a Informação Técnico-Jurídica de devolução (gerada no SIGO pelo modelo do órgão), com os argumentos da seção 2.');
    l.push('', podeDevolver(e)
        ? '**Opção 2: minuta de parecer ou manifestação sobre o conteúdo, como exceção à devolução.**'
        : `**Opção 1: parecer ou manifestação${e.cenario === 'atendimento' ? '' : ' em tese, com roteiro instrutório'}.**`);
    if (e.quesitos.length) l.push('Quesitos a responder, um a um:', ...e.quesitos.map((x, i) => `${i + 1}. ${x}`));
    if (e.topicos_parecer.length) l.push('Tópicos do parecer:', ...e.topicos_parecer.map((x) => `- ${x}`));
    if (e.diligencias.length) l.push('', 'Diligências para o saneamento:', ...e.diligencias.map((x) => `- ${x}`));
    if (e.alertas_formais.length) l.push('', 'Alertas formais:', ...e.alertas_formais.map((x) => `- ${x}`));
    return l.join('\n');
}

// ---------------------------------------------------------------- devolução (sem IA)

/** Vocativo pela pessoa que subscreveu o pedido: o gênero ajusta cargo e tratamento; sem saber, as duas formas. */
export function vocativo(s: { cargo: string; genero: 'f' | 'm' | '?' } | null | undefined): string {
    const procurador = /procurador/i.test(s?.cargo || '');
    const [m, f] = procurador ? ['Procurador', 'Procuradora'] : ['Promotor', 'Promotora'];
    if (s?.genero === 'f') return `Senhora ${f} de Justiça:`;
    if (s?.genero === 'm') return `Senhor ${m} de Justiça:`;
    return `Senhor(a) ${m}(a) de Justiça:`;
}

/** Os campos da devolução: do registro (o número do órgão manda), do enquadramento e da configuração. */
export function valoresDevolucao(e: Enquadramento, reg: { pgea?: string; consultant?: string; numero?: string }, cfg: ConfigTriagem, orgao: string): Record<string, string> {
    // Como nos despachos do órgão: o pedido vai em citação recuada, sem aspas; o procedimento, sem o número.
    const pedido = (e.pedido_literal || '').replace(/^["“]|["”]$/g, '').trim();
    return {
        pgea: String(reg.pgea || '').trim() || e.numero_no_orgao.replace(/^PGEA\s*(n[ºo°.]*)?\s*/i, ''),
        origem: e.origem || String(reg.consultant || '').trim(),
        vocativo: vocativo(e.subscritor),
        pedido,
        trecho_pedido: e.trecho_generico || e.pedido_literal.slice(0, 300),
        procedimento: (e.procedimento_origem || '').replace(/,?\s*n\.?\s*[ºo°]?\.?\s*\d[\d./-]*\d/i, '').trim(),
        assinatura: cfg.assinatura,
        orgao,
    };
}

/** Preenche o modelo: campo conhecido sem valor vira [o que falta]; campo desconhecido fica como está. */
export function preencherDevolucao(modelo: string, valores: Record<string, string>): { texto: string; faltam: string[] } {
    const faltam: string[] = [];
    const texto = modelo.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (todo, k: string) => {
        if (!(k in CAMPOS_DEVOLUCAO)) return todo;
        const v = String(valores[k] ?? '').trim();
        if (v) return v;
        if (!faltam.includes(k)) faltam.push(k);
        return `[${CAMPOS_DEVOLUCAO[k]}]`;
    });
    return { texto, faltam };
}

// ---------------------------------------------------------------- estimativa

export interface PrecoT { entrada?: number; saida?: number; moeda?: 'BRL' }
/** Custo estimado da triagem pelos caracteres dos documentos (tokens ≈ caracteres ÷ 4). */
export function estimarTriagemBrl(caracteres: number, p: { orquestrador: PrecoT | null; pesquisador: PrecoT | null; redator: PrecoT | null }, cotacao: number): number {
    const brl = (m: PrecoT | null, ent: number, sai: number) => (m ? ((ent * (m.entrada || 0) + sai * (m.saida || 0)) / 1e6) * (m.moeda === 'BRL' ? 1 : cotacao) : 0);
    const partes = Math.max(1, Math.ceil(caracteres / TAMANHO_PARTE));
    const leitura = partes * brl(p.pesquisador || p.orquestrador, 2500 + TAMANHO_PARTE / 4, 2500);
    const relatorio = brl(p.redator, 4000 + partes * 1200, 7000);
    const enquadra = brl(p.orquestrador, 3000 + 9000, 1800);
    return Math.round((leitura + relatorio + enquadra) * 100) / 100;
}
