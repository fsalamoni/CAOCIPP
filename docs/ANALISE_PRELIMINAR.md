# Análise preliminar do assistente (função reservada)

> **Função reservada.** Só existe nos órgãos a que o super-admin concedeu. Órgão sem concessão não vê telas,
> guias, Ajuda nem atribuições dela, e o servidor responde "não encontrado". No código o nome é neutro: **apoio**.

Ao cadastrar uma consulta, quem registra pode pedir ao assistente do Laboratório uma análise preliminar: as consultas
anteriores semelhantes (resumo e pontos pertinentes), os documentos do acervo que servem ao caso e uma minuta de parecer
preliminar no estilo do órgão. O resultado fica na consulta para quem tem atribuição continuar. Nos Expedientes e nas
Parcerias, a mesma análise é pedida na ficha do registro (seção 10).

Plano completo (9 etapas, 03/12/2026): `/mnt/project-files/laboratorio/analise-preliminar-plano.md` (pasta do projeto).
Este documento descreve **o que existe hoje**.

| Etapa | Situação |
|---|---|
| 1. Fundamentos: concessão do super-admin, configuração do órgão, diagnóstico de prontidão | **no ar** |
| 2. Motor em passos (fila, retomada, tetos, estimativa), só no servidor | **no ar** (seção 6) |
| 3. Consultas semelhantes (busca híbrida e estruturada, cache das fichas, acesso do grupo) | **no ar** (seção 6) |
| 4. Fidelidade e estilo (pareceres de estilo, guia, conferência de transcrição) | **no ar** (seções 3 e 6) |
| 5. Tela do pedido (cadastro, ficha) | **no ar** (seção 7) |
| 6. Tela do resultado (ficha, selo e filtro, versões, levar ao editor, refazer a minuta) | **no ar** (seção 8) |
| 7. Ensaio com consultas já respondidas, pertinente/não pertinente, linha de uso | **no ar** (seção 9) |
| 8. Expedientes e Parcerias (pedido e resultado na ficha, motor por módulo) | **no ar** (seção 10) |
| 9. Acabamento (passeio de usabilidade, Guia e Ajuda ocultos, RIPD) | **no ar** (seção 11) |

---

## 1. Quem liga o quê

```
Super-admin (Administração da plataforma › Laboratório › Funções reservadas)
 └─ Análise preliminar do assistente: Conceder / Revogar por órgão, com motivo opcional
      Admin do órgão com "Configurar o Laboratório" (Painel Administrativo › Qualidade e governança › Análise preliminar)
       └─ liga nas Consultas, nos Expedientes e nas Parcerias e configura (seções 3 e 10)
```

- A concessão fica em `platformConfig/laboratorio.reservadas.analise_preliminar.orgaos` (documento fechado ao
  navegador; só o super-admin lê pela function). Nada vai ao documento do órgão, que todos os membros leem.
- O órgão fica sabendo pelo `laboratorioConfig.estado`: o bloco `apoio` (`modulos` ligados) **só vem no órgão
  concedido**. Sem ele, a aba não é desenhada e o endereço `&aba=analise` cai na aba Módulo.
- A tela da configuração (`ConfigApoio.jsx`) é carregada sob demanda (`React.lazy`), só quando a aba existe.
- **Revogar** esconde a aba e faz o servidor recusar tudo de novo; a configuração em `labConfig/{org}.apoio` fica
  guardada e volta se a concessão voltar.
- Auditoria da plataforma (`auditLogs`, `scope: platform`): `PLATFORM_RESERVADA_CONCEDIDA` e
  `PLATFORM_RESERVADA_REVOGADA`, com função, órgão e motivo.

**Limite conhecido:** o JavaScript do site é público. Quem baixar os arquivos e procurar pode achar o nome da tela,
mesmo carregada à parte. Não consegue usar nada: toda ação passa pelo servidor, que confere a concessão.

## 2. Matriz de acesso (configuração; a da análise está na seção 6)

| Papel | O que vê e faz hoje |
|---|---|
| Super-admin | cartão *Funções reservadas* no painel do Laboratório da plataforma: lista de órgãos (concedidos primeiro, com aviso quando o Laboratório não está autorizado ou ligado), Conceder e Revogar |
| Admin do órgão concedido com *Configurar o Laboratório* | aba *Análise preliminar*: diagnóstico e configuração |
| Membro do órgão concedido sem essa atribuição | nada na tela; o servidor recusa com "Só quem tem a atribuição..." |
| Qualquer pessoa de órgão sem concessão (inclusive o criador) | nada; o servidor responde "não encontrado" |

## 3. Configuração do órgão

Painel Administrativo › Qualidade e governança › *Análise preliminar* (`labConfig/{org}.apoio`, regras em
`functions-v2/src/shared/labApoio.ts`; auditado `ANALISE_PRELIMINAR_CONFIG`). Começa tudo desligado.

| Campo | O que é | Padrão |
|---|---|---|
| `modulos` | onde fica ligada: **Consultas**, **Expedientes** e **Parcerias**, cada um com sua chave (seção 10) | desligado |
| `quem_pede` | todos os membros, ou só as pessoas e unidades escolhidas (quem está lotado nelas). Lista vazia com a função ligada é recusada | todos |
| `quem_ve` | `grupo` (quem pediu, o responsável e a equipe dele, quem aprova a minuta, quem configura) ou `todos` os membros | grupo |
| `permitir_geral`, `permitir_web`, `base_padrao` | bases que quem pede pode escolher: só o acervo, acervo e conhecimento geral, acervo e web (conector web). A base padrão nunca é uma não permitida | geral permitido, web não; padrão só o acervo |
| `colecoes` | coleções do acervo onde procurar primeiro (até 10; o servidor confere que são do órgão) | nenhuma |
| `periodo_anos` | consultas anteriores dos últimos N anos (0 = todas; até 30) | 0 |
| `max_semelhantes` | consultas semelhantes na análise (3 a 20) | 10 |
| `estilo.guia` | guia de estilo do órgão (até 6.000 caracteres). *Gerar guia de estilo* propõe um texto (abaixo), que quem configura revisa e salva | vazio |
| `estilo.docs` | documentos de estilo fixados (até 5, do acervo do órgão, nunca marcados *Não enviar à IA*), escolhidos na tela entre os pareceres e minutas aprovados das fontes internas e os documentos enviados ao acervo (capas e anexos não entram; a lista mostra os 300 mais recentes entre até 1.500 itens lidos) | vazio |
| `estilo.skill` | skill de redação: gravada e conferida no servidor, ainda sem uso nem tela | vazio |
| `profundidade` | padrão ou profunda | padrão |
| `teto_analise_brl` | teto por análise (R$ 0,20 a 50) | 3 |
| `teto_mes_brl` | teto do mês da função (R$ 1 a 10.000) | 100 |
| `aviso_pct` | avisar quem configura a partir deste % do teto do mês (50 a 100) | 80 |

**Gerar guia de estilo** (`config_gerar_guia`, só com *Configurar o Laboratório*): lê os documentos fixados (até 8)
ou, sem nenhum, os 6 pareceres aprovados mais recentes do acervo (até 5 mil caracteres cada) e pede ao modelo do
redator como os membros escrevem: estrutura, abertura e fecho, tratamento, como citam, tom. Não grava nada: o texto
vai para o campo do guia, e quem configura revisa e clica em *Salvar*. Conta no teto do mês da função, usa a
pseudonimização do assistente e fica em Uso (`analise_preliminar:guia`) e na auditoria (`ANALISE_PRELIMINAR_GUIA`).

### Diagnóstico de prontidão

No alto da aba, com *Abrir* que leva à aba do Laboratório que resolve. Só contagens, nenhum conteúdo.

| Item | Nível | De onde vem |
|---|---|---|
| Laboratório ligado e sem bloqueio da plataforma | obrigatório | `organizations.laboratorio`, `motivoBloqueio` |
| Acervo ligado | obrigatório | idem |
| Assistente ligado com orquestrador e redator | obrigatório | `labConfig.assistente` (`pronto`) |
| Orçamento do mês | obrigatório | `labConfig` do órgão ou autorização da plataforma |
| Fonte interna de Consultas ativa e quantos itens de consultas há no acervo | recomendado | `labFontes` (`modulo: consultas`) e `labDocs` (`fonte.modulo`) |
| A fonte traz os documentos aprovados | recomendado | regra com `documentos: todos` ou espécie `aprovados` |
| Busca por sentido | recomendado | `labConfig.vetores.ativo` |
| Documentos ou guia de estilo | recomendado | `labConfig.apoio.estilo` |
| Documentos ligados nas Consultas | recomendado | `organizations.documentosRegistros.processes.enabled` |
| A função ligada em ao menos um módulo | obrigatório | `labConfig.apoio.modulos` |

