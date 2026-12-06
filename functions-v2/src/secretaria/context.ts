import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import {
    ContextoUsuario,
    MovimentoBase,
    ehParte,
    hashMovimento,
    lotacoesDe,
    podeAgir,
    podeVer,
} from '../shared/secretaria';
import { geraTermo, visivelParaPartes } from '../shared/autos';
import { composicaoEm, orgaosAdministrados, orgaosDe } from '../shared/orgaos';
import { CalendarioOrgao, hojeBrasil, sanitizeCalendario } from '../shared/secretaria';
import { leituraDeJulgador } from '../shared/sessoes';
import { marcasDoDestino } from '../shared/exigencias';
import { faseComPrazoDeAcao } from '../shared/prazosFase';
import { podeQuem, textoQuem } from '../shared/permissoesFase';
import type { Ator, PermissoesFase } from '../shared/permissoesFase';
import { peSuspensoPlataforma, vinculoBloqueado } from '../shared/vinculo';

export const REGION = 'southamerica-east1';

export const COL = {
    processos: 'secProcessos',
    unidades: 'secUnidades',
    ritos: 'secRitos',
    contadores: 'secContadores',
    convites: 'secConvites',
    tipos: 'secTipos',
    config: 'secConfig',
    verificacao: 'secVerificacao',
    modelos: 'secModelos',
    unidadeConfig: 'secUnidadeConfig',
    convitesEquipe: 'secConvitesEquipe',
    /** Contadores de uso das chamadas públicas, por hora (apagáveis por TTL em `expira_em`). */
    limites: 'secLimites',
    /** Um documento por órgão com a hora da última mudança: as telas abertas o escutam em tempo real. */
    sinais: 'secSinais',
} as const;

/**
 * Atos que mudam processos. Depois de cada um, o sinal do órgão avisa as telas
 * abertas (listas e o processo aberto) para se atualizarem sozinhas. Leituras
 * nunca sinalizam: a atualização que o sinal provoca é uma leitura, e assim
 * não há laço entre telas.
 */
export const ATOS_QUE_MUDAM = new Set([
    // secretariaProcesso
    'autuar', 'tramitar', 'atribuir', 'avancarFase', 'alterarStatus', 'abrirPendencia', 'resolverPendencia', 'abrirPrazo', 'abrirCronograma', 'encerrarPrazo',
    'prorrogarPrazo', 'devolverPrazo', 'convidarParte', 'revogarParte', 'marcarAcao', 'concluirOrientacao', 'alterarDados', 'urgencia',
    'expedirComunicacao', 'tornarSemEfeito', 'excluir', 'restaurar', 'emitirCertidao',
    // secretariaDocumento
    'criarMinuta', 'upload', 'editarMinuta', 'excluirMinuta', 'assinar', 'pedirAssinatura', 'juntar', 'guardar',
    // secretariaPortal (o órgão vem do processo)
    'peticionar', 'darCiencia', 'pedidoSessao',
]);

/**
 * Grava o sinal do órgão (sem dado do processo além do id, que só abre algo
 * para quem já pode ver). Falha aqui nunca desfaz o ato: as telas se
 * atualizam na próxima ação de quem as usa, como antes.
 */
export async function sinalizarMudanca(db: admin.firestore.Firestore, orgId: unknown, processoId?: unknown): Promise<void> {
    if (typeof orgId !== 'string' || !orgId) return;
    try {
        await db.collection(COL.sinais).doc(orgId).set({
            organization_id: orgId,
            em: FieldValue.serverTimestamp(),
            processo_id: typeof processoId === 'string' ? processoId : null,
        });
    } catch { /* sinal é conveniência */ }
}

type PedidoComAto = { action?: unknown; organizationId?: unknown; id?: unknown; processoId?: unknown };

