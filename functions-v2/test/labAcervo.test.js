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
    // H2: número de lei com ponto também indexado inteiro; as partes continuam (documentos indexados antes).
    const lei = A.termosDe('Lei nº 10.406, de 2002, e Lei 8.666/1993; processo 1.234.567');
    for (const x of ['10406', '406', '8666', '666', '1993', '1234567']) assert.ok(lei.includes(x), x);
    assert.deepEqual(A.termosDaBusca('Lei 10406'), ['10406', 'lei']);
    assert.deepEqual(A.termosDaBusca('Lei 10.406'), ['lei', '406'], 'a consulta com ponto acha documentos novos e antigos');
    assert.ok(A.termosDe('versão 2.5 e R$ 3,50').every((x) => !x.includes('.')));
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
    assert.equal(A.paraMarkdown(t), '# Ementa\n\nPrimeiro parágrafo.\n\nSegundo.');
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

// 6.56: revista com cabeçalho alternado e pontilhado, rodapé fixo (cliente, aviso, arquivo), sobrescrito e notas.
const rodape = ['Cliente IOB: 425193 | CNPJ: 93802833000157', 'Atenção: É vedada a reprodução ou distribuição integral desse conteúdo.'];
const pagina = (n, linhas) => ({ n, blocos: [{ t: 'p', texto: linhas.join('\n') }] });
const revista = {
    versao: 2,
    paginas: [
        pagina(1, ['RST Nº 443 – Maio/2026 – PARTE GERAL – DOUTRINA', '............................................................ 77', 'A discussão acerca da legalidade da pejotização ganhou contornos', 'mais amplos após o reconhecimento da repercussão geral do Recurso Ex-', 'traordinário com Agravo nº 1532603/PR, sob relatoria do Ministro Gilmar', ...rodape, 'RST_443_miolo.indd 77 15/04/2026 09:50:20']),
        pagina(2, ['78 ............................................................RST Nº', '443 – Maio/2026 – PARTE GERAL – DOUTRINA', '1', 'Mendes . A controvérsia surgiu após os desdobramentos do julgamento do', '2', 'Tema 725 da repercussão geral pelo Supremo Tribunal Federal, que con-', 'siderou superada a interpretação contida na Súmula nº 331 do Tribunal', 'Superior do Trabalho.', 'Posteriormente, em 14 de abril de 2025, o Ministro Gilmar Mendes', 'determinou a suspensão nacional dos processos relacionados ao Tema', '1 STF, Recurso Extraordinário nº 1532603/PR. Rel. Min. Gilmar Mendes, repercussão geral.', '2 STF, Recurso Extraordinário nº 958.252/MG, Tribunal Pleno, Rel. Min. Luiz Fux, J. 22.08.2018, DJe 13.09.2019.', ...rodape, 'RST_443_miolo.indd 78 15/04/2026 09:50:20']),
        pagina(3, ['RST Nº 443 – Maio/2026 – PARTE GERAL – DOUTRINA', '............................................................ 79', '1.389, incluindo competência da Justiça do Trabalho, licitude da contrata-', 'ção e ônus da prova.', '1 A COMPETÊNCIA DA JUSTIÇA DO TRABALHO NA CONSTITUIÇÃO DE 1988', 'A análise deve ser conduzida a partir da distinção entre ratio decidendi', 'e obiter dictum.', ...rodape, 'RST_443_miolo.indd 79 15/04/2026 09:50:20']),
    ],
};

