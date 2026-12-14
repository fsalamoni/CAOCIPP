import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { gunzipSync, gzipSync } from 'zlib';
import { createHash, randomBytes } from 'crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { comRegistro } from '../shared/rotinas';
import { REGION } from '../platform/helpers';
import { hasAnyOrgPermission, hasOrgPermission, PERMISSOES_ASSISTENTE } from '../shared/permissions';
import { vinculoBloqueado } from '../shared/vinculo';
import { labDoOrgao } from '../shared/laboratorio';
import { liberado, recusaAcesso } from '../shared/labAcesso';
import { motivoAcessoDe, meuGasto, podeUsarAssistente } from './acesso';
import * as A from '../shared/labAssistente';
import { InvalidoAcervo, MIMES_ACERVO, MIME_ZIP, TextoEstruturado, nomeSeguro } from '../shared/labAcervo';
import { lerArquivoEnviado } from '../secretaria/arquivos';
import { Recusa, RecusaResidencia, bloqueioDoOrgao, executarIA, modelosDoOrgao, modelosParaEscolha } from './motor';
import { ErroIA, Mensagem, Parte } from './ia';
import { Pessoa, leitorDoAcervo } from './acervo';
import { COL_DOCS, bucket, lerIAdoAcervo, textoGuardado } from './acervoDados';
import { DONO_PLATAFORMA, mesDe, residenciaDe } from '../shared/labProvedores';
import { extrairTexto } from './extrair';
import { contextoLimpo } from '../shared/labAgente';
import { NOME_FONTE } from '../shared/labFontes';
import * as P from '../shared/labPerso';
import * as CK from '../shared/labChecagem';
import * as BS from '../shared/labBibliotecaSigo';
import * as PR from '../shared/labParecerista';
import * as F from '../shared/labFerramentas';
import { ABRIR_DO_MODULO, AvisoFerramenta, CtxFerramentas, avisosLegislacao, consultarModulo, gruposAtivos } from './ferramentas';
import { consultarCentral } from './central';
import * as CT from '../shared/labCentral';
import * as RL from '../shared/labRelatorios';
import { arquivoRelatorio, consultarRelatorio } from './relatorios';
import { ETIQUETA_WIKI } from '../shared/labWiki';
import * as L from '../shared/labAcoes';
import { Proposta, desfazerProposta, executarProposta, lerConfigAcoes, membrosDo, prepararProposta, resumoProposta, unidadesDa } from './acoes';
import * as PJ from '../shared/labProjetos';
import { abrirRegistro, acoesProjetos, lembrar, lerMemoria, projetoDe, sugerirMemoria } from './projetos';
import { acoesConversas, contarTurno } from './conversasOperacao';
import * as K from '../shared/labConectores';
import * as AR from '../shared/labArtefatos';
import * as U from '../shared/labAutomacoes';
import { acoesConectores, lerConectores, usarConector } from './conectores';
import { lerConfigDocumento } from '../secretaria/autos';
import { renderizarDocumento } from '../secretaria/pdfDocumento';
import { docParaDocx } from '../secretaria/docxExportar';
import * as XLSX from 'xlsx';
import * as AV from '../shared/labAvaliacao';
import * as SG from '../shared/labSeguranca';
import { aprenderNomes } from '../shared/servicosDocumento';
import { ACOES_AVALIACAO, COL_RODADAS as AV_COL_RODADAS, acoesAvaliacao } from './avaliacao';
import { InvalidoGovernanca } from '../shared/labGovernanca';
import * as CF from '../shared/labConferencia';
import { ACOES_GOV, acoesGovernanca, faltaAceite, lerPolitica, COL_ACEITES } from './governanca';
import { ACOES_QUALIDADE, acoesQualidade } from './qualidade';
import { InvalidoQualidade } from '../shared/labQualidade';
import { lerVetores } from './vetores';
import { comTarefa, tarefaDaAcao, type TarefaAcao } from './tarefasAcao';
import { executarEmbedding } from './motor';
import { ajustarVetor, chaveModelo, dimensaoPedida, escalaDistancia } from '../shared/labTrechos';

/**
 * laboratorioConversa — o Assistente do Laboratório (docs/LABORATORIO.md, etapa 7).
 *
 * Um turno não roda dentro do envio: `enviar` grava o turno `na_fila` e a tela
 * chama `rodar` em seguida (chamada longa, até 9 min). Se a tela fechar, o
 * servidor segue até o fim; se nem `rodar` chegar, a rotina laboratorioFilaAcervo
 * pega o turno parado (retomarTurnos). A trilha vai em
 * labConversas/{c}/turnos/{t}/eventos, que só o dono lê (regra), ao vivo.
 *
 * Laço: o orquestrador escolhe um passo por vez em JSON (plano, buscar no
 * acervo, ler mais de uma fonte, finalizar); o redator escreve com citações [N];
 * o crítico (conforme o esforço) dá nota e manda reescrever uma vez. Cada papel
 * tem modelo principal e reservas: erro temporário troca de modelo (fallback);
 * recusa por orçamento ou bloqueio para tudo. Toda chamada passa por executarIA.
 */

export const COL_CONVERSAS = 'labConversas';
const MAX_ANEXOS = 10;
const MAX_ANEXO_CHARS = 15_000;
const MAX_LEITURA_CHARS = 12_000;
const PRAZO_FILA_MS = 90_000;
const PRAZO_PULSO_MS = 10 * 60_000;
const ATIVOS = ['na_fila', 'rodando'];

type Pedido = Record<string, any>;
type Db = admin.firestore.Firestore;
const iso = (v: any): string | null => v?.toDate?.()?.toISOString?.() || null;
const idValido = (v: unknown) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');
const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;

const pessoaDe = (uid: string, vinculo: Record<string, any>, nome: string): Pessoa => ({
    uid, nome,
    curador: hasOrgPermission(vinculo as any, 'acervo_curar'),
    enviar: hasOrgPermission(vinculo as any, 'acervo_enviar'),
    configurar: hasAnyOrgPermission(vinculo as any, PERMISSOES_ASSISTENTE),
});

export async function lerConfigAssistente(db: Db, orgId: string): Promise<A.ConfigAssistente> {
    return A.configAssistente((await db.collection('labConfig').doc(orgId).get()).data()?.assistente);
}

/** Agentes, skills, pipelines e perfis do órgão (etapa 9). */
export async function lerPerso(db: Db, orgId: string): Promise<P.Perso> {
    return P.persoDe((await db.collection('labConfig').doc(orgId).get()).data()?.perso);
}

/** Registro de auditoria de uma ação do assistente (etapa 11), com a conversa e o turno de origem. */
/** `automacao`: nome da ação automática que agiu (etapa 14) — o registro diz "Ação automática «X», sob responsabilidade de Fulano". */
async function auditarAcao(db: Db, orgId: string, uid: string, nome: string, action: string, p: Proposta, conversa: string, turno: string, extra: Record<string, unknown> = {}, automacao?: string) {
    await db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: automacao ? `Ação automática «${automacao}», sob responsabilidade de ${nome}` : `${nome} (pelo assistente)`, action,
        details: {
            acao: p.acao, nome: p.nome, conversa, turno, automatica: p.automatica === true,
            feitos: p.itens.filter((x) => x.situacao === 'feito').map((x) => x.rotulo),
            erros: p.itens.filter((x) => x.situacao === 'erro').map((x) => `${x.rotulo}: ${x.erro}`),
            ...extra,
        },
        timestamp: FieldValue.serverTimestamp(),
    });
}

/** Por que a pessoa não pode usar o assistente agora (null = pode). */
/** 6.91: atribuição "Usar o assistente" OU regra do órgão (todos, lotações), menos os bloqueados (acesso.ts). */
export async function motivoUso(db: admin.firestore.Firestore, orgId: string, org: Record<string, any>, vinculo: Record<string, any> | undefined): Promise<string | null> {
    if (!vinculo || vinculoBloqueado(vinculo)) return 'Você não faz parte deste órgão.';
    if (!labDoOrgao(org).assistente.ativo) return 'O Assistente está desligado neste órgão.';
    const m = await motivoAcessoDe(db, orgId, org, vinculo);
    return liberado(m) ? null : recusaAcesso(m);
}

// ---------------------------------------------------------------- o turno

/**
 * Roda um turno que está na fila. Idempotente: só quem passa o turno de
 * `na_fila` para `rodando` (transação) executa. `ate`: prazo em ms.
 */
