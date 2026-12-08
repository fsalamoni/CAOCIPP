import * as admin from '../shared/admin';
import { FieldPath, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { writePlatformAudit } from './helpers';
import { labDoOrgao, mesclarPlataforma, FLAG_LABORATORIO } from '../shared/laboratorio';
import { DONO_PLATAFORMA, NOME_PAIS, NOME_RESIDENCIA, PROVEDORES, TRATAMENTO, residenciaDe, servidorDoOrgao } from '../shared/labProvedores';
import { CONECTORES, NOME_CONECTOR } from '../shared/labConectores';
import * as O from '../shared/labOperacao';
import { urlDoServico } from '../shared/servicosDocumento';
import * as G from '../shared/labGovernanca';
import { MODULOS_APOIO, NOME_MODULO_APOIO, apoioConcedido, configApoio, resumoApoioMes } from '../shared/labApoio';
import { dadosConformidade } from '../laboratorio/governanca';

/**
 * Laboratório, etapa 15 (docs/LABORATORIO.md, seção 6.18): operação da plataforma, chamada por
 * `platformLaboratorio` (super-admin). Só números e situação: nenhum conteúdo de acervo ou conversa.
 *
 * - operacao:      uso e custo do mês por órgão (chave do órgão × chave da plataforma), volumes e situação.
 * - saude:         saúde de cada modelo nas últimas 24 horas ou 7 dias (chamadas, erros, tempo).
 * - ripd:          resumo em Markdown para o Relatório de Impacto à Proteção de Dados.
 * - excluir_dados: apaga TODOS os dados do Laboratório de um órgão desligado ou excluído (irreversível).
 */
type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

/** Coleções do Laboratório com `organization_id` (as subcoleções vão junto). */
/** B3: país de tratamento para o RIPD (sede, declaração do modelo ou do servidor do órgão). */
const paisDe = (id: string, noBr?: boolean): string => (servidorDoOrgao(id) ? (noBr ? 'servidor declarado no Brasil' : 'servidor do órgão, país não declarado') : (NOME_PAIS[TRATAMENTO[id]?.pais] || 'depende do modelo'));

export const LAB_COLECOES_ORGAO = [
    'labDocs', 'labColecoes', 'labFontes', 'labTrechos', 'labConversas', 'labProjetos', 'labMemoria', 'labUso',
    'labAutomacoes', 'labScripts', 'labDispositivos', 'labPareamentos', 'labLotes', 'labCacheRespostas', 'labCacheSemantico', 'labAvalRodadas', 'labAceites', 'labRelatorios', 'labQualidade',
] as const;

const mesAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
const conta = async (q: admin.firestore.Query) => (await q.count().get()).data().count;
const iso = (v: any) => (v?.toDate ? v.toDate().toISOString() : null);

/** Órgãos com algo do Laboratório: configuração gravada ou módulo ligado (inclui órgãos já excluídos). */
async function orgaosDoLab(db: Db) {
    const [cfgs, ligados] = await Promise.all([
        db.collection('labConfig').select().limit(2000).get(),
        db.collection('organizations').where('laboratorio.ativo', '==', true).select().limit(2000).get(),
    ]);
    const ids = [...new Set([...cfgs.docs.map((d) => d.id), ...ligados.docs.map((d) => d.id)])].filter((id) => id !== DONO_PLATAFORMA);
    const [orgs, configs] = await Promise.all([
        ids.length ? db.getAll(...ids.map((id) => db.collection('organizations').doc(id))) : Promise.resolve([]),
        ids.length ? db.getAll(...ids.map((id) => db.collection('labConfig').doc(id))) : Promise.resolve([]),
    ]);
    return ids.map((id, i) => ({ id, org: orgs[i].exists ? orgs[i].data()! : null, cfg: (configs[i].data() || {}) as Dados }));
}

async function volumes(db: Db, id: string) {
    const doOrgao = (c: string) => db.collection(c).where('organization_id', '==', id);
    const [docs, conversas, automacoes, dispositivos] = await Promise.all([
        conta(doOrgao('labDocs')), conta(doOrgao('labConversas')),
        conta(doOrgao('labAutomacoes').where('ativa', '==', true)), conta(doOrgao('labDispositivos').where('ativo', '==', true)),
    ]);
    return { docs, conversas, automacoes, dispositivos };
}

async function operacao(db: Db, mesPedido: unknown) {
    const atual = mesAtual();
    const mes = O.mesValido(mesPedido, atual);
    const [lista, plat, platCfg] = await Promise.all([orgaosDoLab(db), db.collection('labConfig').doc(DONO_PLATAFORMA).get(), db.collection('platformConfig').doc('laboratorio').get()]);
    const autorizacoes = (plat.data()?.autorizacoes || {}) as Dados;
    const p = mesclarPlataforma(platCfg.data());
    const mensais = lista.length ? await db.getAll(...lista.map((o) => db.collection('labUsoMensal').doc(`${o.id}_${mes}`))) : [];
    // Análise preliminar (função reservada): linha própria só nos órgãos concedidos.
    const concedidos = lista.filter((o) => apoioConcedido(platCfg.data()?.reservadas, o.id));
    const apoioMes = new Map(concedidos.length ? (await db.getAll(...concedidos.map((o) => db.collection('labApoioMes').doc(`${o.id}_${mes}`)))).map((s, i) => [concedidos[i].id, resumoApoioMes(s.data())]) : []);
    const linhas = await Promise.all(lista.map(async (o, i) => {
        const m = mensais[i].data() || {};
        const lab = labDoOrgao(o.org);
        return {
            id: o.id, nome: o.org ? String(o.org.name || o.id) : `Órgão excluído (${o.id})`, existe: !!o.org,
            autorizado: p.orgaos_modo === 'todos' || p.orgaos.includes(o.id),
            ligado: lab.ativo, partes: [lab.acervo.ativo && 'acervo', lab.assistente.ativo && 'assistente', lab.agente_tela.ativo && 'agente'].filter(Boolean),
            emergencia: o.cfg.automacao?.emergencia?.ativa === true,
            orcamento_brl: Number(o.cfg.orcamento?.mensal_brl) || 0,
            orcamento_plataforma_brl: Number(autorizacoes[o.id]?.orcamento_brl) || 0,
            gasto_orgao_brl: +(Number(m.orgao_brl) || 0).toFixed(2),
            gasto_plataforma_brl: +(Number(m.plataforma_brl) || 0).toFixed(2),
            chamadas: Number(m.chamadas) || 0,
            pessoas: Object.keys(m.pessoas || {}).length,
            retencao_dias: O.diasDeConversa(o.cfg.retencao),
            ...(apoioMes.has(o.id) ? { apoio: apoioMes.get(o.id) } : {}),
            ...(await volumes(db, o.id)),
        };
    }));
    linhas.sort((a, b) => (b.gasto_orgao_brl + b.gasto_plataforma_brl) - (a.gasto_orgao_brl + a.gasto_plataforma_brl) || a.nome.localeCompare(b.nome, 'pt-BR'));
    const meses: string[] = [];
    for (let d = new Date(`${atual}-15T12:00:00Z`), i = 0; i < 12; i++, d.setUTCMonth(d.getUTCMonth() - 1)) meses.push(d.toISOString().slice(0, 7));
    return { mes, meses, orgaos: linhas, totais: O.totais(linhas), situacao: p.situacao, emergencia: p.emergencia, agir: p.agir };
}

async function saude(db: Db, diasPedido: unknown) {
    const dias = Number(diasPedido) === 7 ? 7 : 1;
    const LIMITE = 5000;
    const snap = await db.collection('labUso').where('em', '>=', Timestamp.fromMillis(Date.now() - dias * O.DIA_MS)).orderBy('em', 'desc')
        .select('provedor', 'modelo', 'erro', 'ms', 'em', 'organization_id').limit(LIMITE).get();
    const linhas = snap.docs.map((d) => {
        const x = d.data();
        return { provedor: String(x.provedor || ''), modelo: String(x.modelo || ''), erro: x.erro || null, ms: Number(x.ms) || 0, em: x.em?.toMillis?.() || 0, organization_id: String(x.organization_id || '') };
    });
    return {
        dias, cortado: snap.size >= LIMITE,
        modelos: O.saudeDe(linhas).map((s) => ({ ...s, provedor_nome: PROVEDORES[s.provedor]?.nome || s.provedor, situacao_nome: O.NOME_SAUDE[s.situacao], ultimo_erro_em: s.ultimo_erro_em ? new Date(s.ultimo_erro_em).toISOString() : null })),
    };
}

async function ripd(db: Db) {
    const [lista, plat, platCfg, flags] = await Promise.all([
        orgaosDoLab(db), db.collection('labConfig').doc(DONO_PLATAFORMA).get(),
        db.collection('platformConfig').doc('laboratorio').get(), db.collection('platformConfig').doc('featureFlags').get(),
    ]);
    const pc = plat.data() || {};
    const p = mesclarPlataforma(platCfg.data());
    const orgaos = await Promise.all(lista.map(async (o) => {
        const lab = labDoOrgao(o.org);
        const v = await volumes(db, o.id);
        const aut = pc.autorizacoes?.[o.id];
        return {
            nome: o.org ? String(o.org.name || o.id) : `Órgão excluído (${o.id})`, ligado: lab.ativo,
            partes: [lab.acervo.ativo && 'acervo', lab.assistente.ativo && 'assistente', lab.agente_tela.ativo && 'agente na tela'].filter(Boolean) as string[],
            provedores: [
                ...Object.keys(o.cfg.provedores || {}).map((id) => ({ nome: PROVEDORES[id]?.nome || id, fonte: 'do órgão', pais: paisDe(id, o.cfg.provedores[id]?.no_brasil) })),
                ...((aut?.provedores || []) as string[]).map((id) => ({ nome: PROVEDORES[id]?.nome || id, fonte: 'da plataforma', pais: paisDe(id, pc.provedores?.[id]?.no_brasil) })),
            ],
            residencia: NOME_RESIDENCIA[residenciaDe(o.cfg.residencia?.modo)],
            // B7: resumo da matriz de conformidade do órgão (só dos que têm o módulo ligado).
            conformidade: lab.ativo ? await (async () => { const r = G.resumoMatriz(G.matrizConformidade(await dadosConformidade(db, o.id))); return `${r.atende} atende, ${r.parcial} em parte, ${r.nao_atende} não atende`; })() : undefined,
            conectores: CONECTORES.filter((c) => o.cfg.conectores?.[c]?.ligado === true).map((c) => NOME_CONECTOR[c]),
            pc: o.cfg.automacao?.pc_ligado === true, automacoes: v.automacoes, retencao_dias: O.diasDeConversa(o.cfg.retencao),
            restrito: o.cfg.ferramentas?.restrito === true, docs: v.docs, conversas: v.conversas,
            aceite: o.org?.laboratorio?.aceite?.em ? iso(o.org.laboratorio.aceite.em) : null,
        };
    }));
    const aceites = orgaos.map((o) => o.aceite).filter(Boolean).sort() as string[];
    // Análise preliminar: só os órgãos concedidos (o RIPD é do super-admin, que concede).
    const concedidos = lista.filter((o) => apoioConcedido(platCfg.data()?.reservadas, o.id));
    const meses = concedidos.length ? await db.getAll(...concedidos.map((o) => db.collection('labApoioMes').doc(`${o.id}_${mesAtual()}`))) : [];
    const apoio = concedidos.map((o, i) => {
        const c = configApoio(o.cfg.apoio);
        return {
            nome: o.org ? String(o.org.name || o.id) : `Órgão excluído (${o.id})`,
            modulos: MODULOS_APOIO.filter((m) => c.modulos[m].ligado).map((m) => NOME_MODULO_APOIO[m]),
            analises_mes: resumoApoioMes(meses[i]?.data()).analises,
        };
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const dados: O.DadosRipd = {
        gerado_em: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), situacao: p.situacao,
        inicio_piloto: aceites[0] ? new Date(aceites[0]).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : null,
        disponivel: flags.data()?.flags?.[FLAG_LABORATORIO] === true,
        orgaos: orgaos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        plataforma: { provedores: Object.keys(pc.provedores || {}).map((id) => PROVEDORES[id]?.nome || id), irreversiveis: p.agir.irreversiveis_automaticas, ia_local: !!(await urlDoServico('ia_local')), legislacao: !!(await urlDoServico('legislacao')) },
        apoio,
    };
    return { markdown: O.ripdMarkdown(dados), orgaos: dados.orgaos.length };
}

/** Documentos cujo id começa com `prefixo` (labChaves e labUsoMensal não têm organization_id). */
async function porPrefixo(db: Db, colecao: string, prefixo: string) {
    return (await db.collection(colecao).where(FieldPath.documentId(), '>=', prefixo).where(FieldPath.documentId(), '<', `${prefixo}`).get()).docs;
}

/** Na exclusão de um órgão (decisão de 17/11/2026): os dados do Laboratório ficam guardados, as chaves cifradas saem e nada age mais. */
export async function aoExcluirOrgao(db: Db, orgId: string) {
    const [chaves, autos, disps] = await Promise.all([
        porPrefixo(db, 'labChaves', `${orgId}__`),
        db.collection('labAutomacoes').where('organization_id', '==', orgId).where('ativa', '==', true).get(),
        db.collection('labDispositivos').where('organization_id', '==', orgId).where('ativo', '==', true).get(),
    ]);
    const w = db.bulkWriter();
    chaves.forEach((d) => w.delete(d.ref));
    autos.forEach((d) => w.update(d.ref, { ativa: false }));
    disps.forEach((d) => w.update(d.ref, { ativo: false }));
    await w.close();
    return { chaves: chaves.length, automacoes: autos.size, dispositivos: disps.size };
}

async function excluirDados(db: Db, ator: { uid: string; name: string }, orgIdBruto: unknown, confirmacao: unknown) {
    const orgId = String(orgIdBruto || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId) || orgId === DONO_PLATAFORMA) throw new HttpsError('invalid-argument', 'Órgão inválido.');
    const org = (await db.collection('organizations').doc(orgId).get()).data();
    if (org && labDoOrgao(org).ativo) throw new HttpsError('failed-precondition', 'O Laboratório está ligado neste órgão. Só se apagam os dados de um órgão excluído ou com o módulo desligado.');
    const esperado = org ? String(org.name || orgId).trim() : orgId;
    if (String(confirmacao || '').trim() !== esperado) throw new HttpsError('failed-precondition', `Para confirmar, digite exatamente: ${esperado}`);
    const apagados: Record<string, number> = {};
    const w = db.bulkWriter();
    for (const c of LAB_COLECOES_ORGAO) {
        apagados[c] = 0;
        for (;;) {
            const snap = await db.collection(c).where('organization_id', '==', orgId).limit(300).get();
            if (snap.empty) break;
            await Promise.all(snap.docs.map((d) => db.recursiveDelete(d.ref, w)));
            apagados[c] += snap.size;
            if (snap.size < 300) break;
        }
    }
    const soltos = [...await porPrefixo(db, 'labChaves', `${orgId}__`), ...await porPrefixo(db, 'labUsoMensal', `${orgId}_`)];
    soltos.forEach((d) => w.delete(d.ref));
    apagados.labChaves_labUsoMensal = soltos.length;
    await db.recursiveDelete(db.collection('labConfig').doc(orgId), w);
    await w.close();
    await admin.storage().bucket().deleteFiles({ prefix: `laboratorio/${orgId}/` }).catch((e) => console.warn('[laboratorio] arquivos do órgão', e));
    await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_DADOS_EXCLUIDOS', { organization_id: orgId, nome: esperado, apagados });
    return { success: true, apagados, total: Object.values(apagados).reduce((a, b) => a + b, 0) };
}

export async function acaoOperacao(db: Db, ator: { uid: string; name: string }, p: Dados) {
    if (p.action === 'operacao') return operacao(db, p.mes);
    if (p.action === 'saude') return saude(db, p.dias);
    if (p.action === 'ripd') {
        const r = await ripd(db);
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_RIPD', { orgaos: r.orgaos });
        return r;
    }
    if (p.action === 'excluir_dados') return excluirDados(db, ator, p.orgId, p.confirmacao);
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
}
