// Laboratório, etapa 3: acervo básico (sem IA). Regras puras e extração de texto.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/shared/labAcervo');
const { conteudoConfere } = require('../lib/shared/arquivo');
const X = require('../lib/laboratorio/extrair');

test('tipos: extensão vira mime; categoria para o filtro', () => {
    assert.equal(A.mimeDoNome('Parecer.PDF'), 'application/pdf');
    assert.equal(A.mimeDoNome('a.exe'), '');
    assert.equal(A.categoria('application/vnd.ms-excel'), 'planilha');
    assert.equal(A.categoria('image/webp'), 'imagem');
    assert.equal(A.categoria('application/rtf'), 'texto');
});

test('conteúdo confere com o tipo (novos tipos do acervo, antigos iguais)', () => {
    assert.ok(conteudoConfere(Buffer.from('{\\rtf1 ola}'), 'application/rtf'));
    assert.ok(!conteudoConfere(Buffer.from('MZ\x90\x00'), 'application/rtf'));
    assert.ok(conteudoConfere(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 '), 'image/webp'));
    assert.ok(conteudoConfere(Buffer.from('# título\n'), 'text/markdown'));
    assert.ok(!conteudoConfere(Buffer.from([0x41, 0, 0x42]), 'text/csv'));
    assert.ok(conteudoConfere(Buffer.from('PK\x03\x04'), 'application/zip'));
    assert.ok(!conteudoConfere(Buffer.from('MZ'), 'application/pdf'));
});

test('busca: termos sem acento, sem palavras vazias; consulta põe o mais longo primeiro', () => {
    const t = A.termosDe('Ação de improbidade administrativa — Município de São José, 2026');
    assert.ok(t.includes('acao') && t.includes('improbidade') && t.includes('municipio') && t.includes('2026'));
    assert.ok(!t.includes('de'));
    assert.deepEqual(A.termosDaBusca('ANPC improbidade'), ['improbidade', 'anpc']);
    assert.match(A.trechoCom('Lorem ipsum. O acordo de não persecução foi firmado.', ['persecucao']), /persecução/);
});

test('acesso: órgão, pessoas e restrito; curador e quem enviou sempre veem', () => {
    const doc = (modo, uids = []) => ({ acesso: { modo, uids }, enviado_por_uid: 'dono' });
    assert.ok(A.podeVer(doc('orgao'), { uid: 'x', curador: false }));
    assert.ok(!A.podeVer(doc('restrito'), { uid: 'x', curador: false }));
    assert.ok(A.podeVer(doc('restrito'), { uid: 'dono', curador: false }));
    assert.ok(A.podeVer(doc('restrito'), { uid: 'x', curador: true }));
    assert.ok(A.podeVer(doc('pessoas', ['x']), { uid: 'x', curador: false }));
    assert.ok(!A.podeVer(doc('pessoas', ['y']), { uid: 'x', curador: false }));
    assert.throws(() => A.acessoLimpo({ modo: 'pessoas', uids: [] }), A.InvalidoAcervo);
    assert.deepEqual(A.acessoLimpo({ modo: 'qualquer' }), { modo: 'orgao', uids: [] });
});

test('metadados e configuração limpos', () => {
    assert.deepEqual(A.etiquetasLimpas([' ANPC ', 'ANPC', '', 'contratos']), ['ANPC', 'contratos']);
    assert.equal(A.dataLimpa(''), null);
    assert.throws(() => A.dataLimpa('31/12/2026'), A.InvalidoAcervo);
    assert.deepEqual(A.configAcervo({ max_mb: 500, lixeira_dias: 0 }), { max_mb: 50, acesso_padrao: 'orgao', lixeira_dias: 30 });
    const dia = 86_400_000;
    assert.ok(A.lixeiraVencida(new Date(Date.now() - 31 * dia), 30));
    assert.ok(!A.lixeiraVencida(new Date(Date.now() - 29 * dia), 30));
    assert.equal(A.nomeSeguro('a/b:c?.pdf'), 'a_b_c_.pdf');
});

test('texto estruturado: blocos, Markdown e texto simples', () => {
    const t = A.textoEmBlocos('# Ementa\n\nPrimeiro parágrafo.\n\n\nSegundo.');
    assert.deepEqual(t.paginas[0].blocos.map((b) => b.t), ['h', 'p', 'p']);
    assert.match(A.paraMarkdown(t), /^<!-- página 1 -->\n\n# Ementa/);
    assert.equal(A.paraTexto(t), 'Ementa\n\nPrimeiro parágrafo.\n\nSegundo.');
    assert.ok(A.textoVazio({ versao: 2, paginas: [{ n: 1, blocos: [] }] }));
    assert.equal(A.rtfParaTexto('{\\rtf1\\ansi {\\*\\generator X}Ol\\\'e1\\par mundo}'), 'Olá\n\nmundo');
});

test('extração: texto, HTML, CSV, Word (árvore do editor) e imagem sem texto', async () => {
    const txt = await X.extrairTexto(Buffer.from('Linha um\n\nLinha dois'), 'text/plain');
    assert.equal(txt.paginas[0].blocos.length, 2);
    const html = await X.extrairTexto(Buffer.from('<h1>Título</h1><script>x()</script><p>Corpo do texto</p>'), 'text/html');
    assert.match(A.paraTexto(html), /Título[\s\S]*Corpo do texto/);
    assert.doesNotMatch(A.paraTexto(html), /x\(\)/);
    const csv = await X.extrairTexto(Buffer.from('nome,valor\nA,1\n'), 'text/csv');
    assert.match(A.paraTexto(csv), /nome \| valor/);
    assert.equal(await X.extrairTexto(Buffer.from([0x89, 0x50]), 'image/png'), null);
    const blocos = X.blocosDoDoc({ type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Parecer' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Texto ' }, { type: 'text', text: 'corrido' }] },
        { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }, { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] }] }] },
    ] });
    assert.deepEqual(blocos, [{ t: 'h', texto: 'Parecer', nivel: 1 }, { t: 'p', texto: 'Texto corrido' }, { t: 'tabela', texto: 'a | b' }]);
});

test('extração de PDF e planilha reais (pdf-lib e xlsx)', async () => {
    const { PDFDocument, StandardFonts } = require('pdf-lib');
    const pdf = await PDFDocument.create();
    const fonte = await pdf.embedFont(StandardFonts.Helvetica);
    for (const t of ['Primeira pagina', 'Segunda pagina']) pdf.addPage().drawText(t, { x: 50, y: 700, font: fonte, size: 14 });
    const p = await X.extrairTexto(Buffer.from(await pdf.save()), 'application/pdf');
    assert.equal(p.paginas.length, 2);
    assert.match(p.paginas[1].blocos[0].texto, /Segunda/);
    const XLSX = require('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Contrato', 'Valor'], ['12/2026', 1000]]), 'Contratos');
    const s = await X.extrairTexto(XLSX.write(wb, { type: 'buffer', bookType: 'ods' }), 'application/vnd.oasis.opendocument.spreadsheet');
    assert.equal(s.paginas[0].blocos[0].texto, 'Contratos');
    assert.match(s.paginas[0].blocos[1].texto, /12\/2026 \| 1000/);
});
