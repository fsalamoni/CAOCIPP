"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioApoio = void 0;
const admin = require("firebase-admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const laboratorio_1 = require("../shared/laboratorio");
const labProvedores_1 = require("../shared/labProvedores");
const labAssistente_1 = require("../shared/labAssistente");
const labTrechos_1 = require("../shared/labTrechos");
const registroDocumentos_1 = require("../shared/registroDocumentos");
const A = require("../shared/labApoio");
const motor_1 = require("./motor");
const acoes_1 = require("./acoes");
const acervoDados_1 = require("./acervoDados");
const fontes_1 = require("./fontes");
const NAO_ENCONTRADO = () => new https_1.HttpsError('not-found', 'Não encontrado.');
/** Números do órgão para o diagnóstico (só contagens; nenhum conteúdo). */
async function entradaDiagnostico(db, orgId, org, bloqueio, labDoc, c) {
    var _a, _b, _c;
    const lab = (0, laboratorio_1.labDoOrgao)(org);
    const [cfgIA, platIA, regras, itens] = await Promise.all([
        (0, motor_1.lerConfig)(db, orgId),
        (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA),
        db.collection(fontes_1.COL_FONTES).where('organization_id', '==', orgId).where('modulo', '==', 'consultas').get(),
        db.collection(acervoDados_1.COL_DOCS).where('organization_id', '==', orgId).where('fonte.modulo', '==', 'consultas').count().get(),
    ]);
    const aut = (_a = platIA.autorizacoes) === null || _a === void 0 ? void 0 : _a[orgId];
    const ativas = regras.docs.map((d) => d.data()).filter((r) => r.ativa === true);
    return {
        labAtivo: lab.ativo,
        bloqueio,
        acervo: lab.acervo.ativo,
        assistente: lab.assistente.ativo,
        assistentePronto: (0, labAssistente_1.pronto)((0, labAssistente_1.configAssistente)(labDoc.assistente)),
        orcamento: Number((_b = cfgIA.orcamento) === null || _b === void 0 ? void 0 : _b.mensal_brl) > 0 || Number(aut === null || aut === void 0 ? void 0 : aut.orcamento_brl) > 0,
        vetores: !!(0, labTrechos_1.configVetoresLimpa)(labDoc.vetores).ativo,
        regrasConsultas: ativas.length,
        regrasComDocumentos: ativas.filter((r) => r.documentos === 'todos' || (r.documentos === 'especies' && Array.isArray(r.especies) && r.especies.includes('aprovados'))).length,
        itensConsultas: itens.data().count,
        documentosRegistro: (0, registroDocumentos_1.sanitizeConfig)('processes', (_c = org.documentosRegistros) === null || _c === void 0 ? void 0 : _c.processes).enabled === true,
        estiloDocs: c.estilo.docs.length,
        guia: !!c.estilo.guia.trim(),
        moduloLigado: c.modulos.processes.ligado,
    };
}
exports.laboratorioApoio = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 120 }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId))
        throw NAO_ENCONTRADO();
    const db = admin.firestore();
    const uid = request.auth.uid;
    const [vincSnap, orgSnap, platSnap, flagsSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('laboratorio').get(),
        db.collection('platformConfig').doc('featureFlags').get(),
    ]);
    const vinc = vincSnap.data();
    // Sem vínculo ativo ou sem a concessão: a mesma resposta, que não diz se a função existe.
    if (!vincSnap.exists || (0, vinculo_1.vinculoBloqueado)(vinc) || !orgSnap.exists)
        throw NAO_ENCONTRADO();
    if (!A.apoioConcedido((_a = platSnap.data()) === null || _a === void 0 ? void 0 : _a.reservadas, orgId))
        throw NAO_ENCONTRADO();
    const org = orgSnap.data() || {};
    const bloqueio = (0, laboratorio_1.motivoBloqueio)({
        flagLigada: ((_c = (_b = flagsSnap.data()) === null || _b === void 0 ? void 0 : _b.flags) === null || _c === void 0 ? void 0 : _c[laboratorio_1.FLAG_LABORATORIO]) === true,
        plataforma: (0, laboratorio_1.mesclarPlataforma)(platSnap.data()),
        orgId,
        orgSuspensa: (0, vinculo_1.orgSuspensa)(org),
    });
    if (!(0, permissions_1.hasOrgPermission)(vinc, 'configure_laboratorio')) {
        throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" configura a análise preliminar.');
    }
    const labRef = db.collection('labConfig').doc(orgId);
    const labDoc = (await labRef.get()).data() || {};
    if (p.action === 'config_obter') {
        const c = A.configApoio(labDoc.apoio);
        const [membros, unidades, colecoes, entrada] = await Promise.all([
            (0, acoes_1.membrosDo)(db, orgId),
            db.collection('secUnidades').where('organization_id', '==', orgId).get(),
            db.collection(acervoDados_1.COL_COLECOES).where('organization_id', '==', orgId).get(),
            entradaDiagnostico(db, orgId, org, bloqueio, labDoc, c),
        ]);
        return {
            config: c,
            diagnostico: A.diagnostico(entrada),
            modulos: A.MODULOS_APOIO.map((m) => ({ id: m, nome: A.NOME_MODULO_APOIO[m], liberado: A.MODULOS_LIBERADOS.includes(m) })),
            bases: A.BASES.map((b) => ({ id: b, nome: A.NOME_BASE[b] })),
            limites: A.LIMITES,
            membros: membros.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            unidades: unidades.docs.filter((d) => d.data().ativa !== false && !d.data().excluida)
                .map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            colecoes: colecoes.docs.map((d) => ({ id: d.id, nome: String(d.data().nome || 'Coleção') })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            atualizado: ((_d = labDoc.apoio) === null || _d === void 0 ? void 0 : _d.por_nome) ? { por: String(labDoc.apoio.por_nome), em: ((_g = (_f = (_e = labDoc.apoio.em) === null || _e === void 0 ? void 0 : _e.toDate) === null || _f === void 0 ? void 0 : _f.call(_e)) === null || _g === void 0 ? void 0 : _g.toISOString()) || null } : null,
        };
    }
    if (p.action === 'config_salvar') {
        let c;
        try {
            c = A.configApoioLimpa(p.config);
        }
        catch (e) {
            if (e instanceof A.InvalidoApoio)
                throw new https_1.HttpsError('invalid-argument', e.message);
            throw e;
        }
        // Coleções e documentos de estilo têm de ser do órgão (o servidor não confia na lista da tela).
        const refs = [
            ...c.colecoes.map((id) => db.collection(acervoDados_1.COL_COLECOES).doc(id)),
            ...c.estilo.docs.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id)),
        ];
        if (refs.length) {
            const snaps = await db.getAll(...refs);
            if (snaps.some((s) => { var _a; return ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId; }))
                throw new https_1.HttpsError('invalid-argument', 'Coleção ou documento de estilo não encontrado no acervo do órgão.');
            if (snaps.slice(c.colecoes.length).some((s) => { var _a; return ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.sem_ia) === true; })) {
                throw new https_1.HttpsError('invalid-argument', 'Um documento de estilo está marcado "Não enviar à IA" e não pode servir de modelo.');
            }
        }
        const nome = String((vinc === null || vinc === void 0 ? void 0 : vinc.user_name) || request.auth.token.name || 'Usuário');
        await labRef.set({ apoio: Object.assign(Object.assign({}, c), { por: uid, por_nome: nome, em: firestore_1.FieldValue.serverTimestamp() }) }, { merge: true });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_CONFIG',
            details: {
                modulos: A.MODULOS_APOIO.filter((m) => c.modulos[m].ligado),
                quem_pede: c.quem_pede.modo, pessoas: c.quem_pede.pessoas.length, unidades: c.quem_pede.unidades.length,
                quem_ve: c.quem_ve, base_padrao: c.base_padrao, permitir_geral: c.permitir_geral, permitir_web: c.permitir_web,
                teto_analise_brl: c.teto_analise_brl, teto_mes_brl: c.teto_mes_brl,
            },
            timestamp: firestore_1.FieldValue.serverTimestamp(),
        });
        return { success: true, config: c };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=apoio.js.map