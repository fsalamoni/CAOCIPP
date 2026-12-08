"use strict";
/**
 * Acervo do Laboratório (docs/LABORATORIO.md, etapa 3): regras puras, sem
 * Firestore nem Storage, testadas em test/labAcervo.test.js.
 *
 * Texto estruturado (canônico, JSON v2): páginas com blocos de título,
 * parágrafo ou tabela. Markdown e texto simples saem dele na hora.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.nomeSeguro = exports.lixeiraVencida = exports.CONFIG_ACERVO_PADRAO = exports.idsLimpos = exports.etiquetasLimpas = exports.MAX_TESE = exports.ETIQUETA_TESE = exports.NOME_COLECAO_TESES = exports.termosDaBusca = exports.normalizar = exports.paraTexto = exports.textoVazio = exports.TAMANHOS_PAGINA = exports.mimeDoNome = exports.MIME_ZIP = exports.MIMES_ACERVO = exports.TIPOS_ACERVO = exports.InvalidoAcervo = void 0;
exports.categoria = categoria;
exports.paginaPedida = paginaPedida;
exports.limparTexto = limparTexto;
exports.cabecalhoMd = cabecalhoMd;
exports.paraMarkdown = paraMarkdown;
exports.textoEmBlocos = textoEmBlocos;
exports.rtfParaTexto = rtfParaTexto;
exports.termosDe = termosDe;
exports.trechoCom = trechoCom;
exports.acessoLimpo = acessoLimpo;
exports.podeVer = podeVer;
exports.teseLimpa = teseLimpa;
exports.dataLimpa = dataLimpa;
exports.configAcervo = configAcervo;
class InvalidoAcervo extends Error {
}
exports.InvalidoAcervo = InvalidoAcervo;
/** Tipos aceitos: extensão → mime. Áudio, vídeo e e-mail ficam fora nesta etapa. */
exports.TIPOS_ACERVO = {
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
    // 6.77: e-mail guardado em arquivo (cabeçalho, corpo e nomes dos anexos).
    eml: 'message/rfc822',
    msg: 'application/vnd.ms-outlook',
    zip: 'application/zip',
};
exports.MIMES_ACERVO = new Set(Object.values(exports.TIPOS_ACERVO));
exports.MIME_ZIP = 'application/zip';
const mimeDoNome = (nome) => exports.TIPOS_ACERVO[String(nome).split('.').pop().toLowerCase()] || '';
exports.mimeDoNome = mimeDoNome;
/** Categoria para o filtro da tela. */
function categoria(mime) {
    if (mime === 'application/pdf')
        return 'pdf';
    if (mime.startsWith('image/'))
        return 'imagem';
    if (/spreadsheet|ms-excel|text\/csv/.test(mime))
        return 'planilha';
    if (/presentation/.test(mime))
        return 'apresentacao';
    if (/word|opendocument\.text|rtf|text\/|rfc822|ms-outlook/.test(mime))
        return 'texto';
    return 'outro';
}
/** 6.56: tamanhos de página da lista do acervo; página fora do fim vai para a última. */
exports.TAMANHOS_PAGINA = [20, 50, 100, 200];
function paginaPedida(p, total) {
    const por_pagina = exports.TAMANHOS_PAGINA.includes(Number(p.por_pagina)) ? Number(p.por_pagina) : 50;
    const ultima = Math.max(1, Math.ceil(total / por_pagina));
    const pagina = Math.min(ultima, Math.max(1, Math.floor(Number(p.pagina)) || 1));
    return { pagina, por_pagina, ini: (pagina - 1) * por_pagina };
}
const textoVazio = (t) => !t || t.paginas.every((p) => p.blocos.every((b) => !b.texto.trim()));
exports.textoVazio = textoVazio;
/*
 * Leitura contínua do PDF (6.56). O PDF chega linha por linha, uma página por bloco. Aqui, só com o texto (vale também
 * para o que já foi extraído antes): sai o cabeçalho e o rodapé que se repetem nas páginas (título do livro, número da
 * página, aviso de direitos, nome do arquivo), as linhas viram parágrafos, a palavra partida com hífen no fim da linha
 * volta inteira, o parágrafo que a página cortou é marcado para continuar e a nota de rodapé de conteúdo vira bloco
 * `nota`, que o Markdown e o texto simples põem no fim. Texto que não tem esse formato (Word, planilha, já limpo) passa igual.
 */
