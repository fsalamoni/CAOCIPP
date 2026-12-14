// Análise preliminar, 14/12/2026: triagem da consulta e minuta de devolução (docs/ANALISE_PRELIMINAR.md 14).
// Todos os nomes, números e lugares abaixo são FICTÍCIOS.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../lib/shared/labApoioTriagem');
const M = require('../lib/shared/labApoioMotor');
const A = require('../lib/shared/labApoio');

test('configuração: padrão ligado, sem nome de pessoa no código e limites', () => {
    const c = T.configTriagem(null);
    assert.equal(c.ligada, true);
    assert.equal(c.assinatura, '');
    assert.equal(c.max_caracteres, 1_500_000);
    assert.match(T.MODELO_DEVOLUCAO_PADRAO, /\{\{assinatura\}\}/);
    assert.doesNotMatch(T.MODELO_DEVOLUCAO_PADRAO, /Coordenador(a)? do CAOCIPP\s*$/m, 'a assinatura vem da configuração');
    const d = T.configTriagem({ ligada: false, max_caracteres: 10, teto_brl: 999, assinatura: '  Fulano Fictício\nCoordenador  ' });
    assert.equal(d.ligada, false);
    assert.equal(d.max_caracteres, T.LIMITES_TRIAGEM.caracteres_min);
    assert.equal(d.teto_brl, T.LIMITES_TRIAGEM.teto_max);
    assert.equal(d.assinatura, 'Fulano Fictício\nCoordenador');
    assert.match(T.errosTriagem({ assinatura: 'x'.repeat(601) }), /Assinatura/);
    assert.equal(T.errosTriagem({}), null);
    assert.match(T.errosTriagem({ modelo_devolucao: 'Ao {{vocativo}} sobre {{ pgea }} e {{cidade}}' }), /\{\{cidade\}\}/);
    assert.equal(T.errosTriagem({ modelo_devolucao: T.MODELO_DEVOLUCAO_PADRAO }), null);
    assert.equal(A.configApoio(null).triagem.ligada, true);
    assert.throws(() => A.configApoioLimpa({ triagem: { modelo_devolucao: 'x'.repeat(16001) } }), /Modelo da devolução/);
});

test('pedido: triagem exige anexo e dispensa o contexto; parecer pode partir de uma triagem', () => {
    const c = A.configApoio(null);
    assert.throws(() => M.pedidoLimpo({ tipo: 'triagem' }, c, false), /anexe ao menos um/);
    const t = M.pedidoLimpo({ tipo: 'triagem', anexos: ['doc1'] }, c, false);
    assert.equal(t.tipo, 'triagem');
    assert.ok(t.contexto.length > 0);
    assert.equal(t.triagem_de, '');
    const off = A.configApoio({ triagem: { ligada: false } });
    assert.throws(() => M.pedidoLimpo({ tipo: 'triagem', anexos: ['doc1'] }, off, false), /desligada/);
    const p = M.pedidoLimpo({ contexto: 'Parecer sobre contratação temporária no município fictício.', triagem_de: 'abc_123' }, c, false);
    assert.equal(p.tipo, 'parecer');
    assert.equal(p.triagem_de, 'abc_123');
    assert.deepEqual(M.passosDe('triagem'), T.PASSOS_TRIAGEM);
    assert.deepEqual(M.passosDe(undefined), M.PASSOS, 'análise antiga é parecer');
    assert.equal(M.nomeDoPasso('triagem', 99), 'entrega');
});

test('partes: não corta página, marca [p. N] e respeita o limite de leitura', () => {
    const paginas = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, texto: `Página ${i + 1} `.repeat(100) }));
    const r = T.partesDe([{ titulo: 'Autos fictícios', paginas }], 1e9, 3000);
    assert.ok(r.partes.length >= 4);
    assert.match(r.partes[0].texto, /^\[p\. 1\]/);
    assert.equal(r.partes[0].ini, 1);
    assert.equal(r.partes.at(-1).fim, 10);
    assert.deepEqual(r.cortado, []);
    const c = T.partesDe([{ titulo: 'Autos fictícios', paginas }], 3000, 3000);
    assert.equal(c.cortado.length, 1);
    assert.equal(c.cortado[0].de, 10);
    assert.ok(c.cortado[0].ate < 10);
});

