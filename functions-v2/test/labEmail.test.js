const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const { lerEml, lerMsg, linhasDoEmail, palavraDeCabecalho } = require('../lib/shared/labEmail');
const { extrairTexto, blocosDoDoc } = require('../lib/laboratorio/extrair');
const { paraMarkdown, paraTexto, cabecalhoMd, mimeDoNome, categoria, limparTexto } = require('../lib/shared/labAcervo');

const EML = [
    'From: =?utf-8?B?TWFyaWEgSm9zw6k=?= <maria@mprs.mp.br>',
    'To: Promotoria de Canoas <canoas@mprs.mp.br>',
    'Subject: =?iso-8859-1?Q?Of=EDcio_n=BA_15/2024_-_transporte?=',
    ' =?iso-8859-1?Q?_escolar?=',
    'Date: Tue, 12 Mar 2024 14:30:00 -0300',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="lim1"',
    '',
    '--lim1',
    'Content-Type: multipart/alternative; boundary="lim2"',
    '',
    '--lim2',
    'Content-Type: text/plain; charset="iso-8859-1"',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    'Senhor Promotor,',
    '',
    'Segue o of=EDcio sobre o transporte escolar do munic=EDpio, com prazo de =',
    '10 dias.',
    '--lim2',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p>versão html</p>',
    '--lim2--',
    '--lim1',
    'Content-Type: application/pdf; name="oficio 15.pdf"',
    'Content-Disposition: attachment; filename*=utf-8\'\'of%C3%ADcio%2015.pdf',
    'Content-Transfer-Encoding: base64',
    '',
    'JVBERi0xLjQK',
    '--lim1--',
    '',
].join('\r\n');

test('6.77 .eml: cabeçalho codificado, corpo em quoted-printable, anexo só pelo nome', async () => {
    const e = lerEml(Buffer.from(EML, 'latin1'));
    assert.equal(e.de, 'Maria José <maria@mprs.mp.br>');
    assert.equal(e.assunto, 'Ofício nº 15/2024 - transporte escolar');
    assert.match(e.texto, /Segue o ofício sobre o transporte escolar do município, com prazo de 10 dias\./);
    assert.deepEqual(e.anexos, ['ofício 15.pdf']);
    assert.deepEqual(linhasDoEmail(e).slice(0, 3), ['De: Maria José <maria@mprs.mp.br>', 'Para: Promotoria de Canoas <canoas@mprs.mp.br>', 'Data: 12/03/2024, 14:30']);
    assert.equal(mimeDoNome('mensagem.eml'), 'message/rfc822');
    assert.equal(categoria('message/rfc822'), 'texto');
    const t = await extrairTexto(Buffer.from(EML, 'latin1'), 'message/rfc822');
    const md = paraMarkdown(t);
    assert.match(md, /^# Ofício nº 15\/2024 - transporte escolar\n\nDe: Maria José/);
    assert.match(md, /Anexos: ofício 15\.pdf/);
    assert.doesNotMatch(md, /JVBERi0|versão html/, 'o conteúdo do anexo e o HTML repetido não entram');
    assert.equal(palavraDeCabecalho('=?utf-8?Q?a=C3=A7=C3=A3o?='), 'ação');
});

test('6.77 .eml só com HTML: o corpo vem do HTML, sem script', async () => {
    const eml = 'From: a@b.br\r\nSubject: Aviso\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + Buffer.from('<p>Reunião amanhã</p><script>x()</script>', 'utf8').toString('base64');
    const md = paraMarkdown(await extrairTexto(Buffer.from(eml, 'latin1'), 'message/rfc822'));
    assert.match(md, /Reunião amanhã/);
    assert.doesNotMatch(md, /x\(\)/);
});

test('6.77 .msg do Outlook: assunto, remetente, destinatário, data, corpo e nomes dos anexos', async () => {
    const u = (s) => Buffer.from(`${s}\0`, 'utf16le');
    // Tabela de propriedades: 32 bytes de cabeçalho e uma entrada com a data de envio (12/03/2024 17:30 UTC).
    const props = Buffer.alloc(48);
    props.writeUInt32LE(0x00390040, 32);
    const ft = BigInt(Date.UTC(2024, 2, 12, 17, 30) + 11_644_473_600_000) * BigInt(10000);
    props.writeBigUInt64LE(ft, 40);
    const cfb = XLSX.CFB.utils.cfb_new();
    const por = (nome, b) => XLSX.CFB.utils.cfb_add(cfb, nome, b);
    por('/__properties_version1.0', props);
    por('/__substg1.0_0037001F', u('Parecer nº 7/2024'));
    por('/__substg1.0_0C1A001F', u('João da Silva'));
    por('/__substg1.0_5D01001F', u('joao@mprs.mp.br'));
    por('/__substg1.0_0E04001F', u('Maria; Pedro'));
    por('/__substg1.0_1000001F', u('Prezados,\r\n\r\nSegue o parecer.'));
    por('/__attach_version1.0_#00000000/__substg1.0_3707001F', u('parecer 7.docx'));
    const buf = XLSX.CFB.write(cfb, { type: 'buffer' });
    assert.equal(mimeDoNome('x.MSG'), 'application/vnd.ms-outlook');
    const t = await extrairTexto(Buffer.from(buf), 'application/vnd.ms-outlook');
    const md = paraMarkdown(t);
    assert.match(md, /^# Parecer nº 7\/2024\n\nDe: João da Silva <joao@mprs\.mp\.br>\nPara: Maria; Pedro\nData: 12\/03\/2024, 14:30\nAnexos: parecer 7\.docx\n\nPrezados,\n\nSegue o parecer\./);
    assert.equal(lerMsg(new Map()).assunto, '', 'arquivo sem os fluxos esperados não quebra');
});

test('6.77 Markdown: lista fica lista, tabela vira tabela de Markdown e o cabeçalho leva os metadados', () => {
    const p = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
    const li = (...c) => ({ type: 'listItem', content: c });
    const doc = { type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Relatório' }] },
        { type: 'orderedList', content: [li(p('Primeiro')), li(p('Segundo'), { type: 'bulletList', content: [li(p('detalhe'))] })] },
        { type: 'table', content: [['Item', 'Valor'], ['Ônibus', 'R$ 10,00']].map((r) => ({ type: 'tableRow', content: r.map((c) => ({ type: 'tableCell', content: [p(c)] })) })) },
    ] };
    const t = { versao: 2, paginas: [{ n: 1, blocos: blocosDoDoc(doc) }] };
    assert.equal(paraMarkdown(t), '# Relatório\n\n1. Primeiro\n2. Segundo\n  - detalhe\n\n| Item | Valor |\n| --- | --- |\n| Ônibus | R$ 10,00 |');
    assert.match(paraTexto(t), /1\. Primeiro\n2\. Segundo/);
    // Documento que é só uma lista não passa pela limpeza de PDF (que juntaria as linhas).
    const so = { versao: 2, paginas: [{ n: 1, blocos: [{ t: 'p', texto: '- a\n- b', lista: true }] }] };
    assert.deepEqual(limparTexto(so), so);
    assert.equal(cabecalhoMd({ titulo: 'Ofício "15"', tipo: 'Ofício', data: '2024-03-12', processos: ['0000001-83.2024.8.21.0001'], normas: [] }),
        '---\ntitulo: "Ofício \\"15\\""\ntipo: "Ofício"\ndata: "2024-03-12"\nprocessos: ["0000001-83.2024.8.21.0001"]\n---\n\n');
    assert.equal(cabecalhoMd({}), '');
});
