import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { hasOrgPermission } from '../shared/permissions';
import { lerCota } from '../shared/cotas';
import { diaDe, mesDe } from '../shared/labProvedores';
import * as O from '../shared/labOperacao';
import { leitorDoAcervo } from './acervo';
import { vinculoBloqueado } from '../shared/vinculo';
import { gruposAtivos } from './ferramentas';
import { abrirRegistro } from './projetos';
import { quemUsa } from './acesso';

/**
 * Laboratório, etapa 15 (docs/LABORATORIO.md, seção 6.18): lixeira e compartilhamento das conversas,
 * retenção do órgão e a cota de perguntas por pessoa por dia. Chamado por `laboratorioConversa`.
 *
 * Compartilhar é só leitura e só com colega que use o assistente e possa ver TODAS as fontes citadas
 * (documentos do acervo e registros dos módulos conferidos com o acesso da colega). Uma pergunta nova
 * na conversa desfaz o compartilhamento (a conferência valia para o que existia).
 */
type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;
const COL = 'labConversas';
const iso = (v: any): string | null => v?.toDate?.()?.toISOString?.() || null;

/** Conta uma pergunta da pessoa no dia; recusa acima da cota da plataforma. */
export async function contarTurno(db: Db, orgId: string, uid: string): Promise<void> {
    const limite = await lerCota('lab_turnos_pessoa_dia', db);
    const agora = new Date();
    const ref = db.collection('labUsoMensal').doc(`${orgId}_${mesDe(agora)}`);
    const dia = diaDe(agora);
    await db.runTransaction(async (tx) => {
        const n = Number((await tx.get(ref)).data()?.turnos?.[dia]?.[uid]) || 0;
        if (n >= limite) throw new HttpsError('resource-exhausted', `Limite da plataforma atingido: ${limite.toLocaleString('pt-BR')} perguntas ao assistente por pessoa por dia. Amanhã volta; se precisar de mais, fale com a administração do SIGO.`);
        tx.set(ref, { turnos: { [dia]: { [uid]: n + 1 } } }, { merge: true });
    });
}

/** Quem pode receber: membro ativo do órgão com acesso ao assistente (6.92; sem e-mail na resposta). */
async function colegas(db: Db, orgId: string, org: Dados, menos: string) {
    const snap = await db.collection('userOrganizations').where('organization_id', '==', orgId).get();
    const ativos = snap.docs.map((d) => d.data()).filter((v) => !vinculoBloqueado(v) && v.user_id && v.user_id !== menos);
    return (await quemUsa(db, orgId, org, ativos)).map((v) => ({ uid: String(v.user_id), nome: String(v.user_name || 'Sem nome'), vinculo: v }));
}

/** Confere se a colega vê todas as fontes citadas na conversa. Devolve o que ela não vê. */
async function fontesQueNaoVe(db: Db, orgId: string, org: Dados, ref: admin.firestore.DocumentReference, colega: { uid: string; nome: string; vinculo: Dados }) {
    const turnos = (await ref.collection('turnos').select('fontes').get()).docs;
    const f = O.classificarFontes(turnos.flatMap((t) => t.data().fontes || []));
    const falta: string[] = [...f.semConferencia.map((t) => `${t} (consulta a uma lista de módulo)`)];
    if (f.docs.length) {
        const pessoa = { uid: colega.uid, nome: colega.nome, curador: hasOrgPermission(colega.vinculo as any, 'acervo_curar'), enviar: false, configurar: false };
        const leitor = leitorDoAcervo(db, orgId, colega.vinculo, pessoa, {});
        const snaps = await db.getAll(...f.docs.map((id) => db.collection('labDocs').doc(id)));
        const itens = snaps.filter((s) => s.exists && s.data()!.organization_id === orgId).map((s) => ({ id: s.id, d: s.data()! }));
        await leitor.conferirFontes(itens);
        const vistos = new Set(itens.filter((x) => !x.d.excluido && leitor.ve(x.id, x.d)).map((x) => x.id));
        for (const s of snaps) if (!vistos.has(s.id)) falta.push(s.exists ? String(s.data()!.titulo || 'documento do acervo') : 'documento que não existe mais');
    }
    if (f.registros.length) {
        const ativos = await gruposAtivos(db, org);
        const ctx = { db, orgId, uid: colega.uid, nome: colega.nome, org, restrito: false };
        for (const r of f.registros) {
            // Qualquer recusa (sem acesso, registro apagado, módulo desligado) conta como "não vê".
            try { await abrirRegistro(ctx, r, ativos); } catch {
                falta.push(r.titulo || `${r.modulo} ${r.registro}`);
            }
        }
    }
    return falta;
}

export interface CtxConversas { db: Db; orgId: string; uid: string; nome: string; org: Dados; configurar: boolean }

