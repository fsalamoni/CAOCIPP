# Laboratório

Acervo de documentos e assistente com inteligência artificial (IA) por órgão,
em **fase piloto**. O nome "Laboratório" (e o do submódulo "Acervo") é trocado
pelo super-admin a qualquer momento.

O módulo é entregue em etapas. Este documento descreve **o que existe hoje**.

| Etapa | Situação |
|---|---|
| 1. Fundamentos: chave geral, autorização por órgão, nome, liga/desliga com aceite, partes do módulo, atribuições, pausa de emergência | **no ar** |
| 2. Provedores, chaves, catálogos e orçamento obrigatório; registro e painel de uso; autorização de órgãos para a chave da plataforma | **no ar** |
| 3 em diante: acervo, IA no acervo, busca, assistente, ações e automações | ainda não existem |

**A regra que vale para todas as etapas:** nada usa IA sem provedor, chave,
modelo no catálogo e orçamento configurados; se não está configurado, não
existe. Nesta etapa a única chamada de IA que existe é o **teste de conexão**
dos provedores que não listam modelos (uma chamada de 1 token, pelo orçamento).
As demais partes (acervo, assistente) chamam a mesma porta (`executarIA`) quando chegarem.

---

## 1. Quem liga o quê

```
Super-admin (Administração da plataforma › Laboratório)
 ├─ Chave geral (flag laboratorio_enabled, a mesma de Funcionalidades)
 ├─ Nome do módulo e do acervo (platformConfig/branding.modulos.laboratorio)
 ├─ Quem pode ligar: só os órgãos marcados (padrão) ou todos
 ├─ Situação: piloto (padrão) ou definitivo
 └─ Pausa de emergência em todos os órgãos, com motivo
      Admin do órgão com "Configurar o Laboratório" (Painel Administrativo › Laboratório)
       ├─ Ligar (lendo e aceitando o termo) e desligar (não apaga nada)
       └─ Partes: Acervo, Assistente, Agente na tela (exige o Assistente)
```

- **Desligado por padrão em todo órgão**, inclusive os antigos sem `moduleConfig`
  (`organizations.laboratorio` ausente = desligado). Não entra em *Páginas e módulos*.
- A aba do órgão aparece com a chave geral ligada e `laboratorio.ativo`. Se a
  plataforma retirar a autorização ou pausar, a página continua e diz o motivo, e a
  function recusa ligar partes novas.
- O aceite grava versão do termo, nome, uid e data em `organizations.laboratorio.aceite`
  e o evento `LABORATORIO_LIGADO` na auditoria do órgão. Subir `TERMO_VERSAO`
  (`functions-v2/src/shared/laboratorio.ts`) exige aceite novo para religar.

## 2. Atribuições

| Chave | Rótulo | Hoje permite |
|---|---|---|
| `configure_laboratorio` | Configurar o Laboratório | ligar, desligar, aceitar o termo, partes do módulo; provedores, chaves, modelos, orçamento e uso de IA do órgão |
| `acervo_enviar` | Enviar ao acervo | (reservada para o acervo) |
| `acervo_curar` | Curar o acervo | (reservada para o acervo) |
| `laboratorio_usar` | Usar o assistente | (reservada para o assistente) |
| `laboratorio_scripts` | Criar scripts e automações | (reservada para automações) |

O criador tem todas. As quatro de uso não abrem o Painel Administrativo
(`USO_SEM_PAINEL` em `src/constants/orgPermissions.js`).

## 3. Telas

- **Página do Laboratório** (aba do órgão): nome do módulo, selo *Piloto*, as três
  partes com a situação de cada uma, e a lista de implantação (o que está feito e
  o que ainda não existe nesta versão). Botão *Configurar* para quem tem a atribuição.
- **Painel Administrativo › Laboratório**, em abas:
  - *Módulo*: ligado ou desligado, quem aceitou o termo e quando, interruptores das
    partes com o motivo quando apagados, atalho para Atribuições especiais.
  - *Provedores e chaves*, *Modelos*, *Orçamento* e *Uso* (seção 5). Aparecem com o
    módulo ligado.
- **Administração da plataforma › Laboratório**: chave geral, nomes, situação, órgãos
  autorizados a ligar (com busca e marca de "ligado no órgão"), **IA da plataforma**
  (chaves, modelos liberados, órgãos que usam a chave da plataforma) e pausa de
  emergência. O super-admin não vê acervo nem conversas, só a situação e o gasto de cada órgão.

## 4. Servidor e dados

