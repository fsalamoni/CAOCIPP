"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COL_PEDIDOS = void 0;
exports.origensDoSim = origensDoSim;
exports.dadosDoPedido = dadosDoPedido;
exports.pelaTela = pelaTela;
exports.pedidosDoComputador = pedidosDoComputador;
exports.peloComputador = peloComputador;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const zlib_1 = require("zlib");
/**
 * Entrada do SIM pelo Conector de PC (docs/ENTRADA_SIM.md). A tela não fala com o computador direto:
 * põe um pedido (lista, página do PGEA ou documento) nesta fila, o conector escolhido busca na rodada,
 * lê o SIM na janela própria dele (com o login que a pessoa fez lá) e devolve o TEXTO. A tela busca a
 * resposta e o pedido é apagado na entrega. Pedido vence em 10 minutos; os vencidos são apagados
 * a cada pedido novo da mesma pessoa.
 */
exports.COL_PEDIDOS = 'simPedidosPC';
const VALIDADE = 10 * 60000;
const MAX_RESPOSTA = 900000; // bytes depois do gzip (o documento do Firestore aceita 1 MiB)
const TIPOS = ['sim_lista', 'sim_pagina', 'sim_baixar', 'sim_manter'];
const idValido = (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');
/** Origens que a configuração do órgão aceita (as dos dois endereços do SIM). */
function origensDoSim(cfg) {
    const o = [];
    for (const u of [cfg.listaUrl, cfg.procedimentoUrl.replace('{numero}', '0')]) {
        try {
            o.push(new URL(u).origin);
        }
        catch ( /* endereço inválido fica de fora */_a) { /* endereço inválido fica de fora */ }
    }
    return [...new Set(o)];
}
/** Só os campos que o conector usa, com endereços dentro do SIM configurado. */
function dadosDoPedido(tipo, dados, cfg) {
    if (!TIPOS.includes(tipo))
        throw new https_1.HttpsError('invalid-argument', 'Pedido desconhecido.');
    const origens = origensDoSim(cfg);
    const dentro = (u) => { try {
        return origens.includes(new URL(String(u)).origin);
    }
    catch (_a) {
        return false;
    } };
    const d = Object.assign({ base: String((dados === null || dados === void 0 ? void 0 : dados.base) || '').slice(0, 1000), espera: Math.min(60, Math.max(5, Number(dados === null || dados === void 0 ? void 0 : dados.espera) || 15)) }, (tipo === 'sim_baixar' ? { href: String((dados === null || dados === void 0 ? void 0 : dados.href) || '').slice(0, 2000), maxPaginas: Math.min(300, Math.max(1, Number(dados === null || dados === void 0 ? void 0 : dados.maxPaginas) || 30)) }
        : { url: String((dados === null || dados === void 0 ? void 0 : dados.url) || '').slice(0, 2000) }));
    if (!dentro(d.base) || !dentro(tipo === 'sim_baixar' ? d.href : d.url))
        throw new https_1.HttpsError('invalid-argument', 'Endereço fora do SIM configurado no órgão.');
    return d;
}
/** Ações da tela (simEntrada): computadores, pc_pedir, pc_resposta. */
async function pelaTela(db, ctx, p) {
    const { orgId, uid, cfg } = ctx;
    if (p.action === 'computadores') {
        const s = await db.collection('labDispositivos').where('organization_id', '==', orgId).where('uid', '==', uid).limit(20).get();
        return { computadores: s.docs.filter((x) => x.data().ativo).map((x) => ({ id: x.id, nome: String(x.data().nome || 'Computador'), versao: String(x.data().versao || '') })) };
    }
    if (p.action === 'pc_pedir') {
        const dispositivo = idValido(p.dispositivo);
        const disp = dispositivo ? (await db.collection('labDispositivos').doc(dispositivo).get()).data() : null;
        if (!disp || !disp.ativo || disp.uid !== uid || disp.organization_id !== orgId) {
            throw new https_1.HttpsError('failed-precondition', 'Escolha um dos seus computadores pareados (Perfil › Meus computadores).');
        }
        const dados = dadosDoPedido(String(p.tipo || ''), p.dados, cfg);
        // Só igualdade (sem índice composto); os vencidos desta pessoa saem aqui.
        const velhos = (await db.collection(exports.COL_PEDIDOS).where('uid', '==', uid).limit(50).get()).docs
            .filter((x) => Number(x.data().expira_em) < Date.now());
        await Promise.all(velhos.map((x) => x.ref.delete()));
        const ref = await db.collection(exports.COL_PEDIDOS).add({
            organization_id: orgId, uid, dispositivo, tipo: p.tipo, dados, estado: 'pendente',
            criado_em: firestore_1.FieldValue.serverTimestamp(), expira_em: Date.now() + VALIDADE,
        });
        return { pedido: ref.id };
    }
    if (p.action === 'pc_resposta') {
        const id = idValido(p.pedido);
        const ref = id ? db.collection(exports.COL_PEDIDOS).doc(id) : null;
        const d = ref ? (await ref.get()).data() : null;
        if (!ref || !d || d.uid !== uid)
            return { pronto: false, sumiu: true };
        if (d.estado !== 'pronto')
            return { pronto: false, estado: d.estado };
        await ref.delete();
        return { pronto: true, resposta: JSON.parse((0, zlib_1.gunzipSync)(Buffer.from(d.resposta)).toString('utf8')) };
    }
    return null;
}
/** Pedidos pendentes deste computador (na rodada `buscar` e em `sim_pendentes`), já marcados como em leitura. */
async function pedidosDoComputador(db, dispId, uid) {
    const s = await db.collection(exports.COL_PEDIDOS).where('dispositivo', '==', dispId).where('estado', '==', 'pendente').limit(5).get();
    const out = [];
    for (const x of s.docs) {
        const d = x.data();
        if (d.uid !== uid)
            continue;
        if (Number(d.expira_em) < Date.now()) {
            await x.ref.delete();
            continue;
        }
        const pegou = await db.runTransaction(async (tx) => {
            const y = (await tx.get(x.ref)).data();
            if ((y === null || y === void 0 ? void 0 : y.estado) !== 'pendente')
                return false;
            tx.update(x.ref, { estado: 'lendo', lendo_em: firestore_1.FieldValue.serverTimestamp() });
            return true;
        });
        if (pegou)
            out.push({ id: x.id, tipo: d.tipo, dados: d.dados });
    }
    return out;
}
/** Ações do conector (laboratorioPC): sim_pendentes e sim_resposta. */
async function peloComputador(db, disp, p) {
    var _a;
    if (p.action === 'sim_pendentes')
        return { sim: await pedidosDoComputador(db, disp.id, disp.uid) };
    if (p.action === 'sim_resposta') {
        const id = idValido(p.pedido);
        const ref = id ? db.collection(exports.COL_PEDIDOS).doc(id) : null;
        const d = ref ? (await ref.get()).data() : null;
        if (!ref || !d || d.dispositivo !== disp.id)
            return { ok: false };
        let z = (0, zlib_1.gzipSync)(Buffer.from(JSON.stringify((_a = p.resposta) !== null && _a !== void 0 ? _a : { erro: 'Resposta vazia.' }), 'utf8'));
        if (z.length > MAX_RESPOSTA)
            z = (0, zlib_1.gzipSync)(Buffer.from(JSON.stringify({ erro: 'A resposta do SIM passou do tamanho que o SIGO aceita.' }), 'utf8'));
        await ref.update({ estado: 'pronto', resposta: z, pronto_em: firestore_1.FieldValue.serverTimestamp() });
        return { ok: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
}
//# sourceMappingURL=simPC.js.map