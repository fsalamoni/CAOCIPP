"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_ROTEIRO = exports.SISTEMA_QUESTOES = exports.SISTEMA_GUIA = exports.ehModeloDeEstilo = exports.SISTEMA_FICHA = exports.consultaDeBusca = exports.SISTEMA_ENTENDIMENTO = exports.RESERVA_MINUTA = exports.MAX_TENTATIVAS = exports.LIMITES_PEDIDO = exports.MAX_ENSAIO = exports.NOME_STATUS = exports.ATIVOS = exports.nomeDoPasso = exports.passosDe = exports.NOME_PASSO = exports.PASSOS = exports.trechoLiteral = exports.paraComparar = void 0;
exports.contextoDoEnsaio = contextoDoEnsaio;
exports.pedidoLimpo = pedidoLimpo;
exports.podeVerAnalise = podeVerAnalise;
exports.estimarApoioBrl = estimarApoioBrl;
exports.pedidoEntendimento = pedidoEntendimento;
exports.blocoAnexos = blocoAnexos;
exports.lerEntendimento = lerEntendimento;
exports.termosDe = termosDe;
exports.notaEstruturada = notaEstruturada;
exports.fundirListas = fundirListas;
exports.pedidoFicha = pedidoFicha;
exports.lerFicha = lerFicha;
exports.transcricoes = transcricoes;
exports.conferirTranscricoes = conferirTranscricoes;
exports.pedidoCorrecaoTranscricao = pedidoCorrecaoTranscricao;
exports.modelosDeEstilo = modelosDeEstilo;
exports.pedidoGuia = pedidoGuia;
exports.lerQuestoes = lerQuestoes;
exports.roteiroDaTriagem = roteiroDaTriagem;
exports.blocoRoteiro = blocoRoteiro;
exports.sistemaMinuta = sistemaMinuta;
// Análise preliminar (função reservada), etapa 2: o pedido, os passos, quem vê, a estimativa e os textos
// que vão ao modelo. Regras puras, sem Firestore (docs/ANALISE_PRELIMINAR.md).
const labApoio_1 = require("./labApoio");
const labSeguranca_1 = require("./labSeguranca");
const labParecerista_1 = require("./labParecerista");
const labApoioTriagem_1 = require("./labApoioTriagem");
Object.defineProperty(exports, "paraComparar", { enumerable: true, get: function () { return labApoioTriagem_1.paraComparar; } });
/** O trecho que o modelo diz ser cópia está mesmo no texto? Supressões "[...]" dividem o trecho em partes. */
exports.trechoLiteral = labApoioTriagem_1.literal;
exports.PASSOS = ['preparo', 'entendimento', 'semelhantes', 'fichas', 'outros', 'questoes', 'estilo', 'minuta', 'conferencia', 'entrega'];
exports.NOME_PASSO = Object.assign({ entendimento: 'Entendimento da consulta', semelhantes: 'Consultas semelhantes', fichas: 'Fichas das semelhantes', outros: 'Outros documentos do acervo', questoes: 'Questão por questão', estilo: 'Estilo do órgão', minuta: 'Minuta', conferencia: 'Conferência' }, labApoioTriagem_1.NOME_PASSO_TRIAGEM);
/** 14/12/2026: os passos dependem do tipo da análise (parecer ou triagem; as antigas não têm tipo e são parecer). */
const passosDe = (tipo) => (tipo === 'triagem' ? labApoioTriagem_1.PASSOS_TRIAGEM : exports.PASSOS);
exports.passosDe = passosDe;
/** O nome do passo de número `n` (o último, depois do fim). */
const nomeDoPasso = (tipo, n) => { const l = (0, exports.passosDe)(tipo); return l[Math.min(Math.max(0, n), l.length - 1)]; };
exports.nomeDoPasso = nomeDoPasso;
exports.ATIVOS = ['na_fila', 'rodando'];
exports.NOME_STATUS = {
    na_fila: 'Na fila', rodando: 'Em andamento', parada: 'Parada', concluida: 'Concluída', concluida_aviso: 'Concluída com avisos',
    erro: 'Erro', cancelada: 'Cancelada',
};
/** Ensaio (etapa 7): consultas por rodada. */
exports.MAX_ENSAIO = 5;
/** Contexto do ensaio: só a capa (objeto, consulente, matéria), nunca o parecer. */
function contextoDoEnsaio(d, p, numero) {
    var _a;
    if (p === void 0) { p = labApoio_1.PERFIL_MODULO.processes; }
    if (numero === void 0) { numero = String((_a = d.process_number) !== null && _a !== void 0 ? _a : ''); }
    const s = (v) => String(v !== null && v !== void 0 ? v : '').replace(/\s+/g, ' ').trim();
    const partes = [
        (p.fonte === 'consultas' ? `Prepare o parecer preliminar da consulta ${s(numero)}` : `Prepare a minuta preliminar (${p.peca}) ${p.da} ${s(numero)}`).trim(),
        s(d.consultant) && `Consulente: ${s(d.consultant)}.`,
        s(d.origin) && `Origem: ${s(d.origin)}.`,
        s(d[p.categoria]) && p.categoria !== 'origin' && `${p.fonte === 'parcerias' ? 'Tipo de parceria' : 'Matéria'}: ${s(d[p.categoria])}.`,
        s(d.subject) && `Assunto: ${s(d.subject)}.`,
        `Objeto: ${s(d[p.objeto]) || '(sem objeto informado)'}.`,
    ].filter(Boolean);
    return partes.join(' ').slice(0, exports.LIMITES_PEDIDO.contexto);
}
exports.LIMITES_PEDIDO = Object.freeze({ contexto_min: 30, contexto: 8000, questoes: 10, questao: 1000, anexos: 5 });
/** Tentativas por passo quando o provedor falha de forma temporária (depois, erro). */
exports.MAX_TENTATIVAS = 3;
/** Parte do teto guardada para a minuta e a conferência: passou disso, a pesquisa para e a minuta sai "parcial". */
exports.RESERVA_MINUTA = 0.35;
const linhaLimpa = (s, max) => String(s !== null && s !== void 0 ? s : '').replace(/\s+/g, ' ').trim().slice(0, max);
/** Confere o pedido contra a configuração do órgão. Lança InvalidoApoio com a mensagem para a tela. */
function pedidoLimpo(v, c, consultaRestrita) {
    var _a, _b;
    if (!v || typeof v !== 'object')
        throw new labApoio_1.InvalidoApoio('Pedido vazio.');
    const tipo = v.tipo === 'triagem' ? 'triagem' : 'parecer';
    if (tipo === 'triagem' && !c.triagem.ligada)
        throw new labApoio_1.InvalidoApoio('A triagem está desligada neste órgão.');
    const contexto = String((_a = v.contexto) !== null && _a !== void 0 ? _a : '').trim();
    // Na triagem quem fala são os documentos: o contexto é opcional.
    if (tipo === 'parecer' && contexto.length < exports.LIMITES_PEDIDO.contexto_min)
        throw new labApoio_1.InvalidoApoio(`Descreva o contexto da consulta (ao menos ${exports.LIMITES_PEDIDO.contexto_min} caracteres).`);
    if (contexto.length > exports.LIMITES_PEDIDO.contexto)
        throw new labApoio_1.InvalidoApoio(`Contexto: até ${exports.LIMITES_PEDIDO.contexto} caracteres.`);
    const brutas = Array.isArray(v.questoes) ? v.questoes : String((_b = v.questoes) !== null && _b !== void 0 ? _b : '').split('\n');
    const questoes = brutas.map((q) => linhaLimpa(q, exports.LIMITES_PEDIDO.questao + 1)).filter(Boolean);
    if (questoes.length > exports.LIMITES_PEDIDO.questoes)
        throw new labApoio_1.InvalidoApoio(`Até ${exports.LIMITES_PEDIDO.questoes} questões.`);
    if (questoes.some((q) => q.length > exports.LIMITES_PEDIDO.questao))
        throw new labApoio_1.InvalidoApoio(`Cada questão: até ${exports.LIMITES_PEDIDO.questao} caracteres.`);
    const base = v.base === undefined || v.base === null || v.base === '' ? c.base_padrao : v.base;
    if (base !== 'acervo' && base !== 'acervo_geral' && base !== 'acervo_web')
        throw new labApoio_1.InvalidoApoio('Base da análise inválida.');
    if (base === 'acervo_geral' && !c.permitir_geral)
        throw new labApoio_1.InvalidoApoio('O órgão não permite usar o conhecimento geral do modelo.');
    if (base === 'acervo_web' && !c.permitir_web)
        throw new labApoio_1.InvalidoApoio('O órgão não permite a pesquisa na web.');
    const colecoes = Array.isArray(v.colecoes) ? [...new Set(v.colecoes.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))] : [];
    if (colecoes.length > 10)
        throw new labApoio_1.InvalidoApoio('Até 10 coleções.');
    const confirmo_restrita = v.confirmo_restrita === true;
    if (consultaRestrita && !confirmo_restrita)
        throw new labApoio_1.InvalidoApoio('Esta consulta tem restrição de acesso: confirme o envio ao assistente.');
    const anexos = Array.isArray(v.anexos) ? [...new Set(v.anexos.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))] : [];
    if (anexos.length > exports.LIMITES_PEDIDO.anexos)
        throw new labApoio_1.InvalidoApoio(`Até ${exports.LIMITES_PEDIDO.anexos} documentos anexos.`);
    if (tipo === 'triagem' && !anexos.length)
        throw new labApoio_1.InvalidoApoio('A triagem lê os documentos da consulta: anexe ao menos um.');
    const triagem_de = tipo === 'parecer' && typeof v.triagem_de === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v.triagem_de) ? v.triagem_de : '';
    return { tipo, triagem_de, anexos, contexto: contexto || 'Triagem da consulta recebida, pelos documentos anexados.', questoes, base, colecoes: colecoes.length ? colecoes : c.colecoes, confirmo_restrita, incluir_restritos: v.incluir_restritos === true, profundidade: v.profundidade === 'profunda' ? 'profunda' : v.profundidade === 'padrao' ? 'padrao' : c.profundidade };
}
/** Quem vê a análise: quem pediu, o responsável e quem configura sempre; restrita, só eles; senão, a regra do órgão. */
function podeVerAnalise(c, a, q) {
    if (q.configura || q.uid === a.por || (!!q.responsavel && q.responsavel === q.uid))
        return true;
    if (a.restrita)
        return false;
    return c.quem_ve === 'todos' || q.atribuicao;
}
/**
 * Estimativa em reais, pelo preço do catálogo (primeiro modelo de cada papel). Tokens ≈ caracteres ÷ 4.
 * ponytail: média por chamada fixada aqui; o custo real fica em Uso e o teto do órgão segura o excesso.
 */
