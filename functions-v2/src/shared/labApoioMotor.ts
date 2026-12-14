// Análise preliminar (função reservada), etapa 2: o pedido, os passos, quem vê, a estimativa e os textos
// que vão ao modelo. Regras puras, sem Firestore (docs/ANALISE_PRELIMINAR.md).
import { BaseApoio, ConfigApoio, InvalidoApoio, PERFIL_MODULO, PerfilModulo } from './labApoio';
import { REGRA_DADOS, emDocumento } from './labSeguranca';
import { ESTRUTURA_PARECERISTA, METODO_PARECERISTA } from './labParecerista';
import { NOME_PASSO_TRIAGEM, PASSOS_TRIAGEM, json, literal, paraComparar, type PassoTriagem, type TipoAnalise } from './labApoioTriagem';

export { paraComparar };
/** O trecho que o modelo diz ser cópia está mesmo no texto? Supressões "[...]" dividem o trecho em partes. */
export const trechoLiteral = literal;

export const PASSOS = ['preparo', 'entendimento', 'semelhantes', 'fichas', 'outros', 'questoes', 'estilo', 'minuta', 'conferencia', 'entrega'] as const;
export type PassoParecer = typeof PASSOS[number];
export type Passo = PassoParecer | PassoTriagem;
export const NOME_PASSO: Record<Passo, string> = {
    entendimento: 'Entendimento da consulta', semelhantes: 'Consultas semelhantes', fichas: 'Fichas das semelhantes',
    outros: 'Outros documentos do acervo', questoes: 'Questão por questão', estilo: 'Estilo do órgão', minuta: 'Minuta',
    conferencia: 'Conferência', ...NOME_PASSO_TRIAGEM,
};
/** 14/12/2026: os passos dependem do tipo da análise (parecer ou triagem; as antigas não têm tipo e são parecer). */
export const passosDe = (tipo: unknown): readonly Passo[] => (tipo === 'triagem' ? PASSOS_TRIAGEM : PASSOS);
/** O nome do passo de número `n` (o último, depois do fim). */
export const nomeDoPasso = (tipo: unknown, n: number) => { const l = passosDe(tipo); return l[Math.min(Math.max(0, n), l.length - 1)]; };

export type StatusApoio = 'na_fila' | 'rodando' | 'parada' | 'concluida' | 'concluida_aviso' | 'erro' | 'cancelada';
export const ATIVOS: StatusApoio[] = ['na_fila', 'rodando'];
export const NOME_STATUS: Record<StatusApoio, string> = {
    na_fila: 'Na fila', rodando: 'Em andamento', parada: 'Parada', concluida: 'Concluída', concluida_aviso: 'Concluída com avisos',
    erro: 'Erro', cancelada: 'Cancelada',
};

/** Ensaio (etapa 7): consultas por rodada. */
export const MAX_ENSAIO = 5;
/** Contexto do ensaio: só a capa (objeto, consulente, matéria), nunca o parecer. */
export function contextoDoEnsaio(d: Record<string, unknown>, p: PerfilModulo = PERFIL_MODULO.processes, numero = String(d.process_number ?? '')): string {
    const s = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
    const partes = [
        (p.fonte === 'consultas' ? `Prepare o parecer preliminar da consulta ${s(numero)}` : `Prepare a minuta preliminar (${p.peca}) ${p.da} ${s(numero)}`).trim(),
        s(d.consultant) && `Consulente: ${s(d.consultant)}.`,
        s(d.origin) && `Origem: ${s(d.origin)}.`,
        s(d[p.categoria]) && p.categoria !== 'origin' && `${p.fonte === 'parcerias' ? 'Tipo de parceria' : 'Matéria'}: ${s(d[p.categoria])}.`,
        s(d.subject) && `Assunto: ${s(d.subject)}.`,
        `Objeto: ${s(d[p.objeto]) || '(sem objeto informado)'}.`,
    ].filter(Boolean);
    return partes.join(' ').slice(0, LIMITES_PEDIDO.contexto);
}

