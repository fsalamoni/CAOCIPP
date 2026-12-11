// Rotina de leitura de um júri (Conector de PC e extensão), com um navegador de mentira
// e documentos SINTÉTICOS.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lerJuri, enderecoEmbutido, ErroLeitura } = require('../lib/shared/tribunal/lerJuri');
const { FECHAMENTO_PADRAO } = require('../lib/shared/tribunal/fechamentoConfig');

const NUM = '5000001-11.2025.8.21.0001';
const pagina = (num) => `<div>Processo ${num}</div><table id="tblEventos">
<tr><td>12</td><td>15/12/2026 19:05</td><td>Juntada de ata</td><td><a class="infraLinkDocumento" href="doc?d=ata">ATAJURI1</a></td></tr>
<tr><td>11</td><td>15/12/2026 19:00</td><td>Julgado procedente</td><td><a class="infraLinkDocumento" href="doc?d=sent">SENT1</a></td></tr>
<tr><td>10</td><td>15/12/2026 18:50</td><td>Sess&atilde;o do Tribunal do J&uacute;ri realizada</td><td></td></tr>
<tr><td>5</td><td>01/03/2025 10:00</td><td>Pron&uacute;ncia</td><td><a class="infraLinkDocumento" href="doc?d=pron">SENT1</a></td></tr>
<tr><td>1</td><td>05/01/2025 09:00</td><td>Distribu&iacute;do</td><td><a class="infraLinkDocumento" href="doc?d=den">DENUNCIA1</a></td></tr></table>`;
const ATA = '<p>4. PREGÃO</p><p>Feito o pregão, compareceram: o Promotor de Justiça CARLOS DA SILVA, o réu.</p><p>8. DEBATES</p><p>MINISTÉRIO PÚBLICO: postulou a condenação do réu.</p><p>9. INCIDENTES</p><p>Não houve.</p><p>Encerrada a sessão às 18h45.</p>';
const leitor = { seletores: FECHAMENTO_PADRAO.seletores, regras: FECHAMENTO_PADRAO.regras };

function navegador({ html = pagina(NUM), docs = {} } = {}) {
    const baixados = [];
    return {
        baixados,
        abrirProcesso: async () => html,
        baixar: async (href) => {
            baixados.push(href);
            const d = docs[href];
            if (!d) throw new Error(`não esperado: ${href}`);
            return d;
        },
    };
}
const htmlDoc = (texto, url = 'https://eproc1g.tjrs.jus.br/eproc/doc') => ({ tipo: 'html', texto, url });

test('lê ata, sentença e denúncia a partir da sessão; nunca a pronúncia', async () => {
    const nav = navegador({ docs: {
        'doc?d=ata': htmlDoc(ATA),
        'doc?d=sent': htmlDoc('<p>SENTENÇA. Ante o exposto, CONDENO o réu às penas do art. 121, § 2º, II.</p>'),
        'doc?d=den': { tipo: 'pdf', bytes: new Uint8Array([1]) },
    } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => 'Denúncia: após discussão em um bar, matou a vítima (art. 121 do CP).');
    assert.equal(p.situacao, 'ok');
    assert.equal(p.campos.resultado.valor, 'PROCEDÊNCIA');
    assert.equal(p.campos.promotor.valor, 'Carlos da Silva');
    assert.equal(p.campos.horario.valor, '18h45');
    assert.equal(p.campos.tipo.valor, 'FC');
    assert.equal(nav.baixados.includes('doc?d=pron'), false, 'a pronúncia não é lida');
});

test('página embrulhando o PDF: segue o endereço de dentro, uma vez', async () => {
    const nav = navegador({ docs: {
        'doc?d=ata': htmlDoc('<html><body><iframe src="visualizar?doc=9&amp;x=1"></iframe></body></html>'),
        'https://eproc1g.tjrs.jus.br/eproc/visualizar?doc=9&x=1': { tipo: 'pdf', bytes: new Uint8Array([2]) },
        'doc?d=sent': htmlDoc('<p>Ante o exposto, CONDENO o réu.</p>'),
        'doc?d=den': htmlDoc('<p>matou a vítima (art. 121 do CP)</p>'),
    } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async (b) => (b[0] === 2 ? ATA.replace(/<[^>]+>/g, '\n') : null));
    assert.equal(p.campos.promotor.valor, 'Carlos da Silva');
    assert.equal(enderecoEmbutido('<object data="a.pdf"></object>'), 'a.pdf');
    assert.equal(enderecoEmbutido('<iframe src="javascript:alert(1)"></iframe>'), null);
});

test('leitura fantasma: página de outro processo é recusada', async () => {
    const nav = navegador({ html: pagina('5000009-99.2025.8.21.0001') });
    await assert.rejects(lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null), ErroLeitura);
});

test('sem tabela de eventos: erro claro', async () => {
    const nav = navegador({ html: `<div>${NUM}</div><p>Resultado da pesquisa: 2 processos</p>` });
    await assert.rejects(lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null), /tabela de eventos/);
});