## 4. Servidor

| Function | Ações |
|---|---|
| `platformLaboratorio` | `reservada` (`funcao: analise_preliminar`, `orgId`, `conceder`, `motivo`); `obter` passa a trazer `reservadas` e `apoio` por órgão |
| `laboratorioApoio` | configuração: `config_obter` (configuração, diagnóstico, membros sem e-mail, unidades, coleções, candidatos a documento de estilo, limites), `config_salvar` e `config_gerar_guia`, com *Configurar o Laboratório*. Análise (função ligada no módulo; seções 6, 7 e 10; toda ação leva `modulo`, padrão `processes`, e uma análise só responde no módulo em que nasceu): `formulario` (o que a tela do pedido precisa; quem não está em "quem pede" recebe só `pode: false`), `estimar` (com ou sem consulta: no cadastro, `restrita` e `anexos_qtd` vêm da tela), `pedir`, `obter`, `rodar`, `cancelar`, `retomar`, `refazer_minuta` (seção 8), `marcar`, `ensaio_candidatos`, `ensaio_iniciar` e `ensaio_listar` (seção 9). Sem vínculo ou sem concessão, tudo responde "não encontrado" |
| `laboratorioFilaApoio` | rotina de 5 em 5 minutos: continua as análises na fila (prazo vencido, tela fechada, nova tentativa) e devolve à fila as que ficaram rodando sem pulso |
| `laboratorioConfig` | `estado` traz `apoio: { modulos }` só no órgão concedido |

## 5. Arquivos e testes

- Regras puras: `functions-v2/src/shared/labApoio.ts` (configuração; `functions-v2/test/labApoio.test.js`) e
  `functions-v2/src/shared/labApoioMotor.ts` (pedido, passos, quem vê, estimativa, textos ao modelo e leitura das
  respostas; `functions-v2/test/labApoioMotor.test.js`).
- Servidor: `functions-v2/src/laboratorio/apoio.ts` (ações), `functions-v2/src/laboratorio/apoioMotor.ts` (motor e
  rotina), `functions-v2/src/platform/laboratorio.ts` (ação `reservada`), `functions-v2/src/laboratorio/config.ts`
  (bloco no `estado`). O provedor simulado do emulador (`motor.ts`) responde aos quatro passos com IA e ao guia de
  estilo; `ASPAS-FALSAS` no contexto faz a minuta simulada trazer uma citação inventada, para testar a T10.
- Telas: `src/components/laboratorio/ConfigApoio.jsx` (aba do órgão), `src/components/admin/LaboratorioReservadas.jsx`
  (cartão da plataforma), `src/components/laboratorio/ConfigLaboratorio.jsx` (aba condicional),
  `src/components/laboratorio/PedidoApoio.jsx` e `apoioLazy.jsx` (pedido no cadastro e na ficha, selo; seção 7), `ResultadoApoio.jsx` (resultado; seção 8), `EnsaioApoio.jsx` (ensaio; seção 9); bloco da ficha em `ExpedienteDetailSheet.jsx` e `ParceriaDetailSheet.jsx` (seção 10).
- E2E: `scripts/e2e-apoio.mjs`. Etapa 1: sem concessão nada existe, conceder e revogar com auditoria, permissões,
  validações, revogar não apaga, telas no PC claro e escuro e no celular. Etapa 2: quem pede, estimativa, os 10 passos
  com o modelo reserva, consulta semelhante achada e trecho literal, histórico, sino, uso e auditoria, quem vê (grupo,
  todos, restrita), cancelar, teto do mês com parada e retomada, profunda com verificador, concessão revogada no meio,
  prazo vencido e a rotina. Etapa 3: consulta fora do acervo achada pela busca estruturada (ficha pela capa), restrita
  deixada de fora com aviso e incluída com a marcação, fichas reaproveitadas do cache. Etapa 4: o parecer da
  semelhante vira modelo de estilo, candidatos a documento de estilo, *Gerar guia* (permissão, não grava, auditoria,
  uso), documento fixado antes da semelhante, citação inventada entre aspas achada e corrigida numa reescrita.
  Etapa 5: `formulario` (quem não pede recebe só `pode: false`), estimativa no cadastro (anexos pesam), anexo que não é
  da consulta recusado, texto do anexo na análise; telas: *Nova Consulta* com o pedido (contexto do objeto,
  estimativa, *Cadastrar e pedir análise*), pedido pela ficha, escuro e celular sem rolagem lateral. Etapa 6: *Levar
  ao editor* (análise de outra consulta recusada, conteúdo da tela ignorado, selo, `sem_edicao`, auditoria), aprovar
  sem *Revisei* recusado, *Refazer só a minuta* (versão seguinte, pesquisa copiada, começa na minuta, outra em
  andamento recusada, quem não pede recusado); telas: resultado com a fonte acesa pela citação, abas, *Levar ao
  editor*, celular sem rolagem lateral. Etapa 7: ensaio (só quem configura, candidata com parecer aprovado, nota do
  juiz, a própria consulta fora das fichas, sem selo nem versão na consulta, auditoria), marcar e desmarcar
  pertinente, marcação fora das semelhantes recusada, linha de uso no órgão e na Operação; telas: ensaio na
  configuração e marcação na ficha. Etapa 8: módulo desligado recusado, registro de outro módulo recusado, análise
  de Expedientes rodada com o mesmo motor (expediente anterior achado, consultas fora, selo, histórico, sino com
  `entity_type: expediente`), análise usada em outro módulo recusada no *Levar ao editor*, minuta levada ao editor do
  expediente; telas: resultado na ficha do expediente (*Expedientes semelhantes*) e pedido na ficha da parceria.
  Rodada 2: catálogo de 9 agentes e 3 peças, limite das instruções, *Propor lições* (2 ensaios, não grava, só quem
  configura, auditoria), marcação "não pertinente" tirando a consulta da versão seguinte, reordenador tirando a
  candidata sem relação, lições e instruções do órgão chegando ao redator, regra de checagem do órgão apontada;
  telas: agentes, peças e lições na configuração, proposta aceita e desfeita, linha do reordenador e checagem no
  resultado.

## 6. O motor (etapa 2)

A análise é `labApoio/{id}` (coleção só das Functions; sem regra no Firestore, fechada ao navegador).

| Campo | O que é |
|---|---|
| `organization_id`, `modulo` (`processes`), `registro_id`, `numero`, `versao` | de qual consulta e qual versão (1, 2, 3…; uma em andamento por consulta) |
| `status` | `na_fila`, `rodando`, `parada`, `concluida`, `concluida_aviso`, `erro`, `cancelada` |
| `pedido` | contexto (30 a 8.000 caracteres), questões (até 10), base, coleções, `confirmo_restrita`, `incluir_restritos`, profundidade, `anexos` (até 5 ids de documentos da própria consulta com papel "anexo"; o servidor confere ao pedir) |
| `passo` | próximo passo a rodar (0 a 10); a saída de cada passo fica em `labApoio/{id}/saidas/{passo}` |
| `por`, `por_nome` | quem pediu (as chamadas de IA saem em nome dela: orçamento do órgão e cota da pessoa) |
| `restrita` | a consulta tem restrição de acesso ou o pedido marcou `incluir_restritos`: a análise só aparece para quem pediu, o responsável e quem configura |
| `custo_brl`, `teto_brl`, `parcial`, `avisos` (falhas), `observacoes` (pontos para revisar, 14.3), `motivo`, `erro`, `tentativas`, `proxima_em`, `parar`, `pulso` | andamento |

No registro, `ia_analise { id, status, versao, passo, em }` guarda o resumo para o selo (sem mexer em `updated_at`).
`labApoioMes/{org}_{AAAA-MM}` soma o custo do mês da função (`custo_brl`, `analises`) para o teto do mês.
`labApoioCache/{sha256}` guarda fichas por 90 dias (TTL em `expira_em`, em `firestore.indexes.json`).

### Os passos

