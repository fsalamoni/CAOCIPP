# Importação de dados: a data mais recente prevalece

Regra das importações de planilha do SIGO que atualizam registros já
existentes. **Exceção: a Jurimetria** (desde 18/12/2026), onde a última planilha
prevalece por padrão diante do que já está gravado, com escolha de manter (ver
"Jurimetria" abaixo e `JURIMETRIA.md`, seção 8). Código central: `functions-v2/src/shared/maisRecente.ts` (servidor)
e `consolidar` em `src/lib/importarBase.js` (Fluxo Recursal, no navegador).

---

## 1. A regra, em linguagem simples

Quando o mesmo registro aparece mais de uma vez — repetido na própria planilha,
em abas diferentes ou já gravado no SIGO por uma importação anterior —:

1. **O estado atual é o da data mais recente**, não o da última planilha
   importada. A ordem em que os arquivos entram não muda o resultado.
2. **Dado de data mais antiga vira fato anterior**: fica registrado dentro do
   registro (no histórico), mesmo que a planilha dele chegue depois.
3. **Dado mais antigo nunca sobrescreve**: só completa campos que estão vazios.
4. **Reimportar a mesma planilha não repete** os fatos já registrados.

Exemplo da Jurimetria: um processo tem júri remarcado em 10/05 e cancelado em
01/03 (planilha de maio) e realizado em 20/08 (planilha de agosto). Importe as
duas em qualquer ordem: o júri fica **realizado em 20/08**, e o histórico de
datas mostra "cancelado em 01/03" e "redesignado de 10/05 para 20/08".

## 2. O que é a "data do dado"

É a data mais recente que a linha traz, entre as colunas de data do módulo:

| Módulo | Colunas que datam a linha | Chave do registro |
|---|---|---|
| Jurimetria | Data do júri | Número do processo (só dígitos) |
| Consultas | Entrada, distribuição, início da análise, remessa e devolução da revisão, arquivamento | Número + data de entrada |
| Expedientes | As mesmas das Consultas | Número + data de entrada |
| Parcerias | Assinatura, termo final, aviso de renovação | PGEA |
| Panorama | Todas as colunas do tipo "data" da base | Coluna com papel "Identificador" |
| Fluxo Recursal (Importar a base) | Colunas ligadas a campos de data do tipo e colunas com "data" no nome | Número do processo judicial (só dígitos) |

Comparação (`compararComAtual`): linha **sem data** não prevalece sobre registro
com data; linha **com data** prevalece sobre registro sem data. **Mesma data**:
vale o comportamento de antes de cada módulo (política "Preservar o banco" ou
"Atualizar com a planilha" na Jurimetria e no Panorama; a linha vale nas
Consultas, Expedientes e Parcerias). Empate dentro do mesmo arquivo: vale a linha
mais abaixo.

## 3. Como cada módulo aplica

### Jurimetria (`import/fromExcelJuris.ts`)

**Desde 18/12/2026 a última planilha prevalece diante do banco** (pedido do
Flavio). Dentro do mesmo arquivo continua valendo a data mais recente; diante do
que já está gravado, a planilha substitui por padrão, com escolha de manter.

- Processo repetido no arquivo **não é inválido**: a linha de data mais recente
  é a candidata; as outras ficam como **Fatos anteriores** (`historico`).
- Diante do banco, três situações em que a planilha diverge do gravado:
  **conflito** (mesma data), **data mais recente** (`mais_recente`) e **data
  mais antiga** (`mais_antiga`). Em todas, o padrão do órgão
  (`importDecisao`, default `substituir`) vale em bloco, e a pessoa escolhe
  substituir ou manter um a um na prévia; a planilha também pode trazer a coluna
  `Substituir` (sim/não) por linha.
  - **Substituir**: os dados da planilha passam a valer, seja qual for a data;
    o estado gravado vai ao histórico de datas.
  - **Manter**: o júri fica como está, só completa campos vazios que não são da
    sessão (`JURI_CAMPOS_DA_SESSAO`: data, realização, resultado, horários,
    observações, resultados por réu), e a linha da planilha entra no histórico de
    datas quando a data é outra.
- Chamada antiga, sem a decisão por linha (`manter`), segue a regra anterior:
  data mais recente substitui, data mais antiga vira fato anterior e conflito
  segue a política "Preservar o banco" / "Atualizar com a planilha".
