// A11: governança do Laboratório (docs/LABORATORIO.md 6.20): política de uso com aceite, ficha do assistente e
// relatório mensal (sob pedido ou, se o órgão ligar, todo dia 1º).
import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { comRegistro } from '../shared/rotinas';
import * as G from '../shared/labGovernanca';
import * as A from '../shared/labAssistente';
import * as L from '../shared/labAcoes';
import * as K from '../shared/labConectores';
import * as O from '../shared/labOperacao';
import * as PJ from '../shared/labProjetos';
import { lerConfig } from './motor';
import * as PV from '../shared/labProvedores';

type Db = admin.firestore.Firestore;
export const COL_ACEITES = 'labAceites';
export const COL_RELATORIOS = 'labRelatorios';

export const lerPolitica = async (db: Db, orgId: string): Promise<G.Politica | null> => {
    const p = (await db.collection('labConfig').doc(orgId).get()).data()?.governanca?.politica;
    return p?.texto ? { texto: String(p.texto), versao: Number(p.versao) || 1 } : null;
};
/** Motivo para não deixar perguntar (política nova não aceita) ou null. */
export async function faltaAceite(db: Db, orgId: string, uid: string): Promise<string | null> {
    const pol = await lerPolitica(db, orgId);
    if (!pol) return null;
    const aceite = (await db.collection(COL_ACEITES).doc(`${orgId}_${uid}`).get()).data();
    return G.precisaAceitar(pol, aceite?.versao) ? 'Leia e aceite a política de uso do assistente antes de perguntar (no Laboratório, aba Assistente).' : null;
}

export interface CtxGov {
    db: Db; orgId: string; uid: string; nome: string; org: Record<string, any>; usar: boolean; configurar: boolean;
    lerConfigAssistente: () => Promise<A.ConfigAssistente>;
    lerPerso: () => Promise<import('../shared/labPerso').Perso>;
    lerConectores: () => Promise<K.ConfigConectores>;
    lerConfigAcoes: () => Promise<L.ConfigAcoes>;
}

async function dadosFicha(c: CtxGov): Promise<G.DadosFicha> {
    const { db, orgId } = c;
    const [cfg, perso, con, acoes, labCfg, orgCfg, autos, rodada, pol] = await Promise.all([
        c.lerConfigAssistente(), c.lerPerso(), c.lerConectores(), c.lerConfigAcoes(),
        db.collection('labConfig').doc(orgId).get().then((s) => s.data() || {}), lerConfig(db, orgId),
        db.collection('labAutomacoes').where('organization_id', '==', orgId).select().get(),
        db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(5).get(),
        lerPolitica(db, orgId),
    ]);
    const mod = (ms: A.Escolha[]) => ms.map((m) => `${m.provedor}/${m.modelo}`);
    const ultima = rodada.docs.map((d) => d.data()).find((d) => d.status === 'concluida');
    const AV = require('../shared/labAvaliacao') as typeof import('../shared/labAvaliacao');
    return {
        orgao: String(c.org.name || 'Órgão'), gerado_em: new Date().toISOString(),
        nome: cfg.identidade.nome, descricao: cfg.identidade.descricao,
        modelos: A.PAPEIS.map((p) => ({ papel: A.NOME_PAPEL[p], modelos: mod(cfg.modelos[p]) })),
        esforcos: A.ESFORCOS.map((id) => ({ nome: A.NOME_ESFORCO[id], teto_brl: cfg.esforcos[id].teto_brl, critico: cfg.esforcos[id].critico })),
        agentes: perso.agentes.filter((a) => a.ativo).map((a) => ({ nome: a.nome, descricao: a.descricao, modelos: mod(a.modelos) })),
        skills: perso.skills.filter((s) => s.ativo).map((s) => s.nome), pipelines: perso.pipelines.filter((p) => p.ativo).map((p) => p.nome), perfis: perso.perfis.map((f) => f.nome),
        conectores: K.conectoresProntos(con).map((k) => K.NOME_CONECTOR[k]),
        acoes: L.ACOES.filter((a) => acoes[a.id]?.ligada).map((a) => ({ nome: a.nome, automatico: acoes[a.id].automatico && !a.irreversivel })),
        automacoes: autos.size, orcamento_mensal_brl: orgCfg.orcamento?.mensal_brl ? Number(orgCfg.orcamento.mensal_brl) : null,
        retencao_dias: O.diasDeConversa(labCfg.retencao), memoria_pessoal: PJ.configMemoria(labCfg.memoria).pessoal,
        cache_respostas: cfg.cache_respostas, cache_semantico: cfg.cache_semantico, politica_versao: pol?.versao ?? null,
        avaliacao: ultima ? { nome: String(ultima.nome), nota_media: AV.resumoRodada(ultima.casos || []).nota_media, em: ultima.criada_em?.toDate?.().toISOString?.() || null } : null,
        // B3: onde cada modelo em uso trata os dados (declaração do modelo, do servidor do órgão ou país da sede).
        tratamento: {
            regra: PV.NOME_RESIDENCIA[orgCfg.residencia || 'livre'],
            provedores: [...new Map(A.PAPEIS.flatMap((p) => cfg.modelos[p]).map((m) => [`${m.provedor}/${m.modelo}`, m])).values()].map((m) => {
                const t = PV.TRATAMENTO[m.provedor];
                const br = PV.noBrasil(m.provedor, PV.modeloDoCadastro(m.provedor, m.modelo), orgCfg.provedores[m.provedor]?.no_brasil);
                return `${PV.PROVEDORES[m.provedor]?.nome || m.provedor} / ${m.modelo}: ${br ? 'tratamento declarado no Brasil' : (PV.NOME_PAIS[t?.pais || ''] || 'país não declarado')}${!br && t?.nota ? ` (${t.nota})` : ''}`;
            }),
        },
    };
}

