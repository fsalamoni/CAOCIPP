# Segurança, privacidade e LGPD

Como o SIGO autentica, autoriza e protege os dados — e quais limites existem
hoje. Este documento descreve o que o código faz; quando algo é só convenção
de interface, isso é dito.

---

## 1. Modelo em camadas

| Camada | Onde | O que garante |
|---|---|---|
| Autenticação | Firebase Authentication (Google, e-mail e senha, link por e-mail) | Toda leitura e escrita exige usuário autenticado. |
| Regras do Firestore | `firestore.rules` | Leitura só para membros do órgão dono do documento; coleções sensíveis fechadas para escrita do cliente. |
| Cloud Functions | `functions-v2/src/**` | Validação de dados, papel, atribuições, fase, IDOR (o `organization_id` do documento é comparado ao da requisição) e auditoria. |
| Interface | `src/**` | Esconde o que o usuário não pode fazer. **Nunca é a garantia** — o servidor confere de novo. |

Regra geral do projeto: *a interface avisa, o servidor exige.*

---

## 2. Regras do Firestore

Auxiliares: `isAuthenticated()`, `isOwner(uid)`, `isMemberOf(orgId)` (existe
`userOrganizations/{uid}_{orgId}` **e o vínculo está ativo**, ou seja, sem
`active == false`, `org_suspended == true` ou `user_blocked == true`), `hasRole(orgId, roles)` e
`isPlatformAdmin()` (claim `platformAdmin`, e o registro
`platformAdmins/{uid}` não pode estar com `active == false`: o acesso
retirado vale na hora, mesmo com o claim ainda no token já emitido).

**Órgão suspenso pela plataforma (desde 17/11/2026).** A ação `suspender` da
Function `platformOrg` (só super-admin, motivo obrigatório) grava
`platform_suspension` no órgão e `org_suspended`, `org_suspended_nome` e
`org_suspended_motivo` em todos os vínculos dele. As regras e as Functions
leem só o vínculo (helper `vinculoBloqueado` em `shared/vinculo.ts`), então a
suspensão não custa leitura a mais: ninguém do órgão lê nem grava nada, nem o
criador; o próprio vínculo continua legível, para a tela mostrar nome e
motivo. O Processo Eletrônico trata o órgão suspenso como módulo suspenso
(`peSuspensoPlataforma`), o que tira também o Portal das partes; o convite
(`joinOrganization`) recusa entrada. `reativar` apaga as marcas. Nenhum dado é
apagado. Auditado no `auditLogs` da plataforma e do órgão. Coberto por
`scripts/test-rules.mjs` e `functions-v2/test/vinculo.test.js` (que também
trava toda Function a usar o helper).

**Pessoa bloqueada pela plataforma (desde 17/11/2026).** O login (Firebase
Auth) é compartilhado com outros sistemas, então o bloqueio **nunca** desativa
a conta nem revoga tokens: vale só no SIGO. A ação `bloquear` da Function
`platformUser` (só super-admin, motivo obrigatório; recusa a si mesmo e outro
super-admin) grava `platformBlocks/{uid}` (lido só pela própria pessoa e por
super-admin; escrita só pelas Functions, porque `users/{uid}` é editável pelo
dono) e `user_blocked` + `user_blocked_motivo` em todos os vínculos. As regras
(`isMemberOf`) e as Functions (`vinculoBloqueado`) recusam o vínculo marcado;
o Portal das partes, `createOrganization` e `joinOrganization` leem
`platformBlocks` (`exigirContaLiberada`). `desbloquear` apaga as marcas.
Auditado. A lista de pessoas não lê o Auth inteiro: parte dos vínculos, dos
perfis com `platform_name` e dos super-admins, e só complementa pelo Auth.

**Membro removido perde o acesso na hora.** A remoção de membro é lógica
(`removeMember` grava `active: false` e `left_at`, para guardar a data de
saída). Até 16/11/2026 as regras e quase todas as Functions conferiam só se o
vínculo existia, e o membro removido seguia lendo processos, expedientes,
parcerias, bases, o órgão e (se era admin) a auditoria, e podia criar e editar
registros pelas Functions. Desde então `isMemberOf` exige o vínculo ativo, e
toda Function que confere o vínculo recusa o inativo (Consultas, Expedientes,
Parcerias, Jurimetria, Panorama, páginas próprias, comentários, importações,
órgão, membros, auditoria de acesso, anonimização e webhooks; o Processo
Eletrônico já recusava). `getUserOrganizations` não lista mais o órgão do qual
a pessoa saiu. Coberto por `scripts/test-rules.mjs` (leitura e lista).

| Coleção | Leitura | Escrita pelo cliente |
|---|---|---|
| `users/{uid}` | Só o próprio usuário ou super-admin (nomes de colegas vêm de `userOrganizations`) | Só o próprio usuário |
| `userPreferences/{uid}` | Só o próprio | Só o próprio |
| `organizations/{id}` | Membros | **Nenhuma** (só Functions) |
| `userOrganizations/{id}` | O próprio vínculo ou membros do mesmo órgão | **Nenhuma** |
| `processes`, `expedientes`, `parcerias` | Membros do órgão | **Nenhuma** (só Functions, que validam campos, permissões e gravam histórico). Subcoleções `history`, `aditivos`, `comments`: nenhuma. |
| `juris`, `jurimetriaTemplates`, `panoramaBases`, `panoramaRegistros`, `panoramaTemplates`, `entityTypes`, `customRecords` | Membros do órgão | **Nenhuma** |
| `auditLogs` | Só criador e admins do órgão | **Nenhuma** |
| `notifications` | Só o destinatário | Só marcar como lida (`read`, `read_at`); criadas só pelas Functions (menções e avisos do Processo Eletrônico) |
| `presence` | Membros do órgão | Só o próprio heartbeat |
| `otpCodes` | **Nenhuma** | **Nenhuma** |
| `platformConfig` | `featureFlags`: qualquer autenticado. `branding` e `avisos`: públicos, mesmo sem login (a tela de entrada mostra; só texto de vitrine, sem dado pessoal). Demais documentos (`emailProvider`, `quotas`, `servicosDocumento`): só super-admin | **Nenhuma** |
| `platformAdmins` | O próprio registro ou super-admin | **Nenhuma** |
| `platformStats` | Só super-admin | **Nenhuma** |
| `platformOcorrencias` | **Nenhuma** (a tela lê pela Function `platformOcorrencias`, que revalida o super-admin) | **Nenhuma** |
| `platformTelaErros`, `platformDesempenho` | **Nenhuma** (o Diagnóstico lê pela Function `platformDiagnostico`) | **Nenhuma** (grava só a Function `telaRegistro`, com conta logada). Erros de tela guardam a página sem parâmetros, a mensagem com e-mails e números mascarados, o trecho do código e o navegador; quem teve o erro vira resumo criptográfico, sem uid. A rapidez guarda só somas por dia, página e aparelho |
| `sec*` (Processo Eletrônico) | **Nenhuma** (tudo pelas Functions `secretaria*`), salvo `secPaineis` (quem está em `leitores`) e `secSinais` | **Nenhuma** |
| `secSinais/{orgId}` | Membro ativo do órgão, um documento por vez (`get`; sem listar). Guarda só a hora da última mudança e o id do processo, sem número, assunto ou parte | **Nenhuma** (gravado pelas Functions) |

Desde novembro de 2026 nenhuma coleção aceita escrita direta do cliente, exceto
o próprio perfil, as próprias preferências, a marcação de notificação lida e o
heartbeat de presença. Antes disso, Consultas, Expedientes e Parcerias aceitavam
escrita direta, o que pulava as validações das Functions; e `users` era legível
por qualquer conta autenticada, o que expunha e-mails (inclusive a partes do
Portal). As duas brechas foram fechadas e são cobertas pelo e2e nos emuladores.

### Projeto Firebase compartilhado (isolamento)

O SIGO roda no projeto `protagonista-rpg`, que também hospeda outros apps.
Hoje ele usa o banco `(default)` do Firestore, o bucket padrão do Storage, o
mesmo Firebase Authentication e as mesmas contas de serviço desses apps. O que
isso significa, de fato:

- **Regras.** Um banco tem um único conjunto de regras. Cada deploy do SIGO
  publica `firestore.rules` (e `storage.rules`) para o banco e o bucket
  inteiros: coleções de outro app ficam negadas ao cliente. Se outro app
  publicar as regras dele, as do SIGO são substituídas e os dados do SIGO
  ficam sob as regras desse app.
- **Contas.** Quem tem conta em outro app do projeto é "autenticado" para o
  SIGO. Por isso nenhuma regra do SIGO libera dado só por autenticação (a
  única exceção é `platformConfig/featureFlags`, booleanos sem dado pessoal,
  e `platformConfig/branding`, a identidade pública da tela de entrada).
- **Identidade da plataforma (desde 17/11/2026).** Só a Function
  `platformBranding` grava (super-admin, auditado), validando no servidor:
  tamanhos de texto, cor `#RRGGBB` com contraste mínimo de 4,5 com o branco,
  logo só como imagem PNG, JPEG ou WebP em data URL de até 220 KB (SVG
  recusado: pode carregar script), e-mail e site de suporte (só `https://`).
  O aceite dos termos (`termos_versao_aceita`, `termos_aceitos_em`) fica no
  perfil da pessoa; é registro de ciência, não controle de acesso.
- **Aviso e modo manutenção (desde 17/11/2026).** Só a Function
  `platformAvisos` grava (super-admin, auditado; link do aviso só `https://`
  ou página interna `/…`). O modo manutenção é **bloqueio de tela**, não de
  segurança: quem não é super-admin vê só a tela de manutenção, mas as regras
  e as Functions continuam valendo como sempre. Serve para ninguém trabalhar
  durante uma intervenção; para barrar alguém de fato, suspenda o órgão ou
  bloqueie a pessoa.
- **Servidor e IAM.** Functions de qualquer app do projeto rodam com contas de
  serviço que leem e escrevem qualquer banco e bucket do projeto, e quem é
  Proprietário ou Editor do projeto também. Regras não limitam o Admin SDK.
- **Nomes.** As coleções do SIGO não têm prefixo (`users`, `organizations`…);
  um app que use o mesmo nome escreve nos mesmos documentos.

O que o deploy já faz para não interferir nos outros apps (desde 09/11/2026):
as functions usam o codebase `sigo` (o `--force` só remove functions do
próprio SIGO) e regras e índices do Firestore são publicados sem `--force`
(índices de outros apps não são apagados).

Isolamento completo só existe com o SIGO num **projeto Firebase próprio**
(contas, IAM, banco, bucket e cobrança separados). Um banco nomeado (por
exemplo `sigo`) e um bucket próprios no mesmo projeto separam regras e nomes,
mas não o Auth nem o IAM. As duas opções exigem copiar os dados de produção e
dependem de autorização expressa; nenhuma foi feita.

---

## 3. LGPD e proteção de dados

### Que dados pessoais o sistema guarda

- **Usuários:** nome, e-mail e foto da conta Google, função, e-mail de
  notificação.
