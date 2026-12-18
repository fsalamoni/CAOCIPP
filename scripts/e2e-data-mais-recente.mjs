// Regra da data mais recente nas importações (docs/IMPORTACAO_DE_DADOS.md), contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-data-mais-recente.mjs"
// As funções rodam aqui no próprio processo, com `.run()` (o emulador de Functions entrega
// `admin.firestore.FieldValue` indefinido). Confere, em Jurimetria, Consultas e Panorama:
// a planilha mais antiga importada DEPOIS não muda o estado atual e vira fato anterior;
// a mais recente prevalece mesmo com "Preservar o banco"; repetidos no arquivo seguem a data.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.GCLOUD_PROJECT = 'demo-sigo';
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const XLSX = req('xlsx');
const { importJurisFromExcel } = req('./lib/import/fromExcelJuris');
const { importProcessesFromExcel } = req('./lib/import/fromExcel');
const { importPanorama } = req('./lib/panorama/importar');
const db = admin.firestore();
const auth = { uid: 'u1', token: { name: 'Admin' } };
const planilha = (linhas) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Dados');
    return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
};
const juri = async (numero) => (await db.collection('juris').where('numero_processo_norm', '==', numero.replace(/\D/g, '')).get()).docs.map((d) => d.data());

await db.doc('organizations/org1').set({ name: 'Órgão', stats: {} });
await db.doc('userOrganizations/u1_org1').set({ user_id: 'u1', organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin' });

// ---- Jurimetria -----------------------------------------------------------
const imp = (linhas, fileName, extra = {}) => importJurisFromExcel.run({ auth, data: { organizationId: 'org1', fileData: planilha(linhas), fileName, mode: 'commit', policy: 'preserve', ...extra } });
const P1 = '5000001-11.2025.8.21.0001';
const P2 = '5000002-22.2025.8.21.0001';
const P3 = '5000003-33.2025.8.21.0001';

// 1) A planilha MAIS NOVA entra primeiro.
await imp([
    { Processo: P1, Data: '20/08/2026', Situação: 'Realizado', Comarca: 'Porto Alegre' },
    { Processo: P2, Data: '01/04/2026', Situação: 'Realizado' },
], 'agosto.xlsx');

// 2) Depois chega a mais antiga (P1 remarcado e cancelado) e uma mais nova para P2,
//    com a política "Preservar o banco".
const prev = await importJurisFromExcel.run({ auth, data: { organizationId: 'org1', fileData: planilha([
    { Processo: P1, Data: '10/05/2026', Situação: 'Remarcado' },
    { Processo: P1, Data: '01/03/2026', Situação: 'Cancelado' },
    { Processo: P2, Data: '01/09/2026', Situação: 'Realizado' },
]), fileName: 'maio.xlsx', mode: 'preview', policy: 'preserve' } });
// Desde 18/12/2026: a linha mais nova de P1 no arquivo (10/05) é "mais_antiga" que a
// gravada (a pessoa decide); a 01/03, mais antiga que ela no arquivo, é fato anterior.
// Sem `manter` (chamada antiga), "mais_antiga" é mantida, como antes.
assert.equal(prev.counts.historico, 1, 'a linha mais antiga de P1 no arquivo');
assert.equal(prev.counts.mais_antiga, 1, 'a linha de P1 mais antiga que a gravada');
assert.equal(prev.counts.mais_recente, 1, 'P2 com data mais nova');
assert.equal(prev.counts.invalido, 0, 'repetido no arquivo não é mais erro');
const r2 = await imp([
    { Processo: P1, Data: '10/05/2026', Situação: 'Remarcado' },
    { Processo: P1, Data: '01/03/2026', Situação: 'Cancelado' },
    { Processo: P2, Data: '01/09/2026', Situação: 'Realizado' },
], 'maio.xlsx');
assert.equal(r2.fatosRegistrados, 3);
let [j1] = await juri(P1);
assert.equal(j1.data_juri, '2026-08-20', 'P1 continua com a data mais recente');
assert.equal(j1.realizacao, 'realizado');
assert.deepEqual(j1.date_history.map((h) => [h.from, h.to, h.realizacao]).sort(), [
    ['2026-03-01', '', 'cancelado'],
    ['2026-05-10', '2026-08-20', 'redesignado'],
]);
const [j2] = await juri(P2);
assert.equal(j2.data_juri, '2026-09-01', 'P2: a data mais recente prevalece mesmo com "Preservar"');
assert.deepEqual(j2.date_history.map((h) => [h.from, h.to]), [['2026-04-01', '2026-09-01']]);
console.log('ok 1: júri fica na data mais recente; remarcado e cancelado viram fatos anteriores');

// 3) Reimportar a mesma planilha antiga não repete fatos.
await imp([
    { Processo: P1, Data: '10/05/2026', Situação: 'Remarcado' },
    { Processo: P1, Data: '01/03/2026', Situação: 'Cancelado' },
], 'maio.xlsx');
[j1] = await juri(P1);
assert.equal(j1.date_history.length, 2);
console.log('ok 2: reimportar não duplica o histórico');

// 4) Processo novo repetido no arquivo, em ordem trocada: vale a data mais recente.
await imp([
    { Processo: P3, Data: '01/02/2026', Situação: 'Realizado' },
    { Processo: P3, Data: '15/01/2026', Situação: 'Remarcado' },
], 'novo.xlsx');
const j3 = await juri(P3);
assert.equal(j3.length, 1, 'um júri só');
assert.equal(j3[0].data_juri, '2026-02-01');
assert.deepEqual(j3[0].date_history.map((h) => [h.from, h.to, h.realizacao]), [['2026-01-15', '2026-02-01', 'redesignado']]);
console.log('ok 3: repetido no arquivo cria um júri só, com o fato anterior');

// ---- Consultas ------------------------------------------------------------
const consultas = (linhas) => importProcessesFromExcel.run({ auth, data: { organizationId: 'org1', fileData: planilha(linhas) } });
await consultas([{ Número: '00021.000.001/2026', Consulente: 'PJ X', 'Data Entrada': '10/01/2026', Arquivamento: '01/06/2026' }]);
const rc = await consultas([
    { Número: '00021.000.001/2026', Consulente: 'PJ Y', 'Data Entrada': '10/01/2026', Observações: 'pedido urgente' },
]);
assert.equal(rc.older, 1);
const cons = (await db.collection('processes').where('process_number', '==', '00021.000.001/2026').get()).docs.map((d) => d.data());
assert.equal(cons.length, 1);
assert.equal(cons[0].archived_date, '2026-06-01', 'linha mais antiga não desarquiva');
assert.equal(cons[0].consultant, 'PJ X', 'nem troca o consulente');
assert.equal(cons[0].observations, 'pedido urgente', 'mas completa o que estava vazio');
assert.ok(cons[0].activity_log.some((e) => /^Fato anterior .*Consulente: PJ Y/.test(e.action)), 'o que trazia de diferente fica no histórico');
console.log('ok 4: consulta mantém o estado da data mais recente');

// ---- Panorama -------------------------------------------------------------
const pan = async (linhas, fileName, baseId) => {
    const fileData = planilha(linhas);
    const p = await importPanorama.run({ auth, data: { organizationId: 'org1', fileData, fileName, mode: 'preview', ...(baseId ? { baseId } : {}) } });
    const colunas = p.colunas.map((c) => (/processo/i.test(c.label) ? { ...c, type: 'texto', role: 'identificador' } : c));
    return importPanorama.run({ auth, data: { organizationId: 'org1', fileData, fileName, mode: 'commit', columns: colunas, baseNome: 'Base', policy: 'preserve', ...(baseId ? { baseId } : {}) } });
};
const b1 = await pan([
    { Processo: 'IC 10/2026', Movimento: '20/08/2026', Situação: 'Arquivado' },
    { Processo: 'IC 10/2026', Movimento: '10/05/2026', Situação: 'Em instrução' },
], 'pan1.xlsx');
assert.equal(b1.criados, 1);
assert.equal(b1.fatosRegistrados, 1);
const b2 = await pan([{ Processo: 'IC 10/2026', Movimento: '01/03/2026', Situação: 'Instaurado' }], 'pan2.xlsx', b1.baseId);
assert.equal(b2.counts.historico, 1);
const regs = (await db.collection('panoramaRegistros').where('base_id', '==', b1.baseId).get()).docs.map((d) => d.data());
assert.equal(regs.length, 1);
const sit = Object.entries(regs[0].values).find(([, v]) => v === 'Arquivado');
assert.ok(sit, 'situação da data mais recente continua');
assert.equal(regs[0].activity_log.filter((e) => /^Fato anterior/.test(e.action)).length, 2);
console.log('ok 5: panorama fica com a data mais recente; as antigas no histórico');
process.exit(0);