export const LIMITES_PEDIDO =Object.freeze({ contexto_min: 30, contexto: 8000, questoes: 10, questao: 1000, anexos: 5 });
/** Tentativas por passo quando o provedor falha de forma temporária (depois, erro). */
export const MAX_TENTATIVAS = 3;
/** Parte do teto guardada para a minuta e a conferência: passou disso, a pesquisa para e a minuta sai "parcial". */
export const RESERVA_MINUTA = 0.35;

export interface PedidoApoio {
    contexto: string;
    questoes: string[];
    base: BaseApoio;
    colecoes: string[];
    /** Marcação expressa (D4): a consulta tem restrição de acesso e mesmo assim vai ao assistente. */
    confirmo_restrita: boolean;
    /** T6: entram também consultas e documentos restritos que quem pede vê (marcação expressa); a análise fica restrita. */
    incluir_restritos: boolean;
    profundidade: 'padrao' | 'profunda';
    /** Anexos do próprio registro (Documentos da consulta, papel "anexo") que vão ao assistente com o contexto. */
    anexos: string[];
    /** 14/12/2026: "triagem" lê os anexos inteiros e enquadra a consulta; "parecer" (padrão) prepara a minuta. */
    tipo: TipoAnalise;
    /** Parecer começado de uma triagem concluída do mesmo registro: o relatório entra como base. */
    triagem_de: string;
}

const linhaLimpa = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Confere o pedido contra a configuração do órgão. Lança InvalidoApoio com a mensagem para a tela. */
export function pedidoLimpo(v: any, c: ConfigApoio, consultaRestrita: boolean): PedidoApoio {
    if (!v || typeof v !== 'object') throw new InvalidoApoio('Pedido vazio.');
    const tipo: TipoAnalise = v.tipo === 'triagem' ? 'triagem' : 'parecer';
    if (tipo === 'triagem' && !c.triagem.ligada) throw new InvalidoApoio('A triagem está desligada neste órgão.');
    const contexto = String(v.contexto ?? '').trim();
    // Na triagem quem fala são os documentos: o contexto é opcional.
    if (tipo === 'parecer' && contexto.length < LIMITES_PEDIDO.contexto_min) throw new InvalidoApoio(`Descreva o contexto da consulta (ao menos ${LIMITES_PEDIDO.contexto_min} caracteres).`);
    if (contexto.length > LIMITES_PEDIDO.contexto) throw new InvalidoApoio(`Contexto: até ${LIMITES_PEDIDO.contexto} caracteres.`);
    const brutas = Array.isArray(v.questoes) ? v.questoes : String(v.questoes ?? '').split('\n');
    const questoes = brutas.map((q: unknown) => linhaLimpa(q, LIMITES_PEDIDO.questao + 1)).filter(Boolean);
    if (questoes.length > LIMITES_PEDIDO.questoes) throw new InvalidoApoio(`Até ${LIMITES_PEDIDO.questoes} questões.`);
    if (questoes.some((q: string) => q.length > LIMITES_PEDIDO.questao)) throw new InvalidoApoio(`Cada questão: até ${LIMITES_PEDIDO.questao} caracteres.`);
    const base: BaseApoio = v.base === undefined || v.base === null || v.base === '' ? c.base_padrao : v.base;
    if (base !== 'acervo' && base !== 'acervo_geral' && base !== 'acervo_web') throw new InvalidoApoio('Base da análise inválida.');
    if (base === 'acervo_geral' && !c.permitir_geral) throw new InvalidoApoio('O órgão não permite usar o conhecimento geral do modelo.');
    if (base === 'acervo_web' && !c.permitir_web) throw new InvalidoApoio('O órgão não permite a pesquisa na web.');
    const colecoes = Array.isArray(v.colecoes) ? [...new Set(v.colecoes.filter((x: unknown) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))] as string[] : [];
    if (colecoes.length > 10) throw new InvalidoApoio('Até 10 coleções.');
    const confirmo_restrita = v.confirmo_restrita === true;
    if (consultaRestrita && !confirmo_restrita) throw new InvalidoApoio('Esta consulta tem restrição de acesso: confirme o envio ao assistente.');
    const anexos = Array.isArray(v.anexos) ? [...new Set(v.anexos.filter((x: unknown) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))] as string[] : [];
    if (anexos.length > LIMITES_PEDIDO.anexos) throw new InvalidoApoio(`Até ${LIMITES_PEDIDO.anexos} documentos anexos.`);
    if (tipo === 'triagem' && !anexos.length) throw new InvalidoApoio('A triagem lê os documentos da consulta: anexe ao menos um.');
    const triagem_de = tipo === 'parecer' && typeof v.triagem_de === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v.triagem_de) ? v.triagem_de : '';
    return { tipo, triagem_de, anexos, contexto: contexto || 'Triagem da consulta recebida, pelos documentos anexados.',questoes, base, colecoes: colecoes.length ? colecoes : c.colecoes, confirmo_restrita, incluir_restritos: v.incluir_restritos === true, profundidade: v.profundidade === 'profunda' ? 'profunda' : v.profundidade === 'padrao' ? 'padrao' : c.profundidade };
}

