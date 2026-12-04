import * as admin from 'firebase-admin';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado } from '../shared/vinculo';
import { labDoOrgao } from '../shared/laboratorio';
import { lerCota } from '../shared/cotas';
import { categoria, mimeDoNome, paraTexto } from '../shared/labAcervo';
import { modeloParaVetorizar } from '../shared/labTrechos';
import {
    InvalidoPasta, LIMITES_PASTA, ORIGINAL_HORAS, ORIGINAL_MAX_BYTES, RegraPasta, caminhoCompleto, idPasta, regraPastaLimpa, relLimpo, subpastaDe, textoRecebido, tituloDoArquivo,
} from '../shared/labPastas';
import { COL_COLECOES, COL_DOCS, bucket, guardarTexto, lerIAdoAcervo, termosDoDoc } from './acervoDados';
import { gravarOriginal } from '../secretaria/arquivos';
import { apagarTrechosDoDoc, lerVetores } from './vetores';
import { bloqueioDoOrgao } from './motor';
import { enfileirar } from './analise';
import { apagarItem } from './fontes';
import { COL_DISP, motivoAgirParado } from './automacoes';

/**
 * Pastas da rede no acervo (docs/LABORATORIO.md, seção 6.46). A regra (labPastas)
 * diz qual computador pareado lê qual pasta. O Conector de PC desse computador
 * varre a pasta, extrai o texto ali mesmo e manda só texto e metadados
 * (laboratorioPC: acervo_*). O original nunca sobe ao SIGO.
 *
 * - Arquivo novo ou mudado: entra ou é refeito (texto, trechos, IA).
 * - Arquivo que saiu da pasta: vai para a lixeira do acervo (e volta se reaparecer).
 * - Regra desligada ou excluída: a rotina do acervo tira do acervo tudo o que veio dela.
 * - Acesso, etiquetas, IA ou coleções mudados: a rotina reaplica nos itens já no acervo.
 */

export const COL_PASTAS = 'labPastas';
type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

const iso = (v: any) => v?.toDate?.()?.toISOString?.() || (typeof v === 'number' ? new Date(v).toISOString() : null);
const avisar = (db: Db, dispId: string) => db.collection(COL_DISP).doc(dispId).update({ acervo_pedido_em: Date.now() }).catch(() => undefined);

/** Pastas que este computador deve ler agora. */
export async function pastasDoDispositivo(db: Db, dispId: string, orgId: string) {
    const s = await db.collection(COL_PASTAS).where('dispositivo_id', '==', dispId).get();
    return s.docs.filter((x) => x.data().organization_id === orgId && x.data().ativa && !x.data().excluida)
        .map((x) => ({ id: x.id, nome: String(x.data().nome), caminho: String(x.data().caminho), geracao: Number(x.data().geracao) || 0 }));
}

/** A regra, conferido que é deste computador e está ligada. */
async function regraDoDispositivo(db: Db, dispId: string, orgId: string, pastaId: unknown) {
    const id = /^[A-Za-z0-9_-]{1,64}$/.test(String(pastaId || '')) ? String(pastaId) : '-';
    const s = await db.collection(COL_PASTAS).doc(id).get();
    const r = s.data();
    if (!r || r.organization_id !== orgId || r.dispositivo_id !== dispId || !r.ativa || r.excluida) {
        throw new HttpsError('failed-precondition', 'Esta pasta não está mais configurada para este computador.');
    }
    return { id, r, ref: s.ref };
}

/** O que o acervo já tem da pasta (o conector refaz a lista local quando a perdeu). */
export async function conhecidos(db: Db, dispId: string, orgId: string, pastaId: unknown, apos: unknown) {
    const { id } = await regraDoDispositivo(db, dispId, orgId, pastaId);
    let q = db.collection(COL_DOCS).where('pasta.regra_id', '==', id).orderBy(FieldPath.documentId()).limit(1000);
    if (typeof apos === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(apos)) q = q.startAfter(apos);
    const s = await q.select('pasta.rel', 'pasta.assinatura', 'excluido').get();
    return {
        itens: s.docs.filter((x) => !x.data().excluido).map((x) => ({ rel: x.data().pasta?.rel, ass: x.data().pasta?.assinatura })),
        proximo: s.size === 1000 ? s.docs.at(-1)!.id : null,
    };
}

