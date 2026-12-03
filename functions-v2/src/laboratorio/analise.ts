import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { REGION } from '../platform/helpers';
import { comRegistro } from '../shared/rotinas';
import { TextoEstruturado, paraTexto, textoEmBlocos } from '../shared/labAcervo';
import {
    Escolha, MAX_PAGINAS_LEITURA, SISTEMA_ANALISE, SISTEMA_LEITURA, lerAnalise, limiteCaracteres, manterRevisado, pdfSemTexto, pedidoAnalise, textoDaAnalise,
} from '../shared/labAnalise';
import { lerOriginal } from '../secretaria/arquivos';
import { COL_DOCS, guardarTexto, lerIAdoAcervo, termosDoDoc, textoGuardado } from './acervoDados';
import { ErroIA, Parte } from './ia';
import { Recusa, executarIA, lerConfig } from './motor';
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

/** Pega o documento para processar, se ninguém pegou (ou se quem pegou sumiu há mais de 15 min). */
async function pegar(db: admin.firestore.Firestore, id: string): Promise<Record<string, any> | null> {
    const ref = db.collection(COL_DOCS).doc(id);
    return db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        const d = s.data();
        if (!d || d.excluido) return null;
        const ia = d.ia || {};
        const largado = ia.situacao === 'processando' && Date.now() - (ia.desde?.toMillis?.() || 0) > PRAZO_PROCESSANDO_MS;
        if (ia.situacao !== 'na_fila' && !largado) return null;
        tx.update(ref, { 'ia.situacao': 'processando', 'ia.desde': FieldValue.serverTimestamp(), 'ia.tentativas': (Number(ia.tentativas) || 0) + 1 });
        return { ...d, ia: { ...ia, tentativas: (Number(ia.tentativas) || 0) + 1 } };
    });
}

