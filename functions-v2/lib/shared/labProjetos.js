"use strict";
// ============================================================================
// Laboratório, etapa 12: projetos e memória (docs/LABORATORIO.md, seção 6.15).
// Regras puras: limpeza do projeto, da memória, do pedido "lembre que…" e da
// busca no texto das conversas. O servidor (laboratorio/projetos.ts) grava.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.casaBusca = exports.termosBusca = exports.normalBusca = exports.configMemoria = exports.memoriaDe = exports.participa = exports.sugestoesDe = exports.historicoDe = exports.MAX_HISTORICO = exports.MAX_SUGESTOES = exports.NOME_MODULO_REGISTRO = exports.MODULOS_REGISTRO = exports.LIMITES = exports.InvalidoProjeto = void 0;
exports.comHistorico = comHistorico;
exports.juntarSugestoes = juntarSugestoes;
exports.projetoLimpo = projetoLimpo;
exports.memoriaLimpa = memoriaLimpa;
exports.pedidoDeLembrar = pedidoDeLembrar;
exports.blocoMemoria = blocoMemoria;
exports.textoBuscaCom = textoBuscaCom;
class InvalidoProjeto extends Error {
}
exports.InvalidoProjeto = InvalidoProjeto;
exports.LIMITES = { docs: 20, colecoes: 3, registros: 10, membros: 100, instrucoes: 4000, memoria: 50, texto_memoria: 500, texto_busca: 30000 };
exports.MODULOS_REGISTRO = ['pe', 'consultas', 'expedientes', 'parcerias'];
exports.NOME_MODULO_REGISTRO = { pe: 'Processo Eletrônico', consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };
exports.MAX_SUGESTOES = 20;
exports.MAX_HISTORICO = 50;
const historicoDe = (v) => (Array.isArray(v) ? v : [])
    .filter((x) => typeof (x === null || x === void 0 ? void 0 : x.texto) === 'string' && x.texto.trim() && x.ate)
    .map((x) => (Object.assign(Object.assign(Object.assign({}, (0, exports.memoriaDe)([x])[0]), { ate: String(x.ate), motivo: (x.motivo === 'substituido' ? 'substituido' : 'encerrado') }), (typeof x.substituido_por === 'string' ? { substituido_por: x.substituido_por.slice(0, exports.LIMITES.texto_memoria) } : {}))))
    .slice(-exports.MAX_HISTORICO);
exports.historicoDe = historicoDe;
/** B4: o que saiu da memória (encerrado) ou mudou de texto (substituído) vai ao histórico, com a data de fim; guarda os 50 mais recentes. */
function comHistorico(historico, antes, depois, agora) {
    const novos = [];
    for (const a of antes) {
        const d = depois.find((x) => x.id === a.id);
        if (!d)
            novos.push(Object.assign(Object.assign({}, a), { ate: agora, motivo: 'encerrado' }));
        else if (d.texto !== a.texto)
            novos.push(Object.assign(Object.assign({}, a), { ate: agora, motivo: 'substituido', substituido_por: d.texto }));
    }
    return [...historico, ...novos].slice(-exports.MAX_HISTORICO);
}
/** Sugestões novas: sem repetir a memória nem as que já esperam; as mais recentes ficam quando passa do limite. */
function juntarSugestoes(memoria, atuais, novas, conversa, agora) {
    const vistos = new Set([...memoria, ...atuais].map((x) => x.texto.toLowerCase()));
    const out = [...atuais];
    for (const n of novas) {
        const texto = n.texto.slice(0, exports.LIMITES.texto_memoria);
        if (vistos.has(texto.toLowerCase()))
            continue;
        vistos.add(texto.toLowerCase());
        // B4: o fato novo que contradiz um da memória aponta qual troca (só se o item ainda vale).
        const velho = n.substitui ? memoria.find((m) => m.id === n.substitui) : undefined;
        out.push(Object.assign({ id: `s${Date.now().toString(36)}${out.length}`, texto, tipo: n.tipo, conversa, em: agora }, (velho ? { substitui: { id: velho.id, texto: velho.texto } } : {})));
    }
    return out.slice(-exports.MAX_SUGESTOES);
}
const sugestoesDe = (v) => (Array.isArray(v) ? v : [])
    .filter((x) => typeof (x === null || x === void 0 ? void 0 : x.texto) === 'string' && x.texto.trim() && x.id)
    .map((x) => { var _a; return (Object.assign({ id: String(x.id), texto: String(x.texto).slice(0, exports.LIMITES.texto_memoria), tipo: (x.tipo === 'procedimento' ? 'procedimento' : 'fato'), conversa: String(x.conversa || ''), em: String(x.em || '') }, (((_a = x.substitui) === null || _a === void 0 ? void 0 : _a.id) ? { substitui: { id: String(x.substitui.id), texto: String(x.substitui.texto || '').slice(0, exports.LIMITES.texto_memoria) } } : {}))); })
    .slice(-exports.MAX_SUGESTOES);
