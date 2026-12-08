// ============================================================================
// Automações de tribunal — registro dos módulos, configuração do órgão e
// validação do que volta do computador da pessoa.
// ----------------------------------------------------------------------------
// Cada automação é um MÓDULO: lê um sistema de tribunal com a sessão da própria
// pessoa (Conector de PC ou extensão do navegador) e devolve campos com trecho-
// fonte, que passam por conferência e pela importação do módulo dono. Hoje há
// um: o fechamento do mês dos júris (Jurimetria, eproc TJRS). Um módulo novo
// entra em AUTOMACOES_TRIBUNAL com o seu leitor em shared/tribunal/.
// ============================================================================

import {
    CampoLido,
    Certeza,
    FECHAMENTO_REGRAS_PADRAO,
    FechamentoRegras,
    PropostaJuri,
    RegraTipo,
    SituacaoItem,
    TRECHO_MAX,
} from './juriFechamento';
import { EPROC_PROCESSO_SELETORES_PADRAO, EprocProcessoSeletores } from './eprocProcesso';

export interface AutomacaoTribunal {
    id: string;
    /** Módulo do SIGO que recebe o resultado. */
    modulo: 'jurimetria';
    /** Sistema lido (com login da pessoa). */
    sistema: 'eproc';
    rotulo: string;
    descricao: string;
    /** Modos de execução que a automação aceita. */
    modos: Array<'pc' | 'extensao'>;
}

export const AUTOMACOES_TRIBUNAL: AutomacaoTribunal[] = [
    {
        id: 'jurimetria.fechamento_mes',
        modulo: 'jurimetria',
        sistema: 'eproc',
        rotulo: 'Fim do mês: resultados dos júris',
        descricao: 'Para cada júri Pendente do mês, abre o processo no eproc com o login da pessoa e propõe realização, resultado, promotor(a), horário de término e matéria, com o trecho de onde saiu cada um.',
        modos: ['pc', 'extensao'],
    },
];

/** Flag da plataforma que liga as automações de tribunal (desligada por padrão). */
export const FLAG_AUTOMACOES_TRIBUNAL = 'automacoes_tribunal_enabled';

// ---------------------------------------------------------------------------
// Configuração do órgão (jurimetriaSettings.fechamento)
// ---------------------------------------------------------------------------

export interface FechamentoConfig {
    /** O órgão usa o fechamento do mês (o admin liga). */
    ativo: boolean;
    /** Modos permitidos neste órgão. */
    modos: { pc: boolean; extensao: boolean };
    /** Endereço do eproc logado (https, .jus.br). */
    eprocUrl: string;
    /** id do campo de pesquisa rápida do eproc. */
    campoPesquisa: string;
    seletores: EprocProcessoSeletores;
    regras: FechamentoRegras;
    /** Valor da realização gravado para cada situação lida. */
    realizacoes: { realizado: string; redesignado: string; cancelado: string; pendente: string };
    /** Segundos entre um processo e outro (ritmo humano). */
    intervaloSegundos: number;
    /** Dias até os trechos-fonte serem apagados. */
    retencaoDias: number;
}

export const FECHAMENTO_PADRAO: FechamentoConfig = {
    ativo: false,
    modos: { pc: true, extensao: true },
    eprocUrl: 'https://eproc1g.tjrs.jus.br/eproc/',
    campoPesquisa: 'txtNumProcessoPesquisaRapida',
    seletores: EPROC_PROCESSO_SELETORES_PADRAO,
    regras: FECHAMENTO_REGRAS_PADRAO,
    realizacoes: { realizado: 'realizado', redesignado: 'redesignado', cancelado: 'cancelado', pendente: 'pendente' },
    intervaloSegundos: 8,
    retencaoDias: 90,
};

const ID_HTML = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
const PREFIXO = /^[A-Za-z0-9]{1,20}$/;

function urlJusBr(raw: unknown): boolean {
    try {
        const u = new URL(String(raw ?? '').trim());
        return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.toLowerCase().endsWith('.jus.br');
    } catch {
        return false;
    }
}

function prefixos(v: unknown, padrao: string[]): string[] {
    if (!Array.isArray(v)) return padrao;
    const out = [...new Set(v.map((x) => String(x ?? '').trim().toUpperCase()).filter((x) => PREFIXO.test(x)))].slice(0, 10);
    return out.length ? out : padrao;
}

/** Expressão válida, curta e sem retrocesso catastrófico óbvio (quantificador aninhado). */
export function padraoSeguro(p: string): boolean {
    if (!p || p.length > 300) return false;
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(p)) return false;
    try { new RegExp(p, 'i'); return true; } catch { return false; }
}