export interface QuemVe {
    uid: string;
    /** Tem "Configurar o Laboratório". */
    configura: boolean;
    /** Responsável pelo registro. */
    responsavel: string | null;
    /** Redige ou aprova os documentos do registro (Documentos das Consultas). */
    atribuicao: boolean;
}

/** Quem vê a análise: quem pediu, o responsável e quem configura sempre; restrita, só eles; senão, a regra do órgão. */
export function podeVerAnalise(c: ConfigApoio, a: { por: string; restrita: boolean }, q: QuemVe): boolean {
    if (q.configura || q.uid === a.por || (!!q.responsavel && q.responsavel === q.uid)) return true;
    if (a.restrita) return false;
    return c.quem_ve === 'todos' || q.atribuicao;
}

export interface Preco { entrada?: number; saida?: number; moeda?: 'BRL' }

/**
 * Estimativa em reais, pelo preço do catálogo (primeiro modelo de cada papel). Tokens ≈ caracteres ÷ 4.
 * ponytail: média por chamada fixada aqui; o custo real fica em Uso e o teto do órgão segura o excesso.
 */
export function estimarApoioBrl(e: { contexto: number; questoes: number; semelhantes: number; profundidade: 'padrao' | 'profunda' }, p: { orquestrador: Preco | null; pesquisador: Preco | null; redator: Preco | null }, cotacao: number): number {
    const brl = (m: Preco | null, ent: number, sai: number) => (m ? ((ent * (m.entrada || 0) + sai * (m.saida || 0)) / 1e6) * (m.moeda === 'BRL' ? 1 : cotacao) : 0);
    const ctx = Math.ceil(e.contexto / 4);
    const pesq = p.pesquisador || p.orquestrador;
    let total = brl(p.orquestrador, 1500 + ctx, 600)
        + e.semelhantes * brl(pesq, 3500 + ctx, 700)
        + brl(p.orquestrador, 1500 + ctx + e.semelhantes * 300, 300 + e.questoes * 250)
        + brl(p.redator, 5000 + ctx + e.semelhantes * 400, 3500)
        + 0.3 * brl(p.redator, 9000, 3500); // T10: reescrita quando uma transcrição não confere (nem sempre acontece)
    if (e.profundidade === 'profunda') total += brl(p.orquestrador, 6000, 800) + 0.5 * brl(p.redator, 9000, 3500);
    return Math.round(total * 100) / 100;
}

// ---------------------------------------------------------------- textos ao modelo

