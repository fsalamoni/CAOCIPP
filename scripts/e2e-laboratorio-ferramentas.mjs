// E2E da etapa 10 do Laboratório (docs/LABORATORIO.md, seção 6.13): ferramentas de leitura sobre os módulos.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-ferramentas.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor simulado (`labTeste/ia_simulada`), cujo
// orquestrador usa a ferramenta que a pergunta nomeia ("use consultas_buscar texto merenda").
// Confere: o Processo Eletrônico lido pela mesma function da tela (lotado vê, outra unidade não; sigilo restrito fora;
// documento dos autos lido; minuta de outra unidade fora); Consultas com e sem a marcação de acesso restrito (D4, só
// quem configura muda); Calendário, Jurimetria e Estrutura (sem e-mails); perfil sem a ferramenta; módulo desligado;
// contexto da tela lido ao vivo; telas (fonte que abre a tela do módulo, configuração).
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
const turno = async (c, t) => (await db.doc(`labConversas/${c}/turnos/${t}`).get()).data();
const eventos = async (c, t) => (await db.collection(`labConversas/${c}/turnos/${t}/eventos`).orderBy('seq').get()).docs.map((x) => x.data());
const perguntar = async (pergunta, extra = {}) => {
    const r = await cv('enviar', { pergunta, ...extra });
    await cv('rodar', { conversa: r.conversa, turno: r.turno });
    const t = await turno(r.conversa, r.turno);
    const ev = await eventos(r.conversa, r.turno);
    // Texto das fontes de módulo (o que foi aos modelos).
    const mod = (t.fontes || []).filter((f) => f.link);
    return { ...r, t, ev, mod, texto: mod.map((f) => `${f.titulo}\n${f.trecho}`).join('\n\n'), avisos: ev.filter((x) => x.tipo === 'aviso').map((x) => x.texto).join(' | ') };
};
const doc = (texto) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: texto }] }] });
const dia = (n) => { const d = new Date(Date.now() + n * 86400000 - 3 * 3600000); return d.toISOString().slice(0, 10); };

const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uid = user.uid;
await db.doc(`users/${uid}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', user_email: 'admin@teste.dev', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uid}`).set({ active: true });
const membro = async (email, nome, extra = {}) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', role: 'member', active: true, user_name: nome, user_email: email, function: 'Assessora', permissions: { laboratorio_usar: true }, joined_at: new Date().toISOString(), ...extra });
    return u.uid;
};
const usa = await membro('usa@teste.dev', 'Usa Lotada');
const outra = await membro('outra@teste.dev', 'Outra Pessoa');
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true, jurimetria_enabled: true, panorama_enabled: true, deadline_calendar: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia' }, modelos: { orquestrador: [M], redator: [M] } } });

