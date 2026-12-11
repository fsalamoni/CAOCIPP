# Guia de desenvolvimento

Como preparar o ambiente, rodar o SIGO localmente, fazer uma alteração
completa e publicar.

---

## 1. Pré-requisitos

- **Node.js 22** (mesma versão do CI e do runtime das Cloud Functions).
- **npm** (o repositório usa `package-lock.json`).
- **Firebase CLI**: já vem como dependência (`npx firebase …`); a instalação
  global é opcional.
- **Java 11+**, só se for usar os emuladores do Firestore.
- Uma conta Google com acesso ao projeto Firebase, para deploy manual ou para
  usar a base real.

---

## 2. Instalação

```bash
git clone https://github.com/fsalamoni/CAOCIPP.git
cd CAOCIPP
npm install
npm --prefix functions-v2 install
cp .env.example .env      # opcional, ver abaixo
```

A biblioteca de planilhas `xlsx` vem do CDN oficial da SheetJS
(`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, nos dois
`package.json`), porque a versão do npm tem falhas de segurança sem correção.
A instalação precisa de acesso a esse endereço; para atualizar, troque a
versão no endereço e rode `npm install` de novo.

### Variáveis do frontend (`.env`)

| Variável | Uso |
|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Configuração web do Firebase |
| `VITE_USE_EMULATORS` | `true` liga os emuladores locais (só em `npm run dev`) |
| `VITE_CONSULTAS_CAO_*` | Opcionais, legado da versão Base44 |

> **Atenção.** Sem `.env` (ou com os valores de exemplo), `src/config/firebase.js`
> usa a configuração do **projeto de produção**. Qualquer gravação feita no
> `npm run dev` vai para a base real. Para testar sem risco, use os emuladores.

### Variáveis das Cloud Functions (`functions-v2/.env`, nunca versionado)

| Variável | Uso |
|---|---|
| `EMAIL_API_KEY` | Chave do Resend (2FA e relatórios por e-mail) |
| `PLATFORM_ADMIN_EMAILS` | E-mails com acesso de super-admin garantido (bootstrap) |
| `BILLING_BQ_PROJECT`, `BILLING_BQ_DATASET`, `BILLING_BQ_TABLE` | Export do Cloud Billing para a aba Custos |

Todas são opcionais: sem elas, a funcionalidade correspondente fica inativa e
nada quebra.

---

## 3. Rodando localmente

```bash
npm run dev                                   # Vite em http://localhost:5173
```

Com emuladores (base isolada):

```bash
npm --prefix functions-v2 run build:local
npx firebase emulators:start --only auth,firestore,functions
# em outro terminal, com VITE_USE_EMULATORS=true no .env:
npm run dev
```

O app se conecta a Auth em `localhost:9099`, Firestore em `localhost:8080` e
Functions em `localhost:5001`.

---

## 4. Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção em `dist/` |
| `npm run preview` | Serve o build localmente |
| `npm run lint` / `npm run lint:fix` | ESLint (inclui `no-use-before-define`: variável lida antes do seu `const`, que só quebraria na execução) |
| `npm run typecheck` | `tsc` sobre o frontend (`jsconfig.json`) |
| `npm --prefix functions-v2 run build:local` | Compila as functions para `functions-v2/lib/` |
| `npm --prefix functions-v2 run serve` | Compila e sobe só o emulador de functions |

**Verificação antes de abrir um PR** (o mesmo que o CI roda):

```bash
npm run lint && npm run typecheck && npm --prefix functions-v2 run build:local
npm --prefix functions-v2 test && npm run test:lib && npm run test:rules && npm run build
```

### Testes

| Comando | O que cobre |
|---|---|
| `npm --prefix functions-v2 test` | Regras de negócio das Functions do Processo Eletrônico (`functions-v2/test/*.test.js`, `node:test`). |
| `npm run test:lib` | Motores puros do frontend (`src/lib/*.test.js`), como o motor de ritos. |
| `npm run test:rules` | `firestore.rules` no emulador (precisa de Java 21+): perfis só do próprio usuário, nenhuma escrita direta em registros, auditoria só para criador e admins, coleções da Secretaria fechadas. |

Os três rodam no CI. Ao mudar uma regra do Firestore, acrescente o caso em
`scripts/test-rules.mjs`. As portas dos emuladores ficam em `firebase.json`
(`emulators`).

Os testes de ponta a ponta (`scripts/e2e-*.mjs`) rodam à mão, nos emuladores,
com o site de `sh scripts/vite-emulador.sh` (porta 5173); cada script diz no
topo como rodar. O CI (job `telas`) roda só cinco, os que quebram em silêncio
quando um texto ou uma rota muda: `e2e-politicas`, `e2e-kanban-teclado`, `e2e-minha-conta`, `e2e-anonimizacao` e
`e2e-acessibilidade`. Os demais continuam à mão: ao mudar texto de tela,
procure em `scripts/`.

**Acessibilidade:** `scripts/e2e-acessibilidade.mjs` passa o axe-core
(WCAG 2.1 A e AA) em 25 telas principais, nos temas claro e escuro, a 1440 px,
e falha com qualquer problema sério ou crítico (nome de botão e de campo,
contraste, região rolável sem foco). Rode depois de mexer numa tela; `A_SO`
limita às telas pedidas, `A_TEMA=claro|escuro` a um tema e `A_HTML=1` mostra o
HTML de cada elemento apontado. No tema claro, texto em `text-slate-400` sobre
branco não passa no contraste: use `text-slate-500 dark:text-slate-400`.

> **Atenção:** no emulador de Functions, `admin.firestore.FieldValue` chega
> indefinido para as funções que o usam (o emulador embrulha `admin.firestore`).
> Em produção funciona normalmente. Para testes locais com dados, semeie o
> Firestore direto (token `Bearer owner` na API REST do emulador), como faz
> `scripts/test-rules.mjs`.

---

## 5. Convenções do código

- **Idioma.** Interface, mensagens de erro e comentários em português.
- **Escrita sempre por Cloud Function.** Nova operação de gravação = nova
  função `onCall` em `functions-v2/src/<domínio>/`, exportada em
  `functions-v2/src/index.ts`, com wrapper em `src/services/functionsService.js`.
  Toda função começa conferindo `request.auth`, o vínculo
  `userOrganizations/{uid}_{orgId}`, a atribuição necessária e se o
  `organization_id` do documento é o da requisição.
- **Regras espelhadas.** Cálculo de fase, aliases de campos, requisitos de fase
  e atribuições existem no servidor e no cliente. Ao mudar um lado, mude o
  outro; os comentários no topo de cada arquivo apontam o espelho
  (ex.: `shared/validators.ts` ↔ `src/utils/parceriaPhases.js`,
  `shared/permissions.ts` ↔ `src/constants/orgPermissions.js`).
- **Compatibilidade de dados.** Campos novos são aditivos; registros antigos
  sem o campo precisam continuar funcionando (padrão "ausente = comportamento
  atual"). Nunca reescrever ou apagar dados existentes numa migração sem
  autorização explícita.
- **Novos recursos atrás de flag.** Cadastre a flag em
  `src/constants/featureFlags.js`. Para nascer desligada, inclua a chave em
  `OPTIONAL_FLAG_KEYS`; tirar de lá torna a flag integrada (ligada para todos).
- **Novo módulo do órgão.** Registrar em `BUILTIN_MODULES`,
  `BUILTIN_MODULE_META`, `resolveBuiltinModules` e `getOrganizationTabs`
  (`src/lib/organizationModules.js`); acrescentar a coleção a
  `ORG_SCOPED_COLLECTIONS` (`organizations/delete.ts`), às regras e aos índices.
- **`functions-v2/lib/` é versionado.** Depois de mudar `functions-v2/src`,
  rode `npm --prefix functions-v2 run build:local` e inclua o `lib/` no commit.
- **Documentação no mesmo PR.** Toda mudança de comportamento, dados, telas,
  permissões ou estrutura atualiza os documentos correspondentes em `docs/`
  (ver o índice em [README.md](./README.md)).
- **Processo Eletrônico: modelos da plataforma × do órgão.** Modelos de rito
  da plataforma ficam em `src/lib/modelos/<área>.js` (DSL em `dsl.js`) e são
  só leitura; nada no banco os representa. Depois de mudar um modelo,
  regenere o catálogo de [MODELOS_DE_RITO.md](./MODELOS_DE_RITO.md). Toda
  ferramenta nova do rito (um `pede` novo, uma opção da fase) entra no editor
  (`RegrasDaFase.jsx`, `PropostaRito.jsx`) para qualquer rito, com a
  explicação no Guia do rito (`GuiaRito.jsx`, o glossário é travado por
  teste), e passa pelo pacote para outro órgão (`shared/pacoteRito.ts`) se
  citar id do órgão (unidade, modelo ou página).
- **Lógica processual.** Antes de mexer no Processo Eletrônico, leia
  [LOGICA_PROCESSUAL.md](./LOGICA_PROCESSUAL.md): o que vai aos autos, o que
  as partes veem e o que fica interno. Nada interno vai às partes.

---

## 6. Deploy

### Fluxo

1. Trabalhe num branch e abra um pull request para `main`.
2. O **CI** (`.github/workflows/ci.yml`) roda lint, typecheck, testes, regras
   no emulador e os dois builds. Commit novo no mesmo PR cancela a rodada
   antiga. Se o CI falhar num push em `main`, abre (ou comenta) a issue
   "Testes falharam no main". O workflow **Segurança**
   (`.github/workflows/seguranca.yml`) procura segredos (gitleaks),
   vulnerabilidades novas nas dependências (osv-scanner, só no PR) e padrões
   de código inseguros (semgrep); ver
   [SECURITY_REFERENCE.md](./SECURITY_REFERENCE.md#6-proteções-específicas).
   **Para economizar minutos do Actions** (repositório privado tem franquia
   mensal): mudança só em `docs/` ou em arquivos `.md` não roda CI, Segurança
   nem deploy; os testes de tela (`telas`) e o semgrep (`codigo`) rodam só no
   PR, porque o merge em `main` leva o mesmo código já conferido. Em `main`
   ficam o job `build` do CI e a busca de segredos.
3. Ao fazer merge em `main`, o workflow **Deploy to Firebase**
   (`.github/workflows/deploy.yml`) publica **só o que mudou** desde a última
   publicação que deu certo, no projeto `protagonista-rpg`:
   - `functions-v2/` (fora `test/` e `.md`) → functions;
   - `src/`, `public/`, `index.html`, configuração do Vite/Tailwind e
     `package*.json` → hosting;
   - `firestore.rules` / `firestore.indexes.json` → firestore;
   - `storage.rules` → storage;
   - mudança em `firebase.json` ou no próprio `deploy.yml` → tudo.
   Mudança só em documentação não publica nada. O disparo à mão
   (*Actions → Deploy to Firebase → Run workflow*) publica tudo; se a API do
   Cloud Functions recusar por cota ("Quota Exceeded"), o passo tenta de novo
   até 3 vezes, com 90 s de intervalo.
   Motivo: cada publicação das functions reconstrói as ~93 funções no Cloud
   Build e guarda imagens no Artifact Registry, o que custa. Depois de publicar
   as functions, o workflow aplica uma limpeza de imagens antigas (3 dias).
   Se a publicação falhar, abre (ou comenta) a issue "Publicação em produção
   falhou". Ver [OCORRENCIAS.md](./OCORRENCIAS.md).
4. Confira em <https://sigo-caocipp.web.app>.

### Segredos do repositório (GitHub → Settings → Secrets and variables → Actions)

| Segredo | Obrigatório | Uso |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT` (recomendado) ou `FIREBASE_TOKEN` | Sim | Autenticação do deploy |
| `VITE_FIREBASE_*` (seis variáveis) | Sim | Configuração do frontend publicado |
| `EMAIL_API_KEY`, `PLATFORM_ADMIN_EMAILS`, `BILLING_BQ_*` | Não | Viram `functions-v2/.env` durante o deploy |
| `LAB_CHAVE_MESTRA` | Não | Chave-mestra do cofre de chaves de IA do Laboratório: 32 bytes em base64 (`openssl rand -base64 32`). Sem ela, o cofre usa uma chave gerada no banco. Não trocar depois de usada: as chaves salvas com ela deixariam de abrir |
| `VITE_CONSULTAS_CAO_*` | Não | Legado |

Sem os obrigatórios, o deploy termina verde **sem publicar nada**.

### Particularidades

- **ID do site.** `firebase.json` declara o site `sigo-caocipp` (o ID `sigo`
  é reservado por outro projeto).
- **Projeto compartilhado.** `protagonista-rpg` hospeda outros apps. As
  functions do SIGO usam o codebase `sigo` e o deploy roda em dois passos:
  hosting, functions e storage com `--force`; regras e índices do Firestore
  sem `--force`, para não apagar índices de outros apps. Riscos e limites em
  [SECURITY_REFERENCE.md](./SECURITY_REFERENCE.md#projeto-firebase-compartilhado-isolamento).
- **Site legado.** `consultascao` serve `dist-redirect/` e redireciona tudo
  (301) para `https://sigo-caocipp.web.app`.
- **Funções agendadas.** O deploy cria e atualiza os jobs do Cloud Scheduler;
  a conta de serviço precisa dos papéis *Cloud Scheduler Admin* e *Cloud Run
  Admin* (este para o Firebase ler e gravar quem chama a função) — ver
  [CI-DEPLOY-PERMISSIONS.md](./CI-DEPLOY-PERMISSIONS.md).
- **Domínio próprio.** `*.web.app` não pode ser domínio personalizado de outro
  site. Para um endereço como `sigo.mp.rs.gov.br`, é preciso registrar o
  domínio e associá-lo ao site `sigo-caocipp` no console do Firebase, além de
  incluí-lo nos domínios autorizados do Firebase Auth e nas origens do OAuth.

### Deploy manual (emergência)

```bash
npx firebase login
npm --prefix functions-v2 run build:local && npm run build
npx firebase deploy --only hosting,functions --project protagonista-rpg --force
npx firebase deploy --only firestore --project protagonista-rpg   # sem --force: não apaga índices de outros apps
```

---

## 7. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Listas vazias logo após publicar índices | Índices do Firestore ainda em construção; aguarde alguns minutos. |
| "useAuth must be used within an AuthProvider" | Import de `@/lib/AuthContext` em vez de `@/lib/FirebaseAuthContext`. |
| Página de módulo não aparece | Flag global desligada ou módulo desligado em *Páginas e Módulos* (`moduleConfig`). |
| Login falha num domínio novo | Domínio não incluído em *Firebase Auth → Authorized domains* e nas origens do OAuth no Google Cloud. |
| Mudança nas functions não chegou ao deploy | `functions-v2/lib` desatualizado no commit — recompile. O deploy também compila no `predeploy`. |
