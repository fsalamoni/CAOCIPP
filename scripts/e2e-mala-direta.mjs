// E2E da mala direta do Processo Eletrônico, nos emuladores (auth, firestore, functions, storage), com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-mala-direta.mjs"
// Confere: prévia (campos do modelo, o que falta em cada linha), ZIP com um Word por linha, limite de linhas,
// número de processo só de quem a pessoa enxerga, e na tela: planilha, conferência, minuta criada só nos processos
// que estão com a unidade da pessoa, e o ZIP baixado. Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const XLSX = req('xlsx');
const JSZip = req('jszip');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();

const pessoa = async (email, nome) => {
    const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' }, email);
    const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const { user } = await createUserWithEmailAndPassword(auth, email, 'segredo123');
    await db.doc(`users/${user.uid}`).set({ email, full_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString() });
    const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
    const chamar = (fn) => (action, extra) => httpsCallable(fns, fn, { timeout: 300000 })({ organizationId: 'org1', action, ...extra }).then((r) => r.data);
    return { uid: user.uid, nome, cfg: chamar('secretariaConfig'), mala: chamar('secretariaMalaDireta') };
};
const adm = await pessoa('admin@teste.dev', 'Flávia Coordenadora');
const ana = await pessoa('ana@teste.dev', 'Ana Servidora');
const fora = await pessoa('fora@teste.dev', 'Pessoa de Fora');
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: adm.uid, secretariaConfig: { enabled: true } });
for (const [x, role] of [[adm, 'creator'], [ana, 'member']]) {
    await db.doc(`userOrganizations/${x.uid}_org1`).set({ id: `${x.uid}_org1`, user_id: x.uid, organization_id: 'org1', role, active: true, user_name: x.nome, joined_at: new Date().toISOString() });
}
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Secretaria', ativa: true, lotacoes: [{ uid: ana.uid }], membros_uids: [ana.uid] });
await db.doc('secUnidades/u2').set({ organization_id: 'org1', nome: 'Gabinete', ativa: true, lotacoes: [{ uid: adm.uid }], membros_uids: [adm.uid] });
const agora = admin.firestore.Timestamp.now();
const proc = (numero, assunto, unidade, extra = {}) => ({
    organization_id: 'org1', numero, assunto, unidade_atual: unidade, unidades_historico: [unidade], status: 'em_tramitacao', sigilo: 'publico',
    partes: [{ nome: 'Município de Canoas', polo: 'requerente' }], partes_uids: [], fases: [], version: 1, doc_seq: 0, updated_at: agora, autuado_em: new Date().toISOString(), ...extra,
});
await db.doc('secProcessos/p1').set(proc('1/2026', 'Diárias de viagem', 'u1', { campos: [{ id: 'c1', rotulo: 'Matrícula', tipo: 'texto', valor: '111', visivel_partes: true }] }));
await db.doc('secProcessos/p2').set(proc('2/2026', 'Férias', 'u1'));
await db.doc('secProcessos/p3').set(proc('3/2026', 'Licença', 'u2'));

const p = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const { id: modeloId } = await adm.cfg('salvarModelo', { modelo: { nome: 'Ofício de ciência', tipo_documento: 'Ofício', conteudo: { type: 'doc', content: [
    p('Processo nº {{numero}} · {{assunto}}'), p('Ao servidor {{nome_do_servidor}}, matrícula {{matricula}}.'), p('Fica ciente da decisão. {{unidade}}, {{data_extenso}}.'),
] } } });
assert.ok(modeloId, 'modelo criado');

