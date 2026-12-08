# Páginas públicas de políticas

Quatro páginas que abrem sem login, ligadas entre si por abas, no rodapé da tela
de entrada, no aviso abaixo de todo formulário de entrada (tela inicial, portal
das partes e disputas de preços) e, para quem está logado, no item **Termos e
políticas** do menu lateral e na busca rápida (Ctrl+K).

| Rota | Arquivo | Conteúdo |
|---|---|---|
| `/Terms` | `src/pages/Terms.jsx` | Termos de uso. Se a administração da plataforma publicar termos próprios (Admin › Identidade, `platformConfig/branding.termos`), eles substituem o texto padrão; o aceite obrigatório continua no `TermosGate`. |
| `/Privacidade` | `src/pages/Privacidade.jsx` | Política de privacidade e LGPD: quem trata, encarregado, dados tratados, finalidades e bases legais, onde ficam (inclusive o projeto Firebase compartilhado), compartilhamento, IA e países dos provedores, retenção, segurança e limites conhecidos, direitos do titular. |
| `/Cookies` | `src/pages/Cookies.jsx` | Cookies (só os do Google: entrada e reCAPTCHA do App Check), sessão do Firebase Auth (IndexedDB), `localStorage` e `sessionStorage` por finalidade. |
| `/Acessibilidade` | `src/pages/Acessibilidade.jsx` | Declaração de acessibilidade: referência (WCAG 2.1 A/AA, eMAG, Lei 13.146/2015 art. 63), o que é feito, limites conhecidos, como relatar barreira. |

Moldura comum: `src/components/politicas/Politica.jsx` (cabeçalho com logo e
"Entrar" para quem não está logado, abas, título, versão, `Secao`, `APreencher`,
`LinksPoliticas`). A versão das páginas fica em `VERSAO_POLITICAS`; mude junto
com o texto. Link com âncora (`/Privacidade#ia`) rola até a seção.

## Regra do texto

- Descreve o que o código faz hoje. As fontes são `SECURITY_REFERENCE.md`,
  `LABORATORIO.md`, `SERVICOS_DOCUMENTOS.md`, a lista de provedores e países de
  `functions-v2/src/shared/labProvedores.ts` (`TRATAMENTO`) e o inventário do
  armazenamento local (`grep -rn "localStorage\|sessionStorage" src`).
- Nenhuma afirmação jurídica é apresentada como fato sem conferência. O que
  depende de decisão do titular da plataforma ou do órgão aparece em
  **A preencher** (caixa tracejada amarela), nunca inventado.
- O MPRS (ou qualquer instituição) não é apresentado como titular ou
  controlador: o SIGO é de uma pessoa física e os órgãos o usam.
- Ao mudar algo que as páginas descrevem (novo provedor de IA, novo terceiro,
  nova chave no `localStorage`, nova região, nova retenção), atualize a página
  no mesmo PR.

## O que está "A preencher" e quem decide

| Ponto | Onde | Observação para quem decide |
|---|---|---|
| Controlador e operador | Privacidade §1 | Duas leituras possíveis: (a) cada órgão usuário é controlador dos dados que registra e o titular da plataforma é operador (trata em nome do órgão, sob as instruções dele); (b) o titular da plataforma é controlador da própria plataforma (contas, logs, segurança) e operador dos registros dos órgãos. A (b) costuma ser a mais fiel a uma plataforma usada por vários órgãos, mas exige um instrumento (termo de uso cedido, acordo de tratamento) com cada órgão. A escolha é do titular, de preferência com o encarregado da instituição usuária. |
| Encarregado (nome e contato) | Privacidade §2 | Se o titular for controlador, precisa indicar encarregado (LGPD art. 41; Resolução CD/ANPD nº 18/2024). |
| Bases legais | Privacidade §4 | Dependem do item acima. Para o MP, há também a Resolução CNMP nº 281/2023. |
| Região do Firestore e do Storage | Privacidade §5 | Não consta do repositório; ver no console do Firebase (Firestore › Dados, campo "Local"). |
| Transferência internacional | Privacidade §7 | Provedor de IA fora do Brasil = transferência internacional (LGPD arts. 33 a 36; Resolução CD/ANPD nº 19/2024). |
| Tabela de temporalidade | Privacidade §8 | Prazo de guarda geral e dos registros técnicos. |
| Canal dos direitos e prazo | Privacidade §10 | Não há exclusão de conta pelo próprio usuário. |
| Titular e cessão de uso | Termos §1 | Identificação do titular e forma de cessão aos órgãos. |
| Responsabilidade, suporte, encerramento; foro | Termos §5 e §6 | Combinados entre titular e órgãos. |
| Canal de acessibilidade | Acessibilidade §4 | |

## Testes

- `scripts/e2e-politicas.mjs`: as quatro páginas sem login, links da tela de
  entrada, âncora e página logada com menu.
- `scripts/e2e-acessibilidade.mjs` inclui as quatro rotas.
