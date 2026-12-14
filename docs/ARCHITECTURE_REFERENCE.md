# Arquitetura do SIGO

Como o sistema é montado: tecnologias, estrutura do repositório, fluxo de
dados, coleções do Firestore e implantação.

---

## 1. Visão de conjunto

```
Navegador (React SPA)
 ├─ Leitura ──────► Firestore (onSnapshot, em tempo real)   ◄── regras: firestore.rules
 ├─ Escrita ──────► Cloud Functions v2 (onCall)  ──────────► Firestore (Admin SDK)
 │                    região southamerica-east1 (São Paulo)
 └─ Login ────────► Firebase Authentication (Google)

Firebase Hosting
 ├─ site "sigo-caocipp" → dist/           (a aplicação)
 └─ site "consultascao" → 301 para sigo-caocipp.web.app
```

Princípios que se repetem em todo o código:

1. **O cliente lê direto do Firestore e escreve por Cloud Function.** As
   leituras usam ouvintes em tempo real (`src/hooks/useFirestore.js`,
   `useJuris.js`, `usePanorama.js`, `useCustomEntities.js`). Todas as gravações
   do app passam por funções `onCall` (`src/services/functionsService.js`),
   onde ficam validação, autorização, histórico e auditoria.
2. **Fase derivada de dados.** O status de Consultas e Expedientes é calculado a
   partir das datas preenchidas; o de Parcerias é validado contra os campos
   exigidos de cada fase. A mesma regra existe no servidor
   (`functions-v2/src/shared/`) e no cliente (`src/utils/`), e os comentários de
   cada arquivo apontam o espelho.
3. **Cálculo analítico no navegador.** Métricas, Resumos, relatórios da
   Jurimetria e do Panorama são calculados no cliente sobre os registros já
   carregados (`src/lib/metricsEngine.js`, `dashboardMetrics.js`,
   `jurimetriaEngine.js`, `panoramaEngine.js`). Exportações (PDF, Excel, Word,
   CSV, JSON, Markdown) também são geradas no navegador.
4. **Isolamento por órgão.** Todo documento de dados tem `organization_id`; as
   regras e as funções conferem o vínculo `userOrganizations/{uid}_{orgId}`.

---

## 2. Tecnologias

| Camada | Tecnologia |
|---|---|
| Interface | React 18, Vite 6, React Router 7, TanStack Query 5, TanStack Table 9 (planilha do Fluxo Recursal) |
| Componentes e estilo | Tailwind CSS 3, shadcn/ui (Radix UI), lucide-react |
| Gráficos | Recharts |
| Planilhas e documentos | SheetJS (`xlsx` 0.20.3, instalado do CDN oficial da SheetJS: a do npm tem falhas sem correção), jsPDF + autotable |
| Arrastar e soltar | `@dnd-kit` |
| Backend | Firebase Cloud Functions v2 (Node 22, TypeScript), `firebase-admin` 14 (forma `admin.firestore()` mantida por `functions-v2/src/shared/admin.ts`) |
| Banco | Cloud Firestore |
| Autenticação | Firebase Authentication (provedor Google) |
| Hospedagem | Firebase Hosting (dois sites) |
| E-mail | Resend (opcional; chave `EMAIL_API_KEY`) |
| Custos | Export do Cloud Billing para BigQuery (opcional) |

As dependências herdadas do protótipo original na plataforma Base44 que
ninguém usava saíram em 06/12/2026: o SDK da Base44 (`@base44/sdk`) e os três
arquivos que o importavam; depois, achados com o `knip`, 24 pacotes sem uso
(entre eles `moment`, `lodash`, `framer-motion`, `html2canvas`,
`@hello-pangea/dnd`, `react-hot-toast`), 28 arquivos sem uso (componentes do
shadcn/ui nunca usados e telas antigas) e a pasta `functions/` (funções Deno
da versão Base44, fora do deploy). O `@base44/vite-plugin` continua carregado
em `vite.config.js`. Para conferir de novo: `npx knip --include dependencies,files`
(a lista de arquivos inclui os scripts de e2e e as Functions, que o knip não
sabe como são chamados).

---

## 3. Estrutura do repositório

