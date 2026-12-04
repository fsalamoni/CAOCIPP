import { relLimpo } from './labPastas';
import { MIME_ZIP, TIPOS_ACERVO, mimeDoNome } from './labAcervo';

/**
 * Google Drive no acervo (docs/LABORATORIO.md, seção 6.49). Regras puras: a pasta a partir do link, os tipos do Google
 * que viram arquivo do acervo (exportados), o caminho relativo de cada arquivo e o endereço da tela de login do Google.
 */

export const ESCOPOS_DRIVE = ['openid', 'email', 'https://www.googleapis.com/auth/drive.readonly'];

export const LIMITES_DRIVE = {
    /** Arquivo maior entra só pelo nome (o servidor baixa para extrair o texto). */
    max_bytes: 50 * 1024 * 1024,
    /** Exportação de Documentos/Planilhas/Apresentações do Google: o limite da API é 10 MB. */
    max_exportar: 10 * 1024 * 1024,
    arquivos: 20_000,
    /** Minutos entre leituras automáticas. */
    intervalo_min: 15,
};

/** Documentos, planilhas e apresentações do Google viram .docx, .xlsx e .pptx no acervo. */
export const EXPORTAR: Record<string, { mime: string; ext: string }> = {
    'application/vnd.google-apps.document': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' },
    'application/vnd.google-apps.spreadsheet': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
    'application/vnd.google-apps.presentation': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' },
};
export const PASTA_MIME = 'application/vnd.google-apps.folder';

/** Id da pasta a partir do link do Drive (ou do próprio id). '' = não reconhecido. */
export function idDaPastaDrive(v: unknown): string {
    const s = String(v ?? '').trim();
    const m = s.match(/\/folders\/([A-Za-z0-9_-]{10,100})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,100})/) || s.match(/^([A-Za-z0-9_-]{10,100})$/);
    return m ? m[1] : '';
}

export const linkDaPasta = (id: string) => `https://drive.google.com/drive/folders/${id}`;

/** Parte do caminho a partir de um nome do Drive (que pode ter "/" e caracteres de controle). */
const parte = (nome: string) => String(nome || '').replace(/[\u0000-\u001f/\\]/g, '-').replace(/^\.+$/, '_').trim().slice(0, 120) || '_';

/**
 * Caminho relativo do arquivo no acervo: pastas/nome, com a extensão do tipo exportado. '' = tipo que o acervo
 * não aceita. `usados` evita dois arquivos com o mesmo nome na mesma pasta (o Drive permite): o segundo leva o id.
 */
export function relDoDrive(pastas: string[], nome: string, mime: string, id: string, usados?: Set<string>): string {
    const exp = EXPORTAR[mime];
    let arq = parte(nome);
    if (exp && !arq.toLowerCase().endsWith(`.${exp.ext}`)) arq = `${arq}.${exp.ext}`;
    if (mime.startsWith('application/vnd.google-apps.') && !exp) return '';
    // Arquivo enviado sem extensão: a do tipo que o Drive informa.
    if (!exp && !mimeDoNome(arq)) {
        const ext = Object.keys(TIPOS_ACERVO).find((k) => TIPOS_ACERVO[k] === mime);
        if (ext) arq = `${arq}.${ext}`;
    }
    if (mimeDoNome(arq) === MIME_ZIP) return '';
    let rel = relLimpo([...pastas.map(parte), arq].join('/'));
    if (!rel) return '';
    if (usados?.has(rel)) rel = rel.replace(/(\.[^./]+)?$/, (ext) => ` (${id.slice(0, 6)})${ext}`);
    usados?.add(rel);
    return rel;
}

/** O que muda quando o arquivo muda no Drive. */
export const assinaturaDrive = (f: { modifiedTime?: string; size?: string | number; md5Checksum?: string; version?: string | number }) =>
    `${f.modifiedTime || ''}|${f.size ?? ''}|${f.md5Checksum || f.version || ''}`.slice(0, 80);

/** Endereço da tela de login do Google (código com PKCE; o refresh token vem com access_type=offline e prompt=consent). */
export function urlDeAutorizacao(o: { client_id: string; redirect_uri: string; state: string; desafio: string; email?: string }): string {
    const q = new URLSearchParams({
        client_id: o.client_id, redirect_uri: o.redirect_uri, response_type: 'code', scope: ESCOPOS_DRIVE.join(' '),
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: o.state,
        code_challenge: o.desafio, code_challenge_method: 'S256',
    });
    if (o.email) q.set('login_hint', o.email);
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Origem do site que volta do login (https, ou http://localhost no desenvolvimento). '' = recusada. */
export function origemLimpa(v: unknown): string {
    const s = String(v ?? '').replace(/\/+$/, '');
    return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(s) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(s) ? s : '';
}
