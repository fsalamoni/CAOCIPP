// B2: qualidade contínua (docs/LABORATORIO.md 6.22). Toda noite, para os órgãos que ligaram, uma amostra das respostas
// do dia anterior é julgada pelo crítico do assistente (sem gabarito: fidelidade às fontes, completude, clareza) e
// somada à conferência das citações (B1) e às marcações de útil. Painel por semana e alerta a quem configura.
import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { comRegistro } from '../shared/rotinas';
import * as A from '../shared/labAssistente';
import * as Q from '../shared/labQualidade';
import { Recusa, executarIA, notificarConfiguradores } from './motor';
import { ErroIA } from './ia';

type Db = admin.firestore.Firestore;
export const COL_QUALIDADE = 'labQualidade';
export const ACOES_QUALIDADE = ['qual_obter', 'qual_salvar', 'qual_rodar'];
const SEMANAS_PAINEL = 8;

export const lerQualidade = async (db: Db, orgId: string) => Q.configQualidade((await db.collection('labConfig').doc(orgId).get()).data()?.qualidade);

/** Julga a amostra de um dia e grava `labQualidade/{orgId}_{dia}` (rodar de novo substitui). */
export async function julgarDia(db: Db, orgId: string, intervalo: { dia: string; ini: number; fim: number }, quem: { uid: string; nome: string }): Promise<Q.DiaQualidade> {
    const [cfgQ, cfgA] = await Promise.all([lerQualidade(db, orgId), db.collection('labConfig').doc(orgId).get().then((s) => A.configAssistente(s.data()?.assistente))]);
    const convs = await db.collection('labConversas').where('organization_id', '==', orgId).where('atualizada_em', '>=', Timestamp.fromMillis(intervalo.ini)).get();
    const turnos: Array<Q.TurnoQualidade & { pergunta: string; resposta: string; fontes: A.FonteTurno[] }> = [];
    for (const c of convs.docs) {
        if (c.data().avaliacao) continue; // A8: conversas ocultas da avaliação
        const ts = await c.ref.collection('turnos').where('concluido_em', '>=', Timestamp.fromMillis(intervalo.ini)).where('concluido_em', '<', Timestamp.fromMillis(intervalo.fim)).get();
        for (const t of ts.docs) {
            const d = t.data();
            if (d.status !== 'concluido' || !d.resposta) continue;
            turnos.push({ id: t.id, conferencia: d.conferencia || null, avaliacao: d.avaliacao || null, pergunta: String(d.pergunta || ''), resposta: String(d.resposta), fontes: d.fontes || [] });
        }
    }
    const lista = cfgA.modelos.critico.length ? cfgA.modelos.critico : cfgA.modelos.orquestrador;
    const julg: Q.Julgamento[] = [];
    let custo = 0;
    let parou: string | undefined;
    for (const t of Q.amostra(turnos, cfgQ)) {
        if (!lista.length) { parou = 'Sem modelo do crítico ou do orquestrador na aba Assistente.'; break; }
        const pedido = `PEDIDO: ${t.pergunta}\n\n${A.blocoFontes(t.fontes, {}, [])}\n\nRESPOSTA:\n${t.resposta}`;
        let texto = '';
        for (let i = 0; i < lista.length; i++) {
            try {
                const r = await executarIA(db, { orgId, uid: quem.uid, nome: quem.nome, finalidade: 'laboratorio:qualidade', provedor: lista[i].provedor, modelo: lista[i].modelo, sistema: A.SISTEMA_CRITICO, mensagens: [{ role: 'user', content: pedido }], max_tokens: 600, json: true });
                custo += r.custo_brl; texto = r.texto; break;
            } catch (e) {
                if (e instanceof ErroIA && e.temporario && i < lista.length - 1) continue;
                if (e instanceof Recusa || e instanceof ErroIA) { parou = e.message; break; }
                throw e;
            }
        }
        if (parou) break;
        const nota = A.lerNota(texto);
        if (nota) julg.push({ turno: t.id, nota: nota.nota, problemas: nota.problemas.slice(0, 3) });
    }
    const resumo = Q.resumoDia(intervalo.dia, turnos, julg, custo, parou);
    await db.collection(COL_QUALIDADE).doc(`${orgId}_${intervalo.dia}`).set({ organization_id: orgId, ...resumo, por: quem.nome, por_uid: quem.uid, em: FieldValue.serverTimestamp() });
    await alertarSeCaiu(db, orgId, cfgQ, intervalo.dia);
    return resumo;
}

async function diasRecentes(db: Db, orgId: string, desde: string): Promise<Q.DiaQualidade[]> {
    const s = await db.collection(COL_QUALIDADE).where('organization_id', '==', orgId).where('dia', '>=', desde).get();
    return s.docs.map((d) => d.data() as Q.DiaQualidade);
}

