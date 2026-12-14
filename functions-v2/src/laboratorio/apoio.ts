import * as admin from '../shared/admin';
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { REGION } from '../platform/helpers';
import { hasAnyOrgPermission, hasOrgPermission, PERMISSOES_ASSISTENTE } from '../shared/permissions';
import { vinculoBloqueado, orgSuspensa } from '../shared/vinculo';
import { FLAG_LABORATORIO, labDoOrgao, mesclarPlataforma, motivoBloqueio } from '../shared/laboratorio';
import { DONO_PLATAFORMA } from '../shared/labProvedores';
import { configAssistente, pronto } from '../shared/labAssistente';
import { configVetoresLimpa } from '../shared/labTrechos';
import { PERMISSAO_MODULO, podeAprovar, podeRedigir, sanitizeConfig as configDocumentos } from '../shared/registroDocumentos';
import { lotacoesDe, unidadeDecide } from '../shared/secretaria';
import { numeroDe, restrito } from '../shared/labFontes';
import { mesDe } from '../shared/labProvedores';
import * as A from '../shared/labApoio';
import * as M from '../shared/labApoioMotor';
import * as AG from '../shared/labApoioAgentes';
import * as T from '../shared/labApoioTriagem';
import * as SG from '../shared/labSeguranca';
import { aprenderNomes } from '../shared/servicosDocumento';
import { Recusa, dolar, executarIA, lerConfig, modelosDoOrgao } from './motor';
import { comTarefa } from './tarefasAcao';
import { ErroIA } from './ia';
import { membrosDo, unidadesDa } from './acoes';
import { COL_COLECOES, COL_DOCS, textoGuardado } from './acervoDados';
import { COL_FONTES } from './fontes';
import { lerConfigAssistente, motivoUso } from './assistente';
import { faltaAceite } from './governanca';
import { COL_APOIO, COL_APOIO_MES, historicoDoRegistro, rodarApoio, seloNoRegistro } from './apoioMotor';
import { caminhoModeloDevolucao, despachoDaTriagem, modeloDevolucaoDoOrgao } from './devolucaoOrgao';
import { conferirModeloDocx } from './devolucaoDocx';
import { entregar } from '../secretaria/arquivos';

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * laboratorioApoio — análise preliminar do assistente nos registros (docs/ANALISE_PRELIMINAR.md).
 * FUNÇÃO RESERVADA: órgão sem a concessão do super-admin recebe "não encontrado" em tudo,
 * para não confirmar que a função existe.
 *
 * Configuração (exigem "Configurar o assistente"):
 *  - config_obter:  configuração, diagnóstico e as listas para escolher (membros, unidades, coleções).
 *  - config_salvar: grava `labConfig/{org}.apoio` (auditado `ANALISE_PRELIMINAR_CONFIG`).
 *  - config_gerar_guia: lê até 8 pareceres e propõe um guia de estilo; não grava (auditado `ANALISE_PRELIMINAR_GUIA`).
 *  - config_modelo_devolucao: envia, baixa ou tira o modelo .docx do despacho de devolução (Storage; auditado).
 *  - config_propor_licoes: lê os problemas que o juiz apontou nos últimos ensaios e propõe incluir, trocar ou tirar
 *    lições do órgão; não grava (auditado `ANALISE_PRELIMINAR_LICOES`).
 * Análise de um registro (etapa 2; módulo ligado; motor em apoioMotor.ts):
 *  - estimar / pedir: quem está em "quem pede"; pedir cria `labApoio/{id}` na fila (uma em andamento por consulta).
 *  - obter: versões e a análise que a pessoa vê (M.podeVerAnalise); rodar: roda até ~8 min.
 *  - cancelar / retomar: quem pediu ou quem configura.
 */

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

interface Pedido {
    organizationId?: string;
    action?: 'config_obter' | 'config_salvar' | 'config_gerar_guia' | 'config_propor_licoes' | 'formulario' | 'estimar' | 'pedir' | 'refazer_minuta' | 'obter' | 'rodar' | 'cancelar' | 'retomar'
        | 'marcar' | 'ensaio_candidatos' | 'ensaio_iniciar' | 'ensaio_listar' | 'devolucao' | 'devolucao_docx' | 'config_modelo_devolucao';
    /** config_modelo_devolucao: 'salvar' (base64 + nome), 'remover' ou 'baixar'. */
    op?: string;
    base64?: string;
    nome?: string;
    /** marcar: 'sim' | 'nao' | null; ensaio_iniciar: ids das consultas. */
    valor?: unknown;
    registros?: unknown;
    docs?: unknown;
    /** config_propor_licoes: as lições como estão na tela (ainda não salvas). */
    licoes?: unknown;
    /** Estimar no cadastro: a consulta vai ter restrição de acesso? Quantos arquivos vão anexados? */
    restrita?: boolean;
    anexos_qtd?: number;
    config?: unknown;
    registroId?: string;
    /** Etapa 8: processes, expedientes ou parcerias (padrão: processes). */
    modulo?: string;
    id?: string;
    pedido?: unknown;
}

const NAO_ENCONTRADO = () => new HttpsError('not-found', 'Não encontrado.');

/** Números do órgão para o diagnóstico (só contagens; nenhum conteúdo). */
async function entradaDiagnostico(db: Db, orgId: string, org: Dados, bloqueio: string | null, labDoc: Dados, c: A.ConfigApoio): Promise<A.EntradaDiagnostico> {
    const lab = labDoOrgao(org);
    const [cfgIA, platIA, regras, itens] = await Promise.all([
        lerConfig(db, orgId),
        lerConfig(db, DONO_PLATAFORMA),
        db.collection(COL_FONTES).where('organization_id', '==', orgId).where('modulo', '==', 'consultas').get(),
        db.collection(COL_DOCS).where('organization_id', '==', orgId).where('fonte.modulo', '==', 'consultas').count().get(),
    ]);
    const aut = platIA.autorizacoes?.[orgId];
    const ativas = regras.docs.map((d) => d.data()).filter((r) => r.ativa === true);
    return {
        labAtivo: lab.ativo,
        bloqueio,
        acervo: lab.acervo.ativo,
        assistente: lab.assistente.ativo,
        assistentePronto: pronto(configAssistente(labDoc.assistente)),
        orcamento: Number(cfgIA.orcamento?.mensal_brl) > 0 || Number(aut?.orcamento_brl) > 0,
        vetores: !!configVetoresLimpa(labDoc.vetores).ativo,
        regrasConsultas: ativas.length,
        regrasComDocumentos: ativas.filter((r) => r.documentos === 'todos' || (r.documentos === 'especies' && Array.isArray(r.especies) && r.especies.includes('aprovados'))).length,
        itensConsultas: itens.data().count,
        documentosRegistro: configDocumentos('processes', org.documentosRegistros?.processes).enabled === true,
        estiloDocs: c.estilo.docs.length,
        guia: !!c.estilo.guia.trim(),
        moduloLigado: A.MODULOS_APOIO.some((m) => c.modulos[m].ligado),
    };
}

