// ============================================================================
// Laboratório, etapa 13: conectores (docs/LABORATORIO.md, seção 6.16).
// Regras puras: configuração, domínios permitidos, número CNJ → tribunal do
// DataJud, HTML → texto e endereços proibidos. O servidor (laboratorio/conectores.ts) chama.
// ============================================================================

export class InvalidoConector extends Error {}

export const CONECTORES = ['web', 'datajud', 'url', 'github', 'mcp'] as const;
export type Conector = typeof CONECTORES[number];
export const NOME_CONECTOR: Record<Conector, string> = {
    web: 'Pesquisa na web', datajud: 'DataJud (CNJ)', url: 'Leitura de endereço', github: 'GitHub', mcp: 'Servidores MCP',
};
export const PROVEDORES_WEB = { tavily: 'Tavily', serper: 'Serper (Google)', brave: 'Brave Search' } as const;
export type ProvedorWeb = keyof typeof PROVEDORES_WEB;
export const LIMITES = { dominios: 50, repos: 20, servidores: 5, ferramentas_mcp: 40 } as const;

export interface FerramentaMcp { nome: string; descricao: string; somente_leitura: boolean; aprovada: boolean }
/** A9: `auth` 'token' (Bearer fixo) ou 'oauth' (OAuth 2.1, credenciais do cliente; a chave guardada é id:segredo). */
export interface ServidorMcp { id: string; nome: string; url: string; final: string; ferramentas: FerramentaMcp[]; auth: 'token' | 'oauth'; token_url: string; escopo: string }
export interface ConfigConectores {
    web: { ligado: boolean; provedor: ProvedorWeb; final: string };
    datajud: { ligado: boolean; final: string };
    url: { ligado: boolean; dominios: string[] };
    github: { ligado: boolean; final: string; repos: string[] };
    mcp: { ligado: boolean; servidores: ServidorMcp[] };
}

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const bool = (v: unknown) => v === true;

/** Domínio limpo: minúsculo, sem esquema, caminho ou porta; aceita "*.gov.br". */
export function dominioLimpo(v: unknown): string {
    const d = txt(v, 200).toLowerCase().replace(/^https?:\/\//, '').replace(/[/:?#].*$/, '').replace(/\.$/, '');
    return /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) ? d : '';
}
/** O host está na lista? "exemplo.gov.br" vale para ele e subdomínios; "*.gov.br" só para subdomínios. */
export function dominioPermitido(host: string, lista: string[]): boolean {
    const h = host.toLowerCase().replace(/\.$/, '');
    return lista.some((d) => (d.startsWith('*.') ? h.endsWith(d.slice(1)) : h === d || h.endsWith(`.${d}`)));
}
const repoLimpo = (v: unknown) => (/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(txt(v, 201)) ? txt(v, 201) : '');
const idMcp = (v: unknown, i: number) => (/^[a-z0-9_]{1,24}$/.test(String(v || '')) ? String(v) : `mcp${i + 1}`);

/** O que está guardado (tolerante a dado velho). `final` (fim da chave) só o servidor grava. */
export function configConectores(v: any): ConfigConectores {
    const prov = Object.keys(PROVEDORES_WEB).includes(v?.web?.provedor) ? v.web.provedor : 'tavily';
    return {
        web: { ligado: bool(v?.web?.ligado), provedor: prov, final: txt(v?.web?.final, 8) },
        datajud: { ligado: bool(v?.datajud?.ligado), final: txt(v?.datajud?.final, 8) },
        url: { ligado: bool(v?.url?.ligado), dominios: [...new Set((Array.isArray(v?.url?.dominios) ? v.url.dominios : []).map(dominioLimpo).filter(Boolean))].slice(0, LIMITES.dominios) as string[] },
        github: { ligado: bool(v?.github?.ligado), final: txt(v?.github?.final, 8), repos: [...new Set((Array.isArray(v?.github?.repos) ? v.github.repos : []).map(repoLimpo).filter(Boolean))].slice(0, LIMITES.repos) as string[] },
        mcp: {
            ligado: bool(v?.mcp?.ligado),
            servidores: (Array.isArray(v?.mcp?.servidores) ? v.mcp.servidores : []).slice(0, LIMITES.servidores).map((s: any, i: number) => ({
                id: idMcp(s?.id, i), nome: txt(s?.nome, 80) || `Servidor ${i + 1}`, url: urlServidor(s?.url), final: txt(s?.final, 8),
                auth: s?.auth === 'oauth' ? 'oauth' as const : 'token' as const, token_url: s?.token_url ? urlServidor(s.token_url) : '',
                escopo: txt(s?.escopo, 200).replace(/[^\w:./ -]+/g, ''),
                ferramentas: (Array.isArray(s?.ferramentas) ? s.ferramentas : []).slice(0, LIMITES.ferramentas_mcp).map((f: any) => ({
                    nome: txt(f?.nome, 80), descricao: txt(f?.descricao, 300), somente_leitura: bool(f?.somente_leitura),
                    // Só ferramenta de leitura é aprovada nesta etapa (as de escrita precisariam das três chaves da 6.14).
                    aprovada: bool(f?.aprovada) && bool(f?.somente_leitura),
                })).filter((f: FerramentaMcp) => f.nome),
            })).filter((s: ServidorMcp, i: number, l: ServidorMcp[]) => s.url && l.findIndex((x) => x.id === s.id) === i),
        },
    };
}

/** A9: credenciais OAuth guardadas como "id_do_cliente:segredo" (o id não tem ":"). */
export function credenciaisOAuth(chave: string): { id: string; segredo: string } | null {
    const k = String(chave || '').indexOf(':');
    return k > 0 && k < chave.length - 1 ? { id: chave.slice(0, k), segredo: chave.slice(k + 1) } : null;
}

