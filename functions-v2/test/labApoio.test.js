// Análise preliminar (função reservada): regras puras. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/shared/labApoio');

test('sem configuração: tudo desligado, padrões conservadores', () => {
    const c = A.configApoio(undefined);
    assert.deepEqual(c, A.CONFIG_PADRAO);
    assert.equal(c.modulos.processes.ligado, false);
    assert.equal(c.quem_ve, 'grupo');
    assert.equal(c.base_padrao, 'acervo');
});

test('etapa 8: os três módulos ligam; módulo desconhecido não entra', () => {
    const c = A.configApoio({ modulos: { processes: { ligado: true }, expedientes: { ligado: true }, parcerias: { ligado: false }, pe: { ligado: true } } });
    assert.equal(c.modulos.processes.ligado, true);
    assert.equal(c.modulos.expedientes.ligado, true);
    assert.equal(c.modulos.parcerias.ligado, false);
    assert.equal(c.modulos.pe, undefined);
    assert.equal(A.notaDoModulo('processes'), '');
    assert.match(A.notaDoModulo('expedientes'), /"consulta" como "expediente".*minuta de resposta/);
    assert.equal(A.PERFIL_MODULO.parcerias.fonte, 'parcerias');
    assert.equal(A.PERFIL_MODULO.parcerias.entrada, 'pgea_date');
});

test('números ficam dentro dos limites; ids estranhos saem', () => {
    const c = A.configApoio({ teto_analise_brl: 999, teto_mes_brl: -5, max_semelhantes: 1, periodo_anos: 2.7, colecoes: ['ok', '../x', 'ok'] });
    assert.equal(c.teto_analise_brl, A.LIMITES.teto_analise_max);
    assert.equal(c.teto_mes_brl, A.LIMITES.teto_mes_min);
    assert.equal(c.max_semelhantes, A.LIMITES.semelhantes_min);
    assert.equal(c.periodo_anos, 3);
    assert.deepEqual(c.colecoes, ['ok']);
});

test('base padrão nunca é uma que o órgão não permite', () => {
    assert.equal(A.configApoio({ base_padrao: 'acervo_web', permitir_web: false }).base_padrao, 'acervo');
    assert.equal(A.configApoio({ base_padrao: 'acervo_web', permitir_web: true }).base_padrao, 'acervo_web');
    assert.throws(() => A.configApoioLimpa({ base_padrao: 'acervo_web' }), A.InvalidoApoio);
    assert.throws(() => A.configApoioLimpa({ base_padrao: 'acervo_geral', permitir_geral: false }), A.InvalidoApoio);
});

test('lista de quem pede vazia com módulo ligado é recusada', () => {
    assert.throws(() => A.configApoioLimpa({ modulos: { processes: { ligado: true } }, quem_pede: { modo: 'lista' } }), /ao menos uma pessoa/);
    assert.doesNotThrow(() => A.configApoioLimpa({ modulos: { processes: { ligado: false } }, quem_pede: { modo: 'lista' } }));
    assert.throws(() => A.configApoioLimpa({ estilo: { guia: 'x'.repeat(A.LIMITES.guia + 1) } }), /Guia de estilo/);
});

test('concessão só para o órgão listado', () => {
    assert.equal(A.apoioConcedido(undefined, 'o1'), false);
    assert.equal(A.apoioConcedido({ analise_preliminar: { orgaos: ['o1'] } }, 'o1'), true);
    assert.equal(A.apoioConcedido({ analise_preliminar: { orgaos: ['o1'] } }, 'o2'), false);
    assert.equal(A.apoioConcedido({ analise_preliminar: { orgaos: 'o1' } }, 'o1'), false);
});

test('quem pode pedir: todos, pessoa ou unidade', () => {
    const todos = A.configApoio({});
    assert.equal(A.podePedir(todos, 'u1', []), true);
    const lista = A.configApoio({ quem_pede: { modo: 'lista', pessoas: ['u1'], unidades: ['un1'] } });
    assert.equal(A.podePedir(lista, 'u1', []), true);
    assert.equal(A.podePedir(lista, 'u2', ['un1']), true);
    assert.equal(A.podePedir(lista, 'u2', ['un2']), false);
});

test('diagnóstico: obrigatórios e recomendados, com a aba que resolve', () => {
    const base = {
        labAtivo: true, bloqueio: null, acervo: true, assistente: true, assistentePronto: true, orcamento: true, vetores: false,
        regrasConsultas: 0, regrasComDocumentos: 0, itensConsultas: 0, documentosRegistro: false, estiloDocs: 0, guia: false, moduloLigado: true,
    };
    const d = A.diagnostico(base);
    assert.ok(d.filter((i) => i.nivel === 'obrigatorio').every((i) => i.ok));
    const fontes = d.find((i) => i.id === 'consultas_no_acervo');
    assert.equal(fontes.ok, false);
    assert.equal(fontes.aba, 'fontes');
    const bloq = A.diagnostico({ ...base, bloqueio: 'Pausado.' }).find((i) => i.id === 'laboratorio');
    assert.equal(bloq.ok, false);
    assert.equal(bloq.texto, 'Pausado.');
    const pronto = A.diagnostico({ ...base, vetores: true, regrasConsultas: 1, regrasComDocumentos: 1, itensConsultas: 12, documentosRegistro: true, guia: true });
    assert.ok(pronto.every((i) => i.ok));
    assert.match(pronto.find((i) => i.id === 'consultas_no_acervo').texto, /12 itens/);
});
