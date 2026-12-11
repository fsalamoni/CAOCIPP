// Fechamento do mês dos júris (fila no servidor), contra o emulador:
//   npx firebase emulators:exec --only firestore --project demo-sigo "node scripts/e2e-fechamento-juris.mjs"
// O "computador" aqui é este script: pede o próximo júri, lê documentos SINTÉTICOS com os
// mesmos leitores do conector e da extensão (shared/tribunal) e devolve a proposta.
// Confere: travas (flag, fechamento desligado, modo, só quem iniciou), só Pendentes do mês,
// reserva sem repetição, validação do que volta, ajuste da pessoa, prévia que passa pela
// importação normal (com seleção) e grava, cancelamento e retenção dos trechos.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
process.env.GCLOUD_PROJECT = 'demo-sigo';
process.env.FUNCTIONS_EMULATOR = 'true';
const admin = req('./lib/shared/admin.js');
admin.initializeApp({ projectId: 'demo-sigo' });
const { jurisFechamento, apagarTrechosVencidos } = req('./lib/juris/fechamento');
const { importJurisFromExcel } = req('./lib/import/fromExcelJuris');
const E = req('./lib/shared/tribunal/eprocProcesso');
const J = req('./lib/shared/tribunal/juriFechamento');
const db = admin.firestore();
const u1 = { uid: 'u1', token: { name: 'Admin' } };
const u2 = { uid: 'u2', token: { name: 'Outra' } };
const call = (data, auth = u1) => jurisFechamento.run({ auth, data: { organizationId: 'org1', ...data } });
const erro = async (p) => { try { await p; } catch (e) { return e.message; } throw new Error('devia falhar'); };

await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, automacoes_tribunal_enabled: false } });
await db.doc('organizations/org1').set({ name: 'Órgão', stats: {}, jurimetriaSettings: { fechamento: { ativo: false } } });
for (const u of ['u1', 'u2']) await db.doc(`userOrganizations/${u}_org1`).set({ user_id: u, organization_id: 'org1', role: 'creator', active: true, user_name: u });
const juri = (id, numero, data, realizacao, extra = {}) => db.doc(`juris/${id}`).set({
    id, organization_id: 'org1', numero_processo: numero, numero_processo_norm: numero.replace(/\D/g, ''), data_juri: data, realizacao, created_by: 'u1', ...extra,
});
await juri('a', '5000001-11.2025.8.21.0001', '2026-12-15', 'pendente');
await juri('b', '5000002-22.2025.8.21.0001', '2026-12-16', 'pendente', { promotor: 'Já Gravado' });
await juri('c', '5000003-33.2025.8.21.0001', '2026-12-17', 'realizado');
await juri('d', '5000004-44.2025.8.21.0001', '2027-01-10', 'pendente');

// 1) Travas
assert.match(await erro(call({ action: 'criar', mes: '2026-12', modo: 'extensao' })), /desligadas na plataforma/);
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, automacoes_tribunal_enabled: true } });
assert.match(await erro(call({ action: 'criar', mes: '2026-12', modo: 'extensao' })), /desligado na configuração/);
await db.doc('organizations/org1').set({ jurimetriaSettings: { fechamento: { ativo: true, modos: { pc: true, extensao: true } } } }, { merge: true });
assert.match(await erro(call({ action: 'criar', mes: '2026-13', modo: 'extensao' })), /período/);
assert.match(await erro(call({ action: 'criar', inicio: '2026-12-10', fim: '2026-12-01', modo: 'extensao' })), /período/);
assert.match(await erro(call({ action: 'criar', inicio: '2026-02-30', fim: '2026-03-01', modo: 'extensao' })), /período/);
assert.match(await erro(call({ action: 'criar', inicio: '2026-01-01', fim: '2027-06-01', modo: 'extensao' })), /período/);
assert.match(await erro(call({ action: 'criar', mes: '2026-12', modo: 'pc', dispositivo: 'nenhum' })), /computadores pareados/);
assert.match(await erro(call({ action: 'criar', mes: '2026-12', modo: 'extensao' }, { uid: 'x', token: {} })), /não é membro/);
// Computadores: só os ativos da própria pessoa, neste órgão.
await db.doc('labDispositivos/d1').set({ organization_id: 'org1', uid: 'u1', nome: 'Gabinete', ativo: true, versao: '1.8.0' });
await db.doc('labDispositivos/d2').set({ organization_id: 'org1', uid: 'u1', nome: 'Velho', ativo: false });
await db.doc('labDispositivos/d3').set({ organization_id: 'org1', uid: 'u2', nome: 'De outra', ativo: true });
assert.deepEqual((await call({ action: 'computadores' })).computadores, [{ id: 'd1', nome: 'Gabinete', versao: '1.8.0' }]);
console.log('ok: travas (flag, fechamento, mês, computador, membro) e lista de computadores');

