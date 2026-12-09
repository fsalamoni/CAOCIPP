# Documentos nas Consultas, Expedientes e Parcerias

Minuta, anexos e documento aprovado dentro do próprio registro, como no
Processo Eletrônico. Ligado por módulo; desligado por padrão.

- Servidor: `functions-v2/src/registros/documentos.ts` (function `registroDocumento`)
- Regras puras e testadas: `functions-v2/src/shared/registroDocumentos.ts`
  (`test/registroDocumentos.test.js`)
- Markdown: `functions-v2/src/shared/markdown.ts`
- E2E nos emuladores: `scripts/e2e-documentos-registros.mjs`

Situação em 30/11/2026: o servidor está pronto (etapa 3). A tela (ficha do
registro, editor, envio, aprovação, Kanban) é a etapa 4.

## Onde ficam

| O quê | Onde |
|---|---|
| Configuração | `organizations/{órgão}.documentosRegistros.{processes\|expedientes\|parcerias}` |
| Documento | `{processes\|expedientes\|parcerias}/{id}/documentos/{doc}`; aditivo de Parceria: `parcerias/{id}/aditivos/{aditivo}/documentos/{doc}` |
| Redação anterior | `.../documentos/{doc}/versoes/{v}` |
| Arquivos | Storage, `registros/{órgão}/{módulo}/{id}[/aditivos/{aditivo}]/{doc}` |

A subcoleção `documentos` não aparece no `firestore.rules`, então o navegador
não a lê nem grava; o `storage.rules` nega tudo fora da área de espera dos
envios. Tudo passa pela function, que confere vínculo ativo com o órgão,
registro do mesmo órgão, fase e atribuição.

## Configuração (por módulo)

Ação `salvarConfig`, só para o criador ou quem tem a atribuição do módulo
(`manage_matters`, `configure_expedientes`, `configure_parcerias`). Fica no
registro de auditoria (`UPDATE_DOCUMENTOS_REGISTROS`).

| Campo | Valores | Padrão |
|---|---|---|
| `enabled` | ligado ou não | desligado |
| `fases_elaboracao` | fases do módulo onde se redige e envia | Em elaboração (Consultas e Expedientes; o Kanban a chama de Em Análise); Em análise (Parcerias) |
| `fases_aprovacao` | fases onde se aprova | Em revisão |
| `quem_redige` | `responsavel` (só o responsável), `equipe` (responsável e quem está lotado com ele numa unidade), `membros` | `equipe` |
| `atribuicoes_redige` | atribuições da Estrutura e equipes que também redigem | nenhuma |
| `quem_aprova` | `gestor` (gestor de uma unidade onde o responsável está lotado), `decisoria` (função decisória dada em Membros, ou gestor de unidade que decide, como o gabinete), `membros` | `gestor` |
| `atribuicoes_aprova` | atribuições que também aprovam | nenhuma |
| `assinatura` | `nao`, `opcional` (quem aprova escolhe), `obrigatoria` | `opcional` |

Quem configura o módulo (e o criador) redige e aprova sempre que a fase
permite. Na fase de aprovação, quem aprova também ajusta a minuta e insere
anexos, como no Processo Eletrônico. A fase é a calculada pelo Kanban
(`calculateStatus`, `calculateParceriaStatus`), do registro ou do aditivo.

## O que se faz

| Ação | Quem | O que acontece |
|---|---|---|
| `listar` | qualquer membro | Documentos com o rótulo, a fase, a regra e o que a pessoa pode fazer |
| `criarMinuta` | quem redige | Minuta no editor (JSON do editor, saneado; no banco até 700 KB, acima disso compactado no Storage). Em Consultas, Expedientes e Parcerias, com `assistente: <id da análise preliminar>` (função reservada), o texto vem da própria análise e a minuta leva o selo `assistente` (ANALISE_PRELIMINAR.md, seções 8 e 10; a análise tem de ser do mesmo módulo e registro) |
| `upload` | quem redige | Arquivo até 50 MB como **minuta** ou **anexo**. O original fica intacto (SHA-256 do original; gzip sem perda quando economiza 5%) e ganha uma versão de leitura em PDF. O texto é lido uma vez, na entrada, em páginas e blocos, e guardado com gzip em `{caminho}.texto.json.gz` (`texto_path`, `texto_caracteres`; o `listar` devolve `texto_caracteres`), para a análise preliminar e o acervo não relerem o arquivo; se a leitura falhar, o envio segue sem ele |
| `converter`, `paraEditor` | quem redige | Traz um arquivo, ou a minuta enviada, para o editor, sem gravar |
| `editarMinuta` | quem redige | Salva o texto. Arquivo aberto no editor vira texto e o original fica como versão anterior; texto de outra pessoa também fica guardado. Se a minuta estava devolvida, a devolução vai para `correcao_anterior` |
| `ordenarAnexos` | quem redige | Nova ordem, com todos os anexos uma vez cada |
| `excluir` | quem inseriu, quem aprova ou quem configura | Só o que não foi aprovado. Os anexos que ficam voltam a 1, 2, 3 |
| `aprovar` | quem aprova | A minuta vira **documento aprovado** e não muda mais. Com assinatura (regra do órgão), grava a assinatura eletrônica simples (Lei 14.063/2020, art. 4º, I): conta, data, SHA-256 do conteúdo e um código. Minuta do assistente ainda sem alteração exige `revisei: true` |
| `devolver` | quem aprova | Pede correção com o motivo; a minuta segue editável |
| `baixar` | qualquer membro | `original` (arquivo enviado, byte a byte), `pdf`, `docx`, `md`, `json`, `txt` |