exports.sugestoesDe = sugestoesDe;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const linha = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const ids = (v, max) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((x) => ID.test(x)))].slice(0, max);
/** O que a tela manda ao salvar um projeto. `registros` chegam só com módulo e referência; o servidor confere e dá o título. */
function projetoLimpo(v) {
    const nome = linha(v === null || v === void 0 ? void 0 : v.nome, 120);
    if (!nome)
        throw new InvalidoProjeto('Dê um nome ao projeto.');
    const registros = [];
    for (const r of Array.isArray(v === null || v === void 0 ? void 0 : v.registros) ? v.registros : []) {
        const modulo = String((r === null || r === void 0 ? void 0 : r.modulo) || '');
        const registro = linha(r === null || r === void 0 ? void 0 : r.registro, 120);
        if (!exports.MODULOS_REGISTRO.includes(modulo) || !registro)
            continue;
        if (registros.some((x) => x.modulo === modulo && x.registro === registro))
            continue;
        registros.push({ modulo, registro, titulo: linha(r === null || r === void 0 ? void 0 : r.titulo, 200) || registro, link: typeof (r === null || r === void 0 ? void 0 : r.link) === 'string' && r.link.startsWith('/') ? r.link.slice(0, 300) : null });
    }
    if (registros.length > exports.LIMITES.registros)
        throw new InvalidoProjeto(`Até ${exports.LIMITES.registros} registros dos módulos por projeto.`);
    if (Array.isArray(v === null || v === void 0 ? void 0 : v.docs) && v.docs.length > exports.LIMITES.docs)
        throw new InvalidoProjeto(`Até ${exports.LIMITES.docs} documentos do acervo por projeto.`);
    if (Array.isArray(v === null || v === void 0 ? void 0 : v.colecoes) && v.colecoes.length > exports.LIMITES.colecoes)
        throw new InvalidoProjeto(`Até ${exports.LIMITES.colecoes} coleções por projeto.`);
    return {
        nome, descricao: linha(v === null || v === void 0 ? void 0 : v.descricao, 300),
        instrucoes: (typeof (v === null || v === void 0 ? void 0 : v.instrucoes) === 'string' ? v.instrucoes : '').replace(/\r\n/g, '\n').trim().slice(0, exports.LIMITES.instrucoes),
        docs: ids(v === null || v === void 0 ? void 0 : v.docs, exports.LIMITES.docs), colecoes: ids(v === null || v === void 0 ? void 0 : v.colecoes, exports.LIMITES.colecoes), registros,
        membros: ids(v === null || v === void 0 ? void 0 : v.membros, exports.LIMITES.membros),
    };
}
/** Quem participa: a dona e os membros marcados. */
const participa = (p, uid) => p.dono === uid || (p.membros || []).includes(uid);
exports.participa = participa;
/** Itens de memória vindos da tela: texto curto, sem repetir; os existentes mantêm id, origem e data. */
function memoriaLimpa(v, antes, agora, origemNova) {
    const lista = Array.isArray(v) ? v : [];
    if (lista.length > exports.LIMITES.memoria)
        throw new InvalidoProjeto(`Até ${exports.LIMITES.memoria} itens de memória.`);
    const out = [];
    for (const x of lista) {
        const texto = linha(x === null || x === void 0 ? void 0 : x.texto, exports.LIMITES.texto_memoria);
        if (!texto || out.some((o) => o.texto.toLowerCase() === texto.toLowerCase()))
            continue;
        // B4: sem id, o mesmo texto é o mesmo item (não vai ao histórico só por ter sido reenviado).
        const velho = antes.find((a) => a.id === (x === null || x === void 0 ? void 0 : x.id)) || ((x === null || x === void 0 ? void 0 : x.id) ? undefined : antes.find((a) => a.texto.toLowerCase() === texto.toLowerCase() && !out.some((o) => o.id === a.id)));
        out.push(velho
            ? Object.assign(Object.assign(Object.assign({}, velho), { texto }), (velho.texto !== texto ? { em: agora } : {})) : { id: `m${Date.now().toString(36)}${out.length}`, texto, origem: origemNova, em: agora });
    }
    return out;
}
/** Memória guardada (lida do banco), tolerante a dado velho. */
const memoriaDe = (v) => (Array.isArray(v) ? v : [])
    .filter((x) => typeof (x === null || x === void 0 ? void 0 : x.texto) === 'string' && x.texto.trim())
    .map((x) => (Object.assign({ id: String(x.id || ''), texto: String(x.texto).slice(0, exports.LIMITES.texto_memoria), origem: (['pessoa', 'assistente', 'orgao'].includes(x.origem) ? x.origem : 'pessoa'), em: String(x.em || '') }, (x.tipo === 'fato' || x.tipo === 'procedimento' ? { tipo: x.tipo } : {}))))
    .slice(0, exports.LIMITES.memoria);