export async function executarTurno(db: Db, convId: string, turnoId: string, ate: number): Promise<string> {
    const cRef = db.collection(COL_CONVERSAS).doc(convId);
    const tRef = cRef.collection('turnos').doc(turnoId);
    const assumiu = await db.runTransaction(async (tx) => {
        const t = await tx.get(tRef);
        if (t.data()?.status !== 'na_fila') return false;
        tx.update(tRef, { status: 'rodando', iniciado_em: FieldValue.serverTimestamp(), pulso: FieldValue.serverTimestamp() });
        tx.update(cRef, { status_turno: 'rodando' });
        return true;
    });
    if (!assumiu) return (await tRef.get()).data()?.status || 'desconhecido';

    const inicio = Date.now();
    const conv = (await cRef.get()).data()!;
    const turno = (await tRef.get()).data()!;
    const orgId = String(conv.organization_id);
    const uid = String(conv.uid);
    let seq = Number(turno.seq) || 0;
    let custo = 0;
    const ev = async (tipo: string, texto: string, tecnico: string | null = null) => {
        seq++;
        await tRef.collection('eventos').doc(String(seq).padStart(4, '0')).set({ seq, tipo, texto, tecnico, em: FieldValue.serverTimestamp() });
        await tRef.update({ seq, pulso: FieldValue.serverTimestamp() });
    };
    // Etapa 14: turno de uma ação automática (conversa em nome da pessoa responsável).
    const au = turno.automacao as { id: string; exec: string; nome: string; modo: string; simular: boolean; teto_brl: number; max_itens: number } | undefined;
    // C4: rota do turno (agentes, skills e pipelines usados), para a avaliação do roteamento.
    const rota = new Set<string>();
    // 6.68: o turno aparece na barra "IA" (menos os casos de avaliação, que têm a tarefa da rodada).
    let etapasBarra = 1;
    const naBarra = (extra: Partial<TarefaAcao>) => (turno.avaliacao ? Promise.resolve() : tarefaDaAcao(db, `turno_${turnoId}`, {
        organization_id: orgId, uid, por: String(conv.nome || ''), tipo: 'assistente', nome: au ? `${au.simular ? 'Simulação da ação automática' : 'Ação automática'}: ${String(au.nome || '').slice(0, 70)}` : `Assistente: ${String(turno.pergunta || '').slice(0, 80)}`,
        total: etapasBarra, feitos: 0, abre: { tipo: 'conversa', id: convId }, ...extra,
    }));
    await naBarra({ etapa: 'Entendendo o pedido', nova: true });
    const fechar = async (status: string, extra: Record<string, unknown>) => {
        await naBarra(status === 'concluido' ? { fim: 'ok' } : status === 'parado' ? { fim: 'parada' } : { fim: 'erro', motivo: String(extra.erro || '') });
        await tRef.update({ status, custo_brl: +custo.toFixed(6), ms: Date.now() - inicio, concluido_em: FieldValue.serverTimestamp(), parcial: FieldValue.delete(), ...(rota.size ? { rota: [...rota] } : {}), ...extra });
        await cRef.update({
            status_turno: null, atualizada_em: FieldValue.serverTimestamp(), custo_brl: FieldValue.increment(+custo.toFixed(6)),
            // Etapa 12: texto para "buscar nas conversas" (sem acento, minúsculo, até 30 mil caracteres).
            ...(status === 'concluido' ? { texto_busca: PJ.textoBuscaCom(conv.texto_busca || '', String(turno.pergunta || ''), String(extra.resposta || '')) } : {}),
        });
        if (au) {
            const { fecharExecucao } = require('./automacoes') as typeof import('./automacoes');
            await fecharExecucao(db, au, tRef).catch((e) => console.error('laboratorio: fechar execução', au, e));
        }
        return status;
    };
    const parou = async () => (await tRef.get()).data()?.parar === true;

    try {
        const [vinculoSnap, { motivo, org }, cfgSalva] = await Promise.all([
            db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
            bloqueioDoOrgao(db, orgId),
            lerConfigAssistente(db, orgId),
        ]);
        // A8: turno de avaliação — a variante (A/B) troca o redator e/ou as instruções; sem cache e sem roteador.
        const va = turno.avaliacao as { variante?: AV.Variante } | undefined;
        const cfg: A.ConfigAssistente = !va ? cfgSalva : {
            ...cfgSalva, cache_respostas: false, cache_semantico: { ...cfgSalva.cache_semantico, ligado: false },
            identidade: { ...cfgSalva.identidade, ...(typeof va.variante?.instrucoes === 'string' ? { instrucoes: va.variante.instrucoes } : {}) },
            modelos: { ...cfgSalva.modelos, ...(va.variante?.redator ? { redator: [va.variante.redator, ...cfgSalva.modelos.redator], simples: [] } : {}) },
        };
        const perso = await lerPerso(db, orgId);
        const vinculo = vinculoSnap.data();
        const impedimento = motivo || await motivoUso(db, orgId, org, vinculo);
        if (impedimento) { await ev('erro', impedimento); return await fechar('erro', { erro: impedimento }); }
        const nome = String(vinculo!.user_name || 'Usuário');
        const pergunta = String(turno.pergunta || '');
        // 10/12/2026: pedido de parecer ou manifestação leva o método do parecerista ao redator (sem custo para decidir).
        const metodoParecer = PR.pedeParecer(pergunta) ? PR.METODO_PARECERISTA : '';
        const esforcoId: A.EsforcoId = (A.ESFORCOS as readonly string[]).includes(turno.esforco) ? turno.esforco : cfg.esforco_padrao;
        // Ação automática: a pesquisa usa até 60% do teto por execução (o resto fica para o redator).
        const esf = au ? { ...cfg.esforcos[esforcoId], teto_brl: Math.min(cfg.esforcos[esforcoId].teto_brl, au.teto_brl * 0.6) } : cfg.esforcos[esforcoId];

        // Atalho "quem é você": responde pela identidade, sem IA.
        if (A.perguntaIdentidade(pergunta)) {
            await ev('entendimento', 'Pergunta sobre o próprio assistente: respondi pela identidade configurada, sem IA.');
            return await fechar('concluido', { resposta: A.respostaIdentidade(cfg.identidade), fontes: [] });
        }
        // Etapa 12: "lembre que…" vai à memória pessoal, sem IA (o aprendizado é só explícito e visível).
        const lembrete = PJ.pedidoDeLembrar(pergunta);
        if (lembrete) {
            await ev('memoria', 'Pedido para guardar na sua memória: anotei sem chamar a IA.');
            return await fechar('concluido', { resposta: await lembrar(db, orgId, uid, lembrete), fontes: [] });
        }
        // E2: termo fora do escopo do órgão: responde com a mensagem do órgão, sem IA (não vale em avaliação nem em ação automática).
        const termoFora = !au && !va ? A.foraDoEscopo(pergunta, cfg.fora_escopo.termos) : null;
        if (termoFora) {
            await ev('entendimento', `Pedido fora do escopo definido pelo órgão (termo "${termoFora}"): respondi com a mensagem do órgão, sem IA.`);
            return await fechar('concluido', { resposta: A.respostaForaEscopo(cfg), fontes: [], fora_escopo: termoFora });
        }
        if (!A.pronto(cfg)) {
            const m = 'O assistente ainda não foi configurado: falta escolher os modelos do orquestrador e do redator (Painel Administrativo › Assistente).';
            await ev('erro', m);
            return await fechar('erro', { erro: m });
        }

        const capacidades = new Map((await modelosDoOrgao(db, orgId)).map((m) => [`${m.provedor}::${m.id}`, m.capacidades || []]));
        // B3: com a regra "restritos só no Brasil", a chamada é sensível quando as fontes têm documento restrito do acervo
        // ou registro de módulo lido com a marcação de sigilo (D4). Com "tudo no Brasil", o motor recusa qualquer outro.
        const fontes: A.FonteTurno[] = [];
        const labCfgDoc = (await db.collection('labConfig').doc(orgId).get()).data() || {};
        const exigeBrasil = residenciaDe(labCfgDoc.residencia?.modo) === 'sensivel';
        const restritos = new Map<string, boolean>();
        const sensivel = async (): Promise<boolean> => {
            if (!exigeBrasil) return false;
            if (labCfgDoc.ferramentas?.restrito === true && fontes.some((f) => f.link && !f.externa)) return true;
            const novos = [...new Set(fontes.map((f) => f.doc_id).filter((id) => id && !restritos.has(id)))];
            if (novos.length) {
                const snaps = await db.getAll(...novos.map((id) => db.collection('labDocs').doc(id)), { fieldMask: ['acesso'] });
                for (const s of snaps) restritos.set(s.id, s.data()?.acesso?.modo === 'restrito');
            }
            return fontes.some((f) => restritos.get(f.doc_id) === true);
        };
        // E3: com a pseudonimização ligada, CPF, CNPJ, e-mail e telefone viram marcas em tudo o que vai ao provedor
        // (instruções, histórico, fontes, anexos de texto) e voltam no que o modelo devolve. O mapa vive só neste turno.
        const pseud = cfg.pseudonimizar ? SG.novosPseudonimos() : null;
        const chamarCom = async (lista: A.Escolha[], rotulo: string, finalidade: string, sistemaBruto: string, mensagensBrutas: Mensagem[], max_tokens: number, json = false, aoVivoBruto?: (parcial: string) => void, temperatura?: number | null): Promise<string> => {
            // Com a IA local no ar, nomes de pessoas e endereços também viram marcas ([NOME_1], [END_2]).
            await aprenderNomes(pseud, [sistemaBruto, ...mensagensBrutas.flatMap((m) => (typeof m.content === 'string' ? [m.content] : m.content.map((x) => (x.tipo === 'texto' ? x.texto : ''))))]);
            const sistema = pseud ? SG.pseudonimizar(sistemaBruto, pseud) : sistemaBruto;
            const mensagens = pseud ? mensagensBrutas.map((m) => ({ ...m, content: typeof m.content === 'string' ? SG.pseudonimizar(m.content, pseud) : m.content.map((x) => (x.tipo === 'texto' ? { ...x, texto: SG.pseudonimizar(x.texto, pseud) } : x)) })) : mensagensBrutas;
            const aoVivo = pseud && aoVivoBruto ? (parcial: string) => aoVivoBruto(SG.restaurarParcial(parcial, pseud)) : aoVivoBruto;
            const sens = await sensivel();
            for (let i = 0; i < lista.length; i++) {
                const m = lista[i];
                try {
                    const r = await executarIA(db, { orgId, uid, nome, finalidade, provedor: m.provedor, modelo: m.modelo, mensagens, sistema, max_tokens, json, aoVivo, sensivel: sens, ...(typeof temperatura === 'number' ? { temperatura } : {}) });
                    custo += r.custo_brl;
                    await ev('chamada', `${rotulo}: ${m.modelo}`, `${m.provedor}/${m.modelo} · ${r.tokens_entrada} + ${r.tokens_saida} tokens · ${brl(r.custo_brl)} · ${r.ms} ms · chave ${r.fonte === 'orgao' ? 'do órgão' : 'da plataforma'}`);
                    return pseud ? SG.restaurar(r.texto, pseud) : r.texto;
                } catch (e) {
                    if (e instanceof ErroIA && i < lista.length - 1) {
                        await ev('fallback', `O modelo ${m.modelo} não respondeu agora; continuei com ${lista[i + 1].modelo}.`, e.message);
                        continue;
                    }
                    if (e instanceof RecusaResidencia && i < lista.length - 1) {
                        await ev('fallback', `${m.modelo} não tem tratamento declarado no Brasil (regra do órgão); continuei com ${lista[i + 1].modelo}.`, e.message);
                        continue;
                    }
                    throw e;
                }
            }
            throw new ErroIA('Nenhum modelo configurado para esta tarefa.', false);
        };
        const avisarPseud = async () => { if (pseud?.volta.size) await ev('seguranca', `Proteção de dados: ${pseud.volta.size} dado(s) pessoal(is) (${[...pseud.tipos].join(', ')}) foram ao provedor de IA como marcas e voltaram ao lugar na resposta.`); };
        const modelosDe = (papel: A.Papel) => {
            const reserva: A.Papel = papel === 'pesquisador' || papel === 'critico' ? 'orquestrador' : 'redator';
            return cfg.modelos[papel].length ? cfg.modelos[papel] : cfg.modelos[reserva];
        };
        const chamar = (papel: A.Papel, sistema: string, mensagens: Mensagem[], max_tokens: number, json = false) => chamarCom(modelosDe(papel), A.NOME_PAPEL[papel], `assistente:${papel}`, sistema, mensagens, max_tokens, json);

        // Turnos anteriores (contexto). A6: os que vieram depois do resumo; passando de 10, os mais antigos viram resumo
        // (pelo modelo do orquestrador) e só os 6 últimos seguem inteiros. O compactador também sugere memória (para aprovar).
        // ponytail: a primeira compactação de uma conversa antiga parte dos 11 turnos mais recentes; os de antes ficam fora.
        const resumoAntes = A.resumoDe(conv.resumo);
        const depoisDoResumo = (await cRef.collection('turnos').orderBy('criado_em', 'desc').limit(A.JANELA_MAX + 2).get()).docs
            .filter((x) => x.id !== turnoId && x.data().status === 'concluido' && (x.data().criado_em?.toMillis?.() || 0) > resumoAntes.ate_ms)
            .slice(0, A.JANELA_MAX + 1).reverse().map((x) => x.data());
        let resumoConversa = resumoAntes.texto;
        let anteriores = depoisDoResumo.slice(-A.JANELA_MAX);
        if (depoisDoResumo.length > A.JANELA_MAX && !au) {
            const velhos = depoisDoResumo.slice(0, depoisDoResumo.length - A.JANELA);
            try {
                // B4: o compactador vê a memória vigente da pessoa para apontar o item que um fato novo substitui.
                const vigente = (await lerMemoria(db, orgId, uid)).pessoal;
                const lido = A.lerCompactacao(await chamarCom(modelosDe('orquestrador'), 'Compactador', 'assistente:compactar', A.SISTEMA_COMPACTAR, [{ role: 'user', content: A.pedidoCompactar(resumoConversa, velhos as Array<{ pergunta: unknown; resposta: unknown }>, vigente) }], 1500, true));
                if (!lido) throw new ErroIA('O compactador não devolveu o resumo no formato pedido.', false);
                resumoConversa = lido.resumo;
                anteriores = depoisDoResumo.slice(-A.JANELA);
                await cRef.update({ resumo: { texto: lido.resumo, ate_ms: velhos[velhos.length - 1].criado_em.toMillis(), turnos: resumoAntes.turnos + velhos.length, em: FieldValue.serverTimestamp() } });
                const comoSugestao = (tipo: 'fato' | 'procedimento') => (x: A.ItemCompactado) => ({ texto: x.texto, tipo, ...(x.substitui && vigente[x.substitui - 1] ? { substitui: vigente[x.substitui - 1].id } : {}) });
                const sugeridas = await sugerirMemoria(db, orgId, uid, convId, [...lido.fatos.map(comoSugestao('fato')), ...lido.procedimentos.map(comoSugestao('procedimento'))]);
                await ev('memoria', `Conversa longa: resumi ${velhos.length} turno(s) antigo(s); os ${A.JANELA} últimos seguem inteiros.${sugeridas ? ` Sugeri ${sugeridas} item(ns) para a sua memória: aprove ou descarte em "Sua memória".` : ''}`);
            } catch (e) {
                if (!(e instanceof ErroIA) && !(e instanceof Recusa)) throw e;
                await ev('aviso', `Não consegui resumir a conversa agora (${e.message}); segui com os últimos ${A.JANELA_MAX} turnos.`);
            }
        }
        const blocoResumo = resumoConversa ? `RESUMO DA CONVERSA ANTERIOR (turnos mais antigos):\n${resumoConversa}` : '';
        const historico = [blocoResumo, ...anteriores.map((t) => `Pessoa: ${String(t.pergunta).slice(0, 400)}\nAssistente: ${String(t.resposta || '').slice(0, 800)}`)].filter(Boolean).join('\n\n');
        const historicoMsgs: Mensagem[] = [
            ...(blocoResumo ? [{ role: 'user' as const, content: blocoResumo }, { role: 'assistant' as const, content: 'Entendido: vou considerar o resumo.' }] : []),
            ...anteriores.flatMap((t) => [
                { role: 'user' as const, content: String(t.pergunta).slice(0, 3000) },
                { role: 'assistant' as const, content: String(t.resposta || '').slice(0, 3000) },
            ]),
        ];

        // Anexos: texto inteiro (cortado) e imagens, que vão ao redator.
        const anexos: Array<{ n: number; nome: string; texto: string }> = [];
        const imagens: Parte[] = [];
        const lerAnexos = async () => {
            const lista: any[] = conv.anexos || [];
            const redator = cfg.modelos.redator[0];
            const leImagem = (capacidades.get(`${redator.provedor}::${redator.modelo}`) || []).includes('imagem' as any);
            for (let i = 0; i < lista.length; i++) {
                const a = lista[i];
                if (a.imagem) {
                    if (!leImagem) { await ev('aviso', `A imagem "${a.nome}" não foi lida: o catálogo não indica leitura de imagem no modelo do redator.`); continue; }
                    const [buf] = await bucket().file(a.original_path).download();
                    imagens.push({ tipo: 'imagem', mime: a.mime, base64: buf.toString('base64') });
                } else if (a.texto_path) {
                    const [buf] = await bucket().file(a.texto_path).download();
                    anexos.push({ n: i + 1, nome: a.nome, texto: gunzipSync(buf).toString('utf8').slice(0, MAX_ANEXO_CHARS) });
                }
            }
        };
        await lerAnexos();
        if (anexos.length || imagens.length) await ev('anexo', `Anexos considerados: ${anexos.length + imagens.length}.`);

        // ---- Orquestrador
        const acervoLigado = labDoOrgao(org).acervo.ativo;
        const eu = pessoaDe(uid, vinculo!, nome);
        const leitor = acervoLigado ? leitorDoAcervo(db, orgId, vinculo!, eu, {}) : null;
        // Etapa 9: o perfil da conversa diz quais agentes, skills, pipelines e ferramentas valem.
        // C6: perfil restrito a unidades ou pessoas só vale para quem está nelas; os outros caem no padrão.
        const quemT = perso.perfis.some((f) => f.unidades.length || f.pessoas.length) ? { uid, unidades: await unidadesDa(db, orgId, uid) } : undefined;
        // Meu assistente: sem escolha na conversa vale o perfil da pessoa, e o que ela escondeu não entra.
        const R = P.resolverComPrefs(perso, turno.perfil, quemT, await lerPrefs(db, orgId, uid, perso, quemT));
        if (turno.perfil && R.perfil && R.perfil.id !== turno.perfil) await ev('aviso', `O perfil escolhido não está disponível para você; usei o perfil ${R.perfil.nome}.`);
        const podeBuscar = !!leitor && R.ferramentas.includes('acervo_buscar');
        const podeLer = !!leitor && R.ferramentas.includes('acervo_ler');
        const notas: Array<{ de: string; texto: string }> = [];
        /** G2: lacunas declaradas pelos agentes (contrato de saída), levadas à rodada de complemento. */
        const lacunasAgentes: string[] = [];
        /** G3: agentes que saíram com confiança baixa ou lacunas, e a nota do crítico (uso agregado, só números). */
        const usoBaixas = new Set<string>(); const usoLacunas = new Set<string>();
        let notaCritico: A.NotaCritico | null = null;
        const skillsEmUso: P.Skill[] = [];
        /** Método do parecerista para o redator, sem repetir quando uma skill em uso já o traz (a "Parecer" da biblioteca v6). */
        const metodo = () => (skillsEmUso.some((k) => k.instrucoes.includes(PR.METODO_PARECERISTA)) ? '' : metodoParecer);
        let plano: Array<{ texto: string; feito: boolean }> = [];
        const buscas: Array<{ consulta: string; achou: number; filtros?: string }> = [];
        // G1: a taxonomia do órgão dá os filtros que o orquestrador pode pedir na busca.
        const taxonomia = podeBuscar ? (await lerIAdoAcervo(db, orgId)).taxonomia : null;
        const leituras: Record<string, string> = {};
        const vistas = new Set<string>();
        const feitas = new Set<string>();
        // Contexto da tela (etapa 8): o registro aberto entra como fonte inicial, se estiver
        // no acervo e a pessoa o vir pelo módulo de origem (mesma conferência da busca).
        const ctx = contextoLimpo(turno.contexto);
        let perguntaComTela = pergunta;
        if (ctx) {
            perguntaComTela = `${pergunta}\n(A pessoa está com esta tela aberta: ${NOME_FONTE[ctx.modulo]}, ${ctx.rotulo}.)`;
            let doRegistro: Array<{ id: string; d: Record<string, any> }> = [];
            if (leitor) {
                const snap = await db.collection(COL_DOCS).where('organization_id', '==', orgId)
                    .where('fonte.modulo', '==', ctx.modulo).where('fonte.registro_id', '==', ctx.id).limit(30).get();
                const vivos = snap.docs.map((x) => ({ id: x.id, d: x.data() })).filter((x) => !x.d.excluido);
                await leitor.conferirFontes(vivos);
                doRegistro = vivos.filter((x) => leitor.ve(x.id, x.d)).slice(0, esf.fontes);
            }
            for (const { id, d } of doRegistro) {
                vistas.add(`${id}:0`);
                fontes.push({
                    n: fontes.length + 1, doc_id: id, titulo: String(d.titulo || 'Documento'), pag_ini: 0, pag_fim: 0,
                    trecho: String(d.ementa?.assunto || d.descricao || '').slice(0, 1200), rotulo: d.fonte?.rotulo || null,
                });
            }
            await ev('contexto', doRegistro.length
                ? `Tela aberta: ${ctx.rotulo}. ${doRegistro.length} documento(s) dele no acervo entraram como fonte: ${fontes.map((f) => `[${f.n}] ${f.titulo}`).join('; ')}.`
                : `Tela aberta: ${ctx.rotulo}. O registro não está no acervo (ou você não o vê por lá); só as ferramentas dos módulos, se ligadas no perfil, o leem ao vivo.`);
        }
        // ---- Etapa 12: memória (órgão + pessoal) vai ao redator; o projeto da conversa dá instruções e fontes fixas.
        const memoria = await lerMemoria(db, orgId, uid);
        const blocoMem = PJ.blocoMemoria(memoria.orgao, memoria.pessoal);
        if (blocoMem) await ev('memoria', `Memória considerada: ${memoria.orgao.length} item(ns) do órgão e ${memoria.pessoal.length} seu(s).`);

        // ---- B6: cache por sentido (desligado por padrão). Só a primeira pergunta da conversa, da mesma pessoa, sem anexos,
        // tela, pipeline nem ações, com o mesmo esforço, perfil, projeto, memória, instruções e redator. As fontes da resposta
        // guardada são conferidas agora: se alguma sumiu, mudou depois ou a pessoa não a vê mais, responde de novo.
        const sc = cfg.cache_semantico;
        let semantico: { ref: admin.firestore.DocumentReference; chave: string; vetor: number[] } | null = null;
        if (sc.ligado && !au && !va && turno.sem_cache !== true && !anteriores.length && !resumoConversa && !anexos.length && !imagens.length
            && !turno.contexto && !turno.pipeline && (turno.modo || 'perguntar') === 'perguntar') {
            const vet = await lerVetores(db, orgId);
            if (!vet.ativo) await ev('aviso', 'O cache por sentido está ligado, mas o órgão não escolheu o modelo de vetores (IA do acervo): segui sem ele.');
            else {
                const emb = await executarEmbedding(db, { orgId, uid, nome, finalidade: 'assistente:cache', ...vet.ativo, textos: [pergunta.slice(0, 2000)], dimensao: dimensaoPedida(vet.ativo.modelo) });
                custo += emb.custo_brl;
                const vetor = ajustarVetor(emb.vetores[0] || [], vet.ativo.modelo);
                const chave = createHash('sha256').update(JSON.stringify([esforcoId, R.perfil?.id || null, R.skills.map((k) => k.id).join(), R.pipelines.map((x) => x.id).join(), conv.projeto || null, blocoMem, cfg.identidade, cfg.modelos.redator, chaveModelo(vet.ativo)])).digest('hex');
                const guardadas = (await db.collection(COL_CACHE_SEMANTICO).where('organization_id', '==', orgId).where('uid', '==', uid).where('chave', '==', chave).orderBy('criado_em', 'desc').limit(100).get())
                    .docs.map((d) => ({ ...d.data(), vetor: (d.data().vetor || []) as number[], expira_ms: d.data().expira_em?.toMillis?.() || 0, criado_ms: d.data().criado_em?.toMillis?.() || 0 }));
                const achada = A.maisParecida(vetor, guardadas, 1 - (1 - sc.limiar) * escalaDistancia(vet.ativo), Date.now()) as (typeof guardadas[number] & { similaridade: number; pergunta?: string; resposta?: string; fontes?: A.FonteTurno[]; conferencia?: unknown }) | null;
                semantico = { ref: db.collection(COL_CACHE_SEMANTICO).doc(), chave, vetor };
                if (achada?.resposta) {
                    const ids = [...new Set((achada.fontes || []).map((f) => f.doc_id).filter(Boolean))] as string[];
                    const vivos = (await Promise.all(ids.map((id) => db.collection(COL_DOCS).doc(id).get())))
                        .filter((x) => x.exists && x.data()!.organization_id === orgId && !x.data()!.excluido
                            && (x.data()!.atualizado_em?.toMillis?.() || 0) <= achada.criado_ms)
                        .map((x) => ({ id: x.id, d: x.data()! }));
                    if (leitor && vivos.length) await leitor.conferirFontes(vivos);
                    const fontesOk = vivos.length === ids.length && (!ids.length || (!!leitor && vivos.every((x) => leitor.ve(x.id, x.d))));
                    if (fontesOk) {
                        const quando = new Date(achada.criado_ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
                        await ev('cache', `Resposta reaproveitada de uma pergunta parecida (${Math.round(achada.similaridade * 100)}% de semelhança) que você fez em ${quando}: "${String(achada.pergunta || '').slice(0, 200)}". As fontes foram conferidas agora. O redator não foi chamado. Para gerar outra, use "Responder de novo".`);
                        return await fechar('concluido', { resposta: achada.resposta, fontes: achada.fontes || [], plano: [], cache_semantico: { pergunta: String(achada.pergunta || ''), similaridade: achada.similaridade }, ...(achada.conferencia ? { conferencia: achada.conferencia } : {}) });
                    }
                    await ev('cache', 'Havia uma resposta para uma pergunta parecida, mas alguma fonte dela mudou, saiu do acervo ou você não a vê mais: respondi de novo.');
                }
            }
        }
        let projeto: { id: string; d: Record<string, any> } | null = null;
        const leitoresProjeto: Array<ReturnType<typeof leitorDoAcervo>> = [];
        if (conv.projeto) {
            const r = await projetoDe(db, orgId, uid, conv.projeto);
            if ('aviso' in r) await ev('aviso', r.aviso);
            else {
                projeto = r;
                const pj = r.d;
                if (pj.instrucoes) perguntaComTela = `${perguntaComTela}\n(Conversa do projeto «${pj.nome}». Instruções do projeto: ${pj.instrucoes})`;
                let fixos: Array<{ id: string; d: Record<string, any> }> = [];
                if (leitor && (pj.docs || []).length) {
                    const snaps = await db.getAll(...pj.docs.map((id: string) => db.collection(COL_DOCS).doc(id)));
                    const vivos = snaps.filter((x) => x.exists && x.data()!.organization_id === orgId && !x.data()!.excluido).map((x) => ({ id: x.id, d: x.data()! }));
                    await leitor.conferirFontes(vivos);
                    fixos = vivos.filter((x) => leitor.ve(x.id, x.d));
                    for (const { id, d } of fixos) {
                        if (vistas.has(`${id}:0`)) continue;
                        vistas.add(`${id}:0`);
                        fontes.push({ n: fontes.length + 1, doc_id: id, titulo: String(d.titulo || 'Documento'), pag_ini: 0, pag_fim: 0, trecho: String(d.ementa?.assunto || d.descricao || d.inicio || '').slice(0, 1200), rotulo: d.fonte?.rotulo || null });
                    }
                }
                if (leitor) for (const col of pj.colecoes || []) leitoresProjeto.push(leitorDoAcervo(db, orgId, vinculo!, eu, { colecao: col }));
                const fora = (pj.docs || []).length - fixos.length;
                await ev('projeto', `Projeto: ${pj.nome}.${fixos.length ? ` ${fixos.length} documento(s) fixo(s) entraram como fonte.` : ''}${leitoresProjeto.length ? ` As buscas olham primeiro ${leitoresProjeto.length} coleção(ões) do projeto.` : ''}${fora > 0 ? ` ${fora} documento(s) do projeto ficaram de fora (você não os vê ou o acervo está desligado).` : ''}`);
            }
        }
        await ev('entendimento', `Pedido recebido. Esforço: ${A.NOME_ESFORCO[esforcoId]} (até ${esf.iteracoes} passos e ${brl(esf.teto_brl)} na pesquisa).`);

        /** Busca híbrida com o acesso de quem pergunta; novas fontes entram numeradas. */
        const buscar = async (consulta: string, quem: string, filtros: A.FiltrosBusca | null = null) => {
            if (!leitor || !podeBuscar) { buscas.push({ consulta, achou: 0 }); return 0; }
            await ev('busca', `${quem}: buscando "${consulta}"${filtros ? ` (filtros: ${A.textoFiltros(filtros)})` : ''}.`);
            // Etapa 12: as coleções do projeto vêm primeiro; depois o acervo todo (sempre com o acesso de quem pergunta).
            const achados: Awaited<ReturnType<typeof leitor.buscarHibrido>>['itens'] = [];
            const rodar = async (f: A.FiltrosBusca | null) => {
                for (const l of [...leitoresProjeto, leitor]) {
                    try {
                        const r = await l.buscarHibrido(consulta, f || undefined);
                        if (r.aviso && l === leitor) await ev('aviso', r.aviso);
                        achados.push(...r.itens);
                    } catch (e) {
                        if (!(e instanceof InvalidoAcervo)) throw e;
                    }
                }
            };
            await rodar(filtros);
            // G1: filtro que não acha nada é tentado de novo sem filtro, uma vez.
            if (filtros && !achados.length) {
                await ev('aviso', 'Nada com esses filtros: refiz a busca sem eles.');
                filtros = null;
                await rodar(null);
            }
            // 6.79: páginas da wiki do órgão (revistas por quem cura) vêm antes dos demais achados da mesma busca.
            const daWiki = (it: (typeof achados)[number]) => (it.etiquetas || []).includes(ETIQUETA_WIKI);
            achados.sort((a, b) => Number(daWiki(b)) - Number(daWiki(a)));
            let novas = 0;
            for (const it of achados) {
                if (novas >= esf.fontes) break;
                const t = it.achado?.trecho;
                const chave = `${it.id}:${t?.pag_ini || 0}`;
                if (vistas.has(chave)) continue;
                vistas.add(chave);
                novas++;
                fontes.push({
                    n: fontes.length + 1, doc_id: it.id, titulo: it.titulo, pag_ini: t?.pag_ini || 0, pag_fim: t?.pag_fim || 0,
                    trecho: (t?.texto || it.trecho || it.ementa_assunto || it.descricao || '').slice(0, 1200), rotulo: it.fonte?.rotulo || (daWiki(it) ? 'Wiki do órgão' : null),
                });
            }
            buscas.push({ consulta, achou: novas, ...(filtros ? { filtros: A.textoFiltros(filtros) } : {}) });
            await ev('fonte', novas ? `Encontrei ${novas} fonte(s): ${fontes.slice(-novas).map((f) => `[${f.n}] ${f.titulo}`).join('; ')}` : 'A busca não trouxe fontes novas.');
            return novas;
        };
        /** Agente do órgão: busca própria (se a ferramenta dele e a do perfil estiverem ligadas) e uma chamada com as instruções e skills dele. */
        const rodarAgente = async (ag: P.Agente, tarefa: string, extra: string, buscarAntes = true) => {
            rota.add(ag.id);
            await ev('agente', `Agente ${ag.nome}: ${tarefa.slice(0, 200)}`);
            if (buscarAntes && ag.ferramentas.includes('acervo_buscar')) await buscar(tarefa.slice(0, 300), `Agente ${ag.nome}`);
            const sks = perso.skills.filter((k) => k.ativo && ag.skills.includes(k.id));
            // C2: contexto isolado — o agente recebe a tarefa, o pedido e as fontes, sem as notas dos outros agentes (o que
            // ele precisar de outro passo vem na tarefa); devolve no contrato de saída, e a trilha mostra a confiança.
            const lista = ag.modelos.length ? ag.modelos : cfg.modelos.orquestrador;
            const msgs = [{ role: 'user' as const, content: `TAREFA: ${tarefa}\n\nPEDIDO DA PESSOA: ${perguntaComTela}${extra ? `\n\n${extra}` : ''}\n\n${A.blocoFontes(fontes, leituras, anexos)}` }];
            let texto = (await chamarCom(lista, `Agente ${ag.nome}`, `assistente:agente:${ag.id}`, P.sistemaAgente(ag, sks), msgs, 1500, false, undefined, ag.temperatura)).trim().slice(0, 6000);
            let nota = A.lerNotaAgente(texto);
            // D3 (supervisor, como no Lexio): saída fora do contrato com reserva configurada → uma nova tentativa no modelo reserva.
            if (!nota.confianca && lista.length > 1 && !(await parou())) {
                await ev('agente', `Agente ${ag.nome}: a resposta veio fora do formato; tentando de novo com o modelo reserva.`);
                const outra = (await chamarCom(lista.slice(1), `Agente ${ag.nome} (reserva)`, `assistente:agente:${ag.id}`, P.sistemaAgente(ag, sks), msgs, 1500, false, undefined, ag.temperatura)).trim().slice(0, 6000);
                const n2 = A.lerNotaAgente(outra);
                if (outra && (n2.confianca || !texto)) { texto = outra; nota = n2; }
            }
            lacunasAgentes.push(...nota.lacunas.map((x) => `${ag.nome}: ${x}`));
            if (nota.confianca === 'baixa') usoBaixas.add(ag.id);
            if (nota.lacunas.length) usoLacunas.add(ag.id);
            if (nota.confianca) await ev('agente', `Agente ${ag.nome}: confiança ${A.NOME_CONFIANCA[nota.confianca]}${nota.lacunas.length ? `; lacunas: ${nota.lacunas.join('; ').slice(0, 200)}` : ''}.`);
            return texto;
        };
        /** Skill: instruções vão ao redator; documentos de referência entram como fontes (com o acesso de quem pergunta). */
        const carregarSkill = async (sk: P.Skill) => {
            rota.add(sk.id);
            await ev('skill', `Skill em uso: ${sk.nome}.`);
            if (!leitor || !sk.referencias.length) return;
            const snaps = await Promise.all(sk.referencias.map((id) => db.collection(COL_DOCS).doc(id).get()));
            const vivos = snaps.filter((x) => x.exists && x.data()!.organization_id === orgId && !x.data()!.excluido).map((x) => ({ id: x.id, d: x.data()! }));
            await leitor.conferirFontes(vivos);
            for (const { id, d } of vivos.filter((x) => leitor.ve(x.id, x.d))) {
                if (vistas.has(`${id}:0`)) continue;
                vistas.add(`${id}:0`);
                fontes.push({ n: fontes.length + 1, doc_id: id, titulo: String(d.titulo || 'Documento'), pag_ini: 0, pag_fim: 0, trecho: String(d.ementa?.assunto || d.descricao || d.inicio || '').slice(0, 1200), rotulo: d.fonte?.rotulo || null });
            }
            const fora = sk.referencias.length - vivos.filter((x) => leitor.ve(x.id, x.d)).length;
            if (fora) await ev('aviso', `${fora} documento(s) de referência da skill ${sk.nome} não estão acessíveis para você e ficaram de fora.`);
        };
        /** Pipeline: grupos de passos em sequência; passos "junto com o anterior" em paralelo. Devolve a saída do último passo. */
        const rodarPipeline = async (pl: P.Pipeline, entrada: string) => {
            rota.add(pl.id);
            await ev('pipeline', `Pipeline ${pl.nome}: ${pl.passos.length} passo(s).`);
            // D1: a skill da peça final vai ao redator dos passos (e traz a checagem dela).
            const skPl = pl.skill ? R.skills.find((k) => k.id === pl.skill) : undefined;
            if (skPl && !skillsEmUso.includes(skPl)) { skillsEmUso.push(skPl); await carregarSkill(skPl); }
            const saidas: Record<string, string> = {};
            let ultima = '';
            for (const grupo of P.gruposDePassos(pl.passos)) {
                if (await parou()) break;
                if (custo >= esf.teto_brl) { await ev('aviso', `O teto de custo do esforço (${brl(esf.teto_brl)}) foi atingido no meio do pipeline: parei nos passos feitos.`); break; }
                if (Date.now() > ate - 120_000) { await ev('aviso', 'O tempo do turno está acabando: parei o pipeline nos passos feitos.'); break; }
                // C3: passo com condição pula sem custo quando a saída do passo anterior não a atende.
                const rodam: P.Passo[] = [];
                for (const ps of grupo) {
                    const c = P.passoRoda(ps, saidas);
                    if (c.roda) { rodam.push(ps); if (c.motivo) await ev('pipeline', `Passo «${ps.titulo}»: roda, porque ${c.motivo}.`); } else { saidas[ps.id] = ''; await ev('pipeline', `Passo «${ps.titulo}» pulado: ${c.motivo}.`); }
                }
                for (const ps of rodam) if (ps.buscar) await buscar(P.preencher(ps.buscar, entrada, saidas).slice(0, 300), `Pipeline ${pl.nome}, ${ps.titulo}`);
                const feitos = await Promise.all(rodam.map(async (ps) => {
                    const anteriores = P.anterioresNaoUsados(ps.instrucao, saidas);
                    const instr = `PASSO DO PIPELINE «${ps.titulo}»: ${P.preencher(ps.instrucao, entrada, saidas)}${anteriores ? `\n\n${anteriores}` : ''}`;
                    const ag = perso.agentes.find((x) => x.id === ps.agente);
                    if (ag) return [ps.id, await rodarAgente(ag, instr, `ENTRADA: ${entrada}`)] as const;
                    await ev('agente', `Pipeline ${pl.nome}, ${ps.titulo}: ${ps.agente === 'redator' ? 'Redator' : 'Pesquisador'}.`);
                    const papel: A.Papel = ps.agente === 'pesquisador' ? 'pesquisador' : 'redator';
                    const sistema = papel === 'redator' ? [A.sistemaRedator(cfg.identidade), blocoMem, metodo(), ...skillsEmUso.map(P.blocoSkill)].filter(Boolean).join('\n\n')
                        : 'Você é o PESQUISADOR. Extraia das fontes só o que a instrução pede, fiel ao original, citando [N] e a página. Até 400 palavras.';
                    const t = await chamar(papel, sistema, [{ role: 'user', content: `ENTRADA: ${entrada}\n\n${instr}\n\n${A.blocoFontes(fontes, leituras, anexos, notas)}` }], esf.max_tokens);
                    return [ps.id, t.trim()] as const;
                }));
                for (const [id, t] of feitos) { saidas[id] = t; if (t) ultima = t; }
            }
            return ultima;
        };

        const marcarPasso = async (passo?: number) => {
            if (!passo || !plano.length) return;
            plano = plano.map((p, i) => ({ ...p, feito: p.feito || i < passo - 1 }));
            await tRef.update({ plano });
            await naBarra({ feitos: plano.filter((x) => x.feito).length, etapa: plano.find((x) => !x.feito)?.texto || 'Escrevendo a resposta' });
        };

        // ---- Etapa 10: ferramentas de leitura dos módulos, com a identidade de quem pergunta.
        const ativosMod = await gruposAtivos(db, org);
        const ops = F.operacoesDe(R.ferramentas, ativosMod);
        const ctxF: CtxFerramentas = {
            db, orgId, uid, nome, org, restrito: (await db.collection('labConfig').doc(orgId).get()).data()?.ferramentas?.restrito === true,
            ...(au ? { rotulo: `${nome} (ação automática «${au.nome}»)` } : {}),
        };
        // ---- Etapa 13: conectores que o órgão ligou (só se o perfil tiver a ferramenta "conectores"); até 6 chamadas por turno.
        const cfgCon = R.ferramentas.includes('conectores') ? await lerConectores(db, orgId) : null;
        const opsCon = cfgCon ? K.operacoesConectores(cfgCon) : [];
        let usosCon = 0;
        const conectar = async (op: string, bruto: unknown, quem: string) => {
            let a = bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? bruto as Record<string, any> : {};
            // A10 (LLM02): dados pessoais não saem do SIGO para web, páginas, GitHub ou MCP (o DataJud recebe só o número CNJ).
            if (op !== 'datajud_processo') {
                const m = SG.mascararArgs(a);
                if (m.tipos.length) { a = m.valor as Record<string, any>; await ev('aviso', `Proteção de dados: tirei ${m.tipos.join(', ')} do que ia para fora do SIGO (${op}).`); }
            }
            const desc = Object.entries(a).filter(([k]) => k !== 'args').map(([k, v]) => `${k}=${String(v).slice(0, 80)}`).join(', ');
            await ev('ferramenta', `${quem === 'Consulta ao módulo' ? 'Conector externo' : quem}: ${op}${desc ? ` (${desc})` : ''}.`);
            try {
                if (!cfgCon || !opsCon.some((o) => o.id === op)) throw new AvisoFerramenta('Este conector não está disponível neste perfil ou no órgão.');
                if (++usosCon > 6) throw new AvisoFerramenta('Até 6 chamadas a conectores por resposta.');
                const r = await usarConector({ db, orgId, uid, nome }, cfgCon, op, a);
                const n = fontes.length + 1;
                fontes.push({ n, doc_id: '', titulo: r.titulo, pag_ini: 0, pag_fim: 0, trecho: r.texto.slice(0, 2000), rotulo: null, link: r.link, externa: true });
                leituras[String(n)] = r.texto;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 1 });
                await ev('fonte', `[${n}] ${r.titulo}`);
            } catch (e) {
                if (!(e instanceof AvisoFerramenta)) throw e;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 0 });
                await ev('aviso', e.message);
            }
        };
        // 6.72: relatórios pedidos neste turno (só o pedido; o arquivo é refeito quando a pessoa baixa).
        const relatorios: RL.RelatorioTurno[] = [];
        /** Uma consulta a um módulo: o resultado vira fonte numerada com o link da tela; falta de acesso vira aviso. */
        const consultar = async (op: string, bruto: unknown, quem: string) => {
            if (K.OPS_CONECTORES.has(op)) return conectar(op, bruto, quem);
            const a = F.argsLimpos(bruto);
            const spec = op === 'relatorio' ? RL.specLimpa(bruto) : null;
            const desc = Object.entries(spec || a).filter(([k, v]) => v && !(k === 'dias' && v === 30)).map(([k, v]) => `${k}=${v}`).join(', ');
            await ev('ferramenta', `${quem}: ${op}${desc ? ` (${desc})` : ''}.`);
            try {
                // 6.71: as operações da central (andamento da IA, erros, uso, situação) valem em qualquer perfil.
                if (op === 'relatorio' && relatorios.length >= 4) throw new AvisoFerramenta('Até 4 relatórios por resposta: peça o resto em seguida.');
                const r = op === 'relatorio' ? await consultarRelatorio(ctxF, bruto, { permitidos: R.ferramentas, ativos: ativosMod })
                    : CT.OP_OPERACAO.has(op) ? await consultarCentral(ctxF, op, a, bruto) : await consultarModulo(ctxF, op, a, R.ferramentas, ativosMod);
                const rel = (r as { relatorio?: Omit<RL.RelatorioTurno, 'id'> }).relatorio;
                // O mesmo pedido duas vezes (a pré-consulta e o modelo) vira um cartão só.
                if (rel && !relatorios.some((x) => JSON.stringify(x.spec) === JSON.stringify(rel.spec))) {
                    relatorios.push({ id: `r${relatorios.length + 1}`, ...rel });
                    await tRef.update({ relatorios });
                }
                const n = fontes.length + 1;
                fontes.push({ n, doc_id: '', titulo: r.titulo, pag_ini: 0, pag_fim: 0, trecho: r.texto.slice(0, 2000), rotulo: null, link: r.link });
                leituras[String(n)] = r.texto;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 1 });
                await ev('fonte', `[${n}] ${r.titulo}`);
                return 1;
            } catch (e) {
                if (!(e instanceof AvisoFerramenta)) throw e;
                buscas.push({ consulta: `${op} ${desc}`.trim(), achou: 0 });
                await ev('aviso', e.message);
                return 0;
            }
        };
        // ---- Etapa 11 (D5): ações nos módulos que a pessoa pode comandar agora (órgão ligou + atribuição; a tela confere o resto).
        const modo = L.modoDe(turno.modo);
        const cfgAcoes = await lerConfigAcoes(db, orgId);
        const minhasUnidades = await unidadesDa(db, orgId, uid);
        const minhasAcoes = L.acoesDa(cfgAcoes, uid, minhasUnidades, ativosMod);
        const propostas: Proposta[] = [];
        // Etapa 14: emergência do órgão ou da plataforma faz tudo virar proposta; o modo da ação automática decide o que roda sozinho.
        const trava = minhasAcoes.length ? await (require('./automacoes') as typeof import('./automacoes')).motivoAgirParado(db, orgId) : null;
        if (trava?.motivo && (au || modo === 'automatico')) await ev('aviso', `${trava.motivo} Nada roda sozinho: as ações ficam como propostas.`);
        let itensAuto = 0;
        // A10 (LLM01 e LLM06): conteúdo de fora do SIGO, ou com cara de ordem para a IA, deixa o turno "contaminado":
        // daí em diante nenhuma ação roda sozinha (nem no modo automático, nem em ação automática); vira proposta.
        const conferidas = new Set<string>();
        let contaminado = '';
        let avisouContaminado = false;
        const conferirSeguranca = async () => {
            for (const x of anexos) {
                const k = `anexo:${x.n}`;
                if (conferidas.has(k)) continue;
                conferidas.add(k);
                if (SG.suspeitaInjecao(x.texto)) {
                    contaminado = 'texto com cara de ordem para a IA';
                    await ev('aviso', `O anexo ${x.n} (${x.nome}) tem texto que parece uma ordem para a IA. Tratei como dado, sem segui-lo; confira a resposta.`);
                }
            }
            for (const f of fontes) {
                const t = leituras[String(f.n)] || f.trecho;
                const k = `${f.n}:${t.length}`;
                if (conferidas.has(k)) continue;
                conferidas.add(k);
                if (f.externa && !contaminado) contaminado = 'conteúdo de fora do SIGO';
                if (SG.suspeitaInjecao(`${f.titulo}\n${t}`)) {
                    contaminado = 'texto com cara de ordem para a IA';
                    await ev('aviso', `A fonte [${f.n}] tem texto que parece uma ordem para a IA. Tratei como dado, sem segui-lo; confira a resposta.`);
                }
            }
        };
        const propor = async (id: string, bruto: unknown) => {
            const acao = minhasAcoes.find((x) => x.id === id);
            if (!acao) { await ev('aviso', L.podeComandar(cfgAcoes, id, uid, minhasUnidades) || `A ação "${id}" não está disponível.`); return; }
            if (propostas.length >= 5) { await ev('aviso', 'Até 5 propostas de ação por resposta: peça o resto em seguida.'); return; }
            try {
                let pr = await prepararProposta(ctxF, acao, L.argsAcao(acao, bruto));
                if (au) {
                    // Limite de itens da ação automática: o que passar fica de fora (aviso na trilha).
                    const livres = Math.max(0, au.max_itens - itensAuto);
                    const pend = pr.itens.filter((x) => x.situacao === 'pendente');
                    if (pend.length > livres) {
                        const fora = new Set(pend.slice(livres));
                        pr = { ...pr, itens: pr.itens.filter((x) => !fora.has(x)) };
                        await ev('aviso', `Limite da ação automática: ${fora.size} registro(s) ficaram de fora (até ${au.max_itens} por execução).`);
                    }
                    itensAuto += Math.min(pend.length, livres);
                    if (!pr.itens.some((x) => x.situacao === 'pendente')) return;
                }
                const validos = pr.itens.filter((x) => x.situacao === 'pendente').length;
                await conferirSeguranca();
                const sozinhaAntes = !trava?.motivo && (au ? !au.simular && U.rodaNaAutomacao(au.modo as U.ModoAuto, acao, trava?.irreversiveis === true) : L.rodaSozinha(cfgAcoes, acao.id, modo));
                if (sozinhaAntes && contaminado && !avisouContaminado) {
                    avisouContaminado = true;
                    await ev('aviso', `Proteção contra injeção: entrou ${contaminado} nesta resposta, então as ações ficam como propostas para aprovação, sem rodar sozinhas.`);
                }
                const sozinha = trava?.motivo || contaminado ? false
                    : au ? !au.simular && U.rodaNaAutomacao(au.modo as U.ModoAuto, acao, trava?.irreversiveis === true)
                        : L.rodaSozinha(cfgAcoes, acao.id, modo);
                if (sozinha) {
                    pr = { ...(await executarProposta(ctxF, pr)), automatica: true };
                    await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_EXECUTADA', pr, convId, turnoId, au ? { automacao: au.id, execucao: au.exec } : {}, au?.nome);
                    await ev('acao', `Feito ${au ? `pela ação automática «${au.nome}»` : 'no modo automático'}: ${pr.nome} em ${pr.itens.filter((x) => x.situacao === 'feito').length} de ${validos} registro(s).`);
                } else if (au?.simular) {
                    pr = { ...pr, situacao: 'simulada' };
                    await ev('acao', `Simulação: faria ${pr.nome} em ${validos} registro(s). Nada foi executado.`);
                }
                else await ev('acao', `Proposta preparada: ${pr.nome} em ${validos} registro(s). Aguarda ${au ? 'a aprovação da pessoa responsável' : 'sua aprovação'}${pr.irreversivel ? ' (irreversível: pede confirmação expressa)' : ''}.`);
                propostas.push(pr);
                await tRef.update({ propostas });
                notas.push({ de: 'Ações nos módulos', texto: resumoProposta(pr) });
            } catch (e) {
                if (!(e instanceof L.InvalidoAcao || e instanceof AvisoFerramenta)) throw e;
                await ev('aviso', `Não deu para preparar "${acao.nome}": ${e.message}`);
            }
        };
        const blocoAcoes = minhasAcoes.length ? `${L.blocoAcoes(minhasAcoes)}\nMODO DA CONVERSA: ${L.NOME_MODO[modo]}.${modo === 'planejar' ? ' Proponha todas as ações do pedido; a pessoa aprova o plano inteiro de uma vez.' : ''}` : '';

        // Contexto da tela: com a ferramenta do módulo ligada, o registro é lido ao vivo (o acervo só tem o que a fonte interna pôs).
        if (ctx && F.OPERACAO.get(ABRIR_DO_MODULO[ctx.modulo] || '') && ops.some((o) => o.id === ABRIR_DO_MODULO[ctx.modulo])) {
            await consultar(ABRIR_DO_MODULO[ctx.modulo], { registro: ctx.id }, 'Tela aberta');
        }
        // 6.71: pergunta sobre o andamento da IA já chega ao orquestrador com a leitura ao vivo (nunca "não sei").
        const labAgora = labDoOrgao(org);
        const mapa = CT.mapaSigo(ativosMod, { acervo: labAgora.acervo.ativo, assistente: labAgora.assistente.ativo, agente: labAgora.agente_tela.ativo });
        if (CT.perguntaSobreAndamento(pergunta)) await consultar('ia_andamento', {}, 'IA do órgão');
        // 6.72: pedido de relatório ou planilha de um tema já chega com os números lidos (o modelo não copia registros).
        else { const pr = RL.pedidoDeRelatorio(pergunta); if (pr) await consultar('relatorio', pr, 'Relatório'); }
        // Etapa 12: registros fixos do projeto, lidos ao vivo pela função da tela com o acesso de quem pergunta.
        for (const r of (projeto?.d.registros || []) as PJ.RegistroProjeto[]) {
            if (await parou()) break;
            await ev('ferramenta', `Projeto: abrindo ${PJ.NOME_MODULO_REGISTRO[r.modulo]}, ${r.titulo}.`);
            try {
                const a = await abrirRegistro(ctxF, r, ativosMod);
                const n = fontes.length + 1;
                fontes.push({ n, doc_id: '', titulo: a.titulo, pag_ini: 0, pag_fim: 0, trecho: a.texto.slice(0, 2000), rotulo: null, link: a.link });
                leituras[String(n)] = a.texto;
                await ev('fonte', `[${n}] ${a.titulo}`);
            } catch (e) {
                if (!(e instanceof AvisoFerramenta)) throw e;
                await ev('aviso', `Registro do projeto fora: ${r.titulo} (${e.message})`);
            }
        }

        const comPerso = R.agentes.length + R.skills.length + R.pipelines.length > 0;
        if (R.perfil) await ev('entendimento', `Perfil: ${R.perfil.nome}.`);

        // ---- B1: conferência das citações frase a frase (regras sem custo; verificador de IA se o órgão ligou e `comIA`).
        const conferirTexto = async (r: string, comIA: boolean): Promise<CF.Conferencia | null> => {
            if (cfg.conferencia === 'desligada') return null;
            const textosFontes = Object.fromEntries(fontes.map((f) => [f.n, leituras[String(f.n)] || f.trecho]));
            const afs = CF.afirmacoes(r);
            const regras = CF.conferirRegras(afs, textosFontes, fontes.length);
            let ia: ReturnType<typeof CF.lerVerificador> = null;
            if (cfg.conferencia === 'ia' && afs.length && comIA) {
                ia = CF.lerVerificador(await chamar('critico', CF.SISTEMA_VERIFICADOR, [{ role: 'user', content: CF.pedidoVerificador(afs, A.blocoFontes(fontes, leituras, [])) }], 1200, true), afs);
                if (!ia) await ev('aviso', 'O verificador de citações não respondeu de forma legível; ficou só a conferência por regras.');
            }
            const c = CF.juntar(cfg.conferencia, afs.length, regras, ia);
            await ev('conferencia', CF.resumoConferencia(c));
            return c;
        };

        // ---- D1: checagem da peça sem IA (regras das skills em uso e normas revogadas).
        const checarPeca = async (r: string): Promise<CK.Checagem | null> => {
            const c = CK.checar(r, skillsEmUso);
            // Etapa 5 da legislação: artigo citado que não existe na lei e lei revogada, pelo acervo (docs/LEGISLACAO.md).
            if (ativosMod.legislacao) c.avisos.push(...await avisosLegislacao(r, c.avisos));
            if (!skillsEmUso.some((k) => k.checagem.length) && !c.avisos.length) return null;
            await ev('conferencia', CK.resumoChecagem(c));
            return c;
        };
        const motivosChecagem = (c: CK.Checagem | null) => [...(c?.falhas.length ? [`checagem da peça: ${c.falhas.join('; ')}`] : []), ...(c?.avisos.length ? [`confira: ${c.avisos.join('; ')}`] : [])];

        // Pipeline escolhido pela pessoa: roda a receita direto, sem orquestrador nem redator (C3: com revisão final, se ligada).
        if (turno.pipeline) {
            const pl = R.pipelines.find((x) => x.id === turno.pipeline);
            if (!pl) { const m = 'Este pipeline não está mais disponível no perfil.'; await ev('erro', m); return await fechar('erro', { erro: m }); }
            let resposta = await rodarPipeline(pl, perguntaComTela);
            if (await parou()) { await ev('parado', 'Parado por você.'); return await fechar('parado', { fontes }); }
            if (!resposta) throw new ErroIA('O pipeline não produziu saída.', false);
            // C3: revisão final do pipeline rodado direto — conferência das citações (como o órgão configurou) e crítico;
            // abaixo da nota mínima ou com citação a conferir, o redator reescreve uma vez.
            let conferenciaP: CF.Conferencia | null = null;
            let checagemP = await checarPeca(resposta);
            if (pl.revisar && !(await parou())) {
                await ev('critica', `Revisão final do pipeline ${pl.nome}.`);
                conferenciaP = await conferirTexto(resposta, true);
                const baseP = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos)}`;
                const nota = A.lerNota(await chamar('critico', A.SISTEMA_CRITICO, [{ role: 'user', content: `${baseP}\n\nRESPOSTA:\n${resposta}` }], 600, true));
                if (!nota) await ev('aviso', 'O crítico não deu uma nota legível; mantive a saída do pipeline.');
                else await ev('critica', `Crítico: ${A.textoNota(nota)}${nota.problemas.length ? `. Observações: ${nota.problemas.join('; ')}` : '.'}`);
                const motivos = [...(nota && nota.nota < cfg.nota_minima ? nota.problemas : []), ...(conferenciaP?.problemas.length ? [`citações a conferir: ${CF.pedidoCorrecao(conferenciaP)}`] : []), ...motivosChecagem(checagemP)];
                if ((nota && nota.nota < cfg.nota_minima) || conferenciaP?.problemas.length || checagemP?.falhas.length) {
                    const nova = (await chamar('redator', [A.sistemaRedator(cfg.identidade), blocoMem, metodo()].filter(Boolean).join('\n\n'), [{ role: 'user', content: `${baseP}\n\nRASCUNHO DO PIPELINE:\n${resposta}\n\nREESCREVA mantendo a estrutura e corrigindo: ${motivos.join('; ') || 'fidelidade às fontes'}. Cada número, data, artigo e norma tem de estar na fonte que você cita; se não estiver, tire a afirmação ou marque "(sem fonte)".` }], esf.max_tokens)).trim();
                    if (nova) { resposta = nova; await ev('critica', 'Saída do pipeline reescrita com as observações da revisão.'); conferenciaP = await conferirTexto(resposta, true); checagemP = await checarPeca(resposta); }
                }
            }
            const usadasP = new Set(A.citacoesUsadas(resposta, fontes.length));
            await avisarPseud();
            await ev('fim', `Pronto em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}. Fontes citadas: ${usadasP.size}.`);
            return await fechar('concluido', { resposta, fontes: fontes.map((f) => ({ ...f, usada: usadasP.has(f.n) })), plano, ...(conferenciaP ? { conferencia: conferenciaP } : {}) });
        }

        // A7: o orquestrador classifica o pedido ao finalizar (só quando há redator de pedidos simples).
        const roteador = cfg.modelos.simples.length > 0;
        let complexidade: 'simples' | 'complexa' | null = null;
        // E1: pergunta de esclarecimento só no primeiro passo, fora de avaliação e de ação automática, e nunca duas vezes
        // seguidas (se o turno anterior já foi uma pergunta do assistente, agora ele responde com o que tem).
        const podeEsclarecer = cfg.esclarecer && !au && !va && !anteriores[anteriores.length - 1]?.esclarecimento;
        /** Ações de pesquisa (busca, leitura, agentes); usadas no laço e na rodada de complemento (G2). false = não é pesquisa. */
        const pesquisar = async (acao: A.AcaoOrq): Promise<boolean> => {
            if (acao.acao === 'buscar_acervo') {
                const filtros = taxonomia ? A.filtrosDaTaxonomia(acao.filtros, taxonomia) : null;
                for (const c of [acao.consulta, ...(acao.mais || [])]) {
                    if (custo >= esf.teto_brl || await parou()) break;
                    await buscar(c, 'Pesquisador do acervo', filtros);
                }
                return true;
            }
            if (acao.acao === 'delegar') {
                const ag = R.agentes.find((x) => x.id === acao.agente);
                if (!ag) { await ev('aviso', `O agente "${acao.agente}" não está disponível neste perfil.`); return true; }
                notas.push({ de: `Agente ${ag.nome}`, texto: await rodarAgente(ag, acao.tarefa, '') });
                return true;
            }
            // A9: subagentes em paralelo — as buscas de cada um rodam antes, em ordem (a numeração das fontes não se
            // embaralha); as chamadas aos modelos, ao mesmo tempo.
            if (acao.acao === 'delegar_varios') {
                const pares = acao.tarefas.map((t) => ({ t, ag: R.agentes.find((x) => x.id === t.agente) }));
                for (const x of pares.filter((y) => !y.ag)) await ev('aviso', `O agente "${x.t.agente}" não está disponível neste perfil.`);
                const ok = pares.filter((y): y is { t: typeof y.t; ag: P.Agente } => !!y.ag);
                if (!ok.length) return true;
                await ev('agente', `Em paralelo: ${ok.map((x) => x.ag.nome).join(', ')}.`);
                for (const x of ok) if (x.ag.ferramentas.includes('acervo_buscar')) await buscar(x.t.tarefa.slice(0, 300), `Agente ${x.ag.nome}`);
                const textos = await Promise.all(ok.map((x) => rodarAgente(x.ag, x.t.tarefa, '', false)));
                ok.forEach((x, k) => notas.push({ de: `Agente ${x.ag.nome}`, texto: textos[k] }));
                return true;
            }
            if (acao.acao === 'ler') {
                const f = fontes.find((x) => x.n === acao.fonte);
                if (!f || !f.doc_id || !leitor || !podeLer || leituras[String(f.n)]) return true;
                const s = await db.collection(COL_DOCS).doc(f.doc_id).get();
                const d = s.data();
                if (d && d.organization_id === orgId) await leitor.conferirFontes([{ id: s.id, d }]);
                if (!d || d.organization_id !== orgId || d.excluido || !leitor.ve(s.id, d)) { await ev('aviso', `A fonte [${f.n}] não está mais acessível.`); return true; }
                const t: TextoEstruturado | null = await textoGuardado(d.arquivo).catch(() => null);
                if (!t) return true;
                const base = Math.max(1, f.pag_ini || 1);
                const texto = t.paginas.filter((p) => p.n >= base - 1 && p.n <= base + 2)
                    .map((p) => `[p. ${p.n}]\n${p.blocos.map((b) => b.texto).join('\n\n')}`).join('\n\n').slice(0, MAX_LEITURA_CHARS);
                await ev('leitura', `Lendo [${f.n}] ${f.titulo}${f.pag_ini ? `, páginas em volta da ${f.pag_ini}` : ''}.`);
                leituras[String(f.n)] = texto.length > 4000 && (cfg.modelos.pesquisador.length > 0)
                    ? await chamar('pesquisador', 'Você é o PESQUISADOR. Extraia do texto só o que interessa ao pedido, fiel ao original, indicando a página [p. N]. Até 300 palavras.',
                        [{ role: 'user', content: `PEDIDO: ${pergunta}\n\nTEXTO:\n${texto}` }], 900)
                    : texto;
                return true;
            }
            return false;
        };
        for (let i = 1; i <= esf.iteracoes; i++) {
            if (await parou()) { await ev('parado', 'Parado por você.'); return await fechar('parado', { fontes }); }
            if (custo >= esf.teto_brl) { await ev('aviso', `O teto de custo do esforço (${brl(esf.teto_brl)}) foi atingido: fechei a pesquisa com o que já havia.`); break; }
            if (Date.now() > ate - 120_000) { await ev('aviso', 'O tempo do turno está acabando: fechei a pesquisa com o que já havia.'); break; }
            const estado = A.estadoParaOrquestrador({
                pergunta: perguntaComTela, historico, plano: plano.map((p) => p.texto), buscas, fontes,
                lidas: Object.keys(leituras).map((n) => `[${n}]`), anexos: anexos.map((a) => ({ n: a.n, nome: a.nome })), passo: i, total: esf.iteracoes,
                ...(comPerso || propostas.length ? { notas, skills: skillsEmUso.map((k) => k.nome) } : {}),
            });
            const sistema = A.sistemaOrquestrador({
                nome: cfg.identidade.nome, acervo: podeBuscar, anexos: anexos.length + imagens.length, ler: podeLer,
                agentes: R.agentes, skills: R.skills.filter((k) => !skillsEmUso.includes(k)), pipelines: R.pipelines, ferramentas: [...ops, ...CT.OPS_OPERACAO, RL.OP_RELATORIO, ...opsCon], acoes: blocoAcoes, central: `${CT.REGRA_OPERACAO}\n${RL.REGRA_RELATORIO}\n${mapa}`, roteador, esclarecer: podeEsclarecer && i === 1,
                ...(taxonomia ? { taxonomia: A.blocoTaxonomia(taxonomia) } : {}),
            });
            let acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: estado }], 600, true));
            if (!acao) acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: `${estado}\n\nLEMBRETE: responda APENAS com um objeto JSON de uma das ações.` }], 600, true));
            if (!acao) { await ev('aviso', 'O orquestrador não indicou um passo válido: segui para a resposta.'); break; }
            const ass = A.assinaturaAcao(acao);
            if (feitas.has(ass)) { await ev('aviso', 'O mesmo passo se repetiu: segui para a resposta.'); break; }
            feitas.add(ass);
            if (acao.acao === 'finalizar') { complexidade = acao.complexidade || null; break; }
            if (acao.acao === 'perguntar') {
                if (!podeEsclarecer || i > 1) continue;
                await ev('esclarecimento', `Antes de pesquisar, perguntei: ${acao.pergunta}`);
                await ev('fim', `Pergunta feita em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}.`);
                const resposta = [acao.pergunta, ...(acao.opcoes.length ? ['', ...acao.opcoes.map((o) => `- ${o}`)] : []), '', '*(Pergunta do assistente para entender o pedido antes de pesquisar. Escolha uma opção ou responda com suas palavras.)*'].join('\n');
                return await fechar('concluido', { resposta, fontes: [], plano: [], esclarecimento: { pergunta: acao.pergunta, opcoes: acao.opcoes } });
            }
            if (acao.acao === 'plano') {
                if (plano.length) continue;
                plano = acao.passos.map((texto) => ({ texto, feito: false }));
                await tRef.update({ plano });
                etapasBarra = plano.length + 1;
                await naBarra({ etapa: plano[0]?.texto || 'Pesquisando' });
                await ev('plano', `Plano: ${acao.passos.map((p, k) => `${k + 1}. ${p}`).join('; ')}`);
                continue;
            }
            await marcarPasso(acao.passo);
            if (await pesquisar(acao)) continue;
            if (acao.acao === 'usar_skill') {
                const sk = R.skills.find((x) => x.id === acao.skill);
                if (!sk) { await ev('aviso', `A skill "${acao.skill}" não está disponível neste perfil.`); continue; }
                if (!skillsEmUso.includes(sk)) { skillsEmUso.push(sk); await carregarSkill(sk); }
                continue;
            }
            if (acao.acao === 'consultar') {
                await consultar(acao.ferramenta, acao.args, 'Consulta ao módulo');
                continue;
            }
            if (acao.acao === 'propor') {
                await propor(acao.ferramenta, acao.args);
                continue;
            }
            if (acao.acao === 'rodar_pipeline') {
                const pl = R.pipelines.find((x) => x.id === acao.pipeline);
                if (!pl) { await ev('aviso', `O pipeline "${acao.pipeline}" não está disponível neste perfil.`); continue; }
                notas.push({ de: `Pipeline ${pl.nome}`, texto: await rodarPipeline(pl, acao.entrada || pergunta) });
                continue;
            }
        }

        // ---- Redator
        if (await parou()) { await ev('parado', 'Parado por você.'); return await fechar('parado', { fontes }); }
        if (plano.length) { plano = plano.map((p) => ({ ...p, feito: true })); await tRef.update({ plano }); }
        await ev('redacao', fontes.length ? `Redator escrevendo com ${fontes.length} fonte(s).` : 'Redator escrevendo (sem fontes do acervo).');
        let conteudo = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos, notas)}`;
        /** G2: rodada de complemento (até MAX_COMPLEMENTO ações de pesquisa), dentro do teto e do tempo; true se trouxe algo. */
        const complementar = async (lacunas: string[]): Promise<boolean> => {
            const tamanho = () => fontes.length + notas.length + Object.keys(leituras).length;
            const antes = tamanho();
            await ev('replanejar', `A revisão apontou lacunas: ${lacunas.join('; ').slice(0, 400)}. Pesquisa curta de complemento (até ${A.MAX_COMPLEMENTO} passos).`);
            for (let k = 1; k <= A.MAX_COMPLEMENTO; k++) {
                if (custo >= esf.teto_brl) { await ev('aviso', 'Teto de custo do esforço atingido: o complemento parou.'); break; }
                if (Date.now() > ate - 150_000 || await parou()) break;
                const estado = A.estadoParaOrquestrador({
                    pergunta: perguntaComTela, historico, plano: plano.map((p) => p.texto), buscas, fontes,
                    lidas: Object.keys(leituras).map((n) => `[${n}]`), anexos: anexos.map((a) => ({ n: a.n, nome: a.nome })), passo: k, total: A.MAX_COMPLEMENTO,
                    notas,
                }) + A.blocoLacunas(lacunas);
                const sistema = A.sistemaOrquestrador({
                    nome: cfg.identidade.nome, acervo: podeBuscar, anexos: anexos.length + imagens.length, ler: podeLer, agentes: R.agentes,
                    ...(taxonomia ? { taxonomia: A.blocoTaxonomia(taxonomia) } : {}),
                });
                const acao = A.lerAcao(await chamar('orquestrador', sistema, [{ role: 'user', content: estado }], 600, true));
                if (!acao || acao.acao === 'finalizar') break;
                const ass = A.assinaturaAcao(acao);
                if (feitas.has(ass)) break;
                feitas.add(ass);
                if (!(await pesquisar(acao))) break;
            }
            const novos = tamanho() - antes;
            await ev('replanejar', novos ? `O complemento trouxe ${novos} item(ns) novo(s) (fontes, leituras ou notas); a resposta será reescrita com eles.` : 'O complemento não trouxe nada novo.');
            return novos > 0;
        };
        const pedidoFinal = (texto: string): Mensagem => ({ role: 'user', content: imagens.length ? [{ tipo: 'texto', texto }, ...imagens] : texto });
        // 6.80 (cache de prompt): do que menos muda para o que mais muda. Regras fixas e do órgão, mapa do órgão, memória
        // (órgão, depois pessoa), e só então o que é do turno (skills em uso, relatório, ações).
        const sistemaRedator = [A.sistemaRedator(cfg.identidade), CT.REGRA_REDATOR, mapa, blocoMem, metodo(), ...skillsEmUso.map(P.blocoSkill), relatorios.length ? RL.REGRA_REDATOR_RELATORIO : '',
            propostas.length ? 'AÇÕES: a nota "Ações nos módulos" diz o que foi preparado ou feito. Conte isso à pessoa em uma ou duas frases; se está aguardando aprovação, diga que ela aprova ou recusa no cartão logo abaixo. Nunca diga que fez o que só foi preparado.' : '',
        ].filter(Boolean).join('\n\n');
        // A3: o texto do redator aparece na tela enquanto é escrito (campo `parcial` do turno, gravado no máximo a cada
        // 0,8 s; a resposta final o substitui). Um modelo reserva recomeça o texto do zero.
        let ultimaGravacao = 0;
        let gravando: Promise<unknown> = Promise.resolve();
        const aoVivo = (parcial: string) => {
            if (Date.now() - ultimaGravacao < 800) return;
            ultimaGravacao = Date.now();
            gravando = gravando.then(() => tRef.update({ parcial: parcial.slice(0, 60_000) })).catch(() => undefined);
        };
        // A7: cache de respostas — só da mesma pessoa, com o mesmo pedido, histórico, memória, skills, fontes (texto lido
        // agora, com o acesso de hoje) e esforço. Imagens e ações automáticas ficam de fora.
        await conferirSeguranca();
        const chaveCache = cfg.cache_respostas && !au && !imagens.length
            ? createHash('sha256').update(JSON.stringify([orgId, uid, sistemaRedator, historicoMsgs, conteudo, esforcoId, cfg.modelos.redator, cfg.modelos.simples, cfg.nota_minima])).digest('hex')
            : '';
        const refCache = chaveCache ? db.collection(COL_CACHE_RESPOSTAS).doc(chaveCache) : null;
        const guardado = refCache ? (await refCache.get()).data() : undefined;
        let resposta = '';
        if (guardado && guardado.uid === uid && (guardado.expira_em?.toMillis?.() || 0) > Date.now() && guardado.resposta) {
            resposta = String(guardado.resposta);
            await ev('cache', `Resposta reaproveitada: você fez este mesmo pedido, com as mesmas fontes, há ${Math.max(1, Math.round((Date.now() - (guardado.criado_em?.toMillis?.() || Date.now())) / 60_000))} min. O redator não foi chamado (sem custo). Para outra versão, mude o pedido ou o esforço.`);
        } else {
            // A7: pedido marcado como simples vai ao redator de pedidos simples; o redator principal fica de reserva.
            const simples = roteador && complexidade === 'simples';
            if (roteador) await ev('roteador', simples ? 'Pedido simples: redigido pelo redator de pedidos simples.' : 'Pedido complexo: redigido pelo redator principal.');
            resposta = (await chamarCom(simples ? [...cfg.modelos.simples, ...cfg.modelos.redator] : modelosDe('redator'), simples ? A.NOME_PAPEL.simples : A.NOME_PAPEL.redator, simples ? 'assistente:simples' : 'assistente:redator', sistemaRedator, [...historicoMsgs, pedidoFinal(conteudo)], esf.max_tokens, false, aoVivo)).trim();
        }
        await gravando;
        if (!resposta) throw new ErroIA('O modelo devolveu uma resposta vazia.', false);

        // ---- B1: conferência das citações (o verificador de IA não roda de novo sobre resposta vinda do cache).
        const conferir = (r: string) => conferirTexto(r, !guardado?.resposta);
        let conferencia = await conferir(resposta);
        let checagem = await checarPeca(resposta);

        // ---- Crítico (B1: com crítico ligado, frases não confirmadas também levam à reescrita)
        if (esf.critico && !guardado?.resposta && !(await parou())) {
            const nota = A.lerNota(await chamar('critico', A.SISTEMA_CRITICO, [{ role: 'user', content: `${conteudo}\n\nRESPOSTA:\n${resposta}` }], 600, true));
            notaCritico = nota;
            if (!nota) await ev('aviso', 'O crítico não deu uma nota legível; mantive a resposta.');
            else await ev('critica', `Crítico: ${A.textoNota(nota)}${nota.problemas.length ? `. Observações: ${nota.problemas.join('; ')}` : '.'}`);
            // G2: lacuna de completude → rodada curta de pesquisa; o que vier entra nas fontes da reescrita.
            const lacunas = cfg.replanejar ? A.lacunasDoCritico(nota, cfg.nota_minima) : [];
            const complementou = lacunas.length ? await complementar([...lacunas, ...lacunasAgentes.slice(0, 3)]) : false;
            if (complementou) conteudo = `PEDIDO: ${perguntaComTela}\n\n${A.blocoFontes(fontes, leituras, anexos, notas)}`;
            const motivos = [...(nota && nota.nota < cfg.nota_minima ? nota.problemas : []), ...(complementou ? ['use as fontes e notas novas para cobrir o que faltava'] : []), ...(conferencia?.problemas.length ? [`citações a conferir: ${CF.pedidoCorrecao(conferencia)}`] : []), ...motivosChecagem(checagem)];
            if ((nota && nota.nota < cfg.nota_minima) || complementou || conferencia?.problemas.length || checagem?.falhas.length) {
                const nova = (await chamar('redator', sistemaRedator, [...historicoMsgs, pedidoFinal(
                    `${conteudo}\n\nRASCUNHO ANTERIOR:\n${resposta}\n\nREESCREVA corrigindo: ${motivos.join('; ') || 'fidelidade às fontes e completude'}. Cada número, data, artigo e norma tem de estar na fonte que você cita; se não estiver, tire a afirmação ou marque "(sem fonte)".`,
                )], esf.max_tokens)).trim();
                if (nova) {
                    resposta = nova;
                    await ev('critica', conferencia?.problemas.length ? 'Resposta reescrita com as observações do crítico e da conferência das citações.' : 'Resposta reescrita com as observações do crítico.');
                    conferencia = await conferir(resposta);
                    checagem = await checarPeca(resposta);
                }
            }
        }

        if (refCache && !guardado?.resposta) {
            await refCache.set({ organization_id: orgId, uid, resposta, criado_em: FieldValue.serverTimestamp(), expira_em: new Date(Date.now() + CACHE_RESPOSTAS_MS) })
                .catch((e) => console.error('laboratorio: cache de respostas', e));
        }
        const usadas = new Set(A.citacoesUsadas(resposta, fontes.length));
        await avisarPseud();
        if (semantico) {
            await semantico.ref.set({
                organization_id: orgId, uid, chave: semantico.chave, pergunta: pergunta.slice(0, 2000), vetor: semantico.vetor, resposta,
                fontes: fontes.map((f) => ({ ...f, usada: usadas.has(f.n) })), ...(conferencia ? { conferencia } : {}),
                criado_em: FieldValue.serverTimestamp(), expira_em: new Date(Date.now() + A.CACHE_SEMANTICO_MS),
            }).catch((e) => console.error('laboratorio: cache por sentido', e));
        }
        if (rota.size && !va) await registrarUsoPerso(db, orgId, [...rota], { nota: notaCritico, baixas: usoBaixas, lacunas: usoLacunas });
        await ev('fim', `Pronto em ${Math.round((Date.now() - inicio) / 1000)} s. Custo do turno: ${brl(custo)}. Fontes citadas: ${usadas.size}.`);
        return await fechar('concluido', { resposta, fontes: fontes.map((f) => ({ ...f, usada: usadas.has(f.n) })), plano, ...(conferencia ? { conferencia } : {}) });
    } catch (e) {
        const msg = e instanceof Recusa ? e.message
            : e instanceof ErroIA ? `O provedor de IA falhou: ${e.message}`
                : 'Erro inesperado ao montar a resposta. Tente de novo.';
        if (!(e instanceof Recusa || e instanceof ErroIA)) console.error('laboratorio: turno do assistente', convId, turnoId, e);
        await ev('erro', msg).catch(() => undefined);
        return fechar('erro', { erro: msg });
    }
}

