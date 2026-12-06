/**
 * Forma antiga do firebase-admin (`admin.firestore()`, `admin.firestore.FieldValue`, `admin.auth()`...) sobre a API
 * modular. O firebase-admin 14 retirou essa forma; o servidor inteiro e os scripts de teste a usam, então este
 * arquivo a mantém num lugar só. Código novo pode importar direto de `firebase-admin/firestore` e afins.
 * ponytail: camada de compatibilidade; some quando os arquivos passarem a importar a API modular.
 */
import { applicationDefault, cert, getApp, initializeApp as iniciar } from 'firebase-admin/app';
import * as fa from 'firebase-admin/auth';
import * as fs from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export const initializeApp = iniciar;
export const app = getApp;
export const credential = { cert, applicationDefault };

export function firestore(): fs.Firestore { return fs.getFirestore(); }
// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace firestore {
    export type Firestore = fs.Firestore;
    export type DocumentData = fs.DocumentData;
    export type DocumentReference<T = fs.DocumentData> = fs.DocumentReference<T>;
    export type DocumentSnapshot<T = fs.DocumentData> = fs.DocumentSnapshot<T>;
    export type QueryDocumentSnapshot<T = fs.DocumentData> = fs.QueryDocumentSnapshot<T>;
    export type QuerySnapshot<T = fs.DocumentData> = fs.QuerySnapshot<T>;
    export type Query<T = fs.DocumentData> = fs.Query<T>;
    export type Transaction = fs.Transaction;
    export type WriteBatch = fs.WriteBatch;
    export type BulkWriter = fs.BulkWriter;
    export type Timestamp = fs.Timestamp;
    export const Timestamp = fs.Timestamp;
    export const FieldValue = fs.FieldValue;
    export const FieldPath = fs.FieldPath;
}

export function auth(): fa.Auth { return fa.getAuth(); }
// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace auth {
    export type UserRecord = fa.UserRecord;
}

export function storage() { return getStorage(); }
