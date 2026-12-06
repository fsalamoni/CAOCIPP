// E2E do editor no desenho do fluxo (EditorFluxoRito), nos emuladores (auth, firestore, functions), com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-editor-fluxo.mjs"
// Abre um modelo da biblioteca em "Novo rito", passa a "Ligar no desenho", liga duas fases arrastando a
// bolinha de uma até a outra, desliga uma seta com Delete, implanta e confere no Firestore que o rito
// salvo tem a ligação nova e não tem a desligada. Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
const MODELO = 'Inquérito civil de emendas parlamentares (MPRS)';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('platformConfig/featureFlags').set({ flags: { custom_entities: true } });
await db.doc('organizations/org1').set({ name: 'Órgão org1', created_by: uid, secretariaConfig: { enabled: true, integracoes: { paginas: true } } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });

const browser = await chromium.launch();
let page;
try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, colorScheme: 'light', deviceScaleFactor: 2 });
    page = await ctx.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(url);
        await signInWithEmailAndPassword(cfg.auth, 'admin@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=secretaria&aba=ritos`);
    await page.getByRole('button', { name: 'Novo rito' }).waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Novo rito' }).click();
    const novo = page.getByRole('dialog', { name: 'Novo rito' });
    const busca = novo.getByLabel('Buscar modelo');
    if (!(await busca.isVisible().catch(() => false))) await novo.getByRole('button', { name: /Biblioteca de modelos/ }).first().click();
    await busca.fill('inquérito emendas parlamentares');
    await novo.getByRole('button', { name: `Usar o modelo ${MODELO}` }).click();
    await novo.getByRole('button', { name: 'Implantar rito' }).waitFor();
    const semPainel = novo.getByRole('button', { name: 'Seguir sem painel' });
    if (await semPainel.isVisible().catch(() => false)) await semPainel.click();

    // 1) Abre o editor no desenho.
    await novo.getByRole('button', { name: 'Ligar no desenho' }).click();
    const editor = novo.getByTestId('editor-fluxo');
    await editor.locator('.react-flow__node-fase').first().waitFor({ timeout: 30000 });
    const ids = await editor.locator('.react-flow__node-fase').evaluateAll((ns) => ns.map((n) => n.getAttribute('data-id')));
    const setasAntes = await editor.locator('.react-flow__edge').evaluateAll((es) => es.map((e) => e.getAttribute('data-id')));
    assert.ok(ids.length >= 5 && setasAntes.length >= ids.length - 1, `${ids.length} fases, ${setasAntes.length} setas`);
    await page.screenshot({ path: `${SHOTS}/editor-fluxo.png` });
    console.log(`ok 1: o desenho editável abriu com ${ids.length} fases e ${setasAntes.length} setas`);

    // 2) Liga a primeira fase a uma que ela ainda não alcança, arrastando da bolinha à direita até a da esquerda.
    // O desenho abre num zoom legível (o rito grande não cabe inteiro): usa fases que estão à vista.
    const caixa = await editor.boundingBox();
    const vistas = [];
    for (const id of ids) {
        const bb = await editor.locator(`.react-flow__node[data-id="${id}"]`).boundingBox();
        if (bb && bb.x > caixa.x && bb.y > caixa.y && bb.x + bb.width < caixa.x + caixa.width && bb.y + bb.height < caixa.y + caixa.height) vistas.push(id);
    }
    const de = vistas[0]; // a primeira à vista é a fase de início, nunca de espera
    const para = vistas.slice(vistas.indexOf(de) + 2).find((id) => !setasAntes.includes(`${de}->${id}`));
    assert.ok(de && para, `fases à vista: ${vistas.length}`);
    const origem = editor.locator(`.react-flow__node[data-id="${de}"] .react-flow__handle.source`);
    const destino = editor.locator(`.react-flow__node[data-id="${para}"] .react-flow__handle.target`);
    const a = await origem.boundingBox();
    const b = await destino.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
    await page.mouse.up();
    await editor.locator(`.react-flow__edge[data-id="${de}->${para}"]`).waitFor({ timeout: 10000 });
    console.log('ok 2: arrastar da bolinha ligou as fases, e o desenho se refez com a seta nova');

    // 3) Desliga uma seta que já existia (que não sai da primeira fase): seleciona e aperta Delete.
    const velha = setasAntes.find((s) => !s.startsWith(`${de}->`) && !s.includes('volta'));
    const [vDe, vPara] = velha.split('->');
    await editor.locator(`.react-flow__edge[data-id="${velha}"]`).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Delete');
    await editor.locator(`.react-flow__edge[data-id="${velha}"]`).waitFor({ state: 'detached', timeout: 10000 });
    await page.getByText(/não segue mais para|ficou sem saída/).first().waitFor();
    await page.screenshot({ path: `${SHOTS}/editor-fluxo-desligado.png` });
    console.log('ok 3: Delete na seta selecionada desligou as fases');

    // 4) Implanta e confere o rito salvo.
    await novo.getByRole('button', { name: 'Implantar rito' }).click();
    await novo.getByRole('button', { name: 'Confirmar implantação' }).click();
    await page.getByText('Rito implantado').first().waitFor({ timeout: 60000 });
    const rito = (await db.collection('secRitos').where('organization_id', '==', 'org1').get()).docs[0].data();
    // O servidor troca os ids provisórios; a ordem das fases é a mesma.
    const fDe = rito.fases[ids.indexOf(de)];
    const fPara = rito.fases[ids.indexOf(para)];
    const fvDe = rito.fases[ids.indexOf(vDe)];
    const fvPara = rito.fases[ids.indexOf(vPara)];
    assert.ok((fDe.proximas || []).includes(fPara.id), `${fDe.nome} → ${fPara.nome} salvo`);
    assert.ok(!(fvDe.proximas || []).includes(fvPara.id), `${fvDe.nome} ↛ ${fvPara.nome} salvo`);
    assert.deepEqual(erros, []);
    console.log(`ok 4: implantado com ${fDe.nome} → ${fPara.nome} e sem ${fvDe.nome} → ${fvPara.nome}`);
    await ctx.close();
} catch (e) {
    await page?.screenshot({ path: `${SHOTS}/editor-fluxo-falha.png` }).catch(() => {});
    throw e;
} finally {
    await browser.close();
}
process.exit(0);
