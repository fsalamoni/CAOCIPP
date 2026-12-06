import * as admin from '../shared/admin';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';

/**
 * Cofre das chaves de IA do Laboratório (docs/LABORATORIO.md, "Chaves").
 *
 * AES-256-GCM. A chave-mestra vem, em ordem:
 *  1. `LAB_CHAVE_MESTRA` (32 bytes em base64), secret do GitHub que o deploy
 *     escreve no .env das Functions (mesmo caminho do EMAIL_API_KEY; o projeto
 *     não usa o Secret Manager porque um secret ausente derruba o deploy inteiro);
 *  2. sem ela, uma chave gerada uma vez e guardada em `labCofre/mestra`
 *     (coleção que nenhuma regra libera ao navegador).
 * Cada registro guarda de qual cofre veio, então ligar a variável depois não
 * estraga as chaves antigas: elas continuam lidas pelo cofre do banco até
 * serem salvas de novo.
 * ponytail: a opção 2 protege contra vazamento isolado de `labChaves` (exportação,
 * leitura indevida de uma coleção), não contra quem lê o banco inteiro; a 1 protege.
 */

export type Cofre = 'env' | 'banco';
export interface Cifrado { cofre: Cofre; iv: string; tag: string; dado: string }

let mestraBanco: Buffer | null = null;

function mestraEnv(): Buffer | null {
    const b = Buffer.from(String(process.env.LAB_CHAVE_MESTRA || ''), 'base64');
    return b.length === 32 ? b : null;
}

async function mestra(db: admin.firestore.Firestore, cofre: Cofre): Promise<Buffer> {
    if (cofre === 'env') {
        const b = mestraEnv();
        if (!b) throw new Error('LAB_CHAVE_MESTRA ausente ou inválida: a chave salva com ela não pode ser lida.');
        return b;
    }
    if (mestraBanco) return mestraBanco;
    const ref = db.collection('labCofre').doc('mestra');
    const valor = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (s.exists && s.data()?.chave) return String(s.data()!.chave);
        const nova = randomBytes(32).toString('base64');
        tx.set(ref, { chave: nova, criada_em: FieldValue.serverTimestamp() });
        return nova;
    });
    mestraBanco = Buffer.from(valor, 'base64');
    return mestraBanco;
}

/** Cofre usado para gravar agora: o da variável, se existir. */
export const cofreAtual = (): Cofre => (mestraEnv() ? 'env' : 'banco');

export async function cifrar(db: admin.firestore.Firestore, texto: string): Promise<Cifrado> {
    const cofre = cofreAtual();
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', await mestra(db, cofre), iv);
    const dado = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return { cofre, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), dado: dado.toString('base64') };
}

export async function decifrar(db: admin.firestore.Firestore, x: Cifrado): Promise<string> {
    try {
        const d = createDecipheriv('aes-256-gcm', await mestra(db, x.cofre), Buffer.from(x.iv, 'base64'), { authTagLength: 16 });
        d.setAuthTag(Buffer.from(x.tag, 'base64'));
        return Buffer.concat([d.update(Buffer.from(x.dado, 'base64')), d.final()]).toString('utf8');
    } catch (e) {
        // Etapa 15: chave-mestra trocada ou dado adulterado. Ocorrência de segurança (sem o dado).
        const { registrarOcorrencia } = await import('../platform/ocorrencias');
        await registrarOcorrencia({ chave: `laboratorio:cifra:${x.cofre}`, categoria: 'seguranca', gravidade: 'alta', titulo: 'Laboratório: uma chave guardada não pôde ser decifrada', detalhe: `Cofre ${x.cofre}. A chave-mestra mudou ou o dado foi alterado. Guarde a chave de novo na tela de configuração.` });
        throw e;
    }
}
