import * as admin from '../shared/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { HISTORICO_CONFIG, MAX_TEXTO_LONGO, ROTULO_ORIGEM, Rito, acoesHistorico, assuntoHistorico, documentoEfetivo, lotacoesDe, sanitizeCalendario, sanitizeRito, texto, tipoUnidade, unidadeDecide, unidadeExpede } from '../shared/secretaria';
import { sanitizeDoc } from '../shared/documento';
import { conteudoGravado } from '../shared/arquivo';
import { formularioDe, sanitizeFormulario } from '../shared/camposProcesso';
import { codigoDe, codigosRepetidos, numeracaoDe, numeracaoTipoDe, sanitizeNumeracao, sanitizeNumeracaoTipo } from '../shared/numeracao';
import { COL, REGION, administraOrgao, carregarContexto, erroUsuario, exigirAdmin, exigirAdminDoOrgao, exigirAuth, exigirGestor, paraEstrutura } from './context';
import { ESPECIES, cienciaDias, sanitizeTextosProntos, textosProntosDe } from '../shared/comunicacoes';
import { ESPECIES_AUDIENCIA } from '../shared/audiencias';
import { MAX_ITENS_PROPOSTA, TIPOS_PETICAO, listasDe, sanitizeListas } from '../shared/listasOrgao';

/** Nomes que o sistema já tem em cada lista do órgão (não se repetem). */
const SISTEMA_LISTAS = { comunicacao: Object.values(ESPECIES), audiencia: Object.values(ESPECIES_AUDIENCIA), origem: Object.values(ROTULO_ORIGEM), peticao: TIPOS_PETICAO };
import { emArvore, orgaosDe, sanitizeCompetencias } from '../shared/orgaos';
import { criarEstrutura, lerOrgaos, removerOrgao, salvarOrgao } from './orgaos';
import { sanitizeDocumentoConfig } from './documentoConfig';
import { MAX_MODELO_BYTES, MIME_BIZAGI, MIMES_ORIGINAL, interpretarModelo, preencherDocx, textoParaRito } from './importarModelo';
import { MIME_DOCX } from './conversao';
import { MIMES_LISTAS, propostaDoArquivo } from './listasArquivo';
import { MODULOS, ROTULO_MODULO, ehModuloOrigem, integracoesDe, integracoesGravadas, lerFlags, modulosAtivos } from '../shared/modulos';
import { SituacaoRegistro, fasesDePaginaInvalidas } from '../shared/situacaoRegistro';
import { AoRegistro, aoRegistroInvalido, defDaCriacao } from '../shared/painelModulos';
import { PaginaDef, errosCriaRegistro, sanitizeCriaRegistro } from '../shared/registroCriado';
import type { Contexto } from './context';
import {
    aceitarConviteEquipe, convidarEquipe, convitesPendentes, decidirPedido, obterUnidadeDocumento, pedirLotacao,
    excluirUnidade, revogarConviteEquipe, salvarUnidade, salvarUnidadeDocumento, verConviteEquipe,
} from './unidades';
import { migrarRito } from './migrarRito';
import { pacoteDoRito, paginasCitadas } from '../shared/pacoteRito';
import { peSuspensoPlataforma } from '../shared/vinculo';
import { Config as FluxoConfig, configDe, sanitizeConfig as sanitizeFluxo } from '../shared/fluxoRecursal';

export { TIPOS_DOCUMENTO_PADRAO } from './documentoConfig';

/**
 * Configuração do Processo Eletrônico do órgão (function `secretariaConfig`,
 * nome mantido): ativação, unidades de lotação e equipes, ritos, tipos de
 * processo, papel timbrado, modelos e calendário. A tela fica no Painel
 * Administrativo do órgão; a gestão de cada unidade, também na própria
 * página do Processo Eletrônico.
 */

const MAX_MODELOS = 200;
// O documento do Firestore tem teto de 1 MB; modelo com imagens maiores fica no original.
const MAX_MODELO_JSON = 900_000;
const caminhoModelo = (orgId: string, id: string) => `secretaria/${orgId}/modelos/${id}`;

const MAX_UNIDADES_PROPOSTA = 30;
const MAX_MODELOS_PROPOSTA = 60;
/** Soma do texto dos modelos que um pacote de outro órgão traz (a chamada aceita até 10 MB). */
const MAX_TEXTO_MODELOS_PROPOSTA = 6_000_000;

/** Tira do rito referências a unidades e modelos que não são do órgão. */
function filtrarRefsRito(rito: Rito, unidades: Set<string>, modelos: Set<string>): Rito {
    return {
        ...rito,
        fases: rito.fases.map((f) => {
            const { unidade_id, modelos: ms, ...resto } = f;
            const validos = (ms || []).filter((m) => modelos.has(m));
            // Documento exigido com modelo de fora do órgão: fica a exigência, sem o modelo.
            const limpa = <T extends { modelo_id?: string }>(e: T): T => {
                if (!e.modelo_id || modelos.has(e.modelo_id)) return e;
                const { modelo_id: _fora, ...sem } = e;
                return sem as T;
            };
            if (resto.documentos) resto.documentos = resto.documentos.map(limpa);
            if (resto.acoes_regras) resto.acoes_regras = resto.acoes_regras.map((r) => (r?.documento ? { ...r, documento: limpa(r.documento) } : r));
            return { ...resto,...(unidade_id && unidades.has(unidade_id) ? { unidade_id } : {}), ...(validos.length ? { modelos: validos } : {}) };
        }),
    };
}

/** Esqueleto de modelo criado pela implantação de um rito, para completar no editor. */
function esqueletoModelo(nome: string) {
    const p = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
    return {
        type: 'doc',
        content: [
            { type: 'heading', attrs: { level: 2, textAlign: 'center' }, content: [{ type: 'text', text: nome.toUpperCase() }] },
            p('Processo nº {{numero}} · {{assunto}}'),
            p('Interessados: {{partes}}'),
            p('[Texto do documento]'),
            p('{{unidade}}, {{data_extenso}}.'),
            p('{{usuario}}'),
        ],
    };
}

/** Arquivo enviado pelo navegador (base64), conferido em tipo e tamanho. */
function arquivoRecebido(v: unknown, tipos: string[]) {
    const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const mime = String(a.mime || '');
    if (!tipos.includes(mime)) throw new HttpsError('invalid-argument', 'Formato de arquivo não aceito');
    const buf = Buffer.from(String(a.base64 || ''), 'base64');
    if (!buf.length) throw new HttpsError('invalid-argument', 'Arquivo vazio');
    if (buf.length > MAX_MODELO_BYTES) throw new HttpsError('invalid-argument', 'Arquivo acima de 5 MB');
    return { buf, mime, nome: texto(a.nome, 160) || 'modelo' };
}
const MAX_RITOS = 50;
const MAX_TIPOS = 100;
/** Ritos, tipos e modelos excluídos (suave) não contam no limite nem aparecem nas listas. */
const naoExcluidos = (snap: admin.firestore.QuerySnapshot) => snap.docs.filter((d) => d.data().excluido !== true);
const quando = (v: unknown): string | null => (v && typeof (v as { toDate?: unknown }).toDate === 'function'
    ? (v as admin.firestore.Timestamp).toDate().toISOString() : typeof v === 'string' ? v : null);
/** Versões guardadas por rito ou modelo (as mais antigas saem). */
const MAX_VERSOES = 20;

/**
 * Guarda a versão atual de um rito ou modelo em `versoes/{n}` antes de
 * sobrescrever, para o admin poder voltar atrás. Só os campos editáveis.
 */
export async function guardarVersao(ref: admin.firestore.DocumentReference, atual: admin.firestore.DocumentData, campos: string[]) {
    const n = Number(atual.versao) || 1;
    const dados: Record<string, unknown> = { versao: n, salvo_em: atual.updated_at || atual.created_at || null, salvo_por: atual.updated_by || atual.created_by || null };
    for (const k of campos) if (atual[k] !== undefined) dados[k] = atual[k];
    await ref.collection('versoes').doc(String(n).padStart(6, '0')).set(dados);
    const antigas = await ref.collection('versoes').orderBy('versao', 'desc').offset(MAX_VERSOES).get();
    if (!antigas.empty) { const b = ref.firestore.batch(); antigas.docs.forEach((d) => b.delete(d.ref)); await b.commit(); }
}
const CAMPOS_RITO = ['nome', 'descricao', 'fases', 'exigir_tipo'];
/** Tipo de processo: o que o editor do tipo grava (a versão é aberta no editor, não restaurada direto). */
export const CAMPOS_TIPO = ['nome', 'sigla', 'descricao', 'rito_id', 'formulario', 'numeracao', 'pode_nascer_de', 'sigilo_padrao', 'urgente', 'unidade_inicial', 'orgao_id', 'cria_registro'];
/** `conteudo` é o mapa antigo; `conteudo_json`, o texto do editor em JSON (shared/arquivo.ts). */
const CAMPOS_MODELO = ['nome', 'tipo_documento', 'descricao', 'conteudo', 'conteudo_json'];

const RITO_PADRAO = {
    nome: 'Rito comum',
    descricao: 'Rito inicial criado na ativação. Pode ser editado ou substituído.',
    fases: [
        { id: 'autuacao', nome: 'Autuação' },
        { id: 'instrucao', nome: 'Instrução' },
        { id: 'decisao', nome: 'Decisão' },
        { id: 'cumprimento', nome: 'Cumprimento' },
        { id: 'encerramento', nome: 'Encerramento' },
    ],
};

type Acao = 'estado' | 'ativar' | 'salvarUnidade' | 'salvarRito' | 'salvarPreferencias' | 'salvarTipo' | 'salvarNumeracao' | 'salvarCodigos'
    | 'salvarDocumentoConfig' | 'salvarModelo' | 'obterModelo' | 'previaModelo' | 'salvarCalendario'
    | 'obterUnidadeDocumento' | 'salvarUnidadeDocumento' | 'convidarEquipe' | 'revogarConviteEquipe'
    | 'pedirLotacao' | 'decidirPedido' | 'verConviteEquipe' | 'aceitarConviteEquipe'
    | 'importarModelo' | 'baixarModelo' | 'extrairTextoRito' | 'aplicarPropostaRito'
    | 'versoes' | 'restaurarVersao' | 'excluirRito' | 'salvarOrgao' | 'removerOrgao' | 'criarEstrutura' | 'salvarTextosComunicacao' | 'salvarListas' | 'excluirUnidade' | 'migrarRito'
    | 'excluirTipo' | 'excluirModelo' | 'restaurar' | 'salvarIntegracoes' | 'historico' | 'exportarRito' | 'lerListas' | 'excluirDefinitivo'
    | 'estrutura' | 'salvarFluxoRecursal';

