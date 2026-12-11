# Fluxo Recursal

Painel (kanban) e planilha dos casos recursais de um órgão. Disponível para
qualquer órgão, desligado por padrão, configurado pelo responsável do órgão.

## Ideia central

**Cada caso é um processo eletrônico** (`secProcessos`) de um tipo de processo
escolhido pelo órgão. O rito do tipo (Processo Eletrônico) define as etapas, as
ações, quem conclui cada fase e para onde o caso pode ir. Por isso, mesmo quem
não usa as telas do Processo Eletrônico tem:

- **timeline**: toda movimentação (arrastar no painel, ação marcada, dado
  alterado, documento) vira evento nos autos, pelo mesmo motor do PE;
- **documentos e minutas**: redigir, anexar, aprovar e assinar, como no PE
  (o responsável do órgão liga ou desliga);
- **PDF dos autos**, inteiro ou em parte (`secretariaExportarPdf`).

Clicar num cartão do painel ou numa linha da planilha abre a **visualização rápida** na lateral
(`ResumoCaso`, o mesmo padrão das laterais de Consultas e Expedientes): número, tipo, situação,
prazo e urgência; fase, unidade, responsável, assunto, dados do tipo e partes; os documentos
juntados aos autos (cada um abre no leitor dos autos); e os últimos 8 eventos da timeline. Só leitura.
Ela lê com a mesma consulta da tela do caso (`secretariaProcesso` `obter`, mesmas permissões), que
fica no cache: o botão **Abrir o caso** mostra a própria tela do processo (`ProcessoView`, com o botão
de volta "Casos") já com os dados. Minutas não aparecem na lateral, só a contagem das da sua unidade.

## Onde fica

| Tela | Endereço | Componente |
|---|---|---|
| Fluxo Recursal, vista Quadro (uma entrada no menu, com Lista e Quadro no alto) | `Organization?id=…&tab=fluxo-recursal-painel` | `src/components/fluxoRecursal/PainelFluxo.jsx` |
| Fluxo Recursal, vista Lista (planilha) | `Organization?id=…&tab=fluxo-recursal` | `src/components/fluxoRecursal/PlanilhaFluxo.jsx` |
| Caso aberto | as duas acima com `&p=<id do processo>` | `ProcessoView` |
| Importar planilha | botão Importar | `ImportarCasos.jsx` |
| Configuração | Painel Administrativo, Módulos de trabalho, Fluxo Recursal (`secao=fluxo_recursal`) | `ConfigFluxoRecursal.jsx` |

A planilha usa o TanStack Table (`@tanstack/react-table` 9): clique no título ordena (crescente,
decrescente, sem ordem; vazio sempre no fim; Shift + clique soma outra coluna à ordem, com o
número da prioridade no título); **Colunas** mostra, esconde e muda a posição das colunas (setas;
a troca pula as escondidas; o Número fica sempre primeiro) e tem **Restaurar o padrão**; a borda
do título alarga ou estreita a coluna (arrastar, setas do teclado no separador, duplo clique volta
à largura inicial). O Número fica preso à esquerda ao rolar para o lado. Colunas escondidas ficam
em `localStorage` `fr-planilha-colunas-<órgão>`; ordem e larguras em `fr-planilha-layout-<órgão>`
(`src/lib/planilhaLayout.js`). Excel e PDF saem com as colunas visíveis, na ordem e na
ordenação da tela. Linhas aparecem de 100 em 100 ("Mostrar mais").

Gestor de unidade e administração marcam vários casos na planilha (caixa por linha e
no cabeçalho) ou no painel (caixa no cartão e no cabeçalho da coluna) e aplicam o mesmo
ato a todos: atribuir, remeter, avançar (quando o rito tem um caminho só), sobrestar,
arquivar, reativar ou marcar a urgência. As regras são as do ato feito caso a caso; ver
"Ações em bloco" em [PROCESSO_ELETRONICO.md](PROCESSO_ELETRONICO.md).

