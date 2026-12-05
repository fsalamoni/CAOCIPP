import { createHash } from 'crypto';
import { TextoEstruturado, etiquetasLimpas, mimeDoNome } from './labAcervo';
import { idDaPastaDrive, linkDaPasta } from './labDrive';

/**
 * Pastas da rede no acervo (docs/LABORATORIO.md, seção 6.46). O original fica
 * na pasta; o Conector de PC de um computador com acesso a ela extrai o texto
 * no próprio computador e manda ao SIGO só texto e metadados. Aqui ficam as
 * regras puras: a regra da pasta e o que chega do computador (que é conferido
 * como dado de fora: caminho, tamanho e formato do texto).
 */

export class InvalidoPasta extends Error {}

export type AcessoPasta = 'orgao' | 'restrito';
export interface RegraPasta {
    /** rede: lida pelo Conector de PC (6.46); drive: lida pelo servidor no Google Drive conectado do órgão (6.49). */
    origem: 'rede' | 'drive';
    /** Só no Drive: id da pasta (o caminho guarda o link). */
    drive_pasta_id: string;
    nome: string; dispositivo_id: string; caminho: string; colecoes_por_subpasta: boolean;
    acesso: AcessoPasta; etiquetas: string[]; sem_ia: boolean; analisar: boolean; ativa: boolean;
    /** "Buscar o original": o computador manda o arquivo, que fica no SIGO por ORIGINAL_HORAS. Desligado por padrão (D2). */
    permitir_original: boolean;
    /** "Entrada SIGO" (6.50): o envio pelo acervo é gravado pelo computador na subpasta Entrada SIGO. Desligado por padrão. */
    receber_envios: boolean;
    /** OCR local (6.77): imagem e PDF digitalizado são lidos pelo leitor do próprio computador, sem IA. Desligado por padrão. */
    ocr_local: boolean;
}

/** Original buscado sob pedido: tamanho máximo e por quanto tempo fica no SIGO. */
export const ORIGINAL_MAX_BYTES = 20 * 1024 * 1024;
export const ORIGINAL_HORAS = 24;

/** Entrada SIGO (6.50): subpasta onde o computador grava, partes da entrega e quantos dias o arquivo espera o computador. */
export const ENTRADA = { subpasta: 'Entrada SIGO', parte_bytes: 4 * 1024 * 1024, dias: 7 };