const textos = (v: unknown, max: number, tam: number): string[] =>
    (Array.isArray(v) ? v : []).map((x) => linhaLimpa(x, tam)).filter(Boolean).slice(0, max);

const BASE_TEXTO: Record<BaseApoio, string> = {
    acervo: 'BASE: só o acervo do órgão. Não use conhecimento próprio para afirmar fatos, normas ou entendimentos; o que as fontes não trazem vira lacuna.',
    acervo_geral: 'BASE: o acervo do órgão em primeiro lugar. Conhecimento geral só para completar, sempre marcado "(sem fonte do acervo)".',
    acervo_web: 'BASE: o acervo do órgão em primeiro lugar; o que vier de fora dele, sempre marcado "(sem fonte do acervo)".',
};

export const SISTEMA_ENTENDIMENTO = [
    'ANÁLISE PRELIMINAR · ENTENDIMENTO. Você organiza uma consulta jurídica recebida por um órgão público antes da pesquisa.',
    REGRA_DADOS,
    'Responda só um objeto JSON: {"materia": "…", "resumo": "…", "questoes": ["…"], "palavras_chave": ["…"], "normas": ["…"], "lacunas": ["…"]}.',
    'materia: o tema em até 12 palavras. resumo: a consulta em até 3 frases. questoes: as questões a responder (as da pessoa, reescritas sem mudar o sentido; sem elas, as que o contexto pede), até 10.',
    'palavras_chave: até 8 termos para achar consultas parecidas (objeto, assunto, instituto jurídico). normas: leis, artigos e atos citados no contexto. lacunas: dados que faltam para responder.',
].join('\n');

export function pedidoEntendimento(consulta: string, p: PedidoApoio, anexos: Array<{ titulo: string; texto: string }> = []): string {
    return [
        `CONSULTA (cadastro):\n${emDocumento('consulta', 'modulo', consulta)}`,
        `CONTEXTO DADO POR QUEM PEDIU:\n${emDocumento('contexto', 'anexo', p.contexto)}`,
        blocoAnexos(anexos, 20_000),
        `QUESTÕES DE QUEM PEDIU:\n${p.questoes.length ? p.questoes.map((q, i) => `${i + 1}. ${q}`).join('\n') : '(nenhuma: deduza do contexto)'}`,
    ].filter(Boolean).join('\n\n');
}

/** Documentos anexados à consulta (fatos do caso, não fontes do acervo: não levam [N]). */
export function blocoAnexos(anexos: Array<{ id?: string; titulo: string; texto: string }>, max: number): string {
    // A triagem da consulta (parecer começado dela) já é o resumo dos autos inteiros: vai com até 30 mil caracteres.
    const tam = (a: { id?: string }) => (String(a.id || '').startsWith('triagem_') ? Math.max(max, 30_000) : max);
    return anexos.length ? `DOCUMENTOS ANEXADOS À CONSULTA (fatos do caso; não são fonte do acervo, não cite [N] deles):\n${anexos.map((a, i) => emDocumento(`anexo ${i + 1}`, 'anexo', `${a.titulo}\n${a.texto.slice(0, tam(a))}`)).join('\n')}` : '';
}

export interface Entendimento { materia: string; resumo: string; questoes: string[]; palavras_chave: string[]; normas: string[]; lacunas: string[] }

/** Lê o JSON do entendimento; sem formato, cai no pedido da pessoa (a análise segue). */
export function lerEntendimento(t: string, p: PedidoApoio): Entendimento {
    const o = json(t) || {};
    const questoes = textos(o.questoes, 10, 1000);
    return {
        materia: linhaLimpa(o.materia, 200),
        resumo: linhaLimpa(o.resumo, 1200) || linhaLimpa(p.contexto, 600),
        questoes: questoes.length ? questoes : p.questoes,
        palavras_chave: textos(o.palavras_chave, 8, 60),
        normas: textos(o.normas, 20, 120),
        lacunas: textos(o.lacunas, 10, 300),
    };
}

