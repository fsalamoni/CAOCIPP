import * as admin from '../shared/admin';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { REGION } from '../platform/helpers';
import { comRegistro } from '../shared/rotinas';
import { TextoEstruturado, paraTexto, textoEmBlocos } from '../shared/labAcervo';
import {
    Escolha, MAX_PAGINAS_LEITURA, SISTEMA_ANALISE, SISTEMA_LEITURA, lerAnalise, limiteCaracteres, manterRevisado, pdfSemTexto, pedidoAnalise, textoDaAnalise,
} from '../shared/labAnalise';
import { lerOriginal } from '../secretaria/arquivos';
import { COL_DOCS, guardarTexto, classificacaoPorRegra, lerIAdoAcervo, termosDoDoc, textoGuardado } from './acervoDados';
import { livreParaRegra } from '../shared/labRegras';
import { ErroIA, ItemLote, Parte } from './ia';
import { Recusa, RecusaResidencia, aceitaLoteIA, enviarLoteIA, executarIA, lerConfig, lerLoteIA, registrarUsoLote } from './motor';
import { InvalidoAnalise, Taxonomia, filaDeModelos } from '../shared/labAnalise';
import { Campos, VERSAO_CAMPOS, completarEmenta, extrairCampos, limparParaAnalise, tipoDaTaxonomia } from '../shared/labCampos';
import { modeloParaVetorizar } from '../shared/labTrechos';
import { concluirTroca, lerVetores, limparTrechos, vetorizarDoc } from './vetores';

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

const PRAZO_PROCESSANDO_MS = 15 * 60_000;
const MAX_TENTATIVAS = 3;

/** Imagens (JPEG) para o leitor: a própria imagem, ou a imagem de cada página de um PDF digitalizado. */
export async function imagensDoArquivo(buf: Buffer, mime: string): Promise<string[]> {
    const sharp = require('sharp') as typeof import('sharp').default;
    const reduzir = async (b: Buffer | Uint8Array) => (await sharp(b, { failOn: 'none' }).rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64');
    if (mime.startsWith('image/')) {
        try { return [await reduzir(buf)]; } catch { return []; }
    }
    if (mime !== 'application/pdf') return [];
    // PDF digitalizado: cada página costuma ser uma imagem JPEG (DCTDecode). Pega a maior de cada página.
    // ponytail: imagens em outros filtros (CCITT, JBIG2, Flate) ficam de fora; renderizar a página exigiria canvas no servidor.
    const { PDFDocument, PDFName, PDFRawStream, PDFDict } = require('pdf-lib') as typeof import('pdf-lib');
    const pdf = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
    const saida: string[] = [];
    for (const pagina of pdf.getPages().slice(0, MAX_PAGINAS_LEITURA)) {
        const xo = pagina.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
        let maior: Uint8Array | null = null;
        for (const [, ref] of xo?.entries() || []) {
            const obj = pdf.context.lookup(ref);
            if (!(obj instanceof PDFRawStream) || obj.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
            if (String(obj.dict.get(PDFName.of('Filter'))).replace(/[[\]\s]/g, '') !== '/DCTDecode') continue;
            if (!maior || obj.contents.length > maior.length) maior = obj.contents;
        }
        if (maior) { try { saida.push(await reduzir(maior)); } catch { /* página ilegível */ } }
    }
    return saida;
}

/** Contexto e preço do modelo no catálogo do órgão (o motor confere de novo a fonte e o preço). */
async function doCatalogo(db: admin.firestore.Firestore, orgId: string, e: Escolha) {
    const cfg = await lerConfig(db, orgId);
    return (cfg.catalogo[e.provedor] || []).find((m) => m.id === e.modelo) || null;
}

/**
 * 6.61: tarefa de análise (labTarefas), que a barra de tarefas da tela acompanha ao vivo. Cada documento que termina
 * soma em feitos ou erros; null só marca que houve movimento (tentativa que volta para a fila).
 */
export const COL_TAREFAS = 'labTarefas';
export async function contarNaTarefa(db: admin.firestore.Firestore, tarefaId: unknown, ok: boolean | null, motivo = '') {
    if (typeof tarefaId !== 'string' || !tarefaId) return;
    // 6.62: o motivo do último erro (ou da última volta à fila) fica na tarefa, para a barra mostrar; quem conclui limpa a pausa.
    const campo = ok === null ? (motivo ? { ultimo_aviso: motivo.slice(0, 300) } : {})
        : ok ? { feitos: FieldValue.increment(1), pausa: FieldValue.delete() }
            : { erros: FieldValue.increment(1), ...(motivo ? { ultimo_erro: motivo.slice(0, 300) } : {}) };
    await db.collection(COL_TAREFAS).doc(tarefaId).update({ ...campo, atualizado_em: FieldValue.serverTimestamp() }).catch(() => { /* tarefa apagada */ });
}
/** A fila do órgão parou por uma recusa que vale para todos (orçamento, chave, catálogo, módulo): a barra mostra o motivo. */
async function pausarTarefa(db: admin.firestore.Firestore, tarefaId: unknown, motivo: string) {
    if (typeof tarefaId !== 'string' || !tarefaId) return;
    await db.collection(COL_TAREFAS).doc(tarefaId).update({ pausa: motivo.slice(0, 300), pausa_em: FieldValue.serverTimestamp() }).catch(() => { /* tarefa apagada */ });
}

/** Pega o documento para processar, se ninguém pegou (ou se quem pegou sumiu há mais de 15 min). */
async function pegar(db: admin.firestore.Firestore, id: string): Promise<Record<string, any> | null> {
    const ref = db.collection(COL_DOCS).doc(id);
    return db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        const d = s.data();
        if (!d) return null;
        const ia = d.ia || {};
        // 6.82: excluído enquanto esperava sai da fila e conta como cancelado na tarefa (antes ficava na fila para
        // sempre, relido a cada rodada, e a tarefa nunca fechava).
        if (d.excluido) {
            if (ia.situacao === 'na_fila') {
                tx.update(ref, { 'ia.situacao': 'cancelado', 'ia.motivo': 'Documento excluído antes da análise.', 'ia.tarefa_id': FieldValue.delete() });
                if (typeof ia.tarefa_id === 'string' && ia.tarefa_id) tx.set(db.collection(COL_TAREFAS).doc(ia.tarefa_id), { cancelados: FieldValue.increment(1), atualizado_em: FieldValue.serverTimestamp() }, { merge: true });
            }
            return null;
        }
        const largado = ia.situacao === 'processando' && Date.now() - (ia.desde?.toMillis?.() || 0) > PRAZO_PROCESSANDO_MS;
        if (ia.situacao !== 'na_fila' && !largado) return null;
        tx.update(ref, { 'ia.situacao': 'processando', 'ia.desde': FieldValue.serverTimestamp(), 'ia.tentativas': (Number(ia.tentativas) || 0) + 1 });
        return { ...d, ia: { ...ia, tentativas: (Number(ia.tentativas) || 0) + 1 } };
    });
}

