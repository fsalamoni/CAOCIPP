# Serviços de documento (Cloud Run)

Quatro serviços privados, no próprio projeto do Google Cloud, que as Cloud
Functions chamam para o que não cabe numa função: conversão fiel de Word,
reconhecimento de texto (OCR) em PDF digitalizado, revisão de ortografia e
gramática e uma IA local pequena (nomes de pessoas e vetores de busca). Nenhum
texto vai a terceiros: os serviços rodam no projeto, sem provedor de IA, e não
guardam nada.

| Serviço (Cloud Run) | O que é | Quem usa |
|---|---|---|
| `sigo-conversao` | [Gotenberg](https://github.com/gotenberg/gotenberg) 8.40.0 (MIT), com LibreOffice. Imagem oficial do Docker Hub. | Versão de leitura de Word (.docx, .doc), planilha (.xlsx) e ODT enviados no Processo Eletrônico, nos documentos dos registros (Consultas, Expedientes, Parcerias), no portal das partes e no Acervo do Laboratório |
| `sigo-ocr` | [OCRmyPDF](https://github.com/ocrmypdf/OCRmyPDF) (MPL-2.0) + Tesseract em português, num servidor de 70 linhas em Python (`servicos/ocr/`) | Versão de leitura de PDF sem texto (digitalizado) nos mesmos lugares; texto do PDF digitalizado no Acervo |
| `sigo-languagetool` | [LanguageTool](https://github.com/languagetool-org/languagetool) 6.6 (LGPL-2.1), servidor HTTP oficial (`servicos/languagetool/`) | Botão **Revisar** do editor de documentos |
| `sigo-ia-local` | Dois modelos em ONNX, sem GPU, num servidor de 130 linhas em Python (`servicos/ia-local/`): [anonimato-ner-ptbr](https://huggingface.co/inples-tech/anonimato-ner-ptbr) (Apache-2.0; pessoas, organizações, lugares e endereços em português) e [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) (MIT; vetores de 384 dimensões). Versões fixadas pelo commit do Hugging Face | Nomes na pseudonimização do Laboratório, nomes e endereços na anonimização das Consultas, e o modelo de busca "multilingual-e5-small (IA local do SIGO)" da busca por sentido |

O serviço `sigo-legislacao` (acervo de leis por artigo) usa a mesma chamada
autenticada e o mesmo documento de endereços (`urls.legislacao`), mas tem
workflow e documento próprios: [LEGISLACAO.md](./LEGISLACAO.md).

## Como funciona hoje

- **Endereços:** o workflow grava em `platformConfig/servicosDocumento`
  (`urls.conversao`, `urls.ocr`, `urls.languagetool`, `urls.ia_local`), documento que só as
  Functions e o super-admin leem. As Functions guardam o que leram por 5
  minutos (`functions-v2/src/shared/servicosDocumento.ts`). Só valem endereços
  `https://….run.app`; variáveis `SIGO_SERVICO_CONVERSAO`, `SIGO_SERVICO_OCR` e
  `SIGO_SERVICO_LANGUAGETOOL` e `SIGO_SERVICO_IA_LOCAL` valem por cima (emulador e testes, aceitam
  `http://localhost`).
- **Chamada autenticada:** os serviços são `--no-allow-unauthenticated`. A
  função pede ao servidor de metadados do Google um token de identidade da
  própria conta (a conta padrão do Compute, que as Functions v2 usam) e o
  serviço confere pelo IAM (papel Cloud Run Invoker, dado pelo workflow).
- **Sem o serviço, nada quebra:** cada uso cai no caminho de antes.
  - Conversão: se `sigo-conversao` não existe ou falha, a versão de leitura
    sai da conversão própria (`officeParaDoc` + `renderizarDocumento`).
  - OCR: PDF digitalizado fica como veio (o Acervo mostra "sem texto").
  - Revisão: o botão **Revisar** não aparece (a função `revisarTexto`
    responde `{ disponivel: false }`).
  - IA local: a pseudonimização troca só CPF, CNPJ, e-mail e telefone; a
    anonimização tira só esses dados dos textos livres;
    "multilingual-e5-small (IA local do SIGO)" não
    aparece na lista de modelos de busca (e o servidor recusa).
- **Folhas:** a versão de leitura é o que vai às folhas. Como o LibreOffice
  pode paginar diferente da conversão própria, o número de páginas do
  documento passa a ser o da versão de leitura quando ela existe
  (`paginasDeArquivo(…, leitura)`). Documentos já enviados não mudam.
- **OCR só quando falta texto:** antes de mandar ao OCR, a função confere se o
  PDF já tem texto selecionável (`pdfTemTexto`); se tem, não chama. O
  OCRmyPDF roda com `--skip-text` (página com texto fica como está). O
  original enviado continua intacto, com o SHA-256 dele.
- **Revisão:** `revisarTexto` (região `southamerica-east1`) exige conta
  vinculada ao órgão, até 40.000 caracteres, e devolve só posição, mensagem,
  até 5 sugestões, regra e tipo de cada apontamento. A tela
  (`src/components/secretaria/RevisaoTexto.jsx`) junta os parágrafos do
  editor, mostra os apontamentos, leva ao trecho e troca pela sugestão
  escolhida; se o trecho mudou depois da revisão, não troca e pede para
  revisar de novo. Aparece no editor de minutas (`RedacaoDocumento`) e no de
  modelos (Configuração → Documentos).

## IA local (`sigo-ia-local`)

- **`POST /nomes`** `{ texto }` → `{ entidades: [{ tipo, texto, inicio, fim }] }`.
  Janelas de 510 pedaços de palavra (`tokens`), etiquetas BIO juntas em
  entidades; tipos `PESSOA`, `ORG`, `LOCAL`, `ENDERECO`. Até 200.000
  caracteres por pedido.
- **`POST /vetores`** `{ textos (até 64), tipo: "query" | "passage" }` →
  `{ vetores }` de 384 números, normalizados (prefixos `query: ` e `passage: `
  do e5).
- **Pseudonimização do Laboratório** (`aprenderNomes` em
  `shared/servicosDocumento.ts`, antes de cada chamada de IA do assistente e do
  apoio, com `config.pseudonimizar` ligado): o texto que vai ao provedor passa
  antes pelo `/nomes`; pessoas e endereços entram no mapa do turno e viram
  `[NOME_n]` e `[END_n]`, voltando na resposta como CPF e e-mail
  (`registrarNomes` e `pseudonimizar` em `shared/labSeguranca.ts`). Cada texto
  é lido uma vez por turno. Organizações e lugares (cidade, órgão público)
  **não** são trocados: são o assunto do trabalho. Nome de uma palavra só
  entra com 4 letras ou mais e inicial maiúscula; a troca é por palavra
  inteira, do nome mais longo para o mais curto. Se o serviço falhar, segue
  sem nomes (como antes) e não bloqueia o turno.
- **Anonimização das Consultas** (`runAnonymization`): além do consulente,
  os campos `matter_object`, `decision` e `observations` perdem CPF, CNPJ,
  e-mail e telefone (sempre) e nomes de pessoas e endereços (com a IA local),
  trocados por "[nome removido]" e "[endereço removido]" (`anonimizarTexto`).
  Sem volta, como o resto da anonimização.
- **Busca por sentido com a IA local**: modelo `sigo/multilingual-e5-small`,
  sem custo de provedor (`custo_brl` 0), que aparece na escolha do modelo de
  busca só quando o serviço está no ar. Documentos vão como `passage`, a
  pergunta como `query`. O e5 deixa as distâncias de cosseno juntas (texto sem
  relação fica perto de 0,2, não de 0,9), então os cortes da busca, do aviso de
  tese parecida e do cache de respostas parecidas usam a escala
  `escalaDistancia` (0,2 para o e5, 1 para os demais) em
  `shared/labTrechos.ts`. A escala não foi calibrada com acervo real.

**Limites:** o reconhecimento de nomes erra (nome raro, nome em minúsculas,
nome que é também palavra comum); a pseudonimização reduz a exposição, não
garante que nenhum nome saia. O modelo de nomes foi treinado em textos
jurídicos e administrativos brasileiros, mas não foi medido com documentos do
SIGO. O e5-small é pequeno: a qualidade da busca é menor que a dos modelos
grandes dos provedores, e ele lê só os primeiros 512 pedaços de palavra de
cada trecho (cerca de 350 palavras dos 700 do trecho); o resto do trecho
continua achável pela busca por palavras.

## Implantação

Workflow **Serviços de documento** (`.github/workflows/servicos-documento.yml`):
roda quando `servicos/` muda no `main` e sob demanda (Actions → Serviços de
documento → Run workflow). Ele:

1. confere as permissões da conta do `FIREBASE_SERVICE_ACCOUNT`; sem elas,
   termina verde com um aviso e não muda nada;
2. cria (uma vez) o repositório `sigo-servicos` no Artifact Registry
   (`southamerica-east1`) e envia as imagens de `servicos/ocr`,
   `servicos/languagetool` e `servicos/ia-local`;
3. implanta os quatro serviços (mínimo de 0 instâncias: sem uso, sem custo de
   CPU), dá à conta das Functions o papel Cloud Run Invoker em cada um;
4. grava os endereços em `platformConfig/servicosDocumento`.

| Serviço | Memória / CPU | Pedidos ao mesmo tempo por instância | Tempo máximo | Instâncias máx. |
|---|---|---|---|---|
| sigo-conversao | 2 GiB / 2 | 4 | 180 s | 3 |
| sigo-ocr | 2 GiB / 2 | 1 | 300 s | 3 |
| sigo-languagetool | 2 GiB / 1 | 10 | 60 s | 2 |
| sigo-ia-local | 2 GiB / 2 | 4 | 120 s | 3 |

No `sigo-ia-local`, os pedidos ao mesmo tempo esperam a vez: um modelo roda
por vez, os vetores saem em lotes de 8 trechos e o onnxruntime não guarda
reserva de memória. Medido em 07/12/2026 (2 GiB, 2 CPUs): 4 pedidos de 32
trechos longos juntos levam ~21 s, com pico de 1,3 GiB; antes, a mesma carga
estourava a memória e a instância caía (HTTP 503 na busca por sentido).

O que precisa existir no projeto antes (feito por quem administra o Google
Cloud): APIs **Cloud Run Admin** (`run.googleapis.com`) e **Artifact
Registry** (`artifactregistry.googleapis.com`) ligadas, e, na conta do
`FIREBASE_SERVICE_ACCOUNT`, os papéis **Cloud Run Admin**, **Service Account
User** e **Artifact Registry Administrator**. Ver
[CI-DEPLOY-PERMISSIONS.md](./CI-DEPLOY-PERMISSIONS.md).

Partida a frio: com 0 instâncias, o primeiro pedido depois de um tempo parado
espera o serviço subir (LanguageTool, LibreOffice e os modelos da IA local
levam alguns segundos).

## Como testar

- Unidade (sem rede): `functions-v2/test/servicosDocumento.test.js` sobe um
  servidor falso e confere conversão, OCR só em PDF sem texto, folhas pela
  versão de leitura e a queda para o caminho de antes; `src/lib/revisaoTexto.test.js`
  confere o mapa de posições do editor. O mesmo arquivo confere nomes na
  pseudonimização, `anonimizarTexto`, `aprenderNomes` e `vetoresLocais`.
- Serviços de verdade, nos contêineres locais: `scripts/servicos-documento-local.mjs`
  (instruções no topo do arquivo; os passos 4 e 5, da IA local, rodam com
  `SIGO_SERVICO_IA_LOCAL`).
- Tela: `scripts/e2e-revisao.mjs` nos emuladores, com o LanguageTool local.
