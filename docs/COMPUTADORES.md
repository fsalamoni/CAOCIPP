# Computadores do órgão e Meus computadores

O **Conector de PC** é o programa que roda no computador da pessoa (`tools/conector-pc/`). Ele lê o eproc com o
login dela (fechamento do mês da Jurimetria, [AUTOMACOES_TRIBUNAL.md](AUTOMACOES_TRIBUNAL.md)), lê pastas da rede
para o acervo e roda scripts de PC do Laboratório ([LABORATORIO.md](LABORATORIO.md), seções 6.17, 6.46 e 6.48).

Desde 11/12/2026 ligar, parear e revogar computadores **não dependem do Laboratório**: a configuração fica no
Painel Administrativo e cada pessoa cuida dos próprios computadores no Perfil.

## Onde fica

| Tela | Quem vê | O que faz |
|---|---|---|
| *Painel Administrativo › Computadores e integrações › Computadores do órgão* (`src/components/organization/admin/ComputadoresOrgao.jsx`) | criador do órgão, `configure_integracoes` ou `configure_laboratorio`; só aparece com a flag `laboratorio_enabled` ou `automacoes_tribunal_enabled` | liga/desliga o Conector no órgão; lista todos os computadores pareados (pessoa, nome, situação, versão, último contato) e revoga qualquer um; mostra para que o Conector serve no órgão hoje e o que falta para cada uso; material de instalação para a TI (conector, proxy 407, extensão do eproc e do SIM); **Entrada do SIM** (liga e ajusta a leitura das Tarefas do SIM pela extensão ou pelo Conector de PC, ver [ENTRADA_SIM.md](./ENTRADA_SIM.md)); **parada de emergência** |
| *Perfil › Meus computadores* (`src/components/perfil/CartaoMeusComputadores.jsx`, `src/components/computadores/MeusComputadores.jsx`) | qualquer membro com vínculo ativo, quando uma das duas flags está ligada | escolhe o órgão (`?orgao=`), gera o código de pareamento e baixa o instalador, revoga os próprios computadores, aprova ou recusa passos pendentes, política por computador e Desfazer |
| *Assistente › Automações* (alto da aba) | quem vê a aba | atalho para *Perfil › Meus computadores* (a aba PC saiu; docs/LABORATORIO.md 6.88) |
| *Painel Administrativo › Computadores e integrações › Webhooks* | só o criador, flag `webhooks` | webhooks de saída (antes dentro de Auditoria e retenção) |

Link direto para o cartão: `/Profile?orgao=<id do órgão>#meus-computadores` (usado pela Jurimetria quando falta
computador ou o conector é antigo).

## Servidor

- **`orgComputadores`** (`functions-v2/src/organizations/computadores.ts`): exige login, vínculo ativo no órgão e uma
  das duas flags. Ação `estado` devolve `pode.configurar`, `pc_ligado`, `parado`, `emergencia` e `capacidades`. As
  demais ações vão a `acoesComputadores`.
- **`acoesComputadores`** (`functions-v2/src/laboratorio/automacoes.ts`): `emergencia`, `pc_config`, `pc_orgao`
  (exigem `configure_integracoes` ou `configure_laboratorio`; o criador tem todas); `pc_meus`, `pc_codigo`,
  `pc_revogar`, `pc_politica`, `pc_decidir`, `pc_desfazer` (a dona do computador; revogar o de outra pessoa exige quem
  configura). `pc_codigo` exige só o Conector ligado no órgão, não o Laboratório nem `laboratorio_usar`.
  `laboratorioAutomacoes` repassa as mesmas ações, para telas antigas.
- **Capacidades** (`functions-v2/src/shared/computadores.ts`, teste `functions-v2/test/computadores.test.js`):
  `eproc` (flag do tribunal; falta Jurimetria, fechamento ligado ou modo Conector de PC), `pastas` e `scripts` (flag
  do Laboratório; seguem o Laboratório, o Acervo e o Assistente do órgão).
- **`laboratorioPC`** (`functions-v2/src/laboratorio/conectorPC.ts`), chamado pelo conector: com emergência, Conector
  desligado ou pessoa fora do órgão, nada é entregue. A leitura do eproc segue com o Laboratório desligado; pastas do
  acervo e comandos de script só vão quando o Laboratório está ligado, sem bloqueio, e a pessoa tem `laboratorio_usar`.

## Dados

Sem coleção nova: `labConfig/{org}.automacao` (`pc_ligado`, `emergencia`), `labDispositivos` e `labPareamentos`
seguem com o mesmo nome e as mesmas regras (só Functions). Nada a migrar.

## Atribuição nova

`configure_integracoes` — "Configurar computadores e integrações" (grupo *Computadores e integrações*), em
`src/constants/orgPermissions.js` e `functions-v2/src/shared/permissions.ts`. Quem já tinha `configure_laboratorio`
continua configurando.

## Limites

- A parada de emergência é uma só para o órgão: para os computadores, as ações automáticas e os scripts.
- Pastas e scripts continuam sendo do Laboratório; sem ele, o Conector só lê o eproc.
- e2e: `scripts/e2e-laboratorio-automacoes.mjs` e `scripts/e2e-conector-eproc.mjs` exercitam pareamento e leitura.
