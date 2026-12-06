import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { vinculoBloqueado } from '../shared/vinculo';
import { REGION } from './context';
import { revisarComLanguageTool, urlDoServico } from '../shared/servicosDocumento';

export const MAX_REVISAO = 40_000;

/**
 * Revisão de ortografia e gramática do texto do editor, pelo LanguageTool do
 * próprio projeto (docs/SERVICOS_DOCUMENTOS.md): o texto não sai para
 * terceiros e não é guardado. `{ disponivel: false }` enquanto o serviço não
 * existir; a tela esconde o botão.
 */
export const revisarTexto = onCall<{ organizationId?: string; texto?: string; consultar?: boolean }>(
    { region: REGION, memory: '256MiB', timeoutSeconds: 90 },
    async (request) => {
        if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
        const { organizationId, texto, consultar } = request.data || {};
        if (!organizationId || typeof organizationId !== 'string') throw new HttpsError('invalid-argument', 'Órgão não informado.');
        const vinculo = await admin.firestore().collection('userOrganizations').doc(`${request.auth.uid}_${organizationId}`).get();
        if (!vinculo.exists || vinculoBloqueado(vinculo.data())) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
        const disponivel = !!(await urlDoServico('languagetool'));
        if (consultar || !disponivel) return { disponivel };
        if (typeof texto !== 'string' || !texto.trim()) return { disponivel, apontamentos: [] };
        if (texto.length > MAX_REVISAO) throw new HttpsError('invalid-argument', `O texto passa de ${MAX_REVISAO.toLocaleString('pt-BR')} caracteres; revise por partes.`);
        try {
            return { disponivel, apontamentos: await revisarComLanguageTool(texto) };
        } catch (e) {
            console.warn('[revisarTexto] serviço falhou', e);
            throw new HttpsError('unavailable', 'A revisão não respondeu agora. Tente de novo em instantes.');
        }
    },
);
