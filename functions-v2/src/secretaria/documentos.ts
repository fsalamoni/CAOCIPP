import * as admin from '../shared/admin';
import { podeExcluirDosAutos, podeFicarSemEfeito, polosEscolhidos, visivelParaPartes } from '../shared/autos';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import {
    Pendencia, Prazo, TIPOS_ARQUIVO_PERMITIDOS, derivados, jsonCanonico, minutaAcessivel, sha256, texto, versaoAnterior,
} from '../shared/secretaria';
import { sanitizeDoc } from '../shared/documento';
import type { CorrecaoMinuta, Fase } from '../shared/secretaria';
import { Cumpridas, camposDoCumprimento, cumpridaPelaMinuta, semCumprimentoDaMinuta, destinoDaGuarda, exigeAlgo, marcasDoDestino, pendentesDaFase, reconhecer, respostasDaFase } from '../shared/exigencias';
import { avancarSozinho } from './processos';
import { avisarPartesDoMovimento } from './portalAvisos';
import { registrarLeitura } from './sessoes';
import { avisarMinuta, avisarPedidoAssinatura, avisarPendencia } from './avisosEquipe';
import { camposDosPrazosDasAcoes } from '../shared/prazosFase';
import { lotacoesDe, podeAgir, unidadeDecide } from '../shared/secretaria';
import {
    COL, REGION, calendarioDasAcoes, carregarContexto, conferirVersao, erroUsuario, exigirAprovar, exigirAuth, exigirPosse, lerProcesso, registrarInternos, registrarMovimento,
    comSinal,
} from './context';
import {
    caminhoPdf, conteudoDoDocumento, folhasDoProcesso, lerConfigDocumento, novoCodigo, paginasDeArquivo, pdfCarimbado, pdfDoDocumento,
    registroVerificacao, textoFolhas, versaoDeLeitura, FONTES_ATUAIS, ehLegado,
} from './autos';
import { camposDoConteudo, copiaDoConteudo, entregar, gravarOriginal, lerArquivoEnviado, lerOriginal, semApagar } from './arquivos';
import { renderizarDocumento } from './pdfDocumento';
import { arquivoParaEditor } from './paraEditor';
import { docParaDocx } from './docxExportar';
import { reabrirSala } from './audienciaSala';
import { MSG_DOCUMENTOS as MSG_DOCUMENTOS_FR, documentosDesligados } from '../shared/fluxoRecursal';

/**
 * Documentos do processo. Todo documento nasce como MINUTA da unidade que tem
 * o processo (redigido no editor ou enviado por upload), pode ser assinado
 * pelos lotados nessa unidade e, ao ser JUNTADO, entra nos autos com número
 * de ordem e movimento encadeado. Documento juntado não se edita nem se apaga.
 * Também pode ser GUARDADO fora dos autos (documento de controle, quando o
 * rito pede um documento que não vai à impressão): fica no processo, visível
 * à equipe, sem número de ordem nem folha, e também não se edita nem se apaga.
 *
 * Minuta que muda de mãos (ex.: a assessoria redige, o gabinete revisa) guarda
 * a redação anterior em documentos/{id}/versoes. As versões ficam com a equipe
 * (quem vê o documento), nunca com as partes, e continuam lá depois da juntada.
 *
 * Arquivos ficam no Cloud Storage em secretaria/{órgão}/{processo}/{doc}; o
 * navegador nunca acessa o bucket direto (storage.rules nega tudo): envio e
 * download passam por aqui, que confere a permissão.
 */

interface DocRequest {
    organizationId: string;
    processoId: string;
    action: 'criarMinuta' | 'editarMinuta' | 'upload' | 'assinar' | 'juntar' | 'guardar' | 'excluirMinuta' | 'baixar' | 'pdf' | 'pedirAssinatura' | 'versoes' | 'desentranhar' | 'semEfeito'
        | 'paraEditor' | 'converter' | 'docx' | 'corrigida';
    /** editarMinuta de minuta assinada: quem revisa confirma que as assinaturas saem (e voltam a ser pedidas). */
    revisarAssinada?: boolean;
    /** juntar e guardar: há mais documentos a caminho (juntada em conjunto); a fase que segue sozinha espera o último. */
    aguardar?: boolean;
    docId?: string;
    /** baixar/pdf: uma redação anterior do documento (id em `versoes`). */
    versaoId?: string;
    /** pedirAssinatura: quem deve assinar (lotado na unidade da minuta). */
    uid?: string;
    /** Juntada: assinar antes, no mesmo ato. */
    assinar?: boolean;
    /** Juntada pelo gabinete: o documento é a decisão desta pendência. */
    resolve_pendencia_id?: string;
    version?: number;
    titulo?: string;
    tipo?: string;
    /** Documento do editor (JSON do ProseMirror). */
    conteudo?: unknown;
    nomeArquivo?: string;
    mime?: string;
    base64?: string;
    /** upload: caminho do arquivo que o navegador pôs na área de espera do Storage (até 50 MB). */
    envio?: string;
    /** Juntada: 'nao' | 'sim' (abre pendência) | 'interrompe' (abre e suspende a fase). */
    pendencia?: string;
    /** Juntada: false deixa o documento fora do portal das partes. */
    visivel_partes?: boolean;
    /** Juntada: polos que veem o documento no portal (ausente = todos). */
    visivel_polos?: unknown;
    /** Juntada: chaves das exigências do rito que o documento cumpre (sem isso, reconhece pelo modelo ou tipo). */
    atende?: string[];
    /** criarMinuta/upload: modelo de onde a minuta nasceu. */
    modelo_id?: string;
    /** criarMinuta/upload: do que se trata o documento (vai ao registro da juntada). */
    descricao?: string;
    /** criarMinuta/upload: data do próprio documento (assinatura ou emissão), AAAA-MM-DD, até hoje. */
    data_documento?: string;
    /** desentranhar / semEfeito: a justificativa, que vai ao termo. */
    motivo?: string;
    /** semEfeito: o evento (seq) que fica sem efeito. */
    seq?: number;
}

const MAX_DESCRICAO_DOC = 500;

