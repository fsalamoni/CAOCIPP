# Guia do Laboratório

Guia prático para implantar e usar o Laboratório (acervo e assistente com IA). No SIGO, ele abre pelo botão **Guia do Laboratório** na página do módulo e nas seções Assistente, Acervo, Qualidade e governança e Automações do assistente do **Painel Administrativo**; o texto é o mesmo daqui (`src/components/laboratorio/GuiaLaboratorio.jsx`). Na configuração, cada passo tem o botão **Abrir**, que leva à aba.

O nome "Laboratório" pode ter sido trocado pelo super-admin; o guia usa o nome em uso. Os detalhes técnicos estão em [LABORATORIO.md](LABORATORIO.md).

## 1. Implantação, passo a passo

A configuração fica em quatro seções do **Painel Administrativo**:

| Seção | Grupo do Painel | Abas |
|---|---|---|
| Assistente | Inteligência artificial | Respostas e modelos, Agentes e skills, Memória e retenção, Agente na tela, Ações do assistente, Conectores |
| Acervo | Inteligência artificial | Regras, IA do acervo, Fontes internas, Pastas da rede e Drive |
| Qualidade e governança | Inteligência artificial | Avaliação, Qualidade, Governança (e Análise preliminar, no órgão concedido) |
| Automações do assistente | Regras e automação | Ações automáticas e scripts |

Provedores e chaves, Modelos, Orçamento e Uso ficam em **Painel Administrativo › Inteligência artificial**, que também liga e desliga a IA do órgão. O termo é um só e se aceita ali, uma vez.

- Assistente e Acervo ligam no alto da própria seção. Enquanto a IA do órgão está desligada, o interruptor fica apagado e diz por quê. Se uma aba pede uma parte desligada, ela diz o que falta e tem o botão *Ligar* ali mesmo (com a IA desligada, *Abrir Inteligência artificial*).
- A busca do Painel acha a seção pelo que ela faz (por exemplo "CPF", "lixeira", "embedding").
- Cada aba explica, acima do conteúdo, o que se configura nela.
- A aba aberta fica no endereço (`?aba=`), então voltar, recarregar ou mandar o link abre a mesma aba. Um link antigo da seção Laboratório abre a seção nova.

Os passos abaixo seguem a ordem da implantação; a coluna *Aba* diz onde fica cada um.

