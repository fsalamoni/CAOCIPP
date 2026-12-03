// D1: checagem da peça sem IA (regras por skill e normas revogadas).
const test = require('node:test');
const assert = require('node:assert/strict');
const CK = require('../lib/shared/labChecagem');
const P = require('../lib/shared/labPerso');

test('D1: regras limpas, conferência e normas revogadas', () => {
    const regras = CK.regrasDe([
        { tipo: 'deve_ter', texto: 'Lei 7.347 | Lei nº 7.347', motivo: 'LACP' },
        { tipo: 'nao_pode_ter', texto: 'data venia' },
        { tipo: 'x', texto: 'Ministério Público' },
        { tipo: 'deve_ter', texto: ' | ' },
    ]);
    assert.equal(regras.length, 3);
    assert.equal(regras[2].tipo, 'deve_ter', 'tipo inválido vira deve_ter');
    const skills = [{ nome: 'ACP', checagem: regras }];
    const ok = CK.checar('O MINISTERIO PUBLICO propõe, com base na Lei nº 7.347/1985, ...', skills);
    assert.deepEqual(ok, { falhas: [], avisos: [] });
    const ruim = CK.checar('Com a devida Data Vênia, conforme a Lei 8.666/93 e a Lei 10.520.', skills);
    assert.equal(ruim.falhas.length, 3);
    assert.match(ruim.falhas[0], /falta Lei 7\.347 ou Lei nº 7\.347 \(LACP\) \[skill ACP\]/);
    assert.match(ruim.falhas[1], /tem data venia, que não pode/);
    assert.equal(ruim.avisos.length, 2);
    assert.match(CK.resumoChecagem(ruim), /^Checagem da peça: falta .*atenção, cita a Lei 8\.666\/1993/);
    assert.equal(CK.resumoChecagem({ falhas: [], avisos: [] }), 'Checagem da peça: tudo certo.');
    assert.equal(CK.regrasDe(new Array(20).fill({ texto: 'a' })).length, 15);
});

test('D1: skill com checagem e pipeline com skill da peça final', () => {
    const p = P.persoLimpa({
        skills: [{ nome: 'ACP', descricao: 'Ação civil pública', instrucoes: 'Estruture.', checagem: [{ tipo: 'deve_ter', texto: '7.347' }] }],
        pipelines: [
            { nome: 'Com skill', descricao: 'x', skill: 'acp', passos: [{ titulo: 'R', agente: 'redator', instrucao: 'Redija {entrada}' }] },
            { nome: 'Skill sumida', descricao: 'x', skill: 'nao-existe', passos: [{ titulo: 'R', agente: 'redator', instrucao: 'Redija' }] },
        ],
    }, null);
    assert.equal(p.skills[0].checagem[0].texto, '7.347');
    assert.deepEqual(p.pipelines.map((x) => x.skill), ['acp', '']);
    assert.throws(() => P.persoLimpa({ skills: [{ nome: 'S', descricao: 'd', instrucoes: 'i', checagem: [{ texto: '<b>' }] }] }, null), /só texto/);
    // No pacote, a skill da peça final acompanha a troca de id.
    const j = P.juntarPacote(p, P.pacoteDe(p, 'O'));
    const nova = j.perso.pipelines.find((x) => x.nome === 'Com skill' && x.id !== 'com-skill');
    assert.equal(nova.skill, j.perso.skills.find((k) => k.id !== 'acp').id);
});
