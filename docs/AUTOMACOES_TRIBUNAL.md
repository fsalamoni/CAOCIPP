# Automações de tribunal (eproc logado)

Automações que leem um sistema de tribunal **com o login da própria pessoa, no
computador dela**, e devolvem ao SIGO só campos e trechos curtos para
conferência. O servidor do SIGO nunca entra no sistema do tribunal e nunca
recebe senha.

Hoje há um módulo: **fechamento do mês dos júris** (Jurimetria, eproc TJRS).

## Estado atual (o que existe no código)

| Parte | Situação |
| --- | --- |
| Flag da plataforma `automacoes_tribunal_enabled` (padrão desligada) | Pronta |
| Configuração do órgão: Painel Administrativo → Jurimetria → **Fechamento do mês** | Pronta (só aparece com a flag ligada) |
| Fila no servidor (`jurisFechamento`) e retenção dos trechos (`tribunalRetencao`) | Pronta |
| Leitores do eproc e das peças (`functions-v2/src/shared/tribunal/`) | Prontos, testados com amostras sintéticas e ajustados (11/12/2026) a uma página real do eproc TJRS e às atas e à sentença de um júri real (os testes usam os mesmos formatos com nomes trocados) |
| Cartão “Fim do mês” na Jurimetria → Importação (iniciar, acompanhar, conferir com trecho, ajustar, mandar à prévia) | Pronto (`JurimetriaFechamento.jsx`) |
| Extensão do navegador “SIGO — leitor do eproc e do SIM” 1.1.2 (Edge/Chrome, `tools/extensao-eproc/`; desde a 1.1.0 também lê o SIM para a [Entrada do SIM](./ENTRADA_SIM.md)) | Pronta, testada com Chromium de verdade contra um eproc **sintético** (`scripts/e2e-extensao-eproc.mjs`); **não publicada** nas lojas (o pacote sai em `/laboratorio/sigo-eproc-extensao.zip`, com link no cartão “Fim do mês” no modo extensão e em Painel Administrativo › Computadores do órgão) |
| Leitura do eproc pelo Conector de PC (1.9.3, `tools/conector-pc/tribunal.mjs`) | Pronta, testada com Chromium de verdade contra um eproc **sintético** (`scripts/e2e-conector-eproc.mjs`) |
| Rotina de leitura de um júri, comum ao Conector e à extensão (`shared/tribunal/lerJuri.ts`) | Pronta |
| Sugestão por IA para campos “a conferir” (Painel Administrativo › Jurimetria › Fechamento do mês) | Pronta, testada no emulador com o provedor simulado (`scripts/e2e-fechamento-ia.mjs`); só sugere, quem confere decide |

Os seletores do eproc (`txtNumProcessoPesquisaRapida`, `tblEventos`,
`infraLinkDocumento`) são configuráveis na tela do órgão. Conferido numa página
real (salva pelo usuário em 11/12/2026): a tabela é `tblEventos`; a descrição do
evento fica na célula marcada `infraEventoDescricao` (a do usuário,
`infraEventoUsuario`, traz nome, cargo e vara escondidos e costuma ser mais longa,
por isso a coluna é escolhida pela marca e não pelo tamanho); a página mostra só
os 100 eventos mais recentes e o resto vem por POST do próprio eproc
(`urlPaginacao`, campo `pagina` de 1 a `totalPaginas`, resposta em
`tblEventosNovos`). Quando falta o Evento 1, a leitura pede a última página
assim (extensão 1.0.2+ e Conector 1.9.1+; versões anteriores seguem sem ela e
avisam que a matéria pode não ter sido lida). Não conferido ao vivo: o POST da
paginação a partir da extensão e do Conector, e o nome real da denúncia no
Evento 1.

## Como funciona