/** G3: uso agregado de agentes, skills e pipelines por órgão (só números; só Functions). */
export const COL_PERSO_USO = 'labPersoUso';
/** Meu assistente: preferências de cada pessoa, `{org}_{uid}` (só pelas funções). */
export const COL_PREFS = 'labPrefs';
async function lerPrefs(db: Db, orgId: string, uid: string, perso: P.Perso, quem?: P.Quem | null): Promise<P.Prefs> {
    return P.prefsLimpas((await db.collection(COL_PREFS).doc(`${orgId}_${uid}`).get()).data(), perso, quem);
}

async function registrarUsoPerso(db: Db, orgId: string, ids: string[], a: { nota: A.NotaCritico | null; baixas: Set<string>; lacunas: Set<string> }): Promise<void> {
    const inc = FieldValue.increment;
    const itens = Object.fromEntries(ids.map((id) => [id, {
        usos: inc(1),
        ...(a.nota ? { criticas: inc(1), nota_soma: inc(a.nota.nota), completude_soma: inc(a.nota.eixos?.completude ?? a.nota.nota), fidelidade_soma: inc(a.nota.eixos?.fidelidade ?? a.nota.nota) } : {}),
        ...(a.baixas.has(id) ? { conf_baixa: inc(1) } : {}),
        ...(a.lacunas.has(id) ? { lacunas: inc(1) } : {}),
    }]));
    await db.collection(COL_PERSO_USO).doc(orgId).set({ organization_id: orgId, itens, atualizado_em: FieldValue.serverTimestamp() }, { merge: true })
        .catch((e) => console.error('laboratorio: uso dos itens', e));
}