interface Ctx {
    p: Pedido; orgId: string; uid: string; nome: string; org: Dados; vinc: Dados; configura: boolean; bloqueio: string | null; cfg: A.ConfigApoio; labDoc: Dados;
}

const idOk = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : '');
const iso = (v: any): string | null => v?.toDate?.()?.toISOString?.() || null;
const invalido = (e: unknown) => {
    if (e instanceof A.InvalidoApoio) return new HttpsError('invalid-argument', e.message);
    return e;
};

/** Etapa 2: pedir, estimar, rodar, ver, cancelar e retomar a análise de um registro. */
async function acoesDaAnalise(db: Db, c: Ctx) {
    const { p, orgId, uid, nome, cfg } = c;
    const modulo: A.ModuloApoio = (A.MODULOS_APOIO as readonly string[]).includes(String(p.modulo)) ? p.modulo as A.ModuloApoio : 'processes';
    const perfil = A.PERFIL_MODULO[modulo];
    if (!cfg.modulos[modulo].ligado) throw new HttpsError('failed-precondition', `A análise preliminar não está ligada em ${A.NOME_MODULO_APOIO[modulo]}.`);
    const col = db.collection(COL_APOIO);

    /** O registro, do mesmo órgão. */
    const registro = async (id: unknown) => {
        const rid = idOk(id);
        const s = rid ? await db.collection(modulo).doc(rid).get() : null;
        if (!s?.exists || s.data()?.organization_id !== orgId) throw new HttpsError('not-found', 'Registro não encontrado.');
        return s;
    };
    const podePedirAqui = async () => A.podePedir(cfg, uid, cfg.quem_pede.modo === 'lista' ? await unidadesDa(db, orgId, uid) : []);
    /** Quem vê (M.podeVerAnalise) com a atribuição nos documentos do registro calculada só quando precisa. */
    const quemVe = async (reg: Dados): Promise<M.QuemVe> => {
        const responsavel = (reg.responsible_user_id as string) || null;
        let atribuicao = false;
        if (cfg.quem_ve === 'grupo' && !c.configura && responsavel !== uid) {
            const cfgDoc = configDocumentos(modulo, (c.org.documentosRegistros || {})[modulo]);
            const un = await db.collection('secUnidades').where('organization_id', '==', orgId).get();
            const unidades = un.docs.map((d) => d.data()).filter((u) => u.ativa !== false && !u.excluida).map((u) => ({ lotacoes: lotacoesDe(u), decide: unidadeDecide(u) }));
            const q = { uid, admin: hasOrgPermission(c.vinc as never, PERMISSAO_MODULO[modulo]), funcao: String(c.vinc.function || ''), responsavel, unidades };
            atribuicao = podeRedigir(cfgDoc, q) || podeAprovar(cfgDoc, q);
        }
        return { uid, configura: c.configura, responsavel, atribuicao };
    };
    const analise = async (id: unknown) => {
        const aid = idOk(id);
        const s = aid ? await col.doc(aid).get() : null;
        if (!s?.exists || s.data()?.organization_id !== orgId || (s.data()?.modulo || 'processes') !== modulo) throw new HttpsError('not-found', 'Análise não encontrada.');
        return s;
    };
    const daMesma = async (registroId: string) =>
        (await col.where('organization_id', '==', orgId).where('registro_id', '==', registroId).get()).docs.filter((s) => !s.data().ensaio);
    const modelosAs = async () => {
        const cfgAs = await lerConfigAssistente(db, orgId);
        if (!pronto(cfgAs)) throw new HttpsError('failed-precondition', 'O assistente do órgão não está configurado (faltam os modelos do orquestrador e do redator). Avise quem configura o Laboratório.');
        return cfgAs;
    };

    // Etapa 5: o que a tela do pedido precisa saber (cadastro e ficha). Quem não pode pedir recebe só `pode: false`.
    if (p.action === 'formulario') {
        if (!(await podePedirAqui())) return { pode: false };
        const [cfgAs, mesSnap, colecoes] = await Promise.all([
            lerConfigAssistente(db, orgId),
            db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`).get(),
            cfg.colecoes.length ? db.getAll(...cfg.colecoes.map((id) => db.collection(COL_COLECOES).doc(id))) : Promise.resolve([]),
        ]);
        const impedimento = c.bloqueio || await motivoUso(db, orgId, c.org, c.vinc) || await faltaAceite(db, orgId, uid)
            || (!pronto(cfgAs) ? 'O assistente do órgão não está configurado. Avise quem configura o Laboratório.' : null)
            || ((Number(mesSnap.data()?.custo_brl) || 0) >= cfg.teto_mes_brl ? 'O teto do mês da análise preliminar foi atingido. Avise quem configura o Laboratório.' : null);
        return {
            pode: true, impedimento,
            bases: A.BASES.filter((b) => b === 'acervo' || (b === 'acervo_geral' && cfg.permitir_geral) || (b === 'acervo_web' && cfg.permitir_web)).map((b) => ({ id: b, nome: A.NOME_BASE[b] })),
            base_padrao: cfg.base_padrao, profundidade: cfg.profundidade, teto_brl: cfg.teto_analise_brl,
            colecoes: colecoes.filter((s) => s.exists && s.data()?.organization_id === orgId).map((s) => ({ id: s.id, nome: String(s.data()!.nome || 'Coleção') })),
            limites: M.LIMITES_PEDIDO,
            // 14/12/2026: triagem da consulta (só em Consultas, quando o órgão a deixa ligada).
            triagem: modulo === 'processes' && cfg.triagem.ligada, teto_triagem_brl: cfg.triagem.teto_brl,
        };
    }

    if (p.action === 'estimar' || p.action === 'pedir') {
        if (!(await podePedirAqui())) throw new HttpsError('permission-denied', 'Você não está entre as pessoas que podem pedir a análise preliminar.');
        // Estimar no cadastro: a consulta ainda não existe (a tela diz se ela terá restrição).
        const reg = p.action === 'estimar' && !p.registroId ? null : await registro(p.registroId);
        const d = reg ? reg.data() || {} : { access_restriction: p.restrita === true ? 'Sim' : '' };
        let pedido: M.PedidoApoio;
        // Estimar a triagem com arquivos ainda não enviados (cadastro, ou arquivos novos na ficha): conta pela quantidade.
        const bruto = (p.pedido || {}) as Dados;
        const soArquivosNovos = p.action === 'estimar' && bruto.tipo === 'triagem' && !(Array.isArray(bruto.anexos) && bruto.anexos.length) && Number(p.anexos_qtd) > 0;
        try { pedido = M.pedidoLimpo(soArquivosNovos ? { ...bruto, anexos: ['novos'] } : bruto, cfg, p.action === 'pedir' && restrito(perfil.fonte, d)); } catch (e) { throw invalido(e); }
        if (soArquivosNovos) pedido.anexos = [];
        const triagem = pedido.tipo === 'triagem';
        if (triagem && modulo !== 'processes') throw new HttpsError('invalid-argument', 'A triagem existe só nas Consultas.');
        const teto = triagem ? cfg.triagem.teto_brl : cfg.teto_analise_brl;
        if (reg && pedido.anexos.length) {
            const docs = await db.getAll(...pedido.anexos.map((id) => reg.ref.collection('documentos').doc(id)));
            if (docs.some((s) => !s.exists || s.data()?.papel !== 'anexo' || s.data()?.excluido)) throw new HttpsError('invalid-argument', 'Um dos documentos escolhidos não é anexo deste registro.');
        }
        // Parecer a partir de uma triagem: a triagem tem de ser deste registro, pronta e visível para quem pede.
        if (reg && pedido.triagem_de) {
            const t = await col.doc(pedido.triagem_de).get();
            const x = t.data();
            if (!x || x.organization_id !== orgId || x.registro_id !== reg.id || x.pedido?.tipo !== 'triagem' || !['concluida', 'concluida_aviso'].includes(x.status)
                || !M.podeVerAnalise(cfg, x as never, await quemVe(reg.data() || {}))) throw new HttpsError('invalid-argument', 'A triagem escolhida não é uma triagem pronta deste registro.');
        }
        const cfgAs = await modelosAs();
        if (p.action === 'estimar') {
            const [cat, cotacao] = await Promise.all([modelosDoOrgao(db, orgId), dolar(db)]);
            const preco = (l: Array<{ provedor: string; modelo: string }>) => {
                const m = l[0] && cat.find((x) => x.provedor === l[0].provedor && x.id === l[0].modelo);
                return m ? { entrada: m.entrada, saida: m.saida, moeda: m.moeda } : null;
            };
            const precos = { orquestrador: preco(cfgAs.modelos.orquestrador), pesquisador: preco(cfgAs.modelos.pesquisador), redator: preco(cfgAs.modelos.redator) };
            const qtd = pedido.anexos.length || Math.max(0, Math.floor(Number(p.anexos_qtd) || 0));
            // Triagem: pelo tamanho guardado dos anexos (caracteres lidos na entrada); sem ele, ~200 páginas por anexo.
            // ponytail: o tamanho do anexo vem do campo `texto_caracteres` quando a entrada o gravou; senão, a média.
            let caracteres = 0;
            if (triagem) {
                const docs = reg && pedido.anexos.length ? await db.getAll(...pedido.anexos.map((id) => reg.ref.collection('documentos').doc(id))) : [];
                caracteres = docs.reduce((s, x) => s + (Number(x.data()?.texto_caracteres) || 400_000), 0) || Math.max(1, qtd) * 400_000;
                caracteres = Math.min(caracteres, cfg.triagem.max_caracteres);
            }
            const estimado = triagem ? T.estimarTriagemBrl(caracteres, precos, cotacao) : M.estimarApoioBrl(
                { contexto: pedido.contexto.length + 2000 + 32_000 * Math.min(M.LIMITES_PEDIDO.anexos, qtd), questoes: Math.max(1, pedido.questoes.length), semelhantes: cfg.max_semelhantes, profundidade: pedido.profundidade },
                precos, cotacao,
            );
            return { estimado_brl: Math.min(estimado, teto), sem_preco: estimado === 0, teto_brl: teto, restrita: restrito(perfil.fonte, d) || pedido.incluir_restritos, base: pedido.base, tipo: pedido.tipo, ...(triagem ? { caracteres } : {}) };
        }
        if (c.bloqueio) throw new HttpsError('failed-precondition', c.bloqueio);
        const impedimento = await motivoUso(db, orgId, c.org, c.vinc) || await faltaAceite(db, orgId, uid);
        if (impedimento) throw new HttpsError('failed-precondition', impedimento);
        const mes = Number((await db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`).get()).data()?.custo_brl) || 0;
        if (mes >= cfg.teto_mes_brl) throw new HttpsError('resource-exhausted', 'O teto do mês da análise preliminar foi atingido. Avise quem configura o Laboratório.');
        const ref = col.doc();
        const a = await db.runTransaction(async (tx) => {
            // Uma análise em andamento por consulta.
            const anteriores = (await tx.get(col.where('organization_id', '==', orgId).where('registro_id', '==', reg!.id))).docs.map((x) => x.data()).filter((x) => !x.ensaio);
            if (anteriores.some((x) => M.ATIVOS.includes(x.status))) throw new HttpsError('failed-precondition', `Já há uma análise em andamento ${perfil.nesta}.`);
            const versao = anteriores.reduce((m, x) => Math.max(m, Number(x.versao) || 0), 0) + 1;
            const novo = {
                organization_id: orgId, modulo, registro_id: reg!.id, numero: numeroDe(perfil.fonte, d), versao, status: 'na_fila', passo: 0,
                pedido, restrita: restrito(perfil.fonte, d) || pedido.incluir_restritos, por: uid, por_nome: nome, custo_brl: 0, teto_brl: teto,
                avisos: [], observacoes: [], parcial: false, parar: false, tentativas: 0, criado_em: FieldValue.serverTimestamp(),
            };
            tx.set(ref, novo);
            return novo;
        });
        await seloNoRegistro(db, a, ref.id, 'na_fila', 0);
        await historicoDoRegistro(db, a, uid, nome, `${triagem ? 'Triagem' : 'Análise preliminar'} do assistente pedida por ${nome} (versão ${a.versao})`);
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_PEDIDA',
            details: { analise: ref.id, registro: reg!.id, versao: a.versao, base: pedido.base, questoes: pedido.questoes.length, profundidade: pedido.profundidade, restrita: a.restrita, tipo: pedido.tipo, triagem_de: pedido.triagem_de || null },
            timestamp: FieldValue.serverTimestamp(),
        });
        return { id: ref.id, versao: a.versao };
    }

    if (p.action === 'obter') {
        const reg = await registro(p.registroId);
        const qv = await quemVe(reg.data() || {});
        const visiveis = (await daMesma(reg.id)).filter((s) => M.podeVerAnalise(cfg, s.data() as never, qv))
            .sort((x, y) => (Number(y.data().versao) || 0) - (Number(x.data().versao) || 0));
        const escolhida = visiveis.find((s) => s.id === p.id) || visiveis[0];
        const saidas = escolhida ? Object.fromEntries((await escolhida.ref.collection('saidas').get()).docs.map((s) => {
            const { em: _em, ...resto } = s.data();
            // O texto lido de cada ficha fica no servidor (pode ser longo); a tela mostra resumo, pontos e trechos.
            if (s.id === 'fichas') resto.fichas = (resto.fichas || []).map(({ texto: _t, ...f }: Dados) => f);
            if (s.id === 'preparo') resto.anexos = (resto.anexos || []).map(({ texto: _t, ...m }: Dados) => m);
            if (s.id === 'estilo') resto.modelos = (resto.modelos || []).map(({ texto: _t, ...m }: Dados) => m);
            return [s.id, resto];
        })) : null;
        const resumo = (s: admin.firestore.QueryDocumentSnapshot) => {
            const x = s.data();
            return { id: s.id, versao: x.versao, status: x.status, por_nome: x.por_nome, criado_em: iso(x.criado_em), concluido_em: iso(x.concluido_em), custo_brl: x.custo_brl || 0, tipo: x.pedido?.tipo === 'triagem' ? 'triagem' : 'parecer', triagem_de: x.pedido?.triagem_de || null };
        };
        const x = escolhida?.data();
        return {
            pode_pedir: await podePedirAqui(),
            versoes: visiveis.map(resumo),
            // A tela precisa saber se a triagem existe aqui para oferecer "Começar o parecer" com o mesmo pedido.
            triagem_ligada: modulo === 'processes' && cfg.triagem.ligada,
            analise: escolhida ? {
                ...resumo(escolhida), pedido: x!.pedido, passo: x!.passo, passos: M.passosDe(x!.pedido?.tipo).map((id) => ({ id, nome: M.NOME_PASSO[id] })), avisos: x!.avisos || [], observacoes: x!.observacoes || [],
                devolucao: x!.devolucao ? { texto: x!.devolucao.texto, faltam: x!.devolucao.faltam || [], por_nome: x!.devolucao.por_nome, em: iso(x!.devolucao.em) } : null,
                assinatura_configurada: !!cfg.triagem.assinatura,
                parcial: !!x!.parcial, restrita: !!x!.restrita, motivo: x!.motivo || null, erro: x!.erro || null, teto_brl: x!.teto_brl,
                proxima_em: iso(x!.proxima_em), pode_cancelar: M.ATIVOS.includes(x!.status) && (x!.por === uid || c.configura),
                pode_retomar: ['parada', 'erro'].includes(x!.status) && (x!.por === uid || c.configura), saidas, marcas: x!.marcas || {},
            } : null,
        };
    }

    // Etapa 6: refazer só a minuta (e a conferência): nova versão que reaproveita a pesquisa de uma análise pronta.
    if (p.action === 'refazer_minuta') {
        if (!(await podePedirAqui())) throw new HttpsError('permission-denied', 'Você não está entre as pessoas que podem pedir a análise preliminar.');
        const s = await analise(p.id);
        const a = s.data()!;
        const reg = await registro(a.registro_id);
        if (!M.podeVerAnalise(cfg, a as never, await quemVe(reg.data() || {}))) throw new HttpsError('not-found', 'Análise não encontrada.');
        if (!['concluida', 'concluida_aviso'].includes(a.status)) throw new HttpsError('failed-precondition', 'Só se refaz a minuta de uma análise pronta.');
        if (a.pedido?.tipo === 'triagem') throw new HttpsError('failed-precondition', 'A triagem não tem minuta: use "Começar o parecer" a partir dela.');
        if (c.bloqueio) throw new HttpsError('failed-precondition', c.bloqueio);
        const impedimento = await motivoUso(db, orgId, c.org, c.vinc) || await faltaAceite(db, orgId, uid);
        if (impedimento) throw new HttpsError('failed-precondition', impedimento);
        await modelosAs();
        const mes = Number((await db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`).get()).data()?.custo_brl) || 0;
        if (mes >= cfg.teto_mes_brl) throw new HttpsError('resource-exhausted', 'O teto do mês da análise preliminar foi atingido. Avise quem configura o Laboratório.');
        const passoMinuta = M.PASSOS.indexOf('minuta');
        const pesquisa = (await s.ref.collection('saidas').get()).docs.filter((x) => M.PASSOS.indexOf(x.id as M.PassoParecer) < passoMinuta);
        const ref = col.doc();
        const novo = await db.runTransaction(async (tx) => {
            const anteriores = (await tx.get(col.where('organization_id', '==', orgId).where('registro_id', '==', reg.id))).docs.map((x) => x.data()).filter((x) => !x.ensaio);
            if (anteriores.some((x) => M.ATIVOS.includes(x.status))) throw new HttpsError('failed-precondition', `Já há uma análise em andamento ${perfil.nesta}.`);
            const versao = anteriores.reduce((mx, x) => Math.max(mx, Number(x.versao) || 0), 0) + 1;
            const n = {
                organization_id: orgId, modulo, registro_id: reg.id, numero: a.numero, versao, status: 'na_fila', passo: passoMinuta,
                pedido: a.pedido, restrita: !!a.restrita, por: uid, por_nome: nome, custo_brl: 0, teto_brl: cfg.teto_analise_brl,
                avisos: (a.avisos || []).filter((x: string) => !/conferência|aspas|ponto\(s\) para revisar/i.test(x)),
                observacoes: (a.observacoes || []).filter((x: string) => !/conferência|aspas|ponto\(s\) para revisar/i.test(x)), parcial: !!a.parcial, parar: false, tentativas: 0,
                refeita_de: { id: s.id, versao: a.versao }, criado_em: FieldValue.serverTimestamp(),
            };
            tx.set(ref, n);
            for (const x of pesquisa) tx.set(ref.collection('saidas').doc(x.id), x.data());
            return n;
        });
        await seloNoRegistro(db, novo, ref.id, 'na_fila', passoMinuta);
        await historicoDoRegistro(db, novo, uid, nome, `Minuta da análise preliminar refeita por ${nome} (versão ${novo.versao}, a partir da versão ${a.versao})`);
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_REPROCESSADA',
            details: { analise: ref.id, de: s.id, registro: reg.id, versao: novo.versao, so_minuta: true }, timestamp: FieldValue.serverTimestamp(),
        });
        return { id: ref.id, versao: novo.versao };
    }

    if (p.action === 'rodar' || p.action === 'cancelar' || p.action === 'retomar') {
        const s = await analise(p.id);
        const a = s.data()!;
        const reg = await registro(a.registro_id);
        if (!M.podeVerAnalise(cfg, a as never, await quemVe(reg.data() || {}))) throw new HttpsError('not-found', 'Análise não encontrada.');
        if (p.action === 'rodar') return { status: await rodarApoio(db, s.id, Date.now() + 500_000) };
        if (a.por !== uid && !c.configura) throw new HttpsError('permission-denied', 'Só quem pediu (ou quem configura o Laboratório) cancela ou retoma a análise.');
        if (p.action === 'cancelar') {
            if (!M.ATIVOS.includes(a.status)) throw new HttpsError('failed-precondition', 'A análise não está em andamento.');
            // Na fila: cancela já. Rodando: o motor para antes do próximo passo.
            const direto = await db.runTransaction(async (tx) => {
                const atual = (await tx.get(s.ref)).data();
                if (atual?.status === 'na_fila') { tx.update(s.ref, { status: 'cancelada', parar: true, motivo: `Cancelada por ${nome}.`, concluido_em: FieldValue.serverTimestamp() }); return true; }
                tx.update(s.ref, { parar: true });
                return false;
            });
            if (direto) {
                await seloNoRegistro(db, a, s.id, 'cancelada', Number(a.passo) || 0);
                await historicoDoRegistro(db, a, uid, nome, `Análise preliminar do assistente cancelada por ${nome} (versão ${a.versao})`);
                await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_CANCELADA', details: { analise: s.id, registro: a.registro_id, versao: a.versao }, timestamp: FieldValue.serverTimestamp() });
            }
            return { status: direto ? 'cancelada' : 'cancelando' };
        }
        if (!['parada', 'erro'].includes(a.status)) throw new HttpsError('failed-precondition', 'Só se retoma uma análise parada ou com erro.');
        await modelosAs();
        const ativa = (await daMesma(a.registro_id)).some((x) => x.id !== s.id && M.ATIVOS.includes(x.data().status));
        if (ativa) throw new HttpsError('failed-precondition', `Já há outra análise em andamento ${perfil.nesta}.`);
        await s.ref.update({ status: 'na_fila', tentativas: 0, parar: false, proxima_em: FieldValue.delete(), motivo: FieldValue.delete(), erro: FieldValue.delete(), concluido_em: FieldValue.delete() });
        await seloNoRegistro(db, a, s.id, 'na_fila', Number(a.passo) || 0);
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_RETOMADA', details: { analise: s.id, registro: a.registro_id, versao: a.versao, passo: M.nomeDoPasso(a.pedido?.tipo, Number(a.passo) || 0) }, timestamp: FieldValue.serverTimestamp() });
        return { status: 'na_fila' };
    }

    // 14/12/2026: minuta de devolução, no modelo do órgão, SEM IA (fidelidade ao texto). Numa triagem pronta,
    // escolhida pelo membro; quem vê a triagem gera (a versão nova substitui a anterior).
    if (p.action === 'devolucao' || p.action === 'devolucao_docx') {
        const s = await analise(p.id);
        const a = s.data()!;
        if (a.ensaio || a.pedido?.tipo !== 'triagem') throw new HttpsError('failed-precondition', 'A devolução sai de uma triagem.');
        const reg = await registro(a.registro_id);
        if (!M.podeVerAnalise(cfg, a as never, await quemVe(reg.data() || {}))) throw new HttpsError('not-found', 'Análise não encontrada.');
        if (!['concluida', 'concluida_aviso'].includes(a.status)) throw new HttpsError('failed-precondition', 'A triagem ainda não terminou.');
        // Quem decide entre devolver e responder é o membro (a tela recomenda pelo enquadramento). Triagem sem
        // enquadramento (feita antes de 14/12/2026, quando ele podia faltar) usa o que o relatório diz.
        // 14/12/2026: o despacho sai do modelo .docx do órgão (página, formatação e redação dele); o texto é o mesmo do Word.
        const { texto, faltam, docx } = await despachoDaTriagem(s, reg.data() || {}, cfg.triagem, String(c.org.name || ''), orgId, c.labDoc);
        if (p.action === 'devolucao_docx') {
            if (!a.devolucao) throw new HttpsError('failed-precondition', 'Gere o despacho de devolução antes de baixá-lo.');
            return entregar(docx, `devolucao-${String(reg.data()?.pgea || a.numero || a.registro_id).replace(/[^\w.-]+/g, '_')}-v${a.versao}.docx`, MIME_DOCX, uid);
        }
        await s.ref.update({ devolucao: { texto, faltam, por: uid, por_nome: nome, em: FieldValue.serverTimestamp() } });
        await historicoDoRegistro(db, a, uid, nome, `Minuta de devolução gerada por ${nome} a partir da triagem (versão ${a.versao})`);
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_DEVOLUCAO', details: { analise: s.id, registro: a.registro_id, versao: a.versao, faltam }, timestamp: FieldValue.serverTimestamp() });
        return { texto, faltam };
    }

    // Etapa 7: marcar uma consulta semelhante como pertinente ou não (quem vê a análise; vale para todos que veem).
    if (p.action === 'marcar') {
        const s = await analise(p.id);
        const a = s.data()!;
        if (a.ensaio) throw new HttpsError('not-found', 'Análise não encontrada.');
        const reg = await registro(a.registro_id);
        if (!M.podeVerAnalise(cfg, a as never, await quemVe(reg.data() || {}))) throw new HttpsError('not-found', 'Análise não encontrada.');
        const alvo = idOk(p.registroId);
        const fichas = ((await s.ref.collection('saidas').doc('fichas').get()).data()?.fichas || []) as Dados[];
        if (!alvo || !fichas.some((f) => f.registro_id === alvo)) throw new HttpsError('invalid-argument', 'Essa consulta não está entre as semelhantes desta análise.');
        const valor = p.valor === 'sim' || p.valor === 'nao' ? p.valor : null;
        await s.ref.update(new FieldPath('marcas', alvo), valor ? { valor, por: uid, por_nome: nome, em: new Date().toISOString() } : FieldValue.delete());
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_MARCADA', details: { analise: s.id, registro: a.registro_id, semelhante: alvo, valor }, timestamp: FieldValue.serverTimestamp() });
        return { valor };
    }

    // Etapa 7: ensaio com consultas já respondidas (quem configura). A análise não vê o parecer da própria consulta;
    // no fim, o juiz compara a minuta com ele. Não aparece na consulta (sem selo, histórico nem sino).
    if (p.action === 'ensaio_candidatos' || p.action === 'ensaio_iniciar' || p.action === 'ensaio_listar') {
        if (!c.configura) throw new HttpsError('permission-denied', 'Só quem configura o Laboratório faz o ensaio.');
        if (p.action === 'ensaio_listar') {
            const l = (await col.where('organization_id', '==', orgId).where('ensaio', '==', true).get()).docs
                .sort((x, y) => (y.data().criado_em?.toMillis?.() || 0) - (x.data().criado_em?.toMillis?.() || 0)).slice(0, 50);
            return {
                itens: l.map((s) => {
                    const x = s.data();
                    return { id: s.id, modulo: x.modulo || 'processes', registro_id: x.registro_id, numero: x.numero, status: x.status, passo: x.passo, custo_brl: x.custo_brl || 0, criado_em: iso(x.criado_em), resultado: x.ensaio_resultado || null, erro: x.erro || x.motivo || null };
                }),
            };
        }
        // Candidatas: consultas sem restrição com parecer aprovado no acervo.
        const docs = (await db.collection(COL_DOCS).where('organization_id', '==', orgId).where('fonte.modulo', '==', perfil.fonte).select('fonte', 'excluido', 'sem_ia').limit(3000).get())
            .docs.filter((d) => !d.data().excluido && !d.data().sem_ia && M.ehModeloDeEstilo(d.data().fonte));
        const ids = [...new Set(docs.map((d) => String(d.data().fonte.registro_id)))].filter((id) => idOk(id)).slice(0, 300);
        const regs = ids.length ? (await db.getAll(...ids.map((id) => db.collection(modulo).doc(id)))).filter((s) => s.exists && s.data()?.organization_id === orgId && !restrito(perfil.fonte, s.data()!)) : [];
        if (p.action === 'ensaio_candidatos') {
            return { itens: regs.map((s) => ({ id: s.id, numero: numeroDe(perfil.fonte, s.data()!), titulo: String(s.data()![perfil.objeto] || perfil.singular).slice(0, 200) })) };
        }
        const escolhidas = [...new Set((Array.isArray(p.registros) ? p.registros : []).map(idOk).filter(Boolean))];
        if (!escolhidas.length || escolhidas.length > M.MAX_ENSAIO) throw new HttpsError('invalid-argument', `Escolha de 1 a ${M.MAX_ENSAIO} consultas.`);
        const porId = new Map(regs.map((s) => [s.id, s]));
        if (escolhidas.some((id) => !porId.has(id))) throw new HttpsError('invalid-argument', 'Uma das consultas escolhidas não tem parecer aprovado no acervo ou tem restrição de acesso.');
        if (c.bloqueio) throw new HttpsError('failed-precondition', c.bloqueio);
        const impedimento = await motivoUso(db, orgId, c.org, c.vinc) || await faltaAceite(db, orgId, uid);
        if (impedimento) throw new HttpsError('failed-precondition', impedimento);
        await modelosAs();
        const mes = Number((await db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`).get()).data()?.custo_brl) || 0;
        if (mes >= cfg.teto_mes_brl) throw new HttpsError('resource-exhausted', 'O teto do mês da análise preliminar foi atingido.');
        const criadas: string[] = [];
        for (const id of escolhidas) {
            const d = porId.get(id)!.data()!;
            let pedido: M.PedidoApoio;
            try { pedido = M.pedidoLimpo({ contexto: M.contextoDoEnsaio(d, perfil, numeroDe(perfil.fonte, d)), questoes: [], base: 'acervo', profundidade: cfg.profundidade }, cfg, false); } catch (e) { throw invalido(e); }
            const ref = col.doc();
            await ref.set({
                organization_id: orgId, modulo, registro_id: id, numero: numeroDe(perfil.fonte, d), versao: 0, ensaio: true, status: 'na_fila', passo: 0,
                pedido, restrita: false, por: uid, por_nome: nome, custo_brl: 0, teto_brl: cfg.teto_analise_brl,
                avisos: [], observacoes: [], parcial: false, parar: false, tentativas: 0, criado_em: FieldValue.serverTimestamp(),
            });
            criadas.push(ref.id);
        }
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_ENSAIO_INICIADO', details: { analises: criadas, registros: escolhidas }, timestamp: FieldValue.serverTimestamp() });
        return { ids: criadas };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
}

