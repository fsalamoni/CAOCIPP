import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { createHash, randomBytes } from 'crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado } from '../shared/vinculo';
import { conteudoConfere } from '../shared/arquivo';
import { labDoOrgao } from '../shared/laboratorio';
import {
    CONFIG_ACERVO_PADRAO, ConfigAcervo, InvalidoAcervo, MIMES_ACERVO, MIME_ZIP, TextoEstruturado, acessoLimpo, categoria, configAcervo,
    dataLimpa, etiquetasLimpas, idsLimpos, lixeiraVencida, mimeDoNome, nomeSeguro, paraMarkdown, paraTexto, podeVer, termosDaBusca, trechoCom,
} from '../shared/labAcervo';
import { entregar, gravarOriginal, lerArquivoEnviado, lerOriginal } from '../secretaria/arquivos';
import { bloqueioDoOrgao, dolar, modelosDoOrgao } from './motor';
import { extrairTexto, leituraDe } from './extrair';
import { COL_COLECOES, COL_DOCS, bucket, guardarTexto, termosDoDoc, textoGuardado } from './acervoDados';
import * as IA from './analise';
import { CAMPOS_TAXONOMIA, InvalidoAnalise, SITUACOES_IA, configIALimpa, estimarBrl, pdfSemTexto, revisaoLimpa, taxonomiaLimpa, textoDaAnalise } from '../shared/labAnalise';
import { lerIAdoAcervo } from './acervoDados';

/**
 * laboratorioAcervo — biblioteca de documentos do órgão (docs/LABORATORIO.md,
 * etapa 3), sem IA. Original intacto (SHA-256), versão de leitura em PDF e
 * texto estruturado (JSON v2) no Storage; metadados e palavras de busca em
 * `labDocs`. Tudo exige o Laboratório e o Acervo ligados.
 *
 * Quem faz o quê:
 *  - membro ativo: lista, abre e baixa o que o acesso do documento permite
 *  - "Enviar ao acervo" (acervo_enviar): envia; edita e exclui o que enviou
 *  - "Curar o acervo" (acervo_curar): vê e edita tudo, coleções, lixeira
 *  - "Configurar o Laboratório": limites e padrões do acervo
 */

const MAX_ZIP_ARQUIVOS = 200;
const MAX_LISTA = 200;

const iso = (v: any): string | null => v?.toDate?.()?.toISOString?.() || null;
const novoId = () => randomBytes(10).toString('hex');
const semExtensao = (n: string) => n.replace(/\.[^.]+$/, '').trim() || n;

type Pedido = Record<string, any>;

interface Pessoa { uid: string; nome: string; curador: boolean; enviar: boolean; configurar: boolean }

async function lerConfigAcervo(db: admin.firestore.Firestore, orgId: string): Promise<ConfigAcervo> {
    return configAcervo((await db.collection('labConfig').doc(orgId).get()).data()?.acervo || CONFIG_ACERVO_PADRAO);
}

/** Grava original, leitura e texto de um arquivo; devolve o registro e o que vai à busca. */
async function guardarArquivo(orgId: string, docId: string, buf: Buffer, mime: string, nome: string, titulo: string, por: string) {
    const id = novoId();
    const base = `laboratorio/${orgId}/acervo/${docId}/${id}`;
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const g = await gravarOriginal(`${base}/original`, buf, mime);
    let texto: TextoEstruturado | null = null;
    let aviso: string | null = null;
    try { texto = await extrairTexto(buf, mime); } catch { aviso = 'Não foi possível ler o texto do arquivo (danificado ou protegido por senha).'; }
    let leitura: Uint8Array | null = null;
    try { leitura = await leituraDe(buf, mime, titulo, texto); } catch { aviso = aviso || 'Sem versão de leitura: baixe o original.'; }
    if (leitura) await bucket().file(`${base}/leitura.pdf`).save(Buffer.from(leitura), { resumable: false, contentType: 'application/pdf' });
    if (texto) await guardarTexto(`${base}/texto.json.gz`, texto);
    const plano = texto ? paraTexto(texto) : '';
    if (!aviso && mime.startsWith('image/')) aviso = 'Imagem sem texto: o texto vem do leitor de imagens da IA do acervo, quando configurado.';
    return {
        arquivo: {
            id, nome: nome.slice(0, 200), mime, tamanho: buf.length, sha256, original_path: `${base}/original`, compactado: g.compactado || null,
            leitura_path: leitura ? `${base}/leitura.pdf` : null, texto_path: texto ? `${base}/texto.json.gz` : null,
            paginas: texto?.paginas.length || null, aviso, por, em: new Date(),
        },
        plano,
    };
}

