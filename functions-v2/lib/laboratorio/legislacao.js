"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.legislacao = void 0;
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const vinculo_1 = require("../shared/vinculo");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const context_1 = require("../secretaria/context");
/**
 * Tela "Legislação" (docs/LEGISLACAO.md): busca e leitura no acervo de legislação
 * da plataforma (serviço sigo-legislacao). Acervo público, sem dado de órgão;
 * só quem é membro ativo de algum órgão usa (o serviço não é aberto à internet).
 * `{ disponivel: false }` enquanto o serviço não existir.
 */
exports.legislacao = (0, https_1.onCall)({ region: context_1.REGION, memory: '256MiB', timeoutSeconds: 30 }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const vinculos = await admin.firestore().collection('userOrganizations').where('user_id', '==', request.auth.uid).limit(20).get();
    if (!vinculos.docs.some((d) => !(0, vinculo_1.vinculoBloqueado)(d.data())))
        throw new https_1.HttpsError('permission-denied', 'A legislação é para membros de um órgão.');
    if (!(await (0, servicosDocumento_1.urlDoServico)('legislacao')))
        return { disponivel: false };
    const { acao, consulta, uf, caminho, artigo } = request.data || {};
    try {
        if (acao === 'buscar') {
            const q = String(consulta || '').trim().slice(0, 300);
            if (!q)
                throw new https_1.HttpsError('invalid-argument', 'Digite a lei, o artigo ou as palavras.');
            const r = await (0, servicosDocumento_1.chamarLegislacao)('/buscar', Object.assign({ consulta: q, limite: 20 }, (/^[A-Za-z]{2}$/.test(String(uf || '')) ? { uf: String(uf).toUpperCase() } : {})));
            return Object.assign({ disponivel: true }, (r || { resultados: [] }));
        }
        if (acao === 'ler') {
            const c = String(caminho || '').slice(0, 300);
            if (!c)
                throw new https_1.HttpsError('invalid-argument', 'Norma não informada.');
            const r = await (0, servicosDocumento_1.chamarLegislacao)('/ler', Object.assign({ caminho: c }, (artigo ? { artigo: String(artigo).slice(0, 20) } : {})));
            if (!r)
                throw new https_1.HttpsError('not-found', 'Essa norma não está no acervo.');
            return Object.assign({ disponivel: true }, r);
        }
        if (acao === 'info')
            return { disponivel: true };
        throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
    }
    catch (e) {
        if (e instanceof https_1.HttpsError)
            throw e;
        console.warn('[legislacao] serviço falhou', e === null || e === void 0 ? void 0 : e.message);
        throw new https_1.HttpsError('unavailable', 'A legislação não respondeu agora. Tente de novo em instantes.');
    }
});
//# sourceMappingURL=legislacao.js.map