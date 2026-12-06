"use strict";
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.laboratorioCatalogoDiario = exports.publicaPreco = void 0;
exports.conferirCatalogo = conferirCatalogo;
exports.conferirCatalogosDoDia = conferirCatalogosDoDia;
const admin = require("../shared/admin");
const firestore_1 = require("firebase-admin/firestore");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const helpers_1 = require("../platform/helpers");
const rotinas_1 = require("../shared/rotinas");
const ocorrencias_1 = require("../platform/ocorrencias");
const labProvedores_1 = require("../shared/labProvedores");
const labCatalogo_1 = require("../shared/labCatalogo");
const ia_1 = require("./ia");
const motor_1 = require("./motor");
/** O provedor publica o preço na própria lista de modelos? (hoje, só o formato do OpenRouter) */
const publicaPreco = (prov, base_url) => prov.lista_formato === 'openrouter' && (!base_url || base_url === prov.base_url);
exports.publicaPreco = publicaPreco;
/** O modelo está escolhido em alguma configuração deste dono? (toda a configuração do Laboratório fica num documento) */
function emUsoDe(doc, prov) {
    const { catalogo: _c, catalogo_estado: _e } = doc, resto = __rest(doc, ["catalogo", "catalogo_estado"]);
    const texto = JSON.stringify(resto);
    return (id) => texto.includes(JSON.stringify(id)) && texto.includes(JSON.stringify(prov));
}
/**
 * Confere o catálogo de um provedor de um dono (órgão ou plataforma) e grava. Com chave própria, pergunta ao
 * provedor; sem chave (órgão que usa a da plataforma), vale o catálogo da plataforma, que é quem define o preço.
 */
