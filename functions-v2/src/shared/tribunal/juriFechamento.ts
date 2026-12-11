// ============================================================================
// Automações de tribunal — fechamento do mês dos júris (regras por script)
// ----------------------------------------------------------------------------
// Funções puras que, a partir dos eventos do processo e do TEXTO da ata, da
// sentença e da denúncia (lidos no computador da pessoa), propõem os campos da
// Jurimetria. Cada campo sai com:
//   valor   — o que seria gravado ('' quando não achado);
//   certeza — 'certo' (regra inequívoca), 'provavel' (regra com fonte única ou
//             indireta) ou 'conferir' (conflito, ambiguidade, não achado);
//   trecho  — o pedaço do documento que justifica o valor (auditoria);
//   fonte   — documento e evento de onde saiu.
// Nada aqui grava: o resultado passa pela conferência e pela importação.
//
// Regras do Flavio (07/12/2026): âncora no evento mais recente "Sessão do
// Tribunal do Júri realizada"; SENT/ATAJURI só nesse evento ou depois (nunca a
// pronúncia); promotor no item 4 da ata ("compareceram: o Promotor de
// Justiça..."); pedido do MP nos DEBATES ("MINISTÉRIO PÚBLICO (Art. 476
// caput)"); dissolução nos INCIDENTES; término na última linha da ata; tipo
// pela denúncia do Evento 1 (DENUNCIA1/DEN ou PROCJUDIC1).
// ============================================================================

import { EprocDocumento, EprocEvento } from './eprocProcesso';

export type Certeza = 'certo' | 'provavel' | 'conferir';

export interface CampoLido {
    valor: string;
    certeza: Certeza;
    trecho: string;
    fonte: string;
    /** Candidatos quando a regra ficou entre mais de um valor. */
    candidatos?: string[];
}

export const TRECHO_MAX = 400;

// ---------------------------------------------------------------------------
// Configuração ajustável pelo órgão (Painel Administrativo → Jurimetria)
// ---------------------------------------------------------------------------

export interface RegraTipo {
    sigla: string;
    /** Expressões (texto de RegExp, sem barras), testadas sem diferenciar caixa. */
    padroes: string[];
}

export interface FechamentoRegras {
    /** Texto do evento-âncora (sem diferenciar acento ou caixa). */
    eventoSessao: string;
    /** Prefixos dos documentos (o número no fim é ignorado: SENT1, SENT2...). */
    docSentenca: string[];
    docAta: string[];
    docDenuncia: string[];
    docDigitalizado: string[];
    /** Regras do tipo, na ordem de prioridade (a primeira que casar vence). */
    tipos: RegraTipo[];
    /** Sigla usada quando a denúncia é de homicídio e nenhuma regra casou. */
    tipoPadrao: string;
    /** Dias de tolerância entre a data do júri e o evento da sessão. */
    toleranciaDias: number;
}

export const FECHAMENTO_REGRAS_PADRAO: FechamentoRegras = {
    eventoSessao: 'sessão do tribunal do júri',
    docSentenca: ['SENT'],
    docAta: ['ATAJURI', 'ATA'],
    docDenuncia: ['DENUNCIA', 'DEN'],
    docDigitalizado: ['PROCJUDIC'],
    tipos: [
        { sigla: 'F', padroes: ['feminic[ií]dio', '121-A', 'art\\.?\\s*121\\s*,?\\s*§\\s*2[ºo°]?\\s*,?\\s*(inc(iso|\\.)?\\s*)?VI\\b(?!I)', 'condi[çc][ãa]o de sexo feminino'] },
        { sigla: 'CP', padroes: ['v[ií]tima[^.;]{0,80}\\b(policial|policiais|brigadiano|guarda municipal|agente penitenci[áa]rio)', 'art\\.?\\s*121\\s*,?\\s*§\\s*2[ºo°]?\\s*,?\\s*(inc(iso|\\.)?\\s*)?VII\\b'] },
        { sigla: 'PP', padroes: ['(denunciad|acusad|r[ée]u)[oa]?s?[^.;]{0,80}\\b(policial militar|policial civil|policiais militares|brigadiano|soldado da brigada|sargento|guarda municipal)'] },
        { sigla: 'CM', padroes: ['v[ií]tima[^.;]{0,80}\\b(menor de (idade|14|quatorze|catorze|18|dezoito)|crian[çc]a|adolescente|beb[êe]|rec[ée]m-nascid)', 'v[ií]tima[^.;]{0,60}\\b(com|de)\\s+(\\d|1[0-7])\\s+anos', 'menor de 14 anos'] },
        { sigla: 'D', padroes: ['viol[êe]ncia dom[ée]stica', 'Lei\\s*(n[ºo°.]*\\s*)?11\\.?340', '\\b(ex-)?(companheir[oa]|c[ôo]njuge|esposa|marido|namorad[oa])\\b'] },
        { sigla: 'T', padroes: ['tr[áa]fico', 'Lei\\s*(n[ºo°.]*\\s*)?11\\.?343', 'fac[çc][ãa]o', 'pontos? de (venda|tr[áa]fico) de drogas', 'disputa (por|pelo) (territ[óo]rio|ponto)'] },
    ],
    tipoPadrao: 'FC',
    toleranciaDias: 5,
};

// ---------------------------------------------------------------------------
// Utilitários de texto
// ---------------------------------------------------------------------------

/** Minúsculas e sem acento, MESMO comprimento do original (para recortar trechos). */
export function semAcento(s: string): string {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Texto normalizado e mapa de posições para o original. */
function indexado(texto: string): { n: string; mapa: number[] } {
    let n = '';
    const mapa: number[] = [];
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        for (const ch of c) { n += ch; mapa.push(i); }
    }
    mapa.push(texto.length);
    return { n, mapa };
}