- **Registros:** nomes de consulentes, partes de parcerias, responsáveis,
  descrições de objeto e observações; no Panorama e na Jurimetria, o que vier
  nas planilhas importadas pelo órgão (números de processo, réus, vítimas,
  comarcas etc., conforme a base).
- **Trilhas:** histórico de cada registro, `auditLogs` (quem fez o quê e
  quando), presença em tempo real.

### Controles existentes

| Controle | Como funciona |
|---|---|
| **Isolamento por órgão** | Nenhum membro lê dados de órgão do qual não participa (regras + Functions). |
| **Mínimo privilégio na administração** | Configurações sensíveis exigem atribuição específica; retenção, webhooks, automação e IA são exclusivas do criador. |
| **Restrição de acesso** (`access_restriction` nas Consultas) | Marca o registro como sigiloso na interface e, ao abri-lo, grava um evento de acesso. |
| **Log de acesso e exportação** (`access_audit_log`, integrado) | `logAccess` registra aberturas de registros restritos e exportações de tabela em `auditLogs`; `getOrgAccessLog` permite ao criador ou a admins consultar e exportar o histórico. |
| **Retenção e anonimização** (`data_retention_policy`, integrado) | Duas etapas, sempre manuais e só pelo criador: `previewAnonymization` lista as Consultas arquivadas há mais de `retentionConfig.anonymizeAfterDays` (padrão 365 dias); `runAnonymization` anonimiza apenas os IDs confirmados (até 300 por vez), revalidando a elegibilidade no servidor. Substitui o campo **consulente** por "Consulente anonimizado (LGPD)"; nos textos livres (objeto, decisão e observações) tira CPF, CNPJ, e-mail e telefone e, com a IA local no ar, nomes de pessoas e endereços ([SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)); no histórico (`activity_log` e subcoleção `history`) e nos comentários, tira o nome antigo do consulente e CPF, CNPJ, e-mail e telefone, mantendo quem agiu e quando (`limparEntrada`, sem reconhecimento de nomes por IA); registra em `auditLogs`. |
| **Direitos do titular no Perfil** (`minhaConta`) | "Baixar meus dados" devolve em JSON só o que é da conta: Auth, `users`, `userPreferences`, vínculos, avisos, ações em `auditLogs` e processos em que é parte (até 500 por lista); registros dos órgãos não entram. "Encerrar minha conta" (confirmação digitada) desativa todos os vínculos, apaga `users`, `userPreferences`, `otpCodes`, avisos e presença. Não apaga nem revoga a identidade do Firebase Auth (projeto compartilhado com outros apps) nem o nome nos registros e no histórico dos órgãos. Criadora de órgão e administração da plataforma não encerram por ali. |
| **Exportações no navegador** | PDF, Excel, CSV, Word, JSON e Markdown são gerados localmente; nenhum dado vai a serviço externo. Valores de célula iniciados por `=`, `+`, `-`, `@` recebem `'` (proteção contra injeção de fórmulas). |
| **Preferências locais** | `localStorage` guarda preferências de exibição (chaveadas por órgão), a última busca das tabelas (que pode ser um número de registro), marcações de leitura dos autos e o rascunho de proposta de rito; nunca o conteúdo dos registros. Inventário na página pública `/Cookies` ([POLITICAS.md](./POLITICAS.md)). |
| **Políticas públicas** | Termos, privacidade e LGPD, cookies e acessibilidade abrem sem login ([POLITICAS.md](./POLITICAS.md)); o órgão usuário é o controlador e o autor do SIGO, o operador. |
| **Cabeçalhos HTTP** | `firebase.json`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security` (1 ano), `Permissions-Policy` (câmera, microfone, localização, pagamento e USB desligados), `Content-Security-Policy: base-uri 'self'; frame-ancestors 'none'` (sem restringir scripts: o login do Google e o Firebase carregam de domínios próprios). |
| **Localização do processamento** | Cloud Functions em `southamerica-east1` (São Paulo). A localização do banco Firestore é definida no projeto Firebase e não consta do repositório. |

### Limites conhecidos (importantes para a avaliação de conformidade)

1. **Hospedagem e identidade não institucionais.** O sistema roda num projeto
   Firebase mantido pela equipe, com contas Google, fora da infraestrutura e do
   login do MPRS, e não passou por homologação da TI institucional.
2. **"Restrição de acesso" não restringe leitura.** Todo membro do órgão lê
   todos os registros do órgão, inclusive os marcados como restritos. A
   marcação serve para sinalizar e auditar, não para bloquear.
3. **Dependências (`npm audit`, revisto em 12/12/2026).** A biblioteca de
   planilhas `xlsx` (SheetJS) é instalada na versão corrigida 0.20.3 do CDN
   oficial da SheetJS (`https://cdn.sheetjs.com/...`), no navegador e nas
   Functions: a do npm (0.18.5) tinha poluição de protótipo e ReDoS ao ler
   planilha maliciosa. O `sharp` (imagens enviadas, inclusive pelas partes)
   foi para 0.35.5, que corrige falhas da libvips, libheif e librsvg.
   Em 06/12/2026: `npm audit fix` nos dois pacotes (fecha as críticas de
   `cross-spawn` e `websocket-driver` e a alta do `dompurify`),
   `react-router-dom` 7.18.7 (redirecionamento aberto e ReDoS do 6), SDK do
   Firebase 13 (fecha os avisos do `undici`), saída do `@base44/sdk` e do `zod`
   (sem uso no código; levavam `socket.io-client` e `ws`) e `firebase-tools`
   em `devDependencies` (só publica, não vai ao site).
   Em 12/12/2026: SDK do Firebase 13.5 (traz o `@grpc/grpc-js` 1.14, fora da
   faixa afetada; fecha as 4 altas da cadeia `grpc-js`), `firebase-tools`
   15.39 e, nas Functions, `node-html-parser` 9 (fecha as moderadas do
   `css-what` e do `css-select`). O `overrides` do `package.json` do app força,
   dentro das ferramentas de desenvolvimento, o `tar` 8 (o `firebase-tools` só
   o usa para empacotar App Hosting, que o SIGO não usa, e o `node-gyp` para
   compilar o `re2`), o `glob` 14 (usado pelo `archiver`, `exegesis` e
   `rimraf`, conferidos com a versão nova) e o `uuid` 11 dentro do `gaxios`.
   O SDK do Firebase 13.5 declara Node 24.12 ou mais; o CI segue no Node 22
   (só aviso de engine: o SDK roda no navegador, e o teste de regras no
   emulador passou no Node 22).
   Continuam abertas, sem correção que não quebre: 3 moderadas do
   `@opentelemetry/core` (memória sem limite no cabeçalho Baggage) dentro do
   `@google-cloud/pubsub` do `firebase-tools`. A correção exige o
   `@opentelemetry/core` 2, que o `pubsub` não aceita. Só roda nos emuladores
   e na publicação, nunca no site nem nas Functions.
   As Functions estão sem aviso (`npm audit`: 0): passaram ao `firebase-admin`
   14 e ao `@google-cloud/bigquery` 9, e o `firebase-functions-test`, sem uso,
   saiu. O `firebase-admin` 14 retirou a forma `admin.firestore()`; o servidor
   e os scripts de teste a mantêm por `functions-v2/src/shared/admin.ts`, que a
   refaz sobre a API modular. A consulta de custos no BigQuery não foi
   exercitada com a versão 9 (depende da exportação de faturamento, ainda não
   ligada). Não há críticas.
4. **Red team da IA só sob demanda.** O workflow "Red team da IA"
   ([SEGURANCA_IA.md](./SEGURANCA_IA.md)) testa o redator do assistente com
   dados fictícios; não roda sozinho e depende do segredo `REDTEAM_API_KEY`.
5. **Anonimização parcial.** O consulente é substituído e os textos livres
   (objeto, decisão, observações) perdem CPF, CNPJ, e-mail, telefone e, com a
   IA local no ar, nomes de pessoas e endereços achados pelo reconhecimento de
   entidades, que pode errar. O histórico e os comentários perdem o nome do
   consulente e os dados de formato fixo, mas outros nomes citados neles
   ficam. Anexos e os demais módulos (Expedientes, Parcerias, Processo
   Eletrônico, Jurimetria) não são anonimizados.
6. **Sem criptografia em nível de campo** além da criptografia em repouso
   padrão do Google Cloud.
7. **Desenvolvimento sem `.env` usa produção.** `src/config/firebase.js` cai
   na configuração de produção quando não há variáveis `VITE_FIREBASE_*`.
   Para testar localmente, use os emuladores (`VITE_USE_EMULATORS=true`).
8. **Terceiros:** e-mails (código de 2FA e, quando reativados, relatórios)
   passam pelo provedor Resend; webhooks enviam dados do evento para a URL
   configurada pelo criador. O navegador consulta a BrasilAPI
   (`brasilapi.com.br`) com o CNPJ digitado numa parte ou na proposta da
   disputa (só CNPJ numérico válido; nunca CPF nem outro dado da pessoa ou do
   processo), para trazer a razão social pública da Receita. Os serviços de
   documento (conversão, OCR e revisão de texto) **não** são terceiros: rodam
   no Cloud Run do próprio projeto, privados (só a conta das Functions chama,
   pelo IAM), sem IA e sem guardar o que recebem
   ([SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)).
9. **Área de espera dos envios aberta a qualquer conta.** As regras do
   Storage deixam qualquer conta autenticada (inclusive uma conta do Portal
   criada por conta própria, ou de outro app do projeto) gravar até 50 MB por
   arquivo em `secretaria-envios/{uid}/`. Ninguém lê esses arquivos pelo
   navegador e a rotina diária apaga o que passou de uma hora, mas não há
   limite de quantidade: o abuso custaria armazenamento até a limpeza. O
   App Check (pendente, ativado no console do Firebase) reduz o
   risco de envio fora do próprio site.
10. **Sem App Check e com a chave de API do projeto compartilhado.** Qualquer
   cliente que conheça a configuração pública do Firebase chama as Functions
   e o Storage como o site faz; regras e Functions continuam conferindo
   conta, vínculo e papel. Ativar o App Check e trocar a chave dependem do
   console do Firebase.

   O código já está pronto. `src/config/firebase.js` liga o App Check com reCAPTCHA v3 quando o build recebe `VITE_RECAPTCHA_SITE_KEY`, e o deploy lê essa chave dos secrets do GitHub. Sem a chave, nada muda. Ligar não exige nada: só mede, e o console mostra quantos pedidos chegam com e sem a prova. Para exigir:
   - **Funções:** use `enforceAppCheck: true` nas funções do SIGO.
   - **Firestore e Storage:** **não** aplicar no console. A exigência vale para o banco `(default)` inteiro e para o bucket inteiro, que outros apps do projeto usam sem App Check, e eles parariam.

---

## 4. Autenticação

- **Google Sign-In** (`src/lib/FirebaseAuthContext.jsx`), com seleção de conta
  sempre exibida.
