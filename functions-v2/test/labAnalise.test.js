// Laboratório, etapa 4: IA no acervo. Regras puras, imagens de PDF digitalizado e formato das mensagens com imagem.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/shared/labAnalise');
const ia = require('../lib/laboratorio/ia');

const tax = { tipos: ['Parecer', 'Ofício'], areas: ['Saúde'], assuntos: ['Dano ao erário'], naturezas: ['Extrajudicial'] };

test('taxonomia: padrão quando ausente; limpa e sem repetir', () => {
    assert.ok(A.taxonomiaLimpa(undefined).tipos.includes('Parecer'));
    assert.deepEqual(A.taxonomiaLimpa({ tipos: [' Parecer ', 'Parecer', ''], areas: [], assuntos: [], naturezas: [] }).tipos, ['Parecer']);
});

test('configuração: sem modelo escolhido, o passo não existe', () => {
    assert.deepEqual(A.configIALimpa({}), { leitura: null, analise: null, leitura_reservas: [], analise_reservas: [], pontos: false, automatico: false, lote: false });
    // 6.64: reservas sem o principal, sem repetidas, até 2; sem principal, nenhuma.
    const M = (modelo) => ({ provedor: 'openai', modelo });
    assert.deepEqual(A.configIALimpa({ analise: M('a'), analise_reservas: [M('a'), M('b'), M('b'), { provedor: '!' }, M('c'), M('d')] }).analise_reservas, [M('b'), M('c')]);
    assert.deepEqual(A.configIALimpa({ leitura_reservas: [M('b')] }).leitura_reservas, []);
    assert.deepEqual(A.filaDeModelos(M('a'), [M('b')]), [M('a'), M('b')]);
    assert.deepEqual(A.filaDeModelos(null, [M('b')]), []);
    assert.deepEqual(A.configIALimpa({ analise: { provedor: 'openai', modelo: 'gpt-4o' }, pontos: true }).analise, { provedor: 'openai', modelo: 'gpt-4o' });
    assert.equal(A.configIALimpa({ analise: { provedor: 'Open AI!', modelo: 'x' } }).analise, null);
});

test('pedido: corta pelo contexto do modelo e diz que cortou', () => {
    const r = A.pedidoAnalise({ titulo: 'T', texto: 'x'.repeat(50_000), taxonomia: tax, pontos: false, limite: 12_000 });
    assert.ok(r.cortado);
    assert.match(r.conteudo, /só o início, 12000 de 50000/);
    assert.doesNotMatch(r.conteudo, /pessoas/);
    assert.match(A.pedidoAnalise({ titulo: 'T', texto: 'curto', taxonomia: tax, pontos: true, limite: 12_000 }).conteudo, /pessoas/);
    assert.equal(A.limiteCaracteres(undefined), 78_000);
    assert.equal(A.limiteCaracteres(1_000_000), 366_000);
});

test('resposta: aceita bloco de código; fora da taxonomia vira null; sem JSON é erro', () => {
    const r = A.lerAnalise('Claro!\n```json\n{"classificacao":{"tipo":"parecer","area":"Educação"},"ementa":{"numero":12,"data":"30/11/2026","palavras_chave":["a","",3]},"pontos":{"pessoas":[{"nome":"Fulano","papel":"Prefeito"},{"papel":"x"}]}}\n```', tax, true);
    assert.equal(r.classificacao.tipo, 'Parecer');
    assert.equal(r.classificacao.area, null);
    assert.equal(r.ementa.numero, '12');
    assert.equal(r.ementa.data, '');
    assert.deepEqual(r.ementa.palavras_chave, ['a', '3']);
    assert.deepEqual(r.pontos.pessoas, [{ nome: 'Fulano', papel: 'Prefeito' }]);
    assert.equal(A.lerAnalise('{"ementa":{}}', tax, false).pontos, null);
    assert.throws(() => A.lerAnalise('não sei', tax, false), A.InvalidoAnalise);
});

test('revisão: o revisado fica; classificação só com valores da taxonomia', () => {
    const rev = { tipo: 'Ofício', revisado: { por: 'Ana' } };
    assert.equal(A.manterRevisado(rev, { tipo: 'Parecer' }), rev);
    assert.deepEqual(A.manterRevisado({ tipo: 'Ofício' }, { tipo: 'Parecer' }), { tipo: 'Parecer' });
    assert.deepEqual(A.revisaoLimpa('classificacao', { tipo: 'Parecer', area: '' }, tax), { tipo: 'Parecer', area: null, assunto: null, natureza: null });
    assert.throws(() => A.revisaoLimpa('classificacao', { tipo: 'Inventado' }, tax), A.InvalidoAnalise);
    assert.equal(A.revisaoLimpa('ementa', { sintese: ' ok ', palavras_chave: ['x'] }, tax).sintese, 'ok');
});

test('estimativa e PDF digitalizado', () => {
    assert.ok(A.pdfSemTexto(30, 3));
    assert.ok(!A.pdfSemTexto(3000, 3));
    const so = A.estimarBrl({ caracteres: 35_000, paginasImagem: 0, analise: { entrada: 1, saida: 2 }, leitura: null, pontos: false, dolar: 5 });
    // (10.000 + 900) tokens × US$ 1/M + 1.500 × US$ 2/M = US$ 0,0139 → R$ 0,0695
    assert.equal(so, 0.0695);
    assert.equal(A.estimarBrl({ caracteres: 10, paginasImagem: 0, analise: null, leitura: null, pontos: false, dolar: 5 }), 0);
    assert.ok(A.estimarBrl({ caracteres: 0, paginasImagem: 2, analise: null, leitura: { entrada: 1, saida: 1 }, pontos: false, dolar: 5 }) > 0);
});

test('mensagem com imagem no formato de cada API', () => {
    const c = [{ tipo: 'texto', texto: 'leia' }, { tipo: 'imagem', mime: 'image/jpeg', base64: 'AAA' }];
    assert.deepEqual(ia.conteudoPara('openai', c)[1], { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAA' } });
    assert.deepEqual(ia.conteudoPara('anthropic', c)[1], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAA' } });
    assert.equal(ia.conteudoPara('openai', 'só texto'), 'só texto');
});

test('imagens de PDF digitalizado (JPEG por página) e de imagem solta', async () => {
    const sharp = require('sharp');
    const { PDFDocument } = require('pdf-lib');
    const { imagensDoArquivo } = require('../lib/laboratorio/analise');
    const jpg = await sharp({ create: { width: 400, height: 500, channels: 3, background: '#fff' } }).jpeg().toBuffer();
    const pdf = await PDFDocument.create();
    const img = await pdf.embedJpg(jpg);
    for (let i = 0; i < 2; i++) pdf.addPage([400, 500]).drawImage(img, { x: 0, y: 0, width: 400, height: 500 });
    pdf.addPage([400, 500]);
    assert.equal((await imagensDoArquivo(Buffer.from(await pdf.save()), 'application/pdf')).length, 2);
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).png().toBuffer();
    assert.equal((await imagensDoArquivo(png, 'image/png')).length, 1);
    assert.deepEqual(await imagensDoArquivo(Buffer.from('x'), 'text/plain'), []);
});
