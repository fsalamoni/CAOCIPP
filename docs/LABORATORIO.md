# Laboratório

Acervo de documentos e assistente com inteligência artificial (IA) por órgão,
em **fase piloto**. O nome "Laboratório" (e o do submódulo "Acervo") é trocado
pelo super-admin a qualquer momento.

O módulo é entregue em etapas. Este documento descreve **o que existe hoje**.

| Etapa | Situação |
|---|---|
| 1. Fundamentos: chave geral, autorização por órgão, nome, liga/desliga com aceite, partes do módulo, atribuições, pausa de emergência | **no ar** |
| 2 em diante: provedores de IA, chaves, orçamento, acervo, assistente, ações e automações | ainda não existem |

**Hoje nenhuma chamada de IA existe.** Não há provedor, chave nem envio de dados
a terceiros. A regra que vale para todas as etapas: nada usa IA sem provedor,
chave e orçamento configurados; se não está configurado, não existe.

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
| `configure_laboratorio` | Configurar o Laboratório | ligar, desligar, aceitar o termo, partes do módulo |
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
- **Painel Administrativo › Laboratório**: módulo ligado ou desligado, quem aceitou o
  termo e quando, interruptores das partes com o motivo quando apagados, atalho para
  Atribuições especiais.
- **Administração da plataforma › Laboratório**: chave geral, nomes, situação, órgãos
  autorizados (com busca e marca de "ligado no órgão"), pausa de emergência. O
  super-admin não vê acervo nem conversas, só a situação de cada órgão.

## 4. Servidor e dados

| Function | Ações |
|---|---|
| `laboratorioConfig` | `estado`, `ligar` (`aceite_versao`), `desligar`, `submodulos` |
| `platformLaboratorio` | `obter`, `salvar`, `emergencia` (super-admin) |

| Onde | O quê | Quem lê |
|---|---|---|
| `organizations/{id}.laboratorio` | `ativo`, `acervo`, `assistente`, `agente_tela`, `aceite` | membros do órgão |
| `platformConfig/laboratorio` | `orgaos_modo`, `orgaos`, `situacao`, `emergencia` | só super-admin |
| `platformConfig/branding.modulos.laboratorio` | `nome`, `acervo` | público (como o resto da identidade) |
| `platformConfig/featureFlags.flags.laboratorio_enabled` | chave geral | autenticados |

Regras puras e testadas em `functions-v2/src/shared/laboratorio.ts`
(`functions-v2/test/laboratorio.test.js`). Tela em `src/components/laboratorio/`
e `src/components/admin/LaboratorioPanel.jsx`. E2E: `scripts/e2e-laboratorio.mjs`.

## 5. Piloto

Enquanto a situação for *piloto*, o selo aparece nas telas e o termo recomenda
documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de
Dados (RIPD) ser concluído. Tornar definitivo é decisão do super-admin, depois de
conferir RIPD aprovado, custos e qualidade do piloto, ocorrências e normas novas
sobre IA.
