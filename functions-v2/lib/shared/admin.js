"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.credential = exports.app = exports.initializeApp = void 0;
exports.firestore = firestore;
exports.auth = auth;
exports.storage = storage;
/**
 * Forma antiga do firebase-admin (`admin.firestore()`, `admin.firestore.FieldValue`, `admin.auth()`...) sobre a API
 * modular. O firebase-admin 14 retirou essa forma; o servidor inteiro e os scripts de teste a usam, então este
 * arquivo a mantém num lugar só. Código novo pode importar direto de `firebase-admin/firestore` e afins.
 * ponytail: camada de compatibilidade; some quando os arquivos passarem a importar a API modular.
 */
const app_1 = require("firebase-admin/app");
const fa = require("firebase-admin/auth");
const fs = require("firebase-admin/firestore");
const storage_1 = require("firebase-admin/storage");
exports.initializeApp = app_1.initializeApp;
exports.app = app_1.getApp;
exports.credential = { cert: app_1.cert, applicationDefault: app_1.applicationDefault };
function firestore() { return fs.getFirestore(); }
// eslint-disable-next-line @typescript-eslint/no-namespace
(function (firestore) {
    firestore.Timestamp = fs.Timestamp;
    firestore.FieldValue = fs.FieldValue;
    firestore.FieldPath = fs.FieldPath;
})(firestore || (exports.firestore = firestore = {}));
function auth() { return fa.getAuth(); }
function storage() { return (0, storage_1.getStorage)(); }
//# sourceMappingURL=admin.js.map