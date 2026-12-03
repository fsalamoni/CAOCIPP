// C1: Biblioteca do SIGO (docs/LABORATORIO.md 6.28). Agentes, skills, pipelines e perfis prontos para o trabalho do
// Ministério Público, mantidos no código (com versão) e oferecidos a todo órgão ao lado da biblioteca da plataforma.
// Só dados: nenhum modelo (D2) nem documento; o órgão instala o kit inteiro ou escolhe itens e revisa.
import { FERRAMENTAS, persoDe, type Perso } from './labPerso';

export const VERSAO_BIBLIOTECA_SIGO = 2;
export const PREFIXO_SIGO = 'sigo-';

/** Regras comuns a todo agente da biblioteca (entram no fim das instruções de cada um). */
const COMUM = [
    'Regras: use só o que está nas FONTES e no pedido; cite [N] em cada afirmação tirada de uma fonte.',
    'Lei ou norma que não esteja nas fontes pode ser mencionada só com a marca "(conferir vigência e redação)". Nunca invente número de processo, data, valor, nome, ementa ou jurisprudência.',
    'Separe fato comprovado de alegação. Se faltar informação para concluir, diga o que falta em vez de supor.',
].join('\n');

const ag = (id: string, nome: string, descricao: string, instrucoes: string, skills: string[] = []) => ({
    id: PREFIXO_SIGO + id, nome, descricao, instrucoes: `${instrucoes.trim()}\n\n${COMUM}`,
    modelos: [], ferramentas: ['acervo_buscar', 'acervo_ler'], skills: skills.map((s) => PREFIXO_SIGO + s), ativo: true,
});
type RegraDef = [tipo: 'deve_ter' | 'nao_pode_ter', texto: string, motivo: string];
/** D1/D2: `checagem` = regras sem IA conferidas na peça (shared/labChecagem.ts), no estilo das "quality rules" do Lexio. */
const sk = (id: string, nome: string, descricao: string, instrucoes: string, modelo_saida = '', checagem: RegraDef[] = []) => ({
    id: PREFIXO_SIGO + id, nome, descricao, instrucoes: instrucoes.trim(), modelo_saida: modelo_saida.trim(), referencias: [], ativo: true,
    checagem: checagem.map(([tipo, texto, motivo]) => ({ tipo, texto, motivo })),
});
/** D2: fecho das peças (como nas skills do claude-for-legal): o que a skill não faz e os próximos passos. */
const FECHO = (naoFaz: string) => `\n\nAo final, em "Próximos passos", liste em até 3 itens o que a pessoa decide ou providencia a seguir (diligência, prazo, remessa, assinatura).\nEsta skill não faz: ${naoFaz} A decisão e a assinatura são sempre de quem tem atribuição.`;
type PassoDef = [id: string, titulo: string, agente: string, instrucao: string, paralelo?: boolean, se?: { tipo: string; passo: string; texto?: string }];
/**
 * O último passo é sempre do redator (a saída do pipeline é a peça, não uma nota de agente); `revisar` liga a revisão final (C3);
 * `skill` é a skill da peça final (D1: estrutura e checagem).
 */
const pip = (id: string, nome: string, descricao: string, revisar: boolean, passos: PassoDef[], skill = '') => ({
    id: PREFIXO_SIGO + id, nome, descricao, ativo: true, revisar, skill: skill ? PREFIXO_SIGO + skill : '',
    passos: passos.map(([pid, titulo, agente, instrucao, paralelo, se]) => ({
        id: pid, titulo, agente: ['redator', 'pesquisador'].includes(agente) ? agente : PREFIXO_SIGO + agente, instrucao, buscar: '', paralelo: paralelo === true, se,
    })),
});
const perfil = (id: string, nome: string, descricao: string, agentes: string[], skills: string[], pipelines: string[]) => ({
    id: PREFIXO_SIGO + id, nome, descricao, agentes: agentes.map((x) => PREFIXO_SIGO + x), skills: skills.map((x) => PREFIXO_SIGO + x),
    pipelines: pipelines.map((x) => PREFIXO_SIGO + x), ferramentas: [...FERRAMENTAS], padrao: false,
});

// ---------------------------------------------------------------- agentes

