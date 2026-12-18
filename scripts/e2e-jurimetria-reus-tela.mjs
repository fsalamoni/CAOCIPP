// Telas da Jurimetria com vários réus e a última planilha prevalecendo:
//   bash scripts/vite-emulador.sh &   (em outro terminal)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-jurimetria-reus-tela.mjs"
// Confere: o painel avisa que há mais resultados que processos; a tabela mostra os resultados
// de cada réu; o cadastro tem "Réus no júri" e um resultado por réu; na prévia da importação,
// cada júri que diverge do gravado tem Substituir/Manter (um a um e em bloco) e o pedido de
// gravação leva `manter`. A importação é respondida aqui (o backend tem e2e próprio:
// scripts/e2e-ultima-planilha-reus.mjs). Capturas em E2E_SHOTS (padrão: /tmp).
import { createRequire } from 'module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true } });
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('organizations/org1').set({ name: 'CAOJÚRI', created_by: uid, stats: {} });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
const agora = new Date().toISOString();
const juri = (n, extra) => db.doc(`juris/org1-r${n}`).set({
    organization_id: 'org1', numero_processo: `500000${n}-11.2025.8.21.0001`, numero_processo_norm: `500000${n}11202582 10001`.replace(/\D/g, ''),
    data_juri: '2026-11-10', realizacao: 'realizado', comarca: 'Canoas (0008)', tipo: 'FC', created_by: uid, created_at: agora, ...extra,
});
await juri(1, { resultado: 'PROCEDÊNCIA' });
await juri(2, { resultado: '', reus: 2, resultados_reus: ['PROCEDÊNCIA', 'IMPROCEDÊNCIA'] });
await juri(3, { resultado: 'IMPROCEDÊNCIA' });

const vazio = { novo: [], sem_mudanca: [], atualizacao: [], conflito: [], mais_recente: [], mais_antiga: [], historico: [], outro_reu: [], invalido: [] };
const PREVIA = {
    success: true, mode: 'preview', total: 5, policy: 'preserve', decisaoPadrao: 'substituir',
    decisoesPlanilha: { manter: { conflito: [3] }, substituir: {} }, jurisComVariosReus: 1,
    counts: { ...Object.fromEntries(Object.keys(vazio).map((k) => [k, 0])), novo: 1, conflito: 2, mais_antiga: 1, outro_reu: 1 },
    samples: {
        ...vazio,
        novo: [{ row: 5, numero_processo: '5000009-11.2025.8.21.0001', data_juri: '2026-12-01', comarca: 'Canoas (0008)', realizacao: 'realizado', resultado: '', reus: '2', resultados_reus: 'PROCEDÊNCIA | IMPROCEDÊNCIA', reusLinhas: [6] }],
        conflito: [
            { row: 2, numero_processo: '5000001-11.2025.8.21.0001', diffs: [{ field: 'resultado', current: 'PROCEDÊNCIA', incoming: 'IMPROCEDÊNCIA' }], fills: [] },
            { row: 3, numero_processo: '5000003-11.2025.8.21.0001', diffs: [{ field: 'resultado', current: 'IMPROCEDÊNCIA', incoming: 'DESCLASSIFICAÇÃO' }], fills: [], decisaoPlanilha: 'manter' },
        ],
        mais_antiga: [{ row: 4, numero_processo: '5000002-11.2025.8.21.0001', diffs: [{ field: 'data_juri', current: '2026-11-10', incoming: '2026-05-10' }], fills: [] }],
        outro_reu: [{ row: 6, numero_processo: '5000009-11.2025.8.21.0001', data_juri: '2026-12-01', resultado: 'IMPROCEDÊNCIA', prevaleceu: 'linha 5' }],
    },
    corrections: [], correctionsTotal: 0, unmappedHeaders: [], avisos: [], avisosTotal: 0,
};
const csv = `${SHOTS}/reus-planilha.csv`;
fs.writeFileSync(csv, 'Processo;Data;Resultado\n5000001-11.2025.8.21.0001;10/11/2026;Improcedência\n');

