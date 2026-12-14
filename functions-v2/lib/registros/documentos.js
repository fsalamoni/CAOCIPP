"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registroDocumento = void 0;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const status_1 = require("../shared/status");
const vinculo_1 = require("../shared/vinculo");
const permissions_1 = require("../shared/permissions");
const history_1 = require("../shared/history");
const secretaria_1 = require("../shared/secretaria");
const documento_1 = require("../shared/documento");
const markdown_1 = require("../shared/markdown");
const labArtefatos_1 = require("../shared/labArtefatos");
const registroDocumentos_1 = require("../shared/registroDocumentos");
const arquivos_1 = require("../secretaria/arquivos");
const autos_1 = require("../secretaria/autos");
const pdfDocumento_1 = require("../secretaria/pdfDocumento");
const docxExportar_1 = require("../secretaria/docxExportar");
const paraEditor_1 = require("../secretaria/paraEditor");
const arquivosDoRegistro_1 = require("./arquivosDoRegistro");
const extrair_1 = require("../laboratorio/extrair");
const acervoDados_1 = require("../laboratorio/acervoDados");
const labAcervo_1 = require("../shared/labAcervo");
const context_1 = require("../secretaria/context");
const avisosDocumentos_1 = require("./avisosDocumentos");
const devolucaoOrgao_1 = require("../laboratorio/devolucaoOrgao");
const labApoio_1 = require("../shared/labApoio");
/**
 * Documentos de Consultas, Expedientes e Parcerias (e dos aditivos de
 * Parceria): minuta redigida no editor ou enviada, anexos em ordem e o
 * documento aprovado, com ou sem a assinatura da plataforma. Regras em
 * shared/registroDocumentos.ts; arquivos guardados como no Processo
 * Eletrônico (original intacto, compactado sem perda quando compensa; texto
 * do editor em JSON, no banco até 700 KB e compactado no Storage acima).
 *
 * Subcoleção `documentos` do registro (ou do aditivo), fechada ao navegador
 * (firestore.rules não a lista); arquivos em registros/{órgão}/{módulo}/...,
 * que o storage.rules nega. Tudo passa por aqui.
 */
