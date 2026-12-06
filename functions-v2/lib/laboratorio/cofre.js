"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cofreAtual = void 0;
exports.cifrar = cifrar;
exports.decifrar = decifrar;
const crypto_1 = require("crypto");
const firestore_1 = require("firebase-admin/firestore");
let mestraBanco = null;
function mestraEnv() {
    const b = Buffer.from(String(process.env.LAB_CHAVE_MESTRA || ''), 'base64');
    return b.length === 32 ? b : null;
}
async function mestra(db, cofre) {
    if (cofre === 'env') {
        const b = mestraEnv();
        if (!b)
            throw new Error('LAB_CHAVE_MESTRA ausente ou inválida: a chave salva com ela não pode ser lida.');
        return b;
    }
    if (mestraBanco)
        return mestraBanco;
    const ref = db.collection('labCofre').doc('mestra');
    const valor = await db.runTransaction(async (tx) => {
        var _a;
        const s = await tx.get(ref);
        if (s.exists && ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.chave))
            return String(s.data().chave);
        const nova = (0, crypto_1.randomBytes)(32).toString('base64');
        tx.set(ref, { chave: nova, criada_em: firestore_1.FieldValue.serverTimestamp() });
        return nova;
    });
    mestraBanco = Buffer.from(valor, 'base64');
    return mestraBanco;
}
/** Cofre usado para gravar agora: o da variável, se existir. */
const cofreAtual = () => (mestraEnv() ? 'env' : 'banco');
exports.cofreAtual = cofreAtual;
async function cifrar(db, texto) {
    const cofre = (0, exports.cofreAtual)();
    const iv = (0, crypto_1.randomBytes)(12);
    const c = (0, crypto_1.createCipheriv)('aes-256-gcm', await mestra(db, cofre), iv);
    const dado = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return { cofre, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), dado: dado.toString('base64') };
}
async function decifrar(db, x) {
    try {
        const d = (0, crypto_1.createDecipheriv)('aes-256-gcm', await mestra(db, x.cofre), Buffer.from(x.iv, 'base64'), { authTagLength: 16 });
        d.setAuthTag(Buffer.from(x.tag, 'base64'));
        return Buffer.concat([d.update(Buffer.from(x.dado, 'base64')), d.final()]).toString('utf8');
    }
    catch (e) {
        // Etapa 15: chave-mestra trocada ou dado adulterado. Ocorrência de segurança (sem o dado).
        const { registrarOcorrencia } = await Promise.resolve().then(() => require('../platform/ocorrencias'));
        await registrarOcorrencia({ chave: `laboratorio:cifra:${x.cofre}`, categoria: 'seguranca', gravidade: 'alta', titulo: 'Laboratório: uma chave guardada não pôde ser decifrada', detalhe: `Cofre ${x.cofre}. A chave-mestra mudou ou o dado foi alterado. Guarde a chave de novo na tela de configuração.` });
        throw e;
    }
}
//# sourceMappingURL=cofre.js.map