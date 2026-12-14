import React, { useState } from 'react';
import { Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useBranding } from '@/lib/BrandingContext';
import { useApoio } from './apoioLazy';
import { GRUPOS_CONFIG, ehAbaIA, grupoDaAba } from '@/lib/labConfigGrupos';

// Guia do Laboratório: implantação, uso por papel e o que fazer quando algo não
// funciona. Texto igual ao de docs/GUIA_LABORATORIO.md.

/** Implantação, na ordem das abas da configuração: [aba, título, o que fazer]. */
export const PASSOS_LABORATORIO = [
    ['', 'Ligar', 'Ligue a IA do órgão em Painel Administrativo › Inteligência artificial: o termo é lido e aceito ali, uma vez. Depois ligue o Acervo e o Assistente no alto da seção de cada um no Painel; o Agente na tela se liga na aba dele. Desligar não apaga nada.'],
    ['provedores', 'Provedor e chave', 'Cadastre a chave de um provedor de IA (custo na conta do órgão) e teste a conexão. Se a plataforma autorizou o órgão, a chave dela também aparece. Nenhum provedor é recomendado: escolha pelo contrato e pela política do órgão. Cada provedor mostra onde trata os dados; em "Onde os dados podem ser tratados", o órgão pode exigir tratamento no Brasil para restritos e sigilo, ou para tudo.'],
    ['modelos', 'Modelos', 'Busque os modelos no provedor e marque os que o órgão usa, conferindo o preço. O preço não fica parado: o botão \u201cAtualizar preços e modelos agora\u201d confere o catálogo com o provedor na hora, e o SIGO faz o mesmo sozinho todo dia às 4h15 (tira o modelo que saiu, avisa se um modelo em uso ficou mais caro). Atenção: só o OpenRouter informa o preço pela API; nos outros provedores, confira na página de preços do provedor e ajuste à mão. Para escolher, ordene pelas colunas e use "Comparar para": a Nota (estimada, medida na Avaliação ou ajustada por você) e o Custo-benefício mostram a melhor relação para o uso. Para a busca por sentido, marque também um modelo de embedding. Depois, em cada lugar onde se escolhe um modelo (Assistente, Agentes, IA do acervo, busca, Avaliação), a lista mostra essas mesmas informações e o tipo de modelo indicado para a tarefa (por exemplo, rápido e barato ou raciocínio forte), com marca verde nos modelos desse tipo.'],
    ['orcamento', 'Orçamento', 'Defina o orçamento mensal em reais e, se quiser, limites por pessoa no mês e no dia. Sem orçamento nenhuma chamada de IA acontece. Avisos aos 50%, 80% e 100%.'],
    ['acervo', 'Acervo', 'Tamanho máximo por arquivo, quem vê por padrão e dias na lixeira.'],
    ['acervo_ia', 'IA do acervo', 'Modelos que leem imagens, classificam e resumem, a taxonomia do órgão, a análise automática (ou só sob pedido) e a busca por sentido. A busca por sentido já vem ligada com a IA local do SIGO (sem custo, o texto não sai do projeto); o órgão pode trocar o modelo ou desligar, e a escolha fica. Na busca por sentido, "Incluir o resumo do documento em cada trecho" faz o trecho ser achado também pelo assunto do documento (vale para documentos analisados; ao ligar, a tela mostra o custo de refazer os vetores).'],
    ['fontes', 'Fontes internas (opcional)', 'Regras que põem no acervo processos e registros dos módulos, por vínculo: nada é copiado, e cada pessoa só vê o que já vê no módulo. Sigilo restrito só entra com marcação expressa.'],
    ['pastas', 'Pastas da rede (opcional)', 'Para não enviar ao SIGO milhares de arquivos: escolha um computador pareado que tem acesso à pasta (de preferência um que fica ligado), informe o caminho e o conector desse computador extrai o texto ali mesmo e manda só o texto. Arquivo novo ou mudado entra; o que sai da pasta vai para a lixeira do acervo. Exige o Conector de PC ligado em Painel Administrativo › Computadores do órgão.'],
    ['acesso', 'Quem usa e limites', 'Quem conversa com o assistente: só as pessoas que você liberar, as lotadas nas unidades marcadas ou todos os membros (inclusive quem entrar depois). Na lista, cada pessoa pode seguir a regra, ser liberada mesmo fora dela ou ser bloqueada mesmo dentro dela; quem criou o órgão sempre usa. Quem ganha ou perde o acesso recebe um aviso no sino. Ali também se vê o gasto de cada pessoa no mês e se dá um limite próprio de gasto (substitui o padrão de Inteligência artificial › Orçamento). O que cada pessoa pode fazer nos módulos pelo assistente fica em Ações do assistente; os perfis por lotação ou pessoa, em Agentes e skills. Tudo é conferido no servidor.'],
    ['assistente', 'Assistente', 'Nome, saudação, sugestões, tom e limites; modelos do orquestrador e do redator (obrigatórios) e, se quiser, do pesquisador e do crítico, com reservas; níveis de esforço com teto em reais. Opcional: reaproveitar a resposta de uma pergunta parecida (desligado por padrão; fontes conferidas de novo). Em "Economia e proteção": deixe ligado "Perguntar antes quando o pedido for ambíguo"; se o órgão trata dados pessoais, ligue a troca de CPF, CNPJ, e-mail e telefone por marcas; e liste termos fora do escopo para responder sem gastar IA.'],
    ['perso', 'Agentes e skills (opcional)', 'Instale um kit pronto do SIGO (Geral; Contratos e licitações; Parcerias e convênios; Improbidade e ANPC; Tutela coletiva; Investigação e provas), com agentes especialistas, skills de peças e pipelines, ou copie itens da biblioteca e ajuste. "Escrever com IA" propõe as instruções para você revisar. Skills entram e saem no padrão aberto SKILL.md.'],
    ['memoria', 'Memória e retenção', 'O que o assistente deve sempre lembrar sobre o órgão, se a memória pessoal fica ligada e por quanto tempo as conversas ficam guardadas.'],
    ['agente', 'Agente na tela (opcional)', 'Aparência do personagem, balão e em que páginas ele aparece.'],
    ['acoes', 'Ações do assistente (opcional)', 'Tudo começa desligado. Ligue só as ações que o órgão quer e diga quem pode comandá-las (pessoas ou unidades) e se podem rodar no modo automático. Inclui retomar e cancelar a análise do acervo pelo assistente, que já acompanha o andamento da IA sem precisar ligar nada. Relatórios e planilhas dos módulos (Excel, CSV, Word, PDF) também não dependem de ligar ações: são leitura, com o acesso de quem pede.'],
    ['conectores', 'Conectores (opcional)', 'Pesquisa na web, DataJud, leitura de páginas de domínios permitidos, GitHub e servidores MCP (com token ou OAuth), todos só de leitura.'],
    ['automacao', 'Automação (opcional)', 'Ações automáticas por agenda, por registro novo ou por botão, sempre com uma pessoa responsável e tetos; cofre de credenciais; Conector de PC. Comece no modo Só propor e simule antes.'],
    ['avaliacao', 'Avaliação (recomendado)', 'Cadastre perguntas reais com a resposta esperada e rode a avaliação: dá nota, fontes encontradas, custo e tempo. Compare outro redator ou outras instruções (A/B) e peça instruções melhores a partir dos erros, ou use Otimizar automaticamente com um teto em reais; nada muda sem Aplicar.'],
    ['qualidade', 'Qualidade (recomendado)', 'Ligue para que uma amostra pequena das respostas reais seja julgada toda noite. Veja a nota por semana e receba aviso quando cair. Comece com 5% e no máximo 10 por noite.'],
    ['governanca', 'Governança (recomendado)', 'Política de uso que cada pessoa aceita antes da primeira pergunta (a versão sobe quando o texto muda), ficha do assistente para transparência e relatório mensal para o encarregado de dados e o RIPD, sob pedido ou todo dia 1º. A matriz de conformidade (OWASP para IA e LGPD) mostra o que já atende e o que fazer.'],
    ['', 'Atribuições', 'Em Painel Administrativo, Atribuições especiais. Para quem configura: Configurar a inteligência artificial, Configurar o assistente e Configurar o acervo (a antiga Configurar o Laboratório vale pelas três). Para quem usa: Usar o assistente (a mesma marcação de "Liberar" em Assistente › Quem usa e limites, onde também dá para liberar por lotação ou para todos), Enviar ao acervo, Curar o acervo e Criar scripts e automações. Sem elas, a pessoa só lista e abre os documentos que já pode ver.'],
];

