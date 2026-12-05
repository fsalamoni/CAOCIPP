// ============================================================================
// Laboratório, etapa 14 (D6): ações automáticas, scripts e Conector de PC
// (docs/LABORATORIO.md, seção 6.17). Regras puras: o servidor
// (laboratorio/automacoes.ts e conectorPC.ts) e o teste chamam.
// ============================================================================

import { createHmac } from 'crypto';
import { dominioPermitido } from './labConectores';
import { Spec, specLimpa } from './labRelatorios';

export class InvalidoAutomacao extends Error {}

export const LIMITES = { automacoes: 30, scripts: 50, passos: 20, cofre: 30, pedido: 4000, dispositivos_pessoa: 5 } as const;

// ---------------------------------------------------------------- ações automáticas

export const GATILHOS = ['agenda', 'evento', 'comando'] as const;
export type Gatilho = typeof GATILHOS[number];
export const NOME_GATILHO: Record<Gatilho, string> = { agenda: 'Agenda (dias e hora)', evento: 'Evento (registro novo num módulo)', comando: 'Comando (botão Rodar agora)' };
export const EVENTOS = ['pe_autuado', 'consulta_criada', 'expediente_criado', 'parceria_criada'] as const;
export type Evento = typeof EVENTOS[number];
export const NOME_EVENTO: Record<Evento, string> = {
    pe_autuado: 'Processo eletrônico autuado', consulta_criada: 'Consulta criada', expediente_criado: 'Expediente criado', parceria_criada: 'Parceria criada',
};
/** Onde o evento é procurado (registro novo = criado depois da última rodada) e como vira contexto do turno. */
export const FONTE_EVENTO: Record<Evento, { colecao: string; campo: string; modulo: 'pe' | 'consultas' | 'expedientes' | 'parcerias'; rotulo: string }> = {
    pe_autuado: { colecao: 'secProcessos', campo: 'created_at', modulo: 'pe', rotulo: 'Processo' },
    consulta_criada: { colecao: 'processes', campo: 'created_at', modulo: 'consultas', rotulo: 'Consulta' },
    expediente_criado: { colecao: 'expedientes', campo: 'created_at', modulo: 'expedientes', rotulo: 'Expediente' },
    parceria_criada: { colecao: 'parcerias', campo: 'created_at', modulo: 'parcerias', rotulo: 'Parceria' },
};
export const MODOS_AUTO = ['propor', 'reversiveis', 'tudo'] as const;
export type ModoAuto = typeof MODOS_AUTO[number];
export const NOME_MODO_AUTO: Record<ModoAuto, string> = {
    propor: 'Só propor (a pessoa responsável aprova)', reversiveis: 'Executar as reversíveis e propor o resto', tudo: 'Executar tudo (irreversíveis só com justificativa e a chave da plataforma)',
};

/** Relatório agendado (6.78): em vez do pedido ao assistente, a ação monta um relatório do 6.72, sem IA, e entrega. */
export const ENTREGAS = ['notificacao', 'email', 'ambos'] as const;
export type Entrega = typeof ENTREGAS[number];
export const NOME_ENTREGA: Record<Entrega, string> = { notificacao: 'Notificação no SIGO', email: 'E-mail', ambos: 'Notificação e e-mail' };
export interface RelatorioAuto { spec: Spec; periodo_dias: number; entrega: Entrega }

/** Relatório limpo da ação (sem datas fixas: o período é "os últimos N dias", contado em cada rodada; 0 = tudo). */
export function relatorioLimpo(v: any): RelatorioAuto | null {
    const spec = specLimpa({ ...(v?.spec || {}), desde: '', ate: '' });
    if (!spec) return null;
    return { spec, periodo_dias: Math.round(num(v?.periodo_dias, 0, 3650, 0)), entrega: (ENTREGAS as readonly string[]).includes(v?.entrega) ? v.entrega : 'notificacao' };
}
/** O pedido de relatório desta rodada: `hoje` (AAAA-MM-DD, Brasília) menos o período vira o "desde". */
export function specDaRodada(r: RelatorioAuto, hoje: string): Spec {
    if (!r.periodo_dias) return r.spec;
    return { ...r.spec, desde: new Date(Date.parse(`${hoje}T00:00:00Z`) - r.periodo_dias * 86_400_000).toISOString().slice(0, 10) };
}

