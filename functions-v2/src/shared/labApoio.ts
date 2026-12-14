// Análise preliminar do assistente nos registros (docs/ANALISE_PRELIMINAR.md). FUNÇÃO RESERVADA:
// só existe no órgão a que o super-admin concedeu. Regras puras, sem Firestore, para o teste rodar sem emulador.
// Nome neutro ("apoio") de propósito: o JavaScript do site é público.
import { AGENTES_IDS, LIMITES_AGENTES, configMotor, type ConfigMotor } from './labApoioAgentes';
import { configTriagem, errosTriagem, type ConfigTriagem } from './labApoioTriagem';

/** Id da função reservada em platformConfig/laboratorio.reservadas. */
export const RESERVADA_APOIO = 'analise_preliminar';

/** Módulos que o motor conhece. Só os de MODULOS_LIBERADOS aparecem na configuração nesta versão. */
export const MODULOS_APOIO = ['processes', 'expedientes', 'parcerias'] as const;
export type ModuloApoio = typeof MODULOS_APOIO[number];
export const MODULOS_LIBERADOS: ModuloApoio[] = ['processes', 'expedientes', 'parcerias'];
export const NOME_MODULO_APOIO: Record<ModuloApoio, string> = { processes: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };

/**
 * Etapa 8: o que muda de um módulo para outro. `fonte` é o nome do módulo no acervo (labFontes); `peca`, o documento
 * que a minuta prepara; `objeto`, `categoria` e `entrada`, os campos do registro que a busca estruturada lê.
 */
export interface PerfilModulo {
    fonte: 'consultas' | 'expedientes' | 'parcerias';
    singular: string;
    plural: string;
    peca: string;
    objeto: string;
    categoria: string;
    entrada: string;
    entidade: string;
    /** "da consulta", "neste expediente": para as mensagens. */
    da: string;
    nesta: string;
}
export const PERFIL_MODULO: Record<ModuloApoio, PerfilModulo> = {
    processes: { fonte: 'consultas', singular: 'consulta', plural: 'consultas', peca: 'parecer', objeto: 'matter_object', categoria: 'matter_category', entrada: 'entry_date', entidade: 'process', da: 'da consulta', nesta: 'nesta consulta' },
    expedientes: { fonte: 'expedientes', singular: 'expediente', plural: 'expedientes', peca: 'minuta de resposta ou manifestação (ofício, despacho ou nota)', objeto: 'object', categoria: 'origin', entrada: 'entry_date', entidade: 'expediente', da: 'do expediente', nesta: 'neste expediente' },
    parcerias: { fonte: 'parcerias', singular: 'parceria', plural: 'parcerias', peca: 'parecer sobre a parceria (plano de trabalho, regularidade e riscos)', objeto: 'object', categoria: 'partnership_type', entrada: 'pgea_date', entidade: 'parceria', da: 'da parceria', nesta: 'nesta parceria' },
};

/**
 * Os textos dos passos foram escritos para Consultas. Nos outros módulos, esta nota vai antes deles e diz ao
 * modelo como ler "consulta" e "parecer". ponytail: nota em vez de um jogo de textos por módulo; separar se a
 * qualidade pedir.
 */
export function notaDoModulo(m: ModuloApoio): string {
    if (m === 'processes') return '';
    const p = PERFIL_MODULO[m];
    return `MÓDULO: ${NOME_MODULO_APOIO[m]}. Nestas instruções, leia "consulta" como "${p.singular}" (o registro deste módulo), "consultas anteriores" como "${p.plural} anteriores" e "parecer" como "${p.peca}".`;
}

export type BaseApoio = 'acervo' | 'acervo_geral' | 'acervo_web';
export const BASES: BaseApoio[] = ['acervo', 'acervo_geral', 'acervo_web'];
export const NOME_BASE: Record<BaseApoio, string> = {
    acervo: 'Só o acervo do órgão',
    acervo_geral: 'Acervo e conhecimento geral do modelo',
    acervo_web: 'Acervo e pesquisa na web',
};