/** Seções de uso: [título, itens]. */
export const SECOES_LABORATORIO = [
    ['Antes de ligar', [
        'Decida quem responde pelo módulo no órgão e quem terá cada atribuição.',
        'Confira o contrato e a política de dados do provedor de IA: o conteúdo enviado sai do SIGO e pode ser tratado fora do Brasil.',
        'Enquanto o módulo for piloto, prefira documentos sem dados pessoais sensíveis até o Relatório de Impacto à Proteção de Dados (RIPD) ser aprovado.',
        'Estime o gasto: comece com um orçamento pequeno e acompanhe a aba Uso nas primeiras semanas.',
    ]],
    ['Para quem usa o assistente', [
        'Abra o Assistente no menu do órgão (ele leva o nome dado pelo órgão): a página já abre pronta para digitar, com as conversas recentes ao lado. Escreva a pergunta como a um colega e escolha o esforço: Rápido para dúvidas simples, Profundo ou Pesquisa profunda quando precisar de muitas fontes (custa mais).',
        'Cada afirmação vem com citação [N]: clique para abrir o documento na página citada. O que não veio de fonte aparece como "(sem fonte)". Confira antes de usar.',
        'Se o pedido puder ser entendido de mais de um jeito, o assistente pergunta antes de pesquisar: clique em uma opção ou responda com suas palavras.',
        'Uma resposta trouxe um entendimento que vale para outros casos? "Guardar tese" abre o texto para você rever (tire nomes e dados do caso) e o guarda no Acervo, coleção Teses; o assistente passa a citá-lo em pedidos parecidos. Se já houver tese parecida, a tela avisa antes de guardar. Pede a atribuição "Enviar ao acervo".',
        'A trilha, à direita, mostra o plano, as buscas, as fontes e o custo. Parar interrompe a resposta.',
        'Projetos reúnem instruções, documentos e coleções para um trabalho; "Lembre que…" grava na sua memória pessoal.',
        'Para o assistente agir (atribuir, preencher campos, redigir minuta), a ação precisa estar ligada e você precisa estar na lista dela. Em Perguntar antes, nada acontece sem a sua aprovação; o que é reversível tem Desfazer por 24 horas.',
        'Suas conversas são só suas. Compartilhar dá a um colega leitura, desde que ele possa ver todas as fontes citadas. Apagar manda à lixeira.',
        'O personagem do Agente na tela abre o assistente em qualquer página escolhida pelo órgão (Alt+L). Com um registro aberto, ele usa esse registro como contexto.',
    ]],
    ['Para quem envia e cura o acervo', [
        'Envie um arquivo, vários ou um ZIP. O original fica intacto; o SIGO gera uma versão de leitura e o texto para busca.',
        'Marque "não enviar à IA" no que não deve ir ao provedor. Escolha quem vê cada documento: todos do órgão, unidades ou pessoas.',
        'Quem cura revisa a classificação, a ementa e os pontos relevantes que a IA sugeriu, organiza coleções e cuida da lixeira.',
        'Sem IA e sem custo, todo documento com texto entra com os "Campos encontrados no texto" (aba Análise): tipo e número do cabeçalho, data, números de processo, CNPJ, valores e normas citadas. Dá para buscar pelo número do processo, com ou sem pontuação. Para os documentos antigos, quem cura usa "Analisar com IA" › "Extrair dos documentos antigos".',
        'Para classificar sem gastar IA em cada documento, quem configura cria "Regras de classificação (sem IA)" em Painel Administrativo › Acervo › IA do acervo. "Sugerir regras com IA" faz uma chamada só e propõe regras para revisar; "Testar sem gravar" mostra o efeito antes de salvar. A análise com IA e a revisão de uma pessoa sempre valem mais que a regra.',
        'E-mails salvos (.eml e .msg) entram no acervo com assunto, remetente, data e corpo; o conteúdo dos anexos não entra. Em pasta da rede, quem configura pode ligar a leitura de imagens e PDFs digitalizados no próprio computador (OCR, com o leitor do Windows ou o Tesseract): sem IA, sem o arquivo sair da rede, e o texto pode ter erros de leitura.',
        'Toda ação da IA (análise do acervo pedida ou automática, pergunta ao assistente, ação automática, análise preliminar, avaliação, otimização das instruções e os pedidos de uma resposta só, como página da wiki e regras propostas) aparece no botão "IA" do cabeçalho, no alto da tela, com as etapas e um atalho para a tela ou o registro de origem; a avaliação e a otimização continuam sozinhas se a tela for fechada, mais devagar; "Ver arquivo por arquivo" mostra em que etapa cada um está e o motivo de qualquer erro.',
    ]],
    ['Para quem cria scripts e automações', [
        'Scripts são passos simples, sem código: abrir um endereço, extrair um trecho, montar o resultado; no PC, listar, ler, mover e renomear nas pastas autorizadas.',
        'Os scripts ficam na aba Automações da página do Assistente. Você escreve e testa o rascunho; quem configura o assistente publica. Credenciais ficam no cofre e nunca vão à IA.',
        'O Conector de PC só age nas pastas que a pessoa autorizou e pede aprovação no computador.',
    ]],
    ['Segurança e privacidade', [
        'Nada usa IA sem provedor, chave, modelo e orçamento configurados. Se não está configurado, não existe.',
        'Toda ação tem autoria: o histórico diz "Nome (pelo assistente)" ou "Nome (ação automática)".',
        'O assistente só vê o que a pessoa que pergunta já vê. Sigilo restrito só vai à IA com marcação expressa.',
        'Com a troca de dados pessoais ligada, CPF, CNPJ, e-mail e telefone vão ao provedor como marcas ([CPF_1]) e voltam na resposta. Com a IA local do SIGO no ar, nomes de pessoas e endereços também viram marcas ([NOME_3]), reconhecidos no próprio projeto; sem ela, nomes não são trocados. Imagens não são trocadas.',
        'Fontes internas são vínculos ao vivo: se o registro muda ou a pessoa perde o acesso, o acervo acompanha.',
        'Lista do acervo: escolha 20, 50, 100 ou 200 por página embaixo da lista. O texto extraído de PDF (Markdown e texto simples) sai corrido: sem cabeçalho, rodapé e número de página, com o parágrafo que a página cortou reunido e as notas de rodapé no fim; o JSON guarda as páginas para citação.',
        'Parar tudo (no órgão ou na plataforma) suspende automações, scripts e o modo automático, sem apagar nada.',
    ]],
];

