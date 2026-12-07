"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioRetencao = exports.laboratorioFilaAcervo = exports.ORIGENS_TAREFA = exports.COL_LOTES = exports.COL_TAREFAS = void 0;
exports.imagensDoArquivo = imagensDoArquivo;
exports.contarNaTarefa = contarNaTarefa;
exports.comReserva = comReserva;
exports.processarDoc = processarDoc;
exports.rodarLotes = rodarLotes;
exports.enfileirar = enfileirar;
exports.enfileirarComTarefa = enfileirarComTarefa;
exports.processarFila = processarFila;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const helpers_1 = require("../platform/helpers");
const rotinas_1 = require("../shared/rotinas");
const labAcervo_1 = require("../shared/labAcervo");
const labAnalise_1 = require("../shared/labAnalise");
const arquivos_1 = require("../secretaria/arquivos");
const acervoDados_1 = require("./acervoDados");
const labRegras_1 = require("../shared/labRegras");
const ia_1 = require("./ia");
const motor_1 = require("./motor");
const labAnalise_2 = require("../shared/labAnalise");
const labCampos_1 = require("../shared/labCampos");
const labTrechos_1 = require("../shared/labTrechos");
const vetores_1 = require("./vetores");
/**
 * IA no acervo (docs/LABORATORIO.md, etapa 4). Fila em `labDocs.ia`:
 * na_fila → processando → concluido | erro | nao_configurado | sem_ia.
 * Quem processa: a tela (ação processar_fila, enquanto está aberta) e a rotina
 * `laboratorioFilaAcervo` a cada 5 minutos, para o que sobrar. Toda chamada
 * passa por `executarIA` (orçamento, catálogo, registro de uso), cobrada de
 * quem pediu a análise.
 *
 * Passos por documento, cada um só se houver modelo configurado (D2):
 *  1. leitura de imagem (imagem ou PDF digitalizado), página a página;
 *  2. análise: classificação pela taxonomia do órgão, ementa e, se ligados, pontos relevantes;
 *  3. vetores da busca por sentido (etapa 5), com o modelo de busca do órgão.
 * O que uma pessoa revisou nunca é sobrescrito. `ia.so_vetores` (troca de
 * modelo de busca) pula os passos 1 e 2.
 */