/** Envolve o handler de uma callable: depois de um ato que muda processo, grava o sinal do órgão. */
export function comSinal<T extends PedidoComAto, R>(fn: (request: CallableRequest<T>) => Promise<R>) {
    return async (request: CallableRequest<T>): Promise<R> => {
        const r = await fn(request);
        const p = (request.data || {}) as PedidoComAto;
        if (!ATOS_QUE_MUDAM.has(String(p.action))) return r;
        const db = admin.firestore();
        const procId = p.processoId ?? p.id ?? (r as { id?: unknown } | null)?.id;
        let orgId = p.organizationId;
        // Portal das partes não manda o órgão: vem do processo.
        if (!orgId && typeof procId === 'string' && procId) {
            orgId = await db.collection(COL.processos).doc(procId).get().then((s) => s.get('organization_id')).catch(() => null);
        }
        await sinalizarMudanca(db, orgId, procId);
        return r;
    };
}

export interface Contexto {
    db: admin.firestore.Firestore;
    orgId: string;
    org: admin.firestore.DocumentData;
    ctx: ContextoUsuario;
    /** Papel no órgão (creator, admin, member): as páginas próprias usam nas regras de aprovação. */
    papel?: string;
    userName: string;
    unidades: Array<{ id: string } & admin.firestore.DocumentData>;
    /**
     * Unidades que o usuário configura: ativas em que é gestor e, como admin
     * delegado, todas (inclusive inativas) dos órgãos internos que administra.
     */
    gestorDe: string[];
    /** Órgãos internos que o usuário administra por delegação (com os subordinados). */
    adminOrgaos?: string[];
    /** Colegiados que o usuário compõe hoje (leitura dos autos pautados, etapa S3). */
    compoe?: string[];
    /**
     * Gere a estrutura do órgão (órgãos internos, unidades e lotações) para
     * todo o órgão, com ou sem o Processo Eletrônico: criador, `manage_structure`
     * ou `configure_secretaria` (quem já geria a estrutura pelo PE continua).
     */
    adminEstrutura?: boolean;
}

export function exigirAuth(request: { auth?: { uid: string; token: Record<string, unknown> } }) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'É preciso estar autenticado');
    return request.auth;
}

/**
 * Carrega quem é o usuário dentro da Secretaria do órgão. Exige vínculo com o
 * órgão e, salvo `permitirInativa`, a Secretaria ligada pelo admin do órgão.
 */
export async function carregarContexto(
    auth: { uid: string; token: Record<string, unknown> },
    orgId: unknown,
    opts: { permitirInativa?: boolean } = {}
): Promise<Contexto> {
    if (typeof orgId !== 'string' || !orgId) {
        throw new HttpsError('invalid-argument', 'organizationId é obrigatório');
    }
    const db = admin.firestore();
    const [memSnap, orgSnap, unSnap, cfgSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${auth.uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        // ponytail: lê todas as unidades do órgão e filtra em memória (dezenas,
        // não milhares); trocar por um índice de lotação se passar de centenas.
        db.collection(COL.unidades).where('organization_id', '==', orgId).get(),
        db.collection(COL.config).doc(orgId).get(),
    ]);
    if (!memSnap.exists || !orgSnap.exists || vinculoBloqueado(memSnap.data())) {
        throw new HttpsError('permission-denied', 'Você não é membro desta organização');
    }
    const mem = memSnap.data() || {};
    const org = orgSnap.data() || {};
    const isAdmin = mem.role === 'creator' || mem.permissions?.configure_secretaria === true;
    if (!opts.permitirInativa && org.secretariaConfig?.enabled !== true) {
        throw new HttpsError('failed-precondition', 'O Processo Eletrônico não está ativo neste órgão');
    }
    if (!opts.permitirInativa && peSuspensoPlataforma(org)) {
        throw new HttpsError('failed-precondition', 'O Processo Eletrônico deste órgão está suspenso pela administração da plataforma');
    }
    const unidades = unSnap.docs.map((d) => ({ id: d.id, ...d.data() } as { id: string } & admin.firestore.DocumentData));
    const ativas = unidades.filter((u) => u.ativa !== false);
    const unidadeIds = ativas.filter((u) => lotacoesDe(u).some((l) => l.uid === auth.uid)).map((u) => u.id);
    const orgaos = orgaosDe(cfgSnap.data()?.orgaos);
    const adminOrgaos = orgaosAdministrados(orgaos, auth.uid);
    const hoje = hojeBrasil();
    const compoe = orgaos.filter((o) => o.decisao === 'colegiada' && o.ativo && composicaoEm(o.composicao, hoje).some((m) => m.uid === auth.uid)).map((o) => o.id);
    const gestorDe = unidades.filter((u) => !u.excluida && (
        (u.ativa !== false && lotacoesDe(u).some((l) => l.uid === auth.uid && l.gestor)) || (!!u.orgao_id && adminOrgaos.includes(String(u.orgao_id)))
    )).map((u) => u.id);
    return {
        db,
        orgId,
        org,
        ctx: { uid: auth.uid, isAdmin, unidadeIds },
        papel: String(mem.role || 'member'),
        userName: String(auth.token.name || mem.user_name || mem.user_email || 'Usuário'),
        unidades,
        gestorDe,
        adminOrgaos,
        compoe,
        adminEstrutura: isAdmin || mem.permissions?.manage_structure === true,
    };
}

