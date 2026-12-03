// Laboratório, etapa 13: conectores e artefatos (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../lib/shared/labConectores');
const AR = require('../lib/shared/labArtefatos');

test('conectores: configuração limpa, domínios, repositórios, MCP só leitura aprovada', () => {
    const c = K.configConectores({
        web: { ligado: true, provedor: 'xyz', final: 'abcd' },
        url: { ligado: true, dominios: ['https://www.planalto.gov.br/ccivil', '*.jus.br', 'lixo', 'PLANALTO.GOV.BR'] },
        github: { ligado: true, final: 'tok1', repos: ['dono/repo', 'ruim', 'dono/repo'] },
        mcp: { ligado: true, servidores: [
            { id: 'leis', nome: 'Leis', url: 'https://mcp.exemplo.org/mcp', ferramentas: [{ nome: 'buscar', somente_leitura: true, aprovada: true }, { nome: 'apagar', somente_leitura: false, aprovada: true }] },
            { id: 'leis', url: 'https://outro.org/mcp' },
            { id: 'ruim', url: 'http://exemplo.org/mcp' },
        ] },
    });
    assert.equal(c.web.provedor, 'tavily');
    assert.deepEqual(c.url.dominios, ['www.planalto.gov.br', '*.jus.br', 'planalto.gov.br']);
    assert.deepEqual(c.github.repos, ['dono/repo']);
    assert.equal(c.mcp.servidores.length, 1);
    assert.deepEqual(c.mcp.servidores[0].ferramentas.map((f) => [f.nome, f.aprovada]), [['buscar', true], ['apagar', false]]);
    assert.deepEqual(K.conectoresProntos(c), ['web', 'url', 'github', 'mcp']);
    const ops = K.operacoesConectores(c).map((o) => o.id);
    assert.deepEqual(ops, ['web_buscar', 'ler_url', 'github_buscar', 'github_ler', 'mcp']);
    assert.ok(K.operacoesConectores(c).find((o) => o.id === 'mcp').descricao.includes('leis/buscar'));
    assert.ok(!K.operacoesConectores(c).find((o) => o.id === 'mcp').descricao.includes('apagar'));
    // Ligado sem chave não fica pronto.
    assert.deepEqual(K.conectoresProntos(K.configConectores({ web: { ligado: true }, datajud: { ligado: true } })), []);
});

test('conectores: domínio permitido, IP proibido, número CNJ e HTML', () => {
    assert.ok(K.dominioPermitido('www.planalto.gov.br', ['planalto.gov.br']));
    assert.ok(K.dominioPermitido('planalto.gov.br', ['planalto.gov.br']));
    assert.ok(!K.dominioPermitido('planalto.gov.br.mal.com', ['planalto.gov.br']));
    assert.ok(!K.dominioPermitido('xplanalto.gov.br', ['planalto.gov.br']));
    assert.ok(K.dominioPermitido('tjrs.jus.br', ['*.jus.br']));
    assert.ok(!K.dominioPermitido('jus.br', ['*.jus.br']));
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.5', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '100.64.0.1']) assert.ok(K.ipProibido(ip), ip);
    for (const ip of ['8.8.8.8', '200.198.1.1', '2001:4860::8888']) assert.ok(!K.ipProibido(ip), ip);
    assert.deepEqual(K.numeroCnj('5001234-56.2024.8.21.0001'), { numero: '50012345620248210001', alias: 'tjrs' });
    assert.equal(K.numeroCnj('0001234-56.2024.4.04.7100').alias, 'trf4');
    assert.equal(K.numeroCnj('0001234-56.2024.5.04.0001').alias, 'trt4');
    assert.equal(K.numeroCnj('0001234-56.2024.8.07.0001').alias, 'tjdft');
    assert.throws(() => K.numeroCnj('123'), K.InvalidoConector);
    assert.throws(() => K.numeroCnj('0001234-56.2024.1.00.0000'), K.InvalidoConector);
    const h = K.htmlParaTexto('<html><head><title>Lei &amp; Ordem</title><script>x()</script></head><body><nav>menu</nav><h1>Art. 1º</h1><p>Texto&nbsp;da lei.</p></body></html>');
    assert.equal(h.titulo, 'Lei & Ordem');
    assert.ok(h.texto.includes('Art. 1º') && h.texto.includes('Texto da lei.'));
    assert.ok(!h.texto.includes('x()') && !h.texto.includes('menu'));
});

test('artefatos: Markdown → documento, gráfico vira tabela, planilha pelas tabelas', () => {
    const md = '# Título\n\nTexto com **negrito**, *itálico* e [link](https://exemplo.gov.br) [1].\n\n- um\n- dois\n\n1. primeiro\n2. segundo\n\n> citação\n\n| A | B |\n| --- | --- |\n| x | 1.234,5 |\n\n```grafico\n{"tipo":"barras","titulo":"Casos","dados":[{"rotulo":"Jan","valor":3},{"rotulo":"","valor":1}]}\n```';
    const doc = AR.markdownParaDoc(md, 'Resposta');
    const tipos = doc.content.map((n) => n.type);
    assert.deepEqual(tipos, ['heading', 'heading', 'paragraph', 'bulletList', 'orderedList', 'blockquote', 'table', 'paragraph', 'table']);
    const p = doc.content[2].content;
    assert.ok(p.some((n) => n.text === 'negrito' && n.marks[0].type === 'bold'));
    assert.ok(p.some((n) => n.text === 'itálico' && n.marks[0].type === 'italic'));
    assert.ok(p.some((n) => n.text === 'link' && n.marks[0].attrs.href === 'https://exemplo.gov.br'));
    assert.equal(doc.content[8].content.length, 2); // cabeçalho + Jan (rótulo vazio descartado)
    assert.equal(AR.graficoDe('não é json'), null);
    assert.equal(AR.graficoDe('{"dados":[]}'), null);
    const abas = AR.tabelasDoMarkdown(md);
    assert.equal(abas.length, 2);
    assert.deepEqual(abas[0].linhas, [['A', 'B'], ['x', 1234.5]]);
    assert.deepEqual(AR.tabelasDoMarkdown('Só texto.\n\nOutra linha.'), [{ nome: 'Resposta', linhas: [['Só texto.'], ['Outra linha.']] }]);
});

test('A9: MCP com OAuth — configuração e credenciais', () => {
    const c = K.configConectores({ mcp: { servidores: [{ id: 'a', url: 'https://x.gov.br/mcp', auth: 'oauth', token_url: 'http://mau/t', escopo: 'ler <b>' }, { id: 'b', url: 'https://y.gov.br/mcp' }] } });
    assert.deepEqual(c.mcp.servidores.map((s) => [s.auth, s.token_url, s.escopo]), [['oauth', '', 'ler b'], ['token', '', '']]);
    assert.deepEqual(K.credenciaisOAuth('cli:se:gr'), { id: 'cli', segredo: 'se:gr' });
    for (const ruim of ['semdois', ':seg', 'cli:']) assert.equal(K.credenciaisOAuth(ruim), null);
});
