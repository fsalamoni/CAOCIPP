"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.consultarCentral = consultarCentral;
exports.previaRetomar = previaRetomar;
exports.tarefaParaCancelar = tarefaParaCancelar;
const permissions_1 = require("../shared/permissions");
const laboratorio_1 = require("../shared/laboratorio");
const labAssistente_1 = require("../shared/labAssistente");
const labFerramentas_1 = require("../shared/labFerramentas");
const L = require("../shared/labAcoes");
const C = require("../shared/labCentral");
const ferramentas_1 = require("./ferramentas");
const acoes_1 = require("./acoes");
const acervoDados_1 = require("./acervoDados");
const COL_TAREFAS = 'labTarefas';
const COL_DOCS = 'labDocs';
const acervoTela = async (c, data) => (0, ferramentas_1.chamarTela)(c, (await Promise.resolve().then(() => require('./acervo'))).laboratorioAcervo, data);
const iaTela = async (c, data) => (0, ferramentas_1.chamarTela)(c, (await Promise.resolve().then(() => require('./provedores'))).laboratorioIA, data);
const configTela = async (c, data) => (0, ferramentas_1.chamarTela)(c, (await Promise.resolve().then(() => require('./config'))).laboratorioConfig, data);
const autoTela = async (c, data) => (0, ferramentas_1.chamarTela)(c, (await Promise.resolve().then(() => require('./automacoes'))).laboratorioAutomacoes, data);
/** Recusa da tela vira `null` (a seção some ou diz que a pessoa não vê); erro de verdade sobe. */
const tentar = async (f) => {
    try {
        return await f();
    }
    catch (e) {
        if (e instanceof ferramentas_1.AvisoFerramenta)
            return null;
        throw e;
    }
};
const linkLab = (c, extra = '') => `/Organization?id=${encodeURIComponent(c.orgId)}&tab=laboratorio${extra}`;
const linkConfig = (c, aba) => `/Organization?id=${encodeURIComponent(c.orgId)}&tab=admin&secao=laboratorio&aba=${aba}`;
const brl = (v) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
async function papeis(c) {
    const v = (await c.db.collection('userOrganizations').doc(`${c.uid}_${c.orgId}`).get()).data() || {};
    return { configurar: (0, permissions_1.hasAnyOrgPermission)(v, permissions_1.PERMISSOES_ASSISTENTE), curador: (0, permissions_1.hasOrgPermission)(v, 'acervo_curar') };
}
/** Tarefas que a pessoa vê: as dela; quem configura ou cura vê as do órgão. */
async function tarefasVisiveis(c) {
    const p = await papeis(c);
    const doOrgao = p.configurar || p.curador;
    // ponytail: até 300 tarefas por consulta, sem ordem (a barra some com as antigas); índice por data se o órgão passar disso.
    const q = doOrgao ? c.db.collection(COL_TAREFAS).where('organization_id', '==', c.orgId) : c.db.collection(COL_TAREFAS).where('uid', '==', c.uid);
    const s = await q.limit(300).get();
    return { lista: s.docs.map((d) => (Object.assign({ id: d.id }, d.data()))).filter((t) => t.organization_id === c.orgId), doOrgao };
}
async function contarDocs(c, situacao) {
    return (await c.db.collection(COL_DOCS).where('organization_id', '==', c.orgId).where('ia.situacao', '==', situacao).count().get()).data().count;
}
async function iaAndamento(c, a) {
    const agora = Date.now();
    const { lista, doOrgao } = await tarefasVisiveis(c);
    const recentes = C.tarefasRecentes(lista, agora).filter((t) => (0, labFerramentas_1.casa)(a.texto, `${t.nome} ${t.tipo || 'analise'} ${t.por || ''}`));
    const abertas = recentes.filter((t) => C.andamento(t, agora).faltam > 0);
    const fechadas = recentes.filter((t) => C.andamento(t, agora).faltam === 0).slice(0, 8);
    const lab = (0, laboratorio_1.labDoOrgao)(c.org);
    const partes = [`Agora: ${new Date(agora).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. ${doOrgao ? 'Tarefas da IA de todo o órgão' : 'Suas tarefas da IA (as de outras pessoas só vê quem configura o Laboratório ou cura o acervo)'}.`];
    partes.push(abertas.length
        ? `EM ANDAMENTO (${abertas.length}):\n${abertas.slice(0, 12).map((t) => { const o = C.orientacao(C.andamento(t, agora), t); return `- ${C.linhaTarefa(t, agora, doOrgao)}${o ? `\n  O que fazer: ${o}` : ''}`; }).join('\n')}`
        : 'EM ANDAMENTO: nenhuma tarefa da IA agora.');
    if (fechadas.length)
        partes.push(`TERMINADAS NOS ÚLTIMOS 3 DIAS:\n${fechadas.map((t) => `- ${C.linhaTarefa(t, agora, doOrgao)}`).join('\n')}`);
    if (lab.acervo.ativo) {
        const [fila, proc, lote, erro, feitos] = await Promise.all(['na_fila', 'processando', 'em_lote', 'erro', 'concluido'].map((s) => contarDocs(c, s)));
        const { ia } = await (0, acervoDados_1.lerIAdoAcervo)(c.db, c.orgId);
        partes.push([
            `FILA DO ACERVO (documentos do órgão): ${fila} na fila, ${proc} em análise agora, ${lote} no lote do provedor, ${erro} com erro, ${feitos} com análise concluída.`,
            !ia.leitura && !ia.analise ? 'Atenção: nenhum modelo escolhido em IA do acervo; sem modelo, nada é analisado.' : `Análise automática ao enviar: ${ia.automatico ? 'ligada' : 'desligada'}.`,
            fila + proc > 0 && !abertas.some((t) => C.ehAnalise(t)) ? 'Há documentos na fila sem tarefa visível para você: a fila do servidor os processa a cada poucos minutos.' : '',
            erro > 0 ? 'Para saber o motivo dos erros, consulte ia_erros. Para repor na fila, a ação ia_retomar (se ligada para a pessoa).' : '',
        ].filter(Boolean).join(' '));
    }
    else
        partes.push('O Acervo está desligado neste órgão: não há fila de análise.');
    return { titulo: 'IA do órgão: o que está em andamento', texto: (0, labFerramentas_1.cortar)(partes.join('\n\n')), link: linkLab(c, '&lab=acervo') };
}
async function iaTarefa(c, a) {
    var _a, _b;
    const ref = a.tarefa || a.registro || a.texto;
    const { lista, doOrgao } = await tarefasVisiveis(c);
    const agora = Date.now();
    const cand = C.tarefasRecentes(lista, agora, 30);
    const t = cand.find((x) => x.id === ref) || cand.find((x) => (0, labFerramentas_1.norm)(x.nome) === (0, labFerramentas_1.norm)(ref)) || cand.find((x) => ref && (0, labFerramentas_1.casa)(ref, String(x.nome || '')))
        || (!ref ? cand.find((x) => C.ehAnalise(x)) : undefined);
    if (!t)
        throw new ferramentas_1.AvisoFerramenta(ref ? `Não achei a tarefa "${ref}" entre as que você vê.` : 'Não há tarefa de análise recente que você veja.');
    const partes = [C.linhaTarefa(t, agora, doOrgao)];
    if (C.ehAnalise(t)) {
        const ds = await c.db.collection(COL_DOCS).where('organization_id', '==', c.orgId).where('ia.tarefa_id', '==', t.id).limit(301)
            .select('titulo', 'arquivo.nome', 'pasta.rel', 'ia.situacao', 'ia.erro', 'ia.motivo').get();
        const itens = ds.docs.map((x) => { var _a, _b, _c, _d, _e; const d = x.data(); return { nome: String(((_a = d.pasta) === null || _a === void 0 ? void 0 : _a.rel) || ((_b = d.arquivo) === null || _b === void 0 ? void 0 : _b.nome) || d.titulo || x.id), situacao: String(((_c = d.ia) === null || _c === void 0 ? void 0 : _c.situacao) || ''), erro: String(((_d = d.ia) === null || _d === void 0 ? void 0 : _d.erro) || ((_e = d.ia) === null || _e === void 0 ? void 0 : _e.motivo) || '') }; });
        const por = new Map();
        for (const i of itens)
            por.set(i.situacao, (por.get(i.situacao) || 0) + 1);
        const NOME = { na_fila: 'na fila', processando: 'em análise agora', concluido: 'concluídos', erro: 'com erro', em_lote: 'no lote do provedor', cancelado: 'cancelados' };
        partes.push(`Arquivos da tarefa ainda ligados a ela${ds.size > 300 ? ' (primeiros 300)' : ''}: ${[...por.entries()].map(([k, n]) => `${n} ${NOME[k] || k}`).join(', ') || 'nenhum (os concluídos há mais tempo já se desligaram)'}.`);
        const erros = itens.filter((i) => i.situacao === 'erro');
        if (erros.length) {
            partes.push(`Motivos dos erros:\n${C.agruparMotivos(erros.map((e) => e.erro)).map(([m, n]) => `- ${n}x ${m}`).join('\n')}`);
            partes.push(`Arquivos com erro (até 15):\n${erros.slice(0, 15).map((e) => `- ${e.nome}`).join('\n')}`);
        }
        const fila = itens.filter((i) => i.situacao === 'na_fila' || i.situacao === 'processando');
        if (fila.length)
            partes.push(`Aguardando (até 10):\n${fila.slice(0, 10).map((e) => `- ${e.nome} (${NOME[e.situacao]})`).join('\n')}`);
    }
    const o = C.orientacao(C.andamento(t, agora), t);
    if (o)
        partes.push(`O que fazer: ${o}`);
    const link = ((_a = t.abre) === null || _a === void 0 ? void 0 : _a.tipo) === 'conversa' ? linkLab(c, `&conversa=${t.abre.id}`) : ((_b = t.abre) === null || _b === void 0 ? void 0 : _b.tipo) === 'avaliacao' ? linkConfig(c, 'avaliacao') : linkLab(c, '&lab=acervo');
    return { titulo: `Tarefa da IA: ${t.nome || t.id}`, texto: (0, labFerramentas_1.cortar)(partes.join('\n\n')), link };
}
async function iaErros(c, a) {
    const dias = Math.min(a.dias || 7, 31);
    const p = await papeis(c);
    const partes = [];
    if ((0, laboratorio_1.labDoOrgao)(c.org).acervo.ativo) {
        // Sem ordem (não pede índice novo): amostra de até 200 documentos com erro.
        let q = c.db.collection(COL_DOCS).where('organization_id', '==', c.orgId).where('ia.situacao', '==', 'erro');
        if (!p.curador && !p.configurar)
            q = q.where('enviado_por_uid', '==', c.uid);
        const ds = await q.limit(200).select('titulo', 'arquivo.nome', 'pasta.rel', 'ia.erro', 'ia.motivo', 'excluido').get();
        const itens = ds.docs.map((x) => x.data()).filter((d) => !d.excluido);
        partes.push(itens.length
            ? `DOCUMENTOS DO ACERVO COM ERRO (${itens.length}${ds.size >= 200 ? '+' : ''}${p.curador || p.configurar ? '' : ', enviados por você'}):\nMotivos:\n${C.agruparMotivos(itens.map((d) => { var _a, _b; return String(((_a = d.ia) === null || _a === void 0 ? void 0 : _a.erro) || ((_b = d.ia) === null || _b === void 0 ? void 0 : _b.motivo) || ''); })).map(([m, n]) => `- ${n}x ${m}`).join('\n')}\nExemplos: ${itens.slice(0, 8).map((d) => { var _a, _b; return String(((_a = d.pasta) === null || _a === void 0 ? void 0 : _a.rel) || ((_b = d.arquivo) === null || _b === void 0 ? void 0 : _b.nome) || d.titulo); }).join('; ')}`
            : 'DOCUMENTOS DO ACERVO COM ERRO: nenhum.');
    }
    const uso = await tentar(() => iaTela(c, { action: 'uso' }));
    if (uso) {
        const desde = new Date(Date.now() - dias * 86400000).toISOString();
        const falhas = (uso.linhas || []).filter((l) => l.erro && String(l.em || '') >= desde);
        partes.push(falhas.length
            ? `CHAMADAS A MODELOS COM ERRO nos últimos ${dias} dia(s), neste mês (${falhas.length}):\nPor modelo e motivo:\n${C.agruparMotivos(falhas.map((l) => `${l.modelo}: ${String(l.erro).slice(0, 120)}`), 8).map(([m, n]) => `- ${n}x ${m}`).join('\n')}\nMais recente: ${String(falhas[0].em).slice(0, 16).replace('T', ' ')} UTC.`
            : `CHAMADAS A MODELOS COM ERRO nos últimos ${dias} dia(s): nenhuma.`);
    }
    else
        partes.push('As chamadas com erro de todo o órgão só vê quem tem a atribuição "Configurar o assistente".');
    return { titulo: `IA do órgão: erros recentes (${dias} dias)`, texto: (0, labFerramentas_1.cortar)(partes.join('\n\n')), link: linkConfig(c, 'uso') };
}
async function iaUso(c, a) {
    var _a;
    const mes = /^\d{4}-\d{2}$/.test(String(a.mes || '')) ? String(a.mes) : undefined;
    // A function da tela recusa quem não configura: a recusa vira o aviso dela.
    const [uso, ia] = await Promise.all([iaTela(c, Object.assign({ action: 'uso' }, (mes ? { mes } : {}))), iaTela(c, { action: 'obter' })]);
    const linhas = (uso.linhas || []);
    const soma = (chave) => {
        const m = new Map();
        for (const l of linhas) {
            const k = chave(l) || '(sem valor)';
            const x = m.get(k) || { n: 0, brl: 0 };
            x.n++;
            x.brl += Number(l.custo_brl) || 0;
            m.set(k, x);
        }
        return [...m.entries()].sort((x, y) => y[1].brl - x[1].brl).slice(0, 8).map(([k, v]) => `- ${k}: ${v.n} chamada(s), ${brl(v.brl)}`).join('\n');
    };
    const orc = Number((_a = ia.orcamento) === null || _a === void 0 ? void 0 : _a.mensal_brl) || 0;
    const texto = [
        (0, labFerramentas_1.ficha)([
            ['Mês', uso.mes], ['Chamadas', uso.chamadas], ['Gasto nas chaves do órgão', brl(uso.orgao_brl)], ['Gasto na chave da plataforma', brl(uso.plataforma_brl)],
            ['Orçamento do mês', orc ? `${brl(orc)} (usado ${Math.round((Number(uso.orgao_brl) / orc) * 100)}%)` : 'não definido (sem orçamento, a IA não roda)'],
            ['Chamadas com erro', linhas.filter((l) => l.erro).length],
        ]),
        `Por finalidade:\n${soma((l) => String(l.finalidade || ''))}`,
        `Por modelo:\n${soma((l) => String(l.modelo || ''))}`,
        `Por pessoa:\n${soma((l) => String(l.nome || ''))}`,
    ].join('\n\n');
    return { titulo: `IA do órgão: uso de ${uso.mes}`, texto: (0, labFerramentas_1.cortar)(texto), link: linkConfig(c, 'uso') };
}
async function situacao(c) {
    var _a, _b, _c, _d, _e;
    const [e, labDoc, cfgAcoes, p] = await Promise.all([configTela(c, { action: 'estado' }), c.db.collection('labConfig').doc(c.orgId).get(), (0, acoes_1.lerConfigAcoes)(c.db, c.orgId), papeis(c)]);
    const lab = e.laboratorio;
    const asst = (0, labAssistente_1.configAssistente)((_a = labDoc.data()) === null || _a === void 0 ? void 0 : _a.assistente);
    const { ia } = await (0, acervoDados_1.lerIAdoAcervo)(c.db, c.orgId);
    const modelo = (x) => ((x === null || x === void 0 ? void 0 : x.modelo) ? String(x.modelo) : 'não escolhido');
    const ligadas = L.ACOES.filter((x) => { var _a; return (_a = cfgAcoes[x.id]) === null || _a === void 0 ? void 0 : _a.ligada; });
    const partes = [
        (0, labFerramentas_1.ficha)([
            ['Laboratório', lab.ativo ? 'ligado' : 'desligado'], ['Disponível', e.disponivel ? 'sim' : `não: ${e.motivo}`], ['Fase', e.situacao],
            ['Acervo', lab.acervo.ativo ? 'ligado' : 'desligado'], ['Assistente', lab.assistente.ativo ? 'ligado' : 'desligado'], ['Agente na tela', lab.agente_tela.ativo ? 'ligado' : 'desligado'],
            ['Provedores de IA com chave', e.ia.provedores], ['Modelos marcados', e.ia.modelos], ['Orçamento do mês', e.ia.orcamento ? 'definido' : 'NÃO definido (sem orçamento, a IA não roda)'],
            ['Modelos do assistente', e.ia.assistente_pronto ? 'escolhidos' : 'FALTAM (orquestrador e redator)'],
        ]),
        `Modelos do assistente: orquestrador ${modelo((_b = asst.modelos.orquestrador) === null || _b === void 0 ? void 0 : _b[0])}; redator ${modelo((_c = asst.modelos.redator) === null || _c === void 0 ? void 0 : _c[0])}; pesquisador ${modelo((_d = asst.modelos.pesquisador) === null || _d === void 0 ? void 0 : _d[0])}; crítico ${modelo((_e = asst.modelos.critico) === null || _e === void 0 ? void 0 : _e[0])}.`,
        `IA do acervo: leitura de imagem ${modelo(ia.leitura)}; classificação e ementa ${modelo(ia.analise)}; análise automática ao enviar ${ia.automatico ? 'ligada' : 'desligada'}.`,
        `Ações que o assistente pode fazer, ligadas pelo órgão (${ligadas.length} de ${L.ACOES.length}): ${ligadas.map((x) => `${x.nome}${cfgAcoes[x.id].automatico ? ' (pode rodar no modo automático)' : ''}`).join('; ') || 'nenhuma'}. Ligar e dizer quem pode: Painel Administrativo › Assistente › Ações do assistente.`,
    ];
    if (p.configurar) {
        const autos = await tentar(() => autoTela(c, { action: 'auto_listar' }));
        if (autos)
            partes.push(`Ações automáticas (${autos.automacoes.length}): ${autos.automacoes.slice(0, 15).map((x) => `${x.nome} [${x.ativa ? 'ativa' : 'desligada'}${x.pausada ? `, PAUSADA: ${x.pausada.motivo}` : ''}${x.ultima ? `, última ${String(x.ultima.em).slice(0, 10)} ${x.ultima.status}` : ''}]`).join('; ') || 'nenhuma'}.`);
        const pastas = await c.db.collection('labPastas').where('organization_id', '==', c.orgId).limit(30).get();
        if (pastas.size)
            partes.push(`Pastas da rede e do Drive (${pastas.size}): ${pastas.docs.map((x) => { const d = x.data(); return `${d.nome || d.caminho || x.id}${d.excluida ? ' [excluída]' : ''}${d.ultimo_erro ? ` [erro: ${String(d.ultimo_erro).slice(0, 80)}]` : ''}`; }).join('; ')}.`);
    }
    return { titulo: 'Laboratório: situação no órgão', texto: (0, labFerramentas_1.cortar)(partes.join('\n\n')), link: linkConfig(c, 'modulo') };
}
/** Roda uma operação da central. Recusa da tela e "não achei" voltam como AvisoFerramenta. */
async function consultarCentral(c, op, a, bruto) {
    const b = (bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto : {});
    const extra = { tarefa: typeof b.tarefa === 'string' ? b.tarefa.slice(0, 120) : '', mes: typeof b.mes === 'string' ? b.mes.slice(0, 7) : '' };
    switch (op) {
        case 'ia_andamento': return iaAndamento(c, a);
        case 'ia_tarefa': return iaTarefa(c, Object.assign(Object.assign({}, a), extra));
        case 'ia_erros': return iaErros(c, Object.assign(Object.assign({}, a), { dias: Number(b.dias) > 0 ? a.dias : 7 }));
        case 'ia_uso': return iaUso(c, Object.assign(Object.assign({}, a), extra));
        case 'laboratorio_situacao': return situacao(c);
        default: throw new ferramentas_1.AvisoFerramenta(`A ferramenta "${op}" não existe.`);
    }
}
// ---------------------------------------------------------------- ação: retomar ou pedir a análise
/**
 * Prévia da ação `ia_retomar`: quantos documentos voltam para a fila e a estimativa de custo, pela MESMA function do
 * botão "Analisar com IA" do acervo (`estimar`/`enfileirar`), que confere quem cura o acervo. `erros` escolhe os
 * documentos com erro (até 500); `pendentes`, tudo o que ainda não tem análise.
 */
