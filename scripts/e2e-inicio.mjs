// E2E dos painéis de início (05/12/2026): Meu Início, Início do órgão e Visão geral da plataforma.
//   npm --prefix functions-v2 run build:local
//   VITE_USE_EMULATORS=true npx vite --port 5173 &   (o site, apontando para os emuladores)
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-inicio.mjs"
// Confere, com dados semeados: o assessor vê só o que é dele (Consultas, Expedientes,
// Parcerias com aviso perto e a caixa do Processo Eletrônico), na ordem certa; quem decide
// vê as Consultas em revisão do órgão; a secretaria vê as que faltam distribuir; o
// super-admin vê o que pede atenção. Capturas (PC primeiro) em E2E_SHOTS.
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = raiz('playwright');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const cfg = (action, extra) => httpsCallable(fns, 'secretariaConfig')({ organizationId: 'org1', action, ...extra }).then((r) => r.data);

const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dia = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const agora = admin.firestore.Timestamp.now();

// Pessoas
const NOMES = { admin: 'Ana Administradora', assessor: 'Carlos Assessor', decisor: 'Dora Promotora', secretaria: 'Sara Secretária' };
const uid = {};
for (const [k, nome] of Object.entries(NOMES)) {
    const { user } = await createUserWithEmailAndPassword(auth, `${k}@teste.dev`, 'segredo123');
    uid[k] = user.uid;
    await db.doc(`users/${user.uid}`).set({ email: `${k}@teste.dev`, full_name: nome, platform_name: nome, accepted_terms: true, terms_accepted_at: new Date().toISOString(), created_at: agora, last_login: agora });
}
await db.doc(`platformAdmins/${uid.admin}`).set({ active: true, email: 'admin@teste.dev' });
await db.doc('platformConfig/featureFlags').set({ flags: { parcerias_enabled: true, deadline_calendar: true, custom_dashboard: true, assessor_goals: true } });

// Órgãos: org1 com PE e meta; org2 antigo (sem moduleConfig) só do assessor.
await db.doc('organizations/org1').set({
    name: 'Promotoria de Justiça Especializada', created_by: uid.admin, invite_code: 'TESTE1', created_at: agora,
    secretariaConfig: { enabled: true }, goalsConfig: { enabled: true, withinDays: 10, targetPercent: 80 },
    stats: { active_processes: 7, processes_count: 40, members_count: 4 },
});
await db.doc('organizations/org2').set({ name: 'Centro de Apoio Operacional', created_by: uid.admin, invite_code: 'TESTE2', created_at: agora, stats: { active_processes: 2, processes_count: 9 } });
const vinculo = (k, org, role, extra = {}) => db.doc(`userOrganizations/${uid[k]}_${org}`).set({
    id: `${uid[k]}_${org}`, user_id: uid[k], organization_id: org, role, active: true, user_name: NOMES[k], user_email: `${k}@teste.dev`, joined_at: new Date().toISOString(), ...extra,
});
await vinculo('admin', 'org1', 'creator');
await vinculo('assessor', 'org1', 'member', { function: 'assessoria' });
await vinculo('decisor', 'org1', 'member', { function: 'decisória' });
await vinculo('secretaria', 'org1', 'member', { function: 'secretaria' });
await vinculo('assessor', 'org2', 'member', { function: 'assessoria' });

// Consultas, Expedientes e Parcerias
let n = 0;
const consulta = (org, dados) => db.collection('processes').add({ organization_id: org, process_number: `00${++n}/2026`, consulente: `Prefeitura de Município ${n}`, entry_date: dia(-3), updated_at: agora, created_at: agora, ...dados });
await consulta('org1', { status: 'Em elaboração', responsible_user_id: uid.assessor, urgency_request: 'Sim' });
await consulta('org1', { status: 'Pendente', responsible_user_id: uid.assessor, entry_date: dia(-40) });
await consulta('org1', { status: 'Em revisão', responsible_user_id: uid.assessor });
await consulta('org1', { status: 'Na pasta', responsible_user_id: uid.assessor });
await consulta('org1', { status: 'Pendente' });
await consulta('org1', { status: 'Em revisão', responsible_user_id: uid.secretaria });
await consulta('org2', { status: 'Em elaboração', responsible_user_id: uid.assessor });
await db.collection('expedientes').add({ organization_id: 'org1', expediente_number: 'EXP-77/2026', object: 'Pedido de informações à Câmara', status: 'Pendente', responsible_user_id: uid.assessor, entry_date: dia(-2), updated_at: agora });
await db.collection('parcerias').add({ organization_id: 'org1', pgea: '00.000.123/2026', partnership_type: 'Convênio', subject: 'Cooperação técnica com o Município', renewal_notice_date: dia(5), end_date: dia(90), responsible_user_id: uid.assessor, updated_at: agora });
await db.collection('parcerias').add({ organization_id: 'org1', pgea: '00.000.124/2026', partnership_type: 'Termo de Fomento', subject: 'Projeto social', end_date: dia(400), responsible_user_id: uid.assessor, updated_at: agora });

