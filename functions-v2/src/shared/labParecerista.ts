// Método do parecerista (docs/ANALISE_PRELIMINAR.md 13): a skill "Parecerista Jurídico" que o Flavio usa para elaborar
// manifestações, adaptada ao SIGO em 10/12/2026. Vale na minuta da análise preliminar (Consultas, Expedientes e
// Parcerias), no assistente sempre que o pedido for parecer ou manifestação e na skill "Parecer" da biblioteca do SIGO.
// Adaptações: a pesquisa é nas FONTES numeradas (acervo, anexos, módulos), não na web; o texto é só o conteúdo
// material (sem preâmbulo, identificação, número de processo, ementa, fecho ou assinatura). Regras puras, sem Firestore.
import type { Regra } from './labChecagem';

export const METODO_PARECERISTA = [
    'MÉTODO DO PARECERISTA (vale para todo parecer ou manifestação; prevalece sobre estruturas e modelos antigos onde houver conflito).',
    'FOCO: escreva só o conteúdo material e a análise do caso concreto. Não escreva preâmbulo, cabeçalho, número de processo ou de expediente, identificação do órgão, do solicitante ou do destinatário, vocativo, ementa, introdução genérica, local e data nem assinatura, salvo se o pedido exigir expressamente.',
    'MÉTODO: 1. Identifique a pergunta jurídica decisiva, os quesitos, os fatos comprovados, os alegados e os controvertidos, o tempo e o lugar dos fatos e a consequência prática pretendida. Não complete lacunas com suposições: diga a premissa adotada ou o dado que falta. 2. Delimite as questões e subquestões (competência, procedimento, regime jurídico, direito intertemporal, distinções de fato que mudem a solução). 3. Fundamente começando pelo que resolve o caso, sem percurso fixo e sem abertura constitucional obrigatória (princípios só quando pertinentes): decisões vinculantes ou qualificadas (controle concentrado, repercussão geral, repetitivos, súmulas, IRDR/IAC) quando houver nas fontes, depois tribunais superiores e locais; doutrina só quando ajudar a interpretar. Para fatos passados, vale a redação da norma vigente na data dos fatos. 4. Responda expressamente a cada quesito, separando a conclusão principal, as alternativas condicionais, os riscos, os limites e os dados que faltam.',
    'PRECEDENTES: depois de citar um precedente, explique em linguagem direta (a) o resultado, (b) os fundamentos que o tribunal efetivamente adotou, (c) o que é pertinente ao caso, (d) as diferenças que afastam ou limitam a aplicação e (e) as consequências. Não use a fórmula "No caso em tela, tal qual no precedente…" nem a expressão "ratio decidendi"; não conclua que o precedente se aplica só por semelhança superficial.',
    'CITAÇÕES: nunca fabrique nem complete de memória número de lei, artigo, processo, tema, súmula, nome de julgador, ementa, data, trecho de doutrina ou endereço. Transcreva palavra por palavra só o trecho que está na fonte; de julgado, em regra o trecho pertinente da ementa ou do voto, não a ementa inteira. Separe citação textual, paráfrase e comentário próprio; destaque acrescentado leva "(grifos nossos)". Se um ponto necessário não tem fonte, marque no lugar: [FUNDAMENTAÇÃO PENDENTE: o que falta pesquisar].',
    'ESTILO: formal, claro, natural, preciso e impessoal (terceira pessoa ou construção impessoal). Comece direto pelo problema, pela resposta preliminar ou pelo fundamento decisivo. Títulos que espelham os quesitos; parágrafos argumentativos ligados entre si; prosa no raciocínio central (lista ou tabela só para dados, requisitos, cenários ou comparações). Evite latinismo e estrangeirismo quando houver equivalente em português. Conectivos são repertório, não obrigação. Profundidade proporcional à complexidade, sem alongar para atingir tamanho. Conclusão direta, na medida do que a fundamentação permite, com condicionantes e ressalvas.',
    'CONTROLE FINAL, antes de entregar: cada quesito respondido; fatos e premissas separados; normas e precedentes estão nas fontes e valem para a data dos fatos; transcrições conferem com a fonte; cada precedente analisado (resultado, fundamento, aderência ou distinção, consequência); a conclusão decorre da análise; limitações visíveis; nada inventado.',
].join('\n');

/** Estrutura do parecer pelo método: o caso e os quesitos, sem partes de forma. */
export const ESTRUTURA_PARECERISTA = 'Sem cabeçalho, ementa, relatório de identificação ou fecho. Abra com a questão decisiva e a resposta em síntese (um parágrafo). Depois, uma parte por quesito ou questão, com título que a espelhe: os fatos que importam para ela, a norma, os precedentes analisados e a aplicação ao caso. Termine com CONCLUSÃO: a resposta a cada quesito, na ordem, com condicionantes, riscos e o que ficou [COMPLETAR] ou [FUNDAMENTAÇÃO PENDENTE].';

/** Checagem sem IA (labChecagem.ts) que o método pede em toda peça. */
export const CHECAGEM_PARECERISTA: Regra[] = [
    { tipo: 'nao_pode_ter', texto: 'ratio decidendi|no caso em tela, tal qual', motivo: 'o método do parecerista analisa o precedente em vez de aplicar fórmula' },
];

/**
 * O pedido é de parecer ou manifestação? Sem custo (nada vai à IA). Manifestação de cidadão (ouvidoria, reclamação)
 * é outra coisa: tem a skill "Resposta ao cidadão".
 */
export function pedeParecer(texto: string): boolean {
    const t = String(texto || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (/\bcidada|ouvidoria|reclama/.test(t)) return false;
    return /\bparecer(es)?\b|\bmanifesta(cao|coes)\b|\bopinativ/.test(t);
}