Cada ato entra no histórico do registro (`activity_log` e `history`).

## Rótulos

- **Minuta**: o PDF da minuta do editor sai com a marca d'água MINUTA.
- **Documento aprovado** ou **Documento aprovado e assinado**: o PDF do
  editor traz o bloco de assinatura; o do arquivo enviado ganha, no fim, uma
  folha com quem assinou, quando, o SHA-256 do original e o código (o arquivo
  original não muda).
- **Anexo n de N**, na ordem definida.

O nome do arquivo baixado leva o rótulo na frente (ex.: `Anexo 2 de 3 - Ofício.pdf`).

## Formatos

- Documento do editor: PDF (com o papel timbrado do órgão configurado no
  Processo Eletrônico, se houver), Word, Markdown, JSON (metadados e o
  conteúdo do editor) e texto.
- Arquivo enviado: o original; PDF (o próprio PDF, ou a versão de leitura);
  Word (o próprio .docx, ou convertido); Markdown, JSON e texto convertidos
  pelo mesmo conversor do editor. Se a conversão falhar, a mensagem pede o
  original.

## Exclusões

Excluir o registro, o aditivo ou o órgão apaga também os arquivos (os
documentos do banco já saíam com o `recursiveDelete`). Limpar os dados do
órgão (só Consultas) apaga os arquivos das Consultas.

## Na tela

- **Painel Administrativo → Consultas, Expedientes ou Parcerias**: cartão
  "Documentos: minuta, anexos e aprovação" (`admin/RegraDocumentos.jsx`) com a
  chave do módulo, as fases de elaboração e de aprovação, quem redige, quem
  aprova, as atribuições extras (com as atribuições já usadas na Estrutura e
  equipes como sugestão) e a assinatura. Salva pela ação `salvarConfig`.
- **Editar Consulta, Editar Expediente e Editar Parceria**: aba **Documentos**
  (`DocumentosDoRegistro.jsx`). Aparece quando o módulo está ligado ou quando o
  registro já tem documentos (desligar não esconde o que existe). Mostra a fase,
  o que a pessoa pode fazer e os botões Redigir minuta (editor do Processo
  Eletrônico), Enviar minuta e Inserir anexos (vários de uma vez). Em cada
  documento: Ver (PDF), Baixar (formatos), Editar ou Abrir no editor, Aprovar
  (com a caixa de assinar quando a regra é opcional), Devolver com o motivo,
  Excluir e as setas de ordem dos anexos. Cada aditivo de Parceria tem a sua
  seção "Documentos do aditivo" dentro da aba do aditivo.
- **Kanban**: o card mostra o resumo gravado no registro (`documentos_resumo`:
  minutas, em correção, aprovados, anexos), sem ler os documentos.
- Teste de tela: `scripts/e2e-documentos-registros-tela.mjs` (regra salva,
  anexo enviado pela aba, resumo no card).

## Avisos

Sino da plataforma, tipo `documento_registro` (`registros/avisosDocumentos.ts`).
Quem desliga "Avisar sobre minutas" no sino (`notificationPreferences.documentos`)
não recebe. O clique abre o módulo do registro.

| Quando | Quem recebe |
|---|---|
| A edição do registro (ou do aditivo) o leva a uma fase de aprovação e há minuta por aprovar (`updateProcess`, `updateExpediente`, `updateParceria`, `updateAditivo`) | Quem aprova pela regra. Quem configura o módulo só recebe se a regra não apontar ninguém |
| Minuta redigida ou enviada já na fase de aprovação | Quem aprova, como acima |
| Minuta devolvida, com o motivo | Quem inseriu a minuta |
| Minuta devolvida e corrigida | Quem devolveu |
| Minuta aprovada (e assinada) | Quem inseriu a minuta |

Quem fez o ato não recebe o próprio aviso. Aviso que falha não desfaz o ato.

## Conferência da assinatura

Ao aprovar com assinatura, o código vai para `secVerificacao/{código}`, a mesma
coleção da conferência do Processo Eletrônico, com `registro: { tipo, aditivo,
doc_path }`. A página pública **/Conferir?c=código** mostra "Documento
autêntico, aprovado e assinado", o tipo e o número do registro, o título, quem
aprovou e quando, a assinatura e o SHA-256; avisa se o registro (ou o documento)
foi excluído depois. Para arquivo enviado, a pessoa compara o original no
próprio navegador. O PDF do documento assinado traz o código e o endereço:
no bloco de assinatura (texto do editor) ou na folha de assinatura no fim
(arquivo enviado).

## Limites conhecidos

- Os avisos saem só no sino, sem e-mail.
- Mudar a fase direto no Firestore (fora das funções de edição) não avisa.
- A retenção e a anonimização do órgão não olham os documentos.
- Excluir o órgão mantém os registros de conferência (como no Processo
  Eletrônico); a conferência passa a dizer que o registro foi excluído.
