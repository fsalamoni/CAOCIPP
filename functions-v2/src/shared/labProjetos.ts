// ============================================================================
// Laboratório, etapa 12: projetos e memória (docs/LABORATORIO.md, seção 6.15).
// Regras puras: limpeza do projeto, da memória, do pedido "lembre que…" e da
// busca no texto das conversas. O servidor (laboratorio/projetos.ts) grava.
// ============================================================================

export class InvalidoProjeto extends Error {}

export const LIMITES = { docs: 20, colecoes: 3, registros: 10, membros: 100, instrucoes: 4000, memoria: 50, texto_memoria: 500, texto_busca: 30_000 } as const;
export const MODULOS_REGISTRO = ['pe', 'consultas', 'expedientes', 'parcerias'] as const;
export type ModuloRegistro = typeof MODULOS_REGISTRO[number];
export const NOME_MODULO_REGISTRO: Record<ModuloRegistro, string> = { pe: 'Processo Eletrônico', consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };

export interface RegistroProjeto { modulo: ModuloRegistro; registro: string; titulo: string; link: string | null }
export interface Projeto {
    nome: string; descricao: string; instrucoes: string;
    docs: string[]; colecoes: string[]; registros: RegistroProjeto[]; membros: string[];
}
export interface ItemMemoria { id: string; texto: string; origem: 'pessoa' | 'assistente' | 'orgao'; em: string; tipo?: TipoMemoria }
/** A6: fato (sobre a pessoa ou o trabalho) ou procedimento (como ela faz). O terceiro tipo, o episódio, é o resumo da conversa. */
export type TipoMemoria = 'fato' | 'procedimento';
/** A6: sugestão do assistente, só entra na memória se a pessoa aprovar. */
export interface SugestaoMemoria { id: string; texto: string; tipo: TipoMemoria; conversa: string; em: string; substitui?: { id: string; texto: string } }
export const MAX_SUGESTOES = 20;
/** B4: item que deixou de valer (apagado ou trocado), com a data de fim. Não vai ao assistente. */
export interface ItemHistorico extends ItemMemoria { ate: string; motivo: 'substituido' | 'encerrado'; substituido_por?: string }
export const MAX_HISTORICO = 50;

export const historicoDe = (v: unknown): ItemHistorico[] => (Array.isArray(v) ? v : [])
    .filter((x: any) => typeof x?.texto === 'string' && x.texto.trim() && x.ate)
    .map((x: any) => ({
        ...memoriaDe([x])[0], ate: String(x.ate), motivo: (x.motivo === 'substituido' ? 'substituido' : 'encerrado') as ItemHistorico['motivo'],
        ...(typeof x.substituido_por === 'string' ? { substituido_por: x.substituido_por.slice(0, LIMITES.texto_memoria) } : {}),
    }))
    .slice(-MAX_HISTORICO);

/** B4: o que saiu da memória (encerrado) ou mudou de texto (substituído) vai ao histórico, com a data de fim; guarda os 50 mais recentes. */
export function comHistorico(historico: ItemHistorico[], antes: ItemMemoria[], depois: ItemMemoria[], agora: string): ItemHistorico[] {
    const novos: ItemHistorico[] = [];
    for (const a of antes) {
        const d = depois.find((x) => x.id === a.id);
        if (!d) novos.push({ ...a, ate: agora, motivo: 'encerrado' });
        else if (d.texto !== a.texto) novos.push({ ...a, ate: agora, motivo: 'substituido', substituido_por: d.texto });
    }
    return [...historico, ...novos].slice(-MAX_HISTORICO);
}

/** Sugestões novas: sem repetir a memória nem as que já esperam; as mais recentes ficam quando passa do limite. */
export function juntarSugestoes(memoria: ItemMemoria[], atuais: SugestaoMemoria[], novas: Array<{ texto: string; tipo: TipoMemoria; substitui?: string }>, conversa: string, agora: string): SugestaoMemoria[] {
    const vistos = new Set([...memoria, ...atuais].map((x) => x.texto.toLowerCase()));
    const out = [...atuais];
    for (const n of novas) {
        const texto = n.texto.slice(0, LIMITES.texto_memoria);
        if (vistos.has(texto.toLowerCase())) continue;
        vistos.add(texto.toLowerCase());
        // B4: o fato novo que contradiz um da memória aponta qual troca (só se o item ainda vale).
        const velho = n.substitui ? memoria.find((m) => m.id === n.substitui) : undefined;
        out.push({ id: `s${Date.now().toString(36)}${out.length}`, texto, tipo: n.tipo, conversa, em: agora, ...(velho ? { substitui: { id: velho.id, texto: velho.texto } } : {}) });
    }
    return out.slice(-MAX_SUGESTOES);
}

