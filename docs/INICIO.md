# Início: Meu Início, início do órgão e visão geral da plataforma

As três telas de entrada do SIGO respondem à mesma pergunta para quem chega:
**o que precisa de mim agora, e o que vem a seguir?** Elas mostram primeiro a
exceção (o que venceu, o urgente, o que espera decisão) e só depois o resto,
em vez de números soltos.

| Tela | Endereço | Para quem |
|---|---|---|
| Meu Início | `/Dashboard` (botão **Início** do menu) | Toda pessoa, com o trabalho de todos os seus órgãos |
| Início do órgão | `/Organization?id=<órgão>` (aba **Visão geral**) | Membro do órgão, só aquele órgão |
| Visão geral da plataforma | `/Admin` (primeira seção) | Super-admin |

Código: `src/lib/inicio.js` (regras, sem React), `src/hooks/useTrabalhoDoOrgao.js`
(leitura), `src/components/inicio/` (peças da tela), `src/pages/Dashboard.jsx`,
`src/components/organization/GeneralInfo.jsx`, `src/components/admin/PlatformOverview.jsx`
e, no servidor, `functions-v2/src/platform/overview.ts` (`getPlatformOverview`).

---

## 1. Guia prático por perfil

### Assessor (quem elabora)
1. Abra **Início**. A frase do topo diz o mais importante ("1 prazo vencido pede
   atenção primeiro" ou "Nada vencido nem urgente").
2. Os cinco números do topo são filtros: clique em **Prazos vencidos**,
   **Vencem em 7 dias**, **Urgentes**, **Esperam sua decisão** ou **Na sua mesa**
   e a fila mostra só aquilo. Os mesmos filtros estão nas abas da fila.
3. Cada linha da **Sua fila de trabalho** diz o módulo, a situação, o órgão, o
   motivo de estar ali (selo colorido) e a data. Clique para abrir o registro.
4. **Próximos 14 dias** lista os prazos por dia; **Atalhos** guarda as páginas
   que você mais abre.
5. Em **Meus órgãos**, cada cartão mostra o que está com você naquele órgão e
   o botão **Início do órgão**.

### Decisor (revisa e aprova)
Além do que é seu, a fila traz as Consultas **Em revisão** do órgão (selo
**Aguarda sua revisão**) e, no Processo Eletrônico, o que pede sua assinatura,
orientação do gabinete ou apreciação de pendência. Tudo isso entra em **Esperam sua decisão**. A mesa de decisão
completa continua no Processo Eletrônico.

### Secretaria (distribui)
A fila traz as Consultas **Pendentes sem responsável** (selo **Para distribuir**) e
os processos eletrônicos da sua unidade sem responsável (**Na sua unidade, sem
responsável**).

### Administrador do órgão
No início do órgão, para quem administra (criador ou alguma atribuição de
administração), **O que este órgão tem** mostra os módulos ligados que você
pode abrir (para os demais o quadro não aparece: o menu e os Atalhos já levam
aos mesmos módulos e a página fica mais curta), com o que cada um faz, a contagem e as páginas. Se o órgão usa
**Páginas e módulos**, aparece também o que está disponível na plataforma e
desligado aqui, com o link para ligar. Abaixo ficam **Saúde e métricas do
órgão** (o painel de métricas de antes) e, por último, **Sobre o órgão**, que
abre e fecha com um clique (fechado de início, para a página não ficar longa):
identificação, código de convite, membros (só leitura; quem administra tem o
botão *Gerir no Painel Administrativo*) e a posição da pessoa na estrutura. Se a
lista de membros não carregar, a seção diz isso em vez de mostrar a tabela vazia.

### Super-admin
A **Visão geral** da Administração abre com as pendências de configuração e, em
seguida, **Precisa de atenção**: ocorrências não resolvidas por gravidade (as
cinco mais graves, com link para Ocorrências) e órgãos suspensos. Sem nada
pendente, aparece uma linha verde. Depois vêm Órgãos (total, novos em 30 dias,
suspensos), Pessoas (contas, ativas em 7 e 30 dias, novas em 30 dias),
Movimento, **Módulos ligados nos órgãos** (adoção de cada módulo), **Órgãos
mais movimentados**, volume por módulo e espaço estimado no banco.

### Personalizar
Com a funcionalidade **Painel personalizável** (`custom_dashboard`) ligada, o
botão **Personalizar** do Meu Início escolhe as seções que aparecem (resumo, fila,
atalhos, órgãos). A escolha fica em `users/{uid}.preferences.dashboardWidgets`;
chaves antigas do painel anterior são ignoradas.

---

## 2. Referência

### Ordem da fila (motivos)
Cada item recebe um motivo; a fila ordena pelo motivo e, dentro dele, pela data.

| Ordem | Motivo | Quando |
|---|---|---|
| 0 | Prazo vencido | Prazo do processo eletrônico ou aviso/fim de vigência da parceria já passou (parceria: até 30 dias atrás) |
| 1 | Urgente | Consulta/expediente marcado urgente ou processo eletrônico com urgência |
| 2 | Pediram sua assinatura | Documento do processo eletrônico aguardando sua assinatura |
| 3 | Aguarda sua revisão / Orientação do gabinete | Consulta Em revisão (decisor) / orientação do gabinete no processo eletrônico |
| 4 | Pendência para apreciar | Pendência aberta no processo eletrônico |
| 5 | Prazo próximo | Vence em até 7 dias (PE) ou aviso de renovação/revisão/fim da parceria em até 60 dias |
| 6 | Para distribuir | Consulta Pendente sem responsável (secretaria) |
| 7 | Com você / Chegou hoje na sua unidade | Registro seu em andamento / processo que chegou hoje à sua unidade |
| 8 | Na sua unidade, sem responsável | Processo eletrônico da sua unidade sem dono |
| 9 | Na revisão, aguarda o decisor | Sua Consulta parada em revisão |

**Esperam sua decisão** = assinar, revisar, orientação e distribuir. Itens
arquivados (Consultas "Na pasta") não entram. Processo eletrônico com outro
responsável não entra. Com **Metas por assessor** ligada e a meta configurada no
órgão, a Consulta além da meta ganha o selo "Passou da meta de N dias úteis" e
o cartão do órgão conta **Passaram da meta**.

### Matriz de acesso

| Perfil | Meu Início / início do órgão | Visão geral da plataforma |
|---|---|---|
| Membro ativo | Só os próprios registros dos órgãos em que é membro ativo e só dos módulos que ele vê (`useOrganizationTabs`) | Não |
| Decisor | + Consultas Em revisão do órgão | Não |
| Secretaria | + Consultas Pendentes do órgão | Não |
| Lotado em unidade do PE | + caixa do PE das suas unidades (filtrada no servidor por `secProcesso('listar', {escopo:'caixa'})`) | Não |
| Super-admin | Como membro, nos órgãos de que é membro | Sim (`assertPlatformAdmin` na Function) |

A tela não decide acesso: as consultas passam pelas regras do Firestore
(membro ativo do órgão) e o PE pela Function, que só devolve as unidades em que
a pessoa está lotada.

### Dados e custo de leitura
- **Meu Início:** leitura única (sem ficar escutando) por órgão: Consultas,
  Expedientes e Parcerias **da pessoa** (até 300 cada), mais Em revisão ou
  Pendentes do órgão (até 100) conforme o papel, mais a caixa do PE (a mesma
  consulta que o PE já usa, com cache compartilhado). Cache de 2 minutos:
  voltar ao início não lê de novo. O painel anterior escutava em tempo real
  todas as Consultas e Expedientes de todos os órgãos.
- **Início do órgão:** reaproveita as listas que a página do órgão já carregou;
  só a caixa do PE é lida à parte.
- **Mais usados / Atalhos:** guardados no navegador (`localStorage`, chave
  `sigo:uso:<uid>`), sem leitura nem escrita no banco.
- **Visão geral da plataforma:** `count()` por coleção, órgãos com `select` só
  dos campos do painel (até 1000), ocorrências abertas ou reconhecidas (até 200)
  e três `count()` de pessoas por `last_login`/`created_at`.

### Limites conhecidos
- Atalhos valem por navegador: em outro computador começam vazios (aparecem as
  páginas do órgão até haver uso).
- Teto de 300 registros próprios por módulo e órgão; acima disso entram os 300
  atualizados mais recentemente.
- Consultas e Expedientes não têm prazo próprio: entram pela urgência, pela
  idade (data de entrada) e pela meta, não por vencimento.
- A mesa de decisão completa do Processo Eletrônico fica no PE; o início traz
  o que pede você e leva até lá.
- Acima de 1000 órgãos a adoção por módulo da visão geral conta só os primeiros
  1000.

### Testes
- `src/lib/inicio.test.js` (ordem, filtros, agenda, mais usados) em `npm run test:lib`.
- `functions-v2/test/painelPlataforma.test.js` (resumo de órgãos e ocorrências).
- `scripts/e2e-inicio.mjs`: emulador com assessor, decisor, secretaria e
  super-admin; confere a fila de cada papel, o filtro pelos números do topo e a
  visão geral, e tira capturas em 1366, 1920 e celular.

### Fontes da pesquisa
- Boas práticas de painel operacional: exceção primeiro, poucos números que
  levam à ação, cada número clicável (guias de dashboard da ThoughtSpot e da Domo).
- Manuais do PJe (TRF3, TJCE): "painel do usuário" organizado por tarefas
  pendentes e prazos, não por estatística.