| # | Passo | Aba | O que fazer |
|---|---|---|---|
| 1 | Ligar | Inteligência artificial, depois Assistente e Acervo | Ligue a IA do órgão em Painel Administrativo › Inteligência artificial: o termo é lido e aceito ali, uma vez. Depois ligue o Acervo e o Assistente no alto da seção de cada um no Painel; o Agente na tela se liga na aba dele. Desligar não apaga nada. |
| 2 | Provedor e chave | Provedores e chaves | Cadastre a chave de um provedor de IA (custo na conta do órgão) e teste a conexão. Se a plataforma autorizou o órgão, a chave dela também aparece. Nenhum provedor é recomendado: escolha pelo contrato e pela política do órgão. |
| 3 | Modelos | Modelos | Busque os modelos no provedor e marque os que o órgão usa, conferindo o preço. O preço não fica parado: o botão "Atualizar preços e modelos agora" confere o catálogo com o provedor na hora, e o SIGO faz o mesmo sozinho todo dia às 4h15 (tira o modelo que saiu, avisa se um modelo em uso ficou mais caro). Atenção: só o OpenRouter informa o preço pela API; nos outros provedores, confira na página de preços do provedor e ajuste à mão. Para escolher, ordene pelas colunas e use "Comparar para": a Nota (estimada, medida na Avaliação ou ajustada por você) e o Custo-benefício mostram a melhor relação para o uso. Para a busca por sentido, marque também um modelo de embedding. Depois, em cada lugar onde se escolhe um modelo (Assistente, Agentes, IA do acervo, busca, Avaliação), a lista mostra essas mesmas informações e o tipo de modelo indicado para a tarefa (por exemplo, rápido e barato ou raciocínio forte), com marca verde nos modelos desse tipo. |
| 4 | Orçamento | Orçamento | Defina o orçamento mensal em reais e, se quiser, limites por pessoa no mês e no dia. Sem orçamento nenhuma chamada de IA acontece. Avisos aos 50%, 80% e 100%. |
| 5 | Acervo | Acervo › Regras | Tamanho máximo por arquivo, quem vê por padrão e dias na lixeira. |
| 6 | IA do acervo | IA do acervo | Modelos que leem imagens, classificam e resumem, a taxonomia do órgão, a análise automática (ou só sob pedido) e a busca por sentido. A busca por sentido já vem ligada com a IA local do SIGO (sem custo, o texto não sai do projeto); o órgão pode trocar o modelo ou desligar, e a escolha fica. Na busca por sentido, "Incluir o resumo do documento em cada trecho" faz o trecho ser achado também pelo assunto do documento (vale para documentos analisados; ao ligar, a tela mostra o custo de refazer os vetores). |
| 7 | Fontes internas (opcional) | Fontes internas | Regras que põem no acervo processos e registros dos módulos, por vínculo: nada é copiado, e cada pessoa só vê o que já vê no módulo. Sigilo restrito só entra com marcação expressa. |
| 7b | Pastas da rede (opcional) | Pastas da rede e Drive | Para não enviar ao SIGO milhares de arquivos: escolha um computador pareado que tem acesso à pasta (de preferência um que fica ligado), informe o caminho e o conector desse computador extrai o texto ali mesmo e manda só o texto. Arquivo novo ou mudado entra; o que sai da pasta vai para a lixeira do acervo. Exige o Conector de PC ligado na aba Automação, e a pessoa do computador autoriza a mesma pasta no conector (no Windows: menu Iniciar › SIGO › "Conector do SIGO - autorizar pasta", que pergunta pelas pastas que o SIGO pediu). Pasta do **Google Drive**: clique em *Conectar com o Google* (entre com a conta do órgão que vê a pasta e marque a permissão de ver os arquivos), depois *Nova pasta › Google Drive*, cole o link da pasta e *Conferir*. Não precisa de computador; o SIGO lê a pasta a cada 15 minutos e só lê, nunca muda nada no Drive. Para quem envia ao acervo poder mandar o arquivo direto para a pasta da rede, marque *Receber envios pelo SIGO*: o arquivo vai para a subpasta "Entrada SIGO" (o computador precisa poder escrever na pasta). Para arrumar arquivos com nomes sem padrão: copie-os para a subpasta "A organizar" da pasta, rode *Analisar com IA* nessa coleção no Acervo e, em Pastas da rede, use *Organizar com IA* › *Ver os arquivos* (se a lista vier vazia, a tela diz o motivo e mostra as subpastas com arquivos: clique em uma); revise a pasta e o nome de cada arquivo e clique *Mover*. O computador move sem sobrescrever nem apagar, a análise acompanha e *Desfazer* devolve (seção 6.55). Em *Filtros e descarte*, escolha o que organizar primeiro (tipo, assunto, data, tamanho, palavras), a prioridade e quantos por pedido, e o que descartar (duplicados, sem texto, pequenos, tipos, nomes); o descartado vai para a subpasta "_Descartados SIGO" da própria pasta, nada é apagado, e *Desfazer* traz de volta. *Guardar regras na pasta* deixa tudo pronto para a próxima vez (seção 6.57). Se muitos arquivos ainda não têm análise, filtre por extensão, tamanho ou palavras, escolha a prioridade e use *Iniciar análise de organização* no rodapé da janela (o botão principal evolui: depois vira *Confirmar* com a quantidade e o custo, *Atualizar* enquanto a IA analisa e, no fim, *Aplicar*; ao lado ficam *Deixar para depois* e *Cancelar a análise*): a IA analisa primeiro esses arquivos; o andamento aparece na própria janela, com as etapas, e a lista se atualiza sozinha; *Ver arquivo por arquivo* mostra em que etapa cada um está, e a janela pode ser fechada sem parar a análise (seções 6.58 e 6.65). O andamento de toda análise aparece no botão *IA* do cabeçalho, em qualquer página: dá para minimizar, trocar de página ou fechar o navegador, que a análise continua no servidor (seção 6.61). Se a barra mostrar *Parada: precisa de ajuste*, leia o motivo ali mesmo (orçamento do mês, limite diário da pessoa, chave ou modelo), corrija em *Orçamento*, *Provedores e chaves* ou *IA do acervo* e aguarde até 5 minutos: os arquivos continuam na fila e a análise volta sozinha (seção 6.62). Modelos marcados *só em lote* na escolha de modelo (id terminado em ":batch") são variantes mais baratas que o provedor só aceita em lote: em uso direto o SIGO chama o mesmo modelo sem ":batch", a preço normal; para pagar o preço que aparece, prefira o modelo comum (seção 6.63). Em *IA do acervo › Modelos*, escolha até duas *reservas* para o leitor e para o analista, de preferência de outro provedor: se o modelo principal falhar (fora do ar, conta sem crédito, modelo recusado), a análise segue pela reserva; sem reserva, a fila para e a barra mostra o motivo (seção 6.64). |
| 8 | Assistente | Assistente › Respostas e modelos | Nome, saudação, sugestões, tom e limites; modelos do orquestrador e do redator (obrigatórios) e, se quiser, do pesquisador e do crítico, com reservas; níveis de esforço com teto em reais. Conferência das citações: deixe em Só regras (sem custo) ou ligue Regras e IA. Com o crítico ligado, a opção "pesquisar mais antes de reescrever" faz uma busca curta quando falta conteúdo na resposta (custa um pouco mais; comece desligada e ligue se as respostas vierem incompletas). Em "Economia e proteção": deixe ligado "Perguntar antes quando o pedido for ambíguo"; se o órgão trata dados pessoais, ligue a troca de CPF, CNPJ, e-mail e telefone por marcas; e liste termos fora do escopo para responder sem gastar IA. |
| 9 | Agentes e skills (opcional) | Agentes e skills | Instale um kit pronto do SIGO (Geral; Contratos e licitações; Parcerias e convênios; Improbidade e ANPC; Tutela coletiva; Investigação e provas), com agentes especialistas, skills de peças (com regras de checagem conferidas sem IA) e pipelines, ou copie itens da biblioteca e ajuste. Para conferir antes de assinar, use o pipeline "Revisão de coerência e completude"; para notícia de fato e matriz de riscos há pipelines próprios. "Escrever com IA" propõe as instruções para você revisar. Skills entram e saem no padrão aberto SKILL.md. Um perfil pode valer só para algumas unidades ou pessoas ("Quem vê este perfil"); o padrão é sempre para todos. |
| 9c | Cache por sentido (opcional) | Assistente | Ligue "Reaproveitar a resposta de uma pergunta parecida" para economizar em perguntas repetidas com outras palavras. Só vale para a mesma pessoa, na primeira pergunta da conversa, e as fontes são conferidas de novo. Precisa do modelo de vetores (IA do acervo). |
| 10 | Avaliação (recomendado) | Avaliação | Cadastre perguntas reais com a resposta esperada e rode a avaliação: dá nota, fontes encontradas, custo e tempo. Compare outro redator ou outras instruções (A/B) e peça instruções melhores a partir dos erros; nada muda sem Aplicar. Em "Otimizar automaticamente", defina um teto em reais e o número de ciclos: o sistema escreve e testa versões novas e mostra a melhor para você revisar. Em cada caso, marque a "Rota esperada" (agentes, skills, pipelines) para medir se o assistente escolheu o caminho certo. |
| 3b | Onde os dados são tratados (recomendado) | Provedores e chaves | Veja o país de cada provedor e escolha a regra: sem exigência, restritos só no Brasil ou tudo no Brasil. Conta como Brasil o modelo com declaração (Maritaca terminados em -br-sp) ou o servidor do órgão que vocês declararem no Brasil. |
| 10b | Qualidade (recomendado) | Qualidade | Ligue para que uma amostra pequena das respostas reais seja julgada toda noite. Veja a nota por semana e receba aviso quando cair. Comece com 5% e no máximo 10 por noite. |
| 11 | Ações do assistente (opcional) | Ações do assistente | Tudo começa desligado. Ligue só as ações que o órgão quer e diga quem pode comandá-las (pessoas ou unidades) e se podem rodar no modo automático. |
| 12 | Memória e retenção | Memória e retenção | O que o assistente deve sempre lembrar sobre o órgão, se a memória pessoal fica ligada e por quanto tempo as conversas ficam guardadas. O item que vocês tirarem ou mudarem vai ao histórico, com a data; só os vigentes vão ao assistente. |
| 13 | Conectores (opcional) | Conectores | Pesquisa na web, DataJud, leitura de páginas de domínios permitidos, GitHub e servidores MCP (com token ou OAuth), todos só de leitura. |
| 14 | Automação (opcional) | Automações do assistente | Ações automáticas por agenda, por registro novo ou por botão, sempre com uma pessoa responsável e tetos; cofre de credenciais (o Conector de PC fica em Painel Administrativo › Computadores do órgão). Comece no modo Só propor e simule antes. |
| 15 | Agente na tela (opcional) | Agente na tela | Aparência do personagem, balão e em que páginas ele aparece. |
| 16 | Governança (recomendado) | Governança | Política de uso que cada pessoa aceita antes da primeira pergunta (a versão sobe quando o texto muda), ficha do assistente para transparência e relatório mensal para o encarregado de dados e o RIPD, sob pedido ou todo dia 1º. A matriz de conformidade (OWASP para IA e LGPD) mostra o que já atende e o que fazer. |
| 17 | Atribuições | Atribuições especiais | Em Painel Administrativo, Atribuições especiais. Para quem configura: Configurar a inteligência artificial, Configurar o assistente e Configurar o acervo (a antiga Configurar o Laboratório vale pelas três). Para quem usa: Usar o assistente, Enviar ao acervo, Curar o acervo e Criar scripts e automações. Sem elas, a pessoa só lista e abre os documentos que já pode ver. |

