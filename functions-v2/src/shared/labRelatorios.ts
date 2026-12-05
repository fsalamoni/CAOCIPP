/**
 * Laboratório, 6.72: relatórios e planilhas do órgão pelo assistente (regras puras; docs/LABORATORIO.md).
 *
 * O servidor monta as linhas com a identidade de quem pede (`laboratorio/relatorios.ts`); aqui ficam o pedido limpo,
 * o filtro, os agrupamentos, o texto curto que vai ao modelo e as abas da planilha. As linhas NUNCA vão ao modelo:
 * ele recebe o resumo e uma amostra, e a pessoa baixa o arquivo completo (menos tokens, resposta mais rápida).
 */

export type Linha = Record<string, string | number>;

export const TEMAS = ['consultas', 'expedientes', 'parcerias', 'processo_eletronico', 'fluxo_recursal', 'desempenho', 'membros', 'ia'] as const;
export type Tema = (typeof TEMAS)[number];
export const NOME_TEMA: Record<Tema, string> = {
    consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias', processo_eletronico: 'Processo Eletrônico', fluxo_recursal: 'Fluxo Recursal',
    desempenho: 'Desempenho por responsável', membros: 'Membros e lotações', ia: 'Uso da IA',
};
export const FORMATOS_RELATORIO = ['xlsx', 'csv', 'docx', 'pdf'] as const;
export type FormatoRelatorio = (typeof FORMATOS_RELATORIO)[number];

export interface Spec { sobre: Tema; texto: string; situacao: string; responsavel: string; agrupar: string; desde: string; ate: string }
/** O que fica no turno: o pedido (refeito na hora de baixar, com a identidade de quem baixa) e o tamanho. */
export interface RelatorioTurno { id: string; titulo: string; linhas: number; spec: Spec }

export const OP_RELATORIO = {
    id: 'relatorio',
    args: `{"sobre":"${TEMAS.join('|')}","texto":"palavras (opcional)","situacao":"opcional","responsavel":"nome (opcional)","agrupar":"nome de uma coluna (opcional)","desde":"AAAA-MM-DD","ate":"AAAA-MM-DD"}`,
    descricao: 'RELATÓRIO COMPLETO com planilha para baixar (Excel, CSV, Word, PDF): lê TODOS os registros que a pessoa vê, não só 15, e devolve totais, agrupamentos e uma amostra. Use sempre que pedirem relatório, planilha, levantamento, lista completa, estatística, desempenho ou produtividade. "desempenho" cruza Consultas, Expedientes e Parcerias por responsável',
};
export const REGRA_RELATORIO = 'RELATÓRIOS: pedido de relatório, planilha, levantamento, lista completa, números ou desempenho se atende com a ferramenta relatorio (uma por assunto), nunca copiando registros um a um. A planilha completa fica no cartão "Relatório" da resposta; não tente reproduzir todas as linhas no texto.';
export const REGRA_REDATOR_RELATORIO = 'Fonte "Relatório: …" traz totais e amostra; a planilha completa está no cartão "Relatório" logo abaixo da resposta (Excel, CSV, Word ou PDF). Responda com os números principais em poucas linhas ou uma tabela curta, diga quantas linhas a planilha tem e que ela se baixa no cartão. Não invente linhas que não estão na fonte.';

const sem = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const curto = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const dia = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(curto(v, 10)) ? curto(v, 10) : '');

const APELIDO: Array<[RegExp, Tema]> = [
    [/desempenho|produtividade|rendimento|carga de trabalho/, 'desempenho'],
    [/fluxo recursal/, 'fluxo_recursal'],
    [/processo eletronico|processos eletronicos|\bpe\b|\bautos\b/, 'processo_eletronico'],
    [/consulta/, 'consultas'], [/expediente/, 'expedientes'], [/parceria|convenio|termo de cooperacao/, 'parcerias'],
    [/membro|equipe|lotac|pessoas do orgao/, 'membros'],
    [/uso da ia|gasto|custo da ia|chamadas a ia|tokens/, 'ia'],
];
/** Tema pelo id ou por um apelido ("processos", "convênios"); `null` quando não dá para saber. */
export function temaDe(v: unknown): Tema | null {
    const s = sem(v).replace(/_/g, ' ');
    if (!s) return null;
    const direto = TEMAS.find((t) => t.replace(/_/g, ' ') === s);
    if (direto) return direto;
    return APELIDO.find(([re]) => re.test(s))?.[1] || (/processo/.test(s) ? 'processo_eletronico' : null);
}

export function specLimpa(bruto: unknown): Spec | null {
    const b = (bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {}) as Record<string, unknown>;
    const sobre = temaDe(b.sobre);
    if (!sobre) return null;
    return { sobre, texto: curto(b.texto, 120), situacao: curto(b.situacao, 60), responsavel: curto(b.responsavel, 80), agrupar: curto(b.agrupar, 60), desde: dia(b.desde), ate: dia(b.ate) };
}

