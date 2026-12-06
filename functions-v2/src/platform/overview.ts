import * as admin from '../shared/admin';
import { Timestamp } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { REGION, assertPlatformAdmin } from './helpers';

/**
 * Conta documentos de uma coleção usando agregação count() (barato:
 * cobrado ~1 leitura por 1000 documentos, sem baixar os dados).
 */
async function countCollection(
    db: admin.firestore.Firestore,
    collection: string
): Promise<number> {
    try {
        const snap = await db.collection(collection).count().get();
        return snap.data().count;
    } catch {
        return 0;
    }
}

interface OverviewResponse {
    generatedAt: string;
    totals: {
        organizations: number;
        users: number;
        processes: number;
        expedientes: number;
        parcerias: number;
        juris: number;
        memberships: number;
        auditLogs: number;
        notifications: number;
    };
    // Estimativas de footprint (bytes) por coleção, com base em tamanho médio.
    storageEstimate: {
        byCollection: Record<string, number>;
        totalBytes: number;
    };
    painel: Awaited<ReturnType<typeof painelDaPlataforma>>;
}

// Tamanho médio estimado (bytes) por documento de cada coleção.
// Valores conservadores; refinados na Onda 2 com amostragem real.
const AVG_DOC_BYTES: Record<string, number> = {
    organizations: 2_000,
    users: 1_500,
    processes: 3_000,
    expedientes: 2_500,
    parcerias: 2_800,
    juris: 1_200,
    userOrganizations: 600,
    auditLogs: 800,
    notifications: 600,
};

/**
 * getPlatformOverview - KPIs globais da plataforma para a página de Admin.
 * Apenas super-admin. Usa agregação count() (não varre coleções inteiras).
 */
export const getPlatformOverview = onCall<void>(
    { region: REGION },
    async (request): Promise<OverviewResponse> => {
        await assertPlatformAdmin(request);
        const db = admin.firestore();

        const [
            organizations,
            users,
            processes,
            expedientes,
            parcerias,
            juris,
            memberships,
            auditLogs,
            notifications,
        ] = await Promise.all([
            countCollection(db, 'organizations'),
            countCollection(db, 'users'),
            countCollection(db, 'processes'),
            countCollection(db, 'expedientes'),
            countCollection(db, 'parcerias'),
            countCollection(db, 'juris'),
            countCollection(db, 'userOrganizations'),
            countCollection(db, 'auditLogs'),
            countCollection(db, 'notifications'),
        ]);

        const counts: Record<string, number> = {
            organizations,
            users,
            processes,
            expedientes,
            parcerias,
            juris,
            userOrganizations: memberships,
            auditLogs,
            notifications,
        };

        const byCollection: Record<string, number> = {};
        let totalBytes = 0;
        for (const [name, count] of Object.entries(counts)) {
            const bytes = count * (AVG_DOC_BYTES[name] || 1_000);
            byCollection[name] = bytes;
            totalBytes += bytes;
        }

        return {
            generatedAt: new Date().toISOString(),
            totals: {
                organizations,
                users,
                processes,
                expedientes,
                parcerias,
                juris,
                memberships,
                auditLogs,
                notifications,
            },
            storageEstimate: { byCollection, totalBytes },
            painel: await painelDaPlataforma(db),
        };
    }
);

// ---------------------------------------------------------------------------
// Painel da plataforma (Visão geral do super-admin): o que pede atenção, quem
// usa, a adoção de cada módulo e os órgãos mais movimentados. Lê só campos
// pequenos (select) e conta com count(). docs/INICIO.md e ADMIN_PLATAFORMA.md.
// ---------------------------------------------------------------------------
const DIA_MS = 86_400_000;
const GRAVIDADES = ['critica', 'alta', 'media', 'baixa'];

export interface ResumoOrgaos {
    total: number;
    suspensos: number;
    novos30: number;
    modulos: Record<string, number>;
    maisAtivos: Array<{ id: string; nome: string; ativos: number; processos: number; membros: number }>;
}

type DocMin = { id: string; data: Record<string, any> };

const msDe = (v: any): number | null => (typeof v?.toMillis === 'function' ? v.toMillis() : typeof v?._seconds === 'number' ? v._seconds * 1000 : null);

