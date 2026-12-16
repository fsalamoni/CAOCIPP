// Telas da busca de novos júris no eproc:
//   bash scripts/vite-emulador.sh &   (em outro terminal)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-eproc-juris-tela.mjs"
// Confere: a configuração mostra a busca (902 e 908, "sessão", Pendente); na aba Importação, o
// botão "Buscar no eproc" chama a função com as datas, mostra o resumo e entrega as linhas à
// prévia da importação (o pedido de prévia leva exatamente as linhas trazidas). As duas funções
// são respondidas aqui (o backend tem e2e próprio: scripts/e2e-eproc-juris.mjs).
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
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true } });
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('organizations/org1').set({ name: 'CAOJÚRI', created_by: uid, stats: {} });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });

const LINHAS = [
    { 'Número do processo': '5000001-11.2025.8.21.0001', 'Data do júri': '2026-12-15', 'Horário de início': '09:00', Comarca: 'Porto Alegre', 'Realização': 'pendente' },
    { 'Número do processo': '5000002-22.2025.8.21.0148', 'Data do júri': '2026-12-16', 'Horário de início': '13:30', Comarca: 'Ronda Alta', 'Realização': 'pendente' },
];
const BUSCA = {
    origem: 'eproc', termo: 'sessão', linhas: LINHAS,
    fileName: 'Pauta do eproc 01/12/2026 a 06/01/2027 (902, 908)',
    resumo: [
        { codigo: '902', rotulo: 'Júri', registros: 537, sessoes: 127 },
        { codigo: '908', rotulo: 'Júri - Feminicídio', registros: 41, sessoes: 1 },
    ],
};
const vazio = { novo: [], sem_mudanca: [], atualizacao: [], conflito: [], mais_recente: [], historico: [], invalido: [] };
const PREVIA = {
    success: true, mode: 'preview', total: 2, policy: 'preserve',
    counts: { novo: 2, sem_mudanca: 0, atualizacao: 0, conflito: 0, mais_recente: 0, historico: 0, invalido: 0 },
    samples: {
        ...vazio,
        novo: [
            { row: 2, numero_processo: LINHAS[0]['Número do processo'], data_juri: '2026-12-15', comarca: 'Porto Alegre (0001)', realizacao: 'pendente' },
            { row: 3, numero_processo: LINHAS[1]['Número do processo'], data_juri: '2026-12-16', comarca: 'Ronda Alta', realizacao: 'pendente' },
        ],
    },
    corrections: [{ row: 2, field: 'Comarca', from: 'Porto Alegre', to: 'Porto Alegre (0001)' }],
    correctionsTotal: 1, unmappedHeaders: [],
    avisos: [{ row: 3, field: 'Comarca', value: 'Ronda Alta', motivo: 'fora da lista do órgão; entra como veio' }],
    avisosTotal: 1,
};

