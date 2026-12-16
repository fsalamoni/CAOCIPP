// ============================================================================
// Entrada do SIM (docs/ENTRADA_SIM.md): leitura da lista de Tarefas e dos PGEAs
// do SIM (MPRS) e proposta de nova Consulta ou novo Expediente.
// ----------------------------------------------------------------------------
// A extensão do navegador (ou a própria pessoa, colando/enviando o PDF) entrega
// só TEXTO lido com o login dela no SIM; daqui sai a proposta, por regra:
//   - lerTarefas: lista de tarefas (nº do PGEA, descrição, origem, grupo,
//     escaninho, "Desde");
//   - classificar: consulta ou expediente (escaninho > descrição > documento);
//   - proporCampos: consulente, local dos fatos, data de entrada, matéria e
//     objeto, cada um com certeza e o trecho de onde saiu.
// Nada é gravado sem a pessoa revisar no formulário normal do cadastro.
// Módulo puro (sem Firestore, sem rede): roda nos testes e no servidor.
// ============================================================================

import { MUNICIPIOS_RS } from './municipiosRS';

export type Certeza = 'certo' | 'provavel' | 'conferir';
export type TipoRegistro = 'consulta' | 'expediente';

export interface Campo { valor: string; certeza: Certeza; trecho: string }

export interface RegraMateria { categoria: string; subcategoria: string; palavras: string[] }

export interface EscolhaModelo { provedor: string; modelo: string }

export interface SimConfig {
    /** O órgão usa a entrada do SIM (o admin liga). */
    ativo: boolean;
    /** Página da lista de tarefas do SIM. */
    listaUrl: string;
    /** Página de um procedimento; {numero} vira o nº do PGEA. */
    procedimentoUrl: string;
    /** Documentos dos eventos que a extensão baixa (com o login da pessoa) e lê. */
    documentos: {
        /** Nomes de documento que não dizem o pedido (encaminhamento, capa, conversão…). */
        ignorar: string[];
        /** Quantos documentos por PGEA, do evento mais antigo para o mais novo. */
        max: number;
        /** Páginas lidas de cada PDF (a cópia integral pode ter centenas). */
        maxPaginas: number;
    };
    /** Evento cuja data vale como entrada no órgão quando a tarefa não traz o "Desde". */
    eventoEntrada: string;
    /** Só tarefas destes grupos do SIM (vazio = todos). */
    grupos: string[];
    /** Escaninhos do SIM que já dizem o tipo, e os que ficam fora desta entrada. */
    escaninhos: { consulta: string[]; expediente: string[]; fora: string[] };
    /** Palavras que indicam consulta ou expediente (descrição da tarefa e documento). */
    palavras: { consulta: string[]; expediente: string[] };
    /** Matéria da consulta: categoria/subcategoria do órgão e as palavras de cada uma. */
    materias: RegraMateria[];
    /** Valor do campo "Sistema" nos expedientes que vêm daqui. */
    sistemaExpediente: string;
    /** Quanto do texto do PGEA entra na análise (caracteres). */
    maxCaracteres: number;
    /** Segundos entre um PGEA e outro na leitura pela extensão. */
    intervaloSegundos: number;
    /**
     * Paciência com o SIM lento (segundos): a lista só é dada por completa depois desse tempo sem PGEA novo;
     * a página do PGEA, depois de parada por um terço dele (mínimo 3 s).
     */
    esperaSegundos: number;
    /** IA do órgão como segunda opinião (Laboratório), só se a IA do órgão estiver ligada. */
    ia: { ativo: boolean; modelos: EscolhaModelo[] };
}