interface ConfigRequest extends Record<string, unknown> {
    organizationId: string;
    action: Acao;
    calendario?: unknown;
    alerta_prazos?: boolean;
    documento?: unknown;
    modelo?: unknown;
    tipo?: unknown;
    peticao_interrompe?: boolean;
    /** Dias corridos até a ciência por decurso (0 desliga). */
    ciencia_dias?: number;
    enabled?: boolean;
    id?: string;
    unidadeId?: string;
    unidade?: unknown;
    rito?: unknown;
    ativo?: boolean;
    token?: string;
    unidade_id?: string;
    arquivo?: unknown;
    valores?: unknown;
    proposta?: unknown;
    orgao?: unknown;
    orgaos?: unknown;
    textos?: unknown;
    integracoes?: unknown;
}

/** Módulos de onde o tipo (campos) ou o rito (ações) puxam registros. */
const modulosDoForm = (f: { campos?: Array<{ tipo?: string; modulo?: string }> } | null | undefined) =>
    new Set((f?.campos || []).filter((x) => x.tipo === 'registro' && x.modulo).map((x) => String(x.modulo)));
type RegraUsa = { pede?: string; modulo?: string; campos?: Array<{ tipo?: string; modulo?: string }>; ao_registro?: AoRegistro } | null;
const modulosDoRito = (r: { fases?: unknown } | null | undefined) => new Set((Array.isArray(r?.fases) ? r!.fases as Array<{ situacao_registro?: { modulo?: string }; acoes_regras?: RegraUsa[] }> : [])
    .flatMap((f) => [
        // A fase que conduz a situação de um registro (consulta, expediente) também usa o módulo.
        ...(f.situacao_registro?.modulo ? [String(f.situacao_registro.modulo)] : []),
        ...(f.acoes_regras || []).flatMap((x) => [
            ...(x?.pede === 'registro' && x.modulo ? [String(x.modulo)] : x?.pede === 'formulario' ? [...modulosDoForm(x)] : []),
            // "Leva ao painel": a ação escreve no registro do módulo.
            ...(x?.ao_registro?.modulo ? [String(x.ao_registro.modulo)] : []),
        ]),
    ]));

/** Rito que conduz registros de páginas próprias (ou leva dados a eles): a página, as fases e os campos que ele cita têm de existir. */
async function exigirPaginas(c: Contexto, rito: { fases?: unknown } | null | undefined) {
    const fases = (Array.isArray(rito?.fases) ? rito!.fases : []) as Array<{ nome?: string; situacao_registro?: SituacaoRegistro; acoes?: string[]; acoes_regras?: Array<{ ao_registro?: AoRegistro } | null> }>;
    const ids = [...new Set([
        ...fases.filter((f) => f.situacao_registro?.modulo === 'paginas').map((f) => String(f.situacao_registro!.pagina)),
        ...fases.flatMap((f) => (f.acoes_regras || []).filter((r) => r?.ao_registro?.modulo === 'paginas').map((r) => String(r!.ao_registro!.pagina))),
    ])];
    if (!ids.length) return;
    const tipos: Record<string, admin.firestore.DocumentData | null> = {};
    for (const id of ids) {
        const d = (await c.db.collection('entityTypes').doc(id).get()).data();
        tipos[id] = d && d.organization_id === c.orgId ? d : null;
    }
    const erros = [...fasesDePaginaInvalidas(fases, tipos), ...aoRegistroInvalido(fases, tipos)];
    if (erros.length) throw new HttpsError('failed-precondition', erros[0]);
}

/** De onde o tipo pode nascer ("Criar processo eletrônico" no outro módulo ou "Novo processo derivado"). */
const nascerDe = (v: unknown): string[] => [...new Set(Array.isArray(v) ? v.filter(ehModuloOrigem) : [])];
/** Módulos que o tipo usa: os dos campos, os de onde pode nascer e a página onde cria o registro. */
const modulosDoTipo = (t: { formulario?: unknown; pode_nascer_de?: unknown; cria_registro?: unknown } | null | undefined) =>
    new Set([...modulosDoForm(t?.formulario as never), ...nascerDe(t?.pode_nascer_de).filter((m) => m !== 'pe'), ...criaEm(sanitizeCriaRegistro(t?.cria_registro))]);
/** Módulo onde o tipo cria o registro na autuação (a página própria ou a consulta e o expediente). */
const criaEm = (cr: ReturnType<typeof sanitizeCriaRegistro>): string[] => (!cr ? [] : [cr.modulo || 'paginas']);

/** Módulo novo no tipo ou no rito precisa da integração ligada (o que já estava gravado segue valendo). */
async function exigirIntegracoes(c: Contexto, usados: Set<string>, antes: Set<string>) {
    const novos = [...usados].filter((m) => !antes.has(m));
    if (!novos.length) return;
    const ligadas = integracoesDe(c.org, await lerFlags(c.db)) as Record<string, boolean>;
    const off = novos.filter((m) => !ligadas[m]);
    if (off.length) {
        throw new HttpsError('failed-precondition', `Ligue a integração com ${off.map((m) => ROTULO_MODULO[m as keyof typeof ROTULO_MODULO] || m).join(' e ')} em "Integrações com outros módulos" antes de usar registros dele`);
    }
}

/** Membros ativos como as telas os mostram; e-mail só para quem gere (sem nome, o e-mail vira nome só para quem já o vê). */
function membrosDaTela(memSnap: admin.firestore.QuerySnapshot, veEmail: boolean) {
    return memSnap.docs.filter((d) => d.data().active !== false).map((d) => {
        const m = d.data();
        return {
            uid: String(m.user_id || d.id.split('_')[0]),
            nome: String(m.user_name || (veEmail && m.user_email) || 'Membro'),
            email: veEmail ? String(m.user_email || '') : '',
            funcao: String(m.function || ''),
            ...(m.provisorio === true ? { provisorio: true } : {}),
        };
    });
}

/** Unidades vivas como as telas as mostram: equipe, papéis resolvidos e, para quem gere, os pedidos de lotação. */
function unidadesDaTela(c: Contexto, uid: string) {
    return c.unidades.filter((u) => !u.excluida).map((u) => {
        const gere = c.ctx.isAdmin || c.gestorDe.includes(u.id);
        const lotacoes = lotacoesDe(u);
        return {
            id: u.id, nome: u.nome, sigla: u.sigla || '', codigo: codigoDe(u.codigo), tipo: u.tipo || 'secretaria', descricao: u.descricao || '',
            // O que a unidade faz no processo, já resolvido (escolha da unidade ou padrão do tipo).
            decide: unidadeDecide(u), expede: unidadeExpede(u),
            orgao_id: u.orgao_id || null, competencias: sanitizeCompetencias(u.competencias),
            ativa: u.ativa !== false, membros_uids: lotacoes.map((l) => l.uid), lotacoes,
            ...(gere ? { pedidos: Array.isArray(u.pedidos) ? u.pedidos : [] } : {}),
            pedi_lotacao: Array.isArray(u.pedidos) && u.pedidos.some((x: { uid: string }) => x.uid === uid),
            criada_por_mim: u.created_by === uid,
        };
    }).sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
}

/**
 * Estrutura do órgão (órgãos internos, unidades, equipes, convites e quem gere
 * o quê), para todas as páginas e o Painel Administrativo. Qualquer membro
 * ativo lê, com ou sem o Processo Eletrônico ligado. `c` já vem de
 * `paraEstrutura`: `isAdmin` aqui é quem gere a estrutura, não o admin do PE.
 */
async function estadoEstrutura(c: Contexto, uid: string) {
    const [cfgSnap, memSnap, convites] = await Promise.all([
        c.db.collection(COL.config).doc(c.orgId).get(),
        c.db.collection('userOrganizations').where('organization_id', '==', c.orgId).get(),
        convitesPendentes(c),
    ]);
    const veEmail = c.ctx.isAdmin || c.gestorDe.length > 0 || (c.adminOrgaos || []).length > 0;
    return {
        pe_ativo: c.org.secretariaConfig?.enabled === true,
        isAdmin: c.ctx.isAdmin,
        uid,
        minhasUnidades: c.ctx.unidadeIds,
        gestorDe: c.gestorDe,
        adminOrgaos: c.adminOrgaos || [],
        orgaos: emArvore(orgaosDe(cfgSnap.data()?.orgaos)),
        unidades_excluidas: c.unidades.filter((u) => u.excluida).map((u) => ({ id: u.id, nome: u.nome, sigla: u.sigla || '' })),
        unidades: unidadesDaTela(c, uid),
        convitesEquipe: convites,
        orgao: String(c.org.name || ''),
        membros: membrosDaTela(memSnap, veEmail),
    };
}

