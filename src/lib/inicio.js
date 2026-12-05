// ============================================================================
// inicio — regras dos painéis de início (Meu Início e Início do órgão).
// ----------------------------------------------------------------------------
// Transforma os registros que a pessoa pode ler (Consultas, Expedientes,
// Parcerias e a caixa do Processo Eletrônico) numa FILA ÚNICA de trabalho: cada
// item diz por que está ali (motivo), qual o prazo e desde quando espera. A fila
// segue a ordem "exceção primeiro": prazo vencido, urgente, o que espera uma
// decisão da pessoa, prazo próximo e, por último, o que só está com ela.
// Também guarda o "mais usado" de cada pessoa (no navegador, sem custo de banco).
// Sem React e sem Firebase: testado em src/lib/inicio.test.js.
// Documentação: docs/INICIO.md.
// ============================================================================

/** Motivos de um item estar na fila. `ordem` menor aparece antes. */
export const MOTIVOS = {
    vencido: { ordem: 0, rotulo: 'Prazo vencido', tom: 'vermelho' },
    urgente: { ordem: 1, rotulo: 'Urgente', tom: 'vermelho' },
    assinar: { ordem: 2, rotulo: 'Pediram sua assinatura', tom: 'ambar' },
    revisar: { ordem: 3, rotulo: 'Aguarda sua revisão', tom: 'ambar' },
    orientacao: { ordem: 3, rotulo: 'Orientação do gabinete', tom: 'ambar' },
    pendencia: { ordem: 4, rotulo: 'Pendência para apreciar', tom: 'ambar' },
    vence: { ordem: 5, rotulo: 'Prazo próximo', tom: 'ambar' },
    distribuir: { ordem: 6, rotulo: 'Para distribuir', tom: 'azul' },
    comigo: { ordem: 7, rotulo: 'Com você', tom: 'neutro' },
    chegou: { ordem: 7, rotulo: 'Chegou hoje na sua unidade', tom: 'azul' },
    semdono: { ordem: 8, rotulo: 'Na sua unidade, sem responsável', tom: 'neutro' },
    aguardando: { ordem: 9, rotulo: 'Na revisão, aguarda o decisor', tom: 'neutro' },
};

/** Motivos que pedem uma decisão ou um ato da própria pessoa. */
export const DECIDIR = new Set(['assinar', 'revisar', 'orientacao', 'pendencia', 'distribuir']);

export const MODULOS_FILA = {
    consultas: 'Consulta',
    expedientes: 'Expediente',
    parcerias: 'Parceria',
    pe: 'Processo eletrônico',
};

const DIA = 86400000;

/** Hoje em America/Sao_Paulo, AAAA-MM-DD. */
export const hojeIso = (agora = new Date()) => agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Data em AAAA-MM-DD a partir de Timestamp do Firestore, Date, ISO ou DD/MM/AAAA. Inválida = null. */
export function isoDe(v) {
    if (!v) return null;
    if (typeof v === 'object' && typeof v.seconds === 'number') return hojeIso(new Date(v.seconds * 1000));
    if (typeof v?.toDate === 'function') return hojeIso(v.toDate());
    if (v instanceof Date) return isNaN(v.getTime()) ? null : hojeIso(v);
    const s = String(v).trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return null;
}

/** Dias corridos de `a` até `b` (AAAA-MM-DD); positivo quando `b` é depois. */
export const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DIA);
export const somarDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);

/** Dias úteis (seg. a sex.) entre duas datas AAAA-MM-DD, sem contar o primeiro dia. */
export function diasUteis(de, ate) {
    if (!de || !ate || ate <= de) return 0;
    let n = 0;
    for (let d = somarDias(de, 1); d <= ate; d = somarDias(d, 1)) {
        const dia = new Date(`${d}T12:00:00Z`).getUTCDay();
        if (dia !== 0 && dia !== 6) n += 1;
    }
    return n;
}

const urgentePadrao = (r) => [r.urgency_request, r.urgente].some((v) => v === true || String(v ?? '').toLowerCase().trim() === 'sim');
const lerPadrao = (r, campo) => r?.[campo];

function item(base) {
    return { selos: [], prazo: null, prazoRotulo: '', desde: null, ...base };
}

