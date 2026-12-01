// Fluxo Recursal (Procuradoria de Recursos do MPRS): o rito que o módulo
// Fluxo Recursal usa (src/lib/fluxoRecursal.js e docs/FLUXO_RECURSAL.md).
// Montado a partir da especificação PROCREC v0.9.1 e das planilhas de controle
// da Procuradoria (pesquisa em /mnt/project-files/fluxo-recursal/).
//
// Os dados do caso (número do processo judicial, área, porta de entrada,
// intimação, réu preso, peça, prazos) são campos do tipo de processo: entram
// na autuação, mudam em "Alterar dados" e alimentam o cartão do painel e as
// colunas da planilha. As ações das fases ficam com as decisões.
import { A, montar, quando } from './dsl.js';

const corridos = 'corridos';
const SEC = 'Secretaria';
const PROM = 'Promotores de Justiça';
const ASS = 'Assessoria';
const COORD = 'Coordenação';

/**
 * Colunas do painel do Fluxo Recursal e as fases (pelo nome) que cada uma
 * reúne. Cores do padrão do SIGO; o órgão muda nomes, cores e fases depois.
 */
export const COLUNAS_PADRAO = [
    { nome: 'Entrada e classificação', cor: '#64748B', fases: ['Entrada e classificação'] },
    { nome: 'Triagem', cor: '#D97706', fases: ['Triagem'] },
    { nome: 'Análise e elaboração', cor: '#0284C7', fases: ['Análise e elaboração'] },
    { nome: 'Revisão inicial', cor: '#7C3AED', fases: ['Revisão inicial'] },
    { nome: 'Revisão final', cor: '#33495C', fases: ['Revisão final', 'Revisão do relatório interno'] },
    { nome: 'Protocolo judicial', cor: '#059669', fases: ['Protocolo judicial'] },
    { nome: 'Rotinas de secretaria', cor: '#0891B2', fases: ['Relatório interno: redação', 'Relatório interno: envio', 'Providências da Secretaria', 'Acompanhamento'] },
    { nome: 'Arquivamento', cor: '#15803D', fases: ['Arquivamento'] },
];

export const PORTAS_DE_ENTRADA = [
    'Intimação no eproc (Vice-Presidências)', 'Solicitação de recurso (SGR)', 'Manifestação de interesse institucional (SGR)', 'Diário do STF ou do STJ',
    'Portal eletrônico', 'Processo físico', 'Eproc 1º grau', 'Tribunal Militar', 'Outra',
];
export const ESTADOS_DO_PRAZO = ['Aguardando intimação', 'Prazo estimado', 'Prazo iniciado: conferir', 'Prazo definitivo', 'Encerrado'];

export const TIPOS_DE_PECA = [
    'Recurso especial', 'Recurso extraordinário', 'Recurso especial e extraordinário',
    'Agravo em recurso especial', 'Agravo em recurso extraordinário', 'Agravo interno',
    'Agravo regimental', 'Embargos de declaração', 'Contrarrazões', 'Reclamação',
    'Petição', 'Manifestação em habeas corpus', 'Outra peça',
];

const quem = (atribuicao) => ({ responsavel: 'atribuicao', responsavel_atribuicao: atribuicao });
const so = (atribuicao) => ({ concluir: 'atribuicao', concluir_atribuicao: atribuicao });

