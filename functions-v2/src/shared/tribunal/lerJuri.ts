// ============================================================================
// Leitura de um júri no eproc logado — a rotina que o Conector de PC e a
// extensão do navegador rodam no computador da pessoa. Não sabe COMO o
// navegador é controlado: recebe um `NavegadorEproc` (CDP no Conector, a
// própria aba na extensão) e uma função que tira texto de PDF (com OCR, se o
// computador tiver). Devolve a proposta com trecho-fonte; o SIGO valida de novo.
// ============================================================================

import { juntarEventos, lerEventosDoProcesso, paginacaoDosEventos, paginaDoProcesso, textoDoHtml, EprocProcessoSeletores } from './eprocProcesso';
import {
    DocumentoNoEvento,
    FechamentoRegras,
    PropostaJuri,
    TextosLidos,
    documentoDaDenuncia,
    documentosDoJulgamento,
    propostaDoJuri,
    sessaoDoJuri,
} from './juriFechamento';

/** Documento baixado pela sessão da pessoa (mesmo endereço do eproc). */
export type Baixado =
    | { tipo: 'html'; texto: string; url: string }
    | { tipo: 'pdf'; bytes: Uint8Array }
    | { tipo: 'outro'; bytes: Uint8Array; contentType: string };

export interface NavegadorEproc {
    /**
     * Pesquisa o processo pelo campo de pesquisa rápida e devolve o HTML da
     * página que abriu. Quem implementa espera um DOCUMENTO NOVO carregar
     * (não a página anterior) antes de devolver.
     */
    abrirProcesso(numero: string): Promise<string>;
    /**
     * Baixa um endereço do próprio eproc com a sessão da pessoa (relativo à página atual). Com `campos`,
     * faz POST de formulário (a paginação dos eventos do eproc é assim).
     */
    baixar(href: string, campos?: Record<string, string>): Promise<Baixado>;
}

export interface LeitorConfig {
    seletores: EprocProcessoSeletores;
    regras: FechamentoRegras;
}

export type TextoDePdf = (bytes: Uint8Array) => Promise<string | null>;

/** Erro de leitura que vai para o SIGO como "erro" do júri (a pessoa vê o motivo). */
export class ErroLeitura extends Error {}

const POUCO_TEXTO = 300;

/**
 * Página que embrulha o documento (iframe/embed/object): o endereço de dentro. Com vários, prefere o que
 * aponta para um documento (o visualizador do eproc tem outros quadros).
 */
export function enderecoEmbutido(html: string): string | null {
    const achados = [
        ...[...html.matchAll(/<(?:iframe|embed|frame)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]),
        ...[...html.matchAll(/<object\b[^>]*\bdata\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]),
    ].map((src) => src.replace(/&amp;/g, '&').trim()).filter((src) => src && !/^(about:|javascript:|data:)/i.test(src));
    return achados.find((src) => /documento|\.pdf\b/i.test(src)) || achados[0] || null;
}

/** Quanto o texto parece peça processual (cabeçalho, partes, assinatura), e não menus do visualizador. */
export function pontosDePeca(texto: string): number {
    const n = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return [/poder judiciario/, /tribunal do juri/, /ministerio publico/, /assinado eletronicamente/, /conselho de sentenca/,
        /\b(reu|acusad[oa]|denunciad[oa])\b/, /promotor/, /\bart(igo)?\.? \d/, /jurados?\b/, /senten[cç]a|ata da sessao|denuncia/]
        .filter((re) => re.test(n)).length;
}

/**
 * Texto de um documento do eproc: HTML direto, PDF (com OCR se preciso) ou o que a página embrulha.
 * O "acessar_documento" do eproc costuma devolver o visualizador (barra, menus) com o documento num
 * quadro: havendo quadro, vale o texto de dentro (até dois níveis); a página de fora só vale quando o de
 * dentro não abre ou vem vazio e ela mesma tem texto de documento.
 */
