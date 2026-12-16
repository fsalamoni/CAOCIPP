# Entrada do SIM

Automação por script que traz os PGEAs das **Tarefas do SIM** (sistema do MPRS) para **Consultas** e
**Expedientes**. Feita para o CAOCIPP e ajustável por órgão (Painel Administrativo › Computadores e
integrações › Computadores do órgão, parte **Entrada do SIM**, junto do eproc e da extensão), com exportar e
importar para levar a outro órgão. O uso é no botão **Buscar no SIM** dos painéis de Consultas e de Expedientes.

Antes, a pessoa entrava no SIM, abria Tarefas, conferia no SIGO se cada PGEA já estava registrado, abria os
novos, lia o documento de entrada (em geral o "Registro", logo depois da capa) e cadastrava à mão. Agora o
botão **Buscar no SIM** faz a leitura e a conferência e propõe os campos; quem grava continua sendo a pessoa,
no formulário normal.

## Como funciona

1. **Quem usa** abre o Painel de Consultas ou o Painel de Expedientes e clica em **Buscar no SIM** (o botão
   só aparece com a entrada ligada no órgão).
2. **Ler o SIM pela**: a pessoa escolhe **Extensão deste navegador** (a tela confere a extensão **SIGO leitor**
   1.1.2 ou mais nova) ou **Conector de PC** (escolhe um dos computadores pareados dela; conector 1.10.1 ou mais
   novo). A escolha fica guardada no navegador (`localStorage`, `sigo.entradaSim.modo`); sem escolha, vale a
   extensão se ela respondeu, senão o Conector se há computador pareado. Os passos abaixo são iguais nos dois;
   o que muda é quem lê (ver "Pelo Conector de PC").
3. **Ler a lista do SIM**: a extensão (ou o conector) abre a página de Tarefas numa aba de fundo, com o login que a pessoa já
   fez no SIM nesse navegador, rola a lista até carregar toda (a lista fica num quadro dentro da página e
   carrega aos poucos) e devolve o texto. A lista só é dada por completa depois da **paciência com o SIM**
   (configuração, padrão 15 s) sem PGEA novo; se o tempo total acabar com a lista ainda crescendo, a tela avisa
   que pode faltar PGEA. Ao terminar, a tela diz quantas menções a PGEA leu. Sem extensão, **Colar a lista**
   aceita o texto copiado da página.
4. O servidor (`simEntrada`, ação `tarefas`) reconhece cada PGEA (número, descrição, tipo de tarefa, origem,
   grupo, escaninho, "Desde") e separa:
   - **Já no SIGO**: o número já existe em Consultas ou Expedientes (mesma comparação de `verificarNumeroPgea`);
   - **Fora da entrada**: grupo fora dos grupos escolhidos, ou escaninho da lista "fora" (ex.: Parcerias);
   - **Posto de lado**: alguém do órgão marcou que não vai virar registro (vale para todo o órgão);
   - **Novo**: o resto.
5. **Ler** (um) ou **Ler os novos** (todos, um por vez, com o intervalo do órgão e o botão Pausar): a extensão
   abre a página do PGEA e só a lê quando a tabela de eventos para de mudar (por um terço da paciência, mínimo
   3 s; até 2 minutos); o servidor (ação `plano`) diz quais documentos dos eventos baixar (pulando capa,
   encaminhamento e os nomes configurados, só do mesmo endereço do SIM); a extensão baixa cada um com a sessão
   da pessoa e tira o texto (HTML ou PDF com texto, até o limite de páginas); o servidor (ação `analisar`)
   monta a proposta. Página que veio **sem nenhum evento** é lida de novo uma vez; documento que falhou tem uma
   segunda tentativa. A proposta mostra o que foi lido: eventos da página e documentos lidos de quantos
   previstos (em destaque quando falta algo).
   - **Login**: só conta como "sem login" um campo de senha **visível**. A página do PGEA traz, escondido, o
     diálogo de login que o SIM só mostra quando a sessão vence; contá-lo fazia cada PGEA dizer que o login
     tinha caído (corrigido na extensão 1.1.2 e no conector 1.10.1).
   - **Sessão mantida**: com a janela aberta e parada, a tela faz a cada 4 minutos um pedido leve ao SIM
     (`sim_manter`) com a sessão da pessoa, para ela não vencer; se o login caiu, avisa. Fechada a janela, o
     SIGO não mexe mais na sessão.