/**
 * Contexto dos atos de estrutura (órgãos internos, unidades, equipes): quem
 * gere a estrutura age como o admin nesses atos, sem ganhar acesso aos
 * processos (o contexto devolvido só serve à ação de estrutura que o pediu).
 */
export function paraEstrutura(c: Contexto): Contexto {
    return c.adminEstrutura && !c.ctx.isAdmin ? { ...c, ctx: { ...c.ctx, isAdmin: true } } : c;
}

export const MSG_ESTRUTURA = 'É preciso a atribuição "Gerir a estrutura e as equipes" (ou "Configurar Processo Eletrônico")';

/**
 * Quem age quando a regra do rito move o processo sem ninguém da equipe no ato
 * (manifestação da parte, decurso do prazo): o sistema, com as unidades
 * ativas do órgão. Só o avanço automático usa, e ele segue a única saída que o
 * rito indica; com quem conclui reservado pelo rito, o sistema não conclui.
 */
export async function contextoDoSistema(db: admin.firestore.Firestore, orgId: string): Promise<Contexto | null> {
    const [orgSnap, unSnap] = await Promise.all([
        db.collection('organizations').doc(orgId).get(),
        db.collection(COL.unidades).where('organization_id', '==', orgId).get(),
    ]);
    const org = orgSnap.data() || {};
    if (org.secretariaConfig?.enabled !== true || peSuspensoPlataforma(org)) return null;
    const unidades = unSnap.docs.map((d) => ({ id: d.id, ...d.data() } as { id: string } & admin.firestore.DocumentData));
    return {
        db, orgId, org, ctx: { uid: 'sistema', isAdmin: true, unidadeIds: unidades.filter((u) => u.ativa !== false).map((u) => u.id) },
        papel: 'sistema', userName: 'Sistema (regra do rito)', unidades, gestorDe: [], adminOrgaos: [],
    };
}

/** Admin da entidade ou admin delegado do órgão interno `orgaoId`. */
export function administraOrgao(c: Contexto, orgaoId: unknown): boolean {
    return c.ctx.isAdmin || (!!orgaoId && (c.adminOrgaos || []).includes(String(orgaoId)));
}

/** Admin da entidade, ou admin delegado quando há órgão interno (vazio = só a entidade). */
export function exigirAdminDoOrgao(c: Contexto, orgaoId: unknown) {
    if (!administraOrgao(c, orgaoId)) {
        throw new HttpsError('permission-denied', orgaoId
            ? 'Só o admin da entidade ou quem administra este órgão interno pode fazer isso'
            : MSG_ESTRUTURA);
    }
}

export function exigirAdmin(c: Contexto) {
    if (!c.ctx.isAdmin) {
        throw new HttpsError('permission-denied', 'É preciso a permissão "Configurar Processo Eletrônico"');
    }
}

/** Admin do órgão ou gestor da unidade. */
export function exigirGestor(c: Contexto, unidadeId: unknown) {
    const u = c.unidades.find((x) => x.id === unidadeId && !x.excluida);
    if (!u) throw new HttpsError('not-found', 'Unidade não encontrada');
    if (!c.ctx.isAdmin && !c.gestorDe.includes(u.id)) {
        throw new HttpsError('permission-denied', 'Só a gestão da unidade ou o admin do órgão podem fazer isso');
    }
    return u;
}