```
CAOCIPP/
├── src/                      Aplicação React
│   ├── pages/                Páginas (Landing, Dashboard, Organization, Profile, Admin, Help, Legislacao e as políticas públicas: Terms, Privacidade, Cookies, Acessibilidade)
│   ├── pages.config.js       Registro das páginas e página inicial
│   ├── Layout.jsx            Barra lateral, cabeçalho e navegação por órgão
│   ├── components/
│   │   ├── organization/     Módulos do órgão (Consultas, Expedientes, Parcerias…)
│   │   │   ├── admin/        Seções do Painel Administrativo (mapa em lib/adminSections.js)
│   │   │   ├── custom/       Páginas personalizadas (componentes genéricos)
│   │   │   ├── jurimetria/   Módulo Jurimetria
│   │   │   └── panorama/     Módulo Panorama
│   │   ├── admin/            Administração da plataforma (super-admin)
│   │   └── ui/               Componentes shadcn/ui
│   ├── constants/            Flags, permissões, listas da Jurimetria e do Panorama
│   ├── hooks/                Leitura em tempo real do Firestore
│   ├── lib/                  Contextos (auth, flags, tema), motores de cálculo, utilitários
│   ├── services/             Chamadas às Cloud Functions e leituras pontuais
│   ├── utils/                Regras de domínio no cliente (status, aliases de campos)
│   └── config/firebase.js    Inicialização do Firebase
├── functions-v2/             Cloud Functions (TypeScript)
│   ├── src/                  Código-fonte (um diretório por domínio)
│   ├── lib/                  JavaScript compilado (versionado)
│   └── scripts/              Scripts administrativos (bootstrap de super-admin, backfill)
├── firestore.rules           Regras de segurança
├── firestore.indexes.json    Índices compostos
├── firebase.json             Hosting (dois sites), Functions e Firestore
├── servicos/                 Imagens dos serviços de documento no Cloud Run (ocr/, languagetool/, ia-local/)
├── .github/workflows/        CI (ci.yml), deploy (deploy.yml), serviços de documento (servicos-documento.yml) e red team da IA (redteam-ia.yml)
├── redteam/                  Configuração e alvo do red team da IA (promptfoo)
├── public/                   Ícones, manifest e service worker (PWA)
├── dist-redirect/            Página do site de redirecionamento
└── docs/                     Esta documentação
```

### Pastas legadas

Mantidas apenas por histórico; **não fazem parte do build nem do deploy**:

| Pasta | O que é |
|---|---|
| `Repositório original/` | Cópia de segurança local do mantenedor; fora do Git (`.gitignore`) desde 01/12/2026. |
| `.agent/` | Kit de agentes, skills e workflows usados no desenvolvimento assistido. |
| `Proposta de redesign frontend minimalista.zip` | Protótipo que originou o design V2. |
| `Municípios do RS.*` | Fonte da lista de municípios em `src/utils/cities.js`. |

---

## 4. Cloud Functions

Todas exportadas em `functions-v2/src/index.ts`, região `southamerica-east1`.

**Carregamento sob demanda (partida a frio).** Cada function roda numa
instância própria, que carrega o `index`. Os exports são preguiçosos
(`preguicoso()` no index): a instância carrega só o módulo da função chamada,
e a descoberta do deploy continua vendo todas (ela lê os exports com
`Object.entries`). Nos módulos do Processo Eletrônico, as bibliotecas pesadas
(`pdf-lib`, `pdfmake`, `qrcode`, `mammoth`, `jszip`, `xlsx`,
`node-html-parser`) também são lidas só quando o ato as usa
(`const pdfLib = () => require('pdf-lib')`, com os tipos por `import type`).
Medido no build: abrir o `secretariaProcesso` caiu de ~520 ms e 131 MB para
~150 ms e 77 MB. O teste `functions-v2/test/partidaFria.test.js` falha se
alguma dessas bibliotecas voltar a ser carregada na partida. Ao criar módulo
novo, mantenha o padrão: import de biblioteca pesada só dentro da função que a
usa.

