// ============================================================================
// Fluxo Recursal no cliente: espelho das regras de
// functions-v2/src/shared/fluxoRecursal.ts (só para a tela; quem decide é o
// servidor) e o que a tela precisa para desenhar o painel e a planilha:
// configuração padrão a partir do rito, cores derivadas da cor escolhida,
// faixa de prazo, etiquetas e valores dos campos do caso.
// ============================================================================

import { badgeTheme, mixHex, normalizeHexColor, relativeLuminance } from '../constants/panorama.js';
import { COLUNAS_PADRAO } from './modelos/recursal.js';

// Espelho de paginaPEVisivel (organizationModules.js), sem puxar os ícones da navegação para os scripts.
const paginaPEVisivel = (org) => org?.secretariaConfig?.enabled === true && org?.moduleConfig?.processo_eletronico?.enabled !== false;

export const ID_MODELO = 'fluxo-recursal-mprs';
export const COR_NEUTRA = '#64748b';
export const PRAZO_PADRAO = { vencido: '#7f1d1d', faixas: [{ dias: 5, cor: '#991b1b' }, { dias: 10, cor: '#c2410c' }] };
export const ALERTAS_PADRAO = [15, 10, 5];
export const MODOS = [
    ['painel', 'Só pelo painel', 'Os casos andam pelo Painel e pela Planilha do Fluxo Recursal e não aparecem nas listas do Processo Eletrônico. Cada caso continua sendo um processo eletrônico: tem timeline, documentos (se ligados) e PDF.'],
    ['processo_eletronico', 'Também no Processo Eletrônico', 'Os casos aparecem também nas listas do Processo Eletrônico (Meu trabalho, Caixa, Todos) e podem ser movimentados por lá. Pede a página do Processo Eletrônico visível: se estiver escondida em Páginas e módulos, ela volta ao salvar.'],
];

/** Campos do modelo sugeridos para o cartão, as etiquetas e o prazo. */
const CARTAO_PADRAO = { campos: ['processo_judicial', 'peca', 'area'], prazo: 'prazo_fatal' };
const ETIQUETAS_PADRAO = [
    { campo: 'reu_preso', valor: 'sim', rotulo: 'Réu preso', cor: '#991b1b' },
    { campo: 'intimacao', valor: 'Intimado', rotulo: 'Intimado', cor: '#c2410c' },
    { campo: 'porta_entrada', valor: 'Solicitação de recurso (SGR)', rotulo: 'Solicitação', cor: '#6d28d9' },
    { campo: 'porta_entrada', valor: 'Manifestação de interesse institucional (SGR)', rotulo: 'Manifestação', cor: '#6d28d9' },
];

export const nomeFase = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Configuração gravada no órgão, com os padrões no que faltar. Com a página do
 * Processo Eletrônico escondida, o modo vale "só pelo painel" (como no servidor).
 */
export function configDe(org) {
    const c = org?.fluxoRecursal || {};
    return {
        ativo: c.ativo === true,
        modo: c.modo === 'processo_eletronico' && paginaPEVisivel(org) ? 'processo_eletronico' : 'painel',
        tipos: Array.isArray(c.tipos) ? c.tipos : [],
        colunas: Array.isArray(c.colunas) ? c.colunas : [],
        documentos: c.documentos === true,
        cartao: { campos: c.cartao?.campos || [], prazo: c.cartao?.prazo || '' },
        etiquetas: Array.isArray(c.etiquetas) ? c.etiquetas : [],
        prazo_cores: { vencido: c.prazo_cores?.vencido || PRAZO_PADRAO.vencido, faixas: c.prazo_cores?.faixas || PRAZO_PADRAO.faixas },
        alertas: { dias: c.alertas?.dias || ALERTAS_PADRAO },
    };
}

/** Módulo ligado e o Processo Eletrônico (onde mora o rito) também. */
export const fluxoAtivo = (org) => org?.secretariaConfig?.enabled === true && org?.fluxoRecursal?.ativo === true;

/**
 * Colunas sugeridas para o rito: as do modelo do Fluxo Recursal, com as fases
 * do rito que têm o mesmo nome; as fases que sobram ganham uma coluna cada.
 */
export function colunasParaRito(rito) {
    const fases = rito?.fases || [];
    const usadas = new Set();
    const colunas = COLUNAS_PADRAO.map((c, i) => {
        const ids = fases.filter((f) => c.fases.some((n) => nomeFase(n) === nomeFase(f.nome))).map((f) => f.id);
        ids.forEach((id) => usadas.add(id));
        return { id: `col${i + 1}`, nome: c.nome, cor: c.cor.toLowerCase(), fases: ids };
    }).filter((c) => c.fases.length);
    fases.filter((f) => !usadas.has(f.id)).forEach((f, i) => colunas.push({ id: `fase${i + 1}`, nome: f.nome.slice(0, 60), cor: COR_NEUTRA, fases: [f.id] }));
    return colunas;
}

