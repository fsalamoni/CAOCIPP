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
    /** B7: matriz de conformidade do momento em que o relatório foi gerado. */
    matriz?: ItemConformidade[];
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
        ...(d.matriz ? [`## Conformidade (na data do relatório)\n\n${(() => { const r = resumoMatriz(d.matriz); return `Atende: ${r.atende}; em parte: ${r.parcial}; não atende: ${r.nao_atende}.`; })()}\n\n${lista(d.matriz.filter((x) => x.situacao !== 'atende').map((x) => `${md(x.ref)} (${NOME_SITUACAO_CONF[x.situacao].toLowerCase()}): ${md(x.acao || x.evidencia)}`), 'todos os itens atendidos')}`] : []),
    ].join('\n\n') + '\n';
}

// ── B7: matriz de conformidade (montada ao vivo a partir da configuração do órgão) ─────────────────

export type SituacaoConformidade = 'atende' | 'parcial' | 'nao_atende';
export const NOME_SITUACAO_CONF: Record<SituacaoConformidade, string> = { atende: 'Atende', parcial: 'Atende em parte', nao_atende: 'Não atende' };

export interface DadosConformidade {
    conferencia: 'desligada' | 'regras' | 'ia';
    critico: boolean;
    orcamento_mensal_brl: number | null;
    residencia: 'livre' | 'sensivel' | 'tudo';
    fora_do_brasil: string[];
    acoes_ligadas: number; acoes_automaticas: number; automacoes_ativas: number;
    conectores: number; restrito_ia: boolean;
    politica_versao: number | null;
    retencao_dias: number; memoria_pessoal: boolean;
    avaliacao: { nome: string; nota_media: number | null; dias: number } | null;
    qualidade_ligada: boolean; relatorio_mensal: boolean;
}

export interface ItemConformidade { ref: string; requisito: string; situacao: SituacaoConformidade; evidencia: string; acao: string }

/**
 * Cada linha liga um requisito de referência (OWASP Top 10 para aplicações com LLM, 2025; OWASP Top 10 para aplicações
 * agênticas, 2026 — C5; LGPD; supervisão humana) ao
 * que o SIGO faz e ao que o órgão configurou. Controles embutidos (sem opção de desligar) contam como "Atende".
 * O que depende de ato fora do sistema (aprovar o RIPD, base legal) fica "Atende em parte", com a ação a tomar.
 */
