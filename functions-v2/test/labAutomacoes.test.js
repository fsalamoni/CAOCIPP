// Laboratório, etapa 14: ações automáticas, scripts e Conector de PC (regras puras).
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../lib/shared/labAutomacoes');
const { mesclarPlataforma } = require('../lib/shared/laboratorio');

const base = { nome: ' Triagem ', pedido: 'Classifique', responsavel: 'u1', gatilho: { tipo: 'agenda', dias: [1, 3, 3, 9], hora: '07:30' } };

test('automação: limpa, exige nome, pedido, responsável, dia na agenda e justificativa no modo tudo', () => {
    const a = U.automacaoLimpa({ ...base, modo: 'xyz', limites: { teto_execucao_brl: 999, teto_mes_brl: -1, max_itens: 3.6 }, disparam: ['u2', 'u2', 'ruim id'] }, 'novo');
    assert.equal(a.id, 'novo');
    assert.equal(a.nome, 'Triagem');
    assert.deepEqual(a.gatilho.dias, [1, 3]);
    assert.equal(a.modo, 'propor');
    assert.equal(a.ativa, false);
    assert.deepEqual(a.limites, { teto_execucao_brl: 50, teto_mes_brl: 0.1, max_itens: 4 });
    assert.deepEqual(a.disparam, ['u2']);
    assert.throws(() => U.automacaoLimpa({ ...base, nome: '' }, 'x'), /nome/);
    assert.throws(() => U.automacaoLimpa({ ...base, pedido: ' ' }, 'x'), /pedido/);
    assert.throws(() => U.automacaoLimpa({ ...base, responsavel: '' }, 'x'), /responsável/);
    assert.throws(() => U.automacaoLimpa({ ...base, gatilho: { tipo: 'agenda', dias: [] } }, 'x'), /dia/);
    assert.throws(() => U.automacaoLimpa({ ...base, modo: 'tudo', justificativa: 'curta' }, 'x'), /justificativa/);
    assert.equal(U.automacaoLimpa({ ...base, modo: 'tudo', justificativa: 'Rotina aprovada pela chefia em ata' }, 'x').modo, 'tudo');
    assert.equal(U.automacaoLimpa({ ...base, gatilho: { tipo: 'evento', evento: 'nada' } }, 'x').gatilho.evento, 'pe_autuado');
});

test('agenda: próxima rodada no horário de Brasília', () => {
    // Quinta 03/12/2026 10:00 em Brasília = 13:00 UTC.
    const agora = Date.UTC(2026, 11, 3, 13, 0);
    // Segunda e quarta às 07:30: a de hoje já passou → segunda 07/12 07:30 (10:30 UTC).
    assert.equal(new Date(U.proximaAgenda([1, 3], '07:30', agora)).toISOString(), '2026-12-07T10:30:00.000Z');
    // Quinta às 11:00: ainda hoje.
    assert.equal(new Date(U.proximaAgenda([4], '11:00', agora)).toISOString(), '2026-12-03T14:00:00.000Z');
    // Sexta 23:30 em Brasília cai na sexta em UTC.
    assert.equal(new Date(U.proximaAgenda([5], '23:30', agora)).toISOString(), '2026-12-05T02:30:00.000Z');
    assert.equal(U.proximaAgenda([], '08:00', agora), null);
    assert.equal(U.mesDe(Date.UTC(2026, 11, 1, 1, 0)), '2026-11');
});

test('modo: o que roda sozinho numa automação', () => {
    const rev = { reversivel: true, irreversivel: false };
    const irr = { reversivel: false, irreversivel: true };
    assert.equal(U.rodaNaAutomacao('propor', rev, true), false);
    assert.equal(U.rodaNaAutomacao('reversiveis', rev, false), true);
    assert.equal(U.rodaNaAutomacao('reversiveis', irr, true), false);
    assert.equal(U.rodaNaAutomacao('tudo', irr, false), false);
    assert.equal(U.rodaNaAutomacao('tudo', irr, true), true);
});