// Processo Eletrônico: a Assessoria (com o assessor lotado) e processos na caixa dela.
await signInWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const un = await cfg('salvarUnidade', { unidade: { nome: 'Assessoria Jurídica', sigla: 'AJ', tipo: 'assessoria', lotacoes: [{ uid: uid.assessor, atribuicao: 'Assessor', gestor: true }] } });
const pe = (id, dados) => db.doc(`secProcessos/${id}`).set({
    organization_id: 'org1', numero: id.toUpperCase(), assunto: 'Apuração de irregularidade em contrato', status: 'em_tramitacao', unidade_atual: un.id,
    fase_atual: 'f1', fases: [{ id: 'f1', nome: 'Instrução' }], sigilo: 'normal', updated_at: agora, recebido_em: `${dia(-5)}T10:00:00Z`, ...dados,
});
await pe('pe-001', { responsavel_uid: uid.assessor, proximo_vencimento: dia(-1), prazos: [{ status: 'aberto', vence_em: dia(-1), descricao: 'Resposta do ofício' }] });
await pe('pe-002', { responsavel_uid: uid.decisor, assinaturas_pendentes: [{ docId: 'd1', uid: uid.assessor, titulo: 'Parecer' }] });
await pe('pe-003', { responsavel_uid: uid.assessor, proximo_vencimento: dia(3), prazos: [{ status: 'aberto', vence_em: dia(3), descricao: 'Manifestação' }] });
await pe('pe-004', {});
await pe('pe-005', { responsavel_uid: uid.decisor });
await db.collection('platformOcorrencias').add({ titulo: 'A rotina "Prazos de aviso das parcerias" falhou', gravidade: 'alta', status: 'aberta', categoria: 'rotinas', ultima_em: agora, primeira_em: agora, contagem: 1 });
console.log('ok: dados semeados');

