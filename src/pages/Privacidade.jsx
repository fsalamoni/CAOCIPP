import React from 'react';
import { Link } from 'react-router-dom';
import Politica, { CanalContato, Secao } from '@/components/politicas/Politica';

// Política de privacidade (LGPD). Fonte dos fatos: docs/SECURITY_REFERENCE.md,
// docs/LABORATORIO.md, docs/SERVICOS_DOCUMENTOS.md e o código. Ver docs/POLITICAS.md.

const PROVEDORES_IA = [
    ['Anthropic, OpenAI, Google AI, Groq, NVIDIA, xAI, Together AI, Fireworks AI, Perplexity, ElevenLabs, fal.ai', 'Estados Unidos'],
    ['DeepSeek, Kimi (Moonshot)', 'China'],
    ['Qwen (Alibaba Cloud, endereço internacional)', 'Singapura'],
    ['Mistral', 'França (União Europeia)'],
    ['Cohere', 'Canadá'],
    ['Maritaca AI', 'Brasil (só os modelos com inferência declarada no Brasil)'],
    ['OpenRouter', 'depende do modelo escolhido (roteia para vários provedores)'],
    ['Ollama ou servidor próprio do órgão', 'onde o órgão hospedar (o órgão declara)'],
];

export default function Privacidade() {
    return (
        <Politica
            pagina="Privacidade"
            titulo="Política de privacidade e proteção de dados"
            resumo="Como o SIGO trata dados pessoais, onde eles ficam, com quem são compartilhados e como exercer os seus direitos previstos na Lei Geral de Proteção de Dados Pessoais (LGPD, Lei nº 13.709/2018). O texto descreve o que a plataforma faz hoje."
        >
            <Secao id="quem" titulo="1. Quem trata os dados">
                <p>
                    O SIGO é uma plataforma de gestão de processos e procedimentos criada e mantida por seu autor, uma pessoa
                    física. Os órgãos que usam a plataforma (por exemplo, unidades do Ministério Público) cadastram as próprias
                    equipes e registram nela os dados do seu trabalho. O SIGO não é um sistema oficial de nenhuma instituição.
                </p>
                <ul>
                    <li><strong>Controlador</strong> (art. 5º, VI, da LGPD): cada órgão usuário, que decide quem participa da equipe, que módulos usa, que dados registra, para que finalidade e por quanto tempo os mantém. É ele quem responde aos titulares pelos dados que registra.</li>
                    <li><strong>Operador</strong> (art. 5º, VII, da LGPD): o autor da plataforma, que fornece e mantém o SIGO e trata os dados apenas para prestar esse serviço ao órgão, segundo as configurações e instruções do próprio órgão, sem usá-los para fins próprios.</li>
                </ul>
            </Secao>

            <Secao id="encarregado" titulo="2. Encarregado e canal de contato">
                <p>
                    O encarregado pelo tratamento de dados (art. 41 da LGPD) é o do órgão controlador: procure a administração do
                    seu órgão ou o encarregado de dados da instituição a que ele pertence. Como operador, o autor da plataforma não é
                    obrigado a indicar encarregado (art. 6º da Resolução CD/ANPD nº 18/2024) e atende pelo canal abaixo.
                </p>
                <p><CanalContato /></p>
            </Secao>

            <Secao id="dados" titulo="3. Que dados pessoais o SIGO trata">
                <ul>
                    <li><strong>Conta:</strong> nome, e-mail e foto da conta Google, ou e-mail e senha na entrada por e-mail (a senha fica no Firebase Authentication, do Google, e o SIGO não a vê).</li>
                    <li><strong>Perfil e vínculos:</strong> nome de exibição, e-mail de notificação, órgãos de que a pessoa participa, papel, lotação e atribuições; registro de aceite dos termos (versão e data).</li>
                    <li><strong>Registros dos módulos:</strong> o que o órgão registra em Consultas, Expedientes, Parcerias, Processo Eletrônico, Fluxo Recursal, Jurimetria e Panorama, como nomes de consulentes, partes, advogados, responsáveis, descrições, documentos anexados e, nas planilhas importadas pelo órgão, números de processo, réus, vítimas e comarcas, conforme a base.</li>
                    <li><strong>Portal das partes e disputas de preços:</strong> nome, e-mail, documentos e manifestações enviados por partes, advogados e participantes convidados.</li>
                    <li><strong>Laboratório (quando o órgão liga):</strong> documentos do acervo, conversas com o assistente, memória pessoal e do órgão, tarefas e registros de uso da IA.</li>
                    <li><strong>Trilhas de auditoria:</strong> histórico de cada registro, log de ações (quem fez o quê e quando), aberturas de registros restritos e exportações, e presença em tempo real nas telas, quando ligada.</li>
                    <li><strong>Registros técnicos:</strong> os serviços do Google Cloud que hospedam o SIGO registram as requisições (por exemplo, data, hora e endereço de rede), conforme a configuração padrão do provedor.</li>
                </ul>
                <p>Dados pessoais sensíveis (art. 5º, II, da LGPD) e dados de crianças e adolescentes podem constar dos registros quando o próprio órgão os inclui no exercício das suas atribuições.</p>
            </Secao>

            <Secao id="finalidades" titulo="4. Para que os dados são usados e com que base legal">
                <p>Os dados são usados para identificar quem acessa, controlar o acesso de cada pessoa aos dados do seu órgão, registrar e acompanhar processos e procedimentos, gerar relatórios e documentos, enviar avisos e comunicações processuais, manter a auditoria e a segurança da plataforma e, quando o órgão liga o Laboratório, apoiar o trabalho com inteligência artificial.</p>
                <p>O SIGO não vende dados, não faz publicidade e não usa os dados para traçar perfil de consumo.</p>
                <p>
                    A base legal de cada tratamento é definida pelo órgão controlador. Para órgãos públicos, as hipóteses em regra
                    aplicáveis são o cumprimento de obrigação legal ou regulatória e a execução das suas competências legais e de
                    políticas públicas (art. 7º, II e III, e art. 23 da LGPD), o exercício regular de direitos em processo judicial,
                    administrativo ou arbitral (art. 7º, VI) e, para dados sensíveis, as hipóteses correspondentes do art. 11, II.
                    Para os órgãos do Ministério Público, aplica-se também a Resolução CNMP nº 281/2023, que instituiu a Política
                    Nacional de Proteção de Dados Pessoais no Ministério Público.
                </p>
            </Secao>

            <Secao id="onde" titulo="5. Onde os dados ficam">
                <ul>
                    <li>O SIGO é hospedado no Google Firebase e no Google Cloud. O banco de dados (Cloud Firestore), os arquivos (Cloud Storage) e as contas (Firebase Authentication) ficam nesses serviços.</li>
                    <li>As funções do servidor (Cloud Functions) e os serviços de documento (conversão de arquivos, leitura de texto em PDF digitalizado, revisão de texto, IA local e acervo de legislação, no Cloud Run) rodam na região de São Paulo (<code>southamerica-east1</code>). Esses serviços de documento são do próprio SIGO, privados, sem IA de terceiros e não guardam o que recebem.</li>
                    <li>A região do banco de dados e dos arquivos foi escolhida na criação do projeto e não está registrada no código. Por cautela, esta política considera que eles podem ficar fora do Brasil, em servidores do Google, que declara suas garantias nos termos de tratamento de dados do Google Cloud.</li>
                    <li>
                        <strong>Projeto compartilhado:</strong> o SIGO roda num projeto do Firebase (<code>protagonista-rpg</code>) que
                        também hospeda outros aplicativos. O banco, o armazenamento de arquivos, o cadastro de contas e
                        as contas de serviço são comuns a esses aplicativos. As regras de acesso do SIGO negam a outros aplicativos a
                        leitura dos dados dele pelo navegador, mas um aplicativo com acesso de servidor ao projeto, ou quem administra o
                        projeto, tecnicamente alcança os dados. O isolamento completo exigiria um projeto exclusivo, o que ainda não foi feito.
                    </li>
                </ul>
            </Secao>

            <Secao id="compartilhamento" titulo="6. Com quem os dados são compartilhados">
                <ul>
                    <li><strong>Dentro do órgão:</strong> os membros ativos do órgão veem os registros do órgão, conforme papel, lotação e sigilo de cada módulo. Ninguém de outro órgão vê esses dados.</li>
                    <li><strong>Google (Firebase e Google Cloud):</strong> hospedagem, banco de dados, arquivos, contas e entrada com conta Google. Quando a proteção App Check está ativa, o Google reCAPTCHA v3 avalia o acesso do navegador.</li>
                    <li><strong>Resend:</strong> envio de e-mails, como o código da verificação em duas etapas.</li>
                    <li><strong>BrasilAPI:</strong> o navegador consulta a razão social pública de um CNPJ digitado (só o número do CNPJ, nunca CPF ou outro dado).</li>
                    <li><strong>Integrações que o órgão configura:</strong> webhooks enviam dados do evento ao endereço cadastrado pelo órgão; o Google Drive é lido (só leitura) quando o órgão conecta uma pasta ao acervo.</li>
                    <li><strong>Provedores de inteligência artificial:</strong> só quando o órgão liga o Laboratório e escolhe um provedor (seção 7).</li>
                    <li><strong>Tribunais:</strong> a busca de júris lê a pauta pública do eproc; a leitura de resultados é feita no computador da própria pessoa, com o login dela no eproc, e só os campos e trechos curtos do resultado voltam ao SIGO (<a href="/laboratorio/extensao-privacidade.html">privacidade da extensão</a>).</li>
                    <li><strong>Autoridades:</strong> quando houver obrigação legal ou ordem de autoridade competente.</li>
                </ul>
            </Secao>

            <Secao id="ia" titulo="7. Inteligência artificial">
                <p>
                    O Laboratório (acervo e assistente com IA) vem <strong>desligado</strong> em todo órgão. Só funciona depois que a
                    administração da plataforma autoriza o órgão e o administrador do órgão aceita o termo do módulo e escolhe provedor e
                    modelo. Sem essa escolha, nada vai à IA.
                </p>
                <ul>
                    <li>Quando ligado, o texto da pergunta, trechos de documentos e dados de registros que a pessoa já pode ver são enviados ao provedor escolhido pelo órgão. O assistente nunca acha o que a pessoa não veria na tela.</li>
                    <li>Documentos marcados “Não enviar à IA” ficam fora. Registros sigilosos só entram com marcação expressa do órgão.</li>
                    <li>Nomes podem ser trocados por pseudônimos antes do envio (pseudonimização) e restaurados na resposta.</li>
                    <li>O órgão pode exigir que dados sigilosos, ou todos os dados, só sejam tratados por modelos com processamento declarado no Brasil.</li>
                    <li>A IA local do SIGO (reconhecimento de nomes e busca por sentido) roda no próprio Cloud Run do SIGO, sem terceiros.</li>
                    <li>Respostas da IA são apoio, não decisão: a pessoa confere antes de usar, e ações nos módulos pedem confirmação.</li>
                    <li>A administração da plataforma gera um Relatório de Impacto à Proteção de Dados (RIPD) do Laboratório com números e nomes de órgãos, sem conteúdo.</li>
                </ul>
                <p>Países declarados pelos provedores disponíveis (a política de cada um aparece na configuração do Laboratório):</p>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                        <caption className="sr-only">Provedores de IA e país de tratamento declarado</caption>
                        <thead>
                            <tr className="border-b border-slate-300 dark:border-slate-600 text-left">
                                <th scope="col" className="py-2 pr-4 font-semibold">Provedor</th>
                                <th scope="col" className="py-2 font-semibold">País declarado</th>
                            </tr>
                        </thead>
                        <tbody>
                            {PROVEDORES_IA.map(([p, pais]) => (
                                <tr key={p} className="border-b border-slate-200 dark:border-slate-700 align-top">
                                    <td className="py-2 pr-4">{p}</td><td className="py-2">{pais}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p>
                    Escolher um provedor fora do Brasil implica transferência internacional de dados (arts. 33 a 36 da LGPD). A
                    escolha do provedor e do mecanismo que ampara a transferência (Resolução CD/ANPD nº 19/2024) é do órgão
                    controlador. Para documentos restritos e registros sigilosos, recomenda-se ligar, em Painel Administrativo › Inteligência
                    artificial (Onde os dados podem ser tratados), a exigência de tratamento só no Brasil.
                </p>
            </Secao>

            <Secao id="retencao" titulo="8. Por quanto tempo os dados ficam">
                <ul>
                    <li>Registros dos módulos e trilhas de auditoria ficam enquanto o órgão os mantiver ou enquanto durar o uso da plataforma; excluir um órgão apaga os registros dele no banco de dados.</li>
                    <li>Consultas arquivadas podem ser anonimizadas pelo criador do órgão após o prazo que ele define (padrão de 365 dias): o consulente é substituído e os dados pessoais saem dos textos, do histórico e dos comentários do registro. Anexos e os demais módulos não são anonimizados.</li>
                    <li>Ao encerrar a conta em Meu Perfil, o perfil, as preferências e os avisos da pessoa são apagados na hora; o nome continua nos registros e no histórico dos órgãos em que atuou.</li>
                    <li>Arquivos enviados ao Processo Eletrônico e ainda não juntados são apagados em até um dia; tarefas da barra de IA, após 30 dias; trechos lidos no fechamento dos júris, no prazo que o órgão define.</li>
                    <li>Conversas do Laboratório seguem a retenção configurada pelo órgão.</li>
                </ul>
                <p>
                    O prazo de guarda dos registros é o da tabela de temporalidade a que o órgão controlador está sujeito; a
                    conservação para cumprir obrigação legal é permitida pelo art. 16 da LGPD. Ao fim do uso da plataforma, os dados do
                    órgão podem ser exportados e o órgão, excluído. Os registros técnicos do Google Cloud seguem a retenção
                    padrão do provedor.
                </p>
            </Secao>

            <Secao id="seguranca" titulo="9. Segurança">
                <ul>
                    <li>Conexão sempre cifrada (HTTPS com HSTS) e dados cifrados em repouso pelo Google Cloud.</li>
                    <li>Regras de acesso no servidor: cada pessoa só lê dados dos órgãos de que é membro ativo, conforme papel e lotação; as operações sensíveis passam pelo servidor, que confere a permissão.</li>
                    <li>Verificação em duas etapas por e-mail, quando ligada; chaves de IA e segredos cifrados (AES-256-GCM) e nunca devolvidos ao navegador.</li>
                    <li>Registro de auditoria das ações relevantes e dos acessos a registros restritos.</li>
                </ul>
                <p><strong>Limites conhecidos</strong>, informados por transparência:</p>
                <ul>
                    <li>A plataforma não passou por homologação da área de tecnologia de nenhuma instituição usuária e usa contas Google ou e-mail, fora do login institucional.</li>
                    <li>A marcação “Restrição de acesso” nas Consultas sinaliza e audita o acesso, mas não impede a leitura pelos membros do órgão.</li>
                    <li>Não há criptografia em nível de campo além da criptografia padrão do Google Cloud.</li>
                    <li>O projeto do Firebase é compartilhado com outros aplicativos (seção 5).</li>
                </ul>
            </Secao>

            <Secao id="direitos" titulo="10. Seus direitos">
                <p>Pelo art. 18 da LGPD, você pode pedir confirmação de que seus dados são tratados, acesso a eles, correção, anonimização, bloqueio ou eliminação de dados desnecessários ou excessivos, portabilidade, informação sobre compartilhamento e revisão de decisões tomadas só por tratamento automatizado, entre outros, observadas as hipóteses legais de guarda.</p>
                <ul>
                    <li>Nome de exibição e e-mail de notificação podem ser alterados em Meu Perfil.</li>
                    <li>Dados registrados por um órgão são corrigidos pelo próprio órgão; procure a administração do órgão que conduz o registro.</li>
                    <li>Em Meu Perfil, “Baixar meus dados” entrega em um arquivo o que a plataforma guarda sobre a sua conta (cadastro, preferências, vínculos com órgãos, avisos e registro das suas ações), e “Encerrar minha conta” tira você de todos os órgãos e apaga perfil, preferências e avisos. A identidade de entrada (conta Google ou e-mail e senha) não é apagada, porque o projeto do Firebase é compartilhado com outros aplicativos (seção 5).</li>
                    <li>Pedidos de acesso, cópia ou eliminação de dados que estão nos registros dos órgãos vão ao órgão controlador (administração do órgão ou encarregado da instituição), que responde no prazo do art. 19 da LGPD (declaração completa em até 15 dias). O autor da plataforma apoia o órgão no atendimento. <CanalContato /></li>
                    <li>Você também pode peticionar à Autoridade Nacional de Proteção de Dados (ANPD), em <a href="https://www.gov.br/anpd" target="_blank" rel="noopener noreferrer">gov.br/anpd</a>.</li>
                </ul>
            </Secao>

            <Secao id="mudancas" titulo="11. Mudanças nesta política">
                <p>
                    Esta política muda quando a plataforma muda. A data da versão fica no topo da página. Veja também os{' '}
                    <Link to="/Terms">Termos de uso</Link>, a <Link to="/Cookies">política de cookies e armazenamento</Link> e a{' '}
                    <Link to="/Acessibilidade">declaração de acessibilidade</Link>.
                </p>
            </Secao>
        </Politica>
    );
}
