"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InvalidoApoio = exports.CONFIG_PADRAO = exports.LIMITES = exports.NOME_BASE = exports.BASES = exports.PERFIL_MODULO = exports.NOME_MODULO_APOIO = exports.MODULOS_LIBERADOS = exports.MODULOS_APOIO = exports.RESERVADA_APOIO = void 0;
exports.notaDoModulo = notaDoModulo;
exports.configApoio = configApoio;
exports.configApoioLimpa = configApoioLimpa;
exports.apoioConcedido = apoioConcedido;
exports.resumoApoioMes = resumoApoioMes;
exports.podePedir = podePedir;
exports.diagnostico = diagnostico;
// Análise preliminar do assistente nos registros (docs/ANALISE_PRELIMINAR.md). FUNÇÃO RESERVADA:
// só existe no órgão a que o super-admin concedeu. Regras puras, sem Firestore, para o teste rodar sem emulador.
// Nome neutro ("apoio") de propósito: o JavaScript do site é público.
const labApoioAgentes_1 = require("./labApoioAgentes");
const labApoioTriagem_1 = require("./labApoioTriagem");
/** Id da função reservada em platformConfig/laboratorio.reservadas. */
exports.RESERVADA_APOIO = 'analise_preliminar';
/** Módulos que o motor conhece. Só os de MODULOS_LIBERADOS aparecem na configuração nesta versão. */
exports.MODULOS_APOIO = ['processes', 'expedientes', 'parcerias'];
exports.MODULOS_LIBERADOS = ['processes', 'expedientes', 'parcerias'];
exports.NOME_MODULO_APOIO = { processes: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };
exports.PERFIL_MODULO = {
    processes: { fonte: 'consultas', singular: 'consulta', plural: 'consultas', peca: 'parecer', objeto: 'matter_object', categoria: 'matter_category', entrada: 'entry_date', entidade: 'process', da: 'da consulta', nesta: 'nesta consulta' },
    expedientes: { fonte: 'expedientes', singular: 'expediente', plural: 'expedientes', peca: 'minuta de resposta ou manifestação (ofício, despacho ou nota)', objeto: 'object', categoria: 'origin', entrada: 'entry_date', entidade: 'expediente', da: 'do expediente', nesta: 'neste expediente' },
    parcerias: { fonte: 'parcerias', singular: 'parceria', plural: 'parcerias', peca: 'parecer sobre a parceria (plano de trabalho, regularidade e riscos)', objeto: 'object', categoria: 'partnership_type', entrada: 'pgea_date', entidade: 'parceria', da: 'da parceria', nesta: 'nesta parceria' },
};
/**
 * Os textos dos passos foram escritos para Consultas. Nos outros módulos, esta nota vai antes deles e diz ao
 * modelo como ler "consulta" e "parecer". ponytail: nota em vez de um jogo de textos por módulo; separar se a
 * qualidade pedir.
 */
