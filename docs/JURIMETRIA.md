# ⚖️ Módulo de Jurimetria

**Flag:** `jurimetria_enabled` (opcional, **default OFF**)
**Coleção:** `juris/{juriId}`
**Origem:** incorporação do aplicativo "Jurimetria CAOJúri" (MP/RS) à plataforma SIGO

---

## 1. O que é

Base própria de **júris** por órgão, com importação de planilha, cadastro manual,
relatórios estáticos, tabela dinâmica multi-nível, relatório descritivo e
exportação em seis formatos.

Substitui o aplicativo local do CAOJúri (HTML + localStorage + pasta de rede)
por um módulo da plataforma: os dados passam a viver no **banco do SIGO**, por
órgão, com as mesmas regras de acesso, histórico e permissões dos demais módulos.

### Diferenças em relação ao aplicativo de origem

| Aplicativo CAOJúri | Módulo na plataforma |
|---|---|
| `localStorage` / pasta de rede compartilhada | Firestore, isolado por órgão |
| Lock file + polling de 4s para multi-PC | Tempo real nativo (`onSnapshot`) |
| Sem controle de acesso | Membros do órgão + permissões delegáveis |
| Listas fixas em `listas.json` | Listas configuráveis por órgão |
| Visual próprio | Design e componentes do SIGO |
| Templates em `localStorage` | Modelos em `localStorage` (mantido: é preferência de quem usa) |

---

## 2. Ativação (duas chaves)

O módulo só aparece quando **as duas** condições são verdadeiras:

1. **Plataforma** — o super-admin liga `jurimetria_enabled` em
   *Administração da plataforma → Funcionalidades*.
2. **Órgão** — o administrador liga **Jurimetria** em
   *Painel Administrativo → Páginas e módulos* (exige a flag `custom_entities`,
   que é o que habilita essa tela).

Essa é a mesma **defesa em profundidade** do módulo de Parcerias: com a flag
global desligada, `getOrganizationTabs`, `getActiveDataPages` e
`AdminManagement` escondem tudo, mesmo que `moduleConfig.jurimetria.enabled`
esteja `true` no órgão.

> Órgãos **sem** `moduleConfig` (os legados) são tratados como "tudo ligado",
> então basta a flag global para o módulo aparecer neles.

---

## 3. Modelo de dados

### `juris/{juriId}`

| Campo | Tipo | Observações |
|---|---|---|
| `organization_id` | string | Órgão dono do registro |
| `numero_processo` | string | Número CNJ, como digitado/importado |
| `numero_processo_norm` | string | Só os dígitos — **chave natural** do órgão |
| `data_juri` | string | `YYYY-MM-DD`. Fica **vazio** quando a sessão é cancelada |
| `realizacao` | string | Opção da lista do órgão: `realizado` \| `pendente` \| `redesignado` \| `cancelado` ou `comportamento:chave` (opção criada pelo órgão). Ausente = lido como `realizado` (registros antigos e júri importado sem a coluna) |
| `realizacao_justificativa` | string | Motivo da redesignação/cancelamento (até 1000 caracteres) |
| `date_history` | array | Histórico de datas — ver seção 5 |
| `comarca` | string | Lista oficial do órgão |
| `tipo` | string | **Sigla** da matéria (CM, CP, D, F, FC, PP, T…) |
| `resultado` | string | Espécie de resultado (lista oficial do órgão). Com vários réus, o resultado **comum** a todos, ou vazio quando os réus tiveram resultados diferentes |
| `reus` | number | Réus julgados na sessão (1 a 50). Ausente = 1 réu (registros antigos) |
| `resultados_reus` | string[] | Resultado de cada réu, na ordem, só quando `reus` > 1 (vazio = o `resultado` vale para todos) |
| `reus_nomes` | string[] | Identificação de cada réu (nome ou iniciais, até 120 caracteres), na ordem de `resultados_reus`, só quando `reus` > 1 e algum réu foi identificado; vem da coluna `Réu` ou das observações da planilha, ou do cadastro |
| `promotor` | string | Texto livre |
| `horario_inicio` | string | Início da sessão, normalizado para `HHhMM` |
| `horario` | string | **Conclusão** da sessão, `HHhMM`. Sempre foi isso — ver seção 6 |
| `vara` | string | Vara / órgão julgador |
| `observacoes` | string | Até 2000 caracteres |
| `values` | map | Valores das **colunas do órgão** |
| `responsible_user_id` / `_name` | string | Membro do órgão atribuído |
| `source` | string | `manual` \| `import` |
| `imported_from` | string | Nome do arquivo de origem |
| `activity_log` | array | Histórico (espelhado em `juris/{id}/history`) |

**Unicidade:** `numero_processo_norm` é único por órgão. É o que torna a
importação idempotente e impede o cadastro duplicado.

### `organization.jurimetriaSettings`

```js
{
  comarcas: string[],            // default: 167 comarcas do RS
  tipos: [{ sigla, descricao }], // default: 7 matérias do CAOJúri
  resultados: string[],          // default: 9 espécies canônicas
  pontuacao: { [especie]: 0..1 },
  dissolucaoResultados: string[],// espécies tratadas como dissolução
  customFields: [{ key, label, type, options, required }],
  labelOverrides: { [campo]: 'novo rótulo' },
  hiddenFields: string[],
  importDecisao: 'substituir' | 'manter', // padrão da importação (seção 8); default: substituir
  importPolicy: 'preserve' | 'update',    // só para chamadas antigas, sem decisão por linha
  fuzzyThreshold: 0.4..1,        // rigor da correção automática
  requireResponsible: boolean,
  eproc: {                       // busca de novos júris no eproc (seção 8)
    ativa: boolean,              // default: true
    url: string,                 // só https em domínio .jus.br
    competencias: [{ codigo, rotulo }], // default: 902 Júri, 908 Júri - Feminicídio (máx. 10)
    termo: string,               // default: "sessão" (procurado só no evento)
    realizacao: string,          // default: "pendente" (uma opção ativa da lista)
  },
}
```