async function excluirDeVez(db: admin.firestore.Firestore, orgId: string, id: string) {
    await bucket().deleteFiles({ prefix: `laboratorio/${orgId}/acervo/${id}/` }).catch(() => undefined);
    await db.recursiveDelete(db.collection(COL_DOCS).doc(id));
}

/** Campos da análise para a tela: datas em texto. */
const semData = (v: any): any => {
    if (v === null || v === undefined) return null;
    if (typeof v?.toDate === 'function') return v.toDate().toISOString();
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) return v.map(semData);
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, semData(x)]));
    return v;
};

function resumo(id: string, d: Record<string, any>, termos: string[] = []) {
    return {
        id, titulo: d.titulo, descricao: d.descricao || '', categoria: categoria(d.arquivo?.mime || ''), mime: d.arquivo?.mime, nome: d.arquivo?.nome,
        tamanho: d.arquivo?.tamanho, data_documento: d.data_documento || null, colecoes: d.colecoes || [], etiquetas: d.etiquetas || [],
        enviado_por: d.enviado_por, enviado_por_uid: d.enviado_por_uid, criado_em: iso(d.criado_em), atualizado_em: iso(d.atualizado_em),
        acesso: d.acesso || { modo: 'orgao', uids: [] }, sem_texto: !!d.sem_texto, versao: d.versao || 1, aviso: d.arquivo?.aviso || null,
        excluido_em: iso(d.excluido_em), excluido_por: d.excluido_por || null,
        ia: { situacao: d.ia?.situacao || null, erro: d.ia?.erro || null, motivo: d.ia?.motivo || null }, sem_ia: !!d.sem_ia,
        classificacao: d.classificacao ? { tipo: d.classificacao.tipo || null, area: d.classificacao.area || null, assunto: d.classificacao.assunto || null, natureza: d.classificacao.natureza || null } : null,
        ementa_assunto: d.ementa?.assunto || '',
        trecho: termos.length && d.inicio ? trechoCom(d.inicio, termos) : '',
    };
}

