"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioAcervo = void 0;
exports.leitorDoAcervo = leitorDoAcervo;
const cotas_1 = require("../shared/cotas");
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const crypto_1 = require("crypto");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const permissions_1 = require("../shared/permissions");
const vinculo_1 = require("../shared/vinculo");
const arquivo_1 = require("../shared/arquivo");
const laboratorio_1 = require("../shared/laboratorio");
const labAcervo_1 = require("../shared/labAcervo");
const arquivos_1 = require("../secretaria/arquivos");
const motor_1 = require("./motor");
const tarefasAcao_1 = require("./tarefasAcao");
const ia_1 = require("./ia");
const vetores_1 = require("./vetores");
const fontes_1 = require("./fontes");
const labTrechos_1 = require("../shared/labTrechos");
const labProvedores_1 = require("../shared/labProvedores");
const extrair_1 = require("./extrair");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const labTrechos_2 = require("../shared/labTrechos");
const acervoDados_1 = require("./acervoDados");
const labRegras_1 = require("../shared/labRegras");
const IA = require("./analise");
const labCampos_1 = require("../shared/labCampos");
const labAnalise_1 = require("../shared/labAnalise");
const acervoDados_2 = require("./acervoDados");
const labWiki_1 = require("../shared/labWiki");
/**
 * laboratorioAcervo — biblioteca de documentos do órgão (docs/LABORATORIO.md,
 * etapa 3), sem IA. Original intacto (SHA-256), versão de leitura em PDF e
 * texto estruturado (JSON v2) no Storage; metadados e palavras de busca em
 * `labDocs`. Tudo exige o Laboratório e o Acervo ligados. IA no acervo (etapa 4)
 * em analise.ts; busca por sentido e busca híbrida (etapa 5) em vetores.ts e na ação `buscar`.
 *
 * Quem faz o quê:
 *  - membro ativo: lista, abre e baixa o que o acesso do documento permite
 *  - "Enviar ao acervo" (acervo_enviar): envia; edita e exclui o que enviou
 *  - "Curar o acervo" (acervo_curar): vê e edita tudo, coleções, lixeira
 *  - "Configurar o Laboratório": limites e padrões do acervo
 */
const MAX_ZIP_ARQUIVOS = 200;
/** 6.56: candidatos lidos por busca (antes, 500). */
const MAX_CANDIDATOS = 20000;
const iso = (v) => { var _a, _b, _c; return ((_c = (_b = (_a = v === null || v === void 0 ? void 0 : v.toDate) === null || _a === void 0 ? void 0 : _a.call(v)) === null || _b === void 0 ? void 0 : _b.toISOString) === null || _c === void 0 ? void 0 : _c.call(_b)) || null; };
const novoId = () => (0, crypto_1.randomBytes)(10).toString('hex');
const semExtensao = (n) => n.replace(/\.[^.]+$/, '').trim() || n;
async function lerConfigAcervo(db, orgId) {
    var _a;
    return (0, labAcervo_1.configAcervo)(((_a = (await db.collection('labConfig').doc(orgId).get()).data()) === null || _a === void 0 ? void 0 : _a.acervo) || labAcervo_1.CONFIG_ACERVO_PADRAO);
}
/** Grava original, leitura e texto de um arquivo; devolve o registro e o que vai à busca. */
async function guardarArquivo(orgId, docId, buf, mime, nome, titulo, por) {
    const id = novoId();
    const base = `laboratorio/${orgId}/acervo/${docId}/${id}`;
    const sha256 = (0, crypto_1.createHash)('sha256').update(buf).digest('hex');
    const g = await (0, arquivos_1.gravarOriginal)(`${base}/original`, buf, mime);
    let texto = null;
    let aviso = null;
    try {
        texto = await (0, extrair_1.extrairTexto)(buf, mime);
    }
    catch (_a) {
        aviso = 'Não foi possível ler o texto do arquivo (danificado ou protegido por senha).';
    }
    let leitura = null;
    // PDF digitalizado: com o serviço de OCR no ar, o texto vem do reconhecimento (e a leitura passa a ter texto).
    if (mime === 'application/pdf' && !aviso && !(texto && (0, labAcervo_1.paraTexto)(texto).trim())) {
        const lido = await (0, servicosDocumento_1.pdfComOcr)(buf);
        const t = lido ? await (0, extrair_1.extrairTexto)(Buffer.from(lido), mime).catch(() => null) : null;
        if (lido && t && (0, labAcervo_1.paraTexto)(t).trim()) {
            texto = t;
            leitura = lido;
            aviso = 'Texto lido por OCR no servidor, sem IA: pode ter erros de leitura.';
        }
    }
    if (!leitura)
        try {
            leitura = await (0, extrair_1.leituraDe)(buf, mime, titulo, texto);
        }
        catch (_b) {
            aviso = aviso || 'Sem versão de leitura: baixe o original.';
        }
    if (leitura)
        await (0, acervoDados_1.bucket)().file(`${base}/leitura.pdf`).save(Buffer.from(leitura), { resumable: false, contentType: 'application/pdf' });
    if (texto)
        await (0, acervoDados_1.guardarTexto)(`${base}/texto.json.gz`, texto);
    const plano = texto ? (0, labAcervo_1.paraTexto)(texto) : '';
    if (!aviso && mime.startsWith('image/'))
        aviso = 'Imagem sem texto: o texto vem do leitor de imagens da IA do acervo, quando configurado.';
    return {
        arquivo: {
            id, nome: nome.slice(0, 200), mime, tamanho: buf.length, sha256, original_path: `${base}/original`, compactado: g.compactado || null,
            leitura_path: leitura ? `${base}/leitura.pdf` : null, texto_path: texto ? `${base}/texto.json.gz` : null,
            paginas: (texto === null || texto === void 0 ? void 0 : texto.paginas.length) || null, aviso, por, em: new Date(),
        },
        plano,
        campos: (0, labCampos_1.extrairCampos)(plano, titulo),
    };
}
async function excluirDeVez(db, orgId, id) {
    await (0, vetores_1.apagarTrechosDoDoc)(db, id);
    await (0, acervoDados_1.bucket)().deleteFiles({ prefix: `laboratorio/${orgId}/acervo/${id}/` }).catch(() => undefined);
    await db.recursiveDelete(db.collection(acervoDados_1.COL_DOCS).doc(id));
}
/** Campos da análise para a tela: datas em texto. */
const semData = (v) => {
    if (v === null || v === undefined)
        return null;
    if (typeof (v === null || v === void 0 ? void 0 : v.toDate) === 'function')
        return v.toDate().toISOString();
    if (v instanceof Date)
        return v.toISOString();
    if (Array.isArray(v))
        return v.map(semData);
    if (typeof v === 'object')
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, semData(x)]));
    return v;
};
function resumo(id, d, termos = []) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    return {
        id, titulo: d.titulo, descricao: d.descricao || '', categoria: (0, labAcervo_1.categoria)(((_a = d.arquivo) === null || _a === void 0 ? void 0 : _a.mime) || ''), mime: (_b = d.arquivo) === null || _b === void 0 ? void 0 : _b.mime, nome: (_c = d.arquivo) === null || _c === void 0 ? void 0 : _c.nome,
        tamanho: (_d = d.arquivo) === null || _d === void 0 ? void 0 : _d.tamanho, data_documento: d.data_documento || null, colecoes: d.colecoes || [], etiquetas: d.etiquetas || [],
        enviado_por: d.enviado_por, enviado_por_uid: d.enviado_por_uid, criado_em: iso(d.criado_em), atualizado_em: iso(d.atualizado_em),
        acesso: d.acesso || { modo: 'orgao', uids: [] }, sem_texto: !!d.sem_texto, versao: d.versao || 1, aviso: ((_e = d.arquivo) === null || _e === void 0 ? void 0 : _e.aviso) || null,
        excluido_em: iso(d.excluido_em), excluido_por: d.excluido_por || null,
        ia: { situacao: ((_f = d.ia) === null || _f === void 0 ? void 0 : _f.situacao) || null, erro: ((_g = d.ia) === null || _g === void 0 ? void 0 : _g.erro) || null, motivo: ((_h = d.ia) === null || _h === void 0 ? void 0 : _h.motivo) || null }, sem_ia: !!d.sem_ia,
        classificacao: d.classificacao ? { tipo: d.classificacao.tipo || null, area: d.classificacao.area || null, assunto: d.classificacao.assunto || null, natureza: d.classificacao.natureza || null } : null,
        ementa_assunto: ((_j = d.ementa) === null || _j === void 0 ? void 0 : _j.assunto) || '',
        fonte: d.fonte ? { modulo: d.fonte.modulo, registro_id: d.fonte.registro_id, numero: d.fonte.numero, rotulo: d.fonte.rotulo, tipo_documento: d.fonte.tipo_documento || null } : null,
        pasta: d.pasta ? { nome: d.pasta.nome, caminho: d.pasta.caminho, drive: !!d.pasta.drive_id } : null,
        trecho: termos.length && d.inicio ? (0, labAcervo_1.trechoCom)(d.inicio, termos) : '',
    };
}
/**
 * Leitura do acervo com o acesso de quem pede: filtros, busca por palavras e busca
 * híbrida. Usada pela tela (laboratorioAcervo) e pelo assistente (etapa 7), que
 * assim só acha o que a pessoa veria na tela.
 */