/** Ações desta etapa; undefined quando a ação não é daqui. */
export async function acoesConversas(c: CtxConversas, p: Dados): Promise<unknown> {
    const { db, orgId, uid, nome } = c;
    const convs = db.collection(COL);
    const auditar = (action: string, details: Dados) => db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: FieldValue.serverTimestamp() });
    const minha = async (id: unknown) => {
        const cid = /^[A-Za-z0-9_-]{1,64}$/.test(String(id || '')) ? String(id) : '';
        const s = cid ? await convs.doc(cid).get() : null;
        if (!s?.exists || s.data()?.organization_id !== orgId || s.data()?.uid !== uid) throw new HttpsError('not-found', 'Conversa não encontrada.');
        return { ref: s.ref, d: s.data()! };
    };

    if (p.action === 'compartilhadas') {
        const snap = await convs.where('organization_id', '==', orgId).where('leitores', 'array-contains', uid).select('titulo', 'nome', 'turnos', 'atualizada_em', 'lixeira_em').limit(200).get();
        return {
            conversas: snap.docs.filter((d) => !d.data().lixeira_em).map((d) => ({ id: d.id, titulo: d.data().titulo, dona: d.data().nome || '', turnos: d.data().turnos || 0, atualizada_em: iso(d.data().atualizada_em) }))
                .sort((a, b) => String(b.atualizada_em).localeCompare(String(a.atualizada_em))),
        };
    }

    if (p.action === 'lixeira') {
        const snap = await convs.where('organization_id', '==', orgId).where('uid', '==', uid).where('lixeira_em', '>', new Date(0)).select('titulo', 'lixeira_em', 'turnos').limit(200).get();
        return {
            dias: O.RETENCAO.lixeira_dias,
            conversas: snap.docs.map((d) => ({ id: d.id, titulo: d.data().titulo, turnos: d.data().turnos || 0, lixeira_em: iso(d.data().lixeira_em) }))
                .sort((a, b) => String(b.lixeira_em).localeCompare(String(a.lixeira_em))),
        };
    }

    if (p.action === 'restaurar') {
        const cv = await minha(p.conversa);
        if (!cv.d.lixeira_em) return { success: true };
        await cv.ref.update({ lixeira_em: FieldValue.delete(), atualizada_em: FieldValue.serverTimestamp() });
        return { success: true };
    }

    if (p.action === 'apagar_de_vez') {
        const cv = await minha(p.conversa);
        if (!cv.d.lixeira_em) throw new HttpsError('failed-precondition', 'Mande a conversa para a lixeira antes de apagar de vez.');
        await admin.storage().bucket().deleteFiles({ prefix: `laboratorio/${orgId}/conversas/${cv.ref.id}/` }).catch(() => undefined);
        await db.recursiveDelete(cv.ref);
        await auditar('LABORATORIO_CONVERSA_APAGADA', { conversa: cv.ref.id, titulo: cv.d.titulo });
        return { success: true };
    }

    if (p.action === 'compartilhar_opcoes') {
        const cv = await minha(p.conversa);
        const ja = new Set<string>(cv.d.leitores || []);
        return {
            colegas: (await colegas(db, orgId, c.org, uid)).map((x) => ({ uid: x.uid, nome: x.nome, compartilhada: ja.has(x.uid) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            leitores: (cv.d.compartilhada_com || []).map((x: Dados) => ({ uid: x.uid, nome: x.nome, em: iso(x.em) || x.em || null })),
        };
    }

    if (p.action === 'compartilhar') {
        const cv = await minha(p.conversa);
        if (cv.d.lixeira_em) throw new HttpsError('failed-precondition', 'Conversa na lixeira não se compartilha.');
        const leitores: string[] = cv.d.leitores || [];
        const alvo = String(p.com || '');
        if (p.remover === true) {
            await cv.ref.update({ leitores: leitores.filter((x) => x !== alvo), compartilhada_com: (cv.d.compartilhada_com || []).filter((x: Dados) => x.uid !== alvo) });
            await auditar('LABORATORIO_CONVERSA_DESCOMPARTILHADA', { conversa: cv.ref.id, com: alvo });
            return { success: true };
        }
        if (leitores.includes(alvo)) return { success: true };
        if (leitores.length >= O.MAX_LEITORES) throw new HttpsError('failed-precondition', `Até ${O.MAX_LEITORES} pessoas por conversa.`);
        const colega = (await colegas(db, orgId, c.org, uid)).find((x) => x.uid === alvo);
        if (!colega) throw new HttpsError('failed-precondition', 'Escolha uma pessoa do órgão que também use o assistente.');
        const falta = await fontesQueNaoVe(db, orgId, c.org, cv.ref, colega);
        if (falta.length) {
            throw new HttpsError('failed-precondition', `${colega.nome} não vê ${falta.length === 1 ? 'esta fonte citada' : `${falta.length} fontes citadas`}: ${falta.slice(0, 5).join('; ')}${falta.length > 5 ? '…' : ''}. A conversa não foi compartilhada.`);
        }
        const registro = { uid: colega.uid, nome: colega.nome, em: new Date().toISOString() };
        await cv.ref.update({ leitores: FieldValue.arrayUnion(colega.uid), compartilhada_com: FieldValue.arrayUnion(registro) });
        await db.collection('notifications').add({
            user_id: colega.uid, type: 'laboratorio', subtype: 'conversa', title: `${nome} compartilhou uma conversa com você`,
            message: `"${cv.d.titulo}" está em Laboratório › Assistente › Compartilhadas comigo (só leitura).`,
            organization_id: orgId, entity_type: 'lab_conversa', entity_id: cv.ref.id, read: false, created_at: FieldValue.serverTimestamp(),
        });
        await auditar('LABORATORIO_CONVERSA_COMPARTILHADA', { conversa: cv.ref.id, com: colega.uid, com_nome: colega.nome });
        return { success: true, com: registro };
    }

    // Retenção do órgão (quem configura).
    if (p.action === 'retencao_obter' || p.action === 'retencao_salvar') {
        if (!c.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" define a retenção.');
        const ref = db.collection('labConfig').doc(orgId);
        if (p.action === 'retencao_obter') return { conversas_dias: O.diasDeConversa((await ref.get()).data()?.retencao), ...O.RETENCAO };
        let r;
        try { r = O.retencaoLimpa(p.retencao); } catch (e) {
            if (e instanceof O.InvalidoOperacao) throw new HttpsError('invalid-argument', e.message);
            throw e;
        }
        await ref.set({ retencao: { ...r, por: nome, em: FieldValue.serverTimestamp() } }, { merge: true });
        await auditar('LABORATORIO_RETENCAO', r);
        return { success: true, ...r };
    }
    return undefined;
}

/**
 * Rotina diária: apaga conversas sem atividade além da retenção do órgão, as que estão na lixeira há
 * mais de 30 dias, anexos com mais de 30 dias e linhas de uso com mais de 5 anos. Pára no prazo `ate`.
 */
export async function aplicarRetencao(db: Db, ate: number) {
    const agora = Date.now();
    const bucket = admin.storage().bucket();
    const r = { conversas: 0, lixeira: 0, anexos: 0, uso: 0 };
    const apagar = async (d: admin.firestore.QueryDocumentSnapshot) => {
        await bucket.deleteFiles({ prefix: `laboratorio/${d.data().organization_id}/conversas/${d.id}/` }).catch(() => undefined);
        await db.recursiveDelete(d.ref);
    };
    const cfgs = await db.collection('labConfig').select('retencao').get();
    for (const cfg of cfgs.docs) {
        if (Date.now() > ate) return r;
        const k = O.cortes(agora, O.diasDeConversa(cfg.data().retencao));
        const velhas = await db.collection(COL).where('organization_id', '==', cfg.id).where('atualizada_em', '<', new Date(k.conversas)).limit(200).get();
        for (const d of velhas.docs) if (!['na_fila', 'rodando'].includes(d.data().status_turno)) { await apagar(d); r.conversas++; }
    }
    const k = O.cortes(agora, O.RETENCAO.conversas_padrao);
    const lixo = await db.collection(COL).where('lixeira_em', '<', new Date(k.lixeira)).limit(300).get();
    for (const d of lixo.docs) { if (Date.now() > ate) return r; await apagar(d); r.lixeira++; }
    const comAnexo = await db.collection(COL).where('anexo_mais_antigo', '<', new Date(k.anexos)).limit(200).get();
    for (const d of comAnexo.docs) {
        if (Date.now() > ate) return r;
        const ficam = (d.data().anexos || []).filter((a: Dados) => (Date.parse(a.em) || agora) >= k.anexos);
        const saem = (d.data().anexos || []).filter((a: Dados) => (Date.parse(a.em) || agora) < k.anexos);
        for (const a of saem) await bucket.deleteFiles({ prefix: `laboratorio/${d.data().organization_id}/conversas/${d.id}/anexos/${a.id}/` }).catch(() => undefined);
        const prox = ficam.map((a: Dados) => Date.parse(a.em)).filter(Boolean).sort((a: number, b: number) => a - b)[0];
        await d.ref.update({ anexos: ficam, anexo_mais_antigo: prox ? new Date(prox) : FieldValue.delete() });
        r.anexos += saem.length;
    }
    const uso = await db.collection('labUso').where('em', '<', new Date(k.uso)).limit(450).get();
    if (!uso.empty) {
        const b = db.batch();
        uso.docs.forEach((d) => b.delete(d.ref));
        await b.commit();
        r.uso = uso.size;
    }
    return r;
}
