import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { createHash, randomBytes } from 'crypto';
import { REGION, assertPlatformAdmin, writePlatformAudit } from '../platform/helpers';
import { Cifrado, cifrar, decifrar } from './cofre';
import { EXPORTAR, LIMITES_DRIVE, PASTA_MIME, assinaturaDrive, origemLimpa, relDoDrive, urlDeAutorizacao } from '../shared/labDrive';

/**
 * Google Drive no acervo (docs/LABORATORIO.md, seção 6.49).
 *
 * - A plataforma cadastra uma vez o cliente OAuth do Google (platformLaboratorioGoogle; segredo cifrado no cofre).
 * - Quem configura o Laboratório do órgão clica em "Conectar com o Google" (laboratorioPastas drive_*): login do Google
 *   com PKCE; o SIGO guarda só o refresh token, cifrado, em labChaves/{org}__google_drive, em nome de quem conectou.
 * - Pastas com origem "drive" (labPastas) são lidas pelo servidor: lista, baixa só o que é novo ou mudou, extrai o
 *   texto e grava como os itens das pastas da rede (pastas.ts). O original fica no Drive e é baixado na hora.
 * Só leitura (escopo drive.readonly): o SIGO não muda nada no Drive.
 */

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;
export class ErroDrive extends Error {}

export const COL_ESTADOS_DRIVE = 'labDriveEstados';
const refConexao = (db: Db, orgId: string) => db.collection('labChaves').doc(`${orgId}__google_drive`);
const refCliente = (db: Db) => db.collection('labChaves').doc('plataforma__google_oauth');

/** Endereços do Google. Nos emuladores, um servidor falso (labTeste/google) faz o papel do Google nos testes. */
async function bases(db: Db) {
    if (process.env.FUNCTIONS_EMULATOR === 'true') {
        const t = (await db.collection('labTeste').doc('google').get()).data();
        if (t?.base) return { oauth: String(t.base), api: String(t.base) };
    }
    return { oauth: 'https://oauth2.googleapis.com', api: 'https://www.googleapis.com' };
}

async function chamarGoogle(url: string, init: RequestInit = {}, max = 2 * 1024 * 1024): Promise<{ status: number; buf: Buffer; json: () => Dados }> {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
    const tam = Number(r.headers.get('content-length') || 0);
    if (tam > max) throw new ErroDrive('Arquivo grande demais.');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > max) throw new ErroDrive('Arquivo grande demais.');
    return { status: r.status, buf, json: () => { try { return JSON.parse(buf.toString('utf8')); } catch { return {}; } } };
}

const formulario = (campos: Record<string, string>) => ({
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString(),
});

/** Cliente OAuth da plataforma (null = não configurado: o Drive não aparece como pronto). */
export async function clienteGoogle(db: Db): Promise<{ client_id: string; segredo: string } | null> {
    const d = (await refCliente(db).get()).data();
    if (!d?.client_id || !d?.segredo) return null;
    return { client_id: String(d.client_id), segredo: await decifrar(db, d.segredo as Cifrado) };
}

const tokens = new Map<string, { token: string; ate: number }>();

