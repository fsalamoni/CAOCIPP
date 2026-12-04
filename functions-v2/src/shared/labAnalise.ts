/**
 * IA no acervo do Laboratório (docs/LABORATORIO.md, etapa 4): regras puras de
 * taxonomia, pedido ao modelo, leitura da resposta, estimativa de custo e
 * revisão humana. Sem Firestore; testadas em test/labAnalise.test.js.
 *
 * "Se não está configurado, não tem" (D2): sem modelo escolhido para o passo,
 * o passo não acontece; nada é preenchido por heurística.
 */

export class InvalidoAnalise extends Error {}

// ── Taxonomia do órgão ──────────────────────────────────────────────────────

export interface Taxonomia { tipos: string[]; areas: string[]; assuntos: string[]; naturezas: string[] }
export const CAMPOS_TAXONOMIA = ['tipos', 'areas', 'assuntos', 'naturezas'] as const;
export const CAMPO_CLASSIFICACAO: Record<typeof CAMPOS_TAXONOMIA[number], 'tipo' | 'area' | 'assunto' | 'natureza'> = { tipos: 'tipo', areas: 'area', assuntos: 'assunto', naturezas: 'natureza' };

/** Padrão ajustado ao Ministério Público; o órgão edita em Painel Administrativo › Laboratório › IA do acervo. */
export const TAXONOMIA_PADRAO: Taxonomia = {
    tipos: [
        'Parecer', 'Despacho', 'Decisão', 'Sentença', 'Acórdão', 'Petição inicial', 'Manifestação', 'Recomendação', 'Ofício',
        'Memorando', 'Portaria', 'Termo de ajustamento de conduta', 'Acordo de não persecução', 'Contrato', 'Convênio',
        'Termo de colaboração ou fomento', 'Edital', 'Ata', 'Relatório', 'Nota técnica', 'Legislação', 'Jurisprudência', 'Doutrina', 'Outro',
    ],
    areas: [
        'Patrimônio público e probidade', 'Licitações e contratos', 'Parcerias e terceiro setor', 'Saúde', 'Educação', 'Meio ambiente',
        'Urbanismo', 'Consumidor', 'Infância e juventude', 'Criminal', 'Cível', 'Gestão administrativa', 'Outra',
    ],
    assuntos: ['Improbidade administrativa', 'Dano ao erário', 'Contratação direta', 'Prestação de contas', 'Nepotismo', 'Transparência', 'Pessoal e concursos'],
    naturezas: ['Judicial', 'Extrajudicial', 'Administrativa interna', 'Normativa', 'Doutrinária'],
};

const item = (x: unknown) => String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
const lista = (v: unknown, max = 200) => (Array.isArray(v) ? [...new Set(v.map(item).filter(Boolean))].slice(0, max) : []);

export function taxonomiaLimpa(v: any): Taxonomia {
    if (!v || typeof v !== 'object') return { ...TAXONOMIA_PADRAO };
    return { tipos: lista(v.tipos), areas: lista(v.areas), assuntos: lista(v.assuntos), naturezas: lista(v.naturezas) };
}

// ── Configuração da IA do acervo ────────────────────────────────────────────

export interface Escolha { provedor: string; modelo: string }
export interface ConfigAcervoIA {
    /** "Leitor de imagens": lê imagens e PDF digitalizado (sem ele, não há leitura de imagem). */
    leitura: Escolha | null;
    /** "Analista": classificação e ementa (e pontos relevantes, se ligados). */
    analise: Escolha | null;
    /** 6.64: reservas do leitor e do analista, na ordem: entram quando o modelo anterior falha (até MAX_RESERVAS). */
    leitura_reservas: Escolha[];
    analise_reservas: Escolha[];
    /** Pontos relevantes (pessoas, cargos, citações): têm dados pessoais e podem ser desligados. */
    pontos: boolean;
    /** Analisar sozinho o que for enviado. */
    automatico: boolean;
    /** A5: análises em massa (automática, de fontes e por coleção/pendentes/todos) vão em lote: metade do preço, até 24 h. */
    lote: boolean;
}
export const MAX_RESERVAS = 2;
export const CONFIG_IA_PADRAO: ConfigAcervoIA = { leitura: null, analise: null, leitura_reservas: [], analise_reservas: [], pontos: false, automatico: false, lote: false };

