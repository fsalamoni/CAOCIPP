# Funcionalidades da plataforma

Referência das funcionalidades **comuns a todos os módulos**: órgãos, membros,
painéis, métricas, páginas personalizadas, colaboração, automação e a
administração da plataforma. Cada módulo de dados tem documento próprio:
[Consultas](./CONSULTAS.md), [Expedientes](./EXPEDIENTES.md),
[Parcerias](./PARCERIAS.md), [Jurimetria](./JURIMETRIA.md) e
[Panorama](./PANORAMA.md).

---

## 1. Acesso e conta

- **Login com Google** (Firebase Authentication, popup ou redirecionamento) na
  página inicial. Não há login por senha nem o login institucional do MPRS.
- **Perfil** (`/Profile`, coleção `users/{uid}`): nome, e-mail para
  notificações (`notification_email`) e preferências. A função no órgão não é
  mais do Perfil: a gestão a define em Membros (`userOrganizations.function`),
  e os painéis somam a ela as lotações da Estrutura e equipes (ver
  [DOCUMENTOS_REGISTROS.md](./DOCUMENTOS_REGISTROS.md) e o CHANGELOG de 30/11/2026). As preferências de
  tabela (ordenação, colunas, densidade, filtros salvos) ficam em
  `userPreferences/{uid}`, com cópia no `localStorage`.
- **Verificação em duas etapas por e-mail** (flag opcional `two_factor_auth`,
  componente `TwoFactorGate`): código de 6 dígitos válido por 5 minutos. Ver
  [SECURITY_REFERENCE.md](./SECURITY_REFERENCE.md).

---

## 2. Órgãos e membros