Sanitizado por `sanitizeJurimetriaSettings` (servidor) e resolvido com defaults
por `resolveJurimetriaSettings` (cliente e servidor). Um órgão que nunca
configurou nada funciona com as listas padrão do CAOJúri.

---

## 4. Regra de negócio central — dissoluções

Um júri **dissolvido** é uma sessão desfeita sem julgamento de mérito. Ele:

- **conta** no total de júris do período;
- **não conta** nas espécies de resultado, nas matérias nem no aproveitamento.

O "aproveitamento" de qualquer recorte é:

```
aproveitamento = Σ peso[resultado] / nº de júris EFETIVOS
```

onde *efetivos* = total − dissolvidos, e os pesos vêm da tabela de pontuação do
órgão. Quando não há efetivos, o aproveitamento é `null` (exibido como "—"),
que é diferente de 0%.

Quais espécies contam como dissolução é **configurável** por órgão
(`dissolucaoResultados`); marcar uma espécie como dissolução fixa seu peso em 0.

### Um resultado por réu

Júri com vários réus conta **um resultado por réu** (`porResultado` em
`jurimetriaEngine.js`): um processo com dois réus entra duas vezes no total de
resultados, nas espécies, matérias, ranking, série mensal, aproveitamento e
tabela dinâmica. O que é da **sessão** (realização, horários, duração,
expediente) conta uma vez por júri. Por isso:

- o painel e os relatórios mostram **júris (processos)** e, quando diferente, o
  número de **resultados (um por réu)**;
- um aviso aparece no painel, nos relatórios e nos relatórios dinâmicos sempre
  que o recorte tem júri com mais de um réu, e o mesmo texto vai para os
  documentos exportados e para a aba *Observações* das planilhas Excel: o
  número de resultados pode ser maior que o de processos;
- a opção **Um resultado por réu** (`contarPorReu`, ligada por padrão, em
  *Análise*) pode ser desligada para contar um resultado por júri — aí vale o
  resultado comum, e júri com resultados diferentes entre os réus aparece como
  não informado;
- o filtro **Vários réus** separa os júris com mais de um réu, ou só os com
  resultados diferentes entre os réus; a dimensão **Quantidade de réus** e a
  medida **Quantidade de júris (processos)** ficam na tabela dinâmica;
- o filtro de espécie pega o júri em que **algum** réu teve a espécie e conta
  só esses réus.

