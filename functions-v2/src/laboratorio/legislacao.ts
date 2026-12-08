import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { vinculoBloqueado } from '../shared/vinculo';
import { chamarLegislacao, urlDoServico } from '../shared/servicosDocumento';
import { REGION } from '../secretaria/context';

/**
 * Tela "Legislação" (docs/LEGISLACAO.md): busca e leitura no acervo de legislação
 * da plataforma (serviço sigo-legislacao). Acervo público, sem dado de órgão;
 * só quem é membro ativo de algum órgão usa (o serviço não é aberto à internet).
 * `{ disponivel: false }` enquanto o serviço não existir.
 */
export const legislacao = onCall<{ acao?: string; consulta?: string; uf?: string; caminho?: string; artigo?: string }>(
    { region: REGION, memory: '256MiB', timeoutSeconds: 30 },
    async (request) => {
        if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
        const vinculos = await admin.firestore().collection('userOrganizations').where('user_id', '==', request.auth.uid).limit(20).get();
        if (!vinculos.docs.some((d) => !vinculoBloqueado(d.data()))) throw new HttpsError('permission-denied', 'A legislação é para membros de um órgão.');
        if (!(await urlDoServico('legislacao'))) return { disponivel: false };
        const { acao, consulta, uf, caminho, artigo } = request.data || {};
        try {
            if (acao === 'buscar') {
                const q = String(consulta || '').trim().slice(0, 300);
                if (!q) throw new HttpsError('invalid-argument', 'Digite a lei, o artigo ou as palavras.');
                const r = await chamarLegislacao('/buscar', { consulta: q, limite: 20, ...(/^[A-Za-z]{2}$/.test(String(uf || '')) ? { uf: String(uf).toUpperCase() } : {}) });
                return { disponivel: true, ...(r || { resultados: [] }) };
            }
            if (acao === 'ler') {
                const c = String(caminho || '').slice(0, 300);
                if (!c) throw new HttpsError('invalid-argument', 'Norma não informada.');
                const r = await chamarLegislacao('/ler', { caminho: c, ...(artigo ? { artigo: String(artigo).slice(0, 20) } : {}) });
                if (!r) throw new HttpsError('not-found', 'Essa norma não está no acervo.');
                return { disponivel: true, ...r };
            }
            if (acao === 'info') return { disponivel: true };
            throw new HttpsError('invalid-argument', 'Ação desconhecida.');
        } catch (e) {
            if (e instanceof HttpsError) throw e;
            console.warn('[legislacao] serviço falhou', (e as Error)?.message);
            throw new HttpsError('unavailable', 'A legislação não respondeu agora. Tente de novo em instantes.');
        }
    },
);
