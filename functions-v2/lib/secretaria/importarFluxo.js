"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chaveDoProcesso = exports.MAX_LOTE = void 0;
exports.sanitizeLote = sanitizeLote;
exports.camposDoCaso = camposDoCaso;
exports.acrescentarOpcoes = acrescentarOpcoes;
exports.ampliarListas = ampliarListas;
exports.importarLote = importarLote;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const secretaria_1 = require("../shared/secretaria");
const camposProcesso_1 = require("../shared/camposProcesso");
const numeracao_1 = require("../shared/numeracao");
const exigencias_1 = require("../shared/exigencias");
const orgaos_1 = require("./orgaos");
const config_1 = require("./config");
const context_1 = require("./context");
/**
 * Importação da base do Fluxo Recursal (docs/FLUXO_RECURSAL.md, "Importar a base"):
 * um lote de casos já consolidados no navegador (várias abas, uma linha por processo)
 * vira processos eletrônicos do tipo escolhido, cada um direto na fase em que está,
 * em tramitação ou arquivado, com o histórico das planilhas nos autos.
 *
 * Só administração do órgão. Não repete: a chave (só os dígitos do processo judicial)
 * fica em `importacao_chave`; caso cuja chave já existe no tipo fica de fora.
 * Não dispara efeitos de fase, avisos nem prazos (é a base antiga, não um ato novo).
 */
exports.MAX_LOTE = 100;
const MAX_HISTORICO = 40;
const MAX_LINHA = 2000;
// ponytail: 4 gravações por caso no máximo (processo + 3 movimentos); 100 casos cabem em 2 lotes de 450.
const GRAVACOES_POR_LOTE = 450;
const MAX_OPCAO = 80; // tamanho de uma opção de lista (sanitizeFormulario)
const textoLimpo = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');
const chaveDoProcesso = (v) => String(v !== null && v !== void 0 ? v : '').replace(/\D/g, '').slice(0, 40);
exports.chaveDoProcesso = chaveDoProcesso;
/** Saneia o lote vindo do navegador. Caso sem chave (número do processo) fica de fora. */
function sanitizeLote(casos) {
    if (!Array.isArray(casos))
        throw new https_1.HttpsError('invalid-argument', 'Envie os casos do lote');
    if (casos.length > exports.MAX_LOTE)
        throw new https_1.HttpsError('invalid-argument', `Envie até ${exports.MAX_LOTE} casos por lote`);
    const vistos = new Set();
    const out = [];
    for (const x of casos) {
        const chave = (0, exports.chaveDoProcesso)(x === null || x === void 0 ? void 0 : x.chave);
        if (chave.length < 5 || vistos.has(chave))
            continue;
        vistos.add(chave);
        const campos = x.campos && typeof x.campos === 'object' && !Array.isArray(x.campos) ? x.campos : {};
        out.push({
            chave,
            campos,
            fase_id: textoLimpo(x.fase_id, 100),
            arquivado: x.arquivado === true,
            responsavel_uid: typeof x.responsavel_uid === 'string' && x.responsavel_uid ? x.responsavel_uid.slice(0, 128) : null,
            historico: (Array.isArray(x.historico) ? x.historico : []).map((h) => textoLimpo(h, MAX_LINHA)).filter(Boolean).slice(0, MAX_HISTORICO),
        });
    }
    return out;
}
/** Dados do tipo que o valor aceita; o que não cabe vai ao histórico, como veio (nada se perde). */
function camposDoCaso(form, valores) {
    const campos = [];
    const recusados = [];
    for (const c of form.campos) {
        if (c.tipo === 'registro' || !(c.id in valores))
            continue;
        try {
            const valor = (0, camposProcesso_1.valorDe)(c, valores[c.id]);
            if (valor !== null)
                campos.push(Object.assign({ id: c.id, rotulo: c.rotulo, tipo: c.tipo, valor, visivel_partes: c.visivel_partes }, (c.formato ? { formato: c.formato } : {})));
        }
        catch (_a) {
            recusados.push(`${c.rotulo}: ${textoLimpo(Array.isArray(valores[c.id]) ? valores[c.id].join(', ') : valores[c.id], 300)}`);
        }
    }
    return { campos, recusados };
}
/**
 * Valores das listas do tipo vindos da base (Importar a base): os nomes da planilha
 * entram nas opções como estão, sem trocar por outro nome parecido, para valerem
 * nos casos importados. Só acrescenta (nada sai da lista); guarda a versão anterior do tipo.
 * novas: { campoId: [valores] } → { campoId: [valores acrescentados] }.
 */