/**
 * 6.64: chama com o principal e, se falhar, com as reservas na ordem. Vale trocar em qualquer erro do provedor
 * (fora do ar, limite, modelo não encontrado, sem crédito, chave recusada) e na regra de tratamento no Brasil;
 * recusa do órgão (orçamento, módulo) não troca. O erro que sobe é o do último modelo tentado.
 */
export async function comReserva<T>(lista: Escolha[], chamar: (m: Escolha) => Promise<T>): Promise<{ r: T; m: Escolha }> {
    for (let i = 0; ; i++) {
        try { return { r: await chamar(lista[i]), m: lista[i] }; } catch (e) {
            if (i < lista.length - 1 && (e instanceof ErroIA || e instanceof RecusaResidencia || e instanceof InvalidoAnalise)) continue;
            throw e;
        }
    }
}
/** Erro do provedor que vale para a conta toda (chave recusada, sem crédito): não adianta tentar o próximo documento. */
const daConta = (e: unknown) => e instanceof ErroIA && [401, 402, 403].includes(Number(e.status));

/** Como terminou um documento da fila: analisado, erro, de volta à fila (falha passageira) ou pausa (recusa do órgão). */
export interface FimDoc { fim: 'ok' | 'erro' | 'fila' | 'pausa'; orgId: string; msg?: string; tarefa?: unknown }

