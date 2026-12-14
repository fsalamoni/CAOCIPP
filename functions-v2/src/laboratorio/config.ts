import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { PERMISSOES_ACERVO, PERMISSOES_ASSISTENTE, hasAnyOrgPermission, hasOrgPermission } from '../shared/permissions';
import { vinculoBloqueado, orgSuspensa } from '../shared/vinculo';
import {
    FLAG_LABORATORIO, TERMO_TEXTO, TERMO_VERSAO, aplicarSubmodulos, iaDoOrgao, labDoOrgao, mesclarPlataforma, motivoBloqueio, PERMISSOES_IA,
} from '../shared/laboratorio';
import { DONO_PLATAFORMA } from '../shared/labProvedores';
import { lerConfig, modelosDoOrgao } from './motor';
import { FLAG_AUTOMACOES_TRIBUNAL } from '../shared/tribunal/fechamentoConfig';
import { configTribunalIA } from '../shared/tribunal/fechamentoIA';
import { configAssistente, pronto } from '../shared/labAssistente';
import { InvalidoAgente, agenteDe, agenteLimpo } from '../shared/labAgente';
import { apoioConcedido, configApoio } from '../shared/labApoio';
import { motivoAcessoDe } from './acesso';

/**
 * laboratorioConfig — liga, desliga e mostra o estado do Laboratório no órgão
 * (docs/LABORATORIO.md). Grava só `organizations/{id}.laboratorio`.
 *
 * Ações:
 *  - estado:     o que o órgão tem ligado, se a plataforma permite e o termo de aceite.
 *  - ligar:      exige `configure_laboratorio`, a plataforma permitir e o aceite do termo na versão atual.
 *  - desligar:   esconde as telas; nada é apagado.
 *  - submodulos: liga/desliga Acervo (Configurar o acervo) e Assistente e Agente na tela (Configurar o
 *    assistente; o Agente exige o Assistente). Ligar uma parte pede a IA do órgão ligada, cujo termo é o
 *    mesmo: o Laboratório liga junto, com aquele aceite. Desligar a última parte desliga o Laboratório.
 *  - acesso / acesso_salvar (6.92): quem usa o assistente (regra do órgão, liberar ou bloquear pessoa) e
 *    limites próprios de gasto por pessoa; ver acessoConfig.ts.
 *  - agente_salvar: aparência do Agente na tela (`labConfig/{org}.agente_tela`); imagens
 *    reduzidas no servidor para WebP de até 256 px.
 */

interface Pedido {
    organizationId?: string;
    action?: 'estado' | 'ligar' | 'desligar' | 'submodulos' | 'agente_salvar' | 'tribunal_ia' | 'tribunal_ia_salvar' | 'acesso' | 'acesso_salvar';
    /** acesso_salvar (6.92): regra { modo, unidades }, escolha por pessoa e limites próprios de gasto. */
    regra?: unknown;
    pessoas?: unknown;
    limites?: unknown;
    tribunal_ia?: unknown;
    agente?: Record<string, unknown>;
    aceite_versao?: number;
    submodulos?: Record<string, unknown>;
}

