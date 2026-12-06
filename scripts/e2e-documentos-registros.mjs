// E2E dos documentos de Consultas, Expedientes e Parcerias (etapa 3, 30/11/2026), nos emuladores:
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-documentos-registros.mjs"
// Confere: chave por módulo (desligada recusa); na elaboração, a equipe do responsável redige e
// envia minuta e anexos (original intacto, byte a byte); outro membro não; anexos em ordem;
// na revisão, o gestor da unidade aprova com a assinatura da plataforma e o documento não muda
// mais; download em PDF, Word, Markdown, JSON, texto e original; aditivo de Parceria; a exclusão
// do registro leva os arquivos.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { PDFDocument } = req('pdf-lib');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');

const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const chamar = (nome, dados) => httpsCallable(fns, nome, { timeout: 300000 })({ organizationId: 'orgd', ...dados }).then((r) => r.data);
const doc = (dados) => chamar('registroDocumento', dados);
const falha = async (p, re) => { await assert.rejects(p, (e) => { assert.match(e.message, re); return true; }); };
const bytes = (r) => Buffer.from(r.base64, 'base64');

const nomes = { admin: 'Ana Admin', resp: 'Rita Responsável', colega: 'Caio Colega', chefe: 'Gil Gestor', outro: 'Olga Outra' };
const contas = {};
for (const [k, nome] of Object.entries(nomes)) {
    const { user } = await createUserWithEmailAndPassword(auth, `${k}@doc.dev`, 'segredo123');
    contas[k] = user.uid;
    await db.doc(`users/${user.uid}`).set({ email: `${k}@doc.dev`, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    await db.doc(`userOrganizations/${user.uid}_orgd`).set({ id: `${user.uid}_orgd`, user_id: user.uid, organization_id: 'orgd', role: k === 'admin' ? 'creator' : 'member', active: true, user_name: nome, user_email: `${k}@doc.dev`, joined_at: new Date().toISOString() });
}
const entrar = (k) => signInWithEmailAndPassword(auth, `${k}@doc.dev`, 'segredo123');
await db.doc('organizations/orgd').set({ name: 'Órgão Docs', created_by: contas.admin });
await db.collection('secUnidades').doc('uAss').set({ organization_id: 'orgd', nome: 'Assessoria', tipo: 'assessoria', ativa: true, lotacoes: [{ uid: contas.resp, atribuicao: 'Analista' }, { uid: contas.colega }, { uid: contas.chefe, gestor: true }], membros_uids: [contas.resp, contas.colega, contas.chefe] });
await db.collection('secUnidades').doc('uOutra').set({ organization_id: 'orgd', nome: 'Outra', tipo: 'outra', ativa: true, lotacoes: [{ uid: contas.outro, gestor: true }], membros_uids: [contas.outro] });
const hoje = new Date().toISOString().slice(0, 10);
await db.doc('processes/c1').set({ organization_id: 'orgd', process_number: '1/2026', status: 'Em elaboração', analysis_start_date: hoje, responsible_user_id: contas.resp, responsible_user_name: nomes.resp, activity_log: [] });
await db.doc('parcerias/p1').set({ organization_id: 'orgd', status: 'Parcerias', signature_date: hoje, end_date: '2027-12-31', renewal_notice_date: '2027-10-01', activity_log: [] });
await db.doc('parcerias/p1/aditivos/a1').set({ status: 'Em análise', responsibility_date: hoje, responsible_user_id: contas.resp, aditivo_number: 1 });

const pdfEnviado = Buffer.from(await (async () => { const d = await PDFDocument.create(); d.addPage([300, 300]).drawText('Parecer enviado', { x: 20, y: 150 }); return d.save(); })());
const sha = (b) => createHash('sha256').update(b).digest('hex');
const conteudo = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Minuta de parecer' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Texto ' }, { type: 'text', text: 'importante', marks: [{ type: 'bold' }] }, { type: 'text', text: '.' }] }] };

// 1) Desligado: ninguém insere; só quem configura o módulo liga.
await entrar('resp');
await falha(doc({ action: 'criarMinuta', modulo: 'processes', registroId: 'c1', titulo: 'X', conteudo }), /não estão ligados/);
await falha(doc({ action: 'salvarConfig', modulo: 'processes', config: { enabled: true } }), /Só quem configura Consultas/);
await entrar('admin');
const r0 = await doc({ action: 'salvarConfig', modulo: 'processes', config: { enabled: true, assinatura: 'opcional' } });
assert.equal(r0.config.enabled, true);
await doc({ action: 'salvarConfig', modulo: 'parcerias', config: { enabled: true, assinatura: 'obrigatoria' } });
console.log('ok 1: chave por módulo; desligado recusa; só quem configura liga');

