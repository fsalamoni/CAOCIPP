import * as admin from '../shared/admin';
import { HttpsError } from 'firebase-functions/v2/https';
import { getSmartField } from '../shared/fields';
import { calculateParceriaStatus, calculateStatus } from '../shared/status';
import { lerFlags, modulosAtivos } from '../shared/modulos';
import { peSuspensoPlataforma } from '../shared/vinculo';
import { hojeBrasil } from '../shared/secretaria';
import { ativoNoOrgao, configDe } from '../shared/fluxoRecursal';
import { valorTexto } from '../shared/camposProcesso';
import { dataIso, linhaDoRegistro, MODULOS_PANORAMA, ModuloPanorama, COLECAO_MODULO } from '../shared/panoramaModulos';
import { NOME_SITUACAO_PE, restrito as restritoFonte } from '../shared/labFontes';
import { paraTexto } from '../shared/labAcervo';
import { chamarLegislacao, urlDoServico } from '../shared/servicosDocumento';
import { Busca, Conferida, Leitura, avisoConferida, citacoesDe, textoBusca, textoLeitura } from '../shared/labLegislacao';
import {
    Args, GRUPOS, Grupo, MAX_ITENS, OPERACAO, casa, contar, cortar, ficha, norm, numeroNorm, textoContagem, venceEntre,
} from '../shared/labFerramentas';

/**
 * Ferramentas de leitura sobre os módulos (docs/LABORATORIO.md, seção 6.13).
 *
 * Regra de ouro: nada é lido "como servidor" sem a conferência que a tela faz.
 * O Processo Eletrônico, o Fluxo Recursal, a Estrutura e os modelos são lidos
 * CHAMANDO as mesmas functions da tela (`secretariaProcesso`, `secretariaConfig`)
 * com a identidade de quem perguntou: o que elas recusam, a ferramenta recusa.
 * Consultas, Expedientes, Parcerias, Jurimetria e Panorama a tela lê direto do
 * banco pela regra "membro ativo do órgão"; aqui vale a mesma regra (o vínculo
 * já foi conferido no turno) e o módulo tem de estar ligado no órgão.
 *
 * Sigilo (D4): processo com sigilo restrito e registro com restrição de acesso
 * só vão à IA se o órgão marcou isso (`labConfig.ferramentas.restrito`).
 */

type Db = admin.firestore.Firestore;
type Dados = Record<string, any>;

/** `rotulo`: nome no histórico dos módulos quando age uma ação automática (etapa 14); sem ele, "Fulano (pelo assistente)". */
export interface CtxFerramentas { db: Db; orgId: string; uid: string; nome: string; org: Dados; restrito: boolean; rotulo?: string }
export interface Resultado { titulo: string; texto: string; link: string | null }

/** Erro que vira aviso na trilha (a ferramenta não achou ou não pode). */
export class AvisoFerramenta extends Error {}

const LIMITE_REGISTROS = 3000;
const COL_MOD: Record<'consultas' | 'expedientes' | 'parcerias', string> = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
const ABA: Record<'consultas' | 'expedientes' | 'parcerias', string> = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
const UM: Record<'consultas' | 'expedientes' | 'parcerias', string> = { consultas: 'Consulta', expedientes: 'Expediente', parcerias: 'Parceria' };

/** Grupos que valem no órgão agora (mesmas regras das abas). */
export async function gruposAtivos(db: Db, org: Dados): Promise<Record<Grupo, boolean> & { laboratorio: boolean }> {
    const flags = await lerFlags(db);
    const m = modulosAtivos(org, flags);
    const cfg = org?.moduleConfig;
    const legado = !cfg || typeof cfg !== 'object';
    const pe = org?.secretariaConfig?.enabled === true && !peSuspensoPlataforma(org);
    const grupos = {
        processo_eletronico: pe,
        fluxo_recursal: pe && ativoNoOrgao(org),
        consultas: m.consultas,
        expedientes: m.expedientes,
        parcerias: m.parcerias,
        jurimetria: m.juri,
        panorama: flags.panorama_enabled === true && (flags.custom_entities === false || legado || cfg.panorama?.enabled === true),
        calendario: flags.deadline_calendar === true && (legado || cfg.calendar?.enabled !== false),
        estrutura: true,
        modelos: pe,
        // Legislação: serviço da plataforma (servicos/legislacao), vale em todo órgão quando está no ar.
        legislacao: !!(await urlDoServico('legislacao').catch(() => null)),
    } satisfies Record<(typeof GRUPOS)[number], boolean>;
    // 6.71: as ações sobre a IA do órgão (módulo "laboratorio" de labAcoes) valem com o Acervo ligado.
    return { ...grupos, laboratorio: org?.laboratorio?.ativo === true && org?.laboratorio?.acervo?.ativo === true };
}