function estimarApoioBrl(e, p, cotacao) {
    const brl = (m, ent, sai) => (m ? ((ent * (m.entrada || 0) + sai * (m.saida || 0)) / 1e6) * (m.moeda === 'BRL' ? 1 : cotacao) : 0);
    const ctx = Math.ceil(e.contexto / 4);
    const pesq = p.pesquisador || p.orquestrador;
    let total = brl(p.orquestrador, 1500 + ctx, 600)
        + e.semelhantes * brl(pesq, 3500 + ctx, 700)
        + brl(p.orquestrador, 1500 + ctx + e.semelhantes * 300, 300 + e.questoes * 250)
        + brl(p.redator, 5000 + ctx + e.semelhantes * 400, 3500)
        + 0.3 * brl(p.redator, 9000, 3500); // T10: reescrita quando uma transcrição não confere (nem sempre acontece)
    if (e.profundidade === 'profunda')
        total += brl(p.orquestrador, 6000, 800) + 0.5 * brl(p.redator, 9000, 3500);
    return Math.round(total * 100) / 100;
}
// ---------------------------------------------------------------- textos ao modelo
const textos = (v, max, tam) => (Array.isArray(v) ? v : []).map((x) => linhaLimpa(x, tam)).filter(Boolean).slice(0, max);
const BASE_TEXTO = {
    acervo: 'BASE: só o acervo do órgão. Não use conhecimento próprio para afirmar fatos, normas ou entendimentos; o que as fontes não trazem vira lacuna.',
    acervo_geral: 'BASE: o acervo do órgão em primeiro lugar. Conhecimento geral só para completar, sempre marcado "(sem fonte do acervo)".',
    acervo_web: 'BASE: o acervo do órgão em primeiro lugar; o que vier de fora dele, sempre marcado "(sem fonte do acervo)".',
};
exports.SISTEMA_ENTENDIMENTO = [
    'ANÁLISE PRELIMINAR · ENTENDIMENTO. Você organiza uma consulta jurídica recebida por um órgão público antes da pesquisa.',
    labSeguranca_1.REGRA_DADOS,
    'Responda só um objeto JSON: {"materia": "…", "resumo": "…", "questoes": ["…"], "palavras_chave": ["…"], "normas": ["…"], "lacunas": ["…"]}.',
    'materia: o tema em até 12 palavras. resumo: a consulta em até 3 frases. questoes: as questões a responder (as da pessoa, reescritas sem mudar o sentido; sem elas, as que o contexto pede), até 10.',
    'palavras_chave: até 8 termos para achar consultas parecidas (objeto, assunto, instituto jurídico). normas: leis, artigos e atos citados no contexto. lacunas: dados que faltam para responder.',
].join('\n');
function pedidoEntendimento(consulta, p, anexos = []) {
    return [
        `CONSULTA (cadastro):\n${(0, labSeguranca_1.emDocumento)('consulta', 'modulo', consulta)}`,
        `CONTEXTO DADO POR QUEM PEDIU:\n${(0, labSeguranca_1.emDocumento)('contexto', 'anexo', p.contexto)}`,
        blocoAnexos(anexos, 20000),
        `QUESTÕES DE QUEM PEDIU:\n${p.questoes.length ? p.questoes.map((q, i) => `${i + 1}. ${q}`).join('\n') : '(nenhuma: deduza do contexto)'}`,
    ].filter(Boolean).join('\n\n');
}
/** Documentos anexados à consulta (fatos do caso, não fontes do acervo: não levam [N]). */
function blocoAnexos(anexos, max) {
    // A triagem da consulta (parecer começado dela) já é o resumo dos autos inteiros: vai com até 30 mil caracteres.
    const tam = (a) => (String(a.id || '').startsWith('triagem_') ? Math.max(max, 30000) : max);
    return anexos.length ? `DOCUMENTOS ANEXADOS À CONSULTA (fatos do caso; não são fonte do acervo, não cite [N] deles):\n${anexos.map((a, i) => (0, labSeguranca_1.emDocumento)(`anexo ${i + 1}`, 'anexo', `${a.titulo}\n${a.texto.slice(0, tam(a))}`)).join('\n')}` : '';
}
/** Lê o JSON do entendimento; sem formato, cai no pedido da pessoa (a análise segue). */
function lerEntendimento(t, p) {
    const o = (0, labApoioTriagem_1.json)(t) || {};
    const questoes = textos(o.questoes, 10, 1000);
    return {
        materia: linhaLimpa(o.materia, 200),
        resumo: linhaLimpa(o.resumo, 1200) || linhaLimpa(p.contexto, 600),
        questoes: questoes.length ? questoes : p.questoes,
        palavras_chave: textos(o.palavras_chave, 8, 60),
        normas: textos(o.normas, 20, 120),
        lacunas: textos(o.lacunas, 10, 300),
    };
}
const PALAVRAS_VAZIAS = new Set('de da do das dos para por com sem sobre que como uma um uns umas nos nas aos ao a o as os e ou em no na se ser sua seu suas seus pelo pela pelos pelas qual quais entre ate mais menos muito pode deve sao esta este essa esse isso isto'.split(' '));
/** Palavras de uma frase, sem acento, sem as vazias, com 3 letras ou mais. */
function termosDe(t) {
    return [...new Set(String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((w) => !PALAVRAS_VAZIAS.has(w));
}
/**
 * Etapa 3, busca estruturada nos registros: nota de uma consulta anterior pela parte das palavras da consulta
 * atual (matéria, palavras-chave, objeto) que aparecem no objeto dela; mesma categoria de matéria soma.
 * ponytail: sobreposição de palavras; a busca por sentido do acervo cobre sinônimos.
 */
function notaEstruturada(termos, objeto, mesmaCategoria) {
    if (!termos.length)
        return 0;
    const t = new Set(termosDe(objeto));
    // Prefixo de 5 letras conta: "prorrogação" acha "prorrogar".
    const acha = (w) => t.has(w) || [...t].some((x) => x.length >= 5 && w.length >= 5 && x.slice(0, 5) === w.slice(0, 5));
    const parte = termos.filter(acha).length / termos.length;
    return parte === 0 ? 0 : parte + (mesmaCategoria ? 0.25 : 0);
}
/** Funde listas ordenadas (ids) por RRF: a consulta que aparece cedo em mais listas vem antes. */
function fundirListas(listas, k = 10) {
    const nota = new Map();
    for (const l of listas)
        l.forEach((id, i) => nota.set(id, (nota.get(id) || 0) + 1 / (k + i)));
    return [...nota].map(([id, n]) => ({ id, nota: n })).sort((a, b) => b.nota - a.nota);
}
/** A frase de busca das consultas semelhantes (até 500 caracteres, o limite da busca do acervo). */
const consultaDeBusca = (e, contexto) => linhaLimpa([e.materia, ...e.palavras_chave].filter(Boolean).join(' ') || contexto, 500);
exports.consultaDeBusca = consultaDeBusca;
exports.SISTEMA_FICHA = [
    'ANÁLISE PRELIMINAR · FICHA. Você lê uma consulta anterior do acervo do órgão e diz o que ela tem a ver com a consulta atual.',
    labSeguranca_1.REGRA_DADOS,
    'Responda só um objeto JSON: {"resumo": "…", "semelhanca": "alta|media|baixa", "porque": "…", "conclusao": "…", "pontos": [{"texto": "…", "trecho": "…", "pagina": 1}]}.',
    'resumo: a consulta anterior em até 3 frases. porque: o que a aproxima ou afasta da atual. conclusao: o que foi respondido nela ("não consta" se o texto não diz).',
    'pontos: até 5 pontos pertinentes à consulta atual; trecho é a CÓPIA EXATA, palavra por palavra, de até 400 caracteres do texto lido (nunca reescreva); pagina, a do marcador [p. N] mais próximo antes do trecho.',
].join('\n');
function pedidoFicha(e, titulo, texto) {
    return [
        `CONSULTA ATUAL: ${e.resumo}`,
        `QUESTÕES: ${e.questoes.join(' | ') || '(nenhuma)'}`,
        `CONSULTA ANTERIOR «${linhaLimpa(titulo, 200)}»:\n${(0, labSeguranca_1.emDocumento)(1, 'acervo', texto)}`,
    ].join('\n\n');
}
function lerFicha(t) {
    const o = (0, labApoioTriagem_1.json)(t);
    if (!o || typeof o !== 'object')
        return null;
    const sem = String(o.semelhanca || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return {
        resumo: linhaLimpa(o.resumo, 1200),
        semelhanca: sem === 'alta' ? 'alta' : sem === 'baixa' ? 'baixa' : 'media',
        porque: linhaLimpa(o.porque, 600),
        conclusao: linhaLimpa(o.conclusao, 800),
        pontos: (Array.isArray(o.pontos) ? o.pontos : []).slice(0, 5).map((x) => {
            var _a;
            return ({
                texto: linhaLimpa(x === null || x === void 0 ? void 0 : x.texto, 400),
                trecho: String((_a = x === null || x === void 0 ? void 0 : x.trecho) !== null && _a !== void 0 ? _a : '').trim().slice(0, 600),
                pagina: Number.isInteger(x === null || x === void 0 ? void 0 : x.pagina) && x.pagina > 0 ? x.pagina : null,
            });
        }).filter((x) => x.texto || x.trecho),
    };
}
/** Trechos entre aspas (15+ caracteres) seguidos de [N] na minuta. */
function transcricoes(texto) {
    const re = /[“"«]([^“”"«»\n]{15,1200})[”"»]\s*(?:\((?:p\.|pág\.|fl\.)[^)]{0,20}\)\s*)?((?:\[\d{1,3}\][\s,e]*)+)/g;
    return [...String(texto || '').matchAll(re)].map((m) => ({
        trecho: m[1].trim(),
        fontes: [...new Set([...m[2].matchAll(/\[(\d{1,3})\]/g)].map((x) => Number(x[1])))],
    }));
}
/** T10: todo trecho entre aspas seguido de [N] tem de existir, literal, em alguma fonte citada. */
function conferirTranscricoes(texto, textos) {
    const lista = transcricoes(texto);
    const problemas = [];
    for (const t of lista) {
        if (t.fontes.some((n) => textos[n] !== undefined && (0, exports.trechoLiteral)(t.trecho, textos[n])))
            continue;
        problemas.push({ trecho: t.trecho.slice(0, 300), fontes: t.fontes, motivo: `o trecho entre aspas não está, palavra por palavra, na fonte ${t.fontes.map((n) => `[${n}]`).join(', ')}` });
    }
    return { transcricoes: lista.length, problemas };
}
function pedidoCorrecaoTranscricao(p) {
    return `Estes trechos estão entre aspas mas não são cópia exata da fonte citada. Para cada um: troque pelo texto exato da fonte, entre aspas, ou tire as aspas e deixe como paráfrase com [N].\n${p.map((x, i) => `${i + 1}. "${x.trecho}" ${x.fontes.map((n) => `[${n}]`).join('')}`).join('\n')}`;
}
/** T9: os modelos de estilo: os fixados pelo órgão e o parecer aprovado das consultas mais semelhantes (até 3). */
function modelosDeEstilo(fixados, fichas, max = 3) {
    const out = fixados.map((id) => ({ id, origem: 'fixado' }));
    for (const f of fichas) {
        if (out.filter((x) => x.origem === 'semelhante').length >= max)
            break;
        if (f.modelo_id && !out.some((x) => x.id === f.modelo_id))
            out.push({ id: f.modelo_id, origem: 'semelhante' });
    }
    return out;
}
/** Documento do acervo que é parecer/minuta aprovado de registro (não a capa, não anexo). */
const ehModeloDeEstilo = (fonte) => !!(fonte === null || fonte === void 0 ? void 0 : fonte.documento_id) && !['capa', 'anexo'].includes(String(fonte.tipo_documento || ''));
exports.ehModeloDeEstilo = ehModeloDeEstilo;
exports.SISTEMA_GUIA = [
    'ANÁLISE PRELIMINAR · GUIA DE ESTILO. Você lê pareceres de um órgão e descreve COMO os membros escrevem, para orientar quem redige uma minuta nova.',
    labSeguranca_1.REGRA_DADOS,
    'Descreva: estrutura e títulos das partes; como abre e como fecha (fórmulas usadas, com as palavras exatas); tratamento e pessoa verbal; como cita normas, decisões e documentos; tamanho e tom das frases; o que se repete em todos.',
    'Não descreva o conteúdo jurídico nem casos concretos; não copie nomes de pessoas nem números de processo. Escreva em tópicos curtos, em português, com até 3500 caracteres. Responda só com o guia.',
].join('\n');
function pedidoGuia(amostras) {
    return amostras.map((a, i) => (0, labSeguranca_1.emDocumento)(`parecer ${i + 1}`, 'acervo', `${a.titulo}\n${a.texto}`)).join('\n\n');
}
exports.SISTEMA_QUESTOES = [
    'ANÁLISE PRELIMINAR · QUESTÕES. Para cada questão da consulta, diga o que as fontes numeradas dizem.',
    labSeguranca_1.REGRA_DADOS,
    'Responda só um objeto JSON: {"questoes": [{"questao": "…", "fontes_dizem": "…", "fontes": [1, 2], "convergem": "sim|nao|parcial|sem_fontes", "lacunas": "…"}]}.',
    'fontes_dizem: até 6 frases, citando [N]. Não afirme nada que as fontes não digam. lacunas: o que falta para responder com segurança.',
].join('\n');
function lerQuestoes(t, e, total) {
    const o = (0, labApoioTriagem_1.json)(t);
    const lista = Array.isArray(o === null || o === void 0 ? void 0 : o.questoes) ? o.questoes : [];
    const lidas = lista.slice(0, 10).map((x) => {
        var _a;
        return ({
            questao: linhaLimpa(x === null || x === void 0 ? void 0 : x.questao, 1000),
            fontes_dizem: String((_a = x === null || x === void 0 ? void 0 : x.fontes_dizem) !== null && _a !== void 0 ? _a : '').trim().slice(0, 3000),
            fontes: [...new Set((Array.isArray(x === null || x === void 0 ? void 0 : x.fontes) ? x.fontes : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= total))],
            convergem: ['sim', 'nao', 'parcial', 'sem_fontes'].includes(x === null || x === void 0 ? void 0 : x.convergem) ? x.convergem : 'parcial',
            lacunas: linhaLimpa(x === null || x === void 0 ? void 0 : x.lacunas, 800),
        });
    }).filter((q) => q.questao);
    return lidas.length ? lidas : e.questoes.map((q) => ({ questao: q, fontes_dizem: '', fontes: [], convergem: 'sem_fontes', lacunas: 'A análise por questão não respondeu no formato esperado.' }));
}
exports.MAX_ROTEIRO = 14;
/**
 * Os quesitos do pedido (as questões que a pessoa confirmou ao começar o parecer, que já vêm da triagem; sem elas, os
 * quesitos e as questões implícitas do enquadramento) e depois os tópicos do parecer, sem repetir.
 */
function roteiroDaTriagem(e, questoesDoPedido) {
    const vistos = new Set();
    const itens = [];
    const por = (tipo, lista = []) => lista.forEach((t) => {
        const k = (0, labApoioTriagem_1.paraComparar)(t).replace(/^\s*(\d+|[a-z]|[ivx]+)\s*[.)-]\s*/, '').trim();
        if (k && !vistos.has(k) && itens.length < exports.MAX_ROTEIRO) {
            vistos.add(k);
            itens.push({ tipo, texto: String(t).trim() });
        }
    });
    if (questoesDoPedido.length)
        por('quesito', questoesDoPedido);
    else {
        por('quesito', e.quesitos);
        por('questao', e.questoes_implicitas);
    }
    por('topico', e.topicos_parecer);
    return { itens, devolucao: e.cenario === 'devolucao' || e.consulta === 'generica' };
}
/** O roteiro no pedido da minuta: estrutura obrigatória do parecer, ponto a ponto. */
function blocoRoteiro(r) {
    var _a;
    if (!((_a = r === null || r === void 0 ? void 0 : r.itens) === null || _a === void 0 ? void 0 : _a.length))
        return '';
    const nome = { quesito: 'Quesito', questao: 'Questão identificada na triagem', topico: 'Tópico apontado na triagem' };
    return [
        'ROTEIRO DO PARECER (da triagem desta consulta; é a estrutura obrigatória): analise PONTO A PONTO, uma parte com título próprio para cada item abaixo, na ordem. Em cada parte: os fatos que importam (com o anexo ou a página), a norma, os precedentes analisados e a aplicação ao caso, e a resposta. Nenhum item fica sem análise; o que não tiver fonte leva [FUNDAMENTAÇÃO PENDENTE: …]. A CONCLUSÃO responde cada item, na mesma ordem e numeração.',
        ...r.itens.map((x, i) => `${i + 1}. [${nome[x.tipo]}] ${x.texto}`),
        r.devolucao ? 'A triagem apontou hipótese de devolução; quem pediu escolheu o parecer sobre o conteúdo, como exceção. Analise o conteúdo normalmente e registre, em um parágrafo antes da CONCLUSÃO, os limites que a triagem apontou (o que os documentos não permitem afirmar e o que depende de diligência do órgão de execução).' : '',
    ].filter(Boolean).join('\n');
}
/** `estrutura`: a da peça em uso no módulo (skill padrão ou a que o órgão escreveu; labApoioAgentes.ts). */
function sistemaMinuta(base, guia, estrutura = '') {
    return [
        'ANÁLISE PRELIMINAR · MINUTA. Você redige a MINUTA DE PARECER PRELIMINAR de uma consulta, para um membro do órgão revisar e continuar.',
        labSeguranca_1.REGRA_DADOS,
        BASE_TEXTO[base],
        'FIDELIDADE: reaproveite as palavras exatas das fontes. Quando uma fonte já diz o que precisa ser dito, transcreva entre aspas, com o número [N] logo depois. Paráfrase também leva [N].',
        'Toda afirmação de fato, norma ou entendimento leva [N] de uma fonte; fato do caso tirado de um documento anexado à consulta leva (anexo K). Onde falta dado da consulta, escreva [COMPLETAR: o que falta]. Nunca invente número de processo, data, artigo ou nome.',
        // 10/12/2026: a minuta segue o método do parecerista (labParecerista.ts) e é só o conteúdo material.
        labParecerista_1.METODO_PARECERISTA,
        'ESTILO DO ÓRGÃO: siga a linguagem dos membros nos MODELOS DE ESTILO (vocabulário, tratamento, pessoa verbal, como citam, tamanho das frases), mas não copie deles cabeçalho, preâmbulo, identificação, ementa, fecho nem assinatura. Os modelos não são fonte: não cite [N] deles nem copie fatos deles.',
        guia ? `GUIA DE ESTILO DO ÓRGÃO (vale no que não contrariar o método acima):\n${guia}` : '',
        `Estrutura da peça: ${estrutura || labParecerista_1.ESTRUTURA_PARECERISTA} Comece pela palavra "MINUTA" (marca de texto preliminar) e passe direto ao conteúdo.`,
    ].filter(Boolean).join('\n\n');
}
//# sourceMappingURL=labApoioMotor.js.map