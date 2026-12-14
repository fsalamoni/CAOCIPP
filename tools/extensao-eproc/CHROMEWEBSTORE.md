# Loja — SIGO — leitor do eproc e do SIM

Última atualização: 14/12/2026 · versão 1.1.1 · **não publicada**. Vale para a Chrome Web Store e para o Microsoft
Edge Add-ons. Pacote: `public/laboratorio/sigo-eproc-extensao.zip` (gerado por `node tools/extensao-eproc/build.mjs`;
o .zip não leva este arquivo).

## Ficha

- **Nome:** SIGO — leitor do eproc e do SIM
- **Resumo (até 132 caracteres):** Lê o eproc e o SIM com o seu login, quando a tela do SIGO pede, para você conferir e registrar no SIGO.
- **Categoria:** Produtividade (Ferramentas)
- **Idioma:** Português (Brasil)
- **Visibilidade sugerida:** Não listada (uso interno do órgão; a TI instala por política).
- **Descrição:**

  Para quem usa o SIGO no Ministério Público: ao fechar o mês da Jurimetria, a extensão abre no eproc, um por vez,
  os processos dos júris que ainda estão pendentes no SIGO e lê a sessão do júri, a ata, a sentença e a denúncia.
  Ela propõe realização, resultado, promotor(a), horário de término e matéria, cada um com o trecho de onde saiu,
  para a pessoa conferir no SIGO antes de qualquer gravação.

  - Usa o login que você já fez no eproc nesta janela; nunca pede nem guarda senha.
  - Só consulta: pesquisa o processo e lê; não preenche nem envia nada no eproc.
  - Os documentos ficam no seu computador; o SIGO recebe só os campos e trechos curtos.
  - Um processo por vez, no intervalo definido pelo órgão.
  - Funciona só com a tela do SIGO aberta; em qualquer outro site ela não faz nada.

  No SIM (sistema do MPRS), quando a pessoa clica em “Buscar no SIM” no SIGO, a extensão lê a lista de Tarefas e
  os PGEAs novos, com o login que a pessoa já fez no SIM, e entrega o texto à tela do SIGO, que propõe o registro
  como consulta ou expediente para a pessoa conferir e salvar. Só lê; não altera nada no SIM.

## Justificativa das permissões

| Permissão | Por quê |
| --- | --- |
| `scripting` | Pesquisar o processo pelo campo de pesquisa rápida e ler a página e os documentos na aba do eproc em que a pessoa já entrou. |
| `offscreen` | Tirar o texto dos PDFs do processo no próprio computador, fora da tela, sem enviar o arquivo a lugar nenhum. |
| `storage` | Lembrar, só durante a sessão do navegador, qual endereço do eproc o SIGO pediu, se a aba do eproc já foi aberta e qual aba de fundo é a do SIM. |
| Host `https://eproc1g.tjrs.jus.br/*`, `https://eproc2g.tjrs.jus.br/*` | Os sistemas do tribunal que a extensão lê, com a sessão da pessoa. |
| Host `https://sigo-caocipp.web.app/*`, `https://sigo-caocipp.firebaseapp.com/*` | As páginas do SIGO, onde a ponte já roda; o host só serve para pôr a ponte nas abas do SIGO que estavam abertas na hora de instalar ou atualizar. |
| Host `https://sistemas.mp.rs.gov.br/*` | O SIM do MPRS: lista de Tarefas, página do PGEA e documentos, com a sessão da pessoa. |
| Host opcional `https://*.jus.br/*`, `https://*.gov.br/*`, `https://*.mp.br/*` | Outro eproc ou outro SIM configurado pelo órgão; só é liberado quando a pessoa clica em “Permitir este endereço” no ícone. |
| Script de conteúdo em `sigo-caocipp.web.app` e `sigo-caocipp.firebaseapp.com` | Ponte com a tela do SIGO que conduz a leitura; não lê nem altera nada nessas páginas. |

**Código remoto:** nenhum. Todo o código vai no pacote.

**Finalidade única:** ler, no eproc e no SIM em que a pessoa já entrou, o que a tela do SIGO pede (resultado dos júris; tarefas e PGEAs novos) e devolver à
essa tela para conferência antes de qualquer registro.

## Privacidade (formulário de uso de dados)

- Coleta dados pessoais? Lê, só no computador, o conteúdo de processos judiciais que a pessoa já pode ver no eproc
  (pode conter nomes). Entrega à tela do SIGO aberta pela própria pessoa só os campos e trechos curtos do júri pedido.
  No SIM, entrega o texto da lista de Tarefas e dos PGEAs pedidos; o servidor do SIGO (do órgão) usa esse texto para
  montar a proposta e não o grava.
- Não vende, não usa para publicidade, não transfere a terceiros, não usa para crédito.
- Não guarda dados: nada é gravado além do endereço do eproc pedido, na memória da sessão do navegador.
- Política: `https://sigo-caocipp.web.app/laboratorio/extensao-privacidade.html`

## Imagens

- Ícones 16, 48 e 128 gerados pelo build.
- Faltam: pelo menos 1 captura 1280×800 (sugestão: cartão “Fim do mês” lendo e a janela do ícone) e, no Edge, o
  logotipo 300×300.

## Histórico

- 1.0.0 (07/12/2026): primeira versão.
- 1.1.0 (14/12/2026): Entrada do SIM (lista de Tarefas, PGEA e documentos do SIM).
- 1.1.1 (14/12/2026): documento HTML do SIM lido no charset que o SIM informa (ISO-8859-1 ou UTF-8).