/** Chama uma function da tela com a identidade de quem perguntou. */
export async function chamarTela(c: CtxFerramentas, fn: { run: (r: never) => unknown }, data: Dados): Promise<any> {
    try {
        return await fn.run({ data: { organizationId: c.orgId, ...data }, auth: { uid: c.uid, token: { name: c.nome } }, rawRequest: {}, acceptsStreaming: false } as never);
    } catch (e) {
        if (e instanceof HttpsError) throw new AvisoFerramenta(e.message);
        throw e;
    }
}
export const pe = async (c: CtxFerramentas, data: Dados) => chamarTela(c, (await import('../secretaria/processos')).secretariaProcesso as never, data);
export const sec = async (c: CtxFerramentas, data: Dados) => chamarTela(c, (await import('../secretaria/config')).secretariaConfig as never, data);

export const linkPE = (c: CtxFerramentas, id?: string) => `/ProcessoEletronico?org=${encodeURIComponent(c.orgId)}${id ? `&p=${encodeURIComponent(id)}` : ''}`;
export const linkAba = (c: CtxFerramentas, aba: string, id?: string) => `/Organization?id=${encodeURIComponent(c.orgId)}&tab=${aba}${id ? `&abrir=${encodeURIComponent(id)}` : ''}`;
const avisoRestritos = (n: number) => (n ? `\n(${n} com sigilo ou acesso restrito ficaram de fora: o órgão não liberou o envio deles à IA.)` : '');

// ---------------------------------------------------------------- Processo Eletrônico

/** Os processos que a pessoa vê (até 1.000 mais recentes), pela mesma lista da tela. */
export async function listarPE(c: CtxFerramentas, escopo?: 'caixa'): Promise<Dados[]> {
    const out: Dados[] = [];
    let cursor: unknown = null;
    // ponytail: 5 páginas de 200 (os 1.000 mais recentes); busca mais funda por número usa pe_abrir.
    for (let i = 0; i < 5; i++) {
        const r = await pe(c, { action: 'listar', limite: 200, ...(cursor ? { cursor } : {}), ...(escopo ? { escopo } : {}) });
        out.push(...(r.processos || []));
        if (!r.mais || !r.cursor) break;
        cursor = r.cursor;
    }
    return out;
}
const linhaPE = (p: Dados) => [
    p.numero, p.assunto, NOME_SITUACAO_PE[p.status] || p.status, p.fase_nome ? `fase ${p.fase_nome}` : '',
    p.urgente ? 'URGENTE' : '', p.proximo_vencimento ? `próximo prazo ${String(p.proximo_vencimento).slice(0, 10)}` : '',
    p.partes_nomes?.length ? `partes: ${p.partes_nomes.join(', ')}` : '',
].filter(Boolean).join(' | ');

async function peBuscar(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const todos = await listarPE(c);
    let fora = 0;
    const achados = todos.filter((p) => {
        if (a.situacao && norm(p.status) !== norm(a.situacao) && norm(NOME_SITUACAO_PE[p.status]) !== norm(a.situacao)) return false;
        if (!casa(a.texto, [p.numero, p.assunto, p.partes_resumo, p.campos_resumo, p.tipo_nome, p.fase_nome].join(' '))) return false;
        if (p.sigilo === 'restrito' && !c.restrito) { fora++; return false; }
        return true;
    });
    const lista = achados.slice(0, MAX_ITENS);
    return {
        titulo: `Processo Eletrônico: ${a.texto ? `"${a.texto}"` : 'processos'}${a.situacao ? ` (${a.situacao})` : ''}`,
        texto: cortar(`${achados.length} processo(s) encontrados entre os ${todos.length} mais recentes que você vê${achados.length > lista.length ? `; os ${lista.length} primeiros` : ''}:\n${lista.map((p) => `- ${linhaPE(p)}`).join('\n') || '(nenhum)'}${avisoRestritos(fora)}`),
        link: lista.length === 1 ? linkPE(c, lista[0].id) : linkPE(c),
    };
}

export async function idDoProcesso(c: CtxFerramentas, ref: string): Promise<string> {
    if (!ref) throw new AvisoFerramenta('Diga o número do processo.');
    if (/^[A-Za-z0-9_-]{1,128}$/.test(ref)) {
        const s = await c.db.collection('secProcessos').doc(ref).get();
        if (s.exists && s.get('organization_id') === c.orgId) return ref;
    }
    const alvo = numeroNorm(ref);
    const todos = await listarPE(c);
    const p = todos.find((x) => numeroNorm(x.numero) === alvo) || todos.find((x) => alvo.length >= 3 && numeroNorm(x.numero).includes(alvo));
    if (!p) throw new AvisoFerramenta(`Não achei o processo "${ref}" entre os que você vê.`);
    return String(p.id);
}

/** Texto de um documento do módulo (editor ou arquivo), cortado. */
async function textoDe(d: Dados): Promise<string> {
    const { textoDoDocumento } = await import('./fontes');
    const t = await textoDoDocumento(d).catch(() => null);
    return t ? paraTexto(t).trim() : '';
}
const escolherDoc = <T extends { id: string; titulo?: unknown }>(docs: T[], q: string): T | undefined =>
    docs.find((d) => d.id === q) || docs.find((d) => norm(d.titulo) === norm(q)) || docs.find((d) => casa(q, String(d.titulo || '')));