export function matrizConformidade(d: DadosConformidade): ItemConformidade[] {
    const it = (ref: string, requisito: string, situacao: SituacaoConformidade, evidencia: string, acao = ''): ItemConformidade => ({ ref, requisito, situacao, evidencia, acao });
    const avalVelha = !d.avaliacao || d.avaliacao.dias > 90;
    return [
        it('OWASP LLM01', 'Injeção de instruções (prompt injection)', 'atende',
            'Conteúdo lido (acervo, anexos, conectores) vai ao modelo marcado como dado; texto com cara de ordem gera aviso; com ele, ou com conteúdo de fora, nenhuma ação roda sozinha.'),
        it('OWASP LLM02', 'Divulgação de informação sensível', d.restrito_ia && d.residencia === 'livre' ? 'parcial' : 'atende',
            `Sigilo restrito à IA: ${d.restrito_ia ? 'liberado pelo órgão' : 'bloqueado'}. CPF, CNPJ, e-mail e telefone não vão a serviços de fora. O assistente só vê o que a pessoa vê.`,
            d.restrito_ia && d.residencia === 'livre' ? 'Com sigilo restrito liberado, considere a regra "Documentos restritos e registros com sigilo só no Brasil" (Provedores e chaves).' : ''),
        it('OWASP LLM06', 'Agência excessiva', d.acoes_automaticas > 0 || d.automacoes_ativas > 0 ? 'parcial' : 'atende',
            `Ações ligadas: ${d.acoes_ligadas}; sem confirmação: ${d.acoes_automaticas}. Ações automáticas ativas: ${d.automacoes_ativas}. Cada ação exige a atribuição da pessoa e fica no histórico; irreversíveis nunca rodam sozinhas.`,
            d.acoes_automaticas > 0 || d.automacoes_ativas > 0 ? 'Revise periodicamente as ações sem confirmação e as ações automáticas (responsável, teto e simulação).' : ''),
        it('OWASP LLM08', 'Fragilidades em vetores e busca', 'atende',
            'A busca por sentido roda no servidor e confere o acesso de cada documento antes de usá-lo; trechos nunca vão ao navegador.'),
        it('OWASP LLM09', 'Desinformação (respostas sem apoio nas fontes)', d.conferencia === 'ia' ? 'atende' : d.conferencia === 'regras' ? 'parcial' : 'nao_atende',
            `Conferência das citações: ${d.conferencia === 'ia' ? 'regras e IA' : d.conferencia === 'regras' ? 'só regras' : 'desligada'}. Crítico em algum nível de esforço: ${d.critico ? 'sim' : 'não'}. Respostas marcam "(sem fonte)".`,
            d.conferencia === 'ia' ? '' : 'Ligue a conferência das citações com IA (Assistente).'),
        it('OWASP LLM10', 'Consumo sem limite', d.orcamento_mensal_brl ? 'atende' : 'nao_atende',
            `Orçamento mensal: ${d.orcamento_mensal_brl ? `R$ ${d.orcamento_mensal_brl.toFixed(2).replace('.', ',')}` : 'não definido'}; teto por resposta em cada nível de esforço; avisos em 50, 80 e 100%.`,
            d.orcamento_mensal_brl ? '' : 'Defina o orçamento mensal (Orçamento); sem ele não há chamada à IA.'),
        it('LGPD art. 33', 'Transferência internacional de dados', d.residencia === 'tudo' || !d.fora_do_brasil.length ? 'atende' : d.residencia === 'sensivel' ? 'parcial' : 'nao_atende',
            `Regra: ${d.residencia === 'tudo' ? 'tudo só no Brasil' : d.residencia === 'sensivel' ? 'restritos e sigilo só no Brasil' : 'sem exigência'}. Modelos em uso fora do Brasil: ${d.fora_do_brasil.join(', ') || 'nenhum'}.`,
            d.residencia === 'tudo' || !d.fora_do_brasil.length ? '' : 'Registre no RIPD a base para a transferência (art. 33) ou restrinja a regra de tratamento no Brasil.'),
        it('LGPD art. 6º, III', 'Necessidade (guardar só o necessário)', 'atende',
            `Conversas guardadas por ${d.retencao_dias} dias; memória pessoal ${d.memoria_pessoal ? 'ligada, só com o que a pessoa aprova, com histórico apagável' : 'desligada'}.`),
        it('LGPD art. 6º, VI', 'Transparência com quem usa', d.politica_versao ? 'atende' : 'nao_atende',
            `Política de uso: ${d.politica_versao ? `versão ${d.politica_versao}, com aceite` : 'não publicada'}. Cada resposta mostra as fontes e a trilha.`,
            d.politica_versao ? '' : 'Publique a política de uso (Governança).'),
        it('LGPD art. 37', 'Registro das operações', 'atende',
            'Cada chamada à IA fica registrada (pessoa, finalidade, provedor, modelo, custo), sem o conteúdo; configuração, ações e exclusões ficam na auditoria.'),
        it('LGPD art. 38', 'Relatório de impacto (RIPD)', 'parcial',
            'O resumo para o RIPD é gerado pela plataforma a partir da configuração em vigor.',
            'Aprovar o RIPD com o encarregado de dados e registrar a base legal e a finalidade (fora do sistema).'),
        it('Supervisão humana', 'Pessoa decide; nada roda sozinho sem configuração', d.automacoes_ativas > 0 ? 'parcial' : 'atende',
            `Propostas de ação aguardam confirmação; ${d.automacoes_ativas} ação(ões) automática(s) ativa(s), cada uma com pessoa responsável.`,
            d.automacoes_ativas > 0 ? 'Confira os responsáveis e as execuções das ações automáticas.' : ''),
        it('Avaliação e monitoramento', 'Medir a qualidade antes e durante o uso', !avalVelha && d.qualidade_ligada ? 'atende' : !avalVelha || d.qualidade_ligada ? 'parcial' : 'nao_atende',
            `Última avaliação: ${d.avaliacao ? `"${d.avaliacao.nome}", nota ${d.avaliacao.nota_media === null ? '—' : String(d.avaliacao.nota_media).replace('.', ',')}, há ${d.avaliacao.dias} dia(s)` : 'nenhuma'}. Qualidade contínua: ${d.qualidade_ligada ? 'ligada' : 'desligada'}.`,
            [avalVelha ? 'Rode a avaliação (Avaliação) ao menos a cada 90 dias.' : '', d.qualidade_ligada ? '' : 'Ligue a qualidade contínua (Qualidade).'].filter(Boolean).join(' ')),
        it('Prestação de contas', 'Relatório periódico de uso', d.relatorio_mensal ? 'atende' : 'parcial',
            `Relatório mensal automático: ${d.relatorio_mensal ? 'ligado' : 'desligado (gerado sob demanda)'}. Conectores externos ligados: ${d.conectores}.`,
            d.relatorio_mensal ? '' : 'Ligue o relatório mensal (Governança).'),
        // C5: OWASP Top 10 para aplicações agênticas (2026), aplicado ao orquestrador, agentes, skills e pipelines.
        it('OWASP ASI01', 'Sequestro do objetivo do agente', 'atende',
            'O pedido da pessoa é o objetivo; conteúdo lido entra marcado como material, nunca como ordem; cada agente recebe só a tarefa e as fontes (contexto isolado), sem as notas dos outros.'),
        it('OWASP ASI02', 'Uso indevido de ferramentas', d.acoes_automaticas > 0 ? 'parcial' : 'atende',
            `Agentes só têm ferramentas de leitura do acervo, ligadas por agente e por perfil; ações nos módulos são propostas que a pessoa confirma (sem confirmação: ${d.acoes_automaticas}).`,
            d.acoes_automaticas > 0 ? 'Revise as ações que rodam sem confirmação (Ações do assistente).' : ''),
        it('OWASP ASI03', 'Abuso de identidade e de privilégio', 'atende',
            'O assistente e os agentes agem com o acesso de quem pergunta (cada documento é conferido); ação automática roda em nome de uma pessoa responsável; credenciais nunca vão à IA.'),
        it('OWASP ASI04', 'Cadeia de suprimentos agêntica', d.conectores > 0 ? 'parcial' : 'atende',
            `Agentes, skills e pipelines são configuração do órgão (ou cópia da biblioteca, instalada por quem configura); nada é baixado ou trocado durante a resposta. Conectores ligados: ${d.conectores} (só trazem dados).`,
            d.conectores > 0 ? 'Confira periodicamente quem mantém cada conector ligado e o que ele traz (Conectores).' : ''),
        it('OWASP ASI05', 'Execução inesperada de código', 'atende',
            'O assistente não executa código: agentes, skills e pipelines são texto e regras; as ações nos módulos são operações fechadas do SIGO, com validação no servidor.'),
        it('OWASP ASI06', 'Envenenamento de memória e de contexto', 'atende',
            `Memória pessoal ${d.memoria_pessoal ? 'só guarda o que a pessoa aprova, com histórico apagável' : 'desligada'}; o cache de respostas confere de novo o acesso e a versão dos documentos; nada que a IA lê vira instrução permanente.`),
        it('OWASP ASI07', 'Comunicação insegura entre agentes', 'atende',
            'Agentes conversam só dentro do servidor, pelo orquestrador; a saída de um agente chega ao outro como material resumido (achados, lacunas, confiança), nunca como ordem; não há agente de fora.'),
        it('OWASP ASI08', 'Falhas em cascata', d.orcamento_mensal_brl ? 'atende' : 'parcial',
            `Teto por resposta e orçamento mensal (${d.orcamento_mensal_brl ? 'definido' : 'não definido'}); limite de rodadas do orquestrador; revisão final com no máximo uma reescrita; a pessoa pode parar a resposta.`,
            d.orcamento_mensal_brl ? '' : 'Defina o orçamento mensal (Orçamento).'),
        it('OWASP ASI09', 'Exploração da confiança da pessoa no agente', d.conferencia === 'ia' ? 'atende' : 'parcial',
            `Respostas mostram fontes, trilha e confiança dos agentes; citação sem apoio é marcada; conferência das citações: ${d.conferencia === 'ia' ? 'regras e IA' : d.conferencia === 'regras' ? 'só regras' : 'desligada'}.`,
            d.conferencia === 'ia' ? '' : 'Ligue a conferência das citações com IA (Assistente).'),
        it('OWASP ASI10', 'Agentes fora de controle', 'atende',
            'Cada chamada de agente fica registrada com o nome dele (finalidade, custo); quem configura desliga um agente, skill ou pipeline na hora; a avaliação mede a rota que o orquestrador seguiu.'),
    ];
}

