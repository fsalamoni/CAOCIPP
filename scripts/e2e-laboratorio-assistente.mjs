// E2E da etapa 7 do Laboratório (docs/LABORATORIO.md): o assistente, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-assistente.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Sem rede: `labTeste/ia_simulada` liga o provedor simulado do emulador (orquestrador planeja, busca, lê e
// finaliza; crítico dá nota 6 e manda reescrever; um modelo "fora-do-ar" responde 503 para testar a reserva).
// Confere: permissões; atalho "quem é você" sem IA; assistente sem modelos; modelos fora do catálogo; turno
// completo com plano, busca, leitura, reserva de modelo, crítico, citação [1] e custo; acesso do acervo
// respeitado; uma resposta por vez; parar; turno largado retomado pela rotina; anexos de texto e imagem;
// exportar; renomear, fixar, apagar; as telas (citação abre o documento, trilha ao vivo, configuração).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const b64 = (s) => Buffer.from(s).toString('base64');
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const usos = async () => (await db.collection('labUso').get()).size;
/** Envia e roda (como a tela faz), devolvendo o turno pronto. */
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    return { ...r, t: await turno(r.conversa, r.turno) };
};

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const pessoa = async (email, nome, extra) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123' });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', active: true, user_name: nome, joined_at: new Date().toISOString(), ...extra });
    return u.uid;
};
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
await pessoa('le@teste.dev', 'Só Lê', { role: 'member', permissions: {} });
await pessoa('usa@teste.dev', 'Usa o Assistente', { role: 'member', permissions: { laboratorio_usar: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [
    { id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto', 'imagem'], nivel: 'rapido' },
    { id: 'gpt-fora-do-ar', nome: 'Fora do ar', entrada: 1, saida: 1, capacidades: ['texto'] },
    { id: 'text-embedding-3-small', nome: 'Embedding', entrada: 0.02, capacidades: ['embedding'] },
] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
await ac('vetores_salvar', { modelo: { provedor: 'openai', modelo: 'text-embedding-3-small' }, peso_palavras: 1, peso_sentido: 1 });

// 1) Permissões: sem "Usar o assistente" não conversa; configurar exige "Configurar o Laboratório".
await como('le@teste.dev');
let e = await cv('estado');
assert.deepEqual([e.disponivel, e.pode.usar, e.pode.configurar, e.config], [true, false, false, undefined]);
await recusa(cv('enviar', { pergunta: 'oi' }), /não foi liberado para você/);
await recusa(cv('config_salvar', { config: { identidade: { nome: 'X' } } }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');

// 2) "Quem é você" responde pela identidade, sem IA; sem modelos, o resto dá erro claro.
let antes = await usos();
let r = await perguntar('Quem é você?');
assert.equal(r.t.status, 'concluido');
assert.match(r.t.resposta, /Sou Assistente/);
assert.equal(await usos(), antes, 'atalho sem chamada de IA');
const convIdentidade = r.conversa;
r = await perguntar('Qual o prazo do transporte escolar?', { conversa: convIdentidade });
assert.equal(r.t.status, 'erro');
assert.match(r.t.erro, /não foi configurado/);

// 3) Configuração: modelo fora do catálogo recusado; orquestrador com reserva; crítico no esforço Profundo.
const M = (modelo) => ({ provedor: 'openai', modelo });
await recusa(cv('config_salvar', { config: { identidade: { nome: 'Lia' }, modelos: { orquestrador: [M('gpt-9')], redator: [M('gpt-4o-mini')] } } }), /catálogo/);
await recusa(cv('config_salvar', { config: { identidade: { nome: '' } } }), /nome/);
await cv('config_salvar', { config: {
    identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-fora-do-ar'), M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
    nota_minima: 7,
} });
e = await cv('estado');
assert.deepEqual([e.pronto, e.identidade.nome, e.esforcos.find((x) => x.id === 'profundo').critico], [true, 'Lia', true]);
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_ASSISTENTE_SALVO').get()).size === 1);
assert.equal((await cfg('estado')).ia.assistente_pronto, true);

// 4) Acervo: o parecer (todos veem) e uma nota restrita (só o admin).
const enviar = async (nome, texto, extra = {}) => (await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: nome, ...extra })).criados[0].id;
const idParecer = await enviar('parecer-transporte.txt', `Parecer sobre o transporte escolar do município. ${'O município deve garantir o transporte dos alunos da zona rural. '.repeat(80)}\n\nConclusão: recomenda nova licitação do transporte escolar.`);
const idSigilo = await enviar('nota-transporte-reservada.txt', `Nota reservada sobre o transporte escolar do município e a licitação. ${'Detalhes reservados da apuração em curso. '.repeat(120)}`, { acesso: { modo: 'restrito' } });
await ac('processar_fila');

// 5) Turno completo, esforço Profundo: plano, busca, leitura (pesquisador), reserva do orquestrador, crítico reescreve, citação.
antes = await usos();
r = await perguntar('transporte escolar do município', { esforco: 'profundo' });
const conv = r.conversa;
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.match(r.t.resposta, /^Resposta revisada\./, 'o crítico mandou reescrever');
assert.match(r.t.resposta, /\[1\]/);
assert.ok(r.t.fontes.length >= 1 && r.t.fontes[0].usada, 'fonte [1] citada');
assert.ok(r.t.fontes.some((f) => f.doc_id === idParecer));
assert.ok(r.t.custo_brl > 0 && r.t.ms >= 0);
assert.ok(r.t.plano.length === 3 && r.t.plano.every((p) => p.feito), 'plano concluído');
// 6.68: o turno do assistente também fica na barra "IA" de quem perguntou: plano + resposta, com o atalho da conversa.
const tarefaIA = async (id) => (await db.doc(`labTarefas/${id}`).get()).data();
{
    const tb = await tarefaIA(`turno_${r.turno}`);
    assert.deepEqual([tb.tipo, tb.total, tb.feitos, tb.erros, tb.oculta], ['assistente', 4, 4, 0, false]);
    assert.deepEqual(tb.abre, { tipo: 'conversa', id: conv });
    assert.match(tb.nome, /^Assistente: /);
    assert.equal(tb.etapa, undefined, 'terminada, não tem etapa atual');
}
const ev = await eventos(conv, r.turno);
const tipos = new Set(ev.map((x) => x.tipo));
for (const t of ['entendimento', 'plano', 'busca', 'fonte', 'leitura', 'fallback', 'chamada', 'redacao', 'critica', 'fim']) assert.ok(tipos.has(t), `evento ${t}`);
assert.match(ev.find((x) => x.tipo === 'fallback').texto, /gpt-fora-do-ar não respondeu agora; continuei com gpt-4o-mini/);
// B1: conferência por regras (padrão) registrada no turno e na trilha.
assert.deepEqual([r.t.conferencia?.modo, r.t.conferencia?.problemas.length], ['regras', 0]);
assert.ok(r.t.conferencia.frases >= 1);
assert.ok(ev.some((x) => x.tipo === 'conferencia' && /nenhuma divergência/.test(x.texto)));
assert.ok(ev.filter((x) => x.tipo === 'chamada').every((x) => /tokens/.test(x.tecnico)), 'detalhe técnico nas chamadas');
const finalidades = new Set((await db.collection('labUso').get()).docs.slice(0).map((x) => x.data().finalidade));
for (const f of ['assistente:orquestrador', 'assistente:redator', 'assistente:critico', 'assistente:pesquisador']) assert.ok(finalidades.has(f), f);
assert.ok((await db.collection('labUso').where('erro', '!=', null).get()).docs.some((x) => x.data().modelo === 'gpt-fora-do-ar'), 'falha registrada no uso');
assert.ok(await usos() > antes);
// O admin vê a nota restrita; a outra pessoa não (busca com o acesso de quem pergunta).
assert.ok(r.t.fontes.some((f) => f.doc_id === idSigilo), 'admin (quem enviou) vê a nota restrita');

// 5b) G1: busca dirigida. Filtro da taxonomia (só o parecer está classificado), filtro sem resultado refeito sem ele,
// duas consultas num passo e estado enxuto.
await db.collection('labDocs').doc(idParecer).update({ classificacao: { tipo: 'Parecer', area: null, assunto: null, natureza: null } });
let g1 = await perguntar('transporte escolar filtro tipo parecer', { esforco: 'medio' });
assert.equal(g1.t.status, 'concluido', g1.t.erro);
assert.deepEqual(g1.t.fontes.map((f) => f.doc_id), [idParecer], 'só o documento do tipo Parecer');
let evg = await eventos(g1.conversa, g1.turno);
assert.ok(evg.some((x) => x.tipo === 'busca' && /filtros: tipo Parecer/.test(x.texto)), 'trilha mostra o filtro na grafia da taxonomia');
g1 = await perguntar('transporte escolar filtro tipo Ofício', { esforco: 'medio' });
evg = await eventos(g1.conversa, g1.turno);
assert.ok(evg.some((x) => x.tipo === 'aviso' && /refiz a busca sem eles/.test(x.texto)), 'sem resultado, busca de novo sem filtro');
assert.ok(g1.t.fontes.some((f) => f.doc_id === idSigilo) && g1.t.fontes.some((f) => f.doc_id === idParecer));
g1 = await perguntar('transporte escolar filtro tipo Inexistente', { esforco: 'medio' });
evg = await eventos(g1.conversa, g1.turno);
assert.ok(evg.some((x) => x.tipo === 'busca' && /buscando "transporte escolar"\.$/.test(x.texto)), 'filtro fora da taxonomia é ignorado');
g1 = await perguntar('transporte escolar e também licitação', { esforco: 'medio' });
evg = await eventos(g1.conversa, g1.turno);
assert.deepEqual(evg.filter((x) => x.tipo === 'busca').map((x) => /buscando "(.*)"/.exec(x.texto)[1]), ['transporte escolar', 'licitação'], 'duas consultas num passo');

// 5c) G2: verificar e replanejar (desligado por padrão). Com nota mínima 9, a completude 8 do crítico ("Faltou…") vira
// lacuna: uma busca de complemento, nota nova e reescrita com ela; desligado, nada disso.
const cfgG2 = (await cv('estado')).config;
assert.equal(cfgG2.replanejar, false, 'replanejar desligado por padrão');
await cv('config_salvar', { config: { ...cfgG2, replanejar: true, nota_minima: 9 } });
const idEdital = await enviar('edital-licitacao.txt', `Edital de licitação do transporte. ${'Cláusulas do edital e prazos da licitação. '.repeat(40)}`);
await ac('processar_fila');
g1 = await perguntar('transporte escolar do município', { esforco: 'profundo' });
assert.equal(g1.t.status, 'concluido', g1.t.erro);
evg = await eventos(g1.conversa, g1.turno);
assert.ok(evg.some((x) => x.tipo === 'replanejar' && /lacunas: Faltou citar a página/.test(x.texto)), 'lacuna levada ao complemento');
assert.ok(evg.some((x) => x.tipo === 'busca' && /licitação do transporte/.test(x.texto)), 'busca de complemento');
assert.ok(evg.some((x) => x.tipo === 'replanejar' && /trouxe \d+ item/.test(x.texto)));
assert.match(g1.t.resposta, /^Resposta revisada\./);
assert.ok(g1.t.fontes.some((f) => f.doc_id === idEdital), 'fonte do complemento entra na resposta');
await cv('config_salvar', { config: { ...cfgG2, replanejar: false, nota_minima: 9 } });
g1 = await perguntar('transporte escolar do município', { esforco: 'profundo' });
assert.ok(!(await eventos(g1.conversa, g1.turno)).some((x) => x.tipo === 'replanejar'), 'desligado: sem complemento');
await cv('config_salvar', { config: cfgG2 });
await db.collection('labDocs').doc(idEdital).update({ excluido: true });

// 6) Uma resposta por vez; parar; o turno largado é retomado pela rotina.
const fila = await cv('enviar', { conversa: conv, pergunta: 'Quem é você?' });
await recusa(cv('enviar', { conversa: conv, pergunta: 'outra' }), /Espere/);
await cv('parar', { conversa: conv, turno: fila.turno });
assert.equal((await turno(conv, fila.turno)).status, 'parado');
const largado = await cv('enviar', { conversa: conv, pergunta: 'Quem é você?' });
await db.doc(`labConversas/${conv}/turnos/${largado.turno}`).update({ criado_em: new Date(Date.now() - 5 * 60_000) });
const { retomarTurnos } = req('./lib/laboratorio/assistente.js');
await retomarTurnos(db, Date.now() + 60_000);
assert.equal((await turno(conv, largado.turno)).status, 'concluido', 'rotina rodou o turno largado');
assert.equal((await db.doc(`labConversas/${conv}`).get()).data().status_turno, null);

// 7) Outra pessoa: só o que ela vê no acervo; não abre a conversa alheia.
await como('usa@teste.dev');
await recusa(cv('rodar', { conversa: conv, turno: r.turno }), /não encontrada/);
await recusa(cv('exportar', { conversa: conv }), /não encontrada/);
const dela = await perguntar('transporte escolar do município', { esforco: 'rapido' });
assert.equal(dela.t.status, 'concluido', dela.t.erro);
assert.ok(dela.t.fontes.some((f) => f.doc_id === idParecer));
assert.ok(!dela.t.fontes.some((f) => f.doc_id === idSigilo), 'nota restrita fora das fontes de quem não a vê');
await como('admin@teste.dev');

// 8) Anexos: texto vai ao redator; imagem PNG lida pelo modelo com leitura de imagem; tipos recusados.
const an = await cv('anexar', { base64: b64('Ata da reunião: o conselho aprovou o novo contrato de transporte.'), mime: 'text/plain', nome_arquivo: 'ata.txt' });
assert.ok(an.conversa && an.anexo.caracteres > 10);
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
await cv('anexar', { conversa: an.conversa, base64: png, mime: 'image/png', nome_arquivo: 'foto.png' });
await recusa(cv('anexar', { conversa: an.conversa, base64: b64('x'), mime: 'application/zip', nome_arquivo: 'a.zip' }), /não aceito/);
let ra = await cv('enviar', { conversa: an.conversa, pergunta: 'O que diz a ata anexada?', esforco: 'rapido' });
await cv('rodar', { conversa: ra.conversa, turno: ra.turno });
const ta = await turno(ra.conversa, ra.turno);
assert.equal(ta.status, 'concluido', ta.erro);
assert.match(ta.resposta, /O anexo 1 foi considerado/);
assert.match(ta.resposta, /A imagem foi lida/);
let lista = (await cv('listar')).conversas;
assert.equal(lista.find((c) => c.id === an.conversa).anexos.length, 2);
await cv('anexo_remover', { conversa: an.conversa, anexo: lista.find((c) => c.id === an.conversa).anexos[1].id });

// 9) Exportar, avaliar, renomear, fixar, apagar.
const ex = await cv('exportar', { conversa: conv, trilha: true });
assert.match(ex.markdown, /^# transporte escolar do município/);
assert.match(ex.markdown, /### Fontes/);
assert.match(ex.markdown, /### Trilha/);
await cv('avaliar', { conversa: conv, turno: r.turno, util: true });
assert.equal((await turno(conv, r.turno)).avaliacao.util, true);
await cv('renomear', { conversa: conv, titulo: 'Transporte escolar' });
await cv('fixar', { conversa: an.conversa, fixada: true });
lista = (await cv('listar')).conversas;
assert.equal(lista[0].id, an.conversa, 'fixada primeiro');
assert.ok(lista.some((c) => c.titulo === 'Transporte escolar'));
await cv('apagar', { conversa: convIdentidade });
// Etapa 15: apagar manda para a lixeira (30 dias); "apagar de vez" tira os turnos.
assert.ok(!(await cv('listar')).conversas.some((c) => c.id === convIdentidade));
assert.ok((await cv('lixeira')).conversas.some((c) => c.id === convIdentidade));
await cv('apagar_de_vez', { conversa: convIdentidade });
assert.equal((await db.collection(`labConversas/${convIdentidade}/turnos`).get()).size, 0);

// 9b) A7: roteador (pedido simples vai ao redator de pedidos simples) e cache de respostas (só a mesma pessoa, mesmo
// pedido e mesmas fontes; a pesquisa roda, o redator não).
await cv('config_salvar', { config: {
    identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-fora-do-ar'), M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], simples: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
    nota_minima: 7, cache_respostas: true,
} });
const redacoes = async () => (await db.collection('labUso').where('finalidade', 'in', ['assistente:redator', 'assistente:simples']).get()).size;
let rr = await perguntar('O que é transporte escolar?', { esforco: 'medio' });
assert.equal(rr.t.status, 'concluido', rr.t.erro);
let evr = await eventos(rr.conversa, rr.turno);
assert.ok(evr.some((x) => x.tipo === 'roteador' && /Pedido simples/.test(x.texto)));
assert.ok((await db.collection('labUso').where('finalidade', '==', 'assistente:simples').get()).size === 1);
const primeira = rr.t.resposta;
let antesRed = await redacoes();
rr = await perguntar('O que é transporte escolar?', { esforco: 'medio' });
evr = await eventos(rr.conversa, rr.turno);
assert.ok(evr.some((x) => x.tipo === 'cache' && /Resposta reaproveitada/.test(x.texto)), 'pedido repetido reaproveitado');
assert.equal(rr.t.resposta, primeira);
assert.equal(await redacoes(), antesRed, 'o redator não foi chamado');
assert.ok(evr.some((x) => x.tipo === 'busca'), 'a pesquisa rodou (fontes com o acesso de agora)');
rr = await perguntar('O que é transporte escolar?', { esforco: 'profundo' });
assert.ok(!(await eventos(rr.conversa, rr.turno)).some((x) => x.tipo === 'cache'), 'outro esforço: nova resposta');
await como('usa@teste.dev');
antesRed = await redacoes();
rr = await perguntar('O que é transporte escolar?', { esforco: 'medio' });
assert.ok(!(await eventos(rr.conversa, rr.turno)).some((x) => x.tipo === 'cache'), 'nunca entre pessoas');
assert.equal(await redacoes(), antesRed + 1);
await como('admin@teste.dev');
rr = await perguntar('Compare os pareceres sobre transporte escolar', { esforco: 'medio' });
assert.ok((await eventos(rr.conversa, rr.turno)).some((x) => x.tipo === 'roteador' && /Pedido complexo/.test(x.texto)));

// 9b2) B1: conferência com IA. A frase "45 dias [1]" não está na fonte (regra) e o verificador diz "parcial":
// com o crítico ligado, a resposta é reescrita; o que restar fica marcado no turno, sem repetir a frase.
await cv('config_salvar', { config: {
    identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
    nota_minima: 5, conferencia: 'ia',
} });
assert.equal((await cv('estado')).config.conferencia, 'ia');
await enviar('prazo-transporte.txt', `O prazo do transporte escolar é definido pelo município. ${'O município fixa o prazo do transporte escolar. '.repeat(40)}`);
await ac('processar_fila');
rr = await perguntar('prazo do transporte escolar', { esforco: 'profundo' });
assert.equal(rr.t.status, 'concluido', rr.t.erro);
assert.match(rr.t.resposta, /^Resposta revisada\..*45 dias \[1\]/s, 'reescrita pela conferência (a nota do crítico já passava)');
assert.equal(rr.t.conferencia.modo, 'ia');
assert.deepEqual(rr.t.conferencia.problemas.map((x) => [x.tipo, x.motivo]), [['regra', 'não localizei na fonte [1]: 45']]);
evr = await eventos(rr.conversa, rr.turno);
assert.equal(evr.filter((x) => x.tipo === 'conferencia').length, 2, 'conferida antes e depois da reescrita');
assert.ok(evr.some((x) => x.tipo === 'critica' && /conferência das citações/.test(x.texto)));
// Volta à configuração da 9b (a tela confere abaixo), mantendo a conferência com IA.
await cv('config_salvar', { config: {
    identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-fora-do-ar'), M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], simples: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
    nota_minima: 7, cache_respostas: true, conferencia: 'ia',
} });

// 9b3) B6: cache por sentido (desligado por padrão). Pergunta parecida da mesma pessoa, primeira da conversa, reaproveita
// sem chamar o redator; outra pergunta, outra pessoa, outro esforço, "Responder de novo" e fonte alterada respondem de novo.
assert.equal((await cv('estado')).config.cache_semantico.ligado, false, 'desligado por padrão');
const cfgB6 = {
    identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
    nota_minima: 7, cache_semantico: { ligado: true, limiar: 0.5 },
};
await cv('config_salvar', { config: cfgB6 });
assert.deepEqual((await cv('estado')).config.cache_semantico, { ligado: true, limiar: 0.85 }, 'limiar mínimo de 85%');
const s1 = await perguntar('Transporte escolar do município?', { esforco: 'medio' });
assert.equal(s1.t.status, 'concluido', s1.t.erro);
assert.equal(s1.t.cache_semantico, undefined);
assert.ok(s1.t.fontes.length > 0, 'o teste depende de fontes citadas');
assert.ok((await db.collection('labUso').where('finalidade', '==', 'assistente:cache').get()).size >= 1, 'vetor da pergunta contabilizado');
let antesB6 = await redacoes();
let s2 = await perguntar('transporte escolar do municipio', { esforco: 'medio' });
assert.equal(s2.t.status, 'concluido', s2.t.erro);
assert.ok(s2.t.cache_semantico?.similaridade >= 0.85, 'reaproveitada');
assert.equal(s2.t.cache_semantico.pergunta, 'Transporte escolar do município?');
assert.equal(s2.t.resposta, s1.t.resposta);
assert.deepEqual(s2.t.fontes.map((f) => f.doc_id), s1.t.fontes.map((f) => f.doc_id));
assert.equal(await redacoes(), antesB6, 'o redator não foi chamado');
assert.ok((await eventos(s2.conversa, s2.turno)).some((x) => x.tipo === 'cache' && /pergunta parecida \(\d+% de semelhança\)/.test(x.texto)));
// "Responder de novo" na mesma conversa: sem cache.
let s3 = await perguntar('transporte escolar do municipio', { esforco: 'medio', conversa: s2.conversa, sem_cache: true });
assert.equal(s3.t.cache_semantico, undefined);
assert.equal(await redacoes(), antesB6 + 1);
// Outra pergunta, outro esforço e outra pessoa: sem cache.
s3 = await perguntar('Qual a cor do cavalo branco de napoleão?', { esforco: 'medio' });
assert.equal(s3.t.cache_semantico, undefined, 'pergunta diferente');
s3 = await perguntar('transporte escolar do municipio', { esforco: 'rapido' });
assert.equal(s3.t.cache_semantico, undefined, 'outro esforço');
await como('usa@teste.dev');
s3 = await perguntar('transporte escolar do municipio', { esforco: 'medio' });
assert.equal(s3.t.cache_semantico, undefined, 'nunca entre pessoas');
await como('admin@teste.dev');
// Fonte alterada depois de guardar: responde de novo e avisa.
for (const f of s1.t.fontes) await db.doc(`labDocs/${f.doc_id}`).update({ atualizado_em: new Date(Date.now() + 1000) });
antesB6 = await redacoes();
s3 = await perguntar('Transporte escolar do município!', { esforco: 'medio' });
assert.equal(s3.t.cache_semantico, undefined, 'fonte mudou');
assert.ok((await eventos(s3.conversa, s3.turno)).some((x) => x.tipo === 'cache' && /alguma fonte dela mudou/.test(x.texto)));
assert.equal(await redacoes(), antesB6 + 1);
const convCacheSem = s2.conversa;
await cv('renomear', { conversa: convCacheSem, titulo: 'Cache por sentido' });
// Volta à configuração da 9b (cache por sentido desligado).
await cv('config_salvar', { config: {
    identidade: { nome: 'Lia', descricao: 'Assistente do CAO.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' },
    modelos: { orquestrador: [M('gpt-fora-do-ar'), M('gpt-4o-mini')], redator: [M('gpt-4o-mini')], simples: [M('gpt-4o-mini')], pesquisador: [M('gpt-4o-mini')], critico: [M('gpt-4o-mini')] },
    nota_minima: 7, cache_respostas: true, conferencia: 'ia',
} });

// 9c) A8: conjunto de avaliação — casos, rodada (cada caso num turno oculto, apagado no fim), juiz, recall,
// otimização reflexiva (só propõe), comparação A/B e aplicar (auditado). Só quem configura.
await como('usa@teste.dev');
await recusa(cv('aval_obter'), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
await recusa(cv('aval_iniciar'), /ao menos um caso/);
await recusa(cv('aval_casos_salvar', { casos: [{ pergunta: 'x' }] }), /gabarito/);
await cv('aval_casos_salvar', { casos: [
    { pergunta: 'transporte escolar do município', esperado: 'O município deve garantir o transporte dos alunos da zona rural.', fontes: [idParecer] },
    { pergunta: 'qual a cor do cavalo branco de napoleão', esperado: 'Branco.' },
] });
assert.equal((await cv('aval_obter')).casos.length, 2);
const convsAntes = (await db.collection('labConversas').get()).size;
const ini = await cv('aval_iniciar', { esforco: 'medio' });
await recusa(cv('aval_iniciar'), /em andamento/);
let ro;
do { ro = await cv('aval_rodar', { rodada: ini.rodada }); } while (ro.restantes > 0);
assert.equal(ro.rodada.status, 'concluida');
assert.deepEqual(ro.rodada.casos.map((c) => [c.status, c.nota]), [['concluido', 8], ['concluido', 3]]);
// 6.68: a rodada de avaliação na barra "IA"; os turnos dos casos não viram tarefa.
{
    const tb = await tarefaIA(`aval_${ini.rodada}`);
    assert.deepEqual([tb.tipo, tb.total, tb.feitos, tb.erros, tb.abre.tipo], ['avaliacao', 2, 2, 0, 'avaliacao']);
    assert.equal((await db.collection('labTarefas').where('tipo', '==', 'assistente').get()).docs.filter((x) => /Avalia/.test(x.data().nome)).length, 0);
}
assert.equal(ro.rodada.casos[0].recall, 1, 'a fonte esperada foi encontrada');
assert.equal(ro.rodada.casos[1].recall, null);
assert.deepEqual([ro.rodada.resumo.feitos, ro.rodada.resumo.nota_media], [2, 5.5]);
assert.equal((await db.collection('labConversas').get()).size, convsAntes, 'conversas de avaliação apagadas');
assert.equal((await db.collection('labUso').where('finalidade', '==', 'laboratorio:avaliacao').get()).size, 2);
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_AVALIACAO_CONCLUIDA').get()).size === 1);
assert.deepEqual((await cv('aval_rodar', { rodada: ini.rodada })).restantes, 0, 'rodada concluída não roda de novo');
const sug = await cv('aval_sugerir', { rodada: ini.rodada });
assert.match(sug.instrucoes, /Sempre busque no acervo/);
assert.equal(sug.casos, 1, 'só o caso abaixo da nota mínima');
assert.equal((await cv('estado')).config.identidade.instrucoes, '', 'sugerir não muda nada');
await recusa(cv('aval_iniciar', { variante: { redator: M('gpt-9') } }), /catálogo/);
const ab = await cv('aval_iniciar', { variante: { instrucoes: sug.instrucoes, redator: M('gpt-4o-mini') }, esforco: 'rapido' });
do { ro = await cv('aval_rodar', { rodada: ab.rodada }); } while (ro.restantes > 0);
assert.match(ro.rodada.nome, /Variante \(gpt-4o-mini\) com instruções novas/);
assert.equal(ro.rodada.variante.instrucoes, sug.instrucoes);
assert.equal((await cv('aval_obter')).rodadas.length, 2);
const parada = await cv('aval_iniciar');
await cv('aval_parar', { rodada: parada.rodada });
assert.equal((await cv('aval_rodar', { rodada: parada.rodada })).restantes, 0, 'parada não roda');
await cv('aval_aplicar', { rodada: ab.rodada, instrucoes: sug.instrucoes });
assert.equal((await cv('estado')).config.identidade.instrucoes, sug.instrucoes);
assert.equal((await cv('estado')).config.identidade.nome, 'Lia', 'o resto da identidade fica igual');
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_AVALIACAO_INSTRUCOES_APLICADAS').get()).size === 1);

// 9d) B5: otimização iterativa a partir da rodada base (nota 5,5, feita com instruções vazias). Ciclo 1 não melhora
// (empate: a base fica); ciclo 2 recebe a tentativa anterior e chega a 9; aí todos os casos passam e para. Nada é aplicado.
await cv('aval_otimizar_iniciar', { rodada: ab.rodada, ciclos: 3 });
await recusa(cv('aval_otimizar_iniciar', { rodada: ini.rodada }), /em andamento/);
assert.equal((await cv('aval_otimizar_parar', { rodada: ab.rodada })).otimizacao.status, 'parada');
await db.doc(`labAvalRodadas/${ab.rodada}`).update({ otimizacao: null });
let ot = await cv('aval_otimizar_iniciar', { rodada: ini.rodada, teto_brl: 50, ciclos: 3 });
assert.equal(ot.otimizacao.candidatas[0].instrucoes, '', 'a base guarda as instruções com que rodou');
let passos = 0;
do { ot = await cv('aval_otimizar_passo', { rodada: ini.rodada }); passos++; } while (ot.otimizacao.status === 'rodando' && passos < 30);
const oFim = ot.otimizacao;
assert.equal(oFim.status, 'concluida');
assert.match(oFim.motivo, /todos os casos/);
assert.deepEqual(oFim.candidatas.map((c) => c.nota_media), [5.5, 5.5, 9]);
assert.match(oFim.candidatas[2].instrucoes, /Responda só o que o gabarito pede/);
// 6.80: cada candidata seguiu um caminho e o fim traz o antes e depois caso a caso da melhor versão.
assert.deepEqual(oFim.candidatas.map((c) => c.estrategia), [undefined, 'corrigir', 'enxugar']);
assert.ok(oFim.comparacao.melhorou >= 1 && oFim.comparacao.piorou === 0 && oFim.comparacao.casos.every((c) => c.depois >= c.antes), JSON.stringify(oFim.comparacao));
assert.ok(oFim.gasto_brl > 0 && oFim.gasto_brl <= 50);
const ciclos = (await cv('aval_obter')).rodadas.filter((r) => r.de_otimizacao === ini.rodada);
assert.equal(ciclos.length, 2);
assert.equal((await cv('estado')).config.identidade.instrucoes, sug.instrucoes, 'otimizar não muda nada');
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_OTIMIZACAO_CONCLUIDA').get()).docs.map((d) => d.data().details).find((x) => x.rodada === ini.rodada).nota_melhor, 9);
await recusa(cv('aval_otimizar_iniciar', { rodada: ciclos[0].id }), /rodada normal/);
// Teto: com R$ 0,03 cabe um ciclo (cerca de R$ 0,024 no simulador); o segundo passaria do teto e não começa.
ot = await cv('aval_otimizar_iniciar', { rodada: ab.rodada, teto_brl: 0.03, ciclos: 5 });
passos = 0;
do { ot = await cv('aval_otimizar_passo', { rodada: ab.rodada }); passos++; } while (ot.otimizacao.status === 'rodando' && passos < 30);
assert.match(ot.otimizacao.motivo, /passaria do teto de R\$ 0\.03/);
assert.equal(ot.otimizacao.candidatas.length, 2);
assert.ok(ot.otimizacao.gasto_brl <= 0.03);
assert.equal((await cv('aval_obter')).rodadas.filter((r) => r.status === 'rodando').length, 0);

// 9e) 6.81: tarefas na barra da sugestão e da otimização; os ciclos de teste não abrem tarefa própria.
{
    const ts = await tarefaIA(`ia_${uid}_sugerir`);
    assert.deepEqual([ts.tipo, ts.total, ts.feitos, ts.erros, ts.abre.tipo], ['ia', 1, 1, 0, 'avaliacao']);
    const to = await tarefaIA(`otim_${ini.rodada}`);
    assert.deepEqual([to.tipo, to.total, to.feitos, to.erros, to.abre.tipo], ['otimizacao', 3, 3, 0, 'avaliacao']);
    assert.match(to.nome, /Otimização das instruções/);
    for (const c of ciclos) assert.equal(await tarefaIA(`aval_${c.id}`), undefined, 'ciclo de otimização sem tarefa própria');
}
// 9f) 6.81: com a tela fechada, a rotina segue a rodada e a otimização em nome de quem iniciou.
{
    // A rotina roda aqui no script: o processo se declara no emulador para o motor usar o provedor simulado.
    process.env.FUNCTIONS_EMULATOR = 'true';
    const { retomarAvaliacoes } = req('./lib/laboratorio/assistente.js');
    const ate = () => Date.now() + 500_000;
    const velho = new Date(Date.now() - 10 * 60_000);
    const rod = (id) => db.doc(`labAvalRodadas/${id}`);
    const f = await cv('aval_iniciar', { nome: 'Tela fechada' });
    assert.equal(await retomarAvaliacoes(db, ate()), 0, 'rodada tocada há pouco fica com a tela');
    // A tela fechou no meio de um caso (ficou "rodando") e ninguém tocou a rodada há 10 minutos.
    const d0 = (await rod(f.rodada).get()).data();
    await rod(f.rodada).update({ pulso: velho, casos: d0.casos.map((c, k) => (k === 0 ? { ...c, status: 'rodando' } : c)) });
    assert.ok(await retomarAvaliacoes(db, ate()) >= 2);
    const d1 = (await rod(f.rodada).get()).data();
    assert.equal(d1.status, 'concluida');
    assert.deepEqual(d1.casos.map((c) => c.status), ['concluido', 'concluido'], JSON.stringify(d1.casos.map((c) => c.erro)));
    const tf = await tarefaIA(`aval_${f.rodada}`);
    assert.deepEqual([tf.total, tf.feitos], [2, 2]);
    assert.equal((await db.collection('labUso').where('uid', '==', uid).where('finalidade', '==', 'laboratorio:avaliacao').get()).size >= 4, true, 'o uso fica em nome de quem iniciou');
    // Otimização largada (inclusive com a geração reservada por uma execução interrompida).
    await cv('aval_otimizar_iniciar', { rodada: f.rodada, teto_brl: 50, ciclos: 1 });
    await rod(f.rodada).update({ pulso: velho, 'otimizacao.atual': 'gerando' });
    await retomarAvaliacoes(db, ate());
    const d2 = (await rod(f.rodada).get()).data();
    assert.equal(d2.otimizacao.status, 'concluida', JSON.stringify(d2.otimizacao.motivo));
    assert.equal(d2.otimizacao.candidatas.length, 2);
    assert.equal((await tarefaIA(`otim_${f.rodada}`)).feitos, 1);
    // Quem iniciou deixou de configurar o Laboratório: a rotina para a rodada em vez de seguir.
    const g = await cv('aval_iniciar', { nome: 'Sem acesso' });
    await rod(g.rodada).update({ pulso: velho });
    await db.doc(`userOrganizations/${uid}_org1`).update({ active: false });
    await retomarAvaliacoes(db, ate());
    await db.doc(`userOrganizations/${uid}_org1`).update({ active: true });
    const d3 = (await rod(g.rodada).get()).data();
    assert.equal(d3.status, 'parada');
    assert.ok(d3.casos.every((c) => c.status === 'pendente'), 'nenhum caso rodou sem acesso');
}

// 10) Telas.
const entrar = async (page, email, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, em, 'segredo123');
    }, email);
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-assistente-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=assistente');
    await page.locator('#assistente-pergunta').waitFor();
    await page.getByText('Olá! Eu pesquiso o acervo do órgão.').waitFor();
    await foto(page, 'vazio');
    await page.getByRole('button', { name: /^Transporte escolar(?! do)/ }).click();
    await page.getByText(/Resposta revisada/).waitFor();
    await page.locator('li', { hasText: 'Resposta revisada' }).getByRole('button', { name: 'Ver trilha' }).click();
    await page.getByText(/continuei com gpt-4o-mini/).first().waitFor();
    await foto(page, 'conversa');
    // Pergunta nova pela tela: a trilha chega ao vivo e a resposta aparece.
    await page.locator('#assistente-esforco').selectOption('rapido');
    await page.locator('#assistente-pergunta').fill('Qual a conclusão do parecer de transporte escolar?');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await page.getByText('Qual a conclusão do parecer de transporte escolar?').first().waitFor();
    await page.getByText(/Pronto em/).last().waitFor({ timeout: 60_000 });
    await page.getByText(/Segundo o acervo/).last().waitFor();
    await page.locator('[id^="conferencia-"]').getByText(/Conferência das citações/).last().waitFor(); // B1
    // A citação abre o documento.
    await page.getByRole('button', { name: '[1]', exact: true }).last().click();
    await page.getByRole('dialog').getByText(/parecer-transporte|nota-transporte-reservada/).first().waitFor();
    await foto(page, 'fonte-aberta');
    await page.keyboard.press('Escape');

    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=assistente`);
    await page.getByRole('tab', { name: 'Respostas e modelos', exact: true, selected: true }).waitFor();
    await page.locator('#asst-nome').waitFor();
    assert.equal(await page.locator('#asst-nome').inputValue(), 'Lia');
    assert.equal(await page.locator('#asst-orquestrador-1').getAttribute('data-valor'), 'openai::gpt-4o-mini');
    assert.equal(await page.locator('#asst-simples-0').getAttribute('data-valor'), 'openai::gpt-4o-mini', 'A7: redator de pedidos simples');
    // 6.58: cada papel diz o tipo indicado; a escolha abre a mesma tabela do catálogo (nota, preço, custo-benefício).
    await page.locator('[data-tipo-indicado="raciocinio"]').first().waitFor();
    await page.locator('#asst-pesquisador-0').scrollIntoViewIfNeeded();
    await foto(page, 'modelos-por-papel');
    await page.locator('#asst-simples-0').click();
    const lista = page.locator('[data-escolha-modelo="asst-simples-0"]');
    await lista.locator('[data-tipo-indicado="rapido"]').waitFor();
    await lista.locator('tr[data-modelo="gpt-4o-mini"] [data-combina]').waitFor();
    assert.ok(await lista.locator('[data-cb]').count() >= 1, 'custo-benefício na lista de escolha');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/laboratorio-assistente-escolha-modelo.png` });
    await lista.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal(await page.locator('#asst-simples-0').getAttribute('data-valor'), 'openai::gpt-4o-mini', 'cancelar não muda a escolha');
    assert.equal(await page.locator('#asst-cache').getAttribute('data-state'), 'checked');
    assert.equal(await page.locator('#asst-conferencia').inputValue(), 'ia', 'B1: modo da conferência');
    assert.equal(await page.locator('#asst-cache-semantico').getAttribute('data-state'), 'unchecked', 'B6: desligado');
    await page.locator('#asst-cache-semantico').click();
    await page.locator('#asst-cache-limiar').waitFor();
    await foto(page, 'config');
    await page.locator('#asst-cache-semantico').click();
    assert.equal(await page.locator('#asst-replanejar').getAttribute('data-state'), 'unchecked', 'G2: desligado por padrão');
    // A8: aba Avaliação — casos salvos, rodadas com nota, detalhe por caso e instruções propostas (sem aplicar).
    page.once('dialog', (d) => d.accept()); // 6.70: ligar e desligar deixou o formulário com mudança não salva
    await page.getByRole('button', { name: /^Qualidade e governança/ }).click();
    await page.locator('#aval-pergunta-1').waitFor();
    assert.match(await page.locator('#aval-pergunta-1').inputValue(), /napoleão/);
    await page.getByText('parecer-transporte', { exact: false }).first().waitFor();
    await page.getByRole('cell', { name: /Configuração atual/ }).first().waitFor();
    await page.getByRole('button', { name: 'Ver casos' }).last().click();
    await page.getByRole('region', { name: /Casos da rodada/ }).getByText('Nota 3,0').waitFor();
    await page.getByRole('button', { name: 'Sugerir instruções melhores' }).last().click();
    await page.getByRole('region', { name: 'Instruções propostas' }).waitFor();
    assert.match(await page.locator('#aval-proposta').inputValue(), /Sempre busque no acervo/);
    await foto(page, 'avaliacao');
    // B5: a otimização feita aparece com os ciclos, a melhor versão e "Revisar e aplicar" (abre a proposta, sem aplicar).
    await page.getByRole('row').filter({ hasText: 'Configuração atual' }).getByRole('button', { name: 'Ver otimização' }).click();
    const otReg = page.getByRole('region', { name: 'Otimização automática' });
    await otReg.getByText('Terminou: todos os casos ficaram na nota mínima ou acima.', { exact: false }).waitFor();
    await otReg.getByText('melhor', { exact: true }).waitFor();
    await otReg.getByText('Enxugar', { exact: true }).waitFor();
    await otReg.locator('[data-antes-depois]').getByText('(melhorou)').first().waitFor();
    await foto(page, 'otimizacao');
    await page.locator('#otim-revisar').click();
    await page.getByText('Melhor versão da otimização (nota 9,0)').waitFor();
    assert.match(await page.locator('#aval-proposta').inputValue(), /Responda só o que o gabarito pede/);
    // Rodada parada sem casos feitos e rodadas já otimizadas não oferecem "Otimizar automaticamente".
    assert.equal(await page.getByRole('button', { name: 'Otimizar automaticamente' }).count(), 0);
    await otReg.getByRole('button', { name: 'Fechar' }).click();

    const p2 = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'usa@teste.dev', '/Organization?id=org1&tab=assistente');
    await p2.getByRole('button', { name: /^transporte escolar do município/ }).click();
    await p2.getByText(/Segundo o acervo/).waitFor();
    await p2.screenshot({ path: `${SHOTS}/laboratorio-assistente-escuro.png`, fullPage: true });
    // B6: a resposta reaproveitada mostra a pergunta original e "Responder de novo" (que envia sem cache).
    const p4 = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(p4, 'admin@teste.dev', '/Organization?id=org1&tab=assistente');
    await p4.getByRole('button', { name: /^Cache por sentido/ }).click();
    await p4.locator('[data-cache-semantico]').getByText('Transporte escolar do município?', { exact: false }).waitFor();
    await p4.locator('[data-cache-semantico]').getByRole('button', { name: 'Responder de novo' }).waitFor();
    await p4.screenshot({ path: `${SHOTS}/laboratorio-assistente-cache-semantico.png`, fullPage: true });

    const p3 = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(p3, 'le@teste.dev', '/Organization?id=org1&tab=assistente');
    // Sem "Usar o assistente", o menu não mostra o Assistente; o link direto explica o que falta.
    await p3.getByText(/não foi liberado para você/).waitFor();
    assert.equal(await p3.locator('a[href*="tab=assistente"]').count(), 0, 'menu sem o Assistente para quem não usa');
    assert.ok(await p3.locator('a[href*="tab=acervo"]').count() > 0, 'menu com o Acervo');
    await p3.screenshot({ path: `${SHOTS}/laboratorio-assistente-sem-permissao-celular.png`, fullPage: true });
    console.log('E2E Laboratório (etapa 7): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
