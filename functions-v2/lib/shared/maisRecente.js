"use strict";
/**
 * Regra única das importações de planilha (docs/IMPORTACAO_DE_DADOS.md):
 * quando o mesmo registro aparece mais de uma vez — repetido no arquivo ou já
 * gravado no banco —, o ESTADO ATUAL é o da data mais recente, não o da última
 * planilha importada. Dado de data mais antiga, mesmo que chegue depois, entra
 * como histórico (fato anterior) e só completa campos vazios; nunca sobrescreve.
 *
 * Funções puras: cada importador diz qual é a chave e qual é a data do dado.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.dataComparavel = dataComparavel;
exports.dataMaisRecente = dataMaisRecente;
exports.compararComAtual = compararComAtual;
exports.agruparPorMaisRecente = agruparPorMaisRecente;
exports.soLacunas = soLacunas;
exports.textoDoFato = textoDoFato;
exports.decidirLinha = decidirLinha;
exports.mensagemDaRegra = mensagemDaRegra;
exports.dataBr = dataBr;
/** Data no formato comparável AAAA-MM-DD, ou '' quando não há data válida. */
function dataComparavel(v) {
    if (v === null || v === undefined || v === '')
        return '';
    if (v instanceof Date)
        return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
    if (typeof v === 'object' && typeof v.toDate === 'function') {
        return dataComparavel(v.toDate());
    }
    const s = String(v).trim();
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso)
        return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (br)
        return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
    return '';
}
/** A mais recente entre várias datas (as vazias ou inválidas não contam). */
function dataMaisRecente(...valores) {
    let max = '';
    for (const v of valores) {
        const d = dataComparavel(v);
        if (d > max)
            max = d;
    }
    return max;
}
/**
 * A data do dado que chega comparada com a do que já está gravado.
 * Sem data não prevalece sobre o que tem data; com data prevalece sobre o que não tem.
 */
function compararComAtual(entrada, atual) {
    const e = dataComparavel(entrada);
    const a = dataComparavel(atual);
    if (e === a)
        return 'mesma_data';
    if (!e)
        return 'mais_antiga';
    if (!a)
        return 'mais_recente';
    return e > a ? 'mais_recente' : 'mais_antiga';
}
/**
 * Agrupa os itens pela chave e, em cada grupo, escolhe o de data mais recente
 * como `atual`. Empate de data: vale o que vem por último no arquivo (a linha
 * mais abaixo costuma ser a atualização). `anteriores` vem do mais recente para
 * o mais antigo. Itens sem chave ficam sozinhos (um grupo cada), na ordem original.
 */
function agruparPorMaisRecente(itens, chave, data) {
    const grupos = new Map();
    const ordem = [];
    for (const item of itens) {
        const k = chave(item);
        if (!k) {
            ordem.push(item);
            continue;
        }
        const g = grupos.get(k);
        if (g)
            g.push(item);
        else {
            grupos.set(k, [item]);
            ordem.push(k);
        }
    }
    return ordem.map((o) => {
        if (typeof o !== 'string')
            return { atual: o, anteriores: [] };
        const g = grupos.get(o);
        // Ordena do mais recente para o mais antigo; no empate, o último do arquivo primeiro.
        const ordenados = g
            .map((item, i) => ({ item, i, d: dataComparavel(data(item)) }))
            .sort((x, y) => (x.d === y.d ? y.i - x.i : x.d < y.d ? 1 : -1))
            .map((x) => x.item);
        return { atual: ordenados[0], anteriores: ordenados.slice(1) };
    });
}
/**
 * Patch de um dado mais antigo sobre o registro atual: só os campos VAZIOS no
 * registro recebem o valor (nada se perde, nada é sobrescrito).
 */
function soLacunas(atual, entrada, campos) {
    const patch = {};
    const vazio = (v) => v === null || v === undefined || String(v).trim() === '';
    for (const c of campos) {
        if (vazio(atual[c]) && !vazio(entrada[c]))
            patch[c] = entrada[c];
    }
    return patch;
}
/**
 * Texto do fato anterior para o histórico do registro: de onde veio, a data e
 * os valores que ele trazia. O texto é estável (sem hora), para que reimportar
 * a mesma planilha reconheça o fato já registrado e não o repita.
 */
function textoDoFato(origem, data, campos) {
    const partes = campos
        .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
        .map(([k, v]) => `${k}: ${String(v).trim()}`);
    return `Fato anterior (${origem}, data ${dataBr(data)}): ${partes.join('; ') || 'sem outros dados'}`.slice(0, 2000);
}
/**
 * Decide o que fazer com uma linha de planilha diante do registro atual (do
 * banco ou gravado antes na mesma importação). Usada pelos importadores que
 * gravam a linha inteira (Consultas, Expedientes, Parcerias).
 * - sem registro: cria;
 * - linha de data mais recente ou igual: a linha vale (como sempre foi), e os
 *   valores que ela substitui de data anterior ficam como fato no histórico;
 * - linha de data mais antiga: só completa campos vazios e o que ela trazia de
 *   diferente fica como fato anterior no histórico.
 */
function decidirLinha(atual, entrada, opts) {
    if (!atual)
        return { modo: 'criar', comparacao: null, patch: entrada, fato: '' };
    const campos = Object.keys(opts.rotulos);
    const dataEntrada = dataMaisRecente(...opts.camposData.map((c) => entrada[c]));
    const dataAtual = dataMaisRecente(...opts.camposData.map((c) => atual[c]));
    const comparacao = compararComAtual(dataEntrada, dataAtual);
    const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
    const diferentes = campos.filter((c) => txt(entrada[c]) !== '' && txt(atual[c]) !== '' && txt(entrada[c]) !== txt(atual[c]));
    if (comparacao === 'mais_antiga') {
        return {
            modo: 'lacunas',
            comparacao,
            patch: soLacunas(atual, entrada, campos),
            fato: diferentes.length
                ? textoDoFato(opts.origem, dataEntrada, diferentes.map((c) => [opts.rotulos[c], entrada[c]]))
                : '',
        };
    }
    return {
        modo: 'sobrescrever',
        comparacao,
        patch: entrada,
        fato: comparacao === 'mais_recente' && diferentes.length
            ? textoDoFato('valores anteriores no SIGO', dataAtual, diferentes.map((c) => [opts.rotulos[c], atual[c]]))
            : '',
    };
}
/** Complemento da mensagem final dos importadores: o que a regra da data fez. */
function mensagemDaRegra(s) {
    const partes = [];
    if (s.newer > 0)
        partes.push(`${s.newer} pela data mais recente`);
    if (s.older > 0)
        partes.push(`${s.older} de data mais antiga só no histórico (completaram campos vazios)`);
    return partes.length ? ` (${partes.join('; ')})` : '';
}
/** dd/mm/aaaa para mensagens (ou "sem data"). */
function dataBr(v) {
    const d = dataComparavel(v);
    return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : 'sem data';
}
//# sourceMappingURL=maisRecente.js.map