export const secretariaConfig = onCall<ConfigRequest>({ region: REGION }, async (request) => {
    const auth = exigirAuth(request);
    const p = request.data || ({} as ConfigRequest);

    // Convite de equipe: quem aceita pode ainda não ser membro do órgão.
    if (p.action === 'verConviteEquipe') return verConviteEquipe(p.token);
    if (p.action === 'aceitarConviteEquipe') return aceitarConviteEquipe(auth, p.token);

    const c = await carregarContexto(auth, p.organizationId, { permitirInativa: true });
    const { db, orgId } = c;
    const enabled = c.org.secretariaConfig?.enabled === true;
    const agora = FieldValue.serverTimestamp();
    const audit = (action: string, details: Record<string, unknown>) => auditar(db, orgId, auth.uid, c.userName, action, details);
    const exigirAtivo = () => {
        if (!enabled) throw new HttpsError('failed-precondition', 'O Processo Eletrônico não está ativo neste órgão');
    };

    if (p.action === 'estado') {
        if (!enabled && !c.ctx.isAdmin) return { enabled: false, isAdmin: false };
        const minhas = c.ctx.unidadeIds;
        const [ritosSnap, tiposSnap, cfgSnap, modelosSnap, memSnap, unCfgSnaps, convites] = await Promise.all([
            db.collection(COL.ritos).where('organization_id', '==', orgId).get(),
            db.collection(COL.tipos).where('organization_id', '==', orgId).get(),
            db.collection(COL.config).doc(orgId).get(),
            db.collection(COL.modelos).where('organization_id', '==', orgId).select('nome', 'tipo_documento', 'descricao', 'ativo', 'unidade_id', 'orgao_id', 'formato', 'arquivo_nome', 'excluido', 'excluido_em', 'excluido_por').get(),
            db.collection('userOrganizations').where('organization_id', '==', orgId).get(),
            minhas.length ? db.getAll(...minhas.map((id) => db.collection(COL.unidadeConfig).doc(id))) : Promise.resolve([]),
            convitesPendentes(c),
        ]);
        // Todo usuário lotado precisa ver os nomes de colegas para atribuir
        // processos; e-mail só para quem administra ou gere unidade.
        const veEmail = c.ctx.isAdmin || c.gestorDe.length > 0 || (c.adminOrgaos || []).length > 0;
        const membros = membrosDaTela(memSnap, veEmail);
        // Lixeira: quem excluiu, inclusive quem já saiu do órgão (só admin e gestão recebem itens).
        const nomes = new Map(memSnap.docs.map((d) => {
            const m = d.data();
            return [String(m.user_id || d.id.split('_')[0]), String(m.user_name || (veEmail && m.user_email) || '')] as [string, string];
        }));
        const lixo = (colecao: string, d: admin.firestore.QueryDocumentSnapshot) => ({
            colecao, id: d.id, nome: d.data().nome, em: quando(d.data().excluido_em), por: nomes.get(String(d.data().excluido_por || '')) || '',
        });
        const documento = sanitizeDocumentoConfig(cfgSnap.data()?.documento);
        // Timbrado e tipos efetivos das unidades em que a pessoa está lotada
        // (o editor e a redação usam o da unidade que tem o processo).
        const documentoUnidades: Record<string, unknown> = {};
        for (const s of unCfgSnaps) documentoUnidades[s.id] = documentoEfetivo(documento, s.data() as never);
        return {
            enabled,
            peticao_interrompe: c.org.secretariaConfig?.peticao_interrompe === true,
            // Integrações: o que o admin ligou e quais módulos o órgão tem ativos.
            integracoes: integracoesGravadas(c.org),
            modulos_ativos: modulosAtivos(c.org, await lerFlags(db)),
            isAdmin: c.ctx.isAdmin,
            uid: c.ctx.uid,
            minhasUnidades: minhas,
            gestorDe: c.gestorDe,
            // Órgãos internos que a pessoa administra por delegação (com os subordinados).
            adminOrgaos: c.adminOrgaos || [],
            // Órgãos internos, na ordem do organograma (vazio = entidade singular).
            orgaos: emArvore(orgaosDe(cfgSnap.data()?.orgaos)),
            // Unidade excluída só empresta o nome ao que já está nos autos.
            unidades_excluidas: c.unidades.filter((u) => u.excluida).map((u) => ({ id: u.id, nome: u.nome, sigla: u.sigla || '' })),
            unidades: unidadesDaTela(c, auth.uid),
            convitesEquipe: convites,
            ritos: ritosSnap.docs.filter((d) => d.data().excluido !== true).map((d) => {
                const r = d.data();
                return { id: d.id, nome: r.nome, descricao: r.descricao, fases: r.fases, versao: r.versao, ativo: r.ativo !== false, exigir_tipo: r.exigir_tipo === true };
            }),
            tipos: naoExcluidos(tiposSnap).map((d) => {
                const t = d.data();
                return {
                    id: d.id, nome: t.nome, sigla: t.sigla || '', codigo: codigoDe(t.codigo), descricao: t.descricao || '', rito_id: t.rito_id,
                    sigilo_padrao: t.sigilo_padrao || 'normal', urgente: t.urgente === true, unidade_inicial: t.unidade_inicial || null, ativo: t.ativo !== false,
                    orgao_id: t.orgao_id || null, formulario: formularioDe(t), numeracao: numeracaoTipoDe(t.numeracao), pode_nascer_de: nascerDe(t.pode_nascer_de),
                    cria_registro: sanitizeCriaRegistro(t.cria_registro), versao: Number(t.versao) || 1,
                };
            }).sort((a, b) => a.nome.localeCompare(b.nome)),
            // Processos já autuados com um tipo excluído seguem com o formulário dele (Editar dados, filtro da lista).
            tipos_excluidos: tiposSnap.docs.filter((d) => d.data().excluido === true)
                .map((d) => ({ id: d.id, nome: d.data().nome, formulario: formularioDe(d.data()) })),
            documento,
            documentoUnidades,
            calendario: sanitizeCalendario(cfgSnap.data()?.calendario),
            numeracao: numeracaoDe(cfgSnap.data()?.numeracao),
            alerta_prazos: cfgSnap.data()?.alerta_prazos === true,
            ciencia_dias: cienciaDias(cfgSnap.data()?.ciencia_dias),
            textos_comunicacao: textosProntosDe(cfgSnap.data()?.textos_comunicacao),
            listas: listasDe(cfgSnap.data()?.listas, SISTEMA_LISTAS),
            modelos: naoExcluidos(modelosSnap).map((d) => {
                const m = d.data();
                return {
                    id: d.id, nome: m.nome, tipo_documento: m.tipo_documento || '', descricao: m.descricao || '', ativo: m.ativo !== false,
                    unidade_id: m.unidade_id || null, orgao_id: m.orgao_id || null, formato: m.formato || 'editor', arquivo_nome: m.arquivo_nome || '',
                };
            }).sort((a, b) => a.nome.localeCompare(b.nome)),
            // Lixeira: o admin restaura ritos, tipos e modelos; a gestão, os modelos da sua unidade.
            excluidos: [
                ...(c.ctx.isAdmin ? ritosSnap.docs.filter((d) => d.data().excluido === true).map((d) => lixo('rito', d)) : []),
                ...(c.ctx.isAdmin ? tiposSnap.docs.filter((d) => d.data().excluido === true).map((d) => ({ ...lixo('tipo', d), rito_id: d.data().rito_id || null })) : []),
                ...modelosSnap.docs.filter((d) => d.data().excluido === true && (c.ctx.isAdmin || (d.data().unidade_id ? c.gestorDe.includes(d.data().unidade_id) : administraOrgao(c, d.data().orgao_id))))
                    .map((d) => ({ ...lixo('modelo', d), unidade_id: d.data().unidade_id || null, orgao_id: d.data().orgao_id || null })),
            ].sort((a, b) => String(b.em || '').localeCompare(String(a.em || ''))),
            suspensa_plataforma: peSuspensoPlataforma(c.org),
            motivo_suspensao: c.org.secretariaConfig?.motivo_suspensao || '',
            orgao: String(c.org.name || ''),
            membros,
        };
    }

    if (p.action === 'historico') {
        // Lido pelo servidor: quem configura (configure_secretaria) não lê auditLogs direto, e
        // o `in` por ação traz as 300 mais recentes, não as primeiras em ordem alfabética.
        exigirAdmin(c);
        const lotes = acoesHistorico(p.assunto);
        const assunto = typeof p.assunto === 'string' && Object.values(HISTORICO_CONFIG).includes(p.assunto) ? p.assunto : null;
        const snaps = await Promise.all(lotes.map((l) => db.collection('auditLogs')
            .where('organization_id', '==', orgId).where('action', 'in', l).orderBy('timestamp', 'desc').limit(300).get()));
        const itens = snaps.flatMap((s) => s.docs).map((d) => {
            const e = d.data();
            const details = (e.details && typeof e.details === 'object' ? e.details : {}) as Record<string, unknown>;
            return { id: d.id, action: String(e.action), assunto: assuntoHistorico(String(e.action), details), user_name: String(e.user_name || ''), details, em: quando(e.timestamp) };
        }).filter((e) => !assunto || e.assunto === assunto)
            .sort((a, b) => String(b.em || '').localeCompare(String(a.em || ''))).slice(0, 300);
        return { itens };
    }

    if (p.action === 'obterModelo') {
        exigirAtivo();
        const m = (await db.collection(COL.modelos).doc(String(p.id || '_')).get()).data();
        if (!m || m.organization_id !== orgId) throw new HttpsError('not-found', 'Modelo não encontrado');
        return {
            id: p.id, nome: m.nome, tipo_documento: m.tipo_documento || '', descricao: m.descricao || '', conteudo: conteudoGravado(m),
            ativo: m.ativo !== false, unidade_id: m.unidade_id || null, orgao_id: m.orgao_id || null, formato: m.formato || 'editor', arquivo_nome: m.arquivo_nome || '',
        };
    }

    if (p.action === 'baixarModelo') {
        exigirAtivo();
        const m = (await db.collection(COL.modelos).doc(String(p.id || '_')).get()).data();
        if (!m || m.organization_id !== orgId || !m.storage_path) throw new HttpsError('not-found', 'Modelo sem arquivo original');
        let [buf] = await admin.storage().bucket().file(m.storage_path).download();
        const valores = p.valores && typeof p.valores === 'object' ? p.valores as Record<string, unknown> : null;
        if (valores && m.arquivo_mime === MIME_DOCX) {
            const limpos: Record<string, string> = {};
            // Fixos, campos do tipo e informações das ações; a chave vai até 60 como o nome no Word.
            for (const [k, v] of Object.entries(valores).slice(0, 200)) if (/^[a-z0-9_]{1,60}$/.test(k)) limpos[k] = texto(v, 2000);
            buf = await preencherDocx(buf, limpos);
        }
        return { base64: buf.toString('base64'), mime: m.arquivo_mime, nome: m.arquivo_nome || 'modelo' };
    }

    // Estrutura do órgão (órgãos internos, unidades, equipes): vale para todo o
    // órgão, com ou sem o Processo Eletrônico ligado. Quem gere a estrutura
    // (`manage_structure`) age como o admin só nestes atos (paraEstrutura).
    const cE = paraEstrutura(c);
    if (p.action === 'estrutura') return estadoEstrutura(cE, auth.uid);
    if (p.action === 'pedirLotacao') return pedirLotacao(cE, p, auth.uid, String(auth.token.email || ''));
    if (p.action === 'salvarUnidade') return salvarUnidade(cE, p, auth.uid, audit);
    if (p.action === 'excluirUnidade') return excluirUnidade(cE, p, auth.uid, audit);
    if (p.action === 'salvarOrgao') return salvarOrgao(cE, p, auth.uid, audit);
    if (p.action === 'removerOrgao') return removerOrgao(cE, p, auth.uid, audit);
    if (p.action === 'criarEstrutura') return criarEstrutura(cE, p, auth.uid, audit);
    if (p.action === 'convidarEquipe') return convidarEquipe(cE, p, auth.uid, audit);
    if (p.action === 'revogarConviteEquipe') return revogarConviteEquipe(cE, p, audit);
    if (p.action === 'decidirPedido') return decidirPedido(cE, p, auth.uid, audit);
    // Levar processos em andamento para a versão atual do rito (só o admin; o próprio migrarRito confere).
    if (p.action === 'migrarRito') { exigirAtivo(); return migrarRito(c, p, audit); }
    // Papel timbrado e tipos de documento da unidade: são do Processo Eletrônico.
    if (p.action === 'obterUnidadeDocumento') return obterUnidadeDocumento(c, p);
    if (p.action === 'salvarUnidadeDocumento') return salvarUnidadeDocumento(c, p, auth.uid, audit);

    if (p.action === 'importarModelo') {
        // Só interpreta e devolve a proposta; nada é gravado até salvarModelo.
        const unidadeId = p.unidade_id ? String(p.unidade_id) : null;
        if (unidadeId) exigirGestor(c, unidadeId); else exigirAdminDoOrgao(c, p.orgao_id || null);
        const a = arquivoRecebido(p.arquivo, ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pdf', 'text/html', 'text/plain']);
        try {
            return { ...(await interpretarModelo(a.buf, a.mime)), nome: a.nome.replace(/\.[a-z0-9]{2,5}$/i, ''), original_possivel: MIMES_ORIGINAL.includes(a.mime) };
        } catch (e) {
            const msg = e instanceof Error ? e.message : '';
            throw new HttpsError('invalid-argument', msg && msg.length < 300 ? msg : 'Não foi possível ler o arquivo');
        }
    }

    // Prévia do modelo como sai nos autos (PDF com marca d'água) ou em Word, sem salvar nada.
    if (p.action === 'previaModelo') {
        const m = (p.modelo && typeof p.modelo === 'object' ? p.modelo : {}) as Record<string, unknown>;
        const unidadeId = m.unidade_id ? String(m.unidade_id) : null;
        if (unidadeId) exigirGestor(c, unidadeId); else exigirAdminDoOrgao(c, m.orgao_id || null);
        let conteudo = null;
        try { conteudo = sanitizeDoc(m.conteudo); } catch (e) { erroUsuario(e); }
        const { lerConfigDocumento } = await import('./autos');
        let cfg = await lerConfigDocumento(db, orgId, unidadeId || undefined);
        // Prévia do papel timbrado ainda não salvo (tela do timbrado do órgão ou da unidade).
        const timbrado = (p as { timbrado?: unknown }).timbrado;
        if (timbrado) { try { cfg = { ...cfg, ...sanitizeDocumentoConfig(timbrado) }; } catch (e) { erroUsuario(e); } }
        const nome = texto(m.nome, 60).replace(/[^\p{L}\p{N} _-]+/gu, '') || 'modelo';
        if (p.formato === 'docx') {
            const { docParaDocx } = await import('./docxExportar');
            return { base64: (await docParaDocx(conteudo!, cfg, { titulo: nome })).toString('base64'), nome: `${nome}.docx`, mime: MIME_DOCX };
        }
        const { renderizarDocumento } = await import('./pdfDocumento');
        const r = await renderizarDocumento(conteudo!, cfg, { marcaDagua: 'MODELO' });
        return { base64: r.buffer.toString('base64'), nome: `${nome}.pdf`, mime: 'application/pdf', paginas: r.paginas };
    }

    if (p.action === 'salvarModelo') {
        const m = (p.modelo && typeof p.modelo === 'object' ? p.modelo : {}) as Record<string, unknown>;
        const col = db.collection(COL.modelos);
        const atual = p.id ? (await col.doc(p.id).get()).data() : null;
        if (p.id && (atual?.organization_id !== orgId || atual?.excluido === true)) throw new HttpsError('not-found', 'Modelo não encontrado');
        // Modelo da entidade: admin. De órgão interno: admin ou quem administra o órgão.
        // De unidade: gestão dela. Vale antes e depois de mudar.
        const unidadeId = m.unidade_id ? String(m.unidade_id) : null;
        for (const u of new Set([unidadeId, atual ? (atual.unidade_id || null) : unidadeId])) if (u) exigirGestor(c, u);
        if (!unidadeId) exigirAdminDoOrgao(c, m.orgao_id || null);
        if (atual && !atual.unidade_id) exigirAdminDoOrgao(c, atual.orgao_id || null);
        const nome = texto(m.nome, 120);
        if (!nome) throw new HttpsError('invalid-argument', 'Dê um nome ao modelo');
        // Modelo da entidade pode ser só de um órgão interno (vale para as unidades dele).
        const orgaoModelo = unidadeId ? '' : String(m.orgao_id || '');
        if (orgaoModelo && !(await lerOrgaos(db, orgId)).some((o) => o.id === orgaoModelo)) throw new HttpsError('invalid-argument', 'Órgão do modelo inválido');
        // Formato: 'editor' (conteúdo do editor) ou 'original' (arquivo DOCX/PDF guardado).
        const formato = (p.id ? atual?.formato : m.formato) === 'original' ? 'original' : 'editor';
        const arquivo = formato === 'original' && (m.arquivo || !p.id) ? arquivoRecebido(m.arquivo, MIMES_ORIGINAL) : null;
        let conteudo = null;
        if (formato === 'editor') {
            try { conteudo = sanitizeDoc(m.conteudo); } catch (e) { erroUsuario(e); }
            if (JSON.stringify(conteudo).length > MAX_MODELO_JSON) {
                throw new HttpsError('invalid-argument', 'Modelo grande demais (imagens pesadas); reduza as imagens ou guarde o arquivo original');
            }
        }
        const dados: Record<string, unknown> = {
            nome, tipo_documento: texto(m.tipo_documento, 60), descricao: texto(m.descricao, 500),
            // Em JSON: o banco recusa mapas com mais de 20 níveis (lista dentro de tabela).
            ...(conteudo ? { conteudo_json: JSON.stringify(conteudo) } : {}), unidade_id: unidadeId, ...('orgao_id' in m || unidadeId ? { orgao_id: orgaoModelo || null } : {}),
            ativo: m.ativo !== false, updated_at: agora, updated_by: auth.uid,
        };
        const ref = p.id ? col.doc(p.id) : col.doc();
        if (!p.id && naoExcluidos(await col.where('organization_id', '==', orgId).select('excluido').get()).length >= MAX_MODELOS) {
            throw new HttpsError('resource-exhausted', 'Limite de modelos atingido');
        }
        if (arquivo) {
            const path = caminhoModelo(orgId, ref.id);
            await admin.storage().bucket().file(path).save(arquivo.buf, { contentType: arquivo.mime, resumable: false });
            Object.assign(dados, { storage_path: path, arquivo_nome: arquivo.nome, arquivo_mime: arquivo.mime, tamanho: arquivo.buf.length });
        }
        if (p.id) {
            // Versão anterior fica guardada (só modelos do editor têm conteúdo a versionar).
            if (formato === 'editor' && atual) await guardarVersao(ref, atual, CAMPOS_MODELO);
            await ref.update({ ...dados, ...(conteudo ? { conteudo: FieldValue.delete() } : {}), versao: (Number(atual?.versao) || 1) + 1 });
        } else await ref.set({ ...dados, versao: 1, formato, organization_id: orgId, created_at: agora, created_by: auth.uid });
        p.id = ref.id;
        await audit('SECRETARIA_MODELO_SALVO', { modelo_id: p.id, nome, unidade_id: unidadeId, formato });
        return { success: true, id: p.id };
    }

    // Exclusão suave de modelo: some das listas e das indicações novas. Documentos
    // já redigidos a partir dele não mudam; restaurar o traz de volta, inativo.
    if (p.action === 'excluirModelo' || (p.action === 'restaurar' && p.colecao === 'modelo')) {
        const ref = db.collection(COL.modelos).doc(String(p.id || '_'));
        const atual = (await ref.get()).data();
        const excluir = p.action === 'excluirModelo';
        if (!atual || atual.organization_id !== orgId || (atual.excluido === true) !== !excluir) throw new HttpsError('not-found', 'Modelo não encontrado');
        if (atual.unidade_id && c.unidades.some((u) => u.id === atual.unidade_id && !u.excluida)) exigirGestor(c, String(atual.unidade_id)); else exigirAdminDoOrgao(c, atual.unidade_id ? null : atual.orgao_id || null);
        if (!excluir && naoExcluidos(await db.collection(COL.modelos).where('organization_id', '==', orgId).select('excluido').get()).length >= MAX_MODELOS) {
            throw new HttpsError('resource-exhausted', 'Limite de modelos atingido');
        }
        await ref.update(excluir
            ? { excluido: true, ativo: false, excluido_em: agora, excluido_por: auth.uid, updated_at: agora, updated_by: auth.uid }
            : { excluido: false, ativo: false, excluido_em: FieldValue.delete(), excluido_por: FieldValue.delete(), updated_at: agora, updated_by: auth.uid });
        await audit(excluir ? 'SECRETARIA_MODELO_EXCLUIDO' : 'SECRETARIA_MODELO_RESTAURADO', { modelo_id: ref.id, nome: atual.nome, unidade_id: atual.unidade_id || null });
        return { success: true };
    }

    // Versões anteriores de um rito (admin), de um modelo do editor (gestão) ou de um tipo (admin).
    if (p.action === 'versoes' || p.action === 'restaurarVersao') {
        const col = p.colecao === 'rito' ? COL.ritos : p.colecao === 'modelo' ? COL.modelos : p.colecao === 'tipo' ? COL.tipos : null;
        if (!col) throw new HttpsError('invalid-argument', 'Coleção inválida');
        // Tipo: a versão abre no editor e passa pelas validações de salvarTipo ao salvar.
        if (col === COL.tipos && p.action === 'restaurarVersao') throw new HttpsError('invalid-argument', 'Abra a versão do tipo no editor e salve');
        const ref = db.collection(col).doc(String(p.id || '_'));
        const atual = (await ref.get()).data();
        if (!atual || atual.organization_id !== orgId || atual.excluido === true) throw new HttpsError('not-found', 'Não encontrado');
        if (col !== COL.modelos) exigirAdmin(c); else if (atual.unidade_id) exigirGestor(c, String(atual.unidade_id)); else exigirAdminDoOrgao(c, atual.orgao_id || null);
        if (p.action === 'versoes' && (col === COL.tipos || col === COL.ritos) && p.versao) {
            const v = (await ref.collection('versoes').doc(String(Number(p.versao) || 0).padStart(6, '0')).get()).data();
            if (!v) throw new HttpsError('not-found', 'Versão não encontrada');
            // Rito: só leitura, para a prévia e a comparação com a versão atual.
            if (col === COL.ritos) {
                return { versao: v.versao, rito: { nome: v.nome || '', descricao: v.descricao || '', fases: Array.isArray(v.fases) ? v.fases : [], exigir_tipo: v.exigir_tipo === true } };
            }
            // Completa com os padrões o que a versão não gravou (tipo antigo), para não herdar a versão atual.
            return {
                versao: v.versao,
                tipo: {
                    nome: v.nome || '', sigla: v.sigla || '', descricao: v.descricao || '', rito_id: v.rito_id || '', formulario: formularioDe(v),
                    numeracao: numeracaoTipoDe(v.numeracao), pode_nascer_de: nascerDe(v.pode_nascer_de), sigilo_padrao: v.sigilo_padrao === 'restrito' ? 'restrito' : 'normal',
                    urgente: v.urgente === true, unidade_inicial: v.unidade_inicial || null, orgao_id: v.orgao_id || null, cria_registro: sanitizeCriaRegistro(v.cria_registro),
                },
            };
        }
        if (p.action === 'versoes') {
            const snap = await ref.collection('versoes').orderBy('versao', 'desc').limit(MAX_VERSOES).get();
            return {
                versao_atual: Number(atual.versao) || 1,
                versoes: snap.docs.map((d) => {
                    const v = d.data();
                    const em = v.salvo_em && typeof v.salvo_em.toDate === 'function' ? v.salvo_em.toDate().toISOString() : (v.salvo_em || null);
                    return { versao: v.versao, em, por: v.salvo_por || null, nome: v.nome || '', fases: Array.isArray(v.fases) ? v.fases.length : undefined,
                        campos: Array.isArray(v.formulario?.campos) ? v.formulario.campos.length : undefined };
                }),
            };
        }
        const vSnap = await ref.collection('versoes').doc(String(Number(p.versao) || 0).padStart(6, '0')).get();
        const v = vSnap.data();
        if (!v) throw new HttpsError('not-found', 'Versão não encontrada');
        const campos = col === COL.ritos ? CAMPOS_RITO : CAMPOS_MODELO;
        await guardarVersao(ref, atual, campos);
        const volta: Record<string, unknown> = { versao: (Number(atual.versao) || 1) + 1, updated_at: agora, updated_by: auth.uid };
        for (const k of campos) if (v[k] !== undefined) volta[k] = v[k];
        // Modelo: a versão traz o texto numa das duas formas; a outra sai, para não valer a atual.
        if (col === COL.modelos) for (const k of ['conteudo', 'conteudo_json']) if (v[k] === undefined) volta[k] = FieldValue.delete();
        // Versão de antes da opção: o rito volta sem exigir tipo.
        if (col === COL.ritos) volta.exigir_tipo = v.exigir_tipo === true;
        // Fase que corria em unidade já excluída volta correndo na unidade que estiver com o processo.
        if (col === COL.ritos && Array.isArray(volta.fases)) {
            const vivas = new Set(c.unidades.filter((u) => !u.excluida).map((u) => u.id));
            volta.fases = (volta.fases as Array<{ unidade_id?: string }>).map(({ unidade_id, ...f }) => (unidade_id && vivas.has(unidade_id) ? { ...f, unidade_id } : f));
        }
        await ref.update(volta);
        await audit('SECRETARIA_VERSAO_RESTAURADA', { colecao: p.colecao, id: ref.id, nome: v.nome || atual.nome, de_versao: v.versao, nova_versao: volta.versao });
        return { success: true, versao: volta.versao };
    }

    exigirAdmin(c);

    if (p.action === 'exportarRito') {
        // Pacote para outro órgão: o rito inteiro, as unidades e os modelos que usa e o tipo de processo; nada que identifique este órgão.
        const id = typeof p.rito_id === 'string' ? p.rito_id : '';
        const d = id ? (await db.collection(COL.ritos).doc(id).get()).data() : null;
        if (!d || d.organization_id !== orgId || d.excluido === true) throw new HttpsError('not-found', 'Rito não encontrado');
        let rito: Rito;
        try { rito = sanitizeRito(d); } catch (e) { erroUsuario(e); }
        const ids = [...new Set(rito!.fases.flatMap((f) => [...(f.modelos || []), ...(f.documentos || []).map((x) => x.modelo_id), ...(f.acoes_regras || []).map((r) => r?.documento?.modelo_id)]).filter((x): x is string => !!x))];
        const [modSnaps, tiposSnap] = await Promise.all([
            ids.length ? db.getAll(...ids.map((m) => db.collection(COL.modelos).doc(m))) : Promise.resolve([]),
            db.collection(COL.tipos).where('organization_id', '==', orgId).where('rito_id', '==', id).get(),
        ]);
        const modelos = modSnaps.filter((s) => s.exists && s.data()!.organization_id === orgId && s.data()!.excluido !== true)
            .map((s) => ({ id: s.id, ...(s.data() as { nome: string }), conteudo: conteudoGravado(s.data()!) }));
        const t = tiposSnap.docs.map((x) => x.data()).filter((x) => x.excluido !== true).sort((a, b) => Number(b.ativo !== false) - Number(a.ativo !== false))[0];
        const tipo = t ? { nome: String(t.nome || ''), sigla: String(t.sigla || ''), descricao: String(t.descricao || ''), formulario: formularioDe(t), sigilo_padrao: t.sigilo_padrao } : null;
        const paginas: Record<string, string> = {};
        for (const pg of paginasCitadas(rito!, tipo?.formulario)) {
            const e = (await db.collection('entityTypes').doc(pg).get()).data();
            if (e && e.organization_id === orgId) paginas[pg] = String(e.label_singular || '');
        }
        const unidades = c.unidades.filter((u) => !u.excluida).map((u) => ({ id: u.id, nome: String(u.nome || ''), sigla: String(u.sigla || ''), tipo: String(u.tipo || '') }));
        const pacote = pacoteDoRito(rito!, { unidades, modelos, tipo, paginas });
        await audit('SECRETARIA_RITO_EXPORTADO', { rito_id: id, nome: rito!.nome, modelos: pacote.modelos.length, unidades: pacote.unidades.length, tipo: !!tipo });
        return { pacote };
    }

    if (p.action === 'salvarDocumentoConfig') {
        let documento;
        try { documento = sanitizeDocumentoConfig(p.documento); } catch (e) { erroUsuario(e); }
        await db.collection(COL.config).doc(orgId).set({ organization_id: orgId, documento, updated_at: agora, updated_by: auth.uid }, { merge: true });
        await audit('SECRETARIA_DOCUMENTO_CONFIG', { linhas: documento!.cabecalho_linhas.length, brasao: !!documento!.brasao });
        return { success: true };
    }

    if (p.action === 'salvarCalendario') {
        const calendario = sanitizeCalendario(p.calendario);
        const alerta = p.alerta_prazos === true;
        await db.collection(COL.config).doc(orgId).set({ organization_id: orgId, calendario, alerta_prazos: alerta, updated_at: agora, updated_by: auth.uid }, { merge: true });
        await audit('SECRETARIA_CALENDARIO', {
            feriados: calendario.feriados.length, recessos: calendario.recessos.length, recesso_forense: calendario.recesso_forense, alerta_prazos: alerta,
        });
        return { success: true, calendario };
    }

    if (p.action === 'ativar') {
        const ligar = p.enabled === true;
        // Os casos do Fluxo Recursal são processos eletrônicos: o motor fica ligado enquanto ele estiver.
        if (!ligar && configDe(c.org).ativo) {
            throw new HttpsError('failed-precondition', 'O Fluxo Recursal usa o Processo Eletrônico. Desligue antes o Fluxo Recursal, ou só esconda a página do Processo Eletrônico em Páginas e módulos.');
        }
        await db.collection('organizations').doc(orgId).update({
            'secretariaConfig.enabled': ligar,
            'secretariaConfig.updated_at': agora,
            'secretariaConfig.updated_by': auth.uid,
            // Ligar o Processo Eletrônico mostra a página dele. Só o motor (so_motor: o Fluxo Recursal
            // ligado num órgão sem PE) deixa a página escondida: os casos andam só pelo painel.
            ...(ligar ? { 'moduleConfig.processo_eletronico.enabled': p.so_motor !== true } : {}),
        });
        // Primeira ativação: deixa o órgão pronto para autuar, com uma
        // secretaria (o admin lotado e gestor) e um rito comum. Nada é criado
        // se já existir unidade ou rito.
        if (ligar && c.unidades.length === 0) {
            await db.collection(COL.unidades).add({
                organization_id: orgId, nome: 'Secretaria', sigla: 'SEC', tipo: 'secretaria', descricao: '',
                lotacoes: [{ uid: auth.uid, atribuicao: 'Administração do Processo Eletrônico', gestor: true }],
                membros_uids: [auth.uid], pedidos: [], ativa: true, created_at: agora, created_by: auth.uid,
            });
        }
        const temRito = !(await db.collection(COL.ritos).where('organization_id', '==', orgId).limit(1).get()).empty;
        if (ligar && !temRito) {
            await db.collection(COL.ritos).add({
                organization_id: orgId, ...RITO_PADRAO, versao: 1, ativo: true, created_at: agora, created_by: auth.uid,
            });
        }
        await audit(ligar ? 'SECRETARIA_ATIVADA' : 'SECRETARIA_DESATIVADA', {});
        return { success: true, enabled: ligar };
    }

    if (p.action === 'salvarPreferencias') {
        const interrompe = p.peticao_interrompe === true;
        await db.collection('organizations').doc(orgId).update({
            'secretariaConfig.peticao_interrompe': interrompe,
            'secretariaConfig.updated_at': agora,
            'secretariaConfig.updated_by': auth.uid,
        });
        const dias = cienciaDias(p.ciencia_dias);
        await db.collection(COL.config).doc(orgId).set({ organization_id: orgId, ciencia_dias: dias, updated_at: agora, updated_by: auth.uid }, { merge: true });
        await audit('SECRETARIA_PREFERENCIAS', { peticao_interrompe: interrompe, ciencia_dias: dias });
        return { success: true };
    }

    if (p.action === 'salvarFluxoRecursal') {
        // Módulo Fluxo Recursal (docs/FLUXO_RECURSAL.md): só o admin. O rito mora no PE,
        // por isso ligar exige o PE ativo e tipos de processo do próprio órgão.
        exigirAdmin(c);
        let cfg: FluxoConfig;
        try { cfg = sanitizeFluxo(p.config); } catch (e) { erroUsuario(e); }
        if (cfg!.ativo) exigirAtivo();
        const tipos = cfg!.tipos.length ? await db.getAll(...cfg!.tipos.map((id) => db.collection(COL.tipos).doc(id))) : [];
        const invalido = tipos.find((t) => !t.exists || t.data()?.organization_id !== orgId || t.data()?.excluido === true);
        if (invalido) throw new HttpsError('invalid-argument', 'Tipo de processo não encontrado neste órgão');
        // Cartão e etiquetas só com campos que os tipos do módulo têm; o prazo, só campo de data.
        const campos = new Map(tipos.flatMap((t) => formularioDe(t.data()).campos.map((x) => [x.id, x.tipo] as [string, string])));
        cfg!.cartao.campos = cfg!.cartao.campos.filter((id) => campos.has(id));
        if (cfg!.cartao.prazo && campos.get(cfg!.cartao.prazo) !== 'data') cfg!.cartao.prazo = '';
        cfg!.etiquetas = cfg!.etiquetas.filter((e) => campos.has(e.campo));
        // Tramitar também no Processo Eletrônico pede a página dele visível: liga junto, sem passo a mais.
        const mostrarPE = cfg!.ativo && cfg!.modo === 'processo_eletronico' && (c.org as { moduleConfig?: { processo_eletronico?: { enabled?: unknown } } })?.moduleConfig?.processo_eletronico?.enabled === false;
        await db.collection('organizations').doc(orgId).update({
            fluxoRecursal: { ...cfg!, updated_at: agora, updated_by: auth.uid },
            ...(mostrarPE ? { 'moduleConfig.processo_eletronico.enabled': true } : {}),
        });
        await audit('FLUXO_RECURSAL_CONFIG', { ativo: cfg!.ativo, modo: cfg!.modo, tipos: cfg!.tipos, colunas: cfg!.colunas.length, documentos: cfg!.documentos });
        return { success: true, config: cfg!, pagina_pe_ligada: mostrarPE };
    }

    if (p.action === 'salvarIntegracoes') {
        // Cada módulo do órgão pode entrar nos processos (campo e ação "registro"). Só o admin.
        exigirAdmin(c);
        const pedido = (p.integracoes && typeof p.integracoes === 'object' ? p.integracoes : {}) as Record<string, unknown>;
        const ativos = modulosAtivos(c.org, await lerFlags(db));
        // Módulo inativo agora não liga, mas guarda o que o admin tinha escolhido (volta a valer quando o módulo voltar).
        const gravadas = integracoesGravadas(c.org);
        const integracoes = Object.fromEntries(MODULOS.map((m) => [m, pedido[m] === true && (ativos[m] || gravadas[m])]));
        await db.collection('organizations').doc(orgId).update({
            'secretariaConfig.integracoes': integracoes, 'secretariaConfig.updated_at': agora, 'secretariaConfig.updated_by': auth.uid,
        });
        await audit('SECRETARIA_INTEGRACOES', integracoes);
        return { success: true, integracoes };
    }

    if (p.action === 'salvarNumeracao') {
        // Numeração do órgão: vale para quem autua sem tipo e para os tipos que não têm a sua.
        let numeracao;
        try { numeracao = sanitizeNumeracao(p.numeracao); } catch (e) { erroUsuario(e); }
        await db.collection(COL.config).doc(orgId).set({ organization_id: orgId, numeracao, updated_at: agora, updated_by: auth.uid }, { merge: true });
        await audit('SECRETARIA_NUMERACAO', { partes: numeracao!.partes.map((x) => x.t).join(',') });
        return { success: true };
    }

    if (p.action === 'salvarCodigos') {
        // Códigos numéricos que entram no número do processo no lugar das siglas:
        // um por tipo, por unidade e por órgão interno, sem repetição em cada
        // seção (itens excluídos não contam). Processos já autuados mantêm o número.
        const pedido = (p.codigos && typeof p.codigos === 'object' ? p.codigos : {}) as Record<string, unknown>;
        const secao = (k: string) => (pedido[k] && typeof pedido[k] === 'object' ? pedido[k] : {}) as Record<string, unknown>;
        const ler = (v: unknown) => {
            if (v === null || v === undefined || v === '') return null;
            const cod = codigoDe(v);
            if (cod === null) throw new HttpsError('invalid-argument', 'Código numérico: só números, até 6 dígitos');
            return cod;
        };
        type Item = { id: string; nome: string; antes: number | null; codigo: number | null };
        const final = (lista: Array<{ id: string; nome?: unknown; codigo?: unknown }>, pedidos: Record<string, unknown>): Item[] => lista.map((x) => ({
            id: x.id, nome: String(x.nome || ''), antes: codigoDe(x.codigo), codigo: x.id in pedidos ? ler(pedidos[x.id]) : codigoDe(x.codigo),
        }));
        const cfgRef = db.collection(COL.config).doc(orgId);
        const mudados = await db.runTransaction(async (tx) => {
            const [tiposSnap, unidadesSnap, cfg] = await Promise.all([
                tx.get(db.collection(COL.tipos).where('organization_id', '==', orgId)),
                tx.get(db.collection(COL.unidades).where('organization_id', '==', orgId)),
                tx.get(cfgRef),
            ]);
            const tiposDocs = tiposSnap.docs.filter((d) => d.data().excluido !== true);
            const unidadesDocs = unidadesSnap.docs.filter((d) => d.data().excluida !== true);
            const orgaos = orgaosDe(cfg.data()?.orgaos);
            const tipos = final(tiposDocs.map((d) => ({ id: d.id, ...d.data() })), secao('tipos'));
            const unidades = final(unidadesDocs.map((d) => ({ id: d.id, ...d.data() })), secao('unidades'));
            const orgs = final(orgaos, secao('orgaos'));
            for (const [nome, lista] of [['tipos de processo', tipos], ['unidades', unidades], ['órgãos internos', orgs]] as const) {
                const rep = codigosRepetidos(lista)[0];
                if (rep) throw new HttpsError('invalid-argument', `O código ${rep[0]} se repete em ${nome}: ${rep[1].join(' e ')}. Cada um precisa de um código próprio.`);
            }
            const marca = { updated_at: agora, updated_by: auth.uid };
            tiposDocs.forEach((d, i) => { if (tipos[i].codigo !== tipos[i].antes) tx.update(d.ref, { codigo: tipos[i].codigo, ...marca }); });
            unidadesDocs.forEach((d, i) => { if (unidades[i].codigo !== unidades[i].antes) tx.update(d.ref, { codigo: unidades[i].codigo, ...marca }); });
            if (orgs.some((o) => o.codigo !== o.antes)) tx.set(cfgRef, { orgaos: orgaos.map((o, i) => ({ ...o, codigo: orgs[i].codigo })), ...marca }, { merge: true });
            const mud = (l: Item[]) => l.filter((x) => x.codigo !== x.antes).map((x) => `${x.nome}: ${x.antes ?? '—'} → ${x.codigo ?? '—'}`);
            return { tipos: mud(tipos), unidades: mud(unidades), orgaos: mud(orgs) };
        });
        await audit('SECRETARIA_CODIGOS', mudados);
        return { success: true };
    }

    if (p.action === 'salvarTextosComunicacao') {
        let textos;
        try { textos = sanitizeTextosProntos(p.textos); } catch (e) { erroUsuario(e); }
        await db.collection(COL.config).doc(orgId).set({ organization_id: orgId, textos_comunicacao: textos, updated_at: agora, updated_by: auth.uid }, { merge: true });
        await audit('SECRETARIA_TEXTOS_COMUNICACAO', { textos: textos!.length });
        return { success: true };
    }

    if (p.action === 'salvarListas') {
        // Listas do órgão: espécies de comunicação e de audiência e origens a mais. O que já foi feito guarda o nome.
        let listas;
        try { listas = sanitizeListas(p.listas, SISTEMA_LISTAS); } catch (e) { erroUsuario(e); }
        await db.collection(COL.config).doc(orgId).set({ organization_id: orgId, listas, updated_at: agora, updated_by: auth.uid }, { merge: true });
        const importado = texto(p.arquivo_nome, 160);
        await audit('SECRETARIA_LISTAS', {
            comunicacao: listas!.comunicacao?.length || 0, audiencia: listas!.audiencia?.length || 0, origem: listas!.origem?.length || 0, peticao: listas!.peticao?.length || 0,
            ...(importado ? { importado_de: importado, itens_importados: Math.max(0, Math.min(MAX_ITENS_PROPOSTA, Number(p.itens_importados) || 0)) } : {}),
        });
        return { success: true };
    }

    if (p.action === 'lerListas') {
        // Só lê e devolve a proposta; a tela mostra, o admin confere e salvarListas grava.
        const a = arquivoRecebido(p.arquivo, MIMES_LISTAS);
        try {
            return await propostaDoArquivo(a.buf, a.mime, a.nome);
        } catch (e) {
            const msg = e instanceof Error && /^(O PDF|O arquivo|Arquivo)/.test(e.message) && e.message.length < 300 ? e.message : 'Não foi possível ler o arquivo';
            console.warn('lerListas', a.mime, e instanceof Error ? e.message : e);
            throw new HttpsError('invalid-argument', msg);
        }
    }

    if (p.action === 'extrairTextoRito') {
        const a = arquivoRecebido(p.arquivo, [MIME_DOCX, 'application/pdf', 'text/plain', MIME_BIZAGI]);
        if (a.mime === MIME_BIZAGI && a.buf.subarray(0, 2).toString('latin1') !== 'PK') {
            throw new HttpsError('invalid-argument', 'O arquivo não é um pacote do Bizagi (.bpm). Exporte o diagrama em BPMN ou XPDL e envie esse arquivo.');
        }
        try {
            return await textoParaRito(a.buf, a.mime);
        } catch (e) {
            // Mensagens nossas (PDF digitalizado, pacote sem diagrama) vão para a tela; o resto fica genérico.
            const msg = e instanceof Error && /^(O PDF|O arquivo|Não achei|O pacote)/.test(e.message) ? e.message : 'Não foi possível ler o arquivo';
            console.warn('extrairTextoRito', a.mime, e instanceof Error ? e.message : e);
            throw new HttpsError('invalid-argument', msg);
        }
    }

    if (p.action === 'aplicarPropostaRito') {
        // Implanta de uma vez (lote atômico): unidades e modelos novos, o rito
        // com as fases ligadas a eles e, se pedido, o tipo de processo.
        const pr = (p.proposta && typeof p.proposta === 'object' ? p.proposta : {}) as Record<string, unknown>;
        const unidadesIn = (Array.isArray(pr.unidades) ? pr.unidades : []) as Array<Record<string, unknown>>;
        const modelosIn = (Array.isArray(pr.modelos) ? pr.modelos : []) as Array<Record<string, unknown>>;
        if (unidadesIn.length > MAX_UNIDADES_PROPOSTA) throw new HttpsError('invalid-argument', `No máximo ${MAX_UNIDADES_PROPOSTA} unidades novas por rito`);
        if (modelosIn.length > MAX_MODELOS_PROPOSTA) throw new HttpsError('invalid-argument', `No máximo ${MAX_MODELOS_PROPOSTA} modelos novos por rito`);
        // Com rito_id, a mesma tela edita um rito existente (nova versão); sem, cria.
        const editarId = typeof pr.rito_id === 'string' && pr.rito_id ? pr.rito_id : null;
        const [ritosSnap, modelosSnap, ritoAtualSnap] = await Promise.all([
            editarId ? null : db.collection(COL.ritos).where('organization_id', '==', orgId).select('excluido').get(),
            db.collection(COL.modelos).where('organization_id', '==', orgId).select('excluido').get(),
            editarId ? db.collection(COL.ritos).doc(editarId).get() : null,
        ]);
        const ritoAtual = ritoAtualSnap?.data();
        if (editarId && (!ritoAtual || ritoAtual.organization_id !== orgId || ritoAtual.excluido === true)) throw new HttpsError('not-found', 'Rito não encontrado');
        if (ritosSnap && ritosSnap.docs.filter((d) => d.data().excluido !== true).length >= MAX_RITOS) throw new HttpsError('resource-exhausted', 'Limite de ritos atingido');
        if (naoExcluidos(modelosSnap).length + modelosIn.length > MAX_MODELOS) throw new HttpsError('resource-exhausted', 'Limite de modelos atingido');
        const refUn = new Map<string, string>();
        const novasUnidades = unidadesIn.map((u) => {
            const nome = texto(u.nome, 120);
            if (!nome) throw new HttpsError('invalid-argument', 'Unidade nova sem nome');
            const ref = db.collection(COL.unidades).doc();
            refUn.set(String(u.ref), ref.id);
            return { ref, nome, sigla: texto(u.sigla, 12), tipo: tipoUnidade(u.tipo) };
        });
        const unidadesValidas = new Set([...c.unidades.filter((u) => !u.excluida).map((u) => u.id), ...refUn.values()]);
        const unidadeDe = (r: unknown) => {
            const s = String(r || '');
            const id = refUn.get(s) || s;
            return unidadesValidas.has(id) ? id : null;
        };
        const refMod = new Map<string, string>();
        let tamanhoPacote = 0;
        const novosModelos = modelosIn.map((m) => {
            const nome = texto(m.nome, 120);
            if (!nome) throw new HttpsError('invalid-argument', 'Modelo novo sem nome');
            const ref = db.collection(COL.modelos).doc();
            refMod.set(String(m.ref), ref.id);
            // Modelo vindo de pacote de outro órgão traz o texto: saneado como em salvarModelo.
            let conteudo = null;
            if (m.conteudo) {
                try { conteudo = sanitizeDoc(m.conteudo); } catch (e) { erroUsuario(e); }
                tamanhoPacote += JSON.stringify(conteudo).length;
                if (JSON.stringify(conteudo).length > MAX_MODELO_JSON) throw new HttpsError('invalid-argument', `O modelo "${nome}" é grande demais para o editor`);
                if (tamanhoPacote > MAX_TEXTO_MODELOS_PROPOSTA) throw new HttpsError('invalid-argument', 'Os modelos do pacote passam do tamanho que cabe numa implantação: implante e importe os modelos maiores à parte');
            }
            return { ref, nome, unidade_id: unidadeDe(m.unidade_ref), tipo_documento: texto(m.tipo_documento, 60), descricao: texto(m.descricao, 500), conteudo };
        });
        const modelosValidos = new Set([...naoExcluidos(modelosSnap).map((d) => d.id), ...refMod.values()]);
        const comModeloNovo = (e: unknown) => {
            const o = e && typeof e === 'object' ? e as Record<string, unknown> : null;
            return o && typeof o.modelo_id === 'string' && refMod.has(o.modelo_id) ? { ...o, modelo_id: refMod.get(o.modelo_id) } : e;
        };
        const ritoIn = (pr.rito && typeof pr.rito === 'object' ? pr.rito : {}) as Record<string, unknown>;
        const fasesIn = (Array.isArray(ritoIn.fases) ? ritoIn.fases : []) as Array<Record<string, unknown>>;
        let rito: Rito;
        try {
            rito = sanitizeRito({
                ...ritoIn,
                fases: fasesIn.map((f) => ({
                    ...f,
                    unidade_id: unidadeDe(f.unidade_ref ?? f.unidade_id) || undefined,
                    modelos: (Array.isArray(f.modelos_ref) ? f.modelos_ref : []).map((r) => refMod.get(String(r)) || String(r)),
                    // "Modelo indicado" de documento exigido também pode ser um modelo novo ("+N").
                    ...(Array.isArray(f.documentos) ? { documentos: f.documentos.map(comModeloNovo) } : {}),
                    ...(Array.isArray(f.acoes_regras) ? { acoes_regras: f.acoes_regras.map((r) => (r && typeof r === 'object' && (r as Record<string, unknown>).documento ? { ...r, documento: comModeloNovo((r as Record<string, unknown>).documento) } : r)) } : {}),
                })),
            });
        } catch (e) { erroUsuario(e); }
        rito = filtrarRefsRito(rito!, unidadesValidas, modelosValidos);
        await exigirIntegracoes(c, modulosDoRito(rito), modulosDoRito(ritoAtual));
        await exigirPaginas(c, rito);
        const batch = db.batch();
        const origem = `Criada ao implantar o rito "${rito.nome}".`;
        for (const u of novasUnidades) {
            batch.set(u.ref, {
                organization_id: orgId, nome: u.nome, sigla: u.sigla, tipo: u.tipo, descricao: origem,
                lotacoes: [], membros_uids: [], pedidos: [], ativa: true, created_at: agora, created_by: auth.uid,
            });
        }
        for (const m of novosModelos) {
            batch.set(m.ref, {
                organization_id: orgId, nome: m.nome, tipo_documento: m.tipo_documento,
                descricao: m.conteudo ? (m.descricao || `Modelo do rito "${rito.nome}", vindo de outro órgão.`) : `Modelo do rito "${rito.nome}". Complete o texto.`,
                conteudo_json: JSON.stringify(m.conteudo || sanitizeDoc(esqueletoModelo(m.nome))), unidade_id: m.unidade_id, formato: 'editor', ativo: true,
                created_at: agora, created_by: auth.uid, updated_at: agora, updated_by: auth.uid,
            });
        }
        const ritoRef = editarId ? db.collection(COL.ritos).doc(editarId) : db.collection(COL.ritos).doc();
        let versao = 1;
        if (editarId) {
            // Processos guardam a cópia das fases com que foram autuados; a versão anterior fica guardada.
            await guardarVersao(ritoRef, ritoAtual!, CAMPOS_RITO);
            versao = (Number(ritoAtual!.versao) || 1) + 1;
            batch.update(ritoRef, { ...rito, ativo: pr.ativo !== false, versao, updated_at: agora, updated_by: auth.uid });
        } else {
            batch.set(ritoRef, { ...rito, organization_id: orgId, versao, ativo: true, created_at: agora, created_by: auth.uid, origem: 'importacao' });
        }
        const tp = pr.tipo_processo && typeof pr.tipo_processo === 'object' ? pr.tipo_processo as Record<string, unknown> : null;
        let tipoId: string | null = null;
        if (tp && texto(tp.nome)) {
            if (naoExcluidos(await db.collection(COL.tipos).where('organization_id', '==', orgId).select('excluido').get()).length >= MAX_TIPOS) {
                throw new HttpsError('resource-exhausted', 'Limite de tipos atingido. Implante sem criar o tipo, ou exclua um tipo antes.');
            }
            // Modelo da biblioteca: o tipo nasce com os polos e os nomes que o processo usa.
            let formulario;
            if (tp.formulario) { try { formulario = sanitizeFormulario(tp.formulario); } catch (e) { erroUsuario(e); } }
            // Painel gerado do rito na revisão: o tipo já nasce criando o registro na autuação (só página própria do órgão).
            const criaRegistro = sanitizeCriaRegistro(tp.cria_registro);
            if (criaRegistro) {
                if (criaRegistro.modulo) throw new HttpsError('invalid-argument', 'Ao implantar, o tipo só pode criar registro em página própria. Ajuste no tipo de processo depois.');
                const pg = (await db.collection('entityTypes').doc(criaRegistro.pagina).get()).data();
                const erros = errosCriaRegistro(criaRegistro, pg && pg.organization_id === orgId ? (pg as PaginaDef) : null, formulario || { campos: [] });
                if (erros.length) throw new HttpsError('invalid-argument', erros[0]);
            }
            const ref = db.collection(COL.tipos).doc();
            tipoId = ref.id;
            batch.set(ref, {
                ...(formulario ? { formulario } : {}), ...(criaRegistro ? { cria_registro: criaRegistro } : {}),
                nome: texto(tp.nome), sigla: texto(tp.sigla, 12), descricao: texto(tp.descricao, MAX_TEXTO_LONGO), rito_id: ritoRef.id,
                sigilo_padrao: tp.sigilo_padrao === 'restrito' ? 'restrito' : 'normal', unidade_inicial: rito.fases[0]?.unidade_id || null,
                ativo: true, organization_id: orgId, created_at: agora, created_by: auth.uid, updated_at: agora, updated_by: auth.uid,
            });
        }
        await batch.commit();
        await audit(editarId ? 'SECRETARIA_RITO_SALVO' : 'SECRETARIA_RITO_IMPLANTADO', {
            rito_id: ritoRef.id, nome: rito.nome, fases: rito.fases.length, unidades_novas: novasUnidades.length, modelos_novos: novosModelos.length, tipo_id: tipoId, versao,
        });
        return { success: true, rito_id: ritoRef.id, versao, tipo_id: tipoId, unidades: novasUnidades.map((u) => u.ref.id), modelos: novosModelos.map((m) => m.ref.id) };
    }

    if (p.action === 'salvarRito') {
        let rito;
        try { rito = sanitizeRito(p.rito); } catch (e) { erroUsuario(e); }
        const modelosOrg = await db.collection(COL.modelos).where('organization_id', '==', orgId).select('excluido').get();
        rito = filtrarRefsRito(rito!, new Set(c.unidades.filter((u) => !u.excluida).map((u) => u.id)), new Set(naoExcluidos(modelosOrg).map((d) => d.id)));
        await exigirPaginas(c, rito);
        const col = db.collection(COL.ritos);
        if (p.id) {
            const ref = col.doc(p.id);
            const snap = await ref.get();
            if (!snap.exists || snap.data()?.organization_id !== orgId || snap.data()?.excluido === true) throw new HttpsError('not-found', 'Rito não encontrado');
            await exigirIntegracoes(c, modulosDoRito(rito), modulosDoRito(snap.data()));
            // Processos guardam a cópia das fases com que foram autuados; mudar
            // o rito só vale para os próximos. A versão anterior fica guardada.
            await guardarVersao(ref, snap.data()!, CAMPOS_RITO);
            await ref.update({ ...rito, ativo: p.ativo !== false, versao: (Number(snap.data()?.versao) || 1) + 1, updated_at: agora, updated_by: auth.uid });
        } else {
            const qtd = (await col.where('organization_id', '==', orgId).select('excluido').get()).docs.filter((d) => d.data().excluido !== true).length;
            if (qtd >= MAX_RITOS) throw new HttpsError('resource-exhausted', 'Limite de ritos atingido');
            await exigirIntegracoes(c, modulosDoRito(rito), new Set());
            const ref = await col.add({ ...rito, organization_id: orgId, versao: 1, ativo: true, created_at: agora, created_by: auth.uid });
            p.id = ref.id;
        }
        await audit('SECRETARIA_RITO_SALVO', { rito_id: p.id, nome: rito!.nome });
        return { success: true, id: p.id };
    }

    if (p.action === 'excluirRito') {
        // Exclusão suave: o rito some das listas e não autua mais. Processos já
        // autuados seguem com a cópia das fases; o histórico fica guardado.
        const ref = db.collection(COL.ritos).doc(String(p.id || '_'));
        const atual = (await ref.get()).data();
        if (!atual || atual.organization_id !== orgId || atual.excluido === true) throw new HttpsError('not-found', 'Rito não encontrado');
        // Tipo excluído não prende o rito (os processos dele já têm a cópia das fases).
        const tipos = naoExcluidos(await db.collection(COL.tipos).where('organization_id', '==', orgId).where('rito_id', '==', ref.id).select('nome', 'excluido').get());
        if (tipos.length) {
            throw new HttpsError('failed-precondition', `O rito é usado por ${tipos.length === 1 ? 'um tipo de processo' : `${tipos.length} tipos de processo`} (${tipos.map((d) => d.data().nome).join(', ')}). Troque o rito desses tipos (inclusive os inativos) ou exclua-os antes.`);
        }
        await ref.update({ excluido: true, ativo: false, excluido_em: agora, excluido_por: auth.uid, updated_at: agora, updated_by: auth.uid });
        await audit('SECRETARIA_RITO_EXCLUIDO', { rito_id: ref.id, nome: atual.nome });
        return { success: true };
    }

    if (p.action === 'salvarTipo') {
        const t = (p.tipo && typeof p.tipo === 'object' ? p.tipo : {}) as Record<string, unknown>;
        const nome = texto(t.nome);
        if (!nome) throw new HttpsError('invalid-argument', 'Dê um nome ao tipo de processo');
        const rito = (await db.collection(COL.ritos).doc(String(t.rito_id || '_')).get()).data();
        if (!rito || rito.organization_id !== orgId || rito.excluido === true) throw new HttpsError('invalid-argument', 'Escolha o rito do tipo de processo');
        const pedida = String(t.unidade_inicial || '');
        // Unidade excluída (tipo antigo ou versão restaurada) não volta: fica "a de quem autua", que é o que o editor mostra.
        const unidadeInicial = c.unidades.some((u) => u.id === pedida && u.excluida) ? '' : pedida;
        if (unidadeInicial && !c.unidades.some((u) => u.id === unidadeInicial)) throw new HttpsError('invalid-argument', 'Unidade inicial inválida');
        // Tipo próprio de um órgão interno: só as unidades dele autuam.
        const orgaoId = String(t.orgao_id || '');
        if (orgaoId && !(await lerOrgaos(db, orgId)).some((o) => o.id === orgaoId)) throw new HttpsError('invalid-argument', 'Órgão do tipo de processo inválido');
        // Campos do "Novo processo" deste tipo: os padrões e os próprios do órgão.
        let formulario;
        let numeracao;
        try { formulario = sanitizeFormulario(t.formulario); numeracao = sanitizeNumeracaoTipo(t.numeracao); } catch (e) { erroUsuario(e); }
        // "Exigido para sair das fases": só fases do rito escolhido.
        const faseIds = new Set(((rito.fases || []) as Array<{ id: string }>).map((f) => f.id));
        formulario!.campos = formulario!.campos.map(({ exigir_em: ex, ...x }) => {
            const l = (ex || []).filter((f) => faseIds.has(f));
            // Todas as fases marcadas sumiram do rito: o campo ficaria sem exigência nenhuma sem ninguém ver.
            if (ex?.length && !l.length) {
                throw new HttpsError('invalid-argument', `"${x.rotulo}": as fases marcadas em "Exigir para sair das fases" não existem no rito deste tipo. Marque outras ou volte a torná-lo obrigatório.`);
            }
            return l.length ? { ...x, exigir_em: l } : x;
        });
        // "Criar registro na autuação": página do órgão, campos que existem e fonte para o que a página exige.
        const criaRegistro = sanitizeCriaRegistro(t.cria_registro);
        if (criaRegistro) {
            // Consulta ou expediente: os campos são os do módulo (o número e quem pediu são obrigatórios).
            const pg = criaRegistro.modulo ? defDaCriacao(criaRegistro.modulo) : (await db.collection('entityTypes').doc(criaRegistro.pagina).get()).data();
            const erros = errosCriaRegistro(criaRegistro, pg && (criaRegistro.modulo || (pg as admin.firestore.DocumentData).organization_id === orgId) ? (pg as PaginaDef) : null, formulario!);
            if (erros.length) throw new HttpsError('invalid-argument', erros[0]);
        }
        const dados = {
            nome, sigla: texto(t.sigla, 12), descricao: texto(t.descricao, MAX_TEXTO_LONGO), rito_id: String(t.rito_id), formulario, numeracao, pode_nascer_de: nascerDe(t.pode_nascer_de),
            sigilo_padrao: t.sigilo_padrao === 'restrito' ? 'restrito' : 'normal', urgente: t.urgente === true, unidade_inicial: unidadeInicial || null, ...('orgao_id' in t ? { orgao_id: orgaoId || null } : {}),
            cria_registro: criaRegistro, ativo: t.ativo !== false, updated_at: agora, updated_by: auth.uid,
        };
        const col = db.collection(COL.tipos);
        if (p.id) {
            const ref = col.doc(p.id);
            const atual = (await ref.get()).data();
            if (atual?.organization_id !== orgId || atual?.excluido === true) throw new HttpsError('not-found', 'Tipo não encontrado');
            await exigirIntegracoes(c, modulosDoTipo(dados), modulosDoTipo(atual));
            await guardarVersao(ref, atual, CAMPOS_TIPO);
            await ref.update({ ...dados, versao: (Number(atual.versao) || 1) + 1 });
        } else {
            if (naoExcluidos(await col.where('organization_id', '==', orgId).select('excluido').get()).length >= MAX_TIPOS) throw new HttpsError('resource-exhausted', 'Limite de tipos atingido');
            await exigirIntegracoes(c, modulosDoTipo(dados), new Set());
            p.id = (await col.add({ ...dados, versao: 1, organization_id: orgId, created_at: agora, created_by: auth.uid })).id;
        }
        await audit('SECRETARIA_TIPO_SALVO', { tipo_id: p.id, nome, campos: formulario!.campos.length });
        return { success: true, id: p.id };
    }

    if (p.action === 'excluirTipo') {
        // Exclusão suave: o tipo some das listas e não autua mais. Processos já
        // autuados com ele seguem iguais (guardam as fases e os campos).
        const ref = db.collection(COL.tipos).doc(String(p.id || '_'));
        const atual = (await ref.get()).data();
        if (!atual || atual.organization_id !== orgId || atual.excluido === true) throw new HttpsError('not-found', 'Tipo não encontrado');
        await ref.update({ excluido: true, ativo: false, excluido_em: agora, excluido_por: auth.uid, updated_at: agora, updated_by: auth.uid });
        await audit('SECRETARIA_TIPO_EXCLUIDO', { tipo_id: ref.id, nome: atual.nome });
        return { success: true };
    }

    if (p.action === 'restaurar') {
        // Volta inativo: o admin confere e reativa de propósito.
        const col = p.colecao === 'rito' ? COL.ritos : p.colecao === 'tipo' ? COL.tipos : null;
        if (!col) throw new HttpsError('invalid-argument', 'Coleção inválida');
        const ref = db.collection(col).doc(String(p.id || '_'));
        const atual = (await ref.get()).data();
        if (!atual || atual.organization_id !== orgId || atual.excluido !== true) throw new HttpsError('not-found', 'Não encontrado');
        if (naoExcluidos(await db.collection(col).where('organization_id', '==', orgId).select('excluido').get()).length >= (col === COL.ritos ? MAX_RITOS : MAX_TIPOS)) {
            throw new HttpsError('resource-exhausted', col === COL.ritos ? 'Limite de ritos atingido' : 'Limite de tipos atingido');
        }
        const volta: Record<string, unknown> = { excluido: false, ativo: false, excluido_em: FieldValue.delete(), excluido_por: FieldValue.delete(), updated_at: agora, updated_by: auth.uid };
        if (col === COL.tipos) {
            // Tipo cujo rito foi excluído volta com outro rito, escolhido por quem restaura.
            const ritoId = String(p.rito_id || atual.rito_id || '_');
            const rito = (await db.collection(COL.ritos).doc(ritoId).get()).data();
            if (!rito || rito.organization_id !== orgId || rito.excluido === true) {
                throw new HttpsError('failed-precondition', 'O rito deste tipo foi excluído. Escolha outro rito para restaurá-lo.');
            }
            volta.rito_id = ritoId;
            // O código numérico pode ter ido para outro tipo enquanto este estava na lixeira: volta sem código.
            const cod = codigoDe(atual.codigo);
            if (cod !== null && naoExcluidos(await db.collection(COL.tipos).where('organization_id', '==', orgId).where('codigo', '==', cod).get()).length) volta.codigo = null;
        }
        await ref.update(volta);
        await audit(col === COL.ritos ? 'SECRETARIA_RITO_RESTAURADO' : 'SECRETARIA_TIPO_RESTAURADO', { id: ref.id, nome: atual.nome });
        return { success: true };
    }

    if (p.action === 'excluirDefinitivo') {
        // Só o admin e só o que já está na lixeira: apaga o item, as versões guardadas
        // e o arquivo original (modelo). Fica o registro no histórico da configuração.
        const col = p.colecao === 'rito' ? COL.ritos : p.colecao === 'tipo' ? COL.tipos : p.colecao === 'modelo' ? COL.modelos : null;
        if (!col) throw new HttpsError('invalid-argument', 'Coleção inválida');
        const ref = db.collection(col).doc(String(p.id || '_'));
        const atual = (await ref.get()).data();
        if (!atual || atual.organization_id !== orgId) throw new HttpsError('not-found', 'Não encontrado');
        if (atual.excluido !== true) throw new HttpsError('failed-precondition', 'Só se exclui de vez o que já está na lixeira');
        // Tipo: os processos autuados com ele leem os campos do tipo (exigidos por fase, correção dos dados).
        if (col === COL.tipos && !(await db.collection(COL.processos).where('tipo_id', '==', ref.id).limit(1).select().get()).empty) {
            throw new HttpsError('failed-precondition', 'Há processos deste tipo (mesmo arquivados ou na lixeira): eles usam os campos do tipo. Ele fica na lixeira, sem aparecer para ninguém.');
        }
        await db.recursiveDelete(ref);
        if (col === COL.modelos && typeof atual.storage_path === 'string' && atual.storage_path.startsWith(`${caminhoModelo(orgId, ref.id)}`)) {
            await admin.storage().bucket().file(atual.storage_path).delete({ ignoreNotFound: true }).catch((e) => console.warn('excluirDefinitivo: arquivo do modelo', ref.id, e?.message));
        }
        const acao = { rito: 'SECRETARIA_RITO_EXCLUIDO_DEFINITIVO', tipo: 'SECRETARIA_TIPO_EXCLUIDO_DEFINITIVO', modelo: 'SECRETARIA_MODELO_EXCLUIDO_DEFINITIVO' }[p.colecao as 'rito'];
        await audit(acao, { id: ref.id, nome: String(atual.nome || ''), excluido_em: quando(atual.excluido_em) });
        return { success: true };
    }

    throw new HttpsError('invalid-argument', 'Ação desconhecida');
});

export async function auditar(
    db: admin.firestore.Firestore, orgId: string, uid: string, nome: string,
    action: string, details: Record<string, unknown>
) {
    await db.collection('auditLogs').add({
        organization_id: orgId, user_id: uid, user_name: nome, action,
        details,
        timestamp: FieldValue.serverTimestamp(),
    });
}
