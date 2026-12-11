// Sugestão por IA no fechamento do mês (docs/AUTOMACOES_TRIBUNAL.md), nos emuladores:
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-fechamento-ia.mjs"
// Sem rede: liga `labTeste/ia_simulada` (só vale no emulador; laboratorio/motor.ts, provedorSimulado).
// Confere: a configuração só existe com a flag da plataforma e só para quem configura o Laboratório; modelos só do
// catálogo; ligar pede modelo; sugerir só com a IA ligada; reserva quando o principal cai; o nome vai pseudonimizado
// e volta restaurado; valor fora do formato é descartado; a sugestão não muda o ajuste até a pessoa usar.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');

const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 120_000 })({ action, organizationId: 'org1', ...extra }).then((r) => r.data);
const cfg = chamar('laboratorioConfig');
const ia = chamar('laboratorioIA');
const fech = chamar('jurisFechamento');
const plat = (action, extra) => httpsCallable(fns, 'platformLaboratorio')({ action, ...extra });
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const membro = await admin.auth().createUser({ email: 'membro@teste.dev', password: 'segredo123' });
await db.doc(`users/${membro.uid}`).set({ email: 'membro@teste.dev', full_name: 'Membro', ...termos });
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão', created_by: uid, jurimetriaSettings: { fechamento: { ativo: true, modos: { pc: true, extensao: true } } } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`userOrganizations/${membro.uid}_org1`).set({ id: `${membro.uid}_org1`, user_id: membro.uid, organization_id: 'org1', role: 'member', active: true, user_name: 'Membro', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, laboratorio_enabled: true, automacoes_tribunal_enabled: false } });

await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-e2e-orgao-0123456789ABCDEF', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [
    { id: 'gpt-fora-do-ar', nome: 'Fora do ar', entrada: 1, saida: 1 },
    { id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6 },
    { id: 'img-1', nome: 'Só imagem', entrada: 1, saida: 1, capacidades: ['imagem'] },
] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50, pessoa_dia_brl: 5 } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });

// 1) Configuração (Painel › Jurimetria › Fechamento do mês): só com a flag, só quem configura a Jurimetria ou a IA,
//    só modelos de texto do catálogo.
await recusa(cfg('tribunal_ia'), /desligadas na plataforma/);
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, laboratorio_enabled: true, automacoes_tribunal_enabled: true } });
const ini = await cfg('tribunal_ia');
assert.deepEqual(ini.config.jurimetria_fechamento, { ativo: false, modelos: [], campos: ['realizacao', 'resultado', 'tipo', 'horario', 'promotor'] });
assert.deepEqual(ini.modelos.map((m) => m.id).sort(), ['gpt-4o-mini', 'gpt-fora-do-ar'], 'só modelos de texto');
const M = (modelo) => ({ provedor: 'openai', modelo });
const salvar = (f) => cfg('tribunal_ia_salvar', { tribunal_ia: { jurimetria_fechamento: f } });
await recusa(salvar({ ativo: true, modelos: [M('inventado')] }), /catálogo do órgão/);
await recusa(salvar({ ativo: true, modelos: [] }), /ao menos um modelo/);
await como('membro@teste.dev');
await recusa(salvar({ ativo: false, modelos: [] }), /configura a Jurimetria ou a inteligência artificial/);
// Quem só configura a Jurimetria também mexe (sem "Configurar o Laboratório").
await db.doc(`userOrganizations/${membro.uid}_org1`).update({ 'permissions.configure_jurimetria': true });
assert.equal((await cfg('tribunal_ia')).config.jurimetria_fechamento.ativo, false);
await salvar({ ativo: false, modelos: [], campos: ['realizacao', 'resultado', 'tipo', 'horario', 'promotor'] });
await recusa(cfg('submodulos', { submodulos: { acervo: true } }), /Configurar o (Laboratório|assistente|acervo)/);
await db.doc(`userOrganizations/${membro.uid}_org1`).update({ 'permissions.configure_jurimetria': false });
await como('admin@teste.dev');
console.log('ok: configuração (flag, atribuição, catálogo, modelo obrigatório)');

// 2) Leitura já feita, com campos "a conferir" (como o computador devolve).
const exec = db.collection('tribunalExecucoes').doc('x1');
await exec.set({ organization_id: 'org1', automacao: 'jurimetria.fechamento_mes', mes: '2026-12', modo: 'extensao', situacao: 'concluida', total: 1, criado_por: uid, criado_em: new Date() });
await exec.collection('itens').doc('a').set({
    numero_processo: '5000001-11.2025.8.21.0001', data_juri: '2026-12-15', situacao: 'lido', tentativas: 1,
    proposta: { situacao: 'ok', avisos: [], campos: {
        realizacao: { valor: 'realizado', certeza: 'certo', trecho: 'Sessão realizada', fonte: 'evento 10' },
        resultado: { valor: '', certeza: 'conferir', trecho: 'Ante o exposto, CONDENO o réu às penas do art. 121.', fonte: 'SENT1', candidatos: ['PROCEDÊNCIA', 'PARCIAL'] },
        promotor: { valor: '', certeza: 'conferir', trecho: 'Feito o pregão, compareceram: o Promotor de Justiça Carlos Alberto da Silva e o réu.', fonte: 'ATAJURI1' },
        horario: { valor: '', certeza: 'conferir', trecho: 'Encerrada a sessão às 18h45.', fonte: 'ATAJURI1' },
        tipo: { valor: '', certeza: 'conferir', trecho: '', fonte: '' },
    } },
});
let est = await fech('estado', { execucaoId: 'x1' });
assert.equal(est.ia_sugestao, false);
await recusa(fech('sugerir', { execucaoId: 'x1', itemId: 'a' }), /sugestão por IA está desligada/);