/**
 * Consultas da pessoa.
 * @param {{minhas?: object[], revisao?: object[], distribuir?: object[]}} listas
 *   minhas: as que têm a pessoa como responsável; revisao: as "Em revisão" do órgão
 *   (só para quem decide); distribuir: as "Pendente" do órgão (só para a secretaria).
 * @param {{org: {id: string, name?: string}, hoje: string, uid: string, metaDias?: number|null, ler?: Function, ehUrgente?: Function}} ctx
 */
export function itensConsultas({ minhas = [], revisao = [], distribuir = [] }, ctx) {
    const ler = ctx.ler || lerPadrao;
    const ehUrgente = ctx.ehUrgente || urgentePadrao;
    const base = (r, motivo) => {
        const desde = isoDe(ler(r, 'entry_date'));
        const it = item({
            chave: `consultas:${r.id}`, id: r.id, modulo: 'consultas', orgId: ctx.org.id, orgNome: ctx.org.name || '',
            numero: String(ler(r, 'process_number') || 'Sem número'),
            titulo: String(ler(r, 'consultant') || r.matter_object || r.consulente || ''),
            situacao: r.status || '', motivo, desde,
        });
        if (motivo !== 'urgente' && ehUrgente(r)) it.selos.push('Urgente');
        if (ctx.metaDias && desde && r.status !== 'Em revisão' && diasUteis(desde, ctx.hoje) > ctx.metaDias) it.selos.push(`Passou da meta de ${ctx.metaDias} dias úteis`);
        return it;
    };
    const out = [];
    for (const r of minhas) {
        if (!r || r.status === 'Na pasta') continue;
        out.push(base(r, ehUrgente(r) ? 'urgente' : r.status === 'Em revisão' ? 'aguardando' : 'comigo'));
    }
    for (const r of revisao) if (r && r.status === 'Em revisão') out.push(base(r, 'revisar'));
    for (const r of distribuir) if (r && r.status === 'Pendente' && !r.responsible_user_id) out.push(base(r, 'distribuir'));
    return out;
}

/** Expedientes que têm a pessoa como responsável e ainda não foram para a pasta. */
export function itensExpedientes(minhas = [], ctx) {
    const ler = ctx.ler || lerPadrao;
    const ehUrgente = ctx.ehUrgente || urgentePadrao;
    return minhas.filter((r) => r && (ler(r, 'status') || r.status) !== 'Na pasta').map((r) => {
        const urg = ehUrgente(r);
        const status = ler(r, 'status') || '';
        const desde = isoDe(ler(r, 'entry_date'));
        const it = item({
            chave: `expedientes:${r.id}`, id: r.id, modulo: 'expedientes', orgId: ctx.org.id, orgNome: ctx.org.name || '',
            numero: String(ler(r, 'expediente_number') || 'Sem número'), titulo: String(ler(r, 'object') || ''),
            situacao: status, motivo: urg ? 'urgente' : status === 'Em revisão' ? 'aguardando' : 'comigo', desde,
        });
        if (ctx.metaDias && desde && status !== 'Em revisão' && diasUteis(desde, ctx.hoje) > ctx.metaDias) it.selos.push(`Passou da meta de ${ctx.metaDias} dias úteis`);
        return it;
    });
}

const DATAS_PARCERIA = [
    ['renewal_notice_date', 'Aviso de renovação'],
    ['review_notice_date', 'Aviso de revisão'],
    ['end_date', 'Termo final'],
];

/**
 * Parcerias da pessoa com data próxima: aviso de renovação, de revisão ou termo
 * final de hoje a `horizonte` dias (vence) ou já passados há até 30 dias (vencido).
 * Parceria extinta, arquivada ou sem data nessa janela fica fora da fila.
 */