/** Token de acesso do órgão (renovado pelo refresh token guardado). */
export async function tokenDoOrgao(db: Db, orgId: string): Promise<string> {
    const c = tokens.get(orgId);
    if (c && c.ate > Date.now() + 60_000) return c.token;
    const con = (await refConexao(db, orgId).get()).data();
    if (!con?.refresh) throw new ErroDrive('O Google Drive não está conectado neste órgão (Painel Administrativo › Laboratório › Pastas da rede › Conectar com o Google).');
    const cli = await clienteGoogle(db);
    if (!cli) throw new ErroDrive('O acesso ao Google Drive não está configurado na plataforma.');
    const r = await chamarGoogle(`${(await bases(db)).oauth}/token`, formulario({
        grant_type: 'refresh_token', refresh_token: await decifrar(db, con.refresh as Cifrado), client_id: cli.client_id, client_secret: cli.segredo,
    }));
    const j = r.json();
    if (r.status !== 200 || !j.access_token) {
        const msg = j.error === 'invalid_grant' ? 'A conexão com o Google Drive foi revogada ou venceu: conecte de novo.' : `O Google recusou a renovação do acesso (${j.error || r.status}).`;
        await refConexao(db, orgId).update({ erro: msg, erro_em: FieldValue.serverTimestamp() }).catch(() => undefined);
        throw new ErroDrive(msg);
    }
    tokens.set(orgId, { token: String(j.access_token), ate: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    if (con.erro) await refConexao(db, orgId).update({ erro: FieldValue.delete(), erro_em: FieldValue.delete() }).catch(() => undefined);
    return String(j.access_token);
}

async function api(db: Db, orgId: string, caminho: string, params: Record<string, string>, max?: number) {
    const q = new URLSearchParams({ supportsAllDrives: 'true', ...params });
    const r = await chamarGoogle(`${(await bases(db)).api}/drive/v3/${caminho}?${q}`, { headers: { Authorization: `Bearer ${await tokenDoOrgao(db, orgId)}` } }, max);
    if (r.status === 404) throw new ErroDrive('Não encontrado no Google Drive (apagado, ou a conta conectada não tem acesso).');
    if (r.status === 401 || r.status === 403) {
        tokens.delete(orgId);
        throw new ErroDrive(`O Google Drive recusou o acesso (${r.json().error?.message || r.status}).`);
    }
    if (r.status !== 200) throw new ErroDrive(`O Google Drive respondeu ${r.status}: ${String(r.json().error?.message || '').slice(0, 200)}`);
    return r;
}

/** Nome e tipo de uma pasta (confere que a conta conectada a vê e que é pasta). */
export async function infoPasta(db: Db, orgId: string, id: string) {
    const j = (await api(db, orgId, `files/${encodeURIComponent(id)}`, { fields: 'id,name,mimeType,trashed' })).json();
    if (j.mimeType !== PASTA_MIME) throw new ErroDrive('O link não é de uma pasta do Google Drive.');
    if (j.trashed) throw new ErroDrive('A pasta está na lixeira do Google Drive.');
    return { id: String(j.id), nome: String(j.name || '') };
}

export interface ArquivoDrive { id: string; rel: string; mime: string; tamanho: number; modificado: number; ass: string; link: string }

/** Todos os arquivos da pasta e subpastas que o acervo aceita (até LIMITES_DRIVE.arquivos). */
export async function listarPasta(db: Db, orgId: string, raiz: string): Promise<{ arquivos: ArquivoDrive[]; completo: boolean; ignorados: number }> {
    const arquivos: ArquivoDrive[] = [];
    const usados = new Set<string>();
    const fila: Array<{ id: string; pastas: string[] }> = [{ id: raiz, pastas: [] }];
    const vistas = new Set<string>([raiz]);
    let ignorados = 0;
    while (fila.length) {
        const { id, pastas } = fila.shift()!;
        let pagina = '';
        do {
            const j = (await api(db, orgId, 'files', {
                q: `'${id.replace(/'/g, '')}' in parents and trashed = false`, pageSize: '1000', includeItemsFromAllDrives: 'true', orderBy: 'name',
                fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum,version,webViewLink)', ...(pagina ? { pageToken: pagina } : {}),
            })).json();
            for (const f of (j.files || []) as Dados[]) {
                if (f.mimeType === PASTA_MIME) {
                    if (!vistas.has(f.id) && pastas.length < 20) { vistas.add(f.id); fila.push({ id: f.id, pastas: [...pastas, String(f.name)] }); }
                    continue;
                }
                const rel = relDoDrive(pastas, String(f.name), String(f.mimeType), String(f.id), usados);
                if (!rel) { ignorados++; continue; }
                if (arquivos.length >= LIMITES_DRIVE.arquivos) return { arquivos, completo: false, ignorados };
                arquivos.push({
                    id: String(f.id), rel, mime: String(f.mimeType), tamanho: Number(f.size) || 0, modificado: Date.parse(f.modifiedTime) || 0,
                    ass: assinaturaDrive(f), link: String(f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`),
                });
            }
            pagina = j.nextPageToken || '';
        } while (pagina);
    }
    return { arquivos, completo: true, ignorados };
}

/** O arquivo em si: baixado, ou exportado (Documentos, Planilhas e Apresentações do Google). */
export async function baixarDoDrive(db: Db, orgId: string, id: string, mimeGoogle: string): Promise<Buffer> {
    const exp = EXPORTAR[mimeGoogle];
    if (exp) return (await api(db, orgId, `files/${encodeURIComponent(id)}/export`, { mimeType: exp.mime }, LIMITES_DRIVE.max_exportar)).buf;
    return (await api(db, orgId, `files/${encodeURIComponent(id)}`, { alt: 'media' }, LIMITES_DRIVE.max_bytes)).buf;
}

// ---------------------------------------------------------------- conexão (chamado por laboratorioPastas)

export async function estadoDrive(db: Db, orgId: string) {
    const [cli, con] = await Promise.all([refCliente(db).get(), refConexao(db, orgId).get()]);
    const c = con.data();
    return {
        configurado: !!cli.data()?.client_id,
        conexao: c ? { email: c.email || null, por: c.por || null, em: c.em?.toDate?.()?.toISOString?.() || null, erro: c.erro || null } : null,
    };
}

const b64url = (b: Buffer) => b.toString('base64url');

export async function iniciarConexao(db: Db, orgId: string, uid: string, origem: unknown) {
    const cli = (await refCliente(db).get()).data();
    if (!cli?.client_id) throw new ErroDrive('O acesso ao Google Drive ainda não foi configurado na plataforma. Peça ao administrador da plataforma.');
    const site = origemLimpa(origem);
    if (!site) throw new ErroDrive('Endereço do site inválido.');
    const state = b64url(randomBytes(24));
    const verificador = b64url(randomBytes(48));
    const redirect = `${site}/laboratorio/google-retorno.html`;
    await db.collection(COL_ESTADOS_DRIVE).doc(state).set({ organization_id: orgId, uid, verificador, redirect, expira_em: Date.now() + 10 * 60_000 });
    return { url: urlDeAutorizacao({ client_id: String(cli.client_id), redirect_uri: redirect, state, desafio: b64url(createHash('sha256').update(verificador).digest()) }) };
}

export async function concluirConexao(db: Db, orgId: string, quem: { uid: string; nome: string }, state: unknown, code: unknown) {
    const ref = db.collection(COL_ESTADOS_DRIVE).doc(/^[A-Za-z0-9_-]{10,100}$/.test(String(state || '')) ? String(state) : '-');
    const e = await db.runTransaction(async (tx) => { const d = (await tx.get(ref)).data(); if (d) tx.delete(ref); return d; });
    if (!e || e.organization_id !== orgId || e.uid !== quem.uid || e.expira_em < Date.now()) throw new ErroDrive('O pedido de conexão venceu ou não é seu: clique em "Conectar com o Google" de novo.');
    const cli = await clienteGoogle(db);
    if (!cli) throw new ErroDrive('O acesso ao Google Drive não está configurado na plataforma.');
    const b = await bases(db);
    const r = await chamarGoogle(`${b.oauth}/token`, formulario({
        grant_type: 'authorization_code', code: String(code || '').slice(0, 2000), redirect_uri: e.redirect, client_id: cli.client_id, client_secret: cli.segredo, code_verifier: e.verificador,
    }));
    const j = r.json();
    if (r.status !== 200 || !j.access_token) throw new ErroDrive(`O Google recusou a conexão (${j.error_description || j.error || r.status}).`);
    if (!j.refresh_token) throw new ErroDrive('O Google não devolveu o acesso permanente: remova o SIGO em myaccount.google.com › Segurança › Apps com acesso e conecte de novo.');
    if (!String(j.scope || '').includes('drive.readonly')) throw new ErroDrive('Marque a permissão de ver os arquivos do Google Drive na tela do Google.');
    const u = await chamarGoogle(`${b.api}/oauth2/v3/userinfo`, { headers: { Authorization: `Bearer ${j.access_token}` } });
    const email = String(u.json().email || '').slice(0, 200) || null;
    await refConexao(db, orgId).set({ refresh: await cifrar(db, String(j.refresh_token)), email, por: quem.nome, por_uid: quem.uid, em: FieldValue.serverTimestamp() });
    tokens.set(orgId, { token: String(j.access_token), ate: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    return { email };
}

export async function desconectar(db: Db, orgId: string) {
    const con = (await refConexao(db, orgId).get()).data();
    tokens.delete(orgId);
    if (con?.refresh) {
        const b = await bases(db);
        await chamarGoogle(`${b.oauth}/revoke`, formulario({ token: await decifrar(db, con.refresh as Cifrado) })).catch(() => undefined);
    }
    await refConexao(db, orgId).delete();
}

// ---------------------------------------------------------------- cliente OAuth da plataforma (super-admin)

/** platformLaboratorioGoogle — o cliente OAuth do Google que todos os órgãos usam para conectar o Drive. */
export const platformLaboratorioGoogle = onCall<Dados>({ region: REGION }, async (request) => {
    const ator = await assertPlatformAdmin(request);
    const db = admin.firestore();
    const p = request.data || {};
    if (p.action === 'obter') {
        const d = (await refCliente(db).get()).data();
        return { client_id: d?.client_id || '', tem_segredo: !!d?.segredo, por: d?.por || null, em: d?.em?.toDate?.()?.toISOString?.() || null };
    }
    if (p.action === 'salvar') {
        const client_id = String(p.client_id || '').trim();
        if (!/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(client_id)) throw new HttpsError('invalid-argument', 'O ID do cliente termina em .apps.googleusercontent.com.');
        const segredo = String(p.segredo || '').trim();
        const antes = (await refCliente(db).get()).data();
        if (!segredo && !antes?.segredo) throw new HttpsError('invalid-argument', 'Informe a chave secreta do cliente.');
        if (segredo && !/^[A-Za-z0-9_-]{10,100}$/.test(segredo)) throw new HttpsError('invalid-argument', 'Chave secreta do cliente inválida.');
        await refCliente(db).set({ client_id, ...(segredo ? { segredo: await cifrar(db, segredo) } : {}), por: ator.name, em: FieldValue.serverTimestamp() }, { merge: true });
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_GOOGLE_SALVO', { client_id, segredo_novo: !!segredo });
        return { success: true };
    }
    if (p.action === 'remover') {
        await refCliente(db).delete();
        await writePlatformAudit(ator.uid, ator.name, 'PLATFORM_LABORATORIO_GOOGLE_REMOVIDO', {});
        return { success: true };
    }
    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
