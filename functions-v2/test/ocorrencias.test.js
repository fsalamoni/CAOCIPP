// Ocorrências da plataforma: acúmulo, aviso e degraus do sensor. Rodar: npm --prefix functions-v2 test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { janelaAtual, gravidadeEfetiva, deveAvisar, maior, idDaChave, ACUMULO } = require('../lib/platform/ocorrencias');
const { nivelDoUso, NIVEIS_USO, explicarFalha } = require('../lib/platform/uso');

const H = 3600000;

test('janela de acúmulo guarda só a última hora', () => {
    const agora = 10 * H;
    assert.deepEqual(janelaAtual([agora - 2 * H, agora - 30 * 60000], agora), [agora - 30 * 60000, agora]);
    assert.equal(janelaAtual(Array.from({ length: 80 }, (_, i) => agora - i), agora).length, 50);
});

test('repetição sobe um degrau: média 10x/h vira alta, alta 5x/h vira crítica', () => {
    assert.equal(gravidadeEfetiva('media', ACUMULO.media - 1), 'media');
    assert.equal(gravidadeEfetiva('media', ACUMULO.media), 'alta');
    assert.equal(gravidadeEfetiva('alta', ACUMULO.alta), 'critica');
    assert.equal(gravidadeEfetiva('baixa', 999), 'baixa');
    assert.equal(maior('alta', 'media'), 'alta');
});

test('aviso: crítica e alta avisam na hora; reaviso só depois do intervalo; média e baixa não', () => {
    const agora = 100 * H;
    assert.equal(deveAvisar('critica', null, agora), true);
    assert.equal(deveAvisar('alta', null, agora), true);
    assert.equal(deveAvisar('media', null, agora), false);
    assert.equal(deveAvisar('baixa', null, agora), false);
    assert.equal(deveAvisar('alta', { gravidade: 'alta', em: agora - H }, agora), false);
    assert.equal(deveAvisar('alta', { gravidade: 'alta', em: agora - 25 * H }, agora), true);
    assert.equal(deveAvisar('critica', { gravidade: 'critica', em: agora - 30 * 60000 }, agora), false);
    assert.equal(deveAvisar('critica', { gravidade: 'critica', em: agora - H }, agora), true);
    // Subiu de gravidade: avisa de novo na hora.
    assert.equal(deveAvisar('critica', { gravidade: 'alta', em: agora - 60000 }, agora), true);
});

test('registro mescla o documento e usa a gravidade de agora (não reavisa a cada 2 h nem fica presa em alta)', () => {
    const s = fs.readFileSync(path.join(__dirname, '../src/platform/ocorrencias.ts'), 'utf8');
    const corpo = s.slice(s.indexOf('export async function registrarOcorrencia'));
    assert.match(corpo, /\}, \{ merge: true \}\);/);
    assert.match(corpo, /const g = gravidadeEfetiva\(o\.gravidade, janela\.length\);/);
    // Leituras caíram para o degrau médio: sem reaviso, mesmo com aviso alto anterior.
    assert.equal(deveAvisar(gravidadeEfetiva('media', 1), { gravidade: 'alta', em: 0 }, 100 * H), false);
});

test('id da ocorrência não leva barra', () => {
    assert.equal(idDaChave('rotina:a/b c'), 'rotina:a_b_c');
});

test('degraus do sensor de uso', () => {
    assert.equal(nivelDoUso(10, NIVEIS_USO.leituras), null);
    assert.equal(nivelDoUso(50001, NIVEIS_USO.leituras), 'media');
    assert.equal(nivelDoUso(250001, NIVEIS_USO.leituras), 'alta');
    assert.equal(nivelDoUso(1000001, NIVEIS_USO.leituras), 'critica');
    assert.equal(nivelDoUso(70000, NIVEIS_USO.chamadas), 'media');
});

test('falha do monitoramento vira texto que diz o que fazer', () => {
    assert.match(explicarFalha(Object.assign(new Error('403 denied'), { status: 403 })), /monitoring\.viewer/);
    assert.match(explicarFalha(new Error('timeout')), /timeout/);
});

test('toda rotina que falha vira ocorrência (comRegistro registra)', () => {
    const s = fs.readFileSync(path.join(__dirname, '../src/shared/rotinas.ts'), 'utf8');
    assert.match(s, /registrarOcorrencia\(\{\s*chave: `rotina:/);
});
