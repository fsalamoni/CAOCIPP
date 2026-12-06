"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.revisarTexto = exports.MAX_REVISAO = void 0;
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const vinculo_1 = require("../shared/vinculo");
const context_1 = require("./context");
const servicosDocumento_1 = require("../shared/servicosDocumento");
exports.MAX_REVISAO = 40000;
/**
 * Revisão de ortografia e gramática do texto do editor, pelo LanguageTool do
 * próprio projeto (docs/SERVICOS_DOCUMENTOS.md): o texto não sai para
 * terceiros e não é guardado. `{ disponivel: false }` enquanto o serviço não
 * existir; a tela esconde o botão.
 */
exports.revisarTexto = (0, https_1.onCall)({ region: context_1.REGION, memory: '256MiB', timeoutSeconds: 90 }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const { organizationId, texto, consultar } = request.data || {};
    if (!organizationId || typeof organizationId !== 'string')
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const vinculo = await admin.firestore().collection('userOrganizations').doc(`${request.auth.uid}_${organizationId}`).get();
    if (!vinculo.exists || (0, vinculo_1.vinculoBloqueado)(vinculo.data()))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    const disponivel = !!(await (0, servicosDocumento_1.urlDoServico)('languagetool'));
    if (consultar || !disponivel)
        return { disponivel };
    if (typeof texto !== 'string' || !texto.trim())
        return { disponivel, apontamentos: [] };
    if (texto.length > exports.MAX_REVISAO)
        throw new https_1.HttpsError('invalid-argument', `O texto passa de ${exports.MAX_REVISAO.toLocaleString('pt-BR')} caracteres; revise por partes.`);
    try {
        return { disponivel, apontamentos: await (0, servicosDocumento_1.revisarComLanguageTool)(texto) };
    }
    catch (e) {
        console.warn('[revisarTexto] serviço falhou', e);
        throw new https_1.HttpsError('unavailable', 'A revisão não respondeu agora. Tente de novo em instantes.');
    }
});
//# sourceMappingURL=revisarTexto.js.map