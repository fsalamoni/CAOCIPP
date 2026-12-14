// Despacho de devolução em Word, preenchido no modelo .docx do órgão (14/12/2026; docs/ANALISE_PRELIMINAR.md 14.2).
// Todos os nomes, números e lugares abaixo são FICTÍCIOS.
const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const D = require('../lib/laboratorio/devolucaoDocx');
const T = require('../lib/shared/labApoioTriagem');

const VALORES = {
    pgea: '00000.000.000/2099',
    origem: 'Promotoria de Justiça de Cidade Fictícia',
    vocativo: 'Senhora Promotora de Justiça:',
    pedido: 'Solicito análise fictícia do expediente.\nSem mais para o momento.',
    trecho_pedido: 'análise fictícia do expediente',
    procedimento: 'do Inquérito Civil',
    assinatura: 'Pessoa Fictícia\nPromotor de Justiça Coordenador\nCentro de Apoio Fictício.',
    orgao: 'Órgão Fictício',
};
const W = (s) => `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${s}</w:body></w:document>`;
async function docxCom(corpo) {
    const z = new JSZip();
    z.file('[Content_Types].xml', '<Types/>');
    z.file('word/document.xml', W(corpo));
    return z.generateAsync({ type: 'nodebuffer' });
}
const paragrafos = (xml) => xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || [];
const textoP = (p) => (p.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('');

test('modelo padrão: campos do CAOCIPP, sem nome de pessoa, página do arquivo original', async () => {
    const buf = D.modeloPadraoDocx();
    assert.deepEqual(await D.camposDoDocx(buf), ['pgea', 'origem', 'vocativo', 'pedido', 'trecho_pedido', 'procedimento', 'assinatura']);
    assert.deepEqual(await D.conferirModeloDocx(buf), await D.camposDoDocx(buf));
    const z = await JSZip.loadAsync(buf);
    const doc = await z.file('word/document.xml').async('string');
    // A4, margens 4/2/2/3 cm, cabeçalho e rodapé do modelo.
    assert.match(doc, /<w:pgSz w:w="11906" w:h="16838"\/>/);
    assert.match(doc, /<w:pgMar w:top="2268" w:right="1134" w:bottom="1134" w:left="1701"/);
    assert.ok(z.file('word/header1.xml') && z.file('word/footer1.xml') && z.file('word/media/image1.png'));
    const core = await z.file('docProps/core.xml').async('string');
    // Sem nome de pessoa: autor do arquivo é o SIGO e a assinatura é só o campo, logo depois de "Atenciosamente".
    assert.match(core, /<dc:creator>SIGO<\/dc:creator>[\s\S]*<cp:lastModifiedBy>SIGO<\/cp:lastModifiedBy>/);
    const fim = paragrafos(doc).map(textoP).filter(Boolean).slice(-2);
    assert.deepEqual(fim, ['Permanecemos à disposição. Atenciosamente,', '{{assinatura}}']);
});

test('preenche o modelo sem mexer na formatação: citação, itálico e assinatura como no órgão', async () => {
    const { docx, texto, faltam } = await D.preencherDocx(D.modeloPadraoDocx(), VALORES);
    assert.deepEqual(faltam, []);
    const z = await JSZip.loadAsync(docx);
    const doc = await z.file('word/document.xml').async('string');
    assert.doesNotMatch(doc, /\{\{/);
    const ps = paragrafos(doc);
    // O pedido em dois parágrafos, os dois em citação (recuo de 4 cm, corpo 10).
    const ped = ps.filter((p) => /Solicito análise fictícia|Sem mais para o momento/.test(textoP(p)));
    assert.equal(ped.length, 2);
    for (const p of ped) { assert.match(p, /<w:ind w:left="2268"\/>/); assert.match(p, /<w:sz w:val="20"\/>/); }
    // O trecho entre aspas, em itálico.
    const caso = ps.find((p) => textoP(p).startsWith('No caso concreto'));
    assert.match(caso, /<w:i\/>(?:(?!<\/w:r>)[\s\S])*análise fictícia do expediente/);
    assert.match(textoP(caso), /“análise fictícia do expediente”, acompanhado de cópia integral do Inquérito Civil\.$/);
    // Assinatura: o nome em negrito, cargo e órgão sem.
    const ass = ps.slice(-3);
    assert.deepEqual(ass.map(textoP), ['Pessoa Fictícia', 'Promotor de Justiça Coordenador', 'Centro de Apoio Fictício.']);
    assert.match(ass[0], /<w:b\/>/);
    assert.doesNotMatch(ass[1], /<w:b\/>/);
    // A página é a mesma do modelo.
    assert.match(doc, /<w:pgMar w:top="2268" w:right="1134" w:bottom="1134" w:left="1701"/);
    // O texto da tela é o do Word, e o mesmo do modelo em texto (MODELO_DEVOLUCAO_PADRAO).
    assert.match(texto, /^CENTRO DE APOIO OPERACIONAL CÍVEL E DO PATRIMÔNIO PÚBLICO\n\nPGEA nº 00000\.000\.000\/2099\n\nSolicitante: Promotoria de Justiça de Cidade Fictícia\./);
    assert.match(texto, /\n1\. Trata-se de consulta apresentada a este CAOPP nos seguintes termos:\n/);
    const semVazias = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    assert.equal(semVazias(texto), semVazias(T.preencherDevolucao(T.MODELO_DEVOLUCAO_PADRAO, VALORES).texto));
});

test('campo sem valor sai entre colchetes e entra na lista do que falta', async () => {
    const { texto, faltam } = await D.preencherDocx(D.modeloPadraoDocx(), { ...VALORES, assinatura: '', pgea: '' });
    assert.deepEqual(faltam, ['pgea', 'assinatura']);
    assert.match(texto, /PGEA nº \[número do PGEA\]/);
    assert.match(texto, /\[assinatura \(nome, cargo e órgão de quem assina\)\]$/);
});

test('modelo do órgão: campo partido em vários trechos do Word, campo desconhecido e arquivo que não é Word', async () => {
    const partido = await docxCom('<w:p><w:r><w:t>Pedido: {{pe</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>dido}} fim</w:t></w:r></w:p><w:p><w:r><w:t>{{origem}}</w:t></w:r></w:p>');
    const r = await D.preencherDocx(partido, { pedido: 'X fictício', origem: 'PJ Fictícia' });
    assert.equal(r.texto, 'Pedido: X fictício fim\nPJ Fictícia');
    assert.deepEqual(await D.conferirModeloDocx(partido), ['pedido', 'origem']);
    await assert.rejects(D.conferirModeloDocx(await docxCom('<w:p><w:r><w:t>{{pedido}} {{cidade}}</w:t></w:r></w:p>')), /\{\{cidade\}\}/);
    await assert.rejects(D.conferirModeloDocx(await docxCom('<w:p><w:r><w:t>sem campos</w:t></w:r></w:p>')), /\{\{pedido\}\}/);
    await assert.rejects(D.conferirModeloDocx(Buffer.from('não é zip')), /Word/);
});

test('valores da devolução: pedido sem aspas e procedimento sem o número, como nos despachos', () => {
    const e = { ...T.lerEnquadramento('{"cenario":"devolucao","pedido_literal":"“Analise o caso fictício”","procedimento_origem":"do Inquérito Civil nº 0000.000.000/2099"}') };
    const v = T.valoresDevolucao(e, {}, T.configTriagem(null), '');
    assert.equal(v.pedido, 'Analise o caso fictício');
    assert.equal(v.procedimento, 'do Inquérito Civil');
});
