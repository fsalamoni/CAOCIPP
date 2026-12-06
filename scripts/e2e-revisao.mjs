// E2E da revisão de ortografia e gramática no editor, nos emuladores, com o LanguageTool local:
//   docker build -t sigo-lt servicos/languagetool && docker run -d -p 8081:8080 sigo-lt
//   sh scripts/vite-emulador.sh &
//   SIGO_SERVICO_LANGUAGETOOL=http://localhost:8081 npx firebase emulators:exec --only auth,firestore,functions \
//     --project demo-sigo "node scripts/e2e-revisao.mjs"
// Confere: o botão "Revisar" aparece com o serviço no ar; aponta concordância; trocar pela sugestão corrige
// o texto no lugar certo, também depois de uma troca anterior no mesmo parágrafo.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();
const agora = new Date().toISOString();

const uid = (await admin.auth().createUser({ email: 'ana@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Ana' })).uid;
await db.doc(`users/${uid}`).set({ email: 'ana@teste.dev', full_name: 'Ana Assessora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Ana Assessora', joined_at: agora });
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria', sigla: 'PJ', tipo: 'secretaria', ativa: true, lotacoes: [{ uid, gestor: true }], membros_uids: [uid] });
await db.doc('secRitos/r1').set({ organization_id: 'org1', nome: 'Rito simples', ativo: true, versao: 1, fases: [{ id: 'f1', nome: 'Única', unidade_id: 'u1', acoes: [] }] });
await db.doc('secTipos/t1').set({ organization_id: 'org1', nome: 'Ofício avulso', sigla: 'OF', rito_id: 'r1', ativo: true, versao: 1, unidade_inicial: 'u1' });

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/ProcessoEletronico?org=org1`);
    const procId = await page.evaluate(async () => {
        const s = await import('/src/services/secretariaService.js');
        return (await s.secProcesso('org1', 'autuar', { tipo_id: 't1', rito_id: 'r1', unidade_id: 'u1', assunto: 'Teste da revisão', partes: [] })).id;
    });
    await page.goto(`${SITE}/ProcessoEletronico?org=org1&p=${procId}`);
    await page.getByRole('button', { name: /Novo documento/ }).first().click({ timeout: 90000 });
    await page.getByRole('button', { name: /^Redigir/ }).first().click();
    const ed = page.locator('.ProseMirror').first();
    await ed.waitFor({ timeout: 30000 });
    await ed.click();
    await page.keyboard.type('Nós vai ao fórum. Os documento estão prontos.');
    const revisar = page.getByRole('button', { name: 'Revisar ortografia e gramática' });
    await revisar.waitFor({ timeout: 30000 });
    console.log('ok 1: com o serviço no ar, o botão "Revisar" aparece');

    await revisar.click();
    const pop = page.getByRole('dialog').filter({ hasText: 'Revisão do texto' });
    await pop.getByText(/sugest(ão|ões)$/).waitFor({ timeout: 60000 });
    await page.screenshot({ path: `${SHOTS}/revisao.png` });
    await pop.getByRole('button', { name: 'Trocar “Nós vai” por “Nós vamos”' }).click();
    await pop.getByRole('button', { name: /^Trocar “documento” por “documentos”/ }).click();
    assert.equal((await ed.innerText()).trim(), 'Nós vamos ao fórum. Os documentos estão prontos.');
    console.log('ok 2: as duas trocas no lugar certo (a segunda depois do deslocamento da primeira)');
} finally {
    await browser.close();
}
process.exit(0);