async function peAbrir(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const id = await idDoProcesso(c, a.registro);
    const r = await pe(c, { action: 'obter', id });
    const p = r.processo as Dados;
    if (p.sigilo === 'restrito' && !c.restrito) throw new AvisoFerramenta(`O processo ${p.numero} tem sigilo restrito: o órgão não liberou o envio dele à IA.`);
    const unidade = p.unidade_atual ? (await c.db.collection('secUnidades').doc(String(p.unidade_atual)).get()).get('nome') : '';
    const docs = (r.documentos || []) as Array<Dados & { id: string }>;
    if (a.documento) {
        const d = escolherDoc(docs, a.documento);
        if (!d) throw new AvisoFerramenta(`O processo ${p.numero} não tem documento "${a.documento}" que você veja.`);
        const bruto = (await c.db.collection('secProcessos').doc(id).collection('documentos').doc(d.id).get()).data() || {};
        const texto = await textoDe(bruto);
        return {
            titulo: `${p.numero}: ${d.titulo}`,
            texto: cortar(`Documento "${d.titulo}" (${d.tipo || 'documento'}, ${d.status === 'juntado' ? `juntado em ${String(d.juntado_em || '').slice(0, 10)}` : d.status}) do processo ${p.numero}:\n\n${texto || '(sem texto legível: imagem ou arquivo que não se lê como texto)'}`),
            link: linkPE(c, id),
        };
    }
    const prazos = ((p.prazos || []) as Dados[]).filter((x) => x.status === 'aberto').map((x) => `${String(x.vence_em).slice(0, 10)} — ${x.descricao}`);
    const movs = ((r.movimentos || []) as Dados[]).slice(-10).map((m) => `${String(m.em || '').slice(0, 10)} ${m.descricao}${m.autor_nome ? ` (${m.autor_nome})` : ''}`);
    const texto = [
        ficha([
            ['Processo', p.numero], ['Tipo', p.tipo_nome], ['Rito', p.rito_nome], ['Assunto', p.assunto], ['Descrição', p.descricao],
            ['Situação', NOME_SITUACAO_PE[p.status] || p.status], ['Fase', p.fase_nome], ['Unidade', unidade], ['Urgente', p.urgente ? 'sim' : ''],
            ['Autuação', String(p.autuado_em || '').slice(0, 10)],
            ['Partes', ((p.partes || []) as Dados[]).map((x) => [x.nome, x.polo].filter(Boolean).join(', ')).filter(Boolean).join('; ')],
            ...((p.campos || []) as Dados[]).filter((x) => !x.ref?.restrito).map((x) => [String(x.rotulo || x.id), valorTexto(x as never)] as [string, unknown]),
        ]),
        prazos.length ? `Prazos abertos:\n${prazos.map((x) => `- ${x}`).join('\n')}` : 'Prazos abertos: nenhum.',
        movs.length ? `Últimos andamentos:\n${movs.map((x) => `- ${x}`).join('\n')}` : '',
        docs.length ? `Documentos (para ler um, peça de novo com "documento"):\n${docs.map((d) => `- ${d.titulo} (${d.tipo || 'documento'}, ${d.status}${d.juntado_em ? ` ${String(d.juntado_em).slice(0, 10)}` : ''}) id ${d.id}`).join('\n')}` : 'Documentos: nenhum que você veja.',
    ].filter(Boolean).join('\n\n');
    return { titulo: `Processo ${p.numero}`, texto: cortar(texto), link: linkPE(c, id) };
}

async function pePrazos(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const hoje = hojeBrasil();
    const meus = await listarPE(c, 'caixa');
    const linhas: Array<[string, string]> = [];
    let fora = 0;
    for (const p of meus) {
        if (p.sigilo === 'restrito' && !c.restrito) { fora++; continue; }
        for (const x of (p.prazos_abertos || []) as Dados[]) {
            const d = String(x.vence_em || '').slice(0, 10);
            if (d < hoje && d) linhas.push([d, `VENCIDO ${d} — ${p.numero}: ${x.descricao}`]);
            else if (venceEntre(d, hoje, a.dias)) linhas.push([d, `${d} — ${p.numero}: ${x.descricao}`]);
        }
    }
    linhas.sort((x, y) => x[0].localeCompare(y[0]));
    return {
        titulo: `Prazos do Processo Eletrônico (${a.dias} dias)`,
        texto: cortar(`Hoje: ${hoje}. Prazos abertos nos processos com você ou sua unidade (vencidos e até ${a.dias} dias):\n${linhas.map((l) => `- ${l[1]}`).join('\n') || '(nenhum)'}${avisoRestritos(fora)}`),
        link: linkPE(c),
    };
}