/** Recorta um trecho do original em volta de [ini, fim), até TRECHO_MAX caracteres. */
export function recorte(texto: string, ini: number, fim: number, folga = 120): string {
    const a = Math.max(0, ini - folga);
    const b = Math.min(texto.length, Math.max(fim + folga, a + 1));
    let t = texto.slice(a, Math.min(b, a + TRECHO_MAX)).replace(/\s+/g, ' ').trim();
    if (a > 0) t = `…${t}`;
    if (b < texto.length) t = `${t}…`;
    return t;
}

/** Busca sem acento/caixa; devolve a posição no ORIGINAL. */
function achar(texto: string, re: RegExp, desde = 0): { ini: number; fim: number; m: RegExpExecArray } | null {
    const { n, mapa } = indexado(texto);
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    g.lastIndex = Math.max(0, mapa.findIndex((p) => p >= desde));
    const m = g.exec(n);
    if (!m) return null;
    return { ini: mapa[m.index], fim: mapa[m.index + m[0].length] ?? texto.length, m };
}

function acharTodos(texto: string, re: RegExp): Array<{ ini: number; fim: number }> {
    const { n, mapa } = indexado(texto);
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    const out: Array<{ ini: number; fim: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = g.exec(n))) {
        out.push({ ini: mapa[m.index], fim: mapa[m.index + m[0].length] ?? texto.length });
        if (m[0].length === 0) g.lastIndex += 1;
    }
    return out;
}

const vazio = (fonte = ''): CampoLido => ({ valor: '', certeza: 'conferir', trecho: '', fonte });

// ---------------------------------------------------------------------------
// Eventos: âncora da sessão e documentos do julgamento
// ---------------------------------------------------------------------------

export type SituacaoSessao = 'realizada' | 'redesignada' | 'cancelada' | 'designada' | 'nenhuma';

/** Situação de um evento de sessão pela descrição ("...realizada", "...redesignada"). */
export function situacaoDoTexto(desc: string): SituacaoSessao | null {
    const d = semAcento(desc);
    // "não realizada" é sessão que não aconteceu: vale como adiamento.
    if (/\b(nao|sem ser)\s+realizad[ao]\b/.test(d)) return 'redesignada';
    if (/\brealizad[ao]\b/.test(d)) return 'realizada';
    if (/\b(redesignad[ao]|adiad[ao]|remarcad[ao])\b/.test(d)) return 'redesignada';
    if (/\b(cancelad[ao]|retirad[ao] de pauta|sem efeito)\b/.test(d)) return 'cancelada';
    if (/\b(designad[ao]|agendad[ao]|marcad[ao])\b/.test(d)) return 'designada';
    return null;
}

export interface SessaoDoJuri {
    /** Situação da sessão que vale para este júri. */
    situacao: SituacaoSessao;
    /** Evento "realizada" da data do júri (a âncora), quando houver. */
    ancora: EprocEvento | null;
    /** Evento de sessão mais recente (qualquer situação). */
    ultimo: EprocEvento | null;
    /** Primeiro evento de sessão DEPOIS da âncora (limite dos documentos), ou null. */
    seguinte: EprocEvento | null;
}

/**
 * A sessão deste júri. Âncora = o "realizada" mais recente cuja data fica entre
 * um dia antes e `toleranciaDias` depois da data do júri (o eproc registra o
 * evento no dia ou logo depois). Sem data no júri, vale o "realizada" mais
 * recente. Sem âncora, vale a situação do evento de sessão mais recente.
 */
export function sessaoDoJuri(eventos: EprocEvento[], dataJuri: string, regras: FechamentoRegras = FECHAMENTO_REGRAS_PADRAO): SessaoDoJuri {
    const alvo = semAcento(regras.eventoSessao).trim();
    const daSessao = eventos
        .filter((e) => semAcento(e.descricao).includes(alvo) && situacaoDoTexto(e.descricao))
        .sort((a, b) => b.numero - a.numero);
    const ultimo = daSessao[0] || null;
    const casa = (e: EprocEvento) => !dataJuri || (!!e.data && diasEntre(dataJuri, e.data) >= -1 && diasEntre(dataJuri, e.data) <= regras.toleranciaDias);
    const ancora = daSessao.find((e) => situacaoDoTexto(e.descricao) === 'realizada' && casa(e)) || null;
    if (ancora) {
        const depois = daSessao.filter((e) => e.numero > ancora.numero);
        return { situacao: 'realizada', ancora, ultimo, seguinte: depois.length ? depois[depois.length - 1] : null };
    }
    return { situacao: ultimo ? situacaoDoTexto(ultimo.descricao)! : 'nenhuma', ancora: null, ultimo, seguinte: null };
}

/** Documentos do julgamento: SENT e ATAJURI entre a âncora e a sessão seguinte (mais recentes primeiro). */
export function documentosDoJulgamento(eventos: EprocEvento[], sessao: SessaoDoJuri, regras: FechamentoRegras = FECHAMENTO_REGRAS_PADRAO): { ata: DocumentoNoEvento | null; atas: DocumentoNoEvento[]; sentenca: DocumentoNoEvento | null } {
    if (!sessao.ancora) return { ata: null, atas: [], sentenca: null };
    const ate = sessao.seguinte ? sessao.seguinte.numero : Infinity;
    const dentro = eventos.filter((e) => e.numero < ate);
    // A ata pode estar no próprio evento da sessão; a sentença também. Mais de uma ata no evento
    // (ATAJURI1, ATAJURI2): todas, na ordem do eproc, para quem lê escolher a que tem texto.
    const atas = documentosApos(dentro, sessao.ancora.numero, regras.docAta)
        .map((d, i) => ({ d, i }))
        .sort((a, b) => a.d.evento - b.d.evento || a.d.nome.localeCompare(b.d.nome, 'pt-BR', { numeric: true }) || a.i - b.i)
        .map((x) => x.d);
    const sentenca = documentosApos(dentro, sessao.ancora.numero, regras.docSentenca)
        .sort((a, b) => a.evento - b.evento)[0] || null;
    return { ata: atas[0] || null, atas, sentenca };
}

