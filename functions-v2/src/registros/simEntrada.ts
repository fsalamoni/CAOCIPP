import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { vinculoBloqueado } from '../shared/vinculo';
import { hasAnyOrgPermission } from '../shared/permissions';
import { PERMISSOES_CONFIGURAR } from '../shared/computadores';
import { lerFlags, modulosAtivos } from '../shared/modulos';
import { MODULOS_PGEA, normalizarNumeroPgea } from '../shared/registrosPgea';
import { iaDoOrgao } from '../shared/laboratorio';
import * as SG from '../shared/labSeguranca';
import { aprenderNomes } from '../shared/servicosDocumento';
import {
    LIMITES, SISTEMA_IA, Tarefa, configSim, deArquivo, documentosParaLer, foraDaEntrada, lerProcedimento,
    lerRespostaIA, lerTarefas, materiasDoOrgao, paraExportar, pedidoIA, proporCampos,
} from '../shared/simEntrada';

/**
 * simEntrada — Entrada do SIM (docs/ENTRADA_SIM.md). A tela do SIGO conduz: a extensão do navegador lê
 * o SIM com o login da pessoa e entrega TEXTO (lista de tarefas, página do PGEA, documentos baixados);
 * aqui sai a conferência com Consultas/Expedientes e a proposta de cadastro, por regra, e, se o órgão
 * ligou, a segunda opinião da IA. Nada é gravado em Consultas ou Expedientes: a pessoa revisa e grava
 * pelo formulário normal. Só fica gravado a configuração do órgão e a lista de PGEAs que ela pôs de lado.
 */
type Pedido = { organizationId?: string; action?: string } & Record<string, any>;
const COL_IGNORADOS = 'simEntradaIgnorados';

const texto = (v: unknown, max: number = LIMITES.texto) => String(v ?? '').slice(0, max);

/** Tarefa vinda da tela (lida antes por `tarefas`), limpa. */
function tarefaDe(v: any): Tarefa {
    const s = (x: unknown, m: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, m);
    const t = {
        numero: s(v?.numero, 40), descricao: s(v?.descricao, 400), tarefa: s(v?.tarefa, 120), origem: s(v?.origem, 300),
        grupo: s(v?.grupo, 200), escaninho: s(v?.escaninho, 200), desde: /^\d{4}-\d{2}-\d{2}$/.test(s(v?.desde, 10)) ? s(v?.desde, 10) : '', situacao: s(v?.situacao, 60),
    };
    if (!/^\d{3,5}\.\d{3}\.\d{3}\/\d{4}$/.test(t.numero)) throw new HttpsError('invalid-argument', 'Número do PGEA inválido.');
    return t;
}

/** Textos dos documentos baixados pela extensão (ou do PDF enviado), juntos e com o nome de cada um. */
function textosDe(v: unknown): string {
    const docs = Array.isArray(v) ? v.slice(0, 12) : [];
    return docs.map((d: any) => `### ${String(d?.nome ?? 'Documento').slice(0, 120)}\n${texto(d?.texto, 200_000)}`)
        .join('\n\n').slice(0, LIMITES.texto);
}