async function conferirCatalogo(db, dono, prov, por, plat) {
    var _a, _b, _d, _f;
    const ref = db.collection(motor_1.COL.config).doc(dono);
    const bruto = (await ref.get()).data() || {};
    const cfg = await (0, motor_1.lerConfig)(db, dono);
    const atual = cfg.catalogo[prov.id] || [];
    const antes = (((_a = bruto.catalogo_estado) === null || _a === void 0 ? void 0 : _a[prov.id]) || {});
    let lista;
    let comPreco;
    if (cfg.provedores[prov.id]) {
        const dest = await (0, motor_1.destino)(db, dono, prov, cfg);
        if (!(0, ia_1.urlDaLista)(dest) || prov.lista_formato === 'static')
            throw new Error(`${prov.nome} não oferece lista de modelos pela API: confira os preços na página do provedor e ajuste à mão.`);
        lista = await (0, ia_1.listarModelos)(dest, (_b = await (0, motor_1.provedorSimulado)(db)) !== null && _b !== void 0 ? _b : fetch);
        comPreco = (0, exports.publicaPreco)(prov, dest.base_url);
    }
    else {
        const p = plat || await (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA);
        if (dono === labProvedores_1.DONO_PLATAFORMA || !((_f = (_d = p.autorizacoes) === null || _d === void 0 ? void 0 : _d[dono]) === null || _f === void 0 ? void 0 : _f.provedores.includes(prov.id)))
            throw new Error(`${prov.nome} não tem chave cadastrada.`);
        lista = p.catalogo[prov.id] || [];
        comPreco = true;
    }
    // Na plataforma, tudo o que está liberado conta como em uso (os órgãos escolhem dali): nada some sozinho.
    const emUso = dono === labProvedores_1.DONO_PLATAFORMA ? () => true : emUsoDe(bruto, prov.id);
    const r = (0, labCatalogo_1.atualizarCatalogo)(atual, lista, { publicaPreco: comPreco, emUso, foraAntes: antes.fora || [] });
    const agora = new Date().toISOString();
    const estado = {
        em: agora, por, publica_preco: comPreco, fora: r.fora, conferidos: r.conferidos, erro: null,
        mudancas: [...r.mudancas.map((m) => (Object.assign(Object.assign({}, m), { em: agora }))), ...(antes.mudancas || [])].slice(0, labCatalogo_1.MAX_MUDANCAS),
    };
    await ref.set({ catalogo: { [prov.id]: r.catalogo }, catalogo_estado: { [prov.id]: estado } }, { merge: true });
    if (r.mudancas.length) {
        await db.collection('auditLogs').add({
            organization_id: dono === labProvedores_1.DONO_PLATAFORMA ? null : dono, user_id: null, user_name: por, action: 'LABORATORIO_CATALOGO_ATUALIZADO',
            details: { provedor: prov.id, mudancas: r.mudancas.slice(0, labCatalogo_1.MAX_MUDANCAS) }, timestamp: firestore_1.FieldValue.serverTimestamp(),
        });
    }
    const graves = (0, labCatalogo_1.mudancasGraves)(r.mudancas);
    if (graves.length) {
        const texto = graves.slice(0, 6).map(labCatalogo_1.textoDaMudanca).join(' ');
        if (dono === labProvedores_1.DONO_PLATAFORMA) {
            await (0, ocorrencias_1.registrarOcorrencia)({ chave: `laboratorio:catalogo:${prov.id}:${agora.slice(0, 10)}`, categoria: 'custos', gravidade: 'media', titulo: `Laboratório: ${prov.nome} mudou preço ou tirou modelo liberado pela plataforma`, detalhe: texto.slice(0, 500) });
        }
        else {
            await (0, motor_1.notificarConfiguradores)(db, dono, 'catalogo', `Laboratório: ${prov.nome} mudou preço ou tirou modelo em uso`, texto, 'Veja em Painel Administrativo › Laboratório › IA e custos › Modelos.')
                .catch((e) => console.error('laboratorio: aviso de catálogo não enviado', e));
        }
    }
    return { catalogo: r.catalogo, mudancas: r.mudancas, fora: r.fora, publica_preco: comPreco, conferidos: r.conferidos };
}
/** A rotina diária: a plataforma primeiro, depois cada órgão. Falha de um provedor fica anotada e não para os outros. */
async function conferirCatalogosDoDia(db, ate) {
    var _a, _b, _d;
    const docs = (await db.collection(motor_1.COL.config).get()).docs.sort((a, b) => Number(b.id === labProvedores_1.DONO_PLATAFORMA) - Number(a.id === labProvedores_1.DONO_PLATAFORMA));
    const total = { conferidos: 0, mudancas: 0, erros: 0 };
    let plat;
    for (const d of docs) {
        for (const id of Object.keys(d.data().catalogo || {})) {
            const prov = labProvedores_1.PROVEDORES[id];
            if (Date.now() > ate)
                return total;
            if (!prov || !(d.data().catalogo[id] || []).length)
                continue;
            const temChave = !!((_a = d.data().provedores) === null || _a === void 0 ? void 0 : _a[id]);
            // Sem chave e sem lista pela API não há o que conferir (não é erro).
            if (temChave && (prov.lista_formato === 'static' || (!prov.lista_url && !d.data().provedores[id].base_url)))
                continue;
            if (!temChave && (d.id === labProvedores_1.DONO_PLATAFORMA || !((_d = (_b = plat === null || plat === void 0 ? void 0 : plat.autorizacoes) === null || _b === void 0 ? void 0 : _b[d.id]) === null || _d === void 0 ? void 0 : _d.provedores.includes(id))))
                continue;
            try {
                const r = await conferirCatalogo(db, d.id, prov, 'rotina diária', plat);
                total.conferidos++;
                total.mudancas += r.mudancas.length;
            }
            catch (e) {
                total.erros++;
                const erro = (e instanceof Error ? e.message : String(e)).slice(0, 300);
                console.error('laboratorio: catálogo', d.id, id, erro);
                await d.ref.set({ catalogo_estado: { [id]: { erro, erro_em: new Date().toISOString() } } }, { merge: true }).catch(() => undefined);
            }
        }
        if (d.id === labProvedores_1.DONO_PLATAFORMA)
            plat = await (0, motor_1.lerConfig)(db, labProvedores_1.DONO_PLATAFORMA);
    }
    return total;
}
exports.laboratorioCatalogoDiario = (0, scheduler_1.onSchedule)({ schedule: '15 4 * * *', timeZone: 'America/Sao_Paulo', region: helpers_1.REGION, timeoutSeconds: 540, memory: '512MiB' }, (0, rotinas_1.comRegistro)('laboratorioCatalogoDiario', async () => { console.log('laboratorio: catálogo', await conferirCatalogosDoDia(admin.firestore(), Date.now() + 480000)); }));
//# sourceMappingURL=catalogo.js.map