export function itensParcerias(minhas = [], ctx, horizonte = 60) {
    const ler = ctx.ler || lerPadrao;
    const out = [];
    for (const r of minhas) {
        if (!r || ler(r, 'extinguished') === true || ler(r, 'archived_date')) continue;
        const datas = DATAS_PARCERIA.map(([c, rotulo]) => ({ d: isoDe(ler(r, c)), rotulo })).filter((x) => x.d);
        const futura = datas.filter((x) => x.d >= ctx.hoje).sort((a, b) => a.d.localeCompare(b.d))[0];
        const passada = datas.filter((x) => x.d < ctx.hoje && diasEntre(x.d, ctx.hoje) <= 30).sort((a, b) => b.d.localeCompare(a.d))[0];
        const alvo = passada || (futura && diasEntre(ctx.hoje, futura.d) <= horizonte ? futura : null);
        if (!alvo) continue;
        const tipo = ler(r, 'partnership_type');
        out.push(item({
            chave: `parcerias:${r.id}`, id: r.id, modulo: 'parcerias', orgId: ctx.org.id, orgNome: ctx.org.name || '',
            numero: String(ler(r, 'pgea') || ler(r, 'partnership_number') || 'Sem número'),
            titulo: [tipo, ler(r, 'subject') || ler(r, 'object')].filter(Boolean).join(': '),
            situacao: ler(r, 'status') || '', motivo: alvo.d < ctx.hoje ? 'vencido' : 'vence', prazo: alvo.d, prazoRotulo: alvo.rotulo,
        }));
    }
    return out;
}

/**
 * Processos eletrônicos da caixa da pessoa (só as unidades em que está lotada,
 * já filtradas pelo servidor). Fica o que pede algo dela: mesma régua do "Meu
 * trabalho" do módulo, com o prazo vencido à frente de tudo.
 */
export function itensPE(processos = [], ctx) {
    const limite = somarDias(ctx.hoje, 7);
    const out = [];
    for (const p of processos) {
        if (!p || p.status !== 'em_tramitacao') continue;
        const venc = p.proximo_vencimento ? String(p.proximo_vencimento).slice(0, 10) : null;
        const assinar = (p.assinaturas_pendentes || []).filter((x) => x.uid === ctx.uid);
        const motivo = venc && venc < ctx.hoje ? 'vencido'
            : p.urgente ? 'urgente'
                : assinar.length ? 'assinar'
                    : p.orientacao ? 'orientacao'
                        : p.pendencias_abertas > 0 ? 'pendencia'
                            : venc && venc <= limite ? 'vence'
                                : p.responsavel_uid === ctx.uid ? 'comigo'
                                    : (p.recebido_em || '').slice(0, 10) === ctx.hoje ? 'chegou'
                                        : !p.responsavel_uid ? 'semdono' : null;
        if (!motivo) continue;
        const it = item({
            chave: `pe:${p.id}`, id: p.id, modulo: 'pe', orgId: ctx.org.id, orgNome: ctx.org.name || '',
            numero: String(p.numero || 'Sem número'), titulo: String(p.assunto || ''),
            situacao: p.fase_nome || '', motivo, prazo: venc, prazoRotulo: venc ? (p.prazos_abertos?.[0]?.descricao || 'Prazo') : '',
            desde: p.recebido_em ? String(p.recebido_em).slice(0, 10) : null,
        });
        if (motivo !== 'urgente' && p.urgente) it.selos.push('Urgente');
        if (motivo !== 'assinar' && assinar.length) it.selos.push('Assinar');
        if (assinar.length) it.assinar = assinar.map((x) => x.titulo).filter(Boolean);
        if (p.responsavel_uid === ctx.uid && motivo !== 'comigo') it.selos.push('Com você');
        out.push(it);
    }
    return out;
}

/** Ordena a fila: motivo, depois o prazo mais próximo, depois o que espera há mais tempo. Um item por chave. */
export function ordenarFila(itens) {
    const porChave = new Map();
    for (const it of itens) {
        const atual = porChave.get(it.chave);
        if (!atual || MOTIVOS[it.motivo].ordem < MOTIVOS[atual.motivo].ordem) porChave.set(it.chave, it);
    }
    return [...porChave.values()].sort((a, b) => (MOTIVOS[a.motivo].ordem - MOTIVOS[b.motivo].ordem)
        || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999'))
        || String(a.desde || '9999').localeCompare(String(b.desde || '9999')));
}

/** Números do topo: o que está vencido, vence em 7 dias, é urgente, espera decisão e o total acionável. */
export function resumoDaFila(itens, hoje) {
    const em7 = somarDias(hoje, 7);
    const acionaveis = itens.filter((i) => i.motivo !== 'aguardando');
    return {
        vencidos: itens.filter((i) => i.motivo === 'vencido').length,
        vencem7: itens.filter((i) => i.prazo && i.prazo >= hoje && i.prazo <= em7).length,
        urgentes: itens.filter((i) => i.motivo === 'urgente' || i.selos.includes('Urgente')).length,
        decidir: itens.filter((i) => DECIDIR.has(i.motivo) || i.selos.includes('Assinar')).length,
        total: acionaveis.length,
        aguardando: itens.length - acionaveis.length,
    };
}