// 2) Elaboração: a responsável redige; o colega da unidade envia anexos; outra pessoa não.
await entrar('resp');
const m1 = await doc({ action: 'criarMinuta', modulo: 'processes', registroId: 'c1', titulo: 'Parecer', conteudo });
await entrar('colega');
const a1 = await doc({ action: 'upload', modulo: 'processes', registroId: 'c1', papel: 'anexo', titulo: 'Ofício recebido', nomeArquivo: 'oficio.pdf', mime: 'application/pdf', base64: pdfEnviado.toString('base64') });
const a2 = await doc({ action: 'upload', modulo: 'processes', registroId: 'c1', papel: 'anexo', titulo: 'Nota', nomeArquivo: 'nota.txt', mime: 'text/plain', base64: Buffer.from('linha 1\nlinha 2\n').toString('base64') });
await entrar('outro');
await falha(doc({ action: 'upload', modulo: 'processes', registroId: 'c1', papel: 'anexo', titulo: 'X', nomeArquivo: 'x.txt', mime: 'text/plain', base64: Buffer.from('x').toString('base64') }), /não tem a atribuição/);
let l = await doc({ action: 'listar', modulo: 'processes', registroId: 'c1' });
assert.equal(l.fase, 'Em elaboração');
assert.equal(l.pode.redige, false);
assert.deepEqual(l.documentos.map((d) => d.rotulo), ['Minuta', 'Anexo 1 de 2', 'Anexo 2 de 2']);
const orig = await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: a1.id, formato: 'original' });
assert.equal(sha(bytes(orig)), sha(pdfEnviado), 'original byte a byte');
assert.match(orig.nome, /^Anexo 1 de 2 - oficio\.pdf$/);
console.log('ok 2: equipe do responsável redige e envia; outro membro só lê; original intacto; rótulos');

// 3) Ordem dos anexos e formatos de download.
await entrar('resp');
await doc({ action: 'ordenarAnexos', modulo: 'processes', registroId: 'c1', ids: [a2.id, a1.id] });
l = await doc({ action: 'listar', modulo: 'processes', registroId: 'c1' });
assert.deepEqual(l.documentos.filter((d) => d.papel === 'anexo').map((d) => [d.titulo, d.rotulo]), [['Nota', 'Anexo 1 de 2'], ['Ofício recebido', 'Anexo 2 de 2']]);
const md = bytes(await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: m1.id, formato: 'md' })).toString('utf8');
assert.match(md, /# Minuta de parecer/); assert.match(md, /\*\*importante\*\*/); assert.match(md, /Minuta: Parecer/);
const js = JSON.parse(bytes(await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: m1.id, formato: 'json' })).toString('utf8'));
assert.equal(js.rotulo, 'Minuta'); assert.equal(js.conteudo.type, 'doc');
const dx = bytes(await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: m1.id, formato: 'docx' }));
assert.equal(dx.subarray(0, 2).toString(), 'PK');
const pdfMinuta = bytes(await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: m1.id, formato: 'pdf' }));
assert.equal(pdfMinuta.subarray(0, 5).toString(), '%PDF-');
const txt = bytes(await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: a2.id, formato: 'txt' })).toString('utf8');
assert.match(txt, /linha 2/);
console.log('ok 3: anexos reordenados; minuta em Markdown, JSON, Word e PDF; anexo em texto');