/** A7: respostas guardadas por pessoa (só Functions; o TTL do Firestore apaga depois de `expira_em`). */
export const COL_CACHE_RESPOSTAS = 'labCacheRespostas';
export const COL_CACHE_SEMANTICO = 'labCacheSemantico';
const CACHE_RESPOSTAS_MS = 24 * 3_600_000;

/** Turnos largados: na fila sem quem rodasse (tela fechou antes) e rodando sem pulso (function interrompida). */
export async function retomarTurnos(db: Db, ate: number): Promise<void> {
    const snap = await db.collection(COL_CONVERSAS).where('status_turno', 'in', ATIVOS).limit(20).get();
    for (const c of snap.docs) {
        if (Date.now() > ate) break;
        const tId = String(c.data().turno_atual || '');
        const t = tId ? await c.ref.collection('turnos').doc(tId).get() : null;
        const d = t?.data();
        if (!d || !ATIVOS.includes(d.status)) { await c.ref.update({ status_turno: null }); continue; }
        if (d.status === 'na_fila' && Date.now() - (d.criado_em?.toMillis?.() || 0) > PRAZO_FILA_MS) {
            if (d.parar) {
                await t!.ref.update({ status: 'parado', concluido_em: FieldValue.serverTimestamp() });
                await c.ref.update({ status_turno: null });
            } else await executarTurno(db, c.id, tId, ate);
        } else if (d.status === 'rodando' && Date.now() - (d.pulso?.toMillis?.() || 0) > PRAZO_PULSO_MS) {
            const erro = 'O turno foi interrompido no servidor antes de terminar. Envie a pergunta de novo.';
            await t!.ref.update({ status: 'interrompido', erro, concluido_em: FieldValue.serverTimestamp() });
            if (!d.avaliacao) await tarefaDaAcao(db, `turno_${tId}`, { organization_id: String(c.data().organization_id), uid: String(c.data().uid), por: String(c.data().nome || ''), tipo: 'assistente', nome: `Assistente: ${String(d.pergunta || '').slice(0, 80)}`, total: 1, feitos: 0, fim: 'erro', motivo: erro });
            await c.ref.update({ status_turno: null });
        }
    }
}