export const laboratorioApoio = onCall<Pedido>({ region: REGION, timeoutSeconds: 540, memory: '1GiB' }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.');
    const p = request.data || {};
    const orgId = String(p.organizationId || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) throw NAO_ENCONTRADO();
    const db = admin.firestore();
    const uid = request.auth.uid;

    const [vincSnap, orgSnap, platSnap, flagsSnap] = await Promise.all([
        db.collection('userOrganizations').doc(`${uid}_${orgId}`).get(),
        db.collection('organizations').doc(orgId).get(),
        db.collection('platformConfig').doc('laboratorio').get(),
        db.collection('platformConfig').doc('featureFlags').get(),
    ]);
    const vinc = vincSnap.data();
    // Sem vínculo ativo ou sem a concessão: a mesma resposta, que não diz se a função existe.
    if (!vincSnap.exists || vinculoBloqueado(vinc) || !orgSnap.exists) throw NAO_ENCONTRADO();
    if (!A.apoioConcedido(platSnap.data()?.reservadas, orgId)) throw NAO_ENCONTRADO();
    const org = orgSnap.data() || {};
    const bloqueio = motivoBloqueio({
        flagLigada: flagsSnap.data()?.flags?.[FLAG_LABORATORIO] === true,
        plataforma: mesclarPlataforma(platSnap.data()),
        orgId,
        orgSuspensa: orgSuspensa(org),
    });
    const configura = hasAnyOrgPermission(vinc as never, PERMISSOES_ASSISTENTE);
    const labRef = db.collection('labConfig').doc(orgId);
    const labDoc = (await labRef.get()).data() || {};
    const nome = String(vinc?.user_name || request.auth.token.name || 'Usuário');

    if (!String(p.action || '').startsWith('config_')) {
        return acoesDaAnalise(db, { p, orgId, uid, nome, org, vinc: vinc!, configura, bloqueio, cfg: A.configApoio(labDoc.apoio), labDoc });
    }
    if (!configura) {
        throw new HttpsError('permission-denied', 'Só quem tem a atribuição "Configurar o assistente" configura a análise preliminar.');
    }

    if (p.action === 'config_obter') {
        const c = A.configApoio(labDoc.apoio);
        const [membros, unidades, colecoes, entrada, estilo] = await Promise.all([
            membrosDo(db, orgId),
            db.collection('secUnidades').where('organization_id', '==', orgId).get(),
            db.collection(COL_COLECOES).where('organization_id', '==', orgId).get(),
            entradaDiagnostico(db, orgId, org, bloqueio, labDoc, c),
            candidatosDeEstilo(db, orgId, c.estilo.docs),
        ]);
        return {
            config: c,
            diagnostico: A.diagnostico(entrada),
            modulos: A.MODULOS_APOIO.map((m) => ({ id: m, nome: A.NOME_MODULO_APOIO[m], liberado: A.MODULOS_LIBERADOS.includes(m) })),
            bases: A.BASES.map((b) => ({ id: b, nome: A.NOME_BASE[b] })),
            limites: A.LIMITES,
            membros: membros.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            unidades: unidades.docs.filter((d) => d.data().ativa !== false && !d.data().excluida)
                .map((d) => ({ id: d.id, nome: String(d.data().nome || 'Unidade') })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            colecoes: colecoes.docs.map((d) => ({ id: d.id, nome: String(d.data().nome || 'Coleção') })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            estilo_candidatos: estilo,
            // Rodada 2: o catálogo dos agentes do motor e a peça padrão de cada módulo (o órgão ajusta em `config.motor`).
            agentes: AG.AGENTES_APOIO,
            pecas: A.MODULOS_APOIO.map((m) => ({ modulo: m, nome: AG.SKILLS_APOIO[m].nome, estrutura: AG.SKILLS_APOIO[m].estrutura, checagem: AG.SKILLS_APOIO[m].checagem })),
            limites_motor: AG.LIMITES_AGENTES,
            // 14/12/2026: o padrão da triagem (o órgão vê o texto que vale quando deixa o campo vazio).
            triagem_padrao: { normas: T.NORMAS_PADRAO, modelo: T.MODELO_DEVOLUCAO_PADRAO, campos: T.CAMPOS_DEVOLUCAO, limites: T.LIMITES_TRIAGEM },
            modelo_devolucao_docx: labDoc.modelo_devolucao_docx || null,
            atualizado: labDoc.apoio?.por_nome ? { por: String(labDoc.apoio.por_nome), em: labDoc.apoio.em?.toDate?.()?.toISOString() || null } : null,
        };
    }

    if (p.action === 'config_salvar') {
        let c: A.ConfigApoio;
        try { c = A.configApoioLimpa(p.config); } catch (e) {
            if (e instanceof A.InvalidoApoio) throw new HttpsError('invalid-argument', e.message);
            throw e;
        }
        // Coleções e documentos de estilo têm de ser do órgão (o servidor não confia na lista da tela).
        const refs = [
            ...c.colecoes.map((id) => db.collection(COL_COLECOES).doc(id)),
            ...c.estilo.docs.map((id) => db.collection(COL_DOCS).doc(id)),
        ];
        if (refs.length) {
            const snaps = await db.getAll(...refs);
            if (snaps.some((s) => s.data()?.organization_id !== orgId)) throw new HttpsError('invalid-argument', 'Coleção ou documento de estilo não encontrado no acervo do órgão.');
            if (snaps.slice(c.colecoes.length).some((s) => s.data()?.sem_ia === true)) {
                throw new HttpsError('invalid-argument', 'Um documento de estilo está marcado "Não enviar à IA" e não pode servir de modelo.');
            }
        }
        await labRef.set({ apoio: { ...c, por: uid, por_nome: nome, em: FieldValue.serverTimestamp() } }, { merge: true });
        await db.collection('auditLogs').add({
            organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_CONFIG',
            details: {
                modulos: A.MODULOS_APOIO.filter((m) => c.modulos[m].ligado),
                quem_pede: c.quem_pede.modo, pessoas: c.quem_pede.pessoas.length, unidades: c.quem_pede.unidades.length,
                quem_ve: c.quem_ve, base_padrao: c.base_padrao, permitir_geral: c.permitir_geral, permitir_web: c.permitir_web,
                teto_analise_brl: c.teto_analise_brl, teto_mes_brl: c.teto_mes_brl,
                agentes_ajustados: Object.keys(c.motor.agentes), pecas_do_orgao: A.MODULOS_APOIO.filter((m) => c.motor.pecas[m].estrutura), licoes: c.motor.licoes.length, reordenar: c.motor.reordenar,
            },
            timestamp: FieldValue.serverTimestamp(),
        });
        return { success: true, config: c };
    }

    if (p.action === 'config_gerar_guia') return gerarGuia(db, orgId, uid, nome, A.configApoio(labDoc.apoio), p.docs);
    if (p.action === 'config_propor_licoes') return proporLicoes(db, orgId, uid, nome, A.configApoio(labDoc.apoio), p.licoes);

    // 14/12/2026: o modelo .docx do despacho de devolução (página, formatação e redação do órgão). Sem envio, vale o padrão.
    if (p.action === 'config_modelo_devolucao') {
        const arq = admin.storage().bucket().file(caminhoModeloDevolucao(orgId));
        if (p.op === 'baixar') {
            const { buf, proprio } = await modeloDevolucaoDoOrgao(orgId, labDoc);
            return entregar(buf, proprio ? String(labDoc.modelo_devolucao_docx?.nome || 'modelo-devolucao.docx') : 'modelo-devolucao-padrao.docx', MIME_DOCX, uid);
        }
        if (p.op === 'remover') {
            await arq.delete({ ignoreNotFound: true });
            await labRef.set({ modelo_devolucao_docx: FieldValue.delete() }, { merge: true });
            await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_MODELO_DEVOLUCAO', details: { op: 'remover' }, timestamp: FieldValue.serverTimestamp() });
            return { modelo_devolucao_docx: null };
        }
        if (p.op !== 'salvar') throw new HttpsError('invalid-argument', 'Operação desconhecida.');
        const buf = Buffer.from(String(p.base64 || ''), 'base64');
        let campos: string[];
        try { campos = await conferirModeloDocx(buf); } catch (e) { throw new HttpsError('invalid-argument', e instanceof Error ? e.message : 'Modelo inválido.'); }
        await arq.save(buf, { resumable: false, contentType: MIME_DOCX });
        const meta = { nome: String(p.nome || 'modelo-devolucao.docx').slice(0, 200), tamanho: buf.length, campos, por: uid, por_nome: nome, em: new Date().toISOString() };
        await labRef.set({ modelo_devolucao_docx: meta }, { merge: true });
        await db.collection('auditLogs').add({ organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_MODELO_DEVOLUCAO', details: { op: 'salvar', tamanho: buf.length, campos }, timestamp: FieldValue.serverTimestamp() });
        return { modelo_devolucao_docx: meta };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida.');
});

/**
 * T9: documentos do acervo que podem servir de modelo de estilo: pareceres e minutas aprovados das fontes de
 * registros e os documentos enviados ao acervo (não capas, não anexos, nunca "Não enviar à IA").
 * Os já escolhidos vêm sempre, mesmo fora dos 300 mais recentes.
 */
async function candidatosDeEstilo(db: Db, orgId: string, escolhidos: string[]) {
    // ponytail: lê até 1500 itens do acervo (sem índice novo) e fica com os 300 mais recentes; busca por título se crescer.
    const snap = await db.collection(COL_DOCS).where('organization_id', '==', orgId).limit(1500)
        .select('titulo', 'fonte', 'sem_ia', 'excluido', 'criado_em').get();
    const ms = (d: admin.firestore.QueryDocumentSnapshot) => d.data().criado_em?.toMillis?.() || 0;
    const ok = snap.docs.filter((d) => !d.data().excluido && !d.data().sem_ia && (!d.data().fonte || M.ehModeloDeEstilo(d.data().fonte)))
        .sort((x, y) => ms(y) - ms(x));
    const lista = ok.slice(0, 300);
    const faltam = escolhidos.filter((id) => !lista.some((d) => d.id === id));
    const extras = faltam.length ? (await db.getAll(...faltam.map((id) => db.collection(COL_DOCS).doc(id)))).filter((s) => s.exists && s.data()?.organization_id === orgId) : [];
    return [...lista, ...extras].map((d) => ({
        id: d.id,
        titulo: String(d.data()?.titulo || 'Documento').slice(0, 200),
        origem: d.data()?.fonte?.modulo ? `${String(d.data()!.fonte.modulo)} · ${String(d.data()!.fonte.tipo_documento || 'documento')}` : 'enviado ao acervo',
    }));
}

/** T9: "Gerar guia de estilo": lê uma amostra de pareceres e propõe um guia, que quem configura revisa e salva. */
async function gerarGuia(db: Db, orgId: string, uid: string, nome: string, c: A.ConfigApoio, pedidos: unknown) {
    const cfgAs = await lerConfigAssistente(db, orgId);
    if (!pronto(cfgAs)) throw new HttpsError('failed-precondition', 'Configure antes os modelos do assistente (Painel Administrativo › Assistente).');
    const mes = Number((await db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`).get()).data()?.custo_brl) || 0;
    if (mes >= c.teto_mes_brl) throw new HttpsError('resource-exhausted', 'O teto do mês da análise preliminar foi atingido.');
    // A amostra: os documentos que a tela mandou (até 8), ou os fixados e os pareceres aprovados mais recentes.
    let ids = Array.isArray(pedidos) ? [...new Set(pedidos.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)))].slice(0, 8) : [];
    if (!ids.length) {
        const recentes = (await candidatosDeEstilo(db, orgId, c.estilo.docs)).filter((x) => x.origem !== 'enviado ao acervo').map((x) => x.id);
        ids = [...new Set([...c.estilo.docs, ...recentes])].slice(0, 6);
    }
    if (!ids.length) throw new HttpsError('failed-precondition', 'Não há pareceres aprovados no acervo para ler. Escolha documentos de estilo ou escreva o guia.');
    const snaps = await db.getAll(...ids.map((id) => db.collection(COL_DOCS).doc(id)));
    const amostras: Array<{ titulo: string; texto: string }> = [];
    for (const s of snaps) {
        const d = s.data();
        if (!d || d.organization_id !== orgId || d.excluido || d.sem_ia) continue;
        const t = await textoGuardado(d.arquivo).catch(() => null);
        const texto = t ? t.paginas.map((pg) => pg.blocos.map((b) => b.texto).join('\n')).join('\n') : String(d.inicio || '');
        if (texto.trim()) amostras.push({ titulo: String(d.titulo || 'Parecer'), texto: texto.slice(0, 5000) });
    }
    if (!amostras.length) throw new HttpsError('failed-precondition', 'Os documentos escolhidos não têm texto lido. Confira o acervo.');
    const lista = cfgAs.modelos.redator;
    const pseud = cfgAs.pseudonimizar ? SG.novosPseudonimos() : null;
    await aprenderNomes(pseud, [M.pedidoGuia(amostras)]);
    const conteudo = pseud ? SG.pseudonimizar(M.pedidoGuia(amostras), pseud) : M.pedidoGuia(amostras);
    let ultimo: unknown = null;
    for (const m of lista) {
        try {
            const r = await comTarefa(db, 'guia', { organization_id: orgId, uid, por: nome, nome: 'Guia de estilo da análise preliminar', abre: { tipo: 'config', aba: 'analise' } }, () => executarIA(db, {
                orgId, uid, nome, finalidade: 'analise_preliminar:guia', provedor: m.provedor, modelo: m.modelo,
                sistema: AG.comAjustes(M.SISTEMA_GUIA, c.motor, 'estilista'), mensagens: [{ role: 'user', content: conteudo }], max_tokens: AG.agenteApoio('estilista').max_tokens, json: false,
                temperatura: AG.temperaturaDe(c.motor, 'estilista'),
            }));
            await db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`).set({ organization_id: orgId, custo_brl: FieldValue.increment(r.custo_brl) }, { merge: true });
            await db.collection('auditLogs').add({
                organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_GUIA',
                details: { documentos: amostras.length, custo_brl: +r.custo_brl.toFixed(6) }, timestamp: FieldValue.serverTimestamp(),
            });
            return { guia: (pseud ? SG.restaurar(r.texto, pseud) : r.texto).trim().slice(0, A.LIMITES.guia), lidos: amostras.map((a) => a.titulo), custo_brl: +r.custo_brl.toFixed(4) };
        } catch (e) {
            ultimo = e;
            if (e instanceof ErroIA && e.temporario) continue;
            break;
        }
    }
    if (ultimo instanceof Recusa || ultimo instanceof ErroIA) throw new HttpsError('failed-precondition', ultimo.message);
    throw ultimo;
}

/**
 * Rodada 2, memória do órgão: "Propor lições". O aprendiz lê os problemas que o juiz apontou nos últimos ensaios (já
 * gravados; nenhum documento é relido) e propõe incluir, trocar ou tirar lições. Não grava: quem configura aceita cada
 * uma na tela e salva.
 */
async function proporLicoes(db: Db, orgId: string, uid: string, nome: string, c: A.ConfigApoio, daTela: unknown) {
    const cfgAs = await lerConfigAssistente(db, orgId);
    if (!pronto(cfgAs)) throw new HttpsError('failed-precondition', 'Configure antes os modelos do assistente (Painel Administrativo › Assistente).');
    const refMes = db.collection(COL_APOIO_MES).doc(`${orgId}_${mesDe(new Date())}`);
    if ((Number((await refMes.get()).data()?.custo_brl) || 0) >= c.teto_mes_brl) throw new HttpsError('resource-exhausted', 'O teto do mês da análise preliminar foi atingido.');
    const ensaios = (await db.collection(COL_APOIO).where('organization_id', '==', orgId).where('ensaio', '==', true).get()).docs
        .sort((x, y) => (y.data().criado_em?.toMillis?.() || 0) - (x.data().criado_em?.toMillis?.() || 0))
        .map((s) => s.data().ensaio_resultado).filter((r) => r && (typeof r.nota === 'number' || (r.problemas || []).length)).slice(0, 20)
        .map((r) => ({ nota: typeof r.nota === 'number' ? r.nota : null, problemas: (Array.isArray(r.problemas) ? r.problemas : []).map(String).slice(0, 8) }));
    if (ensaios.length < 2) throw new HttpsError('failed-precondition', 'Faça ao menos 2 ensaios antes de pedir lições: é dos problemas apontados neles que as lições saem.');
    const licoes = Array.isArray(daTela) ? AG.licoesLimpas(daTela) : c.motor.licoes;
    const ag = AG.agenteApoio('aprendiz');
    const lista = cfgAs.modelos.critico.length ? cfgAs.modelos.critico : cfgAs.modelos.orquestrador;
    const pseud = cfgAs.pseudonimizar ? SG.novosPseudonimos() : null;
    const pedido = AG.pedidoAprendiz(licoes, ensaios);
    await aprenderNomes(pseud, [pedido]);
    let ultimo: unknown = null;
    for (const m of lista) {
        try {
            const r = await comTarefa(db, 'licoes', { organization_id: orgId, uid, por: nome, nome: 'Lições da análise preliminar', abre: { tipo: 'config', aba: 'analise' } }, () => executarIA(db, {
                orgId, uid, nome, finalidade: 'analise_preliminar:licoes', provedor: m.provedor, modelo: m.modelo,
                sistema: AG.comAjustes(AG.SISTEMA_APRENDIZ, c.motor, 'aprendiz'), mensagens: [{ role: 'user', content: pseud ? SG.pseudonimizar(pedido, pseud) : pedido }],
                max_tokens: ag.max_tokens, json: ag.json, temperatura: AG.temperaturaDe(c.motor, 'aprendiz'),
            }));
            await refMes.set({ organization_id: orgId, custo_brl: FieldValue.increment(r.custo_brl) }, { merge: true });
            const operacoes = AG.lerOperacoes(pseud ? SG.restaurar(r.texto, pseud) : r.texto, licoes);
            await db.collection('auditLogs').add({
                organization_id: orgId, user_id: uid, user_name: nome, action: 'ANALISE_PRELIMINAR_LICOES',
                details: { ensaios: ensaios.length, propostas: operacoes.length, custo_brl: +r.custo_brl.toFixed(6) }, timestamp: FieldValue.serverTimestamp(),
            });
            return { licoes, operacoes, ensaios: ensaios.length, custo_brl: +r.custo_brl.toFixed(4) };
        } catch (e) {
            ultimo = e;
            if (e instanceof ErroIA && e.temporario) continue;
            break;
        }
    }
    if (ultimo instanceof Recusa || ultimo instanceof ErroIA) throw new HttpsError('failed-precondition', ultimo.message);
    throw ultimo;
}
