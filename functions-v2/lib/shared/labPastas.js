"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.origemLimpa = exports.emDescarte = exports.DESCARTE = exports.extensao = exports.parteDeNome = exports.ORGANIZAR = exports.tituloDoArquivo = exports.subpastaDe = exports.idPasta = exports.LIMITES_PASTA = exports.ENTRADA = exports.ORIGINAL_HORAS = exports.ORIGINAL_MAX_BYTES = exports.InvalidoPasta = void 0;
exports.nomeDeEntrada = nomeDeEntrada;
exports.regraPastaLimpa = regraPastaLimpa;
exports.relLimpo = relLimpo;
exports.caminhoCompleto = caminhoCompleto;
exports.textoRecebido = textoRecebido;
exports.regrasOrganizar = regrasOrganizar;
exports.propostaOrganizada = propostaOrganizada;
exports.destinoAceito = destinoAceito;
exports.semRepetir = semRepetir;
const crypto_1 = require("crypto");
const labAcervo_1 = require("./labAcervo");
const labDrive_1 = require("./labDrive");
/**
 * Pastas da rede no acervo (docs/LABORATORIO.md, seção 6.46). O original fica
 * na pasta; o Conector de PC de um computador com acesso a ela extrai o texto
 * no próprio computador e manda ao SIGO só texto e metadados. Aqui ficam as
 * regras puras: a regra da pasta e o que chega do computador (que é conferido
 * como dado de fora: caminho, tamanho e formato do texto).
 */