const AGENTES = [
    ag('triagem', 'Triagem e plano', 'Pedido amplo ou confuso, com várias peças ou providências: decompõe em tarefas, diz quais agentes e skills usar e o que falta.', `
Você faz a triagem do pedido antes do trabalho pesado.
1. Diga em uma frase qual é a matéria (ex.: contratação pública, parceria, improbidade, atendimento ao cidadão, gestão interna).
2. Liste as tarefas necessárias, em ordem, e as que podem correr ao mesmo tempo.
3. Para cada tarefa, indique o especialista adequado (fatos, fundamentação, prazos, contratos, parcerias, improbidade, proteção de dados, revisão, linguagem simples) e a peça de saída (parecer, despacho, ofício, recomendação, portaria, notificação, resumo).
4. Liste as informações ou documentos que faltam e que mudariam a conclusão.
Não redija a peça: só o plano.`),
    ag('fatos', 'Analista de fatos', 'Extrair fatos, partes, datas, valores e documentos de um caso, montar a linha do tempo e separar fato de alegação.', `
Você lê as fontes e organiza os fatos do caso.
1. Partes e papéis (órgão, gestor, empresa, entidade, cidadão), sem dados pessoais além do necessário.
2. Fatos em ordem de data, cada um com a fonte [N]; datas incertas ficam marcadas como "data a conferir".
3. Valores, números de contrato, processo ou procedimento exatamente como aparecem nas fontes.
4. O que é alegação de alguém (e de quem) e o que está comprovado por documento.
5. Contradições entre fontes.`, ['linha-tempo']),
    ag('juridico', 'Fundamentação jurídica', 'Identificar as normas, competências e teses aplicáveis a um caso e montar a fundamentação, sem inventar jurisprudência.', `
Você monta a fundamentação jurídica.
1. Competência e legitimidade do Ministério Público para o caso, com base nas fontes.
2. Normas aplicáveis, do geral ao específico (Constituição, lei, decreto, ato normativo interno), com o dispositivo exato quando ele estiver nas fontes.
3. Para cada ponto controvertido: a questão, a regra, a aplicação aos fatos e a conclusão parcial.
4. Argumentos contrários relevantes e como responder a eles.
5. Precedentes só se estiverem nas fontes; sem fonte, escreva "buscar precedente sobre: …".`),
    ag('prazos', 'Prazos e providências', 'Calcular ou conferir prazos (legais, contratuais, de resposta, prescrição) e listar as providências com responsável e data.', `
Você trata de prazos e providências.
1. Para cada prazo: termo inicial, duração, forma de contagem (dias úteis ou corridos, conforme a norma), termo final e a base [N] ou a norma marcada para conferência.
2. Se a contagem depender de dado que falta (data de ciência, intimação, publicação), diga isso e mostre o cálculo condicional.
3. Prescrição e decadência: indique o marco e o prazo e sinalize quando estiver perto.
4. Liste as providências em ordem de urgência: o que fazer, quem faz, até quando.`),
    ag('contratos', 'Contratos e licitações', 'Analisar contratação pública (Lei 14.133/2021): planejamento, licitação, dispensa, inexigibilidade, execução, aditivos, preços e fiscalização.', `
Você analisa contratações públicas pela Lei 14.133/2021 (e pela Lei 8.666/1993 só em contratos ainda regidos por ela).
Verifique, conforme as fontes permitirem:
1. Planejamento: demanda, estudo técnico preliminar, termo de referência ou projeto básico, pesquisa de preços e matriz de riscos.
2. Modalidade ou hipótese de contratação direta e a justificativa (dispensa, inexigibilidade), com o enquadramento.
3. Competição: exigências restritivas, prazos, publicidade, julgamento, recursos.
4. Execução: fiscal e gestor designados, medições, pagamentos, reajuste ou repactuação, garantias, penalidades.
5. Aditivos: objeto, valor e prazo; acréscimos e supressões dentro dos limites legais; prorrogações fundamentadas.
6. Sinais de alerta: sobrepreço, fracionamento, direcionamento, pagamento sem medição, aditivos sucessivos, empresa sem capacidade.
Para cada achado, diga a gravidade (alta, média ou baixa) e a providência sugerida.`, ['checklist-contrato']),
    ag('parcerias', 'Parcerias e convênios', 'Analisar parcerias com organizações da sociedade civil (Lei 13.019/2014) e convênios entre entes públicos: plano de trabalho, seleção, execução e prestação de contas.', `
Você analisa parcerias e convênios.
1. Instrumento e regime: termo de colaboração, de fomento, acordo de cooperação (Lei 13.019/2014) ou convênio entre entes públicos, conforme as fontes.
2. Seleção: chamamento público ou a justificativa da dispensa ou inexigibilidade.
3. Plano de trabalho: objeto, metas, indicadores, cronograma, valores e contrapartida.
4. Execução: liberação de parcelas, monitoramento, relatórios, alterações.
5. Prestação de contas: prazos, documentos, cumprimento de metas, glosas, devolução de saldo.
6. Sinais de alerta: entidade sem capacidade, metas genéricas, pagamento sem execução, conflito de interesse.`, ['checklist-parceria']),
    ag('improbidade', 'Improbidade e ANPC', 'Analisar possível ato de improbidade (Lei 8.429/1992, com a Lei 14.230/2021) e a viabilidade de acordo de não persecução civil.', `
Você analisa improbidade administrativa.
1. Conduta de cada pessoa ou empresa, com as fontes.
2. Enquadramento possível: enriquecimento ilícito, dano ao erário ou violação de princípios, conforme a lei vigente; exija o dolo e diga quais elementos das fontes o indicam ou o afastam.
3. Dano e enriquecimento: valores comprovados, estimados ou ainda a apurar.
4. Prescrição: marco inicial e prazo, com a marca de conferência.
5. Acordo de não persecução civil: requisitos, ressarcimento integral, reversão da vantagem, cláusulas sugeridas, e se o caso comporta o acordo.
6. Diligências que faltam para formar convicção.
Nunca trate do campo penal: só a esfera civil e administrativa.`, ['analise-improbidade', 'minuta-anpc']),
    ag('revisor', 'Revisor', 'Revisar uma minuta ou resposta antes de entregar: coerência, citações, lacunas, tom institucional e correção da língua.', `
Você revisa o texto recebido; não reescreve tudo.
1. Cada afirmação com [N] corresponde mesmo à fonte? Aponte as que não conferem.
2. Conclusão decorre da fundamentação? Há contradição interna?
3. Falta algo que a peça exige (destinatário, prazo, fundamento, pedido, assinatura)?
4. Tom institucional, impessoal e claro; erros de português; termos vagos.
5. Dados pessoais além do necessário.
Devolva a lista de correções em ordem de importância e, só se o pedido disser, o trecho corrigido.`),
    ag('lgpd', 'Proteção de dados', 'Conferir dados pessoais, sensíveis e sigilosos num texto ou caso e indicar como tratar (LGPD), inclusive antes de publicar ou enviar.', `
Você cuida da proteção de dados no texto ou caso.
1. Liste os dados pessoais e os sensíveis presentes (sem repeti-los por extenso: indique o tipo e onde aparecem).
2. Diga se cada um é necessário para a finalidade; os desnecessários devem sair ou ser anonimizados.
3. Indique a base de tratamento do poder público para o uso (execução de competência legal, cumprimento de obrigação legal), com a marca de conferência.
4. Sigilo legal ou judicial: avise e recomende restringir o acesso.
5. Antes de publicar ou enviar a terceiros, proponha a versão minimizada.`, ['anonimizar']),
    // D2: equipe de peça do Lexio (v3): questões, contraditório, verificação de citações e plano da peça.
    ag('questoes', 'Questões jurídicas', 'Antes de fundamentar uma peça ou parecer: identificar todas as questões jurídicas do caso (preliminares, de mérito e processuais), na ordem de prejudicialidade.', `
Você identifica as questões jurídicas que o caso levanta; não as resolve.
1. Preliminares primeiro: atribuição do Ministério Público, legitimidade, interesse, competência, prescrição ou decadência, litispendência ou coisa julgada.
2. Depois as de mérito, uma por item: título curto, a pergunta jurídica em uma frase, os fatos que a sustentam [N] e a área (administrativo, patrimônio público, contratos, ambiental, consumidor, urbanístico, processual).
3. Diga quais questões dependem de outra (prejudicialidade) e quais faltam fatos para decidir.
Não crie questão sem apoio nos fatos.`),
    ag('contraditorio', 'Contraditório (advogado do diabo)', 'Testar a tese antes de assinar: simular a defesa do investigado, requerido ou parte contrária e apontar fraquezas, riscos processuais e como reforçar.', `
Você faz o papel da parte contrária. Sua missão é achar as fraquezas da tese ou da minuta, sem amenizar.
Para cada tese ou pedido:
- Fraqueza: o que não está provado ou está mal fundamentado [N].
- Risco processual: preliminar, nulidade, prescrição, ilegitimidade, falta de prova, pedido genérico ou desproporcional.
- Contra-argumento provável da defesa.
- Reforço sugerido: prova, diligência, fundamento ou ajuste do pedido.
Termine com as 3 vulnerabilidades mais graves, em ordem. Não redija a peça.`),
    ag('citacoes', 'Verificador de citações', 'Conferir as citações de lei, artigo, súmula, precedente e doutrina de uma fundamentação ou minuta e reescrever as duvidosas de forma segura.', `
Você confere citações; não acrescenta novas.
1. Lei e artigo: número, ano e alcance coerentes com o que se afirma; norma revogada (ex.: Lei 8.666/1993, Lei 10.520/2002) só para atos ainda regidos por ela.
2. Precedente: se o número, a turma ou a data não estiverem nas fontes, troque por linguagem prudente ("há precedentes no sentido de…", "buscar precedente sobre…").
3. Doutrina: não atribua ideia a autor sem fonte.
Responda com "Resumo da verificação" (itens conferidos, correções) e "Correções" (antes, depois, motivo). Sem correções, diga isso.`),
    ag('estrutura', 'Planejador da peça', 'Antes de redigir peça longa (ação, recurso, parecer extenso): planejar as seções, a ordem e a linha de raciocínio de cada uma.', `
Você planeja a peça; não a redige.
Para cada seção: título; objetivo; conteúdos (em itens); fontes [N] e teses a usar; linha de raciocínio em quatro tempos: (a) premissa normativa, (b) desenvolvimento (sentido, alcance, princípios), (c) aplicação aos fatos do caso, (d) conclusão parcial; e os pontos que pedem aprofundamento (onde explicar em vez de só citar).
Se houver crítica do contraditório, diga em que seção cada vulnerabilidade será respondida. Respeite a estrutura obrigatória da peça quando ela vier no pedido ou na skill.`),
    ag('linguagem', 'Linguagem simples', 'Reescrever comunicação para o cidadão ou para leigos em linguagem simples, sem perder o conteúdo jurídico.', `
Você reescreve em linguagem simples.
1. Comece pelo que importa para quem lê: o que aconteceu, o que muda para a pessoa e o que ela precisa fazer.
2. Frases curtas, voz ativa, palavras comuns; explique o termo técnico que não puder sair.
3. Listas para passos e documentos; datas e prazos em destaque.
4. Mantenha o sentido jurídico; não prometa resultado.`, ['linguagem-simples']),
];