As duas abas aparecem só com o Processo Eletrônico ligado
(`secretariaConfig.enabled`) **e** `fluxoRecursal.ativo` (`fluxoRecursalLigado` em
`src/lib/organizationModules.js`), na ordem de Páginas e módulos.

### Ligar num órgão

O módulo está em **Painel Administrativo, Páginas e módulos** de todo órgão,
desligado. Ligar ali (ou no botão "Ligar com o rito da biblioteca" da
configuração do módulo) chama `ligarFluxoRecursal` (`src/lib/fluxoRecursalLigar.js`):

1. se o Processo Eletrônico estiver desligado, liga só o motor (`ativar` com `so_motor`),
   com a página dele escondida: os casos andam só pelo painel;
2. se o órgão já tinha configuração com tipos válidos, só a religa;
3. senão, implanta o modelo `fluxo-recursal-mprs` da biblioteca (unidades casadas
   pelo nome, rito e tipo "Caso recursal"), a menos que o tipo já exista, e salva a
   configuração inicial (só pelo painel, documentos ligados).

Desligar só esconde as abas: tipo, rito, casos e configuração ficam. Tudo passa
pelo servidor (`secretariaConfig`), que exige o criador do órgão ou a permissão
"Configurar Processo Eletrônico". `moduleConfig.fluxo_recursal` guarda só a ordem.
As pessoas precisam ser lotadas nas unidades do rito para agir nos casos.

### Processo Eletrônico e Fluxo Recursal juntos ou separados (dez/2026)

Duas coisas diferentes: o **motor** do Processo Eletrônico (`secretariaConfig.enabled`, onde moram
rito, unidades e processos) e a **página** dele na navegação (`moduleConfig.processo_eletronico.enabled`;
ausente = visível). Os casos do Fluxo Recursal são processos eletrônicos, então o motor fica ligado
enquanto o módulo estiver; a página é escolha do admin em Páginas e módulos (interruptor "Processo
Eletrônico"). `paginaPEVisivel` (servidor em `shared/fluxoRecursal.ts`, tela em
`organizationModules.js`) junta as duas condições.

| Situação | Página do PE | Por onde os casos andam |
|---|---|---|
| Só o Fluxo Recursal | escondida (padrão ao ligar o Fluxo num órgão sem PE) | só pelo painel e pela planilha |
| Os dois | visível | o admin escolhe no Fluxo Recursal: só pelo painel ou também nas listas do PE |
| Só o Processo Eletrônico | visível | não há Fluxo Recursal; outros processos eletrônicos andam pela página |

As trocas são automáticas e feitas no servidor:

- Escolher "Também no Processo Eletrônico" e salvar com a página escondida mostra a página
  (`salvarFluxoRecursal` grava `moduleConfig.processo_eletronico.enabled = true` e devolve
  `pagina_pe_ligada`). Os casos entram nas listas na hora, porque o filtro (`ocultoNasListasDoPE`)
  é calculado a cada leitura.
- Esconder a página leva o Fluxo ao modo "só pelo painel" (`updateOrganization` grava
  `fluxoRecursal.modo = 'painel'`), e `configDe` já trata o modo assim enquanto a página estiver
  escondida.
- Desligar o motor (`ativar` com `enabled: false`) é recusado enquanto o Fluxo Recursal estiver ligado.
  Em Páginas e módulos, esconder a página sem o Fluxo desliga o motor (nada é apagado); mostrar a
  página religa. Ligar o PE (`ativar`) mostra a página, salvo com `so_motor`.
- Com a página escondida, `/ProcessoEletronico` mostra um aviso com o caminho para o Fluxo Recursal
  (e, para o admin, Páginas e módulos), sem as listas. Link direto para um processo ou sessão (avisos
  por e-mail) continua abrindo, e voltar leva aos casos do Fluxo Recursal. A busca (Ctrl+K) só oferece
  a página quando visível.

## Configuração (`organizations/{id}.fluxoRecursal`)

