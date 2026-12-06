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
const labAssistente_1 = require("../shared/labAssistente");
const labAgente_1 = require("../shared/labAgente");
const labApoio_1 = require("../shared/labApoio");
exports.laboratorioConfig = (0, https_1.onCall)({ region: helpers_1.REGION }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p;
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
            }, laboratorio: atual, disponivel: !bloqueio, motivo: bloqueio, situacao: plataforma.situacao, pode_configurar: podeConfigurar, 
            // Aparência do Agente na tela: só com o submódulo ligado (o personagem lê daqui).
            agente: atual.ativo && atual.agente_tela.ativo ? (0, labAgente_1.agenteDe)((_f = labDoc.data()) === null || _f === void 0 ? void 0 : _f.agente_tela) : null, nome_assistente: (0, labAssistente_1.configAssistente)((_g = labDoc.data()) === null || _g === void 0 ? void 0 : _g.assistente).identidade.nome }, ((0, labApoio_1.apoioConcedido)((_h = platSnap.data()) === null || _h === void 0 ? void 0 : _h.reservadas, orgId) ? { apoio: { modulos: (0, labApoio_1.configApoio)((_j = labDoc.data()) === null || _j === void 0 ? void 0 : _j.apoio).modulos } } : {})), { termo: { versao: laboratorio_1.TERMO_VERSAO, texto: laboratorio_1.TERMO_TEXTO }, aceite: ((_k = org.laboratorio) === null || _k === void 0 ? void 0 : _k.aceite) ? {
                versao: org.laboratorio.aceite.versao,
                por: org.laboratorio.aceite.por,
                em: ((_o = (_m = (_l = org.laboratorio.aceite.em) === null || _l === void 0 ? void 0 : _l.toDate) === null || _m === void 0 ? void 0 : _m.call(_l)) === null || _o === void 0 ? void 0 : _o.toISOString()) || null,
            } : null });
    }
    if (!podeConfigurar)
        throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera o módulo.');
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
        if (ligando && (bloqueio || !atual.ativo))
            throw new https_1.HttpsError('failed-precondition', bloqueio || 'Ligue o Laboratório antes dos submódulos.');
        await ref.update({
            'laboratorio.acervo': prox.acervo,
            'laboratorio.assistente': prox.assistente,
            'laboratorio.agente_tela': prox.agente_tela,
            'laboratorio.atualizado_em': firestore_1.FieldValue.serverTimestamp(),
            'laboratorio.atualizado_por': nome,
        });
        await auditar('LABORATORIO_SUBMODULOS', { acervo: prox.acervo.ativo, assistente: prox.assistente.ativo, agente_tela: prox.agente_tela.ativo });
        return { success: true, laboratorio: prox };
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
        const imagens = Object.assign({}, (0, labAgente_1.agenteDe)((_p = (await labRef.get()).data()) === null || _p === void 0 ? void 0 : _p.agente_tela).imagens);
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
                catch (_q) {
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
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=config.js.map