import * as admin from '../shared/admin';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado } from '../shared/vinculo';
import { labDoOrgao } from '../shared/laboratorio';
import { lerCota } from '../shared/cotas';
import { categoria, mimeDoNome, paraTexto } from '../shared/labAcervo';
import { extrairCampos } from '../shared/labCampos';
import { modeloParaVetorizar } from '../shared/labTrechos';
import {
    DESCARTE, ENTRADA, InvalidoPasta, LIMITES_PASTA, ORGANIZAR, ORIGINAL_HORAS, nomeDeEntrada, ORIGINAL_MAX_BYTES, RegraPasta, caminhoCompleto, destinoAceito, idPasta, origemLimpa, propostaOrganizada,
    emDescarte, extensao, regraPastaLimpa, regrasOrganizar, relLimpo, semRepetir, subpastaDe, textoRecebido, tituloDoArquivo,
} from '../shared/labPastas';
import { COL_COLECOES, COL_DOCS, bucket, guardarTexto, classificacaoPorRegra, lerIAdoAcervo, termosDoDoc } from './acervoDados';
import { livreParaRegra } from '../shared/labRegras';
import { gravarOriginal, lerOriginal } from '../secretaria/arquivos';
import { createHash } from 'crypto';
import { COL_TRECHOS, apagarTrechosDoDoc, lerVetores } from './vetores';
import { bloqueioDoOrgao } from './motor';
import { enfileirarComTarefa } from './analise';
import { apagarItem } from './fontes';
import { COL_DISP, motivoAgirParado } from './automacoes';
import { LIMITES_DRIVE } from '../shared/labDrive';

/** Cópia do item sem as marcas da lixeira (o set do item novo não aceita FieldValue.delete). */
const semExclusao = (d: Record<string, any>) => {
    const resto = { ...d };
    delete resto.excluido_em;
    delete resto.excluido_por;
    return resto;
};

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
        .map((x) => ({ id: x.id, nome: String(x.data().nome), caminho: String(x.data().caminho), geracao: Number(x.data().geracao) || 0, ocr: x.data().ocr_local === true }));
}

