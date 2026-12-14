import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';

/**
 * 6.68: tarefa na barra "IA" (labTarefas) para as ações de IA que não são a fila do acervo: turno do assistente,
 * análise preliminar (apoio à decisão) e rodada de avaliação. Mesmos campos da tarefa de análise, para a barra
 * calcular o andamento do mesmo jeito; `etapa` diz o que está sendo feito agora e `abre` de onde a pessoa acompanha.
 * Nunca derruba a ação: se a gravação falhar, só registra no console.
 */
export interface TarefaAcao {
    organization_id: string; uid: string; por: string;
    tipo: 'assistente' | 'apoio' | 'avaliacao' | 'otimizacao' | 'ia';
    nome: string; total: number; feitos: number; etapa?: string;
    abre?: { tipo: 'conversa'; id: string } | { tipo: 'avaliacao' } | { tipo: 'registro'; modulo: string; id?: string; analise?: string } | { tipo: 'config'; aba: string } | { tipo: 'acervo' } | { tipo: 'secao'; secao: string };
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

/**
 * 6.81: ação de IA de uma chamada só (gerar instruções, compilar página da wiki, propor regras, guia de estilo, lições,
 * sugestão do otimizador). Abre a tarefa na barra, roda e fecha como feita ou com o erro. Uma tarefa por pessoa e por
 * tipo de ação (`chave`): a nova substitui a anterior, para a barra não encher.
 */
export async function comTarefa<T>(db: admin.firestore.Firestore, chave: string, t: Pick<TarefaAcao, 'organization_id' | 'uid' | 'por' | 'nome' | 'abre'> & { etapa?: string }, fn: () => Promise<T>): Promise<T> {
    const id = `ia_${t.uid}_${chave}`.slice(0, 120);
    const base: TarefaAcao = { organization_id: t.organization_id, uid: t.uid, por: t.por, tipo: 'ia', nome: t.nome, total: 1, feitos: 0, abre: t.abre };
    await tarefaDaAcao(db, id, { ...base, etapa: t.etapa || 'A IA está escrevendo', nova: true });
    try {
        const r = await fn();
        await tarefaDaAcao(db, id, { ...base, fim: 'ok' });
        return r;
    } catch (e) {
        const publico = e instanceof Error && ['ErroIA', 'Recusa', 'RecusaResidencia'].includes(e.constructor.name);
        await tarefaDaAcao(db, id, { ...base, fim: 'erro', motivo: publico ? (e as Error).message : 'Erro inesperado. Tente de novo.' });
        throw e;
    }
}