// Dados dos módulos.
const agora = admin.firestore.FieldValue.serverTimestamp();
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria Regional', sigla: 'PR', ativa: true, lotacoes: [{ uid: usa, gestor: true }] });
await db.doc('secUnidades/u2').set({ organization_id: 'org1', nome: 'Gabinete', ativa: true, lotacoes: [] }); // `outra`: membro sem lotação, não vê o PE
await db.doc('secProcessos/p1').set({ organization_id: 'org1', numero: '000001/2026', assunto: 'Transporte escolar irregular', status: 'em_tramitacao', sigilo: 'normal', tipo_id: 't1', tipo_nome: 'Procedimento', unidade_atual: 'u1', unidades_historico: ['u1'], autuado_em: '2026-03-02T10:00:00Z', updated_at: agora, partes: [{ nome: 'Município X', polo: 'requerido' }], prazos: [{ id: 'z1', descricao: 'Resposta do município', vence_em: dia(5), status: 'aberto' }], proximo_vencimento: dia(5) });
await db.doc('secProcessos/p1/documentos/d1').set({ titulo: 'Parecer final', tipo: 'Parecer', status: 'juntado', origem: 'editor', conteudo_json: doc('Parecer sobre o transporte escolar: recomenda nova licitação das rotas rurais.'), juntado_em: '2026-03-05T10:00:00Z', sha256: 'a1' });
await db.doc('secProcessos/p1/documentos/d2').set({ titulo: 'Minuta do gabinete', tipo: 'Despacho', status: 'minuta', origem: 'editor', unidade_origem: 'u2', conteudo_json: doc('rascunho do gabinete') });
await db.doc('secProcessos/p2').set({ organization_id: 'org1', numero: '000002/2026', assunto: 'Investigação sigilosa', status: 'em_tramitacao', sigilo: 'restrito', tipo_id: 't1', unidade_atual: 'u1', unidades_historico: ['u1'], autuado_em: '2026-04-01T10:00:00Z', updated_at: agora });
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '00123/2026', matter_object: 'Contratação de merenda escolar', consultant: 'Prefeitura X', status: 'Pendente', created_at: agora, updated_at: agora, review_return_date: dia(3) });
await db.doc('processes/c1/documentos/m1').set({ titulo: 'Resposta à consulta', papel: 'minuta', situacao: 'aprovado', origem: 'editor', conteudo_json: doc('A contratação direta da merenda escolar não se sustenta.') });
await db.doc('processes/c2').set({ organization_id: 'org1', process_number: '00999/2026', matter_object: 'Merenda com denúncia sigilosa', consultant: 'Anônimo', access_restriction: 'Sim', status: 'Pendente', created_at: agora, updated_at: agora });
await db.doc('parcerias/pa1').set({ organization_id: 'org1', pgea: '00777/2026', subject: 'Convênio de transporte', partnership_type: 'Convênio', end_date: dia(10), created_at: agora, updated_at: agora });
await db.doc('juris/j1').set({ organization_id: 'org1', numero_processo: '5000001-11.2025', comarca: 'Canoas', tipo: 'F', resultado: 'PROCEDÊNCIA', realizacao: 'realizado', data_juri: '2026-05-10', updated_at: agora });
await db.doc('juris/j2').set({ organization_id: 'org1', numero_processo: '5000002-22.2025', comarca: 'Canoas', tipo: 'T', resultado: 'IMPROCEDÊNCIA', realizacao: 'realizado', data_juri: '2026-06-10', updated_at: agora });

// 1) Processo Eletrônico: lotada vê p1 (pela mesma lista da tela); p2 com sigilo restrito fica fora.
await como('usa@teste.dev');
let r = await perguntar('use pe_buscar');
assert.ok(r.ev.some((x) => x.tipo === 'ferramenta' && /pe_buscar/.test(x.texto)), 'evento da ferramenta');
assert.match(r.texto, /000001\/2026/);
assert.doesNotMatch(r.texto, /000002\/2026|Investigação sigilosa/);
assert.match(r.texto, /1 com sigilo ou acesso restrito ficaram de fora/);
assert.equal(r.mod[0].link, '/ProcessoEletronico?org=org1&p=p1');
r = await perguntar('use pe_abrir registro 000001/2026');
assert.match(r.texto, /Assunto: Transporte escolar irregular/);
assert.match(r.texto, /Prazos abertos:\n- .* Resposta do município/);
assert.match(r.texto, /Parecer final/);
assert.doesNotMatch(r.texto, /Minuta do gabinete/, 'minuta de outra unidade não aparece');
r = await perguntar('use pe_abrir registro 000001/2026 documento Parecer');
assert.match(r.texto, /recomenda nova licitação das rotas rurais/);
r = await perguntar('use pe_prazos');
assert.match(r.texto, /000001\/2026: Resposta do município/);

// 2) Sem lotação: não vê o processo (a function da tela recusa e a ferramenta avisa).
await como('outra@teste.dev');
r = await perguntar('use pe_abrir registro 000001/2026');
assert.equal(r.mod.length, 0);
assert.match(r.avisos, /Não achei o processo/);

