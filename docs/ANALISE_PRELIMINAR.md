# Análise preliminar do assistente (função reservada)

> **Função reservada.** Só existe nos órgãos a que o super-admin concedeu. Órgão sem concessão não vê telas,
> guias, Ajuda nem atribuições dela, e o servidor responde "não encontrado". No código o nome é neutro: **apoio**.

Ao cadastrar uma consulta, quem registra pode pedir ao assistente do Laboratório uma análise preliminar: as consultas
anteriores semelhantes (resumo e pontos pertinentes), os documentos do acervo que servem ao caso e uma minuta de parecer
preliminar no estilo do órgão. O resultado fica na consulta para quem tem atribuição continuar.

Plano completo (9 etapas, 03/12/2026): `/mnt/project-files/laboratorio/analise-preliminar-plano.md` (pasta do projeto).
Este documento descreve **o que existe hoje**.

| Etapa | Situação |
|---|---|
| 1. Fundamentos: concessão do super-admin, configuração do órgão, diagnóstico de prontidão | **no ar** |
| 2. Motor em passos (fila, retomada, tetos, estimativa) | a fazer |
| 3. Consultas semelhantes (busca híbrida e estruturada, cache de resumos) | a fazer |
| 4. Fidelidade e estilo (pareceres de estilo, guia, conferência de transcrição) | a fazer |
| 5. Tela do pedido (cadastro, ficha, aditivo) | a fazer |
| 6. Tela do resultado (ficha, Painel, sino, versões, levar ao editor) | a fazer |
| 7. Ensaio com consultas já respondidas e qualidade | a fazer |
| 8. Expedientes e Parcerias | a fazer |
| 9. Acabamento (passeio de usabilidade, Guia e Ajuda ocultos, RIPD) | a fazer |

---

## 1. Quem liga o quê

```
Super-admin (Administração da plataforma › Laboratório › Funções reservadas)
 └─ Análise preliminar do assistente: Conceder / Revogar por órgão, com motivo opcional
      Admin do órgão com "Configurar o Laboratório" (Painel Administrativo › Laboratório › Análise preliminar)
       └─ liga nas Consultas e configura (seção 3)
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

## 2. Matriz de acesso (etapa 1)

| Papel | O que vê e faz hoje |
|---|---|
| Super-admin | cartão *Funções reservadas* no painel do Laboratório da plataforma: lista de órgãos (concedidos primeiro, com aviso quando o Laboratório não está autorizado ou ligado), Conceder e Revogar |
| Admin do órgão concedido com *Configurar o Laboratório* | aba *Análise preliminar*: diagnóstico e configuração |
| Membro do órgão concedido sem essa atribuição | nada na tela; o servidor recusa com "Só quem tem a atribuição..." |
| Qualquer pessoa de órgão sem concessão (inclusive o criador) | nada; o servidor responde "não encontrado" |

## 3. Configuração do órgão

Painel Administrativo › Laboratório › *Análise preliminar* (`labConfig/{org}.apoio`, regras em
`functions-v2/src/shared/labApoio.ts`; auditado `ANALISE_PRELIMINAR_CONFIG`). Começa tudo desligado.

| Campo | O que é | Padrão |
|---|---|---|
| `modulos` | onde fica ligada. Nesta versão só **Consultas**; Expedientes e Parcerias aparecem "(em breve)" e o servidor não os liga | desligado |
| `quem_pede` | todos os membros, ou só as pessoas e unidades escolhidas (quem está lotado nelas). Lista vazia com a função ligada é recusada | todos |
| `quem_ve` | `grupo` (quem pediu, o responsável e a equipe dele, quem aprova a minuta, quem configura) ou `todos` os membros | grupo |
| `permitir_geral`, `permitir_web`, `base_padrao` | bases que quem pede pode escolher: só o acervo, acervo e conhecimento geral, acervo e web (conector web). A base padrão nunca é uma não permitida | geral permitido, web não; padrão só o acervo |
| `colecoes` | coleções do acervo onde procurar primeiro (até 10; o servidor confere que são do órgão) | nenhuma |
| `periodo_anos` | consultas anteriores dos últimos N anos (0 = todas; até 30) | 0 |
| `max_semelhantes` | consultas semelhantes na análise (3 a 20) | 10 |
| `estilo.guia` | guia de estilo do órgão (até 6.000 caracteres) | vazio |
| `estilo.docs`, `estilo.skill` | documentos de estilo (até 5, do acervo do órgão, nunca marcados *Não enviar à IA*) e skill de redação: gravados e conferidos no servidor; a escolha pela tela chega na etapa 4 | vazio |
| `profundidade` | padrão ou profunda | padrão |
| `teto_analise_brl` | teto por análise (R$ 0,20 a 50) | 3 |
| `teto_mes_brl` | teto do mês da função (R$ 1 a 10.000) | 100 |
| `aviso_pct` | avisar quem configura a partir deste % do teto do mês (50 a 100) | 80 |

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
| A função ligada nas Consultas | obrigatório | `labConfig.apoio.modulos.processes` |

## 4. Servidor

| Function | Ações |
|---|---|
| `platformLaboratorio` | `reservada` (`funcao: analise_preliminar`, `orgId`, `conceder`, `motivo`); `obter` passa a trazer `reservadas` e `apoio` por órgão |
| `laboratorioApoio` | `config_obter` (configuração, diagnóstico, membros sem e-mail, unidades, coleções, limites), `config_salvar`. Exigem vínculo ativo, concessão e *Configurar o Laboratório*; sem vínculo ou sem concessão: "não encontrado" |
| `laboratorioConfig` | `estado` traz `apoio: { modulos }` só no órgão concedido |

## 5. Arquivos e testes

- Regras puras: `functions-v2/src/shared/labApoio.ts` (`functions-v2/test/labApoio.test.js`).
- Servidor: `functions-v2/src/laboratorio/apoio.ts`, `functions-v2/src/platform/laboratorio.ts` (ação `reservada`),
  `functions-v2/src/laboratorio/config.ts` (bloco no `estado`).
- Telas: `src/components/laboratorio/ConfigApoio.jsx` (aba do órgão), `src/components/admin/LaboratorioReservadas.jsx`
  (cartão da plataforma), `src/components/laboratorio/ConfigLaboratorio.jsx` (aba condicional).
- E2E: `scripts/e2e-apoio.mjs` (sem concessão nada existe, conceder e revogar com auditoria, permissões, validações,
  revogar não apaga, telas no PC claro e escuro e no celular).
