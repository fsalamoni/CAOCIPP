import * as admin from '../shared/admin';
import { Representacao, nomeQualificado, sanitizeRepresentacao } from '../shared/representacao';
import { randomBytes } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import {
    CalendarioOrgao, Contagem, Fase, MAX_ITENS, sanitizeCalendario, MAX_PRAZO_DIAS, MAX_TEXTO_LONGO, Pendencia, Prazo, calcularVencimento, derivados,
    hojeBrasil, lotacoesDe, MAX_MINUTAS_REMESSA, MIN_MOTIVO_CORRECAO, destinoDaCorrecao, minutaAcessivel, podeAgir, podeExcluirProcesso, podeVer, saidaAutomatica, saidasDoProcesso, Espera, Origem, RefOrigem, ehParte, sanitizeOrigem, sha256, texto, unidadeDecide, verificarCadeia,
} from '../shared/secretaria';
import { auditar } from './config';
import { ACOES_EM_BLOCO, dadosDoBloco, idsDoBloco } from './emBloco';
import { eventosSemEfeito, extrasDoEvento, numerarEventos, urgentesPrimeiro } from '../shared/autos';
import {
    Consolidacao, Cumpridas, ItemCertidao, MAX_ITEM_CERTIDAO, RegraAcao, cabeNaCertidao, textoDoItem, acoesObrigatoriasPendentes, camposAoEntrarNaFase, destinoDaAcao,
    destinoDoMovimento, deveEmitir, grupoDe, marcasDoDestino, marcasNaFase, mudancaNaCertidao, partesVeem, pedidoDaAcao, documentosQueFaltam, textoCertidao,
    aberturaCertidao, tituloCertidao, visivelCertidao, acaoAtiva, derivadoPendente, condicaoAtendida, respondeNaRodada, respostaDaAcao, respostasDaAcao, respostasDaFase, textoDaCondicao, Condicao,
} from '../shared/exigencias';
import { podeQuem, podeReserva, textoQuem, textoReserva } from '../shared/permissoesFase';
import { RESULTADOS_DISPUTA } from '../shared/certames';
import { responsavelPelaFase } from '../shared/efeitosFase';
import { encerrarPrazosDaFase, marcasDoPrazo, prazosDasAcoes } from '../shared/prazosFase';
import { RESPOSTAS, encerrarComunicacoesDaFase, faseQueEspera, situacaoDaResposta } from '../shared/comunicacaoRito';
import { ajustarComunicacao, ajustarPrazo } from '../shared/ajustePrazo';
import { ACOES_SALA, acaoSalaAudiencia } from './audienciaSala';
import { ACOES_CERTAME, acaoCertame } from './certames';
import { Audiencia, aplicarAudiencia, designadaDe, nomeDaAudiencia, audienciasFuturas, dadosDaAudiencia, textoDaAudiencia } from '../shared/audiencias';
import { apurar, dadosDoJulgamento, textoDoJulgamento } from '../shared/julgamento';
import { sendEmail } from '../shared/email';
import {
    CampoExigido, CampoValor, nomeDoPolo, Formulario, POLOS, ParteGravada, TipoCampo, camposExigidos, camposFaltando, dadoDoFormulario, formParaCorrecao, diferencasCampos, formularioDe, retificarPartes, validarCampos, validarPadrao, valorDe, valorTexto,
} from '../shared/camposProcesso';
import { chaveContador, faltasCodigo, formatarNumero, identificadorSemNumero, numeracaoDe, numeracaoTipoDe } from '../shared/numeracao';
import { informacaoVisivel, informacoesDoAndamento, semReservado } from '../shared/informacoes';
import { COLECAO, MODULOS, Modulo, ROTULO_MODULO, Ref, ehInterno, ehModuloOrigem, idEscolhido, integracoesDe, lerFlags, TipoPagina, refDe, refDePagina, refsDoFormulario, refsFechadas, resolverRegistro, vinculosDe } from '../shared/modulos';
import { ModuloSituacao, SituacaoRegistro, chaveDoRegistro, mudancasDaPagina, mudancasDaParceria, mudancasDaSituacao, registroDoProcesso } from '../shared/situacaoRegistro';
import { phasesReachedUpTo, validateRecordValues } from '../customEntities/schema';
import type { EntityTypeDef, FieldDef } from '../customEntities/schema';
import { AoRegistro, CAMPOS_CRIACAO, ModuloPainel, NOME_CRIACAO, camposParaModulo, camposParaPagina, defDaCriacao, docDoModulo, paresDaAcao } from '../shared/painelModulos';
import { CriaRegistro, DadosDaAutuacao, PaginaDef, faseDoRegistro, sanitizeCriaRegistro, valoresDoRegistro } from '../shared/registroCriado';
import { historyEntryId } from '../shared/history';
import { ativoNoOrgao, colunaDaFase, configDe, documentosDesligados, ocultoNasListasDoPE } from '../shared/fluxoRecursal';
import { formatPersonName } from '../shared/normalization';
import { fireOrgWebhook } from '../shared/webhooks';
import { avisarPartesDoMovimento } from './portalAvisos';
import { ampliarListas, importarLote } from './importarFluxo';
import { nomeOrgao } from '../shared/orgaos';
import { julgamentoPendente } from '../shared/sessoes';
import { lerOrgaos } from './orgaos';
import { COL_ANOTACOES, COL_SESSOES, acaoAnotacao, acaoSessao, leiturasDoProcesso, registrarLeitura } from './sessoes';
import { COL_CERTAMES } from './certames';
import { avisarCorrecaoMinuta, avisarEntradaNaFase, avisarMinuta, avisarPendencia, avisarUnidadeRecebeu, lotacoesAtivas } from './avisosEquipe';
import { acertarAcoesDoRito, configComunicacoes, expedir, tornarSemEfeito } from './comunicacoes';
import { ItemObrigacao, prazosDoCronograma, quitado, resumoDoCronograma, sanitizeObrigacoes, textoDaQuitacao } from '../shared/cronograma';
import { CampoDoProcesso, camposParaLigar, camposPelaAcao, chaveDoValor, ligada, passosPeloProcesso } from '../shared/doProcesso';
import {
    COL, REGION, atorDe, carregarContexto, contextoDoSistema, conferirVersao, erroUsuario, exigirAdmin, exigirAprovar, exigirAuth, exigirPosse, lerProcesso,
    equipeLe, julgadorLe, nomeUnidade, registrarInternos, registrarMovimento,
    comSinal,
} from './context';

/**
 * Processos da Secretaria: autuação, consulta, tramitação entre unidades,
 * atribuição a uma pessoa, avanço de fase e situação (sobrestar, arquivar,
 * reativar). Toda mudança grava um movimento encadeado por hash.
 */

interface ProcRequest {
    organizationId: string;
    action: 'listar' | 'obter' | 'autuar' | 'tramitar' | 'atribuir' | 'avancarFase' | 'alterarStatus'
        | 'abrirPendencia' | 'resolverPendencia' | 'abrirPrazo' | 'abrirCronograma' | 'encerrarPrazo' | 'prorrogarPrazo' | 'devolverPrazo' | 'convidarParte' | 'revogarParte'
        | 'marcarAcao' | 'concluirOrientacao' | 'contadores' | 'alterarDados' | 'urgencia' | 'expedirComunicacao' | 'tornarSemEfeito'
        | 'excluir' | 'restaurar' | 'excluidos' | 'excluirDefinitivo' | 'emitirCertidao' | 'vinculados' | 'indice' | 'devolverMinuta' | 'listarFluxo' | 'importarLote' | 'ampliarListas' | 'emBloco';
    /** devolverMinuta: a minuta que volta para correção e o que corrigir (fica na minuta e no registro interno, nunca nos autos). */
    docId?: string;
    correcao?: string;
    /** excluirDefinitivo: o número do processo, digitado por quem confirma. */
    confirmacao?: string;
    /** Comunicação a expedir (espécie, texto, destinatários, prazo, meio). */
    comunicacao?: unknown;
    comunicacao_id?: string;
    /** Urgência: na autuação (com `motivo_urgencia`) e na ação `urgencia` (com `motivo`). */
    urgente?: boolean;
    motivo_urgencia?: string;
    origem?: { tipo?: string; descricao?: string; ref?: { modulo?: unknown; id?: unknown } };
    /** vinculados: registro (de outro módulo ou 'pe') cujos processos se procuram. */
    modulo?: string;
    /** tramitar: minutas que seguem com o processo para a unidade de destino. */
    minutas?: string[];
    // listar paginado (sem `limite`, devolve até 1000 como antes)
    limite?: number;
    cursor?: number;
    // ações da fase (caixas de marcar) e orientação do gabinete ao devolver
    acao_idx?: number;
    feita?: boolean;
    /** marcarAcao: o dado que a ação pede (texto, número, data, escolha, sim ou não). */
    valor?: unknown;
    orientacao?: string;
    // portal das partes
    parte_idx?: number;
    email?: string;
    /** Convite a um representante novo da parte ({ nome, email? }). */
    representante?: unknown;
    /** Convite de novo ou revogação de um representante já listado. */
    representante_idx?: number;
    // pendências e prazos
    interrompe?: boolean;
    pendencia_id?: string;
    resolucao?: string;
    dias?: number;
    contagem?: string;
    destinatario?: string;
    prazo_id?: string;
    resultado?: string;
    id?: string;
    version?: number;
    escopo?: 'caixa' | 'todos';
    // autuar
    assunto?: string;
    descricao?: string;
    rito_id?: string;
    tipo_id?: string;
    unidade_id?: string;
    sigilo?: string;
    partes?: unknown;
    /** Valores dos campos próprios do tipo de processo: { id do campo: valor }. */
    campos?: unknown;
    // movimentações
    unidade_destino?: string;
    responsavel_uid?: string | null;
    fase_id?: string;
    status?: string;
    motivo?: string;
}

const CONVITE_DIAS = 7;
const MAX_LISTA = 5000;
/** Documentos lidos por vez no painel do Fluxo Recursal (memória da função). */
const LOTE_FLUXO = 300;
/** Caracteres do último andamento nas listas (o texto inteiro fica nos autos). */
const MAX_DESCRICAO_LISTA = 200;
/** Campos que o resumo das listas lê (tudo menos a cópia do rito, `fases`). */
const CAMPOS_RESUMO = ['numero', 'assunto', 'status', 'sigilo', 'urgente', 'urgencia', 'fase_atual', 'unidade_atual', 'unidades_historico',
    'partes_uids', 'responsavel_uid', 'rito_id', 'rito_versao', 'rito_nome', 'tipo_id', 'tipo_nome', 'ultimo_movimento', 'version',
    'pendencias_abertas', 'fase_suspensa', 'espera', 'proximo_vencimento', 'prazos', 'comunicacoes_aguardando', 'autuado_em', 'campos',
    'partes', 'pendencias', 'recebido_em', 'assinaturas_pendentes', 'orientacao', 'sessao', 'updated_at'];
/** Campos do caso que o painel do Fluxo Recursal lê (tudo menos a cópia do rito e os autos). */
const CAMPOS_PAINEL = ['numero', 'assunto', 'status', 'urgente', 'fase_atual', 'fase_suspensa', 'espera', 'unidade_atual', 'unidades_historico',
    'sigilo', 'partes_uids', 'responsavel_uid', 'tipo_id', 'version', 'recebido_em', 'autuado_em', 'proximo_vencimento', 'campos', 'rito_id', 'rito_versao'];
const APP_URL = process.env.APP_URL || 'https://sigo-caocipp.web.app';
const escapar = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const MAX_PARTES = 50;
const MAX_REPRESENTANTES = 5;

/** Quantos números já usados a autuação pula antes de desistir. */
const MAX_PULOS = 200;

function sanitizePartes(input: unknown, polos: readonly string[] = POLOS) {
    const lista = Array.isArray(input) ? input.slice(0, MAX_PARTES) : [];
    const reserva = polos.includes('interessado') ? 'interessado' : polos[0];
    return lista
        .map((x) => {
            const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
            if (o.polo !== undefined && o.polo !== '' && !polos.includes(String(o.polo))) {
                throw new HttpsError('invalid-argument', `O polo "${String(o.polo).slice(0, 20)}" não é aceito neste tipo de processo`);
            }
            const polo = typeof o.polo === 'string' && polos.includes(o.polo) ? o.polo : reserva;
            return { nome: texto(o.nome), documento: texto(o.documento, 30), email: texto(o.email, 120), polo };
        })
        .filter((p) => p.nome);
}

/** O que o rito exige na fase atual e ainda falta: documentos, ações obrigatórias e campos a preencher. */
function exigenciasAbertas(proc: admin.firestore.DocumentData, form?: Formulario | null) {
    const fase = ((proc.fases || []) as Fase[]).find((f) => f.id === proc.fase_atual);
    const exigidos = ((proc.campos_exigidos || {}) as Record<string, CampoExigido[]>)[String(proc.fase_atual)];
    return [
        ...documentosQueFaltam(fase, proc.exigencias_cumpridas as Cumpridas | undefined, respostasDaFase(proc)),
        ...acoesObrigatoriasPendentes(fase, (proc.acoes_feitas || {})[String(proc.fase_atual)], respostasDaFase(proc)),
        ...camposFaltando(exigidos, proc.campos as CampoValor[] | undefined, form).map((x) => ({ descricao: `Preencher "${x.rotulo}"` })),
    ];
}

/**
 * Sair da fase com exigência em aberto: sem motivo, recusa; com motivo, a
 * dispensa fica no movimento (e nos autos). Devolve o que foi dispensado.
 */
/** Texto da condição para mensagens: "Decisão" for Deferido ou Parcial (com as fases, diz de qual fase é a resposta). */
const textoCondicao = (f: Fase | undefined, c: Condicao, fases?: unknown): string => textoDaCondicao(f, c, (Array.isArray(fases) ? fases : undefined) as Fase[] | undefined);

/**
 * O que o rito faz ao trocar de fase (ou na autuação, sem fase de origem):
 * encerra o prazo automático da fase que sai, abre o da fase que entra,
 * muda a urgência e o sigilo, tira ou designa o responsável, abre a pendência
 * ao decisor e os prazos das ações. Vai no mesmo movimento da mudança: `texto`
 * completa a descrição (só o que as partes podem ler: a urgência), `interno`
 * vai num registro só da equipe logo depois (prazos internos, responsável,
 * sigilo, pendência), `campos` vai para o processo e `pendencia` é o texto da
 * que foi aberta (para o aviso a quem decide). `para` null: só encerra
 * (arquivamento).
 */
export interface OpcoesEfeitos {
    /** Volta da espera: a fase é retomada como estava, sem designar de novo nem reabrir a pendência dela. */
    retomada?: boolean;
    /** Quem a fase designa, já procurado entre os lotados na unidade que fica com o processo (ver `designadoPelaFase`). */
    designacao?: Designacao | null;
}
export interface Designacao { uid?: string; nome?: string; nota: string }

export function efeitosDaMudanca(
    proc: admin.firestore.DocumentData, deId: string | null, para: Fase | null, calendario: CalendarioOrgao | undefined, quem: string, opts: OpcoesEfeitos = {},
): { texto: string; interno: string[]; campos: Record<string, unknown>; pendencia?: string } {
    const hoje = hojeBrasil();
    const agora = new Date().toISOString();
    const frases: string[] = [];
    const interno: string[] = [];
    const antes = (proc.prazos || []) as Prazo[];
    const saida = encerrarPrazosDaFase(antes, deId, hoje, quem);
    let prazos = saida.prazos;
    interno.push(...saida.notas);
    const dias = Number(para?.prazo_dias);
    if (para?.prazo_auto && !para.ao_entrar?.arquivar && Number.isInteger(dias) && dias > 0 && dias <= MAX_PRAZO_DIAS && prazos.length < MAX_ITENS) {
        const contagem: Contagem = para.prazo_contagem === 'corridos' ? 'corridos' : 'uteis';
        const vence = calcularVencimento(hoje, dias, contagem, calendario);
        prazos = [...prazos, {
            id: randomBytes(10).toString('hex'), descricao: `Fase ${para.nome}`, fase_id: para.id, dias, contagem, inicio: hoje, vence_em: vence,
            status: 'aberto', aberto_em: agora, aberto_por: quem, automatico: true, ...marcasDoPrazo(para),
        }];
        interno.push(`Prazo interno da fase aberto: ${dias} dias ${contagem === 'uteis' ? 'úteis' : 'corridos'}, vence em ${vence.split('-').reverse().join('/')}.`);
    }
    const campos: Record<string, unknown> = {};
    // Saída da fase (salvo para a espera, que volta a ela como estava): as comunicações da rodada deixam de contar.
    const comSaida = para?.espera ? null : encerrarComunicacoesDaFase(proc.comunicacoes, deId);
    if (comSaida) campos.comunicacoes = comSaida;
    if (deId && !para?.espera && !opts.retomada && proc.aguarda_resposta === true) campos.aguarda_resposta = false;
    const ae = para?.ao_entrar;
    if (para && ae?.urgente && proc.urgente !== true) {
        campos.urgente = true;
        campos.urgencia = { motivo: `Regra da fase ${para.nome}`, por: quem, em: agora };
        frases.push('Tramitação urgente pela regra da fase.');
    }
    // Na autuação não há urgência anterior a tirar: vale o que quem autua (ou o tipo) disse.
    if (ae?.sem_urgencia && deId && proc.urgente === true) {
        campos.urgente = false;
        campos.urgencia = FieldValue.delete();
        frases.push('Urgência retirada pela regra da fase.');
    }
    if (ae?.sigilo && (proc.sigilo === 'restrito' ? 'restrito' : 'normal') !== ae.sigilo) {
        campos.sigilo = ae.sigilo;
        interno.push(`Sigilo do processo alterado para ${ae.sigilo} pela regra da fase.`);
    }
    const antesPend = (proc.pendencias || []) as Pendencia[];
    let pendencias = antesPend;
    let pendencia: string | undefined;
    if (para && !opts.retomada) {
        if (ae?.sem_responsavel && proc.responsavel_uid) {
            campos.responsavel_uid = null;
            interno.push('Responsável designado retirado pela regra da fase.');
        }
        const d = opts.designacao;
        if (d?.uid && d.uid !== proc.responsavel_uid) {
            campos.responsavel_uid = d.uid;
            interno.push(`Responsável designado pela regra da fase: ${d.nome || 'pessoa lotada na unidade'}.`);
        } else if (d && !d.uid) interno.push(d.nota);
        if (ae?.pendencia && !ae.arquivar && pendencias.length < MAX_ITENS) {
            const interrompe = ae.pendencia_interrompe === true;
            pendencias = [...pendencias, {
                id: randomBytes(10).toString('hex'), tipo: 'manual', descricao: ae.pendencia, interrompe,
                status: 'aberta', aberta_em: agora, aberta_por: `Regra da fase ${para.nome}`,
            }];
            pendencia = ae.pendencia;
            interno.push(`Pendência aberta para o decisor pela regra da fase: ${ae.pendencia}${interrompe ? ' (fase interrompida)' : ''}.`);
        }
    }
    // Prazos das ações da fase que entra: os que já valem (na retomada, o que foi feito continua feito).
    if (para && !ae?.arquivar) {
        const depois = { ...proc, ...campos, prazos, fase_atual: para.id, ...(opts.retomada ? {} : camposAoEntrarNaFase(proc, para.id)) };
        const pa = prazosDasAcoes(depois, para, hoje, agora, calendario, quem, () => randomBytes(10).toString('hex'));
        if (pa) {
            prazos = pa.prazos;
            interno.push(...pa.notas);
        }
    }
    if (prazos !== antes || pendencias !== antesPend) {
        Object.assign(campos, { ...(prazos !== antes ? { prazos } : {}), ...(pendencias !== antesPend ? { pendencias } : {}), ...derivados(pendencias, prazos) });
    }
    return { texto: frases.length ? ` ${frases.join(' ')}` : '', interno, campos, ...(pendencia ? { pendencia } : {}) };
}

/**
 * Quem a fase designa como responsável ao entrar, entre os lotados na unidade
 * que fica com o processo, com o nome (para o registro interno e para o
 * registro ligado). Null: a fase não designa.
 */
async function designadoPelaFase(c: Ctx, fase: Fase | null | undefined, unidade: admin.firestore.DocumentData | undefined): Promise<Designacao | null> {
    // Só quem ainda é membro ativo: quem saiu e continua lotado não é designado.
    const d = responsavelPelaFase(fase?.ao_entrar, unidade ? await lotacoesAtivas(c.db, c.orgId, lotacoesDe(unidade)) : [], c.ctx.uid);
    if (!d?.uid) return d;
    if (d.uid === c.ctx.uid) return { ...d, nome: c.userName };
    const m = (await c.db.collection('userOrganizations').doc(`${d.uid}_${c.orgId}`).get()).data();
    return { ...d, nome: formatPersonName(String(m?.user_name || m?.user_email || 'pessoa lotada na unidade')) };
}

/** O que a fase fez sozinha e só interessa à equipe: registro interno, sem termo, fora do portal. */
const SEM_EFEITOS: ReturnType<typeof efeitosDaMudanca> = { texto: '', interno: [], campos: {} };

type Ctx = Awaited<ReturnType<typeof carregarContexto>>;
/** Registro de outro módulo cuja situação o rito conduz, ou por que ele não pode ser conduzido. */
type RegistroAchado = { ref: admin.firestore.DocumentReference; doc: admin.firestore.DocumentData; modulo: ModuloSituacao; numero: string; tipo?: admin.firestore.DocumentData; rotulo?: string };
type RegistroLido = RegistroAchado | { falta: string };
const SEM_REGISTROS = new Map<string, RegistroLido>();

/**
 * Lê, dentro da transação e antes de qualquer escrita, o registro ligado de
 * cada módulo que alguma fase do rito conduz (`situacao_registro`). Rito sem
 * essa regra não lê nada.
 */
async function lerRegistrosDoRito(tx: admin.firestore.Transaction, c: Ctx, proc: admin.firestore.DocumentData): Promise<Map<string, RegistroLido>> {
    const regras = ((proc.fases || []) as Fase[]).map((f) => f.situacao_registro).filter((s): s is NonNullable<Fase['situacao_registro']> => !!s?.modulo);
    if (!regras.length) return SEM_REGISTROS;
    const ligadas = integracoesDe(c.org, await lerFlags(c.db));
    const lidos = new Map<string, RegistroLido>();
    const paginas = [...new Set(regras.filter((s) => s.modulo === 'paginas').map((s) => String(s.pagina)))];
    if (paginas.length) await lerPaginasDoRito(tx, c, proc, paginas, ligadas.paginas, lidos);
    for (const m of [...new Set(regras.map((s) => s.modulo))].filter((x): x is Exclude<ModuloSituacao, 'paginas'> => x !== 'paginas')) {
        const nome = ROTULO_MODULO[m];
        const alvo = registroDoProcesso(proc, m);
        if (!ligadas[m]) lidos.set(m, { falta: `a integração com ${nome} está desligada` });
        else if ('falta' in alvo) lidos.set(m, { falta: alvo.falta === 'varios' ? `o processo tem mais de um registro de ${nome} ligado e não nasceu de nenhum deles` : `o processo não tem registro de ${nome} ligado` });
        else {
            const ref = c.db.collection(COLECAO[m]).doc(alvo.id);
            const d = (await tx.get(ref)).data();
            if (!d || d.organization_id !== c.orgId) lidos.set(m, { falta: `o registro de ${nome} ligado não existe mais` });
            else if (d.anonymized === true) lidos.set(m, { falta: `o registro de ${nome} ligado foi anonimizado` });
            else lidos.set(m, { ref, doc: d, modulo: m, numero: refDe(m, alvo.id, d).numero });
        }
    }
    return lidos;
}

/**
 * Páginas próprias que o rito conduz: de cada página, o registro de onde o
 * processo nasceu ou o único dela ligado ao processo, com o tipo (as fases e as
 * regras de transição). Chave `paginas:<id do tipo>`.
 */
