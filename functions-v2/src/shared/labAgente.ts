// Agente na tela do Laboratório (docs/LABORATORIO.md, etapa 8): aparência do
// personagem e contexto da tela. Regras puras, testadas sem emulador.

export class InvalidoAgente extends Error {}

export const FORMATOS = ['circulo', 'quadrado', 'gota', 'livre'] as const;
export const TAMANHOS = { p: 56, m: 80, g: 128 } as const;
export const QUANDO_BALAO = ['nunca', 'dia', 'sempre'] as const;
export const ESTADOS_IMAGEM = ['ocioso', 'pensando', 'erro', 'concluido'] as const;
/** Imagem enviada: PNG, JPEG ou WebP (SVG recusado: pode levar script), até 220 KB. */
export const IMAGEM_MAX_BYTES = 220 * 1024;
const IMAGEM_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const PAGINA_RE = /^[A-Za-z0-9_:-]{1,60}$/;

export interface Agente {
    formato: typeof FORMATOS[number];
    cor: string;
    /** 6.72: cor da barra do painel do chat; vazio = a mesma do personagem. */
    cor_barra: string;
    tamanho: keyof typeof TAMANHOS;
    posicao: 'direita' | 'esquerda';
    animacao: boolean;
    balao: { texto: string; quando: typeof QUANDO_BALAO[number] };
    /** 'todas' ou a lista de abas do órgão (chaves, como `info`, `laboratorio`, `processo-eletronico`). */
    paginas: 'todas' | string[];
    /** Imagens já redimensionadas pelo servidor (data URL WebP); ausente = ícone padrão. */
    imagens: Partial<Record<'principal' | typeof ESTADOS_IMAGEM[number], string>>;
}

export const AGENTE_PADRAO: Agente = Object.freeze({
    formato: 'circulo', cor: '#4338ca', cor_barra: '', tamanho: 'm', posicao: 'direita', animacao: true,
    balao: { texto: '', quando: 'nunca' }, paginas: 'todas', imagens: {},
}) as Agente;

/** Contraste WCAG entre a cor e o branco (o ícone e o texto do cabeçalho são brancos). */
export function contrasteComBranco(hex: string): number {
    const canal = (i: number) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 1.05 / (0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5) + 0.05);
}

const um = <T extends readonly string[]>(lista: T, v: unknown, padrao: T[number]): T[number] => (lista.includes(String(v)) ? String(v) as T[number] : padrao);

/** O que está gravado, com o padrão no que faltar. Nunca lança. */
export function agenteDe(salvo: any): Agente {
    const s = salvo || {};
    const P = AGENTE_PADRAO;
    return {
        formato: um(FORMATOS, s.formato, P.formato),
        cor: HEX_RE.test(String(s.cor)) ? String(s.cor) : P.cor,
        cor_barra: HEX_RE.test(String(s.cor_barra)) ? String(s.cor_barra) : '',
        tamanho: um(['p', 'm', 'g'] as const, s.tamanho, P.tamanho),
        posicao: s.posicao === 'esquerda' ? 'esquerda' : 'direita',
        animacao: typeof s.animacao === 'boolean' ? s.animacao : P.animacao,
        balao: { texto: String(s.balao?.texto || '').slice(0, 140), quando: um(QUANDO_BALAO, s.balao?.quando, 'nunca') },
        paginas: Array.isArray(s.paginas) ? s.paginas.filter((x: unknown) => PAGINA_RE.test(String(x))).slice(0, 60) : 'todas',
        imagens: Object.fromEntries(Object.entries(s.imagens || {}).filter(([k, v]) => (k === 'principal' || (ESTADOS_IMAGEM as readonly string[]).includes(k)) && typeof v === 'string')),
    };
}

/**
 * Valida o que o administrador salva. Imagens: `undefined` mantém a atual, `null` tira,
 * data URL nova é conferida aqui e redimensionada depois pelo servidor (sharp).
 * Devolve a aparência (sem imagens) e as imagens novas a processar.
 */
export function agenteLimpo(p: any): { agente: Omit<Agente, 'imagens'>; novas: Record<string, Buffer>; tirar: string[] } {
    const cor = String(p?.cor || '').trim();
    if (!HEX_RE.test(cor)) throw new InvalidoAgente('Cor: use o formato #RRGGBB.');
    if (contrasteComBranco(cor) < 4.5) throw new InvalidoAgente('Cor clara demais: o ícone branco fica ilegível. Escolha um tom mais escuro.');
    const barra = String(p?.cor_barra || '').trim();
    if (barra && !HEX_RE.test(barra)) throw new InvalidoAgente('Cor da barra: use o formato #RRGGBB.');
    if (barra && contrasteComBranco(barra) < 4.5) throw new InvalidoAgente('Cor da barra clara demais: o texto branco fica ilegível. Escolha um tom mais escuro.');
    const texto = String(p?.balao?.texto || '').replace(/\s+/g, ' ').trim();
    if (texto.length > 140) throw new InvalidoAgente('Balão de saudação: até 140 caracteres.');
    if (/[<>]/.test(texto)) throw new InvalidoAgente('Balão de saudação: use só texto, sem os sinais < >.');
    if (p?.paginas !== 'todas' && (!Array.isArray(p?.paginas) || !p.paginas.length)) throw new InvalidoAgente('Escolha em que páginas o agente aparece.');
    const base = agenteDe({ ...p, cor, cor_barra: barra, balao: { texto, quando: p?.balao?.quando } });
    const novas: Record<string, Buffer> = {};
    const tirar: string[] = [];
    for (const k of ['principal', ...ESTADOS_IMAGEM]) {
        const v = p?.imagens?.[k];
        if (v === undefined) continue;
        if (v === null) { tirar.push(k); continue; }
        const m = IMAGEM_RE.exec(String(v));
        if (!m) throw new InvalidoAgente('Imagem: use PNG, JPEG ou WebP (SVG não é aceito).');
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > IMAGEM_MAX_BYTES) throw new InvalidoAgente('Imagem: até 220 KB.');
        novas[k] = buf;
    }
    const { imagens: _sem, ...agente } = base;
    return { agente, novas, tirar };
}

/** O agente aparece nesta página? `pagina`: chave da aba do órgão (o Processo Eletrônico é `processo-eletronico`). */
export const apareceEm = (a: Pick<Agente, 'paginas'>, pagina: string) => a.paginas === 'todas' || a.paginas.includes(pagina);

// ---------- Contexto da tela

export const MODULOS_CONTEXTO = ['pe', 'consultas', 'expedientes', 'parcerias'] as const;
export interface Contexto { modulo: typeof MODULOS_CONTEXTO[number]; id: string; rotulo: string }

/** Contexto enviado pela tela: só a referência (o conteúdo é lido com a conferência de acesso). */
export function contextoLimpo(v: any): Contexto | null {
    if (!v) return null;
    const modulo = String(v.modulo || '');
    const id = String(v.id || '');
    if (!(MODULOS_CONTEXTO as readonly string[]).includes(modulo) || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
    const rotulo = String(v.rotulo || '').replace(/\s+/g, ' ').replace(/[<>{}]/g, '').trim().slice(0, 120) || 'Registro aberto';
    return { modulo: modulo as Contexto['modulo'], id, rotulo };
}
