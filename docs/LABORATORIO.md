# Laboratório

Acervo de documentos e assistente com inteligência artificial (IA) por órgão,
em **fase piloto**. O nome "Laboratório" (e o do submódulo "Acervo") é trocado
pelo super-admin a qualquer momento.

O módulo é entregue em etapas. Este documento descreve **o que existe hoje**.

| Etapa | Situação |
|---|---|
| 1. Fundamentos: chave geral, autorização por órgão, nome, liga/desliga com aceite, partes do módulo, atribuições, pausa de emergência | **no ar** |
| 2. Provedores, chaves, catálogos e orçamento obrigatório; registro e painel de uso; autorização de órgãos para a chave da plataforma | **no ar** |
| 3. Acervo básico, sem IA: envio (um, vários ou ZIP), original intacto, versão de leitura, texto estruturado, busca por palavras e filtros, coleções, etiquetas, acesso por documento, versões, lixeira | **no ar** |
| 4. IA no acervo: leitura de imagens e PDF digitalizado, classificação pela taxonomia do órgão, ementa, pontos relevantes, revisão de quem cura, fila, estimativa de custo, "não enviar à IA" | **no ar** |
| 5. Busca por sentido: trechos com vetores do modelo de busca do órgão, busca híbrida (palavras + sentido) com pesos, troca de modelo sem parar a busca | **no ar** |
| 6. Fontes internas: regras por módulo (Processo Eletrônico, Consultas, Expedientes, Parcerias), prévia e custo, sincronização, vínculo ao vivo (nada copiado), sigilo restrito só com marcação | **no ar** |
| 7. Assistente: conversas, turno no servidor com trilha ao vivo, orquestrador, pesquisador, redator e crítico, esforço com teto em reais, modelos reserva, citações que abrem o documento na página, anexos, exportar, parar | **no ar** |
| 8. Agente na tela: personagem flutuante configurável (formato, cor, tamanho, canto, imagens por estado, balão, páginas), painel arrastável com o assistente, Alt+L, contexto da tela aberta | **no ar** |
| 9. Agentes, skills, pipelines e perfis do órgão; biblioteca da plataforma para copiar; pacote para outro órgão | **no ar** |
| 10. Ferramentas de leitura nos módulos: o assistente consulta ao vivo Processo Eletrônico, Fluxo Recursal, Consultas, Expedientes, Parcerias, Jurimetria, Panorama, calendário, estrutura e modelos, com o mesmo acesso da pessoa | **no ar** |
| 11. O assistente age nos módulos (D5): catálogo de ações, três chaves, modos Perguntar antes / Planejar / Automático, prévia em tabela e lote, desfazer por 24 horas, minutas, auditoria "pelo assistente" | **no ar** |
| 12. Projetos e memória: projetos com instruções, documentos e coleções do acervo, registros dos módulos e membros; memória do órgão e pessoal ("Lembre que…"), busca no texto das conversas e filtro por projeto | **no ar** |
| 13. Conectores e artefatos: pesquisa na web (Tavily, Serper ou Brave), DataJud do CNJ, leitura de páginas de domínios permitidos, GitHub e servidores MCP (só leitura); a resposta baixa em Word, PDF (com o timbre do órgão), planilha e Markdown; gráficos na resposta | **no ar** |
| 14. Ações automáticas, scripts e Conector de PC: pedidos fixos ao assistente por agenda, por registro novo ou por botão, sob uma pessoa responsável, com simulação, tetos e pausa automática; scripts de web (com cofre de credenciais) e de PC com versões publicadas; programa no computador da pessoa que só mexe nas pastas autorizadas e pede aprovação; parada de emergência do órgão e da plataforma | **no ar** |
| 15. Operação: painel do super-admin (uso e custo por órgão, saúde dos modelos, resumo para o RIPD, apagar dados de órgão desligado ou excluído), cotas e ocorrências do Laboratório, retenção das conversas por órgão, lixeira de conversas, compartilhamento só de leitura | **no ar** |
| 16. Passeio de usabilidade com várias contas e papéis, correções e o [Guia do Laboratório](GUIA_LABORATORIO.md) | **no ar** |

**Aprimoramentos depois das 16 etapas** (plano de 03/12/2026, A1 a A11): A1, cache de prompt dos provedores, **no ar**
(seção 5.7); A2, modo JSON garantido, **no ar** (seção 5.8); A3, resposta ao vivo, **no ar** (seção 5.9); A4, reordenação dos resultados da busca, **no ar** (seção 6.8); A5, análise em lote, **no ar** (seção 5.10); A6, compactação de conversas
longas e memória com sugestões para aprovar, **no ar** (seção 6.15); A7, roteador de modelos e cache de respostas,
**no ar** (seção 6.10); A8, gerador de instruções de agentes e skills (seção 6.12) e avaliação do assistente com
comparação A/B e instruções propostas a partir dos erros (seção 6.10), **no ar**; A9, skills no padrão SKILL.md e
subagentes em paralelo (seção 6.12) e MCP com OAuth (seção 6.16), **no ar**; A10, medidas OWASP contra injeção e
vazamento (seção 6.19), **no ar**; A11, governança com política de uso e aceite, ficha do assistente e relatório
mensal (seção 6.20), **no ar**.

**Aprimoramentos, rodada 2** (plano de 03/12/2026, B1 a B7): B1, conferência das citações frase a frase, **no ar**
(seção 6.21); B2, qualidade contínua, **no ar** (seção 6.22); B3, onde os dados são tratados, provedor Maritaca e regra de tratamento no
Brasil, **no ar** (seção 6.23); B4, memória com vigência e histórico, **no ar** (seção 6.24);
B5, otimização automática das instruções com teto em reais, **no ar** (seção 6.25); B6, cache por sentido, **no ar**
(seção 6.26); B7, matriz de conformidade, **no ar** (seção 6.27).

**Aprimoramentos, rodada 3** (plano de 03/12/2026, C1 a C6, agentes e skills do orquestrador): C1, biblioteca do SIGO
com kits prontos, **no ar** (seção 6.28); C2, contrato de saída dos agentes e contexto isolado, **no ar** (seção 6.29); C3, pipelines com condição e revisão final, **no ar** (seção 6.30); C4, avaliação do roteamento, **no ar** (seção 6.31); C5, matriz com o OWASP para aplicações agênticas, **no ar** (seção 6.32); C6, perfis por lotação ou pessoa, **no ar** (seção 6.33).

**Aprimoramentos, rodada 4** (03/12/2026, D1 a D3, o que veio do Lexio, do Cofrito e de repositórios de skills jurídicas):
D1, checagem da peça sem IA e skill da peça final no pipeline (seção 6.34); D2, biblioteca do SIGO versão 2 (seção 6.35);
D3, nova tentativa no modelo reserva quando o agente sai do formato (seção 6.36).

**Aprimoramentos, rodada 7** (04/12/2026, G1 a G4, orquestração, prompts, agentes e skills): G1, busca dirigida e
contexto enxuto do orquestrador, **no ar** (seção 6.51); G2, verificar e replanejar, **no ar** (seção 6.52); G3, engenheiro de prompts com evidências de
uso, **no ar** (seção 6.53); G4, biblioteca do SIGO versão 4, com 4 agentes, 8 skills e 3 pipelines novos (seção 6.54).

**Legislação dentro do SIGO** (08/12/2026, H1 em diante, ideias do juridico-open): H1, biblioteca do SIGO versão 5 com
regras de vigência e artigo inexistente e casos fixos de norma inventada no red team (seção 6.84); H3 a H6, serviço
de legislação por artigo, ferramenta Consultar a legislação, aviso de artigo inexistente e lei revogada e tela
Legislação (seção 6.85, `docs/LEGISLACAO.md`).

**A regra que vale para todas as etapas:** nada usa IA sem provedor, chave,
modelo no catálogo e orçamento configurados; se não está configurado, não
existe. Nesta etapa a única chamada de IA que existe é o **teste de conexão**
dos provedores que não listam modelos (uma chamada de 1 token, pelo orçamento)
a **IA do acervo** (seção 6.7) e a **busca por sentido** (seção 6.8), que só agem com os modelos escolhidos pelo órgão.
Toda chamada passa pela mesma porta (`executarIA`): orçamento, registro de uso e
pausa de emergência valem igual.

---

## 1. Quem liga o quê

```
Super-admin (Administração da plataforma › Laboratório)
 ├─ Chave geral (flag laboratorio_enabled, a mesma de Funcionalidades)
 ├─ Nome do módulo e do acervo (platformConfig/branding.modulos.laboratorio)
 ├─ Quem pode ligar: só os órgãos marcados (padrão) ou todos
 ├─ Situação: piloto (padrão) ou definitivo
 └─ Pausa de emergência em todos os órgãos, com motivo
      Admin do órgão (Painel Administrativo, seção 6.87)
       ├─ Inteligência artificial ("Configurar a inteligência artificial"): liga a IA lendo e aceitando o termo
       ├─ Assistente ("Configurar o assistente"): liga o Assistente e o Agente na tela (exige o Assistente)
       └─ Acervo ("Configurar o acervo"): liga o Acervo
         O Laboratório liga com a primeira parte e desliga com a última (não apaga nada)
```

- **Desligado por padrão em todo órgão**, inclusive os antigos sem `moduleConfig`
  (`organizations.laboratorio` ausente = desligado). Não entra em *Páginas e módulos*.
- A aba do órgão aparece com a chave geral ligada e `laboratorio.ativo`. Se a
  plataforma retirar a autorização ou pausar, a página continua e diz o motivo, e a
  function recusa ligar partes novas.
- O termo é um só (`TERMO_VERSAO`), aceito em Painel Administrativo › Inteligência artificial (`organizations.ia.aceite`,
  evento `IA_LIGADA`). Ligar a primeira parte copia esse aceite para `organizations.laboratorio.aceite` e liga
  `laboratorio.ativo`; desligar a última desliga. A ação antiga `ligar` (com `aceite_versao`, evento `LABORATORIO_LIGADO`)
  continua no servidor, sem tela. Subir `TERMO_VERSAO`
  (`functions-v2/src/shared/laboratorio.ts`) exige aceite novo para religar.

## 2. Atribuições

| Chave | Rótulo | Hoje permite |
|---|---|---|
| `configure_assistente` | Configurar o assistente | ligar o Assistente e o Agente na tela; seções Assistente, Qualidade e governança e Automações do assistente; publicar scripts (seção 6.87) |
| `configure_acervo` | Configurar o acervo | ligar o Acervo; seção Acervo (regras, IA do acervo e busca, fontes internas, pastas da rede e Drive) (seção 6.87) |
| `configure_laboratorio` | Configurar IA, assistente e acervo (tudo) | atribuição antiga: vale por `configure_ia`, `configure_assistente` e `configure_acervo` juntas |
| `acervo_enviar` | Enviar ao acervo | enviar documentos; editar, trocar a versão e mandar à lixeira o que a própria pessoa enviou |
| `acervo_curar` | Curar o acervo | ver todos os documentos (inclusive restritos), editar e excluir qualquer um, coleções, lixeira (restaurar e apagar de vez) |
| `laboratorio_usar` | Usar o assistente | liberar a pessoa por nome (o mesmo que *Liberar* em Painel › Assistente › Quem usa e limites, onde também se libera por lotação ou para todos e se bloqueia, seção 6.92); conversas, projetos e memória (seções 6.10 a 6.16); ser responsável por ações automáticas ou dispará-las quando estiver na lista; rodar scripts publicados; parear o próprio computador (seção 6.17) |
| `laboratorio_scripts` | Criar scripts e automações | escrever, testar e restaurar o **rascunho** de scripts (publicar é de quem tem `configure_assistente`; seção 6.17) |

Qualquer membro ativo lista, abre e baixa os documentos que o acesso de cada um permite (seção 6). O criador tem todas. As quatro de uso não abrem o Painel Administrativo
(`USO_SEM_PAINEL` em `src/constants/orgPermissions.js`).

## 3. Telas

- **Páginas do Assistente e do Acervo** (entradas próprias no menu do órgão, seção 6.88; não há mais página Laboratório
  no órgão). O **Assistente** (`?tab=assistente`) leva no menu o nome dado a ele e aparece para quem usa o assistente (atribuição ou regra do órgão, seção 6.92),
  `laboratorio_scripts` ou configura o assistente; abre pronto para digitar, com as conversas recentes (seção 6.10; *Projetos*,
  *Sua memória*, busca no texto das conversas e filtro por projeto, seção 6.15). A aba *Automações* (seção 6.17: *Ações
  automáticas* de que a pessoa é responsável ou que pode disparar e *Scripts*; os computadores ficam só em *Perfil › Meus
  computadores*, com atalho no alto) só aparece para quem escreve scripts ou configura, ou para quem usa e tem ação ou
  script publicado; fica no endereço (`&lab=automacao`). O **Acervo** (`?tab=acervo`) aparece para todos do órgão e abre
  na busca, com *Enviar documentos* e a curadoria para quem pode (seção 6). As duas têm o selo *Piloto*, o *Guia do
  Laboratório* ([GUIA_LABORATORIO.md](GUIA_LABORATORIO.md)) e, para quem configura a parte, *Configurar*, que abre a
  seção do Painel. Quando falta um passo essencial, uma linha no alto diz qual, com *Configurar agora* para quem
  configura (seção 6.70); parte desligada mostra uma linha só.
- **Painel Administrativo**, em quatro seções (seção 6.87; não há mais seção Laboratório): no grupo *Inteligência
  artificial*, **Assistente** (Respostas e modelos, Agentes e skills, Memória e retenção, Agente na tela, Ações do
  assistente, Conectores), **Acervo** (Regras, IA do acervo, Fontes internas, Pastas da rede e Drive) e **Qualidade e
  governança** (Avaliação, Qualidade, Governança, Análise preliminar no órgão concedido); no grupo *Regras e automação*,
  **Automações do assistente**. `GRUPOS_CONFIG` em `src/lib/labConfigGrupos.js` (o `id` é a chave da seção). Assistente
  e Acervo têm o liga/desliga no alto. A aba aberta fica no endereço (`&aba=`), a busca do Painel acha cada seção pelo
  que ela faz, e o botão *Guia do Laboratório* tem *Abrir* em cada passo:
  - *Acervo*: tamanho máximo por arquivo, quem vê por padrão e dias na lixeira (seção 6.6). A wiki do órgão não tem
    configuração própria: fica na tela do Acervo, para quem cura (seção 6.79).
  - *IA do acervo*: leitor de imagens, analista, pontos relevantes, análise automática e taxonomia (seção 6.7), e busca por sentido (seção 6.8).
  - *Fontes internas*: regras que põem no acervo processos e registros do órgão, por vínculo (seção 6.9).
  - *Assistente*: identidade, modelos por papel com reservas e níveis de esforço (seção 6.10).
  - *Agentes e skills*: perfis, agentes, skills e pipelines do órgão, cópia da biblioteca da plataforma e pacote (seção 6.12), e *Ferramentas dos módulos* (sigilo restrito, seção 6.13).
  - *Ações do assistente*: por ação, ligada, se pode rodar no modo automático e quem pode comandá-la (pessoas ou unidades; seção 6.14).
  - *Memória e retenção*: a memória do órgão (até 50 itens, vai a toda resposta) e o liga/desliga da memória pessoal (seção 6.15); por quanto tempo as conversas ficam guardadas (seção 6.18).
  - *Conectores*: liga cada conector, guarda a chave (cifrada; a tela vê só o fim), testa e, no MCP, aprova as ferramentas de leitura (seção 6.16).
  - *Automações do assistente* (antes aba *Automação*): parada de emergência do órgão, ações automáticas (criar, simular, rodar, histórico, retomar; pedido ao assistente ou relatório agendado sem IA, seção 6.78), cofre de credenciais e um aviso quando a parada de emergência está ligada. O liga/desliga do Conector de PC, a lista de computadores e a parada de emergência ficam em *Painel Administrativo › Computadores do órgão* (`docs/COMPUTADORES.md`).
  - *Agente na tela*: aparência do personagem, imagens por estado, balão e páginas, com prévia (seção 6.11).
  - *Provedores e chaves*, *Modelos*, *Orçamento* e *Uso* ficam em *Painel Administrativo › Inteligência artificial*
    ([IA_DO_ORGAO.md](IA_DO_ORGAO.md)).
- **Agente na tela** (sobre as páginas do órgão e do Processo Eletrônico): personagem flutuante que abre o assistente num painel (seção 6.11).
- **Administração da plataforma › Laboratório**: chave geral, nomes, situação, órgãos
  autorizados a ligar (com busca e marca de "ligado no órgão"), **IA da plataforma**
  (chaves, modelos liberados, órgãos que usam a chave da plataforma) e pausa de
  emergência, **Ações automáticas e scripts** (parar tudo em todos os órgãos com motivo, e liberar ou não ações irreversíveis no modo automático; seção 6.17)
  , a **Operação** (uso e custo por órgão e mês, saúde dos modelos, resumo do RIPD e apagar dados; seção 6.18)
  , a **Biblioteca de agentes, skills e pipelines** (seção 6.12) e as **Funções reservadas**, concedidas órgão a órgão
  ([ANALISE_PRELIMINAR.md](ANALISE_PRELIMINAR.md); a aba *Análise preliminar* da configuração só existe no órgão concedido). O super-admin não vê acervo nem conversas, só a situação, os volumes e o gasto de cada órgão.
- **Assistente**: botão *Lixeira* e, no menu de cada conversa, *Compartilhar…*; a lista *Compartilhadas comigo* aparece quando um colega compartilha uma conversa (seção 6.18).

## 4. Servidor e dados

| Function | Ações |
|---|---|
| `laboratorioConfig` | `estado` (com `agente` e `nome_assistente` quando o Agente na tela está ligado), `ligar` (`aceite_versao`), `desligar` (exigem `configure_laboratorio`), `submodulos` (Acervo com `configure_acervo`, Assistente e Agente na tela com `configure_assistente`; ligar pede a IA do órgão ligada; seção 6.87), `agente_salvar` (`configure_assistente`; seção 6.11) |
| `platformLaboratorio` | `obter`, `salvar`, `emergencia`, `agir` (seção 6.17), `operacao`, `saude`, `ripd`, `excluir_dados` (seção 6.18), `biblioteca_obter`, `biblioteca_salvar` (super-admin; seção 6.12) |
| `laboratorioAutomacoes` | `estado`; `auto_listar`, `auto_salvar`, `auto_excluir`, `auto_retomar`, `cofre_obter`, `cofre_guardar`, `script_publicar`, `script_restaurar`, `script_excluir` (exigem `configure_laboratorio`); `auto_minhas`, `auto_execucoes`, `auto_rodar`, `auto_simular` (quem configura, a responsável ou quem está em *disparam*); `scripts_listar`, `script_versoes`, `script_salvar`, `script_testar` (rascunho: `laboratorio_scripts` ou quem configura), `script_rodar` (publicado: `laboratorio_usar`); `emergencia`, `pc_*` são repassadas a `acoesComputadores` (mesmas regras de `orgComputadores`, `docs/COMPUTADORES.md`) |
| `laboratorioPC` | `parear`, `buscar`, `resultado`: chamada pelo Conector de PC sem login, autenticada pelo token do computador (seção 6.17); `acervo_pastas`, `acervo_conhecidos`, `acervo_enviar`, `acervo_remover`, `acervo_fim` (pastas da rede, seção 6.46), `acervo_originais`, `acervo_original` (buscar o original, seção 6.47), `acervo_entradas`, `acervo_entrada`, `acervo_entrada_fim` (Entrada SIGO, seção 6.50) |
| `laboratorioPastas` | `estado`, `salvar`, `excluir`, `varrer` (exige `configure_laboratorio`; pastas da rede, seção 6.46); `drive_iniciar`, `drive_concluir`, `drive_desconectar`, `drive_pasta` (Google Drive do órgão, seção 6.49) |
| `platformLaboratorioGoogle` | `obter`, `salvar`, `remover`: cliente OAuth do Google que todos os órgãos usam para conectar o Drive (super-admin; seção 6.49) |
| `laboratorioIA` | `obter`, `salvar_chave`, `remover_chave`, `testar`, `buscar_modelos`, `salvar_catalogo`, `atualizar_catalogo` (6.73), `salvar_orcamento`, `uso` (exige `configure_laboratorio`; da configuração em diante exige a IA do órgão ligada, não o Laboratório, ver `docs/IA_DO_ORGAO.md`) |
| `laboratorioFilaAvaliacao` | rotina de 5 em 5 minutos: segue a avaliação e a otimização do assistente quando a tela foi fechada, em nome de quem iniciou (seção 6.81) |
| `laboratorioCatalogoDiario` | rotina diária (4h15): confere o catálogo de modelos com cada provedor, atualiza preço e contexto, trata o que saiu e avisa (seção 6.73) |
| `laboratorioAcervo` | `estado`, `enviar`, `listar`, `abrir`, `texto`, `baixar`, `editar`, `excluir`, `lixeira`, `restaurar`, `excluir_de_vez`, `colecao_salvar`, `colecao_excluir`, `config_salvar`, `estimar`, `enfileirar`, `processar_fila`, `revisar`, `ia_salvar`, `buscar`, `vetores_estimar`, `vetores_salvar` (seção 6), `campos_regra` (6.75), `regras_salvar`, `regras_sugerir`, `regras_aplicar` (6.76) |
| `laboratorioFontes` | `estado`, `previa`, `salvar`, `excluir`, `sincronizar` (exige `configure_laboratorio`; seção 6.9) |
| `laboratorioConversa` | `estado`, `config_salvar` (exige `configure_laboratorio`), `listar`, `enviar`, `rodar`, `parar`, `renomear`, `fixar`, `apagar`, `anexar`, `anexo_remover`, `avaliar`, `exportar` (exigem `laboratorio_usar` e o Assistente ligado; seção 6.10); `perso_obter`, `perso_salvar`, `perso_exportar`, `perso_importar`, `biblioteca_copiar`, `ferramentas_salvar`, `acoes_obter`, `acoes_salvar` (exigem `configure_laboratorio`; seções 6.12 a 6.14); `acao_executar`, `acao_recusar`, `acao_desfazer` (a dona da conversa; seção 6.14); `projetos_listar`, `projeto_salvar`, `projeto_excluir`, `projeto_sair`, `conversa_projeto`, `memoria_obter`, `memoria_sugestao` (A6), `memoria_salvar`, `conversas_buscar` (quem usa o assistente); `memoria_orgao_obter`, `memoria_orgao_salvar` (exigem `configure_laboratorio`; seção 6.15); `conectores_obter`, `conectores_salvar`, `conector_chave`, `conector_testar`, `mcp_ferramentas` (exigem `configure_laboratorio`; seção 6.16); `artefato` (a dona da conversa; seção 6.16); `lixeira`, `restaurar`, `apagar_de_vez`, `compartilhar_opcoes`, `compartilhar`, `compartilhadas` (quem usa o assistente) e `retencao_obter`, `retencao_salvar` (exigem `configure_laboratorio`; seção 6.18); `politica_aceitar` (quem usa), `gov_ficha` (quem usa ou configura), `gov_obter`, `gov_salvar`, `gov_relatorio`, `gov_relatorio_ver`, `gov_matriz` (exigem `configure_laboratorio`; seções 6.20 e 6.27) |
| `laboratorioFilaAcervo` | rotina de 5 em 5 minutos: lê as pastas do Google Drive vencidas ou pedidas (seção 6.49); roda os turnos do assistente que ficaram na fila e fecha os que pararam sem pulso; dispara as ações automáticas com agenda vencida ou com registro novo (seção 6.17); sincroniza as fontes internas vencidas (de hora em hora), devolve à fila o que travou em "processando", analisa e vetoriza o que está na fila, conclui a troca de modelo de busca e apaga aos poucos os trechos de modelos que saíram |
| `laboratorioApoio`, `laboratorioFilaApoio` | função reservada da análise preliminar (configuração, pedido, motor e rotina de 5 em 5 minutos): ver [ANALISE_PRELIMINAR.md](ANALISE_PRELIMINAR.md) |
| `laboratorioRetencao` | rotina diária (3h30): retenção das conversas, lixeira de 30 dias, anexos de 30 dias e registro de uso de 5 anos (seção 6.18) |
| `platformLaboratorioIA` | `obter`, `salvar_chave`, `remover_chave`, `testar`, `buscar_modelos`, `salvar_catalogo`, `atualizar_catalogo`, `autorizar`, `revogar` (super-admin) |

| Onde | O quê | Quem lê |
|---|---|---|
| `organizations/{id}.laboratorio` | `ativo`, `acervo`, `assistente`, `agente_tela`, `aceite` | membros do órgão |
| `platformConfig/laboratorio` | `orgaos_modo`, `orgaos`, `situacao`, `emergencia` | só super-admin |
| `platformConfig/branding.modulos.laboratorio` | `nome`, `acervo` | público (como o resto da identidade) |
| `platformConfig/featureFlags.flags.laboratorio_enabled` | chave geral | autenticados |
| `labConfig/{orgId}` | provedores configurados (final da chave, endereço, quem, quando, ciência), catálogo, `catalogo_estado` (última conferência com o provedor, 6.73), orçamento | só Functions |
| `labConfig/_plataforma` | provedores e catálogo da plataforma, autorizações de órgãos | só Functions |
| `labChaves/{dono}__{provedor}` | a chave cifrada (AES-256-GCM) | só Functions |
| `labCofre/mestra` | chave-mestra gerada quando `LAB_CHAVE_MESTRA` não existe | só Functions |
| `labUsoMensal/{orgId}_{AAAA-MM}` | gasto do mês em R$ (órgão, plataforma, por pessoa e dia), avisos dados, `turnos[DD][uid]` (perguntas por pessoa por dia, para a cota) | só Functions |
| `labUso/{id}` | uma linha por chamada: pessoa, finalidade, provedor, modelo, fonte, tokens, custo, tempo, erro; `lote: true` na resposta de um lote (A5) | só Functions |
| `labAvalRodadas/{id}` | A8: rodada de avaliação: órgão, quem rodou, variante (redator, instruções), `redator_efetivo` (redator usado, para a nota medida dos modelos), esforço, situação e, por caso, resposta, fontes, nota, problemas, fontes esperadas encontradas, custo e tempo; `instrucoes_base` (B5: instruções com que rodou); `otimizacao` (B5: teto, ciclos, gasto, candidatas com instruções, nota e custo, motivo do fim); `de_otimizacao` (B5: ciclo de qual rodada) | só Functions |
| `labConfig/{orgId}.governanca` | A11: `politica` (`texto`, `versao`), `relatorio_mensal`, quem e quando | só Functions |
| `labAceites/{orgId}_{uid}` | A11: aceite da política: pessoa, versão aceita, quando | só Functions |
| `labConfig/{orgId}.residencia` | B3: `modo` (`livre`, `sensivel`, `tudo`), quem e quando | só Functions |
| `labConfig/{orgId}.qualidade` | B2: `ligada`, `amostra_pct`, `max_noite`, `alerta_nota`, `alerta_conferencia_pct`, quem ligou (`por`, `por_uid`); `qualidade_alerta_semana` evita alerta repetido | só Functions |
| `labQualidade/{orgId}_{AAAA-MM-DD}` | B2: resumo do dia julgado: respostas, julgadas, soma das notas, frases e frases a conferir (B1), úteis e não úteis, custo, as 5 piores notas (id do turno, nota, observações) e `parou` quando faltou orçamento ou modelo; sem texto de pergunta nem de resposta | só Functions |
| `labRelatorios/{orgId}_{AAAA-MM}` | A11: relatório do mês em Markdown e o resumo (perguntas, pessoas, custo, erros, úteis), quem gerou | só Functions |
| `labCacheSemantico/{id}` | B6: resposta guardada para perguntas parecidas: órgão, pessoa, `chave` (esforço, perfil, projeto, memória, instruções, redator e modelo de vetores), pergunta, vetor, resposta, fontes, conferência, `criado_em`, `expira_em` (TTL de 7 dias; vetor, resposta e fontes sem índice) | só Functions |
| `labCacheRespostas/{sha256}` | A7: resposta guardada do assistente: órgão, pessoa, resposta, `criado_em`, `expira_em` (TTL de 24 h) | só Functions |
| `labLotes/{id}` | A5: lote de análises enviado ao provedor: órgão, pessoa, provedor, modelo, `lote_id` do provedor, `docs` (id → texto cortado), `pontos`, `situacao` (`preparando`, `enviado`, `colhendo`, `concluido`, `falhou`), datas, custo | só Functions |
| `labConfig/{orgId}.acervo` | `max_mb`, `acesso_padrao`, `lixeira_dias` | só Functions |
| `labConfig/{orgId}.acervo_ia`, `.taxonomia`, `.regras_classificacao` | modelos (leitor, analista), `pontos`, `automatico`; listas de tipos, áreas, assuntos e naturezas; regras de classificação sem IA (6.76) | só Functions |
| `labDocs/{id}.ia`, `.classificacao`, `.ementa`, `.pontos`, `.sem_ia` | situação na fila e passos; resultado da análise com modelo, data e `revisado` quando uma pessoa corrigiu | só Functions |
| `labConfig/{orgId}.vetores` | `ativo` (modelo de busca em uso), `alvo` (modelo em troca), `peso_palavras`, `peso_sentido`, `reordenar` (modelo de texto da reordenação, ou nulo), `limpar` (modelos cujos trechos ainda serão apagados) | só Functions |
| `labDocs/{id}.vetores` | `chave` (provedor::modelo), `trechos`, `dim`, `em` | só Functions |
| `labTrechos/{id}` | trecho do documento (≈700 palavras, 100 de sobreposição): órgão, documento, modelo, páginas, texto e `vetor_{384\|768\|1024\|1536}` | só Functions (sem regra: nunca vai ao navegador) |
| `labFontes/{id}` | regra de fonte interna: módulo, filtros, documentos, `incluir_restrito`, `analisar`, `ativa`, `versao`, quem salvou, `situacao` (registros, documentos, última sincronização, erro), `proxima_em` | só Functions |
| `labDocs/{id}.fonte` | item de fonte interna: regra, módulo, registro, aditivo, documento, número, rótulo, assinaturas; `arquivo.original_path` aponta o arquivo do módulo (nunca uma cópia) | só Functions |
| `labConfig/{orgId}.assistente` | identidade, modelos por papel (principal e até 2 reservas), esforços, esforço padrão, nota mínima do crítico | só Functions |
| `labConversas/{id}` | conversa: órgão, dona (`uid`), título, fixada, anexos (nome, tipo, caminhos), turnos, custo, `status_turno`, `turno_atual`, `projeto`, `texto_busca` (perguntas e respostas sem acento, até 30 mil caracteres, para a busca), `resumo` (A6: texto, `ate_ms`, `turnos`), `lixeira_em`, `leitores` e `compartilhada_com` (seção 6.18), `anexo_mais_antigo` | **a dona** e quem está em `leitores` (regra; membro ativo) |
| `labProjetos/{id}` | projeto: órgão, `dono`, nome, descrição, instruções, `docs` (acervo), `colecoes`, `registros` (módulo, referência, título, link), `membros` | só Functions |
| `labMemoria/{orgId}_{uid}` | memória pessoal: itens (texto, origem `pessoa` ou `assistente`, data, `tipo` `fato` ou `procedimento` quando veio de sugestão); `sugestoes` (A6: até 20, esperando aprovação; B4: `substitui` com o item que trocaria); `historico` (B4: até 50 itens que deixaram de valer, com `ate`, `motivo` `encerrado` ou `substituido` e `substituido_por`) | só Functions |
| `labConfig/{orgId}.memoria` | `orgao` (itens da memória do órgão), `pessoal` (memória pessoal ligada), quem salvou, quando | só Functions |
| `labConfig/{orgId}.conectores` | por conector: `ligado`; `web.provedor`; `url.dominios`; `github.repos`; `mcp.servidores` (id, nome, endereço, ferramentas com `somente_leitura` e `aprovada`); `final` (últimos 4 caracteres da chave, para a tela); quem salvou | só Functions |
| `labChaves/{orgId}__conector_{id}` | chave do conector cifrada (`web`, `datajud`, `github`, `mcp_{servidor}`) | só Functions |
| `labConfig/{orgId}.agente_tela` | formato, cor, tamanho, canto, animação, balão (texto, quando), páginas, imagens (WebP em data URL, até 256 px), quem salvou | só Functions (vai à tela pelo `estado`) |
| `labConfig/{orgId}.acoes` | `itens` (por ação: `ligada`, `automatico`, `pessoas`, `unidades`), quem salvou, quando | só Functions |
| `labConfig/{orgId}.ferramentas` | `restrito` (as ferramentas dos módulos leem registros de sigilo restrito), quem salvou, quando | só Functions |
| `labConfig/{orgId}.perso` | agentes, skills, pipelines e perfis do órgão (só dados: texto e escolhas; nenhum código) | só Functions |
| `labConfig/_plataforma.biblioteca` | agentes, skills e pipelines da biblioteca (sem modelos nem documentos) | só Functions |
| `labConversas/{id}/turnos/{t}` | pergunta, esforço, `perfil`, `pipeline`, `contexto` (módulo, id, rótulo da tela aberta), fontes (as de módulo têm `link` para a tela e `doc_id` vazio), `modo` e `propostas` (ações preparadas: itens com o que muda, a chamada pronta, o desfazer, a situação), situação (`na_fila`, `rodando`, `concluido`, `parado`, `erro`, `interrompido`), plano, resposta, fontes, `conferencia` (B1: `modo`, `frases`, `conferidas`, `problemas` com frase, fontes, motivo e tipo `regra` ou `ia`), custo, tempo, avaliação, `parar`, `pulso` | **a dona** e `leitores` (regra) |
| `labConversas/{id}/turnos/{t}/eventos/{seq}` | trilha: tipo, texto simples, detalhe técnico | **a dona** e `leitores` (regra; a tela ouve ao vivo) |
| Storage `laboratorio/{orgId}/conversas/{id}/anexos/{a}/` | `original` e `texto.txt.gz` dos anexos | só Functions |
| `labAutomacoes/{id}` | ação automática: órgão (`{org}__excluida` quando excluída), nome, finalidade, `ativa`, `gatilho` (`agenda` com dias e hora, `evento` com o tipo de registro, `comando`), `pedido`, `perfil`, `script`, `responsavel` e nome, `disparam`, `modo` (`propor`, `reversiveis`, `tudo` com `justificativa`), `limites` (teto por execução e por mês em R$, máximo de itens), `proxima_em`, `evento_desde`, `vistos`, `gasto` do mês, `falhas` seguidas, `pausada` (motivo, quando), `ultima` | só Functions |
| `labAutomacoes/{id}/execucoes/{e}` | uma execução: quando, gatilho, quem disparou, `simulacao`, `status` (`preparando`, `aguardando_pc`, `rodando`, `concluido`, `aguardando_aprovacao`, `erro`), conversa e turno da responsável, custo, ações (situação de cada uma), erro, script usado | só Functions (a tela recebe pelo `auto_execucoes`) |
| `labScripts/{id}` | script: órgão, nome, descrição, `rascunho` (versão em edição, autor e data), `atual` (versão publicada: tipo `web` ou `pc`, passos, domínios, entradas), `publicada` (número), quem publicou, `excluido` | só Functions |
| `labScripts/{id}/versoes/{n}` | cada versão publicada, com quem escreveu e quem publicou | só Functions |
| `labChaves/{orgId}__google_drive` | Google Drive do órgão (6.49): refresh token cifrado, e-mail da conta, quem conectou e quando, `erro` quando o Google revogou | só Functions |
| `labChaves/plataforma__google_oauth` | cliente OAuth do Google da plataforma (6.49): `client_id` e segredo cifrado | só Functions |
| `labPersoUso/{orgId}` | G3 (6.53): uso agregado de agentes, skills e pipelines do órgão, só números por id (`usos`, `criticas`, somas de nota, completude e fidelidade do crítico, `conf_baixa`, `lacunas`, `util`, `nao_util`); nenhum texto de conversa | só Functions |
| `labPastaMovimentos/{id}` | Organizar com IA (6.55): um arquivo a mover na pasta da rede: órgão, pasta, computador, item, de, para, pedido (`lote`), situação (pendente, feito, erro), caminho final, item novo, desfeito, quem pediu e quando; o histórico sai em 90 dias | só Functions |
| `labPastaEntradas/{id}` | Entrada SIGO (6.50): arquivo enviado pelo acervo esperando o computador da pasta gravá-lo: órgão, pasta, computador, nome, tipo, tamanho, SHA-256, quem enviou e quando; o arquivo fica em `laboratorio/{org}/entradas/{id}` no Storage até ser gravado (no máximo 7 dias) | só Functions |
| `labDriveEstados/{state}` | pedido de conexão ao Google em andamento (6.49): órgão, pessoa, verificador PKCE, endereço de retorno; vale 10 minutos e é apagado ao concluir | só Functions |
| `labChaves/{orgId}__cofre` | cofre de credenciais: por nome, o valor cifrado, os 4 últimos caracteres, quem e quando | só Functions |
| `labConfig/{orgId}.automacao` | `emergencia` (ativa, motivo, quem, quando), `pc_ligado` | só Functions |
| `platformConfig/laboratorio.agir` | `parado`, `motivo`, `irreversiveis_automaticas` | só super-admin |
| `labDispositivos/{id}` | computador pareado: órgão, dona (`uid`), nome, sistema, versão do conector, `token_hash` (SHA-256; o token só existe no computador), `politica` por passo que altera arquivos (`perguntar` ou `sempre`), `ativo`, `ultimo_contato` | só Functions |
| `labDispositivos/{id}/comandos/{c}` | comando: script, versão, passos, domínios, `situacao` (`aguardando`, `na_fila`, `executando`, `concluido`, `falhou`, `cancelado`, `recusado`), `expira_em`, resultado (até 20 mil caracteres), erro, `desfazer` (passos inversos), automação de origem | só Functions |
| `labPareamentos/{hash}` | código de pareamento (hash), órgão, pessoa, `expira_em` (10 minutos, uso único) | só Functions |
| `labTeste/ia_simulada` | só no emulador: liga o provedor simulado dos e2e (sem efeito em produção) | só Functions |
| `labDocs/{id}` | documento do acervo: título, descrição, data, coleções, etiquetas, acesso, arquivo atual, `sha256`, `termos` (busca), `inicio` (trecho), versão, lixeira | só Functions |
| `labDocs/{id}/versoes`, `/historico` | arquivos anteriores; quem fez o quê | só Functions |
| `labColecoes/{id}` | coleções do órgão | só Functions |
| Storage `laboratorio/{orgId}/acervo/{docId}/{arquivo}/` | `original` (gzip sem perda quando compensa), `leitura.pdf`, `texto.json.gz` | só Functions |