async function lerPaginasDoRito(
    tx: admin.firestore.Transaction, c: Ctx, proc: admin.firestore.DocumentData, paginas: string[], ligada: boolean, lidos: Map<string, RegistroLido>,
): Promise<void> {
    const nome = ROTULO_MODULO.paginas;
    if (!ligada) {
        for (const p of paginas) lidos.set(`paginas:${p}`, { falta: `a integração com ${nome} está desligada` });
        return;
    }
    const origem = proc.origem?.ref?.modulo === 'paginas' ? String(proc.origem.ref.id || '') : '';
    // O registro que a autuação criou vale logo depois da origem, mesmo com outros da página ligados.
    const criado = proc.registro_criado?.modulo === 'paginas' ? String(proc.registro_criado.id || '') : '';
    // ponytail: lê até 20 registros de páginas ligados ao processo; além disso a regra não acha o registro e avisa.
    const ids = [...new Set([origem, criado, ...(Array.isArray(proc.vinculos) ? proc.vinculos : []).map(String).filter((v) => v.startsWith('paginas:')).map((v) => v.slice(8))])]
        .filter((id) => /^[A-Za-z0-9_-]{1,128}$/.test(id)).slice(0, 20);
    const docs: Array<{ ref: admin.firestore.DocumentReference; d: admin.firestore.DocumentData }> = [];
    for (const id of ids) {
        const ref = c.db.collection(COLECAO.paginas).doc(id);
        const d = (await tx.get(ref)).data();
        if (d && d.organization_id === c.orgId) docs.push({ ref, d });
    }
    for (const p of paginas) {
        const chave = `paginas:${p}`;
        const tipo = /^[A-Za-z0-9_-]{1,128}$/.test(p) ? (await tx.get(c.db.collection('entityTypes').doc(p))).data() : undefined;
        if (!tipo || tipo.organization_id !== c.orgId) { lidos.set(chave, { falta: 'a página própria não existe mais' }); continue; }
        const plural = String(tipo.label_plural || tipo.label_singular || nome);
        const daPagina = docs.filter((x) => x.d.entity_type_id === p);
        const alvo = daPagina.find((x) => x.ref.id === origem) || daPagina.find((x) => x.ref.id === criado) || (daPagina.length === 1 ? daPagina[0] : null);
        if (!alvo) lidos.set(chave, { falta: daPagina.length ? `o processo tem mais de um registro de ${plural} ligado e não nasceu de nenhum deles` : `o processo não tem registro de ${plural} ligado` });
        else lidos.set(chave, { ref: alvo.ref, doc: alvo.d, modulo: 'paginas', numero: refDePagina(alvo.ref.id, alvo.d, tipo).numero, tipo, rotulo: String(tipo.label_singular || 'Registro') });
    }
}

/** O registro para onde a ação leva o dado ("Leva ao painel"): o mesmo que o rito conduziria nesse módulo. */
async function lerRegistroDaAcao(tx: admin.firestore.Transaction, c: Ctx, proc: admin.firestore.DocumentData, ao: AoRegistro): Promise<RegistroLido> {
    const regra = { modulo: ao.modulo, ...(ao.pagina ? { pagina: ao.pagina } : {}), ao_entrar: 'x' } as SituacaoRegistro;
    const lidos = await lerRegistrosDoRito(tx, c, { ...proc, fases: [{ situacao_registro: regra }] });
    return lidos.get(chaveDoRegistro(regra)) || { falta: 'o registro ligado não foi lido' };
}

/**
 * "Leva ao painel": grava no registro ligado o dado que a ação registrou, na
 * mesma transação do ato, com uma entrada no histórico do registro. Devolve as
 * notas do registro interno (o que foi levado e o que ficou de fora).
 */
function levarAoRegistro(
    tx: admin.firestore.Transaction, c: Ctx, r: RegistroLido | null, ao: AoRegistro, dado: { tipo: string; rotulo: string; valor: unknown },
    proc: admin.firestore.DocumentData, fase: Fase, acao: string,
): string[] {
    if (!r) return [];
    const nome = ao.modulo === 'paginas' ? ROTULO_MODULO.paginas : ROTULO_MODULO[ao.modulo];
    if ('falta' in r) return [`"${acao}": o dado não foi levado a ${nome}: ${r.falta}.`];
    const pares = paresDaAcao(ao, dado);
    const g = r.modulo === 'paginas'
        ? camposParaPagina(((r.tipo?.fields || []) as FieldDef[]), r.doc, pares)
        : camposParaModulo(r.modulo as ModuloPainel, r.doc, pares);
    const rotulo = r.modulo === 'paginas' ? String(r.rotulo || 'Registro') : nome;
    const notas = g.fora.map((x) => `${rotulo} ${r.numero}: não levado pela ação "${acao}": ${x}.`);
    if (!g.levados.length) return notas;
    gravarNoRegistro(tx, c, r, g.campos, `Dados do processo eletrônico ${proc.numero} (fase ${fase.nome}, ação "${acao}"): ${g.levados.join('; ')}`);
    return [`${rotulo} ${r.numero}: ${g.levados.join('; ')} (pela ação "${acao}").`, ...notas];
}

type Arquivado = { modulo: ModuloSituacao; id: string; numero: string };

/** Página onde o tipo cria o registro na autuação, lida antes da transação. Null: o tipo não cria, ou o processo já nasce de um registro dela. */
type PaginaNova = { cfg: CriaRegistro; def: admin.firestore.DocumentData; ref: admin.firestore.DocumentReference };
async function paginaDoTipo(c: Ctx, tipo: admin.firestore.DocumentData | null, origem: { ref?: { modulo: string; pagina?: string } } | null): Promise<PaginaNova | null> {
    const cfg = sanitizeCriaRegistro(tipo?.cria_registro);
    if (!tipo || !cfg) return null;
    if (cfg.modulo) {
        // Consulta ou expediente: processo que já nasce de um registro do módulo não cria outro.
        if (origem?.ref?.modulo === cfg.modulo) return null;
        if (!integracoesDe(c.org, await lerFlags(c.db))[cfg.modulo]) {
            throw new HttpsError('failed-precondition', `O tipo ${tipo.nome} cria ${cfg.modulo === 'consultas' ? 'uma consulta' : 'um expediente'} na autuação, mas a integração com ${ROTULO_MODULO[cfg.modulo]} está desligada. Peça ao administrador para ligá-la em "Integrações com outros módulos".`);
        }
        return { cfg, def: defDaCriacao(cfg.modulo), ref: c.db.collection(COLECAO[cfg.modulo]).doc() };
    }
    if (origem?.ref?.modulo === 'paginas' && origem.ref.pagina === cfg.pagina) return null;
    if (!integracoesDe(c.org, await lerFlags(c.db)).paginas) {
        throw new HttpsError('failed-precondition', `O tipo ${tipo.nome} cria um registro numa página própria, mas a integração com Páginas próprias está desligada. Peça ao administrador para ligá-la em "Integrações com outros módulos".`);
    }
    const def = (await c.db.collection('entityTypes').doc(cfg.pagina).get()).data();
    if (!def || def.organization_id !== c.orgId || def.enabled === false) {
        throw new HttpsError('failed-precondition', `O tipo ${tipo.nome} cria um registro numa página própria que não existe mais ou está desativada. Peça ao administrador para ajustar o tipo.`);
    }
    return { cfg, def, ref: c.db.collection(COLECAO.paginas).doc() };
}

/** Grava, na transação da autuação, o registro novo da página (mesmo formato de createRecord, validado pelas regras da página). */
function criarRegistroDaAutuacao(tx: admin.firestore.Transaction, c: Ctx, pg: PaginaNova, dados: DadosDaAutuacao): { ref: Ref; doc: admin.firestore.DocumentData } {
    if (pg.cfg.modulo) return criarNoModulo(tx, c, pg, pg.cfg.modulo, dados);
    const def = pg.def as PaginaDef & { key?: string };
    const nome = String(def.label_singular || 'Registro');
    const fase = faseDoRegistro(pg.cfg, def);
    const { ok, errors, normalized } = validateRecordValues(def.fields || [], valoresDoRegistro(pg.cfg, def, dados), { requiredPhases: phasesReachedUpTo(def, fase) });
    if (!ok) throw new HttpsError('invalid-argument', `Não foi possível criar o registro em ${nome}: ${Object.values(errors)[0]} Preencha o que falta ou peça ao administrador para ajustar o tipo.`);
    const agora = new Date();
    const entrada = { date: agora.toISOString().split('T')[0], time: agora.toTimeString().split(' ')[0], user_id: c.ctx.uid, user_name: c.userName, action: `${nome} criado pelo processo eletrônico ${dados.numero}`, timestamp: agora.toISOString() };
    const doc = {
        id: pg.ref.id, organization_id: c.orgId, entity_type_id: pg.cfg.pagina, entity_key: def.key || null, values: normalized, phase: fase, record_type: null,
        created_by: c.ctx.uid, created_at: FieldValue.serverTimestamp(), updated_by: c.ctx.uid, updated_at: FieldValue.serverTimestamp(), activity_log: [entrada],
    };
    tx.set(pg.ref, doc);
    tx.set(pg.ref.collection('history').doc(historyEntryId(entrada)), { ...entrada, created_at: FieldValue.serverTimestamp() });
    tx.set(c.db.collection('organizations').doc(c.orgId), { stats: { custom_records: { [pg.cfg.pagina]: FieldValue.increment(1) } } }, { merge: true });
    tx.set(c.db.collection('auditLogs').doc(), {
        organization_id: c.orgId, user_id: c.ctx.uid, user_name: c.userName, action: 'CREATE_RECORD',
        details: { entity_type_id: pg.cfg.pagina, record_id: pg.ref.id, processo: dados.numero }, timestamp: FieldValue.serverTimestamp(),
    });
    return { ref: refDePagina(pg.ref.id, doc, def as TipoPagina), doc };
}

/**
 * Consulta ou expediente criado na autuação: o mesmo documento de
 * createProcess e createExpediente (Pendente, sem datas de tramitação), com os
 * valores que o tipo tira do processo, histórico, contadores do órgão e
 * registro na auditoria. Número e quem pediu são obrigatórios.
 */
function criarNoModulo(tx: admin.firestore.Transaction, c: Ctx, pg: PaginaNova, modulo: 'consultas' | 'expedientes', dados: DadosDaAutuacao): { ref: Ref; doc: admin.firestore.DocumentData } {
    const nome = NOME_CRIACAO[modulo].singular;
    const fields = CAMPOS_CRIACAO[modulo];
    const { ok, errors, normalized } = validateRecordValues(fields, valoresDoRegistro(pg.cfg, pg.def as PaginaDef, dados));
    if (!ok) throw new HttpsError('invalid-argument', `Não foi possível criar ${modulo === 'consultas' ? 'a consulta' : 'o expediente'}: ${Object.values(errors)[0]} Preencha o que falta ou peça ao administrador para ajustar o tipo.`);
    const agora = new Date();
    const entrada = { date: agora.toISOString().split('T')[0], time: agora.toTimeString().split(' ')[0], user_id: c.ctx.uid, user_name: c.userName, action: `${nome} criad${modulo === 'consultas' ? 'a' : 'o'} pelo processo eletrônico ${dados.numero}`, timestamp: agora.toISOString() };
    const doc = {
        id: pg.ref.id, organization_id: c.orgId, ...docDoModulo(modulo, normalized),
        created_by: c.ctx.uid, created_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(), activity_log: [entrada],
    };
    tx.set(pg.ref, doc);
    tx.set(pg.ref.collection('history').doc(historyEntryId(entrada)), { ...entrada, created_at: FieldValue.serverTimestamp() });
    const stats = modulo === 'consultas'
        ? { processes_count: FieldValue.increment(1), active_processes: FieldValue.increment(1) }
        : { expedientes_count: FieldValue.increment(1), active_expedientes: FieldValue.increment(1) };
    tx.set(c.db.collection('organizations').doc(c.orgId), { stats }, { merge: true });
    tx.set(c.db.collection('auditLogs').doc(), {
        organization_id: c.orgId, user_id: c.ctx.uid, user_name: c.userName, action: modulo === 'consultas' ? 'CREATE_PROCESS' : 'CREATE_EXPEDIENTE',
        details: { [modulo === 'consultas' ? 'process_id' : 'expediente_id']: pg.ref.id, processo: dados.numero }, timestamp: FieldValue.serverTimestamp(),
    });
    return { ref: refDe(modulo, pg.ref.id, doc), doc };
}

/** Registro ligado arquivado pela regra da fase: mesmo webhook de quando se arquiva no quadro. */
function avisarArquivado(orgId: string, ra: Arquivado | null): void {
    if (!ra) return;
    void fireOrgWebhook(orgId, 'archived', ra.modulo === 'consultas'
        ? { entity_type: 'process', entity_id: ra.id, process_number: ra.numero }
        : { entity_type: 'expediente', entity_id: ra.id, expediente_number: ra.numero }).catch(() => undefined);
}

/** Entrada do histórico do registro conduzido (mesmo formato dos módulos). */
function gravarNoRegistro(tx: admin.firestore.Transaction, c: Ctx, r: RegistroAchado, campos: Record<string, unknown>, action: string): void {
    const agora = new Date();
    const entrada = { date: agora.toISOString().split('T')[0], time: agora.toTimeString().split(' ')[0], user_id: c.ctx.uid, user_name: c.userName, action, timestamp: agora.toISOString() };
    // `set` com `merge`: registros importados têm campos com ponto no nome, que `update` leria como caminho.
    tx.set(r.ref, { ...campos, updated_at: FieldValue.serverTimestamp(), updated_by: c.ctx.uid, activity_log: FieldValue.arrayUnion(entrada) }, { merge: true });
    tx.set(r.ref.collection('history').doc(historyEntryId(entrada)), { ...entrada, created_at: FieldValue.serverTimestamp() });
}

/**
 * Põe o registro ligado na situação que a fase pede (ao entrar nela ou quando
 * alguém assume o processo). Vai na mesma transação do ato: a fase do processo
 * e a coluna do registro nunca ficam diferentes. Devolve o que dizer à equipe
 * no registro interno e, se o registro foi arquivado, os dados para o webhook.
 */
function aplicarSituacao(
    tx: admin.firestore.Transaction, c: Ctx, registros: Map<string, RegistroLido>, fase: Fase | null | undefined, gatilho: 'ao_entrar' | 'ao_assumir',
    proc: admin.firestore.DocumentData, quem?: { uid: string; nome: string },
): { notas: string[]; arquivou: Arquivado | null } {
    const cfg = fase?.situacao_registro;
    const alvo = cfg?.[gatilho];
    if (!fase || !cfg || !alvo) return { notas: [], arquivou: null };
    const nome = ROTULO_MODULO[cfg.modulo];
    const r = registros.get(chaveDoRegistro(cfg));
    if (!r || 'falta' in r) return { notas: [`Situação em ${nome} não alterada: ${r ? r.falta : 'o registro ligado não foi lido'}.`], arquivou: null };
    if (cfg.modulo === 'parcerias') {
        // Mesmas regras do quadro de Parcerias: campos exigidos da fase e datas automáticas.
        const pc = mudancasDaParceria(r.doc, alvo, hojeBrasil(), quem);
        if (!pc) return { notas: [], arquivou: null };
        if ('motivo' in pc) return { notas: [`Parceria ${r.numero}: a situação não mudou para "${alvo}". ${pc.motivo}`], arquivou: null };
        gravarNoRegistro(tx, c, r, pc.campos, `Status alterado de "${r.doc.status || 'Pendente'}" para "${alvo}" (pelo processo eletrônico ${proc.numero}, fase ${fase.nome})`);
        return { notas: [`Parceria ${r.numero}: situação "${alvo}" pela regra da fase.`], arquivou: null };
    }
    if (cfg.modulo === 'paginas') {
        // A mudança passa pelas regras de transição da página, com quem pratica o ato no processo.
        const pg = mudancasDaPagina(r.tipo as EntityTypeDef, r.doc, alvo, { userId: c.ctx.uid, userRole: c.papel || 'member' }, hojeBrasil());
        if (!pg) return { notas: [], arquivou: null };
        if ('motivo' in pg) return { notas: [`${r.rotulo} ${r.numero}: a fase não mudou para "${pg.para}". ${pg.motivo}`], arquivou: null };
        gravarNoRegistro(tx, c, r, pg.campos, `Fase: ${pg.de} → ${pg.para} (pelo processo eletrônico ${proc.numero}, fase ${fase.nome})`);
        return { notas: [`${r.rotulo} ${r.numero}: fase "${pg.para}" pela regra da fase.`], arquivou: null };
    }
    const m = mudancasDaSituacao(r.doc, alvo, hojeBrasil(), quem);
    if (!m) return { notas: [], arquivou: null };
    gravarNoRegistro(tx, c, r, m, `Situação "${alvo}" pelo processo eletrônico ${proc.numero} (fase ${fase.nome})`);
    return {
        notas: [`${nome} ${r.numero}: situação "${alvo}" pela regra da fase.`],
        arquivou: m.archived_date ? { modulo: r.modulo, id: r.ref.id, numero: r.numero } : null,
    };
}

/**
 * Fase de espera: entrar nela guarda de onde o processo veio (fase, unidade e
 * responsável); sair dela apaga. A volta para a fase de origem é a retomada.
 */
function camposDaEspera(proc: admin.firestore.DocumentData, de: Fase | undefined, para: Fase): Record<string, unknown> {
    if (para.espera) {
        if (de?.espera) return {};
        const espera: Espera = { fase: String(proc.fase_atual), unidade: String(proc.unidade_atual), responsavel_uid: proc.responsavel_uid || null, desde: new Date().toISOString() };
        return { espera };
    }
    return de?.espera && proc.espera ? { espera: FieldValue.delete() } : {};
}
/** O processo está voltando da espera para a fase de onde veio? Ela é retomada como estava. */
const ehRetomada = (proc: admin.firestore.DocumentData, de: Fase | undefined, para: Fase | null | undefined): boolean =>
    !!para && de?.espera === true && (proc.espera as Espera | undefined)?.fase === para.id;
const marcaEspera = (retomada: boolean, para: Fase): string => (retomada ? ' (retomada depois da espera)' : para.espera ? ' (fase de espera)' : '');

/** Fase que arquiva ao entrar: o arquivamento é um ato próprio, logo depois da mudança de fase. */
function arquivarPelaFase(tx: admin.firestore.Transaction, c: Ctx, ref: admin.firestore.DocumentReference, proc: admin.firestore.DocumentData, fase: Fase): Record<string, unknown> {
    const mov = registrarMovimento(tx, c, ref, proc, 'situacao', `Arquivado pela regra da fase ${fase.nome}.`, { de: proc.status, para: 'arquivado', automatico: true });
    return { ...mov, status: 'arquivado' };
}

/**
 * Saída que o rito condiciona à resposta de uma ação: seguir por ela sem a
 * resposta que a indica pede motivo (fica no movimento como contra a condição).
 */
function foraDaCondicao(proc: admin.firestore.DocumentData, alvoId: string): string | null {
    const fase = ((proc.fases || []) as Fase[]).find((f) => f.id === proc.fase_atual);
    const cond = fase?.condicoes_regra?.[alvoId];
    if (!cond || condicaoAtendida(cond, respostasDaFase(proc), fase)) return null;
    return textoCondicao(fase, cond, proc.fases);
}

function dispensarExigencias(c: Ctx, proc: admin.firestore.DocumentData, motivo: string, form?: Formulario | null): string[] {
    const abertas = exigenciasAbertas(proc, form).map((e) => e.descricao);
    exigirDispensa(c, proc, abertas);
    if (abertas.length && !motivo) {
        throw new HttpsError('failed-precondition', `O rito exige nesta fase: ${abertas.join('; ')}. Cumpra o que falta ou informe o motivo da dispensa.`);
    }
    return abertas;
}


const faseDoProcesso = (proc: admin.firestore.DocumentData): Fase | undefined => ((proc.fases || []) as Fase[]).find((f) => f.id === proc.fase_atual);

/** O rito pode reservar a dispensa do que a fase exige a quem gere a unidade ou à administração. Lança HttpsError. */
function exigirDispensa(c: Ctx, proc: admin.firestore.DocumentData, abertas: string[]): void {
    const fase = faseDoProcesso(proc);
    const r = fase?.permissoes?.dispensar;
    if (abertas.length && r && !podeReserva(r, atorDe(c, proc))) {
        throw new HttpsError('permission-denied', `O rito exige nesta fase: ${abertas.join('; ')}. Cumpra o que falta: na fase ${fase!.nome}, só ${textoReserva(r)} pode dispensar.`);
    }
}

/**
 * Reservas do rito para sair da fase: quem a conclui (ir para a fase de espera
 * não conclui) e quem segue por caminho diferente do previsto (fase fora do
 * fluxo, ou saída sem a resposta que o rito pede). Lança HttpsError.
 */
function exigirSaida(c: Ctx, proc: admin.firestore.DocumentData, faseSai: Fase | undefined, alvo: Fase, desvio: boolean): void {
    const pm = faseSai?.permissoes;
    if (!pm) return;
    const a = atorDe(c, proc);
    if (pm.concluir && !alvo.espera && !podeQuem(pm.concluir, pm.concluir_atribuicao, a)) {
        throw new HttpsError('permission-denied', `Pelo rito, só ${textoQuem(pm.concluir, pm.concluir_atribuicao)} conclui a fase ${faseSai!.nome}.`);
    }
    if (desvio && pm.desviar && !podeReserva(pm.desviar, a)) {
        throw new HttpsError('permission-denied', `${alvo.nome} não é o caminho que o rito prevê agora. Na fase ${faseSai!.nome}, só ${textoReserva(pm.desviar)} segue por outro caminho.`);
    }
}
type Emissao = { mov: Record<string, unknown>; proc: admin.firestore.DocumentData };

/**
 * Certidão conjunta pendente vira UMA certidão nos autos, com folha, antes do
 * ato que a encerra (sair do grupo, arquivar, encher, "Emitir agora"). Sem
 * pendência (ou `cond` falso), não faz nada. `proc` já traz o movimento, para
 * encadear o ato seguinte na mesma transação.
 */
function emitirSe(cond: boolean, tx: admin.firestore.Transaction, c: Parameters<typeof registrarMovimento>[1],
    ref: admin.firestore.DocumentReference, data: admin.firestore.DocumentData): Emissao {
    const cons = data.consolidacao as Consolidacao | undefined;
    if (!cond || !cons?.itens?.length) return { mov: {}, proc: data };
    const fases = (data.fases || []) as Fase[];
    const titulo = tituloCertidao(fases, cons.grupo);
    const mov = registrarMovimento(tx, c, ref, data, 'certidao_fase', textoCertidao(cons.itens, aberturaCertidao(fases, cons.grupo)),
        { grupo: cons.grupo, itens: cons.itens.map((i) => i.seq), titulo, visivel_partes: visivelCertidao(cons.itens) });
    return { mov: { ...mov, consolidacao: FieldValue.delete() }, proc: { ...data, ...mov, consolidacao: null } };
}

/** A pendente é de outro grupo ou não comporta o item na sua folha: emite antes de juntar. */
const antesDeJuntar = (data: admin.firestore.DocumentData, grupo: string, item: ItemCertidao) => {
    const cons = data.consolidacao as Consolidacao | undefined;
    return !!cons?.itens?.length && (cons.grupo !== grupo || !cabeNaCertidao(cons.itens, item, aberturaCertidao((data.fases || []) as Fase[], grupo)));
};

/** Itens da certidão do grupo depois do ato (a emissão, se houve, zerou a pendente). */
const itensDepois = (proc: admin.firestore.DocumentData, grupo: string, item: ItemCertidao): Consolidacao =>
    ({ grupo, itens: [...((proc.consolidacao as Consolidacao | null)?.itens || []), item] });

const textoDispensa = (d: string[]) => (d.length ? ` Dispensado o que o rito exigia na fase: ${d.join('; ')}.` : '');

