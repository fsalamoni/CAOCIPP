import * as admin from '../shared/admin';
import { createHash } from 'crypto';
import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { REGION } from '../platform/helpers';
import { comRegistro } from '../shared/rotinas';
import { hasAnyOrgPermission, hasOrgPermission, PERMISSOES_ASSISTENTE } from '../shared/permissions';
import { historyEntryId } from '../shared/history';
import { labDoOrgao } from '../shared/laboratorio';
import { capaDe, numeroDe, restrito } from '../shared/labFontes';
import { mesDe, residenciaDe } from '../shared/labProvedores';
import * as A from '../shared/labAssistente';
import * as AP from '../shared/labApoio';
import * as M from '../shared/labApoioMotor';
import * as AG from '../shared/labApoioAgentes';
import * as T from '../shared/labApoioTriagem';
import * as CH from '../shared/labChecagem';
import * as CF from '../shared/labConferencia';
import * as AV from '../shared/labAvaliacao';
import * as SG from '../shared/labSeguranca';
import { aprenderNomes } from '../shared/servicosDocumento';
import { Recusa, RecusaResidencia, bloqueioDoOrgao, executarIA } from './motor';
import { ErroIA, Mensagem } from './ia';
import { Pessoa, leitorDoAcervo } from './acervo';
import { COL_DOCS, textoGuardado } from './acervoDados';
import { textoDoDocumento } from './fontes';
import { lerConfigAssistente, motivoUso } from './assistente';
import { tarefaDaAcao } from './tarefasAcao';
import { avisosLegislacao } from './ferramentas';

/**
 * Motor da análise preliminar (função reservada; docs/ANALISE_PRELIMINAR.md, etapa 2).
 *
 * Uma análise é `labApoio/{id}` (só Functions leem e gravam; sem regra, fechada ao navegador). Os passos
 * (M.PASSOS) rodam em ordem; a saída de cada um fica em `labApoio/{id}/saidas/{passo}` e `passo` guarda o
 * próximo. Assim a análise retoma de onde parou: a tela chama `rodar` (até ~9 min) e, se a tela fechar ou o
 * prazo acabar, a rotina `laboratorioFilaApoio` (a cada 5 min) continua.
 *
 * Toda chamada de IA passa por executarIA em nome de quem pediu (orçamento do órgão e cota da pessoa), com o
 * modelo reserva do assistente, a pseudonimização e a regra de tratamento no Brasil do órgão.
 */

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

export const COL_APOIO = 'labApoio';
export const COL_APOIO_MES = 'labApoioMes';
/** T8: fichas guardadas (TTL do Firestore em `expira_em`). */
export const COL_APOIO_CACHE = 'labApoioCache';
/** Rodando sem pulso há mais que isso: a function caiu; volta para a fila. */
const PRAZO_PULSO_MS = 12 * 60_000;
const MAX_LEITURA = 12_000;
const MAX_ESTILO = 3_000;
const MAX_ANEXO = 40_000;

const PESQUISA_VAZIA: Partial<Record<M.Passo, Dados>> = { semelhantes: { itens: [] }, fichas: { fichas: [] }, outros: { itens: [] }, questoes: { questoes: [] } };

const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Etapa 8: o perfil do módulo da análise (Consultas nas análises antigas). */
const perfilDe = (a: Dados) => AP.PERFIL_MODULO[a.modulo as AP.ModuloApoio] ?? AP.PERFIL_MODULO.processes;

/** Parou por teto (da análise ou do mês): a pesquisa encerra e a minuta é escrita com o que há. */
class Teto extends Error { constructor(m: string, readonly doMes: boolean) { super(m); } }
/** A análise não pode seguir agora (concessão revogada, órgão bloqueado, pessoa sem acesso): fica "parada". */
class Parada extends Error {}
/** Triagem: a leitura não acabou no prazo desta rodada; volta para a fila no mesmo passo (o que foi lido fica). */
class Continua extends Error {}
/** Margem antes do prazo para não começar um lote de leitura que não termina a tempo. */
const MARGEM_LEITURA_MS = 150_000;
const ehTriagem = (a: Dados) => a.pedido?.tipo === 'triagem';
const nomeDaAnalise = (a: Dados) => (ehTriagem(a) ? 'Triagem' : 'Análise preliminar');

/** Resumo da análise no registro (o selo do Painel e da ficha). Não mexe em `updated_at`. */
export async function seloNoRegistro(db: Db, a: Dados, id: string, status: string, passo: number, detalhe = '') {
    if (a.ensaio) return; // ensaio (etapa 7): não aparece na consulta
    // 6.68: o mesmo andamento vai para a barra "IA" de quem pediu a análise.
    const passos = M.passosDe(a.pedido?.tipo);
    const nomePasso = M.NOME_PASSO[M.nomeDoPasso(a.pedido?.tipo, passo)];
    await tarefaDaAcao(db, `apoio_${id}`, {
        organization_id: String(a.organization_id), uid: String(a.por || ''), por: String(a.por_nome || ''), tipo: 'apoio',
        nome: `${nomeDaAnalise(a)}${a.numero ? ` ${a.numero}` : ''}`, total: passos.length, feitos: passo,
        etapa: `${status === 'na_fila' ? 'Na fila: ' : ''}${nomePasso}${detalhe ? ` (${detalhe})` : ''}`, abre: { tipo: 'registro', modulo: String(a.modulo), id: String(a.registro_id || ''), analise: id },
        ...(status === 'concluida' || status === 'concluida_aviso' ? { fim: 'ok' as const } : status === 'erro' ? { fim: 'erro' as const, motivo: String(a.erro || a.ultimo_erro || '') } : status === 'parada' || status === 'cancelada' ? { fim: 'parada' as const } : {}),
        nova: status === 'na_fila' && !a.iniciado_em,
    });
    await db.collection(a.modulo).doc(a.registro_id).update({
        ia_analise: { id, status, versao: a.versao, passo: M.nomeDoPasso(a.pedido?.tipo, passo), total: passos.length, tipo: ehTriagem(a) ? 'triagem' : 'parecer', em: FieldValue.serverTimestamp() },
    }).catch(() => undefined);
}

/** Linha no histórico do registro (activity_log e subcoleção history), como os outros eventos. */
export async function historicoDoRegistro(db: Db, a: Dados, uid: string, nome: string, acao: string) {
    if (a.ensaio) return;
    const agora = new Date();
    const iso = agora.toISOString();
    const entrada = { date: iso.slice(0, 10), time: agora.toTimeString().split(' ')[0], user_id: uid, user_name: nome, action: acao, timestamp: iso };
    const ref = db.collection(a.modulo).doc(a.registro_id);
    try {
        await ref.update({ activity_log: FieldValue.arrayUnion(entrada) });
        await ref.collection('history').doc(historyEntryId(entrada)).set({ ...entrada, created_at: FieldValue.serverTimestamp() });
    } catch (e) { console.error('apoio: histórico', a.registro_id, e); }
}

async function avisar(db: Db, a: Dados, uids: string[], title: string, message: string) {
    const lote = db.batch();
    for (const u of [...new Set(uids.filter(Boolean))]) {
        lote.set(db.collection('notifications').doc(), {
            user_id: u, type: 'analise_preliminar', title, message, organization_id: a.organization_id,
            entity_type: perfilDe(a).entidade, entity_id: a.registro_id, read: false, created_at: FieldValue.serverTimestamp(),
        });
    }
    await lote.commit().catch((e) => console.error('apoio: aviso', e));
}

async function auditar(db: Db, a: Dados, id: string, action: string, details: Dados = {}) {
    await db.collection('auditLogs').add({
        organization_id: a.organization_id, user_id: a.por, user_name: a.por_nome, action,
        details: { analise: id, registro: a.registro_id, versao: a.versao, ...details }, timestamp: FieldValue.serverTimestamp(),
    }).catch(() => undefined);
}

