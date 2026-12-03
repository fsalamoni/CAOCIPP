// A11: governança do Laboratório (docs/LABORATORIO.md 6.20): política de uso com aceite, ficha do assistente
// (transparência) e relatório mensal para o encarregado de dados e o RIPD. Regras puras, testadas em
// test/labGovernanca.test.js.

export class InvalidoGovernanca extends Error {}

export const MAX_POLITICA = 20_000;
export interface Politica { texto: string; versao: number }

/** Política nova: texto limpo; a versão sobe quando o texto muda (quem já aceitou precisa aceitar de novo). */
export function politicaNova(atual: Politica | null | undefined, texto: unknown): Politica {
    const t = String(texto ?? '').replace(/\r\n?/g, '\n').trim();
    if (t.length > MAX_POLITICA) throw new InvalidoGovernanca(`Política longa demais (até ${MAX_POLITICA.toLocaleString('pt-BR')} caracteres).`);
    const versao = Number(atual?.versao) || 0;
    return { texto: t, versao: t === (atual?.texto || '') ? versao : t ? versao + 1 : versao };
}

/** Precisa aceitar antes de usar? Só quando há política e a versão aceita é outra. */
export const precisaAceitar = (p: Politica | null | undefined, versaoAceita: unknown) => !!p?.texto && Number(versaoAceita) !== p.versao;