/** Valor informado ao cumprir a ação, conferido contra o que o rito pede. Lança HttpsError. */
async function valorDaAcao(c: Awaited<ReturnType<typeof carregarContexto>>, regra: RegraAcao | null | undefined, acao: string, bruto: unknown, procId = '', prazos: Prazo[] = []) {
    const pede = pedidoDaAcao(regra);
    if (pede === 'confirmar' || pede === 'documento' || pede === 'orientacao' || pede === 'comunicacao') return null;
    const rotulo = regra?.rotulo || acao;
    if (pede === 'audiencia') {
        let d: ReturnType<typeof dadosDaAudiencia> | null = null;
        try { d = dadosDaAudiencia(bruto, hojeBrasil()); } catch (e) { erroUsuario(e); }
        const t = textoDaAudiencia(d!);
        const nome = `${nomeDaAudiencia(regra?.audiencia)} ${designadaDe(regra?.audiencia)}`;
        return { rotulo: regra?.rotulo || nome, tipo: 'texto' as TipoCampo, valor: t, valor_texto: t, ref: undefined, refs: [] as Ref[], restrito: false, audiencia: d! };
    }
    if (pede === 'julgamento') {
        // O servidor apura os votos: o resultado é a resposta da ação (decide as saídas); a certidão leva placar e composição.
        const cfg = regra!.julgamento!;
        let d: ReturnType<typeof dadosDoJulgamento> | null = null;
        try { d = dadosDoJulgamento(cfg, bruto, hojeBrasil()); } catch (e) { erroUsuario(e); }
        const t = textoDoJulgamento(cfg, d!);
        return { rotulo: regra?.rotulo || 'Resultado do julgamento', tipo: 'lista' as TipoCampo, valor: apurar(cfg, d!.votos).resultado, valor_texto: t, ref: undefined, refs: [] as Ref[], restrito: false };
    }
    if (pede === 'disputa') {
        // S13: o resultado registrado na disputa (homologada, deserta ou fracassada) é a resposta da ação; a certidão leva o resumo.
        const d = (bruto && typeof bruto === 'object' ? bruto : {}) as { resultado?: unknown; resumo?: unknown };
        if (!RESULTADOS_DISPUTA.includes(String(d.resultado))) throw new HttpsError('failed-precondition', `"${acao}" se cumpre com o resultado da disputa de preços: registre-o na própria disputa.`);
        const t = `${d.resultado}${d.resumo ? ` (${texto(d.resumo, 2000)})` : ''}`;
        return { rotulo: regra?.rotulo || 'Resultado da disputa', tipo: 'lista' as TipoCampo, valor: String(d.resultado), valor_texto: t, ref: undefined, refs: [] as Ref[], restrito: false };
    }
    if (pede === 'formulario') {
        // Vários campos, conferidos como os do tipo de processo (registros relidos no servidor).
        const form = { campos: regra?.campos || [] } as Formulario;
        let campos: CampoValor[] = [];
        try { campos = validarCampos(form, bruto, [], await refsDoFormulario(c.db, c.orgId, c.org, form, bruto)); } catch (e) { erroUsuario(e); }
        if (!campos.length) throw new HttpsError('invalid-argument', `Preencha "${rotulo}"`);
        return dadoDoFormulario(rotulo, campos);
    }
    if (pede === 'cronograma') {
        // Cronograma de obrigações: as parcelas viram prazos do processo (na transação); o dado é o resumo.
        const b = (bruto && typeof bruto === 'object' ? bruto : {}) as { itens?: unknown; destinatario?: unknown };
        let itens: ItemObrigacao[] = [];
        try { itens = sanitizeObrigacoes(b.itens); } catch (e) { erroUsuario(e); }
        const destinatario = texto(b.destinatario, 120);
        const t = `${resumoDoCronograma(itens)}${destinatario ? `, a cargo de ${destinatario}` : ''}`;
        return { rotulo: regra?.rotulo || 'Cronograma de obrigações', tipo: 'texto' as TipoCampo, valor: t, valor_texto: t, ref: undefined, refs: [] as Ref[], restrito: false, cronograma: { itens, destinatario } };
    }
    if (pede === 'quitacao') {
        if (!quitado(prazos)) throw new HttpsError('failed-precondition', `"${acao}" se cumpre sozinha quando todas as obrigações do cronograma estiverem cumpridas.`);
        const t = textoDaQuitacao(prazos, hojeBrasil());
        return { rotulo: regra?.rotulo || 'Obrigações do cronograma', tipo: 'texto' as TipoCampo, valor: t, valor_texto: t, ref: undefined, refs: [] as Ref[], restrito: false };
    }
    if (pede === 'derivado') {
        // Processo derivado: o servidor confere que ele nasceu deste (ou está ligado a este) e guarda só o número.
        const id = idEscolhido(bruto);
        if (!id) throw new HttpsError('invalid-argument', `"${acao}" se cumpre com o processo aberto a partir deste: abra-o pela própria ação ou escolha o que já existe.`);
        const d = (await c.db.collection(COL.processos).doc(id).get()).data();
        if (!d || d.organization_id !== c.orgId || d.status === 'excluido' || !((d.vinculos || []) as string[]).includes(`pe:${procId}`)) {
            throw new HttpsError('invalid-argument', `"${rotulo}": o processo escolhido não nasceu deste nem está ligado a ele`);
        }
        const numero = String(d.numero || '');
        return { rotulo: regra?.rotulo || 'Processo derivado', tipo: 'texto' as TipoCampo, valor: numero, valor_texto: numero, ref: undefined, refs: [] as Ref[], restrito: false };
    }
    if (pede === 'registro') {
        // Registro de outro módulo: o servidor lê e guarda só número e título; a parte vê só o número.
        const modulo = regra?.modulo as Modulo;
        const id = idEscolhido(bruto);
        if (!id) throw new HttpsError('invalid-argument', `Escolha "${rotulo}"`);
        if (!MODULOS.includes(modulo) || !integracoesDe(c.org, await lerFlags(c.db))[modulo]) {
            throw new HttpsError('failed-precondition', `A integração com ${ROTULO_MODULO[modulo] || 'esse módulo'} está desligada neste órgão`);
        }
        const ref = await resolverRegistro(c.db, c.orgId, modulo, id);
        if (!ref || (regra?.pagina && ref.pagina !== regra.pagina)) throw new HttpsError('invalid-argument', `"${rotulo}": registro não encontrado em ${ROTULO_MODULO[modulo]}`);
        // Página própria é interna: a informação nunca vai às partes.
        return { rotulo, tipo: 'registro' as TipoCampo, valor: ref.numero, valor_texto: ref.numero, ref, refs: [ref], restrito: ref.restrito === true || ehInterno(ref) };
    }
    const tipo = (pede === 'resposta' ? 'lista' : pede) as TipoCampo;
    let valor: ReturnType<typeof valorDe> = null;
    try { valor = valorDe({ rotulo, tipo, opcoes: pede === 'resposta' ? [...RESPOSTAS] : regra?.opcoes || [] }, bruto); } catch (e) { erroUsuario(e); }
    if (valor === null) throw new HttpsError('invalid-argument', tipo === 'sim_nao' ? `Responda sim ou não em "${rotulo}"` : `Informe "${rotulo}"`);
    return { rotulo, tipo, valor, valor_texto: valorTexto({ tipo, valor }), ref: undefined, refs: [] as Ref[], restrito: false };
}

/** Registro pedido por uma ação entra nos vínculos (desfazer não tira: segue citado no histórico). */
// ponytail: os 50 primeiros; paginar se um registro passar disso.
const MAX_VINCULADOS = 50;
const vinculoDaAcao = (dado: { refs: Array<{ modulo: string; id: string }> } | null) => {
    if (!dado?.refs.length) return {};
    const k = dado.refs.map((r) => `${r.modulo}:${r.id}`);
    return { vinculos: FieldValue.arrayUnion(...k), vinculos_acoes: FieldValue.arrayUnion(...k) };
};

/**
 * O registro ou processo de onde o processo nasce, relido no servidor: só
 * número e título (de outro processo, só o número, porque o assunto pode ser
 * sigiloso para quem vê o novo processo).
 */
async function refDaOrigem(c: Awaited<ReturnType<typeof carregarContexto>>, bruto: unknown): Promise<RefOrigem | null> {
    const r = (bruto && typeof bruto === 'object' ? bruto : {}) as { modulo?: unknown; id?: unknown };
    const id = idEscolhido(r.id);
    if (!id) return null;
    if (!ehModuloOrigem(r.modulo)) throw new HttpsError('invalid-argument', 'Origem inválida');
    if (r.modulo === 'pe') {
        const { data } = await lerProcesso(c, id);
        return { modulo: 'pe', id, numero: String(data.numero || '') };
    }
    const m = r.modulo as Modulo;
    if (!integracoesDe(c.org, await lerFlags(c.db))[m]) {
        throw new HttpsError('failed-precondition', `A integração com ${ROTULO_MODULO[m]} está desligada. Peça ao administrador para ligá-la em "Integrações com outros módulos".`);
    }
    const ref = await resolverRegistro(c.db, c.orgId, m, id);
    if (!ref) throw new HttpsError('not-found', `Registro de origem não encontrado em ${ROTULO_MODULO[m]}`);
    return { modulo: m, id, numero: ref.numero, ...(ref.titulo ? { titulo: ref.titulo } : {}), ...(ref.pagina ? { pagina: ref.pagina } : {}) };
}

/**
 * Listas leem o processo sem a cópia do rito (`fases`, cerca de 13 dos 15 KB): as fases vêm do
 * rito na versão do processo, lido uma vez por versão (`secRitos` ou `secRitos/…/versoes`).
 */
function leitorDeFases(db: admin.firestore.Firestore, orgId: string) {
    const cache = new Map<string, Promise<Fase[] | null>>();
    return (ritoId: unknown, versao: unknown) => {
        const k = `${ritoId}@${versao}`;
        if (!cache.has(k)) {
            cache.set(k, (async () => {
                if (typeof ritoId !== 'string' || !ritoId) return null;
                const ref = db.collection(COL.ritos).doc(ritoId);
                const r = (await ref.get()).data();
                if (!r || r.organization_id !== orgId) return null;
                if (Number(r.versao || 1) === Number(versao || 1)) return (r.fases || []) as Fase[];
                const v = (await ref.collection('versoes').doc(String(Number(versao) || 0).padStart(6, '0')).get()).data();
                return v && Array.isArray(v.fases) ? (v.fases as Fase[]) : null;
            })());
        }
        return cache.get(k)!;
    };
}

/** O processo lido sem `fases`, com as fases do rito; se a fase atual não estiver lá, lê o processo inteiro. */
async function comFases(d: admin.firestore.QueryDocumentSnapshot, fasesDe: ReturnType<typeof leitorDeFases>): Promise<admin.firestore.DocumentData> {
    const x = d.data();
    const fases = await fasesDe(x.rito_id, x.rito_versao);
    if (fases?.some((f) => f.id === x.fase_atual)) return { ...x, fases };
    return (await d.ref.get()).data() || x;
}

function resumo(id: string, d: admin.firestore.DocumentData) {
    return {
        id,
        numero: d.numero,
        assunto: d.assunto,
        status: d.status,
        sigilo: d.sigilo,
        urgente: d.urgente === true,
        urgencia: d.urgente === true ? d.urgencia || null : null,
        fase_atual: d.fase_atual,
        fase_nome: (d.fases || []).find((f: Fase) => f.id === d.fase_atual)?.nome || d.fase_atual,
        unidade_atual: d.unidade_atual,
        responsavel_uid: d.responsavel_uid || null,
        rito_nome: d.rito_nome,
        tipo_id: d.tipo_id || null,
        tipo_nome: d.tipo_nome || null,
        // Listas mostram uma ou duas linhas: o texto inteiro (o histórico importado chega a 20 mil
        // caracteres) era metade da resposta do painel. O texto completo fica nos autos.
        ultimo_movimento: d.ultimo_movimento ? { ...d.ultimo_movimento, descricao: String(d.ultimo_movimento.descricao || '').slice(0, MAX_DESCRICAO_LISTA) } : null,
        version: d.version,
        pendencias_abertas: d.pendencias_abertas || 0,
        fase_suspensa: d.fase_suspensa === true,
        // Em fase de espera: a fase e a unidade para onde o processo volta.
        espera: d.espera ? { fase: String(d.espera.fase || ''), unidade: String(d.espera.unidade || ''), desde: String(d.espera.desde || '') } : null,
        proximo_vencimento: d.proximo_vencimento || null,
        // Calendário: até 5 prazos abertos (data e descrição curta), só em tramitação. Sem destinatário.
        prazos_abertos: d.status === 'em_tramitacao'
            ? ((d.prazos || []) as Prazo[]).filter((x) => x.status === 'aberto' && x.vence_em)
                .sort((a, b) => String(a.vence_em).localeCompare(String(b.vence_em))).slice(0, 5)
                .map((x) => ({ vence_em: x.vence_em, descricao: String(x.descricao || '').slice(0, 60) }))
            : [],
        comunicacoes_aguardando: d.comunicacoes_aguardando || 0,
        // Pesquisa e painéis.
        rito_id: d.rito_id || null,
        autuado_em: d.autuado_em || null,
        campos_resumo: ((d.campos || []) as CampoValor[]).map((x) => valorTexto(x)).join(' · ').slice(0, 500),
        partes_resumo: (d.partes || []).map((x: { nome?: string; documento?: string }) => [x.nome, x.documento].filter(Boolean).join(' ')).join(' · ').slice(0, 500),
        // Linha das listas: os três primeiros nomes (sem documento) e quantas partes são.
        partes_nomes: ((d.partes || []) as Array<{ nome?: string }>).map((x) => String(x.nome || '').trim().slice(0, 80)).filter(Boolean).slice(0, 3),
        partes_total: ((d.partes || []) as Array<{ nome?: string }>).filter((x) => String(x.nome || '').trim()).length,
        pendencia_desde: ((d.pendencias || []) as Pendencia[])
            .filter((x) => x.status === 'aberta').map((x) => String(x.aberta_em || '')).filter(Boolean).sort()[0] || null,
        // Fila de trabalho: quando chegou na unidade, pedidos de assinatura e orientação do gabinete.
        recebido_em: d.recebido_em || d.autuado_em || null,
        assinaturas_pendentes: d.assinaturas_pendentes || [],
        orientacao: d.orientacao || null,
        // Pautado em sessão de julgamento publicada: o selo da lista e da capa.
        sessao: d.sessao || null,
    };
}

