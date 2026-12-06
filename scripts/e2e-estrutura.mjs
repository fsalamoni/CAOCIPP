// E2E da estrutura do órgão fora do Processo Eletrônico (etapa 1, 30/11/2026), nos emuladores:
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-estrutura.mjs"
// Confere: com o PE desligado, quem tem "Gerir a estrutura e as equipes" (manage_structure) cria
// órgão interno e unidade, lota pessoas, convida e decide pedidos; o membro comum lê a estrutura,
// pede lotação e não mexe nela; quem só gere a estrutura não vira admin do PE (não vê processos).
// Deixa os dados para o e2e-estrutura-tela.mjs.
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
const cfg = (action, extra) => httpsCallable(fns, 'secretariaConfig')({ organizationId: 'org1', action, ...extra }).then((r) => r.data);
const falha = async (p, re) => { await assert.rejects(p, (e) => { assert.match(e.message, re); return true; }); };

const contas = {};
for (const [chave, nome] of [['admin', 'Ana Admin'], ['gestora', 'Beatriz Estrutura'], ['membro', 'Carlos Membro'], ['outro', 'Diego Outro']]) {
    const { user } = await createUserWithEmailAndPassword(auth, `${chave}@teste.dev`, 'segredo123');
    contas[chave] = user.uid;
    await db.doc(`users/${user.uid}`).set({ email: `${chave}@teste.dev`, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
}
const entrar = (chave) => signInWithEmailAndPassword(auth, `${chave}@teste.dev`, 'segredo123');
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: contas.admin, invite_code: 'TESTE1' });
const vinculo = (chave, role, extra = {}) => db.doc(`userOrganizations/${contas[chave]}_org1`).set({
    id: `${contas[chave]}_org1`, user_id: contas[chave], organization_id: 'org1', role, active: true,
    user_name: { admin: 'Ana Admin', gestora: 'Beatriz Estrutura', membro: 'Carlos Membro', outro: 'Diego Outro' }[chave],
    user_email: `${chave}@teste.dev`, joined_at: new Date().toISOString(), ...extra,
});
await vinculo('admin', 'creator');
await vinculo('gestora', 'member', { permissions: { manage_structure: true } });
await vinculo('membro', 'member', { function: 'assessoria' });
await vinculo('outro', 'member');

// 1) PE desligado: quem gere a estrutura lê e monta a estrutura.
await entrar('gestora');
let e = await cfg('estrutura');
assert.equal(e.pe_ativo, false);
assert.equal(e.isAdmin, true, 'manage_structure gere a estrutura');
assert.equal(e.membros.length, 4);
assert.ok(e.membros.every((m) => m.email), 'quem gere vê os e-mails');
const o = await cfg('salvarOrgao', { orgao: { nome: 'Diretoria Administrativa', sigla: 'DA', natureza: 'diretoria' } });
const ua = await cfg('salvarUnidade', { unidade: { nome: 'Assessoria Jurídica', sigla: 'AJ', tipo: 'assessoria', orgao_id: o.id, lotacoes: [] } });
const us = await cfg('salvarUnidade', { unidade: { nome: 'Secretaria', sigla: 'SEC', tipo: 'secretaria', lotacoes: [] } });
await cfg('salvarUnidade', { id: ua.id, unidade: { nome: 'Assessoria Jurídica', sigla: 'AJ', tipo: 'assessoria', orgao_id: o.id, lotacoes: [{ uid: contas.membro, atribuicao: 'Analista', gestor: true }] }, lotacoes_base: [] });
const conv = await cfg('convidarEquipe', { unidadeId: us.id, email: 'novo@teste.dev', atribuicao: 'Técnico' });
assert.match(conv.link, /equipe=/, 'convite sai com o PE desligado');
e = await cfg('estrutura');
assert.equal(e.orgaos.length, 1);
assert.deepEqual(e.unidades.map((u) => u.nome), ['Assessoria Jurídica', 'Secretaria']);
assert.equal(e.convitesEquipe.length, 1);
console.log('ok 1: PE desligado, manage_structure cria órgão, unidades, lota e convida');

// 2) Quem só gere a estrutura não é admin do Processo Eletrônico.
let pe = await cfg('estado');
assert.deepEqual(pe, { enabled: false, isAdmin: false });
await falha(cfg('salvarRito', { rito: { nome: 'X', fases: [] } }), /Configurar Processo Eletrônico/);
console.log('ok 2: gerir a estrutura não dá a configuração do PE');

// 3) Membro comum: lê a estrutura (sem e-mails), pede lotação, não mexe na estrutura.
await entrar('outro');
e = await cfg('estrutura');
assert.equal(e.isAdmin, false);
assert.ok(e.membros.every((m) => m.email === ''), 'membro comum não vê e-mails');
assert.equal(e.unidades.find((u) => u.id === us.id).pedidos, undefined, 'pedidos só para quem gere');
await cfg('pedirLotacao', { unidadeId: us.id, mensagem: 'Trabalho na secretaria' });
await falha(cfg('salvarOrgao', { orgao: { nome: 'Outro órgão' } }), /Gerir a estrutura e as equipes/);
await falha(cfg('salvarUnidade', { unidade: { nome: 'Minha unidade', tipo: 'outra', lotacoes: [] } }), /Gerir a estrutura e as equipes/);
console.log('ok 3: membro lê, pede lotação com o PE desligado e não mexe na estrutura');

// 4) Gestor da unidade (lotado com gestão) monta a própria equipe; quem gere a estrutura decide pedidos.
await entrar('membro');
e = await cfg('estrutura');
assert.deepEqual(e.gestorDe, [ua.id]);
assert.deepEqual(e.minhasUnidades, [ua.id]);
await cfg('salvarUnidade', { id: ua.id, unidade: { ...e.unidades.find((u) => u.id === ua.id), lotacoes: [{ uid: contas.membro, atribuicao: 'Analista', gestor: true }, { uid: contas.outro, atribuicao: 'Estagiário' }] }, lotacoes_base: e.unidades.find((u) => u.id === ua.id).lotacoes });
await falha(cfg('salvarUnidade', { id: us.id, unidade: { nome: 'Secretaria', lotacoes: [] } }), /gestão da unidade/);
await entrar('gestora');
await cfg('decidirPedido', { unidadeId: us.id, uid: contas.outro, admitir: true, atribuicao: 'Técnico' });
e = await cfg('estrutura');
assert.deepEqual(e.unidades.find((u) => u.id === us.id).lotacoes.map((l) => [l.uid, l.atribuicao]), [[contas.outro, 'Técnico']]);
assert.equal(e.unidades.find((u) => u.id === ua.id).lotacoes.length, 2);
console.log('ok 4: gestor monta a equipe da sua unidade; pedido admitido por quem gere a estrutura');

// 5) Com o PE ligado, as mesmas unidades e equipes valem no processo; quem gere a estrutura segue sem ver processos.
await db.doc('organizations/org1').set({ secretariaConfig: { enabled: true } }, { merge: true });
pe = await cfg('estado');
assert.equal(pe.enabled, true);
assert.equal(pe.isAdmin, false);
assert.deepEqual(pe.unidades.map((u) => u.nome), ['Assessoria Jurídica', 'Secretaria']);
await entrar('admin');
pe = await cfg('estado');
assert.equal(pe.isAdmin, true);
assert.equal(pe.unidades.find((u) => u.id === ua.id).lotacoes.length, 2, 'equipe montada fora do PE vale no PE');
// A estrutura fica pronta para as capturas (PE ligado, para mostrar o aviso na configuração do PE).
console.log('ok 5: PE ligado usa as mesmas unidades e equipes');
process.exit(0);