const escolha = (v: any): Escolha | null => {
    const provedor = String(v?.provedor || '').trim();
    const modelo = String(v?.modelo || '').trim();
    return provedor && modelo && /^[a-z0-9_-]{1,40}$/.test(provedor) && modelo.length <= 200 ? { provedor, modelo } : null;
};

/** Reservas válidas: sem o principal, sem repetidas, até MAX_RESERVAS; sem principal, não há reserva. */
function reservas(principal: Escolha | null, v: any): Escolha[] {
    if (!principal || !Array.isArray(v)) return [];
    const vistos = new Set([`${principal.provedor}::${principal.modelo}`]);
    const saida: Escolha[] = [];
    for (const x of v) {
        const e = escolha(x);
        const k = e && `${e.provedor}::${e.modelo}`;
        if (!e || vistos.has(k!)) continue;
        vistos.add(k!);
        saida.push(e);
        if (saida.length >= MAX_RESERVAS) break;
    }
    return saida;
}

/** Principal e reservas, na ordem de uso. */
export const filaDeModelos = (principal: Escolha | null, res: Escolha[] | undefined): Escolha[] => (principal ? [principal, ...(res || [])] : []);

export function configIALimpa(v: any): ConfigAcervoIA {
    const leitura = escolha(v?.leitura);
    const analise = escolha(v?.analise);
    return { leitura, analise, leitura_reservas: reservas(leitura, v?.leitura_reservas), analise_reservas: reservas(analise, v?.analise_reservas), pontos: v?.pontos === true, automatico: v?.automatico === true, lote: v?.lote === true };
}

// ── Pedido e resposta da análise ────────────────────────────────────────────

export interface Ementa {
    tipo_documento: string; numero: string; data: string; autor: string; destinatario: string;
    assunto: string; sintese: string; fundamentacao: string; conclusao: string; palavras_chave: string[];
}
export interface Pontos { pessoas: Array<{ nome: string; papel: string }>; citacoes: string[]; pontos: Array<{ ponto: string; tratamento: string }> }
export interface Classificacao { tipo: string | null; area: string | null; assunto: string | null; natureza: string | null }

/** Quantos caracteres do texto cabem no pedido, pelo contexto do modelo (padrão 32 mil tokens). */
export function limiteCaracteres(contexto?: number): number {
    const ctx = Number(contexto) > 0 ? Number(contexto) : 32_000;
    return Math.max(4_000, Math.min(ctx, 128_000) - 6_000) * 3;
}

export const SISTEMA_ANALISE = [
    'Você analisa documentos de um órgão do Ministério Público brasileiro para uma biblioteca interna.',
    'Responda APENAS com um objeto JSON válido, sem texto antes ou depois e sem bloco de código.',
    'Use só o que está no documento. Campo sem informação no documento: string vazia. Não invente números, datas, nomes nem citações.',
    'Para a classificação, escolha exatamente um valor de cada lista dada, ou null se nenhum servir.',
].join(' ');