/** B7: dados da matriz de conformidade, lidos da configuração em vigor do órgão. */
export async function dadosConformidade(db: Db, orgId: string): Promise<G.DadosConformidade> {
    const [labCfg, orgCfg, autos, rodada, pol] = await Promise.all([
        db.collection('labConfig').doc(orgId).get().then((s) => s.data() || {}), lerConfig(db, orgId),
        db.collection('labAutomacoes').where('organization_id', '==', orgId).where('ativa', '==', true).select().get(),
        db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(10).get(),
        lerPolitica(db, orgId),
    ]);
    const cfg = A.configAssistente(labCfg.assistente);
    const acoes = L.configAcoesLimpa(labCfg.acoes?.itens);
    const AV = require('../shared/labAvaliacao') as typeof import('../shared/labAvaliacao');
    const QA = require('../shared/labQualidade') as typeof import('../shared/labQualidade');
    const ultima = rodada.docs.map((d) => d.data()).find((d) => d.status === 'concluida' && !d.de_otimizacao);
    const emUso = [...new Map(A.PAPEIS.flatMap((p) => cfg.modelos[p]).map((m) => [`${m.provedor}/${m.modelo}`, m])).values()];
    return {
        conferencia: cfg.conferencia, critico: A.ESFORCOS.some((id) => cfg.esforcos[id].critico) && cfg.modelos.critico.length > 0,
        orcamento_mensal_brl: orgCfg.orcamento?.mensal_brl ? Number(orgCfg.orcamento.mensal_brl) : null,
        residencia: PV.residenciaDe(orgCfg.residencia),
        fora_do_brasil: emUso.filter((m) => !PV.noBrasil(m.provedor, PV.modeloDoCadastro(m.provedor, m.modelo), orgCfg.provedores[m.provedor]?.no_brasil)).map((m) => `${PV.PROVEDORES[m.provedor]?.nome || m.provedor} / ${m.modelo}`),
        acoes_ligadas: L.ACOES.filter((a) => acoes[a.id]?.ligada).length,
        acoes_automaticas: L.ACOES.filter((a) => acoes[a.id]?.ligada && acoes[a.id].automatico && !a.irreversivel).length,
        automacoes_ativas: autos.size,
        conectores: K.conectoresProntos(K.configConectores(labCfg.conectores)).length,
        restrito_ia: labCfg.ferramentas?.restrito === true,
        politica_versao: pol?.versao ?? null,
        retencao_dias: O.diasDeConversa(labCfg.retencao), memoria_pessoal: PJ.configMemoria(labCfg.memoria).pessoal,
        avaliacao: ultima ? { nome: String(ultima.nome), nota_media: AV.resumoRodada(ultima.casos || []).nota_media, dias: Math.floor((Date.now() - (ultima.criada_em?.toMillis?.() || 0)) / 86_400_000) } : null,
        qualidade_ligada: QA.configQualidade(labCfg.qualidade).ligada, relatorio_mensal: labCfg.governanca?.relatorio_mensal === true,
    };
}