export interface Automacao {
    relatorio: RelatorioAuto | null;
    id: string; nome: string; finalidade: string; ativa: boolean;
    gatilho: { tipo: Gatilho; dias: number[]; hora: string; evento: Evento };
    pedido: string; perfil: string; esforco: string; modo: ModoAuto; justificativa: string;
    responsavel: string; disparam: string[]; script: string;
    limites: { teto_execucao_brl: number; teto_mes_brl: number; max_itens: number };
}

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const linha = (v: unknown, max: number) => txt(v, max).replace(/\s+/g, ' ');
const idOk = (v: unknown) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');
const num = (v: unknown, min: number, max: number, padrao: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };

/** Automação limpa. `ids` = ids já usados (o novo recebe um id livre). Sem responsável ou pedido, recusa. */
export function automacaoLimpa(v: any, idNovo: string): Automacao {
    const nome = linha(v?.nome, 80);
    if (!nome) throw new InvalidoAutomacao('Dê um nome à ação automática.');
    const relatorio = v?.relatorio ? relatorioLimpo(v.relatorio) : null;
    if (v?.relatorio && !relatorio) throw new InvalidoAutomacao('Escolha sobre o que é o relatório.');
    if (relatorio && v?.gatilho?.tipo === 'evento') throw new InvalidoAutomacao('Relatório roda por agenda ou pelo botão, não por evento.');
    const pedido = txt(v?.pedido, LIMITES.pedido);
    if (!pedido && !relatorio) throw new InvalidoAutomacao('Escreva o que o assistente deve fazer (o pedido).');
    const responsavel = idOk(v?.responsavel);
    if (!responsavel) throw new InvalidoAutomacao('Escolha a pessoa responsável (em nome de quem a ação roda).');
    const tipo: Gatilho = (GATILHOS as readonly string[]).includes(v?.gatilho?.tipo) ? v.gatilho.tipo : 'comando';
    const dias = [...new Set((Array.isArray(v?.gatilho?.dias) ? v.gatilho.dias : []).map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() as number[];
    const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v?.gatilho?.hora)) ? String(v.gatilho.hora) : '08:00';
    if (tipo === 'agenda' && !dias.length) throw new InvalidoAutomacao('Escolha ao menos um dia da semana na agenda.');
    const evento: Evento = (EVENTOS as readonly string[]).includes(v?.gatilho?.evento) ? v.gatilho.evento : 'pe_autuado';
    const modo: ModoAuto = (MODOS_AUTO as readonly string[]).includes(v?.modo) ? v.modo : 'propor';
    const justificativa = txt(v?.justificativa, 500);
    if (modo === 'tudo' && !relatorio && justificativa.length < 20) throw new InvalidoAutomacao('No modo "Executar tudo", escreva a justificativa (ao menos 20 caracteres).');
    return {
        // Relatório: sem pedido, perfil, script nem ações (nada passa por modelo de IA).
        relatorio,
        id: idOk(v?.id) || idNovo, nome, finalidade: txt(v?.finalidade, 500), ativa: v?.ativa === true,
        gatilho: { tipo, dias, hora, evento }, pedido: relatorio ? '' : pedido, perfil: relatorio ? '' : idOk(v?.perfil), esforco: ['rapido', 'padrao', 'profundo'].includes(v?.esforco) ? v.esforco : 'padrao',
        modo: relatorio ? 'propor' : modo, justificativa: relatorio ? '' : justificativa, responsavel,
        disparam: [...new Set((Array.isArray(v?.disparam) ? v.disparam : []).map(idOk).filter(Boolean))].slice(0, 200) as string[],
        script: relatorio ? '' : idOk(v?.script),
        limites: {
            teto_execucao_brl: num(v?.limites?.teto_execucao_brl, 0.05, 50, 1),
            teto_mes_brl: num(v?.limites?.teto_mes_brl, 0.1, 5000, 20),
            max_itens: Math.round(num(v?.limites?.max_itens, 1, 50, 10)),
        },
    };
}

