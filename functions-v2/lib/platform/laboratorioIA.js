"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformLaboratorioIA = void 0;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("./helpers");
const labProvedores_1 = require("../shared/labProvedores");
const ia_1 = require("../laboratorio/ia");
const motor_1 = require("../laboratorio/motor");
const provedores_1 = require("../laboratorio/provedores");
const catalogo_1 = require("../laboratorio/catalogo");
const cofre_1 = require("../laboratorio/cofre");
const NM = require("../shared/labNotasModelos");
exports.platformLaboratorioIA = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 120 }, async (request) => {
    const ator = await (0, helpers_1.assertPlatformAdmin)(request);
    const db = admin.firestore();
    const p = request.data || {};
    const ref = db.collection(motor_1.COL.config).doc(labProvedores_1.DONO_PLATAFORMA);
    const auditar = (acao, det) => (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, acao, det);
    try {
        if (p.action === 'obter') {
            const cfg = await (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA);
            const ids = Object.keys(cfg.autorizacoes || {});
            const mes = (0, labProvedores_1.mesDe)(new Date());
            const [orgs, mensais] = await Promise.all([
                ids.length ? db.getAll(...ids.map((id) => db.collection('organizations').doc(id))) : Promise.resolve([]),
                ids.length ? db.getAll(...ids.map((id) => db.collection(motor_1.COL.mensal).doc(`${id}_${mes}`))) : Promise.resolve([]),
            ]);
            return {
                cofre: (0, cofre_1.cofreAtual)(),
                provedores: (0, provedores_1.cadastro)(),
                configurados: (0, provedores_1.visaoProvedores)(cfg),
                catalogo: Object.fromEntries(Object.entries(cfg.catalogo || {}).map(([k, v]) => [k, NM.comEstimadas(v)])),
                catalogo_estado: cfg.catalogo_estado || {},
                autorizacoes: ids.map((id, i) => {
                    var _a, _b, _c, _d, _e, _f, _g, _h;
                    const a = cfg.autorizacoes[id];
                    return {
                        orgId: id, nome: String(((_b = (_a = orgs[i]) === null || _a === void 0 ? void 0 : _a.data()) === null || _b === void 0 ? void 0 : _b.name) || id), provedores: a.provedores, orcamento_brl: a.orcamento_brl,
                        motivo: a.motivo || '', por: a.por || '', em: ((_f = (_e = (_d = (_c = a.em) === null || _c === void 0 ? void 0 : _c.toDate) === null || _d === void 0 ? void 0 : _d.call(_c)) === null || _e === void 0 ? void 0 : _e.toISOString) === null || _f === void 0 ? void 0 : _f.call(_e)) || null,
                        gasto_brl: Number((_h = (_g = mensais[i]) === null || _g === void 0 ? void 0 : _g.data()) === null || _h === void 0 ? void 0 : _h.plataforma_brl) || 0,
                    };
                }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            };
        }
        if (p.action === 'autorizar') {
            const orgId = String(p.orgId || '');
            if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId) || !(await db.collection('organizations').doc(orgId).get()).exists)
                throw new motor_1.Recusa('Órgão não encontrado.');
            const provs = Array.isArray(p.provedores) ? [...new Set(p.provedores.filter((x) => typeof x === 'string' && !!labProvedores_1.PROVEDORES[x]))] : [];
            if (!provs.length)
                throw new motor_1.Recusa('Marque ao menos um provedor.');
            const orc = Number(p.orcamento_brl);
            if (!(orc > 0 && orc <= 10000000))
                throw new motor_1.Recusa('Defina o orçamento mensal da plataforma para o órgão (maior que zero).');
            const motivo = String(p.motivo || '').trim().slice(0, 300);
            if (!motivo)
                throw new motor_1.Recusa('Escreva o motivo da autorização.');
            await ref.set({ autorizacoes: { [orgId]: { provedores: provs, orcamento_brl: +orc.toFixed(2), motivo, por: ator.name, em: firestore_1.FieldValue.serverTimestamp() } } }, { merge: true });
            await auditar('PLATFORM_LABORATORIO_AUTORIZADO', { orgId, provedores: provs, orcamento_brl: orc, motivo });
            return { success: true };
        }
        if (p.action === 'revogar') {
            const orgId = String(p.orgId || '');
            await ref.set({ autorizacoes: { [orgId]: firestore_1.FieldValue.delete() } }, { merge: true });
            await auditar('PLATFORM_LABORATORIO_REVOGADO', { orgId });
            return { success: true };
        }
        const prov = (0, motor_1.provedorOuErro)(p.provedor);
        if (p.action === 'salvar_chave') {
            const chave = p.chave ? (0, labProvedores_1.limparChave)(p.chave) : '';
            const base = prov.url_editavel && p.base_url ? (0, labProvedores_1.validarUrl)(p.base_url) : (prov.base_url || '');
            await (0, motor_1.salvarChave)(db, labProvedores_1.DONO_PLATAFORMA, prov, { chave, base_url: base, ator: { uid: ator.uid, nome: ator.name }, no_brasil: p.no_brasil === true });
            await auditar('PLATFORM_LABORATORIO_CHAVE_SALVA', { provedor: prov.id, trocou_chave: !!chave });
            return { success: true };
        }
        if (p.action === 'remover_chave') {
            await (0, motor_1.removerChave)(db, labProvedores_1.DONO_PLATAFORMA, prov);
            await auditar('PLATFORM_LABORATORIO_CHAVE_REMOVIDA', { provedor: prov.id });
            return { success: true };
        }
        const cfg = await (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA);
        if (p.action === 'buscar_modelos')
            return { modelos: NM.comEstimadas(await (0, ia_1.listarModelos)(await (0, motor_1.destino)(db, labProvedores_1.DONO_PLATAFORMA, prov, cfg))) };
        if (p.action === 'atualizar_catalogo') {
            if (!(cfg.catalogo[prov.id] || []).length)
                throw new motor_1.Recusa('Marque e salve os modelos deste provedor antes de atualizar.');
            let r;
            try {
                r = await (0, catalogo_1.conferirCatalogo)(db, labProvedores_1.DONO_PLATAFORMA, prov, ator.name);
            }
            catch (e) {
                if (e instanceof ia_1.ErroIA || e instanceof motor_1.Recusa)
                    throw e;
                throw new motor_1.Recusa(e instanceof Error ? e.message : 'Não foi possível atualizar o catálogo.');
            }
            return { success: true, modelos: NM.comEstimadas(r.catalogo), mudancas: r.mudancas, fora: r.fora, publica_preco: r.publica_preco, conferidos: r.conferidos };
        }
        if (p.action === 'salvar_catalogo') {
            const modelos = (0, provedores_1.catalogoDoPedido)(p.modelos);
            await ref.set({ catalogo: { [prov.id]: modelos } }, { merge: true });
            await auditar('PLATFORM_LABORATORIO_CATALOGO', { provedor: prov.id, modelos: modelos.map((m) => m.id) });
            return { success: true, modelos };
        }
        if (p.action === 'testar') {
            const dest = await (0, motor_1.destino)(db, labProvedores_1.DONO_PLATAFORMA, prov, cfg);
            const r = await (0, ia_1.testarPelaLista)(dest);
            if (r)
                return { ok: true, ms: r.ms, mensagem: `Conexão ok em ${r.ms} ms; o provedor oferece ${r.modelos} modelos.` };
            if (prov.formato === 'voz' || prov.formato === 'video')
                return { ok: false, mensagem: 'Este provedor não tem teste sem gerar mídia; a chave é conferida no primeiro uso.' };
            const modelo = (cfg.catalogo[prov.id] || [])[0];
            if (!modelo)
                return { ok: false, mensagem: 'Este provedor não lista modelos: libere um modelo no catálogo para testar com uma chamada mínima.' };
            const t = await (0, ia_1.chamarTexto)(dest, { modelo: modelo.id, mensagens: [{ role: 'user', content: 'ok' }], max_tokens: 1 });
            const brl = (0, labProvedores_1.custoBrl)(modelo, t.tokens_entrada, t.tokens_saida, await (0, motor_1.dolar)(db));
            await db.collection(motor_1.COL.uso).add({
                organization_id: labProvedores_1.DONO_PLATAFORMA, mes: (0, labProvedores_1.mesDe)(new Date()), uid: ator.uid, nome: ator.name, finalidade: 'teste', provedor: prov.id, modelo: modelo.id,
                fonte: 'plataforma', tokens_entrada: t.tokens_entrada, tokens_saida: t.tokens_saida, custo_brl: brl, ms: t.ms, em: firestore_1.FieldValue.serverTimestamp(),
            });
            return { ok: true, ms: t.ms, mensagem: `Conexão ok em ${t.ms} ms (chamada mínima com ${modelo.nome}).` };
        }
    }
    catch (e) {
        if (e instanceof motor_1.Recusa)
            throw new https_1.HttpsError('failed-precondition', e.message);
        if (e instanceof ia_1.ErroIA)
            throw new https_1.HttpsError('unavailable', e.message);
        if (e instanceof labProvedores_1.Invalido)
            throw new https_1.HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=laboratorioIA.js.map