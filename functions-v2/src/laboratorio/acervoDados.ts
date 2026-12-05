import * as admin from 'firebase-admin';
import { gunzipSync, gzipSync } from 'zlib';
import { TextoEstruturado, limparTexto, termosDe } from '../shared/labAcervo';
import { extrairCampos, textoDosCampos } from '../shared/labCampos';
import { ConfigAcervoIA, Taxonomia, configIALimpa, taxonomiaLimpa } from '../shared/labAnalise';

/** Peças do acervo usadas pelo envio (acervo.ts) e pela IA (analise.ts). */

export const COL_DOCS = 'labDocs';
export const COL_COLECOES = 'labColecoes';
export const bucket = () => admin.storage().bucket();

/** Palavras de busca de um documento: metadados, nome do arquivo, texto e o que a análise preencheu. */
export const termosDoDoc = (d: { titulo?: string; descricao?: string; etiquetas?: string[]; nome?: string }, plano: string) =>
    // 6.74: os números achados por regra (processo, CNPJ) entram também só com os dígitos.
    termosDe([d.titulo, d.descricao, (d.etiquetas || []).join(' '), d.nome, textoDosCampos(extrairCampos(plano, d.titulo)), plano].filter(Boolean).join(' '));

export async function textoGuardado(arquivo: { texto_path?: string | null }): Promise<TextoEstruturado | null> {
    if (!arquivo?.texto_path) return null;
    const [buf] = await bucket().file(arquivo.texto_path).download();
    // 6.56: o PDF guardado linha por linha sai em leitura limpa (sem cabeçalho e rodapé, parágrafos, notas).
    return limparTexto(JSON.parse(gunzipSync(buf).toString('utf8')));
}

export async function guardarTexto(path: string, t: TextoEstruturado): Promise<void> {
    await bucket().file(path).save(gzipSync(Buffer.from(JSON.stringify(t), 'utf8')), { resumable: false, contentType: 'application/gzip' });
}

/** IA do acervo e taxonomia do órgão (labConfig/{orgId}.acervo_ia e .taxonomia). */
export async function lerIAdoAcervo(db: admin.firestore.Firestore, orgId: string): Promise<{ ia: ConfigAcervoIA; taxonomia: Taxonomia }> {
    const d = (await db.collection('labConfig').doc(orgId).get()).data() || {};
    return { ia: configIALimpa(d.acervo_ia), taxonomia: taxonomiaLimpa(d.taxonomia) };
}