test('6.56 leitura contínua do PDF: sem cabeçalho e rodapé, parágrafo entre páginas, notas no fim', () => {
    const md = A.paraMarkdown(revista);
    assert.doesNotMatch(md, /página|IOB|vedada|indd|\.{6}|RST Nº/);
    assert.match(md, /Recurso Extraordinário com Agravo nº 1532603\/PR, sob relatoria do Ministro Gilmar Mendes\[1\]\. A controvérsia/, 'parágrafo segue na outra página; sobrescrito vira [1]');
    assert.match(md, /que considerou\[2\] superada/, 'palavra partida com hífen volta inteira');
    assert.match(md, /relacionados ao Tema 1\.389, incluindo competência da Justiça do Trabalho, licitude da contratação e ônus da prova\./);
    assert.match(md, /### 1 A COMPETÊNCIA/, 'título numerado não vira nota');
    assert.match(md, /## Notas\n\n\[1\] STF, Recurso Extraordinário nº 1532603\/PR[^\n]*\n\n\[2\] STF, Recurso Extraordinário nº 958\.252/);
    assert.match(A.paraTexto(revista), /\n\nNotas\n\n\[1\] STF/);
    assert.doesNotMatch(A.paraTexto(revista), /\f/);
    // A página continua no JSON (citação por página), já limpa; limpar de novo não muda nada.
    const limpo = A.limparTexto(revista);
    assert.deepEqual(limpo.paginas.map((p) => p.n), [1, 2, 3]);
    assert.equal(limpo.paginas[0].blocos.at(-1).continua, true);
    assert.deepEqual(limpo.paginas[1].blocos.filter((b) => b.t === 'nota').map((b) => b.n), [1, 2]);
    assert.equal(A.paraMarkdown(A.limparTexto(limpo)), md);
    // Word, texto e planilha passam iguais.
    const word = A.textoEmBlocos('Primeiro parágrafo sem ponto\n\nSegundo.');
    assert.equal(A.limparTexto(word), word);
});

test('6.56 paginação da lista: 20, 50, 100 ou 200 por página', () => {
    assert.deepEqual(A.paginaPedida({}, 1251), { pagina: 1, por_pagina: 50, ini: 0 });
    assert.deepEqual(A.paginaPedida({ pagina: 3, por_pagina: 200 }, 1251), { pagina: 3, por_pagina: 200, ini: 400 });
    assert.deepEqual(A.paginaPedida({ pagina: 99, por_pagina: 100 }, 1251), { pagina: 13, por_pagina: 100, ini: 1200 }, 'passou do fim: última');
    assert.deepEqual(A.paginaPedida({ pagina: -2, por_pagina: 500 }, 0), { pagina: 1, por_pagina: 50, ini: 0 }, 'tamanho fora da lista: 50');
});

test('6.56 PDF de verdade: o extrator e a limpeza juntos', async () => {
    const { PDFDocument, StandardFonts } = require('pdf-lib');
    const pdf = await PDFDocument.create();
    const f = await pdf.embedFont(StandardFonts.TimesRoman);
    const corpo = [
        ['A discussão acerca da legalidade da pejotização ganhou contornos', 'mais amplos após o reconhecimento da repercussão geral do Recurso Ex-', 'traordinário com Agravo nº 1532603/PR, sob relatoria do Ministro Gilmar'],
        ['Mendes¹. A controvérsia surgiu após os desdobramentos do julgamento.'],
        ['Texto da terceira página, que começa um parágrafo novo.'],
    ];
    corpo.forEach((linhas, i) => {
        const pg = pdf.addPage([595, 842]);
        const n = 77 + i;
        pg.drawText(i % 2 ? `${n} .............................. RST Nº 443 – PARTE GERAL – DOUTRINA` : `RST Nº 443 – PARTE GERAL – DOUTRINA .............................. ${n}`, { x: 60, y: 800, size: 9, font: f });
        let y = 760;
        for (const l of linhas) {
            const [a, b] = l.split('¹');
            pg.drawText(a, { x: 60, y, size: 11, font: f });
            if (b !== undefined) {
                const w = f.widthOfTextAtSize(a, 11);
                pg.drawText('1', { x: 60 + w, y: y + 4, size: 7, font: f });
                pg.drawText(b, { x: 60 + w + 4, y, size: 11, font: f });
            }
            y -= 14;
        }
        if (i === 1) pg.drawText('1 STF, Recurso Extraordinário nº 1532603/PR. Rel. Min. Gilmar Mendes.', { x: 60, y: 90, size: 8, font: f });
        pg.drawText(`RST_443_miolo.indd ${n} 15/04/2026 09:50:20`, { x: 60, y: 45, size: 7, font: f });
    });
    const t = await X.extrairTexto(Buffer.from(await pdf.save()), 'application/pdf');
    assert.equal(A.paraMarkdown(t), 'A discussão acerca da legalidade da pejotização ganhou contornos mais amplos após o reconhecimento da repercussão geral do Recurso Extraordinário com Agravo nº 1532603/PR, sob relatoria do Ministro Gilmar Mendes[1]. A controvérsia surgiu após os desdobramentos do julgamento.\n\nTexto da terceira página, que começa um parágrafo novo.\n\n## Notas\n\n[1] STF, Recurso Extraordinário nº 1532603/PR. Rel. Min. Gilmar Mendes.');
});
