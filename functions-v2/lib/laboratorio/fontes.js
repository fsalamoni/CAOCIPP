"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioFontes = exports.COL_FONTES = void 0;
exports.textoDoDocumento = textoDoDocumento;
exports.apagarItem = apagarItem;
exports.sincronizarRegra = sincronizarRegra;
exports.sincronizarFontes = sincronizarFontes;
exports.fontesVisiveis = fontesVisiveis;
const cotas_1 = require("../shared/cotas");
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const laboratorio_1 = require("../shared/laboratorio");
const secretaria_1 = require("../shared/secretaria");
const status_1 = require("../shared/status");
const labAcervo_1 = require("../shared/labAcervo");
const labFontes_1 = require("../shared/labFontes");
const labAnalise_1 = require("../shared/labAnalise");
const labCampos_1 = require("../shared/labCampos");
const labTrechos_1 = require("../shared/labTrechos");
const acervoDados_1 = require("./acervoDados");
const labRegras_1 = require("../shared/labRegras");
const vetores_1 = require("./vetores");
const motor_1 = require("./motor");
const analise_1 = require("./analise");
const extrair_1 = require("./extrair");
const arquivos_1 = require("../secretaria/arquivos");
const autos_1 = require("../secretaria/autos");
/**
 * Fontes internas do acervo (docs/LABORATORIO.md, seção 6.9). Uma regra por
 * módulo diz que registros e documentos entram; a sincronização põe no acervo
 * só o ÍNDICE (texto, análise, trechos) com o vínculo `fonte`, nunca uma cópia
 * do arquivo. Quem vê cada item é decidido AO VIVO pelo módulo de origem
 * (`fontesVisiveis`): curador do acervo não passa por cima do sigilo.
 *
 * Sem gatilhos do Firestore no SIGO: a rotina do acervo sincroniza cada regra
 * de hora em hora (e na hora em que a regra é salva ou se pede), refazendo só
 * o que mudou (assinatura do registro e de cada documento).
 */
