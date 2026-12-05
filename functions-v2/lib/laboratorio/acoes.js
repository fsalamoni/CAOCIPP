"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unidadesDa = unidadesDa;
exports.lerConfigAcoes = lerConfigAcoes;
exports.membrosDo = membrosDo;
exports.prepararProposta = prepararProposta;
exports.executarProposta = executarProposta;
exports.desfazerProposta = desfazerProposta;
exports.resumoProposta = resumoProposta;
const crypto_1 = require("crypto");
const https_1 = require("firebase-functions/v2/https");
const vinculo_1 = require("../shared/vinculo");
const labFerramentas_1 = require("../shared/labFerramentas");
const labFontes_1 = require("../shared/labFontes");
const L = require("../shared/labAcoes");
const ferramentas_1 = require("./ferramentas");
const FNS = {
    secretariaProcesso: async () => (await Promise.resolve().then(() => require('../secretaria/processos'))).secretariaProcesso,
    secretariaDocumento: async () => (await Promise.resolve().then(() => require('../secretaria/documentos'))).secretariaDocumento,
    updateProcess: async () => (await Promise.resolve().then(() => require('../processes/update'))).updateProcess,
    updateExpediente: async () => (await Promise.resolve().then(() => require('../expedientes/update'))).updateExpediente,
    updateParceria: async () => (await Promise.resolve().then(() => require('../parcerias/update'))).updateParceria,
    laboratorioAcervo: async () => (await Promise.resolve().then(() => require('./acervo'))).laboratorioAcervo,
};
const FN_QUADRO = { consultas: 'updateProcess', expedientes: 'updateExpediente', parcerias: 'updateParceria' };
const ABA = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
/** Unidades em que a pessoa está lotada (para a atribuição por unidade). */
async function unidadesDa(db, orgId, uid) {
    const s = await db.collection('secUnidades').where('organization_id', '==', orgId).where('membros_uids', 'array-contains', uid).get();
    return s.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => d.id);
}
async function lerConfigAcoes(db, orgId) {
    var _a, _b;
    return L.configAcoesLimpa((_b = (_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.acoes) === null || _b === void 0 ? void 0 : _b.itens);
}
/** Membros ativos do órgão (uid e nome; nunca e-mail). */
async function membrosDo(db, orgId) {
    const s = await db.collection('userOrganizations').where('organization_id', '==', orgId).get();
    return s.docs.map((d) => d.data()).filter((x) => !(0, vinculo_1.vinculoBloqueado)(x) && x.user_id)
        .map((x) => ({ uid: String(x.user_id), nome: String(x.user_name || 'Membro') }));
}
/** Uma pessoa do órgão pelo nome (igual primeiro; depois a única que contém as palavras). */
function acharPessoa(membros, q) {
    const iguais = membros.filter((m) => (0, labFerramentas_1.norm)(m.nome) === (0, labFerramentas_1.norm)(q));
    if (iguais.length === 1)
        return iguais[0];
    const parecidos = membros.filter((m) => (0, labFerramentas_1.casa)(q, m.nome));
    if (parecidos.length === 1)
        return parecidos[0];
    throw new L.InvalidoAcao(parecidos.length ? `Mais de uma pessoa combina com "${q}": ${parecidos.slice(0, 5).map((m) => m.nome).join(', ')}. Diga o nome completo.` : `Não achei "${q}" entre os membros do órgão.`);
}
const comNome = (c) => (Object.assign(Object.assign({}, c), { nome: c.rotulo || `${c.nome} (pelo assistente)` }));
/** Chama a function da tela com quem comandou; erro da tela vira a mensagem dela. */
async function chamar(c, ch) {
    const fn = await FNS[ch.fn]();
    const data = JSON.parse(JSON.stringify(ch.data)); // a function da tela pode mexer no objeto (ex.: apagar campos protegidos)
    try {
        return await fn.run({ data: Object.assign({ organizationId: c.orgId }, data), auth: { uid: c.uid, token: { name: c.nome } }, rawRequest: {}, acceptsStreaming: false });
    }
    catch (e) {
        if (e instanceof https_1.HttpsError)
            throw new ferramentas_1.AvisoFerramenta(e.message);
        throw e;
    }
}
const txt = (v) => (v === true ? 'sim' : v === false ? 'não' : v === null || v === undefined ? '' : String(v));
const item = (registro, rotulo, link) => ({ registro, rotulo, link, mudancas: [], situacao: 'pendente', chamada: null, desfazer: null });
// ---------------------------------------------------------------- prévia
async function itemPE(c, acao, a, ref, membros) {
    var _a;
    const id = await (0, ferramentas_1.idDoProcesso)(c, ref);
    const r = await (0, ferramentas_1.pe)(c, { action: 'obter', id });
    const p = r.processo;
    if (p.sigilo === 'restrito' && !c.restrito)
        throw new ferramentas_1.AvisoFerramenta(`O processo ${p.numero} tem sigilo restrito: o órgão não liberou o envio dele à IA.`);
    const it = item(id, `Processo ${p.numero}`, (0, ferramentas_1.linkPE)(c, id));
    const v = typeof p.version === 'number' ? { version: p.version } : {};
    const proc = (data) => ({ fn: 'secretariaProcesso', data: Object.assign({ id }, data) });
    const nomeDe = async (uid) => { var _a; return (uid ? ((_a = (await membros()).find((m) => m.uid === uid)) === null || _a === void 0 ? void 0 : _a.nome) || 'outra pessoa' : '(ninguém)'); };
    switch (acao.id) {
        case 'pe_atribuir': {
            const alvo = a.pessoa ? acharPessoa(await membros(), a.pessoa) : null;
            if (((alvo === null || alvo === void 0 ? void 0 : alvo.uid) || null) === (p.responsavel_uid || null))
                throw new L.InvalidoAcao(`${it.rotulo} já está com ${(alvo === null || alvo === void 0 ? void 0 : alvo.nome) || 'ninguém'}.`);
            it.mudancas.push({ campo: 'Responsável', antes: await nomeDe(p.responsavel_uid), depois: (alvo === null || alvo === void 0 ? void 0 : alvo.nome) || '(ninguém)' });
            it.chamada = proc(Object.assign({ action: 'atribuir', responsavel_uid: (alvo === null || alvo === void 0 ? void 0 : alvo.uid) || null }, v));
            it.desfazer = proc({ action: 'atribuir', responsavel_uid: p.responsavel_uid || null });
            break;
        }
        case 'pe_urgencia': {
            if (a.urgente === (p.urgente === true))
                throw new L.InvalidoAcao(`${it.rotulo} ${a.urgente ? 'já é urgente' : 'não está marcado como urgente'}.`);
            it.mudancas.push({ campo: 'Urgente', antes: p.urgente ? 'sim' : 'não', depois: a.urgente ? 'sim' : 'não' });
            it.chamada = proc(Object.assign({ action: 'urgencia', urgente: a.urgente, motivo: a.motivo }, v));
            it.desfazer = proc({ action: 'urgencia', urgente: !a.urgente, motivo: 'Ação do assistente desfeita.' });
            break;
        }
        case 'pe_minuta': {
            if (p.documentos_desligados)
                throw new L.InvalidoAcao('Neste processo a redação de documentos está desligada pelo órgão.');
            it.mudancas.push({ campo: 'Nova minuta', antes: '', depois: `${a.titulo}${a.tipo ? ` (${a.tipo})` : ''}` });
            it.texto = a.texto.slice(0, 20000);
            it.chamada = { fn: 'secretariaDocumento', data: { action: 'criarMinuta', processoId: id, titulo: a.titulo, tipo: a.tipo || 'Documento', conteudo: L.docDoTexto(a.texto) } };
            break;
        }
        case 'pe_pendencia':
            it.mudancas.push({ campo: 'Pendência para o decisor', antes: '', depois: a.descricao });
            it.chamada = proc(Object.assign({ action: 'abrirPendencia', descricao: a.descricao }, v));
            break;
        case 'pe_avancar_fase': {
            const fases = (p.fases || []);
            const alvo = a.fase ? fases.find((f) => f.id === a.fase) || fases.find((f) => (0, labFerramentas_1.norm)(f.nome) === (0, labFerramentas_1.norm)(a.fase)) || fases.find((f) => (0, labFerramentas_1.casa)(a.fase, String(f.nome || ''))) : null;
            if (a.fase && !alvo)
                throw new L.InvalidoAcao(`O rito de ${it.rotulo} não tem a fase "${a.fase}". Fases: ${fases.map((f) => f.nome).join(', ')}.`);
            it.mudancas.push({ campo: 'Fase', antes: String(p.fase_nome || p.fase_atual || ''), depois: alvo ? String(alvo.nome) : 'a seguinte do rito' });
            it.chamada = proc(Object.assign(Object.assign(Object.assign({ action: 'avancarFase' }, (alvo ? { fase_id: alvo.id } : {})), (a.motivo ? { motivo: a.motivo } : {})), v));
            break;
        }
        case 'pe_tramitar': {
            const us = (await c.db.collection('secUnidades').where('organization_id', '==', c.orgId).get()).docs
                .map((d) => (Object.assign({ id: d.id }, d.data()))).filter((u) => u.ativa !== false && !u.excluida);
            const igual = us.filter((u) => (0, labFerramentas_1.norm)(u.nome) === (0, labFerramentas_1.norm)(a.unidade));
            const parecidas = igual.length ? igual : us.filter((u) => (0, labFerramentas_1.casa)(a.unidade, String(u.nome || '')));
            if (parecidas.length !== 1)
                throw new L.InvalidoAcao(parecidas.length ? `Mais de uma unidade combina com "${a.unidade}": ${parecidas.slice(0, 5).map((u) => u.nome).join(', ')}.` : `Não achei a unidade "${a.unidade}".`);
            const atual = ((_a = us.find((u) => u.id === p.unidade_atual)) === null || _a === void 0 ? void 0 : _a.nome) || '';
            it.mudancas.push({ campo: 'Unidade', antes: String(atual), depois: String(parecidas[0].nome) });
            it.chamada = proc(Object.assign(Object.assign({ action: 'tramitar', unidade_destino: parecidas[0].id }, (a.motivo ? { motivo: a.motivo } : {})), v));
            break;
        }
        default: throw new L.InvalidoAcao('Ação desconhecida.');
    }
    if (p.status && p.status !== 'em_tramitacao' && acao.id !== 'pe_minuta')
        it.mudancas.push({ campo: 'Atenção', antes: '', depois: `processo ${labFontes_1.NOME_SITUACAO_PE[p.status] || p.status}` });
    return it;
}
async function itemQuadro(c, q, a, ref, membros) {
    var _a, _b, _c;
    const { id, d } = await (0, ferramentas_1.acharRegistro)(c, q, ref);
    const it = item(id, `${{ consultas: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria' }[q]} ${(0, ferramentas_1.numeroDo)(q, d)}`, (0, ferramentas_1.linkAba)(c, ABA[q], id));
    const changes = {};
    const antes = {};
    for (const [k, v] of Object.entries(a.campos)) {
        if (k === 'responsavel') {
            const alvo = String(v) ? acharPessoa(await membros(), String(v)) : null;
            if (((alvo === null || alvo === void 0 ? void 0 : alvo.uid) || '') === String(d.responsible_user_id || ''))
                continue;
            it.mudancas.push({ campo: 'Responsável', antes: txt(d.responsible_user_name) || '(ninguém)', depois: (alvo === null || alvo === void 0 ? void 0 : alvo.nome) || '(ninguém)' });
            Object.assign(changes, { responsible_user_id: (alvo === null || alvo === void 0 ? void 0 : alvo.uid) || '', responsible_user_name: (alvo === null || alvo === void 0 ? void 0 : alvo.nome) || '' });
            Object.assign(antes, { responsible_user_id: (_a = d.responsible_user_id) !== null && _a !== void 0 ? _a : '', responsible_user_name: (_b = d.responsible_user_name) !== null && _b !== void 0 ? _b : '' });
            continue;
        }
        const atual = (_c = d[k]) !== null && _c !== void 0 ? _c : (typeof v === 'boolean' ? false : '');
        if (txt(atual) === txt(v))
            continue;
        it.mudancas.push({ campo: L.CAMPOS[q][k], antes: txt(atual), depois: txt(v) });
        changes[k] = v;
        antes[k] = atual;
    }
    if (!it.mudancas.length)
        throw new L.InvalidoAcao(`${it.rotulo}: nada muda (os valores já são esses).`);
    it.chamada = { fn: FN_QUADRO[q], data: { id, changes } };
    it.desfazer = { fn: FN_QUADRO[q], data: { id, changes: antes } };
    return it;
}
/**
 * 6.71: ações sobre a IA do órgão. A prévia diz quantos documentos entram e a estimativa de custo; executar chama a
 * mesma ação do botão do acervo (`enfileirar`, `tarefa_cancelar`), que confere de novo quem pode.
 */
async function itemLab(c, acao, a) {
    const { previaRetomar, tarefaParaCancelar } = await Promise.resolve().then(() => require('./central'));
    const link = `/Organization?id=${encodeURIComponent(c.orgId)}&tab=laboratorio&lab=acervo`;
    if (acao.id === 'ia_cancelar') {
        const t = await tarefaParaCancelar(c, a.tarefa);
        const it = item(t.id, `Análise «${t.nome || t.id}»`, link);
        const faltam = Math.max(0, (Number(t.total) || 0) - (Number(t.feitos) || 0) - (Number(t.erros) || 0) - (Number(t.cancelados) || 0));
        it.mudancas.push({ campo: 'Documentos que ainda esperam', antes: `${faltam} na fila ou em análise`, depois: 'cancelados (o que já está em análise termina)' });
        it.chamada = { fn: 'laboratorioAcervo', data: { action: 'tarefa_cancelar', id: t.id } };
        return it;
    }
    const p = await previaRetomar(c, a.escopo);
    const it = item(a.escopo, a.escopo === 'erros' ? 'Documentos do acervo com erro' : 'Documentos do acervo sem análise', link);
    it.mudancas.push({ campo: 'Fila da IA', antes: `${p.documentos} documento(s) parado(s)`, depois: 'de volta à fila de análise' });
    it.mudancas.push({ campo: 'Custo estimado', antes: '', depois: p.sem_preco ? 'sem preço cadastrado para o modelo (não dá para estimar)' : `R$ ${p.estimativa.toFixed(2).replace('.', ',')}` });
    it.chamada = { fn: 'laboratorioAcervo', data: Object.assign({ action: 'enfileirar' }, p.data) };
    return it;
}
/** Monta a proposta: um item por registro, com o que muda. Registro que não dá vira item inválido (fica fora da execução). */
async function prepararProposta(c, acao, a) {
    let cache = null;
    const membros = async () => (cache || (cache = await membrosDo(c.db, c.orgId)));
    const itens = [];
    for (const ref of a.registros) {
        try {
            itens.push(acao.modulo === 'laboratorio' ? await itemLab(c, acao, a) : acao.modulo === 'processo_eletronico' ? await itemPE(c, acao, a, ref, membros) : await itemQuadro(c, acao.modulo, a, ref, membros));
        }
        catch (e) {
            if (!(e instanceof L.InvalidoAcao || e instanceof ferramentas_1.AvisoFerramenta))
                throw e;
            if (a.registros.length === 1)
                throw e;
            itens.push(Object.assign(Object.assign({}, item(ref, ref, '')), { situacao: 'invalido', erro: e.message }));
        }
    }
    if (!itens.some((x) => x.situacao === 'pendente'))
        throw new L.InvalidoAcao(`Nenhum dos registros pode receber "${acao.nome}": ${itens.map((x) => `${x.rotulo}: ${x.erro}`).join('; ')}`);
    return {
        id: (0, crypto_1.randomBytes)(6).toString('hex'), acao: acao.id, nome: acao.nome, modulo: acao.modulo, irreversivel: acao.irreversivel, reversivel: acao.reversivel,
        situacao: 'pendente', itens, criada_em: new Date().toISOString(),
    };
}
// ---------------------------------------------------------------- execução
/** Executa os itens pendentes, um a um, pela function da tela. Devolve a proposta atualizada. */
async function executarProposta(c, p) {
    const cc = comNome(c);
    const itens = [];
    for (const it of p.itens) {
        if (it.situacao !== 'pendente' || !it.chamada) {
            itens.push(it);
            continue;
        }
        try {
            const r = await chamar(cc, it.chamada);
            const desfazer = p.acao === 'pe_minuta' && (r === null || r === void 0 ? void 0 : r.id)
                ? { fn: 'secretariaDocumento', data: { action: 'excluirMinuta', processoId: it.registro, docId: String(r.id) } }
                : it.desfazer;
            itens.push(Object.assign(Object.assign({}, it), { situacao: 'feito', feito_em: new Date().toISOString(), desfazer: p.reversivel ? desfazer : null }));
        }
        catch (e) {
            if (!(e instanceof ferramentas_1.AvisoFerramenta))
                throw e;
            itens.push(Object.assign(Object.assign({}, it), { situacao: 'erro', erro: e.message }));
        }
    }
    const feitos = itens.filter((x) => x.situacao === 'feito').length;
    const tentados = itens.filter((x) => x.situacao === 'feito' || x.situacao === 'erro').length;
    return Object.assign(Object.assign({}, p), { itens, situacao: feitos === tentados && feitos ? 'executada' : feitos ? 'parcial' : 'erro', executada_em: new Date().toISOString() });
}
/** Desfaz os itens feitos há menos de 24 horas (todos ou um). */
async function desfazerProposta(c, p, so) {
    const cc = comNome(c);
    const agora = Date.now();
    const erros = [];
    let feitos = 0;
    const itens = [];
    for (let i = 0; i < p.itens.length; i++) {
        const it = p.itens[i];
        if ((so !== null && so !== i) || it.situacao !== 'feito' || !it.desfazer || !L.podeDesfazer(it.feito_em, agora)) {
            itens.push(it);
            continue;
        }
        try {
            await chamar(cc, it.desfazer);
            itens.push(Object.assign(Object.assign({}, it), { situacao: 'desfeito' }));
            feitos++;
        }
        catch (e) {
            if (!(e instanceof ferramentas_1.AvisoFerramenta))
                throw e;
            erros.push(`${it.rotulo}: ${e.message}`);
            itens.push(it);
        }
    }
    return { proposta: Object.assign(Object.assign({}, p), { itens }), feitos, erros };
}
/** Resumo da proposta para o redator (o que foi preparado ou feito). */
function resumoProposta(p) {
    const ok = p.itens.filter((x) => x.situacao !== 'invalido');
    const estado = p.situacao === 'pendente' ? 'PREPARADA, aguardando a aprovação da pessoa no cartão abaixo da resposta' : p.situacao === 'executada' ? 'FEITA automaticamente' : `situação: ${p.situacao}`;
    return `${p.nome} (${estado}) em ${ok.length} registro(s): ${ok.slice(0, 10).map((x) => `${x.rotulo} — ${x.mudancas.map((m) => `${m.campo}: ${m.antes || '(vazio)'} → ${m.depois}`).join('; ')}`).join(' | ')}${p.itens.length > ok.length ? `. ${p.itens.length - ok.length} registro(s) ficaram de fora: ${p.itens.filter((x) => x.situacao === 'invalido').map((x) => `${x.rotulo} (${x.erro})`).join('; ')}` : ''}`;
}
//# sourceMappingURL=acoes.js.map