function notaDoModulo(m) {
    if (m === 'processes')
        return '';
    const p = exports.PERFIL_MODULO[m];
    return `MÓDULO: ${exports.NOME_MODULO_APOIO[m]}. Nestas instruções, leia "consulta" como "${p.singular}" (o registro deste módulo), "consultas anteriores" como "${p.plural} anteriores" e "parecer" como "${p.peca}".`;
}
exports.BASES = ['acervo', 'acervo_geral', 'acervo_web'];
exports.NOME_BASE = {
    acervo: 'Só o acervo do órgão',
    acervo_geral: 'Acervo e conhecimento geral do modelo',
    acervo_web: 'Acervo e pesquisa na web',
};
exports.LIMITES = Object.freeze({
    pessoas: 300, unidades: 100, colecoes: 10, estilo_docs: 5, guia: 6000,
    semelhantes_min: 3, semelhantes_max: 20, anos_max: 30,
    teto_analise_min: 0.2, teto_analise_max: 50, teto_mes_min: 1, teto_mes_max: 10000,
});
exports.CONFIG_PADRAO = Object.freeze({
    modulos: { processes: { ligado: false }, expedientes: { ligado: false }, parcerias: { ligado: false } },
    quem_pede: { modo: 'todos', pessoas: [], unidades: [] },
    quem_ve: 'grupo',
    base_padrao: 'acervo',
    permitir_geral: true,
    permitir_web: false,
    colecoes: [],
    periodo_anos: 0,
    max_semelhantes: 10,
    estilo: { docs: [], guia: '', skill: '' },
    profundidade: 'padrao',
    teto_analise_brl: 3,
    teto_mes_brl: 100,
    aviso_pct: 80,
    motor: (0, labApoioAgentes_1.configMotor)(null),
    triagem: (0, labApoioTriagem_1.configTriagem)(null),
});
class InvalidoApoio extends Error {
}
exports.InvalidoApoio = InvalidoApoio;
const ids = (v, max) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, max);
const num = (v, padrao, min, max, casas = 2) => {
    const n = Number(v);
    if (!Number.isFinite(n))
        return padrao;
    const f = 10 ** casas;
    return Math.min(max, Math.max(min, Math.round(n * f) / f));
};
/** Configuração salva junto com o padrão (ausente = tudo desligado). Nunca lança. */
function configApoio(salvo) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const s = salvo || {};
    const modulos = {};
    for (const m of exports.MODULOS_APOIO)
        modulos[m] = { ligado: exports.MODULOS_LIBERADOS.includes(m) && ((_b = (_a = s.modulos) === null || _a === void 0 ? void 0 : _a[m]) === null || _b === void 0 ? void 0 : _b.ligado) === true };
    const base = exports.BASES.includes(s.base_padrao) ? s.base_padrao : 'acervo';
    const permitir_geral = s.permitir_geral !== false;
    const permitir_web = s.permitir_web === true;
    return {
        modulos,
        quem_pede: {
            modo: ((_c = s.quem_pede) === null || _c === void 0 ? void 0 : _c.modo) === 'lista' ? 'lista' : 'todos',
            pessoas: ids((_d = s.quem_pede) === null || _d === void 0 ? void 0 : _d.pessoas, exports.LIMITES.pessoas),
            unidades: ids((_e = s.quem_pede) === null || _e === void 0 ? void 0 : _e.unidades, exports.LIMITES.unidades),
        },
        quem_ve: s.quem_ve === 'todos' ? 'todos' : 'grupo',
        // A base padrão nunca pode ser uma que o órgão não permite.
        base_padrao: (base === 'acervo_geral' && !permitir_geral) || (base === 'acervo_web' && !permitir_web) ? 'acervo' : base,
        permitir_geral,
        permitir_web,
        colecoes: ids(s.colecoes, exports.LIMITES.colecoes),
        periodo_anos: num(s.periodo_anos, 0, 0, exports.LIMITES.anos_max, 0),
        max_semelhantes: num(s.max_semelhantes, 10, exports.LIMITES.semelhantes_min, exports.LIMITES.semelhantes_max, 0),
        estilo: {
            docs: ids((_f = s.estilo) === null || _f === void 0 ? void 0 : _f.docs, exports.LIMITES.estilo_docs),
            guia: String(((_g = s.estilo) === null || _g === void 0 ? void 0 : _g.guia) || '').slice(0, exports.LIMITES.guia),
            skill: typeof ((_h = s.estilo) === null || _h === void 0 ? void 0 : _h.skill) === 'string' && /^[A-Za-z0-9_-]{0,80}$/.test(s.estilo.skill) ? s.estilo.skill : '',
        },
        profundidade: s.profundidade === 'profunda' ? 'profunda' : 'padrao',
        teto_analise_brl: num(s.teto_analise_brl, 3, exports.LIMITES.teto_analise_min, exports.LIMITES.teto_analise_max),
        teto_mes_brl: num(s.teto_mes_brl, 100, exports.LIMITES.teto_mes_min, exports.LIMITES.teto_mes_max),
        aviso_pct: num(s.aviso_pct, 80, 50, 100, 0),
        motor: (0, labApoioAgentes_1.configMotor)(s.motor),
        triagem: (0, labApoioTriagem_1.configTriagem)(s.triagem),
    };
}
/** Confere o que veio da tela; recusa o que não tem conserto (em vez de corrigir calado). */
function configApoioLimpa(v) {
    var _a, _b, _c;
    if (!v || typeof v !== 'object')
        throw new InvalidoApoio('Configuração vazia.');
    if (typeof ((_a = v.estilo) === null || _a === void 0 ? void 0 : _a.guia) === 'string' && v.estilo.guia.length > exports.LIMITES.guia)
        throw new InvalidoApoio(`Guia de estilo: até ${exports.LIMITES.guia} caracteres.`);
    if (Array.isArray((_b = v.estilo) === null || _b === void 0 ? void 0 : _b.docs) && v.estilo.docs.length > exports.LIMITES.estilo_docs)
        throw new InvalidoApoio(`Documentos de estilo: até ${exports.LIMITES.estilo_docs}.`);
    if (v.base_padrao === 'acervo_web' && v.permitir_web !== true)
        throw new InvalidoApoio('Para a base padrão ser "Acervo e pesquisa na web", permita a pesquisa na web.');
    if (v.base_padrao === 'acervo_geral' && v.permitir_geral === false)
        throw new InvalidoApoio('Para a base padrão ser "Acervo e conhecimento geral", permita o conhecimento geral.');
    const longo = (x, max) => String(x !== null && x !== void 0 ? x : '').trim().length > max;
    if (labApoioAgentes_1.AGENTES_IDS.some((id) => { var _a, _b, _c; return longo((_c = (_b = (_a = v.motor) === null || _a === void 0 ? void 0 : _a.agentes) === null || _b === void 0 ? void 0 : _b[id]) === null || _c === void 0 ? void 0 : _c.instrucoes, labApoioAgentes_1.LIMITES_AGENTES.instrucoes); }))
        throw new InvalidoApoio(`Instruções de cada agente: até ${labApoioAgentes_1.LIMITES_AGENTES.instrucoes} caracteres.`);
    if (exports.MODULOS_APOIO.some((m) => { var _a, _b, _c; return longo((_c = (_b = (_a = v.motor) === null || _a === void 0 ? void 0 : _a.pecas) === null || _b === void 0 ? void 0 : _b[m]) === null || _c === void 0 ? void 0 : _c.estrutura, labApoioAgentes_1.LIMITES_AGENTES.estrutura); }))
        throw new InvalidoApoio(`Estrutura da peça: até ${labApoioAgentes_1.LIMITES_AGENTES.estrutura} caracteres.`);
    const licoes = Array.isArray((_c = v.motor) === null || _c === void 0 ? void 0 : _c.licoes) ? v.motor.licoes.filter((x) => String(x !== null && x !== void 0 ? x : '').trim()) : [];
    if (licoes.length > labApoioAgentes_1.LIMITES_AGENTES.licoes)
        throw new InvalidoApoio(`Lições do órgão: até ${labApoioAgentes_1.LIMITES_AGENTES.licoes}.`);
    if (licoes.some((x) => longo(x, labApoioAgentes_1.LIMITES_AGENTES.licao)))
        throw new InvalidoApoio(`Cada lição: até ${labApoioAgentes_1.LIMITES_AGENTES.licao} caracteres.`);
    const erroTriagem = (0, labApoioTriagem_1.errosTriagem)(v.triagem);
    if (erroTriagem)
        throw new InvalidoApoio(erroTriagem);
    const c = configApoio(v);
    if (c.quem_pede.modo === 'lista' && !c.quem_pede.pessoas.length && !c.quem_pede.unidades.length && exports.MODULOS_APOIO.some((m) => c.modulos[m].ligado)) {
        throw new InvalidoApoio('Escolha ao menos uma pessoa ou unidade que pode pedir, ou deixe "Todos os membros".');
    }
    return c;
}
/** O órgão recebeu a função do super-admin? (`reservadas` vem de platformConfig/laboratorio). */
function apoioConcedido(reservadas, orgId) {
    var _a;
    const l = (_a = reservadas === null || reservadas === void 0 ? void 0 : reservadas[exports.RESERVADA_APOIO]) === null || _a === void 0 ? void 0 : _a.orgaos;
    return Array.isArray(l) && l.includes(orgId);
}
/** Linha "Análise preliminar" do uso do mês (labApoioMes): análises concluídas, ensaios, custo total e médio. */
function resumoApoioMes(m) {
    const analises = Number(m === null || m === void 0 ? void 0 : m.analises) || 0;
    const ensaios = Number(m === null || m === void 0 ? void 0 : m.ensaios) || 0;
    const custo_brl = +(Number(m === null || m === void 0 ? void 0 : m.custo_brl) || 0).toFixed(2);
    return { analises, ensaios, custo_brl, custo_medio_brl: analises + ensaios ? +(custo_brl / (analises + ensaios)).toFixed(2) : 0 };
}
/** A pessoa pode pedir? (`unidades`: ids das unidades em que ela está lotada.) */
function podePedir(c, uid, unidades) {
    if (c.quem_pede.modo === 'todos')
        return true;
    return c.quem_pede.pessoas.includes(uid) || unidades.some((u) => c.quem_pede.unidades.includes(u));
}
/** O que falta para a análise preliminar funcionar bem no órgão, na ordem de resolver. */
function diagnostico(e) {
    const it = (id, ok, nivel, texto, aba) => ({ id, ok, nivel, texto, aba });
    return [
        it('laboratorio', e.labAtivo && !e.bloqueio, 'obrigatorio', e.bloqueio || 'Laboratório ligado no órgão.', 'modulo'),
        it('acervo', e.acervo, 'obrigatorio', 'Acervo ligado (é a base da análise).', 'modulo'),
        it('assistente', e.assistente && e.assistentePronto, 'obrigatorio', 'Assistente ligado, com os modelos do orquestrador e do redator escolhidos.', 'assistente'),
        it('orcamento', e.orcamento, 'obrigatorio', 'Orçamento de IA do mês definido (sem orçamento, nenhuma chamada é feita).', 'orcamento'),
        it('consultas_no_acervo', e.regrasConsultas > 0 && e.itensConsultas > 0, 'recomendado', e.regrasConsultas > 0
            ? `Consultas anteriores no acervo pela fonte interna: ${e.itensConsultas} ${e.itensConsultas === 1 ? 'item' : 'itens'}.`
            : 'Fonte interna de Consultas criada, para as consultas anteriores entrarem no acervo.', 'fontes'),
        it('pareceres', e.regrasComDocumentos > 0, 'recomendado', 'A fonte interna de Consultas traz os documentos aprovados (os pareceres servem de base e de modelo de escrita).', 'fontes'),
        it('busca_sentido', e.vetores, 'recomendado', 'Busca por sentido com um modelo de vetores (acha consultas parecidas mesmo com outras palavras).', 'acervo_ia'),
        it('estilo', e.estiloDocs > 0 || e.guia, 'recomendado', 'Documentos de estilo ou guia de estilo do órgão (a minuta segue o jeito de escrever dos membros).', 'analise'),
        it('documentos_registro', e.documentosRegistro, 'recomendado', 'Documentos ligados nas Consultas (Painel › Consultas), para levar a minuta ao editor da consulta.', ''),
        it('modulo', e.moduloLigado, 'obrigatorio', 'Análise preliminar ligada em ao menos um módulo (nesta aba).', 'analise'),
    ];
}
//# sourceMappingURL=labApoio.js.map