6. A proposta mostra o tipo (consulta ou expediente) e cada campo com a **certeza** (certo, provável, a
   conferir) e o trecho de onde saiu. **Registrar como consulta** ou **como expediente** abre o formulário
   normal de Nova consulta ou Novo expediente já preenchido; a pessoa confere e salva. Nada é gravado antes.
7. Opcional: **Pedir sugestão à IA** (se o órgão ligar) e **Registrar com a sugestão da IA**.
8. Se a extensão não conseguir ler um documento, **Colar texto do documento** analisa o texto copiado do
   visualizador do SIM.

## Pelo Conector de PC

A tela não fala com o computador: cada leitura (lista, página do PGEA, documento) vira um pedido na coleção
`simPedidosPC` (ação `pc_pedir` de `simEntrada`: confere que o computador é da própria pessoa, está ativo e é
do órgão, e que os endereços são do SIM configurado). O conector pega os pedidos na rodada (`buscar` de
`laboratorioPC` devolve `sim`), lê na **janela própria do navegador dele** (o mesmo Edge/Chrome com perfil
próprio do eproc; na primeira vez a pessoa entra no SIM nessa janela) e devolve o texto (`sim_resposta`,
guardado com gzip). Enquanto a tela pede, o conector confere a fila a cada 1,5 s (`sim_pendentes`). A tela busca
a resposta (`pc_resposta`) e o pedido é **apagado na entrega**; pedido não buscado vence em 10 minutos e é
apagado no próximo pedido da pessoa. A mesma leitura da extensão (quadro da lista, rolagem, charset); PDF sem
texto passa pelo OCR do computador, quando ele tem. As travas do Conector valem (parada de emergência,
Conector desligado no órgão, pessoa fora do órgão). Código: `tools/conector-pc/sim.mjs`,
`functions-v2/src/registros/simPC.ts`.

## O que a proposta preenche e de onde vem

| Campo | Consulta | Expediente | Fonte e certeza |
|---|---|---|---|
| Número do PGEA | sim | sim | Lista de Tarefas (certo) |
| Tipo | | | Escaninho configurado (certo); senão palavras na descrição da tarefa (peso 3) e no documento (peso 1): só a descrição decide = provável; empate, só o documento ou nada = a conferir |
| Consulente | sim | | Sujeito "Requerente" da página do PGEA (certo); "Requerente:" ou "Solicitante:" no documento (certo); origem da tarefa (provável) |
| Local dos fatos | sim | | Município do RS citado junto de município, prefeitura, câmara ou promotoria de justiça (provável); nome mais longo vence ("Santa Cruz do Sul", não "Santa Cruz"); "Rio Grande do Sul" não vira "Rio Grande" |
| Data de entrada | sim | sim | "Desde" da tarefa (provável); senão a data do evento configurado como entrada (ex.: Encaminhamento a Órgão Interno) (provável); senão o último evento (a conferir) |
| Matéria e submatéria | sim | | Regras de palavras do órgão, só com matérias que o órgão tem (ganha a que tem mais palavras; empate = a conferir) |
| Objeto | sim | sim | Descrição da tarefa e o parágrafo do pedido no documento |
| Sistema | | sim | Valor configurado (padrão "SIM") |

A matéria vem da lista do próprio órgão (`matterSettings.custom` ou a lista padrão de
`MatterCategorySelect.jsx`). A resposta da IA também só vale dentro dessas listas; o local só vale se for
município do RS.

## Configuração (Painel Administrativo › Computadores do órgão › Entrada do SIM)

Fica dentro de Computadores do órgão, junto do Conector e da extensão do eproc (a mesma extensão lê o SIM),
e abre com `configure_integracoes` ou `configure_laboratorio` (o criador sempre). A seção aparece com a flag
`laboratorio_enabled` ou `automacoes_tribunal_enabled`; o uso nos painéis não depende de flag:
Consultas e Expedientes são do núcleo. O servidor recusa o uso com a entrada desligada ou com Consultas e
Expedientes desligados no órgão.

