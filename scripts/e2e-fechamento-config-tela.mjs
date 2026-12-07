// Tela de configuração do "Fechamento do mês" (Painel Administrativo → Jurimetria):
//   bash scripts/vite-emulador.sh &   (em outro terminal)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-fechamento-config-tela.mjs"
// Confere: com a flag da plataforma desligada a aba não aparece; ligada, mostra os padrões, avisa
// da expressão arriscada e salva o que a pessoa mudou (o pedido de gravação é respondido aqui;
// a validação do servidor tem teste próprio em functions-v2/test/tribunalConfig.test.js).
// Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();

const user = await admin.auth().createUser({ email: 'admin@teste.dev', password: 'segredo123' })
    .catch(() => admin.auth().getUserByEmail('admin@teste.dev'));
const uid = user.uid;
const flags = (automacoes) => db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, automacoes_tribunal_enabled: automacoes } });
await flags(false);
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('organizations/org1').set({ name: 'CAOJÚRI', created_by: uid, stats: {} });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });

const shot = (page, nome) => page.screenshot({ path: `${SHOTS}/${nome}.png`, fullPage: true });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 900 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        await flags(false);
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
        let gravado = null;
        await page.route('**/updateOrganization', async (route) => {
            gravado = JSON.parse(route.request().postData()).data;
            await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: { success: true } }) });
        });
        await page.goto(`${SITE}/`);
        await page.waitForLoadState('load');
        await page.evaluate(async () => {
            const cfg = await import('/src/config/firebase.js');
            const fonte = await (await fetch('/src/config/firebase.js')).text();
            const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
            const { signInWithEmailAndPassword } = await import(url);
            await signInWithEmailAndPassword(cfg.auth, 'admin@teste.dev', 'segredo123');
        });

        // 1) Flag desligada: sem a aba.
        await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=jurimetria`);
        await page.getByRole('tab', { name: 'Importação' }).waitFor({ timeout: 60000 });
        assert.equal(await page.getByRole('tab', { name: 'Fechamento do mês' }).count(), 0, 'sem a flag, sem a aba');

        // 2) Flag ligada (a tela acompanha ao vivo): aba com os padrões.
        await flags(true);
        await page.getByRole('tab', { name: 'Fechamento do mês' }).click({ timeout: 30000 });
        assert.equal(await page.getByLabel('Usar o fechamento do mês').getAttribute('aria-checked'), 'false');
        assert.equal(await page.getByLabel('Campo de pesquisa rápida').inputValue(), 'txtNumProcessoPesquisaRapida');
        assert.equal(await page.getByLabel('Ata da sessão').inputValue(), 'ATAJURI, ATA');
        assert.equal(await page.getByLabel('Expressões da matéria F').inputValue().then((t) => t.split('\n')[0]), 'feminic[ií]dio');
        await page.waitForTimeout(300);
        await shot(page, `fechamento-config-${nome}`);

        // 3) Mudanças: liga, desliga a extensão, prefixo novo, expressão arriscada avisada, retenção.
        await page.getByLabel('Usar o fechamento do mês').click();
        await page.getByLabel('Permitir pela extensão do navegador').click();
        await page.getByLabel('Ata da sessão').fill('atajuri, ata, termo');
        await page.getByLabel('Ata da sessão').press('Enter');
        const t = page.getByLabel('Expressões da matéria T');
        await t.fill(`${await t.inputValue()}\n(a+)+$`);
        await page.getByText('Expressão inválida ou arriscada').waitFor();
        await page.getByLabel('Guardar os trechos-fonte por (dias)').fill('30');
        await page.getByLabel('Endereço do eproc (com login)').fill('http://outro.com/');
        await page.getByText('Use um endereço https de tribunal').waitFor();
        await page.getByLabel('Endereço do eproc (com login)').fill('https://eproc1g.tjrs.jus.br/eproc/');
        await shot(page, `fechamento-config-editado-${nome}`);
        await page.getByRole('button', { name: /Salvar configuração/ }).first().click();
        await page.getByText('Configuração da Jurimetria salva.').waitFor({ timeout: 15000 });
        const f = gravado?.data?.jurimetriaSettings?.fechamento;
        assert.ok(f, 'grava o fechamento');
        assert.equal(f.ativo, true);
        assert.deepEqual(f.modos, { pc: true, extensao: false });
        assert.deepEqual(f.regras.docAta, ['ATAJURI', 'ATA', 'TERMO']);
        assert.equal(f.retencaoDias, 30);
        assert.ok(f.regras.tipos.find((r) => r.sigla === 'T').padroes.includes('(a+)+$'), 'a tela manda; o servidor descarta');
        await page.close();
        console.log(`ok: configuração do fechamento (${nome})`);
    }
} finally {
    await browser.close();
}
process.exit(0);
