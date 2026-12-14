/**
 * Modelo .docx do despacho de devolução do órgão (Storage, fechado ao navegador) e a geração do despacho de uma
 * triagem. Usado pela análise preliminar (gerar, baixar) e pelos Documentos do registro (levar ao editor).
 */
import * as admin from '../shared/admin';
import * as T from '../shared/labApoioTriagem';
import { modeloPadraoDocx, preencherDocx } from './devolucaoDocx';

type Dados = Record<string, any>;

export const caminhoModeloDevolucao = (orgId: string) => `laboratorio/${orgId}/modelo-devolucao.docx`;

/** O modelo do órgão (enviado no Painel) ou o padrão do SIGO. */
export async function modeloDevolucaoDoOrgao(orgId: string, labDoc: Dados): Promise<{ buf: Buffer; proprio: boolean }> {
    if (labDoc?.modelo_devolucao_docx) {
        try {
            const [buf] = await admin.storage().bucket().file(caminhoModeloDevolucao(orgId)).download();
            return { buf, proprio: true };
        } catch (e) { console.error('[devolucao] modelo do órgão não lido; vai o padrão', orgId, e); }
    }
    return { buf: modeloPadraoDocx(), proprio: false };
}

/** Despacho de uma triagem pronta: enquadramento (ou o que o relatório diz), dados do registro e a assinatura do órgão. */
export async function despachoDaTriagem(analise: admin.firestore.DocumentSnapshot, reg: Dados, cfgTriagem: T.ConfigTriagem, orgNome: string, orgId: string, labDoc: Dados) {
    const saidas = analise.ref.collection('saidas');
    const enq = ((await saidas.doc('enquadramento').get()).data()?.enquadramento as T.Enquadramento | null)
        || T.enquadramentoDoRelatorio(String((await saidas.doc('triagem').get()).data()?.relatorio || ''));
    const valores = T.valoresDevolucao({ ...enq, quesitos: enq.quesitos || [] }, reg, cfgTriagem, orgNome);
    const { buf } = await modeloDevolucaoDoOrgao(orgId, labDoc);
    return preencherDocx(buf, valores);
}
