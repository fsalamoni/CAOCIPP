import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

/**
 * 6.68: tarefa na barra "IA" (labTarefas) para as ações de IA que não são a fila do acervo: turno do assistente,
 * análise preliminar (apoio à decisão) e rodada de avaliação. Mesmos campos da tarefa de análise, para a barra
 * calcular o andamento do mesmo jeito; `etapa` diz o que está sendo feito agora e `abre` de onde a pessoa acompanha.
 * Nunca derruba a ação: se a gravação falhar, só registra no console.
 */
export interface TarefaAcao {
    organization_id: string; uid: string; por: string;
    tipo: 'assistente' | 'apoio' | 'avaliacao';
    nome: string; total: number; feitos: number; etapa?: string;
    abre?: { tipo: 'conversa'; id: string } | { tipo: 'avaliacao' } | { tipo: 'registro'; modulo: string };
    /** Fim da ação: 'ok' fecha tudo como feito; 'erro' e 'parada' fecham o que faltava como erro ou cancelado. */
    fim?: 'ok' | 'erro' | 'parada'; motivo?: string;
    /** Primeira gravação: põe a tarefa na barra (data do pedido e `oculta: false`). */
    nova?: boolean;
}

export async function tarefaDaAcao(db: admin.firestore.Firestore, id: string, t: TarefaAcao): Promise<void> {
    if (!t.uid || !t.organization_id) return;
    const total = Math.max(1, Math.round(t.total) || 1);
    const feitos = t.fim === 'ok' ? total : Math.max(0, Math.min(total - (t.fim ? 0 : 1), Math.round(t.feitos) || 0));
    const agora = FieldValue.serverTimestamp();
    const dados = {
        organization_id: t.organization_id, uid: t.uid, por: t.por, tipo: t.tipo, nome: t.nome.replace(/\s+/g, ' ').trim().slice(0, 120),
        total, feitos, erros: t.fim === 'erro' ? total - feitos : 0, cancelados: t.fim === 'parada' ? total - feitos : 0,
        cancelada_em: t.fim === 'parada' ? agora : FieldValue.delete(),
        etapa: t.fim ? FieldValue.delete() : String(t.etapa || '').slice(0, 120),
        ultimo_erro: t.fim && t.fim !== 'ok' && t.motivo ? t.motivo.slice(0, 300) : FieldValue.delete(),
        ...(t.abre ? { abre: t.abre } : {}), lote: false, atualizado_em: agora,
    };
    const ref = db.collection('labTarefas').doc(id);
    try {
        await ref.set(t.nova ? { ...dados, oculta: false, criado_em: agora } : dados, { merge: true });
    } catch (e) { console.error('laboratorio: tarefa da ação', id, e); }
}
