"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformLaboratorioGoogle = exports.COL_ESTADOS_DRIVE = exports.ErroDrive = void 0;
exports.clienteGoogle = clienteGoogle;
exports.tokenDoOrgao = tokenDoOrgao;
exports.infoPasta = infoPasta;
exports.listarPasta = listarPasta;
exports.baixarDoDrive = baixarDoDrive;
exports.estadoDrive = estadoDrive;
exports.iniciarConexao = iniciarConexao;
exports.concluirConexao = concluirConexao;
exports.desconectar = desconectar;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const crypto_1 = require("crypto");
const helpers_1 = require("../platform/helpers");
const cofre_1 = require("./cofre");
const labDrive_1 = require("../shared/labDrive");
class ErroDrive extends Error {
}
exports.ErroDrive = ErroDrive;
exports.COL_ESTADOS_DRIVE = 'labDriveEstados';
const refConexao = (db, orgId) => db.collection('labChaves').doc(`${orgId}__google_drive`);
const refCliente = (db) => db.collection('labChaves').doc('plataforma__google_oauth');
/** Endereços do Google. Nos emuladores, um servidor falso (labTeste/google) faz o papel do Google nos testes. */
async function bases(db) {
    if (process.env.FUNCTIONS_EMULATOR === 'true') {
        const t = (await db.collection('labTeste').doc('google').get()).data();
        if (t === null || t === void 0 ? void 0 : t.base)
            return { oauth: String(t.base), api: String(t.base) };
    }
    return { oauth: 'https://oauth2.googleapis.com', api: 'https://www.googleapis.com' };
}
async function chamarGoogle(url, init = {}, max = 2 * 1024 * 1024) {
    const r = await fetch(url, Object.assign(Object.assign({}, init), { signal: AbortSignal.timeout(60000) }));
    const tam = Number(r.headers.get('content-length') || 0);
    if (tam > max)
        throw new ErroDrive('Arquivo grande demais.');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > max)
        throw new ErroDrive('Arquivo grande demais.');
    return { status: r.status, buf, json: () => { try {
            return JSON.parse(buf.toString('utf8'));
        }
        catch (_a) {
            return {};
        } } };
}
const formulario = (campos) => ({
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString(),
});
/** Cliente OAuth da plataforma (null = não configurado: o Drive não aparece como pronto). */
async function clienteGoogle(db) {
    const d = (await refCliente(db).get()).data();
    if (!(d === null || d === void 0 ? void 0 : d.client_id) || !(d === null || d === void 0 ? void 0 : d.segredo))
        return null;
    return { client_id: String(d.client_id), segredo: await (0, cofre_1.decifrar)(db, d.segredo) };
}
const tokens = new Map();
/** Token de acesso do órgão (renovado pelo refresh token guardado). */
async function tokenDoOrgao(db, orgId) {
    const c = tokens.get(orgId);
    if (c && c.ate > Date.now() + 60000)
        return c.token;
    const con = (await refConexao(db, orgId).get()).data();
    if (!(con === null || con === void 0 ? void 0 : con.refresh))
        throw new ErroDrive('O Google Drive não está conectado neste órgão (Painel Administrativo › Laboratório › Pastas da rede › Conectar com o Google).');
    const cli = await clienteGoogle(db);
    if (!cli)
        throw new ErroDrive('O acesso ao Google Drive não está configurado na plataforma.');
    const r = await chamarGoogle(`${(await bases(db)).oauth}/token`, formulario({
        grant_type: 'refresh_token', refresh_token: await (0, cofre_1.decifrar)(db, con.refresh), client_id: cli.client_id, client_secret: cli.segredo,
    }));
    const j = r.json();
    if (r.status !== 200 || !j.access_token) {
        const msg = j.error === 'invalid_grant' ? 'A conexão com o Google Drive foi revogada ou venceu: conecte de novo.' : `O Google recusou a renovação do acesso (${j.error || r.status}).`;
        await refConexao(db, orgId).update({ erro: msg, erro_em: firestore_1.FieldValue.serverTimestamp() }).catch(() => undefined);
        throw new ErroDrive(msg);
    }
    tokens.set(orgId, { token: String(j.access_token), ate: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    if (con.erro)
        await refConexao(db, orgId).update({ erro: firestore_1.FieldValue.delete(), erro_em: firestore_1.FieldValue.delete() }).catch(() => undefined);
    return String(j.access_token);
}
async function api(db, orgId, caminho, params, max) {
    var _a, _b;
    const q = new URLSearchParams(Object.assign({ supportsAllDrives: 'true' }, params));
    const r = await chamarGoogle(`${(await bases(db)).api}/drive/v3/${caminho}?${q}`, { headers: { Authorization: `Bearer ${await tokenDoOrgao(db, orgId)}` } }, max);
    if (r.status === 404)
        throw new ErroDrive('Não encontrado no Google Drive (apagado, ou a conta conectada não tem acesso).');
    if (r.status === 401 || r.status === 403) {
        tokens.delete(orgId);
        throw new ErroDrive(`O Google Drive recusou o acesso (${((_a = r.json().error) === null || _a === void 0 ? void 0 : _a.message) || r.status}).`);
    }
    if (r.status !== 200)
        throw new ErroDrive(`O Google Drive respondeu ${r.status}: ${String(((_b = r.json().error) === null || _b === void 0 ? void 0 : _b.message) || '').slice(0, 200)}`);
    return r;
}
/** Nome e tipo de uma pasta (confere que a conta conectada a vê e que é pasta). */
async function infoPasta(db, orgId, id) {
    const j = (await api(db, orgId, `files/${encodeURIComponent(id)}`, { fields: 'id,name,mimeType,trashed' })).json();
    if (j.mimeType !== labDrive_1.PASTA_MIME)
        throw new ErroDrive('O link não é de uma pasta do Google Drive.');
    if (j.trashed)
        throw new ErroDrive('A pasta está na lixeira do Google Drive.');
    return { id: String(j.id), nome: String(j.name || '') };
}
/** Todos os arquivos da pasta e subpastas que o acervo aceita (até LIMITES_DRIVE.arquivos). */
async function listarPasta(db, orgId, raiz) {
    const arquivos = [];
    const usados = new Set();
    const fila = [{ id: raiz, pastas: [] }];
    const vistas = new Set([raiz]);
    let ignorados = 0;
    while (fila.length) {
        const { id, pastas } = fila.shift();
        let pagina = '';
        do {
            const j = (await api(db, orgId, 'files', Object.assign({ q: `'${id.replace(/'/g, '')}' in parents and trashed = false`, pageSize: '1000', includeItemsFromAllDrives: 'true', orderBy: 'name', fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum,version,webViewLink)' }, (pagina ? { pageToken: pagina } : {})))).json();
            for (const f of (j.files || [])) {
                if (f.mimeType === labDrive_1.PASTA_MIME) {
                    if (!vistas.has(f.id) && pastas.length < 20) {
                        vistas.add(f.id);
                        fila.push({ id: f.id, pastas: [...pastas, String(f.name)] });
                    }
                    continue;
                }
                const rel = (0, labDrive_1.relDoDrive)(pastas, String(f.name), String(f.mimeType), String(f.id), usados);
                if (!rel) {
                    ignorados++;
                    continue;
                }
                if (arquivos.length >= labDrive_1.LIMITES_DRIVE.arquivos)
                    return { arquivos, completo: false, ignorados };
                arquivos.push({
                    id: String(f.id), rel, mime: String(f.mimeType), tamanho: Number(f.size) || 0, modificado: Date.parse(f.modifiedTime) || 0,
                    ass: (0, labDrive_1.assinaturaDrive)(f), link: String(f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`),
                });
            }
            pagina = j.nextPageToken || '';
        } while (pagina);
    }
    return { arquivos, completo: true, ignorados };
}
/** O arquivo em si: baixado, ou exportado (Documentos, Planilhas e Apresentações do Google). */
async function baixarDoDrive(db, orgId, id, mimeGoogle) {
    const exp = labDrive_1.EXPORTAR[mimeGoogle];
    if (exp)
        return (await api(db, orgId, `files/${encodeURIComponent(id)}/export`, { mimeType: exp.mime }, labDrive_1.LIMITES_DRIVE.max_exportar)).buf;
    return (await api(db, orgId, `files/${encodeURIComponent(id)}`, { alt: 'media' }, labDrive_1.LIMITES_DRIVE.max_bytes)).buf;
}
// ---------------------------------------------------------------- conexão (chamado por laboratorioPastas)
async function estadoDrive(db, orgId) {
    var _a, _b, _c, _d, _e;
    const [cli, con] = await Promise.all([refCliente(db).get(), refConexao(db, orgId).get()]);
    const c = con.data();
    return {
        configurado: !!((_a = cli.data()) === null || _a === void 0 ? void 0 : _a.client_id),
        conexao: c ? { email: c.email || null, por: c.por || null, em: ((_e = (_d = (_c = (_b = c.em) === null || _b === void 0 ? void 0 : _b.toDate) === null || _c === void 0 ? void 0 : _c.call(_b)) === null || _d === void 0 ? void 0 : _d.toISOString) === null || _e === void 0 ? void 0 : _e.call(_d)) || null, erro: c.erro || null } : null,
    };
}
const b64url = (b) => b.toString('base64url');
async function iniciarConexao(db, orgId, uid, origem) {
    const cli = (await refCliente(db).get()).data();
    if (!(cli === null || cli === void 0 ? void 0 : cli.client_id))
        throw new ErroDrive('O acesso ao Google Drive ainda não foi configurado na plataforma. Peça ao administrador da plataforma.');
    const site = (0, labDrive_1.origemLimpa)(origem);
    if (!site)
        throw new ErroDrive('Endereço do site inválido.');
    const state = b64url((0, crypto_1.randomBytes)(24));
    const verificador = b64url((0, crypto_1.randomBytes)(48));
    const redirect = `${site}/laboratorio/google-retorno.html`;
    await db.collection(exports.COL_ESTADOS_DRIVE).doc(state).set({ organization_id: orgId, uid, verificador, redirect, expira_em: Date.now() + 10 * 60000 });
    return { url: (0, labDrive_1.urlDeAutorizacao)({ client_id: String(cli.client_id), redirect_uri: redirect, state, desafio: b64url((0, crypto_1.createHash)('sha256').update(verificador).digest()) }) };
}
async function concluirConexao(db, orgId, quem, state, code) {
    const ref = db.collection(exports.COL_ESTADOS_DRIVE).doc(/^[A-Za-z0-9_-]{10,100}$/.test(String(state || '')) ? String(state) : '-');
    const e = await db.runTransaction(async (tx) => { const d = (await tx.get(ref)).data(); if (d)
        tx.delete(ref); return d; });
    if (!e || e.organization_id !== orgId || e.uid !== quem.uid || e.expira_em < Date.now())
        throw new ErroDrive('O pedido de conexão venceu ou não é seu: clique em "Conectar com o Google" de novo.');
    const cli = await clienteGoogle(db);
    if (!cli)
        throw new ErroDrive('O acesso ao Google Drive não está configurado na plataforma.');
    const b = await bases(db);
    const r = await chamarGoogle(`${b.oauth}/token`, formulario({
        grant_type: 'authorization_code', code: String(code || '').slice(0, 2000), redirect_uri: e.redirect, client_id: cli.client_id, client_secret: cli.segredo, code_verifier: e.verificador,
    }));
    const j = r.json();
    if (r.status !== 200 || !j.access_token)
        throw new ErroDrive(`O Google recusou a conexão (${j.error_description || j.error || r.status}).`);
    if (!j.refresh_token)
        throw new ErroDrive('O Google não devolveu o acesso permanente: remova o SIGO em myaccount.google.com › Segurança › Apps com acesso e conecte de novo.');
    if (!String(j.scope || '').includes('drive.readonly'))
        throw new ErroDrive('Marque a permissão de ver os arquivos do Google Drive na tela do Google.');
    const u = await chamarGoogle(`${b.api}/oauth2/v3/userinfo`, { headers: { Authorization: `Bearer ${j.access_token}` } });
    const email = String(u.json().email || '').slice(0, 200) || null;
    await refConexao(db, orgId).set({ refresh: await (0, cofre_1.cifrar)(db, String(j.refresh_token)), email, por: quem.nome, por_uid: quem.uid, em: firestore_1.FieldValue.serverTimestamp() });
    tokens.set(orgId, { token: String(j.access_token), ate: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    return { email };
}
async function desconectar(db, orgId) {
    const con = (await refConexao(db, orgId).get()).data();
    tokens.delete(orgId);
    if (con === null || con === void 0 ? void 0 : con.refresh) {
        const b = await bases(db);
        await chamarGoogle(`${b.oauth}/revoke`, formulario({ token: await (0, cofre_1.decifrar)(db, con.refresh) })).catch(() => undefined);
    }
    await refConexao(db, orgId).delete();
}
// ---------------------------------------------------------------- cliente OAuth da plataforma (super-admin)
/** platformLaboratorioGoogle — o cliente OAuth do Google que todos os órgãos usam para conectar o Drive. */
exports.platformLaboratorioGoogle = (0, https_1.onCall)({ region: helpers_1.REGION }, async (request) => {
    var _a, _b, _c, _d;
    const ator = await (0, helpers_1.assertPlatformAdmin)(request);
    const db = admin.firestore();
    const p = request.data || {};
    if (p.action === 'obter') {
        const d = (await refCliente(db).get()).data();
        return { client_id: (d === null || d === void 0 ? void 0 : d.client_id) || '', tem_segredo: !!(d === null || d === void 0 ? void 0 : d.segredo), por: (d === null || d === void 0 ? void 0 : d.por) || null, em: ((_d = (_c = (_b = (_a = d === null || d === void 0 ? void 0 : d.em) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c.toISOString) === null || _d === void 0 ? void 0 : _d.call(_c)) || null };
    }
    if (p.action === 'salvar') {
        const client_id = String(p.client_id || '').trim();
        if (!/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(client_id))
            throw new https_1.HttpsError('invalid-argument', 'O ID do cliente termina em .apps.googleusercontent.com.');
        const segredo = String(p.segredo || '').trim();
        const antes = (await refCliente(db).get()).data();
        if (!segredo && !(antes === null || antes === void 0 ? void 0 : antes.segredo))
            throw new https_1.HttpsError('invalid-argument', 'Informe a chave secreta do cliente.');
        if (segredo && !/^[A-Za-z0-9_-]{10,100}$/.test(segredo))
            throw new https_1.HttpsError('invalid-argument', 'Chave secreta do cliente inválida.');
        await refCliente(db).set(Object.assign(Object.assign({ client_id }, (segredo ? { segredo: await (0, cofre_1.cifrar)(db, segredo) } : {})), { por: ator.name, em: firestore_1.FieldValue.serverTimestamp() }), { merge: true });
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_GOOGLE_SALVO', { client_id, segredo_novo: !!segredo });
        return { success: true };
    }
    if (p.action === 'remover') {
        await refCliente(db).delete();
        await (0, helpers_1.writePlatformAudit)(ator.uid, ator.name, 'PLATFORM_LABORATORIO_GOOGLE_REMOVIDO', {});
        return { success: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=drive.js.map