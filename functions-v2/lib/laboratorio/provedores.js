"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioIA = exports.cadastro = exports.visaoProvedores = void 0;
exports.catalogoDoPedido = catalogoDoPedido;
exports.usoDoMes = usoDoMes;
const cotas_1 = require("../shared/cotas");
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const laboratorio_1 = require("../shared/laboratorio");
const vinculo_1 = require("../shared/vinculo");
const labProvedores_1 = require("../shared/labProvedores");
const ia_1 = require("./ia");
const catalogo_1 = require("./catalogo");
const NM = require("../shared/labNotasModelos");
const labApoio_1 = require("../shared/labApoio");
const motor_1 = require("./motor");
const iso = (v) => { var _a, _b, _c; return ((_c = (_b = (_a = v === null || v === void 0 ? void 0 : v.toDate) === null || _a === void 0 ? void 0 : _a.call(v)) === null || _b === void 0 ? void 0 : _b.toISOString) === null || _c === void 0 ? void 0 : _c.call(_b)) || null; };
/** O que a tela vê da configuração de um dono: nunca a chave, só o final. */
const visaoProvedores = (cfg) => Object.fromEntries(Object.entries(cfg.provedores).map(([id, p]) => [id, Object.assign({ final: p.final, base_url: p.base_url, por: p.por, em: iso(p.em) }, (p.no_brasil !== undefined ? { no_brasil: p.no_brasil } : {}))]));
exports.visaoProvedores = visaoProvedores;
const cadastro = () => labProvedores_1.ORDEM_PROVEDORES.map((id) => { var _a; return (Object.assign(Object.assign({}, labProvedores_1.PROVEDORES[id]), { tratamento: Object.assign(Object.assign({}, labProvedores_1.TRATAMENTO[id]), { nome_pais: labProvedores_1.NOME_PAIS[(_a = labProvedores_1.TRATAMENTO[id]) === null || _a === void 0 ? void 0 : _a.pais] || '' }) })); });
exports.cadastro = cadastro;
function catalogoDoPedido(v) {
    if (!Array.isArray(v))
        throw new motor_1.Recusa('Lista de modelos inválida.');
    if (v.length > 300)
        throw new motor_1.Recusa('Marque no máximo 300 modelos por provedor.');
    const vistos = new Set();
    return v.map((m) => (0, labProvedores_1.limparModelo)(m)).filter((m) => !vistos.has(m.id) && vistos.add(m.id));
}
async function usoDoMes(db, orgId, mes) {
    var _a;
    const [mensal, linhas, plat, apoioMes] = await Promise.all([
        db.collection(motor_1.COL.mensal).doc(`${orgId}_${mes}`).get(),
        db.collection(motor_1.COL.uso).where('organization_id', '==', orgId).where('mes', '==', mes).limit(5000).get(),
        db.collection('platformConfig').doc('laboratorio').get(),
        db.collection('labApoioMes').doc(`${orgId}_${mes}`).get(), // COL_APOIO_MES (apoioMotor.ts)
    ]);
    const m = mensal.data() || {};
    return Object.assign(Object.assign({ mes }, ((0, labApoio_1.apoioConcedido)((_a = plat.data()) === null || _a === void 0 ? void 0 : _a.reservadas, orgId) ? { apoio: (0, labApoio_1.resumoApoioMes)(apoioMes.data()) } : {})), { orgao_brl: Number(m.orgao_brl) || 0, plataforma_brl: Number(m.plataforma_brl) || 0, chamadas: Number(m.chamadas) || 0, linhas: linhas.docs.map((d) => {
            const x = d.data();
            return {
                em: iso(x.em), nome: x.nome, finalidade: x.finalidade, provedor: x.provedor, modelo: x.modelo, fonte: x.fonte,
                tokens_entrada: x.tokens_entrada, tokens_saida: x.tokens_saida, custo_brl: x.custo_brl, ms: x.ms, erro: x.erro || null, sem_preco: !!x.sem_preco,
                tokens_cache_leitura: Number(x.tokens_cache_leitura) || 0, tokens_cache_escrita: Number(x.tokens_cache_escrita) || 0, economia_brl: Number(x.economia_brl) || 0,
                // 6.73: o custo é o que o provedor disse ter cobrado (e quanto a tabela de preços estimava).
                cobrado: x.custo_origem === 'provedor', custo_estimado_brl: x.custo_origem === 'provedor' ? Number(x.custo_estimado_brl) || 0 : null,
            };
        }).sort((a, b) => String(b.em).localeCompare(String(a.em))) });
}
exports.laboratorioIA = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 180 }, async (request) => {
    var _a, _b, _c, _d, _e;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!laboratorio_1.PERMISSOES_IA.some((k) => (0, permissions_1.hasOrgPermission)(vinculo, k)))
        throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar a inteligência artificial" vê e altera a IA do órgão.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const auditar = (acao, detalhes) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    try {
        if (p.action === 'obter') {
            const [cfg, plat, { motivo }, medidas] = await Promise.all([(0, motor_1.lerConfig)(db, orgId), (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA), (0, motor_1.bloqueioIA)(db, orgId), (0, motor_1.medidasDoOrgao)(db, orgId)]);
            const estimar = (cat) => Object.fromEntries(Object.entries(cat || {}).map(([k, v]) => [k, NM.comEstimadas(v)]));
            const aut = (_a = plat.autorizacoes) === null || _a === void 0 ? void 0 : _a[orgId];
            const mes = (0, labProvedores_1.mesDe)(new Date());
            const mensal = (await db.collection(motor_1.COL.mensal).doc(`${orgId}_${mes}`).get()).data() || {};
            return {
                bloqueio: motivo,
                provedores: (0, exports.cadastro)(),
                configurados: (0, exports.visaoProvedores)(cfg),
                catalogo: estimar(cfg.catalogo),
                catalogo_estado: cfg.catalogo_estado || {},
                // Nota medida: média das rodadas concluídas da Avaliação do órgão, por modelo redator.
                medidas,
                orcamento: cfg.orcamento || null,
                residencia: cfg.residencia || 'livre',
                plataforma: aut ? {
                    provedores: aut.provedores.filter((id) => !!plat.provedores[id]),
                    orcamento_brl: aut.orcamento_brl,
                    catalogo: Object.fromEntries(aut.provedores.map((id) => [id, NM.comEstimadas(plat.catalogo[id] || [])])),
                } : null,
                mes: { mes, orgao_brl: Number(mensal.orgao_brl) || 0, plataforma_brl: Number(mensal.plataforma_brl) || 0, chamadas: Number(mensal.chamadas) || 0 },
            };
        }
        if (p.action === 'uso') {
            const mes = /^\d{4}-\d{2}$/.test(String(p.mes || '')) ? String(p.mes) : (0, labProvedores_1.mesDe)(new Date());
            return usoDoMes(db, orgId, mes);
        }
        if (p.action === 'remover_chave') {
            const prov = (0, motor_1.provedorOuErro)(p.provedor);
            await (0, motor_1.removerChave)(db, orgId, prov);
            await auditar('LABORATORIO_CHAVE_REMOVIDA', { provedor: prov.id });
            return { success: true };
        }
        // Daqui em diante, só com a IA do órgão ligada e a plataforma permitindo (não exige o Laboratório).
        const { motivo } = await (0, motor_1.bloqueioIA)(db, orgId);
        if (motivo)
            throw new motor_1.Recusa(motivo);
        if (p.action === 'salvar_residencia') {
            const modo = (0, labProvedores_1.residenciaDe)(p.residencia);
            await db.collection(motor_1.COL.config).doc(orgId).set({ residencia: { modo, por: nome, por_uid: uid, em: firestore_1.FieldValue.serverTimestamp() } }, { merge: true });
            await auditar('LABORATORIO_RESIDENCIA_SALVA', { modo });
            return { success: true, residencia: modo };
        }
        const prov = p.action === 'salvar_orcamento' ? null : (0, motor_1.provedorOuErro)(p.provedor);
        if (p.action === 'salvar_chave' && prov) {
            if (p.ciencia !== true)
                throw new motor_1.Recusa('Confirme a ciência de que os dados enviados à IA vão para este provedor, possivelmente fora do Brasil.');
            const chave = p.chave ? (0, labProvedores_1.limparChave)(p.chave) : '';
            const base = prov.url_editavel && p.base_url ? (0, labProvedores_1.validarUrl)(p.base_url) : (prov.base_url || '');
            await (0, motor_1.salvarChave)(db, orgId, prov, { chave, base_url: base, ator: { uid, nome }, no_brasil: p.no_brasil === true });
            await auditar('LABORATORIO_CHAVE_SALVA', Object.assign({ provedor: prov.id, trocou_chave: !!chave, base_url: base !== prov.base_url ? base : null, ciencia_transferencia: true }, ((0, labProvedores_1.servidorDoOrgao)(prov.id) ? { no_brasil: p.no_brasil === true } : {})));
            return { success: true };
        }
        const cfg = await (0, motor_1.lerConfig)(db, orgId);
        if (p.action === 'testar' && prov) {
            if (cfg.provedores[prov.id]) {
                const dest = await (0, motor_1.destino)(db, orgId, prov, cfg);
                const r = await (0, ia_1.testarPelaLista)(dest);
                if (r)
                    return { ok: true, ms: r.ms, mensagem: `Conexão ok em ${r.ms} ms; o provedor oferece ${r.modelos} modelos.` };
            }
            if (prov.formato === 'voz' || prov.formato === 'video')
                return { ok: false, mensagem: 'Este provedor não tem teste sem gerar mídia; a chave é conferida no primeiro uso.' };
            const modelo = (cfg.catalogo[prov.id] || [])[0];
            if (!modelo)
                return { ok: false, mensagem: 'Este provedor não lista modelos, então o teste é uma chamada mínima: marque um modelo no catálogo e defina o orçamento antes.' };
            const r = await (0, motor_1.executarIA)(db, { orgId, uid, nome, finalidade: 'teste', provedor: prov.id, modelo: modelo.id, mensagens: [{ role: 'user', content: 'ok' }], max_tokens: 1 });
            return { ok: true, ms: r.ms, mensagem: `Conexão ok em ${r.ms} ms (chamada mínima com ${modelo.nome}, R$ ${r.custo_brl.toFixed(4)}).` };
        }
        if (p.action === 'buscar_modelos' && prov) {
            if (cfg.provedores[prov.id])
                return { fonte: 'orgao', modelos: NM.comEstimadas(await (0, ia_1.listarModelos)(await (0, motor_1.destino)(db, orgId, prov, cfg))) };
            const plat = await (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA);
            if ((_c = (_b = plat.autorizacoes) === null || _b === void 0 ? void 0 : _b[orgId]) === null || _c === void 0 ? void 0 : _c.provedores.includes(prov.id))
                return { fonte: 'plataforma', modelos: NM.comEstimadas(plat.catalogo[prov.id] || []) };
            throw new motor_1.Recusa('Cadastre a chave do órgão para este provedor antes de buscar modelos.');
        }
        // 6.73: confere o catálogo com o provedor agora (preço, contexto, o que saiu). A rotina diária faz o mesmo.
        if (p.action === 'atualizar_catalogo' && prov) {
            if (!(cfg.catalogo[prov.id] || []).length)
                throw new motor_1.Recusa('Marque e salve os modelos deste provedor antes de atualizar.');
            let r;
            try {
                r = await (0, catalogo_1.conferirCatalogo)(db, orgId, prov, nome);
            }
            catch (e) {
                if (e instanceof ia_1.ErroIA || e instanceof motor_1.Recusa)
                    throw e;
                throw new motor_1.Recusa(e instanceof Error ? e.message : 'Não foi possível atualizar o catálogo.');
            }
            return { success: true, modelos: NM.comEstimadas(r.catalogo), mudancas: r.mudancas, fora: r.fora, publica_preco: r.publica_preco, conferidos: r.conferidos };
        }
        if (p.action === 'salvar_catalogo' && prov) {
            let modelos = catalogoDoPedido(p.modelos);
            if (!cfg.provedores[prov.id]) {
                const plat = await (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA);
                if (!((_e = (_d = plat.autorizacoes) === null || _d === void 0 ? void 0 : _d[orgId]) === null || _e === void 0 ? void 0 : _e.provedores.includes(prov.id)))
                    throw new motor_1.Recusa('Sem chave do órgão nem autorização da plataforma para este provedor.');
                const liberados = new Map((plat.catalogo[prov.id] || []).map((m) => [m.id, m]));
                modelos = modelos.filter((m) => liberados.has(m.id)).map((m) => liberados.get(m.id));
            }
            await db.collection(motor_1.COL.config).doc(orgId).set({ catalogo: { [prov.id]: modelos } }, { merge: true });
            await auditar('LABORATORIO_CATALOGO', { provedor: prov.id, modelos: modelos.map((m) => m.id) });
            return { success: true, modelos };
        }
        if (p.action === 'salvar_orcamento') {
            const orcamento = (0, labProvedores_1.limparOrcamento)(p.orcamento || {});
            // Etapa 15: teto da plataforma para o orçamento mensal que o órgão define.
            const teto = await (0, cotas_1.lerCota)('lab_orcamento_max_brl', db);
            if (Number(orcamento.mensal_brl) > teto)
                throw new labProvedores_1.Invalido(`O orçamento mensal passa do teto da plataforma (R$ ${teto.toLocaleString('pt-BR')}). Para mais, fale com a administração do SIGO.`);
            await db.collection(motor_1.COL.config).doc(orgId).set({ orcamento: Object.assign(Object.assign({}, orcamento), { por: nome, em: firestore_1.FieldValue.serverTimestamp() }) }, { merge: true });
            await auditar('LABORATORIO_ORCAMENTO', orcamento);
            return { success: true };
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
//# sourceMappingURL=provedores.js.map