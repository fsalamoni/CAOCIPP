// E2E do calendário do órgão: vista Agenda e arquivo .ics, nos emuladores (auth, firestore, functions), com a tela:
//   sh scripts/vite-emulador.sh &
//   npx firebase emulators:exec --only auth,firestore,functions --project demo-sigo "node scripts/e2e-agenda.mjs"
// Confere: a Agenda lista por dia o que vence nos próximos 60 dias (e não o que passou); o .ics baixado tem
// um evento de dia inteiro por item, com número e tipo, sem o assunto da consulta.
import { createRequire } from 'module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = process.env.E2E_SITE || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS || '/tmp';
admin.initializeApp({ projectId: 'demo-sigo' });
const db = admin.firestore();
const agora = new Date().toISOString();
const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

await db.doc('platformConfig/featureFlags').set({ flags: { deadline_calendar: true } });
const uid = (await admin.auth().createUser({ email: 'ana@teste.dev', password: 'segredo123', emailVerified: true, displayName: 'Ana' })).uid;
await db.doc(`users/${uid}`).set({ email: 'ana@teste.dev', full_name: 'Ana Assessora', accepted_terms: true, terms_accepted_at: agora });
await db.doc('organizations/org1').set({ name: 'Órgão de Teste', created_by: uid });
await db.doc(`userOrganizations/${uid}_org1`).set({ id: `${uid}_org1`, user_id: uid, organization_id: 'org1', role: 'creator', active: true, user_name: 'Ana Assessora', joined_at: agora });
await db.doc('processes/c1').set({ organization_id: 'org1', process_number: '00001/2026', matter_object: 'Assunto sigiloso da consulta', status: 'Pendente', distribution_date: dia(5), created_at: agora, updated_at: agora });
await db.doc('processes/c2').set({ organization_id: 'org1', process_number: '00002/2026', matter_object: 'Antiga', status: 'Pendente', distribution_date: dia(-10), created_at: agora, updated_at: agora });
await db.doc('expedientes/e1').set({ organization_id: 'org1', expediente_number: 'EXP-9', subject: 'Ofício', status: 'Pendente', entry_date: dia(0), created_at: agora, updated_at: agora });

const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
    await page.goto(`${SITE}/`);
    await page.waitForLoadState('load');
    await page.evaluate(async () => {
        const cfg = await import('/src/config/firebase.js');
        const fonte = await (await fetch('/src/config/firebase.js')).text();
        const u = fonte.match(/from\s+["']([^"']*firebase_auth[^"']*)["']/)[1];
        const { signInWithEmailAndPassword } = await import(u);
        await signInWithEmailAndPassword(cfg.auth, 'ana@teste.dev', 'segredo123');
    });
    await page.goto(`${SITE}/Organization?id=org1&tab=calendar`);
    await page.getByRole('button', { name: 'Agenda', exact: true }).click({ timeout: 90000 });
    await page.getByText('Próximos 60 dias').waitFor();
    await page.getByText('00001/2026').waitFor({ timeout: 30000 });
    await page.getByText('EXP-9').waitFor();
    assert.equal(await page.getByText('00002/2026').count(), 0, 'o que já passou não entra na agenda');
    await page.getByText(/\(hoje\)/).waitFor();
    await page.screenshot({ path: `${SHOTS}/agenda.png` });
    console.log('ok 1: a Agenda lista os próximos 60 dias por dia, com hoje marcado');

    const [baixa] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '.ics' }).click()]);
    assert.equal(baixa.suggestedFilename(), 'sigo-proximos-60-dias.ics');
    const ics = fs.readFileSync(await baixa.path(), 'utf8');
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
    assert.match(ics, new RegExp(`DTSTART;VALUE=DATE:${dia(5).replace(/-/g, '')}`));
    assert.match(ics, /SUMMARY:Distribuição: 00001\/2026/);
    assert.match(ics, /DESCRIPTION:Consulta · Órgão de Teste/);
    assert.ok(!ics.includes('sigiloso'), 'o assunto não vai ao arquivo');
    console.log('ok 2: o .ics tem um evento de dia inteiro por item, com número e tipo, sem o assunto');

    await page.getByRole('button', { name: 'Mês', exact: true }).click();
    await page.getByRole('button', { name: 'Próximo mês' }).waitFor();
    console.log('ok 3: volta à grade do mês');
} finally {
    await browser.close();
}
process.exit(0);