exports.memoriaDe = memoriaDe;
/** Configuração de memória do órgão: itens do órgão e se a memória pessoal está ligada (padrão: ligada). */
const configMemoria = (v) => ({ orgao: (0, exports.memoriaDe)(v === null || v === void 0 ? void 0 : v.orgao), pessoal: (v === null || v === void 0 ? void 0 : v.pessoal) !== false, historico: (0, exports.historicoDe)(v === null || v === void 0 ? void 0 : v.historico) });
exports.configMemoria = configMemoria;
/**
 * "Lembre que…", "lembre-se de que…", "memorize…", "anote que…" no começo do pedido (sem "?" no fim):
 * devolve o que guardar (ou null). Aprendizado só explícito, sem IA, para nada ficar oculto.
 */
function pedidoDeLembrar(pergunta) {
    const m = /^\s*(?:por favor,?\s*)?(?:lembre(?:-se)?|memorize|anote)(?:\s+(?:de\s+)?que|\s*:)?\s+([\s\S]+)$/i.exec(pergunta);
    if (!m || /\?\s*$/.test(pergunta))
        return null;
    const t = m[1].replace(/\s+/g, ' ').trim().replace(/^que\s+/i, '');
    if (t.length < 3)
        return null;
    const limpo = t.charAt(0).toUpperCase() + t.slice(1);
    return (/[.!?]$/.test(limpo) ? limpo : `${limpo}.`).slice(0, exports.LIMITES.texto_memoria);
}
/** Bloco para o redator: memória do órgão e preferências da pessoa (vazio quando não há nada). */
function blocoMemoria(orgao, pessoal) {
    const partes = [];
    if (orgao.length)
        partes.push(`MEMÓRIA DO ÓRGÃO (siga, salvo pedido contrário da pessoa):\n${orgao.map((x) => `- ${x.texto}`).join('\n')}`);
    const procs = pessoal.filter((x) => x.tipo === 'procedimento');
    const prefs = pessoal.filter((x) => x.tipo !== 'procedimento');
    if (prefs.length)
        partes.push(`PREFERÊNCIAS DA PESSOA (ela mesma registrou ou aprovou; siga quando couber):\n${prefs.map((x) => `- ${x.texto}`).join('\n')}`);
    if (procs.length)
        partes.push(`COMO A PESSOA FAZ (procedimentos que ela aprovou; siga quando o pedido for desse tipo):\n${procs.map((x) => `- ${x.texto}`).join('\n')}`);
    return partes.join('\n\n');
}
// ---- busca no texto das conversas
const normalBusca = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
exports.normalBusca = normalBusca;
const termosBusca = (q) => [...new Set((0, exports.normalBusca)(String(q || '')).split(' ').filter((t) => t.length >= 2))].slice(0, 8);
exports.termosBusca = termosBusca;
const casaBusca = (texto, termos) => termos.length > 0 && termos.every((t) => ` ${texto} `.includes(t));
exports.casaBusca = casaBusca;
/** Junta um turno ao texto de busca da conversa, guardando o fim quando passa do limite. */
function textoBuscaCom(antes, pergunta, resposta) {
    const novo = `${antes || ''} ${(0, exports.normalBusca)(pergunta)} ${(0, exports.normalBusca)(resposta)}`.replace(/\s+/g, ' ').trim();
    return novo.length > exports.LIMITES.texto_busca ? novo.slice(novo.length - exports.LIMITES.texto_busca) : novo;
}
//# sourceMappingURL=labProjetos.js.map