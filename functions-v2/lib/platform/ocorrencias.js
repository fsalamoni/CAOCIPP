"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformOcorrencias = exports.ACOES_AUDITADAS = exports.idDaChave = exports.maior = exports.CONJUNTO_MEDIAS = exports.ACUMULO = exports.REAVISO_MIN = exports.NIVEL = void 0;
exports.janelaAtual = janelaAtual;
exports.gravidadeEfetiva = gravidadeEfetiva;
exports.deveAvisar = deveAvisar;
exports.registrarOcorrencia = registrarOcorrencia;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const email_1 = require("../shared/email");
const helpers_1 = require("./helpers");
exports.NIVEL = { baixa: 0, media: 1, alta: 2, critica: 3 };
const POR_NIVEL = ['baixa', 'media', 'alta', 'critica'];
/** Minutos entre um aviso e o reaviso da mesma ocorrência (só as que avisam). */
exports.REAVISO_MIN = { critica: 60, alta: 24 * 60 };
/** Repetições numa janela de 1 h que sobem a gravidade um degrau. */
exports.ACUMULO = { janelaMin: 60, media: 10, alta: 5 };
/** Médias abertas sem aviso que, juntas, geram um aviso único. */
exports.CONJUNTO_MEDIAS = 5;
const COLECAO = 'platformOcorrencias';
const JANELA_MAX = 50;
/** Tempos (ms) dentro da janela de acúmulo, incluindo o agora. Pura. */
function janelaAtual(antes, agora) {
    const desde = agora - exports.ACUMULO.janelaMin * 60000;
    return [...(antes || []).filter((t) => t >= desde), agora].slice(-JANELA_MAX);
}
/** Gravidade depois do acúmulo na janela de 1 h. Pura. */
function gravidadeEfetiva(base, repeticoesNaJanela) {
    if (base === 'media' && repeticoesNaJanela >= exports.ACUMULO.media)
        return 'alta';
    if (base === 'alta' && repeticoesNaJanela >= exports.ACUMULO.alta)
        return 'critica';
    return base;
}
const maior = (a, b) => POR_NIVEL[Math.max(exports.NIVEL[a], exports.NIVEL[b])];
exports.maior = maior;
/** Esta ocorrência pede aviso agora? Pura. */
function deveAvisar(g, ultimo, agora) {
    const reaviso = exports.REAVISO_MIN[g];
    if (reaviso === undefined)
        return false;
    if (!ultimo)
        return true;
    if (exports.NIVEL[g] > exports.NIVEL[ultimo.gravidade])
        return true;
    return agora - ultimo.em >= reaviso * 60000;
}
/** Id do documento a partir da chave (o Firestore não aceita "/"). */
const idDaChave = (chave) => chave.replace(/[^\w:.-]/g, '_').slice(0, 300);
exports.idDaChave = idDaChave;
const ROTULO = { critica: 'CRÍTICA', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const escapar = (s) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
async function superAdmins(db) {
    const snap = await db.collection('platformAdmins').where('active', '==', true).get();
    return snap.docs.map((d) => ({ uid: d.id, email: String(d.get('email') || '') }));
}
/** Sino e e-mail para cada super-admin ativo. Engole falhas. */
async function avisar(db, assunto, itens) {
    var _a;
    try {
        const admins = await superAdmins(db);
        const batch = db.batch();
        const msg = itens.map((o) => `[${ROTULO[o.gravidade]}] ${o.titulo}${(o.contagem || 1) > 1 ? ` (${o.contagem} vezes)` : ''}`).join('\n');
        for (const a of admins) {
            batch.set(db.collection('notifications').doc(), {
                user_id: a.uid, type: 'plataforma', subtype: 'ocorrencia',
                title: assunto, message: msg.slice(0, 900),
                organization_id: null, entity_type: 'plataforma_ocorrencia', entity_id: ((_a = itens[0]) === null || _a === void 0 ? void 0 : _a.id) || null,
                read: false, created_at: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        if (admins.length)
            await batch.commit();
        const html = `<p>${escapar(assunto)}</p><ul>${itens.map((o) => `<li><b>${ROTULO[o.gravidade]}</b>: ${escapar(o.titulo)}${(o.contagem || 1) > 1 ? ` (${o.contagem} vezes)` : ''}${o.detalhe ? `<br><span style="color:#475569">${escapar(o.detalhe.slice(0, 500))}</span>` : ''}</li>`).join('')}</ul><p>Veja e marque como resolvida em Administração da plataforma, Ocorrências.</p>`;
        for (const a of admins)
            if (a.email)
                await (0, email_1.sendEmail)({ to: a.email, subject: `SIGO: ${assunto}`, html }).catch(() => false);
    }
    catch (e) {
        console.error('[ocorrencias] aviso falhou', e === null || e === void 0 ? void 0 : e.message);
    }
}
/** Médias abertas sem aviso: chegando a CONJUNTO_MEDIAS, um aviso só para todas. */
async function avisarConjunto(db) {
    const snap = await db.collection(COLECAO).where('status', '==', 'aberta').where('gravidade', '==', 'media').where('avisada', '==', false).limit(20).get();
    if (snap.size < exports.CONJUNTO_MEDIAS)
        return;
    const batch = db.batch();
    for (const d of snap.docs)
        batch.update(d.ref, { avisada: true, aviso: { gravidade: 'media', em: firestore_1.Timestamp.now() } });
    await batch.commit();
    await avisar(db, `${snap.size} ocorrências de gravidade média se acumularam`, snap.docs.map((d) => ({ id: d.id, gravidade: 'media', titulo: String(d.get('titulo')), detalhe: d.get('detalhe'), contagem: d.get('contagem') })));
}
/** Registra (ou soma) uma ocorrência e avisa conforme a política. Nunca lança. */
async function registrarOcorrencia(o) {
    try {
        const db = admin.firestore();
        const ref = db.collection(COLECAO).doc((0, exports.idDaChave)(o.chave));
        const agora = Date.now();
        const aviso = await db.runTransaction(async (t) => {
            const atual = (await t.get(ref)).data();
            const aberta = atual && atual.status !== 'resolvida';
            const janela = janelaAtual(aberta ? atual.janela || [] : [], agora);
            // Gravidade de agora (fato + repetições na última hora), não a maior já vista: uso que
            // caiu de alta para média deixa de reavisar como alta.
            const g = gravidadeEfetiva(o.gravidade, janela.length);
            const ultimo = aberta && atual.aviso ? { gravidade: atual.aviso.gravidade, em: atual.aviso.em.toMillis() } : null;
            const avisa = deveAvisar(g, ultimo, agora);
            const contagem = aberta ? (atual.contagem || 0) + 1 : 1;
            t.set(ref, Object.assign(Object.assign({ chave: o.chave, categoria: o.categoria, gravidade: g, gravidade_original: aberta ? atual.gravidade_original || o.gravidade : o.gravidade, titulo: o.titulo.slice(0, 200), detalhe: (o.detalhe || '').slice(0, 1000), status: aberta ? atual.status : 'aberta', contagem, janela, primeira_em: aberta ? atual.primeira_em : firestore_1.Timestamp.fromMillis(agora), ultima_em: firestore_1.Timestamp.fromMillis(agora), avisada: avisa || (aberta ? atual.avisada === true : false) }, (avisa ? { aviso: { gravidade: g, em: firestore_1.Timestamp.fromMillis(agora) } } : {})), (aberta ? {} : { reconhecida_por: null, resolvida_por: null, nota: null })), { merge: true });
            return avisa ? { g, contagem } : null;
        });
        if (aviso) {
            await avisar(db, aviso.g === 'critica' ? 'ocorrência CRÍTICA na plataforma' : 'ocorrência na plataforma', [{ id: ref.id, gravidade: aviso.g, titulo: o.titulo, detalhe: o.detalhe, contagem: aviso.contagem }]);
        }
        else if (o.gravidade === 'media') {
            await avisarConjunto(db);
        }
    }
    catch (e) {
        console.error('[ocorrencias] registro falhou', o.chave, e === null || e === void 0 ? void 0 : e.message);
    }
}
/** Ações do painel que viram ocorrência (as demais ficam só na auditoria). */
exports.ACOES_AUDITADAS = {
    GRANT_PLATFORM_ADMIN: { gravidade: 'alta', titulo: 'Um novo super-administrador foi incluído' },
    REVOKE_PLATFORM_ADMIN: { gravidade: 'alta', titulo: 'Um super-administrador foi retirado' },
    SET_EMAIL_PROVIDER_CONFIG: { gravidade: 'media', titulo: 'O remetente de e-mails da plataforma mudou' },
    PLATFORM_ORG_EXPORTED: { gravidade: 'media', titulo: 'Os dados de um órgão foram exportados' },
    PLATFORM_CONFIG_EXPORTED: { gravidade: 'media', titulo: 'A configuração da plataforma foi exportada' },
    PLATFORM_ORG_SUSPENDED: { gravidade: 'media', titulo: 'Um órgão foi suspenso' },
    PLATFORM_USER_BLOCKED: { gravidade: 'media', titulo: 'Uma pessoa foi bloqueada na plataforma' },
    PLATFORM_MAINTENANCE_ON: { gravidade: 'media', titulo: 'O modo de manutenção foi ligado' },
    PLATFORM_LABORATORIO_DADOS_EXCLUIDOS: { gravidade: 'alta', titulo: 'Os dados do Laboratório de um órgão foram apagados' },
};
const iso = (v) => ((v === null || v === void 0 ? void 0 : v.toDate) ? v.toDate().toISOString() : null);
/** Painel de ocorrências (só super-admin): listar, reconhecer, resolver e testar o aviso. */
exports.platformOcorrencias = (0, https_1.onCall)({ region: 'southamerica-east1', timeoutSeconds: 60 }, async (request) => {
    const ator = await (0, helpers_1.assertPlatformAdmin)(request);
    const db = admin.firestore();
    const p = request.data || {};
    if (p.action === 'listar') {
        const snap = await db.collection(COLECAO).orderBy('ultima_em', 'desc').limit(200).get();
        return {
            politica: { reavisoMin: exports.REAVISO_MIN, acumulo: exports.ACUMULO, conjuntoMedias: exports.CONJUNTO_MEDIAS },
            ocorrencias: snap.docs.map((d) => {
                var _a;
                const x = d.data();
                return {
                    id: d.id, categoria: x.categoria, gravidade: x.gravidade, gravidade_original: x.gravidade_original,
                    titulo: x.titulo, detalhe: x.detalhe, status: x.status, contagem: x.contagem,
                    primeira_em: iso(x.primeira_em), ultima_em: iso(x.ultima_em), avisada: !!x.avisada,
                    aviso_em: iso((_a = x.aviso) === null || _a === void 0 ? void 0 : _a.em), reconhecida_por: x.reconhecida_por || null, resolvida_por: x.resolvida_por || null, nota: x.nota || null,
                };
            }),
        };
    }
    if (p.action === 'testar') {
        await registrarOcorrencia({ chave: `teste:${Date.now()}`, categoria: 'teste', gravidade: 'alta', titulo: `Aviso de teste pedido por ${ator.name}`, detalhe: 'Se este aviso chegou no sino e por e-mail, os avisos da plataforma estão funcionando.' });
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_INCIDENT_TEST', {});
        return { success: true };
    }
    if (p.action === 'reconhecer' || p.action === 'resolver') {
        const id = String(p.id || '');
        if (!id)
            throw new https_1.HttpsError('invalid-argument', 'Informe a ocorrência.');
        const ref = db.collection(COLECAO).doc(id);
        const doc = await ref.get();
        if (!doc.exists)
            throw new https_1.HttpsError('not-found', 'Ocorrência não encontrada.');
        const quem = { uid: ator.uid, nome: ator.name, em: firestore_1.Timestamp.now() };
        if (p.action === 'reconhecer') {
            await ref.update({ status: 'reconhecida', reconhecida_por: quem });
        }
        else {
            await ref.update({ status: 'resolvida', resolvida_por: quem, nota: String(p.nota || '').slice(0, 500) || null });
        }
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, p.action === 'resolver' ? 'PLATFORM_INCIDENT_RESOLVED' : 'PLATFORM_INCIDENT_ACKNOWLEDGED', { id });
        return { success: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=ocorrencias.js.map