export const laboratorioConfig = onCall<Pedido>({ region: REGION }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const uid = request.auth.uid;

    const [vinculoSnap, orgSnap, flagsSnap, platSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('featureFlags').get(),
        db.collection('platformConfig').doc('laboratorio').get(),
    ]);
    const vinculo = vinculoSnap.data();
    if (!vinculoSnap.exists || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    if (!orgSnap.exists) throw new HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgSnap.data() || {};
    const plataforma = mesclarPlataforma(platSnap.data());
    const bloqueio = motivoBloqueio({
        flagLigada: flagsSnap.data()?.flags?.[FLAG_LABORATORIO] === true,
        plataforma,
        orgId,
        orgSuspensa: orgSuspensa(org),
    });
    const podeConfigurar = hasOrgPermission(vinculo, 'configure_laboratorio');
    const podeAssistente = hasAnyOrgPermission(vinculo, PERMISSOES_ASSISTENTE);
    const podeAcervo = hasAnyOrgPermission(vinculo, PERMISSOES_ACERVO);
    const atual = labDoOrgao(org);

    if (p.action === 'estado') {
        // Passos de implantação da IA (só contagens; nada de chave nem preço).
        const [cfgIA, platIA, labDoc] = await Promise.all([lerConfig(db, orgId), lerConfig(db, DONO_PLATAFORMA), db.collection('labConfig').doc(orgId).get()]);
        const aut = platIA.autorizacoes?.[orgId];
        const provedoresIA = new Set([...Object.keys(cfgIA.provedores), ...(aut?.provedores || []).filter((id) => platIA.provedores[id])]);
        return {
            ia: {
                provedores: provedoresIA.size,
                modelos: Object.entries(cfgIA.catalogo).filter(([id]) => provedoresIA.has(id)).reduce((t, [, l]) => t + l.length, 0),
                orcamento: Number(cfgIA.orcamento?.mensal_brl) > 0 || Number(aut?.orcamento_brl) > 0,
                plataforma_autorizou: !!aut,
                assistente_pronto: pronto(configAssistente(labDoc.data()?.assistente)),
            },
            laboratorio: atual,
            disponivel: !bloqueio,
            motivo: bloqueio,
            situacao: plataforma.situacao,
            pode_configurar: podeConfigurar,
            pode_assistente: podeAssistente,
            pode_acervo: podeAcervo,
            // 6.92: esta pessoa conversa com o assistente? (atribuição, regra do órgão ou bloqueio; o menu e o agente leem daqui)
            uso_assistente: atual.assistente.ativo ? await motivoAcessoDe(db, orgId, org, vinculo) : null,
            // Alguém já decidiu quem usa (aba salva uma vez)? Senão, "O que falta configurar" lembra.
            acesso_definido: !!org.laboratorio?.acesso,
            ia_ativa: iaDoOrgao(org).ativo,
            // Aparência do Agente na tela: só com o submódulo ligado (o personagem lê daqui).
            agente: atual.ativo && atual.agente_tela.ativo ? agenteDe(labDoc.data()?.agente_tela) : null,
            nome_assistente: configAssistente(labDoc.data()?.assistente).identidade.nome,
            // Função reservada (docs/ANALISE_PRELIMINAR.md): o bloco só existe no órgão a que o super-admin concedeu.
            ...(apoioConcedido(platSnap.data()?.reservadas, orgId) ? { apoio: { modulos: configApoio(labDoc.data()?.apoio).modulos } } : {}),
            termo: { versao: TERMO_VERSAO, texto: TERMO_TEXTO },
            aceite: org.laboratorio?.aceite ? {
                versao: org.laboratorio.aceite.versao,
                por: org.laboratorio.aceite.por,
                em: org.laboratorio.aceite.em?.toDate?.()?.toISOString() || null,
            } : null,
        };
    }

    // 6.92: Painel › Assistente › Quem usa e limites (acessoConfig.ts).
    if (p.action === 'acesso' || p.action === 'acesso_salvar') {
        const { acoesAcesso } = await import('./acessoConfig');
        return await acoesAcesso({ db, orgId, uid, org, vinculo: vinculo!, nome: String(vinculo?.user_name || request.auth.token.name || 'Usuário') }, p);
    }

    // Sugestão por IA do fechamento do mês (Painel › Jurimetria › Fechamento do mês): quem configura a Jurimetria ou a IA.
    const tribunal = p.action === 'tribunal_ia' || p.action === 'tribunal_ia_salvar';
    if (tribunal && !(['configure_jurimetria', ...PERMISSOES_IA] as const).some((x) => hasOrgPermission(vinculo, x))) {
        throw new HttpsError('permission-denied', 'Só quem configura a Jurimetria ou a inteligência artificial altera a sugestão por IA do fechamento.');
    }
    // Cada parte com a sua atribuição; "Configurar o Laboratório" vale por todas.
    const pedidas = p.action === 'submodulos' ? Object.keys(p.submodulos || {}) : [];
    const pode = tribunal
        || (p.action === 'agente_salvar' && podeAssistente)
        || (p.action === 'submodulos' && pedidas.every((k) => (k === 'acervo' ? podeAcervo : podeAssistente)))
        || podeConfigurar;
    if (!pode) {
        throw new HttpsError('permission-denied', p.action === 'submodulos' && pedidas.includes('acervo')
            ? 'Só quem tem a atribuição "Configurar o acervo" liga ou desliga o acervo.'
            : 'Só quem tem a atribuição "Configurar o assistente" altera o assistente.');
    }
    const nome = String(vinculo?.user_name || request.auth.token.name || 'Usuário');
    const ref = db.collection('organizations').doc(orgId);
    const auditar = (acao: string, detalhes: Record<string, unknown>) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp(),
    });

    if (p.action === 'ligar') {
        if (bloqueio) throw new HttpsError('failed-precondition', bloqueio);
        if (p.aceite_versao !== TERMO_VERSAO) throw new HttpsError('failed-precondition', 'Leia e aceite o termo para ligar o Laboratório.');
        // O Laboratório usa a IA do órgão (docs/IA_DO_ORGAO.md): desligada de propósito, ela vem antes.
        const ia = iaDoOrgao(org);
        if (ia.explicita && !ia.ativo) throw new HttpsError('failed-precondition', 'Ligue antes a inteligência artificial do órgão (Painel Administrativo › Inteligência artificial).');
        await ref.update({
            'laboratorio.ativo': true,
            'laboratorio.aceite': { versao: TERMO_VERSAO, por: nome, por_uid: uid, em: FieldValue.serverTimestamp() },
            'laboratorio.atualizado_em': FieldValue.serverTimestamp(),
            'laboratorio.atualizado_por': nome,
        });
        await auditar('LABORATORIO_LIGADO', { termo_versao: TERMO_VERSAO });
        return { success: true };
    }

    if (p.action === 'desligar') {
        // Desligar vale mesmo com a plataforma bloqueando: é sempre seguro.
        await ref.update({ 'laboratorio.ativo': false, 'laboratorio.atualizado_em': FieldValue.serverTimestamp(), 'laboratorio.atualizado_por': nome });
        await auditar('LABORATORIO_DESLIGADO', {});
        return { success: true };
    }

    if (p.action === 'submodulos') {
        const prox = aplicarSubmodulos(atual, p.submodulos || {});
        const ligando = (['acervo', 'assistente', 'agente_tela'] as const).some((k) => prox[k].ativo && !atual[k].ativo);
        const ia = iaDoOrgao(org);
        if (ligando && bloqueio) throw new HttpsError('failed-precondition', bloqueio);
        if (ligando && !ia.ativo) {
            throw new HttpsError('failed-precondition', 'Ligue antes a inteligência artificial do órgão, com o aceite do termo (Painel Administrativo › Inteligência artificial).');
        }
        // O Laboratório acompanha as partes: liga com a primeira (o termo é o mesmo da IA, já aceito) e
        // desliga com a última. Órgão antigo, cuja IA seguia o Laboratório, fica com a IA ligada de forma explícita.
        const ativo = prox.acervo.ativo || prox.assistente.ativo;
        const aceite = org.ia?.aceite || org.laboratorio?.aceite;
        await ref.update({
            'laboratorio.acervo': prox.acervo,
            'laboratorio.assistente': prox.assistente,
            'laboratorio.agente_tela': prox.agente_tela,
            'laboratorio.ativo': ativo,
            ...(ativo && !atual.ativo && aceite ? { 'laboratorio.aceite': aceite } : {}),
            ...(!ia.explicita && ia.ativo ? { 'ia.ativo': true, ...(aceite ? { 'ia.aceite': aceite } : {}) } : {}),
            'laboratorio.atualizado_em': FieldValue.serverTimestamp(),
            'laboratorio.atualizado_por': nome,
        });
        await auditar('LABORATORIO_SUBMODULOS', { acervo: prox.acervo.ativo, assistente: prox.assistente.ativo, agente_tela: prox.agente_tela.ativo });
        return { success: true, laboratorio: { ...prox, ativo } };
    }

    if (p.action === 'agente_salvar') {
        let limpo;
        try { limpo = agenteLimpo(p.agente); } catch (e) {
            if (e instanceof InvalidoAgente) throw new HttpsError('invalid-argument', e.message);
            throw e;
        }
        const labRef = db.collection('labConfig').doc(orgId);
        const imagens: Record<string, string> = { ...agenteDe((await labRef.get()).data()?.agente_tela).imagens };
        for (const k of limpo.tirar) delete imagens[k];
        if (Object.keys(limpo.novas).length) {
            const sharp = require('sharp') as typeof import('sharp').default;
            for (const [k, buf] of Object.entries(limpo.novas)) {
                let saida: Buffer;
                try {
                    saida = await sharp(buf, { limitInputPixels: 4096 * 4096 }).rotate()
                        .resize(256, 256, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
                } catch {
                    throw new HttpsError('invalid-argument', 'Não foi possível ler a imagem. Envie outro arquivo PNG, JPEG ou WebP.');
                }
                imagens[k] = `data:image/webp;base64,${saida.toString('base64')}`;
            }
        }
        const agente = { ...limpo.agente, imagens };
        // update() de caminho inteiro: troca o mapa todo (imagens tiradas somem de fato).
        await labRef.set({}, { merge: true });
        await labRef.update({ agente_tela: { ...agente, atualizado_em: FieldValue.serverTimestamp(), atualizado_por: nome } });
        await auditar('LABORATORIO_AGENTE_SALVO', { formato: agente.formato, imagens: Object.keys(imagens) });
        return { success: true, agente: agenteDe(agente) };
    }

    // Automações do tribunal (docs/AUTOMACOES_TRIBUNAL.md): IA de apoio, só com a flag da plataforma.
    if (tribunal) {
        if (flagsSnap.data()?.flags?.[FLAG_AUTOMACOES_TRIBUNAL] !== true) {
            throw new HttpsError('failed-precondition', 'As automações do tribunal estão desligadas na plataforma.');
        }
        const labRef = db.collection('labConfig').doc(orgId);
        const modelos = await modelosDoOrgao(db, orgId);
        if (p.action === 'tribunal_ia') {
            return {
                config: configTribunalIA((await labRef.get()).data()?.tribunal_ia),
                modelos: modelos.filter((m) => (m.capacidades || ['texto']).includes('texto')),
            };
        }
        const cfg = configTribunalIA(p.tribunal_ia);
        for (const e of cfg.jurimetria_fechamento.modelos) {
            if (!modelos.some((m) => m.provedor === e.provedor && m.id === e.modelo)) {
                throw new HttpsError('invalid-argument', 'Escolha modelos do catálogo do órgão (Painel Administrativo › Inteligência artificial › Modelos).');
            }
        }
        if ((p.tribunal_ia as any)?.jurimetria_fechamento?.ativo === true && !cfg.jurimetria_fechamento.ativo) {
            throw new HttpsError('invalid-argument', 'Para ligar a sugestão por IA, escolha ao menos um modelo.');
        }
        await labRef.set({ tribunal_ia: { ...cfg, atualizado_em: FieldValue.serverTimestamp(), atualizado_por: nome } }, { merge: true });
        await auditar('LABORATORIO_TRIBUNAL_IA', { jurimetria_fechamento: cfg.jurimetria_fechamento });
        return { success: true, config: cfg };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
