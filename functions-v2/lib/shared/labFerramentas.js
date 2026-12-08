"use strict";
// ============================================================================
// Laboratório, etapa 10: ferramentas de LEITURA sobre os módulos do órgão
// (docs/LABORATORIO.md, seção 6.13). Aqui fica só o que é puro: o catálogo que
// o perfil liga, as operações que o orquestrador pode pedir, a limpeza dos
// argumentos e o texto que vai aos modelos. Quem lê o banco é
// laboratorio/ferramentas.ts, sempre com a identidade de quem perguntou e pelas
// mesmas funções que as telas usam. Testado em test/labFerramentas.test.js.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.cortar = exports.MAX_ITENS = exports.LIMITE_TEXTO = exports.ficha = exports.textoContagem = exports.numeroNorm = exports.norm = exports.operacoesDe = exports.OPERACAO = exports.OPERACOES = exports.NOME_GRUPO = exports.GRUPOS = void 0;
exports.argsLimpos = argsLimpos;
exports.casa = casa;
exports.contar = contar;
exports.venceEntre = venceEntre;
/** Grupos que o perfil liga (um por módulo). Ferramentas novas só entram por código. */
exports.GRUPOS = [
    'processo_eletronico', 'fluxo_recursal', 'consultas', 'expedientes', 'parcerias',
    'jurimetria', 'panorama', 'calendario', 'estrutura', 'modelos', 'legislacao',
];
exports.NOME_GRUPO = {
    processo_eletronico: 'Ler o Processo Eletrônico',
    fluxo_recursal: 'Ler o Fluxo Recursal',
    consultas: 'Ler Consultas',
    expedientes: 'Ler Expedientes',
    parcerias: 'Ler Parcerias',
    jurimetria: 'Ler a Jurimetria',
    panorama: 'Ler o Panorama',
    calendario: 'Ler o Calendário de Vencimentos',
    estrutura: 'Ler a Estrutura do órgão',
    modelos: 'Ler os modelos de documento',
    legislacao: 'Consultar a legislação',
};
/** O que o orquestrador pode pedir, com os argumentos que cada operação entende. */
exports.OPERACOES = [
    { id: 'pe_buscar', grupo: 'processo_eletronico', args: '{"texto":"palavras (opcional)","situacao":"em_tramitacao|sobrestado|arquivado (opcional)"}', descricao: 'processos eletrônicos que a pessoa vê, por número, assunto, partes ou campos (até 15)' },
    { id: 'pe_abrir', grupo: 'processo_eletronico', args: '{"processo":"número ou id","documento":"título ou id de um documento dos autos (opcional)"}', descricao: 'capa, fase, prazos, últimos andamentos e documentos do processo; com "documento", o texto dele' },
    { id: 'pe_prazos', grupo: 'processo_eletronico', args: '{"dias":30}', descricao: 'prazos abertos dos processos com a pessoa ou a unidade dela' },
    { id: 'fluxo_buscar', grupo: 'fluxo_recursal', args: '{"texto":"palavras (opcional)","coluna":"nome da coluna do painel (opcional)"}', descricao: 'casos do Fluxo Recursal em andamento, com a coluna do painel (até 15) e a contagem por coluna' },
    { id: 'consultas_buscar', grupo: 'consultas', args: '{"texto":"palavras (opcional)","situacao":"fase do quadro (opcional)"}', descricao: 'consultas do órgão (até 15) e a contagem por situação' },
    { id: 'consultas_abrir', grupo: 'consultas', args: '{"registro":"número PGEA ou id","documento":"título ou id (opcional)"}', descricao: 'ficha completa da consulta e seus documentos; com "documento", o texto dele' },
    { id: 'expedientes_buscar', grupo: 'expedientes', args: '{"texto":"palavras (opcional)","situacao":"fase do quadro (opcional)"}', descricao: 'expedientes do órgão (até 15) e a contagem por situação' },
    { id: 'expedientes_abrir', grupo: 'expedientes', args: '{"registro":"número PGEA ou id","documento":"título ou id (opcional)"}', descricao: 'ficha completa do expediente e seus documentos; com "documento", o texto dele' },
    { id: 'parcerias_buscar', grupo: 'parcerias', args: '{"texto":"palavras (opcional)","situacao":"situação (opcional)"}', descricao: 'parcerias do órgão (até 15) e a contagem por situação' },
    { id: 'parcerias_abrir', grupo: 'parcerias', args: '{"registro":"número PGEA, número do termo ou id","documento":"título ou id (opcional)"}', descricao: 'ficha completa da parceria e seus documentos; com "documento", o texto dele' },
    { id: 'jurimetria_consultar', grupo: 'jurimetria', args: '{"texto":"palavras (opcional)","agrupar":"comarca|tipo|resultado|realizacao|promotor|vara|ano (opcional)","desde":"AAAA-MM-DD","ate":"AAAA-MM-DD"}', descricao: 'júris da base: total, contagem por um campo e os mais recentes que combinam com o texto' },
    { id: 'panorama_consultar', grupo: 'panorama', args: '{"base":"nome da base (opcional)","agrupar":"rótulo de uma coluna (opcional)","texto":"palavras (opcional)"}', descricao: 'bases do Panorama: colunas, total de registros e contagem por uma coluna' },
    { id: 'calendario', grupo: 'calendario', args: '{"dias":30}', descricao: 'o que vence nos próximos dias em Consultas, Expedientes, Parcerias e nos prazos do Processo Eletrônico' },
    { id: 'estrutura', grupo: 'estrutura', args: '{"texto":"nome de pessoa ou unidade (opcional)"}', descricao: 'órgãos internos, unidades, quem está lotado onde e a função de cada membro (sem e-mails)' },
    { id: 'modelos', grupo: 'modelos', args: '{"texto":"palavras (opcional)"}', descricao: 'modelos de documento do Processo Eletrônico (nome, espécie, descrição)' },
    { id: 'legislacao_buscar', grupo: 'legislacao', args: '{"texto":"lei e artigo (ex.: art. 75 da Lei 14.133/2021) ou palavras","uf":"RS (opcional, só leis estaduais)"}', descricao: 'artigos da Constituição, de leis federais e do RS e súmulas e temas do STF e do STJ, com o aviso da versão do texto' },
    { id: 'legislacao_ler', grupo: 'legislacao', args: '{"caminho":"caminho devolvido pela busca","artigo":"número do artigo (opcional; sem ele, o começo da norma)"}', descricao: 'texto de um artigo da norma (ou o começo dela e a lista dos artigos)' },
];
exports.OPERACAO = new Map(exports.OPERACOES.map((o) => [o.id, o]));
/** Operações dos grupos ligados no perfil, só dos módulos ativos no órgão. */
const operacoesDe = (grupos, ativos) => exports.OPERACOES.filter((o) => grupos.includes(o.grupo) && ativos[o.grupo] === true);
exports.operacoesDe = operacoesDe;
const linha = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const data = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(linha(v, 10)) ? linha(v, 10) : '');
/** Argumentos do modelo: só os conhecidos, curtos, em texto. Nunca lança. */
function argsLimpos(o) {
    var _a;
    const a = (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    const dias = Math.round(Number(a.dias));
    return {
        texto: linha(a.texto, 200), situacao: linha(a.situacao, 80), registro: linha((_a = a.registro) !== null && _a !== void 0 ? _a : a.processo, 120),
        documento: linha(a.documento, 200), coluna: linha(a.coluna, 80), agrupar: linha(a.agrupar, 80), base: linha(a.base, 120),
        desde: data(a.desde), ate: data(a.ate), dias: Number.isFinite(dias) && dias > 0 ? Math.min(dias, 365) : 30,
        caminho: linha(a.caminho, 300), artigo: linha(a.artigo, 20).replace(/^art(?:igo)?\.?\s*/i, '').replace(/[º°]/g, '').trim(),
        uf: /^[A-Za-z]{2}$/.test(linha(a.uf, 10)) ? linha(a.uf, 2).toUpperCase() : '',
    };
}
/** Texto sem acento e em minúsculas, para comparar. */
const norm = (s) => String(s !== null && s !== void 0 ? s : '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
exports.norm = norm;
/** Todas as palavras (2+ letras) de `texto` aparecem em `alvo`? Sem texto, casa sempre. */
function casa(texto, alvo) {
    const palavras = (0, exports.norm)(texto).split(/[^a-z0-9./-]+/).filter((p) => p.length >= 2);
    if (!palavras.length)
        return true;
    const a = (0, exports.norm)(alvo);
    return palavras.every((p) => a.includes(p));
}
/** Número para comparar: só letras e dígitos ("5.1/2026" = "51/2026" não; "0001234-56.2024" = "000123456 2024"). */
const numeroNorm = (s) => (0, exports.norm)(s).replace(/[^a-z0-9]/g, '');
exports.numeroNorm = numeroNorm;
/** Contagem por valor, da maior para a menor (até `max`). Vazio vira "(sem valor)". */
function contar(valores, max = 25) {
    const m = new Map();
    for (const v of valores) {
        const k = String(v || '').trim() || '(sem valor)';
        m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max);
}
const textoContagem = (titulo, l) => (l.length ? `${titulo}:\n${l.map(([k, n]) => `- ${k}: ${n}`).join('\n')}` : '');
exports.textoContagem = textoContagem;
/** "Campo: valor" por linha, sem os vazios. */
const ficha = (pares) => pares
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .map(([k, v]) => `${k}: ${String(v).replace(/\s+/g, ' ').trim().slice(0, 600)}`).join('\n');
exports.ficha = ficha;
/** Teto do texto que volta ao modelo por chamada (as ferramentas devolvem o necessário, não o registro inteiro). */
exports.LIMITE_TEXTO = 6000;
exports.MAX_ITENS = 15;
const cortar = (s, max = exports.LIMITE_TEXTO) => (s.length > max ? `${s.slice(0, max - 40).trimEnd()}\n[… texto cortado para caber]` : s);
exports.cortar = cortar;
/** Datas AAAA-MM-DD entre hoje e hoje + dias (inclusive). */
function venceEntre(d, hoje, dias) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(d))
        return false;
    const fim = new Date(`${hoje}T12:00:00Z`);
    fim.setUTCDate(fim.getUTCDate() + dias);
    return d.slice(0, 10) >= hoje && d.slice(0, 10) <= fim.toISOString().slice(0, 10);
}
//# sourceMappingURL=labFerramentas.js.map