export const sugestoesDe = (v: unknown): SugestaoMemoria[] => (Array.isArray(v) ? v : [])
    .filter((x: any) => typeof x?.texto === 'string' && x.texto.trim() && x.id)
    .map((x: any) => ({ id: String(x.id), texto: String(x.texto).slice(0, LIMITES.texto_memoria), tipo: (x.tipo === 'procedimento' ? 'procedimento' : 'fato') as TipoMemoria, conversa: String(x.conversa || ''), em: String(x.em || ''), ...(x.substitui?.id ? { substitui: { id: String(x.substitui.id), texto: String(x.substitui.texto || '').slice(0, LIMITES.texto_memoria) } } : {}) }))
    .slice(-MAX_SUGESTOES);

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const linha = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const ids = (v: unknown, max: number) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((x) => ID.test(x)))].slice(0, max);

/** O que a tela manda ao salvar um projeto. `registros` chegam só com módulo e referência; o servidor confere e dá o título. */
export function projetoLimpo(v: any): Projeto {
    const nome = linha(v?.nome, 120);
    if (!nome) throw new InvalidoProjeto('Dê um nome ao projeto.');
    const registros: RegistroProjeto[] = [];
    for (const r of Array.isArray(v?.registros) ? v.registros : []) {
        const modulo = String(r?.modulo || '') as ModuloRegistro;
        const registro = linha(r?.registro, 120);
        if (!MODULOS_REGISTRO.includes(modulo) || !registro) continue;
        if (registros.some((x) => x.modulo === modulo && x.registro === registro)) continue;
        registros.push({ modulo, registro, titulo: linha(r?.titulo, 200) || registro, link: typeof r?.link === 'string' && r.link.startsWith('/') ? r.link.slice(0, 300) : null });
    }
    if (registros.length > LIMITES.registros) throw new InvalidoProjeto(`Até ${LIMITES.registros} registros dos módulos por projeto.`);
    if (Array.isArray(v?.docs) && v.docs.length > LIMITES.docs) throw new InvalidoProjeto(`Até ${LIMITES.docs} documentos do acervo por projeto.`);
    if (Array.isArray(v?.colecoes) && v.colecoes.length > LIMITES.colecoes) throw new InvalidoProjeto(`Até ${LIMITES.colecoes} coleções por projeto.`);
    return {
        nome, descricao: linha(v?.descricao, 300),
        instrucoes: (typeof v?.instrucoes === 'string' ? v.instrucoes : '').replace(/\r\n/g, '\n').trim().slice(0, LIMITES.instrucoes),
        docs: ids(v?.docs, LIMITES.docs), colecoes: ids(v?.colecoes, LIMITES.colecoes), registros,
        membros: ids(v?.membros, LIMITES.membros),
    };
}

/** Quem participa: a dona e os membros marcados. */
export const participa = (p: { dono: string; membros?: string[] }, uid: string) => p.dono === uid || (p.membros || []).includes(uid);

/** Itens de memória vindos da tela: texto curto, sem repetir; os existentes mantêm id, origem e data. */
export function memoriaLimpa(v: unknown, antes: ItemMemoria[], agora: string, origemNova: ItemMemoria['origem']): ItemMemoria[] {
    const lista = Array.isArray(v) ? v : [];
    if (lista.length > LIMITES.memoria) throw new InvalidoProjeto(`Até ${LIMITES.memoria} itens de memória.`);
    const out: ItemMemoria[] = [];
    for (const x of lista) {
        const texto = linha(x?.texto, LIMITES.texto_memoria);
        if (!texto || out.some((o) => o.texto.toLowerCase() === texto.toLowerCase())) continue;
        // B4: sem id, o mesmo texto é o mesmo item (não vai ao histórico só por ter sido reenviado).
        const velho = antes.find((a) => a.id === x?.id) || (x?.id ? undefined : antes.find((a) => a.texto.toLowerCase() === texto.toLowerCase() && !out.some((o) => o.id === a.id)));
        out.push(velho
            ? { ...velho, texto, ...(velho.texto !== texto ? { em: agora } : {}) }
            : { id: `m${Date.now().toString(36)}${out.length}`, texto, origem: origemNova, em: agora });
    }
    return out;
}

