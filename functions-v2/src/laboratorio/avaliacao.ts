// A8 (parte 2): conjunto de avaliação do assistente (docs/LABORATORIO.md 6.10).
// Cada caso roda como um turno de verdade numa conversa oculta de quem configura (com o acesso dela ao acervo),
// o juiz compara com o gabarito e a conversa é apagada; só o resultado fica na rodada.
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import * as A from '../shared/labAssistente';
import * as AV from '../shared/labAvaliacao';
import { Recusa, executarIA, modelosDoOrgao } from './motor';
import { ErroIA } from './ia';

type Db = admin.firestore.Firestore;
export const COL_RODADAS = 'labAvalRodadas';
const COL_CONVERSAS = 'labConversas';

export interface CtxAvaliacao {
    db: Db; orgId: string; uid: string; nome: string;
    lerConfig: () => Promise<A.ConfigAssistente>;
    executarTurno: (convId: string, turnoId: string, ate: number) => Promise<string>;
    nomesDocs: (ids: string[]) => Promise<Record<string, string>>;
}

const iso = (t: any) => (t?.toDate ? t.toDate().toISOString() : null);
const resumoDe = (d: any) => ({ id: d.id, nome: d.nome, criada_em: iso(d.criada_em), status: d.status, variante: d.variante, resumo: AV.resumoRodada(d.casos || []) });

/** Chama os modelos em ordem (reserva) e devolve o texto; erro de IA vira mensagem para a tela. */
async function chamarLista(ctx: CtxAvaliacao, lista: A.Escolha[], finalidade: string, sistema: string, pedido: string, max_tokens: number) {
    for (let i = 0; i < lista.length; i++) {
        try {
            return await executarIA(ctx.db, { orgId: ctx.orgId, uid: ctx.uid, nome: ctx.nome, finalidade, provedor: lista[i].provedor, modelo: lista[i].modelo, sistema, mensagens: [{ role: 'user', content: pedido }], max_tokens, json: true });
        } catch (e) {
            if (e instanceof ErroIA && e.temporario && i < lista.length - 1) continue;
            throw e;
        }
    }
    throw new ErroIA('Nenhum modelo configurado para esta tarefa.', false);
}