export interface ConfigApoio {
    modulos: Record<ModuloApoio, { ligado: boolean }>;
    /** Quem pode pedir: todos os membros ou só as pessoas e unidades da lista. */
    quem_pede: { modo: 'todos' | 'lista'; pessoas: string[]; unidades: string[] };
    /** Quem vê o resultado: o grupo da consulta (quem pediu, responsável e equipe, quem aprova, quem configura) ou todos os membros. */
    quem_ve: 'grupo' | 'todos';
    base_padrao: BaseApoio;
    permitir_geral: boolean;
    permitir_web: boolean;
    colecoes: string[];
    /** Consultas anteriores dos últimos N anos (0 = todas). */
    periodo_anos: number;
    max_semelhantes: number;
    estilo: { docs: string[]; guia: string; skill: string };
    profundidade: 'padrao' | 'profunda';
    teto_analise_brl: number;
    teto_mes_brl: number;
    aviso_pct: number;
    /** Rodada 2: agentes, peças, lições e reordenação (labApoioAgentes.ts). */
    motor: ConfigMotor;
    /** 14/12/2026: triagem da consulta e minuta de devolução (labApoioTriagem.ts; só em Consultas). */
    triagem: ConfigTriagem;
}

export const LIMITES = Object.freeze({
    pessoas: 300, unidades: 100, colecoes: 10, estilo_docs: 5, guia: 6000,
    semelhantes_min: 3, semelhantes_max: 20, anos_max: 30,
    teto_analise_min: 0.2, teto_analise_max: 50, teto_mes_min: 1, teto_mes_max: 10000,
});

export const CONFIG_PADRAO: ConfigApoio = Object.freeze({
    modulos: { processes: { ligado: false }, expedientes: { ligado: false }, parcerias: { ligado: false } },
    quem_pede: { modo: 'todos', pessoas: [], unidades: [] },
    quem_ve: 'grupo',
    base_padrao: 'acervo',
    permitir_geral: true,
    permitir_web: false,
    colecoes: [],
    periodo_anos: 0,
    max_semelhantes: 10,
    estilo: { docs: [], guia: '', skill: '' },
    profundidade: 'padrao',
    teto_analise_brl: 3,
    teto_mes_brl: 100,
    aviso_pct: 80,
    motor: configMotor(null),
    triagem: configTriagem(null),
}) as ConfigApoio;

export class InvalidoApoio extends Error {}

const ids = (v: unknown, max: number): string[] =>
    [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, max);
const num = (v: unknown, padrao: number, min: number, max: number, casas = 2): number => {
    const n = Number(v);
    if (!Number.isFinite(n)) return padrao;
    const f = 10 ** casas;
    return Math.min(max, Math.max(min, Math.round(n * f) / f));
};

/** Configuração salva junto com o padrão (ausente = tudo desligado). Nunca lança. */
export function configApoio(salvo: any): ConfigApoio {
    const s = salvo || {};
    const modulos = {} as ConfigApoio['modulos'];
    for (const m of MODULOS_APOIO) modulos[m] = { ligado: MODULOS_LIBERADOS.includes(m) && s.modulos?.[m]?.ligado === true };
    const base = BASES.includes(s.base_padrao) ? s.base_padrao as BaseApoio : 'acervo';
    const permitir_geral = s.permitir_geral !== false;
    const permitir_web = s.permitir_web === true;
    return {
        modulos,
        quem_pede: {
            modo: s.quem_pede?.modo === 'lista' ? 'lista' : 'todos',
            pessoas: ids(s.quem_pede?.pessoas, LIMITES.pessoas),
            unidades: ids(s.quem_pede?.unidades, LIMITES.unidades),
        },
        quem_ve: s.quem_ve === 'todos' ? 'todos' : 'grupo',
        // A base padrão nunca pode ser uma que o órgão não permite.
        base_padrao: (base === 'acervo_geral' && !permitir_geral) || (base === 'acervo_web' && !permitir_web) ? 'acervo' : base,
        permitir_geral,
        permitir_web,
        colecoes: ids(s.colecoes, LIMITES.colecoes),
        periodo_anos: num(s.periodo_anos, 0, 0, LIMITES.anos_max, 0),
        max_semelhantes: num(s.max_semelhantes, 10, LIMITES.semelhantes_min, LIMITES.semelhantes_max, 0),
        estilo: {
            docs: ids(s.estilo?.docs, LIMITES.estilo_docs),
            guia: String(s.estilo?.guia || '').slice(0, LIMITES.guia),
            skill: typeof s.estilo?.skill === 'string' && /^[A-Za-z0-9_-]{0,80}$/.test(s.estilo.skill) ? s.estilo.skill : '',
        },
        profundidade: s.profundidade === 'profunda' ? 'profunda' : 'padrao',
        teto_analise_brl: num(s.teto_analise_brl, 3, LIMITES.teto_analise_min, LIMITES.teto_analise_max),
        teto_mes_brl: num(s.teto_mes_brl, 100, LIMITES.teto_mes_min, LIMITES.teto_mes_max),
        aviso_pct: num(s.aviso_pct, 80, 50, 100, 0),
        motor: configMotor(s.motor),
        triagem: configTriagem(s.triagem),
    };
}