/** Resume os órgãos em adoção de módulos, suspensos, novos em 30 dias e os cinco mais ativos. */
export function resumirOrgaos(docs: DocMin[], agora = Date.now()): ResumoOrgaos {
    const modulos: Record<string, number> = {
        consultas: 0, expedientes: 0, parcerias: 0, jurimetria: 0, panorama: 0, processo_eletronico: 0, fluxo_recursal: 0, laboratorio: 0,
    };
    let suspensos = 0;
    let novos30 = 0;
    for (const { data: o } of docs) {
        if (o.platform_suspension?.ativa === true) suspensos += 1;
        const criado = msDe(o.created_at);
        if (criado && agora - criado <= 30 * DIA_MS) novos30 += 1;
        // Mesma regra de src/lib/organizationModules.js: órgão sem moduleConfig tem os módulos comuns ligados.
        const cfg = o.moduleConfig;
        const ligado = (k: string) => (!cfg || typeof cfg !== 'object' ? true : cfg[k]?.enabled === true);
        if (ligado('processes')) modulos.consultas += 1;
        if (ligado('expedientes')) modulos.expedientes += 1;
        if (ligado('parcerias')) modulos.parcerias += 1;
        if (ligado('jurimetria')) modulos.jurimetria += 1;
        if (ligado('panorama')) modulos.panorama += 1;
        const pe = o.secretariaConfig?.enabled === true && o.secretariaConfig?.suspensa_plataforma !== true;
        if (pe) modulos.processo_eletronico += 1;
        if (pe && o.fluxoRecursal?.ativo === true) modulos.fluxo_recursal += 1;
        if (o.laboratorio?.ativo === true) modulos.laboratorio += 1;
    }
    const maisAtivos = docs
        .filter(({ data: o }) => o.platform_suspension?.ativa !== true)
        .map(({ id, data: o }) => ({
            id, nome: String(o.name || 'Sem nome'),
            ativos: Number(o.stats?.active_processes) || 0,
            processos: Number(o.stats?.processes_count) || 0,
            membros: Number(o.stats?.members_count) || 0,
        }))
        .filter((o) => o.ativos > 0 || o.processos > 0)
        .sort((a, b) => b.ativos - a.ativos || b.processos - a.processos)
        .slice(0, 5);
    return { total: docs.length, suspensos, novos30, modulos, maisAtivos };
}

export interface ResumoOcorrencias {
    abertas: number;
    porGravidade: Record<string, number>;
    principais: Array<{ id: string; titulo: string; gravidade: string; status: string; ultima_em: string | null }>;
}

/** Ocorrências não resolvidas: total, por gravidade e as cinco mais graves (as mais recentes primeiro). */
export function resumirOcorrencias(docs: DocMin[]): ResumoOcorrencias {
    const porGravidade: Record<string, number> = { critica: 0, alta: 0, media: 0, baixa: 0 };
    const linhas = docs.map(({ id, data: x }) => {
        const g = GRAVIDADES.includes(x.gravidade) ? String(x.gravidade) : 'media';
        porGravidade[g] += 1;
        const ms = msDe(x.ultima_em);
        return { id, titulo: String(x.titulo || 'Ocorrência'), gravidade: g, status: String(x.status || 'aberta'), ultima_em: ms ? new Date(ms).toISOString() : null };
    });
    linhas.sort((a, b) => GRAVIDADES.indexOf(a.gravidade) - GRAVIDADES.indexOf(b.gravidade) || (b.ultima_em || '').localeCompare(a.ultima_em || ''));
    return { abertas: docs.length, porGravidade, principais: linhas.slice(0, 5) };
}

async function contar(q: admin.firestore.Query): Promise<number> {
    try {
        return (await q.count().get()).data().count;
    } catch {
        return 0;
    }
}

/** Lê órgãos e ocorrências abertas só com os campos do painel, e conta as pessoas por último acesso. */
async function painelDaPlataforma(db: admin.firestore.Firestore, agora = Date.now()) {
    const desde = (dias: number) => Timestamp.fromMillis(agora - dias * DIA_MS);
    const [orgs, ocorr, ativas7, ativas30, novas30] = await Promise.all([
        // ponytail: teto de 1000 órgãos; acima disso a adoção passa a ser contada com count() por módulo.
        db.collection('organizations')
            .select('name', 'created_at', 'platform_suspension', 'moduleConfig', 'secretariaConfig', 'fluxoRecursal', 'laboratorio', 'stats')
            .limit(1000).get().catch(() => null),
        db.collection('platformOcorrencias').where('status', 'in', ['aberta', 'reconhecida'])
            .select('titulo', 'gravidade', 'status', 'ultima_em').limit(200).get().catch(() => null),
        contar(db.collection('users').where('last_login', '>=', desde(7))),
        contar(db.collection('users').where('last_login', '>=', desde(30))),
        contar(db.collection('users').where('created_at', '>=', desde(30))),
    ]);
    return {
        orgaos: resumirOrgaos((orgs?.docs || []).map((d) => ({ id: d.id, data: d.data() })), agora),
        ocorrencias: resumirOcorrencias((ocorr?.docs || []).map((d) => ({ id: d.id, data: d.data() }))),
        pessoas: { ativas7, ativas30, novas30 },
    };
}