function sanitizeRegras(v: unknown, siglasValidas: string[]): FechamentoRegras {
    const c = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const P = FECHAMENTO_REGRAS_PADRAO;
    let tipos: RegraTipo[] = P.tipos;
    if (Array.isArray(c.tipos)) {
        const vistos = new Set<string>();
        tipos = [];
        for (const t of c.tipos) {
            const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
            const sigla = String(o.sigla ?? '').trim().slice(0, 40);
            if (!sigla || vistos.has(sigla) || (siglasValidas.length && !siglasValidas.includes(sigla))) continue;
            const padroes = Array.isArray(o.padroes) ? o.padroes.map((p) => String(p ?? '').trim()).filter(padraoSeguro).slice(0, 20) : [];
            if (!padroes.length) continue;
            vistos.add(sigla);
            tipos.push({ sigla, padroes });
            if (tipos.length >= 30) break;
        }
    } else if (siglasValidas.length) {
        tipos = P.tipos.filter((t) => siglasValidas.includes(t.sigla));
    }
    const tipoPadrao = String(c.tipoPadrao ?? '').trim();
    const tol = Number(c.toleranciaDias);
    const evento = String(c.eventoSessao ?? '').trim().slice(0, 120);
    return {
        eventoSessao: evento.length >= 5 ? evento : P.eventoSessao,
        docSentenca: prefixos(c.docSentenca, P.docSentenca),
        docAta: prefixos(c.docAta, P.docAta),
        docDenuncia: prefixos(c.docDenuncia, P.docDenuncia),
        docDigitalizado: prefixos(c.docDigitalizado, P.docDigitalizado),
        tipos,
        tipoPadrao: tipoPadrao === '' && c.tipoPadrao !== undefined
            ? ''
            : (!siglasValidas.length || siglasValidas.includes(tipoPadrao || P.tipoPadrao) ? (tipoPadrao || P.tipoPadrao) : ''),
        toleranciaDias: Number.isFinite(tol) ? Math.min(30, Math.max(0, Math.round(tol))) : P.toleranciaDias,
    };
}

export function sanitizeFechamento(
    input: unknown,
    opcoes: { siglas?: string[]; realizacoes?: string[] } = {}
): FechamentoConfig {
    const c = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const P = FECHAMENTO_PADRAO;
    const modos = (c.modos && typeof c.modos === 'object' ? c.modos : {}) as Record<string, unknown>;
    const sel = (c.seletores && typeof c.seletores === 'object' ? c.seletores : {}) as Record<string, unknown>;
    const r = (c.realizacoes && typeof c.realizacoes === 'object' ? c.realizacoes : {}) as Record<string, unknown>;
    const validas = opcoes.realizacoes || [];
    const real = (k: keyof FechamentoConfig['realizacoes']) => {
        const v = String(r[k] ?? '').trim();
        return v && (!validas.length || validas.includes(v)) ? v : P.realizacoes[k];
    };
    const id = (v: unknown, padrao: string) => (ID_HTML.test(String(v ?? '')) ? String(v) : padrao);
    const intervalo = Number(c.intervaloSegundos);
    const retencao = Number(c.retencaoDias);
    return {
        ativo: c.ativo === true,
        modos: { pc: modos.pc !== false, extensao: modos.extensao !== false },
        eprocUrl: urlJusBr(c.eprocUrl) ? String(c.eprocUrl).trim().slice(0, 300) : P.eprocUrl,
        campoPesquisa: id(c.campoPesquisa, P.campoPesquisa),
        seletores: {
            tabelaEventos: id(sel.tabelaEventos, P.seletores.tabelaEventos),
            classeDocumento: id(sel.classeDocumento, P.seletores.classeDocumento),
        },
        regras: sanitizeRegras(c.regras, opcoes.siglas || []),
        realizacoes: { realizado: real('realizado'), redesignado: real('redesignado'), cancelado: real('cancelado'), pendente: real('pendente') },
        // Nunca mais rápido que 3 s por processo: ritmo de gente, não de robô.
        intervaloSegundos: Number.isFinite(intervalo) ? Math.min(120, Math.max(3, Math.round(intervalo))) : P.intervaloSegundos,
        retencaoDias: Number.isFinite(retencao) ? Math.min(365, Math.max(7, Math.round(retencao))) : P.retencaoDias,
    };
}

// ---------------------------------------------------------------------------
// Validação do que o computador devolve (nunca confiar no cliente)
// ---------------------------------------------------------------------------

const CERTEZAS: Certeza[] = ['certo', 'provavel', 'conferir'];
const SITUACOES: SituacaoItem[] = ['ok', 'sem_sessao', 'redesignado', 'cancelado', 'pendente', 'sem_ata', 'ilegivel'];
export const CAMPOS_PROPOSTA = ['realizacao', 'resultado', 'promotor', 'horario', 'tipo'] as const;
export type CampoProposta = typeof CAMPOS_PROPOSTA[number];