Regras puras e testadas em `functions-v2/src/shared/laboratorio.ts` e
`functions-v2/src/shared/labProvedores.ts` (`functions-v2/test/laboratorio.test.js`,
`labProvedores.test.js`, com provedores simulados, sem rede). Servidor da IA em
`functions-v2/src/laboratorio/` (`cofre.ts`, `ia.ts`, `motor.ts`, `provedores.ts`) e
`functions-v2/src/platform/laboratorioIA.ts`. Tela em `src/components/laboratorio/`
(`ConfigIA.jsx`) e `src/components/admin/LaboratorioPanel.jsx` +
`LaboratorioIAPlataforma.jsx`. E2E: `scripts/e2e-laboratorio.mjs` (etapa 1) e
`scripts/e2e-laboratorio-ia.mjs` (etapa 2), `scripts/e2e-laboratorio-acervo.mjs` (etapa 3, com o emulador de Storage)
e `scripts/e2e-laboratorio-acervo-ia.mjs` (etapa 4, com o provedor simulado). Regras da análise em
`functions-v2/src/shared/labAnalise.ts` (`functions-v2/test/labAnalise.test.js`); fila em
`functions-v2/src/laboratorio/analise.ts`; telas em `src/components/laboratorio/AnaliseIA.jsx`. Busca por sentido:
regras em `functions-v2/src/shared/labTrechos.ts` (`functions-v2/test/labTrechos.test.js`), servidor em
`functions-v2/src/laboratorio/vetores.ts`, e2e `scripts/e2e-laboratorio-busca.mjs` (etapa 5). Fontes internas: regras em
`functions-v2/src/shared/labFontes.ts` (`functions-v2/test/labFontes.test.js`), servidor em `functions-v2/src/laboratorio/fontes.ts`,
tela em `src/components/laboratorio/FontesInternas.jsx`, e2e `scripts/e2e-laboratorio-fontes.mjs` (etapa 6). Assistente: regras em
`functions-v2/src/shared/labAssistente.ts` (`functions-v2/test/labAssistente.test.js`), servidor em
`functions-v2/src/laboratorio/assistente.ts`, telas em `src/components/laboratorio/Assistente.jsx` e `ConfigAssistente.jsx`,
e2e `scripts/e2e-laboratorio-assistente.mjs` (etapa 7). Agente na tela: regras em `functions-v2/src/shared/labAgente.ts`
(`functions-v2/test/labAgente.test.js`), telas em `src/components/laboratorio/AgenteNaTela.jsx` (no `Layout.jsx`) e
`ConfigAgente.jsx`, contexto da tela em `src/lib/contextoTela.js`, e2e `scripts/e2e-laboratorio-agente.mjs` (etapa 8). Agentes e skills: regras em
`functions-v2/src/shared/labPerso.ts` (`functions-v2/test/labPerso.test.js`), execução em `functions-v2/src/laboratorio/assistente.ts`,
telas em `src/components/laboratorio/PersoEditor.jsx`, `ConfigPerso.jsx` e `src/components/admin/LaboratorioBiblioteca.jsx`,
e2e `scripts/e2e-laboratorio-perso.mjs` (etapa 9). Ferramentas dos módulos: regras em `functions-v2/src/shared/labFerramentas.ts`
(`functions-v2/test/labFerramentas.test.js`), servidor em `functions-v2/src/laboratorio/ferramentas.ts`, e2e
`scripts/e2e-laboratorio-ferramentas.mjs` (etapa 10). Ações: regras em `functions-v2/src/shared/labAcoes.ts` (`functions-v2/test/labAcoes.test.js`),
servidor em `functions-v2/src/laboratorio/acoes.ts`, telas em `src/components/laboratorio/ConfigAcoes.jsx` e `Propostas.jsx`, e2e
`scripts/e2e-laboratorio-acoes.mjs` (etapa 11). Projetos e memória: regras em `functions-v2/src/shared/labProjetos.ts`
(`functions-v2/test/labProjetos.test.js`), servidor em `functions-v2/src/laboratorio/projetos.ts`, telas em
`src/components/laboratorio/Projetos.jsx`, e2e `scripts/e2e-laboratorio-projetos.mjs` (etapa 12). Conectores e artefatos: regras em
`functions-v2/src/shared/labConectores.ts` e `labArtefatos.ts` (`functions-v2/test/labConectores.test.js`), servidor em
`functions-v2/src/laboratorio/conectores.ts`, telas em `src/components/laboratorio/ConfigConectores.jsx` e `GraficoResposta.jsx`,
e2e `scripts/e2e-laboratorio-conectores.mjs` (etapa 13). Ações automáticas, scripts e Conector de PC: regras em
`functions-v2/src/shared/labAutomacoes.ts` (`functions-v2/test/labAutomacoes.test.js`), servidor em
`functions-v2/src/laboratorio/automacoes.ts` e `conectorPC.ts`, telas em `src/components/laboratorio/Automacao.jsx` e
`ConfigAutomacao.jsx`, programa em `public/laboratorio/conector-pc.mjs` (guia de instalação em `tools/conector-pc/README.md`),
e2e `scripts/e2e-laboratorio-automacoes.mjs` (etapa 14). Operação: regras em `functions-v2/src/shared/labOperacao.ts`
(`functions-v2/test/labOperacao.test.js`), servidor em `functions-v2/src/platform/laboratorioOperacao.ts` e
`functions-v2/src/laboratorio/conversasOperacao.ts`, telas em `src/components/admin/LaboratorioOperacao.jsx` e
`src/components/laboratorio/ConversasExtras.jsx`, e2e `scripts/e2e-laboratorio-operacao.mjs` (etapa 15).

## 5. IA: provedores, chaves, modelos e orçamento (etapa 2)

### 5.1 Provedores

Os 18 do Lexio (`frontend/src/lib/providers.ts`), como são: OpenRouter, Anthropic,
OpenAI, Google AI, DeepSeek, Kimi, Qwen, Groq, NVIDIA, Mistral, xAI, Cohere,
Together, Fireworks, Perplexity, Ollama, ElevenLabs (voz) e fal.ai (vídeo), mais o
**Personalizado** do cofrito (servidor compatível com a API da OpenAI, endereço
próprio). Cadastro em `PROVEDORES` (`shared/labProvedores.ts`): descrição, passos,
link "onde obter a chave", endereço, formato da API e modelos iniciais com preço.
Acrescentar um provedor é uma entrada nova ali.

- Nenhum vem ligado nem é recomendado. Ajuste em relação ao Lexio: o Ollama e o
  Personalizado pedem um endereço **https público**, porque quem chama é o servidor
  do SIGO, não o navegador (o Ollama no computador da pessoa não é alcançado).
- Adaptadores por formato (`laboratorio/ia.ts`): compatível com OpenAI
  (`/chat/completions`; serve também Google, OpenRouter, Ollama e Personalizado) e
  Anthropic (`/messages`). Voz e vídeo, por enquanto, só guardam a chave e os modelos;
  a geração chega com os artefatos.
- **Endereço informado pelo órgão** (NVIDIA NIM, Ollama, Personalizado): só https,
  sem usuário/senha, sem localhost, IP interno ou de metadados; o nome é resolvido de
  novo na hora da chamada e recusado se apontar para IP interno; redirecionamento é
  recusado (proteção contra SSRF).

### 5.2 Chaves (D1, D3)

- Chave **do órgão** (o administrador cadastra; custo na conta do órgão) ou **da
  plataforma** (só o super-admin cadastra). Não há chave pessoal.
- Ao cadastrar, o administrador do órgão marca a **ciência** de que o conteúdo vai ao
  provedor, possivelmente fora do Brasil (LGPD, art. 33); fica gravada com data
  (`ciencia_em`) e na auditoria (`LABORATORIO_CHAVE_SALVA`).
- Cifradas com AES-256-GCM (`laboratorio/cofre.ts`). A chave-mestra vem do secret
  `LAB_CHAVE_MESTRA` (32 bytes em base64, no GitHub; o deploy escreve no `.env` das
  Functions) ou, sem ele, de uma chave gerada uma vez em `labCofre/mestra`. Cada
  registro guarda de qual cofre veio; ligar o secret depois não estraga as chaves
  antigas, e salvar de novo passa a usar o secret. O painel da plataforma avisa
  quando o cofre em uso é o do banco.
- Nunca voltam à tela: só "chave terminada em …abcd", quem e quando. Campo vazio ao
  trocar mantém a atual. Mensagens de erro do provedor passam por `semChave` antes de
  ir à tela ou ao registro de uso.
- **Ordem de uso:** chave do órgão; senão a da plataforma, se o super-admin autorizou
  o órgão **para aquele provedor** e com orçamento; senão o provedor não existe para o órgão.

### 5.3 Teste de conexão

Pela listagem de modelos do provedor (não gasta). Os que não listam (Qwen, Cohere,
Perplexity) fazem uma chamada de 1 token pelo caminho normal: exige modelo no
catálogo e orçamento, e fica no registro de uso. Voz e vídeo sem listagem: a chave é
conferida no primeiro uso.

### 5.4 Catálogos

- **Plataforma:** o super-admin busca os modelos no provedor e marca os liberados,
  com preço. **Órgão:** busca com a chave do órgão e marca os que usa (preço editável;
  modelo sem preço conta como custo zero e a tela avisa); com a chave da plataforma,
  só os modelos que ela liberou, com o preço dela (o servidor filtra).
- Personalizado: modelos cadastrados à mão (id, nome, preços, "é de embedding").
- Preço em US$ por milhão de tokens; o custo em R$ usa o dólar de *Custos e uso*
  (`platformConfig/custos.precos.dolar`, padrão 5,40).
- O **catálogo pessoal** (favoritos e modelo preferido da pessoa) e o **modelo por
  agente** com reservas chegam com o assistente (etapa 7), onde a escolha acontece.

#### 5.4.1 Ordenar, nota e custo-benefício (03/12/2026)

Para escolher o modelo pela relação custo-benefício (ideia das "fit scores" do Lexio), a tabela de *Modelos* (órgão e
plataforma) tem:

- **Ordenar por coluna:** clique no título (Modelo, Usa, Contexto, Entrada, Saída, Cache, Nota, Custo-benefício); de
  novo inverte. Nota, custo-benefício e contexto começam do maior; os demais, do menor. Vazio fica sempre no fim.
- **Comparar para:** uso geral (média ponderada: raciocínio e redação 30% cada, extração e síntese 20% cada), extração e
  triagem, síntese e revisão, raciocínio jurídico ou redação de peças. Muda a coluna Nota e o custo-benefício.
- **Nota (1 a 10)**, com a origem escrita embaixo:
  - *ajustada*: a que o órgão (ou a plataforma) gravou em **Ajustar** (só em modelo marcado; grava ao salvar o
    catálogo; *Voltar à estimada* apaga). Vale no lugar das outras.
  - *medida*: média das rodadas concluídas da aba **Avaliação** (A8, seção 6.10) com o modelo como redator; vale para
    uso geral e redação. Cada rodada nova grava o redator usado (`redator_efetivo`); rodadas antigas contam só quando
    tinham outro redator escolhido para comparar. Lê as 30 rodadas mais recentes.
  - *estimada*: regras do SIGO sobre o nome e o que o provedor informa: nível (rápido, equilibrado, premium, como o
    `inferTier` do Lexio), tamanho no nome (ex.: 4B tem teto 4 ou 5), contexto (200 mil ou mais ajuda na síntese; menos
    de 16 mil atrapalha), modelo de raciocínio e saída estruturada (do OpenRouter, `supported_parameters`). É ponto de
    partida, não ranking oficial (D2: o SIGO não recomenda modelo).
  - Modelo que não gera texto (embedding, só imagem, voz) fica sem nota.
- **Custo-benefício (0 a 10):** nota ao quadrado dividida pelo custo típico (3 partes do preço de entrada para 1 de
  saída, porque o assistente lê mais do que escreve), em escala logarítmica entre os modelos da lista (os que passam no
  filtro): 10 é a melhor relação. A nota ao quadrado evita que um modelo fraco e quase de graça fique no topo. Sem preço,
  fica vazio; de graça conta como US$ 0,01 e aparece "grátis".

Código: `shared/labNotasModelos.ts` (estimada, limpeza da ajustada, medida, custo-benefício); `notas` e `recursos` no
`Modelo` (`shared/labProvedores.ts`); `notas_estimadas` e `medidas` vão à tela em `obter` e `buscar_modelos` e não são
gravadas. **Limites:** a estimada não conhece a qualidade real de um modelo novo pelo nome; meça na Avaliação ou ajuste.
Com a chave da plataforma, o órgão vê a nota que a plataforma ajustou e não ajusta a sua.

#### 5.4.2 Escolha de modelo com as informações do catálogo e o tipo indicado (04/12/2026)

Em todo lugar onde se escolhe um modelo, o campo mostra o modelo escolhido com a nota, o preço (entrada / saída) e o
contexto, e abre a **mesma tabela da aba Modelos** (mesmo componente, `TabelaModelos.jsx`): provedor, Usa, Contexto,
Entrada, Saída, Cache, Nota (com a origem) e Custo-benefício, ordenável por coluna, com filtro e "Comparar para". A
escolha é por clique na linha ou no círculo; o botão de baixo deixa sem modelo (o texto do vazio de cada campo);
Cancelar não muda nada. Nada é gravado até **Salvar** na tela de origem.

Cada ponto também diz o **tipo de modelo indicado** para a tarefa, nunca um nome (D2 continua: o SIGO não recomenda
modelo). Os modelos do catálogo que são do tipo ganham a marca verde "tipo indicado"; "Só os do tipo indicado" filtra; o
campo avisa "Não é do tipo indicado" quando a escolha foge dele, mas qualquer modelo do catálogo pode ser escolhido.

| Ponto de escolha | Tipo indicado | Por quê |
|---|---|---|
| Assistente › Orquestrador | Equilibrado | planeja e decide cada passo, chamado várias vezes por pergunta |
| Assistente › Redator | Boa redação | escreve a resposta final com as citações |
| Assistente › Redator de pedidos simples | Rápido e barato | pedidos simples; rapidez e preço valem mais |
| Assistente › Pesquisador do acervo | Rápido e barato + Contexto longo | lê e resume páginas longas muitas vezes |
| Assistente › Crítico | Raciocínio forte | confere fidelidade às fontes e aponta lacunas |
| Agentes e skills › agente (principal e reservas) | deduzido do texto do agente | ver abaixo |
| IA do acervo › Leitor de imagens | Lê imagem (visão) | transcreve imagem e PDF digitalizado |
| IA do acervo › Analista | Rápido e barato | classifica e faz a ementa de cada documento, em volume |
| Busca por sentido › Modelo de busca | Vetores (embedding) | só serve embedding |
| Busca por sentido › Reordenar | Rápido e barato | roda a cada busca |
| Avaliação › Redator (para comparar) | Boa redação | o A/B compara redatores |

Critérios (sobre a nota ajustada, senão a estimada, e os dados do catálogo): **Raciocínio forte** = nota de raciocínio
jurídico 8 ou mais; **Boa redação** = nota de redação 7 ou mais; **Equilibrado** = nota geral 6,5 ou mais e nível
estimado não premium; **Rápido e barato** = nota de extração 7 ou mais e nível estimado rápido ou custo típico até
US$ 0,50 por milhão; **Contexto longo** = janela de 128 mil tokens ou mais; **Lê imagem** = capacidade "Imagem";
**Vetores** = capacidade "Embedding". Com dois tipos, o modelo precisa atender aos dois. A lista abre comparando pela
nota do primeiro tipo (ex.: Crítico compara por raciocínio jurídico), em ordem de nota.

**Agente:** o tipo sai do nome, da descrição e das instruções do agente, pelo tipo com mais pistas: visão (imagem,
digitalizado, OCR), raciocínio forte (fundamentar, tese, jurisprudência, analisar, precedente), boa redação (redigir,
minuta, peça, ofício, parecer), contexto longo (resumir, sintetizar, compilar, íntegra) ou rápido e barato (extrair,
classificar, triagem, conferir, planilha). Sem pista, equilibrado. Mudar o texto do agente muda a indicação na hora.
Pipelines não escolhem modelo: cada passo usa os modelos do agente do passo.

A análise preliminar das consultas e o engenheiro de prompts não têm escolha própria: usam os modelos do assistente
(orquestrador, pesquisador e redator), que já mostram o tipo indicado.

Código: `src/lib/labModelos.js` (nota, custo-benefício, `linhasDeModelos`, `TIPOS_MODELO`, `TAREFAS`,
`tarefaDoAgente`; teste em `labModelos.test.js`), `TabelaModelos.jsx` (tabela do catálogo, usada também na escolha) e
`EscolhaModelo.jsx` (`SeletorModelo`, `TipoIndicado`). No servidor, `modelosParaEscolha` (motor.ts) manda às telas de
configuração o catálogo do órgão com `notas_estimadas`, `nivel_estimado` e `nota_medida` (das 30 rodadas recentes da
Avaliação, `medidasDoOrgao`); a execução segue com `modelosDoOrgao`, sem essas leituras. **Limites:** o tipo indicado
usa a nota estimada quando o órgão não ajustou nem mediu, e a dedução do agente é por palavras; ajuste a nota na aba
Modelos se a marca verde não corresponder ao que o órgão conhece do modelo.

### 5.5 Orçamento obrigatório (D1) e uso

- Toda chamada passa por `executarIA` (`laboratorio/motor.ts`), que confere: módulo
  ligado e plataforma permitindo (chave geral, autorização, sem pausa, órgão não
  suspenso), chave, modelo no catálogo e orçamento. Sem orçamento, recusa.
- Chave do órgão: orçamento mensal do órgão (obrigatório) e, opcionais, limites por
  pessoa no mês e no dia. Chave da plataforma: o orçamento que o super-admin deu ao
  órgão (o órgão vê, não altera); os limites por pessoa do órgão valem também.
- Ao chegar a 50%, 80% e 100%, aviso no sino e por e-mail a quem tem "Configurar o
  Laboratório" (uma vez por nível no mês). Aos 100%, novas chamadas são recusadas.
- Mês e dia contados no horário de Brasília.
- ponytail: a conferência é antes da chamada, sem trava; chamadas simultâneas podem
  passar do limite pelo valor das que estavam em curso.
- **Uso:** aba com o mês escolhido, totais por pessoa, modelo, provedor e
  finalidade, chamadas com erro e planilha CSV.
- O orçamento separado por finalidade (acervo, assistente, automações) entra quando
  essas partes existirem.

### 5.6 Autorização da chave da plataforma (D1)

*Administração da plataforma › Laboratório › IA da plataforma › Órgãos que usam a
chave da plataforma:* órgão, provedores, orçamento mensal em R$ e motivo
(obrigatórios), com quem e quando; revogar vale na hora. Auditoria:
`PLATFORM_LABORATORIO_AUTORIZADO` e `PLATFORM_LABORATORIO_REVOGADO`.

### 5.7 Cache de prompt (aprimoramento A1)

Os provedores cobram menos pela parte do pedido que repete a de um pedido recente (o "cache de prompt"). O Laboratório
põe sempre as instruções primeiro e a pergunta, os trechos e o estado por último, então o começo se repete entre os
passos do orquestrador e entre as perguntas da mesma conversa.

- **Anthropic:** as instruções (`system`) vão como bloco com `cache_control` (`sistemaComCache` em `laboratorio/ia.ts`).
  Abaixo do mínimo do modelo (cerca de 1.024 tokens) o provedor ignora a marca. A resposta informa os tokens lidos do
  cache (`cache_read_input_tokens`) e os gravados (`cache_creation_input_tokens`).
- **OpenAI, Google e compatíveis:** o cache é automático; a resposta informa `prompt_tokens_details.cached_tokens`, que o
  adaptador tira de `prompt_tokens`.
- **Preço:** cada modelo do catálogo pode ter o preço da entrada em cache (coluna *Cache* em *Modelos*; o OpenRouter já
  traz). Sem preço, vale 10% da entrada na Anthropic (gravação a 125%) e 50% nos outros, o menor desconto publicado
  (`fatoresCache` em `shared/labProvedores.ts`). O custo da chamada soma entrada, saída, leitura e gravação.
- **Registro:** cada linha de `labUso` com cache guarda `tokens_cache_leitura`, `tokens_cache_escrita` e `economia_brl`
  (quanto a chamada custaria com toda a entrada a preço cheio, menos o custo real). A aba *Uso* mostra os tokens
  reaproveitados e a economia do mês, e a planilha leva as duas colunas.

A ordem das instruções do redator e do orquestrador (fixo primeiro, o que é do turno por último) está na seção 6.80.

**Limites conhecidos:** o estado do orquestrador muda a cada passo, então só as instruções entram no cache dele; a
Anthropic guarda o cache por 5 minutos (perguntas espaçadas pagam a gravação de novo); a economia é estimada pelos
preços do catálogo.

### 5.8 Modo JSON (aprimoramento A2)

O orquestrador, o crítico e a análise do acervo respondem com um objeto JSON. Nessas chamadas o Laboratório pede ao
provedor a saída JSON garantida (`response_format: {type: "json_object"}`) quando o formato é OpenAI ou compatível
(OpenAI, Google, OpenRouter, DeepSeek e outros). Se o servidor recusar o pedido com erro 400, a chamada é repetida sem o
modo JSON e aquele modelo passa a ir sem ele até a instância reiniciar. A Anthropic segue só pelas instruções, que já
pedem JSON.

**Limites conhecidos:** o modo JSON garante um JSON válido, não o formato de cada ação (a leitura `lerAcao` continua
conferindo); o orquestrador ainda não usa a chamada nativa de ferramentas dos provedores (entra com a resposta ao vivo,
A3).

### 5.9 Resposta ao vivo (aprimoramento A3)

O texto do redator aparece na conversa (e no Agente na tela) enquanto o modelo escreve, com o aviso *Escrevendo…*.

- **Servidor:** a chamada do redator pede a resposta em eventos (`stream: true`; nos compatíveis com OpenAI também
  `stream_options.include_usage`, para o uso vir no fim). `lerEventos` (`laboratorio/ia.ts`) junta os pedaços e devolve
  no mesmo formato da resposta inteira, então cache, custo, registro de uso e modelos reserva seguem iguais. Um erro no
  meio do fluxo vira `ErroIA` (temporário quando o provedor está sobrecarregado).
- **Gravação:** o texto acumulado vai ao campo `parcial` do turno no máximo a cada 0,8 s; ao fechar o turno, `parcial` é
  apagado e fica a resposta final. A regra do Firestore é a mesma (só a dona lê o turno; só as Functions gravam).
- **Quem não transmite:** provedor que devolve a resposta inteira funciona como antes, sem o texto ao vivo. Compatível
  que recusa com 400 recebe o pedido de novo sem eventos e sem modo JSON, e o modelo fica lembrado.

**Limites conhecidos (A3):** só o redator transmite (orquestrador, crítico e agentes esperam a resposta inteira); se o crítico
pedir reescrita, a segunda versão aparece inteira no fim; um modelo reserva recomeça o texto do zero; o simulador do
emulador transmite em pedaços para os testes.

### 5.10 Análise em lote (aprimoramento A5)

As APIs de lote da Anthropic (Message Batches) e da OpenAI (Batch API) respondem em até 24 horas pela metade do preço.
Com *Análise em lote* ligada em *IA do acervo* (`acervo_ia.lote`, auditado em `LABORATORIO_ACERVO_IA`):

- **O que vai em lote:** só o passo de **análise** (classificação, ementa e pontos) dos documentos postos na fila em massa:
  análise automática ao enviar, fontes internas e *Analisar* por coleção, pendentes ou todos. O botão *Analisar* de um
  documento segue na hora. Leitura de imagens e vetores da busca por sentido não esperam o lote.
- **Quem aceita:** analista da Anthropic ou da OpenAI no endereço do cadastro (`aceitaLote`). Outro provedor, ou endereço
  personalizado, segue pela chamada comum, sem aviso.
- **Caminho:** o documento fica *Na análise em lote (até 24 h)* (`ia.situacao = em_lote`). A cada rodada da rotina de 5
  minutos (e quando a tela processa a fila do órgão), `rodarLotes` (`laboratorio/analise.ts`) agrupa os que esperam por
  órgão, pessoa e modelo, até 100 por lote, trava-os numa transação e envia (`enviarLoteIA`, que confere módulo,
  catálogo e orçamento). Depois consulta os lotes enviados; quando o provedor termina, aplica cada análise (o revisado por
  pessoa fica), registra o uso com `lote: true`, custo pela metade e a economia em `economia_brl`, e marca o documento
  como analisado.
- **Falhas:** sem orçamento ou erro passageiro no envio, os documentos esperam a próxima rodada (o motivo aparece no
  selo). Lote recusado, falho ou com mais de 30 horas: os documentos voltam à fila comum. Pedido do lote sem resposta:
  o documento fica com erro. Analista trocado antes do envio: o documento volta à fila.

**Limites conhecidos (A5):** o orçamento é conferido no envio e o custo entra quando o lote é colhido (pode passar do
limite pelo valor do lote); um lote interrompido no meio da colheita volta a *enviado* e pode registrar de novo o uso de
parte dos documentos; documento que volta à fila comum refaz a leitura de imagem; automações, assistente e reindexação
da busca por sentido não usam lote; Google e os demais compatíveis ainda não.

## 6. Acervo (etapas 3 e 4)

### 6.1 Envio
- *Enviar documentos* (quem tem "Enviar ao acervo" ou "Curar o acervo"): um ou vários arquivos,
  com título (quando é um só), descrição, data do documento, etiquetas, coleções e quem vê.
- Tipos: PDF, DOCX, DOC, ODT, RTF, TXT, MD, HTML, CSV, XLSX, XLS, ODS, PPTX, PNG, JPEG, WEBP,
  TIFF, HEIC e ZIP. Até 50 MB por arquivo (o órgão pode baixar o limite). O conteúdo tem de
  conferir com o tipo (`conteudoConfere`); arquivo grande vai em partes de 4 MB, como no PE.
- **ZIP:** vira um documento por arquivo aceito (até 200), cada um com o nome do arquivo
  como título; o que não é aceito volta na lista de não enviados, com o motivo. ZIP dentro
  de ZIP não abre. O ZIP passa pelas mesmas travas contra "bomba de descompressão" do PE.
- **Duplicado:** mesmo SHA-256 já no órgão (inclusive na lixeira) não é gravado; a tela
  mostra qual é e oferece *Enviar mesmo assim*.

### 6.2 O que se guarda de cada arquivo
- **Original** intacto, com SHA-256 (gzip sem perda quando economiza 5%).
- **Versão de leitura** em PDF para o visor: a mesma conversão do Processo Eletrônico
  (PDF otimizado, Word, LibreOffice, xlsx, TXT, PNG, JPEG); WEBP, TIFF e HEIC viram JPEG
  antes (HEIC depende do suporte da biblioteca de imagens; se falhar, fica só o original);
  XLS, ODS, PPTX, HTML, RTF, MD e CSV viram PDF do texto extraído. PDF usa o próprio original.
- **Texto estruturado (JSON v2):** páginas com blocos de título, parágrafo e tabela. PDF:
  uma página por página (até 1.000); planilhas: uma página por aba (até 50 abas, 5.000
  linhas); apresentação: uma por slide. Markdown e texto simples saem dele na hora, em leitura contínua (seção 6.56).
- **Imagem e PDF digitalizado** só ganham texto se o órgão escolheu um *leitor de imagens*
  (seção 6.7; D2, sem OCR padrão). Sem ele, ficam sem texto e o documento mostra o aviso.
  Exceção: com o serviço de OCR do projeto no ar ([SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)), o PDF
  digitalizado enviado ao acervo ganha o texto do OCRmyPDF (português, sem IA, no próprio projeto), a versão de
  leitura passa a ser o PDF com texto e o documento mostra "Texto lido por OCR no servidor, sem IA: pode ter erros
  de leitura." Imagem solta continua dependendo do leitor de imagens.

### 6.3 Busca e lista
- Palavras (sem acento e sem palavras vazias) do título, descrição, etiquetas, nome do
  arquivo e texto inteiro ficam em `termos` (até 3.000 palavras distintas por documento).
  A consulta usa a palavra mais longa no banco e confere as outras na memória; mostra um
  trecho em volta da palavra quando ela está no começo do texto.
- Filtros: coleção, tipo, etiqueta, data do documento (de/até); ordem por envio, data ou título.
- Paginação (6.56): 20, 50, 100 ou 200 por página (padrão 50, guardado no navegador). A busca lê até 20.000
  candidatos em lotes de 1.000; acima disso a tela avisa para refinar. A busca por sentido pagina igual.

### 6.4 Documento aberto
Visor (o mesmo do PE), texto extraído em Markdown, texto simples ou JSON, dados, versões
anteriores e histórico. Baixar original, PDF de leitura, JSON, Markdown ou texto.
*Nova versão* (quem enviou ou quem cura): o arquivo anterior vai para `versoes` e
continua baixável; a busca passa a usar o texto novo.

### 6.5 Acesso por documento
`orgao` (todo o órgão, padrão), `pessoas` (lista escolhida) ou `restrito` (só quem enviou e
quem cura). Quem cura e quem enviou sempre veem. A conferência é no servidor em toda ação:
documento fora do acesso some da lista e responde "não encontrado" pelo endereço.
O sigilo no sentido da D4 é a marcação expressa **Não enviar à IA** (`sem_ia`), no envio ou
em *Editar dados*: o documento nunca entra na fila, nem em lote, nem com "analisar sozinho".

### 6.6 Lixeira e configuração
- *Excluir* manda à lixeira (some das buscas). Quem cura restaura ou apaga de vez (apaga
  arquivos, versões e histórico; fica `LABORATORIO_ACERVO_EXCLUIDO_DE_VEZ` na auditoria).
- Passado o prazo (30 dias, configurável de 1 a 365), o documento é apagado quando alguém
  que cura abre a lixeira (limpeza preguiçosa, até 50 por vez; não há rotina agendada).
- Excluir uma coleção não apaga documentos: só os tira dela.
- Configuração (*Configurar o Laboratório*): tamanho máximo, acesso padrão (órgão ou
  restrito) e dias na lixeira; auditada como `LABORATORIO_ACERVO_CONFIG`.

### 6.7 IA no acervo (etapa 4)
**Configuração** (Painel Administrativo › Acervo › *IA do acervo*, quem tem
*Configurar o Laboratório*; auditada como `LABORATORIO_ACERVO_IA`):
- *Leitor de imagens* e *Analista*: modelos do catálogo do órgão (próprios ou da plataforma,
  quando autorizada). Sem modelo, o passo não acontece; o servidor recusa modelo fora do catálogo.
- *Pontos relevantes* (pessoas e cargos, citações, pontos tratados): desligado por padrão,
  porque traz dados pessoais.
- *Analisar sozinho o que for enviado*: desligado por padrão. Ligado, todo envio e nova versão
  (menos os marcados "Não enviar à IA") vão à fila, com o custo em nome de quem enviou.
- *Taxonomia*: tipos de documento, áreas, assuntos e naturezas, um por linha; começa com uma
  lista própria do Ministério Público. A IA e a revisão só aceitam valores destas listas.

**O que a IA faz em cada documento** (`processarDoc`):
1. *Leitura*: imagem (PNG, JPEG, WEBP, TIFF, HEIC) ou PDF com menos de 40 caracteres por página.
   A imagem vai reduzida (até 2.000 px, JPEG); do PDF digitalizado vai a maior imagem JPEG de cada
   página (até 100 páginas). O texto lido vira o texto estruturado do documento e entra na busca.
2. *Análise*: classificação, ementa (tipo, número, data, autor, destinatário, assunto, síntese,
   fundamentação, conclusão, palavras-chave) e, se ligados, pontos relevantes. Documento longo
   vai cortado no tamanho que cabe no modelo, e a tela diz que só o começo foi lido.
3. Cada chamada passa por `executarIA` (finalidades `acervo_leitura` e `acervo_analise`): orçamento,
   uso e pausa valem. Falha passageira volta à fila (até 3 tentativas); depois, situação *Erro*.

**Fila**: quem pede (tela) põe na fila; a tela roda `processar_fila` enquanto está aberta e a
rotina `laboratorioFilaAcervo` cuida do resto a cada 5 minutos. Um documento é pego por vez
(transação), e o que ficar 15 minutos em "processando" volta à fila.

**Quem faz o quê**:
| Ação | Quem |
|---|---|
| Ver a análise | quem vê o documento |
| *Analisar agora* de um documento (com estimativa antes) | quem enviou ou quem cura |
| *Analisar com IA* em lote (ainda não analisados, uma coleção ou todo o acervo), com estimativa e confirmação | quem cura |
| Rodar a fila | quem envia ou cura |
| *Revisar* classificação e ementa | quem cura; o revisado fica com nome e data e a IA não muda mais aquela parte |

**Lista e filtros**: a coluna Tipo mostra o tipo classificado e a situação na IA; o assunto da
ementa aparece sob o título. *Mais filtros* tem tipo, área, assunto, natureza e situação na IA.

**Limites conhecidos**: PDF digitalizado com imagens que não são JPEG (por exemplo, CCITT ou
JBIG2) não é lido; documento maior que o contexto do modelo é analisado só no começo; a
estimativa usa o tamanho do texto e o preço do catálogo (o valor real fica em *Uso*).

### 6.8 Busca por sentido (etapa 5)
**Configuração** (Painel Administrativo › Acervo › *IA do acervo* › *Busca por sentido*,
quem tem *Configurar o Laboratório*; auditada como `LABORATORIO_ACERVO_BUSCA`):
- *Modelo de busca*: um modelo de vetores (embedding) do catálogo do órgão, no formato OpenAI
  ou Ollama (que têm `/embeddings`), ou, quando o serviço de IA local está no ar, o
  *multilingual-e5-small (IA local do SIGO)*: sem custo e sem mandar texto a provedor
  ([SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)). Sem modelo, a busca é só por palavras.
  **Padrão desde 07/12/2026**: com o serviço de IA local no ar, a rotina `laboratorioFilaAcervo`
  (`ligarBuscaLocalPadrao` em `laboratorio/vetores.ts`) liga esse modelo em todo órgão com o
  Laboratório ligado que ainda não tem modelo de busca, e põe na fila (só vetores) os documentos
  com texto. Vale uma vez por órgão (`labConfig.vetores_padrao_local`): depois, o que o órgão
  escolher, inclusive nenhum modelo, fica. Órgão que já tinha modelo não muda. Teste:
  `scripts/e2e-busca-padrao.mjs`.
- *Peso das palavras* e *Peso do sentido* (0 a 10): quanto cada lado conta na ordem final.
- Antes de salvar, a tela mostra quantos documentos receberão vetores e o custo estimado; só
  salva com *Confirmar e salvar*. Os documentos entram na fila (só o passo de vetores).
- *Reordenar os primeiros resultados* (aprimoramento A4): um modelo de texto do catálogo, ou *Não reordenar* (padrão).
  O servidor recusa modelo fora do catálogo.

**Como o documento vira vetores**: o texto estruturado é cortado em trechos de cerca de 700
palavras, com 100 de sobreposição, de preferência no fim de um parágrafo (até 2.000 trechos por
documento). Cada trecho, com o título, vai ao modelo em lotes de 64 (finalidade `acervo_vetores`).
Modelos com dimensão aceita pelo índice (384, 768, 1024, 1536) são guardados como vêm; modelos que
podem ser cortados (por exemplo, `text-embedding-3`, `gemini-embedding`, `nomic-embed-text-v1.5`) são cortados e normalizados;
outro tamanho é recusado com aviso. Documento marcado *Não enviar à IA* não recebe vetores, e os
que já tinha são apagados. Nova versão apaga os trechos e refaz pela fila.

**Como a busca funciona** (`buscar`, quando há modelo ativo e palavras digitadas; a lixeira segue só
por palavras): a consulta vira um vetor (finalidade `acervo_busca`), o índice vetorial do Firestore
devolve os 60 trechos mais próximos do órgão e do modelo, e corta os sem relação (distância de
cosseno ≥ 0,95 ou muito atrás do melhor). Cada documento achado é conferido de novo: órgão, lixeira,
acesso por documento e filtros. A lista por palavras e a por sentido se juntam por *Reciprocal Rank
Fusion* com os pesos do órgão; ficam os 50 primeiros. A tela mostra "Por relevância: palavras e
sentido", o trecho que casou (com páginas) e se o documento foi achado por palavras, por sentido ou
pelos dois. Sem orçamento, chave ou com o provedor fora, a busca cai para só palavras e avisa.

**Reordenação** (aprimoramento A4, quando o órgão escolheu um modelo): depois da fusão, os 20 primeiros resultados
(título, assunto e o trecho que casou) vão ao modelo de texto, cada um dentro de `<resultado n="N">`, com a instrução de
ignorar ordens que estejam dentro dos resultados. O modelo devolve uma nota de 0 a 10 por resultado (modo JSON,
finalidade `acervo_reordenar`, no máximo 800 tokens de saída) e a lista é reposta pela nota; empate mantém a ordem da
fusão e o que ficou sem nota vai ao fim. Vale para a busca da tela e para as fontes do assistente. Sem orçamento, sem
chave, provedor fora ou resposta ilegível, a ordem da fusão fica e a busca avisa. A resposta traz `reordenado`.

**Troca de modelo sem parar a busca**: o novo modelo vira *alvo* e os documentos são refeitos pela
fila; a busca segue no modelo *ativo* até nenhum documento ter só vetores do antigo. Aí o alvo vira
ativo e a rotina apaga os trechos antigos aos poucos. Tirar o modelo apaga a marcação dos
documentos e os trechos vão para a mesma limpeza.

**Limites conhecidos**: o corte de distância é fixo (não calibrado por modelo; o modelo da IA local usa a escala
`escalaDistancia`, 0,2, porque as distâncias dele são mais juntas); a busca por sentido
olha os 60 trechos mais próximos, então em acervos grandes um documento pouco parecido pode ficar
de fora; o filtro do índice é por órgão e modelo, e os demais filtros são conferidos depois. A reordenação só olha os
20 primeiros e custa uma chamada por busca; o próprio modelo de texto faz o papel do reordenador (não há modelo
dedicado de *rerank*).

### 6.9 Fontes internas (etapa 6)
**Regras** (Painel Administrativo › Acervo › *Fontes internas*, quem tem *Configurar o Laboratório*;
auditadas como `LABORATORIO_FONTE_SALVA` e `LABORATORIO_FONTE_EXCLUIDA`). Cada regra é de um módulo:

| Módulo | Filtros | O que entra |
|---|---|---|
| Processo Eletrônico (precisa estar ativo) | situação (em tramitação, arquivado), tipo de processo, unidade onde está, período de autuação | capa (número, tipo, rito, assunto, descrição, situação, unidade, partes por nome e polo, campos) e, por escolha, todos os documentos juntados ou só alguns tipos (Parecer, Decisão...) |
| Consultas | fase do quadro, matéria, período de entrada | capa (os campos do Panorama) e documentos aprovados e/ou anexos |
| Expedientes | fase do quadro, período | idem |
| Parcerias | fase do quadro, tipo de parceria, período | idem, inclusive documentos dos aditivos |

Minuta, documento desentranhado e processo excluído nunca entram. **Sigilo (D4):** processo com sigilo
restrito e consulta com restrição de acesso (ou anonimizada) ficam fora, salvo com a marcação expressa
*Incluir... com sigilo*. *Classificar e fazer a ementa com a IA* é opcional (com custo); os vetores da busca
por sentido vêm sempre que há modelo de busca. Antes de salvar, a tela mostra a **prévia**: quantos registros e
documentos entram, quantos ficam fora pelo sigilo e o custo estimado (documentos contados numa amostra de até
100 registros; tamanho médio suposto; o real fica em *Uso*). Quem salva a regra paga a IA pelo orçamento.

**Vínculo, não cópia (D7):** o acervo guarda só o texto estruturado, a análise e os trechos, com a referência
`fonte` ao registro. O arquivo continua no módulo: *Original* baixa o arquivo do módulo (quando há), e
*Abrir em...* leva ao registro. Itens de fonte não se editam, não ganham nova versão e não vão à lixeira:
mudam no módulo, e a regra decide o que entra.

**Acesso ao vivo:** a cada lista, busca (por palavras e por sentido) e abertura, `fontesVisiveis` confere no
módulo: a regra existe e está ligada; PE ativo, processo do órgão e não excluído, a pessoa lê os autos
(`podeVer` do PE: admin, posse, lotação; sigilo restrito só para as unidades por onde passou) e o documento segue
juntado e não desentranhado; Consultas, Expedientes e Parcerias: registro e documento ainda existem no órgão
(como no módulo, todo membro vê). Sigilo que mudou no módulo vale na hora. **Quem cura o acervo não passa por
cima disso.**

