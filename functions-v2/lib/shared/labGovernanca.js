"use strict";
// A11: governança do Laboratório (docs/LABORATORIO.md 6.20): política de uso com aceite, ficha do assistente
// (transparência) e relatório mensal para o encarregado de dados e o RIPD. Regras puras, testadas em
// test/labGovernanca.test.js.
Object.defineProperty(exports, "__esModule", { value: true });
exports.mesValido = exports.precisaAceitar = exports.MAX_POLITICA = exports.InvalidoGovernanca = void 0;
exports.politicaNova = politicaNova;
exports.mesAnterior = mesAnterior;
exports.fichaMarkdown = fichaMarkdown;
exports.relatorioMarkdown = relatorioMarkdown;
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
    ].join('\n\n') + '\n';
}
//# sourceMappingURL=labGovernanca.js.map