"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COL_MEMORIA = exports.COL_PROJETOS = void 0;
exports.lerMemoria = lerMemoria;
exports.sugerirMemoria = sugerirMemoria;
exports.lembrar = lembrar;
exports.projetoDe = projetoDe;
exports.abrirRegistro = abrirRegistro;
exports.acoesProjetos = acoesProjetos;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const PJ = require("../shared/labProjetos");
const F = require("../shared/labFerramentas");
const acervoDados_1 = require("./acervoDados");
const ferramentas_1 = require("./ferramentas");
const acoes_1 = require("./acoes");
exports.COL_PROJETOS = 'labProjetos';
exports.COL_MEMORIA = 'labMemoria';
const COL_CONVERSAS = 'labConversas';
const GRUPO_DO_MODULO = { pe: 'processo_eletronico', consultas: 'consultas', expedientes: 'expedientes', parcerias: 'parcerias' };
/** Memória do órgão (labConfig.memoria) e a pessoal (se o órgão não desligou). */
async function lerMemoria(db, orgId, uid) {
    var _a, _b, _c;
    const [cfg, minha] = await Promise.all([db.collection('labConfig').doc(orgId).get(), db.collection(exports.COL_MEMORIA).doc(`${orgId}_${uid}`).get()]);
    const m = PJ.configMemoria((_a = cfg.data()) === null || _a === void 0 ? void 0 : _a.memoria);
    // B4: só os itens vigentes (itens) vão ao assistente; o histórico (encerrados e substituídos) fica à parte.
    return { orgao: m.orgao, pessoal_ligada: m.pessoal, pessoal: m.pessoal ? PJ.memoriaDe((_b = minha.data()) === null || _b === void 0 ? void 0 : _b.itens) : [], historico: m.pessoal ? PJ.historicoDe((_c = minha.data()) === null || _c === void 0 ? void 0 : _c.historico) : [] };
}
/** A6: o compactador sugere fatos e procedimentos; ficam esperando a aprovação da pessoa em "Sua memória". */
async function sugerirMemoria(db, orgId, uid, conversa, novas) {
    if (!novas.length)
        return 0;
    const mem = await lerMemoria(db, orgId, uid);
    if (!mem.pessoal_ligada)
        return 0;
    const ref = db.collection(exports.COL_MEMORIA).doc(`${orgId}_${uid}`);
    return db.runTransaction(async (tx) => {
        var _a;
        const atuais = PJ.sugestoesDe((_a = (await tx.get(ref)).data()) === null || _a === void 0 ? void 0 : _a.sugestoes);
        const lista = PJ.juntarSugestoes(mem.pessoal, atuais, novas, conversa, new Date().toISOString());
        const entraram = lista.filter((x) => !atuais.some((a) => a.id === x.id)).length;
        if (entraram)
            tx.set(ref, { organization_id: orgId, uid, sugestoes: lista }, { merge: true });
        return entraram;
    });
}
/** "Lembre que…": guarda na memória pessoal. Devolve o texto de resposta ao turno. */
async function lembrar(db, orgId, uid, texto) {
    const mem = await lerMemoria(db, orgId, uid);
    if (!mem.pessoal_ligada)
        return 'A memória pessoal está desligada neste órgão: não guardei nada. Quem configura o Laboratório pode ligá-la em Painel Administrativo › Assistente › Memória e retenção.';
    if (mem.pessoal.some((x) => x.texto.toLowerCase() === texto.toLowerCase()))
        return `Isso já está na sua memória: "${texto}"`;
    if (mem.pessoal.length >= PJ.LIMITES.memoria)
        return `Sua memória já tem ${PJ.LIMITES.memoria} itens. Apague algum em "Sua memória" (acima da lista de conversas) e peça de novo.`;
    const itens = [...mem.pessoal, { id: `m${Date.now().toString(36)}`, texto, origem: 'assistente', em: new Date().toISOString() }];
    await db.collection(exports.COL_MEMORIA).doc(`${orgId}_${uid}`).set({ organization_id: orgId, uid, itens, atualizada_em: firestore_1.FieldValue.serverTimestamp() });
    return `Anotado na sua memória: "${texto}"\n\nVou levar isso em conta nas próximas respostas. Você vê, corrige e apaga o que guardei em "Sua memória", acima da lista de conversas.`;
}
/** Projeto que a pessoa pode usar (dona ou membro), ou o motivo de não poder. */
async function projetoDe(db, orgId, uid, id) {
    const pid = /^[A-Za-z0-9_-]{1,64}$/.test(String(id || '')) ? String(id) : '';
    const s = pid ? await db.collection(exports.COL_PROJETOS).doc(pid).get() : null;
    const d = s === null || s === void 0 ? void 0 : s.data();
    if (!d || d.organization_id !== orgId)
        return { aviso: 'O projeto desta conversa não existe mais.' };
    if (!PJ.participa(d, uid))
        return { aviso: `Você não participa mais do projeto "${d.nome}": a conversa seguiu sem ele.` };
    return { id: pid, d };
}
/** Abre um registro de módulo com o acesso da pessoa (a tela confere); devolve título e link. */
async function abrirRegistro(c, r, ativos) {
    return (0, ferramentas_1.consultarModulo)(c, ferramentas_1.ABRIR_DO_MODULO[r.modulo], F.argsLimpos({ registro: r.registro }), [GRUPO_DO_MODULO[r.modulo]], ativos);
}
/** Ações de projetos, memória e busca nas conversas. Devolve undefined se a ação não é desta etapa. */
async function acoesProjetos(c, p) {
    var _a, _b;
    const { db, orgId, uid } = c;
    const projetos = db.collection(exports.COL_PROJETOS);
    const auditar = (action, details) => db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: c.nome, action, details, timestamp: firestore_1.FieldValue.serverTimestamp() });
    const meu = async (id) => {
        const r = await projetoDe(db, orgId, uid, id);
        if ('aviso' in r)
            throw new https_1.HttpsError('not-found', 'Projeto não encontrado.');
        return r;
    };
    /** Tira o projeto das conversas (de todos, ou só de uma pessoa). */
    const soltarConversas = async (pid, so) => {
        let q = db.collection(COL_CONVERSAS).where('organization_id', '==', orgId).where('projeto', '==', pid);
        if (so)
            q = q.where('uid', '==', so);
        const s = await q.select().limit(500).get();
        const b = db.batch();
        s.docs.forEach((x) => b.update(x.ref, { projeto: null }));
        if (s.size)
            await b.commit();
    };
    switch (p.action) {
        case 'projetos_listar': {
            const [donos, membro, membros] = await Promise.all([
                projetos.where('organization_id', '==', orgId).where('dono', '==', uid).get(),
                projetos.where('organization_id', '==', orgId).where('membros', 'array-contains', uid).get(),
                (0, acoes_1.membrosDo)(db, orgId),
            ]);
            const nomeDe = new Map(membros.map((m) => [m.uid, m.nome]));
            const vistos = new Map();
            [...donos.docs, ...membro.docs].forEach((x) => vistos.set(x.id, x.data()));
            // Títulos dos documentos e coleções: só os que esta pessoa vê (o projeto não abre acesso a nada).
            const docIds = [...new Set([...vistos.values()].flatMap((d) => d.docs || []))];
            const titulos = new Map();
            if (docIds.length && c.leitor) {
                const snaps = await db.getAll(...docIds.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id)));
                const vivos = snaps.filter((x) => x.exists && x.data().organization_id === orgId && !x.data().excluido).map((x) => ({ id: x.id, d: x.data() }));
                await c.leitor.conferirFontes(vivos);
                vivos.filter((x) => c.leitor.ve(x.id, x.d)).forEach((x) => titulos.set(x.id, String(x.d.titulo || 'Documento')));
            }
            const colIds = [...new Set([...vistos.values()].flatMap((d) => d.colecoes || []))];
            const cols = new Map();
            if (colIds.length)
                (await db.getAll(...colIds.map((id) => db.collection(acervoDados_1.COL_COLECOES).doc(id)))).forEach((x) => { if (x.exists && x.data().organization_id === orgId)
                    cols.set(x.id, String(x.data().nome)); });
            return {
                projetos: [...vistos.entries()].map(([id, d]) => ({
                    id, nome: d.nome, descricao: d.descricao || '', instrucoes: d.instrucoes || '', dono: d.dono, dono_nome: nomeDe.get(d.dono) || 'Membro', sou_dono: d.dono === uid,
                    membros: (d.membros || []).map((m) => ({ uid: m, nome: nomeDe.get(m) || 'Ex-membro' })),
                    docs: (d.docs || []).filter((x) => titulos.has(x)).map((x) => ({ id: x, titulo: titulos.get(x) })),
                    docs_sem_acesso: (d.docs || []).filter((x) => !titulos.has(x)).length,
                    colecoes: (d.colecoes || []).filter((x) => cols.has(x)).map((x) => ({ id: x, nome: cols.get(x) })),
                    registros: d.registros || [],
                })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                membros_orgao: membros.filter((m) => m.uid !== uid).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
                limites: PJ.LIMITES,
            };
        }
        case 'projeto_salvar': {
            const novo = PJ.projetoLimpo(p.projeto);
            const existente = p.id ? await meu(p.id) : null;
            if (existente && existente.d.dono !== uid)
                throw new https_1.HttpsError('permission-denied', 'Só quem criou o projeto o altera.');
            // Documentos e coleções: do órgão, vivos e que quem salva vê. Documentos já no projeto que ela não vê ficam como estavam.
            const antes = (existente === null || existente === void 0 ? void 0 : existente.d.docs) || [];
            const todos = [...new Set([...antes, ...novo.docs])];
            const vejo = new Set();
            if (todos.length && c.leitor) {
                const snaps = await db.getAll(...todos.map((id) => db.collection(acervoDados_1.COL_DOCS).doc(id)));
                const vivos = snaps.filter((x) => x.exists && x.data().organization_id === orgId && !x.data().excluido).map((x) => ({ id: x.id, d: x.data() }));
                await c.leitor.conferirFontes(vivos);
                vivos.filter((x) => c.leitor.ve(x.id, x.d)).forEach((x) => vejo.add(x.id));
            }
            if (novo.docs.some((x) => !antes.includes(x) && !vejo.has(x))) {
                throw new PJ.InvalidoProjeto(c.leitor ? 'Algum documento escolhido não existe mais ou você não o vê no acervo.' : 'O acervo está desligado neste órgão: não dá para pôr documentos no projeto.');
            }
            // A tela só mostra o que a pessoa vê; os que ela deixou de ver continuam no projeto (valem para quem os vê).
            novo.docs = [...new Set([...antes.filter((x) => !vejo.has(x)), ...novo.docs])].slice(0, PJ.LIMITES.docs);
            if (novo.colecoes.length) {
                const cs = await db.getAll(...novo.colecoes.map((id) => db.collection(acervoDados_1.COL_COLECOES).doc(id)));
                if (cs.some((x) => !x.exists || x.data().organization_id !== orgId))
                    throw new PJ.InvalidoProjeto('Alguma coleção escolhida não existe mais.');
            }
            // Registros dos módulos: abertos agora com o acesso de quem salva (a tela confere); o título vem da tela.
            const ativos = await (0, ferramentas_1.gruposAtivos)(db, c.org);
            const registros = [];
            for (const r of novo.registros) {
                const ja = ((existente === null || existente === void 0 ? void 0 : existente.d.registros) || []).find((x) => x.modulo === r.modulo && x.registro === r.registro);
                if (ja) {
                    registros.push(ja);
                    continue;
                }
                try {
                    const aberto = await abrirRegistro(c, r, ativos);
                    registros.push(Object.assign(Object.assign({}, r), { titulo: aberto.titulo.slice(0, 200), link: aberto.link }));
                }
                catch (e) {
                    if (!(e instanceof ferramentas_1.AvisoFerramenta))
                        throw e;
                    throw new PJ.InvalidoProjeto(`${PJ.NOME_MODULO_REGISTRO[r.modulo]}, "${r.registro}": ${e.message}`);
                }
            }
            const membrosOk = new Set((await (0, acoes_1.membrosDo)(db, orgId)).map((m) => m.uid));
            const dados = Object.assign(Object.assign({}, novo), { registros, membros: novo.membros.filter((m) => m !== uid && membrosOk.has(m)), organization_id: orgId, atualizado_em: firestore_1.FieldValue.serverTimestamp() });
            const ref = existente ? projetos.doc(existente.id) : projetos.doc();
            if (existente)
                await ref.update(dados);
            else
                await ref.set(Object.assign(Object.assign({}, dados), { dono: uid, criado_em: firestore_1.FieldValue.serverTimestamp() }));
            await auditar('LABORATORIO_PROJETO_SALVO', { projeto: ref.id, nome: novo.nome, membros: dados.membros.length, docs: novo.docs.length, colecoes: novo.colecoes.length, registros: registros.length });
            return { success: true, id: ref.id };
        }
        case 'projeto_excluir': {
            const r = await meu(p.id);
            if (r.d.dono !== uid)
                throw new https_1.HttpsError('permission-denied', 'Só quem criou o projeto o exclui. Você pode sair dele.');
            await soltarConversas(r.id);
            await projetos.doc(r.id).delete();
            await auditar('LABORATORIO_PROJETO_EXCLUIDO', { projeto: r.id, nome: r.d.nome });
            return { success: true };
        }
        case 'projeto_sair': {
            const r = await meu(p.id);
            if (r.d.dono === uid)
                throw new PJ.InvalidoProjeto('Quem criou o projeto não sai dele: exclua-o, se não precisa mais.');
            await projetos.doc(r.id).update({ membros: firestore_1.FieldValue.arrayRemove(uid) });
            await soltarConversas(r.id, uid);
            return { success: true };
        }
        case 'memoria_obter': {
            const m = await lerMemoria(db, orgId, uid);
            const sugestoes = m.pessoal_ligada ? PJ.sugestoesDe((_a = (await db.collection(exports.COL_MEMORIA).doc(`${orgId}_${uid}`).get()).data()) === null || _a === void 0 ? void 0 : _a.sugestoes) : [];
            return { orgao: m.orgao.map((x) => x.texto), pessoal_ligada: m.pessoal_ligada, pessoal: m.pessoal, historico: m.historico, sugestoes, limites: PJ.LIMITES };
        }
        // A6: aprovar (vira item da memória, com o tipo e a origem "assistente") ou descartar uma sugestão.
        case 'memoria_sugestao': {
            const m = await lerMemoria(db, orgId, uid);
            if (!m.pessoal_ligada)
                throw new PJ.InvalidoProjeto('A memória pessoal está desligada neste órgão.');
            const ref = db.collection(exports.COL_MEMORIA).doc(`${orgId}_${uid}`);
            return db.runTransaction(async (tx) => {
                const d = (await tx.get(ref)).data() || {};
                const sugestoes = PJ.sugestoesDe(d.sugestoes);
                const s = sugestoes.find((x) => x.id === String(p.id || ''));
                if (!s)
                    throw new PJ.InvalidoProjeto('Esta sugestão não existe mais.');
                const antes = PJ.memoriaDe(d.itens);
                let itens = antes;
                let historico = PJ.historicoDe(d.historico);
                if (p.aceitar === true) {
                    // B4: a sugestão que substitui um item encerra o antigo (vai ao histórico, com a data) e entra no lugar.
                    const agora = new Date().toISOString();
                    const velho = s.substitui ? antes.find((x) => x.id === s.substitui.id) : undefined;
                    if (!velho && antes.length >= PJ.LIMITES.memoria)
                        throw new PJ.InvalidoProjeto(`Sua memória já tem ${PJ.LIMITES.memoria} itens. Apague algum antes de aprovar.`);
                    itens = antes.filter((x) => x !== velho);
                    if (!itens.some((x) => x.texto.toLowerCase() === s.texto.toLowerCase()))
                        itens.push({ id: `m${Date.now().toString(36)}`, texto: s.texto, origem: 'assistente', tipo: s.tipo, em: agora });
                    if (velho)
                        historico = [...historico, Object.assign(Object.assign({}, velho), { ate: agora, motivo: 'substituido', substituido_por: s.texto })].slice(-PJ.MAX_HISTORICO);
                }
                tx.set(ref, { organization_id: orgId, uid, itens, historico, sugestoes: sugestoes.filter((x) => x.id !== s.id), atualizada_em: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
                return { success: true, itens, historico };
            });
        }
        case 'memoria_salvar': {
            const m = await lerMemoria(db, orgId, uid);
            if (!m.pessoal_ligada)
                throw new PJ.InvalidoProjeto('A memória pessoal está desligada neste órgão.');
            const agora = new Date().toISOString();
            const itens = PJ.memoriaLimpa(p.itens, m.pessoal, agora, 'pessoa');
            // B4: o que saiu ou mudou vai ao histórico; "apagar_historico" apaga de vez o histórico (a pessoa decide).
            const historico = p.apagar_historico === true ? [] : PJ.comHistorico(m.historico, m.pessoal, itens, agora);
            await db.collection(exports.COL_MEMORIA).doc(`${orgId}_${uid}`).set({ organization_id: orgId, uid, itens, historico, atualizada_em: firestore_1.FieldValue.serverTimestamp() }, { merge: true });
            return { success: true, itens, historico };
        }
        case 'memoria_orgao_obter':
        case 'memoria_orgao_salvar': {
            if (!c.configurar)
                throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" edita a memória do órgão.');
            const ref = db.collection('labConfig').doc(orgId);
            const atual = PJ.configMemoria((_b = (await ref.get()).data()) === null || _b === void 0 ? void 0 : _b.memoria);
            if (p.action === 'memoria_orgao_obter')
                return Object.assign(Object.assign({}, atual), { limites: PJ.LIMITES });
            const agora = new Date().toISOString();
            const orgao = PJ.memoriaLimpa(p.itens, atual.orgao, agora, 'orgao');
            const pessoal = p.pessoal !== false;
            const historico = p.apagar_historico === true ? [] : PJ.comHistorico(atual.historico, atual.orgao, orgao, agora);
            await ref.set({ memoria: { orgao, pessoal, historico, por: uid, em: firestore_1.FieldValue.serverTimestamp() } }, { merge: true });
            await auditar('LABORATORIO_MEMORIA_SALVA', Object.assign({ itens: orgao.length, pessoal, encerrados: historico.length - atual.historico.length }, (p.apagar_historico === true ? { historico_apagado: true } : {})));
            return { success: true, orgao, pessoal, historico };
        }
        case 'conversa_projeto': {
            const cid = /^[A-Za-z0-9_-]{1,64}$/.test(String(p.conversa || '')) ? String(p.conversa) : '';
            const s = cid ? await db.collection(COL_CONVERSAS).doc(cid).get() : null;
            if (!(s === null || s === void 0 ? void 0 : s.exists) || s.data().organization_id !== orgId || s.data().uid !== uid)
                throw new https_1.HttpsError('not-found', 'Conversa não encontrada.');
            const pid = p.projeto ? (await meu(p.projeto)).id : null;
            await s.ref.update({ projeto: pid });
            return { success: true };
        }
        case 'conversas_buscar': {
            const termos = PJ.termosBusca(p.q);
            if (!termos.length)
                return { ids: [] };
            const snap = await db.collection(COL_CONVERSAS).where('organization_id', '==', orgId).where('uid', '==', uid).select('titulo', 'texto_busca', 'turnos').limit(300).get();
            const ids = [];
            let montadas = 0;
            for (const x of snap.docs) {
                let texto = x.data().texto_busca;
                // Conversas de antes da etapa 12 não têm o texto de busca: monta uma vez, aqui (até 30 por busca).
                if (texto === undefined && (x.data().turnos || 0) > 0 && montadas < 30) {
                    montadas++;
                    const ts = await x.ref.collection('turnos').orderBy('criado_em').select('pergunta', 'resposta').get();
                    texto = ts.docs.reduce((acc, t) => PJ.textoBuscaCom(acc, String(t.data().pergunta || ''), String(t.data().resposta || '')), '');
                    await x.ref.update({ texto_busca: texto });
                }
                if (PJ.casaBusca(`${PJ.normalBusca(x.data().titulo)} ${texto || ''}`, termos))
                    ids.push(x.id);
            }
            return { ids };
        }
        default:
            return undefined;
    }
}
//# sourceMappingURL=projetos.js.map