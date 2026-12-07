// Realização do júri ("Pendente", lista do órgão) e alteração em massa de vários campos, contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-realizacao-juri.mjs"
// As funções rodam aqui no próprio processo, com `.run()` (o emulador de Functions entrega
// `admin.firestore.FieldValue` indefinido). Confere: cadastro como Pendente com data prevista,
// opção criada pelo órgão, opção desativada recusada, e a alteração em massa de realização +
// responsável + comarca de uma vez, com quem não pode receber a mudança listado com o motivo.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.GCLOUD_PROJECT = 'demo-sigo';
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const { createJuri } = req('./lib/juris/create');
const { updateJuri } = req('./lib/juris/update');
const { bulkUpdateJuris } = req('./lib/juris/bulkUpdate');
const db = admin.firestore();
const auth = { uid: 'u1', token: { name: 'Admin' } };
const call = (fn, data) => fn.run({ auth, data: { organizationId: 'org1', ...data } });
const erro = async (p) => { try { await p; } catch (e) { return e.message; } throw new Error('devia falhar'); };

await db.doc('organizations/org1').set({
    name: 'Órgão', stats: {},
    jurimetriaSettings: {
        // Órgão configurado: Redesignado desativado e uma opção própria.
        realizacoes: [
            { value: 'realizado', label: 'Realizado' },
            { value: 'pendente:aguardando_pauta', label: 'Aguardando pauta' },
            { value: 'redesignado', label: 'Redesignado', ativa: false },
        ],
    },
});
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });
await db.doc('userOrganizations/u2_org1').set({ user_id: 'u2', organization_id: 'org1', role: 'member', active: true, user_name: 'Bia' });

// 1) Cadastro como Pendente: data prevista obrigatória, sem justificativa.
assert.match(await erro(call(createJuri, { data: { numero_processo: '5000001-11.2025.8.21.0001', realizacao: 'pendente' } })), /data prevista/);
const { juriId: j1 } = await call(createJuri, { data: { numero_processo: '5000001-11.2025.8.21.0001', realizacao: 'pendente', data_juri: '2027-02-10' } });
let d1 = (await db.doc(`juris/${j1}`).get()).data();
assert.equal(d1.realizacao, 'pendente');
assert.equal(d1.data_juri, '2027-02-10');

// 2) Opção do órgão (comportamento pendente) e opção desativada recusada.
const { juriId: j2 } = await call(createJuri, { data: { numero_processo: '5000002-22.2025.8.21.0001', realizacao: 'Aguardando pauta', data_juri: '2027-03-01' } });
assert.equal((await db.doc(`juris/${j2}`).get()).data().realizacao, 'pendente:aguardando_pauta', 'o nome da opção vira o valor');
assert.match(await erro(call(updateJuri, { id: j2, data: { realizacao: 'redesignado', data_juri: '2027-04-01', realizacao_justificativa: 'x' } })), /desativada/);
const { juriId: j3 } = await call(createJuri, { data: { numero_processo: '5000003-33.2025.8.21.0001', data_juri: '2026-11-20' } });

// 3) Pendente → realizado pela edição individual, mesma data: sem histórico de data.
await call(updateJuri, { id: j1, data: { realizacao: 'realizado' } });
d1 = (await db.doc(`juris/${j1}`).get()).data();
assert.equal(d1.realizacao, 'realizado');
assert.equal((d1.date_history || []).length, 0);

// 4) Em massa: realização + responsável + comarca de uma vez.
const r = await call(bulkUpdateJuris, { ids: [j1, j2, j3], data: {
    realizacao: 'pendente', responsible_user_id: 'u2', responsible_user_name: 'Bia', comarca: 'Canoas (0008)',
} });
assert.equal(r.updated, 3);
for (const id of [j1, j2, j3]) {
    const d = (await db.doc(`juris/${id}`).get()).data();
    assert.equal(d.realizacao, 'pendente', id);
    assert.equal(d.responsible_user_id, 'u2');
    assert.equal(d.comarca, 'Canoas (0008)');
    assert.match(d.activity_log.at(-1).action, /Realização, Responsável|Comarca/);
}

// 5) Em massa: cancelar exige justificativa; com ela, apaga a data e grava o histórico de cada um.
const semJust = await call(bulkUpdateJuris, { ids: [j1, j3], data: { realizacao: 'cancelado' } });
assert.equal(semJust.updated, 0);
assert.equal(semJust.falhas.length, 2);
assert.match(semJust.falhas[0].motivo, /justificativa do cancelamento/);
const cancel = await call(bulkUpdateJuris, { ids: [j1, j3], data: { realizacao: 'cancelado', realizacao_justificativa: 'Pauta suspensa' } });
assert.equal(cancel.updated, 2);
const d3 = (await db.doc(`juris/${j3}`).get()).data();
assert.equal(d3.data_juri, '');
assert.deepEqual(d3.date_history.map((h) => [h.from, h.to, h.realizacao]), [['2026-11-20', '', 'cancelado']]);

// 6) Em massa: júri cancelado não tem data, então "realizado" sem data fica de fora com o motivo;
//    o outro (pendente com data) é atualizado.
const misto = await call(bulkUpdateJuris, { ids: [j3, j2], data: { realizacao: 'realizado' } });
assert.equal(misto.updated, 1);
assert.equal(misto.falhas.length, 1);
assert.equal(misto.falhas[0].numero_processo, '5000003-33.2025.8.21.0001');
assert.match(misto.falhas[0].motivo, /data do júri é obrigatória/);
assert.equal((await db.doc(`juris/${j2}`).get()).data().realizacao, 'realizado');

console.log('ok: realização pendente, lista do órgão e alteração em massa de vários campos');
process.exit(0);
