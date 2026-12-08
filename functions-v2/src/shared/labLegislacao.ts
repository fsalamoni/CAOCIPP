// ============================================================================
// Legislação dentro do SIGO (docs/LEGISLACAO.md). Parte pura: tipos do serviço
// sigo-legislacao (servicos/legislacao), o texto que vai aos modelos, o link da
// tela e as citações de lei e artigo achadas num texto (conferência, seção 6.21).
// Quem chama o serviço é shared/servicosDocumento.ts (chamarLegislacao).
// ============================================================================

export interface DocLei {
    caminho: string; titulo: string | null; tipo: string | null; numero: string | null; ano: string | null; uf: string | null;
    esfera: 'federal' | 'estadual' | 'jurisprudencia'; ementa: string | null; situacao: string | null; revogada: boolean | null;
    versao: string; compilada: boolean; fonte: string | null; origem: 'acervo' | 'complemento'; artigos: number;
}
export interface ResultadoLei extends DocLei { artigo: string | null; ocorrencia: number; linha_ini: number; linha_fim: number; trecho: string }
export interface Busca { resultados: ResultadoLei[]; referencia?: { tipos: string[] | null; numero: string | null; ano: string | null; artigo: string | null } }
export interface Leitura { documento: DocLei; artigos?: ResultadoLei[]; encontrado?: boolean; texto?: string; cortado?: boolean; numeros?: string[] }
export type Situacao = 'confirmado' | 'artigo_nao_encontrado' | 'nao_confirmado' | 'norma_nao_encontrada';
export interface Citacao { tipo: string; numero: string; ano?: string; artigo?: string; uf?: string; texto?: string }
export interface Conferida extends Citacao { situacao: Situacao; documento?: DocLei }

/** Rótulo do artigo: "art. 5", "art. único", "preâmbulo". */
export const rotuloArtigo = (a: string | null | undefined) => (!a ? 'preâmbulo' : a === 'unico' ? 'art. único' : `art. ${a}`);

/** Aviso que acompanha todo texto de lei: a versão e o que ela não garante. */
export function avisoVersao(d: Pick<DocLei, 'compilada' | 'versao' | 'revogada' | 'situacao' | 'origem'>): string {
    const partes: string[] = [];
    if (d.revogada) partes.push('norma marcada como REVOGADA no acervo');
    else if (d.situacao) partes.push(`situação no acervo: ${d.situacao}`);
    partes.push(d.compilada ? 'texto com as alterações (compilado)' : 'redação ORIGINAL, sem as alterações posteriores');
    if (d.origem === 'complemento') partes.push('texto atualizado de fonte oficial');
    return `${partes.join('; ')}. Conferir vigência e redação na fonte oficial.`;
}

/** Link da tela Legislação do SIGO para o artigo (abre o texto com a fonte oficial ao lado). */
export function linkLei(caminho: string, artigo?: string | null): string {
    const q = new URLSearchParams({ caminho });
    if (artigo) q.set('artigo', artigo);
    return `/Legislacao?${q.toString()}`;
}

const um = (r: ResultadoLei) => `${r.titulo || r.caminho}${r.uf ? ` (${r.uf})` : ''}, ${rotuloArtigo(r.artigo)}${r.ocorrencia > 1 ? ` (${r.ocorrencia}ª ocorrência do número)` : ''}`;

/** Resultado da busca como fonte para o modelo: cada artigo com a norma, o aviso de versão e o caminho (para ler). */
export function textoBusca(consulta: string, b: Busca): { titulo: string; texto: string; link: string | null } {
    const rs = b.resultados || [];
    if (!rs.length) return { titulo: `Legislação: nada achado para "${consulta}"`, texto: `Nenhum artigo achado na legislação do SIGO para "${consulta}". Não achar não prova que a norma não exista: o acervo cobre a legislação federal, súmulas e temas do STF e do STJ e parte das leis do RS.`, link: null };
    const texto = rs.map((r, i) => `(${i + 1}) ${um(r)} — caminho: ${r.caminho}\n${avisoVersao(r)}\n${r.trecho}`).join('\n\n');
    return { titulo: `Legislação: ${consulta}`.slice(0, 160), texto: texto.slice(0, 12_000), link: rs.length === 1 ? linkLei(rs[0].caminho, rs[0].artigo) : null };
}

