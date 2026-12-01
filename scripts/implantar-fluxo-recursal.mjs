// Implanta e liga o Fluxo Recursal num órgão existente, pelo mesmo caminho da tela.
// Roda pelo workflow "Implantar Fluxo Recursal" (workflow_dispatch), com a conta de serviço do deploy.
//
//   MODO=inspecionar  só lê e mostra a estrutura do órgão (contagens e nomes de unidades e
//                     atribuições; nenhum e-mail ou nome de pessoa). Padrão.
//   MODO=aplicar      faz, sem apagar nem sobrescrever nada:
//     1. liga o Processo Eletrônico, se estiver desligado;
//     2. implanta o modelo "Fluxo Recursal (Procuradoria de Recursos)" da biblioteca
//        (aplicarPropostaRito): unidades casadas pelo nome com as que existem, rito e tipo
//        "Caso recursal". Pula se o tipo já existe;
//     3. lota os membros atuais nas unidades do rito pela atribuição que já têm no órgão,
//        acrescentando lotações (as que existem ficam como estão);
//     4. salva a configuração do módulo (ligado, só pelo painel, documentos ligados).
//
// As chamadas 1, 2 e 4 vão às Cloud Functions como o criador do órgão (token próprio,
// gerado pela conta de serviço), com todas as validações do servidor; a 3 grava as
// lotações pelo Admin SDK, só acrescentando. Tudo entra na auditoria do órgão.
//
// Variáveis: ORG_NOME (padrão PROCREC), MODO, FIREBASE_SERVICE_ACCOUNT (JSON), FIREBASE_API_KEY.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const raiz = createRequire(new URL('../package.json', import.meta.url));
const admin = req('firebase-admin');
const { initializeApp } = raiz('firebase/app');
const { getAuth, signInWithCustomToken, connectAuthEmulator } = raiz('firebase/auth');
const { getFunctions, httpsCallable, connectFunctionsEmulator } = raiz('firebase/functions');
const { bibliotecaDeModelos } = await import('../src/lib/bibliotecaRitos.js');
const { vincularProposta, montarPayload } = await import('../src/lib/propostaRito.js');
const { configInicial } = await import('../src/lib/fluxoRecursal.js');

const ORG_NOME = process.env.ORG_NOME || 'PROCREC';
const MODO = process.env.MODO === 'aplicar' ? 'aplicar' : 'inspecionar';
// Nos emuladores (teste do próprio script): sem conta de serviço, projeto demo-sigo.
const EMULADOR = !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
const sa = EMULADOR ? { project_id: 'demo-sigo' } : JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!sa.project_id) throw new Error('FIREBASE_SERVICE_ACCOUNT ausente');
admin.initializeApp(EMULADOR ? { projectId: sa.project_id } : { credential: admin.credential.cert(sa), projectId: sa.project_id });
const db = admin.firestore();
const log = (...a) => console.log(...a);
const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Unidade do modelo ← atribuição que a pessoa já tem (texto livre do órgão), e a atribuição que o rito usa.
const DESTINOS = [
    { unidade: 'Secretaria', atribuicao: 'Servidor da Secretaria', casa: /secretari|servidor|analista|tecnic/ },
    { unidade: 'Promotores de Justiça', atribuicao: 'Promotor de Justiça', casa: /promotor/ },
    { unidade: 'Assessoria', atribuicao: 'Assessor', casa: /assessor/ },
    { unidade: 'Coordenação', atribuicao: 'Procuradora Coordenadora', casa: /coordena|procurador/ },
];

const orgs = (await db.collection('organizations').where('name', '==', ORG_NOME).get()).docs;
if (orgs.length !== 1) throw new Error(`Esperava 1 órgão com o nome ${ORG_NOME}; achei ${orgs.length}`);
const org = orgs[0];
const orgId = org.id;
const o = org.data();
const unidades = async () => (await db.collection('secUnidades').where('organization_id', '==', orgId).get()).docs;
const membros = (await db.collection('userOrganizations').where('organization_id', '==', orgId).get()).docs.map((d) => d.data()).filter((m) => m.active !== false);

// Atribuição de cada pessoa hoje: a das lotações (texto do órgão) e a função dada em Membros.
const atribuicoesDe = (uid, us) => us.flatMap((u) => (u.data().lotacoes || []).filter((l) => l.uid === uid && u.data().ativa !== false).map((l) => l.atribuicao || '')).filter(Boolean);