/** Fecha a análise: status final, selo, histórico, sino e auditoria. */
async function fechar(db: Db, ref: admin.firestore.DocumentReference, a: Dados, status: M.StatusApoio, extra: Dados, passo: number) {
    await ref.update({ status, pulso: FieldValue.delete(), concluido_em: FieldValue.serverTimestamp(), ...extra });
    // Ensaio: sem selo, histórico nem sino na consulta; só a auditoria.
    if (a.ensaio) return auditar(db, a, ref.id, 'ANALISE_PRELIMINAR_ENSAIO', { status, custo_brl: extra.custo_brl ?? a.custo_brl, nota: (await ref.get()).data()?.ensaio_resultado?.nota ?? null });
    await seloNoRegistro(db, a, ref.id, status, passo);
    const num = a.numero ? ` ${a.numero}` : '';
    const resp = String((await db.collection(a.modulo).doc(a.registro_id).get()).data()?.responsible_user_id || '');
    if (status === 'concluida' || status === 'concluida_aviso') {
        await historicoDoRegistro(db, a, a.por, a.por_nome, `${ehTriagem(a) ? 'Triagem' : 'Análise preliminar'} do assistente concluída (versão ${a.versao})`);
        await avisar(db, a, [a.por, resp], `${nomeDaAnalise(a)} pronta`, `A ${ehTriagem(a) ? 'triagem' : 'análise preliminar'} ${perfilDe(a).da}${num} está pronta${status === 'concluida_aviso' ? ', com avisos' : ''}.`);
        await auditar(db, a, ref.id, 'ANALISE_PRELIMINAR_CONCLUIDA', { status, custo_brl: extra.custo_brl ?? a.custo_brl });
    } else if (status === 'parada' || status === 'erro') {
        await avisar(db, a, [a.por], status === 'erro' ? 'Análise preliminar com erro' : 'Análise preliminar parada', `${maiuscula(perfilDe(a).singular)}${num}: ${String(extra.erro || extra.motivo || '').slice(0, 300)}`);
        await auditar(db, a, ref.id, 'ANALISE_PRELIMINAR_FALHOU', { status, motivo: String(extra.erro || extra.motivo || '').slice(0, 300) });
    } else if (status === 'cancelada') {
        await historicoDoRegistro(db, a, a.por, a.por_nome, `Análise preliminar do assistente cancelada (versão ${a.versao})`);
        await auditar(db, a, ref.id, 'ANALISE_PRELIMINAR_CANCELADA');
    }
}

/**
 * Roda (ou continua) a análise. Idempotente: só quem passa de `na_fila` para `rodando` (transação) executa.
 * `ate`: prazo em ms; perto dele, a análise volta para a fila com o passo seguinte gravado.
 */
