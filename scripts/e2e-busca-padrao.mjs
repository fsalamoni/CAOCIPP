// Busca por sentido ligada desde o início (ligarBuscaLocalPadrao, docs/LABORATORIO.md 6.83), no emulador do Firestore:
//   npm --prefix functions-v2 run build:local
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-busca-padrao.mjs"
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.SIGO_SERVICO_IA_LOCAL = 'http://localhost:8085'; // só precisa estar configurada; não é chamada aqui
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const { ligarBuscaLocalPadrao } = req('./lib/laboratorio/vetores.js');

const org = (id, ativo) => db.collection('organizations').doc(id).set({ name: id, laboratorio: { ativo } });
const doc = (id, orgId, extra = {}) => db.collection('labDocs').doc(id).set({ organization_id: orgId, excluido: false, caracteres: 100, ia: { situacao: 'concluido' }, ...extra });
await Promise.all([
    org('novo', true), org('escolheu', true), org('desligado', false),
    db.collection('labConfig').doc('escolheu').set({ vetores: { ativo: { provedor: 'openai', modelo: 'text-embedding-3-small' } } }),
    doc('d1', 'novo'), doc('d2', 'novo', { sem_ia: true }), doc('d3', 'novo', { sem_texto: true }), doc('d4', 'novo', { excluido: true }),
    doc('d5', 'escolheu'), doc('d6', 'desligado'),
]);

assert.equal(await ligarBuscaLocalPadrao(db, Date.now() + 60_000), 1, 'liga só no órgão sem modelo');
const cfg = async (id) => (await db.collection('labConfig').doc(id).get()).data() || {};
const ia = async (id) => (await db.collection('labDocs').doc(id).get()).data().ia;
assert.deepEqual((await cfg('novo')).vetores.ativo, { provedor: 'sigo', modelo: 'multilingual-e5-small' });
assert.equal((await cfg('novo')).vetores_padrao_local.aplicado, true);
assert.equal((await ia('d1')).situacao, 'na_fila');
assert.equal((await ia('d1')).so_vetores, true);
for (const d of ['d2', 'd3', 'd4', 'd5', 'd6']) assert.equal((await ia(d)).situacao, 'concluido', `${d} fica como estava`);
assert.equal((await cfg('escolheu')).vetores.ativo.provedor, 'openai', 'a escolha do órgão fica');
assert.equal((await cfg('escolheu')).vetores_padrao_local.aplicado, false);
assert.equal((await cfg('desligado')).vetores, undefined, 'Laboratório desligado não muda');

// Uma vez só: o órgão desliga a busca (nenhum modelo) e a rotina não religa.
await db.collection('labConfig').doc('novo').set({ vetores: { ativo: null } }, { merge: true });
assert.equal(await ligarBuscaLocalPadrao(db, Date.now() + 60_000), 0);
assert.equal((await cfg('novo')).vetores.ativo, null);

// Sem o serviço no ar, não faz nada.
await org('outro', true);
delete process.env.SIGO_SERVICO_IA_LOCAL;
req('./lib/shared/servicosDocumento.js')._limparCache();
assert.equal(await ligarBuscaLocalPadrao(db, Date.now() + 60_000), 0);
assert.equal((await cfg('outro')).vetores, undefined);
console.log('ok: busca por sentido padrão');
process.exit(0);