- **E-mail e senha e link por e-mail** (`src/components/EntrarComEmail.jsx`), na
  página inicial, no Portal das partes e nas Disputas: entrar, criar conta (pede
  o nome), esqueci a senha. Os e-mails (confirmação, nova senha, link) saem pelo
  próprio Firebase Auth, não pelo Resend, então chegam a qualquer endereço. Ao
  criar conta, o SIGO manda o e-mail de confirmação, mas entrar não depende dele.
  O e-mail dessas contas só conta como confirmado depois do link: por isso o
  membro provisório com e-mail anotado só é assumido automaticamente, ao entrar
  pelo convite, por conta com e-mail confirmado (Google sempre é). Sem isso, a
  gestão liga a pessoa pelo "ligar a um membro com conta".
- **2FA por e-mail** (flag opcional `two_factor_auth`): não é o MFA nativo do
  Firebase. Código de 6 dígitos, válido por 5 minutos, guardado com hash em
  `otpCodes/{uid}` (inacessível ao cliente), com intervalo mínimo entre envios.
  **Falha aberta:** se o e-mail não puder ser enviado (provedor ausente),
  `TwoFactorGate` libera o acesso, para não trancar o usuário fora da conta.
- **Super-admin:** custom claim `platformAdmin`, documento ativo em
  `platformAdmins/{uid}` ou e-mail em `PLATFORM_ADMIN_EMAILS` (bootstrap).
  Desde 17/11/2026, `platformAdmins/{uid}.active == false` recusa na hora
  nos três caminhos (Functions e regras), e `revokePlatformAdmin` não revoga
  mais os tokens da pessoa: o Auth é compartilhado com outros apps e a
  revogação a desconectava de todos. Um teste trava o uso de
  `revokeRefreshTokens` nas Functions. A *Central de segurança* do painel
  (`platformSecurity`) mostra o checklist de proteção e a auditoria das
  ações de super-admin (`auditLogs` com `scope == 'platform'`).
  `platformDados` (só super-admin) liga a cópia diária e a proteção contra
  exclusão do banco pela API de administração do Firestore e exporta dados
  de um órgão em páginas; não há ação que apague dado.
  Concessão por `grantPlatformAdmin` ou pelo script
  `functions-v2/scripts/bootstrap-platform-admin.js`. O bootstrap por e-mail
  só vale com `email_verified` no token (desde 16/11/2026): o Portal das
  partes permite criar conta de e-mail e senha, e sem a confirmação alguém
  poderia criar uma conta com o endereço do super-admin.

#### Processo Eletrônico (`secProcessos/**`, `secUnidades`, `secUnidadeConfig`, `secConvitesEquipe`, `secRitos`, `secTipos`, `secContadores`, `secConvites`, `secVerificacao`, `secPortalAcessos`) e Cloud Storage

- Regras: `allow read, write: if false` em todas. As Cloud Functions `secretaria*`
  aplicam a autorização: vínculo com o órgão, módulo ativo, posse (só a unidade
  que tem o processo movimenta), lotação, sigilo restrito e minutas visíveis só
  à unidade de origem. Id de outro órgão responde "não encontrado".
- Desde 19/11/2026 o navegador não grava mais no Storage: o arquivo sobe
  pelas funções (até 4 MB na chamada; acima, em partes pela ação
  `enviarParte` de `secretariaPortal`, que exige conta liberada e só grava em
  `secretaria-envios/{uid}/{id}.NN`, no máximo 13 partes de 4 MB). A exceção
  abaixo nas regras fica só para abas abertas antes da troca e pode ser
  fechada depois.
- `storage.rules` nega ao navegador ler ou alterar qualquer arquivo do
  bucket. A única exceção é criar arquivo na área de espera da própria conta
  (`secretaria-envios/{uid}/{id}`, até 50 MB, só os tipos aceitos, sem ler
  nem sobrescrever). A função que recebe o envio confere o dono pelo caminho,
  o tamanho e a assinatura do conteúdo contra o tipo declarado, guarda o
  original sem alteração (SHA-256 sobre os bytes enviados) e apaga a cópia de
  espera. Download passa pelas funções; arquivo acima de 15 MB sai por link
  com token aleatório de 128 bits, gerado só depois da conferência de acesso,
  numa cópia em `secretaria-temp/{uid}/` apagada em até um dia (risco aceito:
  quem tiver o link baixa enquanto a cópia existir).
- Conteúdo redigido é guardado como JSON do ProseMirror, não como HTML.
  `sanitizeDoc` (`functions-v2/src/shared/documento.ts`) descarta nós, marcas e
  atributos fora da lista fechada: link só `http(s)`/`mailto`, imagem só data
  URL PNG/JPEG, cor e tamanho validados por padrão, limites de 4 MB por
  documento e 1,5 MB por imagem. Isso fecha XSS no editor e na visualização.
- `secConfig` e `secModelos` também são fechadas; só o admin do órgão grava
  (brasão PNG/JPG até 300 KB); qualquer membro lê modelos via `obterModelo`.
  As versões anteriores (`secRitos/*/versoes`, `secModelos/*/versoes`) seguem
  a mesma permissão do item: ler e restaurar versão de rito ou de modelo do
  órgão exige admin; de modelo de unidade, gestão da unidade. Restaurar é
  auditado (`SECRETARIA_VERSAO_RESTAURADA`). O histórico de configuração lê
  `auditLogs` pelo cliente, com a regra que já libera leitura ao admin do
  órgão.
- A ação `pdf` usa a mesma checagem de acesso de `baixar`: minuta só para a
  unidade de origem; documento juntado para quem vê o processo; no portal, só
  documentos visíveis às partes.
- `secretariaPlataforma` exige administrador da plataforma (claim,
  `platformAdmins/{uid}.active` ou `PLATFORM_ADMIN_EMAILS`). A suspensão por
  órgão bloqueia equipe e partes no servidor, sem apagar dados, e é auditada.
- Movimentos encadeados por SHA-256: alteração direta no banco é detectada na
  consulta e na exportação. Detalhes em [PROCESSO_ELETRONICO.md](./PROCESSO_ELETRONICO.md).
- Portal das partes (`secretariaPortal`, `secConvites` fechada): a parte (ou o
  representante dela) é qualquer usuário autenticado, com ou sem vínculo em
  `userOrganizations`; o acesso ao portal vem só de `processo.partes_uids`,
  gravado no aceite do convite. Quem está em `partes_uids` é **impedido** no
  lado do órgão daquele processo (`ehParte` em `podeVer`/`podeAgir`,
  `lerProcesso` recusa com `failed-precondition`, avisos à equipe o pulam),
  mesmo sendo admin ou lotado na unidade. O convite guarda apenas
  o SHA-256 do token (24 bytes aleatórios), vale 7 dias, é aceito por uma única
  conta e é invalidado na revogação ou em novo convite. A parte vê somente
  documentos juntados marcados como visíveis e movimentos públicos; petição
  aceita só PDF/DOCX/PNG/JPG até 50 MB. A íntegra, a certidão e o comprovante
  do portal são montados no servidor só com esses dados; o comprovante só sai
  para a petição da própria conta. Quem não é parte recebe "não encontrado",
  sem revelar que o processo existe. `secPortalAcessos` (preferência de aviso
  e último acesso por processo) é fechada ao cliente.
- Conferência pública (`secretariaConferir`, sem login): responde só a cópia
  dos metadados da juntada gravada em `secVerificacao` (fechada ao cliente),
  nunca o conteúdo nem o arquivo. O código tem 80 bits aleatórios
  (`crypto.randomBytes`), o que torna inviável adivinhar códigos; ele só sai
  impresso nas folhas do próprio documento. Quem tem o código vê título e
  número do processo mesmo em processo restrito (aceito: já tem o documento).
- Word (.docx, .doc), LibreOffice (.odt) e Excel são lidos no servidor
  (leitores próprios de XML em `docx.ts` e `odt.ts`, `word-extractor`,
  `xlsx`, e o `mammoth` só para refazer folhas antigas) e o resultado passa
  por `sanitizeDoc`, como o texto do editor: lista fechada de nós e
  atributos, links só http(s)/mailto, imagens só PNG/JPEG embutidas, até
  4 MB e 40 níveis. Arquivo inválido vira folha de referência, sem derrubar
  a juntada.
- **Bomba de descompressão.** Todo pacote ZIP (Word, LibreOffice, planilha,
  modelo e pacote do Bizagi) abre por `abrirZip`/`conferirZip`
  (`secretaria/conversaoComum.ts`) antes de qualquer leitor: até 3.000 partes,
  120 MB por parte e 300 MB no total descompactado. Como o cabeçalho do ZIP
  pode mentir, cada parte é descompactada com teto de saída (`zlib`
  `maxOutputLength`) e precisa bater com o tamanho que declara. Antes, um
  Word de poucos KB enviado pela parte no Portal podia declarar gigabytes de
  XML e derrubar a função por falta de memória.
- Importar listas do órgão (`lerListas`, só o admin): até 5 MB, tipos
  fechados (`MIMES_LISTAS`); todo arquivo que começa como ZIP passa por
  `abrirZip` antes do leitor, mesmo com extensão de .xls ou .doc (o leitor de
  planilha abriria o ZIP por conta própria). Só devolve a proposta; quem
  grava é `salvarListas`, que valida tudo de novo.
- Excluir de vez (`excluirDefinitivo` em `secretariaConfig` e
  `secretariaProcesso`): só o admin, só o que já está na lixeira, processo com
  o número digitado conferido no servidor, e recusa o que outros registros
  ainda usam. A auditoria guarda o que foi apagado (no processo: número,
  assunto, tipo e motivo da exclusão) para o histórico.
- Alerta de prazos: e-mail só para quem está lotado na unidade que tem o
  processo, com número e assunto escapados em HTML; não vai para partes.
- Sessões de julgamento e reuniões (`secSessoes` + `votacoes`, `pedidos`,
  `deliberacoes`, fechadas ao cliente; ações `sessao*`, `reuniao*` e `sala*`
  de `secretariaProcesso`): julgador de outra unidade lê os autos só enquanto
  o processo está pautado em sessão do seu colegiado e até o acórdão ser
  juntado, sem documentos restritos, e cada leitura fica em
  `secProcessos/{id}/leituras`. Anotações do julgador são só dele. O voto é
  conferido e apurado de novo no servidor (`shared/julgamento.ts`).
- Disputa de preços (`secCertames` + `propostas`, `lances`, `participantes`,
  `mensagens`, `sala`, fechadas ao cliente; `certame*` e `disputa*`): o
  fornecedor não é parte e não vê os autos; propostas ficam sigilosas até a
  abertura; cada ato depende do papel na equipe (agente, apoio, autoridade,
  `podeNaDisputa`). Na página `/Disputas` (ações `disputa*` de
  `secretariaPortal`) o fornecedor vê só o aviso, o próprio convite, a
  própria proposta e a sala; nada dos autos.
