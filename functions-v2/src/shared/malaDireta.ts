/**
 * Mala direta (docs/PROCESSO_ELETRONICO.md, "Mala direta"): um modelo e uma lista de linhas
 * (planilha ou processos) viram um documento por linha, sem IA. Regras puras, sem Firebase.
 */
import type { No } from './documento';

export const MAX_LINHAS_MALA = 100;
const MAX_CAMPOS = 200;
const MAX_VALOR = 2000;

/** Nome de coluna → chave de campo ("Nome do Servidor" → nome_do_servidor), como nos modelos. */
export const chaveColuna = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);

/** Linhas conferidas: de 1 a 100, cada uma { chave: texto }. Coluna sem nome e valor vazio ficam de fora. Lança Error. */
export function linhasDaMala(v: unknown): Array<Record<string, string>> {
    if (!Array.isArray(v) || !v.length) throw new Error('Informe ao menos uma linha (da planilha ou dos processos).');
    if (v.length > MAX_LINHAS_MALA) throw new Error(`Até ${MAX_LINHAS_MALA} documentos por vez: divida a lista.`);
    return v.map((l, i) => {
        if (!l || typeof l !== 'object' || Array.isArray(l)) throw new Error(`Linha ${i + 1} inválida.`);
        const out: Record<string, string> = {};
        for (const [k, valor] of Object.entries(l as Record<string, unknown>).slice(0, MAX_CAMPOS)) {
            const chave = chaveColuna(k);
            if (!chave || valor === null || valor === undefined || typeof valor === 'object') continue;
            const t = String(valor).trim().slice(0, MAX_VALOR);
            if (t && !(chave in out)) out[chave] = t;
        }
        return out;
    });
}

const RE = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
// Preenchidos só na página (PDF e Word), não pela mala direta.
const DA_PAGINA = new Set(['pagina', 'paginas']);

function partes(doc: No): No[] {
    const l = (doc?.attrs as { layout?: { cabecalho?: { conteudo?: No[] }; rodape?: { conteudo?: No[] } } } | undefined)?.layout;
    return [doc, ...(l?.cabecalho?.conteudo || []), ...(l?.rodape?.conteudo || [])];
}

/** Campos {{chave}} que o modelo usa (corpo, cabeçalho e rodapé próprios), na ordem em que aparecem. */
export function camposDoDoc(doc: No): string[] {
    const out = new Set<string>();
    const andar = (n: No) => {
        if (n.type === 'text' && typeof n.text === 'string') for (const m of n.text.matchAll(RE)) if (!DA_PAGINA.has(m[1])) out.add(m[1]);
        (n.content || []).forEach(andar);
    };
    partes(doc).forEach(andar);
    return [...out];
}

/** Troca {{chave}} pelos valores da linha; campo sem valor fica como está, para preencher à mão. */
export function preencherDoc(doc: No, valores: Record<string, string>): No {
    const troca = (t: string) => t.replace(RE, (m, k) => (valores[k] !== undefined ? valores[k] : m));
    const andar = (n: No): No => (n.type === 'text' && typeof n.text === 'string' ? { ...n, text: troca(n.text) } : n.content ? { ...n, content: n.content.map(andar) } : n);
    const out = andar(doc);
    const l = (doc?.attrs as { layout?: Record<string, { conteudo?: No[] } | undefined> } | undefined)?.layout;
    if (l?.cabecalho?.conteudo || l?.rodape?.conteudo) {
        const f = (x?: { conteudo?: No[] }) => (x?.conteudo ? { ...x, conteudo: x.conteudo.map(andar) } : x);
        out.attrs = { ...out.attrs, layout: { ...l, cabecalho: f(l.cabecalho), rodape: f(l.rodape) } };
    }
    return out;
}

/** O que falta em cada linha: campos do modelo sem valor. */
export const camposEmFalta = (campos: string[], valores: Record<string, string>) => campos.filter((c) => valores[c] === undefined);

/**
 * Nome do arquivo de cada linha: a coluna "arquivo" (ou "nome_do_arquivo"), senão o número do processo, senão o
 * nome, senão a ordem; sem caractere que o Windows recusa e sem repetir.
 */
export function nomesDosArquivos(modelo: string, linhas: Array<Record<string, string>>, ext = 'docx'): string[] {
    const limpo = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80);
    const base = limpo(modelo) || 'documento';
    const usados = new Set<string>();
    return linhas.map((l, i) => {
        const proprio = limpo(l.arquivo || l.nome_do_arquivo || '');
        const sufixo = limpo(l.numero || l.nome || '');
        let nome = proprio || (sufixo ? `${base} - ${sufixo}` : `${base} - ${String(i + 1).padStart(3, '0')}`);
        if (usados.has(nome.toLowerCase())) nome = `${nome} (${i + 1})`;
        usados.add(nome.toLowerCase());
        return `${nome}.${ext}`;
    });
}