| Domínio | Funções |
|---|---|
| Órgãos e membros (`organizations/`) | `createOrganization`, `getUserOrganizations`, `joinOrganization`, `updateMember`, `membrosProvisorios`, `removeMember`, `updateOrganization`, `bulkReplaceFieldValues`, `clearOrganizationData`, `deleteOrganization` |
| Consultas (`processes/`, `import/fromExcel.ts`) | `createProcess`, `updateProcess`, `deleteProcess`, `calculateProcessStatus`, `backfillProcessLogs`, `importProcessesFromExcel` |
| Expedientes | `createExpediente`, `updateExpediente`, `deleteExpediente`, `importExpedientesFromExcel` |
| Nº do PGEA e aditivos (`registros/`) | `verificarNumeroPgea`, `criarAditivo` (Consultas e Expedientes) |
| Parcerias | `createParceria`, `updateParceria`, `deleteParceria`, `addAditivo`, `updateAditivo`, `concludeAditivo`, `deleteAditivo`, `extinguishParceria`, `importParceriasFromExcel` |
| Jurimetria | `createJuri`, `updateJuri`, `deleteJuris`, `bulkUpdateJuris`, `importJurisFromExcel`, `buscarJurisEproc`, `jurisFechamento`, `tribunalRetencao` (agendada), `manageJurimetriaTemplate` |
| Panorama | `managePanoramaBase`, `managePanoramaRegistro`, `importPanorama`, `managePanoramaTemplate` |
| Páginas personalizadas | `upsertEntityType`, `deleteEntityType`, `createRecord`, `updateRecord`, `deleteRecord`, `importRecords` |
| Usuário | `updateProfile`, `migrateMemberFunctions` |
| Colaboração | `addComment` |
| Segurança | `logAccess`, `getOrgAccessLog`, `previewAnonymization`, `runAnonymization`, `sendLoginOtp`, `verifyLoginOtp`, `testOrgWebhook` |
| Plataforma (super-admin) | ver [FEATURES_REFERENCE.md §8](./FEATURES_REFERENCE.md#8-administração-da-plataforma-super-admin) |
| Agendadas | `checkPartnershipNoticeDeadlines` (ativa). `autoEscalateStalledUrgent`, `sendDailyUrgentSummary` e `sendWeeklyOrgReport` estão comentadas. |

Teto de máquinas: `functions-v2/src/index.ts` chama `setGlobalOptions({ maxInstances: 20 })` antes dos exports, então nenhuma função passa de 20 instâncias ao mesmo tempo (o padrão do Google é 100). Funciona como disjuntor de custo contra laço com erro ou chamadas em massa. Uma função que precise de mais declara o próprio `maxInstances`.

Módulos compartilhados em `functions-v2/src/shared/`: `status.ts` (cálculo de
fase), `validators.ts` (requisitos de fase das Parcerias), `permissions.ts`
(atribuições), `fields.ts` (aliases de campos), `phaseDates.ts`, `history.ts`,
`normalization.ts`, `webhooks.ts`, `email.ts`, `jurimetria.ts`, `panorama.ts`.

#### Processo Eletrônico (`secUnidades`, `secUnidadeConfig`, `secConvitesEquipe`, `secRitos`, `secTipos`, `secContadores`, `secConvites`, `secConfig`, `secModelos`, `secVerificacao`, `secPortalAcessos`, `secLimites`, `secProcessos` + subcoleções `movimentos`, `documentos`, `salas` e `leituras`, `secSessoes` + `votacoes`, `pedidos` e `deliberacoes`, `secCertames` + `propostas`, `lances`, `participantes`, `mensagens` e `sala`)
**Purpose:** Processo eletrônico do órgão. Fechadas ao cliente; tudo passa pelas
functions `secretaria*`. Arquivos no Cloud Storage em
`secretaria/{org}/{processo}/{documento}` (e `.pdf` ao lado, para textos
juntados). PDFs gerados no servidor com `pdfmake` (documento) e `pdf-lib`
(carimbo de folhas e autos, com QR do código de conferência via `qrcode`);
Word e LibreOffice convertidos no servidor por leitores próprios do XML
(`docx.ts`, `odt.ts`; `mammoth` só para refazer folhas antigas), Word antigo
com `word-extractor` e Excel com `xlsx`, todo pacote ZIP conferido antes por
`abrirZip` (limite de descompressão); editor no
navegador com TipTap. Papel, margens, estilos, numeração automática,
cabeçalho, rodapé e número de página do documento ficam em `doc.attrs.layout` (`shared/layoutDocumento.ts`, espelho em
`src/lib/layoutDocumento.js`) e valem no editor, no PDF e no .docx. Página pública `/Conferir` e alerta diário de prazos
(`secretariaAlertaPrazos`, Cloud Scheduler). Modelo completo em
[PROCESSO_ELETRONICO.md](./PROCESSO_ELETRONICO.md).

Laboratório ([LABORATORIO.md](./LABORATORIO.md)): `laboratorioConfig` (estado, ligar com
aceite, desligar, partes do módulo; grava `organizations.laboratorio`) e
`platformLaboratorio` (super-admin; `platformConfig/laboratorio`, flag
`laboratorio_enabled` e `platformConfig/branding.modulos.laboratorio`), `laboratorioIA`
(provedores, chaves cifradas, catálogo, orçamento e uso do órgão) e `platformLaboratorioIA`
(chaves e catálogo da plataforma, autorização de órgãos) e `laboratorioAcervo` (acervo:
envio, extração em `laboratorio/extrair.ts`, busca por `termos`, versões, coleções, lixeira; `labDocs`,
`labColecoes` e Storage `laboratorio/{orgId}/acervo/`). IA no acervo: fila em `labDocs.ia`, processada
por `laboratorio/analise.ts` (ação `processar_fila` e rotina `laboratorioFilaAcervo`, de 5 em 5 minutos);
regras puras em `shared/labAnalise.ts`. Busca por sentido: trechos com vetores em `labTrechos`
(índice vetorial por órgão e modelo, `findNearest`), em `laboratorio/vetores.ts`, regras puras em
`shared/labTrechos.ts`; vetorização pela mesma fila; ação `buscar` faz a busca híbrida. Fontes internas:
`laboratorioConversa` (assistente: `laboratorio/assistente.ts`, regras puras em `shared/labAssistente.ts`; o turno roda
na ação `rodar` e, se largado, pela rotina do acervo; trilha em `labConversas/{c}/turnos/{t}/eventos`, que a tela ouve
com `onSnapshot`; a busca reaproveita `leitorDoAcervo` de `laboratorio/acervo.ts`, com o acesso de quem pergunta).
Agente na tela: `components/laboratorio/AgenteNaTela.jsx` montado no `Layout.jsx` (aparência pelo `estado` de
`laboratorioConfig`, regras puras em `shared/labAgente.ts`), reaproveita `Assistente.jsx` no modo `compacto`; o contexto
da tela é um store em `src/lib/contextoTela.js` marcado por `ProcessoView`, `ProcessTable`, `ExpedienteTable` e `ParceriaControl`.
Agentes, skills, pipelines e perfis: regras puras em `shared/labPerso.ts` (validação, resolução do perfil, pacote);
o turno do assistente executa delegação, skills e pipelines; edição em `components/laboratorio/PersoEditor.jsx`
(reaproveitado pela biblioteca da plataforma em `components/admin/LaboratorioBiblioteca.jsx`).
Ferramentas dos módulos: catálogo e regras puras em `shared/labFerramentas.ts`; execução em `laboratorio/ferramentas.ts`,
que chama as callables das telas (`secretaria/processos`, `secretaria/config`) por `.run()` com o `auth` de quem pergunta
ou lê o Firestore com a regra da tela; o resultado vira fonte do turno com `link` para a tela.
Ações nos módulos: catálogo e regras puras em `shared/labAcoes.ts`; `laboratorio/acoes.ts` monta a proposta (prévia) e
executa/desfaz chamando as callables das telas por `.run()` com o `auth` de quem comandou e o nome "(pelo assistente)";
as propostas ficam em `labConversas/{c}/turnos/{t}.propostas`, decididas pelas ações `acao_*` de `laboratorioConversa`.
Projetos e memória: regras puras em `shared/labProjetos.ts`; `laboratorio/projetos.ts` atende as ações de projetos, memória e
busca de `laboratorioConversa` e dá ao turno a memória (bloco do redator) e o projeto (instruções, documentos fixos,
leitores do acervo por coleção, registros lidos pela tela).
Ações automáticas, scripts e Conector de PC (etapa 14): regras puras em `shared/labAutomacoes.ts` (validação de ação e de script,
agenda, modos, assinatura de comando); `laboratorio/automacoes.ts` atende a configuração, dispara (cria a execução e um turno na
conversa da responsável, com `turno.automacao`) e fecha a execução quando o turno termina (`fecharExecucao`, chamado pelo
assistente); `laboratorio/conectorPC.ts` é o canal do programa `public/laboratorio/conector-pc.mjs`, que puxa comandos (nunca
recebe conexão). A rotina `laboratorioFilaAcervo` chama `rodarAutomacoes` depois de retomar os turnos.
O fechamento do mês da Jurimetria lê o eproc logado pelo Conector (`tools/conector-pc/tribunal.mjs`) ou pela extensão
de navegador `tools/extensao-eproc/` (MV3, conduzida pela tela via `src/lib/extensaoEproc.js`); as duas usam
`shared/tribunal/lerJuri.ts` e `shared/pdfLinhas.ts` (docs/AUTOMACOES_TRIBUNAL.md).

Operação (etapa 15): regras puras em `shared/labOperacao.ts` (retenção, saúde dos modelos, fontes que precisam ser
conferidas para compartilhar, totais, texto do RIPD); `platform/laboratorioOperacao.ts` atende o painel do super-admin
(`platformLaboratorio` `operacao`/`saude`/`ripd`/`excluir_dados`) e `aoExcluirOrgao` (chamado por `organizations/delete.ts`);
`laboratorio/conversasOperacao.ts` faz lixeira, compartilhamento, retenção do órgão e a cota diária de perguntas
(`contarTurno`, chamada por `enviar` e pelas ações automáticas). A rotina diária `laboratorioRetencao` chama `aplicarRetencao`. A rotina diária `laboratorioCatalogoDiario` (4h15, `laboratorio/catalogo.ts`) confere o catálogo de modelos com os provedores (LABORATORIO.md 6.73). A rotina `laboratorioFilaAvaliacao` (a cada 5 minutos, `retomarAvaliacoes` em `laboratorio/assistente.ts`) segue a avaliação e a otimização do assistente largadas com a tela fechada (LABORATORIO.md 6.81).
Governança (A11): `laboratorio/governanca.ts` (ações `gov_*` e `politica_aceitar` de `laboratorioConversa`, rotina
`laboratorioRelatorioMensal`), regras puras em `shared/labGovernanca.ts`.
Conferência das citações (B1): regras puras e leitura do verificador em `shared/labConferencia.ts`, chamadas no fim do turno
por `laboratorio/assistente.ts` (antes e depois da reescrita do crítico).
Qualidade contínua (B2): `laboratorio/qualidade.ts` (ações `qual_*` de `laboratorioConversa`, rotina
`laboratorioQualidadeNoturna`), regras puras em `shared/labQualidade.ts`; avisos por `notificarConfiguradores` (motor).
Checagem sem IA (D1): `shared/labChecagem.ts` (`regrasDe`, `checar`, `REVOGADAS`, `resumoChecagem`); `Skill.checagem` e
`Pipeline.skill` em `shared/labPerso.ts`; `checarPeca` no fim do turno e do pipeline (`laboratorio/assistente.ts`); editor em
`PersoEditor.jsx`. Biblioteca v2 (D2), hoje v5 (H1, `VERSAO_BIBLIOTECA_SIGO = 5`). Reserva (D3): nova chamada em `rodarAgente`.
Perfis por lotação (C6): `Perfil.unidades`/`pessoas`, `perfilVisivel` e `resolverPerfil(p, id, quem)` (`shared/labPerso.ts`);
filtro no `estado` e no turno (`laboratorio/assistente.ts`, com `unidadesDa`); "Quem vê" em `PersoEditor.jsx`.
Matriz agêntica (C5): itens OWASP ASI01 a ASI10 em `matrizConformidade` (`shared/labGovernanca.ts`).
Avaliação do roteamento (C4): `rota` do turno (`laboratorio/assistente.ts`), `CasoAvaliacao.rota`, `acertoRota` e
`rota_media` (`shared/labAvaliacao.ts`), `rotas` em `aval_obter` (`laboratorio/avaliacao.ts`), `RotaCaso` em `ConfigAvaliacao.jsx`.
Pipelines com condição (C3): `Condicao`, `passoRoda` e a validação em `persoLimpa` (`shared/labPerso.ts`); revisão final no
caminho do pipeline direto e `conferirTexto` (`laboratorio/assistente.ts`); editor em `PersoEditor.jsx`.
Contrato de saída (C2): `CONTRATO_SAIDA` e `anterioresNaoUsados` em `shared/labPerso.ts`; `lerNotaAgente` e `resumoNota` em
`shared/labAssistente.ts`; uso em `rodarAgente` e `rodarPipeline` (`laboratorio/assistente.ts`).
Rodada 6: `textoParaVetor`, `margemVetores` e `LIMIAR_TESE_PARECIDA` em `shared/labTrechos.ts`; `vetores.contexto` em
`labConfig` e em `labDocs`; aviso de tese parecida dentro de `tese_guardar`.

Banco de teses: `teseLimpa` em `shared/labAcervo.ts`; ação `tese_guardar` em `laboratorio/acervo.ts` (reusa o envio);
`TeseDialog` em `Assistente.jsx`; coleção marcada `banco_teses` em `labColecoes`.

Wiki do órgão (6.79): regras em `shared/labWiki.ts` (`afirmacoesSemFonte`, `paginaWiki`, `pedidoWiki`, `SISTEMA_WIKI`);
ações `wiki_compilar` e `wiki_publicar` em `laboratorio/acervo.ts` (a publicação reusa o envio); `WikiAcervo.jsx`;
coleção marcada `wiki` em `labColecoes`; prioridade nas fontes em `buscar` (`laboratorio/assistente.ts`).

Rodada 5 do assistente: `pseudonimizar`/`restaurar`/`restaurarParcial` em `shared/labSeguranca.ts`; `foraDoEscopo`,
ação `perguntar` em `lerAcao`, `lerNota`/`textoNota` (eixos) e `ConfigAssistente.esclarecer`/`fora_escopo`/
`pseudonimizar` em `shared/labAssistente.ts`; `Agente.temperatura` em `shared/labPerso.ts`; `chamarCom` em
`laboratorio/assistente.ts` aplica a troca e a volta em toda chamada do turno.

Nota dos modelos: `shared/labNotasModelos.ts` (`notasEstimadas`, `notasLimpas`, `notasMedidas`, `custoBeneficio`);
`Modelo.notas`/`recursos` em `shared/labProvedores.ts`; `obter`/`buscar_modelos` em `laboratorio/provedores.ts` e
`platform/laboratorioIA.ts`; tela em `ListaModelos` (`ConfigIA.jsx`), com a tabela em `TabelaModelos.jsx` e as contas
no espelho `src/lib/labModelos.js`. Escolha de modelo nas outras telas: `SeletorModelo`/`TipoIndicado`
(`EscolhaModelo.jsx`), tipos e tarefas em `src/lib/labModelos.js` (`TIPOS_MODELO`, `TAREFAS`, `tarefaDoAgente`);
dados por `modelosParaEscolha` (`laboratorio/motor.ts`, com `nivel_estimado` e `nota_medida`).
Biblioteca do SIGO (C1): dados em `shared/labBibliotecaSigo.ts` (`BIBLIOTECA_SIGO`, `bibliotecaCompleta`, `escolherDaBiblioteca`);
instalação por `biblioteca_copiar` (`laboratorio/assistente.ts`) e `juntarPacote(..., { ligar })` em `shared/labPerso.ts`; tela em `ConfigPerso.jsx`.
Matriz de conformidade (B7): `matrizConformidade`, `resumoMatriz` e `matrizMarkdown` em `shared/labGovernanca.ts`; dados lidos
por `dadosConformidade` (`laboratorio/governanca.ts`, ação `gov_matriz`), usados também no relatório mensal e no RIPD (`platform/laboratorioOperacao.ts`).
Cache por sentido (B6): `cosseno`, `maisParecida` e `CACHE_SEMANTICO_MS` em `shared/labAssistente.ts`; consulta e gravação em
`executarTurno` (`laboratorio/assistente.ts`, coleção `labCacheSemantico`, índice por órgão, pessoa, chave e data).
Otimização automática (B5): `otimLimpa`, `melhorCandidata` e `motivoFimOtim` em `shared/labAvaliacao.ts`; ações
`aval_otimizar_iniciar`, `aval_otimizar_passo` e `aval_otimizar_parar` em `laboratorio/avaliacao.ts` (estado em `labAvalRodadas.otimizacao`).
Memória com vigência (B4): `comHistorico`, `historicoDe` e `MAX_HISTORICO` em `shared/labProjetos.ts`; o compactador
(`pedidoCompactar` com a memória numerada, `lerCompactacao` com `substitui`) aponta trocas; `memoria_sugestao` encerra o antigo.
Tratamento no Brasil (B3): `TRATAMENTO`, `noBrasil` e `recusaResidencia` em `shared/labProvedores.ts`; a regra roda em
`preparar` (`motor.ts`), que lança `RecusaResidencia`; quem chama marca `sensivel` (assistente, análise, vetores, reordenação).

Conectores e artefatos (etapa 13): regras puras em `shared/labConectores.ts` (configuração, domínios, número CNJ, IPs proibidos,
HTML → texto) e `shared/labArtefatos.ts` (Markdown → documento do editor, tabelas, gráfico); `laboratorio/conectores.ts` faz as
chamadas externas por `buscarSeguro` e atende a configuração; o turno lista os conectores prontos ao orquestrador junto com as
ferramentas dos módulos. `artefato` reaproveita `docParaDocx` e `renderizarDocumento` (timbre de `lerConfigDocumento`) e o `xlsx`.
Legislação (`docs/LEGISLACAO.md`): serviço `sigo-legislacao` no Cloud Run (`servicos/legislacao/`, índice SQLite por
artigo), chamado por `chamarLegislacao` (`shared/servicosDocumento.ts`); texto aos modelos e citações em
`shared/labLegislacao.ts`; ferramenta `legislacao` e `avisosLegislacao` em `laboratorio/ferramentas.ts`; Function
`legislacao` (`laboratorio/legislacao.ts`) para a página `/Legislacao` (`src/pages/Legislacao.jsx`).
`laboratorioFontes` (regras em `labFontes`, regras puras em `shared/labFontes.ts`), sincronização em
`laboratorio/fontes.ts` pela mesma rotina, itens em `labDocs` com `fonte` e acesso conferido ao vivo no módulo
(`fontesVisiveis`). Pastas da rede: `laboratorioPastas` (regras em `labPastas`, puras em `shared/labPastas.ts`) e as
ações `acervo_*` do `laboratorioPC`; o Conector de PC extrai o texto no computador e o servidor grava itens em `labDocs`
com `pasta` (`laboratorio/pastas.ts`, `LABORATORIO.md` 6.46). Pastas do Google Drive: o próprio servidor lê pela conta
conectada do órgão (`laboratorio/drive.ts`, puras em `shared/labDrive.ts`; cliente OAuth em `platformLaboratorioGoogle`;
leitura pela rotina `laboratorioFilaAcervo`; `LABORATORIO.md` 6.49). Toda chamada de IA passa por
`executarIA` (`functions-v2/src/laboratorio/motor.ts`). Regras puras em
`functions-v2/src/shared/laboratorio.ts` e `labProvedores.ts`; tela em `src/components/laboratorio/`.

Functions: `secretariaConfig` (configuração, ritos, tipos, modelos,
unidades, pacote para outro órgão), `secretariaProcesso` (autuação,
andamento, comunicações, audiências, sessões, reuniões, salas e certames),
`secretariaDocumento` (redação, assinatura, juntada, arquivos),
`secretariaExportarPdf`, `secretariaMalaDireta` (documentos em bloco de um
modelo), `secretariaPortal` (portal das partes e
fornecedores da disputa), `secretariaPlataforma` (super-admin),
`secretariaConferir` e `secretariaAlertaPrazos`. Regras puras e testadas em
`functions-v2/src/shared/` (rito e exigências, julgamento, sessões,
reuniões, certames, audiências, comunicações, pacote do rito), com espelho
para a tela em `src/lib/`. Os modelos de rito da plataforma ficam no código
(`src/lib/modelos/`, catálogo em [MODELOS_DE_RITO.md](./MODELOS_DE_RITO.md));
o banco guarda só os ritos e modelos de cada órgão.

**Fluxo Recursal** ([FLUXO_RECURSAL.md](./FLUXO_RECURSAL.md)): painel e planilha
sobre processos do PE de tipos escolhidos pelo órgão. Configuração em
`organizations/{id}.fluxoRecursal` (só `secretariaConfig` `salvarFluxoRecursal`
grava); lista em `secretariaProcesso` `listarFluxo`; regras puras em
`functions-v2/src/shared/fluxoRecursal.ts` (espelho `src/lib/fluxoRecursal.js`);
aviso de prazo no `secretariaAlertaPrazos`. Telas em `src/components/fluxoRecursal/`.

---

## 5. Coleções do Firestore

| Coleção | Conteúdo |
|---|---|
| `users/{uid}` | Perfil do usuário |
| `userPreferences/{uid}` | Preferências de interface |
| `organizations/{orgId}` | Órgão: nome, código de convite, `moduleConfig`, configurações de cada módulo, `dashboardConfig`, configurações de automação e segurança, `stats`, `platform_suspension` (órgão suspenso pela plataforma), `fluxoRecursal` (módulo Fluxo Recursal) |
| `userOrganizations/{uid}_{orgId}` | Vínculo usuário ↔ órgão: `role`, `function`, `permissions`, `active`, `org_suspended` (+ nome e motivo, quando o órgão está suspenso), `user_blocked` (+ motivo, quando a pessoa está bloqueada) |
| `platformBlocks/{uid}` | Bloqueio da pessoa no SIGO pela plataforma (`ativa`, `motivo`, quem e quando); só as Functions escrevem |
| `processes/{id}` (+ `history`, `comments`) | Consultas |
| `expedientes/{id}` (+ `history`, `comments`) | Expedientes |
| `parcerias/{id}` (+ `aditivos/{id}/history`, `history`, `comments`) | Parcerias e aditivos |
| `juris/{id}` (+ `history`), `jurimetriaTemplates/{id}` | Jurimetria |
| `panoramaBases/{id}`, `panoramaRegistros/{id}`, `panoramaTemplates/{id}` | Panorama |
| `entityTypes/{id}`, `customRecords/{id}` (+ `history`) | Páginas personalizadas |
| `auditLogs/{id}` | Auditoria (ações administrativas, acessos e exportações) |
| `notifications/{id}` | Notificações por usuário |
| `presence/{id}` | Presença em tempo real |
| `otpCodes/{uid}` | Códigos de 2FA (hash), inacessíveis ao cliente |
| `platformConfig/{doc}` | Feature flags e configuração global; `branding` guarda a identidade da plataforma (nomes, cor, logo, textos da tela de entrada, rodapé, suporte e a versão atual dos termos), com o histórico dos termos em `branding/termosVersoes/{versão}`; `avisos` guarda o aviso para todos (`aviso`) e o modo manutenção (`manutencao`); `seguranca` guarda os itens de console confirmados pela administração (`confirmados.app_check`, `confirmados.chave_api`); `servicosDocumento` guarda os endereços dos serviços de documento no Cloud Run (`urls.conversao`, `urls.ocr`, `urls.languagetool`, `urls.ia_local`), gravados pelo workflow ([SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)) |
| `platformAdmins/{uid}`, `platformStats/{doc}` | Super-admins e estatísticas da plataforma |
| `platformOcorrencias/{id}` | Ocorrências da plataforma (custo, rotina, segurança) com gravidade, contagem e aviso; id derivado da chave do fato. Só as Functions leem e gravam. Ver [OCORRENCIAS.md](./OCORRENCIAS.md) |
| `platformTelaErros/{impressão}`, `platformDesempenho/{AAAA-MM-DD}` | Erros de tela (quantas pessoas, em resumo criptográfico) e rapidez das páginas somada por dia, página e aparelho, gravados pela Function `telaRegistro` a partir de `src/lib/telaRegistro.js` (web-vitals). Só as Functions leem e gravam. Ver [OCORRENCIAS.md](./OCORRENCIAS.md) |
| `platformRoutines/{chave}` | Última execução, último erro e as 10 últimas execuções de cada rotina agendada (só as Functions leem e gravam) |
| `sec*` | Processo Eletrônico (processos, ritos, tipos, unidades, modelos, sessões, certames e o que segue acima), fechadas ao cliente |
| `secSinais/{orgId}` | Sinal de mudança do órgão (hora e id do último processo mudado), gravado pelas functions; o membro ativo do órgão o lê em tempo real para as telas se atualizarem |

As regras de cada coleção estão em [SECURITY_REFERENCE.md](./SECURITY_REFERENCE.md#2-regras-do-firestore).

---

## 6. Frontend: inicialização e navegação

`src/main.jsx` → `src/App.jsx`, que monta, nesta ordem: `ErrorBoundary`,
`FirebaseAuthProvider` (`src/lib/FirebaseAuthContext.jsx`),
`FeatureFlagsProvider`, tema V2 e alternância de tema, `QueryClientProvider`,
roteador, `NavigationTracker` e `TwoFactorGate`.

As rotas são geradas de `src/pages.config.js` (uma rota `/<NomeDaPágina>` por
página). Cada página é importada com `React.lazy` e vira um arquivo próprio do
build, baixado só quando é aberta; enquanto ele chega, o `Suspense` do
`LayoutWrapper` (`src/App.jsx`) mostra "Carregando…" na área do conteúdo,
com o menu na tela. Dentro das páginas, as abas pesadas também são sob
demanda: na página do órgão, Jurimetria, Panorama, Resumos, Calendário,
Administração e páginas próprias; no Processo Eletrônico, a tela do processo
(com o editor), Sessões e Painel; a exportação para Excel e PDF só no clique.
Firebase e React ficam em `vendor-firebase` e `vendor-react` (o Storage, usado só no envio de arquivo, fica à parte em `vendor-firebase-storage`)
(`manualChunks` no `vite.config.js`), que mudam pouco e continuam no cache do
navegador de um deploy para outro. Depois de um deploy, uma aba antiga que
pede um arquivo que não existe mais recarrega uma vez sozinha
(`vite:preloadError` em `src/main.jsx`). Antes disso, a aba aberta é avisada:
o build grava `/versao.json` com a versão (commit do Actions ou hora do build,
plugin `sigo-versao` no `vite.config.js`, a mesma que vai no código como
`VITE_SIGO_VERSAO`); ao voltar à aba e a cada 10 minutos, `src/lib/novaVersao.js`
compara e, se mudou, mostra uma vez "Há uma versão nova do SIGO" com
**Atualizar** (recarrega só quando a pessoa clica). Só em produção.

Medido no build (gzip): antes, um arquivo único de ~1,6 MB para qualquer
página. Agora, ~257 KB comuns a todas, ~433 KB para a página do órgão e ~600
KB para a lista do Processo Eletrônico (~670 KB com um processo aberto). Dentro do órgão, a aba ativa vive em `?tab=`, o que permite
compartilhar links e recarregar sem perder o lugar. A lista de abas vem de
`getOrganizationTabs` (`src/lib/organizationModules.js`), lida pelo hook
`useOrganizationTabs` (`src/hooks/useOrganizationTabs.js`, que aplica as flags
e o filtro do Painel Administrativo). A mesma lista alimenta a barra
horizontal (`OrgTabBar`), o sub-menu lateral e o tour. Uma aba pode ter página
própria (`page`): hoje só o Processo Eletrônico, cujo endereço `orgTabUrl`
devolve; no `Layout`, essa página conta como página do órgão (sub-menu aberto,
órgão ativo vindo de `?org=`).

### Voltar à página anterior

A seta do navegador e as setas de voltar da tela levam à página em que a pessoa
estava, não a uma página fixa (`src/lib/voltar.js`):

- **Botões de voltar** (`useVoltar`): fazem o mesmo que a seta do navegador
  (`navigate(-1)`) quando há página anterior do SIGO na aba (`history.state.idx`
  do React Router maior que 0). Só quem chegou por link direto vai a um destino de
  reserva, trocando a entrada atual (`replace`), para a seta do navegador não trazer
  de volta a tela que se fechou. Usam: seta do cabeçalho do órgão (reserva: Meu
  Perfil) e do Processo Eletrônico (reserva: o órgão), "voltar" do processo
  eletrônico, da sessão de julgamento, da disputa, do processo no Portal e das
  fichas de órgão e de pessoa no Painel da plataforma.
- **Abas no endereço entram no histórico**: `?aba=` do Processo Eletrônico, do
  Painel › Processo Eletrônico, da Estrutura do órgão e da Inteligência artificial,
  e `&lab=` do Assistente. Antes trocavam a entrada (`replace`) e a seta do navegador
  pulava todas as abas.
- **Fichas dos módulos no histórico** (`useAbrirDaUrl` com `aberto` e `fechar`):
  em Consultas, Expedientes e Parcerias (Lista e Quadro), Jurimetria e páginas próprias, abrir a
  ficha põe `?abrir=<id>` no endereço; a seta do navegador fecha a ficha e a de
  avançar a reabre; fechar pela tela volta à entrada da lista (a ficha guarda numa
  ref as entradas que empilhou, porque os filtros trocam a entrada e apagam o
  `state`). As demais janelas (formulários, confirmações) não entram no histórico:
  fecham com Esc ou no X, para a seta do navegador não descartar o que se digitava.
- **Lista ou Quadro**: um link para a ficha abre na vista que a pessoa escolheu por
  último, não sempre na Lista (ver FEATURES_REFERENCE.md, seção 3).
- **Login no meio do caminho** (`irParaEntrar` e `destinoDepoisDeEntrar`): Início,
  Meu Perfil e a página do órgão, sem sessão, vão à entrada guardando o endereço
  pedido; depois de entrar, a pessoa volta a ele (antes ia sempre ao Início). Só
  caminho interno é aceito. A ida à entrada e a volta trocam a entrada do histórico.
- **Redirecionamentos de endereço antigo** (Secretaria → Processo Eletrônico,
  `?tab=laboratorio`, aba desligada → Informações Gerais) continuam com `replace`:
  assim a seta do navegador não cai de novo no endereço que redireciona.

Teste: `src/lib/voltar.test.js` e `scripts/e2e-voltar.mjs` (emuladores).

Ajuda e Termos são públicas, mas para quem está logado abrem dentro do
`Layout`, com o menu. Landing, Portal e Conferir seguem sem o menu.

> Use sempre `useAuth` de `@/lib/FirebaseAuthContext`.

### Configuração do Firebase no cliente

`src/config/firebase.js` lê as variáveis `VITE_FIREBASE_*`. Se estiverem
ausentes ou com valores de exemplo, usa a **configuração do projeto de
produção** embutida no arquivo. Ou seja: `npm run dev` sem `.env` conecta à
base real. Para trabalhar isolado, use os emuladores
(`VITE_USE_EMULATORS=true`; ver [DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md)).

---

## 7. Implantação

- **CI** (`.github/workflows/ci.yml`): em push para `main`/`development` e em
  todo pull request — instala dependências, `npm run lint`, `npm run
  typecheck`, compila as functions e faz o build do frontend.
- **Deploy** (`.github/workflows/deploy.yml`): a cada push em `main` (ou
  manualmente) publica hosting, functions, regras e índices no projeto Firebase
  `protagonista-rpg`. O `firebase.json` declara o site `sigo`; como esse ID é
  reservado globalmente, o workflow usa o primeiro disponível de uma lista
  (hoje `sigo-caocipp`) e reescreve o `firebase.json` durante o deploy. Sem os
  segredos de deploy, o job termina verde sem publicar.
- **Red team da IA** (`.github/workflows/redteam-ia.yml`): só sob demanda;
  ataca o redator do assistente com o promptfoo. Sem o segredo
  `REDTEAM_API_KEY`, termina verde. Ver [SEGURANCA_IA.md](./SEGURANCA_IA.md).
- **Serviços de documento** (`.github/workflows/servicos-documento.yml`):
  quando `servicos/` muda no `main` (ou manualmente), implanta no Cloud Run
  quatro serviços privados que as functions chamam (Gotenberg, OCRmyPDF,
  LanguageTool, IA local) e grava os endereços em `platformConfig/servicosDocumento`.
  Sem as permissões, termina verde sem mudar nada. Ver
  [SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md).
- Os segredos e a configuração do Cloud Scheduler estão em
  [DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md#6-deploy) e
  [CI-DEPLOY-PERMISSIONS.md](./CI-DEPLOY-PERMISSIONS.md).
