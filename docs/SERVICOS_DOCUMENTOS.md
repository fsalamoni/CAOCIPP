# Serviços de documento (Cloud Run)

Três serviços privados, no próprio projeto do Google Cloud, que as Cloud
Functions chamam para o que não cabe numa função: conversão fiel de Word,
reconhecimento de texto (OCR) em PDF digitalizado e revisão de ortografia e
gramática. Nenhum texto vai a terceiros: os serviços rodam no projeto, sem IA,
e não guardam nada.

| Serviço (Cloud Run) | O que é | Quem usa |
|---|---|---|
| `sigo-conversao` | [Gotenberg](https://github.com/gotenberg/gotenberg) 8.40.0 (MIT), com LibreOffice. Imagem oficial do Docker Hub. | Versão de leitura de Word (.docx, .doc), planilha (.xlsx) e ODT enviados no Processo Eletrônico, nos documentos dos registros (Consultas, Expedientes, Parcerias), no portal das partes e no Acervo do Laboratório |
| `sigo-ocr` | [OCRmyPDF](https://github.com/ocrmypdf/OCRmyPDF) (MPL-2.0) + Tesseract em português, num servidor de 70 linhas em Python (`servicos/ocr/`) | Versão de leitura de PDF sem texto (digitalizado) nos mesmos lugares; texto do PDF digitalizado no Acervo |
| `sigo-languagetool` | [LanguageTool](https://github.com/languagetool-org/languagetool) 6.6 (LGPL-2.1), servidor HTTP oficial (`servicos/languagetool/`) | Botão **Revisar** do editor de documentos |

## Como funciona hoje

- **Endereços:** o workflow grava em `platformConfig/servicosDocumento`
  (`urls.conversao`, `urls.ocr`, `urls.languagetool`), documento que só as
  Functions e o super-admin leem. As Functions guardam o que leram por 5
  minutos (`functions-v2/src/shared/servicosDocumento.ts`). Só valem endereços
  `https://….run.app`; variáveis `SIGO_SERVICO_CONVERSAO`, `SIGO_SERVICO_OCR` e
  `SIGO_SERVICO_LANGUAGETOOL` valem por cima (emulador e testes, aceitam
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

## Implantação

Workflow **Serviços de documento** (`.github/workflows/servicos-documento.yml`):
roda quando `servicos/` muda no `main` e sob demanda (Actions → Serviços de
documento → Run workflow). Ele:

1. confere as permissões da conta do `FIREBASE_SERVICE_ACCOUNT`; sem elas,
   termina verde com um aviso e não muda nada;
2. cria (uma vez) o repositório `sigo-servicos` no Artifact Registry
   (`southamerica-east1`) e envia as imagens de `servicos/ocr` e
   `servicos/languagetool`;
3. implanta os três serviços (mínimo de 0 instâncias: sem uso, sem custo de
   CPU), dá à conta das Functions o papel Cloud Run Invoker em cada um;
4. grava os endereços em `platformConfig/servicosDocumento`.

| Serviço | Memória / CPU | Pedidos ao mesmo tempo por instância | Tempo máximo | Instâncias máx. |
|---|---|---|---|---|
| sigo-conversao | 2 GiB / 2 | 4 | 180 s | 3 |
| sigo-ocr | 2 GiB / 2 | 1 | 300 s | 3 |
| sigo-languagetool | 2 GiB / 1 | 10 | 60 s | 2 |

O que precisa existir no projeto antes (feito por quem administra o Google
Cloud): APIs **Cloud Run Admin** (`run.googleapis.com`) e **Artifact
Registry** (`artifactregistry.googleapis.com`) ligadas, e, na conta do
`FIREBASE_SERVICE_ACCOUNT`, os papéis **Cloud Run Admin**, **Service Account
User** e **Artifact Registry Administrator**. Ver
[CI-DEPLOY-PERMISSIONS.md](./CI-DEPLOY-PERMISSIONS.md).

Partida a frio: com 0 instâncias, o primeiro pedido depois de um tempo parado
espera o serviço subir (LanguageTool e LibreOffice levam alguns segundos).

## Como testar

- Unidade (sem rede): `functions-v2/test/servicosDocumento.test.js` sobe um
  servidor falso e confere conversão, OCR só em PDF sem texto, folhas pela
  versão de leitura e a queda para o caminho de antes; `src/lib/revisaoTexto.test.js`
  confere o mapa de posições do editor.
- Serviços de verdade, nos contêineres locais: `scripts/servicos-documento-local.mjs`
  (instruções no topo do arquivo).
- Tela: `scripts/e2e-revisao.mjs` nos emuladores, com o LanguageTool local.