async function fluxoBuscar(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const r = await pe(c, { action: 'listarFluxo' });
    const cfg = configDe(c.org);
    const nomeCol = new Map(cfg.colunas.map((x) => [x.id, x.nome]));
    let fora = 0;
    const casos = ((r.casos || []) as Dados[]).filter((x) => {
        if (x.sigilo === 'restrito' && !c.restrito) { fora++; return false; }
        return true;
    }).map((x): Dados => ({ ...x, coluna_nome: nomeCol.get(String(x.coluna)) || x.fase_nome || '(sem coluna)' }));
    const achados = casos.filter((x) => (!a.coluna || norm(x.coluna_nome) === norm(a.coluna) || casa(a.coluna, x.coluna_nome))
        && casa(a.texto, [x.numero, x.assunto, x.fase_nome, ...((x.campos || []) as Dados[]).map((k) => k.texto)].join(' ')));
    const lista = achados.slice(0, MAX_ITENS);
    return {
        titulo: `Fluxo Recursal${a.texto ? `: "${a.texto}"` : ''}${a.coluna ? ` (${a.coluna})` : ''}`,
        texto: cortar([
            `${casos.length} caso(s) em andamento que você vê${r.truncado ? ' (lista cortada no limite do painel)' : ''}.`,
            textoContagem('Por coluna', contar(casos.map((x) => x.coluna_nome))),
            `${achados.length} combinam com o pedido${achados.length > lista.length ? `; os ${lista.length} primeiros` : ''}:\n${lista.map((x) => `- ${x.numero} | ${x.assunto || ''} | ${x.coluna_nome} | fase ${x.fase_nome}${x.urgente ? ' | URGENTE' : ''}${x.proximo_vencimento ? ` | prazo ${String(x.proximo_vencimento).slice(0, 10)}` : ''}`).join('\n') || '(nenhum)'}`,
        ].filter(Boolean).join('\n\n') + avisoRestritos(fora)),
        link: `/Organization?id=${encodeURIComponent(c.orgId)}&tab=fluxo-recursal-painel`,
    };
}

// ---------------------------------------------------------------- Consultas, Expedientes, Parcerias

export type Quadro = 'consultas' | 'expedientes' | 'parcerias';
// ponytail: lê até 3.000 registros por chamada, sem ordem; trocar por busca indexada se o órgão passar disso.
export const registrosDo = async (c: CtxFerramentas, m: Quadro) =>
    (await c.db.collection(COL_MOD[m]).where('organization_id', '==', c.orgId).limit(LIMITE_REGISTROS).get()).docs.map((s) => ({ id: s.id, d: s.data() }));
const situacaoDe = (m: Quadro, d: Dados) => (m === 'parcerias' ? calculateParceriaStatus(d as never) : calculateStatus(d as never));
export const numeroDo = (m: Quadro, d: Dados) => String((m === 'consultas' ? getSmartField(d, 'process_number') : m === 'expedientes' ? d.expediente_number : d.pgea || d.partnership_number) || 'sem número');
const resumoDo = (m: Quadro, id: string, d: Dados) => {
    const l = linhaDoRegistro(m, id, d, false);
    const obj = m === 'parcerias' ? l['Objeto'] || l['Assunto'] : l['Objeto'];
    return [numeroDo(m, d), l['Situação'], obj, m === 'consultas' ? l['Consulente'] : m === 'parcerias' ? l['Partes'] : l['Origem'], l['Responsável'] ? `resp. ${l['Responsável']}` : '', l['Entrada'] ? `entrada ${l['Entrada']}` : '', l['Urgente'] === 'Sim' ? 'URGENTE' : '']
        .filter((x) => x !== undefined && x !== null && String(x).trim()).map((x) => String(x).slice(0, 160)).join(' | ');
};