/** Descrição e data do documento, conferidas (data futura ou inválida é recusada). Lança HttpsError. */
export function descritivos(p: { descricao?: unknown; data_documento?: unknown }, hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })) {
    const descricao = texto(p.descricao, MAX_DESCRICAO_DOC);
    const data = typeof p.data_documento === 'string' ? p.data_documento.trim() : '';
    if (data) {
        const d = new Date(`${data}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== data) throw new HttpsError('invalid-argument', 'Data do documento inválida');
        if (data > hoje) throw new HttpsError('invalid-argument', 'A data do documento não pode ser futura');
    }
    return { ...(descricao ? { descricao } : {}), ...(data ? { data_documento: data } : {}) };
}

/** O que a juntada (ou a guarda) diz do documento, além do título: a data dele e do que se trata. */
export const textoDescritivo = (doc: { descricao?: unknown; data_documento?: unknown }) =>
    `${typeof doc.data_documento === 'string' && doc.data_documento ? ` Documento datado de ${doc.data_documento.split('-').reverse().join('/')}.` : ''}`
    + `${typeof doc.descricao === 'string' && doc.descricao ? ` Do que se trata: ${doc.descricao.replace(/\.$/, '')}.` : ''}`;

export function caminhoArquivo(orgId: string, procId: string, docId: string) {
    return `secretaria/${orgId}/${procId}/${docId}`;
}

export const secretariaDocumento = onCall<DocRequest>(
    // Arquivos de até 50 MB: imagem recomprimida e PDF reorganizado pedem memória e tempo.
    { region: REGION, memory: '1GiB', timeoutSeconds: 300 },
    comSinal(async (request) => {
        const auth = exigirAuth(request);
        const p = request.data || ({} as DocRequest);
        const c = await carregarContexto(auth, p.organizationId);
        // Julgador do colegiado (S3): só baixa ou vê o PDF de documento juntado, e cada leitura fica registrada.
        const leitura = (p.action === 'baixar' || p.action === 'pdf') && !p.versaoId;
        const { ref: procRef, data: proc, julgador } = await lerProcesso(c, p.processoId, undefined, { julgador: leitura });
        if (julgador) {
            const d = p.docId ? (await procRef.collection('documentos').doc(String(p.docId)).get()).data() : undefined;
            if (!d || d.status !== 'juntado') throw new HttpsError('not-found', 'Documento não encontrado');
            await registrarLeitura(c, procRef, proc, `Leu o documento ${d.ordem ? `nº ${d.ordem}, ` : ''}${String(d.titulo || '')}`);
        }
        // Fase de elaboração: quem está nela só prepara; assinar, juntar e guardar cabem a quem revisa, na fase seguinte.
        const faseDoProc = ((proc.fases || []) as Fase[]).find((f) => f.id === proc.fase_atual);
        if (faseDoProc?.elaboracao === true && ['assinar', 'pedirAssinatura', 'juntar', 'guardar'].includes(String(p.action))) {
            throw new HttpsError('failed-precondition', `Na fase ${faseDoProc.nome || 'atual'} só se elaboram minutas: assinar e decidir o que entra nos autos cabem a quem revisa, na fase seguinte.`);
        }
        // Feriados locais e recesso, se o ato puder abrir prazo de ação.
        const calendario = ['juntar', 'guardar'].includes(String(p.action)) ? await calendarioDasAcoes(c.db, c.orgId, proc) : undefined;
        const docsCol = procRef.collection('documentos');
        const agoraIso = new Date().toISOString();
        type Pedido = { docId: string; uid: string; titulo: string };
        const semPedidos = (lista: unknown, docId: string, uid?: string) =>
            ((lista || []) as Pedido[]).filter((x) => !(x.docId === docId && (!uid || x.uid === uid)));

        const lerDoc = async (tx?: admin.firestore.Transaction) => {
            if (!p.docId) throw new HttpsError('invalid-argument', 'docId é obrigatório');
            const r = docsCol.doc(p.docId);
            const s = tx ? await tx.get(r) : await r.get();
            if (!s.exists) throw new HttpsError('not-found', 'Documento não encontrado');
            return { ref: r, doc: s.data() as admin.firestore.DocumentData };
        };
        const exigirMinutaDaMinhaUnidade = (doc: admin.firestore.DocumentData) => {
            if (doc.status !== 'minuta') throw new HttpsError('failed-precondition', 'Documento já juntado aos autos não pode ser alterado');
            if (!minutaAcessivel(doc, c.ctx.unidadeIds)) {
                throw new HttpsError('permission-denied', 'A minuta pertence a outra unidade');
            }
        };

        // Redação anterior: mesma regra de quem vê o documento.
        const lerVersao = async (ref: admin.firestore.DocumentReference) => {
            const s = await ref.collection('versoes').doc(String(p.versaoId)).get();
            if (!s.exists) throw new HttpsError('not-found', 'Versão não encontrada');
            return s.data() as admin.firestore.DocumentData;
        };
        const exigirLeitura = (doc: admin.firestore.DocumentData) => {
            if (doc.status !== 'juntado' && doc.status !== 'controle' && !minutaAcessivel(doc, c.ctx.unidadeIds)) {
                throw new HttpsError('not-found', 'Documento não encontrado');
            }
        };

        if (p.action === 'versoes') {
            const { ref, doc } = await lerDoc();
            exigirLeitura(doc);
            const s = await ref.collection('versoes').select('autor_nome', 'de', 'titulo', 'substituida_em', 'substituida_por', 'origem', 'nome_arquivo', 'mime', 'assinaturas').get();
            const versoes = s.docs.map((d) => ({ id: d.id, ...d.data() } as { id: string; substituida_em?: string }))
                .sort((a, b) => String(a.substituida_em).localeCompare(String(b.substituida_em)));
            return { versoes };
        }

        if (p.action === 'baixar') {
            const { ref, doc } = await lerDoc();
            exigirLeitura(doc);
            if (p.versaoId) {
                const v = await lerVersao(ref);
                if (v.origem === 'upload') {
                    const arq = await entregar(await lerOriginal(v), String(v.nome_arquivo || v.titulo), String(v.mime), auth.uid);
                    return { origem: 'upload', titulo: v.titulo, nomeArquivo: v.nome_arquivo, ...arq };
                }
                return { origem: 'editor', titulo: v.titulo, tipo: v.tipo, conteudo: await conteudoDoDocumento(v) };
            }
            if (doc.origem === 'editor') return { origem: 'editor', titulo: doc.titulo, tipo: doc.tipo, conteudo: await conteudoDoDocumento(doc) };
            // O original, byte a byte como foi enviado (é a prova; o SHA-256 confere).
            const arq = await entregar(await lerOriginal(doc), String(doc.nome_arquivo || doc.titulo), String(doc.mime), auth.uid);
            return { origem: 'upload', titulo: doc.titulo, nomeArquivo: doc.nome_arquivo, ...arq };
        }

        // PDF do documento: juntado, como está nos autos (com folhas e carimbo);
        // minuta da minha unidade, como prévia com marca d'água.
        if (p.action === 'pdf') {
            const { ref, doc } = await lerDoc();
            const nome = `${String(doc.titulo).replace(/[^\p{L}\p{N} _-]+/gu, '').slice(0, 60) || 'documento'}.pdf`;
            if (p.versaoId) {
                exigirLeitura(doc);
                const v = await lerVersao(ref);
                if (v.origem === 'upload') return entregar(Buffer.from(await pdfDoDocumento(v, {})), `versao-anterior-${nome}`, 'application/pdf', auth.uid);
                const r = await renderizarDocumento(await conteudoDoDocumento(v), await lerConfigDocumento(c.db, c.orgId, doc.unidade_origem), { assinaturas: [], sha256: v.sha256, marcaDagua: 'VERSÃO ANTERIOR' });
                return { base64: r.buffer.toString('base64'), nome: `versao-anterior-${nome}`, paginas: r.paginas };
            }
            if (doc.status === 'juntado') return entregar(await pdfCarimbado(c.db, c.orgId, procRef.id, String(proc.numero), p.docId!, doc), nome, 'application/pdf', auth.uid);
            const controle = doc.status === 'controle';
            if (!controle && !minutaAcessivel(doc, c.ctx.unidadeIds)) throw new HttpsError('not-found', 'Documento não encontrado');
            if (doc.origem !== 'editor') throw new HttpsError('failed-precondition', controle ? 'Baixe o arquivo original do documento' : 'Baixe o arquivo original da minuta');
            const r = await renderizarDocumento(await conteudoDoDocumento(doc), await lerConfigDocumento(c.db, c.orgId, doc.unidade_origem), {
                assinaturas: doc.assinaturas || [], sha256: doc.sha256, marcaDagua: controle ? 'FORA DOS AUTOS' : 'MINUTA',
            });
            return { base64: r.buffer.toString('base64'), nome, paginas: r.paginas };
        }

        // Abrir no editor uma minuta enviada como arquivo (Word, LibreOffice, PDF, texto, planilha, imagem).
        // Nada muda aqui: só ao salvar a minuta passa a ser do editor, e o arquivo fica como versão anterior.
        if (p.action === 'paraEditor') {
            exigirPosse(c, proc);
            const { doc } = await lerDoc();
            exigirMinutaDaMinhaUnidade(doc);
            if (doc.origem === 'editor') return { titulo: doc.titulo, tipo: doc.tipo, conteudo: await conteudoDoDocumento(doc), avisos: [] };
            try {
                const r = await arquivoParaEditor(await lerOriginal(doc), String(doc.mime), String(doc.titulo));
                return { titulo: doc.titulo, tipo: doc.tipo, nomeArquivo: doc.nome_arquivo, ...r };
            } catch (e) { erroUsuario(e); }
        }

        // Trazer o texto de um arquivo do computador para dentro do editor (sem gravar nada no processo).
        if (p.action === 'converter') {
            exigirPosse(c, proc);
            const mime = String(p.mime || '');
            if (!TIPOS_ARQUIVO_PERMITIDOS[mime]) throw new HttpsError('invalid-argument', 'Tipo de arquivo não aceito');
            const buf = await lerArquivoEnviado(p, auth.uid, mime);
            try { return await arquivoParaEditor(buf, mime, texto(p.nomeArquivo) || 'Arquivo'); } catch (e) { erroUsuario(e); }
        }

        // O texto do editor em Word (.docx), para abrir no Word ou no LibreOffice.
        if (p.action === 'docx') {
            const { doc } = await lerDoc();
            exigirLeitura(doc);
            if (doc.origem !== 'editor') throw new HttpsError('failed-precondition', 'Baixe o arquivo original do documento');
            const conteudo = p.versaoId ? await conteudoDoDocumento(await lerVersao(docsCol.doc(p.docId!))) : await conteudoDoDocumento(doc);
            const buf = await docParaDocx(conteudo, await lerConfigDocumento(c.db, c.orgId, doc.unidade_origem), { titulo: String(doc.titulo || '') });
            const nome = `${String(doc.titulo).replace(/[^\p{L}\p{N} _-]+/gu, '').slice(0, 60) || 'documento'}.docx`;
            return entregar(buf, nome, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', auth.uid);
        }

        // Fase de elaboração: a minuta recém-criada cumpre a ação de documento que a pede (registro só da equipe).
        const cumprirComMinuta = async (docId: string, d: { origem: string; tipo: string; modelo_id?: string; titulo: string }) => {
            if (faseDoProc?.elaboracao !== true) return null;
            return c.db.runTransaction(async (tx) => {
                const atual = (await tx.get(procRef)).data() || {};
                const fase = ((atual.fases || []) as Fase[]).find((f) => f.id === atual.fase_atual);
                if (fase?.elaboracao !== true) return null;
                const pendentes = pendentesDaFase(fase, atual.exigencias_cumpridas as Cumpridas | undefined, respostasDaFase(atual));
                const e = cumpridaPelaMinuta(pendentes, { origem: d.origem, tipo: d.tipo, modelo_id: d.modelo_id, assinaturas: 0, atribuicoes: [] });
                if (!e) return null;
                const mi = registrarInternos(tx, c, procRef, atual, [`Minuta preparada: ${d.titulo} (${d.tipo}). Cumpre "${e.descricao}"; segue com o processo para a revisão.`]);
                tx.update(procRef, { ...mi, ...camposDoCumprimento(atual, fase.id, [e], docId, null) });
                return e.chave;
            });
        };

        if (p.action === 'criarMinuta' || p.action === 'upload') {
            exigirPosse(c, proc);
            // Fluxo Recursal: redigir e enviar documentos é chave do órgão (desligada, recusa aqui).
            if (documentosDesligados(c.org, proc)) throw new HttpsError('failed-precondition', MSG_DOCUMENTOS_FR);
            const titulo = texto(p.titulo) || (p.action === 'upload' ? texto(p.nomeArquivo) : '');
            if (!titulo) throw new HttpsError('invalid-argument', 'Informe o título do documento');
            const ref = docsCol.doc();
            const base = {
                titulo,
                tipo: texto(p.tipo, 60) || 'Documento',
                status: 'minuta',
                unidade_origem: proc.unidade_atual,
                fase_id: String(proc.fase_atual || ''),
                autor_uid: auth.uid,
                autor_nome: c.userName,
                criado_em: agoraIso,
                assinaturas: [],
                ...(texto(p.modelo_id, 40) ? { modelo_id: texto(p.modelo_id, 40) } : {}),
                // Detalhado ao entrar no processo: do que se trata e a data do próprio documento (assinatura ou emissão).
                ...descritivos(p),
            };
            if (p.action === 'criarMinuta') {
                let conteudo;
                try { conteudo = sanitizeDoc(p.conteudo); } catch (e) { erroUsuario(e); }
                const hash = sha256(jsonCanonico(conteudo));
                const campos = semApagar(await camposDoConteudo(caminhoArquivo(c.orgId, procRef.id, ref.id), conteudo!, hash));
                await ref.set({ ...base, origem: 'editor', ...campos, sha256: hash });
                const cumpriu = await cumprirComMinuta(ref.id, { ...base, origem: 'editor' });
                return { success: true, id: ref.id, ...(cumpriu ? { cumpre: cumpriu } : {}) };
            }
            const mime = String(p.mime || '');
            if (!TIPOS_ARQUIVO_PERMITIDOS[mime]) throw new HttpsError('invalid-argument', 'Tipo de arquivo não aceito');
            const buf = await lerArquivoEnviado(p, auth.uid, mime);
            const path = caminhoArquivo(c.orgId, procRef.id, ref.id);
            const nomeArquivo = texto(p.nomeArquivo) || titulo;
            const hash = sha256(buf);
            const bucket = admin.storage().bucket();
            const guardado = await gravarOriginal(path, buf, mime);
            // Versão de leitura (folhas, tela, PDF do processo); se falhar, os autos usam o original.
            let leitura: { leitura_path: string; leitura_tamanho: number } | null = null;
            let v: Uint8Array | null = null;
            try {
                v = await versaoDeLeitura(buf, { mime, titulo, nome_arquivo: nomeArquivo, sha256: hash });
                if (v) {
                    await bucket.file(`${path}.leitura.pdf`).save(Buffer.from(v), { contentType: 'application/pdf', resumable: false });
                    leitura = { leitura_path: `${path}.leitura.pdf`, leitura_tamanho: v.length };
                }
            } catch (e) { console.warn('[documentos] versão de leitura não gerada', e); }
            const paginas = await paginasDeArquivo(buf, mime, false, leitura ? v : null);
            try {
                await ref.set({
                    ...base, origem: 'upload', mime, nome_arquivo: nomeArquivo, fontes: FONTES_ATUAIS,
                    tamanho: buf.length, sha256: hash, storage_path: path, paginas, ...guardado, ...(leitura || {}),
                });
            } catch (e) {
                // Sem o registro, o arquivo ficaria no armazenamento sem dono.
                await bucket.file(path).delete({ ignoreNotFound: true }).catch(() => undefined);
                if (leitura) await bucket.file(leitura.leitura_path).delete({ ignoreNotFound: true }).catch(() => undefined);
                throw e;
            }
            const cumpriu = await cumprirComMinuta(ref.id, { ...base, origem: 'upload' });
            return { success: true, id: ref.id, ...(cumpriu ? { cumpre: cumpriu } : {}) };
        }

        if (p.action === 'editarMinuta') {
            exigirPosse(c, proc);
            let conteudo: unknown;
            try { conteudo = sanitizeDoc(p.conteudo); } catch (e) { erroUsuario(e); }
            const novoSha = sha256(jsonCanonico(conteudo));
            // Texto grande vai ao Storage antes (num arquivo por versão, então a redação anterior não é sobrescrita).
            const campos = await camposDoConteudo(caminhoArquivo(c.orgId, procRef.id, String(p.docId)), conteudo as never, novoSha);
            // Lido e gravado juntos: dois revisores ao mesmo tempo não perdem a redação anterior.
            const repedir = await c.db.runTransaction(async (tx) => {
                const { ref, doc } = await lerDoc(tx);
                const procAtual = (await tx.get(procRef)).data() || {}; // leituras antes de qualquer escrita
                exigirMinutaDaMinhaUnidade(doc);
                if (doc.origem !== 'editor' && doc.origem !== 'upload') throw new HttpsError('failed-precondition', 'Este documento não se edita');
                const assinaturas = (doc.assinaturas || []) as Array<{ uid: string; nome: string; em: string }>;
                if (assinaturas.length && !p.revisarAssinada) {
                    throw new HttpsError('failed-precondition', 'Minuta já assinada: para revisar, confirme que as assinaturas saem e voltam a ser pedidas');
                }
                // Arquivo aberto no editor ou minuta assinada: a redação anterior fica sempre guardada
                // (o arquivo é o original enviado; a assinada é o texto que alguém assinou).
                const converte = doc.origem === 'upload';
                const anterior = converte || assinaturas.length ? versaoGuardada(doc) : versaoAnterior(doc, auth.uid, novoSha);
                if (anterior) {
                    tx.set(ref.collection('versoes').doc(), {
                        ...anterior, ...copiaDoConteudo(doc), ...(converte ? camposDoArquivo(doc) : {}),
                        ...(assinaturas.length ? { assinaturas } : {}),
                        substituida_em: agoraIso, substituida_por: c.userName,
                    });
                }
                // Quem tinha assinado precisa ler e assinar de novo (menos quem está revisando, que assina quando quiser).
                const pedidos = assinaturas.filter((a) => a.uid !== auth.uid).map((a) => ({ uid: a.uid, nome: a.nome, por: c.userName, em: agoraIso }));
                const pedidosAntes = ((doc.assinaturas_pedidas || []) as Array<{ uid: string }>).filter((x) => !pedidos.some((y) => y.uid === x.uid));
                tx.update(ref, {
                    ...campos, sha256: novoSha, delta: FieldValue.delete(),
                    ...(texto(p.titulo) ? { titulo: texto(p.titulo) } : {}),
                    ...(texto(p.tipo, 60) ? { tipo: texto(p.tipo, 60) } : {}),
                    editado_em: agoraIso, editado_por: auth.uid, editado_por_nome: c.userName,
                    ...(anterior ? { versoes_qtd: FieldValue.increment(1) } : {}),
                    ...(converte ? { origem: 'editor', convertido_de: String(doc.nome_arquivo || ''), ...Object.fromEntries(CAMPOS_ARQUIVO.map((k) => [k, FieldValue.delete()])), fontes: FONTES_ATUAIS } : {}),
                    ...(assinaturas.length ? { assinaturas: [], assinaturas_pedidas: [...pedidosAntes, ...pedidos] } : {}),
                });
                if (pedidos.length) {
                    const outros = ((procAtual.assinaturas_pendentes || []) as Pedido[]).filter((x) => !(x.docId === ref.id && pedidos.some((y) => y.uid === x.uid)));
                    tx.update(procRef, { assinaturas_pendentes: [...outros, ...pedidos.map((x) => ({ docId: ref.id, uid: x.uid, titulo: texto(p.titulo) || String(doc.titulo) }))] });
                }
                return { pedidos, titulo: texto(p.titulo) || String(doc.titulo) };
            });
            for (const x of repedir.pedidos) void avisarPedidoAssinatura(c, x.uid, proc, procRef.id, repedir.titulo);
            return { success: true, assinaturasRetiradas: repedir.pedidos.length };
        }

        if (p.action === 'corrigida') {
            // A minuta foi devolvida sem remessa nem mudança de fase: quem corrigiu avisa quem pediu, e o processo volta para ele.
            exigirPosse(c, proc);
            const r = await c.db.runTransaction(async (tx) => {
                const { ref, doc } = await lerDoc(tx);
                const atual = (await tx.get(procRef)).data() || {};
                exigirMinutaDaMinhaUnidade(doc);
                const pedido = doc.correcao as CorrecaoMinuta | undefined;
                if (!pedido) throw new HttpsError('failed-precondition', 'Esta minuta não está em correção');
                const un = c.unidades.find((u) => u.id === atual.unidade_atual);
                const volta = lotacoesDe(un || {}).some((l) => l.uid === pedido.por_uid) ? pedido.por_uid : null;
                tx.update(ref, { correcao: FieldValue.delete(), correcao_anterior: { ...pedido, reenviada_em: agoraIso, reenviada_por: c.userName } });
                const mi = registrarInternos(tx, c, procRef, atual, [`Minuta corrigida: ${doc.titulo}. Volta para a aprovação de ${pedido.por_nome}.`]);
                tx.update(procRef, { ...mi, minutas_em_correcao: FieldValue.arrayRemove(ref.id), ...(volta ? { responsavel_uid: volta } : {}) });
                return { version: mi.version, por: pedido.por_uid, titulo: String(doc.titulo || '') };
            });
            void avisarMinuta(c, r.por, proc, procRef.id, r.titulo, 'corrigida');
            return { success: true, version: r.version };
        }

        if (p.action === 'excluirMinuta') {
            const { ref, doc } = await lerDoc();
            exigirMinutaDaMinhaUnidade(doc);
            // Quem recebeu a minuta com o processo revisa e junta, mas não apaga o trabalho de outra unidade.
            if (!c.ctx.unidadeIds.includes(doc.unidade_origem)) throw new HttpsError('permission-denied', 'Só a unidade que redigiu a minuta pode excluí-la');
            // Minuta que seguiu com o processo está sendo revista por quem o recebeu: não some no meio da revisão.
            if (Array.isArray(doc.unidades_acesso) && doc.unidades_acesso.length && !c.ctx.unidadeIds.includes(proc.unidade_atual)) {
                throw new HttpsError('failed-precondition', 'Esta minuta seguiu com o processo para outra unidade. Ela só pode ser excluída quando o processo voltar à sua unidade.');
            }
            await c.db.recursiveDelete(ref); // com as redações anteriores
            // A minuta cumpria a ação de documento da fase (elaboração): ela volta a faltar.
            const desfeito = semCumprimentoDaMinuta(proc, String(proc.fase_atual), ref.id);
            if (Object.keys(desfeito).length) await procRef.update(desfeito);
            // Minuta do acórdão excluída pela unidade: volta ao redator, que corrige e envia de novo (S6).
            if (doc.acordao_sessao_id && proc.acordao?.documento_id === ref.id) {
                const sem = { 'acordao.enviado_em': FieldValue.delete(), 'acordao.documento_id': FieldValue.delete() };
                await procRef.update(sem);
                await c.db.collection('secSessoes').doc(String(doc.acordao_sessao_id)).collection('votacoes').doc(procRef.id).update(sem).catch(() => undefined);
            }
            // Termo de audiência excluído: a sala volta a ficar aberta para corrigir e encerrar de novo (S10).
            if (doc.audiencia_id) await reabrirSala(c.db, procRef, String(doc.audiencia_id), ref.id);
            if (((proc.assinaturas_pendentes || []) as Pedido[]).some((x) => x.docId === ref.id)) {
                await procRef.update({ assinaturas_pendentes: semPedidos(proc.assinaturas_pendentes, ref.id) });
            }
            const bucket = admin.storage().bucket();
            if (doc.storage_path) await bucket.file(doc.storage_path).delete({ ignoreNotFound: true });
            if (doc.leitura_path) await bucket.file(doc.leitura_path).delete({ ignoreNotFound: true });
            // PDF que uma juntada interrompida tenha deixado e os textos grandes (de todas as redações).
            await bucket.file(caminhoPdf(caminhoArquivo(c.orgId, procRef.id, p.docId!))).delete({ ignoreNotFound: true });
            await bucket.deleteFiles({ prefix: `${caminhoArquivo(c.orgId, procRef.id, p.docId!)}.conteudo.` }).catch(() => undefined);
            // Original de minuta que foi aberta no editor (guardado na versão anterior), com a versão de leitura.
            await bucket.deleteFiles({ prefix: caminhoArquivo(c.orgId, procRef.id, p.docId!) }).catch(() => undefined);
            return { success: true };
        }

        // O documento como o rito o confere: tipo, modelo, assinaturas e as atribuições de quem assinou.
        const docJuntado = (doc: admin.firestore.DocumentData) => {
            const uids = new Set(((doc.assinaturas || []) as Array<{ uid: string }>).map((a) => a.uid));
            const atribuicoes = c.unidades.flatMap((u) => lotacoesDe(u)).filter((l) => uids.has(l.uid)).map((l) => l.atribuicao).filter((a): a is string => !!a);
            return { origem: String(doc.origem || ''), tipo: doc.tipo, modelo_id: doc.modelo_id, assinaturas: uids.size, atribuicoes };
        };

        const assinarMinuta = () => c.db.runTransaction(async (tx) => {
            const { ref, doc } = await lerDoc(tx);
            const atual = (await tx.get(procRef)).data() || {}; // leituras antes de qualquer escrita
            exigirMinutaDaMinhaUnidade(doc);
            const assinaturas = (doc.assinaturas || []) as Array<{ uid: string }>;
            if (assinaturas.some((a) => a.uid === auth.uid)) throw new HttpsError('already-exists', 'Você já assinou este documento');
            // Assinatura eletrônica simples (Lei 14.063/2020, art. 4º, I):
            // identifica o signatário pela conta autenticada e amarra ao
            // hash do conteúdo naquele instante.
            tx.update(ref, {
                assinaturas: [...assinaturas, {
                    uid: auth.uid, nome: c.userName, em: agoraIso, sha256: doc.sha256, nivel: 'simples',
                }],
            });
            // O pedido de assinatura feito a esta pessoa está atendido.
            if (((atual.assinaturas_pendentes || []) as Pedido[]).some((x) => x.docId === ref.id && x.uid === auth.uid)) {
                tx.update(procRef, { assinaturas_pendentes: semPedidos(atual.assinaturas_pendentes, ref.id, auth.uid) });
            }
        });

        if (p.action === 'assinar') {
            await assinarMinuta();
            return { success: true };
        }

        if (p.action === 'pedirAssinatura') {
            exigirPosse(c, proc);
            const { ref, doc } = await lerDoc();
            exigirMinutaDaMinhaUnidade(doc);
            const uid = String(p.uid || '');
            // Quem assina: alguém da unidade que tem o processo ou da que redigiu a minuta.
            const lot = c.unidades.filter((u) => u.id === doc.unidade_origem || u.id === proc.unidade_atual)
                .flatMap((u) => lotacoesDe(u)).find((l) => l.uid === uid);
            if (!lot) throw new HttpsError('invalid-argument', 'Escolha alguém lotado na unidade da minuta ou na que tem o processo');
            if (uid === auth.uid) throw new HttpsError('invalid-argument', 'Você mesmo pode assinar');
            if (((doc.assinaturas || []) as Array<{ uid: string }>).some((a) => a.uid === uid)) throw new HttpsError('already-exists', 'Essa pessoa já assinou');
            const mem = (await c.db.collection('userOrganizations').doc(`${uid}_${c.orgId}`).get()).data();
            const nome = String(mem?.user_name || mem?.user_email || 'Membro');
            const pedido = { uid, nome, por: c.userName, em: agoraIso };
            // Documento e processo mudam juntos, lidos de novo: dois pedidos ao mesmo tempo não se apagam.
            await c.db.runTransaction(async (tx) => {
                const [dSnap, pSnap] = await Promise.all([tx.get(ref), tx.get(procRef)]);
                const d = dSnap.data();
                if (!d || d.status !== 'minuta') throw new HttpsError('failed-precondition', 'O documento não é mais uma minuta');
                if (((d.assinaturas || []) as Array<{ uid: string }>).some((a) => a.uid === uid)) throw new HttpsError('already-exists', 'Essa pessoa já assinou');
                tx.update(ref, { assinaturas_pedidas: [...((d.assinaturas_pedidas || []) as unknown[]).filter((x) => (x as { uid: string }).uid !== uid), pedido] });
                tx.update(procRef, { assinaturas_pendentes: [...semPedidos(pSnap.data()?.assinaturas_pendentes, ref.id, uid), { docId: ref.id, uid, titulo: d.titulo }] });
            });
            void avisarPedidoAssinatura(c, uid, proc, procRef.id, String(doc.titulo));
            return { success: true };
        }

        // Fase que segue sozinha: o documento que faltava também conclui a fase, como a última
        // ação obrigatória. Na juntada em conjunto, só o último pedido tenta (o exigido pode ter
        // sido um dos anteriores); `avancarSozinho` confere se nada obrigatório ficou em aberto.
        const podeSeguir = (fase: Fase | undefined, atual: admin.firestore.DocumentData) =>
            fase?.avanco === 'auto' && p.aguardar !== true && exigeAlgo(fase, respostasDaFase(atual));
        const comAvanco = async (r: Record<string, unknown>, tentar: boolean) => {
            const auto = tentar ? await avancarSozinho(c, procRef.id) : null;
            return { success: true, ...r, ...(auto ? { version: auto.version, avancou: auto.avancou } : {}) };
        };

        if (p.action === 'juntar') {
            // "Assinar e juntar": a assinatura entra antes de renderizar o PDF.
            if (p.assinar) await assinarMinuta().catch((e) => { if (e?.code !== 'already-exists') throw e; });
            // Decisão por despacho: a juntada resolve a pendência indicada (só o gabinete).
            const pendenciaAlvo = p.resolve_pendencia_id
                ? ((proc.pendencias || []) as Pendencia[]).find((x) => x.id === p.resolve_pendencia_id && x.status === 'aberta') : null;
            if (p.resolve_pendencia_id && !pendenciaAlvo) throw new HttpsError('not-found', 'Pendência aberta não encontrada');
            if (pendenciaAlvo && !unidadeDecide(c.unidades.find((u) => u.id === proc.unidade_atual))) {
                throw new HttpsError('permission-denied', 'Pendências são apreciadas pelo gabinete ou por outra unidade que decida');
            }
            // Antes da transação: o PDF do documento (do editor) e quantas folhas
            // ele ocupa. A transação confere que nada mudou desde então.
            const { doc: antes } = await lerDoc();
            exigirMinutaDaMinhaUnidade(antes);
            exigirPosse(c, proc);
            // Petição da parte entra por ato de secretaria; o que o órgão produz, a fase pode reservar a quem decide.
            if (!antes.peticao) exigirAprovar(c, proc);
            const bucket = admin.storage().bucket();
            let paginas = Number(antes.paginas) || 0;
            let pdf: { path: string; sha256: string } | null = null;
            if (antes.origem === 'editor') {
                const r = await renderizarDocumento(await conteudoDoDocumento(antes), await lerConfigDocumento(c.db, c.orgId, antes.unidade_origem), {
                    assinaturas: antes.assinaturas || [], sha256: antes.sha256,
                });
                paginas = r.paginas;
                pdf = { path: caminhoPdf(caminhoArquivo(c.orgId, procRef.id, p.docId!)), sha256: sha256(r.buffer) };
                await bucket.file(pdf.path).save(r.buffer, { contentType: 'application/pdf', resumable: false });
            } else if (!paginas) {
                paginas = await paginasDeArquivo(await lerOriginal(antes), antes.mime, ehLegado(antes));
            }
            const r = await c.db.runTransaction(async (tx) => {
                const { ref: pr, data: atual } = await lerProcesso(c, p.processoId, tx);
                conferirVersao(atual, p.version);
                exigirPosse(c, atual);
                if (atual.status === 'arquivado') throw new HttpsError('failed-precondition', 'Processo arquivado');
                const { ref, doc } = await lerDoc(tx);
                exigirMinutaDaMinhaUnidade(doc);
                if (doc.sha256 !== antes.sha256 || (doc.assinaturas || []).length !== (antes.assinaturas || []).length) {
                    throw new HttpsError('aborted', 'O documento mudou durante a juntada. Tente de novo.');
                }
                const folha = (await folhasDoProcesso(tx, pr, atual)) + 1;
                const ordem = (Number(atual.doc_seq) || 0) + 1;
                const assin = (doc.assinaturas || []).map((a: { nome: string }) => a.nome).join(', ');
                // Opcional: a juntada já deixa o documento marcado para o
                // decisor apreciar (ex.: petição recebida por outro meio).
                const pend = (p.pendencia === 'sim' || p.pendencia === 'interrompe') ? [{
                    id: pr.collection('_').doc().id, tipo: 'documento', interrompe: p.pendencia === 'interrompe',
                    descricao: `Apreciar o documento nº ${ordem}: ${doc.titulo}`, documento_id: ref.id,
                    status: 'aberta', aberta_em: agoraIso, aberta_por: c.userName,
                } as Pendencia] : [];
                const resolvida = pendenciaAlvo ? ((atual.pendencias || []) as Pendencia[]).find((x) => x.id === pendenciaAlvo.id && x.status === 'aberta') : null;
                if (pendenciaAlvo && !resolvida) throw new HttpsError('aborted', 'A pendência já foi apreciada por outra pessoa');
                // Documento exigido pelo rito na fase (ou numa ação dela): a juntada o cumpre.
                const fase = ((atual.fases || []) as Fase[]).find((f) => f.id === atual.fase_atual);
                const pendentes = pendentesDaFase(fase, atual.exigencias_cumpridas as Cumpridas | undefined, respostasDaFase(atual));
                let cumpre: string[] = [];
                try { cumpre = reconhecer(pendentes, { ...docJuntado(doc), origem: doc.origem }, p.atende); } catch (e) { erroUsuario(e); }
                const cumpridas = pendentes.filter((e) => cumpre.includes(e.chave));
                // Documento interno (ex.: informação da secretaria) pode ficar fora do portal das partes;
                // o rito também pode pedir isso para o documento exigido (só esconde, nunca mostra).
                const visivel = p.visivel_partes !== false && !cumpridas.some((e) => e.partes === false);
                // Visível só a alguns polos (ex.: a proposta do acordo, que o ente lesado não vê).
                const soPolos = visivel ? polosEscolhidos(p.visivel_polos, ((atual.partes || []) as Array<{ polo?: string; retirada?: unknown }>).filter((x) => !x.retirada).map((x) => String(x.polo || ''))) : null;
                const marcaPolos = soPolos ? { visivel_polos: soPolos } : {};
                const mov = registrarMovimento(tx, c, pr, atual, 'juntada',
                    `Juntado o documento nº ${ordem}: ${doc.titulo} (${doc.tipo}), ${textoFolhas(folha, paginas)}.${textoDescritivo(doc)}${assin ? ` Assinado por ${assin}.` : ''}${pend.length ? ` Pendência aberta para o decisor${pend[0].interrompe ? ', com interrupção da fase' : ''}.` : ''}${resolvida ? ` Decide a pendência${resolvida.tipo === 'manual' ? '' : `: ${resolvida.descricao}`}.` : ''}`
                    + `${cumpridas.length ? ` Cumpre o exigido pelo rito: ${cumpridas.map((e) => e.descricao).join('; ')}.` : ''}`,
                    { documento_id: ref.id, ordem, sha256: doc.sha256, visivel_partes: visivel, ...marcaPolos, folha_inicial: folha, paginas, ...(pdf ? { pdf_sha256: pdf.sha256 } : {}), ...(resolvida ? { pendencia_id: resolvida.id } : {}),
                        ...(cumpridas.length ? { exigencias: cumpridas.map((e) => e.chave) } : {}) });
                const exig = fase ? camposDoCumprimento(atual, fase.id, cumpridas, ref.id, ordem) : {};
                const juntado = {
                    status: 'juntado', ordem, visivel_partes: visivel, ...marcaPolos, juntado_em: agoraIso, juntado_por: auth.uid, juntado_por_nome: c.userName,
                    // Onde se juntou: o gestor dessa unidade pode desentranhar.
                    unidade_juntada: String(atual.unidade_atual || ''),
                    // PDF feito agora, com as fontes atuais; se um dia precisar ser refeito, sai igual.
                    ...(antes.origem === 'editor' || !ehLegado(antes) ? { fontes: FONTES_ATUAIS } : {}),
                    paginas, folha_inicial: folha, folha_final: folha + paginas - 1,
                    ...(pdf ? { pdf_path: pdf.path, pdf_sha256: pdf.sha256 } : {}),
                };
                const codigo = novoCodigo();
                tx.set(c.db.collection(COL.verificacao).doc(codigo),
                    registroVerificacao(c.orgId, String(c.org.name || ''), pr.id, atual, ref.id, { ...doc, ...juntado }));
                tx.update(ref, { ...juntado, codigo_verificacao: codigo });
                const pendencias = [
                    ...((atual.pendencias || []) as Pendencia[]).map((x) => (resolvida && x.id === resolvida.id
                        ? { ...x, status: 'resolvida' as const, resolvida_em: agoraIso, resolvida_por: c.userName, resolucao: `Decidida pelo documento nº ${ordem}: ${doc.titulo}` }
                        : x)),
                    ...pend,
                ];
                const mexeuPendencias = pend.length > 0 || !!resolvida;
                // Ação com prazo próprio cumprida pela juntada: o prazo dela se encerra (e o registro interno diz).
                const pzA = camposDosPrazosDasAcoes(atual, exig, fase, c.userName, mexeuPendencias ? pendencias : undefined, calendario);
                const mi = registrarInternos(tx, c, pr, { ...atual, ...mov }, pzA.notas);
                tx.update(pr, {
                    ...mov, ...mi, ...exig, doc_seq: ordem, folhas_seq: folha + paginas - 1,
                    ...(mexeuPendencias ? { pendencias, ...derivados(pendencias, (atual.prazos || []) as Prazo[]) } : {}),
                    ...pzA.campos,
                    ...(((atual.assinaturas_pendentes || []) as Pedido[]).some((x) => x.docId === ref.id) ? { assinaturas_pendentes: semPedidos(atual.assinaturas_pendentes, ref.id) } : {}),
                    // Acórdão da sessão (S6): juntado, a tarefa do redator se encerra e a leitura pelos julgadores acaba.
                    ...(doc.acordao_sessao_id && atual.acordao?.documento_id === ref.id ? { 'acordao.pendente': false, 'acordao.juntado_em': agoraIso, 'acordao.ordem': ordem } : {}),
                });
                return { ordem, version: mi.version ?? mov.version, folha_inicial: folha, paginas, tentar: podeSeguir(fase, atual), internos: pzA.notas.length ? 1 : 0 };
            });
            void avisarPartesDoMovimento(c.db, procRef.id, undefined, 1 + r.internos);
            if (p.pendencia === 'sim' || p.pendencia === 'interrompe') void avisarPendencia(c, proc, procRef.id, `Apreciar o documento nº ${r.ordem}: ${antes.titulo}`);
            // Minuta de outra pessoa aprovada (juntada): quem a redigiu fica sabendo.
            if (antes.autor_uid && antes.autor_uid !== auth.uid && !antes.peticao) void avisarMinuta(c, String(antes.autor_uid), proc, procRef.id, String(antes.titulo || ''), 'aprovada');
            const { tentar, internos: _i, ...feito } = r;
            return comAvanco(feito, tentar);
        }

        if (p.action === 'guardar') {
            // Documento de controle: fica no processo, fora dos autos e da impressão.
            const r = await c.db.runTransaction(async (tx) => {
                const { ref: pr, data: atual } = await lerProcesso(c, p.processoId, tx);
                conferirVersao(atual, p.version);
                exigirPosse(c, atual);
                if (atual.status === 'arquivado') throw new HttpsError('failed-precondition', 'Processo arquivado');
                const { ref, doc } = await lerDoc(tx);
                exigirMinutaDaMinhaUnidade(doc);
                const fase = ((atual.fases || []) as Fase[]).find((f) => f.id === atual.fase_atual);
                const pendentes = pendentesDaFase(fase, atual.exigencias_cumpridas as Cumpridas | undefined, respostasDaFase(atual));
                let cumpre: string[] = [];
                try { cumpre = reconhecer(pendentes, { ...docJuntado(doc), controle: true }, p.atende); } catch (e) { erroUsuario(e); }
                const cumpridas = pendentes.filter((e) => cumpre.includes(e.chave));
                // Só no sistema quando o rito pede (pela exigência cumprida ou pela fase); senão, evento no extrato.
                const destino = destinoDaGuarda(fase, cumpridas);
                const assin = (doc.assinaturas || []).map((a: { nome: string }) => a.nome).join(', ');
                const mov = registrarMovimento(tx, c, pr, atual, 'guarda',
                    `Guardado no processo, fora dos autos, o documento "${doc.titulo}" (${doc.tipo}).${textoDescritivo(doc)}${assin ? ` Assinado por ${assin}.` : ''}`
                    + `${cumpridas.length ? ` Cumpre o exigido pelo rito: ${cumpridas.map((e) => e.descricao).join('; ')}.` : ''}`,
                    { documento_id: ref.id, titulo: doc.titulo, sha256: doc.sha256, visivel_partes: false, ...marcasDoDestino(destino),
                        ...(cumpridas.length ? { exigencias: cumpridas.map((e) => e.chave) } : {}) });
                const exig = fase ? camposDoCumprimento(atual, fase.id, cumpridas, ref.id, null) : {};
                tx.update(ref, { status: 'controle', visivel_partes: false, guardado_em: agoraIso, guardado_por: auth.uid, guardado_por_nome: c.userName });
                const pzA = camposDosPrazosDasAcoes(atual, exig, fase, c.userName, undefined, calendario);
                const mi = registrarInternos(tx, c, pr, { ...atual, ...mov }, pzA.notas);
                tx.update(pr, {
                    ...mov, ...mi, ...exig, ...pzA.campos,
                    ...(((atual.assinaturas_pendentes || []) as Pedido[]).some((x) => x.docId === ref.id) ? { assinaturas_pendentes: semPedidos(atual.assinaturas_pendentes, ref.id) } : {}),
                });
                return { version: mi.version ?? mov.version, tentar: podeSeguir(fase, atual) };
            });
            const { tentar, ...feito } = r;
            return comAvanco(feito, tentar);
        }

        if (p.action === 'desentranhar' || p.action === 'semEfeito') {
            // Exclusão dos autos com justificativa. Nada se apaga: o documento sai das
            // folhas (fica um aviso no lugar) e o ato fica marcado sem efeito, por termo.
            const motivo = texto(p.motivo, 500);
            if (motivo.length < 10) throw new HttpsError('invalid-argument', 'Escreva a justificativa (ao menos 10 caracteres)');
            const r = await c.db.runTransaction(async (tx) => {
                const { ref: pr, data: atual } = await lerProcesso(c, p.processoId, tx);
                conferirVersao(atual, p.version);
                if (atual.status === 'arquivado') throw new HttpsError('failed-precondition', 'Processo arquivado');
                const decisorComPosse = podeAgir(atual as never, c.ctx) && unidadeDecide(c.unidades.find((u) => u.id === atual.unidade_atual));
                const quem = { uid: auth.uid, isAdmin: c.ctx.isAdmin, gestorDe: c.gestorDe, decisorComPosse };
                const negar = () => { throw new HttpsError('permission-denied', 'Só quem praticou o ato, o gestor da unidade, o admin ou a unidade que decide, com o processo, podem excluí-lo dos autos'); };
                if (p.action === 'desentranhar') {
                    const { ref, doc } = await lerDoc(tx);
                    if (doc.status !== 'juntado') throw new HttpsError('failed-precondition', 'Só se desentranha documento juntado aos autos');
                    if (doc.desentranhado) throw new HttpsError('already-exists', 'O documento já foi desentranhado');
                    if (!podeExcluirDosAutos(quem, { autor_uid: doc.juntado_por, unidade_id: doc.unidade_juntada || doc.unidade_origem })) negar();
                    const fls = textoFolhas(Number(doc.folha_inicial) || 0, Number(doc.paginas) || 1);
                    const mov = registrarMovimento(tx, c, pr, atual, 'desentranhamento',
                        `Desentranhado o documento nº ${doc.ordem}: ${doc.titulo} (${doc.tipo})${doc.folha_inicial ? `, ${fls}` : ''}. Motivo: ${motivo.replace(/\.$/, '')}. O documento sai dos autos; no lugar fica este aviso, e a numeração não muda.`,
                        { documento_alvo: ref.id, ordem_alvo: doc.ordem, motivo, visivel_partes: doc.visivel_partes !== false, ...(doc.visivel_polos ? { visivel_polos: doc.visivel_polos } : {}) });
                    tx.update(ref, { desentranhado: { em: agoraIso, por: auth.uid, por_nome: c.userName, motivo, evento_seq: mov.mov_seq } });
                    if (doc.codigo_verificacao) tx.set(c.db.collection(COL.verificacao).doc(String(doc.codigo_verificacao)), { desentranhado_em: agoraIso }, { merge: true });
                    // O que ele cumpria na fase em curso volta a faltar.
                    const desfeito = semCumprimentoDaMinuta(atual, String(atual.fase_atual || ''), ref.id);
                    tx.update(pr, { ...mov, ...desfeito });
                    return { version: mov.version, visivel: doc.visivel_partes !== false };
                }
                const seq = Number(p.seq);
                const ms = await tx.get(pr.collection('movimentos').doc(String(seq).padStart(6, '0')));
                const alvo = ms.data();
                if (!alvo || !Number.isInteger(seq)) throw new HttpsError('not-found', 'Evento não encontrado');
                if (!podeFicarSemEfeito(alvo as never)) throw new HttpsError('failed-precondition', 'Este evento não fica sem efeito por certidão: documento juntado sai por desentranhamento, e remessa, fase e situação se corrigem com novo ato');
                const ja = await tx.get(pr.collection('movimentos').where('tipo', '==', 'sem_efeito').where('dados.alvo_seq', '==', seq).limit(1));
                if (!ja.empty) throw new HttpsError('already-exists', 'O evento já está sem efeito');
                if (!podeExcluirDosAutos(quem, alvo)) negar();
                const dAlvo = (alvo.dados || {}) as Record<string, unknown>;
                // A certidão vai aonde o ato foi: nos autos, para as partes que o viam; interno, só no sistema.
                const mov = registrarMovimento(tx, c, pr, atual, 'sem_efeito',
                    `Certifico que fica sem efeito o ato "${String(alvo.descricao || '').slice(0, 200)}", praticado por ${alvo.autor_nome} em ${new Date(String(alvo.em)).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Motivo: ${motivo.replace(/\.$/, '')}.`,
                    { alvo_seq: seq, motivo, visivel_partes: dAlvo.visivel_partes !== false && visivelParaPartes(alvo as never),
                        ...(dAlvo.visivel_polos ? { visivel_polos: dAlvo.visivel_polos } : {}), ...(dAlvo.interno === true ? { interno: true } : {}) });
                tx.update(pr, mov);
                return { version: mov.version, visivel: visivelParaPartes(alvo as never) };
            });
            if (r.visivel) void avisarPartesDoMovimento(c.db, procRef.id, undefined, 1);
            return { version: r.version };
        }

        throw new HttpsError('invalid-argument', 'Ação desconhecida');
    })
);

/** Campos do arquivo enviado: saem da minuta quando ela é aberta no editor e ficam na versão anterior. */
const CAMPOS_ARQUIVO = ['mime', 'nome_arquivo', 'tamanho', 'storage_path', 'paginas', 'compactado', 'tamanho_armazenado', 'leitura_path', 'leitura_tamanho', 'fontes', 'sha256'];
function camposDoArquivo(doc: admin.firestore.DocumentData) {
    return { origem: 'upload', ...Object.fromEntries(CAMPOS_ARQUIVO.filter((k) => doc[k] !== undefined).map((k) => [k, doc[k]])) };
}

/** Redação anterior guardada mesmo quando quem revisa é quem escreveu (arquivo aberto no editor, minuta assinada). */
function versaoGuardada(doc: admin.firestore.DocumentData) {
    return {
        autor_uid: String(doc.editado_por || doc.autor_uid || ''), autor_nome: String(doc.editado_por_nome || doc.autor_nome || ''),
        de: String(doc.editado_em || doc.criado_em || ''), sha256: String(doc.sha256 || ''), titulo: String(doc.titulo || ''), tipo: String(doc.tipo || ''),
    };
}