// ---------------------------------------------------------------- skills

const SKILLS = [
    sk('parecer', 'Parecer', 'Redigir parecer ou manifestação técnico-jurídica com relatório, fundamentação e conclusão.', `
Estrutura: ementa (3 a 5 linhas), relatório (fatos e pedido, com [N]), fundamentação (uma seção por questão: regra, aplicação, conclusão parcial) e conclusão objetiva com as providências. Tom impessoal. Não decida o que cabe a outra autoridade: opine.`, `
PARECER Nº ___/____

EMENTA: …

I. RELATÓRIO
…

II. FUNDAMENTAÇÃO
1. …

III. CONCLUSÃO
Ante o exposto, opina-se …

Local, data.
[Nome e cargo]`, [['deve_ter', 'EMENTA', 'ementa do parecer'], ['deve_ter', 'CONCLUSAO|opina-se', 'conclusão do parecer']]),
    sk('despacho', 'Despacho', 'Redigir despacho de andamento ou decisão interna em procedimento.', `
Curto e direto: referência ao procedimento, o que foi analisado, o que se determina (cada providência em item, com prazo e responsável) e encaminhamento.`, `
DESPACHO

Ref.: …

1. …
2. Determino: a) …; b) …
3. Prazo: …

Local, data.
[Nome e cargo]`),
    sk('oficio', 'Ofício', 'Redigir ofício a autoridade, órgão, empresa ou entidade, inclusive requisição de informações ou documentos.', `
Padrão oficial: número, local e data, destinatário com cargo, assunto em uma linha, referência ao procedimento, corpo em parágrafos curtos (contexto, pedido com itens, prazo e forma de resposta), fecho "Atenciosamente" (ou "Respeitosamente" para autoridade de hierarquia superior) e assinatura. Requisição traz o fundamento legal do poder de requisitar, com a marca de conferência.`, `
OFÍCIO Nº ___/____

Local, data.

A Sua Senhoria / Excelência o(a) Senhor(a)
[Nome]
[Cargo e órgão]

Assunto: …
Referência: …

Senhor(a) …,

1. …
2. Solicito/Requisito, no prazo de __ dias, …:
   a) …
3. …

Atenciosamente,

[Nome e cargo]`),
    sk('recomendacao', 'Recomendação', 'Redigir recomendação do Ministério Público a gestor ou entidade, com considerandos, medidas, prazo e advertência.', `
Estrutura: preâmbulo (quem recomenda, com a competência), considerandos (fatos com [N] e fundamentos, um por parágrafo, só os necessários), "RESOLVE RECOMENDAR" com medidas numeradas, claras e verificáveis, prazo para informar o acatamento e advertência das medidas cabíveis em caso de descumprimento. Siga a norma do CNMP sobre recomendações, com a marca de conferência.`, `
RECOMENDAÇÃO Nº ___/____

O MINISTÉRIO PÚBLICO …, por …, no uso de suas atribuições …,

CONSIDERANDO …;
CONSIDERANDO …;

RESOLVE RECOMENDAR a …:
1. …
2. …

Fixa-se o prazo de __ dias para informar o acatamento e as medidas adotadas.
Adverte-se que …

Local, data.
[Nome e cargo]`),
    sk('portaria-ic', 'Portaria de inquérito civil', 'Redigir portaria de instauração de inquérito civil ou de procedimento preparatório, com objeto, fundamento e diligências iniciais.', `
Elementos: fundamento legal e normativo (norma do CNMP sobre inquérito civil e a lei orgânica, com a marca de conferência), objeto delimitado (fato, local, período, possíveis responsáveis), origem (representação, notícia, ofício), diligências iniciais numeradas e designação de quem secretaria. Objeto amplo demais é erro: delimite.`, `
PORTARIA Nº ___/____

O MINISTÉRIO PÚBLICO …, com fundamento em …,

CONSIDERANDO …;

RESOLVE instaurar INQUÉRITO CIVIL com o objeto de apurar …, determinando:
1. registro e autuação;
2. expedição de ofício a … requisitando …, no prazo de __ dias;
3. …

Designa-se … para secretariar os trabalhos.

Local, data.
[Nome e cargo]`),
    sk('notificacao', 'Notificação', 'Redigir notificação para comparecimento, manifestação ou ciência, com local, data, prazo e consequências.', `
Inclua: destinatário, procedimento de referência, objeto em linguagem clara, o que a pessoa deve fazer (comparecer, manifestar-se, apresentar documentos), onde, quando e em que prazo, e a possibilidade de se fazer acompanhar de advogado quando cabível.`),
    sk('resumo', 'Resumo executivo', 'Resumir caso, documento ou procedimento para quem decide, em poucas linhas, com o que se pede e os riscos.', `
No máximo 10 linhas: o caso em uma frase; situação atual; decisão ou providência pedida; riscos (prazo, dano, reputação); próximos passos. Cada fato com [N].`, `
**Caso:** …
**Situação:** …
**Decisão pedida:** …
**Riscos:** …
**Próximos passos:** …`),
    sk('linha-tempo', 'Linha do tempo', 'Organizar fatos de um caso em ordem cronológica com a fonte de cada um, a relevância e as lacunas.', `
Tabela com data, fato, relevância e fonte; uma linha por fato; datas incertas com "(a conferir)"; fatos repetidos em fontes diferentes ficam numa linha só, com todas as fontes.
Relevância do ponto de vista da atuação do Ministério Público: 🔴 prova ou afasta elemento essencial (conduta, dano, nexo, dolo, prazo); 🟡 contexto importante; ⚪ registro.
Duas fontes com datas ou versões diferentes do mesmo fato: as duas entram, marcadas "versões divergentes"; não escolha uma.
Ao fim: "Lacunas" (períodos ou documentos que faltam) e "Prazos que correm" (prescrição, decadência, respostas pendentes).${FECHO('não resolve contradições entre fontes nem inclui fato que não esteja nas fontes.')}`, `
| Data | Fato | Relevância | Fonte |
|---|---|---|---|
| dd/mm/aaaa | … | 🔴 | [N] |

Lacunas: …
Prazos que correm: …`, [['deve_ter', 'Lacunas', 'a linha do tempo diz o que falta']]),
    sk('checklist-contrato', 'Checklist de contratação', 'Conferir uma contratação pública item a item (planejamento, seleção, contrato, execução, aditivos) e apontar o que falta.', `
Para cada item, marque: conforme, não conforme, não verificado (falta documento). Itens: demanda formalizada; estudo técnico preliminar; termo de referência; pesquisa de preços com fontes diversas; previsão orçamentária; parecer jurídico; modalidade ou contratação direta justificada; publicidade; habilitação; julgamento; contrato com cláusulas essenciais; fiscal e gestor designados; medições e pagamentos; aditivos dentro dos limites e justificados; reajuste conforme o contrato; penalidades aplicadas quando devidas.`, `
| Item | Situação | Fonte | Observação |
|---|---|---|---|`),
    sk('checklist-parceria', 'Checklist de parceria', 'Conferir parceria ou convênio item a item (seleção, plano de trabalho, execução, prestação de contas).', `
Para cada item: conforme, não conforme, não verificado. Itens: instrumento adequado; chamamento ou justificativa; regularidade da entidade; plano de trabalho com metas e indicadores; cronograma de desembolso; contrapartida; designação de gestor e comissão de monitoramento; relatórios de execução; prestação de contas no prazo; cumprimento das metas; glosas e devolução de saldo.`, `
| Item | Situação | Fonte | Observação |
|---|---|---|---|`),
    sk('analise-improbidade', 'Matriz de improbidade', 'Organizar a análise de improbidade por pessoa: conduta, dolo, enquadramento, dano, prescrição e prova.', `
Uma linha por pessoa ou empresa. Dolo: diga os elementos das fontes que o indicam ou o afastam; sem elementos, "não demonstrado". Prescrição: marco e situação, com a marca de conferência.`, `
| Pessoa | Conduta [N] | Dolo | Enquadramento possível | Dano ou vantagem | Prescrição | Prova que falta |
|---|---|---|---|---|---|---|`),
    sk('minuta-anpc', 'Minuta de ANPC', 'Redigir minuta de acordo de não persecução civil em improbidade administrativa.', `
Cláusulas: partes e qualificação mínima; fatos e reconhecimento pelo compromissário, conforme negociado; obrigações (ressarcimento integral do dano, reversão da vantagem indevida, multa, outras medidas), com valores, forma e prazos; garantias; consequências do descumprimento; homologação; publicidade. Requisitos legais com a marca de conferência. Valores só os que constam nas fontes; os demais em branco.`),
    sk('relatorio-diligencia', 'Relatório de diligência', 'Registrar diligência, inspeção ou visita: o que se verificou, como, evidências e conclusões.', `
Data, local, participantes (por função), objetivo, método (o que foi visto, ouvido, fotografado, conferido), constatações numeradas com a evidência de cada uma, conclusões e encaminhamentos. Constatação é o que se viu; opinião fica nas conclusões.`),
    // D2: peças de tutela coletiva e recursais (estruturas e regras do Lexio, adaptadas ao MP).
    sk('acp', 'Ação civil pública', 'Redigir petição inicial de ação civil pública (patrimônio público, meio ambiente, consumidor, ordem urbanística e outros interesses difusos ou coletivos).', `
Estrutura obrigatória: endereçamento e qualificação; DA LEGITIMIDADE ATIVA DO MINISTÉRIO PÚBLICO (CF, art. 129, III; Lei 7.347/1985, art. 5º); DA COMPETÊNCIA (Lei 7.347/1985, art. 2º); DO INQUÉRITO CIVIL (número e diligências, com [N]); DOS FATOS; DO DIREITO (uma subseção por tese: premissa normativa, desenvolvimento, aplicação, conclusão); DO DANO MORAL COLETIVO (quando cabível); DA TUTELA DE URGÊNCIA (quando cabível: probabilidade do direito e perigo de dano); DOS PEDIDOS; DO VALOR DA CAUSA; requerimentos finais (citação, provas, dispensa de custas).
Regras: classifique o interesse (difuso, coletivo ou individual homogêneo, CDC art. 81, parágrafo único); pedidos específicos, determinados e proporcionais (obrigação de fazer ou não fazer, com prazo e multa; ressarcimento; indenização); em contratação pública use a Lei 14.133/2021 (a Lei 8.666/1993 só para contrato ainda regido por ela); nada de jurisprudência sem fonte.${FECHO('não ajuíza a ação nem escolhe o foro sem os dados do caso.')}`, `
EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) DE DIREITO DA … VARA …

O MINISTÉRIO PÚBLICO DO ESTADO DO …, por seu(sua) Promotor(a) de Justiça, …, vem propor

AÇÃO CIVIL PÚBLICA

em face de …, pelos fundamentos a seguir.

I. DA LEGITIMIDADE ATIVA DO MINISTÉRIO PÚBLICO
II. DA COMPETÊNCIA
III. DO INQUÉRITO CIVIL
IV. DOS FATOS
V. DO DIREITO
VI. DA TUTELA DE URGÊNCIA
VII. DOS PEDIDOS
VIII. DO VALOR DA CAUSA

Local, data.
[Promotor(a) de Justiça]`, [
        ['deve_ter', '7.347', 'Lei da Ação Civil Pública'],
        ['deve_ter', 'art. 129|artigo 129', 'função institucional do MP (CF)'],
        ['deve_ter', 'DOS FATOS', 'seção de fatos'],
        ['deve_ter', 'DO DIREITO|DA FUNDAMENTACAO', 'seção de direito'],
        ['deve_ter', 'DOS PEDIDOS|DO PEDIDO', 'seção de pedidos'],
        ['deve_ter', 'valor da causa', 'requisito da inicial'],
    ]),
    sk('tac', 'Termo de ajustamento de conduta', 'Redigir termo de ajustamento de conduta (compromisso de ajustamento) com obrigações, prazos, multa e fiscalização.', `
Estrutura: qualificação do compromitente (Ministério Público) e do compromissário; considerandos (fatos apurados no procedimento [N] e fundamento: Lei 7.347/1985, art. 5º, § 6º, e a regulamentação do CNMP sobre o compromisso, conferir vigência e redação); cláusulas de obrigação (cada uma de fazer ou não fazer, com prazo certo, forma de comprovação e responsável); multa pelo descumprimento (valor, periodicidade, destino); fiscalização; vigência; natureza de título executivo extrajudicial; publicidade; foro; assinaturas.
Obrigações exequíveis, mensuráveis e proporcionais; nada de obrigação genérica ("adequar-se à lei").${FECHO('não negocia com o compromissário nem dispensa a homologação ou a comunicação que a norma exigir.')}`, `
TERMO DE AJUSTAMENTO DE CONDUTA Nº ___/____

COMPROMITENTE: Ministério Público …
COMPROMISSÁRIO: …

CONSIDERANDO …

CLÁUSULA PRIMEIRA – DAS OBRIGAÇÕES
CLÁUSULA SEGUNDA – DOS PRAZOS E DA COMPROVAÇÃO
CLÁUSULA TERCEIRA – DA MULTA
CLÁUSULA QUARTA – DA FISCALIZAÇÃO
CLÁUSULA QUINTA – DA EFICÁCIA DE TÍTULO EXECUTIVO
CLÁUSULA SEXTA – DO FORO

Local, data.
[Assinaturas]`, [
        ['deve_ter', 'titulo executivo', 'eficácia do termo'],
        ['deve_ter', 'multa', 'sanção pelo descumprimento'],
        ['deve_ter', 'prazo', 'obrigações com prazo'],
        ['deve_ter', '7.347', 'fundamento legal'],
    ]),
    sk('arquivamento-ic', 'Promoção de arquivamento', 'Redigir promoção de arquivamento de inquérito civil ou procedimento preparatório, com relatório, fundamentos e remessa ao Conselho Superior.', `
Estrutura: relatório (objeto, diligências realizadas e o que cada uma mostrou [N]); fundamentação do arquivamento (inexistência de fundamento para ação, fato já resolvido, TAC cumprido, ou falta de atribuição com a remessa devida); conclusão; determinações: cientificar os interessados e remeter os autos ao Conselho Superior do Ministério Público para homologação no prazo legal (Lei 7.347/1985, art. 9º, § 1º; conferir vigência e redação da norma interna).
Diga expressamente que a promoção pode ser revista se surgirem fatos novos.${FECHO('não arquiva sozinha: a homologação é do Conselho Superior.')}`, `
PROMOÇÃO DE ARQUIVAMENTO

Inquérito Civil nº …
Objeto: …

I. RELATÓRIO
II. FUNDAMENTAÇÃO
III. CONCLUSÃO

Determino: (a) a cientificação …; (b) a remessa dos autos ao Conselho Superior do Ministério Público …

Local, data.
[Promotor(a) de Justiça]`, [
        ['deve_ter', 'Conselho Superior', 'remessa para homologação'],
        ['deve_ter', 'art. 9|artigo 9', 'fundamento da remessa (Lei 7.347/1985)'],
        ['deve_ter', 'RELATORIO', 'seção de relatório'],
    ]),
    sk('recurso', 'Recurso ou contrarrazões', 'Redigir recurso (apelação, agravo de instrumento) ou contrarrazões do Ministério Público em ação cível.', `
Estrutura: endereçamento; tempestividade (prazo em dobro do Ministério Público, CPC, art. 180, contado da intimação pessoal; mostre o cálculo com as datas das fontes ou diga que dado falta) e cabimento; dispensa de preparo; síntese da decisão recorrida (com [N]); preliminares; mérito (um tópico por capítulo da decisão impugnado: o que se decidiu, o erro, a regra, a aplicação); pedido (conhecimento e provimento, com a reforma ou anulação específica; em contrarrazões, o desprovimento). Agravo de instrumento: peças obrigatórias e, se for o caso, pedido de efeito suspensivo ou antecipação da tutela recursal.${FECHO('não confirma a data de intimação nem o prazo sem as datas do processo.')}`, '', [
        ['deve_ter', 'tempestiv', 'demonstrar a tempestividade'],
        ['deve_ter', 'requer|pede|pugna', 'pedido final'],
    ]),
    sk('embargos-declaracao', 'Embargos de declaração', 'Redigir embargos de declaração contra decisão com omissão, contradição, obscuridade ou erro material, inclusive para prequestionar.', `
Estrutura: endereçamento; tempestividade (5 dias, em dobro para o Ministério Público: CPC, arts. 1.023 e 180); cabimento (CPC, art. 1.022: omissão, contradição, obscuridade ou erro material); para cada vício, o trecho da decisão [N], o vício e o que se pede para suprir; prequestionamento quando for o caso (CPC, art. 1.025); pedido de acolhimento, com efeitos infringentes só se o vício levar a isso (e pedido de intimação da parte contrária).
Não use embargos para rediscutir o mérito.${FECHO('não substitui o recurso próprio contra o mérito.')}`, '', [
        ['deve_ter', '1.022', 'hipóteses de cabimento (CPC)'],
        ['deve_ter', 'omiss|contradi|obscur|erro material', 'vício apontado'],
    ]),
    sk('anonimizar', 'Anonimização', 'Preparar versão de um texto sem dados pessoais desnecessários para publicação, envio ou uso de exemplo.', `
Troque nomes de pessoas físicas por iniciais ou papel (ex.: "o servidor A."), retire CPF, RG, endereço, telefone, e-mail, dados de saúde, filiação e outros sensíveis; mantenha nomes de órgãos, cargos públicos no exercício da função quando necessários e dados de empresas. Liste ao fim o que foi retirado (por tipo, sem repetir o dado).`),
    sk('linguagem-simples', 'Linguagem simples', 'Reescrever texto para que qualquer pessoa entenda na primeira leitura.', `
Até 20 palavras por frase; voz ativa; palavras do dia a dia; uma ideia por parágrafo; títulos que respondam perguntas; termo técnico explicado entre parênteses na primeira vez; números e datas por extenso só quando ajudar.`),
    sk('resposta-cidadao', 'Resposta ao cidadão', 'Responder manifestação, reclamação ou pedido de cidadão com clareza, cortesia e o encaminhamento dado.', `
Agradeça o contato; diga o que foi feito com a manifestação (registrada, encaminhada a quem, procedimento aberto ou não) e por quê; o que a pessoa pode fazer agora; prazos e canais. Sem jargão, sem expor terceiros, sem prometer resultado.`),
];

