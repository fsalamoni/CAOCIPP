// Integridade da importação de júris por planilha, contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-importacao-integridade.mjs"
// Confere que o dado entra como veio, só com os ajustes de forma: realização vazia não muda o júri
// gravado nem vira "realizado" no novo; realização estranha recusa a linha; espécie ambígua não
// vira uma das opções; hora do Excel vira HHhMM; sim/não vazio não vira "não".
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.GCLOUD_PROJECT = 'demo-sigo';
process.env.FUNCTIONS_EMULATOR = 'true';
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const XLSX = req('xlsx');
const { importJurisFromExcel } = req('./lib/import/fromExcelJuris');
const db = admin.firestore();
const auth = { uid: 'u1', token: { name: 'Admin' } };
const call = (data) => importJurisFromExcel.run({ auth, data: { organizationId: 'org1', ...data } });

await db.doc('organizations/org1').set({
    name: 'Órgão', stats: {},
    jurimetriaSettings: { customFields: [{ key: 'reu_preso', label: 'Réu preso', type: 'boolean' }] },
});
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });
// Júri pendente já gravado, com "réu preso = sim".
await db.doc('juris/pend').set({
    id: 'pend', organization_id: 'org1', numero_processo: '5000001-11.2025.8.21.0001',
    numero_processo_norm: '50000011120258210001', data_juri: '2026-12-15', realizacao: 'pendente',
    comarca: 'Porto Alegre (0001)', values: { reu_preso: true }, created_by: 'u1',
});

// Planilha com tipos reais do Excel: data e hora numéricas.
const ws = XLSX.utils.aoa_to_sheet([
    ['Processo', 'Data', 'Hora', 'Realização', 'Espécie', 'Réu preso'],
    ['5000001-11.2025.8.21.0001', 46371, 0.6458333333, '', 'Improcedente', ''],
    ['5000002-22.2025.8.21.0001', 46372, 0.75, '', 'Parcial procedência', ''],
    ['5000003-33.2025.8.21.0001', 46373, '', 'Dissolvido', 'DISSOLUÇÃO', 'sim'],
]);
for (const c of ['B2', 'B3', 'B4']) { ws[c].t = 'n'; ws[c].z = 'dd/mm/yyyy'; }
for (const c of ['C2', 'C3']) { ws[c].t = 'n'; ws[c].z = 'hh:mm'; }
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'Júris');
const fileData = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }).toString('base64');

const previa = await call({ fileData, fileName: 'teste.xlsx', mode: 'preview' });
// 1) Realização estranha: linha recusada com o motivo, nunca "realizado".
assert.equal(previa.counts.invalido, 1);
assert.match(previa.samples.invalido[0].error, /Realização não reconhecida: "Dissolvido"/);
// 2) Júri gravado: realização vazia não gera divergência; só completa o que falta.
const atual = previa.samples.atualizacao.find((s) => s.numero_processo.startsWith('5000001'));
assert.ok(atual, 'linha do júri pendente vira atualização (só lacunas)');
const campos = atual.fills.map((f) => f.field);
assert.deepEqual(campos.sort(), ['horario', 'resultado']);
assert.equal(atual.fills.find((f) => f.field === 'horario').incoming, '15h30');
assert.equal(atual.diffs.length, 0, 'nada de "realizado" nem "réu preso = não" divergindo');
// 3) Espécie ambígua: fica como veio e aparece nos avisos.
const amb = previa.avisos.find((a) => a.field === 'Espécie' && a.value === 'Parcial procedência');
assert.ok(amb, 'aviso da espécie ambígua');
assert.match(amb.motivo, /mais de uma opção/);
assert.equal(previa.corrections.some((c) => c.from === 'Parcial procedência'), false);

const r = await call({ fileData, fileName: 'teste.xlsx', mode: 'commit' });
assert.equal(r.created, 1);
const pend = (await db.doc('juris/pend').get()).data();
assert.equal(pend.realizacao, 'pendente', 'realização gravada não muda');
assert.equal(pend.values.reu_preso, true, 'sim/não vazio não vira "não"');
assert.equal(pend.horario, '15h30');
assert.equal(pend.resultado, 'IMPROCEDÊNCIA');
const novo = (await db.collection('juris').where('numero_processo_norm', '==', '50000022220258210001').get()).docs[0].data();
assert.equal('realizacao' in novo, false, 'novo júri sem realização na planilha não recebe uma inventada');
assert.equal(novo.resultado, 'Parcial procedência');
assert.equal(novo.horario, '18h00');
assert.equal(novo.values.reu_preso, '');
console.log('e2e importação: integridade ok');
process.exit(0);