| Passo | O que faz | IA |
|---|---|---|
| `preparo` | lê a capa da consulta (`capaDe`), se ela é restrita e o texto dos anexos pedidos (`textoDoDocumento`: o texto guardado na entrada, `texto_path`, ou, em arquivo enviado antes de 09/12/2026, lido do original na hora; até 40 mil caracteres cada; anexo sumido, sem texto ou cortado vira aviso). Os anexos entram no entendimento (até 20 mil caracteres cada) e na minuta (até 12 mil) como fatos do caso, citados "(anexo K)", nunca como fonte `[N]`; o texto fica no servidor | não |
| `entendimento` | matéria, resumo, questões, palavras-chave, normas e lacunas (JSON) | orquestrador |
| `semelhantes` | junta, por RRF, até 4 buscas no acervo (frase toda, matéria, 2 palavras-chave; palavras + sentido, com o acesso de quem pediu, só itens da fonte interna de Consultas) e a **busca estruturada** nas consultas do órgão (palavras da matéria, das palavras-chave e do objeto atual no objeto de cada consulta, com prefixo de 5 letras; mesma categoria de matéria soma; até 3.000 consultas lidas). Agrupa por consulta; tira a própria; respeita o período; restrita só com a marcação (senão avisa quantas ficaram de fora); até `max_semelhantes`. Cada item diz `no_acervo`. Antes do corte, as marcações anteriores e o **reordenador** (seção 12) | reordenador (pesquisador), se ligado e com mais de 3 candidatas |
| `fichas` | para cada semelhante, lê a capa e os documentos dela no acervo (até 4, até 12 mil caracteres); fora do acervo, a capa do registro. Pede resumo, grau de semelhança, conclusão e até 5 pontos com o **trecho exato** e a página; o servidor marca `literal` quando o trecho está mesmo no texto lido. **Cache (T8):** a mesma consulta, com o mesmo texto, as mesmas questões e os mesmos modelos reaproveita a ficha por 90 dias (`labApoioCache`, TTL), contada em `do_cache`. Em lotes de 3 ao mesmo tempo | pesquisador (reserva: orquestrador) |
| `outros` | outros documentos do acervo (não de Consultas), até 5, nas coleções pedidas, com a mesma regra de acesso do grupo | não |
| `questoes` | o que as fontes numeradas `[N]` dizem sobre cada questão, se convergem e as lacunas | orquestrador |
| `estilo` | **T9**: os modelos de estilo são os documentos fixados pelo órgão e o parecer aprovado das 3 consultas semelhantes mais bem colocadas (`modelo_id` da ficha: documento da consulta no acervo que não é capa nem anexo), sem repetir, lidos com a mesma regra de acesso do grupo (até 3 mil caracteres cada), e o guia. Sem modelo e sem guia, avisa. O texto dos modelos fica no servidor (`obter` devolve só título, `doc_id` e `origem`: `fixado` ou `semelhante`) | não |
| `minuta` | minuta de parecer preliminar pelo **método do parecerista** (seção 13): só o conteúdo material e a análise do caso, na estrutura da peça do módulo (seção 12); trechos das fontes entre aspas com `[N]`, `[COMPLETAR: …]` onde falta dado, `[FUNDAMENTAÇÃO PENDENTE: …]` onde falta fonte, "(sem fonte do acervo)" fora do acervo; dos modelos de estilo (que não são fonte e não são citados) vem só a linguagem, nunca cabeçalho, ementa, fecho ou assinatura; as fontes vão no fim das instruções, para o cache do provedor | redator |
| `conferencia` | **T10, conferência de transcrição** (sem IA): todo trecho entre aspas (15+ caracteres) seguido de `[N]` tem de estar, palavra por palavra, numa fonte citada, comparando sem acento, caixa, espaços, tipo de aspas e marcas de página; supressões `[...]` dividem o trecho em partes. Trecho que não confere leva a **uma reescrita** da minuta, em qualquer profundidade, e a conferência é refeita (`transcricao`, `transcricao_antes`, `corrigida`; o que restar vira aviso). Depois, as citações por regras (B1); na *Profunda*, também o verificador e uma correção. Por fim, a **checagem da peça** sem IA (seção 12) | redator (só se uma transcrição não conferir); crítico e redator na profunda |
| `entrega` | lista das fontes; status final; selo; histórico; sino; auditoria | não |

Consulta, contexto, fontes e modelos de estilo vão ao modelo entre marcas de documento (dado, nunca ordem). A
pseudonimização e a regra de tratamento no Brasil do órgão valem como no assistente (consulta restrita conta como
sensível). Toda chamada passa por `executarIA`, com finalidade `analise_preliminar:<passo>`.

### Tetos, falhas e retomada

| Situação | O que acontece |
|---|---|
| Custo da análise passa de 65% do teto | a pesquisa para; os passos de pesquisa que faltam ficam vazios; a minuta sai com o que há (`parcial`, aviso) |
| Custo da análise chega ao teto na minuta | `parada`, com o motivo; *retomar* continua do passo |
| Teto do mês da função | `pedir` é recusado; no meio da análise, `parada` |
| Provedor fora | troca pelo modelo reserva do papel; sem reserva, volta à fila em 2 e depois 4 minutos; na 3ª falha, `erro` |
| Concessão revogada, função desligada, órgão bloqueado, pessoa sem vínculo ou sem *Usar o assistente*, assistente sem modelos, acervo desligado | `parada`, com o motivo (conferido a cada rodada) |
| Consulta excluída | `cancelada` |
| Prazo da chamada `rodar` (~8 min) | volta à fila com o passo gravado; a rotina `laboratorioFilaApoio` continua; rodando sem pulso há 12 min também volta |

Sino (`type: analise_preliminar`, abre a consulta): pronta, para quem pediu e o responsável; parada ou erro, para quem
pediu. Histórico da consulta: pedida, concluída, cancelada. Auditoria: `ANALISE_PRELIMINAR_PEDIDA`, `_CONCLUIDA`,
`_FALHOU`, `_CANCELADA`, `_RETOMADA`.

### Quem pede e quem vê

- **Pede** (e estima): quem está em `quem_pede`, com vínculo ativo e *Usar o assistente*, e com a política de uso
  aceita quando o órgão exige. Consulta com restrição de acesso exige a marcação `confirmo_restrita`.
- **O que entra (T6)**: só o que todo o grupo que vê a análise pode ver: documentos do acervo abertos ao órgão e itens
  de fonte interna de Consultas, Expedientes e Parcerias de registros sem restrição. Ficam de fora documentos
  restritos ou para pessoas escolhidas, itens do Processo Eletrônico (dependem de lotação e sigilo) e consultas com
  restrição de acesso, a não ser com a marcação `incluir_restritos`, que torna a análise `restrita`. *Não enviar à IA*
  nunca entra.
- **Vê**: quem pediu, o responsável pela consulta e quem configura o Laboratório, sempre; com `quem_ve: grupo`, também
  quem redige ou aprova os documentos da consulta (regra de Documentos das Consultas); com `todos`, todos os membros.
  Análise `restrita`: só os três primeiros. Quem não vê recebe a lista vazia ("não encontrada" para uma análise).
- **Cancela e retoma**: quem pediu ou quem configura.

## 7. A tela do pedido (etapa 5)

Código em `src/components/laboratorio/PedidoApoio.jsx`, baixado sob demanda por `apoioLazy.jsx` só quando o
`estado` do Laboratório traz a função ligada nas Consultas (ou a consulta já tem análise). Nada aparece para quem
não está em "quem pede" (`formulario` devolve `pode: false`).

- **Nova Consulta** (`CreateProcessDialog.jsx`): seção recolhida no fim, *Pedir análise preliminar ao assistente*.
  Aberta: contexto (começa com o objeto da consulta e o acompanha até a pessoa mexer), questões (uma por linha),
  arquivos (até 5, mesmos tipos e limite do envio de documentos), base, opções avançadas (profundidade, coleções,
  incluir restritos) e a estimativa ao vivo com o teto. O botão vira *Cadastrar e pedir análise*. A consulta é
  criada primeiro; os arquivos entram como anexos dela (Documentos, ação `upload`, que exige a atribuição de
  redigir e fase de elaboração) e depois sai o pedido. O que falhar (anexo, orçamento, modelo) aparece em aviso, a
  consulta fica criada e o pedido pode ser refeito pela ficha.
- **Ficha da consulta** (`ProcessDetailSheet.jsx`): bloco *Análise preliminar do assistente* com a situação da
  última versão (`ia_analise`) e *Pedir análise preliminar* / *Pedir nova versão* (fora de andamento), que abre o
  mesmo formulário (o mesmo vale nas fichas de Expedientes e Parcerias, seção 10). No bloco *Documentos para o
  assistente ler*, a pessoa marca anexos que já estão no registro (*Já anexados*; o que não tem texto lido aparece
  como "sem texto lido") **e/ou envia arquivos novos ali mesmo** (*Enviar outros arquivos*): o documento do próprio
  registro, provas, questões. O limite de 5 vale para a soma. A tela recusa na hora tipo não aceito, arquivo vazio
  ou acima de 50 MB. Enviar arquivo novo é inserir anexo no registro, então segue a regra dos Documentos do módulo
  (ligados, fase de elaboração ou aprovação e atribuição de redigir, conferidas pelo `listar` e de novo no servidor);
  sem ela, o botão some e a tela diz por quê. Durante o envio, a tela mostra "Enviando 1 de N: nome". Consulta com
  restrição de acesso pede a marcação "Confirmo enviá-la ao assistente".