/** 6.77: com o OCR local ligado, imagem e PDF sem texto que o leitor do computador ainda não tentou voltam à fila do conector. */
const esperaOcr = (r: Dados, d: Dados) => r.ocr_local === true && d.sem_texto === true && !d.arquivo?.ocr && /^(image\/|application\/pdf$)/.test(String(d.arquivo?.mime || ''));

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
    const { id, r } = await regraDoDispositivo(db, dispId, orgId, pastaId);
    let q = db.collection(COL_DOCS).where('pasta.regra_id', '==', id).orderBy(FieldPath.documentId()).limit(1000);
    if (typeof apos === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(apos)) q = q.startAfter(apos);
    const s = await q.select('pasta.rel', 'pasta.assinatura', 'excluido', 'sem_texto', 'arquivo.mime', 'arquivo.ocr').get();
    return {
        // Assinatura vazia = o conector trata como arquivo mudado e manda de novo (agora com o OCR).
        itens: s.docs.filter((x) => !x.data().excluido).map((x) => ({ rel: x.data().pasta?.rel, ass: esperaOcr(r, x.data()) ? '' : x.data().pasta?.assinatura })),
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

/** O que um lote de gravações precisa: cota, IA, cache de coleções e o que foi gravado. */
async function contexto(db: Db, orgId: string, regraId: string, r: Dados, regraRef: admin.firestore.DocumentReference) {
    const cota = await lerCota('lab_docs_por_orgao', db);
    const ocupados = (await db.collection(COL_DOCS).where('organization_id', '==', orgId).count().get()).data().count;
    const [{ ia }, cfgV] = await Promise.all([lerIAdoAcervo(db, orgId), lerVetores(db, orgId)]);
    const querIA = !r.sem_ia && (!!modeloParaVetorizar(cfgV) || (r.analisar && !!(ia.analise || ia.leitura)));
    return {
        db, orgId, regraId, r, regraRef, cota, ocupados, querIA, cache: new Map<string, string>(),
        gravados: [] as string[], recusados: [] as Array<{ rel: string; erro: string }>, novos: [] as string[],
    };
}
type Ctx = Awaited<ReturnType<typeof contexto>>;

/** Fim do lote: fila da IA e contagem na regra. */
async function fecharLote(c: Ctx) {
    if (c.querIA) await enfileirarComTarefa(c.db, c.orgId, c.novos, { uid: String(c.r.atualizado_por_uid || 'pasta'), nome: String(c.r.atualizado_por || 'Laboratório') }, 'pasta', { soVetores: !c.r.analisar, lote: true });
    if (c.gravados.length) await c.regraRef.update({ 'situacao.enviados': FieldValue.increment(c.gravados.length), 'situacao.ultimo_envio': FieldValue.serverTimestamp() });
}

/** Recebe um lote de arquivos novos ou mudados (texto já extraído no computador). */
export async function receber(db: Db, disp: { id: string; nome: string }, orgId: string, pastaId: unknown, itensBrutos: unknown) {
    const { id: regraId, r, ref: regraRef } = await regraDoDispositivo(db, disp.id, orgId, pastaId);
    const itens = Array.isArray(itensBrutos) ? itensBrutos.slice(0, LIMITES_PASTA.itens_por_envio) : [];
    const c = await contexto(db, orgId, regraId, r, regraRef);
    for (const it of itens as Dados[]) await gravarUm(c, it, { dispositivo_id: disp.id });
    await fecharLote(c);
    return { gravados: c.gravados, recusados: c.recusados };
}

/** Um arquivo da pasta (rede ou Drive) no acervo: novo, mudado ou que voltou da lixeira. */
async function gravarUm(c: Ctx, it: Dados, extraPasta: Dados) {
    const { db, orgId, regraId, r } = c;
    {
        const rel = relLimpo(it?.rel);
        // 6.57: a subpasta de descartados não volta ao acervo (conector antigo ainda a lê).
        if (rel && emDescarte(rel)) { c.gravados.push(rel); return; }
        if (!rel) { c.recusados.push({ rel: String(it?.rel ?? '').slice(0, 200), erro: 'Caminho ou tipo de arquivo não aceito pelo acervo.' }); return; }
        const ass = String(it.ass ?? '').slice(0, 80);
        const id = idPasta(regraId, rel);
        const ref = db.collection(COL_DOCS).doc(id);
        const ex = (await ref.get()).data();
        // 6.77: o que o leitor do computador (OCR) leu ou tentou, conferido como dado de fora.
        const lido: { motor: string; em: Date; falhou?: boolean; paginas?: number } | null = it.ocr && typeof it.ocr === 'object' && ['tesseract', 'windows'].includes(it.ocr.motor) && r.ocr_local === true
            ? { motor: String(it.ocr.motor), ...(it.ocr.falhou === true ? { falhou: true } : { paginas: Math.max(1, Math.min(LIMITES_PASTA.paginas, Math.floor(Number(it.ocr.paginas)) || 1)) }), em: new Date() } : null;
        if (ex && ex.pasta?.assinatura === ass && !ex.excluido && !(lido && esperaOcr(r, ex))) { c.gravados.push(rel); return; }
        if (!ex && c.ocupados >= c.cota) { c.recusados.push({ rel, erro: `Limite da plataforma atingido: ${c.cota.toLocaleString('pt-BR')} documentos no acervo do órgão.` }); return; }
        const mime = mimeDoNome(rel);
        const nome = rel.split('/').at(-1)!;
        const t = textoRecebido(it.texto);
        const plano = t ? paraTexto(t) : '';
        const path = `laboratorio/${orgId}/acervo/${id}/pasta/texto.json.gz`;
        if (t) await guardarTexto(path, t);
        if (ex?.vetores) await apagarTrechosDoDoc(db, id);
        // Arquivo mudou: a cópia temporária do original (6.47) ficou velha.
        if (ex?.arquivo?.original_path) await bucket().file(String(ex.arquivo.original_path)).delete().catch(() => undefined);
        const porOcr = !!plano && !!lido && !lido.falhou;
        const aviso = plano ? (porOcr ? 'Texto lido por OCR no computador da pasta, sem IA: pode ter erros de leitura.' : null)
            : lido?.falhou ? String(it.aviso || 'O leitor de imagens do computador não conseguiu ler: entra só pelo nome.').slice(0, 300)
            : categoria(mime) === 'imagem' ? 'Imagem: entra só pelo nome (o texto de imagens fica para o leitor da IA, que precisa do original).'
                : mime === 'application/pdf' ? 'PDF sem texto (provavelmente digitalizado): entra só pelo nome.'
                    : String(it.aviso || 'O computador não conseguiu extrair o texto: entra só pelo nome.').slice(0, 300);
        const titulo = tituloDoArquivo(rel);
        const modificado = Number(it.modificado) || 0;
        const campos = extrairCampos(plano, titulo);
        const comum = {
            organization_id: orgId, titulo, campos, data_documento: campos.data || (modificado ? new Date(modificado).toISOString().slice(0, 10) : null),
            arquivo: {
                id: 'pasta', nome: nome.slice(0, 200), mime, tamanho: Math.max(0, Number(it.tamanho) || 0), sha256: null,
                original_path: null, compactado: null, leitura_path: null, texto_path: t ? path : null, paginas: t?.paginas.length || null, aviso, ocr: lido && (porOcr || lido.falhou) ? lido : null,
                por: `Pasta: ${r.nome}`, em: new Date(),
            },
            sem_texto: !plano.trim(), inicio: plano.slice(0, 1500), caracteres: plano.length,
            termos: termosDoDoc({ titulo, nome, etiquetas: r.etiquetas || [] }, plano),
            enviado_por: `Pasta: ${r.nome}`, enviado_por_uid: 'pasta', atualizado_em: FieldValue.serverTimestamp(),
            pasta: { regra_id: regraId, nome: r.nome, rel, caminho: caminhoCompleto(String(r.caminho), rel), assinatura: ass, dispositivo_id: null, modificado_em: modificado || null, ...extraPasta },
            ...(await daRegra(db, orgId, r, rel, c.cache)),
            excluido: false,
        };
        // 6.76: classificação por regra, sem IA, só onde não há a da IA nem a revisada.
        const porRegra = livreParaRegra(ex?.classificacao) ? await classificacaoPorRegra(db, orgId, { nome: `${titulo} ${nome}`, pasta: rel.split('/').slice(0, -1).join('/'), texto: plano, tipo_documento: campos.tipo_documento }) : {};
        if (ex) await ref.update({ ...comum, ...porRegra, vetores: FieldValue.delete(), excluido_em: FieldValue.delete(), excluido_por: FieldValue.delete() });
        else {
            await ref.set({ ...comum, ...porRegra, descricao: '', versao: 1, criado_em: FieldValue.serverTimestamp() });
            c.ocupados++;
        }
        c.gravados.push(rel);
        if (plano) c.novos.push(id);
    }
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
    const resumo = { arquivos: n(p.arquivos), enviados_varredura: n(p.enviados), removidos_varredura: n(p.removidos), sem_texto_varredura: n(p.sem_texto), ocr_varredura: n(p.ocr), ocr_sem_leitor: p.ocr_sem_leitor === true, erro: p.erro ? String(p.erro).slice(0, 500) : null };
    await ref.update({ 'situacao.arquivos': resumo.arquivos, 'situacao.erro': resumo.erro, 'situacao.varrida_em': FieldValue.serverTimestamp(), 'situacao.ultima': resumo });
    if (resumo.enviados_varredura || resumo.removidos_varredura || resumo.erro) {
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: disp.uid, user_name: `${disp.pessoa_nome} (Conector de PC «${disp.nome}»)`, action: 'LABORATORIO_PASTA_VARRIDA',
            details: { pasta: id, ...resumo }, timestamp: FieldValue.serverTimestamp(),
        });
    }
    return { success: true };
}

// ---------------------------------------------------------------- Google Drive (6.49)
// O servidor lê a pasta do Drive conectado do órgão: lista tudo, baixa e extrai só o que é novo ou mudou, manda para a
// lixeira o que saiu. Uma leitura por vez por pasta (varrendo_ate); o que não couber no tempo fica para a próxima rodada.