export const laboratorioAcervo = onCall<Pedido>({ region: REGION, timeoutSeconds: 540, memory: '2GiB' }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const uid = request.auth.uid;
    const orgId = String(p.organizationId || '');
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    const { motivo, org } = await bloqueioDoOrgao(db, orgId);
    if (motivo) throw new HttpsError('failed-precondition', motivo);
    if (!labDoOrgao(org).acervo.ativo) throw new HttpsError('failed-precondition', 'O Acervo está desligado neste órgão.');
    const eu: Pessoa = {
        uid, nome: String(vinculo.user_name || request.auth.token.name || 'Usuário'),
        curador: hasOrgPermission(vinculo as any, 'acervo_curar'),
        enviar: hasOrgPermission(vinculo as any, 'acervo_enviar'),
        configurar: hasOrgPermission(vinculo as any, 'configure_laboratorio'),
    };
    const docs = db.collection(COL_DOCS);
    const historico = (id: string, acao: string, detalhes: Record<string, unknown> = {}) =>
        docs.doc(id).collection('historico').add({ acao, por: eu.nome, por_uid: uid, em: FieldValue.serverTimestamp(), ...detalhes });
    const auditar = (acao: string, detalhes: Record<string, unknown>) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: eu.nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp(),
    });

    /** O documento, conferido o órgão e o acesso. `editar`: só quem enviou ou o curador. */
    const carregar = async (idBruto: unknown, opcoes: { editar?: boolean; lixeira?: boolean } = {}) => {
        const id = String(idBruto || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new HttpsError('invalid-argument', 'Documento inválido.');
        const s = await docs.doc(id).get();
        const d = s.data();
        if (!s.exists || d?.organization_id !== orgId || !podeVer(d as any, eu)) throw new HttpsError('not-found', 'Documento não encontrado.');
        if (!!d!.excluido !== !!opcoes.lixeira) throw new HttpsError('failed-precondition', d!.excluido ? 'O documento está na lixeira.' : 'O documento não está na lixeira.');
        if (opcoes.editar && !eu.curador && d!.enviado_por_uid !== uid) throw new HttpsError('permission-denied', 'Só quem enviou o documento ou quem cura o acervo altera.');
        return { id, d: d as Record<string, any> };
    };

    /** Metadados do pedido, limpos (as coleções precisam existir no órgão). */
    const metadados = async (cfg: ConfigAcervo) => {
        const colecoes = idsLimpos(p.colecoes);
        if (colecoes.length) {
            const existentes = await db.getAll(...colecoes.map((c) => db.collection(COL_COLECOES).doc(c)));
            if (existentes.some((c) => c.data()?.organization_id !== orgId)) throw new InvalidoAcervo('Coleção não encontrada.');
        }
        return {
            descricao: String(p.descricao || '').trim().slice(0, 2000),
            data_documento: dataLimpa(p.data_documento),
            colecoes,
            etiquetas: etiquetasLimpas(p.etiquetas),
            acesso: p.acesso ? acessoLimpo(p.acesso) : { modo: cfg.acesso_padrao, uids: [] },
            sem_ia: p.sem_ia === true,
        };
    };

    /** Análise automática ao enviar, se o órgão ligou e há modelo (cobrada de quem enviou). */
    const filaAutomatica = async (lista: Array<{ id: string; sem_ia: boolean }>) => {
        const { ia } = await lerIAdoAcervo(db, orgId);
        const ids = lista.filter((x) => !x.sem_ia).map((x) => x.id);
        if (!ia.automatico || (!ia.leitura && !ia.analise) || !ids.length) return 0;
        return IA.enfileirar(db, ids, eu);
    };

    /** Documentos de um escopo, para estimar e pôr na fila (só os que a pessoa vê, fora da lixeira e sem "fora da IA"). */
    const escopo = async () => {
        if (p.escopo === 'doc') {
            const { id, d } = await carregar(p.id, { editar: true });
            return [{ id, d }];
        }
        if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo analisa em lote.');
        let q: admin.firestore.Query = docs.where('organization_id', '==', orgId).where('excluido', '==', false);
        if (p.escopo === 'colecao') q = q.where('colecoes', 'array-contains', idsLimpos([p.colecao])[0] || '-');
        const snap = await q.select('arquivo', 'caracteres', 'inicio', 'ia', 'sem_ia', 'acesso', 'enviado_por_uid').limit(5000).get();
        return snap.docs.map((x) => ({ id: x.id, d: x.data() }))
            .filter(({ d }) => !d.sem_ia && (p.escopo !== 'pendentes' || d.ia?.situacao !== 'concluido') && !['na_fila', 'processando'].includes(d.ia?.situacao));
    };

    try {
        if (p.action === 'estado') {
            const [cfg, cols, membros, ia, naFila, processando] = await Promise.all([
                lerConfigAcervo(db, orgId),
                db.collection(COL_COLECOES).where('organization_id', '==', orgId).get(),
                db.collection('userOrganizations').where('organization_id', '==', orgId).select('user_id', 'user_name', 'active', 'org_suspended', 'user_blocked').get(),
                lerIAdoAcervo(db, orgId),
                docs.where('organization_id', '==', orgId).where('ia.situacao', '==', 'na_fila').count().get(),
                docs.where('organization_id', '==', orgId).where('ia.situacao', '==', 'processando').count().get(),
            ]);
            return {
                config: cfg,
                pode: { enviar: eu.enviar, curar: eu.curador, configurar: eu.configurar },
                ia: { ...ia.ia, taxonomia: ia.taxonomia, fila: { na_fila: naFila.data().count, processando: processando.data().count }, situacoes: SITUACOES_IA },
                ...(eu.configurar ? { modelos: await modelosDoOrgao(db, orgId) } : {}),
                eu: uid,
                colecoes: cols.docs.map((c) => ({ id: c.id, nome: c.data().nome, descricao: c.data().descricao || '' })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                membros: membros.docs.filter((m) => !vinculoBloqueado(m.data())).map((m) => ({ uid: m.data().user_id, nome: m.data().user_name || 'Sem nome' }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            };
        }

        if (p.action === 'enviar') {
            const mime = String(p.mime || '');
            if (!MIMES_ACERVO.has(mime)) throw new InvalidoAcervo('Tipo de arquivo não aceito no acervo.');
            const nomeArquivo = String(p.nome_arquivo || 'arquivo').slice(0, 200);
            const cfg = await lerConfigAcervo(db, orgId);
            const buf = await lerArquivoEnviado(p, uid, mime);
            if (buf.length > cfg.max_mb * 1024 * 1024) throw new InvalidoAcervo(`O órgão aceita arquivos de até ${cfg.max_mb} MB.`);

            // Nova versão de um documento que já existe.
            if (p.doc_id) {
                if (mime === MIME_ZIP) throw new InvalidoAcervo('Uma nova versão é um arquivo só, não um ZIP.');
                const { id, d } = await carregar(p.doc_id, { editar: true });
                const g = await guardarArquivo(orgId, id, buf, mime, nomeArquivo, d.titulo, eu.nome);
                await docs.doc(id).collection('versoes').doc(d.arquivo.id).set({ ...d.arquivo, versao: d.versao || 1 });
                await docs.doc(id).update({
                    arquivo: g.arquivo, sha256: g.arquivo.sha256, versao: (d.versao || 1) + 1, sem_texto: !g.plano.trim(), inicio: g.plano.slice(0, 1500), caracteres: g.plano.length,
                    termos: termosDoDoc({ ...d, nome: nomeArquivo }, `${g.plano} ${textoDaAnalise(d.classificacao, d.ementa)}`), atualizado_em: FieldValue.serverTimestamp(),
                });
                await historico(id, 'nova_versao', { versao: (d.versao || 1) + 1, nome: nomeArquivo });
                const naFila = await filaAutomatica([{ id, sem_ia: !!d.sem_ia }]);
                return { criados: [{ id, titulo: d.titulo }], duplicados: [], recusados: [], na_fila: naFila };
            }

            if (!eu.enviar && !eu.curador) throw new HttpsError('permission-denied', 'Sua conta não tem a atribuição "Enviar ao acervo".');
            const meta = await metadados(cfg);
            const arquivos: Array<{ nome: string; mime: string; buf: Buffer }> = [];
            const recusados: Array<{ nome: string; motivo: string }> = [];
            if (mime === MIME_ZIP) {
                const { abrirZip } = require('../secretaria/conversaoComum') as typeof import('../secretaria/conversaoComum');
                const zip = await abrirZip(buf, 'O ZIP não pôde ser aberto (danificado ou protegido por senha).');
                for (const f of Object.values(zip.files)) {
                    const nome = f.name.split('/').pop() || '';
                    if (f.dir || !nome || nome.startsWith('.') || f.name.startsWith('__MACOSX/')) continue;
                    const m = mimeDoNome(nome);
                    if (!m || m === MIME_ZIP) { recusados.push({ nome, motivo: 'tipo não aceito' }); continue; }
                    if (arquivos.length >= MAX_ZIP_ARQUIVOS) { recusados.push({ nome, motivo: `o ZIP passa de ${MAX_ZIP_ARQUIVOS} arquivos` }); continue; }
                    const b = await f.async('nodebuffer');
                    if (b.length > cfg.max_mb * 1024 * 1024) { recusados.push({ nome, motivo: `acima de ${cfg.max_mb} MB` }); continue; }
                    if (!conteudoConfere(b, m)) { recusados.push({ nome, motivo: 'o conteúdo não confere com o tipo' }); continue; }
                    arquivos.push({ nome, mime: m, buf: b });
                }
            } else arquivos.push({ nome: nomeArquivo, mime, buf });

            const criados: Array<{ id: string; titulo: string }> = [];
            const duplicados: Array<{ nome: string; existente: { id: string; titulo: string; na_lixeira: boolean } }> = [];
            for (const a of arquivos) {
                const sha = createHash('sha256').update(a.buf).digest('hex');
                if (!p.forcar) {
                    const igual = (await docs.where('organization_id', '==', orgId).where('sha256', '==', sha).limit(1).get()).docs[0];
                    if (igual) { duplicados.push({ nome: a.nome, existente: { id: igual.id, titulo: igual.data().titulo, na_lixeira: !!igual.data().excluido } }); continue; }
                }
                const titulo = (arquivos.length === 1 && String(p.titulo || '').trim()) ? String(p.titulo).trim().slice(0, 300) : semExtensao(a.nome).slice(0, 300);
                const id = docs.doc().id;
                const g = await guardarArquivo(orgId, id, a.buf, a.mime, a.nome, titulo, eu.nome);
                await docs.doc(id).set({
                    organization_id: orgId, titulo, ...meta, arquivo: g.arquivo, sha256: g.arquivo.sha256, versao: 1,
                    sem_texto: !g.plano.trim(), inicio: g.plano.slice(0, 1500), caracteres: g.plano.length, termos: termosDoDoc({ titulo, ...meta, nome: a.nome }, g.plano),
                    enviado_por: eu.nome, enviado_por_uid: uid, criado_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp(), excluido: false,
                });
                await historico(id, 'enviado', { nome: a.nome, ...(mime === MIME_ZIP ? { zip: nomeArquivo } : {}) });
                criados.push({ id, titulo });
            }
            const naFila = await filaAutomatica(criados.map((c) => ({ id: c.id, sem_ia: meta.sem_ia })));
            return { criados, duplicados, recusados, na_fila: naFila };
        }

        if (p.action === 'listar' || p.action === 'lixeira') {
            const naLixeira = p.action === 'lixeira';
            if (naLixeira && !eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo vê a lixeira.');
            if (naLixeira) {
                // Limpeza preguiçosa: o que passou do prazo sai de vez quando alguém abre a lixeira.
                const cfg = await lerConfigAcervo(db, orgId);
                const velhos = (await docs.where('organization_id', '==', orgId).where('excluido', '==', true).select('excluido_em').limit(500).get()).docs
                    .filter((x) => lixeiraVencida(x.data().excluido_em?.toDate?.() || null, cfg.lixeira_dias)).slice(0, 50);
                for (const v of velhos) await excluirDeVez(db, orgId, v.id);
            }
            const termos = naLixeira ? [] : termosDaBusca(String(p.q || ''));
            const colecao = idsLimpos([p.colecao])[0];
            const etiqueta = etiquetasLimpas([p.etiqueta])[0];
            let q: admin.firestore.Query = docs.where('organization_id', '==', orgId).where('excluido', '==', naLixeira);
            if (termos.length) q = q.where('termos', 'array-contains', termos[0]);
            else if (colecao) q = q.where('colecoes', 'array-contains', colecao);
            else if (etiqueta) q = q.where('etiquetas', 'array-contains', etiqueta);
            // ponytail: até 500 candidatos por busca; a busca por significado (etapa 4) cobre acervos maiores.
            const campos = ['titulo', 'descricao', 'arquivo', 'data_documento', 'colecoes', 'etiquetas', 'enviado_por', 'enviado_por_uid', 'criado_em', 'atualizado_em', 'acesso', 'sem_texto', 'versao', 'inicio', 'excluido_em', 'excluido_por', 'ia', 'sem_ia', 'classificacao', 'ementa.assunto'];
            const snap = await q.select(...campos, ...(termos.length > 1 ? ['termos'] : [])).limit(500).get();
            const cat = String(p.categoria || '');
            const de = String(p.de || ''); const ate = String(p.ate || '');
            const itens = snap.docs.map((x) => ({ id: x.id, d: x.data() }))
                .filter(({ d }) => podeVer(d as any, eu))
                .filter(({ d }) => termos.slice(1).every((t) => (d.termos || []).includes(t)))
                .filter(({ d }) => !colecao || (d.colecoes || []).includes(colecao))
                .filter(({ d }) => !etiqueta || (d.etiquetas || []).includes(etiqueta))
                .filter(({ d }) => !cat || categoria(d.arquivo?.mime || '') === cat)
                .filter(({ d }) => !p.enviado_por || d.enviado_por_uid === p.enviado_por)
                .filter(({ d }) => ['tipo', 'area', 'assunto', 'natureza'].every((k) => !p[k] || d.classificacao?.[k] === p[k]))
                .filter(({ d }) => !p.situacao_ia || (d.ia?.situacao || 'sem_analise') === p.situacao_ia)
                .filter(({ d }) => (!de || (d.data_documento || '') >= de) && (!ate || (d.data_documento || '9999') <= ate))
                .map(({ id, d }) => resumo(id, d, termos));
            const ordem = String(p.ordem || 'recentes');
            itens.sort((a, b) => (ordem === 'titulo' ? a.titulo.localeCompare(b.titulo, 'pt-BR')
                : ordem === 'data' ? String(b.data_documento || '').localeCompare(String(a.data_documento || ''))
                    : String(b.criado_em || '').localeCompare(String(a.criado_em || ''))));
            return { itens: itens.slice(0, MAX_LISTA), total: itens.length, limitado: snap.size >= 500 };
        }

        if (p.action === 'abrir') {
            const { id, d } = await carregar(p.id, { lixeira: !!p.lixeira });
            const [versoes, hist] = await Promise.all([
                docs.doc(id).collection('versoes').get(),
                docs.doc(id).collection('historico').orderBy('em', 'desc').limit(100).get(),
            ]);
            return {
                ...resumo(id, d),
                arquivo: { nome: d.arquivo.nome, mime: d.arquivo.mime, tamanho: d.arquivo.tamanho, sha256: d.arquivo.sha256, paginas: d.arquivo.paginas, tem_leitura: !!d.arquivo.leitura_path || d.arquivo.mime === 'application/pdf', tem_texto: !!d.arquivo.texto_path },
                versoes: versoes.docs.map((v) => ({ id: v.id, versao: v.data().versao, nome: v.data().nome, tamanho: v.data().tamanho, sha256: v.data().sha256, por: v.data().por, em: v.data().em?.toDate?.()?.toISOString?.() || null }))
                    .sort((a, b) => b.versao - a.versao),
                historico: hist.docs.map((h) => ({ acao: h.data().acao, por: h.data().por, em: iso(h.data().em), nome: h.data().nome || null, versao: h.data().versao || null })),
                pode_editar: eu.curador || d.enviado_por_uid === uid,
                pode_revisar: eu.curador,
                analise: {
                    ia: d.ia ? { situacao: d.ia.situacao, erro: d.ia.erro || null, motivo: d.ia.motivo || null, passos: semData(d.ia.passos || {}), custo_brl: d.ia.custo_brl || 0, pedido_por: d.ia.pedido_por || null, atualizado_em: iso(d.ia.atualizado_em) } : null,
                    classificacao: semData(d.classificacao), ementa: semData(d.ementa), pontos: semData(d.pontos),
                },
            };
        }

        if (p.action === 'texto') {
            const { d } = await carregar(p.id);
            const t = await textoGuardado(d.arquivo);
            if (!t) return { formato: 'texto', conteudo: '', vazio: true };
            const f = String(p.formato || 'markdown');
            return { formato: f, conteudo: f === 'json' ? JSON.stringify(t, null, 2) : f === 'texto' ? paraTexto(t) : paraMarkdown(t), vazio: !paraTexto(t).trim() };
        }

        if (p.action === 'baixar') {
            const { id, d } = await carregar(p.id, { lixeira: !!p.lixeira });
            let arq = d.arquivo;
            if (p.versao_id && p.versao_id !== arq.id) {
                const v = await docs.doc(id).collection('versoes').doc(String(p.versao_id)).get();
                if (!v.exists) throw new HttpsError('not-found', 'Versão não encontrada.');
                arq = v.data();
            }
            const base = nomeSeguro(semExtensao(d.titulo));
            const formato = String(p.formato || 'original');
            if (formato === 'original') return entregar(await lerOriginal({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), nomeSeguro(arq.nome), arq.mime, uid);
            if (formato === 'leitura') {
                if (arq.leitura_path) { const [b] = await bucket().file(arq.leitura_path).download(); return entregar(b, `${base}.pdf`, 'application/pdf', uid); }
                if (arq.mime === 'application/pdf') return entregar(await lerOriginal({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), `${base}.pdf`, 'application/pdf', uid);
                throw new HttpsError('failed-precondition', 'Este documento não tem versão de leitura. Baixe o original.');
            }
            const t = await textoGuardado(arq);
            if (!t) throw new HttpsError('failed-precondition', 'Este documento não tem texto extraído.');
            if (formato === 'json') return entregar(Buffer.from(JSON.stringify(t, null, 2), 'utf8'), `${base}.json`, 'application/json', uid);
            if (formato === 'markdown') return entregar(Buffer.from(paraMarkdown(t), 'utf8'), `${base}.md`, 'text/markdown', uid);
            return entregar(Buffer.from(paraTexto(t), 'utf8'), `${base}.txt`, 'text/plain', uid);
        }

        if (p.action === 'editar') {
            const { id, d } = await carregar(p.id, { editar: true });
            const cfg = await lerConfigAcervo(db, orgId);
            const titulo = String(p.titulo || '').trim().slice(0, 300);
            if (!titulo) throw new InvalidoAcervo('Dê um título ao documento.');
            const meta = await metadados(cfg);
            const t = await textoGuardado(d.arquivo);
            await docs.doc(id).update({ titulo, ...meta, termos: termosDoDoc({ titulo, ...meta, nome: d.arquivo.nome }, t ? paraTexto(t) : ''), atualizado_em: FieldValue.serverTimestamp() });
            await historico(id, 'editado');
            return { success: true };
        }

        if (p.action === 'excluir') {
            const { id } = await carregar(p.id, { editar: true });
            await docs.doc(id).update({ excluido: true, excluido_em: FieldValue.serverTimestamp(), excluido_por: eu.nome });
            await historico(id, 'excluido');
            return { success: true };
        }

        if (p.action === 'restaurar' || p.action === 'excluir_de_vez') {
            if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo mexe na lixeira.');
            const { id, d } = await carregar(p.id, { lixeira: true });
            if (p.action === 'restaurar') {
                await docs.doc(id).update({ excluido: false, excluido_em: FieldValue.delete(), excluido_por: FieldValue.delete() });
                await historico(id, 'restaurado');
            } else {
                await excluirDeVez(db, orgId, id);
                await auditar('LABORATORIO_ACERVO_EXCLUIDO_DE_VEZ', { documento: id, titulo: d.titulo, sha256: d.sha256 });
            }
            return { success: true };
        }

        if (p.action === 'colecao_salvar' || p.action === 'colecao_excluir') {
            if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo cria e altera coleções.');
            const id = idsLimpos([p.id])[0];
            const ref = id ? db.collection(COL_COLECOES).doc(id) : db.collection(COL_COLECOES).doc();
            if (id && (await ref.get()).data()?.organization_id !== orgId) throw new HttpsError('not-found', 'Coleção não encontrada.');
            if (p.action === 'colecao_excluir') {
                if (!id) throw new InvalidoAcervo('Coleção não informada.');
                // Os documentos ficam; só saem da coleção.
                const com = await docs.where('organization_id', '==', orgId).where('colecoes', 'array-contains', id).select().get();
                for (let i = 0; i < com.docs.length; i += 400) {
                    const lote = db.batch();
                    com.docs.slice(i, i + 400).forEach((x) => lote.update(x.ref, { colecoes: FieldValue.arrayRemove(id) }));
                    await lote.commit();
                }
                await ref.delete();
                return { success: true };
            }
            const nome = String(p.nome || '').trim().slice(0, 80);
            if (!nome) throw new InvalidoAcervo('Dê um nome à coleção.');
            await ref.set({ organization_id: orgId, nome, descricao: String(p.descricao || '').trim().slice(0, 500), atualizado_em: FieldValue.serverTimestamp(), atualizado_por: eu.nome }, { merge: true });
            return { success: true, id: ref.id };
        }

        if (p.action === 'estimar' || p.action === 'enfileirar') {
            const lista = await escopo();
            const { ia } = await lerIAdoAcervo(db, orgId);
            if (!ia.leitura && !ia.analise) throw new InvalidoAcervo('Escolha os modelos da IA do acervo em Painel Administrativo › Laboratório › IA do acervo.');
            if (p.action === 'enfileirar') {
                if (!lista.length) return { na_fila: 0 };
                await IA.enfileirar(db, lista.map((x) => x.id), eu);
                return { na_fila: lista.length };
            }
            const modelos = await modelosDoOrgao(db, orgId);
            const preco = (e: { provedor: string; modelo: string } | null) => (e ? modelos.find((m) => m.provedor === e.provedor && m.id === e.modelo) || { entrada: 0, saida: 0 } : null);
            const cot = await dolar(db);
            let total = 0;
            for (const { d } of lista) {
                const chars = Number(d.caracteres ?? String(d.inicio || '').length) || 0;
                const imagem = String(d.arquivo?.mime).startsWith('image/');
                const digitalizado = d.arquivo?.mime === 'application/pdf' && pdfSemTexto(chars, Number(d.arquivo?.paginas) || 1);
                total += estimarBrl({ caracteres: chars, paginasImagem: imagem ? 1 : digitalizado ? Number(d.arquivo?.paginas) || 1 : 0, analise: preco(ia.analise), leitura: preco(ia.leitura), pontos: ia.pontos, dolar: cot });
            }
            return { documentos: lista.length, estimativa_brl: +total.toFixed(2), sem_preco: [preco(ia.analise), preco(ia.leitura)].some((x) => x && !x.entrada && !x.saida) };
        }

        if (p.action === 'processar_fila') {
            if (!eu.enviar && !eu.curador) throw new HttpsError('permission-denied', 'Sem atribuição para processar a fila.');
            return IA.processarFila(db, { orgId, ate: Date.now() + 6 * 60_000 });
        }

        if (p.action === 'revisar') {
            if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo revisa a análise.');
            const tipo = String(p.tipo);
            if (!['classificacao', 'ementa', 'pontos'].includes(tipo)) throw new InvalidoAcervo('Revisão inválida.');
            const { id, d } = await carregar(p.id);
            const { taxonomia } = await lerIAdoAcervo(db, orgId);
            const valor = { ...(d[tipo] || {}), ...revisaoLimpa(tipo as 'classificacao', p.valor, taxonomia), revisado: { por: eu.nome, por_uid: uid, em: new Date() } };
            const plano = await textoGuardado(d.arquivo).then((t) => (t ? paraTexto(t) : ''));
            const c = tipo === 'classificacao' ? valor : d.classificacao;
            const e = tipo === 'ementa' ? valor : d.ementa;
            await docs.doc(id).update({ [tipo]: valor, termos: termosDoDoc({ ...d, nome: d.arquivo?.nome }, `${plano} ${textoDaAnalise(c, e)}`), atualizado_em: FieldValue.serverTimestamp() });
            await historico(id, 'revisado', { parte: tipo });
            return { success: true };
        }

        if (p.action === 'ia_salvar') {
            if (!eu.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera a IA do acervo.');
            const ia = configIALimpa(p.ia);
            const modelos = await modelosDoOrgao(db, orgId);
            for (const e of [ia.leitura, ia.analise]) {
                if (e && !modelos.some((m) => m.provedor === e.provedor && m.id === e.modelo)) throw new InvalidoAcervo('Escolha um modelo do catálogo do órgão (aba Modelos).');
            }
            const taxonomia = taxonomiaLimpa(p.taxonomia);
            if (CAMPOS_TAXONOMIA.some((k) => !taxonomia[k].length)) throw new InvalidoAcervo('Cada lista da taxonomia precisa de ao menos um item.');
            await db.collection('labConfig').doc(orgId).set({ acervo_ia: ia, taxonomia }, { merge: true });
            await auditar('LABORATORIO_ACERVO_IA', { leitura: ia.leitura, analise: ia.analise, pontos: ia.pontos, automatico: ia.automatico });
            return { success: true };
        }

        if (p.action === 'config_salvar') {
            if (!eu.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera o acervo.');
            const cfg = configAcervo(p.config);
            await db.collection('labConfig').doc(orgId).set({ acervo: cfg }, { merge: true });
            await auditar('LABORATORIO_ACERVO_CONFIG', { ...cfg });
            return { success: true, config: cfg };
        }
    } catch (e) {
        if (e instanceof InvalidoAcervo || e instanceof InvalidoAnalise) throw new HttpsError('invalid-argument', e.message);
        if (e instanceof HttpsError) throw e;
        if (e instanceof Error && /danificado|protegido|grande demais|partes internas/.test(e.message)) throw new HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
