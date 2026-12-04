"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tarefaDaAcao = tarefaDaAcao;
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
//# sourceMappingURL=tarefasAcao.js.map