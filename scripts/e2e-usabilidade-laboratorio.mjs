// Passeio de usabilidade do Laboratório (etapa 16, docs/LABORATORIO.md): várias contas e papéis, todas as telas,
// no PC (1440 e 1366, claro e escuro) e no celular (390). Em cada tela confere: rolagem lateral, botões sem nome
// e erros no console; tira foto. Falha se achar algum problema e lista todos.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-usabilidade-laboratorio.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
import { createRequire } from 'module';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ac = (action, extra) => chamar('laboratorioAcervo')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const b64 = (s) => Buffer.from(s).toString('base64');

// Cenário: órgão com o Laboratório configurado, acervo, uma conversa respondida com fonte e papéis variados.
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const pessoa = async (email, nome, extra) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123' });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', active: true, user_name: nome, joined_at: new Date().toISOString(), ...extra });
    return u.uid;
};
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
await db.doc(`users/${user.uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Promotoria de Justiça de Teste', created_by: user.uid });
await db.doc(`userOrganizations/${user.uid}_org1`).set({ id: `${user.uid}_org1`, user_id: user.uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${user.uid}`).set({ active: true });
await pessoa('le@teste.dev', 'Só Lê', { role: 'member', permissions: {} });
await pessoa('usa@teste.dev', 'Usa o Assistente', { role: 'member', permissions: { laboratorio_usar: true, acervo_enviar: true } });
await pessoa('cura@teste.dev', 'Cura o Acervo', { role: 'member', permissions: { acervo_curar: true, laboratorio_scripts: true } });
// Configura só a IA do órgão (Painel › Inteligência artificial), sem "Configurar o Laboratório".
await pessoa('confia@teste.dev', 'Configura a IA', { role: 'member', permissions: { configure_ia: true } });
// Só o assistente e só o acervo (docs/LABORATORIO.md 6.87): cada um vê só a sua seção.
await pessoa('confassist@teste.dev', 'Configura o Assistente', { role: 'member', permissions: { configure_assistente: true } });
await pessoa('confacervo@teste.dev', 'Configura o Acervo', { role: 'member', permissions: { configure_acervo: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true, agente_tela: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [
    { id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto', 'imagem'], nivel: 'rapido' },
    { id: 'text-embedding-3-small', nome: 'Embedding', entrada: 0.02, capacidades: ['embedding'] },
] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
await ac('vetores_salvar', { modelo: { provedor: 'openai', modelo: 'text-embedding-3-small' }, peso_palavras: 1, peso_sentido: 1 });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia', descricao: 'Assistente da Promotoria.', saudacao: 'Olá! Eu pesquiso o acervo do órgão.', sugestoes: ['Resuma o parecer sobre transporte escolar'], tom: 'formal' }, modelos: { orquestrador: [M], redator: [M], pesquisador: [M], critico: [M] }, nota_minima: 7 } });
for (const [nome, texto] of [
    ['parecer-transporte-escolar.txt', `Parecer sobre o transporte escolar do município. ${'O município deve garantir o transporte dos alunos da zona rural. '.repeat(60)}\n\nConclusão: recomenda nova licitação.`],
    ['nota-tecnica-merenda.txt', `Nota técnica sobre a merenda escolar. ${'A merenda deve seguir o cardápio do nutricionista. '.repeat(40)}`],
]) await ac('enviar', { base64: b64(texto), mime: 'text/plain', nome_arquivo: nome });
await ac('processar_fila');
const r = await cv('enviar', { pergunta: 'O que diz o parecer sobre o transporte escolar do município?', esforco: 'rapido' });
await cv('rodar', { conversa: r.conversa, turno: r.turno });
await cv('renomear', { conversa: r.conversa, titulo: 'Transporte escolar: parecer' });

// Passeio.
const TELAS = {
    admin: [
        // Assistente e Acervo com páginas próprias no menu (docs/LABORATORIO.md 6.88).
        ['lab-assistente', '/Organization?id=org1&tab=assistente', null],
        ['lab-automacao', '/Organization?id=org1&tab=assistente', 'Automações'],
        ['lab-acervo', '/Organization?id=org1&tab=acervo', null],
        // Configuração em grupos (docs/LABORATORIO.md 6.66): cada aba abre pelo endereço.
        // A IA do órgão saiu para Painel › Inteligência artificial (docs/IA_DO_ORGAO.md), com os mesmos ids de aba.
        ...['provedores', 'modelos', 'orcamento', 'uso'].map((aba) => [`config-ia-${aba}`, `/Organization?id=org1&tab=admin&secao=ia&aba=${aba}`, null]),
        // Assistente, Acervo, Qualidade e governança e Automações do assistente: seções do Painel (6.84).
        ...[['assistente', ['assistente', 'perso', 'memoria', 'agente', 'acoes', 'conectores']], ['acervo', ['acervo', 'acervo_ia', 'fontes', 'pastas']],
            ['qualidade_ia', ['avaliacao', 'qualidade', 'governanca']], ['automacoes_assistente', ['automacao']]]
            .flatMap(([secao, abas]) => abas.map((aba) => [`config-${aba}`, `/Organization?id=org1&tab=admin&secao=${secao}&aba=${aba}`, null])),
        ['config-guia', '/Organization?id=org1&tab=admin&secao=assistente', { botao: 'Guia do Laboratório' }],
        // Configurações que saíram do Laboratório (docs/COMPUTADORES.md, docs/IA_DO_ORGAO.md).
        ['painel-computadores', '/Organization?id=org1&tab=admin&secao=computadores', null],
        ['perfil-computadores', '/Profile?orgao=org1#meus-computadores', null],
        ['plataforma', '/Admin?secao=laboratorio', null],
    ],
    confia: ['provedores', 'modelos', 'orcamento', 'uso'].map((aba) => [`config-ia-${aba}`, `/Organization?id=org1&tab=admin&secao=ia&aba=${aba}`, null]),
    confassist: [['painel', '/Organization?id=org1&tab=admin', null], ['config-assistente', '/Organization?id=org1&tab=admin&secao=assistente', null], ['config-avaliacao', '/Organization?id=org1&tab=admin&secao=qualidade_ia&aba=avaliacao', null], ['config-automacao', '/Organization?id=org1&tab=admin&secao=automacoes_assistente', null]],
    confacervo: [['painel', '/Organization?id=org1&tab=admin', null], ['config-acervo', '/Organization?id=org1&tab=admin&secao=acervo', null], ['config-pastas', '/Organization?id=org1&tab=admin&secao=acervo&aba=pastas', null]],
    usa: [['perfil-computadores', '/Profile?orgao=org1#meus-computadores', null], ['lab-assistente', '/Organization?id=org1&tab=assistente', null], ['lab-acervo', '/Organization?id=org1&tab=acervo', null]],
    cura: [['lab-acervo', '/Organization?id=org1&tab=acervo', null], ['lab-automacao', '/Organization?id=org1&tab=assistente', 'Automações']],
    le: [['lab', '/Organization?id=org1&tab=acervo', null], ['guia', '/Organization?id=org1&tab=acervo', { botao: 'Guia do Laboratório' }]],
};
const VISTAS = [
    { nome: 'pc', viewport: { width: 1440, height: 900 }, escuro: false },
    { nome: 'pc-escuro', viewport: { width: 1366, height: 768 }, escuro: true },
    { nome: 'celular', viewport: { width: 390, height: 844 }, escuro: false },
];
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const problemas = [];
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    // CONTAS=admin,usa e VISTAS=celular limitam o passeio (para repetir só o que mudou).
    const so = (env, x) => !process.env[env] || process.env[env].split(',').includes(x);
    for (const [conta, telas] of Object.entries(TELAS).filter(([c]) => so('CONTAS', c))) {
        for (const v of VISTAS.filter((x) => so('VISTAS', x.nome))) {
            const ctx = await browser.newContext({ viewport: v.viewport, colorScheme: v.escuro ? 'dark' : 'light', deviceScaleFactor: 1 });
            const page = await ctx.newPage();
            if (v.escuro) await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
            const erros = [];
            page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Download the React DevTools|net::ERR|Failed to load resource/.test(m.text())) erros.push(m.text().slice(0, 200)); });
            page.on('pageerror', (e) => erros.push(String(e.message).slice(0, 200)));
            await page.goto(`${SITE}/`);
            await page.waitForLoadState('load');
            await page.evaluate(async (em) => {
                const c = await import('/src/config/firebase.js');
                const fonte = await (await fetch('/src/config/firebase.js')).text();
                const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
                const { signInWithEmailAndPassword: entra } = await import(u);
                await entra(c.auth, em, 'segredo123');
            }, `${conta}@teste.dev`);
            let url = '';
            for (const [nome, destino, aba] of telas) {
                if (destino !== url) { await page.goto(`${SITE}${destino}`); url = destino; await page.waitForTimeout(1500); }
                if (aba?.botao) {
                    await page.getByRole('button', { name: aba.botao }).first().click();
                    await page.getByRole('dialog').waitFor();
                } else if (aba) {
                    const tab = page.getByRole('tab', { name: aba, exact: true }).last();
                    await tab.waitFor({ timeout: 20_000 });
                    await tab.click();
                }
                await page.waitForTimeout(1800);
                // Só "Configurar a inteligência artificial": vê a seção inteira, sem precisar do Laboratório.
                if (conta === 'confia') await page.getByRole('tab', { name: 'Provedores e chaves', exact: true }).waitFor({ timeout: 20_000 });
                // Quem configura só o assistente ou só o acervo vê a sua seção, e o Painel só lista o que pode abrir.
                if (nome === 'painel' && v.nome !== 'celular') {
                    const nav = page.getByRole('navigation', { name: 'Seções do Painel Administrativo' });
                    const ve = async (t) => (await nav.getByRole('button', { name: t, exact: true }).count()) > 0;
                    await nav.getByRole('button', { name: conta === 'confassist' ? 'Assistente' : 'Acervo', exact: true }).waitFor({ timeout: 20_000 });
                    assert.equal(await ve(conta === 'confassist' ? 'Acervo' : 'Assistente'), false, `${conta} não vê a seção do outro`);
                    assert.equal(await ve('Inteligência artificial'), false, `${conta} não vê a IA`);
                }
                // Quem só conversa e não tem ação nem script não vê a aba Automações; quem só lê não vê o Assistente no menu.
                if (conta === 'usa' && nome === 'lab-assistente') {
                    await page.locator('#assistente-pergunta').waitFor({ timeout: 20_000 });
                    assert.equal(await page.getByRole('tab', { name: 'Automações' }).count(), 0, 'usa sem Automações');
                }
                if (conta === 'le' && nome === 'lab' && v.nome !== 'celular') assert.equal(await page.locator('a[href*="tab=assistente"]').count(), 0, 'le sem Assistente no menu');
                if (conta === 'confassist' && nome === 'config-assistente') await page.getByRole('tab', { name: 'Respostas e modelos', exact: true }).waitFor({ timeout: 20_000 });
                if (conta === 'confacervo' && nome === 'config-pastas') await page.getByRole('tab', { name: 'Pastas da rede e Drive', exact: true, selected: true }).waitFor({ timeout: 20_000 });
                const achado = await page.evaluate(() => {
                    const largura = document.documentElement.scrollWidth - window.innerWidth;
                    const semNome = [...document.querySelectorAll('button, [role="button"], a[href]')]
                        .filter((b) => b.offsetParent !== null && !(b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent.trim() || b.getAttribute('aria-labelledby') || b.querySelector('[aria-label], img[alt]:not([alt=""])') || b.closest('label') || (b.id && document.querySelector(`label[for="${b.id}"]`))))
                        .map((b) => `${b.closest('header, nav, aside, main, [role="dialog"]')?.tagName || ''} ${b.getAttribute('role') || b.tagName} ${b.querySelector('svg')?.getAttribute('class')?.match(/lucide-[\w-]+/g)?.pop() || ''} ${b.parentElement?.textContent?.trim().slice(0, 40) || ''}`);
                    // Quem estoura: passa da tela, mas o pai não (a origem, não os descendentes).
                    const vw = window.innerWidth;
                    const largos = largura > 1 ? [...document.querySelectorAll('body *')].filter((el) => {
                        const p = el.parentElement;
                        return getComputedStyle(el).position !== 'fixed' && el.getBoundingClientRect().right > vw + 1 && p && p.getBoundingClientRect().right <= vw + 1;
                    }).slice(0, 4).map((el) => `${el.tagName}.${String(el.className).slice(0, 70)} «${(el.textContent || '').trim().slice(0, 30)}»`) : [];
                    return { largura, semNome, largos };
                });
                const onde = `${conta} · ${v.nome} · ${nome}`;
                if (achado.largura > 1) problemas.push(`${onde}: rolagem lateral de ${achado.largura}px (${achado.largos.join(' | ')})`);
                if (achado.semNome.length) problemas.push(`${onde}: ${achado.semNome.length} botão(ões) sem nome: ${[...new Set(achado.semNome)].join(" ; ")}`);
                if (erros.length) { problemas.push(`${onde}: erro no console: ${erros.slice(0, 2).join(' ; ')}`); erros.length = 0; }
                await page.screenshot({ path: `${SHOTS}/usab-lab-${conta}-${v.nome}-${slug(nome)}.png`, fullPage: v.nome !== 'celular' });
                if (aba?.botao && conta === 'admin') {
                    // "Abrir" do guia leva à aba, agora em Painel › Inteligência artificial, e a aba fica no endereço.
                    await page.getByRole('button', { name: 'Abrir a aba Orçamento' }).click();
                    await page.getByRole('tab', { name: 'Orçamento', exact: true, selected: true }).waitFor();
                    assert.match(page.url(), /secao=ia&aba=orcamento|aba=orcamento&secao=ia/);
                    await page.reload();
                    await page.getByRole('tab', { name: 'Orçamento', exact: true, selected: true }).waitFor({ timeout: 20_000 });
                    // Link antigo da aba de IA no Laboratório leva para a seção nova.
                    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=modelos`);
                    await page.waitForURL(/secao=ia/);
                    await page.getByRole('tab', { name: 'Modelos', exact: true, selected: true }).waitFor({ timeout: 20_000 });
                    // Link antigo de uma aba do Laboratório abre a seção nova, na mesma aba.
                    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=fontes`);
                    await page.waitForURL(/secao=acervo/);
                    await page.getByRole('tab', { name: 'Fontes internas', exact: true, selected: true }).waitFor({ timeout: 20_000 });
                    // A busca do Painel acha a seção pelo que ela faz.
                    await page.goto(`${SITE}/Organization?id=org1&tab=admin`);
                    await page.getByPlaceholder('Buscar configuração').fill('pseudonimização');
                    await page.getByRole('button', { name: /Assistente/ }).first().waitFor({ timeout: 20_000 });
                    // 6.70: com mudança não salva, o Salvar gruda na tela e trocar de aba pergunta antes (aqui: "Cancelar" fica).
                    await page.goto(`${SITE}/Organization?id=org1&tab=admin&secao=assistente&aba=assistente`);
                    await page.locator('#asst-nome').fill('Lia 2');
                    await page.locator('[data-lab-sujo="1"]').getByText('Há mudanças não salvas.').waitFor();
                    await page.screenshot({ path: `${SHOTS}/usab-lab-${conta}-${v.nome}-salvar-a-vista.png` });
                    page.once('dialog', (d) => d.dismiss());
                    await page.getByRole('tab', { name: 'Agentes e skills', exact: true }).click();
                    await page.waitForTimeout(500);
                    assert.match(page.url(), /aba=assistente/, 'cancelar mantém a aba com a mudança');
                    assert.equal(await page.locator('#asst-nome').inputValue(), 'Lia 2');
                    page.once('dialog', (d) => d.accept());
                    await page.getByRole('tab', { name: 'Agentes e skills', exact: true }).click();
                    await page.waitForURL(/aba=perso/);
                } else if (aba?.botao) {
                    // Quem não configura lê o guia sem os botões "Abrir".
                    assert.equal(await page.getByRole('button', { name: /^Abrir a aba/ }).count(), 0);
                    await page.keyboard.press('Escape');
                }
            }
            await ctx.close();
        }
    }
} finally {
    await browser.close();
}
console.log(problemas.length ? `PROBLEMAS (${problemas.length}):\n${problemas.join('\n')}` : 'Passeio do Laboratório: nenhum problema');
assert.equal(problemas.length, 0);
console.log('E2E usabilidade do Laboratório: ok');
process.exit(0);