Gravada só pela Cloud Function `secretariaConfig`, ação `salvarFluxoRecursal`
(as regras do Firestore não deixam o cliente escrever no órgão). Quem pode:
criador do órgão ou quem tem a permissão `configure_secretaria`. O servidor
saneia tudo (`functions-v2/src/shared/fluxoRecursal.ts`, `sanitizeConfig`):

| Campo | O que é |
|---|---|
| `ativo` | liga as abas. Ligar exige PE ativo, ao menos um tipo e uma coluna |
| `modo` | `painel` (só pelo painel: os casos não aparecem nas listas do PE) ou `processo_eletronico` (também nas listas do PE) |
| `tipos[]` | até 5 tipos de processo do órgão; os processos desses tipos são os casos |
| `colunas[]` | até 20: `{ id, nome, cor, fases[] }`. Cada fase do rito fica numa coluna só; fase sem coluna aparece em "Sem coluna" |
| `documentos` | liga ou desliga documentos e minutas nos casos |
| `cartao` | `campos[]` (até 4 dados do tipo mostrados no cartão) e `prazo` (campo de data que é o prazo do caso; vazio = próximo prazo do rito) |
| `etiquetas[]` | até 12: `{ campo, valor, rotulo, cor }`; selo quando o dado do caso tem o valor |
| `prazo_cores` | `vencido` e até 4 `faixas` `{ dias, cor }` |
| `alertas.dias` | até 5 antecedências (dias) do aviso de prazo |

Cartão, etiquetas e prazo só aceitam campos que os tipos escolhidos têm; o
prazo, só campo de data. Toda gravação entra na auditoria
(`FLUXO_RECURSAL_CONFIG`).

### Cores

Todas as cores são do órgão (seletor de cor em cada coluna, etiqueta e faixa).
As sugestões seguem o padrão da plataforma (`docs/DESIGN_SYSTEM_V2.md`): navy
`#33495C`, cinza `#64748B` e a paleta de status. A tela deriva da cor escolhida
o cabeçalho, a borda, o texto e o fundo da coluna, nos temas claro e escuro, no
mesmo desenho do Painel de Consultas (`temaDaColuna` em `src/lib/fluxoRecursal.js`,
com `mixHex`); etiquetas e prazo usam `badgeTheme` (contraste garantido).

## Servidor

| Onde | O que faz |
|---|---|
| `secretariaProcesso` `listarFluxo` | casos dos tipos do módulo que a pessoa pode ver, com `coluna`, `campos`, `destinos` (fases para onde o rito deixa ir agora, só em tramitação e não suspenso) e `pode_agir` |
| `secretariaProcesso` `listar` (as duas variantes) | no modo `painel`, deixa de fora os casos do módulo (`ocultoNasListasDoPE`) |
| `secretariaProcesso` `obter` | devolve `documentos_desligados` |
| `secretariaDocumento` `criarMinuta` / `upload` | recusa (`failed-precondition`) quando documentos estão desligados para o caso |
| `secretariaAlertaPrazos` (todo dia, 7h) | `alertarPrazosDoFluxo`: avisa o responsável pelo caso (sem responsável, a equipe da unidade) quando o prazo do cartão chega a um dos dias configurados ou vence hoje. Sino e e-mail, conforme a preferência de cada pessoa |

Arrastar um cartão chama `avancarFase` com a fase de destino: o servidor confere
tudo (ações obrigatórias, condição da saída, quem pode concluir). Se a saída
contraria a condição do rito, a janela pede o motivo; se falta algo, mostra a
mensagem e oferece abrir o caso. Só dá para soltar em coluna que tenha uma fase
de destino válida (as outras ficam apagadas durante o arraste).

## Modelo da biblioteca