export function pedidoAnalise(a: { titulo: string; texto: string; taxonomia: Taxonomia; pontos: boolean; limite: number }): { conteudo: string; cortado: boolean } {
    const cortado = a.texto.length > a.limite;
    const formato: Record<string, unknown> = {
        classificacao: { tipo: 'um de TIPOS ou null', area: 'uma de ÁREAS ou null', assunto: 'um de ASSUNTOS ou null', natureza: 'uma de NATUREZAS ou null' },
        ementa: {
            tipo_documento: '', numero: '', data: 'AAAA-MM-DD ou vazio', autor: '', destinatario: '', assunto: 'uma linha',
            sintese: 'até 5 frases', fundamentacao: 'normas e argumentos principais', conclusao: '', palavras_chave: ['até 10'],
        },
    };
    if (a.pontos) formato.pontos = { pessoas: [{ nome: '', papel: 'cargo ou papel no documento' }], citacoes: ['leis, artigos, súmulas e julgados citados'], pontos: [{ ponto: '', tratamento: 'como o documento tratou' }] };
    const conteudo = [
        `TIPOS: ${JSON.stringify(a.taxonomia.tipos)}`,
        `ÁREAS: ${JSON.stringify(a.taxonomia.areas)}`,
        `ASSUNTOS: ${JSON.stringify(a.taxonomia.assuntos)}`,
        `NATUREZAS: ${JSON.stringify(a.taxonomia.naturezas)}`,
        `FORMATO DA RESPOSTA: ${JSON.stringify(formato)}`,
        `TÍTULO: ${a.titulo}`,
        cortado ? `DOCUMENTO (só o início, ${a.limite} de ${a.texto.length} caracteres):` : 'DOCUMENTO:',
        a.texto.slice(0, a.limite),
    ].join('\n\n');
    return { conteudo, cortado };
}

const txt = (v: unknown, max = 4000) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const daLista = (v: unknown, valores: string[]): string | null => {
    const s = txt(v, 200);
    return valores.find((x) => x.toLowerCase() === s.toLowerCase()) || null;
};

/** Lê a resposta do modelo: tolera bloco de código e texto em volta; confere a taxonomia. Lança se não houver JSON. */
export function lerAnalise(texto: string, tax: Taxonomia, comPontos: boolean): { classificacao: Classificacao; ementa: Ementa; pontos: Pontos | null } {
    const ini = texto.indexOf('{');
    const fim = texto.lastIndexOf('}');
    let j: any;
    try { j = JSON.parse(texto.slice(ini, fim + 1)); } catch { throw new InvalidoAnalise('O modelo não devolveu a análise no formato pedido.'); }
    if (ini < 0 || !j || typeof j !== 'object') throw new InvalidoAnalise('O modelo não devolveu a análise no formato pedido.');
    const c = j.classificacao || {};
    const e = j.ementa || {};
    const p = j.pontos || {};
    return {
        classificacao: { tipo: daLista(c.tipo, tax.tipos), area: daLista(c.area, tax.areas), assunto: daLista(c.assunto, tax.assuntos), natureza: daLista(c.natureza, tax.naturezas) },
        ementa: {
            tipo_documento: txt(e.tipo_documento, 120), numero: txt(e.numero, 120), data: /^\d{4}-\d{2}-\d{2}$/.test(txt(e.data)) ? txt(e.data) : '',
            autor: txt(e.autor, 300), destinatario: txt(e.destinatario, 300), assunto: txt(e.assunto, 500), sintese: txt(e.sintese), fundamentacao: txt(e.fundamentacao),
            conclusao: txt(e.conclusao), palavras_chave: (Array.isArray(e.palavras_chave) ? e.palavras_chave : []).map((x: unknown) => txt(x, 60)).filter(Boolean).slice(0, 15),
        },
        pontos: comPontos ? {
            pessoas: (Array.isArray(p.pessoas) ? p.pessoas : []).map((x: any) => ({ nome: txt(x?.nome, 200), papel: txt(x?.papel, 200) })).filter((x: { nome: string }) => x.nome).slice(0, 100),
            citacoes: (Array.isArray(p.citacoes) ? p.citacoes : []).map((x: unknown) => txt(x, 300)).filter(Boolean).slice(0, 100),
            pontos: (Array.isArray(p.pontos) ? p.pontos : []).map((x: any) => ({ ponto: txt(x?.ponto, 600), tratamento: txt(x?.tratamento, 1200) })).filter((x: { ponto: string }) => x.ponto).slice(0, 50),
        } : null,
    };
}