// Padrão do CAOCIPP; cada órgão ajusta no Painel Administrativo › Computadores do órgão › Entrada do SIM e pode exportar/importar.
export const SIM_PADRAO: SimConfig = {
    ativo: false,
    listaUrl: 'https://sistemas.mp.rs.gov.br/sim/tarefas/listaTarefas2.xhtml',
    procedimentoUrl: 'https://sistemas.mp.rs.gov.br/sim-adm/procedimentos/procedimento.xhtml?procedimentoId={numero}',
    documentos: {
        ignorar: ['Encaminhamento', 'Conversão em PGEA', 'Alteração de Classificação', 'Capa', 'Certidão', 'Despacho de distribuição'],
        max: 3,
        maxPaginas: 30,
    },
    eventoEntrada: 'Encaminhamento a Órgão Interno',
    grupos: [],
    escaninhos: { consulta: ['1. Consultas'], expediente: [], fora: ['4. Parcerias'] },
    palavras: {
        consulta: [
            'solicitação de parecer', 'solicitacao de parecer', 'pedido de parecer', 'parecer', 'consulta', 'orientação',
            'orientacao', 'dúvida', 'duvida', 'questionamento', 'esclarecimento', 'pedido de análise', 'análise jurídica',
            'apoio técnico', 'apoio jurídico', 'manifestação do cao', 'subsídio', 'subsidio', 'material de apoio',
            'modelo de peça', 'minuta',
        ],
        expediente: [
            'acompanhamento', 'ofício', 'oficio', 'convite', 'evento', 'reunião', 'reuniao', 'divulgação', 'divulgacao',
            'cadastro', 'planejamento', 'relatório', 'relatorio', 'ciência', 'ciencia', 'para conhecimento', 'informação',
            'comunicação', 'comunicacao', 'destinação de bens', 'destinacao de bens', 'projeto', 'campanha', 'capacitação',
        ],
    },
    materias: [
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'ACP / TAC / FRBL', palavras: ['ação civil pública', 'termo de ajustamento', 'ajustamento de conduta', 'frbl', 'inquérito civil'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Licitações', palavras: ['licitação', 'licitacao', 'pregão', 'concorrência', 'dispensa de licitação', 'inexigibilidade', 'contrato administrativo', 'lei 14.133'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Improbidade Administrativa', palavras: ['improbidade', 'lei 8.429', 'enriquecimento ilícito', 'dano ao erário'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'ANPC', palavras: ['acordo de não persecução cível', 'anpc'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Concurso Público', palavras: ['concurso público', 'processo seletivo', 'nomeação de aprovados'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Agentes Públicos', palavras: ['servidor público', 'cargo em comissão', 'cargos em comissão', 'nepotismo', 'acumulação de cargos', 'remuneração', 'subsídio dos vereadores', 'diárias'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Emendas Parlamentares', palavras: ['emenda parlamentar', 'emendas parlamentares', 'emenda pix', 'transferência especial'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Publicidade (Promoção Pessoal)', palavras: ['promoção pessoal', 'publicidade institucional', 'publicidade oficial'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Bens Públicos', palavras: ['bem público', 'bens públicos', 'imóvel público', 'doação de imóvel', 'cessão de uso', 'permissão de uso'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Serviço Público', palavras: ['serviço público', 'concessão de serviço', 'transporte coletivo', 'saneamento'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Procuradoria Municipal', palavras: ['procuradoria municipal', 'procurador do município', 'procurador municipal'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Anticorrupção', palavras: ['lei anticorrupção', 'lei 12.846', 'acordo de leniência'] },
        { categoria: 'Proteção da moralidade e do patrimônio público', subcategoria: 'Controle da Administração Pública', palavras: ['tribunal de contas', 'controle interno', 'prestação de contas', 'portal da transparência', 'transparência'] },
        { categoria: 'Cível', subcategoria: 'Registros Públicos', palavras: ['registro civil', 'registro de imóveis', 'retificação de registro', 'cartório', 'registros públicos'] },
        { categoria: 'Cível', subcategoria: 'Família', palavras: ['alimentos', 'guarda', 'filiação', 'paternidade', 'exame de dna', 'divórcio', 'curatela', 'interdição'] },
        { categoria: 'Cível', subcategoria: 'Sucessões', palavras: ['inventário', 'herança', 'sucessão', 'testamento'] },
        { categoria: 'Cível', subcategoria: 'Contratos', palavras: ['contrato de locação', 'contrato particular', 'compra e venda'] },
        { categoria: 'Processual', subcategoria: 'Processo Civil', palavras: ['código de processo civil', 'cpc', 'competência', 'prescrição', 'intervenção do ministério público'] },
        { categoria: 'Recuperação judicial e falência', subcategoria: '', palavras: ['recuperação judicial', 'falência', 'massa falida'] },
    ],
    sistemaExpediente: 'SIM',
    maxCaracteres: 60_000,
    intervaloSegundos: 3,
    esperaSegundos: 15,
    ia: { ativo: false, modelos: [] },
};

export const LIMITES = Object.freeze({ lista: 40, palavra: 120, materias: 80, palavrasPorMateria: 40, texto: 400_000, modelos: 3 });

const str = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const lista = (v: unknown, padrao: string[], max: number = LIMITES.lista) => (Array.isArray(v)
    ? [...new Set(v.map((x) => str(x, LIMITES.palavra)).filter(Boolean))].slice(0, max)
    : [...padrao]);

/** Endereço do SIM: só https. Fora disso, o padrão. */
export function urlValida(v: unknown, padrao: string, comNumero = false): string {
    const s = str(v, 400);
    try {
        const u = new URL(s.replace('{numero}', '0'));
        if (u.protocol !== 'https:') return padrao;
        if (comNumero && !s.includes('{numero}')) return padrao;
        return s;
    } catch {
        return padrao;
    }
}

const escolha = (v: unknown): EscolhaModelo | null => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const provedor = str(o.provedor, 60);
    const modelo = str(o.modelo, 200);
    return provedor && modelo ? { provedor, modelo } : null;
};

/** Configuração gravada (ou importada de outro órgão), limpa e completa. */
export function configSim(v: unknown): SimConfig {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, any>;
    const P = SIM_PADRAO;
    const esc = (o.escaninhos && typeof o.escaninhos === 'object') ? o.escaninhos : {};
    const pal = (o.palavras && typeof o.palavras === 'object') ? o.palavras : {};
    const ia = (o.ia && typeof o.ia === 'object') ? o.ia : {};
    const vistos = new Set<string>();
    const modelos = (Array.isArray(ia.modelos) ? ia.modelos : []).map(escolha)
        .filter((m: EscolhaModelo | null): m is EscolhaModelo => !!m && !vistos.has(`${m.provedor}::${m.modelo}`) && !!vistos.add(`${m.provedor}::${m.modelo}`))
        .slice(0, LIMITES.modelos);
    const materias = Array.isArray(o.materias)
        ? o.materias.map((m: any) => ({
            categoria: str(m?.categoria, LIMITES.palavra),
            subcategoria: str(m?.subcategoria, LIMITES.palavra),
            palavras: lista(m?.palavras, [], LIMITES.palavrasPorMateria),
        })).filter((m: RegraMateria) => m.categoria && m.palavras.length).slice(0, LIMITES.materias)
        : P.materias.map((m) => ({ ...m, palavras: [...m.palavras] }));
    const num = (x: unknown, min: number, max: number, padrao: number) => {
        const n = Number(x);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
    };
    return {
        ativo: o.ativo === true,
        listaUrl: urlValida(o.listaUrl, P.listaUrl),
        procedimentoUrl: urlValida(o.procedimentoUrl, P.procedimentoUrl, true),
        documentos: {
            ignorar: lista(o.documentos?.ignorar, P.documentos.ignorar),
            max: num(o.documentos?.max, 0, 10, P.documentos.max),
            maxPaginas: num(o.documentos?.maxPaginas, 1, 300, P.documentos.maxPaginas),
        },
        eventoEntrada: str(o.eventoEntrada ?? P.eventoEntrada, LIMITES.palavra),
        grupos: lista(o.grupos, P.grupos),
        escaninhos: {
            consulta: lista(esc.consulta, P.escaninhos.consulta),
            expediente: lista(esc.expediente, P.escaninhos.expediente),
            fora: lista(esc.fora, P.escaninhos.fora),
        },
        palavras: {
            consulta: lista(pal.consulta, P.palavras.consulta, 200),
            expediente: lista(pal.expediente, P.palavras.expediente, 200),
        },
        materias,
        sistemaExpediente: str(o.sistemaExpediente ?? P.sistemaExpediente, 60),
        maxCaracteres: num(o.maxCaracteres, 5_000, 200_000, P.maxCaracteres),
        intervaloSegundos: num(o.intervaloSegundos, 1, 60, P.intervaloSegundos),
        esperaSegundos: num(o.esperaSegundos, 5, 60, P.esperaSegundos),
        ia: { ativo: ia.ativo === true && modelos.length > 0, modelos },
    };
}

/** O que vai num arquivo para outro órgão: tudo, menos o liga/desliga e os modelos de IA (que são do órgão). */
export function paraExportar(c: SimConfig) {
    const { ativo: _a, ia: _i, ...resto } = c;
    return { formato: 'sigo-entrada-sim', versao: 1, config: resto };
}

/** Arquivo exportado (de qualquer órgão) aplicado sobre a configuração atual: mantém liga/desliga e IA daqui. */
export function deArquivo(arquivo: unknown, atual: SimConfig): SimConfig {
    const a = (arquivo && typeof arquivo === 'object' ? arquivo : {}) as Record<string, any>;
    if (a.formato !== 'sigo-entrada-sim' || !a.config || typeof a.config !== 'object') {
        throw new Error('O arquivo não é uma configuração da Entrada do SIM exportada pelo SIGO.');
    }
    return configSim({ ...a.config, ativo: atual.ativo, ia: atual.ia });
}

// Matérias padrão do formulário da Consulta (espelho de src/components/organization/MatterCategorySelect.jsx).
export const MATERIAS_PADRAO: Record<string, string[]> = {
    'Proteção da moralidade e do patrimônio público': [
        'ACP / TAC / FRBL', 'Agentes Públicos', 'ANPC', 'Anticorrupção', 'Bens Públicos', 'Concurso Público',
        'Controle da Administração Pública', 'Emendas Parlamentares', 'Improbidade Administrativa',
        'Intervenção do Ministério Público', 'Licitações', 'Publicidade (Promoção Pessoal)', 'Procuradoria Municipal',
        'Serviço Público', 'Outros (moralidade e patrimônio público)',
    ],
    'Cível': ['Contratos', 'Família', 'Registros Públicos', 'Sucessões', 'Outros (cível)'],
    'Processual': ['Processo Civil', 'Processo Administrativo'],
    'Recuperação judicial e falência': [],
    'Matéria de outro CAO': [],
};

/** Matérias que o formulário da Consulta deste órgão aceita (as próprias, se o órgão personalizou). */
export function materiasDoOrgao(org: Record<string, any> | undefined | null): Record<string, string[]> {
    const ms = org?.matterSettings;
    if (!ms?.custom) return MATERIAS_PADRAO;
    const out: Record<string, string[]> = {};
    for (const cat of Array.isArray(ms.categories) ? ms.categories : []) {
        const k = str(cat, 200);
        if (k) out[k] = (Array.isArray(ms.subcategories?.[cat]) ? ms.subcategories[cat] : []).map((s: unknown) => str(s, 200)).filter(Boolean);
    }
    return out;
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

export const normalizar = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "00775.002.936/2026" e variações (com ou sem zeros, pontos). */
const RE_NUMERO = /\b(\d{3,5}\.\d{3}\.\d{3}\/\d{4})\b/;

/** Ocorrências da expressão no texto normalizado, começando no início de uma palavra ("parecer" conta em "pareceres"). */
function conta(textoNorm: string, palavra: string): number {
    const p = normalizar(palavra).trim();
    if (!p) return 0;
    const re = new RegExp(`(?<![a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g');
    return (textoNorm.match(re) || []).length;
}

/** Trecho em volta da primeira ocorrência (para a pessoa ver de onde saiu). */
function trechoEmVolta(texto: string, palavra: string, raio = 160): string {
    const i = normalizar(texto).indexOf(normalizar(palavra));
    if (i < 0) return '';
    return texto.slice(Math.max(0, i - raio), i + palavra.length + raio).replace(/\s+/g, ' ').trim();
}

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'à', 'ao', 'na', 'no', 'para', 'por', 'com']);
// O SIM escreve tudo em maiúsculas: não dá para saber o que é sigla, então só estas ficam.
const SIGLAS = new Set(['CAO', 'CAOCIPP', 'CAOCÍVEL', 'MP', 'MPRS', 'PGJ', 'TJ', 'TJRS', 'TCE', 'RS', 'PP', 'IC', 'PA', 'PGEA', 'SIM', 'GAECO', 'CNJ', 'CNMP']);
/** "PROMOTORIA DE JUSTIÇA DE FREDERICO WESTPHALEN" → "Promotoria de Justiça de Frederico Westphalen". */
export function tituloInstitucional(s: string): string {
    // Já escrito com maiúsculas e minúsculas: fica como veio (siglas como "CGU" e "TCE/RS" se mantêm).
    const letras = str(s, 300).replace(/[^\p{L}]/gu, '');
    if (letras && letras !== letras.toLocaleUpperCase('pt-BR')) return str(s, 300);
    return str(s, 300).split(' ').map((w, i) => {
        const nu = w.replace(/[^\p{L}]/gu, '');
        if (nu && SIGLAS.has(nu.toLocaleUpperCase('pt-BR')) && nu === nu.toLocaleUpperCase('pt-BR')) return w;
        const l = w.toLocaleLowerCase('pt-BR');
        if (i > 0 && MINUSCULAS.has(l)) return l;
        return l.replace(/(^|[-/(])(\p{L})/gu, (_m, a, b) => a + b.toLocaleUpperCase('pt-BR'));
    }).join(' ');
}

// ---------------------------------------------------------------------------
// Lista de tarefas
// ---------------------------------------------------------------------------

export interface Tarefa {
    numero: string;
    descricao: string;
    tarefa: string;
    origem: string;
    grupo: string;
    escaninho: string;
    /** AAAA-MM-DD do "Desde dd/mm/aa". */
    desde: string;
    situacao: string;
}

/** dd/mm/aa ou dd/mm/aaaa → AAAA-MM-DD (data que existe). */
export function dataBr(s: string): string {
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
    if (!m) return '';
    let a = Number(m[3]);
    if (m[3].length === 2) a += 2000;
    const d = new Date(Date.UTC(a, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCFullYear() === a && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[1])
        ? d.toISOString().slice(0, 10) : '';
}

/**
 * Lista de tarefas a partir do TEXTO da página (o que se vê; independe do HTML do SIM).
 * Cada tarefa: [tipo da tarefa] / "NNNNN.NNN.NNN/AAAA — descrição" / origem / "Grupo: X" /
 * [escaninho] / situação / "Desde dd/mm/aa". O mesmo PGEA em duas tarefas vale uma vez (a mais antiga).
 */
export function lerTarefas(texto: string): Tarefa[] {
    const linhas = String(texto || '').slice(0, LIMITES.texto).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const inicios: number[] = [];
    linhas.forEach((l, i) => { if (new RegExp(`^${RE_NUMERO.source}\\s*(?:[—–-]|$)`).test(l)) inicios.push(i); });
    const porNumero = new Map<string, Tarefa>();
    inicios.forEach((ini, k) => {
        const prox = k + 1 < inicios.length ? inicios[k + 1] - 1 : linhas.length; // a linha antes do próximo nº é o tipo da próxima tarefa
        const m = new RegExp(`^${RE_NUMERO.source}\\s*[—–-]?\\s*(.*)$`).exec(linhas[ini])!;
        const bloco = linhas.slice(ini + 1, Math.max(ini + 1, prox));
        const tipoLinha = ini > 0 && !/^grupo:/i.test(linhas[ini - 1]) ? linhas[ini - 1] : '';
        const iGrupo = bloco.findIndex((l) => /^grupo\s*:/i.test(l));
        const iDesde = bloco.findIndex((l) => /^desde\b/i.test(l) || /\bdesde\s+\d{1,2}\/\d{1,2}\/\d{2,4}/i.test(l));
        const origem = iGrupo > 0 ? bloco.slice(0, iGrupo).join(' ') : (iGrupo < 0 ? (bloco[0] || '') : '');
        let escaninho = '';
        let situacao = '';
        if (iGrupo >= 0) {
            const fim = iDesde > iGrupo ? iDesde : Math.min(bloco.length, iGrupo + 3);
            const meio = bloco.slice(iGrupo + 1, fim);
            // Situação ("Pendente") fica logo antes do "Desde"; o que sobra entre o grupo e ela é o escaninho.
            if (iDesde > iGrupo && meio.length) situacao = meio.pop() || '';
            escaninho = meio.filter((l) => l.length <= 80).join(' / ');
        }
        const desdeLinha = iDesde >= 0 ? bloco[iDesde] : '';
        const t: Tarefa = {
            numero: m[1],
            descricao: str(m[2], 400),
            tarefa: str(tipoLinha, 120),
            origem: str(origem, 300),
            grupo: iGrupo >= 0 ? str(bloco[iGrupo].replace(/^grupo\s*:\s*/i, ''), 200) : '',
            escaninho: str(escaninho, 200),
            desde: dataBr(desdeLinha),
            situacao: str(situacao || (/pendente/i.test(desdeLinha) ? 'Pendente' : ''), 60),
        };
        const antes = porNumero.get(t.numero);
        if (!antes || (t.desde && (!antes.desde || t.desde < antes.desde))) porNumero.set(t.numero, antes ? { ...t, descricao: t.descricao || antes.descricao } : t);
    });
    return [...porNumero.values()];
}

const mesmoNome = (a: string, b: string) => normalizar(a).replace(/\s+/g, ' ').trim() === normalizar(b).replace(/\s+/g, ' ').trim();

/** Fica de fora: grupo que o órgão não acompanha ou escaninho marcado como "fora". */
export function foraDaEntrada(t: Tarefa, c: SimConfig): string {
    if (c.grupos.length && !c.grupos.some((g) => mesmoNome(g, t.grupo))) return `Grupo ${t.grupo || '(sem grupo)'} não está na lista do órgão.`;
    const esc = c.escaninhos.fora.find((e) => t.escaninho && normalizar(t.escaninho).includes(normalizar(e)));
    return esc ? `Escaninho "${esc}" fica fora da entrada.` : '';
}

// ---------------------------------------------------------------------------
// Classificação: consulta ou expediente
// ---------------------------------------------------------------------------

export interface Classificacao { tipo: TipoRegistro | ''; certeza: Certeza; motivo: string; trecho: string }

/**
 * Escaninho com tipo → certo. Senão, palavras na descrição da tarefa (pesam 3) e no documento
 * (pesam 1): só descrição decide → provável; só documento → a conferir; empate ou nada → a conferir.
 */
export function classificar(t: Pick<Tarefa, 'descricao' | 'escaninho'>, textoDoc: string, c: SimConfig): Classificacao {
    for (const tipo of ['consulta', 'expediente'] as const) {
        const e = c.escaninhos[tipo].find((x) => t.escaninho && normalizar(t.escaninho).includes(normalizar(x)));
        if (e) return { tipo, certeza: 'certo', motivo: `Está no escaninho "${e}" do SIM.`, trecho: t.escaninho };
    }
    const desc = normalizar(t.descricao);
    const doc = normalizar(String(textoDoc || '').slice(0, c.maxCaracteres));
    const placar = (tipo: TipoRegistro) => {
        let d = 0; let x = 0; let pal = '';
        for (const p of c.palavras[tipo]) {
            const nd = conta(desc, p); const nx = conta(doc, p);
            if ((nd || nx) && !pal) pal = p;
            d += nd; x += Math.min(nx, 5);
        }
        return { d, x, total: d * 3 + x, pal };
    };
    const pc = placar('consulta'); const pe = placar('expediente');
    if (pc.total === pe.total) {
        return { tipo: '', certeza: 'conferir', motivo: pc.total ? 'As palavras de consulta e de expediente empataram.' : 'Nenhuma palavra de consulta ou expediente apareceu.', trecho: str(t.descricao, 400) };
    }
    const [tipo, v, o] = pc.total > pe.total ? ['consulta' as const, pc, pe] : ['expediente' as const, pe, pc];
    // Provável só quando a descrição da tarefa decide e a vantagem é clara (o dobro); o resto, a conferir.
    const naDescricao = v.d > o.d;
    return {
        tipo,
        certeza: naDescricao && v.total >= 2 * Math.max(1, o.total) ? 'provavel' : 'conferir',
        motivo: `${naDescricao ? 'Descrição da tarefa' : 'Texto do PGEA'} fala em "${v.pal}" (${v.total} pontos contra ${o.total}).`,
        trecho: naDescricao ? str(t.descricao, 400) : trechoEmVolta(String(textoDoc || ''), v.pal),
    };
}

// ---------------------------------------------------------------------------
// Página do procedimento (procedimento.xhtml), pelo HTML que a extensão entrega
// ---------------------------------------------------------------------------
// Conferido numa página real do SIM (14/12/2026): tabela de eventos com ids
// "tabView:eventoTable:N:outDataEvento | outDescricaoEvento | linkMovimentos |
// outNumeroOrdemEvento | lnkDownloadDocumento (href /sim-adm/download?docId=…)
// | outNomeDocumentoAnexado", sujeitos em "tabView:sujeitos:sujeitosTable:
// tablefield:N:nomeSujeitoOut" com o papel no input "…:N:tipoSujeito:combo",
// classe/assunto em "linkClasseAssunto". O visualizador das páginas é de outro
// endereço (mavendoc) e não é lido: o texto vem dos documentos baixados.

export interface EventoSim { ordem: string; data: string; descricao: string; movimento: string; documentos: Array<{ nome: string; href: string }> }
export interface ProcedimentoSim { titulo: string; classeAssunto: string; eventos: EventoSim[]; sujeitos: Array<{ nome: string; tipo: string }> }

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const desfazerEntidades = (s: string) => String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
});
const textoDe = (s: string) => str(desfazerEntidades(String(s || '').replace(/<[^>]*>/g, ' ')), 2000);

/** Valores por índice de linha de um id "prefixo:N:sufixo" (conteúdo do elemento ou de um atributo). */
function porLinha(html: string, prefixo: string, sufixo: string, atributo?: string): Map<number, string[]> {
    const id = `${prefixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+):${sufixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
    const re = atributo
        ? new RegExp(`<[a-z]+[^>]*\\bid="${id}"[^>]*>`, 'gi')
        : new RegExp(`<([a-z]+)[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</\\1>`, 'gi');
    const out = new Map<number, string[]>();
    for (const m of html.matchAll(re)) {
        const i = Number(m[1 + (atributo ? 0 : 1)]);
        const v = atributo ? (new RegExp(`\\b${atributo}="([^"]*)"`, 'i').exec(m[0])?.[1] ?? '') : m[3];
        out.set(i, [...(out.get(i) || []), v]);
    }
    return out;
}

export function lerProcedimento(html: string): ProcedimentoSim {
    const h = String(html || '').slice(0, 3_000_000);
    const E = 'tabView:eventoTable';
    const datas = porLinha(h, E, 'outDataEvento');
    const descr = porLinha(h, E, 'pgDescricaoEvento');
    const movs = porLinha(h, E, 'linkMovimentos');
    const ordens = porLinha(h, E, 'outNumeroOrdemEvento');
    const hrefs = porLinha(h, E, 'lnkDownloadDocumento', 'href');
    const nomes = porLinha(h, E, 'outNomeDocumentoAnexado');
    const linhas = [...new Set([...datas.keys(), ...ordens.keys()])].sort((a, b) => a - b);
    const eventos: EventoSim[] = linhas.map((i) => ({
        ordem: textoDe(ordens.get(i)?.[0] || ''),
        data: dataBr(textoDe(datas.get(i)?.[0] || '')),
        descricao: textoDe(descr.get(i)?.[0] || ''),
        movimento: textoDe(movs.get(i)?.[0] || ''),
        documentos: (hrefs.get(i) || []).map((href, k) => ({ nome: textoDe(nomes.get(i)?.[k] || ''), href: desfazerEntidades(href) })).filter((d) => d.href),
    })).sort((a, b) => a.ordem.localeCompare(b.ordem));
    const S = 'tabView:sujeitos:sujeitosTable:tablefield';
    const sn = porLinha(h, S, 'nomeSujeitoOut');
    const st = porLinha(h, S, 'tipoSujeito:combo', 'value');
    const sujeitos = [...sn.keys()].sort((a, b) => a - b).map((i) => ({ nome: textoDe(sn.get(i)![0]), tipo: textoDe(st.get(i)?.[0] || '') })).filter((s) => s.nome);
    const titulo = desfazerEntidades(/id="[^"]*inTituloProcedimento[^"]*"[^>]*\bvalue="([^"]*)"/i.exec(h)?.[1]
        || /<title>\s*SIM\s*-\s*([^<]*)<\/title>/i.exec(h)?.[1] || '').trim();
    const classe = /id="[^"]*linkClasseAssunto"[^>]*>([\s\S]*?)<\/span>/i.exec(h)?.[1] || '';
    return { titulo: str(titulo, 400), classeAssunto: textoDe(classe), eventos, sujeitos };
}

/**
 * Documentos a baixar: do evento mais antigo ao mais novo, sem os da lista "ignorar", até `max`, e só
 * do mesmo endereço do SIM configurado (o servidor nunca manda a extensão a outro lugar).
 */
export function documentosParaLer(p: ProcedimentoSim, c: SimConfig): Array<{ nome: string; href: string; evento: string }> {
    let origem = '';
    try { origem = new URL(c.procedimentoUrl.replace('{numero}', '0')).origin; } catch { return []; }
    const out: Array<{ nome: string; href: string; evento: string }> = [];
    for (const e of p.eventos) {
        for (const d of e.documentos) {
            if (out.length >= c.documentos.max) return out;
            if (c.documentos.ignorar.some((x) => normalizar(d.nome).includes(normalizar(x)))) continue;
            let u: URL;
            try { u = new URL(d.href, origem); } catch { continue; }
            if (u.origin !== origem || !/\/download\b/i.test(u.pathname)) continue;
            out.push({ nome: d.nome, href: u.href, evento: `${e.ordem} ${e.movimento}`.trim() });
        }
    }
    return out;
}

// ---------------------------------------------------------------------------
// Campos da proposta
// ---------------------------------------------------------------------------

export interface Proposta {
    numero: string;
    tipo: Classificacao;
    campos: { consulente: Campo; local: Campo; entrada: Campo; materia_categoria: Campo; materia_subcategoria: Campo; objeto: Campo };
    /** Quanto do PGEA foi lido (caracteres) e se havia texto de documento. */
    lido: { caracteres: number; documento: boolean };
    avisos: string[];
}

const vazio = (trecho = ''): Campo => ({ valor: '', certeza: 'conferir', trecho });

/** Município do RS citado no trecho (o nome mais longo que casa, para "Santa Cruz do Sul" não virar "Santa Cruz"). */
export function municipioEm(s: string): string {
    // "Estado do Rio Grande do Sul" não é o município de Rio Grande.
    const n = ` ${normalizar(s).replace(/[^a-z0-9]+/g, ' ')} `.replace(/ rio grande do sul /g, ' ');
    let melhor = '';
    for (const m of MUNICIPIOS_RS) {
        const k = ` ${normalizar(m).replace(/[^a-z0-9]+/g, ' ')} `;
        if (k.length > melhor.length + 2 && n.includes(k)) melhor = m;
    }
    return melhor;
}

// Onde o documento costuma dizer o município dos fatos (mais forte primeiro).
const RE_LOCAL = [
    /\b(?:munic[íi]pio|prefeitura municipal|c[âa]mara (?:municipal|de vereadores)|poder executivo municipal|administra[çc][ãa]o municipal)\s+(?:de|do|da)\s+([A-ZÀ-Ý][\wÀ-ÿ' -]{2,60})/giu,
    /\b(?:promotoria de justi[çc]a(?: especializada| c[íi]vel| regional)?(?: de| da| do)?)\s+([A-ZÀ-Ý][\wÀ-ÿ' -]{2,60})/giu,
];

const RE_CONSULENTE = /\b(?:requerente|solicitante|consulente|[óo]rg[ãa]o de origem|origem|remetente)\s*:\s*([^\n;]{4,200})/iu;

/** Parágrafo do pedido: o que vem depois do vocativo ("Excelentíssimo... :") ou a frase com "solicit…/consult…". */
function paragrafoDoPedido(texto: string): string {
    const t = String(texto || '');
    const voc = /excelent[íi]ssim[oa]\(?a?\)?[^:\n]{0,120}:\s*/iu.exec(t);
    const base = voc ? t.slice(voc.index + voc[0].length) : t;
    const frases = base.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/u);
    const i = frases.findIndex((f) => /\b(solicit|consult|parecer|orienta|an[áa]lise|esclarec|d[úu]vida|encaminh)/iu.test(f));
    if (i < 0) return voc ? frases.slice(0, 2).join(' ') : '';
    return frases.slice(i, i + 2).join(' ');
}

/**
 * Proposta de cadastro a partir da tarefa (lista) e do texto do PGEA (páginas/abas/PDF).
 * `categorias`: matérias que o órgão aceita (as do formulário); regra com matéria fora delas é ignorada.
 */
export function proporCampos(
    t: Tarefa,
    textoDoc: string,
    c: SimConfig,
    categorias: Record<string, string[]>,
    proc: ProcedimentoSim | null = null
): Proposta {
    const cabecalho = proc ? [proc.titulo && `Título: ${proc.titulo}`, proc.classeAssunto && `Classe / assunto: ${proc.classeAssunto}`].filter(Boolean).join('\n') : '';
    const doc = [cabecalho, String(textoDoc || '')].filter(Boolean).join('\n').slice(0, c.maxCaracteres);
    const avisos: string[] = [];
    if (!String(textoDoc || '').trim()) avisos.push('Sem texto de documento do PGEA: a proposta saiu da lista de tarefas e da página do procedimento. Envie o PDF para completar.');
    if (String(textoDoc || '').length > c.maxCaracteres) avisos.push(`Foram lidos os primeiros ${c.maxCaracteres.toLocaleString('pt-BR')} caracteres do PGEA.`);
    const tipo = classificar(t, doc, c);

    // Consulente: sujeito "Requerente" do procedimento; "Requerente: …" no documento; senão a origem da tarefa.
    let consulente = vazio();
    const req = RE_CONSULENTE.exec(doc);
    const sujeito = proc?.sujeitos.find((s) => /requerente|solicitante|noticiante/i.test(s.tipo));
    if (sujeito) consulente = { valor: tituloInstitucional(sujeito.nome), certeza: 'certo', trecho: `Sujeito do PGEA: ${sujeito.nome} (${sujeito.tipo})` };
    else if (req) consulente = { valor: tituloInstitucional(req[1].replace(/[.;,]+$/, '')), certeza: 'certo', trecho: str(req[0], 300) };
    else if (t.origem) consulente = { valor: tituloInstitucional(t.origem.replace(/\.{3}$|…$/, '')), certeza: 'provavel', trecho: `Origem da tarefa no SIM: ${t.origem}` };

    // Local dos fatos: município citado com "Município de…", "Prefeitura…"; senão o da promotoria que pede.
    let local = vazio();
    for (const [k, re] of RE_LOCAL.entries()) {
        for (const fonte of [doc, `${t.descricao}\n${t.origem}\n${consulente.valor}`]) {
            re.lastIndex = 0;
            for (const m of fonte.matchAll(re)) {
                const mun = municipioEm(m[1]);
                if (mun) { local = { valor: mun, certeza: k === 0 && fonte === doc ? 'certo' : 'provavel', trecho: str(m[0], 300) }; break; }
            }
            if (local.valor) break;
        }
        if (local.valor) break;
    }
    if (!local.valor) {
        const mun = municipioEm(`${t.origem} ${t.descricao}`);
        if (mun) local = { valor: mun, certeza: 'conferir', trecho: `${t.descricao} — ${t.origem}` };
    }

    // Data de entrada no órgão: o "Desde" da tarefa (quando chegou ao grupo).
    // Sem ele, a data do evento de entrada configurado (o mais recente) ou a do último evento.
    const br = (d: string) => d.split('-').reverse().join('/');
    const evEntrada = proc && c.eventoEntrada
        ? [...proc.eventos].reverse().find((e) => e.data && normalizar(`${e.movimento} ${e.descricao}`).includes(normalizar(c.eventoEntrada)))
        : undefined;
    const ultimo = proc ? [...proc.eventos].reverse().find((e) => e.data) : undefined;
    const entrada: Campo = t.desde
        ? { valor: t.desde, certeza: 'provavel', trecho: `Tarefa pendente desde ${br(t.desde)} no SIM.` }
        : evEntrada ? { valor: evEntrada.data, certeza: 'provavel', trecho: `Evento ${evEntrada.ordem}: ${evEntrada.movimento || evEntrada.descricao} em ${br(evEntrada.data)}.` }
            : ultimo ? { valor: ultimo.data, certeza: 'conferir', trecho: `Último evento (${ultimo.ordem}) em ${br(ultimo.data)}.` }
                : vazio();

    // Matéria: regra com mais palavras (descrição pesa 3), só entre as matérias do órgão.
    const descN = normalizar(t.descricao);
    const docN = normalizar(doc);
    let melhor: { r: RegraMateria; pontos: number; pal: string; naDesc: boolean } | null = null;
    for (const r of c.materias) {
        const subs = categorias[r.categoria];
        if (!subs || (r.subcategoria && subs.length && !subs.includes(r.subcategoria))) continue;
        let pontos = 0; let pal = ''; let naDesc = false;
        for (const p of r.palavras) {
            const d = conta(descN, p); const x = Math.min(conta(docN, p), 5);
            if ((d || x) && !pal) { pal = p; naDesc = d > 0; }
            pontos += d * 3 + x;
        }
        if (pontos && (!melhor || pontos > melhor.pontos)) melhor = { r, pontos, pal, naDesc };
    }
    const trechoMat = melhor ? (melhor.naDesc ? t.descricao : trechoEmVolta(doc, melhor.pal)) : '';
    const certezaMat: Certeza = melhor && melhor.pontos >= 3 ? 'provavel' : 'conferir';
    const materia_categoria: Campo = melhor ? { valor: melhor.r.categoria, certeza: certezaMat, trecho: str(trechoMat, 400) } : vazio();
    const materia_subcategoria: Campo = melhor && melhor.r.subcategoria ? { valor: melhor.r.subcategoria, certeza: certezaMat, trecho: str(trechoMat, 400) } : vazio();

    // Objeto: a descrição da tarefa (sem cortes do SIM) e, havendo, a frase do pedido no documento.
    const pedido = str(paragrafoDoPedido(String(textoDoc || '').slice(0, c.maxCaracteres)), 900);
    const descLimpa = t.descricao.replace(/\s*(\.{3}|…)$/, '');
    const objeto: Campo = pedido
        ? { valor: str(`${descLimpa}. ${pedido}`, 1200), certeza: 'conferir', trecho: pedido }
        : { valor: descLimpa, certeza: 'conferir', trecho: t.descricao };
    if (/(\.{3}|…)$/.test(t.descricao)) avisos.push('A descrição veio cortada na lista do SIM.');

    return {
        numero: t.numero,
        tipo,
        campos: { consulente, local, entrada, materia_categoria, materia_subcategoria, objeto },
        lido: { caracteres: Math.min(String(textoDoc || '').length, c.maxCaracteres), documento: !!String(textoDoc || '').trim() },
        avisos,
    };
}

// ---------------------------------------------------------------------------
// IA (segunda opinião): pedido e leitura da resposta
// ---------------------------------------------------------------------------

export const SISTEMA_IA = [
    'Você ajuda um Centro de Apoio Operacional do Ministério Público a cadastrar pedidos que chegam pelo SIM (PGEA).',
    'Decida se o PGEA é CONSULTA (pede parecer, orientação, análise, resposta a dúvida ou material de apoio ao Centro de Apoio) ou EXPEDIENTE (demanda executiva, comunicação, acompanhamento, convite, ofício, providência administrativa, sem pergunta a responder).',
    'Use SOMENTE o texto dado. Não invente. Campo que o texto não sustenta: valor vazio.',
    'Marcas como [NOME_1] ou [CPF_1] substituem dados pessoais: mantenha-as como estão.',
    'Responda só com JSON: {"tipo":"consulta|expediente","consulente":"órgão que pede (ex.: Promotoria de Justiça de X)","local":"município do RS onde ocorreram os fatos","materia_categoria":"um valor da lista","materia_subcategoria":"um valor da lista ou vazio","objeto":"uma ou duas frases com o que se pede ao Centro de Apoio","motivo":"frase curta citando o texto"}.',
].join('\n');

export function pedidoIA(t: Tarefa, textoDoc: string, categorias: Record<string, string[]>, max = 24_000): string {
    const mats = Object.entries(categorias).map(([cat, subs]) => `- ${cat}${subs.length ? `: ${subs.join(' | ')}` : ''}`).join('\n');
    return [
        `PGEA ${t.numero}. Descrição da tarefa no SIM: ${t.descricao || '-'}`,
        `Origem no SIM: ${t.origem || '-'}`,
        `Matérias aceitas (categoria: subcategorias):\n${mats}`,
        `Texto do PGEA (pode estar cortado):\n"""\n${String(textoDoc || '').slice(0, max)}\n"""`,
    ].join('\n\n');
}

export interface SugestaoIA {
    tipo: TipoRegistro | ''; consulente: string; local: string;
    materia_categoria: string; materia_subcategoria: string; objeto: string; motivo: string;
}

/** Resposta do modelo, validada: tipo e matéria só das listas, local só município do RS. O resto cai fora. */
export function lerRespostaIA(resposta: string, categorias: Record<string, string[]>): SugestaoIA {
    const ini = resposta.indexOf('{');
    const fim = resposta.lastIndexOf('}');
    let o: Record<string, any> = {};
    try { o = ini >= 0 && fim > ini ? JSON.parse(resposta.slice(ini, fim + 1)) : {}; } catch { o = {}; }
    const tipo = ['consulta', 'expediente'].includes(normalizar(o.tipo)) ? normalizar(o.tipo) as TipoRegistro : '';
    const cat = Object.keys(categorias).find((k) => mesmoNome(k, str(o.materia_categoria, 200))) || '';
    const sub = cat ? (categorias[cat].find((s) => mesmoNome(s, str(o.materia_subcategoria, 200))) || '') : '';
    const local = municipioEm(str(o.local, 120));
    return {
        tipo,
        consulente: str(o.consulente, 200),
        local: local && mesmoNome(local, str(o.local, 120)) ? local : '',
        materia_categoria: cat,
        materia_subcategoria: sub,
        objeto: str(o.objeto, 1200),
        motivo: str(o.motivo, 300),
    };
}
