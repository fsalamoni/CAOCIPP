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

/** Página que só embrulha o documento (iframe/embed/object): o endereço de dentro. */
export function enderecoEmbutido(html: string): string | null {
    const m = /<(?:iframe|embed|frame)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(html)
        || /<object\b[^>]*\bdata\s*=\s*["']([^"']+)["']/i.exec(html);
    if (!m) return null;
    const src = m[1].replace(/&amp;/g, '&').trim();
    return src && !/^(about:|javascript:|data:)/i.test(src) ? src : null;
}

/** Texto de um documento do eproc: HTML direto, PDF (com OCR se preciso) ou o que a página embrulha. */
export async function textoDoDocumento(nav: NavegadorEproc, doc: DocumentoNoEvento, textoDePdf: TextoDePdf): Promise<string> {
    let baixado = await nav.baixar(doc.href);
    if (baixado.tipo === 'html') {
        const texto = textoDoHtml(baixado.texto);
        const dentro = texto.length < POUCO_TEXTO ? enderecoEmbutido(baixado.texto) : null;
        if (!dentro) return texto;
        baixado = await nav.baixar(new URL(dentro, baixado.url).toString());
        if (baixado.tipo === 'html') return textoDoHtml(baixado.texto);
    }
    if (baixado.tipo === 'pdf') return (await textoDePdf(baixado.bytes)) || '';
    return '';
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
        denuncia: await ler(den?.doc || null), denunciaNome: den?.doc.nome, denunciaDigitalizada: den?.digitalizado,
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
