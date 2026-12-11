// ============================================================================
// Automações de tribunal — leitura da página do processo no eproc (logado)
// ----------------------------------------------------------------------------
// Função pura: recebe o HTML da página do processo (o que o navegador da
// própria pessoa mostra) e devolve a lista de eventos com os documentos de
// cada um. Roda igual no Conector de PC, na extensão do navegador e nos testes
// (sem DOM: expressões regulares, como shared/eprocPauta.ts).
//
// Os seletores vêm da configuração do órgão (ajustáveis no Painel
// Administrativo), porque o eproc muda de versão. Padrões: tabela
// `#tblEventos` e links `a.infraLinkDocumento` (convenção do Infra do eproc).
// NÃO CONFERIDO contra a página real logada: só contra amostras sintéticas.
// ============================================================================

export interface EprocProcessoSeletores {
    /** id da tabela de eventos. */
    tabelaEventos: string;
    /** classe dos links de documento dentro do evento. */
    classeDocumento: string;
}

export const EPROC_PROCESSO_SELETORES_PADRAO: EprocProcessoSeletores = {
    tabelaEventos: 'tblEventos',
    classeDocumento: 'infraLinkDocumento',
};

export interface EprocDocumento {
    /** Nome do documento como o eproc mostra (ex.: "SENT1", "ATAJURI1", "DENUNCIA1"). */
    nome: string;
    /** Endereço do documento (relativo como veio, com &amp; desfeito). */
    href: string;
}

export interface EprocEvento {
    numero: number;
    /** AAAA-MM-DD da data do evento ('' quando não lida). */
    data: string;
    /** HH:MM ('' quando não lida). */
    hora: string;
    descricao: string;
    documentos: EprocDocumento[];
}

export interface EprocProcessoLido {
    /** A tabela de eventos foi encontrada. */
    achouTabela: boolean;
    eventos: EprocEvento[];
    /** O menor evento listado é maior que 1: a página não mostra todos (falta o Evento 1). */
    faltamEventos: boolean;
}

const ENTIDADES: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
    atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ', ccedil: 'ç', Ccedil: 'Ç',
    acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô',
    agrave: 'à', Agrave: 'À', ordm: 'º', ordf: 'ª', sect: '§', deg: '°', ndash: '–', mdash: '—',
};

/** Desfaz as entidades HTML mais comuns e as numéricas. */
export function desfazerEntidades(s: string): string {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
        if (e[0] === '#') {
            const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
        }
        return ENTIDADES[e] ?? m;
    });
}

/** Texto visível de um trecho de HTML (sem tags, espaços colapsados). */
export function textoDoHtml(html: string): string {
    return desfazerEntidades(
        html
            .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
    )
        .replace(/[ \t ]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Conteúdo interno do elemento <table id="..."> (aceita tabelas aninhadas). */
function tabelaPorId(html: string, id: string): string | null {
    const abre = new RegExp(`<table\\b[^>]*\\bid\\s*=\\s*["']?${escaparRegex(id)}["'\\s>]`, 'i').exec(html);
    if (!abre) return null;
    const inicio = abre.index + abre[0].length;
    let nivel = 1;
    const re = /<(\/?)table\b[^>]*>/gi;
    re.lastIndex = inicio;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
        nivel += m[1] ? -1 : 1;
        if (nivel === 0) return html.slice(inicio, m.index);
    }
    return html.slice(inicio);
}

/** Linhas <tr> de primeiro nível da tabela (as de tabelas internas ficam dentro da célula). */
function linhas(tabela: string): string[] {
    const out: string[] = [];
    const re = /<(\/?)(tr|table)\b[^>]*>/gi;
    let nivelTabela = 0;
    let inicio = -1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(tabela))) {
        const fecha = !!m[1];
        const tag = m[2].toLowerCase();
        if (tag === 'table') { nivelTabela += fecha ? -1 : 1; continue; }
        if (nivelTabela > 0) continue;
        if (!fecha) inicio = m.index;
        else if (inicio >= 0) { out.push(tabela.slice(inicio, m.index)); inicio = -1; }
    }
    return out;
}

/** Células <td> de primeiro nível de uma linha. */
function celulas(linha: string): string[] {
    const out: string[] = [];
    const re = /<(\/?)(td|th|table)\b[^>]*>/gi;
    let nivelTabela = 0;
    let inicio = -1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(linha))) {
        const fecha = !!m[1];
        const tag = m[2].toLowerCase();
        if (tag === 'table') { nivelTabela += fecha ? -1 : 1; continue; }
        if (nivelTabela > 0) continue;
        if (!fecha) inicio = m.index + m[0].length;
        else if (inicio >= 0) { out.push(linha.slice(inicio, m.index)); inicio = -1; }
    }
    if (inicio >= 0) out.push(linha.slice(inicio));
    return out;
}

function documentosDe(html: string, classe: string): EprocDocumento[] {
    const out: EprocDocumento[] = [];
    const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
        const attrs = m[1];
        const cls = /\bclass\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] || '';
        if (!cls.split(/\s+/).includes(classe)) continue;
        const href = desfazerEntidades(/\bhref\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] || '');
        const nome = textoDoHtml(m[2]).replace(/\s+/g, '');
        if (nome && href && !href.toLowerCase().startsWith('javascript:')) out.push({ nome: nome.slice(0, 60), href });
    }
    return out;
}

