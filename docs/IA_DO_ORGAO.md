# IA do órgão

Desde 11/12/2026 a inteligência artificial do órgão é um serviço comum, separado do Laboratório. Ela serve ao
Laboratório (acervo, assistente, ações) e a módulos que não dependem dele, como a sugestão por IA do fechamento do
mês da Jurimetria ([AUTOMACOES_TRIBUNAL.md](AUTOMACOES_TRIBUNAL.md)).

Etapas 3 e 4 do plano "Configurações unificadas no Painel Administrativo": a separação no servidor e a tela
própria, **Painel Administrativo › Inteligência artificial**.

## Tela (`src/components/organization/admin/InteligenciaArtificial.jsx`)

- Seção `ia` do Painel (grupo *Inteligência artificial*, `src/lib/adminSections.js`), visível com a flag
  `laboratorio_enabled` para quem tem `configure_ia` ou `configure_laboratorio`.
- No alto, o cartão **IA do órgão**: situação (ligada, desligada, seguindo o Laboratório, indisponível na plataforma),
  *Ligar* com o termo (aceite na versão atual) e *Desligar*, pela function `orgIA`.
- Abaixo, as abas **Provedores e chaves, Modelos, Orçamento, Uso** (`ABAS_IA` em `src/lib/labConfigGrupos.js`),
  com a aba no endereço (`?secao=ia&aba=`). Saíram da configuração do Laboratório, que perdeu o grupo *IA e custos*
  e ganhou um cartão que leva para cá. Link antigo (`?secao=laboratorio&aba=provedores`) é redirecionado com a mesma aba.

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
- **Ligar o Assistente ou o Acervo** (`laboratorioConfig`, `submodulos`, 11/12/2026): recusado com a IA do órgão desligada; o
  Laboratório liga junto, com o aceite da IA (`docs/LABORATORIO.md` 6.87). A ação antiga `ligar` também é recusada quando a IA foi desligada de propósito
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
`src/constants/orgPermissions.js` e `functions-v2/src/shared/permissions.ts`. Vale para `orgIA` e para
`laboratorioIA` (`PERMISSOES_IA` em `functions-v2/src/shared/laboratorio.ts`); `configure_laboratorio` continua valendo.

## Limites

- A disponibilidade na plataforma continua sendo a flag e a autorização do Laboratório (decisão: sem flag nova).
- Desligar o Laboratório não desliga uma IA ligada de propósito (`ia.ativo: true`); desligar a IA para tudo.
- Testes de ponta a ponta: seção 5 de `scripts/e2e-fechamento-ia.mjs`; abas `config-ia-*` em
  `scripts/e2e-usabilidade-laboratorio.mjs`.