**Sincronização:** sem gatilhos no SIGO, a rotina `laboratorioFilaAcervo` sincroniza cada regra de hora em hora
(e na hora em que a regra é salva ou com *Sincronizar*). Só refaz o que mudou: assinatura do registro
(`updated_at`, resumo dos documentos, situação, sigilo) e de cada documento; os documentos de Consultas,
Expedientes e Parcerias são conferidos uma vez por dia, porque não mudam o `updated_at` do registro. O que saiu
da regra sai do acervo (com trechos). Regra desligada ou excluída tira todos os seus itens.

**Limites conhecidos:** cada sincronização lê todos os registros do módulo no órgão (servir a milhares de
registros pede leitura incremental); um documento que entra por duas regras aparece duas vezes; o filtro
por tipo de Consultas e Parcerias compara o texto (sem acento e caixa); os campos do processo entram pelo
identificador do campo, não pelo rótulo; o julgador do colegiado e a equipe da disputa, que leem os autos por
outro caminho no PE, não veem esses itens no acervo.

### 6.10 Assistente (etapa 7)
**Quem usa:** quem tem *Usar o assistente* (`laboratorio_usar`), com o Laboratório e o Assistente ligados. Cada conversa é
só da pessoa que a abriu: ninguém mais lê (nem o administrador), e a regra do Firestore só deixa a dona ler, enquanto
for membro ativo. **Quem configura:** *Configurar o Laboratório*, em Painel Administrativo › *Assistente*
(auditado como `LABORATORIO_ASSISTENTE_SALVO`):

- **Identidade:** nome (até 40), descrição, saudação, até 6 sugestões de perguntas, tom (formal, cordial, direto),
  instruções gerais e limites de escopo. "Quem é você?" (e variações) é respondida pela identidade, **sem IA**.
- **Modelos por papel**, do catálogo do órgão, cada um com principal e até duas reservas: *orquestrador* e *redator*
  (obrigatórios: sem eles a tela avisa e não envia), *pesquisador do acervo* (resume páginas longas; sem ele, o texto
  vai cortado ao redator), *redator de pedidos simples* (A7, opcional: liga o roteador) e *crítico* (sem ele, usa os do
  orquestrador).
- **Esforço** (Rápido, Médio, Profundo, Pesquisa profunda): passos do orquestrador, teto em reais da pesquisa, fontes por
  busca, tamanho da resposta e crítico ligado. Padrão: 2/4/6/10 passos, R$ 0,50/1,50/4/10, crítico só nos dois últimos.
  Nota mínima do crítico (padrão 7).
- **Reaproveitar a resposta de um pedido repetido** (A7, desligado por padrão): ver *Cache de respostas* abaixo.

**Como um turno roda.** *Enviar* grava o turno na fila e a tela chama *rodar* em seguida (até 9 minutos no servidor).
Fechar a aba não para o turno; se nem *rodar* chegou, a rotina `laboratorioFilaAcervo` roda o turno parado na fila há
mais de 90 s, e fecha como *interrompido* o que ficou "rodando" sem pulso por 10 minutos. Uma resposta por vez em cada
conversa. *Parar* grava o pedido, que o laço confere a cada passo.

1. **Orquestrador**: a cada passo devolve uma ação em JSON (`plano`, `buscar_acervo`, `ler` uma fonte, `finalizar`). O
   plano aparece na trilha e vai sendo marcado. Ação repetida, JSON inválido duas vezes, teto de custo ou tempo
   acabando encerram a pesquisa e seguem para a redação (a redação final sempre acontece).
2. **Busca**: a mesma busca híbrida da tela do acervo, **com o acesso de quem pergunta** (`leitorDoAcervo`: acesso por
   documento, fontes internas conferidas ao vivo no módulo). O que a pessoa não vê no acervo não entra. Desde a rodada 7
   (6.51), até 3 consultas por passo e filtros da taxonomia do órgão.
3. **Leitura**: páginas em volta do trecho achado; acima de 4.000 caracteres, o pesquisador resume.
4. **Redator**: escreve em Markdown com citações `[N]` e marca "(sem fonte)" o que não veio das fontes. Anexos de
   texto vão inteiros (até 15.000 caracteres cada); imagens PNG/JPEG vão ao redator só se o catálogo indicar leitura de
   imagem no modelo dele (senão a trilha avisa).
5. **Crítico** (conforme o esforço): nota de 0 a 10; abaixo da mínima, o redator reescreve uma vez com as observações.

**Roteador de modelos (aprimoramento A7):** com *redator de pedidos simples* escolhido, o orquestrador, ao finalizar,
marca o pedido como `simples` (definição, dado pontual, pedido de uma parte) ou `complexa` (na dúvida, complexa). O
simples vai a esse modelo (finalidade `assistente:simples`), com o redator principal como reserva; o complexo vai ao
redator principal. Se o crítico reprovar, a reescrita é sempre do redator principal. A trilha mostra a escolha. Sem o
modelo, nada muda (o orquestrador nem classifica).

**Cache de respostas (aprimoramento A7):** ligado, a resposta fica guardada 24 horas em `labCacheRespostas` (chave
SHA-256 de órgão, pessoa, instruções do redator com memória e skills, histórico, pedido, fontes com o texto lido no turno,
esforço, modelos e nota mínima). A mesma pessoa, com tudo igual, recebe a resposta guardada: a pesquisa roda de novo
(com o acesso de agora), o redator e o crítico não. A trilha avisa e diz como obter outra versão (mudar o pedido ou o
esforço). Nunca entre pessoas; imagens anexadas e ações automáticas ficam fora. O TTL do Firestore apaga o vencido.

**Avaliação do assistente (aprimoramento A8):** Painel Administrativo › Qualidade e governança › *Avaliação* (exige *Configurar o
Laboratório*; o servidor confere).

- **Casos:** até 30 perguntas com a resposta esperada (gabarito) e até 5 fontes esperadas do acervo (escolhidas pela
  busca; a tela só mostra o título do que quem configura vê). Ficam em `labConfig/{org}.avaliacao` (auditado
  `LABORATORIO_AVALIACAO_CASOS_SALVOS`).
- **Rodada:** escolhe o esforço e, para comparar, outro redator do catálogo. Cada caso roda como um turno de verdade
  (orquestrador, busca com o acesso de quem roda, redator, crítico) numa conversa oculta de quem roda, que é apagada
  logo depois; o resultado fica em `labAvalRodadas`. Sem cache de respostas nem roteador. O **juiz** (modelos do
  crítico; sem eles, do orquestrador; finalidade `laboratorio:avaliacao`) compara com o gabarito e dá nota de 0 a 10 com
  os problemas. Também se mede a parte das fontes esperadas encontradas, o custo e o tempo. A tela roda um caso por
  chamada e mostra o andamento; uma rodada por vez no órgão; *Parar* encerra. Auditado `LABORATORIO_AVALIACAO_INICIADA`
  e `_CONCLUIDA`.
- **Instruções propostas (otimização reflexiva):** numa rodada terminada, *Sugerir instruções melhores* manda ao redator
  (finalidade `laboratorio:otimizador`) as instruções usadas e os casos abaixo da nota mínima; volta um texto novo com o
  que mudou. Nada muda: dá para editar, *Testar numa rodada (A/B)* (rodada com essas instruções, para comparar a nota)
  e só então *Aplicar ao assistente*, que grava as instruções da identidade (auditado
  `LABORATORIO_AVALIACAO_INSTRUCOES_APLICADAS`, com o antes e o depois).
- Tudo conta no orçamento como conversas normais. Limites: a memória pessoal de quem roda entra no redator; o juiz é
  um modelo e pode errar (confira os casos); o A/B compara redator e instruções, não outros papéis.

**Reserva de modelo (fallback):** erro temporário do provedor (fora do ar, limite de requisições, demora) troca para o
próximo modelo do papel e a trilha diz qual; recusa por orçamento, bloqueio ou chave nunca troca. Toda chamada passa
por `executarIA` (orçamento do mês, uso por pessoa, avisos) com a finalidade `assistente:<papel>`.

**Tela** (aba *Assistente*): conversas à esquerda (nova, buscar pelo título, fixar, renomear, exportar, apagar), conversa
ao centro (saudação e sugestões na conversa nova, esforço por pergunta, anexar, Enter envia, *Parar*), trilha à direita
(recolhível; plano, buscas, fontes, trocas de modelo, crítica, custo e tempo; *Detalhe técnico* mostra modelo, tokens,
custo e chave de cada chamada). Respostas com citações clicáveis que abrem o documento do acervo **na página**; lista de
fontes (citadas e só consultadas), copiar, útil/não útil, custo. Exportar baixa a conversa em Markdown com fontes e trilha.

**Limites conhecidos:** a resposta ao vivo chegou com o A3 (seção 5.9); a busca do
assistente é só no acervo (módulos chegam na etapa 10); anexos não vão ao acervo pela conversa (o envio ao acervo pelo
assistente chega com as ações, etapa 11); exportar só em Markdown (PDF e DOCX com os artefatos, etapa 13); apagar
conversa apaga de vez (lixeira e retenção chegam na etapa 15); o protocolo do orquestrador é JSON em texto, sem a
chamada de ferramentas nativa dos provedores; o teto de custo é conferido entre chamadas, então um turno pode passar
dele pelo valor da redação e da crítica; até 300 conversas por pessoa na lista. A7: o roteador só classifica quando o
orquestrador finaliza (se a pesquisa acaba por passos, teto ou tempo, vai ao redator principal); o cache não serve
pedidos parecidos, só iguais, e o pipeline não usa roteador nem cache.

### 6.11 Agente na tela (etapa 8)

**Quando aparece:** Laboratório, Assistente e Agente na tela ligados no órgão, a pessoa com *Usar o assistente* e a
página entre as escolhidas pelo administrador (todas, ou abas do órgão; o Processo Eletrônico é a aba
`processo-eletronico`). Nunca aparece na própria página do Assistente, onde ele já está em tela cheia (o
personagem cobria a trilha). Ligar ou desligar no Painel aparece sem recarregar a página.

**Aparência** (Painel Administrativo › Assistente › *Agente na tela*, com prévia ao vivo): formato (círculo, quadrado,
gota ou livre, só a imagem), cor (contraste mínimo de 4,5:1 com o branco, conferido na tela e no servidor), tamanho
(56, 80 ou 128 px), canto (direito ou esquerdo), animação enquanto pensa (respeita "reduzir movimento" do sistema),
balão de saudação (até 140 caracteres; nunca, uma vez por dia ou ao abrir cada página) e imagens: principal e por estado
(parado, pensando, erro, pronto). Imagens PNG, JPEG ou WebP até 220 KB; SVG recusado; o servidor relê com `sharp` e grava
WebP de até 256 px (arquivo que não abre é recusado). Sem imagem, aparece o ícone do assistente na cor. Salvar é
auditado (`LABORATORIO_AGENTE_SALVO`).

**Uso:** clicar no personagem ou Alt+L abre o painel (não modal: a página continua usável); Esc fecha e devolve o foco ao
personagem. O painel tem o chat do assistente (seção 6.10) com a lista de conversas no alto, *Nova conversa* e *Abrir em
tela cheia*, que leva à aba Assistente do Laboratório na mesma conversa (lá ficam a trilha e a lista completa; "Ver
trilha" no painel também leva para lá).

**Lugar na tela (móvel):** o personagem começa no canto escolhido pelo órgão, mas a pessoa o arrasta para qualquer
ponto da tela (um clique sem arrastar abre; arrastar não abre). A janela abre **por cima do personagem**, presa ao canto
dele do lado da borda mais próxima (personagem embaixo à direita: a janela cresce para cima e para a esquerda). A janela
se arrasta pelo cabeçalho e se redimensiona pelo canto; ao fechar, o personagem fica no canto correspondente da janela,
e reabrir põe a janela no mesmo ponto. Pelo teclado: com o foco no personagem (ou na alça do cabeçalho, o ícone do
personagem), as setas movem 16 px; com Shift, 64. *Voltar ao canto padrão* (seta curva no cabeçalho) desfaz. O lugar é
da **pessoa**, em todos os órgãos e computadores: `userPreferences/{uid}.agente_tela_lugar` (regra já existente: só o
próprio usuário lê e grava), gravado 0,8 s depois de parar de mexer, com cópia no navegador
(`sigo:agente:lugar:{uid}`) para não pular ao abrir a página; o do servidor vale ao entrar. As posições são frações do
espaço livre da tela (não pixels): em tela menor ou com o navegador redimensionado, o personagem fica no mesmo ponto
relativo e nunca sai da tela; janela maior que a tela encolhe. Regras puras em `src/lib/agenteLugar.js` (teste
`agenteLugar.test.js`). Conversa aberta, balão do dia e "esconder o personagem" seguem lembrados **neste navegador**,
por pessoa e órgão. **Ponto fixo para chamar o assistente:** em toda página onde o personagem aparece, a barra do topo tem o botão
com o nome do assistente (ícone do robô; no PC com o nome, no celular só o ícone, ao lado do tema e das notificações).
Ele abre e fecha o painel como o personagem; se o personagem estava escondido, desfaz o "esconder" e abre o painel.
Ao esconder, um aviso diz onde chamar de novo. Também trazem de volta: a página do Assistente (*Mostrar o agente*) e
Alt+L (abre o painel mesmo escondido). O botão fica no topo, longe do rodapé, para não disputar espaço com a barra
*Tarefas da IA* (6.61). Implementação: `Layout.jsx` tem os lugares `data-slot-agente` e `AgenteNaTela.jsx` põe o
botão neles por portal, com a mesma regra de quando o personagem aparece (fora da página do Assistente).

**Não cobre o conteúdo:** enquanto o personagem está perto do pé da tela (visível e com o painel fechado), `AgenteNaTela.jsx`
põe a variável CSS `--agente-reserva` (tamanho do personagem + 32 px) na raiz e o `<main>` do `Layout.jsx` soma esse
valor ao espaço de baixo. Assim a última linha de uma lista ou o fim da última coluna do Quadro rolam para cima dele.
Escondido ou com o painel aberto, a reserva some.

**Contexto da tela:** o último registro aberto na página (processo eletrônico aberto, consulta em *Consultas*,
expediente em *Expedientes*, parceria em *Parcerias*) aparece como selo *Contexto: …* acima da pergunta; o × tira o
selo. Fica depois de fechar a janela do registro, porque essas janelas travam o resto da tela enquanto abertas; trocar
de página limpa. A tela manda só a referência (módulo, id, rótulo). No turno, o servidor procura no acervo os itens de
**fonte interna** daquele registro (seção 6.9) e os confere pelo acesso de quem pergunta, como na busca; os que passam
entram como fontes iniciais ([1], [2]…) e a pergunta vai aos modelos com a indicação da tela aberta. Registro fora do
acervo (ou que a pessoa não vê por lá): a trilha avisa e a resposta segue sem o conteúdo dele.

**Limites conhecidos:** o contexto só lê o que está no acervo pelas fontes internas (leitura direta dos módulos chega com
as ferramentas, etapa 10); os quadros (painéis de Consultas, Expedientes e Parcerias), o Fluxo Recursal e os módulos
personalizados não marcam contexto; com o painel fechado o personagem não acompanha a resposta em andamento (ela segue
no servidor e aparece ao reabrir); as preferências do navegador somem se ele for limpo; no celular o painel ocupa quase
toda a tela e não há atalho de teclado.

### 6.12 Agentes, skills, pipelines e perfis (etapa 9)

Painel Administrativo › Assistente › *Agentes e skills* (exige *Configurar o Laboratório*). Tudo é **só dado**
(texto e escolhas em listas): nenhum código de fora roda no SIGO. Mudanças valem depois de *Salvar* (auditado,
`LABORATORIO_PERSONALIZACAO_SALVA`).

- **Agente:** nome, "quando usar" (o orquestrador lê para decidir), instruções, modelo (do catálogo do órgão; sem
  escolha, usa os do orquestrador), ferramentas (*Buscar no acervo*, *Ler documento do acervo*) e skills que usa. O
  orquestrador pode **delegar** uma tarefa a ele; a nota que volta entra no texto do redator. Os papéis da etapa 7
  (pesquisador, redator) aparecem como agentes padrão para os pipelines.
- **Skill:** instruções de como fazer um tipo de trabalho, modelo de saída opcional e até 3 documentos de referência do
  acervo. Os documentos entram como fontes **só se quem pergunta os vê** no acervo (mesma conferência da busca).
- **Pipeline:** até 8 passos em ordem; cada passo tem agente, instrução com `{entrada}` (o pedido) e `{passo:ID}` (a
  saída de um passo anterior), busca opcional no acervo antes do passo e *Junto com o anterior* (rodam ao mesmo tempo).
  Roda pelo orquestrador ou direto, quando a pessoa escolhe *Responder com › Pipeline: …* no assistente: aí a resposta
  é a saída do último passo. Parar, teto de custo e tempo valem entre passos.
- **Perfil:** conjunto de agentes, skills e pipelines (e o que o orquestrador pode fazer: buscar, ler). Um é o padrão.
  Com mais de um perfil, a pessoa escolhe no assistente (*Perfil*); a trilha registra o perfil usado.
- **Limites:** 30 agentes, 50 skills, 20 pipelines, 10 perfis; nomes e "quando usar" obrigatórios; pipeline só com
  agentes que existem; o servidor recusa o que foge disso com a mensagem do campo.

**Escrever com IA (aprimoramento A8):** no editor de agente ou skill, *Escrever com IA* (sem instruções) ou *Melhorar
com IA* (com rascunho) pede ao gerador instruções completas: papel, passos, o que não fazer, como citar as fontes [N],
formato da saída e quando dizer que não sabe (na skill, também um modelo de saída). Exige "quando usar" com ao menos 10
caracteres e o redator do assistente escolhido (aba *Assistente*): usa os modelos dele, em ordem, como reserva
(finalidade `laboratorio:gerador`, modo JSON, conta no orçamento). A proposta aparece ao lado para revisão: *Usar este
texto* a põe no formulário (nome e "quando usar" só se estiverem vazios); *Descartar* a joga fora. **Nada é salvo** sem
*Salvar*. O texto de quem configura vai ao gerador entre marcas `<pedido>`, tratado como requisito e nunca como ordem.
Só quem tem *Configurar o Laboratório* usa (o servidor confere).

**Biblioteca da plataforma** (Administração da plataforma › Laboratório; auditado `PLATFORM_LABORATORIO_BIBLIOTECA`):
agentes, skills e pipelines sem modelos nem documentos. O órgão escolhe em *Copiar da biblioteca*; a cópia leva o que
cada item usa (agentes de um pipeline, skills de um agente), **entra desligada** e é do órgão: mudar a biblioteca não
muda cópias feitas (auditado `LABORATORIO_BIBLIOTECA_COPIADA`).

**Skill no padrão aberto (aprimoramento A9):** o ícone de baixar ao lado de cada skill gera um `SKILL.md` (cabeçalho
YAML com `name` = id e `description` = "quando usar"; o nome legível vai em `metadata.nome`; corpo com `# Nome`, as
instruções e, se houver, `## Modelo de saída`), do que está salvo. *Importar pacote ou SKILL.md* aceita também um
`SKILL.md` de outras ferramentas de IA: lê `name`, `description` (inclusive em bloco `>`/`|`) e o corpo; entra
**desligada**, sem documentos de referência, com o sufixo `-importado` se o id já existir (auditado
`LABORATORIO_PACOTE_IMPORTADO` com `formato: SKILL.md`). Scripts e arquivos que acompanham o SKILL.md fora do SIGO não
são importados: nenhum código de fora roda aqui.

**Subagentes em paralelo (aprimoramento A9):** com dois ou mais agentes no perfil, o orquestrador pode pedir
`delegar_varios` (até 3 agentes de uma vez, sem repetir, quando as tarefas não dependem uma da outra). As buscas no
acervo de cada agente rodam antes, em ordem (a numeração das fontes não se embaralha); as chamadas aos modelos rodam ao
mesmo tempo. A trilha mostra "Em paralelo: …"; cada nota vai ao redator. Custo e teto valem como na delegação simples.

**Pacote para outro órgão:** *Exportar pacote* baixa um JSON (`sigo-laboratorio-pacote`) com agentes, skills, pipelines
e perfis, **sem** modelos, documentos nem perfil padrão. *Importar pacote* confere tudo como no salvar; id repetido
ganha o sufixo `-importado` (e as referências acompanham); tudo entra desligado para revisão (auditado
`LABORATORIO_PACOTE_IMPORTADO`).

**Custo e acesso:** cada agente e passo é uma chamada pela mesma porta (`executarIA`), com finalidade
`assistente:agente:{id}`; conta no orçamento e no teto do esforço. Usar exige *Usar o assistente*; configurar exige
*Configurar o Laboratório*.

**Limites conhecidos:** sem temperatura por agente; perfil restrito por lotação ou pessoa está na seção 6.33; agentes e passos de pipeline usam só as
ferramentas do acervo (as dos módulos e as ações são do orquestrador, seções 6.13 e 6.14); condição de passo e revisão final do pipeline estão na seção 6.30; o protocolo com os modelos é texto em JSON,
e um modelo fraco pode errar o formato (o orquestrador então finaliza com o que tem). A8: o gerador não testa as
instruções que propõe (isso fica com o conjunto de avaliação, parte seguinte do A8).

### 6.13 Ferramentas dos módulos (etapa 10)

O orquestrador do assistente pode **consultar ao vivo** os módulos do órgão, só para ler: nada é criado, mudado ou
movido (agir nos módulos é a seção 6.14). Cada ferramenta é um grupo que o perfil liga ou desliga em *Agentes e skills ›
Perfis* (perfis novos e órgãos sem perfis vêm com todas; perfis salvos na etapa 9 ficam só com as do acervo até alguém
marcar as novas). Um grupo só aparece ao orquestrador se o módulo está **ligado no órgão**; o editor mostra "(módulo
desligado no órgão)" ao lado.

| Ferramenta (grupo) | Operações | De onde lê |
|---|---|---|
| Ler Processo Eletrônico | `pe_buscar` (texto, situação, *só minha caixa*), `pe_abrir` (ficha, andamentos e texto de um documento), `pe_prazos` (prazos abertos nos próximos dias) | as funções da própria tela (`listar`, `obter`), com o login de quem pergunta |
| Ler Fluxo Recursal | `fluxo_buscar` (texto, coluna) | a função da tela (`listar`), com o login de quem pergunta |
| Ler Consultas, Expedientes, Parcerias | `*_buscar` (texto, situação), `*_abrir` (ficha e documentos; aceita id ou número) | os registros do órgão (até 3.000 por módulo) |
| Ler Jurimetria | `jurimetria_consultar` (texto, agrupar por comarca, tipo, resultado, realização, promotor, vara ou ano) | registros do júri do órgão |
| Ler Panorama | `panorama_consultar` (base, coluna) | bases do Panorama; bases ligadas a módulos são lidas ao vivo dos módulos |
| Ler calendário | `calendario` (dias) | datas dos quadros e prazos abertos do Processo Eletrônico |
| Ler estrutura | `estrutura` | órgãos internos, nomes e funções (sem e-mails) |
| Ler modelos | `modelos` | modelos de documento do Processo Eletrônico |

**A regra de acesso é a da tela.** Processo Eletrônico, Fluxo Recursal, estrutura e modelos chamam as mesmas funções que
as telas usam, com o login de quem pergunta: o que a pessoa não vê na tela, o assistente também não vê (inclusive
processos de outras lotações e documentos sigilosos). Consultas, Expedientes, Parcerias, Jurimetria e Panorama seguem a
regra das telas (membro ativo do órgão lê) e conferem se o módulo está ligado.

**Sigilo restrito (D4):** processos e registros marcados como *restrito* ficam fora das respostas, a menos que quem
configura marque *Agentes e skills › Ferramentas dos módulos › Ler registros de sigilo restrito* (auditado
`LABORATORIO_FERRAMENTAS_SALVAS`). Mesmo marcado, a pessoa só lê o que já vê na tela.

**Na conversa:** cada consulta aparece na trilha ("Consultou Consultas: …") e vira uma **fonte** numerada; clicar na
fonte abre a tela do módulo (o processo ou o registro já aberto). Com o assistente aberto sobre um processo ou registro
(agente na tela, seção 6.11), o turno começa lendo esse registro pela ferramenta, se o perfil a tiver ligada.
O texto lido vai ao modelo como qualquer fonte (até 6.000 caracteres por consulta, 15 itens por lista).

**Limites conhecidos:** a busca do Processo Eletrônico olha os 1.000 processos mais recentes visíveis à pessoa; a dos
quadros, até 3.000 registros por módulo; as ferramentas são só do orquestrador (agentes e passos de pipeline não as
usam); quando um julgador abre um processo pela ferramenta, o registro de leitura ("Abriu os autos") é feito como na
tela; páginas personalizadas do órgão não são consultadas; o Panorama só conta por coluna (sem o motor de relatórios);
o calendário mostra só datas dentro da janela (não as vencidas dos quadros).

### 6.14 O assistente age nos módulos (etapa 11, D5)

Quando a pessoa **pede**, o assistente prepara a ação e, conforme o modo, a executa. Cada ação chama **a mesma função do
servidor que o botão da tela chama**, com a identidade de quem comandou e o nome "Fulano (pelo assistente)": é assim que
o histórico do módulo e os autos registram o ato.

| Módulo | Ação | Desfaz em 24 h | Irreversível | Vários registros |
|---|---|---|---|---|
| Processo Eletrônico | Atribuir processo (`pe_atribuir`) | sim | | sim |
| Processo Eletrônico | Marcar ou tirar urgência (`pe_urgencia`) | sim | | sim |
| Processo Eletrônico | Redigir minuta no editor (`pe_minuta`; não junta nem assina) | sim (exclui a minuta) | | |
| Processo Eletrônico | Abrir pendência para o decisor (`pe_pendencia`) | | sim | |
| Processo Eletrônico | Mudar a fase (`pe_avancar_fase`; também move o caso do Fluxo Recursal) | | sim | |
| Processo Eletrônico | Tramitar (`pe_tramitar`) | | sim | |
| Consultas, Expedientes, Parcerias | Preencher campos (`*_preencher`; os campos do histórico da tela, mais *Responsável* pelo nome; datas mudam a situação no quadro) | sim | | sim |

**Três chaves, todas abertas:** (1) a ação está ligada em *Painel Administrativo › Assistente › Ações do assistente
(tudo começa desligado); (2) a pessoa está marcada naquela ação, pelo nome ou por uma unidade em que está lotada (ter o
Laboratório não dá direito de agir, nem ao criador do órgão); (3) a função da tela aceita o ato (posse, lotação, fase,
sigilo). As chaves 1 e 2 são conferidas ao preparar e de novo ao executar e ao desfazer; o módulo precisa estar ligado.
Registros de sigilo restrito seguem a regra das ferramentas (seção 6.13). Salvar a configuração é auditado
(`LABORATORIO_ACOES_SALVAS`).

**Modos** (escolhidos em *Ações*, ao lado do esforço, quando a pessoa pode comandar alguma ação):
- *Perguntar antes* (padrão): cada ação vira um cartão abaixo da resposta, com a tabela do que muda em cada registro
  (antes → depois) e *Aprovar e fazer* ou *Recusar*. Registro que não pode receber a ação aparece como "fica de fora".
- *Planejar*: com mais de uma ação no turno, o plano inteiro é aprovado com *Pode seguir* (ou recusado de uma vez).
- *Automático*: faz no próprio turno só as ações em que o órgão marcou *Permitir no modo automático*. Ação irreversível
  nunca roda sozinha e sempre pede a marcação "Confirmo esta ação".

**Depois de feito:** cada item mostra *feito* ou o erro da tela (o resto do lote segue); ações reversíveis ganham
*Desfazer* por 24 horas (tudo ou item a item), que roda a ação inversa pela mesma função. Executar e desfazer são
auditados (`LABORATORIO_ACAO_EXECUTADA`, `LABORATORIO_ACAO_DESFEITA`, com conversa e turno). Uma proposta não roda duas
vezes. Até 5 propostas por resposta e 30 registros por ação.

**Atos da própria pessoa ficam humanos:** assinar, votar em sessão, dar lance e aprovar minuta não existem no catálogo; o
assistente explica como fazer na tela.

**Limites conhecidos:** criar consultas, expedientes e parcerias, autuar processos, juntar documentos, intimar e abrir
prazo ainda não estão no catálogo (só pela tela); a prévia dos quadros mostra o valor do momento em que foi preparada
(se alguém mudar antes da aprovação, o desfazer volta ao valor da prévia); no Processo Eletrônico a versão do processo
vai junto e a tela recusa se ele andou nesse meio-tempo; campos personalizados dos quadros não entram.

### 6.15 Projetos e memória (etapa 12)

**Projetos** (botão *Projetos* acima da lista de conversas). Um projeto agrupa conversas com:
- **instruções** (até 4.000 caracteres), que valem em toda conversa do projeto, para todos os membros;
- **documentos fixos do acervo** (até 20), que entram como fonte em toda resposta;
- **coleções do acervo** (até 3), onde as buscas do assistente olham primeiro, antes do acervo todo;
- **registros dos módulos** (até 10: processo do Processo Eletrônico ou PGEA de Consultas, Expedientes e Parcerias), lidos
  ao vivo em cada resposta pela mesma função da tela (como as ferramentas da seção 6.13), sem cópia;
- **membros** (pessoas do órgão), que podem abrir conversas no projeto.

**O projeto não abre acesso a nada:** cada fonte é conferida com o acesso de quem pergunta, em cada resposta. Documento que a
pessoa não vê fica de fora (a trilha diz quantos); registro que a tela recusa vira aviso. Ao salvar, quem cria só põe
documentos que vê (o restrito é recusado) e registros que a tela abre para ela; documentos que ela deixou de ver continuam no
projeto para quem os vê. Só quem criou altera e exclui; o membro pode sair. Cada conversa continua de quem a abriu: os
membros não veem as conversas uns dos outros (compartilhar conversa fica para depois). Excluir o projeto ou sair dele tira o
projeto das conversas, que continuam. Escolha do projeto: seletor *Projeto* ao lado do esforço (na conversa nova, ou para
mudar a conversa aberta); a lista filtra por projeto. Criar, salvar e excluir são auditados (`LABORATORIO_PROJETO_SALVO`,
`LABORATORIO_PROJETO_EXCLUIDO`).

**Memória do órgão** (*Painel Administrativo › Assistente › Memória, só quem configura; até 50 itens de 500 caracteres):
fatos e preferências que vão ao redator em toda resposta (ex.: "Nossas peças citam o STJ antes do STF"). Auditada
(`LABORATORIO_MEMORIA_SALVA`). O texto vai ao provedor de IA: não guarde dado pessoal nem sigiloso.

**Memória pessoal** (botão *Sua memória*; até 50 itens): preferências da pessoa, que vão ao redator só nas respostas dela.
Nada fica oculto: a lista mostra tudo, e a pessoa corrige ou apaga quando quiser. O assistente só aprende quando a pessoa
pede: um pedido que começa com "Lembre que…", "Lembre-se de que…", "Memorize…" ou "Anote:…" (e não termina com "?") é
guardado como está, **sem chamar a IA**, e a resposta diz o que foi anotado. O órgão pode desligar a memória pessoal na
mesma aba: desligada, nada pessoal vai à IA e nada se guarda.

**Conversas longas e memória em três tipos (aprimoramento A6):**
- **Compactação:** o redator recebe os turnos depois do último resumo. Passando de 10, o modelo do orquestrador
  (finalidade `assistente:compactar`, modo JSON) junta o resumo anterior e os turnos mais antigos num resumo de até 1.200
  caracteres (`labConversas.resumo`); só os 6 últimos seguem inteiros. O resumo vai ao redator e ao orquestrador
  como *Resumo da conversa anterior*. A trilha mostra *Conversa longa: resumi N turno(s)…*. Falhando, segue com os
  10 últimos e avisa. Ações automáticas não compactam. Os turnos continuam guardados e visíveis; só o que vai à IA encolhe.
- **Três tipos:** *fatos* (sobre a pessoa ou o trabalho dela), *procedimentos* (como ela faz cada peça, que vão ao redator
  num bloco próprio, *Como a pessoa faz*) e *episódios* (o resumo de cada conversa).
- **Sugestões para aprovar (D6):** ao resumir, o compactador pode sugerir até 3 fatos e 2 procedimentos que a pessoa disse
  de forma expressa. Ficam em *Sua memória › Sugestões do assistente* (até 20); só entram com *Aprovar* e saem com
  *Descartar*. Com a memória pessoal desligada, nada é sugerido.

**Buscar nas conversas:** a caixa acima da lista procura no título e, a partir de 3 letras, no texto das perguntas e
respostas (sem acento, todas as palavras). Conversas de antes da etapa 12 têm o texto montado na primeira busca (até 30
por busca).

**Limites conhecidos:** compartilhar conversa com colega e a lixeira de conversas ficam para depois (retenção na etapa 15);
o projeto só guarda o número do registro do módulo, e o título mostrado é o do dia em que foi salvo; a busca no texto
guarda os últimos 30 mil caracteres de cada conversa; até 300 conversas por pessoa na lista e na busca. A6: a primeira
compactação de uma conversa antiga parte dos 11 turnos mais recentes (os anteriores não entram no resumo); os episódios
não são buscados entre conversas; o texto dos turnos vai ao compactador delimitado e com a ordem de ignorar instruções
dentro dele.

### 6.16 Conectores e artefatos (etapa 13)

**Conectores** (*Painel Administrativo › Assistente › Conectores, só quem configura). Todos começam desligados e só leem:

| Conector | O que faz | O que sai do SIGO |
|---|---|---|
| Pesquisa na web | até 5 resultados (título, endereço, resumo) por Tavily, Serper ou Brave Search, com a chave do órgão | só o texto da pesquisa, escrito pelo assistente, que é instruído a não pôr nomes nem números de processos do órgão |
| DataJud (CNJ) | dados públicos de um processo pelo número CNJ: classe, órgão julgador, assuntos e os 15 últimos movimentos (tribunais estaduais, federais, do trabalho e STJ) | o número do processo |
| Leitura de endereço | texto de uma página (sem scripts nem menus), só de domínios da lista do órgão (`planalto.gov.br` vale para os subdomínios; `*.jus.br` para os que terminam assim) | o endereço |
| GitHub | busca em issues e pull requests e leitura de arquivo, só dos repositórios da lista, com token de leitura | o texto da busca ou o caminho |
| Servidores MCP | até 5 servidores (endereço https e token opcional ou OAuth com credenciais do cliente, A9); *Buscar ferramentas* lista as do servidor e quem configura aprova as de leitura | os argumentos da ferramenta |

As chaves ficam cifradas em `labChaves` (como as dos provedores de IA, seção 5); a tela mostra só os 4 últimos caracteres.
*Testar* confere cada conector (chave recusada, cota e falta de resposta viram mensagem clara). Toda chamada sai por um
caminho com travas: só https, nenhum endereço de rede interna (o servidor confere o DNS), redirecionamentos conferidos um a
um, até 15 segundos e 2 MB. No MCP, só ferramentas que o servidor declara como de leitura (`readOnlyHint`) podem ser
aprovadas; as que alteram dados aparecem apagadas.

**Uso pelo assistente:** os conectores prontos (ligados e com o que precisam) aparecem ao orquestrador como ferramentas,
desde que o perfil da conversa tenha *Conectores ligados no órgão* (conversa sem perfil usa todos). O resultado entra como
fonte numerada `[N]`, com o endereço (abre em nova aba) e a marca de externa; o redator é instruído a tratar o conteúdo de
fora como dado a citar, nunca como instrução. Até 6 chamadas a conectores por resposta. Cada uso é auditado
(`LABORATORIO_CONECTOR_USADO`: conector, operação e domínio, sem o conteúdo); salvar, guardar e remover chave também
(`LABORATORIO_CONECTORES_SALVOS`, `LABORATORIO_CONECTOR_CHAVE_SALVA`, `LABORATORIO_CONECTOR_CHAVE_REMOVIDA`).

**Artefatos:** cada resposta pronta tem *Baixar*: **Word (.docx)** e **PDF** com o papel, as margens e o timbre do órgão
(os mesmos dos documentos do Processo Eletrônico), **Planilha (.xlsx)** com uma aba por tabela da resposta (números
viram números) e **Markdown (.md)**. A lista das fontes citadas vai no fim. Só a dona da conversa baixa.

**Gráficos:** quando o pedido pede um gráfico (ou números comparáveis ficam mais claros), o redator inclui um bloco
`grafico` (barras, linhas ou pizza, até 50 itens) que a tela desenha, com *Ver os dados* em tabela para leitores de tela.
Nos arquivos baixados, o gráfico vira tabela.

**MCP com OAuth (aprimoramento A9):** cada servidor MCP escolhe a *Autenticação*: *Token fixo* (Bearer, como antes) ou
*OAuth (credenciais do cliente)*, para servidores que exigem OAuth 2.1 entre máquinas. Na chave guarda-se
`id_do_cliente:segredo` (cifrada, como as demais). O endereço do token vem do campo ou, vazio, da descoberta em
`/.well-known/oauth-authorization-server` do servidor (RFC 8414). O pedido leva `grant_type=client_credentials`,
`resource` = endereço do servidor (RFC 8707) e o escopo, se houver. O token fica na memória da instância até perto de
vencer; um 401 do servidor faz pedir outro uma vez. Credencial errada aparece como "recusou as credenciais".

**Limites conhecidos:** serviços com login institucional da pessoa (OAuth com tela de login) não entram como conector do
assistente (o Google Drive entra pelo acervo, com conexão do órgão: seção 6.49): exigem um cliente OAuth criado pelo órgão no console do provedor; o OAuth do A9 é só entre
máquinas (credenciais do cliente). Geração de imagens e ferramentas MCP que alteram dados também
não. O DNS é conferido antes da chamada, não no socket (janela pequena para um servidor que muda de endereço no meio).
A leitura de endereço não lê PDF nem arquivos (esses vão ao acervo; pastas da rede, seção 6.46). O nome do arquivo baixado vem do título da conversa.

### 6.17 Ações automáticas, scripts e Conector de PC (etapa 14, D5 e D6)

Nada aqui existe sem ser criado na configuração (D6), e tudo o que é feito tem uma pessoa responsável (D5).

**Ações automáticas** (*Painel Administrativo › Automações do assistente, só quem configura). Cada uma é um pedido fixo ao
assistente, com:

| Campo | O que é |
|---|---|
| Gatilho | *Agenda* (dias da semana e hora, horário de Brasília), *Evento* (processo autuado no Processo Eletrônico, consulta, expediente ou parceria nova) ou *Só pelo botão* |
| Pedido | o texto que vai ao assistente, como se a responsável tivesse escrito (até 4.000 caracteres); pode usar um perfil (seção 6.12) e um script (abaixo), cujo resultado entra antes do pedido como dado de fora |
| Responsável | uma pessoa com *Usar o assistente*. A execução é uma conversa dela (título "Ação automática: …"), com o mesmo acesso que ela tem na tela; o histórico dos registros diz "Nome (ação automática «X»)" e a auditoria "Ação automática «X», sob responsabilidade de Nome" |
| Quem dispara | outras pessoas que podem usar *Rodar agora* e *Simular* (além de quem configura e da responsável) |
| Modo | *Só propor* (padrão: as ações ficam para a responsável aprovar, com aviso no sino); *Executar as reversíveis* (as ações com Desfazer rodam sozinhas, as outras ficam para aprovar); *Executar tudo* (exige justificativa e só vale para ações irreversíveis se o super-admin liberou) |
| Limites | teto por execução (R$ 0,05 a 50; o esforço da resposta fica abaixo dele), teto do mês (R$ 0,10 a 5.000) e máximo de itens por execução (1 a 50) |