- **Como o arquivo é guardado** (`registros/documentos.ts`, ação `upload`): o original fica byte a byte (gzip
  quando economiza, `compactado`), com a versão de leitura em PDF, como no Processo Eletrônico; e o texto é lido
  **uma vez, na entrada** (`extrairTexto`), em páginas e blocos (`TextoEstruturado`: títulos, parágrafos, listas,
  tabelas), e guardado compactado com gzip em `{caminho}.texto.json.gz` (`texto_path`, `texto_caracteres` no
  documento; o `listar` devolve `texto_caracteres`). A análise preliminar e a fonte interna do acervo leem esse texto
  (`textoDoDocumento` em `laboratorio/fontes.ts`) em vez de reler o arquivo. Se a leitura falhar, o envio segue e
  elas leem o original. Abrir o arquivo no editor (vira documento do editor) apaga `texto_path`; excluir o documento
  apaga o texto junto (mesmo prefixo no Storage).
- Depois de pedir, a tela já chama `rodar` (sem esperar); se a tela fechar, a rotina continua. O resultado fica na
  ficha (seção 8).

**Limites conhecidos:** a Nova Consulta não tem o campo de restrição de acesso (vem na edição), então a marcação de
restrita só aparece na ficha; anexo enviado no cadastro depende da regra de Documentos das Consultas (sem ela, a
análise segue sem o arquivo e avisa); a análise lê até 40 mil caracteres de cada anexo (cerca de 15 páginas;
o resto fica guardado e a análise avisa do corte); imagem e PDF escaneado sem camada de texto não são lidos (sem OCR
neste envio); arquivos enviados antes desta mudança não têm `texto_path` e são lidos do original a cada uso; sem pesquisa na web (a base `acervo_web` hoje funciona como "acervo e
conhecimento geral"); a busca estruturada é por sobreposição de palavras (sinônimos ficam com a busca por sentido do
acervo, quando ligada) e lê até 3.000 consultas; Consultas não têm aditivos no SIGO, então o agrupamento é por
consulta.

## 8. O resultado na consulta (etapa 6)

Código em `src/components/laboratorio/ResultadoApoio.jsx` (no mesmo pacote sob demanda do pedido).

- **Ficha**: o bloco da seção 7 ganha *Ver a análise* (ou *Acompanhar a análise* em andamento). Abre uma janela
  larga, só com o que `obter` devolve a quem vê (seção 6): seletor de versões; quem pediu, situação e custo; avisos;
  os 10 passos com o atual girando (a tela relê a cada 4 s enquanto a análise anda); e as abas:
  - *Minuta*: fontes à esquerda e minuta à direita no PC (empilhadas no celular). Cada `[N]` da minuta é um botão:
    passar o mouse ou o foco acende a fonte N; clicar rola até ela. A numeração é a do motor (as fichas das
    semelhantes, depois os outros documentos).
  - *Consultas semelhantes*: a ficha de cada uma (por que é semelhante, resumo, conclusão, pontos pertinentes com o
    trecho e a marca "confere com o texto" ou "não achado palavra por palavra") e *Abrir esta consulta*.
  - *Outros documentos*, *Questões* (o que as fontes dizem, convergência, lacunas), *Conferência* (afirmações com
    fonte, pontos a revisar, transcrições entre aspas e se houve correção) e *Pedido* (contexto, questões, base,
    anexos lidos, modelos de estilo). Em *Questões*, clicar num `[N]` abre a fonte logo abaixo da questão, sem trocar
    de aba; passar o mouse não muda nada (antes trocava para a aba Minuta e parecia que a aba "fechava sozinha").
- **Ações**: *Cancelar a análise* e *Retomar* (quem pediu ou quem configura); *Copiar a minuta*; *Baixar (.md)*
  (minuta e lista das fontes); *Levar ao editor*; *Gerar nova minuta*, antes *Refazer só a minuta* (quem pode pedir). Ordem da tela: seção 14.3.
- **Levar ao editor**: `registroDocumento` `criarMinuta` com `assistente: <id da análise>`. O servidor confere que a
  análise é desta consulta e está pronta e monta o documento **a partir da própria minuta da análise** (o conteúdo
  mandado pela tela é ignorado). A minuta vale as regras de Documentos das Consultas (fase de elaboração e
  atribuição de redigir). Grava `assistente: { analise_id, versao, em, sha256, por }`, o histórico "Minuta da
  análise preliminar do assistente (versão N) levada ao editor" e a auditoria `ANALISE_PRELIMINAR_LEVADA_AO_EDITOR`.
- **Revisei**: `listar` diz se a minuta veio do assistente e se ainda está igual (`assistente.sem_edicao`, pelo
  hash). Na lista aparece "Da análise preliminar do assistente (versão N), ainda sem revisão" ou "já editada".
  Aprovar a minuta ainda igual exige marcar *Revisei esta minuta* (`aprovar` com `revisei: true`; o servidor recusa
  sem a marcação).
- **Refazer só a minuta** (`refazer_minuta`): numa análise pronta, cria a versão seguinte copiando as saídas da
  pesquisa (do preparo ao estilo) e roda só minuta, conferência e entrega, com as mesmas conferências do `pedir`
  (quem pede, vínculo, política de uso, assistente pronto, teto do mês, nenhuma outra em andamento). Grava
  `refeita_de`, histórico e a auditoria `ANALISE_PRELIMINAR_REPROCESSADA` (`so_minuta: true`). Útil depois de mudar
  o estilo ou o guia.
- **Selo e filtro**: no órgão concedido, o cartão do quadro e a coluna do número na tabela mostram "Análise pronta",
  "em andamento" etc. (`ia_analise`); a tabela ganha o filtro *Análise preliminar* (com ou sem), guardado nas
  visões salvas. Retirada a concessão, selo e filtro somem (o `estado` deixa de trazer `apoio`).

**Limites conhecidos:** *Levar ao editor* cria a minuta nos Documentos da consulta, que se abre em *Editar* ›
*Documentos* (a janela do resultado não abre o editor); a conversão da minuta ao editor segue o Markdown do redator
(títulos, listas, negrito e tabelas); *Refazer só a minuta* não relê as fontes (se o acervo mudou, peça nova versão).

## 9. Ensaio e qualidade (etapa 7)

- **Pertinente / não pertinente** (`marcar`): em cada ficha de consulta semelhante de uma análise pronta, quem vê a
  análise marca *Pertinente* ou *Não pertinente* (clicar de novo desmarca). Fica em `labApoio/{id}.marcas.{registro}`
  (`valor`, quem, quando), vale para todos que veem e gera a auditoria `ANALISE_PRELIMINAR_MARCADA`. Só aceita
  consultas que estão nas fichas daquela análise.
- **Ensaio com consultas já respondidas** (aba *Análise preliminar* da configuração, `EnsaioApoio.jsx`; só quem
  configura e com a função ligada nas Consultas): `ensaio_candidatos` lista as consultas sem restrição que têm parecer
  aprovado no acervo (fonte interna); `ensaio_iniciar` aceita de 1 a 5 e cria uma análise por consulta com
  `ensaio: true`, versão 0, contexto montado só da capa (número, consulente, matéria, objeto) e base só o acervo. O
  motor tira da análise tudo o que veio da própria consulta (ela já não entra nas semelhantes; o estilo ignora
  documento fixado dela) e, na entrega, o juiz da avaliação (`SISTEMA_JUIZ`, papel crítico) compara a minuta com o
  parecer aprovado: `ensaio_resultado = { nota 0 a 10, problemas, parecer_id }`. O ensaio não põe selo, histórico nem
  sino na consulta, não aparece nas versões dela nem bloqueia um pedido de verdade; conta no teto do mês
  (`labApoioMes.ensaios`) e gera a auditoria `ANALISE_PRELIMINAR_ENSAIO_INICIADO` e `ANALISE_PRELIMINAR_ENSAIO`.
  `ensaio_listar` mostra os 50 mais recentes com situação, nota, custo e o que faltou; a tela mostra a nota média.