- Cada fato anterior entra em `date_history` (`historicoDosFatos`, em
  `shared/jurimetria.ts`): em ordem cronológica, cada fato aponta para a data
  seguinte; o cancelado aponta para "sem data". A justificativa diz de onde veio
  ("Fato anterior ("maio.xlsx", linha 3): júri de 10/05/2026, redesignado").
  Fato já presente no histórico (mesma data e situação) não se repete, e fato da
  mesma data do estado atual é a mesma sessão e não entra.
- Integridade (dez/2026): célula vazia não informa nada (realização vazia não
  vira `realizado`, sim/não vazio não vira "não"); realização fora da lista
  recusa a linha; espécie, comarca e matéria só são trocadas por uma opção da
  lista quando há **um** candidato claro, senão ficam como vieram e vão para a
  aba *Avisos*; fato anterior sem situação fica "situação não informada".
  Detalhes em `JURIMETRIA.md`, "Normalização automática".
- A tela mostra os cartões "Conflitos", "Data mais recente", "Data mais
  antiga", "Fatos anteriores" e "Outros réus" (linhas da mesma sessão que viram
  mais um réu do júri), as linhas de cada um e, no resultado, quantos fatos foram
  registrados. O histórico de datas (ficha do júri e edição) ordena os fatos de
  uma mesma importação pela data do júri.

### Consultas, Expedientes e Parcerias (`import/fromExcel*.ts`)

Usam `decidirLinha`:

- Registro novo: cria, como antes.
- Linha de data **igual ou mais recente**: vale a linha, como antes. Se for mais
  recente, os valores que ela substitui ficam no histórico do registro como
  "Fato anterior (valores anteriores no SIGO, data …)".
- Linha de data **mais antiga**: só completa campos vazios (o status é
  recalculado com o resultado) e o que ela trazia de diferente vai ao histórico
  como "Fato anterior (planilha, linha N, data …)".
- O mesmo registro repetido no arquivo não é mais gravado duas vezes: cada linha
  é comparada com o que a importação já gravou antes dela.
- A mensagem final informa quantas linhas valeram pela data mais recente e
  quantas, mais antigas, ficaram só no histórico.

### Panorama (`panorama/importar.ts`)

- Mesmas situações da Jurimetria ("Data mais recente" e "Fatos anteriores"),
  com a data da linha tirada das colunas do tipo "data".
- Identificador repetido no arquivo deixou de ser inválido; as linhas mais
  antigas completam o que a mais recente deixou vazio.
- Os fatos anteriores (e os valores substituídos pela data mais recente) entram
  no `activity_log` do registro, com texto estável: reimportar não repete.
- Base sem coluna de data: nada muda (tudo é "mesma data").

### Fluxo Recursal, "Importar a base" (`src/lib/importarBase.js`)

- `consolidar(abas, camposData)` lê as linhas de cada processo da data mais
  recente para a mais antiga: o primeiro valor não vazio de cada dado vale, e a
  situação/fase/responsável de data mais recente decide primeiro, seja qual for
  a ordem das abas. Sem datas, vale a ordem das abas, como antes.
- O histórico do caso (que vai aos autos) fica em ordem cronológica, com a data
  de cada linha.

## 4. O que não muda

- **Célula vazia nunca apaga** dado gravado.
- Nada é apagado nem recriado: a regra só decide o que prevalece e registra o
  resto.
- **Fluxo Recursal, processos já importados**: reimportar a base continua
  deixando de fora o processo que já está no SIGO (ele tramita no Processo
  Eletrônico, que passa a ser a fonte). A regra vale para as linhas do arquivo.
- **Fluxo Recursal, "Importar casos"**: a chave inclui a data de envio, então
  cada envio é um caso; a mesma linha repetida continua de fora.
- **Listas do órgão** e **Páginas personalizadas**: não têm data do dado nem
  atualizam registros existentes; a regra não se aplica.

## 5. Testes

- `functions-v2/test/maisRecente.test.js` — datas, comparação, agrupamento,
  `decidirLinha` e o histórico do júri.
- `functions-v2/test/importIntegridade.test.js` — realização, espécie ambígua,
  listas, horário do Excel e fatos sem situação.
- `scripts/e2e-importacao-integridade.mjs` — planilha com tipos reais do Excel
  contra o emulador: nada inventado na gravação.
- `src/lib/importarBase.test.js` — consolidação do Fluxo Recursal pela data.
- `scripts/e2e-data-mais-recente.mjs` — Jurimetria, Consultas e Panorama contra
  o emulador do Firestore:
  `npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-data-mais-recente.mjs"`.