test('sem o Evento 1 na página: avisa que a matéria pode não ter sido lida', async () => {
    const html = pagina(NUM).replace(/<tr><td>1<\/td>[\s\S]*?<\/tr>/, '');
    const nav = navegador({ html, docs: { 'doc?d=ata': htmlDoc(ATA), 'doc?d=sent': htmlDoc('<p>CONDENO o réu.</p>') } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null);
    assert.ok(p.avisos.some((a) => /Evento 1/.test(a)));
    assert.equal(p.campos.tipo.valor, '');
});

test('faltam eventos: busca a última página pela paginação do eproc (POST) e lê a denúncia', async () => {
    const semUm = pagina(NUM).replace(/<tr><td>1<\/td>[\s\S]*?<\/tr>/, '')
        + `<script>var urlPaginacao = 'controlador.php?acao=processo_selecionar_pagina&amp;hash=x'; totalPaginas = 3;</script>`;
    const pedidos = [];
    const nav = navegador({ html: semUm, docs: {
        'doc?d=ata': htmlDoc(ATA),
        'doc?d=sent': htmlDoc('<p>CONDENO o réu.</p>'),
        'doc?d=den': htmlDoc('<p>matou a vítima (art. 121 do CP)</p>'),
    } });
    const baixar = nav.baixar;
    nav.baixar = async (href, campos) => {
        if (campos) {
            pedidos.push([href, campos]);
            return htmlDoc(`<table id="tblEventosNovos"><tr><td>1</td><td>05/01/2025 09:00</td><td>Distribu&iacute;do</td><td><a class="infraLinkDocumento" href="doc?d=den">DENUNCIA1</a></td></tr></table>`);
        }
        return baixar(href);
    };
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null);
    assert.deepEqual(pedidos, [['controlador.php?acao=processo_selecionar_pagina&hash=x', { pagina: '3' }]]);
    assert.equal(p.campos.tipo.valor, 'FC');
    assert.equal(p.avisos.some((a) => /Evento 1/.test(a)), false);
});

test('duas atas: a primeira sem texto (digitalizada), vale a segunda', async () => {
    const html = pagina(NUM).replace('href="doc?d=ata">ATAJURI1</a>', 'href="doc?d=ata1">ATAJURI1</a> <a class="infraLinkDocumento" href="doc?d=ata2">ATAJURI2</a>');
    const nav = navegador({ html, docs: {
        'doc?d=ata1': { tipo: 'pdf', bytes: new Uint8Array([9]) },
        'doc?d=ata2': htmlDoc(ATA + '<p>' + 'texto da ata. '.repeat(30) + '</p>'),
        'doc?d=sent': htmlDoc('<p>CONDENO o réu.</p>'),
        'doc?d=den': htmlDoc('<p>matou a vítima (art. 121 do CP)</p>'),
    } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null);
    assert.equal(p.campos.promotor.valor, 'Carlos da Silva');
    assert.deepEqual(nav.baixados.slice(0, 2), ['doc?d=ata1', 'doc?d=ata2']);
});

test('visualizador do eproc com menus (texto longo) e o documento num quadro: vale o de dentro', async () => {
    const menus = '<div>Imprimir Baixar Assinaturas Documentos do evento Voltar Ajuda Sair</div>'.repeat(10);
    const nav = navegador({ docs: {
        'doc?d=ata': htmlDoc(`<html><body>${menus}<iframe src="about:blank"></iframe><iframe id="conteudoIframe" src="controlador.php?acao=acessar_documento_implementacao&amp;doc=7"></iframe></body></html>`),
        'https://eproc1g.tjrs.jus.br/eproc/controlador.php?acao=acessar_documento_implementacao&doc=7': htmlDoc(ATA),
        'doc?d=sent': htmlDoc('<p>CONDENO o réu.</p>'),
        'doc?d=den': htmlDoc('<p>matou a vítima (art. 121 do CP)</p>'),
    } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null);
    assert.equal(p.campos.promotor.valor, 'Carlos da Silva');
    assert.equal(p.campos.horario.valor, '18h45');
});

test('texto que não é a ata: aviso com o tamanho e o começo, para conferir', async () => {
    const nav = navegador({ docs: {
        'doc?d=ata': htmlDoc('<p>' + 'Imprimir Baixar Voltar. '.repeat(20) + '</p>'),
        'doc?d=sent': htmlDoc('<p>CONDENO o réu.</p>'),
        'doc?d=den': htmlDoc('<p>matou a vítima (art. 121 do CP)</p>'),
    } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null);
    assert.ok(p.avisos.some((a) => /não tem pregão, debates nem encerramento.*Começo: "Imprimir/.test(a)));
});

test('documento direto na página com um quadro qualquer: fica o de fora, que parece peça', async () => {
    const nav = navegador({ docs: {
        'doc?d=ata': htmlDoc(`<html><body><div>Poder Judiciário. Tribunal do Júri.</div>${ATA}<iframe src="controlador.php?acao=manter_sessao"></iframe></body></html>`),
        'https://eproc1g.tjrs.jus.br/eproc/controlador.php?acao=manter_sessao': htmlDoc('<p>ok ok ok</p>'),
        'doc?d=sent': htmlDoc('<p>CONDENO o réu.</p>'),
        'doc?d=den': htmlDoc('<p>matou a vítima (art. 121 do CP)</p>'),
    } });
    const p = await lerJuri(nav, { numero_processo: NUM, data_juri: '2026-12-15' }, leitor, async () => null);
    assert.equal(p.campos.promotor.valor, 'Carlos da Silva');
});
