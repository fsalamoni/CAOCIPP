// Laboratório, etapa 10: ferramentas de leitura sobre os módulos (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../lib/shared/labFerramentas');
const A = require('../lib/shared/labAssistente');
const P = require('../lib/shared/labPerso');

test('catálogo: toda operação tem grupo conhecido; só grupos ligados e ativos', () => {
    for (const o of F.OPERACOES) assert.ok(F.GRUPOS.includes(o.grupo), o.id);
    const ops = F.operacoesDe(['consultas', 'processo_eletronico'], { consultas: true, processo_eletronico: false });
    assert.deepEqual(ops.map((o) => o.id), ['consultas_buscar', 'consultas_abrir']);
    assert.deepEqual(F.operacoesDe(['acervo_buscar'], { consultas: true }), []);
});

test('argumentos: só os conhecidos, curtos, datas válidas e dias entre 1 e 365', () => {
    const a = F.argsLimpos({ texto: 'x'.repeat(500), processo: '5.1/2026', dias: 9999, desde: '2026-01-01', ate: 'ontem', outro: 'ignorar', documento: { a: 1 } });
    assert.equal(a.texto.length, 200);
    assert.equal(a.registro, '5.1/2026');
    assert.equal(a.dias, 365);
    assert.equal(a.desde, '2026-01-01');
    assert.equal(a.ate, '');
    assert.equal(a.documento, '');
    assert.equal(F.argsLimpos(null).dias, 30);
    assert.equal(F.argsLimpos({ dias: -3 }).dias, 30);
});

test('casa, contar, venceEntre e cortar', () => {
    assert.ok(F.casa('merenda escolar', 'Contrato de MERENDA na rede Escolar'));
    assert.ok(F.casa('licitação', 'licitacao dispensada'));
    assert.ok(!F.casa('merenda transporte', 'merenda'));
    assert.ok(F.casa('', 'qualquer'));
    assert.equal(F.numeroNorm('PGEA 00.123/2026'), 'pgea001232026');
    assert.deepEqual(F.contar(['a', 'b', 'a', '', 'a']), [['a', 3], ['(sem valor)', 1], ['b', 1]]);
    assert.ok(F.venceEntre('2026-12-10', '2026-12-03', 30));
    assert.ok(!F.venceEntre('2026-12-01', '2026-12-03', 30));
    assert.ok(!F.venceEntre('2027-02-01', '2026-12-03', 30));
    assert.ok(!F.venceEntre('', '2026-12-03', 30));
    assert.ok(F.cortar('x'.repeat(7000)).endsWith('[… texto cortado para caber]'));
    assert.equal(F.ficha([['A', 'um'], ['B', ''], ['C', null], ['D', 2]]), 'A: um\nD: 2');
});

test('protocolo: ação consultar e a lista de ferramentas no orquestrador', () => {
    const a = A.lerAcao('{"acao":"consultar","ferramenta":"pe_buscar","args":{"texto":"merenda"},"passo":2}');
    assert.deepEqual(a, { acao: 'consultar', ferramenta: 'pe_buscar', args: { texto: 'merenda' }, passo: 2 });
    assert.deepEqual(A.lerAcao('{"acao":"consultar","ferramenta":"pe_buscar","args":[1]}').args, {});
    assert.equal(A.lerAcao('{"acao":"consultar","ferramenta":"../x"}'), null);
    const s = A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0, ferramentas: F.operacoesDe(['consultas'], { consultas: true }) });
    assert.match(s, /FERRAMENTAS DOS MÓDULOS:\n- consultas_buscar \{/);
    assert.doesNotMatch(A.sistemaOrquestrador({ nome: 'Lia', acervo: true, anexos: 0 }), /FERRAMENTAS DOS MÓDULOS/);
    // A fonte de módulo mostra mais texto ao orquestrador (a lista de documentos para abrir).
    const e = A.estadoParaOrquestrador({ pergunta: 'p', historico: '', plano: [], buscas: [], lidas: [], anexos: [], passo: 1, total: 3,
        fontes: [{ n: 1, doc_id: '', titulo: 'Consultas', pag_ini: 0, pag_fim: 0, trecho: 'y'.repeat(1000), rotulo: null, link: '/x' }] });
    assert.ok(e.includes('y'.repeat(1000)));
});

test('perfil liga as ferramentas dos módulos; agente só as do acervo', () => {
    const p = P.persoLimpa({
        agentes: [{ nome: 'Analista', descricao: 'd', instrucoes: 'i', ferramentas: ['acervo_buscar', 'consultas'] }],
        perfis: [{ nome: 'Completo', descricao: 'd', agentes: ['analista'], ferramentas: ['acervo_buscar', 'consultas', 'nao_existe'], padrao: true, ferramentas_v: 2 }],
    }, new Set());
    assert.deepEqual(p.agentes[0].ferramentas, ['acervo_buscar']);
    assert.deepEqual(p.perfis[0].ferramentas, ['acervo_buscar', 'consultas']);
    // Sem perfis: tudo ligado (o módulo ainda precisa estar ativo no órgão).
    assert.ok(P.resolverPerfil(P.persoDe({}), null).ferramentas.includes('processo_eletronico'));
});
