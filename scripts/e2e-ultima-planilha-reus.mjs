// Jurimetria (18/12/2026): a última planilha prevalece, com escolha de manter, e júri
// com mais de um réu (um resultado por réu). Contra o emulador do Firestore:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-ultima-planilha-reus.mjs"
// As funções rodam no próprio processo, com `.run()`, como em e2e-data-mais-recente.mjs.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.GCLOUD_PROJECT = 'demo-sigo';
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const XLSX = req('xlsx');
const { importJurisFromExcel } = req('./lib/import/fromExcelJuris');
const db = admin.firestore();
const auth = { uid: 'u1', token: { name: 'Admin' } };
const planilha = (linhas) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Dados');
    return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
};
const juri = async (numero) => (await db.collection('juris').where('numero_processo_norm', '==', numero.replace(/\D/g, '')).get()).docs.map((d) => d.data());
const tudo = { todas: true, linhas: [] };
const selecaoTudo = Object.fromEntries(['novo', 'atualizacao', 'conflito', 'mais_recente', 'mais_antiga', 'historico'].map((s) => [s, tudo]));
const run = (linhas, fileName, extra = {}) => importJurisFromExcel.run({ auth, data: {
    organizationId: 'org9', fileData: planilha(linhas), fileName, ...extra,
} });

await db.doc('organizations/org9').set({ name: 'Órgão', stats: {} });
await db.doc('userOrganizations/u1_org9').set({ user_id: 'u1', organization_id: 'org9', role: 'creator', active: true, user_name: 'Admin' });

const A = '5100001-11.2025.8.21.0001';
const B = '5100002-22.2025.8.21.0001';
const C = '5100003-33.2025.8.21.0001';
const D = '5100004-44.2025.8.21.0001';

// 1) Base: agosto, tudo realizado.
await run([
    { Processo: A, Data: '20/08/2026', Situação: 'Realizado', Resultado: 'Procedência', Promotor: 'Fulano' },
    { Processo: B, Data: '20/08/2026', Situação: 'Realizado', Resultado: 'Procedência' },
    { Processo: C, Data: '20/08/2026', Situação: 'Realizado', Resultado: 'Procedência' },
], 'agosto.xlsx', { mode: 'commit', selecao: selecaoTudo, manter: {} });

// 2) Última planilha: A com data mais antiga e outro resultado; B mesma data com outro
//    resultado; C mesma data, mas a coluna "Substituir" da planilha diz "não".
const linhas2 = [
    { Processo: A, Data: '10/05/2026', Situação: 'Redesignado', Resultado: '' },
    { Processo: B, Data: '20/08/2026', Situação: 'Realizado', Resultado: 'Improcedência' },
    { Processo: C, Data: '20/08/2026', Situação: 'Realizado', Resultado: 'Desclassificação', Substituir: 'não' },
];
const prev = await run(linhas2, 'correcao.xlsx', { mode: 'preview' });
assert.equal(prev.counts.mais_antiga, 1, 'A: data mais antiga que a gravada');
assert.equal(prev.counts.conflito, 2, 'B e C: mesma data, dado diferente');
assert.equal(prev.decisaoPadrao, 'substituir', 'padrão: a última planilha prevalece');
assert.deepEqual(prev.decisoesPlanilha.manter.conflito, [4], 'C: a planilha pede para manter');

// A tela parte da decisão da planilha: mantém só C (linha 4); o resto é substituído.
await run(linhas2, 'correcao.xlsx', { mode: 'commit', selecao: selecaoTudo, manter: { conflito: { todas: false, linhas: [4] } } });
const [a] = await juri(A);
assert.equal(a.data_juri, '2026-05-10', 'A: a última planilha substituiu, mesmo com data mais antiga');
assert.equal(a.realizacao, 'redesignado');
assert.equal(a.resultado, 'PROCEDÊNCIA', 'célula vazia nunca apaga');
assert.ok(a.date_history.some((h) => h.from === '2026-08-20' && /substituído pela planilha/.test(h.justificativa)),
    'o estado gravado foi para o histórico de datas');
const [b] = await juri(B);
assert.equal(b.resultado, 'IMPROCEDÊNCIA', 'B: substituído (padrão)');
const [c] = await juri(C);
assert.equal(c.resultado, 'PROCEDÊNCIA', 'C: mantido, como a coluna da planilha pediu');
console.log('ok 1: a última planilha prevalece; manter linha a linha; nada some do histórico');

// 3) Manter em bloco uma data mais antiga: vira fato anterior, o júri não muda.
await run([{ Processo: B, Data: '01/03/2026', Situação: 'Cancelado' }], 'antiga.xlsx', {
    mode: 'commit', selecao: selecaoTudo, manter: { mais_antiga: tudo },
});
const [b2] = await juri(B);
assert.equal(b2.data_juri, '2026-08-20');
assert.ok(b2.date_history.some((h) => h.from === '2026-03-01' && h.realizacao === 'cancelado'));
// Manter diante de uma data MAIS RECENTE: o júri não muda, mas a linha fica no histórico.
await run([{ Processo: B, Data: '15/12/2026', Situação: 'Pendente' }], 'nova.xlsx', {
    mode: 'commit', selecao: selecaoTudo, manter: { mais_recente: tudo },
});
const [b3] = await juri(B);
assert.equal(b3.data_juri, '2026-08-20', 'B: mantido');
assert.ok(b3.date_history.some((h) => h.from === '2026-12-15'), 'a data mais recente não adotada ficou no histórico');
console.log('ok 2: manter em bloco deixa o júri como está e registra a linha no histórico');

