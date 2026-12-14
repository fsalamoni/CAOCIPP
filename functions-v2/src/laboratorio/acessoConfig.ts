import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { PERMISSOES_ASSISTENTE, hasAnyOrgPermission } from '../shared/permissions';
import { PERMISSOES_IA } from '../shared/laboratorio';
import { vinculoBloqueado } from '../shared/vinculo';
import { diaDe, mesDe } from '../shared/labProvedores';
import * as AC from '../shared/labAcesso';
import * as L from '../shared/labAcoes';
import { lerConfig } from './motor';
import { unidadesPorPessoa } from './acesso';
import { gruposAtivos } from './ferramentas';
import { lerConfigAcoes } from './acoes';

/**
 * Painel Administrativo › Assistente › Quem usa e limites (docs/LABORATORIO.md 6.90).
 *  - acesso:        a regra do órgão, cada membro (escolha, lotação, uso no mês, limite próprio, quantas ações
 *                   do assistente pode comandar) e o que quem pede pode mudar.
 *  - acesso_salvar: regra e escolhas por pessoa (Configurar o assistente) e limites próprios de gasto
 *                   (Configurar a inteligência artificial). "Liberar" é a atribuição "Usar o assistente" do
 *                   vínculo (a mesma do Painel › Atribuições); "Bloquear" tira a atribuição e entra em
 *                   `laboratorio.acesso.bloqueados`, que vence a regra.
 */
type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;
export interface CtxAcesso { db: Db; orgId: string; uid: string; org: Dados; vinculo: Dados; nome: string }

