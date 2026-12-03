import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado, orgSuspensa } from '../shared/vinculo';
import { FLAG_LABORATORIO, labDoOrgao, mesclarPlataforma, motivoBloqueio } from '../shared/laboratorio';
import { DONO_PLATAFORMA } from '../shared/labProvedores';
import { configAssistente, pronto } from '../shared/labAssistente';
import { configVetoresLimpa } from '../shared/labTrechos';
import { sanitizeConfig as configDocumentos } from '../shared/registroDocumentos';
import * as A from '../shared/labApoio';
import { lerConfig } from './motor';
import { membrosDo } from './acoes';
import { COL_COLECOES, COL_DOCS } from './acervoDados';
import { COL_FONTES } from './fontes';

/**
 * laboratorioApoio — análise preliminar do assistente nos registros (docs/ANALISE_PRELIMINAR.md).
 * FUNÇÃO RESERVADA: órgão sem a concessão do super-admin recebe "não encontrado" em tudo,
 * para não confirmar que a função existe.
 *
 * Etapa 1 (esta): configuração do órgão e diagnóstico de prontidão.
 *  - config_obter:  configuração, diagnóstico e as listas para escolher (membros, unidades, coleções).
 *  - config_salvar: grava `labConfig/{org}.apoio` (auditado `ANALISE_PRELIMINAR_CONFIG`).
 * Ambas exigem "Configurar o Laboratório".
 */

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

interface Pedido {
    organizationId?: string;
    action?: 'config_obter' | 'config_salvar';
    config?: unknown;
}

const NAO_ENCONTRADO = () => new HttpsError('not-found', 'Não encontrado.');

/** Números do órgão para o diagnóstico (só contagens; nenhum conteúdo). */
async function entradaDiagnostico(db: Db, orgId: string, org: Dados, bloqueio: string | null, labDoc: Dados, c: A.ConfigApoio): Promise<A.EntradaDiagnostico> {
    const lab = labDoOrgao(org);
    const [cfgIA, platIA, regras, itens] = await Promise.all([
        lerConfig(db, orgId),
        lerConfig(db, DONO_PLATAFORMA),
        db.collection(COL_FONTES).where('organization_id', '==', orgId).where('modulo', '==', 'consultas').get(),
        db.collection(COL_DOCS).where('organization_id', '==', orgId).where('fonte.modulo', '==', 'consultas').count().get(),
    ]);
    const aut = platIA.autorizacoes?.[orgId];
    const ativas = regras.docs.map((d) => d.data()).filter((r) => r.ativa === true);
    return {
        labAtivo: lab.ativo,
        bloqueio,
        acervo: lab.acervo.ativo,
        assistente: lab.assistente.ativo,
        assistentePronto: pronto(configAssistente(labDoc.assistente)),
        orcamento: Number(cfgIA.orcamento?.mensal_brl) > 0 || Number(aut?.orcamento_brl) > 0,
        vetores: !!configVetoresLimpa(labDoc.vetores).ativo,
        regrasConsultas: ativas.length,
        regrasComDocumentos: ativas.filter((r) => r.documentos === 'todos' || (r.documentos === 'especies' && Array.isArray(r.especies) && r.especies.includes('aprovados'))).length,
        itensConsultas: itens.data().count,
        documentosRegistro: configDocumentos('processes', org.documentosRegistros?.processes).enabled === true,
        estiloDocs: c.estilo.docs.length,
        guia: !!c.estilo.guia.trim(),
        moduloLigado: c.modulos.processes.ligado,
    };
}

