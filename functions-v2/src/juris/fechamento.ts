import * as admin from '../shared/admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { vinculoBloqueado } from '../shared/vinculo';
import { comportamentoDaRealizacao, resolveJurimetriaSettings, JurimetriaSettings } from '../shared/jurimetria';
import { lerFlags, modulosAtivos } from '../shared/modulos';
import { comRegistro } from '../shared/rotinas';
import {
    AUTOMACOES_TRIBUNAL,
    CAMPOS_PROPOSTA,
    CampoProposta,
    FLAG_AUTOMACOES_TRIBUNAL,
    FechamentoConfig,
    linhaDaImportacao,
    sanitizeProposta,
} from '../shared/tribunal/fechamentoConfig';
import {
    ConfigIAFechamento, SISTEMA_SUGESTAO, camposParaSugerir, configTribunalIA, lerSugestao, nomesNosTrechos, pedidoSugestao,
} from '../shared/tribunal/fechamentoIA';
import * as SG from '../shared/labSeguranca';
import { aprenderNomes } from '../shared/servicosDocumento';
import { iaDoOrgao } from '../shared/laboratorio';
import { executarIA, Recusa } from '../laboratorio/motor';
import { comTarefa } from '../laboratorio/tarefasAcao';
import { ErroIA } from '../laboratorio/ia';

// ============================================================================
// jurisFechamento — fechamento do mês dos júris pelo eproc logado
// ----------------------------------------------------------------------------
// O SERVIDOR NUNCA ENTRA NO EPROC. Ele só organiza a fila: quais júris
// Pendentes do mês ler, quem está lendo, o que voltou. Quem lê é o computador
// da própria pessoa (Conector de PC ou extensão do navegador), com o login
// dela, e devolve só campos e trechos curtos (shared/tribunal/). O resultado
// passa pela conferência e pela importação normal da Jurimetria (prévia,
// seleção linha a linha, histórico); nada é gravado nos júris daqui.
//
// Coleções (só as Functions escrevem e leem):
//   tribunalExecucoes/{id}         uma execução (órgão, mês, modo, situação)
//   tribunalExecucoes/{id}/itens/{juriId}  um júri da fila com a proposta lida
// Os trechos-fonte são apagados depois de `retencaoDias` (tribunalRetencao).
// ============================================================================

export const COL_EXEC = 'tribunalExecucoes';
const AUTOMACAO = AUTOMACOES_TRIBUNAL[0].id;
const MAX_ITENS = 300;
const RESERVA_MS = 5 * 60_000;

type Modo = 'pc' | 'extensao';

interface Pedido {
    action?: string;
    organizationId?: string;
    mes?: string;
    inicio?: string;
    fim?: string;
    modo?: string;
    dispositivo?: string;
    execucaoId?: string;
    itemId?: string;
    proposta?: unknown;
    erro?: string;
    campo?: string;
    valor?: string;
    limpar?: boolean;
    sondar?: boolean;
}

export interface Contexto {
    orgId: string;
    org: Record<string, unknown>;
    settings: JurimetriaSettings;
    cfg: FechamentoConfig;
}

const idValido = (v: unknown) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');

/**
 * Travas que valem para todo pedido: flag da plataforma, Jurimetria ativa no
 * órgão e fechamento ligado pelo admin. Usada também pela porta do Conector.
 */
export async function contextoDoOrgao(db: admin.firestore.Firestore, orgId: string): Promise<Contexto> {
    const [orgSnap, flags] = await Promise.all([db.collection('organizations').doc(orgId).get(), lerFlags(db)]);
    if (!orgSnap.exists) throw new HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgSnap.data() as Record<string, unknown>;
    if (flags[FLAG_AUTOMACOES_TRIBUNAL] !== true) {
        throw new HttpsError('failed-precondition', 'As automações de tribunal estão desligadas na plataforma.');
    }
    if (!modulosAtivos(org, flags).juri) {
        throw new HttpsError('failed-precondition', 'A Jurimetria não está ativa neste órgão.');
    }
    const settings = resolveJurimetriaSettings(org);
    if (!settings.fechamento.ativo) {
        throw new HttpsError('failed-precondition', 'O fechamento do mês está desligado na configuração da Jurimetria (Painel Administrativo → Jurimetria → Fechamento do mês).');
    }
    return { orgId, org, settings, cfg: settings.fechamento };
}