1. No cartão **Fim do mês: resultados dos júris** (Jurimetria → Importação), quem tem a Jurimetria escolhe o período e o modo (Conector de PC, com um dos seus computadores pareados, que a ação `computadores` lista, ou extensão).
   O período é a **data de início e de fim** (até 366 dias; desde 11/12/2026); o campo **Mês** só preenche as duas datas com o mês inteiro. O servidor recebe `inicio` e `fim` (AAAA-MM-DD; `mes` AAAA-MM ainda vale) e grava `inicio`, `fim` e `mes` (o do início) na execução; as leituras antigas, só com `mes`, valem como o mês inteiro. A lista mostra "12/2026" para o mês inteiro e "05/12/2026 a 09/12/2026" para outro período.
   O servidor (`criar`) monta a fila com os júris **Pendentes** do período que têm
   número CNJ (até 300), mais antigos primeiro. Não abre duas leituras com dias
   em comum ao mesmo tempo. A consulta dos júris do período usa o índice composto
   `juris (organization_id ASC, data_juri DESC)` (por isso o `orderBy` decrescente);
   o emulador não confere índices, então uma consulta nova com intervalo de datas
   precisa conferir o `firestore.indexes.json` (até 11/12/2026 faltava o `orderBy`
   e o `criar` dava INTERNAL 500 em produção).
2. O computador da pessoa pede um júri por vez (`proximo`, reserva de 5 min),
   pesquisa o processo pelo campo de pesquisa rápida, espera o número aparecer
   na página (evita ler a página anterior), lê a tabela de eventos e as peças e
   devolve a proposta (`receber`). Entre um processo e outro espera o intervalo
   configurado (3 a 120 s).
3. A leitura parte do evento **mais recente** “Sessão do Tribunal do Júri …”
   na data do júri (tolerância configurável) e só usa documentos juntados a
   partir dele; nunca a pronúncia.
4. Cada campo volta com valor, certeza (`certo`, `provavel`, `conferir`),
   trecho (até 400 caracteres) e fonte (evento/documento). O servidor valida
   tudo de novo (`sanitizeProposta`) e descarta o resto; resultado e tipo do
   crime fora das listas do órgão viram “a conferir”, com o trecho.
5. A pessoa confere e pode ajustar (`ajustar`, só valores das listas do órgão).
   A `previa` monta linhas para a **importação normal** da Jurimetria: campos
   “a conferir” sem ajuste ficam de fora, e campo não lido nunca apaga o que já
   está gravado. No cartão, “Conferir” mostra o trecho e a fonte de cada campo e
   aceita o ajuste (lista do órgão, “não usar” ou voltar ao lido); “Levar à
   prévia da importação” abre a prévia com a política *atualizar* e as linhas
   marcadas. Só a confirmação da importação grava nos júris, com histórico.

### Regras de leitura

| Campo | De onde |
| --- | --- |
| Realização | Complemento do evento da sessão (realizada, redesignada, cancelada, designada), traduzido pelo mapa do órgão |
| Promotor(a) | Item “Pregão” (4) da ata: “Promotor(a) de Justiça, Dr(a). NOME”, “Promotora de Justiça Dra. NOME” ou “Dr. NOME, Promotor de Justiça” (o cargo pode quebrar a linha); sem o item, o trecho depois de “compareceram”, e por fim a ata inteira (provável) |
| Pedido do MP | Item “Debates” da ata, até a fala da Defesa (“Finda a acusação, usou da palavra a Defesa”); “defesa da vítima” não corta |
| Dissolução | Item “Incidentes” da ata |
| Horário de término | A última frase explícita “encerrad…/terminad…/finalizad… às HH horas”; sem ela, o fecho “Sala da Sessão…, aos DD dias…, às HH horas”; por fim a cauda da ata antes das assinaturas eletrônicas (nunca a hora da assinatura) |
| Resultado | Sentença + pedido do MP: procedência, parcial (qualificadora/outros/MP), improcedência(-MP), desclassificação(-MP), dissolução. Um resultado geral por sessão, mesmo com vários réus (condenação e absolvição juntas = parcial). Sem o pedido do MP, fica “a conferir” |
| Atas | Pode haver mais de uma no evento (ATAJURI1, ATAJURI2: termo digitalizado); vale a primeira com texto |
| Documento aberto | O `acessar_documento` do eproc pode devolver o visualizador (barra, menus) com o documento num quadro: havendo quadro (iframe/embed/object, preferindo o que aponta para documento), vale, até dois níveis, o texto que mais parece peça processual (cabeçalho do Poder Judiciário, partes, jurados, assinatura), e no empate o de dentro. Se a ata lida não tem pregão, debates nem encerramento, o júri traz o aviso com o tamanho e o começo do texto lido |
| Sessão que não aconteceu | Redesignada, cancelada ou ainda designada: resultado, promotor e término aparecem como “não se aplica” e não contam como “a conferir” |
| Desclassificação pelos jurados | Quando a sentença (ou a sentença publicada dentro da ata) diz que os jurados desclassificaram, o resultado é a desclassificação, mesmo que o juiz depois condene pelo crime que sobrou |
| Sentença sem dispositivo | Se a sentença não traz o desfecho, ele é lido da ata (“publicou a sentença”), no máximo como provável, com aviso |
| Matéria | Denúncia: a do Evento 1 ou, se não houver, a primeira juntada em outro evento. Sem ela, o resumo da denúncia no relatório da sentença ou na ata (“ofereceu denúncia… incurso nas sanções…”) ou o título dos quesitos (“Primeira Série: FEMINICÍDIO”), como provável. O processo digitalizado (PROCJUDIC) do Evento 1 também serve. A matéria sai pelas expressões de cada matéria, na ordem configurada |

