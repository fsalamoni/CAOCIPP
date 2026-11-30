"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.numeroDe = exports.faseDe = exports.UM = exports.TIPO_AVISO = void 0;
exports.aprovadores = aprovadores;
exports.avisar = avisar;
exports.avisarSeEntrouEmAprovacao = avisarSeEntrouEmAprovacao;
const firestore_1 = require("firebase-admin/firestore");
const status_1 = require("../shared/status");
const vinculo_1 = require("../shared/vinculo");
const permissions_1 = require("../shared/permissions");
const secretaria_1 = require("../shared/secretaria");
const registroDocumentos_1 = require("../shared/registroDocumentos");
/**
 * Avisos (sino) dos documentos de Consultas, Expedientes e Parcerias:
 * - a quem aprova, quando o registro entra numa fase de aprovação com minuta;
 * - a quem inseriu a minuta, quando ela é devolvida ou aprovada.
 * Tipo `documento_registro`; quem desligou em notificationPreferences.documentos
 * não recebe. Nunca falha o ato que o chamou.
 */
exports.TIPO_AVISO = 'documento_registro';
const ENTIDADE = { processes: 'process', expedientes: 'expediente', parcerias: 'parceria' };
exports.UM = { processes: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria' };
const faseDe = (m, d) => (m === 'parcerias' ? (0, status_1.calculateParceriaStatus)(d) : (0, status_1.calculateStatus)(d));
exports.faseDe = faseDe;
/** Quem aprova pela regra do módulo. Quem configura o módulo só entra se a regra não apontar ninguém. */
async function aprovadores(db, orgId, m, cfg, alvo) {
    const [mems, uns] = await Promise.all([
        db.collection('userOrganizations').where('organization_id', '==', orgId).get(),
        db.collection('secUnidades').where('organization_id', '==', orgId).get(),
    ]);
    const unidades = uns.docs.map((d) => d.data()).filter((u) => u.ativa !== false && !u.excluida).map((u) => ({ lotacoes: (0, secretaria_1.lotacoesDe)(u), decide: (0, secretaria_1.unidadeDecide)(u) }));
    const ativos = mems.docs.map((d) => d.data()).filter((x) => !(0, vinculo_1.vinculoBloqueado)(x));
    const pelaRegra = ativos.filter((x) => (0, registroDocumentos_1.podeAprovar)(cfg, { uid: String(x.user_id), admin: false, funcao: String(x.function || ''), responsavel: alvo.responsible_user_id || null, unidades }));
    const lista = pelaRegra.length ? pelaRegra : ativos.filter((x) => (0, permissions_1.hasOrgPermission)(x, registroDocumentos_1.PERMISSAO_MODULO[m]));
    return lista.map((x) => String(x.user_id));
}
async function avisar(db, orgId, m, regId, uids, titulo, mensagem, autorUid) {
    try {
        const lista = [...new Set(uids)].filter((u) => u && u !== autorUid);
        if (!lista.length)
            return;
        const prefs = await db.getAll(...lista.map((u) => db.collection('userPreferences').doc(u)));
        const batch = db.batch();
        let n = 0;
        lista.forEach((u, i) => {
            var _a, _b;
            if (((_b = (_a = prefs[i].data()) === null || _a === void 0 ? void 0 : _a.notificationPreferences) === null || _b === void 0 ? void 0 : _b.documentos) === false)
                return;
            n++;
            batch.set(db.collection('notifications').doc(), {
                user_id: u, type: exports.TIPO_AVISO, title: titulo, message: mensagem.slice(0, 300),
                organization_id: orgId, entity_type: ENTIDADE[m], entity_id: regId, read: false, created_at: firestore_1.FieldValue.serverTimestamp(),
            });
        });
        if (n)
            await batch.commit();
    }
    catch (e) {
        console.error('[documentos] aviso não enviado', regId, e);
    }
}
const numeroDe = (d) => String(d.process_number || d.expediente_number || d.partnership_number || '').slice(0, 80);
exports.numeroDe = numeroDe;
/**
 * Depois de salvar um registro (ou aditivo): se ele entrou numa fase de
 * aprovação e tem minuta por aprovar, avisa quem aprova. Chamado pelas
 * funções de edição; nunca falha.
 */
async function avisarSeEntrouEmAprovacao(db, orgId, m, regId, antes, depois, autorUid, aditivo = false) {
    var _a;
    try {
        const resumo = depois.documentos_resumo;
        if (!(resumo === null || resumo === void 0 ? void 0 : resumo.minutas))
            return;
        const cfg = (0, registroDocumentos_1.sanitizeConfig)(m, (((_a = (await db.collection('organizations').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.documentosRegistros) || {})[m]);
        if (!cfg.enabled)
            return;
        const fase = (0, exports.faseDe)(m, depois);
        if (!cfg.fases_aprovacao.includes(fase) || cfg.fases_aprovacao.includes((0, exports.faseDe)(m, antes)))
            return;
        const quem = await aprovadores(db, orgId, m, cfg, depois);
        const num = (0, exports.numeroDe)(depois);
        await avisar(db, orgId, m, regId, quem, `Minuta para aprovar${aditivo ? ' no aditivo' : ''}: ${exports.UM[m]}${num ? ` ${num}` : ''}`, `Entrou em "${fase}" com ${resumo.minutas} minuta(s) por aprovar. Abra o registro, aba Documentos.`, autorUid);
    }
    catch (e) {
        console.error('[documentos] aviso de aprovação', regId, e);
    }
}
//# sourceMappingURL=avisosDocumentos.js.map