// 4) Vários réus: duas linhas da mesma sessão com resultados diferentes viram um júri.
const prevReus = await run([
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', Resultado: 'Procedência', Comarca: 'Porto Alegre' },
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', Resultado: 'Improcedência' },
], 'reus.xlsx', { mode: 'preview' });
assert.equal(prevReus.counts.novo, 1);
assert.equal(prevReus.counts.outro_reu, 1);
assert.equal(prevReus.jurisComVariosReus, 1);
await run([
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', Resultado: 'Procedência', Comarca: 'Porto Alegre' },
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', Resultado: 'Improcedência' },
], 'reus.xlsx', { mode: 'commit', selecao: selecaoTudo, manter: {} });
let [d] = await juri(D);
assert.equal(d.reus, 2);
assert.deepEqual(d.resultados_reus, ['PROCEDÊNCIA', 'IMPROCEDÊNCIA']);
assert.equal(d.resultado, '', 'resultados diferentes: sem resultado geral');
console.log('ok 3: duas linhas da mesma sessão = um júri com dois réus e dois resultados');

// 5) Coluna de quantidade + célula com um resultado por réu; reimportar não muda nada.
const linhas5 = [{ Processo: D, Data: '05/09/2026', Situação: 'Realizado', 'Nº de réus': 3, Resultado: 'Procedência; Improcedência; Procedência' }];
await run(linhas5, 'reus2.xlsx', { mode: 'commit', selecao: selecaoTudo, manter: {} });
[d] = await juri(D);
assert.equal(d.reus, 3);
assert.deepEqual(d.resultados_reus, ['PROCEDÊNCIA', 'IMPROCEDÊNCIA', 'PROCEDÊNCIA']);
const again = await run(linhas5, 'reus2.xlsx', { mode: 'preview' });
assert.equal(again.counts.sem_mudanca, 1, 'reimportar a mesma planilha: sem mudança');
console.log('ok 4: quantidade de réus e um resultado por réu na mesma célula');

// 6) Linhas idênticas da mesma sessão continuam sendo repetição (não viram réus).
const dup = await run([
    { Processo: '5100005-55.2025.8.21.0001', Data: '06/09/2026', Situação: 'Realizado', Resultado: 'Procedência' },
    { Processo: '5100005-55.2025.8.21.0001', Data: '06/09/2026', Situação: 'Realizado', Resultado: 'Procedência' },
], 'dup.xlsx', { mode: 'preview' });
assert.equal(dup.counts.outro_reu, 0);
assert.equal(dup.counts.novo, 1);
// Com a coluna do réu, as mesmas linhas são dois réus, cada um identificado.
const comReu = await run([
    { Processo: '5100006-66.2025.8.21.0001', Data: '06/09/2026', Réu: 'Fulano', Resultado: 'Procedência' },
    { Processo: '5100006-66.2025.8.21.0001', Data: '06/09/2026', Réu: 'Beltrano', Resultado: 'Procedência' },
], 'comreu.xlsx', { mode: 'commit', selecao: selecaoTudo, manter: {} });
assert.equal(comReu.created, 1);
const [e] = await juri('5100006-66.2025.8.21.0001');
assert.equal(e.reus, 2);
assert.deepEqual(e.resultados_reus, ['PROCEDÊNCIA', 'PROCEDÊNCIA']);
assert.deepEqual(e.reus_nomes, ['Fulano', 'Beltrano'], 'cada réu identificado pelo nome da coluna');
console.log('ok 5: repetição idêntica não vira réu; com a coluna do réu, sim, cada um com seu nome');

// 7) Júri já gravado com dois réus sem nome: nova planilha com o nome de cada réu
//    na observação só completa a identificação, sem criar outro processo.
const comNomes = await run([
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', 'Nº de réus': 3, Resultado: 'Procedência', Observações: 'Réu A' },
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', Resultado: 'Improcedência', Observações: 'Réu B' },
    { Processo: D, Data: '05/09/2026', Situação: 'Realizado', Resultado: 'Procedência', Observações: 'Réu C' },
], 'nomes.xlsx', { mode: 'commit', selecao: selecaoTudo, manter: {} });
assert.equal(comNomes.created, 0, 'nenhum processo novo');
const todos = await juri(D);
assert.equal(todos.length, 1);
assert.equal(todos[0].reus, 3);
assert.deepEqual(todos[0].resultados_reus, ['PROCEDÊNCIA', 'IMPROCEDÊNCIA', 'PROCEDÊNCIA']);
assert.deepEqual(todos[0].reus_nomes, ['Réu A', 'Réu B', 'Réu C']);
console.log('ok 6: nomes na observação identificam os réus do júri já gravado, sem novo processo');
process.exit(0);
