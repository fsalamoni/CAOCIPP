// ============================================================================
// IA de apoio às automações do tribunal (Painel Administrativo › Jurimetria › Fechamento do mês).
// Primeiro módulo: Jurimetria, fechamento do mês. A IA só SUGERE valor para
// campo que a leitura deixou "a conferir", a partir dos trechos já lidos
// (nunca do documento inteiro), pseudonimizados e como dado sensível. A
// sugestão fica ao lado do campo; só a pessoa a usa (ajuste) — nada é gravado
// nos júris sem a conferência e a importação normais. Puro: testável.
// ============================================================================

import type { JurimetriaSettings } from '../jurimetria';
import { CAMPOS_PROPOSTA, CampoProposta } from './fechamentoConfig';
import type { CampoLido } from './juriFechamento';

export interface EscolhaModelo { provedor: string; modelo: string }

export interface ConfigIAFechamento {
    ativo: boolean;
    /** Principal e até duas reservas, na ordem. */
    modelos: EscolhaModelo[];
    /** Campos em que a IA pode sugerir. */
    campos: CampoProposta[];
}

export interface ConfigTribunalIA { jurimetria_fechamento: ConfigIAFechamento }

export const MAX_MODELOS = 3;
export const PADRAO_IA_FECHAMENTO: ConfigIAFechamento = { ativo: false, modelos: [], campos: ['realizacao', 'resultado', 'tipo', 'horario', 'promotor'] };

const escolhaLimpa = (v: unknown): EscolhaModelo | null => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const provedor = String(o.provedor ?? '').trim().slice(0, 60);
    const modelo = String(o.modelo ?? '').trim().slice(0, 200);
    return provedor && modelo ? { provedor, modelo } : null;
};

/** Configuração gravada em labConfig/{org}.tribunal_ia (ou o que o cliente mandou), limpa. */
export function configTribunalIA(v: unknown): ConfigTribunalIA {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const f = (o.jurimetria_fechamento && typeof o.jurimetria_fechamento === 'object' ? o.jurimetria_fechamento : {}) as Record<string, unknown>;
    const vistos = new Set<string>();
    const modelos = (Array.isArray(f.modelos) ? f.modelos : []).map(escolhaLimpa)
        .filter((m): m is EscolhaModelo => !!m && !vistos.has(`${m.provedor}::${m.modelo}`) && !!vistos.add(`${m.provedor}::${m.modelo}`))
        .slice(0, MAX_MODELOS);
    const campos = Array.isArray(f.campos)
        ? CAMPOS_PROPOSTA.filter((c) => (f.campos as unknown[]).includes(c))
        : [...PADRAO_IA_FECHAMENTO.campos];
    return { jurimetria_fechamento: { ativo: f.ativo === true && modelos.length > 0, modelos, campos } };
}

/** Campos da proposta em que cabe pedir sugestão: "a conferir", sem ajuste da pessoa, com trecho lido. */
export function camposParaSugerir(
    proposta: { campos?: Partial<Record<CampoProposta, CampoLido>> } | null | undefined,
    ajustes: Partial<Record<CampoProposta, string>> | undefined,
    permitidos: CampoProposta[]
): CampoProposta[] {
    return permitidos.filter((c) => {
        const x = proposta?.campos?.[c];
        return x && x.certeza === 'conferir' && typeof ajustes?.[c] !== 'string' && String(x.trecho || '').trim().length > 0;
    });
}

const DESCRICAO: Record<CampoProposta, string> = {
    realizacao: 'realização da sessão do júri',
    resultado: 'resultado do julgamento (espécie)',
    promotor: 'nome do(a) promotor(a) de justiça que atuou na sessão',
    horario: 'horário de término da sessão, no formato 18h45',
    tipo: 'matéria do processo (sigla)',
};

export const SISTEMA_SUGESTAO = [
    'Você ajuda a conferir o resultado de sessões do Tribunal do Júri a partir de trechos de documentos do processo (ata, sentença, denúncia, eventos).',
    'Use SOMENTE os trechos dados. Não invente. Se os trechos não bastam para um campo, devolva valor vazio para ele.',
    'Para campos com lista de valores, responda exatamente um valor da lista (ou vazio).',
    'Marcas como [NOME_1] ou [CPF_1] substituem dados pessoais: mantenha-as exatamente como estão (para o promotor, responda a marca).',
    'Responda só com JSON: {"campos": {"<campo>": {"valor": "...", "motivo": "frase curta citando o trecho"}}}.',
].join('\n');