async function quadroBuscar(c: CtxFerramentas, m: Quadro, a: Args): Promise<Resultado> {
    const todos = await registrosDo(c, m);
    let fora = 0;
    const vivos = todos.filter((x) => { if (restritoFonte(m, x.d) && !c.restrito) { fora++; return false; } return true; });
    const achados = vivos.filter((x) => {
        const l = linhaDoRegistro(m, x.id, x.d, false);
        if (a.situacao && !casa(a.situacao, String(l['Situação'] || situacaoDe(m, x.d)))) return false;
        return casa(a.texto, Object.values(l).join(' '));
    });
    const lista = achados.slice(0, MAX_ITENS);
    const nome = { consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' }[m];
    return {
        titulo: `${nome}${a.texto ? `: "${a.texto}"` : ''}${a.situacao ? ` (${a.situacao})` : ''}`,
        texto: cortar([
            `${vivos.length} registro(s) no órgão${todos.length >= LIMITE_REGISTROS ? ` (lidos os primeiros ${LIMITE_REGISTROS})` : ''}.`,
            textoContagem('Por situação', contar(vivos.map((x) => String(linhaDoRegistro(m, x.id, x.d, false)['Situação'] || '')))),
            `${achados.length} combinam com o pedido${achados.length > lista.length ? `; os ${lista.length} primeiros` : ''} (número | situação | objeto | ...):\n${lista.map((x) => `- ${resumoDo(m, x.id, x.d)} (id ${x.id})`).join('\n') || '(nenhum)'}`,
        ].filter(Boolean).join('\n\n') + avisoRestritos(fora)),
        link: lista.length === 1 ? linkAba(c, ABA[m], lista[0].id) : linkAba(c, ABA[m]),
    };
}

/** Registro do quadro pelo id ou pelo número (o original antes do aditivo); restrito só com a marcação do órgão. */
export async function acharRegistro(c: CtxFerramentas, m: Quadro, ref: string): Promise<{ id: string; d: Dados }> {
    if (!ref) throw new AvisoFerramenta('Diga o número ou o id do registro.');
    let alvo: { id: string; d: Dados } | null = null;
    if (/^[A-Za-z0-9_-]{1,128}$/.test(ref)) {
        const s = await c.db.collection(COL_MOD[m]).doc(ref).get();
        if (s.exists && s.get('organization_id') === c.orgId) alvo = { id: s.id, d: s.data()! };
    }
    if (!alvo) {
        const n = numeroNorm(ref);
        const todos = await registrosDo(c, m);
        const igual = todos.filter((x) => numeroNorm(numeroDo(m, x.d)) === n || (m === 'parcerias' && numeroNorm(x.d.partnership_number) === n));
        // Aditivo tem o mesmo número do original: fica o original.
        alvo = igual.find((x) => !x.d.aditivo_de) || igual[0] || null;
    }
    if (!alvo) throw new AvisoFerramenta(`Não achei ${UM[m].toLowerCase()} "${ref}" no órgão.`);
    if (restritoFonte(m, alvo.d) && !c.restrito) throw new AvisoFerramenta(`${UM[m]} ${numeroDo(m, alvo.d)} tem acesso restrito: o órgão não liberou o envio à IA.`);
    return alvo;
}

async function quadroAbrir(c: CtxFerramentas, m: Quadro, a: Args): Promise<Resultado> {
    const alvo = await acharRegistro(c, m, a.registro);
    const ref = c.db.collection(COL_MOD[m]).doc(alvo.id);
    const docs = (await ref.collection('documentos').get()).docs.map((s) => ({ id: s.id, ...s.data() } as Dados & { id: string }));
    if (a.documento) {
        const d = escolherDoc(docs, a.documento);
        if (!d) throw new AvisoFerramenta(`${UM[m]} ${numeroDo(m, alvo.d)} não tem o documento "${a.documento}".`);
        const texto = await textoDe(d);
        return {
            titulo: `${UM[m]} ${numeroDo(m, alvo.d)}: ${d.titulo}`,
            texto: cortar(`Documento "${d.titulo}" (${d.papel === 'anexo' ? 'anexo' : `minuta ${d.situacao || ''}`}) de ${UM[m].toLowerCase()} ${numeroDo(m, alvo.d)}:\n\n${texto || '(sem texto legível)'}`),
            link: linkAba(c, ABA[m], alvo.id),
        };
    }
    const l = linhaDoRegistro(m, alvo.id, alvo.d, false);
    const texto = [
        ficha(Object.entries(l).filter(([k]) => k !== 'Registro no SIGO')),
        docs.length ? `Documentos (para ler um, peça de novo com "documento"):\n${docs.map((d) => `- ${d.titulo} (${d.papel === 'anexo' ? 'anexo' : `minuta ${d.situacao || ''}`}) id ${d.id}`).join('\n')}` : 'Documentos: nenhum.',
    ].join('\n\n');
    return { titulo: `${UM[m]} ${numeroDo(m, alvo.d)}`, texto: cortar(texto), link: linkAba(c, ABA[m], alvo.id) };
}

// ---------------------------------------------------------------- Jurimetria e Panorama

const CAMPO_JURI: Record<string, (d: Dados) => string> = {
    comarca: (d) => d.comarca, tipo: (d) => d.tipo, resultado: (d) => d.resultado, realizacao: (d) => d.realizacao,
    promotor: (d) => d.promotor, vara: (d) => d.vara, ano: (d) => String(d.data_juri || '').slice(0, 4),
};

async function jurimetria(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const todos = (await c.db.collection('juris').where('organization_id', '==', c.orgId).limit(LIMITE_REGISTROS * 2).get()).docs.map((s) => s.data());
    const achados = todos.filter((d) => {
        const dj = String(d.data_juri || '');
        if (a.desde && (!dj || dj < a.desde)) return false;
        if (a.ate && (!dj || dj > a.ate)) return false;
        return casa(a.texto, [d.numero_processo, d.comarca, d.tipo, d.resultado, d.realizacao, d.promotor, d.vara, d.observacoes].join(' '));
    });
    const campo = CAMPO_JURI[norm(a.agrupar).replace(/[^a-z]/g, '')] ? norm(a.agrupar).replace(/[^a-z]/g, '') : '';
    const recentes = [...achados].sort((x, y) => String(y.data_juri || '').localeCompare(String(x.data_juri || ''))).slice(0, 10);
    return {
        titulo: `Jurimetria${a.texto ? `: "${a.texto}"` : ''}${campo ? ` por ${campo}` : ''}`,
        texto: cortar([
            `${achados.length} júri(s) combinam (de ${todos.length} na base)${a.desde || a.ate ? `, entre ${a.desde || 'o início'} e ${a.ate || 'hoje'}` : ''}.`,
            textoContagem(`Por ${campo || 'resultado'}`, contar(achados.map((d) => String(CAMPO_JURI[campo || 'resultado'](d) || '')))),
            !campo ? textoContagem('Por realização', contar(achados.map((d) => String(d.realizacao || '')))) : '',
            recentes.length ? `Mais recentes:\n${recentes.map((d) => `- ${d.data_juri || 's/d'} | ${d.numero_processo} | ${d.comarca || ''} | ${d.tipo || ''} | ${d.realizacao || ''} | ${d.resultado || ''}`).join('\n')}` : '',
        ].filter(Boolean).join('\n\n')),
        link: linkAba(c, 'jurimetria'),
    };
}

async function panorama(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const bases = (await c.db.collection('panoramaBases').where('organization_id', '==', c.orgId).get()).docs.map((s) => ({ id: s.id, d: s.data() }));
    if (!bases.length) return { titulo: 'Panorama', texto: 'O órgão não tem bases no Panorama.', link: linkAba(c, 'panorama') };
    const base = a.base ? bases.find((b) => norm(b.d.nome) === norm(a.base)) || bases.find((b) => casa(a.base, String(b.d.nome || ''))) : bases.length === 1 ? bases[0] : null;
    if (!base) {
        const totais = await Promise.all(bases.map(async (b) => (Array.isArray(b.d.fonte_modulos) && b.d.fonte_modulos.length ? null
            : (await c.db.collection('panoramaRegistros').where('organization_id', '==', c.orgId).where('base_id', '==', b.id).count().get()).data().count)));
        return {
            titulo: 'Panorama: bases',
            texto: cortar(`Bases do Panorama (peça de novo com "base" para contar por uma coluna):\n${bases.map((b, i) => `- ${b.d.nome}${b.d.descricao ? ` — ${b.d.descricao}` : ''} | ${totais[i] === null ? `ligada a ${(b.d.fonte_modulos as string[]).join(', ')}` : `${totais[i]} registro(s)`} | colunas: ${((b.d.columns || []) as Dados[]).map((x) => x.label).join(', ')}`).join('\n')}`),
            link: linkAba(c, 'panorama'),
        };
    }
    const cols = (base.d.columns || []) as Dados[];
    // Base ligada às funcionalidades: as linhas vêm ao vivo dos módulos (sem cópia), como na tela.
    const ligada = (Array.isArray(base.d.fonte_modulos) ? base.d.fonte_modulos : []).filter((m: string) => MODULOS_PANORAMA.includes(m as ModuloPanorama)) as ModuloPanorama[];
    let linhas: Array<Record<string, unknown>>;
    let fora = 0;
    if (ligada.length) {
        linhas = [];
        for (const m of ligada) {
            const regs = (await c.db.collection(COLECAO_MODULO[m]).where('organization_id', '==', c.orgId).limit(LIMITE_REGISTROS).get()).docs;
            for (const s of regs) {
                if (restritoFonte(m, s.data()) && !c.restrito) { fora++; continue; }
                linhas.push(linhaDoRegistro(m, s.id, s.data(), ligada.length > 1));
            }
        }
    } else {
        const regs = (await c.db.collection('panoramaRegistros').where('organization_id', '==', c.orgId).where('base_id', '==', base.id).limit(LIMITE_REGISTROS * 2).get()).docs;
        linhas = regs.map((s) => Object.fromEntries(cols.map((k) => [k.label, (s.data().values || {})[k.key]])));
    }
    const achadas = linhas.filter((l) => casa(a.texto, Object.values(l).map((v) => (v === null || v === undefined ? '' : String(v))).join(' ')));
    const col = a.agrupar ? cols.find((k) => norm(k.label) === norm(a.agrupar)) || cols.find((k) => casa(a.agrupar, String(k.label))) : null;
    return {
        titulo: `Panorama: ${base.d.nome}${col ? ` por ${col.label}` : ''}`,
        texto: cortar([
            `Base "${base.d.nome}"${ligada.length ? ` (ligada a ${ligada.join(', ')}, ao vivo)` : ''}: ${linhas.length} registro(s); ${achadas.length} combinam com o pedido.`,
            `Colunas: ${cols.map((k) => k.label).join(', ')}`,
            col ? textoContagem(`Por ${col.label}`, contar(achadas.map((l) => String(l[col.label] ?? '')))) : 'Para contar por uma coluna, peça de novo com "agrupar".',
        ].join('\n\n') + avisoRestritos(fora)),
        link: linkAba(c, 'panorama'),
    };
}

// ---------------------------------------------------------------- Calendário, Estrutura, modelos

const DATAS_QUADRO: Record<Quadro, Array<[string, string]>> = {
    consultas: [['distribution_date', 'Distribuição'], ['review_submission_date', 'Remessa p/ revisão'], ['review_return_date', 'Devolução da revisão'], ['archived_date', 'Arquivamento']],
    expedientes: [['distribution_date', 'Distribuição'], ['review_submission_date', 'Remessa p/ revisão'], ['review_return_date', 'Devolução da revisão'], ['archived_date', 'Arquivamento']],
    parcerias: [['signature_date', 'Assinatura'], ['end_date', 'Termo final'], ['renewal_notice_date', 'Aviso de renovação']],
};

async function calendario(c: CtxFerramentas, a: Args, ativos: Record<Grupo, boolean>): Promise<Resultado> {
    const hoje = hojeBrasil();
    const itens: Array<[string, string]> = [];
    let fora = 0;
    for (const m of ['consultas', 'expedientes', 'parcerias'] as Quadro[]) {
        if (!ativos[m]) continue;
        for (const { id, d } of await registrosDo(c, m)) {
            if (restritoFonte(m, d) && !c.restrito) { fora++; continue; }
            for (const [campo, rot] of DATAS_QUADRO[m]) {
                const iso = dataIso(m === 'parcerias' ? d[campo] : getSmartField(d, campo));
                if (venceEntre(iso, hoje, a.dias)) itens.push([iso, `${iso} — ${rot}: ${UM[m]} ${numeroDo(m, d)} (id ${id})`]);
            }
        }
    }
    if (ativos.processo_eletronico) {
        try {
            for (const p of await listarPE(c)) {
                if (p.sigilo === 'restrito' && !c.restrito) continue;
                for (const x of (p.prazos_abertos || []) as Dados[]) {
                    const d = String(x.vence_em || '').slice(0, 10);
                    if (venceEntre(d, hoje, a.dias)) itens.push([d, `${d} — Prazo: processo ${p.numero}, ${x.descricao}`]);
                }
            }
        } catch (e) { if (!(e instanceof AvisoFerramenta)) throw e; }
    }
    itens.sort((x, y) => x[0].localeCompare(y[0]));
    return {
        titulo: `Calendário: próximos ${a.dias} dias`,
        texto: cortar(`Hoje: ${hoje}. Datas de hoje até ${a.dias} dias:\n${itens.map((x) => `- ${x[1]}`).join('\n') || '(nada no período)'}${avisoRestritos(fora)}`),
        link: linkAba(c, 'calendar'),
    };
}

async function estrutura(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const r = await sec(c, { action: 'estrutura' });
    // Nunca e-mail: só nome e função.
    const nome = new Map(((r.membros || []) as Dados[]).map((m) => [m.uid, `${m.nome}${m.funcao ? ` (${m.funcao})` : ''}`]));
    const orgaos = ((r.orgaos || []) as Dados[]).map((o) => `${'  '.repeat(Math.max(0, (o.nivel || 1) - 1))}- ${o.nome}${o.sigla ? ` (${o.sigla})` : ''}`);
    const unidades = ((r.unidades || []) as Dados[]).filter((u) => u.ativa !== false).map((u) => {
        const equipe = ((u.lotacoes || []) as Dados[]).map((l) => `${nome.get(l.uid) || 'membro'}${l.gestor ? ' [gestor]' : ''}`);
        return `- ${u.nome}${u.sigla ? ` (${u.sigla})` : ''}${u.descricao ? ` — ${u.descricao}` : ''}: ${equipe.join('; ') || 'sem lotados'}`;
    });
    const filtradas = a.texto ? unidades.filter((u) => casa(a.texto, u)) : unidades;
    const membros = [...nome.values()].filter((m) => casa(a.texto, m));
    return {
        titulo: `Estrutura do órgão${a.texto ? `: "${a.texto}"` : ''}`,
        texto: cortar([
            `Órgão: ${r.orgao || ''}`,
            orgaos.length && !a.texto ? `Órgãos internos:\n${orgaos.join('\n')}` : '',
            `Unidades e lotações${a.texto ? ' que combinam' : ''}:\n${filtradas.join('\n') || '(nenhuma)'}`,
            a.texto ? `Membros que combinam: ${membros.join('; ') || '(nenhum)'}` : `Membros ativos: ${nome.size}.`,
        ].filter(Boolean).join('\n\n')),
        link: linkAba(c, 'info'),
    };
}

async function modelos(c: CtxFerramentas, a: Args): Promise<Resultado> {
    const r = await sec(c, { action: 'estado' });
    const lista = ((r.modelos || []) as Dados[]).filter((m) => !m.excluido && m.ativo !== false && casa(a.texto, [m.nome, m.tipo_documento, m.descricao].join(' ')));
    return {
        titulo: `Modelos de documento${a.texto ? `: "${a.texto}"` : ''}`,
        texto: cortar(`${lista.length} modelo(s):\n${lista.slice(0, 40).map((m) => `- ${m.nome}${m.tipo_documento ? ` (${m.tipo_documento})` : ''}${m.descricao ? ` — ${String(m.descricao).slice(0, 200)}` : ''}`).join('\n') || '(nenhum)'}`),
        link: linkPE(c),
    };
}

/**
 * Roda uma operação. Recusa operação fora do catálogo, do perfil ou de módulo
 * desligado. Erro de acesso ou registro não achado volta como AvisoFerramenta.
 */
// ---------------------------------------------------------------- Legislação (docs/LEGISLACAO.md)
// Acervo público da plataforma: não lê nada do órgão, só o serviço sigo-legislacao.

async function legislacaoBuscar(a: Args): Promise<Resultado> {
    if (!a.texto) throw new AvisoFerramenta('Diga a lei e o artigo, ou as palavras a buscar.');
    const b = await chamarLegislacao<Busca>('/buscar', { consulta: a.texto, uf: a.uf || undefined, limite: 8 });
    if (!b) throw new AvisoFerramenta('A legislação do SIGO está fora do ar agora.');
    return textoBusca(a.texto, b);
}

async function legislacaoLer(a: Args): Promise<Resultado> {
    if (!a.caminho) throw new AvisoFerramenta('Diga o caminho da norma (vem na busca da legislação).');
    const l = await chamarLegislacao<Leitura>('/ler', { caminho: a.caminho, artigo: a.artigo || undefined });
    if (!l) throw new AvisoFerramenta(`A norma "${a.caminho}" não está no acervo de legislação.`);
    return textoLeitura(l, a.artigo || undefined);
}

/**
 * Etapa 5 da legislação: confere "art. X da Lei N" do texto no acervo e devolve avisos
 * (artigo que não existe no texto compilado; lei revogada). Só avisa, nunca bloqueia;
 * serviço fora do ar ou erro = sem avisos. `jaAvisadas`: avisos já dados (REVOGADAS), para não repetir a lei revogada.
 */
export async function avisosLegislacao(texto: string, jaAvisadas: string[] = []): Promise<string[]> {
    const cits = citacoesDe(texto);
    if (!cits.length) return [];
    try {
        const r = await chamarLegislacao<{ citacoes: Conferida[] }>('/conferir', { citacoes: cits.map(({ texto: _t, ...c }) => c) });
        return (r?.citacoes || [])
            .filter((c) => !(c.situacao === 'confirmado' && jaAvisadas.some((a) => a.replace(/\./g, '').includes(`Lei ${c.numero}`))))
            .map(avisoConferida).filter((x): x is string => !!x);
    } catch (e) {
        console.warn('[legislacao] conferência das citações falhou', (e as Error)?.message);
        return [];
    }
}

export async function consultarModulo(c: CtxFerramentas, op: string, a: Args, permitidos: readonly string[], ativos: Record<Grupo, boolean>): Promise<Resultado> {
    const o = OPERACAO.get(op);
    if (!o) throw new AvisoFerramenta(`A ferramenta "${op}" não existe.`);
    if (!permitidos.includes(o.grupo)) throw new AvisoFerramenta(`A ferramenta "${op}" não está ligada neste perfil.`);
    if (!ativos[o.grupo]) throw new AvisoFerramenta(`O módulo de "${op}" não está ligado no órgão.`);
    switch (op) {
        case 'pe_buscar': return peBuscar(c, a);
        case 'pe_abrir': return peAbrir(c, a);
        case 'pe_prazos': return pePrazos(c, a);
        case 'fluxo_buscar': return fluxoBuscar(c, a);
        case 'consultas_buscar': case 'expedientes_buscar': case 'parcerias_buscar': return quadroBuscar(c, op.split('_')[0] as Quadro, a);
        case 'consultas_abrir': case 'expedientes_abrir': case 'parcerias_abrir': return quadroAbrir(c, op.split('_')[0] as Quadro, a);
        case 'jurimetria_consultar': return jurimetria(c, a);
        case 'panorama_consultar': return panorama(c, a);
        case 'calendario': return calendario(c, a, ativos);
        case 'estrutura': return estrutura(c, a);
        case 'modelos': return modelos(c, a);
        case 'legislacao_buscar': return legislacaoBuscar(a);
        case 'legislacao_ler': return legislacaoLer(a);
        default: throw new AvisoFerramenta(`A ferramenta "${op}" não existe.`);
    }
}

/** Operação que abre o registro da tela (contexto da etapa 8), quando o grupo dele está ligado. */
export const ABRIR_DO_MODULO: Record<string, string> = { pe: 'pe_abrir', consultas: 'consultas_abrir', expedientes: 'expedientes_abrir', parcerias: 'parcerias_abrir' };