/** Coleção de uma subpasta: a do órgão com o mesmo nome, ou uma nova. */
async function colecaoDe(db: Db, orgId: string, regraNome: string, nome: string, cache: Map<string, string>) {
    if (cache.has(nome)) return cache.get(nome)!;
    const s = await db.collection(COL_COLECOES).where('organization_id', '==', orgId).where('nome', '==', nome).limit(1).get();
    const id = s.docs[0]?.id || (await db.collection(COL_COLECOES).add({
        organization_id: orgId, nome, descricao: `Subpasta de ${regraNome} (pasta da rede).`, atualizado_em: FieldValue.serverTimestamp(), atualizado_por: `Pasta: ${regraNome}`,
    })).id;
    cache.set(nome, id);
    return id;
}

/** Campos que vêm da regra (reaplicados quando ela muda). */
async function daRegra(db: Db, orgId: string, r: Dados, rel: string, cache: Map<string, string>) {
    const sub = r.colecoes_por_subpasta ? subpastaDe(rel) : null;
    return {
        colecoes: sub ? [await colecaoDe(db, orgId, String(r.nome), sub, cache)] : [],
        etiquetas: r.etiquetas || [], acesso: { modo: r.acesso === 'restrito' ? 'restrito' : 'orgao', uids: [] }, sem_ia: r.sem_ia === true,
    };
}

/** Recebe um lote de arquivos novos ou mudados (texto já extraído no computador). */
export async function receber(db: Db, disp: { id: string; nome: string }, orgId: string, pastaId: unknown, itensBrutos: unknown) {
    const { id: regraId, r, ref: regraRef } = await regraDoDispositivo(db, disp.id, orgId, pastaId);
    const itens = Array.isArray(itensBrutos) ? itensBrutos.slice(0, LIMITES_PASTA.itens_por_envio) : [];
    const cota = await lerCota('lab_docs_por_orgao', db);
    let ocupados = (await db.collection(COL_DOCS).where('organization_id', '==', orgId).count().get()).data().count;
    const [{ ia }, cfgV] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
    const querIA = !r.sem_ia && (!!modeloParaVetorizar(cfgV) || (r.analisar && !!(ia.analise || ia.leitura)));
    const cache = new Map<string, string>();
    const gravados: string[] = [];
    const recusados: Array<{ rel: string; erro: string }> = [];
    const novos: string[] = [];
    for (const it of itens as Dados[]) {
        const rel = relLimpo(it?.rel);
        if (!rel) { recusados.push({ rel: String(it?.rel ?? '').slice(0, 200), erro: 'Caminho ou tipo de arquivo não aceito pelo acervo.' }); continue; }
        const ass = String(it.ass ?? '').slice(0, 80);
        const id = idPasta(regraId, rel);
        const ref = db.collection(COL_DOCS).doc(id);
        const ex = (await ref.get()).data();
        if (ex && ex.pasta?.assinatura === ass && !ex.excluido) { gravados.push(rel); continue; }
        if (!ex && ocupados >= cota) { recusados.push({ rel, erro: `Limite da plataforma atingido: ${cota.toLocaleString('pt-BR')} documentos no acervo do órgão.` }); continue; }
        const mime = mimeDoNome(rel);
        const nome = rel.split('/').at(-1)!;
        const t = textoRecebido(it.texto);
        const plano = t ? paraTexto(t) : '';
        const path = `laboratorio/${orgId}/acervo/${id}/pasta/texto.json.gz`;
        if (t) await guardarTexto(path, t);
        if (ex?.vetores) await apagarTrechosDoDoc(db, id);
        // Arquivo mudou: a cópia temporária do original (6.47) ficou velha.
        if (ex?.arquivo?.original_path) await bucket().file(String(ex.arquivo.original_path)).delete().catch(() => undefined);
        const aviso = plano ? null
            : categoria(mime) === 'imagem' ? 'Imagem: entra só pelo nome (o texto de imagens fica para o leitor da IA, que precisa do original).'
                : mime === 'application/pdf' ? 'PDF sem texto (provavelmente digitalizado): entra só pelo nome.'
                    : String(it.aviso || 'O computador não conseguiu extrair o texto: entra só pelo nome.').slice(0, 300);
        const titulo = tituloDoArquivo(rel);
        const modificado = Number(it.modificado) || 0;
        const comum = {
            organization_id: orgId, titulo, data_documento: modificado ? new Date(modificado).toISOString().slice(0, 10) : null,
            arquivo: {
                id: 'pasta', nome: nome.slice(0, 200), mime, tamanho: Math.max(0, Number(it.tamanho) || 0), sha256: null,
                original_path: null, compactado: null, leitura_path: null, texto_path: t ? path : null, paginas: t?.paginas.length || null, aviso,
                por: `Pasta: ${r.nome}`, em: new Date(),
            },
            sem_texto: !plano.trim(), inicio: plano.slice(0, 1500), caracteres: plano.length,
            termos: termosDoDoc({ titulo, nome, etiquetas: r.etiquetas || [] }, plano),
            enviado_por: `Pasta: ${r.nome}`, enviado_por_uid: 'pasta', atualizado_em: FieldValue.serverTimestamp(),
            pasta: { regra_id: regraId, nome: r.nome, rel, caminho: caminhoCompleto(String(r.caminho), rel), assinatura: ass, dispositivo_id: disp.id, modificado_em: modificado || null },
            ...(await daRegra(db, orgId, r, rel, cache)),
            excluido: false,
        };
        if (ex) await ref.update({ ...comum, vetores: FieldValue.delete(), excluido_em: FieldValue.delete(), excluido_por: FieldValue.delete() });
        else {
            await ref.set({ ...comum, descricao: '', versao: 1, criado_em: FieldValue.serverTimestamp() });
            ocupados++;
        }
        gravados.push(rel);
        if (plano) novos.push(id);
    }
    if (querIA && novos.length) await enfileirar(db, novos, { uid: String(r.atualizado_por_uid || 'pasta'), nome: String(r.atualizado_por || 'Laboratório') }, { soVetores: !r.analisar, lote: true });
    if (gravados.length) await regraRef.update({ 'situacao.enviados': FieldValue.increment(gravados.length), 'situacao.ultimo_envio': FieldValue.serverTimestamp() });
    return { gravados, recusados };
}