export function resumoMatriz(itens: ItemConformidade[]) {
    return { atende: itens.filter((x) => x.situacao === 'atende').length, parcial: itens.filter((x) => x.situacao === 'parcial').length, nao_atende: itens.filter((x) => x.situacao === 'nao_atende').length };
}

export function matrizMarkdown(orgao: string, gerado_em: string, itens: ItemConformidade[]): string {
    const r = resumoMatriz(itens);
    const c = md;
    return [
        `# Matriz de conformidade do Laboratório: ${md(orgao)}`,
        `Gerada em ${gerado_em.slice(0, 10).split('-').reverse().join('/')} a partir da configuração em vigor. Atende: ${r.atende}; em parte: ${r.parcial}; não atende: ${r.nao_atende}.`,
        'Referências: OWASP Top 10 para aplicações com LLM (2025), OWASP Top 10 para aplicações agênticas (2026), LGPD (Lei 13.709/2018) e supervisão humana. Normas de IA de outros ramos do MP (como a Resolução Conjunta PGJ/CGMP 6/2025 do MPMG e a Recomendação CMPF 1/2026 do MPF) servem de comparação; conferir vigência e redação. É apoio à gestão, não parecer jurídico.',
        `| Referência | Requisito | Situação | Evidência | O que fazer |\n| --- | --- | --- | --- | --- |\n${itens.map((x) => `| ${c(x.ref)} | ${c(x.requisito)} | ${NOME_SITUACAO_CONF[x.situacao]} | ${c(x.evidencia)} | ${c(x.acao) || '—'} |`).join('\n')}`,
    ].join('\n\n') + '\n';
}