async function previaRetomar(c, escopo) {
    let data = { escopo: 'pendentes', nome: 'Análise retomada pelo assistente' };
    if (escopo === 'erros') {
        const ds = await c.db.collection(COL_DOCS).where('organization_id', '==', c.orgId).where('ia.situacao', '==', 'erro').limit(500).select('excluido').get();
        const ids = ds.docs.filter((x) => !x.data().excluido).map((x) => x.id);
        if (!ids.length)
            throw new L.InvalidoAcao('Não há documentos com erro para retomar.');
        data = { escopo: 'ids', ids, nome: 'Análise dos documentos com erro (pelo assistente)' };
    }
    const est = await acervoTela(c, Object.assign({ action: 'estimar' }, data));
    if (!est.documentos)
        throw new L.InvalidoAcao('Não há documento esperando análise: nada a retomar.');
    return { data, documentos: Number(est.documentos) || 0, estimativa: Number(est.estimativa_brl) || 0, sem_preco: est.sem_preco === true };
}
/** Tarefa de análise que a pessoa pode cancelar (as dela), pelo id ou pelo nome. */
async function tarefaParaCancelar(c, ref) {
    const agora = Date.now();
    const s = await c.db.collection(COL_TAREFAS).where('uid', '==', c.uid).limit(300).get();
    const minhas = s.docs.map((d) => (Object.assign({ id: d.id }, d.data()))).filter((t) => t.organization_id === c.orgId && C.ehAnalise(t) && C.andamento(t, agora).faltam > 0)
        .sort((x, y) => C.ms(y.criado_em) - C.ms(x.criado_em));
    const t = minhas.find((x) => x.id === ref) || minhas.find((x) => ref && (0, labFerramentas_1.casa)(ref, String(x.nome || ''))) || (minhas.length === 1 ? minhas[0] : undefined);
    if (!t)
        throw new L.InvalidoAcao(minhas.length ? `Mais de uma análise sua está em andamento: ${minhas.slice(0, 5).map((x) => `«${x.nome}»`).join(', ')}. Diga qual.` : 'Você não tem análise em andamento para cancelar (cada pessoa cancela as que pediu).');
    return t;
}
//# sourceMappingURL=central.js.map