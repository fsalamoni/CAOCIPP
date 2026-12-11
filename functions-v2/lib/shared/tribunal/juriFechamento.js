"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.ESPECIES = exports.FECHAMENTO_REGRAS_PADRAO = exports.TRECHO_MAX = void 0;
exports.semAcento = semAcento;
exports.recorte = recorte;
exports.situacaoDoTexto = situacaoDoTexto;
exports.sessaoDoJuri = sessaoDoJuri;
exports.documentosDoJulgamento = documentosDoJulgamento;
exports.documentoDoTipo = documentoDoTipo;
exports.documentosApos = documentosApos;
exports.documentoDaDenuncia = documentoDaDenuncia;
exports.diasEntre = diasEntre;
exports.itemDaAta = itemDaAta;
exports.promotorDaAta = promotorDaAta;
exports.pedidoDoMP = pedidoDoMP;
exports.dissolucaoNaAta = dissolucaoNaAta;
exports.terminoDaAta = terminoDaAta;
exports.lerAta = lerAta;
exports.lerSentenca = lerSentenca;
exports.especieDoResultado = especieDoResultado;
exports.trechoDaDenuncia = trechoDaDenuncia;
exports.tipoDaDenuncia = tipoDaDenuncia;
exports.propostaDoJuri = propostaDoJuri;
exports.TRECHO_MAX = 400;
exports.FECHAMENTO_REGRAS_PADRAO = {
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
function semAcento(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
/** Texto normalizado e mapa de posições para o original. */
function indexado(texto) {
    let n = '';
    const mapa = [];
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        for (const ch of c) {
            n += ch;
            mapa.push(i);
        }
    }
    mapa.push(texto.length);
    return { n, mapa };
}
/** Recorta um trecho do original em volta de [ini, fim), até TRECHO_MAX caracteres. */
function recorte(texto, ini, fim, folga = 120) {
    const a = Math.max(0, ini - folga);
    const b = Math.min(texto.length, Math.max(fim + folga, a + 1));
    let t = texto.slice(a, Math.min(b, a + exports.TRECHO_MAX)).replace(/\s+/g, ' ').trim();
    if (a > 0)
        t = `…${t}`;
    if (b < texto.length)
        t = `${t}…`;
    return t;
}
/** Busca sem acento/caixa; devolve a posição no ORIGINAL. */
function achar(texto, re, desde = 0) {
    var _a;
    const { n, mapa } = indexado(texto);
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    g.lastIndex = Math.max(0, mapa.findIndex((p) => p >= desde));
    const m = g.exec(n);
    if (!m)
        return null;
    return { ini: mapa[m.index], fim: (_a = mapa[m.index + m[0].length]) !== null && _a !== void 0 ? _a : texto.length, m };
}
function acharTodos(texto, re) {
    var _a;
    const { n, mapa } = indexado(texto);
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    const out = [];
    let m;
    while ((m = g.exec(n))) {
        out.push({ ini: mapa[m.index], fim: (_a = mapa[m.index + m[0].length]) !== null && _a !== void 0 ? _a : texto.length });
        if (m[0].length === 0)
            g.lastIndex += 1;
    }
    return out;
}
const vazio = (fonte = '') => ({ valor: '', certeza: 'conferir', trecho: '', fonte });
/** Situação de um evento de sessão pela descrição ("...realizada", "...redesignada"). */
function situacaoDoTexto(desc) {
    const d = semAcento(desc);
    // "não realizada" é sessão que não aconteceu: vale como adiamento.
    if (/\b(nao|sem ser)\s+realizad[ao]\b/.test(d))
        return 'redesignada';
    if (/\brealizad[ao]\b/.test(d))
        return 'realizada';
    if (/\b(redesignad[ao]|adiad[ao]|remarcad[ao])\b/.test(d))
        return 'redesignada';
    if (/\b(cancelad[ao]|retirad[ao] de pauta|sem efeito)\b/.test(d))
        return 'cancelada';
    if (/\b(designad[ao]|agendad[ao]|marcad[ao])\b/.test(d))
        return 'designada';
    return null;
}
/**
 * A sessão deste júri. Âncora = o "realizada" mais recente cuja data fica entre
 * um dia antes e `toleranciaDias` depois da data do júri (o eproc registra o
 * evento no dia ou logo depois). Sem data no júri, vale o "realizada" mais
 * recente. Sem âncora, vale a situação do evento de sessão mais recente.
 */
function sessaoDoJuri(eventos, dataJuri, regras = exports.FECHAMENTO_REGRAS_PADRAO) {
    const alvo = semAcento(regras.eventoSessao).trim();
    const daSessao = eventos
        .filter((e) => semAcento(e.descricao).includes(alvo) && situacaoDoTexto(e.descricao))
        .sort((a, b) => b.numero - a.numero);
    const ultimo = daSessao[0] || null;
    const casa = (e) => !dataJuri || (!!e.data && diasEntre(dataJuri, e.data) >= -1 && diasEntre(dataJuri, e.data) <= regras.toleranciaDias);
    const ancora = daSessao.find((e) => situacaoDoTexto(e.descricao) === 'realizada' && casa(e)) || null;
    if (ancora) {
        const depois = daSessao.filter((e) => e.numero > ancora.numero);
        return { situacao: 'realizada', ancora, ultimo, seguinte: depois.length ? depois[depois.length - 1] : null };
    }
    return { situacao: ultimo ? situacaoDoTexto(ultimo.descricao) : 'nenhuma', ancora: null, ultimo, seguinte: null };
}
/** Documentos do julgamento: SENT e ATAJURI entre a âncora e a sessão seguinte (mais recentes primeiro). */
function documentosDoJulgamento(eventos, sessao, regras = exports.FECHAMENTO_REGRAS_PADRAO) {
    if (!sessao.ancora)
        return { ata: null, atas: [], sentenca: null };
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
function documentoDoTipo(nome, prefixos) {
    const n = semAcento(nome).replace(/[^a-z0-9]/g, '');
    return prefixos.some((p) => new RegExp(`^${semAcento(p).replace(/[^a-z0-9]/g, '')}\\d*$`).test(n));
}
/** Documentos do tipo nos eventos de número >= `desde` (mais recentes primeiro). */
function documentosApos(eventos, desde, prefixos) {
    return eventos
        .filter((e) => e.numero >= desde)
        .sort((a, b) => b.numero - a.numero)
        .flatMap((e) => e.documentos.filter((d) => documentoDoTipo(d.nome, prefixos)).map((d) => (Object.assign(Object.assign({}, d), { evento: e.numero }))));
}
/** Documento da denúncia no Evento 1: DENUNCIA/DEN antes do digitalizado (PROCJUDIC). */
function documentoDaDenuncia(eventos, regras = exports.FECHAMENTO_REGRAS_PADRAO) {
    // Do evento mais antigo para o mais novo: o Evento 1 primeiro; depois, a primeira denúncia juntada.
    const ordem = [...eventos].sort((a, b) => a.numero - b.numero);
    for (const ev of ordem) {
        const den = ev.documentos.find((d) => documentoDoTipo(d.nome, regras.docDenuncia));
        if (den)
            return { doc: Object.assign(Object.assign({}, den), { evento: ev.numero }), digitalizado: false };
    }
    const ev1 = ordem.find((e) => e.numero === 1);
    const dig = ev1 === null || ev1 === void 0 ? void 0 : ev1.documentos.find((d) => documentoDoTipo(d.nome, regras.docDigitalizado));
    return dig ? { doc: Object.assign(Object.assign({}, dig), { evento: 1 }), digitalizado: true } : null;
}
/** Diferença em dias entre duas datas AAAA-MM-DD (b - a). */
function diasEntre(a, b) {
    const ta = Date.parse(`${a}T00:00:00Z`);
    const tb = Date.parse(`${b}T00:00:00Z`);
    return Number.isFinite(ta) && Number.isFinite(tb) ? Math.round((tb - ta) / 86400000) : NaN;
}
/** Item numerado da ata pelo título ("4. PREGÃO...", "8 - DEBATES"); texto até o próximo item. */
function itemDaAta(texto, titulo) {
    const cab = /(^|\n)\s*(\d{1,2})\s*[.\-–)]\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n]{2,120}/g;
    const itens = [];
    let m;
    while ((m = cab.exec(texto)))
        itens.push({ ini: m.index + m[1].length, titulo: m[0] });
    for (let i = 0; i < itens.length; i++) {
        if (!titulo.test(semAcento(itens[i].titulo)))
            continue;
        const fim = i + 1 < itens.length ? itens[i + 1].ini : texto.length;
        return { ini: itens[i].ini, fim, texto: texto.slice(itens[i].ini, fim) };
    }
    return null;
}
function nomeProprio(s) {
    const minusc = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
    return s.trim().replace(/\s+/g, ' ').split(' ')
        .map((p, i) => (i > 0 && minusc.has(p.toLowerCase()) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
        .join(' ');
}
const NOME = "([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'.-]+(?:\\s+(?:de|da|do|das|dos|e|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'.-]+)){1,8})";
/** Promotor(a) que atuou: item 4 ("compareceram: o Promotor de Justiça FULANO"). */
function promotorDaAta(texto, fonte = 'ata') {
    const item = itemDaAta(texto, /pregao|compareceram/);
    // Palavra-chave em minúsculas ou MAIÚSCULAS; o nome precisa começar com maiúscula.
    const cargo = '(?:Promotora?|PROMOTORA?|Procuradora?|PROCURADORA?)(?:\\(a\\))?\\s+(?:de|DE)\\s+(?:Justi[çc]a|JUSTI[ÇC]A)';
    const trat = '(?:Dr\\.?\\s*\\((?:a|ª)\\)\\.?|DR\\.?\\s*\\((?:A|ª)\\)\\.?|Dra\\.?|DRA\\.?|Dr\\.?|DR\\.?|Doutora?|DOUTORA?)';
    // Do cargo ao nome só espaço da MESMA linha (na linha de baixo costuma vir outra pessoa, como o defensor).
    const depois = new RegExp(`${cargo}(?:[^\\S\\n]+(?:[Ss]ubstitut[oa]|SUBSTITUT[OA]|[Dd]esignad[oa]|DESIGNAD[OA]))?[^\\S\\n]*[,:–-]?[^\\S\\n]*(?:${trat})?[^\\S\\n]*${NOME}`);
    // Nome antes do cargo: "compareceram: Dr. Guilherme Vicari, Promotor de Justiça" (ata do TJRS) e a assinatura.
    const antes = new RegExp(`${trat}[^\\S\\n]*${NOME}[^\\S\\n]*,[^\\S\\n]*${cargo}`);
    const tentar = (alvo, base, certeza) => {
        const achados = [antes, depois].map((re) => re.exec(alvo)).filter((m) => !!m);
        for (const m of achados.sort((a, b) => a.index - b.index)) {
            // O nome termina antes de vírgula, "e o(a) Defensor", "OAB" etc.
            const nome = (m[1] || '').replace(/\s+/g, ' ').replace(/\s+(e|de|da|do|das|dos)$/i, '').replace(/\s+(e\s+)?(o|a)\s*$/i, '');
            if (nome.split(' ').length < 2)
                continue;
            return { valor: nomeProprio(nome), certeza, trecho: recorte(texto, base + m.index, base + m.index + m[0].length), fonte };
        }
        return null;
    };
    if (item) {
        const c = tentar(item.texto, item.ini, 'certo');
        if (c)
            return c;
    }
    // Título do item quebrado em linhas no PDF: vale o trecho logo depois de "compareceram".
    const comp = achar(texto, /compareceram|presentes/);
    if (comp) {
        const c = tentar(texto.slice(comp.ini, comp.ini + 600), comp.ini, 'certo');
        if (c)
            return c;
    }
    const geral = tentar(texto, 0, 'provavel');
    return geral || vazio(fonte);
}
/** O que o MP pediu nos debates (item "DEBATES" → "MINISTÉRIO PÚBLICO"). */
function pedidoDoMP(texto, fonte = 'ata') {
    const debates = itemDaAta(texto, /debates/);
    const base = debates ? debates.ini : 0;
    const alvo = debates ? debates.texto : texto;
    const mp = achar(alvo, /minist[ée]rio p[úu]blico|acusa[çc][ãa]o/);
    if (!mp)
        return Object.assign(Object.assign({}, vazio(fonte)), { valor: '' });
    // Até a vez da defesa (o pedido da defesa não interessa). "dificultou a defesa da vítima" não é a vez da defesa.
    const defesa = achar(alvo, /finda a acusa|(usou|fez uso|com) (da |a )?palavra,? (a |o )?(defesa|defensor)|(palavra|vez) (a|à|ao) (defesa|defensor)|\n\s*defesa\b|defesa (do|da|dos|das) (acusad|re[ue]s?\b)|\bdefensor/, mp.fim);
    const fimMP = defesa ? defesa.ini : Math.min(alvo.length, mp.fim + 1500);
    const parte = alvo.slice(mp.ini, fimMP);
    const nparte = semAcento(parte);
    const tem = (re) => re.test(nparte);
    const absolv = tem(/absolvi[çc][ãa]o|absolver|absolvid[oa]/);
    const descl = tem(/desclassifica/);
    const conden = tem(/condena[çc][ãa]o|condenar|condenad[oa]/);
    const afastaQualif = tem(/(afastament|exclus|decote|sem a|retirad)[^.;]{0,30}qualificadora|qualificadora[^.;]{0,40}(afastad|exclu|decotad|retirad)/);
    let valor = '';
    if (descl && !conden)
        valor = 'desclassificacao';
    else if (absolv && !conden)
        valor = 'absolvicao';
    else if (conden && (absolv || afastaQualif || descl))
        valor = 'parcial';
    else if (conden)
        valor = 'condenacao';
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
function dissolucaoNaAta(texto, fonte = 'ata') {
    const incid = itemDaAta(texto, /incidentes?/);
    const re = /dissol(vid[oa]|u[çc][ãa]o|ver|veu|vo)[^.;]{0,80}conselho de senten[çc]a|conselho de senten[çc]a[^.;]{0,80}dissolv/;
    const negado = (alvo, ini) => /\b(nao|sem|nenhum[a]?)\b[^.;]{0,25}$/.test(semAcento(alvo.slice(Math.max(0, ini - 40), ini)));
    const procurar = (alvo, base, certeza) => {
        for (const h of acharTodos(alvo, re)) {
            if (negado(alvo, h.ini))
                continue;
            return { valor: 'sim', certeza, trecho: recorte(texto, base + h.ini, base + h.fim), fonte };
        }
        return null;
    };
    if (incid) {
        const s = procurar(incid.texto, incid.ini, 'certo');
        if (s)
            return s;
        return { valor: 'nao', certeza: 'certo', trecho: recorte(texto, incid.ini, Math.min(incid.fim, incid.ini + 250), 0), fonte };
    }
    return procurar(texto, 0, 'provavel') || { valor: 'nao', certeza: 'provavel', trecho: '', fonte };
}
/** Horário de término: o último horário do fim da ata, de preferência perto de "encerr"/"término". */
function terminoDaAta(texto, fonte = 'ata') {
    var _a, _b;
    // "Encerrados os trabalhos às 16 horas" (o último): vale em qualquer ponto da ata, porque depois dele vêm
    // a lista dos jurados e as assinaturas ("assinado eletronicamente ... às 18:26:15" não é o término).
    const explicito = /(encerrad[oa]s?|encerrou-se|encerrou|terminad[oa]s?|finalizad[oa]s?)\b[^.\n]{0,80}?\b(?:as|a)\s+([01]?\d|2[0-3])\s*(?:h|:|horas?)\s*([0-5]\d)?/g;
    const { n: nt, mapa } = indexado(texto);
    let ultimo = null;
    let e;
    while ((e = explicito.exec(nt))) {
        if (!/votac|instruc|debate|intervalo/.test(e[0]))
            ultimo = e;
    }
    if (ultimo) {
        return {
            valor: `${String(Number(ultimo[2])).padStart(2, '0')}h${ultimo[3] || '00'}`,
            certeza: 'certo',
            trecho: recorte(texto, mapa[ultimo.index], (_a = mapa[ultimo.index + ultimo[0].length]) !== null && _a !== void 0 ? _a : texto.length, 80),
            fonte,
        };
    }
    const fecho = /(sala d[ao]s? sess|plenario|aos \d{1,2} dias do mes|nada mais havendo)[^\n]{0,200}?\b(?:as|a)\s+([01]?\d|2[0-3])\s*(?:h|:|horas?)\s*([0-5]\d)?/g;
    let ultFecho = null;
    while ((e = fecho.exec(nt)))
        ultFecho = e;
    if (ultFecho) {
        return {
            valor: `${String(Number(ultFecho[2])).padStart(2, '0')}h${ultFecho[3] || '00'}`,
            certeza: 'certo',
            trecho: recorte(texto, mapa[ultFecho.index], (_b = mapa[ultFecho.index + ultFecho[0].length]) !== null && _b !== void 0 ? _b : texto.length, 80),
            fonte,
        };
    }
    // Sem frase de encerramento: a cauda, antes das assinaturas ("assinado eletronicamente ... às 20:15:31").
    const assin = semAcento(texto).search(/(documento )?assinado eletronicamente/);
    const corpo = assin > 0 ? texto.slice(0, assin) : texto;
    const fimTexto = Math.max(0, corpo.length - 1200);
    const cauda = corpo.slice(fimTexto);
    const hora = /\b([01]?\d|2[0-3])\s*(?:h|:|horas?)\s*([0-5]\d)?\s*(?:min(?:utos)?)?\b/g;
    const achados = [];
    let m;
    const nc = semAcento(cauda);
    while ((m = hora.exec(nc))) {
        // "art. 121" e números de página não são hora: exige h, ":" ou "horas".
        achados.push({ ini: m.index, fim: m.index + m[0].length, h: Number(m[1]), mi: m[2] ? Number(m[2]) : 0 });
    }
    if (!achados.length)
        return vazio(fonte);
    const perto = achados.filter((a) => /encerr|termin|finaliz|nada mais/.test(nc.slice(Math.max(0, a.ini - 160), a.ini)));
    const escolhido = (perto.length ? perto : achados)[(perto.length ? perto : achados).length - 1];
    return {
        valor: `${String(escolhido.h).padStart(2, '0')}h${String(escolhido.mi).padStart(2, '0')}`,
        certeza: perto.length ? 'certo' : 'provavel',
        trecho: recorte(texto, fimTexto + escolhido.ini, fimTexto + escolhido.fim, 80),
        fonte,
    };
}
function lerAta(texto, fonte = 'ata') {
    const t = String(texto || '');
    return {
        promotor: promotorDaAta(t, fonte),
        pedidoMP: pedidoDoMP(t, fonte),
        dissolucao: dissolucaoNaAta(t, fonte),
        termino: terminoDaAta(t, fonte),
    };
}
/**
 * Desfecho no dispositivo ("Ante o exposto", "julgo", "condeno", "absolvo"). É o resultado geral da sessão,
 * mesmo com vários réus (decisão do Flavio, 08/12/2026): condenação e absolvição juntas = parcial.
 */
function lerSentenca(texto, fonte = 'sentença') {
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
    let valor = '';
    if (jurDescl)
        valor = 'desclassificacao';
    else if (jParc || (conden && (absolv || qualificadoraAfastada)))
        valor = 'parcial';
    else if (descl && !conden)
        valor = 'desclassificacao';
    else if (jImproc || (absolv && !conden))
        valor = 'absolvicao';
    else if (jProc || conden)
        valor = 'condenacao';
    else if (descl)
        valor = 'desclassificacao';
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
exports.ESPECIES = {
    procedencia: 'PROCEDÊNCIA',
    parcialQualificadora: 'PARCIAL PROCEDÊNCIA (QUALIFICADORA)',
    parcialOutros: 'PARCIAL PROCEDÊNCIA (OUTROS)',
    parcialMP: 'PARCIAL PROCEDÊNCIA – MP',
    improcedencia: 'IMPROCEDÊNCIA',
    improcedenciaMP: 'IMPROCEDÊNCIA-MP',
    desclassificacao: 'DESCLASSIFICAÇÃO',
    desclassificacaoMP: 'DESCLASSIFICAÇÃO-MP',
    dissolucao: 'DISSOLUÇÃO',
};
const menor = (a, b) => (a === 'conferir' || b === 'conferir' ? 'conferir' : a === 'provavel' || b === 'provavel' ? 'provavel' : 'certo');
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
function especieDoResultado(ata, sent) {
    if ((ata === null || ata === void 0 ? void 0 : ata.dissolucao.valor) === 'sim') {
        return { valor: exports.ESPECIES.dissolucao, certeza: ata.dissolucao.certeza, trecho: ata.dissolucao.trecho, fonte: ata.dissolucao.fonte };
    }
    if (!sent || !sent.desfecho.valor) {
        return Object.assign(Object.assign({}, vazio((sent === null || sent === void 0 ? void 0 : sent.desfecho.fonte) || '')), { trecho: (sent === null || sent === void 0 ? void 0 : sent.desfecho.trecho) || '' });
    }
    const pedido = (ata === null || ata === void 0 ? void 0 : ata.pedidoMP.valor) || '';
    const certezaPedido = pedido ? ata.pedidoMP.certeza : 'provavel';
    const base = (valor, certeza, candidatos) => (Object.assign({ valor,
        certeza, trecho: [sent.desfecho.trecho, pedido ? ata.pedidoMP.trecho : ''].filter(Boolean).join(' | ').slice(0, exports.TRECHO_MAX * 2), fonte: [sent.desfecho.fonte, pedido ? ata.pedidoMP.fonte : ''].filter(Boolean).join(' + ') }, (candidatos ? { candidatos } : {})));
    const c = menor(sent.desfecho.certeza, certezaPedido);
    switch (sent.desfecho.valor) {
        case 'desclassificacao':
            if (pedido === 'desclassificacao')
                return base(exports.ESPECIES.desclassificacaoMP, c);
            if (!pedido)
                return base(exports.ESPECIES.desclassificacao, 'conferir', [exports.ESPECIES.desclassificacao, exports.ESPECIES.desclassificacaoMP]);
            return base(exports.ESPECIES.desclassificacao, c);
        case 'absolvicao':
            if (pedido === 'absolvicao')
                return base(exports.ESPECIES.improcedenciaMP, c);
            if (!pedido)
                return base(exports.ESPECIES.improcedencia, 'conferir', [exports.ESPECIES.improcedencia, exports.ESPECIES.improcedenciaMP]);
            return base(exports.ESPECIES.improcedencia, c);
        case 'parcial':
            if (pedido === 'parcial')
                return base(exports.ESPECIES.parcialMP, c);
            if (sent.qualificadoraAfastada)
                return base(exports.ESPECIES.parcialQualificadora, pedido ? c : 'provavel');
            return base(exports.ESPECIES.parcialOutros, menor(c, 'provavel'), [exports.ESPECIES.parcialOutros, exports.ESPECIES.parcialQualificadora, exports.ESPECIES.parcialMP]);
        case 'condenacao':
        default:
            // O MP pediu parcial e houve condenação: obteve o que pediu (parcial pelo MP).
            if (pedido === 'parcial')
                return base(exports.ESPECIES.parcialMP, menor(c, 'provavel'), [exports.ESPECIES.parcialMP, exports.ESPECIES.procedencia]);
            return base(exports.ESPECIES.procedencia, pedido ? c : 'provavel');
    }
}
// ---------------------------------------------------------------------------
// Tipo (matéria) pela denúncia
// ---------------------------------------------------------------------------
/** Pedaço da denúncia dentro de um PDF digitalizado longo (o inquérito vem junto). */
function trechoDaDenuncia(texto, max = 30000) {
    const t = String(texto || '');
    const ini = achar(t, /\bdenuncia\b[^\n]{0,80}\n|oferece\s+denuncia|vem\s+oferecer|denunciad[oa]s?\s*:/);
    return ini ? t.slice(ini.ini, ini.ini + max) : t.slice(0, max);
}
function tipoDaDenuncia(texto, regras = exports.FECHAMENTO_REGRAS_PADRAO, fonte = 'denúncia') {
    const t = String(texto || '');
    if (!t.trim())
        return vazio(fonte);
    const hits = [];
    for (const r of regras.tipos) {
        for (const p of r.padroes) {
            let re;
            try {
                re = new RegExp(semAcento(p), 'i');
            }
            catch (_a) {
                continue;
            }
            const h = achar(t, re);
            if (h) {
                hits.push({ sigla: r.sigla, ini: h.ini, fim: h.fim });
                break;
            }
        }
    }
    const homicidio = achar(t, /homicidio|art\.?\s*121\b|121-a|matar\s+alguem|feminicidio/);
    if (!hits.length) {
        if (!homicidio)
            return Object.assign(Object.assign({}, vazio(fonte)), { candidatos: [] });
        return { valor: regras.tipoPadrao, certeza: 'provavel', trecho: recorte(t, homicidio.ini, homicidio.fim), fonte };
    }
    const siglas = [...new Set(hits.map((h) => h.sigla))];
    const primeiro = hits[0];
    // Feminicídio em contexto doméstico é o esperado (F vence D sem dúvida).
    const conflito = siglas.filter((s) => !(primeiro.sigla === 'F' && s === 'D'));
    return Object.assign({ valor: primeiro.sigla, certeza: conflito.length > 1 ? 'conferir' : 'provavel', trecho: recorte(t, primeiro.ini, primeiro.fim), fonte }, (conflito.length > 1 ? { candidatos: siglas } : {}));
}
/** Monta a proposta de um júri (data AAAA-MM-DD) a partir dos eventos e textos lidos. */
function propostaDoJuri(dataJuri, eventos, textos, regras = exports.FECHAMENTO_REGRAS_PADRAO) {
    const avisos = [];
    const sessao = sessaoDoJuri(eventos, dataJuri, regras);
    const fonteEv = (e) => (e ? `Evento ${e.numero}` : '');
    const descreve = (e) => `Evento ${e.numero} (${e.data.split('-').reverse().join('/')}): ${e.descricao}`.slice(0, exports.TRECHO_MAX);
    const evDen = `Evento ${textos.denunciaEvento || 1}`;
    let tipo = textos.denuncia === null
        ? vazio(evDen)
        : tipoDaDenuncia(textos.denunciaDigitalizada ? trechoDaDenuncia(textos.denuncia) : textos.denuncia, regras, `${textos.denunciaNome || 'denúncia'} (${evDen})`);
    // Sem a denúncia (ou sem matéria nela): o relatório da sentença e a ata resumem a denúncia
    // ("ofereceu denúncia contra FULANO, dando-o como incurso nas sanções do art. 121-A ... (tentativa de feminicídio)").
    if (!tipo.valor) {
        for (const [txt, nome] of [[textos.sentenca, textos.sentencaNome || 'SENT'], [textos.ata, textos.ataNome || 'ATAJURI']]) {
            const ini = txt ? achar(txt, /ofereceu denuncia|denunciou|foi denunciad|denunciad[oa] como incurs|incurs[oa] nas sancoes|pronunciad[oa] como incurs|termo de votacao|quesitos:|primeira serie/) : null;
            if (!txt || !ini)
                continue;
            const t2 = tipoDaDenuncia(txt.slice(ini.ini, ini.ini + 3000), regras, `${nome} (resumo da denúncia)`);
            if (t2.valor) {
                tipo = Object.assign(Object.assign({}, t2), { certeza: 'provavel' });
                avisos.push(`Matéria lida do resumo da denúncia em ${nome}: confira.`);
                break;
            }
        }
    }
    if (textos.denuncia === null)
        avisos.push('Denúncia não encontrada nos eventos do processo.');
    else if (!textos.denuncia.trim())
        avisos.push('Denúncia sem texto legível.');
    if (textos.denunciaDigitalizada && textos.denuncia)
        avisos.push('Denúncia lida do processo digitalizado (PROCJUDIC): confira o tipo.');
    const campos = (realizacao, rest = {}) => (Object.assign({ realizacao, resultado: vazio(), promotor: vazio(), horario: vazio(), tipo }, rest));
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
    if (sessao.seguinte)
        avisos.push(`Há sessão posterior no processo (${descreve(sessao.seguinte)}); os documentos foram lidos só até ela.`);
    const realizacao = {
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
    let sent = null;
    if (textos.sentenca === null) {
        if (ata.dissolucao.valor !== 'sim')
            avisos.push('Sentença (SENT) não encontrada após a sessão.');
    }
    else if (!textos.sentenca.trim()) {
        avisos.push('Sentença sem texto legível.');
    }
    else {
        sent = lerSentenca(textos.sentenca, textos.sentencaNome || 'SENT');
    }
    // Sem desfecho na sentença: a ata transcreve o que foi publicado ("publicou a sentença ... DECLAROU: CONDENADO").
    if (!(sent === null || sent === void 0 ? void 0 : sent.desfecho.valor) && ata.dissolucao.valor !== 'sim') {
        const pub = achar(textos.ata, /publicou a sentenca|declarou:?\s|leu a sentenca|sentenca (foi )?(lida|publicada)/);
        if (pub) {
            const daAta = lerSentenca(textos.ata.slice(pub.ini), textos.ataNome || 'ATAJURI');
            if (daAta.desfecho.valor) {
                sent = Object.assign(Object.assign({}, daAta), { desfecho: Object.assign(Object.assign({}, daAta.desfecho), { certeza: daAta.desfecho.certeza === 'certo' ? 'provavel' : daAta.desfecho.certeza }) });
                avisos.push('Resultado lido da ata (a sentença não trouxe o dispositivo): confira.');
            }
        }
    }
    // Nada da ata casou: quase sempre o texto lido não é a ata (visualizador, outra peça). O começo ajuda a ver.
    if (!ata.promotor.valor && !ata.termino.valor && !ata.pedidoMP.valor && ata.dissolucao.valor !== 'sim') {
        const comeco = textos.ata.replace(/\s+/g, ' ').trim().slice(0, 160);
        avisos.push(`O texto lido de ${textos.ataNome || 'ATAJURI'} (${textos.ata.trim().length} caracteres) não tem pregão, debates nem encerramento: confira se é a ata. Começo: "${comeco}"`);
    }
    if (!ata.promotor.valor)
        avisos.push('Promotor(a) não encontrado(a) no item 4 da ata.');
    if (!ata.termino.valor)
        avisos.push('Horário de término não encontrado no fim da ata.');
    if (!ata.pedidoMP.valor && ata.dissolucao.valor !== 'sim')
        avisos.push('Pedido do MP nos debates não identificado.');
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
//# sourceMappingURL=juriFechamento.js.map