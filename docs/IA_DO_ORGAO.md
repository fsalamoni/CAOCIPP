# IA do órgão

Desde 11/12/2026 a inteligência artificial do órgão é um serviço comum, separado do Laboratório. Ela serve ao
Laboratório (acervo, assistente, ações) e a módulos que não dependem dele, como a sugestão por IA do fechamento do
mês da Jurimetria ([AUTOMACOES_TRIBUNAL.md](AUTOMACOES_TRIBUNAL.md)).

Esta é a etapa 3 do plano "Configurações unificadas no Painel Administrativo": a separação existe **no servidor**.
A tela própria (Painel Administrativo › Inteligência artificial) é a etapa 4; até lá, provedores, chaves, modelos e
orçamento seguem na configuração do Laboratório.

## Regra

`iaDoOrgao(org)` (`functions-v2/src/shared/laboratorio.ts`, teste `functions-v2/test/iaDoOrgao.test.js`):

| `organizations.ia.ativo` | IA do órgão |
|---|---|
| `true` | ligada, com ou sem Laboratório |
| `false` | desligada, inclusive para o Laboratório |
| ausente (órgãos de antes) | segue `organizations.laboratorio.ativo` |

Nada a migrar: órgão que nunca usou `orgIA` continua como era (Laboratório ligado = IA ligada).

## Portas no servidor (`functions-v2/src/laboratorio/motor.ts`)

- **`bloqueioIA`**: flag `laboratorio_enabled`, autorização e emergência da plataforma, órgão suspenso e a IA do
  órgão ligada. Toda chamada a provedor passa por ela (`executarIA`, `executarEmbedding`, lote), e também a
  configuração de provedores, chaves, modelos e orçamento (`laboratorioIA`, exceto `obter`, que só informa).
- **`bloqueioDoOrgao`**: `bloqueioIA` mais o Laboratório ligado. Usada pelas partes do Laboratório (acervo,
  assistente, fontes, pastas, automações, análise preliminar). Com o Laboratório desligado a mensagem continua
  "O Laboratório está desligado neste órgão."
- **Fechamento do mês** (`juris/fechamento.ts`, `iaDoFechamento`): a sugestão por IA vale com a IA do órgão ligada,
  sem exigir o Laboratório.
- **Ligar o Laboratório** (`laboratorioConfig`, `ligar`): recusado quando a IA foi desligada de propósito
  (`ia.ativo === false`): "Ligue antes a inteligência artificial do órgão".

## `orgIA` (`functions-v2/src/organizations/ia.ts`)

| Ação | Quem | O que faz |
|---|---|---|
| `estado` | membro com vínculo ativo | `ativo`, `segue_laboratorio`, `disponivel`/`motivo` (plataforma), `laboratorio_ativo`, `pode_configurar`, termo e aceite (o da IA ou, sem ele, o do Laboratório) |
| `ligar` | `configure_ia` ou `configure_laboratorio` (o criador tem todas) | exige a plataforma liberando e o aceite do termo na versão atual (`aceite_versao`); grava `ia.ativo`, `ia.aceite`; auditoria `IA_LIGADA` |
| `desligar` | idem | grava `ia.ativo: false` (vale mesmo com a plataforma bloqueando); auditoria `IA_DESLIGADA` |

O termo é o mesmo do Laboratório (`TERMO_VERSAO`, `TERMO_TEXTO`).

## Atribuição nova

`configure_ia` — "Configurar a inteligência artificial" (grupo *Inteligência artificial*), em
`src/constants/orgPermissions.js` e `functions-v2/src/shared/permissions.ts`. Por ora vale para `orgIA`;
`laboratorioIA` ainda exige `configure_laboratorio` (passa a aceitar `configure_ia` na etapa 4, com a tela).

## Limites

- Ainda sem tela: ligar ou desligar a IA separado do Laboratório só pela function `orgIA` até a etapa 4.
- A disponibilidade na plataforma continua sendo a flag e a autorização do Laboratório (decisão: sem flag nova).
- Desligar o Laboratório não desliga uma IA ligada de propósito (`ia.ativo: true`); desligar a IA para tudo.
- Teste de ponta a ponta: seção 5 de `scripts/e2e-fechamento-ia.mjs`.