// 512 MiB: o painel do Fluxo Recursal e as listas montam milhares de resumos numa chamada.
export const secretariaProcesso = onCall<ProcRequest>({ region: REGION, memory: '512MiB' }, comSinal(async (request) => {
    const auth = exigirAuth(request);
    const p = request.data || ({} as ProcRequest);
    const c = await carregarContexto(auth, p.organizationId);
    const { db, orgId } = c;
    // Sessões de julgamento dos colegiados (pauta, publicação, cancelamento).
    if (typeof p.action === 'string' && (p.action.startsWith('sessao') || p.action.startsWith('reuniao'))) return acaoSessao(c, p as unknown as Record<string, unknown>);
    // Sala da audiência designada pelo rito: presença, registros e termo (S10).
    if (typeof p.action === 'string' && ACOES_SALA.includes(p.action)) return acaoSalaAudiencia(c, p as unknown as Record<string, unknown>);
    if (typeof p.action === 'string' && ACOES_CERTAME.includes(p.action)) return acaoCertame(c, p as unknown as Record<string, unknown>);
    // Anotação privada de quem lê o processo (nunca vai aos autos).
    if ((p.action as string) === 'anotacao') return acaoAnotacao(c, p as unknown as Record<string, unknown>);

    if (p.action === 'listar' && p.limite) {
        // Paginado pelo servidor: do mais recente para o mais antigo por
        // updated_at (índice organization_id + updated_at), filtrando a posse
        // e o sigilo em memória; `cursor` é o updated_at (ms) do último lido.
        const limite = Math.min(Math.max(Number(p.limite) || 50, 1), 200);
        let q = db.collection(COL.processos).where('organization_id', '==', orgId).orderBy('updated_at', 'desc').select(...CAMPOS_RESUMO);
        if (p.cursor) q = q.startAfter(Timestamp.fromMillis(Number(p.cursor)));
        const snap = await q.limit(limite).get();
        const fasesDe = leitorDeFases(db, orgId);
        const visiveis = snap.docs
            .filter((d) => d.data().status !== 'excluido' && podeVer(d.data() as never, c.ctx) && !ocultoNasListasDoPE(c.org, d.data()))
            .filter((d) => p.escopo !== 'caixa' || podeAgir(d.data() as never, c.ctx));
        const processos = urgentesPrimeiro(await Promise.all(visiveis.map(async (d) => resumo(d.id, await comFases(d, fasesDe)))));
        const ultimo = snap.docs[snap.docs.length - 1];
        return { processos, cursor: ultimo?.data().updated_at?.toMillis?.() || null, mais: snap.size === limite };
    }

    if (p.action === 'listarFluxo') {
        // Fluxo Recursal (docs/FLUXO_RECURSAL.md): os casos dos tipos do módulo que a pessoa vê,
        // com a coluna do painel, os dados do tipo e as fases para onde o rito deixa ir.
        if (!ativoNoOrgao(c.org)) throw new HttpsError('failed-precondition', 'O Fluxo Recursal não está ligado neste órgão');
        const cfg = configDe(c.org);
        // Arquivados (a base importada, sobretudo) só quando pedidos: o painel mostra o que está andando.
        const status = (p as { arquivados?: unknown }).arquivados === true ? ['arquivado'] : ['em_tramitacao', 'sobrestado'];
        // Lido em partes (LOTE_FLUXO): cada documento traz a cópia do rito (cerca de 15 KB), e milhares
        // de uma vez estouram a memória da função. Cada parte vira o resumo e é descartada.
        const fasesDe = leitorDeFases(db, orgId);
        const casos: Record<string, unknown>[] = [];
        let truncado = false;
        for (const t of cfg.tipos) {
            const base = db.collection(COL.processos).where('organization_id', '==', orgId).where('tipo_id', '==', t).where('status', 'in', status)
                .select(...CAMPOS_PAINEL);
            let ultimo: admin.firestore.QueryDocumentSnapshot | null = null;
            let lidos = 0;
            for (;;) {
                const parte: admin.firestore.QuerySnapshot = await (ultimo ? base.startAfter(ultimo) : base).limit(LOTE_FLUXO).get();
                for (const d of parte.docs) {
                    if (d.data().status === 'excluido' || !podeVer(d.data() as never, c.ctx)) continue;
                    const x = await comFases(d, fasesDe);
                    const fase = ((x.fases || []) as Fase[]).find((f) => f.id === x.fase_atual);
                    // Só o que o painel e a planilha usam (o resumo das listas do PE é bem maior).
                    casos.push({
                        id: d.id, numero: x.numero, assunto: x.assunto, status: x.status, urgente: x.urgente === true,
                        fase_atual: x.fase_atual, fase_nome: fase?.nome || x.fase_atual, unidade_atual: x.unidade_atual,
                        responsavel_uid: x.responsavel_uid || null, tipo_id: x.tipo_id || null, version: x.version,
                        recebido_em: x.recebido_em || x.autuado_em || null, proximo_vencimento: x.proximo_vencimento || null,
                        coluna: colunaDaFase(cfg.colunas, fase),
                        campos: ((x.campos || []) as CampoValor[]).map((cv) => ({ id: cv.id, valor: cv.valor, texto: valorTexto(cv) })),
                        destinos: x.status === 'em_tramitacao' && x.fase_suspensa !== true ? saidasDoProcesso(x as never).map((f) => ({ id: f.id, nome: f.nome })) : [],
                        pode_agir: podeAgir(x as never, c.ctx),
                    });
                }
                lidos += parte.size;
                if (parte.size < LOTE_FLUXO) break;
                if (lidos >= MAX_LISTA) { truncado = true; break; }
                ultimo = parte.docs[parte.docs.length - 1];
            }
        }
        return { casos, truncado };
    }

    if (p.action === 'importarLote' || p.action === 'ampliarListas') {
        if (!configDe(c.org).tipos.includes(String((p as { tipo_id?: unknown }).tipo_id || ''))) throw new HttpsError('failed-precondition', 'Escolha um tipo de processo do Fluxo Recursal');
        return (p.action === 'importarLote' ? importarLote : ampliarListas)(c, p as unknown as Record<string, unknown>);
    }

    if (p.action === 'vinculados') {
        // Processos ligados a um registro de outro módulo (ou derivados de outro
        // processo, 'pe'): os que a pessoa pode ver, sem dizer que há outros.
        const modulo = String(p.modulo || '');
        const id = idEscolhido(p.id);
        if (!ehModuloOrigem(modulo) || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new HttpsError('invalid-argument', 'Registro inválido');
        const ligada = modulo === 'pe' || integracoesDe(c.org, await lerFlags(db))[modulo as Modulo];
        if (!ligada) return { ligada: false, pode_autuar: false, processos: [] };
        // O limite vale para o que a pessoa vê: lê em páginas e só diz "mais" se houver outro visível.
        const base = db.collection(COL.processos).where('organization_id', '==', orgId).where('vinculos', 'array-contains', `${modulo}:${id}`);
        const processos: Array<Record<string, unknown>> = [];
        let mais = false;
        let ultimo: admin.firestore.QueryDocumentSnapshot | undefined;
        // ponytail: até 4 páginas de 50 lidas; um registro com mais processos invisíveis que isso mostra só o que coube.
        for (let pag = 0; pag < 4 && !mais; pag++) {
            const snap = await (ultimo ? base.startAfter(ultimo) : base).limit(MAX_VINCULADOS).get();
            for (const d of snap.docs) {
                const x = d.data();
                if (x.status === 'excluido' || ehParte(x as never, auth.uid) || !podeVer(x as never, c.ctx)) continue;
                if (processos.length === MAX_VINCULADOS) { mais = true; break; }
                const r = resumo(d.id, x);
                processos.push({ id: r.id, numero: r.numero, assunto: r.assunto, fase_nome: r.fase_nome, status: r.status, sigilo: r.sigilo, origem: x.origem?.ref?.id === id });
            }
            if (snap.size < MAX_VINCULADOS) break;
            ultimo = snap.docs[snap.size - 1];
        }
        return { ligada: true, pode_autuar: c.ctx.unidadeIds.length > 0, processos, mais };
    }

    if (p.action === 'contadores') {
        // Carga por unidade (processos não arquivados) e totais, por contagem
        // no servidor: não traz documentos.
        const base = db.collection(COL.processos).where('organization_id', '==', orgId);
        const conta = async (q: admin.firestore.Query) => (await q.count().get()).data().count;
        const [total, arquivados, excluidos, porUnidade] = await Promise.all([
            conta(base),
            conta(base.where('status', '==', 'arquivado')),
            conta(base.where('status', '==', 'excluido')),
            Promise.all(c.unidades.map(async (u) => {
                const [t, a] = await Promise.all([conta(base.where('unidade_atual', '==', u.id)), conta(base.where('unidade_atual', '==', u.id).where('status', '==', 'arquivado'))]);
                return [u.id, t - a] as const;
            })),
        ]);
        return { total: total - excluidos, arquivados, ativos: total - arquivados - excluidos, por_unidade: Object.fromEntries(porUnidade) };
    }

    if (p.action === 'indice') {
        // Para as listas dos outros módulos e a busca (Ctrl+K): os processos que a
        // pessoa vê (número, assunto, partes) e, por módulo ligado, os ids dos
        // registros que têm processo. Mesma regra de 'vinculados': quem é parte
        // não vê pelo órgão; restrito só para quem pode.
        // ponytail: uma leitura por processo do órgão a cada 5 min por pessoa; se pesar,
        // trocar por array-contains-any sobre os ids da página da tabela.
        if (!c.ctx.isAdmin && !c.ctx.unidadeIds.length) return { processos: [], com: {}, truncado: false };
        const base = db.collection(COL.processos).where('organization_id', '==', orgId).orderBy('updated_at', 'desc')
            .select('numero', 'assunto', 'partes', 'status', 'sigilo', 'unidade_atual', 'unidades_historico', 'partes_uids', 'vinculos', 'updated_at');
        const docs: admin.firestore.QueryDocumentSnapshot[] = [];
        let q = base.limit(500);
        for (;;) {
            const snap = await q.get();
            docs.push(...snap.docs);
            if (snap.size < 500 || docs.length >= MAX_LISTA) break;
            q = base.startAfter(snap.docs[snap.size - 1]).limit(500);
        }
        const ligadas = integracoesDe(c.org, await lerFlags(db));
        const com: Record<string, string[]> = {};
        const processos: Array<{ id: string; numero: string; assunto: string; partes_resumo: string }> = [];
        for (const d of docs.slice(0, MAX_LISTA)) {
            const x = d.data();
            if (x.status === 'excluido' || ehParte(x as never, auth.uid) || !podeVer(x as never, c.ctx)) continue;
            const r = resumo(d.id, x);
            processos.push({ id: d.id, numero: r.numero, assunto: r.assunto, partes_resumo: r.partes_resumo });
            for (const v of (x.vinculos || []) as string[]) {
                const [m, id] = v.split(':');
                if (MODULOS.includes(m as Modulo) && ligadas[m as Modulo] && id) (com[m] ||= []).push(id);
            }
        }
        for (const m of Object.keys(com)) com[m] = [...new Set(com[m])];
        return { processos, com, truncado: docs.length >= MAX_LISTA };
    }

    if (p.action === 'listar') {
        // Lista inteira (Meu trabalho, Mesa, Painel). A caixa lê só as unidades
        // da pessoa; "todos" percorre o órgão em páginas de 500. O teto evita
        // resposta grande demais e é avisado em `truncado`. Lido em partes: cada parte
        // vira resumo e é descartada (os documentos inteiros estouram a memória da função).
        const achados: { r: ReturnType<typeof resumo>; t: number }[] = [];
        let lidos = 0;
        const fasesDe = leitorDeFases(db, orgId);
        const ler = async (consulta: admin.firestore.Query) => {
            let ultimo: admin.firestore.QueryDocumentSnapshot | null = null;
            for (;;) {
                const parte: admin.firestore.QuerySnapshot = await (ultimo ? consulta.startAfter(ultimo) : consulta).select(...CAMPOS_RESUMO).limit(LOTE_FLUXO).get();
                for (const d of parte.docs) {
                    const x = d.data();
                    // Fluxo Recursal "só pelo painel": os casos andam pelas telas do módulo, não pelas listas do PE.
                    if (x.status === 'excluido' || !podeVer(x as never, c.ctx) || ocultoNasListasDoPE(c.org, x)) continue;
                    if (p.escopo === 'caixa' && !podeAgir(x as never, c.ctx)) continue;
                    achados.push({ r: resumo(d.id, await comFases(d, fasesDe)), t: x.updated_at?.toMillis?.() || 0 });
                }
                lidos += parte.size;
                if (parte.size < LOTE_FLUXO || lidos >= MAX_LISTA) return;
                ultimo = parte.docs[parte.docs.length - 1];
            }
        };
        const base = db.collection(COL.processos).where('organization_id', '==', orgId);
        if (p.escopo === 'caixa') {
            for (let i = 0; i < c.ctx.unidadeIds.length && lidos < MAX_LISTA; i += 30) {
                await ler(base.where('unidade_atual', 'in', c.ctx.unidadeIds.slice(i, i + 30)));
            }
        } else {
            await ler(base.orderBy('updated_at', 'desc'));
        }
        const truncado = lidos >= MAX_LISTA;
        const lista = achados.sort((a, b) => b.t - a.t).map((a) => a.r);
        return { processos: urgentesPrimeiro(lista), truncado };
    }

    if (p.action === 'excluirDefinitivo') {
        // Só o admin, só processo já na lixeira e com o número digitado. Apaga os autos
        // (movimentos, documentos, arquivos, códigos de verificação e anotações); o
        // número não volta a ser usado e o registro fica no histórico da configuração.
        exigirAdmin(c);
        const ref = db.collection(COL.processos).doc(String(p.id || '_'));
        const data = (await ref.get()).data();
        if (!data || data.organization_id !== orgId) throw new HttpsError('not-found', 'Processo não encontrado');
        if (data.status !== 'excluido') throw new HttpsError('failed-precondition', 'Só se exclui de vez o processo que já está na lixeira');
        if (texto(p.confirmacao, 80).toUpperCase() !== String(data.numero || '').trim().toUpperCase()) {
            throw new HttpsError('invalid-argument', 'Digite o número do processo, exatamente como aparece, para confirmar');
        }
        // O que outros registros guardam deste processo: atas de sessão, certames e processos que nasceram dele.
        const [sessoes, certames, filhos] = await Promise.all([
            db.collection(COL_SESSOES).where('organization_id', '==', orgId).select('pauta', 'titulo').get(),
            db.collection(COL_CERTAMES).where('processo_id', '==', ref.id).limit(1).select().get(),
            db.collection(COL.processos).where('organization_id', '==', orgId).where('vinculos', 'array-contains', `pe:${ref.id}`).limit(1).select().get(),
        ]);
        const sessao = sessoes.docs.find((s) => ((s.data().pauta || []) as Array<{ processo_id?: string }>).some((x) => x.processo_id === ref.id));
        if (sessao) throw new HttpsError('failed-precondition', `O processo esteve na pauta da sessão "${sessao.data().titulo || 'sem título'}", e a ata dela o cita. Ele fica na lixeira, fora das listas.`);
        if (!certames.empty) throw new HttpsError('failed-precondition', 'O processo tem um certame (pregão ou disputa) com propostas e lances guardados. Ele fica na lixeira, fora das listas.');
        if (!filhos.empty) throw new HttpsError('failed-precondition', 'Outro processo nasceu deste e aponta para ele. Ele fica na lixeira, fora das listas.');
        const docs = await ref.collection('documentos').select('codigo_verificacao').get();
        const codigos = docs.docs.map((d) => d.data().codigo_verificacao).filter((x): x is string => typeof x === 'string' && !!x);
        const anotacoes = await db.collection(COL_ANOTACOES).where('processo_id', '==', ref.id).select().get();
        await db.recursiveDelete(ref);
        const lote = db.bulkWriter();
        for (const k of codigos) lote.delete(db.collection(COL.verificacao).doc(k));
        for (const d of anotacoes.docs) lote.delete(d.ref);
        await lote.close();
        await admin.storage().bucket().deleteFiles({ prefix: `secretaria/${orgId}/${ref.id}/` })
            .catch((e) => console.warn('excluirDefinitivo: arquivos do processo', ref.id, e?.message));
        await auditar(db, orgId, c.ctx.uid, c.userName, 'SECRETARIA_PROCESSO_EXCLUIDO_DEFINITIVO', {
            processo_id: ref.id, numero: String(data.numero || ''), assunto: String(data.assunto || '').slice(0, 200), tipo: String(data.tipo_nome || ''),
            motivo_exclusao: String(data.excluido?.motivo || ''), excluido_em: String(data.excluido?.em || ''), excluido_por: String(data.excluido?.por_nome || ''), documentos: docs.size,
        });
        return { success: true };
    }

    if (p.action === 'excluidos') {
        exigirAdmin(c);
        const snap = await db.collection(COL.processos).where('organization_id', '==', orgId).where('status', '==', 'excluido').limit(500).get();
        return {
            processos: snap.docs.map((d) => {
                const x = d.data();
                return {
                    id: d.id, numero: x.numero, assunto: x.assunto, tipo_nome: x.tipo_nome || null,
                    em: x.excluido?.em || null, por: x.excluido?.por_nome || '', motivo: x.excluido?.motivo || '',
                    unidade_anterior: x.excluido?.antes?.unidade_atual || null, status_anterior: x.excluido?.antes?.status || 'em_tramitacao',
                };
            }).sort((a, b) => String(b.em).localeCompare(String(a.em))),
        };
    }

    if (p.action === 'excluir' || p.action === 'restaurar') {
        const motivo = texto(p.motivo, 500);
        if (p.action === 'excluir' && motivo.length < 5) throw new HttpsError('invalid-argument', 'Diga o motivo da exclusão (ao menos 5 letras)');
        if (p.action === 'restaurar') exigirAdmin(c);
        const ref = db.collection(COL.processos).doc(String(p.id || '_'));
        const numero = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const data = snap.data();
            if (!data || data.organization_id !== orgId) throw new HttpsError('not-found', 'Processo não encontrado');
            if (p.action === 'excluir') {
                conferirVersao(data, p.version);
                const movs = (await tx.get(ref.collection('movimentos').select('autor_uid'))).docs.map((d) => d.data());
                if (!podeExcluirProcesso(data as never, movs, c.ctx)) {
                    throw new HttpsError('permission-denied', 'Só o admin do órgão exclui este processo. Quem autuou só exclui enquanto ninguém mais agiu nele.');
                }
                const mov = registrarMovimento(tx, c, ref, data, 'exclusao', `Processo excluído. Motivo: ${motivo}`, { motivo });
                // O que tira o processo das listas, do portal e das rotinas diárias; a restauração devolve.
                const antes = {
                    status: data.status, unidade_atual: data.unidade_atual, responsavel_uid: data.responsavel_uid || null,
                    partes_uids: data.partes_uids || [], ciencia_limite: data.ciencia_limite || null, proximo_vencimento: data.proximo_vencimento || null,
                };
                tx.update(ref, {
                    ...mov, status: 'excluido', unidade_atual: '', responsavel_uid: null, partes_uids: [], ciencia_limite: null, proximo_vencimento: null,
                    excluido: { em: new Date().toISOString(), por_uid: c.ctx.uid, por_nome: c.userName, motivo, antes },
                });
                return String(data.numero);
            }
            if (data.status !== 'excluido') throw new HttpsError('failed-precondition', 'O processo não está excluído');
            const antes = data.excluido?.antes || {};
            const destinoId = String(p.unidade_destino || antes.unidade_atual || '');
            const destino = c.unidades.find((u) => u.id === destinoId && u.ativa !== false);
            if (!destino) throw new HttpsError('invalid-argument', 'A unidade de antes não está mais ativa. Escolha para qual unidade o processo volta.');
            const mov = registrarMovimento(tx, c, ref, { ...data, unidade_atual: destino.id }, 'restauracao',
                `Processo restaurado na unidade ${destino.nome}.${motivo ? ` ${motivo}` : ''}`, { unidade: destino.id, ...(motivo ? { motivo } : {}) });
            tx.update(ref, {
                ...mov, status: antes.status || 'em_tramitacao', unidade_atual: destino.id, unidades_historico: FieldValue.arrayUnion(destino.id),
                responsavel_uid: destino.id === antes.unidade_atual ? antes.responsavel_uid || null : null,
                partes_uids: antes.partes_uids || [], ciencia_limite: antes.ciencia_limite || null, proximo_vencimento: antes.proximo_vencimento || null,
                excluido: FieldValue.delete(), recebido_em: new Date().toISOString(),
            });
            return String(data.numero);
        });
        await auditar(db, orgId, c.ctx.uid, c.userName, p.action === 'excluir' ? 'SECRETARIA_PROCESSO_EXCLUIDO' : 'SECRETARIA_PROCESSO_RESTAURADO', { processo_id: ref.id, numero, motivo });
        return { success: true };
    }

    if (p.action === 'obter') {
        const { ref, data, julgador } = await lerProcesso(c, p.id, undefined, { julgador: true });
        // Leituras em paralelo: cada ida ao banco em série somava à espera da tela.
        const veLeituras = !julgador && (podeAgir(data as never, c.ctx) || c.ctx.isAdmin || c.gestorDe.includes(String(data.unidade_atual)));
        const [movs, docs, leituras] = await Promise.all([
            ref.collection('movimentos').orderBy('seq').get(),
            // Sem o conteúdo (pode ter imagens): só o que a lista mostra.
            ref.collection('documentos').select(
                'titulo', 'tipo', 'origem', 'status', 'mime', 'nome_arquivo', 'tamanho', 'sha256', 'ordem', 'unidade_origem',
                'autor_nome', 'criado_em', 'juntado_em', 'assinaturas', 'peticao', 'visivel_partes', 'visivel_polos', 'paginas', 'folha_inicial', 'folha_final', 'codigo_verificacao',
                'assinaturas_pedidas', 'peticao_tipo', 'modelo_id', 'unidades_acesso', 'guardado_em', 'guardado_por_nome', 'versoes_qtd',
                'autor_uid', 'fase_id', 'correcao', 'correcao_anterior',
            ).get(),
            // Quem leu pela pauta: para a unidade que tem o processo e a administração.
            veLeituras ? leiturasDoProcesso(ref) : Promise.resolve([]),
            // Leitura do julgador: fica registrada (quem, quando, por qual sessão), fora dos autos.
            julgador ? registrarLeitura(c, ref, data, 'Abriu os autos') : null,
        ]);
        // Dado reservado a quem gere a unidade: sai o valor para quem não pode vê-lo.
        const quemLe = { uid: c.ctx.uid, isAdmin: c.ctx.isAdmin, gestorDe: c.gestorDe };
        const movsBrutos = movs.docs.map((d) => d.data());
        const movimentos = movsBrutos.map((m) => semReservado(m, quemLe));
        // Numeração dos autos: públicos em sequência, internos subsidiários (5.1).
        const numerosEventos = numerarEventos(movsBrutos as never);
        const anuladosEv = eventosSemEfeito(movsBrutos as never);
        const posse = podeAgir(data as never, c.ctx);
        const documentos = docs.docs
            .map((d) => ({ id: d.id, ...d.data() } as admin.firestore.DocumentData))
            // Minuta só é vista pela unidade que a redigiu; juntado = autos; controle = guardado fora dos autos (toda a equipe).
            .filter((d) => d.status === 'juntado' || (!julgador && (d.status === 'controle' || minutaAcessivel(d, c.ctx.unidadeIds))))
            .map((d) => ({
                id: d.id, titulo: d.titulo, tipo: d.tipo, origem: d.origem, status: d.status,
                mime: d.mime || null, nome_arquivo: d.nome_arquivo || null, tamanho: d.tamanho || null,
                sha256: d.sha256, ordem: d.ordem || null, unidade_origem: d.unidade_origem,
                autor_nome: d.autor_nome, criado_em: d.criado_em, juntado_em: d.juntado_em || null,
                assinaturas: d.assinaturas || [], assinaturas_pedidas: d.assinaturas_pedidas || [],
                peticao: d.peticao === true, peticao_tipo: d.peticao_tipo || null, visivel_partes: d.visivel_partes !== false, ...(Array.isArray(d.visivel_polos) && d.visivel_polos.length ? { visivel_polos: d.visivel_polos } : {}),
                paginas: d.paginas || null, folha_inicial: d.folha_inicial || null, folha_final: d.folha_final || null, codigo_verificacao: d.codigo_verificacao || null, modelo_id: d.modelo_id || null, unidades_acesso: d.unidades_acesso || [],
                guardado_em: d.guardado_em || null, guardado_por: d.guardado_por_nome || null, versoes: Number(d.versoes_qtd) || 0,
                // Minuta: quem redigiu, em que fase, e o pedido de correção de quem decide (pendente ou já atendido).
                ...(d.status === 'minuta' ? { autor_uid: d.autor_uid || null, fase_id: d.fase_id || null, correcao: d.correcao || null, correcao_anterior: d.correcao_anterior || null } : {}),
            }))
            .sort((a, b) => (a.ordem || 1e9) - (b.ordem || 1e9) || String(a.criado_em).localeCompare(String(b.criado_em)));
        // Registro que hoje está restrito, anonimizado ou sumiu: marcado na resposta (nada é gravado),
        // para a capa avisar e os modelos não puxarem dado dele.
        const informacoes = informacoesDoAndamento(movsBrutos as never, data.fases || []).map((i) => informacaoVisivel(i, quemLe));
        const camposLidos = (data.campos || []) as Array<{ ref?: Ref }>;
        const origemLida = data.origem?.ref ? data.origem : null;
        const fechadas = await refsFechadas(db, c.orgId, [origemLida?.ref, ...camposLidos.map((x) => x.ref), ...informacoes.flatMap((i) => [i.ref, ...(i.refs || [])])]);
        // Página própria é sempre fechada para as partes, mas a equipe a vê normalmente.
        const fechada = (r?: Ref | null) => !!r && !ehInterno(r) && fechadas.has(`${r.modulo}:${r.id}`);
        const marcar = <T extends Ref | undefined>(r: T): T => (r && fechada(r) ? { ...r, restrito: true } : r);
        return {
            processo: {
                ...resumo(ref.id, data),
                // Fluxo Recursal com documentos e minutas desligados pelo órgão: a tela esconde a redação e o envio.
                documentos_desligados: documentosDesligados(c.org, data),
                descricao: data.descricao,
                campos: camposLidos.map((x) => (fechada(x.ref) ? { ...x, ref: { ...x.ref, restrito: true } } : x)),
                partes: (data.partes || []).map(({ convite_hash, uid, representantes, ...x }: Record<string, unknown>) => ({
                    ...x, portal: uid ? 'ativo' : convite_hash ? 'convidado' : null,
                    representantes: ((representantes || []) as Array<Record<string, unknown>>).map(({ convite_hash: ch, uid: u, nome, email, qualidade, inscricao, poderes }) => ({
                        nome, email: email || null, portal: u ? 'ativo' : ch ? 'convidado' : null,
                        ...(qualidade ? { qualidade } : {}), ...(inscricao ? { inscricao } : {}), ...(poderes === true ? { poderes: true } : {}),
                    })),
                })),
                fases: data.fases || [],
                unidades_historico: data.unidades_historico || [],
                // A primeira unidade da lista é a que autuou (arrayUnion só acrescenta).
                unidade_autuacao: (data.unidades_historico || [])[0] || null,
                origem: origemLida && fechada(origemLida.ref) ? { ...origemLida, ref: { ...origemLida.ref, restrito: true } } : data.origem || null,
                autuado_em: data.autuado_em,
                autuado_por: data.autuado_por_nome,
                pendencias: data.pendencias || [],
                prazos: data.prazos || [],
                comunicacoes: data.comunicacoes || [],
                audiencias: data.audiencias || [],
                // Disputa de preços da ação do rito (S11): só o resumo; o aviso e as propostas ficam em secCertames.
                certame: data.certame || null,
                nomes_polos: data.nomes_polos || {},
                ...(data.peticoes_por_polo === true ? { peticoes_por_polo: true } : {}),
                acoes_feitas: data.acoes_feitas || {},
                acoes_respostas: data.acoes_respostas || {},
                // Ações cumpridas sozinhas pelo dado do processo (a tela diz que foi assim).
                acoes_auto: data.acoes_auto || {},
                // Atos aguardando a certidão conjunta (para "Emitir certidão agora").
                consolidacao: data.consolidacao || null,
                exigencias_cumpridas: data.exigencias_cumpridas || {},
                // Em fase de espera: a fase e a unidade para onde o processo volta.
                espera: data.espera ? { fase: String(data.espera.fase || ''), unidade: String(data.espera.unidade || ''), desde: String(data.espera.desde || '') } : null,
                campos_exigidos: data.campos_exigidos || {},
                registro_criado: data.registro_criado || null,
                ultima_sessao: data.ultima_sessao || null,
                // S5: vista em curso e julgamento que continua de outra sessão (equipe e julgadores; o portal não lê isto).
                vista: data.vista ? { nomes: data.vista.nomes || [], prazo: data.vista.prazo, desde: data.vista.desde, sessao: data.vista.sessao || '', colegiado: data.vista.colegiado || '', sessao_id: data.vista.sessao_id, orgao_id: data.vista.orgao_id } : null,
                // S6: acórdão do último julgamento em sessão (redator, prazo, minuta enviada, juntada).
                acordao: data.acordao ? {
                    sessao_id: data.acordao.sessao_id, sessao: data.acordao.sessao || '', colegiado: data.acordao.colegiado || '', orgao_id: data.acordao.orgao_id || '', resultado: data.acordao.resultado || '',
                    redator_nome: data.acordao.redator_nome || '', prazo: data.acordao.prazo || '', pendente: data.acordao.pendente === true,
                    enviado_em: data.acordao.enviado_em || null, documento_id: data.acordao.documento_id || null, juntado_em: data.acordao.juntado_em || null, ordem: data.acordao.ordem || null,
                } : null,
                julgamento_em_curso: data.julgamento_em_curso ? { relator_nome: data.julgamento_em_curso.relator_nome || '', manter_votos: data.julgamento_em_curso.manter_votos === true } : null,
            },
            hoje: hojeBrasil(),
            movimentos: movimentos.map((m) => ({ ...m, ...extrasDoEvento(m as never, new Map(documentos.map((d) => [d.id, d])), numerosEventos, anuladosEv) })),
            documentos,
            informacoes: informacoes.map((i) => ([i.ref, ...(i.refs || [])].some(fechada)
                ? { ...i, restrito: true, ref: marcar(i.ref), ...(i.refs ? { refs: i.refs.map(marcar) } : {}) } : i)),
            cadeiaQuebradaEm: verificarCadeia(movsBrutos as never),
            posse,
            pode_excluir: !julgador && podeExcluirProcesso(data as never, movimentos as never, c.ctx),
            // Julgador do colegiado lendo pela pauta: a tela mostra só a leitura, sem atos.
            leitura_julgador: julgador,
            // Equipe da disputa de outra unidade (S14): a tela explica por que lê.
            leitura_equipe: julgador && !julgadorLe(c, data) && equipeLe(c, data),
            leituras,
        };
    }

    if (p.action === 'autuar') {
        let unidadeId = String(p.unidade_id || '');
        // Unidade fixa pelo tipo: a sugerida, se quem autua está lotado nela; senão a escolhida (a de quem autua).
        if (p.tipo_id) {
            const t = (await db.collection(COL.tipos).doc(String(p.tipo_id)).get()).data();
            const sugerida = String(t?.unidade_inicial || '');
            if (t?.organization_id === orgId && formularioDe(t).unidade === 'oculto' && sugerida && c.ctx.unidadeIds.includes(sugerida)
                && c.unidades.some((u) => u.id === sugerida && u.ativa !== false)) unidadeId = sugerida;
        }
        const unidade = c.unidades.find((u) => u.id === unidadeId && u.ativa !== false);
        if (!unidade) throw new HttpsError('invalid-argument', 'Escolha a unidade que autua o processo');
        if (!c.ctx.unidadeIds.includes(unidadeId)) {
            throw new HttpsError('permission-denied', 'Você só autua processos em unidade onde está lotado');
        }
        // Tipo de processo: define o rito e o sigilo padrão.
        let tipo: admin.firestore.DocumentData | null = null;
        if (p.tipo_id) {
            tipo = (await db.collection(COL.tipos).doc(String(p.tipo_id)).get()).data() || null;
            if (!tipo || tipo.organization_id !== orgId || tipo.ativo === false || tipo.excluido === true) throw new HttpsError('invalid-argument', 'Escolha um tipo de processo ativo');
            if (tipo.orgao_id && tipo.orgao_id !== (unidade.orgao_id || null)) {
                const dono = nomeOrgao(await lerOrgaos(db, orgId), tipo.orgao_id);
                // Órgão removido deixa o tipo livre; órgão existente restringe.
                if (dono) throw new HttpsError('failed-precondition', `${tipo.nome} é um tipo de processo de ${dono}. Autue por uma unidade desse órgão.`);
            }
        }
        const ritoSnap = await db.collection(COL.ritos).doc(String(tipo?.rito_id || p.rito_id || '_')).get();
        const rito = ritoSnap.data();
        if (!ritoSnap.exists || !rito || rito.organization_id !== orgId || rito.ativo === false || rito.excluido === true) {
            throw new HttpsError('invalid-argument', tipo ? 'O rito deste tipo de processo está inativo. Ajuste o tipo na Configuração.' : 'Escolha um rito ativo');
        }
        if (!tipo && rito.exigir_tipo === true) throw new HttpsError('failed-precondition', `O rito "${rito.nome}" só é autuado por um tipo de processo. Escolha o tipo.`);
        // Formulário do tipo: o que se pede, o que é obrigatório, o que não se usa e os campos próprios.
        const form = formularioDe(tipo);
        // Sigilo e urgência fora do formulário valem o que o tipo define.
        const sigilo = (form.sigilo === 'oculto' ? tipo?.sigilo_padrao : p.sigilo || tipo?.sigilo_padrao) === 'restrito' ? 'restrito' : 'normal';
        const urgente = (form.urgencia !== 'oculto' && p.urgente === true) || tipo?.urgente === true;
        const motivoUrgencia = texto(p.motivo_urgencia, MAX_TEXTO_LONGO) || (tipo?.urgente === true ? `Tipo de processo urgente (${tipo.nome})` : '');
        if (urgente && !motivoUrgencia) throw new HttpsError('invalid-argument', 'Informe o motivo da urgência');
        const assuntoInformado = form.assunto === 'oculto' ? '' : texto(p.assunto);
        const descricao = form.descricao === 'oculto' ? '' : texto(p.descricao, MAX_TEXTO_LONGO);
        const partes = form.partes === 'oculto' ? [] : sanitizePartes(p.partes, form.polos);
        // Nascido de outro registro: a origem vale mesmo que o formulário não a peça.
        const refOrigem = await refDaOrigem(c, p.origem?.ref);
        const origemInformada = form.origem === 'oculto' ? null : sanitizeOrigem(p.origem);
        const origem: Origem | null = refOrigem
            ? { tipo: origemInformada?.tipo || (refOrigem.modulo === 'pe' ? 'outro_processo' : 'outro'), ...(origemInformada?.nome ? { nome: origemInformada.nome } : {}), descricao: origemInformada?.descricao || '', ref: refOrigem }
            : origemInformada;
        let campos: CampoValor[] = [];
        try {
            validarPadrao(form, { assunto: assuntoInformado, descricao, partes, origem });
            campos = validarCampos(form, p.campos, [], await refsDoFormulario(db, orgId, c.org, form, p.campos));
        } catch (e) { erroUsuario(e); }
        // Sem assunto pedido, o processo se chama pelo tipo.
        const assunto = assuntoInformado || tipo?.nome || rito.nome;
        // Numeração: a do tipo, a do órgão ou nenhuma (identificador SN-...).
        const numTipo = numeracaoTipoDe(tipo?.numeracao);
        const numeracao = numTipo.modo === 'nenhuma' ? null
            : numTipo.modo === 'propria' ? { partes: numTipo.partes! }
                : numeracaoDe((await db.collection(COL.config).doc(orgId).get()).data()?.numeracao);
        const usaOrgao = numeracao?.partes.some((x) => x.t === 'sigla_orgao' || x.t === 'cod_orgao' || (x.t === 'seq' && x.escopo === 'orgao'));
        const orgao = usaOrgao && unidade.orgao_id ? (await lerOrgaos(db, orgId)).find((o) => o.id === unidade.orgao_id) || null : null;
        const ctxNumero = { hoje: hojeBrasil(), tipo: tipo ? { id: String(p.tipo_id), sigla: tipo.sigla, nome: tipo.nome, codigo: tipo.codigo } : null, unidade, orgao };
        // Número com código: sem o código do tipo, da unidade ou do órgão, não autua (o número sairia incompleto).
        const faltas = numeracao ? faltasCodigo(numeracao, ctxNumero) : [];
        if (faltas.length) throw new HttpsError('failed-precondition', faltas[0]);
        const procRef = db.collection(COL.processos).doc();
        // Primeira fase com prazo automático: a contagem usa o calendário do órgão.
        const fase1 = (rito.fases as Fase[])[0];
        const calendarioAutuacao = fase1?.prazo_auto || (fase1?.acoes_regras || []).some((r) => r?.prazo_dias)
            ? sanitizeCalendario((await db.collection(COL.config).doc(orgId).get()).data()?.calendario) : undefined;
        const contadorRef = numeracao ? db.collection(COL.contadores).doc(chaveContador(orgId, numeracao, ctxNumero)) : null;
        // A primeira fase pode designar o responsável e avisar a equipe já na autuação.
        const designacaoInicial = await designadoPelaFase(c, fase1, unidade);
        // O tipo pode criar um registro numa página própria (a página é lida antes; o registro, gravado na transação).
        const paginaNova = await paginaDoTipo(c, tipo, origem);
        let autuado: { proc: admin.firestore.DocumentData; pendencia?: string } | null = null;
        let registroArquivado: Arquivado | null = null;
        const numero = await db.runTransaction(async (tx) => {
            // Regra da primeira fase sobre o registro ligado que vale já na autuação: lido antes de qualquer escrita.
            const registros = fase1?.situacao_registro?.na_autuacao
                ? await lerRegistrosDoRito(tx, c, { fases: [fase1], origem, vinculos: vinculosDe(origem, campos) }) : SEM_REGISTROS;
            let numero = identificadorSemNumero(procRef.id);
            if (numeracao && contadorRef) {
                const cont = await tx.get(contadorRef);
                let seq = (Number(cont.data()?.seq) || 0) + 1;
                // O número nunca se repete: se uma mudança de numeração fizer a
                // contagem cair num número já usado, pula para o próximo livre.
                // ponytail: até MAX_PULOS consultas; acima disso, pede ajuste da numeração.
                for (let i = 0; ; i++, seq++) {
                    numero = formatarNumero(numeracao, ctxNumero, seq);
                    const repetido = await tx.get(db.collection(COL.processos).where('organization_id', '==', orgId).where('numero', '==', numero).limit(1));
                    if (repetido.empty) break;
                    if (i >= MAX_PULOS) throw new HttpsError('failed-precondition', `Os números a partir de ${numero} já existem. Peça ao administrador para ajustar a numeração em Configuração, Tipos de processo.`);
                }
                tx.set(contadorRef, { organization_id: orgId, chave: contadorRef.id, seq, atualizado_em: new Date().toISOString() }, { merge: true });
            }
            const criado = paginaNova ? criarRegistroDaAutuacao(tx, c, paginaNova, {
                numero, assunto, descricao, hoje: hojeBrasil(), unidade: unidade.nome, tipo: tipo?.nome || '', partes: partes.map((x) => x.nome), campos,
            }) : null;
            const moduloCriado = paginaNova?.cfg.modulo;
            const chaveCriado = criado ? `${moduloCriado || 'paginas'}:${criado.ref.id}` : '';
            // A regra da primeira fase que vale na autuação conduz o registro recém-criado.
            const chaveConduz = moduloCriado || `paginas:${paginaNova?.cfg.pagina}`;
            if (criado && registros.has(chaveConduz)) {
                registros.set(chaveConduz, moduloCriado
                    ? { ref: paginaNova!.ref, doc: criado.doc, modulo: moduloCriado, numero: criado.ref.numero }
                    : { ref: paginaNova!.ref, doc: criado.doc, modulo: 'paginas', numero: criado.ref.numero, tipo: paginaNova!.def, rotulo: String(paginaNova!.def.label_singular || 'Registro') });
            }
            const fases = rito.fases as Fase[];
            // Campos que o tipo exige para sair de cada fase (cópia: mudar o tipo depois não muda este processo).
            const exigidos = camposExigidos(form, fases.map((f) => f.id));
            const base = {
                organization_id: orgId,
                numero,
                ...(numeracao ? {} : { sem_numero: true }),
                assunto,
                descricao,
                partes,
                campos,
                ...(Object.keys(exigidos).length ? { campos_exigidos: exigidos } : {}),
                sigilo,
                ...(origem ? { origem } : {}),
                // Registros e processos ligados (origem, campos e o registro criado), para "Processos eletrônicos" no outro módulo.
                vinculos: vinculosDe(origem, campos, criado ? [chaveCriado] : []),
                // O registro criado fica nos vínculos mesmo quando se editam os dados (como os das ações).
                ...(criado ? { registro_criado: criado.ref, vinculos_acoes: [chaveCriado] } : {}),
                ...(urgente ? { urgente: true, urgencia: { motivo: motivoUrgencia, por: c.userName, em: new Date().toISOString() } } : {}),
                ...(tipo ? { tipo_id: String(p.tipo_id), tipo_nome: tipo.nome, tipo_versao: Number(tipo.versao) || 1 } : {}),
                // Nomes dos polos do tipo, como na autuação (o tipo pode mudar depois).
                ...(tipo && Object.keys(formularioDe(tipo).nomes_polos).length ? { nomes_polos: formularioDe(tipo).nomes_polos } : {}),
                ...(tipo && formularioDe(tipo).peticoes_por_polo ? { peticoes_por_polo: true } : {}),
                status: 'em_tramitacao',
                rito_id: ritoSnap.id,
                rito_nome: rito.nome,
                rito_versao: rito.versao || 1,
                fases,
                fase_atual: fases[0].id,
                unidade_atual: unidadeId,
                unidades_historico: [unidadeId],
                responsavel_uid: null,
                autuado_por: auth.uid,
                autuado_por_nome: c.userName,
                autuado_em: new Date().toISOString(),
                created_at: FieldValue.serverTimestamp(),
                mov_seq: 0,
                doc_seq: 0,
                ultimo_hash: '',
                version: 0,
                pendencias: [],
                prazos: [],
                ...derivados([], []),
            };
            const efFase = efeitosDaMudanca(base, null, fases[0], calendarioAutuacao, c.userName, { designacao: designacaoInicial });
            const sit = registros === SEM_REGISTROS ? { notas: [], arquivou: null }
                : aplicarSituacao(tx, c, registros, fases[0], designacaoInicial?.uid && fase1.situacao_registro?.ao_assumir ? 'ao_assumir' : 'ao_entrar', base,
                    designacaoInicial?.uid ? { uid: designacaoInicial.uid, nome: designacaoInicial.nome || '' } : undefined);
            registroArquivado = sit.arquivou;
            const notaCriado = criado ? [`${String(paginaNova!.def.label_singular || 'Registro')} ${criado.ref.numero}: registro criado em ${String(paginaNova!.def.label_plural || paginaNova!.def.label_singular || 'Páginas próprias')} com os dados da autuação.`] : [];
            const ef = { ...efFase, interno: [...efFase.interno, ...notaCriado, ...sit.notas] };
            autuado = { proc: { ...base, ...ef.campos }, ...(ef.pendencia ? { pendencia: ef.pendencia } : {}) };
            const mov = registrarMovimento(tx, c, procRef, base, 'autuacao',
                `Processo${tipo ? ` (${tipo.nome})` : ''} autuado na unidade ${unidade.nome}, rito ${rito.nome} (versão ${base.rito_versao}), fase ${fases[0].nome}.${urgente ? ` Tramitação urgente: ${motivoUrgencia}` : ''}${ef.texto}`,
                { assunto, rito_id: ritoSnap.id, rito_versao: base.rito_versao, unidade: unidadeId, ...(urgente ? { urgente: true } : {}), ...(origem ? { origem } : {}),
                    ...(campos.length ? { campos: Object.fromEntries(campos.map((x) => [x.rotulo, valorTexto(x)])) } : {}) });
            const mi = registrarInternos(tx, c, procRef, { ...base, ...mov }, ef.interno);
            tx.set(procRef, { ...base, ...ef.campos, ...mov, ...mi });
            return numero;
        });
        const au = autuado as { proc: admin.firestore.DocumentData; pendencia?: string } | null;
        if (au && fase1?.aviso?.para) void avisarEntradaNaFase(c, fase1, unidadeId, au.proc, procRef.id, false, '');
        if (au?.pendencia) void avisarPendencia(c, au.proc, procRef.id, au.pendencia);
        avisarArquivado(orgId, registroArquivado);
        // O que veio na autuação já cumpre as ações ligadas da primeira fase (ex.: número do PGEA informado na entrada).
        if (temLigacoes([(rito.fases as Fase[])[0]])) await cumprirPeloProcesso(c, procRef.id);
        // Nasceu de outro processo: a ação "Abrir processo derivado" pendente na fase atual dele se cumpre sozinha.
        if (refOrigem?.modulo === 'pe') await registrarDerivado(c, refOrigem.id, procRef.id, [String(tipo?.nome || ''), String(rito.nome || '')]);
        return { success: true, id: procRef.id, numero };
    }

    if (p.action === 'devolverMinuta') return devolverMinuta(c, p);
    if (p.action === 'emBloco') return emBloco(c, p as unknown as Record<string, unknown>);
    return movimentar(c, p);
}));

