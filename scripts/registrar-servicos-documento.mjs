// Grava os endereços dos serviços de documento em platformConfig/servicosDocumento
// (lidos pelas Functions, docs/SERVICOS_DOCUMENTOS.md). Roda no workflow "Serviços de documento".
// Variáveis: FIREBASE_SERVICE_ACCOUNT (JSON), URL_CONVERSAO, URL_OCR, URL_LANGUAGETOOL, URL_IA_LOCAL, URL_LEGISLACAO (workflow Legislação), VERSAO.
// Grava com merge: um workflow só troca os endereços que traz.
import { createRequire } from 'module';
const req = createRequire(new URL('../functions-v2/package.json', import.meta.url));
// firebase-admin 13+ só expõe a API modular (sem admin.credential).
const { initializeApp, cert } = req('firebase-admin/app');
const { getFirestore } = req('firebase-admin/firestore');

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!sa.project_id) throw new Error('FIREBASE_SERVICE_ACCOUNT ausente');
initializeApp({ credential: cert(sa), projectId: sa.project_id });

const urls = {};
for (const [nome, v] of [['conversao', process.env.URL_CONVERSAO], ['ocr', process.env.URL_OCR], ['languagetool', process.env.URL_LANGUAGETOOL], ['ia_local', process.env.URL_IA_LOCAL], ['legislacao', process.env.URL_LEGISLACAO]]) {
    if (/^https:\/\/[a-z0-9.-]+\.run\.app\/?$/.test(String(v || ''))) urls[nome] = String(v).replace(/\/$/, '');
}
await getFirestore().collection('platformConfig').doc('servicosDocumento')
    .set({ urls, versao: process.env.VERSAO || null, atualizado_em: new Date().toISOString() }, { merge: true });
console.log('Endereços gravados:', Object.keys(urls).join(', ') || 'nenhum');