## Modo Conector de PC

Requisitos: Conector de PC ligado (Painel Administrativo › Computadores do
órgão; não depende do Laboratório nem de “Usar o assistente”), um computador
pareado em Perfil › Meus computadores com o conector **1.9.3** ou mais novo (os leitores vão dentro do conector; o cartão recusa versão anterior)
(Node.js 22+) e o Edge ou o Chrome instalado.

1. Ao iniciar a leitura com este computador, o `buscar` do conector passa a
   trazer a leitura em `tribunal`.
2. O conector abre o Edge/Chrome num perfil próprio (`navegador-eproc`, ao lado
   da configuração do conector), com a porta de controle só em `127.0.0.1`.
   A pessoa entra no eproc nessa janela; **enquanto o campo de pesquisa rápida
   não aparece, nada é reservado** e o conector avisa no registro.
3. Com o login feito, pede um júri (`tribunal_proximo`), pesquisa o número,
   espera um documento novo carregar (`performance.timeOrigin` diferente e
   `readyState` completo), confere que a página é do processo pedido e roda
   `lerJuri`. Documentos são baixados com a sessão da pessoa e só do mesmo
   endereço do eproc; página que só embrulha o documento (iframe/embed/object)
   é seguida uma vez; PDF sem texto passa pelo OCR do computador, se houver.
4. Entrega a proposta ou o motivo do erro (`tribunal_receber`) e espera o
   intervalo do órgão antes do próximo.

As ações `tribunal_*` do `laboratorioPC` valem só para a leitura criada pela
dona do computador e com este computador escolhido, e passam pelas mesmas
travas do Conector (parada de emergência, Conector ligado, pessoa no órgão com
a atribuição) e do fechamento (flag, Jurimetria, fechamento e modo PC ligados).

## Modo extensão do navegador

Requisitos: a extensão **SIGO — leitor do eproc** (1.0.0 ou mais nova) no Edge
ou no Chrome (116+), o eproc aberto numa aba desse navegador com o login feito
e a tela do SIGO aberta. A extensão não fala com o servidor do SIGO e não
guarda nada: quem conduz é a tela (`src/lib/extensaoEproc.js`), com o login
da pessoa no SIGO.

1. A tela conversa com a extensão por `window.postMessage`; a ponte da
   extensão (`ponte.js`) só roda nas páginas do SIGO
   (`sigo-caocipp.web.app`, `sigo-caocipp.firebaseapp.com`) e o fundo só
   aceita pedidos vindos delas. O navegador só põe a ponte nas páginas abertas
   depois de instalar; por isso, ao instalar ou atualizar (1.0.1+), o fundo
   injeta a ponte nas abas do SIGO já abertas (daí os hosts do SIGO em
   `host_permissions`, que não acrescentam aviso de permissão). A ponte avisa
   `pronta` ao carregar, uma ponte órfã (extensão recarregada) fica calada, e o
   cartão confere de novo ao abrir, ao receber `pronta` e quando a pessoa volta
   à aba. Antes, uma ponte órfã respondia “recarregue” antes da nova e o cartão
   dizia “não respondeu”.
2. Com a leitura do modo extensão em andamento e criada pela própria pessoa, o
   cartão pede a configuração (`proximo` com `sondar`, sem reservar) e
   confere com a extensão (`estado`) a permissão do endereço do eproc, a aba
   do eproc e o login (o campo de pesquisa rápida na página). Sem aba, a
   extensão abre o eproc uma vez por sessão do navegador. **Enquanto falta
   algo, nada é reservado**; o cartão mostra o motivo.