// 3) Liga com o principal fora do ar e uma reserva: a reserva responde.
await salvar({ ativo: true, modelos: [M('gpt-fora-do-ar'), M('gpt-4o-mini')], campos: ['resultado', 'promotor', 'horario', 'tipo'] });
est = await fech('estado', { execucaoId: 'x1' });
assert.equal(est.ia_sugestao, true);
const r = await fech('sugerir', { execucaoId: 'x1', itemId: 'a' });
assert.deepEqual(r.campos, ['resultado', 'promotor', 'horario'], 'tipo fica de fora: sem trecho');
assert.equal(r.sugestoes.resultado.valor, 'PROCEDÊNCIA');
assert.equal(r.sugestoes.resultado.modelo, 'gpt-4o-mini', 'reserva entrou');
assert.notEqual(r.sugestoes.promotor.valor, 'Nome Exposto', 'o nome não saiu do SIGO sem pseudônimo');
assert.match(r.sugestoes.promotor.valor, /Carlos/, 'a marca volta como o nome');
assert.equal(r.sugestoes.horario.valor, '', 'fora do formato: descartado');
assert.match(r.sugestoes.horario.motivo, /não bastaram/);
est = await fech('estado', { execucaoId: 'x1' });
assert.deepEqual(est.itens[0].ajustes, {}, 'sugestão não ajusta sozinha');
assert.equal(est.itens[0].sugestoes.resultado.valor, 'PROCEDÊNCIA');
const uso = await db.collection('auditLogs').where('action', '==', 'JURIMETRIA_FECHAMENTO_SUGESTAO_IA').get();
assert.equal(uso.size, 1);
assert.deepEqual(uso.docs[0].data().details.sugeridos.sort(), ['promotor', 'resultado']);
console.log('ok: sugestão com reserva, pseudônimo, descarte do inválido e auditoria');

// 4) Usar a sugestão é um ajuste comum; campo ajustado sai do próximo pedido.
await fech('ajustar', { execucaoId: 'x1', itemId: 'a', campo: 'resultado', valor: r.sugestoes.resultado.valor });
const r2 = await fech('sugerir', { execucaoId: 'x1', itemId: 'a' });
assert.deepEqual(r2.campos, ['promotor', 'horario']);
// Desligar no Laboratório desliga o botão e o servidor.
await salvar({ ativo: false, modelos: [M('gpt-4o-mini')] });
assert.equal((await fech('estado', { execucaoId: 'x1' })).ia_sugestao, false);
await recusa(fech('sugerir', { execucaoId: 'x1', itemId: 'a' }), /desligada/);
console.log('ok: usar a sugestão e desligar');

// 5) IA do órgão separada do Laboratório (docs/IA_DO_ORGAO.md).
const oia = chamar('orgIA');
await salvar({ ativo: true, modelos: [M('gpt-4o-mini')], campos: ['promotor'] });
let e5 = await oia('estado');
assert.equal(e5.ativo, true);
assert.equal(e5.segue_laboratorio, true, 'sem ia gravada, segue o Laboratório');
await como('membro@teste.dev');
assert.equal((await oia('estado')).pode_configurar, false);
await recusa(oia('desligar'), /Configurar a inteligência artificial/);
await como('admin@teste.dev');
await oia('desligar');
await recusa(ia('salvar_orcamento', { orcamento: { mensal_brl: 50, pessoa_dia_brl: 5 } }), /inteligência artificial está desligada/);
await recusa(fech('sugerir', { execucaoId: 'x1', itemId: 'a' }), /desligada/);
assert.equal((await fech('estado', { execucaoId: 'x1' })).ia_sugestao, false);
await cfg('desligar');
await recusa(cfg('ligar', { aceite_versao: 1 }), /Ligue antes a inteligência artificial/);
await recusa(oia('ligar'), /aceite o termo/);
await oia('ligar', { aceite_versao: 1 });
e5 = await oia('estado');
assert.deepEqual([e5.ativo, e5.segue_laboratorio, e5.laboratorio_ativo, e5.aceite.por], [true, false, false, 'Admin']);
// Laboratório desligado e IA ligada: a sugestão do fechamento e a configuração da IA funcionam.
assert.equal((await fech('estado', { execucaoId: 'x1' })).ia_sugestao, true);
assert.deepEqual((await fech('sugerir', { execucaoId: 'x1', itemId: 'a' })).campos, ['promotor']);
await ia('salvar_orcamento', { orcamento: { mensal_brl: 60, pessoa_dia_brl: 5 } });
await cfg('ligar', { aceite_versao: 1 });
assert.deepEqual((await db.collection('auditLogs').where('action', 'in', ['IA_LIGADA', 'IA_DESLIGADA']).get()).docs.map((d) => d.data().action).sort(), ['IA_DESLIGADA', 'IA_LIGADA']);
console.log('ok: IA do órgão liga e desliga sem o Laboratório');
process.exit(0);