export const mesValido = (m: unknown) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m ?? '')) ? String(m) : '');
/** Mês anterior ao de `agora` (AAAA-MM), no fuso de Brasília. */
export function mesAnterior(agora: Date): string {
    const b = new Date(agora.getTime() - 3 * 3_600_000);
    const d = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() - 1, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
const md = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').replace(/([|*_`#<>[\]])/g, '\\$1').trim();
const lista = (xs: string[], vazio = '(nenhum)') => (xs.length ? xs.map((x) => `- ${x}`).join('\n') : `- ${vazio}`);

export interface DadosFicha {
    orgao: string; gerado_em: string;
    nome: string; descricao: string;
    modelos: Array<{ papel: string; modelos: string[] }>;
    esforcos: Array<{ nome: string; teto_brl: number; critico: boolean }>;
    agentes: Array<{ nome: string; descricao: string; modelos: string[] }>;
    skills: string[]; pipelines: string[]; perfis: string[];
    conectores: string[]; acoes: Array<{ nome: string; automatico: boolean }>;
    automacoes: number; orcamento_mensal_brl: number | null; retencao_dias: number | null;
    memoria_pessoal: boolean | null; cache_respostas: boolean; politica_versao: number | null;
    /** B6: cache por sentido (ligado e semelhança mínima). */
    cache_semantico?: { ligado: boolean; limiar: number };
    avaliacao: { nome: string; nota_media: number | null; em: string | null } | null;
    /** B3: regra de país e onde cada provedor usado trata os dados. */
    tratamento?: { regra: string; provedores: string[] };
}

/** Ficha do assistente em Markdown: o que ele é, o que usa e o que pode fazer (sem chaves nem dados de pessoas). */
export function fichaMarkdown(d: DadosFicha): string {
    return [
        `# Ficha do assistente "${md(d.nome)}"`,
        `${md(d.orgao)} · gerada em ${d.gerado_em.slice(0, 10).split('-').reverse().join('/')}`,
        `## O que é\n\n${md(d.descricao)}\n\nAssistente de IA do Laboratório do SIGO, em piloto. Responde com fontes do acervo e dos módulos, com o acesso de quem pergunta. Toda resposta mostra a trilha (o que leu, que modelos chamou e quanto custou).`,
        `## Modelos de IA por papel\n\n${lista(d.modelos.filter((m) => m.modelos.length).map((m) => `${md(m.papel)}: ${m.modelos.map(md).join(', ')}`))}`,
        `## Níveis de esforço\n\n${lista(d.esforcos.map((e) => `${md(e.nome)}: teto de ${brl(e.teto_brl)} por resposta${e.critico ? ', com crítico' : ''}`))}`,
        `## Agentes, skills e pipelines\n\n**Agentes**\n${lista(d.agentes.map((a) => `${md(a.nome)}: ${md(a.descricao)}${a.modelos.length ? ` (${a.modelos.map(md).join(', ')})` : ''}`))}\n\n**Skills**\n${lista(d.skills.map(md))}\n\n**Pipelines**\n${lista(d.pipelines.map(md))}\n\n**Perfis**\n${lista(d.perfis.map(md))}`,
        ...(d.tratamento ? [`## Onde os dados são tratados\n\nRegra do órgão: ${md(d.tratamento.regra)}.\n\n${lista(d.tratamento.provedores.map(md), 'nenhum provedor em uso')}`] : []),
        `## Fontes de fora do SIGO (conectores)\n\n${lista(d.conectores.map(md), 'nenhum ligado')}`,
        `## Ações que pode fazer nos módulos\n\n${lista(d.acoes.map((a) => `${md(a.nome)}${a.automatico ? ' (pode rodar no modo automático)' : ' (só com aprovação)'}`), 'nenhuma ligada')}\n\nAções automáticas configuradas: ${d.automacoes}.`,
        '## Proteções',
        lista([
            `Orçamento mensal: ${d.orcamento_mensal_brl === null ? 'não definido (sem orçamento não há chamada à IA)' : brl(d.orcamento_mensal_brl)}`,
            `Conversas guardadas por ${d.retencao_dias === null ? 'prazo padrão' : `${d.retencao_dias} dias`}; memória pessoal ${d.memoria_pessoal === false ? 'desligada' : 'ligada, só com o que a pessoa aprova'}`,
            `Reaproveitar respostas repetidas: ${d.cache_respostas ? 'ligado (só para a mesma pessoa, até 24 h)' : 'desligado'}`,
            `Reaproveitar respostas de perguntas parecidas: ${d.cache_semantico?.ligado ? `ligado (só para a mesma pessoa, até 7 dias, semelhança mínima de ${Math.round(d.cache_semantico.limiar * 100)}%, fontes conferidas de novo)` : 'desligado'}`,
            'Conteúdo lido vai ao modelo marcado como dado; texto com cara de ordem gera aviso e, com ele ou com conteúdo de fora, nenhuma ação roda sozinha',
            'CPF, CNPJ, e-mail e telefone não vão a serviços de fora (web, páginas, GitHub, MCP)',
            'Sigilo restrito só vai à IA com a marcação expressa do órgão; chaves e credenciais nunca vão à IA',
            `Política de uso: ${d.politica_versao ? `versão ${d.politica_versao}, aceite exigido de quem usa` : 'não publicada'}`,
        ]),
        `## Qualidade medida\n\n${d.avaliacao ? `Última avaliação ("${md(d.avaliacao.nome)}"${d.avaliacao.em ? `, ${d.avaliacao.em.slice(0, 10).split('-').reverse().join('/')}` : ''}): nota média ${d.avaliacao.nota_media === null ? '—' : String(d.avaliacao.nota_media).replace('.', ',')} de 10.` : 'Nenhuma avaliação feita ainda.'}`,
    ].join('\n\n') + '\n';
}

export interface DadosRelatorio {
    orgao: string; mes: string; gerado_em: string;
    turnos: number; pessoas: number; custo_brl: number; economia_brl: number; chamadas: number; erros: number;
    por_finalidade: Array<{ finalidade: string; chamadas: number; custo_brl: number }>;
    uteis: number; nao_uteis: number;
    acoes: Record<string, number>; conectores: Record<string, number>;
    aceites: number; politica_versao: number | null;
    avaliacoes: Array<{ nome: string; nota_media: number | null }>;
}

/** Relatório do mês (para o encarregado de dados e o RIPD): uso, custo, qualidade, ações e conectores. Sem conteúdo de conversas. */
export function relatorioMarkdown(d: DadosRelatorio): string {
    const [a, m] = d.mes.split('-');
    const pct = d.uteis + d.nao_uteis ? `${Math.round((d.uteis / (d.uteis + d.nao_uteis)) * 100)}% úteis` : 'sem avaliações';
    const nomesAcao: Record<string, string> = {
        LABORATORIO_ACAO_EXECUTADA: 'executadas', LABORATORIO_ACAO_RECUSADA: 'recusadas', LABORATORIO_ACAO_DESFEITA: 'desfeitas',
    };
    return [
        `# Relatório do Laboratório: ${m}/${a}`,
        `${md(d.orgao)} · gerado em ${d.gerado_em.slice(0, 10).split('-').reverse().join('/')}. Não traz conteúdo de conversas nem de documentos.`,
        `## Uso\n\n${lista([`Perguntas ao assistente: ${d.turnos}`, `Pessoas que usaram: ${d.pessoas}`, `Chamadas à IA: ${d.chamadas} (com erro: ${d.erros})`, `Custo: ${brl(d.custo_brl)}${d.economia_brl > 0 ? ` (economia com cache e lote: ${brl(d.economia_brl)})` : ''}`])}`,
        `## Por finalidade\n\n| Finalidade | Chamadas | Custo |\n| --- | --- | --- |\n${d.por_finalidade.map((f) => `| ${md(f.finalidade)} | ${f.chamadas} | ${brl(f.custo_brl)} |`).join('\n') || '| — | 0 | R$ 0,00 |'}`,
        `## Qualidade\n\n${lista([`Respostas avaliadas por quem usou: ${d.uteis + d.nao_uteis} (${pct})`, ...d.avaliacoes.map((x) => `Avaliação "${md(x.nome)}": nota média ${x.nota_media === null ? '—' : String(x.nota_media).replace('.', ',')}`)])}`,
        `## Ações nos módulos\n\n${lista(Object.entries(nomesAcao).map(([k, n]) => `${n[0].toUpperCase()}${n.slice(1)}: ${d.acoes[k] || 0}`))}`,
        `## Conectores (fontes de fora)\n\n${lista(Object.entries(d.conectores).map(([k, n]) => `${md(k)}: ${n} uso(s)`), 'nenhum uso')}`,
        `## Política de uso\n\n${d.politica_versao ? `Versão ${d.politica_versao}: ${d.aceites} aceite(s) registrados.` : 'Sem política publicada.'}`,
    ].join('\n\n') + '\n';
}