/** Quando algo não funciona: [o que acontece, o que fazer]. */
export const PROBLEMAS_LABORATORIO = [
    ['Não vejo o Assistente ou o Acervo no menu', 'A parte está desligada no órgão, a IA do órgão está desligada ou a plataforma não autorizou o órgão. Quem configura liga em Painel Administrativo › Assistente ou › Acervo. O Assistente só aparece para quem foi liberado em Painel Administrativo › Assistente › Quem usa e limites (por pessoa, pela lotação ou para todos) ou tem Criar scripts e automações.'],
    ['Não vejo a aba Automações', 'Ela só aparece para quem é responsável por uma ação automática, tem script publicado para rodar ou escreve scripts.'],
    
    ['"O orçamento do órgão para este mês acabou" ou "ainda não definiu o orçamento"', 'O orçamento do órgão (ou o seu limite pessoal) acabou ou não foi definido. Quem configura amplia em Orçamento; o mês vira no horário de Brasília.'],
    ['"Configure o orquestrador e o redator"', 'Faltam os modelos do assistente. Quem configura escolhe em Assistente, entre os modelos marcados em Modelos.'],
    ['A resposta não achou um documento que existe', 'O documento pode estar restrito, marcado "não enviar à IA" ou ainda sem texto (na fila de leitura). Tente palavras do próprio documento ou o esforço Profundo.'],
    ['O assistente não fez a ação pedida', 'A ação está desligada, você não está na lista dela ou o módulo recusou (posse, fase, sigilo). A trilha diz qual.'],
    ['Uma ação automática parou sozinha', 'Três falhas seguidas, teto da execução ou do mês, ou a responsável perdeu a atribuição. Veja o histórico e use Retomar.'],
    ['O personagem sumiu', 'Você o escondeu: clique no botão do assistente no topo da tela (ícone do robô). Ele abre o painel e o personagem volta. Também servem Alt+L e, na página do Assistente, Mostrar o agente.'],
];

