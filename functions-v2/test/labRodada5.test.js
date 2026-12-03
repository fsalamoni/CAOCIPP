// Rodada 5 (docs/LABORATORIO.md 6.37 a 6.41): esclarecimento, fora do escopo, pseudonimização, temperatura e crítico por eixos.
const test = require('node:test');
const assert = require('node:assert/strict');
const SG = require('../lib/shared/labSeguranca');
const A = require('../lib/shared/labAssistente');
const P = require('../lib/shared/labPerso');

test('E1: pergunta de esclarecimento é lida, com até 4 opções sem repetir', () => {
    assert.deepEqual(A.lerAcao('{"acao":"perguntar","pergunta":" Qual peça? ","opcoes":["Parecer","Ofício","Parecer","a","b","c"]}'),
        { acao: 'perguntar', pergunta: 'Qual peça?', opcoes: ['Parecer', 'Ofício', 'a', 'b'] });
    assert.equal(A.lerAcao('{"acao":"perguntar","pergunta":""}'), null);
    const base = { nome: 'Lia', acervo: true, anexos: 0 };
    assert.ok(A.sistemaOrquestrador({ ...base, esclarecer: true }).includes('"acao":"perguntar"'));
    assert.ok(!A.sistemaOrquestrador(base).includes('"acao":"perguntar"'), 'sem a opção, o orquestrador nem conhece a ação');
    assert.equal(A.configAssistente({}).esclarecer, true);
    assert.equal(A.configAssistente({ esclarecer: false }).esclarecer, false);
});

test('E2: fora do escopo casa palavra ou expressão inteira, sem acento nem maiúscula', () => {
    const termos = ['previsão do tempo', 'Futebol'];
    assert.equal(A.foraDoEscopo('Qual a PREVISAO do tempo para amanhã?', termos), 'previsão do tempo');
    assert.equal(A.foraDoEscopo('quem ganhou o futebol?', termos), 'Futebol');
    assert.equal(A.foraDoEscopo('qual o tempo de serviço exigido?', termos), null, 'só a expressão inteira');
    assert.equal(A.foraDoEscopo('futebolística', termos), null, 'pedaço de palavra não casa');
    assert.equal(A.foraDoEscopo('qualquer coisa', []), null);
    const c = A.configAssistente({ fora_escopo: { termos: [' futebol ', 'futebol', 'ab', '<x>'], mensagem: 'Fora.' } });
    assert.deepEqual(c.fora_escopo.termos, ['futebol'], 'limpa, tira repetido e termo com menos de 3 letras');
    assert.ok(A.respostaForaEscopo(c).startsWith('Fora.'));
    assert.ok(A.respostaForaEscopo(A.configAssistente({})).startsWith(A.MENSAGEM_FORA_ESCOPO));
});

test('E3: pseudonimização troca, mantém a mesma marca para o mesmo dado e restaura', () => {
    const p = SG.novosPseudonimos();
    const t = SG.pseudonimizar('CPF 123.456.789-09 e 12345678909, e-mail Ana@mp.br, CNPJ 12.345.678/0001-90, fone (51) 99999-1234. Processo 5001234-56.2024.8.21.0001.', p);
    assert.equal(t, 'CPF [CPF_3] e [CPF_3], e-mail [EMAIL_1], CNPJ [CNPJ_2], fone [TEL_4]. Processo 5001234-56.2024.8.21.0001.');
    assert.equal(SG.pseudonimizar('de novo ana@mp.br', p), 'de novo [EMAIL_1]', 'o mapa vale para o turno inteiro');
    assert.deepEqual([...p.tipos].sort(), ['CNPJ', 'CPF', 'e-mail', 'telefone']);
    assert.equal(SG.restaurar('O titular do [CPF_3] escreveu de [EMAIL_1]; [CPF_99] não existe.', p), 'O titular do 123.456.789-09 escreveu de Ana@mp.br; [CPF_99] não existe.');
    assert.equal(SG.restaurarParcial('Contato: [EMAIL_1] e [CP', p), 'Contato: Ana@mp.br e ');
    assert.equal(SG.restaurarParcial('Contato: [TEL_', p), 'Contato: ');
});