export async function acoesAcesso(c: CtxAcesso, p: { action?: string; regra?: unknown; pessoas?: unknown; limites?: unknown }) {
    const { db, orgId, uid, org, vinculo, nome } = c;
    const podeRegra = hasAnyOrgPermission(vinculo as any, PERMISSOES_ASSISTENTE);
    const podeLimites = hasAnyOrgPermission(vinculo as any, PERMISSOES_IA);
    if (!podeRegra && !podeLimites) throw new HttpsError('permission-denied', 'Só quem configura o assistente ou a inteligência artificial vê quem usa o assistente.');
    const acesso = AC.acessoDe(org);

    const [membrosSnap, unidadesSnap, lot, cfgIA] = await Promise.all([
        db.collection('userOrganizations').where('organization_id', '==', orgId).get(),
        db.collection('secUnidades').where('organization_id', '==', orgId).get(),
        unidadesPorPessoa(db, orgId),
        lerConfig(db, orgId),
    ]);
    const vinculos = membrosSnap.docs.map((d) => ({ ref: d.ref, d: d.data() })).filter((x) => !vinculoBloqueado(x.d) && x.d.user_id);
    const porUid = new Map(vinculos.map((x) => [String(x.d.user_id), x]));
    const unidadesValidas = new Set(unidadesSnap.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => d.id));

    if (p.action === 'acesso_salvar') {
        const querRegra = p.regra !== undefined || p.pessoas !== undefined;
        if (querRegra && !podeRegra) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" muda quem usa o assistente.');
        if (p.limites !== undefined && !podeLimites) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar a inteligência artificial" muda os limites de gasto.');
        let regra: Pick<AC.AcessoAssistente, 'modo' | 'unidades'>;
        let escolhas: Record<string, AC.EscolhaPessoa>;
        let limites: Record<string, AC.LimitePessoa | null>;
        try {
            regra = p.regra !== undefined ? AC.regraLimpa(p.regra) : { modo: acesso.modo, unidades: acesso.unidades };
            regra.unidades = regra.unidades.filter((u) => unidadesValidas.has(u));
            if (regra.modo === 'lotacoes' && !regra.unidades.length) throw new AC.InvalidoAcesso('Marque ao menos uma lotação ativa, ou escolha outra opção.');
            escolhas = AC.escolhasLimpas(p.pessoas);
            limites = AC.limitesLimpos(p.limites, Number(cfgIA.orcamento?.mensal_brl) || 0);
        } catch (e) {
            if (e instanceof AC.InvalidoAcesso) throw new HttpsError('invalid-argument', e.message);
            throw e;
        }

        // Escolha por pessoa: só membros ativos deste órgão; o criador sempre usa (não muda).
        const bloqueados = new Set(acesso.bloqueados.filter((b) => porUid.has(b)));
        const mudancas: Array<{ ref: admin.firestore.DocumentReference; valor: boolean }> = [];
        const resumo = { liberadas: 0, bloqueadas: 0, pela_regra: 0 };
        for (const [alvo, escolha] of Object.entries(escolhas)) {
            const v = porUid.get(alvo);
            if (!v || v.d.role === 'creator') continue;
            if (escolha === 'bloquear') bloqueados.add(alvo); else bloqueados.delete(alvo);
            const valor = escolha === 'liberar';
            if ((v.d.permissions?.laboratorio_usar === true) !== valor) mudancas.push({ ref: v.ref, valor });
            resumo[escolha === 'liberar' ? 'liberadas' : escolha === 'bloquear' ? 'bloqueadas' : 'pela_regra']++;
        }
        for (let i = 0; i < mudancas.length; i += 400) {
            const b = db.batch();
            for (const m of mudancas.slice(i, i + 400)) b.update(m.ref, { 'permissions.laboratorio_usar': m.valor, updated_at: FieldValue.serverTimestamp() });
            await b.commit();
        }
        if (querRegra) {
            await db.collection('organizations').doc(orgId).update({
                'laboratorio.acesso': { modo: regra.modo, unidades: regra.unidades, bloqueados: [...bloqueados], por: nome, por_uid: uid, em: FieldValue.serverTimestamp() },
            });
        }
        // Quem ganhou ou perdeu o acesso com esta mudança (regra + escolhas): vai na auditoria e recebe um aviso.
        const ganharam: Array<{ uid: string; nome: string }> = [];
        const perderam: Array<{ uid: string; nome: string }> = [];
        if (querRegra) {
            const depois: AC.AcessoAssistente = { modo: regra.modo, unidades: regra.unidades, bloqueados: [...bloqueados] };
            for (const [alvo, v] of porUid) {
                const uns = lot.get(alvo) || [];
                const antes = AC.liberado(AC.motivoAcesso(acesso, v.d, uns));
                const esc = escolhas[alvo];
                const vNovo = esc && v.d.role !== 'creator' ? { ...v.d, permissions: { ...(v.d.permissions || {}), laboratorio_usar: esc === 'liberar' } } : v.d;
                const agora = AC.liberado(AC.motivoAcesso(depois, vNovo, uns));
                if (antes !== agora) (agora ? ganharam : perderam).push({ uid: alvo, nome: String(v.d.user_name || 'Membro') });
            }
        }
        const avisar = [...ganharam.map((x) => ({ ...x, ganhou: true })), ...perderam.map((x) => ({ ...x, ganhou: false }))].filter((x) => x.uid !== uid);
        if (org?.laboratorio?.assistente?.ativo && avisar.length) {
            for (let i = 0; i < avisar.length; i += 400) {
                const b = db.batch();
                for (const x of avisar.slice(i, i + 400)) {
                    b.set(db.collection('notifications').doc(), {
                        user_id: x.uid, type: 'laboratorio', subtype: 'acesso_assistente',
                        title: x.ganhou ? 'O assistente foi liberado para você' : 'Seu acesso ao assistente foi retirado',
                        message: x.ganhou
                            ? `${org?.name || 'O órgão'}: você já pode conversar com o assistente pelo menu Assistente.`
                            : `${org?.name || 'O órgão'}: a administração mudou quem usa o assistente. Em caso de dúvida, fale com quem administra o órgão.`,
                        organization_id: orgId, entity_type: 'laboratorio', entity_id: orgId, read: false, created_at: FieldValue.serverTimestamp(),
                    });
                }
                await b.commit();
            }
        }
        const limitesValidos = Object.entries(limites).filter(([alvo]) => porUid.has(alvo));
        if (limitesValidos.length) {
            await db.collection('labConfig').doc(orgId).set({
                limites_pessoa: Object.fromEntries(limitesValidos.map(([alvo, l]) => [alvo, l ? { ...l } : FieldValue.delete()])),
            }, { merge: true });
        }
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_ACESSO_SALVO',
            details: {
                ...(querRegra ? { modo: regra.modo, unidades: regra.unidades.length, bloqueados: bloqueados.size, ...resumo, atribuicoes_mudadas: mudancas.length, ganharam: ganharam.slice(0, 100), perderam: perderam.slice(0, 100), ganharam_total: ganharam.length, perderam_total: perderam.length } : {}),
                ...(limitesValidos.length ? { limites: limitesValidos.map(([alvo, l]) => ({ uid: alvo, ...(l || { removido: true }) })) } : {}),
            },
            timestamp: FieldValue.serverTimestamp(),
        });
        return { success: true };
    }

    // Leitura: membros com a situação de cada um (o uso do mês e as ações vêm do servidor; nunca e-mail).
    const agora = new Date();
    const [usoSnap, labSnap, cfgAcoes, ativos] = await Promise.all([
        db.collection('labUsoMensal').doc(`${orgId}_${mesDe(agora)}`).get(),
        db.collection('labConfig').doc(orgId).get(),
        lerConfigAcoes(db, orgId),
        gruposAtivos(db, org),
    ]);
    const uso = (usoSnap.data()?.pessoas || {}) as Record<string, { mes_brl?: number; dias?: Record<string, number> }>;
    const limites = AC.limitesDe(labSnap.data()?.limites_pessoa);
    const dia = diaDe(agora);
    const acoesLigadas = L.ACOES.filter((a) => cfgAcoes[a.id]?.ligada && ativos[a.modulo] === true).length;
    const membros = vinculos.map(({ d }) => {
        const id = String(d.user_id);
        const uns = lot.get(id) || [];
        return {
            uid: id,
            nome: String(d.user_name || 'Membro'),
            dono: d.role === 'creator',
            escolha: AC.escolhaDe(acesso, d),
            atribuicao: d.permissions?.laboratorio_usar === true,
            unidades: uns,
            uso_mes_brl: +(Number(uso[id]?.mes_brl) || 0).toFixed(2),
            uso_hoje_brl: +(Number(uso[id]?.dias?.[dia]) || 0).toFixed(2),
            limite: limites[id] || null,
            acoes: L.acoesDa(cfgAcoes, id, uns, ativos).length,
        };
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return {
        regra: { modo: acesso.modo, unidades: acesso.unidades.filter((u) => unidadesValidas.has(u)) },
        membros,
        unidades: unidadesSnap.docs.filter((d) => unidadesValidas.has(d.id)).map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') }))
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        orcamento: {
            mensal_brl: Number(cfgIA.orcamento?.mensal_brl) || 0,
            pessoa_mes_brl: Number(cfgIA.orcamento?.pessoa_mes_brl) || 0,
            pessoa_dia_brl: Number(cfgIA.orcamento?.pessoa_dia_brl) || 0,
        },
        acoes_ligadas: acoesLigadas,
        assistente_ligado: !!org?.laboratorio?.assistente?.ativo,
        pode: { regra: podeRegra, limites: podeLimites },
    };
}