const shot = (page, nome) => page.screenshot({ path: `${SHOTS}/${nome}.png` });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 });
    if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
    const pedidos = {};
    await page.route('**/importJurisFromExcel', async (route) => {
        const dados = JSON.parse(route.request().postData()).data;
        pedidos[dados.mode] = dados;
        const result = dados.mode === 'commit'
            ? { success: true, mode: 'commit', created: 1, updated: 2, enriched: 0, fatosRegistrados: 2 }
            : PREVIA;
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result }) });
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

    // 1) Painel: 3 júris, 4 resultados, com o aviso.
    await page.goto(`${SITE}/Organization?id=org1&tab=jurimetria`);
    const aviso = page.getByRole('note').filter({ hasText: 'Contagem por réu' }).first();
    await aviso.waitFor({ timeout: 60000 }).catch(async (e) => { await shot(page, 'reus-erro-painel'); throw e; });
    assert.match(await aviso.innerText(), /4 resultados de 3 júris/);
    await page.getByText('4 resultados (um por réu)').first().waitFor();
    await shot(page, 'reus-painel');

    // 2) Júris: o júri de dois réus mostra os dois resultados; filtro "Vários réus".
    await page.getByRole('tab', { name: /^Júris/ }).first().click();
    await page.getByText('2 réus, resultados diferentes').first().waitFor();
    await shot(page, 'reus-tabela');

    // 3) Cadastro: "Réus no júri" abre um resultado por réu.
    await page.getByRole('button', { name: 'Novo júri' }).click();
    await page.getByLabel('Réus no júri').fill('3');
    await page.getByText('do réu 3').waitFor();
    await shot(page, 'reus-cadastro');
    await page.keyboard.press('Escape');

    // 4) Importação: Substituir/Manter um a um e em bloco; a coluna da planilha já vem aplicada.
    await page.getByRole('tab', { name: /Importação/ }).first().click();
    await page.locator('#juri-import-file').setInputFiles(csv);
    await page.getByText('Conferir o que será importado').waitFor({ timeout: 30000 });
    await page.getByText('júri(s) do arquivo têm').waitFor();
    await page.getByRole('tab', { name: /Conflitos/ }).click();
    const decisao = (linha) => page.getByRole('group', { name: `Decisão para a linha ${linha}` });
    assert.equal(await decisao(3).getByRole('button', { name: 'Manter' }).getAttribute('aria-pressed'), 'true', 'planilha pediu manter');
    assert.equal(await decisao(2).getByRole('button', { name: 'Substituir' }).getAttribute('aria-pressed'), 'true', 'padrão: substituir');
    await decisao(2).getByRole('button', { name: 'Manter' }).click();
    await page.getByText('Conferir o que será importado').scrollIntoViewIfNeeded();
    await shot(page, 'reus-importacao-conflitos');
    await page.getByRole('tab', { name: /Data mais antiga/ }).click();
    await decisao(4).waitFor();
    await shot(page, 'reus-importacao-mais-antiga');
    await page.getByRole('tab', { name: /Outros réus/ }).click();
    await page.getByText('junto com a linha 5').waitFor();
    await page.getByRole('button', { name: /^Importar \d+ registro/ }).click();
    await page.getByText('Importação concluída', { exact: true }).waitFor();
    assert.deepEqual(pedidos.commit.manter.conflito, { todas: false, linhas: [3, 2] });
    assert.deepEqual(pedidos.commit.manter.mais_antiga, { todas: false, linhas: [] });
    assert.equal(pedidos.commit.policy ?? null, null, 'a política antiga não vai mais');
    console.log('ok: painel, tabela, cadastro e importação com vários réus e substituir/manter');
    await page.close();
} finally {
    await browser.close();
}
process.exit(0);
