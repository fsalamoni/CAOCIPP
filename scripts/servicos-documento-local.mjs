// Confere os três serviços de documento de verdade, nos contêineres locais (docs/SERVICOS_DOCUMENTOS.md):
//   docker build -t sigo-ocr servicos/ocr && docker build -t sigo-lt servicos/languagetool
//   docker run -d -p 8081:8080 sigo-lt; docker run -d -p 8082:8080 sigo-ocr
//   docker run -d -p 8083:8080 -e PORT=8080 gotenberg/gotenberg:8 gotenberg --api-port-from-env=PORT
//   npm --prefix functions-v2 run build:local
//   SIGO_SERVICO_LANGUAGETOOL=http://localhost:8081 SIGO_SERVICO_OCR=http://localhost:8082 \
//   SIGO_SERVICO_CONVERSAO=http://localhost:8083 node scripts/servicos-documento-local.mjs
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const { versaoDeLeitura, paginasDeArquivo } = req('./lib/secretaria/autos.js');
const { docParaDocx } = req('./lib/secretaria/docxExportar.js');
const { textoParaDoc } = req('./lib/secretaria/pdfDocumento.js');
const { extrairTexto } = req('./lib/laboratorio/extrair.js');
const { paraTexto } = req('./lib/shared/labAcervo.js');
const { revisarComLanguageTool } = req('./lib/shared/servicosDocumento.js');
const { PDFDocument } = req('pdf-lib');
const sharp = req('sharp');

const texto = async (pdf) => paraTexto(await extrairTexto(Buffer.from(pdf), 'application/pdf'));

// 1. Word → PDF pelo LibreOffice (Gotenberg)
const docx = await docParaDocx(textoParaDoc('Ofício número 12/2026\n\nSenhor Prefeito, encaminhamos o relatório anual.'));
const leitura = await versaoDeLeitura(docx, { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', titulo: 'Ofício' });
assert.ok(leitura && /%PDF/.test(Buffer.from(leitura).subarray(0, 8).toString()), 'veio um PDF');
assert.match(await texto(leitura), /Senhor Prefeito/);
console.log(`ok 1: Word em PDF pelo LibreOffice (${await paginasDeArquivo(docx, 'x', false, leitura)} página)`);

// 2. PDF digitalizado (só imagem) → OCR em português
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="400"><rect width="100%" height="100%" fill="white"/>
<text x="60" y="200" font-family="DejaVu Sans, sans-serif" font-size="64" fill="black">Notificação extrajudicial</text></svg>`;
const png = await sharp(Buffer.from(svg)).png().toBuffer();
const scan = await PDFDocument.create();
const img = await scan.embedPng(png);
scan.addPage([595, 842]).drawImage(img, { x: 0, y: 600, width: 595, height: 192 });
const digitalizado = Buffer.from(await scan.save());
assert.equal((await texto(digitalizado)).trim(), '', 'o PDF de teste não tem texto');
const ocr = await versaoDeLeitura(digitalizado, { mime: 'application/pdf', titulo: 'Scan' });
assert.ok(ocr, 'OCR devolveu PDF');
assert.match(await texto(ocr), /Notifica[çc][ãa]o\s+extrajudicial/i);
console.log('ok 2: PDF digitalizado ganhou texto pelo OCR');

// 3. Revisão em português
const a = await revisarComLanguageTool('Eu vai na escola amanhã. Os documento estão prontos.');
assert.ok(a.length >= 2, JSON.stringify(a));
console.log(`ok 3: revisão apontou ${a.length}: ${a.map((x) => x.mensagem).join(' | ')}`);

// 4. IA local: nomes na pseudonimização e vetores (só com SIGO_SERVICO_IA_LOCAL)
if (process.env.SIGO_SERVICO_IA_LOCAL) {
    const SG = req('./lib/shared/labSeguranca.js');
    const { aprenderNomes, vetoresLocais } = req('./lib/shared/servicosDocumento.js');
    const p = SG.novosPseudonimos();
    const frase = 'A representação de Maria Aparecida Souza, residente na Rua dos Andradas, 1234, em Porto Alegre, contra a Prefeitura de Canoas, CPF 123.456.789-09.';
    await aprenderNomes(p, [frase]);
    const ps = SG.pseudonimizar(frase, p);
    assert.ok(!/Maria|Andradas|123\.456/.test(ps), ps);
    assert.match(ps, /Porto Alegre/, 'cidade e órgão público ficam');
    assert.equal(SG.restaurar(ps, p), frase);
    console.log(`ok 4: pseudonimização com nomes: ${ps}`);
    const [q, locacao, aluguel, sessao] = await vetoresLocais(['contrato de aluguel', 'locação de imóvel para a sede', 'aluguel do prédio da promotoria', 'sessão de julgamento do colegiado'], 'passage');
    const cos = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
    assert.equal(q.length, 384);
    assert.ok(cos(q, aluguel) > cos(q, sessao) && cos(q, locacao) > cos(q, sessao), 'aluguel perto de locação, longe de sessão');
    console.log(`ok 5: vetores e5 (384): aluguel×locação ${cos(q, locacao).toFixed(3)}, aluguel×sessão ${cos(q, sessao).toFixed(3)}`);
}
