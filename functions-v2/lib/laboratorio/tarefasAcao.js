"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tarefaDaAcao = tarefaDaAcao;
exports.comTarefa = comTarefa;
const firestore_1 = require("firebase-admin/firestore");
async function tarefaDaAcao(db, id, t) {
    if (!t.uid || !t.organization_id)
        return;
    const total = Math.max(1, Math.round(t.total) || 1);
    const feitos = t.fim === 'ok' ? total : Math.max(0, Math.min(total - (t.fim ? 0 : 1), Math.round(t.feitos) || 0));
    const agora = firestore_1.FieldValue.serverTimestamp();
    const dados = Object.assign(Object.assign({ organization_id: t.organization_id, uid: t.uid, por: t.por, tipo: t.tipo, nome: t.nome.replace(/\s+/g, ' ').trim().slice(0, 120), total, feitos, erros: t.fim === 'erro' ? total - feitos : 0, cancelados: t.fim === 'parada' ? total - feitos : 0, cancelada_em: t.fim === 'parada' ? agora : firestore_1.FieldValue.delete(), etapa: t.fim ? firestore_1.FieldValue.delete() : String(t.etapa || '').slice(0, 120), ultimo_erro: t.fim && t.fim !== 'ok' && t.motivo ? t.motivo.slice(0, 300) : firestore_1.FieldValue.delete() }, (t.abre ? { abre: t.abre } : {})), { lote: false, atualizado_em: agora });
    const ref = db.collection('labTarefas').doc(id);
    try {
        await ref.set(t.nova ? Object.assign(Object.assign({}, dados), { oculta: false, criado_em: agora }) : dados, { merge: true });
    }
    catch (e) {
        console.error('laboratorio: tarefa da ação', id, e);
    }
}
/**
 * 6.81: ação de IA de uma chamada só (gerar instruções, compilar página da wiki, propor regras, guia de estilo, lições,
 * sugestão do otimizador). Abre a tarefa na barra, roda e fecha como feita ou com o erro. Uma tarefa por pessoa e por
 * tipo de ação (`chave`): a nova substitui a anterior, para a barra não encher.
 */
async function comTarefa(db, chave, t, fn) {
    const id = `ia_${t.uid}_${chave}`.slice(0, 120);
    const base = { organization_id: t.organization_id, uid: t.uid, por: t.por, tipo: 'ia', nome: t.nome, total: 1, feitos: 0, abre: t.abre };
    await tarefaDaAcao(db, id, Object.assign(Object.assign({}, base), { etapa: t.etapa || 'A IA está escrevendo', nova: true }));
    try {
        const r = await fn();
        await tarefaDaAcao(db, id, Object.assign(Object.assign({}, base), { fim: 'ok' }));
        return r;
    }
    catch (e) {
        const publico = e instanceof Error && ['ErroIA', 'Recusa', 'RecusaResidencia'].includes(e.constructor.name);
        await tarefaDaAcao(db, id, Object.assign(Object.assign({}, base), { fim: 'erro', motivo: publico ? e.message : 'Erro inesperado. Tente de novo.' }));
        throw e;
    }
}
//# sourceMappingURL=tarefasAcao.js.map