| Function | Ações |
|---|---|
| `laboratorioConfig` | `estado`, `ligar` (`aceite_versao`), `desligar`, `submodulos` |
| `platformLaboratorio` | `obter`, `salvar`, `emergencia` (super-admin) |
| `laboratorioIA` | `obter`, `salvar_chave`, `remover_chave`, `testar`, `buscar_modelos`, `salvar_catalogo`, `salvar_orcamento`, `uso` (exige `configure_laboratorio`) |
| `platformLaboratorioIA` | `obter`, `salvar_chave`, `remover_chave`, `testar`, `buscar_modelos`, `salvar_catalogo`, `autorizar`, `revogar` (super-admin) |

| Onde | O quê | Quem lê |
|---|---|---|
| `organizations/{id}.laboratorio` | `ativo`, `acervo`, `assistente`, `agente_tela`, `aceite` | membros do órgão |
| `platformConfig/laboratorio` | `orgaos_modo`, `orgaos`, `situacao`, `emergencia` | só super-admin |
| `platformConfig/branding.modulos.laboratorio` | `nome`, `acervo` | público (como o resto da identidade) |
| `platformConfig/featureFlags.flags.laboratorio_enabled` | chave geral | autenticados |
| `labConfig/{orgId}` | provedores configurados (final da chave, endereço, quem, quando, ciência), catálogo, orçamento | só Functions |
| `labConfig/_plataforma` | provedores e catálogo da plataforma, autorizações de órgãos | só Functions |
| `labChaves/{dono}__{provedor}` | a chave cifrada (AES-256-GCM) | só Functions |
| `labCofre/mestra` | chave-mestra gerada quando `LAB_CHAVE_MESTRA` não existe | só Functions |
| `labUsoMensal/{orgId}_{AAAA-MM}` | gasto do mês em R$ (órgão, plataforma, por pessoa e dia), avisos dados | só Functions |
| `labUso/{id}` | uma linha por chamada: pessoa, finalidade, provedor, modelo, fonte, tokens, custo, tempo, erro | só Functions |

Regras puras e testadas em `functions-v2/src/shared/laboratorio.ts` e
`functions-v2/src/shared/labProvedores.ts` (`functions-v2/test/laboratorio.test.js`,
`labProvedores.test.js`, com provedores simulados, sem rede). Servidor da IA em
`functions-v2/src/laboratorio/` (`cofre.ts`, `ia.ts`, `motor.ts`, `provedores.ts`) e
`functions-v2/src/platform/laboratorioIA.ts`. Tela em `src/components/laboratorio/`
(`ConfigIA.jsx`) e `src/components/admin/LaboratorioPanel.jsx` +
`LaboratorioIAPlataforma.jsx`. E2E: `scripts/e2e-laboratorio.mjs` (etapa 1) e
`scripts/e2e-laboratorio-ia.mjs` (etapa 2).

## 5. IA: provedores, chaves, modelos e orçamento (etapa 2)

### 5.1 Provedores

Os 18 do Lexio (`frontend/src/lib/providers.ts`), como são: OpenRouter, Anthropic,
OpenAI, Google AI, DeepSeek, Kimi, Qwen, Groq, NVIDIA, Mistral, xAI, Cohere,
Together, Fireworks, Perplexity, Ollama, ElevenLabs (voz) e fal.ai (vídeo), mais o
**Personalizado** do cofrito (servidor compatível com a API da OpenAI, endereço
próprio). Cadastro em `PROVEDORES` (`shared/labProvedores.ts`): descrição, passos,
link "onde obter a chave", endereço, formato da API e modelos iniciais com preço.
Acrescentar um provedor é uma entrada nova ali.

- Nenhum vem ligado nem é recomendado. Ajuste em relação ao Lexio: o Ollama e o
  Personalizado pedem um endereço **https público**, porque quem chama é o servidor
  do SIGO, não o navegador (o Ollama no computador da pessoa não é alcançado).
- Adaptadores por formato (`laboratorio/ia.ts`): compatível com OpenAI
  (`/chat/completions`; serve também Google, OpenRouter, Ollama e Personalizado) e
  Anthropic (`/messages`). Voz e vídeo, por enquanto, só guardam a chave e os modelos;
  a geração chega com os artefatos.
- **Endereço informado pelo órgão** (NVIDIA NIM, Ollama, Personalizado): só https,
  sem usuário/senha, sem localhost, IP interno ou de metadados; o nome é resolvido de
  novo na hora da chamada e recusado se apontar para IP interno; redirecionamento é
  recusado (proteção contra SSRF).

### 5.2 Chaves (D1, D3)

