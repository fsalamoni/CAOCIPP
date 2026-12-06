// Teste do script de implantação do Fluxo Recursal, nos emuladores (auth, firestore, functions):
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-implantar-fluxo-recursal.mjs"
// Monta um "PROCREC" com PE ligado, uma unidade e membros com atribuições; roda o script em
// aplicar duas vezes e confere: nada existente muda, as unidades do rito ganham as lotações
// pela atribuição, o módulo fica ligado e a segunda execução não duplica nada.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();

const pessoas = {};
for (const [k, role] of [['criadora', 'creator'], ['sec', 'member'], ['prom', 'member'], ['ass', 'member'], ['outro', 'member']]) {
    const u = await admin.auth().createUser({ email: `${k}@teste.dev`, password: 'segredo123' });
    pessoas[k] = u.uid;
    await db.doc(`users/${u.uid}`).set({ email: `${k}@teste.dev`, full_name: k, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    await db.doc(`userOrganizations/${u.uid}_orgP`).set({ id: `${u.uid}_orgP`, user_id: u.uid, organization_id: 'orgP', role, active: true, user_name: k, joined_at: new Date().toISOString() });
}
await db.doc('organizations/orgP').set({ name: 'PROCREC', created_by: pessoas.criadora, secretariaConfig: { enabled: true } });
const lotacoesAntes = [
    { uid: pessoas.criadora, gestor: true, atribuicao: 'Procuradora Coordenadora' },
    { uid: pessoas.sec, atribuicao: 'Servidora da Secretaria' },
    { uid: pessoas.prom, atribuicao: 'Promotor de Justiça' },
    { uid: pessoas.ass, atribuicao: 'Assessora' },
    { uid: pessoas.outro, atribuicao: 'Estagiário' },
];
await db.doc('secUnidades/uP').set({ organization_id: 'orgP', nome: 'Procuradoria de Recursos', sigla: 'PROCREC', tipo: 'gabinete', ativa: true, lotacoes: lotacoesAntes, membros_uids: lotacoesAntes.map((l) => l.uid) });

const rodar = (modo) => execFileSync('node', ['scripts/implantar-fluxo-recursal.mjs'], { env: { ...process.env, MODO: modo }, encoding: 'utf8' });
console.log(rodar('inspecionar'));
console.log(rodar('aplicar'));
const unidades = async () => Object.fromEntries((await db.collection('secUnidades').where('organization_id', '==', 'orgP').get()).docs.map((d) => [d.data().nome, d.data()]));
let us = await unidades();
assert.deepEqual(us['Procuradoria de Recursos'].lotacoes, lotacoesAntes, 'a unidade que já existia não muda');
const em = (nome) => (us[nome].lotacoes || []).map((l) => [l.uid, l.atribuicao]);
assert.deepEqual(em('Secretaria'), [[pessoas.sec, 'Servidor da Secretaria']]);
assert.deepEqual(em('Promotores de Justiça'), [[pessoas.prom, 'Promotor de Justiça']]);
assert.deepEqual(em('Assessoria'), [[pessoas.ass, 'Assessor']]);
assert.deepEqual(em('Coordenação'), [[pessoas.criadora, 'Procuradora Coordenadora']]);
assert.ok(!Object.values(us).some((u) => u.nome !== 'Procuradoria de Recursos' && (u.membros_uids || []).includes(pessoas.outro)), 'quem não tem atribuição do rito não é lotado');
const org = (await db.doc('organizations/orgP').get()).data();
assert.equal(org.fluxoRecursal.ativo, true);
assert.equal(org.fluxoRecursal.modo, 'painel');
assert.equal(org.fluxoRecursal.documentos, true);
assert.equal(org.fluxoRecursal.colunas.length, 8);

// Segunda vez: nada duplica.
console.log(rodar('aplicar'));
const tipos = (await db.collection('secTipos').where('organization_id', '==', 'orgP').get()).docs;
assert.equal(tipos.length, 1);
const antes = us;
us = await unidades();
assert.equal(Object.keys(us).length, Object.keys(antes).length);
for (const n of Object.keys(us)) assert.deepEqual(us[n].lotacoes, antes[n].lotacoes, n);
console.log('e2e implantar fluxo recursal: ok');
process.exit(0);