async function inspecionar() {
    const o = (await org.ref.get()).data();
    const us = await unidades();
    const tipos = (await db.collection('secTipos').where('organization_id', '==', orgId).get()).docs.filter((d) => d.data().excluido !== true);
    const ritos = (await db.collection('secRitos').where('organization_id', '==', orgId).get()).docs.filter((d) => d.data().excluido !== true);
    log(`Órgão ${ORG_NOME} (${orgId}). Processo Eletrônico: ${o.secretariaConfig?.enabled === true ? 'ligado' : 'desligado'}. Fluxo Recursal: ${o.fluxoRecursal?.ativo === true ? 'ligado' : 'não configurado ou desligado'}.`);
    log(`Membros ativos: ${membros.length} (${Object.entries(membros.reduce((a, m) => ({ ...a, [m.role]: (a[m.role] || 0) + 1 }), {})).map(([k, v]) => `${k}: ${v}`).join(', ')}).`);
    log(`Unidades (${us.length}):`);
    for (const u of us) {
        const l = u.data().lotacoes || [];
        const at = [...new Set(l.map((x) => x.atribuicao || '(sem atribuição)'))];
        log(`  - ${u.data().nome} [${u.data().sigla || ''}] ${u.data().ativa === false ? '(inativa) ' : ''}tipo ${u.data().tipo || '-'}: ${l.length} lotação(ões), ${l.filter((x) => x.gestor).length} gestor(es); atribuições: ${at.join(', ')}`);
    }
    log(`Tipos: ${tipos.map((t) => t.data().nome).join('; ') || '(nenhum)'}`);
    log(`Ritos: ${ritos.map((r) => r.data().nome).join('; ') || '(nenhum)'}`);
    const semLugar = membros.filter((m) => !DESTINOS.some((d) => atribuicoesDe(m.user_id, us).some((a) => d.casa.test(sem(a)))));
    log(`Membros sem atribuição reconhecida para o rito: ${semLugar.length} (funções: ${[...new Set(semLugar.map((m) => m.role))].join(', ') || '-'}).`);
}

async function aplicar() {
    const criador = o.created_by;
    if (!criador) throw new Error('Órgão sem created_by');
    const app = initializeApp({ apiKey: process.env.FIREBASE_API_KEY || 'demo', projectId: sa.project_id, authDomain: `${sa.project_id}.firebaseapp.com` });
    const auth = getAuth(app);
    const fns = getFunctions(app, 'southamerica-east1');
    if (EMULADOR) { connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true }); connectFunctionsEmulator(fns, '127.0.0.1', 5001); }
    await signInWithCustomToken(auth, await admin.auth().createCustomToken(criador));
    const cfg = (action, extra) => httpsCallable(fns, 'secretariaConfig', { timeout: 300000 })({ organizationId: orgId, action, ...extra }).then((r) => r.data);

    if (o.secretariaConfig?.enabled !== true) { await cfg('ativar', { enabled: true }); log('Processo Eletrônico ligado.'); }

    let estado = await cfg('estado');
    let tipo = (estado.tipos || []).find((t) => t.nome === 'Caso recursal' && (t.formulario?.campos || []).some((c) => c.id === 'processo_judicial'));
    if (!tipo) {
        const { id: _modelo, ...modelo } = bibliotecaDeModelos().find((m) => m.id === 'fluxo-recursal-mprs');
        const proposta = { exigir_tipo: false, ...vincularProposta(modelo, estado) };
        log(`Unidades do rito: ${modelo.fases.map((f) => f.unidade).filter((x, i, l) => l.indexOf(x) === i).join(', ')}; novas: ${proposta.unidades.map((u) => u.nome).join(', ') || 'nenhuma'}.`);
        const r = await cfg('aplicarPropostaRito', { proposta: montarPayload(proposta, { criar: true, nome: 'Caso recursal', sigla: 'CR', formulario: modelo.tipo, descricao: modelo.descricao }) });
        log(`Rito e tipo implantados (rito ${r.rito_id}, tipo ${r.tipo_id}).`);
        estado = await cfg('estado');
        tipo = estado.tipos.find((t) => t.id === r.tipo_id);
    } else log('Tipo "Caso recursal" já existe: implantação pulada.');

    // Lotações: só acrescenta. Cada membro vai à unidade do rito que casa com a atribuição que já tem.
    const us = await unidades();
    for (const d of DESTINOS) {
        const u = us.find((x) => sem(x.data().nome) === sem(d.unidade) && x.data().ativa !== false);
        if (!u) { log(`Unidade ${d.unidade} não encontrada: lotações puladas.`); continue; }
        const novos = membros.filter((m) => atribuicoesDe(m.user_id, us).some((a) => d.casa.test(sem(a))))
            .filter((m) => !(u.data().lotacoes || []).some((l) => l.uid === m.user_id));
        if (!novos.length) { log(`${d.unidade}: nada a acrescentar.`); continue; }
        await db.runTransaction(async (tx) => {
            const atual = (await tx.get(u.ref)).data();
            const lot = [...(atual.lotacoes || [])];
            for (const m of novos) if (!lot.some((l) => l.uid === m.user_id)) lot.push({ uid: m.user_id, atribuicao: d.atribuicao, ...(d.unidade === 'Coordenação' ? { gestor: true } : {}) });
            tx.update(u.ref, { lotacoes: lot, membros_uids: [...new Set([...(atual.membros_uids || []), ...novos.map((m) => m.user_id)])] });
        });
        log(`${d.unidade}: ${novos.length} lotação(ões) acrescentada(s) como "${d.atribuicao}".`);
    }

    estado = await cfg('estado');
    const atual = o.fluxoRecursal;
    const config = atual?.tipos?.includes(tipo.id) ? { ...atual, ativo: true } : { ...configInicial(estado, tipo.id), ativo: true, modo: 'painel', documentos: true };
    delete config.updated_at; delete config.updated_by;
    await cfg('salvarFluxoRecursal', { config });
    log(`Fluxo Recursal ligado (${config.colunas.length} colunas, modo ${config.modo}, documentos ${config.documentos ? 'ligados' : 'desligados'}).`);
}

await inspecionar();
if (MODO === 'aplicar') { await aplicar(); log('--- depois ---'); await inspecionar(); }
process.exit(0);