/** Um alerta por semana: quando a semana do dia julgado sai dos limites e ainda não houve aviso nela. */
async function alertarSeCaiu(db: Db, orgId: string, cfg: Q.ConfigQualidade, dia: string) {
    const semana = Q.semanaDe(dia);
    const [s] = Q.semanas(await diasRecentes(db, orgId, semana));
    const motivos = Q.alertas(s, cfg);
    if (!motivos.length) return;
    const ref = db.collection('labConfig').doc(orgId);
    const ja = await db.runTransaction(async (tx) => {
        const atual = (await tx.get(ref)).data()?.qualidade_alerta_semana;
        if (atual === semana) return true;
        tx.set(ref, { qualidade_alerta_semana: semana }, { merge: true });
        return false;
    });
    if (ja) return;
    await notificarConfiguradores(db, orgId, 'qualidade', 'Laboratório: a qualidade das respostas caiu nesta semana',
        `Semana de ${semana.split('-').reverse().join('/')}: ${motivos.join('; ')}.`, 'Veja em Painel Administrativo › Laboratório › Qualidade.').catch((e) => console.error('laboratorio: alerta de qualidade', e));
}

export interface CtxQualidade { db: Db; orgId: string; uid: string; nome: string; configurar: boolean }

export async function acoesQualidade(c: CtxQualidade, p: Record<string, any>): Promise<unknown> {
    const { db, orgId } = c;
    if (!c.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" acompanha a qualidade.');
    if (p.action === 'qual_obter') {
        const cfg = await lerQualidade(db, orgId);
        const desde = Q.semanaDe(Q.diaDe(new Date(Date.now() - SEMANAS_PAINEL * 7 * 86_400_000)));
        const dias = (await diasRecentes(db, orgId, desde)).sort((a, b) => b.dia.localeCompare(a.dia));
        const sem = Q.semanas(dias);
        return { config: cfg, semanas: sem, dias: dias.slice(0, 14), alerta: Q.alertas(sem[0], cfg), ontem: Q.diaAnterior(new Date()).dia };
    }
    if (p.action === 'qual_salvar') {
        const antes = await lerQualidade(db, orgId);
        const novo = Q.configQualidade(p.config);
        // D5: a rotina chama a IA em nome de quem ligou; ligar de novo (ou mudar) passa a responsabilidade a quem salvou.
        const cfg = { ...novo, ...(novo.ligada ? { por: c.nome, por_uid: c.uid } : { por: antes.por || '', por_uid: antes.por_uid || '' }) };
        await db.collection('labConfig').doc(orgId).set({ qualidade: cfg }, { merge: true });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: c.uid, user_name: c.nome, action: 'LABORATORIO_QUALIDADE_SALVA',
            details: { ligada: cfg.ligada, amostra_pct: cfg.amostra_pct, max_noite: cfg.max_noite }, timestamp: FieldValue.serverTimestamp(),
        });
        return { success: true };
    }
    if (p.action === 'qual_rodar') {
        const intervalo = p.dia ? Q.intervaloDia(p.dia) : Q.diaAnterior(new Date());
        if (intervalo.fim > Date.now()) throw new Q.InvalidoQualidade('Escolha um dia que já terminou.');
        const r = await julgarDia(db, orgId, intervalo, { uid: c.uid, nome: c.nome });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: c.uid, user_name: c.nome, action: 'LABORATORIO_QUALIDADE_JULGADA',
            details: { dia: intervalo.dia, julgadas: r.julgadas, custo_brl: r.custo_brl }, timestamp: FieldValue.serverTimestamp(),
        });
        return { success: true, dia: r };
    }
    throw new Q.InvalidoQualidade('Ação desconhecida.');
}

/** Rotina: julga o dia anterior dos órgãos que ligaram (D6), em nome de quem ligou (D5). */
export async function qualidadeDaNoite(db: Db, agora: Date): Promise<number> {
    const intervalo = Q.diaAnterior(agora);
    const cfgs = await db.collection('labConfig').where('qualidade.ligada', '==', true).get();
    let n = 0;
    for (const c of cfgs.docs) {
        const q = Q.configQualidade(c.data().qualidade);
        if (!q.por_uid) continue;
        try { await julgarDia(db, c.id, intervalo, { uid: q.por_uid, nome: q.por || 'Responsável' }); n++; } catch (e) { console.error('laboratorio: qualidade da noite', c.id, e); }
    }
    return n;
}

export const laboratorioQualidadeNoturna = onSchedule(
    { schedule: '30 3 * * *', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '512MiB' },
    comRegistro('laboratorioQualidadeNoturna', async () => { console.log('laboratorio: qualidade', await qualidadeDaNoite(admin.firestore(), new Date())); }),
);