const shot = (page, nome) => page.screenshot({ path: `${SHOTS}/${nome}.png` });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 900 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
        const pedidos = { busca: [], previa: [] };
        await page.route('**/buscarJurisEproc', async (route) => {
            pedidos.busca.push(JSON.parse(route.request().postData()).data);
            await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: BUSCA }) });
        });
        await page.route('**/importJurisFromExcel', async (route) => {
            const dados = JSON.parse(route.request().postData()).data;
            if (dados.mode === 'commit') {
                pedidos.commit = dados;
                const fim = { success: true, mode: 'commit', created: 1, updated: 0, enriched: 0, fatosRegistrados: 0 };
                await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: fim }) });
                return;
            }
            pedidos.previa.push(dados);
            await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: PREVIA }) });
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

        // 1) Configuração: aba Importação mostra a busca no eproc com o padrão.
        await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=jurimetria`);
        await page.getByRole('tab', { name: 'Importação' }).click({ timeout: 60000 })
            .catch(async (e) => { await shot(page, `eproc-erro-config-${nome}`); throw e; });
        const cartao = page.getByText('Busca de novos júris no eproc');
        await cartao.scrollIntoViewIfNeeded();
        assert.equal(await page.getByLabel('Nome da competência 902').inputValue(), 'Júri');
        assert.equal(await page.getByLabel('Nome da competência 908').inputValue(), 'Júri - Feminicídio');
        assert.equal(await page.getByLabel('Palavra procurada no evento').inputValue(), 'sessão');
        await page.waitForTimeout(300);
        await shot(page, `eproc-config-${nome}`);

        // 2) Jurimetria → Importação → Buscar no eproc.
        await page.goto(`${SITE}/Organization?id=org1&tab=jurimetria`);
        await page.getByRole('tab', { name: /Importação/ }).first().click({ timeout: 60000 })
            .catch(async (e) => { await shot(page, `eproc-erro-importacao-${nome}`); throw e; });
        await page.getByLabel('Data de início').fill('2026-12-01');
        await page.getByLabel('Data de fim').fill('2027-01-06');
        await shot(page, `eproc-busca-${nome}`);
        await page.getByRole('button', { name: 'Buscar no eproc' }).click();
        await page.getByText('Conferir o que será importado').waitFor({ timeout: 30000 });
        // Ordem da aba: arquivo, busca no eproc e, logo abaixo da busca, os júris que ela trouxe.
        const y = async (t) => (await page.getByText(t, { exact: true }).first().boundingBox()).y;
        const [yArquivo, yBusca, yConferir] = [await y('Escolher o arquivo'), await y('Buscar novos júris no eproc'), await y('Conferir o que será importado')];
        assert.ok(yArquivo < yBusca && yBusca < yConferir, `ordem: arquivo ${yArquivo}, busca ${yBusca}, conferência ${yConferir}`);
        assert.equal(pedidos.busca.length, 1);
        const { organizationId, dataInicio, dataFim, html } = pedidos.busca[0];
        assert.deepEqual({ organizationId, dataInicio, dataFim, html: html ?? null }, { organizationId: 'org1', dataInicio: '2026-12-01', dataFim: '2027-01-06', html: null });
        assert.equal(pedidos.previa.length, 1);
        assert.equal(pedidos.previa[0].mode, 'preview');
        assert.equal(pedidos.previa[0].fileName, BUSCA.fileName);
        assert.deepEqual(JSON.parse(Buffer.from(pedidos.previa[0].fileData, 'base64').toString('utf8')), LINHAS);
        await page.getByText('127 com “sessão” no evento').waitFor();
        await page.waitForTimeout(300);
        await shot(page, `eproc-resultado-${nome}`);
        await page.getByText('Conferir o que será importado').scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        await shot(page, `eproc-previa-${nome}`);

        // 2a) Aba Avisos: o valor que não foi ajustado, como veio, com o motivo.
        await page.getByRole('tab', { name: /Avisos/ }).click();
        await page.getByRole('cell', { name: 'fora da lista do órgão; entra como veio' }).waitFor();
        await shot(page, `importacao-avisos-${nome}`);
        await page.getByRole('tab', { name: /Novos/ }).click();

        // 2b) Da busca no eproc nada vem marcado; só entra o que a pessoa marcar.
        const importar = (n) => page.getByRole('button', { name: `Importar ${n} registro(s)` });
        assert.equal(await importar(0).isDisabled(), true, 'nada marcado, nada a importar');
        await page.getByRole('button', { name: 'Marcar tudo', exact: true }).last().click();
        await importar(2).waitFor();
        await page.getByRole('button', { name: 'Desmarcar todas desta aba' }).click();
        await importar(0).waitFor();
        await page.getByLabel(`Importar a linha 3 (${LINHAS[1]['Número do processo']})`).click();
        await importar(1).waitFor();
        await importar(1).scrollIntoViewIfNeeded();
        await shot(page, `eproc-selecao-${nome}`);
        await importar(1).click();
        await page.getByText('Importação concluída', { exact: true }).waitFor();
        assert.deepEqual(pedidos.commit.selecao.novo, { todas: false, linhas: [3] });
        assert.deepEqual(pedidos.commit.selecao.mais_recente, { todas: true, linhas: [] }); // "Marcar tudo" ficou valendo nas outras abas

        // 3) Intervalo acima de 365 dias é barrado antes de chamar o servidor.
        await page.getByLabel('Data de fim').fill('2028-01-06');
        await page.getByRole('button', { name: 'Buscar no eproc' }).click();
        await page.getByText('O eproc aceita no máximo 365 dias por consulta.').waitFor();
        assert.equal(pedidos.busca.length, 1);
        console.log(`ok: telas da busca no eproc ${nome}`);
        await page.close();
    }
} finally {
    await browser.close();
}
process.exit(0);