/** Arquivos que saíram da pasta: vão para a lixeira do acervo. */
export async function removerDaPasta(db: Db, dispId: string, orgId: string, pastaId: unknown, rels: unknown) {
    const { id: regraId, r } = await regraDoDispositivo(db, dispId, orgId, pastaId);
    const lista = (Array.isArray(rels) ? rels.slice(0, LIMITES_PASTA.removidos_por_envio) : []).map(relLimpo).filter(Boolean);
    const refs = lista.map((rel) => db.collection(COL_DOCS).doc(idPasta(regraId, rel)));
    let removidos = 0;
    if (!refs.length) return { removidos };
    const lote = db.batch();
    for (const s of await db.getAll(...refs)) {
        const d = s.data();
        if (!d || d.organization_id !== orgId || d.excluido) continue;
        lote.update(s.ref, { excluido: true, excluido_em: FieldValue.serverTimestamp(), excluido_por: `Pasta ${r.nome}: o arquivo saiu da pasta` });
        removidos++;
    }
    await lote.commit();
    return { removidos };
}

/** Fim de uma varredura: o que a tela de configuração mostra e a trilha de auditoria. */
export async function fimVarredura(db: Db, disp: Dados & { id: string }, orgId: string, pastaId: unknown, p: Dados) {
    const { id, ref } = await regraDoDispositivo(db, disp.id, orgId, pastaId);
    const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
    const resumo = { arquivos: n(p.arquivos), enviados_varredura: n(p.enviados), removidos_varredura: n(p.removidos), sem_texto_varredura: n(p.sem_texto), erro: p.erro ? String(p.erro).slice(0, 500) : null };
    await ref.update({ 'situacao.arquivos': resumo.arquivos, 'situacao.erro': resumo.erro, 'situacao.varrida_em': FieldValue.serverTimestamp(), 'situacao.ultima': resumo });
    if (resumo.enviados_varredura || resumo.removidos_varredura || resumo.erro) {
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: disp.uid, user_name: `${disp.pessoa_nome} (Conector de PC «${disp.nome}»)`, action: 'LABORATORIO_PASTA_VARRIDA',
            details: { pasta: id, ...resumo }, timestamp: FieldValue.serverTimestamp(),
        });
    }
    return { success: true };
}

// ---------------------------------------------------------------- "Buscar o original" (6.47)
// Quem vê o item pede; o computador da pasta manda o arquivo na próxima busca (10 s); o SIGO guarda
// uma cópia por ORIGINAL_HORAS e a rotina apaga depois. Só com "Permitir buscar o original" na pasta.

const caminhoOriginal = (orgId: string, id: string) => `laboratorio/${orgId}/acervo/${id}/pasta/original`;

