// Anonimização das Consultas (functions-v2/src/security/anonymization.ts), nos emuladores:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-anonimizacao.mjs"
// O consulente e os dados pessoais saem do registro, do histórico (lista e subcoleção) e dos
// comentários; quem agiu e quando ficam; registro não elegível não é tocado.
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();
const ts = admin.firestore.FieldValue.serverTimestamp();

const uid = (await admin.auth().createUser({ email: 'anon@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Criadora' })).uid;
await db.doc(`users/${uid}`).set({ email: 'anon@teste.dev', full_name: 'Criadora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/organ').set({ name: 'Órgão da Anonimização', created_by: uid, retentionConfig: { anonymizeAfterDays: 30 } });
await db.doc(`userOrganizations/${uid}_organ`).set({ id: `${uid}_organ`, user_id: uid, organization_id: 'organ', role: 'creator', active: true, user_name: 'Criadora', joined_at: agora });
const entrada = { date: '01/02/2024', time: '10:00', user_id: uid, user_name: 'Criadora', action: 'Alterou Consulente de "João Pedro Almeida" para "Joao Pedro Almeida", CPF 123.456.789-09' };
const base = { organization_id: 'organ', subject: 'Consulta', matter_object: 'Pedido de João Pedro Almeida, joao@exemplo.com', created_at: ts, updated_at: ts };
await db.doc('processes/an1').set({ ...base, process_number: '1/2024', consultant: 'João Pedro Almeida', archived_date: '2024-03-01', activity_log: [entrada] });
await db.doc('processes/an1/history/h1').set({ ...entrada, created_at: ts });
await db.doc('processes/an1/comments/c1').set({ text: 'Liguei para João Pedro Almeida no (51) 99999-1234', author_id: uid, author_name: 'Criadora', mentioned_user_ids: [], created_at: ts });
await db.doc('processes/an2').set({ ...base, process_number: '2/2026', consultant: 'João Pedro Almeida', activity_log: [entrada] });

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    const r = await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'anon@teste.dev', 'segredo123');
        const s = await import('/src/services/functionsService.js');
        const previa = await s.previewAnonymization({ organizationId: 'organ' });
        return { previa, feito: await s.runAnonymization({ organizationId: 'organ', ids: ['an1', 'an2'] }) };
    });
    assert.deepEqual(r.previa.items.map((i) => i.id), ['an1'], 'só o arquivado há mais tempo que o prazo');
    assert.equal(r.feito.anonymizedCount, 1);

    const p = (await db.doc('processes/an1').get()).data();
    const h = (await db.doc('processes/an1/history/h1').get()).data();
    const c = (await db.doc('processes/an1/comments/c1').get()).data();
    const tudo = JSON.stringify([p, h, c]);
    for (const dado of ['João Pedro Almeida', '123.456.789-09', 'joao@exemplo.com', '99999-1234']) assert.ok(!tudo.includes(dado), `${dado} saiu`);
    assert.equal(p.consultant, 'Consulente anonimizado (LGPD)');
    assert.equal(p.activity_log[0].user_name, 'Criadora');
    assert.equal(p.activity_log[0].date, '01/02/2024');
    assert.equal(h.user_name, 'Criadora');
    assert.ok(h.created_at?.toDate, 'a data do histórico continua sendo data');
    assert.equal(c.author_name, 'Criadora');
    assert.match(c.text, /^Liguei para \[nome removido\]/);
    console.log('ok: registro, histórico e comentários sem o consulente e sem dados pessoais; quem agiu e quando ficaram');

    assert.equal((await db.doc('processes/an2').get()).data().consultant, 'João Pedro Almeida');
    console.log('ok: registro não arquivado não é tocado');
    console.log('\ntudo certo');
} finally {
    await browser.close();
}