// 2) Criar: só os Pendentes do mês
const r = await call({ action: 'criar', mes: '2026-12', modo: 'extensao' });
assert.equal(r.total, 2);
assert.equal(r.leitor.campoPesquisa, 'txtNumProcessoPesquisaRapida');
assert.match(await erro(call({ action: 'criar', mes: '2026-12', modo: 'extensao' })), /em andamento/);
const id = r.execucaoId;
assert.match(await erro(call({ action: 'proximo', execucaoId: id }, u2)), /Só quem iniciou/);
// Período com dias em comum com a leitura aberta não abre outra; período de outros dias abre.
assert.match(await erro(call({ action: 'criar', inicio: '2026-12-31', fim: '2027-01-15', modo: 'extensao' })), /em andamento/);
const rp = await call({ action: 'criar', inicio: '2027-01-01', fim: '2027-01-10', modo: 'extensao' });
assert.equal(rp.total, 1, 'só o Pendente de 10/01 entra no período');
const ex = (await call({ action: 'listar' })).execucoes.find((e) => e.id === rp.execucaoId);
assert.deepEqual([ex.inicio, ex.fim], ['2027-01-01', '2027-01-10']);
await call({ action: 'cancelar', execucaoId: rp.execucaoId });
console.log('ok: fila com os 2 Pendentes de dezembro; período por datas');

// 3) O "computador" lê: documentos sintéticos pelos mesmos leitores
const pagina = (num) => `<div>Processo ${num}</div><table id="tblEventos">
<tr><td>12</td><td>15/12/2026 19:05</td><td>Ato ordinat&oacute;rio</td><td><a class="infraLinkDocumento" href="x?doc=1">ATAJURI1</a></td></tr>
<tr><td>11</td><td>15/12/2026 19:00</td><td>Julgado procedente</td><td><a class="infraLinkDocumento" href="x?doc=2">SENT1</a></td></tr>
<tr><td>10</td><td>15/12/2026 18:50</td><td>Sess&atilde;o do Tribunal do J&uacute;ri realizada</td><td></td></tr>
<tr><td>1</td><td>05/01/2025 09:00</td><td>Distribu&iacute;do</td><td><a class="infraLinkDocumento" href="x?doc=3">DENUNCIA1</a></td></tr></table>`;
const ATA = `4. PREGÃO\nFeito o pregão, compareceram: o Promotor de Justiça CARLOS DA SILVA, o réu.\n8. DEBATES\nMINISTÉRIO PÚBLICO (Art. 476 caput): postulou a condenação do réu.\nDEFESA: absolvição.\n9. INCIDENTES\nNão houve.\nEncerrada a sessão às 18h45.`;
const SENT = 'SENTENÇA. Ante o exposto, CONDENO o réu às penas do art. 121, § 2º, II.';
const DEN = 'O MINISTÉRIO PÚBLICO vem oferecer DENÚNCIA: após discussão em um bar, matou a vítima (art. 121 do CP).';

const p1 = await call({ action: 'proximo', execucaoId: id });
assert.equal(p1.item.numero_processo, '5000001-11.2025.8.21.0001', 'mais antigo primeiro');
const html = pagina(p1.item.numero_processo);
assert.equal(E.paginaDoProcesso(html, p1.item.numero_processo), true);
const { eventos } = E.lerEventosDoProcesso(html, p1.leitor.seletores);
const proposta = J.propostaDoJuri(p1.item.data_juri, eventos, { ata: ATA, sentenca: SENT, denuncia: DEN }, p1.leitor.regras);
assert.equal(proposta.campos.resultado.valor, 'PROCEDÊNCIA');
// Envia com lixo junto: o servidor só guarda o aceito.
await call({ action: 'receber', execucaoId: id, itemId: p1.item.id, proposta: { ...proposta, hack: 1 } });
assert.match(await erro(call({ action: 'receber', execucaoId: id, itemId: p1.item.id, proposta })), /não está reservado/);

const p2 = await call({ action: 'proximo', execucaoId: id });
assert.equal(p2.item.numero_processo, '5000002-22.2025.8.21.0001');
// Segundo: só a sessão redesignada.
const redes = E.lerEventosDoProcesso(`<table id="tblEventos"><tr><td>20</td><td>16/12/2026</td><td>Sess&atilde;o do Tribunal do J&uacute;ri redesignada</td></tr></table>`).eventos;
await call({ action: 'receber', execucaoId: id, itemId: p2.item.id, proposta: J.propostaDoJuri(p2.item.data_juri, redes, { ata: null, sentenca: null, denuncia: null }) });
assert.equal((await call({ action: 'proximo', execucaoId: id })).item, null, 'fila vazia');
const est = await call({ action: 'estado', execucaoId: id });
assert.equal(est.execucao.situacao, 'concluida');
assert.equal(est.itens.length, 2);
assert.equal(est.itens[0].proposta.campos.promotor.valor, 'Carlos da Silva');
assert.equal('hack' in est.itens[0].proposta, false);
assert.equal(est.itens[1].proposta.situacao, 'redesignado');
console.log('ok: leitura, reserva sem repetição, validação, concluída');

