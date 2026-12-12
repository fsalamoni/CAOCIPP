# Ocorrências da plataforma: avisos por fato, não por relógio

O SIGO não espera uma data para conferir custo e segurança. Cada fato que pede
atenção vira uma **ocorrência**, classificada por **gravidade**, e a gravidade
decide se e como os administradores da plataforma são avisados. Repetições do
mesmo fato somam na mesma ocorrência; muitas repetições em pouco tempo sobem a
gravidade.

Tela: *Administração da plataforma → Operação e diagnóstico → Ocorrências*
(`/Admin?secao=ocorrencias`). Código: `functions-v2/src/platform/ocorrencias.ts`
(registro, política e a função `platformOcorrencias`) e
`src/components/admin/OcorrenciasPanel.jsx` (tela).

## Gravidades e resposta

| Gravidade | Exemplo | Aviso | Repete o aviso |
|---|---|---|---|
| **Crítica** | Uso 20 vezes acima da franquia em 24 h | Na hora, no sino e por e-mail | A cada 1 h enquanto aberta e repetindo |
| **Alta** | Rotina automática falhou; novo super-admin; uso 5 vezes acima da franquia; sensor sem leitura | Na hora, no sino e por e-mail | A cada 24 h enquanto aberta e repetindo |
| **Média** | Uso acima da franquia; conta comum chamando o painel da plataforma; exportação de dados de um órgão | Sem aviso sozinha | Ver acúmulo |
| **Baixa** | Erro de tela visto por 1 ou 2 pessoas | Só na tela | — |

**Acúmulo (o "conjunto de ocorrências"):**

- A mesma média repetida **10 vezes em 1 hora** sobe para **alta** e avisa.
- A mesma alta repetida **5 vezes em 1 hora** sobe para **crítica**.
- Com **5 médias abertas** que ainda não avisaram, sai **um aviso só** com a
  lista delas.
- A gravidade acompanha o registro mais recente: se o uso cai de 5 vezes a
  franquia para só acima dela, a ocorrência volta a média e para de reavisar.
  O registro atualiza a ocorrência sem apagar o último aviso, a nota nem quem
  reconheceu (até 12/12/2026 o aviso se perdia e a alta reavisava a cada 2 h).