/**
 * Próxima rodada da agenda depois de `agora` (ms), no horário de Brasília.
 * ponytail: UTC−3 fixo (o Brasil não tem horário de verão desde 2019); fuso por órgão se um dia precisar.
 */
export function proximaAgenda(dias: number[], hora: string, agora: number): number | null {
    if (!dias.length) return null;
    const [h, m] = hora.split(':').map(Number);
    const OFF = 3 * 3600_000;
    const local = new Date(agora - OFF);
    for (let k = 0; k <= 7; k++) {
        const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + k, h, m));
        const t = d.getTime() + OFF;
        if (t > agora && dias.includes(d.getUTCDay())) return t;
    }
    return null;
}

/** Ação do catálogo roda sozinha numa automação? (reversível nos modos que executam; irreversível só em "tudo" com a chave da plataforma). */
export function rodaNaAutomacao(modo: ModoAuto, acao: { reversivel: boolean; irreversivel: boolean }, irreversiveisLiberadas: boolean): boolean {
    if (modo === 'propor') return false;
    if (acao.irreversivel) return modo === 'tudo' && irreversiveisLiberadas;
    return acao.reversivel;
}

/** Mês (AAAA-MM, horário de Brasília) para o teto mensal. */
export const mesDe = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 7);

// ---------------------------------------------------------------- scripts

export const TIPOS_SCRIPT = ['web', 'pc'] as const;
export type TipoScript = typeof TIPOS_SCRIPT[number];
export const NOME_TIPO_SCRIPT: Record<TipoScript, string> = { web: 'Web (roda no servidor, só sites públicos dos domínios da lista)', pc: 'PC (roda no Conector de PC: pastas autorizadas e intranet)' };
export const PASSOS_WEB = ['abrir', 'extrair', 'resultado'] as const;
/** No PC também valem abrir/extrair/resultado (páginas da intranet que só o computador alcança). */
export const PASSOS_PC = ['listar', 'ler', 'criar_pasta', 'mover', 'renomear', 'abrir', 'extrair', 'resultado'] as const;
export const NOME_PASSO: Record<string, string> = {
    abrir: 'Abrir endereço', extrair: 'Extrair texto', resultado: 'Resultado',
    listar: 'Listar pasta', ler: 'Ler arquivo de texto', criar_pasta: 'Criar pasta', mover: 'Mover arquivo', renomear: 'Renomear arquivo',
};
/** Passos de PC que mudam arquivos (pedem aprovação, salvo "sempre" do dono, e têm desfazer). */
export const PASSOS_PC_ALTERAM = new Set(['criar_pasta', 'mover', 'renomear']);

export interface Passo { tipo: string; [k: string]: unknown }
export interface Entrada { nome: string; rotulo: string; padrao: string }
export interface VersaoScript { tipo: TipoScript; passos: Passo[]; dominios: string[]; entradas: Entrada[] }

const variavel = (v: unknown) => (/^[a-z][a-z0-9_]{0,30}$/.test(String(v || '')) ? String(v) : '');
/** Domínio da lista: nome com ponto (`*.` vale para os subdomínios); localhost e 127.0.0.1 só servem aos testes (o servidor recusa fora do emulador). */
const dominio = (v: unknown) => {
    const d = linha(v, 200).toLowerCase().replace(/^https?:\/\//, '').replace(/[/:?#].*$/, '');
    return /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) || d === 'localhost' || d === '127.0.0.1' ? d : '';
};
const urlTeste = (u: string) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u);
const caminho = (v: unknown) => {
    const c = linha(v, 400);
    if (/(^|[\\/])\.\.([\\/]|$)/.test(c)) throw new InvalidoAutomacao(`Caminho com ".." não é aceito: ${c}`);
    return c;
};