/** Processa um documento da fila. Devolve false se não era para processar. */
export async function processarDoc(db: admin.firestore.Firestore, id: string): Promise<boolean> {
    const d = await pegar(db, id);
    if (!d) return false;
    const ref = db.collection(COL_DOCS).doc(id);
    const orgId = String(d.organization_id);
    const quem = { uid: String(d.ia.pedido_por_uid || d.enviado_por_uid), nome: String(d.ia.pedido_por || d.enviado_por || 'Laboratório') };
    const fim = (situacao: string, extra: Record<string, unknown> = {}) => ref.update({ 'ia.situacao': situacao, 'ia.atualizado_em': FieldValue.serverTimestamp(), 'ia.desde': FieldValue.delete(), ...extra });

    if (d.sem_ia) { await fim('sem_ia', { 'ia.motivo': 'Marcado para não ir à IA.' }); return true; }
    const [{ ia: cfgIA, taxonomia }, cfgV] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
    const soVetores = d.ia.so_vetores === true;
    const cfg = soVetores ? { ...cfgIA, leitura: null, analise: null } : cfgIA;
    const vet = modeloParaVetorizar(cfgV);
    if (!cfg.leitura && !cfg.analise && !vet) { await fim('nao_configurado', { 'ia.motivo': 'O órgão não escolheu modelos para a IA do acervo.' }); return true; }

    const passos: Record<string, unknown> = {};
    let custo = 0;
    const campos: Record<string, unknown> = {};
    try {
        const arq = d.arquivo || {};
        let texto: TextoEstruturado | null = await textoGuardado(arq);
        let plano = texto ? paraTexto(texto) : '';
        const precisaLer = String(arq.mime).startsWith('image/') || (arq.mime === 'application/pdf' && pdfSemTexto(plano.replace(/\s/g, '').length, Number(arq.paginas) || 1));

        // 1. Leitura de imagem.
        if (precisaLer && !cfg.leitura) passos.leitura = { situacao: 'nao_configurado', motivo: 'Sem leitor de imagens configurado: o documento fica sem texto.' };
        if (precisaLer && cfg.leitura) {
            const imagens = await imagensDoArquivo(await lerOriginal({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), String(arq.mime));
            if (!imagens.length) passos.leitura = { situacao: 'sem_imagem', motivo: 'Não foi possível tirar imagens legíveis do arquivo.' };
            else {
                const paginas: string[] = [];
                for (const img of imagens) {
                    const conteudo: Parte[] = [{ tipo: 'texto', texto: 'Transcreva esta página.' }, { tipo: 'imagem', mime: 'image/jpeg', base64: img }];
                    const r = await executarIA(db, { orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_leitura', ...cfg.leitura, sistema: SISTEMA_LEITURA, max_tokens: 4000, mensagens: [{ role: 'user', content: conteudo }] });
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
                passos.leitura = { situacao: 'feito', ...cfg.leitura, paginas: paginas.length, em: new Date() };
            }
        }

        // 2. Análise.
        let classificacao = d.classificacao || null;
        let ementa = d.ementa || null;
        if (soVetores) { /* só os vetores */ } else if (!cfg.analise) passos.analise = { situacao: 'nao_configurado', motivo: 'Sem analista configurado: sem classificação nem ementa automáticas.' };
        else if (!plano.trim()) passos.analise = { situacao: 'sem_texto', motivo: 'O documento não tem texto para analisar.' };
        else {
            const modelo = await doCatalogo(db, orgId, cfg.analise);
            const { conteudo, cortado } = pedidoAnalise({ titulo: d.titulo, texto: plano, taxonomia, pontos: cfg.pontos, limite: limiteCaracteres(modelo?.contexto) });
            const r = await executarIA(db, { orgId, uid: quem.uid, nome: quem.nome, finalidade: 'acervo_analise', ...cfg.analise, json: true, sistema: SISTEMA_ANALISE, max_tokens: cfg.pontos ? 4000 : 2500, mensagens: [{ role: 'user', content: conteudo }] });
            custo += r.custo_brl;
            const lido = lerAnalise(r.texto, taxonomia, cfg.pontos);
            const meta = { ...cfg.analise, em: new Date(), cortado };
            classificacao = manterRevisado(d.classificacao, { ...lido.classificacao, ...meta });
            ementa = manterRevisado(d.ementa, { ...lido.ementa, ...meta });
            campos.classificacao = classificacao;
            campos.ementa = ementa;
            if (lido.pontos) campos.pontos = manterRevisado(d.pontos, { ...lido.pontos, ...meta });
            passos.analise = { situacao: 'feito', ...cfg.analise, em: new Date(), cortado };
        }
        // 3. Vetores da busca por sentido.
        if (!vet) passos.vetores = { situacao: 'nao_configurado', motivo: 'Sem modelo de busca por sentido: a busca fica só por palavras.' };
        else if (!texto || !plano.trim()) passos.vetores = { situacao: 'sem_texto', motivo: 'Sem texto, o documento não entra na busca por sentido.' };
        else {
            const v = await vetorizarDoc(db, { id, orgId, titulo: d.titulo, texto, escolha: vet, quem });
            custo += v.custo_brl;
            campos.vetores = { chave: `${vet.provedor}::${vet.modelo}`, trechos: v.trechos, dim: v.dim, em: new Date() };
            passos.vetores = { situacao: 'feito', ...vet, trechos: v.trechos, em: new Date() };
        }
        if (soVetores) delete passos.analise;
        campos.termos = termosDoDoc({ ...d, nome: arq.nome }, `${plano} ${textoDaAnalise(classificacao, ementa)}`);
        const feito = Object.values(passos).some((p: any) => p.situacao === 'feito');
        const passosFinais = soVetores ? { ...(d.ia.passos || {}), vetores: passos.vetores } : passos;
        await fim(feito ? 'concluido' : 'nao_configurado', { ...campos, 'ia.so_vetores': FieldValue.delete(), 'ia.passos': passosFinais, 'ia.custo_brl': custo, 'ia.erro': null, 'ia.motivo': feito ? null : 'Nada a fazer com os modelos configurados.' });
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const temporario = e instanceof ErroIA && e.temporario && d.ia.tentativas < MAX_TENTATIVAS;
        if (!(e instanceof Recusa) && !(e instanceof ErroIA)) console.error('laboratorio: análise do acervo falhou', id, e);
        await fim(temporario ? 'na_fila' : 'erro', { ...(temporario ? {} : { 'ia.so_vetores': FieldValue.delete() }), 'ia.erro': msg.slice(0, 500), 'ia.custo_brl': custo });
    }
    return true;
}

/** Põe documentos na fila, em nome de quem pediu (é quem paga, pelo orçamento). */
export async function enfileirar(db: admin.firestore.Firestore, ids: string[], quem: { uid: string; nome: string }, opcoes: { soVetores?: boolean } = {}): Promise<number> {
    for (let i = 0; i < ids.length; i += 400) {
        const lote = db.batch();
        for (const id of ids.slice(i, i + 400)) {
            lote.update(db.collection(COL_DOCS).doc(id), {
                'ia.situacao': 'na_fila', 'ia.pedido_por_uid': quem.uid, 'ia.pedido_por': quem.nome, 'ia.pedido_em': FieldValue.serverTimestamp(), 'ia.tentativas': 0, 'ia.erro': null,
                'ia.so_vetores': opcoes.soVetores ? true : FieldValue.delete(),
            });
        }
        await lote.commit();
    }
    return ids.length;
}

/** Processa a fila (de um órgão ou de todos) até o prazo. */
export async function processarFila(db: admin.firestore.Firestore, a: { orgId?: string; ate: number }): Promise<{ processados: number; restantes: number }> {
    let processados = 0;
    const base = () => {
        let q: admin.firestore.Query = db.collection(COL_DOCS).where('ia.situacao', '==', 'na_fila');
        if (a.orgId) q = q.where('organization_id', '==', a.orgId);
        return q;
    };
    while (Date.now() < a.ate) {
        const lote = await base().select().limit(5).get();
        if (lote.empty) break;
        let algum = false;
        for (const x of lote.docs) {
            if (Date.now() >= a.ate) break;
            if (await processarDoc(db, x.id)) { processados++; algum = true; }
        }
        if (!algum) break;
    }
    const restantes = (await base().count().get()).data().count;
    if (a.orgId && !restantes) await concluirTroca(db, a.orgId);
    return { processados, restantes };
}

/** O que ficou para trás: fila e análises largadas por uma tela fechada ou uma function interrompida. */
export const laboratorioFilaAcervo = onSchedule(
    { schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '2GiB' },
    comRegistro('laboratorioFilaAcervo', async () => {
        const db = admin.firestore();
        // Fontes internas vencidas (de hora em hora) antes da fila: o que entrar já é analisado nesta rodada.
        const { sincronizarFontes } = require('./fontes') as typeof import('./fontes');
        await sincronizarFontes(db, Date.now() + 2 * 60_000);
        // Turnos do assistente largados (tela fechada antes de rodar; function interrompida).
        const { retomarTurnos } = require('./assistente') as typeof import('./assistente');
        await retomarTurnos(db, Date.now() + 3 * 60_000);
        // Etapa 14: ações automáticas por agenda e por evento.
        const { rodarAutomacoes } = require('./automacoes') as typeof import('./automacoes');
        await rodarAutomacoes(db, Date.now() + 2 * 60_000).catch((e) => console.error('laboratorio: ações automáticas', e));
        const largados = await db.collection(COL_DOCS).where('ia.situacao', '==', 'processando').select('ia').limit(50).get();
        for (const x of largados.docs) {
            if (Date.now() - (x.data().ia?.desde?.toMillis?.() || 0) > PRAZO_PROCESSANDO_MS) await x.ref.update({ 'ia.situacao': 'na_fila' });
        }
        await processarFila(db, { ate: Date.now() + 6 * 60_000 });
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
        console.log('laboratorio: retenção', JSON.stringify(await aplicarRetencao(admin.firestore(), Date.now() + 8 * 60_000)));
    }),
);
