import { exigirDentroDaCota } from '../shared/cotas';
import * as admin from '../shared/admin';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { createHash, randomBytes } from 'crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado } from '../shared/vinculo';
import { conteudoConfere } from '../shared/arquivo';
import { labDoOrgao } from '../shared/laboratorio';
import {
    CONFIG_ACERVO_PADRAO, ConfigAcervo, ETIQUETA_TESE, InvalidoAcervo, MIMES_ACERVO, MIME_ZIP, NOME_COLECAO_TESES, TextoEstruturado, acessoLimpo, categoria, configAcervo,
    dataLimpa, etiquetasLimpas, idsLimpos, lixeiraVencida, mimeDoNome, nomeSeguro, paginaPedida, paraMarkdown, paraTexto, podeVer, termosDaBusca, teseLimpa, trechoCom,
} from '../shared/labAcervo';
import { entregar, gravarOriginal, lerArquivoEnviado, lerOriginal } from '../secretaria/arquivos';
import { Recusa, bloqueioDoOrgao, dolar, executarIA, modelosDoOrgao, modelosParaEscolha } from './motor';
import { comTarefa } from './tarefasAcao';
import { ErroIA } from './ia';
import { apagarTrechosDoDoc, buscarSentido, lerVetores } from './vetores';
import { fontesVisiveis } from './fontes';
import { InvalidoVetores, chaveModelo, configVetoresLimpa, estimarVetoresBrl, fundir, lerReordenacao, LIMIAR_TESE_PARECIDA, margemVetores, modeloParaVetorizar, pedidoReordenar, REORDENAR_QUANTOS, SISTEMA_REORDENAR, trocarModelo } from '../shared/labTrechos';
import { PROVEDORES } from '../shared/labProvedores';
import { extrairTexto, leituraDe } from './extrair';
import { pdfComOcr, urlDoServico } from '../shared/servicosDocumento';
import { ehVetorLocal, escalaDistancia } from '../shared/labTrechos';
import { COL_COLECOES, COL_DOCS, bucket, guardarTexto, classificacaoPorRegra, esquecerRegras, termosDoDoc, textoGuardado } from './acervoDados';
import { AMOSTRA_REGRAS, ONDE, SISTEMA_REGRAS, classificarPorRegras, lerRegras, livreParaRegra, pedidoRegras, regrasLimpas } from '../shared/labRegras';
import * as IA from './analise';
import { VERSAO_CAMPOS, extrairCampos } from '../shared/labCampos';
import { CAMPOS_TAXONOMIA, InvalidoAnalise, SITUACOES_IA, configIALimpa, estimarBrl, pdfSemTexto, revisaoLimpa, taxonomiaLimpa, textoDaAnalise } from '../shared/labAnalise';
import { lerIAdoAcervo } from './acervoDados';
import { ETIQUETA_WIKI, FonteWiki, MAX_CHARS_FONTE, MAX_FONTES_WIKI, NOME_COLECAO_WIKI, SISTEMA_WIKI, afirmacoesSemFonte, paginaWiki, pedidoWiki, rascunhoLimpo } from '../shared/labWiki';

/**
 * laboratorioAcervo — biblioteca de documentos do órgão (docs/LABORATORIO.md,
 * etapa 3), sem IA. Original intacto (SHA-256), versão de leitura em PDF e
 * texto estruturado (JSON v2) no Storage; metadados e palavras de busca em
 * `labDocs`. Tudo exige o Laboratório e o Acervo ligados. IA no acervo (etapa 4)
 * em analise.ts; busca por sentido e busca híbrida (etapa 5) em vetores.ts e na ação `buscar`.
 *
 * Quem faz o quê:
 *  - membro ativo: lista, abre e baixa o que o acesso do documento permite
 *  - "Enviar ao acervo" (acervo_enviar): envia; edita e exclui o que enviou
 *  - "Curar o acervo" (acervo_curar): vê e edita tudo, coleções, lixeira
 *  - "Configurar o Laboratório": limites e padrões do acervo
 */

const MAX_ZIP_ARQUIVOS = 200;
/** 6.56: candidatos lidos por busca (antes, 500). */
const MAX_CANDIDATOS = 20_000;

const iso = (v: any): string | null => v?.toDate?.()?.toISOString?.() || null;
const novoId = () => randomBytes(10).toString('hex');
const semExtensao = (n: string) => n.replace(/\.[^.]+$/, '').trim() || n;

type Pedido = Record<string, any>;

export interface Pessoa { uid: string; nome: string; curador: boolean; enviar: boolean; configurar: boolean }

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
    // PDF digitalizado: com o serviço de OCR no ar, o texto vem do reconhecimento (e a leitura passa a ter texto).
    if (mime === 'application/pdf' && !aviso && !(texto && paraTexto(texto).trim())) {
        const lido = await pdfComOcr(buf);
        const t = lido ? await extrairTexto(Buffer.from(lido), mime).catch(() => null) : null;
        if (lido && t && paraTexto(t).trim()) { texto = t; leitura = lido; aviso = 'Texto lido por OCR no servidor, sem IA: pode ter erros de leitura.'; }
    }
    if (!leitura) try { leitura = await leituraDe(buf, mime, titulo, texto); } catch { aviso = aviso || 'Sem versão de leitura: baixe o original.'; }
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
        campos: extrairCampos(plano, titulo),
    };
}

async function excluirDeVez(db: admin.firestore.Firestore, orgId: string, id: string) {
    await apagarTrechosDoDoc(db, id);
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
        fonte: d.fonte ? { modulo: d.fonte.modulo, registro_id: d.fonte.registro_id, numero: d.fonte.numero, rotulo: d.fonte.rotulo, tipo_documento: d.fonte.tipo_documento || null } : null,
        pasta: d.pasta ? { nome: d.pasta.nome, caminho: d.pasta.caminho, drive: !!d.pasta.drive_id } : null,
        trecho: termos.length && d.inicio ? trechoCom(d.inicio, termos) : '',
    };
}

/**
 * Leitura do acervo com o acesso de quem pede: filtros, busca por palavras e busca
 * híbrida. Usada pela tela (laboratorioAcervo) e pelo assistente (etapa 7), que
 * assim só acha o que a pessoa veria na tela.
 */