- **Linha de uso**: no órgão concedido, a aba *Uso* do Laboratório mostra "Análise preliminar: N análise(s)
  concluída(s) e M de ensaio, custo no mês (média por análise)", de `labApoioMes` (`resumoApoioMes`). A *Operação* do
  super-admin mostra a mesma linha sob o nome de cada órgão concedido.

**Limites conhecidos:** o ensaio mostra nota e problemas, não a minuta do ensaio (para ler a minuta, peça uma análise
de verdade); a capa da consulta pode conter pistas da resposta (ex.: observações), que o ensaio não filtra; a marcação
pertinente ainda não muda a busca (é registro para quem continua e para medir).

## 10. Expedientes e Parcerias (etapa 8)

A mesma análise, com o mesmo motor, nos Expedientes e nas Parcerias. Cada módulo tem sua chave em
`labConfig.apoio.modulos` (aba *Análise preliminar*, "Onde fica ligada"), e a concessão continua uma só por órgão.

- **Onde aparece:** só na ficha do registro (`ExpedienteDetailSheet.jsx` e `ParceriaDetailSheet.jsx`, depois dos
  dados principais; na parceria, não quando se vê um aditivo): o bloco *Análise preliminar do assistente* com *Pedir
  análise preliminar*, *Ver a análise* e o resultado (seções 7 e 8). O cadastro (*Novo expediente*, *Nova parceria*)
  não tem a seção do pedido; pede-se pela ficha depois de cadastrar. Selo e filtro do Painel seguem só nas Consultas.
- **Perfil do módulo** (`PERFIL_MODULO` em `shared/labApoio.ts`; o par das telas é `PERFIL_APOIO` em `apoioLazy.jsx`):

  | Módulo | Fonte no acervo | Peça da minuta | Busca estruturada (objeto, categoria) | Data do período | Sino |
  |---|---|---|---|---|---|
  | Consultas (`processes`) | `consultas` | parecer | `matter_object`, `matter_category` | `entry_date` | `process` |
  | Expedientes | `expedientes` | minuta de resposta ou manifestação (tipo *Ofício* no editor) | `object`, `origin` | `entry_date` | `expediente` |
  | Parcerias | `parcerias` | parecer sobre a parceria (plano de trabalho, regularidade e riscos) | `object`, `partnership_type` | `pgea_date` | `parceria` |

- **Motor:** `labApoio.modulo` diz a coleção do registro. Semelhantes, fichas, "outros documentos", o estilo do
  ensaio e o parecer do gabarito usam a fonte do módulo; a análise de um expediente só acha expedientes anteriores.
  Os textos dos passos foram escritos para Consultas: nos outros módulos, `notaDoModulo` vai antes de cada texto de
  sistema e diz ao modelo para ler "consulta" como o registro do módulo e "parecer" como a peça do módulo. A restrição
  de acesso (`restrito`) só existe nas Consultas.
- **Servidor:** toda ação de análise recebe `modulo` (padrão `processes`), validado contra os três módulos e a chave
  ligada; o registro é lido na coleção do módulo e uma análise só é encontrada no módulo em que nasceu (outro módulo
  responde "Análise não encontrada"). *Levar ao editor* (`registroDocumento.criarMinuta` com `assistente`) confere que
  a análise é do mesmo módulo e do mesmo registro e não é de ensaio.
- **Ensaio:** o servidor aceita `modulo` em `ensaio_candidatos` e `ensaio_iniciar` (contexto da capa pelos campos do
  módulo, `contextoDoEnsaio`), mas a tela do ensaio continua só com Consultas.
- **Diagnóstico:** o item obrigatório passou a ser "ligada em ao menos um módulo"; os itens recomendados de fonte
  interna e documentos continuam olhando as Consultas.

**Limites conhecidos:** a nota do módulo é um ajuste dos textos de Consultas, não um jogo de textos próprio de cada
módulo (separar se a qualidade pedir); nos Expedientes, a "categoria" da busca estruturada é a origem; não há pedido
no cadastro dos dois módulos nem selo no Painel deles; o ensaio pela tela é só de Consultas.

## 11. Acabamento (etapa 9)

- **Guia do Laboratório** (`GuiaLaboratorio.jsx`, que recebe `orgId`): no órgão concedido, ganha a parte *Análise
  preliminar do assistente* (quem configura, quem pede, quem continua, cuidados) com o atalho *Abrir a configuração
  da análise preliminar* para quem configura. Sem concessão, a parte não é desenhada. O texto fica só no código e
  neste documento, não em `docs/GUIA_LABORATORIO.md`.
- **Central de Ajuda** (`pages/Help.jsx`): o cartão *Análise preliminar do assistente* no bloco do Laboratório só é
  desenhado se algum órgão da pessoa (os 10 primeiros da lista) tem a concessão (`SeAlgumOrgaoConcedido` em
  `apoioLazy.jsx`, que lê o `estado` de cada órgão com a mesma chave de cache das outras telas).
- **RIPD** (Administração da plataforma › Laboratório › Operação, *Resumo para o RIPD*): com órgão concedido, ganha a
  seção *Análise preliminar do assistente (função reservada)*: finalidade, dados tratados, guarda e a tabela de
  órgãos concedidos com os módulos ligados e as análises do mês (`ripdMarkdown`, campo `apoio`). Sem concessão, a
  seção não aparece.
- **Passeio de usabilidade** (e2e, etapa 9, capturas `apoio-passeio-*.png`): quem configura no órgão concedido (Guia
  com a parte e o atalho que abre a aba) e no órgão sem concessão (Guia sem a parte); Central de Ajuda com o cartão
  para quem tem órgão concedido e sem ele para quem só tem órgão sem concessão; quem não está em "quem pede" (bloco
  na ficha sem o botão de pedir); quem pede no tema escuro e no celular (ficha do expediente e resultado sem rolagem
  lateral). Relatório: `/mnt/project-files/laboratorio/analise-preliminar-passeio.md` (pasta do projeto).

**Limites conhecidos:** as análises de um registro excluído ficam em `labApoio` (fechadas ao navegador e sem tela que
as mostre); não há limpeza automática nem a opção de apagá-las ao anonimizar a consulta, previstas no plano. Quem não
está no grupo que vê a análise vê o selo e o botão *Ver a análise* na ficha, e a janela diz que não há análise que
ele possa ver.

## 12. Agentes e skills do motor (rodada 2)

Regras puras em `functions-v2/src/shared/labApoioAgentes.ts` (teste: `functions-v2/test/labApoioAgentes.test.js`);
tela em `src/components/laboratorio/MotorApoio.jsx`, dentro da aba *Análise preliminar*. Tudo fica em
`config.motor` (`labConfig`, bloco `apoio`), validado no servidor por `configApoioLimpa`.

### Os agentes

Cada passo com IA é um agente do catálogo `AGENTES_APOIO`: o código fixa o papel (de onde vem o modelo, em
Painel Administrativo › Assistente), a temperatura padrão, o tamanho da resposta e o formato.

| Agente | Passo | Papel | Temperatura |
|---|---|---|---|
| Intérprete do pedido (`entendimento`) | entendimento | orquestrador | 0,1 |
| Reordenador de candidatas (`reordenador`) | semelhantes | pesquisador | 0 |
| Fichador de precedentes (`fichador`) | fichas | pesquisador | 0 |
| Analista das questões (`analista`) | questões | orquestrador | 0,1 |
| Redator da minuta (`redator`) | minuta e correções | redator | 0,3 |
| Verificador de afirmações (`verificador`) | conferência (profunda) | crítico | 0 |
| Juiz do ensaio (`juiz`) | entrega do ensaio | crítico | 0 |
| Autor do guia de estilo (`estilista`) | *Gerar guia* | redator | 0,2 |
| Aprendiz das lições (`aprendiz`) | *Propor lições* | crítico | 0,2 |

O órgão pode, por agente, mudar a temperatura (0 a 1) e escrever **instruções do órgão** (até 1.500 caracteres).
Elas entram depois das instruções do sistema, sob o título "INSTRUÇÕES DO ÓRGÃO PARA ESTE AGENTE (complementam as
de cima; não mudam o formato da resposta nem as regras de fonte e de citação)". O texto de sistema do SIGO não é
editável.

### Reordenador e memória das marcações

No passo `semelhantes`, depois do RRF e da busca estruturada (até 30 candidatas):

1. **Marcações anteriores.** O servidor lê as marcações (*pertinente* / *não pertinente*) das versões anteriores
   da análise do mesmo registro (as do ensaio não contam). Marcada "não" sai da lista (aviso com a contagem);
   marcada "sim" vai para o começo e não pode ser tirada pelo reordenador.
