import { lerCota } from '../shared/cotas';
import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasAnyOrgPermission, PERMISSOES_ACERVO } from '../shared/permissions';
import { vinculoBloqueado, peSuspensoPlataforma } from '../shared/vinculo';
import { labDoOrgao } from '../shared/laboratorio';
import { lotacoesDe, podeVer as podeVerPE } from '../shared/secretaria';
import { calculateParceriaStatus, calculateStatus } from '../shared/status';
import { TextoEstruturado, paraTexto, textoEmBlocos } from '../shared/labAcervo';
import {
    CARACTERES_MEDIOS_CAPA, CARACTERES_MEDIOS_DOC, COLECAO_FONTE, InvalidoFonte, ModuloFonte, NOME_FONTE, NOME_SITUACAO_PE, RegraFonte, SITUACOES_FONTE,
    assinatura, capaDe, documentoEntra, fichaDe, idFonte, numeroDe, regraLimpa, registroEntra, restrito,
} from '../shared/labFontes';
import { estimarBrl } from '../shared/labAnalise';
import { extrairCampos } from '../shared/labCampos';
import { estimarVetoresBrl, modeloParaVetorizar } from '../shared/labTrechos';
import { COL_DOCS, bucket, guardarTexto, classificacaoPorRegra, lerIAdoAcervo, lerTextoBruto, termosDoDoc } from './acervoDados';
import { livreParaRegra } from '../shared/labRegras';
import { apagarTrechosDoDoc, lerVetores } from './vetores';
import { bloqueioDoOrgao, dolar, modelosDoOrgao } from './motor';
import { enfileirarComTarefa } from './analise';
import { blocosDoDoc, extrairTexto } from './extrair';
import { lerOriginal } from '../secretaria/arquivos';
import { conteudoDoDocumento } from '../secretaria/autos';

/**
 * Fontes internas do acervo (docs/LABORATORIO.md, seção 6.9). Uma regra por
 * módulo diz que registros e documentos entram; a sincronização põe no acervo
 * só o ÍNDICE (texto, análise, trechos) com o vínculo `fonte`, nunca uma cópia
 * do arquivo. Quem vê cada item é decidido AO VIVO pelo módulo de origem
 * (`fontesVisiveis`): curador do acervo não passa por cima do sigilo.
 *
 * Sem gatilhos do Firestore no SIGO: a rotina do acervo sincroniza cada regra
 * de hora em hora (e na hora em que a regra é salva ou se pede), refazendo só
 * o que mudou (assinatura do registro e de cada documento).
 */

export const COL_FONTES = 'labFontes';
const INTERVALO_MS = 60 * 60_000;

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;
interface Quem { uid: string; nome: string }

const ms = (v: any): number => v?.toMillis?.() || (typeof v === 'string' ? Date.parse(v) || 0 : 0);
const situacaoQuadro = (m: ModuloFonte, d: Dados) => (m === 'parcerias' ? calculateParceriaStatus(d as never) : m === 'pe' ? undefined : calculateStatus(d as never));

/** Os registros do módulo no órgão. ponytail: lê todos a cada sincronização; trocar por `updated_at` incremental se passar de milhares. */
async function registrosDoOrgao(db: Db, orgId: string, modulo: ModuloFonte) {
    return (await db.collection(COLECAO_FONTE[modulo]).where('organization_id', '==', orgId).get()).docs;
}

/** Documentos de um registro (PE: autos; os outros: do registro e, em Parcerias, dos aditivos). */
async function documentosDe(ref: admin.firestore.DocumentReference, modulo: ModuloFonte): Promise<Array<{ id: string; aditivo: string | null; d: Dados }>> {
    if (modulo === 'pe') return (await ref.collection('documentos').where('status', '==', 'juntado').get()).docs.map((x) => ({ id: x.id, aditivo: null, d: x.data() }));
    const out = (await ref.collection('documentos').get()).docs.map((x) => ({ id: x.id, aditivo: null as string | null, d: x.data() }));
    if (modulo === 'parcerias') {
        for (const a of (await ref.collection('aditivos').select().get()).docs) {
            out.push(...(await a.ref.collection('documentos').get()).docs.map((x) => ({ id: x.id, aditivo: a.id, d: x.data() })));
        }
    }
    return out;
}

