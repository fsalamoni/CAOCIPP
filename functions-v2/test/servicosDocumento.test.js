const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const S = require('../lib/shared/servicosDocumento');
const { versaoDeLeitura, paginasDeArquivo, pdfTemTexto } = require('../lib/secretaria/autos');

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function pdf(paginas, texto) {
    const d = await PDFDocument.create();
    const f = texto ? await d.embedFont(StandardFonts.Helvetica) : null;
    for (let i = 0; i < paginas; i++) {
        const p = d.addPage([595, 842]);
        if (texto) p.drawText(texto, { x: 50, y: 700, size: 14, font: f });
    }
    return Buffer.from(await d.save());
}

test('endereço do serviço: só https de *.run.app ou http local', () => {
    assert.equal(S.urlValida('https://sigo-ocr-123.southamerica-east1.run.app/'), 'https://sigo-ocr-123.southamerica-east1.run.app');
    assert.equal(S.urlValida('http://localhost:8082'), 'http://localhost:8082');
    assert.equal(S.urlValida('https://exemplo.com'), null);
    assert.equal(S.urlValida('http://sigo-ocr.run.app'), null);
    assert.equal(S.urlValida('https://x.run.app.exemplo.com'), null);
    assert.equal(S.urlValida(''), null);
});

test('apontamentos do LanguageTool: só o que a tela usa', () => {
    const a = S.apontamentosDe({ matches: [
        { offset: 3, length: 4, message: 'Erro', replacements: [{ value: 'vou' }, { value: 'x'.repeat(300) }], rule: { id: 'R1', issueType: 'grammar' } },
        { offset: 0, length: 0, message: 'vazio' },
    ] });
    assert.deepEqual(a, [{ inicio: 3, tamanho: 4, mensagem: 'Erro', sugestoes: ['vou'], regra: 'R1', tipo: 'grammar' }]);
});

test('com os serviços no ar: Word pelo LibreOffice, digitalizado com OCR, folhas pela leitura', async (t) => {
    const convertido = await pdf(3, 'convertido');
    const comTexto = await pdf(1, 'reconhecido');
    const pedidos = [];
    const srv = http.createServer((req, res) => {
        const partes = [];
        req.on('data', (c) => partes.push(c));
        req.on('end', () => {
            pedidos.push({ url: req.url, tipo: req.headers['content-type'] || '', auth: req.headers.authorization });
            if (req.url === '/forms/libreoffice/convert') { res.writeHead(200, { 'Content-Type': 'application/pdf' }); return res.end(convertido); }
            if (req.url === '/ocr') { res.writeHead(200, { 'Content-Type': 'application/pdf' }); return res.end(comTexto); }
            if (req.url === '/v2/check') {
                const corpo = new URLSearchParams(Buffer.concat(partes).toString());
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ matches: [{ offset: 0, length: 6, message: `idioma ${corpo.get('language')}`, replacements: [], rule: { id: 'X' } }] }));
            }
            res.writeHead(404); res.end();
        });
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    t.after(() => { srv.close(); for (const n of ['CONVERSAO', 'OCR', 'LANGUAGETOOL']) delete process.env[`SIGO_SERVICO_${n}`]; });
    const base = `http://127.0.0.1:${srv.address().port}`;
    for (const n of ['CONVERSAO', 'OCR', 'LANGUAGETOOL']) process.env[`SIGO_SERVICO_${n}`] = base;

    const v = await versaoDeLeitura(Buffer.from('docx de mentira'), { mime: DOCX, titulo: 'Ofício' });
    assert.equal(Buffer.compare(Buffer.from(v), convertido), 0, 'leitura do Word vem do LibreOffice');
    assert.match(pedidos[0].tipo, /^multipart\/form-data/);
    assert.equal(pedidos[0].auth, undefined, 'local vai sem token');
    assert.equal(await paginasDeArquivo(Buffer.from('docx'), DOCX, false, v), 3, 'folhas contam a leitura');

    const digitalizado = await pdf(1, null);
    assert.equal(await pdfTemTexto(digitalizado), false);
    const lido = await versaoDeLeitura(digitalizado, { mime: 'application/pdf', titulo: 'Scan' });
    assert.equal(Buffer.compare(Buffer.from(lido), comTexto), 0, 'digitalizado ganha o texto do OCR');

    const n = pedidos.length;
    await versaoDeLeitura(await pdf(1, 'ja tem texto'), { mime: 'application/pdf', titulo: 'Texto' });
    assert.equal(pedidos.length, n, 'PDF com texto não vai ao OCR');

    assert.deepEqual((await S.revisarComLanguageTool('Eu vai')).map((a) => a.mensagem), ['idioma pt-BR']);
});

test('serviço fora do ar: o Word cai na conversão própria', async () => {
    process.env.SIGO_SERVICO_CONVERSAO = 'http://127.0.0.1:9'; // porta fechada
    try {
        assert.equal(await S.pdfPelaConversao(Buffer.from('x'), DOCX), null);
        assert.equal(await S.pdfComOcr(Buffer.from('x')), null, 'OCR sem endereço (fora das Functions): null');
    } finally { delete process.env.SIGO_SERVICO_CONVERSAO; }
});