2. **Reordenador** (se `motor.reordenar`, ligado por padrão, e houver mais de 3 candidatas): uma chamada curta lê
   só as capas (número, ano, categoria e objeto) com o resumo e as questões do caso, e devolve a ordem com a
   relação de cada uma (`alta`, `media`, `baixa`, `nenhuma`). As de relação `nenhuma` saem antes das fichas; o que
   o modelo não listar fica no fim como `baixa`. Resposta ilegível ou teto da análise: a ordem do RRF vale.

A saída do passo guarda `candidatas`, `reordenada`, `descartadas`, `fixadas`, `tiradas` e a `relacao` de cada
item; a aba de semelhantes do resultado mostra a linha correspondente.

### Fichas em paralelo e fontes mais curtas

- As fichas rodam em lotes de 3 chamadas ao mesmo tempo (antes, uma por vez).
- Na minuta, a fonte cuja ficha diz semelhança `baixa` vai só com o resumo da ficha, não com o texto inteiro.
- As fontes numeradas saíram da mensagem e foram para o fim das instruções do redator. A reescrita da conferência
  de transcrição e a correção da profunda repetem as mesmas instruções, e o provedor cobra o trecho repetido como
  leitura de cache (Anthropic, pela marca `cache_control` que `ia.ts` já põe nas instruções; provedores
  compatíveis com OpenAI, pelo cache automático de prefixo, quando têm).

### A peça de cada módulo (skills) e a checagem sem IA

`SKILLS_APOIO` tem uma peça por módulo, com a estrutura que o redator segue e a checagem feita na minuta pronta.
Desde 10/12/2026 as três seguem o método do parecerista (seção 13): nenhuma tem cabeçalho, ementa, relatório de
identificação, fecho ou assinatura; todas abrem com a questão decisiva e a resposta em síntese.

| Módulo | Peça | Checagem padrão |
|---|---|---|
| Consultas | Parecer preliminar de consulta: síntese, uma parte por quesito, CONCLUSÃO | começa por MINUTA; tem conclusão; sem frase de "modelo de linguagem"; sem "ratio decidendi" nem "no caso em tela, tal qual" |
| Expedientes | Minuta de resposta de expediente: síntese, resposta ponto a ponto, providências (sem destinatário, referência nem fecho) | MINUTA, sem fala do modelo e sem as fórmulas do método |
| Parcerias | Parecer preliminar sobre parceria: síntese, plano de trabalho, regularidade, riscos, CONCLUSÃO E RECOMENDAÇÕES | as de Consultas e "plano de trabalho" |

O órgão pode trocar a estrutura (até 2.500 caracteres; em branco, vale a padrão) e somar regras de checagem, uma
por linha: `deve ter: termo` ou `não pode ter: termo`. A checagem usa o mesmo verificador sem IA do Laboratório
(`labChecagem`), roda no passo `conferencia` depois das correções, não custa nada e não reescreve: o que faltar
aparece em *Conferência › Checagem da peça (sem IA)* e vira aviso da análise. A minuta guarda `peca` (o nome).

### Lições do órgão

`motor.licoes`: até 20 frases de até 300 caracteres, que entram nas instruções do **redator** e do **analista**
("LIÇÕES DO ÓRGÃO…"). O órgão escreve as suas ou pede uma proposta: a ação `config_propor_licoes` (só quem
configura; exige 2 ensaios concluídos) manda ao aprendiz as notas e os problemas que o juiz apontou nos últimos
ensaios e as lições atuais, e recebe até 6 operações (`incluir`, `trocar`, `tirar`), validadas no servidor
(índice existente, tamanho, sem repetir lição igual). **Nada é gravado**: a tela mostra cada operação com o
motivo, a pessoa aceita uma a uma e só o *Salvar* grava. A chamada conta no teto do mês da função e gera a
auditoria `ANALISE_PRELIMINAR_LICOES`. O aprendiz não lê minutas nem consultas, só o resultado do juiz.

### Limites desta rodada

- A estimativa de custo do pedido não conta a chamada do reordenador (uma chamada curta, só com capas).
- As marcações só valem entre versões da análise do mesmo registro; não ensinam a busca de outros registros.
- A base "acervo e pesquisa na web" segue sem efeito no motor, e os outros documentos do acervo seguem sem ficha.
- O reordenador lê capas, não o texto dos documentos.

## 13. Método do parecerista (10/12/2026)

O Flavio pediu que a análise preliminar, que na prática é uma manifestação, siga a skill "Parecerista Jurídico" que
ele usa no Manus (dossiê de replicação de 03/12/2026: instrução-mestra da seção 2, regras da seção 3, divergências
da seção 4 e controle de qualidade da seção 8), e que essa skill seja a referência sempre que se pedir parecer ou
manifestação. O texto gerado não se ocupa de preâmbulo, identificação de órgão ou solicitante, número de processo,
assinatura e afins: o foco é o conteúdo material e a análise do caso concreto.

O método fica em `functions-v2/src/shared/labParecerista.ts` (`METODO_PARECERISTA`, `ESTRUTURA_PARECERISTA`,
`CHECAGEM_PARECERISTA`, `pedeParecer`) e traz: foco só no conteúdo; identificar a questão decisiva, os quesitos e os
fatos comprovados, alegados e controvertidos sem completar lacunas; fundamentar pelo que resolve o caso (decisões
vinculantes ou qualificadas primeiro, sem abertura constitucional obrigatória; redação da norma na data dos fatos);
analisar cada precedente por resultado, fundamentos, pertinência, distinções e consequências, sem a fórmula "No caso em
tela, tal qual…" e sem "ratio decidendi"; transcrever só o trecho pertinente; estilo formal, impessoal e direto, sem
latinismo evitável nem alongamento; conclusão calibrada; controle final antes de entregar.

**Adaptações ao SIGO.** A skill original manda pesquisar legislação e jurisprudência em repositórios oficiais; aqui a
pesquisa é nas fontes numeradas `[N]` (acervo, anexos, módulos), com as regras de fidelidade e a conferência de
transcrição de sempre. O que precisa de fonte e não tem é marcado no lugar com `[FUNDAMENTAÇÃO PENDENTE: …]` (dado do
caso que falta segue `[COMPLETAR: …]`). Ficaram de fora, como no próprio dossiê: os modelos antigos do CAOPP (PGEA,
vocativo, Ordem de Serviço, assinatura), a ementa obrigatória, as metas de páginas, os conectivos obrigatórios e os
scripts da skill (heurísticas que não conferem fonte; o SIGO já tem a checagem sem IA e a conferência de transcrição).
A palavra "MINUTA" no começo continua: marca que o texto é preliminar e é conferida pela checagem.

**Onde vale.**

| Lugar | Como |
|---|---|
| Análise preliminar (Consultas, Expedientes, Parcerias) | sempre: `sistemaMinuta` leva o método; a estrutura padrão das três peças (`SKILLS_APOIO`) é a do método; dos modelos de estilo e do guia vem só a linguagem; a checagem sem IA recusa as fórmulas proibidas. Estrutura escrita pelo órgão em *A peça de cada módulo* continua valendo no lugar da padrão |
| Juiz do ensaio | a falta de preâmbulo, identificação, ementa, fecho ou assinatura não tira nota |
| Assistente do Laboratório | quando o pedido fala em parecer, manifestação ou opinativo (`pedeParecer`, sem custo; "manifestação" de cidadão ou ouvidoria fica de fora), o método entra nas instruções do redator, também nos passos de redator dos pipelines e na reescrita do pipeline; não se repete se uma skill em uso já o traz |
| Biblioteca do SIGO (versão 6) | a skill **Parecer** (`sigo-parecer`) passou a ser o método, sem ementa nem assinatura no modelo de saída e com a checagem das fórmulas; o pipeline *Parecer completo* pede a minuta pelo método. Quem já copiou a skill antes mantém a cópia antiga (que ainda pede EMENTA) até copiar de novo |

Teste: `functions-v2/test/labParecerista.test.js`. Não medido com modelo real: a qualidade das minutas pelo método se
confere nos ensaios do órgão (seção 9).

## 14. Triagem completa e minuta de devolução (Consultas, 14/12/2026)

Pedido do Flavio: dentro da análise preliminar das Consultas, uma análise profunda dos documentos em duas etapas
(triagem e enquadramento) e, no fim, a escolha do próximo passo: começar o parecer ou manifestação (pelo motor de
sempre) ou, só quando a triagem indicar devolução, gerar a minuta do despacho de devolução. O resultado aparece em
destaque e o desenvolvimento completo fica recolhido, para quem quiser conferir a profundidade.

