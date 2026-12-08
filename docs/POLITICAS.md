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
"Entrar" para quem não está logado, abas, título, versão, `Secao`, `CanalContato`,
`LinksPoliticas`). A versão das páginas fica em `VERSAO_POLITICAS`; mude junto
com o texto. Link com âncora (`/Privacidade#ia`) rola até a seção.

## Regra do texto

- Descreve o que o código faz hoje. As fontes são `SECURITY_REFERENCE.md`,
  `LABORATORIO.md`, `SERVICOS_DOCUMENTOS.md`, a lista de provedores e países de
  `functions-v2/src/shared/labProvedores.ts` (`TRATAMENTO`) e o inventário do
  armazenamento local (`grep -rn "localStorage\|sessionStorage" src`).
- Nenhuma afirmação jurídica é apresentada como fato sem conferência; nada
  de dado pessoal de contato inventado.
- O MPRS (ou qualquer instituição) não é apresentado como titular da
  plataforma: o SIGO é de uma pessoa física e os órgãos o usam.
- Ao mudar algo que as páginas descrevem (novo provedor de IA, novo terceiro,
  nova chave no `localStorage`, nova região, nova retenção), atualize a página
  no mesmo PR.

## Decisões adotadas (08/12/2026)

O Flavio pediu que tudo fosse preenchido pelo caminho logicamente mais correto
e mais seguro para ele. Escolhas e motivos:

| Ponto | Escolha | Por quê |
|---|---|---|
| Papéis da LGPD (Privacidade §1) | Cada órgão usuário é **controlador**; o autor do SIGO é **operador** | É o órgão que decide quem entra, que módulos usa, que dados registra e para quê; o autor só fornece e mantém a ferramenta. O operador responde só por descumprir a LGPD ou as instruções do controlador (art. 42), enquanto o controlador carrega os deveres de base legal, encarregado e atendimento ao titular. |
| Encarregado (§2) | O do órgão controlador | O dever de indicar é do controlador (art. 41); para o operador é facultativo (art. 6º da Resolução CD/ANPD nº 18/2024). |
| Canal | `CanalContato`: o suporte de Admin › Identidade (`platformConfig/branding.suporte`) ou, sem ele, a administração do órgão | Usa o canal que o SIGO já tem; nenhum e-mail pessoal publicado. Cadastrar um e-mail de suporte em Admin › Identidade passa a mostrá-lo nas três páginas. |
| Bases legais (§4) | Definidas pelo controlador; listadas as hipóteses em regra aplicáveis a órgão público (art. 7º, II, III e VI; art. 23; art. 11, II) e a Resolução CNMP nº 281/2023 | Não cabe ao operador escolher a base de cada tratamento. |
| Região do banco e dos arquivos (§5) | Declarada como não registrada no código e tratada, por cautela, como possivelmente fora do Brasil | Não foi possível conferir (sessão sem acesso ao console); a hipótese mais conservadora não promete o que não se sabe. |
| Transferência internacional da IA (§7) | Escolha do provedor e do mecanismo é do órgão; recomenda ligar "tratamento só no Brasil" para sigilosos | Segue o papel de controlador; a opção já existe no Laboratório. |
| Retenção (§8) | Tabela de temporalidade do órgão (art. 16); exportação e exclusão do órgão ao fim; registros técnicos na retenção padrão do Google | Prazo de guarda de documento público é do órgão. |
| Direitos (§10) | Pedidos ao órgão, prazo do art. 19, II (15 dias); o autor apoia | Atendimento ao titular é dever do controlador. |
| Termos §1 | Autor titular do programa (Lei 9.609/1998); uso cedido de forma gratuita, não exclusiva e revogável, sem transferência de código ou direitos | Protege a titularidade e evita contrato oneroso com o Estado. |
| Termos §5 | Responsabilidade nos limites dos arts. 42 e 43; sem responder por conteúdo e decisões de usuários; suporte sem prazo garantido; encerramento com aviso de 30 dias (imediato por segurança) e tempo para exportar | Limita a responsabilidade pessoal sem deixar o órgão sem saída. |
| Termos §6 | Legislação brasileira; sem cláusula de foro | Foro com ente público segue regra própria; cláusula inventada seria frágil. |
| Acessibilidade §4 | Mesmo canal, com resposta e registro da barreira nos limites conhecidos | Canal único, já existente. |

Recomendado por fora (não bloqueia as páginas): cadastrar o e-mail de suporte
em Admin › Identidade; conferir no console a região do Firestore e do Storage
(se for no Brasil, a §5 pode dizer isso); formalizar com cada órgão um termo
simples de cessão de uso que repita os papéis acima.

## Direitos do titular no Perfil

O cartão "Meus dados e privacidade" de Meu Perfil (`src/components/perfil/MeusDados.jsx`, Function `minhaConta`) dá a quem tem conta, sem depender de pedido:

- **Baixar meus dados:** arquivo JSON com o que a plataforma (operador) guarda sobre a conta. Registros de trabalho são do órgão (controlador) e não entram.
- **Encerrar minha conta:** sai de todos os órgãos e apaga perfil, preferências e avisos. A identidade no Firebase Auth fica, porque o projeto é compartilhado com outros aplicativos e a mesma conta pode estar em uso neles; o nome nos registros e no histórico dos órgãos fica, pela guarda do controlador (art. 16, I).

Detalhe em [SECURITY_REFERENCE.md](./SECURITY_REFERENCE.md#3-lgpd-e-proteção-de-dados). Teste: `scripts/e2e-minha-conta.mjs`.

## Arquivos públicos do site

- `public/robots.txt`: o SIGO é interno; só as quatro políticas podem ser indexadas.
- `public/security.txt` (RFC 9116), servido também em `/.well-known/security.txt` por um rewrite do `firebase.json` (o Hosting ignora pastas com ponto). O contato aponta para a seção 2 da Privacidade. O campo `Expires` precisa ser renovado todo ano; `src/lib/arquivosPublicos.test.js` falha 30 dias antes.

## Testes

Os dois scripts abaixo rodam no CI (job `telas`), junto com `e2e-kanban-teclado.mjs`, `e2e-minha-conta.mjs` e `e2e-anonimizacao.mjs`.


- `scripts/e2e-politicas.mjs`: as quatro páginas sem login, papéis da LGPD,
  canal com e sem suporte cadastrado, links da tela de entrada, âncora e
  página logada com menu.
- `scripts/e2e-acessibilidade.mjs` inclui as quatro rotas.
