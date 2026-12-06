import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { conteudoGravado } from '../shared/arquivo';
import { MAX_LINHAS_MALA, camposDoDoc, camposEmFalta, linhasDaMala, nomesDosArquivos, preencherDoc } from '../shared/malaDireta';
import { docParaTexto } from '../shared/documento';
import { podeAgir } from '../shared/secretaria';
import { COL, REGION, carregarContexto, exigirAuth, lerProcesso } from './context';
import { auditar } from './config';
import { MIME_DOCX } from './conversao';
import { preencherDocx } from './importarModelo';
import { lerConfigDocumento } from './autos';
import { entregar } from './arquivos';
import { docParaDocx } from './docxExportar';

const jszip = () => require('jszip') as typeof import('jszip');

interface Pedido {
    organizationId: string;
    /** previa: confere as linhas contra o modelo, sem gerar nada. gerar: ZIP com um Word por linha. */
    action: 'previa' | 'gerar' | 'processos';
    /** processos: números de processo a localizar (coluna "numero" da planilha). */
    numeros?: unknown;
    modelo_id?: string;
    /** Uma linha por documento: { coluna: valor } (planilha) ou os dados de cada processo. */
    linhas?: unknown;
    /** Papel timbrado de qual unidade (uma em que a pessoa está lotada); sem isso, o do órgão. */
    unidade_id?: string;
}

/**
 * Mala direta do Processo Eletrônico (docs/PROCESSO_ELETRONICO.md, "Mala direta"): um modelo e até 100 linhas
 * viram um documento do Word por linha, num ZIP, sem IA. Quem usa: qualquer pessoa ativa do órgão, a mesma regra
 * de abrir e baixar um modelo. A minuta dentro de cada processo é criada pela tela, com `secretariaDocumento`
 * (`criarMinuta`), que confere a posse de cada processo.
 */
export const secretariaMalaDireta = onCall<Pedido>({ region: REGION, memory: '1GiB', timeoutSeconds: 300 }, async (request) => {
    const auth = exigirAuth(request);
    const p = request.data || ({} as Pedido);
    const c = await carregarContexto(auth, p.organizationId);
    if (p.action === 'processos') {
        // Número de processo da planilha → processo, só os que a pessoa enxerga; os demais saem como "não encontrado".
        const numeros = [...new Set((Array.isArray(p.numeros) ? p.numeros : []).map((n) => String(n ?? '').trim()).filter(Boolean))].slice(0, MAX_LINHAS_MALA);
        const achados: Array<{ numero: string; id?: string; posse?: boolean }> = [];
        for (const numero of numeros) {
            const s = await c.db.collection(COL.processos).where('organization_id', '==', c.orgId).where('numero', '==', numero).limit(1).get();
            const d = s.docs[0];
            try {
                if (!d || d.data().status === 'excluido') throw new Error('fora');
                const { data } = await lerProcesso(c, d.id);
                achados.push({ numero, id: d.id, posse: podeAgir(data as never, c.ctx) });
            } catch { achados.push({ numero }); }
        }
        return { processos: achados };
    }
    if (p.action !== 'previa' && p.action !== 'gerar') throw new HttpsError('invalid-argument', 'Ação inválida');
    const m = (await c.db.collection(COL.modelos).doc(String(p.modelo_id || '_')).get()).data();
    if (!m || m.organization_id !== c.orgId || m.excluido === true) throw new HttpsError('not-found', 'Modelo não encontrado');
    const original = (m.formato || 'editor') !== 'editor';
    if (original && m.arquivo_mime !== MIME_DOCX) throw new HttpsError('failed-precondition', 'Modelo guardado em PDF não é preenchido: use um modelo do editor ou em Word.');
    let linhas: Array<Record<string, string>>;
    try { linhas = linhasDaMala(p.linhas); } catch (e) { throw new HttpsError('invalid-argument', (e as Error).message); }
    const conteudo = original ? null : conteudoGravado(m);
    if (!original && !conteudo) throw new HttpsError('failed-precondition', 'O modelo está vazio.');
    const nome = String(m.nome || 'Documento');
    const nomes = nomesDosArquivos(nome, linhas);

    if (p.action === 'previa') {
        // Modelo em Word: os campos só são lidos ao preencher; a prévia mostra o que a lista traz.
        const campos = conteudo ? camposDoDoc(conteudo) : null;
        return {
            modelo: { id: p.modelo_id, nome, formato: original ? 'docx' : 'editor' }, campos, maximo: MAX_LINHAS_MALA,
            linhas: linhas.map((l, i) => ({ arquivo: nomes[i], faltam: campos ? camposEmFalta(campos, l) : [] })),
            exemplo: conteudo ? docParaTexto(preencherDoc(conteudo, linhas[0])).slice(0, 1500) : null,
        };
    }

    const unidade = typeof p.unidade_id === 'string' && c.ctx.unidadeIds.includes(p.unidade_id) ? p.unidade_id : undefined;
    const zip = new (jszip())();
    if (original) {
        const [buf] = await admin.storage().bucket().file(String(m.storage_path)).download();
        for (let i = 0; i < linhas.length; i++) zip.file(nomes[i], await preencherDocx(buf, linhas[i]));
    } else {
        const cfg = await lerConfigDocumento(c.db, c.orgId, unidade);
        for (let i = 0; i < linhas.length; i++) zip.file(nomes[i], await docParaDocx(preencherDoc(conteudo!, linhas[i]), cfg, { titulo: nome }));
    }
    const saida = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    // O registro guarda o modelo e a quantidade; os dados das linhas não.
    await auditar(c.db, c.orgId, auth.uid, c.userName, 'SECRETARIA_MALA_DIRETA', { modelo_id: p.modelo_id, modelo: nome, documentos: linhas.length, destino: 'zip' });
    return { ...(await entregar(saida, `${nomes.length} documentos - ${nome}.zip`.replace(/[\\/:*?"<>|]+/g, '-'), 'application/zip', auth.uid)), documentos: linhas.length };
});
