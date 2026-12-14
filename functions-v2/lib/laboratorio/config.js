"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioConfig = void 0;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const laboratorio_1 = require("../shared/laboratorio");
const labProvedores_1 = require("../shared/labProvedores");
const motor_1 = require("./motor");
const fechamentoConfig_1 = require("../shared/tribunal/fechamentoConfig");
const fechamentoIA_1 = require("../shared/tribunal/fechamentoIA");
const labAssistente_1 = require("../shared/labAssistente");
const labAgente_1 = require("../shared/labAgente");
const labApoio_1 = require("../shared/labApoio");
const acesso_1 = require("./acesso");
exports.laboratorioConfig = (0, https_1.onCall)({ region: helpers_1.REGION }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const [vinculoSnap, orgSnap, flagsSnap, platSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('featureFlags').get(),
        db.collection('platformConfig').doc('laboratorio').get(),
    ]);
    const vinculo = vinculoSnap.data();
    if (!vinculoSnap.exists || (0, vinculo_1.vinculoBloqueado)(vinculo))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!orgSnap.exists)
        throw new https_1.HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgSnap.data() || {};
    const plataforma = (0, laboratorio_1.mesclarPlataforma)(platSnap.data());
    const bloqueio = (0, laboratorio_1.motivoBloqueio)({
        flagLigada: ((_b = (_a = flagsSnap.data()) === null || _a === void 0 ? void 0 : _a.flags) === null || _b === void 0 ? void 0 : _b[laboratorio_1.FLAG_LABORATORIO]) === true,
        plataforma,
        orgId,
        orgSuspensa: (0, vinculo_1.orgSuspensa)(org),
    });
    const podeConfigurar = (0, permissions_1.hasOrgPermission)(vinculo, 'configure_laboratorio');
    const podeAssistente = (0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ASSISTENTE);
    const podeAcervo = (0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ACERVO);
    const atual = (0, laboratorio_1.labDoOrgao)(org);
    if (p.action === 'estado') {
        // Passos de implantação da IA (só contagens; nada de chave nem preço).
        const [cfgIA, platIA, labDoc] = await Promise.all([(0, motor_1.lerConfig)(db, orgId), (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA), db.collection('labConfig').doc(orgId).get()]);
        const aut = (_c = platIA.autorizacoes) === null || _c === void 0 ? void 0 : _c[orgId];
        const provedoresIA = new Set([...Object.keys(cfgIA.provedores), ...((aut === null || aut === void 0 ? void 0 : aut.provedores) || []).filter((id) => platIA.provedores[id])]);
        return Object.assign(Object.assign({ ia: {
                provedores: provedoresIA.size,
                modelos: Object.entries(cfgIA.catalogo).filter(([id]) => provedoresIA.has(id)).reduce((t, [, l]) => t + l.length, 0),
                orcamento: Number((_d = cfgIA.orcamento) === null || _d === void 0 ? void 0 : _d.mensal_brl) > 0 || Number(aut === null || aut === void 0 ? void 0 : aut.orcamento_brl) > 0,
                plataforma_autorizou: !!aut,
                assistente_pronto: (0, labAssistente_1.pronto)((0, labAssistente_1.configAssistente)((_e = labDoc.data()) === null || _e === void 0 ? void 0 : _e.assistente)),
            }, laboratorio: atual, disponivel: !bloqueio, motivo: bloqueio, situacao: plataforma.situacao, pode_configurar: podeConfigurar, pode_assistente: podeAssistente, pode_acervo: podeAcervo, 
            // 6.90: esta pessoa conversa com o assistente? (atribuição, regra do órgão ou bloqueio; o menu e o agente leem daqui)
            uso_assistente: atual.assistente.ativo ? await (0, acesso_1.motivoAcessoDe)(db, orgId, org, vinculo) : null, 
            // Alguém já decidiu quem usa (aba salva uma vez)? Senão, "O que falta configurar" lembra.
            acesso_definido: !!((_f = org.laboratorio) === null || _f === void 0 ? void 0 : _f.acesso), ia_ativa: (0, laboratorio_1.iaDoOrgao)(org).ativo, 
            // Aparência do Agente na tela: só com o submódulo ligado (o personagem lê daqui).
            agente: atual.ativo && atual.agente_tela.ativo ? (0, labAgente_1.agenteDe)((_g = labDoc.data()) === null || _g === void 0 ? void 0 : _g.agente_tela) : null, nome_assistente: (0, labAssistente_1.configAssistente)((_h = labDoc.data()) === null || _h === void 0 ? void 0 : _h.assistente).identidade.nome }, ((0, labApoio_1.apoioConcedido)((_j = platSnap.data()) === null || _j === void 0 ? void 0 : _j.reservadas, orgId) ? { apoio: { modulos: (0, labApoio_1.configApoio)((_k = labDoc.data()) === null || _k === void 0 ? void 0 : _k.apoio).modulos } } : {})), { termo: { versao: laboratorio_1.TERMO_VERSAO, texto: laboratorio_1.TERMO_TEXTO }, aceite: ((_l = org.laboratorio) === null || _l === void 0 ? void 0 : _l.aceite) ? {
                versao: org.laboratorio.aceite.versao,
                por: org.laboratorio.aceite.por,
                em: ((_p = (_o = (_m = org.laboratorio.aceite.em) === null || _m === void 0 ? void 0 : _m.toDate) === null || _o === void 0 ? void 0 : _o.call(_m)) === null || _p === void 0 ? void 0 : _p.toISOString()) || null,
            } : null });
    }
    // 6.90: Painel › Assistente › Quem usa e limites (acessoConfig.ts).
    if (p.action === 'acesso' || p.action === 'acesso_salvar') {
        const { acoesAcesso } = await Promise.resolve().then(() => require('./acessoConfig'));
        return await acoesAcesso({ db, orgId, uid, org, vinculo: vinculo, nome: String((vinculo === null || vinculo === void 0 ? void 0 : vinculo.user_name) || request.auth.token.name || 'Usuário') }, p);
    }
    // Sugestão por IA do fechamento do mês (Painel › Jurimetria › Fechamento do mês): quem configura a Jurimetria ou a IA.
    const tribunal = p.action === 'tribunal_ia' || p.action === 'tribunal_ia_salvar';
    if (tribunal && !['configure_jurimetria', ...laboratorio_1.PERMISSOES_IA].some((x) => (0, permissions_1.hasOrgPermission)(vinculo, x))) {
        throw new https_1.HttpsError('permission-denied', 'Só quem configura a Jurimetria ou a inteligência artificial altera a sugestão por IA do fechamento.');
    }
    // Cada parte com a sua atribuição; "Configurar o Laboratório" vale por todas.
    const pedidas = p.action === 'submodulos' ? Object.keys(p.submodulos || {}) : [];
    const pode = tribunal
        || (p.action === 'agente_salvar' && podeAssistente)
        || (p.action === 'submodulos' && pedidas.every((k) => (k === 'acervo' ? podeAcervo : podeAssistente)))
        || podeConfigurar;
    if (!pode) {
        throw new https_1.HttpsError('permission-denied', p.action === 'submodulos' && pedidas.includes('acervo')
            ? 'Só quem tem a atribuição "Configurar o acervo" liga ou desliga o acervo.'
            : 'Só quem tem a atribuição "Configurar o assistente" altera o assistente.');
    }
    const nome = String((vinculo === null || vinculo === void 0 ? void 0 : vinculo.user_name) || request.auth.token.name || 'Usuário');
    const ref = db.collection('organizations').doc(orgId);
    const auditar = (acao, detalhes) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    if (p.action === 'ligar') {
        if (bloqueio)
            throw new https_1.HttpsError('failed-precondition', bloqueio);
        if (p.aceite_versao !== laboratorio_1.TERMO_VERSAO)
            throw new https_1.HttpsError('failed-precondition', 'Leia e aceite o termo para ligar o Laboratório.');
        // O Laboratório usa a IA do órgão (docs/IA_DO_ORGAO.md): desligada de propósito, ela vem antes.
        const ia = (0, laboratorio_1.iaDoOrgao)(org);
        if (ia.explicita && !ia.ativo)
            throw new https_1.HttpsError('failed-precondition', 'Ligue antes a inteligência artificial do órgão (Painel Administrativo › Inteligência artificial).');
        await ref.update({
            'laboratorio.ativo': true,
            'laboratorio.aceite': { versao: laboratorio_1.TERMO_VERSAO, por: nome, por_uid: uid, em: firestore_1.FieldValue.serverTimestamp() },
            'laboratorio.atualizado_em': firestore_1.FieldValue.serverTimestamp(),
            'laboratorio.atualizado_por': nome,
        });
        await auditar('LABORATORIO_LIGADO', { termo_versao: laboratorio_1.TERMO_VERSAO });
        return { success: true };
    }
    if (p.action === 'desligar') {
        // Desligar vale mesmo com a plataforma bloqueando: é sempre seguro.
        await ref.update({ 'laboratorio.ativo': false, 'laboratorio.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'laboratorio.atualizado_por': nome });
        await auditar('LABORATORIO_DESLIGADO', {});
        return { success: true };
    }
    if (p.action === 'submodulos') {
        const prox = (0, laboratorio_1.aplicarSubmodulos)(atual, p.submodulos || {});
        const ligando = ['acervo', 'assistente', 'agente_tela'].some((k) => prox[k].ativo && !atual[k].ativo);
        const ia = (0, laboratorio_1.iaDoOrgao)(org);
        if (ligando && bloqueio)
            throw new https_1.HttpsError('failed-precondition', bloqueio);
        if (ligando && !ia.ativo) {
            throw new https_1.HttpsError('failed-precondition', 'Ligue antes a inteligência artificial do órgão, com o aceite do termo (Painel Administrativo › Inteligência artificial).');
        }
        // O Laboratório acompanha as partes: liga com a primeira (o termo é o mesmo da IA, já aceito) e
        // desliga com a última. Órgão antigo, cuja IA seguia o Laboratório, fica com a IA ligada de forma explícita.
        const ativo = prox.acervo.ativo || prox.assistente.ativo;
        const aceite = ((_q = org.ia) === null || _q === void 0 ? void 0 : _q.aceite) || ((_r = org.laboratorio) === null || _r === void 0 ? void 0 : _r.aceite);
        await ref.update(Object.assign(Object.assign(Object.assign({ 'laboratorio.acervo': prox.acervo, 'laboratorio.assistente': prox.assistente, 'laboratorio.agente_tela': prox.agente_tela, 'laboratorio.ativo': ativo }, (ativo && !atual.ativo && aceite ? { 'laboratorio.aceite': aceite } : {})), (!ia.explicita && ia.ativo ? Object.assign({ 'ia.ativo': true }, (aceite ? { 'ia.aceite': aceite } : {})) : {})), { 'laboratorio.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'laboratorio.atualizado_por': nome }));
        await auditar('LABORATORIO_SUBMODULOS', { acervo: prox.acervo.ativo, assistente: prox.assistente.ativo, agente_tela: prox.agente_tela.ativo });
        return { success: true, laboratorio: Object.assign(Object.assign({}, prox), { ativo }) };
    }
    if (p.action === 'agente_salvar') {
        let limpo;
        try {
            limpo = (0, labAgente_1.agenteLimpo)(p.agente);
        }
        catch (e) {
            if (e instanceof labAgente_1.InvalidoAgente)
                throw new https_1.HttpsError('invalid-argument', e.message);
            throw e;
        }
        const labRef = db.collection('labConfig').doc(orgId);
        const imagens = Object.assign({}, (0, labAgente_1.agenteDe)((_s = (await labRef.get()).data()) === null || _s === void 0 ? void 0 : _s.agente_tela).imagens);
        for (const k of limpo.tirar)
            delete imagens[k];
        if (Object.keys(limpo.novas).length) {
            const sharp = require('sharp');
            for (const [k, buf] of Object.entries(limpo.novas)) {
                let saida;
                try {
                    saida = await sharp(buf, { limitInputPixels: 4096 * 4096 }).rotate()
                        .resize(256, 256, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
                }
                catch (_y) {
                    throw new https_1.HttpsError('invalid-argument', 'Não foi possível ler a imagem. Envie outro arquivo PNG, JPEG ou WebP.');
                }
                imagens[k] = `data:image/webp;base64,${saida.toString('base64')}`;
            }
        }
        const agente = Object.assign(Object.assign({}, limpo.agente), { imagens });
        // update() de caminho inteiro: troca o mapa todo (imagens tiradas somem de fato).
        await labRef.set({}, { merge: true });
        await labRef.update({ agente_tela: Object.assign(Object.assign({}, agente), { atualizado_em: firestore_1.FieldValue.serverTimestamp(), atualizado_por: nome }) });
        await auditar('LABORATORIO_AGENTE_SALVO', { formato: agente.formato, imagens: Object.keys(imagens) });
        return { success: true, agente: (0, labAgente_1.agenteDe)(agente) };
    }
    // Automações do tribunal (docs/AUTOMACOES_TRIBUNAL.md): IA de apoio, só com a flag da plataforma.
    if (tribunal) {
        if (((_u = (_t = flagsSnap.data()) === null || _t === void 0 ? void 0 : _t.flags) === null || _u === void 0 ? void 0 : _u[fechamentoConfig_1.FLAG_AUTOMACOES_TRIBUNAL]) !== true) {
            throw new https_1.HttpsError('failed-precondition', 'As automações do tribunal estão desligadas na plataforma.');
        }
        const labRef = db.collection('labConfig').doc(orgId);
        const modelos = await (0, motor_1.modelosDoOrgao)(db, orgId);
        if (p.action === 'tribunal_ia') {
            return {
                config: (0, fechamentoIA_1.configTribunalIA)((_v = (await labRef.get()).data()) === null || _v === void 0 ? void 0 : _v.tribunal_ia),
                modelos: modelos.filter((m) => (m.capacidades || ['texto']).includes('texto')),
            };
        }
        const cfg = (0, fechamentoIA_1.configTribunalIA)(p.tribunal_ia);
        for (const e of cfg.jurimetria_fechamento.modelos) {
            if (!modelos.some((m) => m.provedor === e.provedor && m.id === e.modelo)) {
                throw new https_1.HttpsError('invalid-argument', 'Escolha modelos do catálogo do órgão (Painel Administrativo › Inteligência artificial › Modelos).');
            }
        }
        if (((_x = (_w = p.tribunal_ia) === null || _w === void 0 ? void 0 : _w.jurimetria_fechamento) === null || _x === void 0 ? void 0 : _x.ativo) === true && !cfg.jurimetria_fechamento.ativo) {
            throw new https_1.HttpsError('invalid-argument', 'Para ligar a sugestão por IA, escolha ao menos um modelo.');
        }
        await labRef.set({ tribunal_ia: Object.assign(Object.assign({}, cfg), { atualizado_em: firestore_1.FieldValue.serverTimestamp(), atualizado_por: nome }) }, { merge: true });
        await auditar('LABORATORIO_TRIBUNAL_IA', { jurimetria_fechamento: cfg.jurimetria_fechamento });
        return { success: true, config: cfg };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=config.js.map