// 4) Conferência: ajuste da pessoa (só valores das listas do órgão)
assert.match(await erro(call({ action: 'ajustar', execucaoId: id, itemId: 'a', campo: 'resultado', valor: 'INVENTADO' })), /fora da lista/);
await call({ action: 'ajustar', execucaoId: id, itemId: 'a', campo: 'tipo', valor: 'FC' });
const prev = await call({ action: 'previa', execucaoId: id });
assert.equal(prev.linhas.length, 2);
const la = prev.linhas.find((l) => l['Número do processo'].startsWith('5000001'));
assert.deepEqual(la, {
    'Número do processo': '5000001-11.2025.8.21.0001', 'Data do júri': '2026-12-15', 'Realização': 'realizado',
    'Espécie': 'PROCEDÊNCIA', 'Promotor': 'Carlos da Silva', 'Horário de conclusão': '18h45', 'Matéria': 'FC',
});
const lb = prev.linhas.find((l) => l['Número do processo'].startsWith('5000002'));
assert.deepEqual(Object.keys(lb).sort(), ['Data do júri', 'Número do processo', 'Realização']);
assert.equal(lb['Realização'], 'redesignado');
console.log('ok: ajuste e prévia (a conferir fica de fora)');

// 5) A prévia entra na importação normal, com a política "atualizar" da mesma data.
const fileData = Buffer.from(JSON.stringify(prev.linhas)).toString('base64');
const imp = await importJurisFromExcel.run({ auth: u1, data: { organizationId: 'org1', fileData, fileName: prev.fileName, mode: 'preview', policy: 'update' } });
assert.equal(imp.counts.conflito, 2, 'realização Pendente → lida: divergência da mesma data');
const gravado = await importJurisFromExcel.run({ auth: u1, data: { organizationId: 'org1', fileData, fileName: prev.fileName, mode: 'commit', policy: 'update' } });
assert.equal(gravado.updated, 2);
const a = (await db.doc('juris/a').get()).data();
assert.equal(a.realizacao, 'realizado');
assert.equal(a.resultado, 'PROCEDÊNCIA');
assert.equal(a.promotor, 'Carlos da Silva');
assert.equal(a.horario, '18h45');
assert.equal(a.tipo, 'FC');
const b = (await db.doc('juris/b').get()).data();
assert.equal(b.realizacao, 'redesignado');
assert.equal(b.promotor, 'Já Gravado', 'campo não lido não mexe no gravado');
console.log('ok: importação grava pelo caminho normal');

// 6) Cancelar e retenção
await juri('e', '5000005-55.2025.8.21.0001', '2027-01-20', 'pendente');
const jan = await call({ action: 'criar', mes: '2027-01', modo: 'extensao' });
await call({ action: 'cancelar', execucaoId: jan.execucaoId });
assert.equal((await call({ action: 'estado', execucaoId: jan.execucaoId })).execucao.situacao, 'cancelada');
assert.equal((await call({ action: 'proximo', execucaoId: jan.execucaoId })).item, null);
await db.doc(`tribunalExecucoes/${id}`).update({ apagar_trechos_em: admin.firestore.Timestamp.fromMillis(Date.now() - 1000) });
assert.equal(await apagarTrechosVencidos(db), 1);
// A já apagada sai da consulta (não ocupa a vaga das próximas).
assert.equal((await db.doc(`tribunalExecucoes/${id}`).get()).data().apagar_trechos_em, undefined);
assert.equal(await apagarTrechosVencidos(db), 0);
const depois = await call({ action: 'estado', execucaoId: id });
assert.equal(depois.execucao.trechos_apagados, true);
assert.equal(depois.itens[0].proposta.campos.promotor.trecho, '');
assert.equal(depois.itens[0].proposta.campos.promotor.valor, 'Carlos da Silva');
const lista = await call({ action: 'listar' });
assert.equal(lista.execucoes.length, 3);
assert.match(await erro(call({ action: 'estado', execucaoId: id }, { uid: 'x', token: {} })), /não é membro/);
console.log('ok: cancelamento, retenção dos trechos e lista');
process.exit(0);