/** Lê uma pasta do Drive até `ate` (ms). */
export async function varrerDrive(db: Db, s: admin.firestore.DocumentSnapshot, ate: number) {
    const D = require('./drive') as typeof import('./drive');
    const { extrairTexto } = require('./extrair') as typeof import('./extrair');
    const r = s.data()!;
    const orgId = String(r.organization_id);
    const pegou = await db.runTransaction(async (tx) => {
        const x = (await tx.get(s.ref)).data();
        if (!x?.ativa || x.excluida || x.origem !== 'drive' || Number(x.varrendo_ate) > Date.now()) return false;
        tx.update(s.ref, { varrendo_ate: Date.now() + 10 * 60_000 });
        return true;
    });
    if (!pegou) return { ocupada: true };
    const resumo = { arquivos: 0, enviados_varredura: 0, removidos_varredura: 0, sem_texto_varredura: 0, erro: null as string | null };
    let incompleta = false;
    try {
        const lista = await D.listarPasta(db, orgId, String(r.drive_pasta_id));
        resumo.arquivos = lista.arquivos.length;
        const conhecidos = new Map<string, { ass: string; excluido: boolean }>();
        for (const x of (await db.collection(COL_DOCS).where('pasta.regra_id', '==', s.id).select('pasta.rel', 'pasta.assinatura', 'excluido').get()).docs) {
            conhecidos.set(String(x.data().pasta?.rel), { ass: String(x.data().pasta?.assinatura || ''), excluido: !!x.data().excluido });
        }
        const mudados = lista.arquivos.filter((a) => { const k = conhecidos.get(a.rel); return !k || k.ass !== a.ass || k.excluido; });
        const c = await contexto(db, orgId, s.id, r, s.ref);
        for (const a of mudados) {
            if (Date.now() >= ate) { incompleta = true; break; }
            let texto = null; let aviso: string | null = null;
            const exportado = a.mime.startsWith('application/vnd.google-apps.');
            if (!exportado && a.tamanho > LIMITES_DRIVE.max_bytes) aviso = `Arquivo com mais de ${LIMITES_DRIVE.max_bytes / 1024 / 1024} MB: entra só pelo nome.`;
            else {
                try { texto = await extrairTexto(await D.baixarDoDrive(db, orgId, a.id, a.mime), mimeDoNome(a.rel)); } catch (e) { aviso = `Não deu para ler o arquivo no Google Drive: ${(e as Error).message}`.slice(0, 300); }
            }
            if (!texto) resumo.sem_texto_varredura++;
            await gravarUm(c, { rel: a.rel, ass: a.ass, tamanho: a.tamanho, modificado: a.modificado, texto, aviso }, { caminho: a.link, drive_id: a.id, drive_mime: a.mime });
        }
        await fecharLote(c);
        resumo.enviados_varredura = c.gravados.length;
        // Saiu da pasta (só com a lista completa): lixeira do acervo.
        if (lista.completo) {
            const vistos = new Set(lista.arquivos.map((a) => a.rel));
            const sairam = [...conhecidos].filter(([rel, k]) => !k.excluido && !vistos.has(rel)).map(([rel]) => rel);
            for (let i = 0; i < sairam.length; i += 400) {
                const lote = db.batch();
                for (const rel of sairam.slice(i, i + 400)) {
                    lote.update(db.collection(COL_DOCS).doc(idPasta(s.id, rel)), { excluido: true, excluido_em: FieldValue.serverTimestamp(), excluido_por: `Pasta ${r.nome}: o arquivo saiu da pasta do Drive` });
                }
                await lote.commit();
            }
            resumo.removidos_varredura = sairam.length;
        } else resumo.erro = `A pasta tem mais de ${LIMITES_DRIVE.arquivos.toLocaleString('pt-BR')} arquivos: só os primeiros entram.`;
    } catch (e) {
        resumo.erro = String((e as Error).message || e).slice(0, 500);
        if (!(e instanceof D.ErroDrive)) console.error('laboratorio: drive', s.id, e);
    }
    await s.ref.update({
        varrendo_ate: FieldValue.delete(), 'situacao.arquivos': resumo.arquivos, 'situacao.erro': resumo.erro, 'situacao.varrida_em': FieldValue.serverTimestamp(), 'situacao.ultima': resumo,
        ...(incompleta ? { drive_pedido_em: Date.now() } : {}),
    });
    if (resumo.enviados_varredura || resumo.removidos_varredura || resumo.erro) {
        const con = (await db.collection('labChaves').doc(`${orgId}__google_drive`).get()).data();
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: con?.por_uid || 'drive', user_name: `${con?.por || 'Laboratório'} (Google Drive${con?.email ? ` ${con.email}` : ''})`, action: 'LABORATORIO_PASTA_VARRIDA',
            details: { pasta: s.id, origem: 'drive', ...resumo, incompleta }, timestamp: FieldValue.serverTimestamp(),
        });
    }
    return { ...resumo, incompleta };
}

