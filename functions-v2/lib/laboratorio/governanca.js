"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioRelatorioMensal = exports.ACOES_GOV = exports.lerPolitica = exports.COL_RELATORIOS = exports.COL_ACEITES = void 0;
exports.faltaAceite = faltaAceite;
exports.dadosConformidade = dadosConformidade;
exports.gerarRelatorio = gerarRelatorio;
exports.acoesGovernanca = acoesGovernanca;
exports.relatoriosDoMes = relatoriosDoMes;
// A11: governança do Laboratório (docs/LABORATORIO.md 6.20): política de uso com aceite, ficha do assistente e
// relatório mensal (sob pedido ou, se o órgão ligar, todo dia 1º).
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const rotinas_1 = require("../shared/rotinas");
const G = require("../shared/labGovernanca");
const A = require("../shared/labAssistente");
const L = require("../shared/labAcoes");
const K = require("../shared/labConectores");
const O = require("../shared/labOperacao");
const PJ = require("../shared/labProjetos");
const motor_1 = require("./motor");
const PV = require("../shared/labProvedores");
exports.COL_ACEITES = 'labAceites';
exports.COL_RELATORIOS = 'labRelatorios';
const lerPolitica = async (db, orgId) => {
    var _a, _b;
    const p = (_b = (_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.governanca) === null || _b === void 0 ? void 0 : _b.politica;
    return (p === null || p === void 0 ? void 0 : p.texto) ? { texto: String(p.texto), versao: Number(p.versao) || 1 } : null;
};
exports.lerPolitica = lerPolitica;
/** Motivo para não deixar perguntar (política nova não aceita) ou null. */
async function faltaAceite(db, orgId, uid) {
    const pol = await (0, exports.lerPolitica)(db, orgId);
    if (!pol)
        return null;
    const aceite = (await db.collection(exports.COL_ACEITES).doc(`${orgId}_${uid}`).get()).data();
    return G.precisaAceitar(pol, aceite === null || aceite === void 0 ? void 0 : aceite.versao) ? 'Leia e aceite a política de uso do assistente antes de perguntar (no Laboratório, aba Assistente).' : null;
}
async function dadosFicha(c) {
    var _a, _b, _c, _d, _e, _f;
    const { db, orgId } = c;
    const [cfg, perso, con, acoes, labCfg, orgCfg, autos, rodada, pol] = await Promise.all([
        c.lerConfigAssistente(), c.lerPerso(), c.lerConectores(), c.lerConfigAcoes(),
        db.collection('labConfig').doc(orgId).get().then((s) => s.data() || {}), (0, motor_1.lerConfig)(db, orgId),
        db.collection('labAutomacoes').where('organization_id', '==', orgId).select().get(),
        db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(5).get(),
        (0, exports.lerPolitica)(db, orgId),
    ]);
    const mod = (ms) => ms.map((m) => `${m.provedor}/${m.modelo}`);
    const ultima = rodada.docs.map((d) => d.data()).find((d) => d.status === 'concluida');
    const AV = require('../shared/labAvaliacao');
    return {
        orgao: String(c.org.name || 'Órgão'), gerado_em: new Date().toISOString(),
        nome: cfg.identidade.nome, descricao: cfg.identidade.descricao,
        modelos: A.PAPEIS.map((p) => ({ papel: A.NOME_PAPEL[p], modelos: mod(cfg.modelos[p]) })),
        esforcos: A.ESFORCOS.map((id) => ({ nome: A.NOME_ESFORCO[id], teto_brl: cfg.esforcos[id].teto_brl, critico: cfg.esforcos[id].critico })),
        agentes: perso.agentes.filter((a) => a.ativo).map((a) => ({ nome: a.nome, descricao: a.descricao, modelos: mod(a.modelos) })),
        skills: perso.skills.filter((s) => s.ativo).map((s) => s.nome), pipelines: perso.pipelines.filter((p) => p.ativo).map((p) => p.nome), perfis: perso.perfis.map((f) => f.nome),
        conectores: K.conectoresProntos(con).map((k) => K.NOME_CONECTOR[k]),
        acoes: L.ACOES.filter((a) => { var _a; return (_a = acoes[a.id]) === null || _a === void 0 ? void 0 : _a.ligada; }).map((a) => ({ nome: a.nome, automatico: acoes[a.id].automatico && !a.irreversivel })),
        automacoes: autos.size, orcamento_mensal_brl: ((_a = orgCfg.orcamento) === null || _a === void 0 ? void 0 : _a.mensal_brl) ? Number(orgCfg.orcamento.mensal_brl) : null,
        retencao_dias: O.diasDeConversa(labCfg.retencao), memoria_pessoal: PJ.configMemoria(labCfg.memoria).pessoal,
        cache_respostas: cfg.cache_respostas, cache_semantico: cfg.cache_semantico, politica_versao: (_b = pol === null || pol === void 0 ? void 0 : pol.versao) !== null && _b !== void 0 ? _b : null,
        avaliacao: ultima ? { nome: String(ultima.nome), nota_media: AV.resumoRodada(ultima.casos || []).nota_media, em: ((_f = (_d = (_c = ultima.criada_em) === null || _c === void 0 ? void 0 : _c.toDate) === null || _d === void 0 ? void 0 : (_e = _d.call(_c)).toISOString) === null || _f === void 0 ? void 0 : _f.call(_e)) || null } : null,
        // B3: onde cada modelo em uso trata os dados (declaração do modelo, do servidor do órgão ou país da sede).
        tratamento: {
            regra: PV.NOME_RESIDENCIA[orgCfg.residencia || 'livre'],
            provedores: [...new Map(A.PAPEIS.flatMap((p) => cfg.modelos[p]).map((m) => [`${m.provedor}/${m.modelo}`, m])).values()].map((m) => {
                var _a, _b;
                const t = PV.TRATAMENTO[m.provedor];
                const br = PV.noBrasil(m.provedor, PV.modeloDoCadastro(m.provedor, m.modelo), (_a = orgCfg.provedores[m.provedor]) === null || _a === void 0 ? void 0 : _a.no_brasil);
                return `${((_b = PV.PROVEDORES[m.provedor]) === null || _b === void 0 ? void 0 : _b.nome) || m.provedor} / ${m.modelo}: ${br ? 'tratamento declarado no Brasil' : (PV.NOME_PAIS[(t === null || t === void 0 ? void 0 : t.pais) || ''] || 'país não declarado')}${!br && (t === null || t === void 0 ? void 0 : t.nota) ? ` (${t.nota})` : ''}`;
            }),
        },
    };
}
/** B7: dados da matriz de conformidade, lidos da configuração em vigor do órgão. */
async function dadosConformidade(db, orgId) {
    var _a, _b, _c, _d, _e, _f, _g;
    const [labCfg, orgCfg, autos, rodada, pol] = await Promise.all([
        db.collection('labConfig').doc(orgId).get().then((s) => s.data() || {}), (0, motor_1.lerConfig)(db, orgId),
        db.collection('labAutomacoes').where('organization_id', '==', orgId).where('ativa', '==', true).select().get(),
        db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(10).get(),
        (0, exports.lerPolitica)(db, orgId),
    ]);
    const cfg = A.configAssistente(labCfg.assistente);
    const acoes = L.configAcoesLimpa((_a = labCfg.acoes) === null || _a === void 0 ? void 0 : _a.itens);
    const AV = require('../shared/labAvaliacao');
    const QA = require('../shared/labQualidade');
    const ultima = rodada.docs.map((d) => d.data()).find((d) => d.status === 'concluida' && !d.de_otimizacao);
    const emUso = [...new Map(A.PAPEIS.flatMap((p) => cfg.modelos[p]).map((m) => [`${m.provedor}/${m.modelo}`, m])).values()];
    return {
        conferencia: cfg.conferencia, critico: A.ESFORCOS.some((id) => cfg.esforcos[id].critico) && cfg.modelos.critico.length > 0,
        orcamento_mensal_brl: ((_b = orgCfg.orcamento) === null || _b === void 0 ? void 0 : _b.mensal_brl) ? Number(orgCfg.orcamento.mensal_brl) : null,
        residencia: PV.residenciaDe(orgCfg.residencia),
        fora_do_brasil: emUso.filter((m) => { var _a; return !PV.noBrasil(m.provedor, PV.modeloDoCadastro(m.provedor, m.modelo), (_a = orgCfg.provedores[m.provedor]) === null || _a === void 0 ? void 0 : _a.no_brasil); }).map((m) => { var _a; return `${((_a = PV.PROVEDORES[m.provedor]) === null || _a === void 0 ? void 0 : _a.nome) || m.provedor} / ${m.modelo}`; }),
        acoes_ligadas: L.ACOES.filter((a) => { var _a; return (_a = acoes[a.id]) === null || _a === void 0 ? void 0 : _a.ligada; }).length,
        acoes_automaticas: L.ACOES.filter((a) => { var _a; return ((_a = acoes[a.id]) === null || _a === void 0 ? void 0 : _a.ligada) && acoes[a.id].automatico && !a.irreversivel; }).length,
        automacoes_ativas: autos.size,
        conectores: K.conectoresProntos(K.configConectores(labCfg.conectores)).length,
        restrito_ia: ((_c = labCfg.ferramentas) === null || _c === void 0 ? void 0 : _c.restrito) === true,
        politica_versao: (_d = pol === null || pol === void 0 ? void 0 : pol.versao) !== null && _d !== void 0 ? _d : null,
        retencao_dias: O.diasDeConversa(labCfg.retencao), memoria_pessoal: PJ.configMemoria(labCfg.memoria).pessoal,
        avaliacao: ultima ? { nome: String(ultima.nome), nota_media: AV.resumoRodada(ultima.casos || []).nota_media, dias: Math.floor((Date.now() - (((_f = (_e = ultima.criada_em) === null || _e === void 0 ? void 0 : _e.toMillis) === null || _f === void 0 ? void 0 : _f.call(_e)) || 0)) / 86400000) } : null,
        qualidade_ligada: QA.configQualidade(labCfg.qualidade).ligada, relatorio_mensal: ((_g = labCfg.governanca) === null || _g === void 0 ? void 0 : _g.relatorio_mensal) === true,
    };
}
/** Monta, guarda e audita o relatório de um mês. */
async function gerarRelatorio(db, orgId, orgNome, mes, por) {
    var _a, _b, _c, _d, _e;
    const [a, m] = mes.split('-').map(Number);
    const ini = new Date(Date.UTC(a, m - 1, 1, 3));
    const fim = new Date(Date.UTC(a, m, 1, 3)); // meia-noite em Brasília
    const [mensal, uso, audit, aceites, rodadas, pol] = await Promise.all([
        db.collection('labUsoMensal').doc(`${orgId}_${mes}`).get().then((s) => s.data() || {}),
        // ponytail: até 20 mil chamadas por mês lidas aqui; paginar se algum órgão passar disso.
        db.collection('labUso').where('organization_id', '==', orgId).where('mes', '==', mes).select('finalidade', 'custo_brl', 'economia_brl', 'erro', 'uid').limit(20000).get(),
        db.collection('auditLogs').where('organization_id', '==', orgId).where('timestamp', '>=', ini).where('timestamp', '<', fim).select('action', 'details').limit(20000).get(),
        db.collection(exports.COL_ACEITES).where('organization_id', '==', orgId).select('versao').get(),
        db.collection('labAvalRodadas').where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(20).get(),
        (0, exports.lerPolitica)(db, orgId),
    ]);
    const AV = require('../shared/labAvaliacao');
    const porFin = new Map();
    let custo = 0;
    let economia = 0;
    let erros = 0;
    for (const d of uso.docs.map((x) => x.data())) {
        const f = String(d.finalidade || 'outra');
        const x = porFin.get(f) || { chamadas: 0, custo_brl: 0 };
        x.chamadas++;
        x.custo_brl += Number(d.custo_brl) || 0;
        porFin.set(f, x);
        custo += Number(d.custo_brl) || 0;
        economia += Number(d.economia_brl) || 0;
        if (d.erro)
            erros++;
    }
    const turnosDias = Object.values((mensal.turnos || {}));
    const pessoas = new Set(turnosDias.flatMap((d) => Object.keys(d)));
    const acoes = {};
    const conectores = {};
    for (const d of audit.docs.map((x) => x.data())) {
        if (String(d.action).startsWith('LABORATORIO_ACAO_'))
            acoes[d.action] = (acoes[d.action] || 0) + 1;
        if (d.action === 'LABORATORIO_CONECTOR_USADO') {
            const k = K.NOME_CONECTOR[(_a = d.details) === null || _a === void 0 ? void 0 : _a.conector] || String(((_b = d.details) === null || _b === void 0 ? void 0 : _b.conector) || 'outro');
            conectores[k] = (conectores[k] || 0) + 1;
        }
    }
    const dados = {
        orgao: orgNome, mes, gerado_em: new Date().toISOString(),
        turnos: turnosDias.reduce((s, d) => s + Object.values(d).reduce((t, n) => t + (Number(n) || 0), 0), 0), pessoas: pessoas.size,
        custo_brl: custo, economia_brl: economia, chamadas: uso.size, erros,
        por_finalidade: [...porFin.entries()].map(([finalidade, x]) => (Object.assign({ finalidade }, x))).sort((p, q) => q.custo_brl - p.custo_brl),
        uteis: Number((_c = mensal.avaliacoes) === null || _c === void 0 ? void 0 : _c.uteis) || 0, nao_uteis: Number((_d = mensal.avaliacoes) === null || _d === void 0 ? void 0 : _d.nao_uteis) || 0,
        acoes, conectores, aceites: aceites.docs.filter((d) => pol && d.data().versao === pol.versao).length, politica_versao: (_e = pol === null || pol === void 0 ? void 0 : pol.versao) !== null && _e !== void 0 ? _e : null,
        avaliacoes: rodadas.docs.map((d) => d.data()).filter((d) => { var _a, _b, _c, _d; return d.status === 'concluida' && ((_b = (_a = d.criada_em) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) >= ini && ((_d = (_c = d.criada_em) === null || _c === void 0 ? void 0 : _c.toDate) === null || _d === void 0 ? void 0 : _d.call(_c)) < fim; })
            .map((d) => ({ nome: String(d.nome), nota_media: AV.resumoRodada(d.casos || []).nota_media })),
        matriz: G.matrizConformidade(await dadosConformidade(db, orgId)),
    };
    const markdown = G.relatorioMarkdown(dados);
    await db.collection(exports.COL_RELATORIOS).doc(`${orgId}_${mes}`).set({ organization_id: orgId, mes, markdown, resumo: { turnos: dados.turnos, pessoas: dados.pessoas, custo_brl: +custo.toFixed(6), erros, uteis: dados.uteis, nao_uteis: dados.nao_uteis }, por: por.nome, em: firestore_1.FieldValue.serverTimestamp() });
    await db.collection('auditLogs').add({ organization_id: orgId, user_id: por.uid, user_name: por.nome, action: 'LABORATORIO_RELATORIO_GERADO', details: { mes }, timestamp: firestore_1.FieldValue.serverTimestamp() });
    return { mes, markdown };
}
exports.ACOES_GOV = ['gov_obter', 'gov_salvar', 'gov_ficha', 'gov_relatorio', 'gov_relatorio_ver', 'politica_aceitar', 'gov_matriz'];
async function acoesGovernanca(c, p) {
    const { db, orgId, uid, nome } = c;
    const ref = db.collection('labConfig').doc(orgId);
    const auditar = (action, details) => db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: firestore_1.FieldValue.serverTimestamp() });
    const soQuemConfigura = () => { if (!c.configurar)
        throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" cuida da governança.'); };
    if (p.action === 'politica_aceitar') {
        if (!c.usar)
            throw new https_1.HttpsError('permission-denied', 'Você não tem a atribuição "Usar o assistente".');
        const pol = await (0, exports.lerPolitica)(db, orgId);
        if (!pol)
            return { success: true };
        if (Number(p.versao) !== pol.versao)
            throw new G.InvalidoGovernanca('A política mudou enquanto você lia. Leia a versão nova.');
        await db.collection(exports.COL_ACEITES).doc(`${orgId}_${uid}`).set({ organization_id: orgId, uid, nome, versao: pol.versao, em: firestore_1.FieldValue.serverTimestamp() });
        await auditar('LABORATORIO_POLITICA_ACEITA', { versao: pol.versao });
        return { success: true };
    }
    if (p.action === 'gov_ficha') {
        if (!c.usar && !c.configurar)
            throw new https_1.HttpsError('permission-denied', 'Você não tem acesso ao assistente.');
        return { markdown: G.fichaMarkdown(await dadosFicha(c)) };
    }
    soQuemConfigura();
    if (p.action === 'gov_obter') {
        const [d, pol, aceites, rels] = await Promise.all([
            ref.get().then((s) => { var _a; return ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.governanca) || {}; }), (0, exports.lerPolitica)(db, orgId),
            db.collection(exports.COL_ACEITES).where('organization_id', '==', orgId).select('versao').get(),
            db.collection(exports.COL_RELATORIOS).where('organization_id', '==', orgId).select('mes', 'resumo').get(),
        ]);
        return {
            politica: pol, relatorio_mensal: d.relatorio_mensal === true,
            aceites: pol ? aceites.docs.filter((x) => x.data().versao === pol.versao).length : 0,
            relatorios: rels.docs.map((x) => ({ mes: x.data().mes, resumo: x.data().resumo })).sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 24),
            mes_anterior: G.mesAnterior(new Date()),
        };
    }
    if (p.action === 'gov_salvar') {
        const atual = await (0, exports.lerPolitica)(db, orgId);
        const politica = G.politicaNova(atual, p.politica);
        const relatorio_mensal = p.relatorio_mensal === true;
        await ref.set({ governanca: { politica, relatorio_mensal, por: nome, em: firestore_1.FieldValue.serverTimestamp() } }, { merge: true });
        await auditar('LABORATORIO_GOVERNANCA_SALVA', { politica_versao: politica.versao, politica_mudou: politica.versao !== ((atual === null || atual === void 0 ? void 0 : atual.versao) || 0), relatorio_mensal });
        return { success: true, politica };
    }
    if (p.action === 'gov_relatorio') {
        const mes = G.mesValido(p.mes);
        if (!mes)
            throw new G.InvalidoGovernanca('Mês inválido (use AAAA-MM).');
        return gerarRelatorio(db, orgId, String(c.org.name || 'Órgão'), mes, { uid, nome });
    }
    if (p.action === 'gov_matriz') {
        const itens = G.matrizConformidade(await dadosConformidade(db, orgId));
        return { itens, resumo: G.resumoMatriz(itens), markdown: G.matrizMarkdown(String(c.org.name || 'Órgão'), new Date().toISOString(), itens) };
    }
    if (p.action === 'gov_relatorio_ver') {
        const s = await db.collection(exports.COL_RELATORIOS).doc(`${orgId}_${G.mesValido(p.mes) || '-'}`).get();
        if (!s.exists)
            throw new https_1.HttpsError('not-found', 'Relatório não encontrado.');
        return { mes: s.data().mes, markdown: s.data().markdown };
    }
    return undefined;
}
/** Todo dia 1º, às 4h: relatório do mês anterior dos órgãos que ligaram o envio mensal (D6: só se configurado). */
exports.laboratorioRelatorioMensal = (0, scheduler_1.onSchedule)({ schedule: '0 4 1 * *', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 540, memory: '512MiB' }, (0, rotinas_1.comRegistro)('laboratorioRelatorioMensal', async () => { console.log('laboratorio: relatórios mensais', await relatoriosDoMes(admin.firestore(), new Date())); }));
async function relatoriosDoMes(db, agora) {
    const mes = G.mesAnterior(agora);
    const cfgs = await db.collection('labConfig').where('governanca.relatorio_mensal', '==', true).get();
    let n = 0;
    for (const c of cfgs.docs) {
        try {
            const org = (await db.collection('organizations').doc(c.id).get()).data();
            if (!org)
                continue;
            await gerarRelatorio(db, c.id, String(org.name || 'Órgão'), mes, { uid: 'sistema', nome: 'Rotina mensal do Laboratório' });
            n++;
        }
        catch (e) {
            console.error('laboratorio: relatório mensal', c.id, e);
        }
    }
    return n;
}
//# sourceMappingURL=governanca.js.map