export async function textoDoDocumento(nav: NavegadorEproc, doc: DocumentoNoEvento, textoDePdf: TextoDePdf): Promise<string> {
    const ler = async (b: Baixado, salto: number): Promise<string> => {
        if (b.tipo === 'pdf') return (await textoDePdf(b.bytes)) || '';
        if (b.tipo !== 'html') return '';
        const fora = textoDoHtml(b.texto);
        const dentro = salto < 2 ? enderecoEmbutido(b.texto) : null;
        if (!dentro) return fora;
        let interno = '';
        try {
            interno = await ler(await nav.baixar(new URL(dentro, b.url).toString()), salto + 1);
        } catch {
            interno = '';
        }
        // Vale o que parece peça processual; empate: o de dentro (o de fora costuma ser o visualizador).
        if (!interno.trim()) return fora.trim().length < POUCO_TEXTO ? interno : fora;
        return pontosDePeca(fora) > pontosDePeca(interno) ? fora : interno;
    };
    return ler(await nav.baixar(doc.href), 0);
}

/**
 * Lê um júri: abre o processo, confere que é o processo pedido, acha a sessão
 * da data do júri e lê só os documentos a partir dela (nunca a pronúncia).
 */
export async function lerJuri(
    nav: NavegadorEproc,
    item: { numero_processo: string; data_juri: string },
    leitor: LeitorConfig,
    textoDePdf: TextoDePdf
): Promise<PropostaJuri> {
    const html = await nav.abrirProcesso(item.numero_processo);
    if (!paginaDoProcesso(html, item.numero_processo)) {
        throw new ErroLeitura('A página aberta não é a deste processo (a pesquisa não achou ou abriu outra tela).');
    }
    const lido = lerEventosDoProcesso(html, leitor.seletores);
    if (!lido.achouTabela) throw new ErroLeitura('A tabela de eventos não apareceu na página do processo (confira os identificadores da tela na configuração).');
    if (!lido.eventos.length) throw new ErroLeitura('O processo abriu, mas nenhum evento foi lido.');
    let eventos = lido.eventos;
    if (lido.faltamEventos) eventos = juntarEventos(eventos, await eventosDaUltimaPagina(nav, html, leitor.seletores));

    const sessao = sessaoDoJuri(eventos, item.data_juri, leitor.regras);
    const { atas, sentenca } = documentosDoJulgamento(eventos, sessao, leitor.regras);
    const den = documentoDaDenuncia(eventos, leitor.regras);
    const ler = async (d: DocumentoNoEvento | null) => (d ? textoDoDocumento(nav, d, textoDePdf) : null);
    // Pode haver mais de uma ata no evento (ATAJURI1, ATAJURI2: termo de votação digitalizado etc.): vale a
    // primeira com texto.
    let ata: DocumentoNoEvento | null = atas[0] || null;
    let ataTexto: string | null = null;
    for (const a of atas) {
        const t = await ler(a);
        if (ataTexto === null || (t && t.trim().length > ataTexto.trim().length)) { ata = a; ataTexto = t; }
        if (t && t.trim().length >= POUCO_TEXTO) break;
    }
    const textos: TextosLidos = {
        ata: ataTexto, ataNome: ata?.nome,
        sentenca: await ler(sentenca), sentencaNome: sentenca?.nome,
        denuncia: await ler(den?.doc || null), denunciaNome: den?.doc.nome, denunciaEvento: den?.doc.evento, denunciaDigitalizada: den?.digitalizado,
    };
    const proposta = propostaDoJuri(item.data_juri, eventos, textos, leitor.regras);
    if (!eventos.some((e) => e.numero === 1)) proposta.avisos.push('A página não mostrou todos os eventos (falta o Evento 1): a matéria pode não ter sido lida.');
    return proposta;
}

/** Eventos da última página (a do Evento 1), pela paginação do próprio eproc. Falhou: lista vazia. */
async function eventosDaUltimaPagina(nav: NavegadorEproc, html: string, seletores: EprocProcessoSeletores) {
    const pag = paginacaoDosEventos(html);
    if (!pag) return [];
    try {
        const r = await nav.baixar(pag.url, { pagina: String(pag.totalPaginas) });
        if (r.tipo !== 'html') return [];
        const novos = lerEventosDoProcesso(r.texto, { ...seletores, tabelaEventos: 'tblEventosNovos' });
        return novos.achouTabela ? novos.eventos : lerEventosDoProcesso(r.texto, seletores).eventos;
    } catch {
        return [];
    }
}