| Ajuste | Padrão (CAOCIPP) |
|---|---|
| Liga/desliga | desligado |
| Página das Tarefas | `https://sistemas.mp.rs.gov.br/sim/tarefas/listaTarefas2.xhtml` |
| Página do procedimento (`{numero}`) | `https://sistemas.mp.rs.gov.br/sim-adm/procedimentos/procedimento.xhtml?procedimentoId={numero}` |
| Grupos do SIM | vazio = todos |
| Escaninhos de consulta / expediente / fora | `1. Consultas` / nenhum / `4. Parcerias` |
| Palavras de consulta e de expediente | parecer, consulta, orientação, dúvida, apoio técnico, apoio jurídico, minuta… / acompanhamento, ofício, convite, evento, reunião, relatório, para conhecimento, campanha… |
| Documentos a pular | Encaminhamento, Conversão em PGEA, Alteração de Classificação, Capa, Certidão, Despacho de distribuição |
| Documentos por PGEA / páginas por PDF | 3 (0 a 10) / 30 (1 a 300) |
| Caracteres analisados | 60.000 (5.000 a 200.000) |
| Segundos entre PGEAs | 3 (1 a 60) |
| Paciência com o SIM (segundos sem PGEA novo para a lista estar completa) | 15 (5 a 60) |
| Evento da entrada | Encaminhamento a Órgão Interno |
| Campo Sistema dos expedientes | SIM |
| Regras de matéria | submatérias da lista padrão com palavras típicas (licitações, agentes públicos, família…); regra de matéria que o órgão não tem é ignorada |
| IA | desligada; até 3 modelos do catálogo do órgão, na ordem (um é reserva do outro) |

Endereços só `https`; a extensão só baixa documentos do mesmo endereço da página do procedimento e com
`/download` no caminho. Tudo é validado no servidor (`configSim`), inclusive o que já está gravado.

**Exportar** baixa `entrada-sim.json` (`formato: sigo-entrada-sim`, `versao: 1`) sem o liga/desliga e sem a
IA. **Importar** aplica o arquivo (de qualquer órgão) sobre a configuração daqui, mantém o liga/desliga e a
IA deste órgão e já salva (`deArquivo`).

## Segurança e privacidade

- **Login do SIM**: nunca passa pelo SIGO. A pessoa entra no SIM no próprio navegador (ou na janela do
  Conector de PC); a extensão ou o conector usa essa sessão. Se o SIM pedir login, a aba vem para a frente e a
  leitura para.
- **O que vai ao servidor do SIGO**: o texto da lista, o HTML da página do PGEA e o texto dos documentos
  lidos, só para montar a proposta. O servidor **não grava** esse texto, exceto pelo Conector de PC: aí ele
  passa pela fila `simPedidosPC` (fechada ao cliente pelas regras) só até a tela buscar, e é apagado na
  entrega (ou em até 10 minutos, se a tela fechar antes). A tela guarda o lido só na memória, enquanto a
  janela está aberta.
- **O que é gravado**: a configuração (`organizations/{id}.simEntrada`), os PGEAs postos de lado
  (`simEntradaIgnorados`, só número, quem e quando; fechada ao cliente pelas regras) e o registro de
  auditoria (`SIM_ENTRADA_CONFIG`, `SIM_ENTRADA_IGNORAR`, `SIM_ENTRADA_IA`). O registro em si é o normal de
  Consultas e Expedientes.
- **Autorização**: toda ação confere vínculo ativo no órgão; configurar exige `configure_integracoes` ou
  `configure_laboratorio`; usar exige a entrada ligada e Consultas ou Expedientes ativos.
- **IA**: só se o órgão ligar aqui **e** a IA do órgão estiver ligada. O texto vai pseudonimizado (nomes
  trocados por marcas), como dado sensível, com temperatura 0; a resposta volta validada contra as listas e
  não grava nada (fica na barra de tarefas como "IA na entrada do SIM").
- **Extensão**: a ponte só roda nas páginas do SIGO; o host do SIM (`sistemas.mp.rs.gov.br`) vem no pacote;
  outro endereço `*.gov.br` ou `*.mp.br` configurado no órgão só funciona depois que a pessoa clica em
  "Permitir este endereço" no ícone. A extensão não fala com o servidor do SIGO: quem conduz é a tela.

## Código

