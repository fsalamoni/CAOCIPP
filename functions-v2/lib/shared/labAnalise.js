"use strict";
/**
 * IA no acervo do Laboratório (docs/LABORATORIO.md, etapa 4): regras puras de
 * taxonomia, pedido ao modelo, leitura da resposta, estimativa de custo e
 * revisão humana. Sem Firestore; testadas em test/labAnalise.test.js.
 *
 * "Se não está configurado, não tem" (D2): sem modelo escolhido para o passo,
 * o passo não acontece; nada é preenchido por heurística.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.SITUACOES_IA = exports.MAX_PAGINAS_LEITURA = exports.TOKENS_PAGINA = exports.manterRevisado = exports.pdfSemTexto = exports.SISTEMA_LEITURA = exports.SISTEMA_ANALISE = exports.filaDeModelos = exports.CONFIG_IA_PADRAO = exports.MAX_RESERVAS = exports.TAXONOMIA_PADRAO = exports.CAMPO_CLASSIFICACAO = exports.CAMPOS_TAXONOMIA = exports.InvalidoAnalise = void 0;
exports.taxonomiaLimpa = taxonomiaLimpa;
exports.configIALimpa = configIALimpa;
exports.limiteCaracteres = limiteCaracteres;
exports.pedidoAnalise = pedidoAnalise;
exports.lerAnalise = lerAnalise;
exports.revisaoLimpa = revisaoLimpa;
exports.estimarBrl = estimarBrl;
exports.textoDaAnalise = textoDaAnalise;
class InvalidoAnalise extends Error {
}
exports.InvalidoAnalise = InvalidoAnalise;
exports.CAMPOS_TAXONOMIA = ['tipos', 'areas', 'assuntos', 'naturezas'];
exports.CAMPO_CLASSIFICACAO = { tipos: 'tipo', areas: 'area', assuntos: 'assunto', naturezas: 'natureza' };
/** Padrão ajustado ao Ministério Público; o órgão edita em Painel Administrativo › Laboratório › IA do acervo. */
exports.TAXONOMIA_PADRAO = {
    tipos: [
        'Parecer', 'Despacho', 'Decisão', 'Sentença', 'Acórdão', 'Petição inicial', 'Manifestação', 'Recomendação', 'Ofício',
        'Memorando', 'Portaria', 'Termo de ajustamento de conduta', 'Acordo de não persecução', 'Contrato', 'Convênio',
        'Termo de colaboração ou fomento', 'Edital', 'Ata', 'Relatório', 'Nota técnica', 'Legislação', 'Jurisprudência', 'Doutrina', 'Outro',
    ],
    areas: [
        'Patrimônio público e probidade', 'Licitações e contratos', 'Parcerias e terceiro setor', 'Saúde', 'Educação', 'Meio ambiente',
        'Urbanismo', 'Consumidor', 'Infância e juventude', 'Criminal', 'Cível', 'Gestão administrativa', 'Outra',
    ],
    assuntos: ['Improbidade administrativa', 'Dano ao erário', 'Contratação direta', 'Prestação de contas', 'Nepotismo', 'Transparência', 'Pessoal e concursos'],
    naturezas: ['Judicial', 'Extrajudicial', 'Administrativa interna', 'Normativa', 'Doutrinária'],
};
const item = (x) => String(x !== null && x !== void 0 ? x : '').trim().replace(/\s+/g, ' ').slice(0, 80);
const lista = (v, max = 200) => (Array.isArray(v) ? [...new Set(v.map(item).filter(Boolean))].slice(0, max) : []);
function taxonomiaLimpa(v) {
    if (!v || typeof v !== 'object')
        return Object.assign({}, exports.TAXONOMIA_PADRAO);
    return { tipos: lista(v.tipos), areas: lista(v.areas), assuntos: lista(v.assuntos), naturezas: lista(v.naturezas) };
}
exports.MAX_RESERVAS = 2;
exports.CONFIG_IA_PADRAO = { leitura: null, analise: null, leitura_reservas: [], analise_reservas: [], pontos: false, automatico: false, lote: false };
const escolha = (v) => {
    const provedor = String((v === null || v === void 0 ? void 0 : v.provedor) || '').trim();
    const modelo = String((v === null || v === void 0 ? void 0 : v.modelo) || '').trim();
    return provedor && modelo && /^[a-z0-9_-]{1,40}$/.test(provedor) && modelo.length <= 200 ? { provedor, modelo } : null;
};
/** Reservas válidas: sem o principal, sem repetidas, até MAX_RESERVAS; sem principal, não há reserva. */
function reservas(principal, v) {
    if (!principal || !Array.isArray(v))
        return [];
    const vistos = new Set([`${principal.provedor}::${principal.modelo}`]);
    const saida = [];
    for (const x of v) {
        const e = escolha(x);
        const k = e && `${e.provedor}::${e.modelo}`;
        if (!e || vistos.has(k))
            continue;
        vistos.add(k);
        saida.push(e);
        if (saida.length >= exports.MAX_RESERVAS)
            break;
    }
    return saida;
}
/** Principal e reservas, na ordem de uso. */
const filaDeModelos = (principal, res) => (principal ? [principal, ...(res || [])] : []);
exports.filaDeModelos = filaDeModelos;
function configIALimpa(v) {
    const leitura = escolha(v === null || v === void 0 ? void 0 : v.leitura);
    const analise = escolha(v === null || v === void 0 ? void 0 : v.analise);
    return { leitura, analise, leitura_reservas: reservas(leitura, v === null || v === void 0 ? void 0 : v.leitura_reservas), analise_reservas: reservas(analise, v === null || v === void 0 ? void 0 : v.analise_reservas), pontos: (v === null || v === void 0 ? void 0 : v.pontos) === true, automatico: (v === null || v === void 0 ? void 0 : v.automatico) === true, lote: (v === null || v === void 0 ? void 0 : v.lote) === true };
}
/** Quantos caracteres do texto cabem no pedido, pelo contexto do modelo (padrão 32 mil tokens). */
function limiteCaracteres(contexto) {
    const ctx = Number(contexto) > 0 ? Number(contexto) : 32000;
    return Math.max(4000, Math.min(ctx, 128000) - 6000) * 3;
}
exports.SISTEMA_ANALISE = [
    'Você analisa documentos de um órgão do Ministério Público brasileiro para uma biblioteca interna.',
    'Responda APENAS com um objeto JSON válido, sem texto antes ou depois e sem bloco de código.',
    'Use só o que está no documento. Campo sem informação no documento: string vazia. Não invente números, datas, nomes nem citações.',
    'Para a classificação, escolha exatamente um valor de cada lista dada, ou null se nenhum servir.',
].join(' ');
function pedidoAnalise(a) {
    const cortado = a.texto.length > a.limite;
    const formato = {
        classificacao: { tipo: 'um de TIPOS ou null', area: 'uma de ÁREAS ou null', assunto: 'um de ASSUNTOS ou null', natureza: 'uma de NATUREZAS ou null' },
        ementa: {
            tipo_documento: '', numero: '', data: 'AAAA-MM-DD ou vazio', autor: '', destinatario: '', assunto: 'uma linha',
            sintese: 'até 5 frases', fundamentacao: 'normas e argumentos principais', conclusao: '', palavras_chave: ['até 10'],
        },
    };
    if (a.pontos)
        formato.pontos = { pessoas: [{ nome: '', papel: 'cargo ou papel no documento' }], citacoes: ['leis, artigos, súmulas e julgados citados'], pontos: [{ ponto: '', tratamento: 'como o documento tratou' }] };
    const conteudo = [
        `TIPOS: ${JSON.stringify(a.taxonomia.tipos)}`,
        `ÁREAS: ${JSON.stringify(a.taxonomia.areas)}`,
        `ASSUNTOS: ${JSON.stringify(a.taxonomia.assuntos)}`,
        `NATUREZAS: ${JSON.stringify(a.taxonomia.naturezas)}`,
        `FORMATO DA RESPOSTA: ${JSON.stringify(formato)}`,
        `TÍTULO: ${a.titulo}`,
        cortado ? `DOCUMENTO (só o início, ${a.limite} de ${a.texto.length} caracteres):` : 'DOCUMENTO:',
        a.texto.slice(0, a.limite),
    ].join('\n\n');
    return { conteudo, cortado };
}
const txt = (v, max = 4000) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const daLista = (v, valores) => {
    const s = txt(v, 200);
    return valores.find((x) => x.toLowerCase() === s.toLowerCase()) || null;
};
/** Lê a resposta do modelo: tolera bloco de código e texto em volta; confere a taxonomia. Lança se não houver JSON. */
function lerAnalise(texto, tax, comPontos) {
    const ini = texto.indexOf('{');
    const fim = texto.lastIndexOf('}');
    let j;
    try {
        j = JSON.parse(texto.slice(ini, fim + 1));
    }
    catch (_a) {
        throw new InvalidoAnalise('O modelo não devolveu a análise no formato pedido.');
    }
    if (ini < 0 || !j || typeof j !== 'object')
        throw new InvalidoAnalise('O modelo não devolveu a análise no formato pedido.');
    const c = j.classificacao || {};
    const e = j.ementa || {};
    const p = j.pontos || {};
    return {
        classificacao: { tipo: daLista(c.tipo, tax.tipos), area: daLista(c.area, tax.areas), assunto: daLista(c.assunto, tax.assuntos), natureza: daLista(c.natureza, tax.naturezas) },
        ementa: {
            tipo_documento: txt(e.tipo_documento, 120), numero: txt(e.numero, 120), data: /^\d{4}-\d{2}-\d{2}$/.test(txt(e.data)) ? txt(e.data) : '',
            autor: txt(e.autor, 300), destinatario: txt(e.destinatario, 300), assunto: txt(e.assunto, 500), sintese: txt(e.sintese), fundamentacao: txt(e.fundamentacao),
            conclusao: txt(e.conclusao), palavras_chave: (Array.isArray(e.palavras_chave) ? e.palavras_chave : []).map((x) => txt(x, 60)).filter(Boolean).slice(0, 15),
        },
        pontos: comPontos ? {
            pessoas: (Array.isArray(p.pessoas) ? p.pessoas : []).map((x) => ({ nome: txt(x === null || x === void 0 ? void 0 : x.nome, 200), papel: txt(x === null || x === void 0 ? void 0 : x.papel, 200) })).filter((x) => x.nome).slice(0, 100),
            citacoes: (Array.isArray(p.citacoes) ? p.citacoes : []).map((x) => txt(x, 300)).filter(Boolean).slice(0, 100),
            pontos: (Array.isArray(p.pontos) ? p.pontos : []).map((x) => ({ ponto: txt(x === null || x === void 0 ? void 0 : x.ponto, 600), tratamento: txt(x === null || x === void 0 ? void 0 : x.tratamento, 1200) })).filter((x) => x.ponto).slice(0, 50),
        } : null,
    };
}
exports.SISTEMA_LEITURA = 'Transcreva fielmente todo o texto da imagem, em português, mantendo parágrafos, títulos e tabelas (colunas separadas por " | "). Responda só com o texto transcrito. Se não houver texto, responda vazio.';
/** PDF sem texto de verdade (digitalizado): menos de 40 letras por página, em média. */
const pdfSemTexto = (caracteres, paginas) => paginas > 0 && caracteres / paginas < 40;
exports.pdfSemTexto = pdfSemTexto;
// ── Revisão humana ──────────────────────────────────────────────────────────
/** O que foi revisado por pessoa nunca é sobrescrito pelo reprocessamento. */
const manterRevisado = (atual, novo) => ((atual === null || atual === void 0 ? void 0 : atual.revisado) ? atual : novo);
exports.manterRevisado = manterRevisado;
function revisaoLimpa(tipo, v, tax) {
    if (tipo === 'classificacao') {
        const r = {};
        for (const k of exports.CAMPOS_TAXONOMIA) {
            const campo = exports.CAMPO_CLASSIFICACAO[k];
            const s = txt(v === null || v === void 0 ? void 0 : v[campo], 80);
            if (s && !tax[k].includes(s))
                throw new InvalidoAnalise(`"${s}" não está na taxonomia do órgão.`);
            r[campo] = s || null;
        }
        return r;
    }
    const json = JSON.stringify(Object.assign({}, (tipo === 'ementa' ? { ementa: v } : { pontos: v })));
    const lido = lerAnalise(json, tax, tipo === 'pontos');
    return (tipo === 'ementa' ? lido.ementa : lido.pontos);
}
// ── Estimativa de custo ─────────────────────────────────────────────────────
/** Tokens por página lida por imagem (entrada e saída), média conservadora. */
exports.TOKENS_PAGINA = { entrada: 1600, saida: 900 };
exports.MAX_PAGINAS_LEITURA = 100;
/** R$ estimados para analisar um documento de `caracteres` (e ler `paginasImagem` páginas por imagem). */
function estimarBrl(a) {
    let usd = 0;
    if (a.leitura && a.paginasImagem > 0) {
        const pg = Math.min(a.paginasImagem, exports.MAX_PAGINAS_LEITURA);
        usd += (pg * exports.TOKENS_PAGINA.entrada * (a.leitura.entrada || 0) + pg * exports.TOKENS_PAGINA.saida * (a.leitura.saida || 0)) / 1e6;
    }
    if (a.analise) {
        const chars = Math.min(a.caracteres + (a.paginasImagem * 2000), limiteCaracteres(a.analise.contexto));
        const entrada = Math.ceil(chars / 3.5) + 900;
        const saida = a.pontos ? 2600 : 1500;
        usd += (entrada * (a.analise.entrada || 0) + saida * (a.analise.saida || 0)) / 1e6;
    }
    return +(usd * a.dolar).toFixed(4);
}
/** Palavras de busca vindas da análise (vão para `termos` junto com o texto). */
function textoDaAnalise(c, e) {
    return [c === null || c === void 0 ? void 0 : c.tipo, c === null || c === void 0 ? void 0 : c.area, c === null || c === void 0 ? void 0 : c.assunto, c === null || c === void 0 ? void 0 : c.natureza, e === null || e === void 0 ? void 0 : e.numero, e === null || e === void 0 ? void 0 : e.autor, e === null || e === void 0 ? void 0 : e.assunto, e === null || e === void 0 ? void 0 : e.sintese, ...((e === null || e === void 0 ? void 0 : e.palavras_chave) || [])].filter(Boolean).join(' ');
}
exports.SITUACOES_IA = {
    na_fila: 'Na fila da IA', processando: 'Em análise', em_lote: 'Na análise em lote (até 24 h)', concluido: 'Analisado', erro: 'Erro na análise', nao_configurado: 'Não analisado', sem_ia: 'Fora da IA',
};
//# sourceMappingURL=labAnalise.js.map