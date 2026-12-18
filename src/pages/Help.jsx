import React, { Suspense, lazy, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { GLOSSARIO } from '@/lib/glossario';
import {
  HelpCircle,
  Users,
  FileText,
  BarChart3,
  Building2,
  Mail,
  Gavel,
  Settings,
  Workflow,
  FlaskConical
} from 'lucide-react';
import { useBranding } from '@/lib/BrandingContext';
import { SeAlgumOrgaoConcedido } from '@/components/laboratorio/apoioLazy';

// O guia do rito só carrega na Central de Ajuda (traz o desenho do rito e as listas do editor).
const GuiaRito = lazy(() => import('@/components/secretaria/GuiaRito'));

export default function Help() {
  const nomeAcervo = useBranding().modulos.laboratorio.acervo;
  // Chegando por link com #secao (ex.: ajuda do Processo Eletrônico), rola até ela.
  useEffect(() => {
    const el = window.location.hash && document.getElementById(window.location.hash.slice(1));
    if (el) el.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">Central de Ajuda</h1>
        <p className="text-slate-600 dark:text-slate-300">Aprenda a usar todas as funcionalidades da plataforma</p>
      </div>

      {/* Getting Started */}
      <Card className="shadow-sm border-slate-200 dark:border-slate-700">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5" />
            Primeiros Passos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <HelpItem
            number="1"
            title="Criar ou Ingressar em uma Organização"
            description="Acesse 'Meu Perfil' e crie uma nova organização ou ingresse em uma existente usando o código de convite."
          />
          <HelpItem
            number="2"
            title="Adicionar Membros"
            description="Compartilhe o código de convite da sua organização com outros usuários. Você encontra o código em 'Informações Gerais'."
          />
          <HelpItem
            number="3"
            title="Cadastrar Processos"
            description="Na aba 'Consultas', clique em '+ Adicionar Consulta' e preencha os dados. Ao digitar o Nº da Consulta - PGEA, o SIGO confere se ele já existe no órgão, arquivadas inclusive: número novo ganha o sinal de certo verde; número existente mostra a fase e o responsável, com o botão para entrar na consulta ou criar um aditivo dela. Para nova tramitação de uma consulta já cadastrada (mesmo arquivada), abra a ficha e use 'Criar aditivo': nasce um card próprio em Pendente, vinculado ao original, que não muda. A data de entrada do aditivo é a dele (o dia em que chegou a informação nova, ou hoje), nunca anterior à do original; as datas de cada fase também são só dele. O mesmo vale para Expedientes."
          />
          <HelpItem
            number="4"
            title="Acompanhar Status"
            description="O status dos processos é calculado automaticamente baseado nas datas preenchidas. Acompanhe no dashboard."
          />
          <HelpItem
            number="5"
            title="Importar planilhas: vale a data mais recente"
            description="Nas importações do Panorama, Consultas, Expedientes, Parcerias e da base do Fluxo Recursal, quando o mesmo registro aparece mais de uma vez, na planilha ou já no SIGO, fica valendo a informação de data mais recente, não a da última planilha enviada. As linhas de data mais antiga, mesmo que cheguem depois, entram no histórico do registro como fatos anteriores e só completam o que estiver vazio. Reimportar a mesma planilha não repete nada. Na Jurimetria é diferente: veja o item seguinte."
          />
          <HelpItem
            number="5.1"
            title="Jurimetria: a última planilha prevalece, e cada réu tem o seu resultado"
            description="Na Jurimetria, quando um júri já gravado vem diferente na planilha (mesma data, data mais recente ou mais antiga), a planilha substitui o que estava gravado e o estado anterior vai ao histórico do júri. Na conferência você escolhe Substituir ou Manter júri a júri, por aba ou em bloco, e a planilha pode trazer a coluna 'Substituir' com sim ou não em cada linha. O padrão do órgão fica em Painel Administrativo › Jurimetria. Júri com mais de um réu: uma linha por réu (com a coluna 'Réu' ou com observações diferentes em cada linha, como o nome de cada réu; esse nome identifica o réu no júri, sem criar outro processo) ou a coluna 'Nº de réus' com os resultados separados por ponto e vírgula; no cadastro, informe 'Réus no júri' e o nome (opcional) e o resultado de cada réu. As métricas contam um resultado por réu, então o número de resultados pode ser maior que o de processos: o painel, os relatórios e as exportações avisam quando isso acontece, e o filtro 'Vários réus' mostra quais são. Em Análise, 'Um resultado por réu' pode ser desligado para contar um resultado por júri."
          />
          <HelpItem
            number="6"
            title="Jurimetria: fim do mês pelo eproc"
            description="Quando a plataforma e o órgão ligam o fechamento do mês (Painel Administrativo › Jurimetria › Fechamento do mês), a aba Importação da Jurimetria ganha o cartão 'Fim do mês: resultados dos júris'. Ele lê no eproc, com o seu login e no seu computador, os júris Pendentes do mês e propõe realização, resultado, promotor(a), término e matéria, com o trecho de onde saiu cada um; você confere e leva à prévia da importação, e só a confirmação grava. Há dois jeitos de ler. Conector de PC (1.9.3 ou mais novo, pareado em Perfil › Meus computadores, sem precisar do Laboratório): escolha o computador pareado; ele abre o Edge ou o Chrome num perfil próprio e você entra no eproc nessa janela. Extensão do navegador: instale 'SIGO — leitor do eproc' no Edge ou no Chrome (enquanto a extensão não está na loja, o pacote .zip se baixa pelo link do próprio cartão, no modo extensão, ou em Painel Administrativo › Computadores do órgão), entre no eproc numa aba e deixe a tela do SIGO aberta; o cartão mostra se a extensão respondeu, lê um júri por vez e tem o botão Pausar. Na extensão, PDF digitalizado sem texto não é lido (fica 'documento ilegível'); o Conector lê com OCR quando o computador tem. A senha e os documentos não saem do computador. Se o órgão ligar a sugestão por IA (Painel Administrativo › Jurimetria › Fechamento do mês › Sugestão por IA; pede a IA do órgão ligada, não o Laboratório), a conferência ganha o botão 'Sugerir com IA': só os trechos dos campos a conferir vão à IA, sem nomes, e a sugestão aparece no campo com o motivo; ela só vale se você clicar em Usar."
          />
          <HelpItem
            number="7"
            title="Computadores: Painel do órgão e Perfil"
            description="O Conector de PC (programa que roda no computador da pessoa e lê pastas da rede ou o eproc com o login dela) não depende mais do Laboratório. Quem configura (criador do órgão ou quem tem a atribuição 'Configurar computadores e integrações') usa Painel Administrativo › Computadores do órgão: liga ou desliga o Conector, vê todos os computadores pareados e revoga qualquer um, confere para que o Conector serve no órgão (eproc, pastas do acervo, scripts), tem o material de instalação para a TI e o botão de emergência que para tudo. Cada pessoa pareia e acompanha os próprios computadores em Perfil › Meus computadores: gera o código, digita no Conector e pronto. Leitura do eproc funciona com o Laboratório desligado; pastas do acervo e scripts seguem exigindo o Laboratório ligado e a permissão de usar o assistente."
          />
          <HelpItem
            number="8"
            title="Assistente e Acervo no menu do órgão"
            description="O Assistente (com o nome dado a ele) e o Acervo têm entradas próprias no menu do órgão. O Assistente abre pronto para digitar, com as conversas recentes; a aba Automações só aparece para quem é responsável por uma ação automática, tem script publicado para rodar ou escreve scripts. O Acervo abre na busca, com Enviar documentos e a curadoria para quem pode. A configuração dos dois fica no Painel Administrativo (seções Assistente, Acervo, Qualidade e governança e Automações do assistente). Links antigos da página do Laboratório levam à página nova."
          />
          <HelpItem
            number="9"
            title="Uma entrada por assunto: Lista e Quadro"
            description="Consultas, Expedientes, Parcerias, Fluxo Recursal e as páginas personalizadas têm uma entrada só no menu do órgão. No alto da página, Lista mostra a tabela com filtros e busca, e Quadro mostra o kanban por etapa. O SIGO lembra neste navegador a última que você usou e abre nela. Resumos Inteligentes fica no alto de Informações Gerais."
          />
          <HelpItem
            number="10"
            title="Entrada do SIM: Buscar no SIM"
            description="Com a Entrada do SIM ligada no órgão (Painel Administrativo › Computadores e integrações › Computadores do órgão, parte Entrada do SIM), os painéis de Consultas e de Expedientes ganham o botão 'Buscar no SIM'. Na janela, escolha como ler o SIM. Extensão deste navegador: instale a extensão 'SIGO — leitor do eproc e do SIM' 1.1.2 ou mais nova no Edge ou no Chrome (enquanto não está na loja, o .zip se baixa pela própria janela ou em Painel Administrativo › Computadores do órgão) e entre no SIM nesse navegador. Conector de PC (1.10.1 ou mais novo, pareado em Perfil › Meus computadores): escolha o computador; o conector abre o SIM na janela do navegador dele (a mesma do eproc) e, na primeira vez, você entra no SIM nessa janela. A escolha fica guardada neste navegador. Com a janela aberta, o SIGO mantém a sessão do SIM viva. Se o SIM estiver lento e a lista vier incompleta, aumente a 'Paciência com o SIM' na configuração. Cada proposta mostra quantos eventos e documentos foram lidos. O SIGO nunca recebe a sua senha. 'Ler a lista do SIM' traz as suas Tarefas e separa o que já está em Consultas ou Expedientes, o que fica fora (grupo ou escaninho) e o que foi posto de lado. Em cada PGEA novo, 'Ler' abre o PGEA e o documento de entrada e propõe consulta ou expediente com consulente, local dos fatos, entrada, matéria e objeto, cada um com a certeza (certo, provável, a conferir) e o trecho de onde saiu. 'Registrar' abre o formulário normal já preenchido: confira e salve. Sem a extensão, cole a lista ou o texto do documento. Se o órgão ligar, 'Pedir sugestão à IA' dá uma segunda opinião, sem nomes, que só vale se você usar."
          />
          <HelpItem
            number="11"
            title="Configuração no Painel: Panorama, Minhas unidades e O que falta configurar"
            description="Criar uma base do Panorama (com planilha ou ligada às funcionalidades do órgão) fica em Painel Administrativo › Panorama, botão Nova base; a página Panorama só importa linhas numa base que já existe. Quem gere uma unidade cuida dela em Painel Administrativo › Minhas unidades (equipe, pedidos de lotação, convites, timbrado, tipos e modelos), mesmo sem outra atribuição, e vê só as unidades que gere; a aba Unidades do Processo Eletrônico tem o atalho. Na Visão geral do Painel, o quadro O que falta configurar mostra o próximo passo de cada assunto e leva direto a ele."
          />
        </CardContent>
      </Card>

      {/* Features */}
      <div className="grid md:grid-cols-2 gap-6">
        <FeatureCard
          icon={Building2}
          title="Organizações"
          items={[
            "Crie múltiplas organizações",
            "Convide membros com código único",
            "Defina funções para cada membro",
            "Controle de acesso por organização"
          ]}
        />
        <FeatureCard
          icon={FileText}
          title="Processos"
          items={[
            "Cadastro completo de processos",
            "Status automático baseado em datas",
            "Atribuição de responsáveis",
            "Marcação de processos urgentes",
            "Documentos nas Consultas, Expedientes e Parcerias: com o módulo ligado no Painel Administrativo, a aba Documentos do registro recebe a minuta (redigida no editor ou enviada) e os anexos em ordem; na revisão, quem aprova aprova ou devolve com o motivo",
            "Tudo se vê em PDF e se baixa em PDF, Word, Markdown, JSON, texto ou no arquivo original; o card do Kanban mostra minuta, aprovado e anexos",
            "O sino avisa quem aprova quando o registro chega à revisão com minuta, e quem inseriu quando ela é devolvida ou aprovada; o documento assinado se confere em /Conferir pelo código impresso no PDF"
          ]}
        />
        <FeatureCard
          icon={BarChart3}
          title="Início"
          items={[
            "Meu Início: prazos vencidos, os que vencem em 7 dias, urgentes e o que espera sua decisão, de todos os seus órgãos",
            "Sua fila de trabalho: primeiro o que venceu e o urgente, depois o que espera você; cada linha abre o registro",
            "Próximos 14 dias e Atalhos (as páginas que você mais abre neste navegador)",
            "Início do órgão: a mesma fila só daquele órgão, o que o órgão tem ligado e as métricas de saúde",
            "Personalizar escolhe as seções do Meu Início (com Painel personalizável ligado)"
          ]}
        />
        <FeatureCard
          icon={Users}
          title="Colaboração"
          items={[
            "Múltiplos assessores por organização",
            "Sistema de notificações",
            "Logs de auditoria",
            "Controle de permissões"
          ]}
        />
      </div>

      {/* Status Flow */}
      <Card className="shadow-sm border-slate-200 dark:border-slate-700">
        <CardHeader>
          <CardTitle>Fluxo de Status dos Processos</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <StatusFlow step="1" status="Pendente" description="Estado padrão para novos processos (Fundo Branco)." />
            <StatusFlow step="2" status="Em elaboração" description="Análise iniciada (Fundo Amarelo/Âmbar)." />
            <StatusFlow step="3" status="Em revisão" description="Remessa para revisão técnica (Fundo Azul)." />
            <StatusFlow step="4" status="Revisadas" description="Revisão concluída pelo responsável (Fundo Roxo)." />
            <StatusFlow step="5" status="Na pasta" description="Processo finalizado e arquivado (Fundo Verde)." />
          </div>
          <div className="mt-6 p-4 bg-indigo-50 dark:bg-indigo-950 rounded-lg border border-indigo-200 dark:border-indigo-800">
            <p className="text-sm text-indigo-900 dark:text-indigo-200">
              💡 <strong>Dica:</strong> O status é calculado automaticamente baseado nas datas que você preenche.
              Você não precisa alterar o status manualmente!
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Processo Eletrônico */}
      <Card id="processo-eletronico" className="shadow-sm border-slate-200 dark:border-slate-700 scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gavel className="w-5 h-5" />
            Processo Eletrônico
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Módulo opcional do órgão para tramitar processos próprios: autuação, ritos com fases, documentos assinados e numerados,
            prazos, comunicações, audiências, sessões de colegiado, disputa de preços, portal para as partes e PDF da íntegra. O administrador do órgão liga o módulo no Painel Administrativo, seção Processo Eletrônico.
            Órgãos internos, unidades e equipes (lotação, atribuição e gestão) valem para todo o órgão e ficam no Painel Administrativo, seção Estrutura e equipes, com o módulo ligado ou não; quem recebe a atribuição Gerir a estrutura e as equipes cuida delas sem configurar o Processo Eletrônico. Todo membro vê a estrutura nas Informações Gerais do órgão e pede lotação ali, e a escolha do responsável em Consultas, Expedientes e Parcerias vem agrupada pela unidade. A função de cada pessoa (secretaria, assessoria ou decisória) é dada pela gestão em Membros, não mais no Perfil; quem está lotado numa unidade de assessoria, ou tem atribuição de assessor, entra na lista de assessores dos painéis, e quem gere uma unidade que decide (gabinete) conta como decisória no início e na aprovação de minutas. As listas de responsável mostram a atribuição de cada pessoa na unidade, e quem saiu do órgão mas continua lotado não é designado pela fase nem avisado como gestor.
            Ligado, ele aparece entre as páginas do órgão, na barra do alto e no menu lateral (no computador, com o menu lateral aberto, a barra do alto some dentro do módulo para sobrar tela; recolha o menu e ela volta), e as abas internas
            (Meu trabalho, Caixa, Mesa de decisão, Sessões, Todos, Painel, Unidades) ficam no endereço: recarregar ou compartilhar o link mantém a aba.
            As listas e o processo aberto se atualizam sozinhos: o que um colega ou uma parte faz aparece em cerca de dois segundos, sem recarregar a página.
            Nos eventos, só os atos que as partes veem têm número inteiro, em sequência; os registros internos levam o número do ato público anterior (ex.: 5.1), para que ninguém de fora veja salto na numeração.
            Documento juntado por engano se desentranha, e um ato se torna sem efeito, na aba Eventos, com justificativa: no lugar fica um aviso, e folhas e números não mudam.
          </p>
          <div className="grid md:grid-cols-2 gap-6">
            <FeatureCard
              icon={Users}
              title="Equipe da unidade"
              items={[
                "Meu trabalho: o que pede sua ação, por urgência; use Assumir para ficar responsável",
                "Nas listas, cada linha mostra o tipo e as partes; clique na linha para abrir, ou Ctrl+clique no assunto para abrir em outra aba. No teclado: / vai à busca, J e K andam nas linhas, Enter abre e ? mostra todos os atalhos",
                "Busca, filtros e ordem ficam guardados: ao voltar de um processo, a lista está como você deixou, no mesmo ponto; a tecla / leva à busca",
                "Ordene por prazo mais próximo ou por há mais tempo na unidade; filtre por Comigo ou Sem responsável",
                "Novo processo já abre com o tipo usado da última vez e na unidade onde o rito começa; arraste os arquivos para a janela",
                "Nas janelas de tramitar, juntar e decidir, a linha Para confirmar diz o que falta; Ctrl+Enter confirma",
                "Fase interrompida por pendência: o aviso no lugar do botão da fase leva à pendência que espera a decisão",
                "No editor, texto ainda não salvo segura a página: o navegador pergunta antes de fechar a aba ou recarregar",
                "Ao designar audiência, a linha Para registrar diz o que falta (data, hora, local ou link); preenchida, a janela não fecha com clique fora",
                "No celular, o editor de rito mostra Excluir e Substituir fases como ícones, para sobrar tela para o fluxo",
                "Nesta fase: marque as ações feitas e abra os modelos com um clique; sob o nome de cada ação, a linha miúda diz onde fica o registro, se é obrigatória e quem cumpre",
                "Botão principal segue o rito: concluir, enviar ou seguir para a próxima fase",
                "Minutas são rascunhos da unidade, com a etiqueta Minuta; Juntar inclui nos autos, com número e data",
                "Minuta devolvida para correção: o aviso com o motivo aparece no alto do processo e na minuta (Em correção); corrija e envie de novo, e quem pediu a correção é avisado",
                "Pendente sem responsável: Assumir e seguir põe o processo no seu nome e já passa à fase seguinte, quando o rito prevê",
                "Ao enviar um arquivo, diga na hora o tipo, do que se trata e se ele é juntado, guardado ou fica como minuta",
                "Ação ligada a um dado do processo se cumpre sozinha quando o dado está preenchido",
                "Arquivos de até 50 MB: o original fica intacto (prova, com hash, em Baixar original) e as folhas usam uma versão leve, sem perda visível",
                "No celular, o PDF abre na própria tela, página a página, com zoom e Baixar",
                "Atalhos: N novo documento, T enviar, J ir às pendências; Ler em sequência lê os autos sem cliques",
                "Editor como o Word: fontes Times, Arial, Calibri, Cambria e Courier com as mesmas medidas, espaço antes e depois do parágrafo, imagem centralizada, tabela sem bordas",
                "Abrir arquivo traz um Word, LibreOffice, PDF ou texto para dentro do editor; Word baixa a minuta em .docx",
                "Importar vários (em Modelos, para gestor ou administrador): até 20 arquivos de uma vez. Cada um vira um modelo, ou de 2 a 10 documentos parecidos viram um modelo só, com campo no lugar do que muda de um para o outro. Sem IA; confira no editor antes de salvar",
                "Mala direta (botão no alto da página): um modelo e uma planilha de até 100 linhas viram um documento por linha, sem IA. A coluna \"Nome do servidor\" preenche o campo {{nome_do_servidor}}; com a coluna \"Número\" do processo, a minuta é criada dentro de cada processo que está com a sua unidade. Confira antes de gerar e baixe tudo em Word (ZIP)",
              ]}
            />
            <FeatureCard
              icon={FileText}
              title="Formatar documentos e modelos como no Word"
              items={[
                "Botão Página (régua) no editor: papel A4, Ofício, Carta ou A5, retrato ou paisagem, e margens em cm (prontas: SIGO, ABNT, Word, estreitas)",
                "Estilos: mude Texto normal, Títulos 1 a 4 e Citação (fonte, tamanho, negrito, maiúsculas, cor, alinhamento, recuos, espaços) e crie os seus, como Ementa ou Assinatura",
                "Usar o parágrafo atual: formate um parágrafo na barra e copie para o estilo; Modificar estilos… fica na lista de estilos",
                "Numeração automática: títulos em 1., 1.1. ou I., 1.; parágrafos numerados (botão #) em 1., 1), 1 – ou 1º",
                "Listas: marcador •, ◦, ▪ ou travessão; numeração 1, a, A, i ou I com ponto ou parêntese, começando onde quiser",
                "Recuos exatos em cm (primeira linha, esquerda e direita) no menu de espaçamento ↕; fontes Georgia, Garamond, Open Sans e Lato além das do Office",
                "Cabeçalho e rodapé: o timbrado da unidade, um próprio do modelo (logotipo, texto, tabela sem bordas) ou nenhum; em todas as páginas, só na primeira ou menos na primeira",
                "Número de página no rodapé ou no cabeçalho, à esquerda, ao centro ou à direita, em Página 1 de 5, 1/5, – 1 – e outros; pode pular a primeira página",
                "Imagens: arraste os cantos para mudar o tamanho ou digite a largura em cm; à esquerda, ao centro ou à direita",
                "No editor de modelo, Prévia em PDF mostra cada folha como sai nos autos, e Word baixa o .docx, sem precisar salvar",
                "Tudo vai junto com o modelo para a minuta e sai igual no PDF dos autos e no Word (.docx)",
                "Papel timbrado do órgão ou da unidade: os mesmos botões de papel e margens, cabeçalho e rodapé completos, número de página e estilos valem para todos os documentos; cada modelo muda por cima só o que quiser",
              ]}
            />
            <FeatureCard
              icon={Gavel}
              title="Quem decide (gabinete)"
              items={[
                "Mesa de decisão: pendências e petições das partes para apreciar",
                "Apreciar mostra a petição ao lado e permite decidir por despacho",
                "Peça a assinatura de alguém da unidade ou assine e junte num ato",
                "Minutas para aprovar: Aprovar e juntar torna a minuta documento definitivo; Finalizar escolhe quais anexos entram nos autos (um, alguns, todos ou nenhum)",
                "Devolver para correção: diga o que corrigir ou complementar; o processo volta para quem redigiu, e o motivo fica só com a equipe, fora dos autos",
                "Abrir no editor: a minuta enviada em Word, LibreOffice ou PDF abre na plataforma para ajustar; o arquivo original fica em Versões",
                "Minuta assinada: Revisar permite ajustar; ao salvar, as assinaturas saem e são pedidas de novo a quem assinou",
                "Devolver à secretaria com orientação; a equipe marca Concluída",
              ]}
            />
            <FeatureCard
              icon={HelpCircle}
              title="Avisos e celular"
              items={[
                "Sino da plataforma avisa processo recebido, assinatura pedida, pendência, petição e prazo",
                "Em Avisos, escolha um e-mail por evento, um resumo por dia ou nenhum",
                "No celular, o botão principal fica fixo embaixo e dá para fotografar um documento",
                "Prazos vencendo: alerta diário por e-mail para a unidade",
              ]}
            />
            <FeatureCard
              icon={FileText}
              title="Partes (portal)"
              items={[
                "Entre com Google, senha ou link por e-mail; o convite liga você ao processo",
                "Para você: prazos abertos e intimações; Responder abre a petição guiada",
                "Leia os autos em sequência, exporte a íntegra em PDF ou imprima",
                "Minhas manifestações mostram o comprovante com código de verificação",
                "Advogado ou procurador: a secretaria convida o representante, que entra com a própria conta e fala pela parte",
                "Membro do órgão que é parte em um processo só o alcança pelo portal (menu: Processos em que sou parte); nele, não é o órgão",
              ]}
            />
            <FeatureCard
              icon={Gavel}
              title="Sessões e colegiados"
              items={[
                "Na aba Sessões, a secretaria do colegiado monta a sessão, a pauta e publica; reuniões deliberam sem processo",
                "Quem julga lê os autos enquanto o processo está pautado (cada leitura fica registrada) e anota só para si",
                "Relator e vogais votam; há vista, adiamento, divergência, voto condutor e acórdão; a sessão pode ser virtual",
                "O resultado proclamado cumpre a ação de julgamento do rito; ata, painel ao vivo e relatório do colegiado",
                "Quem preside e ainda não votou é avisado antes de proclamar: sem voto, consta como ausente",
                "Na reunião, registre a presença primeiro: Abrir votação só acende depois, porque o quórum se conta pelos presentes",
              ]}
            />
            <FeatureCard
              icon={FileText}
              title="Disputa de preços"
              items={[
                "Ação do rito que pede uma disputa: cotação privada entre convidados ou dispensa",
                "O fornecedor convidado envia proposta e lances em Disputas; as propostas ficam sigilosas até a abertura",
                "Na proposta, o CNPJ ou CPF é conferido ao digitar e a linha Para enviar, falta diz o que ainda falta preencher",
                "No julgamento, motivo, intenção de recurso, razões e fundamentos dizem quantas letras faltam para o botão acender",
                "Agente, apoio e autoridade têm papéis próprios; o fornecedor não é parte e não vê os autos",
                "O resultado (homologada, deserta ou fracassada) cumpre a ação e segue o rito",
              ]}
            />
            <FeatureCard
              icon={Building2}
              title="Ritos e modelos do órgão"
              items={[
                "Em Ritos, Novo rito: comece de um modelo da biblioteca, de um arquivo ou em branco",
                "Os modelos da biblioteca são da plataforma; usar um cria uma cópia só do seu órgão, que a biblioteca não altera",
                "Toda ferramenta dos modelos (sessão, disputa, audiência, comunicação, formulário) está no editor para qualquer rito",
                "Exportar para outro órgão e Importar de outro órgão levam o rito inteiro ou um modelo de documento, sem dados do seu órgão",
              ]}
            />
          </div>
          <section id="guia-do-rito" aria-labelledby="guia-rito-titulo" className="scroll-mt-24 rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-2">
            <h3 id="guia-rito-titulo" className="font-semibold text-slate-900 dark:text-white">Guia do rito</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Abre no <strong>Tutorial</strong>: um passo a passo em 12 etapas para montar o rito do começo ao fim, com perguntas e
              respostas em cada etapa; "Quero fazer…", que diz qual ferramenta usar para cada situação, onde ela fica e o modelo que já
              faz assim; e "Qual modelo usar?", que indica os modelos da biblioteca pelo assunto, pela forma de decidir e pelo tamanho.
              A <strong>Referência</strong> explica, em 23 partes, cada peça e cada opção do editor, com um exemplo completo. Serve para
              quem monta o rito e para quem trabalha no processo entender por que cada passo acontece.
            </p>
            <Suspense fallback={<p className="text-sm text-slate-600 dark:text-slate-400">Carregando o guia…</p>}>
              <GuiaRito inicial={window.location.hash === '#guia-do-rito'} />
            </Suspense>
          </section>
          <section id="glossario" aria-labelledby="glossario-titulo" className="scroll-mt-24 space-y-3">
            <h3 id="glossario-titulo" className="font-semibold text-slate-900 dark:text-white">Glossário</h3>
            <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
              {Object.values(GLOSSARIO).map((t) => (
                <div key={t.termo}>
                  <dt className="text-sm font-medium text-indigo-900 dark:text-indigo-200">{t.termo}</dt>
                  <dd className="text-sm text-slate-600 dark:text-slate-300">{t.definicao}</dd>
                </div>
              ))}
            </dl>
          </section>
        </CardContent>
      </Card>

      {/* Fluxo Recursal */}
      <Card id="fluxo-recursal" className="shadow-sm border-slate-200 dark:border-slate-700 scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Workflow className="w-5 h-5" />
            Fluxo Recursal
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Painel (kanban) e planilha dos casos recursais. Cada caso é um processo eletrônico do tipo escolhido pelo órgão: anda pelo rito do Processo Eletrônico,
            toda movimentação entra na timeline e o PDF dos autos sai inteiro ou em parte, mesmo que o órgão não use as telas do Processo Eletrônico.
            Clicar num cartão ou numa linha abre a visualização rápida na lateral: dados principais, documentos dos autos e a timeline. Dali, "Abrir o caso" mostra a tela do processo, com ações da fase, dados, documentos e minutas (quando ligados) e eventos.
          </p>
          <div className="grid md:grid-cols-2 gap-6">
            <FeatureCard
              icon={Users}
              title="No dia a dia"
              items={[
                "Painel: cada coluna reúne etapas do rito; arraste o cartão para levar o caso adiante. Só as colunas para onde o rito deixa ir ficam acesas durante o arraste",
                "Se a fase ainda pede algo, a janela diz o quê e oferece abrir o caso; se a saída contraria o que foi respondido, ela pede o motivo",
                "O cartão mostra os dados escolhidos pelo órgão, o prazo com a cor da faixa (vencido, poucos dias) e as etiquetas, como Réu preso",
                "Filtros: Comigo, Prazo próximo, Vencidos, Urgentes, etiqueta e unidade; a busca procura número, processo e resumo",
                "Planilha: os mesmos casos em linhas, ordenáveis por qualquer coluna, com colunas que você mostra ou esconde e exportação em Excel e PDF",
                "Importar: traga casos de uma planilha (Excel, CSV ou ODS). Casos com o mesmo processo e a mesma data de envio de um já cadastrado ficam de fora. Na Importar a base, o mesmo processo em várias linhas fica com a de data mais recente; as outras vão ao histórico do caso",
                "Gestor da unidade: marque vários casos (caixa na linha, no cartão ou no cabeçalho da coluna) e aplique o mesmo ato a todos: atribuir, remeter, avançar, sobrestar, arquivar, reativar ou urgência. Os que não podem ficam de fora, com o motivo",
              ]}
            />
            <FeatureCard
              icon={Settings}
              title="Responsável pelo órgão"
              items={[
                "Painel Administrativo, Fluxo Recursal: ligue o módulo (o Processo Eletrônico precisa estar ligado) e escolha o tipo de processo",
                "Sem rito ainda? Em Processo Eletrônico, Ritos, Começar pela biblioteca, escolha Fluxo Recursal (MPRS): cria as unidades, o rito e o tipo com os dados do caso",
                "Modo: só pelo painel (os casos não aparecem nas listas do Processo Eletrônico) ou também no Processo Eletrônico",
                "A página Processo Eletrônico aparece ou não conforme Páginas e módulos. Só com o Fluxo Recursal, ela fica escondida e os casos andam pelo painel; escolher tramitar também no Processo Eletrônico mostra a página de novo, já com os casos nas listas",
                "Colunas: nome, cor e etapas de cada uma; todas as cores (colunas, etiquetas e faixas de prazo) são do órgão",
                "Documentos e minutas: ligue ou desligue para os casos; desligado, o sistema recusa minuta e anexo, e a timeline e o PDF continuam",
                "Avisos de prazo: escolha a data que é o prazo do caso e com quantos dias de antecedência a equipe é avisada (sino e e-mail)",
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Laboratório (nome trocável pela plataforma) */}
      <Card id="laboratorio" className="shadow-sm border-slate-200 dark:border-slate-700 scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5" />
            Assistente e {nomeAcervo}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Assistente com inteligência artificial e acervo de documentos do órgão, em fase piloto. Ficam desligados até a administração da plataforma liberar o órgão,
            o responsável ligar a inteligência artificial do órgão (aceitando o termo) e ligar cada parte no Painel Administrativo. Nada usa inteligência artificial sem
            provedor, chave e orçamento configurados. Cada parte ligada ganha a sua entrada no menu do órgão.
          </p>
          <div className="grid md:grid-cols-2 gap-6">
            <FeatureCard
              icon={FlaskConical}
              title="Acervo"
              items={[
                "Enviar documentos: escolha um ou vários arquivos (ou um ZIP, que vira um documento por arquivo), preencha título, descrição, data, etiquetas, coleções e quem vê",
                "Se o mesmo arquivo já estiver no acervo, o SIGO avisa e só envia com Enviar mesmo assim",
                "Busque por palavras do título ou do texto inteiro (sem se preocupar com acento) e filtre por coleção, tipo, etiqueta e data",
                "Com a busca por sentido ligada, o resultado vem por relevância: acha também documentos com outras palavras sobre o mesmo assunto e mostra o trecho e as páginas que casaram",
                "Ao abrir um documento: veja no visor, leia o texto extraído, baixe o original, o PDF de leitura ou o texto em JSON, Markdown ou texto simples",
                "Nova versão guarda a anterior, que continua baixável. Imagens e PDFs digitalizados só ganham texto com o leitor de imagens configurado",
                "Aba Análise do documento: classificação, ementa e pontos relevantes feitos pela IA. Analisar agora mostra o custo estimado antes de confirmar",
                "Quem cura revisa a classificação e a ementa; o que foi revisado fica com o nome de quem revisou e a IA não muda mais. Analisar com IA analisa em lote",
                "Marque Não enviar à IA nos documentos que não podem ir ao provedor de IA",
                "Restrito: só quem enviou e quem cura o acervo veem. Excluir manda à lixeira, de onde quem cura restaura ou apaga de vez",
              ]}
            />
            <FeatureCard
              icon={Users}
              title="Quem usa"
              items={[
                `O Assistente (com o nome dado a ele) e o ${nomeAcervo} aparecem no menu do órgão quando estão ligados, com o selo Piloto`,
                "O botão Guia, nas duas páginas e na configuração, traz a implantação passo a passo, o uso de cada papel e o que fazer quando algo não funciona",
                "O Assistente só aparece no menu para quem foi liberado em Painel Administrativo › Assistente › Quem usa e limites (por pessoa, pela lotação ou para todos), para quem cria scripts e para quem o configura; o acervo aparece para todos do órgão",
                "Se a IA ainda não está pronta, uma linha no alto da página diz o que falta; quem configura tem ali o botão Configurar agora",
                "Usar o assistente, enviar ao acervo e curar o acervo são atribuições dadas em Atribuições especiais; elas não abrem o Painel Administrativo",
              ]}
            />
            <FeatureCard
              icon={Settings}
              title="Responsável pelo órgão"
              items={[
                "Painel Administrativo › Inteligência artificial: leia o termo, aceite e ligue; configure provedor e chave, modelos e orçamento. O aceite fica na auditoria",
                "Depois ligue cada parte na seção dela: Painel Administrativo › Assistente e Painel Administrativo › Acervo. O Agente na tela fica no Assistente e exige o Assistente ligado",
                "A aba aberta em cada seção fica no endereço, para voltar ou mandar o link",
                "Desligar esconde as telas e não apaga nada",
                "Aba Acervo: tamanho máximo por arquivo, quem vê por padrão o que for enviado e quantos dias os documentos ficam na lixeira",
                "Aba IA do acervo: escolha o leitor de imagens e o analista, ligue os pontos relevantes e a análise automática se precisar, e ajuste a taxonomia do órgão (um item por linha)",
                "Busca por sentido (na mesma aba): escolha o modelo de busca e os pesos de palavras e de sentido; confira quantos documentos e o custo antes de confirmar. Trocar o modelo refaz o acervo sem parar a busca",
                "Aba Respostas e modelos (Painel Administrativo › Assistente): dê nome e saudação ao assistente e escolha os modelos do orquestrador e do redator (obrigatórios), com reservas para quando o provedor falhar. Ajuste o esforço: passos, teto em reais e crítico",
                "Na página do Assistente (menu do órgão): pergunte, escolha o esforço e acompanhe a trilha. Clique em [1], [2]... para abrir o documento na página citada. (sem fonte) marca o que não veio do acervo. Pode fechar a página: a resposta continua e fica na conversa",
                "Aba Agentes e skills: crie agentes (instruções, modelo, ferramentas), skills (como fazer um trabalho, com modelo de saída e documentos de referência) e pipelines (passos em sequência). Agrupe em perfis e marque um como padrão. Salve no fim. Pode copiar da biblioteca da plataforma ou importar um pacote de outro órgão: tudo entra desligado para revisão",
                  "Kit Consultas do Centro de Apoio (SIGO), em Kits prontos do SIGO: enxuto, traz as skills Triagem de consulta e Minuta de devolução de consulta, os pipelines correspondentes, parecer, nota técnica e informação. Como todo kit, só vale depois de instalado",
                  "Revisar e enxugar (no alto da aba Agentes e skills): veja quanto cada item é usado e a nota, desligue o que nunca é usado e junte skills parecidas em uma só (as originais ficam desligadas). Salve no fim. Cada pessoa ainda pode ajustar o próprio uso em Meu assistente, na tela do Assistente: perfil padrão e pipelines e skills que quer ver",
                "O assistente também consulta os módulos do órgão (processos, consultas, expedientes, parcerias, júri, Panorama, calendário, estrutura e modelos) se o perfil tiver a ferramenta ligada. Ele só lê, com o mesmo acesso que você tem na tela; clique na fonte para abrir o registro",
                "Legislação (menu lateral, para membros de algum órgão): busque a lei e o artigo (art. 75 da Lei 14.133/2021, CF art. 37) ou palavras e abra o texto do artigo, com o aviso da versão (texto compilado ou redação original), se a norma consta como revogada e o link da fonte oficial. O acervo tem a Constituição, leis federais, leis do RS e súmulas e temas do STF e do STJ; não tem decretos, portarias nem leis municipais. O assistente consulta o mesmo acervo pela ferramenta Consultar a legislação e avisa quando a resposta ou a minuta cita artigo que não existe no texto compilado da lei, ou lei revogada",
                "Projetos (botão Projetos no assistente) agrupam conversas com instruções, documentos e coleções do acervo, processos e PGEAs e membros. Cada fonte só vale para quem já a vê. Escolha o projeto no seletor Projeto ao lado do esforço",
                "Aba Conectores (Painel Administrativo › Assistente): ligue a pesquisa na web, o DataJud, a leitura de páginas de domínios permitidos, o GitHub ou servidores MCP. Cole a chave em Guardar, salve e use Testar. No MCP, busque as ferramentas e aprove as de leitura. Num perfil, marque Conectores ligados no órgão",
                "Ações automáticas (Painel Administrativo › Automações do assistente): crie um pedido fixo ao assistente, escolha quando roda (agenda, registro novo ou só pelo botão), a pessoa responsável e o modo. Comece em Só propor e use Simular antes de ligar. Os tetos de custo e 3 falhas seguidas pausam a ação; Parar tudo para todas na hora",
                "Relatório agendado (na mesma tela, em O que roda › Relatório do órgão): a ação monta o relatório sem IA e sem custo, nos dias e na hora da agenda, e entrega à pessoa responsável por notificação, por e-mail ou pelos dois. A planilha completa fica na conversa \"Relatório agendado\" do Assistente; o e-mail leva só os totais",
                "Wiki do órgão (página do Acervo › Nova página da wiki, para quem cura o acervo): escolha o tema e até 12 documentos; a IA escreve o rascunho e você revê antes de publicar. Cada parágrafo e cada item de lista precisa terminar com a fonte, como [1]; sem isso a publicação é recusada. Fonte restrita deixa a página restrita, e o custo entra no orçamento de IA do órgão. Ver a wiki mostra as páginas publicadas, e o assistente as usa primeiro.",
                "Otimizar as instruções do assistente (Painel Administrativo › Qualidade e governança › Avaliação › Rodadas › Otimizar automaticamente): defina o teto em reais e quantas candidatas testar. Cada candidata segue um caminho (corrigir os erros, enxugar, regras explícitas, combinar as duas melhores) e roda todos os casos. No fim você vê a melhor, o antes e depois caso a caso e o aviso se algum caso piorou. Nada muda no assistente até você aplicar.",
                "Na aba Automações da página do Assistente você vê as ações de que é responsável e roda scripts publicados (com as entradas pedidas). A aba só aparece para quem tem ação, script publicado ou escreve scripts. O Conector de PC se pareia em Perfil › Meus computadores (vale para todos os módulos, não só o Laboratório): instale, autorize as pastas no computador e aprove ali o que vai criar, mover ou renomear arquivos. Mover e renomear têm Desfazer",
                "Apagar uma conversa a manda para a Lixeira (botão no Assistente) por 30 dias: dá para restaurar ou apagar de vez. No menu da conversa, Compartilhar… deixa um colega que também usa o assistente ler a conversa (sem perguntar nem agir), desde que ele veja todas as fontes citadas; ele a encontra em Compartilhadas comigo. Uma pergunta nova sua tira o compartilhamento.",
                "Quem configura define em Memória e retenção por quantos dias as conversas paradas ficam guardadas (30 a 1.825). O super-admin acompanha uso, custo e saúde dos modelos em Administração da plataforma › Laboratório › Operação e baixa ali o resumo para o RIPD.",
                "Cada resposta tem Baixar: Word e PDF com o timbre do órgão, planilha com as tabelas ou Markdown. Peça um gráfico e ele aparece na resposta (Ver os dados mostra a tabela). Fontes de conectores abrem a página em nova aba",
                "Sua memória guarda suas preferências e você vê tudo o que está lá. Para o assistente anotar, escreva \"Lembre que…\". A caixa de busca procura também no texto das conversas",
                "O assistente também age nos módulos quando você pede (atribuir, marcar urgência, redigir minuta, mudar fase, tramitar, preencher campos), se o órgão ligou a ação e marcou você ou sua unidade em Ações do assistente. Escolha o modo em Ações: Perguntar antes mostra um cartão para aprovar; Planejar aprova o plano inteiro; Automático faz sozinho o que o órgão permitiu",
                "O que o assistente faz fica no histórico como \"seu nome (pelo assistente)\". Ações reversíveis têm Desfazer por 24 horas; tramitar, mudar fase e abrir pendência pedem confirmação expressa. Assinar, votar, dar lance e aprovar minuta são sempre seus, na tela",
                "Registros de sigilo restrito ficam fora das consultas do assistente, a menos que quem configura marque Agentes e skills › Ferramentas dos módulos › Ler registros de sigilo restrito",
                "No assistente, escolha o Perfil (quando houver mais de um) e, se quiser, Responder com um pipeline: a resposta sai do último passo. A trilha mostra cada agente e passo",
                "Aba Agente na tela: escolha formato, cor, tamanho, canto, balão de saudação, páginas e, se quiser, imagens do personagem por estado (parado, pensando, erro, pronto). Exige o Assistente e o Agente ligados na aba Módulo",
                "Com o agente ligado, clique no personagem ou use Alt+L. Abra antes um processo, consulta, expediente ou parceria: o selo Contexto mostra o registro, e o assistente usa o que dele está no acervo. Arraste o personagem para qualquer ponto da tela: o painel abre e fecha ali, e o lugar fica gravado para você em qualquer computador (as setas também movem; a seta curva no topo do painel volta ao canto padrão). Arraste o painel pelo topo; o ícone do olho cortado esconde o personagem; para chamar de novo, use o botão do assistente no topo da tela (ícone do robô), que abre o painel e traz o personagem de volta",
                "Aba Fontes internas: crie regras que põem no acervo processos eletrônicos, consultas, expedientes e parcerias (filtros, documentos, sigilo só marcando). Veja a prévia e o custo antes de salvar. Nada é copiado: cada pessoa só vê o que vê no módulo de origem",
                "Painel Administrativo › Inteligência artificial › Provedores e chaves: escolha o provedor, siga os passos, cole a chave e marque a ciência de que os dados vão ao provedor. A chave fica cifrada e só o final aparece. Use Testar conexão",
                "Aba Modelos: busque os modelos no provedor e marque os que o órgão usa, conferindo o preço",
                "Aba Orçamento: defina o valor mensal (obrigatório; sem ele nenhuma IA funciona) e, se quiser, limites por pessoa. Avisos chegam aos 50%, 80% e 100%",
                "Aba Uso: gasto do mês por pessoa, modelo e finalidade, com planilha",
                "Se aparecer que o órgão não foi autorizado ou que o módulo foi pausado, quem resolve é a administração da plataforma",
              ]}
            />
            {/* Função reservada: só aparece se algum órgão da pessoa tem a concessão. */}
            <SeAlgumOrgaoConcedido>
              <FeatureCard
                icon={FlaskConical}
                title="Análise preliminar do assistente"
                items={[
                  "Pedido: no cadastro da consulta (Pedir análise preliminar ao assistente) ou na ficha de uma consulta, expediente ou parceria. Escreva o contexto, as questões (opcional), anexe ali mesmo os documentos (o do próprio registro, provas, questões; até 5) ou marque os já anexados, e escolha a base; a estimativa de custo aparece antes. O aviso chega no sino em geral de 2 a 8 minutos",
                  "Resultado: na ficha, Ver a análise mostra o desenvolvimento realizado (análise por questão, registros semelhantes para marcar Pertinente ou Não pertinente, outros documentos, conferência e pontos para revisar) e, abaixo, a minuta com as fontes [N] ao lado. Gerar nova minuta cria nova versão com a mesma pesquisa",
                  "Levar ao editor cria a minuta nos Documentos do registro. Para aprovar sem alterar, marque Revisei esta minuta. A análise é sempre preliminar: confira as fontes",
                  "Triagem completa (Consultas, quando o órgão liga): anexe os autos e escolha Triagem completa. O assistente lê tudo em partes, cruza as listas de nomes e entrega o enquadramento em destaque (cenário, pedido literal, questões, achados, diligências). O relatório traz, logo após a identificação, a seção 2 (admissibilidade e hipótese de devolução, com os argumentos). Depois escolha o próximo passo: Começar o parecer (ponto a ponto, um item por quesito e por questão da triagem) ou, se a triagem indicar devolução, escolher entre o despacho de devolução e a minuta de parecer como exceção. O despacho sai no modelo em Word do órgão (mesma página, formatação e redação): baixe em Word ou leve aos documentos da consulta; o modelo se troca no Painel, em Análise preliminar, bloco Triagem. Ver o desenvolvimento completo abre o relatório, as notas de leitura e o cruzamento",
                  "Quem configura: Painel Administrativo › Qualidade e governança › Análise preliminar. Siga o diagnóstico, escolha os módulos, quem pede e quem vê, a base, os tetos e o estilo do órgão; use o ensaio com consultas já respondidas para medir a qualidade",
                ]}
              />
            </SeAlgumOrgaoConcedido>
          </div>
        </CardContent>
      </Card>

      {/* Contact */}
      <Card className="shadow-sm border-slate-200 dark:border-slate-700 bg-gradient-to-br from-indigo-50 to-violet-50 dark:from-indigo-950 dark:to-violet-950">
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center">
              <Mail className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">Precisa de mais ajuda?</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                Entre em contato com o suporte para assistência personalizada
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function HelpItem({ number, title, description }) {
  return (
    <div className="flex gap-4">
      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white font-bold shrink-0">
        {number}
      </div>
      <div>
        <h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{description}</p>
      </div>
    </div>
  );
}

function FeatureCard({ icon: Icon, title, items }) {
  return (
    <Card className="shadow-sm border-slate-200 dark:border-slate-700">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Icon className="w-5 h-5" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li key={index} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="text-indigo-600 mt-0.5">•</span>
              {item}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function StatusFlow({ step, status, description }) {
  return (
    <div className="flex items-center gap-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg">
      <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 font-semibold shrink-0">
        {step}
      </div>
      <div className="flex-1">
        <div className="font-semibold text-slate-900 dark:text-white">{status}</div>
        <div className="text-sm text-slate-600 dark:text-slate-300">{description}</div>
      </div>
    </div>
  );
}