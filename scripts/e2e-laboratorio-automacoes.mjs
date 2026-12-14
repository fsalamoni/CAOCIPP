// E2E da etapa 14 do Laboratório (docs/LABORATORIO.md, seção 6.17): ações automáticas, scripts, cofre e Conector de PC.
//   npx firebase emulators:exec --only auth,firestore,functions,storage --project demo-sigo "node scripts/e2e-laboratorio-automacoes.mjs"
// (com o site no ar: sh scripts/vite-emulador.sh &). Sem rede: provedor de IA simulado (`labTeste/ia_simulada`) e um servidor
// local no papel de um site com login. A rotina de 5 minutos (agenda e eventos) é chamada direto (rodarAutomacoes), porque o
// emulador não dispara agendamentos. O Conector de PC roda de verdade (public/laboratorio/conector-pc.mjs), com --uma-vez.
// Confere: só quem configura cria; responsável obrigatória e com atribuição; simulação não executa; modo "Só propor" deixa
// para aprovar (com aviso); modo "reversíveis" executa e o histórico diz "ação automática"; quem dispara; emergência do órgão e
// da plataforma; agenda e evento; scripts (rascunho, teste, publicação só por quem configura, cofre que nunca aparece,
// domínio fora da lista, versões); script na automação; 3 falhas pausam; pareamento, aprovação, execução, desfazer, arquivo
// sensível, comando vencido, token errado, revogação; telas.
import { createRequire } from 'module';
import http from 'node:http';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
process.env.FUNCTIONS_EMULATOR = 'true';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { initializeApp } = raiz('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } = raiz('firebase/auth');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = raiz('firebase/functions');
const { chromium } = createRequire(import.meta.url)('playwright');
const run = promisify(execFile);

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
const PROJ = 'demo-sigo';
admin.initializeApp({ projectId: PROJ, storageBucket: `${PROJ}.appspot.com` });
const db = admin.firestore();
const { rodarAutomacoes } = req('./lib/laboratorio/automacoes.js');
const app = initializeApp({ apiKey: 'demo', projectId: PROJ, appId: 'x' });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const fns = getFunctions(app, 'southamerica-east1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
fns.customDomain = null;
const chamar = (nome) => (action, extra) => httpsCallable(fns, nome, { timeout: 300_000 })({ action, ...extra }).then((r) => r.data);
const cfg = (action, extra) => chamar('laboratorioConfig')(action, { organizationId: 'org1', ...extra });
const ia = (action, extra) => chamar('laboratorioIA')(action, { organizationId: 'org1', ...extra });
const cv = (action, extra) => chamar('laboratorioConversa')(action, { organizationId: 'org1', ...extra });
const au = (action, extra) => chamar('laboratorioAutomacoes')(action, { organizationId: 'org1', ...extra });
const plat = chamar('platformLaboratorio');
const recusa = async (p, re) => { await assert.rejects(p, (e) => re.test(e.message), String(re)); };
const como = (email) => signInWithEmailAndPassword(auth, email, 'segredo123');
const auditoria = async (acao) => (await db.collection('auditLogs').where('action', '==', acao).get()).docs.map((d) => d.data());
const turnoDe = async (conv) => { const c = (await db.doc(`labConversas/${conv}`).get()).data(); return { c, t: (await db.doc(`labConversas/${conv}/turnos/${c.turno_atual}`).get()).data(), id: c.turno_atual }; };
const execs = async (id) => (await db.collection(`labAutomacoes/${id}/execucoes`).orderBy('em', 'desc').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const avisos = async (uid) => (await db.collection('notifications').where('user_id', '==', uid).where('subtype', '==', 'automacao').get()).docs.map((d) => d.data());

// ---- Site local com login (cookie) e uma página que falha.
const recebidos = [];
const servidor = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
        const u = new URL(rq.url, 'http://x');
        recebidos.push({ metodo: rq.method, caminho: u.pathname, busca: u.search, corpo, cookie: rq.headers.cookie || '' });
        if (u.pathname === '/login' && rq.method === 'POST') {
            const f = new URLSearchParams(corpo);
            if (f.get('usuario') !== 'fulano-secreto') { rs.writeHead(403); return rs.end('não'); }
            rs.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'sessao=abc123; Path=/; HttpOnly' });
            return rs.end('<html><body>Bem-vindo, fulano-secreto</body></html>');
        }
        if (u.pathname === '/dados') {
            if (!/sessao=abc123/.test(rq.headers.cookie || '')) { rs.writeHead(401); return rs.end(''); }
            rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return rs.end(`<html><body><h1>CNPJ ${u.searchParams.get('cnpj')}</h1><p>Situação: REGULAR</p><p>Usuário: fulano-secreto</p></body></html>`);
        }
        if (u.pathname === '/intranet') { rs.writeHead(200, { 'Content-Type': 'text/html' }); return rs.end('<html><body><p>Ramal: 4321</p></body></html>'); }
        rs.writeHead(500); rs.end('erro');
    });
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${servidor.address().port}`;

// ---- Órgão, pessoas e IA simulada.
const termos = { accepted_terms: true, terms_accepted_at: new Date().toISOString() };
const { user } = await createUserWithEmailAndPassword(auth, 'admin@teste.dev', 'segredo123');
const uidAdmin = user.uid;
await db.doc(`users/${uidAdmin}`).set({ email: 'admin@teste.dev', full_name: 'Admin', ...termos });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uidAdmin, secretariaConfig: { enabled: true } });
await db.doc(`userOrganizations/${uidAdmin}_org1`).set({ id: `${uidAdmin}_org1`, user_id: uidAdmin, organization_id: 'org1', role: 'creator', active: true, user_name: 'Admin', user_email: 'admin@teste.dev', joined_at: new Date().toISOString() });
await db.doc(`platformAdmins/${uidAdmin}`).set({ active: true });
const membro = async (email, nome, permissions) => {
    const u = await admin.auth().createUser({ email, password: 'segredo123', displayName: nome });
    await db.doc(`users/${u.uid}`).set({ email, full_name: nome, ...termos });
    await db.doc(`userOrganizations/${u.uid}_org1`).set({ id: `${u.uid}_org1`, user_id: u.uid, organization_id: 'org1', role: 'member', active: true, user_name: nome, user_email: email, permissions, joined_at: new Date().toISOString() });
    return u.uid;
};
const usa = await membro('usa@teste.dev', 'Usa Lotada', { laboratorio_usar: true });
const outra = await membro('outra@teste.dev', 'Outra Pessoa', { laboratorio_usar: true });
const escritor = await membro('escreve@teste.dev', 'Escritora de Scripts', { laboratorio_scripts: true });
await db.doc('platformConfig/featureFlags').set({ flags: { laboratorio_enabled: true } }, { merge: true });
await plat('salvar', { disponivel: true, orgaos_modo: 'lista', orgaos: ['org1'], situacao: 'piloto', nome: 'Laboratório', nome_acervo: 'Acervo' });
await cfg('ligar', { aceite_versao: 1 });
await cfg('submodulos', { submodulos: { acervo: true, assistente: true } });
await db.doc('labTeste/ia_simulada').set({ ligada: true });
await ia('salvar_chave', { provedor: 'openai', chave: 'sk-teste-0123456789abcdefghij', ciencia: true });
await ia('salvar_catalogo', { provedor: 'openai', modelos: [{ id: 'gpt-4o-mini', nome: 'Mini', entrada: 0.15, saida: 0.6, capacidades: ['texto'] }] });
await ia('salvar_orcamento', { orcamento: { mensal_brl: 50 } });
const M = { provedor: 'openai', modelo: 'gpt-4o-mini' };
await cv('config_salvar', { config: { identidade: { nome: 'Lia' }, modelos: { orquestrador: [M], redator: [M] } } });
const agora = admin.firestore.FieldValue.serverTimestamp();
await db.doc('secUnidades/u1').set({ organization_id: 'org1', nome: 'Promotoria Regional', ativa: true, lotacoes: [{ uid: usa }], membros_uids: [usa] });
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '00123/2026', matter_object: 'Contratação de merenda escolar', consultant: 'Prefeitura X', status: 'Pendente', created_at: agora, updated_at: agora });
await cv('acoes_salvar', { itens: { consultas_preencher: { ligada: true, unidades: ['u1'] } } });

// 1) Só quem configura cria; a responsável precisa existir e ter "Usar o assistente".
const PEDIDO = (obs) => `propor consultas_preencher {"registros":["00123/2026"],"campos":{"Observações":"${obs}"}}`;
const nova = (extra) => ({ nome: 'Anotar consultas', finalidade: 'Anota a consulta de merenda', ativa: true, gatilho: { tipo: 'comando' }, pedido: PEDIDO('Auto 1'), responsavel: usa, disparam: [outra], modo: 'propor', limites: { teto_execucao_brl: 1, teto_mes_brl: 20, max_itens: 5 }, ...extra });
await como('usa@teste.dev');
await recusa(au('auto_listar'), /Configurar o (Laboratório|assistente|acervo)/);
await recusa(au('auto_salvar', { automacao: nova() }), /Configurar o (Laboratório|assistente|acervo)/);
assert.deepEqual((await au('estado')).pode, { configurar: false, usar: true, editar_scripts: false });
await como('admin@teste.dev');
const lista = await au('auto_listar');
assert.ok(lista.pessoas.some((p) => p.nome === 'Usa Lotada') && !lista.pessoas.some((p) => p.nome === 'Escritora de Scripts'), 'só quem usa o assistente pode ser responsável');
assert.ok(!JSON.stringify(lista).includes('@teste.dev'), 'sem e-mails');
await recusa(au('auto_salvar', { automacao: nova({ responsavel: '' }) }), /responsável/);
await recusa(au('auto_salvar', { automacao: nova({ responsavel: escritor }) }), /ter acesso ao assistente/);
await recusa(au('auto_salvar', { automacao: nova({ modo: 'tudo', justificativa: 'curta' }) }), /justificativa/);
const A1 = (await au('auto_salvar', { automacao: nova() })).automacao;
assert.equal((await auditoria('LABORATORIO_AUTOMACAO_CRIADA')).length, 1);

// 2) Simular: prepara, nada executa, conversa da responsável.
let r = await au('auto_simular', { id: A1.id });
assert.equal(r.status, 'concluido', JSON.stringify(r));
assert.equal(r.acoes[0].situacao, 'simulada');
assert.equal((await db.doc('processes/c1').get()).data().observations, undefined, 'simulação não executa');
let e = (await execs(A1.id))[0];
const sim = await turnoDe(e.conversa);
assert.equal(sim.c.uid, usa);
assert.match(sim.c.titulo, /^Simulação: Anotar consultas/);
assert.equal(sim.t.automacao.simular, true);
await como('usa@teste.dev');
await recusa(cv('acao_executar', { conversa: e.conversa, turno: sim.id, proposta: sim.t.propostas[0].id }), /já foi decidida|não/);

// 3) Só propor: fica para a responsável aprovar, com aviso no sino.
await como('admin@teste.dev');
r = await au('auto_rodar', { id: A1.id });
assert.equal(r.status, 'aguardando_aprovacao');
assert.equal(r.conversa, null, 'quem configura não recebe a conversa da responsável');
assert.ok((await avisos(usa)).some((x) => /aguarda sua aprovação/.test(x.title)));
e = (await execs(A1.id))[0];
const t1 = await turnoDe(e.conversa);
await como('usa@teste.dev');
await cv('acao_executar', { conversa: e.conversa, turno: t1.id, proposta: t1.t.propostas[0].id });
assert.equal((await db.doc('processes/c1').get()).data().observations, 'Auto 1');

// 4) Executar as reversíveis: roda sozinha; histórico e auditoria dizem quem e qual automação.
await como('admin@teste.dev');
await au('auto_salvar', { automacao: { ...nova({ modo: 'reversiveis', pedido: PEDIDO('Auto 2') }), id: A1.id } });
r = await au('auto_rodar', { id: A1.id });
assert.equal(r.status, 'concluido', JSON.stringify(r));
assert.equal(r.acoes[0].automatica, true);
const c1 = (await db.doc('processes/c1').get()).data();
assert.equal(c1.observations, 'Auto 2');
assert.match(JSON.stringify(c1), /Usa Lotada \(ação automática «Anotar consultas»\)/);
assert.ok((await auditoria('LABORATORIO_ACAO_EXECUTADA')).some((x) => x.user_name === 'Ação automática «Anotar consultas», sob responsabilidade de Usa Lotada' && x.details.automacao === A1.id));

// 5) Quem pode disparar: a outra (na lista) sim; a escritora não.
await como('outra@teste.dev');
assert.equal((await au('auto_minhas')).automacoes.length, 1);
r = await au('auto_rodar', { id: A1.id });
assert.equal(r.status, 'concluido');
await como('escreve@teste.dev');
await recusa(au('auto_rodar', { id: A1.id }), /não está entre/);

// 6) Emergência do órgão e parada da plataforma: nada roda.
await como('admin@teste.dev');
await recusa(au('emergencia', { ativa: true }), /motivo/);
await au('emergencia', { ativa: true, motivo: 'Revisão das regras' });
await recusa(au('auto_rodar', { id: A1.id }), /emergência.*Revisão das regras/);
await au('emergencia', { ativa: false });
await plat('agir', { parado: true, motivo: 'Manutenção' });
await recusa(au('auto_rodar', { id: A1.id }), /plataforma.*Manutenção/);
await plat('agir', { parado: false, irreversiveis_automaticas: false });
assert.equal((await au('estado')).irreversiveis_plataforma, false);

// 7) Agenda e evento pela rotina.
const A2 = (await au('auto_salvar', { automacao: nova({ nome: 'Bom dia', pedido: 'Resuma o dia', gatilho: { tipo: 'agenda', dias: [0, 1, 2, 3, 4, 5, 6], hora: '08:00' } }) })).automacao;
assert.ok(Date.parse(A2.proxima_em) > Date.now());
await db.doc(`labAutomacoes/${A2.id}`).update({ proxima_em: Date.now() - 1000 });
const A3 = (await au('auto_salvar', { automacao: nova({ nome: 'Consulta nova', pedido: 'Leia as consultas novas', gatilho: { tipo: 'evento', evento: 'consulta_criada' } }) })).automacao;
await new Promise((ok) => setTimeout(ok, 50));
await db.doc('processes/c3').set({ organization_id: 'org1', process_number: '00777/2026', matter_object: 'Obra da escola', status: 'Pendente', created_at: agora, updated_at: agora });
await rodarAutomacoes(db, Date.now() + 60_000);
e = (await execs(A2.id))[0];
assert.equal(e?.gatilho, 'agenda');
assert.ok((await db.doc(`labAutomacoes/${A2.id}`).get()).data().proxima_em > Date.now(), 'próxima rodada adiante');
e = (await execs(A3.id))[0];
assert.equal(e?.gatilho, 'evento');
assert.match((await turnoDe(e.conversa)).t.pergunta, /Consulta 00777\/2026/);
assert.doesNotMatch((await turnoDe(e.conversa)).t.pergunta, /00123\/2026/, 'o que existia antes de ligar não conta');
await rodarAutomacoes(db, Date.now() + 60_000);
assert.equal((await execs(A3.id)).length, 1, 'o mesmo registro não dispara de novo');
await au('auto_salvar', { automacao: { ...nova({ nome: 'Consulta nova', ativa: false, gatilho: { tipo: 'evento', evento: 'consulta_criada' } }), id: A3.id } });
await au('auto_salvar', { automacao: { ...nova({ nome: 'Bom dia', ativa: false, gatilho: { tipo: 'agenda', dias: [1], hora: '08:00' } }), id: A2.id } });

// 8) Scripts de web: rascunho pela escritora, cofre que nunca aparece, publicação só por quem configura.
await au('cofre_guardar', { nome: 'tce_usuario', valor: 'fulano-secreto' });
assert.deepEqual((await au('cofre_obter')).itens.map((x) => [x.nome, x.final]), [['tce_usuario', 'reto']]);
assert.ok(!JSON.stringify((await db.doc('labChaves/org1__cofre').get()).data()).includes('fulano-secreto'), 'cifrado');
const WEB = {
    tipo: 'web', dominios: ['127.0.0.1'], entradas: [{ nome: 'cnpj', rotulo: 'CNPJ', padrao: '00.000.000/0001-00' }],
    passos: [
        { tipo: 'abrir', url: `${BASE}/login`, metodo: 'POST', campos: { usuario: '{{cofre.tce_usuario}}' } },
        { tipo: 'abrir', url: `${BASE}/dados?cnpj={{cnpj}}` },
        { tipo: 'extrair', inicio: 'Situação:', fim: 'Usuário' },
        { tipo: 'resultado', texto: 'Situação no TCE: {{trecho}} ({{pagina}})' },
    ],
};
await como('usa@teste.dev');
await recusa(au('script_salvar', { nome: 'x', versao: WEB }), /Escrever scripts/);
await como('escreve@teste.dev');
await recusa(au('script_salvar', { nome: 'Ruim', versao: { ...WEB, passos: [{ tipo: 'resultado', texto: '{{cofre.tce_usuario}}' }] } }), /cofre/);
await recusa(au('script_salvar', { nome: 'Ruim', versao: { ...WEB, dominios: ['outro.gov.br'] } }), /não está na lista/);
const S1 = (await au('script_salvar', { nome: 'Situação no TCE', descricao: 'Consulta a situação pelo CNPJ', versao: WEB })).script;
r = await au('script_testar', { id: S1.id, entradas: { cnpj: '11.222.333/0001-44' } });
assert.match(r.texto, /^Situação no TCE: REGULAR/);
assert.ok(!r.texto.includes('fulano-secreto') && !JSON.stringify(r.trilha).includes('fulano-secreto'), 'credencial nunca volta');
assert.ok(recebidos.some((x) => x.caminho === '/dados' && /cnpj=11.222.333%2F0001-44/.test(x.busca) && /sessao=abc123/.test(x.cookie)), 'cookie do login e entrada codificada');
await recusa(au('script_publicar', { id: S1.id }), /publica scripts/);
await como('usa@teste.dev');
await recusa(au('script_rodar', { id: S1.id }), /não tem versão publicada/);
await como('admin@teste.dev');
assert.equal((await au('script_publicar', { id: S1.id })).versao, 1);
await como('usa@teste.dev');
r = await au('script_rodar', { id: S1.id, entradas: {} });
assert.match(r.texto, /REGULAR/);
assert.ok(recebidos.some((x) => /cnpj=00.000.000%2F0001-00/.test(x.busca)), 'valor padrão da entrada');
assert.equal((await auditoria('LABORATORIO_SCRIPT_PUBLICADO')).length, 1);

// 9) Script na automação: o resultado vira contexto (sem a credencial); 3 falhas seguidas pausam.
await como('admin@teste.dev');
await au('auto_salvar', { automacao: { ...nova({ modo: 'propor', pedido: 'Resuma a situação', script: S1.id }), id: A1.id } });
r = await au('auto_rodar', { id: A1.id });
e = (await execs(A1.id))[0];
assert.equal(e.script.nome, 'Situação no TCE');
let tp = (await turnoDe(e.conversa)).t.pergunta;
assert.match(tp, /Resultado do script «Situação no TCE»[\s\S]*REGULAR/);
assert.ok(!tp.includes('fulano-secreto'));
await como('escreve@teste.dev');
const S2 = (await au('script_salvar', { nome: 'Site fora do ar', versao: { tipo: 'web', dominios: ['127.0.0.1'], passos: [{ tipo: 'abrir', url: `${BASE}/quebrado` }] } })).script;
await como('admin@teste.dev');
await au('script_publicar', { id: S2.id });
await au('auto_salvar', { automacao: { ...nova({ script: S2.id }), id: A1.id } });
for (let i = 0; i < 3; i++) r = await au('auto_rodar', { id: A1.id }).catch((x) => ({ erro: x.message }));
let a1 = (await db.doc(`labAutomacoes/${A1.id}`).get()).data();
assert.match(a1.pausada?.motivo || '', /3 execuções seguidas falharam/);
assert.ok((await avisos(usa)).some((x) => /pausada/.test(x.title)));
await recusa(au('auto_rodar', { id: A1.id }), /pausada/);
await au('auto_retomar', { id: A1.id });
await au('auto_salvar', { automacao: { ...nova({ script: '' }), id: A1.id } });
const versoes = await au('script_versoes', { id: S1.id });
assert.equal(versoes.versoes[0].n, 1);

// 10) Conector de PC: desligado recusa; pareamento; aprovação; execução; desfazer; sensível; vencido; token; revogação.
await como('usa@teste.dev');
await recusa(au('pc_codigo'), /desligado/);
await como('admin@teste.dev');
await au('pc_config', { ligado: true });
await como('usa@teste.dev');
const cod = await au('pc_codigo');
assert.match(cod.codigo, /^[A-HJ-NP-Z2-9]{8}$/);
assert.equal(cod.endereco, `http://127.0.0.1:5001/${PROJ}/southamerica-east1/laboratorioPC`);
const dir = await mkdtemp(path.join(os.tmpdir(), 'conector-'));
const trabalho = path.join(dir, 'trabalho');
await mkdir(path.join(trabalho, 'Entrada'), { recursive: true });
await writeFile(path.join(trabalho, 'Entrada', 'oficio.txt'), 'Ofício 12/2026: pedido de informações.');
await writeFile(path.join(trabalho, 'Entrada', '.env'), 'SENHA=123');
const CONECTOR = new URL('../public/laboratorio/conector-pc.mjs', import.meta.url).pathname;
const cfgPC = path.join(dir, 'cfg.json');
const conector = (...a) => run(process.execPath, [CONECTOR, ...a, '--config', cfgPC], { timeout: 60_000 }).then((x) => x.stdout + x.stderr, (x) => `${x.stdout}${x.stderr}[saiu ${x.code}]`);
let saida = await conector('parear', cod.codigo, '--servidor', cod.endereco, '--nome', 'PC da sala');
assert.match(saida, /Pareado como "PC da sala"/);
assert.match(await conector('parear', cod.codigo, '--servidor', cod.endereco), /vencido ou já usado/);
await conector('pastas', 'adicionar', trabalho);
assert.match(await conector('pastas', 'adicionar', os.homedir()), /ampla ou protegida/);
const dispId = JSON.parse(await readFile(cfgPC, 'utf8')).dispositivo;
assert.equal((await db.doc(`labDispositivos/${dispId}`).get()).data().token_hash.length, 64, 'só o hash do token');
await como('escreve@teste.dev');
await recusa(au('script_salvar', { nome: 'Fora', versao: { tipo: 'pc', passos: [{ tipo: 'ler', arquivo: '../segredo.txt' }] } }), /\.\./);
const PC = { tipo: 'pc', dominios: ['127.0.0.1'], passos: [
    { tipo: 'listar', pasta: 'Entrada' }, { tipo: 'ler', arquivo: 'Entrada/oficio.txt' }, { tipo: 'criar_pasta', pasta: 'Arquivo' },
    { tipo: 'mover', de: 'Entrada/oficio.txt', para: 'Arquivo' }, { tipo: 'abrir', url: `${BASE}/intranet` }, { tipo: 'extrair', inicio: 'Ramal:' }, { tipo: 'resultado', texto: 'Ramal {{trecho}}' },
] };
const S3 = (await au('script_salvar', { nome: 'Arquivar ofícios', versao: PC })).script;
const S4 = (await au('script_salvar', { nome: 'Ler o .env', versao: { tipo: 'pc', passos: [{ tipo: 'ler', arquivo: 'Entrada/.env' }] } })).script;
await como('admin@teste.dev');
await au('script_publicar', { id: S3.id });
await au('script_publicar', { id: S4.id });
await como('usa@teste.dev');
r = await au('script_rodar', { id: S3.id });
assert.deepEqual([r.pc, r.situacao, r.dispositivo], [true, 'aguardando', 'PC da sala']);
assert.match(await conector('--uma-vez'), /Conector de PC/);
assert.deepEqual(await readdir(path.join(trabalho, 'Entrada')), ['.env', 'oficio.txt'], 'nada muda antes de aprovar');
// (a aprovação deste comando é feita pela tela, no item 11)
const cmd1 = r.comando;