/** Função reservada (docs/ANALISE_PRELIMINAR.md): só aparece no órgão a que a plataforma concedeu. */
const ANALISE_PRELIMINAR = [
    'Quem configura: na aba "Análise preliminar", siga o diagnóstico do alto (os itens obrigatórios primeiro), escolha onde a função fica ligada (Consultas, Expedientes, Parcerias), quem pede, quem vê, a base padrão, os tetos de custo e o estilo do órgão (documentos de estilo e guia). Use o ensaio com consultas já respondidas para medir a qualidade antes de abrir a todos.',
    'Para afinar o motor: em "Agentes do motor", escreva instruções do órgão para um agente (por exemplo, o tratamento que o redator usa) e ajuste a temperatura; em "A peça de cada módulo", troque a estrutura e some regras de checagem ("deve ter: …"); em "Lições do órgão", escreva frases curtas ou peça uma proposta a partir dos ensaios e aceite uma a uma. Nada muda sem Salvar.',
    'Quem pede: no cadastro da consulta (seção "Pedir análise preliminar ao assistente") ou na ficha de uma consulta, expediente ou parceria. Escreva o contexto, as questões (opcional), anexe ali mesmo os documentos (o do próprio registro, provas, questões; até 5) ou marque os já anexados, e escolha a base. A estimativa de custo aparece antes de pedir. Leva em geral de 2 a 8 minutos; o aviso chega no sino.',
    'Quem continua: na ficha, "Ver a análise" mostra a minuta com as fontes [N] ao lado, os registros semelhantes (marque Pertinente ou Não pertinente), os outros documentos, a análise por questão e a conferência. "Levar ao editor" cria a minuta nos Documentos do registro; aprovar sem alterar exige marcar "Revisei esta minuta".',
    'É sempre preliminar: confira as fontes antes de usar. Registro restrito só vai ao assistente com a confirmação de quem pede, e a análise fica restrita.',
];

