"use strict";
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
exports.ABRIR_DO_MODULO = exports.numeroDo = exports.registrosDo = exports.linkAba = exports.linkPE = exports.sec = exports.pe = exports.AvisoFerramenta = void 0;
exports.gruposAtivos = gruposAtivos;
exports.chamarTela = chamarTela;
exports.listarPE = listarPE;
exports.idDoProcesso = idDoProcesso;
exports.acharRegistro = acharRegistro;
exports.avisosLegislacao = avisosLegislacao;
exports.consultarModulo = consultarModulo;
const https_1 = require("firebase-functions/v2/https");
const fields_1 = require("../shared/fields");
const status_1 = require("../shared/status");
const modulos_1 = require("../shared/modulos");
const vinculo_1 = require("../shared/vinculo");
const secretaria_1 = require("../shared/secretaria");
const fluxoRecursal_1 = require("../shared/fluxoRecursal");
const camposProcesso_1 = require("../shared/camposProcesso");
const panoramaModulos_1 = require("../shared/panoramaModulos");
const labFontes_1 = require("../shared/labFontes");
const labAcervo_1 = require("../shared/labAcervo");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const labLegislacao_1 = require("../shared/labLegislacao");
const labFerramentas_1 = require("../shared/labFerramentas");
/** Erro que vira aviso na trilha (a ferramenta não achou ou não pode). */
class AvisoFerramenta extends Error {
}
exports.AvisoFerramenta = AvisoFerramenta;
const LIMITE_REGISTROS = 3000;
const COL_MOD = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
const ABA = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
const UM = { consultas: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria' };
/** Grupos que valem no órgão agora (mesmas regras das abas). */
async function gruposAtivos(db, org) {
    var _a, _b, _c, _d, _e, _f;
    const flags = await (0, modulos_1.lerFlags)(db);
    const m = (0, modulos_1.modulosAtivos)(org, flags);
    const cfg = org === null || org === void 0 ? void 0 : org.moduleConfig;
    const legado = !cfg || typeof cfg !== 'object';
    const pe = ((_a = org === null || org === void 0 ? void 0 : org.secretariaConfig) === null || _a === void 0 ? void 0 : _a.enabled) === true && !(0, vinculo_1.peSuspensoPlataforma)(org);
    const grupos = {
        processo_eletronico: pe,
        fluxo_recursal: pe && (0, fluxoRecursal_1.ativoNoOrgao)(org),
        consultas: m.consultas,
        expedientes: m.expedientes,
        parcerias: m.parcerias,
        jurimetria: m.juri,
        panorama: flags.panorama_enabled === true && (flags.custom_entities === false || legado || ((_b = cfg.panorama) === null || _b === void 0 ? void 0 : _b.enabled) === true),
        calendario: flags.deadline_calendar === true && (legado || ((_c = cfg.calendar) === null || _c === void 0 ? void 0 : _c.enabled) !== false),
        estrutura: true,
        modelos: pe,
        // Legislação: serviço da plataforma (servicos/legislacao), vale em todo órgão quando está no ar.
        legislacao: !!(await (0, servicosDocumento_1.urlDoServico)('legislacao').catch(() => null)),
    };
    // 6.71: as ações sobre a IA do órgão (módulo "laboratorio" de labAcoes) valem com o Acervo ligado.
    return Object.assign(Object.assign({}, grupos), { laboratorio: ((_d = org === null || org === void 0 ? void 0 : org.laboratorio) === null || _d === void 0 ? void 0 : _d.ativo) === true && ((_f = (_e = org === null || org === void 0 ? void 0 : org.laboratorio) === null || _e === void 0 ? void 0 : _e.acervo) === null || _f === void 0 ? void 0 : _f.ativo) === true });
}
/** Chama uma function da tela com a identidade de quem perguntou. */
async function chamarTela(c, fn, data) {
    try {
        return await fn.run({ data: Object.assign({ organizationId: c.orgId }, data), auth: { uid: c.uid, token: { name: c.nome } }, rawRequest: {}, acceptsStreaming: false });
    }
    catch (e) {
        if (e instanceof https_1.HttpsError)
            throw new AvisoFerramenta(e.message);
        throw e;
    }
}
const pe = async (c, data) => chamarTela(c, (await Promise.resolve().then(() => require('../secretaria/processos'))).secretariaProcesso, data);
exports.pe = pe;
const sec = async (c, data) => chamarTela(c, (await Promise.resolve().then(() => require('../secretaria/config'))).secretariaConfig, data);
exports.sec = sec;
const linkPE = (c, id) => `/ProcessoEletronico?org=${encodeURIComponent(c.orgId)}${id ? `&p=${encodeURIComponent(id)}` : ''}`;
exports.linkPE = linkPE;
const linkAba = (c, aba, id) => `/Organization?id=${encodeURIComponent(c.orgId)}&tab=${aba}${id ? `&abrir=${encodeURIComponent(id)}` : ''}`;
exports.linkAba = linkAba;
const avisoRestritos = (n) => (n ? `\n(${n} com sigilo ou acesso restrito ficaram de fora: o órgão não liberou o envio deles à IA.)` : '');
// ---------------------------------------------------------------- Processo Eletrônico
/** Os processos que a pessoa vê (até 1.000 mais recentes), pela mesma lista da tela. */
async function listarPE(c, escopo) {
    const out = [];
    let cursor = null;
    // ponytail: 5 páginas de 200 (os 1.000 mais recentes); busca mais funda por número usa pe_abrir.
    for (let i = 0; i < 5; i++) {
        const r = await (0, exports.pe)(c, Object.assign(Object.assign({ action: 'listar', limite: 200 }, (cursor ? { cursor } : {})), (escopo ? { escopo } : {})));
        out.push(...(r.processos || []));
        if (!r.mais || !r.cursor)
            break;
        cursor = r.cursor;
    }
    return out;
}
const linhaPE = (p) => {
    var _a;
    return [
        p.numero, p.assunto, labFontes_1.NOME_SITUACAO_PE[p.status] || p.status, p.fase_nome ? `fase ${p.fase_nome}` : '',
        p.urgente ? 'URGENTE' : '', p.proximo_vencimento ? `próximo prazo ${String(p.proximo_vencimento).slice(0, 10)}` : '',
        ((_a = p.partes_nomes) === null || _a === void 0 ? void 0 : _a.length) ? `partes: ${p.partes_nomes.join(', ')}` : '',
    ].filter(Boolean).join(' | ');
};
async function peBuscar(c, a) {
    const todos = await listarPE(c);
    let fora = 0;
    const achados = todos.filter((p) => {
        if (a.situacao && (0, labFerramentas_1.norm)(p.status) !== (0, labFerramentas_1.norm)(a.situacao) && (0, labFerramentas_1.norm)(labFontes_1.NOME_SITUACAO_PE[p.status]) !== (0, labFerramentas_1.norm)(a.situacao))
            return false;
        if (!(0, labFerramentas_1.casa)(a.texto, [p.numero, p.assunto, p.partes_resumo, p.campos_resumo, p.tipo_nome, p.fase_nome].join(' ')))
            return false;
        if (p.sigilo === 'restrito' && !c.restrito) {
            fora++;
            return false;
        }
        return true;
    });
    const lista = achados.slice(0, labFerramentas_1.MAX_ITENS);
    return {
        titulo: `Processo Eletrônico: ${a.texto ? `"${a.texto}"` : 'processos'}${a.situacao ? ` (${a.situacao})` : ''}`,
        texto: (0, labFerramentas_1.cortar)(`${achados.length} processo(s) encontrados entre os ${todos.length} mais recentes que você vê${achados.length > lista.length ? `; os ${lista.length} primeiros` : ''}:\n${lista.map((p) => `- ${linhaPE(p)}`).join('\n') || '(nenhum)'}${avisoRestritos(fora)}`),
        link: lista.length === 1 ? (0, exports.linkPE)(c, lista[0].id) : (0, exports.linkPE)(c),
    };
}
async function idDoProcesso(c, ref) {
    if (!ref)
        throw new AvisoFerramenta('Diga o número do processo.');
    if (/^[A-Za-z0-9_-]{1,128}$/.test(ref)) {
        const s = await c.db.collection('secProcessos').doc(ref).get();
        if (s.exists && s.get('organization_id') === c.orgId)
            return ref;
    }
    const alvo = (0, labFerramentas_1.numeroNorm)(ref);
    const todos = await listarPE(c);
    const p = todos.find((x) => (0, labFerramentas_1.numeroNorm)(x.numero) === alvo) || todos.find((x) => alvo.length >= 3 && (0, labFerramentas_1.numeroNorm)(x.numero).includes(alvo));
    if (!p)
        throw new AvisoFerramenta(`Não achei o processo "${ref}" entre os que você vê.`);
    return String(p.id);
}
/** Texto de um documento do módulo (editor ou arquivo), cortado. */
async function textoDe(d) {
    const { textoDoDocumento } = await Promise.resolve().then(() => require('./fontes'));
    const t = await textoDoDocumento(d).catch(() => null);
    return t ? (0, labAcervo_1.paraTexto)(t).trim() : '';
}
const escolherDoc = (docs, q) => docs.find((d) => d.id === q) || docs.find((d) => (0, labFerramentas_1.norm)(d.titulo) === (0, labFerramentas_1.norm)(q)) || docs.find((d) => (0, labFerramentas_1.casa)(q, String(d.titulo || '')));
async function peAbrir(c, a) {
    const id = await idDoProcesso(c, a.registro);
    const r = await (0, exports.pe)(c, { action: 'obter', id });
    const p = r.processo;
    if (p.sigilo === 'restrito' && !c.restrito)
        throw new AvisoFerramenta(`O processo ${p.numero} tem sigilo restrito: o órgão não liberou o envio dele à IA.`);
    const unidade = p.unidade_atual ? (await c.db.collection('secUnidades').doc(String(p.unidade_atual)).get()).get('nome') : '';
    const docs = (r.documentos || []);
    if (a.documento) {
        const d = escolherDoc(docs, a.documento);
        if (!d)
            throw new AvisoFerramenta(`O processo ${p.numero} não tem documento "${a.documento}" que você veja.`);
        const bruto = (await c.db.collection('secProcessos').doc(id).collection('documentos').doc(d.id).get()).data() || {};
        const texto = await textoDe(bruto);
        return {
            titulo: `${p.numero}: ${d.titulo}`,
            texto: (0, labFerramentas_1.cortar)(`Documento "${d.titulo}" (${d.tipo || 'documento'}, ${d.status === 'juntado' ? `juntado em ${String(d.juntado_em || '').slice(0, 10)}` : d.status}) do processo ${p.numero}:\n\n${texto || '(sem texto legível: imagem ou arquivo que não se lê como texto)'}`),
            link: (0, exports.linkPE)(c, id),
        };
    }
    const prazos = (p.prazos || []).filter((x) => x.status === 'aberto').map((x) => `${String(x.vence_em).slice(0, 10)} — ${x.descricao}`);
    const movs = (r.movimentos || []).slice(-10).map((m) => `${String(m.em || '').slice(0, 10)} ${m.descricao}${m.autor_nome ? ` (${m.autor_nome})` : ''}`);
    const texto = [
        (0, labFerramentas_1.ficha)([
            ['Processo', p.numero], ['Tipo', p.tipo_nome], ['Rito', p.rito_nome], ['Assunto', p.assunto], ['Descrição', p.descricao],
            ['Situação', labFontes_1.NOME_SITUACAO_PE[p.status] || p.status], ['Fase', p.fase_nome], ['Unidade', unidade], ['Urgente', p.urgente ? 'sim' : ''],
            ['Autuação', String(p.autuado_em || '').slice(0, 10)],
            ['Partes', (p.partes || []).map((x) => [x.nome, x.polo].filter(Boolean).join(', ')).filter(Boolean).join('; ')],
            ...(p.campos || []).filter((x) => { var _a; return !((_a = x.ref) === null || _a === void 0 ? void 0 : _a.restrito); }).map((x) => [String(x.rotulo || x.id), (0, camposProcesso_1.valorTexto)(x)]),
        ]),
        prazos.length ? `Prazos abertos:\n${prazos.map((x) => `- ${x}`).join('\n')}` : 'Prazos abertos: nenhum.',
        movs.length ? `Últimos andamentos:\n${movs.map((x) => `- ${x}`).join('\n')}` : '',
        docs.length ? `Documentos (para ler um, peça de novo com "documento"):\n${docs.map((d) => `- ${d.titulo} (${d.tipo || 'documento'}, ${d.status}${d.juntado_em ? ` ${String(d.juntado_em).slice(0, 10)}` : ''}) id ${d.id}`).join('\n')}` : 'Documentos: nenhum que você veja.',
    ].filter(Boolean).join('\n\n');
    return { titulo: `Processo ${p.numero}`, texto: (0, labFerramentas_1.cortar)(texto), link: (0, exports.linkPE)(c, id) };
}
async function pePrazos(c, a) {
    const hoje = (0, secretaria_1.hojeBrasil)();
    const meus = await listarPE(c, 'caixa');
    const linhas = [];
    let fora = 0;
    for (const p of meus) {
        if (p.sigilo === 'restrito' && !c.restrito) {
            fora++;
            continue;
        }
        for (const x of (p.prazos_abertos || [])) {
            const d = String(x.vence_em || '').slice(0, 10);
            if (d < hoje && d)
                linhas.push([d, `VENCIDO ${d} — ${p.numero}: ${x.descricao}`]);
            else if ((0, labFerramentas_1.venceEntre)(d, hoje, a.dias))
                linhas.push([d, `${d} — ${p.numero}: ${x.descricao}`]);
        }
    }
    linhas.sort((x, y) => x[0].localeCompare(y[0]));
    return {
        titulo: `Prazos do Processo Eletrônico (${a.dias} dias)`,
        texto: (0, labFerramentas_1.cortar)(`Hoje: ${hoje}. Prazos abertos nos processos com você ou sua unidade (vencidos e até ${a.dias} dias):\n${linhas.map((l) => `- ${l[1]}`).join('\n') || '(nenhum)'}${avisoRestritos(fora)}`),
        link: (0, exports.linkPE)(c),
    };
}
async function fluxoBuscar(c, a) {
    const r = await (0, exports.pe)(c, { action: 'listarFluxo' });
    const cfg = (0, fluxoRecursal_1.configDe)(c.org);
    const nomeCol = new Map(cfg.colunas.map((x) => [x.id, x.nome]));
    let fora = 0;
    const casos = (r.casos || []).filter((x) => {
        if (x.sigilo === 'restrito' && !c.restrito) {
            fora++;
            return false;
        }
        return true;
    }).map((x) => (Object.assign(Object.assign({}, x), { coluna_nome: nomeCol.get(String(x.coluna)) || x.fase_nome || '(sem coluna)' })));
    const achados = casos.filter((x) => (!a.coluna || (0, labFerramentas_1.norm)(x.coluna_nome) === (0, labFerramentas_1.norm)(a.coluna) || (0, labFerramentas_1.casa)(a.coluna, x.coluna_nome))
        && (0, labFerramentas_1.casa)(a.texto, [x.numero, x.assunto, x.fase_nome, ...(x.campos || []).map((k) => k.texto)].join(' ')));
    const lista = achados.slice(0, labFerramentas_1.MAX_ITENS);
    return {
        titulo: `Fluxo Recursal${a.texto ? `: "${a.texto}"` : ''}${a.coluna ? ` (${a.coluna})` : ''}`,
        texto: (0, labFerramentas_1.cortar)([
            `${casos.length} caso(s) em andamento que você vê${r.truncado ? ' (lista cortada no limite do painel)' : ''}.`,
            (0, labFerramentas_1.textoContagem)('Por coluna', (0, labFerramentas_1.contar)(casos.map((x) => x.coluna_nome))),
            `${achados.length} combinam com o pedido${achados.length > lista.length ? `; os ${lista.length} primeiros` : ''}:\n${lista.map((x) => `- ${x.numero} | ${x.assunto || ''} | ${x.coluna_nome} | fase ${x.fase_nome}${x.urgente ? ' | URGENTE' : ''}${x.proximo_vencimento ? ` | prazo ${String(x.proximo_vencimento).slice(0, 10)}` : ''}`).join('\n') || '(nenhum)'}`,
        ].filter(Boolean).join('\n\n') + avisoRestritos(fora)),
        link: `/Organization?id=${encodeURIComponent(c.orgId)}&tab=fluxo-recursal-painel`,
    };
}
// ponytail: lê até 3.000 registros por chamada, sem ordem; trocar por busca indexada se o órgão passar disso.
const registrosDo = async (c, m) => (await c.db.collection(COL_MOD[m]).where('organization_id', '==', c.orgId).limit(LIMITE_REGISTROS).get()).docs.map((s) => ({ id: s.id, d: s.data() }));
exports.registrosDo = registrosDo;
const situacaoDe = (m, d) => (m === 'parcerias' ? (0, status_1.calculateParceriaStatus)(d) : (0, status_1.calculateStatus)(d));
const numeroDo = (m, d) => String((m === 'consultas' ? (0, fields_1.getSmartField)(d, 'process_number') : m === 'expedientes' ? d.expediente_number : d.pgea || d.partnership_number) || 'sem número');
exports.numeroDo = numeroDo;
const resumoDo = (m, id, d) => {
    const l = (0, panoramaModulos_1.linhaDoRegistro)(m, id, d, false);
    const obj = m === 'parcerias' ? l['Objeto'] || l['Assunto'] : l['Objeto'];
    return [(0, exports.numeroDo)(m, d), l['Situação'], obj, m === 'consultas' ? l['Consulente'] : m === 'parcerias' ? l['Partes'] : l['Origem'], l['Responsável'] ? `resp. ${l['Responsável']}` : '', l['Entrada'] ? `entrada ${l['Entrada']}` : '', l['Urgente'] === 'Sim' ? 'URGENTE' : '']
        .filter((x) => x !== undefined && x !== null && String(x).trim()).map((x) => String(x).slice(0, 160)).join(' | ');
};
async function quadroBuscar(c, m, a) {
    const todos = await (0, exports.registrosDo)(c, m);
    let fora = 0;
    const vivos = todos.filter((x) => { if ((0, labFontes_1.restrito)(m, x.d) && !c.restrito) {
        fora++;
        return false;
    } return true; });
    const achados = vivos.filter((x) => {
        const l = (0, panoramaModulos_1.linhaDoRegistro)(m, x.id, x.d, false);
        if (a.situacao && !(0, labFerramentas_1.casa)(a.situacao, String(l['Situação'] || situacaoDe(m, x.d))))
            return false;
        return (0, labFerramentas_1.casa)(a.texto, Object.values(l).join(' '));
    });
    const lista = achados.slice(0, labFerramentas_1.MAX_ITENS);
    const nome = { consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' }[m];
    return {
        titulo: `${nome}${a.texto ? `: "${a.texto}"` : ''}${a.situacao ? ` (${a.situacao})` : ''}`,
        texto: (0, labFerramentas_1.cortar)([
            `${vivos.length} registro(s) no órgão${todos.length >= LIMITE_REGISTROS ? ` (lidos os primeiros ${LIMITE_REGISTROS})` : ''}.`,
            (0, labFerramentas_1.textoContagem)('Por situação', (0, labFerramentas_1.contar)(vivos.map((x) => String((0, panoramaModulos_1.linhaDoRegistro)(m, x.id, x.d, false)['Situação'] || '')))),
            `${achados.length} combinam com o pedido${achados.length > lista.length ? `; os ${lista.length} primeiros` : ''} (número | situação | objeto | ...):\n${lista.map((x) => `- ${resumoDo(m, x.id, x.d)} (id ${x.id})`).join('\n') || '(nenhum)'}`,
        ].filter(Boolean).join('\n\n') + avisoRestritos(fora)),
        link: lista.length === 1 ? (0, exports.linkAba)(c, ABA[m], lista[0].id) : (0, exports.linkAba)(c, ABA[m]),
    };
}
/** Registro do quadro pelo id ou pelo número (o original antes do aditivo); restrito só com a marcação do órgão. */
async function acharRegistro(c, m, ref) {
    if (!ref)
        throw new AvisoFerramenta('Diga o número ou o id do registro.');
    let alvo = null;
    if (/^[A-Za-z0-9_-]{1,128}$/.test(ref)) {
        const s = await c.db.collection(COL_MOD[m]).doc(ref).get();
        if (s.exists && s.get('organization_id') === c.orgId)
            alvo = { id: s.id, d: s.data() };
    }
    if (!alvo) {
        const n = (0, labFerramentas_1.numeroNorm)(ref);
        const todos = await (0, exports.registrosDo)(c, m);
        const igual = todos.filter((x) => (0, labFerramentas_1.numeroNorm)((0, exports.numeroDo)(m, x.d)) === n || (m === 'parcerias' && (0, labFerramentas_1.numeroNorm)(x.d.partnership_number) === n));
        // Aditivo tem o mesmo número do original: fica o original.
        alvo = igual.find((x) => !x.d.aditivo_de) || igual[0] || null;
    }
    if (!alvo)
        throw new AvisoFerramenta(`Não achei ${UM[m].toLowerCase()} "${ref}" no órgão.`);
    if ((0, labFontes_1.restrito)(m, alvo.d) && !c.restrito)
        throw new AvisoFerramenta(`${UM[m]} ${(0, exports.numeroDo)(m, alvo.d)} tem acesso restrito: o órgão não liberou o envio à IA.`);
    return alvo;
}
async function quadroAbrir(c, m, a) {
    const alvo = await acharRegistro(c, m, a.registro);
    const ref = c.db.collection(COL_MOD[m]).doc(alvo.id);
    const docs = (await ref.collection('documentos').get()).docs.map((s) => (Object.assign({ id: s.id }, s.data())));
    if (a.documento) {
        const d = escolherDoc(docs, a.documento);
        if (!d)
            throw new AvisoFerramenta(`${UM[m]} ${(0, exports.numeroDo)(m, alvo.d)} não tem o documento "${a.documento}".`);
        const texto = await textoDe(d);
        return {
            titulo: `${UM[m]} ${(0, exports.numeroDo)(m, alvo.d)}: ${d.titulo}`,
            texto: (0, labFerramentas_1.cortar)(`Documento "${d.titulo}" (${d.papel === 'anexo' ? 'anexo' : `minuta ${d.situacao || ''}`}) de ${UM[m].toLowerCase()} ${(0, exports.numeroDo)(m, alvo.d)}:\n\n${texto || '(sem texto legível)'}`),
            link: (0, exports.linkAba)(c, ABA[m], alvo.id),
        };
    }
    const l = (0, panoramaModulos_1.linhaDoRegistro)(m, alvo.id, alvo.d, false);
    const texto = [
        (0, labFerramentas_1.ficha)(Object.entries(l).filter(([k]) => k !== 'Registro no SIGO')),
        docs.length ? `Documentos (para ler um, peça de novo com "documento"):\n${docs.map((d) => `- ${d.titulo} (${d.papel === 'anexo' ? 'anexo' : `minuta ${d.situacao || ''}`}) id ${d.id}`).join('\n')}` : 'Documentos: nenhum.',
    ].join('\n\n');
    return { titulo: `${UM[m]} ${(0, exports.numeroDo)(m, alvo.d)}`, texto: (0, labFerramentas_1.cortar)(texto), link: (0, exports.linkAba)(c, ABA[m], alvo.id) };
}
// ---------------------------------------------------------------- Jurimetria e Panorama
const CAMPO_JURI = {
    comarca: (d) => d.comarca, tipo: (d) => d.tipo, resultado: (d) => d.resultado, realizacao: (d) => d.realizacao,
    promotor: (d) => d.promotor, vara: (d) => d.vara, ano: (d) => String(d.data_juri || '').slice(0, 4),
};
async function jurimetria(c, a) {
    const todos = (await c.db.collection('juris').where('organization_id', '==', c.orgId).limit(LIMITE_REGISTROS * 2).get()).docs.map((s) => s.data());
    const achados = todos.filter((d) => {
        const dj = String(d.data_juri || '');
        if (a.desde && (!dj || dj < a.desde))
            return false;
        if (a.ate && (!dj || dj > a.ate))
            return false;
        return (0, labFerramentas_1.casa)(a.texto, [d.numero_processo, d.comarca, d.tipo, d.resultado, d.realizacao, d.promotor, d.vara, d.observacoes].join(' '));
    });
    const campo = CAMPO_JURI[(0, labFerramentas_1.norm)(a.agrupar).replace(/[^a-z]/g, '')] ? (0, labFerramentas_1.norm)(a.agrupar).replace(/[^a-z]/g, '') : '';
    const recentes = [...achados].sort((x, y) => String(y.data_juri || '').localeCompare(String(x.data_juri || ''))).slice(0, 10);
    return {
        titulo: `Jurimetria${a.texto ? `: "${a.texto}"` : ''}${campo ? ` por ${campo}` : ''}`,
        texto: (0, labFerramentas_1.cortar)([
            `${achados.length} júri(s) combinam (de ${todos.length} na base)${a.desde || a.ate ? `, entre ${a.desde || 'o início'} e ${a.ate || 'hoje'}` : ''}.`,
            (0, labFerramentas_1.textoContagem)(`Por ${campo || 'resultado'}`, (0, labFerramentas_1.contar)(achados.map((d) => String(CAMPO_JURI[campo || 'resultado'](d) || '')))),
            !campo ? (0, labFerramentas_1.textoContagem)('Por realização', (0, labFerramentas_1.contar)(achados.map((d) => String(d.realizacao || '')))) : '',
            recentes.length ? `Mais recentes:\n${recentes.map((d) => `- ${d.data_juri || 's/d'} | ${d.numero_processo} | ${d.comarca || ''} | ${d.tipo || ''} | ${d.realizacao || ''} | ${d.resultado || ''}`).join('\n')}` : '',
        ].filter(Boolean).join('\n\n')),
        link: (0, exports.linkAba)(c, 'jurimetria'),
    };
}
async function panorama(c, a) {
    const bases = (await c.db.collection('panoramaBases').where('organization_id', '==', c.orgId).get()).docs.map((s) => ({ id: s.id, d: s.data() }));
    if (!bases.length)
        return { titulo: 'Panorama', texto: 'O órgão não tem bases no Panorama.', link: (0, exports.linkAba)(c, 'panorama') };
    const base = a.base ? bases.find((b) => (0, labFerramentas_1.norm)(b.d.nome) === (0, labFerramentas_1.norm)(a.base)) || bases.find((b) => (0, labFerramentas_1.casa)(a.base, String(b.d.nome || ''))) : bases.length === 1 ? bases[0] : null;
    if (!base) {
        const totais = await Promise.all(bases.map(async (b) => (Array.isArray(b.d.fonte_modulos) && b.d.fonte_modulos.length ? null
            : (await c.db.collection('panoramaRegistros').where('organization_id', '==', c.orgId).where('base_id', '==', b.id).count().get()).data().count)));
        return {
            titulo: 'Panorama: bases',
            texto: (0, labFerramentas_1.cortar)(`Bases do Panorama (peça de novo com "base" para contar por uma coluna):\n${bases.map((b, i) => `- ${b.d.nome}${b.d.descricao ? ` — ${b.d.descricao}` : ''} | ${totais[i] === null ? `ligada a ${b.d.fonte_modulos.join(', ')}` : `${totais[i]} registro(s)`} | colunas: ${(b.d.columns || []).map((x) => x.label).join(', ')}`).join('\n')}`),
            link: (0, exports.linkAba)(c, 'panorama'),
        };
    }
    const cols = (base.d.columns || []);
    // Base ligada às funcionalidades: as linhas vêm ao vivo dos módulos (sem cópia), como na tela.
    const ligada = (Array.isArray(base.d.fonte_modulos) ? base.d.fonte_modulos : []).filter((m) => panoramaModulos_1.MODULOS_PANORAMA.includes(m));
    let linhas;
    let fora = 0;
    if (ligada.length) {
        linhas = [];
        for (const m of ligada) {
            const regs = (await c.db.collection(panoramaModulos_1.COLECAO_MODULO[m]).where('organization_id', '==', c.orgId).limit(LIMITE_REGISTROS).get()).docs;
            for (const s of regs) {
                if ((0, labFontes_1.restrito)(m, s.data()) && !c.restrito) {
                    fora++;
                    continue;
                }
                linhas.push((0, panoramaModulos_1.linhaDoRegistro)(m, s.id, s.data(), ligada.length > 1));
            }
        }
    }
    else {
        const regs = (await c.db.collection('panoramaRegistros').where('organization_id', '==', c.orgId).where('base_id', '==', base.id).limit(LIMITE_REGISTROS * 2).get()).docs;
        linhas = regs.map((s) => Object.fromEntries(cols.map((k) => [k.label, (s.data().values || {})[k.key]])));
    }
    const achadas = linhas.filter((l) => (0, labFerramentas_1.casa)(a.texto, Object.values(l).map((v) => (v === null || v === undefined ? '' : String(v))).join(' ')));
    const col = a.agrupar ? cols.find((k) => (0, labFerramentas_1.norm)(k.label) === (0, labFerramentas_1.norm)(a.agrupar)) || cols.find((k) => (0, labFerramentas_1.casa)(a.agrupar, String(k.label))) : null;
    return {
        titulo: `Panorama: ${base.d.nome}${col ? ` por ${col.label}` : ''}`,
        texto: (0, labFerramentas_1.cortar)([
            `Base "${base.d.nome}"${ligada.length ? ` (ligada a ${ligada.join(', ')}, ao vivo)` : ''}: ${linhas.length} registro(s); ${achadas.length} combinam com o pedido.`,
            `Colunas: ${cols.map((k) => k.label).join(', ')}`,
            col ? (0, labFerramentas_1.textoContagem)(`Por ${col.label}`, (0, labFerramentas_1.contar)(achadas.map((l) => { var _a; return String((_a = l[col.label]) !== null && _a !== void 0 ? _a : ''); }))) : 'Para contar por uma coluna, peça de novo com "agrupar".',
        ].join('\n\n') + avisoRestritos(fora)),
        link: (0, exports.linkAba)(c, 'panorama'),
    };
}
// ---------------------------------------------------------------- Calendário, Estrutura, modelos
const DATAS_QUADRO = {
    consultas: [['distribution_date', 'Distribuição'], ['review_submission_date', 'Remessa p/ revisão'], ['review_return_date', 'Devolução da revisão'], ['archived_date', 'Arquivamento']],
    expedientes: [['distribution_date', 'Distribuição'], ['review_submission_date', 'Remessa p/ revisão'], ['review_return_date', 'Devolução da revisão'], ['archived_date', 'Arquivamento']],
    parcerias: [['signature_date', 'Assinatura'], ['end_date', 'Termo final'], ['renewal_notice_date', 'Aviso de renovação']],
};
async function calendario(c, a, ativos) {
    const hoje = (0, secretaria_1.hojeBrasil)();
    const itens = [];
    let fora = 0;
    for (const m of ['consultas', 'expedientes', 'parcerias']) {
        if (!ativos[m])
            continue;
        for (const { id, d } of await (0, exports.registrosDo)(c, m)) {
            if ((0, labFontes_1.restrito)(m, d) && !c.restrito) {
                fora++;
                continue;
            }
            for (const [campo, rot] of DATAS_QUADRO[m]) {
                const iso = (0, panoramaModulos_1.dataIso)(m === 'parcerias' ? d[campo] : (0, fields_1.getSmartField)(d, campo));
                if ((0, labFerramentas_1.venceEntre)(iso, hoje, a.dias))
                    itens.push([iso, `${iso} — ${rot}: ${UM[m]} ${(0, exports.numeroDo)(m, d)} (id ${id})`]);
            }
        }
    }
    if (ativos.processo_eletronico) {
        try {
            for (const p of await listarPE(c)) {
                if (p.sigilo === 'restrito' && !c.restrito)
                    continue;
                for (const x of (p.prazos_abertos || [])) {
                    const d = String(x.vence_em || '').slice(0, 10);
                    if ((0, labFerramentas_1.venceEntre)(d, hoje, a.dias))
                        itens.push([d, `${d} — Prazo: processo ${p.numero}, ${x.descricao}`]);
                }
            }
        }
        catch (e) {
            if (!(e instanceof AvisoFerramenta))
                throw e;
        }
    }
    itens.sort((x, y) => x[0].localeCompare(y[0]));
    return {
        titulo: `Calendário: próximos ${a.dias} dias`,
        texto: (0, labFerramentas_1.cortar)(`Hoje: ${hoje}. Datas de hoje até ${a.dias} dias:\n${itens.map((x) => `- ${x[1]}`).join('\n') || '(nada no período)'}${avisoRestritos(fora)}`),
        link: (0, exports.linkAba)(c, 'calendar'),
    };
}
async function estrutura(c, a) {
    const r = await (0, exports.sec)(c, { action: 'estrutura' });
    // Nunca e-mail: só nome e função.
    const nome = new Map((r.membros || []).map((m) => [m.uid, `${m.nome}${m.funcao ? ` (${m.funcao})` : ''}`]));
    const orgaos = (r.orgaos || []).map((o) => `${'  '.repeat(Math.max(0, (o.nivel || 1) - 1))}- ${o.nome}${o.sigla ? ` (${o.sigla})` : ''}`);
    const unidades = (r.unidades || []).filter((u) => u.ativa !== false).map((u) => {
        const equipe = (u.lotacoes || []).map((l) => `${nome.get(l.uid) || 'membro'}${l.gestor ? ' [gestor]' : ''}`);
        return `- ${u.nome}${u.sigla ? ` (${u.sigla})` : ''}${u.descricao ? ` — ${u.descricao}` : ''}: ${equipe.join('; ') || 'sem lotados'}`;
    });
    const filtradas = a.texto ? unidades.filter((u) => (0, labFerramentas_1.casa)(a.texto, u)) : unidades;
    const membros = [...nome.values()].filter((m) => (0, labFerramentas_1.casa)(a.texto, m));
    return {
        titulo: `Estrutura do órgão${a.texto ? `: "${a.texto}"` : ''}`,
        texto: (0, labFerramentas_1.cortar)([
            `Órgão: ${r.orgao || ''}`,
            orgaos.length && !a.texto ? `Órgãos internos:\n${orgaos.join('\n')}` : '',
            `Unidades e lotações${a.texto ? ' que combinam' : ''}:\n${filtradas.join('\n') || '(nenhuma)'}`,
            a.texto ? `Membros que combinam: ${membros.join('; ') || '(nenhum)'}` : `Membros ativos: ${nome.size}.`,
        ].filter(Boolean).join('\n\n')),
        link: (0, exports.linkAba)(c, 'info'),
    };
}
async function modelos(c, a) {
    const r = await (0, exports.sec)(c, { action: 'estado' });
    const lista = (r.modelos || []).filter((m) => !m.excluido && m.ativo !== false && (0, labFerramentas_1.casa)(a.texto, [m.nome, m.tipo_documento, m.descricao].join(' ')));
    return {
        titulo: `Modelos de documento${a.texto ? `: "${a.texto}"` : ''}`,
        texto: (0, labFerramentas_1.cortar)(`${lista.length} modelo(s):\n${lista.slice(0, 40).map((m) => `- ${m.nome}${m.tipo_documento ? ` (${m.tipo_documento})` : ''}${m.descricao ? ` — ${String(m.descricao).slice(0, 200)}` : ''}`).join('\n') || '(nenhum)'}`),
        link: (0, exports.linkPE)(c),
    };
}
/**
 * Roda uma operação. Recusa operação fora do catálogo, do perfil ou de módulo
 * desligado. Erro de acesso ou registro não achado volta como AvisoFerramenta.
 */
// ---------------------------------------------------------------- Legislação (docs/LEGISLACAO.md)
// Acervo público da plataforma: não lê nada do órgão, só o serviço sigo-legislacao.
async function legislacaoBuscar(a) {
    if (!a.texto)
        throw new AvisoFerramenta('Diga a lei e o artigo, ou as palavras a buscar.');
    const b = await (0, servicosDocumento_1.chamarLegislacao)('/buscar', { consulta: a.texto, uf: a.uf || undefined, limite: 8 });
    if (!b)
        throw new AvisoFerramenta('A legislação do SIGO está fora do ar agora.');
    return (0, labLegislacao_1.textoBusca)(a.texto, b);
}
async function legislacaoLer(a) {
    if (!a.caminho)
        throw new AvisoFerramenta('Diga o caminho da norma (vem na busca da legislação).');
    const l = await (0, servicosDocumento_1.chamarLegislacao)('/ler', { caminho: a.caminho, artigo: a.artigo || undefined });
    if (!l)
        throw new AvisoFerramenta(`A norma "${a.caminho}" não está no acervo de legislação.`);
    return (0, labLegislacao_1.textoLeitura)(l, a.artigo || undefined);
}
/**
 * Etapa 5 da legislação: confere "art. X da Lei N" do texto no acervo e devolve avisos
 * (artigo que não existe no texto compilado; lei revogada). Só avisa, nunca bloqueia;
 * serviço fora do ar ou erro = sem avisos. `jaAvisadas`: avisos já dados (REVOGADAS), para não repetir a lei revogada.
 */
async function avisosLegislacao(texto, jaAvisadas = []) {
    const cits = (0, labLegislacao_1.citacoesDe)(texto);
    if (!cits.length)
        return [];
    try {
        const r = await (0, servicosDocumento_1.chamarLegislacao)('/conferir', { citacoes: cits.map((_a) => {
                var { texto: _t } = _a, c = __rest(_a, ["texto"]);
                return c;
            }) });
        return ((r === null || r === void 0 ? void 0 : r.citacoes) || [])
            .filter((c) => !(c.situacao === 'confirmado' && jaAvisadas.some((a) => a.replace(/\./g, '').includes(`Lei ${c.numero}`))))
            .map(labLegislacao_1.avisoConferida).filter((x) => !!x);
    }
    catch (e) {
        console.warn('[legislacao] conferência das citações falhou', e === null || e === void 0 ? void 0 : e.message);
        return [];
    }
}
async function consultarModulo(c, op, a, permitidos, ativos) {
    const o = labFerramentas_1.OPERACAO.get(op);
    if (!o)
        throw new AvisoFerramenta(`A ferramenta "${op}" não existe.`);
    if (!permitidos.includes(o.grupo))
        throw new AvisoFerramenta(`A ferramenta "${op}" não está ligada neste perfil.`);
    if (!ativos[o.grupo])
        throw new AvisoFerramenta(`O módulo de "${op}" não está ligado no órgão.`);
    switch (op) {
        case 'pe_buscar': return peBuscar(c, a);
        case 'pe_abrir': return peAbrir(c, a);
        case 'pe_prazos': return pePrazos(c, a);
        case 'fluxo_buscar': return fluxoBuscar(c, a);
        case 'consultas_buscar':
        case 'expedientes_buscar':
        case 'parcerias_buscar': return quadroBuscar(c, op.split('_')[0], a);
        case 'consultas_abrir':
        case 'expedientes_abrir':
        case 'parcerias_abrir': return quadroAbrir(c, op.split('_')[0], a);
        case 'jurimetria_consultar': return jurimetria(c, a);
        case 'panorama_consultar': return panorama(c, a);
        case 'calendario': return calendario(c, a, ativos);
        case 'estrutura': return estrutura(c, a);
        case 'modelos': return modelos(c, a);
        case 'legislacao_buscar': return legislacaoBuscar(a);
        case 'legislacao_ler': return legislacaoLer(a);
        default: throw new AvisoFerramenta(`A ferramenta "${op}" não existe.`);
    }
}
/** Operação que abre o registro da tela (contexto da etapa 8), quando o grupo dele está ligado. */
exports.ABRIR_DO_MODULO = { pe: 'pe_abrir', consultas: 'consultas_abrir', expedientes: 'expedientes_abrir', parcerias: 'parcerias_abrir' };
//# sourceMappingURL=ferramentas.js.map