`src/lib/modelos/recursal.js`, id `fluxo-recursal-mprs` (âmbito MPRS): 12 fases,
unidades Secretaria, Promotores de Justiça, Assessoria e Coordenação, e o tipo
com os dados do caso (processo judicial, porta de entrada, data de envio, área,
posição do MP, órgão julgador, solicitação SGR, solicitante, intimação, réu
preso, peça, estado do prazo, prazo fatal, data de revisão e de interposição).
`COLUNAS_PADRAO` diz quais fases cada uma das 8 colunas iniciais reúne. Implanta-se
como qualquer modelo: Processo Eletrônico, Ritos, Começar pela biblioteca. Depois,
na configuração do Fluxo Recursal, escolher o tipo propõe as colunas, o cartão e
as etiquetas.

### Implantar num órgão que já tem membros

Pela tela (acima) ou pelo workflow **Implantar Fluxo Recursal**
(`.github/workflows/implantar-fluxo-recursal.yml`, só sob demanda), que roda
`scripts/implantar-fluxo-recursal.mjs` com a conta de serviço do deploy:

- `inspecionar` (padrão): só lê e mostra unidades, atribuições, tipos e ritos
  (contagens e nomes de unidades e atribuições; nenhum dado de pessoa).
- `aplicar`: liga o PE se estiver desligado; implanta o modelo como o criador do
  órgão, pelas mesmas Cloud Functions e pela mesma função de Páginas e módulos (unidades casadas pelo nome, pula se
  o tipo "Caso recursal" já existe); acrescenta lotações nas unidades do rito pela
  atribuição que cada membro já tem (secretaria, promotor, assessor,
  coordenação/procurador), com a atribuição que o rito usa; e liga o módulo (só
  pelo painel, documentos ligados). Nada é apagado nem trocado; rodar de novo não
  duplica. Testado em `scripts/e2e-implantar-fluxo-recursal.mjs` (emuladores).

## Importação

Excel, CSV ou ODS, até 500 linhas por vez. Cada linha vira um caso pelo
`autuar` do servidor (mesmas regras, número e timeline), na primeira etapa do
rito. A coluna de cada dado é sugerida pelo nome (igual, ou um contido no outro)
e pode ser trocada. Linha com o mesmo processo judicial (só os dígitos) e a mesma
data de envio de um caso existente, ou repetida no arquivo, fica de fora. CSV é
lido como UTF-8, ou Windows-1252 quando não for UTF-8 válido, e as datas
`dd/mm/aaaa` não viram data americana (`src/lib/spreadsheet.js`).

### Importar a base (várias abas)

Botão **Importar a base** (só administração do órgão), em `ImportarBase.jsx`, com a
parte pura em `src/lib/importarBase.js`:

- lê todas as abas do arquivo (`parseSpreadsheetSheets`); em cada aba marcada, diz a
  coluna do número do processo (sugerida pelo cabeçalho e pelos números longos), a da
  situação, a da "Fase no fluxo" (opcional, cabeçalho que começa com "Fase"), a do
  responsável e a de cada dado do tipo;
- junta as linhas num caso por processo (só os dígitos; número de 20 dígitos guardado
  como número no Excel já vem arredondado e não serve de chave). Vale a **data mais
  recente** ([IMPORTACAO_DE_DADOS.md](./IMPORTACAO_DE_DADOS.md)): as linhas de cada
  processo são lidas da data mais recente para a mais antiga (colunas dos campos de
  data e as que têm "data" no nome; sem data, na ordem das abas), e o primeiro valor
  de cada dado vale, inclusive situação, fase e responsável; **toda linha vira uma
  linha de histórico**, em ordem cronológica e com a data de cada uma;
- a coluna "Fase no fluxo", quando tem o nome de uma fase ou "Arquivar…", decide a fase
  do caso (`sugerirFase`); nos demais casos, cada situação vira uma fase do rito ou
  "Arquivar", a primeira situação com regra decide, e há uma regra para "sem situação".
  A situação de cada linha não é reescrita: vai ao histórico como está na planilha;