const texto = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

function campoLimpo(v: unknown, max: number, valido: (s: string) => boolean): CampoLido {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const valor = texto(o.valor, max);
    const certeza = CERTEZAS.includes(o.certeza as Certeza) ? (o.certeza as Certeza) : 'conferir';
    const candidatos = Array.isArray(o.candidatos) ? o.candidatos.map((c) => texto(c, max)).filter(Boolean).slice(0, 6) : undefined;
    return {
        valor: valor && valido(valor) ? valor : '',
        certeza: valor && valido(valor) ? certeza : 'conferir',
        trecho: texto(o.trecho, TRECHO_MAX * 2 + 10),
        fonte: texto(o.fonte, 120),
        ...(candidatos && candidatos.length ? { candidatos } : {}),
    };
}

/** Só valores da lista: valor de fora vira "a conferir" (o trecho fica); candidatos de fora saem. */
function daLista(c: CampoLido, lista?: string[]): CampoLido {
    if (!lista) return c;
    const { candidatos: todos, ...resto } = c;
    const candidatos = (todos || []).filter((x) => lista.includes(x));
    const fora = !!c.valor && !lista.includes(c.valor);
    return { ...resto, ...(fora ? { valor: '', certeza: 'conferir' as Certeza } : {}), ...(candidatos.length ? { candidatos } : {}) };
}

/** Listas oficiais do órgão: resultado e matéria só entram se forem uma delas. */
export interface ListasDoOrgao { resultados: string[]; tipos: string[] }

/**
 * Proposta recebida do computador, só com o que o SIGO aceita. Com `listas`, resultado e matéria fora das
 * listas do órgão viram "a conferir", com o trecho para a pessoa escolher na lista.
 */
export function sanitizeProposta(input: unknown, listas?: ListasDoOrgao): PropostaJuri {
    const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const c = (o.campos && typeof o.campos === 'object' ? o.campos : {}) as Record<string, unknown>;
    const situacao = SITUACOES.includes(o.situacao as SituacaoItem) ? (o.situacao as SituacaoItem) : 'sem_sessao';
    return {
        situacao,
        campos: {
            realizacao: campoLimpo(c.realizacao, 20, (s) => ['realizado', 'redesignado', 'cancelado', 'pendente'].includes(s)),
            resultado: daLista(campoLimpo(c.resultado, 80, () => true), listas?.resultados),
            promotor: campoLimpo(c.promotor, 160, (s) => /^[\p{L}' .-]{3,160}$/u.test(s)),
            horario: campoLimpo(c.horario, 5, (s) => /^([01]\d|2[0-3])h[0-5]\d$/.test(s)),
            tipo: daLista(campoLimpo(c.tipo, 40, () => true), listas?.tipos),
        },
        avisos: Array.isArray(o.avisos) ? o.avisos.map((a) => texto(a, 300)).filter(Boolean).slice(0, 12) : [],
    };
}

// ---------------------------------------------------------------------------
// Da execução para a importação
// ---------------------------------------------------------------------------

export interface ItemParaImportar {
    numero_processo: string;
    data_juri: string;
    proposta: PropostaJuri;
    /** Valores conferidos pela pessoa (sobrepõem a proposta e valem como certos). */
    ajustes?: Partial<Record<CampoProposta, string>>;
}

/**
 * Linha da importação para um item lido. Entram só os campos com valor certo
 * ou provável, ou ajustados pela pessoa; "a conferir" sem ajuste fica de fora
 * (célula vazia não muda nada no júri gravado).
 */
export function linhaDaImportacao(item: ItemParaImportar, cfg: FechamentoConfig): Record<string, string> | null {
    const linha: Record<string, string> = {
        'Número do processo': item.numero_processo,
        'Data do júri': item.data_juri,
    };
    const valor = (campo: CampoProposta): string => {
        const ajuste = item.ajustes?.[campo];
        if (typeof ajuste === 'string') return ajuste;
        const c = item.proposta.campos[campo];
        return c.certeza === 'conferir' ? '' : c.valor;
    };
    const realizacao = valor('realizacao');
    const mapa = cfg.realizacoes as Record<string, string>;
    if (realizacao) linha['Realização'] = mapa[realizacao] || realizacao;
    const resultado = valor('resultado');
    if (resultado) linha['Espécie'] = resultado;
    const promotor = valor('promotor');
    if (promotor) linha['Promotor'] = promotor;
    const horario = valor('horario');
    if (horario) linha['Horário de conclusão'] = horario;
    const tipo = valor('tipo');
    if (tipo) linha['Matéria'] = tipo;
    return Object.keys(linha).length > 2 ? linha : null;
}
