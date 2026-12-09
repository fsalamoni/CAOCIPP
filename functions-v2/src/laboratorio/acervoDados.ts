import * as admin from '../shared/admin';
import { gunzipSync, gzipSync } from 'zlib';
import { TextoEstruturado, limparTexto, termosDe } from '../shared/labAcervo';
import { extrairCampos, textoDosCampos } from '../shared/labCampos';
import { Alvo, Regra, classificarPorRegras, regrasLimpas } from '../shared/labRegras';
import { ConfigAcervoIA, Taxonomia, configIALimpa, taxonomiaLimpa } from '../shared/labAnalise';

/** Peças do acervo usadas pelo envio (acervo.ts) e pela IA (analise.ts). */

export const COL_DOCS = 'labDocs';
export const COL_COLECOES = 'labColecoes';
export const bucket = () => admin.storage().bucket();

/** Palavras de busca de um documento: metadados, nome do arquivo, texto e o que a análise preencheu. */
export const termosDoDoc = (d: { titulo?: string; descricao?: string; etiquetas?: string[]; nome?: string }, plano: string) =>
    // 6.75: os números achados por regra (processo, CNPJ) entram também só com os dígitos.
    termosDe([d.titulo, d.descricao, (d.etiquetas || []).join(' '), d.nome, textoDosCampos(extrairCampos(plano, d.titulo)), plano].filter(Boolean).join(' '));

/** O texto estruturado como foi gravado (JSON compactado com gzip), sem limpeza. */
export async function lerTextoBruto(path: string): Promise<TextoEstruturado> {
    const [buf] = await bucket().file(path).download();
    return JSON.parse(gunzipSync(buf).toString('utf8'));
}

export async function textoGuardado(arquivo: { texto_path?: string | null }): Promise<TextoEstruturado | null> {
    if (!arquivo?.texto_path) return null;
    // 6.56: o PDF guardado linha por linha sai em leitura limpa (sem cabeçalho e rodapé, parágrafos, notas).
    return limparTexto(await lerTextoBruto(arquivo.texto_path));
}

export async function guardarTexto(path: string, t: TextoEstruturado): Promise<void> {
    await bucket().file(path).save(gzipSync(Buffer.from(JSON.stringify(t), 'utf8')), { resumable: false, contentType: 'application/gzip' });
}

/** IA do acervo, taxonomia e regras de classificação do órgão (labConfig/{orgId}.acervo_ia, .taxonomia e .regras_classificacao). */
export async function lerIAdoAcervo(db: admin.firestore.Firestore, orgId: string): Promise<{ ia: ConfigAcervoIA; taxonomia: Taxonomia; regras: Regra[] }> {
    const d = (await db.collection('labConfig').doc(orgId).get()).data() || {};
    const taxonomia = taxonomiaLimpa(d.taxonomia);
    // Leitura tolerante: regra que deixou de valer (valor tirado da taxonomia) é ignorada, não derruba a tela.
    return { ia: configIALimpa(d.acervo_ia), taxonomia, regras: regrasLimpas(d.regras_classificacao, taxonomia, true) };
}

// 6.76: classificação por regra na entrada do documento. ponytail: a configuração fica 60 s na memória da instância
// para a leitura de uma pasta não reler labConfig a cada arquivo; salvar as regras limpa a desta instância.
const cacheRegras = new Map<string, { em: number; regras: Regra[]; taxonomia: Taxonomia }>();
export const esquecerRegras = (orgId: string) => cacheRegras.delete(orgId);
export async function classificacaoPorRegra(db: admin.firestore.Firestore, orgId: string, alvo: Alvo): Promise<{ classificacao?: Record<string, unknown> }> {
    let c = cacheRegras.get(orgId);
    if (!c || Date.now() - c.em > 60_000) {
        const { regras, taxonomia } = await lerIAdoAcervo(db, orgId);
        c = { em: Date.now(), regras, taxonomia };
        cacheRegras.set(orgId, c);
    }
    const r = classificarPorRegras(c.regras, alvo, c.taxonomia);
    return r ? { classificacao: { ...r.classificacao, por_regra: true, regra: r.regras, em: new Date() } } : {};
}
