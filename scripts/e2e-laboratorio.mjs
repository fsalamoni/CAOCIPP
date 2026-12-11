// E2E da etapa 1 do Laboratório (docs/LABORATORIO.md), nos emuladores, com a tela:
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (com os VITE_FIREBASE_* do projeto demo-sigo)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-laboratorio.mjs"
// Confere: sem a chave geral nada liga; o super-admin libera o órgão e troca o nome; o admin do órgão
// lê o termo, aceita e liga; a aba aparece com o nome da plataforma; o Agente na tela exige o Assistente;
// quem só tem "Usar o assistente" não liga nada e não vê o Painel; a pausa de emergência aparece no órgão.
// Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const cfg = (action, extra) => httpsCallable(fns, 'laboratorioConfig')({ organizationId: 'org1', action, ...extra }).then((r) => r.data);
const plat = (action, extra) => httpsCallable(fns, 'platformLaboratorio')({ action, ...extra }).then((r) => r.data);
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message)); };

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const membro = await admin.auth().createUser({ email: 'membro@teste.dev', password: 'segredo123' });
await db.doc(`users/${membro.uid}`).set({ email: 'membro@teste.dev', full_name: 'Membro', ...termos });
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`userOrganizations/${membro.uid}_org1`).set({ id: `${membro.uid}_org1`, user_id: membro.uid, organization_id: 'org1', role: 'member', active: true, user_name: 'Membro', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString() });

// 1) Sem a chave geral: nada liga, e só o super-admin mexe na plataforma.
await recusa(cfg('ligar', { aceite_versao: 1 }), /não está disponível/);
await recusa(plat('obter'), /super-administrador/);
await db.doc(`platformAdmins/${uid}`).set({ active: true });

// 2) Super-admin libera só o org1 e troca o nome.
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório IA', nome_acervo: 'Biblioteca' });
const p = await plat('obter');
assert.equal(p.disponivel, true);
assert.equal(p.orgs.find((o) => o.id === 'org1').autorizado, true);
await recusa(cfg('ligar', { aceite_versao: 0 }), /aceite o termo/);
await recusa(cfg('submodulos', { submodulos: { acervo: true } }), /Ligue antes a inteligência artificial/);

const entrar = async (page, url, email = 'admin@teste.dev') => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (e) => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, e, 'segredo123');
    }, email);
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-${nome}.png` }); };

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    // 3) Admin do órgão: o link antigo da seção Laboratório abre Assistente; ligar pede a IA do órgão,
    // cujo termo se aceita uma vez em Inteligência artificial; depois o Acervo liga no alto da seção dele.
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, '/Organization?id=org1&tab=admin&secao=laboratorio');
    await page.waitForURL(/secao=assistente/);
    await page.getByText('Para ligar, a IA do órgão precisa estar ligada').waitFor();
    assert.equal(await page.locator('#lab-parte-assistente').isDisabled(), true, 'sem a IA ligada, o assistente não liga');
    await page.getByRole('button', { name: 'Abrir Inteligência artificial' }).click();
    await page.waitForURL(/secao=ia/);
    await page.getByRole('button', { name: 'Ler o termo e ligar' }).click();
    await page.getByText('Termo de uso da inteligência artificial').waitFor();
    await foto(page, 'termo');
    const aceitar = page.getByRole('button', { name: 'Aceitar e ligar' });
    assert.equal(await aceitar.isDisabled(), true, 'sem marcar o aceite, não liga');
    await page.getByRole('checkbox').click();
    await aceitar.click();
    await page.getByText('Termo (versão 1) aceito por Admin').waitFor();
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=acervo`);
    await page.locator('#lab-parte-acervo').waitFor();
    await page.locator('#lab-parte-acervo').click();
    await page.waitForFunction(() => document.querySelector('#lab-parte-acervo')?.getAttribute('data-state') === 'checked');
    await page.getByRole('tab', { name: 'Regras' }).waitFor();
    await foto(page, 'config');
    // O Agente na tela pede o Assistente: a aba dele diz isso e liga o Assistente ali.
    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=assistente&aba=agente`);
    await page.getByText('pede o Assistente ligado antes').waitFor();

    // 4) O Acervo ganha página própria com o nome dado pela plataforma; o link antigo do Laboratório leva a ela.
    await page.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await page.waitForURL(/tab=acervo/);
    await page.getByRole('heading', { name: 'Biblioteca', exact: true }).waitFor();
    assert.equal(await page.locator('a[href*="tab=laboratorio"]').count(), 0, 'o menu não tem mais o Laboratório');
    assert.ok(await page.locator('a[href*="tab=acervo"]').count() > 0, 'o menu tem o Acervo');
    assert.equal(await page.locator('a[href*="tab=assistente"]').count(), 0, 'assistente desligado não aparece');
    await page.getByText('Piloto', { exact: true }).waitFor();
    await foto(page, 'inicio');
    const org = (await db.doc('organizations/org1').get()).data();
    assert.equal(org.laboratorio.ativo, true);
    assert.equal(org.laboratorio.acervo.ativo, true);
    assert.equal(org.ia.ativo, true);
    assert.equal(org.laboratorio.aceite.versao, 1, 'o Laboratório guarda o aceite da IA');
    const audit = await db.collection('auditLogs').where('organization_id', '==', 'org1').where('action', '==', 'IA_LIGADA').get();
    assert.equal(audit.size, 1, 'aceite auditado');

    // 5) Escuro.
    await page.emulateMedia({ colorScheme: 'dark' });
    await foto(page, 'inicio-escuro');
    await page.emulateMedia({ colorScheme: 'light' });

    // 6) Pausa de emergência aparece no órgão.
    await plat('emergencia', { ativa: true, motivo: 'manutenção do provedor' });
    await page.reload();
    await page.getByText(/pausado pela administração da plataforma: manutenção do provedor/).waitFor();
    await plat('emergencia', { ativa: false });

    // 7) Painel da plataforma.
    await page.goto(`${SITE}/Admin?secao=laboratorio`);
    await page.getByText('Disponível na plataforma (chave geral)').waitFor();
    await foto(page, 'plataforma');

    // 8) Quem só usa o assistente não liga nada nem vê o Painel Administrativo.
    await signInWithEmailAndPassword(auth, 'membro@teste.dev', 'segredo123');
    await recusa(cfg('desligar'), /Configurar o (Laboratório|assistente|acervo)/);
    const e = await cfg('estado');
    assert.equal(e.pode_configurar, false);
    const pm = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await entrar(pm, '/Organization?id=org1&tab=acervo', 'membro@teste.dev');
    await pm.getByRole('heading', { name: 'Biblioteca', exact: true }).waitFor();
    assert.equal(await pm.getByRole('button', { name: 'Configurar' }).count(), 0);
    assert.equal(await pm.getByText('Painel Administrativo').count(), 0, 'sem Painel para quem só usa');
    await foto(pm, 'membro');
    console.log('E2E Laboratório (etapa 1): ok');
} finally {
    await browser.close();
}
process.exit(0);