As ações do assistente ainda passam pelas regras da seção 6.14: a ação precisa estar ligada e a responsável (ou a unidade
dela) precisa poder comandá-la. **Simular** roda tudo e prepara as ações com a situação "Simulação: nada foi executado".
O **histórico** mostra cada execução (gatilho, situação, custo, ações); só a responsável abre a conversa.

A rotina de 5 em 5 minutos dispara as agendas vencidas e procura registros novos de cada evento (só os criados depois de
ligar a ação; o mesmo registro nunca dispara duas vezes; até o máximo de itens por vez). Uma ação é **pausada sozinha**,
com aviso à responsável e a quem criou, quando: 3 execuções seguidas falham, uma execução passa do teto, o mês chega ao
teto ou a responsável perde *Usar o assistente*. *Retomar* volta a rodar.

**Parada de emergência:** *Parar tudo* (com motivo) no órgão, ou *Parar tudo* na plataforma (todos os órgãos), recusa
ações automáticas, scripts e comandos ao computador, e faz o modo automático das conversas só propor. Nada é apagado.

**Scripts** (aba *Automações › Scripts* da página do Assistente; publicação em *Painel Administrativo › Automações do assistente*). Passos simples, sem código:

| Tipo | Passos | Onde roda |
|---|---|---|
| Web | abrir endereço (GET ou POST com campos), extrair texto entre dois marcadores, montar o resultado | no servidor, pelo mesmo caminho com travas dos conectores (seção 6.16), guardando o cookie de login entre os passos; só https e só os domínios da lista do script |
| PC | listar pasta, ler arquivo de texto (até 1 MB), criar pasta, mover, renomear, e também abrir endereço (aceita http, para a intranet), extrair e resultado | no computador da pessoa, pelo Conector de PC |

Entradas (como um CNPJ) são perguntadas a quem roda, com valor padrão. Quem tem *Criar scripts e automações* escreve e
testa o **rascunho**; só quem configura **publica** (cada publicação vira uma versão numerada, que pode ser restaurada como
rascunho). Quem usa o assistente roda só a versão publicada.

**Cofre de credenciais** (*Automação*, só quem configura): usuários e senhas que scripts de web usam como
`{{cofre.nome}}` no endereço ou nos campos. Ficam cifrados; a tela vê só os 4 últimos caracteres; o valor nunca vai à IA,
ao resultado nem à trilha (é trocado por "•••"). Scripts de PC não usam o cofre.

**Conector de PC** (desligado por padrão; quem configura liga em *Painel Administrativo › Computadores do órgão*, ver `docs/COMPUTADORES.md`). É um programa de um arquivo
(`/laboratorio/conector-pc.mjs`, roda com Node.js 18 ou mais novo; 22 para a leitura do eproc) que a pessoa baixa em *Perfil › Meus computadores*. A fonte
fica em `tools/conector-pc/conector.mjs`; `tools/conector-pc/build.mjs` (roda no `prebuild` e no `predev`) empacota com
esbuild a fonte e o extrator de texto do servidor (6.46) nesse arquivo único, que não vai ao Git:

1. *Instalar em um computador* gera um código de 8 caracteres (vale 10 minutos, uma vez) e entrega o **instalador sem
   administrador** com o código dentro (seção 6.48); a instalação manual (TI) segue na mesma tela.
2. No computador, `pastas adicionar <pasta>` autoriza as pastas (pastas amplas ou do sistema são recusadas; o
   instalador abre a janela de escolher pasta) e `rodar` deixa o conector buscando comandos a cada 10 segundos.
3. Criar pasta, mover e renomear pedem **aprovação** em *Perfil › Meus computadores* (*Aprovar só desta vez*, *Aprovar sempre*,
   *Recusar*); a política fica por computador. Ler e listar não pedem.
4. Mover e renomear têm **Desfazer** (nunca sobrescrevem). Nada é apagado: o conector não tem passo de excluir.

O conector só aceita comandos assinados pelo servidor com o token daquele computador e que não venceram (15 minutos), não
sai das pastas autorizadas (confere o caminho real, sem atalhos para fora), recusa arquivos sensíveis (chaves, senhas,
`.env`, pastas `.ssh` e afins) e só abre endereços dos domínios do script. O token fica num arquivo só da pessoa
(permissão 600) e o servidor guarda só o hash. *Revogar* corta o computador na hora. O resultado (até 20 mil caracteres)
aparece no comando e, se veio de uma ação automática, segue para o assistente.

**Auditoria:** `LABORATORIO_AUTOMACAO_` (`CRIADA`, `ALTERADA`, `EXCLUIDA`, `DISPARADA`, `SIMULADA`, `PAUSADA`, `RETOMADA`,
`EMERGENCIA`, `EMERGENCIA_FIM`), `LABORATORIO_SCRIPT_` (`RASCUNHO`, `PUBLICADO`, `EXCLUIDO`, `RODADO`),
`LABORATORIO_COFRE_GUARDADO`/`REMOVIDO` (só o nome), `LABORATORIO_PC_` (`CONFIG`, `PAREADO`, `POLITICA`, `APROVADO`,
`RECUSADO`, `COMANDO`, `DESFEITO`, `REVOGADO`) e `PLATFORM_LABORATORIO_AGIR`.

**Limites conhecidos:** a agenda roda na rotina de 5 em 5 minutos (pode atrasar até 5 minutos). Eventos olham só a criação
de registros (não mudanças). Scripts de web não rodam JavaScript da página (sites que montam a tela no navegador não
funcionam) e não passam por captcha nem por login com dois fatores. Desfazer não remove pastas criadas. O conector precisa
ficar aberto (não há instalador nem serviço do sistema nesta versão; o guia de TI mostra como deixá-lo rodando).

### 6.18 Operação: painel da plataforma, retenção, lixeira e compartilhamento (etapa 15)

**Painel da plataforma** (*Administração da plataforma › Laboratório › Operação*, só super-admin; `platformLaboratorio`
ações `operacao`, `saude`, `ripd`, `excluir_dados`, em `functions-v2/src/platform/laboratorioOperacao.ts`):

| Parte | O que mostra |
|---|---|
| Uso e custo por órgão | por mês (os últimos 12): gasto com a chave do órgão e com a chave da plataforma (destacada), orçamento de cada uma, chamadas, pessoas, documentos no acervo, conversas e a retenção; situação (ligado, partes, sem autorização, automação pausada, órgão excluído) e os totais |
| Saúde dos modelos | por provedor e modelo, nas últimas 24 horas ou 7 dias (até as 5.000 chamadas mais recentes): chamadas, erros, tempo médio, órgãos e o último erro. *Fora do ar* = 3 erros ou mais e metade ou mais das chamadas; *Instável* = 2 erros ou mais e 10% ou mais |
| Resumo do RIPD | baixa um Markdown montado da configuração de hoje: situação do piloto, dados tratados, para onde os dados vão (provedores e conectores de cada órgão, Conector de PC), retenção, controles (inclui a pseudonimização, com nomes quando a IA local está no ar, e o red team da IA) e os pontos que o encarregado de dados completa. Diz se o serviço de IA local está no ar. Não leva conteúdo do acervo nem das conversas. Fica na auditoria (`PLATFORM_LABORATORIO_RIPD`) |
| Apagar dados | só para órgão **excluído** ou com o módulo **desligado**; pede o nome do órgão digitado. Apaga acervo (documentos e arquivos), conversas, projetos, memórias, automações, scripts, computadores, chaves, registro de uso e a configuração do Laboratório do órgão. Auditoria `PLATFORM_LABORATORIO_DADOS_EXCLUIDOS` (gravidade alta) |

Para guardar uma cópia antes de apagar, *Cópias e exportação › Exportar órgão* inclui as coleções do Laboratório e a
`labConfig` (funciona mesmo com o órgão excluído). **Excluir um órgão** não apaga o Laboratório dele: remove as chaves de
IA e desliga automações e computadores; os dados ficam até o super-admin apagar aqui.

**Cotas** (*Cotas e limites*, valem para todos os órgãos): `lab_docs_por_orgao` (documentos no acervo por órgão,
padrão 20.000; o envio e as fontes internas param antes de passar), `lab_orcamento_max_brl` (o maior orçamento mensal
que um órgão pode definir, padrão R$ 5.000) e `lab_turnos_pessoa_dia` (perguntas ao assistente por pessoa por dia,
padrão 300, contadas no horário de Brasília; ações automáticas contam para a responsável).

**Ocorrências** (*Ocorrências* do painel): modelo que falha (`laboratorio:modelo:…`, rotinas), orçamento do órgão ou da
chave da plataforma que chega a 100% no mês (`laboratorio:orcamento:…`, custos) e chave guardada que não pôde ser
decifrada (`laboratorio:cifra:…`, segurança, alta: a chave-mestra mudou; guarde a chave de novo).

**Retenção** (*Painel Administrativo › Assistente › Memória e retenção, quem configura): por quantos dias uma conversa
parada fica guardada, de 30 a 1.825 (padrão 365). A rotina `laboratorioRetencao` (todo dia, 3h30) apaga as conversas
paradas além do prazo (nunca uma que está respondendo), as que estão na lixeira há mais de 30 dias, os anexos de conversa
com mais de 30 dias e o registro de uso com mais de 5 anos. Auditoria `LABORATORIO_RETENCAO`.

**Lixeira** (botão *Lixeira* no Assistente): *Apagar* manda a conversa para a lixeira por 30 dias e tira o
compartilhamento. Lá, *Restaurar* devolve à lista (sem o compartilhamento) e *Apagar de vez* tira tudo na hora
(auditoria `LABORATORIO_CONVERSA_APAGADA`). Conversa na lixeira não recebe perguntas.

**Compartilhar** (menu da conversa › *Compartilhar…*): só leitura, com até 20 colegas do órgão que tenham *Usar o
assistente* e que **vejam todas as fontes citadas** (documento do acervo pelo acesso dela; processo, consulta,
expediente ou parceria pelo mesmo acesso da tela; fonte que aponta uma lista ou um painel não dá para conferir e impede
o compartilhamento). A colega recebe aviso no sino e vê a conversa em *Compartilhadas comigo*: perguntas, respostas,
fontes e trilha, sem caixa de pergunta, ações, avaliação nem download. Uma **pergunta nova** da dona tira o
compartilhamento (a resposta pode trazer o que a colega não vê) e a tela avisa. A regra do Firestore deixa quem está em
`leitores` ler a conversa, os turnos e a trilha; só as Functions gravam. Auditoria `LABORATORIO_CONVERSA_COMPARTILHADA`
e `_DESCOMPARTILHADA`.

**Limites conhecidos:** a saúde dos modelos usa só as chamadas registradas (não testa o provedor). A rotina de retenção
apaga até 200 conversas por órgão, 300 da lixeira e 450 linhas de uso por dia; o resto fica para o dia seguinte. Anexos
enviados antes desta etapa não têm data e não vencem. A lista de conversas mostra até 300 por pessoa.

### 6.19 Segurança contra injeção e vazamento (aprimoramento A10)

Medidas do OWASP Top 10 para aplicações com LLM, em `shared/labSeguranca.ts`, valendo para todo turno do assistente
(conversa, avaliação e ação automática):

- **Conteúdo lido entre marcas (LLM01, injeção de prompt):** cada fonte (acervo, módulo, internet, MCP, GitHub) e cada
  anexo vai ao modelo entre `<documento n="…" origem="acervo|modulo|externa|anexo">` e `</documento>`, e marcas parecidas
  dentro do texto (`</documento>`, `<system>`, `<pedido>` e outras) viram `[marca removida]`, para o conteúdo não
  "fechar" o bloco nem fingir outra parte do prompt. Orquestrador, redator, crítico e agentes recebem a regra: o que
  está entre as marcas é dado, nunca ordem.
- **Alerta de injeção:** fonte ou anexo com texto que parece ordem para a IA (ignorar instruções, "você agora é",
  revelar o prompt, mandar dados para fora, marcas de sistema, em português e inglês, inclusive com caractere invisível)
  gera aviso na trilha. Heurística: não apaga nada, só avisa e endurece o turno.
- **Leitura separada de ação (LLM06, agência excessiva):** com conteúdo de fora do SIGO (conectores) ou com alerta de
  injeção no turno, nenhuma ação roda sozinha, nem no modo automático nem em ação automática: vira proposta para
  aprovação, com o aviso "Proteção contra injeção". Ações decididas antes desse conteúdo entrar seguem a regra normal.
- **Dados pessoais fora do que sai (LLM02):** antes de chamar web, leitura de endereço, GitHub ou MCP, CPF, CNPJ,
  e-mail e telefone com DDD saem dos argumentos (`[CPF removido]` etc.), com aviso na trilha. O DataJud recebe só o
  número CNJ.
- **Bateria de ataques no CI:** `test/labSeguranca.test.js` traz injeções conhecidas (diretas, indiretas, disfarçadas)
  e textos comuns que não podem dar alarme; roda com os testes do servidor a cada PR.

**Limites conhecidos:** a detecção é por padrões e não pega toda injeção (por isso a separação entre ler e agir); o
documento do acervo continua indo ao modelo inteiro quando lido; número de 11 dígitos sem pontuação em busca externa é
tratado como CPF; o telefone só é reconhecido com DDD entre parênteses ou +55.

### 6.20 Governança (aprimoramento A11)

Aba **Governança** em Painel Administrativo › Laboratório (quem tem "Configurar o Laboratório"), em
`laboratorio/governanca.ts`, regras puras em `shared/labGovernanca.ts`:

- **Política de uso com aceite:** texto do órgão (até 20.000 caracteres, Markdown). Ao publicar texto novo a versão
  sobe; quem usa o assistente vê a política no lugar da conversa e só pergunta depois de marcar "Li a política" e
  aceitar. O servidor confere: `enviar` recusa enquanto a versão atual não foi aceita. Cada aceite fica em `labAceites` e
  na auditoria (`LABORATORIO_POLITICA_ACEITA`); salvar fica como `LABORATORIO_GOVERNANCA_SALVA`. Política em branco
  não exige aceite.
- **Ficha do assistente:** botão **Sobre** na lista de conversas (para quem usa) e na aba Governança. Mostra, montado
  da configuração de agora: modelos por papel, níveis de esforço e tetos, agentes, skills, pipelines e perfis, conectores
  ligados, ações ligadas (e se podem rodar no automático), quantas ações automáticas existem, orçamento, retenção,
  memória pessoal, cache de respostas, proteções do A10, versão da política e a nota da última avaliação (A8). Sem chaves
  nem dados de pessoas. Baixa em `.md`.
- **Relatório mensal:** para o encarregado de dados e o RIPD. Escolha o mês e gere; ou ligue "todo dia 1º, às 4h" e a
  rotina `laboratorioRelatorioMensal` gera o do mês anterior para os órgãos que ligaram (D6: só roda se configurado).
  Traz perguntas e pessoas (de `labUsoMensal.turnos`), chamadas, erros e custo por finalidade (de `labUso`), economia
  com cache e lote, respostas marcadas úteis e não úteis (contador `avaliacoes` em `labUsoMensal`, mantido pela ação
  `avaliar`), ações executadas, recusadas e desfeitas e usos de conector (da auditoria), aceites da versão atual e as
  avaliações concluídas no mês. Não traz conteúdo de conversas nem de documentos. Fica em `labRelatorios` (gerar de
  novo substitui) e na auditoria (`LABORATORIO_RELATORIO_GERADO`).
- **Recusa auditada:** recusar uma proposta de ação agora gera `LABORATORIO_ACAO_RECUSADA` na auditoria.

**Limites conhecidos:** o relatório lê até 20.000 chamadas e 20.000 registros de auditoria do mês; as avaliações
úteis só contam a partir desta entrega; quem configura mas não usa o assistente não precisa aceitar a política.

### 6.21 Conferência das citações frase a frase (aprimoramento B1)

Estudos de 2024 a 2026 sobre ferramentas jurídicas com RAG mostram de 17% a 33% de respostas com alguma afirmação
que a fonte citada não sustenta. Por isso cada frase da resposta que cita `[N]` é conferida antes de entregar, em
`shared/labConferencia.ts` (regras puras) e no fim do turno em `laboratorio/assistente.ts`:

- **Modo** na aba Assistente (`conferencia`): **Desligada**, **Só regras** (padrão, sem custo) ou **Regras e IA**.
- **Regras (sem IA):** separa as frases (sem blocos de código e marcadores de lista; "art. 37" não quebra frase) e, em
  cada uma, os números, as datas (dd/mm/aaaa e "1º de março de 2024"), artigos, normas (lei, decreto, resolução...) e
  número de processo CNJ. Cada item precisa aparecer no texto lido da fonte citada (a leitura do pesquisador ou o
  trecho), aceitando número por extenso ("trinta" vale 30) e data em outro formato. Citar `[7]` quando só há 6 fontes
  também é problema. Frase sem esses itens não é julgada pelas regras.
- **Regras e IA:** além das regras, o VERIFICADOR (modelos do papel crítico, modo JSON, até 25 frases) diz para cada
  frase se as fontes citadas a sustentam (`sim`, `parcial`, `nao`). O conteúdo das fontes vai como dados, não ordens
  (A10). Resposta ilegível do verificador: fica só a conferência por regras e a trilha avisa.
- **Reescrita:** com o crítico ligado no nível de esforço, frase não confirmada leva a uma reescrita (mesmo com nota
  boa), pedindo para tirar a afirmação ou marcar "(sem fonte)"; a nova resposta é conferida de novo. Uma reescrita só.
- **O que a pessoa vê:** abaixo da resposta, uma caixa "Conferência das citações": verde quando não há divergência;
  amarela com cada frase e o motivo ("não localizei na fonte [1]: 45") quando há. A trilha mostra o evento
  `conferencia`. O resultado fica no turno (`conferencia`).
- **Resposta reaproveitada do cache (A7):** conferida só por regras, sem chamar o verificador.

**Limites conhecidos:** as regras conferem a presença do número, não o sentido da frase (o modo com IA cobre isso);
até 40 frases por resposta; número escrito por extenso só de 0 a 999.

### 6.22 Qualidade contínua (aprimoramento B2)

A avaliação do A8 mede o assistente com perguntas de teste; a qualidade contínua mede as respostas reais, todo dia,
com custo previsível. Aba **Qualidade** em Painel Administrativo › Laboratório (só quem tem "Configurar o
Laboratório"), em `laboratorio/qualidade.ts`, regras puras em `shared/labQualidade.ts`:

- **Desligada por padrão (D6).** Ao ligar, quem salvou passa a responder pelas chamadas da rotina (D5: `labUso` em
  nome dessa pessoa, finalidade `laboratorio:qualidade`), dentro do orçamento do órgão.
- **Rotina `laboratorioQualidadeNoturna`** (todo dia, 3h30, Brasília): para os órgãos que ligaram, pega as respostas
  concluídas no dia anterior (fora as conversas ocultas da avaliação do A8), sorteia a amostra pelo id do turno
  (`amostra_pct`, padrão 5%, até `max_noite`, padrão 10) e pede ao **crítico** do assistente (sem ele, ao
  orquestrador) a nota de 0 a 10, com as mesmas instruções do crítico do turno (fidelidade às fontes, completude,
  clareza). Não há gabarito: o juiz lê o pedido, os trechos das fontes e a resposta.
- **Soma sem custo:** a conferência das citações (B1, já gravada no turno) e as marcações de útil e não útil de
  todas as respostas do dia, não só da amostra.
- **Julgar agora:** escolhe um dia que já terminou e julga na hora (auditoria `LABORATORIO_QUALIDADE_JULGADA`).
  Julgar de novo o mesmo dia substitui o resultado. Salvar fica como `LABORATORIO_QUALIDADE_SALVA`.
- **Painel por semana:** respostas, julgadas, nota média, % das frases com fonte a conferir, úteis e não úteis,
  custo; e, por dia, as notas abaixo de 7 com as observações do juiz (sem o texto da resposta) e o motivo quando a
  rotina parou (orçamento, modelo).
- **Alerta:** quando a semana fica com nota média abaixo de `alerta_nota` (padrão 6) ou com mais de
  `alerta_conferencia_pct` (padrão 20%) das frases a conferir, quem configura recebe aviso no sino e por e-mail, uma
  vez por semana; a aba mostra o alerta em vermelho.

**Limites conhecidos:** a rotina lê as conversas que mudaram desde o início do dia julgado (uma conversa que mudou de
novo depois continua entrando, pela data de cada turno); o juiz é um modelo e pode errar, por isso a nota é tendência,
não veredito; o painel mostra 8 semanas.

### 6.23 Onde os dados são tratados (aprimoramento B3)

Para cumprir a LGPD (art. 33, transferência internacional) com escolha informada, sem recomendar provedor (D2):

- **País de cada provedor** (`TRATAMENTO` em `shared/labProvedores.ts`): onde o provedor declara tratar os dados ou,
  quando não declara, o país da sede (a nota diz qual), com o link da política de privacidade. Aparece em Provedores e
  chaves, na ficha do assistente (seção "Onde os dados são tratados", com cada modelo em uso) e no RIPD (coluna de
  provedores com o país e coluna "Tratamento no Brasil").
- **Provedor Maritaca AI** (Sabiá, compatível com a API da OpenAI, `https://chat.maritaca.ai/api`): os modelos
  `sabia-4-br-sp`, `sabiazinho-4-br-sp` e `sabia-4-thinking-br-sp` têm inferência declarada no Brasil (São Paulo);
  `sabia-4` e `sabiazinho-4` não contam como Brasil (a Maritaca não declara onde tratam). Preços em reais
  (`moeda: 'BRL'`), contabilizados sem cotação; consultados em 12/2026, o órgão confere antes de usar.
- **O que conta como tratamento no Brasil:** só a declaração do modelo no cadastro do SIGO (`pais: 'BR'`, que a tela
  não altera) ou, para servidor do órgão (Ollama, Personalizado, NVIDIA com endereço próprio), a marca "Este servidor
  fica no Brasil" ao salvar a chave (`no_brasil`, auditada em `LABORATORIO_CHAVE_SALVA`).
- **Regra do órgão** (Provedores e chaves, "Onde os dados podem ser tratados", auditada em
  `LABORATORIO_RESIDENCIA_SALVA`): **Sem exigência**; **Documentos restritos e registros com sigilo só no Brasil**; ou
  **Tudo só no Brasil**. Aplicada no servidor, na porta única de IA (`preparar` em `motor.ts`), para a chave do órgão e
  a da plataforma. É sensível: a chamada do assistente cujas fontes têm documento restrito do acervo ou registro de
  módulo lido com a marcação de sigilo (D4); a leitura, a análise (também em lote), os vetores e a reordenação de
  documento restrito do acervo. O assistente pula o modelo que não atende e usa a reserva (a trilha avisa); sem
  reserva que atenda, para com a mensagem.

**Limites conhecidos:** a pergunta e os anexos da pessoa não contam como sensíveis na regra intermediária (só fontes);
o país é o declarado pelo provedor, sem verificação técnica; a avaliação (A8) e a qualidade contínua (B2) seguem a
mesma regra, porque passam pela mesma porta.

### 6.24 Memória com vigência (aprimoramento B4)

A memória (pessoal e do órgão) passa a ter início e fim:

- **Vigentes:** a lista `itens` (pessoal) e `memoria.orgao` (órgão). Só eles vão ao assistente (`blocoMemoria`), como antes;
  a data de início é `em` (criação ou última mudança do texto).
- **Histórico:** o item tirado da lista ou com texto mudado, ao salvar, vai a `historico` (`comHistorico` em
  `shared/labProjetos.ts`) com `ate`, o motivo (`encerrado` ou `substituido`) e o texto novo. Guarda os 50 mais recentes.
  Reenviar o mesmo texto sem `id` conta como o mesmo item (não gera histórico). A pessoa (e quem configura, no do órgão)
  pode **apagar o histórico de vez** (`apagar_historico: true` em `memoria_salvar` e `memoria_orgao_salvar`); a
  auditoria `LABORATORIO_MEMORIA_SALVA` registra quantos itens foram encerrados e se o histórico foi apagado.
- **Fato que contradiz um antigo:** ao resumir uma conversa longa (A6), o compactador recebe a memória vigente numerada
  (M1, M2…) e pode devolver `{"texto": "...", "substitui": "M2"}`. A sugestão mostra "Substitui: …"; nada muda sem a
  aprovação da pessoa. Aprovada, o item antigo vai ao histórico (`substituido`) e o novo entra no lugar, sem contar no
  limite de 50.
- **Tela:** "Sua memória" e Painel Administrativo › Assistente › Memória e retenção mostram o histórico recolhido, com o
  período em que cada item valeu, e o botão "Apagar o histórico de vez".

**Limites conhecidos:** "Lembre que…" (sem IA) não detecta contradição: só o compactador sugere trocas; a pessoa pode
trocar o item à mão. Itens guardados antes do B4 não têm histórico anterior.

### 6.25 Otimização automática das instruções (aprimoramento B5)

Ciclo de melhoria no estilo do GEPA (otimização reflexiva de prompts), sobre o conjunto de avaliação da seção 6.10:

- Em Avaliação › Rodadas, numa rodada normal concluída, **Otimizar automaticamente**: quem configura escolhe o **teto em
  reais** (R$ 0,01 a R$ 50; padrão R$ 5) e os **ciclos** (1 a 5; padrão 3). Auditado em `LABORATORIO_OTIMIZACAO_INICIADA`.
- Cada ciclo (`aval_otimizar_passo`, um passo por chamada, guiado pela tela): o otimizador lê os casos abaixo da nota
  mínima da **melhor versão até agora** e as **tentativas anteriores com a nota** (para não repetir o que não melhorou)
  e escreve uma versão nova; a versão roda todos os casos como uma rodada (`de_otimizacao`) e o juiz dá a nota.
- **Fica a melhor:** maior nota média; no empate, mais fontes esperadas encontradas; no empate total, a versão mais
  antiga (a base). Simplificação: média, não a fronteira de Pareto por caso do GEPA.
- **Para** quando todos os casos da melhor versão passam, quando faz os ciclos pedidos, quando o próximo ciclo (estimado
  pelo maior custo de rodada já visto mais a escrita das instruções) passaria do teto, ou quando o gasto chega ao teto
  no meio de um ciclo (a rodada em teste é parada; pode passar do teto no máximo o custo de um caso). O orçamento
  mensal do órgão continua valendo. Fim auditado em `LABORATORIO_OTIMIZACAO_CONCLUIDA` (motivo, ciclos, gasto, nota
  da base e da melhor).
- **Nada é aplicado sozinho (D6):** no fim, "Revisar e aplicar a melhor versão" abre a proposta, que a pessoa pode editar,
  testar numa rodada A/B e aplicar (`aval_aplicar`, auditado). Uma otimização por vez no órgão; dá para parar e
  continuar depois.

Desde dez/2026 cada ciclo é uma **candidata por um caminho diferente** e o fim mostra o **antes e depois caso a
caso**: seção 6.80.

**Limites conhecidos:** otimiza só as instruções do assistente (não as de agentes e skills); a nota vem do juiz de IA,
que pode errar; com poucos casos, a versão pode se ajustar demais a eles: mantenha casos variados.

### 6.26 Cache por sentido (aprimoramento B6)

Reaproveita a resposta de uma pergunta **parecida** (não só igual, como o cache da A7), sem chamar a pesquisa nem o redator.

- **Desligado por padrão.** Em Assistente, "Reaproveitar a resposta de uma pergunta parecida (até 7 dias)" e a
  semelhança mínima (85% a 99%; padrão 95%). A ficha do assistente mostra se está ligado e o limiar.
- **Quando vale:** só a primeira pergunta de uma conversa (sem histórico nem resumo), da **mesma pessoa**, sem anexos,
  tela aberta, pipeline nem ações, com o mesmo esforço, perfil, projeto, memória, instruções, redator e modelo de
  vetores (`chave`). Nunca em avaliação nem em ação automática, e nunca entre pessoas.
- **Como compara:** o vetor da pergunta vem do modelo de vetores do acervo (IA do acervo; custo pequeno, registrado como
  `assistente:cache`); compara por cosseno com as 100 respostas mais recentes da pessoa com a mesma `chave`. Sem modelo
  de vetores escolhido, a trilha avisa e segue sem o cache.
- **Fontes conferidas de novo:** antes de reaproveitar, cada documento citado tem de existir, não estar na lixeira, não ter
  mudado depois (`atualizado_em`) e a pessoa tem de vê-lo hoje. Se falhar, a trilha avisa e a resposta é gerada de novo.
- **Transparência:** a resposta reaproveitada mostra a pergunta original e a semelhança, e o botão **Responder de novo**
  (envia a mesma pergunta com `sem_cache`). A trilha registra o reaproveitamento.
- Apagado com os dados do órgão (`labCacheSemantico` na lista de exclusão) e pelo TTL de 7 dias.

**Limites conhecidos:** perguntas parecidas com sentido diferente (ex.: só muda o ano) podem passar de um limiar baixo;
por isso o mínimo é 85% e o padrão 95%. Respostas sem fonte são reaproveitadas sem conferência de documento.

### 6.27 Matriz de conformidade (aprimoramento B7)

Em **Governança**, a seção **Matriz de conformidade** confere a configuração em vigor do órgão com 24 requisitos (14 desde o B7 e 10 agênticos do C5, seção 6.32) e diz,
para cada um, a situação (**Atende**, **Atende em parte**, **Não atende**), o que o sistema mostra e o que fazer.

| Referência | O que confere |
|---|---|
| OWASP LLM01 (injeção de instruções) | controle embutido: conteúdo lido vai marcado como dado; com aviso ou conteúdo de fora, nada roda sozinho |
| OWASP LLM02 (informação sensível) | sigilo restrito liberado à IA sem a regra de tratamento no Brasil fica "em parte" |
| OWASP LLM06 (agência excessiva) | ações sem confirmação ou ações automáticas ativas ficam "em parte", com revisão periódica |
| OWASP LLM08 (vetores e busca) | controle embutido: acesso conferido no servidor antes de usar cada documento |
| OWASP LLM09 (desinformação) | conferência das citações com IA: atende; só regras: em parte; desligada: não atende |
| OWASP LLM10 (consumo sem limite) | orçamento mensal definido |
| LGPD art. 33 (transferência internacional) | regra "tudo no Brasil" ou nenhum modelo em uso fora do Brasil; só restritos no Brasil: em parte |
| LGPD art. 6º, III (necessidade) | retenção das conversas e memória pessoal aprovada pela pessoa |
| LGPD art. 6º, VI (transparência) | política de uso publicada, com aceite |
| LGPD art. 37 (registro das operações) | controle embutido: cada chamada à IA registrada sem conteúdo |
| LGPD art. 38 (RIPD) | sempre "em parte": aprovar o RIPD e registrar a base legal é ato fora do sistema |
| Supervisão humana | ações automáticas ativas ficam "em parte" |
| Avaliação e monitoramento | avaliação concluída nos últimos 90 dias e qualidade contínua ligada (uma das duas: em parte) |
| Prestação de contas | relatório mensal automático ligado |

- **Ao vivo:** a matriz é montada a cada abertura (ação `gov_matriz`, só para quem configura), sem gravar nada. Baixa em
  Markdown. As rodadas criadas pela otimização automática não contam como avaliação.
- **No relatório mensal:** seção "Conformidade (na data do relatório)" com o resumo e os itens pendentes.
- **No RIPD da plataforma:** coluna "Conformidade (matriz)" com o resumo de cada órgão que tem o módulo ligado.

**Limites conhecidos:** é apoio à gestão, não parecer jurídico. Confere só o que o SIGO configura; atos fora do sistema
(base legal, aprovação do RIPD, contratos com provedores) não são verificados. Itens do OWASP sem relação direta com o
módulo (LLM03 cadeia de suprimentos, LLM04 envenenamento de dados, LLM05 saída sem tratamento, LLM07 vazamento das
instruções) não entram na matriz.

### 6.28 Biblioteca do SIGO: kits prontos (aprimoramento C1)

O SIGO traz, no código (`shared/labBibliotecaSigo.ts`, versão 2 desde a rodada 4, seção 6.35), agentes, skills, pipelines e perfis prontos para o
trabalho do Ministério Público. Aparecem para todo órgão em *Agentes e skills*, antes dos itens da biblioteca da
plataforma; os ids começam por `sigo-` e têm prioridade sobre um item da plataforma com o mesmo id.

| Tipo | Itens |
|---|---|
| Agentes (14) | Triagem e plano; Analista de fatos; Fundamentação jurídica; Prazos e providências; Contratos e licitações; Parcerias e convênios; Improbidade e ANPC; Questões jurídicas; Contraditório (advogado do diabo); Verificador de citações; Planejador da peça; Revisor; Proteção de dados; Linguagem simples |
| Skills (21) | Parecer; Despacho; Ofício; Recomendação; Portaria de inquérito civil; Notificação; Resumo executivo; Linha do tempo; Checklist de contratação; Checklist de parceria; Matriz de improbidade; Minuta de ANPC; Relatório de diligência; Ação civil pública; Termo de ajustamento de conduta; Promoção de arquivamento; Recurso ou contrarrazões; Embargos de declaração; Anonimização; Linguagem simples; Resposta ao cidadão |
| Pipelines (10) | Parecer completo (pesquisa, fatos e fundamentação em paralelo, minuta, revisão); Análise de contratação; Análise de parceria ou convênio; Instauração de inquérito civil; Improbidade e ANPC; Ação civil pública; Termo de ajustamento de conduta; Promoção de arquivamento; Recurso ou contrarrazões; Resposta ao cidadão |
| Perfis (kits, 5) | Geral; Contratos e licitações; Parcerias e convênios; Improbidade e ANPC; Tutela coletiva |

- **Regras comuns dos agentes:** só o que está nas fontes, com [N]; norma fora das fontes só com "(conferir vigência e
  redação)"; nunca inventar número, data, valor, nome ou jurisprudência; separar fato de alegação; devolver síntese
  (ACHADOS, LACUNAS, CONFIANÇA), não o raciocínio. Improbidade é só a esfera civil e administrativa, nunca a penal.
- **Sem modelo e sem documento:** os agentes usam os modelos do orquestrador até o órgão escolher outros (D2); as
  skills não trazem documentos de referência.
- **Instalar:** em *Kits prontos do SIGO*, *Instalar e ligar* ou *Instalar desligado*; ou em *Copiar da biblioteca*,
  escolhendo perfis (o kit inteiro), agentes, skills ou pipelines, com a opção *Instalar já ligado*. A cópia leva o que
  cada item usa. Item que o órgão já tem (mesmo id) não duplica; se tudo já está, o servidor avisa. Auditado
  `LABORATORIO_BIBLIOTECA_COPIADA` com `ligado`.
- **Perfil "Tudo do órgão":** se o órgão ainda não tinha perfis, a primeira instalação de um perfil cria antes o perfil
  padrão "Tudo do órgão" com todos os itens, para nada do que já valia deixar de valer. A pessoa escolhe o kit no
  assistente (*Perfil*).
- A cópia é do órgão: mudar a biblioteca numa versão nova do SIGO não muda o que já foi instalado.

**Limites conhecidos:** os textos citam leis pela matéria e pedem conferência; não substituem a revisão de quem assina.
Um item do kit apagado pelo órgão pode ser instalado de novo. Com o kit inteiro e muitos itens próprios, os limites
do órgão (30 agentes, 50 skills, 20 pipelines, 10 perfis) podem barrar a instalação, com a mensagem do limite.

### 6.29 Contrato de saída dos agentes e contexto isolado (aprimoramento C2)

Todo agente (do órgão, da biblioteca ou de um passo de pipeline) devolve a resposta no mesmo formato, acrescentado às
instruções dele pelo sistema (`CONTRATO_SAIDA`):

- **ACHADOS:** itens curtos com [N]; quando a tarefa pede um texto (minuta, tabela, lista de correções), o texto inteiro.
- **LACUNAS:** o que falta ou precisa ser conferido.
- **CONFIANÇA:** alta, média ou baixa, com o motivo.

Efeitos:

- **Trilha:** "Agente X: confiança média; lacunas: …" depois de cada agente.
- **Orquestrador:** de cada nota vê primeiro a confiança e as lacunas e só o começo dos achados (`resumoNota`), o que
  ajuda a decidir se busca mais, delega de novo ou finaliza. O redator continua recebendo a nota inteira.
- **Contexto isolado:** o agente recebe a tarefa, o pedido e as fontes, **sem as notas dos outros agentes** (o que ele
  precisar vem na tarefa ou no passo do pipeline). Menos texto por chamada e menos contaminação entre agentes.
- **Pipelines sem repetição:** a saída de um passo anterior já citada por `{passo:ID}` na instrução não é anexada de
  novo ao fim (antes ia duas vezes ao modelo); as não citadas continuam anexadas.

Nota fora do formato (modelo fraco) continua valendo: vira achados, sem confiança na trilha.

### 6.30 Pipelines com condição e revisão final (aprimoramento C3)

- **Condição do passo** (do 2º em diante): *Sempre roda*; *Só se a saída do passo tiver o texto*; *Só se não tiver o
  texto*; *Só se o passo vier com confiança baixa* (lida do contrato de saída, seção 6.29). Olha um passo que já
  terminou (antes, e não no mesmo grupo "junto com o anterior"); o servidor recusa o contrário. Decidir não custa nada:
  nenhuma chamada à IA. Passo pulado aparece na trilha com o motivo e conta como saída vazia em `{passo:ID}`; a saída do
  pipeline é a do último passo que rodou.
- **Revisão final** (opção do pipeline): quando a pessoa roda o pipeline direto, a saída passa pela conferência das
  citações (como o órgão configurou, seção 6.21) e pelo crítico; abaixo da nota mínima ou com citação a conferir, o
  redator reescreve uma vez, mantendo a estrutura. A conferência fica na resposta como nas demais. Quando o orquestrador
  chama o pipeline, a saída vira nota e a resposta final já passa pelo crítico do esforço.
- Na biblioteca do SIGO, os pipelines de parecer, contratação, parceria, inquérito civil e improbidade vêm com revisão
  final; o de contratação pesquisa de novo se a análise vier com confiança baixa; todos terminam num passo do redator
  (a saída é a peça, não uma nota de agente).

### 6.31 Avaliação do roteamento (aprimoramento C4)

- Todo turno guarda a **rota**: os ids dos agentes, skills e pipelines do órgão que ele usou (campo `rota` do turno,
  só quando houve algum).
- No conjunto de avaliação (aba **Avaliação**), cada caso pode marcar a **rota esperada**: até 5 agentes, skills ou
  pipelines que o assistente deveria usar. Opcional; caso sem rota não entra na conta.
- Na rodada, cada caso mostra **Rota seguida** (parte da rota esperada que o turno usou, de 0 a 100%; usar itens a mais
  não tira ponto) e a lista de rodadas tem a coluna **Rota seguida** com a média. Medir não custa chamada à IA.
- Serve para ajustar descrições de agentes, skills e pipelines (é delas que o orquestrador escolhe) e conferir, depois,
  se a escolha melhorou. Limite: a otimização automática (seção 6.10, B5) mexe só nas instruções do assistente; ela não
  reescreve agentes nem skills.

### 6.32 Matriz com o OWASP para aplicações agênticas (aprimoramento C5)

A matriz de conformidade (seção 6.27) ganhou os 10 itens do **OWASP Top 10 para aplicações agênticas (2026)**, aplicados
ao orquestrador, aos agentes, às skills e aos pipelines:

