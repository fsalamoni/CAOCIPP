import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION, assertPlatformAdmin, writePlatformAudit } from './helpers';
import { DONO_PLATAFORMA, Invalido, PROVEDORES, custoBrl, limparChave, mesDe, validarUrl } from '../shared/labProvedores';
import { ErroIA, chamarTexto, listarModelos, testarPelaLista } from '../laboratorio/ia';
import { COL, Recusa, destino, dolar, lerConfig, provedorOuErro, removerChave, salvarChave } from '../laboratorio/motor';
import { cadastro, catalogoDoPedido, visaoProvedores } from '../laboratorio/provedores';
import { conferirCatalogo } from '../laboratorio/catalogo';
import { cofreAtual } from '../laboratorio/cofre';
import * as NM from '../shared/labNotasModelos';

/**
 * platformLaboratorioIA — chaves da plataforma, catálogo da plataforma e
 * autorização expressa de órgãos (D1), com o orçamento da plataforma para cada
 * um (docs/LABORATORIO.md, etapa 2). Só super-admin.
 *
 *  - obter:          provedores da plataforma (sem a chave), catálogo, autorizações com o gasto do mês, cofre em uso
 *  - salvar_chave / remover_chave / testar / buscar_modelos / salvar_catalogo: como no órgão
 *  - autorizar:      órgão, provedores, orçamento mensal em R$ e motivo (obrigatório)
 *  - revogar:        tira a autorização na hora
 */

interface Pedido {
    action?: string;
    provedor?: string;
    chave?: string;
    base_url?: string;
    no_brasil?: boolean;
    modelos?: unknown;
    orgId?: string;
    provedores?: unknown;
    orcamento_brl?: number;
    motivo?: string;
}