/**
 * Ações em bloco (docs/PROCESSO_ELETRONICO.md, "Ações em bloco"): quem gere a unidade que tem
 * os processos (ou a administração) aplica o mesmo ato, sem dado próprio de cada um, a vários
 * de uma vez. Cada processo passa pelas mesmas regras do ato feito um a um (`movimentar`): posse,
 * permissões da fase, exigências, motivo; o que não pode fica de fora, com o motivo, e o resto segue.
 */
async function emBloco(c: Ctx, p: Record<string, unknown>) {
    const { db, orgId } = c;
    const acao = String(p.acao || '');
    if (!(ACOES_EM_BLOCO as readonly string[]).includes(acao)) throw new HttpsError('invalid-argument', 'Ação em bloco inválida');
    const ids = idsDoBloco(p.ids);
    if (!c.ctx.isAdmin && !c.gestorDe.length) throw new HttpsError('permission-denied', 'Ações em bloco são de quem gere uma unidade ou da administração do órgão');
    const dados = dadosDoBloco(acao, p.dados);
    const resultados: Array<{ id: string; numero: string; ok: boolean; erro?: string }> = [];
    // Um por vez: cada ato é uma transação própria, com as mesmas regras e efeitos do ato isolado.
    for (const id of ids) {
        let numero = '';
        try {
            const d = (await db.collection(COL.processos).doc(id).get()).data();
            if (!d || d.organization_id !== orgId || d.status === 'excluido') throw new Error('Processo não encontrado');
            numero = String(d.numero || '');
            if (!c.ctx.isAdmin && !c.gestorDe.includes(String(d.unidade_atual))) throw new Error('O processo está com uma unidade que você não gere');
            // Avançar em bloco só quando o rito tem um caminho só: escolher entre caminhos é decisão de cada processo.
            if (acao === 'avancarFase' && saidasDoProcesso(d).filter((f) => !f.espera).length > 1) throw new Error('O rito oferece mais de um caminho a partir desta fase: avance este processo pela tela dele');
            await movimentar(c, { ...dados, organizationId: orgId, action: acao, id, version: d.version } as unknown as ProcRequest);
            resultados.push({ id, numero, ok: true });
        } catch (e) {
            resultados.push({ id, numero, ok: false, erro: (e as Error)?.message || 'Não foi possível' });
        }
    }
    const feitos = resultados.filter((r) => r.ok).length;
    await auditar(db, orgId, c.ctx.uid, c.userName, 'SECRETARIA_PROCESSOS_EM_BLOCO', { acao, pedidos: ids.length, feitos, processos: resultados.filter((r) => r.ok).map((r) => r.numero) });
    return { resultados, feitos };
}

/**
 * Avanço automático da fase (`avanco: 'auto'`): cumprido o último item
 * obrigatório (ação marcada, documento juntado ou guardado), o processo segue
 * para a saída do rito, com a remessa à unidade
 * da fase de destino quando ela é outra. É o mesmo ato do botão "Concluir e
 * seguir", com as mesmas conferências; se ele não couber (algo em aberto, mais
 * de uma saída, o processo mudou), nada acontece e o botão continua na tela.
 */
export async function avancarSozinho(c: Ctx, id: string, aoAssumir = false): Promise<Record<string, unknown> | null> {
    try {
        const d = (await c.db.collection(COL.processos).doc(id).get()).data();
        if (!d) return null;
        const tipo = d.campos_exigidos && d.tipo_id ? (await c.db.collection(COL.tipos).doc(String(d.tipo_id)).get()).data() : null;
        const form = tipo && tipo.organization_id === c.orgId ? formularioDe(tipo) : null;
        if (exigenciasAbertas(d, form).length) return null;
        // O sistema (regra do rito, sem ninguém no ato) não conclui fase cuja conclusão o rito reservou a alguém.
        const atualF = ((d.fases || []) as Fase[]).find((f) => f.id === d.fase_atual);
        if (c.ctx.uid === 'sistema' && atualF?.permissoes?.concluir) return null;
        // Quem assumiu fica com o processo: a fase que segue ao assumir não remete a outra unidade.
        const saida = aoAssumir
            ? (atualF?.segue_ao_assumir ? saidaAutomatica({ ...d, fases: ((d.fases || []) as Fase[]).map((f) => (f.id === atualF.id ? { ...f, avanco: 'auto' as const } : f)) }, []) : null)
            : saidaAutomatica(d, c.unidades.filter((u) => u.ativa !== false).map((u) => String(u.id)));
        if (!saida) return null;
        const outraUnidade = ((d.fases || []) as Fase[]).find((f) => f.id === saida.fase_id)?.unidade_id;
        if (aoAssumir && outraUnidade && outraUnidade !== d.unidade_atual) return null;
        const r = await movimentar(c, {
            organizationId: c.orgId, id, version: d.version, fase_id: saida.fase_id,
            ...(saida.unidade_destino ? { action: 'tramitar', unidade_destino: saida.unidade_destino } : { action: 'avancarFase' }),
        } as ProcRequest, aoAssumir ? { automatico: 'o processo foi assumido.', assumiu: true } : { automatico: true });
        const fase = ((d.fases || []) as Fase[]).find((f) => f.id === saida.fase_id);
        return { ...r, avancou: { fase: fase?.nome || '', unidade: saida.unidade_destino ? nomeUnidade(c, saida.unidade_destino) : '', arquivado: fase?.ao_entrar?.arquivar === true } };
    } catch (e) {
        console.warn('[secretaria] avanço automático não aplicado', id, (e as Error)?.message);
        return null;
    }
}

/**
 * Devolver a minuta para correção: quem decide diz o que corrigir e o processo volta a quem a redigiu
 * (unidade, fase e pessoa, ver `destinoDaCorrecao`), pelo mesmo ato de remessa ou de mudança de fase.
 * O motivo fica na minuta e num registro interno, nunca nos autos: minuta é trabalho interno.
 */
async function devolverMinuta(c: Ctx, p: ProcRequest): Promise<Record<string, unknown>> {
    const motivo = texto(p.correcao, MAX_TEXTO_LONGO);
    if (motivo.length < MIN_MOTIVO_CORRECAO) throw new HttpsError('invalid-argument', `Diga o que precisa ser corrigido ou complementado (ao menos ${MIN_MOTIVO_CORRECAO} caracteres)`);
    const { ref, data } = await lerProcesso(c, p.id);
    exigirPosse(c, data);
    const doc = p.docId ? (await ref.collection('documentos').doc(String(p.docId)).get()).data() : undefined;
    if (!doc || doc.status !== 'minuta' || !minutaAcessivel(doc, c.ctx.unidadeIds)) throw new HttpsError('not-found', 'Minuta não encontrada');
    if (doc.autor_uid === c.ctx.uid) throw new HttpsError('failed-precondition', 'Esta minuta é sua: corrija aqui mesmo, sem devolver.');
    exigirAprovar(c, data);
    const fase = faseDoProcesso(data);
    if (fase?.elaboracao === true) throw new HttpsError('failed-precondition', `Na fase ${fase.nome} só se elaboram minutas: aprovar ou devolver cabe a quem revisa, na fase seguinte.`);
    const d = destinoDaCorrecao(data, doc, c.unidades);
    const r = await movimentar(c, {
        organizationId: p.organizationId, id: p.id, version: p.version,
        action: d.unidade_id ? 'tramitar' : d.fase_id ? 'avancarFase' : 'devolverMinuta',
        ...(d.unidade_id ? { unidade_destino: d.unidade_id } : {}), ...(d.fase_id ? { fase_id: d.fase_id } : {}),
    } as ProcRequest, { correcao: { docId: String(p.docId), motivo, titulo: String(doc.titulo || ''), autor: String(doc.autor_nome || ''), responsavel_uid: d.responsavel_uid } });
    // Com remessa, a unidade que recebe já é avisada (com o motivo); sem ela, o aviso vai a quem redigiu.
    if (!d.unidade_id && d.responsavel_uid) void avisarCorrecaoMinuta(c, d.responsavel_uid, data, String(p.id), String(doc.titulo || ''), motivo);
    return {
        ...r,
        devolvida: {
            unidade: d.unidade_id ? nomeUnidade(c, d.unidade_id) : '', pessoa: d.responsavel_uid ? String(doc.autor_nome || '') : '',
            fase: d.fase_id ? ((data.fases || []) as Fase[]).find((f) => f.id === d.fase_id)?.nome || '' : '',
        },
    };
}

/** O rito do processo tem alguma ação ligada a campo do processo ("Vem do processo")? */
const temLigacoes = (fases: unknown) => ((fases || []) as Fase[]).some((f) => (f.acoes_regras || []).some((r) => ligada(r)));

// ponytail: até MAX_PASSOS_AUTO passos por chamada (um por ação ligada, nas fases que seguem sozinhas); acima disso, fica para a equipe.
const MAX_PASSOS_AUTO = 30;

/**
 * "Vem do processo" (shared/doProcesso.ts): cumpre ou desfaz, uma a uma, as
 * ações da fase atual ligadas a campos do processo, pelo mesmo caminho da
 * caixa de marcar (registro, folha de dados, prazos, respostas, avanço
 * automático). Roda depois da autuação, da mudança de fase e da correção dos
 * dados. Quem aparece no registro é o sistema, com a marca de que foi
 * automático. Nunca desfaz o ato que a chamou: o que não couber (campo
 * obrigatório do formulário sem valor, permissão, processo parado) fica para
 * a equipe marcar à mão. Devolve o resultado do último passo, ou null.
 */
export async function cumprirPeloProcesso(c: Ctx, id: string): Promise<Record<string, unknown> | null> {
    const sis: Ctx = {
        ...c, ctx: { uid: 'sistema', isAdmin: true, unidadeIds: c.unidades.filter((u) => u.ativa !== false).map((u) => String(u.id)) },
        papel: 'sistema', userName: 'Sistema (dado do processo)', gestorDe: [], adminOrgaos: [],
    } as Ctx;
    let ultimo: Record<string, unknown> | null = null;
    const tentados = new Set<string>();
    for (let n = 0; n < MAX_PASSOS_AUTO; n++) {
        const d = (await c.db.collection(COL.processos).doc(id).get()).data();
        if (!d || d.status !== 'em_tramitacao') break;
        const fase = ((d.fases || []) as Fase[]).find((f) => f.id === d.fase_atual);
        const resp = respostasDaFase(d);
        const passo = passosPeloProcesso(fase, camposParaLigar(d), (d.acoes_feitas || {})[String(d.fase_atual)] || [],
            ((d.acoes_auto || {}) as Record<string, Record<string, string>>)[String(d.fase_atual)] || {},
            ((d.acoes_auto_off || {}) as Record<string, number[]>)[String(d.fase_atual)] || [],
            (i) => acaoAtiva(fase, i, resp))
            .find((x) => !tentados.has(`${d.fase_atual}:${x.idx}:${x.feita}`));
        if (!passo) break;
        tentados.add(`${d.fase_atual}:${passo.idx}:${passo.feita}`);
        try {
            ultimo = await movimentar(sis, {
                organizationId: c.orgId, action: 'marcarAcao', id, version: d.version, acao_idx: passo.idx, feita: passo.feita, valor: passo.valor,
            } as unknown as ProcRequest, { doProcesso: true });
        } catch (e) {
            console.warn('[secretaria] ação pelo dado do processo não aplicada', id, passo.idx, (e as Error)?.message);
        }
    }
    return ultimo;
}

/**
 * Cronograma de obrigações todo cumprido: cumpre a ação pendente da fase atual
 * que espera por isso (`pede: 'quitacao'`), pelo mesmo caminho da caixa de
 * marcar e com as permissões de quem praticou o ato. Devolve o resultado, ou
 * null quando não há o que cumprir (ou não coube: fica para a equipe).
 */
async function cumprirQuitacao(c: Ctx, id: string): Promise<Record<string, unknown> | null> {
    try {
        const d = (await c.db.collection(COL.processos).doc(id).get()).data();
        if (!d || d.status !== 'em_tramitacao' || !quitado(d.prazos as Prazo[] | undefined)) return null;
        const fase = ((d.fases || []) as Fase[]).find((f) => f.id === d.fase_atual);
        const feitas = ((d.acoes_feitas || {})[String(d.fase_atual)] || []) as number[];
        const resp = respostasDaFase(d);
        const idx = (fase?.acoes_regras || []).findIndex((r, i) => r?.pede === 'quitacao' && !feitas.includes(i) && acaoAtiva(fase, i, resp));
        if (idx < 0) return null;
        return await movimentar(c, { organizationId: c.orgId, action: 'marcarAcao', id, version: d.version, acao_idx: idx, feita: true } as unknown as ProcRequest);
    } catch (e) {
        console.warn('[secretaria] ação de cumprimento do cronograma não registrada', id, (e as Error)?.message);
        return null;
    }
}

/**
 * Processo derivado aberto: cumpre, no processo de origem, a ação "Abrir
 * processo derivado" pendente na fase atual (a que sugere o tipo ou o rito do
 * novo processo; na falta, a que não sugere nada), pelo mesmo caminho da caixa de
 * marcar e com as permissões de quem abriu. Nunca desfaz a autuação: o que
 * não couber (sem a posse do processo de origem, ação reservada) fica para a
 * equipe, que registra o processo pela própria ação.
 */
async function registrarDerivado(c: Ctx, origemId: string, novoId: string, nomes: string[]): Promise<void> {
    try {
        const d = (await c.db.collection(COL.processos).doc(origemId).get()).data();
        if (!d || d.organization_id !== c.orgId || d.status !== 'em_tramitacao') return;
        const fase = ((d.fases || []) as Fase[]).find((f) => f.id === d.fase_atual);
        const idx = derivadoPendente(fase, (d.acoes_feitas || {})[String(d.fase_atual)] || [], nomes, (i) => acaoAtiva(fase, i, respostasDaFase(d)));
        if (idx < 0) return;
        // Com as permissões de quem abriu: ação reservada a outra pessoa não se cumpre por aqui.
        await movimentar(c, { organizationId: c.orgId, action: 'marcarAcao', id: origemId, version: d.version, acao_idx: idx, feita: true, valor: novoId } as unknown as ProcRequest);
    } catch (e) {
        console.warn('[secretaria] ação de processo derivado não cumprida', origemId, novoId, (e as Error)?.message);
    }
}

/**
 * Julgamento proclamado na sessão (S4): o sistema registra o resultado na ação
 * de julgamento do rito, com os votos da sessão, pelo mesmo caminho do botão
 * "Registrar julgamento" (certidão, saída da fase, avanço automático). Devolve
 * '' quando registrou, ou o motivo de não caber agora: a equipe registra
 * depois, e o diálogo já vem com os votos proclamados.
 */
export async function registrarJulgamentoDaSessao(db: admin.firestore.Firestore, orgId: string, id: string, quem: string): Promise<string> {
    try {
        const sis = await contextoDoSistema(db, orgId);
        if (!sis) return 'o Processo Eletrônico não está ativo';
        const d = (await db.collection(COL.processos).doc(id).get()).data();
        const idx = d ? julgamentoPendente(d) : -1;
        if (!d?.sessao?.proclamado || idx < 0) return 'o julgamento não está mais pendente no processo';
        await movimentar({ ...sis, userName: `${quem} (proclamação na sessão)` }, {
            organizationId: orgId, action: 'marcarAcao', id, version: d.version, acao_idx: idx, feita: true,
        } as unknown as ProcRequest);
        return '';
    } catch (e) {
        return (e as Error)?.message || 'falha ao registrar';
    }
}

/**
 * Resultado registrado na disputa de preços (S13): cumpre a ação `disputa`
 * do rito pelo mesmo caminho do julgamento da sessão. Devolve '' quando
 * cumpriu, ou o motivo (a equipe marca depois; o resultado já está no processo).
 */
export async function registrarResultadoDaDisputa(db: admin.firestore.Firestore, orgId: string, id: string, quem: string): Promise<string> {
    try {
        const sis = await contextoDoSistema(db, orgId);
        if (!sis) return 'o Processo Eletrônico não está ativo';
        const d = (await db.collection(COL.processos).doc(id).get()).data();
        const cert = d?.certame;
        if (!cert?.resultado || d?.fase_atual !== cert.fase_id || ((d?.acoes_feitas || {})[cert.fase_id] || []).includes(cert.acao_idx)) return 'a ação da disputa não está mais pendente na fase atual';
        await movimentar({ ...sis, userName: `${quem} (resultado da disputa)` }, {
            organizationId: orgId, action: 'marcarAcao', id, version: d!.version, acao_idx: cert.acao_idx, feita: true,
        } as unknown as ProcRequest);
        return '';
    } catch (e) {
        return (e as Error)?.message || 'falha ao registrar';
    }
}