/** Configuração que o computador precisa para ler (sem nada do órgão além disso). */
export function configDoLeitor(cfg: FechamentoConfig) {
    return {
        eprocUrl: cfg.eprocUrl,
        campoPesquisa: cfg.campoPesquisa,
        seletores: cfg.seletores,
        regras: cfg.regras,
        intervaloSegundos: cfg.intervaloSegundos,
    };
}

/** Configuração da sugestão por IA, se a IA do órgão está ligada e ela também; senão null (não exige o Laboratório). */
async function iaDoFechamento(db: admin.firestore.Firestore, orgId: string): Promise<ConfigIAFechamento | null> {
    const [org, lab] = await Promise.all([db.collection('organizations').doc(orgId).get(), db.collection('labConfig').doc(orgId).get()]);
    if (!iaDoOrgao(org.data()).ativo) return null;
    const cfg = configTribunalIA(lab.data()?.tribunal_ia).jurimetria_fechamento;
    return cfg.ativo ? cfg : null;
}

function mesValido(mes: unknown): { ini: string; fim: string } | null {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(mes || ''));
    if (!m) return null;
    const ano = Number(m[1]);
    const mm = Number(m[2]);
    const ultimo = new Date(Date.UTC(ano, mm, 0)).getUTCDate();
    return { ini: `${m[1]}-${m[2]}-01`, fim: `${m[1]}-${m[2]}-${String(ultimo).padStart(2, '0')}` };
}

const MAX_DIAS_PERIODO = 366;

