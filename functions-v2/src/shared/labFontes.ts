// ============================================================================
// Fontes internas do Laboratório (docs/LABORATORIO.md, etapa 6): regras que
// põem no acervo processos eletrônicos, consultas, expedientes e parcerias,
// por VÍNCULO (decisão D7): o acervo guarda só o índice (texto, análise e
// trechos); o registro e os arquivos continuam no módulo, e o acesso é
// conferido no módulo a cada leitura. Regras puras, testadas em
// test/labFontes.test.js.
// ============================================================================
import { createHash } from 'crypto';
import { FASES } from './registroDocumentos';
import { dataIso, linhaDoRegistro } from './panoramaModulos';

export class InvalidoFonte extends Error {}

export const MODULOS_FONTE = ['pe', 'consultas', 'expedientes', 'parcerias'] as const;
export type ModuloFonte = typeof MODULOS_FONTE[number];
export const NOME_FONTE: Record<ModuloFonte, string> = {
    pe: 'Processo Eletrônico', consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias',
};
export const COLECAO_FONTE: Record<ModuloFonte, string> = {
    pe: 'secProcessos', consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias',
};
/** Situações que a regra filtra, por módulo (PE: situação do processo; os outros: a fase do quadro). */
export const SITUACOES_FONTE: Record<ModuloFonte, string[]> = {
    pe: ['em_tramitacao', 'arquivado'],
    consultas: FASES.processes,
    expedientes: FASES.expedientes,
    parcerias: FASES.parcerias,
};
export const NOME_SITUACAO_PE: Record<string, string> = { em_tramitacao: 'Em tramitação', arquivado: 'Arquivado' };
/** Módulos com filtro por tipo (PE: tipo de processo; Consultas: matéria; Parcerias: tipo de parceria). */
export const COM_TIPO: ModuloFonte[] = ['pe', 'consultas', 'parcerias'];

export type DocumentosFonte = 'nenhum' | 'todos' | 'especies';
export interface RegraFonte {
    nome: string;
    modulo: ModuloFonte;
    ativa: boolean;
    situacoes: string[];
    tipos: string[];
    unidades: string[];
    desde: string | null;
    ate: string | null;
    documentos: DocumentosFonte;
    /** PE: tipos de documento (Despacho, Parecer...). Consultas, Expedientes e Parcerias: 'aprovados' e/ou 'anexos'. */
    especies: string[];
    /** Sigilo restrito (PE) ou restrição de acesso (Consultas) só com esta marcação expressa (D4). */
    incluir_restrito: boolean;
    /** Classificação e ementa pela IA do acervo (com custo). Os vetores da busca vêm sempre que houver modelo de busca. */
    analisar: boolean;
}

const lista = (v: unknown, max = 50, tam = 120): string[] =>
    [...new Set((Array.isArray(v) ? v : []).map((x) => String(x ?? '').trim().slice(0, tam)).filter(Boolean))].slice(0, max);
const data = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export function regraLimpa(v: any): RegraFonte {
    const modulo = MODULOS_FONTE.find((m) => m === v?.modulo);
    if (!modulo) throw new InvalidoFonte('Escolha o módulo da fonte.');
    const nome = String(v?.nome || '').trim().slice(0, 100);
    if (!nome) throw new InvalidoFonte('Dê um nome à regra.');
    const situacoes = lista(v?.situacoes).filter((s) => SITUACOES_FONTE[modulo].includes(s));
    const documentos: DocumentosFonte = v?.documentos === 'todos' || v?.documentos === 'especies' ? v.documentos : 'nenhum';
    let especies = lista(v?.especies, 30, 60);
    if (modulo !== 'pe') especies = especies.filter((e) => e === 'aprovados' || e === 'anexos');
    if (documentos === 'especies' && !especies.length) throw new InvalidoFonte(modulo === 'pe' ? 'Escreva ao menos um tipo de documento.' : 'Marque documentos aprovados, anexos ou ambos.');
    const desde = data(v?.desde); const ate = data(v?.ate);
    if (desde && ate && desde > ate) throw new InvalidoFonte('O período começa depois de terminar.');
    return {
        nome, modulo, ativa: v?.ativa !== false, situacoes,
        tipos: COM_TIPO.includes(modulo) ? lista(v?.tipos) : [],
        unidades: modulo === 'pe' ? lista(v?.unidades, 100, 64) : [],
        desde, ate, documentos, especies: documentos === 'especies' ? especies : [],
        incluir_restrito: (modulo === 'pe' || modulo === 'consultas') && v?.incluir_restrito === true,
        analisar: v?.analisar === true,
    };
}

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Registro com sigilo: PE com sigilo restrito; Consulta com restrição de acesso ou anonimizada. */
export function restrito(modulo: ModuloFonte, d: Record<string, any>): boolean {
    if (modulo === 'pe') return d.sigilo === 'restrito';
    if (modulo !== 'consultas') return false;
    const r = d.access_restriction;
    // Na dúvida, restrito: a importação grava texto ("Restrição de Acesso", "Sim").
    return d.anonymized === true || r === true || (typeof r === 'string' && !!r.trim() && !/^(n[aã]o|false|0)$/i.test(r.trim()));
}