/**
 * Julgador que compõe o colegiado e não vê o processo pela lotação: lê os
 * autos enquanto o processo está pautado numa sessão do colegiado e, depois
 * do julgamento, enquanto segue numa unidade dele (até o acórdão sair).
 */
export function julgadorLe(c: Contexto, proc: admin.firestore.DocumentData): boolean {
    return leituraDeJulgador(proc, c.compoe || [], (u) => c.unidades.find((x) => x.id === u && !x.excluida)?.orgao_id || null);
}

/**
 * Lê o processo garantindo que é do órgão (sem vazar existência de outro).
 * `julgador`: aceita a leitura do julgador do colegiado (só nas leituras;
 * `julgador` volta true quando foi por ela).
 */
export async function lerProcesso(
    c: Contexto,
    id: unknown,
    tx?: admin.firestore.Transaction,
    opts: { julgador?: boolean; equipe?: boolean } = {}
) {
    if (typeof id !== 'string' || !id) throw new HttpsError('invalid-argument', 'processoId é obrigatório');
    const ref = c.db.collection(COL.processos).doc(id);
    const snap = tx ? await tx.get(ref) : await ref.get();
    const data = snap.data();
    // Membro que é parte neste processo: aqui ele não é o órgão; só pelo portal.
    if (data && data.organization_id === c.orgId && ehParte(data as never, c.ctx.uid)) {
        throw new HttpsError('failed-precondition', 'Você é parte neste processo. Acompanhe-o pelo Portal das partes.');
    }
    // Excluído só reaparece pela lista de excluídos do admin (restaurar).
    if (!snap.exists || !data || data.organization_id !== c.orgId || data.status === 'excluido') {
        throw new HttpsError('not-found', 'Processo não encontrado');
    }
    if (podeVer(data as never, c.ctx)) return { ref, data, julgador: false };
    if (opts.julgador && julgadorLe(c, data)) return { ref, data, julgador: true };
    // Equipe da disputa de outra unidade: lê como o julgador (juntados, sem restritos, leitura registrada).
    if ((opts.julgador || opts.equipe) && equipeLe(c, data)) return { ref, data, julgador: true };
    throw new HttpsError('not-found', 'Processo não encontrado');
}

/**
 * Membro da equipe da disputa de preços (S14) que não vê o processo pela
 * lotação: lê os autos e age na disputa enquanto ela é a do processo (até o
 * resultado, quando vira `ultimo_certame`).
 */
export function equipeLe(c: Contexto, proc: admin.firestore.DocumentData): boolean {
    return ((proc.certame?.equipe_uids || []) as string[]).includes(c.ctx.uid);
}

export function exigirPosse(c: Contexto, proc: admin.firestore.DocumentData) {
    if (!podeAgir(proc as never, c.ctx)) {
        throw new HttpsError('permission-denied', 'O processo não está com uma unidade em que você esteja lotado');
    }
}

/** Aprovar a minuta (juntar aos autos) ou devolvê-la para correção: a fase pode reservar a quem decide. */
export function exigirAprovar(c: Contexto, proc: admin.firestore.DocumentData) {
    const fase = (Array.isArray(proc.fases) ? proc.fases : []).find((f: { id?: string }) => f.id === proc.fase_atual);
    const pm = fase?.permissoes as PermissoesFase | undefined;
    if (pm?.aprovar && !podeQuem(pm.aprovar, pm.aprovar_atribuicao, atorDe(c, proc))) {
        throw new HttpsError('permission-denied', `Pelo rito, na fase ${fase.nome} só ${textoQuem(pm.aprovar, pm.aprovar_atribuicao)} aprova a minuta: junta aos autos ou devolve para correção.`);
    }
}

/**
 * Quem pratica o ato, como o rito o enxerga na unidade que tem o processo:
 * administração, gestão da unidade, responsável designado e a atribuição que a
 * pessoa tem na lotação (shared/permissoesFase.ts).
 */
