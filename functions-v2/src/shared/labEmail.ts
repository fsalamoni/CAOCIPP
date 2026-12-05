/*
 * E-mail no acervo (docs/LABORATORIO.md, 6.77): leitura de .eml (texto, RFC 5322 e MIME) e de .msg (Outlook),
 * sem IA. Sai o cabeçalho (de, para, assunto, data), o corpo e os nomes dos anexos. O conteúdo dos anexos não é
 * lido. Módulo puro: quem abre o contêiner do .msg (CFB) entrega aqui só os fluxos.
 */

export interface Email { de: string; para: string; cc: string; assunto: string; data: Date | null; texto: string; html: string; anexos: string[] }

const decodificar = (b: Buffer, charset: string): string => {
    try { return new TextDecoder(/^(us-)?ascii$/i.test(charset) ? 'windows-1252' : charset || 'utf-8').decode(b); } catch { return b.toString('latin1'); }
};
const dePontoQ = (s: string) => Buffer.from(s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');

/** Palavra codificada do cabeçalho (RFC 2047): =?utf-8?B?...?= ou =?iso-8859-1?Q?...?=. */
export const palavraDeCabecalho = (s: string): string => String(s || '')
    .replace(/(=\?[^?]+\?[BQ]\?[^?]*\?=)\s+(?==\?)/gi, '$1')
    .replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, tipo, t) => decodificar(tipo.toUpperCase() === 'B' ? Buffer.from(t, 'base64') : dePontoQ(t.replace(/_/g, ' ')), cs));

