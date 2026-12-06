"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformLaboratorio = void 0;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("./helpers");
const laboratorio_1 = require("../shared/laboratorio");
const labPerso_1 = require("../shared/labPerso");
const labProvedores_1 = require("../shared/labProvedores");
const labApoio_1 = require("../shared/labApoio");
exports.platformLaboratorio = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 300, memory: '512MiB' }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m;
    const ator = await (0, helpers_1.assertPlatformAdmin)(request);
    const db = admin.firestore();
    const cfgRef = db.collection('platformConfig').doc('laboratorio');
    const flagsRef = db.collection('platformConfig').doc('featureFlags');
    const brandRef = db.collection('platformConfig').doc('branding');
    const p = request.data || {};
    if (p.action === 'obter') {
        const [cfg, flags, brand, orgs] = await Promise.all([
            cfgRef.get(), flagsRef.get(), brandRef.get(),
            db.collection('organizations').select('name', 'laboratorio', 'platform_suspension').limit(1000).get(),
        ]);
        const plataforma = (0, laboratorio_1.mesclarPlataforma)(cfg.data());
        const reservadas = (_a = cfg.data()) === null || _a === void 0 ? void 0 : _a.reservadas;
        return Object.assign(Object.assign({ reservadas: { [labApoio_1.RESERVADA_APOIO]: { orgaos: (((_b = reservadas === null || reservadas === void 0 ? void 0 : reservadas[labApoio_1.RESERVADA_APOIO]) === null || _b === void 0 ? void 0 : _b.orgaos) || []).filter((x) => typeof x === 'string') } }, disponivel: ((_d = (_c = flags.data()) === null || _c === void 0 ? void 0 : _c.flags) === null || _d === void 0 ? void 0 : _d[laboratorio_1.FLAG_LABORATORIO]) === true }, plataforma), { nome: ((_g = (_f = (_e = brand.data()) === null || _e === void 0 ? void 0 : _e.modulos) === null || _f === void 0 ? void 0 : _f.laboratorio) === null || _g === void 0 ? void 0 : _g.nome) || '', nome_acervo: ((_k = (_j = (_h = brand.data()) === null || _h === void 0 ? void 0 : _h.modulos) === null || _j === void 0 ? void 0 : _j.laboratorio) === null || _k === void 0 ? void 0 : _k.acervo) || '', orgs: orgs.docs.map((d) => {
                var _a;
                const lab = (0, laboratorio_1.labDoOrgao)(d.data());
                return {
                    id: d.id,
                    nome: String(d.data().name || d.id),
                    autorizado: plataforma.orgaos_modo === 'todos' || plataforma.orgaos.includes(d.id),
                    ligado: lab.ativo,
                    acervo: lab.acervo.ativo,
                    assistente: lab.assistente.ativo,
                    suspenso: ((_a = d.data().platform_suspension) === null || _a === void 0 ? void 0 : _a.ativa) === true,
                    apoio: (0, labApoio_1.apoioConcedido)(reservadas, d.id),
                };
            }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) });
    }
    if (p.action === 'salvar') {
        const orgaos = Array.isArray(p.orgaos) ? [...new Set(p.orgaos.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))] : [];
        if (orgaos.length > 1000)
            throw new https_1.HttpsError('invalid-argument', 'Lista de órgãos grande demais.');
        const cfg = {
            orgaos_modo: p.orgaos_modo === 'todos' ? 'todos' : 'lista',
            orgaos,
            situacao: p.situacao === 'definitivo' ? 'definitivo' : 'piloto',
        };
        const nome = (0, laboratorio_1.nomeSimples)(p.nome || 'Laboratório', 'Nome do módulo');
        const nomeAcervo = (0, laboratorio_1.nomeSimples)(p.nome_acervo || 'Acervo', 'Nome do acervo');
        const disponivel = p.disponivel === true;
        await Promise.all([
            cfgRef.set(Object.assign(Object.assign({}, cfg), { atualizado_em: firestore_1.FieldValue.serverTimestamp(), atualizado_por: ator.name }), { merge: true }),
            flagsRef.set({ flags: { [laboratorio_1.FLAG_LABORATORIO]: disponivel }, updated_at: firestore_1.FieldValue.serverTimestamp(), updated_by: ator.name, updated_by_uid: ator.uid }, { merge: true }),
            brandRef.set({ modulos: { laboratorio: { nome, acervo: nomeAcervo } } }, { merge: true }),
        ]);
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_UPDATED', {
            disponivel, orgaos_modo: cfg.orgaos_modo, orgaos: orgaos.length, situacao: cfg.situacao, nome, nome_acervo: nomeAcervo,
        });
        return { success: true };
    }
    if (p.action === 'emergencia') {
        const ativa = p.ativa === true;
        const motivo = String(p.motivo || '').trim().slice(0, 300);
        if (ativa && !motivo)
            throw new https_1.HttpsError('invalid-argument', 'Escreva o motivo da pausa (aparece para os órgãos).');
        await cfgRef.set({ emergencia: { ativa, motivo: ativa ? motivo : '', em: firestore_1.FieldValue.serverTimestamp(), por: ator.name } }, { merge: true });
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, ativa ? 'PLATFORM_LABORATORIO_PAUSADO' : 'PLATFORM_LABORATORIO_RETOMADO', { motivo });
        return { success: true };
    }
    // Etapa 14: o que age sozinho (ações automáticas, scripts, Conector de PC e o modo automático das conversas).
    if (p.action === 'agir') {
        const parado = p.parado === true;
        const motivo = String(p.motivo || '').trim().slice(0, 300);
        if (parado && !motivo)
            throw new https_1.HttpsError('invalid-argument', 'Escreva o motivo da parada (aparece para os órgãos).');
        const agir = { parado, motivo: parado ? motivo : '', irreversiveis_automaticas: p.irreversiveis_automaticas === true };
        await cfgRef.set({ agir: Object.assign(Object.assign({}, agir), { em: firestore_1.FieldValue.serverTimestamp(), por: ator.name }) }, { merge: true });
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_AGIR', agir);
        return { success: true };
    }
    if (p.action === 'biblioteca_obter' || p.action === 'biblioteca_salvar') {
        const ref = db.collection('labConfig').doc(labProvedores_1.DONO_PLATAFORMA);
        if (p.action === 'biblioteca_obter')
            return { biblioteca: (0, labPerso_1.persoDe)((_l = (await ref.get()).data()) === null || _l === void 0 ? void 0 : _l.biblioteca), ferramentas: labPerso_1.FERRAMENTAS.map((id) => ({ id, nome: labPerso_1.NOME_FERRAMENTA[id] })) };
        let bib;
        try {
            bib = (0, labPerso_1.persoLimpa)(p.biblioteca, null);
        }
        catch (e) {
            if (e instanceof labPerso_1.InvalidoPerso)
                throw new https_1.HttpsError('invalid-argument', e.message);
            throw e;
        }
        await ref.set({ biblioteca: bib }, { merge: true });
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_BIBLIOTECA', { agentes: bib.agentes.length, skills: bib.skills.length, pipelines: bib.pipelines.length, perfis: bib.perfis.length });
        return { success: true, biblioteca: bib };
    }
    // Função reservada (docs/ANALISE_PRELIMINAR.md): só o super-admin concede, órgão a órgão.
    if (p.action === 'reservada') {
        if (p.funcao !== labApoio_1.RESERVADA_APOIO)
            throw new https_1.HttpsError('invalid-argument', 'Função reservada desconhecida.');
        const orgId = String(p.orgId || '');
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId))
            throw new https_1.HttpsError('invalid-argument', 'Órgão inválido.');
        const org = await db.collection('organizations').doc(orgId).get();
        if (!org.exists)
            throw new https_1.HttpsError('not-found', 'Órgão não encontrado.');
        const conceder = p.conceder === true;
        const motivo = String(p.motivo || '').trim().slice(0, 300);
        await cfgRef.set({
            reservadas: {
                [labApoio_1.RESERVADA_APOIO]: {
                    orgaos: conceder ? firestore_1.FieldValue.arrayUnion(orgId) : firestore_1.FieldValue.arrayRemove(orgId),
                    em: firestore_1.FieldValue.serverTimestamp(),
                    por: ator.name,
                },
            },
        }, { merge: true });
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, conceder ? 'PLATFORM_RESERVADA_CONCEDIDA' : 'PLATFORM_RESERVADA_REVOGADA', {
            funcao: labApoio_1.RESERVADA_APOIO, orgId, orgNome: String(((_m = org.data()) === null || _m === void 0 ? void 0 : _m.name) || orgId), motivo,
        });
        return { success: true };
    }
    // Etapa 15: operação (uso e custo por órgão, saúde dos modelos, RIPD, exclusão dos dados de um órgão).
    if (['operacao', 'saude', 'ripd', 'excluir_dados'].includes(String(p.action))) {
        const { acaoOperacao } = await Promise.resolve().then(() => require('./laboratorioOperacao'));
        return acaoOperacao(db, ator, p);
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=laboratorio.js.map