/** Pede o original de um item de pasta (o acesso ao item já foi conferido pelo acervo). */
export async function pedirOriginal(db: Db, orgId: string, id: string, d: Dados, quem: { uid: string; nome: string }) {
    const r = (await db.collection(COL_PASTAS).doc(String(d.pasta.regra_id)).get()).data();
    if (!r || r.organization_id !== orgId || !r.ativa || r.excluida) throw new InvalidoPasta('A pasta deste documento está desligada.');
    if (!r.permitir_original) throw new InvalidoPasta(`Esta pasta não permite buscar o original pelo SIGO. Abra pelo caminho: ${d.pasta.caminho}`);
    if ((Number(d.arquivo?.tamanho) || 0) > ORIGINAL_MAX_BYTES) throw new InvalidoPasta(`Arquivo com mais de ${ORIGINAL_MAX_BYTES / 1024 / 1024} MB: abra pelo caminho ${d.pasta.caminho}`);
    if (d.arquivo?.original_path && Number(d.pasta.original_expira_em) > Date.now()) return { pronto: true };
    const disp = (await db.collection(COL_DISP).doc(String(r.dispositivo_id)).get()).data();
    if (!disp?.ativo) throw new InvalidoPasta('O computador desta pasta foi revogado: peça a quem configura o Laboratório.');
    const dRef = db.collection(COL_DISP).doc(String(r.dispositivo_id));
    await dRef.collection('originais').doc(id).set({ doc_id: id, regra_id: d.pasta.regra_id, rel: d.pasta.rel, pedido_por: quem.nome, pedido_por_uid: quem.uid, em: Date.now() });
    await dRef.update({ original_pedido_em: Date.now() });
    await db.collection(COL_DOCS).doc(id).update({ 'pasta.original_pedido': { por: quem.nome, em: Date.now() }, 'pasta.original_erro': FieldValue.delete() });
    await db.collection('auditLogs').add({
        organization_id: orgId, user_id: quem.uid, user_name: quem.nome, action: 'LABORATORIO_PASTA_ORIGINAL_PEDIDO',
        details: { documento: id, pasta: d.pasta.regra_id, arquivo: d.pasta.rel }, timestamp: FieldValue.serverTimestamp(),
    });
    return { pedido: true, computador: String(disp.nome || 'computador'), ultimo_contato: iso(disp.ultimo_contato) };
}

/** Pedidos de original que este computador deve atender (com o caminho da pasta para ele achar o arquivo). */
export async function originaisPendentes(db: Db, dispId: string, orgId: string) {
    const pend = await db.collection(COL_DISP).doc(dispId).collection('originais').limit(10).get();
    const out: Array<{ id: string; pasta: string; caminho: string; rel: string }> = [];
    for (const s of pend.docs) {
        const r = (await db.collection(COL_PASTAS).doc(String(s.data().regra_id)).get()).data();
        if (!r || r.organization_id !== orgId || r.dispositivo_id !== dispId || !r.ativa || r.excluida || !r.permitir_original) { await s.ref.delete(); continue; }
        out.push({ id: s.id, pasta: String(s.data().regra_id), caminho: String(r.caminho), rel: String(s.data().rel) });
    }
    return { originais: out };
}

/** O computador mandou o original (base64) ou disse por que não conseguiu. */
export async function receberOriginal(db: Db, dispId: string, orgId: string, p: Dados) {
    const id = /^[A-Za-z0-9_-]{1,100}$/.test(String(p.id || '')) ? String(p.id) : '-';
    const pRef = db.collection(COL_DISP).doc(dispId).collection('originais').doc(id);
    const pedido = (await pRef.get()).data();
    if (!pedido) throw new HttpsError('failed-precondition', 'Não há pedido deste original para este computador.');
    await pRef.delete();
    const { r } = await regraDoDispositivo(db, dispId, orgId, pedido.regra_id);
    const ref = db.collection(COL_DOCS).doc(id);
    const d = (await ref.get()).data();
    if (!d || d.organization_id !== orgId || d.pasta?.regra_id !== pedido.regra_id || d.pasta?.rel !== pedido.rel) throw new HttpsError('not-found', 'Documento não encontrado.');
    const buf = typeof p.base64 === 'string' ? Buffer.from(p.base64, 'base64') : null;
    if (!r.permitir_original || !buf || p.erro || buf.length > ORIGINAL_MAX_BYTES) {
        const erro = !r.permitir_original ? 'A pasta deixou de permitir buscar o original.' : String(p.erro || 'O computador não mandou o arquivo.').slice(0, 300);
        await ref.update({ 'pasta.original_pedido': FieldValue.delete(), 'pasta.original_erro': buf && buf.length > ORIGINAL_MAX_BYTES ? 'Arquivo grande demais para buscar pelo SIGO.' : erro });
        return { success: false };
    }
    const g = await gravarOriginal(caminhoOriginal(orgId, id), buf, String(d.arquivo?.mime || 'application/octet-stream'));
    await ref.update({
        'arquivo.original_path': caminhoOriginal(orgId, id), 'arquivo.compactado': g.compactado || null,
        'pasta.original_expira_em': Date.now() + ORIGINAL_HORAS * 3600_000, 'pasta.original_pedido': FieldValue.delete(), 'pasta.original_erro': FieldValue.delete(),
    });
    return { success: true };
}