export function atorDe(c: Contexto, proc: admin.firestore.DocumentData): Ator {
    const un = c.unidades.find((u) => u.id === proc.unidade_atual);
    return {
        isAdmin: c.ctx.isAdmin, gestor: c.gestorDe.includes(String(proc.unidade_atual)), responsavel: !!proc.responsavel_uid && proc.responsavel_uid === c.ctx.uid,
        atribuicao: un ? lotacoesDe(un).find((l) => l.uid === c.ctx.uid)?.atribuicao || '' : '',
    };
}

export function conferirVersao(proc: admin.firestore.DocumentData, esperada: unknown) {
    if (typeof esperada === 'number' && esperada !== proc.version) {
        throw new HttpsError('aborted', 'O processo foi movimentado por outra pessoa. Recarregue e tente de novo.');
    }
}

/**
 * Grava um movimento encadeado. Deve rodar DENTRO da transação que leu o
 * processo; devolve os campos a gravar no processo junto.
 */
export function registrarMovimento(
    tx: admin.firestore.Transaction,
    c: Contexto,
    procRef: admin.firestore.DocumentReference,
    proc: admin.firestore.DocumentData,
    tipo: string,
    descricao: string,
    dados: Record<string, unknown> = {}
): Record<string, unknown> {
    const seq = (Number(proc.mov_seq) || 0) + 1;
    const base: MovimentoBase = {
        seq,
        tipo,
        descricao,
        autor_uid: c.ctx.uid,
        autor_nome: c.userName,
        unidade_id: String(proc.unidade_atual || ''),
        em: new Date().toISOString(),
        dados,
        hash_anterior: String(proc.ultimo_hash || ''),
    };
    const hash = hashMovimento(base);
    // Ato de usuário sem documento ocupa uma folha dos autos (o termo). Processo
    // antigo, com documentos e sem contagem de folhas, fica sem folha no termo.
    const semContagem = typeof proc.folhas_seq !== 'number' && Number(proc.doc_seq) > 0;
    const folha = geraTermo(base) && !semContagem ? (Number(proc.folhas_seq) || 0) + 1 : null;
    tx.set(procRef.collection('movimentos').doc(String(seq).padStart(6, '0')), { ...base, hash, ...(folha ? { folha } : {}) });
    return {
        ...(folha ? { folhas_seq: folha } : {}),
        mov_seq: seq,
        ultimo_hash: hash,
        version: (Number(proc.version) || 0) + 1,
        updated_at: FieldValue.serverTimestamp(),
        // Ato "sem evento" (oculto) não vira último andamento de ninguém.
        ...(dados.oculto === true ? {} : {
            // `publico` deixa o portal saber se pode usar este movimento quando falta o último público.
            ultimo_movimento: { tipo, descricao, em: base.em, publico: visivelParaPartes(base) },
            // O que o portal mostra às partes como último andamento: nunca um ato interno.
            ...(visivelParaPartes(base) ? { ultimo_movimento_publico: { tipo, descricao, em: base.em } } : {}),
        }),
    };
}

/** O que a regra fez sozinha (efeitos da fase, prazos das ações): um movimento interno logo depois do ato. */
export function registrarInternos(tx: admin.firestore.Transaction, c: Contexto, ref: admin.firestore.DocumentReference, proc: admin.firestore.DocumentData, interno: string[]): Record<string, unknown> {
    if (!interno.length) return {};
    return registrarMovimento(tx, c, ref, proc, 'efeitos_fase', interno.join(' '), marcasDoDestino('informacao'));
}

/** Calendário do órgão para o ato por documento, lido só quando a fase atual tem prazo de ação. */
export async function calendarioDasAcoes(db: admin.firestore.Firestore, orgId: string, proc: admin.firestore.DocumentData): Promise<CalendarioOrgao | undefined> {
    return faseComPrazoDeAcao(proc) ? sanitizeCalendario((await db.collection(COL.config).doc(orgId).get()).data()?.calendario) : undefined;
}

export function nomeUnidade(c: Contexto, id: string): string {
    const u = c.unidades.find((x) => x.id === id);
    return u ? String(u.nome) : id;
}

export function erroUsuario(e: unknown): never {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError('invalid-argument', e instanceof Error ? e.message : 'Dados inválidos');
}