const TERMINA = /[.!?:;…"”»)\]]$/;
/** Chave para achar a linha que se repete: só as letras (número da página e pontilhado mudam de lado), ou com # nos números se tem poucas letras. */
const chaveLinha = (s) => {
    const n = (0, exports.normalizar)(s);
    const letras = n.replace(/[^a-z]/g, '');
    return letras.length >= 6 ? letras : n.replace(/[.…·_]{4,}/g, '…').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
};
const ehNumeroDePagina = (s) => /^[-–—\s]*\d{1,4}[-–—\s]*$/.test(s) || /^(p[áa]g(ina)?\.?|p\.|fls?\.)\s*\d+(\s*(de|\/)\s*\d+)?$/i.test(s) || /^\d{1,4}\s*(de|\/)\s*\d{1,4}$/i.test(s);
const ehPontilhado = (s) => /[.…·_]{6,}/.test(s) && s.replace(/[.…·_\s\d]/g, '').length < 25;
const ehTitulo = (s) => {
    const letras = s.replace(/[^\p{L}]/gu, '');
    return s.length <= 120 && letras.length >= 4 && letras === letras.toLocaleUpperCase('pt-BR') && !TERMINA.test(s.replace(/[)\]]$/, ''));
};
const juntar = (a, b) => (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b) ? a.slice(0, -1) + b : `${a} ${b}`);
/** Notas do fim da página: a partir da linha "k texto", com k citado no corpo, seguidas de k+1, k+2… até o fim. */
function notasDaPagina(linhas) {
    for (let s = Math.floor(linhas.length * 0.4); s < linhas.length; s++) {
        const m = /^(\d{1,3})\s+(\S.*)$/.exec(linhas[s]);
        if (!m || ehTitulo(m[2]))
            continue;
        const k = Number(m[1]);
        const corpo = linhas.slice(0, s);
        const citada = (n) => corpo.some((l) => l === String(n) || new RegExp(`[\\p{Ll}.,;:)"”]${n}(?=\\s|[.,;:]|$)`, 'u').test(l));
        if (!citada(k))
            continue;
        const notas = [{ k, texto: m[2] }];
        for (const l of linhas.slice(s + 1)) {
            const x = /^(\d{1,3})\s+(\S.*)$/.exec(l);
            if (x && Number(x[1]) === notas[notas.length - 1].k + 1)
                notas.push({ k: Number(x[1]), texto: x[2] });
            else
                notas[notas.length - 1].texto = juntar(notas[notas.length - 1].texto, l);
        }
        return { corpo, notas };
    }
    return { corpo: linhas, notas: [] };
}
/** Põe a marca `[g]` da nota onde o número aparece: linha só com o número (sobrescrito) vai para a linha seguinte. */
function marcarNotas(corpo, mapa) {
    const out = [];
    let pendente = [];
    for (const l of corpo) {
        const k = /^\d{1,3}$/.test(l) ? Number(l) : NaN;
        if (mapa.has(k)) {
            pendente.push(`[${mapa.get(k)}]`);
            continue;
        }
        let linha = l;
        for (const [n, g] of mapa)
            linha = linha.replace(new RegExp(`([\\p{Ll}.,;:)"”])${n}(?=\\s|[.,;:]|$)`, 'u'), `$1[${g}]`);
        if (pendente.length) {
            const marca = pendente.join('');
            // O vão antes da pontuação é onde estava o sobrescrito; sem vão, vai no fim da linha (ou depois da palavra partida).
            if (/ [.,;:]/.test(linha)) {
                linha = linha.replace(/ ([.,;:])/, `${marca}$1`);
                pendente = [];
            }
            else if (out.length && /\p{L}-$/u.test(out[out.length - 1])) {
                linha = linha.replace(/^(\S+)/, `$1${marca}`);
                pendente = [];
            }
            else if (!/\p{L}-$/u.test(linha)) {
                linha = `${linha}${marca}`;
                pendente = [];
            }
        }
        out.push(linha);
    }
    if (pendente.length && out.length)
        out[out.length - 1] += pendente.join('');
    return out;
}
/** Linhas viram parágrafos: fecha no fim de frase em linha curta, título em maiúsculas fica sozinho. */
function paragrafos(linhas, media) {
    const blocos = [];
    let atual = '';
    const fechar = () => { if (atual)
        blocos.push({ t: 'p', texto: atual }); atual = ''; };
    for (const l of linhas) {
        if (ehTitulo(l) && !(atual && /\p{L}-$/u.test(atual))) {
            fechar();
            blocos.push({ t: 'h', texto: l, nivel: 3 });
            continue;
        }
        atual = atual ? juntar(atual, l) : l;
        if (TERMINA.test(l) && l.length < media * 0.85)
            fechar();
    }
    fechar();
    return blocos;
}
function limparTexto(t) {
    var _a;
    // Só o formato do PDF lido por linha: uma página, no máximo um parágrafo, e ao menos uma página com várias linhas.
    if (!((_a = t === null || t === void 0 ? void 0 : t.paginas) === null || _a === void 0 ? void 0 : _a.length) || !t.paginas.every((p) => p.blocos.length <= 1 && p.blocos.every((b) => b.t === 'p' && !b.lista))
        || !t.paginas.some((p) => { var _a; return (_a = p.blocos[0]) === null || _a === void 0 ? void 0 : _a.texto.includes('\n'); }))
        return t;
    const paginas = t.paginas.map((p) => { var _a; return (((_a = p.blocos[0]) === null || _a === void 0 ? void 0 : _a.texto) || '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean); });
    const comTexto = paginas.filter((l) => l.length).length;
    // Cabeçalho e rodapé: linha das bordas que se repete (números trocados por #) em boa parte das páginas.
    const conta = (borda) => {
        const c = new Map();
        for (const ls of paginas)
            new Set(borda(ls).map(chaveLinha)).forEach((k) => c.set(k, (c.get(k) || 0) + 1));
        return c;
    };
    const topo = conta((l) => l.slice(0, 4));
    const base = conta((l) => l.slice(-6));
    const limiar = comTexto <= 3 ? 2 : Math.max(2, Math.ceil(comTexto * 0.25));
    const fixas = (c) => [...c].filter(([k, n]) => n >= limiar && k.length >= 12).map(([k]) => k);
    const [topoFixo, baseFixa] = [fixas(topo), fixas(base)];
    // Também sai o pedaço de uma linha fixa (o cabeçalho quebrado em duas linhas numa das páginas).
    const repete = (c, l) => {
        if (comTexto < 2)
            return false;
        const k = chaveLinha(l);
        return (c.get(k) || 0) >= limiar || (k.length >= 12 && (c === topo ? topoFixo : baseFixa).some((f) => f.includes(k)));
    };
    // Número sozinho que abre uma nota na mesma página ("1" e depois "1 STF, …") é a marca do sobrescrito: fica.
    const marca = (ls, l) => /^\d{1,3}$/.test(l) && ls.some((x) => x.startsWith(`${l} `) && x.length > l.length + 8);
    const fora = (c, ls, l) => !marca(ls, l) && (ehNumeroDePagina(l) || ehPontilhado(l) || repete(c, l));
    const limpas = paginas.map((ls) => {
        const l = [...ls];
        while (l.length && fora(topo, ls, l[0]))
            l.shift();
        while (l.length && fora(base, ls, l[l.length - 1]))
            l.pop();
        return l;
    });
    const tamanhos = limpas.flat().map((l) => l.length).filter((n) => n > 20).sort((a, b) => a - b);
    const media = tamanhos[Math.floor(tamanhos.length / 2)] || 80;
    let proxima = 1;
    const saida = t.paginas.map((p, i) => {
        const { corpo, notas } = notasDaPagina(limpas[i]);
        const mapa = new Map(notas.map((x) => [x.k, proxima++]));
        const blocos = paragrafos(marcarNotas(corpo, mapa), media);
        return { n: p.n, blocos, notas: notas.map((x) => ({ t: 'nota', n: mapa.get(x.k), texto: x.texto })) };
    });
    // O último parágrafo da página continua na seguinte se não fechou a frase ou se a seguinte começa em minúscula.
    saida.forEach((p, i) => {
        var _a;
        const ult = p.blocos[p.blocos.length - 1];
        const seg = (_a = saida.slice(i + 1).find((x) => x.blocos.length)) === null || _a === void 0 ? void 0 : _a.blocos[0];
        if ((ult === null || ult === void 0 ? void 0 : ult.t) === 'p' && (seg === null || seg === void 0 ? void 0 : seg.t) === 'p' && (!TERMINA.test(ult.texto) || /^\p{Ll}/u.test(seg.texto)))
            ult.continua = true;
    });
    return { versao: 2, paginas: saida.map((p) => ({ n: p.n, blocos: [...p.blocos, ...p.notas] })) };
}
/** Blocos em leitura contínua: sem separação de página, parágrafo cortado pela página reunido, notas no fim. */
function corrido(t) {
    const blocos = [];
    const notas = [];
    let junta = false;
    for (const p of limparTexto(t).paginas) {
        for (const b of p.blocos) {
            if (b.t === 'nota') {
                notas.push(b);
                continue;
            }
            const ant = blocos[blocos.length - 1];
            if (junta && ant && b.t === 'p')
                ant.texto = juntar(ant.texto, b.texto);
            else
                blocos.push(Object.assign({}, b));
            junta = false;
            if (b.continua)
                junta = true;
        }
    }
    return { blocos, notas };
}
/** 6.77: tabela guardada como linhas "a | b" em tabela de Markdown (a primeira linha vira o cabeçalho). */
function tabelaMd(texto) {
    const linhas = texto.split('\n').filter((l) => l.trim()).map((l) => l.split(' | ').map((c) => c.trim().replace(/\|/g, '\\|')));
    const n = Math.max(1, ...linhas.map((l) => l.length));
    const fila = (c) => `| ${Array.from({ length: n }, (_, i) => c[i] || '').join(' | ')} |`;
    return linhas.length ? [fila(linhas[0]), `|${' --- |'.repeat(n)}`, ...linhas.slice(1).map(fila)].join('\n') : '';
}
function cabecalhoMd(m) {
    const s = (v) => JSON.stringify(String(v).replace(/\s+/g, ' ').trim().slice(0, 300));
    const linhas = [['titulo', m.titulo], ['arquivo', m.arquivo], ['tipo', m.tipo], ['numero', m.numero], ['data', m.data], ['area', m.area], ['assunto', m.assunto]]
        .filter(([, v]) => v).map(([k, v]) => `${k}: ${s(v)}`);
    for (const [k, l] of [['processos', m.processos], ['normas', m.normas]])
        if (l === null || l === void 0 ? void 0 : l.length)
            linhas.push(`${k}: [${l.slice(0, 40).map(s).join(', ')}]`);
    return linhas.length ? `---\n${linhas.join('\n')}\n---\n\n` : '';
}
function paraMarkdown(t, meta) {
    const { blocos, notas } = corrido(t);
    const corpo = blocos.map((b) => (b.t === 'h' ? `${'#'.repeat(Math.min(6, b.nivel || 2))} ${b.texto}` : b.t === 'tabela' ? tabelaMd(b.texto) : b.texto));
    return (meta ? cabecalhoMd(meta) : '') + [...corpo, ...(notas.length ? ['## Notas', ...notas.map((b) => `[${b.n}] ${b.texto}`)] : [])].join('\n\n');
}
const paraTexto = (t) => {
    const { blocos, notas } = corrido(t);
    return [...blocos.map((b) => b.texto), ...(notas.length ? ['Notas', ...notas.map((b) => `[${b.n}] ${b.texto}`)] : [])].join('\n\n');
};
exports.paraTexto = paraTexto;
/** Texto corrido em blocos (txt, md, csv, html já limpo): um parágrafo por linha em branco; "#" vira título. */
function textoEmBlocos(s) {
    const blocos = String(s || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => {
        const h = /^(#{1,6})\s+(.*)$/.exec(x);
        return h ? { t: 'h', texto: h[2].trim(), nivel: h[1].length } : { t: 'p', texto: x };
    });
    return { versao: 2, paginas: [{ n: 1, blocos }] };
}
/** RTF para texto: tira grupos de controle e palavras de controle. ponytail: sem tabelas nem acentos em \u negativos. */
function rtfParaTexto(rtf) {
    return rtf
        .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
        .replace(/\{\\\*[^{}]*\}/g, '')
        .replace(/\\par[d]?\b ?/g, '\n\n')
        .replace(/\\line ?/g, '\n')
        .replace(/\\[a-z]+-?\d* ?/gi, '')
        .replace(/[{}]/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
// ── Busca por palavras ──────────────────────────────────────────────────────
const PARADAS = new Set('a o e de da do das dos em no na nos nas um uma para por com sem que se ao aos as os ou the and of to in'.split(' '));
/** Minúsculas, sem acento, só letras e números. */
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
exports.normalizar = normalizar;
/** Palavras únicas de busca (3+ letras, sem palavras vazias), até `max`. */
function termosDe(s, max = 3000, inteiros = true) {
    const out = new Set();
    const n = (0, exports.normalizar)(s);
    // H2: "10.406" também vira "10406", para a busca por "Lei 10406" achar o texto que escreve "Lei 10.406". As partes
    // ("406") continuam indexadas; a consulta (termosDaBusca) não junta, para "10.406" seguir achando documentos indexados antes.
    const numeros = !inteiros ? [] : (n.match(/\b\d{1,3}(?:\.\d{3})+\b/g) || []).map((x) => x.replace(/\./g, ''));
    for (const w of [...numeros, ...n.split(/[^a-z0-9]+/)]) {
        if (w.length < 3 || w.length > 40 || PARADAS.has(w))
            continue;
        out.add(w);
        if (out.size >= max)
            break;
    }
    return [...out];
}
/** Termos da consulta da pessoa (o mais longo primeiro: costuma ser o mais raro e vai à consulta do banco). */
const termosDaBusca = (q) => termosDe(q, 8, false).sort((a, b) => b.length - a.length);
exports.termosDaBusca = termosDaBusca;
/** Trecho do texto em volta da primeira ocorrência de um termo. */
function trechoCom(texto, termos, tam = 220) {
    const n = (0, exports.normalizar)(texto);
    let i = -1;
    for (const t of termos) {
        i = n.indexOf(t);
        if (i >= 0)
            break;
    }
    if (i < 0)
        return texto.slice(0, tam);
    const ini = Math.max(0, i - Math.floor(tam / 3));
    return `${ini > 0 ? '…' : ''}${texto.slice(ini, ini + tam).trim()}${ini + tam < texto.length ? '…' : ''}`;
}
function acessoLimpo(v) {
    const modo = (v === null || v === void 0 ? void 0 : v.modo) === 'pessoas' || (v === null || v === void 0 ? void 0 : v.modo) === 'restrito' ? v.modo : 'orgao';
    const uids = modo === 'pessoas' && Array.isArray(v.uids) ? [...new Set(v.uids.filter((u) => typeof u === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(u)))].slice(0, 200) : [];
    if (modo === 'pessoas' && !uids.length)
        throw new InvalidoAcervo('Escolha ao menos uma pessoa para o acesso.');
    return { modo, uids };
}
/** Quem vê o documento: curador vê tudo; quem enviou sempre vê; o resto conforme o acesso. */
function podeVer(doc, p) {
    if (p.curador || doc.enviado_por_uid === p.uid)
        return true;
    const a = doc.acesso || { modo: 'orgao', uids: [] };
    if (a.modo === 'orgao')
        return true;
    if (a.modo === 'pessoas')
        return a.uids.includes(p.uid);
    return false;
}
/** Etiquetas: texto curto, sem repetir, até 20. */
/**
 * E6: banco de teses. Uma tese é um documento de texto do acervo (coleção "Teses"): a busca, a citação, o acesso e a
 * lixeira são os do acervo. Aqui só a limpeza do que a pessoa escreve.
 */
exports.NOME_COLECAO_TESES = 'Teses';
exports.ETIQUETA_TESE = 'tese';
exports.MAX_TESE = 12000;
function teseLimpa(tituloBruto, textoBruto) {
    // eslint-disable-next-line no-control-regex
    const semControle = (v) => String(v !== null && v !== void 0 ? v : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const titulo = semControle(tituloBruto).replace(/\s+/g, ' ').trim().slice(0, 200);
    const texto = semControle(textoBruto).replace(/\r\n?/g, '\n').trim();
    if (titulo.length < 5)
        throw new InvalidoAcervo('Dê um título à tese (ao menos 5 letras).');
    if (texto.length < 40)
        throw new InvalidoAcervo('O texto da tese está curto demais para ser reaproveitado.');
    if (texto.length > exports.MAX_TESE)
        throw new InvalidoAcervo(`A tese passa de ${exports.MAX_TESE.toLocaleString('pt-BR')} caracteres. Guarde só o entendimento, não a peça inteira.`);
    return { titulo, nome_arquivo: `${titulo.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.md`, md: `# ${titulo}\n\n${texto}\n` };
}
const etiquetasLimpas = (v) => Array.isArray(v) ? [...new Set(v.map((x) => String(x !== null && x !== void 0 ? x : '').trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean))].slice(0, 20) : [];
exports.etiquetasLimpas = etiquetasLimpas;
const idsLimpos = (v, max = 20) => Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, max) : [];
exports.idsLimpos = idsLimpos;
function dataLimpa(v) {
    const s = String(v !== null && v !== void 0 ? v : '').trim();
    if (!s)
        return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)))
        throw new InvalidoAcervo('Data do documento inválida.');
    return s;
}
exports.CONFIG_ACERVO_PADRAO = { max_mb: 50, acesso_padrao: 'orgao', lixeira_dias: 30 };
function configAcervo(v) {
    const mb = Math.round(Number(v === null || v === void 0 ? void 0 : v.max_mb));
    const dias = Math.round(Number(v === null || v === void 0 ? void 0 : v.lixeira_dias));
    return {
        max_mb: mb >= 1 && mb <= 50 ? mb : 50,
        acesso_padrao: (v === null || v === void 0 ? void 0 : v.acesso_padrao) === 'restrito' ? 'restrito' : 'orgao',
        lixeira_dias: dias >= 1 && dias <= 365 ? dias : 30,
    };
}
/** Na lixeira há mais do que o prazo: sai de vez. */
const lixeiraVencida = (excluidoEm, dias, agora = new Date()) => !!excluidoEm && agora.getTime() - excluidoEm.getTime() > dias * 86400000;
exports.lixeiraVencida = lixeiraVencida;
/** Nome seguro para baixar (sem barras nem controle). */
const nomeSeguro = (s) => String(s || 'documento').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150) || 'documento';
exports.nomeSeguro = nomeSeguro;
//# sourceMappingURL=labAcervo.js.map