/** Pedido ao modelo: só os campos escolhidos, com os trechos e as listas do órgão. */
export function pedidoSugestao(
    campos: CampoProposta[],
    proposta: { campos?: Partial<Record<CampoProposta, CampoLido>> },
    settings: Pick<JurimetriaSettings, 'resultados' | 'tipos'>,
    dataJuri: string
): string {
    const listas: Partial<Record<CampoProposta, string[]>> = {
        realizacao: ['realizado', 'redesignado', 'cancelado', 'pendente'],
        resultado: settings.resultados,
        tipo: settings.tipos.map((t) => t.sigla),
    };
    const partes = campos.map((c) => {
        const x = proposta.campos?.[c];
        const lista = listas[c];
        const candidatos = x?.candidatos?.length ? `\nCandidatos que a leitura achou: ${x.candidatos.join(' | ')}` : '';
        return `### ${c} — ${DESCRICAO[c]}${lista ? `\nValores aceitos: ${lista.join(' | ')}` : ''}${candidatos}\nFonte: ${x?.fonte || '-'}\nTrecho:\n"""\n${String(x?.trecho || '').slice(0, 1200)}\n"""`;
    });
    return `Júri de ${dataJuri.split('-').reverse().join('/')}.\nCampos a sugerir: ${campos.join(', ')}.\n\n${partes.join('\n\n')}`;
}

// Papéis que vêm antes de um nome nas atas, sentenças e denúncias.
const PAPEL = /(?<!\p{L})(?:(?:promotora?|promotor\(a\))(?: de justiça)?|defensora?(?: pública| público)?|advogad[oa]|ju[ií]za?(?: de direito| presidente)?|r[ée]us?|acusad[oa]s?|denunciad[oa]s?|v[ií]timas?|testemunhas?|jurad[oa]s?|escriv[ãa]o?|assistente(?: de acusação)?)(?!\p{L})/giu;
const LIGA = /^(?:d[aeo]s?|e|di|du)$/u;

/**
 * Nomes de pessoas nos trechos, sem depender do reconhecimento de entidades (que pode estar fora do ar):
 * os nomes que a leitura já achou (valor e candidatos) e as palavras com inicial maiúscula logo depois de
 * um papel ("Promotor de Justiça CARLOS DA SILVA", "o réu João de Tal"). Vai para registrarNomes.
 */
export function nomesNosTrechos(proposta: { campos?: Partial<Record<CampoProposta, CampoLido>> } | null | undefined): Array<{ tipo: 'PESSOA'; texto: string }> {
    const achados = new Set<string>();
    const p = proposta?.campos?.promotor;
    for (const n of [p?.valor, ...(p?.candidatos || [])]) if (n && String(n).trim()) achados.add(String(n).trim());
    for (const c of CAMPOS_PROPOSTA) {
        const t = String(proposta?.campos?.[c]?.trecho || '');
        for (const m of t.matchAll(PAPEL)) {
            const resto = t.slice((m.index || 0) + m[0].length).replace(/^[\s,:]+/, '').split(/\s+/);
            const nome: string[] = [];
            for (const w0 of resto) {
                const w = w0.replace(/[,.;:)]+$/, '');
                if (/^\p{Lu}/u.test(w)) nome.push(w);
                else if (nome.length && LIGA.test(w)) nome.push(w);
                else break;
                if (w !== w0 || nome.length >= 8) break;
            }
            while (nome.length && LIGA.test(nome[nome.length - 1])) nome.pop();
            if (nome.length) achados.add(nome.join(' '));
        }
    }
    return [...achados].map((texto) => ({ tipo: 'PESSOA' as const, texto }));
}

export interface Sugestao { valor: string; motivo: string }

/**
 * Lê a resposta do modelo e fica só com o que é válido para o campo (valor de
 * lista do órgão, horário no formato, nome com letras). O resto é descartado.
 */
export function lerSugestao(
    resposta: string,
    campos: CampoProposta[],
    valido: (campo: CampoProposta, valor: string) => boolean
): Partial<Record<CampoProposta, Sugestao>> {
    const ini = resposta.indexOf('{');
    const fim = resposta.lastIndexOf('}');
    let o: Record<string, any> = {};
    try { o = ini >= 0 && fim > ini ? JSON.parse(resposta.slice(ini, fim + 1)) : {}; } catch { o = {}; }
    const dentro = (o && typeof o.campos === 'object' && o.campos) || {};
    const r: Partial<Record<CampoProposta, Sugestao>> = {};
    for (const c of campos) {
        const s = dentro[c];
        const valor = String((s && typeof s === 'object' ? s.valor : s) ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
        if (!valor || !valido(c, valor)) continue;
        r[c] = { valor, motivo: String(s?.motivo ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) };
    }
    return r;
}