Isto substitui a decisão de 08/12/2026 (PR 463, "um resultado geral por
sessão, sem réus"), a pedido do Flavio em 18/12/2026.

---

## 5. Realização da sessão (`realizacao`)

A dissolução responde *"o julgamento deu em quê?"*. A **realização** responde a
pergunta anterior: *"a sessão aconteceu?"*. São dois planos independentes, e
confundi-los distorce todo indicador.

Toda opção de realização funciona como um de **quatro comportamentos**. É o
comportamento que decide a regra da data, a justificativa e a contagem:

| Comportamento | Significado | Data do júri | Justificativa |
|---|---|---|---|
| `realizado` (padrão) | A sessão ocorreu e produziu um resultado | obrigatória | não |
| `pendente` | A sessão ainda não ocorreu | obrigatória: é a data **prevista** | não |
| `redesignado` | Não ocorreu na data prevista; foi remarcada | a **nova** data | obrigatória ao entrar |
| `cancelado` | Foi cancelada e não tem nova data | fica **vazia** | obrigatória ao entrar |

**Compatibilidade:** um júri gravado antes deste campo não tem `realizacao`, e
é lido como `realizado` em todo lugar (`getRealizacao`). Nenhum número muda
por causa da migração, e nenhuma migração de dados é necessária.

### Lista do órgão (Painel Administrativo → Jurimetria → aba Realização)

A lista de opções é por órgão, em `jurimetriaSettings.realizacoes`:

```js
{ value: 'pendente', label: 'Pendente', comportamento: 'pendente', descricao: '', ativa: true }
```

- As **quatro opções nativas** (`realizado`, `pendente`, `redesignado`,
  `cancelado`) estão sempre na lista: podem ser renomeadas, ganhar outra
  explicação, mudar de posição e ser desativadas, nunca removidas. Um órgão
  configurado antes de "Pendente" existir recebe a opção automaticamente.
- O órgão pode **criar opções** (até 40 no total), escolhendo o comportamento
  na criação. O valor gravado no júri é `comportamento:chave` (ex.:
  `cancelado:reu_falecido`). O comportamento faz parte do valor e não pode ser
  trocado depois: editar a lista nunca reclassifica júris já gravados.
- Opções **não são apagadas**, só desativadas. A opção desativada some do
  cadastro e da edição em massa, mas os júris que já a têm continuam com ela,
  aparecem nos filtros e relatórios ("(desativada)") e continuam editáveis.
- O servidor (`sanitizeRealizacoes`) reconstrói a lista a cada gravação: aceita
  só valores nativos ou no formato `comportamento:chave`, tira duplicatas,
  repõe as nativas que faltarem, deriva o comportamento do valor (nunca do que
  o cliente mandou) e garante ao menos uma opção ativa. Gravar exige a
  atribuição `configure_jurimetria`, como o resto da configuração.
- Na importação, a coluna de realização aceita o valor, o **nome da opção** no
  órgão e variações comuns ("a realizar", "aguardando", "agendado", "designado",
  "previsto" viram `pendente`).

### Regra de transição

Toda a lógica vive numa função só — `resolveRealizacaoChange`
(`functions-v2/src/shared/jurimetria.ts`) — usada pelo cadastro, pela edição,
pela edição em massa e pela importação, para que os caminhos não divirjam:

- escolher uma opção **desativada** é recusado (quem já está nela continua
  editável);
- entrar em `redesignado` exige uma **nova data**, diferente da anterior, e uma
  **justificativa**;
- entrar em `cancelado` esvazia a data e exige uma **justificativa**;
- entrar em `pendente` exige a **data prevista**; quando a sessão acontece, o
  usuário troca para a opção de sessão realizada;
- voltar para `realizado` exige uma data e limpa a justificativa;
- **toda** alteração de data — por qualquer caminho, inclusive correção simples
  e atualização em massa — gera uma entrada em `date_history` e uma linha no
  `activity_log`/`history` do júri. Opção criada pelo órgão leva o nome dela
  para o registro (ex.: "Júri cancelado (…) [Réu falecido]").

### `date_history[]`

```js
{
  from: '2026-03-10',        // data anterior ('' quando não havia)
  to: '2026-04-15',          // nova data ('' quando cancelado)
  realizacao: 'redesignado', // opção que motivou a mudança
  justificativa: 'Réu não intimado',
  user_id: 'uid', user_name: 'Promotor X',
  changed_at: '2026-03-01T12:00:00.000Z',
}
```

Aparece para o usuário na ficha do júri e dentro do modal de edição — quem está
prestes a redesignar vê quantas vezes aquele processo já foi adiado.

### Efeito nos números

O painel, os relatórios e os relatórios dinâmicos contam, **por padrão, apenas
as sessões realizadas** ("em regra, o que importa são os Júris que contam com
realizado"). Conta o comportamento: uma opção criada pelo órgão com
comportamento `realizado` entra; `pendente`, `redesignado` e `cancelado` ficam
de fora. Isso é uma *opção de análise*, não um filtro: os júris pendentes,
redesignados e cancelados continuam visíveis na aba Júris e exportáveis. O
gráfico "Realização das sessões" do Painel mostra uma fatia por opção do órgão,
e o quadro de desfecho dos Relatórios separa realizadas, pendentes,
redesignadas e canceladas.

Duas opções ficam no botão **Análise**, ao lado dos filtros:

| Opção | Padrão | O que faz |
|---|---|---|
| Somente sessões realizadas | ligada | Exclui pendentes, redesignados e cancelados dos cálculos |
| Ignorar "(não informado)" | desligada | Remove dos gráficos e tabelas os grupos sem valor |

As duas ficam gravadas por órgão no navegador e a legenda de cada relatório
exportado declara o critério usado.

### Edição em massa

Na aba Júris, ao selecionar um ou mais júris aparece **Alterar em massa**. O
modal permite escolher **vários campos de uma vez** (botão "Alterar outro
campo"): realização, responsável, data, comarca, matéria, espécie, promotor,
vara, horários, observações e as colunas do órgão. Só os campos escolhidos são
gravados.

A realização em massa passa pela mesma regra da edição individual, júri a júri
(`bulkUpdateJuris`): redesignar acrescenta a linha da nova data e pede
justificativa; cancelar pede justificativa e avisa que as datas serão apagadas.
O júri que não puder receber a mudança (ex.: redesignar para a mesma data, ou
marcar como realizado um júri cancelado, que não tem data) fica de fora e o
modal lista o processo e o motivo; os demais são gravados. Cada júri recebe a
própria entrada de histórico. Quem pode: qualquer membro com vínculo ativo no
órgão, como na edição individual; teto de 500 júris por vez.

---

## 6. Horários, duração e expediente

### Os dois horários

O campo `horario` sempre significou o horário em que a sessão **terminou** — é o
que as planilhas do CAOJúri registravam. O rótulo agora diz isso ("Horário de
conclusão") e o início entra como campo próprio, `horario_inicio`.

Nenhum dado gravado foi tocado: quem já tinha `horario` continua tendo a
conclusão, e a duração só passa a existir quando alguém preencher o início.

### Duração

```
duração = horario − horario_inicio
```

Devolve `null` — nunca zero — quando falta um dos dois: "durou 0 minuto" e "não
sabemos quanto durou" são coisas diferentes, e só a primeira pode entrar numa
média. Todos os relatórios dizem sobre quantos júris a média foi calculada.

Uma sessão que termina de madrugada (conclusão anterior ao início no relógio) é
lida como tendo virado o dia.

### Expediente

Configurável em *Painel Administrativo → Jurimetria → Expediente*: janela
(padrão 12h–19h), dias da semana, feriados nacionais (ligáveis, incluindo os
móveis derivados da Páscoa — Carnaval, Sexta-feira Santa e Corpus Christi) e
uma lista de datas próprias do órgão.

| Situação | Quando |
|---|---|
| `dentro` | Começou e terminou dentro da janela |
| `prolongou` | Terminou depois do fim da janela |
| `antecipou` | Começou antes do início da janela |
| `sem_expediente` | Fim de semana, feriado ou data marcada pelo órgão |
| `sem_horario` | Falta início ou conclusão para classificar |

Só cabe **um** rótulo por sessão, e `antecipou` tem precedência. Mas o tempo que
uma sessão avançou além do encerramento é contado à parte
(`minutosAlemDoExpediente`), inclusive para as rotuladas `antecipou` — o rótulo
é um só, o tempo excedido não deixa de existir.

Os júris `sem_horario` ficam **fora do denominador** dos percentuais: incluí-los
faria o índice de "dentro do expediente" cair por um problema de preenchimento,
não de pauta.

---

## 7. Cores das espécies de resultado

Cada espécie tem uma cor de etiqueta, editável por órgão em *Painel
Administrativo → Jurimetria → Cores*. Ela vale na tabela de júris, na ficha do
processo, nos relatórios e nas fatias do gráfico de espécies — o leitor não
reaprende a legenda ao mudar de aba.

O administrador escolhe **uma** cor; texto, borda e a variante de tema escuro
saem dela por cálculo (`resultadoTheme`), de modo que qualquer cor continue
legível. As nove cores padrão ficam entre 7,9:1 e 15,7:1 de contraste nos dois
temas, bem acima do mínimo AA.

Uma cor inválida nunca chega ao CSS: `normalizeHexColor` só aceita
`#rgb`/`#rrggbb` e cai no cinza neutro em qualquer outro caso, no cliente e no
servidor.

---

## 8. Importação

Duas etapas, sempre — nada é gravado sem confirmação:

1. **Análise** (`mode: 'preview'`) — lê o arquivo, normaliza e classifica cada
   linha, devolvendo o relatório. Nenhuma escrita.
2. **Confirmação** (`mode: 'commit'`) — grava apenas o que foi aprovado.

### Escolher o que entra

Na prévia, cada linha das abas Novos, Atualizações, Conflitos, Data mais
recente, Data mais antiga e Fatos anteriores tem uma caixa de seleção. Há também "Marcar todas
desta aba" / "Desmarcar todas desta aba" (e a caixa do cabeçalho) e, acima das
abas, **Marcar tudo** / **Desmarcar tudo**. Cada aba mostra `marcadas/total`, e
o botão "Importar N registro(s)" conta só o que está marcado (desativado em 0).

- **Planilha**: tudo vem marcado (o comportamento de antes).
- **Busca no eproc**: **nada vem marcado**. "Pendente" tanto é júri que ainda
  vai ocorrer quanto dado à espera de atualização, então a pessoa decide o que
  entra.

O cliente envia `selecao` no `commit`: por situação, `{ todas, linhas }`;
`todas: true` = todas exceto `linhas`, senão só `linhas` (números de linha da
prévia). Assim "marcar todas" alcança também as linhas além das 1.000 por
situação mostradas na prévia. O servidor (`criarSelecao` em
`import/fromExcelJuris.ts`) aplica a mesma regra: situação ausente = nada;
inválido nunca; "sem mudança" não grava dado próprio. Linha de júri já gravado
desmarcada não muda o júri, mas ainda leva ao histórico os fatos anteriores
(linhas mais antigas do mesmo processo) que estiverem marcados; fato anterior de
um júri **novo** só entra se a linha do júri novo estiver marcada. Sem
`selecao` (chamadas antigas), grava tudo o que é gravável. A auditoria registra
`selection: true` quando houve escolha.

### Classificação de cada linha

O reconhecimento é feito pelo **número do processo normalizado** (só os
dígitos), de modo que a mesma sessão importada de novo — com ou sem pontuação —
nunca vira um segundo registro.

| Situação | Resultado |
|---|---|
| Número novo no órgão | **novo** — será adicionado |
| Número existente, dados idênticos | **sem mudança** — nada é feito |
| Número existente, a planilha preenche campos **vazios** no banco | **atualização** — o registro é completado |
| Número existente, **mesma data**, a planilha traz valor **diferente** do gravado | **conflito** — substituir ou manter |
| Número existente, a planilha traz data **mais recente** que a gravada | **mais_recente** — substituir ou manter |
| Número existente, a planilha traz data **mais antiga** que a gravada | **mais_antiga** — substituir ou manter |
| Data mais antiga que **outra linha do mesmo processo no arquivo** | **historico** — fato anterior no `date_history` |
| Outra linha da **mesma sessão** (mesmo processo e data) com outro réu | **outro_reu** — junta-se à linha principal como mais um réu (ver "Vários réus") |
| Número vazio, sem dígitos, ou data inválida (salvo cancelados) | **inválido** |

**A última planilha prevalece** (Flavio, 18/12/2026). Nas três situações em
que a planilha diverge do gravado (conflito, data mais recente, data mais
antiga), o padrão é **substituir**: a planilha passa a valer, seja qual for a
data, e o estado gravado vai ao `date_history` (com "registro anterior no
SIGO", e "substituído pela planilha X" quando a data gravada era mais nova). A
pessoa pode **manter** o gravado:

- **em bloco** — o seletor "Em bloco" da prévia (padrão do órgão em
  `importDecisao`, Painel Administrativo → Jurimetria → Comportamento da
  importação);
- **um a um** — o botão Substituir/Manter de cada linha, e "Substituir/Manter
  todas desta aba";
- **pela planilha** — coluna `Substituir` (também "Atualizar", "Sobrescrever",
  "Prevalece"): sim/substituir ou não/manter, linha a linha. A prévia já vem com
  essas exceções aplicadas (`decisoesPlanilha`).

Manter deixa o júri como está, completa só campos vazios e registra a linha da
planilha no `date_history` quando a data é outra, para nada se perder. O cliente
envia `manter` no `commit`, no mesmo formato de `selecao` (marcada = manter),
para `conflito`, `mais_recente` e `mais_antiga`; o servidor aplica
`criarDecisao`. Chamada antiga, sem `manter`, segue a regra anterior: conflito
pela `importPolicy`, data mais recente substitui, data mais antiga vira fato
anterior. A auditoria registra `keep_choice`, `older_than_saved` e
`extra_defendant_rows`.

**Dentro do mesmo arquivo** continua valendo a data mais recente: processo
repetido não é inválido; a linha de data mais recente é a candidata e as outras
viram fatos anteriores (júri remarcado, cancelado), seja qual for a ordem das
linhas. Cada fato entra no `date_history` com `justificativa` "Fato anterior
(arquivo, linha N): júri de dd/mm/aaaa, situação"; reimportar não repete fatos.
As demais importações do SIGO seguem a regra da data mais recente (ver
[IMPORTACAO_DE_DADOS.md](./IMPORTACAO_DE_DADOS.md)).

A distinção entre **atualização** e **conflito** é o que permite reimportar uma
planilha mais completa sem transformar todo o arquivo em conflito: preencher
uma lacuna é ganho puro de informação e acontece com qualquer decisão.
**Célula vazia na planilha nunca apaga** um dado já gravado.

### Vários réus

Um júri (um processo, uma sessão) pode ter vários réus, e **cada réu tem o seu
resultado**. A planilha pode trazer isso de duas formas:

- **uma linha por réu**, com o mesmo processo e a mesma data. Com a coluna
  `Réu` (também "Acusado", "Denunciado", "Nome do réu"), cada valor distinto é
  um réu — a última linha de cada réu vale — e o valor da coluna identifica
  o réu no júri (`reus_nomes`). Sem
  essa coluna, as linhas viram réus quando **todas têm observações e elas são
  diferentes entre si** (em regra, o nome de cada réu na coluna de
  observações), mesmo com o mesmo resultado; ou quando todas têm resultado e
  os resultados não são todos iguais. Fora disso (linhas idênticas, ou uma
  observação vazia com o mesmo resultado), é repetição. O júri fica com as
  observações da primeira linha, e a observação de cada linha identifica o
  seu réu (`reus_nomes`).
  Nada disso cria outro processo: se o júri já está gravado, a planilha só
  atualiza réus, resultados e identificação dele.
  A primeira linha é a principal; as outras aparecem na aba *Outros réus*;
- **uma linha só**, com a coluna `Nº de réus` (também "Quantidade de réus",
  "Réus") e os resultados na mesma célula, separados por `;`, `|` ou quebra de
  linha, na ordem dos réus.

O júri grava `reus`, `resultados_reus` e `reus_nomes`; `resultado` fica com o
resultado comum ou vazio. O cadastro manual tem o campo **Réus no júri** e, com
mais de um, o nome (opcional) e o resultado de cada réu. A tabela, a ficha do
júri e a prévia da importação mostram o réu de cada resultado ("réu N" quando
não há nome).

### Formatos aceitos

- `.xlsx` / `.xls` — todas as abas são lidas
- `.csv`
- `.json` — array de objetos
- `.docx` — tabelas do Word, lidas **no navegador**

> O `.docx` é descompactado no cliente com `DecompressionStream` (nativo,
> Chrome/Edge 103+) e as tabelas viram JSON antes de ir para a função — sem
> nenhuma biblioteca nova no projeto. Onde a API não existe, o restante
> continua funcionando e a interface avisa.

### Normalização automática (só forma, nunca palpite)

O dado entra **como veio**; a importação só ajusta a forma ao padrão da
plataforma. Nada é preenchido por padrão.

- **Comarca / Matéria / Espécie / colunas de lista** (`fuzzyMatchFromList`) —
  igualdade exata → igualdade só de letras e dígitos ("Desclassificação MP" =
  "DESCLASSIFICAÇÃO-MP") → nome sem o **código numérico** final ("Porto Alegre"
  → "Porto Alegre (0001)") → distância de Levenshtein acima do `fuzzyThreshold`
  do órgão. Em qualquer etapa, **mais de um candidato = ambíguo** e nada é
  escolhido: texto que é o começo de várias opções ("Parcial procedência" →
  QUALIFICADORA, OUTROS ou – MP) ou aproximação em que o segundo candidato fica
  a menos de `FUZZY_MARGEM` (0,08) do primeiro. Sem correspondência ou ambíguo,
  o valor original é mantido e aparece na aba *Avisos*.
- **Realização** (`reconhecerRealizacao`) — célula vazia **não informa nada**:
  o júri já gravado mantém a sua, e o júri novo é gravado **sem** o campo (a
  leitura trata ausente como `realizado`, a convenção da base, mas o dado não é
  inventado na gravação). Valor fora da lista ("Dissolvido", "Não") **recusa a
  linha** com o motivo, para corrigir a planilha ou cadastrar a opção na lista
  da Realização. Antes, vazio e valor estranho viravam `realizado`.
- **Data** — `dd/mm/aaaa` (com `/`, `-` ou `.`), ISO e serial do Excel.
- **Horário** — "15:30", "15h30", "9h", a célula de hora do Excel (lida como
  data de 1899) e a fração do dia (0,6458) viram `HHhMM`. Antes, a célula de
  hora do Excel gravava um texto de data ("Sun Dec 31 1899 …").
- **Matéria** — aceita sigla, descrição ou "SIGLA — DESCRIÇÃO"; grava a sigla.
- **Colunas próprias** — sim/não vazio não vira "não"; número, data ou sim/não
  ilegível fica em branco e aparece nos *Avisos*.
- **Fatos anteriores** sem realização na planilha entram no histórico como
  "situação não informada" (antes, "realizado").

Toda correção aparece na aba *Correções* e todo valor não ajustado na aba
*Avisos* do relatório, antes da confirmação.

### Fechamento do mês pelo eproc logado

Com a flag `automacoes_tribunal_enabled` ligada, o Painel Administrativo →
Jurimetria ganha a aba **Fechamento do mês** (`JurimetriaFechamentoConfig.jsx`):
ligar no órgão, modos (Conector de PC, extensão), endereço e identificadores da
tela do eproc, prefixos das peças, expressões de cada matéria (em ordem),
matéria padrão, mapa da realização, intervalo e retenção dos trechos. A fila no
servidor (`jurisFechamento`) monta os júris Pendentes do mês e entrega as
propostas lidas à importação normal, com a decisão *substituir* (um resultado
geral por júri; a leitura por réu ainda não existe). Na aba
*Importação*, o cartão **Fim do mês: resultados dos júris**
(`JurimetriaFechamento.jsx`) inicia a leitura do mês, acompanha o andamento,
mostra cada campo com certeza e trecho, aceita ajustes e leva à prévia. A
extensão e a leitura pelo Conector de PC ainda não existem.
Detalhes em [AUTOMACOES_TRIBUNAL.md](./AUTOMACOES_TRIBUNAL.md).

### Buscar novos júris no eproc

No alto da aba *Importação*, o cartão **Buscar novos júris no eproc** faz por
script a consulta que antes era manual na pauta pública do TJRS
(`eproc1g.tjrs.jus.br/eproc/externo_controlador.php?acao=pauta_audiencias`,
sem login nem captcha):

1. A pessoa informa a data de início e a de fim (máximo 365 dias, o mesmo
   limite do eproc) e clica em **Buscar no eproc**.
2. A função `buscarJurisEproc` (servidor, `southamerica-east1`) abre a página
   (sessão anônima por cookie), lê o formulário `frmRelatorioAudiencia` e envia
   uma consulta por competência configurada, como o navegador faria:
   "Intervalo de Data e Competência", datas em `dd/mm/aaaa`, `selCompetencia`.
3. A tabela `tblAudienciasEproc` é lida pelos títulos das colunas (Data/Hora,
   Processo, Juízo/Competência, Evento/Observação). Ficam as linhas cujo
   **evento** contém o termo ("sessão", sem diferença de acento ou caixa). A
   observação não conta, então uma audiência de instrução que cite "sessão" na
   observação não entra. O mesmo processo na mesma data e hora entra uma vez,
   mesmo que apareça nas duas competências.
4. Cada sessão vira uma linha com **número do processo, data do júri, horário
   de início, comarca** (só a cidade: "…da Comarca de Ronda Alta" → "Ronda
   Alta") e a **realização** configurada ("Pendente"). Nada mais é guardado
   (réu, sala, status e classe são descartados).
5. As linhas entram na **mesma prévia da importação** (seção acima): novos,
   data mais recente, sem mudança etc. A comarca passa pela correção para a
   lista do órgão (ex.: "Porto Alegre" → "Porto Alegre (0001)"). Nada vem
   marcado (ver *Escolher o que entra*). Só a confirmação grava, e só as
   linhas marcadas; `imported_from` guarda "Pauta do eproc dd/mm/aaaa a
   dd/mm/aaaa (902, 908)".

Quando o eproc não responde ao servidor (fora do ar, bloqueio, demora), a
mensagem diz isso e o mesmo cartão aceita a **página salva** pelo navegador
(Ctrl+S, `.html`): a leitura e o filtro são os mesmos. A página do eproc vem em
windows-1252, e o servidor decodifica conforme o charset.

**Configuração** (Painel Administrativo → Jurimetria → aba Importação → *Busca
de novos júris no eproc*): ligar ou desligar o cartão, endereço da pauta,
competências (código e nome, até 10), palavra procurada e realização dada aos
júris encontrados.

O servidor identifica a consulta com o agente `SIGO-Jurimetria/1.0`. Não há
consulta automática agendada: cada busca é um clique de uma pessoa (1 abertura
de página + 1 consulta por competência).

---

## 9. Abas da página

| Aba | O que faz |
|---|---|
| **Painel** | KPIs, evolução mensal, espécies, realização das sessões, comarcas e promotores |
| **Júris** | Tabela com ordenação, seleção de colunas, paginação, CRUD e ações em massa |
| **Importação** | Assistente de duas etapas descrito acima, em três cartões nesta ordem: **Escolher o arquivo**, **Buscar novos júris no eproc** e **Fim do mês**. A conferência (prévia, marcação e confirmação) abre logo abaixo do cartão que trouxe os júris, recuada com uma linha à esquerda; trazer júris de outro cartão troca a conferência aberta |
| **Relatórios** | Totais/dissoluções, espécies, matérias, ranking de comarcas, atuação por promotor, série mensal, **duração das sessões** e **expediente** |
| **Relatórios dinâmicos** | Tabela dinâmica multi-nível, relatório descritivo e modelos do órgão |

Os relatórios de **duração** e de **expediente** são reagrupáveis pelo usuário —
comarca, promotor, espécie, matéria, mês, ano, vara ou responsável —, porque a
mesma base lida por ângulos diferentes conta histórias diferentes.

Os **filtros do topo valem para todas as abas** — inclusive para o que é
exportado, de modo que o arquivo gerado é sempre igual ao que está na tela.

Ao lado deles fica o botão **Análise**, com as opções da seção 5. A diferença
importa: *filtro* é o que entra no recorte (vale em todas as abas, inclusive na
tabela de júris); *análise* é como o recorte é contado (vale no Painel, nos
Relatórios e nos Relatórios dinâmicos, sem esconder registro nenhum).

Todas as tabelas de relatório são paginadas em **20, 50 ou 100 linhas**, com
navegação entre páginas; a exportação sempre leva o recorte **inteiro**, não
apenas a página aberta.

### Tabela dinâmica

- Até **3 dimensões em Linhas** e **3 em Colunas**, aninhadas
- Até **2 medidas lado a lado**: quantidade, aproveitamento, pontos, dissoluções
- **Mostrar como**: valor, % da linha, % da coluna, % do total geral
- **Subtotais**: automático / só linhas / só total geral / nenhum
- Dimensões incluem **realização**, **expediente**, **faixa de duração**, **hora
  de início**, **turno** e as **colunas do órgão**
- Medidas incluem **duração média** e **tempo total de sessão**
- O desenho do relatório fica **gravado por órgão** no navegador e volta pronto
  no próximo acesso; "Restaurar padrão" desfaz
- A tabela e o descritivo são gerados **sob demanda**, no botão *Gerar*: mexer
  numa dimensão recalculava uma pivot de milhares de células a cada clique, e o
  usuário via o recorte intermediário em vez do que pediu. Quando a configuração
  muda depois da geração, um aviso diz que o que está na tela é o anterior.
  Filtros e opções de análise continuam refluindo na hora — eles dizem QUAIS
  júris entram, e um relatório que ignorasse o filtro em vigor estaria errado.

### Modelos

Um modelo guarda o desenho de um relatório (o cruzamento da tabela dinâmica ou
as opções do descritivo) para reaplicar com um clique. Vivem no Firestore, por
órgão: **qualquer membro usa qualquer modelo**, mas só quem criou — ou quem tem
`configure_jurimetria` — pode editar ou excluir. A checagem é do servidor; a
interface apenas esconde o botão que iria falhar.

Modelos que ficaram no `localStorage` de antes desta mudança são detectados e
oferecidos para migração, um a um, de modo que uma falha no meio não duplique o
que já subiu.

### Estilos do relatório descritivo

Três leitores diferentes, três documentos diferentes — não é só o tamanho:

| Estilo | Para quem | O que produz |
|---|---|---|
| **Formal e objetivo** | quem vai citar o relatório num expediente | prosa em registro formal, frases completas, uma tabela por seção onde ela substitui o parágrafo |
| **Executivo (resumido)** | quem tem trinta segundos | abre com a síntese numérica e entrega tabelas por todos os ângulos, partindo das comarcas |
| **Analítico (detalhado)** | quem vai investigar | cruza as dimensões entre si (comarca × espécie, comarca × matéria, matéria × espécie, promotor × espécie, promotor × matéria, comarca × matéria × espécie e outros) e comenta concentração, dispersão e casos extremos |

Sobre a mesma base de teste, os três produzem respectivamente 752 / 1.055 /
2.057 palavras e 7 / 14 / 19 tabelas.

O cálculo (`buildPivot`) contabiliza cada grupo **uma vez** e propaga para os
prefixos de linha e coluna, então os subtotais de todos os níveis saem sem
varrer os dados de novo.

### Exportação

Seis formatos, todos gerados no navegador e sem dependência nova:

| Formato | Como |
|---|---|
| Excel `.xlsx` | `xlsx` (já usado na plataforma) |
| PDF `.pdf` | `jspdf` + `jspdf-autotable` |
| Word `.doc` | HTML com media type do Word — abre editável |
| Markdown `.md` | Tabela em texto |
| CSV `.csv` | Separador `;`, com BOM |
| JSON `.json` | Dados brutos |

Todo texto exportado passa por `sanitizeCellValue`, que neutraliza injeção de
fórmulas em planilhas (mesma mitigação de `lib/tableExport.js`).

O recorte, o critério de contagem e o aviso de vários réus saem no subtítulo do
PDF, Word e Markdown e, no Excel, numa aba **Observações**. Na base de júris,
a coluna da espécie traz o resultado de cada réu (`réu 1 | réu 2`) e a coluna
**Réus** (oculta por padrão na tabela) traz a quantidade. O CSV leva só os
dados, sem observação.

---

## 10. Permissões

| Ação | Quem pode |
|---|---|
| Ver a página, cadastrar, editar, importar, buscar no eproc | Qualquer membro do órgão |
| Excluir júris (individual ou em massa) | `delete_records` (criador sempre) |
| Configurar listas, pontuação e colunas | `configure_jurimetria` (criador sempre) |
| Ligar/desligar o módulo no órgão | `manage_modules` |
| Ligar/desligar a flag na plataforma | Super-admin |

`configure_jurimetria` é delegável pelo criador em
*Painel Administrativo → Atribuições especiais*, como as demais permissões.

---

## 11. Segurança

- **Nenhuma escrita direta do cliente.** `firestore.rules` permite apenas
  leitura de `juris/{id}` para membros do órgão; `allow write: if false`. Todo
  CRUD passa por Cloud Functions, que são as únicas que aplicam a normalização,
  a checagem de duplicidade e a permissão de exclusão.
- **IDOR**: toda função confere `organization_id` do documento contra o
  `organizationId` da requisição antes de alterar ou apagar.
- **Exclusão do órgão**: `juris` entrou em `ORG_SCOPED_COLLECTIONS`
  (`organizations/delete.ts`), então a base e os históricos são removidos junto
  com o órgão, sem deixar documentos órfãos.
- **Teto por chamada**: 500 júris por exclusão/atualização em massa e 20.000
  linhas por importação.
- **Busca no eproc**: o servidor só acessa endereços `https` em domínio
  `.jus.br` (sem porta nem usuário), na configuração e também depois de um
  redirecionamento; a função não grava nada e devolve só os cinco campos da
  importação. Página enviada pelo usuário: até 15 MB, lida como texto (nada é
  executado).

---

## 12. Integração com o resto da plataforma

- **Informações Gerais** — a página de Jurimetria vira uma fonte de métricas
  (`getJurisPageSchema`), com a espécie de resultado no lugar da "fase". O
  admin monta cartões próprios em *Painel Administrativo → Métricas das páginas*.
- **Busca global** (`global_search`) — encontra júris por número do processo,
  comarca ou promotor, e leva direto à aba. Só consulta a coleção quando a flag
  do módulo está ligada.
- **Administração da plataforma** — a visão geral conta os júris junto com as
  demais coleções.
- **Carregamento por aba** (`per_tab_loading`) — os júris só são assinados nas
  abas que precisam deles (*Informações Gerais* e *Jurimetria*).

---

## 13. Mapa dos arquivos

### Frontend

```
src/constants/jurimetria.js                             listas, pesos, campos, helpers
src/lib/jurimetriaEngine.js                             cálculos (funções puras)
src/lib/jurimetriaExport.js                             geração dos 6 formatos
src/lib/jurimetriaFile.js                               base64 + leitura de .docx
src/lib/jurimetriaSelecao.js                            o que entra e substituir/manter na prévia
src/hooks/useJuris.js                                   leitura em tempo real
src/hooks/useJurimetriaPrefs.js                         preferências por órgão (análise,
                                                        paginação, relatórios dinâmicos)
src/services/jurimetriaService.js                       chamadas às Cloud Functions
src/components/organization/JurimetriaControl.jsx       página (abas + filtros)
src/components/organization/jurimetria/…                dashboard, tabela, diálogos,
                                                        importação, relatórios,
                                                        paginação, histórico de datas,
                                                        duração, expediente,
                                                        etiqueta de espécie
src/components/organization/admin/JurimetriaConfiguration.jsx  configuração do órgão
```

### Backend (`functions-v2/src`)

```
shared/jurimetria.ts        defaults, normalização, fuzzy, sanitização
juris/create.ts             cadastro manual (valida duplicidade)
juris/update.ts             edição parcial com histórico
juris/delete.ts             exclusão individual e em massa
juris/bulkUpdate.ts         alteração em massa (vários campos, inclusive realização)
juris/eproc.ts              buscarJurisEproc: consulta a pauta do eproc ou lê a página salva
shared/eprocPauta.ts        leitura do formulário e da tabela da pauta, filtro e configuração
juris/fechamento.ts         jurisFechamento (fila do fechamento do mês) e tribunalRetencao
shared/tribunal/            leitores do eproc logado e das peças, configuração do fechamento
import/fromExcelJuris.ts    importação (preview + commit)
jurimetriaTemplates/manage.ts  modelos de relatório compartilhados no órgão
```

---

## 14. Limites conhecidos

- A leitura carrega **todos** os júris do órgão (sem paginação): os relatórios
  e a tabela dinâmica precisam do conjunto completo para os totais fecharem.
  Acima de ~20.000 júris por órgão vale reavaliar.
- As **preferências de exibição** (opções de análise, tamanho de página, último
  desenho do relatório) ficam no `localStorage` do navegador — não são
  compartilhadas entre usuários nem entre dispositivos. Os **modelos**, ao
  contrário, vivem no banco e são do órgão.
- A **duração** e o **expediente** dependem dos dois horários preenchidos. Numa
  base importada de planilha antiga só existe a conclusão, então esses
  relatórios só ganham densidade à medida que os inícios forem informados — o
  que cada relatório declara abertamente, em vez de fingir uma média sobre três
  registros.
- A **busca no eproc** depende do formato da página pública do TJRS. Se o
  eproc mudar os títulos das colunas ou o formulário, a busca para com a
  mensagem "formato que o SIGO não reconhece" (nunca importa dado errado). A
  consulta direta do servidor só foi testada contra um eproc simulado e com a
  página real salva; se o TJRS recusar acessos vindos da nuvem, o caminho é a
  página salva.
- A leitura de `.docx` depende de `DecompressionStream` (Chrome/Edge 103+,
  Firefox 113+). Safari mais antigo cai no aviso da interface.
- **Vários réus**: o fechamento do mês pelo eproc logado e a busca na pauta
  ainda trazem um resultado geral por júri; o resultado de cada réu vem da
  planilha ou do cadastro. Sem a coluna `Réu`, duas linhas da mesma sessão com
  o mesmo resultado e sem observações diferentes são lidas como repetição, não
  como dois réus (use a coluna `Nº de réus`).