- Pacote para outro órgão (`exportarRito`): só a administração do PE exporta,
  e só rito do próprio órgão (id de outro órgão responde "não encontrado"). O
  pacote não leva ids do órgão, `organization_id`, autor, e-mails nem
  processos. Ao importar, `aplicarPropostaRito` confere tudo de novo
  (`sanitizeRito`, `sanitizeFormulario`, `sanitizeDoc` no texto dos modelos,
  com teto por modelo e no total) e só grava no órgão que importa. Exportar e
  implantar ficam no histórico (`SECRETARIA_RITO_EXPORTADO`,
  `SECRETARIA_RITO_IMPLANTADO`). Modelos da biblioteca ficam no código e não
  são gravados no banco; o órgão grava só a própria cópia.

---

## 5. Autorização dentro do órgão

| Papel | Poderes |
|---|---|
| `creator` | Todos, implicitamente. Atribuído só em `createOrganization`; não pode ser removido nem rebaixado. |
| `admin` | Muda papel/função de membros, remove membros, consulta o log de acesso, testa webhooks, gerencia páginas personalizadas. Pelas regras, também edita e exclui Consultas/Expedientes/Parcerias diretamente. |
| `member` | Lê tudo do órgão; cria e edita registros pelas Cloud Functions. |

**Atribuições delegáveis** (só o criador concede; chaves sincronizadas entre
`src/constants/orgPermissions.js` e `functions-v2/src/shared/permissions.ts`):
`edit_details`, `manage_matters`, `configure_expedientes`,
`configure_parcerias`, `configure_jurimetria`, `configure_panorama`,
`manage_metrics`, `manage_modules`, `bulk_standardize`, `delete_records`,
`configure_secretaria`, `manage_structure`, e as do Laboratório (02/12/2026):
`configure_laboratorio`, `acervo_enviar`, `acervo_curar`, `laboratorio_usar`,
`laboratorio_scripts`, e (11/12/2026) `configure_ia`, `configure_assistente`, `configure_acervo`. As quatro últimas são de uso e não abrem o Painel
Administrativo (`USO_SEM_PAINEL`). Ver a seção do Laboratório abaixo.
Usar o assistente (14/12/2026, LABORATORIO.md 6.90): além de `laboratorio_usar`, a regra do órgão
(`organizations/{id}.laboratorio.acesso`: todos ou lotações, com `bloqueados` que vencem tudo menos o criador) é
conferida no servidor por `podeUsarAssistente`/`quemUsa` (`functions-v2/src/laboratorio/acesso.ts`) em toda entrada
que antes olhava só a atribuição. Quem tem `configure_assistente` pode ligar ou desligar **apenas** `laboratorio_usar`
dos vínculos pela aba *Quem usa e limites* (as demais atribuições seguem só com o criador); limites de gasto por pessoa
exigem `configure_ia`. Tudo auditado (`LABORATORIO_ACESSO_SALVO`).
`manage_structure` (30/11/2026)
dá só as ações de estrutura do `secretariaConfig` (órgãos internos, unidades,
equipes, convites e pedidos de lotação), por `paraEstrutura`; não dá a
configuração do Processo Eletrônico nem a leitura de processos.
Chaves desconhecidas são descartadas e qualquer valor diferente de `true` vira
`false` (`sanitizePermissions`).

`updateOrganization` exige, para cada campo enviado, a atribuição
correspondente (mapa `FIELD_PERMISSION`); campos de automação, segurança e IA
são só do criador. A exclusão de registros em todos os módulos exige
`delete_records`.

---

## 6. Proteções específicas

- **Webhooks:** bloqueio de SSRF (endereços internos e de metadados do GCP),
  timeout curto e falha silenciosa — um destino fora do ar não derruba a
  operação que o disparou (`functions-v2/src/shared/webhooks.ts`).
- **Exclusão do órgão:** exige o nome exato do órgão, verificado no servidor, e
  apaga em cascata as coleções do órgão (`ORG_SCOPED_COLLECTIONS` em
  `organizations/delete.ts`).
- **`logAccess`:** limita o tamanho do campo livre `details`.
- **Segredos:** `.env`, `functions-v2/.env` e chaves de conta de serviço são
  ignorados pelo git. No deploy, os segredos vêm do GitHub Actions. A
  configuração web do Firebase embutida em `src/config/firebase.js` é pública
  por natureza (identifica o projeto, não concede acesso).
- **Varreduras automáticas no CI** (`.github/workflows/seguranca.yml`, desde
  06/12/2026; em todo PR e em todo push na `main`, um job por varredura):
  - **Segredos:** `gitleaks` 8.28 no histórico inteiro do Git, com as regras
    padrão. `.gitleaks.toml` só libera a chave web do Firebase em
    `src/config/firebase.js` (pública, ver acima) e o conector do PC gerado
    (`public/laboratorio/conector-pc.mjs`, código de terceiros empacotado).
    `.gitleaksignore` libera três achados antigos conferidos: o exemplo de
    "código ruim" (`"sk_live_…"` curto, ilustrativo) de um guia de fev/2026.
  - **Dependências:** `osv-scanner` 2.3 (fluxo reutilizável do Google) nos dois
    `package-lock.json`. No PR, compara com a `main` e só falha com
    vulnerabilidade **nova**; as conhecidas (lista no item 3 dos limites) seguem
    com o Dependabot. Repositório privado sem GitHub Advanced Security: o
    resultado fica nas anotações e no artefato do job, não na aba Security.
  - **Código:** `semgrep` 1.188 com as regras públicas `p/javascript`,
    `p/typescript` e `p/react` em `src/` e `functions-v2/src/`; falha com
    qualquer achado. Na entrada: a decifragem do cofre do Laboratório passou a
    fixar o tamanho da etiqueta do AES-GCM (16 bytes), e o HTML do cabeçalho e
    rodapé na folha do editor (gerado pelo serializador do ProseMirror sobre o
    esquema do editor) leva `nosemgrep` com o motivo.

---

## 6.1 Documentos dos registros (Consultas, Expedientes, Parcerias)

- A subcoleção `documentos` dos registros e dos aditivos não tem regra no
  `firestore.rules` (o navegador não lê nem grava); os arquivos ficam em
  `registros/` no Storage, negado pelo `storage.rules`. Tudo passa pela
  function `registroDocumento`, que confere vínculo ativo, órgão do registro,
  fase e atribuição (regras em `shared/registroDocumentos.ts`).
- A chave e as regras são por módulo e só mudam com a atribuição do módulo
  (`manage_matters`, `configure_expedientes`, `configure_parcerias`), com
  registro de auditoria.
- O arquivo enviado passa pela mesma conferência do Processo Eletrônico
  (dono do envio, tamanho, conteúdo que confere com o tipo) e é guardado
  byte a byte; o texto do editor passa pelo `sanitizeDoc`.
- Documento aprovado não se edita nem se exclui; a assinatura é eletrônica
  simples, amarrada ao SHA-256 do conteúdo.
- O documento assinado ganha um registro em `secVerificacao/{código}` (a mesma
  coleção da conferência do Processo Eletrônico, fechada ao navegador). A
  página pública `/Conferir` (function `secretariaConferir`, limitada a 60
  consultas por hora por endereço) mostra só o órgão, o tipo e o número do
  registro, o título, quem aprovou e assinou, quando e o hash, e diz se o
  registro foi excluído depois. Não mostra o conteúdo.
- Os avisos (sino) vão só a membros ativos do órgão.
- Detalhes em [DOCUMENTOS_REGISTROS.md](DOCUMENTOS_REGISTROS.md).

## 7. Parcerias — decisões de segurança

### Lock de campos quando a Parceria tem aditivos

Após o primeiro aditivo ser criado, os campos da Parceria **original** ficam congelados. Isso garante que:

1. O aditivo não fique "órfão" se o usuário editar dados do original.
2. A hierarquia temporal (original → aditivos) seja preservada.
3. Não haja dois lugares com a "verdade" sobre os mesmos dados.

**Implementação:** a Cloud Function `updateParceria` (em `functions-v2/src/parcerias/update.ts`) bloqueia mudanças nos campos `FROZEN_WHEN_HAS_ADITIVO` quando `parceria.aditivo_count > 0`, lançando `HttpsError('failed-precondition', ...)`. A UI espelha com um cadeado 🔒 no DetailSheet e inputs `disabled` no EditDialog.

### Cascade de extinção

A função `extinguishParceria` marca a Parceria pai como extinta E cascadeia para todos os aditivos. Nenhuma operação do cliente é permitida nessa cascade — é 100% server-side, com `recursiveUpdate` em batch.

### Validação de transição de fase

Toda mudança de `status` passa por `validateParceriaPhaseTransition(target, mergedRecord)` que verifica os campos obrigatórios da fase-alvo. Se faltar algo, o servidor lança `HttpsError('failed-precondition', 'Para entrar em "X", preencha: A, B, C')`. Defesa em profundidade: cliente AVISA, servidor EXIGE.

### Permissão `configure_parcerias`

Nova chave delegável no `OrgPermissionKey` (em `functions-v2/src/shared/permissions.ts`). Membro com essa permissão pode editar TODO o objeto `parceriaSettings` (tipos, tipos de aditivo, vigência, categorias, toggles `thirdPartyPhaseEnabled` e `autoExtinguishOnEnd`) e `thirdPartiesSettingsParcerias` do órgão. O criador sempre tem. Membro sem essa permissão NÃO consegue modificar a configuração do módulo de Parcerias, mesmo sendo admin do órgão.

### Flag `parcerias_enabled`

Integrada ao produto (ligada por padrão, fora da tela de flags). Cada órgão liga ou desliga Parcerias em *Páginas e Módulos* (`moduleConfig.parcerias.enabled`).

**Defesa em profundidade**: a flag global continua sendo checada em `getOrganizationTabs` e `getActiveDataPages` — se for desligada como válvula de emergência (`false` explícito em `platformConfig/featureFlags`), as abas e métricas de Parcerias somem mesmo com `moduleConfig.parcerias.enabled = true`. Ver `src/lib/organizationModules.js` e `src/lib/dashboardMetrics.js`.

## 8. Jurimetria — decisões de segurança

### Coleção `juris/` — escrita 100% servidor

Diferente de `processes`, `expedientes` e `parcerias` (que permitem escrita direta do cliente sob condições), `juris/{juriId}` tem `allow write: if false`. Leitura segue o padrão: `isMemberOf(resource.data.organization_id)`.

Razão: só as Cloud Functions aplicam a normalização contra as listas oficiais do órgão, a checagem de duplicidade por `numero_processo_norm` e a permissão de exclusão. Escrita direta permitiria gravar um júri fora das listas do órgão, duplicar a chave natural ou apagar registros sem a permissão `delete_records`.

A subcoleção `juris/{id}/history` também é leitura-para-membros e escrita-só-servidor.

### Permissão `configure_jurimetria`

Nova chave delegável em `OrgPermissionKey` (`functions-v2/src/shared/permissions.ts` e `src/constants/orgPermissions.js`). Membro com essa permissão pode editar todo o objeto `jurimetriaSettings` (listas de comarcas/matérias/espécies, tabela de pontuação, colunas do órgão, política e rigor de importação, exigência de responsável). O criador sempre tem. Membro sem ela não altera a configuração do módulo, mesmo sendo admin do órgão.