/** Confere o que veio da tela; recusa o que não tem conserto (em vez de corrigir calado). */
export function configApoioLimpa(v: any): ConfigApoio {
    if (!v || typeof v !== 'object') throw new InvalidoApoio('Configuração vazia.');
    if (typeof v.estilo?.guia === 'string' && v.estilo.guia.length > LIMITES.guia) throw new InvalidoApoio(`Guia de estilo: até ${LIMITES.guia} caracteres.`);
    if (Array.isArray(v.estilo?.docs) && v.estilo.docs.length > LIMITES.estilo_docs) throw new InvalidoApoio(`Documentos de estilo: até ${LIMITES.estilo_docs}.`);
    if (v.base_padrao === 'acervo_web' && v.permitir_web !== true) throw new InvalidoApoio('Para a base padrão ser "Acervo e pesquisa na web", permita a pesquisa na web.');
    if (v.base_padrao === 'acervo_geral' && v.permitir_geral === false) throw new InvalidoApoio('Para a base padrão ser "Acervo e conhecimento geral", permita o conhecimento geral.');
    const longo = (x: unknown, max: number) => String(x ?? '').trim().length > max;
    if (AGENTES_IDS.some((id) => longo(v.motor?.agentes?.[id]?.instrucoes, LIMITES_AGENTES.instrucoes))) throw new InvalidoApoio(`Instruções de cada agente: até ${LIMITES_AGENTES.instrucoes} caracteres.`);
    if (MODULOS_APOIO.some((m) => longo(v.motor?.pecas?.[m]?.estrutura, LIMITES_AGENTES.estrutura))) throw new InvalidoApoio(`Estrutura da peça: até ${LIMITES_AGENTES.estrutura} caracteres.`);
    const licoes = Array.isArray(v.motor?.licoes) ? v.motor.licoes.filter((x: unknown) => String(x ?? '').trim()) : [];
    if (licoes.length > LIMITES_AGENTES.licoes) throw new InvalidoApoio(`Lições do órgão: até ${LIMITES_AGENTES.licoes}.`);
    if (licoes.some((x: unknown) => longo(x, LIMITES_AGENTES.licao))) throw new InvalidoApoio(`Cada lição: até ${LIMITES_AGENTES.licao} caracteres.`);
    const erroTriagem = errosTriagem(v.triagem);
    if (erroTriagem) throw new InvalidoApoio(erroTriagem);
    const c = configApoio(v);
    if (c.quem_pede.modo === 'lista' && !c.quem_pede.pessoas.length && !c.quem_pede.unidades.length && MODULOS_APOIO.some((m) => c.modulos[m].ligado)) {
        throw new InvalidoApoio('Escolha ao menos uma pessoa ou unidade que pode pedir, ou deixe "Todos os membros".');
    }
    return c;
}

/** O órgão recebeu a função do super-admin? (`reservadas` vem de platformConfig/laboratorio). */
export function apoioConcedido(reservadas: any, orgId: string): boolean {
    const l = reservadas?.[RESERVADA_APOIO]?.orgaos;
    return Array.isArray(l) && l.includes(orgId);
}

