"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioRetencao = exports.laboratorioFilaAcervo = void 0;
exports.imagensDoArquivo = imagensDoArquivo;
exports.processarDoc = processarDoc;
exports.enfileirar = enfileirar;
exports.processarFila = processarFila;
const admin = require("firebase-admin");
const firestore_1 = require("firebase-admin/firestore");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const helpers_1 = require("../platform/helpers");
const rotinas_1 = require("../shared/rotinas");
const labAcervo_1 = require("../shared/labAcervo");
const labAnalise_1 = require("../shared/labAnalise");
const arquivos_1 = require("../secretaria/arquivos");
const acervoDados_1 = require("./acervoDados");
const ia_1 = require("./ia");
const motor_1 = require("./motor");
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
/** Pega o documento para processar, se ninguém pegou (ou se quem pegou sumiu há mais de 15 min). */
async function pegar(db, id) {
    const ref = db.collection(acervoDados_1.COL_DOCS).doc(id);
    return db.runTransaction(async (tx) => {
        var _a, _b;
        const s = await tx.get(ref);
        const d = s.data();
        if (!d || d.excluido)
            return null;
        const ia = d.ia || {};
        const largado = ia.situacao === 'processando' && Date.now() - (((_b = (_a = ia.desde) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) > PRAZO_PROCESSANDO_MS;
        if (ia.situacao !== 'na_fila' && !largado)
            return null;
        tx.update(ref, { 'ia.situacao': 'processando', 'ia.desde': firestore_1.FieldValue.serverTimestamp(), 'ia.tentativas': (Number(ia.tentativas) || 0) + 1 });
        return Object.assign(Object.assign({}, d), { ia: Object.assign(Object.assign({}, ia), { tentativas: (Number(ia.tentativas) || 0) + 1 }) });
    });
}
/** Processa um documento da fila. Devolve false se não era para processar. */
async function processarDoc(db, id) {
    const d = await pegar(db, id);
    if (!d)
        return false;
    const ref = db.collection(acervoDados_1.COL_DOCS).doc(id);
    const orgId = String(d.organization_id);
    const quem = { uid: String(d.ia.pedido_por_uid || d.enviado_por_uid), nome: String(d.ia.pedido_por || d.enviado_por || 'Laboratório') };
    const fim = (situacao, extra = {}) => ref.update(Object.assign({ 'ia.situacao': situacao, 'ia.atualizado_em': firestore_1.FieldValue.serverTimestamp(), 'ia.desde': firestore_1.FieldValue.delete() }, extra));
    if (d.sem_ia) {
        await fim('sem_ia', { 'ia.motivo': 'Marcado para não ir à IA.' });
        return true;
    }
    const [{ ia: cfgIA, taxonomia }, cfgV] = await Promise.all([(0, acervoDados_1.lerIAdoAcervo)(db, orgId), (0, vetores_1.lerVetores)(db, orgId)]);
    const soVetores = d.ia.so_vetores === true;
    const cfg = soVetores ? Object.assign(Object.assign({}, cfgIA), { leitura: null, analise: null }) : cfgIA;
    const vet = (0, labTrechos_1.modeloParaVetorizar)(cfgV);
    if (!cfg.leitura && !cfg.analise && !vet) {
        await fim('nao_configurado', { 'ia.motivo': 'O órgão não escolheu modelos para a IA do acervo.' });
        return true;
    }
    const passos = {};
    let custo = 0;
    const campos = {};
    try {
        const arq = d.arquivo || {};
        let texto = await (0, acervoDados_1.textoGuardado)(arq);
        let plano = texto ? (0, labAcervo_1.paraTexto)(texto) : '';
        const precisaLer = String(arq.mime).startsWith('image/') || (arq.mime === 'application/pdf' && (0, labAnalise_1.pdfSemTexto)(plano.replace(/\s/g, '').length, Number(arq.paginas) || 1));
        // 1. Leitura de imagem.
        if (precisaLer && !cfg.leitura)
            passos.leitura = { situacao: 'nao_configurado', motivo: 'Sem leitor de imagens configurado: o documento fica sem texto.' };
        if (precisaLer && cfg.leitura) {
            const imagens = await imagensDoArquivo(await (0, arquivos_1.lerOriginal)({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), String(arq.mime));
            if (!imagens.length)
                passos.leitura = { situacao: 'sem_imagem', motivo: 'Não foi possível tirar imagens legíveis do arquivo.' };
            else {
                const paginas = [];
                for (const img of imagens) {
                    const conteudo = [{ tipo: 'texto', texto: 'Transcreva esta página.' }, { tipo: 'imagem', mime: 'image/jpeg', base64: img }];
                    const r = await (0, motor_1.executarIA)(db, Object.assign(Object.assign({ orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_leitura' }, cfg.leitura), { sistema: labAnalise_1.SISTEMA_LEITURA, max_tokens: 4000, mensagens: [{ role: 'user', content: conteudo }] }));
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
                passos.leitura = Object.assign(Object.assign({ situacao: 'feito' }, cfg.leitura), { paginas: paginas.length, em: new Date() });
            }
        }
        // 2. Análise.
        let classificacao = d.classificacao || null;
        let ementa = d.ementa || null;
        if (soVetores) { /* só os vetores */ }
        else if (!cfg.analise)
            passos.analise = { situacao: 'nao_configurado', motivo: 'Sem analista configurado: sem classificação nem ementa automáticas.' };
        else if (!plano.trim())
            passos.analise = { situacao: 'sem_texto', motivo: 'O documento não tem texto para analisar.' };
        else {
            const modelo = await doCatalogo(db, orgId, cfg.analise);
            const { conteudo, cortado } = (0, labAnalise_1.pedidoAnalise)({ titulo: d.titulo, texto: plano, taxonomia, pontos: cfg.pontos, limite: (0, labAnalise_1.limiteCaracteres)(modelo === null || modelo === void 0 ? void 0 : modelo.contexto) });
            const r = await (0, motor_1.executarIA)(db, Object.assign(Object.assign({ orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_analise' }, cfg.analise), { json: true, sistema: labAnalise_1.SISTEMA_ANALISE, max_tokens: cfg.pontos ? 4000 : 2500, mensagens: [{ role: 'user', content: conteudo }] }));
            custo += r.custo_brl;
            const lido = (0, labAnalise_1.lerAnalise)(r.texto, taxonomia, cfg.pontos);
            const meta = Object.assign(Object.assign({}, cfg.analise), { em: new Date(), cortado });
            classificacao = (0, labAnalise_1.manterRevisado)(d.classificacao, Object.assign(Object.assign({}, lido.classificacao), meta));
            ementa = (0, labAnalise_1.manterRevisado)(d.ementa, Object.assign(Object.assign({}, lido.ementa), meta));
            campos.classificacao = classificacao;
            campos.ementa = ementa;
            if (lido.pontos)
                campos.pontos = (0, labAnalise_1.manterRevisado)(d.pontos, Object.assign(Object.assign({}, lido.pontos), meta));
            passos.analise = Object.assign(Object.assign({ situacao: 'feito' }, cfg.analise), { em: new Date(), cortado });
        }
        // 3. Vetores da busca por sentido.
        if (!vet)
            passos.vetores = { situacao: 'nao_configurado', motivo: 'Sem modelo de busca por sentido: a busca fica só por palavras.' };
        else if (!texto || !plano.trim())
            passos.vetores = { situacao: 'sem_texto', motivo: 'Sem texto, o documento não entra na busca por sentido.' };
        else {
            const v = await (0, vetores_1.vetorizarDoc)(db, { id, orgId, titulo: d.titulo, texto, escolha: vet, quem });
            custo += v.custo_brl;
            campos.vetores = { chave: `${vet.provedor}::${vet.modelo}`, trechos: v.trechos, dim: v.dim, em: new Date() };
            passos.vetores = Object.assign(Object.assign({ situacao: 'feito' }, vet), { trechos: v.trechos, em: new Date() });
        }
        if (soVetores)
            delete passos.analise;
        campos.termos = (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({}, d), { nome: arq.nome }), `${plano} ${(0, labAnalise_1.textoDaAnalise)(classificacao, ementa)}`);
        const feito = Object.values(passos).some((p) => p.situacao === 'feito');
        const passosFinais = soVetores ? Object.assign(Object.assign({}, (d.ia.passos || {})), { vetores: passos.vetores }) : passos;
        await fim(feito ? 'concluido' : 'nao_configurado', Object.assign(Object.assign({}, campos), { 'ia.so_vetores': firestore_1.FieldValue.delete(), 'ia.passos': passosFinais, 'ia.custo_brl': custo, 'ia.erro': null, 'ia.motivo': feito ? null : 'Nada a fazer com os modelos configurados.' }));
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const temporario = e instanceof ia_1.ErroIA && e.temporario && d.ia.tentativas < MAX_TENTATIVAS;
        if (!(e instanceof motor_1.Recusa) && !(e instanceof ia_1.ErroIA))
            console.error('laboratorio: análise do acervo falhou', id, e);
        await fim(temporario ? 'na_fila' : 'erro', Object.assign(Object.assign({}, (temporario ? {} : { 'ia.so_vetores': firestore_1.FieldValue.delete() })), { 'ia.erro': msg.slice(0, 500), 'ia.custo_brl': custo }));
    }
    return true;
}
/** Põe documentos na fila, em nome de quem pediu (é quem paga, pelo orçamento). */
async function enfileirar(db, ids, quem, opcoes = {}) {
    for (let i = 0; i < ids.length; i += 400) {
        const lote = db.batch();
        for (const id of ids.slice(i, i + 400)) {
            lote.update(db.collection(acervoDados_1.COL_DOCS).doc(id), {
                'ia.situacao': 'na_fila', 'ia.pedido_por_uid': quem.uid, 'ia.pedido_por': quem.nome, 'ia.pedido_em': firestore_1.FieldValue.serverTimestamp(), 'ia.tentativas': 0, 'ia.erro': null,
                'ia.so_vetores': opcoes.soVetores ? true : firestore_1.FieldValue.delete(),
            });
        }
        await lote.commit();
    }
    return ids.length;
}
/** Processa a fila (de um órgão ou de todos) até o prazo. */
async function processarFila(db, a) {
    let processados = 0;
    const base = () => {
        let q = db.collection(acervoDados_1.COL_DOCS).where('ia.situacao', '==', 'na_fila');
        if (a.orgId)
            q = q.where('organization_id', '==', a.orgId);
        return q;
    };
    while (Date.now() < a.ate) {
        const lote = await base().select().limit(5).get();
        if (lote.empty)
            break;
        let algum = false;
        for (const x of lote.docs) {
            if (Date.now() >= a.ate)
                break;
            if (await processarDoc(db, x.id)) {
                processados++;
                algum = true;
            }
        }
        if (!algum)
            break;
    }
    const restantes = (await base().count().get()).data().count;
    if (a.orgId && !restantes)
        await (0, vetores_1.concluirTroca)(db, a.orgId);
    return { processados, restantes };
}
/** O que ficou para trás: fila e análises largadas por uma tela fechada ou uma function interrompida. */
exports.laboratorioFilaAcervo = (0, scheduler_1.onSchedule)({ schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 540, memory: '2GiB' }, (0, rotinas_1.comRegistro)('laboratorioFilaAcervo', async () => {
    var _a, _b, _c;
    const db = admin.firestore();
    // Fontes internas vencidas (de hora em hora) antes da fila: o que entrar já é analisado nesta rodada.
    const { sincronizarFontes } = require('./fontes');
    await sincronizarFontes(db, Date.now() + 2 * 60000);
    // Turnos do assistente largados (tela fechada antes de rodar; function interrompida).
    const { retomarTurnos } = require('./assistente');
    await retomarTurnos(db, Date.now() + 3 * 60000);
    // Etapa 14: ações automáticas por agenda e por evento.
    const { rodarAutomacoes } = require('./automacoes');
    await rodarAutomacoes(db, Date.now() + 2 * 60000).catch((e) => console.error('laboratorio: ações automáticas', e));
    const largados = await db.collection(acervoDados_1.COL_DOCS).where('ia.situacao', '==', 'processando').select('ia').limit(50).get();
    for (const x of largados.docs) {
        if (Date.now() - (((_c = (_b = (_a = x.data().ia) === null || _a === void 0 ? void 0 : _a.desde) === null || _b === void 0 ? void 0 : _b.toMillis) === null || _c === void 0 ? void 0 : _c.call(_b)) || 0) > PRAZO_PROCESSANDO_MS)
            await x.ref.update({ 'ia.situacao': 'na_fila' });
    }
    await processarFila(db, { ate: Date.now() + 6 * 60000 });
    const trocas = await db.collection('labConfig').where('vetores.alvo.modelo', '>', '').select().limit(50).get();
    for (const c of trocas.docs)
        await (0, vetores_1.concluirTroca)(db, c.id);
    await (0, vetores_1.limparTrechos)(db, Date.now() + 60000);
}));
/** Etapa 15: retenção (conversas, lixeira, anexos e registro de uso), uma vez por dia de madrugada. */
exports.laboratorioRetencao = (0, scheduler_1.onSchedule)({ schedule: 'every day 03:30', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 540, memory: '512MiB' }, (0, rotinas_1.comRegistro)('laboratorioRetencao', async () => {
    const { aplicarRetencao } = require('./conversasOperacao');
    console.log('laboratorio: retenção', JSON.stringify(await aplicarRetencao(admin.firestore(), Date.now() + 8 * 60000)));
}));
//# sourceMappingURL=analise.js.map