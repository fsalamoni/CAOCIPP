import { limiteImportacao } from '../shared/cotas';
import { vinculoBloqueado } from '../shared/vinculo';
import * as admin from '../shared/admin';
import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import {
    sanitizeModulos,
    nomeFonte,
    linhaDoRegistro,
    COLECAO_MODULO,
    COLUNA_REGISTRO,
    ModuloPanorama,
} from '../shared/panoramaModulos';
import * as XLSX from 'xlsx';
import {
    agruparPorMaisRecente, compararComAtual, dataBr, dataMaisRecente, soLacunas, textoDoFato,
} from '../shared/maisRecente';
import {
    sanitizeBaseDef,
    analyzeColumn,
    inferColumnType,
    suggestRole,
    slugColumnKey,
    normalizeIdentifier,
    normalizeText,
    coerceValue,
    columnForRole,
    fuzzyMatchFromList,
    PanoramaBaseDef,
    PanoramaColumn,
    PanoramaRole,
} from '../shared/panorama';

/**
 * Importação de planilha no Panorama — é aqui que o módulo se torna "coringa".
 *
 * A Jurimetria sabia de antemão quais colunas procurar. Aqui a planilha é que
 * DEFINE as colunas: o preview lê o arquivo, mede cada coluna (tipo,
 * cardinalidade, vazios, amostra), propõe um papel para cada uma e devolve
 * tudo para o usuário confirmar. Só depois disso os dados entram.
 *
 * Duas etapas, sempre:
 *   1. `preview` — lê, mede, propõe e classifica. Nada é gravado.
 *   2. `commit`  — grava o que foi aprovado, com as colunas e papéis que o
 *                  usuário confirmou na etapa anterior.
 *
 * O commit aceita a definição de colunas vinda do cliente porque foi o usuário
 * quem a revisou na tela — mas ela passa por `sanitizeBaseDef` antes de
 * qualquer gravação, e os VALORES são sempre normalizados pelo tipo da coluna.
 */

const MAX_ROWS = 20000;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const SAMPLE_LIMIT = 40;
/** Linhas usadas para medir as colunas. Medir 20 mil para inferir tipo é
 *  desperdício: 2 mil já estabilizam a estatística. */
const AMOSTRA_INFERENCIA = 2000;

interface ImportRequest {
    organizationId: string;
    /** Base existente. Vazio no preview de uma base NOVA. */
    baseId?: string;
    /** Planilha em base64. Ausente quando a fonte são as funcionalidades do órgão. */
    fileData?: string;
    fileName?: string;
    /** Fonte alternativa à planilha: os registros do próprio órgão (Consultas, Expedientes, Parcerias). */
    modulos?: unknown;
    mode?: 'preview' | 'commit';
    /** No commit: as colunas e papéis confirmados pelo usuário. */
    columns?: unknown;
    /** No commit de uma base nova: o nome dela. */
    baseNome?: string;
    policy?: 'preserve' | 'update';
}

/** mais_recente e historico: regra da data mais recente (shared/maisRecente.ts). */
type RowStatus = 'novo' | 'sem_mudanca' | 'atualizacao' | 'conflito' | 'mais_recente' | 'historico' | 'invalido';
const STATUS: RowStatus[] = ['novo', 'sem_mudanca', 'atualizacao', 'conflito', 'mais_recente', 'historico', 'invalido'];

interface ParsedRow {
    row: number;
    chave: string;
    values: Record<string, string | number | boolean | null>;
    status: RowStatus;
    error?: string;
    existingId?: string;
    /** Data do registro gravado (a mais recente das colunas de data). */
    dataAtual?: string;
    /** Linhas do mesmo identificador no arquivo, de data mais antiga. */
    anteriores?: ParsedRow[];
    /** Quem prevaleceu sobre esta linha (status historico). */
    prevaleceu?: string;
    diffs?: Array<{ key: string; field: string; current: string; incoming: string }>;
    fills?: Array<{ key: string; field: string; current: string; incoming: string }>;
}

/** Extrai as linhas de todas as abas da planilha, com os cabeçalhos originais. */
function readWorkbookRows(buffer: Buffer): Array<Record<string, unknown>> {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const all: Array<Record<string, unknown>> = [];
    for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        for (const row of rows) all.push(row);
    }
    return all;
}

function isBlankRow(row: Record<string, unknown>): boolean {
    return Object.values(row).every((v) => String(v ?? '').trim() === '');
}

/**
 * Lê o arquivo (planilha, CSV ou JSON) e devolve as linhas brutas.
 * O .docx não entra aqui: no Panorama a origem é sempre tabular.
 */
