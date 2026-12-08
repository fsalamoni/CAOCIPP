# Legislação dentro do SIGO

Acervo de legislação da plataforma, consultado por artigo: a tela **Legislação**, a ferramenta
**Consultar a legislação** do assistente do Laboratório e a conferência das citações de lei nas respostas e
minutas. Pedido do Flavio de 08/12/2026, a partir do repositório
[criptogus/juridico-open](https://github.com/criptogus/juridico-open) (MIT). As etapas estão em
`docs/LABORATORIO.md`, seções 6.84 e 6.85.

## O que tem no acervo

| Parte | Normas | Com texto compilado | Artigos |
|---|---|---|---|
| Federal (Constituição, leis ordinárias e complementares, decretos-lei, leis delegadas) | 29.413 | 2.258 | 168.089 |
| Estadual do RS | 37.100 | 1 | 179.242 |
| Súmulas e temas do STF e do STJ (súmulas, súmulas vinculantes, repercussão geral, repetitivos) | 4.415 | 1.385 | (texto corrido) |

Contado no índice montado em 08/12/2026 (70.928 normas, 347.388 trechos indexados).

- **Fonte:** projeto aberto [ctresb/leis](https://github.com/ctresb/leis), licença MIT, numa versão fixa
  (commit em `servicos/legislacao/ACERVO`; as pastas usadas em `servicos/legislacao/PASTAS`). Texto de lei e de
  decisão judicial não tem direito autoral (Lei 9.610/1998, art. 8º, IV); a licença MIT cobre a organização dos
  arquivos e vai junto no índice (`LICENSE` do acervo).
- **Complementos:** normas que vieram incompletas no acervo são trocadas pelo texto atualizado de fonte oficial
  (`servicos/legislacao/complementos.json`). Hoje: Lei 14.133/2021, da página "norma atualizada" da Câmara dos
  Deputados e, se ela não responder (não respondeu ao GitHub Actions em 08/12/2026), do Planalto (`alternativas`).
  Cada fonte tem 2 tentativas de 60 s; a usada fica no campo `fonte` da norma. O workflow falha se nenhuma fonte
  servir ou se o texto baixado tiver menos artigos que o mínimo do arquivo.
- **Não tem:** decretos, portarias, instruções normativas, leis municipais, legislação de outros estados,
  acórdãos. Não achar uma norma aqui não prova que ela não existe, e as telas e o assistente dizem isso.

## Limites do texto (por que todo texto vem com aviso)

- **Redação original x compilada:** a maior parte das leis federais está na redação original, sem as alterações
  posteriores. Cada norma é marcada (`compilada`), e todo texto mostrado ou enviado ao modelo vem com o aviso
  "redação ORIGINAL, sem as alterações posteriores" ou "texto com as alterações (compilado)", e "conferir
  vigência e redação na fonte oficial".
- **Revogação:** vem do campo `revogada`/`situacao` do acervo, que nem toda norma preenche. Norma revogada aparece
  com o selo e o aviso; norma sem a marcação pode estar revogada.
- **Artigo inexistente:** só é afirmado quando o texto é compilado e tem artigos. Na redação original, um artigo
  acrescentado depois (ex.: "337-E") pode existir sem estar no texto, e o aviso diz isso.
- **Atualização:** o acervo não se atualiza sozinho. Para trazer uma versão nova, troque o commit em
  `servicos/legislacao/ACERVO` (e rode os testes); o workflow monta o índice de novo.

## Como funciona

- **Serviço `sigo-legislacao`** (Cloud Run, privado, `servicos/legislacao/`): servidor em Python só com a
  biblioteca padrão, que lê um índice SQLite (FTS5, sem acento) só para leitura. Nada sai dele para a internet e ele
  não guarda o que recebe.
  - `POST /buscar {consulta, limite?, uf?, esfera?, excluir_revogadas?}`: entende "art. 75 da Lei 14.133/2021",
    "Lei 8.429/92, art. 11", "CF art. 37", "Súmula Vinculante 13"; com lei e artigo, vai direto ao artigo; sem
    isso, busca por palavras (todas; se nada, qualquer uma), com texto compilado na frente. Norma citada pelo número
    que não está no acervo, ou artigo que ela não tem, dá resposta vazia (desde 08/12/2026): antes a busca caía nas
    palavras e trazia outras leis, que pareciam a norma pedida.
  - `POST /ler {caminho, artigo?}`: o artigo inteiro (todas as ocorrências do número, quando a norma tem anexo ou
    texto repetido) ou o começo da norma (até 60 mil caracteres) com a lista dos artigos.
  - `POST /conferir {citacoes:[{tipo, numero, ano?, artigo?, uf?}]}`: para cada citação, `confirmado`,
    `artigo_nao_encontrado` (só em texto compilado), `nao_confirmado` ou `norma_nao_encontrada` (até 60).
  - `GET /info` (versão do acervo e contagens) e `GET /saude`.
- **Montagem** (`servicos/legislacao/indexar.py`): lê o cabeçalho YAML de cada arquivo, corta o texto por artigo
  ("Art. 1º", "Art. 1º-A", "Art. único"; linhas que começam com aspas, de texto citado, não abrem artigo), guarda a
  versão, a fonte e o resumo de cada norma. `baixar_acervo.sh` baixa só as pastas da lista;
  `baixar_complementos.py` baixa os complementos (só https).
- **Functions:** `chamarLegislacao` em `functions-v2/src/shared/servicosDocumento.ts` (mesma chamada autenticada
  dos outros serviços; serviço fora do ar = `null`, nada quebra). O texto que vai ao modelo, o link da tela e a
  leitura das citações ficam em `functions-v2/src/shared/labLegislacao.ts`.

## Onde aparece

- **Tela Legislação** (`/Legislacao`, `src/pages/Legislacao.jsx`; item no menu lateral para quem é membro de algum
  órgão): busca com o filtro "Só leis do RS", resultados com o selo da versão e de revogada, e o texto do artigo ao
  lado (no computador) ou abaixo (no celular), com o aviso, o link da fonte oficial e a lista de artigos da norma.
  O endereço guarda a busca e o artigo aberto (`?q=…&caminho=…&artigo=…`), e é o link que o assistente põe na
  fonte. Sem o serviço, a tela diz que a legislação não está no ar.
  - Function `legislacao` (`functions-v2/src/laboratorio/legislacao.ts`): exige conta e vínculo ativo com algum
    órgão (o acervo é público, mas o serviço não é aberto à internet).
- **Ferramenta do assistente:** grupo **Consultar a legislação** (`legislacao`) nas ferramentas do perfil, com as
  operações `legislacao_buscar {texto, uf}` e `legislacao_ler {caminho, artigo}`. O resultado vira fonte numerada,
  com o aviso da versão. Vale em todo órgão quando o serviço está no ar (não depende de módulo). Perfis salvos antes
  ganham a ferramenta ligada uma vez (`ferramentas_v` = 2 em `shared/labPerso.ts`); se quem configura desligar
  depois, fica desligada.
- **Conferência das citações** (`avisosLegislacao` em `functions-v2/src/laboratorio/ferramentas.ts`): na checagem
  da peça do assistente (com o serviço no ar) e na minuta da Análise preliminar, as citações "art. X da Lei N/AAAA"
  e "Lei N/AAAA, art. X" do texto vão ao `/conferir`; artigo que não existe no texto compilado e lei marcada como
  revogada viram avisos ("confira:"). Só avisa, nunca bloqueia; lei já avisada pela lista fixa de revogadas
  (8.666, 10.520, 12.462) não repete.

## Implantação e custo

Workflow **Legislação** (`.github/workflows/legislacao.yml`): roda quando `servicos/legislacao/` muda no `main` e
sob demanda. Roda os testes do serviço (`teste_legislacao.py`), confere as permissões (as mesmas dos
[serviços de documento](./SERVICOS_DOCUMENTOS.md); sem elas termina verde com aviso), baixa o acervo e os
complementos, monta o índice, envia a imagem ao repositório `sigo-servicos`, implanta (512 MiB, 1 CPU, 20 pedidos
por instância, 30 s, até 3 instâncias, mínimo 0), dá o papel Cloud Run Invoker à conta das Functions, apaga
imagens antigas (fica com as 2 mais novas) e grava `urls.legislacao` em `platformConfig/servicosDocumento`.

Medido em 08/12/2026: índice de 660 MB, imagem de 1,03 GB, 64 MB de memória em uso, buscas e leituras abaixo de
20 ms com o índice em cache. Custo estimado: cerca de US$ 0,10 por mês pela imagem guardada, e o uso (sem uso, sem
instância).

## Como testar

- Serviço: `python3 -I servicos/legislacao/teste_legislacao.py` (acervo sintético: contagem, artigos, complemento, referências,
  busca, leitura, conferência e HTTP).
- Functions: `npm --prefix functions-v2 test` (`test/labLegislacao.test.js`: aviso, link, citações, argumentos da
  ferramenta e perfil antigo; `test/labOperacao.test.js`: linha do RIPD).
- Tela logada: `scripts/e2e-legislacao-tela.mjs` com o servidor real sobre o acervo sintético
  (`PORT=8099 python3 -I servicos/legislacao/servir_teste.py`; como rodar no topo do script): busca, leitura pelo
  link do assistente com o aviso da versão, norma inexistente e recusa a quem não é membro.
- Local, com o índice montado: `INDICE=servicos/legislacao/dados/legislacao.sqlite python3 -I servicos/legislacao/servidor.py`
  e `SIGO_SERVICO_LEGISLACAO=http://localhost:8080` nas Functions do emulador.
