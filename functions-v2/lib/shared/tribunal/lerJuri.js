"use strict";
// ============================================================================
// Leitura de um júri no eproc logado — a rotina que o Conector de PC e a
// extensão do navegador rodam no computador da pessoa. Não sabe COMO o
// navegador é controlado: recebe um `NavegadorEproc` (CDP no Conector, a
// própria aba na extensão) e uma função que tira texto de PDF (com OCR, se o
// computador tiver). Devolve a proposta com trecho-fonte; o SIGO valida de novo.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.ErroLeitura = void 0;
exports.enderecoEmbutido = enderecoEmbutido;
exports.textoDoDocumento = textoDoDocumento;
exports.lerJuri = lerJuri;
const eprocProcesso_1 = require("./eprocProcesso");
const juriFechamento_1 = require("./juriFechamento");
/** Erro de leitura que vai para o SIGO como "erro" do júri (a pessoa vê o motivo). */
class ErroLeitura extends Error {
}
exports.ErroLeitura = ErroLeitura;
const POUCO_TEXTO = 300;
/** Página que só embrulha o documento (iframe/embed/object): o endereço de dentro. */
function enderecoEmbutido(html) {
    const m = /<(?:iframe|embed|frame)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(html)
        || /<object\b[^>]*\bdata\s*=\s*["']([^"']+)["']/i.exec(html);
    if (!m)
        return null;
    const src = m[1].replace(/&amp;/g, '&').trim();
    return src && !/^(about:|javascript:|data:)/i.test(src) ? src : null;
}
/** Texto de um documento do eproc: HTML direto, PDF (com OCR se preciso) ou o que a página embrulha. */
async function textoDoDocumento(nav, doc, textoDePdf) {
    let baixado = await nav.baixar(doc.href);
    if (baixado.tipo === 'html') {
        const texto = (0, eprocProcesso_1.textoDoHtml)(baixado.texto);
        const dentro = texto.length < POUCO_TEXTO ? enderecoEmbutido(baixado.texto) : null;
        if (!dentro)
            return texto;
        baixado = await nav.baixar(new URL(dentro, baixado.url).toString());
        if (baixado.tipo === 'html')
            return (0, eprocProcesso_1.textoDoHtml)(baixado.texto);
    }
    if (baixado.tipo === 'pdf')
        return (await textoDePdf(baixado.bytes)) || '';
    return '';
}
/**
 * Lê um júri: abre o processo, confere que é o processo pedido, acha a sessão
 * da data do júri e lê só os documentos a partir dela (nunca a pronúncia).
 */
async function lerJuri(nav, item, leitor, textoDePdf) {
    const html = await nav.abrirProcesso(item.numero_processo);
    if (!(0, eprocProcesso_1.paginaDoProcesso)(html, item.numero_processo)) {
        throw new ErroLeitura('A página aberta não é a deste processo (a pesquisa não achou ou abriu outra tela).');
    }
    const lido = (0, eprocProcesso_1.lerEventosDoProcesso)(html, leitor.seletores);
    if (!lido.achouTabela)
        throw new ErroLeitura('A tabela de eventos não apareceu na página do processo (confira os identificadores da tela na configuração).');
    if (!lido.eventos.length)
        throw new ErroLeitura('O processo abriu, mas nenhum evento foi lido.');
    const sessao = (0, juriFechamento_1.sessaoDoJuri)(lido.eventos, item.data_juri, leitor.regras);
    const { ata, sentenca } = (0, juriFechamento_1.documentosDoJulgamento)(lido.eventos, sessao, leitor.regras);
    const den = (0, juriFechamento_1.documentoDaDenuncia)(lido.eventos, leitor.regras);
    const ler = async (d) => (d ? textoDoDocumento(nav, d, textoDePdf) : null);
    const textos = {
        ata: await ler(ata), ataNome: ata === null || ata === void 0 ? void 0 : ata.nome,
        sentenca: await ler(sentenca), sentencaNome: sentenca === null || sentenca === void 0 ? void 0 : sentenca.nome,
        denuncia: await ler((den === null || den === void 0 ? void 0 : den.doc) || null), denunciaNome: den === null || den === void 0 ? void 0 : den.doc.nome, denunciaDigitalizada: den === null || den === void 0 ? void 0 : den.digitalizado,
    };
    const proposta = (0, juriFechamento_1.propostaDoJuri)(item.data_juri, lido.eventos, textos, leitor.regras);
    if (lido.faltamEventos)
        proposta.avisos.push('A página não mostrou todos os eventos (falta o Evento 1): a matéria pode não ter sido lida.');
    return proposta;
}
//# sourceMappingURL=lerJuri.js.map