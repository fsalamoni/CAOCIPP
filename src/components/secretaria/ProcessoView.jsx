import React, { useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ProcessosVinculados from './ProcessosVinculados';
import MinhasAnotacoes from './MinhasAnotacoes';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
    AlertCircle, ArrowLeft, Gavel, BookOpen, CalendarClock, CheckCircle2, ChevronDown, Download, Eye, FilePen, Info, Loader2, MoreHorizontal,
    PenLine, Plus, Send, ShieldCheck, ShieldAlert, Paperclip, Trash2, Undo2, UserPlus, Camera, Archive, Hourglass, History, ListChecks, Printer,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { secConfig, secDocumento, secExportarInterno, secExportarPdf, secProcesso, baixarResposta, prepararEnvio, MAX_ENVIO_MB } from '@/services/secretariaService';
import VisorPdf from './VisorPdf';
import { NativeSelect, STATUS_ROTULO, SeloUrgente, copiarTexto, dataHora, documentoDaUnidade, modelosDaUnidade, rotuloUnidade } from './comum';
import EscolherArquivo from './EscolherArquivo';
import FluxoRito from './FluxoRito';
import { DadosCampos } from './CamposProcesso';
import AjudaTermo, { focoSemAjuda } from './AjudaTermo';
import { camposFaltandoNaFase, faltando, formParaCorrecao, formularioDe, nomePolo, partesParaCorrecao, pedidoDeCorrecao, valoresDe, variaveisDoProcesso } from '@/lib/camposProcesso';
import FormularioAutuacao from './FormularioAutuacao';

/** Formulário do tipo do processo hoje (também de tipo excluído); null se a tela não o conhece. */
const formDoTipo = (estado, p) => {
    const t = [...(estado.tipos || []), ...(estado.tipos_excluidos || [])].find((x) => x.id === p.tipo_id);
    return t ? formularioDe(t) : null;
};
import LeitorAutos from './LeitorAutos';
import EventosAutos from './EventosAutos';
import { CartaoComunicacoes, ExpedirComunicacao, nomeEspecie } from './Comunicacoes';
import ErroQuery from './ErroQuery';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { destinoDaCorrecao, saidasDoProcesso } from '@/lib/secretariaRito';
import { resumoAndamento, textoAvanco } from '@/lib/andamentoFase';
import { notaDoPrazo, prazoAbertoDaAcao } from '@/lib/efeitosFase';
import { atorNoProcesso, podeQuem, podeReserva, resumoPermissoes, textoQuem, textoReserva, unidadeDecide, unidadeExpede } from '@/lib/permissoesFase';
import { RegistroContexto } from './SeletorRegistro';
import { CronogramaDialog, ResumoCronograma } from './Cronograma';
import { QUALIDADES, exigePoderes, faltaNaRepresentacao, qualificacao } from '@/lib/representacao';
import { reais, situacaoDasObrigacoes } from '@/lib/cronograma';
import { ligada, nomeDoCampo } from '@/lib/doProcesso';
import { FORMAS, ROTULO_DESTINO, acaoAtiva, exigeDoDocumento, alternativaCumprida, soOrienta, destinoDaAcao, destinoDaMudanca, faltaNaFase, niveisDaFase, partesDaCondicao, pedidoDaAcao, pendentesDaFase, recomendadosNaFase, respostasDoProcesso, saidaPadrao, saidasComCondicao, situacaoDaFase, sugeridas, textoCondicao } from '@/lib/exigencias';
import { AcaoDaFase, RegistrarAcao } from './AcoesNoProcesso';
import { alvosDaComunicacao, comunicacoesDaAcao, situacaoDaResposta } from '@/lib/comunicacaoRito';
import { audienciasFuturas, nomeAudiencia, textoDaAudiencia } from '@/lib/audiencias';
import { br, juntarNomes, quandoSessao, veSessoes } from '@/lib/sessoes';
import { membrosDoJulgamento, nomeOrgao, unidadeComOrgao } from '@/lib/orgaos';
import RedacaoDocumento, { VisualizadorPdf } from './RedacaoDocumento';
import CapaProcesso from './CapaProcesso';
import JuntadaConjunta from './JuntadaConjunta';
import DetalharDocumentos, { detalheInicial, enviarDetalhados } from './DetalharDocumentos';
import VersoesMinuta from './VersoesMinuta';
import ImpressaoInterna from './ImpressaoInterna';
import { rotuloFinalizar } from '@/lib/juntadaConjunta';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SalaAudiencia from './SalaAudiencia';
import DisputaPrecos from './DisputaPrecos';
import { audienciasParaSala } from '@/lib/audienciaSala';
import { useMarcarContextoTela } from '@/lib/contextoTela';

const MAX_MB = MAX_ENVIO_MB;
const folhas = (d) => (d.folha_inicial ? (d.folha_final > d.folha_inicial ? `fls. ${d.folha_inicial}–${d.folha_final}` : `fl. ${d.folha_inicial}`) : null);
const diasDesde = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null);
const emCampo = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;