## 2. Antes de ligar

- Decida quem responde pelo módulo no órgão e quem terá cada atribuição.
- Confira o contrato e a política de dados do provedor de IA: o conteúdo enviado sai do SIGO e pode ser tratado fora do Brasil.
- Enquanto o módulo for piloto, prefira documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de Dados (RIPD) ser aprovado.
- Estime o gasto: comece com um orçamento pequeno e acompanhe a aba Uso nas primeiras semanas.

## 3. Para quem usa o assistente

- Abra Laboratório, Assistente. Escreva a pergunta como a um colega e escolha o esforço: Rápido para dúvidas simples, Profundo ou Pesquisa profunda quando precisar de muitas fontes (custa mais).
- Cada afirmação vem com citação [N]: clique para abrir o documento na página citada. O que não veio de fonte aparece como "(sem fonte)". Confira antes de usar.
- Se o pedido puder ser entendido de mais de um jeito, o assistente pergunta antes de pesquisar: clique em uma opção ou responda com suas palavras.
- Uma resposta trouxe um entendimento que vale para outros casos? "Guardar tese" abre o texto para você rever (tire nomes e dados do caso) e o guarda no Acervo, coleção Teses; o assistente passa a citá-lo em pedidos parecidos. Se já houver tese parecida, a tela avisa antes de guardar. Pede a atribuição "Enviar ao acervo".
- A trilha, à direita, mostra o plano, as buscas, as fontes e o custo. Parar interrompe a resposta.
- Quer só pareceres, só uma área ou um período? Diga no pedido ("pareceres de saúde de 2023 para cá"): o assistente filtra pela classificação do acervo e, se nada vier, busca sem o filtro e avisa na trilha. Pedidos com várias partes são buscados de uma vez.
- Abaixo da resposta, a caixa **Conferência das citações** diz se os números, datas, artigos e normas de cada frase estão na fonte citada. Amarela: confira a frase listada na fonte antes de usar.
- Projetos reúnem instruções, documentos e coleções para um trabalho; "Lembre que…" grava na sua memória pessoal.
- Em "Sua memória", só os itens da lista valem. Se o assistente notar que algo mudou (ex.: você mudou de Promotoria), ele sugere a troca e mostra o que substitui; aprovada, o antigo vai ao histórico, que você pode apagar de vez.
- Para o assistente agir (atribuir, preencher campos, redigir minuta), a ação precisa estar ligada e você precisa estar na lista dela. Em Perguntar antes, nada acontece sem a sua aprovação; o que é reversível tem Desfazer por 24 horas.
- Suas conversas são só suas. Compartilhar dá a um colega leitura, desde que ele possa ver todas as fontes citadas. Apagar manda à lixeira.
- O personagem do Agente na tela abre o assistente em qualquer página escolhida pelo órgão (Alt+L). Com um registro aberto, ele usa esse registro como contexto.