**Tipo do pedido.** `pedido.tipo` é `parecer` (o de sempre, padrão) ou `triagem`. A triagem só existe em Consultas, só
com a triagem ligada na configuração do órgão e só com ao menos um documento anexado; o contexto é opcional. Um parecer
pode nascer de uma triagem (`pedido.triagem_de`): o servidor confere que a triagem é do mesmo órgão e registro, está
concluída e é visível a quem pede, e ela entra como anexo `triagem_<id>` (seção 6 e relatório, até 30 mil caracteres) e
como roteiro do parecer (14.1).

**Passos da triagem** (`PASSOS_TRIAGEM` em `functions-v2/src/shared/labApoioTriagem.ts`; motor em `apoioMotor.ts`):

| Passo | O que faz | IA |
|---|---|---|
| preparo | confere os anexos (guarda só título, páginas e tamanho) | não |
| leitura | divide os documentos em partes de 36 mil caracteres sem cortar página (`[p. N]`), até o máximo do órgão; o *Leitor dos autos* lê 3 partes por vez e devolve notas em JSON (resumo, eventos, pedidos ao órgão com trecho literal, requisições, pessoas, listas, normas, achados). Cada nota vai para `labApoio/{id}/notas/{0000}`; perto do fim do tempo da chamada a análise volta à fila e continua de onde parou (`saidas/leitura_parcial`) | sim |
| cruzamento | cruza as listas de nomes das notas (igual, provável, grafia parecida) | não |
| triagem | o *Relator da triagem* escreve o relatório (seções 1 a 5) a partir das notas e do cruzamento. A seção 2, logo após a identificação, é a admissibilidade da consulta e a hipótese de devolução: a primeira linha diz "presente", "parcial" ou "ausente"; presente ou parcial, os argumentos vêm numerados, cada um com o fato (página) e a norma do órgão, e depois o que o consulente precisa fazer para reenviar | sim |
| enquadramento | o *Enquadrador da consulta* devolve JSON com cenário (coerente com a seção 2), quesitos do pedido separados, pedido literal e página, questões implícitas, achados, diligências, alertas, tópicos do parecer e dados da devolução; o servidor confere o pedido literal contra o texto inteiro dos anexos (`pedido_confere`) e monta a seção 6. Fora do formato, uma segunda chamada; se falhar de novo, o enquadramento sai do próprio relatório, sem IA (`enquadramentoDoRelatorio`: seção 2, 3.1 e 3.2), com confiança baixa e aviso | sim |
| entrega | fecha a análise | não |

Os três agentes (`leitor` com temperatura 0, `triador` e `enquadrador`) estão em `labApoioAgentes.ts` e aceitam modelo
próprio como os demais. O teto da triagem é o da configuração (`triagem.teto_brl`), não o do parecer; a estimativa usa o
tamanho do texto dos documentos (`estimarTriagemBrl`).

**Devolução.** Ação `devolucao` de `laboratorioApoio`: só para triagem concluída, que não seja ensaio, visível a quem
pede. Quem escolhe entre devolver e responder é o membro: a tela oferece a escolha quando o enquadramento aponta
devolução ou consulta genérica (`podeDevolver`) ou quando a triagem não tem enquadramento; o servidor não barra pelo
cenário e, sem enquadramento guardado, usa o que o relatório diz. Desde 14/12/2026 o despacho sai do **modelo em Word
do órgão** (seção 14.2), sem IA: campo que falta vira `[descrição do campo]` e a tela avisa. O texto fica em
`labApoio.devolucao` (é o texto do Word) e vai ao histórico do registro; `devolucao_docx` baixa o .docx. Os Documentos
do registro recebem a peça por `criarMinuta` com `peca`: `relatorio` (triagem, no editor), `devolucao` (o .docx
preenchido, como arquivo enviado) e `minuta` (parecer).

**Configuração do órgão** (aba da análise preliminar, bloco *Triagem da consulta e devolução*): ligar, máximo de caracteres lidos
(100 mil a 4 milhões, padrão 1,5 milhão), teto em reais (0,50 a 100, padrão 6), normas de referência (padrão:
Provimento 33/2017 e OS 02/2015 com a OS 07/2017), assinatura (nome, cargo e órgão, uma linha cada) e o **modelo do
despacho em Word** (seção 14.2), com os campos `{{pgea}}`, `{{origem}}`, `{{vocativo}}`, `{{pedido}}`,
`{{trecho_pedido}}`, `{{procedimento}}`, `{{assinatura}}` e `{{orgao}}`. O modelo padrão não traz nome de pessoa: quem
assina vem da assinatura configurada pelo órgão. O antigo modelo em texto (`modelo_devolucao`) continua aceito na
configuração, mas não é mais usado: o despacho sai do Word.

**Tela.** No pedido, dois cartões: *Triagem completa* (recomendado) e *Direto ao parecer*. No resultado
(`ResultadoTriagem.jsx`): cartão do cenário, pedido literal (com selo "confere"), quesitos do pedido, questões
implícitas, achados, diligências e alertas; cartão *Próximo passo*; e *Ver o desenvolvimento completo*, recolhido, com
relatório, notas de leitura, cruzamento das listas e o que foi lido. No *Próximo passo*, com hipótese de devolução (ou
sem enquadramento), dois cartões lado a lado para escolher o documento: *Despacho de devolução* (modelo do órgão, sem
IA) ou *Minuta de parecer ou manifestação (exceção)*, que responde o conteúdo apesar da devolução. Sem devolução,
*Começar o parecer*. Nos dois casos, o pedido do parecer já vem com os documentos, os quesitos do pedido e as questões
implícitas como questões (até 10) e o contexto da triagem. Também: levar o relatório ao editor, copiar e baixar.

**Auditoria.** `ANALISE_PRELIMINAR_PEDIDA` registra `tipo` e `triagem_de`; `ANALISE_PRELIMINAR_DEVOLUCAO` registra a
geração da devolução e os campos que faltaram.

**No assistente (biblioteca do SIGO v8).** As duas skills também existem para o Assistente, na seção *Agentes e skills*
(Painel › Inteligência artificial): **Triagem de consulta** (`sigo-triagem-consulta`, seções 1 a 6, com a hipótese de
devolução na seção 2, e o próximo passo com a escolha entre devolução e parecer como exceção) e
**Minuta de devolução de consulta** (`sigo-devolucao-consulta`, o modelo padrão com campos entre colchetes e
`[assinatura]`), com os pipelines *Triagem de consulta* e *Devolução de consulta genérica* e o kit enxuto
*Consultas do Centro de Apoio (SIGO)*. Como todo item da biblioteca, só valem no órgão depois de instalados (kit ou
*Copiar da biblioteca*). No Assistente a leitura fica limitada aos anexos da conversa e ao acervo; para autos longos, a
skill indica a Triagem completa da consulta, que lê tudo em partes. Teste: `functions-v2/test/labBibliotecaSigo.test.js`.

**Privacidade.** O caso usado como referência para desenhar a triagem não entrou no repositório: testes e exemplos usam
dados fictícios.

Testes: `functions-v2/test/labApoioTriagem.test.js` (configuração, pedido, partes, nota de leitura, cruzamento,
enquadramento, devolução e estimativa). Não medido com modelo real: qualidade e custo da triagem se conferem nos
primeiros usos do órgão.

### 14.1 Ajustes depois do primeiro uso real (14/12/2026, tarde)

