"use strict";
// A11: governança do Laboratório (docs/LABORATORIO.md 6.20): política de uso com aceite, ficha do assistente
// (transparência) e relatório mensal para o encarregado de dados e o RIPD. Regras puras, testadas em
// test/labGovernanca.test.js.
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOME_SITUACAO_CONF = exports.mesValido = exports.precisaAceitar = exports.MAX_POLITICA = exports.InvalidoGovernanca = void 0;
exports.politicaNova = politicaNova;
exports.mesAnterior = mesAnterior;
exports.fichaMarkdown = fichaMarkdown;
exports.relatorioMarkdown = relatorioMarkdown;
exports.matrizConformidade = matrizConformidade;
exports.resumoMatriz = resumoMatriz;
exports.matrizMarkdown = matrizMarkdown;
class InvalidoGovernanca extends Error {
}
exports.InvalidoGovernanca = InvalidoGovernanca;
exports.MAX_POLITICA = 20000;
/** Política nova: texto limpo; a versão sobe quando o texto muda (quem já aceitou precisa aceitar de novo). */
function politicaNova(atual, texto) {
    const t = String(texto !== null && texto !== void 0 ? texto : '').replace(/\r\n?/g, '\n').trim();
    if (t.length > exports.MAX_POLITICA)
        throw new InvalidoGovernanca(`Política longa demais (até ${exports.MAX_POLITICA.toLocaleString('pt-BR')} caracteres).`);
    const versao = Number(atual === null || atual === void 0 ? void 0 : atual.versao) || 0;
    return { texto: t, versao: t === ((atual === null || atual === void 0 ? void 0 : atual.texto) || '') ? versao : t ? versao + 1 : versao };
}
/** Precisa aceitar antes de usar? Só quando há política e a versão aceita é outra. */
const precisaAceitar = (p, versaoAceita) => !!(p === null || p === void 0 ? void 0 : p.texto) && Number(versaoAceita) !== p.versao;
exports.precisaAceitar = precisaAceitar;
const mesValido = (m) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m !== null && m !== void 0 ? m : '')) ? String(m) : '');
exports.mesValido = mesValido;
/** Mês anterior ao de `agora` (AAAA-MM), no fuso de Brasília. */
function mesAnterior(agora) {
    const b = new Date(agora.getTime() - 3 * 3600000);
    const d = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() - 1, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
const brl = (v) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
const md = (t) => String(t !== null && t !== void 0 ? t : '').replace(/\s+/g, ' ').replace(/([|*_`#<>[\]])/g, '\\$1').trim();
const lista = (xs, vazio = '(nenhum)') => (xs.length ? xs.map((x) => `- ${x}`).join('\n') : `- ${vazio}`);
/** Ficha do assistente em Markdown: o que ele é, o que usa e o que pode fazer (sem chaves nem dados de pessoas). */
function fichaMarkdown(d) {
    var _a;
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
            `Reaproveitar respostas de perguntas parecidas: ${((_a = d.cache_semantico) === null || _a === void 0 ? void 0 : _a.ligado) ? `ligado (só para a mesma pessoa, até 7 dias, semelhança mínima de ${Math.round(d.cache_semantico.limiar * 100)}%, fontes conferidas de novo)` : 'desligado'}`,
            'Conteúdo lido vai ao modelo marcado como dado; texto com cara de ordem gera aviso e, com ele ou com conteúdo de fora, nenhuma ação roda sozinha',
            'CPF, CNPJ, e-mail e telefone não vão a serviços de fora (web, páginas, GitHub, MCP)',
            'Sigilo restrito só vai à IA com a marcação expressa do órgão; chaves e credenciais nunca vão à IA',
            `Política de uso: ${d.politica_versao ? `versão ${d.politica_versao}, aceite exigido de quem usa` : 'não publicada'}`,
        ]),
        `## Qualidade medida\n\n${d.avaliacao ? `Última avaliação ("${md(d.avaliacao.nome)}"${d.avaliacao.em ? `, ${d.avaliacao.em.slice(0, 10).split('-').reverse().join('/')}` : ''}): nota média ${d.avaliacao.nota_media === null ? '—' : String(d.avaliacao.nota_media).replace('.', ',')} de 10.` : 'Nenhuma avaliação feita ainda.'}`,
    ].join('\n\n') + '\n';
}
/** Relatório do mês (para o encarregado de dados e o RIPD): uso, custo, qualidade, ações e conectores. Sem conteúdo de conversas. */
function relatorioMarkdown(d) {
    const [a, m] = d.mes.split('-');
    const pct = d.uteis + d.nao_uteis ? `${Math.round((d.uteis / (d.uteis + d.nao_uteis)) * 100)}% úteis` : 'sem avaliações';
    const nomesAcao = {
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
        ...(d.matriz ? [`## Conformidade (na data do relatório)\n\n${(() => { const r = resumoMatriz(d.matriz); return `Atende: ${r.atende}; em parte: ${r.parcial}; não atende: ${r.nao_atende}.`; })()}\n\n${lista(d.matriz.filter((x) => x.situacao !== 'atende').map((x) => `${md(x.ref)} (${exports.NOME_SITUACAO_CONF[x.situacao].toLowerCase()}): ${md(x.acao || x.evidencia)}`), 'todos os itens atendidos')}`] : []),
    ].join('\n\n') + '\n';
}
exports.NOME_SITUACAO_CONF = { atende: 'Atende', parcial: 'Atende em parte', nao_atende: 'Não atende' };
/**
 * Cada linha liga um requisito de referência (OWASP Top 10 para aplicações com LLM, 2025; LGPD; supervisão humana) ao
 * que o SIGO faz e ao que o órgão configurou. Controles embutidos (sem opção de desligar) contam como "Atende".
 * O que depende de ato fora do sistema (aprovar o RIPD, base legal) fica "Atende em parte", com a ação a tomar.
 */
function matrizConformidade(d) {
    const it = (ref, requisito, situacao, evidencia, acao = '') => ({ ref, requisito, situacao, evidencia, acao });
    const avalVelha = !d.avaliacao || d.avaliacao.dias > 90;
    return [
        it('OWASP LLM01', 'Injeção de instruções (prompt injection)', 'atende', 'Conteúdo lido (acervo, anexos, conectores) vai ao modelo marcado como dado; texto com cara de ordem gera aviso; com ele, ou com conteúdo de fora, nenhuma ação roda sozinha.'),
        it('OWASP LLM02', 'Divulgação de informação sensível', d.restrito_ia && d.residencia === 'livre' ? 'parcial' : 'atende', `Sigilo restrito à IA: ${d.restrito_ia ? 'liberado pelo órgão' : 'bloqueado'}. CPF, CNPJ, e-mail e telefone não vão a serviços de fora. O assistente só vê o que a pessoa vê.`, d.restrito_ia && d.residencia === 'livre' ? 'Com sigilo restrito liberado, considere a regra "Documentos restritos e registros com sigilo só no Brasil" (Provedores e chaves).' : ''),
        it('OWASP LLM06', 'Agência excessiva', d.acoes_automaticas > 0 || d.automacoes_ativas > 0 ? 'parcial' : 'atende', `Ações ligadas: ${d.acoes_ligadas}; sem confirmação: ${d.acoes_automaticas}. Ações automáticas ativas: ${d.automacoes_ativas}. Cada ação exige a atribuição da pessoa e fica no histórico; irreversíveis nunca rodam sozinhas.`, d.acoes_automaticas > 0 || d.automacoes_ativas > 0 ? 'Revise periodicamente as ações sem confirmação e as ações automáticas (responsável, teto e simulação).' : ''),
        it('OWASP LLM08', 'Fragilidades em vetores e busca', 'atende', 'A busca por sentido roda no servidor e confere o acesso de cada documento antes de usá-lo; trechos nunca vão ao navegador.'),
        it('OWASP LLM09', 'Desinformação (respostas sem apoio nas fontes)', d.conferencia === 'ia' ? 'atende' : d.conferencia === 'regras' ? 'parcial' : 'nao_atende', `Conferência das citações: ${d.conferencia === 'ia' ? 'regras e IA' : d.conferencia === 'regras' ? 'só regras' : 'desligada'}. Crítico em algum nível de esforço: ${d.critico ? 'sim' : 'não'}. Respostas marcam "(sem fonte)".`, d.conferencia === 'ia' ? '' : 'Ligue a conferência das citações com IA (Assistente).'),
        it('OWASP LLM10', 'Consumo sem limite', d.orcamento_mensal_brl ? 'atende' : 'nao_atende', `Orçamento mensal: ${d.orcamento_mensal_brl ? `R$ ${d.orcamento_mensal_brl.toFixed(2).replace('.', ',')}` : 'não definido'}; teto por resposta em cada nível de esforço; avisos em 50, 80 e 100%.`, d.orcamento_mensal_brl ? '' : 'Defina o orçamento mensal (Orçamento); sem ele não há chamada à IA.'),
        it('LGPD art. 33', 'Transferência internacional de dados', d.residencia === 'tudo' || !d.fora_do_brasil.length ? 'atende' : d.residencia === 'sensivel' ? 'parcial' : 'nao_atende', `Regra: ${d.residencia === 'tudo' ? 'tudo só no Brasil' : d.residencia === 'sensivel' ? 'restritos e sigilo só no Brasil' : 'sem exigência'}. Modelos em uso fora do Brasil: ${d.fora_do_brasil.join(', ') || 'nenhum'}.`, d.residencia === 'tudo' || !d.fora_do_brasil.length ? '' : 'Registre no RIPD a base para a transferência (art. 33) ou restrinja a regra de tratamento no Brasil.'),
        it('LGPD art. 6º, III', 'Necessidade (guardar só o necessário)', 'atende', `Conversas guardadas por ${d.retencao_dias} dias; memória pessoal ${d.memoria_pessoal ? 'ligada, só com o que a pessoa aprova, com histórico apagável' : 'desligada'}.`),
        it('LGPD art. 6º, VI', 'Transparência com quem usa', d.politica_versao ? 'atende' : 'nao_atende', `Política de uso: ${d.politica_versao ? `versão ${d.politica_versao}, com aceite` : 'não publicada'}. Cada resposta mostra as fontes e a trilha.`, d.politica_versao ? '' : 'Publique a política de uso (Governança).'),
        it('LGPD art. 37', 'Registro das operações', 'atende', 'Cada chamada à IA fica registrada (pessoa, finalidade, provedor, modelo, custo), sem o conteúdo; configuração, ações e exclusões ficam na auditoria.'),
        it('LGPD art. 38', 'Relatório de impacto (RIPD)', 'parcial', 'O resumo para o RIPD é gerado pela plataforma a partir da configuração em vigor.', 'Aprovar o RIPD com o encarregado de dados e registrar a base legal e a finalidade (fora do sistema).'),
        it('Supervisão humana', 'Pessoa decide; nada roda sozinho sem configuração', d.automacoes_ativas > 0 ? 'parcial' : 'atende', `Propostas de ação aguardam confirmação; ${d.automacoes_ativas} ação(ões) automática(s) ativa(s), cada uma com pessoa responsável.`, d.automacoes_ativas > 0 ? 'Confira os responsáveis e as execuções das ações automáticas.' : ''),
        it('Avaliação e monitoramento', 'Medir a qualidade antes e durante o uso', !avalVelha && d.qualidade_ligada ? 'atende' : !avalVelha || d.qualidade_ligada ? 'parcial' : 'nao_atende', `Última avaliação: ${d.avaliacao ? `"${d.avaliacao.nome}", nota ${d.avaliacao.nota_media === null ? '—' : String(d.avaliacao.nota_media).replace('.', ',')}, há ${d.avaliacao.dias} dia(s)` : 'nenhuma'}. Qualidade contínua: ${d.qualidade_ligada ? 'ligada' : 'desligada'}.`, [avalVelha ? 'Rode a avaliação (Avaliação) ao menos a cada 90 dias.' : '', d.qualidade_ligada ? '' : 'Ligue a qualidade contínua (Qualidade).'].filter(Boolean).join(' ')),
        it('Prestação de contas', 'Relatório periódico de uso', d.relatorio_mensal ? 'atende' : 'parcial', `Relatório mensal automático: ${d.relatorio_mensal ? 'ligado' : 'desligado (gerado sob demanda)'}. Conectores externos ligados: ${d.conectores}.`, d.relatorio_mensal ? '' : 'Ligue o relatório mensal (Governança).'),
    ];
}
function resumoMatriz(itens) {
    return { atende: itens.filter((x) => x.situacao === 'atende').length, parcial: itens.filter((x) => x.situacao === 'parcial').length, nao_atende: itens.filter((x) => x.situacao === 'nao_atende').length };
}
function matrizMarkdown(orgao, gerado_em, itens) {
    const r = resumoMatriz(itens);
    const c = md;
    return [
        `# Matriz de conformidade do Laboratório: ${md(orgao)}`,
        `Gerada em ${gerado_em.slice(0, 10).split('-').reverse().join('/')} a partir da configuração em vigor. Atende: ${r.atende}; em parte: ${r.parcial}; não atende: ${r.nao_atende}.`,
        'Referências: OWASP Top 10 para aplicações com LLM (2025), LGPD (Lei 13.709/2018) e supervisão humana. É apoio à gestão, não parecer jurídico.',
        `| Referência | Requisito | Situação | Evidência | O que fazer |\n| --- | --- | --- | --- | --- |\n${itens.map((x) => `| ${c(x.ref)} | ${c(x.requisito)} | ${exports.NOME_SITUACAO_CONF[x.situacao]} | ${c(x.evidencia)} | ${c(x.acao) || '—'} |`).join('\n')}`,
    ].join('\n\n') + '\n';
}
//# sourceMappingURL=labGovernanca.js.map