3. Com tudo pronto: `proximo` reserva um júri, a extensão o lê na aba da
   pessoa com a mesma `lerJuri` do Conector (pesquisa rápida, documento novo
   por `performance.timeOrigin` e `readyState`, conferência do número,
   documentos só do mesmo endereço do eproc com a sessão dela) e a tela entrega
   (`receber`). PDF vira texto num documento fora da tela da extensão, com o
   mesmo agrupamento de linhas do servidor e do Conector
   (`shared/pdfLinhas.ts`); **sem OCR**: PDF digitalizado fica sem texto.
4. Problema passageiro (login caiu, extensão sem resposta) não vira erro do
   júri: a reserva vence em 5 minutos e ele volta à fila. Cada júri tem 4
   minutos (limite do service worker). Uma aba do SIGO só conduz por vez
   (`navigator.locks`), e o cartão tem **Pausar**.

Permissões: `scripting`, `offscreen`, `storage` (só da sessão: o eproc
pedido e se já abriu a aba); hosts `eproc1g` e `eproc2g.tjrs.jus.br`; outro
eproc `*.jus.br` configurado no órgão é pedido à pessoa pelo ícone da
extensão (“Permitir este eproc”). Montagem: `node tools/extensao-eproc/build.mjs`
(também no `prebuild`/`predev`); detalhes, loja e TI em
`tools/extensao-eproc/README.md` e `CHROMEWEBSTORE.md`.

## Sugestão por IA (Painel Administrativo › Jurimetria › Fechamento do mês)

A leitura não usa IA. Opcionalmente, quem confere pode pedir à IA uma
sugestão para os campos que a leitura deixou “a conferir”.

- **Onde se configura:** Painel Administrativo › Jurimetria › aba **Fechamento
  do mês**, bloco **Sugestão por IA** (`JurimetriaFechamentoIA.jsx`, com o
  próprio botão Salvar). A aba só aparece com a flag
  `automacoes_tribunal_enabled`; mexe quem tem “Configurar jurimetria”,
  “Configurar a inteligência artificial” ou “Configurar o Laboratório”; não
  exige o Laboratório ligado. Grava `labConfig/{org}.tribunal_ia`
  (`laboratorioConfig`, ações `tribunal_ia` e `tribunal_ia_salvar`, auditadas
  como `LABORATORIO_TRIBUNAL_IA`). Até 11/12/2026 ficava no Laboratório
  (grupo Automações do tribunal); o link antigo
  (`?secao=laboratorio&aba=tribunal_jurimetria`) leva para a aba nova
  (`?secao=jurimetria&aba=fechamento`).
- **Regras da configuração** (`shared/tribunal/fechamentoIA.ts`,
  `configTribunalIA`): desligada por padrão; modelo principal e até 2 reservas,
  só do catálogo do órgão e de texto; ligar sem modelo é recusado; campos
  permitidos entre realização, resultado, promotor, término e matéria.
- **Pedido** (`jurisFechamento`, ação `sugerir`): só com a IA do órgão ([IA_DO_ORGAO.md](IA_DO_ORGAO.md); não exige o Laboratório)
  ligada e a sugestão ligada; só para júri já lido e com os trechos ainda
  guardados; só os campos “a conferir”, com trecho e sem ajuste da pessoa
  (`camposParaSugerir`). Vão só os trechos (até 1.200 caracteres por campo),
  as listas do órgão e os candidatos que a leitura achou.
- **Dados pessoais:** os nomes que vêm depois de um papel (promotor, réu,
  vítima, juiz, defensor, testemunha…) e os nomes já lidos são trocados por
  marcas ([NOME_1]) mesmo sem o reconhecimento de nomes da IA local
  (`nomesNosTrechos`); com ela no ar, os demais nomes também. CPF, CNPJ,
  e-mail e telefone saem pela regra de sempre. A chamada é marcada como
  **sensível** (vale a regra de residência do órgão), sai do orçamento em nome
  de quem pediu, com temperatura 0, e as reservas entram quando o principal
  falha de modo passageiro.
- **Resposta:** só valor válido para o campo (lista do órgão, término no
  formato 18h45, nome com letras) é guardado em `itens/{id}.sugestoes`, com
  motivo, modelo e data; o resto é descartado. Auditoria
  `JURIMETRIA_FECHAMENTO_SUGESTAO_IA` (campos, modelo e custo, sem texto).