/**
 * 6.81: a avaliação e a otimização andam com a tela fechada. A rotina pega a rodada (ou a otimização) em andamento que
 * ninguém tocou há 8 minutos (`pulso`: a tela aberta e outra execução da rotina renovam a cada caso) e segue em nome de
 * quem a iniciou, enquanto a pessoa continuar no órgão com a atribuição de configurar. Um caso leva até 7 minutos.
 */
const PRAZO_PULSO_AVAL_MS = 8 * 60_000;
export async function retomarAvaliacoes(db: Db, ate: number): Promise<number> {
    const rodadas = db.collection(AV_COL_RODADAS);
    const [soltas, otims] = await Promise.all([rodadas.where('status', '==', 'rodando').limit(20).get(), rodadas.where('otimizacao.status', '==', 'rodando').limit(20).get()]);
    const largada = (d: FirebaseFirestore.DocumentData) => Date.now() - (d.pulso?.toMillis?.() || d.criada_em?.toMillis?.() || 0) > PRAZO_PULSO_AVAL_MS;
    let feitos = 0;
    for (const s of [...otims.docs, ...soltas.docs.filter((x) => !x.data().de_otimizacao)]) {
        if (Date.now() > ate - 440_000) break;
        const d = s.data();
        const otim = d.otimizacao?.status === 'rodando';
        if (!largada(d)) continue;
        if (otim && d.otimizacao.atual && d.otimizacao.atual !== 'gerando' && !largada((await rodadas.doc(String(d.otimizacao.atual)).get()).data() || {})) continue;
        const orgId = String(d.organization_id);
        const uid = String(otim ? d.otimizacao.por || d.uid : d.uid);
        const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
        const nome = String(vinculo?.user_name || 'Usuário');
        const ctx = { db, orgId, uid, nome, lerConfig: () => lerConfigAssistente(db, orgId), executarTurno: (c: string, t: string, a: number) => executarTurno(db, c, t, a), nomesDocs: async () => ({}) };
        const semAcesso = !vinculo || vinculoBloqueado(vinculo) || !hasAnyOrgPermission(vinculo as any, PERMISSOES_ASSISTENTE) ? 'quem iniciou não configura mais o Laboratório deste órgão' : (await bloqueioDoOrgao(db, orgId)).motivo;
        try {
            if (semAcesso) {
                await acoesAvaliacao(ctx, { action: otim ? 'aval_otimizar_parar' : 'aval_parar', rodada: s.id });
                continue;
            }
            // Caso que ficou "rodando" numa execução interrompida, e geração do otimizador largada: voltam para a vez.
            const presos = (alvo: FirebaseFirestore.DocumentSnapshot) => db.runTransaction(async (tx) => {
                const casos = ((await tx.get(alvo.ref)).data()?.casos || []) as any[];
                if (casos.some((c) => c.status === 'rodando')) tx.update(alvo.ref, { casos: casos.map((c) => (c.status === 'rodando' ? { ...c, status: 'pendente' } : c)) });
            });
            if (otim) {
                if (d.otimizacao.atual === 'gerando') await s.ref.update({ 'otimizacao.atual': null });
                else if (d.otimizacao.atual) await presos(await rodadas.doc(String(d.otimizacao.atual)).get());
            } else await presos(s);
            while (Date.now() < ate - 440_000) {
                const r = await acoesAvaliacao(ctx, { action: otim ? 'aval_otimizar_passo' : 'aval_rodar', rodada: s.id }) as { restantes?: number; otimizacao?: { status: string } | null };
                feitos++;
                if (otim ? r.otimizacao?.status !== 'rodando' : !r.restantes) break;
            }
        } catch (e) { console.error('laboratorio: avaliação com a tela fechada', s.id, e); }
    }
    return feitos;
}