test('E3: marca que já vinha no texto não vira dado de outra pessoa', () => {
    const p = SG.novosPseudonimos();
    const t = SG.pseudonimizar('Texto com [CPF_1] digitado e o CPF 111.222.333-44.', p);
    assert.equal(t, 'Texto com (CPF 1) digitado e o CPF [CPF_1].');
    assert.equal(SG.restaurar(t, p), 'Texto com (CPF 1) digitado e o CPF 111.222.333-44.');
    assert.equal(SG.restaurar('nada a trocar [CPF_1]', SG.novosPseudonimos()), 'nada a trocar [CPF_1]');
    assert.equal(A.configAssistente({}).pseudonimizar, false);
});

test('E4: temperatura do agente fica entre 0 e 1, com uma casa; vazia é nula', () => {
    assert.deepEqual([P.temperaturaDe(0.14), P.temperaturaDe('0.7'), P.temperaturaDe(5), P.temperaturaDe(-1), P.temperaturaDe(0)], [0.1, 0.7, 1, 0, 0]);
    assert.deepEqual([P.temperaturaDe(''), P.temperaturaDe(null), P.temperaturaDe(undefined), P.temperaturaDe('x')], [null, null, null, null]);
    const p = P.persoDe({ agentes: [{ nome: 'A', descricao: 'd', instrucoes: 'i', temperatura: 0.1 }, { nome: 'B', descricao: 'd', instrucoes: 'i' }] });
    assert.deepEqual(p.agentes.map((a) => a.temperatura), [0.1, null]);
});

test('E5: a nota do crítico não passa do pior eixo crítico (fidelidade e citações)', () => {
    const n = A.lerNota('{"nota":9,"eixos":{"fidelidade":5,"citacoes":8,"completude":9,"clareza":10},"problemas":["fidelidade: valor errado"]}');
    assert.equal(n.nota, 5);
    assert.equal(A.textoNota(n), 'nota 5/10 (fidelidade 5, citações 8, completude 9, clareza 10)');
    assert.equal(A.lerNota('{"nota":6,"eixos":{"fidelidade":9,"citacoes":9,"completude":4,"clareza":9}}').nota, 6, 'eixo não crítico não rebaixa');
    assert.equal(A.lerNota('{"eixos":{"fidelidade":8,"citacoes":6,"completude":10,"clareza":10}}').nota, 6, 'sem nota: média, limitada pelo pior crítico');
    assert.deepEqual(A.lerNota('{"nota":7,"problemas":[]}'), { nota: 7, problemas: [] }, 'formato antigo continua valendo');
    assert.equal(A.textoNota({ nota: 7, problemas: [] }), 'nota 7/10');
    assert.equal(A.lerNota('{"problemas":["x"]}'), null);
    assert.ok(A.SISTEMA_CRITICO.includes('"eixos"'));
});

test('E6: tese limpa — título e texto obrigatórios, tamanho limitado e nome de arquivo seguro', () => {
    const AC = require('../lib/shared/labAcervo');
    const texto = 'Aplica-se quando o aditivo supera o limite legal de acréscimo do contrato.';
    const t = AC.teseLimpa('  Aditivo: acima do   limite/25%? ', `${texto}\r\n`);
    assert.deepEqual(t, { titulo: 'Aditivo: acima do limite/25%?', nome_arquivo: 'Aditivo acima do limite 25%.md', md: `# Aditivo: acima do limite/25%?\n\n${texto}\n` });
    assert.throws(() => AC.teseLimpa('Tese', texto), /título/);
    assert.throws(() => AC.teseLimpa('Título bom', 'curto'), /curto demais/);
    assert.throws(() => AC.teseLimpa('Título bom', 'a'.repeat(AC.MAX_TESE + 1)), /12\.000/);
    assert.ok(AC.MIMES_ACERVO.has('text/markdown'));
});