/** Passos limpos do script (declarativos: nada de código livre). */
export function versaoLimpa(v: any): VersaoScript {
    const tipo: TipoScript = v?.tipo === 'pc' ? 'pc' : 'web';
    const lista: any[] = Array.isArray(v?.passos) ? v.passos.slice(0, LIMITES.passos) : [];
    const passos: Passo[] = lista.map((p, i) => {
        const t = String(p?.tipo || '');
        const n = `Passo ${i + 1}`;
        if (!(tipo === 'web' ? PASSOS_WEB : PASSOS_PC as readonly string[]).includes(t)) {
            throw new InvalidoAutomacao(`${n}: tipo de passo "${t}" não existe em script de ${tipo === 'web' ? 'web' : 'PC'}.`);
        }
        if (t === 'abrir' || t === 'extrair' || t === 'resultado') {
            if (tipo === 'pc' && /\{\{\s*cofre\./.test(JSON.stringify(p))) throw new InvalidoAutomacao(`${n}: credenciais do cofre não saem do servidor (scripts de PC não as usam).`);
            if (t === 'abrir') {
                const url = linha(p.url, 600);
                // Web: https (o servidor ainda confere o DNS). PC: http também, porque a intranet costuma não ter certificado.
                if (!(/^https:\/\//.test(url) || urlTeste(url) || (tipo === 'pc' && /^http:\/\//.test(url)))) throw new InvalidoAutomacao(`${n}: o endereço começa com https://${tipo === 'pc' ? ' ou http://' : ''}.`);
                const campos = Object.fromEntries(Object.entries(p.campos && typeof p.campos === 'object' ? p.campos : {}).slice(0, 20)
                    .map(([k, x]) => [linha(k, 60), linha(x, 300)]).filter(([k]) => k));
                return { tipo: t, url, metodo: p.metodo === 'POST' ? 'POST' : 'GET', campos, guardar_em: variavel(p.guardar_em) || 'pagina' };
            }
            if (t === 'extrair') {
                const de = variavel(p.de) || 'pagina';
                const inicio = linha(p.inicio, 200); const fim = linha(p.fim, 200);
                if (!inicio) throw new InvalidoAutomacao(`${n}: diga o texto que vem antes do trecho.`);
                return { tipo: t, de, inicio, fim, guardar_em: variavel(p.guardar_em) || 'trecho' };
            }
            if (t === 'resultado') {
                const texto = txt(p.texto, 4000);
                if (/\{\{\s*cofre\./.test(texto)) throw new InvalidoAutomacao(`${n}: o resultado não pode levar credencial do cofre.`);
                return { tipo: t, texto: texto || '{{trecho}}' };
            }
        }
        const obrig = (v: string, o: string) => { if (!v) throw new InvalidoAutomacao(`${n}: diga ${o}.`); return v; };
        if (t === 'listar' || t === 'criar_pasta') return { tipo: t, pasta: obrig(caminho(p.pasta), 'a pasta') };
        if (t === 'ler') return { tipo: t, arquivo: obrig(caminho(p.arquivo), 'o arquivo') };
        if (t === 'mover') return { tipo: t, de: obrig(caminho(p.de), 'o arquivo de origem'), para: obrig(caminho(p.para), 'a pasta de destino') };
        const novo = linha(p.novo_nome, 200);
        if (!novo || /[\\/]/.test(novo)) throw new InvalidoAutomacao(`${n}: o novo nome é obrigatório e não leva barra.`);
        return { tipo: t, arquivo: obrig(caminho(p.arquivo), 'o arquivo'), novo_nome: novo };
    });
    if (!passos.length) throw new InvalidoAutomacao('O script precisa de ao menos um passo.');
    const abre = passos.some((p) => p.tipo === 'abrir');
    const dominios = abre ? [...new Set((Array.isArray(v?.dominios) ? v.dominios : []).map(dominio).filter(Boolean))].slice(0, 20) as string[] : [];
    if (abre && !dominios.length) throw new InvalidoAutomacao('Diga os domínios que o script pode abrir (um por linha).');
    // O domínio de cada endereço é fixo e da lista (o Conector de PC confere de novo; no servidor, buscarSeguro também).
    passos.forEach((p, i) => {
        if (p.tipo !== 'abrir') return;
        const host = /^https?:\/\/([^/?#]*)/i.exec(String(p.url))?.[1] || '';
        if (host.includes('{{')) throw new InvalidoAutomacao(`Passo ${i + 1}: o domínio do endereço não pode ter variável.`);
        if (!dominioPermitido(host.replace(/:\d+$/, ''), dominios)) throw new InvalidoAutomacao(`Passo ${i + 1}: o domínio ${host} não está na lista do script.`);
    });
    const entradas: Entrada[] = (Array.isArray(v?.entradas) ? v.entradas : []).slice(0, 10)
        .map((e: any) => ({ nome: variavel(e?.nome), rotulo: linha(e?.rotulo, 80), padrao: linha(e?.padrao, 300) }))
        .filter((e: Entrada) => e.nome).map((e: Entrada) => ({ ...e, rotulo: e.rotulo || e.nome }));
    return { tipo, passos, dominios, entradas };
}

/** Troca {{nome}} pelas variáveis; {{cofre.X}} só onde `cofre` foi passado (nunca no resultado). */
export function preencherModelo(t: string, vars: Record<string, string>, cofre?: Record<string, string>, manter = false): string {
    // manter: variáveis desconhecidas ficam como estão (p.ex. {{trecho}} de um script de PC, preenchido só no computador).
    return t.replace(/\{\{\s*(cofre\.)?([a-z][a-z0-9_]*)\s*\}\}/gi, (m, c, k) => (c ? (cofre && k in cofre ? cofre[k] : m) : (k in vars ? vars[k] : manter ? m : '')));
}
/** Passos de um script de PC com as entradas preenchidas (valor dado ou padrão); {{trecho}} e afins ficam para o computador. */
export function passosPC(v: VersaoScript, entradas: Record<string, string>): Passo[] {
    const vals = Object.fromEntries(v.entradas.map((e) => [e.nome, JSON.stringify(String(entradas[e.nome] ?? e.padrao)).slice(1, -1)]));
    return versaoLimpa({ ...v, passos: JSON.parse(preencherModelo(JSON.stringify(v.passos), vals, undefined, true)) }).passos;
}
/** Credenciais do cofre que o script usa. */
export const credenciaisUsadas = (v: VersaoScript) => [...new Set(JSON.stringify(v.passos).match(/\{\{\s*cofre\.([a-z][a-z0-9_]*)\s*\}\}/gi)?.map((m) => m.replace(/[{}\s]/g, '').slice(6)) || [])];

/** Trecho entre dois marcadores (sem diferenciar maiúsculas); sem fim, até 2.000 caracteres. */
export function extrairEntre(texto: string, inicio: string, fim: string): string {
    const baixo = texto.toLowerCase();
    const i = baixo.indexOf(inicio.toLowerCase());
    if (i < 0) return '';
    const de = i + inicio.length;
    const f = fim ? baixo.indexOf(fim.toLowerCase(), de) : -1;
    return texto.slice(de, f >= 0 ? f : de + 2000).trim();
}

export const nomeCofre = (v: unknown) => (/^[a-z][a-z0-9_]{0,30}$/.test(String(v || '')) ? String(v) : '');

// ---------------------------------------------------------------- Conector de PC

/** Política do dono por tipo de passo que altera: "perguntar" (padrão) ou "sempre". Ler e listar não pedem. */
export function politicaLimpa(v: any): Record<string, 'perguntar' | 'sempre'> {
    return Object.fromEntries([...PASSOS_PC_ALTERAM].map((t) => [t, v?.[t] === 'sempre' ? 'sempre' : 'perguntar']));
}
export const precisaAprovar = (passos: Passo[], politica: Record<string, string>) => passos.some((p) => PASSOS_PC_ALTERAM.has(p.tipo) && politica[p.tipo] !== 'sempre');
export const SITUACOES_COMANDO = ['aguardando', 'na_fila', 'executando', 'concluido', 'falhou', 'cancelado', 'recusado'] as const;
/** Código de pareamento: 8 caracteres sem letras ambíguas, válido por 10 minutos. */
export const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PRAZO_CODIGO_MS = 10 * 60_000;
export const VALIDADE_COMANDO_MS = 15 * 60_000;

/** Assinatura do comando ao Conector de PC: HMAC-SHA256 com o hash do token (o conector, que tem o token, calcula o mesmo). */
export function assinarComando(tokenHash: string, c: { id: string; passos: Passo[]; dominios: string[]; expira_em: number }): string {
    return createHmac('sha256', tokenHash).update(JSON.stringify({ id: c.id, passos: c.passos, dominios: c.dominios, expira_em: c.expira_em })).digest('hex');
}
