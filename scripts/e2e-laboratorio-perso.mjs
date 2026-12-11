// E2E da etapa 9 do Laboratório (docs/LABORATORIO.md): agentes, skills, pipelines e perfis, biblioteca e pacote.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-perso.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (`labTeste/ia_simulada`),
// que delega ao primeiro agente, usa a primeira skill e roda o primeiro pipeline que o orquestrador recebe.
// Confere: quem configura; biblioteca só do super-admin e sem modelos; validação; turno com agente, skill
// (documento de referência como fonte) e pipeline; pipeline rodado direto; perfil sem ferramentas; pacote
// exportado e importado desligado; cópia da biblioteca com dependências; telas (editor, conversa, plataforma).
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
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    return { ...r, t: await turno(r.conversa, r.turno), ev: await eventos(r.conversa, r.turno) };
};
const b64 = (s) => Buffer.from(s).toString('base64');

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
const u2 = await admin.auth().createUser({ email: 'usa@teste.dev', password: 'segredo123' });
await db.doc(`users/${u2.uid}`).set({ email: 'usa@teste.dev', full_name: 'Usa', ...termos });
await db.doc(`userOrganizations/${u2.uid}_org1`).set({ id: `${u2.uid}_org1`, user_id: u2.uid, organization_id: 'org1', role: 'member', active: true, user_name: 'Usa', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }, { id: 'gpt-fora-do-formato', nome: 'Fora do formato', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia' }, modelos: { orquestrador: [M], redator: [M], pesquisador: [M] } } });
const idParecer = (await ac('enviar', { base64: b64(`Parecer sobre contratos de merenda escolar. ${'A contratação direta não se sustenta. '.repeat(40)}`), mime: 'text/plain', nome_arquivo: 'parecer-merenda.txt' })).criados[0].id;
const idModelo = (await ac('enviar', { base64: b64('MODELO DE EMENTA DO CAO. Assunto. Conclusão.'), mime: 'text/plain', nome_arquivo: 'modelo-ementa.txt' })).criados[0].id;

// 1) Quem configura; a biblioteca é do super-admin.
await como('usa@teste.dev');
await recusa(cv('perso_obter'), /Configurar o (Laboratório|assistente|acervo)/);
await recusa(cv('perso_salvar', { perso: {} }), /Configurar o (Laboratório|assistente|acervo)/);
await recusa(plat('biblioteca_obter'), /.+/);
await como('admin@teste.dev');
await recusa(plat('biblioteca_salvar', { biblioteca: { agentes: [{ nome: 'Sem descrição', instrucoes: 'x' }] } }), /quando usar/);
const r0 = await plat('biblioteca_salvar', { biblioteca: {
    agentes: [{ nome: 'Revisor de Ofícios', descricao: 'Revisa ofícios', instrucoes: 'Revise a forma.', modelos: [M], skills: ['oficio-padrao'] }],
    skills: [{ nome: 'Ofício padrão', descricao: 'Ao redigir ofício', instrucoes: 'Use o padrão do órgão.', referencias: ['abc'] }],
    pipelines: [{ nome: 'Ofício revisado', descricao: 'Redige e revisa', passos: [{ titulo: 'Rascunho', agente: 'redator', instrucao: 'Redija {entrada}' }, { titulo: 'Revisão', agente: 'revisor-de-oficios', instrucao: 'Revise {passo:passo-1}' }] }],
} });
assert.deepEqual([r0.biblioteca.agentes[0].modelos, r0.biblioteca.skills[0].referencias], [[], []], 'biblioteca sem modelos nem documentos');

// 2) Personalização do órgão.
const perso = {
    agentes: [{ id: 'analista', nome: 'Analista de Contratos', descricao: 'Contratos e licitações', instrucoes: 'Aponte riscos nos contratos.', modelos: [M], ferramentas: ['acervo_buscar'], skills: [] }],
    skills: [{ id: 'ementa', nome: 'Ementa CAO', descricao: 'Ao ementar', instrucoes: 'Escreva a ementa no padrão.', modelo_saida: 'EMENTA: ...', referencias: [idModelo],
        // D1: regra de checagem que a resposta simulada não cumpre.
        checagem: [{ tipo: 'deve_ter', texto: 'texto-obrigatorio-ausente', motivo: 'teste' }] }],
    pipelines: [{ id: 'resumo', nome: 'Resumo de contrato', descricao: 'Linha do tempo, riscos e resumo', revisar: true, skill: 'ementa', passos: [
        { titulo: 'Fatos', agente: 'pesquisador', instrucao: 'Liste os fatos de {entrada}', buscar: '{entrada}' },
        { titulo: 'Riscos', agente: 'analista', instrucao: 'Riscos de {entrada}', paralelo: true },
        { titulo: 'Resumo', agente: 'redator', instrucao: 'Resuma com {passo:passo-1} e {passo:passo-2}' },
        // C3: passo que só roda se a saída dos fatos tiver um texto que não aparece: pula, sem custo.
        { titulo: 'Extra', agente: 'redator', instrucao: 'Complete {passo:passo-3}', se: { tipo: 'contem', passo: 'passo-1', texto: 'texto-que-nao-aparece' } },
    ] }],
    perfis: [
        { id: 'completo', nome: 'Completo', agentes: ['analista'], skills: ['ementa'], pipelines: ['resumo'], ferramentas: ['acervo_buscar', 'acervo_ler'], padrao: true },
        { id: 'enxuto', nome: 'Enxuto', descricao: 'Sem acervo', agentes: [], skills: [], pipelines: ['resumo'], ferramentas: [] },
    ],
};
await recusa(cv('perso_salvar', { perso: { ...perso, agentes: [{ ...perso.agentes[0], modelos: [{ provedor: 'openai', modelo: 'gpt-9' }] }] } }), /catálogo/);
await cv('perso_salvar', { perso });
let ob = await cv('perso_obter');
assert.equal(ob.nomes_docs[idModelo], 'modelo-ementa');
assert.ok(ob.biblioteca.pipelines.some((x) => x.id === 'oficio-revisado'), 'biblioteca da plataforma depois da do SIGO');
assert.equal((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_PERSONALIZACAO_SALVA').get()).size, 1);
await como('usa@teste.dev');
let e = await cv('estado');
assert.deepEqual(e.perfis.map((f) => [f.id, f.padrao]), [['completo', true], ['enxuto', false]]);
assert.deepEqual(e.pipelines.enxuto.map((x) => x.id), ['resumo']);
assert.equal(e.config, undefined, 'quem só usa não recebe a configuração');

// 3) Turno com o perfil padrão: agente, skill (com o documento de referência como fonte) e pipeline.
let r = await perguntar('merenda escolar contratos', { esforco: 'pesquisa' });
assert.equal(r.t.status, 'concluido', r.t.erro);
const tipos = r.ev.map((x) => x.tipo);
for (const t of ['agente', 'skill', 'pipeline']) assert.ok(tipos.includes(t), t);
assert.match(r.ev.find((x) => x.tipo === 'entendimento' && /Perfil/.test(x.texto)).texto, /Completo/);
assert.match(r.t.resposta, /As notas dos agentes foram consideradas\. Skill aplicada\./);
assert.ok(r.t.fontes.some((f) => f.doc_id === idModelo), 'referência da skill virou fonte');
assert.ok(r.ev.some((x) => x.tipo === 'agente' && /Agente Analista de Contratos: confiança (alta|baixa)/.test(x.texto)), 'C2: a trilha mostra a confiança do agente');
const finalidades = new Set((await db.collection('labUso').get()).docs.map((x) => x.data().finalidade));
assert.ok(finalidades.has('assistente:agente:analista'));
// C4: o turno guarda a rota (agentes, skills e pipelines usados); a avaliação mede quanto da rota esperada foi seguida.
assert.ok(['analista', 'resumo'].every((id) => r.t.rota.includes(id)), `rota do turno: ${r.t.rota}`);
// G3: o uso agregado conta o turno (só números) e a primeira avaliação da pessoa; a segunda não conta de novo.
const usoG3 = (await db.doc(`labPersoUso/org1`).get()).data().itens.analista;
assert.ok(usoG3.usos === 1 && usoG3.criticas === 1 && usoG3.nota_soma > 0, JSON.stringify(usoG3));
await cv('avaliar', { conversa: r.conversa, turno: r.turno, util: false, motivo: 'incompleta' });
await cv('avaliar', { conversa: r.conversa, turno: r.turno, util: false, motivo: 'de novo' });
assert.equal((await db.doc(`labPersoUso/org1`).get()).data().itens.analista.nao_util, 1);
await como('admin@teste.dev');
await cv('aval_casos_salvar', { casos: [{ pergunta: 'merenda escolar contratos', esperado: 'Resumo do contrato da merenda.', rota: ['analista', 'resumo', 'nao-existe'] }] });
const avo = await cv('aval_obter');
assert.ok(avo.rotas.some((x) => x.id === 'analista' && x.tipo === 'Agente') && avo.rotas.some((x) => x.id === 'resumo' && x.tipo === 'Pipeline'));
const avi = await cv('aval_iniciar', { esforco: 'pesquisa' });
let avr;
do { avr = await cv('aval_rodar', { rodada: avi.rodada }); } while (avr.restantes > 0);
assert.equal(avr.rodada.casos[0].rota_acerto, 0.667, JSON.stringify(avr.rodada.casos[0].rota_usada));
assert.equal(avr.rodada.resumo.rota_media, 0.67);
await como('usa@teste.dev');

// 4) Pipeline rodado direto: a resposta é a saída do último passo (redator); passos 1 e 2 em paralelo.
r = await perguntar('merenda escolar contratos', { perfil: 'completo', pipeline: 'resumo', esforco: 'medio' });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.match(r.t.resposta, /Segundo o acervo/);
assert.ok(!r.ev.some((x) => x.tipo === 'chamada' && /Orquestrador/.test(x.texto)), 'sem orquestrador');
assert.ok(r.ev.some((x) => x.tipo === 'agente' && /Agente Analista de Contratos/.test(x.texto)));
assert.ok(r.ev.some((x) => x.tipo === 'busca' && /Pipeline Resumo de contrato, Fatos/.test(x.texto)));
// C3: passo com condição não atendida é pulado; a revisão final confere e passa pelo crítico.
assert.ok(r.ev.some((x) => x.tipo === 'pipeline' && /Passo «Extra» pulado: a saída do passo passo-1 não tem "texto-que-nao-aparece"/.test(x.texto)));
assert.ok(r.ev.some((x) => x.tipo === 'critica' && /Revisão final do pipeline Resumo de contrato/.test(x.texto)));
assert.ok(r.ev.some((x) => x.tipo === 'critica' && /Crítico: nota/.test(x.texto)));
// D1: a skill da peça final entra no pipeline e a checagem sem IA aponta a regra que faltou; a revisão reescreve.
assert.ok(r.ev.some((x) => x.tipo === 'skill' && /Skill em uso: Ementa CAO/.test(x.texto)), 'skill da peça final');
assert.ok(r.ev.some((x) => x.tipo === 'conferencia' && /Checagem da peça: falta texto-obrigatorio-ausente \(teste\) \[skill Ementa CAO\]/.test(x.texto)), 'checagem');
assert.ok(r.ev.some((x) => x.tipo === 'critica' && /Saída do pipeline reescrita/.test(x.texto)), 'reescrita pela checagem');
await como('admin@teste.dev');
await recusa(cv('perso_salvar', { perso: { ...perso, pipelines: [{ ...perso.pipelines[0], passos: [perso.pipelines[0].passos[0], { ...perso.pipelines[0].passos[1], se: { tipo: 'contem', passo: 'passo-1', texto: 'x' } }] }] } }), /passo anterior/);
await como('usa@teste.dev');

// 5) Perfil sem ferramentas: nenhuma busca; pipeline de outro perfil recusado.
r = await perguntar('qualquer coisa', { perfil: 'enxuto', esforco: 'pesquisa' });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.ok(!r.ev.some((x) => x.tipo === 'busca' && /Pesquisador do acervo/.test(x.texto)), 'sem busca no acervo');
await como('admin@teste.dev');
await cv('perso_salvar', { perso: { ...perso, perfis: [perso.perfis[0], { ...perso.perfis[1], pipelines: [] }] } });
r = await perguntar('x', { perfil: 'enxuto', pipeline: 'resumo' });
assert.equal(r.t.status, 'erro');
assert.match(r.t.erro, /não está mais disponível/);

// 5b) A9: subagentes em paralelo — com dois agentes no perfil, o orquestrador delega aos dois de uma vez; a nota de
// cada um vai ao redator.
await cv('perso_salvar', { perso: { ...perso,
    agentes: [...perso.agentes, { id: 'revisor', nome: 'Revisor', descricao: 'Revisa a forma', instrucoes: 'Revise a forma.', modelos: [{ provedor: 'openai', modelo: 'gpt-fora-do-formato' }, M], ferramentas: [], skills: [] }],
    perfis: [{ ...perso.perfis[0], agentes: ['analista', 'revisor'] }, perso.perfis[1]] } });
r = await perguntar('contratos de merenda em paralelo', { perfil: 'completo', esforco: 'pesquisa' });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.ok(r.ev.some((x) => x.tipo === 'agente' && x.texto === 'Em paralelo: Analista de Contratos, Revisor.'), 'delegação em paralelo');
assert.ok(r.ev.some((x) => x.tipo === 'chamada' && /^Agente Revisor:/.test(x.texto)), 'o revisor foi chamado');
// D3: o modelo principal do revisor respondeu fora do contrato; o supervisor tentou de novo no reserva.
assert.ok(r.ev.some((x) => x.tipo === 'agente' && /Agente Revisor: a resposta veio fora do formato; tentando de novo com o modelo reserva/.test(x.texto)));
assert.ok(r.ev.some((x) => x.tipo === 'agente' && /Agente Revisor: confiança/.test(x.texto)), 'a reserva respondeu no contrato');
assert.match(r.t.resposta, /As notas dos agentes foram consideradas/);
await cv('perso_salvar', { perso });

// 5c) C6: perfil por lotação — "Enxuto" só para a unidade do admin; quem não está nela não vê e cai no padrão.
const uidAdmin = auth.currentUser.uid;
await db.doc('secUnidades/un-c6').set({ organization_id: 'org1', nome: 'Gabinete C6', membros_uids: [uidAdmin], ativa: true });
await recusa(cv('perso_salvar', { perso: { ...perso, perfis: [{ ...perso.perfis[0], unidades: ['un-c6'] }, perso.perfis[1]] } }), /padrão vale para todos/);
await cv('perso_salvar', { perso: { ...perso, perfis: [perso.perfis[0], { ...perso.perfis[1], unidades: ['un-c6'] }] } });
const obC6 = await cv('perso_obter');
assert.ok(obC6.unidades.some((u) => u.id === 'un-c6') && obC6.membros.length > 0, 'opções de "Quem vê"');
assert.ok(obC6.membros.every((m) => !('email' in m)), 'sem e-mail');
assert.deepEqual((await cv('estado')).perfis.map((f) => f.id), ['completo', 'enxuto'], 'o admin está na unidade');
await como('usa@teste.dev');
assert.deepEqual((await cv('estado')).perfis.map((f) => f.id), ['completo'], 'quem não está na unidade não vê');
r = await perguntar('qualquer coisa', { perfil: 'enxuto', esforco: 'rapido' });
assert.equal(r.t.status, 'concluido', r.t.erro);
assert.ok(r.ev.some((x) => x.tipo === 'aviso' && /O perfil escolhido não está disponível para você; usei o perfil Completo/.test(x.texto)));
await como('admin@teste.dev');
await cv('perso_salvar', { perso });
await db.doc('secUnidades/un-c6').delete();

// 6) Pacote: exporta sem modelos nem documentos; importa com ids novos, desligado.
const { pacote } = await cv('perso_exportar');
assert.deepEqual([pacote.formato, pacote.agentes[0].modelos, pacote.skills[0].referencias], ['sigo-laboratorio-pacote', [], []]);
await recusa(cv('perso_importar', { pacote: { formato: 'x' } }), /pacote do Laboratório/);
let imp = await cv('perso_importar', { pacote });
assert.deepEqual(imp.relatorio, { agentes: 1, skills: 1, pipelines: 1, perfis: 2 });
ob = await cv('perso_obter');
const agImp = ob.perso.agentes.find((a) => a.id === 'analista-importado');
assert.equal(agImp.ativo, false);
assert.equal(ob.perso.pipelines.find((x) => x.id === 'resumo-importado').passos[1].agente, 'analista-importado');
// A9: skill no padrão aberto — baixa o SKILL.md e importa de volta (desligada, id novo); arquivo ruim é recusado.
const skId = pacote.skills[0].id;
const { arquivo: md } = await cv('perso_exportar', { skill: skId });
assert.equal(md.nome, 'SKILL.md');
assert.match(md.texto, new RegExp(`^---\\nname: ${skId}\\ndescription: `));
await recusa(cv('perso_importar', { skill_md: '# sem cabeçalho' }), /cabeçalho/);
await recusa(cv('perso_exportar', { skill: 'nao-existe' }), /não encontrada/);
const antesSk = (await cv('perso_obter')).perso.skills.length;
imp = await cv('perso_importar', { skill_md: md.texto });
assert.deepEqual(imp.relatorio, { agentes: 0, skills: 1, pipelines: 0, perfis: 0 });
ob = await cv('perso_obter');
assert.equal(ob.perso.skills.length, antesSk + 1);
assert.equal(ob.perso.skills.at(-1).ativo, false);
assert.equal(ob.perso.skills.at(-1).instrucoes, ob.perso.skills.find((s) => s.id === skId).instrucoes);
assert.ok((await db.collection('auditLogs').where('details.formato', '==', 'SKILL.md').get()).size === 1);
// 7) Biblioteca: copiar um pipeline traz o agente e a skill de que ele depende.
imp = await cv('biblioteca_copiar', { itens: { pipelines: ['oficio-revisado'] } });
assert.deepEqual(imp.relatorio, { agentes: 1, skills: 1, pipelines: 1, perfis: 0, ligado: false });
ob = await cv('perso_obter');
assert.ok(ob.perso.agentes.some((a) => a.id === 'revisor-de-oficios' && a.ativo === false && a.skills[0] === 'oficio-padrao'));
await recusa(cv('biblioteca_copiar', { itens: {} }), /ao menos um item/);
// 7a) C1: biblioteca do SIGO ao lado da da plataforma; o kit de um perfil vem inteiro e, se pedido, ligado.
assert.ok(ob.biblioteca.perfis.some((f) => f.id === 'sigo-contratos'), 'kits do SIGO aparecem');
assert.ok(ob.biblioteca.agentes.some((a) => a.id === 'revisor-de-oficios'), 'itens da plataforma continuam');
assert.equal(ob.biblioteca_sigo_versao, 6);
imp = await cv('biblioteca_copiar', { itens: { perfis: ['sigo-contratos'] }, ligar: true });
assert.equal(imp.relatorio.ligado, true);
assert.equal(imp.relatorio.perfis, 1);
ob = await cv('perso_obter');
const kitAg = ob.perso.agentes.find((a) => a.id === 'sigo-contratos');
assert.ok(kitAg && kitAg.ativo && kitAg.skills.includes('sigo-checklist-contrato'));
assert.ok(ob.perso.pipelines.find((x) => x.id === 'sigo-pip-contrato').ativo);
assert.ok(ob.perso.perfis.some((f) => f.id === 'sigo-contratos' && f.agentes.includes('sigo-contratos')));
await recusa(cv('biblioteca_copiar', { itens: { perfis: ['sigo-contratos'] } }), /já está no órgão/);
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_BIBLIOTECA_COPIADA').where('details.ligado', '==', true).get()).size === 1);
await como('usa@teste.dev');
await recusa(cv('biblioteca_copiar', { itens: { perfis: ['sigo-geral'] } }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
// 7a') E7: biblioteca v3 — o kit de investigação traz os agentes novos, com a temperatura do papel, e o pipeline com a skill da peça.
imp = await cv('biblioteca_copiar', { itens: { perfis: ['sigo-investigacao'] }, ligar: true });
ob = await cv('perso_obter');
assert.deepEqual(['sigo-dados', 'sigo-provas', 'sigo-auditor'].map((i) => ob.perso.agentes.find((a) => a.id === i)?.temperatura), [0, 0.1, 0]);
assert.equal(ob.perso.pipelines.find((x) => x.id === 'sigo-pip-provas').skill, 'sigo-matriz-provas');
assert.ok(ob.perso.skills.some((k) => k.id === 'sigo-roteiro-oitiva'));
assert.deepEqual([ob.limites.agentes, ob.limites.skills], [30, 50]);

// 7b) A8: gerador de instruções — só quem configura; exige "quando usar"; devolve para revisão (nada é salvo).
const antesGer = JSON.stringify((await cv('perso_obter')).perso);
await recusa(cv('perso_gerar', { tipo: 'agente', nome: 'X', descricao: 'curto' }), /Quando usar/);
const ger = await cv('perso_gerar', { tipo: 'skill', nome: '', descricao: 'Revisar minutas de TAC ambiental', rascunho: 'Cite a lei.' });
assert.match(ger.gerado.instrucoes, /Revisar minutas de TAC ambiental/);
assert.equal(ger.gerado.modelo_saida, 'EMENTA. Análise. Conclusão.');
assert.equal(JSON.stringify((await cv('perso_obter')).perso), antesGer, 'nada salvo');
assert.ok((await db.collection('labUso').where('finalidade', '==', 'laboratorio:gerador').get()).size === 1);
// G3: com o item, vão as evidências de uso e as falhas de casos de teste em que ele foi usado; diagnóstico e auditoria.
await db.collection('labAvalRodadas').add({ organization_id: 'org1', criada_em: new Date(Date.now() - 86_400_000), status: 'concluida', casos: [
    { pergunta: 'prazo do contrato', nota: 4, problemas: ['faltou o prazo de vigência'], rota_usada: ['analista'], rota_esperada: [] },
    { pergunta: 'outra', nota: 3, problemas: ['não é deste agente'], rota_usada: ['outro'], rota_esperada: [] },
] });
const gerG3 = await cv('perso_gerar', { tipo: 'agente', item: 'analista', nome: 'Analista', descricao: 'Analisa contratos administrativos', rascunho: 'Analise.' });
assert.match(gerG3.evidencias, /Usado em \d+ resposta/);
assert.match(gerG3.evidencias, /1 não útil/);
assert.match(gerG3.evidencias, /faltou o prazo de vigência/);
assert.ok(!gerG3.evidencias.includes('não é deste agente'), 'só falhas em que o item foi usado');
assert.deepEqual(gerG3.gerado.diagnostico, [`Evidências: ${/Usado em \d+ resposta/.exec(gerG3.evidencias)[0]}; falhas de teste.`]);
assert.deepEqual(gerG3.gerado.mudancas, ['Passos numerados e limites explícitos.']);
const gerAss = await cv('perso_gerar', { tipo: 'assistente', rascunho: 'Responda.' });
assert.ok(gerAss.gerado.instrucoes.length > 20 && /falhas de teste/.test(gerAss.gerado.diagnostico[0]), 'assistente: todas as falhas, sem "quando usar"');
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_INSTRUCOES_GERADAS').get()).size === 3);
await como('usa@teste.dev');
await recusa(cv('perso_gerar', { tipo: 'agente', descricao: 'Revisar minutas de TAC' }), /Configurar o (Laboratório|assistente|acervo)/);
await recusa(cv('perso_gerar', { tipo: 'assistente' }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');

// 8) Telas.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-perso-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=perso');
    await page.getByRole('tab', { name: 'Agentes e skills' }).click();
    await page.getByRole('tab', { name: /^Agentes \(/ }).waitFor();
    await page.getByText('Analista de Contratos', { exact: true }).first().waitFor();
    await foto(page, 'agentes');
    // C1: kits prontos do SIGO — o de contratos já instalado; instala o de parcerias pela tela.
    await page.locator('[data-kit="sigo-contratos"]').getByText('Instalado').waitFor();
    await page.locator('#kit-ligar-sigo-parcerias').click();
    await page.locator('[data-kit="sigo-parcerias"]').getByText('Instalado').waitFor();
    await page.getByRole('heading', { name: 'Kits prontos do SIGO' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/laboratorio-perso-kits.png` });
    // Nova skill pela tela, com documento de referência buscado no acervo.
    await page.getByRole('tab', { name: /^Skills \(/ }).click();
    await page.getByRole('button', { name: /^Baixar SKILL.md de / }).first().waitFor();
    await page.locator('#perso-novo-skills').click();
    await page.locator('#perso-nome').fill('Checklist de improbidade');
    await page.locator('#perso-descricao').fill('Ao analisar improbidade');
    // A8: "Melhorar com IA" mostra a proposta; "Usar este texto" a põe no formulário.
    await page.locator('#perso-instrucoes').fill('Confira dolo.');
    await page.locator('#perso-gerar').click();
    await page.getByRole('region', { name: 'Proposta da IA' }).waitFor();
    // G3: diagnóstico, antes e depois (item novo: sem evidências de uso).
    assert.match(await page.locator('[data-proposta="diagnostico"]').innerText(), /^Sem evidências de uso\.$/);
    assert.match(await page.locator('[data-proposta="depois"]').innerText(), /Ao analisar improbidade/);
    await page.getByText('Antes', { exact: true }).waitFor();
    await foto(page, 'gerador');
    await page.locator('#perso-proposta-usar').click();
    assert.match(await page.locator('#perso-instrucoes').inputValue(), /Ao analisar improbidade/);
    await page.locator('#perso-instrucoes').fill('Confira dolo, dano e enriquecimento.');
    await page.getByLabel('Buscar documento de referência').fill('parecer');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByRole('button', { name: '+ parecer-merenda' }).click();
    await foto(page, 'skill');
    await page.locator('#perso-item-ok').click();
    await page.locator('#perso-salvar').click();
    await page.getByText('Agentes, skills, pipelines e perfis salvos.').waitFor();
    const salvo = (await db.doc('labConfig/org1').get()).data().perso.skills.find((k) => k.nome === 'Checklist de improbidade');
    assert.deepEqual(salvo.referencias, [idParecer]);
    // Pipeline: editor de passos.
    await page.getByRole('tab', { name: /^Pipelines \(/ }).click();
    await page.getByRole('button', { name: 'Editar Resumo de contrato', exact: true }).first().click();
    await page.getByLabel('Agente do passo 2').waitFor();
    // C3: condição do passo e revisão final aparecem no editor.
    assert.equal(await page.getByLabel('Condição do passo 4', { exact: true }).inputValue(), 'contem');
    assert.equal(await page.getByLabel('Texto da condição do passo 4').inputValue(), 'texto-que-nao-aparece');
    assert.equal(await page.locator('#pipeline-revisar').getAttribute('data-state'), 'checked');
    assert.equal(await page.locator('#pipeline-skill').inputValue(), 'ementa', 'D1: skill da peça final');
    await page.getByLabel('Condição do passo 4', { exact: true }).scrollIntoViewIfNeeded();
    await foto(page, 'pipeline');
    await page.keyboard.press('Escape');
    // C6: "Quem vê este perfil" (unidades e pessoas) no editor de perfil.
    await page.getByRole('tab', { name: /^Perfis \(/ }).click();
    await page.getByRole('button', { name: 'Editar Enxuto', exact: true }).first().click();
    await page.locator('#perfil-quem').getByText('Unidades (lotação)').waitFor();
    await page.locator('#perfil-quem').scrollIntoViewIfNeeded();
    await foto(page, 'perfil-quem');
    await page.keyboard.press('Escape');
    // C4: aba Avaliação — rota esperada marcada no caso e "Rota seguida" na rodada.
    await page.getByRole('button', { name: /^Qualidade e governança/ }).click();
    await page.locator('[data-rota="analista"][aria-pressed="true"]').waitFor();
    assert.equal(await page.locator('[data-rota][aria-pressed="true"]').count(), 2, 'analista e resumo marcados');
    assert.equal((await page.locator('[data-rota-media]').first().textContent()).trim(), '67%');
    await page.locator('[data-rota="analista"]').scrollIntoViewIfNeeded();
    await foto(page, 'avaliacao-rota');

    // Conversa: perfil e "Responder com".
    await page.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await page.locator('#assistente-perfil').waitFor();
    await page.locator('#assistente-pipeline').selectOption('resumo');
    await page.locator('#assistente-pergunta').fill('merenda escolar contratos');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await page.getByText(/Pronto em/).last().waitFor({ timeout: 60_000 });
    await page.getByText(/Pipeline Resumo de contrato/).first().waitFor();
    await foto(page, 'conversa');

    // Plataforma: biblioteca.
    await page.goto(`${SITE}/Admin?secao=laboratorio`);
    await page.getByText('Biblioteca de agentes, skills e pipelines').waitFor();
    await page.getByText('Ofício revisado').first().waitFor().catch(async () => { await page.getByRole('tab', { name: /^Pipelines \(/ }).last().click(); });
    await foto(page, 'biblioteca');

    const p2 = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p2, 'usa@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await p2.locator('#assistente-perfil').waitFor();
    await p2.screenshot({ path: `${SHOTS}/laboratorio-perso-celular-escuro.png`, fullPage: true });
    console.log('E2E Laboratório (etapa 9): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
