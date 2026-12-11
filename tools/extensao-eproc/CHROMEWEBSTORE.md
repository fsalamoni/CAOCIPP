# Loja — SIGO — leitor do eproc

Última atualização: 07/12/2026 · versão 1.0.0 · **não publicada**. Vale para a Chrome Web Store e para o Microsoft
Edge Add-ons. Pacote: `public/laboratorio/sigo-eproc-extensao.zip` (gerado por `node tools/extensao-eproc/build.mjs`;
o .zip não leva este arquivo).

## Ficha

- **Nome:** SIGO — leitor do eproc
- **Resumo (até 132 caracteres):** Lê no seu computador os júris do mês no eproc, com o seu login, e entrega ao SIGO só os campos e trechos para conferir.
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

## Justificativa das permissões

| Permissão | Por quê |
| --- | --- |
| `scripting` | Pesquisar o processo pelo campo de pesquisa rápida e ler a página e os documentos na aba do eproc em que a pessoa já entrou. |
| `offscreen` | Tirar o texto dos PDFs do processo no próprio computador, fora da tela, sem enviar o arquivo a lugar nenhum. |
| `storage` | Lembrar, só durante a sessão do navegador, qual endereço do eproc o SIGO pediu e se a aba do eproc já foi aberta. |
| Host `https://eproc1g.tjrs.jus.br/*`, `https://eproc2g.tjrs.jus.br/*` | Os sistemas do tribunal que a extensão lê, com a sessão da pessoa. |
| Host `https://sigo-caocipp.web.app/*`, `https://sigo-caocipp.firebaseapp.com/*` | As páginas do SIGO, onde a ponte já roda; o host só serve para pôr a ponte nas abas do SIGO que estavam abertas na hora de instalar ou atualizar. |
| Host opcional `https://*.jus.br/*` | Outro eproc de tribunal configurado pelo órgão; só é liberado quando a pessoa clica em “Permitir este eproc” no ícone. |
| Script de conteúdo em `sigo-caocipp.web.app` e `sigo-caocipp.firebaseapp.com` | Ponte com a tela do SIGO que conduz a leitura; não lê nem altera nada nessas páginas. |

**Código remoto:** nenhum. Todo o código vai no pacote.

**Finalidade única:** ler, no eproc em que a pessoa já entrou, os dados de resultado dos júris pedidos pela tela do
SIGO e devolvê-los a essa tela para conferência.

## Privacidade (formulário de uso de dados)

- Coleta dados pessoais? Lê, só no computador, o conteúdo de processos judiciais que a pessoa já pode ver no eproc
  (pode conter nomes). Entrega à tela do SIGO aberta pela própria pessoa só os campos e trechos curtos do júri pedido.
- Não vende, não usa para publicidade, não transfere a terceiros, não usa para crédito.
- Não guarda dados: nada é gravado além do endereço do eproc pedido, na memória da sessão do navegador.
- Política: `https://sigo-caocipp.web.app/laboratorio/extensao-privacidade.html`

## Imagens

- Ícones 16, 48 e 128 gerados pelo build.
- Faltam: pelo menos 1 captura 1280×800 (sugestão: cartão “Fim do mês” lendo e a janela do ícone) e, no Edge, o
  logotipo 300×300.

## Histórico

- 1.0.0 (07/12/2026): primeira versão.
