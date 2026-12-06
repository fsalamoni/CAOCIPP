import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { calculateParceriaStatus, calculateStatus } from '../shared/status';
import { vinculoBloqueado } from '../shared/vinculo';
import { hasOrgPermission } from '../shared/permissions';
import { lotacoesDe, unidadeDecide } from '../shared/secretaria';
import { PERMISSAO_MODULO, podeAprovar, sanitizeConfig } from '../shared/registroDocumentos';
import type { ConfigDocumentos, Modulo } from '../shared/registroDocumentos';

/**
 * Avisos (sino) dos documentos de Consultas, Expedientes e Parcerias:
 * - a quem aprova, quando o registro entra numa fase de aprovação com minuta;
 * - a quem inseriu a minuta, quando ela é devolvida ou aprovada.
 * Tipo `documento_registro`; quem desligou em notificationPreferences.documentos
 * não recebe. Nunca falha o ato que o chamou.
 */

export const TIPO_AVISO = 'documento_registro';
const ENTIDADE: Record<Modulo, string> = { processes: 'process', expedientes: 'expediente', parcerias: 'parceria' };
export const UM: Record<Modulo, string> = { processes: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria' };

export const faseDe = (m: Modulo, d: Record<string, unknown>) => (m === 'parcerias' ? calculateParceriaStatus(d as never) : calculateStatus(d as never));

/** Quem aprova pela regra do módulo. Quem configura o módulo só entra se a regra não apontar ninguém. */
export async function aprovadores(db: admin.firestore.Firestore, orgId: string, m: Modulo, cfg: ConfigDocumentos, alvo: Record<string, unknown>): Promise<string[]> {
    const [mems, uns] = await Promise.all([
        db.collection('userOrganizations').where('organization_id', '==', orgId).get(),
        db.collection('secUnidades').where('organization_id', '==', orgId).get(),
    ]);
    const unidades = uns.docs.map((d) => d.data()).filter((u) => u.ativa !== false && !u.excluida).map((u) => ({ lotacoes: lotacoesDe(u), decide: unidadeDecide(u) }));
    const ativos = mems.docs.map((d) => d.data()).filter((x) => !vinculoBloqueado(x));
    const pelaRegra = ativos.filter((x) => podeAprovar(cfg, { uid: String(x.user_id), admin: false, funcao: String(x.function || ''), responsavel: (alvo.responsible_user_id as string) || null, unidades }));
    const lista = pelaRegra.length ? pelaRegra : ativos.filter((x) => hasOrgPermission(x as never, PERMISSAO_MODULO[m]));
    return lista.map((x) => String(x.user_id));
}

export async function avisar(
    db: admin.firestore.Firestore, orgId: string, m: Modulo, regId: string, uids: string[], titulo: string, mensagem: string, autorUid?: string,
): Promise<void> {
    try {
        const lista = [...new Set(uids)].filter((u) => u && u !== autorUid);
        if (!lista.length) return;
        const prefs = await db.getAll(...lista.map((u) => db.collection('userPreferences').doc(u)));
        const batch = db.batch();
        let n = 0;
        lista.forEach((u, i) => {
            if (prefs[i].data()?.notificationPreferences?.documentos === false) return;
            n++;
            batch.set(db.collection('notifications').doc(), {
                user_id: u, type: TIPO_AVISO, title: titulo, message: mensagem.slice(0, 300),
                organization_id: orgId, entity_type: ENTIDADE[m], entity_id: regId, read: false, created_at: FieldValue.serverTimestamp(),
            });
        });
        if (n) await batch.commit();
    } catch (e) { console.error('[documentos] aviso não enviado', regId, e); }
}

export const numeroDe = (d: Record<string, unknown>) => String(d.process_number || d.expediente_number || d.partnership_number || '').slice(0, 80);

/**
 * Depois de salvar um registro (ou aditivo): se ele entrou numa fase de
 * aprovação e tem minuta por aprovar, avisa quem aprova. Chamado pelas
 * funções de edição; nunca falha.
 */
export async function avisarSeEntrouEmAprovacao(
    db: admin.firestore.Firestore, orgId: string, m: Modulo, regId: string,
    antes: Record<string, unknown>, depois: Record<string, unknown>, autorUid?: string, aditivo = false,
): Promise<void> {
    try {
        const resumo = depois.documentos_resumo as { minutas?: number } | undefined;
        if (!resumo?.minutas) return;
        const cfg = sanitizeConfig(m, ((await db.collection('organizations').doc(orgId).get()).data()?.documentosRegistros || {})[m]);
        if (!cfg.enabled) return;
        const fase = faseDe(m, depois);
        if (!cfg.fases_aprovacao.includes(fase) || cfg.fases_aprovacao.includes(faseDe(m, antes))) return;
        const quem = await aprovadores(db, orgId, m, cfg, depois);
        const num = numeroDe(depois);
        await avisar(db, orgId, m, regId, quem, `Minuta para aprovar${aditivo ? ' no aditivo' : ''}: ${UM[m]}${num ? ` ${num}` : ''}`,
            `Entrou em "${fase}" com ${resumo.minutas} minuta(s) por aprovar. Abra o registro, aba Documentos.`, autorUid);
    } catch (e) { console.error('[documentos] aviso de aprovação', regId, e); }
}