/** O nome do documento é do tipo (prefixo + número opcional)? "SENT1" é SENT; "SENTPRON" não. */
export function documentoDoTipo(nome: string, prefixos: string[]): boolean {
    const n = semAcento(nome).replace(/[^a-z0-9]/g, '');
    return prefixos.some((p) => new RegExp(`^${semAcento(p).replace(/[^a-z0-9]/g, '')}\\d*$`).test(n));
}

export interface DocumentoNoEvento extends EprocDocumento {
    evento: number;
}

/** Documentos do tipo nos eventos de número >= `desde` (mais recentes primeiro). */
export function documentosApos(eventos: EprocEvento[], desde: number, prefixos: string[]): DocumentoNoEvento[] {
    return eventos
        .filter((e) => e.numero >= desde)
        .sort((a, b) => b.numero - a.numero)
        .flatMap((e) => e.documentos.filter((d) => documentoDoTipo(d.nome, prefixos)).map((d) => ({ ...d, evento: e.numero })));
}

/** Documento da denúncia no Evento 1: DENUNCIA/DEN antes do digitalizado (PROCJUDIC). */
export function documentoDaDenuncia(eventos: EprocEvento[], regras: FechamentoRegras = FECHAMENTO_REGRAS_PADRAO): { doc: DocumentoNoEvento; digitalizado: boolean } | null {
    // Do evento mais antigo para o mais novo: o Evento 1 primeiro; depois, a primeira denúncia juntada.
    const ordem = [...eventos].sort((a, b) => a.numero - b.numero);
    for (const ev of ordem) {
        const den = ev.documentos.find((d) => documentoDoTipo(d.nome, regras.docDenuncia));
        if (den) return { doc: { ...den, evento: ev.numero }, digitalizado: false };
    }
    const ev1 = ordem.find((e) => e.numero === 1);
    const dig = ev1?.documentos.find((d) => documentoDoTipo(d.nome, regras.docDigitalizado));
    return dig ? { doc: { ...dig, evento: 1 }, digitalizado: true } : null;
}

/** Diferença em dias entre duas datas AAAA-MM-DD (b - a). */
export function diasEntre(a: string, b: string): number {
    const ta = Date.parse(`${a}T00:00:00Z`);
    const tb = Date.parse(`${b}T00:00:00Z`);
    return Number.isFinite(ta) && Number.isFinite(tb) ? Math.round((tb - ta) / 86_400_000) : NaN;
}

// ---------------------------------------------------------------------------
// Ata do júri
// ---------------------------------------------------------------------------

export type PedidoMP = 'condenacao' | 'parcial' | 'absolvicao' | 'desclassificacao' | '';

export interface AtaLida {
    promotor: CampoLido;
    pedidoMP: CampoLido & { valor: PedidoMP };
    dissolucao: CampoLido & { valor: '' | 'sim' | 'nao' };
    termino: CampoLido;
}

/** Item numerado da ata pelo título ("4. PREGÃO...", "8 - DEBATES"); texto até o próximo item. */
export function itemDaAta(texto: string, titulo: RegExp): { ini: number; fim: number; texto: string } | null {
    const cab = /(^|\n)\s*(\d{1,2})\s*[.\-–)]\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n]{2,120}/g;
    const itens: Array<{ ini: number; titulo: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = cab.exec(texto))) itens.push({ ini: m.index + m[1].length, titulo: m[0] });
    for (let i = 0; i < itens.length; i++) {
        if (!titulo.test(semAcento(itens[i].titulo))) continue;
        const fim = i + 1 < itens.length ? itens[i + 1].ini : texto.length;
        return { ini: itens[i].ini, fim, texto: texto.slice(itens[i].ini, fim) };
    }
    return null;
}

