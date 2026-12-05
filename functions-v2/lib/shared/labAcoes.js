"use strict";
// ============================================================================
// Laboratório, etapa 11: o assistente AGE nos módulos (decisão D5;
// docs/LABORATORIO.md, seção 6.14). Aqui fica só o que é puro: o catálogo de
// ações, a configuração do órgão (ligar, automático, quem pode), a limpeza dos
// argumentos que vêm do modelo e o texto que vai ao orquestrador. Quem executa é
// laboratorio/acoes.ts, sempre pelas MESMAS functions dos botões das telas, com
// a identidade de quem comandou. Testado em test/labAcoes.test.js.
//
// Três chaves, todas abertas: (1) o órgão ligou a ação; (2) a pessoa tem a
// atribuição da ação (pessoas ou unidades marcadas; nem o criador do órgão tem
// por padrão); (3) a pessoa já pode fazer aquilo pela tela (a function da tela
// confere ao executar).
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.rodaSozinha = exports.podeDesfazer = exports.PRAZO_DESFAZER_MS = exports.modoDe = exports.NOME_MODO = exports.MODOS = exports.acoesDa = exports.MAX_LOTE = exports.InvalidoAcao = exports.CAMPOS = exports.NOME_MODULO = exports.ACAO = exports.ACOES = void 0;
exports.campoDe = campoDe;
exports.camposLimpos = camposLimpos;
exports.argsAcao = argsAcao;
exports.docDoTexto = docDoTexto;
exports.configAcoesLimpa = configAcoesLimpa;
exports.podeComandar = podeComandar;
exports.blocoAcoes = blocoAcoes;
const labFerramentas_1 = require("./labFerramentas");
/** Catálogo fechado: ações novas só entram por código. Atos personalíssimos (assinar, votar, dar lance, aprovar) nunca entram. */
exports.ACOES = [
    { id: 'pe_atribuir', modulo: 'processo_eletronico', nome: 'Atribuir processo eletrônico', args: '{"registros":["número"],"pessoa":"nome de quem passa a responder (vazio tira a atribuição)"}', descricao: 'muda quem responde pelo processo na unidade', reversivel: true, irreversivel: false, lote: true },
    { id: 'pe_urgencia', modulo: 'processo_eletronico', nome: 'Marcar ou tirar urgência', args: '{"registros":["número"],"urgente":true,"motivo":"por quê"}', descricao: 'marca o processo como urgente ou tira a marca', reversivel: true, irreversivel: false, lote: true },
    { id: 'pe_minuta', modulo: 'processo_eletronico', nome: 'Redigir minuta', args: '{"registro":"número","titulo":"título","tipo":"espécie (opcional)","texto":"texto completo da minuta"}', descricao: 'cria uma minuta no editor do processo (não junta aos autos nem assina)', reversivel: true, irreversivel: false, lote: false },
    { id: 'pe_pendencia', modulo: 'processo_eletronico', nome: 'Abrir pendência para o decisor', args: '{"registro":"número","descricao":"o que precisa ser apreciado"}', descricao: 'abre uma pendência para o decisor apreciar', reversivel: false, irreversivel: true, lote: false },
    { id: 'pe_avancar_fase', modulo: 'processo_eletronico', nome: 'Mudar a fase do processo', args: '{"registro":"número","fase":"nome da fase (vazio = a seguinte do rito)","motivo":"se sair do fluxo"}', descricao: 'leva o processo a outra fase do rito (também move o caso do Fluxo Recursal)', reversivel: false, irreversivel: true, lote: false },
    { id: 'pe_tramitar', modulo: 'processo_eletronico', nome: 'Tramitar processo', args: '{"registro":"número","unidade":"nome da unidade de destino","motivo":"(opcional)"}', descricao: 'remete o processo a outra unidade', reversivel: false, irreversivel: true, lote: false },
    { id: 'consultas_preencher', modulo: 'consultas', nome: 'Preencher campos de consultas', args: '{"registros":["número PGEA"],"campos":{"campo":"valor"}}', descricao: 'muda campos das consultas (datas mudam a situação no quadro)', reversivel: true, irreversivel: false, lote: true },
    { id: 'expedientes_preencher', modulo: 'expedientes', nome: 'Preencher campos de expedientes', args: '{"registros":["número PGEA"],"campos":{"campo":"valor"}}', descricao: 'muda campos dos expedientes (datas mudam a situação no quadro)', reversivel: true, irreversivel: false, lote: true },
    { id: 'parcerias_preencher', modulo: 'parcerias', nome: 'Preencher campos de parcerias', args: '{"registros":["número PGEA ou do termo"],"campos":{"campo":"valor"}}', descricao: 'muda campos das parcerias', reversivel: true, irreversivel: false, lote: true },
    // 6.71: o assistente comanda a própria fila de análise do acervo (pela mesma function dos botões do acervo).
    { id: 'ia_retomar', modulo: 'laboratorio', nome: 'Retomar ou pedir a análise do acervo', args: '{"escopo":"erros (só os documentos com erro) | pendentes (tudo o que ainda não tem análise)"}', descricao: 'repõe documentos do acervo na fila da IA (gera custo; a prévia mostra quantos e a estimativa). Use para retomar análise que parou ou terminou com erros', reversivel: false, irreversivel: false, lote: false },
    { id: 'ia_cancelar', modulo: 'laboratorio', nome: 'Cancelar análise em andamento', args: '{"tarefa":"id ou nome da tarefa (opcional se só houver uma)"}', descricao: 'tira da fila os documentos que ainda esperam numa análise que a própria pessoa pediu (o que já está em análise termina)', reversivel: false, irreversivel: false, lote: false },
];
exports.ACAO = new Map(exports.ACOES.map((a) => [a.id, a]));
exports.NOME_MODULO = { processo_eletronico: 'Processo Eletrônico', consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias', laboratorio: 'Laboratório (IA do órgão)' };
/**
 * Campos que o assistente pode preencher em cada quadro: os mesmos rótulos do
 * histórico das telas. Número, responsável por id, situação, restrição de
 * acesso e extinção ficam de fora (números e restrição são da tela; o
 * responsável entra pelo nome em "responsavel").
 */
exports.CAMPOS = {
    consultas: {
        consultant: 'Consulente', location: 'Local dos Fatos', entry_date: 'Data de Entrada', matter_object: 'Objeto da Consulta',
        matter_category: 'Matéria (Geral)', matter_subcategory: 'Matéria (Específica)', urgency_request: 'Pedido de Urgência',
        distribution_date: 'Data de Distribuição', analysis_start_date: 'Início da Análise', observations: 'Observações',
        third_party_referral_date: 'Data da Remessa a Terceiros', third_party_recipient: 'Remetido para (Terceiro)',
        review_submission_date: 'Remessa para Revisão', reviewed_date: 'Revisão Concluída', review_return_date: 'Retorno da Revisão',
        archived_date: 'Data de Arquivamento', network_folder: 'Pasta na Rede', decision: 'Decisão', responsavel: 'Responsável',
    },
    expedientes: {
        system: 'Sistema', origin: 'Origem', entry_date: 'Data de Entrada', object: 'Objeto', urgency_request: 'Pedido de Urgência',
        distribution_date: 'Data de Distribuição', analysis_start_date: 'Início da Análise', observations: 'Observações',
        third_party_referral_date: 'Data da Remessa a Terceiros', third_party_recipient: 'Remetido para (Terceiro)',
        review_submission_date: 'Remessa para Revisão', reviewed_date: 'Revisão Concluída', review_return_date: 'Devolução após Revisão',
        archived_date: 'Data de Arquivamento', network_folder: 'Pasta na Rede', responsavel: 'Responsável',
    },
    parcerias: {
        subject: 'Assunto', object: 'Objeto', parties: 'Partes', partnership_type: 'Tipo de Parceria', categoria: 'Categoria',
        signature_date: 'Data da Assinatura', validity_period: 'Vigência', end_date: 'Termo Final', renewal_notice_date: 'Data do Aviso de Renovação',
        responsibility_date: 'Data de Responsabilidade', distribution_date: 'Data de Distribuição', review_start_date: 'Data de Início da Revisão',
        network_folder: 'Pasta na Rede', observations: 'Observações', review_conclusion_date: 'Data de Conclusão da Revisão',
        third_party_referral_date: 'Data da Remessa a Terceiros', third_party_return_date: 'Data de Retorno de Terceiros', third_party: 'Remetido para',
        publication_date: 'Publicação no DEMP', archived_date: 'Data de Arquivamento', responsavel: 'Responsável',
    },
};
const BOOLEANOS = new Set(['urgency_request']);
const ehData = (k) => k.endsWith('_date');
class InvalidoAcao extends Error {
}
exports.InvalidoAcao = InvalidoAcao;
/** Campo pelo id ou pelo rótulo (sem acento, sem caixa). */
function campoDe(q, chave) {
    const m = exports.CAMPOS[q];
    if (m[chave])
        return chave;
    const n = (0, labFerramentas_1.norm)(chave);
    return Object.keys(m).find((k) => (0, labFerramentas_1.norm)(m[k]) === n || (0, labFerramentas_1.norm)(k) === n) || null;
}
/** Valores limpos: datas AAAA-MM-DD (ou vazio para apagar), sim/não, texto curto. Recusa campo fora da lista. */
function camposLimpos(q, o) {
    const e = (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    const out = {};
    for (const [k, v] of Object.entries(e).slice(0, 20)) {
        const c = campoDe(q, k);
        if (!c)
            throw new InvalidoAcao(`O campo "${k}" não pode ser preenchido pelo assistente em ${exports.NOME_MODULO[q]}.`);
        if (BOOLEANOS.has(c)) {
            const t = (0, labFerramentas_1.norm)(v);
            out[c] = v === true || t === 'sim' || t === 'true';
        }
        else if (ehData(c)) {
            const t = String(v !== null && v !== void 0 ? v : '').trim();
            const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
            const d = br ? `${br[3]}-${br[2]}-${br[1]}` : t.slice(0, 10);
            if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d))
                throw new InvalidoAcao(`${exports.CAMPOS[q][c]}: use uma data como 2026-12-31.`);
            out[c] = d;
        }
        else
            out[c] = String(v !== null && v !== void 0 ? v : '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, c === 'observations' || c === 'decision' ? 4000 : 500);
    }
    if (!Object.keys(out).length)
        throw new InvalidoAcao('Diga quais campos preencher.');
    return out;
}
const linha = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
exports.MAX_LOTE = 30;
/** Argumentos de uma ação, conforme o catálogo. Lança InvalidoAcao com a mensagem para a pessoa. */
function argsAcao(acao, o) {
    var _a, _b, _c;
    const a = (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    // 6.71: as ações sobre a IA do órgão não agem em registro de módulo (o "registro" é a fila ou a tarefa).
    const escopo = String(a.escopo) === 'pendentes' ? 'pendentes' : 'erros';
    const tarefa = linha(a.tarefa, 120);
    if (acao.modulo === 'laboratorio')
        a.registros = [acao.id === 'ia_cancelar' ? tarefa || 'análise em andamento' : escopo];
    const lista = Array.isArray(a.registros) ? a.registros : [(_b = (_a = a.registros) !== null && _a !== void 0 ? _a : a.registro) !== null && _b !== void 0 ? _b : a.processo];
    const registros = [...new Set(lista.map((x) => linha(x, 120)).filter(Boolean))];
    if (!registros.length)
        throw new InvalidoAcao('Diga em qual registro agir.');
    if (registros.length > (acao.lote ? exports.MAX_LOTE : 1))
        throw new InvalidoAcao(acao.lote ? `Até ${exports.MAX_LOTE} registros por vez.` : `${acao.nome} é feita em um registro por vez.`);
    const r = {
        registros, escopo, tarefa, pessoa: linha(a.pessoa, 120), urgente: a.urgente !== false, motivo: linha(a.motivo, 500), titulo: linha(a.titulo, 200), tipo: linha(a.tipo, 60),
        texto: String((_c = a.texto) !== null && _c !== void 0 ? _c : '').replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, 60000),
        descricao: linha(a.descricao, 2000), fase: linha(a.fase, 120), unidade: linha(a.unidade, 120), campos: {},
    };
    if (acao.id === 'pe_urgencia' && !r.motivo)
        throw new InvalidoAcao('Informe o motivo da urgência.');
    if (acao.id === 'pe_minuta' && (!r.titulo || !r.texto))
        throw new InvalidoAcao('A minuta precisa de título e texto.');
    if (acao.id === 'pe_pendencia' && !r.descricao)
        throw new InvalidoAcao('Descreva o que precisa ser apreciado.');
    if (acao.id === 'pe_tramitar' && !r.unidade)
        throw new InvalidoAcao('Diga a unidade de destino.');
    if (acao.id.endsWith('_preencher'))
        r.campos = camposLimpos(acao.modulo, a.campos);
    return r;
}
/** Texto em parágrafos para o editor (o mesmo formato que a tela salva). */
function docDoTexto(texto) {
    const paragrafos = texto.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean);
    return { type: 'doc', content: (paragrafos.length ? paragrafos : ['']).map((p) => (p ? { type: 'paragraph', content: [{ type: 'text', text: p }] } : { type: 'paragraph' })) };
}
const ids = (v, max) => [...new Set((Array.isArray(v) ? v : []).map(String).filter((x) => /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, max);
/** Só ações do catálogo; tudo começa desligado; "automático" nunca vale para ação irreversível. */
function configAcoesLimpa(o) {
    const e = (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    const out = {};
    for (const a of exports.ACOES) {
        const c = e[a.id] || {};
        out[a.id] = { ligada: c.ligada === true, automatico: c.automatico === true && !a.irreversivel, pessoas: ids(c.pessoas, 500), unidades: ids(c.unidades, 200) };
    }
    return out;
}
/** Chaves 1 e 2: o órgão ligou e a pessoa tem a atribuição (marcada por nome ou por unidade de lotação). */
function podeComandar(cfg, acaoId, uid, unidadesDaPessoa) {
    const a = exports.ACAO.get(acaoId);
    if (!a)
        return `A ação "${acaoId}" não existe.`;
    const c = cfg[acaoId];
    if (!(c === null || c === void 0 ? void 0 : c.ligada))
        return `A ação "${a.nome}" não está ligada no órgão.`;
    if (!c.pessoas.includes(uid) && !c.unidades.some((u) => unidadesDaPessoa.includes(u)))
        return `Você não tem a atribuição da ação "${a.nome}".`;
    return null;
}
/** Ações que a pessoa pode comandar agora, para o orquestrador (só módulos ligados). */
const acoesDa = (cfg, uid, unidades, ativos) => exports.ACOES.filter((a) => ativos[a.modulo] === true && !podeComandar(cfg, a.id, uid, unidades));
exports.acoesDa = acoesDa;
exports.MODOS = ['perguntar', 'planejar', 'automatico'];
exports.NOME_MODO = { perguntar: 'Perguntar antes', planejar: 'Planejar', automatico: 'Automático' };
const modoDe = (v) => (exports.MODOS.includes(String(v)) ? v : 'perguntar');
exports.modoDe = modoDe;
/** Desfazer vale por 24 horas depois de feito. */
exports.PRAZO_DESFAZER_MS = 24 * 60 * 60 * 1000;
const podeDesfazer = (feitoEm, agora) => !!feitoEm && agora - Date.parse(feitoEm) <= exports.PRAZO_DESFAZER_MS;
exports.podeDesfazer = podeDesfazer;
/** Na automática, só o que o órgão permitiu e não é irreversível. */
const rodaSozinha = (cfg, acaoId, modo) => { var _a, _b; return modo === 'automatico' && ((_a = cfg[acaoId]) === null || _a === void 0 ? void 0 : _a.automatico) === true && !((_b = exports.ACAO.get(acaoId)) === null || _b === void 0 ? void 0 : _b.irreversivel); };
exports.rodaSozinha = rodaSozinha;
/** Bloco do orquestrador: as ações que ele pode propor. */
function blocoAcoes(lista) {
    if (!lista.length)
        return '';
    return [
        'AÇÕES NOS MÓDULOS (só quando a pessoa PEDE para fazer algo; cada ação vira uma proposta que a pessoa aprova, salvo o modo automático):',
        ...lista.map((a) => `- ${a.id} ${a.args}: ${a.descricao}${a.irreversivel ? ' (irreversível: pede confirmação expressa)' : ''}`),
        'Para propor: {"acao":"propor","ferramenta":"<id>","args":{...}}. Consulte antes o registro com as ferramentas de leitura se precisar do número exato.',
        'Assinar, votar, dar lance e aprovar minuta são atos da própria pessoa: nunca proponha; explique como fazer na tela.',
    ].join('\n');
}
//# sourceMappingURL=labAcoes.js.map