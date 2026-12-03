"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformLaboratorio = void 0;
const admin = require("firebase-admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("./helpers");
const laboratorio_1 = require("../shared/laboratorio");
const labPerso_1 = require("../shared/labPerso");
const labProvedores_1 = require("../shared/labProvedores");
exports.platformLaboratorio = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 300, memory: '512MiB' }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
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
        return Object.assign(Object.assign({ disponivel: ((_b = (_a = flags.data()) === null || _a === void 0 ? void 0 : _a.flags) === null || _b === void 0 ? void 0 : _b[laboratorio_1.FLAG_LABORATORIO]) === true }, plataforma), { nome: ((_e = (_d = (_c = brand.data()) === null || _c === void 0 ? void 0 : _c.modulos) === null || _d === void 0 ? void 0 : _d.laboratorio) === null || _e === void 0 ? void 0 : _e.nome) || '', nome_acervo: ((_h = (_g = (_f = brand.data()) === null || _f === void 0 ? void 0 : _f.modulos) === null || _g === void 0 ? void 0 : _g.laboratorio) === null || _h === void 0 ? void 0 : _h.acervo) || '', orgs: orgs.docs.map((d) => {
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
            return { biblioteca: (0, labPerso_1.persoDe)((_j = (await ref.get()).data()) === null || _j === void 0 ? void 0 : _j.biblioteca), ferramentas: labPerso_1.FERRAMENTAS.map((id) => ({ id, nome: labPerso_1.NOME_FERRAMENTA[id] })) };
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
    // Etapa 15: operação (uso e custo por órgão, saúde dos modelos, RIPD, exclusão dos dados de um órgão).
    if (['operacao', 'saude', 'ripd', 'excluir_dados'].includes(String(p.action))) {
        const { acaoOperacao } = await Promise.resolve().then(() => require('./laboratorioOperacao'));
        return acaoOperacao(db, ator, p);
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=laboratorio.js.map