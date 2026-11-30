"use strict";
/**
 * Documentos dos registros (Consultas, Expedientes, Parcerias): regras puras
 * (sem Firebase, para testar direto) de configuração, de quem redige e de
 * quem aprova, e dos rótulos (minuta, anexo n de N, documento aprovado).
 *
 * Ligado por módulo no Painel Administrativo do órgão; desligado por padrão.
 * Numa fase de elaboração (ex.: Em análise), quem tem a atribuição redige a
 * minuta no editor ou envia arquivos (minuta ou anexo). Numa fase de
 * aprovação (ex.: Em revisão), quem tem a atribuição aprova a minuta (com ou
 * sem a assinatura da plataforma, conforme a regra do órgão) ou a devolve
 * para correção. O documento aprovado não muda mais.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.FORMATOS = exports.FASES = exports.PERMISSAO_MODULO = exports.NOME_MODULO = exports.MODULOS = void 0;
exports.configPadrao = configPadrao;
exports.sanitizeConfig = sanitizeConfig;
exports.podeRedigir = podeRedigir;
exports.podeAprovar = podeAprovar;
exports.permissoesNaFase = permissoesNaFase;
exports.anexosEmOrdem = anexosEmOrdem;
exports.rotulo = rotulo;
exports.resumoDocumentos = resumoDocumentos;
exports.novaOrdem = novaOrdem;
exports.nomeParaBaixar = nomeParaBaixar;
exports.MODULOS = ['processes', 'expedientes', 'parcerias'];
exports.NOME_MODULO = { processes: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };
/** Atribuição do Painel que configura cada módulo (e passa por cima das regras de quem redige e aprova). */
exports.PERMISSAO_MODULO = {
    processes: 'manage_matters', expedientes: 'configure_expedientes', parcerias: 'configure_parcerias',
};
/** Fases de cada módulo, como o Kanban as calcula (shared/status.ts). */
exports.FASES = {
    processes: ['Pendente', 'Em elaboração', 'Aguarda retorno de terceiros', 'Em revisão', 'Revisadas', 'Na pasta'],
    expedientes: ['Pendente', 'Em elaboração', 'Aguarda retorno de terceiros', 'Em revisão', 'Revisadas', 'Na pasta'],
    parcerias: ['Pendente', 'Em análise', 'Em revisão', 'Revisadas', 'Aguarda Terceiros', 'Parcerias', 'Extintos'],
};
function configPadrao(m) {
    return {
        enabled: false,
        fases_elaboracao: [m === 'parcerias' ? 'Em análise' : 'Em elaboração'],
        fases_aprovacao: ['Em revisão'],
        quem_redige: 'equipe',
        atribuicoes_redige: [],
        quem_aprova: 'gestor',
        atribuicoes_aprova: [],
        assinatura: 'opcional',
    };
}
const lista = (v, permitidos) => [...new Set((Array.isArray(v) ? v : [])
        .filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, 80)).filter(Boolean)
        .filter((x) => !permitidos || permitidos.includes(x)))].slice(0, 20);
