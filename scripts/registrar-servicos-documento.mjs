// Grava os endereços dos serviços de documento em platformConfig/servicosDocumento
// (lidos pelas Functions, docs/SERVICOS_DOCUMENTOS.md). Roda no workflow "Serviços de documento".
// Variáveis: FIREBASE_SERVICE_ACCOUNT (JSON), URL_CONVERSAO, URL_OCR, URL_LANGUAGETOOL, URL_IA_LOCAL, VERSAO.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
const admin = req('firebase-admin');

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!sa.project_id) throw new Error('FIREBASE_SERVICE_ACCOUNT ausente');
admin.initializeApp({ credential: admin.credential.cert(sa), projectId: sa.project_id });

const urls = {};
for (const [nome, v] of [['conversao', process.env.URL_CONVERSAO], ['ocr', process.env.URL_OCR], ['languagetool', process.env.URL_LANGUAGETOOL], ['ia_local', process.env.URL_IA_LOCAL]]) {
    if (/^https:\/\/[a-z0-9.-]+\.run\.app\/?$/.test(String(v || ''))) urls[nome] = String(v).replace(/\/$/, '');
}
await admin.firestore().collection('platformConfig').doc('servicosDocumento')
    .set({ urls, versao: process.env.VERSAO || null, atualizado_em: new Date().toISOString() }, { merge: true });
console.log('Endereços gravados:', Object.keys(urls).join(', ') || 'nenhum');
