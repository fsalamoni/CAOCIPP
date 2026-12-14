import * as admin from '../shared/admin';
import { MotivoAcesso, acessoDe, liberado, motivoAcesso, precisaUnidades } from '../shared/labAcesso';
import { diaDe, mesDe } from '../shared/labProvedores';
import { lerConfig } from './motor';

/**
 * Quem usa o assistente, com o Firestore (docs/LABORATORIO.md 6.92). Toda conferência de
 * "pode usar o assistente" no servidor passa por aqui: a atribuição "Usar o assistente" e a regra
 * do órgão (todos, lotações) com os bloqueios. As regras puras estão em shared/labAcesso.ts.
 */
type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

/** Unidades em que a pessoa está lotada (ativas). */
export async function unidadesDa(db: Db, orgId: string, uid: string): Promise<string[]> {
    const s = await db.collection('secUnidades').where('organization_id', '==', orgId).where('membros_uids', 'array-contains', uid).get();
    return s.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => d.id);
}

/** uid → unidades em que está lotado (uma leitura para o órgão inteiro). */
export async function unidadesPorPessoa(db: Db, orgId: string): Promise<Map<string, string[]>> {
    const s = await db.collection('secUnidades').where('organization_id', '==', orgId).get();
    const m = new Map<string, string[]>();
    for (const d of s.docs) {
        if (d.data().ativa === false || d.data().excluida) continue;
        for (const uid of (d.data().membros_uids || []) as string[]) m.set(uid, [...(m.get(uid) || []), d.id]);
    }
    return m;
}

/** Por que esta pessoa usa o assistente (null = não usa). Lê as lotações só quando a regra pede. */
export async function motivoAcessoDe(db: Db, orgId: string, org: Dados, vinculo: Dados | null | undefined): Promise<MotivoAcesso> {
    const acesso = acessoDe(org);
    const uid = String(vinculo?.user_id || '');
    const unidades = vinculo && uid && precisaUnidades(acesso) && vinculo.role !== 'creator' ? await unidadesDa(db, orgId, uid) : [];
    return motivoAcesso(acesso, vinculo, unidades);
}

export async function podeUsarAssistente(db: Db, orgId: string, org: Dados, vinculo: Dados | null | undefined): Promise<boolean> {
    return liberado(await motivoAcessoDe(db, orgId, org, vinculo));
}

/** Filtra uma lista de vínculos do órgão: só quem usa o assistente (uma leitura de lotações, se a regra pedir). */
export async function quemUsa<T extends Dados>(db: Db, orgId: string, org: Dados, vinculos: T[]): Promise<T[]> {
    const acesso = acessoDe(org);
    const lot = precisaUnidades(acesso) ? await unidadesPorPessoa(db, orgId) : new Map<string, string[]>();
    return vinculos.filter((v) => liberado(motivoAcesso(acesso, v, lot.get(String(v.user_id || '')) || [])));
}

/**
 * O gasto desta pessoa com IA no mês e hoje, e os limites que valem para ela (o próprio, se houver; senão o
 * padrão do órgão; 0 = sem limite). O Assistente mostra à pessoa para ela não ser pega de surpresa.
 */
export async function meuGasto(db: Db, orgId: string, uid: string) {
    const agora = new Date();
    const [cfg, uso] = await Promise.all([lerConfig(db, orgId), db.collection('labUsoMensal').doc(`${orgId}_${mesDe(agora)}`).get()]);
    const p = (uso.data()?.pessoas || {})[uid] || {};
    const proprio = cfg.limites_pessoa?.[uid] || null;
    return {
        mes_brl: +(Number(p.mes_brl) || 0).toFixed(2),
        hoje_brl: +(Number(p.dias?.[diaDe(agora)]) || 0).toFixed(2),
        limite_mes_brl: proprio ? proprio.mes_brl : Number(cfg.orcamento?.pessoa_mes_brl) || 0,
        limite_dia_brl: proprio ? proprio.dia_brl : Number(cfg.orcamento?.pessoa_dia_brl) || 0,
    };
}

/** Documento do órgão (para quem só tem o id). */
export async function orgDoc(db: Db, orgId: string): Promise<Dados> {
    return (await db.collection('organizations').doc(orgId).get()).data() || {};
}