/** Texto estruturado de um documento do módulo (editor ou arquivo enviado). */
export async function textoDoDocumento(d: Dados): Promise<TextoEstruturado | null> {
    if (d.origem === 'editor') return { versao: 2, paginas: [{ n: 1, blocos: blocosDoDoc(await conteudoDoDocumento(d)) }] };
    // Arquivo enviado em Consultas, Expedientes e Parcerias já tem o texto lido na entrada (texto_path); sem ele, lê agora.
    if (d.texto_path) { const t = await lerTextoBruto(String(d.texto_path)).catch(() => null); if (t) return t; }
    if (d.storage_path && d.mime) return extrairTexto(await lerOriginal(d), String(d.mime));
    return null;
}

export async function apagarItem(db: Db, orgId: string, id: string) {
    await apagarTrechosDoDoc(db, id);
    await bucket().deleteFiles({ prefix: `laboratorio/${orgId}/acervo/${id}/` }).catch(() => undefined);
    await db.recursiveDelete(db.collection(COL_DOCS).doc(id));
}

/** Grava (ou refaz) um item da fonte no acervo e devolve se precisa de IA. */
async function gravarItem(db: Db, a: {
    id: string; orgId: string; regra: RegraFonte & { id: string }; titulo: string; texto: TextoEstruturado | null; data: string | null;
    fonte: Dados; arquivo: { nome: string; mime: string; tamanho: number; original_path: string | null; compactado: string | null; paginas?: number | null };
    existente: Dados | undefined;
}): Promise<void> {
    const ref = db.collection(COL_DOCS).doc(a.id);
    const plano = a.texto ? paraTexto(a.texto) : '';
    const campos = extrairCampos(plano, a.titulo);
    const path = `laboratorio/${a.orgId}/acervo/${a.id}/fonte/texto.json.gz`;
    if (a.texto) await guardarTexto(path, a.texto);
    if (a.existente?.vetores) await apagarTrechosDoDoc(db, a.id);
    const imagem = a.arquivo.mime.startsWith('image/');
    const comum = {
        organization_id: a.orgId, titulo: a.titulo.slice(0, 300), data_documento: a.data || campos.data || null, campos,
        arquivo: {
            id: 'fonte', nome: a.arquivo.nome.slice(0, 200), mime: a.arquivo.mime, tamanho: a.arquivo.tamanho, sha256: null,
            // Vínculo: o original continua no módulo; o caminho serve à leitura de imagem e ao "baixar original" (acesso conferido ao vivo).
            original_path: a.arquivo.original_path, compactado: a.arquivo.compactado, leitura_path: null, texto_path: a.texto ? path : null,
            paginas: a.texto?.paginas.length || a.arquivo.paginas || null, aviso: imagem && !plano ? 'Imagem sem texto: o texto vem do leitor de imagens da IA do acervo, quando configurado.' : null,
            por: `Fonte interna: ${a.regra.nome}`, em: new Date(),
        },
        sem_texto: !plano.trim(), inicio: plano.slice(0, 1500), caracteres: plano.length,
        termos: termosDoDoc({ titulo: a.titulo, nome: a.arquivo.nome }, plano),
        enviado_por: `Fonte interna: ${a.regra.nome}`, enviado_por_uid: 'fonte', atualizado_em: FieldValue.serverTimestamp(),
        fonte: { ...a.fonte, regra_id: a.regra.id, modulo: a.regra.modulo },
    };
    // 6.76: classificação por regra, sem IA, só onde não há a da IA nem a revisada.
    const porRegra = livreParaRegra(a.existente?.classificacao) ? await classificacaoPorRegra(db, a.orgId, { nome: `${a.titulo} ${a.arquivo.nome}`, texto: plano, tipo_documento: campos.tipo_documento }) : {};
    if (a.existente) await ref.update({ ...comum, ...porRegra, vetores: FieldValue.delete() });
    else {
        await ref.set({
            ...comum, ...porRegra, descricao: '', colecoes: [], etiquetas: [], acesso: { modo: 'fonte', uids: [] }, sem_ia: false, versao: 1,
            criado_em: FieldValue.serverTimestamp(), excluido: false,
        });
    }
}

