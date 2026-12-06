import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { REGION } from '../platform/helpers';
import { comRegistro } from '../shared/rotinas';
import { registrarOcorrencia } from '../platform/ocorrencias';
import { DONO_PLATAFORMA, Modelo, PROVEDORES, Provedor } from '../shared/labProvedores';
import { MAX_MUDANCAS, Mudanca, atualizarCatalogo, mudancasGraves, textoDaMudanca } from '../shared/labCatalogo';
import { listarModelos, urlDaLista } from './ia';
import { COL, LabConfig, destino, lerConfig, notificarConfiguradores, provedorSimulado } from './motor';

/**
 * 6.73: o catálogo de modelos conferido com o provedor, à mão ("Atualizar preços e modelos agora") e todo dia.
 * Preço, contexto e capacidades voltam a valer o que o provedor publica; o que saiu do provedor sai do catálogo
 * (ou fica marcado, se ainda está escolhido em alguma configuração). Quem configura é avisado do que ficou mais caro.
 * O estado da última conferência fica em `labConfig/{dono}.catalogo_estado.{provedor}`.
 */

export interface EstadoCatalogo { em: string | null; por: string; publica_preco: boolean; fora: string[]; mudancas: Array<Mudanca & { em: string }>; conferidos: number; erro?: string | null }

/** O provedor publica o preço na própria lista de modelos? (hoje, só o formato do OpenRouter) */
export const publicaPreco = (prov: Provedor, base_url: string) => prov.lista_formato === 'openrouter' && (!base_url || base_url === prov.base_url);

/** O modelo está escolhido em alguma configuração deste dono? (toda a configuração do Laboratório fica num documento) */
function emUsoDe(doc: Record<string, unknown>, prov: string): (id: string) => boolean {
    const { catalogo: _c, catalogo_estado: _e, ...resto } = doc;
    const texto = JSON.stringify(resto);
    return (id) => texto.includes(JSON.stringify(id)) && texto.includes(JSON.stringify(prov));
}

export interface Conferencia { catalogo: Modelo[]; mudancas: Mudanca[]; fora: string[]; publica_preco: boolean; conferidos: number }

/**
 * Confere o catálogo de um provedor de um dono (órgão ou plataforma) e grava. Com chave própria, pergunta ao
 * provedor; sem chave (órgão que usa a da plataforma), vale o catálogo da plataforma, que é quem define o preço.
 */