export const platformLaboratorioIA = onCall<Pedido>({ region: REGION, timeoutSeconds: 120 }, async (request) => {
    const ator = await assertPlatformAdmin(request);
    const db = admin.firestore();
    const p = request.data || {};
    const ref = db.collection(COL.config).doc(DONO_PLATAFORMA);
    const auditar = (acao: string, det: Record<string, unknown>) => writePlatformAudit(ator.uid, ator.name, acao, det);

    try {
        if (p.action === 'obter') {
            const cfg = await lerConfig(db, DONO_PLATAFORMA);
            const ids = Object.keys(cfg.autorizacoes || {});
            const mes = mesDe(new Date());
            const [orgs, mensais] = await Promise.all([
                ids.length ? db.getAll(...ids.map((id) => db.collection('organizations').doc(id))) : Promise.resolve([]),
                ids.length ? db.getAll(...ids.map((id) => db.collection(COL.mensal).doc(`${id}_${mes}`))) : Promise.resolve([]),
            ]);
            return {
                cofre: cofreAtual(),
                provedores: cadastro(),
                configurados: visaoProvedores(cfg),
                catalogo: Object.fromEntries(Object.entries(cfg.catalogo || {}).map(([k, v]) => [k, NM.comEstimadas(v)])),
                catalogo_estado: cfg.catalogo_estado || {},
                autorizacoes: ids.map((id, i) => {
                    const a = cfg.autorizacoes![id];
                    return {
                        orgId: id, nome: String(orgs[i]?.data()?.name || id), provedores: a.provedores, orcamento_brl: a.orcamento_brl,
                        motivo: a.motivo || '', por: a.por || '', em: (a.em as any)?.toDate?.()?.toISOString?.() || null,
                        gasto_brl: Number(mensais[i]?.data()?.plataforma_brl) || 0,
                    };
                }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            };
        }

        if (p.action === 'autorizar') {
            const orgId = String(p.orgId || '');
            if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId) || !(await db.collection('organizations').doc(orgId).get()).exists) throw new Recusa('Órgão não encontrado.');
            const provs = Array.isArray(p.provedores) ? [...new Set(p.provedores.filter((x): x is string => typeof x === 'string' && !!PROVEDORES[x]))] : [];
            if (!provs.length) throw new Recusa('Marque ao menos um provedor.');
            const orc = Number(p.orcamento_brl);
            if (!(orc > 0 && orc <= 10_000_000)) throw new Recusa('Defina o orçamento mensal da plataforma para o órgão (maior que zero).');
            const motivo = String(p.motivo || '').trim().slice(0, 300);
            if (!motivo) throw new Recusa('Escreva o motivo da autorização.');
            await ref.set({ autorizacoes: { [orgId]: { provedores: provs, orcamento_brl: +orc.toFixed(2), motivo, por: ator.name, em: FieldValue.serverTimestamp() } } }, { merge: true });
            await auditar('PLATFORM_LABORATORIO_AUTORIZADO', { orgId, provedores: provs, orcamento_brl: orc, motivo });
            return { success: true };
        }

        if (p.action === 'revogar') {
            const orgId = String(p.orgId || '');
            await ref.set({ autorizacoes: { [orgId]: FieldValue.delete() } }, { merge: true });
            await auditar('PLATFORM_LABORATORIO_REVOGADO', { orgId });
            return { success: true };
        }

        const prov = provedorOuErro(p.provedor);

        if (p.action === 'salvar_chave') {
            const chave = p.chave ? limparChave(p.chave) : '';
            const base = prov.url_editavel && p.base_url ? validarUrl(p.base_url) : (prov.base_url || '');
            await salvarChave(db, DONO_PLATAFORMA, prov, { chave, base_url: base, ator: { uid: ator.uid, nome: ator.name }, no_brasil: p.no_brasil === true });
            await auditar('PLATFORM_LABORATORIO_CHAVE_SALVA', { provedor: prov.id, trocou_chave: !!chave });
            return { success: true };
        }
        if (p.action === 'remover_chave') {
            await removerChave(db, DONO_PLATAFORMA, prov);
            await auditar('PLATFORM_LABORATORIO_CHAVE_REMOVIDA', { provedor: prov.id });
            return { success: true };
        }

        const cfg = await lerConfig(db, DONO_PLATAFORMA);
        if (p.action === 'buscar_modelos') return { modelos: NM.comEstimadas(await listarModelos(await destino(db, DONO_PLATAFORMA, prov, cfg))) };
        if (p.action === 'atualizar_catalogo') {
            if (!(cfg.catalogo[prov.id] || []).length) throw new Recusa('Marque e salve os modelos deste provedor antes de atualizar.');
            let r;
            try { r = await conferirCatalogo(db, DONO_PLATAFORMA, prov, ator.name); } catch (e) { if (e instanceof ErroIA || e instanceof Recusa) throw e; throw new Recusa(e instanceof Error ? e.message : 'Não foi possível atualizar o catálogo.'); }
            return { success: true, modelos: NM.comEstimadas(r.catalogo), mudancas: r.mudancas, fora: r.fora, publica_preco: r.publica_preco, conferidos: r.conferidos };
        }
        if (p.action === 'salvar_catalogo') {
            const modelos = catalogoDoPedido(p.modelos);
            await ref.set({ catalogo: { [prov.id]: modelos } }, { merge: true });
            await auditar('PLATFORM_LABORATORIO_CATALOGO', { provedor: prov.id, modelos: modelos.map((m) => m.id) });
            return { success: true, modelos };
        }
        if (p.action === 'testar') {
            const dest = await destino(db, DONO_PLATAFORMA, prov, cfg);
            const r = await testarPelaLista(dest);
            if (r) return { ok: true, ms: r.ms, mensagem: `Conexão ok em ${r.ms} ms; o provedor oferece ${r.modelos} modelos.` };
            if (prov.formato === 'voz' || prov.formato === 'video') return { ok: false, mensagem: 'Este provedor não tem teste sem gerar mídia; a chave é conferida no primeiro uso.' };
            const modelo = (cfg.catalogo[prov.id] || [])[0];
            if (!modelo) return { ok: false, mensagem: 'Este provedor não lista modelos: libere um modelo no catálogo para testar com uma chamada mínima.' };
            const t = await chamarTexto(dest, { modelo: modelo.id, mensagens: [{ role: 'user', content: 'ok' }], max_tokens: 1 });
            const brl = custoBrl(modelo, t.tokens_entrada, t.tokens_saida, await dolar(db));
            await db.collection(COL.uso).add({
                organization_id: DONO_PLATAFORMA, mes: mesDe(new Date()), uid: ator.uid, nome: ator.name, finalidade: 'teste', provedor: prov.id, modelo: modelo.id,
                fonte: 'plataforma', tokens_entrada: t.tokens_entrada, tokens_saida: t.tokens_saida, custo_brl: brl, ms: t.ms, em: FieldValue.serverTimestamp(),
            });
            return { ok: true, ms: t.ms, mensagem: `Conexão ok em ${t.ms} ms (chamada mínima com ${modelo.nome}).` };
        }
    } catch (e) {
        if (e instanceof Recusa) throw new HttpsError('failed-precondition', e.message);
        if (e instanceof ErroIA) throw new HttpsError('unavailable', e.message);
        if (e instanceof Invalido) throw new HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