/** Monta, guarda e audita o relatório de um mês. */
export async function gerarRelatorio(db: Db, orgId: string, orgNome: string, mes: string, por: { uid: string; nome: string }) {
    const [a, m] = mes.split('-').map(Number);
    const ini = new Date(Date.UTC(a, m - 1, 1, 3)); const fim = new Date(Date.UTC(a, m, 1, 3)); // meia-noite em Brasília
    const [mensal, uso, audit, aceites, rodadas, pol] = await Promise.all([
        db.collection('labUsoMensal').doc(`${orgId}_${mes}`).get().then((s) => s.data() || {}),
        // ponytail: até 20 mil chamadas por mês lidas aqui; paginar se algum órgão passar disso.
        db.collection('labUso').where('organization_id', '==', orgId).where('mes', '==', mes).select('finalidade', 'custo_brl', 'economia_brl', 'erro', 'uid').limit(20_000).get(),
        db.collection('auditLogs').where('organization_id', '==', orgId).where('timestamp', '>=', ini).where('timestamp', '<', fim).select('action', 'details').limit(20_000).get(),
        db.collection(COL_ACEITES).where('organization_id', '==', orgId).select('versao').get(),
        db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(20).get(),
        lerPolitica(db, orgId),
    ]);
    const AV = require('../shared/labAvaliacao') as typeof import('../shared/labAvaliacao');
    const porFin = new Map<string, { chamadas: number; custo_brl: number }>();
    let custo = 0; let economia = 0; let erros = 0;
    for (const d of uso.docs.map((x) => x.data())) {
        const f = String(d.finalidade || 'outra');
        const x = porFin.get(f) || { chamadas: 0, custo_brl: 0 };
        x.chamadas++; x.custo_brl += Number(d.custo_brl) || 0; porFin.set(f, x);
        custo += Number(d.custo_brl) || 0; economia += Number(d.economia_brl) || 0; if (d.erro) erros++;
    }
    const turnosDias = Object.values((mensal.turnos || {}) as Record<string, Record<string, number>>);
    const pessoas = new Set(turnosDias.flatMap((d) => Object.keys(d)));
    const acoes: Record<string, number> = {}; const conectores: Record<string, number> = {};
    for (const d of audit.docs.map((x) => x.data())) {
        if (String(d.action).startsWith('LABORATORIO_ACAO_')) acoes[d.action] = (acoes[d.action] || 0) + 1;
        if (d.action === 'LABORATORIO_CONECTOR_USADO') { const k = K.NOME_CONECTOR[d.details?.conector as K.Conector] || String(d.details?.conector || 'outro'); conectores[k] = (conectores[k] || 0) + 1; }
    }
    const dados: G.DadosRelatorio = {
        orgao: orgNome, mes, gerado_em: new Date().toISOString(),
        turnos: turnosDias.reduce((s, d) => s + Object.values(d).reduce((t, n) => t + (Number(n) || 0), 0), 0), pessoas: pessoas.size,
        custo_brl: custo, economia_brl: economia, chamadas: uso.size, erros,
        por_finalidade: [...porFin.entries()].map(([finalidade, x]) => ({ finalidade, ...x })).sort((p, q) => q.custo_brl - p.custo_brl),
        uteis: Number(mensal.avaliacoes?.uteis) || 0, nao_uteis: Number(mensal.avaliacoes?.nao_uteis) || 0,
        acoes, conectores, aceites: aceites.docs.filter((d) => pol && d.data().versao === pol.versao).length, politica_versao: pol?.versao ?? null,
        avaliacoes: rodadas.docs.map((d) => d.data()).filter((d) => d.status === 'concluida' && d.criada_em?.toDate?.() >= ini && d.criada_em?.toDate?.() < fim)
            .map((d) => ({ nome: String(d.nome), nota_media: AV.resumoRodada(d.casos || []).nota_media })),
        matriz: G.matrizConformidade(await dadosConformidade(db, orgId)),
    };
    const markdown = G.relatorioMarkdown(dados);
    await db.collection(COL_RELATORIOS).doc(`${orgId}_${mes}`).set({ organization_id: orgId, mes, markdown, resumo: { turnos: dados.turnos, pessoas: dados.pessoas, custo_brl: +custo.toFixed(6), erros, uteis: dados.uteis, nao_uteis: dados.nao_uteis }, por: por.nome, em: FieldValue.serverTimestamp() });
    await db.collection('auditLogs').add({ organization_id: orgId, user_id: por.uid, user_name: por.nome, action: 'LABORATORIO_RELATORIO_GERADO', details: { mes }, timestamp: FieldValue.serverTimestamp() });
    return { mes, markdown };
}

export const ACOES_GOV = ['gov_obter', 'gov_salvar', 'gov_ficha', 'gov_relatorio', 'gov_relatorio_ver', 'politica_aceitar', 'gov_matriz'];