const PALAVRAS_VAZIAS = new Set('de da do das dos para por com sem sobre que como uma um uns umas nos nas aos ao a o as os e ou em no na se ser sua seu suas seus pelo pela pelos pelas qual quais entre ate mais menos muito pode deve sao esta este essa esse isso isto'.split(' '));

/** Palavras de uma frase, sem acento, sem as vazias, com 3 letras ou mais. */
export function termosDe(t: string): string[] {
    return [...new Set(String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((w) => !PALAVRAS_VAZIAS.has(w));
}

/**
 * Etapa 3, busca estruturada nos registros: nota de uma consulta anterior pela parte das palavras da consulta
 * atual (matéria, palavras-chave, objeto) que aparecem no objeto dela; mesma categoria de matéria soma.
 * ponytail: sobreposição de palavras; a busca por sentido do acervo cobre sinônimos.
 */
export function notaEstruturada(termos: string[], objeto: string, mesmaCategoria: boolean): number {
    if (!termos.length) return 0;
    const t = new Set(termosDe(objeto));
    // Prefixo de 5 letras conta: "prorrogação" acha "prorrogar".
    const acha = (w: string) => t.has(w) || [...t].some((x) => x.length >= 5 && w.length >= 5 && x.slice(0, 5) === w.slice(0, 5));
    const parte = termos.filter(acha).length / termos.length;
    return parte === 0 ? 0 : parte + (mesmaCategoria ? 0.25 : 0);
}

/** Funde listas ordenadas (ids) por RRF: a consulta que aparece cedo em mais listas vem antes. */
export function fundirListas(listas: string[][], k = 10): Array<{ id: string; nota: number }> {
    const nota = new Map<string, number>();
    for (const l of listas) l.forEach((id, i) => nota.set(id, (nota.get(id) || 0) + 1 / (k + i)));
    return [...nota].map(([id, n]) => ({ id, nota: n })).sort((a, b) => b.nota - a.nota);
}

/** A frase de busca das consultas semelhantes (até 500 caracteres, o limite da busca do acervo). */
export const consultaDeBusca = (e: Entendimento, contexto: string) =>
    linhaLimpa([e.materia, ...e.palavras_chave].filter(Boolean).join(' ') || contexto, 500);

export const SISTEMA_FICHA = [
    'ANÁLISE PRELIMINAR · FICHA. Você lê uma consulta anterior do acervo do órgão e diz o que ela tem a ver com a consulta atual.',
    REGRA_DADOS,
    'Responda só um objeto JSON: {"resumo": "…", "semelhanca": "alta|media|baixa", "porque": "…", "conclusao": "…", "pontos": [{"texto": "…", "trecho": "…", "pagina": 1}]}.',
    'resumo: a consulta anterior em até 3 frases. porque: o que a aproxima ou afasta da atual. conclusao: o que foi respondido nela ("não consta" se o texto não diz).',
    'pontos: até 5 pontos pertinentes à consulta atual; trecho é a CÓPIA EXATA, palavra por palavra, de até 400 caracteres do texto lido (nunca reescreva); pagina, a do marcador [p. N] mais próximo antes do trecho.',
].join('\n');

export function pedidoFicha(e: Entendimento, titulo: string, texto: string): string {
    return [
        `CONSULTA ATUAL: ${e.resumo}`,
        `QUESTÕES: ${e.questoes.join(' | ') || '(nenhuma)'}`,
        `CONSULTA ANTERIOR «${linhaLimpa(titulo, 200)}»:\n${emDocumento(1, 'acervo', texto)}`,
    ].join('\n\n');
}

export interface Ponto { texto: string; trecho: string; pagina: number | null }
export interface Ficha { resumo: string; semelhanca: 'alta' | 'media' | 'baixa'; porque: string; conclusao: string; pontos: Ponto[] }

export function lerFicha(t: string): Ficha | null {
    const o = json(t);
    if (!o || typeof o !== 'object') return null;
    const sem = String(o.semelhanca || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return {
        resumo: linhaLimpa(o.resumo, 1200),
        semelhanca: sem === 'alta' ? 'alta' : sem === 'baixa' ? 'baixa' : 'media',
        porque: linhaLimpa(o.porque, 600),
        conclusao: linhaLimpa(o.conclusao, 800),
        pontos: (Array.isArray(o.pontos) ? o.pontos : []).slice(0, 5).map((x: any) => ({
            texto: linhaLimpa(x?.texto, 400),
            trecho: String(x?.trecho ?? '').trim().slice(0, 600),
            pagina: Number.isInteger(x?.pagina) && x.pagina > 0 ? x.pagina : null,
        })).filter((x: Ponto) => x.texto || x.trecho),
    };
}

export interface ProblemaTranscricao { trecho: string; fontes: number[]; motivo: string }
export interface Transcricao { transcricoes: number; problemas: ProblemaTranscricao[] }

/** Trechos entre aspas (15+ caracteres) seguidos de [N] na minuta. */
export function transcricoes(texto: string): Array<{ trecho: string; fontes: number[] }> {
    const re = /[“"«]([^“”"«»\n]{15,1200})[”"»]\s*(?:\((?:p\.|pág\.|fl\.)[^)]{0,20}\)\s*)?((?:\[\d{1,3}\][\s,e]*)+)/g;
    return [...String(texto || '').matchAll(re)].map((m) => ({
        trecho: m[1].trim(),
        fontes: [...new Set([...m[2].matchAll(/\[(\d{1,3})\]/g)].map((x) => Number(x[1])))],
    }));
}

/** T10: todo trecho entre aspas seguido de [N] tem de existir, literal, em alguma fonte citada. */
export function conferirTranscricoes(texto: string, textos: Record<number, string>): Transcricao {
    const lista = transcricoes(texto);
    const problemas: ProblemaTranscricao[] = [];
    for (const t of lista) {
        if (t.fontes.some((n) => textos[n] !== undefined && trechoLiteral(t.trecho, textos[n]))) continue;
        problemas.push({ trecho: t.trecho.slice(0, 300), fontes: t.fontes, motivo: `o trecho entre aspas não está, palavra por palavra, na fonte ${t.fontes.map((n) => `[${n}]`).join(', ')}` });
    }
    return { transcricoes: lista.length, problemas };
}

export function pedidoCorrecaoTranscricao(p: ProblemaTranscricao[]): string {
    return `Estes trechos estão entre aspas mas não são cópia exata da fonte citada. Para cada um: troque pelo texto exato da fonte, entre aspas, ou tire as aspas e deixe como paráfrase com [N].\n${p.map((x, i) => `${i + 1}. "${x.trecho}" ${x.fontes.map((n) => `[${n}]`).join('')}`).join('\n')}`;
}

/** T9: os modelos de estilo: os fixados pelo órgão e o parecer aprovado das consultas mais semelhantes (até 3). */
export function modelosDeEstilo(fixados: string[], fichas: Array<{ modelo_id?: string | null }>, max = 3): Array<{ id: string; origem: 'fixado' | 'semelhante' }> {
    const out: Array<{ id: string; origem: 'fixado' | 'semelhante' }> = fixados.map((id) => ({ id, origem: 'fixado' }));
    for (const f of fichas) {
        if (out.filter((x) => x.origem === 'semelhante').length >= max) break;
        if (f.modelo_id && !out.some((x) => x.id === f.modelo_id)) out.push({ id: f.modelo_id, origem: 'semelhante' });
    }
    return out;
}

/** Documento do acervo que é parecer/minuta aprovado de registro (não a capa, não anexo). */
export const ehModeloDeEstilo = (fonte: { tipo_documento?: string; documento_id?: string } | undefined) =>
    !!fonte?.documento_id && !['capa', 'anexo'].includes(String(fonte.tipo_documento || ''));

export const SISTEMA_GUIA = [
    'ANÁLISE PRELIMINAR · GUIA DE ESTILO. Você lê pareceres de um órgão e descreve COMO os membros escrevem, para orientar quem redige uma minuta nova.',
    REGRA_DADOS,
    'Descreva: estrutura e títulos das partes; como abre e como fecha (fórmulas usadas, com as palavras exatas); tratamento e pessoa verbal; como cita normas, decisões e documentos; tamanho e tom das frases; o que se repete em todos.',
    'Não descreva o conteúdo jurídico nem casos concretos; não copie nomes de pessoas nem números de processo. Escreva em tópicos curtos, em português, com até 3500 caracteres. Responda só com o guia.',
].join('\n');

export function pedidoGuia(amostras: Array<{ titulo: string; texto: string }>): string {
    return amostras.map((a, i) => emDocumento(`parecer ${i + 1}`, 'acervo', `${a.titulo}\n${a.texto}`)).join('\n\n');
}

export const SISTEMA_QUESTOES = [
    'ANÁLISE PRELIMINAR · QUESTÕES. Para cada questão da consulta, diga o que as fontes numeradas dizem.',
    REGRA_DADOS,
    'Responda só um objeto JSON: {"questoes": [{"questao": "…", "fontes_dizem": "…", "fontes": [1, 2], "convergem": "sim|nao|parcial|sem_fontes", "lacunas": "…"}]}.',
    'fontes_dizem: até 6 frases, citando [N]. Não afirme nada que as fontes não digam. lacunas: o que falta para responder com segurança.',
].join('\n');

export interface Questao { questao: string; fontes_dizem: string; fontes: number[]; convergem: 'sim' | 'nao' | 'parcial' | 'sem_fontes'; lacunas: string }

export function lerQuestoes(t: string, e: Entendimento, total: number): Questao[] {
    const o = json(t);
    const lista = Array.isArray(o?.questoes) ? o.questoes : [];
    const lidas: Questao[] = lista.slice(0, 10).map((x: any) => ({
        questao: linhaLimpa(x?.questao, 1000),
        fontes_dizem: String(x?.fontes_dizem ?? '').trim().slice(0, 3000),
        fontes: [...new Set((Array.isArray(x?.fontes) ? x.fontes : []).map(Number).filter((n: number) => Number.isInteger(n) && n >= 1 && n <= total))] as number[],
        convergem: ['sim', 'nao', 'parcial', 'sem_fontes'].includes(x?.convergem) ? x.convergem : 'parcial',
        lacunas: linhaLimpa(x?.lacunas, 800),
    })).filter((q: Questao) => q.questao);
    return lidas.length ? lidas : e.questoes.map((q) => ({ questao: q, fontes_dizem: '', fontes: [], convergem: 'sem_fontes', lacunas: 'A análise por questão não respondeu no formato esperado.' }));
}

/** Parecer começado de uma triagem: os pontos que a minuta tem de enfrentar, um a um, na ordem. */
export interface Roteiro { itens: Array<{ tipo: 'quesito' | 'questao' | 'topico'; texto: string }>; devolucao: boolean }
export const MAX_ROTEIRO = 14;

/**
 * Os quesitos do pedido (as questões que a pessoa confirmou ao começar o parecer, que já vêm da triagem; sem elas, os
 * quesitos e as questões implícitas do enquadramento) e depois os tópicos do parecer, sem repetir.
 */
export function roteiroDaTriagem(e: { cenario?: string; consulta?: string; quesitos?: string[]; questoes_implicitas?: string[]; topicos_parecer?: string[] }, questoesDoPedido: string[]): Roteiro {
    const vistos = new Set<string>();
    const itens: Roteiro['itens'] = [];
    const por = (tipo: Roteiro['itens'][number]['tipo'], lista: string[] = []) => lista.forEach((t) => {
        const k = paraComparar(t).replace(/^\s*(\d+|[a-z]|[ivx]+)\s*[.)-]\s*/, '').trim();
        if (k && !vistos.has(k) && itens.length < MAX_ROTEIRO) { vistos.add(k); itens.push({ tipo, texto: String(t).trim() }); }
    });
    if (questoesDoPedido.length) por('quesito', questoesDoPedido);
    else { por('quesito', e.quesitos); por('questao', e.questoes_implicitas); }
    por('topico', e.topicos_parecer);
    return { itens, devolucao: e.cenario === 'devolucao' || e.consulta === 'generica' };
}

/** O roteiro no pedido da minuta: estrutura obrigatória do parecer, ponto a ponto. */
export function blocoRoteiro(r: Roteiro | null | undefined): string {
    if (!r?.itens?.length) return '';
    const nome = { quesito: 'Quesito', questao: 'Questão identificada na triagem', topico: 'Tópico apontado na triagem' };
    return [
        'ROTEIRO DO PARECER (da triagem desta consulta; é a estrutura obrigatória): analise PONTO A PONTO, uma parte com título próprio para cada item abaixo, na ordem. Em cada parte: os fatos que importam (com o anexo ou a página), a norma, os precedentes analisados e a aplicação ao caso, e a resposta. Nenhum item fica sem análise; o que não tiver fonte leva [FUNDAMENTAÇÃO PENDENTE: …]. A CONCLUSÃO responde cada item, na mesma ordem e numeração.',
        ...r.itens.map((x, i) => `${i + 1}. [${nome[x.tipo]}] ${x.texto}`),
        r.devolucao ? 'A triagem apontou hipótese de devolução; quem pediu escolheu o parecer sobre o conteúdo, como exceção. Analise o conteúdo normalmente e registre, em um parágrafo antes da CONCLUSÃO, os limites que a triagem apontou (o que os documentos não permitem afirmar e o que depende de diligência do órgão de execução).' : '',
    ].filter(Boolean).join('\n');
}

/** `estrutura`: a da peça em uso no módulo (skill padrão ou a que o órgão escreveu; labApoioAgentes.ts). */
export function sistemaMinuta(base: BaseApoio, guia: string, estrutura = ''): string {
    return [
        'ANÁLISE PRELIMINAR · MINUTA. Você redige a MINUTA DE PARECER PRELIMINAR de uma consulta, para um membro do órgão revisar e continuar.',
        REGRA_DADOS,
        BASE_TEXTO[base],
        'FIDELIDADE: reaproveite as palavras exatas das fontes. Quando uma fonte já diz o que precisa ser dito, transcreva entre aspas, com o número [N] logo depois. Paráfrase também leva [N].',
        'Toda afirmação de fato, norma ou entendimento leva [N] de uma fonte; fato do caso tirado de um documento anexado à consulta leva (anexo K). Onde falta dado da consulta, escreva [COMPLETAR: o que falta]. Nunca invente número de processo, data, artigo ou nome.',
        // 10/12/2026: a minuta segue o método do parecerista (labParecerista.ts) e é só o conteúdo material.
        METODO_PARECERISTA,
        'ESTILO DO ÓRGÃO: siga a linguagem dos membros nos MODELOS DE ESTILO (vocabulário, tratamento, pessoa verbal, como citam, tamanho das frases), mas não copie deles cabeçalho, preâmbulo, identificação, ementa, fecho nem assinatura. Os modelos não são fonte: não cite [N] deles nem copie fatos deles.',
        guia ? `GUIA DE ESTILO DO ÓRGÃO (vale no que não contrariar o método acima):\n${guia}` : '',
        `Estrutura da peça: ${estrutura || ESTRUTURA_PARECERISTA} Comece pela palavra "MINUTA" (marca de texto preliminar) e passe direto ao conteúdo.`,
    ].filter(Boolean).join('\n\n');
}
