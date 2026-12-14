"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.acoesAcesso = acoesAcesso;
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const permissions_1 = require("../shared/permissions");
const laboratorio_1 = require("../shared/laboratorio");
const vinculo_1 = require("../shared/vinculo");
const labProvedores_1 = require("../shared/labProvedores");
const AC = require("../shared/labAcesso");
const L = require("../shared/labAcoes");
const motor_1 = require("./motor");
const acesso_1 = require("./acesso");
const ferramentas_1 = require("./ferramentas");
const acoes_1 = require("./acoes");
async function acoesAcesso(c, p) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    const { db, orgId, uid, org, vinculo, nome } = c;
    const podeRegra = (0, permissions_1.hasAnyOrgPermission)(vinculo, permissions_1.PERMISSOES_ASSISTENTE);
    const podeLimites = (0, permissions_1.hasAnyOrgPermission)(vinculo, laboratorio_1.PERMISSOES_IA);
    if (!podeRegra && !podeLimites)
        throw new https_1.HttpsError('permission-denied', 'Só quem configura o assistente ou a inteligência artificial vê quem usa o assistente.');
    const acesso = AC.acessoDe(org);
    const [membrosSnap, unidadesSnap, lot, cfgIA] = await Promise.all([
        db.collection('userOrganizations').where('organization_id', '==', orgId).get(),
        db.collection('secUnidades').where('organization_id', '==', orgId).get(),
        (0, acesso_1.unidadesPorPessoa)(db, orgId),
        (0, motor_1.lerConfig)(db, orgId),
    ]);
    const vinculos = membrosSnap.docs.map((d) => ({ ref: d.ref, d: d.data() })).filter((x) => !(0, vinculo_1.vinculoBloqueado)(x.d) && x.d.user_id);
    const porUid = new Map(vinculos.map((x) => [String(x.d.user_id), x]));
    const unidadesValidas = new Set(unidadesSnap.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => d.id));
    if (p.action === 'acesso_salvar') {
        const querRegra = p.regra !== undefined || p.pessoas !== undefined;
        if (querRegra && !podeRegra)
            throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" muda quem usa o assistente.');
        if (p.limites !== undefined && !podeLimites)
            throw new https_1.HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar a inteligência artificial" muda os limites de gasto.');
        let regra;
        let escolhas;
        let limites;
        try {
            regra = p.regra !== undefined ? AC.regraLimpa(p.regra) : { modo: acesso.modo, unidades: acesso.unidades };
            regra.unidades = regra.unidades.filter((u) => unidadesValidas.has(u));
            if (regra.modo === 'lotacoes' && !regra.unidades.length)
                throw new AC.InvalidoAcesso('Marque ao menos uma lotação ativa, ou escolha outra opção.');
            escolhas = AC.escolhasLimpas(p.pessoas);
            limites = AC.limitesLimpos(p.limites, Number((_a = cfgIA.orcamento) === null || _a === void 0 ? void 0 : _a.mensal_brl) || 0);
        }
        catch (e) {
            if (e instanceof AC.InvalidoAcesso)
                throw new https_1.HttpsError('invalid-argument', e.message);
            throw e;
        }
        // Escolha por pessoa: só membros ativos deste órgão; o criador sempre usa (não muda).
        const bloqueados = new Set(acesso.bloqueados.filter((b) => porUid.has(b)));
        const mudancas = [];
        const resumo = { liberadas: 0, bloqueadas: 0, pela_regra: 0 };
        for (const [alvo, escolha] of Object.entries(escolhas)) {
            const v = porUid.get(alvo);
            if (!v || v.d.role === 'creator')
                continue;
            if (escolha === 'bloquear')
                bloqueados.add(alvo);
            else
                bloqueados.delete(alvo);
            const valor = escolha === 'liberar';
            if ((((_b = v.d.permissions) === null || _b === void 0 ? void 0 : _b.laboratorio_usar) === true) !== valor)
                mudancas.push({ ref: v.ref, valor });
            resumo[escolha === 'liberar' ? 'liberadas' : escolha === 'bloquear' ? 'bloqueadas' : 'pela_regra']++;
        }
        for (let i = 0; i < mudancas.length; i += 400) {
            const b = db.batch();
            for (const m of mudancas.slice(i, i + 400))
                b.update(m.ref, { 'permissions.laboratorio_usar': m.valor, updated_at: firestore_1.FieldValue.serverTimestamp() });
            await b.commit();
        }
        if (querRegra) {
            await db.collection('organizations').doc(orgId).update({
                'laboratorio.acesso': { modo: regra.modo, unidades: regra.unidades, bloqueados: [...bloqueados], por: nome, por_uid: uid, em: firestore_1.FieldValue.serverTimestamp() },
            });
        }
        const limitesValidos = Object.entries(limites).filter(([alvo]) => porUid.has(alvo));
        if (limitesValidos.length) {
            await db.collection('labConfig').doc(orgId).set({
                limites_pessoa: Object.fromEntries(limitesValidos.map(([alvo, l]) => [alvo, l ? Object.assign({}, l) : firestore_1.FieldValue.delete()])),
            }, { merge: true });
        }
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_ACESSO_SALVO',
            details: Object.assign(Object.assign({}, (querRegra ? Object.assign(Object.assign({ modo: regra.modo, unidades: regra.unidades.length, bloqueados: bloqueados.size }, resumo), { atribuicoes_mudadas: mudancas.length }) : {})), (limitesValidos.length ? { limites: limitesValidos.map(([alvo, l]) => (Object.assign({ uid: alvo }, (l || { removido: true })))) } : {})),
            timestamp: firestore_1.FieldValue.serverTimestamp(),
        });
        return { success: true };
    }
    // Leitura: membros com a situação de cada um (o uso do mês e as ações vêm do servidor; nunca e-mail).
    const agora = new Date();
    const [usoSnap, labSnap, cfgAcoes, ativos] = await Promise.all([
        db.collection('labUsoMensal').doc(`${orgId}_${(0, labProvedores_1.mesDe)(agora)}`).get(),
        db.collection('labConfig').doc(orgId).get(),
        (0, acoes_1.lerConfigAcoes)(db, orgId),
        (0, ferramentas_1.gruposAtivos)(db, org),
    ]);
    const uso = (((_c = usoSnap.data()) === null || _c === void 0 ? void 0 : _c.pessoas) || {});
    const limites = AC.limitesDe((_d = labSnap.data()) === null || _d === void 0 ? void 0 : _d.limites_pessoa);
    const dia = (0, labProvedores_1.diaDe)(agora);
    const acoesLigadas = L.ACOES.filter((a) => { var _a; return ((_a = cfgAcoes[a.id]) === null || _a === void 0 ? void 0 : _a.ligada) && ativos[a.modulo] === true; }).length;
    const membros = vinculos.map(({ d }) => {
        var _a, _b, _c, _d;
        const id = String(d.user_id);
        const uns = lot.get(id) || [];
        return {
            uid: id,
            nome: String(d.user_name || 'Membro'),
            dono: d.role === 'creator',
            escolha: AC.escolhaDe(acesso, d),
            atribuicao: ((_a = d.permissions) === null || _a === void 0 ? void 0 : _a.laboratorio_usar) === true,
            unidades: uns,
            uso_mes_brl: +(Number((_b = uso[id]) === null || _b === void 0 ? void 0 : _b.mes_brl) || 0).toFixed(2),
            uso_hoje_brl: +(Number((_d = (_c = uso[id]) === null || _c === void 0 ? void 0 : _c.dias) === null || _d === void 0 ? void 0 : _d[dia]) || 0).toFixed(2),
            limite: limites[id] || null,
            acoes: L.acoesDa(cfgAcoes, id, uns, ativos).length,
        };
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return {
        regra: { modo: acesso.modo, unidades: acesso.unidades.filter((u) => unidadesValidas.has(u)) },
        membros,
        unidades: unidadesSnap.docs.filter((d) => unidadesValidas.has(d.id)).map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') }))
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        orcamento: {
            mensal_brl: Number((_e = cfgIA.orcamento) === null || _e === void 0 ? void 0 : _e.mensal_brl) || 0,
            pessoa_mes_brl: Number((_f = cfgIA.orcamento) === null || _f === void 0 ? void 0 : _f.pessoa_mes_brl) || 0,
            pessoa_dia_brl: Number((_g = cfgIA.orcamento) === null || _g === void 0 ? void 0 : _g.pessoa_dia_brl) || 0,
        },
        acoes_ligadas: acoesLigadas,
        assistente_ligado: !!((_j = (_h = org === null || org === void 0 ? void 0 : org.laboratorio) === null || _h === void 0 ? void 0 : _h.assistente) === null || _j === void 0 ? void 0 : _j.ativo),
        pode: { regra: podeRegra, limites: podeLimites },
    };
}
//# sourceMappingURL=acessoConfig.js.map