// 3) Consultas: restrito fora até quem configura marcar (D4).
await como('usa@teste.dev');
r = await perguntar('use consultas_buscar texto merenda');
assert.match(r.texto, /00123\/2026/);
assert.doesNotMatch(r.texto, /00999\/2026/);
assert.equal(r.mod[0].link, '/Organization?id=org1&tab=processes&abrir=c1');
await recusa(cv('ferramentas_salvar', { restrito: true }), /Configurar o (Laboratório|assistente|acervo)/);
await como('admin@teste.dev');
await cv('ferramentas_salvar', { restrito: true });
assert.ok((await db.collection('auditLogs').where('action', '==', 'LABORATORIO_FERRAMENTAS_SALVAS').get()).size === 1);
r = await perguntar('use consultas_buscar texto merenda');
assert.match(r.texto, /00999\/2026/);
r = await perguntar('use consultas_abrir registro 00123/2026 documento Resposta');
assert.match(r.texto, /não se sustenta/);
await cv('ferramentas_salvar', { restrito: false });

// 4) Calendário, Jurimetria e Estrutura (sem e-mails).
r = await perguntar('use calendario');
assert.match(r.texto, /Termo final: Parceria 00777\/2026/);
assert.match(r.texto, /Devolução da revisão: Consulta 00123\/2026/);
assert.match(r.texto, /Prazo: processo 000001\/2026/);
r = await perguntar('use jurimetria_consultar texto Canoas');
assert.match(r.texto, /2 júri\(s\) combinam/);
assert.match(r.texto, /PROCEDÊNCIA: 1/);
r = await perguntar('use estrutura');
assert.match(r.texto, /Promotoria Regional \(PR\): Usa Lotada \(Assessora\) \[gestor\]/);
assert.doesNotMatch(r.texto, /@teste\.dev/);

// 5) Contexto da tela: o registro aberto é lido ao vivo (não está no acervo).
r = await perguntar('resuma', { contexto: { modulo: 'consultas', id: 'c1', rotulo: 'Consulta 00123/2026' } });
assert.ok(r.ev.some((x) => x.tipo === 'ferramenta' && /Tela aberta: consultas_abrir/.test(x.texto)));
assert.equal(r.mod[0].titulo, 'Consulta 00123/2026');

// 6) Perfil sem a ferramenta: o orquestrador nem a vê. Módulo desligado: idem, e a configuração avisa.
await cv('perso_salvar', { perso: { perfis: [{ nome: 'Só acervo', descricao: 'Sem módulos', ferramentas: ['acervo_buscar'], padrao: true }] } });
r = await perguntar('use consultas_buscar texto merenda');
assert.equal(r.mod.length, 0);
assert.ok(!r.ev.some((x) => x.tipo === 'ferramenta'));
await cv('perso_salvar', { perso: { perfis: [] } });
await db.doc('organizations/org1').update({ moduleConfig: { processes: { enabled: false }, expedientes: { enabled: true }, parcerias: { enabled: true } } });
r = await perguntar('use consultas_buscar texto merenda');
assert.equal(r.mod.length, 0);
const po = await cv('perso_obter');
assert.equal(po.ferramentas.find((f) => f.id === 'consultas').desligado, true);
assert.equal(po.ferramentas.find((f) => f.id === 'parcerias').desligado, undefined);
await db.doc('organizations/org1').update({ moduleConfig: admin.firestore.FieldValue.delete() });

// 7) Telas.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-ferramentas-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=laboratorio&aba=perso');
    await page.getByRole('tab', { name: 'Agentes e skills' }).click();
    await page.getByText('Ferramentas dos módulos').waitFor();
    await page.locator('#ferramentas-restrito').scrollIntoViewIfNeeded();
    await foto(page, 'config');

    await page.goto(`${SITE}/Organization?id=org1&tab=laboratorio`);
    await page.locator('#assistente-pergunta').fill('use consultas_buscar texto merenda');
    await page.getByRole('button', { name: 'Enviar' }).click();
    await page.getByText(/Pronto em/).last().waitFor({ timeout: 60_000 });
    await page.getByText(/abre a tela do módulo/).first().waitFor();
    await foto(page, 'conversa');
    await page.getByText(/abre a tela do módulo/).first().click();
    // A aba de Consultas abre a ficha pelo `abrir` da URL (e o tira da URL).
    await page.waitForURL(/tab=processes/);
    await page.getByRole('dialog').getByText('Contratação de merenda escolar').waitFor();
    await foto(page, 'registro-aberto');
    console.log('E2E Laboratório (etapa 10): ok');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}
process.exit(0);