- **valores de lista não são trocados por nomes "parecidos"** (os nomes valem em outras
  ferramentas): o mesmo nome da lista, mudando só maiúscula, acento ou espaço
  (`opcaoIgual`), usa a opção existente; o resto entra na lista como está na planilha
  (`comoEsta`, só junta quebras de linha e espaços), e grafias do mesmo nome com espaço
  partido viram uma opção só, a mais frequente. "Usar todos exatamente como na planilha"
  inclui cada grafia como veio. Valor com mais de 80 caracteres não cabe numa opção e fica
  no histórico. Antes do primeiro lote, a tela chama `secretariaProcesso` `ampliarListas`,
  que acrescenta os valores novos às listas do tipo (só acrescenta; guarda a versão anterior
  do tipo; até 100 opções por lista; auditoria `FLUXO_RECURSAL_LISTAS_DA_BASE`);
- nomes viram membros ("DR. GUSTAVO" → Gustavo).
  Os nomes sem membro podem ser incluídos, num clique, como **membros provisórios**
  (ver abaixo), lotados na unidade dos casos e nas unidades das fases do rito, e já
  ficam escolhidos como responsáveis;
- envia em lotes de 100 a `secretariaProcesso` `importarLote`
  (`functions-v2/src/secretaria/importarFluxo.ts`): exige administração e um tipo do
  módulo; reserva os números num bloco; cria o processo direto na fase (arquivado sem
  fase vai à fase final), na unidade da fase quando ela tem uma; grava a autuação
  "importado da base anterior", o histórico (com o que não coube nos dados do tipo, como
  veio) e o arquivamento, encadeados como qualquer movimento; não dispara efeitos de
  fase, avisos nem prazos; `importacao_chave` impede repetir; auditoria
  `FLUXO_RECURSAL_IMPORTACAO`.

O painel e a planilha mostram os casos em tramitação ou sobrestados; os arquivados
aparecem na planilha com o botão **Arquivados** (`listarFluxo` com `arquivados: true`).
Testado em `scripts/e2e-importar-base.mjs`.

### Membros provisórios

Pessoa que consta só pelo nome, sem conta (`functions-v2/src/organizations/provisorios.ts`,
callable `membrosProvisorios`, só criador ou admin do órgão):

- fica em `userOrganizations/prov…_{orgId}` como qualquer membro, com `provisorio: true`,
  `role: 'member'` e sem e-mail; por isso vale para lotação e para ser responsável no PE
  (`estado.membros` a marca com `provisorio`). Não entra no sistema (não há conta) e não
  conta na cota de membros por órgão nem em `stats.members_count`;
- `criar`: até 200 nomes; quem já é membro ativo com o mesmo nome (sem acento e
  maiúsculas) não se repete; com `unidade_ids`, lota os novos nessas unidades;
- **Tornar definitivo** (Membros e convite): `email` anota o e-mail em `email_pendente`;
  se já há membro com conta e esse e-mail, liga na hora; senão, quando a pessoa (com e-mail confirmado: Google, ou e-mail e senha depois do link de confirmação) entrar
  pelo código de convite com esse e-mail (`joinOrganization`), liga sozinho. `efetivar`
  liga a um membro com conta escolhido;
- ligar passa para a conta as lotações (`secUnidades.lotacoes`/`membros_uids`), os
  processos de que o provisório é responsável (`secProcessos.responsavel_uid`) e a função,
  apaga o provisório e audita `EFETIVAR_PROVISORIO` (criação: `CRIAR_PROVISORIOS`).

Testado em `scripts/e2e-provisorios.mjs`.

## Limites conhecidos

- Casos importados entram na primeira etapa; quem já estava adiantado é levado
  pelo painel.
- O PE não guarda a data de entrada na fase; a planilha mostra "Na unidade desde"
  (`recebido_em`).
- Os avisos por e-mail dos casos apontam para `/ProcessoEletronico?p=`, que abre o caso mesmo com a
  página escondida.
- No modo `painel`, os casos ficam fora das listas do PE (Meu trabalho, Caixa,
  Todos), mas contam nos contadores e na busca de vínculos do PE, porque
  continuam sendo processos eletrônicos.
- Distribuição automática (prevenção, escala) não é automática: o rito orienta e
  a Secretaria designa.