function Parte({ titulo, children, aberta = false }) {
    return (
        <details open={aberta} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <summary className="cursor-pointer select-none px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white">{titulo}</summary>
            <div className="space-y-2 border-t border-slate-200 dark:border-slate-700 px-3 py-3 text-sm text-slate-700 dark:text-slate-200">{children}</div>
        </details>
    );
}

/** Botão que abre o guia. Com `onIr`, cada passo da implantação tem "Abrir", que leva à aba. */
export default function GuiaLaboratorio({ orgId, onIr, className = '', variante = 'outline', rotulo }) {
    const [aberto, setAberto] = useState(false);
    const { concedido } = useApoio(orgId);
    const { nome } = useBranding().modulos.laboratorio;
    const ir = (aba) => { setAberto(false); onIr?.(aba); };
    return (
        <>
            <Button type="button" variant={variante} size="sm" className={`gap-1.5 ${className}`} onClick={() => setAberto(true)}>
                <Compass className="w-4 h-4" aria-hidden /> {rotulo || `Guia do ${nome}`}
            </Button>
            <Dialog open={aberto} onOpenChange={setAberto}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Guia do {nome}</DialogTitle>
                        <DialogDescription>Como implantar, usar e resolver os problemas mais comuns. Os detalhes técnicos estão na documentação do módulo.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                        <Parte titulo="Implantação, passo a passo" aberta={!!onIr}>
                            <ol className="space-y-2">
                                {PASSOS_LABORATORIO.map(([aba, titulo, texto], i) => (
                                    <li key={titulo} className="flex items-start gap-3">
                                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-800 dark:bg-indigo-900 dark:text-indigo-100" aria-hidden>{i + 1}</span>
                                        <div className="min-w-0 flex-1">
                                            <div className="font-medium text-slate-900 dark:text-white">{titulo}</div>
                                            {aba && <div className="text-xs text-slate-500 dark:text-slate-400">Painel › {ehAbaIA(aba) ? 'Inteligência artificial' : grupoDaAba(GRUPOS_CONFIG, aba)?.titulo}</div>}
                                            <p>{texto}</p>
                                        </div>
                                        {onIr && aba && <Button type="button" variant="ghost" size="sm" onClick={() => ir(aba)} aria-label={`Abrir a aba ${titulo}`}>Abrir</Button>}
                                    </li>
                                ))}
                            </ol>
                        </Parte>
                        {SECOES_LABORATORIO.map(([titulo, itens]) => (
                            <Parte key={titulo} titulo={titulo} aberta={!onIr && titulo === 'Para quem usa o assistente'}>
                                <ul className="list-disc space-y-1.5 pl-5">{itens.map((t) => <li key={t}>{t}</li>)}</ul>
                            </Parte>
                        ))}
                        {concedido && (
                            <Parte titulo="Análise preliminar do assistente">
                                <ul className="list-disc space-y-1.5 pl-5">{ANALISE_PRELIMINAR.map((t) => <li key={t}>{t}</li>)}</ul>
                                {onIr && <Button type="button" variant="ghost" size="sm" onClick={() => ir('analise')}>Abrir a configuração da análise preliminar</Button>}
                            </Parte>
                        )}
                        <Parte titulo="Quando algo não funciona">
                            <dl className="space-y-2">
                                {PROBLEMAS_LABORATORIO.map(([p, r]) => (
                                    <div key={p}>
                                        <dt className="font-medium text-slate-900 dark:text-white">{p}</dt>
                                        <dd>{r}</dd>
                                    </div>
                                ))}
                            </dl>
                        </Parte>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