/** Sincroniza uma regra até o prazo. Devolve se terminou. */
export async function sincronizarRegra(db: Db, regraId: string, ate: number): Promise<boolean> {
    const regraRef = db.collection(COL_FONTES).doc(regraId);
    const rs = await regraRef.get();
    if (!rs.exists) return true;
    const r = rs.data()!;
    const orgId = String(r.organization_id);
    const regra = { ...regraLimpa(r), id: regraId };
    const versao = Number(r.versao) || 1;
    const existentes = new Map((await db.collection(COL_DOCS).where('fonte.regra_id', '==', regraId).select('fonte', 'vetores', 'ia').get()).docs.map((x) => [x.id, x.data()]));
    const fim = async (situacao: Dados, terminou: boolean) => {
        await regraRef.update({ situacao: { ...situacao, sincronizado_em: new Date() }, proxima_em: new Date(Date.now() + (terminou ? INTERVALO_MS : 0)) });
        return terminou;
    };

    // Regra desligada ou excluída: o acervo perde tudo o que veio dela.
    const org = (await db.collection('organizations').doc(orgId).get()).data();
    const peFora = regra.modulo === 'pe' && (org?.secretariaConfig?.enabled !== true || peSuspensoPlataforma(org));
    if (!regra.ativa || r.excluida || peFora) {
        for (const id of existentes.keys()) {
            if (Date.now() >= ate) return fim({ registros: 0, documentos: existentes.size, erro: null }, false);
            await apagarItem(db, orgId, id);
            existentes.delete(id);
        }
        if (r.excluida) { await regraRef.delete(); return true; }
        return fim({ registros: 0, documentos: 0, erro: peFora ? 'O Processo Eletrônico não está ativo neste órgão.' : null }, true);
    }

    const quem: Quem = { uid: String(r.atualizado_por_uid || 'fonte'), nome: String(r.atualizado_por || 'Laboratório') };
    const [{ ia }, cfgV] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
    const querIA = !!modeloParaVetorizar(cfgV) || (regra.analisar && !!(ia.analise || ia.leitura));
    const nomes = new Map<string, string>();
    if (regra.modulo === 'pe') {
        const [tipos, unidades] = await Promise.all([
            db.collection('secTipos').where('organization_id', '==', orgId).select('nome').get(),
            db.collection('secUnidades').where('organization_id', '==', orgId).select('nome').get(),
        ]);
        [...tipos.docs, ...unidades.docs].forEach((x) => nomes.set(x.id, String(x.data().nome || '')));
    }

    const desejados = new Set<string>();
    const novos: string[] = [];
    let registros = 0;
    let terminou = true;
    let erro: string | null = null;
    const doRegistro = (regId: string) => [...existentes.entries()].filter(([, x]) => x.fonte?.registro_id === regId).map(([id]) => id);

    // Etapa 15: cota da plataforma de documentos por órgão.
    // ponytail: conferida por registro novo; um registro com muitos documentos pode passar um pouco do limite.
    const cota = await lerCota('lab_docs_por_orgao', db);
    const ocupados = (await db.collection(COL_DOCS).where('organization_id', '==', orgId).count().get()).data().count;
    for (const s of await registrosDoOrgao(db, orgId, regra.modulo)) {
        const d = s.data();
        if (!registroEntra(regra, fichaDe(regra.modulo, d, situacaoQuadro(regra.modulo, d)))) continue;
        registros++;
        const capaId = idFonte(regraId, s.id, null);
        if (!existentes.has(capaId) && ocupados + novos.length >= cota) {
            erro = `Limite da plataforma atingido: ${cota.toLocaleString('pt-BR')} documentos no acervo do órgão. Os registros que faltam não entraram.`;
            doRegistro(s.id).forEach((id) => desejados.add(id));
            continue;
        }
        desejados.add(capaId);
        // Os documentos de Consultas, Expedientes e Parcerias não mudam o `updated_at` do registro: o dia entra na
        // assinatura para conferi-los uma vez por dia (só leitura; nada se refaz se o documento não mudou).
        const regAss = assinatura(versao, ms(d.updated_at), d.documentos_resumo || null, d.aditivo_count || 0, d.status, d.sigilo, regra.modulo === 'pe' ? 0 : Math.floor(Date.now() / 86_400_000));
        const ja = existentes.get(capaId);
        if ((ja && ja.fonte?.reg_assinatura === regAss) || Date.now() >= ate) {
            doRegistro(s.id).forEach((id) => desejados.add(id));
            if (!ja || ja.fonte?.reg_assinatura !== regAss) terminou = false;
            continue;
        }
        const numero = numeroDe(regra.modulo, d);
        const rotulo = `${NOME_FONTE[regra.modulo]} ${numero}`;
        const vinculo = { registro_id: s.id, numero, rotulo, aditivo_id: null, documento_id: null };
        try {
            if (regra.documentos !== 'nenhum') {
                for (const doc of await documentosDe(s.ref, regra.modulo)) {
                    if (!documentoEntra(regra, doc.d)) continue;
                    const id = idFonte(regraId, s.id, doc.id, doc.aditivo);
                    desejados.add(id);
                    const ass = assinatura(versao, doc.d.sha256 || null, doc.d.editado_em || null, doc.d.situacao || doc.d.status, doc.d.versoes_qtd || 0, !!doc.d.desentranhado);
                    if (existentes.get(id)?.fonte?.assinatura === ass) continue;
                    const upload = doc.d.origem !== 'editor';
                    await gravarItem(db, {
                        id, orgId, regra, titulo: `${String(doc.d.titulo || doc.d.tipo || 'Documento')} (${rotulo})`, texto: await textoDoDocumento(doc.d),
                        data: (String(doc.d.juntado_em || doc.d.aprovado_em || doc.d.criado_em || '').slice(0, 10)) || null,
                        fonte: { ...vinculo, aditivo_id: doc.aditivo, documento_id: doc.id, assinatura: ass, tipo_documento: String(doc.d.tipo || doc.d.papel || '') },
                        arquivo: upload
                            ? { nome: String(doc.d.nome_arquivo || doc.d.titulo || 'documento'), mime: String(doc.d.mime || 'application/octet-stream'), tamanho: Number(doc.d.tamanho) || 0, original_path: doc.d.storage_path || null, compactado: doc.d.compactado || null, paginas: Number(doc.d.paginas) || null }
                            : { nome: `${String(doc.d.titulo || 'documento')}.txt`, mime: 'text/plain', tamanho: 0, original_path: null, compactado: null },
                        existente: existentes.get(id),
                    });
                    novos.push(id);
                }
            }
            const extras = regra.modulo === 'pe' ? { tipo: nomes.get(String(d.tipo_id || '')), unidade: nomes.get(String(d.unidade_atual || '')) } : {};
            const capa = capaDe(regra.modulo, s.id, d, extras);
            const capaAss = assinatura(versao, capa);
            if (ja?.fonte?.assinatura === capaAss) await db.collection(COL_DOCS).doc(capaId).update({ 'fonte.reg_assinatura': regAss });
            else {
                await gravarItem(db, {
                    id: capaId, orgId, regra, titulo: `${rotulo}${d.assunto || d.matter_object || d.object || d.subject ? `: ${String(d.assunto || d.matter_object || d.object || d.subject).slice(0, 200)}` : ''}`,
                    texto: textoEmBlocos(capa), data: fichaDe(regra.modulo, d).entrada || null,
                    fonte: { ...vinculo, assinatura: capaAss, reg_assinatura: regAss, tipo_documento: 'capa' },
                    arquivo: { nome: `${rotulo}.txt`, mime: 'text/plain', tamanho: capa.length, original_path: null, compactado: null },
                    existente: ja,
                });
                novos.push(capaId);
            }
        } catch (e) {
            // Um registro com problema não para a regra: os itens dele ficam como estavam e a próxima rodada tenta de novo.
            console.error('laboratorio: fonte interna', regraId, s.id, e);
            erro = `${rotulo}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
            doRegistro(s.id).forEach((id) => desejados.add(id));
        }
    }
    for (const id of existentes.keys()) if (!desejados.has(id)) await apagarItem(db, orgId, id);
    if (querIA) await enfileirarComTarefa(db, orgId, novos, quem, 'fonte', { soVetores: !regra.analisar, lote: true });
    return fim({ registros, documentos: desejados.size - registros, erro }, terminou);
}

/** Regras com sincronização vencida (rotina do acervo). */
export async function sincronizarFontes(db: Db, ate: number): Promise<void> {
    const vencidas = await db.collection(COL_FONTES).where('proxima_em', '<=', new Date()).select().limit(20).get();
    for (const x of vencidas.docs) {
        if (Date.now() >= ate) break;
        try { await sincronizarRegra(db, x.id, ate); } catch (e) { console.error('laboratorio: sincronizar fonte', x.id, e); }
    }
}

/**
 * Quem vê cada item de fonte interna AGORA, pelo módulo de origem: a regra
 * existe e está ligada; PE: o processo é do órgão, não foi excluído, a pessoa
 * vê os autos (admin, posse, lotação, sigilo) e o documento segue juntado;
 * Consultas, Expedientes e Parcerias: o registro (e o documento) ainda existe
 * no órgão. Sigilo restrito só aparece se a regra o incluiu (D4).
 */
export async function fontesVisiveis(db: Db, orgId: string, uid: string, vinculo: Dados, itens: Array<{ id: string; d: Dados }>): Promise<Set<string>> {
    const ok = new Set<string>();
    const deFonte = itens.filter((x) => x.d.fonte?.regra_id && x.d.organization_id === orgId);
    if (!deFonte.length) return ok;
    const getAll = async (refs: admin.firestore.DocumentReference[]) => {
        const out = new Map<string, Dados | undefined>();
        for (let i = 0; i < refs.length; i += 300) (await db.getAll(...refs.slice(i, i + 300))).forEach((s) => out.set(s.ref.path, s.exists ? s.data() : undefined));
        return out;
    };
    const unicos = (refs: admin.firestore.DocumentReference[]) => [...new Map(refs.map((r) => [r.path, r])).values()];
    const regras = await getAll(unicos(deFonte.map((x) => db.collection(COL_FONTES).doc(String(x.d.fonte.regra_id)))));
    const regraDe = (x: { d: Dados }) => {
        const r = regras.get(`${COL_FONTES}/${x.d.fonte.regra_id}`);
        return r && r.organization_id === orgId && r.ativa !== false && !r.excluida ? r : null;
    };
    const vivos = deFonte.filter((x) => regraDe(x));
    const refReg = (x: { d: Dados }) => db.collection(COLECAO_FONTE[x.d.fonte.modulo as ModuloFonte]).doc(String(x.d.fonte.registro_id));
    const refDoc = (x: { d: Dados }) => {
        const f = x.d.fonte;
        const base = f.aditivo_id ? refReg(x).collection('aditivos').doc(String(f.aditivo_id)) : refReg(x);
        return base.collection('documentos').doc(String(f.documento_id));
    };
    const regs = await getAll(unicos(vivos.filter((x) => COLECAO_FONTE[x.d.fonte.modulo as ModuloFonte]).map(refReg)));
    const docsLidos = await getAll(unicos(vivos.filter((x) => x.d.fonte.documento_id).map(refDoc)));

    let ctxPE: { uid: string; isAdmin: boolean; unidadeIds: string[] } | null = null;
    if (vivos.some((x) => x.d.fonte.modulo === 'pe')) {
        const org = (await db.collection('organizations').doc(orgId).get()).data();
        if (org?.secretariaConfig?.enabled === true && !peSuspensoPlataforma(org)) {
            const un = await db.collection('secUnidades').where('organization_id', '==', orgId).get();
            ctxPE = {
                uid, isAdmin: vinculo.role === 'creator' || vinculo.permissions?.configure_secretaria === true,
                unidadeIds: un.docs.filter((u) => u.data().ativa !== false && lotacoesDe(u.data()).some((l) => l.uid === uid)).map((u) => u.id),
            };
        }
    }
    for (const x of vivos) {
        const modulo = x.d.fonte.modulo as ModuloFonte;
        const reg = regs.get(refReg(x).path);
        if (!reg || reg.organization_id !== orgId) continue;
        if (restrito(modulo, reg) && regraDe(x)!.incluir_restrito !== true) continue;
        if (modulo === 'pe' && (!ctxPE || reg.status === 'excluido' || !podeVerPE(reg as never, ctxPE))) continue;
        if (x.d.fonte.documento_id) {
            const doc = docsLidos.get(refDoc(x).path);
            if (!doc || (modulo === 'pe' && (doc.status !== 'juntado' || doc.desentranhado))) continue;
        }
        ok.add(x.id);
    }
    return ok;
}

/** Prévia de uma regra: quantos registros e documentos entram e o custo estimado da IA. */
async function previa(db: Db, orgId: string, regra: RegraFonte) {
    const regs = await registrosDoOrgao(db, orgId, regra.modulo);
    let registros = 0; let restritosFora = 0;
    const entram: admin.firestore.QueryDocumentSnapshot[] = [];
    for (const s of regs) {
        const f = fichaDe(regra.modulo, s.data(), situacaoQuadro(regra.modulo, s.data()));
        if (registroEntra(regra, f)) { registros++; entram.push(s); } else if (f.restrito && !regra.incluir_restrito && registroEntra({ ...regra, incluir_restrito: true }, f)) restritosFora++;
    }
    // ponytail: os documentos são contados numa amostra de até 100 registros e projetados; o valor real fica em Uso.
    let documentos = 0;
    if (regra.documentos !== 'nenhum' && entram.length) {
        const amostra = entram.slice(0, 100);
        let n = 0;
        for (const s of amostra) n += (await documentosDe(s.ref, regra.modulo)).filter((x) => documentoEntra(regra, x.d)).length;
        documentos = Math.round((n / amostra.length) * entram.length);
    }
    const [{ ia }, cfgV, modelos, cot] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId), modelosDoOrgao(db, orgId), dolar(db)]);
    const preco = (e: { provedor: string; modelo: string } | null) => (e ? modelos.find((m) => m.provedor === e.provedor && m.id === e.modelo) || { entrada: 0, saida: 0 } : null);
    const vet = modeloParaVetorizar(cfgV);
    const chars = registros * CARACTERES_MEDIOS_CAPA + documentos * CARACTERES_MEDIOS_DOC;
    let custo = vet ? estimarVetoresBrl(chars * 1.15, preco(vet)?.entrada || 0, cot) : 0;
    if (regra.analisar && ia.analise) {
        custo += registros * estimarBrl({ caracteres: CARACTERES_MEDIOS_CAPA, paginasImagem: 0, analise: preco(ia.analise), leitura: null, pontos: ia.pontos, dolar: cot })
            + documentos * estimarBrl({ caracteres: CARACTERES_MEDIOS_DOC, paginasImagem: 0, analise: preco(ia.analise), leitura: null, pontos: ia.pontos, dolar: cot });
    }
    return {
        registros, documentos, restritos_fora: restritosFora, estimativa_brl: +custo.toFixed(2),
        vetores: !!vet, analise: regra.analisar && !!ia.analise, sem_preco: (!!vet && !preco(vet)?.entrada) || (regra.analisar && !!ia.analise && !preco(ia.analise)?.entrada),
    };
}

/** laboratorioFontes — regras das fontes internas (quem tem "Configurar o acervo"). */
export const laboratorioFontes = onCall<Dados>({ region: REGION, timeoutSeconds: 540, memory: '2GiB' }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const uid = request.auth.uid;
    const orgId = String(p.organizationId || '');
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!hasAnyOrgPermission(vinculo as never, PERMISSOES_ACERVO)) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o acervo" cuida das fontes internas.');
    const { motivo, org } = await bloqueioDoOrgao(db, orgId);
    if (motivo) throw new HttpsError('failed-precondition', motivo);
    if (!labDoOrgao(org).acervo.ativo) throw new HttpsError('failed-precondition', 'O Acervo está desligado neste órgão.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const auditar = (acao: string, detalhes: Dados) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp(),
    });
    const lerRegra = async () => {
        const id = String(p.id || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new HttpsError('invalid-argument', 'Regra inválida.');
        const s = await db.collection(COL_FONTES).doc(id).get();
        if (!s.exists || s.data()?.organization_id !== orgId || s.data()?.excluida) throw new HttpsError('not-found', 'Regra não encontrada.');
        return s;
    };
    try {
        if (p.action === 'estado') {
            const peAtivo = org?.secretariaConfig?.enabled === true && !peSuspensoPlataforma(org);
            const [regras, tipos, unidades] = await Promise.all([
                db.collection(COL_FONTES).where('organization_id', '==', orgId).get(),
                peAtivo ? db.collection('secTipos').where('organization_id', '==', orgId).select('nome', 'excluido').get() : null,
                peAtivo ? db.collection('secUnidades').where('organization_id', '==', orgId).select('nome', 'ativa', 'excluida').get() : null,
            ]);
            const data = (v: any) => v?.toDate?.()?.toISOString?.() || null;
            return {
                regras: regras.docs.filter((x) => !x.data().excluida).map((x) => {
                    const d = x.data();
                    return {
                        id: x.id, ...regraLimpa(d), atualizado_por: d.atualizado_por || null, atualizado_em: data(d.atualizado_em),
                        situacao: d.situacao ? { ...d.situacao, sincronizado_em: data(d.situacao.sincronizado_em) } : null, proxima_em: data(d.proxima_em),
                    };
                }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                opcoes: {
                    pe_ativo: peAtivo,
                    situacoes: Object.fromEntries(Object.entries(SITUACOES_FONTE).map(([m, l]) => [m, l.map((s) => ({ valor: s, nome: m === 'pe' ? NOME_SITUACAO_PE[s] : s }))])),
                    tipos_pe: (tipos?.docs || []).filter((x) => !x.data().excluido).map((x) => ({ valor: x.id, nome: String(x.data().nome || x.id) })),
                    unidades_pe: (unidades?.docs || []).filter((x) => x.data().ativa !== false && !x.data().excluida).map((x) => ({ valor: x.id, nome: String(x.data().nome || x.id) })),
                },
            };
        }
        if (p.action === 'previa') return previa(db, orgId, regraLimpa(p.regra));
        if (p.action === 'salvar') {
            const regra = regraLimpa(p.regra);
            if (regra.modulo === 'pe' && !(org?.secretariaConfig?.enabled === true)) throw new InvalidoFonte('O Processo Eletrônico não está ativo neste órgão.');
            const ref = p.id ? (await lerRegra()).ref : db.collection(COL_FONTES).doc();
            const antes = p.id ? (await ref.get()).data() : null;
            await ref.set({
                organization_id: orgId, ...regra, versao: (Number(antes?.versao) || 0) + 1, atualizado_por: nome, atualizado_por_uid: uid,
                atualizado_em: FieldValue.serverTimestamp(), proxima_em: new Date(), ...(antes ? {} : { criado_em: FieldValue.serverTimestamp() }),
            }, { merge: true });
            await auditar('LABORATORIO_FONTE_SALVA', { regra: ref.id, ...regra });
            return { success: true, id: ref.id };
        }
        if (p.action === 'excluir') {
            const s = await lerRegra();
            await s.ref.update({ excluida: true, ativa: false, proxima_em: new Date(), atualizado_por: nome, atualizado_por_uid: uid });
            await auditar('LABORATORIO_FONTE_EXCLUIDA', { regra: s.id, nome: s.data()?.nome });
            await sincronizarRegra(db, s.id, Date.now() + 3 * 60_000);
            return { success: true };
        }
        if (p.action === 'sincronizar') {
            const s = await lerRegra();
            const terminou = await sincronizarRegra(db, s.id, Date.now() + 7 * 60_000);
            return { success: true, terminou };
        }
    } catch (e) {
        if (e instanceof InvalidoFonte) throw new HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