function leitorDoAcervo(db, orgId, vinculo, eu, p) {
    const uid = eu.uid;
    const docs = db.collection(acervoDados_1.COL_DOCS);
    /** Itens de fonte interna que a pessoa vê agora (pelo módulo de origem); os outros documentos seguem o acesso do acervo. */
    const vis = new Set();
    const conferirFontes = async (itens) => {
        const faltam = itens.filter((x) => x.d.fonte && !vis.has(x.id));
        if (faltam.length)
            (await (0, fontes_1.fontesVisiveis)(db, orgId, uid, vinculo, faltam)).forEach((id) => vis.add(id));
    };
    const ve = (id, d) => (d.fonte ? vis.has(id) : (0, labAcervo_1.podeVer)(d, eu));
    /** Filtros da lista e da busca (menos as palavras), sobre um documento já lido. */
    const passaFiltros = (id, d) => {
        var _a, _b;
        const colecao = (0, labAcervo_1.idsLimpos)([p.colecao])[0];
        const etiqueta = (0, labAcervo_1.etiquetasLimpas)([p.etiqueta])[0];
        const cat = String(p.categoria || '');
        const de = String(p.de || '');
        const ate = String(p.ate || '');
        return ve(id, d)
            && (!p.origem || (p.origem === 'fonte' ? !!d.fonte : p.origem === 'pasta' ? !!d.pasta : !d.fonte && !d.pasta))
            && (!colecao || (d.colecoes || []).includes(colecao))
            && (!etiqueta || (d.etiquetas || []).includes(etiqueta))
            && (!cat || (0, labAcervo_1.categoria)(((_a = d.arquivo) === null || _a === void 0 ? void 0 : _a.mime) || '') === cat)
            && (!p.enviado_por || d.enviado_por_uid === p.enviado_por)
            && ['tipo', 'area', 'assunto', 'natureza'].every((k) => { var _a; return !p[k] || ((_a = d.classificacao) === null || _a === void 0 ? void 0 : _a[k]) === p[k]; })
            && (!p.situacao_ia || (((_b = d.ia) === null || _b === void 0 ? void 0 : _b.situacao) || 'sem_analise') === p.situacao_ia)
            && (!de || (d.data_documento || '') >= de) && (!ate || (d.data_documento || '9999') <= ate);
    };
    const CAMPOS_LISTA = ['titulo', 'descricao', 'arquivo', 'data_documento', 'colecoes', 'etiquetas', 'enviado_por', 'enviado_por_uid', 'criado_em', 'atualizado_em', 'acesso', 'sem_texto', 'versao', 'inicio', 'excluido_em', 'excluido_por', 'ia', 'sem_ia', 'classificacao', 'ementa.assunto', 'excluido', 'organization_id', 'fonte', 'pasta'];
    /** Busca por palavras e filtros (6.56: lê os candidatos em lotes de 1.000, até 20.000). */
    const porPalavras = async (naLixeira) => {
        const termos = naLixeira ? [] : (0, labAcervo_1.termosDaBusca)(String(p.q || ''));
        const colecao = (0, labAcervo_1.idsLimpos)([p.colecao])[0];
        const etiqueta = (0, labAcervo_1.etiquetasLimpas)([p.etiqueta])[0];
        let q = docs.where('organization_id', '==', orgId).where('excluido', '==', naLixeira);
        if (termos.length)
            q = q.where('termos', 'array-contains', termos[0]);
        else if (colecao)
            q = q.where('colecoes', 'array-contains', colecao);
        else if (etiqueta)
            q = q.where('etiquetas', 'array-contains', etiqueta);
        // ponytail: lê tudo o que passa no filtro do Firestore e confere acesso e filtros aqui (o acesso é por documento);
        // acima de MAX_CANDIDATOS, índice por pessoa e cursor do Firestore.
        q = q.select(...CAMPOS_LISTA, ...(termos.length > 1 ? ['termos'] : []));
        const lidos = [];
        for (;;) {
            const lote = await (lidos.length ? q.startAfter(lidos[lidos.length - 1]) : q).limit(1000).get();
            lidos.push(...lote.docs);
            if (lote.size < 1000 || lidos.length >= MAX_CANDIDATOS)
                break;
        }
        const candidatos = lidos.map((x) => ({ id: x.id, d: x.data() }))
            .filter(({ d }) => termos.slice(1).every((t) => (d.termos || []).includes(t)));
        await conferirFontes(candidatos);
        const lista = candidatos.filter(({ id, d }) => passaFiltros(id, d));
        return { lista, termos, limitado: lidos.length >= MAX_CANDIDATOS };
    };
    /** Busca híbrida: palavras + sentido (vetores), fundidas por RRF; acesso conferido em cada documento. */
    /** G1: `filtros` (do orquestrador) valem só nesta busca; as buscas do mesmo leitor rodam uma de cada vez. */
    const buscarHibrido = async (q, filtros) => {
        const antes = p;
        try {
            return await hibrido(q, filtros);
        }
        finally {
            if (filtros)
                p = Object.assign(Object.assign({}, antes), { q });
        }
    };
    const hibrido = async (q, filtros) => {
        p = Object.assign(Object.assign(Object.assign({}, p), (filtros || {})), { q });
        // Busca híbrida: palavras (lista acima) + sentido (vetores), fundidas por RRF; acesso conferido em cada documento.
        const consulta = String(p.q || '').trim().slice(0, 500);
        if (!consulta)
            throw new labAcervo_1.InvalidoAcervo('Escreva o que procura.');
        const cfgV = await (0, vetores_1.lerVetores)(db, orgId);
        const { lista, termos } = await porPalavras(false);
        const normal = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const noTitulo = (d) => termos.filter((t) => { var _a; return normal(`${d.titulo} ${((_a = d.ementa) === null || _a === void 0 ? void 0 : _a.assunto) || ''}`).includes(t); }).length;
        const palavras = [...lista].sort((a, b) => { var _a, _b, _c, _d; return noTitulo(b.d) - noTitulo(a.d) || (((_b = (_a = b.d.criado_em) === null || _a === void 0 ? void 0 : _a.toMillis) === null || _b === void 0 ? void 0 : _b.call(_a)) || 0) - (((_d = (_c = a.d.criado_em) === null || _c === void 0 ? void 0 : _c.toMillis) === null || _d === void 0 ? void 0 : _d.call(_c)) || 0); });
        const dados = new Map(lista.map((x) => [x.id, x.d]));
        const trechoDe = new Map();
        let sentido = [];
        let aviso = cfgV.ativo ? null : 'A busca por sentido não está ligada: o órgão não escolheu o modelo (Painel Administrativo › Laboratório › IA do acervo). Resultados só por palavras.';
        if (cfgV.ativo) {
            try {
                const { achados } = await (0, vetores_1.buscarSentido)(db, { orgId, escolha: cfgV.ativo, consulta, quem: eu });
                const melhor = new Map();
                for (const a of achados)
                    if (!melhor.has(a.doc_id))
                        melhor.set(a.doc_id, a);
                const faltam = [...melhor.keys()].filter((id) => !dados.has(id));
                for (let i = 0; i < faltam.length; i += 100) {
                    const lidos = await db.getAll(...faltam.slice(i, i + 100).map((id) => docs.doc(id)), { fieldMask: CAMPOS_LISTA });
                    lidos.forEach((x) => x.exists && dados.set(x.id, x.data()));
                }
                await conferirFontes([...melhor.keys()].filter((id) => { var _a; return ((_a = dados.get(id)) === null || _a === void 0 ? void 0 : _a.organization_id) === orgId; }).map((id) => ({ id, d: dados.get(id) })));
                sentido = [...melhor.keys()].filter((id) => {
                    const d = dados.get(id);
                    return !!d && d.organization_id === orgId && !d.excluido && passaFiltros(id, d);
                });
                for (const id of sentido) {
                    const a = melhor.get(id);
                    trechoDe.set(id, { texto: a.texto.slice(0, 600), pag_ini: a.pag_ini, pag_fim: a.pag_fim });
                }
            }
            catch (e) {
                if (!(e instanceof motor_1.Recusa || e instanceof ia_1.ErroIA || e instanceof labTrechos_1.InvalidoVetores))
                    throw e;
                aviso = `A busca por sentido falhou agora (${e.message}). Resultados só por palavras.`;
            }
        }
        let fundidos = (0, labTrechos_1.fundir)([{ ids: palavras.map((x) => x.id), peso: cfgV.peso_palavras }, { ids: sentido, peso: cfgV.peso_sentido }]);
        // A4: um modelo de texto do órgão reordena os primeiros resultados pela relevância (se configurado).
        let reordenado = false;
        if (cfgV.reordenar && fundidos.length > 1) {
            const topo = fundidos.slice(0, labTrechos_1.REORDENAR_QUANTOS);
            try {
                const r = await (0, motor_1.executarIA)(db, Object.assign(Object.assign({ orgId, uid: eu.uid, nome: eu.nome, finalidade: 'acervo_reordenar' }, cfgV.reordenar), { json: true, max_tokens: 800, sensivel: topo.some(({ id }) => { var _a, _b; return ((_b = (_a = dados.get(id)) === null || _a === void 0 ? void 0 : _a.acesso) === null || _b === void 0 ? void 0 : _b.modo) === 'restrito'; }), sistema: labTrechos_1.SISTEMA_REORDENAR, mensagens: [{ role: 'user', content: (0, labTrechos_1.pedidoReordenar)(consulta, topo.map(({ id }) => {
                                var _a, _b;
                                const d = dados.get(id);
                                return { titulo: String(d.titulo || ''), assunto: String(((_a = d.ementa) === null || _a === void 0 ? void 0 : _a.assunto) || ''), trecho: ((_b = trechoDe.get(id)) === null || _b === void 0 ? void 0 : _b.texto) || String(d.descricao || '') };
                            })) }] }));
                const ordem = (0, labTrechos_1.lerReordenacao)(r.texto, topo.length);
                if (ordem) {
                    fundidos = [...ordem.map((i) => topo[i]), ...fundidos.slice(topo.length)];
                    reordenado = true;
                }
                else
                    aviso = aviso || 'A reordenação não respondeu no formato esperado: resultados na ordem da busca.';
            }
            catch (e) {
                if (!(e instanceof motor_1.Recusa || e instanceof ia_1.ErroIA))
                    throw e;
                aviso = aviso || `A reordenação falhou agora (${e.message}). Resultados na ordem da busca.`;
            }
        }
        const porPalavra = new Set(palavras.map((x) => x.id));
        const porSentido = new Set(sentido);
        const { pagina, por_pagina, ini } = (0, labAcervo_1.paginaPedida)(p, fundidos.length);
        const itens = fundidos.slice(ini, ini + por_pagina).map(({ id }) => (Object.assign(Object.assign({}, resumo(id, dados.get(id), termos)), { achado: { palavras: porPalavra.has(id), sentido: porSentido.has(id), trecho: trechoDe.get(id) || null } })));
        return { itens, total: fundidos.length, pagina, por_pagina, aviso, sentido: !!cfgV.ativo && !aviso, reordenado };
    };
    return { conferirFontes, ve, passaFiltros, porPalavras, buscarHibrido };
}
exports.laboratorioAcervo = (0, https_1.onCall)({ region: helpers_1.REGION, timeoutSeconds: 540, memory: '2GiB' }, async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1, _2;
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
    const { motivo, org } = await (0, motor_1.bloqueioDoOrgao)(db, orgId);
    if (motivo)
        throw new https_1.HttpsError('failed-precondition', motivo);
    if (!(0, laboratorio_1.labDoOrgao)(org).acervo.ativo)
        throw new https_1.HttpsError('failed-precondition', 'O Acervo está desligado neste órgão.');
    const eu = {
        uid, nome: String(vinculo.user_name || request.auth.token.name || 'Usuário'),
        curador: (0, permissions_1.hasOrgPermission)(vinculo, 'acervo_curar'),
        enviar: (0, permissions_1.hasOrgPermission)(vinculo, 'acervo_enviar'),
        configurar: (0, permissions_1.hasOrgPermission)(vinculo, 'configure_laboratorio'),
    };
    const docs = db.collection(acervoDados_1.COL_DOCS);
    const { conferirFontes, ve, porPalavras, buscarHibrido } = leitorDoAcervo(db, orgId, vinculo, eu, p);
    const historico = (id, acao, detalhes = {}) => docs.doc(id).collection('historico').add(Object.assign({ acao, por: eu.nome, por_uid: uid, em: firestore_1.FieldValue.serverTimestamp() }, detalhes));
    const auditar = (acao, detalhes) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: eu.nome, action: acao, details: detalhes, timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    /** O documento, conferido o órgão e o acesso. `editar`: só quem enviou ou o curador (nunca item de fonte interna). */
    const carregar = async (idBruto, opcoes = {}) => {
        const id = String(idBruto || '');
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
            throw new https_1.HttpsError('invalid-argument', 'Documento inválido.');
        const s = await docs.doc(id).get();
        const d = s.data();
        if (s.exists && (d === null || d === void 0 ? void 0 : d.organization_id) === orgId)
            await conferirFontes([{ id, d }]);
        if (!s.exists || (d === null || d === void 0 ? void 0 : d.organization_id) !== orgId || !ve(id, d))
            throw new https_1.HttpsError('not-found', 'Documento não encontrado.');
        if (opcoes.editar && d.fonte)
            throw new https_1.HttpsError('failed-precondition', `Este documento vem de ${d.fonte.rotulo}: muda no módulo de origem e entra pela regra da fonte interna.`);
        if (opcoes.editar && d.pasta)
            throw new https_1.HttpsError('failed-precondition', `Este documento vem da pasta ${d.pasta.nome}: mude, mova ou apague o arquivo na pasta (${d.pasta.caminho}) e o acervo acompanha.`);
        if (!!d.excluido !== !!opcoes.lixeira)
            throw new https_1.HttpsError('failed-precondition', d.excluido ? 'O documento está na lixeira.' : 'O documento não está na lixeira.');
        if (opcoes.editar && !eu.curador && d.enviado_por_uid !== uid)
            throw new https_1.HttpsError('permission-denied', 'Só quem enviou o documento ou quem cura o acervo altera.');
        return { id, d: d };
    };
    /** Metadados do pedido, limpos (as coleções precisam existir no órgão). */
    const metadados = async (cfg) => {
        const colecoes = (0, labAcervo_1.idsLimpos)(p.colecoes);
        if (colecoes.length) {
            const existentes = await db.getAll(...colecoes.map((c) => db.collection(acervoDados_1.COL_COLECOES).doc(c)));
            if (existentes.some((c) => { var _a; return ((_a = c.data()) === null || _a === void 0 ? void 0 : _a.organization_id) !== orgId; }))
                throw new labAcervo_1.InvalidoAcervo('Coleção não encontrada.');
        }
        return {
            descricao: String(p.descricao || '').trim().slice(0, 2000),
            data_documento: (0, labAcervo_1.dataLimpa)(p.data_documento),
            colecoes,
            etiquetas: (0, labAcervo_1.etiquetasLimpas)(p.etiquetas),
            acesso: p.acesso ? (0, labAcervo_1.acessoLimpo)(p.acesso) : { modo: cfg.acesso_padrao, uids: [] },
            sem_ia: p.sem_ia === true,
        };
    };
    /** Análise automática ao enviar, se o órgão ligou e há modelo (cobrada de quem enviou). */
    /** 6.75: extrai e grava os campos por regra de um documento já guardado (e a data, se não havia). */
    const camposDoGuardado = async (id, d) => {
        var _a;
        const t = await (0, acervoDados_1.textoGuardado)(d.arquivo).catch(() => null);
        const plano = t ? (0, labAcervo_1.paraTexto)(t) : '';
        const campos = (0, labCampos_1.extrairCampos)(plano, String(d.titulo || ''));
        await docs.doc(id).update(Object.assign(Object.assign({ campos }, (!d.data_documento && campos.data ? { data_documento: campos.data } : {})), { termos: (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({}, d), { nome: (_a = d.arquivo) === null || _a === void 0 ? void 0 : _a.nome }), `${plano} ${(0, labAnalise_1.textoDaAnalise)(d.classificacao, d.ementa)}`) }));
        return campos;
    };
    const filaAutomatica = async (lista) => {
        const [{ ia }, v] = await Promise.all([(0, acervoDados_2.lerIAdoAcervo)(db, orgId), (0, vetores_1.lerVetores)(db, orgId)]);
        const ids = lista.filter((x) => !x.sem_ia).map((x) => x.id);
        if (!ia.automatico || (!ia.leitura && !ia.analise && !(0, labTrechos_1.modeloParaVetorizar)(v)) || !ids.length)
            return 0;
        return IA.enfileirarComTarefa(db, orgId, ids, eu, 'envio', { lote: true });
    };
    /** Documentos de um escopo, para estimar e pôr na fila (só os que a pessoa vê, fora da lixeira e sem "fora da IA"). */
    const escopo = async () => {
        if (p.escopo === 'doc') {
            const { id, d } = await carregar(p.id);
            if (!eu.curador && (d.fonte || d.enviado_por_uid !== uid))
                throw new https_1.HttpsError('permission-denied', 'Só quem enviou o documento ou quem cura o acervo pede a análise.');
            return [{ id, d }];
        }
        if (!eu.curador)
            throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo analisa em lote.');
        const livre = (d) => { var _a, _b; return !d.sem_ia && (p.escopo !== 'pendentes' || ((_a = d.ia) === null || _a === void 0 ? void 0 : _a.situacao) !== 'concluido') && !['na_fila', 'processando', 'em_lote'].includes((_b = d.ia) === null || _b === void 0 ? void 0 : _b.situacao); };
        if (p.escopo === 'ids') {
            // 6.58: os arquivos escolhidos no Organizar com IA (filtros e prioridade), até 500 por pedido; só os ainda sem análise.
            const ids = (0, labAcervo_1.idsLimpos)(p.ids, 500);
            if (!ids.length)
                return [];
            return (await db.getAll(...ids.map((id) => docs.doc(id)))).map((x) => ({ id: x.id, d: x.data() }))
                .filter(({ d }) => { var _a; return d && d.organization_id === orgId && !d.excluido && ((_a = d.ia) === null || _a === void 0 ? void 0 : _a.situacao) !== 'concluido' && livre(d); });
        }
        let q = docs.where('organization_id', '==', orgId).where('excluido', '==', false);
        if (p.escopo === 'colecao')
            q = q.where('colecoes', 'array-contains', (0, labAcervo_1.idsLimpos)([p.colecao])[0] || '-');
        const snap = await q.select('arquivo', 'caracteres', 'inicio', 'ia', 'sem_ia', 'acesso', 'enviado_por_uid').limit(5000).get();
        return snap.docs.map((x) => ({ id: x.id, d: x.data() }))
            .filter(({ d }) => livre(d));
    };
    try {
        if (p.action === 'estado') {
            const [cfg, cols, membros, ia, naFila, processando, vetores] = await Promise.all([
                lerConfigAcervo(db, orgId),
                db.collection(acervoDados_1.COL_COLECOES).where('organization_id', '==', orgId).get(),
                db.collection('userOrganizations').where('organization_id', '==', orgId).select('user_id', 'user_name', 'active', 'org_suspended', 'user_blocked').get(),
                (0, acervoDados_2.lerIAdoAcervo)(db, orgId),
                docs.where('organization_id', '==', orgId).where('ia.situacao', '==', 'na_fila').count().get(),
                docs.where('organization_id', '==', orgId).where('ia.situacao', '==', 'processando').count().get(),
                (0, vetores_1.lerVetores)(db, orgId),
            ]);
            const faltamTroca = vetores.alvo && vetores.ativo
                ? (await docs.where('organization_id', '==', orgId).where('vetores.chave', '==', (0, labTrechos_1.chaveModelo)(vetores.ativo)).count().get()).data().count : 0;
            return Object.assign(Object.assign(Object.assign(Object.assign({ config: cfg, pode: { enviar: eu.enviar, curar: eu.curador, configurar: eu.configurar } }, (eu.curador || eu.configurar ? { regras: ia.regras, regras_onde: labRegras_1.ONDE } : {})), { ia: Object.assign(Object.assign({}, ia.ia), { taxonomia: ia.taxonomia, fila: { na_fila: naFila.data().count, processando: processando.data().count }, situacoes: labAnalise_1.SITUACOES_IA }), vetores: { ativo: vetores.ativo, alvo: vetores.alvo, peso_palavras: vetores.peso_palavras, peso_sentido: vetores.peso_sentido, reordenar: vetores.reordenar, contexto: vetores.contexto, faltam_troca: faltamTroca, local_no_ar: eu.configurar ? !!(await (0, servicosDocumento_1.urlDoServico)('ia_local')) : undefined } }), (eu.configurar ? { modelos: await (0, motor_1.modelosParaEscolha)(db, orgId) } : {})), { 
                // Entrada SIGO (6.50): pastas da rede para onde quem envia pode mandar o arquivo em vez de guardá-lo no SIGO.
                destinos_pasta: (eu.enviar || eu.curador) ? await require('./pastas').destinosEntrada(db, orgId) : [], eu: uid, colecoes: cols.docs.map((c) => (Object.assign({ id: c.id, nome: c.data().nome, descricao: c.data().descricao || '' }, (c.data().wiki ? { wiki: true } : {})))).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), membros: membros.docs.filter((m) => !(0, vinculo_1.vinculoBloqueado)(m.data())).map((m) => ({ uid: m.data().user_id, nome: m.data().user_name || 'Sem nome' }))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) });
        }
        // E6: banco de teses. A tese entra como documento de texto na coleção "Teses" e segue o caminho do envio comum
        // (cota, repetido, histórico, fila da IA). A coleção é criada na primeira tese. Se a resposta de origem usou
        // documento de acesso restrito, a tese nasce com acesso restrito (quem a guardou e quem cura o acervo).
        let tese = null;
        if (p.action === 'tese_guardar') {
            if (!eu.enviar && !eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Sua conta não tem a atribuição "Enviar ao acervo".');
            const t = (0, labAcervo_1.teseLimpa)(p.titulo, p.texto);
            // F2: com a busca por sentido ligada, avisa de teses parecidas que a pessoa vê antes de guardar outra.
            const cfgV = p.mesmo_assim === true ? null : await (0, vetores_1.lerVetores)(db, orgId);
            if (cfgV === null || cfgV === void 0 ? void 0 : cfgV.ativo) {
                try {
                    const { achados } = await (0, vetores_1.buscarSentido)(db, { orgId, escolha: cfgV.ativo, consulta: t.md.slice(0, 2000), quem: eu, limite: 20 });
                    const perto = [...new Set(achados.filter((a) => a.distancia <= labTrechos_1.LIMIAR_TESE_PARECIDA * (0, labTrechos_2.escalaDistancia)(cfgV.ativo)).map((a) => a.doc_id))].slice(0, 10);
                    const parecidas = (perto.length ? await db.getAll(...perto.map((i) => docs.doc(i))) : [])
                        .filter((s) => { const d = s.data(); return !!d && d.organization_id === orgId && !d.excluido && (d.etiquetas || []).includes(labAcervo_1.ETIQUETA_TESE) && (0, labAcervo_1.podeVer)(d, eu); })
                        .slice(0, 3).map((s) => ({ id: s.id, titulo: String(s.data().titulo) }));
                    if (parecidas.length)
                        return { parecidas };
                }
                catch (e) {
                    if (!(e instanceof motor_1.Recusa || e instanceof ia_1.ErroIA || e instanceof labTrechos_1.InvalidoVetores))
                        throw e;
                }
            }
            const cols = db.collection(acervoDados_1.COL_COLECOES);
            let colecao = (_a = (await cols.where('organization_id', '==', orgId).where('banco_teses', '==', true).limit(1).get()).docs[0]) === null || _a === void 0 ? void 0 : _a.id;
            if (!colecao) {
                const ref = cols.doc();
                await ref.set({ organization_id: orgId, nome: labAcervo_1.NOME_COLECAO_TESES, descricao: 'Banco de teses do órgão: entendimentos reutilizáveis guardados a partir do assistente.', banco_teses: true, criado_por: eu.nome, criado_em: firestore_1.FieldValue.serverTimestamp() });
                await auditar('LABORATORIO_ACERVO_COLECAO_SALVA', { id: ref.id, nome: labAcervo_1.NOME_COLECAO_TESES, banco_teses: true });
                colecao = ref.id;
            }
            const origem = (0, labAcervo_1.idsLimpos)(p.fontes, 30);
            const restrita = origem.length > 0 && (await db.getAll(...origem.map((i) => docs.doc(i)))).some((s) => { var _a, _b, _c; return ((_a = s.data()) === null || _a === void 0 ? void 0 : _a.organization_id) === orgId && ((_c = (_b = s.data()) === null || _b === void 0 ? void 0 : _b.acesso) === null || _c === void 0 ? void 0 : _c.modo) === 'restrito'; });
            tese = { colecao, restrita };
            Object.assign(p, {
                action: 'enviar', mime: 'text/markdown', base64: Buffer.from(t.md, 'utf8').toString('base64'), envio: undefined, doc_id: undefined, forcar: false,
                nome_arquivo: t.nome_arquivo, titulo: t.titulo, colecoes: [colecao], etiquetas: [labAcervo_1.ETIQUETA_TESE], descricao: 'Tese guardada a partir do assistente.',
                data_documento: undefined, sem_ia: false, acesso: restrita ? { modo: 'restrito', uids: [] } : undefined,
            });
        }
        // 6.79: wiki do órgão. A IA compila um RASCUNHO a partir de documentos escolhidos por quem cura o acervo; nada é
        // guardado aqui. A publicação (abaixo) é da pessoa, e só passa com fonte em cada afirmação.
        let wiki = null;
        if (p.action === 'wiki_compilar' || p.action === 'wiki_publicar') {
            if (!eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Curar o acervo" compila e publica páginas da wiki.');
            const ids = (0, labAcervo_1.idsLimpos)(p.fontes, labWiki_1.MAX_FONTES_WIKI + 1);
            if (!ids.length)
                throw new labAcervo_1.InvalidoAcervo('Escolha ao menos um documento do acervo como fonte.');
            if (ids.length > labWiki_1.MAX_FONTES_WIKI)
                throw new labAcervo_1.InvalidoAcervo(`Até ${labWiki_1.MAX_FONTES_WIKI} documentos por página.`);
            // Só documentos que a pessoa vê (carregar recusa os demais); página da wiki não é fonte de outra página.
            const origem = [];
            for (const i of ids)
                origem.push(await carregar(i));
            const naoServe = origem.find((x) => (x.d.etiquetas || []).includes(labWiki_1.ETIQUETA_WIKI));
            if (naoServe)
                throw new labAcervo_1.InvalidoAcervo(`"${naoServe.d.titulo}" é uma página da wiki: use os documentos de origem como fonte.`);
            const restrita = origem.some((x) => { var _a; return ((_a = x.d.acesso) === null || _a === void 0 ? void 0 : _a.modo) === 'restrito'; });
            const fontes = origem.map((x, k) => { var _a; return ({ n: k + 1, id: x.id, titulo: String(x.d.titulo || ((_a = x.d.arquivo) === null || _a === void 0 ? void 0 : _a.nome) || 'Documento') }); });
            if (p.action === 'wiki_compilar') {
                const tema = String(p.tema || '').replace(/\s+/g, ' ').trim().slice(0, 200);
                if (tema.length < 5)
                    throw new labAcervo_1.InvalidoAcervo('Escreva o tema da página (ao menos 5 letras).');
                const foraDaIA = origem.find((x) => x.d.sem_ia);
                if (foraDaIA)
                    throw new labAcervo_1.InvalidoAcervo(`"${foraDaIA.d.titulo}" está marcado para não ir à IA: tire-o das fontes.`);
                const { ia } = await (0, acervoDados_2.lerIAdoAcervo)(db, orgId);
                if (!ia.analise)
                    throw new labAcervo_1.InvalidoAcervo('Escolha o analista em Painel Administrativo › Laboratório › IA do acervo: é ele quem escreve o rascunho.');
                const textos = [];
                for (const [k, x] of origem.entries()) {
                    const t = await (0, acervoDados_1.textoGuardado)(x.d.arquivo).catch(() => null);
                    const texto = (t ? (0, labAcervo_1.paraTexto)(t) : '').trim();
                    if (!texto)
                        throw new labAcervo_1.InvalidoAcervo(`"${x.d.titulo}" não tem texto lido: tire-o das fontes.`);
                    textos.push({ n: k + 1, titulo: fontes[k].titulo, texto });
                }
                const r = await (0, tarefasAcao_1.comTarefa)(db, 'wiki', { organization_id: orgId, uid, por: eu.nome, nome: `Página da wiki: ${tema}`, abre: { tipo: 'acervo' } }, () => (0, motor_1.executarIA)(db, Object.assign(Object.assign({ orgId, uid, nome: eu.nome, finalidade: 'acervo_wiki' }, ia.analise), { sistema: labWiki_1.SISTEMA_WIKI, max_tokens: 2500, sensivel: restrita, mensagens: [{ role: 'user', content: (0, labWiki_1.pedidoWiki)(tema, textos) }] })));
                const texto = (0, labWiki_1.rascunhoLimpo)(r.texto);
                await auditar('LABORATORIO_WIKI_COMPILADA', { tema, fontes: ids, custo_brl: r.custo_brl, modelo: ia.analise.modelo });
                return {
                    titulo: tema, texto, fontes: fontes.map((f, k) => { var _a; return (Object.assign(Object.assign({}, f), { restrito: ((_a = origem[k].d.acesso) === null || _a === void 0 ? void 0 : _a.modo) === 'restrito', cortado: textos[k].texto.length > labWiki_1.MAX_CHARS_FONTE })); }),
                    sem_fonte: (0, labWiki_1.afirmacoesSemFonte)(texto, fontes.length), restrita, custo_brl: r.custo_brl, modelo: ia.analise.modelo,
                };
            }
            const pag = (0, labWiki_1.paginaWiki)(p.titulo, p.texto, fontes);
            const cols = db.collection(acervoDados_1.COL_COLECOES);
            let colecao = (_b = (await cols.where('organization_id', '==', orgId).where('wiki', '==', true).limit(1).get()).docs[0]) === null || _b === void 0 ? void 0 : _b.id;
            if (!colecao) {
                const ref = cols.doc();
                await ref.set({ organization_id: orgId, nome: labWiki_1.NOME_COLECAO_WIKI, descricao: 'Wiki do órgão: páginas compiladas pela IA a partir do acervo, revistas e publicadas por quem cura.', wiki: true, criado_por: eu.nome, criado_em: firestore_1.FieldValue.serverTimestamp() });
                await auditar('LABORATORIO_ACERVO_COLECAO_SALVA', { id: ref.id, nome: labWiki_1.NOME_COLECAO_WIKI, wiki: true });
                colecao = ref.id;
            }
            wiki = { colecao, restrita };
            await auditar('LABORATORIO_WIKI_PUBLICADA', { titulo: pag.titulo, fontes: ids, restrita });
            // Sigilo herdado: fonte restrita deixa a página restrita (quem publicou e quem cura o acervo).
            Object.assign(p, {
                action: 'enviar', mime: 'text/markdown', base64: Buffer.from(pag.md, 'utf8').toString('base64'), envio: undefined, doc_id: undefined, forcar: false,
                nome_arquivo: pag.nome_arquivo, titulo: pag.titulo, colecoes: [colecao], etiquetas: [labWiki_1.ETIQUETA_WIKI], descricao: `Página da wiki compilada de ${fontes.length} documento(s) do acervo e revista por ${eu.nome}.`,
                data_documento: undefined, sem_ia: false, acesso: restrita ? { modo: 'restrito', uids: [] } : undefined,
            });
        }
        if (p.action === 'enviar') {
            const mime = String(p.mime || '');
            if (!labAcervo_1.MIMES_ACERVO.has(mime))
                throw new labAcervo_1.InvalidoAcervo('Tipo de arquivo não aceito no acervo.');
            const nomeArquivo = String(p.nome_arquivo || 'arquivo').slice(0, 200);
            const cfg = await lerConfigAcervo(db, orgId);
            const buf = await (0, arquivos_1.lerArquivoEnviado)(p, uid, mime);
            if (buf.length > cfg.max_mb * 1024 * 1024)
                throw new labAcervo_1.InvalidoAcervo(`O órgão aceita arquivos de até ${cfg.max_mb} MB.`);
            // Nova versão de um documento que já existe.
            if (p.doc_id) {
                if (mime === labAcervo_1.MIME_ZIP)
                    throw new labAcervo_1.InvalidoAcervo('Uma nova versão é um arquivo só, não um ZIP.');
                const { id, d } = await carregar(p.doc_id, { editar: true });
                const g = await guardarArquivo(orgId, id, buf, mime, nomeArquivo, d.titulo, eu.nome);
                await docs.doc(id).collection('versoes').doc(d.arquivo.id).set(Object.assign(Object.assign({}, d.arquivo), { versao: d.versao || 1 }));
                await (0, vetores_1.apagarTrechosDoDoc)(db, id);
                await docs.doc(id).update(Object.assign(Object.assign({ vetores: firestore_1.FieldValue.delete() }, ((0, labRegras_1.livreParaRegra)(d.classificacao) ? await (0, acervoDados_1.classificacaoPorRegra)(db, orgId, { nome: `${d.titulo} ${nomeArquivo}`, texto: g.plano, tipo_documento: g.campos.tipo_documento }) : {})), { campos: g.campos, arquivo: g.arquivo, sha256: g.arquivo.sha256, versao: (d.versao || 1) + 1, sem_texto: !g.plano.trim(), inicio: g.plano.slice(0, 1500), caracteres: g.plano.length, termos: (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({}, d), { nome: nomeArquivo }), `${g.plano} ${(0, labAnalise_1.textoDaAnalise)(d.classificacao, d.ementa)}`), atualizado_em: firestore_1.FieldValue.serverTimestamp() }));
                await historico(id, 'nova_versao', { versao: (d.versao || 1) + 1, nome: nomeArquivo });
                const naFila = await filaAutomatica([{ id, sem_ia: !!d.sem_ia }]);
                return { criados: [{ id, titulo: d.titulo }], duplicados: [], recusados: [], na_fila: naFila };
            }
            if (!eu.enviar && !eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Sua conta não tem a atribuição "Enviar ao acervo".');
            const meta = await metadados(cfg);
            const arquivos = [];
            const recusados = [];
            if (mime === labAcervo_1.MIME_ZIP) {
                const { abrirZip } = require('../secretaria/conversaoComum');
                const zip = await abrirZip(buf, 'O ZIP não pôde ser aberto (danificado ou protegido por senha).');
                for (const f of Object.values(zip.files)) {
                    const nome = f.name.split('/').pop() || '';
                    if (f.dir || !nome || nome.startsWith('.') || f.name.startsWith('__MACOSX/'))
                        continue;
                    const m = (0, labAcervo_1.mimeDoNome)(nome);
                    if (!m || m === labAcervo_1.MIME_ZIP) {
                        recusados.push({ nome, motivo: 'tipo não aceito' });
                        continue;
                    }
                    if (arquivos.length >= MAX_ZIP_ARQUIVOS) {
                        recusados.push({ nome, motivo: `o ZIP passa de ${MAX_ZIP_ARQUIVOS} arquivos` });
                        continue;
                    }
                    const b = await f.async('nodebuffer');
                    if (b.length > cfg.max_mb * 1024 * 1024) {
                        recusados.push({ nome, motivo: `acima de ${cfg.max_mb} MB` });
                        continue;
                    }
                    if (!(0, arquivo_1.conteudoConfere)(b, m)) {
                        recusados.push({ nome, motivo: 'o conteúdo não confere com o tipo' });
                        continue;
                    }
                    arquivos.push({ nome, mime: m, buf: b });
                }
            }
            else
                arquivos.push({ nome: nomeArquivo, mime, buf });
            // Entrada SIGO (6.50): vai para a pasta da rede escolhida, não para o SIGO; entra no acervo quando a pasta for lida.
            if (p.pasta_destino && !tese) {
                const P = require('./pastas');
                const r = await P.guardarEntradas(db, orgId, p.pasta_destino, arquivos, { uid, nome: eu.nome });
                return Object.assign(Object.assign({ criados: [], duplicados: [], na_fila: 0 }, r), { recusados: [...recusados, ...r.recusados] });
            }
            // Etapa 15: cota da plataforma de documentos por órgão (conta os da lixeira e os de fontes internas).
            await (0, cotas_1.exigirDentroDaCota)('lab_docs_por_orgao', (await docs.where('organization_id', '==', orgId).count().get()).data().count, arquivos.length, db);
            const criados = [];
            const duplicados = [];
            for (const a of arquivos) {
                const sha = (0, crypto_1.createHash)('sha256').update(a.buf).digest('hex');
                if (!p.forcar) {
                    const igual = (await docs.where('organization_id', '==', orgId).where('sha256', '==', sha).limit(1).get()).docs[0];
                    if (igual) {
                        duplicados.push({ nome: a.nome, existente: { id: igual.id, titulo: igual.data().titulo, na_lixeira: !!igual.data().excluido } });
                        continue;
                    }
                }
                const titulo = (arquivos.length === 1 && String(p.titulo || '').trim()) ? String(p.titulo).trim().slice(0, 300) : semExtensao(a.nome).slice(0, 300);
                const id = docs.doc().id;
                const g = await guardarArquivo(orgId, id, a.buf, a.mime, a.nome, titulo, eu.nome);
                await docs.doc(id).set(Object.assign(Object.assign(Object.assign(Object.assign({ 
                    // 6.75: sem data informada, vale a que a regra achou no texto.
                    organization_id: orgId, titulo }, meta), { data_documento: meta.data_documento || g.campos.data || null, campos: g.campos }), (await (0, acervoDados_1.classificacaoPorRegra)(db, orgId, { nome: `${titulo} ${a.nome}`, texto: g.plano, tipo_documento: g.campos.tipo_documento }))), { arquivo: g.arquivo, sha256: g.arquivo.sha256, versao: 1, sem_texto: !g.plano.trim(), inicio: g.plano.slice(0, 1500), caracteres: g.plano.length, termos: (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({ titulo }, meta), { nome: a.nome }), g.plano), enviado_por: eu.nome, enviado_por_uid: uid, criado_em: firestore_1.FieldValue.serverTimestamp(), atualizado_em: firestore_1.FieldValue.serverTimestamp(), excluido: false }));
                await historico(id, 'enviado', Object.assign({ nome: a.nome }, (mime === labAcervo_1.MIME_ZIP ? { zip: nomeArquivo } : {})));
                criados.push({ id, titulo });
            }
            const naFila = await filaAutomatica(criados.map((c) => ({ id: c.id, sem_ia: meta.sem_ia })));
            return Object.assign(Object.assign({ criados, duplicados, recusados, na_fila: naFila }, (tese ? { tese } : {})), (wiki ? { wiki } : {}));
        }
        if (p.action === 'listar' || p.action === 'lixeira') {
            const naLixeira = p.action === 'lixeira';
            if (naLixeira && !eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo vê a lixeira.');
            if (naLixeira) {
                // Limpeza preguiçosa: o que passou do prazo sai de vez quando alguém abre a lixeira.
                const cfg = await lerConfigAcervo(db, orgId);
                const velhos = (await docs.where('organization_id', '==', orgId).where('excluido', '==', true).select('excluido_em').limit(500).get()).docs
                    .filter((x) => { var _a, _b; return (0, labAcervo_1.lixeiraVencida)(((_b = (_a = x.data().excluido_em) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) || null, cfg.lixeira_dias); }).slice(0, 50);
                for (const v of velhos)
                    await excluirDeVez(db, orgId, v.id);
            }
            const { lista, termos, limitado } = await porPalavras(naLixeira);
            const itens = lista.map(({ id, d }) => resumo(id, d, termos));
            const ordem = String(p.ordem || 'recentes');
            itens.sort((a, b) => (ordem === 'titulo' ? a.titulo.localeCompare(b.titulo, 'pt-BR')
                : ordem === 'data' ? String(b.data_documento || '').localeCompare(String(a.data_documento || ''))
                    : String(b.criado_em || '').localeCompare(String(a.criado_em || ''))));
            const { pagina, por_pagina, ini } = (0, labAcervo_1.paginaPedida)(p, itens.length);
            return { itens: itens.slice(ini, ini + por_pagina), total: itens.length, pagina, por_pagina, limitado };
        }
        if (p.action === 'buscar')
            return await buscarHibrido(p.q);
        if (p.action === 'abrir') {
            const { id, d } = await carregar(p.id, { lixeira: !!p.lixeira });
            const [versoes, hist] = await Promise.all([
                docs.doc(id).collection('versoes').get(),
                docs.doc(id).collection('historico').orderBy('em', 'desc').limit(100).get(),
            ]);
            // Pasta da rede (6.46/6.47): se a pasta permite "Buscar o original" e em que pé está o pedido.
            const regraPasta = d.pasta ? (await db.collection('labPastas').doc(String(d.pasta.regra_id)).get()).data() : null;
            const originalVale = !!d.pasta && !!d.arquivo.original_path && Number(d.pasta.original_expira_em) > Date.now();
            // 6.75: documento de antes dos campos por regra ganha os seus na primeira vez que é aberto.
            if (((_c = d.campos) === null || _c === void 0 ? void 0 : _c.v) !== labCampos_1.VERSAO_CAMPOS && ((_d = d.arquivo) === null || _d === void 0 ? void 0 : _d.texto_path)) {
                d.campos = await camposDoGuardado(id, d);
            }
            return Object.assign(Object.assign({}, resumo(id, d)), { campos: ((_e = d.campos) === null || _e === void 0 ? void 0 : _e.v) === labCampos_1.VERSAO_CAMPOS ? d.campos : null, pasta: d.pasta ? {
                    nome: d.pasta.nome, caminho: d.pasta.caminho, pode_buscar: !!(regraPasta === null || regraPasta === void 0 ? void 0 : regraPasta.ativa) && !!(regraPasta === null || regraPasta === void 0 ? void 0 : regraPasta.permitir_original),
                    original_ate: originalVale ? new Date(Number(d.pasta.original_expira_em)).toISOString() : null,
                    original_pedido: d.pasta.original_pedido || null, original_erro: d.pasta.original_erro || null,
                    // Google Drive (6.49): o original é baixado do Drive na hora; o link abre no Drive.
                    drive: !!d.pasta.drive_id,
                } : null, arquivo: {
                    nome: d.arquivo.nome, mime: d.arquivo.mime, tamanho: d.arquivo.tamanho, sha256: d.arquivo.sha256, paginas: d.arquivo.paginas,
                    tem_leitura: !!d.arquivo.leitura_path || (d.arquivo.mime === 'application/pdf' && !!d.arquivo.original_path && (!d.pasta || originalVale)), tem_texto: !!d.arquivo.texto_path,
                    tem_original: (!!d.arquivo.original_path && (!d.pasta || originalVale)) || (!!((_f = d.pasta) === null || _f === void 0 ? void 0 : _f.drive_id) && !!(regraPasta === null || regraPasta === void 0 ? void 0 : regraPasta.ativa)),
                }, versoes: versoes.docs.map((v) => { var _a, _b, _c, _d; return ({ id: v.id, versao: v.data().versao, nome: v.data().nome, tamanho: v.data().tamanho, sha256: v.data().sha256, por: v.data().por, em: ((_d = (_c = (_b = (_a = v.data().em) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c.toISOString) === null || _d === void 0 ? void 0 : _d.call(_c)) || null }); })
                    .sort((a, b) => b.versao - a.versao), historico: hist.docs.map((h) => ({ acao: h.data().acao, por: h.data().por, em: iso(h.data().em), nome: h.data().nome || null, versao: h.data().versao || null })), pode_editar: !d.fonte && !d.pasta && (eu.curador || d.enviado_por_uid === uid), pode_revisar: eu.curador, analise: {
                    ia: d.ia ? { situacao: d.ia.situacao, erro: d.ia.erro || null, motivo: d.ia.motivo || null, passos: semData(d.ia.passos || {}), custo_brl: d.ia.custo_brl || 0, pedido_por: d.ia.pedido_por || null, atualizado_em: iso(d.ia.atualizado_em) } : null,
                    classificacao: semData(d.classificacao), ementa: semData(d.ementa), pontos: semData(d.pontos),
                } });
        }
        if (p.action === 'texto') {
            const { d } = await carregar(p.id);
            const t = await (0, acervoDados_1.textoGuardado)(d.arquivo);
            if (!t)
                return { formato: 'texto', conteudo: '', vazio: true };
            const f = String(p.formato || 'markdown');
            return { formato: f, conteudo: f === 'json' ? JSON.stringify(t, null, 2) : f === 'texto' ? (0, labAcervo_1.paraTexto)(t) : (0, labAcervo_1.paraMarkdown)(t), vazio: !(0, labAcervo_1.paraTexto)(t).trim() };
        }
        if (p.action === 'baixar') {
            const { id, d } = await carregar(p.id, { lixeira: !!p.lixeira });
            let arq = d.arquivo;
            if (p.versao_id && p.versao_id !== arq.id) {
                const v = await docs.doc(id).collection('versoes').doc(String(p.versao_id)).get();
                if (!v.exists)
                    throw new https_1.HttpsError('not-found', 'Versão não encontrada.');
                arq = v.data();
            }
            const base = (0, labAcervo_1.nomeSeguro)(semExtensao(d.titulo));
            const formato = String(p.formato || 'original');
            // Google Drive (6.49): o original vem do Drive na hora, pela conexão do órgão (a pasta precisa estar ligada).
            if (formato === 'original' && ((_g = d.pasta) === null || _g === void 0 ? void 0 : _g.drive_id) && !p.versao_id) {
                const r = (await db.collection('labPastas').doc(String(d.pasta.regra_id)).get()).data();
                if (!(r === null || r === void 0 ? void 0 : r.ativa) || r.excluida)
                    throw new https_1.HttpsError('failed-precondition', 'A pasta do Google Drive deste documento está desligada.');
                const D = require('./drive');
                let buf;
                try {
                    buf = await D.baixarDoDrive(db, orgId, String(d.pasta.drive_id), String(d.pasta.drive_mime || ''));
                }
                catch (e) {
                    if (e instanceof D.ErroDrive)
                        throw new https_1.HttpsError('failed-precondition', e.message);
                    throw e;
                }
                await auditar('LABORATORIO_DRIVE_ORIGINAL_BAIXADO', { documento: id, arquivo: d.pasta.rel });
                return (0, arquivos_1.entregar)(buf, (0, labAcervo_1.nomeSeguro)(arq.nome), arq.mime, uid);
            }
            if ((formato === 'original' || formato === 'leitura') && !arq.original_path && !arq.leitura_path) {
                throw new https_1.HttpsError('failed-precondition', d.fonte ? `Este item de ${d.fonte.rotulo} não tem arquivo: baixe o texto ou abra no módulo de origem.`
                    : d.pasta ? `O original está na pasta da rede: ${d.pasta.caminho}. Abra por um computador com acesso à pasta ou baixe o texto.` : 'Este documento não tem o arquivo original.');
            }
            // Original de pasta da rede: só enquanto a cópia temporária vale e a pasta ainda permite.
            if (d.pasta && (formato === 'original' || formato === 'leitura')) {
                const r = (await db.collection('labPastas').doc(String(d.pasta.regra_id)).get()).data();
                if (!(Number(d.pasta.original_expira_em) > Date.now()) || !(r === null || r === void 0 ? void 0 : r.permitir_original)) {
                    throw new https_1.HttpsError('failed-precondition', `O original está na pasta da rede: ${d.pasta.caminho}. Use "Buscar o original" (se a pasta permitir) ou abra pelo caminho.`);
                }
                await auditar('LABORATORIO_PASTA_ORIGINAL_BAIXADO', { documento: id, arquivo: d.pasta.rel });
            }
            if (formato === 'original')
                return (0, arquivos_1.entregar)(await (0, arquivos_1.lerOriginal)({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), (0, labAcervo_1.nomeSeguro)(arq.nome), arq.mime, uid);
            if (formato === 'leitura') {
                if (arq.leitura_path) {
                    const [b] = await (0, acervoDados_1.bucket)().file(arq.leitura_path).download();
                    return (0, arquivos_1.entregar)(b, `${base}.pdf`, 'application/pdf', uid);
                }
                if (arq.mime === 'application/pdf')
                    return (0, arquivos_1.entregar)(await (0, arquivos_1.lerOriginal)({ storage_path: arq.original_path, compactado: arq.compactado || undefined }), `${base}.pdf`, 'application/pdf', uid);
                throw new https_1.HttpsError('failed-precondition', 'Este documento não tem versão de leitura. Baixe o original.');
            }
            const t = await (0, acervoDados_1.textoGuardado)(arq);
            if (!t)
                throw new https_1.HttpsError('failed-precondition', 'Este documento não tem texto extraído.');
            if (formato === 'json')
                return (0, arquivos_1.entregar)(Buffer.from(JSON.stringify(t, null, 2), 'utf8'), `${base}.json`, 'application/json', uid);
            // 6.77: o Markdown baixado leva no cabeçalho o que a regra e a análise acharam (documento reconstruído).
            if (formato === 'markdown') {
                const c = d.classificacao || {};
                const k = (!p.versao_id && d.campos) || {};
                const meta = { titulo: d.titulo, arquivo: arq.nome, tipo: c.tipo || ((_h = d.ementa) === null || _h === void 0 ? void 0 : _h.tipo_documento) || k.tipo_documento, numero: ((_j = d.ementa) === null || _j === void 0 ? void 0 : _j.numero) || k.numero, data: d.data_documento || k.data, area: c.area, assunto: c.assunto, processos: k.processos, normas: k.normas };
                return (0, arquivos_1.entregar)(Buffer.from((0, labAcervo_1.paraMarkdown)(t, meta), 'utf8'), `${base}.md`, 'text/markdown', uid);
            }
            return (0, arquivos_1.entregar)(Buffer.from((0, labAcervo_1.paraTexto)(t), 'utf8'), `${base}.txt`, 'text/plain', uid);
        }
        if (p.action === 'pedir_original') {
            const { id, d } = await carregar(p.id);
            if (!d.pasta)
                throw new labAcervo_1.InvalidoAcervo('Só documentos de pasta da rede têm o original buscado sob pedido.');
            const { pedirOriginal } = require('./pastas');
            const { InvalidoPasta } = require('../shared/labPastas');
            try {
                return await pedirOriginal(db, orgId, id, d, { uid, nome: eu.nome });
            }
            catch (e) {
                if (e instanceof InvalidoPasta)
                    throw new labAcervo_1.InvalidoAcervo(e.message);
                throw e;
            }
        }
        if (p.action === 'editar') {
            const { id, d } = await carregar(p.id, { editar: true });
            const cfg = await lerConfigAcervo(db, orgId);
            const titulo = String(p.titulo || '').trim().slice(0, 300);
            if (!titulo)
                throw new labAcervo_1.InvalidoAcervo('Dê um título ao documento.');
            const meta = await metadados(cfg);
            const t = await (0, acervoDados_1.textoGuardado)(d.arquivo);
            if (meta.sem_ia && d.vetores)
                await (0, vetores_1.apagarTrechosDoDoc)(db, id);
            await docs.doc(id).update(Object.assign(Object.assign(Object.assign({ titulo }, meta), (meta.sem_ia && d.vetores ? { vetores: firestore_1.FieldValue.delete() } : {})), { termos: (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({ titulo }, meta), { nome: d.arquivo.nome }), t ? (0, labAcervo_1.paraTexto)(t) : ''), atualizado_em: firestore_1.FieldValue.serverTimestamp() }));
            await historico(id, 'editado');
            return { success: true };
        }
        if (p.action === 'excluir') {
            const { id } = await carregar(p.id, { editar: true });
            await docs.doc(id).update({ excluido: true, excluido_em: firestore_1.FieldValue.serverTimestamp(), excluido_por: eu.nome });
            await historico(id, 'excluido');
            return { success: true };
        }
        if (p.action === 'restaurar' || p.action === 'excluir_de_vez') {
            if (!eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo mexe na lixeira.');
            const { id, d } = await carregar(p.id, { lixeira: true });
            if (p.action === 'restaurar') {
                // 6.57: o arquivo descartado está na subpasta de descartados, que o computador não lê: volta pelo Desfazer.
                if (String(((_k = d.pasta) === null || _k === void 0 ? void 0 : _k.rel) || '').startsWith('_Descartados SIGO/')) {
                    throw new https_1.HttpsError('failed-precondition', 'Este arquivo foi descartado pelo Organizar com IA: para trazê-lo de volta, use Desfazer no pedido (Pastas da rede › Organizar com IA).');
                }
                await docs.doc(id).update({ excluido: false, excluido_em: firestore_1.FieldValue.delete(), excluido_por: firestore_1.FieldValue.delete() });
                await historico(id, 'restaurado');
            }
            else {
                await excluirDeVez(db, orgId, id);
                await auditar('LABORATORIO_ACERVO_EXCLUIDO_DE_VEZ', { documento: id, titulo: d.titulo, sha256: d.sha256 });
            }
            return { success: true };
        }
        if (p.action === 'colecao_salvar' || p.action === 'colecao_excluir') {
            if (!eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo cria e altera coleções.');
            const id = (0, labAcervo_1.idsLimpos)([p.id])[0];
            const ref = id ? db.collection(acervoDados_1.COL_COLECOES).doc(id) : db.collection(acervoDados_1.COL_COLECOES).doc();
            if (id && ((_l = (await ref.get()).data()) === null || _l === void 0 ? void 0 : _l.organization_id) !== orgId)
                throw new https_1.HttpsError('not-found', 'Coleção não encontrada.');
            if (p.action === 'colecao_excluir') {
                if (!id)
                    throw new labAcervo_1.InvalidoAcervo('Coleção não informada.');
                // Os documentos ficam; só saem da coleção.
                const com = await docs.where('organization_id', '==', orgId).where('colecoes', 'array-contains', id).select().get();
                for (let i = 0; i < com.docs.length; i += 400) {
                    const lote = db.batch();
                    com.docs.slice(i, i + 400).forEach((x) => lote.update(x.ref, { colecoes: firestore_1.FieldValue.arrayRemove(id) }));
                    await lote.commit();
                }
                await ref.delete();
                return { success: true };
            }
            const nome = String(p.nome || '').trim().slice(0, 80);
            if (!nome)
                throw new labAcervo_1.InvalidoAcervo('Dê um nome à coleção.');
            await ref.set({ organization_id: orgId, nome, descricao: String(p.descricao || '').trim().slice(0, 500), atualizado_em: firestore_1.FieldValue.serverTimestamp(), atualizado_por: eu.nome }, { merge: true });
            return { success: true, id: ref.id };
        }
        // 6.61: tirar da barra (a análise continua) ou cancelar o que ainda está na fila. Só a própria pessoa.
        if (p.action === 'tarefa_ocultar' || p.action === 'tarefa_cancelar' || p.action === 'tarefa_detalhe') {
            const ref = db.collection(IA.COL_TAREFAS).doc((0, labAcervo_1.idsLimpos)([p.id])[0] || '-');
            const t = (await ref.get()).data();
            if (!t || t.uid !== uid || t.organization_id !== orgId)
                throw new https_1.HttpsError('not-found', 'Tarefa não encontrada.');
            if (p.action === 'tarefa_ocultar') {
                await ref.update({ oculta: true });
                return { success: true };
            }
            // 6.65: a tarefa ampliada mostra cada arquivo e em que etapa está (fila, leitura, análise, vetores).
            if (p.action === 'tarefa_detalhe') {
                const MAX = 300;
                const ds = await docs.where('organization_id', '==', orgId).where('ia.tarefa_id', '==', ref.id).limit(MAX + 1)
                    .select('titulo', 'arquivo.nome', 'pasta.rel', 'ia.situacao', 'ia.erro', 'ia.motivo', 'ia.passos', 'ia.custo_brl', 'ia.atualizado_em').get();
                const passo = (x) => (x ? { situacao: String(x.situacao || ''), modelo: x.modelo ? String(x.modelo) : null, motivo: x.motivo ? String(x.motivo) : null, reserva: x.reserva === true } : null);
                return {
                    limitado: ds.size > MAX,
                    itens: ds.docs.slice(0, MAX).map((x) => {
                        var _a, _b, _c, _d, _e, _f, _g;
                        const d = x.data();
                        const ia = d.ia || {};
                        return {
                            id: x.id, nome: String(((_a = d.pasta) === null || _a === void 0 ? void 0 : _a.rel) || ((_b = d.arquivo) === null || _b === void 0 ? void 0 : _b.nome) || d.titulo || x.id), situacao: String(ia.situacao || ''),
                            erro: ia.erro ? String(ia.erro) : null, motivo: ia.motivo ? String(ia.motivo) : null, custo_brl: Number(ia.custo_brl) || 0,
                            em: ((_d = (_c = ia.atualizado_em) === null || _c === void 0 ? void 0 : _c.toMillis) === null || _d === void 0 ? void 0 : _d.call(_c)) || null,
                            passos: { leitura: passo((_e = ia.passos) === null || _e === void 0 ? void 0 : _e.leitura), analise: passo((_f = ia.passos) === null || _f === void 0 ? void 0 : _f.analise), vetores: passo((_g = ia.passos) === null || _g === void 0 ? void 0 : _g.vetores) },
                        };
                    }),
                };
            }
            const fila = await docs.where('organization_id', '==', orgId).where('ia.tarefa_id', '==', ref.id).where('ia.situacao', '==', 'na_fila').select().get();
            for (let i = 0; i < fila.docs.length; i += 400) {
                const b = db.batch();
                fila.docs.slice(i, i + 400).forEach((x) => b.update(x.ref, { 'ia.situacao': 'cancelado', 'ia.motivo': `Cancelado por ${eu.nome}.`, 'ia.tarefa_id': firestore_1.FieldValue.delete() }));
                await b.commit();
            }
            await ref.update({ cancelados: fila.size, cancelada_em: firestore_1.FieldValue.serverTimestamp(), atualizado_em: firestore_1.FieldValue.serverTimestamp() });
            return { cancelados: fila.size };
        }
        // 6.75: campos por regra dos documentos antigos, sem IA. Em partes: a tela chama de novo enquanto houver `proximo`.
        if (p.action === 'campos_regra') {
            if (!eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo extrai os campos em bloco.');
            let q = docs.where('organization_id', '==', orgId).orderBy(firestore_1.FieldPath.documentId()).select('campos.v', 'arquivo', 'titulo', 'excluido', 'descricao', 'etiquetas', 'classificacao', 'ementa', 'data_documento');
            if (p.depois)
                q = q.startAfter(String(p.depois));
            const snap = await q.limit(300).get();
            const ini = Date.now();
            let feitos = 0;
            let ultimo = null;
            for (const s of snap.docs) {
                // ponytail: 40 s por chamada; a tela continua do último.
                if (Date.now() - ini > 40000)
                    break;
                ultimo = s.id;
                const d = s.data();
                if (d.excluido || ((_m = d.campos) === null || _m === void 0 ? void 0 : _m.v) === labCampos_1.VERSAO_CAMPOS || !((_o = d.arquivo) === null || _o === void 0 ? void 0 : _o.texto_path))
                    continue;
                await camposDoGuardado(s.id, d);
                feitos++;
            }
            const acabou = snap.docs.length < 300 && ultimo === (((_p = snap.docs.at(-1)) === null || _p === void 0 ? void 0 : _p.id) || null);
            return { feitos, proximo: acabou ? null : ultimo };
        }
        // 6.76: regras de classificação ("a IA escreve a regra, o script executa").
        if (p.action === 'regras_salvar') {
            if (!eu.configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera as regras de classificação.');
            const { taxonomia } = await (0, acervoDados_2.lerIAdoAcervo)(db, orgId);
            const regras = (0, labRegras_1.regrasLimpas)(p.regras, taxonomia);
            await db.collection('labConfig').doc(orgId).set({ regras_classificacao: regras }, { merge: true });
            (0, acervoDados_1.esquecerRegras)(orgId);
            await auditar('LABORATORIO_ACERVO_REGRAS', { regras: regras.length, da_ia: regras.filter((r) => r.origem === 'ia').length });
            return { regras };
        }
        // Uma chamada de IA olha uma amostra e propõe regras; nada é salvo aqui: a pessoa revisa e salva.
        if (p.action === 'regras_sugerir') {
            if (!eu.configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" pede regras à IA.');
            const { ia, taxonomia, regras } = await (0, acervoDados_2.lerIAdoAcervo)(db, orgId);
            if (!ia.analise)
                throw new labAcervo_1.InvalidoAcervo('Escolha o analista em Painel Administrativo › Laboratório › IA do acervo: é ele quem propõe as regras.');
            // Documento restrito ou marcado para não ir à IA fica fora da amostra.
            const snap = await docs.where('organization_id', '==', orgId).where('excluido', '==', false).select('titulo', 'arquivo.nome', 'pasta.rel', 'inicio', 'classificacao', 'sem_ia', 'acesso.modo').limit(600).get();
            const todos = snap.docs.map((s) => s.data()).filter((d) => { var _a; return !d.sem_ia && ((_a = d.acesso) === null || _a === void 0 ? void 0 : _a.modo) !== 'restrito' && String(d.inicio || '').trim(); });
            const comGabarito = todos.filter((d) => d.classificacao && !d.classificacao.por_regra);
            const sem = todos.filter((d) => !d.classificacao || d.classificacao.por_regra);
            const metade = Math.floor(labRegras_1.AMOSTRA_REGRAS / 2);
            const amostra = [...comGabarito.slice(0, Math.max(metade, labRegras_1.AMOSTRA_REGRAS - sem.length)), ...sem.slice(0, Math.max(metade, labRegras_1.AMOSTRA_REGRAS - comGabarito.length))].slice(0, labRegras_1.AMOSTRA_REGRAS);
            if (amostra.length < 3)
                throw new labAcervo_1.InvalidoAcervo('O acervo precisa de ao menos 3 documentos com texto (fora os restritos e os marcados para não ir à IA) para a IA propor regras.');
            const r = await (0, tarefasAcao_1.comTarefa)(db, 'regras', { organization_id: orgId, uid, por: eu.nome, nome: 'Regras de classificação propostas pela IA', etapa: `A IA está lendo ${amostra.length} documento(s) de amostra`, abre: { tipo: 'config', aba: 'acervo_ia' } }, () => (0, motor_1.executarIA)(db, Object.assign(Object.assign({ orgId, uid, nome: eu.nome, finalidade: 'acervo_regras' }, ia.analise), { json: true, sistema: labRegras_1.SISTEMA_REGRAS, max_tokens: 3000, mensagens: [{ role: 'user', content: (0, labRegras_1.pedidoRegras)({ taxonomia, existentes: regras, amostra: amostra.map((d) => { var _a, _b, _c; return ({ nome: `${d.titulo || ''} (${((_a = d.arquivo) === null || _a === void 0 ? void 0 : _a.nome) || ''})`, pasta: String(((_b = d.pasta) === null || _b === void 0 ? void 0 : _b.rel) || '').split('/').slice(0, -1).join('/'), inicio: String(d.inicio || ''), classificacao: ((_c = d.classificacao) === null || _c === void 0 ? void 0 : _c.por_regra) ? null : d.classificacao }); }) }) }] })));
            return { propostas: (0, labRegras_1.lerRegras)(r.texto, taxonomia, regras), amostra: amostra.length, custo_brl: r.custo_brl, modelo: ia.analise.modelo };
        }
        // O script: aplica as regras a todos os documentos sem classificação da IA nem de pessoa. `simular` só conta.
        // `regras` no pedido (quem configura) testa a lista da tela antes de salvar. Em partes, como `campos_regra`.
        if (p.action === 'regras_aplicar') {
            if (!eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo aplica as regras de classificação.');
            const cfgR = await (0, acervoDados_2.lerIAdoAcervo)(db, orgId);
            const simular = p.simular === true;
            const regras = simular && Array.isArray(p.regras) && eu.configurar ? (0, labRegras_1.regrasLimpas)(p.regras, cfgR.taxonomia) : cfgR.regras;
            let q = docs.where('organization_id', '==', orgId).orderBy(firestore_1.FieldPath.documentId()).select('titulo', 'arquivo.nome', 'pasta.rel', 'inicio', 'classificacao', 'campos.tipo_documento', 'excluido');
            if (p.depois)
                q = q.startAfter(String(p.depois));
            const snap = await q.limit(simular ? 2000 : 400).get();
            let lote = db.batch();
            let noLote = 0;
            const r = { vistos: 0, livres: 0, classificados: 0, sem_regra: 0, exemplos: [] };
            for (const s of snap.docs) {
                const d = s.data();
                if (d.excluido)
                    continue;
                r.vistos++;
                if (!(0, labRegras_1.livreParaRegra)(d.classificacao))
                    continue;
                r.livres++;
                const c = (0, labRegras_1.classificarPorRegras)(regras, { nome: `${d.titulo || ''} ${((_q = d.arquivo) === null || _q === void 0 ? void 0 : _q.nome) || ''}`, pasta: String(((_r = d.pasta) === null || _r === void 0 ? void 0 : _r.rel) || '').split('/').slice(0, -1).join('/'), texto: String(d.inicio || ''), tipo_documento: (_s = d.campos) === null || _s === void 0 ? void 0 : _s.tipo_documento }, cfgR.taxonomia);
                if (!c) {
                    r.sem_regra++;
                    // Regra apagada: a classificação que ela tinha dado sai.
                    if (!simular && d.classificacao) {
                        lote.update(s.ref, { classificacao: firestore_1.FieldValue.delete() });
                        noLote++;
                    }
                }
                else {
                    r.classificados++;
                    if (r.exemplos.length < 8)
                        r.exemplos.push({ titulo: String(d.titulo || ''), tipo: c.classificacao.tipo, area: c.classificacao.area, assunto: c.classificacao.assunto, regras: c.regras });
                    const igual = d.classificacao && ['tipo', 'area', 'assunto', 'natureza'].every((k) => d.classificacao[k] === c.classificacao[k]);
                    if (!simular && !igual) {
                        lote.update(s.ref, { classificacao: Object.assign(Object.assign({}, c.classificacao), { por_regra: true, regra: c.regras, em: new Date() }), termos: firestore_1.FieldValue.arrayUnion(...(0, acervoDados_1.termosDoDoc)({}, (0, labAnalise_1.textoDaAnalise)(c.classificacao, null))) });
                        noLote++;
                    }
                }
                if (noLote >= 400) {
                    await lote.commit();
                    lote = db.batch();
                    noLote = 0;
                }
            }
            if (noLote)
                await lote.commit();
            const cheio = snap.docs.length === (simular ? 2000 : 400);
            // Auditado uma vez, na última parte (a contagem é a dessa parte).
            if (!simular && !cheio)
                await auditar('LABORATORIO_ACERVO_REGRAS_APLICADAS', { classificados_ultima_parte: r.classificados, regras: regras.length });
            return Object.assign(Object.assign({}, r), { proximo: cheio ? snap.docs.at(-1).id : null });
        }
        if (p.action === 'estimar' || p.action === 'enfileirar') {
            const lista = await escopo();
            const [{ ia }, cfgV] = await Promise.all([(0, acervoDados_2.lerIAdoAcervo)(db, orgId), (0, vetores_1.lerVetores)(db, orgId)]);
            const vet = (0, labTrechos_1.modeloParaVetorizar)(cfgV);
            if (!ia.leitura && !ia.analise && !vet)
                throw new labAcervo_1.InvalidoAcervo('Escolha os modelos da IA do acervo em Painel Administrativo › Laboratório › IA do acervo.');
            if (p.action === 'enfileirar') {
                if (!lista.length)
                    return { na_fila: 0 };
                // 6.60: o pedido do Organizar com IA (ids) é para já: vai pela fila comum, não pelo lote do provedor (até 24 h).
                // 6.61: toda análise pedida vira uma tarefa que a barra de tarefas acompanha ao vivo (de qualquer página).
                const lote = p.escopo !== 'doc' && p.escopo !== 'ids';
                const tarefa = db.collection(IA.COL_TAREFAS).doc();
                const nomes = { doc: 'Análise de 1 documento', ids: 'Análise do Organizar com IA', colecao: 'Análise de uma coleção', pendentes: 'Análise dos pendentes', todos: 'Análise do acervo' };
                await tarefa.set({
                    organization_id: orgId, uid, por: eu.nome, tipo: 'analise', nome: String(p.nome || nomes[String(p.escopo)] || 'Análise com IA').slice(0, 120),
                    total: lista.length, feitos: 0, erros: 0, lote, oculta: false,
                    criado_em: firestore_1.FieldValue.serverTimestamp(), atualizado_em: firestore_1.FieldValue.serverTimestamp(),
                });
                // 6.60: o pedido do Organizar com IA (ids) é para já: vai pela fila comum, não pelo lote do provedor (até 24 h).
                await IA.enfileirar(db, lista.map((x) => x.id), eu, { lote, tarefa: tarefa.id });
                return { na_fila: lista.length, tarefa: tarefa.id };
            }
            const modelos = await (0, motor_1.modelosDoOrgao)(db, orgId);
            const preco = (e) => (e ? modelos.find((m) => m.provedor === e.provedor && m.id === e.modelo) || { entrada: 0, saida: 0 } : null);
            const cot = await (0, motor_1.dolar)(db);
            let total = 0;
            for (const { d } of lista) {
                const chars = Number((_t = d.caracteres) !== null && _t !== void 0 ? _t : String(d.inicio || '').length) || 0;
                const imagem = String((_u = d.arquivo) === null || _u === void 0 ? void 0 : _u.mime).startsWith('image/');
                const digitalizado = ((_v = d.arquivo) === null || _v === void 0 ? void 0 : _v.mime) === 'application/pdf' && (0, labAnalise_1.pdfSemTexto)(chars, Number((_w = d.arquivo) === null || _w === void 0 ? void 0 : _w.paginas) || 1);
                total += (0, labAnalise_1.estimarBrl)({ caracteres: chars, paginasImagem: imagem ? 1 : digitalizado ? Number((_x = d.arquivo) === null || _x === void 0 ? void 0 : _x.paginas) || 1 : 0, analise: preco(ia.analise), leitura: preco(ia.leitura), pontos: ia.pontos, dolar: cot });
                if (vet)
                    total += (0, labTrechos_1.estimarVetoresBrl)((chars || (imagem ? 2000 : 0)) * (0, labTrechos_1.margemVetores)(cfgV.contexto), ((_y = preco(vet)) === null || _y === void 0 ? void 0 : _y.entrada) || 0, cot);
            }
            return { documentos: lista.length, estimativa_brl: +total.toFixed(2), sem_preco: [preco(ia.analise), preco(ia.leitura)].some((x) => x && !x.entrada && !x.saida) || (!!vet && !((_z = preco(vet)) === null || _z === void 0 ? void 0 : _z.entrada)) };
        }
        if (p.action === 'processar_fila') {
            if (!eu.enviar && !eu.curador && !eu.configurar)
                throw new https_1.HttpsError('permission-denied', 'Sem atribuição para processar a fila.');
            const r = await IA.processarFila(db, { orgId, ate: Date.now() + 6 * 60000 });
            await IA.rodarLotes(db, { orgId, ate: Date.now() + 60000 });
            return r;
        }
        if (p.action === 'revisar') {
            if (!eu.curador)
                throw new https_1.HttpsError('permission-denied', 'Só quem cura o acervo revisa a análise.');
            const tipo = String(p.tipo);
            if (!['classificacao', 'ementa', 'pontos'].includes(tipo))
                throw new labAcervo_1.InvalidoAcervo('Revisão inválida.');
            const { id, d } = await carregar(p.id);
            const { taxonomia } = await (0, acervoDados_2.lerIAdoAcervo)(db, orgId);
            const valor = Object.assign(Object.assign(Object.assign({}, (d[tipo] || {})), (0, labAnalise_1.revisaoLimpa)(tipo, p.valor, taxonomia)), { revisado: { por: eu.nome, por_uid: uid, em: new Date() } });
            const plano = await (0, acervoDados_1.textoGuardado)(d.arquivo).then((t) => (t ? (0, labAcervo_1.paraTexto)(t) : ''));
            const c = tipo === 'classificacao' ? valor : d.classificacao;
            const e = tipo === 'ementa' ? valor : d.ementa;
            await docs.doc(id).update({ [tipo]: valor, termos: (0, acervoDados_1.termosDoDoc)(Object.assign(Object.assign({}, d), { nome: (_0 = d.arquivo) === null || _0 === void 0 ? void 0 : _0.nome }), `${plano} ${(0, labAnalise_1.textoDaAnalise)(c, e)}`), atualizado_em: firestore_1.FieldValue.serverTimestamp() });
            await historico(id, 'revisado', { parte: tipo });
            return { success: true };
        }
        if (p.action === 'ia_salvar') {
            if (!eu.configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera a IA do acervo.');
            const ia = (0, labAnalise_1.configIALimpa)(p.ia);
            const modelos = await (0, motor_1.modelosDoOrgao)(db, orgId);
            for (const e of [ia.leitura, ia.analise, ...ia.leitura_reservas, ...ia.analise_reservas]) {
                if (e && !modelos.some((m) => m.provedor === e.provedor && m.id === e.modelo))
                    throw new labAcervo_1.InvalidoAcervo('Escolha um modelo do catálogo do órgão (aba Modelos).');
            }
            const taxonomia = (0, labAnalise_1.taxonomiaLimpa)(p.taxonomia);
            if (labAnalise_1.CAMPOS_TAXONOMIA.some((k) => !taxonomia[k].length))
                throw new labAcervo_1.InvalidoAcervo('Cada lista da taxonomia precisa de ao menos um item.');
            await db.collection('labConfig').doc(orgId).set({ acervo_ia: ia, taxonomia }, { merge: true });
            await auditar('LABORATORIO_ACERVO_IA', { leitura: ia.leitura, analise: ia.analise, leitura_reservas: ia.leitura_reservas, analise_reservas: ia.analise_reservas, pontos: ia.pontos, automatico: ia.automatico, lote: ia.lote });
            return { success: true };
        }
        if (p.action === 'vetores_estimar' || p.action === 'vetores_salvar') {
            if (!eu.configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera a busca por sentido.');
            const pedido = (0, labTrechos_1.configVetoresLimpa)({ ativo: p.modelo, peso_palavras: p.peso_palavras, peso_sentido: p.peso_sentido, reordenar: p.reordenar, contexto: p.contexto });
            const novo = pedido.ativo;
            const modelos = await (0, motor_1.modelosDoOrgao)(db, orgId);
            if (pedido.reordenar) {
                const mr = modelos.find((x) => x.provedor === pedido.reordenar.provedor && x.id === pedido.reordenar.modelo);
                if (!mr || !(mr.capacidades || ['texto']).includes('texto'))
                    throw new labAcervo_1.InvalidoAcervo('Para reordenar, escolha um modelo de texto do catálogo do órgão (aba Modelos).');
            }
            const local = (0, labTrechos_2.ehVetorLocal)(novo);
            if (local && !(await (0, servicosDocumento_1.urlDoServico)('ia_local')))
                throw new labAcervo_1.InvalidoAcervo('A IA local do SIGO não está no ar nesta instalação. Escolha um modelo do catálogo do órgão.');
            const m = novo && !local ? modelos.find((x) => x.provedor === novo.provedor && x.id === novo.modelo) : null;
            if (novo && !local && !m)
                throw new labAcervo_1.InvalidoAcervo('Escolha um modelo do catálogo do órgão (aba Modelos).');
            if (novo && !local && !['openai', 'ollama'].includes(((_1 = labProvedores_1.PROVEDORES[novo.provedor]) === null || _1 === void 0 ? void 0 : _1.formato) || ''))
                throw new labAcervo_1.InvalidoAcervo(`${((_2 = labProvedores_1.PROVEDORES[novo.provedor]) === null || _2 === void 0 ? void 0 : _2.nome) || 'Este provedor'} não gera vetores de busca.`);
            const atual = await (0, vetores_1.lerVetores)(db, orgId);
            const { config, troca } = (0, labTrechos_1.trocarModelo)(atual, novo);
            // Documentos que precisam de vetores do modelo novo: com texto, fora da lixeira, sem "Não enviar à IA".
            // F1: ao ligar o contexto, também os já vetorizados sem ele que têm análise (desligar não refaz nada).
            const chaveNova = novo ? (0, labTrechos_1.chaveModelo)(novo) : '';
            const pendentes = novo ? (await docs.where('organization_id', '==', orgId).where('excluido', '==', false).select('caracteres', 'sem_ia', 'sem_texto', 'vetores', 'ia.situacao', 'ementa.assunto', 'ementa.sintese').get()).docs
                .filter((x) => {
                var _a, _b, _c, _d, _e;
                return !x.data().sem_ia && !x.data().sem_texto && !['na_fila', 'processando'].includes((_a = x.data().ia) === null || _a === void 0 ? void 0 : _a.situacao)
                    && (((_b = x.data().vetores) === null || _b === void 0 ? void 0 : _b.chave) !== chaveNova || (pedido.contexto && !((_c = x.data().vetores) === null || _c === void 0 ? void 0 : _c.contexto) && !!(((_d = x.data().ementa) === null || _d === void 0 ? void 0 : _d.assunto) || ((_e = x.data().ementa) === null || _e === void 0 ? void 0 : _e.sintese))));
            }) : [];
            if (p.action === 'vetores_estimar') {
                const cot = await (0, motor_1.dolar)(db);
                const chars = pendentes.reduce((s, x) => s + (Number(x.data().caracteres) || 0), 0);
                return { documentos: pendentes.length, estimativa_brl: +(0, labTrechos_1.estimarVetoresBrl)(chars * (0, labTrechos_1.margemVetores)(pedido.contexto), (m === null || m === void 0 ? void 0 : m.entrada) || 0, cot).toFixed(2), sem_preco: !!m && !m.entrada, troca };
            }
            const antes = [atual.ativo, atual.alvo].filter(Boolean).map((e) => (0, labTrechos_1.chaveModelo)(e));
            const saem = antes.filter((k) => ![config.ativo, config.alvo].filter(Boolean).map((e) => (0, labTrechos_1.chaveModelo)(e)).includes(k));
            await db.collection('labConfig').doc(orgId).set({
                vetores: Object.assign({ ativo: config.ativo, alvo: config.alvo, peso_palavras: pedido.peso_palavras, peso_sentido: pedido.peso_sentido, reordenar: pedido.reordenar, contexto: pedido.contexto }, (saem.length ? { limpar: firestore_1.FieldValue.arrayUnion(...saem), limpar_pendente: true } : {})),
            }, { merge: true });
            if (!novo) {
                // Sem modelo: os documentos deixam de apontar vetores (os trechos saem aos poucos pela rotina).
                const com = await docs.where('organization_id', '==', orgId).where('vetores.chave', 'in', antes.length ? antes : ['-']).select().get();
                for (let i = 0; i < com.docs.length; i += 400) {
                    const b = db.batch();
                    com.docs.slice(i, i + 400).forEach((x) => b.update(x.ref, { vetores: firestore_1.FieldValue.delete() }));
                    await b.commit();
                }
            }
            await IA.enfileirarComTarefa(db, orgId, pendentes.map((x) => x.id), eu, 'vetores', { soVetores: true });
            await auditar('LABORATORIO_ACERVO_BUSCA', { modelo: novo, troca, documentos: pendentes.length, peso_palavras: pedido.peso_palavras, peso_sentido: pedido.peso_sentido, reordenar: pedido.reordenar, contexto: pedido.contexto });
            return { success: true, troca, na_fila: pendentes.length };
        }
        if (p.action === 'config_salvar') {
            if (!eu.configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o Laboratório" altera o acervo.');
            const cfg = (0, labAcervo_1.configAcervo)(p.config);
            await db.collection('labConfig').doc(orgId).set({ acervo: cfg }, { merge: true });
            await auditar('LABORATORIO_ACERVO_CONFIG', Object.assign({}, cfg));
            return { success: true, config: cfg };
        }
    }
    catch (e) {
        if (e instanceof labAcervo_1.InvalidoAcervo || e instanceof labAnalise_1.InvalidoAnalise)
            throw new https_1.HttpsError('invalid-argument', e.message);
        if (e instanceof https_1.HttpsError)
            throw e;
        if (e instanceof require('../shared/labPastas').InvalidoPasta)
            throw new https_1.HttpsError('failed-precondition', e.message);
        if (e instanceof Error && /danificado|protegido|grande demais|partes internas/.test(e.message))
            throw new https_1.HttpsError('invalid-argument', e.message);
        throw e;
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=acervo.js.map