A tela mostra a gravidade original quando ela subiu ("subiu de média por
repetição"), quantas vezes aconteceu, quando foi a primeira e a última, e se já
avisou.

## De onde vêm as ocorrências

| Fonte | Chave | Gravidade |
|---|---|---|
| Sensor de uso (a cada hora, soma as últimas 24 h): leituras, gravações e chamadas de funções | `custos:leituras`, `custos:escritas`, `custos:chamadas` | Franquia diária = média; 5× = alta; 20× = crítica |
| Limite próprio definido em *Custos e uso* | `custos:limite-definido` | Alta |
| O sensor não conseguiu ler o Cloud Monitoring | `custos:sensor-cego` | Alta |
| Rotina automática que falhou (cópia do banco, limpeza etc.) | `rotina:<chave>` | Alta |
| Conta sem permissão chamando função do painel da plataforma | `seguranca:painel-negado:<uid>` | Média (sobe por repetição) |
| Ações sensíveis de super-admin: incluir ou retirar super-admin | `seguranca:acao:…` | Alta |
| Trocar remetente de e-mail, exportar órgão ou configuração, suspender órgão, bloquear pessoa, ligar manutenção | `seguranca:acao:…` | Média |
| *Enviar aviso de teste* na tela | `teste:…` | Alta |
| Erro de tela no navegador de alguém (a tela "Ops! Algo deu errado" ou um erro sem tratamento), pela função `telaRegistro` | `tela:<impressão digital>` | Baixa; média quando 3 pessoas diferentes têm o mesmo erro (sobe por repetição) |

**Erros de tela** (desde 06/12/2026). O navegador conta o erro ao servidor
(`src/lib/telaRegistro.js`, ligado em `main.jsx` e no `ErrorBoundary`) só com
a pessoa logada, só no site publicado, até 10 erros diferentes por sessão e
sem repetir o mesmo. Ficam de fora erros de extensões do navegador, ruídos
conhecidos (`ResizeObserver loop`, `Script error.`) e falhas de rede sem
internet. O servidor (`functions-v2/src/platform/tela.ts`) guarda só: a página
(primeiro trecho do endereço, sem parâmetros), a mensagem com e-mails e
números de 4 ou mais dígitos trocados por `[e-mail]` e `#`, até 3 linhas do
código do próprio site (sem endereço nem hash do arquivo), o navegador
resumido ("Chrome 131 · Windows"), a versão do site e quantas pessoas
diferentes tiveram o erro. A impressão digital é a mensagem sem números mais a
primeira linha do código; quem teve o erro fica em `platformTelaErros/{id}`
como resumo criptográfico (até 20 por erro), sem o uid.

Degraus do sensor (franquia do Google por dia): leituras 50.000 / 250.000 /
1.000.000; gravações 20.000 / 100.000 / 400.000; chamadas de funções 66.000 /
330.000 / 1.300.000 (a franquia mensal de 2 milhões dividida por 30). O banco é
compartilhado com os outros apps do projeto `protagonista-rpg`, então os números
do banco incluem o uso deles.

## O que fazer com uma ocorrência

- **Estou vendo:** marca que alguém está cuidando. Continua aberta e continua
  somando repetições.
- **Resolvida:** fecha, com uma nota opcional do que foi feito. Se o fato
  acontecer de novo, a ocorrência volta a abrir, com a contagem do zero.
- Tudo é registrado em *Movimentações* (`PLATFORM_INCIDENT_ACKNOWLEDGED`,
  `PLATFORM_INCIDENT_RESOLVED`, `PLATFORM_INCIDENT_TEST`).

## Onde chegam os avisos

- **Sino** de cada super-admin ativo (`platformAdmins` com `active: true`),
  com link para a tela.
- **E-mail** para os mesmos, pelo provedor configurado (`EMAIL_API_KEY` e
  remetente em *Plataforma → E-mail*). Sem chave, o e-mail é ignorado e só o
  sino avisa. Use *Enviar aviso de teste* para conferir os dois.

## Dados

- Coleção `platformOcorrencias/{id}`, fechada ao navegador nas regras (só as
  funções leem e gravam). Campos: `chave`, `categoria`, `gravidade`,
  `gravidade_original`, `status` (`aberta`, `reconhecida`, `resolvida`),
  `titulo`, `detalhe`, `contagem`, `janela` (até 50 horários recentes),
  `primeira_em`, `ultima_em`, `avisada`, `aviso` {gravidade, em}, e, ao
  conforme o caso, `reconhecida_por`, `resolvida_por` e `nota`. O id do
  documento vem da chave, então cada fato tem um documento só.
- O registro nunca derruba a função que o chamou: se gravar a ocorrência
  falhar, só fica no log.
- `platformTelaErros/{impressão}`: `pessoas` (resumos de até 20 contas),
  `contagem`, `ultima_em`, `pagina`. Fechada ao navegador, como a de cima.

## Publicação e custo das publicações

- A publicação automática só publica **o que mudou** desde a última que deu
  certo (detalhes em [DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md)). Mudança só
  em documentação não publica nada. Cada publicação das funções reconstrói as
  ~93 funções no Cloud Build, que é o maior custo evitável.
- Depois de publicar as funções, imagens com mais de 3 dias são apagadas do
  Artifact Registry.
- Falha da publicação abre a issue "Publicação em produção falhou"; falha dos
  testes no `main` abre "Testes falharam no main".
- Bibliotecas: o Dependabot (`.github/dependabot.yml`) abre um PR por mês por
  área, agrupado, só com versões menores e correções. Falha de segurança
  conhecida gera PR assim que o GitHub publica o alerta, se as atualizações de
  segurança estiverem ligadas no repositório. A cópia local "Repositório original"
  saiu do repositório e está no `.gitignore` (gerava PRs e falhas). pdfmake e xmldom
  (0.x, que mudam a forma de uso na versão menor) ficam fora até um PR próprio.
- Quando o GitHub não consegue corrigir uma falha de segurança sem quebrar outra
  biblioteca, o próprio Dependabot registra uma execução com falha
  (`security_update_not_possible`). Isso não afeta CI nem publicação: some quando
  a biblioteca de cima lançar a correção.
- Publicar tudo de uma vez pode bater na cota de escrita da API do Cloud
  Functions ("Quota Exceeded"); o passo de publicação tenta de novo até 3 vezes,
  com 90 s de intervalo, e a CLI pula as funções que já estão iguais.

## O que precisa ser feito fora do código (uma vez)

1. **Ler o uso (Cloud Monitoring).** No Google Cloud, IAM do projeto
   `protagonista-rpg`: dar à conta de serviço das funções o papel
   *Monitoring Viewer*; conferir que a API *Cloud Monitoring* está habilitada.
   Sem isso, *Custos e uso* mostra o motivo e abre a ocorrência
   `custos:sensor-cego`.
2. **Teto de gasto com aviso do Google.** O plano Blaze não tem teto. Criar um
   orçamento em *Faturamento → Orçamentos e alertas* (sugestão: R$ 100 por
   mês, com avisos em 50%, 90% e 100%).
3. **E-mail dos avisos.** Configurar `EMAIL_API_KEY` (segredo do repositório)
   e o remetente; depois *Enviar aviso de teste*.
4. **GitHub.** Em *Settings → Code security*, ligar *Dependabot alerts* e
   *Dependabot security updates*.

## Limites conhecidos

- O sensor lê métricas do Cloud Monitoring, que chegam com alguns minutos de
  atraso; a resposta é por hora, não por segundo. O teto real de gasto é o
  orçamento do Google (item 2), que avisa mas não desliga nada.
- Armazenamento de arquivos e saída de rede ainda não entram no sensor.
- Não conferido em produção: o papel da conta de serviço das funções e se a API
  de monitoramento está ligada (é o motivo mais provável de a tela *Custos e
  uso* ter aparecido vazia).