- **Uso:** a sugestão aparece no campo da conferência com o botão **Usar**,
  que faz um ajuste comum. Nada vai à importação sem esse ajuste. A retenção
  apaga o motivo junto com os trechos; o valor sugerido fica.

## Configuração do órgão (`jurimetriaSettings.fechamento`)

Validada no servidor por `sanitizeFechamento`
(`functions-v2/src/shared/tribunal/fechamentoConfig.ts`); o cliente espelha os
padrões em `src/constants/jurimetria.js` (teste
`src/lib/jurimetriaFechamento.test.js` confere que são iguais).

| Chave | Padrão | Regra |
| --- | --- | --- |
| `ativo` | `false` | Liga no órgão |
| `modos.pc`, `modos.extensao` | `true` | Modos permitidos |
| `eprocUrl` | `https://eproc1g.tjrs.jus.br/eproc/` | Só https `.jus.br`, sem porta/usuário |
| `campoPesquisa`, `seletores.*` | ids do eproc | Só `[A-Za-z][A-Za-z0-9_-]` |
| `regras.eventoSessao` | `sessão do tribunal do júri` | Mínimo 5 letras |
| `regras.doc*` | `ATAJURI, ATA`, `SENT`, `DENUNCIA, DEN`, `PROCJUDIC` | Até 10 prefixos alfanuméricos |
| `regras.tipos` | F, CP, PP, CM, D, T | Só siglas do órgão; expressões curtas e sem quantificador aninhado (`padraoSeguro`) |
| `regras.tipoPadrao` | `FC` | Sigla do órgão ou vazio (fica a conferir) |
| `regras.toleranciaDias` | 5 | 0 a 30 |
| `realizacoes` | identidade | Valores da lista de Realização do órgão |
| `intervaloSegundos` | 8 | 3 a 120 |
| `retencaoDias` | 90 | 7 a 365 |

## Dados

- `tribunalExecucoes/{id}` e `tribunalExecucoes/{id}/itens/{juriId}`: só as
  Functions leem e escrevem (regras fechadas). Entram na exportação do órgão e
  são apagadas com ele.
- `tribunalRetencao` (todo dia, 03:45) apaga os trechos-fonte vencidos; os
  valores ficam. A execução apagada perde o campo `apagar_trechos_em` (desde
  08/12/2026): antes ela voltava sempre na consulta, que lê 40 por vez, e,
  passadas 40 apagadas, as novas nunca seriam alcançadas.

## Novo módulo

Um módulo novo entra em `AUTOMACOES_TRIBUNAL` (`fechamentoConfig.ts`) com o
módulo do SIGO que recebe o resultado, o sistema lido e os modos, e ganha o
seu leitor em `functions-v2/src/shared/tribunal/`. Os leitores são funções
puras (texto/HTML → campos), para serem empacotados iguais no Conector de PC e
na extensão.

## Testes

- `functions-v2/test/tribunalJuri.test.js` (leitores), `functions-v2/test/tribunalConfig.test.js` (configuração, proposta, linhas)
- `src/lib/jurimetriaFechamento.test.js` (padrões cliente = servidor)
- `scripts/e2e-fechamento-juris.mjs` (fila no emulador até a importação gravar)
- `scripts/e2e-fechamento-config-tela.mjs` (tela de configuração, PC e celular)
- `scripts/e2e-fechamento-juris-tela.mjs` (cartão: iniciar, conferir, ajustar, prévia; PC e celular)
- `functions-v2/test/tribunalLerJuri.test.js` (rotina de leitura com navegador de mentira)
- `scripts/e2e-conector-eproc.mjs` (Conector de PC de verdade, Chromium sem janela, eproc sintético)
- `src/lib/extensaoEproc.test.js` (condução da leitura pela tela: só reserva com login, problema passageiro não vira erro)
- `scripts/e2e-extensao-eproc.mjs` (extensão de verdade num Chromium sem janela, função de verdade no emulador, eproc sintético com PDF)
- `scripts/e2e-fechamento-juris-tela.mjs` também confere o cartão no modo extensão
- `functions-v2/test/tribunalIA.test.js` (configuração da IA, campos, pedido, nomes trocados, leitura da resposta)
- `scripts/e2e-fechamento-ia.mjs` (sugestão por IA no emulador: flag, atribuição, catálogo, reserva, pseudônimo, descarte)
- `scripts/e2e-fechamento-juris-tela.mjs` também confere "Sugerir com IA" na conferência e a aba do Laboratório (PC e celular)