/** Memória guardada (lida do banco), tolerante a dado velho. */
export const memoriaDe = (v: unknown): ItemMemoria[] => (Array.isArray(v) ? v : [])
    .filter((x: any) => typeof x?.texto === 'string' && x.texto.trim())
    .map((x: any) => ({
        id: String(x.id || ''), texto: String(x.texto).slice(0, LIMITES.texto_memoria), origem: (['pessoa', 'assistente', 'orgao'].includes(x.origem) ? x.origem : 'pessoa') as ItemMemoria['origem'], em: String(x.em || ''),
        ...(x.tipo === 'fato' || x.tipo === 'procedimento' ? { tipo: x.tipo as TipoMemoria } : {}),
    }))
    .slice(0, LIMITES.memoria);

/** Configuração de memória do órgão: itens do órgão e se a memória pessoal está ligada (padrão: ligada). */
export const configMemoria = (v: any) => ({ orgao: memoriaDe(v?.orgao), pessoal: v?.pessoal !== false, historico: historicoDe(v?.historico) });

/**
 * "Lembre que…", "lembre-se de que…", "memorize…", "anote que…" no começo do pedido (sem "?" no fim):
 * devolve o que guardar (ou null). Aprendizado só explícito, sem IA, para nada ficar oculto.
 */
export function pedidoDeLembrar(pergunta: string): string | null {
    const m = /^\s*(?:por favor,?\s*)?(?:lembre(?:-se)?|memorize|anote)(?:\s+(?:de\s+)?que|\s*:)?\s+([\s\S]+)$/i.exec(pergunta);
    if (!m || /\?\s*$/.test(pergunta)) return null;
    const t = m[1].replace(/\s+/g, ' ').trim().replace(/^que\s+/i, '');
    if (t.length < 3) return null;
    const limpo = t.charAt(0).toUpperCase() + t.slice(1);
    return (/[.!?]$/.test(limpo) ? limpo : `${limpo}.`).slice(0, LIMITES.texto_memoria);
}

/** Bloco para o redator: memória do órgão e preferências da pessoa (vazio quando não há nada). */
export function blocoMemoria(orgao: ItemMemoria[], pessoal: ItemMemoria[]): string {
    const partes: string[] = [];
    if (orgao.length) partes.push(`MEMÓRIA DO ÓRGÃO (siga, salvo pedido contrário da pessoa):\n${orgao.map((x) => `- ${x.texto}`).join('\n')}`);
    const procs = pessoal.filter((x) => x.tipo === 'procedimento');
    const prefs = pessoal.filter((x) => x.tipo !== 'procedimento');
    if (prefs.length) partes.push(`PREFERÊNCIAS DA PESSOA (ela mesma registrou ou aprovou; siga quando couber):\n${prefs.map((x) => `- ${x.texto}`).join('\n')}`);
    if (procs.length) partes.push(`COMO A PESSOA FAZ (procedimentos que ela aprovou; siga quando o pedido for desse tipo):\n${procs.map((x) => `- ${x.texto}`).join('\n')}`);
    return partes.join('\n\n');
}

// ---- busca no texto das conversas

export const normalBusca = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const termosBusca = (q: unknown) => [...new Set(normalBusca(String(q || '')).split(' ').filter((t) => t.length >= 2))].slice(0, 8);
export const casaBusca = (texto: string, termos: string[]) => termos.length > 0 && termos.every((t) => ` ${texto} `.includes(t));

/** Junta um turno ao texto de busca da conversa, guardando o fim quando passa do limite. */
export function textoBuscaCom(antes: string, pergunta: string, resposta: string): string {
    const novo = `${antes || ''} ${normalBusca(pergunta)} ${normalBusca(resposta)}`.replace(/\s+/g, ' ').trim();
    return novo.length > LIMITES.texto_busca ? novo.slice(novo.length - LIMITES.texto_busca) : novo;
}