export async function acoesAvaliacao(ctx: CtxAvaliacao, p: Record<string, any>): Promise<unknown> {
    const { db, orgId, uid, nome } = ctx;
    const cfgRef = db.collection('labConfig').doc(orgId);
    const rodadas = db.collection(COL_RODADAS);
    const auditar = (action: string, details: Record<string, unknown>) => db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: FieldValue.serverTimestamp() });
    const rodadaDo = async (id: unknown) => {
        const s = /^[A-Za-z0-9]{1,40}$/.test(String(id ?? '')) ? await rodadas.doc(String(id)).get() : null;
        if (!s?.exists || s.data()?.organization_id !== orgId) throw new HttpsError('not-found', 'Rodada não encontrada.');
        return s;
    };

    if (p.action === 'aval_obter') {
        const [cfgSnap, snap] = await Promise.all([cfgRef.get(), rodadas.where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(10).get()]);
        const casos = AV.casosLimpos(cfgSnap.data()?.avaliacao?.casos || []);
        return { casos, nomes_docs: await ctx.nomesDocs([...new Set(casos.flatMap((c) => c.fontes))]), rodadas: snap.docs.map((d) => resumoDe({ id: d.id, ...d.data() })) };
    }

    if (p.action === 'aval_casos_salvar') {
        const casos = AV.casosLimpos(p.casos);
        await cfgRef.set({ avaliacao: { casos, por: uid, em: FieldValue.serverTimestamp() } }, { merge: true });
        await auditar('LABORATORIO_AVALIACAO_CASOS_SALVOS', { casos: casos.length });
        return { success: true, casos };
    }

    if (p.action === 'aval_iniciar') {
        const [cfg, casos, catalogo] = await Promise.all([
            ctx.lerConfig(), cfgRef.get().then((s) => AV.casosLimpos(s.data()?.avaliacao?.casos || [])),
            modelosDoOrgao(db, orgId).then((ms) => new Set(ms.map((m) => `${m.provedor}::${m.id}`))),
        ]);
        if (!casos.length) throw new AV.InvalidoAvaliacao('Cadastre ao menos um caso antes de rodar a avaliação.');
        if (!A.pronto(cfg)) throw new AV.InvalidoAvaliacao('Configure o assistente (orquestrador e redator) antes de avaliar.');
        const variante = AV.varianteLimpa(p.variante, catalogo);
        const emCurso = await rodadas.where('organization_id', '==', orgId).where('status', '==', 'rodando').limit(1).get();
        if (!emCurso.empty) throw new AV.InvalidoAvaliacao('Já há uma rodada em andamento. Continue ou espere ela terminar.');
        const ref = rodadas.doc();
        const rotulo = String(p.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80)
            || (variante.redator || variante.instrucoes !== null ? `Variante${variante.redator ? ` (${variante.redator.modelo})` : ''}${variante.instrucoes !== null ? ' com instruções novas' : ''}` : 'Configuração atual');
        await ref.set({
            organization_id: orgId, uid, nome: rotulo, variante, status: 'rodando', esforco: (A.ESFORCOS as readonly string[]).includes(p.esforco) ? p.esforco : cfg.esforco_padrao,
            casos: casos.map((c) => ({ caso_id: c.id, pergunta: c.pergunta, esperado: c.esperado, fontes_esperadas: c.fontes, status: 'pendente', resposta: '', fontes: [], nota: null, problemas: [], recall: null, custo_brl: 0, ms: 0, erro: null })),
            criada_em: FieldValue.serverTimestamp(),
        });
        await auditar('LABORATORIO_AVALIACAO_INICIADA', { rodada: ref.id, casos: casos.length, redator: variante.redator?.modelo || null, instrucoes_novas: variante.instrucoes !== null });
        return { rodada: ref.id, total: casos.length };
    }

    if (p.action === 'aval_rodar') {
        const s = await rodadaDo(p.rodada);
        // Reserva o próximo caso pendente (duas abas não rodam o mesmo).
        const i = await db.runTransaction(async (tx) => {
            const d = (await tx.get(s.ref)).data()!;
            if (d.status !== 'rodando') return -1;
            const k = (d.casos as any[]).findIndex((c) => c.status === 'pendente');
            if (k < 0) return -1;
            const casos = [...d.casos]; casos[k] = { ...casos[k], status: 'rodando' };
            tx.update(s.ref, { casos });
            return k;
        });
        if (i >= 0) {
            const d = s.data()!;
            const caso = d.casos[i];
            const conv = db.collection(COL_CONVERSAS).doc();
            const turno = conv.collection('turnos').doc();
            const inicio = Date.now();
            let resultado: Record<string, unknown>;
            try {
                await conv.set({ organization_id: orgId, uid, nome, titulo: 'Avaliação', avaliacao: s.id, fixada: false, anexos: [], turnos: 1, custo_brl: 0, projeto: null, texto_busca: '', status_turno: 'na_fila', turno_atual: turno.id, criada_em: FieldValue.serverTimestamp(), atualizada_em: FieldValue.serverTimestamp() });
                await turno.set({ pergunta: caso.pergunta, esforco: d.esforco, contexto: null, perfil: null, pipeline: null, modo: 'perguntar', propostas: [], status: 'na_fila', seq: 0, resposta: '', fontes: [], plano: [], custo_brl: 0, parar: false, avaliacao: { rodada: s.id, variante: d.variante }, criado_em: FieldValue.serverTimestamp() });
                await ctx.executarTurno(conv.id, turno.id, Date.now() + 420_000);
                const t = (await turno.get()).data()!;
                const fontes = (t.fontes || []) as A.FonteTurno[];
                resultado = { resposta: String(t.resposta || ''), fontes: fontes.map((f) => ({ n: f.n, doc_id: f.doc_id, titulo: f.titulo })), recall: AV.recallFontes(caso.fontes_esperadas, fontes), custo_brl: Number(t.custo_brl) || 0, erro: t.status === 'concluido' ? null : String(t.erro || 'O turno não terminou.') };
                if (t.status === 'concluido') {
                    const cfg = await ctx.lerConfig();
                    const juiz = cfg.modelos.critico.length ? cfg.modelos.critico : cfg.modelos.orquestrador;
                    const r = await chamarLista(ctx, juiz, 'laboratorio:avaliacao', AV.SISTEMA_JUIZ, AV.pedidoJuiz({ pergunta: caso.pergunta, esperado: caso.esperado, resposta: String(t.resposta || '') }), 600);
                    const nota = A.lerNota(r.texto);
                    resultado = { ...resultado, custo_brl: (resultado.custo_brl as number) + r.custo_brl, nota: nota?.nota ?? null, problemas: nota ? nota.problemas : ['O juiz não deu uma nota legível.'] };
                } else resultado = { ...resultado, nota: 0, problemas: [resultado.erro as string] };
            } catch (e) {
                if (!(e instanceof ErroIA || e instanceof Recusa)) console.error('laboratorio: avaliação', s.id, e);
                const msg = e instanceof ErroIA || e instanceof Recusa ? e.message : 'Erro inesperado neste caso.';
                resultado = { nota: 0, problemas: [msg], erro: msg };
            } finally {
                await db.recursiveDelete(conv).catch((e) => console.error('laboratorio: apagar conversa de avaliação', conv.id, e));
            }
            await db.runTransaction(async (tx) => {
                const atual = (await tx.get(s.ref)).data()!;
                const casos = [...atual.casos];
                casos[i] = { ...casos[i], ...resultado, status: resultado.erro ? 'erro' : 'concluido', ms: Date.now() - inicio };
                const fim = !casos.some((c: any) => c.status === 'pendente' || c.status === 'rodando');
                tx.update(s.ref, { casos, ...(fim ? { status: 'concluida', concluida_em: FieldValue.serverTimestamp() } : {}) });
            });
        }
        const d = (await s.ref.get()).data()!;
        const restantes = d.status === 'rodando' ? (d.casos as any[]).filter((c) => c.status === 'pendente').length : 0;
        if (!restantes && d.status === 'concluida' && i >= 0) await auditar('LABORATORIO_AVALIACAO_CONCLUIDA', { rodada: s.id, ...AV.resumoRodada(d.casos) });
        return { restantes, rodada: { ...resumoDe({ id: s.id, ...d }), casos: d.casos } };
    }

    if (p.action === 'aval_ver') {
        const s = await rodadaDo(p.rodada);
        return { rodada: { ...resumoDe({ id: s.id, ...s.data() }), casos: s.data()!.casos } };
    }

    if (p.action === 'aval_parar') {
        const s = await rodadaDo(p.rodada);
        await s.ref.update({ status: 'parada', concluida_em: FieldValue.serverTimestamp() });
        return { success: true };
    }

    // Otimização reflexiva: propõe instruções novas a partir dos casos com nota abaixo da mínima. Nada muda sem "Aplicar".
    if (p.action === 'aval_sugerir') {
        const s = await rodadaDo(p.rodada);
        const cfg = await ctx.lerConfig();
        const falhas = (s.data()!.casos as any[]).filter((c) => c.status !== 'pendente' && (c.nota ?? 0) < cfg.nota_minima);
        if (!falhas.length) throw new AV.InvalidoAvaliacao(`Nenhum caso ficou abaixo da nota mínima (${cfg.nota_minima}): não há o que corrigir.`);
        const base = typeof s.data()!.variante?.instrucoes === 'string' ? s.data()!.variante.instrucoes : cfg.identidade.instrucoes;
        const r = await chamarLista(ctx, cfg.modelos.redator, 'laboratorio:otimizador', AV.SISTEMA_OTIMIZADOR, AV.pedidoOtimizador(base, falhas), 3000);
        const o = AV.lerOtimizado(r.texto);
        if (!o) throw new AV.InvalidoAvaliacao('O modelo não devolveu as instruções no formato pedido. Tente de novo.');
        return { ...o, atuais: base, custo_brl: r.custo_brl, casos: falhas.length };
    }

    if (p.action === 'aval_aplicar') {
        const instrucoes = String(p.instrucoes ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 6000);
        if (instrucoes.length < 20) throw new AV.InvalidoAvaliacao('Instruções curtas demais.');
        const antes = (await ctx.lerConfig()).identidade.instrucoes;
        await cfgRef.set({ assistente: { identidade: { instrucoes } } }, { merge: true });
        await auditar('LABORATORIO_AVALIACAO_INSTRUCOES_APLICADAS', { rodada: String(p.rodada || '') || null, antes: antes.slice(0, 500), depois: instrucoes.slice(0, 500) });
        return { success: true };
    }
    return undefined;
}

export const ACOES_AVALIACAO = ['aval_obter', 'aval_casos_salvar', 'aval_iniciar', 'aval_rodar', 'aval_ver', 'aval_parar', 'aval_sugerir', 'aval_aplicar'];