/** Primeira configuração do módulo para um tipo de processo (o admin revisa antes de salvar). */
export function configInicial(estado, tipoId) {
    const tipo = (estado?.tipos || []).find((t) => t.id === tipoId);
    const rito = (estado?.ritos || []).find((r) => r.id === tipo?.rito_id);
    const ids = new Set((tipo?.formulario?.campos || []).map((c) => c.id));
    return {
        ativo: false, modo: 'painel', tipos: tipoId ? [tipoId] : [], documentos: true,
        colunas: colunasParaRito(rito),
        cartao: { campos: CARTAO_PADRAO.campos.filter((id) => ids.has(id)), prazo: ids.has(CARTAO_PADRAO.prazo) ? CARTAO_PADRAO.prazo : '' },
        etiquetas: ETIQUETAS_PADRAO.filter((e) => ids.has(e.campo)),
        prazo_cores: PRAZO_PADRAO,
        alertas: { dias: ALERTAS_PADRAO },
    };
}

/** Coluna do caso: pelo id da fase, senão pelo nome (como o servidor). */
export function colunaDaFase(colunas, fase) {
    if (!fase) return null;
    const porId = colunas.find((c) => (c.fases || []).includes(fase.id));
    if (porId) return porId.id;
    const n = nomeFase(fase.nome);
    return (n && colunas.find((c) => (c.fases || []).some((f) => nomeFase(f) === n))?.id) || null;
}

/**
 * Cores de uma coluna nos dois temas, derivadas da cor escolhida pelo órgão,
 * no mesmo desenho das colunas do Painel de Consultas (cabeçalho claro, borda,
 * texto escuro e fundo bem leve). Vão como variáveis CSS no elemento.
 */
export function temaDaColuna(cor) {
    const base = normalizeHexColor(cor) || COR_NEUTRA;
    return {
        '--fr-cor': base,
        '--fr-cab': mixHex(base, '#ffffff', 0.9),
        '--fr-borda': mixHex(base, '#ffffff', 0.65),
        '--fr-texto': mixHex(base, '#0f172a', 0.45),
        '--fr-fundo': mixHex(base, '#ffffff', 0.96),
        '--fr-cab-escuro': mixHex(base, '#020617', 0.7),
        '--fr-borda-escuro': mixHex(base, '#020617', 0.45),
        '--fr-texto-escuro': mixHex(base, '#ffffff', 0.75),
        '--fr-fundo-escuro': mixHex(base, '#020617', 0.88),
    };
}

/** Etiqueta (selo) na cor escolhida, legível nos dois temas. */
export function temaDaEtiqueta(cor) {
    const t = badgeTheme(cor);
    return { '--fr-e-bg': t.bg, '--fr-e-tx': t.text, '--fr-e-bd': t.border, '--fr-e-bg-d': t.darkBg, '--fr-e-tx-d': t.darkText, '--fr-e-bd-d': t.darkBorder };
}

/** Texto legível sobre a cor (para amostras). */
export const tintaSobre = (cor) => (relativeLuminance(normalizeHexColor(cor) || COR_NEUTRA) > 0.42 ? '#0f172a' : '#ffffff');

export const hojeBrasil = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Dias corridos de hoje até a data aaaa-mm-dd (negativo = vencido); null sem data. */
export function diasAte(data, hoje = hojeBrasil()) {
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(data)) return null;
    const a = Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10));
    const b = Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10));
    return Math.round((b - a) / 86400000);
}

/** Cor do prazo pela faixa configurada: vencido, até N dias ou nenhuma. */
export function corDoPrazo(cfg, dias) {
    if (dias === null || dias === undefined) return null;
    if (dias < 0) return cfg.prazo_cores.vencido;
    const f = [...(cfg.prazo_cores.faixas || [])].sort((a, b) => a.dias - b.dias).find((x) => dias <= x.dias);
    return f ? f.cor : null;
}

/** Valor cru e texto de um campo do caso. */
export const campoDoCaso = (caso, id) => (caso.campos || []).find((c) => c.id === id) || null;

const chave = (v) => (typeof v === 'boolean' ? (v ? 'sim' : 'nao') : String(v ?? ''));

/** Etiquetas configuradas que o caso tem (campo com o valor escolhido). */
export function etiquetasDoCaso(cfg, caso) {
    return (cfg.etiquetas || []).filter((e) => {
        const c = campoDoCaso(caso, e.campo);
        if (!c) return false;
        return Array.isArray(c.valor) ? c.valor.map(chave).includes(e.valor) : chave(c.valor) === e.valor;
    });
}

/** Prazo do caso (campo de data escolhido pelo órgão, senão o próximo vencimento do PE). */
export function prazoDoCaso(cfg, caso) {
    const c = cfg.cartao.prazo ? campoDoCaso(caso, cfg.cartao.prazo) : null;
    const data = (typeof c?.valor === 'string' && c.valor) || caso.proximo_vencimento || null;
    return data ? String(data).slice(0, 10) : null;
}

/** Ordem do painel e da planilha: urgentes, depois prazo mais próximo (sem prazo no fim), depois número. */
export function ordenarCasos(cfg, casos) {
    return [...casos].sort((a, b) => (b.urgente === true) - (a.urgente === true)
        || String(prazoDoCaso(cfg, a) || '9999').localeCompare(String(prazoDoCaso(cfg, b) || '9999'))
        || String(a.numero || '').localeCompare(String(b.numero || '')));
}

/** aaaa-mm-dd → dd/mm/aaaa. */
export const dataBr = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
