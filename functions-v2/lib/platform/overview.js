"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPlatformOverview = void 0;
exports.resumirOrgaos = resumirOrgaos;
exports.resumirOcorrencias = resumirOcorrencias;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("./helpers");
/**
 * Conta documentos de uma coleção usando agregação count() (barato:
 * cobrado ~1 leitura por 1000 documentos, sem baixar os dados).
 */
async function countCollection(db, collection) {
    try {
        const snap = await db.collection(collection).count().get();
        return snap.data().count;
    }
    catch (_a) {
        return 0;
    }
}
// Tamanho médio estimado (bytes) por documento de cada coleção.
// Valores conservadores; refinados na Onda 2 com amostragem real.
const AVG_DOC_BYTES = {
    organizations: 2000,
    users: 1500,
    processes: 3000,
    expedientes: 2500,
    parcerias: 2800,
    juris: 1200,
    userOrganizations: 600,
    auditLogs: 800,
    notifications: 600,
};
/**
 * getPlatformOverview - KPIs globais da plataforma para a página de Admin.
 * Apenas super-admin. Usa agregação count() (não varre coleções inteiras).
 */
exports.getPlatformOverview = (0, https_1.onCall)({ region: helpers_1.REGION }, async (request) => {
    await (0, helpers_1.assertPlatformAdmin)(request);
    const db = admin.firestore();
    const [organizations, users, processes, expedientes, parcerias, juris, memberships, auditLogs, notifications,] = await Promise.all([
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
    const counts = {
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
    const byCollection = {};
    let totalBytes = 0;
    for (const [name, count] of Object.entries(counts)) {
        const bytes = count * (AVG_DOC_BYTES[name] || 1000);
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
});
// ---------------------------------------------------------------------------
// Painel da plataforma (Visão geral do super-admin): o que pede atenção, quem
// usa, a adoção de cada módulo e os órgãos mais movimentados. Lê só campos
// pequenos (select) e conta com count(). docs/INICIO.md e ADMIN_PLATAFORMA.md.
// ---------------------------------------------------------------------------
const DIA_MS = 86400000;
const GRAVIDADES = ['critica', 'alta', 'media', 'baixa'];
const msDe = (v) => (typeof (v === null || v === void 0 ? void 0 : v.toMillis) === 'function' ? v.toMillis() : typeof (v === null || v === void 0 ? void 0 : v._seconds) === 'number' ? v._seconds * 1000 : null);
/** Resume os órgãos em adoção de módulos, suspensos, novos em 30 dias e os cinco mais ativos. */
function resumirOrgaos(docs, agora = Date.now()) {
    var _a, _b, _c, _d, _e;
    const modulos = {
        consultas: 0, expedientes: 0, parcerias: 0, jurimetria: 0, panorama: 0, processo_eletronico: 0, fluxo_recursal: 0, laboratorio: 0,
    };
    let suspensos = 0;
    let novos30 = 0;
    for (const { data: o } of docs) {
        if (((_a = o.platform_suspension) === null || _a === void 0 ? void 0 : _a.ativa) === true)
            suspensos += 1;
        const criado = msDe(o.created_at);
        if (criado && agora - criado <= 30 * DIA_MS)
            novos30 += 1;
        // Mesma regra de src/lib/organizationModules.js: órgão sem moduleConfig tem os módulos comuns ligados.
        const cfg = o.moduleConfig;
        const ligado = (k) => { var _a; return (!cfg || typeof cfg !== 'object' ? true : ((_a = cfg[k]) === null || _a === void 0 ? void 0 : _a.enabled) === true); };
        if (ligado('processes'))
            modulos.consultas += 1;
        if (ligado('expedientes'))
            modulos.expedientes += 1;
        if (ligado('parcerias'))
            modulos.parcerias += 1;
        if (ligado('jurimetria'))
            modulos.jurimetria += 1;
        if (ligado('panorama'))
            modulos.panorama += 1;
        const pe = ((_b = o.secretariaConfig) === null || _b === void 0 ? void 0 : _b.enabled) === true && ((_c = o.secretariaConfig) === null || _c === void 0 ? void 0 : _c.suspensa_plataforma) !== true;
        if (pe)
            modulos.processo_eletronico += 1;
        if (pe && ((_d = o.fluxoRecursal) === null || _d === void 0 ? void 0 : _d.ativo) === true)
            modulos.fluxo_recursal += 1;
        if (((_e = o.laboratorio) === null || _e === void 0 ? void 0 : _e.ativo) === true)
            modulos.laboratorio += 1;
    }
    const maisAtivos = docs
        .filter(({ data: o }) => { var _a; return ((_a = o.platform_suspension) === null || _a === void 0 ? void 0 : _a.ativa) !== true; })
        .map(({ id, data: o }) => {
        var _a, _b, _c;
        return ({
            id, nome: String(o.name || 'Sem nome'),
            ativos: Number((_a = o.stats) === null || _a === void 0 ? void 0 : _a.active_processes) || 0,
            processos: Number((_b = o.stats) === null || _b === void 0 ? void 0 : _b.processes_count) || 0,
            membros: Number((_c = o.stats) === null || _c === void 0 ? void 0 : _c.members_count) || 0,
        });
    })
        .filter((o) => o.ativos > 0 || o.processos > 0)
        .sort((a, b) => b.ativos - a.ativos || b.processos - a.processos)
        .slice(0, 5);
    return { total: docs.length, suspensos, novos30, modulos, maisAtivos };
}
/** Ocorrências não resolvidas: total, por gravidade e as cinco mais graves (as mais recentes primeiro). */
function resumirOcorrencias(docs) {
    const porGravidade = { critica: 0, alta: 0, media: 0, baixa: 0 };
    const linhas = docs.map(({ id, data: x }) => {
        const g = GRAVIDADES.includes(x.gravidade) ? String(x.gravidade) : 'media';
        porGravidade[g] += 1;
        const ms = msDe(x.ultima_em);
        return { id, titulo: String(x.titulo || 'Ocorrência'), gravidade: g, status: String(x.status || 'aberta'), ultima_em: ms ? new Date(ms).toISOString() : null };
    });
    linhas.sort((a, b) => GRAVIDADES.indexOf(a.gravidade) - GRAVIDADES.indexOf(b.gravidade) || (b.ultima_em || '').localeCompare(a.ultima_em || ''));
    return { abertas: docs.length, porGravidade, principais: linhas.slice(0, 5) };
}
async function contar(q) {
    try {
        return (await q.count().get()).data().count;
    }
    catch (_a) {
        return 0;
    }
}
/** Lê órgãos e ocorrências abertas só com os campos do painel, e conta as pessoas por último acesso. */
async function painelDaPlataforma(db, agora = Date.now()) {
    const desde = (dias) => firestore_1.Timestamp.fromMillis(agora - dias * DIA_MS);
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
        orgaos: resumirOrgaos(((orgs === null || orgs === void 0 ? void 0 : orgs.docs) || []).map((d) => ({ id: d.id, data: d.data() })), agora),
        ocorrencias: resumirOcorrencias(((ocorr === null || ocorr === void 0 ? void 0 : ocorr.docs) || []).map((d) => ({ id: d.id, data: d.data() }))),
        pessoas: { ativas7, ativas30, novas30 },
    };
}
//# sourceMappingURL=overview.js.map