/** Nome do arquivo gravado na Entrada SIGO: só o nome (sem pasta), sem oculto nem temporário, tipo aceito pelo acervo. */
export function nomeDeEntrada(v: unknown): string {
    const nome = texto(String(v ?? '').split(/[\\/]/).pop(), 150).replace(/[<>:"|?*]/g, '-').replace(/[. ]+$/, '');
    if (!nome || /^[.~]/.test(nome) || !mimeDoNome(nome)) return '';
    return nome;
}

export const LIMITES_PASTA = {
    regras: 20, rel: 400, caminho: 300, itens_por_envio: 50, caracteres_por_doc: 3_000_000, paginas: 5_000, blocos_por_pagina: 2_000, removidos_por_envio: 500,
};

const texto = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

export function regraPastaLimpa(v: any): RegraPasta {
    const nome = texto(v?.nome, 80);
    if (!nome) throw new InvalidoPasta('Dê um nome à pasta (como aparece no acervo).');
    const comum = {
        colecoes_por_subpasta: v?.colecoes_por_subpasta !== false,
        acesso: (v?.acesso === 'restrito' ? 'restrito' : 'orgao') as AcessoPasta, etiquetas: etiquetasLimpas(v?.etiquetas),
        sem_ia: v?.sem_ia === true, analisar: v?.analisar === true && v?.sem_ia !== true, ativa: v?.ativa !== false,
    };
    if (v?.origem === 'drive') {
        // O original segue no Drive e é baixado na hora por quem vê o item: "Buscar o original" (6.47) não se aplica.
        const drive_pasta_id = idDaPastaDrive(v?.drive_pasta_id || v?.caminho);
        if (!drive_pasta_id) throw new InvalidoPasta('Cole o link da pasta do Google Drive (drive.google.com/drive/folders/...).');
        return { origem: 'drive', drive_pasta_id, nome, dispositivo_id: '', caminho: linkDaPasta(drive_pasta_id), ...comum, permitir_original: false, receber_envios: false, ocr_local: false };
    }
    const dispositivo_id = /^[A-Za-z0-9_-]{1,64}$/.test(String(v?.dispositivo_id || '')) ? String(v.dispositivo_id) : '';
    if (!dispositivo_id) throw new InvalidoPasta('Escolha o computador que lê a pasta.');
    const caminho = texto(v?.caminho, LIMITES_PASTA.caminho);
    // Caminho absoluto: unidade do Windows (Z:\...), rede (\\servidor\...) ou Mac/Linux (/...).
    if (!/^([A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+|\/)/.test(caminho)) throw new InvalidoPasta('Informe o caminho completo da pasta, como \\\\servidor\\acervo, Z:\\Acervo ou /mnt/acervo.');
    return { origem: 'rede', drive_pasta_id: '', nome, dispositivo_id, caminho, ...comum, permitir_original: v?.permitir_original === true, receber_envios: v?.receber_envios === true, ocr_local: v?.ocr_local === true };
}

/**
 * Caminho relativo vindo do computador: barras normais, sem "..", sem começar
 * por barra, de um tipo que o acervo aceita. '' = recusado.
 */
export function relLimpo(v: unknown): string {
    const s = String(v ?? '').replace(/\\/g, '/');
    if (!s || s.length > LIMITES_PASTA.rel || /[\u0000-\u001f]/.test(s) || s.startsWith('/') || /^[A-Za-z]:/.test(s)) return '';
    const partes = s.split('/');
    if (partes.some((p) => !p || p === '.' || p === '..')) return '';
    return mimeDoNome(partes.at(-1)!) ? partes.join('/') : '';
}

/** Id do item no acervo: estável para o mesmo arquivo na mesma regra. */
export const idPasta = (regraId: string, rel: string) => `pasta_${regraId}_${createHash('sha1').update(rel).digest('hex').slice(0, 24)}`;

/** Caminho completo para mostrar e copiar (com a barra do sistema da raiz). */
export function caminhoCompleto(raiz: string, rel: string): string {
    const win = /^([A-Za-z]:|\\\\)/.test(raiz);
    const sep = win ? '\\' : '/';
    return `${raiz.replace(/[\\/]+$/, '')}${sep}${win ? rel.replace(/\//g, '\\') : rel}`;
}

/** Subpasta de 1º nível do arquivo (vira coleção), ou null se está na raiz. */
export const subpastaDe = (rel: string): string | null => (rel.includes('/') ? rel.split('/')[0].slice(0, 80) : null);

/** Texto estruturado que o computador mandou, conferido e cortado nos limites. null = sem texto. */
export function textoRecebido(v: any): TextoEstruturado | null {
    if (!v || v.versao !== 2 || !Array.isArray(v.paginas)) return null;
    let resta = LIMITES_PASTA.caracteres_por_doc;
    const paginas: TextoEstruturado['paginas'] = [];
    for (const [i, p] of v.paginas.slice(0, LIMITES_PASTA.paginas).entries()) {
        const blocos: TextoEstruturado['paginas'][number]['blocos'] = [];
        for (const b of Array.isArray(p?.blocos) ? p.blocos.slice(0, LIMITES_PASTA.blocos_por_pagina) : []) {
            if (resta <= 0) break;
            const t = b?.t === 'h' || b?.t === 'tabela' ? b.t : 'p';
            const s = String(b?.texto ?? '').slice(0, resta);
            if (!s.trim()) continue;
            resta -= s.length;
            blocos.push(t === 'h' ? { t, texto: s, nivel: Math.min(6, Math.max(1, Number(b.nivel) || 2)) } : t === 'p' && b.lista === true ? { t, texto: s, lista: true } : { t, texto: s });
        }
        paginas.push({ n: i + 1, blocos });
    }
    return paginas.some((p) => p.blocos.length) ? { versao: 2, paginas } : null;
}

/** Título do item: o nome do arquivo sem a extensão. */
export const tituloDoArquivo = (rel: string) => rel.split('/').at(-1)!.replace(/\.[^.]+$/, '').slice(0, 300) || 'documento';

// ---------------------------------------------------------------- Organizar com IA (6.55)

/** Quantos itens a proposta lê, quantos movimentos um pedido agenda e a subpasta de origem sugerida. */
export const ORGANIZAR = { max_itens: 2000, max_aplicar: 500, origem_padrao: 'A organizar', dias_historico: 90 };

/** Pedaço de nome de arquivo ou pasta: sem caracteres que o Windows recusa, sem ponto ou espaço no fim. */
export const parteDeNome = (v: unknown, max: number) => String(v ?? '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, '-').replace(/\s+/g, ' ').replace(/-{2,}/g, '-')
    .trim().slice(0, max).replace(/[. -]+$/, '').trim();

export const extensao = (rel: string) => (rel.match(/\.[^./]+$/)?.[0] || '').toLowerCase();

/**
 * Descarte (6.57): o arquivo descartado vai para esta subpasta da raiz, que o conector não lê, e o item vai para a
 * lixeira do acervo. Nada é apagado do disco; quem cuida da pasta apaga a subpasta quando quiser.
 */
export const DESCARTE = '_Descartados SIGO';
export const emDescarte = (rel: string) => rel === DESCARTE || rel.startsWith(`${DESCARTE}/`);

const PRIORIDADES = ['recentes', 'antigos', 'maiores', 'menores', 'tipo', 'caminho'] as const;
const lista = (v: unknown, max = 50) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, 120)).filter(Boolean).slice(0, max);
const kb = (v: unknown) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.min(10_000_000, Math.round(Number(v))));
const dia = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const palavras = (v: unknown) => String(v ?? '').slice(0, 300);

/** Regras do Organizar com IA guardadas na pasta (6.57): filtros, prioridade, limite e descarte. A tela aplica; o servidor guarda limpas. */
export function regrasOrganizar(v: any) {
    const f = v?.filtros || {}; const d = v?.descarte || {};
    return {
        filtros: {
            tipos: lista(f.tipos), areas: lista(f.areas), temas: lista(f.temas), extensoes: lista(f.extensoes, 20).map((x) => x.toLowerCase().replace(/^\.?/, '.')),
            de: dia(f.de), ate: dia(f.ate), min_kb: kb(f.min_kb), max_kb: kb(f.max_kb), contem: palavras(f.contem), nao_contem: palavras(f.nao_contem),
        },
        prioridade: (PRIORIDADES as readonly string[]).includes(v?.prioridade) ? String(v.prioridade) : 'caminho',
        limite: Math.min(ORGANIZAR.max_aplicar, Math.max(1, Math.round(Number(v?.limite)) || ORGANIZAR.max_aplicar)),
        descarte: { duplicados: !!d.duplicados, sem_texto: !!d.sem_texto, menor_kb: kb(d.menor_kb), tipos: lista(d.tipos), nomes: palavras(d.nomes) },
        /** 6.76: arquivo sem análise da IA entra com a proposta por regra (tipo, número e data do cabeçalho). */
        usar_regra: v?.usar_regra === true,
    };
}

/** Subpasta de origem digitada (rel sem barras nas pontas); '' = a pasta toda. */
export const origemLimpa = (v: unknown) => String(v ?? '').replace(/\\/g, '/').split('/').map((p) => p.trim()).filter((p) => p && p !== '.' && p !== '..').join('/').slice(0, 200);

/**
 * Caminho proposto pela análise: "{Tipo}/{AAAA-MM-DD} - {Tipo} nº {número} - {assunto}.ext".
 * A subpasta é o tipo da taxonomia do órgão (ou o tipo lido na ementa), e vira coleção. '' = sem análise.
 */
export function propostaOrganizada(rel: string, c: { tipo?: string | null } | null | undefined, e: { tipo_documento?: string; numero?: string; data?: string; assunto?: string } | null | undefined): string {
    const tipo = parteDeNome(c?.tipo || e?.tipo_documento, 60);
    const assunto = parteDeNome(e?.assunto, 90);
    if (!tipo && !assunto) return '';
    const numero = parteDeNome(e?.numero, 40).replace(/^n[º°o.]*\s*/i, '');
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(e?.data || '')) ? String(e!.data) : '';
    const nome = parteDeNome([data, [tipo, numero ? `nº ${numero}` : ''].filter(Boolean).join(' '), assunto].filter(Boolean).join(' - '), 150);
    return relLimpo(`${tipo || 'Outros'}/${nome || tituloDoArquivo(rel)}${extensao(rel)}`);
}

/** Destino digitado por quem revisa: caminho aceito pelo acervo e com a mesma extensão do arquivo. '' = recusado. */
export function destinoAceito(de: string, para: unknown): string {
    const partes = String(para ?? '').replace(/\\/g, '/').split('/');
    const limpo = relLimpo(partes.map((p, i) => parteDeNome(p, i === partes.length - 1 ? 160 : 80)).join('/'));
    return limpo && extensao(limpo) === extensao(de) ? limpo : '';
}

/** Nomes repetidos na mesma proposta (sem diferença de maiúscula) ganham " (2)", " (3)"... antes da extensão. */
export function semRepetir(destinos: string[]): string[] {
    const vistos = new Set<string>();
    return destinos.map((d) => {
        if (!d) return d;
        const ext = d.match(/\.[^./]+$/)?.[0] || '';
        const base = d.slice(0, d.length - ext.length);
        for (let n = 1; ; n++) {
            const alvo = n === 1 ? d : `${base} (${n})${ext}`;
            if (!vistos.has(alvo.toLowerCase())) { vistos.add(alvo.toLowerCase()); return alvo; }
        }
    });
}
