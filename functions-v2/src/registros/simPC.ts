import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { gunzipSync, gzipSync } from 'zlib';
import type { SimConfig } from '../shared/simEntrada';

/**
 * Entrada do SIM pelo Conector de PC (docs/ENTRADA_SIM.md). A tela não fala com o computador direto:
 * põe um pedido (lista, página do PGEA ou documento) nesta fila, o conector escolhido busca na rodada,
 * lê o SIM na janela própria dele (com o login que a pessoa fez lá) e devolve o TEXTO. A tela busca a
 * resposta e o pedido é apagado na entrega. Pedido vence em 10 minutos; os vencidos são apagados
 * a cada pedido novo da mesma pessoa.
 */
export const COL_PEDIDOS = 'simPedidosPC';
const VALIDADE = 10 * 60_000;
const MAX_RESPOSTA = 900_000; // bytes depois do gzip (o documento do Firestore aceita 1 MiB)
const TIPOS = ['sim_lista', 'sim_pagina', 'sim_baixar', 'sim_manter'];

const idValido = (v: unknown) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');

/** Origens que a configuração do órgão aceita (as dos dois endereços do SIM). */
export function origensDoSim(cfg: Pick<SimConfig, 'listaUrl' | 'procedimentoUrl'>): string[] {
    const o: string[] = [];
    for (const u of [cfg.listaUrl, cfg.procedimentoUrl.replace('{numero}', '0')]) {
        try { o.push(new URL(u).origin); } catch { /* endereço inválido fica de fora */ }
    }
    return [...new Set(o)];
}

/** Só os campos que o conector usa, com endereços dentro do SIM configurado. */
export function dadosDoPedido(tipo: string, dados: any, cfg: Pick<SimConfig, 'listaUrl' | 'procedimentoUrl'>) {
    if (!TIPOS.includes(tipo)) throw new HttpsError('invalid-argument', 'Pedido desconhecido.');
    const origens = origensDoSim(cfg);
    const dentro = (u: unknown) => { try { return origens.includes(new URL(String(u)).origin); } catch { return false; } };
    const d = {
        base: String(dados?.base || '').slice(0, 1000),
        espera: Math.min(60, Math.max(5, Number(dados?.espera) || 15)),
        ...(tipo === 'sim_baixar' ? { href: String(dados?.href || '').slice(0, 2000), maxPaginas: Math.min(300, Math.max(1, Number(dados?.maxPaginas) || 30)) }
            : { url: String(dados?.url || '').slice(0, 2000) }),
    } as Record<string, unknown>;
    if (!dentro(d.base) || !dentro(tipo === 'sim_baixar' ? d.href : d.url)) throw new HttpsError('invalid-argument', 'Endereço fora do SIM configurado no órgão.');
    return d;
}

/** Ações da tela (simEntrada): computadores, pc_pedir, pc_resposta. */
export async function pelaTela(db: Firestore, ctx: { orgId: string; uid: string; cfg: SimConfig }, p: Record<string, any>) {
    const { orgId, uid, cfg } = ctx;
    if (p.action === 'computadores') {
        const s = await db.collection('labDispositivos').where('organization_id', '==', orgId).where('uid', '==', uid).limit(20).get();
        return { computadores: s.docs.filter((x) => x.data().ativo).map((x) => ({ id: x.id, nome: String(x.data().nome || 'Computador'), versao: String(x.data().versao || '') })) };
    }
    if (p.action === 'pc_pedir') {
        const dispositivo = idValido(p.dispositivo);
        const disp = dispositivo ? (await db.collection('labDispositivos').doc(dispositivo).get()).data() : null;
        if (!disp || !disp.ativo || disp.uid !== uid || disp.organization_id !== orgId) {
            throw new HttpsError('failed-precondition', 'Escolha um dos seus computadores pareados (Perfil › Meus computadores).');
        }
        const dados = dadosDoPedido(String(p.tipo || ''), p.dados, cfg);
        // Só igualdade (sem índice composto); os vencidos desta pessoa saem aqui.
        const velhos = (await db.collection(COL_PEDIDOS).where('uid', '==', uid).limit(50).get()).docs
            .filter((x) => Number(x.data().expira_em) < Date.now());
        await Promise.all(velhos.map((x) => x.ref.delete()));
        const ref = await db.collection(COL_PEDIDOS).add({
            organization_id: orgId, uid, dispositivo, tipo: p.tipo, dados, estado: 'pendente',
            criado_em: FieldValue.serverTimestamp(), expira_em: Date.now() + VALIDADE,
        });
        return { pedido: ref.id };
    }
    if (p.action === 'pc_resposta') {
        const id = idValido(p.pedido);
        const ref = id ? db.collection(COL_PEDIDOS).doc(id) : null;
        const d = ref ? (await ref.get()).data() : null;
        if (!ref || !d || d.uid !== uid) return { pronto: false, sumiu: true };
        if (d.estado !== 'pronto') return { pronto: false, estado: d.estado };
        await ref.delete();
        return { pronto: true, resposta: JSON.parse(gunzipSync(Buffer.from(d.resposta)).toString('utf8')) };
    }
    return null;
}

/** Pedidos pendentes deste computador (na rodada `buscar` e em `sim_pendentes`), já marcados como em leitura. */
export async function pedidosDoComputador(db: Firestore, dispId: string, uid: string) {
    const s = await db.collection(COL_PEDIDOS).where('dispositivo', '==', dispId).where('estado', '==', 'pendente').limit(5).get();
    const out: Array<Record<string, unknown>> = [];
    for (const x of s.docs) {
        const d = x.data();
        if (d.uid !== uid) continue;
        if (Number(d.expira_em) < Date.now()) { await x.ref.delete(); continue; }
        const pegou = await db.runTransaction(async (tx) => {
            const y = (await tx.get(x.ref)).data();
            if (y?.estado !== 'pendente') return false;
            tx.update(x.ref, { estado: 'lendo', lendo_em: FieldValue.serverTimestamp() });
            return true;
        });
        if (pegou) out.push({ id: x.id, tipo: d.tipo, dados: d.dados });
    }
    return out;
}

/** Ações do conector (laboratorioPC): sim_pendentes e sim_resposta. */
export async function peloComputador(db: Firestore, disp: { id: string; uid: string }, p: Record<string, any>) {
    if (p.action === 'sim_pendentes') return { sim: await pedidosDoComputador(db, disp.id, disp.uid) };
    if (p.action === 'sim_resposta') {
        const id = idValido(p.pedido);
        const ref = id ? db.collection(COL_PEDIDOS).doc(id) : null;
        const d = ref ? (await ref.get()).data() : null;
        if (!ref || !d || d.dispositivo !== disp.id) return { ok: false };
        let z = gzipSync(Buffer.from(JSON.stringify(p.resposta ?? { erro: 'Resposta vazia.' }), 'utf8'));
        if (z.length > MAX_RESPOSTA) z = gzipSync(Buffer.from(JSON.stringify({ erro: 'A resposta do SIM passou do tamanho que o SIGO aceita.' }), 'utf8'));
        await ref.update({ estado: 'pronto', resposta: z, pronto_em: FieldValue.serverTimestamp() });
        return { ok: true };
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
}