test('scripts: passos declarativos, domínios, cofre fora do resultado e do PC', () => {
    const v = U.versaoLimpa({
        tipo: 'web', dominios: ['https://www.tce.rs.gov.br/x', 'lixo', '*.jus.br'], entradas: [{ nome: 'cnpj', rotulo: 'CNPJ' }, { nome: 'Ruim' }],
        passos: [
            { tipo: 'abrir', url: 'https://www.tce.rs.gov.br/busca?q={{cnpj}}', metodo: 'POST', campos: { usuario: '{{cofre.tce_usuario}}' } },
            { tipo: 'extrair', inicio: 'Situação:', fim: '</p>' },
            { tipo: 'resultado', texto: 'Situação: {{trecho}}' },
        ],
    });
    assert.deepEqual(v.dominios, ['www.tce.rs.gov.br', '*.jus.br']);
    assert.deepEqual(v.entradas, [{ nome: 'cnpj', rotulo: 'CNPJ', padrao: '' }]);
    assert.deepEqual(U.credenciaisUsadas(v), ['tce_usuario']);
    assert.throws(() => U.versaoLimpa({ tipo: 'web', dominios: ['a.br'], passos: [{ tipo: 'abrir', url: 'http://a.br' }] }), /https/);
    assert.throws(() => U.versaoLimpa({ tipo: 'web', passos: [{ tipo: 'abrir', url: 'https://a.br' }] }), /domínios/);
    assert.throws(() => U.versaoLimpa({ tipo: 'web', dominios: ['a.br'], passos: [{ tipo: 'resultado', texto: '{{cofre.x}}' }] }), /cofre/);
    assert.throws(() => U.versaoLimpa({ tipo: 'web', passos: [{ tipo: 'mover', de: 'a', para: 'b' }] }), /não existe/);
    assert.throws(() => U.versaoLimpa({ tipo: 'web', passos: [] }), /ao menos um/);
    assert.throws(() => U.versaoLimpa({ tipo: 'pc', dominios: ['intra.mp'], passos: [{ tipo: 'abrir', url: 'http://intra.mp/{{cofre.s}}' }] }), /cofre/);
    assert.throws(() => U.versaoLimpa({ tipo: 'pc', passos: [{ tipo: 'ler', arquivo: '../../etc/passwd' }] }), /\.\./);
    assert.throws(() => U.versaoLimpa({ tipo: 'pc', passos: [{ tipo: 'renomear', arquivo: 'a.txt', novo_nome: 'x/y' }] }), /barra/);
    const pc = U.versaoLimpa({ tipo: 'pc', dominios: ['intranet.mprs.mp.br'], passos: [{ tipo: 'listar', pasta: 'Entrada' }, { tipo: 'abrir', url: 'http://intranet.mprs.mp.br/x' }, { tipo: 'mover', de: 'Entrada/a.pdf', para: 'Arquivo' }] });
    assert.equal(pc.passos.length, 3);
    assert.equal(U.precisaAprovar(pc.passos, U.politicaLimpa({})), true);
    assert.equal(U.precisaAprovar(pc.passos, U.politicaLimpa({ mover: 'sempre' })), false);
    assert.equal(U.precisaAprovar(pc.passos.slice(0, 2), U.politicaLimpa({})), false);
});

test('scripts: modelos, extração e assinatura do comando', () => {
    assert.equal(U.preencherModelo('a {{x}} {{cofre.s}} {{nada}}', { x: '1' }), 'a 1 {{cofre.s}} ');
    assert.equal(U.preencherModelo('{{cofre.s}}', {}, { s: 'segredo' }), 'segredo');
    assert.equal(U.extrairEntre('<p>Situação: REGULAR</p>', 'situação:', '</p>'), 'REGULAR');
    assert.equal(U.extrairEntre('sem marcador', 'x', ''), '');
    const c = { id: 'c1', passos: [{ tipo: 'listar', pasta: 'A' }], dominios: [], expira_em: 123 };
    const a = U.assinarComando('h', c);
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.notEqual(U.assinarComando('h', { ...c, expira_em: 124 }), a);
    assert.notEqual(U.assinarComando('outra', c), a);
});

test('plataforma: chave de agir começa parada não e irreversíveis desligadas', () => {
    assert.deepEqual(mesclarPlataforma({}).agir, { parado: false, motivo: '', irreversiveis_automaticas: false });
    assert.equal(mesclarPlataforma({ agir: { parado: true, motivo: 'x', irreversiveis_automaticas: true } }).agir.irreversiveis_automaticas, true);
});

test('script de PC: entradas preenchidas no servidor, {{trecho}} fica para o computador', () => {
    const v = U.versaoLimpa({ tipo: 'pc', entradas: [{ nome: 'pasta', rotulo: 'Pasta', padrao: 'Entrada' }], passos: [{ tipo: 'listar', pasta: '{{pasta}}' }, { tipo: 'resultado', texto: 'Ramal {{trecho}} em {{pasta}}' }] });
    assert.deepEqual(U.passosPC(v, {}).map((p) => p.pasta || p.texto), ['Entrada', 'Ramal {{trecho}} em Entrada']);
    assert.equal(U.passosPC(v, { pasta: 'Saída "x"' })[0].pasta, 'Saída "x"');
});