/** Cabeçalhos de um bloco (linhas dobradas reunidas), em minúsculas. O arquivo é lido como latin1, que não perde byte. */
function cabecalhos(bruto: string): Record<string, string> {
    const h: Record<string, string> = {};
    for (const l of bruto.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
        const i = l.indexOf(':');
        const k = i > 0 ? l.slice(0, i).trim().toLowerCase() : '';
        if (k && h[k] === undefined) h[k] = l.slice(i + 1).trim();
    }
    return h;
}
/** Parâmetro de um cabeçalho (boundary, charset, filename); a forma `nome*=utf-8''...` (RFC 2231) é decodificada. */
const parametro = (v: string, nome: string): string => {
    const m = new RegExp(`(?:^|[;\\s])${nome}(\\*)?=\\s*"?([^";\\r\\n]+)"?`, 'i').exec(v || '');
    if (!m) return '';
    if (!m[1]) return m[2].trim();
    try { return decodeURIComponent(m[2].trim().replace(/^[\w-]*'[^']*'/, '')); } catch { return m[2].trim(); }
};

/** Lê um .eml. Partes aninhadas (multipart) são percorridas até 4 níveis e 200 partes. */
export function lerEml(buf: Buffer): Email {
    const e: Email = { de: '', para: '', cc: '', assunto: '', data: null, texto: '', html: '', anexos: [] };
    let partes = 0;
    const visitar = (bruto: string, nivel: number, raiz: boolean) => {
        if (++partes > 200) return;
        const corte = /\r?\n\r?\n/.exec(bruto);
        const h = cabecalhos(corte ? bruto.slice(0, corte.index) : bruto);
        const corpo = corte ? bruto.slice(corte.index + corte[0].length) : '';
        if (raiz) {
            const c = (k: string) => palavraDeCabecalho(decodificar(Buffer.from(h[k] || '', 'latin1'), 'utf-8')).replace(/\s+/g, ' ').slice(0, 1000);
            Object.assign(e, { de: c('from'), para: c('to'), cc: c('cc'), assunto: c('subject') });
            const d = new Date(h.date || '');
            e.data = Number.isNaN(d.getTime()) ? null : d;
        }
        const tipo = (h['content-type'] || 'text/plain').toLowerCase();
        const limite = parametro(h['content-type'] || '', 'boundary');
        if (tipo.startsWith('multipart/') && limite) {
            if (nivel < 4) for (const p of corpo.split(`--${limite}`).slice(1)) if (!p.startsWith('--')) visitar(p.replace(/^\r?\n/, ''), nivel + 1, false);
            return;
        }
        const nome = palavraDeCabecalho(parametro(h['content-disposition'] || '', 'filename') || parametro(h['content-type'] || '', 'name'));
        if (nome || /attachment/i.test(h['content-disposition'] || '')) { if (e.anexos.length < 50) e.anexos.push((nome || 'anexo').slice(0, 150)); return; }
        if (!tipo.startsWith('text/plain') && !tipo.startsWith('text/html')) return;
        const cod = (h['content-transfer-encoding'] || '').toLowerCase();
        const bytes = cod === 'base64' ? Buffer.from(corpo, 'base64') : cod === 'quoted-printable' ? dePontoQ(corpo) : Buffer.from(corpo, 'latin1');
        const t = decodificar(bytes, parametro(h['content-type'] || '', 'charset') || 'utf-8');
        if (tipo.startsWith('text/html')) e.html = e.html || t; else e.texto = e.texto || t;
    };
    visitar(buf.toString('latin1'), 0, true);
    return e;
}

/**
 * Lê um .msg do Outlook a partir dos fluxos do contêiner (MS-OXMSG). `fluxos`: caminho dentro do arquivo → bytes
 * (ex.: "__substg1.0_0037001F", "__attach_version1.0_#00000000/__substg1.0_3707001F").
 * ponytail: corpo só em RTF comprimido não é lido (o Outlook quase sempre grava também o texto puro).
 */
export function lerMsg(fluxos: Map<string, Buffer>): Email {
    const txt = (id: string, onde = ''): string => {
        const u = fluxos.get(`${onde}__substg1.0_${id}001F`);
        if (u) return u.toString('utf16le').replace(/\0+$/, '');
        const a = fluxos.get(`${onde}__substg1.0_${id}001E`);
        return a ? decodificar(a, 'windows-1252').replace(/\0+$/, '') : '';
    };
    const um = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 1000);
    // Data de envio (0x0039) ou de entrega (0x0E06) na tabela de propriedades: 32 bytes de cabeçalho, 16 por entrada.
    let data: Date | null = null;
    const props = fluxos.get('__properties_version1.0');
    for (const alvo of [0x00390040, 0x0e060040]) {
        for (let o = 32; props && !data && o + 16 <= props.length; o += 16) {
            if (props.readUInt32LE(o) !== alvo) continue;
            // FILETIME: centenas de nanossegundos desde 1601 (a conta em número perde menos de um milissegundo).
            const ms = (props.readUInt32LE(o + 12) * 4294967296 + props.readUInt32LE(o + 8)) / 10000 - 11_644_473_600_000;
            if (ms > 0 && ms < 4_102_444_800_000) data = new Date(ms);
        }
    }
    const nome = txt('0C1A'); const end = txt('5D01') || txt('0C1F');
    const anexos = [...new Set([...fluxos.keys()].map((k) => /^(__attach_version1\.0_#[0-9A-F]{8}\/)__substg1\.0_370[74]001[FE]$/i.exec(k)?.[1]).filter(Boolean))]
        .map((a) => (txt('3707', a!) || txt('3704', a!) || 'anexo').slice(0, 150)).slice(0, 50);
    const html = fluxos.get('__substg1.0_10130102');
    return {
        de: um(end && end.includes('@') && !nome.includes(end) ? `${nome} <${end}>` : nome || end), para: um(txt('0E04')), cc: um(txt('0E03')), assunto: um(txt('0037')), data,
        texto: txt('1000'), html: html ? decodificar(html, 'utf-8') : txt('1013'), anexos,
    };
}

/** Cabeçalho do e-mail em linhas de texto (a data em dd/mm/aaaa, que a extração de campos por regra reconhece). */
export function linhasDoEmail(e: Email): string[] {
    const d = e.data ? e.data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return [['De', e.de], ['Para', e.para], ['Cc', e.cc], ['Data', d], ['Anexos', e.anexos.join(', ')]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
}