test('nota de leitura: página fora da parte vira null, pedido literal conferido, formato ruim vira livre', () => {
    const p = { doc: 1, titulo: 'X', ini: 10, fim: 12, texto: '[p. 10]\nRemeta-se ao Centro de Apoio para análise e apoio técnico quanto ao objeto do expediente.' };
    const n = T.lerNotaLeitura(JSON.stringify({
        eventos: [{ data: '2025-01-02', ato: 'Despacho', sintese: 'remessa', pagina: 10 }],
        pedidos_ao_orgao: [{ trecho: 'para análise e apoio técnico quanto ao objeto do expediente', pagina: 10 }, { trecho: 'texto que não existe nos autos fictícios', pagina: 99 }],
        listas: [{ titulo: 'Aprovados', pagina: 11, itens: [{ nome: 'Ana Fictícia Souza' }] }],
    }), p);
    assert.equal(n.eventos[0].pagina, 10);
    assert.equal(n.pedidos_ao_orgao[0].literal, true);
    assert.equal(n.pedidos_ao_orgao[1].literal, false);
    assert.equal(n.pedidos_ao_orgao[1].pagina, null);
    assert.equal(T.lerNotaLeitura('não é json', p).livre, 'não é json');
});

test('cruzamento sem IA: igual, provável (sem o nome do meio) e grafia diferente', () => {
    assert.equal(T.mesmoNome('Ána dos Santos Fictícia', 'ANA SANTOS FICTICIA'), 'igual');
    assert.equal(T.mesmoNome('Bruno Carvalho Exemplar', 'Bruno Exemplar'), 'provavel');
    assert.equal(T.mesmoNome('Carla Mendes Pereirinha', 'Carla Mendes Pereirinho'), 'grafia');
    assert.equal(T.mesmoNome('Carla Mendes Pereirinha', 'Daniela Mendes Pereirinha'), null);
    const notas = [
        { listas: [{ titulo: 'Aprovados no concurso', pagina: 3, itens: [{ nome: 'Ana Santos Fictícia', detalhe: '1º lugar' }, { nome: 'Bruno Exemplar', detalhe: '2º' }] }] },
        { listas: [{ titulo: 'Aprovados no concurso', pagina: 4, itens: [{ nome: 'Carla Mendes Pereirinha', detalhe: '3º' }] }, { titulo: 'Contratados temporários', pagina: 9, itens: [{ nome: 'ANA SANTOS FICTICIA', detalhe: 'Lei 1/2025' }, { nome: 'Carla Mendes Pereirinho', detalhe: 'Lei 2/2025' }, { nome: 'Eduardo Outro', detalhe: '' }] }] },
    ];
    const c = T.cruzarListas(notas);
    assert.equal(c.listas.length, 2, 'a mesma lista em duas partes vira uma');
    assert.equal(c.listas[0].total, 3);
    assert.equal(c.pares[0].total, 2);
    assert.deepEqual(c.pares[0].comuns.map((x) => x.grau).sort(), ['grafia', 'igual']);
    assert.match(T.blocoCruzamento(c), /2 nome\(s\) em comum/);
    assert.match(T.blocoCruzamento({ listas: [], pares: [], nomes_comparados: 0 }), /não trazem listas/);
});

