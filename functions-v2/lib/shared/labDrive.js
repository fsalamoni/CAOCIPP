"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assinaturaDrive = exports.linkDaPasta = exports.PASTA_MIME = exports.EXPORTAR = exports.LIMITES_DRIVE = exports.ESCOPOS_DRIVE = void 0;
exports.idDaPastaDrive = idDaPastaDrive;
exports.relDoDrive = relDoDrive;
exports.urlDeAutorizacao = urlDeAutorizacao;
exports.origemLimpa = origemLimpa;
const labPastas_1 = require("./labPastas");
const labAcervo_1 = require("./labAcervo");
/**
 * Google Drive no acervo (docs/LABORATORIO.md, seção 6.49). Regras puras: a pasta a partir do link, os tipos do Google
 * que viram arquivo do acervo (exportados), o caminho relativo de cada arquivo e o endereço da tela de login do Google.
 */
exports.ESCOPOS_DRIVE = ['openid', 'email', 'https://www.googleapis.com/auth/drive.readonly'];
exports.LIMITES_DRIVE = {
    /** Arquivo maior entra só pelo nome (o servidor baixa para extrair o texto). */
    max_bytes: 50 * 1024 * 1024,
    /** Exportação de Documentos/Planilhas/Apresentações do Google: o limite da API é 10 MB. */
    max_exportar: 10 * 1024 * 1024,
    arquivos: 20000,
    /** Minutos entre leituras automáticas. */
    intervalo_min: 15,
};
/** Documentos, planilhas e apresentações do Google viram .docx, .xlsx e .pptx no acervo. */
exports.EXPORTAR = {
    'application/vnd.google-apps.document': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' },
    'application/vnd.google-apps.spreadsheet': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
    'application/vnd.google-apps.presentation': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' },
};
exports.PASTA_MIME = 'application/vnd.google-apps.folder';
/** Id da pasta a partir do link do Drive (ou do próprio id). '' = não reconhecido. */
function idDaPastaDrive(v) {
    const s = String(v !== null && v !== void 0 ? v : '').trim();
    const m = s.match(/\/folders\/([A-Za-z0-9_-]{10,100})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,100})/) || s.match(/^([A-Za-z0-9_-]{10,100})$/);
    return m ? m[1] : '';
}
const linkDaPasta = (id) => `https://drive.google.com/drive/folders/${id}`;
exports.linkDaPasta = linkDaPasta;
/** Parte do caminho a partir de um nome do Drive (que pode ter "/" e caracteres de controle). */
const parte = (nome) => String(nome || '').replace(/[\u0000-\u001f/\\]/g, '-').replace(/^\.+$/, '_').trim().slice(0, 120) || '_';
/**
 * Caminho relativo do arquivo no acervo: pastas/nome, com a extensão do tipo exportado. '' = tipo que o acervo
 * não aceita. `usados` evita dois arquivos com o mesmo nome na mesma pasta (o Drive permite): o segundo leva o id.
 */
function relDoDrive(pastas, nome, mime, id, usados) {
    const exp = exports.EXPORTAR[mime];
    let arq = parte(nome);
    if (exp && !arq.toLowerCase().endsWith(`.${exp.ext}`))
        arq = `${arq}.${exp.ext}`;
    if (mime.startsWith('application/vnd.google-apps.') && !exp)
        return '';
    // Arquivo enviado sem extensão: a do tipo que o Drive informa.
    if (!exp && !(0, labAcervo_1.mimeDoNome)(arq)) {
        const ext = Object.keys(labAcervo_1.TIPOS_ACERVO).find((k) => labAcervo_1.TIPOS_ACERVO[k] === mime);
        if (ext)
            arq = `${arq}.${ext}`;
    }
    if ((0, labAcervo_1.mimeDoNome)(arq) === labAcervo_1.MIME_ZIP)
        return '';
    let rel = (0, labPastas_1.relLimpo)([...pastas.map(parte), arq].join('/'));
    if (!rel)
        return '';
    if (usados === null || usados === void 0 ? void 0 : usados.has(rel))
        rel = rel.replace(/(\.[^./]+)?$/, (ext) => ` (${id.slice(0, 6)})${ext}`);
    usados === null || usados === void 0 ? void 0 : usados.add(rel);
    return rel;
}
/** O que muda quando o arquivo muda no Drive. */
const assinaturaDrive = (f) => { var _a; return `${f.modifiedTime || ''}|${(_a = f.size) !== null && _a !== void 0 ? _a : ''}|${f.md5Checksum || f.version || ''}`.slice(0, 80); };
exports.assinaturaDrive = assinaturaDrive;
/** Endereço da tela de login do Google (código com PKCE; o refresh token vem com access_type=offline e prompt=consent). */
function urlDeAutorizacao(o) {
    const q = new URLSearchParams({
        client_id: o.client_id, redirect_uri: o.redirect_uri, response_type: 'code', scope: exports.ESCOPOS_DRIVE.join(' '),
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: o.state,
        code_challenge: o.desafio, code_challenge_method: 'S256',
    });
    if (o.email)
        q.set('login_hint', o.email);
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}
/** Origem do site que volta do login (https, ou http://localhost no desenvolvimento). '' = recusada. */
function origemLimpa(v) {
    const s = String(v !== null && v !== void 0 ? v : '').replace(/\/+$/, '');
    return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(s) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(s) ? s : '';
}
//# sourceMappingURL=labDrive.js.map