function parseFile(fileData: string | undefined, fileName: string): Array<Record<string, unknown>> {
    const base64 = String(fileData || '').replace(/^data:[^;]+;base64,/, '');
    if (!base64) throw new HttpsError('invalid-argument', 'Arquivo vazio');

    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length > MAX_FILE_BYTES) {
        throw new HttpsError('invalid-argument', 'Arquivo maior que 10 MB');
    }

    let rows: Array<Record<string, unknown>> = [];
    if (/\.json$/i.test(fileName)) {
        try {
            const parsed = JSON.parse(buffer.toString('utf8'));
            rows = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
            throw new HttpsError('invalid-argument', 'JSON inválido');
        }
    } else {
        try {
            rows = readWorkbookRows(buffer);
        } catch (err) {
            throw new HttpsError(
                'invalid-argument',
                `Não foi possível ler o arquivo: ${(err as Error).message}`
            );
        }
    }

    return rows.filter((r) => r && typeof r === 'object' && !isBlankRow(r));
}

export interface ColunaDetectada extends PanoramaColumn {
    /** Papel proposto pela plataforma (o usuário confirma ou troca). */
    papelSugerido: PanoramaRole | null;
    /** Por que a plataforma propôs aquele papel, em português. */
    motivoSugestao: string;
    confiancaSugestao: number;
}

/**
 * Mede cada coluna da planilha e propõe um esquema.
 *
 * Quando a base JÁ existe, as colunas conhecidas mantêm a chave, o rótulo e o
 * papel que o admin configurou — a planilha não reescreve a configuração do
 * órgão. Colunas novas entram como acréscimo, para que acrescentar uma coluna
 * na planilha de origem não quebre a base nem exija reconfigurar tudo.
 */
function detectarColunas(
    linhas: Array<Record<string, unknown>>,
    baseExistente: PanoramaBaseDef | null
): ColunaDetectada[] {
    const cabecalhos = [...new Set(linhas.flatMap((r) => Object.keys(r)))]
        .filter((h) => String(h || '').trim() !== '');
    const amostra = linhas.slice(0, AMOSTRA_INFERENCIA);

    // Casamento com as colunas já configuradas: primeiro pela origem gravada,
    // depois pelo rótulo normalizado. É o que permite reimportar a mesma
    // planilha depois de o admin ter renomeado uma coluna na plataforma.
    const porOrigem = new Map<string, PanoramaColumn>();
    const porRotulo = new Map<string, PanoramaColumn>();
    for (const col of baseExistente?.columns || []) {
        if (col.origem) porOrigem.set(normalizeText(col.origem), col);
        porRotulo.set(normalizeText(col.label), col);
    }

    const chaves = new Set<string>((baseExistente?.columns || []).map((c) => c.key));
    const out: ColunaDetectada[] = [];

    for (const cabecalho of cabecalhos) {
        const valores = amostra.map((l) => l[cabecalho]);
        const stats = analyzeColumn(valores);
        const tipoInferido = inferColumnType(stats);

        const conhecida = porOrigem.get(normalizeText(cabecalho))
            || porRotulo.get(normalizeText(cabecalho));
        const sugestao = suggestRole(cabecalho, tipoInferido, stats);

        if (conhecida) {
            out.push({
                ...conhecida,
                // Estatística é sempre a da planilha atual; configuração é sempre
                // a do órgão.
                cardinalidade: stats.distintos,
                amostra: stats.amostra,
                vazios: stats.vazios,
                lista: conhecida.type === 'lista'
                    ? [...new Set([...(conhecida.lista || []), ...stats.valores])].sort(
                        (a, b) => a.localeCompare(b, 'pt-BR')
                    )
                    : conhecida.lista,
                origem: cabecalho,
                papelSugerido: conhecida.role,
                motivoSugestao: 'coluna já configurada nesta base',
                confiancaSugestao: 1,
            });
            continue;
        }

        const key = slugColumnKey(cabecalho, chaves);
        chaves.add(key);
        out.push({
            key,
            label: String(cabecalho).trim().slice(0, 120),
            type: tipoInferido,
            role: sugestao?.role ?? null,
            lista: tipoInferido === 'lista' ? stats.valores : undefined,
            cardinalidade: stats.distintos,
            amostra: stats.amostra,
            vazios: stats.vazios,
            visivel: true,
            ordem: out.length,
            origem: cabecalho,
            papelSugerido: sugestao?.role ?? null,
            motivoSugestao: sugestao?.motivo || 'nenhum papel evidente — a coluna entra como informativa',
            confiancaSugestao: sugestao?.confianca ?? 0,
        });
    }

    // Papel único: se duas colunas foram propostas para o mesmo papel, só a de
    // maior confiança fica com ele. As demais entram sem papel, e o usuário
    // decide na tela.
    const ocupados = new Map<PanoramaRole, ColunaDetectada>();
    for (const col of out) {
        if (!col.role) continue;
        const atual = ocupados.get(col.role);
        if (!atual) { ocupados.set(col.role, col); continue; }
        const perdedora = col.confiancaSugestao > atual.confiancaSugestao ? atual : col;
        const vencedora = perdedora === atual ? col : atual;
        ocupados.set(col.role, vencedora);
        perdedora.role = null;
        perdedora.motivoSugestao = `"${vencedora.label}" ficou com este papel por ter correspondência mais forte`;
    }

    return out;
}