export const laboratorioFilaAvaliacao = onSchedule(
    { schedule: 'every 5 minutes', timeZone: 'America/Sao_Paulo', region: REGION, timeoutSeconds: 1800, memory: '1GiB' },
    comRegistro('laboratorioFilaAvaliacao', async () => {
        const n = await retomarAvaliacoes(admin.firestore(), Date.now() + 1700_000);
        if (n) console.log('laboratorio: avaliação com a tela fechada, passos', n);
    }),
);

// ---------------------------------------------------------------- a função

export const laboratorioConversa = onCall<Pedido>({ region: REGION, timeoutSeconds: 540, memory: '1GiB' }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const uid = request.auth.uid;
    const orgId = String(p.organizationId || '');
    if (!orgId) throw new HttpsError('invalid-argument', 'Órgão não informado.');
    const db = admin.firestore();
    const vinculo = (await db.collection('userOrganizations').doc(`${uid}_${orgId}`).get()).data();
    if (!vinculo || vinculoBloqueado(vinculo)) throw new HttpsError('permission-denied', 'Você não faz parte deste órgão.');
    const { motivo, org } = await bloqueioDoOrgao(db, orgId);
    const nome = String(vinculo.user_name || request.auth.token.name || 'Usuário');
    const configurar = hasAnyOrgPermission(vinculo as any, PERMISSOES_ASSISTENTE);
    const usar = await podeUsarAssistente(db, orgId, org, vinculo);
    const convs = db.collection(COL_CONVERSAS);

    try {
        const perso = await lerPerso(db, orgId);
        if (p.action === 'estado') {
            const cfg = await lerConfigAssistente(db, orgId);
            return {
                disponivel: !motivo && labDoOrgao(org).assistente.ativo,
                motivo: motivo || (labDoOrgao(org).assistente.ativo ? null : 'O Assistente está desligado neste órgão.'),
                // E6: guardar a resposta como tese no acervo pede o acervo ligado e a atribuição de enviar (ou curar).
                pode: { usar, configurar, guardar_tese: usar && labDoOrgao(org).acervo.ativo && (hasOrgPermission(vinculo as any, 'acervo_enviar') || hasOrgPermission(vinculo as any, 'acervo_curar')) },
                identidade: cfg.identidade,
                esforcos: A.ESFORCOS.map((id) => ({ id, nome: A.NOME_ESFORCO[id], ...cfg.esforcos[id] })),
                esforco_padrao: cfg.esforco_padrao,
                pronto: A.pronto(cfg),
                acervo: labDoOrgao(org).acervo.ativo,
                // Etapa 9: perfis e pipelines que a pessoa escolhe na conversa (só nome e descrição).
                ...(await (async () => {
                    // C6: só os perfis que esta pessoa vê (por unidade ou pessoa).
                    const quem = perso.perfis.some((f) => f.unidades.length || f.pessoas.length) ? { uid, unidades: await unidadesDa(db, orgId, uid) } : null;
                    const vis = perso.perfis.filter((f) => P.perfilVisivel(f, quem));
                    const prefs = await lerPrefs(db, orgId, uid, perso, quem);
                    const perfis = vis.map((f) => ({ id: f.id, nome: f.nome, descricao: f.descricao, padrao: f.padrao }));
                    const pipelines = Object.fromEntries((vis.length ? vis : [null]).map((f) => [f?.id || '', P.resolverComPrefs(perso, f?.id, undefined, prefs).pipelines.map((x) => ({ id: x.id, nome: x.nome, descricao: x.descricao }))]));
                    // Meu assistente: o que a pessoa pode escolher para si (tudo o que está ligado nos perfis que ela vê).
                    const ligados = vis.length ? vis.map((f) => P.resolverPerfil(perso, f.id)) : [P.resolverPerfil(perso, null)];
                    const lista = (k: 'pipelines' | 'skills') => [...new Map(ligados.flatMap((r): Array<{ id: string; nome: string; descricao: string }> => r[k]).map((x) => [x.id, { id: x.id, nome: x.nome, descricao: x.descricao }])).values()];
                    return { perfis, pipelines, meu: { ...prefs, pipelines: lista('pipelines'), skills: lista('skills') } };
                })()),
                // Etapa 11: ações que esta pessoa pode comandar agora (a tela mostra o modo só se houver alguma).
                acoes: await (async () => {
                    if (!usar) return [];
                    const [cfgA, uns, ativos] = await Promise.all([lerConfigAcoes(db, orgId), unidadesDa(db, orgId, uid), gruposAtivos(db, org)]);
                    return L.acoesDa(cfgA, uid, uns, ativos).map((a) => ({ id: a.id, nome: a.nome, irreversivel: a.irreversivel, automatico: cfgA[a.id].automatico }));
                })(),
                modos: L.MODOS.map((id) => ({ id, nome: L.NOME_MODO[id] })),
                // 6.91: o gasto desta pessoa e os limites que valem para ela (a tela mostra quando há limite).
                meu_gasto: usar ? await meuGasto(db, orgId, uid) : null,
                // A11: política de uso publicada pelo órgão e se esta pessoa já aceitou a versão atual.
                ...(await (async () => {
                    const pol = await lerPolitica(db, orgId);
                    if (!pol) return { politica: null, politica_aceita: true };
                    const ac = (await db.collection(COL_ACEITES).doc(`${orgId}_${uid}`).get()).data();
                    return { politica: pol, politica_aceita: ac?.versao === pol.versao };
                })()),
                ...(configurar ? { config: cfg, modelos: await modelosParaEscolha(db, orgId) } : {}),
            };
        }

        // ---- Etapa 9: agentes, skills, pipelines, perfis, biblioteca e pacote (quem configura).
        // ---- Etapa 11: ações do assistente e quem pode comandá-las (D5; quem configura).
        if (p.action === 'acoes_obter' || p.action === 'acoes_salvar') {
            if (!configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura as ações do assistente.');
            if (p.action === 'acoes_salvar') {
                const itens = L.configAcoesLimpa(p.itens);
                await db.collection('labConfig').doc(orgId).set({ acoes: { itens, por: uid, em: FieldValue.serverTimestamp() } }, { merge: true });
                const ligadas = Object.entries(itens).filter(([, c]) => c.ligada);
                await db.collection('auditLogs').add({
                    organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_ACOES_SALVAS',
                    details: { ligadas: ligadas.map(([k, c]) => ({ acao: k, automatico: c.automatico, pessoas: c.pessoas.length, unidades: c.unidades.length })) },
                    timestamp: FieldValue.serverTimestamp(),
                });
                return { success: true, itens };
            }
            const [itens, membros, unidades, ativos] = await Promise.all([
                lerConfigAcoes(db, orgId), membrosDo(db, orgId),
                db.collection('secUnidades').where('organization_id', '==', orgId).get(), gruposAtivos(db, org),
            ]);
            return {
                catalogo: L.ACOES.map((a) => ({ ...a, modulo_nome: L.NOME_MODULO[a.modulo], desligado: !ativos[a.modulo] })),
                itens,
                membros: membros.sort((a, b) => a.nome.localeCompare(b.nome)),
                unidades: unidades.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') }))
                    .sort((a, b) => a.nome.localeCompare(b.nome)),
            };
        }

        /** Títulos de documentos do acervo, só os que esta pessoa vê (skills e casos de avaliação). */
        const nomesDocs = async (refs: string[]) => {
            const nomes: Record<string, string> = {};
            if (!refs.length) return nomes;
            const leitor = leitorDoAcervo(db, orgId, vinculo!, pessoaDe(uid, vinculo!, nome), {});
            const vivos = (await Promise.all(refs.map((id) => db.collection(COL_DOCS).doc(id).get())))
                .filter((x) => x.exists && x.data()!.organization_id === orgId && !x.data()!.excluido).map((x) => ({ id: x.id, d: x.data()! }));
            await leitor.conferirFontes(vivos);
            vivos.filter((x) => leitor.ve(x.id, x.d)).forEach((x) => { nomes[x.id] = String(x.d.titulo || 'Documento'); });
            return nomes;
        };
        // ---- A8: conjunto de avaliação, A/B e otimização reflexiva (quem configura).
        if (ACOES_AVALIACAO.includes(p.action)) {
            if (!configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" avalia o assistente.');
            return await acoesAvaliacao({ db, orgId, uid, nome, lerConfig: () => lerConfigAssistente(db, orgId), executarTurno: (c, t, ate) => executarTurno(db, c, t, ate), nomesDocs }, p);
        }
        // ---- B2: qualidade contínua (quem configura).
        if (ACOES_QUALIDADE.includes(p.action)) return await acoesQualidade({ db, orgId, uid, nome, configurar }, p);
        // ---- A11: governança (política com aceite, ficha do assistente, relatório mensal).
        if (ACOES_GOV.includes(p.action)) {
            return await acoesGovernanca({
                db, orgId, uid, nome, org: org || {}, usar, configurar,
                lerConfigAssistente: () => lerConfigAssistente(db, orgId), lerPerso: async () => perso,
                lerConectores: () => lerConectores(db, orgId), lerConfigAcoes: () => lerConfigAcoes(db, orgId),
            }, p);
        }
        // Meu assistente: cada pessoa escolhe o próprio perfil padrão e esconde pipelines e skills (só para ela).
        if (p.action === 'prefs_salvar') {
            if (!usar) throw new HttpsError('permission-denied', 'Você não tem a atribuição "Usar o assistente".');
            const quem = perso.perfis.some((f) => f.unidades.length || f.pessoas.length) ? { uid, unidades: await unidadesDa(db, orgId, uid) } : null;
            const prefs = P.prefsLimpas((p as any).prefs, perso, quem);
            await db.collection(COL_PREFS).doc(`${orgId}_${uid}`).set({ organization_id: orgId, user_id: uid, ...prefs, atualizado_em: FieldValue.serverTimestamp() });
            return { success: true, prefs };
        }
        if (['perso_obter', 'perso_salvar', 'perso_exportar', 'perso_gerar', 'perso_importar', 'biblioteca_copiar', 'ferramentas_salvar'].includes(p.action)) {
            const lerBiblioteca = async () => BS.bibliotecaCompleta(P.persoDe((await db.collection('labConfig').doc(DONO_PLATAFORMA).get()).data()?.biblioteca));
            if (!configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura agentes, skills e pipelines.');
            const labRef = db.collection('labConfig').doc(orgId);
            const catalogo = async () => new Set((await modelosDoOrgao(db, orgId)).map((m) => `${m.provedor}::${m.id}`));
            const gravar = async (novo: P.Perso, acao: string, detalhes: Record<string, unknown>) => {
                await labRef.set({ perso: novo }, { merge: true });
                await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: acao, details: detalhes, timestamp: FieldValue.serverTimestamp() });
            };
            const contagem = (x: P.Perso) => ({ agentes: x.agentes.length, skills: x.skills.length, pipelines: x.pipelines.length, perfis: x.perfis.length });
            if (p.action === 'perso_obter') {
                const bib = await lerBiblioteca();
                // Títulos dos documentos de referência das skills, só os que esta pessoa vê no acervo.
                const nomes_docs = await nomesDocs([...new Set(perso.skills.flatMap((k) => k.referencias))]);
                const [ativos, membros, uns] = await Promise.all([gruposAtivos(db, org), membrosDo(db, orgId), db.collection('secUnidades').where('organization_id', '==', orgId).get()]);
                return {
                    // C6: para "Quem vê" do perfil (nome e uid; nunca e-mail).
                    membros: membros.sort((a, b) => a.nome.localeCompare(b.nome)),
                    unidades: uns.docs.filter((d) => d.data().ativa !== false && !d.data().excluida).map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') })).sort((a, b) => a.nome.localeCompare(b.nome)),
                    perso, nomes_docs, modelos: await modelosParaEscolha(db, orgId), biblioteca: bib, biblioteca_sigo_versao: BS.VERSAO_BIBLIOTECA_SIGO, limites: P.LIMITES,
                    // Etapa 10: módulo desligado no órgão aparece com o aviso (a ferramenta não roda).
                    ferramentas: P.FERRAMENTAS.map((id) => ({ id, nome: P.NOME_FERRAMENTA[id], ...((F.GRUPOS as readonly string[]).includes(id) && !ativos[id as F.Grupo] ? { desligado: true } : {}) })),
                    ferramentas_restrito: (await labRef.get()).data()?.ferramentas?.restrito === true,
                    // Revisar e enxugar: uso agregado por item (só números).
                    uso: (await db.collection(COL_PERSO_USO).doc(orgId).get()).data()?.itens || {},
                };
            }
            if (p.action === 'ferramentas_salvar') {
                // D4: registros com sigilo ou acesso restrito só vão à IA pelas ferramentas com esta marcação do órgão.
                const restrito = (p as any).restrito === true;
                await labRef.set({ ferramentas: { restrito, por: uid, em: FieldValue.serverTimestamp() } }, { merge: true });
                await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_FERRAMENTAS_SALVAS', details: { restrito }, timestamp: FieldValue.serverTimestamp() });
                return { success: true, restrito };
            }
            if (p.action === 'perso_salvar') {
                const novo = P.persoLimpa(p.perso, await catalogo());
                await gravar(novo, 'LABORATORIO_PERSONALIZACAO_SALVA', contagem(novo));
                return { success: true, perso: novo };
            }
            // A8: o gerador escreve (ou melhora) as instruções de um agente ou skill; nada é salvo aqui — quem
            // configura revisa na tela e só vale depois de Salvar. Usa os modelos do redator do assistente.
            if (p.action === 'perso_gerar') {
                const tipo: P.TipoGerado = (p as any).tipo === 'skill' ? 'skill' : (p as any).tipo === 'assistente' ? 'assistente' : 'agente';
                const cfgA = await lerConfigAssistente(db, orgId);
                if (tipo === 'assistente') {
                    (p as any).nome = cfgA.identidade.nome;
                    (p as any).descricao = cfgA.identidade.descricao;
                } else if (String((p as any).descricao || '').trim().length < 10) throw new P.InvalidoPerso('Descreva em "Quando usar" o que ele deve fazer (ao menos 10 caracteres).');
                if (!cfgA.modelos.redator.length) throw new P.InvalidoPerso('Escolha o redator do assistente (aba Assistente): o gerador usa os modelos dele.');
                // G3: evidências de uso — números agregados do item (ou de todos, para o assistente) e falhas das últimas
                // rodadas de avaliação em que ele foi usado ou esperado. Nenhum texto de conversa.
                const item = tipo === 'assistente' ? '' : String((p as any).item || '').slice(0, 64);
                const [usoSnap, rodSnap] = await Promise.all([
                    db.collection(COL_PERSO_USO).doc(orgId).get(),
                    db.collection(AV_COL_RODADAS).where('organization_id', '==', orgId).orderBy('criada_em', 'desc').limit(5).get(),
                ]);
                const itensUso: Record<string, Partial<P.UsoItem>> = usoSnap.data()?.itens || {};
                const uso = item ? itensUso[item] : null;
                const falhas = rodSnap.docs.flatMap((r) => (r.data().casos || []) as any[])
                    .filter((c) => typeof c.nota === 'number' && c.nota < cfgA.nota_minima && (tipo === 'assistente' ||(c.rota_usada || []).includes(item) || (c.rota_esperada || []).includes(item)))
                    .map((c) => `pergunta "${String(c.pergunta).slice(0, 160)}", nota ${c.nota}: ${(c.problemas || []).join('; ') || 'sem detalhe'}`);
                const evidencias = P.textoEvidencias(uso, falhas);
                const mensagens: Mensagem[] = [{ role: 'user', content: P.pedidoGerador({ tipo, nome: (p as any).nome, descricao: (p as any).descricao, rascunho: (p as any).rascunho, evidencias }) }];
                for (let i = 0; i < cfgA.modelos.redator.length; i++) {
                    const m = cfgA.modelos.redator[i];
                    try {
                        const r = await comTarefa(db, 'gerador', { organization_id: orgId, uid, por: nome, nome: `Instruções geradas pela IA${(p as any).nome ? `: ${String((p as any).nome).slice(0, 60)}` : ''}`, abre: { tipo: 'config', aba: 'perso' } }, () => executarIA(db, { orgId, uid, nome, finalidade: 'laboratorio:gerador', provedor: m.provedor, modelo: m.modelo, sistema: P.SISTEMA_GERADOR, mensagens, max_tokens: 3000, json: true }));
                        const g = P.lerGerado(r.texto, tipo);
                        if (!g) throw new P.InvalidoPerso('O modelo não devolveu as instruções no formato pedido. Tente de novo.');
                        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_INSTRUCOES_GERADAS', details: { tipo, item: item || null, com_evidencias: !!evidencias, custo_brl: r.custo_brl }, timestamp: FieldValue.serverTimestamp() });
                        return { gerado: g, custo_brl: r.custo_brl, modelo: m.modelo, evidencias };
                    } catch (e) {
                        if (e instanceof ErroIA && i < cfgA.modelos.redator.length - 1) continue;
                        if (e instanceof Recusa || e instanceof ErroIA) throw new HttpsError('failed-precondition', e.message);
                        throw e;
                    }
                }
            }
            if (p.action === 'perso_exportar') {
                // A9: uma skill no padrão aberto (SKILL.md), para usar em outras ferramentas de IA.
                if ((p as any).skill) {
                    const s = perso.skills.find((x) => x.id === String((p as any).skill));
                    if (!s) throw new P.InvalidoPerso('Skill não encontrada.');
                    return { arquivo: { nome: 'SKILL.md', pasta: s.id, texto: P.skillParaMd(s) } };
                }
                return { pacote: P.pacoteDe(perso, String(org.name || 'Órgão')) };
            }
            if (p.action === 'perso_importar') {
                const { perso: novo, relatorio } = P.juntarPacote(perso, typeof (p as any).skill_md === 'string' ? P.pacoteDeSkillMd((p as any).skill_md) : p.pacote);
                await gravar(novo, 'LABORATORIO_PACOTE_IMPORTADO', { ...relatorio, ...(typeof (p as any).skill_md === 'string' ? { formato: 'SKILL.md' } : {}) });
                return { success: true, relatorio };
            }
            // biblioteca_copiar: itens escolhidos da biblioteca (do SIGO e da plataforma), com o que eles usam. C1: um perfil
            // leva o kit inteiro; `ligar` instala já ligado (escolha de quem configura). Item já instalado (mesmo id) não duplica.
            const bib = await lerBiblioteca();
            const escolhido = BS.escolherDaBiblioteca(bib, p.itens || {});
            const ja = { agentes: new Set(perso.agentes.map((x) => x.id)), skills: new Set(perso.skills.map((x) => x.id)), pipelines: new Set(perso.pipelines.map((x) => x.id)), perfis: new Set(perso.perfis.map((x) => x.id)) };
            const faltam = {
                agentes: escolhido.agentes.filter((x) => !ja.agentes.has(x.id)), skills: escolhido.skills.filter((x) => !ja.skills.has(x.id)),
                pipelines: escolhido.pipelines.filter((x) => !ja.pipelines.has(x.id)), perfis: escolhido.perfis.filter((x) => !ja.perfis.has(x.id)),
            };
            if (!escolhido.agentes.length && !escolhido.skills.length && !escolhido.pipelines.length && !escolhido.perfis.length) throw new P.InvalidoPerso('Escolha ao menos um item da biblioteca.');
            if (!faltam.agentes.length && !faltam.skills.length && !faltam.pipelines.length && !faltam.perfis.length) throw new P.InvalidoPerso('Tudo o que você escolheu já está no órgão.');
            const ligar = (p as any).ligar === true;
            const { perso: novo, relatorio } = P.juntarPacote(perso, P.pacoteDe(faltam, 'Biblioteca'), { ligar });
            await gravar(novo, 'LABORATORIO_BIBLIOTECA_COPIADA', { ...relatorio, ligado: ligar, ja_tinha: escolhido.agentes.length + escolhido.skills.length + escolhido.pipelines.length + escolhido.perfis.length - (relatorio.agentes + relatorio.skills + relatorio.pipelines + relatorio.perfis) });
            return { success: true, relatorio: { ...relatorio, ligado: ligar } };
        }

        // ---- Etapa 13: conectores (quem configura).
        if (['conectores_obter', 'conectores_salvar', 'conector_chave', 'conector_testar', 'mcp_ferramentas'].includes(p.action)) {
            if (!configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura os conectores.');
            return await acoesConectores({ db, orgId, uid, nome }, p);
        }

        if (p.action === 'config_salvar') {
            if (!configurar) throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura o assistente.');
            const cfg = A.configAssistenteLimpa(p.config);
            const existe = new Set((await modelosDoOrgao(db, orgId)).map((m) => `${m.provedor}::${m.id}`));
            for (const papel of A.PAPEIS) {
                for (const m of cfg.modelos[papel]) {
                    if (!existe.has(`${m.provedor}::${m.modelo}`)) throw new A.InvalidoAssistente(`${A.NOME_PAPEL[papel]}: o modelo ${m.modelo} não está no catálogo do órgão.`);
                }
            }
            await db.collection('labConfig').doc(orgId).set({ assistente: cfg }, { merge: true });
            await db.collection('auditLogs').add({
                organization_id: orgId, user_id: uid, user_name: nome, action: 'LABORATORIO_ASSISTENTE_SALVO',
                details: { nome: cfg.identidade.nome, modelos: Object.fromEntries(A.PAPEIS.map((k) => [k, cfg.modelos[k].map((m) => m.modelo)])) },
                timestamp: FieldValue.serverTimestamp(),
            });
            return { success: true };
        }

        // ---- Etapa 12: projetos, memória e busca nas conversas (a memória do órgão é de quem configura).
        const ctxProjetos = async () => ({
            db, orgId, uid, nome, org, configurar,
            restrito: p.action === 'projeto_salvar' && (await db.collection('labConfig').doc(orgId).get()).data()?.ferramentas?.restrito === true,
            leitor: labDoOrgao(org).acervo.ativo ? leitorDoAcervo(db, orgId, vinculo, pessoaDe(uid, vinculo, nome), {}) : null,
        });
        if (p.action === 'memoria_orgao_obter' || p.action === 'memoria_orgao_salvar') return await acoesProjetos(await ctxProjetos(), p);
        // ---- Etapa 15: retenção (quem configura), lixeira e compartilhamento das conversas.
        const ctxConversas = { db, orgId, uid, nome, org, configurar };
        if (p.action === 'retencao_obter' || p.action === 'retencao_salvar') return await acoesConversas(ctxConversas, p);

        // Daqui em diante: usar o assistente.
        const impedimento = motivo || await motivoUso(db, orgId, org, vinculo);
        if (impedimento) throw new HttpsError(motivo ? 'failed-precondition' : 'permission-denied', impedimento);
        const deProjetos = await acoesProjetos(await ctxProjetos(), p);
        if (deProjetos !== undefined) return deProjetos;

        /** Conversa da pessoa (dona) no órgão. */
        const conversa = async (id: unknown) => {
            const cid = idValido(id);
            const s = cid ? await convs.doc(cid).get() : null;
            if (!s?.exists || s.data()?.organization_id !== orgId || s.data()?.uid !== uid) throw new HttpsError('not-found', 'Conversa não encontrada.');
            if (s.data()?.lixeira_em) throw new HttpsError('failed-precondition', 'Esta conversa está na lixeira. Restaure-a para continuar.');
            return { ref: s.ref, d: s.data()! };
        };
        const deConversas = await acoesConversas(ctxConversas, p);
        if (deConversas !== undefined) return deConversas;
        const nova = async (titulo: string, projeto: string | null = null) => {
            const ref = convs.doc();
            await ref.set({
                organization_id: orgId, uid, nome, titulo, fixada: false, anexos: [], turnos: 0, custo_brl: 0, projeto, texto_busca: '',
                status_turno: null, turno_atual: null, criada_em: FieldValue.serverTimestamp(), atualizada_em: FieldValue.serverTimestamp(),
            });
            return { ref, d: { titulo, turnos: 0, anexos: [] as any[], status_turno: null } as Record<string, any> };
        };

        if (p.action === 'listar') {
            const snap = await convs.where('organization_id', '==', orgId).where('uid', '==', uid)
                .select('titulo', 'fixada', 'turnos', 'status_turno', 'atualizada_em', 'anexos', 'projeto', 'lixeira_em', 'compartilhada_com', 'avaliacao').limit(300).get();
            // ponytail: até 300 conversas por pessoa, ordenadas aqui; paginação quando alguém passar disso.
            return {
                conversas: snap.docs.filter((c) => !c.data().lixeira_em && !c.data().avaliacao).map((c) => ({
                    id: c.id, titulo: c.data().titulo, fixada: !!c.data().fixada, turnos: c.data().turnos || 0,
                    compartilhada_com: (c.data().compartilhada_com || []).map((x: any) => x.nome),
                    status_turno: c.data().status_turno || null, atualizada_em: iso(c.data().atualizada_em), projeto: c.data().projeto || null,
                    anexos: (c.data().anexos || []).map((a: any) => ({ id: a.id, nome: a.nome, mime: a.mime, tamanho: a.tamanho, imagem: !!a.imagem, caracteres: a.caracteres || 0 })),
                })).sort((a, b) => Number(b.fixada) - Number(a.fixada) || String(b.atualizada_em).localeCompare(String(a.atualizada_em))),
            };
        }

        if (p.action === 'enviar') {
            const pergunta = String(p.pergunta || '').trim();
            if (!pergunta) throw new A.InvalidoAssistente('Escreva a pergunta.');
            if (pergunta.length > 8000) throw new A.InvalidoAssistente('Pergunta longa demais (até 8.000 caracteres). Anexe o texto como arquivo.');
            const semAceite = await faltaAceite(db, orgId, uid);
            if (semAceite) throw new HttpsError('failed-precondition', semAceite);
            const esforco = (A.ESFORCOS as readonly string[]).includes(p.esforco) ? p.esforco : (await lerConfigAssistente(db, orgId)).esforco_padrao;
            let projetoNovo: string | null = null;
            if (!p.conversa && p.projeto) {
                const r = await projetoDe(db, orgId, uid, p.projeto);
                if ('aviso' in r) throw new A.InvalidoAssistente(r.aviso.replace(': a conversa seguiu sem ele', ''));
                projetoNovo = r.id;
            }
            await contarTurno(db, orgId, uid);
            const c = p.conversa ? await conversa(p.conversa) : await nova(A.tituloDaPergunta(pergunta), projetoNovo);
            const turnoRef = c.ref.collection('turnos').doc();
            // Etapa 15: a conferência das fontes valia para o que existia; pergunta nova desfaz o compartilhamento.
            const descompartilhou = (c.d.leitores || []).length > 0;
            await db.runTransaction(async (tx) => {
                const atual = (await tx.get(c.ref)).data()!;
                if (ATIVOS.includes(atual.status_turno)) throw new A.InvalidoAssistente('Espere a resposta anterior terminar (ou pare).');
                tx.set(turnoRef, {
                    pergunta, esforco, ...(p.sem_cache === true ? { sem_cache: true } : {}), contexto: contextoLimpo(p.contexto), perfil: idValido(p.perfil) || null, pipeline: idValido(p.pipeline) || null, modo: L.modoDe(p.modo), propostas: [], status: 'na_fila', seq: 0, resposta: '', fontes: [], plano: [], custo_brl: 0, parar: false,
                    criado_em: FieldValue.serverTimestamp(),
                });
                tx.update(c.ref, {
                    status_turno: 'na_fila', turno_atual: turnoRef.id, turnos: FieldValue.increment(1), atualizada_em: FieldValue.serverTimestamp(),
                    ...(!atual.turnos && atual.titulo === 'Nova conversa' ? { titulo: A.tituloDaPergunta(pergunta) } : {}),
                    ...(descompartilhou ? { leitores: [], compartilhada_com: [] } : {}),
                });
            });
            return { conversa: c.ref.id, turno: turnoRef.id, ...(descompartilhou ? { descompartilhada: true } : {}) };
        }

        if (p.action === 'rodar') {
            const c = await conversa(p.conversa);
            const tId = idValido(p.turno);
            if (!tId) throw new HttpsError('invalid-argument', 'Turno inválido.');
            return { status: await executarTurno(db, c.ref.id, tId, Date.now() + 520_000) };
        }

        if (p.action === 'parar') {
            const c = await conversa(p.conversa);
            const tRef = c.ref.collection('turnos').doc(idValido(p.turno) || '-');
            const parado = await db.runTransaction(async (tx) => {
                const t = (await tx.get(tRef)).data();
                if (!t || !ATIVOS.includes(t.status)) return false;
                if (t.status === 'na_fila') {
                    tx.update(tRef, { parar: true, status: 'parado', concluido_em: FieldValue.serverTimestamp() });
                    tx.update(c.ref, { status_turno: null });
                } else tx.update(tRef, { parar: true });
                return true;
            });
            return { success: parado };
        }

        // ---- Etapa 11: decidir as propostas de ação de um turno (só a dona da conversa).
        if (p.action === 'acao_executar' || p.action === 'acao_recusar' || p.action === 'acao_desfazer') {
            const c = await conversa(p.conversa);
            const tId = idValido(p.turno);
            const tRef = c.ref.collection('turnos').doc(tId || '-');
            const quer = new Set<string>((Array.isArray(p.propostas) ? p.propostas : [p.proposta]).map((x: unknown) => idValido(x)).filter(Boolean));
            if (!quer.size) throw new A.InvalidoAssistente('Diga qual proposta.');
            /** Grava as propostas mudadas no turno (as outras ficam como estão). */
            const gravar = (mudadas: Proposta[]) => db.runTransaction(async (tx) => {
                const t = (await tx.get(tRef)).data();
                tx.update(tRef, { propostas: ((t?.propostas || []) as Proposta[]).map((x) => mudadas.find((m) => m.id === x.id) || x) });
            });

            if (p.action === 'acao_recusar') {
                const r = await db.runTransaction(async (tx) => {
                    const lista = ((await tx.get(tRef)).data()?.propostas || []) as Proposta[];
                    const sel = lista.filter((x) => quer.has(x.id) && x.situacao === 'pendente');
                    if (!sel.length) throw new A.InvalidoAssistente('Esta proposta já foi decidida.');
                    tx.update(tRef, { propostas: lista.map((x) => (sel.includes(x) ? { ...x, situacao: 'recusada', itens: x.itens.map((i) => (i.situacao === 'pendente' ? { ...i, situacao: 'recusado' } : i)) } : x)) });
                    return sel;
                });
                for (const x of r) await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_RECUSADA', x, c.ref.id, tId);
                return { success: true, recusadas: r.length };
            }

            // Chaves 1 e 2 de novo na hora de agir (o órgão pode ter desligado ou tirado a atribuição); a 3 é a function da tela.
            const [cfgA, uns, ativos, labCfg] = await Promise.all([lerConfigAcoes(db, orgId), unidadesDa(db, orgId, uid), gruposAtivos(db, org), db.collection('labConfig').doc(orgId).get()]);
            const ctxA: CtxFerramentas = { db, orgId, uid, nome, org, restrito: labCfg.data()?.ferramentas?.restrito === true };
            const bloqueio = (x: Proposta) => L.podeComandar(cfgA, x.acao, uid, uns) || (!ativos[x.modulo] ? `${L.NOME_MODULO[x.modulo]} foi desligado no órgão.` : null);

            if (p.action === 'acao_desfazer') {
                const lista = ((await tRef.get()).data()?.propostas || []) as Proposta[];
                const x = lista.find((y) => quer.has(y.id));
                if (!x) throw new HttpsError('not-found', 'Proposta não encontrada.');
                const b = bloqueio(x);
                if (b) throw new A.InvalidoAssistente(b);
                const so = Number.isInteger(p.item) ? Number(p.item) : null;
                const r = await desfazerProposta(ctxA, x, so);
                if (!r.feitos) throw new A.InvalidoAssistente(r.erros.join(' ') || 'Nada a desfazer (passou o prazo de 24 horas ou já foi desfeito).');
                await gravar([r.proposta]);
                await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_DESFEITA', r.proposta, c.ref.id, tId, { desfeitos: r.feitos, erros_desfazer: r.erros });
                return { success: true, desfeitos: r.feitos, erros: r.erros };
            }

            // acao_executar: reserva (pendente → executando) para não rodar duas vezes.
            const sel = await db.runTransaction(async (tx) => {
                const lista = ((await tx.get(tRef)).data()?.propostas || []) as Proposta[];
                const escolhidas = lista.filter((x) => quer.has(x.id) && x.situacao === 'pendente');
                if (!escolhidas.length) throw new A.InvalidoAssistente('Esta proposta já foi decidida.');
                if (escolhidas.some((x) => x.irreversivel) && p.confirmo !== true) throw new A.InvalidoAssistente('Há ação irreversível: confirme expressamente para seguir.');
                tx.update(tRef, { propostas: lista.map((x) => (escolhidas.includes(x) ? { ...x, situacao: 'executando' } : x)) });
                return escolhidas;
            });
            const feitas: Proposta[] = [];
            for (const x of sel) {
                const b = bloqueio(x);
                if (b) { feitas.push({ ...x, situacao: 'erro', itens: x.itens.map((i) => (i.situacao === 'pendente' ? { ...i, situacao: 'erro', erro: b } : i)) }); continue; }
                try {
                    const r = await executarProposta(ctxA, x);
                    feitas.push(r);
                    await auditarAcao(db, orgId, uid, nome, 'LABORATORIO_ACAO_EXECUTADA', r, c.ref.id, tId);
                } catch (e) {
                    console.error('laboratorio: ação do assistente', x.acao, e);
                    feitas.push({ ...x, situacao: 'erro', itens: x.itens.map((i) => (i.situacao === 'pendente' ? { ...i, situacao: 'erro', erro: 'Erro inesperado. Confira na tela do módulo.' } : i)) });
                }
            }
            await gravar(feitas);
            return {
                success: true,
                resultado: feitas.map((x) => ({ id: x.id, situacao: x.situacao, feitos: x.itens.filter((i) => i.situacao === 'feito').length, erros: x.itens.filter((i) => i.situacao === 'erro').map((i) => `${i.rotulo}: ${i.erro}`) })),
            };
        }

        if (p.action === 'renomear') {
            const c = await conversa(p.conversa);
            const titulo = String(p.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            if (!titulo) throw new A.InvalidoAssistente('Dê um nome à conversa.');
            await c.ref.update({ titulo });
            return { success: true };
        }

        if (p.action === 'fixar') {
            const c = await conversa(p.conversa);
            await c.ref.update({ fixada: p.fixada === true });
            return { success: true };
        }

        if (p.action === 'apagar') {
            const c = await conversa(p.conversa);
            if (ATIVOS.includes(c.d.status_turno)) throw new A.InvalidoAssistente('Pare a resposta em andamento antes de apagar.');
            // Etapa 15: vai à lixeira (30 dias) e deixa de estar compartilhada; apagar de vez é na lixeira.
            await c.ref.update({ lixeira_em: FieldValue.serverTimestamp(), leitores: [], compartilhada_com: [] });
            return { success: true };
        }

        if (p.action === 'anexar') {
            const mime = String(p.mime || '');
            if (!MIMES_ACERVO.has(mime) || mime === MIME_ZIP) throw new A.InvalidoAssistente('Tipo de arquivo não aceito como anexo.');
            const imagem = mime.startsWith('image/');
            if (imagem && mime !== 'image/png' && mime !== 'image/jpeg') throw new A.InvalidoAssistente('Anexe imagens em PNG ou JPEG.');
            const c = p.conversa ? await conversa(p.conversa) : await nova('Nova conversa');
            if ((c.d.anexos || []).length >= MAX_ANEXOS) throw new A.InvalidoAssistente(`Até ${MAX_ANEXOS} anexos por conversa.`);
            if (ATIVOS.includes(c.d.status_turno)) throw new A.InvalidoAssistente('Espere a resposta em andamento terminar para anexar.');
            const buf = await lerArquivoEnviado(p, uid, mime);
            if (buf.length > 20 * 1024 * 1024) throw new A.InvalidoAssistente('Anexo acima de 20 MB. Para documentos grandes, use o acervo.');
            const id = randomBytes(8).toString('hex');
            const base = `laboratorio/${orgId}/conversas/${c.ref.id}/anexos/${id}`;
            const nomeArq = nomeSeguro(String(p.nome_arquivo || 'anexo')).slice(0, 200);
            await bucket().file(`${base}/original`).save(buf, { resumable: false, contentType: mime });
            let caracteres = 0;
            let texto_path: string | null = null;
            if (!imagem) {
                const t = await extrairTexto(buf, mime).catch(() => null);
                const plano = t ? t.paginas.map((pg) => pg.blocos.map((b) => b.texto).join('\n\n')).join('\n\n') : '';
                if (!plano.trim()) throw new A.InvalidoAssistente('Não foi possível ler o texto deste arquivo (PDF digitalizado ou arquivo sem texto). Envie ao acervo, onde o leitor de imagens pode lê-lo.');
                caracteres = plano.length;
                texto_path = `${base}/texto.txt.gz`;
                await bucket().file(texto_path).save(gzipSync(Buffer.from(plano, 'utf8')), { resumable: false, contentType: 'application/gzip' });
            }
            // Etapa 15: `em` e `anexo_mais_antigo` para a rotina de retenção apagar o anexo aos 30 dias.
            const anexo = { id, nome: nomeArq, mime, tamanho: buf.length, imagem, caracteres, texto_path, original_path: `${base}/original`, em: new Date().toISOString() };
            await c.ref.update({ anexos: FieldValue.arrayUnion(anexo), atualizada_em: FieldValue.serverTimestamp(), ...(c.d.anexo_mais_antigo ? {} : { anexo_mais_antigo: new Date() }) });
            return { conversa: c.ref.id, anexo: { id, nome: nomeArq, mime, tamanho: buf.length, imagem, caracteres, cortado: caracteres > MAX_ANEXO_CHARS } };
        }

        if (p.action === 'anexo_remover') {
            const c = await conversa(p.conversa);
            const a = (c.d.anexos || []).find((x: any) => x.id === p.anexo);
            if (!a) throw new HttpsError('not-found', 'Anexo não encontrado.');
            if (ATIVOS.includes(c.d.status_turno)) throw new A.InvalidoAssistente('Espere a resposta em andamento terminar.');
            await bucket().deleteFiles({ prefix: `laboratorio/${orgId}/conversas/${c.ref.id}/anexos/${a.id}/` }).catch(() => undefined);
            await c.ref.update({ anexos: FieldValue.arrayRemove(a) });
            return { success: true };
        }

        if (p.action === 'avaliar') {
            const c = await conversa(p.conversa);
            const tRef = c.ref.collection('turnos').doc(idValido(p.turno) || '-');
            const antes = await tRef.get();
            if (!antes.exists) throw new HttpsError('not-found', 'Resposta não encontrada.');
            await tRef.update({ avaliacao: { util: p.util === true, motivo: String(p.motivo || '').trim().slice(0, 500), em: FieldValue.serverTimestamp() } });
            // G3: a primeira avaliação conta para os itens da rota (só o número; a nova avaliação do mesmo turno não conta de novo).
            const rotaT: string[] = Array.isArray(antes.data()!.rota) ? antes.data()!.rota : [];
            if (rotaT.length && !antes.data()!.avaliacao) {
                await db.collection(COL_PERSO_USO).doc(orgId).set({ organization_id: orgId, itens: Object.fromEntries(rotaT.map((id) => [id, { [p.util === true ? 'util' : 'nao_util']: FieldValue.increment(1) }])), atualizado_em: FieldValue.serverTimestamp() }, { merge: true })
                    .catch((e) => console.error('laboratorio: uso dos itens', e));
            }
            // A11: contagem do mês para o relatório (troca de opinião move de um lado para o outro).
            const velho = antes.data()!.avaliacao;
            const campo = (u: boolean) => (u ? 'uteis' : 'nao_uteis');
            if (!velho || velho.util !== (p.util === true)) {
                await db.collection('labUsoMensal').doc(`${orgId}_${mesDe(new Date())}`).set({ avaliacoes: {
                    [campo(p.util === true)]: FieldValue.increment(1), ...(velho ? { [campo(velho.util === true)]: FieldValue.increment(-1) } : {}),
                } }, { merge: true });
            }
            return { success: true };
        }

        if (p.action === 'exportar') {
            const c = await conversa(p.conversa);
            const ts = (await c.ref.collection('turnos').orderBy('criado_em').get()).docs;
            const eventos: Record<number, Array<{ texto: string; tecnico: string | null }>> = {};
            if (p.trilha === true) {
                for (let i = 0; i < ts.length; i++) {
                    eventos[i] = (await ts[i].ref.collection('eventos').orderBy('seq').get()).docs.map((e) => ({ texto: e.data().texto, tecnico: e.data().tecnico || null }));
                }
            }
            const cfg = await lerConfigAssistente(db, orgId);
            const markdown = A.conversaEmMarkdown({ titulo: c.d.titulo, assistente: cfg.identidade.nome }, ts.map((t) => ({
                pergunta: t.data().pergunta, resposta: t.data().resposta || '', status: t.data().status, fontes: t.data().fontes || [],
                custo_brl: Number(t.data().custo_brl) || 0, em: iso(t.data().criado_em)?.slice(0, 16).replace('T', ' ') || null, erro: t.data().erro || null,
            })), eventos);
            return { nome: `${nomeSeguro(c.d.titulo || 'conversa').slice(0, 80)}.md`, markdown };
        }

        // ---- Etapa 13: a resposta como arquivo (.docx e .pdf com o timbre do órgão, .xlsx com as tabelas, .md).
        // 6.72: baixar um relatório do turno. Os dados são lidos de novo, com a identidade e os acessos de agora.
        if (p.action === 'relatorio') {
            const c = await conversa(p.conversa);
            const t = (await c.ref.collection('turnos').doc(idValido(p.turno) || '-').get()).data();
            const rel = ((t?.relatorios || []) as RL.RelatorioTurno[]).find((x) => x.id === p.relatorio);
            const spec = rel ? RL.specLimpa(rel.spec) : null;
            if (!spec) throw new A.InvalidoAssistente('Relatório não encontrado nesta resposta.');
            const formato = (RL.FORMATOS_RELATORIO as readonly string[]).includes(p.formato) ? p.formato as RL.FormatoRelatorio : null;
            if (!formato) throw new A.InvalidoAssistente('Formato não aceito.');
            const ctx: CtxFerramentas = { db, orgId, uid, nome, org, restrito: (await db.collection('labConfig').doc(orgId).get()).data()?.ferramentas?.restrito === true };
            let arq;
            try { arq = await arquivoRelatorio(ctx, spec, formato, { permitidos: F.GRUPOS, ativos: await gruposAtivos(db, org) }); } catch (e) {
                if (e instanceof AvisoFerramenta) throw new A.InvalidoAssistente(e.message);
                throw e;
            }
            const base = arq.titulo.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'relatorio';
            const sai = (mime: string, buf: Buffer) => ({ nome: `${base}.${formato}`, mime, base64: buf.toString('base64') });
            if (formato === 'csv') return sai('text/csv;charset=utf-8', arq.buffer!);
            if (formato === 'xlsx') return sai('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', arq.buffer!);
            const doc = AR.markdownParaDoc(arq.markdown!, arq.titulo);
            const cfgDoc = await lerConfigDocumento(db, orgId);
            if (formato === 'docx') return sai('application/vnd.openxmlformats-officedocument.wordprocessingml.document', await docParaDocx(doc, cfgDoc, { titulo: arq.titulo }));
            return sai('application/pdf', (await renderizarDocumento(doc, cfgDoc, {})).buffer);
        }
        if (p.action === 'artefato') {
            const c = await conversa(p.conversa);
            const t = (await c.ref.collection('turnos').doc(idValido(p.turno) || '-').get()).data();
            if (!t || t.status !== 'concluido' || !t.resposta) throw new A.InvalidoAssistente('Só uma resposta pronta pode ser baixada.');
            const formato = (AR.FORMATOS as readonly string[]).includes(p.formato) ? p.formato as AR.Formato : null;
            if (!formato) throw new A.InvalidoAssistente('Formato não aceito.');
            const titulo = String(c.d.titulo || 'Resposta do assistente');
            const usadas = ((t.fontes || []) as A.FonteTurno[]).filter((f: any) => f.usada);
            const md = `${String(t.resposta).trim()}${usadas.length ? `\n\n## Fontes\n\n${usadas.map((f) => `- [${f.n}] ${f.titulo}${f.pag_ini ? `, p. ${f.pag_ini}` : ''}${f.link && /^https:\/\//.test(f.link) ? ` (${f.link})` : ''}`).join('\n')}` : ''}\n`;
            // Nome do arquivo: só letras, números, espaço, ponto, hífen e sublinhado (navegadores descartam nomes estranhos).
            const base = titulo.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'resposta';
            const sai = (ext: string, mime: string, buf: Buffer) => ({ nome: `${base}.${ext}`, mime, base64: buf.toString('base64') });
            if (formato === 'md') return sai('md', 'text/markdown', Buffer.from(`# ${titulo}\n\n${md}`, 'utf8'));
            if (formato === 'xlsx') {
                const wb = XLSX.utils.book_new();
                AR.tabelasDoMarkdown(String(t.resposta)).forEach((x) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(x.linhas), x.nome));
                return sai('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
            }
            const doc = AR.markdownParaDoc(md, titulo);
            const cfgDoc = await lerConfigDocumento(db, orgId);
            if (formato === 'docx') return sai('docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await docParaDocx(doc, cfgDoc, { titulo }));
            return sai('pdf', 'application/pdf', (await renderizarDocumento(doc, cfgDoc, {})).buffer);
        }

        throw new HttpsError('invalid-argument', 'Ação desconhecida.');
    } catch (e) {
        if (e instanceof A.InvalidoAssistente || e instanceof InvalidoAcervo || e instanceof P.InvalidoPerso || e instanceof L.InvalidoAcao || e instanceof PJ.InvalidoProjeto || e instanceof K.InvalidoConector || e instanceof AV.InvalidoAvaliacao || e instanceof InvalidoGovernanca || e instanceof InvalidoQualidade) throw new HttpsError('invalid-argument', e.message);
        if (e instanceof Recusa) throw new HttpsError('failed-precondition', e.message);
        throw e;
    }
});
