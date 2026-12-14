// Método do parecerista (docs/ANALISE_PRELIMINAR.md 13): onde entra e o que a checagem sem IA pega.
const test = require('node:test');
const assert = require('node:assert/strict');
const PR = require('../lib/shared/labParecerista');
const G = require('../lib/shared/labApoioAgentes');
const M = require('../lib/shared/labApoioMotor');
const BS = require('../lib/shared/labBibliotecaSigo');
const CH = require('../lib/shared/labChecagem');

test('pedido de parecer ou manifestação liga o método; manifestação de cidadão não', () => {
    for (const t of ['Elabore parecer sobre a contratação', 'Preciso de uma MANIFESTAÇÃO sobre o pedido', 'pareceres anteriores sobre nepotismo', 'análise opinativa do caso'])
        assert.equal(PR.pedeParecer(t), true, t);
    for (const t of ['Quantos processos vencem hoje?', 'Responda a manifestação do cidadão', 'manifestação na ouvidoria', 'aparecer na lista'])
        assert.equal(PR.pedeParecer(t), false, t);
});

test('o método traz foco no conteúdo, análise do precedente, fundamentação pendente e controle final', () => {
    assert.match(PR.METODO_PARECERISTA, /Não escreva preâmbulo, cabeçalho, número de processo/);
    assert.match(PR.METODO_PARECERISTA, /\(a\) o resultado, \(b\) os fundamentos/);
    assert.match(PR.METODO_PARECERISTA, /\[FUNDAMENTAÇÃO PENDENTE: o que falta pesquisar\]/);
    assert.match(PR.METODO_PARECERISTA, /CONTROLE FINAL/);
});

test('a minuta da análise preliminar usa o método e não copia a forma dos modelos de estilo', () => {
    const s = M.sistemaMinuta('acervo', 'Abre com "Senhor Promotor".');
    assert.ok(s.includes(PR.METODO_PARECERISTA));
    assert.match(s, /não copie deles cabeçalho, preâmbulo, identificação, ementa, fecho nem assinatura/);
    assert.match(s, /GUIA DE ESTILO DO ÓRGÃO \(vale no que não contrariar o método acima\)/);
    for (const m of ['processes', 'expedientes', 'parcerias']) {
        assert.doesNotMatch(G.SKILLS_APOIO[m].estrutura, /^EMENTA|I\. RELATÓRIO/, m);
        assert.ok(G.SKILLS_APOIO[m].checagem.some((r) => r.texto.includes('ratio decidendi')), m);
    }
    const c = CH.checar('MINUTA\nNo caso em tela, tal qual no precedente, aplica-se a ratio decidendi.\nCONCLUSÃO', [{ nome: 'p', checagem: G.SKILLS_APOIO.processes.checagem }]);
    assert.equal(c.falhas.length, 1, 'fórmula proibida pelo método');
});

test('biblioteca do SIGO (desde a v6): a skill Parecer é a do método, sem ementa obrigatória', () => {
    assert.ok(BS.VERSAO_BIBLIOTECA_SIGO >= 6);
    const s = BS.BIBLIOTECA_SIGO.skills.find((k) => k.id === 'sigo-parecer');
    assert.ok(s.instrucoes.includes(PR.METODO_PARECERISTA));
    assert.match(s.descricao, /Importante em todo pedido de parecer ou manifestação/);
    assert.ok(!s.checagem.some((r) => r.texto === 'EMENTA'));
    assert.doesNotMatch(s.modelo_saida, /EMENTA|Nome e cargo/);
});
