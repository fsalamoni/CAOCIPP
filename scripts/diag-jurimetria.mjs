// Diagnóstico SÓ DE LEITURA (temporário): por que a Jurimetria sumiu do menu.
// Mostra a flag global, o moduleConfig.jurimetria de cada órgão e as mudanças recentes
// na auditoria. Nada de e-mail ou nome de pessoa; nada é gravado.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('./lib/shared/admin.js');
const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
admin.initializeApp({ credential: admin.credential.cert(sa), projectId: sa.project_id });
const db = admin.firestore();
const ts = (t) => (t?.toDate ? t.toDate().toISOString() : t || null);

const flags = (await db.collection('platformConfig').doc('featureFlags').get()).data() || {};
console.log('FLAGS', JSON.stringify(flags.flags || {}), 'updated_at', ts(flags.updated_at));

const orgs = await db.collection('organizations').get();
for (const d of orgs.docs) {
    const o = d.data();
    const juris = (await db.collection('juris').where('organization_id', '==', d.id).count().get()).data().count;
    console.log('ORG', d.id, JSON.stringify(o.name), 'moduleConfig?', !!o.moduleConfig,
        'jurimetria', JSON.stringify(o.moduleConfig?.jurimetria ?? null), 'juris', juris);
}

const desde = admin.firestore.Timestamp.fromDate(new Date('2026-12-01T00:00:00Z'));
const logs = await db.collection('auditLogs').where('timestamp', '>=', desde).orderBy('timestamp', 'desc').limit(5000).get();
for (const l of logs.docs) {
    const a = l.data();
    const campos = a.details?.fields_updated || [];
    const flag = a.action === 'SET_FEATURE_FLAG';
    const modulo = a.action === 'UPDATE_ORGANIZATION' && campos.some((c) => String(c).startsWith('moduleConfig'));
    if (flag || modulo) console.log('AUDIT', ts(a.timestamp), a.action, a.organization_id || '-', JSON.stringify(flag ? a.details : campos));
}
console.log('auditLogs lidos', logs.size);