## 4. Para quem envia e cura o acervo

- Envie um arquivo, vários ou um ZIP. O original fica intacto; o SIGO gera uma versão de leitura e o texto para busca.
- Marque "não enviar à IA" no que não deve ir ao provedor. Escolha quem vê cada documento: todos do órgão, unidades ou pessoas.
- Quem cura revisa a classificação, a ementa e os pontos relevantes que a IA sugeriu, organiza coleções e cuida da lixeira.
- Sem IA e sem custo, todo documento com texto já entra com os "Campos encontrados no texto" (aba Análise): tipo e número do cabeçalho, data, números de processo, CNPJ, valores e normas citadas. Dá para buscar pelo número do processo, com ou sem pontuação. Para os documentos que entraram antes, quem cura usa "Analisar com IA" › "Extrair dos documentos antigos". É regra de padrão, não leitura: confira o que importa.
- Para classificar sem gastar IA em cada documento, quem configura cria "Regras de classificação (sem IA)" em Painel Administrativo › Acervo › IA do acervo: "se contém transporte escolar, o assunto é Transporte escolar". "Sugerir regras com IA" faz uma chamada só, olha até 40 documentos e propõe regras para você revisar. Use "Testar sem gravar" antes de salvar e "Aplicar aos documentos" para os que já estão no acervo. A análise com IA e a sua revisão sempre valem mais que a regra; palavra genérica demais classifica errado. No Organizar com IA, marque "Usar a proposta por regra, sem IA" para organizar sem análise os arquivos em que o tipo foi reconhecido (o nome sai sem o assunto).
- Relatórios e planilhas: peça "faça uma planilha das consultas", "relatório de desempenho por responsável" ou "quantas parcerias por situação". A resposta traz os números principais e um cartão "Relatório" com o arquivo completo em Excel, CSV, Word ou PDF. Entra só o que você pode ver; registros restritos ficam de fora se o órgão não liberou.
- O assistente acompanha a IA do órgão: pergunte "como estão as análises?" ou "a análise do acervo travou?" e ele responde com o que leu na hora (andando, pausada, travada, erros e motivo). Com as ações "Retomar ou pedir a análise do acervo" e "Cancelar análise em andamento" ligadas para você em Ações do assistente, ele também retoma ou cancela, sempre mostrando antes quantos documentos e o custo estimado.
- Toda ação da IA (análise do acervo pedida ou automática, pergunta ao assistente, ação automática, análise preliminar, avaliação, otimização das instruções e os pedidos de uma resposta só, como página da wiki e regras propostas) aparece no botão "IA" do cabeçalho, no alto da tela, com as etapas e um atalho para a tela ou o registro de origem; a avaliação e a otimização continuam sozinhas se a tela for fechada, mais devagar; "Ver arquivo por arquivo" mostra em que etapa cada um está e o motivo de qualquer erro.