const REGION = 'southamerica-east1';
const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
exports.registroDocumento = (0, https_1.onCall)(
// Arquivos de até 50 MB (conversão e PDF pedem memória e tempo), como no Processo Eletrônico.
{ region: REGION, memory: '1GiB', timeoutSeconds: 300 }, async (request) => {
    var _a, _b, _c, _d, _e;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre para continuar');
    const uid = request.auth.uid;
    const p = request.data || {};
    const orgId = (0, secretaria_1.texto)(p.organizationId, 128);
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado');
    const db = admin.firestore();
    const [memSnap, orgSnap] = await Promise.all([db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(), db.collection('organizations').doc(orgId).get()]);
    const mem = memSnap.data();
    if (!memSnap.exists || !mem || (0, vinculo_1.vinculoBloqueado)(mem) || !orgSnap.exists)
        throw new https_1.HttpsError('permission-denied', 'Você não é membro deste órgão');
    const org = orgSnap.data() || {};
    const userName = String(mem.user_name || request.auth.token.name || 'Membro');
    const m = String(p.modulo || '');
    if (!registroDocumentos_1.MODULOS.includes(m))
        throw new https_1.HttpsError('invalid-argument', 'Módulo inválido');
    const admin_ = (0, permissions_1.hasOrgPermission)(mem, registroDocumentos_1.PERMISSAO_MODULO[m]);
    const cfg = (0, registroDocumentos_1.sanitizeConfig)(m, (org.documentosRegistros || {})[m]);
    if (p.action === 'salvarConfig') {
        if (!admin_)
            throw new https_1.HttpsError('permission-denied', `Só quem configura ${registroDocumentos_1.NOME_MODULO[m]} muda esta regra`);
        const nova = (0, registroDocumentos_1.sanitizeConfig)(m, p.config);
        await orgSnap.ref.update({ [`documentosRegistros.${m}`]: nova });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: userName, action: 'UPDATE_DOCUMENTOS_REGISTROS',
            details: { modulo: m, enabled: nova.enabled, assinatura: nova.assinatura }, timestamp: new Date().toISOString(),
        });
        return { success: true, config: nova };
    }
    // O registro (ou o aditivo), do mesmo órgão.
    const regId = (0, secretaria_1.texto)(p.registroId, 128);
    if (!regId)
        throw new https_1.HttpsError('invalid-argument', 'Registro não informado');
    const regRef = db.collection(m).doc(regId);
    const regSnap = await regRef.get();
    if (!regSnap.exists || ((_a = regSnap.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId)
        throw new https_1.HttpsError('not-found', 'Registro não encontrado');
    let alvoRef = regRef;
    let alvo = regSnap.data() || {};
    const aditivoId = (0, secretaria_1.texto)(p.aditivoId, 128) || undefined;
    if (aditivoId) {
        if (m !== 'parcerias')
            throw new https_1.HttpsError('invalid-argument', 'Aditivo só em Parcerias');
        const s = await regRef.collection('aditivos').doc(aditivoId).get();
        if (!s.exists)
            throw new https_1.HttpsError('not-found', 'Aditivo não encontrado');
        alvoRef = s.ref;
        alvo = s.data() || {};
    }
    const fase = m === 'parcerias' ? (0, status_1.calculateParceriaStatus)(alvo) : (0, status_1.calculateStatus)(alvo);
    const docsCol = alvoRef.collection('documentos');
    const base = (0, arquivosDoRegistro_1.caminhoRegistro)(orgId, m, regId, aditivoId);
    // Equipes da Estrutura e equipes (unidades ativas do órgão).
    const unSnap = await db.collection('secUnidades').where('organization_id', '==', orgId).get();
    const unidades = unSnap.docs.map((d) => d.data()).filter((u) => u.ativa !== false && !u.excluida).map((u) => ({ lotacoes: (0, secretaria_1.lotacoesDe)(u), decide: (0, secretaria_1.unidadeDecide)(u) }));
    const pode = (0, registroDocumentos_1.permissoesNaFase)(cfg, fase, {
        uid, admin: admin_, funcao: String(mem.function || ''), responsavel: alvo.responsible_user_id || null, unidades,
    });
    const exigir = (ok, msg) => { if (!ok)
        throw new https_1.HttpsError('permission-denied', msg); };
    const exigirLigado = () => { if (!cfg.enabled)
        throw new https_1.HttpsError('failed-precondition', `Os documentos não estão ligados em ${registroDocumentos_1.NOME_MODULO[m]}. O administrador do órgão liga no Painel Administrativo.`); };
    const exigirRedigir = () => {
        exigirLigado();
        if (!pode.elaboracao && !pode.aprovacao)
            throw new https_1.HttpsError('failed-precondition', `Na fase "${fase}" não se inserem documentos. Fases de elaboração: ${cfg.fases_elaboracao.join(', ') || 'nenhuma'}.`);
        exigir(pode.redige, 'Você não tem a atribuição para inserir ou redigir documentos neste registro');
    };
    const exigirAprovar = () => {
        exigirLigado();
        if (!pode.aprovacao)
            throw new https_1.HttpsError('failed-precondition', `Na fase "${fase}" não se aprova minuta. Fases de aprovação: ${cfg.fases_aprovacao.join(', ') || 'nenhuma'}.`);
        exigir(pode.aprova, 'Você não tem a atribuição para aprovar a minuta deste registro');
    };
    const lerDoc = async (tx) => {
        const id = (0, secretaria_1.texto)(p.docId, 128);
        if (!id)
            throw new https_1.HttpsError('invalid-argument', 'Documento não informado');
        const r = docsCol.doc(id);
        const s = tx ? await tx.get(r) : await r.get();
        if (!s.exists)
            throw new https_1.HttpsError('not-found', 'Documento não encontrado');
        return { ref: r, doc: s.data() };
    };
    const agora = new Date();
    const agoraIso = agora.toISOString();
    const todos = async () => (await docsCol.get()).docs.map((d) => (Object.assign({ id: d.id }, d.data())));
    // Registro no histórico do registro (mesmo formato do activity_log) e o resumo que o Kanban mostra; nunca falha o ato.
    const registrar = async (acao) => {
        const entrada = { date: agoraIso.slice(0, 10), time: agora.toTimeString().split(' ')[0], user_id: uid, user_name: userName, action: acao, timestamp: agoraIso };
        try {
            await alvoRef.update({ activity_log: firestore_1.FieldValue.arrayUnion(entrada), documentos_resumo: (0, registroDocumentos_1.resumoDocumentos)(await todos()) });
            await alvoRef.collection('history').doc((0, history_1.historyEntryId)(entrada)).set(Object.assign(Object.assign({}, entrada), { created_at: firestore_1.FieldValue.serverTimestamp() }));
        }
        catch (e) {
            console.error('[registroDocumento] histórico', regId, e);
        }
    };
    const num = (0, avisosDocumentos_1.numeroDe)(regSnap.data() || {});
    const avisarMinutaNaAprovacao = async (titulo) => {
        if (!pode.aprovacao)
            return;
        const quem = await (0, avisosDocumentos_1.aprovadores)(db, orgId, m, cfg, alvo).catch(() => []);
        await (0, avisosDocumentos_1.avisar)(db, orgId, m, regId, quem, `Minuta para aprovar: ${titulo}`, `${userName} inseriu a minuta em ${avisosDocumentos_1.UM[m]}${num ? ` ${num}` : ''}, na fase "${fase}".`, uid);
    };
    if (p.action === 'listar') {
        const docs = await todos();
        const ordem = (d) => (d.papel === 'anexo' ? 1 : 0);
        const lista = docs.map((d) => ({
            id: d.id, papel: d.papel, situacao: d.situacao, titulo: d.titulo, tipo: d.tipo, origem: d.origem, mime: d.mime, nome_arquivo: d.nome_arquivo,
            tamanho: d.tamanho, sha256: d.sha256, ordem: d.ordem, autor_nome: d.autor_nome, autor_uid: d.autor_uid, criado_em: d.criado_em,
            editado_em: d.editado_em, editado_por_nome: d.editado_por_nome, aprovado_em: d.aprovado_em, aprovado_por_nome: d.aprovado_por_nome,
            assinatura: d.assinatura || null, correcao: d.correcao || null, versoes_qtd: d.versoes_qtd || 0, rotulo: (0, registroDocumentos_1.rotulo)(d, docs),
            // Caracteres do texto lido na entrada (null: arquivo antigo ou do editor; 0: sem texto, como imagem).
            texto_caracteres: typeof d.texto_caracteres === 'number' ? d.texto_caracteres : null,
            assistente: d.assistente ? { versao: d.assistente.versao, sem_edicao: d.assistente.sha256 === d.sha256 } : null,
        })).sort((a, b) => ordem(a) - ordem(b) || (a.papel === 'anexo'
            ? (0, registroDocumentos_1.anexosEmOrdem)(docs).findIndex((x) => x.id === a.id) - (0, registroDocumentos_1.anexosEmOrdem)(docs).findIndex((x) => x.id === b.id)
            : String(a.criado_em).localeCompare(String(b.criado_em))));
        return {
            documentos: lista, fase,
            config: { enabled: cfg.enabled, fases_elaboracao: cfg.fases_elaboracao, fases_aprovacao: cfg.fases_aprovacao, assinatura: cfg.assinatura },
            pode: Object.assign(Object.assign({}, pode), { redige: cfg.enabled && pode.redige, aprova: cfg.enabled && pode.aprova }),
        };
    }
    // O texto (do editor, ou convertido do arquivo enviado) para baixar em docx, md, json e txt.
    const textoDoDoc = async (d) => {
        if (d.origem === 'editor')
            return (await (0, arquivos_1.lerConteudo)(d));
        return (await (0, paraEditor_1.arquivoParaEditor)(await (0, arquivos_1.lerOriginal)(d), String(d.mime), String(d.titulo))).conteudo;
    };
    if (p.action === 'baixar') {
        const { doc } = await lerDoc();
        const formato = String(p.formato || 'original');
        if (!registroDocumentos_1.FORMATOS.includes(formato))
            throw new https_1.HttpsError('invalid-argument', 'Formato inválido');
        const rot = (0, registroDocumentos_1.rotulo)(Object.assign({ id: p.docId }, doc), await todos());
        const titulo = String(doc.titulo || 'documento');
        const cfgDoc = await (0, autos_1.lerConfigDocumento)(db, orgId);
        try {
            if (formato === 'original') {
                if (doc.origem !== 'upload')
                    throw new https_1.HttpsError('failed-precondition', 'Documento redigido no editor: escolha PDF, Word, Markdown, JSON ou texto');
                return (0, arquivos_1.entregar)(await (0, arquivos_1.lerOriginal)(doc), (0, registroDocumentos_1.nomeParaBaixar)(rot, String(doc.nome_arquivo || titulo).replace(/\.[^.]+$/, ''), secretaria_1.TIPOS_ARQUIVO_PERMITIDOS[String(doc.mime)] || 'bin'), String(doc.mime), uid);
            }
            if (formato === 'pdf') {
                const assinaturas = doc.assinatura ? [doc.assinatura] : [];
                let pdf;
                if (doc.origem === 'editor') {
                    pdf = (await (0, pdfDocumento_1.renderizarDocumento)((await (0, arquivos_1.lerConteudo)(doc)), cfgDoc, Object.assign(Object.assign({ assinaturas, sha256: doc.sha256 }, (((_b = doc.assinatura) === null || _b === void 0 ? void 0 : _b.codigo) ? { conferencia: { codigo: doc.assinatura.codigo, url: (0, autos_1.urlConferencia)(doc.assinatura.codigo) } } : {})), (doc.situacao !== 'aprovado' && doc.papel === 'minuta' ? { marcaDagua: 'MINUTA' } : {})))).buffer;
                }
                else {
                    pdf = await (0, autos_1.pdfDoDocumento)(doc, cfgDoc);
                    if (doc.assinatura)
                        pdf = await comFolhaDeAssinatura(pdf, titulo, doc);
                }
                return (0, arquivos_1.entregar)(Buffer.from(pdf), (0, registroDocumentos_1.nomeParaBaixar)(rot, titulo, 'pdf'), 'application/pdf', uid);
            }
            if (formato === 'docx' && doc.origem === 'upload' && doc.mime === MIME_DOCX) {
                return (0, arquivos_1.entregar)(await (0, arquivos_1.lerOriginal)(doc), (0, registroDocumentos_1.nomeParaBaixar)(rot, titulo, 'docx'), MIME_DOCX, uid);
            }
            const conteudo = await textoDoDoc(doc);
            if (formato === 'docx')
                return (0, arquivos_1.entregar)(await (0, docxExportar_1.docParaDocx)(conteudo, cfgDoc, { titulo }), (0, registroDocumentos_1.nomeParaBaixar)(rot, titulo, 'docx'), MIME_DOCX, uid);
            if (formato === 'md')
                return (0, arquivos_1.entregar)(Buffer.from(`<!-- ${rot}: ${titulo} -->\n\n${(0, markdown_1.docParaMarkdown)(conteudo)}`, 'utf8'), (0, registroDocumentos_1.nomeParaBaixar)(rot, titulo, 'md'), 'text/markdown', uid);
            if (formato === 'txt')
                return (0, arquivos_1.entregar)(Buffer.from(`${rot}: ${titulo}\n\n${(0, documento_1.docParaTexto)(conteudo)}\n`, 'utf8'), (0, registroDocumentos_1.nomeParaBaixar)(rot, titulo, 'txt'), 'text/plain', uid);
            const json = {
                rotulo: rot, titulo, tipo: doc.tipo || null, papel: doc.papel, situacao: doc.situacao || null, origem: doc.origem,
                nome_arquivo: doc.nome_arquivo || null, sha256: doc.sha256 || null, criado_em: doc.criado_em, autor: doc.autor_nome || null,
                aprovado_em: doc.aprovado_em || null, aprovado_por: doc.aprovado_por_nome || null, assinatura: doc.assinatura || null, conteudo,
            };
            return (0, arquivos_1.entregar)(Buffer.from(JSON.stringify(json, null, 2), 'utf8'), (0, registroDocumentos_1.nomeParaBaixar)(rot, titulo, 'json'), 'application/json', uid);
        }
        catch (e) {
            if (e instanceof https_1.HttpsError)
                throw e;
            console.error('[registroDocumento] baixar', e);
            throw new https_1.HttpsError('failed-precondition', 'Não foi possível converter este arquivo para o formato pedido. Baixe o original.');
        }
    }
    if (p.action === 'converter') {
        exigirRedigir();
        const mime = String(p.mime || '');
        if (!secretaria_1.TIPOS_ARQUIVO_PERMITIDOS[mime])
            throw new https_1.HttpsError('invalid-argument', 'Tipo de arquivo não aceito');
        const buf = await (0, arquivos_1.lerArquivoEnviado)(p, uid, mime);
        try {
            return await (0, paraEditor_1.arquivoParaEditor)(buf, mime, (0, secretaria_1.texto)(p.nomeArquivo) || 'Arquivo');
        }
        catch (e) {
            throw new https_1.HttpsError('invalid-argument', e instanceof Error ? e.message : 'Arquivo inválido');
        }
    }
    if (p.action === 'paraEditor') {
        exigirRedigir();
        const { doc } = await lerDoc();
        if (doc.papel !== 'minuta' || doc.situacao === 'aprovado')
            throw new https_1.HttpsError('failed-precondition', 'Só a minuta ainda não aprovada abre no editor');
        if (doc.origem === 'editor')
            return { titulo: doc.titulo, tipo: doc.tipo, conteudo: await (0, arquivos_1.lerConteudo)(doc), avisos: [] };
        try {
            return Object.assign({ titulo: doc.titulo, tipo: doc.tipo, nomeArquivo: doc.nome_arquivo }, (await (0, paraEditor_1.arquivoParaEditor)(await (0, arquivos_1.lerOriginal)(doc), String(doc.mime), String(doc.titulo))));
        }
        catch (e) {
            throw new https_1.HttpsError('invalid-argument', e instanceof Error ? e.message : 'Arquivo inválido');
        }
    }
    if (p.action === 'criarMinuta' || p.action === 'upload') {
        exigirRedigir();
        const papel = p.action === 'criarMinuta' ? 'minuta' : (p.papel === 'anexo' ? 'anexo' : p.papel === 'minuta' ? 'minuta' : '');
        if (!papel)
            throw new https_1.HttpsError('invalid-argument', 'Diga se o arquivo é a minuta ou um anexo');
        const titulo = (0, secretaria_1.texto)(p.titulo) || (0, secretaria_1.texto)(p.nomeArquivo);
        if (!titulo)
            throw new https_1.HttpsError('invalid-argument', 'Informe o título do documento');
        const ref = docsCol.doc();
        const ordem = papel === 'anexo' ? (0, registroDocumentos_1.anexosEmOrdem)(await todos()).length + 1 : undefined;
        const comum = Object.assign(Object.assign(Object.assign({ papel }, (papel === 'minuta' ? { situacao: 'minuta' } : {})), (ordem ? { ordem } : {})), { titulo, tipo: (0, secretaria_1.texto)(p.tipo, 60) || (papel === 'anexo' ? 'Anexo' : 'Minuta'), autor_uid: uid, autor_nome: userName, criado_em: agoraIso, fase_ao_criar: fase });
        const path = `${base}/${ref.id}`;
        // 14/12/2026: o despacho de devolução da triagem entra como o .docx preenchido no modelo do órgão (o original
        // fica intacto: baixar em Word devolve o arquivo com a página e a formatação do modelo; abrir no editor converte).
        let pronto = null;
        if (p.action === 'criarMinuta' && p.assistente && p.peca === 'devolucao') {
            const snapA = await db.collection('labApoio').doc((0, secretaria_1.texto)(p.assistente, 128)).get();
            const a = snapA.data();
            if (!a || a.ensaio || a.organization_id !== orgId || (a.modulo || 'processes') !== m || a.registro_id !== regId || ((_c = a.pedido) === null || _c === void 0 ? void 0 : _c.tipo) !== 'triagem' || !['concluida', 'concluida_aviso'].includes(a.status)) {
                throw new https_1.HttpsError('failed-precondition', 'A triagem não está pronta neste registro');
            }
            if (!a.devolucao)
                throw new https_1.HttpsError('failed-precondition', 'Gere o despacho de devolução antes de levá-lo ao editor');
            const labDoc = (await db.collection('labConfig').doc(orgId).get()).data() || {};
            const { docx } = await (0, devolucaoOrgao_1.despachoDaTriagem)(snapA, regSnap.data() || {}, (0, labApoio_1.configApoio)(labDoc.apoio).triagem, String(org.name || ''), orgId, labDoc);
            pronto = { buf: docx, assistente: { analise_id: snapA.id, versao: Number(a.versao) || 1, em: agoraIso, sha256: (0, secretaria_1.sha256)(docx), por: uid } };
        }
        if (p.action === 'criarMinuta' && !pronto) {
            // Minuta que nasce da análise preliminar: a análise tem de ser deste registro e estar pronta; o texto
            // vem da própria análise (o `conteudo` mandado pela tela é ignorado), para o selo "sem edição" valer.
            let a;
            if (p.assistente) {
                const refA = db.collection('labApoio').doc((0, secretaria_1.texto)(p.assistente, 128));
                a = (await refA.get()).data();
                if (!a || a.ensaio || a.organization_id !== orgId || (a.modulo || 'processes') !== m || a.registro_id !== regId || !['concluida', 'concluida_aviso'].includes(a.status)) {
                    throw new https_1.HttpsError('failed-precondition', 'A análise preliminar não está pronta neste registro');
                }
                // Triagem: leva o relatório (enquadramento + seções 1 a 4) ou a devolução gerada nela.
                const peca = p.peca === 'relatorio' || p.peca === 'devolucao' ? p.peca : 'minuta';
                if ((peca === 'minuta') === (((_d = a.pedido) === null || _d === void 0 ? void 0 : _d.tipo) === 'triagem'))
                    throw new https_1.HttpsError('failed-precondition', 'Esta análise não tem essa peça');
                const saida = async (id) => (await refA.collection('saidas').doc(id).get()).data() || {};
                const minuta = (peca === 'devolucao' ? String(((_e = a.devolucao) === null || _e === void 0 ? void 0 : _e.texto) || '')
                    : peca === 'relatorio' ? [String((await saida('triagem')).relatorio || ''), String((await saida('enquadramento')).secao5 || '')].filter(Boolean).join('\n\n')
                        : String((await saida('minuta')).texto || '')).trim();
                if (!minuta)
                    throw new https_1.HttpsError('failed-precondition', peca === 'devolucao' ? 'Gere a minuta de devolução antes de levá-la ao editor' : 'Esta análise não tem essa peça');
                p.conteudo = (0, labArtefatos_1.markdownParaDoc)(minuta);
            }
            let conteudo;
            try {
                conteudo = (0, documento_1.sanitizeDoc)(p.conteudo);
            }
            catch (e) {
                throw new https_1.HttpsError('invalid-argument', e instanceof Error ? e.message : 'Documento inválido');
            }
            const hash = (0, secretaria_1.sha256)((0, secretaria_1.jsonCanonico)(conteudo));
            const assistente = a ? { analise_id: (0, secretaria_1.texto)(p.assistente, 128), versao: Number(a.versao) || 1, em: agoraIso, sha256: hash, por: uid } : null;
            await ref.set(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({}, comum), { origem: 'editor' }), (0, arquivos_1.semApagar)(await (0, arquivos_1.camposDoConteudo)(path, conteudo, hash))), { sha256: hash, fontes: autos_1.FONTES_ATUAIS }), (assistente ? { assistente } : {})));
            await registrar(assistente ? `Minuta da análise preliminar do assistente (versão ${assistente.versao}) levada ao editor: ${titulo}` : `Minuta redigida: ${titulo}`);
            if (assistente) {
                await db.collection('auditLogs').add({
                    organization_id: orgId, user_id: uid, user_name: userName, action: 'ANALISE_PRELIMINAR_LEVADA_AO_EDITOR',
                    details: { analise: assistente.analise_id, registro: regId, versao: assistente.versao, documento: ref.id }, timestamp: firestore_1.FieldValue.serverTimestamp(),
                });
            }
            await avisarMinutaNaAprovacao(titulo);
            return { success: true, id: ref.id };
        }
        const mime = pronto ? MIME_DOCX : String(p.mime || '');
        if (!secretaria_1.TIPOS_ARQUIVO_PERMITIDOS[mime])
            throw new https_1.HttpsError('invalid-argument', 'Tipo de arquivo não aceito');
        const buf = pronto ? pronto.buf : await (0, arquivos_1.lerArquivoEnviado)(p, uid, mime);
        const hash = (0, secretaria_1.sha256)(buf);
        const nomeArquivo = pronto ? `${titulo.replace(/[\\/:*?"<>|]+/g, '-')}.docx` : (0, secretaria_1.texto)(p.nomeArquivo) || titulo;
        const bucket = admin.storage().bucket();
        const guardado = await (0, arquivos_1.gravarOriginal)(path, buf, mime);
        // Versão de leitura para o PDF (o original fica intacto); se falhar, o PDF sai do original.
        let leitura = null;
        let v = null;
        try {
            v = await (0, autos_1.versaoDeLeitura)(buf, { mime, titulo, nome_arquivo: nomeArquivo, sha256: hash });
            if (v) {
                await bucket.file(`${path}.leitura.pdf`).save(Buffer.from(v), { contentType: 'application/pdf', resumable: false });
                leitura = { leitura_path: `${path}.leitura.pdf`, leitura_tamanho: v.length };
            }
        }
        catch (e) {
            console.warn('[registroDocumento] versão de leitura não gerada', e);
        }
        // Texto lido uma vez, na entrada: estruturado (páginas e blocos) e compactado (gzip) ao lado do original,
        // para a análise preliminar e o acervo não relerem o arquivo a cada uso. Se falhar, eles leem o original.
        let lido = null;
        try {
            const t = await (0, extrair_1.extrairTexto)(buf, mime);
            if (t) {
                await (0, acervoDados_1.guardarTexto)(`${path}.texto.json.gz`, t);
                lido = { texto_path: `${path}.texto.json.gz`, texto_caracteres: (0, labAcervo_1.paraTexto)(t).trim().length };
            }
        }
        catch (e) {
            console.warn('[registroDocumento] texto não lido', e);
        }
        try {
            await ref.set(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({}, comum), { origem: 'upload', mime, nome_arquivo: nomeArquivo, tamanho: buf.length, sha256: hash, storage_path: path, paginas: await (0, autos_1.paginasDeArquivo)(buf, mime, false, leitura ? v : null).catch(() => 1), fontes: autos_1.FONTES_ATUAIS }), guardado), (leitura || {})), (lido || {})), (pronto ? { assistente: pronto.assistente } : {})));
        }
        catch (e) {
            await bucket.deleteFiles({ prefix: path }).catch(() => undefined);
            throw e;
        }
        if (pronto) {
            await registrar(`Despacho de devolução da triagem do assistente (versão ${pronto.assistente.versao}) levado aos documentos: ${titulo}`);
            await db.collection('auditLogs').add({
                organization_id: orgId, user_id: uid, user_name: userName, action: 'ANALISE_PRELIMINAR_LEVADA_AO_EDITOR',
                details: { analise: pronto.assistente.analise_id, registro: regId, versao: pronto.assistente.versao, documento: ref.id, peca: 'devolucao' }, timestamp: firestore_1.FieldValue.serverTimestamp(),
            });
            await avisarMinutaNaAprovacao(titulo);
            return { success: true, id: ref.id };
        }
        await registrar(`${papel === 'anexo' ? `Anexo ${ordem} inserido` : 'Minuta inserida'}: ${titulo}`);
        if (papel === 'minuta')
            await avisarMinutaNaAprovacao(titulo);
        return { success: true, id: ref.id };
    }
    if (p.action === 'editarMinuta') {
        exigirRedigir();
        let conteudo;
        try {
            conteudo = (0, documento_1.sanitizeDoc)(p.conteudo);
        }
        catch (e) {
            throw new https_1.HttpsError('invalid-argument', e instanceof Error ? e.message : 'Documento inválido');
        }
        const novoSha = (0, secretaria_1.sha256)((0, secretaria_1.jsonCanonico)(conteudo));
        const campos = await (0, arquivos_1.camposDoConteudo)(`${base}/${(0, secretaria_1.texto)(p.docId, 128)}`, conteudo, novoSha);
        const { titulo, devolveu } = await db.runTransaction(async (tx) => {
            const { ref, doc } = await lerDoc(tx);
            if (doc.papel !== 'minuta' || doc.situacao === 'aprovado')
                throw new https_1.HttpsError('failed-precondition', 'Documento aprovado não se altera');
            // Arquivo aberto no editor: o original fica guardado como versão anterior; texto de outra pessoa também.
            const converte = doc.origem === 'upload';
            const anterior = converte
                ? { autor_nome: doc.autor_nome, titulo: doc.titulo, origem: 'upload', nome_arquivo: doc.nome_arquivo, mime: doc.mime, storage_path: doc.storage_path, compactado: doc.compactado || null, sha256: doc.sha256, leitura_path: doc.leitura_path || null }
                : (0, secretaria_1.versaoAnterior)(doc, uid, novoSha);
            if (anterior)
                tx.set(ref.collection('versoes').doc(), Object.assign(Object.assign(Object.assign({}, anterior), (converte ? {} : (0, arquivos_1.copiaDoConteudo)(doc))), { substituida_em: agoraIso, substituida_por: userName }));
            const t = (0, secretaria_1.texto)(p.titulo) || String(doc.titulo);
            tx.update(ref, Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign(Object.assign({}, campos), { sha256: novoSha, titulo: t }), ((0, secretaria_1.texto)(p.tipo, 60) ? { tipo: (0, secretaria_1.texto)(p.tipo, 60) } : {})), { editado_em: agoraIso, editado_por: uid, editado_por_nome: userName }), (anterior ? { versoes_qtd: firestore_1.FieldValue.increment(1) } : {})), (converte ? { origem: 'editor', convertido_de: String(doc.nome_arquivo || ''), mime: firestore_1.FieldValue.delete(), nome_arquivo: firestore_1.FieldValue.delete(), storage_path: firestore_1.FieldValue.delete(), compactado: firestore_1.FieldValue.delete(), tamanho: firestore_1.FieldValue.delete(), tamanho_armazenado: firestore_1.FieldValue.delete(), leitura_path: firestore_1.FieldValue.delete(), leitura_tamanho: firestore_1.FieldValue.delete(), texto_path: firestore_1.FieldValue.delete(), texto_caracteres: firestore_1.FieldValue.delete() } : {})), (doc.correcao ? { correcao: firestore_1.FieldValue.delete(), correcao_anterior: Object.assign(Object.assign({}, doc.correcao), { corrigida_em: agoraIso, corrigida_por: userName }) } : {})));
            return { titulo: t, devolveu: doc.correcao ? String(doc.correcao.por_uid || '') : '' };
        });
        await registrar(`Minuta editada: ${titulo}`);
        if (devolveu)
            await (0, avisosDocumentos_1.avisar)(db, orgId, m, regId, [devolveu], `Minuta corrigida: ${titulo}`, `${userName} corrigiu a minuta que você devolveu (${avisosDocumentos_1.UM[m]}${num ? ` ${num}` : ''}).`, uid);
        return { success: true };
    }
    if (p.action === 'ordenarAnexos') {
        exigirRedigir();
        const anexos = (0, registroDocumentos_1.anexosEmOrdem)(await todos());
        const ids = (0, registroDocumentos_1.novaOrdem)(anexos.map((a) => a.id), p.ids);
        if (!ids)
            throw new https_1.HttpsError('invalid-argument', 'A nova ordem precisa ter todos os anexos, uma vez cada');
        const lote = db.batch();
        ids.forEach((id, i) => lote.update(docsCol.doc(id), { ordem: i + 1 }));
        await lote.commit();
        await registrar('Ordem dos anexos alterada');
        return { success: true };
    }
    if (p.action === 'excluir') {
        exigirRedigir();
        const { ref, doc } = await lerDoc();
        if (doc.situacao === 'aprovado')
            throw new https_1.HttpsError('failed-precondition', 'Documento aprovado não se exclui');
        exigir(doc.autor_uid === uid || pode.aprova || admin_, 'Só quem inseriu o documento, quem aprova ou quem configura o módulo o exclui');
        await db.recursiveDelete(ref);
        await admin.storage().bucket().deleteFiles({ prefix: `${base}/${ref.id}` }).catch(() => undefined);
        // Os anexos que ficaram voltam a ser 1, 2, 3... sem buraco.
        if (doc.papel === 'anexo') {
            const resto = (0, registroDocumentos_1.anexosEmOrdem)(await todos());
            if (resto.length) {
                const lote = db.batch();
                resto.forEach((a, i) => lote.update(docsCol.doc(a.id), { ordem: i + 1 }));
                await lote.commit();
            }
        }
        await registrar(`${doc.papel === 'anexo' ? 'Anexo' : 'Minuta'} excluído: ${doc.titulo}`);
        return { success: true };
    }
    if (p.action === 'aprovar') {
        exigirAprovar();
        const assinar = cfg.assinatura === 'obrigatoria' || (cfg.assinatura === 'opcional' && p.assinar === true);
        const r = await db.runTransaction(async (tx) => {
            const { ref, doc } = await lerDoc(tx);
            if (doc.papel !== 'minuta')
                throw new https_1.HttpsError('failed-precondition', 'Só a minuta se aprova; os anexos acompanham');
            if (doc.situacao === 'aprovado')
                throw new https_1.HttpsError('failed-precondition', 'Esta minuta já foi aprovada');
            // Revisão humana: minuta do assistente que ninguém alterou só se aprova com a marcação expressa.
            if (doc.assistente && doc.assistente.sha256 === doc.sha256 && p.revisei !== true) {
                throw new https_1.HttpsError('failed-precondition', 'Esta minuta veio do assistente e não foi alterada: marque "Revisei esta minuta" para aprovar');
            }
            // Assinatura eletrônica simples (Lei 14.063/2020, art. 4º, I): a conta autenticada, amarrada ao hash do conteúdo.
            const assinatura = assinar ? { uid, nome: userName, em: agoraIso, sha256: doc.sha256, nivel: 'simples', codigo: (0, autos_1.novoCodigo)() } : null;
            // Conferência pública pelo código (mesma página e coleção do Processo Eletrônico).
            if (assinatura)
                tx.set(db.collection(context_1.COL.verificacao).doc(assinatura.codigo), {
                    organization_id: orgId, orgao: String(org.name || ''), numero: num || '—', ordem: null, titulo: String(doc.titulo || ''), tipo: String(doc.tipo || 'Minuta'),
                    origem: doc.origem || null, nome_arquivo: doc.nome_arquivo || null, juntado_em: agoraIso, juntado_por: userName,
                    assinaturas: [{ nome: userName, em: agoraIso, nivel: 'simples' }], sha256: doc.sha256 || null, pdf_sha256: null, peticao: false,
                    registro: { tipo: avisosDocumentos_1.UM[m], aditivo: !!aditivoId, doc_path: ref.path }, criado_em: agoraIso,
                });
            tx.update(ref, Object.assign(Object.assign({ situacao: 'aprovado', aprovado_em: agoraIso, aprovado_por: uid, aprovado_por_nome: userName, fase_aprovacao: fase }, (assinatura ? { assinatura } : {})), { correcao: firestore_1.FieldValue.delete() }));
            return { titulo: String(doc.titulo), assinado: !!assinatura, autor: String(doc.autor_uid || '') };
        });
        await registrar(`Minuta aprovada${r.assinado ? ' e assinada' : ''}: ${r.titulo}`);
        await (0, avisosDocumentos_1.avisar)(db, orgId, m, regId, [r.autor], `Minuta aprovada${r.assinado ? ' e assinada' : ''}: ${r.titulo}`, `${userName} aprovou a minuta (${avisosDocumentos_1.UM[m]}${num ? ` ${num}` : ''}).`, uid);
        return { success: true, assinado: r.assinado };
    }
    if (p.action === 'devolver') {
        exigirAprovar();
        const motivo = (0, secretaria_1.texto)(p.motivo, 1000);
        if (!motivo)
            throw new https_1.HttpsError('invalid-argument', 'Diga o que precisa ser corrigido');
        const { ref, doc } = await lerDoc();
        if (doc.papel !== 'minuta' || doc.situacao === 'aprovado')
            throw new https_1.HttpsError('failed-precondition', 'Só a minuta ainda não aprovada se devolve');
        await ref.update({ correcao: { motivo, por_uid: uid, por_nome: userName, em: agoraIso } });
        await registrar(`Minuta devolvida para correção: ${doc.titulo}`);
        await (0, avisosDocumentos_1.avisar)(db, orgId, m, regId, [String(doc.autor_uid || '')], `Minuta devolvida para correção: ${doc.titulo}`, `${userName}: ${motivo}`, uid);
        return { success: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação inválida');
});
/** Arquivo enviado e aprovado com assinatura: o PDF ganha, no fim, a folha com quem assinou, quando e o hash (o original não muda). */
async function comFolhaDeAssinatura(pdf, titulo, doc) {
    const { PDFDocument } = require('pdf-lib');
    const a = doc.assinatura;
    const quando = new Date(a.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const folha = await (0, autos_1.folhaSimples)(`Documento aprovado e assinado: ${titulo}`, [
        `Assinado eletronicamente por ${a.nome} em ${quando} (assinatura eletrônica simples, Lei 14.063/2020, art. 4º, I).`,
        `Arquivo original: ${String(doc.nome_arquivo || titulo)}.`,
        `SHA-256 do original: ${a.sha256}.`,
        ...(a.codigo ? [`Código da assinatura: ${a.codigo}. Confira em ${(0, autos_1.urlConferencia)(a.codigo)}`] : []),
    ]);
    const saida = await PDFDocument.load(pdf, { ignoreEncryption: true });
    const extra = await PDFDocument.load(folha);
    for (const pg of await saida.copyPages(extra, extra.getPageIndices()))
        saida.addPage(pg);
    return saida.save({ useObjectStreams: true });
}
//# sourceMappingURL=documentos.js.map