/** A pergunta pede relatório ou planilha de um tema? (roda a ferramenta antes do orquestrador, sem depender do modelo) */
export function pedidoDeRelatorio(pergunta: string): Spec | null {
    const p = sem(pergunta);
    if (!/(relatorio|planilha|levantamento|lista completa|listagem|estatistic|desempenho|produtividade|exportar|excel|quantos|quantas)/.test(p)) return null;
    return specLimpa({ sobre: p });
}

const casa = (filtro: string, alvo: unknown) => { const f = sem(filtro); return !f || f.split(/\s+/).every((w) => sem(alvo).includes(w)); };
/** Coluna pelo nome, sem acento nem caixa ("situacao" acha "Situação"). */
export const colunaDe = (linhas: Linha[], nome: string): string => {
    const n = sem(nome);
    if (!n || !linhas.length) return '';
    const cols = Object.keys(linhas[0]);
    return cols.find((c) => sem(c) === n) || cols.find((c) => sem(c).includes(n)) || '';
};

/** Filtro do pedido. `colData` é a coluna de data do tema (Entrada, Autuação…), usada em desde/até. */
export function filtrar(linhas: Linha[], s: Spec, colData: string): Linha[] {
    return linhas.filter((l) => {
        if (s.situacao && !casa(s.situacao, l['Situação'])) return false;
        if (s.responsavel && !casa(s.responsavel, l['Responsável'] ?? l['Pessoa'])) return false;
        if (s.texto && !casa(s.texto, Object.values(l).join(' '))) return false;
        const d = String(l[colData] || '').slice(0, 10);
        if (s.desde && (!d || d < s.desde)) return false;
        if (s.ate && (!d || d > s.ate)) return false;
        return true;
    });
}

export const contarPor = (linhas: Linha[], coluna: string, max = 40): Array<[string, number]> => {
    const m = new Map<string, number>();
    for (const l of linhas) { const k = String(l[coluna] ?? '').trim() || '(sem valor)'; m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max);
};

export interface Grupo { titulo: string; itens: Array<[string, number]> }
/** Agrupamentos do relatório: o que a pessoa pediu, depois Situação, Responsável e mês da data do tema. */
export function grupos(linhas: Linha[], s: Spec, colData: string): Grupo[] {
    if (!linhas.length) return [];
    const out: Grupo[] = [];
    const pedida = colunaDe(linhas, s.agrupar);
    const por = (c: string, titulo = `Por ${c.toLowerCase()}`) => { if (c in linhas[0] && !out.some((g) => g.titulo === titulo)) out.push({ titulo, itens: contarPor(linhas, c) }); };
    if (pedida) por(pedida);
    for (const c of ['Situação', 'Responsável', 'Tipo', 'Fase', 'Coluna', 'Unidade', 'Finalidade', 'Modelo']) por(c);
    if (colData in linhas[0]) {
        const meses = contarPor(linhas.map((l) => ({ m: String(l[colData] || '').slice(0, 7) || '(sem data)' })), 'm', 400).sort((a, b) => a[0].localeCompare(b[0])).slice(-24);
        out.push({ titulo: `Por mês (${colData.toLowerCase()})`, itens: meses });
    }
    return out;
}

const DIA_MS = 86_400_000;
const dias = (a: unknown, b: unknown) => { const x = Date.parse(String(a || '')); const y = Date.parse(String(b || '')); return Number.isFinite(x) && Number.isFinite(y) && y >= x ? Math.round((y - x) / DIA_MS) : null; };

/**
 * Desempenho por responsável em Consultas, Expedientes e Parcerias: recebidos, concluídos (com arquivamento), em
 * aberto, urgentes em aberto, tempo médio da entrada ao arquivamento e o mais antigo em aberto.
 */
export function desempenho(porModulo: Array<{ modulo: string; linhas: Linha[] }>, hoje: string): Linha[] {
    const m = new Map<string, { pessoa: string; modulo: string; rec: number; conc: number; urg: number; soma: number; n: number; antigo: number }>();
    for (const { modulo, linhas } of porModulo) {
        for (const l of linhas) {
            const pessoa = String(l['Responsável'] || '').trim() || '(sem responsável)';
            const k = `${pessoa}\u0000${modulo}`;
            const x = m.get(k) || { pessoa, modulo, rec: 0, conc: 0, urg: 0, soma: 0, n: 0, antigo: 0 };
            x.rec++;
            const fim = String(l['Arquivamento'] || '');
            if (fim) { x.conc++; const d = dias(l['Entrada'], fim); if (d !== null) { x.soma += d; x.n++; } }
            else {
                if (l['Urgente'] === 'Sim') x.urg++;
                const d = dias(l['Entrada'], hoje);
                if (d !== null && d > x.antigo) x.antigo = d;
            }
            m.set(k, x);
        }
    }
    return [...m.values()].sort((a, b) => a.pessoa.localeCompare(b.pessoa) || a.modulo.localeCompare(b.modulo)).map((x) => ({
        'Responsável': x.pessoa, 'Módulo': x.modulo, 'Recebidos': x.rec, 'Concluídos': x.conc, 'Em aberto': x.rec - x.conc, 'Urgentes em aberto': x.urg,
        'Tempo médio até arquivar (dias)': x.n ? Math.round(x.soma / x.n) : '', 'Mais antigo em aberto (dias)': x.antigo || '',
    }));
}

