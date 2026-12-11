// Cartão "Fim do mês: resultados dos júris" (Jurimetria → Importação):
//   bash scripts/vite-emulador.sh &   (em outro terminal)
//   npx firebase emulators:exec --only auth,firestore --project demo-sigo "node scripts/e2e-fechamento-juris-tela.mjs"
// Confere: o cartão só aparece com a flag e o fechamento ligado; inicia a leitura do mês pelo modo
// escolhido; mostra o lido com certeza e trecho; o ajuste vai ao servidor; "Levar à prévia" entrega
// as linhas à importação normal com a política "atualizar". As funções são respondidas aqui (o
// backend tem e2e próprio: scripts/e2e-fechamento-juris.mjs). Capturas em E2E_SHOTS (padrão: /tmp).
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
await db.doc('platformConfig/featureFlags').set({ flags: { jurimetria_enabled: true, laboratorio_enabled: true, automacoes_tribunal_enabled: true } });
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', accepted_terms: true, terms_accepted_at: new Date().toISOString() });
await db.doc('organizations/org1').set({ name: 'CAOJÚRI', created_by: uid, stats: {}, jurimetriaSettings: { fechamento: { ativo: false } } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });

const campo = (valor, certeza, trecho, fonte) => ({ valor, certeza, trecho, fonte });
const ITEM_A = {
    id: 'a', numero_processo: '5000001-11.2025.8.21.0001', data_juri: '2026-12-15', situacao: 'lido', erro: '', ajustes: {}, tentativas: 1,
    proposta: { situacao: 'ok', avisos: [], campos: {
        realizacao: campo('realizado', 'certo', 'Sessão do Tribunal do Júri realizada', 'Evento 10'),
        resultado: campo('', 'conferir', 'CONDENO o réu às penas do art. 121, § 2º, II.', 'SENT1'),
        promotor: campo('Carlos da Silva', 'certo', 'compareceram: o Promotor de Justiça CARLOS DA SILVA', 'ATAJURI1'),
        horario: campo('18h45', 'provavel', 'Encerrada a sessão às 18h45.', 'ATAJURI1'),
        tipo: campo('FC', 'provavel', 'matou a vítima (art. 121 do CP)', 'DENUNCIA1'),
    } },
};
const ITEM_B = { id: 'b', numero_processo: '5000002-22.2025.8.21.0001', data_juri: '2026-12-16', situacao: 'na_fila', erro: '', ajustes: {}, tentativas: 0, proposta: null };
const LINHAS = [{ 'Número do processo': ITEM_A.numero_processo, 'Data do júri': '2026-12-15', 'Realização': 'realizado', 'Espécie': 'PROCEDÊNCIA', 'Promotor': 'Carlos da Silva', 'Horário de conclusão': '18h45', 'Matéria': 'FC' }];
const vazio = { novo: [], sem_mudanca: [], atualizacao: [], conflito: [], mais_recente: [], historico: [], invalido: [] };
const PREVIA = {
    success: true, mode: 'preview', total: 1, policy: 'update',
    counts: { novo: 0, sem_mudanca: 0, atualizacao: 0, conflito: 1, mais_recente: 0, historico: 0, invalido: 0 },
    samples: { ...vazio, conflito: [{ row: 2, numero_processo: ITEM_A.numero_processo, data_juri: '2026-12-15', realizacao: 'realizado', diffs: [] }] },
    corrections: [], correctionsTotal: 0, unmappedHeaders: [], avisos: [], avisosTotal: 0,
};