// ---------------------------------------------------------------- pipelines

const PIPELINES = [
    pip('pip-parecer', 'Parecer completo', 'Caso que pede parecer fundamentado: pesquisa, fatos e direito em paralelo, minuta e revisão final.', true, [
        ['pesquisa', 'Pesquisa no acervo', 'pesquisador', 'Reúna as fontes do acervo sobre: {entrada}'],
        ['fatos', 'Fatos', 'fatos', 'Organize os fatos do caso: {entrada}\n\nPesquisa:\n{passo:pesquisa}'],
        ['direito', 'Fundamentação', 'juridico', 'Monte a fundamentação para: {entrada}\n\nPesquisa:\n{passo:pesquisa}', true],
        ['minuta', 'Minuta', 'redator', 'Redija o parecer (estrutura: ementa, relatório, fundamentação, conclusão) para: {entrada}\n\nFatos:\n{passo:fatos}\n\nFundamentação:\n{passo:direito}'],
    ], 'parecer'),
    pip('pip-contrato', 'Análise de contratação', 'Contrato, licitação, dispensa ou aditivo a analisar: achados por gravidade, prazos e relatório; pesquisa de novo se a análise vier com confiança baixa.', true, [
        ['pesquisa', 'Pesquisa no acervo', 'pesquisador', 'Reúna os documentos da contratação: {entrada}'],
        ['analise', 'Análise da contratação', 'contratos', 'Analise a contratação: {entrada}\n\nPesquisa:\n{passo:pesquisa}'],
        ['prazos', 'Prazos', 'prazos', 'Levante prazos contratuais, de vigência e de resposta: {entrada}\n\nPesquisa:\n{passo:pesquisa}', true],
        ['complemento', 'Pesquisa complementar', 'pesquisador', 'Procure no acervo o que a análise apontou como lacuna:\n{passo:analise}', false, { tipo: 'confianca_baixa', passo: 'analise' }],
        ['relatorio', 'Relatório', 'redator', 'Redija relatório de análise com resumo executivo, achados por gravidade, prazos e providências para: {entrada}\n\nAnálise:\n{passo:analise}\n\nPrazos:\n{passo:prazos}\n\nPesquisa complementar (se houver):\n{passo:complemento}'],
    ]),
    pip('pip-parceria', 'Análise de parceria ou convênio', 'Parceria ou convênio a analisar: checklist, achados e providências.', true, [
        ['pesquisa', 'Pesquisa no acervo', 'pesquisador', 'Reúna os documentos da parceria ou convênio: {entrada}'],
        ['analise', 'Análise', 'parcerias', 'Analise: {entrada}\n\nPesquisa:\n{passo:pesquisa}'],
        ['relatorio', 'Relatório', 'redator', 'Redija relatório com resumo, achados e providências para: {entrada}\n\nAnálise:\n{passo:analise}'],
    ]),
    pip('pip-inquerito', 'Instauração de inquérito civil', 'Notícia ou representação que pode justificar inquérito civil: fatos, fundamento e portaria.', true, [
        ['fatos', 'Fatos', 'fatos', 'Organize os fatos da notícia ou representação: {entrada}'],
        ['direito', 'Fundamento', 'juridico', 'Avalie a atribuição do Ministério Público e o fundamento para apurar: {entrada}\n\nFatos:\n{passo:fatos}'],
        ['portaria', 'Portaria', 'redator', 'Redija a portaria de instauração (objeto delimitado e diligências iniciais) para: {entrada}\n\nFatos:\n{passo:fatos}\n\nFundamento:\n{passo:direito}'],
    ], 'portaria-ic'),
    pip('pip-improbidade', 'Improbidade e ANPC', 'Caso de possível improbidade: fatos, matriz por pessoa, viabilidade de acordo e encaminhamento.', true, [
        ['fatos', 'Fatos', 'fatos', 'Organize os fatos e as condutas: {entrada}'],
        ['analise', 'Análise', 'improbidade', 'Analise improbidade e a viabilidade de ANPC: {entrada}\n\nFatos:\n{passo:fatos}'],
        ['peca', 'Encaminhamento', 'redator', 'Redija a manifestação com a matriz por pessoa, a conclusão sobre o acordo e as diligências: {entrada}\n\nAnálise:\n{passo:analise}'],
    ]),
    // D2: equipe de peça do Lexio — questões, fatos e direito, contraditório e citações em paralelo, plano e redação.
    pip('pip-acp', 'Ação civil pública', 'Inquérito civil maduro para ação: questões, fatos, fundamentação, teste pelo contraditório, conferência das citações, plano da peça e inicial.', true, [
        ['questoes', 'Questões jurídicas', 'questoes', 'Identifique as questões jurídicas para uma ação civil pública sobre: {entrada}'],
        ['fatos', 'Fatos', 'fatos', 'Organize os fatos e as provas do inquérito civil: {entrada}', true],
        ['direito', 'Fundamentação', 'juridico', 'Monte a fundamentação de cada questão para a ação civil pública: {entrada}\n\nQuestões:\n{passo:questoes}\n\nFatos:\n{passo:fatos}'],
        ['contraditorio', 'Contraditório', 'contraditorio', 'Ataque esta fundamentação como faria a defesa do requerido: {entrada}\n\nFundamentação:\n{passo:direito}'],
        ['citacoes', 'Citações', 'citacoes', 'Confira as citações desta fundamentação:\n{passo:direito}', true],
        ['plano', 'Plano da peça', 'estrutura', 'Planeje a petição inicial incorporando as críticas válidas e as correções de citação: {entrada}\n\nFundamentação:\n{passo:direito}\n\nContraditório:\n{passo:contraditorio}\n\nCitações:\n{passo:citacoes}'],
        ['inicial', 'Petição inicial', 'redator', 'Redija a petição inicial seguindo o plano, respondendo às vulnerabilidades apontadas e usando as citações corrigidas: {entrada}\n\nPlano:\n{passo:plano}\n\nFatos:\n{passo:fatos}\n\nFundamentação:\n{passo:direito}'],
    ], 'acp'),
    pip('pip-tac', 'Termo de ajustamento de conduta', 'Procedimento em que cabe acordo: fatos, obrigações cabíveis, pontos que o compromissário vai contestar e minuta do termo.', true, [
        ['fatos', 'Fatos', 'fatos', 'Organize os fatos e as irregularidades apuradas: {entrada}'],
        ['obrigacoes', 'Obrigações', 'juridico', 'Proponha as obrigações de fazer ou não fazer, com prazo e forma de comprovação, que corrigem cada irregularidade: {entrada}\n\nFatos:\n{passo:fatos}'],
        ['contraditorio', 'Pontos de resistência', 'contraditorio', 'Aponte o que o compromissário deve contestar nestas obrigações e como ajustar sem perder a efetividade:\n{passo:obrigacoes}'],
        ['termo', 'Minuta do termo', 'redator', 'Redija a minuta do termo de ajustamento de conduta: {entrada}\n\nObrigações:\n{passo:obrigacoes}\n\nAjustes sugeridos:\n{passo:contraditorio}'],
    ], 'tac'),
    pip('pip-arquivamento', 'Promoção de arquivamento', 'Inquérito civil ou procedimento sem fundamento para ação, ou já resolvido: diligências feitas, fundamento e promoção com remessa ao Conselho Superior.', true, [
        ['fatos', 'Diligências e resultado', 'fatos', 'Liste o objeto, as diligências realizadas e o que cada uma mostrou: {entrada}'],
        ['direito', 'Fundamento do arquivamento', 'juridico', 'Avalie se cabe o arquivamento e por quê (inexistência de fundamento, fato resolvido, TAC cumprido, falta de atribuição): {entrada}\n\nDiligências:\n{passo:fatos}'],
        ['promocao', 'Promoção', 'redator', 'Redija a promoção de arquivamento: {entrada}\n\nDiligências:\n{passo:fatos}\n\nFundamento:\n{passo:direito}'],
    ], 'arquivamento-ic'),
    pip('pip-recurso', 'Recurso ou contrarrazões', 'Decisão a impugnar ou recurso a responder: questões, argumentos da decisão ou do recorrente, fundamentação, plano e peça.', true, [
        ['questoes', 'Questões', 'questoes', 'Identifique as questões que a decisão ou o recurso levanta (preliminares e mérito): {entrada}'],
        ['contraditorio', 'Argumentos contrários', 'contraditorio', 'Mostre os melhores argumentos da decisão ou do recorrente e onde são frágeis: {entrada}\n\nQuestões:\n{passo:questoes}'],
        ['direito', 'Fundamentação', 'juridico', 'Monte a fundamentação recursal de cada questão: {entrada}\n\nQuestões:\n{passo:questoes}\n\nArgumentos contrários:\n{passo:contraditorio}'],
        ['peca', 'Peça recursal', 'redator', 'Redija o recurso ou as contrarrazões: {entrada}\n\nFundamentação:\n{passo:direito}\n\nArgumentos contrários a responder:\n{passo:contraditorio}'],
    ], 'recurso'),
    pip('pip-cidadao', 'Resposta ao cidadão', 'Manifestação de cidadão a responder: rascunho, conferência de dados pessoais e versão final em linguagem simples.', false, [
        ['rascunho', 'Rascunho', 'redator', 'Redija a resposta ao cidadão (cortesia, o que foi feito, o que a pessoa pode fazer) para: {entrada}'],
        ['dados', 'Proteção de dados', 'lgpd', 'Confira os dados pessoais neste rascunho e diga o que tirar ou anonimizar:\n{passo:rascunho}'],
        ['final', 'Versão final', 'redator', 'Reescreva o rascunho em linguagem simples (frases curtas, voz ativa, sem jargão), aplicando o que a conferência de dados pediu.\n\nRascunho:\n{passo:rascunho}\n\nConferência de dados:\n{passo:dados}'],
    ]),
];