function nomeProprio(s: string): string {
    const minusc = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
    return s.trim().replace(/\s+/g, ' ').split(' ')
        .map((p, i) => (i > 0 && minusc.has(p.toLowerCase()) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
        .join(' ');
}

const NOME = "([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'.-]+(?:\\s+(?:de|da|do|das|dos|e|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'.-]+)){1,8})";

/** Promotor(a) que atuou: item 4 ("compareceram: o Promotor de Justiça FULANO"). */
export function promotorDaAta(texto: string, fonte = 'ata'): CampoLido {
    const item = itemDaAta(texto, /pregao|compareceram/);
    // Palavra-chave em minúsculas ou MAIÚSCULAS; o nome precisa começar com maiúscula.
    const cargo = '(?:Promotora?|PROMOTORA?|Procuradora?|PROCURADORA?)(?:\\(a\\))?\\s+(?:de|DE)\\s+(?:Justi[çc]a|JUSTI[ÇC]A)';
    const trat = '(?:Dr\\.?\\s*\\((?:a|ª)\\)\\.?|DR\\.?\\s*\\((?:A|ª)\\)\\.?|Dra\\.?|DRA\\.?|Dr\\.?|DR\\.?|Doutora?|DOUTORA?)';
    // Do cargo ao nome só espaço da MESMA linha (na linha de baixo costuma vir outra pessoa, como o defensor).
    const depois = new RegExp(`${cargo}(?:[^\\S\\n]+(?:[Ss]ubstitut[oa]|SUBSTITUT[OA]|[Dd]esignad[oa]|DESIGNAD[OA]))?[^\\S\\n]*[,:–-]?[^\\S\\n]*(?:${trat})?[^\\S\\n]*${NOME}`);
    // Nome antes do cargo: "compareceram: Dr. Guilherme Vicari, Promotor de Justiça" (ata do TJRS) e a assinatura.
    const antes = new RegExp(`${trat}[^\\S\\n]*${NOME}[^\\S\\n]*,[^\\S\\n]*${cargo}`);
    const tentar = (alvo: string, base: number, certeza: Certeza): CampoLido | null => {
        const achados = [antes, depois].map((re) => re.exec(alvo)).filter((m): m is RegExpExecArray => !!m);
        for (const m of achados.sort((a, b) => a.index - b.index)) {
            // O nome termina antes de vírgula, "e o(a) Defensor", "OAB" etc.
            const nome = (m[1] || '').replace(/\s+/g, ' ').replace(/\s+(e|de|da|do|das|dos)$/i, '').replace(/\s+(e\s+)?(o|a)\s*$/i, '');
            if (nome.split(' ').length < 2) continue;
            return { valor: nomeProprio(nome), certeza, trecho: recorte(texto, base + m.index, base + m.index + m[0].length), fonte };
        }
        return null;
    };
    if (item) {
        const c = tentar(item.texto, item.ini, 'certo');
        if (c) return c;
    }
    // Título do item quebrado em linhas no PDF: vale o trecho logo depois de "compareceram".
    const comp = achar(texto, /compareceram|presentes/);
    if (comp) {
        const c = tentar(texto.slice(comp.ini, comp.ini + 600), comp.ini, 'certo');
        if (c) return c;
    }
    const geral = tentar(texto, 0, 'provavel');
    return geral || vazio(fonte);
}

/** O que o MP pediu nos debates (item "DEBATES" → "MINISTÉRIO PÚBLICO"). */
export function pedidoDoMP(texto: string, fonte = 'ata'): CampoLido & { valor: PedidoMP } {
    const debates = itemDaAta(texto, /debates/);
    const base = debates ? debates.ini : 0;
    const alvo = debates ? debates.texto : texto;
    const mp = achar(alvo, /minist[ée]rio p[úu]blico|acusa[çc][ãa]o/);
    if (!mp) return { ...vazio(fonte), valor: '' };
    // Até a vez da defesa (o pedido da defesa não interessa). "dificultou a defesa da vítima" não é a vez da defesa.
    const defesa = achar(alvo, /finda a acusa|(usou|fez uso|com) (da |a )?palavra,? (a |o )?(defesa|defensor)|(palavra|vez) (a|à|ao) (defesa|defensor)|\n\s*defesa\b|defesa (do|da|dos|das) (acusad|re[ue]s?\b)|\bdefensor/, mp.fim);
    const fimMP = defesa ? defesa.ini : Math.min(alvo.length, mp.fim + 1500);
    const parte = alvo.slice(mp.ini, fimMP);
    const nparte = semAcento(parte);
    const tem = (re: RegExp) => re.test(nparte);
    const absolv = tem(/absolvi[çc][ãa]o|absolver|absolvid[oa]/);
    const descl = tem(/desclassifica/);
    const conden = tem(/condena[çc][ãa]o|condenar|condenad[oa]/);
    const afastaQualif = tem(/(afastament|exclus|decote|sem a|retirad)[^.;]{0,30}qualificadora|qualificadora[^.;]{0,40}(afastad|exclu|decotad|retirad)/);
    let valor: PedidoMP = '';
    if (descl && !conden) valor = 'desclassificacao';
    else if (absolv && !conden) valor = 'absolvicao';
    else if (conden && (absolv || afastaQualif || descl)) valor = 'parcial';
    else if (conden) valor = 'condenacao';
    const chave = achar(parte, /postul|requer|pugn|pedi|plei|sustent|pugnou|opin/);
    const ini = base + mp.ini + (chave ? chave.ini : 0);
    return {
        valor,
        certeza: valor ? (debates ? 'certo' : 'provavel') : 'conferir',
        trecho: recorte(texto, ini, ini + 220, 20),
        fonte,
    };
}

/** Dissolução do Conselho de Sentença (item INCIDENTES; aceita menção fora dele com certeza menor). */
export function dissolucaoNaAta(texto: string, fonte = 'ata'): CampoLido & { valor: '' | 'sim' | 'nao' } {
    const incid = itemDaAta(texto, /incidentes?/);
    const re = /dissol(vid[oa]|u[çc][ãa]o|ver|veu|vo)[^.;]{0,80}conselho de senten[çc]a|conselho de senten[çc]a[^.;]{0,80}dissolv/;
    const negado = (alvo: string, ini: number) => /\b(nao|sem|nenhum[a]?)\b[^.;]{0,25}$/.test(semAcento(alvo.slice(Math.max(0, ini - 40), ini)));
    const procurar = (alvo: string, base: number, certeza: Certeza): (CampoLido & { valor: 'sim' }) | null => {
        for (const h of acharTodos(alvo, re)) {
            if (negado(alvo, h.ini)) continue;
            return { valor: 'sim', certeza, trecho: recorte(texto, base + h.ini, base + h.fim), fonte };
        }
        return null;
    };
    if (incid) {
        const s = procurar(incid.texto, incid.ini, 'certo');
        if (s) return s;
        return { valor: 'nao', certeza: 'certo', trecho: recorte(texto, incid.ini, Math.min(incid.fim, incid.ini + 250), 0), fonte };
    }
    return procurar(texto, 0, 'provavel') || { valor: 'nao', certeza: 'provavel', trecho: '', fonte };
}

/** Horário de término: o último horário do fim da ata, de preferência perto de "encerr"/"término". */
export function terminoDaAta(texto: string, fonte = 'ata'): CampoLido {
    // "Encerrados os trabalhos às 16 horas" (o último): vale em qualquer ponto da ata, porque depois dele vêm
    // a lista dos jurados e as assinaturas ("assinado eletronicamente ... às 18:26:15" não é o término).
    const explicito = /(encerrad[oa]s?|encerrou-se|encerrou|terminad[oa]s?|finalizad[oa]s?)\b[^.\n]{0,80}?\b(?:as|a)\s+([01]?\d|2[0-3])\s*(?:h|:|horas?)\s*([0-5]\d)?/g;
    const { n: nt, mapa } = indexado(texto);
    let ultimo: RegExpExecArray | null = null;
    let e: RegExpExecArray | null;
    while ((e = explicito.exec(nt))) {
        if (!/votac|instruc|debate|intervalo/.test(e[0])) ultimo = e;
    }
    if (ultimo) {
        return {
            valor: `${String(Number(ultimo[2])).padStart(2, '0')}h${ultimo[3] || '00'}`,
            certeza: 'certo',
            trecho: recorte(texto, mapa[ultimo.index], mapa[ultimo.index + ultimo[0].length] ?? texto.length, 80),
            fonte,
        };
    }
    const fecho = /(sala d[ao]s? sess|plenario|aos \d{1,2} dias do mes|nada mais havendo)[^\n]{0,200}?\b(?:as|a)\s+([01]?\d|2[0-3])\s*(?:h|:|horas?)\s*([0-5]\d)?/g;
    let ultFecho: RegExpExecArray | null = null;
    while ((e = fecho.exec(nt))) ultFecho = e;
    if (ultFecho) {
        return {
            valor: `${String(Number(ultFecho[2])).padStart(2, '0')}h${ultFecho[3] || '00'}`,
            certeza: 'certo',
            trecho: recorte(texto, mapa[ultFecho.index], mapa[ultFecho.index + ultFecho[0].length] ?? texto.length, 80),
            fonte,
        };
    }
    // Sem frase de encerramento: a cauda, antes das assinaturas ("assinado eletronicamente ... às 20:15:31").
    const assin = semAcento(texto).search(/(documento )?assinado eletronicamente/);
    const corpo = assin > 0 ? texto.slice(0, assin) : texto;
    const fimTexto = Math.max(0, corpo.length - 1200);
    const cauda = corpo.slice(fimTexto);
    const hora = /\b([01]?\d|2[0-3])\s*(?:h|:|horas?)\s*([0-5]\d)?\s*(?:min(?:utos)?)?\b/g;
    const achados: Array<{ ini: number; fim: number; h: number; mi: number }> = [];
    let m: RegExpExecArray | null;
    const nc = semAcento(cauda);
    while ((m = hora.exec(nc))) {
        // "art. 121" e números de página não são hora: exige h, ":" ou "horas".
        achados.push({ ini: m.index, fim: m.index + m[0].length, h: Number(m[1]), mi: m[2] ? Number(m[2]) : 0 });
    }
    if (!achados.length) return vazio(fonte);
    const perto = achados.filter((a) => /encerr|termin|finaliz|nada mais/.test(nc.slice(Math.max(0, a.ini - 160), a.ini)));
    const escolhido = (perto.length ? perto : achados)[(perto.length ? perto : achados).length - 1];
    return {
        valor: `${String(escolhido.h).padStart(2, '0')}h${String(escolhido.mi).padStart(2, '0')}`,
        certeza: perto.length ? 'certo' : 'provavel',
        trecho: recorte(texto, fimTexto + escolhido.ini, fimTexto + escolhido.fim, 80),
        fonte,
    };
}

export function lerAta(texto: string, fonte = 'ata'): AtaLida {
    const t = String(texto || '');
    return {
        promotor: promotorDaAta(t, fonte),
        pedidoMP: pedidoDoMP(t, fonte),
        dissolucao: dissolucaoNaAta(t, fonte),
        termino: terminoDaAta(t, fonte),
    };
}

// ---------------------------------------------------------------------------
// Sentença
// ---------------------------------------------------------------------------

export type Desfecho = 'condenacao' | 'parcial' | 'absolvicao' | 'desclassificacao' | '';

export interface SentencaLida {
    desfecho: CampoLido & { valor: Desfecho };
    qualificadoraAfastada: boolean;
}

/**
 * Desfecho no dispositivo ("Ante o exposto", "julgo", "condeno", "absolvo"). É o resultado geral da sessão,
 * mesmo com vários réus (decisão do Flavio, 08/12/2026): condenação e absolvição juntas = parcial.
 */
export function lerSentenca(texto: string, fonte = 'sentença'): SentencaLida {
    const t = String(texto || '');
    // Sentença do júri: "de acordo com a soberana decisão do Conselho de Sentença ... DECLARO CONDENADO".
    const disp = achar(t, /ante o exposto|isso posto|isto posto|diante do exposto|pelo exposto|em face do exposto|dispositivo|soberana decisao|(de acordo|em conformidade|conforme) com a decisao do (conselho|jur)|declaro (o reu |a re |os reus )?(condenad|absolvid)/);
    const ini = disp ? disp.ini : Math.floor(t.length * 0.5);
    const parte = t.slice(ini);
    const np = semAcento(parte);
    const nt = semAcento(t);
    const jProc = /julgo\s+procedente/.test(np);
    const jParc = /julgo\s+parcialmente\s+procedente|parcial\s+procedencia/.test(np);
    const jImproc = /julgo\s+improcedente/.test(np);
    const descl = /desclassific/.test(np) || /desclassific[^.;]{0,120}(jurados|conselho)|(jurados|conselho)[^.;]{0,120}desclassific/.test(nt);
    const conden = /\bcondeno\b|\bcondenar\b|condenacao\s+d[oa]\s+(reu|re|acusad)|declar(o|ou):?\s+(o reu |a re |os reus )?condenad|\bcondenad[oa]s?\s+(o|a|os|as)\s+(reu|re|acusad)/.test(np);
    const absolv = /\babsolvo\b|\babsolver\b|absolvid[oa]/.test(np);
    const qualificadoraAfastada = /(afastad|nao reconhec|negad|rejeitad|exclu|decotad)[^.;]{0,60}qualificadora|qualificadoras?[^.;]{0,80}(afastad|nao reconhecid|negad|rejeitad|exclu|decotad)/.test(nt);

    const jurDescl = /(jurados|conselho de sentenca)[^.;]{0,80}(desclassificar|desclassificou|desclassificaram|operaram a desclassificacao|operou a desclassificacao)|desclassificacao (operada|realizada) pelo (conselho|jur)|por forca da desclassificacao operada/.test(nt);
    let valor: Desfecho = '';
    if (jurDescl) valor = 'desclassificacao';
    else if (jParc || (conden && (absolv || qualificadoraAfastada))) valor = 'parcial';
    else if (descl && !conden) valor = 'desclassificacao';
    else if (jImproc || (absolv && !conden)) valor = 'absolvicao';
    else if (jProc || conden) valor = 'condenacao';
    else if (descl) valor = 'desclassificacao';

    const jd = jurDescl ? achar(t, /(jurados|conselho de sentenca)[^.;]{0,80}desclassific|desclassificacao (operada|realizada)/) : null;
    const chave = jd ? null : achar(parte, /julgo|condeno|absolvo|declaro\s+(o |a |os )?(reu|re|acusad|condenad|absolvid)|desclassific/);
    const ponto = jd ? jd.ini : ini + (chave ? chave.ini : 0);
    const explicito = jurDescl || jProc || jParc || jImproc || conden || absolv;
    return {
        desfecho: { valor, certeza: !valor ? 'conferir' : (explicito && disp ? 'certo' : 'provavel'), trecho: valor ? recorte(t, ponto, ponto + 1, 40) : '', fonte },
        qualificadoraAfastada,
    };
}

// ---------------------------------------------------------------------------
// Resultado (espécie da Jurimetria)
// ---------------------------------------------------------------------------

export const ESPECIES = {
    procedencia: 'PROCEDÊNCIA',
    parcialQualificadora: 'PARCIAL PROCEDÊNCIA (QUALIFICADORA)',
    parcialOutros: 'PARCIAL PROCEDÊNCIA (OUTROS)',
    parcialMP: 'PARCIAL PROCEDÊNCIA – MP',
    improcedencia: 'IMPROCEDÊNCIA',
    improcedenciaMP: 'IMPROCEDÊNCIA-MP',
    desclassificacao: 'DESCLASSIFICAÇÃO',
    desclassificacaoMP: 'DESCLASSIFICAÇÃO-MP',
    dissolucao: 'DISSOLUÇÃO',
} as const;

const menor = (a: Certeza, b: Certeza): Certeza => (a === 'conferir' || b === 'conferir' ? 'conferir' : a === 'provavel' || b === 'provavel' ? 'provavel' : 'certo');

/**
 * Espécie do resultado (definições do Flavio):
 * - PROCEDÊNCIA: o MP obteve tudo o que pediu;
 * - PARCIAL (QUALIFICADORA): o MP perdeu ponto sobre qualificadora;
 * - PARCIAL (OUTROS): perdeu ponto que não é qualificadora;
 * - PARCIAL – MP: parcial porque o próprio MP pediu parcial;
 * - IMPROCEDÊNCIA / IMPROCEDÊNCIA-MP: perdeu tudo / o próprio MP pediu absolvição;
 * - DESCLASSIFICAÇÃO / DESCLASSIFICAÇÃO-MP: pedida por outra parte / pelo MP;
 * - DISSOLUÇÃO: conselho dissolvido, sem julgamento na data.
 */
export function especieDoResultado(ata: AtaLida | null, sent: SentencaLida | null): CampoLido {
    if (ata?.dissolucao.valor === 'sim') {
        return { valor: ESPECIES.dissolucao, certeza: ata.dissolucao.certeza, trecho: ata.dissolucao.trecho, fonte: ata.dissolucao.fonte };
    }
    if (!sent || !sent.desfecho.valor) {
        return { ...vazio(sent?.desfecho.fonte || ''), trecho: sent?.desfecho.trecho || '' };
    }
    const pedido = ata?.pedidoMP.valor || '';
    const certezaPedido: Certeza = pedido ? ata!.pedidoMP.certeza : 'provavel';
    const base = (valor: string, certeza: Certeza, candidatos?: string[]): CampoLido => ({
        valor,
        certeza,
        trecho: [sent.desfecho.trecho, pedido ? ata!.pedidoMP.trecho : ''].filter(Boolean).join(' | ').slice(0, TRECHO_MAX * 2),
        fonte: [sent.desfecho.fonte, pedido ? ata!.pedidoMP.fonte : ''].filter(Boolean).join(' + '),
        ...(candidatos ? { candidatos } : {}),
    });
    const c = menor(sent.desfecho.certeza, certezaPedido);
    switch (sent.desfecho.valor) {
        case 'desclassificacao':
            if (pedido === 'desclassificacao') return base(ESPECIES.desclassificacaoMP, c);
            if (!pedido) return base(ESPECIES.desclassificacao, 'conferir', [ESPECIES.desclassificacao, ESPECIES.desclassificacaoMP]);
            return base(ESPECIES.desclassificacao, c);
        case 'absolvicao':
            if (pedido === 'absolvicao') return base(ESPECIES.improcedenciaMP, c);
            if (!pedido) return base(ESPECIES.improcedencia, 'conferir', [ESPECIES.improcedencia, ESPECIES.improcedenciaMP]);
            return base(ESPECIES.improcedencia, c);
        case 'parcial':
            if (pedido === 'parcial') return base(ESPECIES.parcialMP, c);
            if (sent.qualificadoraAfastada) return base(ESPECIES.parcialQualificadora, pedido ? c : 'provavel');
            return base(ESPECIES.parcialOutros, menor(c, 'provavel'), [ESPECIES.parcialOutros, ESPECIES.parcialQualificadora, ESPECIES.parcialMP]);
        case 'condenacao':
        default:
            // O MP pediu parcial e houve condenação: obteve o que pediu (parcial pelo MP).
            if (pedido === 'parcial') return base(ESPECIES.parcialMP, menor(c, 'provavel'), [ESPECIES.parcialMP, ESPECIES.procedencia]);
            return base(ESPECIES.procedencia, pedido ? c : 'provavel');
    }
}

// ---------------------------------------------------------------------------
// Tipo (matéria) pela denúncia
// ---------------------------------------------------------------------------

/** Pedaço da denúncia dentro de um PDF digitalizado longo (o inquérito vem junto). */
export function trechoDaDenuncia(texto: string, max = 30_000): string {
    const t = String(texto || '');
    const ini = achar(t, /\bdenuncia\b[^\n]{0,80}\n|oferece\s+denuncia|vem\s+oferecer|denunciad[oa]s?\s*:/);
    return ini ? t.slice(ini.ini, ini.ini + max) : t.slice(0, max);
}

export function tipoDaDenuncia(texto: string, regras: FechamentoRegras = FECHAMENTO_REGRAS_PADRAO, fonte = 'denúncia'): CampoLido {
    const t = String(texto || '');
    if (!t.trim()) return vazio(fonte);
    const hits: Array<{ sigla: string; ini: number; fim: number }> = [];
    for (const r of regras.tipos) {
        for (const p of r.padroes) {
            let re: RegExp;
            try { re = new RegExp(semAcento(p), 'i'); } catch { continue; }
            const h = achar(t, re);
            if (h) { hits.push({ sigla: r.sigla, ini: h.ini, fim: h.fim }); break; }
        }
    }
    const homicidio = achar(t, /homicidio|art\.?\s*121\b|121-a|matar\s+alguem|feminicidio/);
    if (!hits.length) {
        if (!homicidio) return { ...vazio(fonte), candidatos: [] };
        return { valor: regras.tipoPadrao, certeza: 'provavel', trecho: recorte(t, homicidio.ini, homicidio.fim), fonte };
    }
    const siglas = [...new Set(hits.map((h) => h.sigla))];
    const primeiro = hits[0];
    // Feminicídio em contexto doméstico é o esperado (F vence D sem dúvida).
    const conflito = siglas.filter((s) => !(primeiro.sigla === 'F' && s === 'D'));
    return {
        valor: primeiro.sigla,
        certeza: conflito.length > 1 ? 'conferir' : 'provavel',
        trecho: recorte(t, primeiro.ini, primeiro.fim),
        fonte,
        ...(conflito.length > 1 ? { candidatos: siglas } : {}),
    };
}

// ---------------------------------------------------------------------------
// Tudo junto: o que propor para um júri
// ---------------------------------------------------------------------------

export type SituacaoItem =
    | 'ok'              // leu a sessão realizada e os documentos
    | 'sem_sessao'      // não há sessão realizada para a data deste júri
    | 'redesignado'     // a última sessão foi redesignada/adiada
    | 'cancelado'       // a última sessão foi cancelada
    | 'pendente'        // a sessão ainda está só designada
    | 'sem_ata'         // sessão realizada, mas a ata ainda não foi juntada
    | 'ilegivel';       // documento sem texto (nem com OCR)

export interface PropostaJuri {
    situacao: SituacaoItem;
    campos: {
        realizacao: CampoLido;
        resultado: CampoLido;
        promotor: CampoLido;
        horario: CampoLido;
        tipo: CampoLido;
    };
    avisos: string[];
}

export interface TextosLidos {
    /** Texto da ata (ATAJURI) após a âncora; null = não achada; '' = sem texto. */
    ata: string | null;
    ataNome?: string;
    sentenca: string | null;
    sentencaNome?: string;
    denuncia: string | null;
    denunciaNome?: string;
    /** Evento onde a denúncia foi achada (1, ou o da primeira denúncia juntada). */
    denunciaEvento?: number;
    denunciaDigitalizada?: boolean;
}

/** Monta a proposta de um júri (data AAAA-MM-DD) a partir dos eventos e textos lidos. */
export function propostaDoJuri(
    dataJuri: string,
    eventos: EprocEvento[],
    textos: TextosLidos,
    regras: FechamentoRegras = FECHAMENTO_REGRAS_PADRAO
): PropostaJuri {
    const avisos: string[] = [];
    const sessao = sessaoDoJuri(eventos, dataJuri, regras);
    const fonteEv = (e: EprocEvento | null) => (e ? `Evento ${e.numero}` : '');
    const descreve = (e: EprocEvento) => `Evento ${e.numero} (${e.data.split('-').reverse().join('/')}): ${e.descricao}`.slice(0, TRECHO_MAX);

    const evDen = `Evento ${textos.denunciaEvento || 1}`;
    let tipo = textos.denuncia === null
        ? vazio(evDen)
        : tipoDaDenuncia(textos.denunciaDigitalizada ? trechoDaDenuncia(textos.denuncia) : textos.denuncia, regras, `${textos.denunciaNome || 'denúncia'} (${evDen})`);
    // Sem a denúncia (ou sem matéria nela): o relatório da sentença e a ata resumem a denúncia
    // ("ofereceu denúncia contra FULANO, dando-o como incurso nas sanções do art. 121-A ... (tentativa de feminicídio)").
    if (!tipo.valor) {
        for (const [txt, nome] of [[textos.sentenca, textos.sentencaNome || 'SENT'], [textos.ata, textos.ataNome || 'ATAJURI']] as Array<[string | null, string]>) {
            const ini = txt ? achar(txt, /ofereceu denuncia|denunciou|foi denunciad|denunciad[oa] como incurs|incurs[oa] nas sancoes|pronunciad[oa] como incurs|termo de votacao|quesitos:|primeira serie/) : null;
            if (!txt || !ini) continue;
            const t2 = tipoDaDenuncia(txt.slice(ini.ini, ini.ini + 3000), regras, `${nome} (resumo da denúncia)`);
            if (t2.valor) {
                tipo = { ...t2, certeza: 'provavel' };
                avisos.push(`Matéria lida do resumo da denúncia em ${nome}: confira.`);
                break;
            }
        }
    }
    if (textos.denuncia === null) avisos.push('Denúncia não encontrada nos eventos do processo.');
    else if (!textos.denuncia.trim()) avisos.push('Denúncia sem texto legível.');
    if (textos.denunciaDigitalizada && textos.denuncia) avisos.push('Denúncia lida do processo digitalizado (PROCJUDIC): confira o tipo.');

    const campos = (realizacao: CampoLido, rest: Partial<PropostaJuri['campos']> = {}): PropostaJuri['campos'] => ({
        realizacao, resultado: vazio(), promotor: vazio(), horario: vazio(), tipo, ...rest,
    });

    const realizada = sessao.ancora;
    if (!realizada) {
        const ev = sessao.ultimo;
        const trecho = ev ? descreve(ev) : '';
        // A situação só vale se o evento é desta data ou posterior (adiamento da sessão do mês).
        const recente = ev && (!dataJuri || !ev.data || diasEntre(dataJuri, ev.data) >= -60);
        if (ev && recente && sessao.situacao === 'redesignada') {
            return { situacao: 'redesignado', campos: campos({ valor: 'redesignado', certeza: 'provavel', trecho, fonte: fonteEv(ev) }), avisos };
        }
        if (ev && recente && sessao.situacao === 'cancelada') {
            return { situacao: 'cancelado', campos: campos({ valor: 'cancelado', certeza: 'provavel', trecho, fonte: fonteEv(ev) }), avisos };
        }
        if (ev && recente && sessao.situacao === 'designada') {
            return { situacao: 'pendente', campos: campos({ valor: 'pendente', certeza: 'provavel', trecho, fonte: fonteEv(ev) }), avisos };
        }
        avisos.push(ev && sessao.situacao === 'realizada'
            ? `A sessão realizada mais recente (${descreve(ev)}) não é da data deste júri.`
            : 'Nenhum evento de sessão do júri para a data deste júri.');
        return { situacao: 'sem_sessao', campos: campos(vazio()), avisos };
    }
    if (sessao.seguinte) avisos.push(`Há sessão posterior no processo (${descreve(sessao.seguinte)}); os documentos foram lidos só até ela.`);

    const realizacao: CampoLido = {
        valor: 'realizado', certeza: 'certo',
        trecho: descreve(realizada),
        fonte: fonteEv(realizada),
    };
    if (textos.ata === null) {
        avisos.push('Ata do júri (ATAJURI) ainda não juntada após a sessão.');
        const sent = textos.sentenca ? lerSentenca(textos.sentenca, textos.sentencaNome) : null;
        return { situacao: 'sem_ata', campos: campos(realizacao, { resultado: especieDoResultado(null, sent) }), avisos };
    }
    if (!textos.ata.trim()) {
        avisos.push('Ata do júri sem texto legível (nem com OCR).');
        return { situacao: 'ilegivel', campos: campos(realizacao), avisos };
    }
    const ata = lerAta(textos.ata, textos.ataNome || 'ATAJURI');
    let sent: SentencaLida | null = null;
    if (textos.sentenca === null) {
        if (ata.dissolucao.valor !== 'sim') avisos.push('Sentença (SENT) não encontrada após a sessão.');
    } else if (!textos.sentenca.trim()) {
        avisos.push('Sentença sem texto legível.');
    } else {
        sent = lerSentenca(textos.sentenca, textos.sentencaNome || 'SENT');
    }
    // Sem desfecho na sentença: a ata transcreve o que foi publicado ("publicou a sentença ... DECLAROU: CONDENADO").
    if (!sent?.desfecho.valor && ata.dissolucao.valor !== 'sim') {
        const pub = achar(textos.ata, /publicou a sentenca|declarou:?\s|leu a sentenca|sentenca (foi )?(lida|publicada)/);
        if (pub) {
            const daAta = lerSentenca(textos.ata.slice(pub.ini), textos.ataNome || 'ATAJURI');
            if (daAta.desfecho.valor) {
                sent = { ...daAta, desfecho: { ...daAta.desfecho, certeza: daAta.desfecho.certeza === 'certo' ? 'provavel' : daAta.desfecho.certeza } };
                avisos.push('Resultado lido da ata (a sentença não trouxe o dispositivo): confira.');
            }
        }
    }
    // Nada da ata casou: quase sempre o texto lido não é a ata (visualizador, outra peça). O começo ajuda a ver.
    if (!ata.promotor.valor && !ata.termino.valor && !ata.pedidoMP.valor && ata.dissolucao.valor !== 'sim') {
        const comeco = textos.ata.replace(/\s+/g, ' ').trim().slice(0, 160);
        avisos.push(`O texto lido de ${textos.ataNome || 'ATAJURI'} (${textos.ata.trim().length} caracteres) não tem pregão, debates nem encerramento: confira se é a ata. Começo: "${comeco}"`);
    }
    if (!ata.promotor.valor) avisos.push('Promotor(a) não encontrado(a) no item 4 da ata.');
    if (!ata.termino.valor) avisos.push('Horário de término não encontrado no fim da ata.');
    if (!ata.pedidoMP.valor && ata.dissolucao.valor !== 'sim') avisos.push('Pedido do MP nos debates não identificado.');

    return {
        situacao: 'ok',
        campos: campos(realizacao, {
            resultado: especieDoResultado(ata, sent),
            promotor: ata.promotor,
            horario: ata.termino,
        }),
        avisos,
    };
}