/** Data AAAA-MM-DD que existe no calendário. */
function dataValida(v: unknown): string {
    const s = String(v || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : '';
}

/** Período pedido: início e fim (AAAA-MM-DD, até 366 dias) ou, como antes, um mês (AAAA-MM). */
export function periodoValido(p: { inicio?: unknown; fim?: unknown; mes?: unknown }): { ini: string; fim: string } | null {
    if (p.inicio !== undefined || p.fim !== undefined) {
        const ini = dataValida(p.inicio);
        const fim = dataValida(p.fim);
        if (!ini || !fim || fim < ini) return null;
        const dias = (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${ini}T00:00:00Z`)) / 86_400_000 + 1;
        return dias <= MAX_DIAS_PERIODO ? { ini, fim } : null;
    }
    return mesValido(p.mes);
}

/** Período de uma execução gravada (as antigas só têm o mês). */
function periodoDaExecucao(d: Record<string, any>): { ini: string; fim: string } | null {
    return d.inicio && d.fim ? { ini: String(d.inicio), fim: String(d.fim) } : mesValido(d.mes);
}

/** "12/2026" para o mês inteiro; "01/12/2026 a 05/12/2026" para outro período. */
export function rotuloPeriodo(ini: string, fim: string): string {
    const br = (s: string) => s.split('-').reverse().join('/');
    const mes = mesValido(ini.slice(0, 7));
    return mes && mes.ini === ini && mes.fim === fim ? br(ini.slice(0, 7)) : `${br(ini)} a ${br(fim)}`;
}

async function execucaoDoOrgao(db: admin.firestore.Firestore, orgId: string, execucaoId: unknown) {
    const ref = db.collection(COL_EXEC).doc(idValido(execucaoId) || '-');
    const snap = await ref.get();
    const d = snap.data();
    if (!d || d.organization_id !== orgId || d.automacao !== AUTOMACAO) throw new HttpsError('not-found', 'Execução não encontrada.');
    return { ref, d };
}

/** Leituras em andamento que este computador deve fazer (modo PC, criadas pela dona do computador). */
export async function leiturasDoComputador(db: admin.firestore.Firestore, orgId: string, dispositivoId: string, uid: string): Promise<string[]> {
    const s = await db.collection(COL_EXEC).where('dispositivo_id', '==', dispositivoId).where('situacao', '==', 'em_andamento').limit(5).get();
    return s.docs.filter((d) => {
        const x = d.data();
        return x.organization_id === orgId && x.automacao === AUTOMACAO && x.modo === 'pc' && x.criado_por === uid;
    }).map((d) => d.id);
}

/**
 * Porta do Conector de PC (laboratorioPC, ações tribunal_*): o computador pede o
 * próximo júri e entrega o que leu. Só a leitura deste computador, criada pela
 * dona dele, com as travas do órgão valendo a cada pedido.
 */
export async function tribunalPeloComputador(
    db: admin.firestore.Firestore,
    disp: { id: string; organization_id: string; uid: string },
    p: { action?: string; execucao?: unknown; itemId?: unknown; proposta?: unknown; erro?: unknown; sondar?: unknown }
) {
    const ctx = await contextoDoOrgao(db, disp.organization_id);
    if (!ctx.cfg.modos.pc) throw new HttpsError('failed-precondition', 'O Conector de PC não está permitido no fechamento deste órgão.');
    const { ref, d } = await execucaoDoOrgao(db, disp.organization_id, p.execucao);
    if (d.modo !== 'pc' || d.dispositivo_id !== disp.id || d.criado_por !== disp.uid) {
        throw new HttpsError('permission-denied', 'Esta leitura não é deste computador.');
    }
    const quem = `d:${disp.id}`;
    if (p.action === 'tribunal_proximo') {
        // sondar: só a configuração, sem reservar (o conector confere o login antes).
        if (p.sondar === true) return { item: null, leitor: configDoLeitor(ctx.cfg) };
        return { item: await reservarProximo(db, ref, quem), leitor: configDoLeitor(ctx.cfg) };
    }
    if (p.action === 'tribunal_receber') return receberResultado(db, ref, p.itemId, quem, p.proposta, p.erro, ctx.settings);
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
}

/** Reserva o próximo júri da fila (ou um "lendo" cuja reserva venceu). */
export async function reservarProximo(
    db: admin.firestore.Firestore,
    execRef: admin.firestore.DocumentReference,
    quem: string
): Promise<{ id: string; numero_processo: string; data_juri: string } | null> {
    const exec = (await execRef.get()).data();
    if (!exec || exec.situacao !== 'em_andamento') return null;
    const agora = Date.now();
    const candidatos = await execRef.collection('itens').where('situacao', 'in', ['na_fila', 'lendo']).limit(50).get();
    const ordenados = candidatos.docs
        .filter((d) => d.data().situacao === 'na_fila' || Number(d.data().reservado_ate) < agora)
        .sort((a, b) => String(a.data().data_juri).localeCompare(String(b.data().data_juri)) || a.id.localeCompare(b.id));
    for (const doc of ordenados) {
        const ok = await db.runTransaction(async (tx) => {
            const x = (await tx.get(doc.ref)).data();
            if (!x || !(x.situacao === 'na_fila' || (x.situacao === 'lendo' && Number(x.reservado_ate) < Date.now()))) return false;
            tx.update(doc.ref, {
                situacao: 'lendo', reservado_ate: Date.now() + RESERVA_MS, reservado_por: quem,
                tentativas: FieldValue.increment(1), atualizado_em: FieldValue.serverTimestamp(),
            });
            return true;
        });
        if (ok) {
            const x = doc.data();
            return { id: doc.id, numero_processo: String(x.numero_processo), data_juri: String(x.data_juri) };
        }
    }
    return null;
}

/** Fecha a execução quando não sobra nada na fila nem em leitura. */
async function talvezConcluir(execRef: admin.firestore.DocumentReference) {
    const resta = await execRef.collection('itens').where('situacao', 'in', ['na_fila', 'lendo']).limit(1).get();
    if (resta.empty) {
        await execRef.update({ situacao: 'concluida', concluida_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp() });
    }
}

/** Grava o que o computador leu (proposta validada) ou o erro daquele júri. */
export async function receberResultado(
    db: admin.firestore.Firestore,
    execRef: admin.firestore.DocumentReference,
    itemId: unknown,
    quem: string,
    proposta: unknown,
    erro: unknown,
    settings: Pick<JurimetriaSettings, 'resultados' | 'tipos'>
): Promise<{ ok: true }> {
    const listas = { resultados: settings.resultados, tipos: settings.tipos.map((t) => t.sigla) };
    const itemRef = execRef.collection('itens').doc(idValido(itemId) || '-');
    await db.runTransaction(async (tx) => {
        const x = (await tx.get(itemRef)).data();
        if (!x) throw new HttpsError('not-found', 'Júri não está nesta execução.');
        if (x.situacao !== 'lendo' || x.reservado_por !== quem) {
            throw new HttpsError('failed-precondition', 'Este júri não está reservado para quem enviou o resultado.');
        }
        const msgErro = String(erro ?? '').trim().slice(0, 300);
        if (msgErro) {
            tx.update(itemRef, { situacao: 'erro', erro: msgErro, reservado_ate: 0, atualizado_em: FieldValue.serverTimestamp() });
        } else {
            tx.update(itemRef, {
                situacao: 'lido', proposta: sanitizeProposta(proposta, listas), erro: '', reservado_ate: 0,
                lido_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp(),
            });
        }
    });
    await execRef.update({ atualizado_em: FieldValue.serverTimestamp() });
    await talvezConcluir(execRef);
    return { ok: true };
}

function resumoExecucao(id: string, d: Record<string, any>) {
    const ts = (v: any) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : null);
    return {
        id, mes: d.mes, inicio: periodoDaExecucao(d)?.ini || '', fim: periodoDaExecucao(d)?.fim || '', modo: d.modo, situacao: d.situacao, total: d.total || 0,
        criado_por: d.criado_por || '', criado_por_nome: d.criado_por_nome || '', criado_em: ts(d.criado_em), atualizado_em: ts(d.atualizado_em),
        dispositivo_id: d.dispositivo_id || null, trechos_apagados: d.trechos_apagados === true,
    };
}

function valorAjusteValido(campo: CampoProposta, valor: string, settings: JurimetriaSettings): boolean {
    if (valor === '') return true;
    switch (campo) {
        case 'realizacao': return ['realizado', 'redesignado', 'cancelado', 'pendente'].includes(valor);
        case 'resultado': return settings.resultados.includes(valor);
        case 'tipo': return settings.tipos.some((t) => t.sigla === valor);
        case 'horario': return /^([01]\d|2[0-3])h[0-5]\d$/.test(valor);
        case 'promotor': return /^[\p{L}' .-]{3,160}$/u.test(valor);
        default: return false;
    }
}

export const jurisFechamento = onCall<Pedido>({ region: 'southamerica-east1', memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no SIGO para continuar.');
    const p = request.data || {};
    const orgId = idValido(p.organizationId);
    if (!orgId) throw new HttpsError('invalid-argument', 'organizationId é obrigatório.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const vinc = await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get();
    if (!vinc.exists || vinculoBloqueado(vinc.data())) throw new HttpsError('permission-denied', 'Você não é membro deste órgão.');
    const nome = String(request.auth.token.name || vinc.data()?.user_name || 'Usuário').slice(0, 120);

    // Leitura do que já existe vale mesmo com o fechamento desligado depois (para conferir e importar).
    if (p.action === 'listar') {
        const snap = await db.collection(COL_EXEC).where('organization_id', '==', orgId).limit(60).get();
        const lista = snap.docs.filter((d) => d.data().automacao === AUTOMACAO).map((d) => resumoExecucao(d.id, d.data()))
            .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em))).slice(0, 12);
        return { execucoes: lista };
    }

    if (p.action === 'estado') {
        const { ref, d } = await execucaoDoOrgao(db, orgId, p.execucaoId);
        const itens = await ref.collection('itens').limit(MAX_ITENS).get();
        return {
            execucao: resumoExecucao(ref.id, d),
            itens: itens.docs.map((i) => {
                const x = i.data();
                return {
                    id: i.id, numero_processo: x.numero_processo, data_juri: x.data_juri, situacao: x.situacao,
                    erro: x.erro || '', proposta: x.proposta || null, ajustes: x.ajustes || {}, tentativas: x.tentativas || 0,
                    sugestoes: x.sugestoes || {},
                };
            }).sort((a, b) => String(a.data_juri).localeCompare(String(b.data_juri)) || a.numero_processo.localeCompare(b.numero_processo)),
            // Sugestão por IA (Painel Administrativo › Jurimetria › Fechamento do mês) disponível neste órgão.
            ia_sugestao: await iaDoFechamento(db, orgId).then((c) => !!c, () => false),
        };
    }

    if (p.action === 'previa') {
        const { ref, d } = await execucaoDoOrgao(db, orgId, p.execucaoId);
        const settings = resolveJurimetriaSettings((await db.collection('organizations').doc(orgId).get()).data());
        const itens = await ref.collection('itens').where('situacao', '==', 'lido').limit(MAX_ITENS).get();
        const linhas = itens.docs
            .map((i) => linhaDaImportacao({ numero_processo: i.data().numero_processo, data_juri: i.data().data_juri, proposta: i.data().proposta, ajustes: i.data().ajustes }, settings.fechamento))
            .filter((l): l is Record<string, string> => !!l);
        const per = periodoDaExecucao(d);
        return { linhas, fileName: `Fechamento ${per ? rotuloPeriodo(per.ini, per.fim) : String(d.mes || '')} (eproc)` };
    }

    // Daqui em diante, a automação precisa estar ligada.
    const ctx = await contextoDoOrgao(db, orgId);

    // Computadores pareados da própria pessoa (para escolher no modo PC).
    if (p.action === 'computadores') {
        const s = await db.collection('labDispositivos').where('organization_id', '==', orgId).where('uid', '==', uid).limit(20).get();
        return {
            computadores: s.docs.filter((x) => x.data().ativo).map((x) => ({
                id: x.id, nome: String(x.data().nome || 'Computador'), versao: String(x.data().versao || ''),
            })),
        };
    }

    if (p.action === 'criar') {
        const mes = periodoValido(p);
        if (!mes) throw new HttpsError('invalid-argument', `Informe o período: data de início e de fim (até ${MAX_DIAS_PERIODO} dias, o fim no início ou depois).`);
        const modo = (p.modo === 'pc' || p.modo === 'extensao' ? p.modo : '') as Modo | '';
        if (!modo || !ctx.cfg.modos[modo]) throw new HttpsError('invalid-argument', 'Modo não permitido neste órgão.');
        let dispositivo: string | null = null;
        if (modo === 'pc') {
            dispositivo = idValido(p.dispositivo);
            const disp = dispositivo ? (await db.collection('labDispositivos').doc(dispositivo).get()).data() : null;
            if (!disp || !disp.ativo || disp.organization_id !== orgId || disp.uid !== uid) {
                throw new HttpsError('failed-precondition', 'Escolha um dos seus computadores pareados (Perfil › Meus computadores).');
            }
        }
        const aberta = await db.collection(COL_EXEC).where('organization_id', '==', orgId).where('situacao', '==', 'em_andamento').limit(5).get();
        // Duas leituras abertas com dias em comum disputariam os mesmos júris.
        if (aberta.docs.some((x) => {
            const outro = x.data().automacao === AUTOMACAO ? periodoDaExecucao(x.data()) : null;
            return !!outro && outro.ini <= mes.fim && mes.ini <= outro.fim;
        })) {
            throw new HttpsError('already-exists', 'Já há uma leitura em andamento com dias deste período. Acompanhe ou cancele a que está aberta.');
        }
        const juris = await db.collection('juris').where('organization_id', '==', orgId)
            .where('data_juri', '>=', mes.ini).where('data_juri', '<=', mes.fim)
            // Ordem decrescente de propósito: é o índice composto que existe (organization_id ASC, data_juri DESC).
            // Sem o orderBy o Firestore pede (organization_id, data_juri ASC), que não existe, e a consulta falha
            // com FAILED_PRECONDITION (o emulador não confere índices; em produção virava INTERNAL 500).
            .orderBy('data_juri', 'desc').limit(2000).get();
        const pendentes = juris.docs.filter((j) => {
            const x = j.data();
            return !x.deleted && comportamentoDaRealizacao(String(x.realizacao || 'realizado')) === 'pendente' && String(x.numero_processo || '').replace(/\D/g, '').length >= 15;
        });
        if (pendentes.length === 0) throw new HttpsError('failed-precondition', 'Nenhum júri Pendente com número de processo neste período.');
        if (pendentes.length > MAX_ITENS) throw new HttpsError('failed-precondition', `São ${pendentes.length} júris Pendentes; o limite por leitura é ${MAX_ITENS}.`);
        const ref = db.collection(COL_EXEC).doc();
        const apagar = Timestamp.fromMillis(Date.now() + ctx.cfg.retencaoDias * 86_400_000);
        const batch = db.batch();
        batch.set(ref, {
            organization_id: orgId, automacao: AUTOMACAO, mes: mes.ini.slice(0, 7), inicio: mes.ini, fim: mes.fim, modo, dispositivo_id: dispositivo,
            situacao: 'em_andamento', total: pendentes.length, criado_por: uid, criado_por_nome: nome,
            criado_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp(), apagar_trechos_em: apagar,
        });
        for (const j of pendentes) {
            batch.set(ref.collection('itens').doc(j.id), {
                juri_id: j.id, numero_processo: String(j.data().numero_processo).slice(0, 60), data_juri: String(j.data().data_juri),
                situacao: 'na_fila', reservado_ate: 0, tentativas: 0, atualizado_em: FieldValue.serverTimestamp(),
            });
        }
        await batch.commit();
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'JURIMETRIA_FECHAMENTO_CRIADO',
            details: { execucao: ref.id, inicio: mes.ini, fim: mes.fim, modo, total: pendentes.length }, timestamp: FieldValue.serverTimestamp(),
        });
        return { execucaoId: ref.id, total: pendentes.length, leitor: configDoLeitor(ctx.cfg) };
    }

    const { ref, d } = await execucaoDoOrgao(db, orgId, p.execucaoId);

    if (p.action === 'cancelar') {
        if (d.situacao !== 'em_andamento') return { ok: true };
        const fila = await ref.collection('itens').where('situacao', 'in', ['na_fila', 'lendo']).limit(MAX_ITENS).get();
        const batch = db.batch();
        fila.docs.forEach((i) => batch.update(i.ref, { situacao: 'cancelado', atualizado_em: FieldValue.serverTimestamp() }));
        batch.update(ref, { situacao: 'cancelada', cancelada_por: uid, atualizado_em: FieldValue.serverTimestamp() });
        await batch.commit();
        return { ok: true };
    }

    if (p.action === 'ajustar') {
        const campo = String(p.campo || '') as CampoProposta;
        if (!(CAMPOS_PROPOSTA as readonly string[]).includes(campo)) throw new HttpsError('invalid-argument', 'Campo inválido.');
        const itemRef = ref.collection('itens').doc(idValido(p.itemId) || '-');
        const item = (await itemRef.get()).data();
        if (!item || item.situacao !== 'lido') throw new HttpsError('failed-precondition', 'Só dá para conferir um júri já lido.');
        if (p.limpar === true) {
            await itemRef.update({ [`ajustes.${campo}`]: FieldValue.delete(), atualizado_em: FieldValue.serverTimestamp() });
            return { ok: true };
        }
        const valor = String(p.valor ?? '').trim();
        if (!valorAjusteValido(campo, valor, ctx.settings)) throw new HttpsError('invalid-argument', 'Valor fora da lista do órgão.');
        await itemRef.update({ [`ajustes.${campo}`]: valor, ajustado_por: nome, atualizado_em: FieldValue.serverTimestamp() });
        return { ok: true };
    }

    // ---- sugestão por IA para os campos "a conferir" (Painel Administrativo › Jurimetria › Fechamento do mês).
    // Só sugere: a pessoa decide e usa pelo ajuste. Vai só o trecho lido, pseudonimizado, como dado sensível.
    if (p.action === 'sugerir') {
        const cfgIA = await iaDoFechamento(db, orgId);
        if (!cfgIA) throw new HttpsError('failed-precondition', 'A sugestão por IA está desligada (Painel Administrativo › Jurimetria › Fechamento do mês).');
        const itemRef = ref.collection('itens').doc(idValido(p.itemId) || '-');
        const item = (await itemRef.get()).data();
        if (!item || item.situacao !== 'lido') throw new HttpsError('failed-precondition', 'Só dá para pedir sugestão de um júri já lido.');
        if (d.trechos_apagados) throw new HttpsError('failed-precondition', 'Os trechos desta leitura já foram apagados pelo prazo de retenção.');
        const campos = camposParaSugerir(item.proposta, item.ajustes, cfgIA.campos);
        if (!campos.length) return { sugestoes: item.sugestoes || {}, campos: [] };
        const pseud = SG.novosPseudonimos();
        SG.registrarNomes(pseud, nomesNosTrechos(item.proposta));
        const pedido = pedidoSugestao(campos, item.proposta, ctx.settings, String(item.data_juri));
        await aprenderNomes(pseud, [pedido]).catch(() => undefined);
        const conteudo = SG.pseudonimizar(pedido, pseud);
        let ultimo: unknown = null;
        for (const m of cfgIA.modelos) {
            try {
                // Na barra de tarefas da IA, como as demais ações de uma chamada (abre o fechamento do mês no Painel).
                const r = await comTarefa(db, 'jurimetria_sugestao', { organization_id: orgId, uid, por: nome, nome: 'Sugestão da IA no fechamento do mês', etapa: `A IA está lendo os trechos (${campos.length} campo(s))`, abre: { tipo: 'secao', secao: 'jurimetria' } }, () => executarIA(db, {
                    orgId, uid, nome, finalidade: 'jurimetria_fechamento', sensivel: true, provedor: m.provedor, modelo: m.modelo,
                    sistema: SISTEMA_SUGESTAO, mensagens: [{ role: 'user', content: conteudo }], max_tokens: 800, json: true, temperatura: 0,
                }));
                const lidas = lerSugestao(SG.restaurar(r.texto, pseud), campos, (c, v) => valorAjusteValido(c, v, ctx.settings));
                const quando = new Date().toISOString();
                const sugestoes = { ...(item.sugestoes || {}) };
                for (const c of campos) sugestoes[c] = lidas[c] ? { ...lidas[c], modelo: m.modelo, em: quando } : { valor: '', motivo: 'Os trechos não bastaram para sugerir.', modelo: m.modelo, em: quando };
                await itemRef.update({ sugestoes, atualizado_em: FieldValue.serverTimestamp() });
                await db.collection('auditLogs').add({
                    organization_id: orgId, user_id: uid, user_name: nome, action: 'JURIMETRIA_FECHAMENTO_SUGESTAO_IA',
                    details: { execucao: ref.id, item: itemRef.id, campos, sugeridos: Object.keys(lidas), modelo: m.modelo, custo_brl: +r.custo_brl.toFixed(6) },
                    timestamp: FieldValue.serverTimestamp(),
                });
                return { sugestoes, campos };
            } catch (e) {
                ultimo = e;
                if (e instanceof ErroIA && e.temporario) continue;
                break;
            }
        }
        if (ultimo instanceof Recusa || ultimo instanceof ErroIA) throw new HttpsError('failed-precondition', ultimo.message);
        throw ultimo;
    }

    // ---- modo extensão: a tela do SIGO pede o próximo júri e entrega o resultado.
    if (p.action === 'proximo' || p.action === 'receber') {
        if (d.modo !== 'extensao') throw new HttpsError('failed-precondition', 'Esta leitura é feita pelo Conector de PC.');
        if (d.criado_por !== uid) throw new HttpsError('permission-denied', 'Só quem iniciou a leitura pode continuá-la.');
        if (p.action === 'proximo') {
            // sondar: só a configuração, sem reservar (a tela confere a extensão e o login antes).
            if (p.sondar === true) return { item: null, leitor: configDoLeitor(ctx.cfg) };
            const item = await reservarProximo(db, ref, `u:${uid}`);
            return { item, leitor: configDoLeitor(ctx.cfg) };
        }
        return receberResultado(db, ref, p.itemId, `u:${uid}`, p.proposta, p.erro, ctx.settings);
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});

/** Apaga os trechos-fonte das execuções que passaram do prazo de retenção do órgão. */
export async function apagarTrechosVencidos(db: admin.firestore.Firestore, agora = Date.now()): Promise<number> {
    const vencidas = await db.collection(COL_EXEC).where('apagar_trechos_em', '<=', Timestamp.fromMillis(agora)).limit(40).get();
    let n = 0;
    for (const e of vencidas.docs) {
        // Já apagada: tira o prazo, senão ela volta sempre nesta consulta e,
        // passadas 40, as execuções novas nunca seriam alcançadas.
        if (e.data().trechos_apagados === true) {
            await e.ref.update({ apagar_trechos_em: FieldValue.delete() });
            continue;
        }
        const itens = await e.ref.collection('itens').where('situacao', '==', 'lido').limit(MAX_ITENS).get();
        const batch = db.batch();
        for (const i of itens.docs) {
            const campos = { ...(i.data().proposta?.campos || {}) };
            for (const k of Object.keys(campos)) campos[k] = { ...campos[k], trecho: '' };
            // O motivo da sugestão por IA cita o trecho: sai junto; o valor sugerido fica.
            const sugestoes = Object.fromEntries(Object.entries(i.data().sugestoes || {}).map(([k, s]: [string, any]) => [k, { ...s, motivo: '' }]));
            batch.update(i.ref, { 'proposta.campos': campos, sugestoes });
        }
        batch.update(e.ref, { trechos_apagados: true, trechos_apagados_em: FieldValue.serverTimestamp(), apagar_trechos_em: FieldValue.delete() });
        await batch.commit();
        n += 1;
    }
    return n;
}

export const tribunalRetencao = onSchedule(
    { schedule: 'every day 03:45', timeZone: 'America/Sao_Paulo', region: 'southamerica-east1', timeoutSeconds: 300, memory: '256MiB' },
    comRegistro('tribunalRetencao', async () => {
        console.log('tribunal: trechos apagados em', await apagarTrechosVencidos(admin.firestore()), 'execução(ões)');
    }),
);