const ENQ = {
    consulta: 'generica', cenario: 'devolucao', sintese: 'Remessa da íntegra sem quesito.', fundamentos: ['Art. 4º do Provimento.'],
    pedido_literal: 'Remeta-se ao Centro de Apoio para análise e apoio técnico', pedido_pagina: 10, trecho_generico: 'para análise e apoio técnico',
    questoes_implicitas: ['A contratação temporária fictícia preteriu aprovados?'], achados_prioritarios: [{ texto: 'Resposta parcial do ente.', pagina: 40 }],
    diligencias: ['Requisitar a lista integral de contratados.'], alertas_formais: [], topicos_parecer: ['Tema 612'],
    procedimento_origem: 'do Inquérito Civil nº 0000.0000/2025', origem: 'Promotoria de Justiça de Cidade Fictícia', numero_no_orgao: 'PGEA nº 00000.000.000/2025',
    subscritor: { cargo: 'Promotora de Justiça', genero: 'f' }, confianca: 'alta',
};

test('enquadramento: lê o JSON, devolução só quando cabe, seção 5', () => {
    const e = T.lerEnquadramento(JSON.stringify(ENQ));
    assert.equal(e.cenario, 'devolucao');
    assert.equal(e.pedido_confere, false, 'quem confere é o servidor');
    assert.equal(T.lerEnquadramento('sem formato'), null);
    assert.equal(T.podeDevolver(e), true);
    assert.equal(T.podeDevolver({ ...e, cenario: 'atendimento', consulta: 'objetiva' }), false);
    assert.equal(T.podeDevolver({ ...e, cenario: 'atendimento', consulta: 'generica' }), true);
    assert.equal(T.podeDevolver(null), false);
    const s = T.secao5(e, 'CAO Fictício');
    assert.match(s, /^## 6\. Síntese de enquadramento para atuação do CAO Fictício/);
    assert.match(s, /Opção 1: despacho de devolução/);
    assert.match(s, /Opção 2: minuta de parecer ou manifestação sobre o conteúdo, como exceção/);
    assert.match(s, /Requisitar a lista integral/);
    const at = T.secao5({ ...e, cenario: 'atendimento', consulta: 'objetiva', quesitos: ['É cabível X?'] });
    assert.doesNotMatch(at, /devolução/);
    assert.match(at, /Opção 1: parecer ou manifestação\.\*\*/);
    assert.match(at, /1\. É cabível X\?/);
});

test('14/12: enquadramento tolera acento e maiúscula; quesitos separados', () => {
    const e = T.lerEnquadramento(`texto antes {"cenário": "Atendimento condicionado", "consulta": "Objetiva", "quesitos": ["i) primeiro", {"texto": "ii) segundo"}]} depois`);
    assert.equal(e.cenario, 'atendimento_condicionado');
    assert.equal(e.consulta, 'objetiva');
    assert.deepEqual(e.quesitos, ['i) primeiro', 'ii) segundo']);
    assert.equal(T.lerEnquadramento('{"cenario": "devolução"}').cenario, 'devolucao');
    // JSON cortado no limite de saída: null (o motor pede de novo).
    assert.equal(T.lerEnquadramento('{"cenario": "devolucao", "sintese": "cort'), null);
});

test('14/12: relatório tem a hipótese de devolução como seção 2; sem enquadramento, ele sai do relatório', () => {
    assert.match(T.ESTRUTURA_RELATORIO, /^## 1\. Identificação[\s\S]*^## 2\. Admissibilidade da consulta e hipótese de devolução[\s\S]*^## 3\. Identificação dos questionamentos/m);
    const rel = [
        '## 1. Identificação do procedimento e síntese cronológica', 'Dados.',
        '## 2. Admissibilidade da consulta e hipótese de devolução', '**Hipótese de devolução: presente**',
        '1. Pedido genérico de análise de três editais fictícios (p. 2), contra o art. 4º do Provimento.',
        '2. Remessa de volumes inteiros sem extração das peças (p. 5).',
        '## 3. Identificação dos questionamentos submetidos', '### 3.1. Quesitos objetivos ou consulta genérica',
        'a) a regularidade dos critérios fictícios de avaliação;', 'b) as fichas individuais de avaliação fictícias;',
        '### 3.2. Questões jurídicas implícitas extraídas dos autos', '1. Limites da atuação do Centro de Apoio como assessoria.',
        '## 4. Panorama', 'Nada.',
    ].join('\n');
    const e = T.enquadramentoDoRelatorio(rel);
    assert.equal(e.cenario, 'devolucao');
    assert.equal(e.confianca, 'baixa');
    assert.equal(T.podeDevolver(e), true);
    assert.equal(e.fundamentos.length, 2);
    assert.deepEqual(e.quesitos, ['a regularidade dos critérios fictícios de avaliação;', 'as fichas individuais de avaliação fictícias;']);
    assert.deepEqual(e.questoes_implicitas, ['Limites da atuação do Centro de Apoio como assessoria.']);
    assert.equal(T.enquadramentoDoRelatorio(rel.replace('presente', 'ausente')).cenario, 'atendimento');
    assert.equal(T.enquadramentoDoRelatorio('sem seções').cenario, 'atendimento_condicionado');
    // A devolução também sai de um enquadramento tirado do relatório (campos que faltam ficam para completar).
    assert.ok(T.preencherDevolucao(T.MODELO_DEVOLUCAO_PADRAO, T.valoresDevolucao(e, { pgea: '1' }, T.configTriagem(null), 'X')).faltam.length > 0);
});

test('devolução sem IA: vocativo pelo gênero, PGEA do registro manda, campo vazio vira [o que falta]', () => {
    assert.equal(T.vocativo({ cargo: 'Promotora de Justiça', genero: 'f' }), 'Senhora Promotora de Justiça:');
    assert.equal(T.vocativo({ cargo: 'Procurador de Justiça', genero: 'm' }), 'Senhor Procurador de Justiça:');
    assert.equal(T.vocativo({ cargo: '', genero: '?' }), 'Senhor(a) Promotor(a) de Justiça:');
    const e = T.lerEnquadramento(JSON.stringify(ENQ));
    const v = T.valoresDevolucao(e, { pgea: '11111.111.111/2025' }, T.configTriagem(null), 'Órgão Fictício');
    assert.equal(v.pgea, '11111.111.111/2025');
    assert.equal(T.valoresDevolucao(e, {}, T.configTriagem(null), '').pgea, '00000.000.000/2025');
    const { texto, faltam } = T.preencherDevolucao(T.MODELO_DEVOLUCAO_PADRAO, v);
    assert.match(texto, /PGEA nº 11111\.111\.111\/2025/);
    assert.match(texto, /Senhora Promotora de Justiça:/);
    // 14/12 (noite): como nos despachos do órgão, o pedido vai em citação, sem aspas; o trecho, entre aspas; o procedimento, sem número.
    assert.match(texto, /termos:\nRemeta-se ao Centro de Apoio para análise e apoio técnico\n/);
    assert.match(texto, /pedido genérico de “para análise e apoio técnico”, acompanhado de cópia integral do Inquérito Civil\./);
    assert.match(texto, /restitui-se a presente consulta à Promotoria de Justiça de origem,/);
    assert.deepEqual(faltam, ['assinatura']);
    assert.match(texto, /\[assinatura \(nome, cargo e órgão de quem assina\)\]$/);
    assert.equal(T.preencherDevolucao('{{desconhecido}} {{orgao}}', { orgao: 'X' }).texto, '{{desconhecido}} X');
});

test('estimativa da triagem cresce com o tamanho dos documentos', () => {
    const p = { entrada: 3, saida: 15 };
    const precos = { orquestrador: p, pesquisador: p, redator: p };
    assert.ok(T.estimarTriagemBrl(800_000, precos, 5) > T.estimarTriagemBrl(100_000, precos, 5));
    assert.equal(T.estimarTriagemBrl(100_000, { orquestrador: null, pesquisador: null, redator: null }, 5), 0);
});
