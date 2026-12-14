"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.caminhoModeloDevolucao = void 0;
exports.modeloDevolucaoDoOrgao = modeloDevolucaoDoOrgao;
exports.despachoDaTriagem = despachoDaTriagem;
/**
 * Modelo .docx do despacho de devolução do órgão (Storage, fechado ao navegador) e a geração do despacho de uma
 * triagem. Usado pela análise preliminar (gerar, baixar) e pelos Documentos do registro (levar ao editor).
 */
const admin = require("../shared/admin");
const T = require("../shared/labApoioTriagem");
const devolucaoDocx_1 = require("./devolucaoDocx");
const caminhoModeloDevolucao = (orgId) => `laboratorio/${orgId}/modelo-devolucao.docx`;
exports.caminhoModeloDevolucao = caminhoModeloDevolucao;
/** O modelo do órgão (enviado no Painel) ou o padrão do SIGO. */
async function modeloDevolucaoDoOrgao(orgId, labDoc) {
    if (labDoc === null || labDoc === void 0 ? void 0 : labDoc.modelo_devolucao_docx) {
        try {
            const [buf] = await admin.storage().bucket().file((0, exports.caminhoModeloDevolucao)(orgId)).download();
            return { buf, proprio: true };
        }
        catch (e) {
            console.error('[devolucao] modelo do órgão não lido; vai o padrão', orgId, e);
        }
    }
    return { buf: (0, devolucaoDocx_1.modeloPadraoDocx)(), proprio: false };
}
/** Despacho de uma triagem pronta: enquadramento (ou o que o relatório diz), dados do registro e a assinatura do órgão. */
async function despachoDaTriagem(analise, reg, cfgTriagem, orgNome, orgId, labDoc) {
    var _a, _b;
    const saidas = analise.ref.collection('saidas');
    const enq = ((_a = (await saidas.doc('enquadramento').get()).data()) === null || _a === void 0 ? void 0 : _a.enquadramento)
        || T.enquadramentoDoRelatorio(String(((_b = (await saidas.doc('triagem').get()).data()) === null || _b === void 0 ? void 0 : _b.relatorio) || ''));
    const valores = T.valoresDevolucao(Object.assign(Object.assign({}, enq), { quesitos: enq.quesitos || [] }), reg, cfgTriagem, orgNome);
    const { buf } = await modeloDevolucaoDoOrgao(orgId, labDoc);
    return (0, devolucaoDocx_1.preencherDocx)(buf, valores);
}
//# sourceMappingURL=devolucaoOrgao.js.map