// 1) Prévia: campos do modelo e o que falta em cada linha; nada é gerado.
const linhas = [{ 'Nome do Servidor': 'João da Silva', Matrícula: '123', Número: '9/2026' }, { 'nome do servidor': 'Maria Souza' }];
const previa = await ana.mala('previa', { modelo_id: modeloId, linhas });
assert.deepEqual(previa.campos, ['numero', 'assunto', 'nome_do_servidor', 'matricula', 'unidade', 'data_extenso']);
assert.deepEqual(previa.linhas[0].faltam, ['assunto', 'unidade', 'data_extenso']);
assert.deepEqual(previa.linhas[1].faltam, ['numero', 'assunto', 'matricula', 'unidade', 'data_extenso']);
assert.deepEqual(previa.linhas.map((l) => l.arquivo), ['Ofício de ciência - 9-2026.docx', 'Ofício de ciência - 002.docx']);
assert.match(previa.exemplo, /Ao servidor João da Silva, matrícula 123\./);
// 2) Limites e acesso.
await assert.rejects(ana.mala('previa', { modelo_id: modeloId, linhas: Array(101).fill({ a: '1' }) }), /Até 100/);
await assert.rejects(ana.mala('previa', { modelo_id: modeloId, linhas: [] }), /ao menos uma linha/);
await assert.rejects(ana.mala('previa', { modelo_id: 'nao-existe', linhas }), /Modelo não encontrado/);
await assert.rejects(fora.mala('previa', { modelo_id: modeloId, linhas }));
// 3) ZIP: um Word por linha, com os valores no texto; o registro guarda só o modelo e a quantidade.
const zipR = await ana.mala('gerar', { modelo_id: modeloId, linhas });
assert.equal(zipR.documentos, 2);
const zip = await JSZip.loadAsync(Buffer.from(zipR.base64, 'base64'));
assert.deepEqual(Object.keys(zip.files).sort(), ['Ofício de ciência - 002.docx', 'Ofício de ciência - 9-2026.docx']);
const xml = await (await JSZip.loadAsync(await zip.file('Ofício de ciência - 9-2026.docx').async('nodebuffer'))).file('word/document.xml').async('string');
assert.match(xml, /João da Silva/);
assert.match(xml, /9\/2026/);
assert.match(xml, /\{\{assunto\}\}/, 'campo sem valor fica para preencher à mão');
const aud = (await db.collection('auditLogs').where('action', '==', 'SECRETARIA_MALA_DIRETA').get()).docs.map((d) => d.data().details);
assert.deepEqual(aud, [{ modelo_id: modeloId, modelo: 'Ofício de ciência', documentos: 2, destino: 'zip' }]);
// 4) Número → processo: só o que a pessoa enxerga; posse só na unidade dela.
const achados = (await ana.mala('processos', { numeros: ['1/2026', '3/2026', '99/2026', '1/2026'] })).processos;
assert.deepEqual(achados.map((a) => [a.numero, !!a.id, a.posse === true]), [['1/2026', true, true], ['3/2026', true, false], ['99/2026', false, false]]);
await db.doc('secProcessos/p3').update({ sigilo: 'sigiloso' });
const sigiloso = (await ana.mala('processos', { numeros: ['3/2026'] })).processos[0];
console.log(`processo sigiloso de outra unidade: ${sigiloso.id ? 'visível (sem posse)' : 'não encontrado'}`);
assert.notEqual(sigiloso.posse, true);
await db.doc('secProcessos/p3').update({ sigilo: 'publico' });

// 5) Tela: planilha com quatro linhas (dois processos da unidade, um de outra, uma sem processo).
const dir = await mkdtemp(path.join(os.tmpdir(), 'mala-'));
const planilha = path.join(dir, 'servidores.xlsx');
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Número', 'Nome do servidor', 'Matrícula'],
    ['1/2026', 'João da Silva', null], ['2/2026', 'Maria Souza', 222], ['3/2026', 'Pedro Lima', 333], [null, 'Sem Processo', 444],
]), 'Lista');
await writeFile(planilha, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2, acceptDownloads: true });
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(c.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
    await page.getByRole('button', { name: /Mala direta/ }).click({ timeout: 60000 });
    const dlg = page.locator('[data-mala-direta]');
    await dlg.waitFor();
    assert.equal(await dlg.getByRole('button', { name: 'Conferir' }).isDisabled(), true, 'sem modelo e sem lista não confere');
    await dlg.locator('#mala-modelo').selectOption(modeloId);
    await dlg.locator('#mala-planilha').setInputFiles(planilha);
    await dlg.locator('[data-mala-planilha]').getByText('servidores.xlsx: 4 linhas').waitFor();
    await dlg.getByRole('button', { name: 'Conferir' }).click();
    const conf = dlg.locator('[data-mala-conferencia]');
    await conf.getByText('4 documentos').waitFor({ timeout: 120000 });
    const texto = await conf.innerText();
    assert.match(texto, /3 com processo/);
    assert.match(texto, /não está com a sua unidade/, 'processo de outra unidade aparece sem a minuta');
    assert.match(texto, /sem processo/);
    await conf.getByText('Ver o começo do primeiro documento').click();
    assert.match(await conf.locator('[data-mala-exemplo]').innerText(), /Processo nº 1\/2026 · Diárias de viagem\s+Ao servidor João da Silva, matrícula 111\./, 'a matrícula vazia na planilha vem do campo do processo');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/mala-direta-conferencia.png` });
    // ZIP dos quatro.
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), dlg.getByRole('button', { name: 'Baixar 4 em Word (ZIP)' }).click()]);
    const baixado = path.join(dir, 'saida.zip');
    await download.saveAs(baixado);
    assert.equal(Object.keys((await JSZip.loadAsync(await readFile(baixado))).files).length, 4);
    // Minuta só nos dois processos da unidade da Ana.
    await dlg.getByRole('button', { name: 'Criar minuta em 2 processos' }).click();
    await dlg.locator('[data-mala-feito]').getByText('2 de 2 minutas criadas.').waitFor({ timeout: 120000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/mala-direta-minutas.png` });
    const docs = async (id) => (await db.collection(`secProcessos/${id}/documentos`).get()).docs.map((d) => d.data());
    const [d1] = await docs('p1');
    assert.deepEqual([d1.titulo, d1.tipo, d1.status, d1.modelo_id, d1.autor_uid, d1.unidade_origem], ['Ofício de ciência', 'Ofício', 'minuta', modeloId, ana.uid, 'u1']);
    assert.match(d1.conteudo_json, /Ao servidor João da Silva, matrícula 111\./);
    assert.match((await docs('p2'))[0].conteudo_json, /Processo nº 2\/2026 · Férias/);
    assert.equal((await docs('p3')).length, 0, 'processo de outra unidade não recebe minuta');
} finally {
    await browser.close();
}
console.log('OK: mala direta (prévia, ZIP, processos da planilha e minutas pela tela)');
process.exit(0);