/**
 * Movimentação de um processo existente. `opcoes.automatico`: chamada do
 * próprio servidor (avanço automático da fase); nunca vem do cliente.
 */
/** Minuta devolvida para correção: o ato de remessa ou de fase que a leva de volta a quem a redigiu (ver `devolverMinuta`). */
interface PedidoCorrecao { docId: string; motivo: string; titulo: string; autor: string; responsavel_uid: string | null }

async function movimentar(c: Ctx, p: ProcRequest, opcoes: { automatico?: boolean | string; doProcesso?: boolean; correcao?: PedidoCorrecao; assumiu?: boolean } = {}): Promise<Record<string, unknown>> {
    const { db, orgId } = c;
    const textoAuto = opcoes.automatico ? ` Avanço automático: ${typeof opcoes.automatico === 'string' ? opcoes.automatico : 'o que a fase exigia foi cumprido.'}` : '';
    let tentarAuto = false;
    let seguirAoAssumir = false;
    // Minutas corrigidas que voltam para a aprovação: quem pediu a correção é avisado.
    let corrigidas: Array<{ uid: string; titulo: string; proc: admin.firestore.DocumentData }> = [];
    const pc = opcoes.correcao;
    let registroArquivado: Arquivado | null = null;
    // ---- Movimentações sobre um processo existente --------------------------
    const motivo = texto(p.motivo, MAX_TEXTO_LONGO);
    // Feriados locais e recesso do órgão entram na contagem de prazos.
    const calendario: CalendarioOrgao | undefined = ['abrirPrazo', 'prorrogarPrazo', 'devolverPrazo', 'tramitar', 'avancarFase', 'marcarAcao'].includes(String(p.action))
        ? sanitizeCalendario((await db.collection(COL.config).doc(orgId).get()).data()?.calendario)
        : undefined;
    const cfgCom = p.action === 'expedirComunicacao' ? await configComunicacoes(db, orgId) : null;
    let expedidas = 1;
    const convite = { token: '', email: '', parte: '', numero: '', representaQuem: '' };
    let recebeu: { unidadeId: string; proc: admin.firestore.DocumentData } | null = null;
    let pendenciaAberta: { proc: admin.firestore.DocumentData; descricao: string } | null = null;
    // Entrada em fase (com ou sem remessa): a fase diz quem é avisado.
    let entrou: { fase: Fase; unidadeId: string; proc: admin.firestore.DocumentData; remessa: boolean } | null = null;
    // Ações ligadas a campos do processo: depois do ato, o sistema confere o que se cumpre sozinho (cumprirPeloProcesso).
    let ligacoes = false;
    // Rito com a ação que espera o cumprimento do cronograma: depois do ato, o sistema confere se ela se cumpriu.
    let temQuitacao = false;
    const resultado = await db.runTransaction(async (tx) => {
        const { ref, data } = await lerProcesso(c, p.id, tx);
        conferirVersao(data, p.version);
        exigirPosse(c, data);
        // Minuta que volta para correção, e as que estavam em correção e seguem de novo para a aprovação: lidas antes de qualquer escrita.
        const docCorrecao = pc ? await tx.get(ref.collection('documentos').doc(pc.docId)) : null;
        if (pc && (docCorrecao?.data()?.status !== 'minuta' || !minutaAcessivel(docCorrecao.data()!, [String(data.unidade_atual)]))) {
            throw new HttpsError('failed-precondition', 'O documento não é mais uma minuta com a unidade que tem o processo');
        }
        const idsEmCorrecao = !pc && ['tramitar', 'avancarFase'].includes(String(p.action)) && Array.isArray(data.minutas_em_correcao) ? (data.minutas_em_correcao as unknown[]).slice(0, MAX_MINUTAS_REMESSA) : [];
        const emCorrecao = await Promise.all(idsEmCorrecao.map((id) => tx.get(ref.collection('documentos').doc(String(id)))));
        const agoraCorrecao = new Date().toISOString();
        /** Grava o pedido de correção na minuta; devolve o que muda no processo. `fica`: sem remessa nem mudança de fase. */
        const marcarCorrecao = (fica: boolean): Record<string, unknown> => {
            if (!pc) return {};
            tx.update(docCorrecao!.ref, {
                correcao: { motivo: pc.motivo, por_uid: c.ctx.uid, por_nome: c.userName, em: agoraCorrecao, ...(fica ? { fica: true } : {}) },
                correcao_anterior: FieldValue.delete(),
            });
            return { minutas_em_correcao: FieldValue.arrayUnion(pc.docId) };
        };
        // O motivo fica com a equipe (registro interno): minuta é trabalho interno e não vai aos autos.
        const notaCorrecao = pc ? [`Minuta devolvida para correção: ${pc.titulo}${pc.autor ? `, redigida por ${pc.autor}` : ''}. O que corrigir: ${pc.motivo}`] : [];
        /** O processo segue de novo: a minuta corrigida volta para a aprovação com o pedido atendido à vista de quem aprova. */
        // `unidade`: a que fica com o processo. Quem pediu a correção, se lotado nela, volta a responder por ele.
        const reenviarCorrigidas = (unidade?: admin.firestore.DocumentData): Record<string, unknown> => {
            const voltam = emCorrecao.filter((s) => s.data()?.status === 'minuta' && s.data()?.correcao);
            voltam.forEach((s) => tx.update(s.ref, {
                correcao: FieldValue.delete(), correcao_anterior: { ...s.data()!.correcao, reenviada_em: agoraCorrecao, reenviada_por: c.userName },
            }));
            corrigidas = voltam.map((s) => ({ uid: String(s.data()!.correcao.por_uid || ''), titulo: String(s.data()!.titulo || ''), proc: data })).filter((x) => x.uid && x.uid !== c.ctx.uid);
            const lotados = Array.isArray(unidade?.membros_uids) ? unidade.membros_uids : [];
            const quemPediu = corrigidas.find((x) => lotados.includes(x.uid))?.uid;
            return { ...(idsEmCorrecao.length ? { minutas_em_correcao: FieldValue.delete() } : {}), ...(quemPediu ? { responsavel_uid: quemPediu } : {}) };
        };
        ligacoes = temLigacoes(data.fases);
        temQuitacao = ((data.fases || []) as Fase[]).some((f) => (f.acoes_regras || []).some((r) => r?.pede === 'quitacao'));
        // Campos exigidos por fase: valem os que o tipo ainda pede (lido antes de qualquer escrita).
        const tipoAtual = data.campos_exigidos && data.tipo_id && ['tramitar', 'avancarFase', 'alterarStatus'].includes(String(p.action))
            ? (await tx.get(db.collection(COL.tipos).doc(String(data.tipo_id)))).data() : null;
        const formAtual = tipoAtual && tipoAtual.organization_id === orgId ? formularioDe(tipoAtual) : null;
        if (data.status === 'arquivado' && p.action !== 'alterarStatus') {
            throw new HttpsError('failed-precondition', 'Processo arquivado: reative-o antes de movimentar');
        }
        // Registro ligado (consulta, expediente) cuja situação o rito conduz: lido antes de qualquer escrita.
        const registros = ['tramitar', 'avancarFase', 'atribuir'].includes(String(p.action)) ? await lerRegistrosDoRito(tx, c, data) : SEM_REGISTROS;

        if (p.action === 'tramitar') {
            const destino = c.unidades.find((u) => u.id === p.unidade_destino && u.ativa !== false);
            if (!destino) throw new HttpsError('invalid-argument', 'Unidade de destino inválida');
            if (destino.id === data.unidade_atual) throw new HttpsError('invalid-argument', 'O processo já está nessa unidade');
            // Remessa a quem decide (o gabinete, por padrão) é conclusão.
            const conclusao = unidadeDecide(destino);
            // Opcional, num só ato: mudar a fase (quando a próxima corre em outra unidade)
            // e deixar uma orientação para a unidade que recebe (devolução do gabinete).
            const fases = (data.fases || []) as Fase[];
            const novaFase = p.fase_id ? fases.find((f) => f.id === p.fase_id) : null;
            if (p.fase_id && !novaFase) throw new HttpsError('invalid-argument', 'Fase inválida');
            if (novaFase && novaFase.id === data.fase_atual) throw new HttpsError('invalid-argument', 'O processo já está nessa fase');
            if (novaFase && data.fase_suspensa === true) throw new HttpsError('failed-precondition', 'A fase está interrompida por pendência aberta. O decisor precisa apreciá-la antes.');
            // Devolução para correção: voltar à fase em que a minuta foi redigida é caminho previsto, e a fase é retomada como estava.
            const foraDoFluxo = !pc && !!novaFase && !saidasDoProcesso(data).some((f) => f.id === novaFase.id);
            const faseSai = fases.find((f) => f.id === data.fase_atual);
            const retomada = ehRetomada(data, faseSai, novaFase);
            const comoEstava = retomada || !!pc;
            // De volta à unidade em que estava: quem respondia pelo processo volta a responder, se ainda estiver lotado nela.
            const esp = data.espera as Espera | undefined;
            const responsavelDeVolta = pc ? pc.responsavel_uid
                : retomada && esp?.responsavel_uid && destino.id === esp.unidade && (destino.membros_uids || []).includes(esp.responsavel_uid) ? esp.responsavel_uid : null;
            if (novaFase) exigirSaida(c, data, faseSai, novaFase, foraDoFluxo || !!foraDaCondicao(data, novaFase.id));
            if (foraDoFluxo && !motivo) throw new HttpsError('invalid-argument', `${novaFase!.nome} não é a próxima fase prevista no rito. Informe o motivo.`);
            const contraCondicao = novaFase && !foraDoFluxo ? foraDaCondicao(data, novaFase.id) : null;
            if (contraCondicao && !motivo) throw new HttpsError('invalid-argument', `O rito leva a ${novaFase!.nome} quando ${contraCondicao}. Informe o motivo para seguir por ela.`);
            const orientacao = texto(p.orientacao, MAX_TEXTO_LONGO);
            const faseDe = fases.find((f) => f.id === data.fase_atual)?.nome || data.fase_atual;
            // Remessa entre órgãos internos: o termo diz de qual órgão para qual.
            const orgaoDe = c.unidades.find((u) => u.id === data.unidade_atual)?.orgao_id || null;
            const orgaoPara = destino.orgao_id || null;
            const entreOrgaos = orgaoDe !== orgaoPara;
            const orgaos = entreOrgaos ? await lerOrgaos(db, orgId, tx) : [];
            const com = (nome: string, orgaoId: unknown) => (nomeOrgao(orgaos, orgaoId) ? `${nomeOrgao(orgaos, orgaoId)} › ${nome}` : nome);
            // Minutas que seguem com o processo (ex.: a da assessoria para o gabinete revisar e assinar).
            // Saindo da fase de elaboração, todas as minutas da unidade seguem sozinhas: quem revisa decide o que entra nos autos.
            const daElaboracao = fases.find((f) => f.id === data.fase_atual)?.elaboracao === true
                ? (await tx.get(ref.collection('documentos').where('status', '==', 'minuta'))).docs
                    .filter((s) => minutaAcessivel(s.data(), [String(data.unidade_atual)])).map((s) => s.id)
                : [];
            const idsMinutas = [...new Set([...daElaboracao, ...(Array.isArray(p.minutas) ? p.minutas : []).map(String)])].slice(0, MAX_MINUTAS_REMESSA);
            const minutas = await Promise.all(idsMinutas.map((id) => tx.get(ref.collection('documentos').doc(id))));
            for (const s of minutas) {
                const d = s.data();
                if (!d || d.status !== 'minuta' || !minutaAcessivel(d, [String(data.unidade_atual)])) {
                    throw new HttpsError('invalid-argument', 'Só seguem com o processo minutas que estão com a unidade que remete');
                }
            }
            // Ir para a espera não conclui a fase: o que falta nela fica para a volta, sem dispensa.
            // Devolver a minuta também não conclui: o que falta na fase de quem aprova fica para a volta.
            const dispensadas = novaFase && !novaFase.espera && !pc ? dispensarExigencias(c, data, motivo, formAtual) : [];
            // A fase pode designar o responsável entre os lotados na unidade que recebe (na retomada, volta quem respondia).
            const designacao = novaFase && !comoEstava ? await designadoPelaFase(c, novaFase, destino) : null;
            // O rito pode deixar a remessa fora dos autos (ex.: distribuição a assessoria).
            // Remessa entre órgãos muda quem é competente: sempre nos autos.
            const destinoMov = entreOrgaos || dispensadas.length ? 'autos' : destinoDoMovimento(fases, data.fase_atual, novaFase?.id);
            // Sair do grupo da certidão conjunta: a pendente é emitida antes da remessa.
            // A fase de destino pode arquivar ao entrar: a certidão pendente sai antes.
            const arquiva = novaFase?.ao_entrar?.arquivar === true;
            const em = emitirSe(!!novaFase && (arquiva || deveEmitir(fases, data.consolidacao, data.fase_atual, novaFase.id)), tx, c, ref, data);
            if (em.proc !== data) expedidas = 2;
            // A remessa já tira o responsável: os efeitos não repetem isso.
            const efFase = novaFase ? efeitosDaMudanca({ ...data, responsavel_uid: null }, String(data.fase_atual), novaFase, calendario, c.userName, { retomada: comoEstava, designacao }) : SEM_EFEITOS;
            // Designado pela fase: para o registro ligado, é alguém assumindo.
            const sit = aplicarSituacao(tx, c, registros, novaFase, (responsavelDeVolta || designacao?.uid) && novaFase?.situacao_registro?.ao_assumir ? 'ao_assumir' : 'ao_entrar', data,
                designacao?.uid ? { uid: designacao.uid, nome: designacao.nome || '' } : pc?.responsavel_uid ? { uid: pc.responsavel_uid, nome: pc.autor } : undefined);
            registroArquivado = sit.arquivou;
            const ef = { ...efFase, interno: [...efFase.interno, ...sit.notas, ...notaCorrecao] };
            const mov = registrarMovimento(tx, c, ref, em.proc, conclusao ? 'conclusao' : 'tramitacao',
                `${conclusao ? 'Conclusos a' : 'Remetido de ' + com(nomeUnidade(c, data.unidade_atual), orgaoDe) + ' para'} ${com(destino.nome, orgaoPara)}.`
                + `${novaFase ? ` Fase alterada de ${faseDe} para ${novaFase.nome}${marcaEspera(retomada, novaFase)}${foraDoFluxo ? ' (fora do fluxo do rito)' : contraCondicao ? ' (sem a resposta que o rito pede para esta saída)' : ''}.${ef.texto}` : ''}`
                + `${pc ? ' Devolução para correção de minuta.' : ''}${textoDispensa(dispensadas)}${motivo ? ` Motivo: ${motivo}` : ''}${orientacao ? ` Orientação: ${orientacao}` : ''}${textoAuto}`,
                { de: data.unidade_atual, para: destino.id, ...(opcoes.automatico ? { automatico: true } : {}), ...(entreOrgaos ? { orgao_de: orgaoDe, orgao_para: orgaoPara } : {}), ...(novaFase ? { fase_de: data.fase_atual, fase_para: novaFase.id, ...(retomada ? { retomada: true } : {}), ...(foraDoFluxo ? { fora_do_fluxo: true } : {}), ...(contraCondicao ? { fora_da_condicao: true } : {}) } : {}),
                    ...(dispensadas.length ? { dispensadas } : {}), ...marcasDoDestino(destinoMov), ...(idsMinutas.length ? { minutas: idsMinutas } : {}), ...(pc ? { correcao_minuta: pc.docId } : {}) });
            const mi = registrarInternos(tx, c, ref, { ...em.proc, ...mov }, ef.interno);
            if (ef.interno.length) expedidas += 1;
            const ma = arquiva ? arquivarPelaFase(tx, c, ref, { ...em.proc, ...mov, ...mi }, novaFase!) : {};
            if (arquiva) expedidas += 1;
            minutas.forEach((s) => tx.update(s.ref, { unidades_acesso: FieldValue.arrayUnion(destino.id) }));
            tx.update(ref, {
                ...em.mov,
                ...mov,
                ...mi,
                ...ma,
                unidade_atual: destino.id,
                unidades_historico: FieldValue.arrayUnion(destino.id),
                responsavel_uid: responsavelDeVolta,
                recebido_em: new Date().toISOString(),
                // Retomada: o que já foi cumprido na fase de origem continua valendo.
                ...(novaFase ? { fase_atual: novaFase.id, ...(comoEstava ? {} : camposAoEntrarNaFase(data, novaFase.id)), ...ef.campos, ...camposDaEspera(data, faseSai, novaFase) } : {}),
                ...(pc ? marcarCorrecao(false) : novaFase?.espera ? {} : reenviarCorrigidas(destino)),
                orientacao: orientacao
                    ? { texto: orientacao, por: c.userName, em: new Date().toISOString(), de: nomeUnidade(c, data.unidade_atual) }
                    : FieldValue.delete(),
            });
            recebeu = { unidadeId: destino.id, proc: data };
            const depois = { ...data, ...ef.campos, unidade_atual: destino.id, responsavel_uid: 'responsavel_uid' in ef.campos ? ef.campos.responsavel_uid : responsavelDeVolta };
            if (novaFase && !comoEstava) entrou = { fase: novaFase, unidadeId: destino.id, proc: depois, remessa: true };
            if (efFase.pendencia) pendenciaAberta = { proc: depois, descricao: efFase.pendencia };
            return mov;
        }

        if (p.action === 'alterarDados') {
            // Corrige a descrição e os campos próprios e, com motivo, retifica a
            // autuação (assunto, origem, sigilo e partes); o que mudou fica nos autos.
            const tipo = data.tipo_id ? (await tx.get(db.collection(COL.tipos).doc(String(data.tipo_id)))).data() : null;
            const antes = (data.campos || []) as CampoValor[];
            // Obrigatório criado depois da autuação não trava a correção de quem nunca o teve.
            const form = formParaCorrecao(formularioDe(tipo && tipo.organization_id === orgId ? tipo : null), antes, String(data.descricao || ''));
            const descricao = form.descricao === 'oculto' || !('descricao' in p) ? String(data.descricao || '') : texto(p.descricao, MAX_TEXTO_LONGO);
            // Cada dado da autuação só muda se vier no pedido (cliente antigo segue igual).
            const vem = (k: 'assunto' | 'origem' | 'sigilo' | 'partes') => k in p && form[k] !== 'oculto';
            const assuntoInformado = vem('assunto') ? texto(p.assunto) : '';
            const assunto = vem('assunto') ? assuntoInformado || String(data.tipo_nome || data.rito_nome || data.assunto) : String(data.assunto || '');
            const origemAntes = (data.origem || null) as Origem | null;
            let origem = origemAntes;
            if (vem('origem')) {
                const o = sanitizeOrigem(p.origem);
                // A ligação com o registro de origem nunca vem do cliente nem sai.
                const nome = o ? o.nome : origemAntes?.nome;
                origem = origemAntes?.ref ? { tipo: o?.tipo || origemAntes.tipo, ...(nome ? { nome } : {}), descricao: o?.descricao || '', ref: origemAntes.ref } : o;
            }
            const sigilo = vem('sigilo') ? (p.sigilo === 'restrito' ? 'restrito' : 'normal') : data.sigilo;
            const partesAntes = (data.partes || []) as ParteGravada[];
            let ret = { partes: partesAntes, mudou: [] as string[], retiradas: [] as number[], renomeadas: [] as number[] };
            let campos: CampoValor[] = [];
            try {
                if (vem('partes')) ret = retificarPartes(partesAntes, p.partes, form.polos, MAX_PARTES, { em: new Date().toISOString(), por: c.userName }, data.nomes_polos);
                validarPadrao({ ...form, ...(vem('assunto') ? {} : { assunto: 'opcional' }), ...(vem('partes') ? {} : { partes: 'opcional' }), ...(vem('origem') ? {} : { origem: 'opcional' }) },
                    { assunto: assuntoInformado, descricao, partes: ret.partes.filter((x) => !x.retirada), origem });
                campos = 'campos' in p ? validarCampos(form, p.campos, antes, await refsDoFormulario(db, orgId, c.org, form, p.campos, antes)) : antes;
            } catch (e) { erroUsuario(e); }
            // Campo que o tipo deixou de ter continua no processo como foi gravado.
            const idsForm = new Set(form.campos.map((x) => x.id));
            if ('campos' in p) campos = [...campos, ...antes.filter((x) => !idsForm.has(x.id))];
            const retif: string[] = [];
            if (assunto !== String(data.assunto || '')) retif.push(`Assunto: "${data.assunto || ''}" → "${assunto}"`);
            if (sigilo !== data.sigilo) retif.push(`Sigilo: ${data.sigilo || 'normal'} → ${sigilo}`);
            if (JSON.stringify(origem ? { t: origem.tipo, d: origem.descricao } : null) !== JSON.stringify(origemAntes ? { t: origemAntes.tipo, d: origemAntes.descricao } : null)) retif.push('Origem alterada');
            retif.push(...ret.mudou);
            const mudou = diferencasCampos(antes, campos);
            if (descricao !== String(data.descricao || '')) mudou.unshift('Descrição alterada');
            if (!mudou.length && !retif.length) throw new HttpsError('invalid-argument', 'Nada foi alterado');
            const extra: Record<string, unknown> = {};
            if (retif.length) {
                if (motivo.replace(/[^\p{L}]/gu, '').length < 5) throw new HttpsError('invalid-argument', 'Informe o motivo da retificação (ao menos 5 letras)');
                // Parte que sai com comunicação aguardando ciência: a ciência por decurso correria contra quem saiu.
                const pendente = ((data.comunicacoes || []) as { parte_idx: number; status: string }[]).find((x) => x.status === 'aguardando' && ret.retiradas.includes(x.parte_idx));
                if (pendente) throw new HttpsError('failed-precondition', `${partesAntes[pendente.parte_idx]?.nome || 'A parte'} tem comunicação aguardando ciência. Torne sem efeito as comunicações pendentes antes de retirar a parte.`);
                const convites = db.collection(COL.convites);
                for (const i of ret.retiradas) {
                    // Quem sai perde o portal: convites revogados e contas desligadas, também dos representantes.
                    const { uid: _u, convite_hash: hash, ...resto } = ret.partes[i];
                    if (hash) tx.set(convites.doc(hash), { revogado: true }, { merge: true });
                    const reps = (resto.representantes || []).map(({ uid: _r, convite_hash: h, ...r }) => {
                        if (h) tx.set(convites.doc(h), { revogado: true }, { merge: true });
                        return r;
                    });
                    ret.partes[i] = { ...resto, ...(resto.representantes ? { representantes: reps } : {}) };
                }
                // Quem mudou de nome continua com o que é seu: convite pendente,
                // prazo aberto, comunicação aguardando ciência e petição em aberto
                // (o portal casa prazos e petições pelo nome).
                let prazos = (data.prazos || []) as Prazo[];
                let pendencias = (data.pendencias || []) as Pendencia[];
                let comunicacoes = (data.comunicacoes || []) as Array<{ parte_idx: number; status: string; parte_nome?: string }>;
                for (const i of ret.renomeadas) {
                    const x = ret.partes[i];
                    const velho = partesAntes[i].nome;
                    if (x.convite_hash) tx.set(convites.doc(x.convite_hash), { parte_nome: x.nome }, { merge: true });
                    for (const r of x.representantes || []) if (r.convite_hash) tx.set(convites.doc(r.convite_hash), { parte_nome: x.nome }, { merge: true });
                    prazos = prazos.map((q) => (q.status === 'aberto' && q.destinatario === velho ? { ...q, destinatario: x.nome } : q));
                    pendencias = pendencias.map((q) => (q.status === 'aberta' && String(q.aberta_por || '').startsWith(`${velho} (`) ? { ...q, aberta_por: `${x.nome}${String(q.aberta_por).slice(velho.length)}` } : q));
                    comunicacoes = comunicacoes.map((q) => (q.parte_idx === i && q.status === 'aguardando' ? { ...q, parte_nome: x.nome } : q));
                }
                if (ret.renomeadas.length) Object.assign(extra, { prazos, pendencias, comunicacoes });
                if (ret.retiradas.length) {
                    extra.partes_uids = [...new Set(ret.partes.filter((x) => !x.retirada).flatMap((x) => [x.uid, ...(x.representantes || []).map((r) => r.uid)]).filter((u): u is string => !!u))];
                }
                extra.partes = ret.partes;
                extra.assunto = assunto;
                extra.sigilo = sigilo;
                extra.origem = origem;
            }
            // Retificação mexe na identificação do processo: sempre nos autos, com o termo próprio.
            const mov = retif.length
                ? registrarMovimento(tx, c, ref, data, 'retificacao',
                    `Autuação retificada. Motivo: ${motivo}. ${[...retif, ...mudou].join('; ')}.`.slice(0, MAX_TEXTO_LONGO),
                    { motivo, campos: mudou.length, retificados: retif.length, visivel_partes: false })
                : registrarMovimento(tx, c, ref, data, 'dados',
                    `Dados do processo alterados. ${mudou.join('; ')}.${motivo ? ` Motivo: ${motivo}` : ''}`.slice(0, MAX_TEXTO_LONGO),
                    { campos: mudou.length, visivel_partes: false, ...marcasNaFase(data, 'dados') });
            tx.update(ref, { ...mov, descricao, campos, ...extra, vinculos: vinculosDe(origem, campos, data.vinculos_acoes || []) });
            return mov;
        }

        if (p.action === 'concluirOrientacao') {
            if (!data.orientacao) throw new HttpsError('failed-precondition', 'Não há orientação pendente');
            const mov = registrarMovimento(tx, c, ref, data, 'orientacao_concluida',
                `Orientação de ${data.orientacao.de || 'outra unidade'} concluída: ${data.orientacao.texto}${motivo ? ` ${motivo}` : ''}`);
            tx.update(ref, { ...mov, orientacao: FieldValue.delete() });
            return mov;
        }

        if (p.action === 'marcarAcao') {
            // Caixa de marcar das ações da fase: movimento interno leve, sem documento.
            const fase = ((data.fases || []) as Fase[]).find((f) => f.id === data.fase_atual);
            const idx = Number(p.acao_idx);
            const acao = fase?.acoes?.[idx];
            if (!fase || !acao) throw new HttpsError('invalid-argument', 'Ação da fase inválida');
            const regra = fase.acoes_regras?.[idx];
            if (regra?.pede === 'orientacao') throw new HttpsError('failed-precondition', `"${acao}" é só orientação: não se marca.`);
            if (regra?.pede === 'disputa' && p.feita !== false && !RESULTADOS_DISPUTA.includes(String(data.certame?.resultado))) {
                throw new HttpsError('failed-precondition', `"${acao}" se cumpre com o resultado da disputa de preços: monte e publique a disputa pela própria ação.`);
            }
            if (regra?.pede === 'comunicacao') {
                throw new HttpsError('failed-precondition', `"${acao}" se cumpre expedindo a comunicação pela própria ação, a todas as partes que ela alcança.`);
            }
            // Fase que segue sozinha: cumprida uma ação obrigatória, o servidor confere, depois deste ato, se era a última.
            tentarAuto = fase.avanco === 'auto' && p.feita !== false && regra?.obrigatoria === true && !opcoes.automatico;
            const respostas = respostasDaFase(data);
            // Ação condicional: só vale com a resposta que o rito pede.
            if (p.feita !== false && !acaoAtiva(fase, idx, respostas)) {
                throw new HttpsError('failed-precondition', `"${acao}" só vale quando ${textoCondicao(fase, regra!.se!, data.fases)}`);
            }
            // Quem pode cumprir: o rito pode reservar ao responsável designado ou a quem gere a unidade.
            if (regra?.quem && !podeQuem(regra.quem, regra.atribuicao, atorDe(c, data))) {
                throw new HttpsError('permission-denied', regra.quem === 'responsavel'
                    ? `"${acao}" é do responsável pelo processo. Peça a atribuição ou a quem está designado.`
                    : `"${acao}" é de ${textoQuem(regra.quem, regra.atribuicao)}.`);
            }
            // Ação que o rito liga a um documento se cumpre na juntada (ou guardando o documento), não aqui.
            if (regra?.documento) {
                throw new HttpsError('failed-precondition', regra.documento.destino
                    ? `"${acao}" se cumpre guardando o documento no processo. Redija ou envie o documento e use "Guardar fora dos autos".`
                    : `"${acao}" se cumpre com a juntada do documento. Redija ou envie o documento e junte-o aos autos.`);
            }
            const feita = p.feita !== false;
            const feitas: Record<string, number[]> = { ...(data.acoes_feitas || {}) };
            const lista = new Set<number>(feitas[fase.id] || []);
            // Duas pessoas marcando a mesma caixa: a segunda não gera movimento repetido.
            if (lista.has(idx) === feita) throw new HttpsError('aborted', feita ? 'Esta ação já estava feita' : 'Esta ação já estava desfeita');
            // O dado que a ação pede (texto, número, data, escolha), conferido como num campo do processo.
            // Julgamento proclamado na sessão: valem a data e os votos da sessão, não o que vier na tela.
            const proclamado = regra?.pede === 'julgamento' ? data.sessao?.proclamado : null;
            // Disputa de preços: vale o resultado registrado na disputa (S13), não o que vier na tela.
            const disputa = regra?.pede === 'disputa' ? data.certame : null;
            const dado = feita ? await valorDaAcao(c, regra, acao, proclamado ? { data: proclamado.data, votos: proclamado.votos } : disputa ? { resultado: disputa.resultado, resumo: disputa.resumo } : p.valor, String(p.id), (data.prazos || []) as Prazo[]) : null;
            // "Leva ao painel": o registro ligado é lido aqui, antes de qualquer escrita da transação.
            const leva = dado && regra?.ao_registro && !regra.ve ? regra.ao_registro : null;
            const registroLeva = leva ? await lerRegistroDaAcao(tx, c, data, leva) : null;
            // Resposta registrada à mão (manifestação por outro meio): "sem manifestação" ou "parcial" só depois de
            // decorrido o prazo de quem foi comunicado. Contraditório: ninguém perde a vez antes da hora.
            if (regra?.pede === 'resposta' && dado && dado.valor !== 'Apresentada'
                && situacaoDaResposta(fase, idx, data.comunicacoes, hojeBrasil()).pendentes.length) {
                throw new HttpsError('failed-precondition', `Ainda corre o prazo de resposta de parte comunicada: só "Apresentada" pode ser registrada antes do fim do prazo.`);
            }
            // Dado reservado: só quem gere a unidade (e quem registra, e a administração) o vê.
            // Fica fora da descrição do movimento, que vai às listas, ao extrato e aos autos.
            const reservado = !!dado && regra?.ve === 'gestor';
            // Registro de origem restrita: as partes nunca o veem.
            const vePartes = partesVeem(regra) && !dado?.restrito && !reservado;
            // "Vem do processo" (shared/doProcesso.ts): o que o sistema cumpriu sozinho com o campo do processo,
            // o que alguém desfez à mão (o sistema não refaz na rodada) e, na volta, o campo vazio que a ação cumprida à mão preenche.
            const doProc = opcoes.doProcesso === true;
            let comLigacao: Record<string, unknown> = {};
            let notaLigacao = '';
            if (ligada(regra)) {
                const autoTodas = { ...((data.acoes_auto || {}) as Record<string, Record<string, string>>) };
                const offTodas = { ...((data.acoes_auto_off || {}) as Record<string, number[]>) };
                const autoFase = { ...(autoTodas[fase.id] || {}) };
                delete autoFase[String(idx)];
                if (feita && doProc) autoFase[String(idx)] = chaveDoValor(p.valor);
                const offFase = (offTodas[fase.id] || []).filter((k) => k !== idx);
                if (!feita && !doProc) offFase.push(idx);
                autoTodas[fase.id] = autoFase;
                offTodas[fase.id] = offFase;
                comLigacao = { acoes_auto: autoTodas, acoes_auto_off: offTodas };
                if (feita && !doProc && !regra?.ve && data.tipo_id) {
                    const t = (await tx.get(db.collection(COL.tipos).doc(String(data.tipo_id)))).data();
                    const defs = t && t.organization_id === orgId ? formularioDe(t).campos : [];
                    const novos = camposPelaAcao(regra, p.valor, (data.campos || []) as CampoDoProcesso[], defs).flatMap(({ def: d, valor: bruto }) => {
                        const def = defs.find((x) => x.id === d.id)!;
                        // Conferido como na correção dos dados: o que não passa fica só na ação.
                        try {
                            const v = valorDe(def, bruto);
                            return v === null ? [] : [{ id: def.id, rotulo: def.rotulo, tipo: def.tipo, valor: v, visivel_partes: def.visivel_partes, ...(def.formato ? { formato: def.formato } : {}) } as CampoValor];
                        } catch { return []; }
                    });
                    if (novos.length) {
                        comLigacao.campos = [...((data.campos || []) as CampoValor[]), ...novos];
                        notaLigacao = ` Passa a constar dos dados do processo: ${novos.map((x) => `${x.rotulo}: ${valorTexto(x)}`).join('; ')}.`;
                    }
                }
            }
            if (feita) lista.add(idx); else lista.delete(idx);
            feitas[fase.id] = [...lista].sort((a, b) => a - b);
            // Resposta de escolha guardada na rodada da fase: as ações e saídas condicionadas a leem.
            // No formulário, cada campo de escolha preenchido responde por si ('2.sistema').
            const respondeu = respondeNaRodada(regra);
            const todasRespostas = { ...(data.acoes_respostas || {}) } as Record<string, Record<string, string>>;
            if (respondeu) {
                const daFase = Object.fromEntries(Object.entries(todasRespostas[fase.id] || {}).filter(([k]) => !respostaDaAcao(k, idx)));
                if (feita && dado) Object.assign(daFase, respostasDaAcao(regra, idx, dado.valor));
                todasRespostas[fase.id] = daFase;
            }
            const comResposta = respondeu ? { acoes_respostas: todasRespostas } : {};
            // Prazos das ações: encerra o da cumprida, reabre o da desfeita e acompanha a ação condicional que passou a valer (ou deixou).
            const pz = prazosDasAcoes({ ...data, acoes_feitas: feitas, ...comResposta }, fase, hojeBrasil(), new Date().toISOString(), calendario, c.userName, () => randomBytes(10).toString('hex'));
            // Cronograma de obrigações: registrar cria os prazos; desfazer cancela os que a ação criou e seguem em aberto.
            let listaPrazos: Prazo[] | null = pz ? pz.prazos : null;
            let notaCronograma = '';
            if (regra?.pede === 'cronograma') {
                const basePrazos = (listaPrazos || data.prazos || []) as Prazo[];
                if (feita && dado && 'cronograma' in dado && dado.cronograma) {
                    if (basePrazos.length + dado.cronograma.itens.length > MAX_ITENS) throw new HttpsError('resource-exhausted', 'Limite de prazos do processo');
                    listaPrazos = [...basePrazos, ...prazosDoCronograma(dado.cronograma.itens, {
                        hoje: hojeBrasil(), agora: new Date().toISOString(), quem: c.userName, destinatario: dado.cronograma.destinatario,
                        novoId: () => randomBytes(10).toString('hex'), cronograma_de: `${fase.id}:${idx}`,
                    })];
                } else if (!feita) {
                    const sai = (x: Prazo) => x.obrigacao === true && x.status === 'aberto' && x.cronograma_de === `${fase.id}:${idx}`;
                    const n = basePrazos.filter(sai).length;
                    if (n) {
                        listaPrazos = basePrazos.map((x) => (sai(x) ? { ...x, status: 'cancelado' as const, encerrado_em: hojeBrasil(), encerrado_por: c.userName } : x));
                        notaCronograma = ` ${n === 1 ? 'Fica cancelada a obrigação em aberto' : `Ficam canceladas as ${n} obrigações em aberto`} do cronograma.`;
                    }
                }
            }
            const comPrazos = listaPrazos ? { prazos: listaPrazos, ...derivados((data.pendencias || []) as Pendencia[], listaPrazos) } : {};
            const notasPrazo = [...(pz?.notas || []), ...(leva && dado ? levarAoRegistro(tx, c, registroLeva, leva, dado as { tipo: string; rotulo: string; valor: unknown }, data, fase, acao) : [])];
            if (notasPrazo.length) expedidas += 1;
            // Audiência: designar grava a audiência no processo; desfazer a cancela (fica na lista, para a história).
            let comAudiencia = {};
            let cancelada = '';
            if (regra?.pede === 'audiencia') {
                const ad = dado && 'audiencia' in dado ? dado.audiencia : null;
                const antes = (data.audiencias || []) as Audiencia[];
                const nova: Audiencia | null = feita && ad ? {
                    id: randomBytes(8).toString('hex'), fase_id: fase.id, acao_idx: idx, especie: regra.audiencia?.especie || 'audiencia',
                    ...(regra.audiencia?.especie_nome ? { especie_nome: regra.audiencia.especie_nome } : {}), ...(regra.audiencia?.especie_m ? { especie_m: true as const } : {}), ...ad,
                    designada_em: new Date().toISOString(), designada_por: c.userName, status: 'designada',
                } : null;
                const lista = aplicarAudiencia(antes, fase.id, idx, nova);
                const sai = !feita ? antes.filter((a, k) => a.status === 'designada' && lista[k]?.status === 'cancelada')[0] : undefined;
                // S10: a audiência já conduzida na sala tem termo; não se cancela desfazendo a designação.
                if (sai?.realizada_em) throw new HttpsError('failed-precondition', 'A audiência já foi encerrada na sala e tem termo: não se cancela mais');
                if (sai) cancelada = ` Fica cancelada a audiência designada para ${textoDaAudiencia(sai, false)}.`;
                const prox = audienciasFuturas(lista, hojeBrasil())[0];
                comAudiencia = { audiencias: lista, proxima_audiencia: prox ? `${prox.data}T${prox.hora}` : null };
            }
            // Julgamento registrado: o processo sai da pauta, e a sessão o mostra como julgado.
            const comSessao = regra?.pede === 'julgamento' && feita && data.sessao
                ? { sessao: FieldValue.delete(), ultima_sessao: { ...data.sessao, julgado_em: hojeBrasil() } }
                // Disputa com resultado: sai do processo (outra ação de disputa pode vir) e fica como a última.
                : regra?.pede === 'disputa' && feita && data.certame ? { certame: FieldValue.delete(), ultimo_certame: data.certame } : {};
            // O rito diz onde fica: certidão nos autos (com folha), evento no extrato, só no sistema ou sem evento.
            const dest = destinoDaAcao(regra);
            const sufixoAuto = !doProc ? '' : feita ? ' Cumprida automaticamente: o dado já consta do processo.' : ' Desfeita automaticamente: o dado do processo foi apagado ou mudou.';
            const comDado = (!dado ? '' : reservado ? ` ${dado.rotulo}: reservado a quem gere a unidade.` : ` ${dado.rotulo}: ${dado.valor_texto}.`) + cancelada + notaCronograma + sufixoAuto + notaLigacao;
            const marcaAuto = doProc ? { do_processo: true } : {};
            if (dest === 'consolidar') {
                // Certidão conjunta: o ato fica oculto e entra como item da certidão do grupo.
                const grupo = grupoDe(fase);
                const cons = data.consolidacao as Consolidacao | undefined;
                const pendente = cons?.grupo === grupo ? (cons.itens || []) : [];
                const k = pendente.map((i) => i.fase_id === fase.id && i.acao_idx === idx).lastIndexOf(true);
                if (!feita && k < 0) {
                    // Já saiu em certidão emitida: desfazer precisa constar dos autos.
                    const mov = registrarMovimento(tx, c, ref, data, 'acao_fase',
                        `Certifico que foi desfeita a providência "${acao}", da fase ${fase.nome}.`,
                        { fase_id: fase.id, acao_idx: idx, feita, ...marcaAuto, destino: 'autos', nos_autos: true, visivel_partes: partesVeem(regra) });
                    const mi = registrarInternos(tx, c, ref, { ...data, ...mov }, notasPrazo);
                    tx.update(ref, { ...mov, ...mi, acoes_feitas: feitas, ...comLigacao, ...comResposta, ...comPrazos });
                    return { ...mov, ...mi };
                }
                const item: ItemCertidao = {
                    seq: 0, fase_id: fase.id, acao_idx: idx,
                    texto: textoDoItem(`"${acao}", da fase ${fase.nome}.${comDado}`.replace(/\.$/, '')),
                    autor: c.userName, em: new Date().toISOString(), partes: vePartes,
                };
                const em = emitirSe(feita && antesDeJuntar(data, grupo, item), tx, c, ref, data);
                if (em.proc !== data) expedidas += 1;
                const mov = registrarMovimento(tx, c, ref, em.proc, 'acao_fase',
                    `${feita ? 'Feita' : 'Desfeita'} a ação "${acao}" da fase ${fase.nome}.${comDado} ${feita ? 'Entra na' : 'Sai da'} certidão conjunta, ainda não emitida.`,
                    {
                        fase_id: fase.id, acao_idx: idx, feita, ...marcaAuto,
                        ...(dado ? { rotulo: dado.rotulo, tipo_valor: dado.tipo, valor: dado.valor, valor_texto: dado.valor_texto, ...(dado.ref ? { ref: dado.ref } : {}) } : {}),
                        ...(dado && regra?.folha_dados ? { folha_dados: true } : {}),
                        // O ato fica oculto; o dado segue a regra (as partes o veem nas informações, se ela disser).
                        destino: dest, consolidada: true, ...marcasDoDestino('nenhum'), visivel_partes: vePartes,
                    });
                const consolidacao = feita
                    ? itensDepois(em.proc, grupo, { ...item, seq: Number(mov.mov_seq) })
                    : { grupo, itens: pendente.filter((_, j) => j !== k) };
                const mi = registrarInternos(tx, c, ref, { ...em.proc, ...mov }, notasPrazo);
                tx.update(ref, { ...em.mov, ...mov, ...mi, acoes_feitas: feitas, ...comLigacao, ...comResposta, ...comPrazos, ...comSessao, consolidacao: consolidacao.itens.length ? consolidacao : FieldValue.delete(), ...vinculoDaAcao(dado) });
                return { ...mov, ...mi };
            }
            const mov = registrarMovimento(tx, c, ref, data, 'acao_fase',
                dest === 'autos'
                    ? `Certifico que ${feita ? 'foi cumprida' : 'foi desfeita'} a providência "${acao}", da fase ${fase.nome}.${comDado}`
                    : `${feita ? 'Feita' : 'Desfeita'} a ação "${acao}" da fase ${fase.nome}.${comDado}`,
                {
                    fase_id: fase.id, acao_idx: idx, feita, ...marcaAuto,
                    ...(dado ? { rotulo: dado.rotulo, tipo_valor: dado.tipo, valor: dado.valor, valor_texto: dado.valor_texto, ...(dado.ref ? { ref: dado.ref } : {}) } : {}),
                    ...(reservado ? { reservado: 'gestor', ve_unidade: String(data.unidade_atual || '') } : {}),
                    // O rito manda o dado para a folha de dados do processo (evento 1 do PDF).
                    ...(dado && regra?.folha_dados && !reservado ? { folha_dados: true } : {}),
                    destino: dest,
                    ...(dest === 'autos' ? { nos_autos: true } : {}),
                    ...(dest === 'informacao' ? { fora_impressao: true } : {}),
                    visivel_partes: vePartes,
                    ...(dest === 'nenhum' ? marcasDoDestino('nenhum') : {}),
                });
            const mi = registrarInternos(tx, c, ref, { ...data, ...mov }, notasPrazo);
            tx.update(ref, { ...mov, ...mi, acoes_feitas: feitas, ...comLigacao, ...comResposta, ...comPrazos, ...comAudiencia, ...comSessao, ...vinculoDaAcao(dado) });
            return { ...mov, ...mi };
        }

        if (p.action === 'atribuir') {
            const alvo = p.responsavel_uid || null;
            const unidade = c.unidades.find((u) => u.id === data.unidade_atual);
            if (alvo && !(unidade?.membros_uids || []).includes(alvo)) {
                throw new HttpsError('invalid-argument', 'A pessoa precisa estar lotada na unidade que tem o processo');
            }
            const nomeAlvo = alvo ? (await tx.get(db.collection('userOrganizations').doc(`${alvo}_${orgId}`))).data()?.user_name || 'membro' : '';
            // A fase pode mudar a situação do registro ligado quando alguém assume (ex.: a consulta entra em elaboração).
            const faseAtual = ((data.fases || []) as Fase[]).find((f) => f.id === data.fase_atual);
            const sit = alvo ? aplicarSituacao(tx, c, registros, faseAtual, 'ao_assumir', data, { uid: String(alvo), nome: formatPersonName(String(nomeAlvo)) }) : { notas: [], arquivou: null };
            registroArquivado = sit.arquivou;
            const mov = registrarMovimento(tx, c, ref, data, 'atribuicao',
                alvo ? `Atribuído a ${nomeAlvo}.` : 'Atribuição removida.', { responsavel_uid: alvo, ...marcasNaFase(data, 'atribuicao') });
            const mi = registrarInternos(tx, c, ref, { ...data, ...mov }, sit.notas);
            tx.update(ref, { ...mov, ...mi, responsavel_uid: alvo });
            seguirAoAssumir = !!alvo && faseAtual?.segue_ao_assumir === true && !opcoes.automatico;
            return { ...mov, ...mi };
        }

        if (p.action === 'avancarFase') {
            const fases = (data.fases || []) as Fase[];
            const alvo = p.fase_id
                ? fases.find((f) => f.id === p.fase_id)
                : saidasDoProcesso(data).find((f) => !f.espera) || null;
            if (!alvo) throw new HttpsError('invalid-argument', 'Não há fase seguinte; escolha uma fase do rito');
            if (alvo.id === data.fase_atual) throw new HttpsError('invalid-argument', 'O processo já está nessa fase');
            if (data.fase_suspensa === true) {
                throw new HttpsError('failed-precondition', 'A fase está interrompida por pendência aberta. O decisor precisa apreciá-la antes.');
            }
            // Sair do fluxo desenhado no rito é permitido, mas exige justificativa.
            // Devolução para correção: voltar à fase em que a minuta foi redigida é caminho previsto, e a fase é retomada como estava.
            const foraDoFluxo = !pc && !saidasDoProcesso(data).some((f) => f.id === alvo.id);
            const faseSai = fases.find((f) => f.id === data.fase_atual);
            const retomada = ehRetomada(data, faseSai, alvo);
            const comoEstava = retomada || !!pc;
            exigirSaida(c, data, faseSai, alvo, foraDoFluxo || !!foraDaCondicao(data, alvo.id));
            if (foraDoFluxo && !motivo) throw new HttpsError('invalid-argument', `${alvo.nome} não é a próxima fase prevista no rito. Informe o motivo.`);
            const contraCondicao = foraDoFluxo ? null : foraDaCondicao(data, alvo.id);
            if (contraCondicao && !motivo) throw new HttpsError('invalid-argument', `O rito leva a ${alvo.nome} quando ${contraCondicao}. Informe o motivo para seguir por ela.`);
            const de = fases.find((f) => f.id === data.fase_atual)?.nome || data.fase_atual;
            // Ir para a espera não conclui a fase: o que falta nela fica para a volta, sem dispensa.
            const dispensadas = alvo.espera || pc ? [] : dispensarExigencias(c, data, motivo, formAtual);
            // A fase pode designar o responsável entre os lotados na unidade que tem o processo.
            const designacao = comoEstava ? null : await designadoPelaFase(c, alvo, c.unidades.find((u) => u.id === data.unidade_atual));
            const destinoMov = dispensadas.length ? 'autos' : destinoDoMovimento(fases, data.fase_atual, alvo.id);
            // Certidão conjunta: sair do grupo emite a pendente; mudar dentro dele pode virar item dela
            // (nunca com dispensa, que vai aos autos, nem quando as duas fases pedem "sem evento").
            // Motivo longo não se resume numa certidão conjunta: a mudança tem termo próprio.
            const grupo = grupoDe(alvo);
            const descricao = `Fase alterada de ${de} para ${alvo.nome}${marcaEspera(retomada, alvo)}${foraDoFluxo ? ' (fora do fluxo do rito)' : contraCondicao ? ' (sem a resposta que o rito pede para esta saída)' : ''}.${pc ? ' Devolução para correção de minuta.' : ''}${textoDispensa(dispensadas)}${motivo ? ` ${motivo}` : ''}${textoAuto}`;
            // A fase de destino pode arquivar ao entrar: a certidão pendente sai antes e a mudança tem termo próprio.
            const arquiva = alvo.ao_entrar?.arquivar === true;
            const junta = !arquiva && !dispensadas.length && destinoMov !== 'nenhum' && descricao.length <= MAX_ITEM_CERTIDAO && mudancaNaCertidao(fases, data.fase_atual, alvo.id);
            const item: ItemCertidao = { seq: 0, fase_id: data.fase_atual, texto: descricao.replace(/\.$/, ''), autor: c.userName, em: new Date().toISOString(), partes: destinoMov === 'autos' };
            const em = emitirSe(arquiva || deveEmitir(fases, data.consolidacao, data.fase_atual, alvo.id) || (junta && antesDeJuntar(data, grupo, item)), tx, c, ref, data);
            if (em.proc !== data) expedidas = 2;
            // Retomada: quem respondia pelo processo continua, mesmo que a fase tire ou designe o responsável ao entrar.
            const efFase = efeitosDaMudanca(data, String(data.fase_atual), alvo, calendario, c.userName, { retomada: comoEstava, designacao });
            // Quem responde pelo processo ao entrar: na correção, quem redigiu a minuta; ao assumir, quem assumiu.
            const comResponsavel = pc ? pc.responsavel_uid : ((retomada || opcoes.assumiu) && data.responsavel_uid) || designacao?.uid;
            const sit = aplicarSituacao(tx, c, registros, alvo, comResponsavel && alvo.situacao_registro?.ao_assumir ? 'ao_assumir' : 'ao_entrar', data,
                designacao?.uid ? { uid: designacao.uid, nome: designacao.nome || '' } : pc?.responsavel_uid ? { uid: pc.responsavel_uid, nome: pc.autor } : undefined);
            registroArquivado = sit.arquivou;
            const ef = { ...efFase, interno: [...efFase.interno, ...sit.notas, ...notaCorrecao] };
            const mov = registrarMovimento(tx, c, ref, em.proc, 'fase', `${descricao}${junta ? ' Entra na certidão conjunta.' : ''}${ef.texto}`,
                { de: data.fase_atual, para: alvo.id, ...(opcoes.automatico ? { automatico: true } : {}), ...(retomada ? { retomada: true } : {}), ...(foraDoFluxo ? { fora_do_fluxo: true } : {}), ...(contraCondicao ? { fora_da_condicao: true } : {}), ...(dispensadas.length ? { dispensadas } : {}), ...(pc ? { correcao_minuta: pc.docId } : {}),
                    ...(junta ? { consolidada: true, ...marcasDoDestino('nenhum') } : marcasDoDestino(destinoMov)) });
            const consolidacao = junta
                ? { consolidacao: itensDepois(em.proc, grupo, { ...item, seq: Number(mov.mov_seq) }) }
                : {};
            const mi = registrarInternos(tx, c, ref, { ...em.proc, ...mov, ...consolidacao }, ef.interno);
            if (ef.interno.length) expedidas += 1;
            const ma = arquiva ? arquivarPelaFase(tx, c, ref, { ...em.proc, ...mov, ...mi }, alvo) : {};
            if (arquiva) expedidas += 1;
            tx.update(ref, {
                ...em.mov, ...mov, ...mi, ...ma, ...consolidacao, fase_atual: alvo.id, ...(comoEstava ? {} : camposAoEntrarNaFase(data, alvo.id)), ...ef.campos, ...camposDaEspera(data, faseSai, alvo),
                ...(pc ? { ...marcarCorrecao(false), responsavel_uid: pc.responsavel_uid } : alvo.espera ? {} : reenviarCorrigidas(c.unidades.find((u) => u.id === data.unidade_atual))),
            });
            const depois = { ...data, ...ef.campos };
            if (!comoEstava) entrou = { fase: alvo, unidadeId: String(data.unidade_atual), proc: depois, remessa: false };
            if (efFase.pendencia) pendenciaAberta = { proc: depois, descricao: efFase.pendencia };
            return { ...mov, ...mi, ...ma };
        }

        if (p.action === 'urgencia') {
            const urgente = p.urgente === true;
            if (urgente === (data.urgente === true)) throw new HttpsError('invalid-argument', urgente ? 'O processo já está marcado como urgente' : 'O processo não está marcado como urgente');
            if (!motivo) throw new HttpsError('invalid-argument', 'Informe o motivo');
            const mov = registrarMovimento(tx, c, ref, data, 'urgencia',
                `${urgente ? 'Processo marcado como urgente' : 'Urgência retirada'}. Motivo: ${motivo}`, { urgente, ...marcasNaFase(data, 'urgencia') });
            tx.update(ref, { ...mov, urgente, urgencia: urgente ? { motivo, por: c.userName, em: new Date().toISOString() } : FieldValue.delete() });
            return mov;
        }

        // ---- Comunicações às partes (intimação, notificação...) ---------------
        if (p.action === 'expedirComunicacao') {
            if (data.status !== 'em_tramitacao') throw new HttpsError('failed-precondition', 'O processo não está em tramitação');
            const lista = (p.comunicacao as { partes_idx?: unknown[] } | undefined)?.partes_idx;
            const saida = { internos: 0, cumpridas: false };
            const r = await expedir(tx, c, ref, data, p.comunicacao, cfgCom!, saida);
            expedidas = (Array.isArray(lista) ? new Set(lista).size || 1 : 1) + saida.internos;
            // Comunicação que cumpre ação do rito numa fase que segue sozinha: confere, depois, se era o que faltava.
            const faseCom = ((data.fases || []) as Fase[]).find((f) => f.id === data.fase_atual);
            tentarAuto = saida.cumpridas && faseCom?.avanco === 'auto' && !opcoes.automatico;
            return r;
        }
        if (p.action === 'tornarSemEfeito') return tornarSemEfeito(tx, c, ref, data, p.comunicacao_id, motivo);

        if (p.action === 'alterarStatus') {
            const status = String(p.status || '');
            if (!['em_tramitacao', 'sobrestado', 'arquivado'].includes(status)) {
                throw new HttpsError('invalid-argument', 'Situação inválida');
            }
            if (status === data.status) throw new HttpsError('invalid-argument', 'O processo já está nessa situação');
            // O rito pode reservar a mudança de situação, na fase, a quem gere a unidade ou à administração.
            const faseSit = faseDoProcesso(data);
            const reservaSit = faseSit?.permissoes?.situacao;
            if (reservaSit && !podeReserva(reservaSit, atorDe(c, data))) {
                throw new HttpsError('permission-denied', `Pelo rito, na fase ${faseSit!.nome} só ${textoReserva(reservaSit)} arquiva, sobresta ou reativa o processo.`);
            }
            if (!motivo) throw new HttpsError('invalid-argument', 'Informe o motivo');
            const rotulo = { em_tramitacao: 'Reativado', sobrestado: 'Sobrestado', arquivado: 'Arquivado' }[status];
            // Arquivar com documento exigido em aberto: o motivo vale como dispensa, e fica dito.
            const dispensadas = status === 'arquivado' ? exigenciasAbertas(data, formAtual).map((e) => e.descricao) : [];
            exigirDispensa(c, data, dispensadas);
            // Arquivar encerra a certidão conjunta pendente (sobrestar, não: o processo volta à mesma fase).
            const em = emitirSe(status === 'arquivado', tx, c, ref, data);
            if (em.proc !== data) expedidas = 2;
            const ef = status === 'arquivado' ? efeitosDaMudanca(data, String(data.fase_atual), null, undefined, c.userName) : SEM_EFEITOS;
            const mov = registrarMovimento(tx, c, ref, em.proc, 'situacao',
                `${rotulo}. Motivo: ${motivo}${dispensadas.length ? ` Exigências do rito não cumpridas: ${dispensadas.join('; ')}.` : ''}${ef.texto}`,
                { de: data.status, para: status, ...(dispensadas.length ? { dispensadas } : {}) });
            const mi = registrarInternos(tx, c, ref, { ...em.proc, ...mov }, ef.interno);
            if (ef.interno.length) expedidas += 1;
            tx.update(ref, { ...em.mov, ...mov, ...mi, status, ...ef.campos });
            return mov;
        }

        if (p.action === 'emitirCertidao') {
            // "Emitir certidão agora": a pendente vai aos autos sem esperar o fim do grupo.
            const em = emitirSe(true, tx, c, ref, data);
            if (em.proc === data) throw new HttpsError('failed-precondition', 'Não há atos aguardando a certidão conjunta');
            tx.update(ref, em.mov);
            return em.mov;
        }

        if (p.action === 'devolverMinuta') {
            // Mesma unidade e mesma fase: a minuta volta a quem a redigiu sem remessa. O registro fica só com a equipe.
            if (!pc) throw new HttpsError('invalid-argument', 'Minuta não informada');
            const mi = registrarInternos(tx, c, ref, data, notaCorrecao);
            tx.update(ref, { ...mi, ...marcarCorrecao(true), ...(pc.responsavel_uid ? { responsavel_uid: pc.responsavel_uid } : {}) });
            return mi;
        }

        // ---- Pendências: o que o decisor precisa apreciar --------------------
        const pendencias = (data.pendencias || []) as Pendencia[];
        const prazos = (data.prazos || []) as Prazo[];
        const agora = new Date().toISOString();

        if (p.action === 'abrirPendencia') {
            const descricao = texto(p.descricao, MAX_TEXTO_LONGO);
            if (!descricao) throw new HttpsError('invalid-argument', 'Descreva o que precisa ser apreciado');
            if (pendencias.length >= MAX_ITENS) throw new HttpsError('resource-exhausted', 'Limite de pendências do processo');
            const nova: Pendencia = {
                id: ref.collection('_').doc().id, tipo: 'manual', descricao, interrompe: p.interrompe === true,
                status: 'aberta', aberta_em: agora, aberta_por: c.userName,
            };
            const lista = [...pendencias, nova];
            const mov = registrarMovimento(tx, c, ref, data, 'pendencia',
                `Pendência aberta para o decisor: ${descricao}${nova.interrompe ? ' (fase interrompida)' : ''}.`, { pendencia_id: nova.id, interrompe: nova.interrompe, ...marcasNaFase(data, 'pendencia') });
            tx.update(ref, { ...mov, pendencias: lista, ...derivados(lista, prazos) });
            pendenciaAberta = { proc: data, descricao };
            return mov;
        }

        if (p.action === 'resolverPendencia') {
            // Apreciar é ato de decisão: só a unidade que decide (o gabinete, por padrão) e tem o processo.
            if (!unidadeDecide(c.unidades.find((u) => u.id === data.unidade_atual))) {
                throw new HttpsError('permission-denied', 'Pendências são apreciadas pelo gabinete ou por outra unidade que decida. Faça a conclusão do processo antes.');
            }
            const alvo = pendencias.find((x) => x.id === p.pendencia_id && x.status === 'aberta');
            if (!alvo) throw new HttpsError('not-found', 'Pendência aberta não encontrada');
            const resolucao = texto(p.resolucao, MAX_TEXTO_LONGO);
            if (!resolucao) throw new HttpsError('invalid-argument', 'Registre a decisão sobre a pendência');
            const lista = pendencias.map((x) => (x.id === alvo.id
                ? { ...x, status: 'resolvida' as const, resolvida_em: agora, resolvida_por: c.userName, resolucao }
                : x));
            const der = derivados(lista, prazos);
            const mov = registrarMovimento(tx, c, ref, data, 'pendencia_resolvida',
                `Pendência apreciada${alvo.tipo === 'manual' ? '' : ` (${alvo.descricao})`}: ${resolucao}${alvo.interrompe && !der.fase_suspensa ? ' Fase retomada.' : ''}`,
                { pendencia_id: alvo.id, ...marcasNaFase(data, 'pendencia') });
            tx.update(ref, { ...mov, pendencias: lista, ...der });
            return mov;
        }

        // ---- Prazos -----------------------------------------------------------
        if (p.action === 'abrirPrazo') {
            const descricao = texto(p.descricao, MAX_TEXTO_LONGO);
            const dias = Number(p.dias);
            const contagem: Contagem = p.contagem === 'corridos' ? 'corridos' : 'uteis';
            if (!descricao) throw new HttpsError('invalid-argument', 'Descreva o prazo');
            if (!Number.isInteger(dias) || dias < 1 || dias > MAX_PRAZO_DIAS) throw new HttpsError('invalid-argument', 'Informe os dias do prazo');
            if (prazos.length >= MAX_ITENS) throw new HttpsError('resource-exhausted', 'Limite de prazos do processo');
            const inicio = hojeBrasil();
            const novo: Prazo = {
                id: ref.collection('_').doc().id, descricao, destinatario: texto(p.destinatario), dias, contagem,
                inicio, vence_em: calcularVencimento(inicio, dias, contagem, calendario), status: 'aberto',
                aberto_em: agora, aberto_por: c.userName,
            };
            const lista = [...prazos, novo];
            const mov = registrarMovimento(tx, c, ref, data, 'prazo',
                `Prazo de ${dias} dias ${contagem === 'uteis' ? 'úteis' : 'corridos'} aberto: ${descricao}${novo.destinatario ? ` (${novo.destinatario})` : ''}. Vence em ${novo.vence_em.split('-').reverse().join('/')}.`,
                { prazo_id: novo.id, vence_em: novo.vence_em, ...marcasNaFase(data, 'prazo') });
            tx.update(ref, { ...mov, prazos: lista, ...derivados(pendencias, lista) });
            return mov;
        }

        if (p.action === 'abrirCronograma') {
            // Cronograma de obrigações fora do rito: o mesmo registro da ação "Registrar o cronograma".
            let itens: ItemObrigacao[] = [];
            try { itens = sanitizeObrigacoes((p as unknown as { itens?: unknown }).itens); } catch (e) { erroUsuario(e); }
            if (prazos.length + itens.length > MAX_ITENS) throw new HttpsError('resource-exhausted', 'Limite de prazos do processo');
            const destinatario = texto(p.destinatario, 120);
            const lista = [...prazos, ...prazosDoCronograma(itens, { hoje: hojeBrasil(), agora, quem: c.userName, destinatario, novoId: () => ref.collection('_').doc().id })];
            const mov = registrarMovimento(tx, c, ref, data, 'prazo',
                `Cronograma de obrigações registrado: ${resumoDoCronograma(itens)}${destinatario ? `, a cargo de ${destinatario}` : ''}.`, { cronograma: itens.length, ...marcasNaFase(data, 'prazo') });
            tx.update(ref, { ...mov, prazos: lista, ...derivados(pendencias, lista) });
            return mov;
        }

        if (p.action === 'encerrarPrazo') {
            const alvo = prazos.find((x) => x.id === p.prazo_id && x.status === 'aberto');
            if (!alvo) throw new HttpsError('not-found', 'Prazo aberto não encontrado');
            const res = p.resultado === 'cancelado' ? 'cancelado' : 'cumprido';
            const hoje = hojeBrasil();
            const lista = prazos.map((x) => (x.id === alvo.id ? { ...x, status: res as Prazo['status'], encerrado_em: hoje, encerrado_por: c.userName } : x));
            const quando = res === 'cumprido' ? (hoje <= alvo.vence_em ? ' no prazo' : ' fora do prazo') : '';
            const mov = registrarMovimento(tx, c, ref, data, 'prazo_encerrado',
                `Prazo ${res}${quando}: ${alvo.descricao}.${motivo ? ` ${motivo}` : ''}`, { prazo_id: alvo.id, resultado: res, ...(alvo.automatico === true ? marcasDoDestino('informacao') : marcasNaFase(data, 'prazo')) });
            tx.update(ref, { ...mov, prazos: lista, ...derivados(pendencias, lista) });
            return mov;
        }

        // Prorrogar (o prazo corre) ou devolver (já venceu): certidão nos autos e, se é
        // o prazo de resposta de uma comunicação, ela acompanha; a devolução reabre a espera.
        if (p.action === 'prorrogarPrazo' || p.action === 'devolverPrazo') {
            const tipo = p.action === 'prorrogarPrazo' ? 'prorrogacao' : 'devolucao';
            const alvo = prazos.find((x) => x.id === p.prazo_id);
            if (!alvo) throw new HttpsError('not-found', 'Prazo não encontrado');
            let aj!: ReturnType<typeof ajustarPrazo>;
            try { aj = ajustarPrazo(alvo, tipo, p.dias, motivo, hojeBrasil(), calendario, { em: agora, por: c.userName }); } catch (e) { throw new HttpsError('invalid-argument', (e as Error).message); }
            const lista = prazos.map((x) => (x.id === alvo.id ? aj.prazo : x));
            const com = ajustarComunicacao(data, alvo.id, aj.prazo.vence_em, tipo, faseQueEspera<Fase>(data));
            // Prazo da parte (de comunicação) é ato público; o interno da fase fica nas informações.
            const marcas = com ? {} : alvo.automatico === true ? marcasDoDestino('informacao') : marcasNaFase(data, 'prazo');
            const mov = registrarMovimento(tx, c, ref, data, tipo === 'prorrogacao' ? 'prazo_prorrogado' : 'prazo_devolvido', aj.texto,
                { prazo_id: alvo.id, vence_em: aj.prazo.vence_em, ...marcas });
            const comCampos = com ? {
                comunicacoes: com.comunicacoes,
                ...(com.acoes_feitas ? { acoes_feitas: com.acoes_feitas, acoes_respostas: com.acoes_respostas } : {}),
            } : {};
            const notas = com?.reabertas.length ? [`Com a devolução do prazo, a espera da resposta volta a correr (${com.reabertas.length === 1 ? 'uma ação' : `${com.reabertas.length} ações`} do rito).`] : [];
            const ac = com ? acertarAcoesDoRito(tx, c, ref, { ...data, ...mov, ...comCampos }, notas) : { campos: {} };
            tx.update(ref, { ...mov, prazos: lista, ...derivados(pendencias, lista), ...comCampos, ...ac.campos });
            return { ...mov, ...ac.campos };
        }

        if (p.action === 'convidarParte' || p.action === 'revogarParte') {
            const idx = Number(p.parte_idx);
            const partes = [...(data.partes || [])];
            const parte = partes[idx];
            if (!Number.isInteger(idx) || !parte) throw new HttpsError('invalid-argument', 'Parte inválida');
            if (parte.retirada) throw new HttpsError('failed-precondition', `${parte.nome} foi retirada do processo`);
            // Alvo: a própria parte, um representante já listado (representante_idx)
            // ou um representante novo ({ nome, email }). Cada um tem a própria conta.
            type Rep = { nome: string; email?: string; uid?: string; convite_hash?: string } & Representacao;
            const reps: Rep[] = [...((parte.representantes || []) as Rep[])];
            let ridx = p.representante_idx === undefined || p.representante_idx === null ? -1 : Number(p.representante_idx);
            const novoRep = p.action === 'convidarParte' && p.representante && typeof p.representante === 'object' ? p.representante as Record<string, unknown> : null;
            if (novoRep) {
                const nome = texto(novoRep.nome, 120);
                if (!nome) throw new HttpsError('invalid-argument', 'Informe o nome do representante');
                if (reps.length >= MAX_REPRESENTANTES) throw new HttpsError('invalid-argument', `Até ${MAX_REPRESENTANTES} representantes por parte`);
                const emailRep = texto(novoRep.email, 120);
                // Qualidade (advogado, defensor…), inscrição e a conferência da procuração.
                let rep: Representacao = {};
                try { rep = sanitizeRepresentacao(novoRep); } catch (e) { erroUsuario(e); }
                reps.push({ nome, ...(emailRep ? { email: emailRep } : {}), ...rep });
                ridx = reps.length - 1;
            }
            const alvo: Rep = ridx >= 0 ? reps[ridx] : parte;
            if (!alvo) throw new HttpsError('invalid-argument', 'Representante inválido');
            const np = nomeDoPolo(data.nomes_polos, parte.polo);
            const rotulo = ridx >= 0 ? `${nomeQualificado(alvo)}, representante de ${parte.nome} (${np})` : `${parte.nome} (${np})`;
            const dadosMov = { parte_idx: idx, ...(ridx >= 0 ? { representante: alvo.nome } : {}) };
            // Convite anterior ainda não usado deixa de valer em qualquer dos dois casos.
            if (alvo.convite_hash) tx.set(db.collection(COL.convites).doc(alvo.convite_hash), { revogado: true }, { merge: true });
            if (p.action === 'revogarParte') {
                const antigo = alvo.uid;
                // A parte continua no processo; sem conta nem convite, não há o que revogar.
                if (ridx < 0 && !antigo && !alvo.convite_hash) throw new HttpsError('failed-precondition', `${parte.nome} não tem acesso nem convite pendente no portal`);
                if (ridx >= 0) {
                    reps.splice(ridx, 1);
                    partes[idx] = { ...parte, representantes: reps };
                } else {
                    const { uid: _u, convite_hash: _c, ...resto } = parte;
                    partes[idx] = resto;
                }
                const mov = registrarMovimento(tx, c, ref, data, 'acesso_revogado',
                    antigo || alvo.convite_hash ? `Acesso de ${rotulo} ao portal das partes revogado.` : `${rotulo} retirado do processo.`, dadosMov);
                tx.update(ref, { ...mov, partes, ...(antigo ? { partes_uids: FieldValue.arrayRemove(antigo) } : {}) });
                return mov;
            }
            if (alvo.uid) throw new HttpsError('failed-precondition', `${ridx >= 0 ? 'Este representante' : 'Esta parte'} já acompanha o processo. Revogue o acesso antes de convidar de novo.`);
            const email = texto(p.email, 120) || alvo.email || '';
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('invalid-argument', 'E-mail inválido');
            convite.token = randomBytes(24).toString('base64url');
            convite.email = email;
            convite.parte = alvo.nome;
            convite.representaQuem = ridx >= 0 ? parte.nome : '';
            convite.numero = data.numero;
            const hash = sha256(convite.token);
            tx.set(db.collection(COL.convites).doc(hash), {
                organization_id: orgId, processo_id: ref.id, parte_idx: idx, parte_nome: parte.nome, email,
                representante_idx: ridx >= 0 ? ridx : null, representante_nome: ridx >= 0 ? alvo.nome : null,
                criado_por: c.ctx.uid, criado_em: new Date().toISOString(),
                expira_em: new Date(Date.now() + CONVITE_DIAS * 86400000).toISOString(), usado_por: null, revogado: false,
            });
            const atualizado = { ...alvo, convite_hash: hash, ...(email ? { email } : {}) };
            if (ridx >= 0) { reps[ridx] = atualizado; partes[idx] = { ...parte, representantes: reps }; } else partes[idx] = atualizado;
            const mov = registrarMovimento(tx, c, ref, data, 'convite',
                `${rotulo} convidado a acompanhar o processo pelo portal das partes${email ? ' (convite por e-mail)' : ''}${novoRep && (alvo as Rep).poderes ? '. Procuração ou ato de representação conferido' : ''}.`, dadosMov);
            tx.update(ref, { ...mov, partes });
            return mov;
        }

        throw new HttpsError('invalid-argument', 'Ação desconhecida');
    });
    // Partes habilitadas recebem e-mail dos movimentos públicos (fora da transação, sem travar o ato).
    void avisarPartesDoMovimento(db, String(p.id), undefined, expedidas);
    // Registro ligado arquivado pela regra da fase: mesmo webhook de quando se arquiva no quadro.
    avisarArquivado(orgId, registroArquivado);
    const r = recebeu as { unidadeId: string; proc: admin.firestore.DocumentData } | null;
    const en = entrou as { fase: Fase; unidadeId: string; proc: admin.firestore.DocumentData; remessa: boolean } | null;
    corrigidas.forEach((x) => void avisarMinuta(c, x.uid, x.proc, String(p.id), x.titulo, 'corrigida'));
    const recado = pc ? `Minuta devolvida para correção (${pc.titulo}): ${pc.motivo}`.slice(0, MAX_TEXTO_LONGO) : motivo || texto(p.orientacao, MAX_TEXTO_LONGO);
    // A fase que diz quem avisar decide o aviso da entrada (inclusive nenhum); sem isso, vale o de sempre: a unidade que recebe a remessa.
    if (en?.fase.aviso?.para) void avisarEntradaNaFase(c, en.fase, en.unidadeId, en.proc, String(p.id), en.remessa, recado);
    else if (r) void avisarUnidadeRecebeu(c, r.unidadeId, r.proc, String(p.id), recado, en?.fase.aviso?.mensagem);
    const pa = pendenciaAberta as { proc: admin.firestore.DocumentData; descricao: string } | null;
    if (pa) void avisarPendencia(c, pa.proc, String(p.id), pa.descricao);
    if (convite.token) {
        const link = `${APP_URL}/Portal?convite=${convite.token}`;
        const enviado = convite.email ? await sendEmail({
            to: convite.email,
            subject: `Convite para acompanhar o processo ${convite.numero}`,
            html: `<p>Olá, ${escapar(convite.parte)}.</p><p>Você foi habilitado a acompanhar o processo <b>${escapar(convite.numero)}</b>${convite.representaQuem ? ` como representante de <b>${escapar(convite.representaQuem)}</b>` : ''} e a peticionar nele pelo portal das partes.</p><p><a href="${link}">Aceitar o convite</a> (vale por ${CONVITE_DIAS} dias).</p><p>Entre com sua conta Google ou crie uma senha. Se você não esperava este e-mail, ignore-o.</p>`,
        }).catch(() => false) : false;
        return { success: true, version: resultado.version, link, emailEnviado: enviado };
    }
    if (tentarAuto || seguirAoAssumir) {
        const auto = await avancarSozinho(c, String(p.id), seguirAoAssumir);
        if (auto) return auto;
    }
    // Obrigação encerrada, cronograma registrado ou fase nova: com tudo cumprido, a ação que espera o cronograma se cumpre.
    if (temQuitacao && ['encerrarPrazo', 'avancarFase', 'tramitar', 'marcarAcao'].includes(String(p.action))) {
        const q = await cumprirQuitacao(c, String(p.id));
        if (q) return { success: true, version: q.version, automaticas: true };
    }
    // Entrou em fase, os dados mudaram ou a ação preencheu um campo: o que o processo já informa cumpre as ações ligadas.
    if (ligacoes && !opcoes.doProcesso && ['avancarFase', 'tramitar', 'alterarDados', 'marcarAcao', 'alterarStatus'].includes(String(p.action))) {
        const a = await cumprirPeloProcesso(c, String(p.id));
        if (a) return { success: true, version: a.version, automaticas: true };
    }
    return { success: true, version: resultado.version };
}
