"use strict";
// ============================================================================
// Entrada do SIM (docs/ENTRADA_SIM.md): leitura da lista de Tarefas e dos PGEAs
// do SIM (MPRS) e proposta de nova Consulta ou novo Expediente.
// ----------------------------------------------------------------------------
// A extensão do navegador (ou a própria pessoa, colando/enviando o PDF) entrega
// só TEXTO lido com o login dela no SIM; daqui sai a proposta, por regra:
//   - lerTarefas: lista de tarefas (nº do PGEA, descrição, origem, grupo,
//     escaninho, "Desde");
//   - classificar: consulta ou expediente (escaninho > descrição > documento);
//   - proporCampos: consulente, local dos fatos, data de entrada, matéria e
//     objeto, cada um com certeza e o trecho de onde saiu.
// Nada é gravado sem a pessoa revisar no formulário normal do cadastro.
// Módulo puro (sem Firestore, sem rede): roda nos testes e no servidor.
// ============================================================================
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SISTEMA_IA = exports.desfazerEntidades = exports.normalizar = exports.MATERIAS_PADRAO = exports.LIMITES = exports.SIM_PADRAO = void 0;
exports.urlValida = urlValida;
exports.configSim = configSim;
exports.paraExportar = paraExportar;
exports.deArquivo = deArquivo;
exports.materiasDoOrgao = materiasDoOrgao;
exports.tituloInstitucional = tituloInstitucional;
exports.dataBr = dataBr;
exports.lerTarefas = lerTarefas;
exports.foraDaEntrada = foraDaEntrada;
exports.classificar = classificar;
exports.lerProcedimento = lerProcedimento;
exports.documentosParaLer = documentosParaLer;
exports.municipioEm = municipioEm;
exports.proporCampos = proporCampos;
exports.pedidoIA = pedidoIA;
exports.lerRespostaIA = lerRespostaIA;
const municipiosRS_1 = require("./municipiosRS");
// Padrão do CAOCIPP; cada órgão ajusta no Painel Administrativo › Computadores do órgão › Entrada do SIM e pode exportar/importar.
exports.SIM_PADRAO = {
    ativo: false,
    listaUrl: 'https://sistemas.mp.rs.gov.br/sim/tarefas/listaTarefas2.xhtml',
    procedimentoUrl: 'https://sistemas.mp.rs.gov.br/sim-adm/procedimentos/procedimento.xhtml?procedimentoId={numero}',
    documentos: {
        ignorar: ['Encaminhamento', 'Conversão em PGEA', 'Alteração de Classificação', 'Capa', 'Certidão', 'Despacho de distribuição'],
        max: 3,
        maxPaginas: 30,
    },
    eventoEntrada: 'Encaminhamento a Órgão Interno',
    grupos: [],
    escaninhos: { consulta: ['1. Consultas'], expediente: [], fora: ['4. Parcerias'] },
    palavras: {
        consulta: [
            'solicitação de parecer', 'solicitacao de parecer', 'pedido de parecer', 'parecer', 'consulta', 'orientação',
            'orientacao', 'dúvida', 'duvida', 'questionamento', 'esclarecimento', 'pedido de análise', 'análise jurídica',
            'apoio técnico', 'apoio jurídico', 'manifestação do cao', 'subsídio', 'subsidio', 'material de apoio',
            'modelo de peça', 'minuta',
        ],
        expediente: [
            'acompanhamento', 'ofício', 'oficio', 'convite', 'evento', 'reunião', 'reuniao', 'divulgação', 'divulgacao',
            'cadastro', 'planejamento', 'relatório', 'relatorio', 'ciência', 'ciencia', 'para conhecimento', 'informação',
            'comunicação', 'comunicacao', 'destinação de bens', 'destinacao de bens', 'projeto', 'campanha', 'capacitação',
        ],
    },
    materias: [
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'ACP / TAC / FRBL', palavras: ['ação civil pública', 'termo de ajustamento', 'ajustamento de conduta', 'frbl', 'inquérito civil'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Licitações', palavras: ['licitação', 'licitacao', 'pregão', 'concorrência', 'dispensa de licitação', 'inexigibilidade', 'contrato administrativo', 'lei 14.133'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Improbidade Administrativa', palavras: ['improbidade', 'lei 8.429', 'enriquecimento ilícito', 'dano ao erário'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'ANPC', palavras: ['acordo de não persecução cível', 'anpc'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Concurso Público', palavras: ['concurso público', 'processo seletivo', 'nomeação de aprovados'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Agentes Públicos', palavras: ['servidor público', 'cargo em comissão', 'cargos em comissão', 'nepotismo', 'acumulação de cargos', 'remuneração', 'subsídio dos vereadores', 'diárias'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Emendas Parlamentares', palavras: ['emenda parlamentar', 'emendas parlamentares', 'emenda pix', 'transferência especial'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Publicidade (Promoção Pessoal)', palavras: ['promoção pessoal', 'publicidade institucional', 'publicidade oficial'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Bens Públicos', palavras: ['bem público', 'bens públicos', 'imóvel público', 'doação de imóvel', 'cessão de uso', 'permissão de uso'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Serviço Público', palavras: ['serviço público', 'concessão de serviço', 'transporte coletivo', 'saneamento'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Procuradoria Municipal', palavras: ['procuradoria municipal', 'procurador do município', 'procurador municipal'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Anticorrupção', palavras: ['lei anticorrupção', 'lei 12.846', 'acordo de leniência'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Controle da Administração Pública', palavras: ['tribunal de contas', 'controle interno', 'prestação de contas', 'portal da transparência', 'transparência'] },
        { categoria: 'Cível', subcategoria: 'Registros Públicos', palavras: ['registro civil', 'registro de imóveis', 'retificação de registro', 'cartório', 'registros públicos'] },
        { categoria: 'Cível', subcategoria: 'Família', palavras: ['alimentos', 'guarda', 'filiação', 'paternidade', 'exame de dna', 'divórcio', 'curatela', 'interdição'] },
        { categoria: 'Cível', subcategoria: 'Sucessões', palavras: ['inventário', 'herança', 'sucessão', 'testamento'] },
        { categoria: 'Cível', subcategoria: 'Contratos', palavras: ['contrato de locação', 'contrato particular', 'compra e venda'] },
        { categoria: 'Processual', subcategoria: 'Processo Civil', palavras: ['código de processo civil', 'cpc', 'competência', 'prescrição', 'intervenção do ministério público'] },
        { categoria: 'Recuperação judicial e falência', subcategoria: '', palavras: ['recuperação judicial', 'falência', 'massa falida'] },
    ],
    sistemaExpediente: 'SIM',
    maxCaracteres: 60000,
    intervaloSegundos: 3,
    esperaSegundos: 15,
    ia: { ativo: false, modelos: [] },
};
exports.LIMITES = Object.freeze({ lista: 40, palavra: 120, materias: 80, palavrasPorMateria: 40, texto: 400000, modelos: 3 });
const str = (v, max) => String(v !== null && v !== void 0 ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);
const lista = (v, padrao, max = exports.LIMITES.lista) => (Array.isArray(v)
    ? [...new Set(v.map((x) => str(x, exports.LIMITES.palavra)).filter(Boolean))].slice(0, max)
    : [...padrao]);
/** Endereço do SIM: só https. Fora disso, o padrão. */
function urlValida(v, padrao, comNumero = false) {
    const s = str(v, 400);
    try {
        const u = new URL(s.replace('{numero}', '0'));
        if (u.protocol !== 'https:')
            return padrao;
        if (comNumero && !s.includes('{numero}'))
            return padrao;
        return s;
    }
    catch (_b) {
        return padrao;
    }
}
const escolha = (v) => {
    const o = (v && typeof v === 'object' ? v : {});
    const provedor = str(o.provedor, 60);
    const modelo = str(o.modelo, 200);
    return provedor && modelo ? { provedor, modelo } : null;
};
/** Configuração gravada (ou importada de outro órgão), limpa e completa. */
function configSim(v) {
    var _b, _c, _d, _e, _f;
    const o = (v && typeof v === 'object' ? v : {});
    const P = exports.SIM_PADRAO;
    const esc = (o.escaninhos && typeof o.escaninhos === 'object') ? o.escaninhos : {};
    const pal = (o.palavras && typeof o.palavras === 'object') ? o.palavras : {};
    const ia = (o.ia && typeof o.ia === 'object') ? o.ia : {};
    const vistos = new Set();
    const modelos = (Array.isArray(ia.modelos) ? ia.modelos : []).map(escolha)
        .filter((m) => !!m && !vistos.has(`${m.provedor}::${m.modelo}`) && !!vistos.add(`${m.provedor}::${m.modelo}`))
        .slice(0, exports.LIMITES.modelos);
    const materias = Array.isArray(o.materias)
        ? o.materias.map((m) => ({
            categoria: str(m === null || m === void 0 ? void 0 : m.categoria, exports.LIMITES.palavra),
            subcategoria: str(m === null || m === void 0 ? void 0 : m.subcategoria, exports.LIMITES.palavra),
            palavras: lista(m === null || m === void 0 ? void 0 : m.palavras, [], exports.LIMITES.palavrasPorMateria),
        })).filter((m) => m.categoria && m.palavras.length).slice(0, exports.LIMITES.materias)
        : P.materias.map((m) => (Object.assign(Object.assign({}, m), { palavras: [...m.palavras] })));
    const num = (x, min, max, padrao) => {
        const n = Number(x);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
    };
    return {
        ativo: o.ativo === true,
        listaUrl: urlValida(o.listaUrl, P.listaUrl),
        procedimentoUrl: urlValida(o.procedimentoUrl, P.procedimentoUrl, true),
        documentos: {
            ignorar: lista((_b = o.documentos) === null || _b === void 0 ? void 0 : _b.ignorar, P.documentos.ignorar),
            max: num((_c = o.documentos) === null || _c === void 0 ? void 0 : _c.max, 0, 10, P.documentos.max),
            maxPaginas: num((_d = o.documentos) === null || _d === void 0 ? void 0 : _d.maxPaginas, 1, 300, P.documentos.maxPaginas),
        },
        eventoEntrada: str((_e = o.eventoEntrada) !== null && _e !== void 0 ? _e : P.eventoEntrada, exports.LIMITES.palavra),
        grupos: lista(o.grupos, P.grupos),
        escaninhos: {
            consulta: lista(esc.consulta, P.escaninhos.consulta),
            expediente: lista(esc.expediente, P.escaninhos.expediente),
            fora: lista(esc.fora, P.escaninhos.fora),
        },
        palavras: {
            consulta: lista(pal.consulta, P.palavras.consulta, 200),
            expediente: lista(pal.expediente, P.palavras.expediente, 200),
        },
        materias,
        sistemaExpediente: str((_f = o.sistemaExpediente) !== null && _f !== void 0 ? _f : P.sistemaExpediente, 60),
        maxCaracteres: num(o.maxCaracteres, 5000, 200000, P.maxCaracteres),
        intervaloSegundos: num(o.intervaloSegundos, 1, 60, P.intervaloSegundos),
        esperaSegundos: num(o.esperaSegundos, 5, 60, P.esperaSegundos),
        ia: { ativo: ia.ativo === true && modelos.length > 0, modelos },
    };
}
/** O que vai num arquivo para outro órgão: tudo, menos o liga/desliga e os modelos de IA (que são do órgão). */
function paraExportar(c) {
    const { ativo: _a, ia: _i } = c, resto = __rest(c, ["ativo", "ia"]);
    return { formato: 'sigo-entrada-sim', versao: 1, config: resto };
}
/** Arquivo exportado (de qualquer órgão) aplicado sobre a configuração atual: mantém liga/desliga e IA daqui. */
function deArquivo(arquivo, atual) {
    const a = (arquivo && typeof arquivo === 'object' ? arquivo : {});
    if (a.formato !== 'sigo-entrada-sim' || !a.config || typeof a.config !== 'object') {
        throw new Error('O arquivo não é uma configuração da Entrada do SIM exportada pelo SIGO.');
    }
    return configSim(Object.assign(Object.assign({}, a.config), { ativo: atual.ativo, ia: atual.ia }));
}
// Matérias padrão do formulário da Consulta (espelho de src/components/organization/MatterCategorySelect.jsx).
exports.MATERIAS_PADRAO = {
    'Proteção da moralidade e do patrimônio público': [
        'ACP / TAC / FRBL', 'Agentes Públicos', 'ANPC', 'Anticorrupção', 'Bens Públicos', 'Concurso Público',
        'Controle da Administração Pública', 'Emendas Parlamentares', 'Improbidade Administrativa',
        'Intervenção do Ministério Público', 'Licitações', 'Publicidade (Promoção Pessoal)', 'Procuradoria Municipal',
        'Serviço Público', 'Outros (moralidade e patrimônio público)',
    ],
    'Cível': ['Contratos', 'Família', 'Registros Públicos', 'Sucessões', 'Outros (cível)'],
    'Processual': ['Processo Civil', 'Processo Administrativo'],
    'Recuperação judicial e falência': [],
    'Matéria de outro CAO': [],
};
/** Matérias que o formulário da Consulta deste órgão aceita (as próprias, se o órgão personalizou). */
function materiasDoOrgao(org) {
    var _b;
    const ms = org === null || org === void 0 ? void 0 : org.matterSettings;
    if (!(ms === null || ms === void 0 ? void 0 : ms.custom))
        return exports.MATERIAS_PADRAO;
    const out = {};
    for (const cat of Array.isArray(ms.categories) ? ms.categories : []) {
        const k = str(cat, 200);
        if (k)
            out[k] = (Array.isArray((_b = ms.subcategories) === null || _b === void 0 ? void 0 : _b[cat]) ? ms.subcategories[cat] : []).map((s) => str(s, 200)).filter(Boolean);
    }
    return out;
}
// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------
const normalizar = (s) => String(s !== null && s !== void 0 ? s : '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
exports.normalizar = normalizar;
/** "00775.002.936/2026" e variações (com ou sem zeros, pontos). */
const RE_NUMERO = /\b(\d{3,5}\.\d{3}\.\d{3}\/\d{4})\b/;
/** Ocorrências da expressão no texto normalizado, começando no início de uma palavra ("parecer" conta em "pareceres"). */
function conta(textoNorm, palavra) {
    const p = (0, exports.normalizar)(palavra).trim();
    if (!p)
        return 0;
    const re = new RegExp(`(?<![a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    return (textoNorm.match(re) || []).length;
}
/** Trecho em volta da primeira ocorrência (para a pessoa ver de onde saiu). */
function trechoEmVolta(texto, palavra, raio = 160) {
    const i = (0, exports.normalizar)(texto).indexOf((0, exports.normalizar)(palavra));
    if (i < 0)
        return '';
    return texto.slice(Math.max(0, i - raio), i + palavra.length + raio).replace(/\s+/g, ' ').trim();
}
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'à', 'ao', 'na', 'no', 'para', 'por', 'com']);
// O SIM escreve tudo em maiúsculas: não dá para saber o que é sigla, então só estas ficam.
const SIGLAS = new Set(['CAO', 'CAOCIPP', 'CAOCÍVEL', 'MP', 'MPRS', 'PGJ', 'TJ', 'TJRS', 'TCE', 'RS', 'PP', 'IC', 'PA', 'PGEA', 'SIM', 'GAECO', 'CNJ', 'CNMP']);
/** "PROMOTORIA DE JUSTIÇA DE FREDERICO WESTPHALEN" → "Promotoria de Justiça de Frederico Westphalen". */
function tituloInstitucional(s) {
    // Já escrito com maiúsculas e minúsculas: fica como veio (siglas como "CGU" e "TCE/RS" se mantêm).
    const letras = str(s, 300).replace(/[^\p{L}]/gu, '');
    if (letras && letras !== letras.toLocaleUpperCase('pt-BR'))
        return str(s, 300);
    return str(s, 300).split(' ').map((w, i) => {
        const nu = w.replace(/[^\p{L}]/gu, '');
        if (nu && SIGLAS.has(nu.toLocaleUpperCase('pt-BR')) && nu === nu.toLocaleUpperCase('pt-BR'))
            return w;
        const l = w.toLocaleLowerCase('pt-BR');
        if (i > 0 && MINUSCULAS.has(l))
            return l;
        return l.replace(/(^|[-/(])(\p{L})/gu, (_m, a, b) => a + b.toLocaleUpperCase('pt-BR'));
    }).join(' ');
}
/** dd/mm/aa ou dd/mm/aaaa → AAAA-MM-DD (data que existe). */
function dataBr(s) {
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
    if (!m)
        return '';
    let a = Number(m[3]);
    if (m[3].length === 2)
        a += 2000;
    const d = new Date(Date.UTC(a, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCFullYear() === a && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[1])
        ? d.toISOString().slice(0, 10) : '';
}
/**
 * Lista de tarefas a partir do TEXTO da página (o que se vê; independe do HTML do SIM).
 * Cada tarefa: [tipo da tarefa] / "NNNNN.NNN.NNN/AAAA — descrição" / origem / "Grupo: X" /
 * [escaninho] / situação / "Desde dd/mm/aa". O mesmo PGEA em duas tarefas vale uma vez (a mais antiga).
 */
function lerTarefas(texto) {
    const linhas = String(texto || '').slice(0, exports.LIMITES.texto).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const inicios = [];
    linhas.forEach((l, i) => { if (new RegExp(`^${RE_NUMERO.source}\\s*(?:[—–-]|$)`).test(l))
        inicios.push(i); });
    const porNumero = new Map();
    inicios.forEach((ini, k) => {
        const prox = k + 1 < inicios.length ? inicios[k + 1] - 1 : linhas.length; // a linha antes do próximo nº é o tipo da próxima tarefa
        const m = new RegExp(`^${RE_NUMERO.source}\\s*[—–-]?\\s*(.*)$`).exec(linhas[ini]);
        const bloco = linhas.slice(ini + 1, Math.max(ini + 1, prox));
        const tipoLinha = ini > 0 && !/^grupo:/i.test(linhas[ini - 1]) ? linhas[ini - 1] : '';
        const iGrupo = bloco.findIndex((l) => /^grupo\s*:/i.test(l));
        const iDesde = bloco.findIndex((l) => /^desde\b/i.test(l) || /\bdesde\s+\d{1,2}\/\d{1,2}\/\d{2,4}/i.test(l));
        const origem = iGrupo > 0 ? bloco.slice(0, iGrupo).join(' ') : (iGrupo < 0 ? (bloco[0] || '') : '');
        let escaninho = '';
        let situacao = '';
        if (iGrupo >= 0) {
            const fim = iDesde > iGrupo ? iDesde : Math.min(bloco.length, iGrupo + 3);
            const meio = bloco.slice(iGrupo + 1, fim);
            // Situação ("Pendente") fica logo antes do "Desde"; o que sobra entre o grupo e ela é o escaninho.
            if (iDesde > iGrupo && meio.length)
                situacao = meio.pop() || '';
            escaninho = meio.filter((l) => l.length <= 80).join(' / ');
        }
        const desdeLinha = iDesde >= 0 ? bloco[iDesde] : '';
        const t = {
            numero: m[1],
            descricao: str(m[2], 400),
            tarefa: str(tipoLinha, 120),
            origem: str(origem, 300),
            grupo: iGrupo >= 0 ? str(bloco[iGrupo].replace(/^grupo\s*:\s*/i, ''), 200) : '',
            escaninho: str(escaninho, 200),
            desde: dataBr(desdeLinha),
            situacao: str(situacao || (/pendente/i.test(desdeLinha) ? 'Pendente' : ''), 60),
        };
        const antes = porNumero.get(t.numero);
        if (!antes || (t.desde && (!antes.desde || t.desde < antes.desde)))
            porNumero.set(t.numero, antes ? Object.assign(Object.assign({}, t), { descricao: t.descricao || antes.descricao }) : t);
    });
    return [...porNumero.values()];
}
const mesmoNome = (a, b) => (0, exports.normalizar)(a).replace(/\s+/g, ' ').trim() === (0, exports.normalizar)(b).replace(/\s+/g, ' ').trim();
/** Fica de fora: grupo que o órgão não acompanha ou escaninho marcado como "fora". */
function foraDaEntrada(t, c) {
    if (c.grupos.length && !c.grupos.some((g) => mesmoNome(g, t.grupo)))
        return `Grupo ${t.grupo || '(sem grupo)'} não está na lista do órgão.`;
    const esc = c.escaninhos.fora.find((e) => t.escaninho && (0, exports.normalizar)(t.escaninho).includes((0, exports.normalizar)(e)));
    return esc ? `Escaninho "${esc}" fica fora da entrada.` : '';
}
/**
 * Escaninho com tipo → certo. Senão, palavras na descrição da tarefa (pesam 3) e no documento
 * (pesam 1): só descrição decide → provável; só documento → a conferir; empate ou nada → a conferir.
 */
function classificar(t, textoDoc, c) {
    for (const tipo of ['consulta', 'expediente']) {
        const e = c.escaninhos[tipo].find((x) => t.escaninho && (0, exports.normalizar)(t.escaninho).includes((0, exports.normalizar)(x)));
        if (e)
            return { tipo, certeza: 'certo', motivo: `Está no escaninho "${e}" do SIM.`, trecho: t.escaninho };
    }
    const desc = (0, exports.normalizar)(t.descricao);
    const doc = (0, exports.normalizar)(String(textoDoc || '').slice(0, c.maxCaracteres));
    const placar = (tipo) => {
        let d = 0;
        let x = 0;
        let pal = '';
        for (const p of c.palavras[tipo]) {
            const nd = conta(desc, p);
            const nx = conta(doc, p);
            if ((nd || nx) && !pal)
                pal = p;
            d += nd;
            x += Math.min(nx, 5);
        }
        return { d, x, total: d * 3 + x, pal };
    };
    const pc = placar('consulta');
    const pe = placar('expediente');
    if (pc.total === pe.total) {
        return { tipo: '', certeza: 'conferir', motivo: pc.total ? 'As palavras de consulta e de expediente empataram.' : 'Nenhuma palavra de consulta ou expediente apareceu.', trecho: str(t.descricao, 400) };
    }
    const [tipo, v, o] = pc.total > pe.total ? ['consulta', pc, pe] : ['expediente', pe, pc];
    // Provável só quando a descrição da tarefa decide e a vantagem é clara (o dobro); o resto, a conferir.
    const naDescricao = v.d > o.d;
    return {
        tipo,
        certeza: naDescricao && v.total >= 2 * Math.max(1, o.total) ? 'provavel' : 'conferir',
        motivo: `${naDescricao ? 'Descrição da tarefa' : 'Texto do PGEA'} fala em "${v.pal}" (${v.total} pontos contra ${o.total}).`,
        trecho: naDescricao ? str(t.descricao, 400) : trechoEmVolta(String(textoDoc || ''), v.pal),
    };
}
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const desfazerEntidades = (s) => String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    var _b;
    if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return (_b = ENTIDADES[e.toLowerCase()]) !== null && _b !== void 0 ? _b : m;
});
exports.desfazerEntidades = desfazerEntidades;
const textoDe = (s) => str((0, exports.desfazerEntidades)(String(s || '').replace(/<[^>]*>/g, ' ')), 2000);
/** Valores por índice de linha de um id "prefixo:N:sufixo" (conteúdo do elemento ou de um atributo). */
function porLinha(html, prefixo, sufixo, atributo) {
    var _b, _c;
    const id = `${prefixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+):${sufixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
    const re = atributo
        ? new RegExp(`<[a-z]+[^>]*\\bid="${id}"[^>]*>`, 'gi')
        : new RegExp(`<([a-z]+)[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</\\1>`, 'gi');
    const out = new Map();
    for (const m of html.matchAll(re)) {
        const i = Number(m[1 + (atributo ? 0 : 1)]);
        const v = atributo ? ((_c = (_b = new RegExp(`\\b${atributo}="([^"]*)"`, 'i').exec(m[0])) === null || _b === void 0 ? void 0 : _b[1]) !== null && _c !== void 0 ? _c : '') : m[3];
        out.set(i, [...(out.get(i) || []), v]);
    }
    return out;
}
function lerProcedimento(html) {
    var _b, _c, _d;
    const h = String(html || '').slice(0, 3000000);
    const E = 'tabView:eventoTable';
    const datas = porLinha(h, E, 'outDataEvento');
    const descr = porLinha(h, E, 'pgDescricaoEvento');
    const movs = porLinha(h, E, 'linkMovimentos');
    const ordens = porLinha(h, E, 'outNumeroOrdemEvento');
    const hrefs = porLinha(h, E, 'lnkDownloadDocumento', 'href');
    const nomes = porLinha(h, E, 'outNomeDocumentoAnexado');
    const linhas = [...new Set([...datas.keys(), ...ordens.keys()])].sort((a, b) => a - b);
    const eventos = linhas.map((i) => {
        var _b, _c, _d, _e;
        return ({
            ordem: textoDe(((_b = ordens.get(i)) === null || _b === void 0 ? void 0 : _b[0]) || ''),
            data: dataBr(textoDe(((_c = datas.get(i)) === null || _c === void 0 ? void 0 : _c[0]) || '')),
            descricao: textoDe(((_d = descr.get(i)) === null || _d === void 0 ? void 0 : _d[0]) || ''),
            movimento: textoDe(((_e = movs.get(i)) === null || _e === void 0 ? void 0 : _e[0]) || ''),
            documentos: (hrefs.get(i) || []).map((href, k) => { var _b; return ({ nome: textoDe(((_b = nomes.get(i)) === null || _b === void 0 ? void 0 : _b[k]) || ''), href: (0, exports.desfazerEntidades)(href) }); }).filter((d) => d.href),
        });
    }).sort((a, b) => a.ordem.localeCompare(b.ordem));
    const S = 'tabView:sujeitos:sujeitosTable:tablefield';
    const sn = porLinha(h, S, 'nomeSujeitoOut');
    const st = porLinha(h, S, 'tipoSujeito:combo', 'value');
    const sujeitos = [...sn.keys()].sort((a, b) => a - b).map((i) => { var _b; return ({ nome: textoDe(sn.get(i)[0]), tipo: textoDe(((_b = st.get(i)) === null || _b === void 0 ? void 0 : _b[0]) || '') }); }).filter((s) => s.nome);
    const titulo = (0, exports.desfazerEntidades)(((_b = /id="[^"]*inTituloProcedimento[^"]*"[^>]*\bvalue="([^"]*)"/i.exec(h)) === null || _b === void 0 ? void 0 : _b[1])
        || ((_c = /<title>\s*SIM\s*-\s*([^<]*)<\/title>/i.exec(h)) === null || _c === void 0 ? void 0 : _c[1]) || '').trim();
    const classe = ((_d = /id="[^"]*linkClasseAssunto"[^>]*>([\s\S]*?)<\/span>/i.exec(h)) === null || _d === void 0 ? void 0 : _d[1]) || '';
    return { titulo: str(titulo, 400), classeAssunto: textoDe(classe), eventos, sujeitos };
}
/**
 * Documentos a baixar: do evento mais antigo ao mais novo, sem os da lista "ignorar", até `max`, e só
 * do mesmo endereço do SIM configurado (o servidor nunca manda a extensão a outro lugar).
 */
function documentosParaLer(p, c) {
    let origem = '';
    try {
        origem = new URL(c.procedimentoUrl.replace('{numero}', '0')).origin;
    }
    catch (_b) {
        return [];
    }
    const out = [];
    for (const e of p.eventos) {
        for (const d of e.documentos) {
            if (out.length >= c.documentos.max)
                return out;
            if (c.documentos.ignorar.some((x) => (0, exports.normalizar)(d.nome).includes((0, exports.normalizar)(x))))
                continue;
            let u;
            try {
                u = new URL(d.href, origem);
            }
            catch (_c) {
                continue;
            }
            if (u.origin !== origem || !/\/download\b/i.test(u.pathname))
                continue;
            out.push({ nome: d.nome, href: u.href, evento: `${e.ordem} ${e.movimento}`.trim() });
        }
    }
    return out;
}
const vazio = (trecho = '') => ({ valor: '', certeza: 'conferir', trecho });
/** Município do RS citado no trecho (o nome mais longo que casa, para "Santa Cruz do Sul" não virar "Santa Cruz"). */
function municipioEm(s) {
    // "Estado do Rio Grande do Sul" não é o município de Rio Grande.
    const n = ` ${(0, exports.normalizar)(s).replace(/[^a-z0-9]+/g, ' ')} `.replace(/ rio grande do sul /g, ' ');
    let melhor = '';
    for (const m of municipiosRS_1.MUNICIPIOS_RS) {
        const k = ` ${(0, exports.normalizar)(m).replace(/[^a-z0-9]+/g, ' ')} `;
        if (k.length > melhor.length + 2 && n.includes(k))
            melhor = m;
    }
    return melhor;
}
// Onde o documento costuma dizer o município dos fatos (mais forte primeiro).
const RE_LOCAL = [
    /\b(?:munic[íi]pio|prefeitura municipal|c[âa]mara (?:municipal|de vereadores)|poder executivo municipal|administra[çc][ãa]o municipal)\s+(?:de|do|da)\s+([A-ZÀ-Ý][\wÀ-ÿ' -]{2,60})/giu,
    /\b(?:promotoria de justi[çc]a(?: especializada| c[íi]vel| regional)?(?: de| da| do)?)\s+([A-ZÀ-Ý][\wÀ-ÿ' -]{2,60})/giu,
];
const RE_CONSULENTE = /\b(?:requerente|solicitante|consulente|[óo]rg[ãa]o de origem|origem|remetente)\s*:\s*([^\n;]{4,200})/iu;
/** Parágrafo do pedido: o que vem depois do vocativo ("Excelentíssimo... :") ou a frase com "solicit…/consult…". */
function paragrafoDoPedido(texto) {
    const t = String(texto || '');
    const voc = /excelent[íi]ssim[oa]\(?a?\)?[^:\n]{0,120}:\s*/iu.exec(t);
    const base = voc ? t.slice(voc.index + voc[0].length) : t;
    const frases = base.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/u);
    const i = frases.findIndex((f) => /\b(solicit|consult|parecer|orienta|an[áa]lise|esclarec|d[úu]vida|encaminh)/iu.test(f));
    if (i < 0)
        return voc ? frases.slice(0, 2).join(' ') : '';
    return frases.slice(i, i + 2).join(' ');
}
/**
 * Proposta de cadastro a partir da tarefa (lista) e do texto do PGEA (páginas/abas/PDF).
 * `categorias`: matérias que o órgão aceita (as do formulário); regra com matéria fora delas é ignorada.
 */
function proporCampos(t, textoDoc, c, categorias, proc = null) {
    const cabecalho = proc ? [proc.titulo && `Título: ${proc.titulo}`, proc.classeAssunto && `Classe / assunto: ${proc.classeAssunto}`].filter(Boolean).join('\n') : '';
    const doc = [cabecalho, String(textoDoc || '')].filter(Boolean).join('\n').slice(0, c.maxCaracteres);
    const avisos = [];
    if (!String(textoDoc || '').trim())
        avisos.push('Sem texto de documento do PGEA: a proposta saiu da lista de tarefas e da página do procedimento. Envie o PDF para completar.');
    if (String(textoDoc || '').length > c.maxCaracteres)
        avisos.push(`Foram lidos os primeiros ${c.maxCaracteres.toLocaleString('pt-BR')} caracteres do PGEA.`);
    const tipo = classificar(t, doc, c);
    // Consulente: sujeito "Requerente" do procedimento; "Requerente: …" no documento; senão a origem da tarefa.
    let consulente = vazio();
    const req = RE_CONSULENTE.exec(doc);
    const sujeito = proc === null || proc === void 0 ? void 0 : proc.sujeitos.find((s) => /requerente|solicitante|noticiante/i.test(s.tipo));
    if (sujeito)
        consulente = { valor: tituloInstitucional(sujeito.nome), certeza: 'certo', trecho: `Sujeito do PGEA: ${sujeito.nome} (${sujeito.tipo})` };
    else if (req)
        consulente = { valor: tituloInstitucional(req[1].replace(/[.;,]+$/, '')), certeza: 'certo', trecho: str(req[0], 300) };
    else if (t.origem)
        consulente = { valor: tituloInstitucional(t.origem.replace(/\.{3}$|…$/, '')), certeza: 'provavel', trecho: `Origem da tarefa no SIM: ${t.origem}` };
    // Local dos fatos: município citado com "Município de…", "Prefeitura…"; senão o da promotoria que pede.
    let local = vazio();
    for (const [k, re] of RE_LOCAL.entries()) {
        for (const fonte of [doc, `${t.descricao}\n${t.origem}\n${consulente.valor}`]) {
            re.lastIndex = 0;
            for (const m of fonte.matchAll(re)) {
                const mun = municipioEm(m[1]);
                if (mun) {
                    local = { valor: mun, certeza: k === 0 && fonte === doc ? 'certo' : 'provavel', trecho: str(m[0], 300) };
                    break;
                }
            }
            if (local.valor)
                break;
        }
        if (local.valor)
            break;
    }
    if (!local.valor) {
        const mun = municipioEm(`${t.origem} ${t.descricao}`);
        if (mun)
            local = { valor: mun, certeza: 'conferir', trecho: `${t.descricao} — ${t.origem}` };
    }
    // Data de entrada no órgão: o "Desde" da tarefa (quando chegou ao grupo).
    // Sem ele, a data do evento de entrada configurado (o mais recente) ou a do último evento.
    const br = (d) => d.split('-').reverse().join('/');
    const evEntrada = proc && c.eventoEntrada
        ? [...proc.eventos].reverse().find((e) => e.data && (0, exports.normalizar)(`${e.movimento} ${e.descricao}`).includes((0, exports.normalizar)(c.eventoEntrada)))
        : undefined;
    const ultimo = proc ? [...proc.eventos].reverse().find((e) => e.data) : undefined;
    const entrada = t.desde
        ? { valor: t.desde, certeza: 'provavel', trecho: `Tarefa pendente desde ${br(t.desde)} no SIM.` }
        : evEntrada ? { valor: evEntrada.data, certeza: 'provavel', trecho: `Evento ${evEntrada.ordem}: ${evEntrada.movimento || evEntrada.descricao} em ${br(evEntrada.data)}.` }
            : ultimo ? { valor: ultimo.data, certeza: 'conferir', trecho: `Último evento (${ultimo.ordem}) em ${br(ultimo.data)}.` }
                : vazio();
    // Matéria: regra com mais palavras (descrição pesa 3), só entre as matérias do órgão.
    const descN = (0, exports.normalizar)(t.descricao);
    const docN = (0, exports.normalizar)(doc);
    let melhor = null;
    for (const r of c.materias) {
        const subs = categorias[r.categoria];
        if (!subs || (r.subcategoria && subs.length && !subs.includes(r.subcategoria)))
            continue;
        let pontos = 0;
        let pal = '';
        let naDesc = false;
        for (const p of r.palavras) {
            const d = conta(descN, p);
            const x = Math.min(conta(docN, p), 5);
            if ((d || x) && !pal) {
                pal = p;
                naDesc = d > 0;
            }
            pontos += d * 3 + x;
        }
        if (pontos && (!melhor || pontos > melhor.pontos))
            melhor = { r, pontos, pal, naDesc };
    }
    const trechoMat = melhor ? (melhor.naDesc ? t.descricao : trechoEmVolta(doc, melhor.pal)) : '';
    const certezaMat = melhor && melhor.pontos >= 3 ? 'provavel' : 'conferir';
    const materia_categoria = melhor ? { valor: melhor.r.categoria, certeza: certezaMat, trecho: str(trechoMat, 400) } : vazio();
    const materia_subcategoria = melhor && melhor.r.subcategoria ? { valor: melhor.r.subcategoria, certeza: certezaMat, trecho: str(trechoMat, 400) } : vazio();
    // Objeto: a descrição da tarefa (sem cortes do SIM) e, havendo, a frase do pedido no documento.
    const pedido = str(paragrafoDoPedido(String(textoDoc || '').slice(0, c.maxCaracteres)), 900);
    const descLimpa = t.descricao.replace(/\s*(\.{3}|…)$/, '');
    const objeto = pedido
        ? { valor: str(`${descLimpa}. ${pedido}`, 1200), certeza: 'conferir', trecho: pedido }
        : { valor: descLimpa, certeza: 'conferir', trecho: t.descricao };
    if (/(\.{3}|…)$/.test(t.descricao))
        avisos.push('A descrição veio cortada na lista do SIM.');
    return {
        numero: t.numero,
        tipo,
        campos: { consulente, local, entrada, materia_categoria, materia_subcategoria, objeto },
        lido: { caracteres: Math.min(String(textoDoc || '').length, c.maxCaracteres), documento: !!String(textoDoc || '').trim() },
        avisos,
    };
}
// ---------------------------------------------------------------------------
// IA (segunda opinião): pedido e leitura da resposta
// ---------------------------------------------------------------------------
exports.SISTEMA_IA = [
    'Você ajuda um Centro de Apoio Operacional do Ministério Público a cadastrar pedidos que chegam pelo SIM (PGEA).',
    'Decida se o PGEA é CONSULTA (pede parecer, orientação, análise, resposta a dúvida ou material de apoio ao Centro de Apoio) ou EXPEDIENTE (demanda executiva, comunicação, acompanhamento, convite, ofício, providência administrativa, sem pergunta a responder).',
    'Use SOMENTE o texto dado. Não invente. Campo que o texto não sustenta: valor vazio.',
    'Marcas como [NOME_1] ou [CPF_1] substituem dados pessoais: mantenha-as como estão.',
    'Responda só com JSON: {"tipo":"consulta|expediente","consulente":"órgão que pede (ex.: Promotoria de Justiça de X)","local":"município do RS onde ocorreram os fatos","materia_categoria":"um valor da lista","materia_subcategoria":"um valor da lista ou vazio","objeto":"uma ou duas frases com o que se pede ao Centro de Apoio","motivo":"frase curta citando o texto"}.',
].join('\n');
function pedidoIA(t, textoDoc, categorias, max = 24000) {
    const mats = Object.entries(categorias).map(([cat, subs]) => `- ${cat}${subs.length ? `: ${subs.join(' | ')}` : ''}`).join('\n');
    return [
        `PGEA ${t.numero}. Descrição da tarefa no SIM: ${t.descricao || '-'}`,
        `Origem no SIM: ${t.origem || '-'}`,
        `Matérias aceitas (categoria: subcategorias):\n${mats}`,
        `Texto do PGEA (pode estar cortado):\n"""\n${String(textoDoc || '').slice(0, max)}\n"""`,
    ].join('\n\n');
}
/** Resposta do modelo, validada: tipo e matéria só das listas, local só município do RS. O resto cai fora. */
function lerRespostaIA(resposta, categorias) {
    const ini = resposta.indexOf('{');
    const fim = resposta.lastIndexOf('}');
    let o = {};
    try {
        o = ini >= 0 && fim > ini ? JSON.parse(resposta.slice(ini, fim + 1)) : {};
    }
    catch (_b) {
        o = {};
    }
    const tipo = ['consulta', 'expediente'].includes((0, exports.normalizar)(o.tipo)) ? (0, exports.normalizar)(o.tipo) : '';
    const cat = Object.keys(categorias).find((k) => mesmoNome(k, str(o.materia_categoria, 200))) || '';
    const sub = cat ? (categorias[cat].find((s) => mesmoNome(s, str(o.materia_subcategoria, 200))) || '') : '';
    const local = municipioEm(str(o.local, 120));
    return {
        tipo,
        consulente: str(o.consulente, 200),
        local: local && mesmoNome(local, str(o.local, 120)) ? local : '',
        materia_categoria: cat,
        materia_subcategoria: sub,
        objeto: str(o.objeto, 1200),
        motivo: str(o.motivo, 300),
    };
}
//# sourceMappingURL=simEntrada.js.map