class InvalidoPasta extends Error {
}
exports.InvalidoPasta = InvalidoPasta;
/** Original buscado sob pedido: tamanho máximo e por quanto tempo fica no SIGO. */
exports.ORIGINAL_MAX_BYTES = 20 * 1024 * 1024;
exports.ORIGINAL_HORAS = 24;
/** Entrada SIGO (6.50): subpasta onde o computador grava, partes da entrega e quantos dias o arquivo espera o computador. */
exports.ENTRADA = { subpasta: 'Entrada SIGO', parte_bytes: 4 * 1024 * 1024, dias: 7 };
/** Nome do arquivo gravado na Entrada SIGO: só o nome (sem pasta), sem oculto nem temporário, tipo aceito pelo acervo. */
function nomeDeEntrada(v) {
    const nome = texto(String(v !== null && v !== void 0 ? v : '').split(/[\\/]/).pop(), 150).replace(/[<>:"|?*]/g, '-').replace(/[. ]+$/, '');
    if (!nome || /^[.~]/.test(nome) || !(0, labAcervo_1.mimeDoNome)(nome))
        return '';
    return nome;
}
exports.LIMITES_PASTA = {
    regras: 20, rel: 400, caminho: 300, itens_por_envio: 50, caracteres_por_doc: 3000000, paginas: 5000, blocos_por_pagina: 2000, removidos_por_envio: 500,
};
const texto = (v, max) => String(v !== null && v !== void 0 ? v : '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
function regraPastaLimpa(v) {
    const nome = texto(v === null || v === void 0 ? void 0 : v.nome, 80);
    if (!nome)
        throw new InvalidoPasta('Dê um nome à pasta (como aparece no acervo).');
    const comum = {
        colecoes_por_subpasta: (v === null || v === void 0 ? void 0 : v.colecoes_por_subpasta) !== false,
        acesso: ((v === null || v === void 0 ? void 0 : v.acesso) === 'restrito' ? 'restrito' : 'orgao'), etiquetas: (0, labAcervo_1.etiquetasLimpas)(v === null || v === void 0 ? void 0 : v.etiquetas),
        sem_ia: (v === null || v === void 0 ? void 0 : v.sem_ia) === true, analisar: (v === null || v === void 0 ? void 0 : v.analisar) === true && (v === null || v === void 0 ? void 0 : v.sem_ia) !== true, ativa: (v === null || v === void 0 ? void 0 : v.ativa) !== false,
    };
    if ((v === null || v === void 0 ? void 0 : v.origem) === 'drive') {
        // O original segue no Drive e é baixado na hora por quem vê o item: "Buscar o original" (6.47) não se aplica.
        const drive_pasta_id = (0, labDrive_1.idDaPastaDrive)((v === null || v === void 0 ? void 0 : v.drive_pasta_id) || (v === null || v === void 0 ? void 0 : v.caminho));
        if (!drive_pasta_id)
            throw new InvalidoPasta('Cole o link da pasta do Google Drive (drive.google.com/drive/folders/...).');
        return Object.assign(Object.assign({ origem: 'drive', drive_pasta_id, nome, dispositivo_id: '', caminho: (0, labDrive_1.linkDaPasta)(drive_pasta_id) }, comum), { permitir_original: false, receber_envios: false, ocr_local: false });
    }
    const dispositivo_id = /^[A-Za-z0-9_-]{1,64}$/.test(String((v === null || v === void 0 ? void 0 : v.dispositivo_id) || '')) ? String(v.dispositivo_id) : '';
    if (!dispositivo_id)
        throw new InvalidoPasta('Escolha o computador que lê a pasta.');
    const caminho = texto(v === null || v === void 0 ? void 0 : v.caminho, exports.LIMITES_PASTA.caminho);
    // Caminho absoluto: unidade do Windows (Z:\...), rede (\\servidor\...) ou Mac/Linux (/...).
    if (!/^([A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+|\/)/.test(caminho))
        throw new InvalidoPasta('Informe o caminho completo da pasta, como \\\\servidor\\acervo, Z:\\Acervo ou /mnt/acervo.');
    return Object.assign(Object.assign({ origem: 'rede', drive_pasta_id: '', nome, dispositivo_id, caminho }, comum), { permitir_original: (v === null || v === void 0 ? void 0 : v.permitir_original) === true, receber_envios: (v === null || v === void 0 ? void 0 : v.receber_envios) === true, ocr_local: (v === null || v === void 0 ? void 0 : v.ocr_local) === true });
}
/**
 * Caminho relativo vindo do computador: barras normais, sem "..", sem começar
 * por barra, de um tipo que o acervo aceita. '' = recusado.
 */
function relLimpo(v) {
    const s = String(v !== null && v !== void 0 ? v : '').replace(/\\/g, '/');
    if (!s || s.length > exports.LIMITES_PASTA.rel || /[\u0000-\u001f]/.test(s) || s.startsWith('/') || /^[A-Za-z]:/.test(s))
        return '';
    const partes = s.split('/');
    if (partes.some((p) => !p || p === '.' || p === '..'))
        return '';
    return (0, labAcervo_1.mimeDoNome)(partes.at(-1)) ? partes.join('/') : '';
}
/** Id do item no acervo: estável para o mesmo arquivo na mesma regra. */
const idPasta = (regraId, rel) => `pasta_${regraId}_${(0, crypto_1.createHash)('sha1').update(rel).digest('hex').slice(0, 24)}`;
exports.idPasta = idPasta;
/** Caminho completo para mostrar e copiar (com a barra do sistema da raiz). */
function caminhoCompleto(raiz, rel) {
    const win = /^([A-Za-z]:|\\\\)/.test(raiz);
    const sep = win ? '\\' : '/';
    return `${raiz.replace(/[\\/]+$/, '')}${sep}${win ? rel.replace(/\//g, '\\') : rel}`;
}
/** Subpasta de 1º nível do arquivo (vira coleção), ou null se está na raiz. */
const subpastaDe = (rel) => (rel.includes('/') ? rel.split('/')[0].slice(0, 80) : null);
exports.subpastaDe = subpastaDe;
/** Texto estruturado que o computador mandou, conferido e cortado nos limites. null = sem texto. */
function textoRecebido(v) {
    var _a;
    if (!v || v.versao !== 2 || !Array.isArray(v.paginas))
        return null;
    let resta = exports.LIMITES_PASTA.caracteres_por_doc;
    const paginas = [];
    for (const [i, p] of v.paginas.slice(0, exports.LIMITES_PASTA.paginas).entries()) {
        const blocos = [];
        for (const b of Array.isArray(p === null || p === void 0 ? void 0 : p.blocos) ? p.blocos.slice(0, exports.LIMITES_PASTA.blocos_por_pagina) : []) {
            if (resta <= 0)
                break;
            const t = (b === null || b === void 0 ? void 0 : b.t) === 'h' || (b === null || b === void 0 ? void 0 : b.t) === 'tabela' ? b.t : 'p';
            const s = String((_a = b === null || b === void 0 ? void 0 : b.texto) !== null && _a !== void 0 ? _a : '').slice(0, resta);
            if (!s.trim())
                continue;
            resta -= s.length;
            blocos.push(t === 'h' ? { t, texto: s, nivel: Math.min(6, Math.max(1, Number(b.nivel) || 2)) } : t === 'p' && b.lista === true ? { t, texto: s, lista: true } : { t, texto: s });
        }
        paginas.push({ n: i + 1, blocos });
    }
    return paginas.some((p) => p.blocos.length) ? { versao: 2, paginas } : null;
}
/** Título do item: o nome do arquivo sem a extensão. */
const tituloDoArquivo = (rel) => rel.split('/').at(-1).replace(/\.[^.]+$/, '').slice(0, 300) || 'documento';
exports.tituloDoArquivo = tituloDoArquivo;
// ---------------------------------------------------------------- Organizar com IA (6.55)
/** Quantos itens a proposta lê, quantos movimentos um pedido agenda e a subpasta de origem sugerida. */
exports.ORGANIZAR = { max_itens: 2000, max_aplicar: 500, origem_padrao: 'A organizar', dias_historico: 90 };
/** Pedaço de nome de arquivo ou pasta: sem caracteres que o Windows recusa, sem ponto ou espaço no fim. */
const parteDeNome = (v, max) => String(v !== null && v !== void 0 ? v : '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, '-').replace(/\s+/g, ' ').replace(/-{2,}/g, '-')
    .trim().slice(0, max).replace(/[. -]+$/, '').trim();
exports.parteDeNome = parteDeNome;
const extensao = (rel) => { var _a; return (((_a = rel.match(/\.[^./]+$/)) === null || _a === void 0 ? void 0 : _a[0]) || '').toLowerCase(); };
exports.extensao = extensao;
/**
 * Descarte (6.57): o arquivo descartado vai para esta subpasta da raiz, que o conector não lê, e o item vai para a
 * lixeira do acervo. Nada é apagado do disco; quem cuida da pasta apaga a subpasta quando quiser.
 */
exports.DESCARTE = '_Descartados SIGO';
const emDescarte = (rel) => rel === exports.DESCARTE || rel.startsWith(`${exports.DESCARTE}/`);
exports.emDescarte = emDescarte;
const PRIORIDADES = ['recentes', 'antigos', 'maiores', 'menores', 'tipo', 'caminho'];
const lista = (v, max = 50) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, 120)).filter(Boolean).slice(0, max);
const kb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.min(10000000, Math.round(Number(v))));
const dia = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const palavras = (v) => String(v !== null && v !== void 0 ? v : '').slice(0, 300);
/** Regras do Organizar com IA guardadas na pasta (6.57): filtros, prioridade, limite e descarte. A tela aplica; o servidor guarda limpas. */
function regrasOrganizar(v) {
    const f = (v === null || v === void 0 ? void 0 : v.filtros) || {};
    const d = (v === null || v === void 0 ? void 0 : v.descarte) || {};
    return {
        filtros: {
            tipos: lista(f.tipos), areas: lista(f.areas), temas: lista(f.temas), extensoes: lista(f.extensoes, 20).map((x) => x.toLowerCase().replace(/^\.?/, '.')),
            de: dia(f.de), ate: dia(f.ate), min_kb: kb(f.min_kb), max_kb: kb(f.max_kb), contem: palavras(f.contem), nao_contem: palavras(f.nao_contem),
        },
        prioridade: PRIORIDADES.includes(v === null || v === void 0 ? void 0 : v.prioridade) ? String(v.prioridade) : 'caminho',
        limite: Math.min(exports.ORGANIZAR.max_aplicar, Math.max(1, Math.round(Number(v === null || v === void 0 ? void 0 : v.limite)) || exports.ORGANIZAR.max_aplicar)),
        descarte: { duplicados: !!d.duplicados, sem_texto: !!d.sem_texto, menor_kb: kb(d.menor_kb), tipos: lista(d.tipos), nomes: palavras(d.nomes) },
        /** 6.76: arquivo sem análise da IA entra com a proposta por regra (tipo, número e data do cabeçalho). */
        usar_regra: (v === null || v === void 0 ? void 0 : v.usar_regra) === true,
    };
}
/** Subpasta de origem digitada (rel sem barras nas pontas); '' = a pasta toda. */
const origemLimpa = (v) => String(v !== null && v !== void 0 ? v : '').replace(/\\/g, '/').split('/').map((p) => p.trim()).filter((p) => p && p !== '.' && p !== '..').join('/').slice(0, 200);
exports.origemLimpa = origemLimpa;
/**
 * Caminho proposto pela análise: "{Tipo}/{AAAA-MM-DD} - {Tipo} nº {número} - {assunto}.ext".
 * A subpasta é o tipo da taxonomia do órgão (ou o tipo lido na ementa), e vira coleção. '' = sem análise.
 */
function propostaOrganizada(rel, c, e) {
    const tipo = (0, exports.parteDeNome)((c === null || c === void 0 ? void 0 : c.tipo) || (e === null || e === void 0 ? void 0 : e.tipo_documento), 60);
    const assunto = (0, exports.parteDeNome)(e === null || e === void 0 ? void 0 : e.assunto, 90);
    if (!tipo && !assunto)
        return '';
    const numero = (0, exports.parteDeNome)(e === null || e === void 0 ? void 0 : e.numero, 40).replace(/^n[º°o.]*\s*/i, '');
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String((e === null || e === void 0 ? void 0 : e.data) || '')) ? String(e.data) : '';
    const nome = (0, exports.parteDeNome)([data, [tipo, numero ? `nº ${numero}` : ''].filter(Boolean).join(' '), assunto].filter(Boolean).join(' - '), 150);
    return relLimpo(`${tipo || 'Outros'}/${nome || (0, exports.tituloDoArquivo)(rel)}${(0, exports.extensao)(rel)}`);
}
/** Destino digitado por quem revisa: caminho aceito pelo acervo e com a mesma extensão do arquivo. '' = recusado. */
function destinoAceito(de, para) {
    const partes = String(para !== null && para !== void 0 ? para : '').replace(/\\/g, '/').split('/');
    const limpo = relLimpo(partes.map((p, i) => (0, exports.parteDeNome)(p, i === partes.length - 1 ? 160 : 80)).join('/'));
    return limpo && (0, exports.extensao)(limpo) === (0, exports.extensao)(de) ? limpo : '';
}
/** Nomes repetidos na mesma proposta (sem diferença de maiúscula) ganham " (2)", " (3)"... antes da extensão. */
function semRepetir(destinos) {
    const vistos = new Set();
    return destinos.map((d) => {
        var _a;
        if (!d)
            return d;
        const ext = ((_a = d.match(/\.[^./]+$/)) === null || _a === void 0 ? void 0 : _a[0]) || '';
        const base = d.slice(0, d.length - ext.length);
        for (let n = 1;; n++) {
            const alvo = n === 1 ? d : `${base} (${n})${ext}`;
            if (!vistos.has(alvo.toLowerCase())) {
                vistos.add(alvo.toLowerCase());
                return alvo;
            }
        }
    });
}
//# sourceMappingURL=labPastas.js.map