| Parte | Arquivo |
|---|---|
| Leitores, classificação, proposta, configuração, exportar/importar (puro, testado) | `functions-v2/src/shared/simEntrada.ts`, `shared/municipiosRS.ts` |
| Function chamável `simEntrada` (ações `config`, `salvar_config`, `tarefas`, `plano`, `analisar`, `sugerir`, `ignorar`, e `computadores`, `pc_pedir`, `pc_resposta` do Conector) | `functions-v2/src/registros/simEntrada.ts`, fila do Conector em `registros/simPC.ts` |
| Conector de PC: mesma leitura na janela própria (pedidos da rodada `buscar`, `sim_pendentes`, `sim_resposta` em `laboratorioPC`) | `tools/conector-pc/sim.mjs` (janela em `NavegadorConector.abaEm`, `tribunal.mjs`) |
| Extensão: lista, página e documentos do SIM | `tools/extensao-eproc/sim.mjs` (pedidos `sim_estado`, `sim_lista`, `sim_pagina`, `sim_baixar`) |
| Condução pela tela | `src/lib/entradaSim.js` (`lerPgea`, `paraFormulario`, `pedirPeloConector`, `EXTENSAO_SIM_MINIMA`, `CONECTOR_SIM_MINIMO`) |
| Botão e janela "Buscar no SIM" | `src/components/organization/EntradaSim.jsx` (nos dois painéis) |
| Configuração | `src/components/organization/admin/ConfigEntradaSim.jsx`, dentro de `ComputadoresOrgao.jsx` (cartão "Leitura do SIM" em "Para que os computadores servem") |
| Formulários preenchidos | prop `inicial` em `CreateProcessDialog.jsx` e `CreateExpedienteDialog.jsx` |

Os leitores ficam **no servidor** (a extensão só busca texto): mudar a leitura do SIM não exige nova versão
da extensão (lição do eproc, em que os leitores iam dentro dela).

Testes: `functions-v2/test/simEntrada.test.js` (dados fictícios: lista, datas, classificação, proposta,
municípios, configuração e exportação, resposta da IA, página do procedimento com os mesmos `id` do SIM) e
`src/lib/entradaSim.test.js`. Pelo Conector, de ponta a ponta com Chromium de verdade e um SIM **sintético**
em https: `scripts/e2e-conector-sim.mjs` (sem login pede o login; com login lê lista no quadro, página e
documento em ISO-8859-1; recusa computador de outra pessoa e endereço fora do SIM). Dados reais de casos
**não** entram no repositório.

## Fatos da estrutura do SIM (conferidos em páginas salvas, dez/2026)

- Tarefas: `/sim/tarefas/listaTarefas2.xhtml` hospeda a lista num quadro `#vueLista`
  (`/lista-tarefas/`, que só abre com o token da página-mãe) e carrega aos poucos ao rolar. Cada tarefa:
  tipo ("Analisar procedimento"), "NNNNN.NNN.NNN/AAAA — descrição", origem, "Grupo: X", escaninho
  (opcional), situação e "Desde dd/mm/aa".
- PGEA: `/sim-adm/procedimentos/procedimento.xhtml?procedimentoId=…` (JSF/PrimeFaces). Eventos em
  `tabView:eventoTable:N:…` (data, descrição, movimento, ordem, link `…/sim-adm/download?docId=…&docNome=…`
  e nome do documento); só o primeiro documento de cada evento aparece no HTML. Sujeitos em
  `tabView:sujeitos:sujeitosTable:…` com o papel (ex.: Requerente). A aba Informações não é usada.
- O visualizador de documentos (mavendoc) abre por POST com token e não é lido; a extensão baixa pelo link
  de download.

## Limites conhecidos

- **Não conferido ao vivo daqui** (a sessão de desenvolvimento não tem login no SIM): rolagem da lista no
  quadro, tipo do arquivo baixado e detecção do login foram feitos a partir das páginas salvas e do uso
  relatado (16/12/2026: "perde a conexão rápido" e leituras desiguais, causados pelo login escondido e pela
  espera curta da lista). Testes com SIM sintético: `scripts/e2e-extensao-sim.mjs` e `scripts/e2e-conector-sim.mjs`.
- Só o primeiro documento de cada evento (os demais não aparecem no HTML da página).
- PDF digitalizado sem texto não é lido pela extensão (sem OCR); o Conector lê com OCR quando o computador
  tem. Sem isso, use "Colar texto do documento".
- Pelo Conector, cada leitura espera a rodada do conector (até 10 s) antes de começar.
- Pela extensão, a rolagem da lista para em 4 minutos (o navegador encerra um pedido da extensão com 5 minutos);
  o conector rola até 10 minutos. Se a lista ainda crescia, a tela avisa.
- Uma tarefa por número: se o PGEA aparece duas vezes na lista, vale o "Desde" mais antigo.
- A conferência de "Já no SIGO" lê o número de todos os registros do órgão a cada leitura da lista (como
  `verificarNumeroPgea`); se o órgão passar de dezenas de milhares de registros, gravar o número normalizado.
