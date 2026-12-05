import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acaoPrincipal, andamentoIA, classificar, paraAnalisar, facetas, itensDoPedido, motivoDescarte, regrasCompletas } from './organizarPasta.js';

const item = (de, x = {}) => ({ doc_id: de, de, para: `Parecer/${de.split('/').at(-1)}`, situacao: 'pronto', tipo: 'Parecer', area: 'Patrimônio', tema: 'Licitação', assunto: 'contrato emergencial', data: '2025-03-01', tamanho: 50_000, sem_texto: false, duplicado_de: null, ...x });

test('6.57 sem regras: o que está pronto organiza, o resto fica', () => {
    const r = classificar([item('A organizar/a.pdf'), item('A organizar/b.pdf', { situacao: 'sem_analise' }), item('A organizar/c.pdf', { situacao: 'movendo' })]);
    assert.deepEqual(r.map((x) => x.acao), ['organizar', 'manter', 'nenhuma']);
});

test('6.57 filtros: tipo, data, tamanho, extensão e palavras', () => {
    const itens = [
        item('A organizar/parecer.pdf'),
        item('A organizar/oficio.docx', { tipo: 'Ofício' }),
        item('A organizar/velho.pdf', { data: '2019-01-01' }),
        item('A organizar/grande.pdf', { tamanho: 30 * 1048576 }),
        item('A organizar/obra.pdf', { assunto: 'obra pública' }),
    ];
    const r = classificar(itens, { filtros: { tipos: ['Parecer'], de: '2020-01-01', max_kb: 10_000, extensoes: ['.pdf'], nao_contem: 'obra' } });
    const acao = Object.fromEntries(r.map((x) => [x.de.split('/')[1], [x.acao, x.motivo]]));
    assert.deepEqual(acao['parecer.pdf'], ['organizar', '']);
    assert.deepEqual(acao['oficio.docx'], ['manter', 'Tipo fora do filtro']);
    assert.deepEqual(acao['velho.pdf'], ['manter', 'Data antes do período']);
    assert.deepEqual(acao['grande.pdf'], ['manter', 'Maior que o máximo']);
    assert.deepEqual(acao['obra.pdf'], ['manter', 'Tem "obra"']);
    assert.equal(classificar([item('x/a.pdf', { assunto: 'Licitação dispensada' })], { filtros: { contem: 'licitacao, pregão' } })[0].acao, 'organizar', 'sem acento');
});

test('6.57 descarte: duplicado, sem texto, pequeno, tipo e nome; vale mesmo sem análise', () => {
    const d = regrasCompletas({ descarte: { duplicados: true, sem_texto: true, menor_kb: 5, tipos: ['Outros'], nomes: 'cópia, rascunho' } }).descarte;
    assert.match(motivoDescarte(item('a/x.pdf', { duplicado_de: 'Parecer/x.pdf' }), d), /Duplicado provável de Parecer\/x\.pdf/);
    assert.equal(motivoDescarte(item('a/x.pdf', { sem_texto: true }), d), 'Sem texto legível');
    assert.equal(motivoDescarte(item('a/x.pdf', { tamanho: 1000 }), d), 'Menor que 5 KB');
    assert.equal(motivoDescarte(item('a/x.pdf', { tipo: 'Outros' }), d), 'Tipo: Outros');
    assert.equal(motivoDescarte(item('a/Copia de parecer.pdf'), d), 'Nome com "copia"');
    assert.equal(classificar([item('a/Rascunho.pdf', { situacao: 'sem_analise' })], { descarte: d })[0].acao, 'descartar');
});

test('6.57 prioridade e limite: os primeiros pela ordem escolhida, o resto fica para o próximo pedido', () => {
    const itens = [item('a/1.pdf', { data: '2021-01-01' }), item('a/2.pdf', { data: '2024-01-01' }), item('a/3.pdf', { data: null }), item('a/4.pdf', { data: '2023-01-01' })];
    const r = classificar(itens, { prioridade: 'recentes', limite: 2 });
    assert.deepEqual(r.map((x) => [x.de, x.acao]), [['a/2.pdf', 'organizar'], ['a/4.pdf', 'organizar'], ['a/1.pdf', 'manter'], ['a/3.pdf', 'manter']]);
    assert.match(r[2].motivo, /limite de 2/);
    assert.deepEqual(classificar(itens, { prioridade: 'antigos' }).map((x) => x.de), ['a/1.pdf', 'a/4.pdf', 'a/2.pdf', 'a/3.pdf'], 'sem data por último');
});