export function leitorDoAcervo(db: admin.firestore.Firestore, orgId: string, vinculo: Record<string, any>, eu: Pessoa, p: Pedido) {
    const uid = eu.uid;
    const docs = db.collection(COL_DOCS);
    /** Itens de fonte interna que a pessoa vê agora (pelo módulo de origem); os outros documentos seguem o acesso do acervo. */
    const vis = new Set<string>();
    const conferirFontes = async (itens: Array<{ id: string; d: Record<string, any> }>) => {
        const faltam = itens.filter((x) => x.d.fonte && !vis.has(x.id));
        if (faltam.length) (await fontesVisiveis(db, orgId, uid, vinculo, faltam)).forEach((id) => vis.add(id));
    };
    const ve = (id: string, d: Record<string, any>) => (d.fonte ? vis.has(id) : podeVer(d as any, eu));

    /** Filtros da lista e da busca (menos as palavras), sobre um documento já lido. */
    const passaFiltros = (id: string, d: Record<string, any>) => {
        const colecao = idsLimpos([p.colecao])[0];
        const etiqueta = etiquetasLimpas([p.etiqueta])[0];
        const cat = String(p.categoria || '');
        const de = String(p.de || ''); const ate = String(p.ate || '');
        return ve(id, d)
            && (!p.origem || (p.origem === 'fonte' ? !!d.fonte : p.origem === 'pasta' ? !!d.pasta : !d.fonte && !d.pasta))
            && (!colecao || (d.colecoes || []).includes(colecao))
            && (!etiqueta || (d.etiquetas || []).includes(etiqueta))
            && (!cat || categoria(d.arquivo?.mime || '') === cat)
            && (!p.enviado_por || d.enviado_por_uid === p.enviado_por)
            && ['tipo', 'area', 'assunto', 'natureza'].every((k) => !p[k] || d.classificacao?.[k] === p[k])
            && (!p.situacao_ia || (d.ia?.situacao || 'sem_analise') === p.situacao_ia)
            && (!de || (d.data_documento || '') >= de) && (!ate || (d.data_documento || '9999') <= ate);
    };
    const CAMPOS_LISTA = ['titulo', 'descricao', 'arquivo', 'data_documento', 'colecoes', 'etiquetas', 'enviado_por', 'enviado_por_uid', 'criado_em', 'atualizado_em', 'acesso', 'sem_texto', 'versao', 'inicio', 'excluido_em', 'excluido_por', 'ia', 'sem_ia', 'classificacao', 'ementa.assunto', 'excluido', 'organization_id', 'fonte', 'pasta'];

    /** Busca por palavras e filtros (6.56: lê os candidatos em lotes de 1.000, até 20.000). */
    const porPalavras = async (naLixeira: boolean) => {
        const termos = naLixeira ? [] : termosDaBusca(String(p.q || ''));
        const colecao = idsLimpos([p.colecao])[0];
        const etiqueta = etiquetasLimpas([p.etiqueta])[0];
        let q: admin.firestore.Query = docs.where('organization_id', '==', orgId).where('excluido', '==', naLixeira);
        if (termos.length) q = q.where('termos', 'array-contains', termos[0]);
        else if (colecao) q = q.where('colecoes', 'array-contains', colecao);
        else if (etiqueta) q = q.where('etiquetas', 'array-contains', etiqueta);
        // ponytail: lê tudo o que passa no filtro do Firestore e confere acesso e filtros aqui (o acesso é por documento);
        // acima de MAX_CANDIDATOS, índice por pessoa e cursor do Firestore.
        q = q.select(...CAMPOS_LISTA, ...(termos.length > 1 ? ['termos'] : []));
        const lidos: admin.firestore.QueryDocumentSnapshot[] = [];
        for (;;) {
            const lote = await (lidos.length ? q.startAfter(lidos[lidos.length - 1]) : q).limit(1000).get();
            lidos.push(...lote.docs);
            if (lote.size < 1000 || lidos.length >= MAX_CANDIDATOS) break;
        }
        const candidatos = lidos.map((x) => ({ id: x.id, d: x.data() }))
            .filter(({ d }) => termos.slice(1).every((t) => (d.termos || []).includes(t)));
        await conferirFontes(candidatos);
        const lista = candidatos.filter(({ id, d }) => passaFiltros(id, d));
        return { lista, termos, limitado: lidos.length >= MAX_CANDIDATOS };
    };

    /** Busca híbrida: palavras + sentido (vetores), fundidas por RRF; acesso conferido em cada documento. */
    /** G1: `filtros` (do orquestrador) valem só nesta busca; as buscas do mesmo leitor rodam uma de cada vez. */
    const buscarHibrido = async (q: unknown, filtros?: Partial<Pedido>) => {
        const antes = p;
        try { return await hibrido(q, filtros); } finally { if (filtros) p = { ...antes, q }; }
    };
    const hibrido = async (q: unknown, filtros?: Partial<Pedido>) => {
        p = { ...p, ...(filtros || {}), q };
        // Busca híbrida: palavras (lista acima) + sentido (vetores), fundidas por RRF; acesso conferido em cada documento.
        const consulta = String(p.q || '').trim().slice(0, 500);
        if (!consulta) throw new InvalidoAcervo('Escreva o que procura.');
        const cfgV = await lerVetores(db, orgId);
        const { lista, termos } = await porPalavras(false);
        const normal = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const noTitulo = (d: Record<string, any>) => termos.filter((t) => normal(`${d.titulo} ${d.ementa?.assunto || ''}`).includes(t)).length;
        const palavras = [...lista].sort((a, b) => noTitulo(b.d) - noTitulo(a.d) || (b.d.criado_em?.toMillis?.() || 0) - (a.d.criado_em?.toMillis?.() || 0));
        const dados = new Map(lista.map((x) => [x.id, x.d]));
        const trechoDe = new Map<string, { texto: string; pag_ini: number; pag_fim: number }>();
        let sentido: string[] = [];
        let aviso: string | null = cfgV.ativo ? null : 'A busca por sentido não está ligada: o órgão não escolheu o modelo (Painel Administrativo › Laboratório › IA do acervo). Resultados só por palavras.';
        if (cfgV.ativo) {
            try {
                const { achados } = await buscarSentido(db, { orgId, escolha: cfgV.ativo, consulta, quem: eu });
                const melhor = new Map<string, (typeof achados)[number]>();
                for (const a of achados) if (!melhor.has(a.doc_id)) melhor.set(a.doc_id, a);
                const faltam = [...melhor.keys()].filter((id) => !dados.has(id));
                for (let i = 0; i < faltam.length; i += 100) {
                    const lidos = await db.getAll(...faltam.slice(i, i + 100).map((id) => docs.doc(id)), { fieldMask: CAMPOS_LISTA });
                    lidos.forEach((x) => x.exists && dados.set(x.id, x.data()!));
                }
                await conferirFontes([...melhor.keys()].filter((id) => dados.get(id)?.organization_id === orgId).map((id) => ({ id, d: dados.get(id)! })));
                sentido = [...melhor.keys()].filter((id) => {
                    const d = dados.get(id);
                    return !!d && d.organization_id === orgId && !d.excluido && passaFiltros(id, d);
                });
                for (const id of sentido) {
                    const a = melhor.get(id)!;
                    trechoDe.set(id, { texto: a.texto.slice(0, 600), pag_ini: a.pag_ini, pag_fim: a.pag_fim });
                }
            } catch (e) {
                if (!(e instanceof Recusa || e instanceof ErroIA || e instanceof InvalidoVetores)) throw e;
                aviso = `A busca por sentido falhou agora (${e.message}). Resultados só por palavras.`;
            }
        }
        let fundidos = fundir([{ ids: palavras.map((x) => x.id), peso: cfgV.peso_palavras }, { ids: sentido, peso: cfgV.peso_sentido }]);
        // A4: um modelo de texto do órgão reordena os primeiros resultados pela relevância (se configurado).
        let reordenado = false;
        if (cfgV.reordenar && fundidos.length > 1) {
            const topo = fundidos.slice(0, REORDENAR_QUANTOS);
            try {
                const r = await executarIA(db, {
                    orgId, uid: eu.uid, nome: eu.nome, finalidade: 'acervo_reordenar', ...cfgV.reordenar, json: true, max_tokens: 800, sensivel: topo.some(({ id }) => dados.get(id)?.acesso?.modo === 'restrito'),
                    sistema: SISTEMA_REORDENAR,
                    mensagens: [{ role: 'user', content: pedidoReordenar(consulta, topo.map(({ id }) => {
                        const d = dados.get(id)!;
                        return { titulo: String(d.titulo || ''), assunto: String(d.ementa?.assunto || ''), trecho: trechoDe.get(id)?.texto || String(d.descricao || '') };
                    })) }],
                });
                const ordem = lerReordenacao(r.texto, topo.length);
                if (ordem) { fundidos = [...ordem.map((i) => topo[i]), ...fundidos.slice(topo.length)]; reordenado = true; }
                else aviso = aviso || 'A reordenação não respondeu no formato esperado: resultados na ordem da busca.';
            } catch (e) {
                if (!(e instanceof Recusa || e instanceof ErroIA)) throw e;
                aviso = aviso || `A reordenação falhou agora (${e.message}). Resultados na ordem da busca.`;
            }
        }
        const porPalavra = new Set(palavras.map((x) => x.id));
        const porSentido = new Set(sentido);
        const { pagina, por_pagina, ini } = paginaPedida(p, fundidos.length);
        const itens = fundidos.slice(ini, ini + por_pagina).map(({ id }) => ({
            ...resumo(id, dados.get(id)!, termos),
            achado: { palavras: porPalavra.has(id), sentido: porSentido.has(id), trecho: trechoDe.get(id) || null },
        }));
        return { itens, total: fundidos.length, pagina, por_pagina, aviso, sentido: !!cfgV.ativo && !aviso, reordenado };
    };
    return { conferirFontes, ve, passaFiltros, porPalavras, buscarHibrido };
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
    const { conferirFontes, ve, porPalavras, buscarHibrido } = leitorDoAcervo(db, orgId, vinculo, eu, p);
    const historico = (id: string, acao: string, detalhes: Record<string, unknown> = {}) =>
        docs.doc(id).collection('historico').add({ acao, por: eu.nome, por_uid: uid, em: FieldValue.serverTimestamp(), ...detalhes });
    const auditar = (acao: string, detalhes: Record<string, unknown>) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: eu.nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp(),
    });


    /** O documento, conferido o órgão e o acesso. `editar`: só quem enviou ou o curador (nunca item de fonte interna). */
    const carregar = async (idBruto: unknown, opcoes: { editar?: boolean; lixeira?: boolean } = {}) => {
        const id = String(idBruto || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new HttpsError('invalid-argument', 'Documento inválido.');
        const s = await docs.doc(id).get();
        const d = s.data();
        if (s.exists && d?.organization_id === orgId) await conferirFontes([{ id, d }]);
        if (!s.exists || d?.organization_id !== orgId || !ve(id, d)) throw new HttpsError('not-found', 'Documento não encontrado.');
        if (opcoes.editar && d.fonte) throw new HttpsError('failed-precondition', `Este documento vem de ${d.fonte.rotulo}: muda no módulo de origem e entra pela regra da fonte interna.`);
        if (opcoes.editar && d.pasta) throw new HttpsError('failed-precondition', `Este documento vem da pasta ${d.pasta.nome}: mude, mova ou apague o arquivo na pasta (${d.pasta.caminho}) e o acervo acompanha.`);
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
    /** 6.75: extrai e grava os campos por regra de um documento já guardado (e a data, se não havia). */
    const camposDoGuardado = async (id: string, d: admin.firestore.DocumentData) => {
        const t = await textoGuardado(d.arquivo).catch(() => null);
        const plano = t ? paraTexto(t) : '';
        const campos = extrairCampos(plano, String(d.titulo || ''));
        await docs.doc(id).update({
            campos, ...(!d.data_documento && campos.data ? { data_documento: campos.data } : {}),
            termos: termosDoDoc({ ...d, nome: d.arquivo?.nome }, `${plano} ${textoDaAnalise(d.classificacao, d.ementa)}`),
        });
        return campos;
    };

    const filaAutomatica = async (lista: Array<{ id: string; sem_ia: boolean }>) => {
        const [{ ia }, v] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
        const ids = lista.filter((x) => !x.sem_ia).map((x) => x.id);
        if (!ia.automatico || (!ia.leitura && !ia.analise && !modeloParaVetorizar(v)) || !ids.length) return 0;
        return IA.enfileirarComTarefa(db, orgId, ids, eu, 'envio', { lote: true });
    };

    /** Documentos de um escopo, para estimar e pôr na fila (só os que a pessoa vê, fora da lixeira e sem "fora da IA"). */
    const escopo = async () => {
        if (p.escopo === 'doc') {
            const { id, d } = await carregar(p.id);
            if (!eu.curador && (d.fonte || d.enviado_por_uid !== uid)) throw new HttpsError('permission-denied', 'Só quem enviou o documento ou quem cura o acervo pede a análise.');
            return [{ id, d }];
        }
        if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo analisa em lote.');
        const livre = (d: admin.firestore.DocumentData) => !d.sem_ia && (p.escopo !== 'pendentes' || d.ia?.situacao !== 'concluido') && !['na_fila', 'processando', 'em_lote'].includes(d.ia?.situacao);
        if (p.escopo === 'ids') {
            // 6.58: os arquivos escolhidos no Organizar com IA (filtros e prioridade), até 500 por pedido; só os ainda sem análise.
            const ids = idsLimpos(p.ids, 500);
            if (!ids.length) return [];
            return (await db.getAll(...ids.map((id) => docs.doc(id)))).map((x) => ({ id: x.id, d: x.data() as admin.firestore.DocumentData }))
                .filter(({ d }) => d && d.organization_id === orgId && !d.excluido && d.ia?.situacao !== 'concluido' && livre(d));
        }
        let q: admin.firestore.Query = docs.where('organization_id', '==', orgId).where('excluido', '==', false);
        if (p.escopo === 'colecao') q = q.where('colecoes', 'array-contains', idsLimpos([p.colecao])[0] || '-');
        const snap = await q.select('arquivo', 'caracteres', 'inicio', 'ia', 'sem_ia', 'acesso', 'enviado_por_uid').limit(5000).get();
        return snap.docs.map((x) => ({ id: x.id, d: x.data() }))
            .filter(({ d }) => livre(d));
    };

    try {
        if (p.action === 'estado') {
            const [cfg, cols, membros, ia, naFila, processando, vetores] = await Promise.all([
                lerConfigAcervo(db, orgId),
                db.collection(COL_COLECOES).where('organization_id', '==', orgId).get(),
                db.collection('userOrganizations').where('organization_id', '==', orgId).select('user_id', 'user_name', 'active', 'org_suspended', 'user_blocked').get(),
                lerIAdoAcervo(db, orgId),
                docs.where('organization_id', '==', orgId).where('ia.situacao', '==', 'na_fila').count().get(),
                docs.where('organization_id', '==', orgId).where('ia.situacao', '==', 'processando').count().get(),
                lerVetores(db, orgId),
            ]);
            const faltamTroca = vetores.alvo && vetores.ativo
                ? (await docs.where('organization_id', '==', orgId).where('vetores.chave', '==', chaveModelo(vetores.ativo)).count().get()).data().count : 0;
            return {
                config: cfg,
                pode: { enviar: eu.enviar, curar: eu.curador, configurar: eu.configurar },
                ...(eu.curador || eu.configurar ? { regras: ia.regras, regras_onde: ONDE } : {}),
                ia: { ...ia.ia, taxonomia: ia.taxonomia, fila: { na_fila: naFila.data().count, processando: processando.data().count }, situacoes: SITUACOES_IA },
                vetores: { ativo: vetores.ativo, alvo: vetores.alvo, peso_palavras: vetores.peso_palavras, peso_sentido: vetores.peso_sentido, reordenar: vetores.reordenar, contexto: vetores.contexto, faltam_troca: faltamTroca, local_no_ar: eu.configurar ? !!(await urlDoServico('ia_local')) : undefined },
                ...(eu.configurar ? { modelos: await modelosParaEscolha(db, orgId) } : {}),
                // Entrada SIGO (6.50): pastas da rede para onde quem envia pode mandar o arquivo em vez de guardá-lo no SIGO.
                destinos_pasta: (eu.enviar || eu.curador) ? await (require('./pastas') as typeof import('./pastas')).destinosEntrada(db, orgId) : [],
                eu: uid,
                colecoes: cols.docs.map((c) => ({ id: c.id, nome: c.data().nome, descricao: c.data().descricao || '', ...(c.data().wiki ? { wiki: true } : {}) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                membros: membros.docs.filter((m) => !vinculoBloqueado(m.data())).map((m) => ({ uid: m.data().user_id, nome: m.data().user_name || 'Sem nome' }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            };
        }

        // E6: banco de teses. A tese entra como documento de texto na coleção "Teses" e segue o caminho do envio comum
        // (cota, repetido, histórico, fila da IA). A coleção é criada na primeira tese. Se a resposta de origem usou
        // documento de acesso restrito, a tese nasce com acesso restrito (quem a guardou e quem cura o acervo).
        let tese: { colecao: string; restrita: boolean } | null = null;
        if (p.action === 'tese_guardar') {
            if (!eu.enviar && !eu.curador) throw new HttpsError('permission-denied', 'Sua conta não tem a atribuição "Enviar ao acervo".');
            const t = teseLimpa((p as any).titulo, (p as any).texto);
            // F2: com a busca por sentido ligada, avisa de teses parecidas que a pessoa vê antes de guardar outra.
            const cfgV = (p as any).mesmo_assim === true ? null : await lerVetores(db, orgId);
            if (cfgV?.ativo) {
                try {
                    const { achados } = await buscarSentido(db, { orgId, escolha: cfgV.ativo, consulta: t.md.slice(0, 2000), quem: eu, limite: 20 });
                    const perto = [...new Set(achados.filter((a) => a.distancia <= LIMIAR_TESE_PARECIDA * escalaDistancia(cfgV.ativo)).map((a) => a.doc_id))].slice(0, 10);
                    const parecidas = (perto.length ? await db.getAll(...perto.map((i) => docs.doc(i))) : [])
                        .filter((s) => { const d = s.data(); return !!d && d.organization_id === orgId && !d.excluido && (d.etiquetas || []).includes(ETIQUETA_TESE) && podeVer(d as any, eu); })
                        .slice(0, 3).map((s) => ({ id: s.id, titulo: String(s.data()!.titulo) }));
                    if (parecidas.length) return { parecidas };
                } catch (e) {
                    if (!(e instanceof Recusa || e instanceof ErroIA || e instanceof InvalidoVetores)) throw e;
                }
            }
            const cols = db.collection(COL_COLECOES);
            let colecao = (await cols.where('organization_id', '==', orgId).where('banco_teses', '==', true).limit(1).get()).docs[0]?.id;
            if (!colecao) {
                const ref = cols.doc();
                await ref.set({ organization_id: orgId, nome: NOME_COLECAO_TESES, descricao: 'Banco de teses do órgão: entendimentos reutilizáveis guardados a partir do assistente.', banco_teses: true, criado_por: eu.nome, criado_em: FieldValue.serverTimestamp() });
                await auditar('LABORATORIO_ACERVO_COLECAO_SALVA', { id: ref.id, nome: NOME_COLECAO_TESES, banco_teses: true });
                colecao = ref.id;
            }
            const origem = idsLimpos((p as any).fontes, 30);
            const restrita = origem.length > 0 && (await db.getAll(...origem.map((i) => docs.doc(i)))).some((s) => s.data()?.organization_id === orgId && s.data()?.acesso?.modo === 'restrito');
            tese = { colecao, restrita };
            Object.assign(p as any, {
                action: 'enviar', mime: 'text/markdown', base64: Buffer.from(t.md, 'utf8').toString('base64'), envio: undefined, doc_id: undefined, forcar: false,
                nome_arquivo: t.nome_arquivo, titulo: t.titulo, colecoes: [colecao], etiquetas: [ETIQUETA_TESE], descricao: 'Tese guardada a partir do assistente.',
                data_documento: undefined, sem_ia: false, acesso: restrita ? { modo: 'restrito', uids: [] } : undefined,
            });
        }

        // 6.79: wiki do órgão. A IA compila um RASCUNHO a partir de documentos escolhidos por quem cura o acervo; nada é
        // guardado aqui. A publicação (abaixo) é da pessoa, e só passa com fonte em cada afirmação.
        let wiki: { colecao: string; restrita: boolean } | null = null;
        if (p.action === 'wiki_compilar' || p.action === 'wiki_publicar') {
            if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Curar o acervo" compila e publica páginas da wiki.');
            const ids = idsLimpos((p as any).fontes, MAX_FONTES_WIKI + 1);
            if (!ids.length) throw new InvalidoAcervo('Escolha ao menos um documento do acervo como fonte.');
            if (ids.length > MAX_FONTES_WIKI) throw new InvalidoAcervo(`Até ${MAX_FONTES_WIKI} documentos por página.`);
            // Só documentos que a pessoa vê (carregar recusa os demais); página da wiki não é fonte de outra página.
            const origem: Array<{ id: string; d: Record<string, any> }> = [];
            for (const i of ids) origem.push(await carregar(i));
            const naoServe = origem.find((x) => (x.d.etiquetas || []).includes(ETIQUETA_WIKI));
            if (naoServe) throw new InvalidoAcervo(`"${naoServe.d.titulo}" é uma página da wiki: use os documentos de origem como fonte.`);
            const restrita = origem.some((x) => x.d.acesso?.modo === 'restrito');
            const fontes: FonteWiki[] = origem.map((x, k) => ({ n: k + 1, id: x.id, titulo: String(x.d.titulo || x.d.arquivo?.nome || 'Documento') }));

            if (p.action === 'wiki_compilar') {
                const tema = String((p as any).tema || '').replace(/\s+/g, ' ').trim().slice(0, 200);
                if (tema.length < 5) throw new InvalidoAcervo('Escreva o tema da página (ao menos 5 letras).');
                const foraDaIA = origem.find((x) => x.d.sem_ia);
                if (foraDaIA) throw new InvalidoAcervo(`"${foraDaIA.d.titulo}" está marcado para não ir à IA: tire-o das fontes.`);
                const { ia } = await lerIAdoAcervo(db, orgId);
                if (!ia.analise) throw new InvalidoAcervo('Escolha o analista em Painel Administrativo › Laboratório › IA do acervo: é ele quem escreve o rascunho.');
                const textos: Array<{ n: number; titulo: string; texto: string }> = [];
                for (const [k, x] of origem.entries()) {
                    const t = await textoGuardado(x.d.arquivo).catch(() => null);
                    const texto = (t ? paraTexto(t) : '').trim();
                    if (!texto) throw new InvalidoAcervo(`"${x.d.titulo}" não tem texto lido: tire-o das fontes.`);
                    textos.push({ n: k + 1, titulo: fontes[k].titulo, texto });
                }
                const r = await comTarefa(db, 'wiki', { organization_id: orgId, uid, por: eu.nome, nome: `Página da wiki: ${tema}`, abre: { tipo: 'acervo' } }, () => executarIA(db, {
                    orgId, uid, nome: eu.nome, finalidade: 'acervo_wiki', ...ia.analise!, sistema: SISTEMA_WIKI, max_tokens: 2500, sensivel: restrita,
                    mensagens: [{ role: 'user', content: pedidoWiki(tema, textos) }],
                }));
                const texto = rascunhoLimpo(r.texto);
                await auditar('LABORATORIO_WIKI_COMPILADA', { tema, fontes: ids, custo_brl: r.custo_brl, modelo: ia.analise.modelo });
                return {
                    titulo: tema, texto, fontes: fontes.map((f, k) => ({ ...f, restrito: origem[k].d.acesso?.modo === 'restrito', cortado: textos[k].texto.length > MAX_CHARS_FONTE })),
                    sem_fonte: afirmacoesSemFonte(texto, fontes.length), restrita, custo_brl: r.custo_brl, modelo: ia.analise.modelo,
                };
            }

            const pag = paginaWiki((p as any).titulo, (p as any).texto, fontes);
            const cols = db.collection(COL_COLECOES);
            let colecao = (await cols.where('organization_id', '==', orgId).where('wiki', '==', true).limit(1).get()).docs[0]?.id;
            if (!colecao) {
                const ref = cols.doc();
                await ref.set({ organization_id: orgId, nome: NOME_COLECAO_WIKI, descricao: 'Wiki do órgão: páginas compiladas pela IA a partir do acervo, revistas e publicadas por quem cura.', wiki: true, criado_por: eu.nome, criado_em: FieldValue.serverTimestamp() });
                await auditar('LABORATORIO_ACERVO_COLECAO_SALVA', { id: ref.id, nome: NOME_COLECAO_WIKI, wiki: true });
                colecao = ref.id;
            }
            wiki = { colecao, restrita };
            await auditar('LABORATORIO_WIKI_PUBLICADA', { titulo: pag.titulo, fontes: ids, restrita });
            // Sigilo herdado: fonte restrita deixa a página restrita (quem publicou e quem cura o acervo).
            Object.assign(p as any, {
                action: 'enviar', mime: 'text/markdown', base64: Buffer.from(pag.md, 'utf8').toString('base64'), envio: undefined, doc_id: undefined, forcar: false,
                nome_arquivo: pag.nome_arquivo, titulo: pag.titulo, colecoes: [colecao], etiquetas: [ETIQUETA_WIKI], descricao: `Página da wiki compilada de ${fontes.length} documento(s) do acervo e revista por ${eu.nome}.`,
                data_documento: undefined, sem_ia: false, acesso: restrita ? { modo: 'restrito', uids: [] } : undefined,
            });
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
                await apagarTrechosDoDoc(db, id);
                await docs.doc(id).update({
                    vetores: FieldValue.delete(),
                    ...(livreParaRegra(d.classificacao) ? await classificacaoPorRegra(db, orgId, { nome: `${d.titulo} ${nomeArquivo}`, texto: g.plano, tipo_documento: g.campos.tipo_documento }) : {}),
                    campos: g.campos, arquivo: g.arquivo, sha256: g.arquivo.sha256, versao: (d.versao || 1) + 1, sem_texto: !g.plano.trim(), inicio: g.plano.slice(0, 1500), caracteres: g.plano.length,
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

            // Entrada SIGO (6.50): vai para a pasta da rede escolhida, não para o SIGO; entra no acervo quando a pasta for lida.
            if (p.pasta_destino && !tese) {
                const P = require('./pastas') as typeof import('./pastas');
                const r = await P.guardarEntradas(db, orgId, p.pasta_destino, arquivos, { uid, nome: eu.nome });
                return { criados: [], duplicados: [], na_fila: 0, ...r, recusados: [...recusados, ...r.recusados] };
            }

            // Etapa 15: cota da plataforma de documentos por órgão (conta os da lixeira e os de fontes internas).
            await exigirDentroDaCota('lab_docs_por_orgao', (await docs.where('organization_id', '==', orgId).count().get()).data().count, arquivos.length, db);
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
                    // 6.75: sem data informada, vale a que a regra achou no texto.
                    organization_id: orgId, titulo, ...meta, data_documento: meta.data_documento || g.campos.data || null, campos: g.campos,
                    // 6.76: classificação pelas regras do órgão e pelo tipo do cabeçalho, sem IA.
                    ...(await classificacaoPorRegra(db, orgId, { nome: `${titulo} ${a.nome}`, texto: g.plano, tipo_documento: g.campos.tipo_documento })),
                    arquivo: g.arquivo, sha256: g.arquivo.sha256, versao: 1,
                    sem_texto: !g.plano.trim(), inicio: g.plano.slice(0, 1500), caracteres: g.plano.length, termos: termosDoDoc({ titulo, ...meta, nome: a.nome }, g.plano),
                    enviado_por: eu.nome, enviado_por_uid: uid, criado_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp(), excluido: false,
                });
                await historico(id, 'enviado', { nome: a.nome, ...(mime === MIME_ZIP ? { zip: nomeArquivo } : {}) });
                criados.push({ id, titulo });
            }
            const naFila = await filaAutomatica(criados.map((c) => ({ id: c.id, sem_ia: meta.sem_ia })));
            return { criados, duplicados, recusados, na_fila: naFila, ...(tese ? { tese } : {}), ...(wiki ? { wiki } : {}) };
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
            const { lista, termos, limitado } = await porPalavras(naLixeira);
            const itens = lista.map(({ id, d }) => resumo(id, d, termos));
            const ordem = String(p.ordem || 'recentes');
            itens.sort((a, b) => (ordem === 'titulo' ? a.titulo.localeCompare(b.titulo, 'pt-BR')
                : ordem === 'data' ? String(b.data_documento || '').localeCompare(String(a.data_documento || ''))
                    : String(b.criado_em || '').localeCompare(String(a.criado_em || ''))));
            const { pagina, por_pagina, ini } = paginaPedida(p, itens.length);
            return { itens: itens.slice(ini, ini + por_pagina), total: itens.length, pagina, por_pagina, limitado };
        }

        if (p.action === 'buscar') return await buscarHibrido(p.q);

        if (p.action === 'abrir') {
            const { id, d } = await carregar(p.id, { lixeira: !!p.lixeira });
            const [versoes, hist] = await Promise.all([
                docs.doc(id).collection('versoes').get(),
                docs.doc(id).collection('historico').orderBy('em', 'desc').limit(100).get(),
            ]);
            // Pasta da rede (6.46/6.47): se a pasta permite "Buscar o original" e em que pé está o pedido.
            const regraPasta = d.pasta ? (await db.collection('labPastas').doc(String(d.pasta.regra_id)).get()).data() : null;
            const originalVale = !!d.pasta && !!d.arquivo.original_path && Number(d.pasta.original_expira_em) > Date.now();
            // 6.75: documento de antes dos campos por regra ganha os seus na primeira vez que é aberto.
            if (d.campos?.v !== VERSAO_CAMPOS && d.arquivo?.texto_path) {
                d.campos = await camposDoGuardado(id, d);
            }
            return {
                ...resumo(id, d),
                campos: d.campos?.v === VERSAO_CAMPOS ? d.campos : null,
                pasta: d.pasta ? {
                    nome: d.pasta.nome, caminho: d.pasta.caminho, pode_buscar: !!regraPasta?.ativa && !!regraPasta?.permitir_original,
                    original_ate: originalVale ? new Date(Number(d.pasta.original_expira_em)).toISOString() : null,
                    original_pedido: d.pasta.original_pedido || null, original_erro: d.pasta.original_erro || null,
                    // Google Drive (6.49): o original é baixado do Drive na hora; o link abre no Drive.
                    drive: !!d.pasta.drive_id,
                } : null,
                arquivo: {
                    nome: d.arquivo.nome, mime: d.arquivo.mime, tamanho: d.arquivo.tamanho, sha256: d.arquivo.sha256, paginas: d.arquivo.paginas,
                    tem_leitura: !!d.arquivo.leitura_path || (d.arquivo.mime === 'application/pdf' && !!d.arquivo.original_path && (!d.pasta || originalVale)), tem_texto: !!d.arquivo.texto_path,
                    tem_original: (!!d.arquivo.original_path && (!d.pasta || originalVale)) || (!!d.pasta?.drive_id && !!regraPasta?.ativa),
                },
                versoes: versoes.docs.map((v) => ({ id: v.id, versao: v.data().versao, nome: v.data().nome, tamanho: v.data().tamanho, sha256: v.data().sha256, por: v.data().por, em: v.data().em?.toDate?.()?.toISOString?.() || null }))
                    .sort((a, b) => b.versao - a.versao),
                historico: hist.docs.map((h) => ({ acao: h.data().acao, por: h.data().por, em: iso(h.data().em), nome: h.data().nome || null, versao: h.data().versao || null })),
                pode_editar: !d.fonte && !d.pasta && (eu.curador || d.enviado_por_uid === uid),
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
            // Google Drive (6.49): o original vem do Drive na hora, pela conexão do órgão (a pasta precisa estar ligada).
            if (formato === 'original' && d.pasta?.drive_id && !p.versao_id) {
                const r = (await db.collection('labPastas').doc(String(d.pasta.regra_id)).get()).data();
                if (!r?.ativa || r.excluida) throw new HttpsError('failed-precondition', 'A pasta do Google Drive deste documento está desligada.');
                const D = require('./drive') as typeof import('./drive');
                let buf: Buffer;
                try { buf = await D.baixarDoDrive(db, orgId, String(d.pasta.drive_id), String(d.pasta.drive_mime || '')); } catch (e) {
                    if (e instanceof D.ErroDrive) throw new HttpsError('failed-precondition', e.message);
                    throw e;
                }
                await auditar('LABORATORIO_DRIVE_ORIGINAL_BAIXADO', { documento: id, arquivo: d.pasta.rel });
                return entregar(buf, nomeSeguro(arq.nome), arq.mime, uid);
            }
            if ((formato === 'original' || formato === 'leitura') && !arq.original_path && !arq.leitura_path) {
                throw new HttpsError('failed-precondition', d.fonte ? `Este item de ${d.fonte.rotulo} não tem arquivo: baixe o texto ou abra no módulo de origem.`
                    : d.pasta ? `O original está na pasta da rede: ${d.pasta.caminho}. Abra por um computador com acesso à pasta ou baixe o texto.` : 'Este documento não tem o arquivo original.');
            }
            // Original de pasta da rede: só enquanto a cópia temporária vale e a pasta ainda permite.
            if (d.pasta && (formato === 'original' || formato === 'leitura')) {
                const r = (await db.collection('labPastas').doc(String(d.pasta.regra_id)).get()).data();
                if (!(Number(d.pasta.original_expira_em) > Date.now()) || !r?.permitir_original) {
                    throw new HttpsError('failed-precondition', `O original está na pasta da rede: ${d.pasta.caminho}. Use "Buscar o original" (se a pasta permitir) ou abra pelo caminho.`);
                }
                await auditar('LABORATORIO_PASTA_ORIGINAL_BAIXADO', { documento: id, arquivo: d.pasta.rel });
            }
            if (formato === 'original') return entregar(await lerOriginal({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), nomeSeguro(arq.nome), arq.mime, uid);
            if (formato === 'leitura') {
                if (arq.leitura_path) { const [b] = await bucket().file(arq.leitura_path).download(); return entregar(b, `${base}.pdf`, 'application/pdf', uid); }
                if (arq.mime === 'application/pdf') return entregar(await lerOriginal({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), `${base}.pdf`, 'application/pdf', uid);
                throw new HttpsError('failed-precondition', 'Este documento não tem versão de leitura. Baixe o original.');
            }
            const t = await textoGuardado(arq);
            if (!t) throw new HttpsError('failed-precondition', 'Este documento não tem texto extraído.');
            if (formato === 'json') return entregar(Buffer.from(JSON.stringify(t, null, 2), 'utf8'), `${base}.json`, 'application/json', uid);
            // 6.77: o Markdown baixado leva no cabeçalho o que a regra e a análise acharam (documento reconstruído).
            if (formato === 'markdown') {
                const c = d.classificacao || {}; const k = (!p.versao_id && d.campos) || {};
                const meta = { titulo: d.titulo, arquivo: arq.nome, tipo: c.tipo || d.ementa?.tipo_documento || k.tipo_documento, numero: d.ementa?.numero || k.numero, data: d.data_documento || k.data, area: c.area, assunto: c.assunto, processos: k.processos, normas: k.normas };
                return entregar(Buffer.from(paraMarkdown(t, meta), 'utf8'), `${base}.md`, 'text/markdown', uid);
            }
            return entregar(Buffer.from(paraTexto(t), 'utf8'), `${base}.txt`, 'text/plain', uid);
        }

        if (p.action === 'pedir_original') {
            const { id, d } = await carregar(p.id);
            if (!d.pasta) throw new InvalidoAcervo('Só documentos de pasta da rede têm o original buscado sob pedido.');
            const { pedirOriginal } = require('./pastas') as typeof import('./pastas');
            const { InvalidoPasta } = require('../shared/labPastas') as typeof import('../shared/labPastas');
            try { return await pedirOriginal(db, orgId, id, d, { uid, nome: eu.nome }); } catch (e) {
                if (e instanceof InvalidoPasta) throw new InvalidoAcervo(e.message);
                throw e;
            }
        }

        if (p.action === 'editar') {
            const { id, d } = await carregar(p.id, { editar: true });
            const cfg = await lerConfigAcervo(db, orgId);
            const titulo = String(p.titulo || '').trim().slice(0, 300);
            if (!titulo) throw new InvalidoAcervo('Dê um título ao documento.');
            const meta = await metadados(cfg);
            const t = await textoGuardado(d.arquivo);
            if (meta.sem_ia && d.vetores) await apagarTrechosDoDoc(db, id);
            await docs.doc(id).update({ titulo, ...meta, ...(meta.sem_ia && d.vetores ? { vetores: FieldValue.delete() } : {}), termos: termosDoDoc({ titulo, ...meta, nome: d.arquivo.nome }, t ? paraTexto(t) : ''), atualizado_em: FieldValue.serverTimestamp() });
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
                // 6.57: o arquivo descartado está na subpasta de descartados, que o computador não lê: volta pelo Desfazer.
                if (String(d.pasta?.rel || '').startsWith('_Descartados SIGO/')) {
                    throw new HttpsError('failed-precondition', 'Este arquivo foi descartado pelo Organizar com IA: para trazê-lo de volta, use Desfazer no pedido (Pastas da rede › Organizar com IA).');
                }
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

        // 6.61: tirar da barra (a análise continua) ou cancelar o que ainda está na fila. Só a própria pessoa.
        if (p.action === 'tarefa_ocultar' || p.action === 'tarefa_cancelar' || p.action === 'tarefa_detalhe') {
            const ref = db.collection(IA.COL_TAREFAS).doc(idsLimpos([p.id])[0] || '-');
            const t = (await ref.get()).data();
            if (!t || t.uid !== uid || t.organization_id !== orgId) throw new HttpsError('not-found', 'Tarefa não encontrada.');
            if (p.action === 'tarefa_ocultar') { await ref.update({ oculta: true }); return { success: true }; }
            // 6.65: a tarefa ampliada mostra cada arquivo e em que etapa está (fila, leitura, análise, vetores).
            if (p.action === 'tarefa_detalhe') {
                const MAX = 300;
                const ds = await docs.where('organization_id', '==', orgId).where('ia.tarefa_id', '==', ref.id).limit(MAX + 1)
                    .select('titulo', 'arquivo.nome', 'pasta.rel', 'ia.situacao', 'ia.erro', 'ia.motivo', 'ia.passos', 'ia.custo_brl', 'ia.atualizado_em').get();
                const passo = (x: any) => (x ? { situacao: String(x.situacao || ''), modelo: x.modelo ? String(x.modelo) : null, motivo: x.motivo ? String(x.motivo) : null, reserva: x.reserva === true } : null);
                return {
                    limitado: ds.size > MAX,
                    itens: ds.docs.slice(0, MAX).map((x) => {
                        const d = x.data();
                        const ia = d.ia || {};
                        return {
                            id: x.id, nome: String(d.pasta?.rel || d.arquivo?.nome || d.titulo || x.id), situacao: String(ia.situacao || ''),
                            erro: ia.erro ? String(ia.erro) : null, motivo: ia.motivo ? String(ia.motivo) : null, custo_brl: Number(ia.custo_brl) || 0,
                            em: ia.atualizado_em?.toMillis?.() || null,
                            passos: { leitura: passo(ia.passos?.leitura), analise: passo(ia.passos?.analise), vetores: passo(ia.passos?.vetores) },
                        };
                    }),
                };
            }
            const fila = await docs.where('organization_id', '==', orgId).where('ia.tarefa_id', '==', ref.id).where('ia.situacao', '==', 'na_fila').select().get();
            for (let i = 0; i < fila.docs.length; i += 400) {
                const b = db.batch();
                fila.docs.slice(i, i + 400).forEach((x) => b.update(x.ref, { 'ia.situacao': 'cancelado', 'ia.motivo': `Cancelado por ${eu.nome}.`, 'ia.tarefa_id': FieldValue.delete() }));
                await b.commit();
            }
            await ref.update({ cancelados: fila.size, cancelada_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp() });
            return { cancelados: fila.size };
        }

        // 6.75: campos por regra dos documentos antigos, sem IA. Em partes: a tela chama de novo enquanto houver `proximo`.
        if (p.action === 'campos_regra') {
            if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo extrai os campos em bloco.');
            let q = docs.where('organization_id', '==', orgId).orderBy(FieldPath.documentId()).select('campos.v', 'arquivo', 'titulo', 'excluido', 'descricao', 'etiquetas', 'classificacao', 'ementa', 'data_documento');
            if (p.depois) q = q.startAfter(String(p.depois));
            const snap = await q.limit(300).get();
            const ini = Date.now();
            let feitos = 0;
            let ultimo: string | null = null;
            for (const s of snap.docs) {
                // ponytail: 40 s por chamada; a tela continua do último.
                if (Date.now() - ini > 40_000) break;
                ultimo = s.id;
                const d = s.data();
                if (d.excluido || d.campos?.v === VERSAO_CAMPOS || !d.arquivo?.texto_path) continue;
                await camposDoGuardado(s.id, d);
                feitos++;
            }
            const acabou = snap.docs.length < 300 && ultimo === (snap.docs.at(-1)?.id || null);
            return { feitos, proximo: acabou ? null : ultimo };
        }

        // 6.76: regras de classificação ("a IA escreve a regra, o script executa").
        if (p.action === 'regras_salvar') {
            if (!eu.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera as regras de classificação.');
            const { taxonomia } = await lerIAdoAcervo(db, orgId);
            const regras = regrasLimpas(p.regras, taxonomia);
            await db.collection('labConfig').doc(orgId).set({ regras_classificacao: regras }, { merge: true });
            esquecerRegras(orgId);
            await auditar('LABORATORIO_ACERVO_REGRAS', { regras: regras.length, da_ia: regras.filter((r) => r.origem === 'ia').length });
            return { regras };
        }

        // Uma chamada de IA olha uma amostra e propõe regras; nada é salvo aqui: a pessoa revisa e salva.
        if (p.action === 'regras_sugerir') {
            if (!eu.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" pede regras à IA.');
            const { ia, taxonomia, regras } = await lerIAdoAcervo(db, orgId);
            if (!ia.analise) throw new InvalidoAcervo('Escolha o analista em Painel Administrativo › Laboratório › IA do acervo: é ele quem propõe as regras.');
            // Documento restrito ou marcado para não ir à IA fica fora da amostra.
            const snap = await docs.where('organization_id', '==', orgId).where('excluido', '==', false).select('titulo', 'arquivo.nome', 'pasta.rel', 'inicio', 'classificacao', 'sem_ia', 'acesso.modo').limit(600).get();
            const todos = snap.docs.map((s) => s.data()).filter((d) => !d.sem_ia && d.acesso?.modo !== 'restrito' && String(d.inicio || '').trim());
            const comGabarito = todos.filter((d) => d.classificacao && !d.classificacao.por_regra);
            const sem = todos.filter((d) => !d.classificacao || d.classificacao.por_regra);
            const metade = Math.floor(AMOSTRA_REGRAS / 2);
            const amostra = [...comGabarito.slice(0, Math.max(metade, AMOSTRA_REGRAS - sem.length)), ...sem.slice(0, Math.max(metade, AMOSTRA_REGRAS - comGabarito.length))].slice(0, AMOSTRA_REGRAS);
            if (amostra.length < 3) throw new InvalidoAcervo('O acervo precisa de ao menos 3 documentos com texto (fora os restritos e os marcados para não ir à IA) para a IA propor regras.');
            const r = await comTarefa(db, 'regras', { organization_id: orgId, uid, por: eu.nome, nome: 'Regras de classificação propostas pela IA', etapa: `A IA está lendo ${amostra.length} documento(s) de amostra`, abre: { tipo: 'config', aba: 'acervo_ia' } }, () => executarIA(db, {
                orgId, uid, nome: eu.nome, finalidade: 'acervo_regras', ...ia.analise!, json: true, sistema: SISTEMA_REGRAS, max_tokens: 3000,
                mensagens: [{ role: 'user', content: pedidoRegras({ taxonomia, existentes: regras, amostra: amostra.map((d) => ({ nome: `${d.titulo || ''} (${d.arquivo?.nome || ''})`, pasta: String(d.pasta?.rel || '').split('/').slice(0, -1).join('/'), inicio: String(d.inicio || ''), classificacao: d.classificacao?.por_regra ? null : d.classificacao })) }) }],
            }));
            return { propostas: lerRegras(r.texto, taxonomia, regras), amostra: amostra.length, custo_brl: r.custo_brl, modelo: ia.analise.modelo };
        }

        // O script: aplica as regras a todos os documentos sem classificação da IA nem de pessoa. `simular` só conta.
        // `regras` no pedido (quem configura) testa a lista da tela antes de salvar. Em partes, como `campos_regra`.
        if (p.action === 'regras_aplicar') {
            if (!eu.curador) throw new HttpsError('permission-denied', 'Só quem cura o acervo aplica as regras de classificação.');
            const cfgR = await lerIAdoAcervo(db, orgId);
            const simular = p.simular === true;
            const regras = simular && Array.isArray(p.regras) && eu.configurar ? regrasLimpas(p.regras, cfgR.taxonomia) : cfgR.regras;
            let q = docs.where('organization_id', '==', orgId).orderBy(FieldPath.documentId()).select('titulo', 'arquivo.nome', 'pasta.rel', 'inicio', 'classificacao', 'campos.tipo_documento', 'excluido');
            if (p.depois) q = q.startAfter(String(p.depois));
            const snap = await q.limit(simular ? 2000 : 400).get();
            let lote = db.batch();
            let noLote = 0;
            const r = { vistos: 0, livres: 0, classificados: 0, sem_regra: 0, exemplos: [] as Array<{ titulo: string; tipo: string | null; area: string | null; assunto: string | null; regras: string[] }> };
            for (const s of snap.docs) {
                const d = s.data();
                if (d.excluido) continue;
                r.vistos++;
                if (!livreParaRegra(d.classificacao)) continue;
                r.livres++;
                const c = classificarPorRegras(regras, { nome: `${d.titulo || ''} ${d.arquivo?.nome || ''}`, pasta: String(d.pasta?.rel || '').split('/').slice(0, -1).join('/'), texto: String(d.inicio || ''), tipo_documento: d.campos?.tipo_documento }, cfgR.taxonomia);
                if (!c) {
                    r.sem_regra++;
                    // Regra apagada: a classificação que ela tinha dado sai.
                    if (!simular && d.classificacao) { lote.update(s.ref, { classificacao: FieldValue.delete() }); noLote++; }
                } else {
                    r.classificados++;
                    if (r.exemplos.length < 8) r.exemplos.push({ titulo: String(d.titulo || ''), tipo: c.classificacao.tipo, area: c.classificacao.area, assunto: c.classificacao.assunto, regras: c.regras });
                    const igual = d.classificacao && (['tipo', 'area', 'assunto', 'natureza'] as const).every((k) => d.classificacao[k] === c.classificacao[k]);
                    if (!simular && !igual) {
                        lote.update(s.ref, { classificacao: { ...c.classificacao, por_regra: true, regra: c.regras, em: new Date() }, termos: FieldValue.arrayUnion(...termosDoDoc({}, textoDaAnalise(c.classificacao, null))) });
                        noLote++;
                    }
                }
                if (noLote >= 400) { await lote.commit(); lote = db.batch(); noLote = 0; }
            }
            if (noLote) await lote.commit();
            const cheio = snap.docs.length === (simular ? 2000 : 400);
            // Auditado uma vez, na última parte (a contagem é a dessa parte).
            if (!simular && !cheio) await auditar('LABORATORIO_ACERVO_REGRAS_APLICADAS', { classificados_ultima_parte: r.classificados, regras: regras.length });
            return { ...r, proximo: cheio ? snap.docs.at(-1)!.id : null };
        }

        if (p.action === 'estimar' || p.action === 'enfileirar') {
            const lista = await escopo();
            const [{ ia }, cfgV] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
            const vet = modeloParaVetorizar(cfgV);
            if (!ia.leitura && !ia.analise && !vet) throw new InvalidoAcervo('Escolha os modelos da IA do acervo em Painel Administrativo › Laboratório › IA do acervo.');
            if (p.action === 'enfileirar') {
                if (!lista.length) return { na_fila: 0 };
                // 6.60: o pedido do Organizar com IA (ids) é para já: vai pela fila comum, não pelo lote do provedor (até 24 h).
                // 6.61: toda análise pedida vira uma tarefa que a barra de tarefas acompanha ao vivo (de qualquer página).
                const lote = p.escopo !== 'doc' && p.escopo !== 'ids';
                const tarefa = db.collection(IA.COL_TAREFAS).doc();
                const nomes: Record<string, string> = { doc: 'Análise de 1 documento', ids: 'Análise do Organizar com IA', colecao: 'Análise de uma coleção', pendentes: 'Análise dos pendentes', todos: 'Análise do acervo' };
                await tarefa.set({
                    organization_id: orgId, uid, por: eu.nome, tipo: 'analise', nome: String(p.nome || nomes[String(p.escopo)] || 'Análise com IA').slice(0, 120),
                    total: lista.length, feitos: 0, erros: 0, lote, oculta: false,
                    criado_em: FieldValue.serverTimestamp(), atualizado_em: FieldValue.serverTimestamp(),
                });
                // 6.60: o pedido do Organizar com IA (ids) é para já: vai pela fila comum, não pelo lote do provedor (até 24 h).
                await IA.enfileirar(db, lista.map((x) => x.id), eu, { lote, tarefa: tarefa.id });
                return { na_fila: lista.length, tarefa: tarefa.id };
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
                if (vet) total += estimarVetoresBrl((chars || (imagem ? 2000 : 0)) * margemVetores(cfgV.contexto), preco(vet)?.entrada || 0, cot);
            }
            return { documentos: lista.length, estimativa_brl: +total.toFixed(2), sem_preco: [preco(ia.analise), preco(ia.leitura)].some((x) => x && !x.entrada && !x.saida) || (!!vet && !preco(vet)?.entrada) };
        }

        if (p.action === 'processar_fila') {
            if (!eu.enviar && !eu.curador && !eu.configurar) throw new HttpsError('permission-denied', 'Sem atribuição para processar a fila.');
            const r = await IA.processarFila(db, { orgId, ate: Date.now() + 6 * 60_000 });
            await IA.rodarLotes(db, { orgId, ate: Date.now() + 60_000 });
            return r;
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
            for (const e of [ia.leitura, ia.analise, ...ia.leitura_reservas, ...ia.analise_reservas]) {
                if (e && !modelos.some((m) => m.provedor === e.provedor && m.id === e.modelo)) throw new InvalidoAcervo('Escolha um modelo do catálogo do órgão (aba Modelos).');
            }
            const taxonomia = taxonomiaLimpa(p.taxonomia);
            if (CAMPOS_TAXONOMIA.some((k) => !taxonomia[k].length)) throw new InvalidoAcervo('Cada lista da taxonomia precisa de ao menos um item.');
            await db.collection('labConfig').doc(orgId).set({ acervo_ia: ia, taxonomia }, { merge: true });
            await auditar('LABORATORIO_ACERVO_IA', { leitura: ia.leitura, analise: ia.analise, leitura_reservas: ia.leitura_reservas, analise_reservas: ia.analise_reservas, pontos: ia.pontos, automatico: ia.automatico, lote: ia.lote });
            return { success: true };
        }

        if (p.action === 'vetores_estimar' || p.action === 'vetores_salvar') {
            if (!eu.configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera a busca por sentido.');
            const pedido = configVetoresLimpa({ ativo: p.modelo, peso_palavras: p.peso_palavras, peso_sentido: p.peso_sentido, reordenar: p.reordenar, contexto: (p as any).contexto });
            const novo = pedido.ativo;
            const modelos = await modelosDoOrgao(db, orgId);
            if (pedido.reordenar) {
                const mr = modelos.find((x) => x.provedor === pedido.reordenar!.provedor && x.id === pedido.reordenar!.modelo);
                if (!mr || !(mr.capacidades || ['texto']).includes('texto')) throw new InvalidoAcervo('Para reordenar, escolha um modelo de texto do catálogo do órgão (aba Modelos).');
            }
            const local = ehVetorLocal(novo);
            if (local && !(await urlDoServico('ia_local'))) throw new InvalidoAcervo('A IA local do SIGO não está no ar nesta instalação. Escolha um modelo do catálogo do órgão.');
            const m = novo && !local ? modelos.find((x) => x.provedor === novo.provedor && x.id === novo.modelo) : null;
            if (novo && !local && !m) throw new InvalidoAcervo('Escolha um modelo do catálogo do órgão (aba Modelos).');
            if (novo && !local && !['openai', 'ollama'].includes(PROVEDORES[novo.provedor]?.formato || '')) throw new InvalidoAcervo(`${PROVEDORES[novo.provedor]?.nome || 'Este provedor'} não gera vetores de busca.`);
            const atual = await lerVetores(db, orgId);
            const { config, troca } = trocarModelo(atual, novo);
            // Documentos que precisam de vetores do modelo novo: com texto, fora da lixeira, sem "Não enviar à IA".
            // F1: ao ligar o contexto, também os já vetorizados sem ele que têm análise (desligar não refaz nada).
            const chaveNova = novo ? chaveModelo(novo) : '';
            const pendentes = novo ? (await docs.where('organization_id', '==', orgId).where('excluido', '==', false).select('caracteres', 'sem_ia', 'sem_texto', 'vetores', 'ia.situacao', 'ementa.assunto', 'ementa.sintese').get()).docs
                .filter((x) => !x.data().sem_ia && !x.data().sem_texto && !['na_fila', 'processando'].includes(x.data().ia?.situacao)
                    && (x.data().vetores?.chave !== chaveNova || (pedido.contexto && !x.data().vetores?.contexto && !!(x.data().ementa?.assunto || x.data().ementa?.sintese)))) : [];
            if (p.action === 'vetores_estimar') {
                const cot = await dolar(db);
                const chars = pendentes.reduce((s, x) => s + (Number(x.data().caracteres) || 0), 0);
                return { documentos: pendentes.length, estimativa_brl: +estimarVetoresBrl(chars * margemVetores(pedido.contexto), m?.entrada || 0, cot).toFixed(2), sem_preco: !!m && !m.entrada, troca };
            }
            const antes = [atual.ativo, atual.alvo].filter(Boolean).map((e) => chaveModelo(e!));
            const saem = antes.filter((k) => ![config.ativo, config.alvo].filter(Boolean).map((e) => chaveModelo(e!)).includes(k));
            await db.collection('labConfig').doc(orgId).set({
                vetores: {
                    ativo: config.ativo, alvo: config.alvo, peso_palavras: pedido.peso_palavras, peso_sentido: pedido.peso_sentido, reordenar: pedido.reordenar, contexto: pedido.contexto,
                    ...(saem.length ? { limpar: FieldValue.arrayUnion(...saem), limpar_pendente: true } : {}),
                },
            }, { merge: true });
            if (!novo) {
                // Sem modelo: os documentos deixam de apontar vetores (os trechos saem aos poucos pela rotina).
                const com = await docs.where('organization_id', '==', orgId).where('vetores.chave', 'in', antes.length ? antes : ['-']).select().get();
                for (let i = 0; i < com.docs.length; i += 400) {
                    const b = db.batch();
                    com.docs.slice(i, i + 400).forEach((x) => b.update(x.ref, { vetores: FieldValue.delete() }));
                    await b.commit();
                }
            }
            await IA.enfileirarComTarefa(db, orgId, pendentes.map((x) => x.id), eu, 'vetores', { soVetores: true });
            await auditar('LABORATORIO_ACERVO_BUSCA', { modelo: novo, troca, documentos: pendentes.length, peso_palavras: pedido.peso_palavras, peso_sentido: pedido.peso_sentido, reordenar: pedido.reordenar, contexto: pedido.contexto });
            return { success: true, troca, na_fila: pendentes.length };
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
        if (e instanceof (require('../shared/labPastas') as typeof import('../shared/labPastas')).InvalidoPasta) throw new HttpsError('failed-precondition', e.message);
        if (e instanceof Error && /danificado|protegido|grande demais|partes internas/.test(e.message)) throw new HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