- `listarFluxo` lê até o teto de processos por tipo da lista do PE (5000, por
  situação pedida) e avisa em `truncado`; com uma base grande arquivada, a planilha de
  arquivados mostra só parte e pede busca.
- Na importação da base, o responsável só vale se a pessoa está lotada na unidade do
  caso; o histórico guarda até 40 linhas por caso.
- Ao tornar definitivo, só lotações, responsável dos processos e função passam para a
  conta. Outros usos do provisório (composição de órgão colegiado, relator, autor de
  movimentos) continuam com o id provisório e o nome dele.

## Testes

- `scripts/carga-fluxo-recursal.mjs` (emuladores, sob demanda): importa milhares de casos e mede o
  servidor, o tamanho da resposta (e o peso de cada campo), o tempo para abrir o painel e a planilha,
  quantos elementos a tela desenha e o filtro (`TELA=1`, com o Vite nos emuladores). Os outros
  números deste item são dessa medição.

### Desempenho com milhares de casos (dez/2026)

Medido com 2.700 casos ativos nos emuladores (antes → agora): servidor 3,4 s → 1,0 s; resposta
5,8 MB → 1,75 MB; painel aberto em 7,4 s → 2,7 s (36 mil → 2,6 mil elementos); planilha 7,8 s →
2,0 s (92 mil → 3,9 mil elementos). O que mudou:

- **Leitura sem a cópia do rito.** Cada caso guarda as fases do rito (13 dos 15 KB). `listarFluxo`
  e `listar` leem só os campos usados (`select`, `CAMPOS_PAINEL` e `CAMPOS_RESUMO`) e tiram as
  fases do rito na versão do caso, lido uma vez por versão (`leitorDeFases`: `secRitos` ou
  `secRitos/…/versoes`). Se a fase atual não estiver nelas, o caso é lido inteiro (`comFases`).
- **Em partes.** Leitura de 300 em 300 (`LOTE_FLUXO`), guardando só o resumo; `secretariaProcesso`
  tem 512 MiB. Ler tudo de uma vez não coube em 192 MB.
- **Resposta enxuta.** O painel recebe só o que usa (número, assunto, situação, fase, coluna, unidade,
  responsável, dados do tipo, destinos, versão); o último andamento das listas do PE vai com 200
  caracteres (`MAX_DESCRICAO_LISTA`).
- **Tela.** Cada coluna do painel desenha 40 cartões e oferece "Mostrar mais"; a planilha desenha 100
  linhas, com "Mostrar mais" e "Mostrar todas". Busca, filtros, ordem, marcar e exportar valem para
  todos os casos.
- **Menos espera.** Os casos são pedidos junto com o estado do órgão, não depois; ficam 30 min no
  cache (voltar de um caso mostra a lista na hora e atualiza por trás). Parar o mouse ou focar num
  cartão, linha da planilha ou linha das listas do PE já lê os autos (`usePrefetchProcesso`), e o
  processo abre com os dados prontos.

- `functions-v2/test/fluxoRecursal.test.js`: saneamento, casos do módulo,
  listas do PE, documentos, coluna da fase, dias e alerta do prazo.
- `src/lib/fluxoRecursal.test.js`: colunas a partir do rito, configuração
  inicial, etiquetas, prazo e ordem.
- `scripts/e2e-em-bloco.mjs` (emuladores + tela): ações em bloco no servidor (quem
  pode, motivo exigido, atribuir, sobrestar, reativar, avançar com mais de um caminho,
  autos e auditoria) e na tela (planilha, urgência em dois casos, painel, lista do PE).
- `scripts/e2e-fluxo-recursal.mjs` (emuladores + tela): implantação do modelo,
  permissão, modos, página do PE escondida (modo volta a só pelo painel, motor protegido,
  página volta ao escolher o modo PE, aviso na página e volta aos casos), documentos desligados, coluna pelo rito, PDF, painel com
  arraste, planilha, visualização rápida (planilha e painel), importação, ficha do caso,
  configuração e celular.
