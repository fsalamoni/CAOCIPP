import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { randomBytes, timingSafeEqual } from 'crypto';
import { REGION } from '../platform/helpers';
import { vinculoBloqueado } from '../shared/vinculo';
import * as U from '../shared/labAutomacoes';
import { labDoOrgao } from '../shared/laboratorio';
import { bloqueioDoOrgao } from './motor';
import { podeUsarAssistente } from './acesso';
import { COL_DISP, continuarComPC, hashToken, motivoAgirParado } from './automacoes';

/**
 * laboratorioPC — a porta do Conector de PC (tools/conector-pc; docs/LABORATORIO.md 6.17).
 * Não usa login do Firebase: o computador se identifica pelo token que recebeu no pareamento
 * (guardado só como hash). O conector só puxa (HTTPS de dentro para fora): nada entra no PC.
 *
 * - parear:    código de 8 caracteres (Meus computadores, 10 minutos, uso único) → token.
 * - buscar:    comandos na fila deste computador, assinados (HMAC com o hash do token) e com validade.
 * - resultado: saída do comando, erro e os passos que o desfazem.
 * - acervo_*:  pastas da rede no acervo (pastas.ts): o conector varre, extrai o texto no PC e manda texto e metadados.
 */

interface Pedido { action?: string; codigo?: string; nome?: string; sistema?: string; versao?: string; dispositivo?: string; token?: string; comando?: string; ok?: boolean; saida?: string; erro?: string; desfazer?: unknown }