## 5. Para quem cria scripts e automações

- Scripts são passos simples, sem código: abrir um endereço, extrair um trecho, montar o resultado; no PC, listar, ler, mover e renomear nas pastas autorizadas.
- Você escreve e testa o rascunho; quem configura o Laboratório publica. Credenciais ficam no cofre e nunca vão à IA.
- O Conector de PC só age nas pastas que a pessoa autorizou e pede aprovação no computador. Para instalar, cada pessoa usa *Perfil › Meus computadores › Instalar em um computador*: no Windows, um arquivo de duplo clique; no Mac e no Linux, uma linha no Terminal. Não precisa de administrador.

## 6. Segurança e privacidade

- Nada usa IA sem provedor, chave, modelo e orçamento configurados. Se não está configurado, não existe.
- Toda ação tem autoria: o histórico diz "Nome (pelo assistente)" ou "Nome (ação automática)".
- O assistente só vê o que a pessoa que pergunta já vê. Sigilo restrito só vai à IA com marcação expressa.
- Com a troca de dados pessoais ligada, CPF, CNPJ, e-mail e telefone vão ao provedor como marcas ([CPF_1]) e voltam na resposta. Nomes de pessoas e imagens não são trocados.
- Fontes internas são vínculos ao vivo: se o registro muda ou a pessoa perde o acesso, o acervo acompanha.
- Pastas da rede: o original fica na rede. No acervo, "Copiar o caminho" leva ao arquivo; imagem e PDF digitalizado entram só pelo nome, a não ser que quem configura marque na pasta "Ler imagens e PDF digitalizado no próprio computador (OCR, sem IA)": aí o computador da pasta lê o texto (OCR) com o leitor do Windows 10 ou 11 ou com o Tesseract, sem IA e sem o arquivo sair da rede; o texto pode ter erros de leitura e o documento avisa. E-mails salvos (.eml e .msg) entram com assunto, remetente, data e corpo; o conteúdo dos anexos não. Se a pasta tiver "Permitir buscar o original pelo SIGO", o botão "Buscar o original" traz o arquivo (até 20 MB) do computador da pasta, que precisa estar ligado; a cópia fica 24 horas. Pastas do Google Drive: *Original* baixa o arquivo do Drive na hora e *Abrir no Google Drive* abre o arquivo lá (vale o seu acesso no Google).
- Lista do acervo: escolha 20, 50, 100 ou 200 por página embaixo da lista. O texto extraído de PDF (Markdown e texto simples) sai corrido: sem cabeçalho, rodapé e número de página, com o parágrafo que a página cortou reunido e as notas de rodapé no fim; o JSON guarda as páginas para citação.
- Parar tudo (no órgão ou na plataforma) suspende automações, scripts e o modo automático, sem apagar nada.

