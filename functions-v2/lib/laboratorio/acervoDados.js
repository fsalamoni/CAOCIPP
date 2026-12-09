"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.esquecerRegras = exports.termosDoDoc = exports.bucket = exports.COL_COLECOES = exports.COL_DOCS = void 0;
exports.lerTextoBruto = lerTextoBruto;
exports.textoGuardado = textoGuardado;
exports.guardarTexto = guardarTexto;
exports.lerIAdoAcervo = lerIAdoAcervo;
exports.classificacaoPorRegra = classificacaoPorRegra;
const admin = require("../shared/admin");
const zlib_1 = require("zlib");
const labAcervo_1 = require("../shared/labAcervo");
const labCampos_1 = require("../shared/labCampos");
const labRegras_1 = require("../shared/labRegras");
const labAnalise_1 = require("../shared/labAnalise");
/** Peças do acervo usadas pelo envio (acervo.ts) e pela IA (analise.ts). */
exports.COL_DOCS = 'labDocs';
exports.COL_COLECOES = 'labColecoes';
const bucket = () => admin.storage().bucket();
exports.bucket = bucket;
/** Palavras de busca de um documento: metadados, nome do arquivo, texto e o que a análise preencheu. */
const termosDoDoc = (d, plano) => 
// 6.75: os números achados por regra (processo, CNPJ) entram também só com os dígitos.
(0, labAcervo_1.termosDe)([d.titulo, d.descricao, (d.etiquetas || []).join(' '), d.nome, (0, labCampos_1.textoDosCampos)((0, labCampos_1.extrairCampos)(plano, d.titulo)), plano].filter(Boolean).join(' '));
exports.termosDoDoc = termosDoDoc;
/** O texto estruturado como foi gravado (JSON compactado com gzip), sem limpeza. */
async function lerTextoBruto(path) {
    const [buf] = await (0, exports.bucket)().file(path).download();
    return JSON.parse((0, zlib_1.gunzipSync)(buf).toString('utf8'));
}
async function textoGuardado(arquivo) {
    if (!(arquivo === null || arquivo === void 0 ? void 0 : arquivo.texto_path))
        return null;
    // 6.56: o PDF guardado linha por linha sai em leitura limpa (sem cabeçalho e rodapé, parágrafos, notas).
    return (0, labAcervo_1.limparTexto)(await lerTextoBruto(arquivo.texto_path));
}
async function guardarTexto(path, t) {
    await (0, exports.bucket)().file(path).save((0, zlib_1.gzipSync)(Buffer.from(JSON.stringify(t), 'utf8')), { resumable: false, contentType: 'application/gzip' });
}
/** IA do acervo, taxonomia e regras de classificação do órgão (labConfig/{orgId}.acervo_ia, .taxonomia e .regras_classificacao). */
async function lerIAdoAcervo(db, orgId) {
    const d = (await db.collection('labConfig').doc(orgId).get()).data() || {};
    const taxonomia = (0, labAnalise_1.taxonomiaLimpa)(d.taxonomia);
    // Leitura tolerante: regra que deixou de valer (valor tirado da taxonomia) é ignorada, não derruba a tela.
    return { ia: (0, labAnalise_1.configIALimpa)(d.acervo_ia), taxonomia, regras: (0, labRegras_1.regrasLimpas)(d.regras_classificacao, taxonomia, true) };
}
// 6.76: classificação por regra na entrada do documento. ponytail: a configuração fica 60 s na memória da instância
// para a leitura de uma pasta não reler labConfig a cada arquivo; salvar as regras limpa a desta instância.
const cacheRegras = new Map();
const esquecerRegras = (orgId) => cacheRegras.delete(orgId);
exports.esquecerRegras = esquecerRegras;
async function classificacaoPorRegra(db, orgId, alvo) {
    let c = cacheRegras.get(orgId);
    if (!c || Date.now() - c.em > 60000) {
        const { regras, taxonomia } = await lerIAdoAcervo(db, orgId);
        c = { em: Date.now(), regras, taxonomia };
        cacheRegras.set(orgId, c);
    }
    const r = (0, labRegras_1.classificarPorRegras)(c.regras, alvo, c.taxonomia);
    return r ? { classificacao: Object.assign(Object.assign({}, r.classificacao), { por_regra: true, regra: r.regras, em: new Date() }) } : {};
}
//# sourceMappingURL=acervoDados.js.map