const idValido = (v: unknown) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');
const mesmo = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Os envios do acervo trazem até 50 arquivos com o texto (alguns MB): mais tempo e memória que os comandos.
export const laboratorioPC = onCall<Pedido>({ region: REGION, timeoutSeconds: 300, memory: '1GiB' }, async (request) => {
    const p = request.data || {};
    const db = admin.firestore();

    if (p.action === 'parear') {
        const codigo = String(p.codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (codigo.length !== 8) throw new HttpsError('invalid-argument', 'Código de pareamento inválido (8 caracteres).');
        const pRef = db.collection('labPareamentos').doc(hashToken(codigo));
        const par = await db.runTransaction(async (tx) => {
            const d = (await tx.get(pRef)).data();
            if (d) tx.delete(pRef);
            return d;
        });
        if (!par || par.expira_em < Date.now()) throw new HttpsError('permission-denied', 'Código vencido ou já usado. Gere outro em Perfil › Meus computadores.');
        const trava = await motivoAgirParado(db, par.organization_id);
        if (!trava.pc) throw new HttpsError('failed-precondition', 'O Conector de PC está desligado no órgão.');
        const token = randomBytes(32).toString('base64url');
        const ref = db.collection(COL_DISP).doc();
        const nome = String(p.nome || 'Computador').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Computador';
        await ref.set({
            organization_id: par.organization_id, uid: par.uid, pessoa_nome: par.nome, nome, sistema: String(p.sistema || '').slice(0, 60), versao: String(p.versao || '').slice(0, 20),
            token_hash: hashToken(token), ativo: true, politica: U.politicaLimpa({}), criado_em: FieldValue.serverTimestamp(), ultimo_contato: FieldValue.serverTimestamp(),
        });
        await db.collection('auditLogs').add({ organization_id: par.organization_id, user_id: par.uid, user_name: par.nome, action: 'LABORATORIO_PC_PAREADO', details: { dispositivo: ref.id, nome }, timestamp: FieldValue.serverTimestamp() });
        return { dispositivo: ref.id, token, nome };
    }

    // ---- daqui em diante, o computador se identifica
    const ref = db.collection(COL_DISP).doc(idValido(p.dispositivo) || '-');
    const disp = (await ref.get()).data();
    if (!disp || !disp.ativo || !mesmo(String(disp.token_hash), hashToken(String(p.token || '')))) {
        throw new HttpsError('unauthenticated', 'Computador não pareado ou revogado. Pareie de novo em Perfil › Meus computadores.');
    }
    const orgId = String(disp.organization_id);

    // Travas a cada busca e a cada envio: emergência, Conector ligado e pessoa ainda no órgão valem para tudo
    // (docs/COMPUTADORES.md). As partes do Laboratório (acervo e scripts) pedem também o Laboratório ligado e
    // a atribuição "Usar o assistente" (`pausaLab`); a leitura do eproc confere as travas dela em fechamento.ts.
    const pausaAgora = async () => {
        const [trava, { motivo, org }, vinc] = await Promise.all([
            motivoAgirParado(db, orgId), bloqueioDoOrgao(db, orgId), db.collection('userOrganizations').doc(`${disp.uid}_${orgId}`).get(),
        ]);
        const pausa = trava.motivo || (!trava.pc ? 'O Conector de PC está desligado no órgão.' : null)
            || (!vinc.exists || vinculoBloqueado(vinc.data()!) ? 'A pessoa deste computador não faz mais parte do órgão.' : null);
        const pausaLab = pausa || motivo || (!(await podeUsarAssistente(db, orgId, org, vinc.data())) ? 'A pessoa deste computador não pode mais usar o assistente.' : null);
        return { pausa, pausaLab, org };
    };

    // ---- pastas da rede no acervo (pastas.ts; docs/LABORATORIO.md 6.46)
    if (String(p.action || '').startsWith('acervo_')) {
        const { pausaLab: pausa, org } = await pausaAgora();
        // Sem pasta para ler (pausa, Acervo desligado): a lista vem vazia, sem erro, para não sujar o registro de quem só usa scripts.
        if (p.action === 'acervo_pastas' && (pausa || !labDoOrgao(org).acervo.ativo)) return { pastas: [] };
        if (pausa) throw new HttpsError('failed-precondition', pausa);
        if (!labDoOrgao(org).acervo.ativo) throw new HttpsError('failed-precondition', 'O Acervo está desligado neste órgão.');
        const P = require('./pastas') as typeof import('./pastas');
        const q = p as Record<string, any>;
        if (p.action === 'acervo_pastas') return { pastas: await P.pastasDoDispositivo(db, ref.id, orgId) };
        if (p.action === 'acervo_conhecidos') return P.conhecidos(db, ref.id, orgId, q.pasta, q.apos);
        if (p.action === 'acervo_enviar') return P.receber(db, { id: ref.id, nome: disp.nome }, orgId, q.pasta, q.itens);
        if (p.action === 'acervo_remover') return P.removerDaPasta(db, ref.id, orgId, q.pasta, q.rels);
        if (p.action === 'acervo_fim') return P.fimVarredura(db, { ...disp, id: ref.id }, orgId, q.pasta, q);
        if (p.action === 'acervo_originais') return P.originaisPendentes(db, ref.id, orgId);
        if (p.action === 'acervo_original') return P.receberOriginal(db, ref.id, orgId, q);
        if (p.action === 'acervo_entradas') return P.entradasPendentes(db, ref.id, orgId);
        if (p.action === 'acervo_entrada') return P.parteEntrada(db, ref.id, orgId, q);
        if (p.action === 'acervo_entrada_fim') return P.fimEntrada(db, ref.id, orgId, q);
        if (p.action === 'acervo_movimentos') return P.movimentosPendentes(db, ref.id, orgId);
        if (p.action === 'acervo_movido') return P.fimMovimento(db, ref.id, orgId, q);
        throw new HttpsError('invalid-argument', 'Ação desconhecida.');
    }

    // ---- fechamento do mês pelo eproc logado (juris/fechamento.ts; docs/AUTOMACOES_TRIBUNAL.md)
    if (String(p.action || '').startsWith('tribunal_')) {
        const { pausa } = await pausaAgora();
        if (pausa) throw new HttpsError('failed-precondition', pausa);
        const F = require('../juris/fechamento') as typeof import('../juris/fechamento');
        return F.tribunalPeloComputador(db, { id: ref.id, organization_id: orgId, uid: String(disp.uid) }, p as Record<string, unknown>);
    }

    // ---- Entrada do SIM (registros/simPC.ts; docs/ENTRADA_SIM.md): pedidos da tela, lidos na janela do conector
    if (p.action === 'sim_pendentes' || p.action === 'sim_resposta') {
        const { pausa } = await pausaAgora();
        if (pausa) throw new HttpsError('failed-precondition', pausa);
        const S = require('../registros/simPC') as typeof import('../registros/simPC');
        return S.peloComputador(db, { id: ref.id, uid: String(disp.uid) }, p as Record<string, unknown>);
    }

    if (p.action === 'buscar') {
        await ref.update({ ultimo_contato: FieldValue.serverTimestamp(), versao: String(p.versao || disp.versao || '').slice(0, 20) });
        const { pausa, pausaLab } = await pausaAgora();
        // acervo_pedido_em: a configuração pediu uma varredura das pastas (o conector compara com a última que fez).
        if (pausa) return { comandos: [], pausa, acervo_pedido_em: Number(disp.acervo_pedido_em) || 0, original_pedido_em: 0, tribunal: [], sim: [] };
        // Leituras do fechamento do mês que este computador deve fazer (a trava da flag vale de novo em tribunal_*).
        const F = require('../juris/fechamento') as typeof import('../juris/fechamento');
        const tribunal = await F.leiturasDoComputador(db, orgId, ref.id, String(disp.uid)).catch(() => []);
        // Pedidos da Entrada do SIM para este computador (registros/simPC.ts).
        const S = require('../registros/simPC') as typeof import('../registros/simPC');
        const sim = await S.pedidosDoComputador(db, ref.id, String(disp.uid)).catch(() => []);
        // Comandos de scripts só com as travas do Laboratório livres; a leitura do eproc segue sem elas.
        const fila = pausaLab ? [] : (await ref.collection('comandos').where('situacao', '==', 'na_fila').limit(5).get()).docs;
        const comandos: Array<Record<string, unknown>> = [];
        for (const c of fila) {
            const d = c.data();
            const pegou = await db.runTransaction(async (tx) => {
                const x = (await tx.get(c.ref)).data();
                if (x?.situacao !== 'na_fila') return false;
                if (!x.expira_em || x.expira_em < Date.now()) { tx.update(c.ref, { situacao: 'cancelado', erro: 'Venceu antes de o computador buscar.', fim: FieldValue.serverTimestamp() }); return false; }
                tx.update(c.ref, { situacao: 'executando', inicio: FieldValue.serverTimestamp() });
                return true;
            });
            if (!pegou) {
                if (d.automacao) await continuarComPC(db, d.automacao, false, '', 'o comando venceu antes de o computador buscar.');
                continue;
            }
            const cmd = { id: c.id, passos: d.passos as U.Passo[], dominios: (d.dominios || []) as string[], expira_em: Number(d.expira_em) };
            comandos.push({ ...cmd, script_nome: d.script_nome, assinatura: U.assinarComando(String(disp.token_hash), cmd) });
        }
        return { comandos, pausa: null, acervo_pedido_em: Number(disp.acervo_pedido_em) || 0, original_pedido_em: Number(disp.original_pedido_em) || 0, tribunal, sim };
    }

    if (p.action === 'resultado') {
        const cRef = ref.collection('comandos').doc(idValido(p.comando) || '-');
        const c = (await cRef.get()).data();
        if (!c || c.situacao !== 'executando') throw new HttpsError('failed-precondition', 'Comando não está em execução.');
        let desfazer: U.Passo[] = [];
        try {
            const lista = Array.isArray(p.desfazer) ? p.desfazer.filter((x: any) => x?.tipo === 'mover' || x?.tipo === 'renomear') : [];
            if (lista.length) desfazer = U.versaoLimpa({ tipo: 'pc', passos: lista }).passos;
        } catch { desfazer = []; }
        const ok = p.ok === true;
        const saida = String(p.saida || '').slice(0, 50_000);
        const erro = String(p.erro || '').slice(0, 2000);
        await cRef.update({ situacao: ok ? 'concluido' : 'falhou', resultado: saida, erro, desfazer, fim: FieldValue.serverTimestamp() });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: disp.uid, user_name: `${disp.pessoa_nome} (Conector de PC «${disp.nome}»)`, action: 'LABORATORIO_PC_COMANDO',
            details: { dispositivo: ref.id, comando: cRef.id, script: c.script_nome, ok, erro: erro || null, passos: (c.passos || []).map((x: U.Passo) => x.tipo) },
            timestamp: FieldValue.serverTimestamp(),
        });
        if (c.automacao) await continuarComPC(db, c.automacao, ok, saida, erro);
        return { success: true };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