/** Leitura de um artigo (ou do começo da norma) como fonte para o modelo. */
export function textoLeitura(l: Leitura, artigo?: string): { titulo: string; texto: string; link: string } {
    const d = l.documento;
    const cab = `${d.titulo || d.caminho}${d.uf ? ` (${d.uf})` : ''}${d.ementa ? ` — ${d.ementa}` : ''}\n${avisoVersao(d)}${d.fonte ? `\nFonte oficial: ${d.fonte}` : ''}`;
    if (artigo) {
        const arts = l.artigos || [];
        const corpo = arts.length ? arts.map((a) => (arts.length > 1 ? `[${a.ocorrencia}ª ocorrência]\n` : '') + a.trecho).join('\n\n')
            : `O ${rotuloArtigo(artigo)} não está no texto desta norma no acervo${d.compilada ? '' : ' (redação original: artigo acrescentado depois pode existir)'}.`;
        return { titulo: `${d.titulo || d.caminho}, ${rotuloArtigo(artigo)}`, texto: `${cab}\n\n${corpo}`.slice(0, 20_000), link: linkLei(d.caminho, artigo) };
    }
    const lista = (l.numeros || []).length ? `\n\nArtigos da norma: ${(l.numeros || []).slice(0, 400).join(', ')}` : '';
    return { titulo: d.titulo || d.caminho, texto: `${cab}\n\n${l.texto || ''}${l.cortado ? '\n\n[texto cortado: peça o artigo que precisa]' : ''}${lista}`.slice(0, 40_000), link: linkLei(d.caminho) };
}

// ---- Citações num texto (para conferir se o artigo existe na lei citada) ----

const TIPO_CIT = String.raw`(Lei\s+Complementar|Lei|Decreto-Lei|LC)`;
const NUM = String.raw`(?:n[ºo°.]*\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,6})(?:\s*\/\s*(\d{4}|\d{2})|,?\s+de\s+\d{1,2}(?:º)?\s+de\s+[a-zç]+\s+de\s+(\d{4}))?`;
const ART_CIT = String.raw`art(?:igo)?s?\.?\s*(\d{1,2}\.\d{3}|\d{1,5})\s*(?:º|°|o\b)?(?:-([A-Z])\b)?`;
// "art. 75 da Lei 14.133/2021" e "Lei 14.133/2021, art. 75"
const ANTES = new RegExp(`${ART_CIT}[^.;\\n]{0,60}?\\b(?:da|do|na|no)\\s+${TIPO_CIT}\\s+${NUM}`, 'gi');
const DEPOIS = new RegExp(`\\b${TIPO_CIT}\\s+${NUM}\\s*,?\\s*(?:em\\s+seu\\s+)?${ART_CIT}`, 'gi');

const tipoNorm = (t: string) => (/compl|^lc$/i.test(t) ? 'Lei Complementar' : /decreto/i.test(t) ? 'Decreto-Lei' : 'Lei');
const anoNorm = (a?: string) => (!a ? undefined : a.length === 2 ? (Number(a) > 30 ? '19' : '20') + a : a);

/** Citações "lei + artigo" do texto, sem repetir, até `max`. Só as com número de lei e de artigo. */
export function citacoesDe(texto: string, max = 40): Citacao[] {
    const out = new Map<string, Citacao>();
    const pos = (artigo: string, suf: string | undefined, tipo: string, num: string, ano: string | undefined, a3: string | undefined, bruto: string) => {
        const c: Citacao = { tipo: tipoNorm(tipo), numero: num.replace(/\./g, ''), ano: anoNorm(ano || a3), artigo: artigo.replace(/\./g, '') + (suf ? `-${suf.toUpperCase()}` : ''), texto: bruto.trim().slice(0, 160) };
        const k = `${c.tipo}|${c.numero}|${c.ano || ''}|${c.artigo}`;
        if (!out.has(k) && out.size < max) out.set(k, c);
    };
    for (const m of String(texto || '').matchAll(ANTES)) pos(m[1], m[2], m[3], m[4], m[5], m[6], m[0]);
    for (const m of String(texto || '').matchAll(DEPOIS)) pos(m[5], m[6], m[1], m[2], m[3], m[4], m[0]);
    return [...out.values()];
}

/** Aviso legível para uma citação conferida que não se confirmou; null quando está tudo certo ou não dá para afirmar. */
export function avisoConferida(c: Conferida): string | null {
    const nome = `${c.tipo} ${c.numero}${c.ano ? `/${c.ano}` : ''}, ${rotuloArtigo(c.artigo)}`;
    if (c.situacao === 'artigo_nao_encontrado') return `${nome}: esse artigo não existe no texto compilado da lei no acervo do SIGO (confira se não houve engano no número)`;
    if (c.situacao === 'confirmado' && c.documento?.revogada) return `${nome}: a lei está marcada como revogada no acervo; só cabe para fato ou contrato ainda regido por ela`;
    return null;
}