/** Os dados do registro que a regra filtra. */
export interface Ficha { situacao: string; tipo: string; unidade: string; entrada: string; restrito: boolean; excluido: boolean }

export function fichaDe(modulo: ModuloFonte, d: Record<string, any>, situacaoQuadro?: string): Ficha {
    if (modulo === 'pe') {
        return {
            situacao: String(d.status || ''), tipo: String(d.tipo_id || ''), unidade: String(d.unidade_atual || ''),
            entrada: dataIso(d.autuado_em) || dataIso(d.created_at), restrito: restrito(modulo, d), excluido: d.status === 'excluido',
        };
    }
    const tipo = modulo === 'consultas' ? d.matter_category : modulo === 'parcerias' ? d.partnership_type : '';
    const entrada = modulo === 'parcerias' ? dataIso(d.pgea_date) || dataIso(d.created_at) : dataIso(d.entry_date) || dataIso(d.created_at);
    return { situacao: String(situacaoQuadro || ''), tipo: String(tipo || ''), unidade: '', entrada, restrito: restrito(modulo, d), excluido: false };
}

/** O registro entra pela regra? (Sem filtro, entra.) */
export function registroEntra(r: RegraFonte, f: Ficha): boolean {
    if (f.excluido) return false;
    if (f.restrito && !r.incluir_restrito) return false;
    if (r.situacoes.length && !r.situacoes.includes(f.situacao)) return false;
    if (r.tipos.length && !r.tipos.some((t) => norm(t) === norm(f.tipo))) return false;
    if (r.unidades.length && !r.unidades.includes(f.unidade)) return false;
    if (r.desde && (!f.entrada || f.entrada < r.desde)) return false;
    if (r.ate && (!f.entrada || f.entrada > r.ate)) return false;
    return true;
}

/** Documento de PE (juntado, não desentranhado) ou de registro (aprovado ou anexo) que a regra põe no acervo. */
export function documentoEntra(r: RegraFonte, d: Record<string, any>): boolean {
    if (r.documentos === 'nenhum') return false;
    if (r.modulo === 'pe') {
        if (d.status !== 'juntado' || d.desentranhado) return false;
        return r.documentos === 'todos' || r.especies.some((e) => norm(e) === norm(d.tipo));
    }
    const aprovado = d.papel === 'minuta' && d.situacao === 'aprovado';
    const anexo = d.papel === 'anexo';
    if (!aprovado && !anexo) return false;
    return r.documentos === 'todos' || (aprovado && r.especies.includes('aprovados')) || (anexo && r.especies.includes('anexos'));
}

/** Número e rótulo do registro, para mostrar no acervo. */
export function numeroDe(modulo: ModuloFonte, d: Record<string, any>): string {
    const n = modulo === 'pe' ? d.numero : modulo === 'consultas' ? d.process_number : modulo === 'expedientes' ? d.expediente_number : d.pgea || d.partnership_number;
    return String(n || 'sem número').slice(0, 80);
}

/** Texto da capa do registro: "Rótulo: valor", um por linha (o que a busca e a IA leem). */
export function capaDe(modulo: ModuloFonte, id: string, d: Record<string, any>, extras: { tipo?: string; unidade?: string } = {}): string {
    let pares: Array<[string, unknown]>;
    if (modulo === 'pe') {
        const campos = d.campos && typeof d.campos === 'object' ? Object.entries(d.campos).filter(([, v]) => ['string', 'number'].includes(typeof v)) : [];
        pares = [
            ['Processo', d.numero], ['Tipo', extras.tipo || d.tipo_nome], ['Rito', d.rito_nome], ['Assunto', d.assunto], ['Descrição', d.descricao],
            ['Situação', NOME_SITUACAO_PE[d.status] || d.status], ['Unidade', extras.unidade], ['Autuação', dataIso(d.autuado_em) || dataIso(d.created_at)],
            ['Partes', Array.isArray(d.partes) ? d.partes.map((p: any) => [p?.nome, p?.polo].filter(Boolean).join(', ')).filter(Boolean).join('; ') : ''],
            ...campos.map(([k, v]) => [k.replace(/_/g, ' '), v] as [string, unknown]),
        ];
    } else {
        const linha = linhaDoRegistro(modulo, id, d, false);
        pares = Object.entries(linha).filter(([k]) => k !== 'Registro no SIGO');
    }
    return pares.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '').map(([k, v]) => `${k}: ${String(v).trim()}`).join('\n');
}

/** Identificador do documento do acervo para um item da fonte (fixo: a sincronização é idempotente). */
export const idFonte = (regraId: string, registroId: string, docId: string | null, aditivoId: string | null = null) =>
    `f_${createHash('sha1').update(`${regraId}|${registroId}|${aditivoId || ''}|${docId || 'capa'}`).digest('hex').slice(0, 24)}`;

export const assinatura = (...partes: unknown[]) => createHash('sha1').update(JSON.stringify(partes)).digest('hex').slice(0, 20);

/** ponytail: tamanho médio de um documento ainda não lido, para a prévia de custo; o valor real fica em Uso. */
export const CARACTERES_MEDIOS_DOC = 8000;
export const CARACTERES_MEDIOS_CAPA = 1200;
