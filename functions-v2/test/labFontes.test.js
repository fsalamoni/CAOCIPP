// Laboratório, etapa 6: fontes internas. Regra, filtros, sigilo (D4), documentos que entram, capa e identificador fixo.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../lib/shared/labFontes');

const regra = (extra = {}) => F.regraLimpa({ nome: 'Arquivados', modulo: 'pe', ...extra });

test('regra: limpa, recusa o que não serve e só o PE e Consultas aceitam sigilo', () => {
    assert.throws(() => F.regraLimpa({ nome: 'x' }), F.InvalidoFonte);
    assert.throws(() => F.regraLimpa({ modulo: 'pe' }), /nome/);
    assert.throws(() => regra({ documentos: 'especies' }), /tipo de documento/);
    assert.throws(() => regra({ desde: '2026-02-01', ate: '2026-01-01' }), /período/);
    const r = regra({ situacoes: ['arquivado', 'inventada'], unidades: ['u1'], documentos: 'especies', especies: ['Parecer', 'Parecer'], incluir_restrito: true });
    assert.deepEqual(r.situacoes, ['arquivado']);
    assert.deepEqual(r.especies, ['Parecer']);
    assert.equal(r.incluir_restrito, true);
    assert.equal(r.ativa, true);
    const e = F.regraLimpa({ nome: 'E', modulo: 'expedientes', tipos: ['x'], unidades: ['u'], incluir_restrito: true, documentos: 'especies', especies: ['aprovados', 'Parecer'] });
    assert.deepEqual([e.tipos, e.unidades, e.incluir_restrito, e.especies], [[], [], false, ['aprovados']]);
});

test('sigilo: PE restrito e Consulta com restrição ficam fora sem a marcação expressa', () => {
    assert.equal(F.restrito('pe', { sigilo: 'restrito' }), true);
    assert.equal(F.restrito('pe', { sigilo: 'normal' }), false);
    for (const v of [true, 'Sim', 'Restrição de Acesso']) assert.equal(F.restrito('consultas', { access_restriction: v }), true, String(v));
    for (const v of [false, '', 'Não', undefined]) assert.equal(F.restrito('consultas', { access_restriction: v }), false, String(v));
    assert.equal(F.restrito('consultas', { anonymized: true }), true);
    assert.equal(F.restrito('parcerias', { access_restriction: true }), false);
    const ficha = F.fichaDe('pe', { status: 'arquivado', sigilo: 'restrito', unidade_atual: 'u1', autuado_em: '2026-03-02T10:00:00Z' });
    assert.equal(F.registroEntra(regra(), ficha), false);
    assert.equal(F.registroEntra(regra({ incluir_restrito: true }), ficha), true);
});

test('filtros: situação, tipo (sem acento e caixa), unidade, período; excluído nunca entra', () => {
    const f = F.fichaDe('pe', { status: 'arquivado', tipo_id: 't1', unidade_atual: 'u1', autuado_em: '2026-03-02T10:00:00Z' });
    assert.equal(f.entrada, '2026-03-02');
    assert.equal(F.registroEntra(regra({ situacoes: ['arquivado'], tipos: ['t1'], unidades: ['u1'], desde: '2026-01-01', ate: '2026-12-31' }), f), true);
    assert.equal(F.registroEntra(regra({ situacoes: ['em_tramitacao'] }), f), false);
    assert.equal(F.registroEntra(regra({ unidades: ['u2'] }), f), false);
    assert.equal(F.registroEntra(regra({ desde: '2026-04-01' }), f), false);
    assert.equal(F.registroEntra(regra(), F.fichaDe('pe', { status: 'excluido' })), false);
    const c = F.fichaDe('consultas', { matter_category: 'Licitações', entry_date: '05/01/2026' }, 'Na pasta');
    assert.equal(F.registroEntra(F.regraLimpa({ nome: 'c', modulo: 'consultas', tipos: ['licitacoes'], situacoes: ['Na pasta'] }), c), true);
    assert.equal(c.entrada, '2026-01-05');
});

test('documentos: PE só juntado e não desentranhado; registros só aprovado ou anexo', () => {
    const todos = regra({ documentos: 'todos' });
    assert.equal(F.documentoEntra(todos, { status: 'juntado', tipo: 'Despacho' }), true);
    assert.equal(F.documentoEntra(todos, { status: 'minuta' }), false);
    assert.equal(F.documentoEntra(todos, { status: 'juntado', desentranhado: { em: 'x' } }), false);
    assert.equal(F.documentoEntra(regra({ documentos: 'especies', especies: ['parecer'] }), { status: 'juntado', tipo: 'Parecer' }), true);
    assert.equal(F.documentoEntra(regra({ documentos: 'especies', especies: ['parecer'] }), { status: 'juntado', tipo: 'Despacho' }), false);
    assert.equal(F.documentoEntra(regra(), { status: 'juntado' }), false);
    const r = F.regraLimpa({ nome: 'c', modulo: 'consultas', documentos: 'especies', especies: ['aprovados'] });
    assert.equal(F.documentoEntra(r, { papel: 'minuta', situacao: 'aprovado' }), true);
    assert.equal(F.documentoEntra(r, { papel: 'minuta', situacao: 'elaboracao' }), false);
    assert.equal(F.documentoEntra(r, { papel: 'anexo' }), false);
});

test('capa e identificador: texto legível sem dados de contato das partes; id fixo', () => {
    const capa = F.capaDe('pe', 'p1', { numero: '000001/2026', assunto: 'Transporte escolar', status: 'arquivado', partes: [{ nome: 'Município X', polo: 'Requerido', email: 'a@b.c', documento: '123' }] }, { tipo: 'Inquérito', unidade: 'Promotoria' });
    assert.match(capa, /Processo: 000001\/2026/);
    assert.match(capa, /Tipo: Inquérito/);
    assert.match(capa, /Situação: Arquivado/);
    assert.match(capa, /Partes: Município X, Requerido/);
    assert.doesNotMatch(capa, /a@b\.c|123/);
    assert.match(F.capaDe('consultas', 'c1', { process_number: '00123/2026', matter_object: 'Licitação' }), /Número PGEA: 00123\/2026/);
    assert.equal(F.idFonte('r', 'p', 'd'), F.idFonte('r', 'p', 'd'));
    assert.notEqual(F.idFonte('r', 'p', 'd'), F.idFonte('r', 'p', null));
    assert.notEqual(F.idFonte('r', 'p', 'd', 'a1'), F.idFonte('r', 'p', 'd'));
    assert.match(F.idFonte('r', 'p', null), /^f_[0-9a-f]{24}$/);
});