/** Linhas lidas dos registros do órgão, com os rótulos de `linhaDoRegistro`. */
async function linhasDosModulos(
    db: admin.firestore.Firestore,
    organizationId: string,
    modulos: ModuloPanorama[]
): Promise<Array<Record<string, unknown>>> {
    const linhas: Array<Record<string, unknown>> = [];
    for (const modulo of modulos) {
        const snap = await db.collection(COLECAO_MODULO[modulo])
            .where('organization_id', '==', organizationId)
            .get();
        for (const d of snap.docs) {
            linhas.push(linhaDoRegistro(modulo, d.id, d.data() || {}, modulos.length > 1));
        }
    }
    return linhas;
}

/**
 * Lotes de gravação que cabem no limite do Firestore (500 operações e 10 MiB
 * por envio). Registros com muito texto passavam do limite de tamanho com
 * 200 por lote; o lote agora fecha em 200 ou em ~4 MB, o que vier antes.
 */
export function lotes<T>(itens: T[], tamanho: (item: T) => number, maxItens = 200, maxBytes = 4_000_000): T[][] {
    const out: T[][] = [];
    let atual: T[] = [];
    let bytes = 0;
    for (const item of itens) {
        const t = tamanho(item);
        if (atual.length > 0 && (atual.length >= maxItens || bytes + t > maxBytes)) {
            out.push(atual);
            atual = [];
            bytes = 0;
        }
        atual.push(item);
        bytes += t;
    }
    if (atual.length > 0) out.push(atual);
    return out;
}

const tamanhoLinha = (p: ParsedRow) => JSON.stringify(p.values).length + 1000;

export const importPanorama = onCall<ImportRequest>(
    { region: 'southamerica-east1', memory: '1GiB', timeoutSeconds: 540 },
    async (request) => {
        try {
            return await importar(request);
        } catch (err) {
            if (err instanceof HttpsError) throw err;
            // Sem isto, qualquer falha inesperada chegava à tela só como
            // "INTERNAL". Registros já gravados não se duplicam ao repetir,
            // porque a chave natural os reconhece.
            console.error('[importPanorama] falha inesperada', err);
            const detalhe = String((err as Error)?.message || err || '').slice(0, 300);
            throw new HttpsError(
                'internal',
                `A importação não pôde ser concluída: ${detalhe || 'erro desconhecido'}. `
                + 'Tente de novo: com o identificador configurado, o que já entrou não se duplica.'
            );
        }
    }
);