// 4) Revisão: a responsável não aprova; o gestor da unidade aprova e assina; aprovado não muda.
// Pela edição normal da Consulta: entrar na revisão com minuta avisa quem aprova (o gestor), não o criador.
await chamar('updateProcess', { id: 'c1', changes: { review_submission_date: hoje } });
const avisos = async (k) => (await db.collection('notifications').where('user_id', '==', contas[k]).where('type', '==', 'documento_registro').get()).docs.map((d) => d.data());
assert.ok((await avisos('chefe')).some((n) => /Minuta para aprovar: Consulta 1\/2026/.test(n.title) && n.entity_type === 'process' && n.entity_id === 'c1'), 'aviso a quem aprova');
assert.equal((await avisos('admin')).length, 0, 'o criador não é avisado quando a regra aponta o gestor');
await falha(doc({ action: 'aprovar', modulo: 'processes', registroId: 'c1', docId: m1.id }), /não tem a atribuição para aprovar/);
await entrar('chefe');
await doc({ action: 'devolver', modulo: 'processes', registroId: 'c1', docId: m1.id, motivo: 'Citar a norma' });
l = await doc({ action: 'listar', modulo: 'processes', registroId: 'c1' });
assert.equal(l.documentos[0].correcao.motivo, 'Citar a norma');
assert.ok((await avisos('resp')).some((n) => /devolvida/.test(n.title) && /Citar a norma/.test(n.message)), 'aviso da devolução a quem inseriu');
await doc({ action: 'editarMinuta', modulo: 'processes', registroId: 'c1', docId: m1.id, conteudo: { ...conteudo, content: [...conteudo.content, { type: 'paragraph', content: [{ type: 'text', text: 'Lei 1/2026.' }] }] } });
const ap = await doc({ action: 'aprovar', modulo: 'processes', registroId: 'c1', docId: m1.id, assinar: true });
assert.equal(ap.assinado, true);
l = await doc({ action: 'listar', modulo: 'processes', registroId: 'c1' });
const m = l.documentos.find((d) => d.id === m1.id);
assert.equal(m.rotulo, 'Documento aprovado e assinado'); assert.equal(m.correcao, null); assert.equal(m.versoes_qtd, 1);
assert.match(m.assinatura.codigo, /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
assert.ok((await avisos('resp')).some((n) => /aprovada e assinada/.test(n.title)), 'aviso da aprovação a quem inseriu');
const conf = await httpsCallable(fns, 'secretariaConferir')({ codigo: m.assinatura.codigo }).then((r) => r.data);
assert.equal(conf.registro.tipo, 'Consulta'); assert.equal(conf.registro.excluido, false); assert.equal(conf.numero, '1/2026');
assert.equal(conf.assinaturas[0].nome, nomes.chefe); assert.equal(conf.sha256, m.sha256 || conf.sha256);
const pdfAprov = bytes(await doc({ action: 'baixar', modulo: 'processes', registroId: 'c1', docId: m1.id, formato: 'pdf' }));
assert.ok(pdfAprov.length > 1000);
await falha(doc({ action: 'editarMinuta', modulo: 'processes', registroId: 'c1', docId: m1.id, conteudo }), /aprovado não se altera/);
await falha(doc({ action: 'excluir', modulo: 'processes', registroId: 'c1', docId: m1.id }), /aprovado não se exclui/);
const reg = (await db.doc('processes/c1').get()).data();
assert.ok(reg.activity_log.some((e) => /Minuta aprovada e assinada: Parecer/.test(e.action)), 'histórico do registro');
assert.equal(reg.documentos_resumo.aprovados, 1, 'resumo do Kanban conta o aprovado');
assert.equal(reg.documentos_resumo.minutas, 0, 'a minuta aprovada sai da contagem de minutas');
console.log('ok 4: revisão avisa o gestor; devolução e correção avisadas; aprovado e assinado; conferência pública; aprovado não muda');

// 5) Aditivo de Parceria (assinatura obrigatória) e exclusão do registro leva os arquivos.
await entrar('resp');
const ad = await doc({ action: 'upload', modulo: 'parcerias', registroId: 'p1', aditivoId: 'a1', papel: 'minuta', titulo: 'Termo aditivo', nomeArquivo: 'aditivo.pdf', mime: 'application/pdf', base64: pdfEnviado.toString('base64') });
await db.doc('parcerias/p1/aditivos/a1').update({ review_start_date: hoje, status: 'Em revisão' });
await entrar('chefe');
assert.equal((await doc({ action: 'aprovar', modulo: 'parcerias', registroId: 'p1', aditivoId: 'a1', docId: ad.id })).assinado, true, 'obrigatória assina sem pedir');
const pdfAss = await PDFDocument.load(bytes(await doc({ action: 'baixar', modulo: 'parcerias', registroId: 'p1', aditivoId: 'a1', docId: ad.id, formato: 'pdf' })));
assert.equal(pdfAss.getPageCount(), 2, 'PDF com a folha de assinatura');
const [antes] = await admin.storage().bucket().getFiles({ prefix: 'registros/orgd/processes/c1/' });
assert.ok(antes.length >= 2);
await entrar('admin');
await chamar('deleteProcess', { id: 'c1' });
const [depois] = await admin.storage().bucket().getFiles({ prefix: 'registros/orgd/processes/c1/' });
assert.equal(depois.length, 0, 'arquivos apagados com o registro');
assert.equal((await httpsCallable(fns, 'secretariaConferir')({ codigo: m.assinatura.codigo }).then((r) => r.data)).registro.excluido, true, 'conferência diz que o registro saiu');
console.log('ok 5: aditivo com assinatura obrigatória e folha no PDF; exclusão leva os arquivos');
process.exit(0);