- Chave **do órgão** (o administrador cadastra; custo na conta do órgão) ou **da
  plataforma** (só o super-admin cadastra). Não há chave pessoal.
- Ao cadastrar, o administrador do órgão marca a **ciência** de que o conteúdo vai ao
  provedor, possivelmente fora do Brasil (LGPD, art. 33); fica gravada com data
  (`ciencia_em`) e na auditoria (`LABORATORIO_CHAVE_SALVA`).
- Cifradas com AES-256-GCM (`laboratorio/cofre.ts`). A chave-mestra vem do secret
  `LAB_CHAVE_MESTRA` (32 bytes em base64, no GitHub; o deploy escreve no `.env` das
  Functions) ou, sem ele, de uma chave gerada uma vez em `labCofre/mestra`. Cada
  registro guarda de qual cofre veio; ligar o secret depois não estraga as chaves
  antigas, e salvar de novo passa a usar o secret. O painel da plataforma avisa
  quando o cofre em uso é o do banco.
- Nunca voltam à tela: só "chave terminada em …abcd", quem e quando. Campo vazio ao
  trocar mantém a atual. Mensagens de erro do provedor passam por `semChave` antes de
  ir à tela ou ao registro de uso.
- **Ordem de uso:** chave do órgão; senão a da plataforma, se o super-admin autorizou
  o órgão **para aquele provedor** e com orçamento; senão o provedor não existe para o órgão.

### 5.3 Teste de conexão

Pela listagem de modelos do provedor (não gasta). Os que não listam (Qwen, Cohere,
Perplexity) fazem uma chamada de 1 token pelo caminho normal: exige modelo no
catálogo e orçamento, e fica no registro de uso. Voz e vídeo sem listagem: a chave é
conferida no primeiro uso.

### 5.4 Catálogos

- **Plataforma:** o super-admin busca os modelos no provedor e marca os liberados,
  com preço. **Órgão:** busca com a chave do órgão e marca os que usa (preço editável;
  modelo sem preço conta como custo zero e a tela avisa); com a chave da plataforma,
  só os modelos que ela liberou, com o preço dela (o servidor filtra).
- Personalizado: modelos cadastrados à mão (id, nome, preços, "é de embedding").
- Preço em US$ por milhão de tokens; o custo em R$ usa o dólar de *Custos e uso*
  (`platformConfig/custos.precos.dolar`, padrão 5,40).
- O **catálogo pessoal** (favoritos e modelo preferido da pessoa) e o **modelo por
  agente** com reservas chegam com o assistente (etapa 7), onde a escolha acontece.

### 5.5 Orçamento obrigatório (D1) e uso

- Toda chamada passa por `executarIA` (`laboratorio/motor.ts`), que confere: módulo
  ligado e plataforma permitindo (chave geral, autorização, sem pausa, órgão não
  suspenso), chave, modelo no catálogo e orçamento. Sem orçamento, recusa.
- Chave do órgão: orçamento mensal do órgão (obrigatório) e, opcionais, limites por
  pessoa no mês e no dia. Chave da plataforma: o orçamento que o super-admin deu ao
  órgão (o órgão vê, não altera); os limites por pessoa do órgão valem também.
- Ao chegar a 50%, 80% e 100%, aviso no sino e por e-mail a quem tem "Configurar o
  Laboratório" (uma vez por nível no mês). Aos 100%, novas chamadas são recusadas.
- Mês e dia contados no horário de Brasília.
- ponytail: a conferência é antes da chamada, sem trava; chamadas simultâneas podem
  passar do limite pelo valor das que estavam em curso.
- **Uso:** aba com o mês escolhido, totais por pessoa, modelo, provedor e
  finalidade, chamadas com erro e planilha CSV.
- O orçamento separado por finalidade (acervo, assistente, automações) entra quando
  essas partes existirem.

### 5.6 Autorização da chave da plataforma (D1)

*Administração da plataforma › Laboratório › IA da plataforma › Órgãos que usam a
chave da plataforma:* órgão, provedores, orçamento mensal em R$ e motivo
(obrigatórios), com quem e quando; revogar vale na hora. Auditoria:
`PLATFORM_LABORATORIO_AUTORIZADO` e `PLATFORM_LABORATORIO_REVOGADO`.

## 6. Piloto

Enquanto a situação for *piloto*, o selo aparece nas telas e o termo recomenda
documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de
Dados (RIPD) ser concluído. Tornar definitivo é decisão do super-admin, depois de
conferir RIPD aprovado, custos e qualidade do piloto, ocorrências e normas novas
sobre IA.