export const laboratorioApoio = onCall<Pedido>({ region: REGION, timeoutSeconds: 120 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) throw NAO_ENCONTRADO();
    const db = admin.firestore();
    const uid = request.auth.uid;

    const [vincSnap, orgSnap, platSnap, flagsSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('laboratorio').get(),
        db.collection('platformConfig').doc('featureFlags').get(),
    ]);
    const vinc = vincSnap.data();
    // Sem vínculo ativo ou sem a concessão: a mesma resposta, que não diz se a função existe.
    if (!vincSnap.exists || vinculoBloqueado(vinc) || !orgSnap.exists) throw NAO_ENCONTRADO();
    if (!A.apoioConcedido(platSnap.data()?.reservadas, orgId)) throw NAO_ENCONTRADO();
    const org = orgSnap.data() || {};
    const bloqueio = motivoBloqueio({
        flagLigada: flagsSnap.data()?.flags?.[FLAG_LABORATORIO] === true,
        plataforma: mesclarPlataforma(platSnap.data()),
        orgId,
        orgSuspensa: orgSuspensa(org),
    });
    if (!hasOrgPermission(vinc as never, 'configure_laboratorio')) {
        throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" configura a análise preliminar.');
    }
    const labRef = db.collection('labConfig').doc(orgId);
    const labDoc = (await labRef.get()).data() || {};

    if (p.action === 'config_obter') {
        const c = A.configApoio(labDoc.apoio);
        const [membros, unidades, colecoes, entrada] = await Promise.all([
            membrosDo(db, orgId),
            db.collection('secUnidades').where('organization_id', '==', orgId).get(),
            db.collection(COL_COLECOES).where('organization_id', '==', orgId).get(),
            entradaDiagnostico(db, orgId, org, bloqueio, labDoc, c),
        ]);
        return {
            config: c,
            diagnostico: A.diagnostico(entrada),
            modulos: A.MODULOS_APOIO.map((m) => ({ id: m, nome: A.NOME_MODULO_APOIO[m], liberado: A.MODULOS_LIBERADOS.includes(m) })),
            bases: A.BASES.map((b) => ({ id: b, nome: A.NOME_BASE[b] })),
            limites: A.LIMITES,
            membros: membros.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            unidades: unidades.docs.filter((d) => d.data().ativa !== false && !d.data().excluida)
                .map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            colecoes: colecoes.docs.map((d) => ({ id: d.id, nome: String(d.data().nome || 'Coleção') })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            atualizado: labDoc.apoio?.por_nome ? { por: String(labDoc.apoio.por_nome), em: labDoc.apoio.em?.toDate?.()?.toISOString() || null } : null,
        };
    }

    if (p.action === 'config_salvar') {
        let c: A.ConfigApoio;
        try { c = A.configApoioLimpa(p.config); } catch (e) {
            if (e instanceof A.InvalidoApoio) throw new HttpsError('invalid-argument', e.message);
            throw e;
        }
        // Coleções e documentos de estilo têm de ser do órgão (o servidor não confia na lista da tela).
        const refs = [
            ...c.colecoes.map((id) => db.collection(COL_COLECOES).doc(id)),
            ...c.estilo.docs.map((id) => db.collection(COL_DOCS).doc(id)),
        ];
        if (refs.length) {
            const snaps = await db.getAll(...refs);
            if (snaps.some((s) => s.data()?.organization_id !== orgId)) throw new HttpsError('invalid-argument', 'Coleção ou documento de estilo não encontrado no acervo do órgão.');
            if (snaps.slice(c.colecoes.length).some((s) => s.data()?.sem_ia === true)) {
                throw new HttpsError('invalid-argument', 'Um documento de estilo está marcado "Não enviar à IA" e não pode servir de modelo.');
            }
        }
        const nome = String(vinc?.user_name || request.auth.token.name || 'Usuário');
        await labRef.set({ apoio: { ...c, por: uid, por_nome: nome, em: FieldValue.serverTimestamp() } }, { merge: true });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_CONFIG',
            details: {
                modulos: A.MODULOS_APOIO.filter((m) => c.modulos[m].ligado),
                quem_pede: c.quem_pede.modo, pessoas: c.quem_pede.pessoas.length, unidades: c.quem_pede.unidades.length,
                quem_ve: c.quem_ve, base_padrao: c.base_padrao, permitir_geral: c.permitir_geral, permitir_web: c.permitir_web,
                teto_analise_brl: c.teto_analise_brl, teto_mes_brl: c.teto_mes_brl,
            },
            timestamp: FieldValue.serverTimestamp(),
        });
        return { success: true, config: c };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