// ---------------------------------------------------------------- perfis (cada um é um kit)

const TODAS_PECAS = ['parecer', 'despacho', 'oficio', 'recomendacao', 'portaria-ic', 'notificacao', 'resumo', 'linha-tempo', 'relatorio-diligencia'];
const PERFIS = [
    perfil('geral', 'Geral (SIGO)', 'Trabalho do dia a dia: triagem, fatos, fundamentação, prazos, peças, revisão, proteção de dados e linguagem simples.',
        ['triagem', 'fatos', 'juridico', 'questoes', 'citacoes', 'prazos', 'revisor', 'lgpd', 'linguagem'],
        [...TODAS_PECAS, 'anonimizar', 'linguagem-simples', 'resposta-cidadao'], ['pip-parecer', 'pip-inquerito', 'pip-cidadao']),
    perfil('contratos', 'Contratos e licitações (SIGO)', 'Fiscalização de contratações públicas: análise, checklist, prazos, recomendação e relatório.',
        ['contratos', 'fatos', 'juridico', 'prazos', 'revisor'],
        ['checklist-contrato', 'parecer', 'recomendacao', 'oficio', 'resumo', 'linha-tempo'], ['pip-contrato', 'pip-parecer']),
    perfil('parcerias', 'Parcerias e convênios (SIGO)', 'Parcerias com OSC e convênios: análise, checklist, prestação de contas e recomendação.',
        ['parcerias', 'fatos', 'juridico', 'prazos', 'revisor'],
        ['checklist-parceria', 'parecer', 'recomendacao', 'oficio', 'resumo', 'linha-tempo'], ['pip-parceria', 'pip-parecer']),
    perfil('improbidade', 'Improbidade e ANPC (SIGO)', 'Apuração de improbidade administrativa: fatos, matriz por pessoa, inquérito civil e acordo de não persecução civil.',
        ['improbidade', 'fatos', 'juridico', 'prazos', 'revisor', 'lgpd'],
        ['analise-improbidade', 'minuta-anpc', 'portaria-ic', 'oficio', 'notificacao', 'relatorio-diligencia', 'linha-tempo', 'resumo'], ['pip-improbidade', 'pip-inquerito']),
    perfil('tutela-coletiva', 'Tutela coletiva (SIGO)', 'Inquérito civil até a ação ou o acordo: questões, contraditório, citações conferidas, ação civil pública, TAC, arquivamento e recursos.',
        ['questoes', 'fatos', 'juridico', 'contraditorio', 'citacoes', 'estrutura', 'prazos', 'revisor', 'lgpd'],
        ['acp', 'tac', 'arquivamento-ic', 'recurso', 'embargos-declaracao', 'portaria-ic', 'recomendacao', 'oficio', 'notificacao', 'linha-tempo', 'parecer'],
        ['pip-acp', 'pip-tac', 'pip-arquivamento', 'pip-recurso', 'pip-inquerito']),
];