export const simEntrada = onCall<Pedido>({ region: REGION, memory: '512MiB', timeoutSeconds: 120 }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre no SIGO para continuar.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!/^[\w-]{1,128}$/.test(orgId)) throw new HttpsError('invalid-argument', 'organizationId é obrigatório.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const vinc = await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get();
    if (!vinc.exists || vinculoBloqueado(vinc.data())) throw new HttpsError('permission-denied', 'Você não é membro deste órgão.');
    const nome = String(request.auth.token.name || vinc.data()?.user_name || 'Usuário').slice(0, 120);
    const [orgSnap, flags] = await Promise.all([db.collection('organizations').doc(orgId).get(), lerFlags(db)]);
    if (!orgSnap.exists) throw new HttpsError('not-found', 'Órgão não encontrado.');
    const org = orgSnap.data() as Record<string, any>;
    const cfg = configSim(org.simEntrada);
    const materias = materiasDoOrgao(org);
    const ativos = modulosAtivos(org, flags);
    const podeConfigurar = hasAnyOrgPermission(vinc.data() as any, PERMISSOES_CONFIGURAR);
    const iaLigada = cfg.ia.ativo && iaDoOrgao(org).ativo;
    const auditar = (action: string, details: Record<string, unknown>) => db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action, details, timestamp: FieldValue.serverTimestamp(),
    });

    if (p.action === 'config') {
        let modelos: unknown[] = [];
        if (podeConfigurar) {
            const { modelosDoOrgao } = await import('../laboratorio/motor');
            modelos = (await modelosDoOrgao(db, orgId).catch(() => []))
                .filter((m) => (m.capacidades || ['texto']).includes('texto'))
                .map((m) => ({ provedor: m.provedor, provedor_nome: m.provedor_nome, id: m.id, nome: m.nome || m.id }));
        }
        return {
            config: cfg, materias, pode_configurar: podeConfigurar, ia: iaLigada, ia_do_orgao: iaDoOrgao(org).ativo,
            modulos: { consultas: ativos.consultas, expedientes: ativos.expedientes }, modelos,
            exportar: paraExportar(cfg),
        };
    }

    if (p.action === 'salvar_config') {
        if (!podeConfigurar) throw new HttpsError('permission-denied', 'Só quem configura computadores e integrações do órgão pode mudar a Entrada do SIM.');
        // Arquivo exportado (deste ou de outro órgão): mantém o liga/desliga e a IA daqui.
        let nova;
        try { nova = p.arquivo ? deArquivo(p.arquivo, cfg) : configSim(p.config); } catch (e) { throw new HttpsError('invalid-argument', (e as Error).message); }
        if (nova.ia.ativo) {
            const { modelosDoOrgao } = await import('../laboratorio/motor');
            const catalogo = await modelosDoOrgao(db, orgId);
            for (const e of nova.ia.modelos) {
                if (!catalogo.some((m) => m.provedor === e.provedor && m.id === e.modelo)) {
                    throw new HttpsError('invalid-argument', 'Escolha modelos do catálogo do órgão (Painel Administrativo › Inteligência artificial › Modelos).');
                }
            }
        }
        await db.collection('organizations').doc(orgId).update({ simEntrada: { ...nova, atualizado_por: nome, atualizado_em: FieldValue.serverTimestamp() } });
        await auditar('SIM_ENTRADA_CONFIG', { ativo: nova.ativo, ia: nova.ia.ativo });
        return { success: true, config: nova };
    }

    // ---- daqui em diante: o uso (a configuração precisa estar ligada)
    if (!cfg.ativo) throw new HttpsError('failed-precondition', 'A Entrada do SIM está desligada neste órgão (Painel Administrativo › Computadores do órgão › Entrada do SIM).');
    if (!ativos.consultas && !ativos.expedientes) throw new HttpsError('failed-precondition', 'Consultas e Expedientes estão desligados neste órgão.');

    // Leitura pelo Conector de PC: a tela põe o pedido na fila do computador escolhido e busca a resposta (simPC.ts).
    if (p.action === 'computadores' || p.action === 'pc_pedir' || p.action === 'pc_resposta') {
        const { pelaTela } = await import('./simPC');
        return pelaTela(db, { orgId, uid, cfg }, p);
    }

    // Lista de tarefas: separa o que já está no SIGO (em qualquer dos dois), o que fica de fora e o que é novo.
    if (p.action === 'tarefas') {
        const tarefas = lerTarefas(texto(p.texto)).slice(0, 500);
        const existentes = new Map<string, Array<{ modulo: string; id: string }>>();
        await Promise.all((['consultas', 'expedientes'] as const).map(async (m) => {
            const { colecao, campoNumero } = MODULOS_PGEA[m];
            // ponytail: lê o nº de todos os registros do órgão (como verificarNumeroPgea); gravar o nº normalizado se passar de dezenas de milhares.
            const snap = await db.collection(colecao).where('organization_id', '==', orgId).select(campoNumero).get();
            for (const d of snap.docs) {
                const k = normalizarNumeroPgea(d.get(campoNumero));
                if (k) existentes.set(k, [...(existentes.get(k) || []), { modulo: m, id: d.id }]);
            }
        }));
        const ign = await db.collection(COL_IGNORADOS).where('organization_id', '==', orgId).select('numero_norm', 'por', 'em').get();
        const ignorados = new Map(ign.docs.map((d) => [String(d.get('numero_norm')), { por: String(d.get('por') || ''), em: String(d.get('em') || '') }]));
        return {
            tarefas: tarefas.map((t) => {
                const k = normalizarNumeroPgea(t.numero);
                const reg = existentes.get(k) || [];
                const fora = foraDaEntrada(t, cfg);
                const de = ignorados.get(k);
                return { ...t, registros: reg, situacao_sigo: reg.length ? 'registrado' : de ? 'ignorado' : fora ? 'fora' : 'novo', motivo: de ? `Posto de lado por ${de.por}.` : fora };
            }),
        };
    }

    // Página do PGEA lida: quais documentos a extensão deve baixar (só do SIM configurado).
    if (p.action === 'plano') {
        const proc = lerProcedimento(texto(p.html, 3_000_000));
        return {
            documentos: documentosParaLer(proc, cfg), max_paginas: cfg.documentos.maxPaginas,
            procedimento: { titulo: proc.titulo, eventos: proc.eventos.length, sujeitos: proc.sujeitos.length },
        };
    }

    if (p.action === 'analisar' || p.action === 'sugerir') {
        const t = tarefaDe(p.tarefa);
        const proc = p.html ? lerProcedimento(texto(p.html, 3_000_000)) : null;
        if (proc && !t.descricao) t.descricao = proc.titulo;
        const docs = textosDe(p.documentos);
        if (p.action === 'analisar') {
            const proposta = proporCampos(t, docs, cfg, materias, proc);
            if (proc && !proc.eventos.length) proposta.avisos.push('A página do PGEA não trouxe a lista de eventos (o SIM mudou ou a página não terminou de carregar).');
            return { proposta, sistema: cfg.sistemaExpediente };
        }
        // Segunda opinião da IA: texto pseudonimizado, dado sensível, só valores das listas voltam.
        if (!iaLigada) throw new HttpsError('failed-precondition', 'A IA da Entrada do SIM está desligada (Painel Administrativo › Computadores do órgão › Entrada do SIM).');
        const cab = proc ? `Título: ${proc.titulo}\nClasse / assunto: ${proc.classeAssunto}\nSujeitos: ${proc.sujeitos.map((s) => `${s.nome} (${s.tipo})`).join('; ')}\n\n` : '';
        const pedido = pedidoIA(t, cab + docs, materias);
        const pseud = SG.novosPseudonimos();
        await aprenderNomes(pseud, [pedido]).catch(() => undefined);
        const conteudo = SG.pseudonimizar(pedido, pseud);
        const { executarIA, Recusa } = await import('../laboratorio/motor');
        const { ErroIA } = await import('../laboratorio/ia');
        const { comTarefa } = await import('../laboratorio/tarefasAcao');
        let ultimo: unknown = null;
        for (const m of cfg.ia.modelos) {
            try {
                const r = await comTarefa(db, 'sim_entrada', { organization_id: orgId, uid, por: nome, nome: `IA na entrada do SIM (${t.numero})`, etapa: 'A IA está lendo o PGEA', abre: { tipo: 'secao', secao: 'sim' } }, () => executarIA(db, {
                    orgId, uid, nome, finalidade: 'sim_entrada', sensivel: true, provedor: m.provedor, modelo: m.modelo,
                    sistema: SISTEMA_IA, mensagens: [{ role: 'user', content: conteudo }], max_tokens: 900, json: true, temperatura: 0,
                }));
                const sugestao = lerRespostaIA(SG.restaurar(r.texto, pseud), materias);
                await auditar('SIM_ENTRADA_IA', { numero: t.numero, modelo: m.modelo, tipo: sugestao.tipo, custo_brl: +r.custo_brl.toFixed(6) });
                return { sugestao: { ...sugestao, modelo: m.modelo } };
            } catch (e) {
                ultimo = e;
                if (e instanceof ErroIA && e.temporario) continue;
                break;
            }
        }
        if (ultimo instanceof Recusa || ultimo instanceof ErroIA) throw new HttpsError('failed-precondition', (ultimo as Error).message);
        throw ultimo;
    }

    // Pôr de lado (ou trazer de volta) um PGEA que não vai virar registro.
    if (p.action === 'ignorar') {
        const numero = String(p.numero || '').trim().slice(0, 40);
        const k = normalizarNumeroPgea(numero);
        if (!k) throw new HttpsError('invalid-argument', 'Número do PGEA inválido.');
        const ref = db.collection(COL_IGNORADOS).doc(`${orgId}_${k}`);
        if (p.ignorar === false) await ref.delete();
        else await ref.set({ organization_id: orgId, numero, numero_norm: k, por: nome, uid, em: new Date().toISOString().slice(0, 10) });
        await auditar('SIM_ENTRADA_IGNORAR', { numero, ignorar: p.ignorar !== false });
        return { success: true };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});
