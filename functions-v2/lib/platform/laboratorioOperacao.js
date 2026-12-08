"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LAB_COLECOES_ORGAO = void 0;
exports.aoExcluirOrgao = aoExcluirOrgao;
exports.acaoOperacao = acaoOperacao;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("./helpers");
const laboratorio_1 = require("../shared/laboratorio");
const labProvedores_1 = require("../shared/labProvedores");
const labConectores_1 = require("../shared/labConectores");
const O = require("../shared/labOperacao");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const G = require("../shared/labGovernanca");
const labApoio_1 = require("../shared/labApoio");
const governanca_1 = require("../laboratorio/governanca");
/** Coleções do Laboratório com `organization_id` (as subcoleções vão junto). */
/** B3: país de tratamento para o RIPD (sede, declaração do modelo ou do servidor do órgão). */
const paisDe = (id, noBr) => { var _a; return ((0, labProvedores_1.servidorDoOrgao)(id) ? (noBr ? 'servidor declarado no Brasil' : 'servidor do órgão, país não declarado') : (labProvedores_1.NOME_PAIS[(_a = labProvedores_1.TRATAMENTO[id]) === null || _a === void 0 ? void 0 : _a.pais] || 'depende do modelo')); };
exports.LAB_COLECOES_ORGAO = [
    'labDocs', 'labColecoes', 'labFontes', 'labTrechos', 'labConversas', 'labProjetos', 'labMemoria', 'labUso',
    'labAutomacoes', 'labScripts', 'labDispositivos', 'labPareamentos', 'labLotes', 'labCacheRespostas', 'labCacheSemantico', 'labAvalRodadas', 'labAceites', 'labRelatorios', 'labQualidade',
];
const mesAtual = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 7);
const conta = async (q) => (await q.count().get()).data().count;
const iso = (v) => ((v === null || v === void 0 ? void 0 : v.toDate) ? v.toDate().toISOString() : null);
/** Órgãos com algo do Laboratório: configuração gravada ou módulo ligado (inclui órgãos já excluídos). */
async function orgaosDoLab(db) {
    const [cfgs, ligados] = await Promise.all([
        db.collection('labConfig').select().limit(2000).get(),
        db.collection('organizations').where('laboratorio.ativo', '==', true).select().limit(2000).get(),
    ]);
    const ids = [...new Set([...cfgs.docs.map((d) => d.id), ...ligados.docs.map((d) => d.id)])].filter((id) => id !== labProvedores_1.DONO_PLATAFORMA);
    const [orgs, configs] = await Promise.all([
        ids.length ? db.getAll(...ids.map((id) => db.collection('organizations').doc(id))) : Promise.resolve([]),
        ids.length ? db.getAll(...ids.map((id) => db.collection('labConfig').doc(id))) : Promise.resolve([]),
    ]);
    return ids.map((id, i) => ({ id, org: orgs[i].exists ? orgs[i].data() : null, cfg: (configs[i].data() || {}) }));
}
async function volumes(db, id) {
    const doOrgao = (c) => db.collection(c).where('organization_id', '==', id);
    const [docs, conversas, automacoes, dispositivos] = await Promise.all([
        conta(doOrgao('labDocs')), conta(doOrgao('labConversas')),
        conta(doOrgao('labAutomacoes').where('ativa', '==', true)), conta(doOrgao('labDispositivos').where('ativo', '==', true)),
    ]);
    return { docs, conversas, automacoes, dispositivos };
}
async function operacao(db, mesPedido) {
    var _a;
    const atual = mesAtual();
    const mes = O.mesValido(mesPedido, atual);
    const [lista, plat, platCfg] = await Promise.all([orgaosDoLab(db), db.collection('labConfig').doc(labProvedores_1.DONO_PLATAFORMA).get(), db.collection('platformConfig').doc('laboratorio').get()]);
    const autorizacoes = (((_a = plat.data()) === null || _a === void 0 ? void 0 : _a.autorizacoes) || {});
    const p = (0, laboratorio_1.mesclarPlataforma)(platCfg.data());
    const mensais = lista.length ? await db.getAll(...lista.map((o) => db.collection('labUsoMensal').doc(`${o.id}_${mes}`))) : [];
    // Análise preliminar (função reservada): linha própria só nos órgãos concedidos.
    const concedidos = lista.filter((o) => { var _a; return (0, labApoio_1.apoioConcedido)((_a = platCfg.data()) === null || _a === void 0 ? void 0 : _a.reservadas, o.id); });
    const apoioMes = new Map(concedidos.length ? (await db.getAll(...concedidos.map((o) => db.collection('labApoioMes').doc(`${o.id}_${mes}`)))).map((s, i) => [concedidos[i].id, (0, labApoio_1.resumoApoioMes)(s.data())]) : []);
    const linhas = await Promise.all(lista.map(async (o, i) => {
        var _a, _b, _c, _d;
        const m = mensais[i].data() || {};
        const lab = (0, laboratorio_1.labDoOrgao)(o.org);
        return Object.assign(Object.assign({ id: o.id, nome: o.org ? String(o.org.name || o.id) : `Órgão excluído (${o.id})`, existe: !!o.org, autorizado: p.orgaos_modo === 'todos' || p.orgaos.includes(o.id), ligado: lab.ativo, partes: [lab.acervo.ativo && 'acervo', lab.assistente.ativo && 'assistente', lab.agente_tela.ativo && 'agente'].filter(Boolean), emergencia: ((_b = (_a = o.cfg.automacao) === null || _a === void 0 ? void 0 : _a.emergencia) === null || _b === void 0 ? void 0 : _b.ativa) === true, orcamento_brl: Number((_c = o.cfg.orcamento) === null || _c === void 0 ? void 0 : _c.mensal_brl) || 0, orcamento_plataforma_brl: Number((_d = autorizacoes[o.id]) === null || _d === void 0 ? void 0 : _d.orcamento_brl) || 0, gasto_orgao_brl: +(Number(m.orgao_brl) || 0).toFixed(2), gasto_plataforma_brl: +(Number(m.plataforma_brl) || 0).toFixed(2), chamadas: Number(m.chamadas) || 0, pessoas: Object.keys(m.pessoas || {}).length, retencao_dias: O.diasDeConversa(o.cfg.retencao) }, (apoioMes.has(o.id) ? { apoio: apoioMes.get(o.id) } : {})), (await volumes(db, o.id)));
    }));
    linhas.sort((a, b) => (b.gasto_orgao_brl + b.gasto_plataforma_brl) - (a.gasto_orgao_brl + a.gasto_plataforma_brl) || a.nome.localeCompare(b.nome, 'pt-BR'));
    const meses = [];
    for (let d = new Date(`${atual}-15T12:00:00Z`), i = 0; i < 12; i++, d.setUTCMonth(d.getUTCMonth() - 1))
        meses.push(d.toISOString().slice(0, 7));
    return { mes, meses, orgaos: linhas, totais: O.totais(linhas), situacao: p.situacao, emergencia: p.emergencia, agir: p.agir };
}
async function saude(db, diasPedido) {
    const dias = Number(diasPedido) === 7 ? 7 : 1;
    const LIMITE = 5000;
    const snap = await db.collection('labUso').where('em', '>=', firestore_1.Timestamp.fromMillis(Date.now() - dias * O.DIA_MS)).orderBy('em', 'desc')
        .select('provedor', 'modelo', 'erro', 'ms', 'em', 'organization_id').limit(LIMITE).get();
    const linhas = snap.docs.map((d) => {
        var _a, _b;
        const x = d.data();
        return { provedor: String(x.provedor || ''), modelo: String(x.modelo || ''), erro: x.erro || null, ms: Number(x.ms) || 0, em: ((_b = (_a = x.em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0, organization_id: String(x.organization_id || '') };
    });
    return {
        dias, cortado: snap.size >= LIMITE,
        modelos: O.saudeDe(linhas).map((s) => { var _a; return (Object.assign(Object.assign({}, s), { provedor_nome: ((_a = labProvedores_1.PROVEDORES[s.provedor]) === null || _a === void 0 ? void 0 : _a.nome) || s.provedor, situacao_nome: O.NOME_SAUDE[s.situacao], ultimo_erro_em: s.ultimo_erro_em ? new Date(s.ultimo_erro_em).toISOString() : null })); }),
    };
}
async function ripd(db) {
    var _a, _b;
    const [lista, plat, platCfg, flags] = await Promise.all([
        orgaosDoLab(db), db.collection('labConfig').doc(labProvedores_1.DONO_PLATAFORMA).get(),
        db.collection('platformConfig').doc('laboratorio').get(), db.collection('platformConfig').doc('featureFlags').get(),
    ]);
    const pc = plat.data() || {};
    const p = (0, laboratorio_1.mesclarPlataforma)(platCfg.data());
    const orgaos = await Promise.all(lista.map(async (o) => {
        var _a, _b, _c, _d, _e, _f, _g;
        const lab = (0, laboratorio_1.labDoOrgao)(o.org);
        const v = await volumes(db, o.id);
        const aut = (_a = pc.autorizacoes) === null || _a === void 0 ? void 0 : _a[o.id];
        return {
            nome: o.org ? String(o.org.name || o.id) : `Órgão excluído (${o.id})`, ligado: lab.ativo,
            partes: [lab.acervo.ativo && 'acervo', lab.assistente.ativo && 'assistente', lab.agente_tela.ativo && 'agente na tela'].filter(Boolean),
            provedores: [
                ...Object.keys(o.cfg.provedores || {}).map((id) => { var _a, _b; return ({ nome: ((_a = labProvedores_1.PROVEDORES[id]) === null || _a === void 0 ? void 0 : _a.nome) || id, fonte: 'do órgão', pais: paisDe(id, (_b = o.cfg.provedores[id]) === null || _b === void 0 ? void 0 : _b.no_brasil) }); }),
                ...((aut === null || aut === void 0 ? void 0 : aut.provedores) || []).map((id) => { var _a, _b, _c; return ({ nome: ((_a = labProvedores_1.PROVEDORES[id]) === null || _a === void 0 ? void 0 : _a.nome) || id, fonte: 'da plataforma', pais: paisDe(id, (_c = (_b = pc.provedores) === null || _b === void 0 ? void 0 : _b[id]) === null || _c === void 0 ? void 0 : _c.no_brasil) }); }),
            ],
            residencia: labProvedores_1.NOME_RESIDENCIA[(0, labProvedores_1.residenciaDe)((_b = o.cfg.residencia) === null || _b === void 0 ? void 0 : _b.modo)],
            // B7: resumo da matriz de conformidade do órgão (só dos que têm o módulo ligado).
            conformidade: lab.ativo ? await (async () => { const r = G.resumoMatriz(G.matrizConformidade(await (0, governanca_1.dadosConformidade)(db, o.id))); return `${r.atende} atende, ${r.parcial} em parte, ${r.nao_atende} não atende`; })() : undefined,
            conectores: labConectores_1.CONECTORES.filter((c) => { var _a, _b; return ((_b = (_a = o.cfg.conectores) === null || _a === void 0 ? void 0 : _a[c]) === null || _b === void 0 ? void 0 : _b.ligado) === true; }).map((c) => labConectores_1.NOME_CONECTOR[c]),
            pc: ((_c = o.cfg.automacao) === null || _c === void 0 ? void 0 : _c.pc_ligado) === true, automacoes: v.automacoes, retencao_dias: O.diasDeConversa(o.cfg.retencao),
            restrito: ((_d = o.cfg.ferramentas) === null || _d === void 0 ? void 0 : _d.restrito) === true, docs: v.docs, conversas: v.conversas,
            aceite: ((_g = (_f = (_e = o.org) === null || _e === void 0 ? void 0 : _e.laboratorio) === null || _f === void 0 ? void 0 : _f.aceite) === null || _g === void 0 ? void 0 : _g.em) ? iso(o.org.laboratorio.aceite.em) : null,
        };
    }));
    const aceites = orgaos.map((o) => o.aceite).filter(Boolean).sort();
    // Análise preliminar: só os órgãos concedidos (o RIPD é do super-admin, que concede).
    const concedidos = lista.filter((o) => { var _a; return (0, labApoio_1.apoioConcedido)((_a = platCfg.data()) === null || _a === void 0 ? void 0 : _a.reservadas, o.id); });
    const meses = concedidos.length ? await db.getAll(...concedidos.map((o) => db.collection('labApoioMes').doc(`${o.id}_${mesAtual()}`))) : [];
    const apoio = concedidos.map((o, i) => {
        var _a;
        const c = (0, labApoio_1.configApoio)(o.cfg.apoio);
        return {
            nome: o.org ? String(o.org.name || o.id) : `Órgão excluído (${o.id})`,
            modulos: labApoio_1.MODULOS_APOIO.filter((m) => c.modulos[m].ligado).map((m) => labApoio_1.NOME_MODULO_APOIO[m]),
            analises_mes: (0, labApoio_1.resumoApoioMes)((_a = meses[i]) === null || _a === void 0 ? void 0 : _a.data()).analises,
        };
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const dados = {
        gerado_em: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), situacao: p.situacao,
        inicio_piloto: aceites[0] ? new Date(aceites[0]).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : null,
        disponivel: ((_b = (_a = flags.data()) === null || _a === void 0 ? void 0 : _a.flags) === null || _b === void 0 ? void 0 : _b[laboratorio_1.FLAG_LABORATORIO]) === true,
        orgaos: orgaos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        plataforma: { provedores: Object.keys(pc.provedores || {}).map((id) => { var _a; return ((_a = labProvedores_1.PROVEDORES[id]) === null || _a === void 0 ? void 0 : _a.nome) || id; }), irreversiveis: p.agir.irreversiveis_automaticas, ia_local: !!(await (0, servicosDocumento_1.urlDoServico)('ia_local')), legislacao: !!(await (0, servicosDocumento_1.urlDoServico)('legislacao')) },
        apoio,
    };
    return { markdown: O.ripdMarkdown(dados), orgaos: dados.orgaos.length };
}
/** Documentos cujo id começa com `prefixo` (labChaves e labUsoMensal não têm organization_id). */
async function porPrefixo(db, colecao, prefixo) {
    return (await db.collection(colecao).where(firestore_1.FieldPath.documentId(), '>=', prefixo).where(firestore_1.FieldPath.documentId(), '<', `${prefixo}`).get()).docs;
}
/** Na exclusão de um órgão (decisão de 17/11/2026): os dados do Laboratório ficam guardados, as chaves cifradas saem e nada age mais. */
async function aoExcluirOrgao(db, orgId) {
    const [chaves, autos, disps] = await Promise.all([
        porPrefixo(db, 'labChaves', `${orgId}__`),
        db.collection('labAutomacoes').where('organization_id', '==', orgId).where('ativa', '==', true).get(),
        db.collection('labDispositivos').where('organization_id', '==', orgId).where('ativo', '==', true).get(),
    ]);
    const w = db.bulkWriter();
    chaves.forEach((d) => w.delete(d.ref));
    autos.forEach((d) => w.update(d.ref, { ativa: false }));
    disps.forEach((d) => w.update(d.ref, { ativo: false }));
    await w.close();
    return { chaves: chaves.length, automacoes: autos.size, dispositivos: disps.size };
}
async function excluirDados(db, ator, orgIdBruto, confirmacao) {
    const orgId = String(orgIdBruto || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId) || orgId === labProvedores_1.DONO_PLATAFORMA)
        throw new https_1.HttpsError('invalid-argument', 'Órgão inválido.');
    const org = (await db.collection('organizations').doc(orgId).get()).data();
    if (org && (0, laboratorio_1.labDoOrgao)(org).ativo)
        throw new https_1.HttpsError('failed-precondition', 'O Laboratório está ligado neste órgão. Só se apagam os dados de um órgão excluído ou com o módulo desligado.');
    const esperado = org ? String(org.name || orgId).trim() : orgId;
    if (String(confirmacao || '').trim() !== esperado)
        throw new https_1.HttpsError('failed-precondition', `Para confirmar, digite exatamente: ${esperado}`);
    const apagados = {};
    const w = db.bulkWriter();
    for (const c of exports.LAB_COLECOES_ORGAO) {
        apagados[c] = 0;
        for (;;) {
            const snap = await db.collection(c).where('organization_id', '==', orgId).limit(300).get();
            if (snap.empty)
                break;
            await Promise.all(snap.docs.map((d) => db.recursiveDelete(d.ref, w)));
            apagados[c] += snap.size;
            if (snap.size < 300)
                break;
        }
    }
    const soltos = [...await porPrefixo(db, 'labChaves', `${orgId}__`), ...await porPrefixo(db, 'labUsoMensal', `${orgId}_`)];
    soltos.forEach((d) => w.delete(d.ref));
    apagados.labChaves_labUsoMensal = soltos.length;
    await db.recursiveDelete(db.collection('labConfig').doc(orgId), w);
    await w.close();
    await admin.storage().bucket().deleteFiles({ prefix: `laboratorio/${orgId}/` }).catch((e) => console.warn('[laboratorio] arquivos do órgão', e));
    await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_DADOS_EXCLUIDOS', { organization_id: orgId, nome: esperado, apagados });
    return { success: true, apagados, total: Object.values(apagados).reduce((a, b) => a + b, 0) };
}
async function acaoOperacao(db, ator, p) {
    if (p.action === 'operacao')
        return operacao(db, p.mes);
    if (p.action === 'saude')
        return saude(db, p.dias);
    if (p.action === 'ripd') {
        const r = await ripd(db);
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_RIPD', { orgaos: r.orgaos });
        return r;
    }
    if (p.action === 'excluir_dados')
        return excluirDados(db, ator, p.orgId, p.confirmacao);
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
}
//# sourceMappingURL=laboratorioOperacao.js.map