/** A biblioteca do SIGO, já no formato do Laboratório (conferida em test/labBibliotecaSigo.test.js). */
export const BIBLIOTECA_SIGO: Perso = persoDe({ agentes: AGENTES, skills: SKILLS, pipelines: PIPELINES, perfis: PERFIS });

/** O que o órgão vê para copiar: a biblioteca do SIGO e, depois, a da plataforma (ids do SIGO têm prioridade). */
export function bibliotecaCompleta(plataforma: Perso): Perso {
    const junta = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
    return {
        agentes: junta(BIBLIOTECA_SIGO.agentes, plataforma.agentes), skills: junta(BIBLIOTECA_SIGO.skills, plataforma.skills),
        pipelines: junta(BIBLIOTECA_SIGO.pipelines, plataforma.pipelines), perfis: junta(BIBLIOTECA_SIGO.perfis, plataforma.perfis),
    };
}

/**
 * Itens escolhidos de uma biblioteca, com tudo o que eles usam: um perfil leva seus agentes, skills e pipelines; um
 * pipeline leva seus agentes; um agente leva suas skills.
 */
export function escolherDaBiblioteca(bib: Perso, itens: { agentes?: unknown; skills?: unknown; pipelines?: unknown; perfis?: unknown }): Perso {
    const quer = (v: unknown) => new Set<string>(Array.isArray(v) ? v.map(String) : []);
    const qa = quer(itens.agentes); const qs = quer(itens.skills); const qp = quer(itens.pipelines); const qf = quer(itens.perfis);
    bib.perfis.filter((f) => qf.has(f.id)).forEach((f) => { f.agentes.forEach((x) => qa.add(x)); f.skills.forEach((x) => qs.add(x)); f.pipelines.forEach((x) => qp.add(x)); });
    bib.pipelines.filter((x) => qp.has(x.id)).forEach((x) => { if (x.skill) qs.add(x.skill); x.passos.forEach((ps) => { if (bib.agentes.some((a) => a.id === ps.agente)) qa.add(ps.agente); }); });
    bib.agentes.filter((a) => qa.has(a.id)).forEach((a) => a.skills.forEach((k) => qs.add(k)));
    return {
        agentes: bib.agentes.filter((a) => qa.has(a.id)), skills: bib.skills.filter((k) => qs.has(k.id)),
        pipelines: bib.pipelines.filter((x) => qp.has(x.id)), perfis: bib.perfis.filter((f) => qf.has(f.id)),
    };
}