export async function acoesGovernanca(c: CtxGov, p: Record<string, any>): Promise<unknown> {
    const { db, orgId, uid, nome } = c;
    const ref = db.collection('labConfig').doc(orgId);
    const auditar = (action: string, details: Record<string, unknown>) => db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: FieldValue.serverTimestamp() });
    const soQuemConfigura = () => { if (!c.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" cuida da governança.'); };

    if (p.action === 'politica_aceitar') {
        if (!c.usar) throw new HttpsError('permission-denied', 'Você não tem a atribuição "Usar o assistente".');
        const pol = await lerPolitica(db, orgId);
        if (!pol) return { success: true };
        if (Number(p.versao) !== pol.versao) throw new G.InvalidoGovernanca('A política mudou enquanto você lia. Leia a versão nova.');
        await db.collection(COL_ACEITES).doc(`${orgId}_${uid}`).set({ organization_id: orgId, uid, nome, versao: pol.versao, em: FieldValue.serverTimestamp() });
        await auditar('LABORATORIO_POLITICA_ACEITA', { versao: pol.versao });
        return { success: true };
    }
    if (p.action === 'gov_ficha') {
        if (!c.usar && !c.configurar) throw new HttpsError('permission-denied', 'Você não tem acesso ao assistente.');
        return { markdown: G.fichaMarkdown(await dadosFicha(c)) };
    }
    soQuemConfigura();
    if (p.action === 'gov_obter') {
        const [d, pol, aceites, rels] = await Promise.all([
            ref.get().then((s) => s.data()?.governanca || {}), lerPolitica(db, orgId),
            db.collection(COL_ACEITES).where('organization_id', '==', orgId).select('versao').get(),
            db.collection(COL_RELATORIOS).where('organization_id', '==', orgId).select('mes', 'resumo').get(),
        ]);
        return {
            politica: pol, relatorio_mensal: d.relatorio_mensal === true,
            aceites: pol ? aceites.docs.filter((x) => x.data().versao === pol.versao).length : 0,
            relatorios: rels.docs.map((x) => ({ mes: x.data().mes, resumo: x.data().resumo })).sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 24),
            mes_anterior: G.mesAnterior(new Date()),
        };
    }
    if (p.action === 'gov_salvar') {
        const atual = await lerPolitica(db, orgId);
        const politica = G.politicaNova(atual, p.politica);
        const relatorio_mensal = p.relatorio_mensal === true;
        await ref.set({ governanca: { politica, relatorio_mensal, por: nome, em: FieldValue.serverTimestamp() } }, { merge: true });
        await auditar('LABORATORIO_GOVERNANCA_SALVA', { politica_versao: politica.versao, politica_mudou: politica.versao !== (atual?.versao || 0), relatorio_mensal });
        return { success: true, politica };
    }
    if (p.action === 'gov_relatorio') {
        const mes = G.mesValido(p.mes);
        if (!mes) throw new G.InvalidoGovernanca('Mês inválido (use AAAA-MM).');
        return gerarRelatorio(db, orgId, String(c.org.name || 'Órgão'), mes, { uid, nome });
    }
    if (p.action === 'gov_matriz') {
        const itens = G.matrizConformidade(await dadosConformidade(db, orgId));
        return { itens, resumo: G.resumoMatriz(itens), markdown: G.matrizMarkdown(String(c.org.name || 'Órgão'), new Date().toISOString(), itens) };
    }
    if (p.action === 'gov_relatorio_ver') {
        const s = await db.collection(COL_RELATORIOS).doc(`${orgId}_${G.mesValido(p.mes) || '-'}`).get();
        if (!s.exists) throw new HttpsError('not-found', 'Relatório não encontrado.');
        return { mes: s.data()!.mes, markdown: s.data()!.markdown };
    }
    return undefined;
}

/** Todo dia 1º, às 4h: relatório do mês anterior dos órgãos que ligaram o envio mensal (D6: só se configurado). */
export const laboratorioRelatorioMensal = onSchedule(
    { schedule: '0 4 1 * *', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '512MiB' },
    comRegistro('laboratorioRelatorioMensal', async () => { console.log('laboratorio: relatórios mensais', await relatoriosDoMes(admin.firestore(), new Date())); }),
);

export async function relatoriosDoMes(db: Db, agora: Date): Promise<number> {
    const mes = G.mesAnterior(agora);
    const cfgs = await db.collection('labConfig').where('governanca.relatorio_mensal', '==', true).get();
    let n = 0;
    for (const c of cfgs.docs) {
        try {
            const org = (await db.collection('organizations').doc(c.id).get()).data();
            if (!org) continue;
            await gerarRelatorio(db, c.id, String(org.name || 'Órgão'), mes, { uid: 'sistema', nome: 'Rotina mensal do Laboratório' });
            n++;
        } catch (e) { console.error('laboratorio: relatório mensal', c.id, e); }
    }
    return n;
}