/** Originais vencidos saem do SIGO (o arquivo segue na pasta). */
async function apagarOriginaisVencidos(db: Db) {
    const s = await db.collection(COL_DOCS).where('pasta.original_expira_em', '<=', Date.now()).limit(100).get();
    for (const x of s.docs) {
        if (x.data().arquivo?.original_path) await bucket().file(String(x.data().arquivo.original_path)).delete().catch(() => undefined);
        await x.ref.update({ 'arquivo.original_path': null, 'arquivo.compactado': null, 'pasta.original_expira_em': FieldValue.delete() });
    }
}

/** Rotina do acervo: tira do acervo o que veio de regras desligadas/excluídas e reaplica regras mudadas. */
export async function manterPastas(db: Db, ate: number): Promise<void> {
    await apagarOriginaisVencidos(db).catch((e) => console.error('laboratorio: originais vencidos', e));
    const pend = await db.collection(COL_PASTAS).where('pendente', '==', true).limit(20).get();
    for (const s of pend.docs) {
        const r = s.data();
        try {
            if (r.limpar) {
                const itens = await db.collection(COL_DOCS).where('pasta.regra_id', '==', s.id).select().limit(200).get();
                for (const x of itens.docs) { if (Date.now() >= ate) return; await apagarItem(db, String(r.organization_id), x.id); }
                if (itens.size < 200) {
                    if (r.excluida) await s.ref.delete();
                    else await s.ref.update({ pendente: false, limpar: false, 'situacao.arquivos': 0 });
                }
                continue;
            }
            // Reaplicar: em páginas por id, com o cursor guardado na regra.
            let cursor: string | null = r.cursor || null;
            const cache = new Map<string, string>();
            while (Date.now() < ate) {
                let q = db.collection(COL_DOCS).where('pasta.regra_id', '==', s.id).orderBy(FieldPath.documentId()).limit(300);
                if (cursor) q = q.startAfter(cursor);
                const pg = await q.select('pasta.rel').get();
                const lote = db.batch();
                for (const x of pg.docs) lote.update(x.ref, await daRegra(db, String(r.organization_id), r, String(x.data().pasta?.rel || ''), cache));
                await lote.commit();
                cursor = pg.size === 300 ? pg.docs.at(-1)!.id : null;
                if (!cursor) break;
            }
            await s.ref.update(cursor ? { cursor } : { pendente: false, cursor: FieldValue.delete() });
        } catch (e) { console.error('laboratorio: manter pasta', s.id, e); }
        if (Date.now() >= ate) return;
    }
}