export async function rodarApoio(db: Db, id: string, ate: number): Promise<string> {
    const ref = db.collection(COL_APOIO).doc(id);
    const assumiu = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        const d = s.data();
        if (d?.status !== 'na_fila' || (d.proxima_em?.toMillis?.() || 0) > Date.now()) return false;
        tx.update(ref, { status: 'rodando', pulso: FieldValue.serverTimestamp(), ...(d.iniciado_em ? {} : { iniciado_em: FieldValue.serverTimestamp() }) });
        return true;
    });
    if (!assumiu) return String((await ref.get()).data()?.status || 'desconhecido');

    const a = (await ref.get()).data()!;
    const orgId = String(a.organization_id);
    const perfil = perfilDe(a);
    let passo = Number(a.passo) || 0;
    let custo = Number(a.custo_brl) || 0;
    const avisos: string[] = Array.isArray(a.avisos) ? [...a.avisos] : [];
    // Avisos = falhou ou ficou incompleto (deixam a análise "concluída com avisos"). Observações = pontos de revisão
    // e informações do caminho, que não são falha (a tela mostra sem alarme).
    const observacoes: string[] = Array.isArray(a.observacoes) ? [...a.observacoes] : [];
    let parcial = a.parcial === true;
    const saidas = ref.collection('saidas');
    const lerSaida = async (p: M.Passo) => (await saidas.doc(p).get()).data() || {};

    try {
        // Conferências a cada rodada: a concessão, o módulo, o órgão e a pessoa podem ter mudado desde o pedido.
        const [platSnap, orgSnap, vincSnap, regSnap, labSnap, cfgAs] = await Promise.all([
            db.collection('platformConfig').doc('laboratorio').get(),
            db.collection('organizations').doc(orgId).get(),
            db.collection('userOrganizations').doc(`${a.por}_${orgId}`).get(),
            db.collection(a.modulo).doc(a.registro_id).get(),
            db.collection('labConfig').doc(orgId).get(),
            lerConfigAssistente(db, orgId),
        ]);
        const labDoc = labSnap.data() || {};
        const cfg = AP.configApoio(labDoc.apoio);
        if (!regSnap.exists || regSnap.data()?.organization_id !== orgId) {
            await fechar(db, ref, a, 'cancelada', { motivo: 'A consulta foi excluída.' }, passo);
            return 'cancelada';
        }
        if (!AP.apoioConcedido(platSnap.data()?.reservadas, orgId) || !cfg.modulos[a.modulo as AP.ModuloApoio]?.ligado) throw new Parada('Pausada pela administração: a análise preliminar foi desligada neste órgão.');
        const { motivo } = await bloqueioDoOrgao(db, orgId);
        const vinculo = vincSnap.data();
        const impedimento = motivo || await motivoUso(db, orgId, orgSnap.data() || {}, vinculo);
        if (impedimento) throw new Parada(impedimento);
        if (!labDoOrgao(orgSnap.data() || {}).acervo.ativo) throw new Parada('O Acervo está desligado neste órgão.');
        if (!A.pronto(cfgAs)) throw new Parada('O assistente não está configurado: faltam os modelos do orquestrador e do redator (Painel Administrativo › Assistente).');

        const pedido = a.pedido as M.PedidoApoio;
        const peca = AG.pecaEmUso(cfg.motor, a.modulo as AP.ModuloApoio);
        const teto = Number(a.teto_brl) || cfg.teto_analise_brl;
        const refMes = db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`);
        const eu: Pessoa = {
            uid: a.por, nome: a.por_nome,
            curador: hasOrgPermission(vinculo as never, 'acervo_curar'),
            enviar: hasOrgPermission(vinculo as never, 'acervo_enviar'),
            configurar: hasAnyOrgPermission(vinculo as never, PERMISSOES_ASSISTENTE),
        };
        const sensivel = residenciaDe(labDoc.residencia?.modo) === 'sensivel' && a.restrita === true;
        const pseud = cfgAs.pseudonimizar ? SG.novosPseudonimos() : null;
        const ps = (t: string) => (pseud ? SG.pseudonimizar(t, pseud) : t);

        /** Uma chamada com o modelo reserva do papel; confere o teto antes. `pesquisa`: passo que pode ser cortado. */
        // Rodada 2: quem chama é um agente do catálogo (papel, temperatura e limite de saída dele; instruções e lições do
        // órgão). `estavel`: contexto igual em várias chamadas (as fontes), no fim das instruções para o cache do provedor.
        const chamar = async (agente: AG.AgenteApoioId, finalidade: M.Passo, sistemaBase: string, conteudo: string, pesquisa: boolean, estavel = ''): Promise<string> => {
            const { papel, max_tokens, json } = AG.agenteApoio(agente);
            const sistema = [AG.comAjustes(sistemaBase, cfg.motor, agente), estavel].filter(Boolean).join('\n\n');
            const temperatura = AG.temperaturaDe(cfg.motor, agente);
            const mes = Number((await refMes.get()).data()?.custo_brl) || 0;
            if (mes >= cfg.teto_mes_brl) throw new Teto(`O teto do mês da análise preliminar (${brl(cfg.teto_mes_brl)}) foi atingido.`, true);
            if (custo >= (pesquisa ? teto * (1 - M.RESERVA_MINUTA) : teto)) throw new Teto(`O teto desta análise (${brl(teto)}) foi atingido.`, false);
            const reserva: A.Papel = papel === 'pesquisador' || papel === 'critico' ? 'orquestrador' : 'redator';
            const lista = cfgAs.modelos[papel].length ? cfgAs.modelos[papel] : cfgAs.modelos[reserva];
            await aprenderNomes(pseud, [conteudo, sistema]);
            const mensagens: Mensagem[] = [{ role: 'user', content: ps(conteudo) }];
            // 14/12/2026: a data de hoje vai em toda chamada (sem ela o modelo tomava datas de 2026 como "futuras" e
            // apontava erro material que não existe).
            const sistemaFinal = ps([AP.notaDoModulo(a.modulo), AG.notaDaData(), sistema].filter(Boolean).join('\n\n'));
            let vazio = '';
            for (let i = 0; i < lista.length; i++) {
                const m = lista[i];
                try {
                    // Resposta cortada no limite de saída (ou vazia: modelo que raciocina gasta o limite pensando) é
                    // pedida de novo com o dobro do limite, até AG.MAX_SAIDA; o que veio cortado não vira minuta nem JSON quebrado.
                    let limite = max_tokens;
                    for (;;) {
                        const r = await executarIA(db, { orgId, uid: a.por, nome: a.por_nome, finalidade: `analise_preliminar:${finalidade}`, provedor: m.provedor, modelo: m.modelo, sistema: sistemaFinal, mensagens, max_tokens: limite, json, temperatura, sensivel });
                        custo += r.custo_brl;
                        await refMes.set({ organization_id: orgId, custo_brl: FieldValue.increment(r.custo_brl), analises: FieldValue.increment(0) }, { merge: true });
                        await ref.update({ custo_brl: +custo.toFixed(6), pulso: FieldValue.serverTimestamp() });
                        const prox = AG.novoLimite(r, limite);
                        if (prox && custo < teto) { limite = prox; continue; }
                        if (r.texto.trim()) {
                            if (r.cortada) avisos.push(`A resposta do passo "${finalidade}" chegou ao limite de saída do modelo (${limite.toLocaleString('pt-BR')} tokens) e pode ter ficado incompleta.`);
                            return pseud ? SG.restaurar(r.texto, pseud) : r.texto;
                        }
                        vazio = `O modelo ${m.modelo} não devolveu texto no passo "${finalidade}"${r.cortada ? ' (gastou todo o limite de saída sem escrever)' : ''}.`;
                        break;
                    }
                } catch (e) {
                    if ((e instanceof ErroIA && e.temporario) || e instanceof RecusaResidencia) { if (i < lista.length - 1) continue; }
                    throw e;
                }
            }
            throw new ErroIA(vazio ? `${vazio} Troque o modelo desse papel em Painel Administrativo › Inteligência artificial › Modelos ou peça de novo.` : 'Nenhum modelo configurado para esta tarefa.', false);
        };

        const leitor = leitorDoAcervo(db, orgId, vinculo!, eu, {});
        /**
         * T6: só entra o que todo o grupo que vê a análise pode ver: documento do acervo aberto ao órgão. Restrito ou
         * para pessoas escolhidas, só com a marcação expressa de quem pede (a análise então já é restrita).
         * "Não enviar à IA" nunca entra.
         */
        // Item de fonte interna (modo "fonte") segue o acesso do módulo: Consultas, Expedientes e Parcerias o órgão
        // inteiro lê (a restrição da consulta é conferida à parte); o Processo Eletrônico depende de lotação e sigilo.
        const entraNoGrupo = (d: Dados) => !d.sem_ia && (pedido.incluir_restritos === true
            || (d.acesso?.modo || 'orgao') === 'orgao' || (d.acesso?.modo === 'fonte' && d.fonte?.modulo !== 'pe'));
        /** Texto guardado de um documento do acervo, com [p. N], se a pessoa o vê e ele pode ir à IA. */
        const lerDoc = async (docId: string, max: number): Promise<{ titulo: string; texto: string } | null> => {
            const s = await db.collection(COL_DOCS).doc(docId).get();
            const d = s.data();
            if (!d || d.organization_id !== orgId || d.excluido || !entraNoGrupo(d)) return null;
            await leitor.conferirFontes([{ id: s.id, d }]);
            if (!leitor.ve(s.id, d)) return null;
            const t = await textoGuardado(d.arquivo).catch(() => null);
            const texto = t ? t.paginas.map((p) => `[p. ${p.n}]\n${p.blocos.map((b) => b.texto).join('\n\n')}`).join('\n\n') : String(d.inicio || '');
            return { titulo: String(d.titulo || 'Documento'), texto: texto.slice(0, max) };
        };

        const passos: Record<M.Passo, () => Promise<Dados>> = {
            preparo: async () => {
                const d = regSnap.data() || {};
                // Anexos escolhidos no pedido: documentos do próprio registro (papel "anexo"), lidos agora. Na triagem o
                // texto não fica guardado aqui (pode ter centenas de páginas): a leitura relê o documento inteiro.
                const anexos: Array<{ id: string; titulo: string; texto?: string; paginas?: number; caracteres?: number }> = [];
                for (const docId of pedido.anexos || []) {
                    const s = await regSnap.ref.collection('documentos').doc(docId).get();
                    const x = s.data();
                    if (!x || x.papel !== 'anexo' || x.excluido) { avisos.push(`Um documento anexado ao pedido não está mais ${perfil.nesta} e ficou de fora.`); continue; }
                    const t = await textoDoDocumento(x).catch(() => null);
                    const texto = t ? t.paginas.map((p) => p.blocos.map((b) => b.texto).join('\n')).join('\n') : '';
                    const titulo = String(x.titulo || x.nome_arquivo || 'Anexo').slice(0, 200);
                    if (!texto.trim()) { avisos.push(`O anexo "${titulo}" não tem texto lido (imagem ou arquivo sem texto) e ficou de fora.`); continue; }
                    if (ehTriagem(a)) { anexos.push({ id: s.id, titulo, paginas: t!.paginas.length, caracteres: texto.length }); continue; }
                    if (texto.length > MAX_ANEXO) (pedido.triagem_de ? observacoes : avisos).push(`O anexo "${titulo}" é longo: o assistente leu os primeiros ${MAX_ANEXO.toLocaleString('pt-BR')} caracteres (de ${texto.length.toLocaleString('pt-BR')})${pedido.triagem_de ? '; a triagem, que leu o documento inteiro, entra como base' : ''}. O documento inteiro segue guardado ${perfil.nesta}.`);
                    anexos.push({ id: s.id, titulo, texto: texto.slice(0, MAX_ANEXO) });
                }
                if (ehTriagem(a) && !anexos.length) throw new Parada('Nenhum documento anexado tem texto para a triagem ler.');
                // Parecer começado de uma triagem: o enquadramento e o relatório entram como o primeiro anexo.
                let roteiro: M.Roteiro | null = null;
                if (pedido.triagem_de) {
                    const t = await triagemBase(pedido.triagem_de);
                    if (t) {
                        anexos.unshift({ id: `triagem_${pedido.triagem_de}`, titulo: 'Triagem desta consulta (relatório do assistente, com o enquadramento)', texto: t.texto });
                        roteiro = M.roteiroDaTriagem(t.enq, pedido.questoes);
                    } else avisos.push('A triagem indicada no pedido não está mais disponível; o parecer seguiu sem ela.');
                }
                return { consulta: capaDe(perfil.fonte, regSnap.id, d).slice(0, 6000), restrita: restrito(perfil.fonte, d), anexos, roteiro };
            },
            leitura: async () => {
                const docs = await anexosInteiros();
                const { partes, lidos, total, cortado } = T.partesDe(docs, cfg.triagem.max_caracteres);
                const notas = ref.collection('notas');
                let feitas = Number((await lerSaida('leitura_parcial' as M.Passo)).feitas) || 0;
                let tetoMsg = '';
                // Três partes por vez; cada nota é guardada assim que sai (a leitura retoma de onde parou).
                // ponytail: num lote cortado pelo teto, as notas depois da primeira que faltou não são guardadas.
                while (feitas < partes.length && !tetoMsg) {
                    if (Date.now() > ate - MARGEM_LEITURA_MS) {
                        await saidas.doc('leitura_parcial').set({ feitas, total: partes.length, em: FieldValue.serverTimestamp() });
                        throw new Continua();
                    }
                    const lote = partes.slice(feitas, feitas + T.PARTES_EM_PARALELO);
                    const lidas = await Promise.all(lote.map(async (pt) => {
                        try {
                            return T.lerNotaLeitura(await chamar('leitor', 'leitura', T.SISTEMA_LEITURA, T.pedidoLeitura(pt, docs.length, pedido.contexto), true), pt);
                        } catch (x) {
                            if (x instanceof Teto && !x.doMes) { tetoMsg = x.message; return null; }
                            throw x;
                        }
                    }));
                    for (const n of lidas) {
                        if (!n) break;
                        await notas.doc(String(feitas).padStart(4, '0')).set(n);
                        feitas++;
                    }
                    await saidas.doc('leitura_parcial').set({ feitas, total: partes.length, em: FieldValue.serverTimestamp() });
                    await seloNoRegistro(db, a, id, 'rodando', passo, `${feitas} de ${partes.length} partes lidas`);
                }
                const limites: string[] = [];
                for (const c of cortado) limites.push(`O documento ${c.doc} ${c.ate ? `foi lido até a p. ${c.ate} (de ${c.de})` : 'não foi lido'}: passou do limite de leitura do órgão (${cfg.triagem.max_caracteres.toLocaleString('pt-BR')} caracteres, cerca de ${Math.round(cfg.triagem.max_caracteres / 2000)} páginas).`);
                if (tetoMsg) { parcial = true; limites.push(`${tetoMsg} A leitura parou em ${feitas} de ${partes.length} partes.`); }
                avisos.push(...limites);
                return { partes: partes.map((p) => ({ doc: p.doc, titulo: p.titulo, ini: p.ini, fim: p.fim })), lidas: feitas, caracteres: lidos, total, limites };
            },
            cruzamento: async () => {
                const c = T.cruzarListas(await notasLidas());
                return { cruzamento: T.cruzamentoCompacto(c), texto: T.blocoCruzamento(c) };
            },
            triagem: async () => {
                const { consulta } = await lerSaida('preparo');
                const { limites = [] } = await lerSaida('leitura');
                const { texto: cruz = '' } = await lerSaida('cruzamento');
                const notas = T.blocoNotas(await notasLidas());
                if (notas.cortado) avisos.push('As notas de leitura passaram do tamanho que vai ao relator e foram cortadas no fim.');
                const relatorio = (await chamar('triador', 'triagem', T.sistemaTriagem(T.normasEmUso(cfg.triagem)),
                    T.pedidoTriagem({ capa: String(consulta || ''), contexto: pedido.contexto, questoes: pedido.questoes, notas: notas.texto, cruzamento: String(cruz), cortes: limites }), false)).trim();
                return { relatorio, notas: notas.texto };
            },
            enquadramento: async () => {
                const { consulta } = await lerSaida('preparo');
                const { relatorio = '' } = await lerSaida('triagem');
                const pedidos = (await notasLidas()).flatMap((n) => n.pedidos_ao_orgao.map((x) => `- (doc. ${n.doc}${x.pagina ? `, p. ${x.pagina}` : ''}${x.literal ? ', confere com o texto' : ''}) "${x.trecho}"${x.quem ? ` — ${x.quem}` : ''}`));
                const sistemaEnq = T.sistemaEnquadramento(T.normasEmUso(cfg.triagem));
                const pedidoEnq = T.pedidoEnquadramento({ capa: String(consulta || ''), relatorio: String(relatorio), pedidos: pedidos.join('\n') });
                // Fora do formato, uma segunda chamada (mais curta); se ainda falhar, o enquadramento sai do próprio
                // relatório, sem IA (seção 2), para a tela sempre mostrar o caminho e as duas saídas.
                let enq = T.lerEnquadramento(await chamar('enquadrador', 'enquadramento', sistemaEnq, pedidoEnq, false));
                if (!enq) enq = T.lerEnquadramento(await chamar('enquadrador', 'enquadramento', sistemaEnq, `${pedidoEnq}\n\nATENÇÃO: a resposta anterior não veio como um objeto JSON válido. Responda SÓ o objeto JSON, compacto, com frases curtas.`, false));
                if (!enq) {
                    enq = T.enquadramentoDoRelatorio(String(relatorio));
                    observacoes.push('O enquadrador não respondeu no formato duas vezes: o enquadramento foi tirado do relatório (seção 2), com confiança baixa. Confira antes de decidir.');
                }
                // O pedido "copiado" tem de estar, palavra por palavra, nos documentos (a devolução o transcreve).
                const todo = (await anexosInteiros()).map((d) => d.paginas.map((p) => p.texto).join('\n')).join('\n');
                enq.pedido_confere = !!enq.pedido_literal && T.literal(enq.pedido_literal, todo);
                if (enq.pedido_literal && !enq.pedido_confere) observacoes.push('O pedido transcrito no enquadramento não foi achado palavra por palavra nos documentos: confira antes de usar.');
                return { enquadramento: enq, secao5: T.secao5(enq, String(orgSnap.data()?.name || 'órgão')), pode_devolver: T.podeDevolver(enq) };
            },
            entendimento: async () => {
                const { consulta, anexos = [] } = await lerSaida('preparo');
                return M.lerEntendimento(await chamar('entendimento', 'entendimento', M.SISTEMA_ENTENDIMENTO, M.pedidoEntendimento(String(consulta || ''), pedido, anexos), true), pedido);
            },
            semelhantes: async () => {
                const e = (await lerSaida('entendimento')) as M.Entendimento;
                const atual = regSnap.data() || {};
                // 1) Acervo (palavras + sentido, com o acesso de quem pede): a busca por palavras exige todas as palavras,
                // então uma busca pela frase toda e uma por matéria e por 2 palavras-chave. Cada busca é uma lista.
                const frases = [...new Set([M.consultaDeBusca(e, pedido.contexto), e.materia, ...e.palavras_chave.slice(0, 2)].filter(Boolean))];
                const listas: string[][] = [];
                const porAcervo = new Set<string>();
                for (const frase of frases) {
                    const r = await leitor.buscarHibrido(frase);
                    if (r.aviso) avisos.push(r.aviso);
                    const ids = [...new Set(r.itens.filter((it) => it.fonte?.modulo === perfil.fonte && entraNoGrupo(it)).map((it) => String(it.fonte!.registro_id)))];
                    ids.forEach((id) => porAcervo.add(id));
                    listas.push(ids);
                }
                // 2) Busca estruturada nos registros de Consultas do órgão (objeto e categoria da matéria), para achar a
                // consulta parecida mesmo fora do acervo ou com outras palavras.
                // ponytail: até 3.000 consultas lidas (só os campos da capa); acima disso, só as mais recentes.
                const termos = M.termosDe([e.materia, ...e.palavras_chave, atual[perfil.objeto]].join(' ')).slice(0, 20);
                const regs = await db.collection(a.modulo).where('organization_id', '==', orgId)
                    .select('organization_id', 'process_number', 'expediente_number', 'pgea', 'partnership_number', perfil.objeto, perfil.categoria, 'access_restriction', 'anonymized', perfil.entrada, 'created_at').limit(3000).get();
                const dados = new Map(regs.docs.map((s) => [s.id, s.data()]));
                listas.push(regs.docs.map((s) => ({ id: s.id, n: M.notaEstruturada(termos, String(s.data()[perfil.objeto] || ''), !!atual[perfil.categoria] && s.data()[perfil.categoria] === atual[perfil.categoria]) }))
                    .filter((x) => x.n >= 0.4).sort((x, y) => y.n - x.n).slice(0, 30).map((x) => x.id));
                // 3) Funde (RRF) e confere cada consulta: não a própria; restrita só com a marcação; dentro do período.
                const desde = cfg.periodo_anos ? `${new Date().getFullYear() - cfg.periodo_anos}-01-01` : '';
                const faltam = [...new Set(listas.flat())].filter((id) => !dados.has(id));
                for (let i = 0; i < faltam.length; i += 100) {
                    (await db.getAll(...faltam.slice(i, i + 100).map((id) => db.collection(a.modulo).doc(id)))).forEach((s) => s.exists && dados.set(s.id, s.data()!));
                }
                let restritasFora = 0;
                const candidatas = M.fundirListas(listas).filter(({ id }) => {
                    const d = dados.get(id);
                    if (!d || d.organization_id !== orgId || id === a.registro_id) return false;
                    if (restrito(perfil.fonte, d) && !pedido.incluir_restritos) { restritasFora++; return false; }
                    const ent = d[perfil.entrada];
                    const entrada = String((typeof ent === 'string' ? ent : ent?.toDate?.()?.toISOString?.()) || d.created_at?.toDate?.()?.toISOString?.() || '').slice(0, 10);
                    return !desde || !entrada || entrada >= desde;
                }).slice(0, AG.MAX_CANDIDATAS).map(({ id, nota }) => {
                    const d = dados.get(id)!;
                    const numero = numeroDe(perfil.fonte, d);
                    return { registro_id: id, numero: numero === 'sem número' ? '' : numero, titulo: String(d[perfil.objeto] || maiuscula(perfil.singular)).slice(0, 200), nota: +nota.toFixed(4), no_acervo: porAcervo.has(id), relacao: null as AG.Relacao | null };
                });
                // Memória das marcações: o que já foi marcado nas versões anteriores da análise deste registro.
                const marcas: Record<string, 'sim' | 'nao'> = {};
                if (!a.ensaio) {
                    const versoes = (await db.collection(COL_APOIO).where('organization_id', '==', orgId).where('registro_id', '==', a.registro_id).get()).docs
                        .filter((s) => s.id !== id && !s.data().ensaio && (s.data().modulo || 'processes') === a.modulo)
                        .sort((x, y) => (Number(x.data().versao) || 0) - (Number(y.data().versao) || 0));
                    for (const s of versoes) for (const [rid, m] of Object.entries((s.data().marcas || {}) as Record<string, Dados>)) {
                        if (m?.valor === 'sim' || m?.valor === 'nao') marcas[rid] = m.valor;
                    }
                }
                const marcadas = AG.aplicarMarcas(candidatas, marcas);
                let ordenadas = marcadas.lista;
                if (marcadas.tiradas) observacoes.push(`${marcadas.tiradas} ${perfil.singular}(s) marcada(s) "não pertinente" numa versão anterior ficaram de fora.`);
                // Reordenador: uma chamada barata sobre as capas decide quais candidatas merecem ficha (cada ficha lê o
                // registro inteiro). Sem resposta no formato, ou no teto, vale a ordem da busca.
                let reordenada = false;
                let descartadas = 0;
                if (cfg.motor.reordenar && ordenadas.length > 3) {
                    try {
                        const ano = (rid: string) => { const d = dados.get(rid)!; const ent = d[perfil.entrada]; return String((typeof ent === 'string' ? ent : ent?.toDate?.()?.toISOString?.()) || '').slice(0, 4); };
                        const t = await chamar('reordenador', 'semelhantes', AG.SISTEMA_REORDENADOR,
                            AG.pedidoReordenar(e.resumo, e.questoes, ordenadas.map((c, i) => ({ k: i + 1, numero: c.numero, titulo: c.titulo, categoria: String(dados.get(c.registro_id)?.[perfil.categoria] || ''), ano: ano(c.registro_id) }))), true);
                        const ordem = AG.lerOrdem(t, ordenadas.length);
                        if (ordem) {
                            const nova = ordem.map((o) => ({ ...ordenadas[o.k - 1], relacao: o.relacao }));
                            // O que alguém marcou "pertinente" fica, mesmo que o reordenador diga que não tem relação.
                            const fica = nova.filter((c) => c.relacao !== 'nenhuma' || marcas[c.registro_id] === 'sim');
                            descartadas = nova.length - fica.length;
                            ordenadas = [...fica.filter((c) => marcas[c.registro_id] === 'sim'), ...fica.filter((c) => marcas[c.registro_id] !== 'sim')];
                            reordenada = true;
                        }
                    } catch (x) {
                        if (!(x instanceof Teto) || x.doMes) throw x;
                    }
                }
                const lista = ordenadas.slice(0, cfg.max_semelhantes);
                if (restritasFora) observacoes.push(`${restritasFora} consulta(s) parecida(s) com restrição de acesso ficaram de fora (sem a marcação "incluir restritos").`);
                if (!lista.length) observacoes.push(`Não achei ${perfil.plural} anteriores semelhantes.`);
                return { itens: lista, candidatas: candidatas.length, reordenada, descartadas, fixadas: marcadas.fixadas, tiradas: marcadas.tiradas };
            },
            fichas: async () => {
                const e = (await lerSaida('entendimento')) as M.Entendimento;
                const { itens = [] } = await lerSaida('semelhantes');
                const fichas: Dados[] = [];
                let fichasDoCache = 0;
                type Item = { registro_id: string; numero: string; titulo: string };
                /** A ficha de um registro: `null` = ficou de fora; `teto` = o teto da análise chegou antes dela. */
                const fichar = async (g: Item): Promise<Dados | null | 'teto'> => {
                    // Lê a capa e os documentos da consulta que estão no acervo (o parecer aprovado é o que mais importa).
                    const doAcervo = (await db.collection(COL_DOCS).where('organization_id', '==', orgId).where('fonte.registro_id', '==', g.registro_id).select('fonte', 'excluido', 'sem_ia').get())
                        .docs.filter((d) => d.data().fonte?.modulo === perfil.fonte && !d.data().excluido)
                        .sort((x, y) => Number(!!x.data().fonte?.documento_id) - Number(!!y.data().fonte?.documento_id));
                    const docs = doAcervo.slice(0, 4).map((d) => d.id);
                    // T9: o parecer aprovado desta consulta pode servir de modelo de estilo (lido de novo, com o acesso conferido).
                    const modelo_id = doAcervo.find((d) => !d.data().sem_ia && M.ehModeloDeEstilo(d.data().fonte))?.id ?? null;
                    const lidos = (await Promise.all(docs.map((d) => lerDoc(d, MAX_LEITURA / 2)))).filter(Boolean) as Array<{ titulo: string; texto: string }>;
                    // Fora do acervo (achada pela busca estruturada): a capa do registro, que todo membro do órgão lê.
                    if (!lidos.length) {
                        const s = await db.collection(a.modulo).doc(g.registro_id).get();
                        if (!s.exists || s.data()?.organization_id !== orgId) return null;
                        lidos.push({ titulo: `Capa ${perfil.da} ${g.numero}`, texto: capaDe(perfil.fonte, s.id, s.data()!).slice(0, 4000) });
                    }
                    const texto = lidos.map((l) => `## ${l.titulo}\n${l.texto}`).join('\n\n').slice(0, MAX_LEITURA);
                    let f: M.Ficha | null = null;
                    try {
                        // T8: a mesma consulta anterior, lida com o mesmo texto, para as mesmas questões e o mesmo modelo,
                        // reaproveita a ficha (retomar, nova versão, outra pessoa pedindo o mesmo). Validade de 90 dias.
                        const chave = createHash('sha256').update(JSON.stringify([orgId, g.registro_id, texto, e.resumo, e.questoes, cfgAs.modelos.pesquisador, cfgAs.modelos.orquestrador])).digest('hex');
                        const refCache = db.collection(COL_APOIO_CACHE).doc(chave);
                        const guardada = (await refCache.get()).data();
                        if (guardada?.organization_id === orgId && (guardada.expira_em?.toMillis?.() || 0) > Date.now() && guardada.ficha) {
                            f = guardada.ficha as M.Ficha;
                            fichasDoCache++;
                        } else {
                            f = M.lerFicha(await chamar('fichador', 'fichas', M.SISTEMA_FICHA, M.pedidoFicha(e, g.titulo, texto), true));
                            if (f) await refCache.set({ organization_id: orgId, ficha: f, criado_em: FieldValue.serverTimestamp(), expira_em: Timestamp.fromMillis(Date.now() + 90 * 86_400_000) });
                        }
                    } catch (x) {
                        if (x instanceof Teto && !x.doMes) { tetoMsg = x.message; return 'teto'; }
                        throw x;
                    }
                    if (!f) { avisos.push(`A ficha ${perfil.da} ${g.numero || g.titulo} não veio no formato esperado e ficou de fora.`); return null; }
                    // T10 (primeira versão): o trecho "exato" tem de estar no texto lido; o que não está fica marcado.
                    const pontos = f.pontos.map((p) => ({ ...p, literal: !!p.trecho && M.trechoLiteral(p.trecho, texto) }));
                    return { ...g, docs, modelo_id, ...f, pontos, texto };
                };
                // Três fichas por vez (o plano já previa em paralelo): a análise espera menos; a ordem das fontes é a da lista.
                // ponytail: o teto é conferido antes de cada chamada, então um lote pode passar dele por até 2 fichas.
                let tetoMsg = '';
                const lista = itens as Item[];
                for (let i = 0; i < lista.length && !tetoMsg; i += 3) {
                    for (const r of await Promise.all(lista.slice(i, i + 3).map(fichar))) if (r && r !== 'teto') fichas.push(r);
                }
                if (tetoMsg) { parcial = true; avisos.push(`${tetoMsg} As fichas pararam em ${fichas.length} de ${lista.length}.`); }
                return { fichas, do_cache: fichasDoCache };
            },
            outros: async () => {
                const e = (await lerSaida('entendimento')) as M.Entendimento;
                const r = await leitor.buscarHibrido([e.resumo, ...e.questoes].join(' ').slice(0, 500));
                const itens = r.itens.filter((it) => it.fonte?.modulo !== perfil.fonte && entraNoGrupo(it)
                    && (!pedido.colecoes.length || (it.colecoes || []).some((c: string) => pedido.colecoes.includes(c))))
                    .slice(0, 5)
                    .map((it) => ({ doc_id: it.id, titulo: String(it.titulo || ''), trecho: String(it.achado?.trecho?.texto || it.trecho || it.descricao || '').slice(0, 1500), pagina: it.achado?.trecho?.pag_ini || null }));
                return { itens };
            },
            questoes: async () => {
                const e = (await lerSaida('entendimento')) as M.Entendimento;
                const fontes = await fontesNumeradas();
                if (!e.questoes.length) return { questoes: [] };
                try {
                    const t = await chamar('analista', 'questoes', M.SISTEMA_QUESTOES,
                        `QUESTÕES:\n${e.questoes.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\n${blocoFontes(fontes, false)}`, true);
                    return { questoes: M.lerQuestoes(t, e, fontes.length) };
                } catch (x) {
                    if (x instanceof Teto && !x.doMes) { parcial = true; avisos.push(x.message); return { questoes: [] }; }
                    throw x;
                }
            },
            estilo: async () => {
                // T9: os documentos fixados pelo órgão e o parecer aprovado das 3 consultas mais semelhantes.
                const { fichas = [] } = await lerSaida('fichas');
                const proprios = a.ensaio ? new Set((await daPropria()).map((d) => d.id)) : new Set<string>();
                const escolha = M.modelosDeEstilo(cfg.estilo.docs.filter((d) => !proprios.has(d)), fichas as Array<{ modelo_id?: string | null }>);
                const lidos = await Promise.all(escolha.map(async (x) => {
                    const l = await lerDoc(x.id, MAX_ESTILO);
                    return l && { ...l, doc_id: x.id, origem: x.origem };
                }));
                const modelos = lidos.filter(Boolean) as Array<{ titulo: string; texto: string; doc_id: string; origem: string }>;
                if (!modelos.length && !cfg.estilo.guia.trim()) observacoes.push('Sem modelo de estilo nem guia de estilo: a minuta segue a estrutura padrão.');
                return { modelos, guia: cfg.estilo.guia };
            },
            minuta: async () => {
                const e = (await lerSaida('entendimento')) as M.Entendimento;
                const { consulta, anexos = [], roteiro: guardado = null } = await lerSaida('preparo');
                // "Refazer só a minuta" de versão feita antes do roteiro existir: monta agora, da mesma triagem.
                let roteiro = guardado as M.Roteiro | null;
                if (!roteiro && pedido.triagem_de) { const t = await triagemBase(pedido.triagem_de); if (t) roteiro = M.roteiroDaTriagem(t.enq, pedido.questoes); }
                const { questoes = [] } = await lerSaida('questoes');
                const { modelos = [], guia = '' } = await lerSaida('estilo');
                const fontes = await fontesNumeradas();
                const conteudo = [
                    M.blocoRoteiro(roteiro),
                    `CONSULTA:\n${SG.emDocumento('consulta', 'modulo', String(consulta || ''))}`,
                    `CONTEXTO DE QUEM PEDIU:\n${SG.emDocumento('contexto', 'anexo', pedido.contexto)}`,
                    M.blocoAnexos(anexos, 12_000),
                    `ENTENDIMENTO: ${e.resumo}\nQUESTÕES:\n${e.questoes.map((q, i) => `${i + 1}. ${q}`).join('\n') || '(nenhuma)'}\nLACUNAS: ${e.lacunas.join('; ') || 'nenhuma'}`,
                    (questoes as M.Questao[]).length ? `ANÁLISE POR QUESTÃO (trabalho intermediário):\n${(questoes as M.Questao[]).map((q) => `- ${q.questao}: ${q.fontes_dizem || '(sem fontes)'}${q.lacunas ? ` Lacunas: ${q.lacunas}` : ''}`).join('\n')}` : '',
                    (modelos as Array<{ titulo: string; texto: string }>).length ? `MODELOS DE ESTILO (não são fonte):\n${(modelos as Array<{ titulo: string; texto: string }>).map((m, i) => SG.emDocumento(`estilo ${i + 1}`, 'acervo', `${m.titulo}\n${m.texto}`)).join('\n')}` : '',
                    parcial ? 'AVISO: a pesquisa parou no teto de custo; escreva com o que há e diga no relatório que a análise é parcial.' : '',
                ].filter(Boolean).join('\n\n');
                // As fontes vão no fim das instruções: a minuta e as correções da conferência repetem esse começo, que o
                // provedor guarda em cache (entrada mais barata nas chamadas seguintes).
                const texto = (await chamar('redator', 'minuta', M.sistemaMinuta(pedido.base, String(guia || ''), peca.estrutura), conteudo, false, blocoFontes(fontes, true))).trim();
                return { texto, peca: peca.nome };
            },
            conferencia: async () => {
                let { texto = '' } = await lerSaida('minuta');
                const { guia = '' } = await lerSaida('estilo');
                const fontes = await fontesNumeradas();
                /** A mesma instrução e as mesmas fontes da minuta (cache do provedor); só o pedido muda. */
                const corrigir = async (pontos: string) => (await chamar('redator', 'conferencia', M.sistemaMinuta(pedido.base, String(guia || ''), peca.estrutura),
                    `Corrija a minuta abaixo só nos pontos apontados, mantendo o resto igual.\n${pontos}\n\nMINUTA:\n${texto}`, false, blocoFontes(fontes, true))).trim();
                const textos: Record<number, string> = {};
                fontes.forEach((f) => { textos[f.n] = f.texto; });
                let corrigida = false;
                // T10: transcrição que não confere com a fonte leva a uma reescrita (em qualquer profundidade).
                const t10 = M.conferirTranscricoes(texto, textos);
                if (t10.problemas.length) {
                    try {
                        const nova = await corrigir(M.pedidoCorrecaoTranscricao(t10.problemas));
                        if (nova) { texto = nova; corrigida = true; }
                    } catch (x) {
                        if (!(x instanceof Teto) || x.doMes) throw x;
                        avisos.push(`${x.message} A correção das transcrições ficou de fora.`);
                    }
                }
                const afs = CF.afirmacoes(texto);
                let regras = CF.conferirRegras(afs, textos, fontes.length);
                let ia: { conferidas: number; problemas: CF.ProblemaConferencia[] } | null = null;
                if (pedido.profundidade === 'profunda' && afs.length) {
                    try {
                        ia = CF.lerVerificador(await chamar('verificador', 'conferencia', CF.SISTEMA_VERIFICADOR, CF.pedidoVerificador(afs.slice(0, CF.MAX_FRASES_IA), blocoFontes(fontes, true)), false), afs);
                        const c = CF.juntar('ia', afs.length, regras, ia);
                        if (c.problemas.length) {
                            const nova = await corrigir(`PROBLEMAS: ${CF.pedidoCorrecao(c)}`);
                            if (nova) {
                                texto = nova; corrigida = true;
                                regras = CF.conferirRegras(CF.afirmacoes(texto), textos, fontes.length);
                                ia = null;
                            }
                        }
                    } catch (x) {
                        if (!(x instanceof Teto) || x.doMes) throw x;
                        avisos.push(`${x.message} A conferência por IA ficou de fora.`);
                    }
                }
                const conferencia = CF.juntar(ia ? 'ia' : 'regras', CF.afirmacoes(texto).length, regras, ia);
                const transcricao = M.conferirTranscricoes(texto, textos);
                if (conferencia.problemas.length) observacoes.push(`A conferência apontou ${conferencia.problemas.length} ponto(s) para revisar na minuta.`);
                if (transcricao.problemas.length) observacoes.push(`${transcricao.problemas.length} trecho(s) entre aspas não conferem palavra por palavra com a fonte.`);
                // Checagem da peça sem IA: as regras da skill do módulo e as do órgão, e o aviso de norma revogada (D1).
                const checagem = CH.checar(texto, [{ nome: peca.nome, checagem: peca.checagem }]);
                // E o artigo citado que não existe na lei e a lei revogada, pelo acervo de legislação (docs/LEGISLACAO.md); fora do ar, nada muda.
                checagem.avisos.push(...await avisosLegislacao(texto, checagem.avisos));
                if (checagem.falhas.length || checagem.avisos.length) observacoes.push(`A checagem da peça apontou ${checagem.falhas.length + checagem.avisos.length} ponto(s) para revisar.`);
                if (corrigida) await saidas.doc('minuta').set({ texto, corrigida: true }, { merge: true });
                return { ...conferencia, transcricao, transcricao_antes: t10.problemas.length, corrigida, checagem };
            },
            entrega: async () => {
                const fontes = (await fontesNumeradas()).map(({ texto: _t, ...f }) => f);
                if (!a.ensaio) return { fontes };
                // Ensaio (etapa 7): o juiz compara a minuta com o parecer aprovado da própria consulta, que a análise
                // não viu (fora das semelhantes, dos outros documentos e dos modelos de estilo).
                const real = await parecerProprio();
                let ensaio: Dados = { nota: null, problemas: ['A consulta não tem parecer aprovado legível no acervo.'], parecer_id: real?.id ?? null };
                if (real) {
                    const { texto = '' } = await lerSaida('minuta');
                    try {
                        // Método do parecerista: a minuta não tem preâmbulo, identificação nem fecho; isso não tira nota.
                        const n = A.lerNota(await chamar('juiz', 'entrega', `${AV.SISTEMA_JUIZ}\nA minuta é só o conteúdo material: a falta de preâmbulo, cabeçalho, identificação do órgão ou do solicitante, número de processo, ementa, relatório de identificação, fecho ou assinatura não tira nota.`,
                            AV.pedidoJuiz({ pergunta: [pedido.contexto, ...pedido.questoes].join('\n'), esperado: real.texto, resposta: String(texto) }), false));
                        ensaio = { nota: n?.nota ?? null, problemas: n ? n.problemas : ['O juiz não deu uma nota legível.'], parecer_id: real.id };
                    } catch (x) {
                        if (!(x instanceof Teto) || x.doMes) throw x;
                        ensaio = { ...ensaio, problemas: [`${x.message} O juiz ficou de fora.`] };
                    }
                }
                await ref.update({ ensaio_resultado: ensaio });
                return { fontes, ensaio };
            },
        };

        /** Triagem: os anexos inteiros, página por página (relidos a cada rodada; nada disso fica guardado). */
        let cacheAnexos: Array<{ titulo: string; paginas: Array<{ n: number; texto: string }> }> | null = null;
        async function anexosInteiros() {
            if (cacheAnexos) return cacheAnexos;
            const { anexos = [] } = await lerSaida('preparo');
            const l: Array<{ titulo: string; paginas: Array<{ n: number; texto: string }> }> = [];
            for (const m of anexos as Dados[]) {
                const x = (await regSnap.ref.collection('documentos').doc(String(m.id)).get()).data();
                const t = x && x.papel === 'anexo' && !x.excluido ? await textoDoDocumento(x).catch(() => null) : null;
                if (!t) { avisos.push(`O anexo "${m.titulo}" não pôde ser relido e ficou de fora.`); continue; }
                l.push({ titulo: String(m.titulo), paginas: t.paginas.map((p) => ({ n: p.n, texto: p.blocos.map((b) => b.texto).join('\n') })) });
            }
            cacheAnexos = l;
            return l;
        }
        /** As notas de leitura da triagem, na ordem das partes. */
        async function notasLidas(): Promise<T.NotaLeitura[]> {
            return (await ref.collection('notas').orderBy(FieldPath.documentId()).get()).docs.map((s) => s.data() as T.NotaLeitura);
        }
        /** O texto da triagem concluída do mesmo registro que vai como base do parecer (enquadramento antes, relatório depois). */
        async function triagemBase(triagemId: string): Promise<{ texto: string; enq: T.Enquadramento } | null> {
            const s = await db.collection(COL_APOIO).doc(triagemId).get();
            const t = s.data();
            if (!t || t.organization_id !== orgId || t.registro_id !== a.registro_id || t.pedido?.tipo !== 'triagem' || !['concluida', 'concluida_aviso'].includes(t.status)) return null;
            const [rel, enq] = await Promise.all([s.ref.collection('saidas').doc('triagem').get(), s.ref.collection('saidas').doc('enquadramento').get()]);
            const relatorio = String(rel.data()?.relatorio || '');
            const texto = [String(enq.data()?.secao5 || ''), relatorio].filter(Boolean).join('\n\n').slice(0, 30_000);
            // Triagem antiga sem enquadramento: o roteiro sai do relatório.
            return texto ? { texto, enq: (enq.data()?.enquadramento as T.Enquadramento) || T.enquadramentoDoRelatorio(relatorio) } : null;
        }

        /** Documentos do acervo que vieram desta própria consulta (o ensaio não pode vê-los). */
        async function daPropria() {
            return (await db.collection(COL_DOCS).where('organization_id', '==', orgId).where('fonte.registro_id', '==', a.registro_id).select('fonte', 'excluido', 'sem_ia').get())
                .docs.filter((d) => d.data().fonte?.modulo === perfil.fonte && !d.data().excluido);
        }
        /** O parecer aprovado da própria consulta (o gabarito do ensaio). */
        async function parecerProprio(): Promise<{ id: string; texto: string } | null> {
            const d = (await daPropria()).find((x) => !x.data().sem_ia && M.ehModeloDeEstilo(x.data().fonte));
            const l = d ? await lerDoc(d.id, 12_000) : null;
            return d && l ? { id: d.id, texto: l.texto } : null;
        }
        /** Fontes numeradas [N]: as fichas das semelhantes e depois os outros documentos. */
        type Fonte = { n: number; tipo: 'consulta' | 'documento'; titulo: string; registro_id?: string; numero?: string; doc_id?: string; texto: string; ficha?: Dados };
        let cacheFontes: Fonte[] | null = null;
        async function fontesNumeradas(): Promise<Fonte[]> {
            if (cacheFontes) return cacheFontes;
            const { fichas = [] } = await lerSaida('fichas');
            const { itens = [] } = await lerSaida('outros');
            const l: Fonte[] = [];
            for (const f of fichas as Dados[]) l.push({ n: l.length + 1, tipo: 'consulta', titulo: `${maiuscula(perfil.singular)} ${f.numero || ''} ${f.titulo || ''}`.trim(), registro_id: f.registro_id, numero: f.numero, doc_id: f.docs?.[0] ?? null, texto: String(f.texto || ''), ficha: f });
            for (const o of itens as Dados[]) l.push({ n: l.length + 1, tipo: 'documento', titulo: String(o.titulo || 'Documento'), doc_id: o.doc_id, texto: String(o.trecho || '') });
            cacheFontes = l;
            return l;
        }
        function blocoFontes(fontes: Fonte[], completo: boolean): string {
            if (!fontes.length) return 'FONTES: nenhuma encontrada no acervo.';
            return `FONTES:\n\n${fontes.map((f) => {
                const fi = f.ficha as M.Ficha | undefined;
                const resumo = fi ? `Resumo: ${fi.resumo}\nConclusão: ${fi.conclusao}\nPontos: ${fi.pontos.map((p) => `${p.texto}${p.trecho ? ` — "${p.trecho}"${p.pagina ? ` (p. ${p.pagina})` : ''}` : ''}`).join(' | ')}` : '';
                // Semelhança baixa: só a ficha (resumo, conclusão e trechos copiados) vai ao redator; o texto inteiro, não.
                const inteiro = completo && fi?.semelhanca !== 'baixa';
                return `[${f.n}] ${f.titulo}\n${SG.emDocumento(f.n, 'acervo', inteiro ? `${resumo}\n\n${f.texto}`.trim() : resumo || f.texto.slice(0, 1500))}`;
            }).join('\n\n')}`;
        }

        // Pseudonimização: o mapa vive só nesta rodada (o que volta já vem restaurado e é o que fica gravado).
        const lista = M.passosDe(pedido.tipo);
        while (passo < lista.length) {
            const atual = await ref.get();
            if (atual.data()?.parar === true) {
                await fechar(db, ref, a, 'cancelada', { motivo: 'Cancelada por quem pediu.', custo_brl: +custo.toFixed(6) }, passo);
                return 'cancelada';
            }
            if (Date.now() > ate) {
                await ref.update({ status: 'na_fila', passo, custo_brl: +custo.toFixed(6), avisos, parcial, pulso: FieldValue.delete() });
                await seloNoRegistro(db, a, id, 'na_fila', passo);
                return 'na_fila';
            }
            const nome = lista[passo];
            let saida: Dados;
            // Teto na pesquisa: os passos de pesquisa que faltam ficam vazios e a minuta sai com o que há.
            if (parcial && PESQUISA_VAZIA[nome]) saida = PESQUISA_VAZIA[nome]!;
            else {
                try {
                    saida = await passos[nome]();
                } catch (x) {
                    if (x instanceof Continua) {
                        await ref.update({ status: 'na_fila', passo, custo_brl: +custo.toFixed(6), avisos: [...new Set(avisos)].slice(0, 20), observacoes: [...new Set(observacoes)].slice(0, 20), parcial, pulso: FieldValue.delete(), tentativas: 0 });
                        await seloNoRegistro(db, a, id, 'na_fila', passo);
                        return 'na_fila';
                    }
                    if (!(x instanceof Teto) || x.doMes || nome !== 'entendimento') throw x;
                    parcial = true;
                    avisos.push(x.message);
                    saida = M.lerEntendimento('', pedido);
                }
            }
            await saidas.doc(nome).set({ ...saida, em: FieldValue.serverTimestamp() });
            passo++;
            await ref.update({ passo, custo_brl: +custo.toFixed(6), avisos: [...new Set(avisos)].slice(0, 20), observacoes: [...new Set(observacoes)].slice(0, 20), parcial, pulso: FieldValue.serverTimestamp(), tentativas: 0 });
            await seloNoRegistro(db, a, id, 'rodando', passo);
        }
        const status: M.StatusApoio = parcial || avisos.length ? 'concluida_aviso' : 'concluida';
        await refMes.set({ [a.ensaio ? 'ensaios' : 'analises']: FieldValue.increment(1) }, { merge: true });
        await fechar(db, ref, a, status, { custo_brl: +custo.toFixed(6), avisos: [...new Set(avisos)].slice(0, 20), observacoes: [...new Set(observacoes)].slice(0, 20), parcial }, passo);
        return status;
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const base = { passo, custo_brl: +custo.toFixed(6), avisos: [...new Set(avisos)].slice(0, 20), observacoes: [...new Set(observacoes)].slice(0, 20), parcial };
        if (e instanceof ErroIA && e.temporario) {
            const t = (Number(a.tentativas) || 0) + 1;
            if (t < M.MAX_TENTATIVAS) {
                await ref.update({ ...base, status: 'na_fila', tentativas: t, proxima_em: Timestamp.fromMillis(Date.now() + 2 ** t * 60_000), ultimo_erro: msg.slice(0, 300), pulso: FieldValue.delete() });
                await seloNoRegistro(db, a, id, 'na_fila', passo);
                return 'na_fila';
            }
        }
        if (e instanceof Teto || e instanceof Parada || e instanceof Recusa) {
            await fechar(db, ref, a, 'parada', { ...base, motivo: msg.slice(0, 500) }, passo);
            return 'parada';
        }
        console.error('apoio: análise', id, e);
        await fechar(db, ref, a, 'erro', { ...base, erro: (e instanceof ErroIA ? msg : 'Erro interno ao preparar a análise.').slice(0, 500) }, passo);
        return 'erro';
    }
}

/** Análises largadas: na fila sem quem rodasse e rodando sem pulso (function interrompida). */
export async function retomarApoios(db: Db, ate: number): Promise<number> {
    const snap = await db.collection(COL_APOIO).where('status', 'in', M.ATIVOS).limit(20).get();
    let n = 0;
    for (const s of snap.docs) {
        if (Date.now() > ate) break;
        const d = s.data();
        if (d.status === 'rodando' && Date.now() - (d.pulso?.toMillis?.() || 0) > PRAZO_PULSO_MS) {
            await s.ref.update({ status: 'na_fila', pulso: FieldValue.delete() });
        }
        if (d.status === 'na_fila' || d.status === 'rodando') {
            const r = await rodarApoio(db, s.id, ate).catch((e) => { console.error('apoio: retomar', s.id, e); return 'erro'; });
            if (r !== 'rodando') n++;
        }
    }
    return n;
}

export const laboratorioFilaApoio = onSchedule(
    { schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 540, memory: '1GiB' },
    comRegistro('laboratorioFilaApoio', async () => {
        await retomarApoios(admin.firestore(), Date.now() + 7 * 60_000);
    }),
);
