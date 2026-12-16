# Extensão “SIGO — leitor do eproc e do SIM” (Edge e Chrome)

Modo **extensão** do fechamento do mês da Jurimetria (`docs/AUTOMACOES_TRIBUNAL.md`). Alternativa ao Conector de
PC para quem não pode instalar o conector: a pessoa entra no eproc numa aba do navegador, deixa a tela do SIGO aberta,
e a extensão lê um júri por vez com o login dela.

Desde a 1.1.0 também serve à **Entrada do SIM** (1.1.2: login conferido só pelo campo de senha visível, sessão mantida com `sim_manter` e espera ajustável para o SIM lento) (`docs/ENTRADA_SIM.md`, `sim.mjs`): com o login que a pessoa já fez
no SIM, abre numa aba de fundo a lista de Tarefas (rola o quadro da lista até carregar toda), a página de um PGEA e os
documentos dos eventos (só do mesmo endereço do SIM, link de download), e devolve **o texto** à tela do SIGO. Aqui é
diferente do eproc: a tela manda esse texto ao servidor do SIGO, que monta a proposta e não o grava (os leitores do
SIM ficam no servidor, para não exigir nova versão da extensão a cada ajuste). Só consulta: não clica em nada que
altere o SIM. Pedidos: `sim_estado`, `sim_lista`, `sim_pagina`, `sim_baixar`. Host `sistemas.mp.rs.gov.br` no pacote;
outro SIM em `https://*.gov.br` ou `https://*.mp.br` só com “Permitir este endereço” no ícone.

## Como funciona (para a TI)

- **Não fala com o SIGO.** Quem conduz é a tela do SIGO (com o login da pessoa no SIGO): reserva o júri, pede à
  extensão e entrega o resultado. A extensão não tem senha, token nem credencial do SIGO e não guarda nada (só, na
  sessão do navegador, o endereço do eproc pedido e se já abriu a aba).
- **Só consulta.** Pesquisa o processo pelo campo de pesquisa rápida, lê a página e só os documentos a partir da sessão
  do júri, com a sessão da pessoa e só do mesmo endereço do eproc. Não preenche nada além da pesquisa, não envia
  formulário de ato, não altera o processo.
- **Documentos ficam no computador.** O texto de HTML e PDF é tirado aqui (PDF num documento fora da tela, com o
  pdf.js empacotado); a tela do SIGO recebe só os campos e trechos curtos. Sem OCR: PDF digitalizado volta sem texto.
- **Onde roda.** A ponte (`ponte.js`) só é injetada em `sigo-caocipp.web.app` e `sigo-caocipp.firebaseapp.com` e só
  aceita mensagens da própria janela. O fundo recusa pedidos de qualquer outra página.
- **Permissões.** `scripting` (rodar a leitura na aba do eproc e pôr a ponte nas abas do SIGO já abertas ao
  instalar), `offscreen` (texto de PDF), `storage` (sessão), hosts `eproc1g.tjrs.jus.br`, `eproc2g.tjrs.jus.br` e
  as duas páginas do SIGO. Outro eproc (`https://*.jus.br`) configurado no órgão só é
  liberado pela pessoa, no ícone da extensão (“Permitir este eproc”).
- **Ritmo humano.** Um júri por vez, com o intervalo do órgão (3 a 120 s) e no máximo 4 minutos por júri. Não troca
  o identificador do navegador.

## Montar

`node tools/extensao-eproc/build.mjs` gera a pasta `tools/extensao-eproc/pacote/` e o
`public/laboratorio/sigo-eproc-extensao.zip` (roda sozinho no `npm run build` e no `npm run dev`; não vão ao Git).
O SIGO publicado serve o pacote em `/laboratorio/sigo-eproc-extensao.zip`. `--dev PASTA` gera uma montagem de teste
que aceita o SIGO e o eproc em `http://127.0.0.1` (só para `scripts/e2e-extensao-eproc.mjs`).

Arquivos: `manifest.json`, `fundo.mjs` (service worker, empacota `functions-v2/src/shared/tribunal/lerJuri.ts`),
`pdf.mjs`/`pdf.html` (texto de PDF), `ponte.js`, `janela.html`/`janela.js` (ícone), `CHROMEWEBSTORE.md` (textos da
loja). Ao mudar a versão em `manifest.json`, ajuste `EXTENSAO_MINIMA` em `src/lib/extensaoEproc.js` se a tela passar
a depender da nova versão.

## Instalar

- **Lojas (recomendado):** Chrome Web Store e Microsoft Edge Add-ons, com os textos de `CHROMEWEBSTORE.md`.
  Ainda **não publicada**.
- **Pela TI (política do navegador):** publicar na loja como “não listada” e instalar pela política
  `ExtensionInstallForcelist` (Edge e Chrome) com o identificador da loja.
- **Teste em um computador:** descompactar o .zip, abrir `edge://extensions` ou `chrome://extensions`, ligar o
  modo de desenvolvedor e “Carregar sem compactação”. Redes que bloqueiam o modo de desenvolvedor exigem a loja.

Na 1.0.3 (mínimo exigido pelo cartão, porque os leitores vão dentro da extensão), o documento é lido de dentro do visualizador do eproc. Na 1.0.2, a extensão também baixa por POST na aba do eproc (só a paginação dos eventos, para achar o Evento 1 em processos com mais de 100 eventos). Depois de instalar (1.0.1+), a ponte entra sozinha nas abas do SIGO já abertas e o cartão “Fim do mês” passa a
mostrar “Extensão encontrada” sem recarregar. Se não mostrar, recarregue a tela do SIGO uma vez.

## Limites conhecidos

Testada com Chromium de verdade contra um eproc **sintético**; não testada no eproc real nem no Edge real. Sem OCR.
Se a pessoa fechar a tela do SIGO, a leitura para (o júri reservado volta à fila em 5 minutos).