A exclusão de júris reusa `delete_records` (a mesma de Consultas/Expedientes/Parcerias), verificada no servidor em `deleteJuris`.

### IDOR e tetos por chamada

Toda função do módulo confere o `organization_id` do documento contra o `organizationId` da requisição antes de alterar ou apagar — inclusive nas operações em massa, que **ignoram silenciosamente** ids de outros órgãos e reportam a contagem em `skipped`.

Tetos: 500 júris por `deleteJuris`/`bulkUpdateJuris`, 20.000 linhas por importação, 10 MB por arquivo.

### Busca no eproc (`buscarJurisEproc`)

A função faz acesso de saída a um endereço configurado pelo órgão, então o endereço é restrito: só `https`, domínio terminado em `.jus.br`, sem porta nem usuário (`urlEprocPermitida`, na gravação da configuração e na chamada); um redirecionamento para fora disso é recusado. Exige membro ativo do órgão, não grava nada e devolve só número do processo, data, horário, comarca e realização (nome do réu e demais dados da pauta são descartados no servidor). Página `.html` enviada pelo usuário: até 15 MB, lida por expressões regulares como texto. Em teste, `EPROC_URL_TESTE` só vale com `FUNCTIONS_EMULATOR=true`.

### Fechamento do mês pelo eproc logado (`jurisFechamento`)

O servidor **não acessa o eproc** e não recebe senha: só organiza a fila. Quem lê é o computador da pessoa, com o login dela. Travas no servidor: flag `automacoes_tribunal_enabled`, módulo Jurimetria ativo no órgão e `fechamento.ativo`; membro ativo; modo permitido pelo órgão; no modo PC, um computador pareado e ativo da própria pessoa; `proximo`/`receber` só por quem iniciou, com reserva de 5 minutos por júri. O que volta passa por `sanitizeProposta` (só os campos conhecidos, valores validados, resultado e tipo do crime só das listas do órgão, trecho de até 400 caracteres) e ajustes só aceitam valores das listas do órgão. Nada é gravado nos júris por esta função: a gravação é a da importação (prévia, seleção, histórico). `tribunalExecucoes` tem regras fechadas (só Admin SDK), entra na exportação e na exclusão do órgão, e os trechos-fonte são apagados por `tribunalRetencao` após `retencaoDias` (7 a 365, padrão 90). No modo PC, as ações `tribunal_*` do `laboratorioPC` só servem a leitura criada pela dona do computador com aquele computador escolhido (outro computador recebe `permission-denied`), e passam pelas travas do Conector e do fechamento a cada pedido. O conector controla o navegador num perfil próprio, com a porta de depuração só em `127.0.0.1` (escolhida pelo navegador; um programa local da mesma pessoa poderia usá-la enquanto a janela está aberta), não guarda senha e só baixa endereços do mesmo endereço do eproc. No modo extensão, a extensão “SIGO — leitor do eproc” não tem credencial do SIGO nem fala com o servidor: a tela do SIGO reserva e entrega com o login da pessoa (`proximo`/`receber` só para quem criou a leitura). A ponte da extensão só roda nas páginas do SIGO e só aceita mensagens da própria janela e origem; o fundo recusa pedidos de outras páginas, só abre endereços `https` de `*.jus.br` com permissão concedida (TJRS no manifesto; outro só pelo clique da pessoa) e só baixa documentos da mesma origem da aba do eproc. Nada fica guardado além do endereço pedido na sessão do navegador. Expressões de matéria configuradas pelo órgão passam por `padraoSeguro` (tamanho e sem quantificador aninhado) contra retrocesso catastrófico.

**Sugestão por IA (ação `sugerir`).** Só com a IA do órgão ligada (não exige o Laboratório; `docs/IA_DO_ORGAO.md`) e `labConfig/{org}.tribunal_ia.jurimetria_fechamento.ativo` (gravado em Painel › Jurimetria › Fechamento do mês por quem tem "Configurar jurimetria", "Configurar a inteligência artificial" ou "Configurar o Laboratório", com a flag da plataforma e modelos validados contra o catálogo do órgão). Vai ao provedor apenas o trecho dos campos "a conferir" sem ajuste (até 1.200 caracteres cada), pseudonimizado: nomes depois de papéis e nomes já lidos viram marcas mesmo sem a IA local (`nomesNosTrechos`); CPF, CNPJ, e-mail e telefone pela regra geral. A chamada é `sensivel` (regra de residência do órgão) e conta no orçamento. A resposta só é aceita se o valor passa pela mesma validação do ajuste; fica em `sugestoes` e não entra na importação sem a pessoa usar. É recusada se os trechos já foram apagados pela retenção, que também apaga o motivo da sugestão.

### Feature flag `jurimetria_enabled`

Default OFF (zero impacto em produção). O painel "Administração da plataforma" liga/desliga globalmente. Com a flag ligada e `custom_entities` também ligada, cada órgão ativa o módulo em *Páginas e Módulos* (`moduleConfig.jurimetria.enabled`).

**Defesa em profundidade**: a flag global é checada em `getOrganizationTabs`, `getActiveDataPages`, `AdminManagement`, `ModulesManager`, `Organization.jsx` (guarda de aba e assinatura de dados) e no `CommandPalette` — mesmo com `moduleConfig.jurimetria.enabled = true`, a flag global OFF esconde tudo e **nenhuma leitura** da coleção `juris` é feita.

### Trilha das alterações de data (`date_history`)

Toda mudança da data de um júri — redesignação, cancelamento, correção manual ou em massa, e alteração vinda de importação — grava uma entrada imutável em `date_history` (data anterior, nova data, realização, justificativa, autor, momento) **e** uma linha no `activity_log`/`history`. A regra vive numa única função de servidor (`resolveRealizacaoChange`), usada pelos caminhos de escrita (cadastro, edição, edição em massa e importação), para que nenhum deles possa gravar uma data nova sem deixar rastro. A justificativa é exigida pelo servidor ao entrar em opção de comportamento `redesignado` ou `cancelado`, e opção de realização desativada pelo órgão é recusada — a validação da interface é conveniência, não a garantia. A lista de opções (`jurimetriaSettings.realizacoes`) só é gravada com `configure_jurimetria` e passa por `sanitizeRealizacoes`, que deriva o comportamento do valor e nunca do que o cliente envia.

`date_history` só é escrito por Admin SDK: como toda a coleção `juris/` tem `allow write: if false`, não há caminho de cliente que reescreva ou apague o histórico.

### Exclusão do órgão

`juris` foi acrescentada a `ORG_SCOPED_COLLECTIONS` em `functions-v2/src/organizations/delete.ts`: a base e os históricos são removidos recursivamente junto com o órgão, sem deixar documentos órfãos com dados de processos. Na mesma revisão, `parcerias` (com as subcoleções `aditivos/` e `history/`) foi acrescentada à mesma lista — estava de fora desde a criação daquele módulo, o que deixava convênios órfãos acessíveis por consulta direta após a exclusão do órgão.

### Modelos de relatório compartilhados (`jurimetriaTemplates/`)

Coleção de primeiro nível com `allow write: if false`, como `juris/`: leitura para membros do órgão dono do documento, toda escrita pela Cloud Function `manageJurimetriaTemplate`. É lá que a autoria é verificada — só `created_by === uid` ou quem tem `configure_jurimetria` edita ou exclui —, além da checagem de IDOR (o `organization_id` do documento é comparado ao da requisição antes de qualquer alteração, e um id de outro órgão devolve `not-found`). Escrita direta permitiria sobrescrever ou apagar o modelo de outro membro.

A configuração do modelo é **opaca** para o servidor — quem a interpreta é a engine no cliente, e ela muda a cada evolução do módulo. O que o servidor garante é que não vira depósito: objeto serializável, reserializado a partir do texto (o que derruba `undefined`, funções e protótipos exóticos), com teto de 20 KB por modelo e 300 modelos por órgão.

### Cores configuráveis e injeção em CSS

A cor de cada espécie é escolhida pelo administrador do órgão e chega ao DOM como variável CSS no `style` do elemento (é o único jeito de uma cor dinâmica ainda responder ao tema escuro). Por isso ela é validada nas duas pontas contra `^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$` — `normalizeHexColor` no cliente, `sanitizeHexColor` no servidor — e qualquer outro valor cai no cinza neutro. Texto, borda e a variante escura são **derivados por cálculo** da cor validada, não recebidos do cliente, de modo que nenhuma string arbitrária alcança a folha de estilo. O mapa de cores também só aceita chaves que sejam espécies do próprio órgão, para não virar depósito de chaves arbitrárias.

### Preferências de exibição no `localStorage`

As opções de análise, o tamanho de página das tabelas e o desenho dos relatórios dinâmicos ficam no `localStorage`, **chaveados por órgão** (`caocipp_jurimetria_<escopo>_<orgId>`), de modo que o recorte montado num órgão não vaze para outro no mesmo navegador. São preferências de apresentação: nenhum dado de júri é guardado ali, toda leitura é embrulhada em `try/catch` (modo privado, armazenamento bloqueado) e o padrão de fábrica sempre funciona sem elas.

### Exportação

Todos os seis formatos são gerados no navegador — nenhum dado de júri trafega para serviço externo. Os valores de texto passam por `sanitizeCellValue` (prefixo `'` em células iniciadas por `=`, `+`, `-`, `@`), mitigando injeção de fórmulas em planilhas (OWASP CSV Injection).

### Leitura de `.docx` no cliente

O arquivo é descompactado com a API nativa `DecompressionStream` e interpretado com `DOMParser` em modo `application/xml` — sem `innerHTML`, sem execução de script e sem biblioteca de terceiros. Apenas `word/document.xml` é lido; o restante do pacote é ignorado.

---

## 9. Panorama — decisões de segurança

O Panorama guarda **dados de processo definidos pelo próprio órgão**: o esquema
de cada base vem da planilha importada, e não do código. Isso muda o que precisa
ser validado — não há lista fixa de campos para conferir —, mas não muda o
perímetro: as três coleções são fechadas para escrita direta e tudo passa por
Cloud Function.

### Permissão `configure_panorama`

Nova chave delegável em `OrgPermissionKey` (`functions-v2/src/shared/permissions.ts`
e `src/constants/orgPermissions.js`). Quem a tem cria e configura bases: colunas,
papéis, pesos e cores dos desfechos, regiões, regra de prescrição, política de
importação e rigor da correção automática. O criador sempre tem. Um membro sem
ela usa o módulo e cadastra registros, mas não altera a definição da base — e,
como a definição é a **lente** sobre todos os números do órgão, alterá-la muda
todo relatório sem tocar em nenhum dado.

### Feature flag `panorama_enabled`

Default OFF. Defesa em profundidade idêntica à da Jurimetria: com a flag global
desligada, nenhuma leitura das coleções `panorama*` é feita, mesmo que
`moduleConfig.panorama.enabled` seja `true` em algum órgão.

### Coleções fechadas para escrita

