// laboratorioService — chamadas às Cloud Functions do Laboratório (docs/LABORATORIO.md).
// O estado do módulo no órgão vem no documento do órgão (organization.laboratorio);
// o resto (autorização da plataforma, termo) só pelo servidor.
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/config/firebase';

const call = async (name, payload) => (await httpsCallable(functions, name)(payload)).data;

export const labConfig = (organizationId, action, extra = {}) =>
    call('laboratorioConfig', { organizationId, action, ...extra });

export const platformLaboratorio = (action, extra = {}) =>
    call('platformLaboratorio', { action, ...extra });

/** Liga/desliga da IA do órgão, separado do Laboratório (orgIA, docs/IA_DO_ORGAO.md). */
export const orgIA = (organizationId, action, extra = {}) =>
    call('orgIA', { organizationId, action, ...extra });

/** IA do órgão: provedores, chaves, catálogo, orçamento e uso (laboratorioIA). */
export const labIA = (organizationId, action, extra = {}) =>
    call('laboratorioIA', { organizationId, action, ...extra });

/** Acervo: envio, lista, busca, visor, downloads, coleções e lixeira (laboratorioAcervo). */
export const labAcervo = (organizationId, action, extra = {}) =>
    call('laboratorioAcervo', { organizationId, action, ...extra });

/** Análise preliminar nos registros: função reservada (docs/ANALISE_PRELIMINAR.md). */
export const labApoio = (organizationId, action, extra = {}) =>
    call('laboratorioApoio', { organizationId, action, ...extra });

/** Fontes internas do acervo (docs/LABORATORIO.md, seção 6.9). */
export const labFontes = (organizationId, action, extra = {}) =>
    call('laboratorioFontes', { organizationId, action, ...extra });

/** Legislação da plataforma (docs/LEGISLACAO.md): acao 'buscar' { consulta, uf? } ou 'ler' { caminho, artigo? }. */
export const legislacao = (acao, extra = {}) => call('legislacao', { acao, ...extra });

/** Pastas da rede no acervo (docs/LABORATORIO.md, seção 6.46): estado, salvar, excluir, varrer. */
export const labPastas = (organizationId, action, extra = {}) =>
    call('laboratorioPastas', { organizationId, action, ...extra });

/**
 * Assistente: conversas, envio, parar, anexos, exportar e configuração (laboratorioConversa).
 * `rodar` executa o turno e pode levar minutos: prazo longo; se a tela fechar, o servidor segue.
 */
export const labConversa = async (organizationId, action, extra = {}) =>
    (await httpsCallable(functions, 'laboratorioConversa', action === 'rodar' ? { timeout: 540_000 } : undefined)({ organizationId, action, ...extra })).data;

/**
 * Ações automáticas, scripts, cofre e Conector de PC (laboratorioAutomacoes, etapa 14).
 * Rodar agora e simular executam o turno inteiro: prazo longo.
 */
export const labAutomacoes = async (organizationId, action, extra = {}) =>
    (await httpsCallable(functions, 'laboratorioAutomacoes', /^auto_(rodar|simular)$/.test(action) ? { timeout: 540_000 } : undefined)({ organizationId, action, ...extra })).data;

/** Tipos aceitos no acervo (o mesmo de functions-v2/src/shared/labAcervo.ts). */
export const TIPOS_ACERVO = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    odt: 'application/vnd.oasis.opendocument.text',
    rtf: 'application/rtf',
    txt: 'text/plain',
    md: 'text/markdown',
    html: 'text/html',
    htm: 'text/html',
    csv: 'text/csv',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    ods: 'application/vnd.oasis.opendocument.spreadsheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    heic: 'image/heic',
    eml: 'message/rfc822',
    msg: 'application/vnd.ms-outlook',
    zip: 'application/zip',
};
export const mimeAcervo = (nome) => TIPOS_ACERVO[String(nome || '').split('.').pop().toLowerCase()] || '';

/** IA da plataforma: chaves, catálogo e autorização de órgãos (platformLaboratorioIA). */
export const platformLabIA = (action, extra = {}) =>
    call('platformLaboratorioIA', { action, ...extra });

/** Cliente OAuth do Google da plataforma, para os órgãos conectarem o Google Drive (platformLaboratorioGoogle). */
export const platformLabGoogle = (action, extra = {}) =>
    call('platformLaboratorioGoogle', { action, ...extra });
