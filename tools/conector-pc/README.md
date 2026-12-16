# Conector de PC do Laboratório (SIGO)

Programa pequeno que roda no computador de uma pessoa do órgão e executa **scripts de PC** publicados no
Laboratório: listar e ler arquivos de texto, criar pastas, mover e renomear arquivos, e abrir páginas da
intranet que só esse computador alcança. Detalhes de regras e telas: `docs/LABORATORIO.md`, seção 6.17.

Também lê **pastas da rede para o acervo** (`docs/LABORATORIO.md`, seção 6.46): quando o SIGO entrega a este
computador uma pasta configurada em *Painel Administrativo › Laboratório › Pastas da rede*, o conector varre a pasta,
extrai o texto dos arquivos aqui mesmo e manda ao SIGO só o texto e os metadados. O original não sai da rede, salvo
quando a pasta permite *Buscar o original* (seção 6.47) e alguém pede um arquivo: aí o conector manda só aquele
arquivo (até 20 MB, de dentro da pasta autorizada), que fica 24 horas no SIGO. Se a pasta *recebe envios pelo SIGO*
(seção 6.50), o conector grava o que alguém enviou pelo acervo na subpasta `Entrada SIGO` (só arquivo novo, nunca
sobrescreve nem apaga; o computador precisa poder escrever na pasta). Quem cura pode pedir *Organizar com IA* (seção 6.55): o conector
(1.6.0 ou mais novo) renomeia e move os arquivos para as subpastas revisadas (1.7.0: e não lê a subpasta `_Descartados SIGO`), sempre dentro da mesma pasta
autorizada, sem sobrescrever nem apagar.

**OCR no computador (1.8.0, seção 6.77).** Se a pasta tem a opção ligada no SIGO, o conector lê imagem e PDF sem texto
com o leitor que o computador já tem (`ocr.mjs`): o Tesseract, se o comando `tesseract` existir (para PDF, também o
`pdftoppm` do Poppler), ou o leitor do Windows 10 ou 11. O conector não instala nada; sem leitor, o arquivo entra só
pelo nome e a tela avisa. `SIGO_OCR=nenhum|tesseract|windows` força a escolha. O leitor do Windows não foi testado.

**Entrada do SIM (1.10.0; 1.10.1 só conta campo de senha visível, mantém a sessão e espera o SIM lento; `docs/ENTRADA_SIM.md`).** Quando alguém escolhe este computador em *Buscar no SIM*
(Consultas ou Expedientes), a tela põe cada leitura (lista de Tarefas, página do PGEA, documento) na fila do SIGO;
o conector pega na rodada e lê na **mesma janela do navegador do eproc** (perfil próprio), numa aba do SIM. Na
primeira vez a pessoa entra no SIM nessa janela; sem login, a leitura para e a aba vem para a frente. Só endereços
`https` de `.gov.br` ou `.mp.br` e só do SIM configurado no órgão; só consulta. Devolve o texto (PDF sem texto passa
pelo OCR, se o computador tiver), que o SIGO apaga ao entregar à tela. Código: `sim.mjs`.

**Fechamento do mês pelo eproc (1.9.0; 1.9.1 pede pela paginação do eproc os eventos antigos, onde fica a denúncia; 1.9.2, mínimo do cartão, lê o documento de dentro do visualizador do eproc; `docs/AUTOMACOES_TRIBUNAL.md`).** Quando a pessoa inicia, na Jurimetria, a
leitura do mês escolhendo este computador, o conector abre o **Edge ou o Chrome num perfil próprio**
(`navegador-eproc`, ao lado da configuração), com a porta de controle só em `127.0.0.1`, escolhida pelo navegador. A
pessoa entra no eproc nessa janela com o login dela; enquanto não entrar, nada é reservado. Depois o conector pesquisa
um processo por vez pelo campo de pesquisa rápida, espera a página nova do processo (confere o número), lê os eventos
e só os documentos a partir da sessão do júri (com a sessão dela, só endereços do próprio eproc, só consulta), extrai
o texto aqui (OCR se o computador tiver) e manda ao SIGO campos e trechos curtos. Senha e documentos não saem do
computador. Precisa do **Node.js 22** ou mais novo (o instalador já usa o 24). `node conector-pc.mjs navegador
"CAMINHO"` escolhe o programa do navegador se o Edge e o Chrome não estiverem nos lugares de sempre. Leitura do
`laboratorioPC`: ações `tribunal_proximo` e `tribunal_receber`; a resposta de `buscar` traz `tribunal` (as leituras
deste computador). Testado com um eproc sintético (`scripts/e2e-conector-eproc.mjs`), não com o eproc real.

Arquivos desta pasta: `conector.mjs` (fonte), `tribunal.mjs` (navegador do eproc e fila do fechamento do mês), `extrair.ts` e `antes.ts` (extrator de texto, o mesmo das functions, com
o pdfjs empacotado) e `build.mjs`, que junta tudo num arquivo só em `public/laboratorio/conector-pc.mjs` (gerado no
`npm run build` e no `npm run dev`; não vai ao Git). Para gerar à mão: `node tools/conector-pc/build.mjs` (precisa das
dependências da raiz e de `functions-v2` instaladas).

## Como funciona (para a TI)

- **Só puxa.** O conector pergunta ao SIGO, por HTTPS, a cada 10 segundos, se há comando para ele. Nenhuma porta
  é aberta no computador e nada entra por fora.
- **Pareamento por código.** Em *Perfil › Meus computadores*, a pessoa gera um código de 8
  caracteres (vale 10 minutos, uso único). O conector troca o código por um token próprio, guardado em
  `~/.sigo-conector/config.json` (permissão 600). O SIGO guarda só o hash do token. Revogar em *Meus computadores*
  (ou no Painel Administrativo) corta o computador na hora.