const shot = (page, nome) => page.screenshot({ path: `${SHOTS}/${nome}.png`, fullPage: true });
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 900 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        await db.doc('organizations/org1').set({ jurimetriaSettings: { fechamento: { ativo: false } } }, { merge: true });
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));
        const pedidos = [];
        const previas = [];
        let execucao = null;
        let itemA = structuredClone(ITEM_A);
        await page.route('**/jurisFechamento', async (route) => {
            const d = JSON.parse(route.request().postData()).data;
            pedidos.push(d);
            let r = {};
            if (d.action === 'listar') r = { execucoes: execucao ? [execucao] : [] };
            if (d.action === 'computadores') r = { computadores: [{ id: 'pc1', nome: 'Gabinete', versao: '1.8.0' }] };
            if (d.action === 'criar') {
                execucao = { id: 'x1', mes: d.mes, modo: d.modo, situacao: 'em_andamento', total: 2, criado_por_nome: 'Admin', trechos_apagados: false };
                r = { execucaoId: 'x1', total: 2, leitor: {} };
            }
            if (d.action === 'estado') r = { execucao, itens: [itemA, ITEM_B], ia_sugestao: true };
            if (d.action === 'sugerir') {
                itemA = { ...itemA, sugestoes: { resultado: { valor: 'PROCEDÊNCIA', motivo: 'O trecho diz "CONDENO".', modelo: 'm' } } };
                r = { sugestoes: itemA.sugestoes, campos: ['resultado'] };
            }
            if (d.action === 'ajustar') {
                itemA = { ...itemA, ajustes: { ...itemA.ajustes, [d.campo]: d.valor } };
                r = { ok: true };
            }
            if (d.action === 'previa') r = { linhas: LINHAS, fileName: 'Fechamento do mês 12/2026 (eproc)' };
            await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: r }) });
        });
        await page.route('**/importJurisFromExcel', async (route) => {
            previas.push(JSON.parse(route.request().postData()).data);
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

        // 1) Fechamento desligado no órgão: sem cartão.
        await page.goto(`${SITE}/Organization?id=org1&tab=jurimetria`);
        await page.getByRole('tab', { name: /Importação/ }).first().click({ timeout: 60000 });
        await page.getByText('1. Escolher o arquivo').waitFor();
        assert.equal(await page.getByText('Fim do mês: resultados dos júris').count(), 0);

        // 2) Ligado: cartão aparece (a tela acompanha o órgão ao vivo).
        await db.doc('organizations/org1').set({ jurimetriaSettings: { fechamento: { ativo: true, modos: { pc: true, extensao: true } } } }, { merge: true });
        await page.getByText('Fim do mês: resultados dos júris').waitFor({ timeout: 30000 });
        await page.getByLabel('Mês').fill('2026-12');
        await page.getByRole('combobox', { name: 'Computador' }).waitFor();
        await page.getByText('precisa da 1.9.2 ou mais nova').waitFor();
        await page.getByRole('button', { name: 'Iniciar leitura' }).click();
        await page.getByText('Aguardando o Conector de PC').waitFor();
        const criar = pedidos.find((p) => p.action === 'criar');
        assert.deepEqual({ inicio: criar.inicio, fim: criar.fim, modo: criar.modo, dispositivo: criar.dispositivo }, { inicio: '2026-12-01', fim: '2026-12-31', modo: 'pc', dispositivo: 'pc1' });
        await page.getByText('Carlos da Silva').first().waitFor();
        await page.getByText('a conferir').first().waitFor();
        await shot(page, `fechamento-cartao-${nome}`);

        // 3) Conferir: trecho e ajuste do resultado.
        await page.getByRole('button', { name: `Conferir ${ITEM_A.numero_processo}` }).click();
        await page.getByText('CONDENO o réu às penas').waitFor();
        // Sugestão por IA: aparece no campo; só vira ajuste quando a pessoa usa.
        await page.getByRole('button', { name: 'Sugerir com IA' }).click();
        await page.getByText('Sugestão da IA:').waitFor();
        assert.equal(pedidos.filter((p) => p.action === 'ajustar').length, 0);
        await shot(page, `fechamento-conferir-${nome}`);
        await page.getByRole('button', { name: 'Usar a sugestão da IA em Resultado' }).click();
        await page.getByRole('button', { name: 'Voltar ao lido' }).click();
        await page.getByRole('button', { name: 'Usar a sugestão da IA em Resultado' }).waitFor();
        const usar = pedidos.filter((p) => p.action === 'ajustar');
        assert.deepEqual(usar.map((p) => [p.campo, p.valor ?? null, !!p.limpar]), [['resultado', 'PROCEDÊNCIA', false], ['resultado', null, true]]);
        await page.getByRole('combobox', { name: 'Ajustar Resultado' }).click();
        await page.getByRole('option', { name: 'PROCEDÊNCIA', exact: true }).click();
        await page.getByRole('button', { name: 'Voltar ao lido' }).waitFor();
        const ajuste = pedidos.filter((p) => p.action === 'ajustar').at(-1);
        assert.deepEqual({ itemId: ajuste.itemId, campo: ajuste.campo, valor: ajuste.valor }, { itemId: 'a', campo: 'resultado', valor: 'PROCEDÊNCIA' });
        await page.getByRole('button', { name: 'Pronto' }).click();

        // 4) Levar à prévia: importação normal, política "atualizar", linhas exatas.
        await page.getByRole('button', { name: 'Levar à prévia da importação' }).click();
        await page.getByText('2. Conferir o que será importado').waitFor({ timeout: 30000 });
        assert.equal(previas.length, 1);
        assert.equal(previas[0].policy, 'update');
        assert.equal(previas[0].mode, 'preview');
        assert.deepEqual(JSON.parse(Buffer.from(previas[0].fileData, 'base64').toString('utf8')), LINHAS);
        await page.getByText('2. Conferir o que será importado').scrollIntoViewIfNeeded();
        await shot(page, `fechamento-previa-${nome}`);
        await page.close();
        console.log(`ok: cartão do fim do mês (${nome})`);
    }

    // 5) Modo extensão: a tela confere a extensão, inicia e conduz a leitura (reserva, pede, entrega).
    //    A "extensão" aqui é uma resposta à ponte por postMessage; a de verdade: scripts/e2e-extensao-eproc.mjs.
    {
        const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 });
        await page.addInitScript(() => {
            addEventListener('message', (ev) => {
                const m = ev.data;
                if (ev.source !== window || m?.sigoEproc !== 'pedido') return;
                const resposta = m.tipo === 'versao' ? { versao: '1.0.3' } : m.tipo === 'estado' ? { ok: true }
                    : { proposta: { situacao: 'ok', avisos: [], campos: { realizacao: { valor: 'realizado', certeza: 'certo', trecho: 'Sessão realizada', fonte: 'Evento 10' } } }, numero: m.dados.item.numero_processo };
                window.__pedidosExtensao = [...(window.__pedidosExtensao || []), m.tipo];
                postMessage({ sigoEproc: 'resposta', id: m.id, resposta }, location.origin);
            });
        });
        const pedidos = [];
        let execucao = null;
        let entregue = false;
        await page.route('**/jurisFechamento', async (route) => {
            const d = JSON.parse(route.request().postData()).data;
            pedidos.push(d);
            let r = {};
            if (d.action === 'listar') r = { execucoes: execucao ? [execucao] : [] };
            if (d.action === 'criar') {
                execucao = { id: 'x2', mes: d.mes, modo: d.modo, situacao: 'em_andamento', total: 1, criado_por: uid, criado_por_nome: 'Admin', trechos_apagados: false };
                r = { execucaoId: 'x2', total: 1, leitor: {} };
            }
            if (d.action === 'estado') r = { execucao, itens: [ITEM_B] };
            if (d.action === 'proximo') {
                r = { item: d.sondar || entregue ? null : { id: 'b', numero_processo: ITEM_B.numero_processo, data_juri: ITEM_B.data_juri },
                    leitor: { eprocUrl: 'https://eproc1g.tjrs.jus.br/eproc/', campoPesquisa: 'txtNumProcessoPesquisaRapida', intervaloSegundos: 3, seletores: {}, regras: {} } };
            }
            if (d.action === 'receber') { entregue = true; execucao = { ...execucao, situacao: 'concluida' }; r = { ok: true }; }
            await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: r }) });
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
        await page.goto(`${SITE}/Organization?id=org1&tab=jurimetria`);
        await page.getByRole('tab', { name: /Importação/ }).first().click({ timeout: 60000 });
        await page.getByText('Fim do mês: resultados dos júris').waitFor({ timeout: 30000 });
        await page.getByLabel('Mês').fill('2026-12');
        // Período escolhido à mão (não só o mês inteiro).
        await page.locator('#fech-inicio').fill('2026-12-05');
        await page.locator('#fech-fim').fill('2026-12-09');
        await page.getByRole('combobox', { name: 'Ler pelo' }).click();
        await page.getByRole('option', { name: 'Extensão do navegador' }).click();
        await page.getByText('encontrada neste navegador (versão 1.0.3)').waitFor();
        assert.equal(await page.getByRole('link', { name: 'Baixar a versão atual (.zip)' }).getAttribute('href'), '/laboratorio/sigo-eproc-extensao.zip');
        await shot(page, 'fechamento-extensao-antes');
        await page.getByRole('button', { name: 'Iniciar leitura' }).click();
        await page.waitForFunction(() => (window.__pedidosExtensao || []).includes('ler'), null, { timeout: 30000 });
        for (let i = 0; i < 40 && !pedidos.some((p) => p.action === 'receber'); i++) await page.waitForTimeout(250);
        const criar = pedidos.find((p) => p.action === 'criar');
        assert.equal(criar.modo, 'extensao');
        assert.deepEqual([criar.inicio, criar.fim], ['2026-12-05', '2026-12-09']);
        assert.equal(criar.dispositivo, undefined);
        const fluxo = pedidos.filter((p) => ['proximo', 'receber'].includes(p.action)).map((p) => p.action + (p.sondar ? ':sondar' : ''));
        assert.deepEqual(fluxo.slice(0, 3), ['proximo:sondar', 'proximo', 'receber']);
        const receber = pedidos.find((p) => p.action === 'receber');
        assert.equal(receber.itemId, 'b');
        assert.equal(receber.execucaoId, 'x2');
        assert.equal(receber.proposta.campos.realizacao.valor, 'realizado');
        await shot(page, 'fechamento-extensao-lendo');
        await page.close();
        console.log('ok: cartão conduz a leitura pela extensão');
    }

    // 6) Painel › Jurimetria › Fechamento do mês › Sugestão por IA (o link antigo do Laboratório leva para lá):
    //    modelo, reservas e campos; salvar manda o escolhido.
    for (const [nome, vp, esquema] of [['pc', { width: 1366, height: 900 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']]) {
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: 2 });
        const salvos = [];
        const MODELO = { provedor: 'openai', id: 'gpt-4o-mini', nome: 'GPT-4o mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] };
        await page.route('**/laboratorioConfig', async (route) => {
            const d = JSON.parse(route.request().postData()).data;
            let r = {};
            if (d.action === 'estado') {
                r = {
                    ia: { provedores: 1, modelos: 1, orcamento: true, plataforma_autorizou: false, assistente_pronto: false },
                    laboratorio: { ativo: true, acervo: { ativo: false }, assistente: { ativo: false }, agente_tela: { ativo: false } },
                    disponivel: true, motivo: null, situacao: 'piloto', pode_configurar: true, agente: null, nome_assistente: 'Assistente',
                    termo: { versao: 1, texto: 'Termo' }, aceite: { versao: 1, por: 'Admin', em: null },
                };
            }
            if (d.action === 'tribunal_ia') r = { config: { jurimetria_fechamento: { ativo: false, modelos: [], campos: ['realizacao', 'resultado', 'tipo', 'horario', 'promotor'] } }, modelos: [MODELO] };
            if (d.action === 'tribunal_ia_salvar') { salvos.push(d.tribunal_ia); r = { success: true, config: d.tribunal_ia }; }
            await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: r }) });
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
        await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=tribunal_jurimetria`);
        await page.getByText('Campos em que a IA pode sugerir').waitFor({ timeout: 60000 }).catch(async (e) => { await shot(page, 'lab-falha'); throw e; });
        assert.match(page.url(), /secao=jurimetria/);
        assert.match(page.url(), /aba=fechamento/);
        await page.getByRole('switch', { name: 'Sugestão por IA no fim do mês' }).click();
        await page.getByText('Escolha um modelo para ligar a sugestão.').waitFor();
        await page.locator('#trib-m0').click();
        await page.locator('[data-escolha-modelo="trib-m0"] tr[data-modelo="gpt-4o-mini"]').click();
        await page.getByRole('checkbox', { name: 'Promotor(a)' }).click();
        await shot(page, `jurimetria-fechamento-ia-${nome}`);
        await page.getByRole('button', { name: 'Salvar', exact: true }).click();
        for (let i = 0; i < 40 && !salvos.length; i++) await page.waitForTimeout(250);
        assert.deepEqual(salvos[0], { jurimetria_fechamento: { ativo: true, modelos: [{ provedor: 'openai', modelo: 'gpt-4o-mini' }], campos: ['realizacao', 'resultado', 'tipo', 'horario'] } });
        await page.close();
        console.log(`ok: Jurimetria › Fechamento do mês › Sugestão por IA (${nome})`);
    }
} finally {
    await browser.close();
}
process.exit(0);