`panoramaBases/`, `panoramaRegistros/` e `panoramaTemplates/` são
`allow write: if false` em `firestore.rules`. Leitura apenas para membros do
órgão dono do documento. Toda escrita passa por `managePanoramaBase`,
`managePanoramaRegistro`, `importPanorama` ou `managePanoramaTemplate`.

### Guardas de IDOR

Toda função compara o `organization_id` do documento com o da requisição antes de
qualquer operação, e devolve `not-found` (não `permission-denied`) para id de
outro órgão — que não confirma a existência do documento. Nos registros, o
`base_id` é conferido junto: um registro de outra base do mesmo órgão não pode
ser editado a partir da base errada.

### Exclusão de base

Apagar uma base apaga todos os seus registros em cascata. Por isso a função exige
`delete_records` **e** o nome exato da base digitado pelo usuário (`confirmName`),
validado no servidor — não só na tela.

### Escrita em massa contida

A edição em massa recusa alterar a coluna marcada como **identificador**:
reescrevê-la em lote fundiria registros distintos sob a mesma chave, e a
importação seguinte trataria o resultado como atualização legítima. A importação
grava em lotes de 400 e a exclusão em cascata também.

### Sanitização de um esquema que o órgão define

Como as colunas vêm da planilha, `sanitizeBaseDef` e `sanitizeRecordValues`
(`functions-v2/src/shared/panorama.ts`) limitam o que pode entrar: no máximo 120
colunas, rótulos de até 120 caracteres, chaves de até 60, listas de até 2000
valores, e apenas os tipos e papéis conhecidos. Papel único é respeitado no
servidor — o primeiro a reivindicar fica com ele.

### O esquema da importação não vem do cliente

