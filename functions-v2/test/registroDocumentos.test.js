const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../lib/shared/registroDocumentos');
const { docParaMarkdown } = require('../lib/shared/markdown');

test('config: desligada por padrão, fases por módulo e valores fora da lista descartados', () => {
    assert.deepEqual(R.sanitizeConfig('processes', undefined), R.configPadrao('processes'));
    assert.equal(R.configPadrao('parcerias').fases_elaboracao[0], 'Em análise');
    const c = R.sanitizeConfig('expedientes', { enabled: true, fases_elaboracao: ['Em elaboração', 'Inventada', 'Em elaboração'], quem_redige: 'x', assinatura: 'obrigatoria', atribuicoes_aprova: [' Coordenador ', 3] });
    assert.equal(c.enabled, true);
    assert.deepEqual(c.fases_elaboracao, ['Em elaboração']);
    assert.equal(c.quem_redige, 'equipe');
    assert.equal(c.assinatura, 'obrigatoria');
    assert.deepEqual(c.atribuicoes_aprova, ['Coordenador']);
    assert.equal(R.sanitizeConfig('processes', { enabled: 'sim' }).enabled, false);
});

const unidades = [
    { lotacoes: [{ uid: 'resp', atribuicao: 'Analista' }, { uid: 'colega' }, { uid: 'chefe', gestor: true }] },
    { lotacoes: [{ uid: 'outro', atribuicao: 'Coordenador', gestor: true }] },
];
const q = (uid, extra = {}) => ({ uid, admin: false, responsavel: 'resp', unidades, ...extra });

test('quem redige: responsável, a equipe da unidade dele, todos, ou uma atribuição', () => {
    const cfg = R.sanitizeConfig('processes', { enabled: true });
    assert.equal(R.podeRedigir(cfg, q('resp')), true);
    assert.equal(R.podeRedigir(cfg, q('colega')), true);
    assert.equal(R.podeRedigir(cfg, q('outro')), false);
    assert.equal(R.podeRedigir({ ...cfg, quem_redige: 'responsavel' }, q('colega')), false);
    assert.equal(R.podeRedigir({ ...cfg, quem_redige: 'membros' }, q('outro')), true);
    assert.equal(R.podeRedigir({ ...cfg, quem_redige: 'responsavel', atribuicoes_redige: ['coordenador'] }, q('outro')), true);
    assert.equal(R.podeRedigir(cfg, q('ninguem', { admin: true })), true);
    assert.equal(R.podeRedigir(cfg, q('colega', { responsavel: null })), false, 'sem responsável, só ele mesmo, admin ou atribuição');
});

test('quem aprova: gestor da unidade do responsável, função decisória, todos ou atribuição', () => {
    const cfg = R.sanitizeConfig('processes', { enabled: true });
    assert.equal(R.podeAprovar(cfg, q('chefe')), true);
    assert.equal(R.podeAprovar(cfg, q('outro')), false, 'gestor de outra unidade');
    assert.equal(R.podeAprovar(cfg, q('resp')), false);
    assert.equal(R.podeAprovar({ ...cfg, quem_aprova: 'decisoria' }, q('x', { funcao: 'decisória' })), true);
    assert.equal(R.podeAprovar({ ...cfg, quem_aprova: 'decisoria' }, q('chefe', { funcao: 'assessoria' })), false);
    assert.equal(R.podeAprovar({ ...cfg, atribuicoes_aprova: ['Coordenador'] }, q('outro')), true);
    // Decisória também pela gestão de unidade que decide (gabinete), não por estar só lotado nela.
    const gab = [...unidades, { decide: true, lotacoes: [{ uid: 'promotor', gestor: true }, { uid: 'assessor' }] }];
    const dec = { ...cfg, quem_aprova: 'decisoria' };
    assert.equal(R.podeAprovar(dec, q('promotor', { unidades: gab })), true);
    assert.equal(R.podeAprovar(dec, q('assessor', { unidades: gab })), false);
    assert.equal(R.podeAprovar(dec, q('outro', { unidades: gab })), false, 'gestor de unidade que não decide');
});