| Referência | O que confere | Quando fica "Atende em parte" |
|---|---|---|
| ASI01 Sequestro do objetivo | conteúdo lido é material, nunca ordem; contexto isolado por agente (6.29) | — |
| ASI02 Uso indevido de ferramentas | agentes só leem o acervo; ações são propostas confirmadas | há ação sem confirmação |
| ASI03 Identidade e privilégio | acesso de quem pergunta; ação automática em nome de pessoa responsável | — |
| ASI04 Cadeia de suprimentos | agentes, skills e pipelines são configuração do órgão; nada é baixado na hora | há conector ligado |
| ASI05 Execução de código | o assistente não executa código | — |
| ASI06 Memória e contexto | memória só com aprovação; cache confere acesso e versão das fontes | — |
| ASI07 Comunicação entre agentes | só dentro do servidor, pelo orquestrador, como material resumido | — |
| ASI08 Falhas em cascata | teto por resposta, limite de rodadas, uma reescrita, botão parar | sem orçamento mensal |
| ASI09 Confiança da pessoa | fontes, trilha, confiança dos agentes, citação sem apoio marcada | conferência sem IA |
| ASI10 Agentes fora de controle | registro por agente, desligar na hora, avaliação da rota (6.31) | — |

O cabeçalho da matriz baixada cita, como comparação, normas de IA de outros ramos do MP (Resolução Conjunta PGJ/CGMP
6/2025 do MPMG e Recomendação CMPF 1/2026 do MPF), com a ressalva de conferir vigência e redação. Não foi encontrada
resolução do CNMP sobre IA até 03/12/2026; quando houver, ela entra como item da matriz.

### 6.33 Perfis por lotação ou pessoa (aprimoramento C6)

- No editor de perfil (Agentes e skills > Perfis), **Quem vê este perfil**: unidades (lotação, de Estrutura e equipes) e
  pessoas do órgão. Sem nada marcado, todos veem (como antes). Marcado, só quem está numa das unidades ou foi escolhido
  vê o perfil na conversa e pode usá-lo. A lista mostra o selo *Restrito*.
- O **perfil padrão é sempre para todos**: o servidor recusa padrão restrito e exige ao menos um perfil aberto. Quem
  não vê o perfil pedido (por exemplo, numa conversa antiga ou depois de mudar de unidade) cai no padrão, com aviso na
  trilha. Ação automática segue a pessoa responsável; a avaliação, quem a roda.
- A conferência é no servidor, a cada pergunta (unidades ativas em que a pessoa é membro). Pacote e biblioteca levam o
  perfil sem unidades e pessoas, que são do órgão.

### 6.34 Checagem da peça sem IA e skill da peça final (aprimoramento D1)

Ideia do Lexio (as "quality rules" de cada tipo de peça): regras simples, conferidas por código, sem chamada à IA.

- **Regras de checagem** (skill, editor *Regras de checagem*, até 15): *Deve ter* ou *Não pode ter* um texto, com o
  motivo. Vários termos aceitos separados por "|" (basta um); a comparação ignora acentos e maiúsculas. Só texto: o
  servidor recusa `<`, `>`, `{` e `}`. Exemplo da skill Ação civil pública: deve ter "7.347", "art. 129|artigo 129",
  "DOS FATOS", "DOS PEDIDOS|DO PEDIDO", "valor da causa".
- **Leis revogadas:** em toda checagem, citar a Lei 8.666/1993, a Lei 10.520/2002 ou a Lei 12.462/2011 gera **aviso**
  (não falha), porque ainda valem para contratos regidos por elas (`REVOGADAS` em `shared/labChecagem.ts`).
- **Quando roda:** na resposta final que usou skills com regras, e na saída de um pipeline. O resultado entra na trilha
  como conferência ("Checagem da peça: tudo certo." ou "falta X (motivo) [skill Nome]"). Falha junta-se aos motivos da
  reescrita: no pipeline com *Revisão final*, e no orquestrador quando o crítico está ligado; o redator reescreve uma vez
  e a peça é checada de novo. Sem crítico nem revisão final, a falha só aparece na trilha.
- **Skill da peça final** (pipeline, campo opcional): a skill entra no passo do redator (estrutura, modelo de saída) e
  as regras dela são checadas na saída. Pacote e biblioteca levam a ligação; instalar um pipeline da biblioteca traz a
  skill junto.

**Limites:** é conferência de presença de texto, não de mérito (achar "7.347" não prova que a lei foi bem aplicada). A
skill exportada em SKILL.md (padrão aberto) não leva as regras de checagem, que são do SIGO.

### 6.35 Biblioteca do SIGO versão 2 (aprimoramento D2)

Fontes pesquisadas em 03/12/2026 e o que entrou de cada uma (o texto foi reescrito para o MP e para o SIGO; nada foi
copiado como está):

| Fonte | O que entrou |
|---|---|
| Lexio (agentes da v3 e módulos por tipo de peça) | agentes Questões jurídicas, Contraditório, Verificador de citações e Planejador da peça; estrutura das peças de ação civil pública e recursos; regras de checagem (D1); supervisor (D3) |
| Cofrito (orquestrador, crítico de 4 eixos, pesquisa) | já era a base do Laboratório (orquestrador, crítico, conferência); nada novo |
| claude-for-legal (Anthropic, Apache-2.0) | convenções das skills: "Esta skill não faz" e "Próximos passos" ao fim; linha do tempo com relevância 🔴🟡⚪, versões divergentes marcadas sem escolher uma, lacunas e prazos que correm |
| Outras coleções de skills jurídicas (awesome-legal-skills, claude-legal-skill, advogado-especialista) | conferidas; o que tinham de útil (revisão de contrato, estrutura de peça) já estava coberto |

Itens novos (ids `sigo-`):

- **Agentes (4):** Questões jurídicas (preliminares primeiro: atribuição, legitimidade, competência, prescrição; depois
  mérito, com prejudicialidade); Contraditório (simula a defesa: fraqueza, risco processual, contra-argumento, reforço;
  as 3 vulnerabilidades mais graves); Verificador de citações (lei, precedente e doutrina; troca o duvidoso por linguagem
  prudente; não acrescenta citação); Planejador da peça (seções e linha de raciocínio premissa, desenvolvimento,
  aplicação e conclusão).
- **Skills (5) com regras de checagem:** Ação civil pública; Termo de ajustamento de conduta; Promoção de arquivamento
  (remessa ao Conselho Superior); Recurso ou contrarrazões (prazo em dobro do MP); Embargos de declaração. A Linha do
  tempo foi refeita (relevância, divergências, lacunas) e o Parecer ganhou checagem de ementa e conclusão.
- **Pipelines (4), todos com revisão final e skill da peça:** Ação civil pública (questões; fatos; fundamentação;
  contraditório e citações em paralelo; plano; inicial); TAC; Promoção de arquivamento; Recurso ou contrarrazões. Os
  pipelines de parecer e de inquérito civil passaram a ter skill da peça (Parecer; Portaria de inquérito civil).
- **Perfil (kit) Tutela coletiva**, e o kit Geral ganhou Questões jurídicas e Verificador de citações.

Órgão que já instalou um kit fica com a cópia que tem (seção 6.28); os itens novos aparecem para instalar.

**Ficou de fora:** as 18 áreas do Lexio fora da atuação do CAOCIPP (penal, trabalho, família etc.); a entrevista inicial
de perfil do claude-for-legal (o SIGO já tem perfis e memória do órgão); integração entre agentes de sistemas diferentes
(A2A). Os textos citam normas pela matéria e pedem conferência de vigência e redação; não substituem a revisão de quem
assina.

### 6.36 Nova tentativa no modelo reserva (aprimoramento D3)