const PRAZO_PROCESSANDO_MS = 15 * 60000;
const MAX_TENTATIVAS = 3;
/** Imagens (JPEG) para o leitor: a própria imagem, ou a imagem de cada página de um PDF digitalizado. */
async function imagensDoArquivo(buf, mime) {
    var _a;
    const sharp = require('sharp');
    const reduzir = async (b) => (await sharp(b, { failOn: 'none' }).rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
    if (mime.startsWith('image/')) {
        try {
            return [await reduzir(buf)];
        }
        catch (_b) {
            return [];
        }
    }
    if (mime !== 'application/pdf')
        return [];
    // PDF digitalizado: cada página costuma ser uma imagem JPEG (DCTDecode). Pega a maior de cada página.
    // ponytail: imagens em outros filtros (CCITT, JBIG2, Flate) ficam de fora; renderizar a página exigiria canvas no servidor.
    const { PDFDocument, PDFName, PDFRawStream, PDFDict } = require('pdf-lib');
    const pdf = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
    const saida = [];
    for (const pagina of pdf.getPages().slice(0, labAnalise_1.MAX_PAGINAS_LEITURA)) {
        const xo = (_a = pagina.node.Resources()) === null || _a === void 0 ? void 0 : _a.lookupMaybe(PDFName.of('XObject'), PDFDict);
        let maior = null;
        for (const [, ref] of (xo === null || xo === void 0 ? void 0 : xo.entries()) || []) {
            const obj = pdf.context.lookup(ref);
            if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image'))
                continue;
            if (String(obj.dict.get(PDFName.of('Filter'))).replace(/[[\]\s]/g, '') !== '/DCTDecode')
                continue;
            if (!maior || obj.contents.length > maior.length)
                maior = obj.contents;
        }
        if (maior) {
            try {
                saida.push(await reduzir(maior));
            }
            catch ( /* página ilegível */_c) { /* página ilegível */ }
        }
    }
    return saida;
}
/** Contexto e preço do modelo no catálogo do órgão (o motor confere de novo a fonte e o preço). */
async function doCatalogo(db, orgId, e) {
    const cfg = await (0, motor_1.lerConfig)(db, orgId);
    return (cfg.catalogo[e.provedor] || []).find((m) => m.id === e.modelo) || null;
}
/**
 * 6.61: tarefa de análise (labTarefas), que a barra de tarefas da tela acompanha ao vivo. Cada documento que termina
 * soma em feitos ou erros; null só marca que houve movimento (tentativa que volta para a fila).
 */
exports.COL_TAREFAS = 'labTarefas';
async function contarNaTarefa(db, tarefaId, ok, motivo = '') {
    if (typeof tarefaId !== 'string' || !tarefaId)
        return;
    // 6.62: o motivo do último erro (ou da última volta à fila) fica na tarefa, para a barra mostrar; quem conclui limpa a pausa.
    const campo = ok === null ? (motivo ? { ultimo_aviso: motivo.slice(0, 300) } : {})
        : ok ? { feitos: firestore_1.FieldValue.increment(1), pausa: firestore_1.FieldValue.delete() }
            : Object.assign({ erros: firestore_1.FieldValue.increment(1) }, (motivo ? { ultimo_erro: motivo.slice(0, 300) } : {}));
    await db.collection(exports.COL_TAREFAS).doc(tarefaId).update(Object.assign(Object.assign({}, campo), { atualizado_em: firestore_1.FieldValue.serverTimestamp() })).catch(() => { });
}
/** A fila do órgão parou por uma recusa que vale para todos (orçamento, chave, catálogo, módulo): a barra mostra o motivo. */
async function pausarTarefa(db, tarefaId, motivo) {
    if (typeof tarefaId !== 'string' || !tarefaId)
        return;
    await db.collection(exports.COL_TAREFAS).doc(tarefaId).update({ pausa: motivo.slice(0, 300), pausa_em: firestore_1.FieldValue.serverTimestamp() }).catch(() => { });
}
/** Pega o documento para processar, se ninguém pegou (ou se quem pegou sumiu há mais de 15 min). */
async function pegar(db, id) {
    const ref = db.collection(acervoDados_1.COL_DOCS).doc(id);
    return db.runTransaction(async (tx) => {
        var _a, _b;
        const s = await tx.get(ref);
        const d = s.data();
        if (!d)
            return null;
        const ia = d.ia || {};
        // 6.82: excluído enquanto esperava sai da fila e conta como cancelado na tarefa (antes ficava na fila para
        // sempre, relido a cada rodada, e a tarefa nunca fechava).
        if (d.excluido) {
            if (ia.situacao === 'na_fila') {
                tx.update(ref, { 'ia.situacao': 'cancelado', 'ia.motivo': 'Documento excluído antes da análise.', 'ia.tarefa_id': firestore_1.FieldValue.delete() });
                if (typeof ia.tarefa_id === 'string' && ia.tarefa_id)
                    tx.set(db.collection(exports.COL_TAREFAS).doc(ia.tarefa_id), { cancelados: firestore_1.FieldValue.increment(1), atualizado_em: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
            }
            return null;
        }
        const largado = ia.situacao === 'processando' && Date.now() - (((_b = (_a = ia.desde) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) > PRAZO_PROCESSANDO_MS;
        if (ia.situacao !== 'na_fila' && !largado)
            return null;
        tx.update(ref, { 'ia.situacao': 'processando', 'ia.desde': firestore_1.FieldValue.serverTimestamp(), 'ia.tentativas': (Number(ia.tentativas) || 0) + 1 });
        return Object.assign(Object.assign({}, d), { ia: Object.assign(Object.assign({}, ia), { tentativas: (Number(ia.tentativas) || 0) + 1 }) });
    });
}
/**
 * 6.64: chama com o principal e, se falhar, com as reservas na ordem. Vale trocar em qualquer erro do provedor
 * (fora do ar, limite, modelo não encontrado, sem crédito, chave recusada) e na regra de tratamento no Brasil;
 * recusa do órgão (orçamento, módulo) não troca. O erro que sobe é o do último modelo tentado.
 */
async function comReserva(lista, chamar) {
    for (let i = 0;; i++) {
        try {
            return { r: await chamar(lista[i]), m: lista[i] };
        }
        catch (e) {
            if (i < lista.length - 1 && (e instanceof ia_1.ErroIA || e instanceof motor_1.RecusaResidencia || e instanceof labAnalise_2.InvalidoAnalise))
                continue;
            throw e;
        }
    }
}
/** Erro do provedor que vale para a conta toda (chave recusada, sem crédito): não adianta tentar o próximo documento. */
const daConta = (e) => e instanceof ia_1.ErroIA && [401, 402, 403].includes(Number(e.status));
/** Processa um documento da fila. Devolve false se não era para processar. */
async function processarDoc(db, id) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const d = await pegar(db, id);
    if (!d)
        return false;
    await contarNaTarefa(db, (_a = d.ia) === null || _a === void 0 ? void 0 : _a.tarefa_id, null);
    const ref = db.collection(acervoDados_1.COL_DOCS).doc(id);
    const orgId = String(d.organization_id);
    const quem = { uid: String(d.ia.pedido_por_uid || d.enviado_por_uid), nome: String(d.ia.pedido_por || d.enviado_por || 'Laboratório') };
    const fim = async (situacao, extra = {}) => {
        var _a, _b;
        await ref.update(Object.assign({ 'ia.situacao': situacao, 'ia.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'ia.desde': firestore_1.FieldValue.delete() }, extra));
        const motivo = String(extra['ia.erro'] || extra['ia.motivo'] || '');
        if (situacao !== 'na_fila' && situacao !== 'em_lote')
            await contarNaTarefa(db, (_a = d.ia) === null || _a === void 0 ? void 0 : _a.tarefa_id, situacao !== 'erro', motivo);
        else if (situacao === 'na_fila')
            await contarNaTarefa(db, (_b = d.ia) === null || _b === void 0 ? void 0 : _b.tarefa_id, null, motivo);
    };
    if (d.sem_ia) {
        await fim('sem_ia', { 'ia.motivo': 'Marcado para não ir à IA.' });
        return { fim: 'ok', orgId };
    }
    // B3: documento restrito é sensível para a regra de tratamento no Brasil do órgão.
    const sensivel = ((_b = d.acesso) === null || _b === void 0 ? void 0 : _b.modo) === 'restrito';
    const [{ ia: cfgIA, taxonomia }, cfgV] = await Promise.all([(0, acervoDados_1.lerIAdoAcervo)(db, orgId), (0, vetores_1.lerVetores)(db, orgId)]);
    const soVetores = d.ia.so_vetores === true;
    const cfg = soVetores ? Object.assign(Object.assign({}, cfgIA), { leitura: null, analise: null }) : cfgIA;
    const vet = (0, labTrechos_1.modeloParaVetorizar)(cfgV);
    if (!cfg.leitura && !cfg.analise && !vet) {
        await fim('nao_configurado', { 'ia.motivo': 'O órgão não escolheu modelos para a IA do acervo.' });
        return { fim: 'ok', orgId };
    }
    const passos = {};
    let custo = 0;
    const campos = {};
    try {
        const arq = d.arquivo || {};
        let texto = await (0, acervoDados_1.textoGuardado)(arq);
        let plano = texto ? (0, labAcervo_1.paraTexto)(texto) : '';
        // 6.77: o que o leitor do computador da pasta já leu (OCR local) não vai ao leitor de imagens da IA.
        const lidoNoPc = !!((_c = arq.ocr) === null || _c === void 0 ? void 0 : _c.motor) && !arq.ocr.falhou && !!plano.trim();
        const precisaLer = !lidoNoPc && (String(arq.mime).startsWith('image/') || (arq.mime === 'application/pdf' && (0, labAnalise_1.pdfSemTexto)(plano.replace(/\s/g, '').length, Number(arq.paginas) || 1)));
        // 1. Leitura de imagem.
        if (precisaLer && !cfg.leitura)
            passos.leitura = { situacao: 'nao_configurado', motivo: 'Sem leitor de imagens configurado: o documento fica sem texto.' };
        // 6.74: arquivo de pasta da rede não tem original no SIGO (fica na rede): imagem e PDF digitalizado entram só pelo nome, sem erro.
        const semOriginal = precisaLer && !arq.original_path;
        if (semOriginal)
            passos.leitura = { situacao: 'sem_original', motivo: 'O original fica na pasta da rede: imagem ou PDF digitalizado entra só pelo nome, sem leitura de imagem.' };
        if (precisaLer && cfg.leitura && !semOriginal) {
            const imagens = await imagensDoArquivo(await (0, arquivos_1.lerOriginal)({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), String(arq.mime));
            if (!imagens.length)
                passos.leitura = { situacao: 'sem_imagem', motivo: 'Não foi possível tirar imagens legíveis do arquivo.' };
            else {
                const paginas = [];
                let leitor = cfg.leitura;
                for (const img of imagens) {
                    const conteudo = [{ tipo: 'texto', texto: 'Transcreva esta página.' }, { tipo: 'imagem', mime: 'image/jpeg', base64: img }];
                    const { r, m } = await comReserva((0, labAnalise_2.filaDeModelos)(cfg.leitura, cfg.leitura_reservas), (e) => (0, motor_1.executarIA)(db, Object.assign(Object.assign({ orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_leitura' }, e), { sensivel, sistema: labAnalise_1.SISTEMA_LEITURA, max_tokens: 4000, mensagens: [{ role: 'user', content: conteudo }] })));
                    leitor = m;
                    custo += r.custo_brl;
                    paginas.push(r.texto);
                }
                texto = { versao: 2, paginas: paginas.map((t, i) => ({ n: i + 1, blocos: (0, labAcervo_1.textoEmBlocos)(t).paginas[0].blocos })) };
                plano = (0, labAcervo_1.paraTexto)(texto);
                const path = arq.texto_path || String(arq.original_path).replace(/\/original$/, '/texto.json.gz');
                await (0, acervoDados_1.guardarTexto)(path, texto);
                Object.assign(campos, {
                    'arquivo.texto_path': path, 'arquivo.paginas': paginas.length, sem_texto: !plano.trim(), inicio: plano.slice(0, 1500), caracteres: plano.length,
                    'arquivo.aviso': imagens.length < (Number(arq.paginas) || imagens.length) ? 'Algumas páginas não tinham imagem legível e ficaram sem texto.' : null,
                });
                passos.leitura = Object.assign(Object.assign({ situacao: 'feito' }, leitor), { paginas: paginas.length, em: new Date() });
            }
        }
        // 6.75: campos por regra do texto (o lido agora por imagem, ou o de documento antigo que ainda não os tinha).
        if (plano.trim() && (passos.leitura || ((_d = d.campos) === null || _d === void 0 ? void 0 : _d.v) !== labCampos_1.VERSAO_CAMPOS)) {
            d.campos = (0, labCampos_1.extrairCampos)(plano, String(d.titulo || ''));
            campos.campos = d.campos;
            if (!d.data_documento && d.campos.data)
                campos.data_documento = d.campos.data;
            // 6.76: sem classificação da IA ou de pessoa, vale a das regras do órgão (o analista, se houver, troca abaixo).
            if ((0, labRegras_1.livreParaRegra)(d.classificacao))
                Object.assign(campos, await (0, acervoDados_1.classificacaoPorRegra)(db, orgId, { nome: `${d.titulo || ''} ${arq.nome || ''}`, pasta: String(((_e = d.pasta) === null || _e === void 0 ? void 0 : _e.rel) || '').split('/').slice(0, -1).join('/'), texto: plano, tipo_documento: d.campos.tipo_documento }));
        }
        // 2. Análise (A5: pedida em massa e com lote ligado, fica para o lote; leitura e vetores seguem agora).
        let classificacao = campos.classificacao || d.classificacao || null;
        let ementa = d.ementa || null;
        let emLote = false;
        if (soVetores) { /* só os vetores */ }
        else if (!cfg.analise)
            passos.analise = { situacao: 'nao_configurado', motivo: 'Sem analista configurado: sem classificação nem ementa automáticas.' };
        else if (!plano.trim())
            passos.analise = { situacao: 'sem_texto', motivo: 'O documento não tem texto para analisar.' };
        else if (d.ia.lote === true && cfg.lote && await (0, motor_1.aceitaLoteIA)(db, Object.assign(Object.assign({ orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_analise' }, cfg.analise), { sensivel }))) {
            emLote = true;
            passos.analise = Object.assign(Object.assign({ situacao: 'em_lote' }, cfg.analise), { em: new Date() });
        }
        else {
            // O pedido depende do modelo (quanto texto cabe), então é montado para cada um da fila de modelos.
            const { r: feita, m: analista } = await comReserva((0, labAnalise_2.filaDeModelos)(cfg.analise, cfg.analise_reservas), async (e) => {
                const pedido = await pedidoDoDoc(db, orgId, d, plano, taxonomia, cfg.pontos, e);
                const base = Object.assign(Object.assign(Object.assign({ orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_analise' }, e), pedido.item), { sensivel });
                let r = await (0, motor_1.executarIA)(db, base);
                // 6.74: resposta fora do formato quase sempre é resposta cortada (o raciocínio do modelo também gasta o limite
                // de saída). Uma nova tentativa com o dobro do limite; se repetir, o erro segue para o modelo reserva.
                try {
                    (0, labAnalise_1.lerAnalise)(r.texto, taxonomia, cfg.pontos);
                }
                catch (x) {
                    if (!(x instanceof labAnalise_2.InvalidoAnalise))
                        throw x;
                    const de_novo = await (0, motor_1.executarIA)(db, Object.assign(Object.assign({}, base), { max_tokens: (pedido.item.max_tokens || 2500) * 2 }));
                    de_novo.custo_brl += r.custo_brl;
                    r = de_novo;
                    (0, labAnalise_1.lerAnalise)(r.texto, taxonomia, cfg.pontos);
                }
                return { pedido, r };
            });
            const { pedido, r } = feita;
            custo += r.custo_brl;
            Object.assign(campos, camposDaAnalise(d, r.texto, taxonomia, cfg.pontos, Object.assign(Object.assign({}, analista), { em: new Date(), cortado: pedido.cortado })));
            classificacao = campos.classificacao;
            ementa = campos.ementa;
            passos.analise = Object.assign(Object.assign(Object.assign({ situacao: 'feito' }, analista), { em: new Date(), cortado: pedido.cortado }), (analista !== cfg.analise ? { reserva: true } : {}));
        }
        // 3. Vetores da busca por sentido.
        if (!vet)
            passos.vetores = { situacao: 'nao_configurado', motivo: 'Sem modelo de busca por sentido: a busca fica só por palavras.' };
        else if (!texto || !plano.trim())
            passos.vetores = { situacao: 'sem_texto', motivo: 'Sem texto, o documento não entra na busca por sentido.' };
        else {
            // F1: com a opção ligada, o resumo do documento (classificação e ementa) acompanha cada trecho.
            const contexto = cfgV.contexto ? (0, labAnalise_1.textoDaAnalise)(classificacao, ementa) : '';
            const v = await (0, vetores_1.vetorizarDoc)(db, { id, orgId, titulo: d.titulo, texto, escolha: vet, quem, sensivel, contexto });
            custo += v.custo_brl;
            campos.vetores = { chave: `${vet.provedor}::${vet.modelo}`, trechos: v.trechos, dim: v.dim, contexto: !!contexto.trim(), em: new Date() };
            passos.vetores = Object.assign(Object.assign({ situacao: 'feito' }, vet), { trechos: v.trechos, em: new Date() });
        }
        if (soVetores)
            delete passos.analise;
        campos.termos = (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({}, d), { nome: arq.nome }), `${plano} ${(0, labAnalise_1.textoDaAnalise)(classificacao, ementa)}`);
        const feito = Object.values(passos).some((p) => p.situacao === 'feito');
        const passosFinais = soVetores ? Object.assign(Object.assign({}, (d.ia.passos || {})), { vetores: passos.vetores }) : passos;
        if (emLote) {
            await fim('em_lote', Object.assign(Object.assign({}, campos), { 'ia.lote_id': null, 'ia.passos': passosFinais, 'ia.custo_brl': custo, 'ia.erro': null, 'ia.motivo': null }));
            return { fim: 'ok', orgId };
        }
        await fim(feito ? 'concluido' : 'nao_configurado', Object.assign(Object.assign({}, campos), { 'ia.so_vetores': firestore_1.FieldValue.delete(), 'ia.passos': passosFinais, 'ia.custo_brl': custo, 'ia.erro': null, 'ia.motivo': feito ? null : 'Nada a fazer com os modelos configurados.' }));
    }
    catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
        // 6.62: recusa da porta de IA (módulo, chave, catálogo, orçamento) vale para todos os documentos do órgão, não
        // para este: o documento volta para a fila sem gastar tentativa e a fila do órgão pausa nesta rodada, em vez
        // de marcar todos com erro. A recusa de residência é do documento (restrito) e segue como erro.
        // 6.64: o mesmo vale para o provedor que recusa a chave ou diz que a conta está sem crédito.
        if ((e instanceof motor_1.Recusa && !(e instanceof motor_1.RecusaResidencia)) || daConta(e)) {
            await ref.update({ 'ia.situacao': 'na_fila', 'ia.desde': firestore_1.FieldValue.delete(), 'ia.tentativas': Math.max(0, d.ia.tentativas - 1), 'ia.motivo': msg, 'ia.atualizado_em': firestore_1.FieldValue.serverTimestamp() });
            await pausarTarefa(db, (_f = d.ia) === null || _f === void 0 ? void 0 : _f.tarefa_id, msg);
            return { fim: 'pausa', orgId, msg, tarefa: (_g = d.ia) === null || _g === void 0 ? void 0 : _g.tarefa_id };
        }
        const temporario = e instanceof ia_1.ErroIA && e.temporario && d.ia.tentativas < MAX_TENTATIVAS;
        if (!(e instanceof motor_1.Recusa) && !(e instanceof ia_1.ErroIA))
            console.error('laboratorio: análise do acervo falhou', id, e);
        await fim(temporario ? 'na_fila' : 'erro', Object.assign(Object.assign({}, (temporario ? {} : { 'ia.so_vetores': firestore_1.FieldValue.delete() })), { 'ia.erro': msg, 'ia.custo_brl': custo }));
        return { fim: temporario ? 'fila' : 'erro', orgId, msg, tarefa: (_h = d.ia) === null || _h === void 0 ? void 0 : _h.tarefa_id };
    }
    return { fim: 'ok', orgId };
}
/** Pedido da análise de um documento (o mesmo na chamada direta e no lote). */
async function pedidoDoDoc(db, orgId, d, plano, taxonomia, pontos, escolha) {
    const modelo = await doCatalogo(db, orgId, escolha);
    const { conteudo, cortado } = (0, labAnalise_1.pedidoAnalise)({ titulo: d.titulo, texto: (0, labCampos_1.limparParaAnalise)(plano), taxonomia, pontos, limite: (0, labAnalise_1.limiteCaracteres)(modelo === null || modelo === void 0 ? void 0 : modelo.contexto) });
    const item = { json: true, sistema: labAnalise_1.SISTEMA_ANALISE, max_tokens: pontos ? 4000 : 2500, mensagens: [{ role: 'user', content: conteudo }] };
    return { item, cortado };
}
/** Campos do documento a partir da resposta do analista; o que uma pessoa revisou fica. */
function camposDaAnalise(d, texto, taxonomia, pontos, meta) {
    var _a;
    const lido = (0, labAnalise_1.lerAnalise)(texto, taxonomia, pontos);
    // 6.75: o que a regra achou no texto completa o que o analista deixou vazio (tipo, número e data).
    const regra = ((_a = d.campos) === null || _a === void 0 ? void 0 : _a.v) === labCampos_1.VERSAO_CAMPOS ? d.campos : null;
    const tipoRegra = regra && !lido.classificacao.tipo ? (0, labCampos_1.tipoDaTaxonomia)(regra.tipo_documento, taxonomia.tipos) : null;
    return Object.assign({ classificacao: (0, labAnalise_1.manterRevisado)(d.classificacao, Object.assign(Object.assign(Object.assign({}, lido.classificacao), (tipoRegra ? { tipo: tipoRegra, tipo_por_regra: true } : {})), meta)), ementa: (0, labAnalise_1.manterRevisado)(d.ementa, Object.assign(Object.assign({}, (regra ? (0, labCampos_1.completarEmenta)(lido.ementa, regra) : lido.ementa)), meta)) }, (lido.pontos ? { pontos: (0, labAnalise_1.manterRevisado)(d.pontos, Object.assign(Object.assign({}, lido.pontos), meta)) } : {}));
}
// ── A5: análise em lote ─────────────────────────────────────────────────────
// labDocs.ia: em_lote (lote_id null) → em_lote (lote_id = labLotes/{id}) → concluido | erro.
// labLotes/{id}: preparando → enviado → colhendo → concluido | falhou. Só as Functions leem e gravam.
exports.COL_LOTES = 'labLotes';
/** ponytail: até 100 documentos por lote mantêm a saída (até ~4 mil tokens cada) bem abaixo do teto de leitura de 5 MB. */
const LOTE_MAX = 100;
const PRAZO_LOTE_MS = 30 * 3600000;
const PRAZO_TRAVA_MS = 15 * 60000;
/** Volta documentos de um lote para a fila comum (sem lote): o lote falhou, venceu ou o provedor recusou. */
async function devolverDocs(db, loteRef, motivo) {
    const docs = await db.collection(acervoDados_1.COL_DOCS).where('ia.lote_id', '==', loteRef).select().get();
    for (let i = 0; i < docs.size; i += 400) {
        const b = db.batch();
        for (const x of docs.docs.slice(i, i + 400))
            b.update(x.ref, { 'ia.situacao': 'na_fila', 'ia.lote': firestore_1.FieldValue.delete(), 'ia.lote_id': firestore_1.FieldValue.delete(), 'ia.tentativas': 0, 'ia.motivo': motivo });
        await b.commit();
    }
}
/** Envia um grupo (mesmo órgão, pessoa e modelo). Os documentos são travados numa transação para ninguém mandar duas vezes. */
async function enviarGrupo(db, ids) {
    var _a, _b, _c, _d;
    const loteRef = db.collection(exports.COL_LOTES).doc();
    const meus = await db.runTransaction(async (tx) => {
        const snaps = await tx.getAll(...ids.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id)));
        const ok = snaps.filter((s) => { var _a, _b, _c, _d, _e; return ((_b = (_a = s.data()) === null || _a === void 0 ? void 0 : _a.ia) === null || _b === void 0 ? void 0 : _b.situacao) === 'em_lote' && ((_d = (_c = s.data()) === null || _c === void 0 ? void 0 : _c.ia) === null || _d === void 0 ? void 0 : _d.lote_id) === null && !((_e = s.data()) === null || _e === void 0 ? void 0 : _e.excluido); });
        if (!ok.length)
            return [];
        for (const s of ok)
            tx.update(s.ref, { 'ia.lote_id': loteRef.id });
        tx.set(loteRef, { situacao: 'preparando', organization_id: ok[0].data().organization_id, desde: firestore_1.FieldValue.serverTimestamp() });
        return ok.map((s) => ({ id: s.id, d: s.data() }));
    });
    if (!meus.length)
        return;
    const orgId = String(meus[0].d.organization_id);
    const quem = { uid: String(meus[0].d.ia.pedido_por_uid || meus[0].d.enviado_por_uid), nome: String(meus[0].d.ia.pedido_por || meus[0].d.enviado_por || 'Laboratório') };
    const { ia: cfg, taxonomia } = await (0, acervoDados_1.lerIAdoAcervo)(db, orgId);
    const escolha = { provedor: String((_b = (_a = meus[0].d.ia.passos) === null || _a === void 0 ? void 0 : _a.analise) === null || _b === void 0 ? void 0 : _b.provedor), modelo: String((_d = (_c = meus[0].d.ia.passos) === null || _c === void 0 ? void 0 : _c.analise) === null || _d === void 0 ? void 0 : _d.modelo) };
    if (!cfg.analise || cfg.analise.provedor !== escolha.provedor || cfg.analise.modelo !== escolha.modelo) {
        await devolverDocs(db, loteRef.id, 'O analista mudou: o documento volta à fila.');
        await loteRef.delete();
        return;
    }
    const itens = [];
    const cortados = {};
    for (const { id, d } of meus) {
        const plano = (0, labAcervo_1.paraTexto)((await (0, acervoDados_1.textoGuardado)(d.arquivo || {})) || { versao: 2, paginas: [] });
        const pedido = await pedidoDoDoc(db, orgId, d, plano, taxonomia, cfg.pontos, escolha);
        itens.push(Object.assign({ id }, pedido.item));
        cortados[id] = pedido.cortado;
    }
    try {
        const loteId = await (0, motor_1.enviarLoteIA)(db, Object.assign(Object.assign(Object.assign(Object.assign({ orgId }, quem), { finalidade: 'acervo_analise' }), escolha), { sensivel: meus.some((x) => { var _a; return ((_a = x.d.acesso) === null || _a === void 0 ? void 0 : _a.modo) === 'restrito'; }) }), itens);
        await loteRef.set(Object.assign(Object.assign({ situacao: 'enviado', organization_id: orgId, uid: quem.uid, nome: quem.nome }, escolha), { lote_id: loteId, pontos: cfg.pontos, docs: cortados, total: itens.length, enviado_em: firestore_1.FieldValue.serverTimestamp(), desde: firestore_1.FieldValue.delete() }), { merge: true });
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!(e instanceof motor_1.Recusa) && !(e instanceof ia_1.ErroIA))
            console.error('laboratorio: envio do lote', e);
        // Sem orçamento (ou erro passageiro): os documentos esperam a próxima rodada. Outro erro: seguem pela fila comum.
        if (e instanceof motor_1.Recusa || (e instanceof ia_1.ErroIA && e.temporario)) {
            const b = db.batch();
            for (const { id } of meus)
                b.update(db.collection(acervoDados_1.COL_DOCS).doc(id), { 'ia.lote_id': null, 'ia.motivo': msg.slice(0, 300) });
            await b.commit();
        }
        else
            await devolverDocs(db, loteRef.id, `O lote não foi aceito (${msg.slice(0, 200)}); análise pela fila comum.`);
        await loteRef.delete();
    }
}
/** Consulta um lote enviado e, se terminou, aplica as análises e registra o uso (metade do preço). */
async function colherLote(db, ref) {
    var _a, _b, _c, _d, _e, _f, _g;
    const L = (await ref.get()).data();
    if (!L || L.situacao !== 'enviado')
        return;
    const p = { orgId: String(L.organization_id), uid: String(L.uid), nome: String(L.nome), finalidade: 'acervo_analise', provedor: String(L.provedor), modelo: String(L.modelo) };
    let est;
    try {
        est = await (0, motor_1.lerLoteIA)(db, p, String(L.lote_id));
    }
    catch (e) {
        if (e instanceof motor_1.Recusa || (e instanceof ia_1.ErroIA && e.temporario))
            return;
        est = { situacao: 'falhou', resultados: {}, motivo: e instanceof Error ? e.message : String(e) };
    }
    if (est.situacao === 'andando') {
        if (Date.now() - (((_b = (_a = L.enviado_em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || Date.now()) < PRAZO_LOTE_MS) {
            await ref.update({ consultado_em: firestore_1.FieldValue.serverTimestamp() });
            return;
        }
        est = { situacao: 'falhou', resultados: {}, motivo: 'O lote passou de 30 horas sem terminar.' };
    }
    const meu = await db.runTransaction(async (tx) => {
        var _a;
        const s = await tx.get(ref);
        if (((_a = s.data()) === null || _a === void 0 ? void 0 : _a.situacao) !== 'enviado')
            return false;
        tx.update(ref, Object.assign({ situacao: est.situacao === 'falhou' ? 'falhou' : 'colhendo', desde: firestore_1.FieldValue.serverTimestamp() }, (est.motivo ? { motivo: String(est.motivo).slice(0, 300) } : {})));
        return true;
    });
    if (!meu)
        return;
    if (est.situacao === 'falhou') {
        await devolverDocs(db, ref.id, `${est.motivo || 'O lote falhou'}; análise pela fila comum.`);
        return;
    }
    const { taxonomia } = await (0, acervoDados_1.lerIAdoAcervo)(db, p.orgId);
    let custoTotal = 0;
    for (const id of Object.keys(L.docs || {})) {
        const res = est.resultados[id] || { erro: 'O provedor não devolveu este pedido no lote.' };
        const custo = 'erro' in res ? 0 : await (0, motor_1.registrarUsoLote)(db, p, res);
        custoTotal += custo;
        const docRef = db.collection(acervoDados_1.COL_DOCS).doc(id);
        const d = (await docRef.get()).data();
        if (!d || ((_c = d.ia) === null || _c === void 0 ? void 0 : _c.lote_id) !== ref.id || ((_d = d.ia) === null || _d === void 0 ? void 0 : _d.situacao) !== 'em_lote')
            continue; // nova versão, fora da IA ou apagado
        const meta = { provedor: p.provedor, modelo: p.modelo, em: new Date(), cortado: L.docs[id] === true };
        const limpar = { 'ia.lote': firestore_1.FieldValue.delete(), 'ia.lote_id': firestore_1.FieldValue.delete(), 'ia.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'ia.custo_brl': firestore_1.FieldValue.increment(custo) };
        try {
            if ('erro' in res)
                throw new labAnalise_2.InvalidoAnalise(res.erro);
            const campos = camposDaAnalise(d, res.texto, taxonomia, L.pontos === true, meta);
            const plano = (0, labAcervo_1.paraTexto)((await (0, acervoDados_1.textoGuardado)(d.arquivo || {})) || { versao: 2, paginas: [] });
            await docRef.update(Object.assign(Object.assign(Object.assign({}, campos), limpar), { termos: (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({}, d), { nome: (_e = d.arquivo) === null || _e === void 0 ? void 0 : _e.nome }), `${plano} ${(0, labAnalise_1.textoDaAnalise)(campos.classificacao, campos.ementa)}`), 'ia.situacao': 'concluido', 'ia.passos.analise': Object.assign(Object.assign({ situacao: 'feito' }, meta), { lote: true }), 'ia.erro': null, 'ia.motivo': null }));
            await contarNaTarefa(db, (_f = d.ia) === null || _f === void 0 ? void 0 : _f.tarefa_id, true);
        }
        catch (e) {
            await docRef.update(Object.assign(Object.assign({}, limpar), { 'ia.situacao': 'erro', 'ia.passos.analise': Object.assign(Object.assign({ situacao: 'erro' }, meta), { lote: true }), 'ia.erro': (e instanceof Error ? e.message : String(e)).slice(0, 500) }));
            await contarNaTarefa(db, (_g = d.ia) === null || _g === void 0 ? void 0 : _g.tarefa_id, false);
        }
    }
    await ref.update({ situacao: 'concluido', colhido_em: firestore_1.FieldValue.serverTimestamp(), custo_brl: custoTotal, desde: firestore_1.FieldValue.delete() });
}
/**
 * A5: colhe os lotes prontos e envia o que espera (do órgão ou de todos). Roda na rotina de 5 em 5 minutos e
 * quando a tela processa a fila do órgão.
 */
async function rodarLotes(db, a) {
    var _a, _b, _c, _d, _e, _f;
    const doOrgao = (q) => (a.orgId ? q.where('organization_id', '==', a.orgId) : q);
    // Travas largadas (function interrompida): preparando volta os documentos; colhendo volta a enviado.
    // ponytail: um lote largado no meio da colheita pode registrar de novo o uso de parte dos documentos.
    for (const s of (await doOrgao(db.collection(exports.COL_LOTES).where('situacao', 'in', ['preparando', 'colhendo'])).limit(20).get()).docs) {
        if (Date.now() - (((_b = (_a = s.data().desde) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) < PRAZO_TRAVA_MS)
            continue;
        if (s.data().situacao === 'colhendo')
            await s.ref.update({ situacao: 'enviado' });
        else {
            await devolverDocs(db, s.id, 'O envio do lote foi interrompido; análise pela fila comum.');
            await s.ref.delete();
        }
    }
    for (const s of (await doOrgao(db.collection(exports.COL_LOTES).where('situacao', '==', 'enviado')).limit(20).get()).docs) {
        if (Date.now() >= a.ate)
            return;
        await colherLote(db, s.ref).catch((e) => console.error('laboratorio: colheita do lote', s.id, e));
    }
    const pend = await doOrgao(db.collection(acervoDados_1.COL_DOCS).where('ia.situacao', '==', 'em_lote').where('ia.lote_id', '==', null)).limit(300).get();
    const grupos = new Map();
    for (const x of pend.docs) {
        const ia = x.data().ia || {};
        const k = [x.data().organization_id, ia.pedido_por_uid || x.data().enviado_por_uid, (_d = (_c = ia.passos) === null || _c === void 0 ? void 0 : _c.analise) === null || _d === void 0 ? void 0 : _d.provedor, (_f = (_e = ia.passos) === null || _e === void 0 ? void 0 : _e.analise) === null || _f === void 0 ? void 0 : _f.modelo].join('|');
        grupos.set(k, [...(grupos.get(k) || []), x.id]);
    }
    for (const ids of grupos.values()) {
        for (let i = 0; i < ids.length; i += LOTE_MAX) {
            if (Date.now() >= a.ate)
                return;
            await enviarGrupo(db, ids.slice(i, i + LOTE_MAX)).catch((e) => console.error('laboratorio: envio do lote', e));
        }
    }
}
/** Põe documentos na fila, em nome de quem pediu (é quem paga, pelo orçamento). */
async function enfileirar(db, ids, quem, opcoes = {}) {
    for (let i = 0; i < ids.length; i += 400) {
        const lote = db.batch();
        for (const id of ids.slice(i, i + 400)) {
            lote.update(db.collection(acervoDados_1.COL_DOCS).doc(id), {
                'ia.situacao': 'na_fila', 'ia.pedido_por_uid': quem.uid, 'ia.pedido_por': quem.nome, 'ia.pedido_em': firestore_1.FieldValue.serverTimestamp(), 'ia.tentativas': 0, 'ia.erro': null,
                'ia.so_vetores': opcoes.soVetores ? true : firestore_1.FieldValue.delete(),
                'ia.lote': opcoes.lote ? true : firestore_1.FieldValue.delete(), 'ia.lote_id': firestore_1.FieldValue.delete(),
                'ia.tarefa_id': opcoes.tarefa || firestore_1.FieldValue.delete(),
            });
        }
        await lote.commit();
    }
    return ids.length;
}
/** Origens que abrem tarefa sozinhas (sem pedido na tela), e o nome que a barra mostra. */
exports.ORIGENS_TAREFA = { envio: 'Análise dos envios', fonte: 'Fontes internas', pasta: 'Pastas da rede', vetores: 'Busca por sentido' };
/**
 * 6.67: enfileira e põe na barra de tarefas de quem responde pelo pedido. Uma tarefa por pessoa, origem e dia
 * (horário de Brasília): novos documentos no mesmo dia somam no total da mesma tarefa, em vez de abrir uma por envio.
 * Sem pessoa (regra antiga sem autor), só enfileira.
 */
async function enfileirarComTarefa(db, orgId, ids, quem, origem, opcoes = {}) {
    if (!ids.length)
        return 0;
    if (!quem.uid || quem.uid === 'fonte' || quem.uid === 'pasta')
        return enfileirar(db, ids, quem, opcoes);
    const dia = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
    const ref = db.collection(exports.COL_TAREFAS).doc(`${origem}_${orgId}_${quem.uid}_${dia}`);
    await db.runTransaction(async (tx) => {
        const agora = firestore_1.FieldValue.serverTimestamp();
        if ((await tx.get(ref)).exists)
            tx.update(ref, { total: firestore_1.FieldValue.increment(ids.length), oculta: false, lote: !!opcoes.lote, cancelada_em: firestore_1.FieldValue.delete(), atualizado_em: agora });
        else
            tx.set(ref, {
                organization_id: orgId, uid: quem.uid, por: quem.nome, tipo: 'analise', origem, nome: `${exports.ORIGENS_TAREFA[origem]} de ${dia.slice(8)}/${dia.slice(5, 7)}`,
                total: ids.length, feitos: 0, erros: 0, lote: !!opcoes.lote, oculta: false, criado_em: agora, atualizado_em: agora,
            });
    });
    return enfileirar(db, ids, quem, Object.assign(Object.assign({}, opcoes), { tarefa: ref.id }));
}
/** Documentos analisados ao mesmo tempo pela fila. */
const PARALELO = 6;
/** 6.62: tantos erros iguais em seguida, sem nenhum acerto, e a fila do órgão para nesta rodada. */
const ERROS_SEGUIDOS = 3;
/**
 * Processa a fila (de um órgão ou de todos) até o prazo, numa passada só pela fila.
 * 6.62: a fila de um órgão para na rodada quando a porta de IA recusa (orçamento, chave, catálogo, módulo) ou quando
 * o mesmo erro se repete ERROS_SEGUIDOS vezes sem nenhum acerto; o motivo vai para a tarefa e para quem chamou.
 */
async function processarFila(db, a) {
    let processados = 0;
    let pausa = '';
    const pausados = new Set();
    const seguidos = new Map();
    // Começa com um documento por vez; só abre o paralelo depois do primeiro acerto, e fecha de novo numa falha passageira
    // (limite de requisições do provedor). ponytail: o "aquecido" é da rodada, não de cada órgão.
    let aquecido = false;
    const base = () => {
        let q = db.collection(acervoDados_1.COL_DOCS).where('ia.situacao', '==', 'na_fila');
        if (a.orgId)
            q = q.where('organization_id', '==', a.orgId);
        return q;
    };
    const um = async (id, org) => {
        if (pausados.has(org))
            return;
        const r = await processarDoc(db, id).catch((e) => { console.error('laboratorio: fila do acervo', id, e); return false; });
        if (!r)
            return;
        if (r.fim === 'pausa') {
            pausados.add(org);
            pausa = r.msg || '';
            return;
        }
        processados++;
        if (r.fim === 'ok') {
            aquecido = true;
            seguidos.delete(org);
            return;
        }
        if (r.fim === 'fila') {
            aquecido = false;
            return;
        }
        const s = seguidos.get(org);
        const n = s && s.msg === r.msg ? s.n + 1 : 1;
        seguidos.set(org, { msg: r.msg || '', n });
        if (n >= ERROS_SEGUIDOS && !pausados.has(org)) {
            pausados.add(org);
            pausa = `A análise parou: o mesmo erro se repetiu em ${n} documentos seguidos. ${r.msg || ''}`.slice(0, 300);
            await pausarTarefa(db, r.tarefa, pausa);
        }
    };
    // `pegar` trava cada documento numa transação, então duas rodadas não processam o mesmo documento. A passada anda
    // para a frente pelo id: o que volta para a fila (falha passageira, pausa) fica para a próxima rodada.
    // ponytail: o orçamento é conferido por chamada; com chamadas em paralelo pode passar um pouco do teto.
    let cursor = null;
    while (Date.now() < a.ate && !(a.orgId && pausados.has(a.orgId))) {
        let q = base().orderBy(firestore_1.FieldPath.documentId()).select('organization_id').limit(PARALELO * 3);
        if (cursor)
            q = q.startAfter(cursor);
        const pagina = (await q.get()).docs;
        if (!pagina.length)
            break;
        cursor = pagina[pagina.length - 1];
        let i = 0;
        const proximo = async () => { const x = pagina[i++]; await um(x.id, String(x.get('organization_id'))); };
        while (!aquecido && i < pagina.length && Date.now() < a.ate)
            await proximo();
        await Promise.all(Array.from({ length: PARALELO }, async () => {
            while (i < pagina.length && Date.now() < a.ate)
                await proximo();
        }));
    }
    const restantes = (await base().count().get()).data().count;
    if (a.orgId && !restantes)
        await (0, vetores_1.concluirTroca)(db, a.orgId);
    return { processados, restantes, pausa };
}
/** O que ficou para trás: fila e análises largadas por uma tela fechada ou uma function interrompida. */
exports.laboratorioFilaAcervo = (0, scheduler_1.onSchedule)({ schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 540, memory: '2GiB' }, (0, rotinas_1.comRegistro)('laboratorioFilaAcervo', async () => {
    var _a, _b, _c;
    const db = admin.firestore();
    // 6.60: um prazo só para a rodada inteira (o limite da function é 9 min). Antes, cada etapa tinha o seu prazo
    // contado de quando começava; somados passavam de 9 min, a function era encerrada no meio da fila e os lotes
    // (que vinham por último) quase nunca eram enviados nem colhidos.
    const inicio = Date.now();
    const fimRodada = inicio + 8 * 60000;
    const antes = (ms) => Math.min(Date.now() + ms, inicio + 3 * 60000);
    // Fontes internas vencidas (de hora em hora) antes da fila: o que entrar já é analisado nesta rodada.
    const { sincronizarFontes } = require('./fontes');
    await sincronizarFontes(db, antes(2 * 60000));
    // Pastas da rede: limpar regras desligadas/excluídas e reaplicar regras mudadas.
    const { manterPastas } = require('./pastas');
    await manterPastas(db, antes(60000)).catch((e) => console.error('laboratorio: pastas da rede', e));
    // Pastas do Google Drive (6.49): o servidor lê as vencidas ou pedidas.
    const { manterDrive } = require('./pastas');
    await manterDrive(db, antes(2 * 60000)).catch((e) => console.error('laboratorio: google drive', e));
    // Turnos do assistente largados (tela fechada antes de rodar; function interrompida).
    const { retomarTurnos } = require('./assistente');
    await retomarTurnos(db, antes(3 * 60000));
    // Etapa 14: ações automáticas por agenda e por evento.
    const { rodarAutomacoes } = require('./automacoes');
    await rodarAutomacoes(db, antes(2 * 60000)).catch((e) => console.error('laboratorio: ações automáticas', e));
    // Busca por sentido com a IA local ligada desde o início nos órgãos sem modelo de busca (uma vez por órgão).
    const { ligarBuscaLocalPadrao } = require('./vetores');
    await ligarBuscaLocalPadrao(db, antes(30000)).catch((e) => console.error('laboratorio: busca por sentido padrão', e));
    const largados = await db.collection(acervoDados_1.COL_DOCS).where('ia.situacao', '==', 'processando').select('ia').limit(50).get();
    for (const x of largados.docs) {
        if (Date.now() - (((_c = (_b = (_a = x.data().ia) === null || _a === void 0 ? void 0 : _a.desde) === null || _b === void 0 ? void 0 : _b.toMillis) === null || _c === void 0 ? void 0 : _c.call(_b)) || 0) > PRAZO_PROCESSANDO_MS)
            await x.ref.update({ 'ia.situacao': 'na_fila' });
    }
    // Lotes antes da fila (são rápidos: enviar e consultar), para não ficarem sem vez.
    await rodarLotes(db, { ate: Math.min(Date.now() + 60000, fimRodada) }).catch((e) => console.error('laboratorio: lotes', e));
    await processarFila(db, { ate: fimRodada - 60000 });
    const trocas = await db.collection('labConfig').where('vetores.alvo.modelo', '>', '').select().limit(50).get();
    for (const c of trocas.docs)
        await (0, vetores_1.concluirTroca)(db, c.id);
    await (0, vetores_1.limparTrechos)(db, Date.now() + 60000);
}));
/** Etapa 15: retenção (conversas, lixeira, anexos e registro de uso), uma vez por dia de madrugada. */
exports.laboratorioRetencao = (0, scheduler_1.onSchedule)({ schedule: 'every day 03:30', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 540, memory: '512MiB' }, (0, rotinas_1.comRegistro)('laboratorioRetencao', async () => {
    const { aplicarRetencao } = require('./conversasOperacao');
    console.log('laboratorio: retenção', JSON.stringify(await aplicarRetencao(admin.firestore(), Date.now() + 7 * 60000)));
    // 6.61: tarefas da barra com mais de 30 dias saem (só contagens; o resultado fica nos documentos).
    const velhas = await admin.firestore().collection(exports.COL_TAREFAS).where('criado_em', '<', new Date(Date.now() - 30 * 86400000)).select().limit(500).get();
    const b = admin.firestore().batch();
    velhas.docs.forEach((x) => b.delete(x.ref));
    if (velhas.size)
        await b.commit();
}));
//# sourceMappingURL=analise.js.map