- **Comandos assinados e com validade.** Cada comando vem com HMAC-SHA256 (chave derivada do token) e vence em
  15 minutos; o conector recusa assinatura que não confere ou comando vencido.
- **Pastas autorizadas aqui, não no servidor.** O conector só mexe dentro das pastas que a própria pessoa autorizou
  neste computador (`pastas adicionar`). A raiz do disco, a pasta do usuário inteira e pastas do sistema são recusadas.
  Atalhos (links simbólicos) que apontam para fora são recusados.
- **Nunca toca** em pastas de sistema, `.ssh`, `.gnupg`, `.aws`, `.git`, `AppData`, nem em arquivos sensíveis
  (`.env`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.kdbx`, `id_rsa*`, `credentials*`, `.npmrc`, `.netrc`).
- **Nada destrutivo.** Não existe passo de apagar. Mover e renomear nunca sobrescrevem; o SIGO guarda o caminho de
  volta e a pessoa pode **Desfazer**. Ler aceita só texto até 1 MB.
- **Aprovação.** Passos que alteram arquivos (criar pasta, mover, renomear) esperam a pessoa aprovar em
  *Meus computadores* (*Só desta vez* ou *Sempre para este tipo*), salvo se ela já escolheu *Sempre*. Listar e ler não
  pedem aprovação.
- **Intranet.** Páginas só dos domínios da lista do script, com redirecionamento conferido. Credenciais do cofre do
  órgão nunca saem do servidor: scripts de PC não as usam.
- **Travas do órgão.** A cada busca o SIGO confere se o órgão ligou o Conector de PC, se não há parada de emergência
  (do órgão ou da plataforma) e se a pessoa continua no órgão com a atribuição *Usar o assistente*. Se não, o conector
  fica em pausa.

## Instalar sem administrador (recomendado)

Em *Perfil › Meus computadores › Instalar em um computador*: no Windows, baixe e abra
`Instalar Conector do SIGO.cmd`; no Mac e no Linux, cole no Terminal a linha mostrada. O instalador
(`public/laboratorio/instalar.ps1` e `instalar.sh`) usa o Node.js do computador ou baixa o portátil oficial conferido
pelo SHA-256, pareia, pergunta as pastas e liga o conector ao entrar na sessão, tudo na pasta da pessoa. Detalhes e
limites: `docs/LABORATORIO.md`, seção 6.48. Ao atualizar a versão do Node.js nos dois scripts, troque também os
SHA-256 (de `https://nodejs.org/dist/vX.Y.Z/SHASUMS256.txt`).

**Rede com proxy que pede login** (erro 407, como o McAfee Web Gateway): no Windows, o instalador e a atualização
automática entram no proxy com a conta já logada no Windows; o instalador descobre o proxy do sistema (também por
arquivo PAC) e o grava no conector (`parear … --proxy URL`), que passa a chamar o SIGO pelo `curl.exe` do Windows com
`--proxy-anyauth --proxy-user :` (NTLM ou Kerberos da conta logada). `--proxy nenhum` limpa. Se o proxy ainda
recusar, a TI pode liberar sem login os endereços `sigo-caocipp.web.app`, o do servidor do conector (aparece no
instalador) e `nodejs.org`.

`node conector-pc.mjs pastas pedidas` lista as pastas da rede que o SIGO deu a este computador e ainda não foram
autorizadas (o instalador usa para perguntar).

## Instalar à mão (TI)

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo (22 ou mais novo para a leitura do eproc). O programa é um arquivo só, `conector-pc.mjs`
(no repositório em `public/laboratorio/conector-pc.mjs`; o SIGO o serve em `/laboratorio/conector-pc.mjs` e a tela
*Meus computadores* tem o botão **Baixar o conector**). Salve-o numa pasta do computador.

```sh
# 1. Parear (código e endereço aparecem em Perfil › Meus computadores)
node conector-pc.mjs parear ABCD2345 --servidor https://REGIAO-PROJETO.cloudfunctions.net/laboratorioPC --nome "PC da secretaria"

# 2. Autorizar as pastas de trabalho (a primeira é a principal: caminhos relativos dos scripts partem dela)
node conector-pc.mjs pastas adicionar "C:\Users\fulana\Documents\Processos"
node conector-pc.mjs pastas

# 3. Deixar rodando (Ctrl+C para parar)
node conector-pc.mjs
```

Para iniciar com o Windows, crie uma tarefa no Agendador de Tarefas ("Ao fazer logon") com
`node C:\caminho\conector-pc.mjs`. No Linux/macOS, um serviço do usuário (systemd `--user` ou `launchd`).

Opções: `--intervalo 10` (segundos entre buscas, mínimo 5), `--intervalo-acervo 15` (minutos entre leituras das
pastas da rede), `--uma-vez` (uma busca e sai), `--config ARQUIVO` (outro arquivo de configuração).
`node conector-pc.mjs acervo` lê agora as pastas da rede deste computador e sai.

**Pasta da rede:** autorize a mesma pasta configurada no SIGO (`pastas adicionar "\\servidor\acervo"`). O conector
guarda a lista do que já mandou em `~/.sigo-conector/acervo-ID.json`; apagar esse arquivo não reenvia nada (a lista
volta do SIGO). Prefira um computador que fica ligado.

## Limites conhecidos

Não renderiza JavaScript de páginas (lê o HTML que o servidor devolve). Scripts de PC não leem PDF nem arquivos
binários (só o modo acervo extrai texto de PDF, Word e planilhas). Sem OCR: imagem e PDF digitalizado entram no acervo
só pelo nome. Desfazer não remove pastas criadas. O conector roda com as permissões da pessoa logada no computador.