/** Processa um documento da fila. Devolve false se não era para processar. */
export async function processarDoc(db: admin.firestore.Firestore, id: string): Promise<false | FimDoc> {
    const d = await pegar(db, id);
    if (!d) return false;
    await contarNaTarefa(db, d.ia?.tarefa_id, null);
    const ref = db.collection(COL_DOCS).doc(id);
    const orgId = String(d.organization_id);
    const quem = { uid: String(d.ia.pedido_por_uid || d.enviado_por_uid), nome: String(d.ia.pedido_por || d.enviado_por || 'Laboratório') };
    const fim = async (situacao: string, extra: Record<string, unknown> = {}) => {
        await ref.update({ 'ia.situacao': situacao, 'ia.atualizado_em': FieldValue.serverTimestamp(), 'ia.desde': FieldValue.delete(), ...extra });
        const motivo = String(extra['ia.erro'] || extra['ia.motivo'] || '');
        if (situacao !== 'na_fila' && situacao !== 'em_lote') await contarNaTarefa(db, d.ia?.tarefa_id, situacao !== 'erro', motivo);
        else if (situacao === 'na_fila') await contarNaTarefa(db, d.ia?.tarefa_id, null, motivo);
    };

    if (d.sem_ia) { await fim('sem_ia', { 'ia.motivo': 'Marcado para não ir à IA.' }); return { fim: 'ok', orgId }; }
    // B3: documento restrito é sensível para a regra de tratamento no Brasil do órgão.
    const sensivel = d.acesso?.modo === 'restrito';
    const [{ ia: cfgIA, taxonomia }, cfgV] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
    const soVetores = d.ia.so_vetores === true;
    const cfg = soVetores ? { ...cfgIA, leitura: null, analise: null } : cfgIA;
    const vet = modeloParaVetorizar(cfgV);
    if (!cfg.leitura && !cfg.analise && !vet) { await fim('nao_configurado', { 'ia.motivo': 'O órgão não escolheu modelos para a IA do acervo.' }); return { fim: 'ok', orgId }; }

    const passos: Record<string, unknown> = {};
    let custo = 0;
    const campos: Record<string, unknown> = {};
    try {
        const arq = d.arquivo || {};
        let texto: TextoEstruturado | null = await textoGuardado(arq);
        let plano = texto ? paraTexto(texto) : '';
        // 6.77: o que o leitor do computador da pasta já leu (OCR local) não vai ao leitor de imagens da IA.
        const lidoNoPc = !!arq.ocr?.motor && !arq.ocr.falhou && !!plano.trim();
        const precisaLer = !lidoNoPc && (String(arq.mime).startsWith('image/') || (arq.mime === 'application/pdf' && pdfSemTexto(plano.replace(/\s/g, '').length, Number(arq.paginas) || 1)));

        // 1. Leitura de imagem.
        if (precisaLer && !cfg.leitura) passos.leitura = { situacao: 'nao_configurado', motivo: 'Sem leitor de imagens configurado: o documento fica sem texto.' };
        // 6.74: arquivo de pasta da rede não tem original no SIGO (fica na rede): imagem e PDF digitalizado entram só pelo nome, sem erro.
        const semOriginal = precisaLer && !arq.original_path;
        if (semOriginal) passos.leitura = { situacao: 'sem_original', motivo: 'O original fica na pasta da rede: imagem ou PDF digitalizado entra só pelo nome, sem leitura de imagem.' };
        if (precisaLer && cfg.leitura && !semOriginal) {
            const imagens = await imagensDoArquivo(await lerOriginal({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), String(arq.mime));
            if (!imagens.length) passos.leitura = { situacao: 'sem_imagem', motivo: 'Não foi possível tirar imagens legíveis do arquivo.' };
            else {
                const paginas: string[] = [];
                let leitor: Escolha = cfg.leitura;
                for (const img of imagens) {
                    const conteudo: Parte[] = [{ tipo: 'texto', texto: 'Transcreva esta página.' }, { tipo: 'imagem', mime: 'image/jpeg', base64: img }];
                    const { r, m } = await comReserva(filaDeModelos(cfg.leitura, cfg.leitura_reservas), (e) => executarIA(db, { orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_leitura', ...e, sensivel, sistema: SISTEMA_LEITURA, max_tokens: 4000, mensagens: [{ role: 'user', content: conteudo }] }));
                    leitor = m;
                    custo += r.custo_brl;
                    paginas.push(r.texto);
                }
                texto = { versao: 2, paginas: paginas.map((t, i) => ({ n: i + 1, blocos: textoEmBlocos(t).paginas[0].blocos })) };
                plano = paraTexto(texto);
                const path = arq.texto_path || String(arq.original_path).replace(/\/original$/, '/texto.json.gz');
                await guardarTexto(path, texto);
                Object.assign(campos, {
                    'arquivo.texto_path': path, 'arquivo.paginas': paginas.length, sem_texto: !plano.trim(), inicio: plano.slice(0, 1500), caracteres: plano.length,
                    'arquivo.aviso': imagens.length < (Number(arq.paginas) || imagens.length) ? 'Algumas páginas não tinham imagem legível e ficaram sem texto.' : null,
                });
                passos.leitura = { situacao: 'feito', ...leitor, paginas: paginas.length, em: new Date() };
            }
        }
        // 6.75: campos por regra do texto (o lido agora por imagem, ou o de documento antigo que ainda não os tinha).
        if (plano.trim() && (passos.leitura || d.campos?.v !== VERSAO_CAMPOS)) {
            d.campos = extrairCampos(plano, String(d.titulo || ''));
            campos.campos = d.campos;
            if (!d.data_documento && d.campos.data) campos.data_documento = d.campos.data;
            // 6.76: sem classificação da IA ou de pessoa, vale a das regras do órgão (o analista, se houver, troca abaixo).
            if (livreParaRegra(d.classificacao)) Object.assign(campos, await classificacaoPorRegra(db, orgId, { nome: `${d.titulo || ''} ${arq.nome || ''}`, pasta: String(d.pasta?.rel || '').split('/').slice(0, -1).join('/'), texto: plano, tipo_documento: d.campos.tipo_documento }));
        }

        // 2. Análise (A5: pedida em massa e com lote ligado, fica para o lote; leitura e vetores seguem agora).
        let classificacao = campos.classificacao || d.classificacao || null;
        let ementa = d.ementa || null;
        let emLote = false;
        if (soVetores) { /* só os vetores */ } else if (!cfg.analise) passos.analise = { situacao: 'nao_configurado', motivo: 'Sem analista configurado: sem classificação nem ementa automáticas.' };
        else if (!plano.trim()) passos.analise = { situacao: 'sem_texto', motivo: 'O documento não tem texto para analisar.' };
        else if (d.ia.lote === true && cfg.lote && await aceitaLoteIA(db, { orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_analise', ...cfg.analise, sensivel })) {
            emLote = true;
            passos.analise = { situacao: 'em_lote', ...cfg.analise, em: new Date() };
        } else {
            // O pedido depende do modelo (quanto texto cabe), então é montado para cada um da fila de modelos.
            const { r: feita, m: analista } = await comReserva(filaDeModelos(cfg.analise, cfg.analise_reservas), async (e) => {
                const pedido = await pedidoDoDoc(db, orgId, d, plano, taxonomia, cfg.pontos, e);
                const base = { orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_analise', ...e, ...pedido.item, sensivel };
                let r = await executarIA(db, base);
                // 6.74: resposta fora do formato quase sempre é resposta cortada (o raciocínio do modelo também gasta o limite
                // de saída). Uma nova tentativa com o dobro do limite; se repetir, o erro segue para o modelo reserva.
                try { lerAnalise(r.texto, taxonomia, cfg.pontos); } catch (x) {
                    if (!(x instanceof InvalidoAnalise)) throw x;
                    const de_novo = await executarIA(db, { ...base, max_tokens: (pedido.item.max_tokens || 2500) * 2 });
                    de_novo.custo_brl += r.custo_brl;
                    r = de_novo;
                    lerAnalise(r.texto, taxonomia, cfg.pontos);
                }
                return { pedido, r };
            });
            const { pedido, r } = feita;
            custo += r.custo_brl;
            Object.assign(campos, camposDaAnalise(d, r.texto, taxonomia, cfg.pontos, { ...analista, em: new Date(), cortado: pedido.cortado }));
            classificacao = campos.classificacao;
            ementa = campos.ementa;
            passos.analise = { situacao: 'feito', ...analista, em: new Date(), cortado: pedido.cortado, ...(analista !== cfg.analise ? { reserva: true } : {}) };
        }
        // 3. Vetores da busca por sentido.
        if (!vet) passos.vetores = { situacao: 'nao_configurado', motivo: 'Sem modelo de busca por sentido: a busca fica só por palavras.' };
        else if (!texto || !plano.trim()) passos.vetores = { situacao: 'sem_texto', motivo: 'Sem texto, o documento não entra na busca por sentido.' };
        else {
            // F1: com a opção ligada, o resumo do documento (classificação e ementa) acompanha cada trecho.
            const contexto = cfgV.contexto ? textoDaAnalise(classificacao, ementa) : '';
            const v = await vetorizarDoc(db, { id, orgId, titulo: d.titulo, texto, escolha: vet, quem, sensivel, contexto });
            custo += v.custo_brl;
            campos.vetores = { chave: `${vet.provedor}::${vet.modelo}`, trechos: v.trechos, dim: v.dim, contexto: !!contexto.trim(), em: new Date() };
            passos.vetores = { situacao: 'feito', ...vet, trechos: v.trechos, em: new Date() };
        }
        if (soVetores) delete passos.analise;
        campos.termos = termosDoDoc({ ...d, nome: arq.nome }, `${plano} ${textoDaAnalise(classificacao, ementa)}`);
        const feito = Object.values(passos).some((p: any) => p.situacao === 'feito');
        const passosFinais = soVetores ? { ...(d.ia.passos || {}), vetores: passos.vetores } : passos;
        if (emLote) { await fim('em_lote', { ...campos, 'ia.lote_id': null, 'ia.passos': passosFinais, 'ia.custo_brl': custo, 'ia.erro': null, 'ia.motivo': null }); return { fim: 'ok', orgId }; }
        await fim(feito ? 'concluido' : 'nao_configurado', { ...campos, 'ia.so_vetores': FieldValue.delete(), 'ia.passos': passosFinais, 'ia.custo_brl': custo, 'ia.erro': null, 'ia.motivo': feito ? null : 'Nada a fazer com os modelos configurados.' });
    } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
        // 6.62: recusa da porta de IA (módulo, chave, catálogo, orçamento) vale para todos os documentos do órgão, não
        // para este: o documento volta para a fila sem gastar tentativa e a fila do órgão pausa nesta rodada, em vez
        // de marcar todos com erro. A recusa de residência é do documento (restrito) e segue como erro.
        // 6.64: o mesmo vale para o provedor que recusa a chave ou diz que a conta está sem crédito.
        if ((e instanceof Recusa && !(e instanceof RecusaResidencia)) || daConta(e)) {
            await ref.update({ 'ia.situacao': 'na_fila', 'ia.desde': FieldValue.delete(), 'ia.tentativas': Math.max(0, d.ia.tentativas - 1), 'ia.motivo': msg, 'ia.atualizado_em': FieldValue.serverTimestamp() });
            await pausarTarefa(db, d.ia?.tarefa_id, msg);
            return { fim: 'pausa', orgId, msg, tarefa: d.ia?.tarefa_id };
        }
        const temporario = e instanceof ErroIA && e.temporario && d.ia.tentativas < MAX_TENTATIVAS;
        if (!(e instanceof Recusa) && !(e instanceof ErroIA)) console.error('laboratorio: análise do acervo falhou', id, e);
        await fim(temporario ? 'na_fila' : 'erro', { ...(temporario ? {} : { 'ia.so_vetores': FieldValue.delete() }), 'ia.erro': msg, 'ia.custo_brl': custo });
        return { fim: temporario ? 'fila' : 'erro', orgId, msg, tarefa: d.ia?.tarefa_id };
    }
    return { fim: 'ok', orgId };
}

/** Pedido da análise de um documento (o mesmo na chamada direta e no lote). */
async function pedidoDoDoc(db: admin.firestore.Firestore, orgId: string, d: Record<string, any>, plano: string, taxonomia: Taxonomia, pontos: boolean, escolha: Escolha) {
    const modelo = await doCatalogo(db, orgId, escolha);
    const { conteudo, cortado } = pedidoAnalise({ titulo: d.titulo, texto: limparParaAnalise(plano), taxonomia, pontos, limite: limiteCaracteres(modelo?.contexto) });
    const item: Omit<ItemLote, 'id'> = { json: true, sistema: SISTEMA_ANALISE, max_tokens: pontos ? 4000 : 2500, mensagens: [{ role: 'user', content: conteudo }] };
    return { item, cortado };
}

/** Campos do documento a partir da resposta do analista; o que uma pessoa revisou fica. */
function camposDaAnalise(d: Record<string, any>, texto: string, taxonomia: Taxonomia, pontos: boolean, meta: Record<string, unknown>): Record<string, any> {
    const lido = lerAnalise(texto, taxonomia, pontos);
    // 6.75: o que a regra achou no texto completa o que o analista deixou vazio (tipo, número e data).
    const regra: Campos | null = d.campos?.v === VERSAO_CAMPOS ? d.campos : null;
    const tipoRegra = regra && !lido.classificacao.tipo ? tipoDaTaxonomia(regra.tipo_documento, taxonomia.tipos) : null;
    return {
        classificacao: manterRevisado(d.classificacao, { ...lido.classificacao, ...(tipoRegra ? { tipo: tipoRegra, tipo_por_regra: true } : {}), ...meta }),
        ementa: manterRevisado(d.ementa, { ...(regra ? completarEmenta(lido.ementa, regra) : lido.ementa), ...meta }),
        ...(lido.pontos ? { pontos: manterRevisado(d.pontos, { ...lido.pontos, ...meta }) } : {}),
    };
}

// ── A5: análise em lote ─────────────────────────────────────────────────────
// labDocs.ia: em_lote (lote_id null) → em_lote (lote_id = labLotes/{id}) → concluido | erro.
// labLotes/{id}: preparando → enviado → colhendo → concluido | falhou. Só as Functions leem e gravam.

export const COL_LOTES = 'labLotes';
/** ponytail: até 100 documentos por lote mantêm a saída (até ~4 mil tokens cada) bem abaixo do teto de leitura de 5 MB. */
const LOTE_MAX = 100;
const PRAZO_LOTE_MS = 30 * 3_600_000;
const PRAZO_TRAVA_MS = 15 * 60_000;

/** Volta documentos de um lote para a fila comum (sem lote): o lote falhou, venceu ou o provedor recusou. */
async function devolverDocs(db: admin.firestore.Firestore, loteRef: string, motivo: string) {
    const docs = await db.collection(COL_DOCS).where('ia.lote_id', '==', loteRef).select().get();
    for (let i = 0; i < docs.size; i += 400) {
        const b = db.batch();
        for (const x of docs.docs.slice(i, i + 400)) b.update(x.ref, { 'ia.situacao': 'na_fila', 'ia.lote': FieldValue.delete(), 'ia.lote_id': FieldValue.delete(), 'ia.tentativas': 0, 'ia.motivo': motivo });
        await b.commit();
    }
}

/** Envia um grupo (mesmo órgão, pessoa e modelo). Os documentos são travados numa transação para ninguém mandar duas vezes. */
async function enviarGrupo(db: admin.firestore.Firestore, ids: string[]) {
    const loteRef = db.collection(COL_LOTES).doc();
    const meus = await db.runTransaction(async (tx) => {
        const snaps = await tx.getAll(...ids.map((id) => db.collection(COL_DOCS).doc(id)));
        const ok = snaps.filter((s) => s.data()?.ia?.situacao === 'em_lote' && s.data()?.ia?.lote_id === null && !s.data()?.excluido);
        if (!ok.length) return [];
        for (const s of ok) tx.update(s.ref, { 'ia.lote_id': loteRef.id });
        tx.set(loteRef, { situacao: 'preparando', organization_id: ok[0].data()!.organization_id, desde: FieldValue.serverTimestamp() });
        return ok.map((s) => ({ id: s.id, d: s.data()! }));
    });
    if (!meus.length) return;
    const orgId = String(meus[0].d.organization_id);
    const quem = { uid: String(meus[0].d.ia.pedido_por_uid || meus[0].d.enviado_por_uid), nome: String(meus[0].d.ia.pedido_por || meus[0].d.enviado_por || 'Laboratório') };
    const { ia: cfg, taxonomia } = await lerIAdoAcervo(db, orgId);
    const escolha = { provedor: String(meus[0].d.ia.passos?.analise?.provedor), modelo: String(meus[0].d.ia.passos?.analise?.modelo) };
    if (!cfg.analise || cfg.analise.provedor !== escolha.provedor || cfg.analise.modelo !== escolha.modelo) {
        await devolverDocs(db, loteRef.id, 'O analista mudou: o documento volta à fila.');
        await loteRef.delete();
        return;
    }
    const itens: ItemLote[] = [];
    const cortados: Record<string, boolean> = {};
    for (const { id, d } of meus) {
        const plano = paraTexto((await textoGuardado(d.arquivo || {})) || { versao: 2, paginas: [] });
        const pedido = await pedidoDoDoc(db, orgId, d, plano, taxonomia, cfg.pontos, escolha);
        itens.push({ id, ...pedido.item });
        cortados[id] = pedido.cortado;
    }
    try {
        const loteId = await enviarLoteIA(db, { orgId, ...quem, finalidade: 'acervo_analise', ...escolha, sensivel: meus.some((x) => x.d.acesso?.modo === 'restrito') }, itens);
        await loteRef.set({
            situacao: 'enviado', organization_id: orgId, uid: quem.uid, nome: quem.nome, ...escolha, lote_id: loteId,
            pontos: cfg.pontos, docs: cortados, total: itens.length, enviado_em: FieldValue.serverTimestamp(), desde: FieldValue.delete(),
        }, { merge: true });
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!(e instanceof Recusa) && !(e instanceof ErroIA)) console.error('laboratorio: envio do lote', e);
        // Sem orçamento (ou erro passageiro): os documentos esperam a próxima rodada. Outro erro: seguem pela fila comum.
        if (e instanceof Recusa || (e instanceof ErroIA && e.temporario)) {
            const b = db.batch();
            for (const { id } of meus) b.update(db.collection(COL_DOCS).doc(id), { 'ia.lote_id': null, 'ia.motivo': msg.slice(0, 300) });
            await b.commit();
        } else await devolverDocs(db, loteRef.id, `O lote não foi aceito (${msg.slice(0, 200)}); análise pela fila comum.`);
        await loteRef.delete();
    }
}

/** Consulta um lote enviado e, se terminou, aplica as análises e registra o uso (metade do preço). */
async function colherLote(db: admin.firestore.Firestore, ref: admin.firestore.DocumentReference) {
    const L = (await ref.get()).data() as Record<string, any>;
    if (!L || L.situacao !== 'enviado') return;
    const p = { orgId: String(L.organization_id), uid: String(L.uid), nome: String(L.nome), finalidade: 'acervo_analise', provedor: String(L.provedor), modelo: String(L.modelo) };
    let est;
    try { est = await lerLoteIA(db, p, String(L.lote_id)); } catch (e) {
        if (e instanceof Recusa || (e instanceof ErroIA && e.temporario)) return;
        est = { situacao: 'falhou' as const, resultados: {}, motivo: e instanceof Error ? e.message : String(e) };
    }
    if (est.situacao === 'andando') {
        if (Date.now() - (L.enviado_em?.toMillis?.() || Date.now()) < PRAZO_LOTE_MS) { await ref.update({ consultado_em: FieldValue.serverTimestamp() }); return; }
        est = { situacao: 'falhou' as const, resultados: {}, motivo: 'O lote passou de 30 horas sem terminar.' };
    }
    const meu = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (s.data()?.situacao !== 'enviado') return false;
        tx.update(ref, { situacao: est.situacao === 'falhou' ? 'falhou' : 'colhendo', desde: FieldValue.serverTimestamp(), ...(est.motivo ? { motivo: String(est.motivo).slice(0, 300) } : {}) });
        return true;
    });
    if (!meu) return;
    if (est.situacao === 'falhou') { await devolverDocs(db, ref.id, `${est.motivo || 'O lote falhou'}; análise pela fila comum.`); return; }
    const { taxonomia } = await lerIAdoAcervo(db, p.orgId);
    let custoTotal = 0;
    for (const id of Object.keys(L.docs || {})) {
        const res = est.resultados[id] || { erro: 'O provedor não devolveu este pedido no lote.' };
        const custo = 'erro' in res ? 0 : await registrarUsoLote(db, p, res);
        custoTotal += custo;
        const docRef = db.collection(COL_DOCS).doc(id);
        const d = (await docRef.get()).data();
        if (!d || d.ia?.lote_id !== ref.id || d.ia?.situacao !== 'em_lote') continue; // nova versão, fora da IA ou apagado
        const meta = { provedor: p.provedor, modelo: p.modelo, em: new Date(), cortado: L.docs[id] === true };
        const limpar = { 'ia.lote': FieldValue.delete(), 'ia.lote_id': FieldValue.delete(), 'ia.atualizado_em': FieldValue.serverTimestamp(), 'ia.custo_brl': FieldValue.increment(custo) };
        try {
            if ('erro' in res) throw new InvalidoAnalise(res.erro);
            const campos = camposDaAnalise(d, res.texto, taxonomia, L.pontos === true, meta);
            const plano = paraTexto((await textoGuardado(d.arquivo || {})) || { versao: 2, paginas: [] });
            await docRef.update({
                ...campos, ...limpar, termos: termosDoDoc({ ...d, nome: d.arquivo?.nome } as any, `${plano} ${textoDaAnalise(campos.classificacao, campos.ementa)}`),
                'ia.situacao': 'concluido', 'ia.passos.analise': { situacao: 'feito', ...meta, lote: true }, 'ia.erro': null, 'ia.motivo': null,
            });
            await contarNaTarefa(db, d.ia?.tarefa_id, true);
        } catch (e) {
            await docRef.update({ ...limpar, 'ia.situacao': 'erro', 'ia.passos.analise': { situacao: 'erro', ...meta, lote: true }, 'ia.erro': (e instanceof Error ? e.message : String(e)).slice(0, 500) });
            await contarNaTarefa(db, d.ia?.tarefa_id, false);
        }
    }
    await ref.update({ situacao: 'concluido', colhido_em: FieldValue.serverTimestamp(), custo_brl: custoTotal, desde: FieldValue.delete() });
}

/**
 * A5: colhe os lotes prontos e envia o que espera (do órgão ou de todos). Roda na rotina de 5 em 5 minutos e
 * quando a tela processa a fila do órgão.
 */
export async function rodarLotes(db: admin.firestore.Firestore, a: { orgId?: string; ate: number }): Promise<void> {
    const doOrgao = (q: admin.firestore.Query) => (a.orgId ? q.where('organization_id', '==', a.orgId) : q);
    // Travas largadas (function interrompida): preparando volta os documentos; colhendo volta a enviado.
    // ponytail: um lote largado no meio da colheita pode registrar de novo o uso de parte dos documentos.
    for (const s of (await doOrgao(db.collection(COL_LOTES).where('situacao', 'in', ['preparando', 'colhendo'])).limit(20).get()).docs) {
        if (Date.now() - (s.data().desde?.toMillis?.() || 0) < PRAZO_TRAVA_MS) continue;
        if (s.data().situacao === 'colhendo') await s.ref.update({ situacao: 'enviado' });
        else { await devolverDocs(db, s.id, 'O envio do lote foi interrompido; análise pela fila comum.'); await s.ref.delete(); }
    }
    for (const s of (await doOrgao(db.collection(COL_LOTES).where('situacao', '==', 'enviado')).limit(20).get()).docs) {
        if (Date.now() >= a.ate) return;
        await colherLote(db, s.ref).catch((e) => console.error('laboratorio: colheita do lote', s.id, e));
    }
    const pend = await doOrgao(db.collection(COL_DOCS).where('ia.situacao', '==', 'em_lote').where('ia.lote_id', '==', null)).limit(300).get();
    const grupos = new Map<string, string[]>();
    for (const x of pend.docs) {
        const ia = x.data().ia || {};
        const k = [x.data().organization_id, ia.pedido_por_uid || x.data().enviado_por_uid, ia.passos?.analise?.provedor, ia.passos?.analise?.modelo].join('|');
        grupos.set(k, [...(grupos.get(k) || []), x.id]);
    }
    for (const ids of grupos.values()) {
        for (let i = 0; i < ids.length; i += LOTE_MAX) {
            if (Date.now() >= a.ate) return;
            await enviarGrupo(db, ids.slice(i, i + LOTE_MAX)).catch((e) => console.error('laboratorio: envio do lote', e));
        }
    }
}

/** Põe documentos na fila, em nome de quem pediu (é quem paga, pelo orçamento). */
export async function enfileirar(db: admin.firestore.Firestore, ids: string[], quem: { uid: string; nome: string }, opcoes: { soVetores?: boolean; lote?: boolean; tarefa?: string } = {}): Promise<number> {
    for (let i = 0; i < ids.length; i += 400) {
        const lote = db.batch();
        for (const id of ids.slice(i, i + 400)) {
            lote.update(db.collection(COL_DOCS).doc(id), {
                'ia.situacao': 'na_fila', 'ia.pedido_por_uid': quem.uid, 'ia.pedido_por': quem.nome, 'ia.pedido_em': FieldValue.serverTimestamp(), 'ia.tentativas': 0, 'ia.erro': null,
                'ia.so_vetores': opcoes.soVetores ? true : FieldValue.delete(),
                'ia.lote': opcoes.lote ? true : FieldValue.delete(), 'ia.lote_id': FieldValue.delete(),
                'ia.tarefa_id': opcoes.tarefa || FieldValue.delete(),
            });
        }
        await lote.commit();
    }
    return ids.length;
}

/** Origens que abrem tarefa sozinhas (sem pedido na tela), e o nome que a barra mostra. */
export const ORIGENS_TAREFA = { envio: 'Análise dos envios', fonte: 'Fontes internas', pasta: 'Pastas da rede', vetores: 'Busca por sentido' } as const;

/**
 * 6.67: enfileira e põe na barra de tarefas de quem responde pelo pedido. Uma tarefa por pessoa, origem e dia
 * (horário de Brasília): novos documentos no mesmo dia somam no total da mesma tarefa, em vez de abrir uma por envio.
 * Sem pessoa (regra antiga sem autor), só enfileira.
 */
export async function enfileirarComTarefa(db: admin.firestore.Firestore, orgId: string, ids: string[], quem: { uid: string; nome: string }, origem: keyof typeof ORIGENS_TAREFA, opcoes: { soVetores?: boolean; lote?: boolean } = {}): Promise<number> {
    if (!ids.length) return 0;
    if (!quem.uid || quem.uid === 'fonte' || quem.uid === 'pasta') return enfileirar(db, ids, quem, opcoes);
    const dia = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
    const ref = db.collection(COL_TAREFAS).doc(`${origem}_${orgId}_${quem.uid}_${dia}`);
    await db.runTransaction(async (tx) => {
        const agora = FieldValue.serverTimestamp();
        if ((await tx.get(ref)).exists) tx.update(ref, { total: FieldValue.increment(ids.length), oculta: false, lote: !!opcoes.lote, cancelada_em: FieldValue.delete(), atualizado_em: agora });
        else tx.set(ref, {
            organization_id: orgId, uid: quem.uid, por: quem.nome, tipo: 'analise', origem, nome: `${ORIGENS_TAREFA[origem]} de ${dia.slice(8)}/${dia.slice(5, 7)}`,
            total: ids.length, feitos: 0, erros: 0, lote: !!opcoes.lote, oculta: false, criado_em: agora, atualizado_em: agora,
        });
    });
    return enfileirar(db, ids, quem, { ...opcoes, tarefa: ref.id });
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
export async function processarFila(db: admin.firestore.Firestore, a: { orgId?: string; ate: number }): Promise<{ processados: number; restantes: number; pausa: string }> {
    let processados = 0;
    let pausa = '';
    const pausados = new Set<string>();
    const seguidos = new Map<string, { msg: string; n: number }>();
    // Começa com um documento por vez; só abre o paralelo depois do primeiro acerto, e fecha de novo numa falha passageira
    // (limite de requisições do provedor). ponytail: o "aquecido" é da rodada, não de cada órgão.
    let aquecido = false;
    const base = () => {
        let q: admin.firestore.Query = db.collection(COL_DOCS).where('ia.situacao', '==', 'na_fila');
        if (a.orgId) q = q.where('organization_id', '==', a.orgId);
        return q;
    };
    const um = async (id: string, org: string) => {
        if (pausados.has(org)) return;
        const r = await processarDoc(db, id).catch((e) => { console.error('laboratorio: fila do acervo', id, e); return false as const; });
        if (!r) return;
        if (r.fim === 'pausa') { pausados.add(org); pausa = r.msg || ''; return; }
        processados++;
        if (r.fim === 'ok') { aquecido = true; seguidos.delete(org); return; }
        if (r.fim === 'fila') { aquecido = false; return; }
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
    let cursor: admin.firestore.QueryDocumentSnapshot | null = null;
    while (Date.now() < a.ate && !(a.orgId && pausados.has(a.orgId))) {
        let q = base().orderBy(FieldPath.documentId()).select('organization_id').limit(PARALELO * 3);
        if (cursor) q = q.startAfter(cursor);
        const pagina: admin.firestore.QueryDocumentSnapshot[] = (await q.get()).docs;
        if (!pagina.length) break;
        cursor = pagina[pagina.length - 1];
        let i = 0;
        const proximo = async () => { const x = pagina[i++]; await um(x.id, String(x.get('organization_id'))); };
        while (!aquecido && i < pagina.length && Date.now() < a.ate) await proximo();
        await Promise.all(Array.from({ length: PARALELO }, async () => {
            while (i < pagina.length && Date.now() < a.ate) await proximo();
        }));
    }
    const restantes = (await base().count().get()).data().count;
    if (a.orgId && !restantes) await concluirTroca(db, a.orgId);
    return { processados, restantes, pausa };
}

/** O que ficou para trás: fila e análises largadas por uma tela fechada ou uma function interrompida. */
export const laboratorioFilaAcervo = onSchedule(
    { schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '2GiB' },
    comRegistro('laboratorioFilaAcervo', async () => {
        const db = admin.firestore();
        // 6.60: um prazo só para a rodada inteira (o limite da function é 9 min). Antes, cada etapa tinha o seu prazo
        // contado de quando começava; somados passavam de 9 min, a function era encerrada no meio da fila e os lotes
        // (que vinham por último) quase nunca eram enviados nem colhidos.
        const inicio = Date.now();
        const fimRodada = inicio + 8 * 60_000;
        const antes = (ms: number) => Math.min(Date.now() + ms, inicio + 3 * 60_000);
        // Fontes internas vencidas (de hora em hora) antes da fila: o que entrar já é analisado nesta rodada.
        const { sincronizarFontes } = require('./fontes') as typeof import('./fontes');
        await sincronizarFontes(db, antes(2 * 60_000));
        // Pastas da rede: limpar regras desligadas/excluídas e reaplicar regras mudadas.
        const { manterPastas } = require('./pastas') as typeof import('./pastas');
        await manterPastas(db, antes(60_000)).catch((e) => console.error('laboratorio: pastas da rede', e));
        // Pastas do Google Drive (6.49): o servidor lê as vencidas ou pedidas.
        const { manterDrive } = require('./pastas') as typeof import('./pastas');
        await manterDrive(db, antes(2 * 60_000)).catch((e) => console.error('laboratorio: google drive', e));
        // Turnos do assistente largados (tela fechada antes de rodar; function interrompida).
        const { retomarTurnos } = require('./assistente') as typeof import('./assistente');
        await retomarTurnos(db, antes(3 * 60_000));
        // Etapa 14: ações automáticas por agenda e por evento.
        const { rodarAutomacoes } = require('./automacoes') as typeof import('./automacoes');
        await rodarAutomacoes(db, antes(2 * 60_000)).catch((e) => console.error('laboratorio: ações automáticas', e));
        // Busca por sentido com a IA local ligada desde o início nos órgãos sem modelo de busca (uma vez por órgão).
        const { ligarBuscaLocalPadrao } = require('./vetores') as typeof import('./vetores');
        await ligarBuscaLocalPadrao(db, antes(30_000)).catch((e) => console.error('laboratorio: busca por sentido padrão', e));
        const largados = await db.collection(COL_DOCS).where('ia.situacao', '==', 'processando').select('ia').limit(50).get();
        for (const x of largados.docs) {
            if (Date.now() - (x.data().ia?.desde?.toMillis?.() || 0) > PRAZO_PROCESSANDO_MS) await x.ref.update({ 'ia.situacao': 'na_fila' });
        }
        // Lotes antes da fila (são rápidos: enviar e consultar), para não ficarem sem vez.
        await rodarLotes(db, { ate: Math.min(Date.now() + 60_000, fimRodada) }).catch((e) => console.error('laboratorio: lotes', e));
        await processarFila(db, { ate: fimRodada - 60_000 });
        const trocas = await db.collection('labConfig').where('vetores.alvo.modelo', '>', '').select().limit(50).get();
        for (const c of trocas.docs) await concluirTroca(db, c.id);
        await limparTrechos(db, Date.now() + 60_000);
    }),
);

/** Etapa 15: retenção (conversas, lixeira, anexos e registro de uso), uma vez por dia de madrugada. */
export const laboratorioRetencao = onSchedule(
    { schedule: 'every day 03:30', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '512MiB' },
    comRegistro('laboratorioRetencao', async () => {
        const { aplicarRetencao } = require('./conversasOperacao') as typeof import('./conversasOperacao');
        console.log('laboratorio: retenção', JSON.stringify(await aplicarRetencao(admin.firestore(), Date.now() + 7 * 60_000)));
        // 6.61: tarefas da barra com mais de 30 dias saem (só contagens; o resultado fica nos documentos).
        const velhas = await admin.firestore().collection(COL_TAREFAS).where('criado_em', '<', new Date(Date.now() - 30 * 86_400_000)).select().limit(500).get();
        const b = admin.firestore().batch();
        velhas.docs.forEach((x) => b.delete(x.ref));
        if (velhas.size) await b.commit();
    }),
);