export function fluxoRecursal() {
    return montar({
        id: 'fluxo-recursal-mprs', nome: 'Fluxo Recursal (Procuradoria de Recursos)', area: 'ministerio_publico', porte: 'longo', referencia: 'MPRS',
        descricao: 'Caminho de cada processo que chega à Procuradoria de Recursos: entrada e classificação pela Secretaria, triagem pelo Promotor (com prevenção), elaboração da minuta pela Assessoria, revisão inicial pelo Promotor, revisão final pela Procuradora Coordenadora, protocolo no tribunal e regularização no SGR, ou, conforme a triagem, relatório interno ao Procurador solicitante, providências da Secretaria, acompanhamento e arquivamento. Cada devolução volta a quem precisa corrigir e retorna a quem pediu.',
        quando: 'Gestão interna das intimações, solicitações de recurso e manifestações de interesse que chegam à Procuradoria de Recursos, com o processo judicial correndo no eproc, no STJ ou no STF. O SGR continua sendo o sistema oficial.',
        base: 'CPC, arts. 180, 219, 220, 1.003, 1.021, 1.023, 1.035-A e 1.042; CPP, arts. 619, 798 e 798-A; Lei 11.419/2006, art. 5º; Lei 8.038/1990, art. 39; Especificação funcional PROCREC v0.9.1.',
        tipo: {
            polos: ['interessado'], nomes_polos: { interessado: 'Procurador solicitante' },
            rotulos: { assunto: 'Resumo do caso' }, descricao: 'opcional', partes: 'opcional', origem: 'oculto',
            campos: [
                { id: 'processo_judicial', rotulo: 'Processo judicial (número)', tipo: 'texto', obrigatorio: true, secao: 'Entrada' },
                { id: 'porta_entrada', rotulo: 'Porta de entrada', tipo: 'lista', obrigatorio: true, opcoes: PORTAS_DE_ENTRADA },
                { id: 'data_envio', rotulo: 'Data de envio (eproc ou SGR)', tipo: 'data', ajuda: 'Com o número do processo, evita cadastrar duas vezes a mesma remessa.' },
                { id: 'area', rotulo: 'Área', tipo: 'lista', obrigatorio: true, opcoes: ['Cível (CV)', 'Criminal (CR)'] },
                { id: 'posicao', rotulo: 'Posição do MP', tipo: 'lista', opcoes: ['MP', 'Parte', 'Parte interessada', 'Acompanhamento', 'Turmas recursais 1º grau'] },
                { id: 'orgao_julgador', rotulo: 'Órgão julgador', tipo: 'texto' },
                { id: 'num_solicitacao', rotulo: 'Número da solicitação (SGR)', tipo: 'texto' },
                { id: 'solicitante', rotulo: 'Membro solicitante', tipo: 'texto' },
                { id: 'intimacao', rotulo: 'Situação da intimação', tipo: 'lista', obrigatorio: true, opcoes: ['Intimado', 'Aguardando intimação', 'Sem intimação'], secao: 'Situação' },
                { id: 'reu_preso', rotulo: 'Réu preso', tipo: 'sim_nao' },
                { id: 'peca', rotulo: 'Recurso ou peça', tipo: 'lista', opcoes: TIPOS_DE_PECA },
                { id: 'estado_prazo', rotulo: 'Estado do prazo', tipo: 'lista', opcoes: ESTADOS_DO_PRAZO, secao: 'Prazos' },
                { id: 'prazo_fatal', rotulo: 'Prazo fatal (SGR)', tipo: 'data' },
                { id: 'data_revisao', rotulo: 'Data final para revisão', tipo: 'data' },
                { id: 'data_interposicao', rotulo: 'Data final de interposição (SGR)', tipo: 'data' },
            ],
        },
    }, [
        // 1. ENTRADA E CLASSIFICAÇÃO
        {
            nome: 'Entrada e classificação', unidade: SEC, ao_entrar: quem('Servidor da Secretaria'),
            orientacao: 'Cadastre uma única vez, venha de onde vier (eproc, solicitação ou manifestação no SGR, Diário do STF/STJ, portal, processo físico). O SIGO avisa se o número já existe: nesse caso é reingresso e o caso volta ao Promotor que triou antes (prevenção), salvo STF/STJ.',
            acoes: [
                A.fazer('Conferir os dados do caso', { obrigatoria: true, ajuda: 'Número do processo, porta de entrada, área, intimação e réu preso ficam nos dados do processo (botão Alterar dados).' }),
                A.fazer('Designar o Promotor da triagem', { obrigatoria: true, ajuda: 'O SIGO sugere pela regra: prevenção (quem já triou), escala do Diário STF/STJ ou distribuição equilibrada. A Secretaria pode trocar, com justificativa.' }),
                A.fazer('Designar o servidor da entrada no SGR', { obrigatoria: true }),
                A.simNao('Cadastrado no SGR?', { obrigatoria: true }),
                A.fazer('Bilhete no eproc', { ajuda: 'Opcional. O eproc já registra conteúdo, data e usuário.' }),
                A.escolha('Encaminhamento', ['Enviar à triagem', 'Já triado no Diário (STF/STJ)', 'Duplicidade: encerrar'], { obrigatoria: true }),
            ],
            vai: ['Triagem', 'Análise e elaboração', 'Arquivamento'],
            saidas: { 'Triagem': quando('Encaminhamento', 'Enviar à triagem'), 'Análise e elaboração': quando('Encaminhamento', 'Já triado no Diário (STF/STJ)'), 'Arquivamento': quando('Encaminhamento', 'Duplicidade: encerrar') },
        },
        // 2. TRIAGEM
        {
            nome: 'Triagem', unidade: PROM, ao_entrar: quem('Promotor de Justiça'), permissoes: so('Promotor de Justiça'),
            orientacao: 'O Promotor designado decide o que fazer. Solicitações e manifestações de interesse têm prioridade na triagem (só aqui). O residente pode deixar a triagem pronta; o Promotor confirma.',
            acoes: [
                A.escolha('Resultado da triagem', ['Recurso', 'Relatório interno', 'Inviabilidade recursal', 'Só intimação', 'Outras providências', 'Acompanhamento'], { obrigatoria: true, destino: 'informacao' }),
                A.escolha('Tipo de recurso ou peça', TIPOS_DE_PECA, { obrigatoria: true, se: quando('Resultado da triagem', 'Recurso') }),
                A.textoLongo('Fundamentação e orientações à Assessoria', { obrigatoria: true, se: quando('Resultado da triagem', 'Recurso') }),
                A.textoLongo('Fundamento da inviabilidade', { obrigatoria: true, se: quando('Resultado da triagem', 'Relatório interno', 'Inviabilidade recursal') }),
                A.textoLongo('Providência a cumprir', { obrigatoria: true, se: quando('Resultado da triagem', 'Outras providências') }),
                A.escolha('Depois da providência', ['Voltar ao Promotor', 'Encerrar pela Secretaria'], { obrigatoria: true, se: quando('Resultado da triagem', 'Outras providências') }),
                A.textoLongo('O que acompanhar', { obrigatoria: true, se: quando('Resultado da triagem', 'Acompanhamento') }),
                A.simNao('Triagem preparada por residente?', { ajuda: 'Se sim, o Promotor confirma ao concluir.' }),
            ],
            vai: ['Análise e elaboração', 'Relatório interno: redação', 'Providências da Secretaria', 'Acompanhamento', 'Arquivamento'],
            saidas: {
                'Análise e elaboração': quando('Resultado da triagem', 'Recurso'),
                'Relatório interno: redação': quando('Resultado da triagem', 'Relatório interno'),
                'Providências da Secretaria': quando('Resultado da triagem', 'Outras providências'),
                'Acompanhamento': quando('Resultado da triagem', 'Acompanhamento'),
                'Arquivamento': quando('Resultado da triagem', 'Inviabilidade recursal', 'Só intimação'),
            },
        },
        // 3. ANÁLISE E ELABORAÇÃO
        {
            nome: 'Análise e elaboração', unidade: ASS, elaboracao: true, ao_entrar: quem('Assessor'), permissoes: so('Assessor'),
            orientacao: 'O assessor distribuído pelo SGR começa logo, sem esperar a abertura da intimação. A minuta pode ficar no SharePoint (informe o link) ou ser escrita ou enviada no SIGO.',
            acoes: [
                A.orientar('Mantenha os prazos em dia nos dados do processo', 'Estado do prazo, prazo fatal e datas finais ficam nos dados do processo (botão Alterar dados): são eles que ordenam o painel e disparam os alertas.'),
                A.documento('Minuta', 'Minuta de recurso', { forma: 'qualquer' }),
                A.texto('Link da minuta (SharePoint)', { ajuda: 'Use quando a minuta ficar no SharePoint.' }),
                A.simNao('Recurso especial: relevância demonstrada?', { ajuda: 'Lei 15.484/2026 (CPC, art. 1.035-A): REsp contra acórdão publicado desde 03/09/2026.' }),
                A.escolha('Resultado da elaboração', ['Minuta pronta para revisão', 'Sugerir relatório interno'], { obrigatoria: true }),
                A.textoLongo('Justificativa da inviabilidade', { obrigatoria: true, se: quando('Resultado da elaboração', 'Sugerir relatório interno') }),
            ],
            vai: ['Revisão inicial'],
        },
        // 4. REVISÃO INICIAL
        {
            nome: 'Revisão inicial', unidade: PROM, juntada_conjunta: true, ao_entrar: quem('Promotor de Justiça'), permissoes: { ...so('Promotor de Justiça'), aprovar: 'atribuicao', aprovar_atribuicao: 'Promotor de Justiça' },
            orientacao: 'Volta ao Promotor que fez a triagem (prevenção). Fila ordenada só pelo prazo fatal. Não há prazo interno para o Promotor.',
            acoes: [
                A.escolha('Decisão do Promotor', ['Revisão concluída', 'Devolver ao assessor', 'Acatar a sugestão de relatório interno', 'Não acatar: elaborar recurso'], { obrigatoria: true, destino: 'informacao' }),
                A.textoLongo('Orientação ao assessor', { obrigatoria: true, se: quando('Decisão do Promotor', 'Devolver ao assessor', 'Não acatar: elaborar recurso') }),
                A.simNao('Andamento "REVISADO" lançado no SGR?', { obrigatoria: true, se: quando('Decisão do Promotor', 'Revisão concluída') }),
                A.simNao('"Acato a sugestão de elaboração de relatório interno" lançado no SGR?', { obrigatoria: true, se: quando('Decisão do Promotor', 'Acatar a sugestão de relatório interno') }),
            ],
            vai: ['Revisão final', 'Análise e elaboração', 'Relatório interno: redação'],
            saidas: {
                'Revisão final': quando('Decisão do Promotor', 'Revisão concluída'),
                'Análise e elaboração': quando('Decisão do Promotor', 'Devolver ao assessor', 'Não acatar: elaborar recurso'),
                'Relatório interno: redação': quando('Decisão do Promotor', 'Acatar a sugestão de relatório interno'),
            },
        },
        // 5. REVISÃO FINAL
        {
            nome: 'Revisão final', unidade: COORD, juntada_conjunta: true, ao_entrar: quem('Procuradora Coordenadora'), permissoes: { ...so('Procuradora Coordenadora'), aprovar: 'atribuicao', aprovar_atribuicao: 'Procuradora Coordenadora' },
            orientacao: 'A Procuradora libera a versão exata que vai ao tribunal ou devolve a quem precisa corrigir; o caso volta a ela. Nas férias e licenças, a Secretaria registra aqui o trabalho do Procurador substituto legal, que não usa o SIGO.',
            acoes: [
                A.escolha('Quem faz a revisão final', ['Procuradora Coordenadora', 'Procurador substituto legal'], { obrigatoria: true }),
                A.texto('Nome do Procurador substituto legal', { obrigatoria: true, se: quando('Quem faz a revisão final', 'Procurador substituto legal') }),
                A.escolha('Decisão da revisão final', ['Liberar para protocolo', 'Devolver ao assessor', 'Devolver ao Promotor', 'Substituto revisou e protocolou'], { obrigatoria: true, destino: 'informacao' }),
                A.textoLongo('Orientação de correção', { obrigatoria: true, se: quando('Decisão da revisão final', 'Devolver ao assessor', 'Devolver ao Promotor') }),
            ],
            vai: ['Protocolo judicial', 'Análise e elaboração', 'Revisão inicial'],
            saidas: {
                'Protocolo judicial': quando('Decisão da revisão final', 'Liberar para protocolo', 'Substituto revisou e protocolou'),
                'Análise e elaboração': quando('Decisão da revisão final', 'Devolver ao assessor'),
                'Revisão inicial': quando('Decisão da revisão final', 'Devolver ao Promotor'),
            },
        },
        // 6. PROTOCOLO JUDICIAL
        {
            nome: 'Protocolo judicial', unidade: SEC, ao_entrar: quem('Servidor da Secretaria'),
            orientacao: 'Protocole no sistema do tribunal, lance ENTRADA NO JUDICIÁRIO no SGR e troque o anexo pela versão protocolada. Só encerra com as três confirmações. Falhou? Registre a ocorrência e o caso fica aqui, aguardando nova tentativa. Recibo não é exigido.',
            acoes: [
                A.escolha('Tribunal', ['TJRS', 'STJ', 'STF', 'TJM-RS', 'Outro'], { obrigatoria: true }),
                A.simNao('A versão protocolada é a liberada na revisão final?', { obrigatoria: true }),
                A.textoLongo('Ocorrência de falha no protocolo', { ajuda: 'Indisponibilidade, erro de envio ou rejeição. O caso continua aqui.' }),
                A.data('Data do protocolo', { obrigatoria: true, se: quando('A versão protocolada é a liberada na revisão final?', 'sim') }),
                A.simNao('ENTRADA NO JUDICIÁRIO lançada no SGR?', { obrigatoria: true, se: quando('A versão protocolada é a liberada na revisão final?', 'sim') }),
                A.simNao('Anexo do SGR trocado pela versão protocolada?', { obrigatoria: true, se: quando('A versão protocolada é a liberada na revisão final?', 'sim') }),
            ],
            vai: ['Arquivamento', 'Revisão final'],
            saidas: { 'Arquivamento': quando('A versão protocolada é a liberada na revisão final?', 'sim'), 'Revisão final': quando('A versão protocolada é a liberada na revisão final?', 'nao') },
        },
        // 7. ROTINAS DE SECRETARIA (relatório interno, providências, acompanhamento)
        {
            nome: 'Relatório interno: redação', unidade: SEC, ao_entrar: quem('Servidor da Secretaria'),
            orientacao: 'Adapte os fundamentos do assessor ou do Promotor, ou use o modelo padrão. O texto vai no corpo do e-mail do SGR ao Procurador solicitante; não há anexo.',
            acoes: [
                A.textoLongo('Texto do relatório interno', { obrigatoria: true }),
                A.texto('Procurador destinatário', { obrigatoria: true }),
            ],
            vai: ['Revisão do relatório interno'],
        },
        {
            nome: 'Revisão do relatório interno', unidade: COORD, ao_entrar: quem('Procuradora Coordenadora'), permissoes: so('Procuradora Coordenadora'),
            orientacao: 'A Procuradora revisa a comunicação antes do envio.',
            acoes: [
                A.escolha('Decisão sobre o relatório interno', ['Aprovar o envio', 'Devolver à Secretaria'], { obrigatoria: true }),
                A.textoLongo('Ajustes pedidos', { obrigatoria: true, se: quando('Decisão sobre o relatório interno', 'Devolver à Secretaria') }),
            ],
            vai: ['Relatório interno: envio', 'Relatório interno: redação'],
            saidas: { 'Relatório interno: envio': quando('Decisão sobre o relatório interno', 'Aprovar o envio'), 'Relatório interno: redação': quando('Decisão sobre o relatório interno', 'Devolver à Secretaria') },
        },
        {
            nome: 'Relatório interno: envio', unidade: SEC, avanco: 'auto', ao_entrar: quem('Servidor da Secretaria'),
            orientacao: 'Envie pelo SGR. O SIGO guarda o texto integral, o destinatário, quem enviou e quando (o SGR só mostra o último e-mail). Se falhar, o caso fica aqui como pendente de envio.',
            acoes: [
                A.textoLongo('Ocorrência de falha no envio'),
                A.data('Data do envio pelo SGR', { obrigatoria: true }),
            ],
            vai: ['Arquivamento'],
        },
        {
            nome: 'Providências da Secretaria', unidade: SEC, ao_entrar: { responsavel: 'gestor' },
            orientacao: 'O Coordenador da Secretaria escolhe quem cumpre. Ao terminar, o caso volta ao Promotor ou é encerrado, conforme a triagem mandou.',
            acoes: [
                A.fazer('Cumprir a providência', { obrigatoria: true }),
                A.textoLongo('Como foi cumprida'),
                A.escolha('Destino depois da providência', ['Voltar ao Promotor', 'Encerrar pela Secretaria'], { obrigatoria: true, ajuda: 'Vem preenchido com o que o Promotor mandou na triagem.' }),
            ],
            vai: ['Triagem', 'Arquivamento'],
            saidas: { 'Triagem': quando('Destino depois da providência', 'Voltar ao Promotor'), 'Arquivamento': quando('Destino depois da providência', 'Encerrar pela Secretaria') },
        },
        {
            nome: 'Acompanhamento', unidade: SEC, ao_entrar: quem('Servidor da Secretaria'),
            orientacao: 'Processos acompanhados a pedido (antiga aba "Push"). Registre cada verificação; havendo novidade, volta à triagem.',
            acoes: [
                A.textoLongo('Última atualização'),
                A.escolha('Resultado do acompanhamento', ['Nova movimentação: voltar à triagem', 'Encerrar o acompanhamento'], { obrigatoria: true }),
            ],
            vai: ['Triagem', 'Arquivamento'],
            saidas: { 'Triagem': quando('Resultado do acompanhamento', 'Nova movimentação: voltar à triagem'), 'Arquivamento': quando('Resultado do acompanhamento', 'Encerrar o acompanhamento') },
        },
        // 8. ARQUIVAMENTO
        {
            nome: 'Arquivamento', unidade: SEC, final: true, ao_entrar: { arquivar: true },
            orientacao: 'Encerrado com o histórico preservado. Se o processo voltar (reingresso), abre-se um novo ciclo ligado a este.',
            acoes: [A.escolha('Motivo do encerramento', ['Recurso protocolado', 'Relatório interno enviado', 'Só intimação', 'Inviabilidade recursal', 'Providência cumprida', 'Acompanhamento encerrado', 'Duplicidade'], { obrigatoria: true })],
        },
    ]);
}

export const modelos = [fluxoRecursal];
