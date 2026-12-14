# Documentação do SIGO

Índice de toda a documentação de referência. Comece pela
[Visão geral](./VISAO_GERAL.md) se é a primeira vez que você vê o projeto.

---

## Entender a plataforma

| Documento | Conteúdo |
|---|---|
| [VISAO_GERAL.md](./VISAO_GERAL.md) | O que é o SIGO, que problema resolve, perfis de uso, módulos e limites atuais |
| [FEATURES_REFERENCE.md](./FEATURES_REFERENCE.md) | Funcionalidades comuns: órgãos, membros, Painel Administrativo, métricas, páginas personalizadas, automação, administração da plataforma, feature flags |
| [INICIO.md](./INICIO.md) | Meu Início, início do órgão e visão geral da plataforma: fila por exceção, guia por perfil, acesso, custo de leitura e limites |
| [ADMIN_PLATAFORMA.md](./ADMIN_PLATAFORMA.md) | Guia prático da Administração da plataforma (super-admin): como se achar e para que serve cada seção |
| [GLOSSARY.md](./GLOSSARY.md) | Termos de negócio, técnicos e siglas |
| [POLITICAS.md](./POLITICAS.md) | Páginas públicas de termos, privacidade e LGPD, cookies e acessibilidade: o que dizem, de onde vêm os fatos e as decisões de papéis da LGPD |
| [IMPORTACAO_DE_DADOS.md](./IMPORTACAO_DE_DADOS.md) | Regra de todas as importações de planilha: a data mais recente prevalece, as mais antigas viram fatos anteriores |
| [CHANGELOG.md](./CHANGELOG.md) | Histórico das entregas |

## Módulos

| Documento | Módulo |
|---|---|
| [CONSULTAS.md](./CONSULTAS.md) | Consultas: fases, Kanban, campos, importação |
| [MATTER_CLASSIFICATION.md](./MATTER_CLASSIFICATION.md) | Classificação das Consultas por matéria |
| [EXPEDIENTES.md](./EXPEDIENTES.md) | Expedientes administrativos |
| [PARCERIAS.md](./PARCERIAS.md) | Convênios, Termos de Cooperação e de Fomento, aditivos, avisos, extinção |
| [JURIMETRIA.md](./JURIMETRIA.md) | Base de júris, importação, relatórios e exportação |
| [AUTOMACOES_TRIBUNAL.md](./AUTOMACOES_TRIBUNAL.md) | Automações de tribunal com o login da pessoa (eproc): fechamento do mês dos júris, configuração, fila, segurança e o que ainda falta |
| [ENTRADA_SIM.md](./ENTRADA_SIM.md) | Entrada do SIM: "Buscar no SIM" lê as Tarefas e os PGEAs com o login da pessoa (extensão), separa o que já está no SIGO e propõe consulta ou expediente com os campos; configuração por órgão, exportar/importar, segurança e limites |
| [COMPUTADORES.md](./COMPUTADORES.md) | Computadores do órgão (Painel Administrativo) e Meus computadores (Perfil): Conector de PC sem depender do Laboratório, quem configura, capacidades e servidor |
| [IA_DO_ORGAO.md](./IA_DO_ORGAO.md) | IA do órgão como serviço comum, separada do Laboratório: regra, portas no servidor, orgIA e a atribuição configure_ia |
| [PANORAMA.md](./PANORAMA.md) | Bases analíticas de qualquer área a partir de planilhas |
| [PROCESSO_ELETRONICO.md](./PROCESSO_ELETRONICO.md) | Processo Eletrônico: ritos, unidades, documentos, assinatura, folhas, comunicações, audiências, sessões de julgamento e reuniões de colegiado, disputa de preços, portal das partes, conferência pública e pacote para outro órgão |
| [FLUXO_RECURSAL.md](./FLUXO_RECURSAL.md) | Fluxo Recursal: painel e planilha dos casos recursais, cada caso um processo eletrônico; cores, etiquetas, prazos, importação |
| [LABORATORIO.md](./LABORATORIO.md) | Laboratório: acervo e assistente com IA por órgão, liga/desliga, autorização da plataforma, atribuições e o que cada etapa já entregou |
| [LOGICA_PROCESSUAL.md](./LOGICA_PROCESSUAL.md) | Guia de domínio do Processo Eletrônico: ato do processo × trabalho interno, o que vai para os autos, o que a capa mostra. **Leia antes de mexer no módulo** |
| [MODELOS_DE_RITO.md](./MODELOS_DE_RITO.md) | Catálogo dos modelos de rito da biblioteca da plataforma (gerado a partir de `src/lib/modelos/`) |
| [GUIA_IMPLANTACAO.md](./GUIA_IMPLANTACAO.md) | Passo a passo para um órgão implantar o Processo Eletrônico (o mesmo guia aparece na tela) |
| [ANALISE_PRELIMINAR.md](./ANALISE_PRELIMINAR.md) | Análise preliminar do assistente nas Consultas: **função reservada** que o super-admin concede por órgão; concessão, configuração, diagnóstico e etapas |
| [GUIA_LABORATORIO.md](./GUIA_LABORATORIO.md) | Guia prático do Laboratório: implantação passo a passo, uso por papel e problemas comuns (o mesmo guia aparece na tela) |