export const SISTEMA_LEITURA = 'Transcreva fielmente todo o texto da imagem, em português, mantendo parágrafos, títulos e tabelas (colunas separadas por " | "). Responda só com o texto transcrito. Se não houver texto, responda vazio.';

/** PDF sem texto de verdade (digitalizado): menos de 40 letras por página, em média. */
export const pdfSemTexto = (caracteres: number, paginas: number): boolean => paginas > 0 && caracteres / paginas < 40;

// ── Revisão humana ──────────────────────────────────────────────────────────

/** O que foi revisado por pessoa nunca é sobrescrito pelo reprocessamento. */
export const manterRevisado = <T extends { revisado?: unknown }>(atual: T | undefined | null, novo: T): T => (atual?.revisado ? atual : novo);

export function revisaoLimpa(tipo: 'classificacao' | 'ementa' | 'pontos', v: any, tax: Taxonomia): Record<string, unknown> {
    if (tipo === 'classificacao') {
        const r: Record<string, unknown> = {};
        for (const k of CAMPOS_TAXONOMIA) {
            const campo = CAMPO_CLASSIFICACAO[k];
            const s = txt(v?.[campo], 80);
            if (s && !tax[k].includes(s)) throw new InvalidoAnalise(`"${s}" não está na taxonomia do órgão.`);
            r[campo] = s || null;
        }
        return r;
    }
    const json = JSON.stringify({ ...(tipo === 'ementa' ? { ementa: v } : { pontos: v }) });
    const lido = lerAnalise(json, tax, tipo === 'pontos');
    return (tipo === 'ementa' ? lido.ementa : lido.pontos) as unknown as Record<string, unknown>;
}

// ── Estimativa de custo ─────────────────────────────────────────────────────

/** Tokens por página lida por imagem (entrada e saída), média conservadora. */
export const TOKENS_PAGINA = { entrada: 1600, saida: 900 };
export const MAX_PAGINAS_LEITURA = 100;

export interface Preco { entrada?: number; saida?: number; contexto?: number }

/** R$ estimados para analisar um documento de `caracteres` (e ler `paginasImagem` páginas por imagem). */
export function estimarBrl(a: { caracteres: number; paginasImagem: number; analise: Preco | null; leitura: Preco | null; pontos: boolean; dolar: number }): number {
    let usd = 0;
    if (a.leitura && a.paginasImagem > 0) {
        const pg = Math.min(a.paginasImagem, MAX_PAGINAS_LEITURA);
        usd += (pg * TOKENS_PAGINA.entrada * (a.leitura.entrada || 0) + pg * TOKENS_PAGINA.saida * (a.leitura.saida || 0)) / 1e6;
    }
    if (a.analise) {
        const chars = Math.min(a.caracteres + (a.paginasImagem * 2000), limiteCaracteres(a.analise.contexto));
        const entrada = Math.ceil(chars / 3.5) + 900;
        const saida = a.pontos ? 2600 : 1500;
        usd += (entrada * (a.analise.entrada || 0) + saida * (a.analise.saida || 0)) / 1e6;
    }
    return +(usd * a.dolar).toFixed(4);
}

/** Palavras de busca vindas da análise (vão para `termos` junto com o texto). */
export function textoDaAnalise(c: Partial<Classificacao> | null | undefined, e: Partial<Ementa> | null | undefined): string {
    return [c?.tipo, c?.area, c?.assunto, c?.natureza, e?.numero, e?.autor, e?.assunto, e?.sintese, ...(e?.palavras_chave || [])].filter(Boolean).join(' ');
}

export type SituacaoIA = 'na_fila' | 'processando' | 'em_lote' | 'concluido' | 'erro' | 'nao_configurado' | 'sem_ia';
export const SITUACOES_IA: Record<SituacaoIA, string> = {
    na_fila: 'Na fila da IA', processando: 'Em análise', em_lote: 'Na análise em lote (até 24 h)', concluido: 'Analisado', erro: 'Erro na análise', nao_configurado: 'Não analisado', sem_ia: 'Fora da IA',
};