/** Linha "Análise preliminar" do uso do mês (labApoioMes): análises concluídas, ensaios, custo total e médio. */
export function resumoApoioMes(m: any) {
    const analises = Number(m?.analises) || 0;
    const ensaios = Number(m?.ensaios) || 0;
    const custo_brl = +(Number(m?.custo_brl) || 0).toFixed(2);
    return { analises, ensaios, custo_brl, custo_medio_brl: analises + ensaios ? +(custo_brl / (analises + ensaios)).toFixed(2) : 0 };
}

/** A pessoa pode pedir? (`unidades`: ids das unidades em que ela está lotada.) */
export function podePedir(c: ConfigApoio, uid: string, unidades: string[]): boolean {
    if (c.quem_pede.modo === 'todos') return true;
    return c.quem_pede.pessoas.includes(uid) || unidades.some((u) => c.quem_pede.unidades.includes(u));
}

export interface EntradaDiagnostico {
    labAtivo: boolean;
    bloqueio: string | null;
    acervo: boolean;
    assistente: boolean;
    assistentePronto: boolean;
    orcamento: boolean;
    vetores: boolean;
    regrasConsultas: number;
    regrasComDocumentos: number;
    itensConsultas: number;
    documentosRegistro: boolean;
    estiloDocs: number;
    guia: boolean;
    moduloLigado: boolean;
}

export interface ItemDiagnostico {
    id: string;
    ok: boolean;
    /** obrigatorio: sem ele a análise não roda; recomendado: roda, mas pior. */
    nivel: 'obrigatorio' | 'recomendado';
    texto: string;
    /** Aba da configuração do Laboratório que resolve (ou '' quando é fora dele). */
    aba: string;
}

/** O que falta para a análise preliminar funcionar bem no órgão, na ordem de resolver. */
export function diagnostico(e: EntradaDiagnostico): ItemDiagnostico[] {
    const it = (id: string, ok: boolean, nivel: ItemDiagnostico['nivel'], texto: string, aba: string): ItemDiagnostico => ({ id, ok, nivel, texto, aba });
    return [
        it('laboratorio', e.labAtivo && !e.bloqueio, 'obrigatorio', e.bloqueio || 'Laboratório ligado no órgão.', 'modulo'),
        it('acervo', e.acervo, 'obrigatorio', 'Acervo ligado (é a base da análise).', 'modulo'),
        it('assistente', e.assistente && e.assistentePronto, 'obrigatorio', 'Assistente ligado, com os modelos do orquestrador e do redator escolhidos.', 'assistente'),
        it('orcamento', e.orcamento, 'obrigatorio', 'Orçamento de IA do mês definido (sem orçamento, nenhuma chamada é feita).', 'orcamento'),
        it('consultas_no_acervo', e.regrasConsultas > 0 && e.itensConsultas > 0, 'recomendado',
            e.regrasConsultas > 0
                ? `Consultas anteriores no acervo pela fonte interna: ${e.itensConsultas} ${e.itensConsultas === 1 ? 'item' : 'itens'}.`
                : 'Fonte interna de Consultas criada, para as consultas anteriores entrarem no acervo.', 'fontes'),
        it('pareceres', e.regrasComDocumentos > 0, 'recomendado', 'A fonte interna de Consultas traz os documentos aprovados (os pareceres servem de base e de modelo de escrita).', 'fontes'),
        it('busca_sentido', e.vetores, 'recomendado', 'Busca por sentido com um modelo de vetores (acha consultas parecidas mesmo com outras palavras).', 'acervo_ia'),
        it('estilo', e.estiloDocs > 0 || e.guia, 'recomendado', 'Documentos de estilo ou guia de estilo do órgão (a minuta segue o jeito de escrever dos membros).', 'analise'),
        it('documentos_registro', e.documentosRegistro, 'recomendado', 'Documentos ligados nas Consultas (Painel › Consultas), para levar a minuta ao editor da consulta.', ''),
        it('modulo', e.moduloLigado, 'obrigatorio', 'Análise preliminar ligada em ao menos um módulo (nesta aba).', 'analise'),
    ];
}