const umDe = (v, ops, padrao) => (ops.includes(v) ? v : padrao);
/** Configuração gravada (ou vinda da tela), com o que falta tirado do padrão e o que não vale descartado. */
function sanitizeConfig(m, v) {
    const p = configPadrao(m);
    const o = (v && typeof v === 'object' ? v : {});
    const elab = o.fases_elaboracao === undefined ? p.fases_elaboracao : lista(o.fases_elaboracao, exports.FASES[m]);
    const aprov = o.fases_aprovacao === undefined ? p.fases_aprovacao : lista(o.fases_aprovacao, exports.FASES[m]);
    return {
        enabled: o.enabled === true,
        fases_elaboracao: elab,
        fases_aprovacao: aprov,
        quem_redige: umDe(o.quem_redige, ['responsavel', 'equipe', 'membros'], p.quem_redige),
        atribuicoes_redige: lista(o.atribuicoes_redige),
        quem_aprova: umDe(o.quem_aprova, ['gestor', 'decisoria', 'membros'], p.quem_aprova),
        atribuicoes_aprova: lista(o.atribuicoes_aprova),
        assinatura: umDe(o.assinatura, ['nao', 'opcional', 'obrigatoria'], p.assinatura),
    };
}
const minhasAtribuicoes = (q) => q.unidades.flatMap((u) => u.lotacoes).filter((l) => l.uid === q.uid).map((l) => (l.atribuicao || '').trim().toLocaleLowerCase('pt-BR')).filter(Boolean);
const temAtribuicao = (q, lista) => {
    const minhas = minhasAtribuicoes(q);
    return lista.some((a) => minhas.includes(a.trim().toLocaleLowerCase('pt-BR')));
};
/** Unidades em que o responsável pelo registro está lotado. */
const doResponsavel = (q) => (q.responsavel ? q.unidades.filter((u) => u.lotacoes.some((l) => l.uid === q.responsavel)) : []);
function podeRedigir(cfg, q) {
    if (q.admin)
        return true;
    if (temAtribuicao(q, cfg.atribuicoes_redige))
        return true;
    if (cfg.quem_redige === 'membros')
        return true;
    if (q.responsavel && q.responsavel === q.uid)
        return true;
    return cfg.quem_redige === 'equipe' && doResponsavel(q).some((u) => u.lotacoes.some((l) => l.uid === q.uid));
}
function podeAprovar(cfg, q) {
    if (q.admin)
        return true;
    if (temAtribuicao(q, cfg.atribuicoes_aprova))
        return true;
    if (cfg.quem_aprova === 'membros')
        return true;
    // Decisória: a função dada em Membros ou a gestão de uma unidade que decide (Estrutura e equipes; padrão: gabinete).
    if (cfg.quem_aprova === 'decisoria') {
        return (q.funcao || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() === 'decisoria'
            || q.unidades.some((u) => u.decide === true && u.lotacoes.some((l) => l.uid === q.uid && l.gestor === true));
    }
    return doResponsavel(q).some((u) => u.lotacoes.some((l) => l.uid === q.uid && l.gestor === true));
}
/** O que a pessoa pode fazer com os documentos do registro na fase em que ele está. */
function permissoesNaFase(cfg, fase, q) {
    const elaboracao = cfg.enabled && cfg.fases_elaboracao.includes(fase);
    const aprovacao = cfg.enabled && cfg.fases_aprovacao.includes(fase);
    const aprova = aprovacao && podeAprovar(cfg, q);
    // Quem aprova também ajusta a minuta e junta anexos na revisão, como no Processo Eletrônico.
    const redige = (elaboracao && podeRedigir(cfg, q)) || aprova;
    return { elaboracao, aprovacao, redige, aprova };
}
/** Anexos em ordem (a ordem gravada, depois a de chegada). */
function anexosEmOrdem(docs) {
    return docs.filter((d) => d.papel === 'anexo')
        .sort((a, b) => { var _a, _b; return ((_a = a.ordem) !== null && _a !== void 0 ? _a : Number.MAX_SAFE_INTEGER) - ((_b = b.ordem) !== null && _b !== void 0 ? _b : Number.MAX_SAFE_INTEGER) || String(a.criado_em).localeCompare(String(b.criado_em)); });
}
/** Rótulo claro de cada documento: MINUTA, DOCUMENTO APROVADO (assinado ou não) ou ANEXO n DE N. */
function rotulo(d, docs) {
    if (d.papel === 'anexo') {
        const anexos = anexosEmOrdem(docs);
        return `Anexo ${anexos.findIndex((x) => x.id === d.id) + 1} de ${anexos.length}`;
    }
    if (d.situacao === 'aprovado')
        return d.assinatura ? 'Documento aprovado e assinado' : 'Documento aprovado';
    return 'Minuta';
}
/** Contagem gravada no registro (`documentos_resumo`), para o Kanban e a lista mostrarem sem abrir os documentos. */
function resumoDocumentos(docs) {
    const minutas = docs.filter((d) => d.papel === 'minuta');
    return {
        minutas: minutas.filter((d) => d.situacao !== 'aprovado').length,
        aprovados: minutas.filter((d) => d.situacao === 'aprovado').length,
        em_correcao: minutas.filter((d) => d.situacao !== 'aprovado' && d.correcao).length,
        anexos: docs.filter((d) => d.papel === 'anexo').length,
    };
}
/** Nova ordem dos anexos: todos os ids, sem repetir nem faltar. Devolve null se a lista não confere. */
function novaOrdem(atual, pedida) {
    if (!Array.isArray(pedida) || pedida.length !== atual.length)
        return null;
    const ids = pedida.map(String);
    if (new Set(ids).size !== ids.length || !ids.every((id) => atual.includes(id)))
        return null;
    return ids;
}
/** Nome do arquivo para baixar, com o rótulo na frente (o conteúdo do original não muda). */
function nomeParaBaixar(rot, titulo, ext) {
    const limpo = (s) => s.replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, ' ').trim();
    return `${limpo(rot)} - ${limpo(titulo).slice(0, 60) || 'documento'}.${ext}`;
}
exports.FORMATOS = ['original', 'pdf', 'docx', 'md', 'json', 'txt'];
//# sourceMappingURL=registroDocumentos.js.map