| Ação | Como funciona | Quem pode |
|---|---|---|
| Criar órgão | `createOrganization`. Gera um **código de convite** de 8 caracteres. Opção de começar "mínimo" (só Informações Gerais e Painel Administrativo). | Qualquer usuário autenticado |
| Entrar num órgão | `joinOrganization` com o código de convite; entra como `member`. | Qualquer usuário com o código |
| Mudar papel ou função de um membro | `updateMember` (`admin` ↔ `member`; função em texto de até 60 caracteres, que o painel preenche a partir de uma lista fixa). O papel `creator` nunca é atribuído por aqui. | Criador ou admin |
| Delegar atribuições | `updateMember` com `permissions`. | Somente o criador |
| Membros provisórios | `membrosProvisorios` (`criar`, `email`, `efetivar`): pessoa só com o nome, sem conta, para lotação e responsável; vira definitiva ao entrar pelo convite com o e-mail anotado ou ao ser ligada a um membro com conta. Ver [FLUXO_RECURSAL.md](./FLUXO_RECURSAL.md#membros-provisórios). | Criador ou admin |
| Remover membro | `removeMember` (remoção lógica: `active: false` e `left_at`). O criador não pode ser removido. O removido perde na hora a leitura (regras) e os atos (Functions) no órgão, e o órgão some da sua lista; volta só se entrar de novo pelo código ou por convite. | Criador ou admin |
| Apagar todos os dados | `clearOrganizationData` (*Manutenção e zona de perigo*). | Somente o criador |
| Excluir o órgão | `deleteOrganization`, exige digitar o nome exato do órgão; apaga em cascata as coleções do órgão. | Criador ou super-admin |

Toda alteração dessas grava uma linha em `auditLogs`.

---

## 3. A página do órgão

As abas visíveis são calculadas em `getOrganizationTabs`
(`src/lib/organizationModules.js`) a partir dos módulos ligados e das flags. **Uma entrada por
assunto:** cada módulo tem uma entrada só no menu, e as formas de ver ficam no alto da página
(`vistas` da aba, `VistasDaAba.jsx`): **Lista** e **Quadro** em Consultas, Expedientes, Parcerias,
Fluxo Recursal e páginas personalizadas, e **Visão geral** e **Resumos Inteligentes** em
Informações Gerais. A vista de Lista/Quadro escolhida por último (no clique da troca) fica lembrada
no navegador (`sigo.vista.<aba>`) e vale em toda entrada: o menu abre nela e um link de outro lugar
para a Lista (tarefa, análise preliminar, busca, Panorama, calendário) abre na vista escolhida, com a
ficha pedida (`?abrir=`), trocando a entrada do histórico (`vistaEscolhida`, efeito em
`Organization.jsx`). O Quadro também abre a ficha pelo endereço. Sem escolha gravada, vale o endereço.
Informações Gerais sempre abre na visão geral. Os endereços de cada vista
(`tab=kanban`, `tab=summary`, `tab=fluxo-recursal-painel`, `tab=cpanel:<id>`) continuam valendo.

| Aba | Conteúdo |
|---|---|
| **Informações Gerais** (`info`) | Dados do órgão e cartões de métricas configuráveis. Sempre presente. Com Resumos ligados, tem a vista **Resumos Inteligentes** (`summary`): indicadores por período de Consultas e Expedientes (taxa de conclusão, tempo médio, urgentes, localidade, status, temporalidade em dias úteis, comparação com o período anterior). |
| **Consultas**, **Expedientes**, **Parcerias** (Lista: `processes`, `expedientes`, `parcerias`; Quadro: `kanban`, `kanban-expedientes`, `kanban-parcerias`) | Ver documentos dos módulos. Com os documentos ligados no Painel Administrativo, o editar de cada registro tem a aba **Documentos** (minuta, anexos, aprovação), ver [DOCUMENTOS_REGISTROS.md](DOCUMENTOS_REGISTROS.md). |
| **Jurimetria**, **Panorama** | Só com a flag global ligada e o módulo ativo no órgão. |
| **Calendário de Vencimentos** (`calendar`) | Prazos dos três módulos de fluxo e dos processos eletrônicos (`DeadlineCalendar.jsx`). Aparece se ao menos um deles estiver ativo. Vistas **Mês** (grade) e **Agenda** (lista por dia dos próximos 60 dias). O botão **.ics** baixa o que está na vista (o mês ou os 60 dias) como eventos de dia inteiro, para importar no Outlook, Google Agenda ou celular; o arquivo é gerado no navegador (`src/lib/ics.js`) e leva só número, tipo, o que vence e o nome do órgão, sem assunto nem partes. É uma cópia do momento: não se atualiza sozinho. |
| Páginas personalizadas (Lista `clist:`, Quadro `cpanel:`) | Ver seção 5. |
| **Fluxo Recursal** (Lista: `fluxo-recursal`; Quadro: `fluxo-recursal-painel`) | Planilha e kanban dos casos recursais, que são processos eletrônicos de tipos escolhidos pelo órgão. Aparecem com o Processo Eletrônico ligado e `fluxoRecursal.ativo`. Ver [FLUXO_RECURSAL.md](FLUXO_RECURSAL.md). |
| **Assistente** (`assistente`) e **Acervo** (`acervo`) | Com a flag `laboratorio_enabled` e a parte ligada no órgão. O Assistente leva o nome dado a ele e só aparece para quem usa, escreve scripts ou o configura; o Acervo aparece para todos do órgão. `?tab=laboratorio` antigo leva a eles. Ver [LABORATORIO.md](LABORATORIO.md) 6.88. |
| **Processo Eletrônico** (`processo-eletronico`) | Página própria (`/ProcessoEletronico?org=`), listada aqui quando o módulo está ativo no órgão. Ver [PROCESSO_ELETRONICO.md](PROCESSO_ELETRONICO.md). |
| **Painel Administrativo** (`admin`) | Configuração do órgão (seção 4). |

**Ligar e desligar módulos.** `organization.moduleConfig.<módulo>.enabled`.
Órgão sem `moduleConfig` (legado) mostra todos os módulos; órgão com
`moduleConfig` mostra apenas os marcados como `true`, na ordem de
`moduleConfig.<módulo>.order` quando houver. Exceção: o calendário
some só com `false` explícito. O servidor grava o `moduleConfig` módulo a
módulo, para não apagar módulos que uma versão antiga do site desconheça.
Outra exceção: o **Fluxo Recursal** aparece em Páginas e módulos de todo
órgão, mas seu interruptor grava `fluxoRecursal.ativo` pelo servidor
(`secretariaConfig`), e só a ordem fica em `moduleConfig.fluxo_recursal`;
nunca liga sozinho, nem em órgão legado (ver [FLUXO_RECURSAL.md](FLUXO_RECURSAL.md)).

---

## 4. Painel Administrativo do órgão

`src/components/organization/admin/AdminManagement.jsx` desenha o painel a
partir do mapa em `src/lib/adminSections.js` (seções, grupos, quem pode abrir
e de quais flags globais cada uma depende). O painel abre numa **Visão geral**
com as seções agrupadas por assunto e a situação de cada uma; no computador há
um menu lateral fixo com os mesmos grupos e, no celular, um seletor. A seção
aberta fica no endereço (`&secao=<chave>`), então dá para recarregar, voltar e
compartilhar o link. A busca do topo procura por nome, descrição e
palavras-chave das seções (sem acento e sem diferenciar maiúsculas).

No alto da Visão geral, o quadro **O que falta configurar**
(`oQueFaltaConfigurar` em `adminSections.js`) lista o primeiro passo pendente
de cada assunto, só nas seções que a pessoa abre: convidar a equipe (só uma
pessoa ativa), o Processo Eletrônico (unidades, equipe, rito ativo, tipo), a IA
(quando o Laboratório está ligado: termo, provedor, modelos, orçamento, modelos
do assistente) e o Panorama sem base. Cada item abre a seção e a aba onde se
resolve; sem pendência, o quadro não aparece.

Cada seção exige uma atribuição; o criador vê todas e, no título, lê se a
seção pode ser delegada e por qual atribuição. O servidor
(`updateOrganization`) confere a mesma permissão campo a campo.

| Grupo | Seção (`secao`) | Permissão | Grava em `organizations/{id}` |
|---|---|---|---|
| Órgão | Identidade e contato (`details`) | `edit_details` | `name`, `description`, `contactInfo` (sigla, e-mail, telefone, endereço, site) |
| Órgão | Páginas e módulos (`modules`) | `manage_modules` | `moduleConfig` (ligado e ordem), tipos de página personalizada |
| Órgão | Métricas das páginas (`metrics`) | `manage_metrics` | `dashboardConfig` |
| Pessoas e acesso | Minhas unidades (`minhas_unidades`): gestão das unidades que a pessoa gere (equipe, atribuições, pedidos, convites, timbrado, tipos e modelos) | Gerir a unidade (lotação com gestão, ou titular do órgão interno); aparece sem atribuição de admin | `secUnidades` (pelas ações do Processo Eletrônico) |
| Pessoas e acesso | Membros e convite (`members`) | só o criador | (memberships) |
| Pessoas e acesso | Atribuições especiais (`permissions`) | só o criador | (memberships) |
| Pessoas e acesso | Estrutura e equipes (`estrutura`) | `manage_structure` ou `configure_secretaria` | `secConfig/{orgId}.orgaos`, `secUnidades` (órgãos internos, unidades, lotações), pela function `secretariaConfig` |
| Módulos de trabalho | Consultas (`matters`) | `manage_matters` | `matterSettings`, `thirdPartiesSettingsConsultas`, `thirdPartyPhaseEnabledConsultas` |
| Módulos de trabalho | Expedientes (`expedientes`) | `configure_expedientes` | `expedienteSettings`, `thirdPartiesSettingsExpedientes` |
| Módulos de trabalho | Parcerias (`parcerias`) | `configure_parcerias` | `parceriaSettings`, `thirdPartiesSettingsParcerias` |
| Módulos de trabalho | Jurimetria (`jurimetria`) | `configure_jurimetria` | `jurimetriaSettings` |
| Módulos de trabalho | Panorama (`panorama`): criar base (planilha ou ligada às funcionalidades), colunas e papéis, desfechos, regiões, prescrição, importação | `configure_panorama` | coleção `panoramaBases` |
| Módulos de trabalho | Processo Eletrônico (`secretaria`) | `configure_secretaria` | ver [PROCESSO_ELETRONICO.md](PROCESSO_ELETRONICO.md) |
| Módulos de trabalho | Fluxo Recursal (`fluxo_recursal`) | `configure_secretaria` | `organizations.fluxoRecursal`, ver [FLUXO_RECURSAL.md](FLUXO_RECURSAL.md) |
| Regras e automação | Indicador de tempo (`stagetime`) | `configure_automation` | `stageTimeConfig` |
| Regras e automação | Metas, alertas e relatórios (`automation`) | `configure_automation` | `goalsConfig`, `escalationConfig`, `reportsConfig` |
| Dados e segurança | Padronização em bloco (`padronizacao`) | `bulk_standardize` | registros (troca de valores em lote) |
| Inteligência artificial | Inteligência artificial (`ia`, flag `laboratorio_enabled`) | `configure_ia` (ou `configure_laboratorio`) | `organizations.ia` pela function `orgIA` e `labConfig/{org}` (provedores, chaves, modelos, orçamento) pela `laboratorioIA`, ver [IA_DO_ORGAO.md](IA_DO_ORGAO.md) |
| Inteligência artificial | Assistente (`assistente`, flag `laboratorio_enabled`) | `configure_assistente` (ou `configure_laboratorio`) | `organizations.laboratorio.assistente`/`agente_tela` e `labConfig/{org}` pelas functions `laboratorioConfig` (`submodulos`, `agente_salvar`) e `laboratorioConversa`; abas Respostas e modelos, Agentes e skills, Memória e retenção, Agente na tela, Ações do assistente, Conectores (`docs/LABORATORIO.md` 6.87) |
| Inteligência artificial | Acervo (`acervo`, flag `laboratorio_enabled`) | `configure_acervo` (ou `configure_laboratorio`) | `organizations.laboratorio.acervo` e `labConfig/{org}` pelas functions `laboratorioConfig` (`submodulos`), `laboratorioAcervo`, `laboratorioFontes`, `laboratorioPastas`; abas Regras, IA do acervo, Fontes internas, Pastas da rede e Drive |
| Inteligência artificial | Qualidade e governança (`qualidade_ia`, flag `laboratorio_enabled`) | `configure_assistente` (ou `configure_laboratorio`) | Avaliação, Qualidade, Governança e, no órgão concedido, Análise preliminar |
| Regras e automação | Automações do assistente (`automacoes_assistente`, flag `laboratorio_enabled`) | `configure_assistente` (ou `configure_laboratorio`) | ações automáticas, scripts publicados e cofre pela function `laboratorioAutomacoes` |
| Computadores e integrações | Computadores do órgão (`computadores`, com a flag `laboratorio_enabled` ou `automacoes_tribunal_enabled`) | `configure_integracoes` (ou `configure_laboratorio`) | `labConfig/{org}.automacao` (Conector ligado, emergência) e `labDispositivos`, pela function `orgComputadores`, ver [COMPUTADORES.md](COMPUTADORES.md) |
| Computadores e integrações | Webhooks (`webhooks`, flag `webhooks`) | só o criador | `webhookConfig` |
| Dados e segurança | Auditoria e retenção (`security`) | só o criador | `retentionConfig`; consulta do log de acesso |
| Dados e segurança | Manutenção e zona de perigo (`danger`) | só o criador | logs retroativos, apagar dados, excluir órgão |

- **Seções que dependem de flag global** (Páginas e módulos, Jurimetria,
  Panorama, Indicador de tempo, Metas/alertas/relatórios, Auditoria/retenção/
  integrações) somem quando a flag está desligada na plataforma.
- **Página desligada no órgão:** a seção do módulo continua no painel, marcada
  como "desligada", com atalho para Páginas e módulos. Consultas, Expedientes
  e Parcerias seguem configuráveis; Jurimetria e Panorama só mostram o aviso.
- **Ordem das páginas:** em Páginas e módulos, as setas definem a ordem dos
  módulos na navegação (`moduleConfig.<módulo>.order`, lida por
  `getModuleOrder`/`getOrganizationTabs`). Informações Gerais vem sempre
  primeiro; páginas personalizadas, Processo Eletrônico e Painel
  Administrativo, sempre depois. Vale só com a flag `custom_entities` ligada.
- **Identidade e contato:** o servidor apara e limita os textos, recusa nome
  vazio e descarta e-mail ou site inválidos (site precisa começar com
  `http://` ou `https://`). O que for preenchido aparece em Informações Gerais.
- **Membros e convite:** código de convite com botão de copiar, busca por nome
  ou e-mail, filtro Ativos / Ex-membros / Todos, função escolhida numa lista
  fixa (Secretaria, Assessoria, Decisória ou sem função; os painéis usam a
  função para saber quem é assessor) e remoção com confirmação. Remover não
  apaga o histórico: a pessoa vira ex-membro. A tabela de membros das
  Informações Gerais só mostra: trocar a função ou remover é aqui (o criador
  tem lá o botão "Gerir no Painel Administrativo").
- **Atribuições especiais:** as 17 atribuições são agrupadas por área (Órgão,
  Módulos de trabalho, Regras e automação, Dados, Laboratório), com "marcar a área toda" e
  "todas". A tabela mostra, por pessoa, quantas ela tem em cada área.
- O papel `admin` existe no servidor (ver seção 2), mas o painel não oferece
  trocar o papel de um membro; o que distingue os membros na prática são as
  atribuições especiais.
- A antiga aba "Inteligência Artificial" foi retirada: ela só gravava
  `summarySettings`, que nenhuma parte do sistema lê. O campo continua aceito
  pelo servidor e os dados gravados não foram tocados.

---

## 5. Métricas e páginas personalizadas

**Métricas configuráveis** (`dashboardConfig`, motor em
`src/lib/metricsEngine.js` e `src/lib/dashboardMetrics.js`). Para cada página
ativa, o admin cria indicadores sem código: contagem, soma, média, mínimo,
máximo ou percentual, com filtros por coluna e fase (E lógico), ícone, cor e
tamanho. Desligar um módulo esconde as métricas dele.

**Páginas personalizadas** (flag integrada `custom_entities`, coleções
`entityTypes` e `customRecords`). O órgão define um tipo de registro (nome,
campos, fases) e ganha painel Kanban, lista, formulário, importação e resumo
genéricos (`src/components/organization/custom/`). Tipos de campo: texto curto
e longo, número, valor (R$), data, sim/não, lista de uma ou várias opções,
pessoa (membro), município do RS e link. Toda escrita passa por Cloud
Functions (`upsertEntityType`, `createRecord`, `updateRecord`,
`deleteRecord`, `importRecords`), que validam contra o esquema do tipo.

---

## Processo Eletrônico

Módulo de processo eletrônico, ligado pelo admin do órgão (Painel
Administrativo → Processo Eletrônico). Fase 1: unidades (secretarias e
gabinetes) com lotação, ritos versionados, autuação com numeração anual,
tramitação por posse, atribuição, mudança de fase, sobrestamento e
arquivamento, minutas redigidas no editor ou enviadas, assinatura eletrônica
simples, juntada com número de ordem, linha do tempo com cadeia de hash e PDF
dos autos em ordem cronológica. Fase 2: conclusão ao gabinete, pendências
para o decisor (com ou sem interrupção da fase) e prazos em dias úteis ou
corridos com vencimento pelo CPC, com selos e filtros na lista. Fase 3:
portal das partes (`/Portal`), com convite por link ou e-mail, login próprio
(Google ou e-mail e senha), consulta aos documentos visíveis às partes e
petição a qualquer tempo, juntada na hora com pendência para o decisor. Fase 4:
textos prontos de intimações e comunicações, modelos de documento por órgão interno, organograma com competências para a equipe,
órgãos internos da entidade (estrutura em árvore com organograma, competências, titular, unidades por órgão, assistente com estruturas de exemplo, remessa entre órgãos e tipos de processo por órgão),
página Meus Processos Eletrônicos (planilha dos processos em que a pessoa é parte ou representante, com o que fazer agora e cores para prazo vencido, aberto e por abrir),
comunicações às partes (intimação, notificação, citação, ciência e comunicação expedidas pela secretaria; aviso ao entrar com botão de ciência; prazo aberto na ciência; ciência por decurso configurável; registro de comunicação feita por outro meio),
urgência do processo (com motivo, na autuação, depois ou por padrão do tipo; selo, urgentes primeiro nas listas, filtro e pedido de urgência pela parte),
tabela de eventos numerados do processo (atos de usuários e registros do sistema, com filtros e busca), termo de uma folha para cada ato de usuário, leitura dos autos evento a evento e PDF integral ou parcial (apenas os marcados, todos exceto os marcados, intervalo de folhas),
tipos de processo (rito, sigilo, unidade sugerida e formulário próprio do "Novo processo", com campos padrão e campos do órgão gravados nos dados do processo), ritos com ramificações,
fase final e orientação por fase, editor visual com diagrama ao vivo, modelos
prontos, importação por planilha (.xlsx/.csv) e diagrama, exportação do rito em
Bizagi/BPMN 2.0, imagem (PNG, SVG), PDF, planilha e Mermaid (rito inteiro numa
faixa, raias por unidade),
e mudança de fase guiada pelo fluxo (fora do fluxo exige motivo). Importação
de ritos (etapa 3): planilha (todas as abas), Word, PDF, Bizagi (.bpm, todas as
páginas), BPMN, XPDL, draw.io ou Mermaid viram proposta completa (fases,
unidades, quem faz, ações, modelos, alternativas com condição; subprocessos
abertos em etapas, ramos paralelos em sequência e diagramas de páginas
separadas unidos onde um termina e o outro começa), revisada e implantada de
uma vez pelo admin. O fluxo de todo rito é desenhado na notação do Bizagi
(raias, início, tarefas, desvios, fim), inteiro na tela, com zoom e tela
cheia. Fase 5:
editor de documentos completo (folha A4, fontes, tabelas, imagens, quebra de
página, localizar e substituir), papel timbrado do órgão, modelos com campos
automáticos, prévia em PDF, juntada com numeração de folhas e PDF carimbado
de cada documento (também no portal), índice de folhas nos autos e controle
da Secretaria por órgão no painel da plataforma (suspensão com motivo). Fase 6:
busca por parte e CPF com filtros avançados, aba Painel com indicadores,
feriados locais e recessos na contagem de prazos, alerta diário de prazos
por e-mail, código de conferência com QR em cada folha e página pública
`/Conferir`, e conversão de Word (DOCX) e Excel (XLSX) em folhas dos autos
(inclusive petição em Word no portal). Reestruturação (nov/2026): o módulo
passou a se chamar Processo Eletrônico, toda a configuração foi para o Painel
Administrativo do órgão, e as unidades de lotação (secretaria, gabinete,
assessoria, outra) ganharam equipe com atribuições e gestores, inserção de
membros, convite por e-mail, pedidos de lotação, papel timbrado, tipos de
documento e modelos próprios. Modelos podem ser importados de Word, PDF, HTML
ou TXT (com cabeçalho, rodapé e imagens) ou guardados no arquivo original.
Portal das partes completo (nov/2026): entrada por link no e-mail, "Para
você" com prazos e novidades, processo completo em PDF, impressão, certidão
de andamento, leitor contínuo dos documentos, manifestação guiada com
comprovante e avisos por e-mail configuráveis. Equipe e decisor (nov/2026):
cartão "Nesta fase" com botão único, Novo documento unificado, pedido de
assinatura, aba Meu trabalho, Mesa de decisão com decisão por despacho,
devolução com orientação e e-mail de processo recebido. Avisos, celular e
acessibilidade (nov/2026): avisos da equipe no sino da plataforma com
preferência por pessoa (sino; e-mail a cada evento, resumo diário ou nenhum),
barra fixa e foto de documento no celular, contraste e "Tentar de novo",
seção na Central de Ajuda. Admin e escala (nov/2026): primeiros passos com
indicador, prévia "ver como a equipe e a parte", pendências, rascunho e
resumo na importação de ritos, versões de ritos e modelos com restaurar,
duplicar modelo, repetir recessos, histórico de configuração, lista paginada
no servidor e contadores por unidade. Parte e membro, dois papéis (nov/2026):
quem é parte num processo não o alcança como equipe (impedimento no servidor,
sem avisos da equipe), "Processos em que sou parte" no menu, portal separado
por órgão, representante da parte (advogado, procurador) com conta própria
que assina pela parte.

Ritos com personalização máxima (13 a 16/11/2026): cada ação da fase diz o
que pede (confirmar, dado, escolha, formulário, documento, registro de outro
módulo, comunicação às partes, resposta, audiência, julgamento colegiado,
disputa de preços), onde fica o registro, quem vê, quem pode e quando vale;
saídas com regra pela resposta e saída padrão, andamento automático, fase de
espera, efeitos e avisos ao entrar, certidão conjunta, permissões por fase,
listas do órgão, nomes dos polos e tipo que cria registro de página própria.
Biblioteca de 62 modelos de rito da plataforma (administrativo, disciplinar,
ético, sancionador, contratações, conselhos, MP extrajudicial, colegiados),
com busca e filtros; usar um modelo grava uma cópia só do órgão. Sessões de
julgamento e reuniões de colegiado: composição, pauta, leitura dos autos
pelo julgador enquanto pautado, anotações privadas, voto do relator e dos
vogais, vista, adiamento, divergência, voto condutor, acórdão, sessão
virtual, sustentação oral, ata, painel ao vivo, reunião deliberativa,
audiência como sessão e relatório do colegiado. Disputa de preços (cotação
privada e dispensa): aviso, convite a fornecedores, propostas sigilosas,
sala de lances, julgamento, desempate, recurso, equipe da disputa e
resultado que cumpre a ação do rito. Pacote para outro órgão: exportar e
importar rito inteiro (com unidades, modelos de documento e tipo) e modelo
de documento, sem nada que identifique o órgão de origem. Ver
[PROCESSO_ELETRONICO.md](./PROCESSO_ELETRONICO.md).

---

## 6. Recursos de uso diário

Todos integrados ao produto, salvo indicação:

- **Legislação** (`/Legislacao`, menu lateral, para quem é membro de algum
  órgão): Constituição, leis federais, leis do RS e súmulas e temas do STF e
  do STJ por artigo, com o aviso da versão do texto e o link da fonte oficial;
  o assistente do Laboratório consulta o mesmo acervo. Ver
  [LEGISLACAO.md](LEGISLACAO.md).

- **Kanban com arrastar e soltar** e **listas** com colunas fixas, ordenação
  por tipo de dado, paginação e filtros salvos (visões nomeadas).
- **Filtros no endereço** (Consultas, Expedientes e Parcerias;
  `src/lib/filtrosNaUrl.js`): cada filtro diferente do padrão vira um
  parâmetro `f.<filtro>` (ex.: `?f.statusFilter=Na%20pasta`,
  `f.dateFilters.entry.start=2026-01-01`). Copiar o link, salvar nos favoritos,
  recarregar ou voltar traz a lista filtrada; o endereço vale sobre a busca que
  a tela lembrava. Sem filtro, nenhum `f.*` no endereço.
- **Ações em massa**, **exportação para PDF e Excel**, **densidade de tabela**
  ajustável, **copiar número ao clicar**.
- **Paleta de comandos** (Ctrl/Cmd + K, flag `command_palette`).
- **Atalhos de teclado** (sempre ligados, fora de campos de texto e sem
  diálogo aberto; `src/lib/atalhosTeclado.js` e `CommandPalette.jsx`): `?`
  mostra o painel de atalhos, `/` vai ao campo de busca da tela (o marcado com
  `data-atalho-busca` ou o primeiro de busca visível), `J`/`K` descem e sobem
  nas linhas da lista (linhas de tabela focáveis e links que abrem processo) e
  `Enter` abre. Com um processo eletrônico aberto, `N` novo documento, `T`
  enviar e `J` ir às pendências (ali J/K não andam na lista).
- **CNPJ preenche a razão social** (`src/lib/cnpj.js`): nas partes do "Novo
  processo" e na proposta da disputa de preços, ao sair do campo, um CNPJ
  numérico válido é consultado na BrasilAPI (dados públicos da Receita); o
  nome é preenchido só se estiver vazio, e situação diferente de ativa gera
  aviso. CPF não é consultado; falha na consulta não muda nada. Os campos
  "CPF/CNPJ" dos formulários por tipo de processo não consultam.
- **Indicador de tempo na etapa atual** (dias úteis, limites em
  `stageTimeConfig`).
- **Comentários internos com @menção** (`addComment`); a menção gera uma
  notificação na central de notificações (coleção `notifications`).
- **Presença em tempo real** ("quem está vendo este registro", coleção
  `presence`). Cada pessoa renova a presença a cada 60 s, só com a aba
  visível, e conta como presente por até 150 s.
- **Histórico** de cada registro (`activity_log` + subcoleção `history/`).
- **Meu Início** (`/Dashboard`) e **início do órgão** (aba Visão geral): fila de
  trabalho por exceção (vencido, urgente, o que espera decisão, depois o resto),
  prazos dos próximos 14 dias, atalhos das páginas mais usadas e o que o órgão
  tem ligado, ajustados ao papel (assessoria, secretaria, decisória). Leitura
  única, só dos registros da pessoa. Ver [INICIO.md](./INICIO.md).
- **Tema claro/escuro** e **design V2** (ver
  [DESIGN_SYSTEM_V2.md](./DESIGN_SYSTEM_V2.md)).
- Opcionais (flag desligada por padrão): **busca global entre órgãos**
  (`global_search`), **metas por assessor** (`assessor_goals`), **tour de
  primeiro acesso** (`onboarding_tour`).

---

## 7. Automação e integrações

| Recurso | Estado |
|---|---|
| Avisos de renovação/revisão das Parcerias (`checkPartnershipNoticeDeadlines`, diária 03:00) | **Ativo** |
| Escalonamento automático de urgentes parados (`autoEscalateStalledUrgent`) | Código pronto, **exportação comentada** em `functions-v2/src/index.ts` — não roda |
| Resumo diário e relatório semanal por e-mail (`sendDailyUrgentSummary`, `sendWeeklyOrgReport`) | Código pronto, **exportação comentada** — não roda |
| Webhooks de saída (`outbound_webhooks`) | Ativo. Eventos `urgent_created`, `archived`, `parceria_created`, `parceria_extinguished`; teste por `testOrgWebhook`. |
| E-mail transacional (2FA) | Resend, com chave `EMAIL_API_KEY` ou configurada em *Administração da plataforma → E-mail* |

As configurações de automação continuam editáveis no Painel Administrativo,
mas, enquanto as funções agendadas estiverem comentadas, não produzem efeito.

---

## 8. Administração da plataforma (super-admin)

Página `/Admin` (*Administração da plataforma*), acessível a quem tem o custom claim
`platformAdmin`, um documento ativo em `platformAdmins/{uid}` ou o e-mail
listado na variável `PLATFORM_ADMIN_EMAILS` das Cloud Functions (usada para
conceder o primeiro acesso).

A página tem menu lateral por grupos (no celular, um seletor), busca por
palavra e endereço por seção (`/Admin?secao=<chave>`). O mapa único das
seções está em `src/lib/platformAdminSections.js`. A visão geral mostra as
pendências da configuração inicial (`platformAlerts`, a partir de
`getSetupStatus`), os totais e um cartão por seção. Guia prático:
[ADMIN_PLATAFORMA.md](./ADMIN_PLATAFORMA.md).

| Grupo | Seção (`secao=`) | Para quê | Function |
|---|---|---|---|
| — | Visão geral | Pendências, totais e atalhos | `getSetupStatus`, `getPlatformOverview` |
| Plataforma | Configuração inicial (`setup`) | Passo a passo dos segredos e integrações | `getSetupStatus` |
| Plataforma | Identidade e termos (`branding`) | Nome curto e completo, cor (com conferência de contraste), logo próprio, título e texto da tela de entrada, rodapé, contato de suporte, com prévia ao vivo; termos de uso versionados, com aceite obrigatório opcional (tela de aceite antes de qualquer página) | `platformBranding` (`salvar`, `publicarTermos`) |
| Plataforma | Funcionalidades (`flags`) | Liga/desliga as flags opcionais | `getFeatureFlags`, `setFeatureFlag` |
| Plataforma | E-mail (`email`) | Remetente dos e-mails | `getEmailProviderConfig`, `setEmailProviderConfig` |
| Órgãos e pessoas | Órgãos (`orgs`) | Lista com busca e filtros (todos, suspensos, com Processo Eletrônico, sem registros); ficha do órgão em `&orgao=<id>` com membros, volumes por módulo, páginas ligadas, contato e atividade recente; suspender, reativar, trocar o criador e excluir | `getOrgsReport`, `platformOrg` (`ficha`, `suspender`, `reativar`, `trocarCriador`), `deleteOrganization` |
| Órgãos e pessoas | Usuários (`users`) | Só pessoas do SIGO (vínculo, perfil com `platform_name` ou super-admin), com busca e filtros (bloqueadas, sem órgão, sem acesso há 90 dias, super-admins); ficha em `&pessoa=<uid>` com órgãos e papéis, conta (provedor, e-mail confirmado, duas etapas, último acesso), termos e atividade; bloquear e desbloquear no SIGO | `platformUser` (`listar`, `ficha`, `bloquear`, `desbloquear`) |
| Órgãos e pessoas | Administradores da plataforma (`admins`) | Concede/revoga super-admin | `grantPlatformAdmin`, `revokePlatformAdmin`, `listPlatformAdmins` |
| Módulos | Processo Eletrônico (`secretaria`) | Órgãos com PE e suspensão | `secretariaPlataforma` |
| Módulos | Laboratório (`laboratorio`) | Chave geral, nome do módulo e do acervo, órgãos autorizados, piloto/definitivo, pausa de emergência; IA da plataforma (chaves, modelos liberados, órgãos autorizados a usar a chave da plataforma com orçamento) | `platformLaboratorio` (`obter`, `salvar`, `emergencia`), `platformLaboratorioIA` |
| Operação e diagnóstico | Ocorrências (`ocorrencias`) | Fatos que pedem atenção (custo, rotina que falhou, acesso negado ao painel, ações sensíveis de super-admin) com gravidade, contagem, escalonamento por repetição e aviso no sino e por e-mail para alta e crítica; *Estou vendo*, *Resolvida* com nota e aviso de teste. Ver [OCORRENCIAS.md](./OCORRENCIAS.md) | `platformOcorrencias` (`listar`, `testar`, `reconhecer`, `resolver`) |
| Operação e diagnóstico | Central de segurança (`seguranca`) | Checklist com pontuação de 0 a 100 (quantos super-admins, inativos há 90 dias, e-mail confirmado, código por e-mail no login, acesso por e-mail fixo, cópia diária, PITR e proteção contra exclusão lidos da API do Firestore, termos publicados, e dois itens de console que a administração confirma: App Check e chave de API restrita); revisão de quem administra (último login, código por e-mail, e-mail confirmado, acessos retirados); auditoria só das ações de super-admin, com filtro por ação e período e exportação em CSV | `platformSecurity` (`painel`, `confirmar`, `auditoria`) |
| Operação e diagnóstico | Avisos e manutenção (`avisos`) | Aviso para todos (tom, título, texto, link, período, dispensável, prévia; aparece no topo das telas e na tela de entrada) e modo manutenção (mensagem e previsão; só super-admin usa o sistema) | `platformAvisos` (`publicarAviso`, `encerrarAviso`, `ligarManutencao`, `desligarManutencao`) |
| Operação e diagnóstico | Movimentações (`activity`) | Feed do `auditLogs` | `getActivityFeed` |
| Operação e diagnóstico | Diagnóstico e saúde (`health`) | Banco (com tempo de resposta), chave de e-mail, faturamento, atividade, versão no ar (commit do site e revisão das Functions), espaço dos arquivos (Cloud Monitoring), as 6 rotinas agendadas com última execução, duração, falha, atraso e as 10 últimas execuções (`platformRoutines`, gravado por `comRegistro` em `shared/rotinas.ts`), erros reais das Functions do SIGO nas últimas 24 h (Cloud Logging, agrupados por função), quantos erros de tela estão abertos nas Ocorrências e a rapidez de cada página por aparelho nos últimos 7 dias (`platformDesempenho`, medido no navegador pelo `web-vitals` e gravado por `telaRegistro`). Fontes do Google Cloud que não respondem aparecem como "não disponível" | `platformDiagnostico`, `telaRegistro` (`erro`, `desempenho`) |
| Operação e diagnóstico | Cotas e limites (`quotas`) | Cotas que o servidor confere (`shared/cotas.ts`): órgãos criados por pessoa (`createOrganization`; super-admin sem limite), membros ativos por órgão (`joinOrganization`) e linhas por importação (registros personalizados, Panorama e Jurimetria, sem passar do teto técnico de cada um), com o maior uso atual de cada uma | `getPlatformQuotas`, `setPlatformQuota` |
| Dados e custos | Cópias e exportação (`copias`) | Cópia diária do banco (liga por botão, retenção 7, 14 ou 30 dias; sem permissão, passo a passo do console), proteção contra exclusão do banco (botão), situação do PITR, lista das cópias guardadas, guia de restauração (sempre em banco novo), exportação de um órgão em .json (todas as coleções com `organization_id`, incluindo o Processo Eletrônico e a auditoria, com as subcoleções de cada registro; sem os arquivos) e da configuração da plataforma. Nada apaga dado; cada ação entra na auditoria | `platformDados` (`copias`, `ligarCopiaDiaria`, `ligarProtecao`, `exportarOrgao`, `exportarPlataforma`) |
| Dados e custos | Armazenamento (`footprint`) | Documentos e espaço por coleção | `getStorageFootprint` |
| Dados e custos | Ferramentas de dados (`datatools`) | Integridade e recálculo de contadores, backfill de histórico | `runIntegrityAudit`, `recalcOrgStats`, `backfillHistory` |
| Dados e custos | Custos e uso (`costs`) | Leituras, gravações e exclusões do banco por dia nos últimos 30 dias contra a cota gratuita diária (Cloud Monitoring; o banco é compartilhado com outros apps do projeto), chamadas às funções do SIGO por dia, ações de cada órgão em 30 dias (auditoria) com parte do uso, leituras e custo estimados por órgão (`repartirPorOrgao`), resumo de 24 h, 7 e 30 dias e custo do banco em 30 dias (real do faturamento ou estimado acima da franquia por `resumirUso`, preços e dólar editáveis via `platformUso` `salvarPrecos`), motivo real quando o Cloud Monitoring não responde (`bancoErro`, `funcoesErro`), limite próprio de uso e o custo em reais do faturamento (BigQuery), com passo a passo de orçamento no Google Cloud. O sensor `verificarUsoDiario` roda a cada hora sobre as últimas 24 h e abre ocorrências por degrau (franquia, 5×, 20×) | `platformUso` (`painel`, `salvarAlerta`), `verificarUsoDiario`, `getCostReport` |

Desde 17/11/2026 as flags `admin_wave_2` e `admin_wave_3` não escondem mais
nenhuma seção: todas aparecem sempre para o super-admin.

---

## 9. Feature flags

Catálogo em `src/constants/featureFlags.js`; valores em
`platformConfig/featureFlags` (lidos em tempo real por
`src/lib/FeatureFlagsContext.jsx`). As regras só deixam ler as flags com login, então
a leitura começa (e recomeça) quando a conta entra ou troca; sem login valem os
padrões. Enquanto as flags carregam, a página do órgão não desvia de uma aba de
módulo opcional (um link para a Jurimetria não cai mais em Informações Gerais).

- **Integradas** (todas as que não estão em `OPTIONAL_FLAG_KEYS`): ligadas por
  padrão e fora da tela de administração. Um `false` explícito gravado no
  Firestore ainda as desliga, como válvula de emergência.
- **Opcionais** (desligadas por padrão, ligadas pelo super-admin):
  `global_search`, `assessor_goals`, `two_factor_auth`, `onboarding_tour`,
  `jurimetria_enabled`, `panorama_enabled`, `automacoes_tribunal_enabled`
  (fechamento do mês pelo eproc logado; ver `AUTOMACOES_TRIBUNAL.md`).

As flags são globais (valem para todos os órgãos). A ativação por órgão é
feita pelo `moduleConfig`.