## Técnica

| Documento | Conteúdo |
|---|---|
| [ARCHITECTURE_REFERENCE.md](./ARCHITECTURE_REFERENCE.md) | Tecnologias, estrutura do repositório, fluxo de dados, Cloud Functions, coleções, implantação |
| [SECURITY_REFERENCE.md](./SECURITY_REFERENCE.md) | Regras do Firestore, autenticação, autorização, LGPD, decisões de segurança por módulo |
| [DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md) | Ambiente local, emuladores, convenções, verificação, deploy |
| [CI-DEPLOY-PERMISSIONS.md](./CI-DEPLOY-PERMISSIONS.md) | Permissões do Google Cloud exigidas pelo deploy automático |
| [LEGISLACAO.md](./LEGISLACAO.md) | Legislação dentro do SIGO: acervo de leis federais, do RS e súmulas por artigo, serviço sigo-legislacao, tela Legislação, ferramenta do assistente e aviso de artigo inexistente ou lei revogada |
| [SERVICOS_DOCUMENTOS.md](./SERVICOS_DOCUMENTOS.md) | Serviços de documento no Cloud Run: conversão fiel de Word (Gotenberg), OCR de PDF digitalizado (OCRmyPDF), revisão de texto (LanguageTool) e IA local (nomes e vetores de busca, sem provedor) |
| [SEGURANCA_IA.md](./SEGURANCA_IA.md) | Red team da IA: ataques ao assistente do Laboratório com o promptfoo, sob demanda, e como ler o resultado |
| [OCORRENCIAS.md](./OCORRENCIAS.md) | Ocorrências da plataforma: gravidades, avisos por fato (custo, rotinas, segurança), publicação só do que mudou e o que configurar no Google e no GitHub |
| [DESIGN_SYSTEM_V2.md](./DESIGN_SYSTEM_V2.md) | Padrão visual atual (V2, minimalista) e como construir telas novas |
| [DESIGN_SYSTEM_REFERENCE.md](./DESIGN_SYSTEM_REFERENCE.md) | Padrão visual anterior (V1), que só volta a valer se a flag `frontend_v2` for desligada |

## Histórico

[historico/](./historico/README.md) guarda os guias da migração Base44 →
Firebase. Não descrevem o sistema atual.

---

## Ordem de leitura sugerida

- **Quem vai usar ou apresentar o SIGO:** Visão geral → documentos dos módulos.
- **Quem vai desenvolver:** Visão geral → Arquitetura → Guia de
  desenvolvimento → Segurança → documento do módulo que vai alterar.
- **Avaliação de segurança e LGPD:** Segurança (seções 2, 3 e 5) →
  Arquitetura (seção 5, coleções) → `firestore.rules`.

---

## Como manter

- A documentação descreve o que o código faz **hoje**. Ao mudar
  comportamento, dados, telas, permissões ou estrutura, atualize no mesmo PR o
  documento afetado e, se for uma entrega relevante, o
  [CHANGELOG.md](./CHANGELOG.md).
- Documento novo entra neste índice.
- Escreva em português, citando arquivos e campos reais (`caminho/arquivo.js`,
  `nome_do_campo`), para que o leitor possa conferir no código.