export async function conferirCatalogo(db: admin.firestore.Firestore, dono: string, prov: Provedor, por: string, plat?: LabConfig): Promise<Conferencia> {
    const ref = db.collection(COL.config).doc(dono);
    const bruto = (await ref.get()).data() || {};
    const cfg = await lerConfig(db, dono);
    const atual = cfg.catalogo[prov.id] || [];
    const antes = (bruto.catalogo_estado?.[prov.id] || {}) as Partial<EstadoCatalogo>;
    let lista: Modelo[];
    let comPreco: boolean;
    if (cfg.provedores[prov.id]) {
        const dest = await destino(db, dono, prov, cfg);
        if (!urlDaLista(dest) || prov.lista_formato === 'static') throw new Error(`${prov.nome} não oferece lista de modelos pela API: confira os preços na página do provedor e ajuste à mão.`);
        lista = await listarModelos(dest, await provedorSimulado(db) ?? fetch);
        comPreco = publicaPreco(prov, dest.base_url);
    } else {
        const p = plat || await lerConfig(db, DONO_PLATAFORMA);
        if (dono === DONO_PLATAFORMA || !p.autorizacoes?.[dono]?.provedores.includes(prov.id)) throw new Error(`${prov.nome} não tem chave cadastrada.`);
        lista = p.catalogo[prov.id] || [];
        comPreco = true;
    }
    // Na plataforma, tudo o que está liberado conta como em uso (os órgãos escolhem dali): nada some sozinho.
    const emUso = dono === DONO_PLATAFORMA ? () => true : emUsoDe(bruto, prov.id);
    const r = atualizarCatalogo(atual, lista, { publicaPreco: comPreco, emUso, foraAntes: antes.fora || [] });
    const agora = new Date().toISOString();
    const estado: EstadoCatalogo = {
        em: agora, por, publica_preco: comPreco, fora: r.fora, conferidos: r.conferidos, erro: null,
        mudancas: [...r.mudancas.map((m) => ({ ...m, em: agora })), ...(antes.mudancas || [])].slice(0, MAX_MUDANCAS),
    };
    await ref.set({ catalogo: { [prov.id]: r.catalogo }, catalogo_estado: { [prov.id]: estado } }, { merge: true });
    if (r.mudancas.length) {
        await db.collection('auditLogs').add({
            organization_id: dono === DONO_PLATAFORMA ? null : dono, user_id: null, user_name: por, action: 'LABORATORIO_CATALOGO_ATUALIZADO',
            details: { provedor: prov.id, mudancas: r.mudancas.slice(0, MAX_MUDANCAS) }, timestamp: FieldValue.serverTimestamp(),
        });
    }
    const graves = mudancasGraves(r.mudancas);
    if (graves.length) {
        const texto = graves.slice(0, 6).map(textoDaMudanca).join(' ');
        if (dono === DONO_PLATAFORMA) {
            await registrarOcorrencia({ chave: `laboratorio:catalogo:${prov.id}:${agora.slice(0, 10)}`, categoria: 'custos', gravidade: 'media', titulo: `Laboratório: ${prov.nome} mudou preço ou tirou modelo liberado pela plataforma`, detalhe: texto.slice(0, 500) });
        } else {
            await notificarConfiguradores(db, dono, 'catalogo', `Laboratório: ${prov.nome} mudou preço ou tirou modelo em uso`, texto, 'Veja em Painel Administrativo › Laboratório › IA e custos › Modelos.')
                .catch((e) => console.error('laboratorio: aviso de catálogo não enviado', e));
        }
    }
    return { catalogo: r.catalogo, mudancas: r.mudancas, fora: r.fora, publica_preco: comPreco, conferidos: r.conferidos };
}

/** A rotina diária: a plataforma primeiro, depois cada órgão. Falha de um provedor fica anotada e não para os outros. */
export async function conferirCatalogosDoDia(db: admin.firestore.Firestore, ate: number): Promise<{ conferidos: number; mudancas: number; erros: number }> {
    const docs = (await db.collection(COL.config).get()).docs.sort((a, b) => Number(b.id === DONO_PLATAFORMA) - Number(a.id === DONO_PLATAFORMA));
    const total = { conferidos: 0, mudancas: 0, erros: 0 };
    let plat: LabConfig | undefined;
    for (const d of docs) {
        for (const id of Object.keys(d.data().catalogo || {})) {
            const prov = PROVEDORES[id];
            if (Date.now() > ate) return total;
            if (!prov || !(d.data().catalogo[id] || []).length) continue;
            const temChave = !!d.data().provedores?.[id];
            // Sem chave e sem lista pela API não há o que conferir (não é erro).
            if (temChave && (prov.lista_formato === 'static' || (!prov.lista_url && !d.data().provedores[id].base_url))) continue;
            if (!temChave && (d.id === DONO_PLATAFORMA || !plat?.autorizacoes?.[d.id]?.provedores.includes(id))) continue;
            try {
                const r = await conferirCatalogo(db, d.id, prov, 'rotina diária', plat);
                total.conferidos++; total.mudancas += r.mudancas.length;
            } catch (e) {
                total.erros++;
                const erro = (e instanceof Error ? e.message : String(e)).slice(0, 300);
                console.error('laboratorio: catálogo', d.id, id, erro);
                await d.ref.set({ catalogo_estado: { [id]: { erro, erro_em: new Date().toISOString() } } }, { merge: true }).catch(() => undefined);
            }
        }
        if (d.id === DONO_PLATAFORMA) plat = await lerConfig(db, DONO_PLATAFORMA);
    }
    return total;
}

export const laboratorioCatalogoDiario = onSchedule(
    { schedule: '15 4 * * *', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '512MiB' },
    comRegistro('laboratorioCatalogoDiario', async () => { console.log('laboratorio: catálogo', await conferirCatalogosDoDia(admin.firestore(), Date.now() + 480_000)); }),
);