## 7. Quando algo não funciona

| O que acontece | O que fazer |
|---|---|
| Não vejo a aba do Laboratório | O módulo está desligado no órgão ou a plataforma não autorizou o órgão. Fale com quem configura o Laboratório. |
| Vejo o acervo, mas não o assistente | Falta a atribuição Usar o assistente (Painel Administrativo, Atribuições especiais). |
| "O orçamento do órgão para este mês acabou" ou "ainda não definiu o orçamento" | O orçamento do órgão (ou o seu limite pessoal) acabou ou não foi definido. Quem configura amplia em Orçamento; o mês vira no horário de Brasília. |
| "Configure o orquestrador e o redator" | Faltam os modelos do assistente. Quem configura escolhe em Assistente, entre os modelos marcados em Modelos. |
| A resposta não achou um documento que existe | O documento pode estar restrito, marcado "não enviar à IA" ou ainda sem texto (na fila de leitura). Tente palavras do próprio documento ou o esforço Profundo. |
| O assistente não fez a ação pedida | A ação está desligada, você não está na lista dela ou o módulo recusou (posse, fase, sigilo). A trilha diz qual. |
| Uma ação automática parou sozinha | Três falhas seguidas, teto da execução ou do mês, ou a responsável perdeu a atribuição. Veja o histórico e use Retomar. |
| O personagem sumiu | Você o escondeu: clique no botão do assistente no topo da tela (ícone do robô). Ele abre o painel e o personagem volta. Também servem Alt+L e, em Laboratório, Assistente, Mostrar o agente. |

## 8. Para o super-admin

- **Administração da plataforma › Laboratório**: chave geral, nomes, órgãos autorizados, IA da plataforma (chaves, modelos liberados e órgãos que usam a chave da plataforma, com orçamento), pausa de emergência e *Parar tudo* das automações.
- **Operação**: uso e custo por órgão e mês, saúde dos modelos, resumo para o RIPD e apagar os dados de um órgão desligado ou excluído (pede o nome do órgão para confirmar).
- A situação **piloto** ou **definitivo** é um interruptor reversível. Antes de passar a definitivo, confira: RIPD aprovado; órgãos, pessoas e volume do piloto; custo real; qualidade das respostas e reclamações; incidentes; normas novas do CNMP e do MPRS sobre IA.