export default function ProcessoView({ orgId, procId, estado, onVoltar, rotuloVoltar = 'Processos' }) {
    const qc = useQueryClient();
    const navigate = useNavigate();
    const { paginas: paginasDoOrgao } = useContext(RegistroContexto);
    // staleTime: os autos buscados junto com a página (ou há segundos) não são relidos ao montar; cada ato invalida.
    const q = useQuery({ queryKey: ['sec-proc', orgId, procId], queryFn: () => secProcesso(orgId, 'obter', { id: procId }), staleTime: 15000 });
    const [acao, setAcao] = useState(null); // {tipo, ...}
    const [ocupado, setOcupado] = useState(false);
    const [salaAud, setSalaAud] = useState(null); // id da audiência aberta na sala (S10)
    const [disputa, setDisputa] = useState(false); // disputa de preços da ação (S11)
    const [linkConvite, setLinkConvite] = useState(null); // {link, emailEnviado}
    const [editor, setEditor] = useState(null); // {docId?, titulo, tipo, conteudo, somenteLeitura, modeloId?}
    const [pdf, setPdf] = useState(null); // {base64, nome, titulo}
    const [novoDoc, setNovoDoc] = useState(false);
    const [detalhar, setDetalhar] = useState(null); // arquivos enviados agora, a detalhar antes de entrar no processo
    const [conjunta, setConjunta] = useState(false); // juntada em conjunto (botão Finalizar da fase)
    const [versoesDe, setVersoesDe] = useState(null); // documento cujas redações anteriores estão abertas
    const [interna, setInterna] = useState(false); // impressão interna (o que fica fora dos autos)
    const [leitura, setLeitura] = useState(null); // id do documento aberto no leitor contínuo
    const [confirmar, setConfirmar] = useState(null); // {titulo, texto, rotulo, fn}: ato que não se desfaz
    const [vista, setVista] = useState(null); // capa | andamento | autos | eventos (null = padrão do perfil)
    const [cronograma, setCronograma] = useState(null); // cronograma de obrigações a registrar: {idx?, titulo, version}
    const [registrar, setRegistrar] = useState(null); // ação da fase que pede um dado: {idx, acao, r, fase}
    const pendenciasRef = useRef(null);
    const eventosRef = useRef(null);

    const p = q.data?.processo;
    useMarcarContextoTela('pe', p ? procId : null, p ? `Processo eletrônico ${p.numero || ''}`.trim() : '');
    const posse = q.data?.posse;
    const julgador = q.data?.leitura_julgador === true;
    const arquivado = p?.status === 'arquivado';
    const podeMexer = !!posse && !arquivado;
    // Fluxo Recursal com documentos e minutas desligados pelo órgão: sem redigir nem enviar (o servidor também recusa).
    const podeRedigir = podeMexer && p?.documentos_desligados !== true;
    const algoAberto = !!(acao || editor || pdf || novoDoc || leitura || linkConvite || detalhar);

    // Atalhos: N novo documento, T tramitar, J ir às pendências. Só com nada aberto e fora de campos.
    useEffect(() => {
        const aoTeclar = (e) => {
            if (algoAberto || emCampo(e) || e.ctrlKey || e.metaKey || e.altKey) return;
            const k = e.key.toLowerCase();
            if (k === 'n' && podeRedigir) { e.preventDefault(); setNovoDoc(true); }
            if (k === 't' && podeMexer) { e.preventDefault(); setAcao({ tipo: 'tramitar' }); }
            if (k === 'j') {
                e.preventDefault();
                setVista('andamento');
                setTimeout(() => pendenciasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
            }
        };
        window.addEventListener('keydown', aoTeclar);
        return () => window.removeEventListener('keydown', aoTeclar);
    }, [algoAberto, podeMexer]);

    if (q.isLoading) return <div className="py-8 flex gap-2 items-center text-slate-600 dark:text-slate-400"><Loader2 className="w-4 h-4 animate-spin" /> Carregando processo…</div>;
    if (q.error?.message?.includes('Portal das partes')) {
        // Membro que é parte neste processo: aqui ele não é o órgão.
        return (
            <div role="alert" className="py-8 max-w-xl space-y-3">
                <p className="font-medium">Você é parte neste processo.</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">Neste processo você não atua pelo órgão: acompanhe-o e manifeste-se pelo Portal das partes, como qualquer outra parte. As ferramentas da equipe ficam fechadas para você aqui.</p>
                <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm"><Link to={`${createPageUrl('Portal')}?p=${procId}`}>Abrir no Portal das partes</Link></Button>
                    <Button variant="ghost" size="sm" onClick={onVoltar}>Voltar</Button>
                </div>
            </div>
        );
    }
    if (q.error) return <ErroQuery q={q}><Button variant="ghost" size="sm" onClick={onVoltar}>Voltar</Button></ErroQuery>;

    const { movimentos, documentos, cadeiaQuebradaEm, hoje, informacoes = [] } = q.data;
    const unidadeAtual = estado.unidades.find((u) => u.id === p.unidade_atual);
    // Papéis da unidade (escolha dela ou o padrão do tipo): quem decide e quem expede.
    const noGabinete = unidadeDecide(unidadeAtual);
    const naSecretaria = unidadeExpede(unidadeAtual);
    const nomeUnidade = (id) => unidadeComOrgao(estado, id, id);
    const atualizar = () => {
        qc.invalidateQueries({ queryKey: ['sec-proc', orgId, procId] });
        qc.invalidateQueries({ queryKey: ['sec-processos', orgId] });
    };
    const executar = async (fn, okMsg) => {
        setOcupado(true);
        try {
            const r = await fn();
            // A fase pode seguir sozinha ao cumprir o último item obrigatório (ação ou documento): o servidor diz para onde foi.
            if (r?.avancou) toast.success(textoAvanco(r.avancou));
            else if (okMsg) toast.success(okMsg);
            setAcao(null);
            atualizar();
            return true;
        } catch (e) {
            toast.error(e?.message || 'Não foi possível concluir');
            if (e?.code === 'functions/aborted') atualizar();
            return false;
        } finally {
            setOcupado(false);
        }
    };
    const mov = (action, extra, msg) => executar(() => secProcesso(orgId, action, { id: procId, version: p.version, ...extra }), msg);
    const doc = (action, extra, msg) => executar(() => secDocumento(orgId, procId, action, extra), msg);
    const convidar = (parte_idx, email, extra = {}) => executar(async () => {
        const r = await secProcesso(orgId, 'convidarParte', { id: procId, version: p.version, parte_idx, email, ...extra });
        setLinkConvite(r);
    }, 'Convite gerado');
    const membrosDaUnidade = estado.membros.filter((m) => unidadeAtual?.membros_uids.includes(m.uid));

    const exportar = () => executar(async () => {
        const r = await secExportarPdf(orgId, procId);
        baixarResposta(r);
    }, 'PDF gerado');

    /** Arquivo original como foi enviado. */
    const baixarOriginal = (d) => executar(async () => {
        const r = await secDocumento(orgId, procId, 'baixar', { docId: d.id });
        baixarResposta(r, r.nomeArquivo, r.mime);
    });

    /** Peça dos autos como está no processo: PDF com folhas e carimbo. */
    const verNosAutos = (d) => executar(async () => {
        const r = await secDocumento(orgId, procId, 'pdf', { docId: d.id });
        setPdf({ ...r, titulo: `Doc. nº ${d.ordem} · ${d.titulo}` });
    });

    /** Redação anterior de um documento, só para ler (e gerar o PDF com a marca "versão anterior"). */
    const lerVersao = (d, v) => executar(async () => {
        const r = await secDocumento(orgId, procId, 'baixar', { docId: d.id, versaoId: v.id });
        // Versão que era um arquivo enviado (antes de abrir no editor): baixa o original, intacto.
        if (r.origem === 'upload') { baixarResposta(r, r.nomeArquivo); return; }
        setVersoesDe(null);
        setEditor({ docId: d.id, versaoId: v.id, titulo: `${r.titulo} (redação anterior, de ${v.autor_nome || 'autor não identificado'})`, tipo: r.tipo, conteudo: r.conteudo, somenteLeitura: true });
    });

    /**
     * Abre a minuta no editor. A enviada como arquivo (Word, LibreOffice, PDF…)
     * vem convertida; só ao salvar ela passa a ser do editor, com o original em Versões.
     * A assinada abre para leitura, com "Revisar" (retira as assinaturas ao salvar).
     */
    const abrirMinuta = (d) => executar(async () => {
        const controle = d.status === 'controle';
        const assinada = (d.assinaturas || []).length > 0;
        const revisavel = !controle && podeMexer && d.unidade_origem === p.unidade_atual;
        const arquivo = d.origem !== 'editor';
        const r = await secDocumento(orgId, procId, arquivo ? 'paraEditor' : 'baixar', { docId: d.id });
        setEditor({
            docId: d.id, titulo: r.titulo, tipo: d.tipo, conteudo: r.conteudo, somenteLeitura: controle || assinada,
            podeRevisar: assinada && revisavel,
            assinantes: (d.assinaturas || []).filter((a) => a.uid !== estado.uid).map((a) => a.nome),
            ...(arquivo ? { nomeArquivo: r.nomeArquivo || d.nome_arquivo, avisos: r.avisos || [] } : {}),
        });
    });

    const agora = new Date();
    const fixos = {
        numero: p.numero, assunto: p.assunto, tipo_processo: p.tipo_nome || '', unidade: nomeUnidade(p.unidade_atual), fase: p.fase_nome,
        partes: p.partes.filter((x) => !x.retirada).map((x) => `${x.nome} (${nomePolo(p.nomes_polos, x.polo)})`).join('; '), orgao: estado.orgao || '',
        usuario: estado.membros.find((m) => m.uid === estado.uid)?.nome || '',
        data: agora.toLocaleDateString('pt-BR'), data_extenso: agora.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
    };
    // Fixos primeiro: o servidor corta por ordem e o fixo ganha de campo com a mesma chave.
    const valoresCampos = { ...fixos, ...Object.fromEntries(Object.entries(variaveisDoProcesso(p, informacoes)).filter(([k]) => !(k in fixos))) };

    // Arquivo escolhido no "Novo documento": abre na hora o detalhe (tipo, do que se trata, data, juntar ou guardar, assinatura).
    const detalharArquivo = (file) => {
        if (!file) return;
        if (file.size > MAX_MB * 1024 * 1024) { toast.error(`Arquivo acima de ${MAX_MB} MB`); return; }
        setNovoDoc(false);
        // Fase de elaboração: entra como minuta, sem escolha de juntar, guardar ou assinar.
        setDetalhar([{ ...detalheInicial(file, tipoPadrao), ...(faseAtual?.elaboracao === true ? { destino: 'minuta' } : {}) }]);
    };
    const registrarDetalhados = (itens) => executar(async () => {
        const aviso = toast.loading('Enviando…');
        const r = await enviarDetalhados(orgId, procId, itens, {
            version: p.version, onProgresso: (d, x) => toast.loading(`Enviando ${d.file.name}: ${Math.round(x * 100)}%`, { id: aviso }),
        }).finally(() => toast.dismiss(aviso));
        // Falhou no meio: os anteriores ficam; o diálogo volta só com os que faltam.
        if (r.falhou) { setDetalhar([r.falhou, ...itens.slice(r.feitos.length + 1)]); throw new Error(`${r.feitos.length ? `${r.feitos.length} registrado(s); ` : ''}"${r.falhou.titulo}" não entrou: ${r.erro}`); }
        setDetalhar(null);
        return r.ultimo;
    }, itens.every((d) => d.destino === 'minuta') ? 'Arquivo enviado como minuta' : 'Documento registrado no processo').then((ok) => { if (!ok) atualizar(); });

    const enviarArquivo = async (file) => {
        if (!file) return;
        if (file.size > MAX_MB * 1024 * 1024) { toast.error(`Arquivo acima de ${MAX_MB} MB`); return; }
        setNovoDoc(false);
        await executar(async () => {
            const aviso = toast.loading(`Enviando ${file.name}…`);
            try {
                const envio = await prepararEnvio(file, { onProgresso: (x) => toast.loading(`Enviando ${file.name}: ${Math.round(x * 100)}%`, { id: aviso }) });
                toast.loading(`Guardando ${file.name} nos autos eletrônicos…`, { id: aviso });
                await secDocumento(orgId, procId, 'upload', { titulo: file.name.replace(/\.[^.]+$/, ''), tipo: 'Documento', ...envio });
            } finally { toast.dismiss(aviso); }
        }, 'Arquivo enviado como minuta');
    };

    const tipoPadrao = documentoDaUnidade(estado, p.unidade_atual).tipos_documento?.[0] || 'Despacho';
    const modelos = modelosDaUnidade(estado, p.unidade_atual);
    /** Abre o editor (ou cria a minuta do Word/PDF) a partir de um modelo. */
    const usarModelo = (m) => {
        setNovoDoc(false);
        if (m.formato === 'original') {
            executar(async () => {
                const r = await secConfig(orgId, 'baixarModelo', { id: m.id, valores: valoresCampos });
                await secDocumento(orgId, procId, 'upload', { titulo: m.nome, tipo: m.tipo_documento || 'Documento', nomeArquivo: r.nome, mime: r.mime, base64: r.base64, modelo_id: m.id });
            }, /\.pdf$/i.test(m.arquivo_nome) ? 'Minuta criada com o PDF do modelo' : 'Minuta criada com o Word do modelo, campos preenchidos');
            return;
        }
        setEditor({ titulo: m.nome, tipo: m.tipo_documento || tipoPadrao, conteudo: null, modeloId: m.id });
    };
    const redigirEmBranco = (tipo = tipoPadrao, titulo = '') => { setNovoDoc(false); setEditor({ titulo, tipo, conteudo: null }); };

    const minutas = documentos.filter((d) => d.status === 'minuta');
    // Minuta redigida por outra pessoa: quem tem o processo aprova (junta) ou devolve para correção.
    const deOutro = (d) => !!d.autor_uid && d.autor_uid !== estado.uid;
    const emCorrecao = minutas.filter((d) => d.correcao);
    const autos = documentos.filter((d) => d.status === 'juntado');
    // Documentos de controle: guardados no processo, fora dos autos e da impressão.
    const controles = documentos.filter((d) => d.status === 'controle');
    const iAtual = p.fases.findIndex((f) => f.id === p.fase_atual);
    const faseAtual = p.fases[iAtual];
    // Saídas agora: o caminho do rito, as fases de espera a que esta leva e, em espera, a fase de onde o processo veio.
    const { caminho: proximas, esperas, volta } = saidasDoProcesso(p);
    // O rito pode dizer em que unidade a fase corre: sugere remeter para lá.
    const unidadeDaFase = faseAtual?.unidade_id && faseAtual.unidade_id !== p.unidade_atual
        ? estado.unidades.find((u) => u.id === faseAtual.unidade_id && u.ativa) : null;
    const modelosDaFase = (faseAtual?.modelos || []).map((id) => (estado.modelos || []).find((m) => m.id === id)).filter(Boolean);
    const feitas = new Set(p.acoes_feitas?.[p.fase_atual] || []);
    // O que as condições do rito leem: as respostas desta rodada da fase, as dadas em outras fases e os dados do processo.
    const respostas = respostasDoProcesso(p);
    // Documentos que o rito exige na fase (dela ou de uma ação que vale agora) e o que já foi juntado.
    const exigencias = situacaoDaFase(faseAtual, p.exigencias_cumpridas, respostas);
    const saidas = faseAtual ? saidasComCondicao(p.fases, faseAtual, respostas).filter((s) => proximas.includes(s.fase)) : [];
    // Indicada pela resposta ou, sem regra que indique outra, a saída padrão do rito.
    const indicadas = saidas.filter((s) => s.indicada || s.padrao);
    const senao = faseAtual ? saidaPadrao(p.fases, faseAtual) : '';
    // Ação reservada pelo rito: ao responsável designado, a quem gere a unidade ou a quem tem certa atribuição (a administração sempre pode).
    const ator = atorNoProcesso(estado, p);
    // A fase pode reservar a aprovação da minuta (juntar aos autos ou devolver para correção) a quem decide.
    const pmAprovar = faseAtual?.permissoes;
    const semAprovar = pmAprovar?.aprovar && !podeQuem(pmAprovar.aprovar, pmAprovar.aprovar_atribuicao, ator)
        ? `Pelo rito, nesta fase só ${textoQuem(pmAprovar.aprovar, pmAprovar.aprovar_atribuicao)} aprova a minuta: junta aos autos ou devolve para correção.` : null;
    const podeCumprir = (r) => podeQuem(r?.quem, r?.atribuicao, ator);
    const reservasDaFase = resumoPermissoes(faseAtual?.permissoes);
    const docsDaFase = exigencias.filter((e) => e.acao_idx === undefined);
    // Dados que o tipo de processo exige para sair desta fase e ainda faltam.
    const camposFalta = camposFaltandoNaFase(p, formDoTipo(estado, p));
    const itemExigencia = (e) => (
        <ItemExigencia e={e} podeMexer={podeRedigir} ocupado={ocupado} comMinuta={minutas.some((d) => d.id === e.cumprida?.documento_id)} modelo={(estado.modelos || []).find((m) => m.id === e.modelo_id)}
            onModelo={usarModelo} onNovo={() => setNovoDoc(true)} />
    );
    const pendenciasAbertas = p.pendencias.filter((x) => x.status === 'aberta');
    const niveis = niveisDaFase(faseAtual);
    // Assumir: quem está lotado na unidade que tem o processo, enquanto ele não tem responsável.
    const podeAssumir = podeMexer && !p.responsavel_uid && p.status === 'em_tramitacao' && (estado.minhasUnidades || []).includes(p.unidade_atual);
    // Informação registrada nesta rodada da fase, por ação (a última de cada uma).
    const infoDaAcao = (i) => [...informacoes].reverse().find((x) => x.fase_id === p.fase_atual && x.acao_idx === i);
    // "Vem do processo": cumprida pelo dado que o processo já tem, ou como fazer para que se cumpra sozinha.
    const autoDaFase = p.acoes_auto?.[p.fase_atual] || {};
    const notaDoProcesso = (i, r) => {
        if (!ligada(r)) return '';
        if (feitas.has(i)) return String(i) in autoDaFase ? 'Cumprida sozinha: o dado já consta do processo.' : '';
        const ids = r.do_processo ? [r.do_processo] : Object.values(r.do_processo_campos || {});
        const nomes = ids.map((id) => nomeDoCampo(estado.tipos, id)).filter(Boolean);
        const soMarca = pedidoDaAcao(r) === 'confirmar';
        return nomes.length ? `${soMarca ? 'Dispensada' : 'Vem do processo'}: preenchido ${nomes.map((n) => `"${n}"`).join(', ')} nos dados, ela ${soMarca ? 'deixa de ser precisa e sai da lista' : 'se cumpre sozinha'}.` : '';
    };
    const temControlePendente = exigencias.some((e) => e.destino && !e.cumprida);

    // Botão único da fase: o que o rito espera agora.
    let principal = null;
    // Nome que o rito deu ao botão de concluir a fase (ex.: "Enviar ao relator").
    const rotuloConcluir = faseAtual?.rotulo_concluir;
    if (podeMexer) {
        if (unidadeDaFase) {
            principal = { rotulo: `Enviar para ${unidadeDaFase.nome}`, icone: Send, acao: () => setAcao({ tipo: 'tramitar', destino: unidadeDaFase.id }) };
        } else if (p.fase_suspensa) {
            principal = noGabinete
                ? { rotulo: 'Apreciar a pendência', icone: AlertCircle, acao: () => setAcao({ tipo: 'resolver', pendencia: pendenciasAbertas.find((x) => x.interrompe) || pendenciasAbertas[0] }) }
                : null;
        } else if (faseAtual?.espera) {
            // Fim da espera: volta para a fase de origem, na unidade em que o processo estava.
            const un = volta && p.espera?.unidade !== p.unidade_atual ? estado.unidades.find((u) => u.id === p.espera?.unidade && u.ativa) : null;
            principal = !volta
                ? { rotulo: 'Encerrar a espera: escolher a fase…', icone: CheckCircle2, acao: () => setAcao({ tipo: 'fase' }) }
                : un
                    ? { rotulo: `Encerrar a espera e devolver para ${un.nome}`, icone: Send, acao: () => setAcao({ tipo: 'tramitar', destino: un.id, fase_id: volta.id }) }
                    : { rotulo: `Encerrar a espera e voltar para ${volta.nome}`, icone: CheckCircle2, acao: () => setAcao({ tipo: 'fase', fase_id: volta.id }) };
        } else if (faseAtual?.segue_ao_assumir && podeAssumir && proximas.length === 1 && (!proximas[0].unidade_id || proximas[0].unidade_id === p.unidade_atual)) {
            // Fase que só espera um responsável: o que se faz nela é assumir, e o processo segue sozinho.
            principal = { rotulo: `Assumir e seguir para ${proximas[0].nome}`, icone: UserPlus, acao: () => mov('atribuir', { responsavel_uid: estado.uid }, 'Você assumiu o processo') };
        } else if (proximas.length === 1) {
            const f = proximas[0];
            const un = f.unidade_id && f.unidade_id !== p.unidade_atual ? estado.unidades.find((u) => u.id === f.unidade_id && u.ativa) : null;
            principal = un
                ? { rotulo: rotuloConcluir || `Concluir e enviar para ${un.nome}`, icone: Send, acao: () => setAcao({ tipo: 'tramitar', destino: un.id, fase_id: f.id }) }
                : { rotulo: rotuloConcluir || `Concluir e seguir para ${f.nome}`, icone: CheckCircle2, acao: () => setAcao({ tipo: 'fase', fase_id: f.id }) };
        } else if (proximas.length > 1 && indicadas.length === 1) {
            // A resposta registrada indica uma das saídas: o botão já leva a ela (o diálogo deixa trocar).
            const f = indicadas[0].fase;
            const un = f.unidade_id && f.unidade_id !== p.unidade_atual ? estado.unidades.find((u) => u.id === f.unidade_id && u.ativa) : null;
            principal = un
                ? { rotulo: rotuloConcluir || `Concluir e enviar para ${un.nome}`, icone: Send, acao: () => setAcao({ tipo: 'tramitar', destino: un.id, fase_id: f.id }) }
                : { rotulo: rotuloConcluir || `Concluir e seguir para ${f.nome}`, icone: CheckCircle2, acao: () => setAcao({ tipo: 'fase', fase_id: f.id }) };
        } else if (proximas.length > 1) {
            principal = { rotulo: rotuloConcluir ? `${rotuloConcluir}…` : 'Seguir para a próxima fase…', icone: CheckCircle2, acao: () => setAcao({ tipo: 'fase' }) };
        } else if (noGabinete && pendenciasAbertas.length) {
            principal = { rotulo: 'Apreciar a pendência', icone: AlertCircle, acao: () => setAcao({ tipo: 'resolver', pendencia: pendenciasAbertas[0] }) };
        } else {
            principal = { rotulo: 'Fase final: arquivar', icone: CheckCircle2, acao: () => setAcao({ tipo: 'situacao', status: 'arquivado' }) };
        }
    }

    /**
     * Juntada em conjunto: um documento por vez, na ordem escolhida (cada juntada é um ato nos autos, validado
     * pelo servidor). Se um falhar, os anteriores já estão juntados e a tela mostra onde parou.
     */
    const juntarEmConjunto = async (plano, { visivel, depois }) => {
        const juntados = plano.filter((x) => x.acao === 'juntar').length;
        let seguiu = false;
        const ok = await executar(async () => {
            let version = p.version;
            let feitos = 0;
            let r;
            for (const passo of plano) {
                // Fase que segue sozinha: só o último pedido deixa o servidor concluir a fase.
                const aguardar = feitos < plano.length - 1;
                try {
                    r = passo.acao === 'juntar'
                        ? await secDocumento(orgId, procId, 'juntar', { docId: passo.docId, version, pendencia: 'nao', visivel_partes: visivel, assinar: passo.assinar, aguardar })
                        : await secDocumento(orgId, procId, 'guardar', { docId: passo.docId, version, aguardar });
                    version = r.version;
                    feitos += 1;
                } catch (e) {
                    atualizar();
                    throw new Error(`${feitos ? `${feitos} de ${plano.length} concluído(s). ` : ''}Parou em "${passo.titulo}": ${e?.message || 'não foi possível concluir'}`);
                }
            }
            seguiu = !!r?.avancou;
            return r;
        }, `${juntados} ${juntados === 1 ? 'documento juntado' : 'documentos juntados'} aos autos`);
        if (!ok) return;
        setConjunta(false);
        if (depois && principal && !seguiu) {
            // Com o processo já atualizado: o que faltava na fase pode ter sido cumprido pela juntada.
            await qc.refetchQueries({ queryKey: ['sec-proc', orgId, procId] });
            principal.acao();
        }
    };
    const finalizaComDocumentos = faseAtual?.juntada_conjunta === true;
    // Fase de elaboração: quem está nela só prepara minutas; assinar e juntar ficam com quem revisa.
    const elaboracao = faseAtual?.elaboracao === true;

    // Fase interrompida por pendência, fora do gabinete: não há botão da fase. Em vez do vazio,
    // um aviso que diz por quê e leva à pendência.
    const aguardaDecisor = podeMexer && !principal && p.fase_suspensa && p.status === 'em_tramitacao';
    const verPendencia = () => pendenciasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const ultimoDoc = autos[autos.length - 1];
    const diasTramitando = diasDesde(p.autuado_em);
    // Quem tem o processo abre no Andamento (onde age); os demais, na Capa.
    const vistaAtual = vista || (podeMexer ? 'andamento' : 'capa');
    const noAndamento = vistaAtual === 'andamento';

    return (
        <div className="space-y-4 pb-20 sm:pb-0">
            {noAndamento && (principal || podeMexer) && (
                <div className="sm:hidden fixed bottom-0 inset-x-0 z-20 flex gap-2 border-t bg-white/95 dark:bg-slate-950/95 backdrop-blur p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
                    {principal && <Button className="flex-1 gap-2" disabled={ocupado} onClick={principal.acao}><principal.icone className="w-4 h-4" aria-hidden /> <span className="truncate">{principal.rotulo}</span></Button>}
                    {aguardaDecisor && <Button variant="outline" className="flex-1 gap-2 border-amber-300 text-amber-900 dark:border-amber-700 dark:text-amber-100" onClick={verPendencia}><AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> <span className="truncate">Fase interrompida: ver a pendência</span></Button>}
                    {podeRedigir && <Button variant="outline" size="icon" disabled={ocupado} onClick={() => setNovoDoc(true)} aria-label="Novo documento"><Plus className="w-4 h-4" aria-hidden /></Button>}
                </div>
            )}
            <div className="sm:hidden sticky top-16 z-10 -mx-6 !-mt-6 px-6 h-12 flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-950/95 backdrop-blur">
                <Button variant="ghost" size="sm" className="gap-1 -ml-2 h-11 shrink-0" onClick={onVoltar}><ArrowLeft className="w-4 h-4" aria-hidden /> {rotuloVoltar}</Button>
                <span className="font-mono text-sm text-indigo-700 dark:text-indigo-300 truncate">{p.numero}</span>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                    <Button variant="ghost" size="sm" className="hidden sm:inline-flex gap-1 -ml-2" onClick={onVoltar}><ArrowLeft className="w-4 h-4" aria-hidden /> {rotuloVoltar}</Button>
                    <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white break-words"><span className="hidden sm:inline"><span className="font-mono">{p.numero}</span> · </span>{p.assunto}</h2>
                    <div className="flex flex-wrap gap-2 text-sm">
                        <Badge>{p.fase_nome}</Badge>
                        <Badge variant="secondary">{STATUS_ROTULO[p.status]}</Badge>
                        <Badge variant="outline">Com: {nomeUnidade(p.unidade_atual)}</Badge>
                        {p.responsavel_uid && <Badge variant="outline">Responsável: {estado.membros.find((m) => m.uid === p.responsavel_uid)?.nome || '—'}</Badge>}
                        {p.urgente && <SeloUrgente motivo={p.urgencia?.motivo} />}
                        {p.sigilo === 'restrito' && <Badge variant="outline">Restrito</Badge>}
                        {cadeiaQuebradaEm === null
                            ? <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><ShieldCheck className="w-4 h-4" /> Integridade conferida</span>
                            : <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400"><ShieldAlert className="w-4 h-4" /> Cadeia quebrada no movimento {cadeiaQuebradaEm}</span>}
                    </div>
                    {noGabinete && noAndamento && (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            {p.partes.filter((x) => !x.retirada).map((x) => `${x.nome} (${nomePolo(p.nomes_polos, x.polo)})`).join(' · ') || 'Sem partes'}{p.tipo_nome ? ` · ${p.tipo_nome}` : ''}
                            {diasTramitando != null && ` · ${diasTramitando} dia${diasTramitando === 1 ? '' : 's'} em tramitação`}
                            {ultimoDoc && ` · último documento: nº ${ultimoDoc.ordem}, ${ultimoDoc.titulo}`}
                        </p>
                    )}
                    {audienciasParaSala(p.audiencias, hoje).map((a) => (
                        <p key={`sala-${a.id}`} className="text-sm rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/60 dark:bg-indigo-950/40 px-3 py-1.5">
                            <b>{nomeAudiencia(a.especie, a.especie_nome)} {a.data === hoje ? 'de hoje' : `de ${br(a.data)}, ainda sem termo`}:</b> {textoDaAudiencia(a)}.{' '}
                            <button type="button" className="text-indigo-700 dark:text-indigo-300 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                onClick={() => setSalaAud(a.id)}>Sala da audiência</button>
                        </p>
                    ))}
                    {audienciasFuturas(p.audiencias, hoje).filter((a) => a.data > hoje).slice(0, 1).map((a) => (
                        <p key={a.id} className="text-sm rounded-md border border-indigo-200 dark:border-indigo-800 px-3 py-1.5">
                            <b>Próxima {nomeAudiencia(a.especie, a.especie_nome).toLowerCase()}:</b> {textoDaAudiencia(a)}.
                        </p>
                    ))}
                    {p.sessao && (
                        <p className="text-sm rounded-md border border-indigo-200 dark:border-indigo-800 px-3 py-1.5">
                            <b>{p.sessao.inclusao === 'mesa' ? 'Em mesa' : p.sessao.inclusao === 'extrapauta' ? 'Em extrapauta' : 'Pautado'} para julgamento:</b> {p.sessao.titulo}{p.sessao.colegiado ? ` do ${p.sessao.colegiado}` : ''}, {quandoSessao(p.sessao)}.{' '}
                            {veSessoes(estado, hoje, p.sessao.orgao_id) && <button type="button" className="text-indigo-700 dark:text-indigo-300 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                onClick={() => navigate(`/ProcessoEletronico?org=${orgId}&aba=sessoes&sessao=${p.sessao.id}`)}>Ver a pauta</button>}
                        </p>
                    )}
                    {p.vista && (
                        <p className="text-sm rounded-md border border-violet-200 dark:border-violet-800 text-violet-950 dark:text-violet-100 px-3 py-1.5">
                            <b>Julgamento suspenso por vista:</b> {juntarNomes(p.vista.nomes)}, desde {br(p.vista.desde)}, {p.vista.prazo < hoje ? `com o prazo vencido em ${br(p.vista.prazo)}` : `até ${br(p.vista.prazo)}`}{p.vista.sessao ? ` (${p.vista.sessao}${p.vista.colegiado ? ` do ${p.vista.colegiado}` : ''})` : ''}.{' '}
                            {veSessoes(estado, hoje, p.vista.orgao_id) && <button type="button" className="text-indigo-700 dark:text-indigo-300 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                onClick={() => navigate(`/ProcessoEletronico?org=${orgId}&aba=sessoes&sessao=${p.vista.sessao_id}`)}>Ver a sessão</button>}
                        </p>
                    )}
                    {!p.sessao && !p.vista && p.julgamento_em_curso && (
                        <p className="text-sm rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5">
                            <b>Julgamento iniciado no colegiado:</b> volta à pauta com {p.julgamento_em_curso.relator_nome ? `o relator ${p.julgamento_em_curso.relator_nome}` : 'o mesmo relator'}{p.julgamento_em_curso.manter_votos ? ' e os votos já dados' : ''}.
                        </p>
                    )}
                    {p.acordao?.pendente && (
                        <p className={`text-sm rounded-md border px-3 py-1.5 ${p.acordao.enviado_em ? 'border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100' : 'border-slate-200 dark:border-slate-700'}`}>
                            <b>{p.acordao.enviado_em ? 'Acórdão para juntar:' : 'Acórdão a redigir:'}</b>{' '}
                            {p.acordao.enviado_em
                                ? `${p.acordao.redator_nome} enviou a minuta assinada (${p.acordao.resultado}, ${p.acordao.sessao}). Confira em Minutas da unidade, na aba Andamento, e junte aos autos; excluir a minuta devolve ao redator.`
                                : `${p.acordao.redator_nome}, até ${br(p.acordao.prazo)}${p.acordao.prazo < hoje ? ' (prazo vencido)' : ''} (${p.acordao.resultado}, ${p.acordao.sessao}${p.acordao.colegiado ? ` do ${p.acordao.colegiado}` : ''}).`}
                        </p>
                    )}
                </div>
            </div>

            {julgador && (
                <div role="status" className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 px-4 py-3 text-sm text-indigo-950 dark:text-indigo-100 flex gap-2">
                    <Eye className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                    {q.data?.leitura_equipe ? (
                        <div className="space-y-2">
                            <p>
                                Você lê estes autos como membro da equipe da disputa de preços, enquanto ela está em curso.
                                Aparecem os documentos juntados; minutas e documentos guardados fora dos autos, não. Cada leitura fica registrada para a unidade que tem o processo.
                            </p>
                            <Button size="sm" className="gap-1" onClick={() => setDisputa(true)}><Gavel className="w-4 h-4" aria-hidden /> Abrir a disputa</Button>
                        </div>
                    ) : (
                        <p>
                            Você lê estes autos como membro do {(p.sessao || p.ultima_sessao)?.colegiado || 'colegiado'}, porque o processo {p.sessao ? `está na pauta da ${p.sessao.titulo}` : 'foi julgado pelo colegiado e ainda está com ele'}.
                            Aparecem os documentos juntados; minutas e documentos guardados fora dos autos, não. Cada leitura fica registrada para a unidade que tem o processo.
                        </p>
                    )}
                </div>
            )}
            <MinhasAnotacoes orgId={orgId} procId={procId} />

            <Tabs value={vistaAtual} onValueChange={setVista}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                {/* No celular, as quatro abas cabem numa linha (rolam para o lado se o número crescer). */}
                <TabsList className="h-auto max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>button]:shrink-0 max-sm:[&>button]:px-2.5">
                    <TabsTrigger value="capa">Capa</TabsTrigger>
                    <TabsTrigger value="andamento">Andamento{p.pendencias_abertas > 0 ? ` (${p.pendencias_abertas})` : ''}</TabsTrigger>
                    <TabsTrigger value="autos">Autos ({autos.length})</TabsTrigger>
                    <TabsTrigger value="eventos">Eventos ({movimentos.filter((m) => m.dados?.oculto !== true).length})</TabsTrigger>
                </TabsList>
                {noAndamento && (
                <div className="flex flex-wrap gap-2 items-start">
                    {principal && (
                        <Button className="gap-2 hidden sm:inline-flex" disabled={ocupado} onClick={principal.acao}><principal.icone className="w-4 h-4" /> {principal.rotulo}</Button>
                    )}
                    {aguardaDecisor && (
                        <Button variant="outline" className="hidden gap-2 border-amber-300 text-amber-900 dark:border-amber-700 dark:text-amber-100 sm:inline-flex" onClick={verPendencia} title="A fase só segue depois que o decisor apreciar a pendência">
                            <AlertCircle className="w-4 h-4" aria-hidden /> Fase interrompida: ver a pendência
                        </Button>
                    )}
                    {podeRedigir && <Button variant="outline" className="gap-2 hidden sm:inline-flex" disabled={ocupado} onClick={() => setNovoDoc(true)} title="Atalho: N"><Plus className="w-4 h-4" /> Novo documento</Button>}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="outline" className="gap-1" aria-label="Mais ações"><MoreHorizontal className="w-4 h-4" /> Mais <ChevronDown className="w-3 h-3" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {posse && (
                                <>
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'tramitar' })}>Enviar para outra unidade <span className="ml-auto text-xs text-slate-400">T</span></DropdownMenuItem>
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'fase' })}>Mudar a fase</DropdownMenuItem>
                                    {noGabinete && <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'devolver' })}>Devolver à secretaria com orientação</DropdownMenuItem>}
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'atribuir' })}>Atribuir a alguém da unidade</DropdownMenuItem>
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'pendencia' })}>Abrir pendência para o decisor</DropdownMenuItem>
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'prazo' })}>Abrir prazo</DropdownMenuItem>
                                    <DropdownMenuItem disabled={!podeMexer || !naSecretaria || p.status !== 'em_tramitacao'} onSelect={() => setAcao({ tipo: 'comunicar' })}>Intimar ou comunicar uma parte</DropdownMenuItem>
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'urgencia' })}>{p.urgente ? 'Retirar a urgência' : 'Marcar como urgente'}</DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => setAcao({ tipo: 'situacao' })}>Alterar a situação</DropdownMenuItem>
                                    <DropdownMenuItem disabled={!podeMexer} onSelect={() => setAcao({ tipo: 'dados' })}>Corrigir dados ou retificar a autuação</DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                </>
                            )}
                            {estado.minhasUnidades.length > 0 && (
                                <DropdownMenuItem onSelect={() => navigate(`/ProcessoEletronico?org=${orgId}&de=pe:${procId}`, { state: { semente: { modulo: 'pe', id: procId, numero: p.numero } } })}>
                                    Novo processo derivado deste
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem disabled={!autos.length} onSelect={() => setLeitura(autos[0]?.id)}>Ler os autos em sequência</DropdownMenuItem>
                            {!julgador && <DropdownMenuItem onSelect={exportar}>Exportar PDF dos autos</DropdownMenuItem>}
                            {!julgador && <DropdownMenuItem onSelect={() => setInterna(true)}>Impressão interna (fora dos autos)</DropdownMenuItem>}
                            {q.data?.pode_excluir && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem className="text-red-700 dark:text-red-400 focus:text-red-700" onSelect={() => setAcao({ tipo: 'excluir' })}>Excluir processo</DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
                )}
            </div>

            <TabsContent value="capa" className="mt-4">
                <CapaProcesso p={p} movimentos={movimentos} informacoes={informacoes} estado={estado} nomeUnidade={nomeUnidade} cadeiaQuebradaEm={cadeiaQuebradaEm}
                    onLer={(id) => setLeitura(id)} onVerEventos={() => setVista('eventos')} />
                {q.data?.leituras?.length > 0 && (
                    <section className="mt-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2" aria-labelledby="leit-titulo">
                        <h3 id="leit-titulo" className="text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2"><Eye className="w-4 h-4" aria-hidden /> Leituras pelos julgadores</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">Quem compõe o colegiado e leu os autos pela pauta. Fica fora dos autos e não aparece para as partes.</p>
                        <ul className="text-sm divide-y divide-slate-100 dark:divide-slate-800">
                            {q.data.leituras.map((l) => (
                                <li key={`${l.em}${l.o_que}`} className="py-1.5 flex flex-wrap gap-x-3">
                                    <span className="text-slate-600 dark:text-slate-400 tabular-nums">{new Date(l.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                                    <span className="font-medium">{l.nome}</span>
                                    <span className="text-slate-700 dark:text-slate-300">{l.o_que}{l.sessao ? ` (${l.sessao})` : ''}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                <ProcessosVinculados className="mt-4" orgId={orgId} titulo="Processos derivados" rotuloCriar="Novo processo derivado"
                    registro={{ modulo: 'pe', id: procId, numero: p.numero }} />
            </TabsContent>

            <TabsContent value="andamento" className="mt-4 space-y-5">
            {!posse && !julgador && <p className="text-sm text-slate-600 dark:text-slate-400">Você consulta este processo. Só a unidade que está com ele pode movimentá-lo.</p>}

            {p.orientacao && (
                <div role="status" className="flex flex-wrap items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950 px-4 py-3 text-sm">
                    <Undo2 className="w-4 h-4 mt-0.5 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden />
                    <div className="flex-1 min-w-[12rem]">
                        <p className="font-medium">Orientação de {p.orientacao.de || 'outra unidade'} ({p.orientacao.por}, {dataHora(p.orientacao.em)})</p>
                        <p className="whitespace-pre-wrap">{p.orientacao.texto}</p>
                    </div>
                    {podeMexer && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => mov('concluirOrientacao', {}, 'Orientação concluída')}>Concluída</Button>}
                </div>
            )}

            {posse && emCorrecao.map((d) => (
                <div key={d.id} role="status" className="flex flex-wrap items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950 px-4 py-3 text-sm">
                    <Undo2 className="w-4 h-4 mt-0.5 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden />
                    <div className="flex-1 min-w-[12rem] max-w-4xl">
                        <p className="font-medium">Minuta devolvida para correção: {d.titulo}</p>
                        <p className="text-xs text-slate-700 dark:text-slate-300">Por {d.correcao.por_nome}, {dataHora(d.correcao.em)}. Só a equipe vê: não vai aos autos.</p>
                        <p className="mt-1 whitespace-pre-wrap">{d.correcao.motivo}</p>
                        <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                            {d.correcao.fica
                                ? 'Corrija a minuta e use Correção feita: quem pediu é avisado e o processo volta para a aprovação.'
                                : `Corrija a minuta e ${principal ? `use "${principal.rotulo}"` : 'envie o processo de novo'}: ela volta para a aprovação com este pedido à vista de quem aprova.`}
                        </p>
                    </div>
                    {(d.origem === 'editor' || podeMexer) && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => abrirMinuta(d)}>Abrir a minuta</Button>}
                </div>
            ))}

            {/* Nesta fase: o que o rito espera, com caixas para marcar e os modelos indicados. */}
            <Card id="pe-nesta-fase" className="scroll-mt-32 border-indigo-200 dark:border-indigo-900 sm:scroll-mt-4">
                <CardHeader className="pb-2">
                    <CardTitle className="text-base flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span>Nesta fase: {p.fase_nome}</span>
                        {volta && <span className="text-sm font-normal text-slate-600 dark:text-slate-400">em espera · volta para {volta.nome}</span>}
                        {!volta && proximas.length > 0 && <span className="text-sm font-normal text-slate-600 dark:text-slate-400">segue para {proximas.map((f) => f.nome).join(' ou ')}</span>}
                        {proximas.length === 0 && <span className="text-sm font-normal text-slate-600 dark:text-slate-400">{faseAtual?.espera ? 'fase de espera' : 'fase final'}</span>}
                        {faseAtual?.prazo_dias > 0 && <span className="text-sm font-normal text-slate-600 dark:text-slate-400">· prazo da fase: {faseAtual.prazo_dias} dias</span>}
                        {faseAtual?.nome_publico && <span className="text-sm font-normal text-slate-600 dark:text-slate-400">· as partes veem "{faseAtual.nome_publico}"</span>}
                    </CardTitle>
                    {(faseAtual?.unidade_id || faseAtual?.agente) && (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            {faseAtual.unidade_id && <>Corre em <b>{nomeUnidade(faseAtual.unidade_id)}</b></>}
                            {faseAtual.unidade_id && faseAtual.agente && ' · '}
                            {faseAtual.agente && <>quem faz: <b>{faseAtual.agente}</b></>}
                        </p>
                    )}
                    {resumoAndamento(faseAtual).length > 0 && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">Pelo rito, esta fase {resumoAndamento(faseAtual, paginasDoOrgao).join('; ')}.</p>
                    )}
                    {reservasDaFase.length > 0 && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">Reservado pelo rito nesta fase: {reservasDaFase.join('; ')}. A administração também pode.</p>
                    )}
                    {podeAssumir && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button size="sm" variant="outline" className="gap-1" disabled={ocupado} onClick={() => mov('atribuir', { responsavel_uid: estado.uid }, 'Você assumiu o processo')}>
                                <UserPlus className="w-4 h-4" aria-hidden /> Assumir
                            </Button>
                            <span className="text-xs text-slate-600 dark:text-slate-300">
                                O processo está sem responsável. Quem assume passa a responder por ele nesta unidade
                                {faseAtual?.segue_ao_assumir && proximas.length === 1 ? <>, e ele segue sozinho para <b>{proximas[0].nome}</b>.</> : '.'}
                            </span>
                        </div>
                    )}
                    {podeMexer && p.status === 'em_tramitacao' && !p.fase_suspensa && esperas.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            {esperas.map((f) => {
                                const un = f.unidade_id && f.unidade_id !== p.unidade_atual ? estado.unidades.find((u) => u.id === f.unidade_id && u.ativa) : null;
                                return (
                                    <Button key={f.id} size="sm" variant="outline" className="gap-1" disabled={ocupado}
                                        onClick={() => setAcao(un ? { tipo: 'tramitar', destino: un.id, fase_id: f.id } : { tipo: 'fase', fase_id: f.id })}>
                                        <Hourglass className="w-4 h-4" aria-hidden /> Aguardar: {f.nome}
                                    </Button>
                                );
                            })}
                            <span className="text-xs text-slate-600 dark:text-slate-300">Esta fase fica como está e é retomada quando o processo voltar.</span>
                        </div>
                    )}
                </CardHeader>
                {/* Em tela larga, o que há a fazer não se estica: a linha fica legível e o botão, perto do texto. O fluxo do rito segue com a largura toda. */}
                <CardContent className="space-y-3 [&>:not(details)]:max-w-5xl">
                    {faseAtual?.orientacao &&<p className="text-sm rounded-md bg-indigo-50 dark:bg-indigo-950 text-indigo-900 dark:text-indigo-100 px-3 py-2">{faseAtual.orientacao}</p>}
                    {faseAtual?.acoes?.length > 0 && (
                        <ul className="space-y-1">
                            {faseAtual.acoes.map((a, i) => {
                                const se = faseAtual.acoes_regras?.[i]?.se;
                                // Ação que não vale neste processo (condição não atendida, ou dispensada pelo dado
                                // que já veio do processo): não aparece. Quem trabalha vê só o que tem a fazer.
                                // Ação de documento condicional já cumprida que deixou de valer (a resposta mudou): só o registro.
                                const inativa = !acaoAtiva(faseAtual, i, respostas);
                                if (inativa && !feitas.has(i)) return null;
                                // Cumprida sozinha com o dado que veio do processo: nada a fazer; vai para o resumo abaixo.
                                if (feitas.has(i) && String(i) in autoDaFase) return null;
                                if (inativa && faseAtual.acoes_regras?.[i]?.documento) {
                                    return (
                                        <li key={i} className="flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
                                            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 opacity-60" aria-hidden />
                                            <span><span>{a}</span> <span className="text-xs">· {se ? `vale só se ${textoCondicao(faseAtual, se, p.fases)} ` : ''}(cumprida antes de a resposta mudar)</span></span>
                                        </li>
                                    );
                                }
                                // Ação que pede documento: cumpre-se com a juntada (ou guardando-o), não aqui.
                                const exig = exigencias.find((e) => e.acao_idx === i);
                                if (exig) return <li key={i}>{itemExigencia({ ...exig, ajuda: faseAtual.acoes_regras?.[i]?.ajuda })}</li>;
                                const r = faseAtual.acoes_regras?.[i] || null;
                                // Só orientação: lembrete da fase, sem caixa de marcar.
                                if (soOrienta(r)) {
                                    return (
                                        <li key={i} className="flex items-start gap-2 text-sm">
                                            <Info className="w-4 h-4 mt-0.5 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden />
                                            <span>{a}{r.ajuda && <span className="block text-xs text-slate-600 dark:text-slate-400">{r.ajuda}</span>}</span>
                                        </li>
                                    );
                                }
                                const desfazer = () => setConfirmar({
                                    titulo: 'Desfazer a ação?',
                                    texto: `"${a}" volta a ficar pendente${pedidoDaAcao(r) !== 'confirmar' ? ' e a informação registrada sai das informações do processo' : ''}. ${
                                        destinoDaAcao(r) === 'consolidar' && p.consolidacao?.itens?.some((x) => x.fase_id === p.fase_atual && x.acao_idx === i)
                                            ? 'O item sai da certidão conjunta, que ainda não foi emitida.'
                                            : `O desfazimento fica registrado${['autos', 'consolidar'].includes(destinoDaAcao(r)) ? ' nos autos, em certidão' : ' nos eventos'}.`}${
                                        ligada(r) ? ' Desfeita à mão, ela não se cumpre mais sozinha nesta passagem pela fase, mesmo com o dado no processo.' : ''}`,
                                    rotulo: 'Desfazer',
                                    fn: () => mov('marcarAcao', { acao_idx: i, feita: false }, 'Ação desfeita'),
                                });
                                // Comunicar as partes pela ação: quem ela alcança e quem falta (na rodada da fase).
                                const alvos = r?.pede === 'comunicacao' ? alvosDaComunicacao(r.comunicacao, p.partes) : [];
                                const comunicadas = new Set(comunicacoesDaAcao(p.comunicacoes, faseAtual.id, i).map((c) => c.parte_idx));
                                const faltam = alvos.filter((x) => !comunicadas.has(x));
                                return (
                                    <li key={i}>
                                        <AcaoDaFase acao={a} r={r} feita={feitas.has(i)} info={infoDaAcao(i)} podeMexer={podeMexer && podeCumprir(r) && (r?.pede !== 'comunicacao' || (naSecretaria && p.status === 'em_tramitacao'))} reservada={podeMexer && !podeCumprir(r)} ocupado={ocupado}
                                            partes={p.partes || []} comunicacao={r?.pede === 'comunicacao' ? { alvos, faltam } : null}
                                            espera={r?.pede === 'resposta' ? situacaoDaResposta(faseAtual, i, p.comunicacoes, hoje) : null}
                                            onExpedir={() => setAcao({ tipo: 'comunicar', daAcao: { idx: i, nome: a, cfg: r.comunicacao, alvos, faltam } })}
                                            nota={alternativaCumprida(faseAtual, i, feitas, respostas) ? 'Dispensada: a alternativa a esta ação já foi cumprida.' : notaDoProcesso(i, r) || notaDoPrazo(prazoAbertoDaAcao(p.prazos, faseAtual.id, i), hoje)}
                                            onMarcar={(feita) => mov('marcarAcao', { acao_idx: i, feita })}
                                            certame={r?.pede === 'disputa' && p.certame?.fase_id === faseAtual.id && p.certame?.acao_idx === i ? p.certame : null}
                                            onAbrirDerivado={estado.minhasUnidades.length > 0 ? () => navigate(`/ProcessoEletronico?org=${orgId}&de=pe:${procId}`, { state: { semente: { modulo: 'pe', id: procId, numero: p.numero, tipo_nome: r?.derivado?.tipo || '' } } }) : undefined}
                                            cronograma={r?.pede === 'quitacao' ? situacaoDasObrigacoes(p.prazos, hoje) : null}
                                            onRegistrar={() => (r?.pede === 'disputa' ? setDisputa(true) : r?.pede === 'cronograma' ? setCronograma({ idx: i, titulo: a, version: p.version }) : setRegistrar({ idx: i, acao: a, r, fase: p.fase_nome, version: p.version, orgId, procId,
                                                proclamado: r?.pede === 'julgamento' ? p.sessao?.proclamado || null : null,
                                                membros: r?.pede === 'julgamento' ? membrosDoJulgamento(estado, p.unidade_atual, new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })) : [] }))}
                                            onDesfazer={desfazer} />
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {(() => {
                        // As que dependem de uma resposta desta fase podem aparecer depois: diz quantas, sem listar.
                        const n = (faseAtual?.acoes || []).filter((a, i) => a?.trim() && !feitas.has(i) && !acaoAtiva(faseAtual, i, respostas)
                            && partesDaCondicao(faseAtual.acoes_regras?.[i]?.se).some((x) => x.fase === undefined && x.dado === undefined)).length;
                        return n > 0 && <p className="text-xs text-slate-600 dark:text-slate-400">{n === 1 ? 'Mais 1 ação pode aparecer' : `Mais ${n} ações podem aparecer`} conforme as respostas desta fase.</p>;
                    })()}
                    {(() => {
                        const auto = (faseAtual?.acoes || []).map((a, i) => [a, i]).filter(([a, i]) => a?.trim() && feitas.has(i) && String(i) in autoDaFase);
                        return auto.length > 0 && (
                            <details className="text-xs text-slate-600 dark:text-slate-400">
                                <summary className="cursor-pointer">{auto.length === 1 ? '1 ação já resolvida' : `${auto.length} ações já resolvidas`} pelos dados do processo</summary>
                                <ul className="mt-1 space-y-0.5 pl-4 list-disc">
                                    {auto.map(([a, i]) => { const info = infoDaAcao(i); return <li key={i}>{a}{info && !info.oculta && ['string', 'number'].includes(typeof info.valor) ? `: ${info.valor}` : ''}</li>; })}
                                </ul>
                            </details>
                        );
                    })()}
                    {p.consolidacao?.itens?.length > 0 && (
                        // Certidão conjunta: os atos esperam numa só certidão; quem tem o processo pode emiti-la antes.
                        <div className="flex flex-wrap items-center gap-2 rounded-md border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-sm">
                            <span className="flex-1 min-w-[12rem]">
                                {p.consolidacao.itens.length} {p.consolidacao.itens.length > 1 ? 'atos aguardam' : 'ato aguarda'} a certidão conjunta <AjudaTermo id="certidao_conjunta" />.
                                <span className="block text-xs text-slate-600 dark:text-slate-400">Ela vai aos autos sozinha quando o processo sair da fase (ou do grupo de fases) ou for arquivado.</span>
                            </span>
                            {podeMexer && (
                                <Button size="sm" variant="outline" disabled={ocupado} onClick={() => mov('emitirCertidao', {}, 'Certidão emitida nos autos')}>Emitir certidão agora</Button>
                            )}
                        </div>
                    )}
                    {docsDaFase.length > 0 && (
                        <div>
                            <p className="text-sm font-medium">Documentos desta fase</p>
                            <ul className="space-y-1 mt-1">{docsDaFase.map((e) => <li key={e.chave}>{itemExigencia(e)}</li>)}</ul>
                        </div>
                    )}
                    {camposFalta.length > 0 && (
                        <div>
                            <p className="text-sm font-medium">Dados exigidos para sair desta fase</p>
                            <ul className="space-y-1 mt-1">
                                {camposFalta.map((c) => (
                                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950 px-3 py-2 text-sm">
                                        <span>Falta preencher <b>{c.rotulo}</b></span>
                                        {podeMexer && <Button size="sm" variant="outline" className="min-h-[2.25rem]" disabled={ocupado} onClick={() => setAcao({ tipo: 'dados', foco: c.id })}>Preencher</Button>}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {(niveis.fase !== 'autos' || niveis.remessas !== 'autos') && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            {/* Mudança de fase: vale o mais reservado das duas; "sem evento" só se as duas pedem. */}
                            Pelo rito, {proximas.length ? `a mudança para ${proximas.map((x) => `${x.nome} fica ${ROTULO_DESTINO[destinoDaMudanca(p.fases, faseAtual, x)]}`).join('; para ')}, e ` : ''}
                            as remessas entre unidades durante esta fase, {ROTULO_DESTINO[niveis.remessas]}. Documento juntado continua nos autos.
                        </p>
                    )}
                    {modelosDaFase.length > 0 && podeRedigir && (
                        <div className="flex flex-wrap gap-2">
                            {modelosDaFase.map((m) => (
                                <Button key={m.id} size="sm" variant="outline" className="gap-1" disabled={ocupado} onClick={() => usarModelo(m)}><FilePen className="w-4 h-4" /> Redigir {m.nome}</Button>
                            ))}
                        </div>
                    )}
                    {saidas.some((s) => s.condicao || faseAtual?.condicoes?.[s.fase.id] || s.fase.id === senao) && (
                        <ul className="text-sm text-slate-600 dark:text-slate-300 space-y-0.5">
                            {saidas.filter((s) => s.condicao || faseAtual.condicoes?.[s.fase.id] || s.fase.id === senao).map((s) => (
                                <li key={s.fase.id}>
                                    {s.condicao || faseAtual.condicoes?.[s.fase.id]
                                        ? <>Se {[s.condicao ? textoCondicao(faseAtual, s.condicao, p.fases) : null, faseAtual.condicoes?.[s.fase.id]].filter(Boolean).join('; ')}: segue para <b>{s.fase.nome}</b></>
                                        : <>Se nenhuma regra indicar outra saída: segue para <b>{s.fase.nome}</b></>}
                                    {s.indicada && <span className="ml-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">(indicada pela resposta)</span>}
                                    {s.padrao && <span className="ml-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">(indicada: saída padrão do rito)</span>}
                                </li>
                            ))}
                        </ul>
                    )}
                    {!faseAtual?.acoes?.length && !modelosDaFase.length && !faseAtual?.orientacao && !exigencias.length && !camposFalta.length && (
                        <p className="text-sm text-slate-600 dark:text-slate-400">O rito não detalha esta fase. {podeMexer ? 'Use Novo documento para redigir e o botão acima para seguir.' : ''}</p>
                    )}
                    <details className="group text-sm">
                        <summary className="inline-flex cursor-pointer items-center gap-1 rounded text-indigo-700 dark:text-indigo-300 list-none hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 [&::-webkit-details-marker]:hidden"><ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" aria-hidden /><span className="group-open:hidden">Ver o fluxo do rito</span><span className="hidden group-open:inline">Ocultar o fluxo</span></summary>
                        <FluxoRito acoes fases={p.fases} atual={p.fase_atual} unidades={estado.unidades} className="mt-2" />
                    </details>
                </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
                <div className="min-w-0 lg:col-span-3 space-y-5">
                    {posse && (
                        <Card>
                            <CardHeader className="pb-2 flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                                <CardTitle className="text-base" title="Minuta é rascunho: só vira documento definitivo, com número e folha, quando é aprovada e juntada aos autos">{!elaboracao && minutas.some(deOutro) ? 'Minutas para aprovar' : 'Minutas da unidade'}</CardTitle>
                                <div className="flex flex-wrap gap-2">
                                    {!elaboracao && (finalizaComDocumentos ? minutas.length >= 1 : minutas.length >= 2) && (
                                        <Button size="sm" variant={finalizaComDocumentos ? 'default' : 'outline'} className="gap-1" disabled={!podeMexer || ocupado || !!semAprovar} onClick={() => setConjunta(true)}
                                            title={semAprovar || 'Escolher, ordenar, assinar e juntar os documentos de uma vez'}>
                                            <ListChecks className="w-4 h-4" /> {finalizaComDocumentos ? rotuloFinalizar(faseAtual) : 'Juntar em conjunto'}
                                        </Button>
                                    )}
                                    {p.documentos_desligados !== true && <Button size="sm" variant="outline" className="gap-1" disabled={!podeRedigir || ocupado} onClick={() => setNovoDoc(true)}><Plus className="w-4 h-4" /> Novo documento</Button>}
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-2">
                                {finalizaComDocumentos && minutas.length === 0 && podeMexer && (
                                    <p className="text-sm text-slate-700 dark:text-slate-300">Esta fase termina com o botão {rotuloFinalizar(faseAtual)}: redija ou anexe os documentos; depois escolha quais entram nos autos e em que ordem.</p>
                                )}
                                {elaboracao && (
                                    <p className="text-sm text-slate-700 dark:text-slate-300">Fase de elaboração: redija ou anexe a minuta e os anexos. Eles entram como minuta e seguem com o processo para quem aprova; assinar e juntar aos autos fica com essa pessoa.</p>
                                )}
                                {!elaboracao && podeMexer && semAprovar && minutas.length > 0 && (
                                    <p role="note" className="text-sm rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950 px-3 py-2">{semAprovar} Você pode ler, editar e anexar; aprovar fica com essa pessoa.</p>
                                )}
                                {!elaboracao && podeMexer && !semAprovar && minutas.some(deOutro) && (
                                    <p className="text-sm text-slate-700 dark:text-slate-300">Leia cada minuta e decida: <b>Aprovar e juntar</b> torna a minuta um documento definitivo dos autos (você pode editar antes; a redação original fica em Versões); <b>Devolver para correção</b> manda de volta a quem redigiu, com o que precisa mudar. Anexo que não deve entrar nos autos pode ficar como está ou ser guardado fora dos autos.</p>
                                )}
                                {minutas.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">Minutas ficam visíveis só para a sua unidade até a juntada, salvo as que seguem com o processo numa remessa.</p>}
                                {minutas.map((d) => {
                                    const assinei = d.assinaturas.some((a) => a.uid === estado.uid);
                                    const pedidoAMim = (d.assinaturas_pedidas || []).some((x) => x.uid === estado.uid) && !assinei;
                                    const pedidos = (d.assinaturas_pedidas || []).filter((x) => !d.assinaturas.some((a) => a.uid === x.uid));
                                    return (
                                        <div key={d.id} className={`flex flex-wrap items-center gap-2 py-2 border-b last:border-0 border-slate-100 dark:border-slate-800 ${pedidoAMim ? 'bg-amber-50 dark:bg-amber-950/40 -mx-2 px-2 rounded' : ''}`}>
                                            <Paperclip className="w-4 h-4 shrink-0 text-slate-400" aria-hidden />
                                            <div className="min-w-0 flex-[1_1_calc(100%-1.5rem)]">
                                                <p className="font-medium [overflow-wrap:anywhere]">{d.titulo}<Badge variant="outline" className="ml-2 align-middle border-amber-400 text-amber-900 dark:border-amber-600 dark:text-amber-200">Minuta</Badge>{d.correcao && <Badge className="ml-2 align-middle bg-amber-600 hover:bg-amber-600">Em correção</Badge>}{pedidoAMim && <Badge className="ml-2 bg-amber-500 hover:bg-amber-500">Pediram sua assinatura</Badge>}</p>
                                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                                    {d.tipo} · {d.origem === 'editor' ? 'redigido' : d.nome_arquivo} · {d.autor_nome}{d.assinaturas.length ? ` · assinado por ${d.assinaturas.map((a) => a.nome).join(', ')}` : ''}
                                                    {pedidos.length ? ` · aguarda assinatura de ${pedidos.map((x) => x.nome).join(', ')}` : ''}
                                                    {d.unidade_origem !== p.unidade_atual && ` · redigida em ${nomeUnidade(d.unidade_origem)}`}
                                                </p>
                                                {!d.correcao && d.correcao_anterior && (
                                                    <p className="mt-1 text-xs text-slate-700 dark:text-slate-300"><b>Voltou depois da correção</b>{d.correcao_anterior.reenviada_em ? ` (${d.correcao_anterior.reenviada_por}, ${dataHora(d.correcao_anterior.reenviada_em)})` : ''}. O que {d.correcao_anterior.por_nome} tinha pedido: <span className="whitespace-pre-wrap">{d.correcao_anterior.motivo}</span></p>
                                                )}
                                            </div>
                                            {d.origem === 'editor' || (podeMexer && d.unidade_origem === p.unidade_atual)
                                                ? <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => abrirMinuta(d)} title={d.origem === 'editor' ? undefined : 'Abrir o arquivo no editor da plataforma para revisar; o original fica guardado em Versões'}>
                                                    {d.assinaturas.length ? 'Ler' : d.origem === 'editor' ? 'Editar' : 'Abrir no editor'}
                                                </Button>
                                                : null}
                                            {d.origem !== 'editor' && <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => baixarOriginal(d)} aria-label={`Baixar o arquivo ${d.nome_arquivo || d.titulo}`} title="Baixar o arquivo original"><Download className="w-4 h-4" /></Button>}
                                            {d.versoes > 0 && <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => setVersoesDe(d)} title="Redações anteriores, de antes da revisão (só a equipe vê)"><History className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Versões</span><span className="sr-only sm:hidden">Versões de {d.titulo}</span> ({d.versoes})</Button>}
                                            {!elaboracao && <Button size="sm" variant="outline" className="gap-1" disabled={assinei || ocupado || !podeMexer} onClick={() => doc('assinar', { docId: d.id }, 'Documento assinado')}><PenLine className="w-4 h-4" /> {assinei ? 'Assinado' : 'Assinar'}</Button>}
                                            {!elaboracao && membrosDaUnidade.length > 1 && <Button size="sm" variant="ghost" className="gap-1" disabled={ocupado || !podeMexer} onClick={() => setAcao({ tipo: 'pedirAssinatura', documento: d })} title="Pedir a assinatura de alguém da unidade"><UserPlus className="w-4 h-4" /> <span className="hidden sm:inline">Pedir assinatura</span></Button>}
                                            {d.correcao?.fica && podeMexer && <Button size="sm" className="gap-1" disabled={ocupado} onClick={() => doc('corrigida', { docId: d.id }, 'Minuta devolvida para a aprovação')} title="Avisa quem pediu a correção e devolve o processo a essa pessoa"><CheckCircle2 className="w-4 h-4" /> Correção feita</Button>}
                                            {!elaboracao && deOutro(d) && <Button size="sm" variant="outline" className="gap-1" disabled={ocupado || !podeMexer || !!semAprovar} onClick={() => setAcao({ tipo: 'devolverMinuta', documento: d })} title={semAprovar || 'Devolver a quem redigiu, dizendo o que corrigir ou complementar'}><Undo2 className="w-4 h-4" /> Devolver para correção</Button>}
                                            {!elaboracao && <Button size="sm" disabled={ocupado || !podeMexer || (!!semAprovar && !d.peticao)} onClick={() => setAcao({ tipo: 'juntar', documento: d, assinei, aprovar: deOutro(d) })} title={semAprovar && !d.peticao ? semAprovar : deOutro(d) ? 'Aprovar a minuta: ela vira documento definitivo dos autos, com numeração e data; não pode ser desfeito' : 'Incluir nos autos, com numeração e data; não pode ser desfeito'}>{deOutro(d) ? 'Aprovar e juntar' : 'Juntar'}</Button>}
                                            {!elaboracao && <Button size="sm" variant={temControlePendente ? 'outline' : 'ghost'} className="gap-1" disabled={ocupado || !podeMexer} onClick={() => setAcao({ tipo: 'guardar', documento: d })} title="Guardar no processo como documento de controle: fica com a equipe, fora dos autos e da impressão; não pode ser desfeito"><Archive className="w-4 h-4" /> <span className={temControlePendente ? '' : 'hidden sm:inline'}>Guardar fora dos autos</span></Button>}
                                            {/* Quem recebeu a minuta com o processo não apaga o trabalho da outra unidade. */}
                                            {(d.unidade_origem === p.unidade_atual || !posse) && <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setConfirmar({ titulo: 'Excluir a minuta?', texto: `"${d.titulo}" será apagada de vez. Minuta não fica nos autos, então não há como recuperar.`, rotulo: 'Excluir minuta', fn: () => doc('excluirMinuta', { docId: d.id }, 'Minuta excluída') })} aria-label={`Excluir a minuta ${d.titulo}`}><Trash2 className="w-4 h-4" /></Button>}
                                        </div>
                                    );
                                })}
                            </CardContent>
                        </Card>
                    )}

                    <Card ref={pendenciasRef} className={`scroll-mt-32 sm:scroll-mt-0 ${noGabinete && pendenciasAbertas.length ? 'border-amber-300 dark:border-amber-700' : ''}`}>
                        <CardHeader className="pb-2 flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                            <CardTitle className="text-base">{noGabinete ? 'Para decidir' : 'Pendências e prazos'}</CardTitle>
                            {posse && (
                                <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant="outline" className="gap-1" disabled={!podeMexer || ocupado} onClick={() => setAcao({ tipo: 'pendencia' })}><AlertCircle className="w-4 h-4" /> Pendência</Button>
                                    <Button size="sm" variant="outline" className="gap-1" disabled={!podeMexer || ocupado} onClick={() => setAcao({ tipo: 'prazo' })}><CalendarClock className="w-4 h-4" /> Prazo</Button>
                                    <Button size="sm" variant="outline" className="gap-1" disabled={!podeMexer || ocupado} onClick={() => setCronograma({ titulo: 'Cronograma de obrigações' })}><ListChecks className="w-4 h-4" /> Cronograma</Button>
                                </div>
                            )}
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            <ResumoCronograma prazos={p.prazos} hoje={hoje} />
                            {p.fase_suspensa && <p className="text-amber-700 dark:text-amber-400 font-medium">Fase interrompida até o decisor apreciar a pendência.</p>}
                            {pendenciasAbertas.map((x) => {
                                const dias = diasDesde(x.aberta_em);
                                const docDaPend = x.documento_id ? autos.find((d) => d.id === x.documento_id) : null;
                                return (
                                    <div key={x.id} className="flex flex-wrap items-center gap-2 py-2 border-b last:border-0 border-slate-100 dark:border-slate-800">
                                        <AlertCircle className="w-4 h-4 text-amber-600" />
                                        <div className="flex-1 min-w-[10rem]">
                                            <p>{x.descricao}</p>
                                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                                Aberta {dias === 0 ? 'hoje' : `há ${dias} dia${dias === 1 ? '' : 's'}`} por {x.aberta_por}{x.interrompe ? ' · interrompe a fase' : ''}
                                                {docDaPend && <> · <button type="button" className="underline" onClick={() => setLeitura(docDaPend.id)}>ver doc. nº {docDaPend.ordem}</button></>}
                                            </p>
                                        </div>
                                        {posse && noGabinete && <Button size="sm" disabled={ocupado || arquivado} onClick={() => setAcao({ tipo: 'resolver', pendencia: x })}>Apreciar</Button>}
                                    </div>
                                );
                            })}
                            {(() => {
                              const linha = (x) => {
                                const vencido = hoje > x.vence_em;
                                return (
                                    <div key={x.id} className="flex flex-wrap items-center gap-2 py-2 border-b last:border-0 border-slate-100 dark:border-slate-800">
                                        <CalendarClock className={`w-4 h-4 ${vencido ? 'text-red-600' : 'text-indigo-600'}`} />
                                        <div className="flex-1 min-w-[10rem]">
                                            <p>{x.descricao}{x.destinatario ? ` · ${x.destinatario}` : ''}</p>
                                            <p className={`text-xs ${vencido ? 'text-red-700 dark:text-red-400 font-medium' : 'text-slate-600 dark:text-slate-400'}`}>
                                                {x.obrigacao ? `Obrigação${x.valor ? ` de ${reais(x.valor)}` : ''}` : `${x.dias} dias ${x.contagem === 'uteis' ? 'úteis' : 'corridos'}`} · {vencido ? 'venceu' : 'vence'} em {x.vence_em.split('-').reverse().join('/')}
                                                {x.ajustes?.length ? ` · ${x.ajustes.map((a) => `${a.tipo === 'prorrogacao' ? 'prorrogado' : 'devolvido'} por ${a.dias}`).join(', ')}` : ''}
                                            </p>
                                        </div>
                                        {posse && <Button size="sm" variant="outline" disabled={ocupado || arquivado} onClick={() => setAcao({ tipo: 'ajustarPrazo', prazo: x, modo: vencido ? 'devolverPrazo' : 'prorrogarPrazo' })}>{vencido ? 'Devolver' : 'Prorrogar'}</Button>}
                                        {posse && <Button size="sm" variant="outline" disabled={ocupado || arquivado} onClick={() => setAcao({ tipo: 'encerrarPrazo', prazo: x })}>{x.obrigacao ? 'Cumprida' : 'Encerrar'}</Button>}
                                    </div>
                                );
                              };
                              const abertos = p.prazos.filter((x) => x.status === 'aberto');
                              const obrig = abertos.filter((x) => x.obrigacao).sort((a, b) => a.vence_em.localeCompare(b.vence_em));
                              return (
                                <>
                                    {abertos.filter((x) => !x.obrigacao).map(linha)}
                                    {obrig.slice(0, 4).map(linha)}
                                    {obrig.length > 4 && (
                                        <details>
                                            <summary className="cursor-pointer py-2 text-slate-600 dark:text-slate-300">Ver as demais {obrig.length - 4} obrigações do cronograma</summary>
                                            {obrig.slice(4).map(linha)}
                                        </details>
                                    )}
                                </>
                              );
                            })()}
                            {pendenciasAbertas.length === 0 && !p.prazos.some((x) => x.status === 'aberto') && <p className="text-slate-600 dark:text-slate-400">Nenhuma pendência ou prazo aberto.</p>}
                            {noGabinete && p.pendencias.some((x) => x.status === 'resolvida') && (
                                <details className="pt-1">
                                    <summary className="cursor-pointer text-slate-600 dark:text-slate-400">Decisões anteriores ({p.pendencias.filter((x) => x.status === 'resolvida').length})</summary>
                                    <ul className="mt-1 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                                        {p.pendencias.filter((x) => x.status === 'resolvida').map((x) => <li key={x.id}><b>{dataHora(x.resolvida_em)}</b> · {x.descricao}: {x.resolucao}</li>)}
                                    </ul>
                                </details>
                            )}
                        </CardContent>
                    </Card>

                </div>

                <div className="min-w-0 lg:col-span-2 space-y-5">
                    <CartaoComunicacoes p={p} posse={posse} podeMexer={podeMexer && p.status === 'em_tramitacao'} naSecretaria={naSecretaria} ocupado={ocupado}
                        onNova={() => setAcao({ tipo: 'comunicar' })} onSemEfeito={(c) => setAcao({ tipo: 'semEfeito', comunicacao: c })} />

                    {posse && (
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">Partes no portal</CardTitle>
                                <p className="text-sm text-slate-600 dark:text-slate-400">Convide as partes e os representantes para acompanharem e peticionarem pelo portal.</p>
                            </CardHeader>
                            <CardContent className="text-sm">
                                {p.partes.length === 0 && <p className="text-slate-600 dark:text-slate-400">Nenhuma parte cadastrada. Inclua partes em Mais › Corrigir dados ou retificar a autuação, se o tipo permitir.</p>}
                                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {p.partes.map((x, i) => (x.retirada ? (
                                        <li key={i} className="py-2 flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
                                            <span className="flex-1 min-w-[10rem] line-through">{x.nome} ({nomePolo(p.nomes_polos, x.polo)})</span>
                                            <Badge variant="outline">Retirada{x.retirada.em ? ` em ${new Date(x.retirada.em).toLocaleDateString('pt-BR')}` : ''}</Badge>
                                        </li>
                                    ) : (
                                        <li key={i} className="py-2 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="flex-1 min-w-[10rem]">{x.nome} ({nomePolo(p.nomes_polos, x.polo)}){x.email ? ` · ${x.email}` : ''}</span>
                                                {x.portal === 'ativo' && <Badge variant="secondary">Acompanha pelo portal</Badge>}
                                                {x.portal === 'convidado' && <Badge variant="outline">Convite pendente</Badge>}
                                            </div>
                                            <div className="flex flex-wrap gap-1">
                                                {x.portal !== 'ativo' && <Button size="sm" variant="outline" disabled={!podeMexer || ocupado} onClick={() => setAcao({ tipo: 'convidar', idx: i, parte: x })}>{x.portal ? 'Novo convite' : 'Convidar'}</Button>}
                                                {x.portal && <Button size="sm" variant="ghost" disabled={!podeMexer || ocupado} onClick={() => setConfirmar({ titulo: 'Revogar o acesso ao portal?', texto: `${x.nome} deixa de ver o processo e de peticionar pelo portal. A revogação fica registrada nos autos. Você pode convidar de novo depois.`, rotulo: 'Revogar acesso', fn: () => mov('revogarParte', { parte_idx: i }, 'Acesso revogado') })}>Revogar</Button>}
                                                <Button size="sm" variant="ghost" className="gap-1" disabled={!podeMexer || ocupado} title={`Advogado, procurador ou preposto que fala por ${x.nome}`} onClick={() => setAcao({ tipo: 'convidar', idx: i, parte: x, novoRep: true })}><UserPlus className="w-4 h-4" /> Representante</Button>
                                            </div>
                                            {(x.representantes || []).length > 0 && (
                                                <ul className="pl-4 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
                                                    {x.representantes.map((r, k) => (
                                                        <li key={k} className="flex flex-wrap items-center gap-2 text-xs">
                                                            <span className="flex-1 min-w-[10rem]">{r.nome}, {qualificacao(r) || 'representante'}{r.email ? ` · ${r.email}` : ''}</span>
                                                            {r.portal === 'ativo' && <Badge variant="secondary">Acompanha pelo portal</Badge>}
                                                            {r.portal === 'convidado' && <Badge variant="outline">Convite pendente</Badge>}
                                                            {r.portal !== 'ativo' && <Button size="sm" variant="outline" disabled={!podeMexer || ocupado} onClick={() => setAcao({ tipo: 'convidar', idx: i, parte: x, representante: r, representante_idx: k })}>{r.portal ? 'Novo convite' : 'Convidar'}</Button>}
                                                            <Button size="sm" variant="ghost" disabled={!podeMexer || ocupado} onClick={() => setConfirmar({ titulo: 'Retirar o representante?', texto: `${r.nome} deixa de constar como representante de ${x.nome}${r.portal ? ' e perde o acesso ao portal' : ''}. O ato fica registrado.`, rotulo: r.portal ? 'Revogar e retirar' : 'Retirar', fn: () => mov('revogarParte', { parte_idx: i, representante_idx: k }, r.portal ? 'Acesso revogado' : 'Representante retirado') })}>{r.portal ? 'Revogar' : 'Retirar'}</Button>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </li>
                                    )))}
                                </ul>
                            </CardContent>
                        </Card>
                    )}
                    {posse && <p className="hidden sm:block text-xs text-slate-600 dark:text-slate-400">Atalhos: <kbd>N</kbd> novo documento · <kbd>T</kbd> enviar para outra unidade · <kbd>J</kbd> ir às pendências</p>}
                </div>
            </div>
            </TabsContent>

            <TabsContent value="autos" className="mt-4">
                <Card>
                    <CardHeader className="pb-2 flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                        <div className="flex items-center gap-1"><CardTitle className="text-base">Autos ({autos.length} documento{autos.length === 1 ? '' : 's'})</CardTitle><AjudaTermo id="autos" /></div>
                        <div className="flex flex-wrap gap-2">
                            {autos.length > 0 && <Button size="sm" variant="outline" className="gap-1" onClick={() => setLeitura(autos[0].id)}><BookOpen className="w-4 h-4" /> Ler em sequência</Button>}
                            <Button size="sm" variant="outline" className="gap-1" disabled={ocupado} onClick={exportar}><Download className="w-4 h-4" /> PDF dos autos</Button>
                            <Button size="sm" variant="ghost" className="gap-1" disabled={ocupado} onClick={() => setInterna(true)} title="PDF de uso da equipe com registros internos, minutas e documentos fora dos autos"><Printer className="w-4 h-4" /> Impressão interna</Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {autos.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">Nenhum documento juntado ainda.{podeMexer ? ' Comece por Novo documento.' : ''}</p>}
                        {autos.map((d) => (
                            <div key={d.id} className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2 border-b last:border-0 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                                <span className="font-mono text-xs w-8 text-slate-600 dark:text-slate-400">{d.ordem}</span>
                                <div className="flex-1 min-w-[11rem]">
                                    <button type="button" className={`font-medium block max-w-full text-left break-words hover:underline ${d.desentranhado ? 'line-through decoration-slate-400' : ''}`} onClick={() => setLeitura(d.id)}>{d.titulo}</button>
                                    {d.desentranhado && <p className="text-xs text-rose-800 dark:text-rose-200">Desentranhado em {dataHora(d.desentranhado.em)} por {d.desentranhado.por_nome}. Motivo: {d.desentranhado.motivo}. Nos autos e no portal fica só o aviso; a equipe ainda abre o original.</p>}
                                    <p className="text-xs text-slate-600 dark:text-slate-400">{[d.tipo, folhas(d), dataHora(d.juntado_em), d.assinaturas.length ? `assinado por ${d.assinaturas.map((a) => a.nome).join(', ')}` : 'sem assinatura'].filter(Boolean).join(' · ')}</p>
                                    {d.codigo_verificacao && (
                                        <a href={`/Conferir?c=${d.codigo_verificacao}`} target="_blank" rel="noreferrer" className="text-xs font-mono text-indigo-700 dark:text-indigo-300 hover:underline" title="Abrir a conferência pública deste documento">
                                            Conferência {d.codigo_verificacao}
                                        </a>
                                    )}
                                </div>
                                {d.peticao && <Badge variant="secondary">Petição da parte{d.peticao_tipo ? `: ${d.peticao_tipo}` : ''}</Badge>}
                                {!d.visivel_partes && <Badge variant="outline">Fora do portal</Badge>}
                                {d.visivel_partes && d.visivel_polos?.length > 0 && <Badge variant="outline">No portal, só {d.visivel_polos.map((x) => nomePolo(p.nomes_polos, x)).join(' e ')}</Badge>}
                                {d.versoes > 0 && <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => setVersoesDe(d)} title="Redações anteriores, de antes da revisão (só a equipe vê)"><History className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Versões</span><span className="sr-only sm:hidden">Versões de {d.titulo}</span> ({d.versoes})</Button>}
                                {/* No computador, o botão diz o que faz: só o ícone, no fim de uma linha larga, não se explica. */}
                                <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => verNosAutos(d)} aria-label={`Ver nos autos: ${d.titulo}`} title="Ver nos autos (PDF com folhas)"><Eye className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Ver nos autos</span></Button>
                                {d.origem === 'upload' && <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => baixarOriginal(d)} aria-label={`Baixar o original: ${d.titulo}`} title="Baixar o arquivo original"><Download className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Baixar o original</span></Button>}
                            </div>
                        ))}
                    </CardContent>
                </Card>
            </TabsContent>

            {controles.length > 0 && (
                <TabsContent value="autos" className="mt-4">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardTitle className="text-base">Documentos guardados fora dos autos ({controles.length})</CardTitle>
                            <p className="text-xs text-slate-600 dark:text-slate-400">Documentos de controle: a equipe vê, as partes não. Não têm folha e não saem no PDF dos autos.</p>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            {controles.map((d) => (
                                <div key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 border-b last:border-0 border-slate-100 dark:border-slate-800">
                                    <Archive className="w-4 h-4 text-slate-400" aria-hidden />
                                    <div className="flex-1 min-w-[11rem]">
                                        <p className="font-medium break-words">{d.titulo}</p>
                                        <p className="text-xs text-slate-600 dark:text-slate-400">{[d.tipo, d.guardado_em && `guardado em ${dataHora(d.guardado_em)}`, d.guardado_por, d.assinaturas.length ? `assinado por ${d.assinaturas.map((a) => a.nome).join(', ')}` : ''].filter(Boolean).join(' · ')}</p>
                                    </div>
                                    {d.versoes > 0 && <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => setVersoesDe(d)} title="Redações anteriores, de antes da revisão (só a equipe vê)"><History className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Versões</span><span className="sr-only sm:hidden">Versões de {d.titulo}</span> ({d.versoes})</Button>}
                                    {d.origem === 'editor'
                                        ? <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => abrirMinuta(d)} aria-label={`Ler: ${d.titulo}`}><Eye className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Ler</span></Button>
                                        : <Button variant="ghost" size="sm" className="gap-1" disabled={ocupado} onClick={() => baixarOriginal(d)} aria-label={`Baixar: ${d.titulo}`}><Download className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Baixar</span></Button>}
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </TabsContent>
            )}

            <TabsContent value="eventos" className="mt-4">
                <div ref={eventosRef} className="scroll-mt-4">
                    <EventosAutos movimentos={movimentos} nomeUnidade={nomeUnidade} gerarPdf={(selecao) => secExportarPdf(orgId, procId, selecao)}
                        onExcluir={p.status === 'arquivado' ? undefined : (m) => setConfirmar(m.documento_id ? {
                            titulo: `Desentranhar o documento do evento ${m.numero}?`, pedeMotivo: true, rotulo: 'Desentranhar',
                            texto: 'O documento sai dos autos: no lugar fica um aviso com a justificativa, e a numeração de folhas e eventos não muda. Fica um termo nos autos. Podem desentranhar quem juntou, o gestor da unidade, o admin e a unidade que decide, com o processo.',
                            fn: (motivo) => doc('desentranhar', { docId: m.documento_id, motivo, version: p.version }, 'Documento desentranhado'),
                        } : {
                            titulo: `Tornar sem efeito o evento ${m.numero}?`, pedeMotivo: true, rotulo: 'Tornar sem efeito',
                            texto: 'O ato continua no histórico, marcado sem efeito, e uma certidão com a justificativa entra no mesmo lugar em que ele estava (autos ou registro interno). Para desfazer o que uma ação da fase atual fez, use Desfazer na própria ação. Podem fazer isso quem praticou o ato, o gestor da unidade, o admin e a unidade que decide, com o processo.',
                            fn: (motivo) => doc('semEfeito', { seq: m.seq, motivo, version: p.version }, 'Ato tornado sem efeito'),
                        })} />
                </div>
            </TabsContent>
            </Tabs>

            <CronogramaDialog alvo={cronograma} partes={p.partes || []} ocupado={ocupado} onFechar={() => setCronograma(null)}
                onEnviar={async (valor) => {
                    const ok = cronograma.idx === undefined
                        ? await mov('abrirCronograma', valor, 'Cronograma registrado')
                        : await mov('marcarAcao', { acao_idx: cronograma.idx, feita: true, valor, version: cronograma.version }, 'Cronograma registrado');
                    if (ok) setCronograma(null);
                    return ok;
                }} />
            <RegistrarAcao alvo={registrar} ocupado={ocupado} onFechar={() => setRegistrar(null)}
                onEnviar={async (valor) => { const ok = await mov('marcarAcao', { acao_idx: registrar.idx, feita: true, valor, version: registrar.version }, 'Ação registrada'); if (ok) setRegistrar(null); return ok; }} />

            {acao?.tipo === 'dados' && (
                <EditarDados p={p} origens={estado.listas?.origem} foco={acao.foco} tipo={[...(estado.tipos || []), ...(estado.tipos_excluidos || [])].find((t) => t.id === p.tipo_id)} ocupado={ocupado} onFechar={() => setAcao(null)}
                    onSalvar={(dados) => mov('alterarDados', dados, 'Dados do processo alterados')} />
            )}

            <ExpedirComunicacao aberto={acao?.tipo === 'comunicar'} daAcao={acao?.tipo === 'comunicar' ? acao.daAcao || null : null} p={p} autos={autos} faseAtual={faseAtual} cienciaDias={estado.ciencia_dias ?? 10} listaOrgao={estado.listas?.comunicacao || []} textosProntos={estado.textos_comunicacao || []} ocupado={ocupado}
                onFechar={() => setAcao(null)} onExpedir={(comunicacao) => mov('expedirComunicacao', { comunicacao }, comunicacao.meio === 'outro' ? 'Ciência registrada nos autos' : 'Comunicação expedida')} />

            {acao?.tipo === 'excluir' && (
                <ExcluirProcesso p={p} admin={estado.isAdmin} ocupado={ocupado} onFechar={() => setAcao(null)}
                    onExcluir={async (motivo) => { if (await mov('excluir', { motivo }, `Processo ${p.numero} excluído`)) onVoltar(); }} />
            )}

            <AcaoDialog acao={['dados', 'comunicar', 'excluir'].includes(acao?.tipo) ? null : acao} onClose={() => setAcao(null)} ocupado={ocupado} p={p} estado={estado} membros={membrosDaUnidade} minutas={minutas} mov={mov} doc={doc} convidar={convidar}
                noGabinete={noGabinete} orgId={orgId} procId={procId}
                onDespacho={(pend) => { setAcao(null); setEditor({ titulo: `Despacho: ${pend.descricao}`.slice(0, 200), tipo: 'Despacho', conteudo: null, modeloId: modelos.find((m) => /despacho/i.test(m.nome) && m.formato !== 'original')?.id }); }} />

            <NovoDocumento aberto={novoDoc} onFechar={() => setNovoDoc(false)} tipos={documentoDaUnidade(estado, p.unidade_atual).tipos_documento || []} tipoPadrao={tipoPadrao}
                modelosDaFase={modelosDaFase} modelos={modelos} onModelo={usarModelo} onEmBranco={redigirEmBranco} onArquivo={detalharArquivo} ocupado={ocupado} />
            <DetalharDocumentos aberto={!!detalhar} itens={detalhar} tipos={documentoDaUnidade(estado, p.unidade_atual).tipos_documento || []}
                exigencias={exigencias} soMinuta={faseAtual?.elaboracao === true} ocupado={ocupado} onConfirmar={registrarDetalhados} onFechar={() => setDetalhar(null)} />

            <Dialog open={!!linkConvite} onOpenChange={(o) => !o && setLinkConvite(null)}>
                <DialogContent className="max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full">
                    <DialogHeader><DialogTitle>Convite gerado</DialogTitle></DialogHeader>
                    <div className="space-y-2 text-sm">
                        <p>{linkConvite?.emailEnviado ? 'O convite foi enviado por e-mail. Você também pode copiar o link abaixo.' : 'Envie este link à parte pelo meio que preferir. Ele não será mostrado de novo.'}</p>
                        <Input readOnly value={linkConvite?.link || ''} onFocus={(e) => e.target.select()} aria-label="Link do convite" />
                        <p className="text-xs text-slate-600 dark:text-slate-400">Vale por 7 dias e só pode ser aceito por uma conta. Quem aceitar vê os documentos marcados como visíveis às partes e pode peticionar.</p>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => copiarTexto(linkConvite?.link || '', 'Link copiado')}>Copiar link</Button>
                        <Button onClick={() => setLinkConvite(null)}>Fechar</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <RedacaoDocumento
                aberto={!!editor}
                inicial={editor}
                estado={estado}
                orgId={orgId}
                unidadeId={p.unidade_atual}
                valoresCampos={valoresCampos}
                onSalvar={async ({ docId, titulo, tipo, conteudo, modeloId, revisarAssinada }) => {
                    if (docId) await secDocumento(orgId, procId, 'editarMinuta', { docId, titulo, tipo, conteudo, ...(revisarAssinada ? { revisarAssinada: true } : {}) });
                    const r = docId ? { id: docId } : await secDocumento(orgId, procId, 'criarMinuta', { titulo, tipo, conteudo, ...(modeloId ? { modelo_id: modeloId } : {}) });
                    atualizar();
                    return r.id;
                }}
                onPdf={(docId) => secDocumento(orgId, procId, 'pdf', { docId, ...(editor?.versaoId ? { versaoId: editor.versaoId } : {}) })}
                onDocx={(docId) => secDocumento(orgId, procId, 'docx', { docId, ...(editor?.versaoId ? { versaoId: editor.versaoId } : {}) })}
                onConverter={posse ? async (file) => secDocumento(orgId, procId, 'converter', { nomeArquivo: file.name, ...await prepararEnvio(file) }) : null}
                onFechar={() => setEditor(null)}
            />
            <JuntadaConjunta
                aberto={conjunta}
                titulo={finalizaComDocumentos ? rotuloFinalizar(faseAtual) : 'Juntar em conjunto'}
                minutas={minutas}
                uid={estado.uid}
                ocupado={ocupado}
                seguir={finalizaComDocumentos && principal ? principal.rotulo : null}
                sozinha={faseAtual?.avanco === 'auto' && !faseAtual?.final}
                onAnexar={enviarArquivo}
                onConfirmar={juntarEmConjunto}
                onFechar={() => setConjunta(false)}
            />
            {salaAud && <SalaAudiencia orgId={orgId} procId={procId} audienciaId={salaAud} onFechar={() => { setSalaAud(null); atualizar(); }} />}
            {disputa && <DisputaPrecos orgId={orgId} procId={procId} membros={estado?.membros} onFechar={() => { setDisputa(false); atualizar(); }} />}
            <ImpressaoInterna aberto={interna} movimentos={movimentos} documentos={documentos} gerar={(sel) => secExportarInterno(orgId, procId, sel)} onFechar={() => setInterna(false)} />
            <VersoesMinuta orgId={orgId} procId={procId} documento={versoesDe} ocupado={ocupado} onLer={(v) => lerVersao(versoesDe, v)} onFechar={() => setVersoesDe(null)} />
            <Dialog open={!!confirmar} onOpenChange={(o) => !o && setConfirmar(null)}>
                <DialogContent className="max-w-md max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full">
                    <DialogHeader><DialogTitle>{confirmar?.titulo}</DialogTitle><DialogDescription>{confirmar?.texto}</DialogDescription></DialogHeader>
                    {/* Exclusão dos autos: a justificativa vai ao termo. */}
                    {confirmar?.pedeMotivo && (
                        <Textarea value={confirmar.motivo || ''} onChange={(e) => setConfirmar({ ...confirmar, motivo: e.target.value })} rows={3} maxLength={500}
                            aria-label="Justificativa" placeholder="Justificativa (vai ao termo, com seu nome)" />
                    )}
                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setConfirmar(null)}>Cancelar</Button>
                        <Button variant="destructive" disabled={ocupado || (confirmar?.pedeMotivo && (confirmar.motivo || '').trim().length < 10)}
                            onClick={() => { const { fn, motivo } = confirmar; setConfirmar(null); fn(motivo?.trim()); }}>{confirmar?.rotulo}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <VisualizadorPdf pdf={pdf} onFechar={() => setPdf(null)} />
            <LeitorAutos documentos={autos} abertoId={leitura} onFechar={() => setLeitura(null)} titulo={`Processo ${p.numero}`} chaveLido={`autos-lidos-${procId}`}
                carregar={(d) => secDocumento(orgId, procId, 'pdf', { docId: d.id })} />
        </div>
    );
}

/** Um só ponto de partida para redigir ou enviar: modelos da fase primeiro, depois os demais. */
/** Exclusão: some das listas e do portal, com motivo nos autos; o admin do órgão restaura. */
function ExcluirProcesso({ p, admin, ocupado, onFechar, onExcluir }) {
    const [motivo, setMotivo] = useState('');
    const curto = motivo.trim().length < 5;
    return (
        <Dialog open onOpenChange={(o) => !o && onFechar()}>
            <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full">
                <DialogHeader>
                    <DialogTitle>Excluir o processo {p.numero}?</DialogTitle>
                    <DialogDescription>
                        Use para processo autuado por engano ou em duplicidade. Ele sai de todas as listas, da caixa das unidades e do portal das partes; prazos e comunicações param de correr.
                        Nada é apagado: o termo de exclusão fica nos autos e {admin ? 'você (ou outro admin)' : 'o admin do órgão'} pode restaurá-lo em Processos › Excluídos.
                    </DialogDescription>
                </DialogHeader>
                <div>
                    <Label htmlFor="excl-motivo">Motivo<span className="text-red-600 dark:text-red-400" aria-hidden> *</span></Label>
                    <Textarea id="excl-motivo" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: autuado em duplicidade com o processo 000123/2026" aria-required />
                    {curto && motivo && <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">Escreva um pouco mais (ao menos 5 letras).</p>}
                </div>
                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={onFechar}>Cancelar</Button>
                    <Button variant="destructive" disabled={ocupado || curto} onClick={() => onExcluir(motivo.trim())}>{ocupado && <Loader2 className="w-4 h-4 animate-spin mr-2" />} Excluir processo</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function NovoDocumento({ aberto, onFechar, tipos, tipoPadrao, modelosDaFase, modelos, onModelo, onEmBranco, onArquivo, ocupado }) {
    const [tipo, setTipo] = useState('');
    const outros = modelos.filter((m) => !modelosDaFase.some((x) => x.id === m.id));
    const lista = [...new Set([...tipos, tipoPadrao].filter(Boolean))];
    return (
        <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
            <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full">
                <DialogHeader>
                    <DialogTitle>Novo documento</DialogTitle>
                    <DialogDescription>Nasce como minuta da sua unidade. Depois você assina e junta aos autos.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    {modelosDaFase.length > 0 && (
                        <div>
                            <p className="text-sm font-medium mb-1">Indicados para esta fase</p>
                            <div className="grid gap-2">
                                {modelosDaFase.map((m) => (
                                    <button key={m.id} type="button" disabled={ocupado} onClick={() => onModelo(m)} className="text-left rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950 px-3 py-2 text-sm hover:border-indigo-500">
                                        <span className="font-medium">{m.nome}</span>{m.tipo_documento && <span className="text-slate-600 dark:text-slate-400"> · {m.tipo_documento}</span>}{m.formato === 'original' && <span className="text-xs text-slate-600 dark:text-slate-400"> · arquivo {m.arquivo_nome}</span>}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    {outros.length > 0 && (
                        <NativeSelect id="novo-modelo" label={modelosDaFase.length ? 'Outros modelos' : 'Começar de um modelo'} value="" onChange={(id) => { const m = outros.find((x) => x.id === id); if (m) onModelo(m); }}
                            options={[['', 'Escolha…'], ...outros.map((m) => [m.id, `${m.nome}${m.tipo_documento ? ` (${m.tipo_documento})` : ''}${m.unidade_id ? '' : ' · do órgão'}`])]} />
                    )}
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-[10rem]">
                            <NativeSelect id="novo-tipo" label="Em branco, do tipo" value={tipo || tipoPadrao} onChange={setTipo} options={lista.map((t) => [t, t])} />
                        </div>
                        <Button className="gap-1" disabled={ocupado} onClick={() => onEmBranco(tipo || tipoPadrao)}><FilePen className="w-4 h-4" /> Redigir</Button>
                    </div>
                    <div>
                        <Label htmlFor="novo-arquivo">Ou enviar um arquivo (PDF, Word, Excel, imagem ou texto, até {MAX_MB} MB)</Label>
                        <EscolherArquivo id="novo-arquivo" className="mt-1" disabled={ocupado} accept=".pdf,.png,.jpg,.jpeg,.txt,.doc,.docx,.odt,.xlsx" onArquivos={([f]) => onArquivo(f)} />
                        <Label htmlFor="novo-foto" className="mt-2 inline-flex items-center gap-1 text-sm font-normal text-indigo-700 dark:text-indigo-300 cursor-pointer sm:hidden"><Camera className="w-4 h-4" aria-hidden /> Fotografar um documento</Label>
                        <input id="novo-foto" type="file" accept="image/*" capture="environment" className="sr-only" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; onArquivo(f); }} />
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** Documento exigido pelo rito: pendente (com atalho para produzir) ou cumprido (com o nº nos autos). */
function ItemExigencia({ e, podeMexer, ocupado, comMinuta, modelo, onModelo, onNovo }) {
    const forma = FORMAS.find(([v]) => v === (e.forma || 'qualquer'))?.[1];
    if (e.cumprida) {
        return (
            <p className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden />
                <span><span className="line-through text-slate-600 dark:text-slate-400">{e.descricao}</span> <span className="text-xs text-slate-600 dark:text-slate-400">· {e.cumprida.ordem ? `cumprido com o documento nº ${e.cumprida.ordem}` : comMinuta ? 'cumprido com a minuta, que segue com o processo para a aprovação' : 'cumprido com documento guardado fora dos autos'}</span></span>
            </p>
        );
    }
    return (
        <div className="flex flex-wrap items-start gap-2 text-sm">
            <FilePen className="w-4 h-4 mt-0.5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden />
            <span className="flex-1 min-w-[10rem]">{e.descricao}
                <span className="block text-xs text-slate-600 dark:text-slate-400">{[e.nivel === 'opcional' ? 'documento opcional' : e.nivel === 'recomendado' ? 'documento recomendado (não impede a fase de seguir)' : 'exige documento', [forma?.toLowerCase(), e.tipo].filter(Boolean).join(', '), e.destino ? `cumpre-se guardando-o fora dos autos (${ROTULO_DESTINO[e.destino]})` : 'cumpre-se ao juntar'].filter(Boolean).join(' · ')}</span>
                {e.ajuda && <span className="block text-xs text-slate-600 dark:text-slate-400">{e.ajuda}</span>}</span>
            {podeMexer && e.forma !== 'juntar' && modelo && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => onModelo(modelo)}>Redigir {modelo.nome}</Button>}
            {podeMexer && !(e.forma !== 'juntar' && modelo) && <Button size="sm" variant="outline" disabled={ocupado} onClick={onNovo}>Novo documento</Button>}
        </div>
    );
}

function AcaoDialog({ acao, onClose, ocupado, p, estado, membros, minutas = [], mov, doc, convidar, noGabinete, orgId, procId, onDespacho }) {
    const [valor, setValor] = useState('');
    const [visivel, setVisivel] = useState('sim');
    const [motivo, setMotivo] = useState('');
    const [dias, setDias] = useState('15');
    const [contagem, setContagem] = useState('uteis');
    const [destinatario, setDestinatario] = useState('');
    const [rep, setRep] = useState({ qualidade: '', inscricao: '', poderes: false }); // representante novo: qualidade, inscrição e procuração conferida
    const [assinar, setAssinar] = useState(true);
    const [resolve, setResolve] = useState('');
    const [pdfPend, setPdfPend] = useState(null); // {url} do documento da pendência em apreciação
    const [atende, setAtende] = useState(null); // juntada: exigências marcadas (null = as que o sistema reconhece)
    const [levar, setLevar] = useState(null); // remessa: minutas que seguem (null = todas)
    const tipo = acao?.tipo;
    const reset = () => { setValor(''); setMotivo(''); setDestinatario(''); setVisivel('sim'); setAssinar(true); setResolve(''); setAtende(null); setLevar(null); setRep({ qualidade: '', inscricao: '', poderes: false }); onClose(); };
    const pendenciasAbertas = p.pendencias.filter((x) => x.status === 'aberta');
    const faseDoProc = p.fases.find((f) => f.id === p.fase_atual);
    const resp = respostasDoProcesso(p);
    const exigDocs = pendentesDaFase(faseDoProc, p.exigencias_cumpridas, resp);
    // Saída que o rito liga a uma resposta: seguir por ela sem essa resposta pede motivo.
    const contraCondicao = (id) => {
        const c = faseDoProc?.condicoes_regra?.[id];
        return c && !saidasComCondicao(p.fases, faseDoProc, resp).find((s) => s.fase.id === id)?.indicada ? textoCondicao(faseDoProc, c, p.fases) : null;
    };
    // Sair da fase com exigência em aberto (documento ou ação obrigatória): o motivo vira a dispensa, registrada.
    const exigPendentes = [...faltaNaFase(faseDoProc, p.exigencias_cumpridas, p.acoes_feitas?.[p.fase_atual], resp),
        ...camposFaltandoNaFase(p, formDoTipo(estado, p)).map((c) => ({ descricao: `Preencher "${c.rotulo}"` }))];
    // Recomendado e ainda não feito: só avisa, a fase segue sem motivo.
    const recomendados = recomendadosNaFase(faseDoProc, p.exigencias_cumpridas, p.acoes_feitas?.[p.fase_atual], resp);
    // Fase de espera: ir para ela não conclui a fase atual (nada a dispensar); voltar dela retoma a fase de origem.
    const paraEspera = (id) => !!id && p.fases.find((f) => f.id === id)?.espera === true;
    const ehVolta = (id) => !!id && faseDoProc?.espera === true && p.espera?.fase === id;
    const notaEspera = (id) => (paraEspera(id)
        ? <p className="text-sm text-slate-700 dark:text-slate-300">Fase de espera: <b>{p.fase_nome}</b> fica como está e é retomada quando o processo voltar.</p>
        : ehVolta(id) ? <p className="text-sm text-slate-700 dark:text-slate-300">Fim da espera: <b>{p.fases.find((f) => f.id === id)?.nome}</b> é retomada como estava.</p> : null);
    // Reservas do rito na fase (o servidor decide; aqui quem não pode vê o porquê antes de tentar).
    const ator = atorNoProcesso(estado, p);
    const pm = faseDoProc?.permissoes;
    const semConcluir = pm?.concluir && !podeQuem(pm.concluir, pm.concluir_atribuicao, ator) ? `Pelo rito, só ${textoQuem(pm.concluir, pm.concluir_atribuicao)} conclui a fase ${p.fase_nome}.` : null;
    const semDispensa = exigPendentes.length > 0 && pm?.dispensar && !podeReserva(pm.dispensar, ator) ? `Na fase ${p.fase_nome}, só ${textoReserva(pm.dispensar)} dispensa o que o rito exige. Cumpra o que falta.` : null;
    const semDesvio = pm?.desviar && !podeReserva(pm.desviar, ator) ? `Na fase ${p.fase_nome}, só ${textoReserva(pm.desviar)} segue por caminho fora do previsto no rito.` : null;
    const semSituacao = pm?.situacao && !podeReserva(pm.situacao, ator) ? `Pelo rito, na fase ${p.fase_nome} só ${textoReserva(pm.situacao)} arquiva, sobresta ou reativa o processo.` : null;
    let bloqueio = null;
    // Polos com parte ativa: com mais de um, a juntada pode ficar visível a um só.
    const polosAtivos = [...new Set((p.partes || []).filter((x) => !x.retirada).map((x) => x.polo))];
    const avisoDispensa = (exigPendentes.length > 0 || recomendados.length > 0) && (
        <>
            {exigPendentes.length > 0 && (
                <p className="text-sm rounded-md border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950 px-3 py-2" role="status">
                    O rito exige nesta fase: <b>{exigPendentes.map((e) => e.descricao).join('; ')}</b>. Cumpra antes ou informe abaixo o motivo da dispensa <AjudaTermo id="dispensa" />, que fica registrado.{' '}
                    <button type="button" className="font-medium text-indigo-700 underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300"
                        onClick={() => { reset(); setTimeout(() => document.getElementById('pe-nesta-fase')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150); }}>Fechar e cumprir agora</button>
                </p>
            )}
            {recomendados.length > 0 && (
                <p className="text-sm rounded-md border border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-950 px-3 py-2" role="status">
                    O rito recomenda nesta fase, e ainda não foi feito: <b>{recomendados.map((e) => e.descricao).join('; ')}</b>. Dá para seguir assim mesmo.
                </p>
            )}
        </>
    );

    // Apreciar: o documento que gerou a pendência (petição) aparece ao lado da decisão.
    useEffect(() => {
        const docId = tipo === 'resolver' ? acao?.pendencia?.documento_id : null;
        if (!docId) { setPdfPend(null); return undefined; }
        let vivo = true;
        secDocumento(orgId, procId, 'pdf', { docId }).then((r) => { if (vivo) setPdfPend({ pdf: r }); }).catch(() => vivo && setPdfPend({ erro: true }));
        return () => { vivo = false; };
    }, [tipo, acao?.pendencia?.documento_id, orgId, procId]);

    let titulo = '';
    let campo = null;
    let enviar = () => {};
    let rotuloTexto = 'Observação';
    let exigeTexto = false;
    let exigeValor = tipo === 'tramitar' || tipo === 'situacao';
    let largo = false;
    let rodape = null;
    if (tipo === 'pendencia') {
        titulo = 'Abrir pendência para o decisor';
        rotuloTexto = 'O que precisa ser apreciado';
        exigeTexto = true;
        campo = <NativeSelect label="Efeito na fase" value={valor} onChange={setValor} options={[['', 'Só registrar, a fase segue'], ['sim', 'Interromper a fase até a apreciação']]} />;
        enviar = () => mov('abrirPendencia', { descricao: motivo, interrompe: valor === 'sim' }, 'Pendência aberta');
    } else if (tipo === 'resolver') {
        titulo = 'Apreciar pendência';
        rotuloTexto = 'Decisão (nota curta, vira movimento)';
        exigeTexto = true;
        largo = !!acao.pendencia.documento_id;
        campo = (
            <div className="space-y-2">
                <p className="text-sm text-slate-700 dark:text-slate-300"><b>{acao.pendencia.descricao}</b> · aberta por {acao.pendencia.aberta_por} em {dataHora(acao.pendencia.aberta_em)}{acao.pendencia.interrompe ? ' · a fase está interrompida' : ''}</p>
                {acao.pendencia.documento_id && (
                    <div className="h-[50vh] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                        {pdfPend?.pdf ? <VisorPdf fonte={pdfPend.pdf} titulo="Documento da pendência" onBaixar={() => baixarResposta(pdfPend.pdf)} className="w-full h-full rounded-md" />
                            : pdfPend?.erro ? <p className="text-sm text-slate-600 dark:text-slate-400">Não foi possível abrir o documento.</p>
                                : <p className="text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Abrindo o documento…</p>}
                    </div>
                )}
            </div>
        );
        enviar = () => mov('resolverPendencia', { pendencia_id: acao.pendencia.id, resolucao: motivo }, 'Pendência apreciada');
        rodape = <Button variant="outline" className="gap-1 mr-auto" disabled={ocupado} onClick={() => onDespacho(acao.pendencia)}><FilePen className="w-4 h-4" /> Decidir por despacho</Button>;
    } else if (tipo === 'semEfeito') {
        titulo = `Tornar sem efeito: ${nomeEspecie(acao.comunicacao.especie, acao.comunicacao.especie_nome).toLowerCase()} a ${acao.comunicacao.parte_nome}`;
        rotuloTexto = 'Motivo (fica certificado nos autos)';
        exigeTexto = true;
        campo = <p className="text-sm text-slate-700 dark:text-slate-300">A parte deixa de ver o aviso e nenhum prazo é aberto. Só é possível enquanto ela não deu ciência.</p>;
        enviar = () => mov('tornarSemEfeito', { comunicacao_id: acao.comunicacao.id, motivo }, 'Comunicação tornada sem efeito');
    } else if (tipo === 'prazo') {
        titulo = 'Abrir prazo';
        rotuloTexto = 'Para quê (ex.: manifestação sobre o laudo)';
        exigeTexto = true;
        campo = (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div><Label htmlFor="prazo-dias">Dias</Label><Input id="prazo-dias" type="number" inputMode="numeric" min={1} max={3650} value={dias} onChange={(e) => setDias(e.target.value)} /></div>
                <NativeSelect label="Contagem" value={contagem} onChange={setContagem} options={[['uteis', 'Dias úteis'], ['corridos', 'Dias corridos']]} />
                <div className="col-span-2 sm:col-span-1">
                    <Label htmlFor="prazo-dest">Destinatário</Label>
                    <Input id="prazo-dest" list="prazo-partes" value={destinatario} onChange={(e) => setDestinatario(e.target.value)} placeholder="Opcional" />
                    <datalist id="prazo-partes">{(p.partes || []).filter((x) => !x.retirada).map((x, i) => <option key={i} value={x.nome} />)}</datalist>
                </div>
            </div>
        );
        enviar = () => mov('abrirPrazo', { descricao: motivo, dias: Number(dias), contagem, destinatario }, 'Prazo aberto');
    } else if (tipo === 'ajustarPrazo') {
        const devolve = acao.modo === 'devolverPrazo';
        titulo = devolve ? 'Devolver prazo' : 'Prorrogar prazo';
        exigeTexto = true;
        rotuloTexto = devolve ? 'Motivo (ex.: o sistema ficou indisponível; a parte não teve acesso aos autos)' : 'Motivo (ex.: deferido o pedido da parte, petição nº 3)';
        const pz = acao.prazo;
        campo = (
            <>
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    {pz.descricao}{pz.destinatario ? ` · ${pz.destinatario}` : ''} · {devolve ? 'venceu' : 'vence'} em {pz.vence_em.split('-').reverse().join('/')}.{' '}
                    {devolve
                        ? 'O prazo corre de novo, pelos dias abaixo, a contar de hoje. Se a parte ainda não respondeu, o decurso deixa de valer e a espera do rito reabre.'
                        : 'Os dias se somam ao vencimento atual, na mesma contagem.'}{' '}
                    Vira certidão nos autos{pz.destinatario ? ', e a parte vê o novo vencimento no portal' : ''}.
                </p>
                <div className="w-32"><Label htmlFor="prazo-dias">Dias {pz.contagem === 'corridos' ? 'corridos' : 'úteis'}</Label><Input id="prazo-dias" type="number" inputMode="numeric" min={1} max={3650} value={dias} onChange={(e) => setDias(e.target.value)} /></div>
            </>
        );
        enviar = () => mov(acao.modo, { prazo_id: pz.id, dias: Number(dias), motivo }, devolve ? 'Prazo devolvido' : 'Prazo prorrogado');
    } else if (tipo === 'encerrarPrazo') {
        titulo = acao.prazo.obrigacao ? 'Encerrar obrigação' : 'Encerrar prazo';
        exigeValor = true;
        campo = (
            <>
                <p className="text-sm text-slate-700 dark:text-slate-300">{acao.prazo.descricao} · vence {acao.prazo.vence_em.split('-').reverse().join('/')}</p>
                <NativeSelect label="Resultado" value={valor} onChange={setValor} options={[['', 'Escolha…'], ['cumprido', acao.prazo.obrigacao ? 'Cumprida (comprovante conferido)' : 'Cumprido'], ['cancelado', acao.prazo.obrigacao ? 'Cancelada (deixou de ser devida)' : 'Cancelado']]} />
            </>
        );
        enviar = () => mov('encerrarPrazo', { prazo_id: acao.prazo.id, resultado: valor, motivo }, 'Prazo encerrado');
    } else if (tipo === 'devolverMinuta') {
        const d = acao.documento;
        const dest = destinoDaCorrecao(p, d, estado.unidades);
        const un = dest.unidade_id ? estado.unidades.find((u) => u.id === dest.unidade_id) : null;
        const fase = dest.fase_id ? p.fases.find((f) => f.id === dest.fase_id) : null;
        titulo = `Devolver para correção: ${d.titulo}`;
        exigeTexto = true;
        rotuloTexto = 'O que precisa ser corrigido ou complementado';
        campo = (
            <>
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    {un ? <>O processo volta para <b>{un.nome}</b>{fase ? <>, na fase <b>{fase.nome}</b></> : null}</> : fase ? <>O processo volta para a fase <b>{fase.nome}</b></> : <>O processo continua nesta unidade e nesta fase</>}
                    {dest.responsavel_uid ? <>, com <b>{d.autor_nome}</b>, que redigiu a minuta, como responsável. </> : <>. {d.autor_nome || 'Quem redigiu'} não está mais lotado {un ? 'nessa unidade' : 'nesta unidade'}: o pedido fica anotado na minuta, para quem assumir a correção. </>}
                    A minuta continua minuta, com a marca <b>Em correção</b> e o texto abaixo, até voltar para a sua aprovação.
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">O que você escrever fica só com a equipe (na minuta e num registro interno): não vai aos autos nem às partes.{fase && faseDoProc ? ` O que falta em ${faseDoProc.nome} fica para a volta, sem dispensa.` : ''}</p>
            </>
        );
        if (semConcluir && fase) bloqueio = semConcluir;
        enviar = () => mov('devolverMinuta', { docId: d.id, correcao: motivo }, 'Minuta devolvida para correção');
    } else if (tipo === 'juntar') {
        titulo = `${acao.aprovar ? 'Aprovar e juntar aos autos' : 'Juntar aos autos'}: ${acao.documento.titulo}`;
        const decideAlguma = noGabinete && pendenciasAbertas.length > 0;
        const exigAutos = exigDocs.filter((e) => !e.destino);
        // A assinatura de "Assinar antes de juntar" conta para o que o rito pede.
        const marcadas = atende ?? sugeridas(exigAutos, { ...acao.documento, n_assinaturas: (acao.documento.assinaturas || []).length + (!acao.assinei && assinar ? 1 : 0) });
        campo = (
            <>
                {exigAutos.length > 0 && (
                    <fieldset>
                        <legend className="text-sm font-medium mb-1">Este documento cumpre o que o rito exige?</legend>
                        {exigAutos.map((e) => (
                            <label key={e.chave} className="flex items-start gap-2 text-sm">
                                <input type="checkbox" className="mt-1" checked={marcadas.includes(e.chave)}
                                    onChange={(ev) => setAtende(ev.target.checked ? [...marcadas, e.chave] : marcadas.filter((k) => k !== e.chave))} />
                                <span>{e.descricao}{e.tipo ? ` (${e.tipo})` : ''}{exigeDoDocumento(e) ? <span className="block text-xs text-slate-600 dark:text-slate-400">{exigeDoDocumento(e)}</span> : null}</span>
                            </label>
                        ))}
                    </fieldset>
                )}
                {!acao.assinei && (
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={assinar} onChange={(e) => setAssinar(e.target.checked)} /> Assinar antes de juntar (assinatura eletrônica simples, com seu nome)</label>
                )}
                {decideAlguma && (
                    <NativeSelect label="Este documento decide uma pendência?" value={resolve} onChange={setResolve}
                        options={[['', 'Não'], ...pendenciasAbertas.map((x) => [x.id, x.descricao.slice(0, 80)])]} />
                )}
                {!resolve && <NativeSelect label="Pendência para o decisor" value={valor} onChange={setValor} options={[['', 'Não abrir'], ['sim', 'Abrir pendência, a fase segue'], ['interrompe', 'Abrir pendência e interromper a fase']]} />}
                {exigAutos.some((e) => e.partes === false && marcadas.includes(e.chave))
                    ? <p className="text-sm">Portal das partes: <b>só para a equipe</b>, como o rito pede para este documento.</p>
                    : <NativeSelect label="Portal das partes" value={visivel} onChange={setVisivel}
                        options={[['sim', polosAtivos.length > 1 ? 'Visível a todas as partes' : 'Visível às partes'], ...(polosAtivos.length > 1 ? polosAtivos.map((x) => [`polo:${x}`, `Só para ${nomePolo(p.nomes_polos, x)} (e a equipe)`]) : []), ['nao', 'Só para a equipe']]} />}
            </>
        );
        enviar = () => doc('juntar', {
            docId: acao.documento.id, version: p.version, pendencia: resolve ? 'nao' : (valor || 'nao'), visivel_partes: visivel !== 'nao', ...(visivel.startsWith('polo:') ? { visivel_polos: [visivel.slice(5)] } : {}),
            assinar: !acao.assinei && assinar, ...(resolve ? { resolve_pendencia_id: resolve } : {}),
            ...(exigAutos.length ? { atende: marcadas } : {}),
        },resolve ? 'Documento juntado e pendência decidida' : 'Documento juntado aos autos');
    } else if (tipo === 'guardar') {
        titulo = `Guardar fora dos autos: ${acao.documento.titulo}`;
        const exigControle = exigDocs.filter((e) => e.destino);
        const marcadas = atende ?? sugeridas(exigControle, { ...acao.documento, controle: true });
        campo = (
            <>
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    O documento fica guardado no processo como documento de controle: a equipe vê, as partes não, e ele não ganha folha nem sai no PDF dos autos.
                    Depois de guardado, não se edita nem se apaga.
                </p>
                {exigControle.length > 0 && (
                    <fieldset>
                        <legend className="text-sm font-medium mb-1">Este documento cumpre o que o rito pede?</legend>
                        {exigControle.map((e) => (
                            <label key={e.chave} className="flex items-start gap-2 text-sm">
                                <input type="checkbox" className="mt-1" checked={marcadas.includes(e.chave)}
                                    onChange={(ev) => setAtende(ev.target.checked ? [...marcadas, e.chave] : marcadas.filter((k) => k !== e.chave))} />
                                <span>{e.descricao}{e.tipo ? ` (${e.tipo})` : ''}</span>
                            </label>
                        ))}
                    </fieldset>
                )}
            </>
        );
        enviar = () => doc('guardar', { docId: acao.documento.id, version: p.version, ...(exigControle.length ? { atende: marcadas } : {}) }, 'Documento guardado fora dos autos');
    } else if (tipo === 'pedirAssinatura') {
        titulo = `Pedir assinatura: ${acao.documento.titulo}`;
        exigeValor = true;
        const jaAssinaram = acao.documento.assinaturas.map((a) => a.uid);
        campo = <NativeSelect label="Quem assina" value={valor} onChange={setValor} options={[['', 'Escolha…'], ...membros.filter((m) => m.uid !== estado.uid && !jaAssinaram.includes(m.uid)).map((m) => [m.uid, m.nome])]} />;
        enviar = () => doc('pedirAssinatura', { docId: acao.documento.id, uid: valor }, 'Pedido de assinatura enviado');
    } else if (tipo === 'convidar') {
        // Alvo: a parte, um representante já listado ou um representante novo (nome obrigatório).
        const alvo = acao.representante || (acao.novoRep ? null : acao.parte);
        titulo = acao.novoRep ? `Convidar um representante de ${acao.parte.nome}` : `Convidar ${alvo.nome} para o portal das partes`;
        exigeValor = !!acao.novoRep;
        const faltaRep = acao.novoRep ? faltaNaRepresentacao(rep) : '';
        if (faltaRep) bloqueio = true;
        campo = (
            <div className="space-y-3">
                {acao.novoRep && (
                    <div>
                        <Label htmlFor="conv-nome">Nome do representante</Label>
                        <Input id="conv-nome" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Nome completo" autoFocus />
                    </div>
                )}
                {acao.novoRep && (
                    <div className="grid sm:grid-cols-2 gap-3">
                        <NativeSelect id="conv-qual" label="Representa a parte como" value={rep.qualidade} onChange={(v) => setRep({ ...rep, qualidade: v })}
                            options={[['', 'Não informar'], ...QUALIDADES.map(([q, n]) => [q, n])]} />
                        <div>
                            <Label htmlFor="conv-insc">{rep.qualidade === 'advogado' ? 'Inscrição na OAB (obrigatória)' : 'Inscrição ou matrícula'}</Label>
                            <Input id="conv-insc" value={rep.inscricao} maxLength={40} onChange={(e) => setRep({ ...rep, inscricao: e.target.value })} placeholder={rep.qualidade === 'advogado' ? 'Ex.: OAB/RS 12.345' : 'Opcional'} />
                        </div>
                        {exigePoderes(rep.qualidade) && (
                            <label className="sm:col-span-2 flex items-start gap-2 text-sm">
                                <input type="checkbox" className="mt-1" checked={rep.poderes} onChange={(e) => setRep({ ...rep, poderes: e.target.checked })} />
                                <span>Conferi a procuração ou o ato de representação, que está nos autos ou foi apresentado. <span className="text-slate-600 dark:text-slate-400">Sem isso, o acesso não é dado.</span></span>
                            </label>
                        )}
                    </div>
                )}
                {(acao.novoRep || acao.representante) && <p className="text-xs text-slate-600 dark:text-slate-400">O representante tem a própria conta e vê o processo como {acao.parte.nome}; o que ele protocolar sai em nome da parte, assinado por ele.</p>}
                {faltaRep && <p role="status" className="text-xs text-amber-800 dark:text-amber-200">{faltaRep}</p>}
                <div>
                    <Label htmlFor="conv-email">E-mail para envio do convite</Label>
                    <Input id="conv-email" type="email" value={destinatario} onChange={(e) => setDestinatario(e.target.value)} placeholder={alvo?.email || 'Opcional: sem e-mail, você copia o link'} />
                </div>
            </div>
        );
        enviar = () => convidar(acao.idx, destinatario.trim() || alvo?.email || '',
            acao.novoRep ? { representante: { nome: valor.trim(), email: destinatario.trim(), ...(rep.qualidade ? { qualidade: rep.qualidade, inscricao: rep.inscricao.trim(), poderes: rep.poderes } : {}) } } : acao.representante ? { representante_idx: acao.representante_idx } : {});
    }
    if (tipo === 'tramitar' || tipo === 'devolver') {
        const devolver = tipo === 'devolver';
        titulo = devolver ? 'Devolver à secretaria com orientação' : acao.fase_id ? (paraEspera(acao.fase_id) ? 'Enviar para outra unidade e aguardar' : ehVolta(acao.fase_id) ? 'Encerrar a espera e devolver o processo' : 'Concluir a fase e enviar para outra unidade') : 'Enviar para outra unidade';
        const opcoes = estado.unidades.filter((u) => u.ativa && u.id !== p.unidade_atual);
        const passou = p.unidades_historico || [];
        // Devolver: a unidade que remeteu ao gabinete, ou a primeira secretaria.
        const origem = devolver ? ([...passou].reverse().find((id) => id !== p.unidade_atual && !unidadeDecide(estado.unidades.find((u) => u.id === id))) || opcoes.find((u) => unidadeExpede(u))?.id || '') : '';
        const destino = valor || acao.destino || origem || '';
        const uDest = estado.unidades.find((u) => u.id === destino);
        const recebem = uDest ? estado.membros.filter((m) => uDest.membros_uids.includes(m.uid)) : [];
        const faseNova = acao.fase_id ? p.fases.find((f) => f.id === acao.fase_id) : null;
        // Minutas com a unidade que remete; por padrão, todas seguem (ex.: a da assessoria para o gabinete).
        const minutasDaUnidade = minutas.filter((d) => d.unidade_origem === p.unidade_atual || (d.unidades_acesso || []).includes(p.unidade_atual));
        const elaboracao = p.fases.find((f) => f.id === p.fase_atual)?.elaboracao === true;
        const levarIds = elaboracao ? minutasDaUnidade.map((d) => d.id) : levar ?? minutasDaUnidade.map((d) => d.id);
        const orgaoAtual = estado.unidades.find((u) => u.id === p.unidade_atual)?.orgao_id || null;
        const outroOrgao = !!uDest && (uDest.orgao_id || null) !== orgaoAtual && (estado.orgaos || []).length > 0;
        const rot = (u) => `${nomeOrgao(estado, u.orgao_id) ? `${nomeOrgao(estado, u.orgao_id)} › ` : ''}${u.nome}${rotuloUnidade(u.tipo).toLowerCase() === u.nome.trim().toLowerCase() ? '' : ` (${rotuloUnidade(u.tipo).toLowerCase()})`}${u.id === acao.destino ? ' · indicada pelo rito' : passou.includes(u.id) ? ' · já passou por aqui' : ''}`;
        campo = (
            <div className="space-y-2">
                {faseNova && <p className="text-sm text-slate-700 dark:text-slate-300">A fase passa de <b>{p.fase_nome}</b> para <b>{faseNova.nome}</b> no mesmo ato.</p>}
                {faseNova && !paraEspera(faseNova.id) && avisoDispensa}
                {faseNova && notaEspera(faseNova.id)}
                {!devolver && minutasDaUnidade.length > 0 && (
                    <fieldset>
                        <legend className="text-sm font-medium mb-1">Minutas que seguem com o processo</legend>
                        {minutasDaUnidade.map((d) => (
                            <label key={d.id} className="flex items-start gap-2 text-sm">
                                <input type="checkbox" className="mt-1" checked={elaboracao || levarIds.includes(d.id)} disabled={elaboracao}
                                    onChange={(ev) => setLevar(ev.target.checked ? [...levarIds, d.id] : levarIds.filter((x) => x !== d.id))} />
                                <span>{d.titulo} <span className="text-xs text-slate-600 dark:text-slate-400">({d.tipo})</span></span>
                            </label>
                        ))}
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            {elaboracao ? 'Fase de elaboração: todas as minutas seguem com o processo, para quem revisa decidir o que vai aos autos. ' : ''}
                            A unidade de destino poderá ler, revisar, assinar e juntar. Sua unidade continua vendo a minuta.
                        </p>
                    </fieldset>
                )}
                <NativeSelect label="Destino" value={destino} onChange={setValor} options={[['', 'Escolha…'], ...opcoes.map((u) => [u.id, rot(u)])]} />
                {outroOrgao && <p className="text-sm text-indigo-800 dark:text-indigo-200">Remessa para outro órgão: de <b>{nomeOrgao(estado, orgaoAtual) || estado.orgao || 'entidade'}</b> para <b>{nomeOrgao(estado, uDest.orgao_id) || estado.orgao || 'entidade'}</b>. O termo de remessa registra os dois órgãos.</p>}
                {uDest && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        {recebem.length ? `Quem recebe: ${recebem.map((m) => m.nome).join(', ')}. Serão avisados por e-mail.` : 'Atenção: ninguém está lotado nessa unidade.'}
                    </p>
                )}
            </div>
        );
        exigeValor = !destino;
        if (devolver) { exigeTexto = true; rotuloTexto = 'Orientação para a secretaria (fica em destaque no processo até ser concluída)'; }
        else if (faseNova && !paraEspera(faseNova.id) && exigPendentes.length) { exigeTexto = true; rotuloTexto = 'Motivo da dispensa do que o rito exige'; }
        if (!devolver && faseNova && contraCondicao(faseNova.id)) {
            exigeTexto = true;
            rotuloTexto = `O rito leva a ${faseNova.nome} quando ${contraCondicao(faseNova.id)}. Motivo para seguir assim${exigPendentes.length ? ' e dispensar o que o rito exige' : ''}`;
        }
        if (!devolver && faseNova) bloqueio = (!paraEspera(faseNova.id) && (semConcluir || semDispensa)) || (contraCondicao(faseNova.id) && semDesvio) || null;
        enviar = () => mov('tramitar', { unidade_destino: destino, ...(devolver ? { orientacao: motivo } : { motivo }), ...(acao.fase_id ? { fase_id: acao.fase_id } : {}),
            ...(!devolver && levarIds.length ? { minutas: levarIds } : {}) }, devolver ? 'Processo devolvido com orientação' : 'Processo remetido');
    } else if (tipo === 'fase') {
        titulo = 'Mudar a fase';
        const sd = saidasDoProcesso(p);
        const noFluxo = [...sd.caminho, ...sd.esperas].map((f) => f.id);
        const comCond = faseDoProc ? saidasComCondicao(p.fases, faseDoProc, resp) : [];
        const indicada = comCond.filter((s) => s.indicada || s.padrao);
        const escolhida = valor || acao.fase_id || (indicada.length === 1 ? indicada[0].fase.id : '') || noFluxo[0] || '';
        const contra = !!escolhida && noFluxo.includes(escolhida) ? contraCondicao(escolhida) : null;
        const fora = !!escolhida && !noFluxo.includes(escolhida);
        const nomeFase = (id) => p.fases.find((f) => f.id === id)?.nome;
        const condicoes = p.fases.find((f) => f.id === p.fase_atual)?.condicoes || {};
        campo = (
            <div className="space-y-3">
                {noFluxo.length > 0 ? (
                    <fieldset>
                        <legend className="text-sm font-medium mb-2">Seguir o fluxo do rito</legend>
                        <div className="grid gap-2">
                            {noFluxo.map((id) => (
                                <button key={id} type="button" onClick={() => setValor(id)} aria-pressed={escolhida === id}
                                    className={`text-left rounded-md border px-3 py-2 text-sm ${escolhida === id ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950 dark:border-indigo-400' : 'border-slate-200 dark:border-slate-700 hover:border-indigo-300'}`}>
                                    <span className="font-medium">{nomeFase(id)}</span>
                                    {paraEspera(id) && <span className="ml-2 text-xs font-medium text-slate-600 dark:text-slate-300">Espera</span>}
                                    {ehVolta(id) && <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">Volta da espera</span>}
                                    {comCond.find((s) => s.fase.id === id)?.indicada && <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">Indicada pela resposta</span>}
                                    {comCond.find((s) => s.fase.id === id)?.padrao && <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">Saída padrão do rito</span>}
                                    {faseDoProc?.condicoes_regra?.[id] && <span className="block text-xs text-indigo-700 dark:text-indigo-300">Quando {textoCondicao(faseDoProc, faseDoProc.condicoes_regra[id], p.fases)}</span>}
                                    {condicoes[id] && <span className="block text-xs text-indigo-700 dark:text-indigo-300">Se {condicoes[id]}</span>}
                                    {p.fases.find((f) => f.id === id)?.orientacao && <span className="block text-xs text-slate-600 line-clamp-3 dark:text-slate-400" title={p.fases.find((f) => f.id === id).orientacao}>{p.fases.find((f) => f.id === id).orientacao}</span>}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                ) : <p className="text-sm text-slate-600 dark:text-slate-300">Esta é a fase final do rito.</p>}
                {!paraEspera(escolhida) && avisoDispensa}
                {notaEspera(escolhida)}
                <NativeSelect id="fase-fora" label="Ou ir para outra fase (fora do caminho previsto no rito, exige motivo)" value={fora ? escolhida : ''} onChange={(v) => setValor(v || '')}
                    options={[['', '—'], ...p.fases.filter((f) => f.id !== p.fase_atual && !noFluxo.includes(f.id)).map((f) => [f.id, f.nome])]} />
            </div>
        );
        if (fora) { exigeTexto = true; rotuloTexto = 'Motivo para sair do caminho previsto'; }
        if (exigPendentes.length && !paraEspera(escolhida)) { exigeTexto = true; rotuloTexto = fora ? 'Motivo para sair do caminho previsto e dispensar o que o rito exige' : 'Motivo da dispensa do que o rito exige'; }
        if (contra) {
            exigeTexto = true;
            rotuloTexto = `O rito leva a ${nomeFase(escolhida)} quando ${contra}. Motivo para seguir assim${exigPendentes.length ? ' e dispensar o que o rito exige' : ''}`;
        }
        exigeValor = !escolhida;
        if (escolhida) bloqueio = (!paraEspera(escolhida) && (semConcluir || semDispensa)) || ((fora || contra) && semDesvio) || null;
        enviar = () => mov('avancarFase', { fase_id: escolhida, motivo }, 'Fase alterada');
    } else if (tipo === 'atribuir') {
        titulo = 'Atribuir a uma pessoa da unidade';
        campo = <NativeSelect label="Responsável" value={valor} onChange={setValor} options={[['', 'Ninguém'], ...membros.map((m) => [m.uid, m.nome])]} />;
        enviar = () => mov('atribuir', { responsavel_uid: valor || null }, 'Atribuição registrada');
    } else if (tipo === 'situacao') {
        titulo = 'Alterar a situação';
        const status = valor || acao.status || '';
        campo = (
            <>
                <NativeSelect label="Situação" value={status} onChange={setValor} options={[['', 'Escolha…'], ...Object.entries(STATUS_ROTULO).filter(([k]) => k !== p.status && k !== 'excluido')]} />
                {status === 'arquivado' && avisoDispensa}
            </>
        );
        exigeValor = !status;
        bloqueio = semSituacao || (status === 'arquivado' && semDispensa) || null;
        enviar = () => mov('alterarStatus', { status, motivo }, 'Situação alterada');
    }
    else if (tipo === 'urgencia') {
        titulo = p.urgente ? 'Retirar a urgência' : 'Marcar como urgente';
        campo = <p className="text-sm text-slate-600 dark:text-slate-300">{p.urgente
            ? `Urgente desde ${dataHora(p.urgencia?.em)}, por ${p.urgencia?.por || 'alguém da equipe'}: ${p.urgencia?.motivo || ''}`
            : 'O processo passa a aparecer primeiro nas listas, com selo vermelho, e os avisos saem marcados como urgentes.'}</p>;
        exigeValor = false;
        enviar = () => mov('urgencia', { urgente: !p.urgente, motivo }, p.urgente ? 'Urgência retirada' : 'Processo marcado como urgente');
    }
    if (tipo === 'situacao' || tipo === 'urgencia') { exigeTexto = true; rotuloTexto = 'Motivo'; }
    const diasInvalidos = (tipo === 'prazo' || tipo === 'ajustarPrazo') && !(Number(dias) >= 1);
    const semTexto = tipo === 'atribuir' || tipo === 'juntar' || tipo === 'guardar' || tipo === 'convidar' || tipo === 'pedirAssinatura';
    const glossa = tipo === 'juntar' ? 'juntada' : tipo === 'tramitar' || tipo === 'devolver' ? 'remessa' : null;
    // O que falta para confirmar, dito em palavras (o botão apagado sozinho não explica).
    const semEscolha = exigeValor && !valor && !acao?.destino && !acao?.fase_id && !acao?.status && tipo !== 'devolver';
    const falta = [
        semEscolha && (tipo === 'tramitar' ? 'escolha o destino' : tipo === 'fase' ? 'escolha a fase' : 'faça a escolha acima'),
        diasInvalidos && 'informe os dias (1 ou mais)',
        !semTexto && exigeTexto && !motivo.trim() && `preencha "${rotuloTexto.split(' (')[0]}"`,
        tipo === 'devolverMinuta' && motivo.trim() && motivo.trim().length < 10 && 'escreva ao menos 10 caracteres',
    ].filter(Boolean);
    const impedido = ocupado || !!bloqueio || falta.length > 0;
    const confirmar = async () => {
        if (impedido || await enviar() === false) return;
        setValor(''); setMotivo(''); setDestinatario(''); setVisivel('sim'); setResolve(''); setAtende(null); setLevar(null); setRep({ qualidade: '', inscricao: '', poderes: false });
    };

    return (
        <Dialog open={!!acao} onOpenChange={(o) => !o && reset()}>
            <DialogContent onOpenAutoFocus={glossa ? focoSemAjuda : undefined} onInteractOutside={(e) => { if (motivo.trim()) e.preventDefault(); }} className={`max-h-[92vh] overflow-y-auto w-[calc(100vw-1rem)] sm:w-full ${largo ? 'max-w-4xl' : ''}`}>
                <DialogHeader><div className="flex items-start justify-center gap-1 pr-6 sm:justify-start"><DialogTitle>{titulo}</DialogTitle>{glossa && <AjudaTermo id={glossa} />}</div></DialogHeader>
                <div className="space-y-3">
                    {campo}
                    {(tipo === 'fase' || tipo === 'tramitar') && !acao?.correcao && faseDoProc?.juntada_conjunta && minutas.length > 0 && (
                        <p role="note" className="text-sm rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950 px-3 py-2">
                            {minutas.length === 1 ? `A minuta "${minutas[0].titulo}" ainda não foi aprovada` : `${minutas.length} minutas ainda não foram aprovadas`}: se o processo seguir agora, {minutas.length === 1 ? 'ela continua' : 'elas continuam'} como minuta, fora dos autos. Para aprovar, feche e use Aprovar e juntar ou {rotuloFinalizar(faseDoProc)}.
                        </p>
                    )}
                    {bloqueio && <p role="alert" className="text-sm rounded-md border border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100 px-3 py-2">{bloqueio}</p>}
                    {!semTexto && (
                        <div><Label htmlFor="acao-motivo">{rotuloTexto}{exigeTexto ? ' (obrigatório)' : ''}</Label><Textarea id="acao-motivo" rows={3} value={motivo} aria-required={exigeTexto || undefined} onChange={(e) => setMotivo(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirmar(); } }} /></div>
                    )}
                    <p className="text-xs text-slate-600 dark:text-slate-400">Fica registrado na linha do tempo com seu nome, data e hora.</p>
                </div>
                {!bloqueio && falta.length > 0 && <p id="acao-falta" role="status" className="text-xs text-amber-800 dark:text-amber-300">Para confirmar: {falta.join('; ')}.</p>}
                <DialogFooter className="flex-row flex-wrap gap-2 max-sm:[&>button]:flex-1">
                    {rodape}
                    <Button variant="outline" onClick={reset}>Cancelar</Button>
                    <Button disabled={impedido} aria-describedby={falta.length ? 'acao-falta' : undefined} title="Atalho: Ctrl+Enter no campo de texto" onClick={confirmar}>
                        {ocupado && <Loader2 className="w-4 h-4 animate-spin mr-2" />} {tipo === 'resolver' ? 'Registrar a decisão' : 'Confirmar'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** Corrige a descrição e os campos próprios do tipo; o que mudou vai para o histórico. */
function EditarDados({ p, tipo, origens, foco, ocupado, onFechar, onSalvar }) {
    // Obrigatório criado depois da autuação não trava a correção (espelho do servidor).
    const form = formParaCorrecao(formularioDe(tipo), p.campos || [], p.descricao || '');
    // Veio de "Preencher": leva direto ao campo que falta.
    useEffect(() => {
        if (!foco) return undefined;
        const t = setTimeout(() => document.getElementById(`ed-cp-${foco}`)?.focus(), 120);
        return () => clearTimeout(t);
    }, [foco]);
    const [f, setF] = useState(() => ({
        assunto: p.assunto || '', descricao: p.descricao || '', sigilo: p.sigilo || 'normal', unidade_id: '', urgente: false, motivo_urgencia: '',
        origem: { tipo: p.origem?.tipo || '', ...(p.origem?.nome ? { nome: p.origem.nome } : {}), descricao: p.origem?.descricao || '', ...(p.origem?.ref ? { ref: p.origem.ref } : {}) },
        partes: partesParaCorrecao(p.partes), campos: valoresDe(p.campos, form),
    }));
    const [motivo, setMotivo] = useState('');
    const { pedido, retifica } = pedidoDeCorrecao(p, f, form);
    // Dado da autuação que não foi mexido não é cobrado pela regra nova do tipo (como no servidor).
    const solto = Object.fromEntries(['assunto', 'origem', 'partes'].filter((k) => !(k in pedido)).map((k) => [k, 'opcional']));
    const falta = [
        ...faltando({ ...form, ...solto }, f),
        ...(retifica && motivo.replace(/[^\p{L}]/gu, '').length < 5 ? ['Informe o motivo da retificação (ao menos 5 letras)'] : []),
    ];
    // Campos que o tipo deixou de ter continuam gravados, só para leitura.
    const antigos = (p.campos || []).filter((c) => !form.campos.some((d) => d.id === c.id));
    return (
        <Dialog open onOpenChange={(o) => !o && onFechar()}>
            <DialogContent className="max-w-2xl p-0 gap-0 flex flex-col max-h-[90vh] overflow-hidden max-sm:max-w-none max-sm:w-screen max-sm:h-[100dvh] max-sm:max-h-none max-sm:rounded-none">
                <DialogHeader className="px-4 pt-4 pr-12 pb-3 sm:px-6">
                    <DialogTitle>Corrigir dados ou retificar a autuação</DialogTitle>
                    <DialogDescription>Descrição e campos: a correção fica no histórico. Assunto, origem, sigilo e partes: é uma retificação, pede o motivo e gera termo nos autos.</DialogDescription>
                </DialogHeader>
                <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 pb-4 space-y-4">
                    <FormularioAutuacao prefixo="ed" retificar form={form} f={f} setF={setF} tipo={tipo || null} origens={origens} />
                    {antigos.length > 0 && (
                        <div className="rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 p-3">
                            <p className="text-xs text-slate-600 dark:text-slate-400 mb-2">Campos que este tipo de processo não usa mais (mantidos como foram gravados)</p>
                            <DadosCampos campos={antigos} />
                        </div>
                    )}
                    <div>
                        <Label htmlFor="ed-motivo">{retifica ? <>Motivo da retificação<span className="text-red-600 dark:text-red-400" aria-hidden> *</span></> : 'Motivo da alteração'}</Label>
                        <Input id="ed-motivo" className="mt-1" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={retifica ? 'Ex.: nome da parte grafado errado na autuação' : 'Opcional'}
                            aria-required={retifica || undefined} />
                    </div>
                    {retifica && <p className="text-xs text-slate-600 dark:text-slate-400">A retificação fica nos autos como "Termo de retificação da autuação", visível só à equipe. As partes veem o assunto e os nomes já corrigidos.</p>}
                    {falta.length > 0 && <p className="text-sm text-amber-800 dark:text-amber-300" role="status">Para salvar: {falta.join('; ')}.</p>}
                </div>
                <DialogFooter className="border-t border-slate-200 dark:border-slate-700 px-4 pt-3 sm:px-6 flex-row justify-end gap-2 sm:space-x-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <Button variant="outline" onClick={onFechar}>Cancelar</Button>
                    <Button disabled={ocupado || falta.length > 0} onClick={() => onSalvar({ descricao: f.descricao, campos: f.campos, motivo, ...pedido })}>
                        {ocupado && <Loader2 className="w-4 h-4 animate-spin mr-2" />} {retifica ? 'Retificar' : 'Salvar'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