exports.COL_FONTES = 'labFontes';
const INTERVALO_MS = 60 * 60000;
const ms = (v) => { var _a; return ((_a = v === null || v === void 0 ? void 0 : v.toMillis) === null || _a === void 0 ? void 0 : _a.call(v)) || (typeof v === 'string' ? Date.parse(v) || 0 : 0); };
const situacaoQuadro = (m, d) => (m === 'parcerias' ? (0, status_1.calculateParceriaStatus)(d) : m === 'pe' ? undefined : (0, status_1.calculateStatus)(d));
/** Os registros do módulo no órgão. ponytail: lê todos a cada sincronização; trocar por `updated_at` incremental se passar de milhares. */
async function registrosDoOrgao(db, orgId, modulo) {
    return (await db.collection(labFontes_1.COLECAO_FONTE[modulo]).where('organization_id', '==', orgId).get()).docs;
}
/** Documentos de um registro (PE: autos; os outros: do registro e, em Parcerias, dos aditivos). */
async function documentosDe(ref, modulo) {
    if (modulo === 'pe')
        return (await ref.collection('documentos').where('status', '==', 'juntado').get()).docs.map((x) => ({ id: x.id, aditivo: null, d: x.data() }));
    const out = (await ref.collection('documentos').get()).docs.map((x) => ({ id: x.id, aditivo: null, d: x.data() }));
    if (modulo === 'parcerias') {
        for (const a of (await ref.collection('aditivos').select().get()).docs) {
            out.push(...(await a.ref.collection('documentos').get()).docs.map((x) => ({ id: x.id, aditivo: a.id, d: x.data() })));
        }
    }
    return out;
}
/** Texto estruturado de um documento do módulo (editor ou arquivo enviado). */
async function textoDoDocumento(d) {
    if (d.origem === 'editor')
        return { versao: 2, paginas: [{ n: 1, blocos: (0, extrair_1.blocosDoDoc)(await (0, autos_1.conteudoDoDocumento)(d)) }] };
    // Arquivo enviado em Consultas, Expedientes e Parcerias já tem o texto lido na entrada (texto_path); sem ele, lê agora.
    if (d.texto_path) {
        const t = await (0, acervoDados_1.lerTextoBruto)(String(d.texto_path)).catch(() => null);
        if (t)
            return t;
    }
    if (d.storage_path && d.mime)
        return (0, extrair_1.extrairTexto)(await (0, arquivos_1.lerOriginal)(d), String(d.mime));
    return null;
}
async function apagarItem(db, orgId, id) {
    await (0, vetores_1.apagarTrechosDoDoc)(db, id);
    await (0, acervoDados_1.bucket)().deleteFiles({ prefix: `laboratorio/${orgId}/acervo/${id}/` }).catch(() => undefined);
    await db.recursiveDelete(db.collection(acervoDados_1.COL_DOCS).doc(id));
}
/** Grava (ou refaz) um item da fonte no acervo e devolve se precisa de IA. */
async function gravarItem(db, a) {
    var _a, _b, _c;
    const ref = db.collection(acervoDados_1.COL_DOCS).doc(a.id);
    const plano = a.texto ? (0, labAcervo_1.paraTexto)(a.texto) : '';
    const campos = (0, labCampos_1.extrairCampos)(plano, a.titulo);
    const path = `laboratorio/${a.orgId}/acervo/${a.id}/fonte/texto.json.gz`;
    if (a.texto)
        await (0, acervoDados_1.guardarTexto)(path, a.texto);
    if ((_a = a.existente) === null || _a === void 0 ? void 0 : _a.vetores)
        await (0, vetores_1.apagarTrechosDoDoc)(db, a.id);
    const imagem = a.arquivo.mime.startsWith('image/');
    const comum = {
        organization_id: a.orgId, titulo: a.titulo.slice(0, 300), data_documento: a.data || campos.data || null, campos,
        arquivo: {
            id: 'fonte', nome: a.arquivo.nome.slice(0, 200), mime: a.arquivo.mime, tamanho: a.arquivo.tamanho, sha256: null,
            // Vínculo: o original continua no módulo; o caminho serve à leitura de imagem e ao "baixar original" (acesso conferido ao vivo).
            original_path: a.arquivo.original_path, compactado: a.arquivo.compactado, leitura_path: null, texto_path: a.texto ? path : null,
            paginas: ((_b = a.texto) === null || _b === void 0 ? void 0 : _b.paginas.length) || a.arquivo.paginas || null, aviso: imagem && !plano ? 'Imagem sem texto: o texto vem do leitor de imagens da IA do acervo, quando configurado.' : null,
            por: `Fonte interna: ${a.regra.nome}`, em: new Date(),
        },
        sem_texto: !plano.trim(), inicio: plano.slice(0, 1500), caracteres: plano.length,
        termos: (0, acervoDados_1.termosDoDoc)({ titulo: a.titulo, nome: a.arquivo.nome }, plano),
        enviado_por: `Fonte interna: ${a.regra.nome}`, enviado_por_uid: 'fonte', atualizado_em: firestore_1.FieldValue.serverTimestamp(),
        fonte: Object.assign(Object.assign({}, a.fonte), { regra_id: a.regra.id, modulo: a.regra.modulo }),
    };
    // 6.76: classificação por regra, sem IA, só onde não há a da IA nem a revisada.
    const porRegra = (0, labRegras_1.livreParaRegra)((_c = a.existente) === null || _c === void 0 ? void 0 : _c.classificacao) ? await (0, acervoDados_1.classificacaoPorRegra)(db, a.orgId, { nome: `${a.titulo} ${a.arquivo.nome}`, texto: plano, tipo_documento: campos.tipo_documento }) : {};
    if (a.existente)
        await ref.update(Object.assign(Object.assign(Object.assign({}, comum), porRegra), { vetores: firestore_1.FieldValue.delete() }));
    else {
        await ref.set(Object.assign(Object.assign(Object.assign({}, comum), porRegra), { descricao: '', colecoes: [], etiquetas: [], acesso: { modo: 'fonte', uids: [] }, sem_ia: false, versao: 1, criado_em: firestore_1.FieldValue.serverTimestamp(), excluido: false }));
    }
}
/** Sincroniza uma regra até o prazo. Devolve se terminou. */
async function sincronizarRegra(db, regraId, ate) {
    var _a, _b, _c, _d, _e, _f;
    const regraRef = db.collection(exports.COL_FONTES).doc(regraId);
    const rs = await regraRef.get();
    if (!rs.exists)
        return true;
    const r = rs.data();
    const orgId = String(r.organization_id);
    const regra = Object.assign(Object.assign({}, (0, labFontes_1.regraLimpa)(r)), { id: regraId });
    const versao = Number(r.versao) || 1;
    const existentes = new Map((await db.collection(acervoDados_1.COL_DOCS).where('fonte.regra_id', '==', regraId).select('fonte', 'vetores', 'ia').get()).docs.map((x) => [x.id, x.data()]));
    const fim = async (situacao, terminou) => {
        await regraRef.update({ situacao: Object.assign(Object.assign({}, situacao), { sincronizado_em: new Date() }), proxima_em: new Date(Date.now() + (terminou ? INTERVALO_MS : 0)) });
        return terminou;
    };
    // Regra desligada ou excluída: o acervo perde tudo o que veio dela.
    const org = (await db.collection('organizations').doc(orgId).get()).data();
    const peFora = regra.modulo === 'pe' && (((_a = org === null || org === void 0 ? void 0 : org.secretariaConfig) === null || _a === void 0 ? void 0 : _a.enabled) !== true || (0, vinculo_1.peSuspensoPlataforma)(org));
    if (!regra.ativa || r.excluida || peFora) {
        for (const id of existentes.keys()) {
            if (Date.now() >= ate)
                return fim({ registros: 0, documentos: existentes.size, erro: null }, false);
            await apagarItem(db, orgId, id);
            existentes.delete(id);
        }
        if (r.excluida) {
            await regraRef.delete();
            return true;
        }
        return fim({ registros: 0, documentos: 0, erro: peFora ? 'O Processo Eletrônico não está ativo neste órgão.' : null }, true);
    }
    const quem = { uid: String(r.atualizado_por_uid || 'fonte'), nome: String(r.atualizado_por || 'Laboratório') };
    const [{ ia }, cfgV] = await Promise.all([(0, acervoDados_1.lerIAdoAcervo)(db, orgId), (0, vetores_1.lerVetores)(db, orgId)]);
    const querIA = !!(0, labTrechos_1.modeloParaVetorizar)(cfgV) || (regra.analisar && !!(ia.analise || ia.leitura));
    const nomes = new Map();
    if (regra.modulo === 'pe') {
        const [tipos, unidades] = await Promise.all([
            db.collection('secTipos').where('organization_id', '==', orgId).select('nome').get(),
            db.collection('secUnidades').where('organization_id', '==', orgId).select('nome').get(),
        ]);
        [...tipos.docs, ...unidades.docs].forEach((x) => nomes.set(x.id, String(x.data().nome || '')));
    }
    const desejados = new Set();
    const novos = [];
    let registros = 0;
    let terminou = true;
    let erro = null;
    const doRegistro = (regId) => [...existentes.entries()].filter(([, x]) => { var _a; return ((_a = x.fonte) === null || _a === void 0 ? void 0 : _a.registro_id) === regId; }).map(([id]) => id);
    // Etapa 15: cota da plataforma de documentos por órgão.
    // ponytail: conferida por registro novo; um registro com muitos documentos pode passar um pouco do limite.
    const cota = await (0, cotas_1.lerCota)('lab_docs_por_orgao', db);
    const ocupados = (await db.collection(acervoDados_1.COL_DOCS).where('organization_id', '==', orgId).count().get()).data().count;
    for (const s of await registrosDoOrgao(db, orgId, regra.modulo)) {
        const d = s.data();
        if (!(0, labFontes_1.registroEntra)(regra, (0, labFontes_1.fichaDe)(regra.modulo, d, situacaoQuadro(regra.modulo, d))))
            continue;
        registros++;
        const capaId = (0, labFontes_1.idFonte)(regraId, s.id, null);
        if (!existentes.has(capaId) && ocupados + novos.length >= cota) {
            erro = `Limite da plataforma atingido: ${cota.toLocaleString('pt-BR')} documentos no acervo do órgão. Os registros que faltam não entraram.`;
            doRegistro(s.id).forEach((id) => desejados.add(id));
            continue;
        }
        desejados.add(capaId);
        // Os documentos de Consultas, Expedientes e Parcerias não mudam o `updated_at` do registro: o dia entra na
        // assinatura para conferi-los uma vez por dia (só leitura; nada se refaz se o documento não mudou).
        const regAss = (0, labFontes_1.assinatura)(versao, ms(d.updated_at), d.documentos_resumo || null, d.aditivo_count || 0, d.status, d.sigilo, regra.modulo === 'pe' ? 0 : Math.floor(Date.now() / 86400000));
        const ja = existentes.get(capaId);
        if ((ja && ((_b = ja.fonte) === null || _b === void 0 ? void 0 : _b.reg_assinatura) === regAss) || Date.now() >= ate) {
            doRegistro(s.id).forEach((id) => desejados.add(id));
            if (!ja || ((_c = ja.fonte) === null || _c === void 0 ? void 0 : _c.reg_assinatura) !== regAss)
                terminou = false;
            continue;
        }
        const numero = (0, labFontes_1.numeroDe)(regra.modulo, d);
        const rotulo = `${labFontes_1.NOME_FONTE[regra.modulo]} ${numero}`;
        const vinculo = { registro_id: s.id, numero, rotulo, aditivo_id: null, documento_id: null };
        try {
            if (regra.documentos !== 'nenhum') {
                for (const doc of await documentosDe(s.ref, regra.modulo)) {
                    if (!(0, labFontes_1.documentoEntra)(regra, doc.d))
                        continue;
                    const id = (0, labFontes_1.idFonte)(regraId, s.id, doc.id, doc.aditivo);
                    desejados.add(id);
                    const ass = (0, labFontes_1.assinatura)(versao, doc.d.sha256 || null, doc.d.editado_em || null, doc.d.situacao || doc.d.status, doc.d.versoes_qtd || 0, !!doc.d.desentranhado);
                    if (((_e = (_d = existentes.get(id)) === null || _d === void 0 ? void 0 : _d.fonte) === null || _e === void 0 ? void 0 : _e.assinatura) === ass)
                        continue;
                    const upload = doc.d.origem !== 'editor';
                    await gravarItem(db, {
                        id, orgId, regra, titulo: `${String(doc.d.titulo || doc.d.tipo || 'Documento')} (${rotulo})`, texto: await textoDoDocumento(doc.d),
                        data: (String(doc.d.juntado_em || doc.d.aprovado_em || doc.d.criado_em || '').slice(0, 10)) || null,
                        fonte: Object.assign(Object.assign({}, vinculo), { aditivo_id: doc.aditivo, documento_id: doc.id, assinatura: ass, tipo_documento: String(doc.d.tipo || doc.d.papel || '') }),
                        arquivo: upload
                            ? { nome: String(doc.d.nome_arquivo || doc.d.titulo || 'documento'), mime: String(doc.d.mime || 'application/octet-stream'), tamanho: Number(doc.d.tamanho) || 0, original_path: doc.d.storage_path || null, compactado: doc.d.compactado || null, paginas: Number(doc.d.paginas) || null }
                            : { nome: `${String(doc.d.titulo || 'documento')}.txt`, mime: 'text/plain', tamanho: 0, original_path: null, compactado: null },
                        existente: existentes.get(id),
                    });
                    novos.push(id);
                }
            }
            const extras = regra.modulo === 'pe' ? { tipo: nomes.get(String(d.tipo_id || '')), unidade: nomes.get(String(d.unidade_atual || '')) } : {};
            const capa = (0, labFontes_1.capaDe)(regra.modulo, s.id, d, extras);
            const capaAss = (0, labFontes_1.assinatura)(versao, capa);
            if (((_f = ja === null || ja === void 0 ? void 0 : ja.fonte) === null || _f === void 0 ? void 0 : _f.assinatura) === capaAss)
                await db.collection(acervoDados_1.COL_DOCS).doc(capaId).update({ 'fonte.reg_assinatura': regAss });
            else {
                await gravarItem(db, {
                    id: capaId, orgId, regra, titulo: `${rotulo}${d.assunto || d.matter_object || d.object || d.subject ? `: ${String(d.assunto || d.matter_object || d.object || d.subject).slice(0, 200)}` : ''}`,
                    texto: (0, labAcervo_1.textoEmBlocos)(capa), data: (0, labFontes_1.fichaDe)(regra.modulo, d).entrada || null,
                    fonte: Object.assign(Object.assign({}, vinculo), { assinatura: capaAss, reg_assinatura: regAss, tipo_documento: 'capa' }),
                    arquivo: { nome: `${rotulo}.txt`, mime: 'text/plain', tamanho: capa.length, original_path: null, compactado: null },
                    existente: ja,
                });
                novos.push(capaId);
            }
        }
        catch (e) {
            // Um registro com problema não para a regra: os itens dele ficam como estavam e a próxima rodada tenta de novo.
            console.error('laboratorio: fonte interna', regraId, s.id, e);
            erro = `${rotulo}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
            doRegistro(s.id).forEach((id) => desejados.add(id));
        }
    }
    for (const id of existentes.keys())
        if (!desejados.has(id))
            await apagarItem(db, orgId, id);
    if (querIA)
        await (0, analise_1.enfileirarComTarefa)(db, orgId, novos, quem, 'fonte', { soVetores: !regra.analisar, lote: true });
    return fim({ registros, documentos: desejados.size - registros, erro }, terminou);
}
/** Regras com sincronização vencida (rotina do acervo). */
async function sincronizarFontes(db, ate) {
    const vencidas = await db.collection(exports.COL_FONTES).where('proxima_em', '<=', new Date()).select().limit(20).get();
    for (const x of vencidas.docs) {
        if (Date.now() >= ate)
            break;
        try {
            await sincronizarRegra(db, x.id, ate);
        }
        catch (e) {
            console.error('laboratorio: sincronizar fonte', x.id, e);
        }
    }
}
/**
 * Quem vê cada item de fonte interna AGORA, pelo módulo de origem: a regra
 * existe e está ligada; PE: o processo é do órgão, não foi excluído, a pessoa
 * vê os autos (admin, posse, lotação, sigilo) e o documento segue juntado;
 * Consultas, Expedientes e Parcerias: o registro (e o documento) ainda existe
 * no órgão. Sigilo restrito só aparece se a regra o incluiu (D4).
 */
async function fontesVisiveis(db, orgId, uid, vinculo, itens) {
    var _a, _b;
    const ok = new Set();
    const deFonte = itens.filter((x) => { var _a; return ((_a = x.d.fonte) === null || _a === void 0 ? void 0 : _a.regra_id) && x.d.organization_id === orgId; });
    if (!deFonte.length)
        return ok;
    const getAll = async (refs) => {
        const out = new Map();
        for (let i = 0; i < refs.length; i += 300)
            (await db.getAll(...refs.slice(i, i + 300))).forEach((s) => out.set(s.ref.path, s.exists ? s.data() : undefined));
        return out;
    };
    const unicos = (refs) => [...new Map(refs.map((r) => [r.path, r])).values()];
    const regras = await getAll(unicos(deFonte.map((x) => db.collection(exports.COL_FONTES).doc(String(x.d.fonte.regra_id)))));
    const regraDe = (x) => {
        const r = regras.get(`${exports.COL_FONTES}/${x.d.fonte.regra_id}`);
        return r && r.organization_id === orgId && r.ativa !== false && !r.excluida ? r : null;
    };
    const vivos = deFonte.filter((x) => regraDe(x));
    const refReg = (x) => db.collection(labFontes_1.COLECAO_FONTE[x.d.fonte.modulo]).doc(String(x.d.fonte.registro_id));
    const refDoc = (x) => {
        const f = x.d.fonte;
        const base = f.aditivo_id ? refReg(x).collection('aditivos').doc(String(f.aditivo_id)) : refReg(x);
        return base.collection('documentos').doc(String(f.documento_id));
    };
    const regs = await getAll(unicos(vivos.filter((x) => labFontes_1.COLECAO_FONTE[x.d.fonte.modulo]).map(refReg)));
    const docsLidos = await getAll(unicos(vivos.filter((x) => x.d.fonte.documento_id).map(refDoc)));
    let ctxPE = null;
    if (vivos.some((x) => x.d.fonte.modulo === 'pe')) {
        const org = (await db.collection('organizations').doc(orgId).get()).data();
        if (((_a = org === null || org === void 0 ? void 0 : org.secretariaConfig) === null || _a === void 0 ? void 0 : _a.enabled) === true && !(0, vinculo_1.peSuspensoPlataforma)(org)) {
            const un = await db.collection('secUnidades').where('organization_id', '==', orgId).get();
            ctxPE = {
                uid, isAdmin: vinculo.role === 'creator' || ((_b = vinculo.permissions) === null || _b === void 0 ? void 0 : _b.configure_secretaria) === true,
                unidadeIds: un.docs.filter((u) => u.data().ativa !== false && (0, secretaria_1.lotacoesDe)(u.data()).some((l) => l.uid === uid)).map((u) => u.id),
            };
        }
    }
    for (const x of vivos) {
        const modulo = x.d.fonte.modulo;
        const reg = regs.get(refReg(x).path);
        if (!reg || reg.organization_id !== orgId)
            continue;
        if ((0, labFontes_1.restrito)(modulo, reg) && regraDe(x).incluir_restrito !== true)
            continue;
        if (modulo === 'pe' && (!ctxPE || reg.status === 'excluido' || !(0, secretaria_1.podeVer)(reg, ctxPE)))
            continue;
        if (x.d.fonte.documento_id) {
            const doc = docsLidos.get(refDoc(x).path);
            if (!doc || (modulo === 'pe' && (doc.status !== 'juntado' || doc.desentranhado)))
                continue;
        }
        ok.add(x.id);
    }
    return ok;
}
/** Prévia de uma regra: quantos registros e documentos entram e o custo estimado da IA. */
async function previa(db, orgId, regra) {
    var _a, _b, _c;
    const regs = await registrosDoOrgao(db, orgId, regra.modulo);
    let registros = 0;
    let restritosFora = 0;
    const entram = [];
    for (const s of regs) {
        const f = (0, labFontes_1.fichaDe)(regra.modulo, s.data(), situacaoQuadro(regra.modulo, s.data()));
        if ((0, labFontes_1.registroEntra)(regra, f)) {
            registros++;
            entram.push(s);
        }
        else if (f.restrito && !regra.incluir_restrito && (0, labFontes_1.registroEntra)(Object.assign(Object.assign({}, regra), { incluir_restrito: true }), f))
            restritosFora++;
    }
    // ponytail: os documentos são contados numa amostra de até 100 registros e projetados; o valor real fica em Uso.
    let documentos = 0;
    if (regra.documentos !== 'nenhum' && entram.length) {
        const amostra = entram.slice(0, 100);
        let n = 0;
        for (const s of amostra)
            n += (await documentosDe(s.ref, regra.modulo)).filter((x) => (0, labFontes_1.documentoEntra)(regra, x.d)).length;
        documentos = Math.round((n / amostra.length) * entram.length);
    }
    const [{ ia }, cfgV, modelos, cot] = await Promise.all([(0, acervoDados_1.lerIAdoAcervo)(db, orgId), (0, vetores_1.lerVetores)(db, orgId), (0, motor_1.modelosDoOrgao)(db, orgId), (0, motor_1.dolar)(db)]);
    const preco = (e) => (e ? modelos.find((m) => m.provedor === e.provedor && m.id === e.modelo) || { entrada: 0, saida: 0 } : null);
    const vet = (0, labTrechos_1.modeloParaVetorizar)(cfgV);
    const chars = registros * labFontes_1.CARACTERES_MEDIOS_CAPA + documentos * labFontes_1.CARACTERES_MEDIOS_DOC;
    let custo = vet ? (0, labTrechos_1.estimarVetoresBrl)(chars * 1.15, ((_a = preco(vet)) === null || _a === void 0 ? void 0 : _a.entrada) || 0, cot) : 0;
    if (regra.analisar && ia.analise) {
        custo += registros * (0, labAnalise_1.estimarBrl)({ caracteres: labFontes_1.CARACTERES_MEDIOS_CAPA, paginasImagem: 0, analise: preco(ia.analise), leitura: null, pontos: ia.pontos, dolar: cot })
            + documentos * (0, labAnalise_1.estimarBrl)({ caracteres: labFontes_1.CARACTERES_MEDIOS_DOC, paginasImagem: 0, analise: preco(ia.analise), leitura: null, pontos: ia.pontos, dolar: cot });
    }
    return {
        registros, documentos, restritos_fora: restritosFora, estimativa_brl: +custo.toFixed(2),
        vetores: !!vet, analise: regra.analisar && !!ia.analise, sem_preco: (!!vet && !((_b = preco(vet)) === null || _b === void 0 ? void 0 : _b.entrada)) || (regra.analisar && !!ia.analise && !((_c = preco(ia.analise)) === null || _c === void 0 ? void 0 : _c.entrada)),
    };
}
/** laboratorioFontes — regras das fontes internas (quem tem "Configurar o acervo"). */
exports.laboratorioFontes = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 540, memory: '2GiB' }, async (request) => {
    var _a, _b, _c;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const uid = request.auth.uid;
    const orgId = String(p.organizationId || '');
    if (!orgId)
        throw new https_1.HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || (0, vinculo_1.vinculoBloqueado)(vinculo))
        throw new https_1.HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!(0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ACERVO))
        throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o acervo" cuida das fontes internas.');
    const { motivo, org } = await (0, motor_1.bloqueioDoOrgao)(db, orgId);
    if (motivo)
        throw new https_1.HttpsError('failed-precondition', motivo);
    if (!(0, laboratorio_1.labDoOrgao)(org).acervo.ativo)
        throw new https_1.HttpsError('failed-precondition', 'O Acervo está desligado neste órgão.');
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const auditar = (acao, detalhes) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    const lerRegra = async () => {
        var _a, _b;
        const id = String(p.id || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
            throw new https_1.HttpsError('invalid-argument', 'Regra inválida.');
        const s = await db.collection(exports.COL_FONTES).doc(id).get();
        if (!s.exists || ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId || ((_b = s.data()) === null || _b === void 0 ? void 0 : _b.excluida))
            throw new https_1.HttpsError('not-found', 'Regra não encontrada.');
        return s;
    };
    try {
        if (p.action === 'estado') {
            const peAtivo = ((_a = org === null || org === void 0 ? void 0 : org.secretariaConfig) === null || _a === void 0 ? void 0 : _a.enabled) === true && !(0, vinculo_1.peSuspensoPlataforma)(org);
            const [regras, tipos, unidades] = await Promise.all([
                db.collection(exports.COL_FONTES).where('organization_id', '==', orgId).get(),
                peAtivo ? db.collection('secTipos').where('organization_id', '==', orgId).select('nome', 'excluido').get() : null,
                peAtivo ? db.collection('secUnidades').where('organization_id', '==', orgId).select('nome', 'ativa', 'excluida').get() : null,
            ]);
            const data = (v) => { var _a, _b, _c; return ((_c = (_b = (_a = v === null || v === void 0 ? void 0 : v.toDate) === null || _a === void 0 ? void 0 : _a.call(v)) === null || _b === void 0 ? void 0 : _b.toISOString) === null || _c === void 0 ? void 0 : _c.call(_b)) || null; };
            return {
                regras: regras.docs.filter((x) => !x.data().excluida).map((x) => {
                    const d = x.data();
                    return Object.assign(Object.assign({ id: x.id }, (0, labFontes_1.regraLimpa)(d)), { atualizado_por: d.atualizado_por || null, atualizado_em: data(d.atualizado_em), situacao: d.situacao ? Object.assign(Object.assign({}, d.situacao), { sincronizado_em: data(d.situacao.sincronizado_em) }) : null, proxima_em: data(d.proxima_em) });
                }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                opcoes: {
                    pe_ativo: peAtivo,
                    situacoes: Object.fromEntries(Object.entries(labFontes_1.SITUACOES_FONTE).map(([m, l]) => [m, l.map((s) => ({ valor: s, nome: m === 'pe' ? labFontes_1.NOME_SITUACAO_PE[s] : s }))])),
                    tipos_pe: ((tipos === null || tipos === void 0 ? void 0 : tipos.docs) || []).filter((x) => !x.data().excluido).map((x) => ({ valor: x.id, nome: String(x.data().nome || x.id) })),
                    unidades_pe: ((unidades === null || unidades === void 0 ? void 0 : unidades.docs) || []).filter((x) => x.data().ativa !== false && !x.data().excluida).map((x) => ({ valor: x.id, nome: String(x.data().nome || x.id) })),
                },
            };
        }
        if (p.action === 'previa')
            return previa(db, orgId, (0, labFontes_1.regraLimpa)(p.regra));
        if (p.action === 'salvar') {
            const regra = (0, labFontes_1.regraLimpa)(p.regra);
            if (regra.modulo === 'pe' && !(((_b = org === null || org === void 0 ? void 0 : org.secretariaConfig) === null || _b === void 0 ? void 0 : _b.enabled) === true))
                throw new labFontes_1.InvalidoFonte('O Processo Eletrônico não está ativo neste órgão.');
            const ref = p.id ? (await lerRegra()).ref : db.collection(exports.COL_FONTES).doc();
            const antes = p.id ? (await ref.get()).data() : null;
            await ref.set(Object.assign(Object.assign(Object.assign({ organization_id: orgId }, regra), { versao: (Number(antes === null || antes === void 0 ? void 0 : antes.versao) || 0) + 1, atualizado_por: nome, atualizado_por_uid: uid, atualizado_em: firestore_1.FieldValue.serverTimestamp(), proxima_em: new Date() }), (antes ? {} : { criado_em: firestore_1.FieldValue.serverTimestamp() })), { merge: true });
            await auditar('LABORATORIO_FONTE_SALVA', Object.assign({ regra: ref.id }, regra));
            return { success: true, id: ref.id };
        }
        if (p.action === 'excluir') {
            const s = await lerRegra();
            await s.ref.update({ excluida: true, ativa: false, proxima_em: new Date(), atualizado_por: nome, atualizado_por_uid: uid });
            await auditar('LABORATORIO_FONTE_EXCLUIDA', { regra: s.id, nome: (_c = s.data()) === null || _c === void 0 ? void 0 : _c.nome });
            await sincronizarRegra(db, s.id, Date.now() + 3 * 60000);
            return { success: true };
        }
        if (p.action === 'sincronizar') {
            const s = await lerRegra();
            const terminou = await sincronizarRegra(db, s.id, Date.now() + 7 * 60000);
            return { success: true, terminou };
        }
    }
    catch (e) {
        if (e instanceof labFontes_1.InvalidoFonte)
            throw new https_1.HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=fontes.js.map