// Sensível e vencido.
r = await au('script_rodar', { id: S4.id });
assert.equal(r.situacao, 'na_fila');
const cmdEnv = r.comando;
r = await au('script_rodar', { id: S4.id });
await db.doc(`labDispositivos/${dispId}/comandos/${r.comando}`).update({ expira_em: Date.now() - 1 });
await conector('--uma-vez');
let pc = await au('pc_meus');
const cmdDe = (id) => pc.dispositivos[0].comandos.find((c) => c.id === id);
assert.equal(cmdDe(cmdEnv).situacao, 'falhou');
assert.match(cmdDe(cmdEnv).erro, /sensível/);
assert.equal(cmdDe(r.comando).situacao, 'cancelado');
// Token errado.
const bom = JSON.parse(await readFile(cfgPC, 'utf8'));
await writeFile(cfgPC, JSON.stringify({ ...bom, token: 'errado' }));
assert.match(await conector('--uma-vez'), /não pareado ou revogado/);
await writeFile(cfgPC, JSON.stringify(bom));

// 11) Telas: aprovar pela tela e ver o resultado; desfazer; configuração no painel; celular.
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
const foto = async (page, nome) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/laboratorio-automacoes-${nome}.png`, fullPage: true }); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(page, 'usa@teste.dev', '/Organization?id=org1&tab=assistente');
    await page.getByRole('tab', { name: 'Automações', exact: true }).click();
    await page.getByRole('heading', { name: 'Anotar consultas' }).waitFor();
    await foto(page, 'minhas');
    // Os computadores ficam só em Perfil › Meus computadores (atalho no alto das Automações).
    assert.equal(await page.getByRole('tab', { name: 'Meus computadores' }).count(), 0);
    await page.getByRole('button', { name: 'Perfil › Meus computadores' }).click();
    await page.waitForURL(/\/Profile\?orgao=org1#meus-computadores/);
    await page.getByText('1 aguardando aprovação').waitFor();
    await foto(page, 'computadores');
    await page.locator(`[data-comando="${cmd1}"]`).getByRole('button', { name: 'Aprovar só desta vez' }).click();
    await page.getByText('Aprovado só desta vez.').waitFor();
    saida = await conector('--uma-vez');
    assert.match(saida, /Concluído/);
    assert.deepEqual(await readdir(path.join(trabalho, 'Arquivo')), ['oficio.txt']);
    await page.locator(`[data-comando="${cmd1}"]`).getByText('Concluído').waitFor({ timeout: 40_000 });
    await page.locator(`[data-comando="${cmd1}"]`).getByText('Resultado', { exact: true }).click();
    await page.locator(`[data-comando="${cmd1}"]`).getByText(/Ofício 12\/2026/).waitFor();
    await page.locator(`[data-comando="${cmd1}"]`).getByText(/Ramal 4321/).waitFor();
    await foto(page, 'comando-concluido');
    await page.locator(`[data-comando="${cmd1}"]`).getByRole('button', { name: 'Desfazer' }).click();
    await page.getByText('Desfazer enviado ao computador.').waitFor();
    await conector('--uma-vez');
    assert.deepEqual(await readdir(path.join(trabalho, 'Entrada')), ['.env', 'oficio.txt'], 'desfeito: voltou para Entrada');
    assert.ok((await auditoria('LABORATORIO_PC_COMANDO')).length >= 3);

    await page.goto(`${SITE}/Organization?id=org1&tab=assistente`);
    await page.getByRole('tab', { name: 'Automações', exact: true }).click();
    await page.getByRole('tab', { name: 'Scripts' }).click();
    await page.getByRole('heading', { name: 'Situação no TCE' }).waitFor();
    await page.locator('li', { has: page.getByRole('heading', { name: 'Situação no TCE' }) }).getByRole('button', { name: 'Rodar' }).click();
    await page.getByLabel('CNPJ').fill('99.888.777/0001-66');
    await page.getByRole('dialog').getByRole('button', { name: 'Rodar' }).click();
    await page.getByRole('dialog').getByText(/Situação no TCE: REGULAR/).waitFor();
    await foto(page, 'script-rodado');

    const cel = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light', deviceScaleFactor: 2 });
    await entrar(cel, 'usa@teste.dev', '/Organization?id=org1&tab=assistente');
    await cel.getByRole('tab', { name: 'Automações', exact: true }).click();
    await cel.getByRole('heading', { name: 'Anotar consultas' }).waitFor();
    await foto(cel, 'celular');
    assert.ok(await cel.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sem rolagem lateral no celular');

    const adm = await browser.newPage({ viewport: { width: 1366, height: 900 }, colorScheme: 'dark', deviceScaleFactor: 2 });
    // Computadores do órgão saíram do Laboratório para o Painel Administrativo.
    await entrar(adm, 'admin@teste.dev', '/Organization?id=org1&tab=admin&secao=computadores');
    await adm.getByRole('heading', { name: 'Conector de PC' }).waitFor();
    await adm.getByText('PC da sala').waitFor();
    await foto(adm, 'painel-computadores-escuro');
    await adm.goto(`${SITE}/Organization?id=org1&tab=admin&secao=laboratorio&aba=automacao`);
    await adm.waitForURL(/secao=automacoes_assistente/);
    await adm.getByRole('heading', { name: 'Ações automáticas' }).waitFor();
    await adm.getByRole('button', { name: 'Nova ação automática' }).click();
    await adm.locator('#auto-nome').fill('Triagem diária');
    await adm.locator('#auto-pedido').fill('Liste as consultas pendentes');
    await adm.locator('#auto-resp').selectOption({ label: 'Usa Lotada' });
    await adm.getByLabel('Executar tudo', { exact: false }).check();
    await adm.getByText(/não liberou ações irreversíveis/).waitFor();
    await foto(adm, 'editor-escuro');
    await adm.getByLabel('Só propor', { exact: false }).check();
    await adm.getByRole('button', { name: 'Salvar', exact: true }).click();
    await adm.getByText('Ação automática salva.').waitFor();
    await adm.getByRole('button', { name: 'Fechar' }).click();
    await adm.getByRole('heading', { name: 'Triagem diária' }).waitFor();
    await foto(adm, 'config-escuro');
} catch (err) {
    for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: `${SHOTS}/falha-${i}.png`, fullPage: true }).catch(() => undefined);
    throw err;
} finally {
    await browser.close();
}

// 12) Revogar corta o computador; quem não é dona não decide comandos.
await como('outra@teste.dev');
await recusa(au('pc_decidir', { dispositivo: dispId, comando: cmd1, decisao: 'recusar' }), /não encontrado/);
await como('usa@teste.dev');
await au('pc_revogar', { dispositivo: dispId });
assert.match(await conector('--uma-vez'), /não pareado ou revogado[\s\S]*saiu 2/);
assert.equal((await auditoria('LABORATORIO_PC_REVOGADO')).length, 1);
servidor.close();
console.log('E2E Laboratório (etapa 14): ok');
process.exit(0);
