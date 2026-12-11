// E2E do aprimoramento A11 do Laboratório (docs/LABORATORIO.md 6.20): governança, nos emuladores e na tela.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-governanca.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &)
// Confere: permissões; política com versão e aceite exigido no servidor; ficha; contador de úteis; relatório do mês
// (sob pedido e pela rotina, só para quem ligou); as telas (aceite, Sobre, aba Governança).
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
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const auditoria = async (a) => (await db.collection('auditLogs').where('action', '==', a).get()).docs.map((d) => d.data());
const mes = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7);

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const pessoa = async (email, nome, extra) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123' });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', active: true, user_name: nome, joined_at: new Date().toISOString(), ...extra });
    return u.uid;
};
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
await pessoa('le@teste.dev', 'Só Lê', { role: 'member', permissions: {} });
await pessoa('usa@teste.dev', 'Usa o Assistente', { role: 'member', permissions: { laboratorio_usar: true } });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'], nivel: 'rapido' }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia', descricao: 'Ajuda nas consultas' }, modelos: { orquestrador: [M], redator: [M] } } });

// 1) Permissões: governança é de quem configura; a ficha é de quem usa ou configura.
await como('le@teste.dev');
await recusa(cv('gov_ficha'), /acesso ao assistente/);
await recusa(cv('gov_obter'), /Configurar o (Laboratório|assistente|acervo)/);
await como('usa@teste.dev');
await recusa(cv('gov_salvar', { politica: 'x' }), /Configurar o (Laboratório|assistente|acervo)/);
await recusa(cv('gov_relatorio', { mes }), /Configurar o (Laboratório|assistente|acervo)/);
let e = await cv('estado');
assert.deepEqual([e.politica, e.politica_aceita], [null, true], 'sem política não há aceite');
const ficha = await cv('gov_ficha');
assert.match(ficha.markdown, /# Ficha do assistente "Lia"/);
assert.match(ficha.markdown, /Orquestrador: openai\/gpt-4o-mini/);
assert.match(ficha.markdown, /Orçamento mensal: R\$ 50,00/);
assert.doesNotMatch(ficha.markdown, /sk-teste/, 'sem chave');
// Antes de haver política, pergunta normalmente.
const r1 = await cv('enviar', { pergunta: 'Qual o prazo do inquérito civil?' });
await cv('rodar', { conversa: r1.conversa, turno: r1.turno });

// 2) Política: publicar sobe a versão; quem usa precisa aceitar (conferido no servidor).
await como('admin@teste.dev');
await recusa(cv('gov_relatorio', { mes: '2026-13' }), /Mês inválido/);
let g = await cv('gov_obter');
assert.deepEqual([g.politica, g.relatorio_mensal, g.aceites, g.relatorios], [null, false, 0, []]);
let s = await cv('gov_salvar', { politica: '# Uso\n- Confira as fontes.', relatorio_mensal: false });
assert.equal(s.politica.versao, 1);
s = await cv('gov_salvar', { politica: '# Uso\n- Confira as fontes.', relatorio_mensal: true });
assert.equal(s.politica.versao, 1, 'mesmo texto, mesma versão');
assert.equal((await auditoria('LABORATORIO_GOVERNANCA_SALVA')).length, 2);
await como('usa@teste.dev');
e = await cv('estado');
assert.deepEqual([e.politica.versao, e.politica_aceita], [1, false]);
await recusa(cv('enviar', { pergunta: 'oi de novo' }), /aceite a política/);
await recusa(cv('politica_aceitar', { versao: 2 }), /mudou enquanto você lia/);
await cv('politica_aceitar', { versao: 1 });
assert.equal((await cv('estado')).politica_aceita, true);
const r2 = await cv('enviar', { conversa: r1.conversa, pergunta: 'E a prorrogação?' });
await cv('rodar', { conversa: r1.conversa, turno: r2.turno });
assert.equal((await auditoria('LABORATORIO_POLITICA_ACEITA')).length, 1);
// Útil, depois troca de opinião: o contador do mês acompanha.
await cv('avaliar', { conversa: r1.conversa, turno: r1.turno, util: true });
await cv('avaliar', { conversa: r1.conversa, turno: r2.turno, util: true });
await cv('avaliar', { conversa: r1.conversa, turno: r2.turno, util: false });
await cv('avaliar', { conversa: r1.conversa, turno: r2.turno, util: false });
assert.deepEqual((await db.doc(`labUsoMensal/org1_${mes}`).get()).data().avaliacoes, { uteis: 1, nao_uteis: 1 });
// Texto novo: versão 2 e aceite de novo.
await como('admin@teste.dev');
assert.equal((await cv('gov_salvar', { politica: '# Uso\n- Confira as fontes.\n- A decisão é sua.', relatorio_mensal: true })).politica.versao, 2);
await como('usa@teste.dev');
assert.equal((await cv('estado')).politica_aceita, false);

// 3) Relatório do mês: uso, úteis, aceites; sem conteúdo de conversa.
await como('admin@teste.dev');
const rel = await cv('gov_relatorio', { mes });
assert.match(rel.markdown, /Perguntas ao assistente: 2/);
assert.match(rel.markdown, /Pessoas que usaram: 1/);
assert.match(rel.markdown, /Respostas avaliadas por quem usou: 2 \(50% úteis\)/);
assert.match(rel.markdown, /Versão 2: 0 aceite/);
assert.doesNotMatch(rel.markdown, /inquérito civil|prorrogação/, 'sem conteúdo de conversa');
g = await cv('gov_obter');
assert.deepEqual(g.relatorios.map((x) => [x.mes, x.resumo.turnos, x.resumo.uteis]), [[mes, 2, 1]]);
assert.equal((await cv('gov_relatorio_ver', { mes })).markdown, rel.markdown);
assert.equal((await auditoria('LABORATORIO_RELATORIO_GERADO')).length, 1);
// Rotina mensal: só órgãos que ligaram.
const { relatoriosDoMes } = req('./lib/laboratorio/governanca.js');
await db.doc('labConfig/org2').set({ governanca: { relatorio_mensal: false } });
await db.doc('organizations/org2').set({ name: 'Outro' });
assert.equal(await relatoriosDoMes(db, new Date(Date.UTC(2027, 0, 1, 7))), 1);
assert.ok((await db.doc('labRelatorios/org1_2026-12').get()).exists);
assert.ok(!(await db.doc('labRelatorios/org2_2026-12').get()).exists);
assert.match(rel.markdown, /## Conformidade \(na data do relatório\)/, 'B7: matriz no relatório');

// 3b) B7: matriz de conformidade, só para quem configura, montada da configuração em vigor.
await como('usa@teste.dev');
await recusa(cv('gov_matriz'), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
let mz = await cv('gov_matriz');
const sit = (r) => mz.itens.find((x) => x.ref === r).situacao;
assert.equal(mz.itens.length, 24, 'C5: 14 + 10 itens agênticos');
assert.ok(mz.itens.some((x) => x.ref === 'OWASP ASI10'));
assert.equal(sit('OWASP LLM10'), 'atende', 'orçamento definido');
assert.equal(sit('LGPD art. 6º, VI'), 'atende', 'política publicada');
assert.equal(sit('Prestação de contas'), 'atende', 'relatório mensal ligado');
assert.equal(sit('LGPD art. 38'), 'parcial');
assert.match(mz.markdown, /^# Matriz de conformidade do Laboratório: /);
assert.equal(Object.values(mz.resumo).reduce((a, b) => a + b, 0), 24);
const polAtual = (await cv('gov_obter')).politica.texto;
await cv('gov_salvar', { politica: polAtual, relatorio_mensal: false });
mz = await cv('gov_matriz');
assert.equal(sit('Prestação de contas'), 'parcial', 'a matriz acompanha a configuração ao vivo');
assert.match(mz.itens.find((x) => x.ref === 'Prestação de contas').acao, /relatório mensal/);
await cv('gov_salvar', { politica: polAtual, relatorio_mensal: true });

// 4) Telas.
const entrar = async (page, email, url) => {
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async (em) => {
        const c = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword: entra } = await import(u);
        await entra(c.auth, em, 'segredo123');
    }, email);
    await page.goto(`${SITE}${url}`);
};
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-governanca-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    // Quem usa: a política aparece no lugar da conversa; aceitar libera.
    await entrar(page, 'usa@teste.dev', '/Organization?id=org1&tab=laboratorio');
    await page.getByRole('heading', { name: 'Política de uso de Lia' }).waitFor();
    await page.getByText('A decisão é sua.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Aceitar e começar' }).isDisabled(), true);
    await foto(page, 'aceite');
    await page.locator('#politica-li').click();
    await page.getByRole('button', { name: 'Aceitar e começar' }).click();
    await page.locator('#assistente-ficha').waitFor();
    await page.locator('#assistente-ficha').click();
    await page.getByRole('dialog').getByText(/Ficha do assistente/).waitFor();
    await page.getByRole('dialog').getByText(/versão 2, aceite exigido/).waitFor();
    await foto(page, 'ficha');
    await page.keyboard.press('Escape');

    // Quem configura: aba Governança com política, rotina ligada e relatórios.
    const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(p2, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=governanca');
    await p2.getByRole('tab', { name: 'Governança', exact: true }).click();
    await p2.locator('#gov-politica').waitFor();
    assert.match(await p2.locator('#gov-politica').inputValue(), /A decisão é sua/);
    assert.equal(await p2.locator('#gov-mensal').getAttribute('data-state'), 'checked');
    await p2.getByText(/Versão atual: 2, com 1 aceite/).waitFor();
    await p2.getByRole('button', { name: `Abrir o relatório de ${mes.split('-').reverse().join('/')}` }).click();
    await p2.getByRole('dialog').getByText(/Perguntas ao assistente: 2/).waitFor();
    await foto(p2, 'relatorio');
    await p2.keyboard.press('Escape');
    await p2.getByRole('heading', { name: 'Matriz de conformidade' }).waitFor();
    await p2.locator('[data-matriz-item="OWASP LLM10"]').getByText('Atende', { exact: true }).waitFor();
    await p2.locator('[data-matriz-item="LGPD art. 38"]').getByText('Atende em parte').waitFor();
    await p2.locator('[data-matriz-item="OWASP LLM10"]').scrollIntoViewIfNeeded();
    await p2.waitForTimeout(500);
    await p2.screenshot({ path: `${SHOTS}/laboratorio-governanca-matriz.png` });
    await foto(p2, 'aba');

    const p3 = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    await entrar(p3, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=governanca');
    await p3.getByRole('tab', { name: 'Governança', exact: true }).click();
    await p3.locator('#gov-politica').waitFor();
    await p3.screenshot({ path: `${SHOTS}/laboratorio-governanca-celular-escuro.png`, fullPage: true });
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
console.log('e2e laboratório governança: ok');
process.exit(0);