/** Endereço de servidor MCP: https (http://127.0.0.1 só serve ao teste: fora do emulador a busca recusa http e IP interno). */
export function urlServidor(v: unknown): string {
    const u = txt(v, 300);
    try {
        const x = new URL(u);
        if (x.protocol === 'https:' && !x.username && !x.password) return x.toString();
    } catch { /* inválido */ }
    return /^http:\/\/127\.0\.0\.1:\d+\//.test(u) ? u : '';
}

/** Conectores prontos para o orquestrador: ligados e com o que precisam. */
export function conectoresProntos(c: ConfigConectores): Conector[] {
    return CONECTORES.filter((k) => c[k].ligado && (
        k === 'web' ? !!c.web.final : k === 'datajud' ? !!c.datajud.final : k === 'url' ? c.url.dominios.length > 0
            : k === 'github' ? !!c.github.final && c.github.repos.length > 0 : c.mcp.servidores.some((s) => s.ferramentas.some((f) => f.aprovada))));
}

/** Operações para o orquestrador (mesmo formato das ferramentas dos módulos). */
export function operacoesConectores(c: ConfigConectores): Array<{ id: string; args: string; descricao: string }> {
    const ops: Array<{ id: string; args: string; descricao: string }> = [];
    for (const k of conectoresProntos(c)) {
        if (k === 'web') ops.push({ id: 'web_buscar', args: '{"consulta":"termos de busca"}', descricao: 'pesquisa na internet (até 5 resultados). Escreva só termos gerais: nunca nomes de pessoas, números de processos do órgão ou trechos do acervo' });
        if (k === 'datajud') ops.push({ id: 'datajud_processo', args: '{"numero":"NNNNNNN-DD.AAAA.J.TR.OOOO"}', descricao: 'dados públicos de um processo judicial no DataJud do CNJ: classe, órgão julgador, assuntos e movimentos' });
        if (k === 'url') ops.push({ id: 'ler_url', args: '{"url":"https://..."}', descricao: `texto de uma página, só destes domínios: ${c.url.dominios.join(', ')}` });
        if (k === 'github') {
            ops.push({ id: 'github_buscar', args: '{"texto":"palavras","repo":"dono/repositório (opcional)"}', descricao: `busca em issues e pull requests dos repositórios: ${c.github.repos.join(', ')}` });
            ops.push({ id: 'github_ler', args: '{"repo":"dono/repositório","caminho":"pasta/arquivo.md"}', descricao: 'conteúdo de um arquivo de um desses repositórios' });
        }
        if (k === 'mcp') {
            const lista = c.mcp.servidores.flatMap((s) => s.ferramentas.filter((f) => f.aprovada).map((f) => `${s.id}/${f.nome}${f.descricao ? ` (${f.descricao.slice(0, 120)})` : ''}`));
            ops.push({ id: 'mcp', args: '{"servidor":"id","ferramenta":"nome","args":{}}', descricao: `ferramenta aprovada de um servidor MCP do órgão: ${lista.join('; ')}` });
        }
    }
    return ops;
}
export const OPS_CONECTORES = new Set(['web_buscar', 'datajud_processo', 'ler_url', 'github_buscar', 'github_ler', 'mcp']);

/** Número CNJ (com ou sem pontuação) → alias do DataJud (tribunais estaduais, federais, do trabalho e STJ). */
const UF = ['ac', 'al', 'ap', 'am', 'ba', 'ce', 'dft', 'es', 'go', 'ma', 'mt', 'ms', 'mg', 'pa', 'pb', 'pr', 'pe', 'pi', 'rj', 'rn', 'rs', 'ro', 'rr', 'sc', 'se', 'sp', 'to'];
export function numeroCnj(v: unknown): { numero: string; alias: string } {
    const d = String(v ?? '').replace(/\D/g, '');
    if (d.length !== 20) throw new InvalidoConector('Número CNJ inválido: são 20 dígitos (NNNNNNN-DD.AAAA.J.TR.OOOO).');
    const j = d[13]; const tr = Number(d.slice(14, 16));
    let alias = '';
    if (j === '8' && tr >= 1 && tr <= 27) alias = `tj${UF[tr - 1]}`;
    else if (j === '4' && tr >= 1 && tr <= 6) alias = `trf${tr}`;
    else if (j === '5' && tr >= 1 && tr <= 24) alias = `trt${tr}`;
    else if (j === '3') alias = 'stj';
    if (!alias) throw new InvalidoConector('Tribunal fora do DataJud público nesta versão (estaduais, federais, do trabalho e STJ).');
    return { numero: d, alias };
}

/** IP privado, de loopback ou reservado (proteção contra o servidor ler a rede interna). */
export function ipProibido(ip: string): boolean {
    const v4 = ip.replace(/^::ffff:/, '');
    if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
        const [a, b] = v4.split('.').map(Number);
        return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
    }
    const x = ip.toLowerCase();
    return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('ff');
}

/** HTML → texto: tira script/style/nav, junta blocos, decodifica entidades comuns. */
export function htmlParaTexto(html: string): { titulo: string; texto: string } {
    const titulo = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').replace(/\s+/g, ' ').trim();
    const ent: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    const texto = html
        .replace(/<(script|style|noscript|svg|nav|footer|header|iframe)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ent[e.toLowerCase()] ?? m))
        .replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { titulo: htmlParaTextoSimples(titulo), texto };
}
const htmlParaTextoSimples = (t: string) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Fim da chave para mostrar na tela (nunca a chave). */
export const finalDe = (chave: string) => chave.slice(-4);