As colunas efetivas de uma importação não decidem só o que será gravado na
definição da base: decidem a **conversão de cada valor** (pelo tipo), **qual
coluna é o identificador** — e portanto a chave natural e o casamento com o que
já existe — e **quais campos o patch toca**. Aceitar o mapeamento de qualquer
membro deixaria um membro comum remapear o papel de identificador para outra
coluna e, por essa via, sobrescrever o número do processo de registros
existentes: exatamente o que `managePanoramaRegistro` recusa ("O identificador
não pode ser alterado em massa").

Por isso, para quem **não** tem `configure_panorama` e importa numa base já
existente, o tipo, o papel e o rótulo de cada coluna vêm da definição gravada, e
coluna que a base não conhece fica de fora. A planilha alimenta o esquema que o
órgão definiu; estendê-lo exige a permissão. A tela de mapeamento entra em modo
somente-leitura nesse caso, com a explicação do porquê.

### Chave de coluna como caminho de campo

A chave de cada coluna vira **caminho de campo no Firestore** (`values.${key}`
no patch da importação) e **índice de objeto** nos valores do registro. Por isso
ela não pode ser o que o cliente mandar: `sanitizeColumns` só aceita a forma que
`slugColumnKey` produz (`^[a-z0-9_]{1,60}$`) e recusa `__proto__`,
`constructor` e `prototype`; qualquer outra coisa é reescrita a partir do
rótulo. Sem isso, uma chave com ponto criaria um mapa aninhado no lugar do
campo, e `__proto__` mexeria no protótipo em vez de criar um valor.

### Modelos de relatório compartilhados (`panoramaTemplates/`)

Mesma regra dos modelos da Jurimetria: só `created_by === uid` ou quem tem
`configure_panorama` edita ou exclui, verificado na Cloud Function.

### Volume e limite client-side

O cálculo roda no navegador, com teto prático de 20 mil registros por base. O
hook avisa ao se aproximar. Não é controle de segurança, é limite de recurso —
mas está documentado aqui porque é o ponto em que uma base grande degrada a
experiência em vez de falhar visivelmente.


---

## 10. Fluxo Recursal — decisões de segurança

- **Configuração só pelo servidor.** `organizations/{id}` é fechado para escrita
  direta; `fluxoRecursal` só muda por `secretariaConfig` `salvarFluxoRecursal`,
  que exige o admin do PE (criador ou `configure_secretaria`), saneia tudo
  (`sanitizeConfig`: ids, tamanhos, tetos, cores só `#rrggbb`), confere que os
  tipos são do órgão e não estão excluídos e limita cartão, etiquetas e prazo aos
  campos desses tipos. `updateOrganization` não aceita o campo. Audita
  `FLUXO_RECURSAL_CONFIG`.
- **Cores injetadas em CSS** só depois de normalizadas (`normalizeHexColor`), como
  no Panorama: valor fora do formato vira a cor neutra.
- **Importar a base** (`importarLote`): só administração do órgão (`exigirAdmin`) e
  só para tipo do módulo; até 100 casos por chamada, chave só com dígitos, histórico
  limitado (40 linhas de 2000 caracteres); cada dado passa pela validação do tipo
  (`valorDe`) e o que não passa vai ao histórico como texto; responsável só se está
  lotado na unidade; unidade e fase conferidas contra o órgão e o rito. Auditado.
  `ampliarListas` (antes da importação): mesma exigência; só acrescenta opções às listas
  do tipo do órgão (até 80 caracteres cada, 100 por lista), guarda a versão anterior e é
  auditado (`FLUXO_RECURSAL_LISTAS_DA_BASE`).
- **Ações em bloco** (`secretariaProcesso` `emBloco`): ato só da lista fixa, até 20
  processos por chamada, dados filtrados por ato; exige administração ou gestor de alguma
  unidade e, em cada processo, administração ou gestor da unidade atual dele. Cada
  processo passa pelo mesmo `movimentar` do ato isolado (versão, posse, permissões da
  fase, exigências, motivo). Auditado (`SECRETARIA_PROCESSOS_EM_BLOCO`).
- **Membros provisórios** (`membrosProvisorios`): só criador ou admin do órgão (vínculo
  não bloqueado); id `prov` + 20 hexadecimais, que nenhuma conta do Firebase Auth tem,
  então ninguém entra como provisório; sem e-mail em `user_email` (o anotado fica em
  `email_pendente`), logo não recebe e-mails do sistema. Ligar exige membro ativo com
  conta; ao entrar pelo convite, liga pelo e-mail da conta no token
  (`request.auth.token.email`), e quem entra já precisa do código de convite. Unidades conferidas contra o órgão. Escrita só por Functions (regras inalteradas). Auditado.
- **Casos são processos do PE.** `listarFluxo` aplica `podeVer` a cada caso e
  calcula `pode_agir` e os destinos no servidor; arrastar no painel chama
  `avancarFase`, que confere versão, posse, ações e condição como em qualquer
  movimentação. O modo "só pelo painel" só esconde das listas; não muda acesso.
- **Documentos desligados** são recusados no servidor (`criarMinuta` e `upload`),
  não só escondidos na tela.
- **Importação** passa linha a linha pelo `autuar` (lotação, tipo, formulário
  validados no servidor); a planilha é lida no navegador e nada dela é gravado
  além dos valores aceitos pelo formulário.

---

## Laboratório (02/12/2026, etapas 1 a 4)

- **Atribuições divididas (11/12/2026, `docs/LABORATORIO.md` 6.87):** onde abaixo se lê `configure_laboratorio` para
  configurar o assistente (conversa, agentes e skills, memória, retenção, ações, conectores, automações e scripts,
  avaliação, qualidade, governança, análise preliminar, central do assistente, agente na tela), o servidor aceita
  `configure_assistente` **ou** `configure_laboratorio` (`PERMISSOES_ASSISTENTE`); para o acervo (regras, IA do acervo,
  busca por sentido, fontes internas, pastas da rede e Drive), `configure_acervo` **ou** `configure_laboratorio`
  (`PERMISSOES_ACERVO`, `functions-v2/src/shared/permissions.ts`). `submodulos` confere a atribuição de cada parte
  pedida, recusa ligar sem a IA do órgão ligada e mantém `laboratorio.ativo` igual a "alguma parte ligada"
  (ligar copia o aceite da IA; num órgão antigo grava `ia.ativo` explícito, para a IA não cair junto). Avisos de
  orçamento, catálogo e qualidade vão a quem tem `configure_ia`, `configure_assistente` ou `configure_laboratorio`.

- **Desligado por padrão em todo órgão**, inclusive os antigos sem `moduleConfig`:
  `organizations.laboratorio` ausente = desligado. Ligar exige a flag
  `laboratorio_enabled`, o órgão autorizado em `platformConfig/laboratorio`
  (lista ou todos), a plataforma sem pausa de emergência, o órgão não suspenso,
  a atribuição `configure_laboratorio` e o aceite do termo na versão atual
  (`TERMO_VERSAO`), gravado com nome, uid e data e auditado (`LABORATORIO_LIGADO`).
- Só a function `laboratorioConfig` grava `organizations.laboratorio`; a regra do
  Firestore já nega escrita do cliente em `organizations`. Desligar vale sempre.
- `platformConfig/laboratorio` (órgãos autorizados, situação, emergência) só é lido
  pelo super-admin; só `platformLaboratorio` grava, com auditoria da plataforma. O
  nome do módulo vai em `platformConfig/branding.modulos.laboratorio` (público, só texto
  simples até 40 caracteres, sem `< > { }`).
- O super-admin vê só a situação de cada órgão (ligado, partes ligadas, gasto da
  chave da plataforma), nunca acervo ou conversas.
- **Etapa 2 (IA):** as coleções `labConfig`, `labChaves`, `labCofre`, `labUsoMensal` e
  `labUso` não têm regra, então a regra padrão nega leitura e escrita ao navegador,
  até ao criador do órgão (teste em `scripts/test-rules.mjs`). Tudo passa por
  `laboratorioIA` (exige `configure_laboratorio` e vínculo ativo) e
  `platformLaboratorioIA` (super-admin). A conferência do catálogo com o provedor
  (`atualizar_catalogo` e a rotina `laboratorioCatalogoDiario`, LABORATORIO.md 6.73)
  segue a mesma guarda, usa a chave já cifrada do dono e só busca a lista de modelos no
  endereço cadastrado do provedor; nenhum conteúdo do órgão sai nessa chamada.
  A rotina `laboratorioFilaAvaliacao` (LABORATORIO.md 6.81) segue rodadas de avaliação com a tela
  fechada em nome de quem as iniciou: a cada retomada confere vínculo ativo, `configure_laboratorio`
  e bloqueio do órgão, e para a rodada se algum faltar. As tarefas novas da barra (`otim_`, `ia_`)
  seguem a regra de `labTarefas`: só Functions gravam e só a dona lê.
- Chaves de IA cifradas com AES-256-GCM; chave-mestra no secret `LAB_CHAVE_MESTRA` ou,
  sem ele, em `labCofre/mestra` (protege contra vazamento isolado de `labChaves`, não
  contra quem lê o banco inteiro; o secret protege). Nunca voltam ao navegador (só os
  4 últimos caracteres); mensagens de erro do provedor passam por `semChave`; o e2e
  confere que nenhum documento guarda a chave legível.
- **Etapa 3 (acervo):** `labDocs` (e subcoleções `versoes`, `historico`) e `labColecoes`
  também sem regra (negadas ao navegador, testado); Storage `laboratorio/**` fechado pela
  regra padrão. Tudo passa por `laboratorioAcervo`, que confere vínculo ativo, Laboratório
  e Acervo ligados e, em cada documento, o órgão e o acesso (`orgao`, `pessoas`, `restrito`;
  `podeVer` em `shared/labAcervo.ts`): fora do acesso responde "não encontrado". Editar,
  nova versão e excluir: quem enviou ou `acervo_curar`; lixeira, restaurar, apagar de vez e
  coleções: `acervo_curar`; configuração: `configure_laboratorio`. O conteúdo do arquivo é
  conferido contra o tipo (`conteudoConfere`, que passou a reconhecer WEBP, TIFF, HEIC, RTF,
  XLS e textos); ZIP passa pelos limites de `conferirZip`. Downloads grandes saem por link
  temporário (`entregar`), como no PE.
- **Etapa 4 (IA no acervo):** nada vai à IA sem modelo escolhido pelo órgão (`ia_salvar`,
  `configure_laboratorio`, só modelos do catálogo do órgão, auditado). Documento marcado
  "Não enviar à IA" (`sem_ia`, a marcação expressa da D4) nunca entra na fila. Pedir análise de
  um documento: quem enviou ou `acervo_curar`; em lote e revisão: `acervo_curar`; rodar a fila:
  `acervo_enviar` ou `acervo_curar`. Cada chamada passa por `executarIA` (orçamento, uso por
  pessoa, pausa). Pontos relevantes (dados pessoais) só com a opção ligada. A resposta da IA é
  validada (`lerAnalise`): classificação fora da taxonomia vira vazio. O provedor simulado dos e2e
  só existe com `FUNCTIONS_EMULATOR=true` e `labTeste/ia_simulada` (coleção sem regra, negada ao
  navegador, testado).
- **Etapa 5 (busca por sentido):** `labTrechos` não tem regra (negada ao navegador, testado); os
  trechos só saem pela ação `buscar`, que confere órgão, lixeira, acesso por documento e filtros de
  cada documento achado antes de devolver o trecho. Escolher o modelo e os pesos: `configure_laboratorio`
  (`vetores_estimar`/`vetores_salvar`, só modelos do catálogo do órgão, auditado como
  `LABORATORIO_ACERVO_BUSCA`). Documento "Não enviar à IA" não recebe vetores e perde os que tinha.
  Vetorizar e buscar passam por `executarIA`/`executarEmbedding` (orçamento, uso, pausa).
- **IA do órgão (separada do Laboratório, `docs/IA_DO_ORGAO.md`):** `orgIA` liga e desliga `organizations.ia`
  (`configure_ia` ou `configure_laboratorio`; ligar exige o aceite do termo e a plataforma liberando; auditado
  `IA_LIGADA`/`IA_DESLIGADA`). Toda chamada a provedor passa por `bloqueioIA` (plataforma, órgão suspenso, IA ligada);
  as partes do Laboratório somam o Laboratório ligado (`bloqueioDoOrgao`). Sem `ia.ativo` gravado, a IA segue o Laboratório.
  `laboratorioIA` (provedores, chaves, modelos, orçamento) aceita `configure_ia` ou `configure_laboratorio` (`PERMISSOES_IA`).
- **Etapa 14 (ações automáticas, scripts e Conector de PC):** `labAutomacoes`, `labScripts`, `labDispositivos` e
  `labPareamentos` sem regra (só Functions). Criar e alterar ações, publicar scripts e cofre exigem `configure_laboratorio`; parada do órgão, liga/desliga
  do conector e revogar computador de outra pessoa exigem `configure_integracoes` ou `configure_laboratorio` (`orgComputadores`, `docs/COMPUTADORES.md`); parear o próprio computador exige só vínculo ativo e o conector ligado, sem Laboratório; rascunho de script exige `laboratorio_scripts`. A execução é um turno da
  responsável (precisa ter `laboratorio_usar` na hora; senão a ação pausa), com o acesso dela e as regras de ações da
  etapa 11; ações irreversíveis no automático só com `platformConfig/laboratorio.agir.irreversiveis_automaticas`.
  Tetos em R$ por execução e mês, pausa em 3 falhas. Cofre em `labChaves/{org}__cofre` (AES-256-GCM): o valor só é
  decifrado dentro de `rodarWeb`, nunca vai à IA, ao resultado nem à trilha (mascarado), e scripts de PC não podem
  usá-lo. Scripts de web usam `buscarSeguro` (https, sem rede interna, domínios do script). Conector de PC:
  `laboratorioPC` é público mas exige o token do computador (comparado por hash com `timingSafeEqual`); código de
  pareamento de uso único, 10 minutos, guardado por hash; comandos assinados (HMAC-SHA256 com o hash do token) e com
  validade de 15 minutos; o conector confere a assinatura, resolve o caminho real dentro das pastas autorizadas, recusa
  pastas de sistema, `.ssh` e afins e arquivos sensíveis (`.env`, chaves), não sobrescreve e não exclui. Passos que
  alteram arquivos pedem aprovação da dona (política por computador). Parada de emergência do órgão e da plataforma
  barra tudo no servidor (e o conector recebe `pausa`). Limite: o conector roda com o usuário do sistema da pessoa; a
  proteção depende das pastas que ela autoriza.
- **Etapa 15 (operação):** conversa compartilhada só com membro ativo que tem `laboratorio_usar` e vê cada fonte citada
  (acervo pelo `leitorDoAcervo` dela; registro de módulo pelo `abrirRegistro` com o vínculo dela; fonte de lista ou painel
  impede); a regra de `labConversas` e subcoleções libera leitura a `leitores` (membro ativo), escrita continua só das
  Functions; pergunta nova da dona e a lixeira limpam `leitores`. Retenção só com `configure_laboratorio`. Painel de
  operação, RIPD e exclusão de dados só super-admin; exclusão só de órgão excluído ou com o módulo desligado, com o nome
  digitado e auditoria de gravidade alta. O painel e o RIPD trazem números e nomes, nunca conteúdo. Excluir órgão apaga
  as chaves de IA (`labChaves/{org}__*`). Falha ao decifrar chave vira ocorrência de segurança (sem o dado). Cota diária
  de perguntas por pessoa (transação em `labUsoMensal`).
- **Etapa 13 (conectores e artefatos):** conectores só de leitura, desligados por padrão, configurados só com
  `configure_laboratorio`; chaves cifradas em `labChaves/{org}__conector_{id}` (a tela recebe só os 4 últimos caracteres;
  o fim nunca vem da tela). Toda chamada externa passa por `buscarSeguro` (`laboratorio/conectores.ts`): só https, sem
  usuário e senha na URL, DNS conferido contra IPs de rede interna, loopback, link-local e metadados (`ipProibido`),
  redirecionamento manual reconferido (até 3), 15 s e 2 MB. Leitura de endereço só de domínios da lista; GitHub só de
  repositórios da lista; MCP só ferramentas aprovadas e declaradas de leitura (as de escrita nunca são chamadas).
  À web vai só o texto da pesquisa. Conteúdo externo entra como fonte, e o redator é instruído a não seguir instruções
  vindas dele (injeção de prompt). Auditoria `LABORATORIO_CONECTOR_USADO` sem conteúdo. No emulador, `labTeste/conectores`
  aponta os serviços para um servidor local (em produção `FUNCTIONS_EMULATOR` não existe). Artefatos (`artefato`): só a
  dona da conversa e só resposta concluída; nome do arquivo saneado. Limite: DNS conferido antes do fetch (janela de
  rebinding).
- **Etapa 12 (projetos e memória):** `labProjetos` e `labMemoria` sem regra (só Functions). O projeto não amplia
  acesso: documentos conferidos com `podeVer`/fonte interna de quem pergunta em cada turno; registros dos módulos abertos
  pela função da tela com o `auth` de quem pergunta; ao salvar, só entra documento que quem salva vê e registro que a tela
  abre para ela. Só a dona altera e exclui; só dona e membros usam (conferido no envio e em cada turno). Memória pessoal
  só da própria pessoa; desligável pelo órgão; aprendizado só explícito ("Lembre que…", sem IA). Memória do órgão só com
  `configure_laboratorio`, auditada. A lista de membros do projeto vai sem e-mails.
- **Etapa 11 (ações nos módulos, D5):** três chaves: ação ligada (`labConfig.acoes`, só `configure_laboratorio`
  muda, auditado), atribuição da pessoa por uid ou unidade de lotação (nem o criador tem por padrão) e a função da
  própria tela (`secretariaProcesso`, `secretariaDocumento`, `updateProcess`, `updateExpediente`, `updateParceria`,
  chamadas por `.run()` com o `auth` de quem comandou), que confere posse, lotação, fase e versão. Chaves 1 e 2 são
  conferidas de novo ao executar e desfazer. Catálogo fechado; campos dos quadros só de uma lista (sem número,
  restrição de acesso, situação ou ids); atos personalíssimos fora. Só a dona da conversa decide; a proposta passa a
  "executando" numa transação (não roda duas vezes); irreversível exige `confirmo` e nunca roda no automático. As
  chamadas prontas ficam no turno, que o navegador não escreve (`labConversas` sem escrita). Auditoria
  `LABORATORIO_ACAO_EXECUTADA`/`DESFEITA` e histórico do módulo "(pelo assistente)". A lista de membros da tela de
  configuração vai sem e-mails.
- **Etapa 10 (ferramentas dos módulos):** só leitura. Processo Eletrônico, Fluxo Recursal, estrutura e modelos são lidos
  chamando as funções das próprias telas com o login de quem pergunta (mesma autorização, inclusive lotação e sigilo de
  documento). Consultas, Expedientes, Parcerias, Jurimetria e Panorama seguem a regra das telas (membro ativo) e conferem
  o módulo ligado. Registros de sigilo restrito ficam fora, salvo `labConfig.ferramentas.restrito` (D4; `ferramentas_salvar`
  exige `configure_laboratorio`, auditado `LABORATORIO_FERRAMENTAS_SALVAS`). Argumentos vindos do modelo são limpos no
  servidor (só campos conhecidos, tamanhos, ids `^[A-Za-z0-9_-]{1,128}$`); a estrutura vai sem e-mails. Ferramenta fora do
  perfil ou de módulo desligado é recusada.
- **Etapa 9 (agentes, skills, pipelines e perfis):** configurar exige `configure_laboratorio` (`perso_salvar`,
  `perso_importar`, `biblioteca_copiar`, auditados); a biblioteca só o super-admin (`biblioteca_salvar`, auditado). É só
  dado validado no servidor (tamanhos, ids seguros, catálogo de ferramentas fechado, modelos só do catálogo do órgão,
  pipeline só com agentes existentes); nenhum código de terceiros roda. Documentos de referência das skills entram no
  turno só depois da mesma conferência de acesso da busca, e os títulos na tela de configuração também. Pacote e
  biblioteca não levam modelos nem documentos; o que entra por eles fica desligado. `labConfig` continua sem regra.
- **Etapa 8 (agente na tela):** salvar a aparência exige `configure_laboratorio` (`agente_salvar`, auditado
  `LABORATORIO_AGENTE_SALVO`); a aparência vai à tela só pelo `estado` (membro ativo), `labConfig` continua sem regra.
  Imagens: só PNG, JPEG ou WebP (SVG recusado, pode levar script), até 220 KB, relidas pelo `sharp` com limite de pixels e
  regravadas como WebP de até 256 px; balão só texto, sem `<` `>`. O contexto da tela é só referência (módulo conhecido,
  id seguro, rótulo limpo); o conteúdo do registro vem do acervo e passa pela mesma conferência de acesso da busca. As
  preferências da pessoa (posição, conversa, esconder) ficam no `localStorage`, sem dado do órgão.
- **Etapa 7 (assistente):** `laboratorioConversa` exige vínculo ativo, Laboratório e Assistente ligados e
  `laboratorio_usar` (configurar: `configure_laboratorio`, auditado). Cada conversa é da dona: o servidor confere `uid` e
  órgão em toda ação, e a regra nova de `labConversas` (com `turnos` e `eventos`) só deixa a dona ler, e só enquanto
  membro ativo; ninguém grava pelo navegador (testado). Na hora de rodar, o servidor confere de novo vínculo, atribuição
  e módulo. A busca do assistente usa o mesmo leitor da tela do acervo com o acesso de quem pergunta (acesso por
  documento e fontes internas ao vivo): o assistente nunca acha o que a pessoa não veria. Toda chamada de IA passa por
  `executarIA` (orçamento, uso, pausa); a reserva de modelo não troca em recusa por orçamento. Resposta em Markdown sem
  HTML; links só `https` ou internos. Anexos: tipo conferido pelo conteúdo, até 20 MB, guardados só no Storage sob o
  prefixo fechado `laboratorio/`.
- **Pastas da rede no acervo (6.46):** regras só por `configure_laboratorio` (`laboratorioPastas`, auditado); `labPastas`
  negada ao navegador (testado). O computador entra pelo token do pareamento e cada envio confere de novo órgão,
  emergência, Conector ligado, a pessoa dona com *Usar o assistente* e se a pasta é daquele computador; a pasta também
  precisa estar autorizada no próprio computador. Caminho relativo sem `..` nem absoluto, só tipos do acervo, texto
  refeito no formato do acervo e cortado em 3 milhões de caracteres. O original só sobe sob pedido (6.47), se a pasta
  permitir (opção do admin, desligada por padrão): o pedido fica com o computador da pasta, que só responde pelos pedidos
  dele, dentro da pasta autorizada, até 20 MB; a cópia vale 24 h e é apagada pela rotina; pedido e download auditados.
- **Instalador do Conector sem administrador (6.48):** roda só no perfil da pessoa (sem elevação, sem serviço do
  sistema). O Node.js portátil vem de `nodejs.org` com o SHA-256 fixado no script (não confere = nada instalado); o
  conector vem do próprio site do SIGO por HTTPS. O código de pareamento vai dentro do arquivo/linha gerada no navegador
  (vale 10 minutos, uma vez) e só entram valores com forma conhecida (teste de unidade contra injeção). Pastas pedidas
  pelo SIGO só são autorizadas com o sim da pessoa no próprio computador. O `iniciar` baixa o conector do site a cada
  início: quem controla o site controla o conector (o mesmo de antes, quando a pessoa baixava o arquivo).
- **Entrada SIGO (6.50):** única escrita do conector fora dos scripts: só em pasta autorizada no computador, só arquivo
  novo dentro da subpasta `Entrada SIGO` (conferido o caminho real; nunca sobrescreve nem apaga), só tipos do acervo e
  nome limpo no servidor e de novo no conector, conteúdo conferido pelo SHA-256. Só o computador da pasta baixa o
  arquivo (`acervo_entrada` confere computador e órgão); a cópia no Storage é apagada ao gravar, ao falhar ou em 7 dias;
  `labPastaEntradas` negada ao navegador. Liga por pasta, desligada por padrão.
- **Organizar com IA (6.55):** só quem tem `configure_laboratorio` propõe, aplica e desfaz; só pasta da rede (o Drive
  segue só leitura). O destino revisado é limpo no servidor (caminho relativo, sem `..`, sem caracteres que o Windows
  recusa, mesma extensão) e de novo no conector, que só **move dentro da mesma pasta autorizada** (confere o caminho
  real da origem e do destino), nunca sobrescreve (nome ocupado ganha " (2)") e não apaga nada. Só o computador da
  pasta recebe e conclui o movimento (`acervo_movido` confere computador e órgão). `labPastaMovimentos` negada ao
  navegador; pedido e desfazer auditados (`LABORATORIO_PASTA_ORGANIZADA`, `LABORATORIO_PASTA_ORGANIZACAO_DESFEITA`).
- **Descarte no Organizar (6.57):** "descartar" nunca apaga: o servidor calcula o destino
  (`_Descartados SIGO/<caminho de antes>`; recusa destino manual ali) e o conector só move dentro da pasta autorizada e
  não lê essa subpasta. O item vai para a lixeira do acervo e `restaurar` é recusado (só Desfazer traz de volta). As
  regras guardadas (`organizar_regras`) são saneadas no servidor e só quem tem `configure_laboratorio` grava.
- **Tarefas das outras ações (6.68):** turno do assistente, análise preliminar e rodada de avaliação abrem `labTarefas`
  em nome de quem perguntou, pediu ou iniciou; guardam o começo da pergunta (80 caracteres), o número do registro e o
  nome da rodada, nunca a resposta. O atalho é montado na tela a partir de `abre`, com formato conferido.
- **Tarefas automáticas (6.67):** envio, fonte interna, pasta da rede e reindexação abrem `labTarefas` em nome de quem
  enviou, pediu ou salvou a regra; gravadas só pelo servidor e lidas só pela dona (mesma regra do Firestore).
- **Detalhe da tarefa (6.65):** `tarefa_detalhe` confere dona e órgão como `tarefa_ocultar`; devolve nome do arquivo,
  situação, erro e passos (sem texto do documento), até 300 itens.
- **Reservas da IA do acervo (6.64):** `ia_salvar` exige "Configurar o Laboratório" e confere cada reserva no
  catálogo do órgão; cada chamada à reserva passa pela mesma porta (chave, orçamento, residência, registro de uso).
- **Modelo ":batch" (6.63):** na chamada direta a porta de IA chama o mesmo modelo sem o sufixo, ainda que só a
  variante de lote esteja no catálogo do órgão; chave, orçamento, residência e registro de uso (`modelo_chamado`) valem.
- **Motivo na tarefa (6.62):** `labTarefas.pausa`/`ultimo_erro`/`ultimo_aviso` guardam a mensagem de erro da porta de
  IA ou do provedor (até 300 caracteres), lida só pela dona da tarefa; não levam texto do documento. O provedor
  simulado com `falha` só existe no emulador (`FUNCTIONS_EMULATOR`).
- **Barra de tarefas (6.61):** `labTarefas` guarda só contagens e o nome da tarefa; só a dona lê (regra do Firestore),
  só as Functions gravam; `tarefa_ocultar` e `tarefa_cancelar` conferem dona e órgão; apagadas após 30 dias.
- **Análise por lista (6.58):** `labAcervo` `estimar`/`enfileirar` com `escopo: 'ids'` exige quem cura o acervo, aceita
  até 500 ids e descarta os de outro órgão, da lixeira, marcados "fora da IA" ou já analisados.
- **Engenheiro de prompts (6.53):** as evidências que vão ao modelo são só números agregados por item
  (`labPersoUso`, negada ao navegador) e casos de teste do próprio conjunto de avaliação; nenhum texto de conversa de
  ninguém. Só quem configura pede; a proposta não é salva sozinha; cada pedido é auditado.
- **Busca dirigida (6.51):** filtros do orquestrador só valem se forem itens da taxonomia do órgão; a busca filtrada
  usa o mesmo leitor com o acesso de quem pergunta.
- **Google Drive no acervo (6.49):** só o escopo `drive.readonly` (o SIGO não escreve no Drive; o teste confere que só
  há leituras). Cliente OAuth cadastrado só pelo super-admin, segredo cifrado e nunca devolvido. Conexão com PKCE
  (S256): o pedido (`labDriveEstados`, negado ao navegador) vale uma vez, 10 minutos, para a mesma pessoa e órgão; o
  endereço de retorno é montado no servidor a partir de origem `https` (ou `localhost`) e precisa estar cadastrado no
  Google. O refresh token fica cifrado em `labChaves/{org}__google_drive` (negado ao navegador) e nunca vai à tela;
  *Desconectar* revoga no Google. O acervo usa a conta conectada do órgão: quem cadastra a pasta decide o que entra,
  e o acesso no SIGO segue a regra da pasta (como as pastas da rede). O original é baixado na hora, sem cópia, por
  `entregar` (sem `firebasestorage.googleapis.com` no navegador); download auditado. Endereço do Google falso só nos
  emuladores (`labTeste/google`).
- **Legislação (`docs/LEGISLACAO.md`):** a Function `legislacao` exige conta e vínculo ativo (`vinculoBloqueado`) com
  algum órgão; não lê nem grava dado de órgão. O serviço `sigo-legislacao` é privado (`--no-allow-unauthenticated`,
  só a conta das Functions invoca), só lê um índice público, não guarda o que recebe e não sai para a internet. Corpo
  do pedido até 64 KB; busca até 300 caracteres; conferência até 60 citações. A ferramenta do assistente manda ao
  serviço só a busca do modelo; a conferência manda só tipo, número, ano e artigo das citações. O link da fonte
  oficial só abre se for `https://`.
- **Etapa 6 (fontes internas):** regras só por `configure_laboratorio` (`laboratorioFontes`, auditado); `labFontes`
  sem regra (negada ao navegador, testado). Itens de fonte guardam só o índice, nunca cópia do arquivo (D7). O
  acesso é conferido AO VIVO no módulo em toda lista, busca e abertura (`fontesVisiveis`): PE pelo `podeVer` dos
  autos (lotação e sigilo) e documento ainda juntado; registros pela existência no órgão. O curador do acervo não
  passa por cima. Sigilo restrito do PE e restrição de acesso de Consultas só entram com a marcação expressa
  (`incluir_restrito`, D4), e a mudança de sigilo no módulo esconde na hora. A capa leva as partes só por nome e
  polo (sem documento nem e-mail). Itens de fonte não se editam nem se excluem pelo acervo.
- Endereço de servidor informado pelo órgão: só https, sem credenciais, sem localhost,
  IP privado, link-local ou metadados; DNS conferido na hora da chamada; redirecionamento
  recusado (SSRF).
- Orçamento obrigatório no servidor (`executarIA`): sem orçamento, sem chamada. A
  chave da plataforma só serve órgão autorizado pelo super-admin, por provedor, com
  orçamento e motivo, auditado.
- `enforceAppCheck` continua desligado nestas funções: o App Check do projeto ainda não
  está confirmado no build de produção (ver item 9 acima). O abuso fica limitado por
  conta, vínculo, atribuição e orçamento.