async function importar(request: CallableRequest<ImportRequest>) {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Usuário deve estar autenticado');
        }

        const payload = request.data || ({} as ImportRequest);
        const { organizationId, baseId, mode = 'preview' } = payload;
        if (!organizationId) throw new HttpsError('invalid-argument', 'organizationId é obrigatório');

        const db = admin.firestore();
        const userId = request.auth.uid;

        const membershipSnap = await db
            .collection('userOrganizations')
            .doc(`${userId}_${organizationId}`)
            .get();
        if (!membershipSnap.exists || vinculoBloqueado(membershipSnap.data())) {
            throw new HttpsError('permission-denied', 'Você não é membro desta organização');
        }
        const membership = membershipSnap.data() || {};
        const permissions = (membership.permissions && typeof membership.permissions === 'object')
            ? membership.permissions as Record<string, unknown>
            : {};
        const podeConfigurar = membership.role === 'creator' || permissions.configure_panorama === true;
        const userName = request.auth.token.name || String(membership.user_name || 'Usuário desconhecido');

        // ---- Base existente (ou ausente, no caso de uma base nova) ---------
        let baseDef: PanoramaBaseDef | null = null;
        if (baseId) {
            const snap = await db.collection('panoramaBases').doc(baseId).get();
            if (!snap.exists) throw new HttpsError('not-found', 'Base não encontrada');
            const data = snap.data() || {};
            if (data.organization_id !== organizationId) {
                throw new HttpsError('not-found', 'Base não encontrada');
            }
            if (data.vinculada === true) {
                throw new HttpsError(
                    'failed-precondition',
                    'Esta base é ligada às funcionalidades do órgão: os registros vêm delas e não se importam.'
                );
            }
            baseDef = sanitizeBaseDef(data);
        }

        // ---- Fonte: planilha ou as funcionalidades do órgão -----------------
        const modulos = sanitizeModulos(payload.modulos);
        const daPlataforma = modulos.length > 0;
        // A base das funcionalidades é LIGADA a elas (sem cópia): só se cria
        // nova, nunca se despeja numa base de planilha.
        if (daPlataforma && baseId) {
            throw new HttpsError(
                'invalid-argument',
                'Para usar as funcionalidades do órgão, crie uma base nova: ela fica ligada a elas.'
            );
        }
        const fileName = daPlataforma
            ? nomeFonte(modulos)
            : String(payload.fileName || '').slice(0, 200);
        const linhas = daPlataforma
            ? await linhasDosModulos(db, organizationId, modulos)
            : parseFile(payload.fileData, fileName);

        if (linhas.length === 0) {
            throw new HttpsError('invalid-argument', daPlataforma
                ? `${fileName}: o órgão ainda não tem registros para levar ao Panorama.`
                : 'Arquivo vazio — nenhuma linha encontrada.');
        }
        const maxLinhas = await limiteImportacao(MAX_ROWS);
        if (linhas.length > maxLinhas) {
            throw new HttpsError(
                'invalid-argument',
                `Arquivo com ${linhas.length} linhas. O limite por importação é ${maxLinhas}. `
                + 'Divida a planilha em partes — cada parte importada acrescenta à mesma base.'
            );
        }

        // ---- Colunas -------------------------------------------------------
        // No preview, a plataforma DETECTA. No commit, vale o que o usuário
        // confirmou na tela (sanitizado), e a detecção serve só de fallback.
        const detectadas = detectarColunas(linhas, baseDef);
        // Vindo do órgão, o identificador é sempre o registro no SIGO (estável
        // e único, inclusive para aditivos, que repetem o número PGEA). Numa
        // base que já existe, vale o que o órgão configurou.
        if (daPlataforma && !baseDef) {
            for (const col of detectadas) {
                const ehRegistro = col.origem === COLUNA_REGISTRO;
                if (ehRegistro) {
                    col.role = 'identificador';
                    col.papelSugerido = 'identificador';
                    col.motivoSugestao = 'cada registro do SIGO tem um endereço único';
                    col.confiancaSugestao = 1;
                } else if (col.role === 'identificador') {
                    col.role = null;
                    col.papelSugerido = null;
                    col.motivoSugestao = `"${COLUNA_REGISTRO}" é o identificador dos registros do órgão`;
                }
            }
        }
        const semSugestoes = detectadas.map((d) => ({
            key: d.key, label: d.label, type: d.type, role: d.role,
            lista: d.lista, cardinalidade: d.cardinalidade, amostra: d.amostra,
            vazios: d.vazios, visivel: d.visivel, ordem: d.ordem, origem: d.origem,
        }));
        const confirmadas = mode === 'commit' && payload.columns
            ? sanitizeBaseDef({ nome: 'x', columns: payload.columns }).columns
            : null;

        // Quem NÃO pode configurar não redefine o esquema por meio da
        // importação.
        //
        // As colunas efetivas não decidem só o que será gravado na definição da
        // base: decidem a conversão de cada valor (`coerceValue` pelo tipo),
        // QUAL coluna é o identificador — e portanto a chave natural e o
        // casamento com o que já existe — e quais campos o patch toca. Aceitar
        // o mapeamento de qualquer membro deixaria um membro comum remapear o
        // papel de identificador para outra coluna e, com isso, sobrescrever o
        // número do processo dos registros existentes: exatamente o que
        // `managePanoramaRegistro` recusa ("O identificador não pode ser
        // alterado em massa"). Para esse membro, o tipo, o papel e o rótulo vêm
        // da base gravada, e coluna que a base não conhece fica de fora — a
        // planilha alimenta o esquema que o órgão definiu, estendê-lo exige a
        // permissão.
        let colunas: PanoramaColumn[];
        if (!confirmadas) {
            colunas = semSugestoes;
        } else if (podeConfigurar || !baseDef) {
            colunas = confirmadas;
        } else {
            const gravadas = new Map(baseDef.columns.map((c) => [c.key, c]));
            colunas = confirmadas
                .filter((c) => gravadas.has(c.key))
                .map((c) => {
                    const gravada = gravadas.get(c.key)!;
                    return {
                        ...c,
                        label: gravada.label,
                        type: gravada.type,
                        role: gravada.role,
                        lista: gravada.lista ?? c.lista,
                    };
                });
        }

        if (colunas.length === 0) {
            throw new HttpsError('invalid-argument', 'Nenhuma coluna reconhecida na planilha.');
        }

        const defEfetiva: PanoramaBaseDef = {
            ...(baseDef || sanitizeBaseDef({ nome: payload.baseNome || fileName || 'Nova base' })),
            columns: colunas,
        };
        const politica = payload.policy === 'update' || payload.policy === 'preserve'
            ? payload.policy
            : defEfetiva.importPolicy;

        const colId = columnForRole(defEfetiva, 'identificador');
        const colunasLista = colunas.filter((c) => c.type === 'lista' && (c.lista?.length || 0) > 0);

        // ---- Converte e normaliza cada linha -------------------------------
        const correcoes: Array<{ row: number; field: string; from: string; to: string }> = [];
        const parsed: ParsedRow[] = [];

        linhas.forEach((linha, index) => {
            const values: Record<string, string | number | boolean | null> = {};
            for (const col of colunas) {
                const bruto = col.origem !== undefined ? linha[col.origem] : linha[col.label];
                let valor = coerceValue(bruto, col.type);

                // Correção automática contra a lista canônica da coluna: é o que
                // impede "PORTO ALEGRE", "Porto Alegre" e "P. Alegre" de virarem
                // três comarcas no relatório.
                if (col.type === 'lista' && typeof valor === 'string' && valor
                    && colunasLista.includes(col)) {
                    const match = fuzzyMatchFromList(valor, col.lista || [], defEfetiva.fuzzyThreshold);
                    if (match.corrected) {
                        if (correcoes.length < 200) {
                            correcoes.push({
                                row: index + 2, field: col.label,
                                from: match.original, to: match.value,
                            });
                        }
                        valor = match.value;
                    }
                }
                values[col.key] = valor;
            }

            const item: ParsedRow = {
                row: index + 2,
                chave: colId ? normalizeIdentifier(values[colId.key]) : '',
                values,
                status: 'novo',
            };

            if (colId && !item.chave) {
                item.status = 'invalido';
                item.error = `Sem "${colId.label}", que é o identificador desta base`;
            } else if (Object.values(values).every((v) => v === null || v === '')) {
                item.status = 'invalido';
                item.error = 'Linha sem nenhum dado aproveitável';
            }

            parsed.push(item);
        });

        // ---- Regra da data mais recente (shared/maisRecente.ts) -------------
        // A "data do dado" é a mais recente entre as colunas de data da linha.
        // O mesmo identificador repetido na planilha não é mais erro: vale a
        // linha de data mais recente (empate: a mais abaixo) e as outras entram
        // como fatos anteriores, que só completam campos vazios.
        const colunasData = colunas.filter((c) => c.type === 'data');
        const dataDaLinha = (v: Record<string, unknown>) =>
            dataMaisRecente(...colunasData.map((c) => v[c.key]));
        for (const g of agruparPorMaisRecente(
            parsed.filter((p) => p.status !== 'invalido'),
            (p) => p.chave,
            (p) => dataDaLinha(p.values)
        )) {
            for (const a of g.anteriores) {
                a.status = 'historico';
                a.prevaleceu = `linha ${g.atual.row}`;
            }
            if (g.anteriores.length) g.atual.anteriores = g.anteriores;
        }

        // ---- Confronta com o que já está no banco --------------------------
        if (baseId && colId) {
            const candidatos = parsed.filter((p) => p.status === 'novo' && p.chave);
            const existentes = new Map<string, { id: string; values: Record<string, unknown> }>();

            // `in` aceita no máximo 30 valores por consulta.
            for (let i = 0; i < candidatos.length; i += 30) {
                const chaves = candidatos.slice(i, i + 30).map((p) => p.chave);
                if (chaves.length === 0) continue;
                const snap = await db.collection('panoramaRegistros')
                    .where('organization_id', '==', organizationId)
                    .where('base_id', '==', baseId)
                    .where('chave_norm', 'in', chaves)
                    .get();
                snap.docs.forEach((d) => {
                    const data = d.data() || {};
                    existentes.set(String(data.chave_norm || ''), {
                        id: d.id,
                        values: (data.values || {}) as Record<string, unknown>,
                    });
                });
            }

            for (const item of candidatos) {
                const atual = existentes.get(item.chave);
                if (!atual) continue;

                // Duas situações muito diferentes se escondem em "já existe":
                //   fills → o campo está VAZIO no banco e a planilha traz valor.
                //           Ganho puro: aplica sob qualquer política.
                //   diffs → o campo TEM valor e a planilha traz outro.
                //           Divergência: quem decide é a política do órgão.
                //   E acima das duas, a data do dado: a linha de data mais recente
                //   prevalece sob qualquer política; a de data mais antiga só
                //   completa lacunas e fica registrada como fato anterior.
                const comparacao = colunasData.length
                    ? compararComAtual(dataDaLinha(item.values), dataDaLinha(atual.values))
                    : 'mesma_data';
                const diffs: NonNullable<ParsedRow['diffs']> = [];
                const fills: NonNullable<ParsedRow['fills']> = [];
                for (const col of colunas) {
                    if (col.key === colId.key) continue;
                    const incoming = item.values[col.key];
                    // Célula vazia na planilha nunca apaga o que já está gravado.
                    if (incoming === null || incoming === '') continue;
                    const current = atual.values[col.key];
                    const currentStr = current === null || current === undefined ? '' : String(current);
                    const incomingStr = String(incoming);
                    if (!currentStr) {
                        fills.push({ key: col.key, field: col.label, current: '', incoming: incomingStr });
                    } else if (currentStr !== incomingStr && comparacao !== 'mais_antiga') {
                        diffs.push({ key: col.key, field: col.label, current: currentStr, incoming: incomingStr });
                    }
                }

                item.existingId = atual.id;
                item.dataAtual = dataDaLinha(atual.values);
                if (comparacao === 'mais_antiga') {
                    item.status = 'historico';
                    item.prevaleceu = `registro já gravado (data ${dataBr(item.dataAtual)})`;
                    if (fills.length > 0) item.fills = fills;
                } else if (comparacao === 'mais_recente' && (diffs.length > 0 || fills.length > 0)) {
                    item.status = 'mais_recente';
                    item.diffs = diffs;
                    item.fills = fills;
                } else if (diffs.length > 0) {
                    item.status = 'conflito';
                    item.diffs = diffs;
                    if (fills.length > 0) item.fills = fills;
                } else if (fills.length > 0) {
                    item.status = 'atualizacao';
                    item.fills = fills;
                } else {
                    item.status = 'sem_mudanca';
                }
            }
        }

        const counts = Object.fromEntries(
            STATUS.map((s) => [s, parsed.filter((p) => p.status === s).length])
        ) as Record<RowStatus, number>;

        const sampleOf = (status: RowStatus) => parsed
            .filter((p) => p.status === status)
            .slice(0, SAMPLE_LIMIT)
            .map((p) => ({
                row: p.row,
                chave: colId ? String(p.values[colId.key] ?? '') : '',
                resumo: colunas
                    .filter((c) => c.visivel && c.key !== colId?.key)
                    .slice(0, 4)
                    .map((c) => `${c.label}: ${p.values[c.key] ?? '—'}`)
                    .join(' · '),
                diffs: (p.diffs || []).slice(0, 12),
                fills: (p.fills || []).slice(0, 12),
                data: colunasData.length ? dataDaLinha(p.values) : '',
                anteriores: (p.anteriores || []).length,
                prevaleceu: p.prevaleceu || '',
                error: p.error || '',
            }));

        const report = {
            success: true,
            mode,
            fileName,
            baseId: baseId || '',
            total: linhas.length,
            policy: politica,
            counts,
            colunas: detectadas,
            samples: Object.fromEntries(STATUS.map((s) => [s, sampleOf(s)])),
            corrections: correcoes.slice(0, 200),
            correctionsTotal: correcoes.length,
        };

        if (mode === 'preview') return report;

        // ---- Commit ---------------------------------------------------------
        if (!podeConfigurar && !baseId) {
            throw new HttpsError(
                'permission-denied',
                'É preciso a permissão "Configurar Panorama" para criar uma base'
            );
        }

        // Base ligada: grava só a definição (colunas e papéis). Os registros
        // continuam nas funcionalidades e a tela os lê de lá, ao vivo.
        if (daPlataforma) {
            const def = sanitizeBaseDef({ nome: payload.baseNome || fileName, columns: colunas });
            const agora = new Date();
            const doc = await db.collection('panoramaBases').add({
                organization_id: organizationId,
                ...def,
                vinculada: true,
                fonte_modulos: modulos,
                created_by: userId,
                created_by_name: userName,
                created_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_by: userId,
                updated_by_name: userName,
                activity_log: [{
                    date: agora.toISOString().split('T')[0],
                    time: agora.toTimeString().split(' ')[0],
                    user_id: userId,
                    user_name: userName,
                    action: `Base ligada a ${fileName}`,
                    timestamp: agora.toISOString(),
                }],
            });
            await db.collection('auditLogs').add({
                organization_id: organizationId,
                user_id: userId,
                user_name: userName,
                action: 'LINK_PANORAMA',
                details: { base_id: doc.id, modulos },
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
            });
            return { ...report, baseId: doc.id, vinculada: true, ligados: linhas.length, criados: 0, enriquecidos: 0, atualizados: 0 };
        }

        // Base nova: cria agora, com as colunas confirmadas na tela.
        let alvoBaseId = baseId || '';
        if (!alvoBaseId) {
            const novaDef = sanitizeBaseDef({
                nome: payload.baseNome || fileName.replace(/\.[^.]+$/, '') || 'Nova base',
                columns: colunas,
            });
            const doc = await db.collection('panoramaBases').add({
                organization_id: organizationId,
                ...novaDef,
                created_by: userId,
                created_by_name: userName,
                created_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                updated_by: userId,
                updated_by_name: userName,
                activity_log: [{
                    date: new Date().toISOString().split('T')[0],
                    time: new Date().toTimeString().split(' ')[0],
                    user_id: userId,
                    user_name: userName,
                    action: `Base criada pela importação de ${fileName || 'uma planilha'}`,
                    timestamp: new Date().toISOString(),
                }],
            });
            alvoBaseId = doc.id;
        } else if (podeConfigurar) {
            // Base existente. Duas coisas precisam ser gravadas, não uma:
            //
            //   1. as colunas NOVAS que apareceram na planilha;
            //   2. o que o usuário AJUSTOU na tela de mapeamento para colunas
            //      que a base já conhecia.
            //
            // O item 2 era o que faltava: o ajuste valia para a conversão desta
            // importação e não era persistido, de modo que a base ficava com
            // valores convertidos segundo um tipo que a própria definição dela
            // contradizia. Colunas da base que não vieram nesta planilha são
            // preservadas como estavam — a planilha pode ser um recorte.
            const confirmadas = new Map(colunas.map((c) => [c.key, c]));
            const antigas = baseDef?.columns || [];
            const mescladas = antigas.map((c) => {
                const nova = confirmadas.get(c.key);
                if (!nova) return c;
                return {
                    ...c,
                    label: nova.label,
                    type: nova.type,
                    role: nova.role,
                    lista: nova.lista ?? c.lista,
                    cardinalidade: nova.cardinalidade ?? c.cardinalidade,
                    amostra: nova.amostra ?? c.amostra,
                    vazios: nova.vazios ?? c.vazios,
                    visivel: nova.visivel,
                    origem: nova.origem ?? c.origem,
                };
            });
            const conhecidas = new Set(antigas.map((c) => c.key));
            const novas = colunas.filter((c) => !conhecidas.has(c.key));
            const merged = sanitizeBaseDef({ ...baseDef, columns: [...mescladas, ...novas] });

            const mudou = JSON.stringify(merged.columns) !== JSON.stringify(antigas);
            if (mudou) {
                await db.collection('panoramaBases').doc(alvoBaseId).update({
                    columns: merged.columns,
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    updated_by: userId,
                });
            }
        }

        const now = new Date();
        const logBase = {
            date: now.toISOString().split('T')[0],
            time: now.toTimeString().split(' ')[0],
            user_id: userId,
            user_name: userName,
            timestamp: now.toISOString(),
        };

        const aCriar = parsed.filter((p) => p.status === 'novo');
        // Todo registro que já existe passa por aqui: mesmo sem campo a mudar,
        // pode haver fato anterior a registrar no histórico.
        const aAtualizar = parsed.filter((p) => !!p.existingId && p.status !== 'invalido');

        let criados = 0;
        let enriquecidos = 0;
        let atualizados = 0;
        let fatosRegistrados = 0;

        // Fatos anteriores (regra da data mais recente): cada linha de data mais
        // antiga fica no histórico do registro com os valores que trazia.
        const rotuloDe = (key: string) => colunas.find((c) => c.key === key)?.label || key;
        const fatoDaLinha = (p: ParsedRow) => textoDoFato(
            `${fileName || 'planilha'}, linha ${p.row}`,
            dataDaLinha(p.values),
            colunas.filter((c) => c.key !== colId?.key).map((c) => [c.label, p.values[c.key]])
        );
        const fatosDe = (item: ParsedRow): string[] => {
            const fatos = (item.anteriores || []).map(fatoDaLinha);
            if (item.status === 'historico') fatos.push(fatoDaLinha(item));
            if (item.status === 'mais_recente' && (item.diffs || []).length > 0) {
                // O que estava gravado e foi substituído pela data mais recente.
                fatos.push(textoDoFato(
                    'valores anteriores no SIGO',
                    item.dataAtual,
                    (item.diffs || []).map((d) => [rotuloDe(d.key), d.current])
                ));
            }
            return fatos;
        };
        const jaRegistrados = new Map<string, Set<string>>();
        if (aAtualizar.length) {
            for (let i = 0; i < aAtualizar.length; i += 30) {
                const ids = aAtualizar.slice(i, i + 30).map((p) => p.existingId!);
                const snap = await db.collection('panoramaRegistros')
                    .where(admin.firestore.FieldPath.documentId(), 'in', ids).get();
                snap.docs.forEach((d) => jaRegistrados.set(d.id, new Set(
                    (Array.isArray(d.data().activity_log) ? d.data().activity_log : [])
                        .map((e: { action?: string }) => String(e?.action || ''))
                )));
            }
        }

        // Criação
        for (const chunk of lotes(aCriar, tamanhoLinha)) {
            const batch = db.batch();
            for (const item of chunk) {
                // As linhas mais antigas do mesmo identificador completam o que a
                // mais recente deixou vazio, e ficam registradas como fatos.
                let values = { ...item.values };
                for (const a of item.anteriores || []) {
                    values = { ...values, ...soLacunas(values, a.values, Object.keys(a.values)) } as typeof values;
                }
                const fatos = fatosDe(item);
                fatosRegistrados += fatos.length;
                batch.set(db.collection('panoramaRegistros').doc(), {
                    organization_id: organizationId,
                    base_id: alvoBaseId,
                    chave_norm: item.chave,
                    values,
                    source: 'import',
                    imported_from: fileName,
                    created_by: userId,
                    created_at: admin.firestore.FieldValue.serverTimestamp(),
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    updated_by: userId,
                    activity_log: [
                        { ...logBase, action: `Importado de ${fileName || 'planilha'}` },
                        ...fatos.map((action) => ({ ...logBase, action })),
                    ],
                });
                criados += 1;
            }
            await batch.commit();
        }

        // Atualização: data mais recente aplica tudo; mesma data, conforme a
        // política; enriquecimento e dado mais antigo, só as lacunas.
        for (const chunk of lotes(aAtualizar, tamanhoLinha)) {
            const batch = db.batch();
            for (const item of chunk) {
                if (!item.existingId) continue;
                const aplicaTudo = item.status === 'mais_recente'
                    || (item.status === 'conflito' && politica === 'update');
                const campos = aplicaTudo
                    ? [...(item.diffs || []), ...(item.fills || [])]
                    : (item.fills || []);
                const patch: Record<string, unknown> = {};
                for (const c of campos) {
                    // Pela CHAVE, nunca pelo rótulo: dois rótulos iguais em
                    // colunas diferentes fariam o patch escrever no campo errado.
                    const col = colunas.find((x) => x.key === c.key);
                    if (col) patch[`values.${col.key}`] = item.values[col.key];
                }
                const vistos = jaRegistrados.get(item.existingId) || new Set<string>();
                const fatos = [...new Set(fatosDe(item))].filter((f) => !vistos.has(f));
                if (Object.keys(patch).length === 0 && fatos.length === 0) continue;

                const entradas = [];
                if (Object.keys(patch).length > 0) {
                    const rotulos = campos.map((c) => c.field).join(', ');
                    entradas.push({
                        ...logBase,
                        action: item.status === 'mais_recente'
                            ? `Atualizado pela data mais recente (${dataBr(dataDaLinha(item.values))}) da importação de ${fileName}: ${rotulos}`
                            : aplicaTudo
                                ? `Atualizado pela importação de ${fileName}: ${rotulos}`
                                : `Complementado pela importação de ${fileName}: ${rotulos}`,
                    });
                }
                for (const action of fatos) entradas.push({ ...logBase, action });
                fatosRegistrados += fatos.length;

                batch.update(db.collection('panoramaRegistros').doc(item.existingId), {
                    ...patch,
                    updated_at: admin.firestore.FieldValue.serverTimestamp(),
                    updated_by: userId,
                    activity_log: admin.firestore.FieldValue.arrayUnion(...entradas),
                });
                if (Object.keys(patch).length > 0) {
                    if (aplicaTudo) atualizados += 1; else enriquecidos += 1;
                }
            }
            await batch.commit();
        }

        await db.collection('auditLogs').add({
            organization_id: organizationId,
            user_id: userId,
            user_name: userName,
            action: 'IMPORT_PANORAMA',
            details: {
                base_id: alvoBaseId,
                arquivo: fileName,
                criados,
                enriquecidos,
                atualizados,
                sem_mudanca: counts.sem_mudanca,
                invalidos: counts.invalido,
                politica,
                mais_recente: counts.mais_recente,
                fatos_anteriores: fatosRegistrados,
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });

        return { ...report, baseId: alvoBaseId, criados, enriquecidos, atualizados, fatosRegistrados };
}