export const tituloDe = (s: Spec) => `Relatório: ${NOME_TEMA[s.sobre]}${[s.situacao, s.responsavel, s.texto && `"${s.texto}"`, s.desde && `desde ${s.desde}`, s.ate && `até ${s.ate}`].filter(Boolean).map((x) => ` · ${x}`).join('')}`;

/** O que o modelo lê: totais, agrupamentos (12 por grupo) e 8 linhas de amostra nas colunas principais. */
export function textoResumo(titulo: string, linhas: Linha[], gs: Grupo[], notas: string[]): string {
    const amostra = linhas.slice(0, 8).map((l) => `- ${Object.entries(l).filter(([, v]) => v !== '' && v !== 'Não').slice(0, 7).map(([k, v]) => `${k}: ${String(v).slice(0, 80)}`).join(' | ')}`);
    return [
        `${titulo}\nTotal: ${linhas.length} linha(s). A planilha completa (todas as linhas e colunas) está no cartão "Relatório" da resposta.`,
        ...gs.map((g) => `${g.titulo}:\n${g.itens.slice(0, 12).map(([k, n]) => `- ${k}: ${n}`).join('\n')}${g.itens.length > 12 ? `\n- (mais ${g.itens.length - 12} na planilha)` : ''}`),
        amostra.length ? `Amostra (${amostra.length} de ${linhas.length}):\n${amostra.join('\n')}` : '',
        ...notas,
    ].filter(Boolean).join('\n\n');
}

const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** E-mail do relatório agendado (6.78): só o total e os três primeiros agrupamentos. Nenhuma linha de registro vai por e-mail. */
export function htmlResumo(titulo: string, total: number, gs: Grupo[], notas: string[], link: string): string {
    return [
        `<h2>${escHtml(titulo)}</h2>`, `<p>Total: <strong>${total}</strong> linha(s).</p>`,
        ...gs.slice(0, 3).map((g) => `<p><strong>${escHtml(g.titulo)}</strong></p><ul>${g.itens.slice(0, 12).map(([k, n]) => `<li>${escHtml(k)}: ${n}</li>`).join('')}</ul>`),
        ...notas.map((n) => `<p>${escHtml(n)}</p>`),
        `<p><a href="${escHtml(link)}">Abrir no SIGO para baixar a planilha completa</a> (Excel, CSV, Word ou PDF). Os registros não vão por e-mail.</p>`,
    ].join('\n');
}

type Celula = string | number;
/** Abas da planilha: Resumo (pedido, total e agrupamentos) e Dados (todas as linhas). */
export function abas(titulo: string, linhas: Linha[], gs: Grupo[], notas: string[], geradoEm: string): Array<{ nome: string; aoa: Celula[][] }> {
    const resumo: Celula[][] = [[titulo], [`Gerado em ${geradoEm}`], ['Total de linhas', linhas.length], ...notas.map((n) => [n]), []];
    for (const g of gs) { resumo.push([g.titulo, 'Quantidade']); for (const [k, n] of g.itens) resumo.push([k, n]); resumo.push([]); }
    const cols = linhas.length ? Object.keys(linhas[0]) : ['(sem linhas)'];
    return [{ nome: 'Resumo', aoa: resumo }, { nome: 'Dados', aoa: [cols, ...linhas.map((l) => cols.map((c) => l[c] ?? ''))] }];
}

/** CSV com ponto e vírgula e BOM (abre direto no Excel em português). Célula que começa com = + - @ ganha apóstrofo. */
export function csv(linhas: Linha[]): string {
    const cols = linhas.length ? Object.keys(linhas[0]) : [];
    const cel = (v: Celula) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return `﻿${[cols, ...linhas.map((l) => cols.map((c) => l[c] ?? ''))].map((r) => r.map(cel).join(';')).join('\r\n')}\r\n`;
}

/** Relatório em Markdown para o Word e o PDF: resumo em tabelas e as 200 primeiras linhas nas 6 colunas principais. */
export function markdown(linhas: Linha[], gs: Grupo[], notas: string[], geradoEm: string): string {
    const esc = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 90);
    const cols = (linhas.length ? Object.keys(linhas[0]) : []).filter((c) => linhas.some((l) => l[c] !== '' && l[c] !== 'Não')).slice(0, 6);
    const tabela = (cab: string[], rows: Celula[][]) => `| ${cab.join(' | ')} |\n| ${cab.map(() => '---').join(' | ')} |\n${rows.map((r) => `| ${r.map(esc).join(' | ')} |`).join('\n')}`;
    return [
        `Gerado em ${geradoEm}. Total: **${linhas.length}** linha(s).`,
        ...notas,
        ...gs.map((g) => `## ${g.titulo}\n\n${tabela(['Valor', 'Quantidade'], g.itens.slice(0, 30))}`),
        cols.length ? `## Registros${linhas.length > 200 ? ' (200 primeiros; todos na planilha)' : ''}\n\n${tabela(cols, linhas.slice(0, 200).map((l) => cols.map((c) => l[c] ?? '')))}` : '',
    ].filter(Boolean).join('\n\n');
}