function acrescentarOpcoes(form, novas) {
    const pedidas = novas && typeof novas === 'object' && !Array.isArray(novas) ? novas : {};
    const acrescentadas = {};
    const campos = form.campos.map((c) => {
        var _a;
        const lista = pedidas[c.id];
        if (!['lista', 'multipla'].includes(c.tipo) || !Array.isArray(lista))
            return c;
        const opcoes = [...(c.opcoes || [])];
        for (const v of lista) {
            const s = textoLimpo(v, MAX_OPCAO + 1);
            if (!s || opcoes.includes(s))
                continue;
            if (s.length > MAX_OPCAO)
                throw new https_1.HttpsError('invalid-argument', `"${c.rotulo}": a opção "${s.slice(0, 40)}…" passa de ${MAX_OPCAO} caracteres`);
            if (opcoes.length >= camposProcesso_1.MAX_OPCOES)
                throw new https_1.HttpsError('invalid-argument', `"${c.rotulo}" já tem ${camposProcesso_1.MAX_OPCOES} opções, o máximo. Marque "Não usar" nos valores que sobram: eles ficam no histórico do caso.`);
            opcoes.push(s);
            (acrescentadas[_a = c.id] || (acrescentadas[_a] = [])).push(s);
        }
        return acrescentadas[c.id] ? Object.assign(Object.assign({}, c), { opcoes }) : c;
    });
    return { campos, acrescentadas };
}
async function ampliarListas(c, p) {
    (0, context_1.exigirAdmin)(c);
    const { db, orgId } = c;
    const ref = db.collection(context_1.COL.tipos).doc(String(p.tipo_id || '_'));
    const tipo = (await ref.get()).data();
    if (!tipo || tipo.organization_id !== orgId || tipo.excluido === true)
        throw new https_1.HttpsError('invalid-argument', 'Escolha um tipo de processo ativo');
    const form = (0, camposProcesso_1.formularioDe)(tipo);
    const { campos, acrescentadas } = acrescentarOpcoes(form, p.opcoes);
    if (!Object.keys(acrescentadas).length)
        return { acrescentadas };
    await (0, config_1.guardarVersao)(ref, tipo, config_1.CAMPOS_TIPO);
    const agora = new Date().toISOString();
    await ref.update({ formulario: Object.assign(Object.assign({}, (tipo.formulario || {})), { campos }), versao: (Number(tipo.versao) || 1) + 1, updated_at: agora, updated_by: c.ctx.uid });
    await (0, config_1.auditar)(db, orgId, c.ctx.uid, c.userName, 'FLUXO_RECURSAL_LISTAS_DA_BASE', { tipo_id: ref.id, acrescentadas });
    return { acrescentadas };
}
async function importarLote(c, p) {
    var _a;
    (0, context_1.exigirAdmin)(c);
    const { db, orgId } = c;
    const tipoId = String(p.tipo_id || '');
    const tipoSnap = await db.collection(context_1.COL.tipos).doc(tipoId || '_').get();
    const tipo = tipoSnap.data();
    if (!tipo || tipo.organization_id !== orgId || tipo.ativo === false || tipo.excluido === true)
        throw new https_1.HttpsError('invalid-argument', 'Escolha um tipo de processo ativo');
    const ritoSnap = await db.collection(context_1.COL.ritos).doc(String(tipo.rito_id || '_')).get();
    const rito = ritoSnap.data();
    if (!rito || rito.organization_id !== orgId || rito.ativo === false || rito.excluido === true)
        throw new https_1.HttpsError('failed-precondition', 'O rito deste tipo de processo está inativo');
    const fases = rito.fases;
    const ativas = c.unidades.filter((u) => u.ativa !== false);
    const unidadePadrao = ativas.find((u) => u.id === String(p.unidade_id || ''));
    if (!unidadePadrao)
        throw new https_1.HttpsError('invalid-argument', 'Escolha a unidade dos casos');
    const casos = sanitizeLote(p.casos);
    if (!casos.length)
        return { criados: 0, repetidos: 0, numeros: [] };
    // Já importados (mesma chave no mesmo tipo) ficam de fora: importar de novo não duplica.
    const existentes = new Set();
    for (let i = 0; i < casos.length; i += 30) {
        const s = await db.collection(context_1.COL.processos).where('organization_id', '==', orgId).where('importacao_chave', 'in', casos.slice(i, i + 30).map((x) => x.chave)).get();
        for (const d of s.docs)
            if (d.data().tipo_id === tipoId && d.data().status !== 'excluido')
                existentes.add(String(d.data().importacao_chave));
    }
    const novos = casos.filter((x) => !existentes.has(x.chave));
    if (!novos.length)
        return { criados: 0, repetidos: casos.length, numeros: [] };
    // Numeração: reserva um bloco de números numa transação só.
    const numTipo = (0, numeracao_1.numeracaoTipoDe)(tipo.numeracao);
    const numeracao = numTipo.modo === 'nenhuma' ? null
        : numTipo.modo === 'propria' ? { partes: numTipo.partes }
            : (0, numeracao_1.numeracaoDe)((_a = (await db.collection(context_1.COL.config).doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.numeracao);
    const usaOrgao = numeracao === null || numeracao === void 0 ? void 0 : numeracao.partes.some((x) => x.t === 'sigla_orgao' || x.t === 'cod_orgao' || (x.t === 'seq' && x.escopo === 'orgao'));
    const orgao = usaOrgao && unidadePadrao.orgao_id ? (await (0, orgaos_1.lerOrgaos)(db, orgId)).find((o) => o.id === unidadePadrao.orgao_id) || null : null;
    const ctxNumero = { hoje: (0, secretaria_1.hojeBrasil)(), tipo: { id: tipoId, sigla: tipo.sigla, nome: tipo.nome, codigo: tipo.codigo }, unidade: unidadePadrao, orgao };
    const faltas = numeracao ? (0, numeracao_1.faltasCodigo)(numeracao, ctxNumero) : [];
    if (faltas.length)
        throw new https_1.HttpsError('failed-precondition', faltas[0]);
    let primeiro = 0;
    if (numeracao) {
        const contadorRef = db.collection(context_1.COL.contadores).doc((0, numeracao_1.chaveContador)(orgId, numeracao, ctxNumero));
        primeiro = await db.runTransaction(async (tx) => {
            var _a;
            const seq = Number((_a = (await tx.get(contadorRef)).data()) === null || _a === void 0 ? void 0 : _a.seq) || 0;
            tx.set(contadorRef, { organization_id: orgId, chave: contadorRef.id, seq: seq + novos.length, atualizado_em: new Date().toISOString() }, { merge: true });
            return seq + 1;
        });
        // Número que já existe (numeração mudada no meio do caminho): para, sem gravar nada.
        const nums = novos.map((_, i) => (0, numeracao_1.formatarNumero)(numeracao, ctxNumero, primeiro + i));
        for (let i = 0; i < nums.length; i += 30) {
            const s = await db.collection(context_1.COL.processos).where('organization_id', '==', orgId).where('numero', 'in', nums.slice(i, i + 30)).limit(1).get();
            if (!s.empty)
                throw new https_1.HttpsError('failed-precondition', `O número ${s.docs[0].data().numero} já existe. Peça ao administrador para ajustar a numeração do tipo antes de importar.`);
        }
    }
    const form = (0, camposProcesso_1.formularioDe)(tipo);
    const exigidos = (0, camposProcesso_1.camposExigidos)(form, fases.map((f) => f.id));
    const agora = new Date().toISOString();
    const numeros = [];
    let batch = db.batch();
    let gravacoes = 0;
    const comprometer = async () => { if (gravacoes)
        await batch.commit(); batch = db.batch(); gravacoes = 0; };
    // registrarMovimento só usa `set`: o lote de gravação serve como a transação.
    const tx = () => batch;
    for (const [i, caso] of novos.entries()) {
        if (gravacoes + 4 > GRAVACOES_POR_LOTE)
            await comprometer();
        // Sem fase escolhida: em andamento entra na primeira; arquivado, na fase final do rito.
        const fase = fases.find((f) => f.id === caso.fase_id) || (caso.arquivado ? fases.find((f) => f.final) || fases[fases.length - 1] : fases[0]);
        const daFase = fase.unidade_id ? ativas.find((u) => u.id === fase.unidade_id) : undefined;
        const unidade = daFase || unidadePadrao;
        const responsavel = caso.responsavel_uid && (unidade.membros_uids || []).includes(caso.responsavel_uid) ? caso.responsavel_uid : null;
        const { campos, recusados } = camposDoCaso(form, caso.campos);
        const procRef = db.collection(context_1.COL.processos).doc();
        const numero = numeracao ? (0, numeracao_1.formatarNumero)(numeracao, ctxNumero, primeiro + i) : (0, numeracao_1.identificadorSemNumero)(procRef.id);
        const judicial = campos.find((x) => x.id === 'processo_judicial');
        const assunto = `${tipo.nome}${judicial ? ` ${(0, camposProcesso_1.valorTexto)(judicial)}` : ''}`.slice(0, 300);
        let proc = Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({ organization_id: orgId, numero }, (numeracao ? {} : { sem_numero: true })), { assunto, descricao: '', partes: [], campos }), (Object.keys(exigidos).length ? { campos_exigidos: exigidos } : {})), { sigilo: tipo.sigilo_padrao === 'restrito' ? 'restrito' : 'normal', vinculos: [], tipo_id: tipoId, tipo_nome: tipo.nome, tipo_versao: Number(tipo.versao) || 1, status: 'em_tramitacao', rito_id: ritoSnap.id, rito_nome: rito.nome, rito_versao: rito.versao || 1, fases, fase_atual: fase.id, unidade_atual: unidade.id, unidades_historico: [unidade.id], responsavel_uid: responsavel, autuado_por: c.ctx.uid, autuado_por_nome: c.userName, autuado_em: agora, created_at: firestore_1.FieldValue.serverTimestamp(), importacao_chave: caso.chave, importado_em: agora, mov_seq: 0, doc_seq: 0, ultimo_hash: '', version: 0, pendencias: [], prazos: [] }), (0, secretaria_1.derivados)([], []));
        proc = Object.assign(Object.assign({}, proc), (0, context_1.registrarMovimento)(tx(), c, procRef, proc, 'autuacao', `Processo (${tipo.nome}) importado da base anterior do órgão, na unidade ${unidade.nome}, rito ${rito.nome} (versão ${proc.rito_versao}), fase ${fase.nome}.`, Object.assign({ importado: true, rito_id: ritoSnap.id, unidade: unidade.id }, (campos.length ? { campos: Object.fromEntries(campos.map((x) => [x.rotulo, (0, camposProcesso_1.valorTexto)(x)])) } : {}))));
        const notas = [...caso.historico, ...(recusados.length ? [`Dados da planilha fora das opções do tipo (guardados aqui como vieram): ${recusados.join('; ')}.`] : [])];
        if (notas.length)
            proc = Object.assign(Object.assign({}, proc), (0, context_1.registrarMovimento)(tx(), c, procRef, proc, 'efeitos_fase', `Histórico das planilhas: ${notas.join(' | ')}`.slice(0, 20000), (0, exigencias_1.marcasDoDestino)('informacao')));
        if (caso.arquivado) {
            proc = Object.assign(Object.assign(Object.assign({}, proc), (0, context_1.registrarMovimento)(tx(), c, procRef, proc, 'situacao', 'Arquivado na importação: finalizado na base anterior.', { de: 'em_tramitacao', para: 'arquivado', importado: true })), { status: 'arquivado' });
        }
        batch.set(procRef, proc);
        gravacoes += 1 + Number(proc.mov_seq);
        numeros.push(numero);
    }
    await comprometer();
    await (0, config_1.auditar)(db, orgId, c.ctx.uid, c.userName, 'FLUXO_RECURSAL_IMPORTACAO', { tipo_id: tipoId, criados: numeros.length, repetidos: casos.length - novos.length });
    return { criados: numeros.length, repetidos: casos.length - novos.length, numeros };
}
//# sourceMappingURL=importarFluxo.js.map