/** Rotina: lê as pastas do Drive vencidas (a cada LIMITES_DRIVE.intervalo_min) ou pedidas. */
export async function manterDrive(db: Db, ate: number) {
    const s = await db.collection(COL_PASTAS).where('origem', '==', 'drive').get();
    for (const x of s.docs) {
        const r = x.data();
        if (!r.ativa || r.excluida || r.limpar) continue;
        const varrida = r.situacao?.varrida_em?.toMillis?.() || 0;
        if (Date.now() - varrida < LIMITES_DRIVE.intervalo_min * 60_000 && !(Number(r.drive_pedido_em) > varrida)) continue;
        if (Date.now() >= ate) return;
        await varrerDrive(db, x, ate).catch((e) => console.error('laboratorio: drive', x.id, e));
    }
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

// ---------------------------------------------------------------- "Entrada SIGO" (6.50)
// Quem envia ao acervo escolhe uma pasta da rede que recebe envios: o arquivo fica no SIGO só até o computador da pasta
// gravá-lo na subpasta Entrada SIGO (e no máximo ENTRADA.dias). Depois ele entra no acervo pela leitura normal da pasta.

export const COL_ENTRADAS = 'labPastaEntradas';
const caminhoEntrada = (orgId: string, id: string) => `laboratorio/${orgId}/entradas/${id}`;
const regraRecebe = (r: Dados | undefined, orgId: string) => !!r && r.organization_id === orgId && r.ativa && !r.excluida && (r.origem || 'rede') === 'rede' && r.receber_envios === true;

/** Pastas que aceitam envios pelo acervo (para a escolha de destino na tela de envio). */
export async function destinosEntrada(db: Db, orgId: string) {
    const s = await db.collection(COL_PASTAS).where('organization_id', '==', orgId).get();
    return s.docs.filter((x) => regraRecebe(x.data(), orgId)).map((x) => ({ id: x.id, nome: String(x.data().nome) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Guarda os arquivos até o computador da pasta gravá-los (o envio e a cota já foram conferidos pelo acervo). */
export async function guardarEntradas(db: Db, orgId: string, regraId: unknown, arquivos: Array<{ nome: string; mime: string; buf: Buffer }>, quem: { uid: string; nome: string }) {
    const id = /^[A-Za-z0-9_-]{1,64}$/.test(String(regraId || '')) ? String(regraId) : '-';
    const r = (await db.collection(COL_PASTAS).doc(id).get()).data();
    if (!regraRecebe(r, orgId)) throw new InvalidoPasta('Esta pasta não recebe envios pelo SIGO.');
    const disp = (await db.collection(COL_DISP).doc(String(r!.dispositivo_id)).get()).data();
    if (!disp?.ativo) throw new InvalidoPasta('O computador desta pasta foi revogado: peça a quem configura o Laboratório.');
    const entradas: Array<{ nome: string }> = [];
    const recusados: Array<{ nome: string; motivo: string }> = [];
    for (const a of arquivos) {
        const nome = nomeDeEntrada(a.nome);
        if (!nome) { recusados.push({ nome: a.nome, motivo: 'nome ou tipo não aceito' }); continue; }
        const ref = db.collection(COL_ENTRADAS).doc();
        const g = await gravarOriginal(caminhoEntrada(orgId, ref.id), a.buf, a.mime);
        await ref.set({
            organization_id: orgId, regra_id: id, dispositivo_id: String(r!.dispositivo_id), nome, mime: a.mime, tamanho: a.buf.length,
            sha256: createHash('sha256').update(a.buf).digest('hex'), compactado: g.compactado || null, por: quem.nome, por_uid: quem.uid, em: Date.now(),
        });
        entradas.push({ nome });
    }
    if (entradas.length) {
        await avisar(db, String(r!.dispositivo_id));
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: quem.uid, user_name: quem.nome, action: 'LABORATORIO_PASTA_ENTRADA_ENVIADA',
            details: { pasta: id, arquivos: entradas.map((x) => x.nome) }, timestamp: FieldValue.serverTimestamp(),
        });
    }
    return { pasta: String(r!.nome), computador: String(disp.nome || 'computador'), entradas, recusados };
}

async function apagarEntrada(db: Db, s: admin.firestore.DocumentSnapshot, erro: string | null, rel?: string) {
    const e = s.data()!;
    await bucket().file(caminhoEntrada(String(e.organization_id), s.id)).delete().catch(() => undefined);
    await s.ref.delete();
    await db.collection(COL_PASTAS).doc(String(e.regra_id)).update({ ultima_entrada: { nome: e.nome, rel: rel || null, erro, por: e.por, em: Date.now() } }).catch(() => undefined);
    await db.collection('auditLogs').add({
        organization_id: e.organization_id, user_id: e.por_uid, user_name: e.por, action: erro ? 'LABORATORIO_PASTA_ENTRADA_FALHOU' : 'LABORATORIO_PASTA_ENTRADA_GRAVADA',
        details: { pasta: e.regra_id, arquivo: e.nome, rel: rel || null, erro }, timestamp: FieldValue.serverTimestamp(),
    });
}

/** Arquivos que este computador deve gravar (com o caminho da pasta e em quantas partes baixar). */
export async function entradasPendentes(db: Db, dispId: string, orgId: string) {
    // Na ordem do envio: com dois arquivos de mesmo nome, o primeiro enviado fica com o nome e o segundo ganha " (2)".
    // ponytail: ordena em memória os 50 primeiros (sem índice composto); com mais de 50 pendentes, a ordem é aproximada.
    const s = await db.collection(COL_ENTRADAS).where('dispositivo_id', '==', dispId).limit(50).get();
    const docs = s.docs.sort((a, b) => (Number(a.data().em) || 0) - (Number(b.data().em) || 0)).slice(0, 10);
    const out: Array<Dados> = [];
    for (const x of docs) {
        const e = x.data();
        const r = (await db.collection(COL_PASTAS).doc(String(e.regra_id)).get()).data();
        if (e.organization_id !== orgId || !regraRecebe(r, orgId) || r!.dispositivo_id !== dispId) { await apagarEntrada(db, x, 'A pasta deixou de receber envios ou mudou de computador.'); continue; }
        out.push({ id: x.id, pasta: String(e.regra_id), caminho: String(r!.caminho), subpasta: ENTRADA.subpasta, nome: e.nome, tamanho: e.tamanho, sha256: e.sha256, partes: Math.max(1, Math.ceil(e.tamanho / ENTRADA.parte_bytes)) });
    }
    return { entradas: out };
}

async function entradaDoDispositivo(db: Db, dispId: string, orgId: string, id: unknown) {
    const s = await db.collection(COL_ENTRADAS).doc(/^[A-Za-z0-9_-]{1,64}$/.test(String(id || '')) ? String(id) : '-').get();
    if (!s.exists || s.data()!.dispositivo_id !== dispId || s.data()!.organization_id !== orgId) throw new HttpsError('not-found', 'Este arquivo não é para este computador.');
    return s;
}

/** Uma parte do arquivo (base64), para o computador montar e gravar. */
export async function parteEntrada(db: Db, dispId: string, orgId: string, p: Dados) {
    const s = await entradaDoDispositivo(db, dispId, orgId, p.id);
    const e = s.data()!;
    const buf = await lerOriginal({ storage_path: caminhoEntrada(orgId, s.id), compactado: e.compactado || undefined });
    const i = Math.max(0, Math.floor(Number(p.parte) || 0));
    return { base64: buf.subarray(i * ENTRADA.parte_bytes, (i + 1) * ENTRADA.parte_bytes).toString('base64') };
}

/** O computador gravou (rel dentro da pasta) ou disse por que não conseguiu: a cópia no SIGO é apagada nos dois casos. */
export async function fimEntrada(db: Db, dispId: string, orgId: string, p: Dados) {
    const s = await entradaDoDispositivo(db, dispId, orgId, p.id);
    const rel = p.erro ? '' : relLimpo(p.rel);
    await apagarEntrada(db, s, rel ? null : String(p.erro || 'O computador não informou onde gravou.').slice(0, 300), rel || undefined);
    if (rel) await avisar(db, dispId);
    return { success: true };
}

/** Envios que nenhum computador gravou em ENTRADA.dias saem do SIGO. */
async function apagarEntradasVencidas(db: Db) {
    const s = await db.collection(COL_ENTRADAS).where('em', '<=', Date.now() - ENTRADA.dias * 86_400_000).limit(100).get();
    for (const x of s.docs) await apagarEntrada(db, x, `O computador da pasta não gravou o arquivo em ${ENTRADA.dias} dias.`);
}

// ---------------------------------------------------------------- Organizar com IA (6.55)
// A análise do acervo (classificação e ementa) propõe nome e subpasta de cada arquivo; quem cura revisa; o computador
// da pasta MOVE o arquivo (nunca sobrescreve nem apaga) e o SIGO leva o item, a análise e os trechos para o caminho novo.

export const COL_MOV = 'labPastaMovimentos';

/** Proposta para os arquivos da pasta (ou de uma subpasta dela). Nada muda até aplicar. */
export async function proporOrganizacao(db: Db, regraId: string, origemBruta: unknown, r: Dados = {}, regrasTela?: unknown) {
    const origem = origemLimpa(origemBruta);
    const pendentes = new Set((await db.collection(COL_MOV).where('regra_id', '==', regraId).where('situacao', '==', 'pendente').select('doc_id').get()).docs.map((x) => String(x.data().doc_id)));
    const itens: Dados[] = [];
    // 6.58: extensão e tamanho valem já na leitura (antes do corte de 2.000), porque não dependem da análise; as
    // extensões da origem toda voltam contadas, para a tela poder trocar o filtro.
    const regras = regrasOrganizar(regrasTela && typeof regrasTela === 'object' ? regrasTela : r.organizar);
    const { extensoes: exts, min_kb: minKb, max_kb: maxKb } = regras.filtros;
    const extsOrigem = new Map<string, number>();
    const passa = (de: string, tamanho: number) => (!exts.length || exts.includes(extensao(de)))
        && (minKb === null || tamanho >= minKb * 1024) && (maxKb === null || tamanho <= maxKb * 1024);
    // 6.57: provável duplicado = mesmo texto (tamanho do texto + começo) ou, sem texto, mesmo nome e tamanho; vale a
    // pasta toda, então o arquivo novo que repete um já organizado fora da origem é o duplicado, não o antigo.
    const primeiro = new Map<string, { rel: string; fora: boolean }>();
    const chaves = new Map<string, string>();
    // 6.82: a subpasta vale sem diferenciar maiúsculas (como no Windows) e, se não achar nada, a resposta diz o que há
    // na pasta (subpastas com arquivos), para a tela explicar em vez de só dizer "nenhum arquivo".
    const prefixo = origem ? `${origem.toLowerCase()}/` : '';
    const subpastas = new Map<string, number>();
    let naRaiz = 0; let filtrados = 0;
    let cursor: string | null = null; let lidos = 0;
    for (let vistos = 0; vistos < ORGANIZAR.max_itens * 10;) {
        let q = db.collection(COL_DOCS).where('pasta.regra_id', '==', regraId).orderBy(FieldPath.documentId()).limit(500);
        if (cursor) q = q.startAfter(cursor);
        const pg = await q.select('pasta.rel', 'pasta.modificado_em', 'classificacao', 'ementa', 'excluido', 'arquivo.tamanho', 'sem_texto', 'caracteres', 'inicio', 'data_documento', 'ia.situacao', 'campos').get();
        vistos += pg.size;
        for (const x of pg.docs) {
            const d = x.data();
            const de = String(d.pasta?.rel || '');
            if (d.excluido || !de || emDescarte(de)) continue;
            const nome = de.split('/').at(-1)!.toLowerCase();
            const chave = d.caracteres > 0 ? `t:${d.caracteres}:${createHash('sha1').update(String(d.inicio || '')).digest('hex')}` : `n:${nome}:${Number(d.arquivo?.tamanho) || 0}`;
            const fora = !!prefixo && !de.toLowerCase().startsWith(prefixo);
            if (de.includes('/')) subpastas.set(de.split('/')[0], (subpastas.get(de.split('/')[0]) || 0) + 1); else naRaiz++;
            const ja = primeiro.get(chave);
            if (!ja || (fora && !ja.fora) || (fora === ja.fora && de.localeCompare(ja.rel) < 0)) primeiro.set(chave, { rel: de, fora });
            if (fora) continue;
            extsOrigem.set(extensao(de) || '(sem)', (extsOrigem.get(extensao(de) || '(sem)') || 0) + 1);
            if (!passa(de, Number(d.arquivo?.tamanho) || 0)) { filtrados++; continue; }
            if (lidos >= ORGANIZAR.max_itens) continue;
            lidos++;
            chaves.set(x.id, chave);
            // 6.76: sem análise da IA, o que a regra achou (classificação por regra, tipo, número e data do cabeçalho) vira
            // uma proposta à parte (`para_regra`), que só vale se quem revisa marcar "usar a proposta por regra".
            const c = d.classificacao || {};
            const soRegra = !d.ementa && c.por_regra === true;
            const para = propostaOrganizada(de, soRegra ? null : d.classificacao, d.ementa);
            const situacao = pendentes.has(x.id) ? 'movendo' : !para ? 'sem_analise' : para === de ? 'igual' : 'pronto';
            const paraRegra = situacao === 'sem_analise' ? propostaOrganizada(de, d.classificacao, d.campos?.tipo_documento ? d.campos : null) : '';
            itens.push({
                doc_id: x.id, de, para: situacao === 'pronto' ? para : '', para_regra: paraRegra && paraRegra !== de ? paraRegra : '', situacao,
                tipo: c.tipo || d.ementa?.tipo_documento || d.campos?.tipo_documento || null, area: c.area || null, tema: c.assunto || null,
                assunto: String(d.ementa?.assunto || '').slice(0, 200),
                data: /^\d{4}-\d{2}-\d{2}$/.test(String(d.ementa?.data || '')) ? String(d.ementa.data) : d.data_documento || null,
                tamanho: Number(d.arquivo?.tamanho) || 0, sem_texto: !!d.sem_texto, ia: d.ia?.situacao || null,
            });
        }
        cursor = pg.size === 500 ? pg.docs.at(-1)!.id : null;
        if (!cursor) break;
    }
    for (const it of itens) {
        const p = primeiro.get(chaves.get(it.doc_id)!);
        it.duplicado_de = p && p.rel !== it.de ? p.rel : null;
    }
    const prontos = itens.filter((x) => x.situacao === 'pronto' || x.para_regra);
    semRepetir(prontos.map((x) => x.para || x.para_regra)).forEach((p, i) => { prontos[i][prontos[i].para ? 'para' : 'para_regra'] = p; });
    itens.sort((a, b) => a.de.localeCompare(b.de, 'pt-BR'));
    const conta = (s: string) => itens.filter((x) => x.situacao === s).length;
    return {
        origem, itens, limitado: lidos >= ORGANIZAR.max_itens, descarte: DESCARTE, regras,
        extensoes_origem: [...extsOrigem].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([valor, n]) => ({ valor, n })),
        resumo: { pronto: conta('pronto'), sem_analise: conta('sem_analise'), igual: conta('igual'), movendo: conta('movendo') },
        // Só quando a lista veio vazia: por que (filtro escondeu tudo, ou a subpasta não tem arquivo) e onde há arquivo.
        ...(itens.length ? {} : {
            vazio: {
                filtrados, na_raiz: naRaiz,
                subpastas: [...subpastas].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).slice(0, 12).map(([nome, n]) => ({ nome, n })),
            },
        }),
    };
}

/** Agenda os movimentos revisados para o computador da pasta. */
export async function aplicarOrganizacao(db: Db, regraId: string, r: Dados, itensBrutos: unknown, quem: { uid: string; nome: string }, desfaz?: string) {
    const disp = (await db.collection(COL_DISP).doc(String(r.dispositivo_id)).get()).data();
    if (!disp?.ativo) throw new InvalidoPasta('O computador desta pasta foi revogado: escolha outro na pasta.');
    const lista = (Array.isArray(itensBrutos) ? itensBrutos : []).slice(0, ORGANIZAR.max_aplicar)
        .filter((x: any) => /^[A-Za-z0-9_-]{1,100}$/.test(String(x?.doc_id || '')));
    if (!lista.length) throw new InvalidoPasta('Marque ao menos um arquivo para organizar ou descartar.');
    const pendentes = new Set((await db.collection(COL_MOV).where('regra_id', '==', regraId).where('situacao', '==', 'pendente').select('doc_id').get()).docs.map((x) => String(x.data().doc_id)));
    const docs = await db.getAll(...lista.map((x: any) => db.collection(COL_DOCS).doc(String(x.doc_id))));
    const lote = db.collection(COL_MOV).doc().id;
    const recusados: Array<{ doc_id: string; motivo: string }> = [];
    const usados = new Set<string>();
    const batch = db.batch();
    let agendados = 0;
    docs.forEach((s, i) => {
        const d = s.data();
        const de = String(d?.pasta?.rel || '');
        // 6.57: descartar = mover para a subpasta de descartados (o servidor monta o destino); desfazer traz de volta.
        const descartar = (lista[i] as any).acao === 'descartar';
        const para = descartar ? (emDescarte(de) ? '' : relLimpo(`${DESCARTE}/${de}`)) : destinoAceito(de, (lista[i] as any).para);
        const volta = !!desfaz && emDescarte(de);
        const motivo = !d || d.pasta?.regra_id !== regraId || (d.excluido && !volta) ? 'o arquivo não está mais nesta pasta'
            : !descartar && emDescarte(para) && !volta ? 'para descartar, escolha a ação Descartar'
            : pendentes.has(s.id) ? 'já há um movimento pendente para ele'
                : !para ? 'destino inválido (use Pasta/nome com a mesma extensão)'
                    : para === de ? 'o destino é o lugar atual' : usados.has(para.toLowerCase()) ? 'destino repetido nesta lista' : '';
        if (motivo) { recusados.push({ doc_id: s.id, motivo }); return; }
        usados.add(para.toLowerCase());
        batch.set(db.collection(COL_MOV).doc(), {
            organization_id: r.organization_id, regra_id: regraId, dispositivo_id: String(r.dispositivo_id), doc_id: s.id, de, para, lote,
            situacao: 'pendente', por: quem.nome, por_uid: quem.uid, em: Date.now(), ...(desfaz ? { desfaz } : {}), ...(descartar ? { descarte: true } : {}),
        });
        agendados++;
    });
    if (agendados) {
        await batch.commit();
        await avisar(db, String(r.dispositivo_id));
    }
    return { lote, agendados, recusados };
}

/** Pedidos de organização da pasta (mais recentes primeiro), com quantos foram, faltam e falharam. */
export async function lotesOrganizacao(db: Db, regraId: string) {
    const s = await db.collection(COL_MOV).where('regra_id', '==', regraId).limit(5000).get();
    const lotes = new Map<string, Dados>();
    for (const x of s.docs) {
        const m = x.data();
        const l = lotes.get(m.lote) || { lote: m.lote, por: m.por, em: m.em, desfaz: m.desfaz || null, total: 0, feitos: 0, pendentes: 0, erros: 0, desfeitos: 0, falhas: [] as Array<{ de: string; erro: string }> };
        l.total++;
        if (m.situacao === 'feito') l.feitos++;
        if (m.situacao === 'pendente') l.pendentes++;
        if (m.situacao === 'erro') { l.erros++; if (l.falhas.length < 5) l.falhas.push({ de: m.de, erro: m.erro }); }
        if (m.desfeito) l.desfeitos++;
        l.em = Math.min(Number(l.em) || Infinity, Number(m.em) || Infinity);
        lotes.set(m.lote, l);
    }
    return [...lotes.values()].sort((a, b) => b.em - a.em).slice(0, 20).map((l) => ({ ...l, em: iso(l.em) }));
}

/** Desfazer um pedido: o que foi movido volta ao lugar de antes (o computador também não sobrescreve na volta). */
export async function desfazerOrganizacao(db: Db, regraId: string, r: Dados, lote: unknown, quem: { uid: string; nome: string }) {
    const id = /^[A-Za-z0-9_-]{1,64}$/.test(String(lote || '')) ? String(lote) : '-';
    const s = await db.collection(COL_MOV).where('regra_id', '==', regraId).where('lote', '==', id).get();
    const feitos = s.docs.filter((x) => x.data().situacao === 'feito' && !x.data().desfeito && x.data().novo_doc_id);
    if (!feitos.length) throw new InvalidoPasta('Nada deste pedido para desfazer (ainda pendente, com erro ou já desfeito).');
    const r2 = await aplicarOrganizacao(db, regraId, r, feitos.map((x) => ({ doc_id: x.data().novo_doc_id, para: x.data().de })), quem, id);
    const batch = db.batch();
    feitos.forEach((x) => batch.update(x.ref, { desfeito: true }));
    await batch.commit();
    return r2;
}

/** Movimentos que este computador deve fazer agora. */
export async function movimentosPendentes(db: Db, dispId: string, orgId: string) {
    const s = await db.collection(COL_MOV).where('dispositivo_id', '==', dispId).where('situacao', '==', 'pendente').limit(200).get();
    const regras = new Map<string, Dados | undefined>();
    const out: Dados[] = [];
    for (const x of s.docs.sort((a, b) => (Number(a.data().em) || 0) - (Number(b.data().em) || 0))) {
        const m = x.data();
        if (!regras.has(m.regra_id)) regras.set(m.regra_id, (await db.collection(COL_PASTAS).doc(String(m.regra_id)).get()).data());
        const r = regras.get(m.regra_id);
        if (m.organization_id !== orgId || !r || r.organization_id !== orgId || r.dispositivo_id !== dispId || !r.ativa || r.excluida) {
            await x.ref.update({ situacao: 'erro', erro: 'A pasta foi desligada ou mudou de computador.' });
            continue;
        }
        out.push({ id: x.id, pasta: m.regra_id, caminho: String(r.caminho), de: m.de, para: m.para });
    }
    return { movimentos: out };
}

/** O computador moveu (rel final, que pode ter " (2)") ou disse por que não: o item do acervo vai junto, com análise e trechos. */
export async function fimMovimento(db: Db, dispId: string, orgId: string, p: Dados) {
    const s = await db.collection(COL_MOV).doc(/^[A-Za-z0-9_-]{1,64}$/.test(String(p.id || '')) ? String(p.id) : '-').get();
    const m = s.data();
    if (!m || m.dispositivo_id !== dispId || m.organization_id !== orgId) throw new HttpsError('not-found', 'Este movimento não é para este computador.');
    if (m.situacao !== 'pendente') return { success: true };
    const rel = p.erro ? '' : relLimpo(p.rel);
    if (!rel) {
        await s.ref.update({ situacao: 'erro', erro: String(p.erro || 'O computador não informou para onde moveu.').slice(0, 300) });
        return { success: true };
    }
    const r = (await db.collection(COL_PASTAS).doc(String(m.regra_id)).get()).data() || {};
    const antigo = db.collection(COL_DOCS).doc(String(m.doc_id));
    const d = (await antigo.get()).data();
    const novoId = idPasta(String(m.regra_id), rel);
    if (d && novoId !== antigo.id) {
        const novo = db.collection(COL_DOCS).doc(novoId);
        const textoNovo = `laboratorio/${orgId}/acervo/${novoId}/pasta/texto.json.gz`;
        if (d.arquivo?.texto_path) await bucket().file(String(d.arquivo.texto_path)).copy(bucket().file(textoNovo));
        await novo.set({
            ...semExclusao(d),
            titulo: d.titulo === tituloDoArquivo(String(d.pasta?.rel || '')) ? tituloDoArquivo(rel) : d.titulo,
            arquivo: { ...d.arquivo, nome: rel.split('/').at(-1)!.slice(0, 200), texto_path: d.arquivo?.texto_path ? textoNovo : null },
            pasta: { ...d.pasta, rel, caminho: caminhoCompleto(String(r.caminho || ''), rel) },
            ...(await daRegra(db, orgId, r, rel, new Map())),
            atualizado_em: FieldValue.serverTimestamp(),
            // 6.57: descartado vai para a lixeira do acervo; o que volta do descarte (Desfazer) sai dela.
            ...(emDescarte(rel)
                ? { excluido: true, excluido_em: FieldValue.serverTimestamp(), excluido_por: `Organizar com IA: descartado por ${m.por}` }
                : { excluido: false }),
        });
        // Os trechos (vetores) seguem o item: só muda o id do documento.
        for (;;) {
            const t = await db.collection(COL_TRECHOS).where('doc_id', '==', antigo.id).limit(400).get();
            if (t.empty) break;
            const lote = db.batch();
            t.docs.forEach((x) => lote.update(x.ref, { doc_id: novoId }));
            await lote.commit();
        }
        if (d.arquivo?.texto_path) await bucket().file(String(d.arquivo.texto_path)).delete().catch(() => undefined);
        await antigo.delete();
    }
    await s.ref.update({ situacao: 'feito', para_final: rel, novo_doc_id: novoId, feito_em: Date.now() });
    return { success: true };
}

/** Histórico dos movimentos feitos ou com erro sai depois de ORGANIZAR.dias_historico dias. */
async function apagarMovimentosVelhos(db: Db) {
    const s = await db.collection(COL_MOV).where('em', '<=', Date.now() - ORGANIZAR.dias_historico * 86_400_000).limit(300).get();
    const lote = db.batch();
    s.docs.filter((x) => x.data().situacao !== 'pendente').forEach((x) => lote.delete(x.ref));
    await lote.commit();
}

/** Rotina do acervo: tira do acervo o que veio de regras desligadas/excluídas e reaplica regras mudadas. */
export async function manterPastas(db: Db, ate: number): Promise<void> {
    await apagarOriginaisVencidos(db).catch((e) => console.error('laboratorio: originais vencidos', e));
    await apagarEntradasVencidas(db).catch((e) => console.error('laboratorio: entradas vencidas', e));
    await apagarMovimentosVelhos(db).catch((e) => console.error('laboratorio: movimentos velhos', e));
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
// "Ler agora" numa pasta do Drive lê ali mesmo por até 90 s (o resto fica para a rotina): mais tempo e memória.
export const laboratorioPastas = onCall<Dados>({ region: REGION, timeoutSeconds: 120, memory: '1GiB' }, async (request) => {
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
            const [regras, disps, trava, drive] = await Promise.all([
                db.collection(COL_PASTAS).where('organization_id', '==', orgId).get(),
                db.collection(COL_DISP).where('organization_id', '==', orgId).limit(500).get(),
                motivoAgirParado(db, orgId),
                (require('./drive') as typeof import('./drive')).estadoDrive(db, orgId),
            ]);
            return {
                pc_ligado: trava.pc,
                drive,
                dispositivos: disps.docs.filter((x) => x.data().ativo).map((x) => ({ id: x.id, nome: x.data().nome, pessoa: x.data().pessoa_nome, ultimo_contato: iso(x.data().ultimo_contato), versao: x.data().versao || '' }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                pastas: regras.docs.filter((x) => !x.data().excluida).map((x) => {
                    const d = x.data();
                    return {
                        id: x.id, ...regraPastaLimpa(d), atualizado_por: d.atualizado_por || null, atualizado_em: iso(d.atualizado_em), pendente: !!d.pendente,
                        ultima_entrada: d.ultima_entrada ? { ...d.ultima_entrada, em: iso(d.ultima_entrada.em) } : null,
                        situacao: d.situacao ? { arquivos: d.situacao.arquivos ?? null, enviados: d.situacao.enviados || 0, erro: d.situacao.erro || null, varrida_em: iso(d.situacao.varrida_em), ultimo_envio: iso(d.situacao.ultimo_envio), ultima: d.situacao.ultima || null } : null,
                    };
                }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            };
        }
        if (p.action === 'salvar') {
            const regra: RegraPasta = regraPastaLimpa(p.regra);
            const antes = p.id ? (await lerRegra()).data()! : null;
            if (antes && (antes.origem || 'rede') !== regra.origem) throw new InvalidoPasta('A origem de uma pasta não muda: crie outra pasta e exclua esta.');
            if (regra.origem === 'drive') {
                // Confere agora que a conta conectada vê a pasta (e é pasta): o nome do Drive aparece na resposta.
                if (!antes || regra.ativa) await (require('./drive') as typeof import('./drive')).infoPasta(db, orgId, regra.drive_pasta_id);
            } else {
                const disp = (await db.collection(COL_DISP).doc(regra.dispositivo_id).get()).data();
                if (!disp || disp.organization_id !== orgId || !disp.ativo) throw new InvalidoPasta('Computador não encontrado ou revogado. Pareie-o em Laboratório › Automação › Meus computadores.');
            }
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
                // 6.77: ligar o OCR local troca a geração, para o conector refazer a lista e reler o que ficou sem texto.
                ...(desligou || (!!antes && !antes.ocr_local && regra.ocr_local) ? { geracao: FieldValue.increment(1) } : {}),
                ...(desligou ? { pendente: true, limpar: true } : {}),
                ...(regra.ativa ? { limpar: false, pendente: mudouMeta || (!!antes?.pendente && !antes?.limpar), cursor: FieldValue.delete() } : {}),
                ...(regra.origem === 'drive' && regra.ativa ? { drive_pedido_em: Date.now() } : {}),
            }, { merge: true });
            await auditar('LABORATORIO_PASTA_SALVA', { pasta: ref.id, ...regra });
            if (regra.origem === 'rede') {
                if (regra.ativa) await avisar(db, regra.dispositivo_id);
                if (antes && antes.dispositivo_id !== regra.dispositivo_id) await avisar(db, String(antes.dispositivo_id));
            }
            return { success: true, id: ref.id };
        }
        // Google Drive do órgão (6.49): conectar com o login do Google, desconectar, conferir o link de uma pasta.
        if (String(p.action || '').startsWith('drive_')) {
            const D = require('./drive') as typeof import('./drive');
            if (p.action === 'drive_iniciar') return await D.iniciarConexao(db, orgId, uid, p.origem);
            if (p.action === 'drive_concluir') {
                const r = await D.concluirConexao(db, orgId, { uid, nome }, p.state, p.code);
                await auditar('LABORATORIO_DRIVE_CONECTADO', { email: r.email });
                return r;
            }
            if (p.action === 'drive_desconectar') {
                await D.desconectar(db, orgId);
                await auditar('LABORATORIO_DRIVE_DESCONECTADO', {});
                return { success: true };
            }
            if (p.action === 'drive_pasta') {
                const { idDaPastaDrive } = require('../shared/labDrive') as typeof import('../shared/labDrive');
                const id = idDaPastaDrive(p.link);
                if (!id) throw new InvalidoPasta('Cole o link da pasta do Google Drive (drive.google.com/drive/folders/...).');
                return await D.infoPasta(db, orgId, id);
            }
        }
        // Organizar com IA (6.55): só pasta da rede (o Drive é só leitura para o SIGO).
        if (String(p.action || '').startsWith('organizar_')) {
            const s = await lerRegra();
            const r = s.data()!;
            if ((r.origem || 'rede') !== 'rede') throw new InvalidoPasta('Pastas do Google Drive são só leitura para o SIGO: organize no próprio Drive.');
            if (p.action === 'organizar_propor') return await proporOrganizacao(db, s.id, p.origem, r, p.regras);
            // 6.57: filtros, prioridade e descarte guardados na pasta para a próxima vez.
            if (p.action === 'organizar_regras') {
                const organizar = regrasOrganizar(p.regras);
                await s.ref.update({ organizar });
                return { regras: organizar };
            }
            if (p.action === 'organizar_lotes') return { lotes: await lotesOrganizacao(db, s.id) };
            if (!r.ativa) throw new InvalidoPasta('Ligue a pasta antes de organizar.');
            if (p.action === 'organizar_aplicar') {
                const res = await aplicarOrganizacao(db, s.id, r, p.itens, { uid, nome });
                if (res.agendados) await auditar('LABORATORIO_PASTA_ORGANIZADA', { pasta: s.id, lote: res.lote, agendados: res.agendados, recusados: res.recusados.length });
                return res;
            }
            if (p.action === 'organizar_desfazer') {
                const res = await desfazerOrganizacao(db, s.id, r, p.lote, { uid, nome });
                await auditar('LABORATORIO_PASTA_ORGANIZACAO_DESFEITA', { pasta: s.id, lote: String(p.lote), agendados: res.agendados });
                return res;
            }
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
            if (s.data()?.origem === 'drive') {
                await s.ref.update({ drive_pedido_em: Date.now() });
                const r = await varrerDrive(db, s, Date.now() + 90_000);
                return { success: true, drive: r };
            }
            await avisar(db, String(s.data()?.dispositivo_id));
            return { success: true };
        }
    } catch (e) {
        if (e instanceof InvalidoPasta) throw new HttpsError('invalid-argument', e.message);
        if (e instanceof (require('./drive') as typeof import('./drive')).ErroDrive) throw new HttpsError('failed-precondition', e.message);
        throw e;
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