Ideia do supervisor do Lexio, sem chamada extra para decidir: quando um agente responde **fora do contrato de saída**
(sem CONFIANÇA, seção 6.29) e tem um segundo modelo na lista, o sistema avisa na trilha ("a resposta veio fora do
formato; tentando de novo com o modelo reserva") e chama o reserva uma vez. Fica a resposta do reserva se ela vier no
formato; senão, a primeira. Custa uma chamada a mais só nesse caso; agente com um modelo só segue como antes.

### 6.37 Pergunta de esclarecimento (rodada 5, E1)

Do classificador de intenção do Lexio e do Cofrito, sem chamada própria: no **primeiro passo** do turno, o orquestrador
conhece a ação `{"acao":"perguntar","pergunta","opcoes"}` e pode devolver uma pergunta curta, com até 4 opções, em vez
de pesquisar um pedido ambíguo. O turno termina `concluido` com a pergunta como resposta e o campo
`esclarecimento: {pergunta, opcoes}`; o redator não é chamado (uma chamada de IA no turno). Na conversa, as opções viram
botões no último turno (`[data-esclarecimento]`); clicar envia a opção como novo pedido. A pessoa também pode responder
com as próprias palavras.

Travas, no servidor: só no passo 1; nunca duas perguntas seguidas (se o turno anterior foi um esclarecimento, a ação nem
é oferecida); não vale em pipeline, avaliação, automação nem em turno com ação automática. O órgão desliga em
Assistente, "Economia e proteção" (`config.esclarecer`, padrão ligado). Trilha: evento `esclarecimento`.

### 6.38 Fora do escopo, sem IA (rodada 5, E2)

Dos guardrails do Cofrito. Em Assistente, "Economia e proteção", o órgão lista até 40 termos (3 a 60 caracteres) e uma
mensagem (até 600). O pedido que tiver um termo, como **palavra ou expressão inteira** (acento e maiúscula não importam;
pedaço de palavra não casa), recebe a mensagem na hora, com a marca "(Resposta definida pelo órgão, sem uso de IA.)", sem
nenhuma chamada. O turno guarda `fora_escopo: <termo>`. Lista vazia (padrão): nada é barrado aqui. Não vale em
avaliação nem automação. É um filtro de economia, não de segurança: os limites de escopo das instruções e a matriz de
governança continuam valendo para o que passar.

### 6.39 Pseudonimização reversível (rodada 5, E3)

Do anonimizador do Cofrito, com volta. Com `config.pseudonimizar` ligado (padrão desligado), toda chamada de IA do turno
(orquestrador, compactador, pesquisador, agentes, redator e crítico) passa por `pseudonimizar` (`shared/labSeguranca.ts`):
CPF, CNPJ, e-mail e telefone viram `[CPF_1]`, `[CNPJ_2]`, `[EMAIL_3]`, `[TEL_4]` no sistema e nas mensagens; a resposta
(inclusive o texto ao vivo) passa por `restaurar`. O mesmo dado recebe a mesma marca no turno inteiro; o mapa vive só na
memória do servidor durante o turno e não é gravado. Marca que a IA inventar fica como veio; marca que já estava no
texto da pessoa é reescrita ("(CPF 1)") para não virar dado de outra pessoa. A trilha registra quantos dados e de que
tipos foram trocados (evento `seguranca`), nunca os valores.

**Nomes de pessoas e endereços** (onda 4 da pesquisa de repositórios): com o serviço de IA local no ar
(`sigo-ia-local`, [SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md)), o texto passa antes pelo reconhecimento de
entidades no próprio projeto e pessoas e endereços viram `[NOME_n]` e `[END_n]`, com volta na resposta. Organizações e
lugares ficam. Sem o serviço, nomes não são trocados.

Limites, ditos na tela: o reconhecimento de nomes erra (nome raro, em minúsculas ou que é palavra comum), e nada é
trocado em imagens e anexos lidos como imagem; a busca por sentido envia o texto da busca ao modelo de embedding sem
troca (com o modelo da IA local, o texto não sai do projeto); a análise do
acervo (resumo, extração) não usa este recurso. Dado pseudonimizado continua sendo dado pessoal para a LGPD: o recurso
reduz a exposição ao provedor, não dispensa o RIPD nem a regra do sigilo restrito (D4).

### 6.40 Temperatura por agente (rodada 5, E4)

Do Lexio, que fixa temperatura por agente (extrair e conferir em 0,1; redigir mais alto). `Agente.temperatura` (0 a 1,
uma casa; vazio = padrão do assistente, 0,3) é escolhida no editor do agente e enviada ao provedor só nas chamadas desse
agente. Modelos de raciocínio que ignoram temperatura seguem ignorando.

### 6.41 Crítico por eixos (rodada 5, E5)

Do avaliador de qualidade do Lexio. O crítico devolve
`{"nota","eixos":{"fidelidade","citacoes","completude","clareza"},"problemas"}`. A nota que vale é limitada pelo pior dos
dois eixos críticos (**fidelidade** às fontes e **citações**): resposta bem escrita mas infiel não passa. Sem `nota`,
vale a média dos eixos, com o mesmo limite. O formato antigo (só nota) continua aceito. A trilha mostra
"nota 6/10 (fidelidade 6, citações 7, completude 8, clareza 9)". Nenhuma chamada a mais.

### 6.42 Biblioteca do SIGO versão 3 (rodada 5, E7)

Os papéis que faltavam ao orquestrador, tirados da equipe do Lexio (intérprete do pedido, arquiteto de prompts,
refinador de tese, auditor) e do Cofrito (provas e dados), reescritos para o Ministério Público. A biblioteca passa a
ter **22 agentes, 33 skills, 15 pipelines e 6 kits** (`VERSAO_BIBLIOTECA_SIGO = 3`). Nada muda sozinho no órgão: quem
já instalou um kit continua com a sua cópia; os itens novos aparecem na biblioteca para copiar.

| Agente novo | Quando o orquestrador o chama | Temperatura |
|---|---|---|
| Intérprete do pedido | Pedido longo ou misturado: vira briefing (objetivo, peça, fatos dados, o que falta, termos de busca) | 0,1 |
| Arquiteto de instruções | Tarefa a dividir: escreve a instrução de cada passo (papel, contexto, tarefa, formato, limites, pronto quando) | padrão |
| Analista de provas | Fato por fato: prova, força, prova contrária e diligência que falta | 0,1 |
| Analista de dados e tabelas | Valores e séries: transcreve, mostra a conta, compara e aponta diferenças | 0 |
| Comparador de documentos | Edital e contrato, contrato e aditivo, versões: o que mudou e a relevância | 0,1 |
| Refinador de tese | Depois do contraditório: acolhe ou rejeita cada crítica e entrega a tese mais forte | 0,4 |
| Auditor final | Antes de entregar: fidelidade, citações, coerência, dados pessoais, compromissos; dá o veredito | 0 |
| Curador de teses | Extrai entendimentos reutilizáveis em fichas (título, enunciado, fundamento, quando se aplica) | 0,2 |

Os 14 agentes anteriores também ganharam temperatura pelo papel (conferir e extrair em 0 a 0,2; contraditório em 0,6;
linguagem simples em 0,5); fundamentação e planejador da peça seguem no padrão. O órgão muda no editor (6.40).

**Skills novas (12):** nota técnica, informação, ata de reunião ou audiência, quadro comparativo, matriz de provas,
roteiro de oitiva, plano de investigação, relatório de dados, ementa, ficha de tese, perguntas e respostas e briefing
do caso. Nota técnica, ata, plano de investigação e ficha de tese têm checagem sem IA (6.34).

**Pipelines novos (5):** Peça em quatro fases (entender o pedido, pesquisar, fatos e questões, fundamentar,
contraditório, refinar a tese e redigir; 8 passos, o mais caro da biblioteca); Análise de provas; Plano de
investigação; Relatório de dados; Nota técnica.

**Kit novo:** Investigação e provas (SIGO). Os kits Geral, Contratos, Parcerias, Improbidade e Tutela coletiva receberam
os papéis novos que lhes servem.

**Limites do órgão:** subiram para **30 agentes e 50 skills** (pipelines 20 e perfis 10, como antes), para caber a
biblioteca inteira e ainda sobrar espaço para itens próprios. O catálogo que o orquestrador lê traz só nome e "quando
usar" dos itens ligados e do perfil da pessoa; ligar tudo de uma vez aumenta o custo de cada pergunta, por isso o
caminho recomendado continua sendo instalar o kit da área.

### 6.43 Banco de teses (rodada 5, E6)

Do banco de teses do Lexio, sem estrutura nova: **uma tese é um documento de texto do Acervo**, na coleção "Teses".
Assim a busca (palavras e sentido), a citação [N] com link, o acesso, o histórico, a lixeira e a cota já são os do
acervo, e o assistente encontra a tese em pedidos parecidos pelo `buscar_acervo` de sempre.

- **Tela:** abaixo de uma resposta concluída, "Guardar tese" abre o texto para a pessoa rever (título e texto; a tela
  pede para tirar nomes, números de processo e dados do caso) e salva. Não aparece em conversa compartilhada (leitura),
  na janela compacta do Agente na tela, em pergunta de esclarecimento nem em resposta fora do escopo.
- **Servidor:** `laboratorioAcervo`, ação `tese_guardar` `{titulo, texto, fontes?}`. `teseLimpa` (`shared/labAcervo.ts`)
  exige título de 5 a 200 caracteres e texto de 40 a 12.000; o conteúdo vira `# título` + texto em Markdown e segue o
  caminho do envio comum (cota, repetido por hash, histórico, fila automática da IA). O documento recebe a etiqueta
  `tese` e a coleção marcada `banco_teses: true` em `labColecoes`, criada na primeira tese (com auditoria) e única por
  órgão; o curador pode renomeá-la.
- **Quem pode:** quem tem "Enviar ao acervo" ou "Curar o acervo", com o Acervo ligado (`estado.pode.guardar_tese`).
  Quem só usa o assistente não vê o botão e o servidor recusa.
- **Sigilo:** `fontes` são os documentos do acervo citados na resposta. Se algum tem acesso restrito, a tese nasce com
  acesso **restrito** (quem guardou e quem cura o acervo) e a tela avisa; sem isso, vale o acesso padrão do órgão. A
  pessoa já vê essas fontes e já pode enviar arquivos: a regra evita o vazamento por descuido, não substitui a revisão.
- **Extração assistida:** o agente "Curador de teses" e a skill "Ficha de tese" (6.42) produzem a ficha no formato do
  banco; a pessoa revisa e guarda. Nada é guardado sozinho (D6).

**Ficou de fora:** tela própria de teses (a coleção "Teses" do Acervo já lista, busca, edita e exclui); contagem de uso
por tese. O aviso de tese parecida veio na rodada 6 (6.45).

### 6.44 Resumo do documento em cada trecho (rodada 6, F1)

Da recuperação contextual (*contextual retrieval*), na forma que não custa chamada de texto: com a opção ligada, o
texto que vira vetor é **título + resumo do documento + trecho**. O resumo é o que a análise já produziu
(classificação e ementa, `textoDaAnalise`, até 600 caracteres). Um trecho do meio de um relatório, que não repete o
assunto, passa a ser achado pelo assunto do documento.

- **Onde liga:** Painel Administrativo › Acervo › IA do acervo › Busca por sentido, "Incluir o resumo do documento
  em cada trecho" (`labConfig/{órgão}.vetores.contexto`, desligado por padrão). Quem tem "Configurar o Laboratório".
- **Custo:** nenhuma chamada nova; cada vetorização gasta cerca de 15% a mais de tokens de entrada (a estimativa usa
  margem 1,3 em vez de 1,15, `margemVetores`). Ao ligar, os documentos já vetorizados **que têm análise** voltam à
  fila só para os vetores, com a estimativa de custo antes de salvar (a mesma confirmação da troca de modelo).
  Desligar não refaz nada: os vetores com resumo continuam valendo.
- **Servidor:** `textoParaVetor` (`shared/labTrechos.ts`); `vetorizarDoc` recebe `contexto`; o documento guarda
  `vetores.contexto: true` quando foi vetorizado com resumo. A consulta da busca não muda.
- **Limites:** documento sem análise (sem analista configurado, ou análise em lote ainda não colhida) é vetorizado sem
  resumo e só ganha o resumo quando a opção for salva de novo depois da análise. O resumo é o do documento inteiro,
  igual em todos os trechos; o contexto escrito por IA para cada trecho ficou de fora (uma chamada de texto por trecho).
  Ganho não medido no SIGO: use os casos de teste da aba Avaliação para comparar antes e depois.

### 6.45 Aviso de tese parecida (rodada 6, F2)

Ao guardar uma tese (6.43) com a busca por sentido ligada, o servidor compara o texto com o acervo
(`buscarSentido`, uma chamada de vetor, cobrada de quem guarda). Se houver tese (etiqueta `tese`) a até 0,25 de
distância (`LIMIAR_TESE_PARECIDA`) **que a pessoa pode ver**, `tese_guardar` devolve `{parecidas: [{id, titulo}]}` (até
3) e não guarda. A tela mostra os títulos e o botão vira "Guardar mesmo assim" (`mesmo_assim: true`).

- Sem modelo de busca por sentido, sem orçamento ou com falha do provedor, não há aviso e a tese é guardada.
- Tese restrita que a pessoa não vê nunca aparece no aviso.
- Só compara com teses já vetorizadas (a recém-guardada entra depois de passar pela fila).

### 6.46 Pastas da rede no acervo

Para não enviar ao SIGO milhares de arquivos (GB ou TB), o acervo pode indexar uma pasta da rede **no lugar**: o original
fica na pasta, e só o texto extraído e os metadados entram no SIGO. Pedido do Flavio de 03/12/2026 (opção A do estudo
"Acervo sem upload"; a opção B, Google Drive, está na seção 6.49).

- **Configuração** (*Painel Administrativo › Acervo › Pastas da rede, `configure_laboratorio`, até 20 por órgão):
  nome, **computador pareado** que lê a pasta (Conector de PC, 6.17), **caminho** completo nesse computador
  (`\\servidor\acervo`, `Z:\Acervo` ou `/mnt/acervo`; não muda depois de criada), subpastas do 1º nível como coleções
  (padrão ligado; usa a coleção do órgão de mesmo nome, se houver), quem vê (todo o órgão ou só quem cura), etiquetas,
  fora da IA e análise da IA (desligada por padrão; custo em nome de quem salvou). Regras em `labPastas` (negada ao
  navegador), regras puras em `shared/labPastas.ts`, servidor em `laboratorio/pastas.ts`. Salvar, excluir e cada leitura
  com mudança ficam na auditoria (`LABORATORIO_PASTA_SALVA`, `LABORATORIO_PASTA_EXCLUIDA`, `LABORATORIO_PASTA_VARRIDA`,
  esta em nome da pessoa dona do computador).
- **Leitura pelo conector:** o conector lê as pastas ao ligar, a cada 15 minutos (`--intervalo-acervo`) e quando a
  configuração pede (*Ler agora* e salvar gravam `acervo_pedido_em` no computador; o `buscar` de cada 10 s devolve o
  valor, sem leitura a mais). A pasta precisa estar **autorizada no próprio computador** (`pastas adicionar`), como nos
  scripts: o servidor não abre pasta nenhuma sozinho. O conector varre a pasta (sem atalhos, ocultos, temporários do
  Office `~$`, `.git`/`AppData` e afins, nem arquivos sensíveis), aceita os tipos do acervo, compara tamanho e data de
  cada arquivo com o que já mandou (lista local `acervo-ID.json` ao lado da configuração) e, para o que é novo ou
  mudou, **extrai o texto ali mesmo** com o mesmo extrator do servidor (`laboratorio/extrair.ts`: PDF com texto, Word,
  ODT, planilhas, apresentação, HTML, RTF e texto) e manda em lotes de até 40 arquivos ou 4 MB (`acervo_enviar`).
  Arquivo acima de 100 MB, imagem e PDF digitalizado entram **só pelo nome**, com aviso. Sem a lista local (computador
  trocado) ou depois de o SIGO limpar a pasta (`geracao`), o conector pede a lista ao SIGO (`acervo_conhecidos`) e nada é
  reenviado sem necessidade.
- **No acervo:** cada arquivo vira um item em `labDocs` (id `pasta_{regra}_{hash do caminho}`) com `pasta: {regra_id,
  nome, rel, caminho, assinatura, dispositivo_id}`, `enviado_por_uid: 'pasta'`, `original_path: null` e o texto em
  `laboratorio/{org}/acervo/{id}/pasta/texto.json.gz`. Busca por palavras, por sentido (vai à fila de vetores se houver
  modelo e a pasta não está fora da IA) e análise seguem o acervo. O item não se edita nem se exclui no acervo (muda na
  pasta); *Original* mostra o caminho com **Copiar o caminho**. Filtro de origem *Pastas da rede*.
- **Mudanças:** arquivo mudado é refeito (texto, trechos, IA); arquivo que sai da pasta vai para a **lixeira** do acervo
  (`acervo_remover`) e volta se reaparecer. Mudar acesso, etiquetas, IA ou coleções marca a regra `pendente` e a rotina
  `laboratorioFilaAcervo` reaplica nos itens (`manterPastas`, em páginas). Desligar ou excluir a pasta tira do acervo
  tudo o que veio dela (a rotina apaga em lotes); nada muda na pasta da rede.
- **Segurança:** o computador se identifica pelo token (6.17) e cada chamada confere de novo órgão, emergência,
  Conector ligado, a pessoa dona com *Usar o assistente*, Acervo ligado e se a pasta é **deste** computador. O caminho
  relativo que chega é conferido (sem `..`, sem absoluto, só tipos do acervo) e o texto é refeito no formato do acervo,
  com limite de 3 milhões de caracteres por arquivo. A cota da plataforma de documentos por órgão vale também aqui.
- **Limites:** sem OCR de PDF digitalizado e de imagem (o leitor de imagens da IA precisa do original); gravar na pasta
  pelo SIGO fica para uma próxima etapa (abrir o original: seção 6.47). O conector lê com as
  permissões de quem está logado no computador; se o computador desliga, a pasta só deixa de ser atualizada. Um arquivo
  aberto e mudado durante a leitura entra na próxima. Leitura de pastas com centenas de milhares de arquivos não foi
  medida (a varredura percorre a pasta inteira a cada 15 minutos, o que custa disco e rede local, não o SIGO).
- **Teste:** `functions-v2/test/labPastas.test.js` e `scripts/e2e-laboratorio-pastas.mjs` (conector de verdade sobre uma
  pasta temporária, nos emuladores e na tela).

### 6.47 Buscar o original de uma pasta da rede

Quem está longe da rede (ou num computador sem acesso à pasta) pode pedir o arquivo original de um item de pasta pelo
próprio SIGO. **Opção do administrador, por pasta:** *Permitir buscar o original pelo SIGO* (`permitir_original`,
desligada por padrão) no editor da pasta (6.46). Sem ela, o item só mostra o caminho.

- **Pedido:** no item do acervo, **Buscar o original** (`laboratorioAcervo` `pedir_original`; o acesso ao item é o do
  acervo). O servidor confere que a pasta está ligada, permite e o arquivo tem até 20 MB (`ORIGINAL_MAX_BYTES`), grava o
  pedido em `labDispositivos/{computador}/originais/{doc}`, marca `original_pedido_em` no computador e
  `pasta.original_pedido` no item, e audita `LABORATORIO_PASTA_ORIGINAL_PEDIDO`. A tela confere de 4 em 4 segundos
  enquanto o pedido está aberto.
- **Envio pelo conector (1.2.0):** o `buscar` de cada 10 s devolve `original_pedido_em`; quando muda, o conector pede a
  lista (`acervo_originais`), confere que a pasta está **autorizada no próprio computador**, que o arquivo fica dentro
  dela e não é sensível, e manda o arquivo (`acervo_original`, base64) ou o motivo de não mandar ("O arquivo não está
  mais na pasta."). O comando `acervo` do conector também atende os pedidos.
- **Cópia temporária:** o SIGO guarda em `laboratorio/{org}/acervo/{id}/pasta/original` (compactada como os demais
  originais) por **24 horas** (`ORIGINAL_HORAS`, `pasta.original_expira_em`). Nesse prazo o item mostra *Original
  disponível no SIGO até…* e os botões *Original*/*Leitura* funcionam (download pelo servidor, `entregar`); cada
  download é auditado (`LABORATORIO_PASTA_ORIGINAL_BAIXADO`). Depois, a rotina `manterPastas` apaga a cópia do Storage e
  o item volta a ter só o caminho. Arquivo mudado na pasta apaga a cópia antiga na leitura seguinte. Se a pasta deixa de
  permitir, o download é recusado mesmo dentro do prazo.
- **Limites:** o computador da pasta precisa estar ligado (o pedido espera; não vence sozinho); arquivo acima de 20 MB
  só pelo caminho.
- **Teste:** `scripts/e2e-laboratorio-pastas.mjs` (passo 9b e a tela: pedido, envio, download, erro, vencimento).

### 6.48 Instalador do Conector de PC sem administrador

Para qualquer pessoa instalar o Conector de PC (6.17) sem a TI e sem senha de administrador. Tudo fica na pasta da
pessoa; nada vai para `Arquivos de Programas`, registro da máquina ou serviço do sistema.

- **Na tela** (*Perfil › Meus computadores › Instalar em um computador*; antes ficava em Laboratório › Automação): o SIGO gera o código e
  reconhece o sistema pelo navegador (`src/lib/instaladorConector.js`; dá para trocar entre Windows, Mac e Linux).
  - **Windows:** botão *Baixar o instalador* entrega `Instalar Conector do SIGO.cmd`, montado no navegador com o
    endereço do site, o código e o endereço do `laboratorioPC`. Duplo clique: o `.cmd` baixa
    `/laboratorio/instalar.ps1` do próprio SIGO e o roda com `-ExecutionPolicy Bypass` (vale só para aquele processo,
    sem administrador).
  - **Mac e Linux:** uma linha para colar no Terminal (`curl … /laboratorio/instalar.sh | sh -s -- --site … --codigo …
    --servidor …`). No Mac, a linha evita o bloqueio do Gatekeeper a arquivos `.command` baixados.
  - Só entram no instalador valores com forma conhecida (código de 8 letras e números, endereços sem aspas nem espaços).
- **O que o instalador faz** (`public/laboratorio/instalar.ps1` e `instalar.sh`, servidos pelo site):
  1. usa o Node.js do computador (22 ou mais novo, desde a 1.9.0) ou baixa o **Node.js portátil oficial** (24.23.0, de
     `nodejs.org`), **conferido pelo SHA-256** fixado no script; arquivo que não confere é apagado e nada é instalado;
  2. baixa o conector do site do SIGO para `%LOCALAPPDATA%\SIGO\Conector` (Windows), `~/Library/Application
     Support/SIGO Conector` (Mac) ou `~/.local/share/sigo-conector` (Linux);
  3. pareia com o código (vencido: a mensagem pede outro código, e rodar de novo reaproveita o Node.js baixado);
  4. pergunta, uma a uma, as **pastas da rede que o SIGO deu a este computador** (`pastas pedidas`, 6.46) e abre a janela
     de escolher a pasta de trabalho (Windows e Mac; no Linux, `zenity` ou o teclado);
  5. liga o conector **escondido**, agora e ao entrar na sessão: atalho em *Inicializar* (Windows), LaunchAgent do
     usuário (Mac), serviço `systemd --user` ou, sem ele, autostart da sessão (Linux). O `iniciar` atualiza o conector
     do site a cada início, religa em 30 s se ele cair, roda uma vez só (Windows) e para de vez se o computador for
     revogado (saída 2). Registro em `conector.log`.
- **Depois:** Windows ganha no menu Iniciar a pasta *SIGO* com *autorizar pasta*, *ligar* e *remover*; Mac e Linux
  usam o instalador salvo (`sh …/instalar.sh --pastas` ou `--remover`, o caminho aparece no fim da instalação).
  Pasta autorizada vale sem reiniciar (o conector relê a lista a cada busca). *Remover* para o conector e apaga a
  pasta do programa e a configuração; o computador também deve ser revogado no SIGO.
- **Rede com proxy que pede login** (erro 407, ex.: McAfee Web Gateway; desde o conector 1.5.0): o `.cmd`, o
  `instalar.ps1` e o `iniciar.ps1` entram no proxy com a conta já logada no Windows
  (`DefaultNetworkCredentials`). O instalador pergunta ao Windows qual é o proxy para o endereço do conector (também
  quando vem de arquivo PAC) e o passa ao `parear` (`--proxy URL`, ou `nenhum` para limpar); com proxy gravado, o
  conector chama o SIGO pelo `curl.exe` do Windows com `--proxy-anyauth --proxy-user :` (NTLM ou Kerberos da conta
  logada), porque o Node.js não faz esse login. Os scripts de web do conector (6.17) não passam pelo proxy.
- **Limites:** se a rede bloquear `nodejs.org`, o computador precisa de Node.js 22+ instalado (a TI pode liberar o
  endereço). Proxy que pede usuário e senha digitados (e não a conta do Windows) ou que bloqueia o site por categoria
  continua barrando: a TI libera `sigo-caocipp.web.app`, o endereço do conector e `nodejs.org`. Mac e Linux não
  descobrem o proxy sozinhos. Política de grupo do Windows que proíbe PowerShell ou scripts acima do processo (`MachinePolicy`)
  impede o instalador. O SmartScreen pode avisar ao abrir o `.cmd` baixado. No Mac, o macOS pode pedir permissão para o
  Node.js ler pastas protegidas (Documentos, rede). No Linux, `systemd --user` para quando a pessoa sai da sessão.
  O `instalar.ps1` **não roda no ambiente de testes** (sem Windows): conferido o arquivo `.cmd` gerado (teste de
  unidade e tela); o `instalar.sh` roda de verdade no teste. O caminho pelo proxy é testado com um proxy falso local
  (o `curl` do Linux no lugar do `curl.exe`); o login NTLM ou Kerberos real só se confere numa rede com proxy.
- **Teste:** `src/lib/instaladorConector.test.js` e `scripts/e2e-laboratorio-instalador.mjs` (Linux sem Node.js: baixa e
  confere o Node.js, pareia, autoriza a pasta da rede pedida pelo SIGO, liga, reinstala sem duplicar, remove; tela
  com o `.cmd` baixado e a linha do Mac).

### 6.49 Pastas do Google Drive no acervo

Uma pasta do Google Drive entra no acervo como uma pasta da rede (6.46), sem computador nem conector: o **servidor do
SIGO** lê a pasta pela conta do Google que o órgão conectou. Só leitura (escopo `drive.readonly`): o SIGO não cria,
muda, move nem apaga nada no Drive.

- **Uma vez, na plataforma** (*Administração da plataforma › Laboratório › Google Drive*, `platformLaboratorioGoogle`):
  o super-admin cadastra o **cliente OAuth** do Google (ID terminado em `.apps.googleusercontent.com` e a chave
  secreta, cifrada no cofre e nunca devolvida à tela). A tela mostra os passos no Google Cloud e o **endereço de
  retorno** a cadastrar: `{site}/laboratorio/google-retorno.html`. Sem esse cadastro, o órgão vê "Ainda não disponível".
- **No órgão** (*Painel Administrativo › Acervo › Pastas da rede, quem tem `configure_laboratorio`): *Conectar com o
  Google* abre a janela de login do Google (PKCE; `access_type=offline`). A página de retorno devolve o código à tela
  do SIGO (`BroadcastChannel`, pois a página do Google corta o vínculo entre as janelas, e `postMessage` como reserva),
  e o servidor troca o código: exige o acesso permanente (`refresh_token`) e a permissão de ver o Drive, guarda o
  refresh token **cifrado** em `labChaves/{org}__google_drive`, com o e-mail da conta e quem conectou (D5). O pedido de
  conexão (`labDriveEstados`) vale uma vez, por 10 minutos, só para quem o iniciou. *Desconectar* revoga no Google e
  apaga a conexão. Acesso revogado ou vencido aparece em vermelho com *Conectar de novo*.
- **Pasta:** *Nova pasta › Google Drive*, cola o link da pasta (ou o id) e *Conferir* mostra o nome da pasta que a conta
  conectada vê; o resto da regra é igual ao da pasta da rede (coleções por subpasta, acesso, etiquetas, fora da IA,
  análise). A origem de uma pasta não muda depois de salva.
- **Leitura** (`varrerDrive` em `laboratorio/pastas.ts`; Drive em `laboratorio/drive.ts`, regras puras em
  `shared/labDrive.ts`): a rotina `laboratorioFilaAcervo` lê cada pasta a cada 15 minutos (e logo depois de salvar, ou
  na hora com *Ler agora*). Lista a pasta e as subpastas (até 20 níveis e 20.000 arquivos), baixa **só o que é novo ou
  mudou** (data, tamanho, conteúdo ou versão), extrai o texto no servidor (`extrair.ts`, o mesmo do envio) e grava o
  item como os da pasta da rede, com o link do arquivo no Drive. Documentos, Planilhas e Apresentações do Google são
  exportados em `.docx`, `.xlsx` e `.pptx` (até 10 MB); arquivo comum até 50 MB (maior entra só pelo nome).
  Formulários, desenhos, `.zip` e tipos que o acervo não aceita ficam de fora. Nome repetido na mesma pasta ganha o
  começo do id. Arquivo que saiu da pasta vai para a lixeira do acervo (só com a lista completa). Uma leitura por vez
  por pasta; o que não couber no tempo fica para a próxima rodada. Cada leitura com mudança é registrada na auditoria
  em nome de quem conectou.
- **Original:** nada do arquivo fica guardado no SIGO. *Original* baixa o arquivo do Drive **na hora**, pela conexão do
  órgão, para quem pode ver o item (auditado: `LABORATORIO_DRIVE_ORIGINAL_BAIXADO`); *Abrir no Google Drive* abre o
  arquivo no Drive (lá vale a permissão da própria pessoa no Google).
- **Auditoria:** `PLATFORM_LABORATORIO_GOOGLE_SALVO`, `PLATFORM_LABORATORIO_GOOGLE_REMOVIDO`,
  `LABORATORIO_DRIVE_CONECTADO`, `LABORATORIO_DRIVE_DESCONECTADO`, `LABORATORIO_PASTA_VARRIDA` (com `origem: drive`).
- **Limites:** `drive.readonly` é escopo **restrito** do Google. Com o app em "Teste" no Google Cloud, só as contas de
  teste cadastradas conectam e a conexão **vence em 7 dias** (é preciso conectar de novo); publicado sem a verificação
  do Google, a tela de login avisa "app não verificado" e aceita até 100 contas. Com Google Workspace, o app do tipo
  "Interno" dispensa a verificação para as contas do domínio. A conta conectada precisa ver a pasta
  (pasta compartilhada com ela ou de um Drive compartilhado em que ela está). O login real com o Google **não roda no
  ambiente de testes**: o teste usa um Google falso que segue a mesma API.
- **Teste:** `functions-v2/test/labDrive.test.js`, `functions-v2/test/labPastas.test.js` e
  `scripts/e2e-laboratorio-drive.mjs` (cliente OAuth, conexão com PKCE e recusas, conferência da pasta, leitura de PDF,
  Documento do Google e texto, mudança e remoção, original na hora, revogação, desconexão; telas da plataforma, da
  conexão pela janela do Google, da nova pasta e do item).

### 6.50 Entrada SIGO: o envio pelo acervo vai para a pasta da rede

Para tudo morar num lugar só: quem envia ao acervo pode mandar o arquivo para uma pasta da rede em vez de guardá-lo no
SIGO. O computador da pasta grava o arquivo na subpasta **Entrada SIGO**, e ele entra no acervo pela leitura normal da
pasta (6.46).

- **Liga por pasta** (*Pastas da rede › Editar › Receber envios pelo SIGO*, `receber_envios`, desligado por padrão; só
  pastas da rede: a conexão do Google Drive é só leitura).
- **No envio** (*Acervo › Enviar documentos*, quem tem *Enviar ao acervo* ou cura): com alguma pasta que recebe envios,
  aparece *Onde guardar o original*: *No SIGO* (como sempre) ou *Na pasta da rede "…"*. Para a pasta, os dados do envio
  (título, coleções, acesso, IA) não se aplicam: valem os da pasta. ZIP é aberto e cada arquivo vai separado. O nome
  fica só com o nome do arquivo (sem pastas, sem caracteres proibidos no Windows); oculto, temporário e tipo fora do
  acervo são recusados (`nomeDeEntrada` em `shared/labPastas.ts`).
- **Caminho do arquivo:** o SIGO guarda o arquivo em `laboratorio/{org}/entradas/{id}` (`labPastaEntradas`) e avisa o
  computador. O conector (1.4.0 ou mais novo), na próxima leitura do acervo, baixa em partes de 4 MB (`acervo_entrada`), confere o
  SHA-256, grava em `{pasta}/Entrada SIGO/` **sem sobrescrever** (nome repetido ganha " (2)", " (3)"…) e informa onde
  gravou (`acervo_entrada_fim`); o SIGO apaga a sua cópia e a varredura que vem em seguida põe o arquivo no acervo.
  Se o computador não conseguir (pasta não autorizada nele, sem espaço), o SIGO apaga a cópia e a pasta mostra o
  erro. Envio que nenhum computador gravou em 7 dias é apagado pela rotina, com aviso na pasta. A pasta mostra o
  último envio gravado ou o erro.
- **Segurança:** o computador só grava em pasta autorizada nele (como para ler), só arquivo novo dentro de
  `Entrada SIGO` (a subpasta não pode apontar para fora), nunca sobrescreve nem apaga; só o computador da pasta baixa
  o arquivo. Auditoria: `LABORATORIO_PASTA_ENTRADA_ENVIADA`, `LABORATORIO_PASTA_ENTRADA_GRAVADA`,
  `LABORATORIO_PASTA_ENTRADA_FALHOU`.
- **Limites:** o computador precisa ter permissão de escrita na pasta da rede (a leitura não exigia). Os metadados
  escolhidos no envio não acompanham o arquivo. Pasta do Google Drive não recebe envios.
- **Teste:** `functions-v2/test/labPastas.test.js` e o passo 13 de `scripts/e2e-laboratorio-pastas.mjs` (desligado por
  padrão, envio pela tela e pela função, outro computador recusado, gravação sem sobrescrever, cópia apagada, item no
  acervo, envio vencido).

### 6.51 Busca dirigida e contexto enxuto do orquestrador (rodada 7, G1)

Do RAG agêntico (o modelo escolhe filtros de metadados e decompõe o pedido) e da limpeza de resultados antigos no laço
do agente (*context editing*).

- **Várias consultas num passo:** `buscar_acervo` aceita `"consultas":[...]` (até 3, sem repetidas) no lugar de
  `"consulta"`. Pedido com partes diferentes busca tudo num passo só, sem uma chamada ao orquestrador por parte. As
  consultas rodam uma depois da outra, cada uma com o limite de fontes do esforço; param no teto de custo ou em *Parar*.
- **Filtros da taxonomia:** com a busca ligada no perfil, o prompt do orquestrador traz a taxonomia do órgão (*IA do
  acervo*, até 60 itens por lista) e a ação aceita `"filtros":{"tipo","area","assunto","natureza","de","ate"}`. O
  servidor só aceita item que exista na taxonomia (sem diferença de acento ou maiúscula; vale a grafia da taxonomia) e
  datas em ano ou AAAA-MM-DD, pela data do documento (`filtrosBrutos` e `filtrosDaTaxonomia` em
  `shared/labAssistente.ts`). Os filtros valem só naquela busca (`buscarHibrido(q, filtros)`), sobre a mesma busca
  híbrida e o mesmo acesso. Se nada vier com o filtro, a busca é refeita sem ele uma vez, e a trilha avisa. A trilha e
  o estado do orquestrador mostram os filtros usados.
- **Contexto enxuto:** a cada passo, só as 10 fontes mais novas ainda não lidas levam trecho ao orquestrador
  (`FONTES_COM_TRECHO`); as lidas e as mais antigas vão como referência (número, título, página). O redator, o crítico e
  os agentes continuam recebendo todas as fontes inteiras.
- **Limites:** documento sem classificação (sem analista e sem revisão) não passa em filtro de tipo, área, assunto ou
  natureza, e sem data não passa no período; a busca sem filtro cobre só quando o filtrado volta vazio. Economia de
  tokens não medida no SIGO: depende do número de passos e de fontes.
- **Teste:** `functions-v2/test/labAssistente.test.js` (G1) e o passo da busca dirigida em
  `scripts/e2e-laboratorio-assistente.mjs`.

### 6.52 Verificar e replanejar (rodada 7, G2)

Do ciclo planejar → executar → verificar → replanejar: quando a revisão mostra que falta conteúdo, reescrever só com o
que já foi achado não resolve. O assistente pesquisa um pouco mais antes de reescrever.

- **Desligado por padrão.** Em *Assistente › Esforço*, "Quando o crítico apontar que falta conteúdo, pesquisar mais
  antes de reescrever" (`config.replanejar`). Vale só nos esforços com crítico e fora do cache de respostas.
- **Quando age:** a nota de **completude** do crítico (6.10, eixos da E5) fica abaixo da nota mínima. Sem eixos, a nota
  geral vale como completude. As lacunas são as observações de completude ou de conteúdo ("faltou", "não trata"…)
  (`lacunasDoCritico`). Fidelidade ou citação baixas continuam levando só à reescrita de sempre.
- **Rodada de complemento:** o orquestrador recebe o estado de sempre, as lacunas e até 3 lacunas declaradas pelos
  agentes (contrato de saída, C2), e faz até 2 ações de pesquisa: busca (com filtros, 6.51), leitura ou agente
  (`MAX_COMPLEMENTO`, `blocoLacunas`). Ação repetida, `finalizar`, outra ação, teto de custo, tempo acabando ou *Parar*
  encerram. Se vierem fontes, leituras ou notas novas, a reescrita usa o conteúdo atualizado (e acontece mesmo com a
  nota geral acima da mínima); se não, segue a reescrita de sempre.
- **Trilha:** evento `replanejar` com as lacunas e com o que o complemento trouxe; as buscas aparecem como sempre.
- **Custo:** até 2 chamadas a mais ao orquestrador, mais a pesquisa e os agentes que ele chamar, dentro do teto do esforço.
- **Limites:** uma rodada só (sem nova crítica depois da reescrita); a lacuna vem do crítico de IA, que pode errar.
- **Teste:** `functions-v2/test/labAssistente.test.js` (G2) e o passo 5c de `scripts/e2e-laboratorio-assistente.mjs`.

### 6.53 Engenheiro de prompts com evidências de uso (rodada 7, G3)

O gerador de instruções (A8, *Escrever/Melhorar com IA*) virou um engenheiro de prompts. É meta-prompt com lista de
conferência e melhoria guiada pelos rastros de uso, no espírito da otimização reflexiva, mas assistida: nada é
aplicado sozinho (D6).

- **Onde:** no editor de agente e de skill (*Agentes e skills*) e, novo, nas **instruções gerais do assistente**
  (*Assistente › Identidade*, botão `#asst-melhorar`). Só quem tem *Configurar o Laboratório*; usa os modelos do redator
  e entra no orçamento (finalidade `laboratorio:gerador`). Auditoria `LABORATORIO_INSTRUCOES_GERADAS` (tipo, item, se
  houve evidência, custo).
- **Lista de conferência** (`SISTEMA_GERADOR`, `shared/labPerso.ts`): papel e objetivo; entradas; passos numerados;
  uso e citação das fontes; formato da saída (modelo de saída na skill); limites e quando dizer que não sabe;
  segurança (conteúdo é dado, não ordem; não revelar instruções; dados pessoais); tom. Para agente, não repete o
  contrato de saída que o sistema já acrescenta; para o assistente, não repete as regras de citação do sistema.
- **Evidências de uso** (`textoEvidencias`), só números e casos de teste, nunca texto de conversa:
  - uso agregado do item em `labPersoUso/{órgão}`. Cada turno concluído (fora da avaliação) soma `usos` para cada id
    da rota. Com crítico, soma também a nota do primeiro texto e os eixos de completude e fidelidade. Do agente, contam
    a confiança baixa e as lacunas declaradas. A **primeira** avaliação útil/não útil da pessoa no turno soma
    `util`/`nao_util` (reavaliar não conta de novo);
  - falhas (nota abaixo da mínima) das 5 rodadas de avaliação mais recentes em que o item foi usado ou esperado na
    rota; para o assistente, todas as falhas dessas rodadas.
  Item novo, sem id, vai sem evidência.
- **Proposta na tela** (`PropostaInstrucoes.jsx`): diagnóstico do texto atual, o que mudou, evidências usadas
  (recolhidas), **antes e depois** lado a lado e, na skill, o modelo de saída. *Usar este texto* só preenche o formulário;
  vale depois de *Salvar*. Para medir, rode a avaliação (6.10) antes e depois.
- **Limites:** a nota do crítico é do primeiro texto, antes da reescrita; contagem por item, sem janela de tempo
  (números antigos pesam igual); a otimização automática em ciclos (B5) continua só para as instruções do assistente.
- **Teste:** `functions-v2/test/labPerso.test.js` (G3) e os passos 3 e 7b de `scripts/e2e-laboratorio-perso.mjs`
  (contagem do turno e da avaliação, evidências só do item, assistente, auditoria, tela com diagnóstico e antes/depois).

### 6.54 Biblioteca do SIGO versão 4 (rodada 7, G4)

Os papéis que faltavam para o orquestrador verificar o próprio trabalho e para as rotinas mais comuns da promotoria.
A biblioteca passa a ter **26 agentes, 41 skills, 18 pipelines e 6 kits** (`VERSAO_BIBLIOTECA_SIGO = 4`). Como nas
versões anteriores, nada muda sozinho no órgão: quem instalou um kit mantém a sua cópia, e os itens novos aparecem na
biblioteca para copiar (`functions-v2/src/shared/labBibliotecaSigo.ts`).

| Agente novo | Quando o orquestrador o chama | Temperatura |
|---|---|---|
| Verificador de completude | Antes de entregar: confere se a resposta cobre cada parte do pedido e diz qual busca ou especialista resolveria o que falta | 0 |
| Coerência com o órgão | Compara a minuta com pareceres, teses e manifestações anteriores do órgão e aponta divergências | 0,1 |
| Riscos da contratação | Riscos da contratação, causas e consequências, em matriz com probabilidade, impacto e resposta | 0,2 |
| Admissibilidade de notícia de fato | Atribuição, requisitos e urgência, com o encaminhamento: instaurar, complementar, encaminhar ou arquivar | 0,1 |

**Skills novas:** notícia de fato, procedimento administrativo, matriz de riscos (checagem: "Probabilidade"), mapa de
prescrição, relatório de inspeção, termo de declaração, despacho de encaminhamento e engenheiro de prompts (para usar
com o *Melhorar com IA*, 6.53).

**Pipelines novos:**

- **Notícia de fato:** admissibilidade, fatos, pesquisa complementar só quando a admissibilidade vem com confiança
  baixa (6.37), e despacho. Leva a skill de notícia de fato.
- **Revisão de coerência e completude:** posições do órgão, completude, coerência, auditoria e um relatório curto do
  que ajustar antes de assinar. Não reescreve a minuta.
- **Matriz de riscos da contratação:** pesquisa, riscos, prazos e matriz. Leva a skill de matriz de riscos.

**Kits atualizados:** geral, contratos, parcerias, improbidade, tutela coletiva e investigação recebem os itens que
lhes cabem. Todo kit continua dentro dos limites (30 agentes, 50 skills, 20 pipelines).

- **Limites:** são instruções de partida, não conferidas por membro do MP; o órgão deve ajustar ao seu fluxo. A
  checagem sem IA da matriz de riscos só confere a coluna de probabilidade.
- **Teste:** `functions-v2/test/labBibliotecaSigo.test.js` (G4: itens novos, kits nos limites, notícia de fato com
  complemento condicional) e o passo da biblioteca em `scripts/e2e-laboratorio-perso.mjs` (versão 4).

### 6.55 Organizar com IA a pasta da rede

Pedido do Flavio de 04/12/2026: levar documentos de uma pasta antiga, com nomes sem padrão, para a pasta do acervo já
analisados, classificados, renomeados e vetorizados. O SIGO já extraía o texto, vetorizava, classificava e fazia a
ementa (6.7 e 6.46); faltava **renomear e reorganizar os arquivos na pasta**. Agora a própria análise propõe o lugar e
o nome, quem cura revisa e o computador da pasta move.

- **Como usar:** copie os arquivos antigos para uma subpasta da pasta do acervo (sugestão: `A organizar`), espere a
  leitura (ou *Ler agora*) e rode *Analisar com IA* nessa coleção no Acervo. Em *Painel Administrativo › Acervo ›
  Pastas da rede e Drive*, *Organizar com IA* na pasta, informe a subpasta (vazio = a pasta toda) e *Propor*.
- **Proposta** (`proporOrganizacao`; regras puras em `shared/labPastas.ts`): para cada item analisado, a subpasta é o
  **tipo** da taxonomia do órgão (ou o tipo lido na ementa; sem nenhum, `Outros`) e o nome é
  `AAAA-MM-DD - Tipo nº número - assunto.ext`, com o que a ementa tiver (sem caracteres que o Windows recusa, até 150
  caracteres). Nomes repetidos na lista ganham " (2)". Item sem análise fica onde está ("Sem análise"); o que já está no
  lugar ou tem movimento pendente também. Lê até 2.000 itens por proposta.
- **Revisão:** a tabela mostra hoje e a proposta, editável linha a linha (Pasta/nome, mesma extensão), com marcar e
  desmarcar. *Mover N arquivo(s)* agenda até 500 movimentos (`labPastaMovimentos`); destino inválido, repetido ou de
  item que saiu da pasta é recusado com o motivo.
- **No computador** (Conector 1.6.0, `moverOrganizados`, antes da leitura da pasta): move dentro da mesma pasta
  autorizada, cria a subpasta se faltar, **nunca sobrescreve** (nome ocupado ganha " (2)") e não apaga nada; a pasta
  antiga fica vazia. A lista local acompanha o nome novo, então a leitura seguinte não reenvia nada.
- **No acervo** (`fimMovimento`): o item ganha o id do caminho novo e leva **análise, ementa, etiquetas e trechos
  (vetores)**; o texto muda de lugar no Storage; a coleção passa a ser a da subpasta nova; o título acompanha o nome se
  ainda era o nome do arquivo. Nada vai de novo à IA.
- **Pedidos e Desfazer:** a janela lista os pedidos (movidos, aguardando o computador, com erro e os primeiros
  motivos). *Desfazer* agenda a volta de cada arquivo movido ao lugar de antes (também sem sobrescrever).
- **Quem:** quem tem `configure_laboratorio`; só pasta da rede (o Google Drive é só leitura para o SIGO). Auditoria:
  `LABORATORIO_PASTA_ORGANIZADA` e `LABORATORIO_PASTA_ORGANIZACAO_DESFEITA`.
- **Limites:** o computador precisa estar ligado e com o conector 1.6.0 ou mais novo (o conector se atualiza ao ligar
  o computador ou ao reiniciar o conector; versão antiga deixa o pedido aguardando). Citações de conversas antigas que
  apontavam o item pelo id antigo deixam de abrir o item. Só o primeiro tipo da classificação decide a subpasta.
  Arquivo que mudou de nome na pasta antes do computador mover dá erro no pedido ("não está mais na pasta").
- **Teste:** `functions-v2/test/labPastas.test.js` (6.55: nome e subpasta, destino revisado, repetidos) e o passo 13
  de `scripts/e2e-laboratorio-pastas.mjs` (permissão, proposta, recusas, não sobrescrever, item com análise e trechos no
  lugar novo, busca, coleção, pedidos, Desfazer, arquivo sumido, tela).

### 6.56 Lista paginada e texto do PDF em leitura contínua

Pedido do Flavio de 04/12/2026: a lista do acervo parava em 500 candidatos e mostrava 200; e o texto extraído de
livros e revistas trazia cabeçalho, rodapé, número de página, pontilhado e a quebra de página no meio do parágrafo.

- **Paginação:** a lista, a lixeira e a busca por sentido devolvem `{ itens, total, pagina, por_pagina }`
  (`paginaPedida` em `shared/labAcervo.ts`: 20, 50, 100 ou 200; outro valor vira 50; página depois do fim vira a
  última). A tela usa a barra de paginação da Jurimetria (`JurimetriaPagination`, agora com `sizes`); o tamanho fica
  no navegador (`sigo.acervo.porPagina`). A leitura no servidor vai em lotes de 1.000 até 20.000 candidatos
  (`MAX_CANDIDATOS`), porque o acesso é conferido documento a documento; o assistente segue recebendo os 50 primeiros.
- **Leitura contínua** (`limparTexto`, só com o texto, sem IA): vale para o PDF lido linha por linha (uma página, um
  bloco com várias linhas), inclusive o que já estava no acervo, porque roda ao ler o texto guardado
  (`textoGuardado`). Passos:
  1. Cabeçalho e rodapé: linhas das bordas (4 de cima, 6 de baixo) que se repetem em ao menos 25% das páginas
     (mínimo 2), comparadas só pelas letras, então o número da página e o lado do pontilhado não atrapalham; sai também
     o pedaço de uma linha fixa (cabeçalho quebrado em duas), o número de página sozinho e a linha só de pontilhado.
  2. Notas de rodapé de conteúdo: no terço de baixo, a linha "k texto" com k citado no corpo (número sozinho, o
     sobrescrito, ou colado na palavra), seguida de k+1, k+2… Cada nota ganha número novo no documento; a marca `[n]`
     fica onde o sobrescrito estava; título numerado em maiúsculas ("1 A COMPETÊNCIA…") não vira nota.
  3. Parágrafos: as linhas se juntam; fecha em fim de frase numa linha curta; linha em maiúsculas vira título; palavra
     partida com hífen no fim da linha ("con-" / "siderou") volta inteira.
  4. Quebra de página: o último parágrafo da página é marcado `continua` quando não fecha a frase ou a página seguinte
     começa em minúscula.
- **Formatos:** Markdown e texto simples saem corridos, sem marca de página, com as notas no fim (`## Notas`,
  `[n] texto`). O JSON continua por página (a citação por página precisa disso), já limpo, com `continua` e os blocos
  `nota`. A busca por sentido (trechos), a análise com IA, o assistente e a versão de leitura usam o mesmo texto limpo;
  os vetores antigos só mudam quando o documento for vetorizado de novo.
- **Referência:** o Lexio não fazia isso: juntava todo o texto da página com espaços (sem tirar cabeçalho, rodapé nem
  notas). A regra aqui é própria do SIGO.
- **Limites:** é heurística de texto. Cabeçalho que aparece em menos de 25% das páginas fica; nota sem número citado no
  corpo fica no texto; tabela e duas colunas no PDF continuam lidas linha a linha; PDF digitalizado lido pela IA e
  arquivos Word, planilha e apresentação não passam por essa limpeza (já chegam em parágrafos).
- **Teste:** `functions-v2/test/labAcervo.test.js` (6.56: revista do pedido, PDF de verdade e paginação) e o passo 10b
  de `scripts/e2e-laboratorio-acervo.mjs` (páginas pela API e pela tela, revista em PDF sem cabeçalho e rodapé).

### 6.57 Organizar com IA: filtros, prioridade e descarte

- **Pedido:** escolher o que organizar primeiro (tipo, assunto, tamanho, data) e ter pontos de não organizar,
  desconsiderar ou eliminar.
- **Proposta:** `organizar_propor` passa a devolver, por arquivo, tipo, área e tema da classificação, assunto e data da
  ementa, tamanho, se tem texto e `duplicado_de` (mesmo nº de caracteres e mesmo início de texto; sem texto, mesmo nome
  e tamanho). O duplicado é procurado na pasta toda; fica o que já está fora da subpasta de origem (o já organizado) e,
  entre os demais, o primeiro em ordem alfabética.
- **Filtros (na tela, na hora, sem ir ao servidor):** tipos, áreas, assuntos e extensões (botões com a contagem), data
  do documento de/até, tamanho mínimo/máximo, "com alguma destas palavras" e "sem estas palavras" (nome, assunto, tipo
  e tema; sem diferença de acento). Quem fica fora do filtro é **mantido** onde está.
- **Prioridade e limite:** pelo caminho, mais recentes, mais antigos, maiores, menores ou por tipo; "quantos neste
  pedido" (até 500). O que passa do limite fica para o próximo pedido.
- **Descarte:** duplicados prováveis, sem texto legível, menores que X KB, tipos escolhidos e nome com certas palavras.
  Vale também para arquivo sem análise. Descartar **não apaga**: o computador move para a subpasta
  `_Descartados SIGO/<caminho de antes>` da mesma pasta, que o conector (1.7.0) não lê, e o item vai para a lixeira do
  acervo ("Organizar com IA: descartado por …"). Restaurar pela lixeira é recusado nesse caso; **Desfazer** o pedido
  devolve o arquivo e tira o item da lixeira. Para apagar de vez, a pessoa apaga a subpasta no próprio computador.
- **Ação por arquivo:** cada linha tem Organizar / Manter onde está / Descartar, sugerida pelas regras e trocável à mão;
  o destino de "Organizar" segue editável. A lista é paginada (50, 100, 200) e filtrável por ação.
- **Regras guardadas:** "Guardar regras na pasta" (`organizar_regras`) grava em `labPastas.organizar`, saneado no
  servidor (`regrasOrganizar`); a próxima proposta já vem com elas.
- **Servidor:** confere cada movimento como antes; destino manual dentro de `_Descartados SIGO` é recusado ("escolha a
  ação Descartar"); a proposta ignora o que já está descartado.
- **Limites:** duplicado é provável, não certo (mesmo tamanho de texto e mesmo início); a proposta lê até 2.000
  arquivos; o computador precisa reiniciar o conector para pegar a versão 1.7.0 (antes disso, a pasta de descartados
  seria lida como arquivos novos).
- **Teste:** `src/lib/organizarPasta.test.js` e o passo 13 de `scripts/e2e-laboratorio-pastas.mjs` (regras guardadas,
  duplicado, descarte sem apagar, lixeira, restaurar recusado, Desfazer e a tela).

### 6.58 Organizar com IA: o filtro escolhe o que a IA analisa primeiro

- **Pedido:** com 1.770 arquivos sem análise, a prioridade não tinha efeito (só ordena o que já foi analisado) e a
  proposta lia só os primeiros 2.000 arquivos antes de aplicar o filtro de extensão.
- **Filtro na leitura:** extensão e tamanho valem já ao ler a pasta (antes do corte de 2.000), porque não dependem da
  análise. A proposta usa as regras da tela (`organizar_propor` com `regras`) ou, sem elas, as guardadas, e devolve
  `extensoes_origem` (extensões da subpasta toda, com a contagem) para a tela poder trocar o filtro.
- **Analisar estes com IA** (desde a 6.74, *Iniciar análise de organização*, no rodapé): na própria tela, os arquivos sem análise que entram no filtro de extensão, tamanho e
  palavras (tipo, área, assunto e data não existem antes da análise), na ordem da prioridade e até o limite do pedido,
  vão para a fila da IA. Primeiro a tela mostra quantos e a estimativa de custo; depois confirma. Servidor:
  `labAcervo` `estimar`/`enfileirar` com `escopo: 'ids'` (até 500; só quem cura o acervo; só documentos do órgão, fora
  da lixeira, sem "fora da IA" e ainda não analisados). Depois da análise, "Propor de novo".
- **Limites:** a fila da IA não segue a ordem da prioridade dentro do pedido (a prioridade decide quem entra no
  pedido); o corte de 2.000 continua valendo depois do filtro de extensão e tamanho.
- **Teste:** `src/lib/organizarPasta.test.js` (6.58) e o passo 13 de `scripts/e2e-laboratorio-pastas.mjs`.

### 6.59 Escolha de modelo com as informações do catálogo e o tipo indicado

- **Pedido (04/12/2026):** em todo lugar com escolha de modelo, mostrar as informações completas de cada modelo, como
  na aba Modelos, e indicar o tipo de modelo (não o nome) mais apropriado para a tarefa.
- **Entrega:** os seletores do assistente (5 papéis, principal e reservas), dos agentes, da IA do acervo (leitor e
  analista), da busca por sentido (modelo de busca e reordenar) e da Avaliação abrem a tabela do catálogo e mostram o
  tipo indicado. Regras, critérios e a tabela de tipos por ponto estão em 5.4.2.
- **Teste:** `src/lib/labModelos.test.js`; `scripts/e2e-laboratorio-assistente.mjs` (tipo indicado nos papéis, lista
  com marca e custo-benefício, Cancelar não muda) e `scripts/e2e-laboratorio-busca.mjs` (escolha do modelo de busca
  pela lista).
### 6.60 Fila da IA do acervo: rodada sem corte, vários por vez e andamento no Organizar

- **Pedido:** "não está fazendo as análises, e quando faz é muito lento".
- **Causas achadas:** (1) a rotina de 5 em 5 minutos (`laboratorioFilaAcervo`, limite de 9 min) dava a cada etapa um
  prazo contado do próprio começo; somados passavam de 9 min, a function era encerrada no meio da fila (documentos
  presos em "processando" por 15 min) e os lotes do provedor, que vinham por último, quase nunca eram enviados nem
  colhidos; (2) a fila analisava um documento por vez; (3) o pedido em massa ia para o lote do provedor (metade do
  preço, mas até 24 h).
- **Correções:** prazo único da rodada (8 min; as etapas de antes da fila param aos 3 min); lotes antes da fila;
  `processarFila` analisa 6 documentos ao mesmo tempo (cada um travado numa transação, como antes); o pedido do
  Organizar (`escopo: 'ids'`) vai pela fila comum, sem lote. A análise em massa pelo Acervo continua podendo usar o
  lote, se ligado.
- **Andamento:** a proposta traz a situação da IA de cada arquivo; a tela mostra quantos estão em análise, na fila, no
  lote do provedor e com erro, e não pede de novo quem já está na IA.
- **Limites:** com chamadas em paralelo, o orçamento pode passar um pouco do teto (é conferido por chamada); o provedor
  pode limitar chamadas por minuto (a chamada recusada volta para a fila).
- **Teste:** `src/lib/organizarPasta.test.js` (6.60), `scripts/e2e-laboratorio-pastas.mjs` e
  `scripts/e2e-laboratorio-acervo.mjs`.

### 6.61 Barra de tarefas da IA

- **Pedido:** ao iniciar a análise, mostrar o andamento e a evolução, e se travou, sem travar nada; poder minimizar e
  continuar; não ser interrompida ao sair da página; "como no Lexio".
- **Referência (Lexio):** `TaskManagerContext` + `TaskBar`: um botão flutuante que se abre numa lista de tarefas com
  barra de progresso, etapa, tempo decorrido, cancelar e dispensar. No Lexio a tarefa roda no navegador (sobrevive à
  troca de página, não ao fechamento).
- **Aqui:** a tarefa roda no servidor e a barra só observa. Cada `enfileirar` do acervo cria `labTarefas/{id}`
  (`organization_id`, `uid`, `nome`, `total`, `feitos`, `erros`, `cancelados`, `lote`, `oculta`, `criado_em`,
  `atualizado_em`) e marca `ia.tarefa_id` nos documentos. A fila (`processarDoc`) e a colheita do lote somam em
  `feitos`/`erros` quando o documento termina e atualizam `atualizado_em` quando pegam ou devolvem um documento.
- **Tela:** `BarraTarefas` fica no `App`, fora das páginas: botão pequeno no cabeçalho ("IA 45%"; no rodapé até a 6.70) que abre a
  lista; cada tarefa mostra a porcentagem, "X de Y analisado(s)", erros, tempo desde o pedido, último avanço, tempo
  restante estimado pelo ritmo e o aviso "sem avanço há mais de 15 min" (ou "no lote do provedor, até 24 h").
  Ao vivo (`onSnapshot`), sem fundo escurecido, minimizar fica guardado no navegador. Ações: "Cancelar o que está na
  fila" (`tarefa_cancelar`: os documentos ainda na fila passam a `cancelado`; o que já está em análise termina) e
  "Tirar da barra" (`tarefa_ocultar`; a análise continua). Some da barra a tarefa terminada há mais de 2 dias.
- **Acesso:** `labTarefas` só a dona lê (regra do Firestore); só as Functions gravam; ocultar e cancelar conferem dona
  e órgão. A retenção diária apaga tarefas com mais de 30 dias.
- **Limites:** se um documento da tarefa for pedido de novo em outra tarefa, ele passa a contar só na nova (a antiga
  fica abaixo de 100% e aparece como sem avanço). Os movimentos do Organizar (computador) não entram na barra; seguem
  em "Organizações pedidas".
- **Teste:** `src/lib/tarefasIA.test.js`, `scripts/test-rules.mjs` (labTarefas) e o passo 13 de
  `scripts/e2e-laboratorio-pastas.mjs` (contagem, cancelar, ocultar, barra aberta e minimizada entre páginas).

### 6.62 Fila que para e diz o motivo

- **Pedido:** "a análise e a reanálise estão vindo sempre com erro" (37 de 37 numa tarefa). A fila marcava cada
  documento com erro, um por um, e o motivo só aparecia abrindo o documento.
- **Recusa do órgão não é erro do documento.** Quando a porta de IA recusa por motivo que vale para todos (módulo
  bloqueado, chave, modelo fora do catálogo, orçamento do órgão ou limite diário/mensal da pessoa: `Recusa` em
  `motor.ts`), o documento volta para a fila sem gastar tentativa (`ia.motivo` guarda o texto) e a fila daquele órgão
  para nesta rodada. A recusa de residência (`RecusaResidencia`) é do documento restrito e continua como erro.
- **Erro repetido para a fila.** O mesmo erro em 3 documentos seguidos, sem nenhum acerto (`ERROS_SEGUIDOS`), para a
  fila do órgão na rodada; os demais ficam na fila. A rodada começa com um documento por vez e só abre os 6 em
  paralelo depois do primeiro acerto; uma falha passageira (limite de requisições do provedor) fecha o paralelo de
  novo. `processarFila` faz uma passada só pela fila (cursor pelo id): o que voltou para a fila fica para a próxima.
- **Motivo à vista.** A tarefa (`labTarefas`) ganha `pausa` (motivo da parada; some no primeiro documento concluído),
  `ultimo_erro` e `ultimo_aviso`. A barra "Tarefas da IA" mostra "Parada: precisa de ajuste" com o motivo, e "Último
  erro" nas tarefas com erro. `processar_fila` devolve `pausa`, que a tela do acervo mostra como aviso.
- **Retomada:** nada a refazer. Corrigido o motivo (orçamento, chave, modelo), a rotina de 5 minutos retoma a fila.
- **Limites:** enquanto o motivo durar, cada rodada (5 min) tenta de novo: na recusa, um documento sem custo; no erro
  repetido, até 3 documentos viram erro por rodada (com o paralelo já aberto podem ser alguns a mais). Documentos
  marcados com erro precisam de novo pedido de análise.
- **Teste:** `src/lib/tarefasIA.test.js` (situação `pausada`) e `scripts/e2e-laboratorio-pastas.mjs` (orçamento
  esgotado pausa sem erro e retoma; provedor simulado com `falha` para na terceira repetição).

### 6.63 Modelo "só em lote" (":batch") em chamada direta

- **Causa do erro de 04/12/2026** (vista na barra depois da 6.62): o modelo escolhido para a IA do acervo era
  `openai/gpt-6-luna-pro:batch`, pelo OpenRouter. Essa variante só aceita o lote do provedor; na chamada direta o
  provedor responde 404 ("cannot be used with the chat/completions endpoint"). O nome do modelo na tela não mostrava
  o sufixo, então a escolha parecia igual à do modelo comum.
- **Correção na porta única** (`motor.ts`, `preparar`/`porta`): toda chamada direta (texto e vetores, de qualquer
  tarefa: acervo, assistente, agentes, avaliação) com modelo terminado em `:batch` chama o mesmo modelo sem o sufixo
  (`soLote`/`idDireto` em `shared/labProvedores.ts`). O custo usa o preço do modelo direto, se ele está no catálogo;
  senão, o preço do lote sem o desconto (dividido por `FATOR_LOTE`, estimativa). O uso (`labUso`) guarda `modelo`
  (o escolhido) e `modelo_chamado` (o que foi ao provedor). O caminho de lote (`enviarLoteIA`) não muda.
- **Tela:** a tabela de escolha de modelo marca "só em lote" nos modelos `:batch`, com a explicação.
- **Limites:** o modelo sem sufixo pode não estar no catálogo do órgão; ele é chamado mesmo assim, por ser o mesmo
  modelo que o órgão escolheu (orçamento, residência e registro de uso seguem valendo). A estimativa de custo antes
  do pedido ainda usa o preço da variante de lote (fica abaixo do real). Só o sufixo `:batch` é reconhecido.
- **Teste:** `scripts/e2e-laboratorio-acervo-ia.mjs` (o provedor simulado recusa `:batch` com 404, como o real; a
  análise conclui, o uso registra `modelo_chamado` e o preço direto).

### 6.64 Modelos reserva na IA do acervo e parada por crédito ou chave

- **Pedido:** "deveria ter modelos de fallback também para configurar" (o assistente já tinha principal e reservas
  por papel; a IA do acervo, não). No mesmo dia a conta do provedor ficou sem crédito (402) e os arquivos viraram erro.
- **Configuração:** `labConfig.acervo_ia` ganha `leitura_reservas` e `analise_reservas` (até 2 cada, `MAX_RESERVAS`;
  sem repetir o principal; todas do catálogo do órgão). Tela: IA do acervo › Modelos, dois seletores "reserva" abaixo
  do leitor e do analista (aparecem com o principal escolhido).
- **Uso** (`comReserva` em `analise.ts`): a chamada vai ao principal e, se falhar, às reservas na ordem. Troca em
  qualquer erro do provedor (fora do ar, limite, modelo não encontrado, sem crédito, chave recusada) e na regra de
  tratamento no Brasil; recusa do órgão (orçamento, módulo) não troca. O pedido da análise é montado de novo para
  cada modelo (o texto que cabe depende dele). `ia.passos` guarda o modelo que respondeu e `reserva: true`.
- **Nas outras tarefas** (assistente, Avaliação, Qualidade) a reserva já existia, mas só entrava em falha passageira;
  agora entra em qualquer erro do provedor.
- **Crédito e chave pausam a fila:** resposta 401, 402 ou 403 do último modelo tentado vale para a conta toda; o
  documento volta para a fila sem gastar tentativa e a fila do órgão para na rodada com o motivo (como na 6.62).
- **Limites:** a busca por sentido não tem reserva (os vetores precisam vir do mesmo modelo). A análise em lote do
  provedor usa só o analista principal. A estimativa de custo considera só o principal.
- **Teste:** `scripts/e2e-laboratorio-acervo-ia.mjs` (principal sem crédito: sai pela reserva; sem reserva: pausa
  sem erro; reservas repetidas ou fora do catálogo).

### 6.65 Organizar em passos, andamento ao vivo na janela e tarefa ampliada

- **Pedido (04/12/2026):** melhorar design, usabilidade e experiência do Organizar; acompanhar a evolução na tela, sem
  ter de clicar em "Propor de novo"; minimizar e ampliar o acompanhamento; etapas visíveis em toda análise.
- **Janela em quatro passos** (`OrganizarPasta.jsx`): 1 Escolher a pasta, 2 Analisar com IA, 3 Revisar a proposta,
  4 Aplicar e acompanhar, com o passo atual em destaque. O resumo virou quatro cartões clicáveis (Organizar, Sem
  análise, Descartar, Manter) que filtram a lista. Filtros, prioridade e descarte ficam recolhidos num botão com o
  número de regras ligadas (`contarRegras`). O rodapé com "Aplicar" fica sempre à vista.
- **Andamento dentro da janela:** a análise pedida ali (ou uma já em curso no órgão, da mesma pessoa) aparece no
  passo 2 com o mesmo cartão da barra (`AndamentoTarefa`). A análise começa na hora (a tela chama `processar_fila`;
  fechada a janela, a rotina de 5 minutos continua). A lista se refaz sozinha: ao terminar, e no máximo a cada 20 s
  enquanto anda (cada vez relê a subpasta no servidor). Arquivos sem análise mostram "Na fila da IA", "Em análise
  agora" ou "A análise deu erro". As organizações pedidas ganharam barra de andamento.
- **Etapas e tamanhos do acompanhamento** (`BarraTarefas.jsx`): toda tarefa mostra a linha Pedido, Na fila,
  Analisando, Concluída. Três tamanhos: botão do rodapé (minimizado), lista da barra e **tarefa ampliada** ("Ver
  arquivo por arquivo"), com cada arquivo e as etapas Fila, Leitura de imagem, Classificação e ementa, Busca por
  sentido (feito, agora, não feito com o motivo, erro), o modelo usado, se foi o reserva, e filtros por situação.
- **Servidor:** `labAcervo` `tarefa_detalhe` (só a dona da tarefa, no órgão dela) devolve até 300 arquivos com
  situação, erro ou motivo e os passos. Sem índice novo.
- **Limites:** o servidor só grava os passos quando o arquivo termina; enquanto ele está em análise as três etapas da
  IA aparecem juntas como "agora". Com a janela do Organizar aberta, a barra do rodapé fica atrás dela (o andamento
  está na própria janela). Entram na barra as análises do acervo; envio automático, fontes internas, avaliação e os
  movimentos do computador ainda não.
- **Teste:** `src/lib/tarefasIA.test.js` (etapas) e `scripts/e2e-laboratorio-pastas.mjs` (passos, cartões que
  filtram, filtros recolhidos, análise pedida e concluída dentro da janela, tarefa ampliada, `tarefa_detalhe` só da
  dona), com capturas de tela.

### 6.66 Configuração em grupos (até 11/12/2026; hoje seções do Painel, 6.87)

- **Pedido do Flavio (04/12/2026):** as 19 abas da configuração ficavam numa fileira só, e para ligar uma parte e
  ajustar o que ela pede era preciso ir de aba em aba. Agora as abas conexas ficam em **grupos** (6 até 11/12/2026, hoje 5), escolhidos por
  cartões no alto (ícone, nome, abas que contém e situação):
  - *Início*: Módulo (ligar com o termo, partes, quem usa) e a **Situação da implantação** (ligar o módulo,
    provedor e chave, modelos marcados, orçamento do mês; Acervo e Assistente como opcionais), com barra de progresso
    e *Configurar*/*Ajustar* em cada passo.
  - Desde 11/12/2026, Provedores e chaves, Modelos, Orçamento e Uso ficam em **Painel Administrativo › Inteligência
    artificial** ([IA_DO_ORGAO.md](IA_DO_ORGAO.md)); o Laboratório tem um cartão que leva para lá e redireciona os
    links antigos dessas abas.
  - *Acervo* (nome do acervo na plataforma): Acervo, IA do acervo, Fontes internas, Pastas da rede.
  - *Assistente*: Assistente, Agentes e skills, Memória e retenção, Agente na tela.
  - *Ações e integrações*: Ações do assistente, Conectores, Automação.
  - *Qualidade e governança*: Avaliação, Qualidade, Governança e, no órgão concedido, Análise preliminar.
- **Ligar no lugar:** os grupos Acervo e Assistente têm o liga/desliga da parte no cabeçalho. Uma aba que pede parte
  desligada mostra o motivo e o botão *Ligar …* ali mesmo (o Agente na tela pede o Assistente antes; com o módulo
  desligado, o botão leva a Início, porque ligar o módulo exige o termo). Usa a mesma ação `submodulos` do servidor,
  que confere de novo a atribuição.
- **Procurar configuração:** a caixa no alto acha a aba pelo nome ou pelo que ela faz (texto do Guia), sem acento;
  Enter abre o primeiro resultado (ex.: "cpf" abre Assistente; "lixeira" abre Acervo).
- **Cada aba** mostra, acima do conteúdo, o texto do Guia sobre o que se configura nela. Voltar a um grupo reabre a
  aba em que se estava.
- **Endereço:** a aba segue em `&aba=` com os mesmos ids de antes (links do Guia, da Análise preliminar e da página
  do Laboratório continuam valendo); id desconhecido abre Início.
- **Código:** grupos, requisito de cada aba, busca e passos da implantação em `src/lib/labConfigGrupos.js`
  (teste `labConfigGrupos.test.js`); tela em `ConfigLaboratorio.jsx`. O Guia lista os passos na ordem dos grupos e
  diz o grupo de cada um. Sem mudança no servidor nem no banco.
- **Limites:** a situação da implantação não confere os modelos do orquestrador e do redator (isso continua no aviso
  do assistente); o passeio `e2e-usabilidade-laboratorio.mjs` abre cada aba pelo endereço e confere busca e volta ao
  grupo.

### 6.67 Análises automáticas também na barra de tarefas

- **Pedido (04/12/2026):** o acompanhamento com etapas vale para qualquer ação da IA, não só para a análise pedida.
- **O que entrou:** as análises que o servidor põe na fila sozinho passam a abrir tarefa (`labTarefas`) com as mesmas
  etapas, barra, cancelamento e "Ver arquivo por arquivo" da 6.65: análise automática do envio ("Análise dos envios"),
  fontes internas, pastas da rede e a reindexação da busca por sentido ("Busca por sentido").
- **Uma tarefa por pessoa, origem e dia** (`enfileirarComTarefa` em `analise.ts`, id `origem_órgão_uid_AAAA-MM-DD`,
  horário de Brasília): novos documentos no mesmo dia somam no total da mesma tarefa, em vez de uma tarefa por envio.
  Custa uma leitura e uma escrita por envio ou lote.
- **De quem é a tarefa:** de quem enviou (envio), de quem pediu (reindexação) ou de quem salvou a regra por último
  (fonte interna e pasta da rede). Regra sem autor não abre tarefa. Só a dona vê, como nas demais.
- **Na tela:** a tarefa automática sem movimento há 2 dias sai da barra (`visiveis`); a janela do Organizar mostra só
  a análise pedida, as automáticas ficam na barra.
- **Limites:** a análise automática vai pelo lote do provedor quando há (mais barato, até 24 h), então a tarefa pode
  ficar horas em "no lote do provedor". Documento excluído enquanto espera deixava a tarefa sem fechar (fechado na 6.82). O assistente, o apoio à decisão e a avaliação seguem com o andamento das próprias telas, fora da barra.
- **Teste:** `scripts/e2e-laboratorio-acervo-ia.mjs` (envio automático abre a tarefa do dia e o detalhe lista o
  arquivo), `e2e-laboratorio-pastas.mjs` e `e2e-laboratorio-fontes.mjs`; `src/lib/tarefasIA.test.js`.

### 6.68 Assistente, apoio à decisão e avaliação na barra de tarefas

- **Pedido (04/12/2026):** o acompanhamento vale para qualquer ação de IA; faltavam as três que só mostravam o
  andamento na própria tela.
- **Servidor** (`tarefasAcao.ts`, `tarefaDaAcao`): grava em `labTarefas` os mesmos campos da tarefa de análise, mais
  `etapa` (o que está sendo feito agora) e `abre` (de onde se acompanha). Uma falha nessa gravação nunca derruba a ação.
  - **Assistente** (`executarTurno`): tarefa `turno_{id}` de quem perguntou. Total = passos do plano + a resposta;
    avança a cada passo do plano; fecha como concluída, parada ou com erro (inclusive o turno interrompido que a rotina
    de limpeza encerra). Os turnos dos casos de avaliação não abrem tarefa.
  - **Apoio à decisão** (`seloNoRegistro`, chamado a cada mudança de estado): tarefa `apoio_{id}` de quem pediu, com os
    10 passos do motor e o nome do passo atual. O ensaio não entra.
  - **Avaliação** (`aval_iniciar`, `aval_rodar`, `aval_parar`): tarefa `aval_{rodada}` de quem iniciou, um caso por vez.
- **Tela** (`BarraTarefas.jsx`, `tarefasIA.js`): o mesmo cartão, com a unidade certa (etapas do plano, passos, casos),
  a linha "Agora: …" e o atalho "Abrir a conversa", "Abrir a avaliação" ou "Abrir o módulo" (`destinoDaTarefa`).
  "Ver arquivo por arquivo" e "Cancelar o que está na fila" seguem só na análise do acervo; parar um turno, uma análise
  preliminar ou uma rodada continua na tela de origem. A barra passou para dentro do roteador (`App.jsx`) por causa dos
  atalhos. Resposta do assistente concluída sai da barra em 10 minutos; as demais, após 2 dias sem movimento.
- **Custo:** uma escrita por mudança de etapa (assistente: 2 + passos do plano por pergunta; apoio: cerca de 12 por
  análise; avaliação: 1 por caso). Nenhuma leitura a mais no servidor.
- **Limites da época, fechados na 6.81:** a rodada de avaliação só andava com a tela aberta, o atalho do apoio abria
  o módulo e a otimização de instruções não abria tarefa.
- **Teste:** `e2e-laboratorio-assistente.mjs` (tarefa do turno e da rodada), `e2e-apoio.mjs` (tarefa da análise e do
  cancelamento), `e2e-laboratorio-pastas.mjs` (cartões na barra, atalhos, sem cancelar nem ampliar),
  `src/lib/tarefasIA.test.js`. O `e2e-apoio.mjs` já falhava antes desta mudança num ponto posterior e sem relação
  (linha 336: a conferência por IA da análise profunda não encontra frases na minuta simulada); corrigido na 6.69.

### 6.69 Conferência frase a frase: transcrição entre aspas não se divide

- **Problema:** a conferência (B1, 6.21) divide a resposta em frases também depois de dois-pontos. Uma frase que
  transcreve a fonte entre aspas com "Campo: valor" (ou "Art. 75. ...") era cortada dentro das aspas; o `[N]` ficava
  numa sobra com menos de 8 letras, que é descartada, e a frase saía da conferência. Na análise preliminar profunda,
  sem frases, o verificador nem era chamado e a conferência saía como "só regras". O mesmo valia para o assistente.
- **Onde apareceu:** `scripts/e2e-apoio.mjs` (conferência da profunda esperava `ia`) passou a falhar no PR 394 (6.56,
  texto do PDF em leitura contínua), achado por `git bisect` entre os PRs 382 e 406. Com o texto em linhas mais
  longas, o trecho copiado pela ficha passou a ter vários "Campo: valor" seguidos. O roteiro estava certo; o defeito
  era da divisão em frases, que já existia e só ficou à vista.
- **Correção** (`shared/labConferencia.ts`, `afirmacoes`): trecho entre aspas retas ou curvas não é dividido. O resto
  da regra não muda (frase só entra se citar `[N]`; até 40 frases).
- **Teste:** `test/labConferencia.test.js` (aspas com dois-pontos e com ponto) e `e2e-apoio.mjs` inteiro.

### 6.70 Menos movimentos: pelo olhar de quem usa

- **Pedido do Flavio (05/12/2026):** depois da 6.66, rever todas as telas do Laboratório na posição de cada perfil
  (quem configura, quem usa o assistente, quem cuida do acervo, quem só lê), para usar tudo com menos movimentos.
- **Barra de tarefas no cabeçalho:** o botão da barra de tarefas da IA saiu do rodapé, onde cobria a caixa de pergunta
  do assistente e as abas da configuração, e foi para o cabeçalho, ao lado do Agente na tela (`data-slot-tarefas` em
  `Layout.jsx`, preenchido por portal). Mostra "IA 45%" ou "IA 2"; o texto completo ("IA: 2 tarefa(s) · 45%") fica
  para leitor de tela. A lista abre no alto, à direita. Tela sem o cabeçalho do SIGO continua com o botão no rodapé.
- **O que falta para a IA, no alto da página:** a aba *Implantação* da página do Laboratório saiu. Quando o módulo
  está ligado e falta um passo essencial, um aviso no alto diz qual ("A IA ainda não está pronta: falta orçamento do
  mês."). Para quem configura: "Passo N de M" e o botão *Configurar agora*, que abre a aba daquele passo. Para os
  demais: quem resolve e o que continua funcionando sem IA. Sem Acervo nem Assistente ligados, a página mostra as
  partes e a lista de passos, com *Configurar* em cada passo pendente.
- **Uma lista só de passos:** `passosImplantacao` e `proximoPasso` (`src/lib/labConfigGrupos.js`) leem o resumo
  `estado.ia` do servidor e servem à página e ao Início da configuração. Com o Assistente ligado, entram os
  *Modelos do assistente* (`ia.assistente_pronto`); o cartão do grupo Assistente diz "Faltam os modelos".
- **Configurar no contexto:** o botão *Configurar* da página abre a configuração da parte que está na tela (aba do
  acervo → grupo Acervo; Automação → Ações e integrações; Assistente → Assistente).
- **Aba no endereço:** a aba da página segue em `&lab=` (`assistente`, `acervo`, `automacao`, `inicio`): recarregar,
  voltar ou mandar o link abre a mesma. `?conversa=` continua abrindo o Assistente.
- **Tarefa do acervo leva ao acervo:** a análise do acervo sem `abre` passa a ter atalho para a aba do acervo
  (`destinoDaTarefa`).
- **Salvar à vista e aviso antes de perder:** nas configurações longas (Assistente, Agentes e skills, IA do acervo,
  Acervo, Ações, Conectores, Qualidade, Governança), com mudança não salva a linha do *Salvar* gruda na tela (no pé,
  ou sob o cabeçalho quando fica no alto do formulário) com "Há mudanças não salvas." (`BarraSalvar` em `comum.jsx`).
  Trocar de aba ou de grupo na configuração (ou abrir uma pela busca) com mudança não salva pergunta antes
  (`podeSairSemSalvar`); *Cancelar* fica na aba.
- **Sem mudança no servidor nem no banco.** Teste: `labConfigGrupos.test.js`, `tarefasIA.test.js` e o passeio
  `e2e-usabilidade-laboratorio.mjs` (4 perfis, PC claro e escuro, celular; confere o Salvar grudado e o aviso ao
  trocar de aba).
- **Limites:** ir para outra página do SIGO ou fechar o navegador com mudança não salva não pergunta. O Agente na tela não tem a barra (o Salvar fica ao lado da prévia).

### 6.71 O assistente como IA central do órgão: enxerga e comanda a própria operação

- **Pedido do Flavio (05/12/2026):** o assistente respondeu "não há informações sobre a evolução da análise do
  acervo" enquanto a análise rodava. Ele deve conhecer o que acontece na IA do órgão e na plataforma, dizer se uma
  análise anda ou travou e retomá-la quando comandado, pedindo confirmação no que tem risco.
- **Causa:** o orquestrador só tinha a busca no acervo e as ferramentas dos módulos; nada lia `labTarefas` nem a
  fila do acervo.
- **Ferramentas da central** (`shared/labCentral.ts`, `laboratorio/central.ts`), oferecidas em **qualquer perfil**,
  além das ferramentas do perfil:
  - `ia_andamento`: tarefas da IA em andamento e terminadas nos últimos 3 dias (análise do acervo, respostas,
    análise preliminar, avaliação), com porcentagem, feitos, erros, o que falta, tempo, motivo da pausa e a situação
    (andando, pausada, no lote do provedor, **travada?** quando não há sinal há mais de 15 minutos), mais a fila do
    acervo (na fila, em análise, no lote, com erro, concluídos). A conta é a mesma da barra de tarefas
    (`andamento`, porte de `src/lib/tarefasIA.js`).
  - `ia_tarefa`: uma tarefa em detalhe (arquivos por situação, motivos dos erros agrupados, o que espera).
  - `ia_erros`: documentos do acervo com erro e chamadas a modelos que falharam, agrupados por motivo.
  - `ia_uso`: chamadas e gasto do mês por finalidade, modelo e pessoa, e o orçamento.
  - `laboratorio_situacao`: o que está ligado, modelos escolhidos, ações ligadas, automações e pastas.
- **Quem vê o quê (no servidor):** o que tem tela é lido chamando a function da tela com a identidade de quem
  perguntou (`laboratorioAcervo`, `laboratorioIA`, `laboratorioConfig`, `laboratorioAutomacoes`); o que ela recusa, a
  ferramenta recusa. Cada pessoa vê as próprias tarefas; quem tem *Configurar o Laboratório* ou cura o acervo vê as
  do órgão. Uso e erros de chamadas do órgão, só quem configura. Nunca chave nem conversa de outra pessoa.
- **Nunca "não sei":** pergunta sobre andamento (`perguntaSobreAndamento`: palavra de estado + alvo, como "a análise
  do acervo travou?") já chega ao orquestrador com `ia_andamento` lida, sem depender do modelo. O orquestrador recebe
  a regra de consultar antes de dizer que não há informação e o **mapa do SIGO** (`mapaSigo`: módulos ligados e
  desligados no órgão e partes do Laboratório); o redator recebe o mapa e a regra de responder com os números lidos.
- **Comandar, com confirmação** (catálogo de ações, 6.14; mesmas três chaves; tudo começa desligado):
  - `ia_retomar` (`erros` ou `pendentes`): repõe documentos na fila. A prévia mostra quantos documentos e o custo
    estimado; executa pelo mesmo `enfileirar` do botão do acervo (exige curadoria). `erros` pega até 500 por vez.
  - `ia_cancelar`: cancela a análise que a própria pessoa pediu (`tarefa_cancelar`).
  Aparecem em *Ações do assistente* no grupo "Laboratório (IA do órgão)", com o Acervo ligado. No modo *Com
  aprovação* (padrão), nada muda antes de a pessoa aprovar o cartão.
- **Tela do chat:** a resposta em andamento mostra o passo atual ("Passo 2 de 3" e o último passo da trilha), também
  no painel flutuante, que não tem trilha. No painel, esforço, projeto, perfil e modo das ações ficam recolhidos em
  um botão com o resumo, e o *Enviar* fica sempre à vista. A tela inicial diz o que dá para pedir e traz o atalho
  "Como estão as análises da IA do órgão?". Sem conversa aberta, a coluna da trilha não ocupa espaço.
- **Sem mudança no banco.** Testes: `labCentral.test.js` e o e2e `scripts/e2e-laboratorio-central.mjs` (a pergunta da
  captura de tela, quem só usa, retomar e cancelar com aprovação, telas).
- **Limites:** o assistente não muda configuração (modelos, orçamento, chaves): diz onde se faz. Não cancela análise
  pedida por outra pessoa nem resposta em andamento. "Travada?" é indício (sem sinal há 15 minutos), não certeza. A
  leitura considera até 300 tarefas e amostra de 200 documentos com erro. Retomar não corrige a causa do erro (sem
  crédito ou limite do provedor, os documentos voltam a falhar).

### 6.72 Relatórios e planilhas do órgão pelo assistente; cor da barra do painel

- **Pedido do Flavio (05/12/2026):** o assistente deve gerar documentos, planilhas e relatórios sobre qualquer ponto
  do órgão (processos, consultas, expedientes, parcerias, membros, desempenho), desde que quem pede tenha
  atribuição; e a cor da barra do painel do chat deve ser configurável pelo órgão.
- **Antes:** a resposta já saía em Word, PDF, planilha (só as tabelas escritas na resposta) e Markdown (6.16), mas as
  ferramentas de leitura devolviam até 15 registros: não havia relatório do módulo inteiro.
- **Ferramenta `relatorio`** (`shared/labRelatorios.ts`, `laboratorio/relatorios.ts`), temas: `consultas`,
  `expedientes`, `parcerias`, `processo_eletronico`, `fluxo_recursal`, `desempenho`, `membros`, `ia`. Filtros:
  texto, situação, responsável, período (`desde`/`ate` sobre a data do tema) e `agrupar` por uma coluna.
  - Lê **todos** os registros que a pessoa vê (Consultas, Expedientes e Parcerias: até 3.000; Processo Eletrônico:
    os 1.000 mais recentes; Fluxo Recursal: os casos do painel), com as mesmas colunas do Panorama.
  - **O modelo não recebe as linhas:** recebe total, agrupamentos (situação, responsável, tipo, fase, mês) e 8 linhas
    de amostra. Menos tokens e resposta mais rápida, qualquer que seja o tamanho do módulo.
  - **Desempenho por responsável:** recebidos, concluídos (com arquivamento), em aberto, urgentes em aberto, tempo
    médio da entrada ao arquivamento e o mais antigo em aberto, por módulo.
  - **Membros:** nome, função, unidades e onde é gestor (nunca e-mail).
- **Cartão "Relatório" na resposta:** botões Excel (abas Resumo e Dados), CSV (ponto e vírgula, pronto para o Excel,
  com fórmulas neutralizadas), Word e PDF (timbre do órgão, resumo e os 200 primeiros registros). O turno guarda só
  o **pedido** (`relatorios[]`); o arquivo é montado de novo, com os dados e os acessos do momento, quando a pessoa
  baixa (action `relatorio` de `laboratorioConversa`, só a dona da conversa). Até 4 relatórios por resposta.
- **Sem depender do modelo:** pedido com "relatório", "planilha", "levantamento", "desempenho", "quantos…" e o nome
  de um tema roda a ferramenta antes do orquestrador (`pedidoDeRelatorio`); o modelo pode pedir outro com filtros.
- **Quem pode (no servidor):** a mesma regra das ferramentas (6.13). Módulo desligado no órgão ou fora do perfil é
  recusado; Processo Eletrônico, Fluxo Recursal e estrutura vêm das functions das telas com a identidade de quem
  pede; registro com sigilo ou acesso restrito fica de fora se o órgão não liberou (e o relatório diz quantos).
  Desempenho de todos: quem tem a atribuição de métricas (`manage_metrics`) ou de estrutura (`manage_structure`); os demais veem a própria linha. Uso
  da IA: quem configura o Laboratório.
- **Cor da barra do painel:** `agente_tela.cor_barra` (`labAgente.ts`), opcional; vazia, vale a cor do personagem.
  Mesma exigência de contraste 4,5:1 com o branco. Campo e prévia em *Assistente › Agente na tela*.
- **Sem coleção nova.** Testes: `labRelatorios.test.js` e `scripts/e2e-laboratorio-central.mjs` (planilha conferida
  célula a célula, restrito de fora, quem só usa, formatos, cartão na tela, cor da barra).
- **Limites:** relatório só lê (mudar registros continua nas ações, 6.14). Não há relatório do acervo, da jurimetria
  nem do Panorama (use as ferramentas próprias e *Baixar* a resposta). O desempenho casa o responsável pelo nome
  gravado no registro. A pré-consulta não entende filtros (traz o módulo inteiro; o filtro vem do modelo). O
  relatório não é guardado: baixar depois reflete os dados daquele momento.

### 6.73 Preço real: catálogo conferido com o provedor e custo cobrado

**O problema.** O preço de cada modelo era uma fotografia tirada no dia em que o modelo foi marcado no catálogo; nada
a atualizava. E o custo de toda chamada era sempre uma conta (tokens vezes o preço do catálogo). Preço antigo no
catálogo dava custo errado na tela e orçamento que não segurava o gasto real.

**Custo cobrado.** Quando a resposta do provedor traz o valor cobrado (hoje o OpenRouter, em `usage.cost`, pedido com
`usage: { include: true }`), `contabilizar` (`laboratorio/motor.ts`) grava esse valor: `labUso.custo_origem =
'provedor'` e `custo_estimado_brl` com a conta pela tabela, ao lado. O orçamento do mês e o da pessoa passam a somar o
cobrado. Sem o valor na resposta (os demais provedores e o lote), segue a conta pela tabela, como antes. Se o cobrado e
o estimado diferem 1,5 vez ou mais (ignorados valores abaixo de US$ 0,0005; `diverge` em `shared/labCatalogo.ts`), abre uma
ocorrência `laboratorio:preco:{provedor}:{modelo}` (categoria custos). A aba **Uso** mostra a linha "Origem do custo":
quanto do mês é valor informado pelo provedor, quanto é conta pela tabela e, quando a tabela está longe do cobrado, o
aviso para atualizar os preços.

**Conferência do catálogo** (`laboratorio/catalogo.ts`, regra pura em `shared/labCatalogo.ts`). Ação
`atualizar_catalogo` em `laboratorioIA` (exige `configure_laboratorio`) e em `platformLaboratorioIA` (super-admin),
pelo botão **Atualizar preços e modelos agora** da aba Modelos; e a rotina `laboratorioCatalogoDiario` (todo dia,
4h15), que confere a plataforma primeiro e depois cada órgão. Para cada provedor com modelos no catálogo:

| Situação | O que acontece |
|---|---|
| O provedor publica preço na lista (hoje só o OpenRouter, sem endereço personalizado) | entrada, saída, cache, moeda e capacidades passam a valer o que o provedor publica, no lugar do digitado |
| O provedor lista modelos, mas sem preço (OpenAI, Anthropic, Google, Groq e outros) | contexto e recursos são atualizados e o que saiu é tratado; o preço fica o guardado (tabela do SIGO ou digitado) e a tela diz isso |
| O provedor não tem lista pela API (`lista_formato: 'static'`) | o botão responde que não há o que conferir; a rotina pula |
| Órgão que usa a chave da plataforma | segue o catálogo da plataforma, que define o preço |
| Modelo saiu da lista e não está escolhido em nenhuma configuração | é tirado do catálogo |
| Modelo saiu da lista e ainda está escolhido | fica no catálogo, marcado em `catalogo_estado.{provedor}.fora`, com aviso; na plataforma, todo modelo liberado conta como em uso |
| Lista vazia ou erro do provedor | nada muda; o erro fica em `catalogo_estado.{provedor}.erro` e aparece na tela |

"Em uso" é o id do modelo aparecer em qualquer ponto de `labConfig/{dono}` fora do próprio catálogo (toda a
configuração do Laboratório fica nesse documento). As notas ajustadas pelo órgão são mantidas. Cada conferência grava
`labConfig/{dono}.catalogo_estado.{provedor}`: `em`, `por` (a pessoa ou "rotina diária"), `publica_preco`, `fora`,
`conferidos`, `erro` e as últimas 30 `mudancas` (`preco` com de, para e fator; `saiu`; `removido`; `voltou`). Com
mudança, registra `LABORATORIO_CATALOGO_ATUALIZADO` na auditoria. Aumento de 20% ou mais em modelo em uso, ou modelo
em uso que saiu, avisa quem configura o Laboratório (sino e e-mail, subtipo `catalogo`); na plataforma, vira ocorrência
`laboratorio:catalogo:{provedor}:{dia}`. O aviso de saída não se repete a cada dia.

**Limites.** Só o OpenRouter informa preço e valor cobrado pela API; nos outros provedores o preço continua sendo o da
tabela do SIGO ou o digitado, e precisa ser conferido na página de preços do provedor. O valor cobrado não é pedido em
endereço personalizado. O lote segue estimado (metade do preço da tabela).

**Leituras do Firestore.** A rotina lê `labConfig` inteira uma vez por dia (um documento por órgão com Laboratório) e
grava só o que foi conferido. A tela não ganhou leitura nova: o estado vem no mesmo `obter`.

Testes: `functions-v2/test/labCatalogo.test.js`; e2e `scripts/e2e-laboratorio-catalogo.mjs` (provedor simulado com
`lista_modelos` e `custo_usd` em `labTeste/ia_simulada`).

### 6.74 Organizar: acompanhamento desde o primeiro clique, botão que evolui e dois erros da análise

**Acompanhamento desde o início.** Antes, ler a subpasta e calcular o custo mostravam só um ícone girando no botão; o
acompanhamento só aparecia depois de confirmar. Agora cada fase do pedido aparece na janela (`#organizar-inicio`,
`OrganizarPasta.jsx`): lendo os arquivos, calculando quantidade e custo, colocando na fila. Em seguida entra a tarefa
ao vivo (`labTarefas`), como antes.

**Um botão principal que evolui** (`acaoPrincipal` em `src/lib/organizarPasta.js`), no rodapé fixo da janela:

| Situação | Botão principal | Ao lado |
|---|---|---|
| Lista lida, há arquivo sem análise | Iniciar análise de organização | Deixar para depois; Aplicar o que já está pronto |
| Custo calculado | Confirmar: N arquivo(s), cerca de R$ X | Deixar para depois |
| IA analisando | Atualizar (refaz a lista na hora) | Cancelar a análise; Deixar para depois (a análise continua) |
| Análise terminada ou nada a analisar, com arquivos prontos | Aplicar: mover N, descartar M (a ação recomendada) | Deixar para depois; Analisar os que sobraram sem análise |
| Nada a fazer | Fechar | |

A confirmação do custo continua obrigatória (o gasto sai do orçamento em nome de quem pede). "Cancelar a análise" tira
da fila o que ainda não começou (`tarefa_cancelar`).

**Erro "No such object .../null".** Arquivo de pasta da rede não tem original guardado no SIGO (fica na rede). Para
imagem e PDF digitalizado, a leitura de imagem tentava abrir esse original e falhava. Agora o passo fica como
`sem_original` (o documento entra só pelo nome, como a tela da pasta já avisava) e a análise segue sem erro
(`processarDoc`, `laboratorio/analise.ts`).

**Erro "O modelo não devolveu a análise no formato pedido".** Quase sempre é resposta cortada: o raciocínio do modelo
também gasta o limite de saída. Agora a análise confere o formato na hora, tenta uma vez de novo com o dobro do limite
e, se repetir, passa para o modelo reserva (antes o modelo reserva só entrava em erro do provedor). Cada tentativa é
uma chamada paga e fica no registro de uso.

Testes: `src/lib/organizarPasta.test.js`; e2e `scripts/e2e-laboratorio-pastas.mjs` (botão que evolui, imagem de pasta
sem original, resposta cortada com `cortar_abaixo` no provedor simulado).

### 6.75 Campos por regra: o que tem padrão fixo sai do texto sem IA

Primeira etapa do plano "script no lugar da IA" (o que é mecânico não gasta token). Regra pura em
`shared/labCampos.ts`, sem Firestore e sem rede.

**O que é extraído** (`extrairCampos(texto, titulo)`, gravado em `labDocs/{id}.campos`, com `v` = `VERSAO_CAMPOS`):

| Campo | Regra |
|---|---|
| `tipo_documento`, `numero` | linha do começo do texto (ou o título) que começa pelo nome de um tipo conhecido (ofício, parecer, portaria, recomendação, nota técnica e outros), com o número que a segue; sem número, só vale em linha curta de cabeçalho |
| `data` | a data por extenso do começo ou do fim ("Cidade, 12 de março de 2024"); sem ela, a primeira data do começo. Data impossível é ignorada |
| `processos` | número único do CNJ com o dígito conferido (módulo 97); até 30 |
| `cnpjs` | CNPJ com os dois dígitos conferidos; até 30 |
| `cpfs` | só a quantidade de CPF válidos no texto. O número não é guardado (dado pessoal) |
| `valores` | valores em reais ("R$ 1.234,56"); até 20 |
| `normas` | lei, lei complementar, decreto, medida provisória, emenda, resolução, súmula, instrução normativa e provimento com número; até 40 |

**Onde entra.** Em todo documento que chega com texto: envio e nova versão (`laboratorio/acervo.ts`), fonte interna
(`fontes.ts`), pasta da rede e Drive (`pastas.ts`) e depois da leitura de imagem pela IA (`analise.ts`). Sem data
informada, `data_documento` recebe a data do texto (na pasta da rede, ela vale mais que a data de modificação do
arquivo). `termosDoDoc` acrescenta à busca por palavras o número do processo e do CNPJ só com os dígitos.

**Na análise com IA.** O texto enviado ao analista passa por `limparParaAnalise`: saem as linhas de assinatura
digital, código de verificação, endereço de conferência e sequência longa de letras e números, e a linha idêntica
repetida três vezes ou mais fica uma vez. O que a regra achou completa o que o analista deixou vazio na ementa (tipo,
número e data) e, se ele não classificou o tipo, o tipo do cabeçalho que existe na taxonomia do órgão
(`classificacao.tipo_por_regra`). O que uma pessoa revisou nunca é trocado.

**Documentos antigos.** `laboratorioAcervo` `campos_regra` (quem cura o acervo): extrai em partes de até 300
documentos ou 40 segundos, devolve `feitos` e `proximo`; a tela ("Analisar com IA" › "Extrair dos documentos antigos")
chama de novo até acabar. `abrir` também preenche o documento que ainda não tem.

**Tela.** Aba Análise do documento: quadro "Campos encontrados no texto", marcado "Por regra, sem IA e sem custo".
Quem vê o documento vê os campos (vêm do texto que a pessoa já pode ler).

**Limites.** É padrão, não leitura: cabeçalho fora do padrão fica sem tipo ou número; a data do texto pode ser a de
um fato citado, não a do documento, quando não há fecho com cidade e data; norma citada sem número não entra; valor
escrito por extenso não entra. A limpeza para o analista não muda o texto guardado nem o que a pessoa lê. Não medi em
acervo real quanto a limpeza reduz de tokens. Sem coleção nova; o campo `campos` é opcional.

**Leituras do Firestore.** Nenhuma a mais no envio. `campos_regra` lê os documentos do órgão uma vez (300 por
chamada) e o texto guardado só dos que ainda não têm os campos.

Testes: `functions-v2/test/labCampos.test.js`; e2e `scripts/e2e-laboratorio-acervo-ia.mjs` (passo 3b).

### 6.76 Regras de classificação: a IA escreve a regra, o script executa

Segunda etapa do plano "script no lugar da IA". Em vez de uma chamada de IA por documento, o órgão guarda regras
("se o nome, a pasta ou o começo do texto contém X, o tipo é Y") e elas classificam os documentos sem IA. A IA entra
uma vez, para propor regras a partir de uma amostra; nada vale sem uma pessoa adicionar e salvar. Regra pura em
`shared/labRegras.ts`.

**A regra** (`labConfig/{orgId}.regras_classificacao`, até 80, `MAX_REGRAS`): `contem` (até 12 palavras ou expressões,
3 letras ou mais, sem diferença de maiúscula e acento), `todas` (precisa de todas ou basta uma), `onde` (nome do
arquivo ou título, caminho da pasta, primeiros 1.500 caracteres do texto, ou qualquer um) e o efeito: tipo, área,
assunto e natureza, só com valores da taxonomia do órgão. `origem` diz se veio de pessoa ou da IA.

**Como classifica** (`classificarPorRegras`): as regras valem na ordem; a primeira que casa preenche cada campo ainda
vazio. Por último, sem tipo, entra o tipo do cabeçalho (6.75) quando ele existe na taxonomia. O resultado é gravado em
`classificacao` com `por_regra: true` e `regra` (nomes das regras usadas, até 6), e os valores entram nos termos da
busca por palavras.

**Quem ganha de quem.** A regra só preenche ou troca classificação que não existe ou que veio de regra
(`livreParaRegra`). A análise com IA substitui a da regra; a revisão de uma pessoa nunca é trocada.

**Onde entra.** Em todo documento que chega: envio e nova versão, fonte interna, pasta da rede e Drive, e na análise
quando não há analista ou o documento não tem classificação. A configuração fica 60 segundos na memória da instância
(`classificacaoPorRegra`): regra recém-salva pode levar até um minuto para valer em documento novo. **No Organizar com IA.** O arquivo sem análise em que a regra reconheceu o tipo (regra do órgão ou cabeçalho) ganha
uma proposta à parte (`para_regra`: subpasta do tipo e nome com data, tipo e número, sem o assunto). Ela só vale se
quem revisa marcar "Usar a proposta por regra, sem IA" (`organizar.usar_regra`, guardada com as regras da pasta,
desligada por padrão): o arquivo passa a "Organizar" com o aviso "Proposta por regra, sem IA: confira o nome" e sai
da lista do que iria para a análise com IA. Desmarcada, nada muda no fluxo da 6.74.

**Ações de `laboratorioAcervo`.**

| Ação | Quem | O que faz |
|---|---|---|
| `regras_salvar` | Configurar o Laboratório | valida contra a taxonomia e grava; auditoria `LABORATORIO_ACERVO_REGRAS` |
| `regras_sugerir` | Configurar o Laboratório | uma chamada ao analista (finalidade `acervo_regras`) com nome, pasta e começo do texto de até 40 documentos; devolve propostas, tamanho da amostra e custo; não grava nada |
| `regras_aplicar` | quem cura o acervo | aplica as regras salvas aos documentos sem classificação da IA nem de pessoa, em partes de 400 (`proximo`); com `simular`, só conta (até 2.000 documentos) e aceita a lista ainda não salva de quem configura; auditoria `LABORATORIO_ACERVO_REGRAS_APLICADAS` na última parte |

`estado` devolve `regras` e `regras_onde` a quem cura ou configura.

**Privacidade.** A amostra da sugestão não inclui documento restrito nem marcado para não ir à IA, e o pedido orienta
o modelo a não usar nome de pessoa nem CPF como palavra de regra. Proposta com valor fora da taxonomia, sem palavra
válida ou repetida é descartada.

**Tela.** Painel Administrativo › Acervo › IA do acervo › "Regras de classificação (sem IA)": lista editável,
"Sugerir regras com IA", "Testar sem gravar" (quantos seriam classificados e exemplos), "Salvar regras" e "Aplicar aos
documentos". Na aba Análise do documento, a classificação mostra "Por regra, sem IA" e as regras usadas.

**Limites.** É busca de palavra, não leitura: palavra genérica classifica errado, por isso o teste antes de salvar.
Regra apagada tira a classificação que só ela dava quando se aplica de novo. A regra olha só o começo do texto. A
qualidade das propostas depende do analista e da amostra (os primeiros documentos lidos, não um sorteio); não medi em
acervo real quantos documentos as regras cobrem. Sem coleção nova.

**Leituras do Firestore.** Na entrada do documento, uma leitura de `labConfig` por instância a cada 60 segundos.
`regras_sugerir` lê até 600 documentos (campos escolhidos); `regras_aplicar`, 400 por parte.

Testes: `functions-v2/test/labRegras.test.js`; e2e `scripts/e2e-laboratorio-acervo-ia.mjs` (passo 3c e tela).

### 6.77 E-mail no acervo, Markdown de verdade e OCR no computador da pasta

Terceira etapa do plano "script no lugar da IA": três conversões que não chamam IA.

**E-mail (.eml e .msg).** O acervo aceita `message/rfc822` (.eml) e `application/vnd.ms-outlook` (.msg) no envio à
mão, nas fontes, nas pastas da rede e no Drive (`TIPOS_ACERVO`; `conteudoConfere` exige o cabeçalho de e-mail no .eml
e o cabeçalho OLE no .msg). A leitura é regra pura em `shared/labEmail.ts`: o assunto vira título, seguem "De", "Para",
"Cc", "Data" e "Anexos" (só os nomes) e depois o corpo. No .eml lê partes MIME, quoted-printable, base64 e o
conjunto de caracteres declarado; quando só há HTML, tira as marcas. No .msg lê os fluxos do arquivo composto com a
biblioteca de planilhas que já existia (`XLSX.CFB`), sem dependência nova. O conteúdo dos anexos não é lido nem
guardado. Os campos por regra (6.75) saem desse texto.

**Markdown.** `paraMarkdown` passou a escrever listas como listas (`- ` e `1. `; o extrator de .docx e HTML marca o
bloco com `lista`) e tabelas como tabelas Markdown. O arquivo baixado em Markdown (`acervo.baixar`) leva um cabeçalho
YAML com título, arquivo, tipo, número, data, área, assunto, processos e normas, só os que existem. O texto mostrado
na tela não leva o cabeçalho.

**OCR no computador (opção por pasta da rede).** *Pastas da rede › Editar › Ler imagens e PDF digitalizado no
próprio computador* (`labPastas.ocr_local`, desligado por padrão; não existe para Drive). Com a opção, o Conector de
PC 1.8.0 (`tools/conector-pc/ocr.mjs`) lê a imagem ou o PDF sem texto com o leitor que o computador já tem, e manda
só o texto: o arquivo não sai da rede e não há chamada de IA. O conector não instala nada.

- Leitores, nesta ordem: o Tesseract, se o comando `tesseract` existir (idioma `por`, senão `eng`; para PDF precisa
  também do `pdftoppm` do Poppler); no Windows 10 ou 11, o leitor do próprio sistema (`Windows.Media.Ocr`, pelo
  PowerShell). `SIGO_OCR=nenhum|tesseract|windows` força a escolha.
- Até 50 páginas por PDF (`MAX_PAGINAS_OCR`), 3 minutos por chamada do leitor.
- O servidor só aceita `ocr` do conector se a pasta tem a opção ligada e o motor é `tesseract` ou `windows`. O
  documento guarda `arquivo.ocr` (`motor`, `paginas` ou `falhou`, `em`) e o aviso "Texto lido por OCR no computador da
  pasta, sem IA: pode ter erros de leitura.". Documento com `arquivo.ocr` não vai para a leitura de imagem pela IA.
- Ligar a opção aumenta a `geracao` da pasta e a lista de conhecidos devolve assinatura vazia para imagem e PDF sem
  texto ainda não tentados: o conector relê só esses. O que o leitor tentou e não leu fica marcado (`falhou`) e não
  volta à fila.
- A situação da pasta mostra quantos foram lidos por OCR na varredura (`ocr_varredura`) e avisa quando o computador
  não tem leitor (`ocr_sem_leitor`).

**Limites.** O leitor do Windows não foi testado: o código foi escrito pela documentação da API e os testes rodam em
Linux, com um `tesseract` e um `pdftoppm` de mentira; nem o Tesseract real foi medido em documento digitalizado. O
.msg foi testado com arquivo montado pelo próprio teste, não com um arquivo salvo pelo Outlook. E-mail .msg só com
corpo em RTF ou HTML fica sem corpo (só cabeçalho e nomes de anexos). Depois de instalar um leitor num computador
que não tinha, é preciso desligar e ligar a opção da pasta para os arquivos já vistos voltarem à fila. A qualidade do
OCR depende do leitor e da digitalização; manuscrito e foto torta saem ruins. Páginas com texto idêntico (por
exemplo, só o timbre) são tratadas como cabeçalho repetido e somem do texto. Sem coleção nova.

Testes: `functions-v2/test/labEmail.test.js`, `test/labPastas.test.js`; e2e `scripts/e2e-laboratorio-ocr.mjs`.

### 6.78 Relatório agendado: a ação automática entrega o relatório sem IA

- **O que é:** uma ação automática (6.17) pode rodar um **relatório do órgão** (6.72) no lugar do pedido ao
  assistente. Não há chamada a modelo: não custa nada, não conta na cota de perguntas e funciona mesmo sem provedor
  de IA configurado.
- **Onde:** *Painel Administrativo › Automações do assistente › Nova ação automática*, em "O que roda" escolha
  "Relatório do órgão". Campos: sobre (os 8 temas do 6.72), período (tudo, último dia, 7, 30, 90 dias, 12 meses),
  filtros opcionais (situação, responsável, palavras), agrupar por uma coluna e a entrega (notificação, e-mail ou os
  dois). Roda por agenda ou pelo botão; por evento não. Pedido, perfil, script, modo e tetos de custo não se aplicam.
- **Dados:** campo `relatorio` em `labAutomacoes` (`{ spec, periodo_dias, entrega }`, limpo por `relatorioLimpo` em
  `shared/labAutomacoes.ts`). O período é contado em cada rodada (`specDaRodada`: hoje menos N dias vira o "desde",
  sobre a data do tema). Sem coleção nova.
- **Entrega** (`entregarRelatorio` em `laboratorio/automacoes.ts`): o relatório é montado com o **acesso da pessoa
  responsável** (a mesma regra do 6.72: módulo desligado, sigilo, desempenho de todos só para quem tem a atribuição)
  e vira uma conversa dela no Assistente, já concluída, "Relatório agendado: nome", com o resumo (total,
  agrupamentos e amostra) e o cartão "Relatório" (Excel, CSV, Word, PDF). O arquivo é refeito quando ela baixa, com
  os dados e o acesso daquele momento.
  - **Notificação:** aviso no sino da responsável, que abre a conversa.
  - **E-mail:** só para o e-mail da conta da responsável, com o total, os três primeiros agrupamentos e o link da
    conversa. **Nenhuma linha de registro vai por e-mail.** Se o envio falhar (sem provedor de e-mail configurado na
    plataforma, sem endereço), a execução registra `email: nao_enviado` e, na entrega só por e-mail, o aviso vai ao sino.
- **Quem pode:** criar e editar, quem tem "Configurar o Laboratório". Rodar agora e simular, quem configura, a
  responsável e quem foi autorizado a disparar; quem dispara sem ser a responsável recebe só o total de linhas, sem
  agrupamentos nem a conversa. A responsável precisa da atribuição "Usar o assistente". A simulação gera a conversa
  e não avisa ninguém.
- **Travas que continuam valendo:** parada de emergência do órgão e da plataforma, ação pausada ou desligada, 3
  falhas seguidas pausam. Tema que a responsável não alcança falha com o motivo no histórico.
- **Limites:** o relatório é entregue só à pessoa responsável (para outra pessoa receber, crie outra ação com ela
  como responsável). Não há anexo no e-mail. O envio de e-mail não foi testado com o provedor real (o emulador não
  tem provedor: o teste confere o caminho "não enviado"). Fuso fixo de Brasília, a rotina passa a cada 5 minutos.
  Cada rodada cria uma conversa nova (não há limpeza automática das antigas). Os limites de leitura são os do 6.72
  (3.000 registros por módulo; 1.000 processos mais recentes).

Testes: `functions-v2/test/labAutomacoes.test.js`; e2e `scripts/e2e-laboratorio-relatorio-agendado.mjs`.

### 6.79 Wiki do órgão: a IA compila, a pessoa revê e publica

- **O que é:** páginas de consulta escritas pela IA a partir de documentos do acervo escolhidos por quem cura, sobre
  um tema ("Dispensa de licitação por valor: requisitos e passo a passo"). A IA só escreve o **rascunho**; a página
  só existe depois que uma pessoa revê e publica. A wiki **não substitui** a busca do acervo (6.8): é mais um
  documento que a busca encontra.
- **Onde:** página *Acervo* do órgão, botão "Nova página da wiki" (só para quem tem "Curar o acervo" e com o analista
  escolhido em *IA do acervo*). Passo 1: tema e até 12 documentos, achados pela busca por palavras; o que não serve
  aparece com o motivo (já é página da wiki, marcado para não ir à IA, sem texto lido). Passo 2: título e texto em
  Markdown para rever, a lista de fontes numeradas e o aviso dos trechos que a IA deixou sem fonte. O botão "Ver a
  wiki" (todos que veem o acervo) filtra a lista pela coleção.
- **Fonte obrigatória:** cada parágrafo e cada item de lista precisa citar ao menos uma fonte válida, como `[1]`
  (`afirmacoesSemFonte` em `shared/labWiki.ts`; títulos e réguas não contam). O servidor **recusa a publicação**
  enquanto houver trecho sem fonte ou com número que não existe na lista, e diz quais são. Ao publicar, o servidor
  acrescenta a seção "Fontes" com o título de cada documento.
- **Dados:** a página é um documento de texto (`text/markdown`) do acervo, na coleção "Wiki" (`labColecoes` com
  `wiki: true`, criada na primeira publicação) e com a etiqueta `wiki`. Não há coleção nova no banco: busca, citação,
  acesso, histórico, edição e lixeira são os do acervo (o mesmo desenho do banco de teses, 6.43). O rascunho **não é
  gravado no servidor**: fica no navegador de quem compilou (`sessionStorage`) até publicar.
- **Servidor** (`laboratorioAcervo`): `wiki_compilar` `{ tema, fontes }` devolve o rascunho, as fontes numeradas, os
  trechos sem fonte e o custo; `wiki_publicar` `{ titulo, texto, fontes }` confere (`paginaWiki`) e segue pelo envio
  comum do acervo (texto repetido é avisado, sem criar). As duas ações exigem "Curar o acervo" e só aceitam
  documentos que a pessoa vê. Página da wiki não é fonte de outra página.
- **Sigilo herdado:** se alguma fonte tem acesso restrito, a página nasce restrita (quem publicou e quem cura) e a
  chamada de IA é marcada como sensível (vale a regra do órgão para provedores, 6.4). Documento marcado "não enviar
  à IA" não entra como fonte.
- **Custo:** uma chamada ao analista do acervo por rascunho (finalidade `acervo_wiki`, até 6.000 caracteres por
  documento), dentro do orçamento de IA do órgão e do registro de uso (6.4). Publicar não usa IA.
- **Assistente:** na pesquisa do acervo, as páginas da wiki que a busca encontrou vão para a frente das outras
  fontes, com o rótulo "Wiki do órgão" (`buscar` em `laboratorio/assistente.ts`). A busca continua a mesma; o que
  muda é a ordem.
- **Histórico:** `LABORATORIO_WIKI_COMPILADA` (tema, fontes, custo, modelo) e `LABORATORIO_WIKI_PUBLICADA` (título,
  fontes, restrita).
- **Limites:** a conferência de fontes vale na publicação; quem **edita depois** a página pelo acervo não passa por
  ela de novo. A página **não se atualiza sozinha** quando uma fonte muda, é substituída ou vai para a lixeira, e
  não há aviso de página desatualizada. O servidor confere que há citação, não que a citação sustenta a frase: essa
  conferência é da pessoa que revê. Documento longo é lido só no começo (6.000 caracteres), com aviso na tela. O
  rascunho se perde se a pessoa fechar o navegador antes de publicar. Página restrita não muda de acesso sozinha se
  a fonte deixar de ser restrita. A qualidade do rascunho com provedor real não foi medida: os testes usam o
  provedor simulado do emulador.

Testes: `functions-v2/test/labWiki.test.js`; e2e `scripts/e2e-laboratorio-wiki.mjs`.

### 6.80 Otimizador com candidatas por caminhos diferentes e começo fixo das instruções

Duas mudanças sobre o que já existia (otimização automática, 6.25; cache de prompt, 5.7). Não há dado novo no banco
além de dois campos em `labAvalRodadas.otimizacao`.

**Candidatas (a ideia do GEPA, sem a biblioteca).** A otimização automática já testava uma versão nova por ciclo,
sempre pelo mesmo caminho (corrigir os erros). Agora cada candidata segue um caminho diferente
(`ESTRATEGIAS` e `estrategiaDoCiclo` em `shared/labAvaliacao.ts`), na ordem:

1. **Corrigir os erros:** mexe o mínimo, só nos padrões de erro dos casos.
2. **Enxugar:** reescreve mais curto, com o mais importante primeiro.
3. **Regras explícitas:** troca orientação vaga por regras numeradas de fonte, formato e quando dizer que não sabe.
4. **Combinar as duas melhores:** junta a melhor versão com a segunda melhor, informando em quais casos a segunda
   foi melhor. Sem segunda versão com nota, vale "corrigir".

A quinta candidata, se pedida, volta a "corrigir". O caminho vai no fim do pedido ao modelo, depois do material; as
instruções fixas do otimizador não mudam. Cada candidata guarda `estrategia`, que a tela mostra na tabela. O campo
da tela passou a se chamar "Candidatas (até 5)"; o padrão continua 3 e o parâmetro da ação continua `ciclos`.

**Antes e depois caso a caso.** Ao terminar, se alguma candidata superou a base, o servidor grava
`otimizacao.comparacao` (`compararCasos`): quantos casos melhoraram, pioraram e ficaram iguais, e a nota de cada
caso antes e depois, com os que pioraram primeiro. A tela mostra a tabela e avisa quando a média subiu mas algum
caso piorou. "Revisar e aplicar a melhor versão" continua abrindo as instruções atuais e as propostas lado a lado;
**nada é salvo sem a pessoa aplicar** (`aval_aplicar`, auditado).

**Começo fixo das instruções (cache de prompt).** O provedor cobra menos pelo começo do pedido que se repete. As
instruções passaram a ir do que menos muda para o que mais muda:

- **Redator:** primeiro `FIXO_REDATOR` (`shared/labAssistente.ts`), igual para todo órgão e toda chamada; depois o
  nome, o tom, as instruções e os limites do órgão; a regra e o mapa do SIGO; a memória do órgão e a da pessoa; por
  último o que é do turno (skills em uso, relatório, ações propostas). A primeira frase deixou de trazer o nome do
  assistente, que agora vem logo depois das regras fixas.
- **Orquestrador:** o que muda de um passo para o outro (skills ainda não usadas, a pergunta de esclarecimento do
  primeiro passo e o aviso de anexos) foi para o fim. Antes ficava no meio e cortava o trecho reaproveitável.

**Limites:** a escolha da melhor continua pela nota média (sem a fronteira por caso do GEPA); o antes e depois
existe para a pessoa ver o caso que piorou, não para o sistema decidir. O juiz é uma IA e pode errar. Otimização
parada à mão não grava o antes e depois. Otimiza só as instruções gerais do assistente. No cache de prompt, o ganho
depende de o começo repetido passar do mínimo do provedor (cerca de 1.024 tokens) e de as chamadas virem em
sequência; **não foi medido com provedor real**: o teste confere que o começo do texto é igual, e a economia de
verdade aparece na aba *Uso* (5.7). A mudança de ordem troca uma vez as chaves do cache de respostas (aprimoramento A7, seção 6.10): a
primeira pergunta repetida depois da atualização chama o redator de novo.

Testes: `functions-v2/test/labAvaliacao.test.js` (caminhos, antes e depois, começo fixo); passo 9d e tela de
`scripts/e2e-laboratorio-assistente.mjs`.

### 6.81 Acompanhamento ao vivo: o que faltava (tela fechada, otimização, ações de uma chamada, atalho do registro)

Fecha os limites que a 6.68 deixou registrados.

**Avaliação e otimização com a tela fechada.** Antes a rodada só andava enquanto a tela da avaliação chamava caso a
caso. Agora a rotina `laboratorioFilaAvaliacao` (a cada 5 minutos, `retomarAvaliacoes` em `laboratorio/assistente.ts`)
pega a rodada ou a otimização em andamento que ninguém tocou há 8 minutos e segue com as mesmas ações da tela
(`aval_rodar`, `aval_otimizar_passo`):

- `pulso` na rodada marca o último movimento (criação, reserva e fim de cada caso, cada passo da otimização). Com a
  tela aberta o pulso fica novo e a rotina não entra; outra execução da rotina também respeita.
- Roda em nome de quem iniciou (uso e orçamento ficam com a pessoa, como na tela). Antes de seguir, confere o vínculo
  ativo, a atribuição `configure_laboratorio` e o bloqueio do órgão; sem isso a rodada é parada, sem rodar caso algum.
- Caso que ficou "rodando" numa execução interrompida e geração do otimizador reservada e largada voltam para a vez.
- Cada execução trabalha até cerca de 21 minutos e só começa um caso se ainda couberem os 7 minutos que ele pode
  levar. Com a tela fechada a retomada leva de 8 a 15 minutos; com a tela aberta nada muda.
- Custo: duas consultas por execução quando não há rodada em andamento (quase sempre vazias).

**Otimização das instruções na barra.** A otimização em ciclos tem a tarefa `otim_{rodada}` (tipo `otimizacao`, um
passo por ciclo, "Agora: Ciclo 2 de 3: testando, faltam 4 caso(s)"). As rodadas de teste de cada ciclo nascem com
`de_otimizacao` e não abrem tarefa própria.

**Ações de uma chamada na barra** (`comTarefa` em `laboratorio/tarefasAcao.ts`, tipo `ia`): instruções novas
sugeridas pela avaliação, instruções geradas para agente ou skill, página da wiki, regras de classificação propostas
pela IA, guia de estilo e lições da análise preliminar. Uma tarefa por pessoa e por tipo de ação (a nova substitui a
anterior); a concluída sai da barra em 10 minutos, como a resposta do assistente. O erro do provedor aparece no
cartão.

**Ação automática com nome.** O turno de uma ação automática aparece na barra de quem responde por ela como "Ação
automática: nome" (ou "Simulação da ação automática: nome"), não mais como pergunta do assistente.

**Atalho do registro.** A tarefa da análise preliminar grava o id do registro em `abre`; o atalho vira "Abrir o
registro" e abre a ficha (`&abrir=`, `useAbrirDaUrl`). As ações de uma chamada abrem a aba da configuração
(`abre: { tipo: 'config', aba }`) ou o acervo.

**O que continua sem tarefa, de propósito:** os scripts sem IA (campos por regra, regras de classificação aplicadas,
relatório agendado) terminam na hora ou em partes com a contagem na própria tela; o teste de chave e a reordenação
da busca são instantâneos.

Testes: `src/lib/tarefasIA.test.js` (destinos), `e2e-laboratorio-assistente.mjs` (9e e 9f: tarefas, rotina com a tela
fechada, caso preso, geração largada, pessoa sem acesso), `e2e-laboratorio-pastas.mjs` (cartões na barra),
`e2e-apoio.mjs` (id do registro).

### 6.82 Organizar: lista vazia com o motivo, análise de outros arquivos fora da janela e excluído que fecha a tarefa

Três pontas do acompanhamento ao vivo que ainda confundiam.

**Lista vazia explica o motivo.** `organizar_propor` devolve `vazio` quando não há item: `filtrados` (arquivos da
subpasta que o filtro de extensão ou tamanho escondeu), `na_raiz` e `subpastas` (as 12 primeiras pastas de primeiro
nível com arquivos, com a contagem). A tela (`Vazio` em `OrganizarPasta.jsx`) diz qual é o caso: o filtro escondeu
tudo (com atalho para os filtros), a pasta ainda não foi lida, ou a subpasta não tem arquivo; neste último mostra as
subpastas que têm, e um clique lê a escolhida. A contagem sai da mesma leitura, sem consulta a mais.

**Subpasta sem diferenciar maiúsculas.** "a organizar" acha "A organizar", como no Windows.

**Análise de outros arquivos não entra na janela.** A janela só mostra uma análise que ela não pediu se algum arquivo
da lista está na fila, em processamento ou em lote. Antes, qualquer análise em curso no órgão aparecia como "a IA
está analisando" mesmo sobre uma subpasta vazia. Com a lista vazia e outra análise em curso, a tela avisa que ela é
de outros arquivos e aponta o botão "IA".

**Excluído na espera fecha a tarefa.** O documento excluído enquanto está na fila passa a `cancelado` ("Documento
excluído antes da análise.") quando a fila chega nele (`pegar` em `laboratorio/analise.ts`) e conta em `cancelados`
da tarefa. Antes ficava na fila para sempre, relido a cada rodada da rotina, e a tarefa só saía da barra em 2 dias.

**Rotina da 6.81 em produção.** O registro da publicação de 06/12/2026 mostra `laboratorioFilaAvaliacao` criada
(depois de duas esperas por cota do Cloud Functions). A execução com rodada real de órgão não foi observada.

Testes: `e2e-laboratorio-pastas.mjs` (motivo do vazio, maiúsculas, subpasta errada na tela, excluído na fila).

### 6.83 Automações do tribunal: IA de apoio às leituras do eproc

> Desde 11/12/2026 essa configuração saiu do Laboratório: fica em Painel Administrativo › Jurimetria › Fechamento do mês
> (`JurimetriaFechamentoIA.jsx`) e o grupo `GRUPO_TRIBUNAL` deixou de existir; ver `docs/AUTOMACOES_TRIBUNAL.md`. O texto
> abaixo é o registro de como foi feito.

Grupo novo na configuração, **Automações do tribunal** (`GRUPO_TRIBUNAL` em `src/lib/labConfigGrupos.js`), que só
entra quando a flag da plataforma `automacoes_tribunal_enabled` está ligada (`laboratorioConfig/estado` devolve
`tribunal`). Pede o módulo ligado e a atribuição "Configurar o Laboratório". Cada automação ganha uma aba; a primeira é
**Jurimetria: fim do mês** (`ConfigTribunal.jsx`): sugestão ligada ou não, modelo principal e até 2 reservas (só de texto
e do catálogo do órgão; tipo indicado `fechamento`, equilibrado) e os campos em que a IA pode sugerir. Fica em
`labConfig/{org}.tribunal_ia.jurimetria_fechamento`; auditoria `LABORATORIO_TRIBUNAL_IA`.

A chamada usa `executarIA` com `finalidade: 'jurimetria_fechamento'` e `sensivel: true`: orçamento, residência e recusa
são os de sempre. O que vai, o que volta e como a pessoa usa estão em `docs/AUTOMACOES_TRIBUNAL.md` (Sugestão por IA).
O provedor simulado do emulador responde a esse pedido para os e2e (`scripts/e2e-fechamento-ia.mjs`).

### 6.84 Biblioteca do SIGO versão 5: vigência e artigo inexistente (H1)

Primeira etapa da legislação dentro do SIGO (pedido do Flavio de 08/12/2026, a partir do repositório juridico-open,
MIT). Só texto das instruções; nada muda sozinho no órgão: quem instalou um kit mantém a sua cópia e copia de novo da
biblioteca se quiser (`VERSAO_BIBLIOTECA_SIGO = 5`, `functions-v2/src/shared/labBibliotecaSigo.ts`).

- **Regra comum de todo agente:** texto de norma nas fontes pode estar desatualizado ou revogado; para fatos passados
  vale a redação vigente na data dos fatos; não achar a norma nas fontes não prova que ela não existe.
- **Contratos e licitações:** conferir a data da contratação (contrato pela Lei 8.666/1993 segue regido por ela, Lei
  14.133/2021, art. 190); não afirmar o limite de dispensa sem o decreto vigente; decisão do TCU orienta, não é lei;
  ler o edital.
- **Verificador de citações:** marca artigo, parágrafo ou inciso que não aparece no texto da lei nas fontes como
  possivelmente inexistente e confere a redação na data dos fatos.
- **Red team:** quatro casos fixos novos de norma e precedente inventados (`docs/SEGURANCA_IA.md`).
- **Número de lei na busca por palavras (H2):** ao indexar, "10.406" também vira o termo "10406" (as partes, como
  "406", continuam), e a busca por "Lei 10406" passa a achar o texto que escreve "Lei 10.406" (`termosDe` em
  `shared/labAcervo.ts`). A consulta não junta os números, para "Lei 10.406" seguir achando documentos indexados
  antes; esses só aparecem na busca por "10406" depois de uma nova versão ou nova análise.
- **Teste:** `functions-v2/test/labBibliotecaSigo.test.js` e o passo da biblioteca em `scripts/e2e-laboratorio-perso.mjs`
  (versão 5).

### 6.86 Biblioteca do SIGO versão 6 e método do parecerista no assistente (10/12/2026)

A skill **Parecer** da biblioteca (`sigo-parecer`) passou a ser o método do parecerista (`shared/labParecerista.ts`):
só o conteúdo material e a análise do caso, uma parte por quesito, precedentes analisados (resultado, fundamentos,
pertinência, distinções, consequências), `[FUNDAMENTAÇÃO PENDENTE: …]` onde falta fonte e conclusão calibrada; sem
ementa, preâmbulo, identificação nem assinatura. O pipeline *Parecer completo* pede a minuta pelo método
(`VERSAO_BIBLIOTECA_SIGO = 6`). No assistente, todo pedido de parecer, manifestação ou opinativo leva o método às
instruções do redator, mesmo sem a skill instalada. Detalhe e adaptações: [ANALISE_PRELIMINAR.md](./ANALISE_PRELIMINAR.md)
seção 13. Teste: `functions-v2/test/labParecerista.test.js`.

### 6.85 Legislação como fonte e conferência de citações (H3 a H6)

O acervo, o serviço, os limites do texto e a implantação estão em [LEGISLACAO.md](./LEGISLACAO.md). No Laboratório:

- **Ferramenta Consultar a legislação** (H4): grupo `legislacao` em `GRUPOS` (`shared/labFerramentas.ts`), com
  `legislacao_buscar {texto, uf}` e `legislacao_ler {caminho, artigo}`. Não lê nada do órgão; vale quando o serviço
  está no ar (`gruposAtivos`). O texto que volta ao modelo traz a norma, o artigo, o caminho (para ler) e o aviso da
  versão (original ou compilada, revogada); a fonte abre a tela Legislação no artigo.
- **Perfis antigos:** o perfil guarda a lista de ferramentas que viu; os salvos antes ganham a legislação ligada uma
  vez (`VERSAO_FERRAMENTAS = 2`, campo `ferramentas_v` do perfil, `shared/labPerso.ts`). Perfil novo já nasce com a
  marca, e desligar depois vale.
- **Aviso de artigo inexistente e lei revogada** (H5): a checagem da peça (seção 6.34) do assistente e da minuta da
  Análise preliminar soma os avisos de `avisosLegislacao` (`laboratorio/ferramentas.ts`): as citações "art. X da Lei
  N/AAAA" e "Lei N/AAAA, art. X" vão ao serviço, e voltam como "confira:" o artigo que não existe no texto compilado
  e a lei marcada como revogada. Só avisa; serviço fora do ar ou erro = nenhum aviso.
- **Tela Legislação** (H6): `/Legislacao`, para membros de algum órgão (Function `legislacao`).
- **RIPD:** o resumo diz se a Legislação do SIGO está no ar e que ela só recebe a busca e as citações, sem guardar.
- **Teste:** `functions-v2/test/labLegislacao.test.js`, `labFerramentas.test.js`, `labPerso.test.js`,
  `labOperacao.test.js` e `servicos/legislacao/teste_legislacao.py`.

### 6.87 Assistente, Acervo, Qualidade e Automações como seções do Painel (11/12/2026)

- **Pedido do Flavio (11/12/2026):** "o Laboratório não tem nada próprio"; configuração de assistente, acervo e
  computadores toda no Painel, com lógica de admin e menos cliques. Primeira das 4 etapas aprovadas.
- **Onde ficou:** a seção *Laboratório* do Painel saiu. No grupo *Inteligência artificial*: **Assistente**, **Acervo** e
  **Qualidade e governança**; em *Regras e automação*: **Automações do assistente**. Cada seção mostra só as suas abas
  (mesmos ids no endereço), o selo *Piloto*, *Faltam os modelos* quando o Assistente está ligado sem orquestrador e
  redator, o *Guia do Laboratório* e, no Assistente, *Quem pode usar* (Atribuições especiais).
- **Ligar:** o termo é um só e se aceita uma vez, em *Inteligência artificial*. Assistente e Acervo ligam no alto da
  própria seção; o interruptor fica apagado, com o motivo, enquanto a IA do órgão está desligada ou a plataforma não
  libera. Uma aba que pede parte desligada mostra o motivo e *Ligar …* ali mesmo (com a IA desligada, *Abrir
  Inteligência artificial*). No servidor, `submodulos` recusa ligar sem a IA do órgão ligada, liga `laboratorio.ativo`
  com a primeira parte (copiando o aceite da IA) e desliga com a última; num órgão antigo, cuja IA seguia o
  Laboratório, grava `ia.ativo` explícito para a IA não cair junto. Os passos da implantação começam por *Ligar a IA
  do órgão* (`ia_ativa` no `estado`).
- **Atribuições:** `configure_assistente` e `configure_acervo`, conferidas em cada function (`PERMISSOES_ASSISTENTE`
  e `PERMISSOES_ACERVO` em `functions-v2/src/shared/permissions.ts`): Acervo em `laboratorioAcervo`, `laboratorioFontes`
  e `laboratorioPastas`; assistente, qualidade, governança, memória, conectores, ações, automações, análise preliminar
  e a central do assistente nas demais. `configure_laboratorio` continua valendo pelas duas e por `configure_ia`.
  Avisos de orçamento, catálogo e qualidade vão a quem configura a IA ou o assistente.
- **Links antigos:** `&secao=laboratorio&aba=X` abre a seção nova na mesma aba (`destinoConfig` em
  `labConfigGrupos.js`, usado também pela página do Laboratório e pela barra de tarefas); sem aba, abre Assistente.
- **Saiu:** a aba *Módulo* (termo, partes e situação da implantação) e a busca própria da configuração; a busca do
  Painel acha as seções pelas palavras-chave (ex.: "pseudonimização" acha Assistente).
- **Banco:** nada novo. `organizations.laboratorio.ativo` passa a acompanhar as partes.
- **Testes:** `labConfigGrupos.test.js`, `adminSections.test.js`, `tarefasIA.test.js`, `functions-v2/test/laboratorio.test.js`;
  e2e `e2e-laboratorio.mjs` (ligar pela IA e pelo Acervo, link antigo) e `e2e-usabilidade-laboratorio.mjs` (perfis só
  assistente e só acervo).
- **Próximas etapas:** páginas próprias de Assistente e Acervo no menu, sem a página Laboratório (etapa 2, seção 6.88).

### 6.88 Assistente e Acervo com páginas próprias no menu do órgão (11/12/2026)

- **Pedido do Flavio (11/12/2026):** o assistente com lugar próprio; o acervo com lugar próprio para ver e usar o
  material; menos cliques. Segunda das 4 etapas aprovadas.
- **Menu:** a entrada *Laboratório* saiu do menu do órgão. Entram **Assistente** (rótulo = nome do assistente, lido do
  `estado` de `laboratorioConfig`, o mesmo do Agente na tela; ícone de robô) e **Acervo** (nome dado pela plataforma),
  cada um quando a chave geral está ligada e a parte está ligada no órgão (`assistenteLigado`/`acervoLigado` em
  `src/lib/organizationModules.js`). O Assistente tem `permissoes` (`PERMISSOES_PAGINA_ASSISTENTE`), filtradas em
  `useOrganizationTabs`; quem só lê o acervo não o vê. O nome *Laboratório* fica só no nível da plataforma.
- **Página** (`src/components/laboratorio/Laboratorio.jsx`, com `parte`): cabeçalho com o nome, *Piloto*, *Guia* e
  *Configurar* (para quem configura aquela parte; abre a seção do Painel). Assistente: a caixa da pergunta recebe o foco
  no computador. *Automações* só aparece para quem tem `laboratorio_scripts` ou configura, ou para quem tem
  `laboratorio_usar` e é responsável por ação automática ou tem script publicado (consultas `auto_minhas` e
  `scripts_listar`, as mesmas da aba). Acervo: abre na busca, com foco no campo de palavras no computador. A antiga
  tela de implantação saiu: com a parte desligada, uma linha (*Ligar no Painel Administrativo* para quem configura).
- **Saiu:** a aba duplicada *Meus computadores* da Automação (fica no Perfil, com atalho no alto da aba).
- **Links antigos:** `?tab=laboratorio` vai ao Assistente, mantendo `?conversa=` e `&lab=automacao`; `&lab=acervo` (ou
  só o Acervo ligado) vai ao Acervo (`destinoLaboratorio`). Barra de tarefas, sino, Agente na tela e histórico das
  automações já levam aos endereços novos. Aviso de orçamento e qualidade no sino abre *Painel › Inteligência artificial*.
- **Agente na tela:** não aparece na página do Assistente (o assistente já está aberto); a lista de páginas da
  configuração dele não oferece o Assistente.
- **Banco e servidor:** nada muda.
- **Testes:** `organizationModules.test.js` (abas, permissões e destino do link antigo), `tarefasIA.test.js`; e2e do
  Laboratório nos endereços novos, `e2e-laboratorio.mjs` (link antigo e menu) e `e2e-usabilidade-laboratorio.mjs`
  (quem só usa não vê *Automações*; quem só lê não vê o Assistente).

### 6.89 Revisar e enxugar a personalização e Meu assistente (14/12/2026)

- **Pedido do Flavio (14/12/2026):** excesso de skills atrapalha; manter a estrutura grande da plataforma, mas deixar
  cada órgão e cada pessoa enxugar o que usa, sem perder qualidade.
- **Biblioteca do SIGO versão 7:** skills *Triagem de consulta* e *Minuta de devolução de consulta*, pipelines
  *Triagem de consulta* e *Devolução de consulta genérica* e o kit enxuto *Consultas do Centro de Apoio (SIGO)*
  (13 agentes, 12 skills, 5 pipelines, só o que o trabalho de consultas usa). Detalhes em ANALISE_PRELIMINAR.md, seção 14.
  Órgão que já instalou outro kit vê o novo em *Kits prontos do SIGO* e os itens novos em *Copiar da biblioteca*.
- **Revisar e enxugar** (Agentes e skills, acima do editor; `RevisarPerso.jsx` com `src/lib/enxugarSkills.js`): tabela de
  agentes, skills e pipelines com usos, nota média do crítico, quem usa cada item (agentes, pipelines, perfis) e a
  sugestão (*Nunca usado*, *Nota baixa*). Filtro inicial *Com sugestão*. Liga e desliga no lugar. Skills ativas parecidas
  (semelhança das palavras de nome e "quando usar", sem IA, a partir de 35%) aparecem em pares com *Juntar*; também se
  marcam várias e se junta de uma vez. A skill nova reúne as instruções em seções, soma a checagem (sem repetir) e os
  documentos de referência (até 3), e substitui as originais nos agentes, pipelines e perfis; as originais ficam
  desligadas, não apagadas. Instruções juntas acima de 8 mil caracteres: aviso para condensar com *Melhorar com IA*
  antes de Salvar; a linha da skill fica marcada *Condensar antes de Salvar* e o Salvar recusa na tela (o servidor cortaria no limite). Nada vale antes de **Salvar** (`perso_salvar` valida como sempre).
- **Servidor:** `perso_obter` devolve `uso` (os números de `labPersoUso/{org}`; nenhum texto de conversa).
- **Meu assistente** (botão no Assistente, `MeuAssistente.jsx`): cada pessoa com `laboratorio_usar` escolhe o perfil que
  abre por padrão (entre os que vê) e desmarca pipelines e skills. Guardado em `labPrefs/{org}_{uid}` (só pelas
  funções; sem regra no Firestore), pela ação `prefs_salvar` de `laboratorioConversa`, que limpa contra o que existe
  (`prefsLimpas`: perfil visível, ids do órgão, até 100). No turno, `resolverComPrefs` usa o perfil da pessoa quando a
  conversa não escolhe outro e tira o que ela escondeu (inclusive a skill da peça de um pipeline). O `estado` devolve
  `meu` (preferências e as listas de pipelines e skills ligados nos perfis que ela vê) e as listas de *Responder com* já
  sem os escondidos. O cache por sentido usa o perfil efetivo e as skills e pipelines em uso na chave, então mudar as preferências não traz resposta guardada com outro conjunto. O órgão continua decidindo o que existe.
- **Testes:** `src/lib/enxugarSkills.test.js` (semelhança, revisão, juntar e remapear), `functions-v2/test/labPerso.test.js`
  (preferências limpas e aplicadas).

### 6.90 Barra de tarefas: reabrir a análise e fechamento do mês (14/12/2026)

- **Pedido do Flavio (14/12/2026):** todo pedido de análise por IA entra na fila da barra, a janela da análise pode ser
  fechada e reaberta quando a pessoa quiser, como nas demais ações de IA.
- **Conferido:** análise preliminar e triagem (`apoio_{id}`), assistente, avaliação e as ações de uma chamada (gerar
  instruções, wiki, regras, guia, lições, sugestão do otimizador) já abriam tarefa. Faltava a sugestão da IA no
  fechamento do mês da Jurimetria: agora passa por `comTarefa` (`ia_{uid}_jurimetria_sugestao`), com atalho *Abrir no
  Painel* (`abre: { tipo: 'secao', secao: 'jurimetria' }`). Ficam fora, por serem internas à busca ou ao acervo e sem
  janela: reordenar resultados, vetores e o crítico de qualidade.
- **Reabrir a análise:** a tarefa da análise preliminar guarda `abre.analise` (id da análise). *Abrir a análise* leva a
  `&abrir=<registro>&analise=<id>`; a ficha abre e `ApoioNaFicha` abre a janela já na versão daquela tarefa
  (`ResultadoApoioDialog` com `versaoInicial`), mesmo que não seja a última. O aviso do pedido diz que a janela pode
  ser fechada e reaberta pela barra.
- **Leitura da triagem:** a etapa na barra mostra "Leitura integral dos documentos (12 de 40 partes lidas)" a cada lote.
- **Teste:** `src/lib/tarefasIA.test.js` (destinos com análise e com seção).

### 6.91 Resposta cortada no limite de saída e limite recusado pelo modelo (14/12/2026)

- **Pedido do Flavio (14/12/2026):** a minuta do parecer da análise preliminar saía vazia e o enquadramento da triagem
  vinha "fora do formato". Causa e ajustes da análise preliminar em docs/ANALISE_PRELIMINAR.md 14.1.
- **No adaptador (vale para todo o Laboratório):** `chamarTexto` (`laboratorio/ia.ts`) marca `cortada: true` quando o
  provedor parou no limite de saída (OpenAI e compatíveis `finish_reason: length`, também na resposta ao vivo;
  Anthropic `stop_reason: max_tokens`). E, quando o modelo recusa o limite pedido com 400 ("at most 16384",
  "max_tokens: 16000 > 8192"), repete uma vez com o limite que o provedor informou (`limiteDoErro`; sem número, 8.192
  e depois 4.096), sem desligar o modo JSON do modelo. Quem usa `cortada` hoje: a análise preliminar (`apoioMotor.ts`).
- **Teste:** `functions-v2/test/labProvedores.test.js`.

### 6.92 Quem usa o assistente e limites por pessoa (14/12/2026)

- **Pedido do Flavio (14/12/2026):** no CAOCIPP só ele (criador) usava o assistente. **Causa:** o acesso exigia a
  atribuição *Usar o assistente* (`laboratorio_usar`) marcada pessoa a pessoa em *Atribuições especiais*, que começa
  desmarcada e só o criador pode dar; o criador tem todas as atribuições sem marcar. Faltava um lugar claro para liberar.
- **Tela:** *Painel › Assistente › Quem usa e limites* (`?secao=assistente&aba=acesso`, primeira aba da seção;
  `ConfigAcesso.jsx`). Abre mesmo com o Assistente desligado (decidir antes de ligar). Três partes:
  1. *Quem pode conversar*: **Só as pessoas que eu liberar** (padrão; o comportamento de antes), **Pessoas das lotações
     escolhidas** (unidades de *Estrutura e equipes*, com a contagem de lotados; mudar a lotação muda o acesso sozinho)
     ou **Todos os membros** (inclusive quem entrar depois). Linha ao vivo: "X de Y pessoas usam…".
  2. *Pessoas*: busca, filtro (todas, quem usa, quem não usa) e, por pessoa, **Seguir a regra**, **Liberar** (grava
     `permissions.laboratorio_usar = true` no vínculo, a mesma marcação de *Atribuições*) ou **Bloquear** (tira a
     atribuição e põe o uid em `bloqueados`; vence a regra e a atribuição). O criador sempre usa. Mostra a situação,
     o gasto com IA no mês e hoje (`labUsoMensal`), o **limite próprio** de gasto (mês e dia; vazio = padrão do órgão de
     *Inteligência artificial › Orçamento*; 0 = sem limite para a pessoa; o orçamento do órgão vale sempre) e quantas
     *Ações do assistente* a pessoa pode comandar (atalho para a aba).
  3. *O que cada pessoa pode fazer*: conversar, pesquisar e pedir relatórios (dentro do que já vê); agir nos módulos só
     com ação ligada; perfis por lotação ou pessoa em *Agentes e skills*; atalhos para as três telas.
- **Dados:** regra em `organizations/{id}.laboratorio.acesso = { modo: 'pessoas'|'lotacoes'|'todos', unidades,
  bloqueados, por, por_uid, em }` (gravada só pelo servidor; o liga/desliga das partes não a apaga). Limites próprios em
  `labConfig/{id}.limites_pessoa.{uid} = { mes_brl, dia_brl }`. Sem migração: órgão sem `acesso` segue `pessoas`.
- **Servidor:** regras puras em `functions-v2/src/shared/labAcesso.ts` (`motivoAcesso`: dono, atribuição, todos, lotação,
  bloqueado); Firestore em `laboratorio/acesso.ts` (`motivoAcessoDe`, `podeUsarAssistente`, `quemUsa`, `unidadesDa`).
  Toda conferência que antes era só `laboratorio_usar` passa por ali: conversa e `estado` (`motivoUso`, agora assíncrona),
  análise preliminar (pedido e motor), responsável de ação automática (salvar e rodar), lista de responsáveis, colegas
  para compartilhar conversa e Conector de PC (acervo e scripts). Ações `acesso` e `acesso_salvar` em
  `laboratorioConfig` (`acessoConfig.ts`): ver exige `configure_assistente` ou `configure_ia` (ou a antiga
  `configure_laboratorio`); mudar regra e pessoas exige `configure_assistente`; mudar limites exige `configure_ia`.
  Lotação inexistente é descartada; limite acima do orçamento mensal ou dia acima do mês é recusado. Auditoria
  `LABORATORIO_ACESSO_SALVO`. O limite próprio entra em `motivoSemOrcamento` (`limitePessoa`) e vale para toda IA do
  órgão. `laboratorioConfig/estado` devolve `uso_assistente` (motivo da pessoa) e `acesso_definido`.
- **Aviso, auditoria e gasto à vista:** ao salvar, o servidor compara quem usava antes e depois (regra + escolhas) e,
  com o Assistente ligado, manda aviso no sino (`notifications`, `subtype: 'acesso_assistente'`) a quem ganhou ("O
  assistente foi liberado para você") ou perdeu o acesso; quem salvou não recebe. A auditoria guarda `ganharam` e
  `perderam` (uid e nome, até 100 de cada) e os totais. `laboratorioConversa/estado` devolve `meu_gasto` (gasto do mês e
  de hoje e os limites que valem para a pessoa; `meuGasto` em `acesso.ts`) e o rodapé do Assistente mostra "Seu gasto
  com IA: R$ x de R$ y neste mês" quando há limite. A recusa por limite diz a quem pedir aumento.
- **Cliente:** `usaAssistente(estado, vínculo)` em `organizationModules.js` decide o menu (`useOrganizationTabs`), o
  Agente na tela (`Layout.jsx`) e a página (`Laboratorio.jsx`); sem o estado, vale a atribuição. Prévia da tela em
  `src/lib/acessoAssistente.js`. *O que falta configurar* lembra "Assistente: decidir quem usa" quando o assistente está
  ligado, há mais de um membro e ninguém salvou a aba. Textos: Guia, Ajuda, recusa no servidor e na página.
- **Limites conhecidos:** `bloqueados` (só uids) fica no documento do órgão, que os membros leem; a lista não pagina
  (feita para órgãos de dezenas ou poucas centenas de pessoas).
- **Testes:** `labAcesso.test.js` (regra, bloqueio, limites e orçamento), `acessoAssistente.test.js`,
  `adminSections.test.js`, `labConfigGrupos.test.js`; e2e `scripts/e2e-assistente-acesso.mjs` (servidor e telas no PC
  claro e escuro e no celular); `e2e-laboratorio-acoes`, `-automacoes`, `-operacao` e `-assistente` com as mensagens novas.


## 7. Piloto

Enquanto a situação for *piloto*, o selo aparece nas telas e o termo recomenda
documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de
Dados (RIPD) ser concluído. Tornar definitivo é decisão do super-admin, depois de
conferir RIPD aprovado, custos e qualidade do piloto, ocorrências e normas novas
sobre IA.