O Flavio testou dois casos (um de parecer e um de devolução) e apontou: a minuta do parecer não saía ("Esta versão não
tem minuta", nem refazendo); o enquadramento "não veio no formato esperado"; a devolução não tinha ponto próprio no
relatório; na devolução, faltava escolher entre o despacho e o parecer; e o relatório apontou como "erro material" datas
de 2026, tomando-as por futuras.

- **Causa da minuta vazia e do enquadramento quebrado:** o limite de saída dos agentes (redator 4.000, enquadrador
  2.500). O parecer ponto a ponto não cabia e, nos modelos que raciocinam, o raciocínio conta no limite: a resposta saía
  vazia ou o JSON cortado. Agora: limites maiores (`labApoioAgentes.ts`: redator 16.000, relator da triagem 20.000,
  enquadrador e analista 8.000, os demais 2.000 a 8.000; paga-se só o que o modelo escreve); o adaptador marca a
  resposta parada no limite (`cortada`, em `laboratorio/ia.ts`, OpenAI `finish_reason: length` e Anthropic
  `stop_reason: max_tokens`); o motor pede de novo com o dobro, até 32.000 (`novoLimite`), e avisa se ainda veio
  cortada; resposta vazia passa ao próximo modelo do papel e, sem outro, a análise para com o motivo, em vez de
  "concluir" sem minuta. Modelo que não aceita o limite pedido (400 "at most 16384") é chamado de novo com o limite que
  o provedor informou (`limiteDoErro`). Versão antiga sem minuta: a tela explica e indica *Refazer só a minuta*.
- **Enquadramento:** segunda chamada e, por fim, `enquadramentoDoRelatorio` (acima). Lê cenário com acento ou
  maiúscula ("Devolução", "Atendimento condicionado") e o campo novo `quesitos`.
- **Relatório:** seções 1 a 5 (seção 2 = admissibilidade e hipótese de devolução); a síntese de enquadramento passou a
  ser a seção 6 (o campo guardado continua `secao5`).
- **Data de hoje:** toda chamada da análise preliminar leva "DATA DE HOJE" no fuso de Brasília (`notaDaData`), com a
  regra de não apontar erro material de data sem comparar com ela.
- **Parecer ponto a ponto (roteiro):** o parecer que nasce de uma triagem guarda em `preparo.roteiro`
  (`roteiroDaTriagem` em `labApoioMotor.ts`) os itens a enfrentar, na ordem: as questões que a pessoa confirmou no pedido
  (que já vêm dos quesitos e das questões implícitas) ou, sem elas, os do enquadramento; depois os tópicos do parecer,
  sem repetir, até 14. A minuta recebe o ROTEIRO DO PARECER como estrutura obrigatória (`blocoRoteiro`): uma parte com
  título por item, cada uma com fatos, norma, precedentes e aplicação, e a conclusão respondendo cada item na mesma
  ordem, sempre pelo método do parecerista (seção 13). Quando a triagem apontou devolução, a minuta registra, antes da
  conclusão, os limites que a triagem apontou. *Refazer só a minuta* de versão anterior monta o roteiro na hora, da
  mesma triagem.

Testes: `labApoioTriagem.test.js` (seção 6, cenário tolerante, `enquadramentoDoRelatorio`), `labApoioAgentes.test.js`
(limites, `novoLimite`, `notaDaData`, roteiro) e `labProvedores.test.js` (`cortada` e `limiteDoErro`). Biblioteca do
SIGO v8 (`labBibliotecaSigo.ts`): a skill *Triagem de consulta* e o pipeline seguem a mesma estrutura.

### 14.2 Despacho de devolução no modelo em Word do órgão (14/12/2026)

Pedido do Flavio: o despacho de devolução tem de sair "exatamente o mesmo, no mesmo modelo, com os mesmos padrões de
formatação, parágrafo e tudo mais" do modelo do CAOCIPP. Antes, o texto era preenchido num modelo em texto e convertido
para o editor, que aplicava a página do SIGO: perdia o cabeçalho com o brasão, as margens, as citações recuadas em
corpo 10, o número em negrito com tabulação e a assinatura centralizada.

- **Como funciona:** `laboratorio/devolucaoDocx.ts` abre o .docx do modelo e troca só o texto dos `{{campos}}`
  (corpo, cabeçalhos e rodapés), sem IA. Página, margens, cabeçalho, rodapé, estilos, recuos, espaçamento, citações e
  negritos ficam os do arquivo. Campo dentro da frase recebe a formatação do trecho onde o `{{` começa (o trecho do
  pedido sai em itálico, como no modelo); campo sozinho no parágrafo com várias linhas vira um parágrafo por linha, com
  a mesma formatação (o pedido em mais de um parágrafo continua em citação; na assinatura, só o nome fica em negrito);
  campo partido pelo Word em vários trechos também é achado. O texto que a tela mostra é o do próprio Word.
- **Modelo padrão:** o do CAOCIPP ("Modelo de devolução - questão genérica e íntegra"), embutido em
  `laboratorio/modeloDevolucaoDocx.ts`, com os lugares trocados por campos e sem nome de pessoa (a assinatura é do
  órgão; os metadados do arquivo também foram limpos). A4, margens de 4 cm (superior), 2 cm (direita e inferior) e
  3 cm (esquerda), cabeçalho com o brasão do MPRS e o nome do Centro de Apoio, número da página à direita.
- **Redação:** o modelo em texto (`MODELO_DEVOLUCAO_PADRAO`) passou a ser o texto do Word, palavra por palavra (um
  teste confere): "a este CAOPP", "restitui-se a presente consulta à Promotoria de Justiça de origem", a observação sem
  aspas de fechamento, como no modelo. O pedido vai em citação, sem aspas; o procedimento, sem o número ("cópia
  integral do Inquérito Civil"), como nos despachos do órgão.
- **Modelo do órgão:** Painel › Análise preliminar › bloco *Triagem da consulta e devolução* › *Modelo do despacho de
  devolução (Word)*: baixar o modelo em uso, enviar outro (.docx até 5 MB) ou voltar ao padrão. Ação
  `config_modelo_devolucao` (`op`: `baixar`, `salvar`, `remover`), só para quem configura o assistente; o arquivo fica no
  Storage em `laboratorio/{órgão}/modelo-devolucao.docx` (fechado ao navegador) e os dados em
  `labConfig/{órgão}.modelo_devolucao_docx`; auditoria `ANALISE_PRELIMINAR_MODELO_DEVOLUCAO`. O servidor recusa
  arquivo que não é Word, campo desconhecido e modelo sem `{{pedido}}` nem `{{trecho_pedido}}` (`conferirModeloDocx`).
- **Na tela da triagem:** *Despacho de devolução* com *Levar aos documentos da consulta* (o .docx entra como minuta,
  arquivo original intacto: baixar em Word devolve o mesmo arquivo; abrir no editor converte, como todo .docx),
  *Baixar em Word (.docx)* e *Copiar*.

Limites: o PDF da minuta enviada sai da versão de leitura do .docx (como todo arquivo enviado), não do Word; editar
no editor do SIGO converte o arquivo para o formato do editor, e aí vale a página do SIGO. Conferido no LibreOffice:
o despacho gerado (dados fictícios) sai com a mesma página, cabeçalho e formatação do modelo.

Testes: `functions-v2/test/devolucaoDocx.test.js` (campos e página do modelo padrão, preenchimento sem mexer na
formatação, texto igual ao modelo em texto, campo que falta, modelo do órgão com campo partido, campo desconhecido e
arquivo inválido) e `labApoioTriagem.test.js` (valores do pedido e do procedimento).

### 14.3 Ordem da tela e avisos × pontos para revisar (14/12/2026, noite)

Pedido do Flavio, depois do despacho aprovado: a tela da triagem segue a ordem do trabalho, sem avisos amarelos que
não são falha.

- **Triagem** (`ResultadoTriagem.jsx`), de cima para baixo: o resultado (enquadramento); o que decorre dele (pedido
  feito ao órgão, quesitos, questões implícitas, achados, diligências, alertas formais); *Ver o desenvolvimento
  completo* (recolhido: relatório, notas de leitura, cruzamento, o que foi lido); o *Próximo passo* (despacho ou
  parecer); e, logo abaixo, o documento gerado: o *Despacho de devolução* e/ou a *Minuta de parecer* começada desta
  triagem (a mais nova, com o texto; acompanha enquanto é redigida, relendo a cada 5 s; *Abrir a minuta com as fontes
  e o desenvolvimento* troca para a versão dela; versões anteriores em links). `obter` passou a devolver
  `triagem_de` em cada versão. Ao pedir o parecer pela triagem, a janela volta para a triagem.
- **Minuta direta** (parecer sem triagem, ou a versão do parecer aberta): *Ver o desenvolvimento realizado*
  (recolhido: Questões, Consultas semelhantes, Outros documentos, Conferência, Pedido) e, abaixo, a *Minuta* com as
  fontes e as ações (*Levar ao editor*, *Copiar*, *Baixar*, *Gerar nova minuta*, que é o antigo *Refazer só a minuta*).
- **Avisos × observações:** o motor (`apoioMotor.ts`) grava em `avisos` só o que falhou ou ficou incompleto (resposta
  cortada, leitura parcial, teto, anexo fora, busca indisponível); pontos de revisão vão para `observacoes` (conferência
  e checagem com pontos, transcrição que não confere, sem modelo de estilo, pedido não achado palavra por palavra,
  enquadramento tirado do relatório, semelhantes não achadas ou tiradas, anexo longo quando a triagem leu o inteiro).
  Só `avisos` e `parcial` fazem a análise "concluída com avisos". A tela mostra os avisos em amarelo no alto e as
  observações como *Pontos para revisar*, sem alarme, dentro do desenvolvimento. Análises antigas (tudo em `avisos`)
  são separadas na tela por `src/lib/avisosApoio.js` (teste `avisosApoio.test.js`).
