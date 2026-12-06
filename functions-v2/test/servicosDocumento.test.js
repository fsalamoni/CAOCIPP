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

test('nomes na pseudonimização: troca, volta e cuidados', () => {
    const SG = require('../lib/shared/labSeguranca');
    const p = SG.novosPseudonimos();
    SG.registrarNomes(p, [
        { tipo: 'PESSOA', texto: 'Maria Aparecida Souza' }, { tipo: 'PESSOA', texto: 'Maria' }, { tipo: 'PESSOA', texto: 'Jo' },
        { tipo: 'PESSOA', texto: 'josé' }, { tipo: 'ENDERECO', texto: 'Rua dos Andradas, 1234' }, { tipo: 'ENDERECO', texto: '1234' },
        { tipo: 'ORG', texto: 'Prefeitura de Canoas' }, { tipo: 'PESSOA', texto: '[NOME_1]' },
    ]);
    assert.deepEqual([...p.nomes.keys()].sort(), ['Maria', 'Maria Aparecida Souza', 'Rua dos Andradas, 1234']);
    const t = SG.pseudonimizar('Maria Aparecida Souza mora na Rua dos Andradas, 1234; Maria ligou. Mariana não. CPF 123.456.789-09. Lei 1234.', p);
    // Os mais longos são trocados primeiro (o endereço tem 22 letras, o nome completo 21).
    assert.equal(t, '[NOME_3] mora na [END_2]; [NOME_4] ligou. Mariana não. CPF [CPF_1]. Lei 1234.');
    assert.equal(SG.restaurar('Resposta a [NOME_3], em [END_2].', p), 'Resposta a Maria Aparecida Souza, em Rua dos Andradas, 1234.');
    assert.equal(SG.pseudonimizar('de novo Maria Aparecida Souza', p), 'de novo [NOME_3]', 'mesma marca no turno');
});

test('anonimização sem volta: nomes, endereços e documentos', () => {
    const SG = require('../lib/shared/labSeguranca');
    const r = SG.anonimizarTexto('João Silva (CPF 123.456.789-09) pediu; João Silva mora na Av. Ipiranga, 50.', [
        { tipo: 'PESSOA', texto: 'João Silva' }, { tipo: 'ENDERECO', texto: 'Av. Ipiranga, 50' }, { tipo: 'LOCAL', texto: 'Porto Alegre' },
    ]);
    assert.equal(r.texto, '[nome removido] (CPF [CPF removido]) pediu; [nome removido] mora na [endereço removido].');
    assert.deepEqual(r.tipos.sort(), ['CPF', 'endereço', 'nome']);
    assert.equal(SG.anonimizarTexto('sem nada').texto, 'sem nada');
});

test('IA local: nomes aprendidos uma vez por texto e vetores e5', async (t) => {
    const S2 = require('../lib/shared/servicosDocumento');
    const SG = require('../lib/shared/labSeguranca');
    const pedidos = [];
    const srv = http.createServer((req, res) => {
        const partes = [];
        req.on('data', (c) => partes.push(c));
        req.on('end', () => {
            const corpo = JSON.parse(Buffer.concat(partes).toString());
            pedidos.push({ url: req.url, corpo });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            if (req.url === '/nomes') return res.end(JSON.stringify({ entidades: [{ tipo: 'PESSOA', texto: 'Ana Lúcia Ferreira', inicio: 0, fim: 18 }] }));
            return res.end(JSON.stringify({ vetores: corpo.textos.map(() => [0.6, 0.8]) }));
        });
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    t.after(() => { srv.close(); delete process.env.SIGO_SERVICO_IA_LOCAL; });
    process.env.SIGO_SERVICO_IA_LOCAL = `http://127.0.0.1:${srv.address().port}`;

    const p = SG.novosPseudonimos();
    await S2.aprenderNomes(p, ['Ana Lúcia Ferreira depôs.', 'Ana Lúcia Ferreira depôs.', '']);
    await S2.aprenderNomes(p, ['Ana Lúcia Ferreira depôs.']);
    assert.equal(pedidos.length, 1, 'o mesmo texto não vai duas vezes');
    assert.equal(SG.pseudonimizar('Ana Lúcia Ferreira depôs.', p), '[NOME_1] depôs.');
    await S2.aprenderNomes(null, ['x']);

    const v = await S2.vetoresLocais(Array.from({ length: 40 }, (_, i) => `t${i}`), 'passage');
    assert.equal(v.length, 40);
    assert.deepEqual(pedidos.filter((x) => x.url === '/vetores').map((x) => [x.corpo.textos.length, x.corpo.tipo]), [[32, 'passage'], [8, 'passage']]);
});

test('vetor local: escolha reconhecida e config aceita', () => {
    const T = require('../lib/shared/labTrechos');
    assert.equal(T.ehVetorLocal({ provedor: 'sigo', modelo: 'multilingual-e5-small' }), true);
    assert.equal(T.ehVetorLocal({ provedor: 'openai', modelo: 'multilingual-e5-small' }), false);
    assert.deepEqual(T.configVetoresLimpa({ ativo: T.VETOR_LOCAL }).ativo, T.VETOR_LOCAL);
    assert.deepEqual(T.ajustarVetor(Array(384).fill(1 / Math.sqrt(384)), 'multilingual-e5-small').length, 384);
});

test('serviço fora do ar: o Word cai na conversão própria', async () => {
    process.env.SIGO_SERVICO_CONVERSAO = 'http://127.0.0.1:9'; // porta fechada
    try {
        assert.equal(await S.pdfPelaConversao(Buffer.from('x'), DOCX), null);
        assert.equal(await S.pdfComOcr(Buffer.from('x')), null, 'OCR sem endereço (fora das Functions): null');
    } finally { delete process.env.SIGO_SERVICO_CONVERSAO; }
});