/** laboratorioPastas — regras das pastas da rede (quem tem "Configurar o Laboratório"). */
export const laboratorioPastas = onCall<Dados>({ region: REGION, timeoutSeconds: 60 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const uid = request.auth.uid;
    const orgId = String(p.organizationId || '');
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!hasOrgPermission(vinculo as never, 'configure_laboratorio')) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" cuida das pastas da rede.');
    const { motivo, org } = await bloqueioDoOrgao(db, orgId);
    if (motivo) throw new HttpsError('failed-precondition', motivo);
    if (!labDoOrgao(org).acervo.ativo) throw new HttpsError('failed-precondition', 'O Acervo está desligado neste órgão.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const auditar = (acao: string, detalhes: Dados) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp(),
    });
    const lerRegra = async () => {
        const id = String(p.id || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new HttpsError('invalid-argument', 'Pasta inválida.');
        const s = await db.collection(COL_PASTAS).doc(id).get();
        if (!s.exists || s.data()?.organization_id !== orgId || s.data()?.excluida) throw new HttpsError('not-found', 'Pasta não encontrada.');
        return s;
    };
    try {
        if (p.action === 'estado') {
            const [regras, disps, trava] = await Promise.all([
                db.collection(COL_PASTAS).where('organization_id', '==', orgId).get(),
                db.collection(COL_DISP).where('organization_id', '==', orgId).limit(500).get(),
                motivoAgirParado(db, orgId),
            ]);
            return {
                pc_ligado: trava.pc,
                dispositivos: disps.docs.filter((x) => x.data().ativo).map((x) => ({ id: x.id, nome: x.data().nome, pessoa: x.data().pessoa_nome, ultimo_contato: iso(x.data().ultimo_contato), versao: x.data().versao || '' }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                pastas: regras.docs.filter((x) => !x.data().excluida).map((x) => {
                    const d = x.data();
                    return {
                        id: x.id, ...regraPastaLimpa(d), atualizado_por: d.atualizado_por || null, atualizado_em: iso(d.atualizado_em), pendente: !!d.pendente,
                        situacao: d.situacao ? { arquivos: d.situacao.arquivos ?? null, enviados: d.situacao.enviados || 0, erro: d.situacao.erro || null, varrida_em: iso(d.situacao.varrida_em), ultimo_envio: iso(d.situacao.ultimo_envio), ultima: d.situacao.ultima || null } : null,
                    };
                }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            };
        }
        if (p.action === 'salvar') {
            const regra: RegraPasta = regraPastaLimpa(p.regra);
            const disp = (await db.collection(COL_DISP).doc(regra.dispositivo_id).get()).data();
            if (!disp || disp.organization_id !== orgId || !disp.ativo) throw new InvalidoPasta('Computador não encontrado ou revogado. Pareie-o em Laboratório › Automação › Meus computadores.');
            const antes = p.id ? (await lerRegra()).data()! : null;
            if (!antes && (await db.collection(COL_PASTAS).where('organization_id', '==', orgId).count().get()).data().count >= LIMITES_PASTA.regras) {
                throw new InvalidoPasta(`Até ${LIMITES_PASTA.regras} pastas por órgão.`);
            }
            if (antes && antes.caminho !== regra.caminho) throw new InvalidoPasta('O caminho de uma pasta não muda: crie outra pasta com o caminho novo e exclua esta.');
            const desligou = !!antes?.ativa && !regra.ativa;
            const mudouMeta = !!antes && regra.ativa && (['colecoes_por_subpasta', 'acesso', 'sem_ia', 'analisar'] as const).some((k) => antes[k] !== regra[k])
                || (!!antes && JSON.stringify(antes.etiquetas || []) !== JSON.stringify(regra.etiquetas));
            const ref = antes ? db.collection(COL_PASTAS).doc(String(p.id)) : db.collection(COL_PASTAS).doc();
            await ref.set({
                organization_id: orgId, ...regra, atualizado_por: nome, atualizado_por_uid: uid, atualizado_em: FieldValue.serverTimestamp(),
                ...(antes ? {} : { criado_em: FieldValue.serverTimestamp(), geracao: 1 }),
                ...(desligou ? { pendente: true, limpar: true, geracao: FieldValue.increment(1) } : {}),
                ...(regra.ativa ? { limpar: false, pendente: mudouMeta || (!!antes?.pendente && !antes?.limpar), cursor: FieldValue.delete() } : {}),
            }, { merge: true });
            await auditar('LABORATORIO_PASTA_SALVA', { pasta: ref.id, ...regra });
            if (regra.ativa) await avisar(db, regra.dispositivo_id);
            if (antes && antes.dispositivo_id !== regra.dispositivo_id) await avisar(db, String(antes.dispositivo_id));
            return { success: true, id: ref.id };
        }
        if (p.action === 'excluir') {
            const s = await lerRegra();
            await s.ref.update({ excluida: true, ativa: false, pendente: true, limpar: true, atualizado_por: nome, atualizado_por_uid: uid });
            await auditar('LABORATORIO_PASTA_EXCLUIDA', { pasta: s.id, nome: s.data()?.nome });
            return { success: true };
        }
        if (p.action === 'varrer') {
            const s = await lerRegra();
            if (!s.data()?.ativa) throw new InvalidoPasta('Ligue a pasta antes de pedir a varredura.');
            await avisar(db, String(s.data()?.dispositivo_id));
            return { success: true };
        }
    } catch (e) {
        if (e instanceof InvalidoPasta) throw new HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