async function entrar(page, email) {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const cfgw = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const url = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(url);
        await entra(cfgw.auth, em, 'segredo123');
    }, email);
}
const fila = (page) => page.locator('#fila-titulo').locator('xpath=ancestor::section[1]').locator('li a');

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const telas = [['pc', { width: 1366, height: 768 }, 'light'], ['largo', { width: 1920, height: 1080 }, 'light'], ['celular', { width: 390, height: 844 }, 'dark']];
    for (const [nome, vp, esquema] of telas) {
        const page = await browser.newPage({ viewport: vp, colorScheme: esquema, deviceScaleFactor: nome === 'celular' ? 2 : 1 });
        if (process.env.E2E_DEBUG) page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 300)));

        // 1) Assessor: Meu Início com dois órgãos.
        await entrar(page, 'assessor@teste.dev');
        await page.goto(`${SITE}/Dashboard`);
        await page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ }).waitFor({ timeout: 60000 }).catch(async (e) => { await page.screenshot({ path: `${SHOTS}/inicio-erro-${nome}.png`, fullPage: true }); throw e; });
        await page.getByText('PE-001').first().waitFor({ timeout: 60000 }).catch(async (e) => { await page.screenshot({ path: `${SHOTS}/inicio-erro-${nome}.png`, fullPage: true }); throw e; });
        await page.getByText('EXP-77/2026').first().waitFor();
        await page.waitForTimeout(800);
        if (nome === 'pc') {
            const textos = await fila(page).allInnerTexts();
            const ordem = ['PE-001', '001/2026', 'PE-002', 'PE-003'].map((x) => textos.findIndex((t) => t.startsWith(x)));
            assert.ok(ordem.every((i) => i >= 0), `itens na fila: ${textos.join(' | ')}`);
            assert.deepEqual([...ordem].sort((a, b) => a - b), ordem, 'vencido, urgente, assinatura, prazo próximo');
            assert.ok(!textos.some((t) => t.startsWith('004/2026')), 'Consulta arquivada fica fora');
            assert.ok(!textos.some((t) => t.startsWith('PE-005')), 'processo com outro responsável fica fora');
            assert.ok(textos.some((t) => t.startsWith('00.000.123/2026')), 'Parceria com aviso em 5 dias entra');
            assert.ok(!textos.some((t) => t.startsWith('00.000.124/2026')), 'Parceria sem data perto fica fora');
            assert.ok(textos.some((t) => t.startsWith('007/2026')), 'Consulta do outro órgão entra');
            assert.ok(!textos.some((t) => t.startsWith('005/2026') || t.startsWith('006/2026')), 'assessor não vê as do órgão para revisar ou distribuir');
            console.log('ok 1: fila do assessor na ordem certa e só com o que é dele');
        }
        await page.screenshot({ path: `${SHOTS}/meu-inicio-${nome}.png`, fullPage: nome !== 'largo' });
        if (nome === 'pc') {
            await page.getByRole('button', { name: /Prazos vencidos/ }).click();
            await page.waitForTimeout(300);
            assert.deepEqual((await fila(page).allInnerTexts()).map((t) => t.split(' ')[0]), ['PE-001']);
            console.log('ok 2: o número do topo filtra a fila');
        }

        // 2) Início do órgão do assessor.
        await page.goto(`${SITE}/Organization?id=org1&tab=info`);
        await page.getByText('Sua fila de trabalho').first().waitFor({ timeout: 60000 });
        // Quem não administra não vê o quadro de módulos (o menu e os Atalhos já levam a eles).
        if (await page.getByRole('heading', { name: 'O que este órgão tem' }).count()) throw new Error('quadro de módulos apareceu para quem não administra');
        await page.getByText('PE-001').first().waitFor({ timeout: 60000 });
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${SHOTS}/inicio-orgao-${nome}.png`, fullPage: nome !== 'largo' });

        if (nome === 'pc') {
            // 3) Quem decide vê as Consultas em revisão do órgão; a secretaria, as que faltam distribuir.
            await entrar(page, 'decisor@teste.dev');
            await page.goto(`${SITE}/Dashboard`);
            await page.getByText('Aguarda sua revisão').first().waitFor({ timeout: 60000 });
            let textos = await fila(page).allInnerTexts();
            assert.ok(textos.some((t) => t.startsWith('003/2026')) && textos.some((t) => t.startsWith('006/2026')), 'em revisão do órgão');
            await page.screenshot({ path: `${SHOTS}/meu-inicio-decisor-pc.png` });
            await entrar(page, 'secretaria@teste.dev');
            await page.goto(`${SITE}/Dashboard`);
            await page.getByText('Para distribuir').first().waitFor({ timeout: 60000 });
            textos = await fila(page).allInnerTexts();
            assert.ok(textos.some((t) => t.startsWith('005/2026')), 'sem responsável, para distribuir');
            assert.ok(!textos.some((t) => t.startsWith('002/2026')), 'pendente com responsável não é para distribuir');
            console.log('ok 3: decisor e secretaria veem o que é do papel deles');

            // 4) Super-admin: visão geral da plataforma.
            await entrar(page, 'admin@teste.dev');
            await page.goto(`${SITE}/Admin`);
            await page.getByRole('heading', { name: 'Precisa de atenção' }).waitFor({ timeout: 60000 });
            await page.getByText('Módulos ligados nos órgãos').waitFor();
            await page.waitForTimeout(500);
            await page.screenshot({ path: `${SHOTS}/plataforma-visao-geral-pc.png`, fullPage: true });
            console.log('ok 4: visão geral da plataforma com o que pede atenção');
        }
        console.log(`ok: capturas ${nome}`);
        await page.close();
    }
} finally {
    await browser.close();
}
process.exit(0);