test('6.58 analisar primeiro: sem análise, no filtro de extensão e palavras, na ordem da prioridade, até o limite', () => {
    const sem = (de, x = {}) => item(de, { situacao: 'sem_analise', tipo: null, data: null, ...x });
    const linhas = classificar([sem('a/1.docx', { tamanho: 10 }), sem('a/2.pdf'), sem('a/3.doc', { tamanho: 900_000 }), sem('a/rascunho.docx'), item('a/4.docx')],
        { prioridade: 'maiores', descarte: { nomes: 'rascunho' } });
    const regras = { prioridade: 'maiores', limite: 2, filtros: { extensoes: ['.docx', '.doc'], tipos: ['Parecer'], de: '2020-01-01' }, descarte: { nomes: 'rascunho' } };
    assert.deepEqual(paraAnalisar(linhas, regras).map((x) => x.de), ['a/3.doc', 'a/1.docx'], 'tipo e data não barram quem ainda não tem análise');
});

test('6.60 quem já está na IA não é pedido de novo e aparece no andamento', () => {
    const sem = (de, ia) => item(de, { situacao: 'sem_analise', ia });
    const itens = [sem('a/1.pdf', 'na_fila'), sem('a/2.pdf', 'processando'), sem('a/3.pdf', 'em_lote'), sem('a/4.pdf', 'erro'), sem('a/5.pdf', null)];
    assert.deepEqual(paraAnalisar(classificar(itens), {}).map((x) => x.de), ['a/4.pdf', 'a/5.pdf']);
    assert.deepEqual(andamentoIA(itens), { na_fila: 1, processando: 1, em_lote: 1, erro: 1 });
});

test('6.57 facetas e itens do pedido', () => {
    const f = facetas([item('a/1.pdf'), item('a/2.docx', { tipo: null })]);
    assert.deepEqual(f.tipos, [{ valor: 'Parecer', n: 1 }, { valor: 'Sem tipo', n: 1 }]);
    assert.deepEqual(f.extensoes.map((x) => x.valor), ['.docx', '.pdf']);
    const linhas = classificar([item('a/1.pdf'), item('a/2.pdf', { sem_texto: true })], { descarte: { sem_texto: true } });
    assert.deepEqual(itensDoPedido(linhas, { 'a/1.pdf': 'Parecer/novo.pdf' }), [{ doc_id: 'a/1.pdf', para: 'Parecer/novo.pdf' }, { doc_id: 'a/2.pdf', acao: 'descartar' }]);
});

test('6.74 o botão principal evolui: iniciar, confirmar, atualizar, aplicar, fechar', () => {
    const p = (x) => acaoPrincipal({ proposta: true, analisando: false, paraAnalisar: 0, estimativa: false, prontos: 0, ...x });
    assert.equal(p({ proposta: false, paraAnalisar: 3 }), 'fechar', 'sem a lista lida, nada a iniciar');
    assert.equal(p({ paraAnalisar: 3, prontos: 2 }), 'iniciar', 'com arquivo sem análise, o recomendado é analisar');
    assert.equal(p({ paraAnalisar: 3, estimativa: true }), 'confirmar');
    assert.equal(p({ analisando: true, paraAnalisar: 3, prontos: 2 }), 'atualizar', 'com a IA analisando, atualizar');
    assert.equal(p({ prontos: 2 }), 'aplicar', 'no fim, a ação recomendada');
    assert.equal(p({ acabou: true, paraAnalisar: 1, prontos: 2 }), 'aplicar', 'análise terminada com sobra: aplicar o que ficou pronto');
    assert.equal(p({ acabou: true, paraAnalisar: 1 }), 'iniciar', 'análise terminada sem nada pronto: pedir de novo');
    assert.equal(p({}), 'fechar');
});

test('6.76 proposta por regra: só com a opção marcada o sem análise reconhecido organiza, sem ir à IA', () => {
    const itens = [item('A organizar/a.pdf', { situacao: 'sem_analise', para: '', para_regra: 'Ofício/2024-03-12 - Ofício nº 15.pdf' }), item('A organizar/b.pdf', { situacao: 'sem_analise', para: '', para_regra: '' })];
    assert.deepEqual(classificar(itens).map((x) => x.acao), ['manter', 'manter']);
    assert.equal(paraAnalisar(classificar(itens), {}).length, 2);
    const com = classificar(itens, { usar_regra: true });
    assert.deepEqual(com.map((x) => [x.acao, x.para]), [['organizar', 'Ofício/2024-03-12 - Ofício nº 15.pdf'], ['manter', '']]);
    assert.match(com[0].motivo, /por regra, sem IA/);
    assert.deepEqual(paraAnalisar(com, { usar_regra: true }).map((x) => x.de), ['A organizar/b.pdf']);
    assert.deepEqual(itensDoPedido(com, {}), [{ doc_id: 'A organizar/a.pdf', para: 'Ofício/2024-03-12 - Ofício nº 15.pdf' }]);
});