/** Filtros da fila, os mesmos números do resumo: vencidos, vencem7, urgentes, decidir, total (tudo menos o que só aguarda) e todos. */
export function filtrarFila(itens, filtro, hoje) {
    const em7 = somarDias(hoje, 7);
    const regra = {
        vencidos: (i) => i.motivo === 'vencido',
        vencem7: (i) => i.prazo && i.prazo >= hoje && i.prazo <= em7,
        urgentes: (i) => i.motivo === 'urgente' || i.selos.includes('Urgente'),
        decidir: (i) => DECIDIR.has(i.motivo) || i.selos.includes('Assinar'),
        total: (i) => i.motivo !== 'aguardando',
    }[filtro];
    return regra ? itens.filter(regra) : itens;
}

/** Prazos de hoje até `dias` adiante (e os vencidos), agrupados por data, em ordem. */
export function agenda(itens, hoje, dias = 14) {
    const ate = somarDias(hoje, dias);
    const grupos = new Map();
    for (const it of itens) {
        if (!it.prazo || it.prazo > ate) continue;
        const k = it.prazo < hoje ? 'vencidos' : it.prazo;
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(it);
    }
    return [...grupos.entries()].sort(([a], [b]) => (a === 'vencidos' ? -1 : b === 'vencidos' ? 1 : a.localeCompare(b)))
        .map(([data, lista]) => ({ data, itens: lista }));
}

/** "hoje", "amanhã", "em 3 dias", "há 2 dias". */
export function quando(iso, hoje) {
    if (!iso) return '';
    const n = diasEntre(hoje, iso);
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n === -1) return 'ontem';
    return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

/** Saudação pela hora de Brasília. */
export function saudacao(agora = new Date()) {
    const h = Number(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
    return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

// ---------------------------------------------------------------------------
// Mais usado: contagem das páginas do órgão que a pessoa abre, guardada só no
// navegador (localStorage), por pessoa. Nada vai ao banco: zero leitura e
// gravação a mais. Outro computador começa do zero e cai na ordem do órgão.
// ---------------------------------------------------------------------------
const chaveUso = (uid) => `sigo:uso:${uid}`;
const armazem = (s) => s || (typeof localStorage !== 'undefined' ? localStorage : null);

function lerUso(uid, storage) {
    try {
        return JSON.parse(armazem(storage)?.getItem(chaveUso(uid)) || '{}') || {};
    } catch {
        return {};
    }
}

/** Conta uma visita da pessoa à página `tab` do órgão. Guarda no máximo 60 páginas. */
export function registrarUso(uid, orgId, tab, storage, agora = Date.now()) {
    const s = armazem(storage);
    if (!uid || !orgId || !tab || !s) return;
    const uso = lerUso(uid, s);
    const k = `${orgId}|${tab}`;
    uso[k] = { n: (uso[k]?.n || 0) + 1, em: agora };
    const fica = Object.entries(uso).sort((a, b) => b[1].em - a[1].em).slice(0, 60);
    try {
        s.setItem(chaveUso(uid), JSON.stringify(Object.fromEntries(fica)));
    } catch { /* navegador sem espaço ou modo privado: segue sem contar */ }
}

/**
 * As `n` páginas do órgão mais abertas pela pessoa, entre as que ela pode ver
 * (`tabs`). Sem uso registrado, valem as primeiras na ordem do órgão.
 * @returns {Array<{tab: object, usos: number}>}
 */
export function maisUsados(uid, orgId, tabs, n = 6, storage) {
    const uso = lerUso(uid, storage);
    return tabs
        .map((tab, i) => ({ tab, i, usos: uso[`${orgId}|${tab.key}`]?.n || 0, em: uso[`${orgId}|${tab.key}`]?.em || 0 }))
        .sort((a, b) => b.usos - a.usos || b.em - a.em || a.i - b.i)
        .slice(0, n)
        .map(({ tab, usos }) => ({ tab, usos }));
}
