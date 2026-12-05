// Laboratório 6.46: pastas da rede no acervo. Regra da pasta e o que chega do Conector de PC (dado de fora).
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/shared/labPastas');

test('regra: nome, computador e caminho absoluto são exigidos; o resto tem padrão', () => {
    const r = P.regraPastaLimpa({ nome: ' Acervo ', dispositivo_id: 'd1', caminho: '\\\\servidor\\acervo', etiquetas: ['a', 'a'] });
    assert.deepEqual(r, { origem: 'rede', drive_pasta_id: '', nome: 'Acervo', dispositivo_id: 'd1', caminho: '\\\\servidor\\acervo', colecoes_por_subpasta: true, acesso: 'orgao', etiquetas: ['a'], sem_ia: false, analisar: false, ativa: true, permitir_original: false, receber_envios: false, ocr_local: false });
    assert.equal(P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho: '/a', receber_envios: true }).receber_envios, true);
    assert.equal(P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho: '/a', receber_envios: 'sim' }).receber_envios, false, 'só true liga');
    assert.equal(P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho: '/a', permitir_original: 'sim' }).permitir_original, false, 'só true liga');
    assert.equal(P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho: '/a', permitir_original: true }).permitir_original, true);
    for (const caminho of ['Z:\\Acervo', 'z:/acervo', '/mnt/acervo']) assert.equal(P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho }).caminho, caminho);
    assert.throws(() => P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho: 'acervo' }), P.InvalidoPasta, 'relativo');
    assert.throws(() => P.regraPastaLimpa({ nome: '', dispositivo_id: 'd', caminho: '/a' }), P.InvalidoPasta);
    assert.throws(() => P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'a/b', caminho: '/a' }), P.InvalidoPasta);
    assert.equal(P.regraPastaLimpa({ nome: 'x', dispositivo_id: 'd', caminho: '/a', acesso: 'restrito', sem_ia: true, analisar: true }).analisar, false, 'fora da IA não analisa');
});

test('Entrada SIGO: só o nome do arquivo, sem pasta, oculto, temporário ou tipo fora do acervo', () => {
    assert.equal(P.nomeDeEntrada('Ofício 12.pdf'), 'Ofício 12.pdf');
    assert.equal(P.nomeDeEntrada('C:\\Users\\x\\parecer.docx'), 'parecer.docx', 'só o nome');
    assert.equal(P.nomeDeEntrada('../../etc/nota.txt'), 'nota.txt');
    assert.equal(P.nomeDeEntrada('a:b?.pdf'), 'a-b-.pdf', 'caracteres proibidos no Windows');
    for (const ruim of ['', '.env', '~$temp.docx', 'programa.exe', 'script.ps1', 'pasta/']) assert.equal(P.nomeDeEntrada(ruim), '', ruim);
    assert.equal(P.ENTRADA.subpasta, 'Entrada SIGO');
});

test('caminho relativo do computador: sem subir de pasta, sem absoluto, só tipos do acervo', () => {
    assert.equal(P.relLimpo('Pareceres\\2024\\a.pdf'), 'Pareceres/2024/a.pdf');
    assert.equal(P.relLimpo('nota.txt'), 'nota.txt');
    for (const ruim of ['../x.pdf', 'a/../x.pdf', '/etc/x.txt', 'C:/x.pdf', 'a//b.pdf', 'programa.exe', 'a/./b.pdf', '', 'x\u0000.pdf']) assert.equal(P.relLimpo(ruim), '', ruim);
    assert.equal(P.relLimpo('a'.repeat(401) + '.pdf'), '');
});

test('id estável, caminho completo e subpasta', () => {
    assert.equal(P.idPasta('r1', 'a/b.pdf'), P.idPasta('r1', 'a/b.pdf'));
    assert.notEqual(P.idPasta('r1', 'a/b.pdf'), P.idPasta('r2', 'a/b.pdf'));
    assert.match(P.idPasta('r1', 'x.pdf'), /^pasta_r1_[0-9a-f]{24}$/);
    assert.equal(P.caminhoCompleto('\\\\srv\\acervo\\', 'a/b.pdf'), '\\\\srv\\acervo\\a\\b.pdf');
    assert.equal(P.caminhoCompleto('Z:\\Acervo', 'b.pdf'), 'Z:\\Acervo\\b.pdf');
    assert.equal(P.caminhoCompleto('/mnt/acervo/', 'a/b.pdf'), '/mnt/acervo/a/b.pdf');
    assert.equal(P.subpastaDe('Pareceres/2024/a.pdf'), 'Pareceres');
    assert.equal(P.subpastaDe('a.pdf'), null);
    assert.equal(P.tituloDoArquivo('Pareceres/parecer.merenda.pdf'), 'parecer.merenda');
});

test('texto que chega do computador: formato conferido, tipos de bloco e limite de caracteres', () => {
    assert.equal(P.textoRecebido(null), null);
    assert.equal(P.textoRecebido({ versao: 1, paginas: [] }), null);
    assert.equal(P.textoRecebido({ versao: 2, paginas: [{ blocos: [{ t: 'p', texto: '   ' }] }] }), null, 'só espaço = sem texto');
    const t = P.textoRecebido({ versao: 2, paginas: [{ n: 9, blocos: [{ t: 'h', texto: 'Título', nivel: 99 }, { t: 'script', texto: 'x' }, { t: 'tabela', texto: 'a | b' }] }] });
    assert.deepEqual(t, { versao: 2, paginas: [{ n: 1, blocos: [{ t: 'h', texto: 'Título', nivel: 6 }, { t: 'p', texto: 'x' }, { t: 'tabela', texto: 'a | b' }] }] });
    const grande = P.textoRecebido({ versao: 2, paginas: [{ blocos: [{ t: 'p', texto: 'a'.repeat(2_000_000) }, { t: 'p', texto: 'b'.repeat(2_000_000) }, { t: 'p', texto: 'c' }] }] });
    const total = grande.paginas[0].blocos.reduce((s, b) => s + b.texto.length, 0);
    assert.equal(total, P.LIMITES_PASTA.caracteres_por_doc);
});

test('6.55 organizar: nome e subpasta pela análise, destino revisado e nomes repetidos', () => {
    const e = { tipo_documento: 'Parecer', numero: 'nº 123/2025', data: '2025-03-12', assunto: 'Contrato de merenda: aditivo?' };
    assert.equal(P.propostaOrganizada('A organizar/scan 01.PDF', { tipo: 'Parecer jurídico' }, e), 'Parecer jurídico/2025-03-12 - Parecer jurídico nº 123-2025 - Contrato de merenda- aditivo.pdf');
    assert.equal(P.propostaOrganizada('x/a.docx', null, { assunto: 'Só assunto' }), 'Outros/Só assunto.docx');
    assert.equal(P.propostaOrganizada('x/a.docx', null, null), '', 'sem análise não propõe');
    assert.equal(P.destinoAceito('a/b.pdf', 'Pareceres\\novo.pdf'), 'Pareceres/novo.pdf');
    assert.equal(P.destinoAceito('a/b.pdf', 'Pareceres/novo.docx'), '', 'a extensão não muda');
    assert.equal(P.destinoAceito('a/b.pdf', '../fora.pdf'), '');
    assert.deepEqual(P.semRepetir(['A/x.pdf', 'a/X.pdf', 'A/x.pdf', '']), ['A/x.pdf', 'a/X (2).pdf', 'A/x (3).pdf', '']);
    assert.equal(P.origemLimpa(' /A organizar/../2024/ '), 'A organizar/2024');
});
