// Laboratório: regras puras de autorização e liga/desliga. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const {
    mesclarPlataforma, motivoBloqueio, orgAutorizado, labDoOrgao, aplicarSubmodulos, nomeSimples, PLATAFORMA_PADRAO,
} = require('../lib/shared/laboratorio');
const { hasOrgPermission, sanitizePermissions } = require('../lib/shared/permissions');

test('sem configuração da plataforma: piloto, nenhum órgão autorizado', () => {
    const p = mesclarPlataforma(undefined);
    assert.deepEqual(p, { ...PLATAFORMA_PADRAO, emergencia: { ativa: false, motivo: '' } });
    assert.equal(orgAutorizado(p, 'o1'), false);
});

test('autorização: lista e todos', () => {
    assert.equal(orgAutorizado(mesclarPlataforma({ orgaos_modo: 'lista', orgaos: ['o1'] }), 'o1'), true);
    assert.equal(orgAutorizado(mesclarPlataforma({ orgaos_modo: 'lista', orgaos: ['o1'] }), 'o2'), false);
    assert.equal(orgAutorizado(mesclarPlataforma({ orgaos_modo: 'todos' }), 'o2'), true);
});

test('motivo do bloqueio na ordem: chave geral, suspensão, autorização, emergência', () => {
    const ok = mesclarPlataforma({ orgaos_modo: 'todos' });
    const base = { flagLigada: true, plataforma: ok, orgId: 'o1', orgSuspensa: false };
    assert.equal(motivoBloqueio(base), null);
    assert.match(motivoBloqueio({ ...base, flagLigada: false }), /não está disponível/);
    assert.match(motivoBloqueio({ ...base, orgSuspensa: true }), /suspenso/);
    assert.match(motivoBloqueio({ ...base, plataforma: mesclarPlataforma({}) }), /não foi autorizado/);
    assert.match(motivoBloqueio({ ...base, plataforma: mesclarPlataforma({ orgaos_modo: 'todos', emergencia: { ativa: true, motivo: 'teste' } }) }), /pausado.*teste/);
});

test('órgão sem o campo: tudo desligado (legado não ganha IA)', () => {
    assert.deepEqual(labDoOrgao({}), { ativo: false, acervo: { ativo: false }, assistente: { ativo: false }, agente_tela: { ativo: false } });
});

test('agente na tela exige o assistente', () => {
    const atual = { ativo: true, acervo: { ativo: false }, assistente: { ativo: true }, agente_tela: { ativo: true } };
    const r = aplicarSubmodulos(atual, { assistente: false });
    assert.equal(r.agente_tela.ativo, false);
    assert.equal(aplicarSubmodulos(atual, { acervo: 'sim' }).acervo.ativo, false, 'só booleano muda');
});

test('nome do módulo: texto simples, até 40', () => {
    assert.equal(nomeSimples('  Lab   IA ', 'Nome'), 'Lab IA');
    assert.throws(() => nomeSimples('', 'Nome'));
    assert.throws(() => nomeSimples('x'.repeat(41), 'Nome'));
    assert.throws(() => nomeSimples('<b>Lab</b>', 'Nome'));
});

test('atribuições do Laboratório: criador tem todas, delegado só as marcadas', () => {
    assert.equal(hasOrgPermission({ role: 'creator' }, 'configure_laboratorio'), true);
    assert.equal(hasOrgPermission({ role: 'member', permissions: { laboratorio_usar: true } }, 'configure_laboratorio'), false);
    const s = sanitizePermissions({ acervo_enviar: true, inventada: true });
    assert.equal(s.acervo_enviar, true);
    assert.equal('inventada' in s, false);
});

test('configurar o assistente e o acervo: cada um com a sua atribuição; configure_laboratorio vale pelas duas', () => {
    const { hasAnyOrgPermission, PERMISSOES_ASSISTENTE, PERMISSOES_ACERVO, ORG_PERMISSION_KEYS } = require('../lib/shared/permissions');
    const m = (permissions) => ({ role: 'member', permissions });
    assert.ok(ORG_PERMISSION_KEYS.includes('configure_assistente') && ORG_PERMISSION_KEYS.includes('configure_acervo'));
    assert.equal(hasAnyOrgPermission(m({ configure_assistente: true }), PERMISSOES_ASSISTENTE), true);
    assert.equal(hasAnyOrgPermission(m({ configure_assistente: true }), PERMISSOES_ACERVO), false);
    assert.equal(hasAnyOrgPermission(m({ configure_acervo: true }), PERMISSOES_ACERVO), true);
    assert.equal(hasAnyOrgPermission(m({ configure_acervo: true }), PERMISSOES_ASSISTENTE), false);
    assert.equal(hasAnyOrgPermission(m({ configure_laboratorio: true }), PERMISSOES_ASSISTENTE), true);
    assert.equal(hasAnyOrgPermission(m({ configure_laboratorio: true }), PERMISSOES_ACERVO), true);
    assert.equal(hasAnyOrgPermission(m({ configure_ia: true }), PERMISSOES_ASSISTENTE), false);
    assert.equal(hasAnyOrgPermission({ role: 'creator' }, PERMISSOES_ACERVO), true);
});