test('fase: redige na elaboração, aprova (e ajusta) na aprovação, nada com o módulo desligado', () => {
    const cfg = R.sanitizeConfig('processes', { enabled: true });
    assert.deepEqual(R.permissoesNaFase(cfg, 'Em elaboração', q('resp')), { elaboracao: true, aprovacao: false, redige: true, aprova: false });
    assert.deepEqual(R.permissoesNaFase(cfg, 'Em revisão', q('resp')), { elaboracao: false, aprovacao: true, redige: false, aprova: false });
    assert.deepEqual(R.permissoesNaFase(cfg, 'Em revisão', q('chefe')), { elaboracao: false, aprovacao: true, redige: true, aprova: true });
    assert.deepEqual(R.permissoesNaFase(cfg, 'Pendente', q('resp', { admin: true })), { elaboracao: false, aprovacao: false, redige: false, aprova: false });
    assert.equal(R.permissoesNaFase({ ...cfg, enabled: false }, 'Em elaboração', q('resp')).redige, false);
});

test('rótulos: minuta, aprovado (assinado ou não) e anexo n de N na ordem', () => {
    const docs = [
        { id: 'm', papel: 'minuta', situacao: 'minuta' },
        { id: 'a2', papel: 'anexo', ordem: 2, criado_em: '1' },
        { id: 'a1', papel: 'anexo', ordem: 1, criado_em: '2' },
        { id: 'a3', papel: 'anexo', criado_em: '0' },
    ];
    assert.equal(R.rotulo(docs[0], docs), 'Minuta');
    assert.equal(R.rotulo({ ...docs[0], situacao: 'aprovado' }, docs), 'Documento aprovado');
    assert.equal(R.rotulo({ ...docs[0], situacao: 'aprovado', assinatura: { uid: 'x' } }, docs), 'Documento aprovado e assinado');
    assert.equal(R.rotulo(docs[2], docs), 'Anexo 1 de 3');
    assert.equal(R.rotulo(docs[1], docs), 'Anexo 2 de 3');
    assert.equal(R.rotulo(docs[3], docs), 'Anexo 3 de 3', 'sem ordem gravada vai para o fim');
});

test('resumo para o Kanban: minutas abertas, aprovados, em correção e anexos', () => {
    assert.deepEqual(R.resumoDocumentos([
        { id: '1', papel: 'minuta', situacao: 'minuta', correcao: { motivo: 'x' } },
        { id: '2', papel: 'minuta', situacao: 'aprovado' },
        { id: '3', papel: 'anexo' }, { id: '4', papel: 'anexo' },
    ]), { minutas: 1, aprovados: 1, em_correcao: 1, anexos: 2 });
    assert.deepEqual(R.resumoDocumentos([]), { minutas: 0, aprovados: 0, em_correcao: 0, anexos: 0 });
});

test('nova ordem dos anexos: todos, uma vez cada', () => {
    assert.deepEqual(R.novaOrdem(['a', 'b', 'c'], ['c', 'a', 'b']), ['c', 'a', 'b']);
    assert.equal(R.novaOrdem(['a', 'b'], ['a', 'a']), null);
    assert.equal(R.novaOrdem(['a', 'b'], ['a']), null);
    assert.equal(R.novaOrdem(['a', 'b'], ['a', 'x']), null);
    assert.equal(R.novaOrdem(['a'], 'a'), null);
});

test('nome do arquivo com o rótulo na frente', () => {
    assert.equal(R.nomeParaBaixar('Anexo 1 de 2', 'Parecer: técnico/final', 'pdf'), 'Anexo 1 de 2 - Parecer técnicofinal.pdf');
    assert.equal(R.nomeParaBaixar('Minuta', '', 'md'), 'Minuta - documento.md');
});

test('markdown: títulos, marcas, listas, citação, tabela e quebra', () => {
    const doc = { type: 'doc', content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Parecer' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Texto ' }, { type: 'text', text: 'forte', marks: [{ type: 'bold' }] }, { type: 'text', text: ' e *literal*' }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'um' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'sub' }] }] }] }] }] },
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'três' }] }] }] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'citado' }] }] },
        { type: 'table', content: [
            { type: 'tableRow', content: [{ type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }] }, { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B' }] }] }] },
            { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '1' }] }] }] },
        ] },
        { type: 'pageBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://x.y' } }] }] },
    ] };
    assert.equal(docParaMarkdown(doc), [
        '## Parecer', '', 'Texto **forte** e \\*literal\\*', '', '- um\n  - sub', '', '3. três', '', '> citado', '',
        '| A | B |\n| --- | --- |\n| 1 |  |', '', '---', '', '[site](https://x.y)', '',
    ].join('\n'));
});