const DATA_HORA = /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/;

/**
 * Lê os eventos da página do processo. A coluna de cada dado é achada pelo
 * conteúdo, não pela posição: número (só dígitos), data (dd/mm/aaaa), documentos
 * (links da classe configurada) e descrição (a célula de texto mais longa que
 * não é nenhuma das anteriores). Assim a ordem das colunas pode mudar.
 */
export function lerEventosDoProcesso(
    html: string,
    seletores: EprocProcessoSeletores = EPROC_PROCESSO_SELETORES_PADRAO
): EprocProcessoLido {
    const tabela = tabelaPorId(String(html || ''), seletores.tabelaEventos);
    if (tabela === null) return { achouTabela: false, eventos: [], faltamEventos: false };
    const eventos: EprocEvento[] = [];
    for (const linha of linhas(tabela)) {
        const cels = celulas(linha);
        if (cels.length < 2) continue;
        const textos = cels.map((c) => textoDoHtml(c));
        const iNum = textos.findIndex((t) => /^\d{1,5}$/.test(t.trim()));
        if (iNum < 0) continue;
        const iData = textos.findIndex((t, i) => i !== iNum && DATA_HORA.test(t));
        const docs: EprocDocumento[] = [];
        const iDocs = new Set<number>();
        cels.forEach((c, i) => {
            const d = documentosDe(c, seletores.classeDocumento);
            if (d.length) { docs.push(...d); iDocs.add(i); }
        });
        // O eproc marca a descrição (class "infraEventoDescricao") e o usuário ("infraEventoUsuario"). Sem a marca,
        // vale a célula de texto mais longa; a do usuário nunca (nome, cargo e vara costumam ser mais longos que
        // "Sessão do Tribunal do Juri realizada", e a sessão sumia).
        const marcada = (i: number, cls: string) => new RegExp(`class\\s*=\\s*["'][^"']*\\b${cls}\\b`, 'i').test(cels[i]);
        let iDesc = cels.findIndex((_, i) => i !== iNum && i !== iData && marcada(i, 'infraEventoDescricao'));
        if (iDesc < 0) {
            textos.forEach((t, i) => {
                if (i === iNum || i === iData || iDocs.has(i) || marcada(i, 'infraEventoUsuario')) return;
                if (iDesc < 0 || t.length > textos[iDesc].length) iDesc = i;
            });
        }
        const dh = iData >= 0 ? DATA_HORA.exec(textos[iData]) : null;
        eventos.push({
            numero: Number(textos[iNum]),
            data: dh ? `${dh[3]}-${dh[2]}-${dh[1]}` : '',
            hora: dh && dh[4] ? `${dh[4]}:${dh[5]}` : '',
            descricao: (iDesc >= 0 ? textos[iDesc] : '').replace(/\s+/g, ' ').slice(0, 500),
            documentos: docs,
        });
    }
    const menor = eventos.reduce((min, e) => Math.min(min, e.numero), Infinity);
    return { achouTabela: true, eventos, faltamEventos: eventos.length > 0 && menor > 1 };
}

/**
 * Paginação dos eventos: o eproc mostra os 100 mais recentes e traz o resto por POST
 * (`urlPaginacao`, campo `pagina` de 1 a `totalPaginas`; ver "Carregar TODOS os eventos").
 * A última página tem o Evento 1 (a denúncia). null = a página não tem paginação.
 */
export function paginacaoDosEventos(html: string): { url: string; totalPaginas: number } | null {
    const h = String(html || '');
    const url = /\burlPaginacao\s*=\s*['"]([^'"]*acao=processo_selecionar_pagina[^'"]*)['"]/.exec(h)?.[1];
    const totais = [...h.matchAll(/\btotalPaginas\s*=\s*(\d{1,3})\b/g)].map((m) => Number(m[1]));
    const total = totais.length ? totais[totais.length - 1] : 0;
    return url && total > 0 ? { url: desfazerEntidades(url), totalPaginas: total } : null;
}

/** Junta eventos sem repetir número (os de `mais` entram só se faltarem). */
export function juntarEventos(base: EprocEvento[], mais: EprocEvento[]): EprocEvento[] {
    const vistos = new Set(base.map((e) => e.numero));
    return [...base, ...mais.filter((e) => !vistos.has(e.numero))].sort((a, b) => b.numero - a.numero);
}

/** Dígitos do número do processo (CNJ com ou sem máscara). */
export function digitosProcesso(numero: string): string {
    return String(numero || '').replace(/\D+/g, '');
}

/**
 * A página mostrada é a do processo pedido? Proteção contra "leitura
 * fantasma": o número tem de aparecer no texto, com ou sem máscara.
 */
export function paginaDoProcesso(html: string, numero: string): boolean {
    const dig = digitosProcesso(numero);
    if (dig.length < 15) return false;
    const texto = textoDoHtml(String(html || ''));
    if (texto.replace(/\D+/g, ' ').split(' ').includes(dig)) return true;
    const mascara = dig.length === 20
        ? `${dig.slice(0, 7)}-${dig.slice(7, 9)}.${dig.slice(9, 13)}.${dig.slice(13, 14)}.${dig.slice(14, 16)}.${dig.slice(16)}`
        : '';
    return !!mascara && texto.includes(mascara);
}
