// ============================================================================
// Pauta pública de audiências do eproc (TJRS) — leitura para a Jurimetria
// ----------------------------------------------------------------------------
// A página "Audiências das Varas Estaduais" do eproc é pública e não pede
// login nem captcha. Este módulo faz, por script, o mesmo que a pessoa faz à
// mão: consulta por "Intervalo de Data e Competência", lê a tabela e fica com
// as linhas cujo EVENTO tem a palavra configurada ("sessão"). Nada é gravado
// aqui: as linhas viram uma tabela que passa pela importação normal, com
// prévia e confirmação de quem buscou.
//
// Sem dependência nova: a tabela do eproc é simples e estável o bastante para
// expressões regulares, e cada passo tem teste com uma página real salva.
// ============================================================================

// Cópia local de normalizeText (shared/jurimetria importa este módulo; importar
// de volta criaria um ciclo na carga dos padrões).
function normalizeText(value: unknown): string {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

export interface EprocCompetencia {
    codigo: string;
    rotulo: string;
}

export interface EprocConfig {
    /** Mostra o botão "Buscar no eproc" na importação. */
    ativa: boolean;
    /** Endereço da pauta pública (https, domínio .jus.br). */
    url: string;
    /** Competências consultadas, uma consulta por competência. */
    competencias: EprocCompetencia[];
    /** Palavra procurada no evento da audiência (sem diferenciar acento ou caixa). */
    termo: string;
    /** Valor da realização gravado nos júris encontrados. */
    realizacao: string;
}

export const EPROC_URL_PADRAO =
    'https://eproc1g.tjrs.jus.br/eproc/externo_controlador.php?acao=pauta_audiencias';

export const EPROC_PADRAO: EprocConfig = {
    ativa: true,
    url: EPROC_URL_PADRAO,
    competencias: [
        { codigo: '902', rotulo: 'Júri' },
        { codigo: '908', rotulo: 'Júri - Feminicídio' },
    ],
    termo: 'sessão',
    realizacao: 'pendente',
};

/** O eproc recusa intervalos maiores que 365 dias. */
export const EPROC_MAX_DIAS = 365;
const MAX_COMPETENCIAS = 10;

/**
 * Só endereços https de tribunais (.jus.br): o servidor do SIGO busca esse
 * endereço, então ele não pode apontar para qualquer lugar da internet.
 */
export function urlEprocPermitida(raw: unknown): boolean {
    try {
        const u = new URL(String(raw ?? '').trim());
        if (u.protocol !== 'https:') return false;
        if (u.username || u.password || u.port) return false;
        const host = u.hostname.toLowerCase();
        return host.endsWith('.jus.br') && !host.startsWith('.');
    } catch {
        return false;
    }
}

/** Configuração da busca, com os padrões onde o órgão nunca mexeu. */
export function sanitizeEproc(input: unknown, realizacoesValidas: string[] = []): EprocConfig {
    const cfg = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;

    const url = String(cfg.url ?? '').trim();
    const vistos = new Set<string>();
    const competencias: EprocCompetencia[] = [];
    if (Array.isArray(cfg.competencias)) {
        for (const item of cfg.competencias) {
            const c = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            const codigo = String(c.codigo ?? '').replace(/\D/g, '').slice(0, 6);
            if (!codigo || vistos.has(codigo)) continue;
            vistos.add(codigo);
            competencias.push({ codigo, rotulo: String(c.rotulo ?? '').trim().slice(0, 80) });
            if (competencias.length >= MAX_COMPETENCIAS) break;
        }
    }
    const termo = String(cfg.termo ?? '').trim().slice(0, 60);
    const realizacao = String(cfg.realizacao ?? '').trim();

    return {
        ativa: cfg.ativa !== false,
        url: urlEprocPermitida(url) ? url.slice(0, 500) : EPROC_PADRAO.url,
        competencias: Array.isArray(cfg.competencias) ? competencias : EPROC_PADRAO.competencias,
        termo: termo || EPROC_PADRAO.termo,
        realizacao: realizacoesValidas.length === 0 || realizacoesValidas.includes(realizacao)
            ? (realizacao || EPROC_PADRAO.realizacao)
            : EPROC_PADRAO.realizacao,
    };
}

// ----------------------------------------------------------------------------
// Datas
// ----------------------------------------------------------------------------

/** "2026-12-01" → "01/12/2026" (formato do formulário do eproc). */
export function isoParaBr(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Confere o intervalo pedido; devolve a mensagem de erro, ou '' se estiver certo. */
export function validarIntervalo(inicio: unknown, fim: unknown): string {
    const ok = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
        && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
        && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
    if (!ok(inicio)) return 'Informe a data de início.';
    if (!ok(fim)) return 'Informe a data de fim.';
    const dias = (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000;
    if (dias < 0) return 'A data de fim deve ser igual ou posterior à de início.';
    if (dias > EPROC_MAX_DIAS) return `O eproc aceita no máximo ${EPROC_MAX_DIAS} dias por consulta. Encurte o intervalo.`;
    return '';
}

// ----------------------------------------------------------------------------
// HTML
// ----------------------------------------------------------------------------

/**
 * O eproc responde em windows-1252. Lê o charset do cabeçalho ou da página e
 * cai para windows-1252 (a página salva pelo navegador mantém o original).
 */
export function decodificarPagina(bytes: Buffer, contentType = ''): string {
    const doCabecalho = /charset=([\w-]+)/i.exec(contentType)?.[1];
    const inicio = bytes.subarray(0, 4096).toString('latin1');
    const daPagina = /<meta[^>]+charset=["']?([\w-]+)/i.exec(inicio)?.[1];
    const charset = (doCabecalho || daPagina || 'windows-1252').toLowerCase();
    try {
        return new TextDecoder(charset === 'iso-8859-1' ? 'windows-1252' : charset).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

const ENTIDADES: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
    atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
    acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô',
    agrave: 'à', Agrave: 'À', ccedil: 'ç', Ccedil: 'Ç', ordf: 'ª', ordm: 'º',
};

function decodificarEntidades(s: string): string {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, ent: string) => {
        if (ent[0] === '#') {
            const n = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
            return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : todo;
        }
        return ENTIDADES[ent] ?? todo;
    });
}

/** Texto visível de um trecho de HTML, com <br> virando quebra de linha. */
export function textoDoHtml(html: string): string {
    return decodificarEntidades(
        html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ')
    )
        .split('\n')
        .map((l) => l.replace(/[ \t\r\f\v ]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}

/**
 * Campos que o formulário da pauta envia ao clicar em Consultar, com os
 * valores da página. Mandar o formulário inteiro, como o navegador faz, evita
 * quebrar se o eproc acrescentar um campo oculto.
 */
export function camposDoFormulario(html: string): Record<string, string> {
    const form = /<form\b[^>]*id=["']frmRelatorioAudiencia["'][^>]*>([\s\S]*?)<\/form>/i.exec(html)?.[1];
    const campos: Record<string, string> = {};
    if (!form) return campos;
    const attr = (tag: string, nome: string) =>
        new RegExp(`\\b${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
    const valorAttr = (tag: string, nome: string) => {
        const m = attr(tag, nome);
        return m ? decodificarEntidades(m[1] ?? m[2] ?? m[3] ?? '') : null;
    };

    for (const tag of form.match(/<input\b[^>]*>/gi) || []) {
        const nome = valorAttr(tag, 'name');
        if (!nome) continue;
        const tipo = (valorAttr(tag, 'type') || 'text').toLowerCase();
        if (['submit', 'button', 'image', 'reset', 'file'].includes(tipo)) continue;
        if ((tipo === 'checkbox' || tipo === 'radio') && !/\bchecked\b/i.test(tag)) continue;
        campos[nome] = valorAttr(tag, 'value') ?? '';
    }
    const selects = form.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi);
    for (const [, abertura, corpo] of selects) {
        const nome = valorAttr(`<select ${abertura}>`, 'name');
        if (!nome) continue;
        const opcoes = corpo.match(/<option\b[^>]*>/gi) || [];
        const escolhida = opcoes.find((o) => /\bselected\b/i.test(o)) || opcoes[0];
        campos[nome] = escolhida ? (valorAttr(escolhida, 'value') ?? '') : '';
    }
    for (const [, abertura, corpo] of form.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)) {
        const nome = valorAttr(`<textarea ${abertura}>`, 'name');
        if (nome) campos[nome] = decodificarEntidades(corpo);
    }
    return campos;
}

/** Corpo do POST da consulta por intervalo de data e competência. */
export function corpoDaConsulta(
    camposDaPagina: Record<string, string>,
    competencia: string,
    inicioIso: string,
    fimIso: string
): string {
    const campos = {
        ...camposDaPagina,
        selConsultarPor: '1',
        txtDataInicio: isoParaBr(inicioIso),
        txtDataTermino: isoParaBr(fimIso),
        selCompetencia: competencia,
    };
    // Os valores são ASCII; URLSearchParams basta.
    return new URLSearchParams(campos).toString();
}

// ----------------------------------------------------------------------------
// Leitura da tabela
// ----------------------------------------------------------------------------

export interface LinhaPauta {
    numero_processo: string;
    /** aaaa-mm-dd */
    data: string;
    /** HH:MM */
    hora: string;
    /** Cidade da comarca, sem "Comarca de". */
    comarca: string;
    juizo: string;
    evento: string;
}

export type SituacaoPagina = 'ok' | 'sem_tabela' | 'indisponivel' | 'desconhecida';

export interface LeituraPauta {
    situacao: SituacaoPagina;
    linhas: LinhaPauta[];
    /** Competência marcada no formulário da página (se houver). */
    competencia: string;
}

/** "Juízo da Vara Judicial da Comarca de Ronda Alta" → "Ronda Alta". */
export function comarcaDoJuizo(juizo: string): string {
    const primeira = String(juizo ?? '').split('\n')[0] || '';
    const m = /\bcomarca\s+de\s+(.+)$/i.exec(primeira);
    return m ? m[1].replace(/[\s.,;:-]+$/, '').trim().slice(0, 160) : '';
}

const CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

function indiceDaColuna(cabecalhos: string[], ...chaves: string[]): number {
    return cabecalhos.findIndex((c) => chaves.some((k) => c.includes(k)));
}

/**
 * Lê a tabela "Lista de Audiências" da página do eproc. As colunas são
 * achadas pelo título (Data/Hora, Processo, Juízo/Competência,
 * Evento/Observação), então mudar a ordem delas no eproc não quebra a leitura.
 */
export function lerPautaEproc(html: string): LeituraPauta {
    const competencia = camposDoFormulario(html).selCompetencia || '';

    const tabela = /<table\b[^>]*id=["']tblAudienciasEproc["'][^>]*>([\s\S]*?)<\/table>/i.exec(html)?.[1];
    if (!tabela) {
        const texto = normalizeText(textoDoHtml(html.slice(0, 20000)));
        if (texto.includes('indisponivel')) return { situacao: 'indisponivel', linhas: [], competencia };
        if (/id=["']frmRelatorioAudiencia["']/i.test(html)) return { situacao: 'sem_tabela', linhas: [], competencia };
        return { situacao: 'desconhecida', linhas: [], competencia };
    }

    const cabecalhos = (tabela.match(/<th\b[^>]*>[\s\S]*?<\/th>/gi) || [])
        .map((th) => normalizeText(textoDoHtml(th)));
    const iData = indiceDaColuna(cabecalhos, 'data');
    const iProcesso = indiceDaColuna(cabecalhos, 'processo');
    const iJuizo = indiceDaColuna(cabecalhos, 'juizo', 'competencia');
    const iEvento = indiceDaColuna(cabecalhos, 'evento');
    if ([iData, iProcesso, iJuizo, iEvento].some((i) => i < 0)) {
        return { situacao: 'desconhecida', linhas: [], competencia };
    }

    const linhas: LinhaPauta[] = [];
    for (const [, tr] of tabela.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const celulas = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
        if (celulas.length <= Math.max(iData, iProcesso, iJuizo, iEvento)) continue;

        const dataHora = textoDoHtml(celulas[iData]);
        const d = /(\d{2})\/(\d{2})\/(\d{4})/.exec(dataHora);
        const h = /\b(\d{1,2}):(\d{2})\b/.exec(dataHora);
        const numero = CNJ.exec(textoDoHtml(celulas[iProcesso]))?.[0] || '';
        if (!numero || !d) continue;

        const juizo = textoDoHtml(celulas[iJuizo]);
        linhas.push({
            numero_processo: numero,
            data: `${d[3]}-${d[2]}-${d[1]}`,
            hora: h ? `${h[1].padStart(2, '0')}:${h[2]}` : '',
            comarca: comarcaDoJuizo(juizo),
            juizo: juizo.split('\n')[0].slice(0, 300),
            evento: textoDoHtml(celulas[iEvento]).slice(0, 500),
        });
    }
    return { situacao: 'ok', linhas, competencia };
}

/**
 * Só o EVENTO da audiência ("Evento: Sessão do Tribunal do Júri designada"),
 * sem a observação: assim uma audiência de instrução cuja observação fale em
 * "sessão" não entra por engano.
 */
export function eventoTemTermo(evento: string, termo: string): boolean {
    const alvo = normalizeText(termo);
    if (!alvo) return false;
    const soEvento = normalizeText(evento).split(/observacao\s*:/)[0];
    return soEvento.includes(alvo);
}

/** Filtra pelo termo e tira repetições do mesmo processo na mesma data e hora. */
export function sessoesDaPauta(linhas: LinhaPauta[], termo: string): LinhaPauta[] {
    const vistas = new Set<string>();
    const saida: LinhaPauta[] = [];
    for (const l of linhas) {
        if (!eventoTemTermo(l.evento, termo)) continue;
        const chave = `${l.numero_processo.replace(/\D/g, '')}|${l.data}|${l.hora}`;
        if (vistas.has(chave)) continue;
        vistas.add(chave);
        saida.push(l);
    }
    return saida;
}

/**
 * Linhas no formato da importação de júris (os cabeçalhos são os que a
 * importação já reconhece). Só os campos pedidos: processo, data, hora,
 * comarca e a realização configurada.
 */
export function linhasParaImportacao(linhas: LinhaPauta[], realizacao: string): Array<Record<string, string>> {
    return linhas.map((l) => ({
        'Número do processo': l.numero_processo,
        'Data do júri': l.data,
        'Horário de início': l.hora,
        Comarca: l.comarca,
        'Realização': realizacao,
    }));
}
