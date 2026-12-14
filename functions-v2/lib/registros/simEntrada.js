"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.simEntrada = void 0;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const helpers_1 = require("../platform/helpers");
const vinculo_1 = require("../shared/vinculo");
const permissions_1 = require("../shared/permissions");
const computadores_1 = require("../shared/computadores");
const modulos_1 = require("../shared/modulos");
const registrosPgea_1 = require("../shared/registrosPgea");
const laboratorio_1 = require("../shared/laboratorio");
const SG = require("../shared/labSeguranca");
const servicosDocumento_1 = require("../shared/servicosDocumento");
const simEntrada_1 = require("../shared/simEntrada");
const COL_IGNORADOS = 'simEntradaIgnorados';
const texto = (v, max = simEntrada_1.LIMITES.texto) => String(v !== null && v !== void 0 ? v : '').slice(0, max);
/** Tarefa vinda da tela (lida antes por `tarefas`), limpa. */
function tarefaDe(v) {
    const s = (x, m) => String(x !== null && x !== void 0 ? x : '').replace(/\s+/g, ' ').trim().slice(0, m);
    const t = {
        numero: s(v === null || v === void 0 ? void 0 : v.numero, 40), descricao: s(v === null || v === void 0 ? void 0 : v.descricao, 400), tarefa: s(v === null || v === void 0 ? void 0 : v.tarefa, 120), origem: s(v === null || v === void 0 ? void 0 : v.origem, 300),
        grupo: s(v === null || v === void 0 ? void 0 : v.grupo, 200), escaninho: s(v === null || v === void 0 ? void 0 : v.escaninho, 200), desde: /^\d{4}-\d{2}-\d{2}$/.test(s(v === null || v === void 0 ? void 0 : v.desde, 10)) ? s(v === null || v === void 0 ? void 0 : v.desde, 10) : '', situacao: s(v === null || v === void 0 ? void 0 : v.situacao, 60),
    };
    if (!/^\d{3,5}\.\d{3}\.\d{3}\/\d{4}$/.test(t.numero))
        throw new https_1.HttpsError('invalid-argument', 'Número do PGEA inválido.');
    return t;
}
/** Textos dos documentos baixados pela extensão (ou do PDF enviado), juntos e com o nome de cada um. */
function textosDe(v) {
    const docs = Array.isArray(v) ? v.slice(0, 12) : [];
    return docs.map((d) => { var _a; return `### ${String((_a = d === null || d === void 0 ? void 0 : d.nome) !== null && _a !== void 0 ? _a : 'Documento').slice(0, 120)}\n${texto(d === null || d === void 0 ? void 0 : d.texto, 200000)}`; })
        .join('\n\n').slice(0, simEntrada_1.LIMITES.texto);
}
exports.simEntrada = (0, https_1.onCall)({ region: helpers_1.REGION, memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Entre no SIGO para continuar.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!/^[\w-]{1,128}$/.test(orgId))
        throw new https_1.HttpsError('invalid-argument', 'organizationId é obrigatório.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const vinc = await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get();
    if (!vinc.exists || (0, vinculo_1.vinculoBloqueado)(vinc.data()))
        throw new https_1.HttpsError('permission-denied', 'Você não é membro deste órgão.');
    const nome = String(request.auth.token.name || ((_a = vinc.data()) === null || _a === void 0 ? void 0 : _a.user_name) || 'Usuário').slice(0, 120);
    const [orgSnap, flags] = await Promise.all([db.collection('organizations').doc(orgId).get(), (0, modulos_1.lerFlags)(db)]);
    if (!orgSnap.exists)
        throw new https_1.HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgSnap.data();
    const cfg = (0, simEntrada_1.configSim)(org.simEntrada);
    const materias = (0, simEntrada_1.materiasDoOrgao)(org);
    const ativos = (0, modulos_1.modulosAtivos)(org, flags);
    const podeConfigurar = (0, permissions_1.hasAnyOrgPermission)(vinc.data(), computadores_1.PERMISSOES_CONFIGURAR);
    const iaLigada = cfg.ia.ativo && (0, laboratorio_1.iaDoOrgao)(org).ativo;
    const auditar = (action, details) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: firestore_1.FieldValue.serverTimestamp(),
    });
    if (p.action === 'config') {
        let modelos = [];
        if (podeConfigurar) {
            const { modelosDoOrgao } = await Promise.resolve().then(() => require('../laboratorio/motor'));
            modelos = (await modelosDoOrgao(db, orgId).catch(() => []))
                .filter((m) => (m.capacidades || ['texto']).includes('texto'))
                .map((m) => ({ provedor: m.provedor, provedor_nome: m.provedor_nome, id: m.id, nome: m.nome || m.id }));
        }
        return {
            config: cfg, materias, pode_configurar: podeConfigurar, ia: iaLigada, ia_do_orgao: (0, laboratorio_1.iaDoOrgao)(org).ativo,
            modulos: { consultas: ativos.consultas, expedientes: ativos.expedientes }, modelos,
            exportar: (0, simEntrada_1.paraExportar)(cfg),
        };
    }
    if (p.action === 'salvar_config') {
        if (!podeConfigurar)
            throw new https_1.HttpsError('permission-denied', 'Só quem configura computadores e integrações do órgão pode mudar a Entrada do SIM.');
        // Arquivo exportado (deste ou de outro órgão): mantém o liga/desliga e a IA daqui.
        let nova;
        try {
            nova = p.arquivo ? (0, simEntrada_1.deArquivo)(p.arquivo, cfg) : (0, simEntrada_1.configSim)(p.config);
        }
        catch (e) {
            throw new https_1.HttpsError('invalid-argument', e.message);
        }
        if (nova.ia.ativo) {
            const { modelosDoOrgao } = await Promise.resolve().then(() => require('../laboratorio/motor'));
            const catalogo = await modelosDoOrgao(db, orgId);
            for (const e of nova.ia.modelos) {
                if (!catalogo.some((m) => m.provedor === e.provedor && m.id === e.modelo)) {
                    throw new https_1.HttpsError('invalid-argument', 'Escolha modelos do catálogo do órgão (Painel Administrativo › Inteligência artificial › Modelos).');
                }
            }
        }
        await db.collection('organizations').doc(orgId).update({ simEntrada: Object.assign(Object.assign({}, nova), { atualizado_por: nome, atualizado_em: firestore_1.FieldValue.serverTimestamp() }) });
        await auditar('SIM_ENTRADA_CONFIG', { ativo: nova.ativo, ia: nova.ia.ativo });
        return { success: true, config: nova };
    }
    // ---- daqui em diante: o uso (a configuração precisa estar ligada)
    if (!cfg.ativo)
        throw new https_1.HttpsError('failed-precondition', 'A Entrada do SIM está desligada neste órgão (Painel Administrativo › Computadores do órgão › Entrada do SIM).');
    if (!ativos.consultas && !ativos.expedientes)
        throw new https_1.HttpsError('failed-precondition', 'Consultas e Expedientes estão desligados neste órgão.');
    // Leitura pelo Conector de PC: a tela põe o pedido na fila do computador escolhido e busca a resposta (simPC.ts).
    if (p.action === 'computadores' || p.action === 'pc_pedir' || p.action === 'pc_resposta') {
        const { pelaTela } = await Promise.resolve().then(() => require('./simPC'));
        return pelaTela(db, { orgId, uid, cfg }, p);
    }
    // Lista de tarefas: separa o que já está no SIGO (em qualquer dos dois), o que fica de fora e o que é novo.
    if (p.action === 'tarefas') {
        const tarefas = (0, simEntrada_1.lerTarefas)(texto(p.texto)).slice(0, 500);
        const existentes = new Map();
        await Promise.all(['consultas', 'expedientes'].map(async (m) => {
            const { colecao, campoNumero } = registrosPgea_1.MODULOS_PGEA[m];
            // ponytail: lê o nº de todos os registros do órgão (como verificarNumeroPgea); gravar o nº normalizado se passar de dezenas de milhares.
            const snap = await db.collection(colecao).where('organization_id', '==', orgId).select(campoNumero).get();
            for (const d of snap.docs) {
                const k = (0, registrosPgea_1.normalizarNumeroPgea)(d.get(campoNumero));
                if (k)
                    existentes.set(k, [...(existentes.get(k) || []), { modulo: m, id: d.id }]);
            }
        }));
        const ign = await db.collection(COL_IGNORADOS).where('organization_id', '==', orgId).select('numero_norm', 'por', 'em').get();
        const ignorados = new Map(ign.docs.map((d) => [String(d.get('numero_norm')), { por: String(d.get('por') || ''), em: String(d.get('em') || '') }]));
        return {
            tarefas: tarefas.map((t) => {
                const k = (0, registrosPgea_1.normalizarNumeroPgea)(t.numero);
                const reg = existentes.get(k) || [];
                const fora = (0, simEntrada_1.foraDaEntrada)(t, cfg);
                const de = ignorados.get(k);
                return Object.assign(Object.assign({}, t), { registros: reg, situacao_sigo: reg.length ? 'registrado' : de ? 'ignorado' : fora ? 'fora' : 'novo', motivo: de ? `Posto de lado por ${de.por}.` : fora });
            }),
        };
    }
    // Página do PGEA lida: quais documentos a extensão deve baixar (só do SIM configurado).
    if (p.action === 'plano') {
        const proc = (0, simEntrada_1.lerProcedimento)(texto(p.html, 3000000));
        return {
            documentos: (0, simEntrada_1.documentosParaLer)(proc, cfg), max_paginas: cfg.documentos.maxPaginas,
            procedimento: { titulo: proc.titulo, eventos: proc.eventos.length, sujeitos: proc.sujeitos.length },
        };
    }
    if (p.action === 'analisar' || p.action === 'sugerir') {
        const t = tarefaDe(p.tarefa);
        const proc = p.html ? (0, simEntrada_1.lerProcedimento)(texto(p.html, 3000000)) : null;
        if (proc && !t.descricao)
            t.descricao = proc.titulo;
        const docs = textosDe(p.documentos);
        if (p.action === 'analisar') {
            const proposta = (0, simEntrada_1.proporCampos)(t, docs, cfg, materias, proc);
            if (proc && !proc.eventos.length)
                proposta.avisos.push('A página do PGEA não trouxe a lista de eventos (o SIM mudou ou a página não terminou de carregar).');
            return { proposta, sistema: cfg.sistemaExpediente };
        }
        // Segunda opinião da IA: texto pseudonimizado, dado sensível, só valores das listas voltam.
        if (!iaLigada)
            throw new https_1.HttpsError('failed-precondition', 'A IA da Entrada do SIM está desligada (Painel Administrativo › Computadores do órgão › Entrada do SIM).');
        const cab = proc ? `Título: ${proc.titulo}\nClasse / assunto: ${proc.classeAssunto}\nSujeitos: ${proc.sujeitos.map((s) => `${s.nome} (${s.tipo})`).join('; ')}\n\n` : '';
        const pedido = (0, simEntrada_1.pedidoIA)(t, cab + docs, materias);
        const pseud = SG.novosPseudonimos();
        await (0, servicosDocumento_1.aprenderNomes)(pseud, [pedido]).catch(() => undefined);
        const conteudo = SG.pseudonimizar(pedido, pseud);
        const { executarIA, Recusa } = await Promise.resolve().then(() => require('../laboratorio/motor'));
        const { ErroIA } = await Promise.resolve().then(() => require('../laboratorio/ia'));
        const { comTarefa } = await Promise.resolve().then(() => require('../laboratorio/tarefasAcao'));
        let ultimo = null;
        for (const m of cfg.ia.modelos) {
            try {
                const r = await comTarefa(db, 'sim_entrada', { organization_id: orgId, uid, por: nome, nome: `IA na entrada do SIM (${t.numero})`, etapa: 'A IA está lendo o PGEA', abre: { tipo: 'secao', secao: 'sim' } }, () => executarIA(db, {
                    orgId, uid, nome, finalidade: 'sim_entrada', sensivel: true, provedor: m.provedor, modelo: m.modelo,
                    sistema: simEntrada_1.SISTEMA_IA, mensagens: [{ role: 'user', content: conteudo }], max_tokens: 900, json: true, temperatura: 0,
                }));
                const sugestao = (0, simEntrada_1.lerRespostaIA)(SG.restaurar(r.texto, pseud), materias);
                await auditar('SIM_ENTRADA_IA', { numero: t.numero, modelo: m.modelo, tipo: sugestao.tipo, custo_brl: +r.custo_brl.toFixed(6) });
                return { sugestao: Object.assign(Object.assign({}, sugestao), { modelo: m.modelo }) };
            }
            catch (e) {
                ultimo = e;
                if (e instanceof ErroIA && e.temporario)
                    continue;
                break;
            }
        }
        if (ultimo instanceof Recusa || ultimo instanceof ErroIA)
            throw new https_1.HttpsError('failed-precondition', ultimo.message);
        throw ultimo;
    }
    // Pôr de lado (ou trazer de volta) um PGEA que não vai virar registro.
    if (p.action === 'ignorar') {
        const numero = String(p.numero || '').trim().slice(0, 40);
        const k = (0, registrosPgea_1.normalizarNumeroPgea)(numero);
        if (!k)
            throw new https_1.HttpsError('invalid-argument', 'Número do PGEA inválido.');
        const ref = db.collection(COL_IGNORADOS).doc(`${orgId}_${k}`);
        if (p.ignorar === false)
            await ref.delete();
        else
            await ref.set({ organization_id: orgId, numero, numero_norm: k, por: nome, uid, em: new Date().toISOString().slice(0, 10) });
        await auditar('SIM_ENTRADA_IGNORAR', { numero, ignorar: p.ignorar !== false });
        return { success: true };
    }
    throw new https_1.HttpsError('invalid-argument', 'Ação desconhecida.');
});
//# sourceMappingURL=simEntrada.js.map