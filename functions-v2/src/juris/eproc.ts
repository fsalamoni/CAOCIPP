import { vinculoBloqueado } from '../shared/vinculo';
import * as admin from '../shared/admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { resolveJurimetriaSettings } from '../shared/jurimetria';
import {
    EprocConfig,
    LinhaPauta,
    camposDoFormulario,
    corpoDaConsulta,
    decodificarPagina,
    isoParaBr,
    lerPautaEproc,
    linhasParaImportacao,
    sessoesDaPauta,
    urlEprocPermitida,
    validarIntervalo,
} from '../shared/eprocPauta';

// ============================================================================
// buscarJurisEproc — novos júris a partir da pauta pública do eproc
// ----------------------------------------------------------------------------
// Faz a consulta que a pessoa faria à mão (uma por competência configurada),
// fica com as linhas cujo evento tem o termo ("sessão") e devolve a tabela no
// formato da importação. NÃO grava nada: quem buscou confere na prévia da
// importação e só então confirma.
//
// Também aceita a página da pauta salva pelo navegador (`html`), para quando o
// eproc não responder ao servidor: a leitura é a mesma.
// ============================================================================

interface BuscarRequest {
    organizationId: string;
    dataInicio?: string;
    dataFim?: string;
    /** Página da pauta salva pelo navegador, em base64. */
    html?: string;
    fileName?: string;
}

const MAX_HTML_BYTES = 15 * 1024 * 1024;
const TEMPO_POR_PEDIDO_MS = 45000;
const AGENTE = 'SIGO-Jurimetria/1.0 (consulta da pauta publica de audiencias)';

/** Em teste local (emulador), a pauta pode vir de um servidor falso. */
function urlDaPauta(config: EprocConfig): string {
    const teste = process.env.EPROC_URL_TESTE;
    if (teste && process.env.FUNCTIONS_EMULATOR === 'true') return teste;
    return config.url;
}

function indisponivel(detalhe: string): HttpsError {
    return new HttpsError(
        'unavailable',
        `O eproc não respondeu à consulta (${detalhe}). Tente de novo em alguns minutos ou, `
        + 'se continuar, faça a consulta no eproc, salve a página (Ctrl+S) e envie o arquivo aqui.'
    );
}

async function pedir(url: string, init: RequestInit): Promise<Response> {
    try {
        return await fetch(url, {
            ...init,
            redirect: 'follow',
            signal: AbortSignal.timeout(TEMPO_POR_PEDIDO_MS),
            headers: {
                'User-Agent': AGENTE,
                Accept: 'text/html,application/xhtml+xml',
                'Accept-Language': 'pt-BR,pt;q=0.9',
                ...(init.headers as Record<string, string> | undefined),
            },
        });
    } catch (err) {
        const nome = (err as Error)?.name;
        throw indisponivel(nome === 'TimeoutError' ? 'demorou demais' : 'sem conexão');
    }
}

/** Um redirecionamento não pode levar o servidor para fora de um tribunal. */
function conferirDestino(res: Response): void {
    if (process.env.FUNCTIONS_EMULATOR === 'true' && process.env.EPROC_URL_TESTE) return;
    if (res.url && !urlEprocPermitida(res.url)) {
        throw new HttpsError('failed-precondition', 'O eproc redirecionou a consulta para fora de um endereço .jus.br. Nada foi trazido.');
    }
}

async function lerResposta(res: Response): Promise<string> {
    const bytes = Buffer.from(await res.arrayBuffer());
    return decodificarPagina(bytes, res.headers.get('content-type') || '');
}

/** Cookies da sessão anônima que o eproc abre ao mostrar o formulário. */
function cookiesDe(res: Response): string {
    const lista = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return lista.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

async function consultarEproc(
    config: EprocConfig,
    inicio: string,
    fim: string
): Promise<Array<{ codigo: string; rotulo: string; registros: number; linhas: LinhaPauta[] }>> {
    const url = urlDaPauta(config);

    const abertura = await pedir(url, { method: 'GET' });
    if (!abertura.ok) throw indisponivel(`código ${abertura.status}`);
    conferirDestino(abertura);
    const paginaInicial = await lerResposta(abertura);
    const campos = camposDoFormulario(paginaInicial);
    if (Object.keys(campos).length === 0) {
        const situacao = lerPautaEproc(paginaInicial).situacao;
        if (situacao === 'indisponivel') throw indisponivel('o eproc informou que está fora do ar');
        throw new HttpsError(
            'failed-precondition',
            'A página da pauta do eproc mudou e o SIGO não achou o formulário de consulta. '
            + 'Confira o endereço em Painel Administrativo → Jurimetria → Importação.'
        );
    }
    const cookie = cookiesDe(abertura);

    const resultado: Array<{ codigo: string; rotulo: string; registros: number; linhas: LinhaPauta[] }> = [];
    for (const comp of config.competencias) {
        const res = await pedir(url, {
            method: 'POST',
            body: corpoDaConsulta(campos, comp.codigo, inicio, fim),
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: url,
                ...(cookie ? { Cookie: cookie } : {}),
            },
        });
        if (!res.ok) throw indisponivel(`código ${res.status} na competência ${comp.codigo}`);
        conferirDestino(res);
        const leitura = lerPautaEproc(await lerResposta(res));
        if (leitura.situacao === 'indisponivel') throw indisponivel('o eproc informou que está fora do ar');
        if (leitura.situacao === 'desconhecida') {
            throw new HttpsError(
                'failed-precondition',
                `A resposta do eproc para a competência ${comp.codigo} veio num formato que o SIGO não reconhece. `
                + 'O eproc pode ter mudado a página; avise o suporte do SIGO.'
            );
        }
        // Defesa: a página tem de ser a da competência pedida.
        if (leitura.competencia && leitura.competencia !== comp.codigo) {
            throw new HttpsError(
                'failed-precondition',
                `O eproc devolveu a competência ${leitura.competencia} quando a pedida era ${comp.codigo}. Nada foi trazido.`
            );
        }
        resultado.push({ ...comp, registros: leitura.linhas.length, linhas: leitura.linhas });
    }
    return resultado;
}

export const buscarJurisEproc = onCall<BuscarRequest>(
    {
        region: 'southamerica-east1',
        memory: '512MiB',
        timeoutSeconds: 300,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Usuário deve estar autenticado');
        }
        const { organizationId, dataInicio, dataFim, html, fileName } = request.data || ({} as BuscarRequest);
        if (!organizationId || typeof organizationId !== 'string') {
            throw new HttpsError('invalid-argument', 'organizationId é obrigatório');
        }

        const db = admin.firestore();
        const userId = request.auth.uid;
        const membershipSnap = await db.collection('userOrganizations').doc(`${userId}_${organizationId}`).get();
        if (!membershipSnap.exists || vinculoBloqueado(membershipSnap.data())) {
            throw new HttpsError('permission-denied', 'Você não é membro desta organização');
        }
        const orgSnap = await db.collection('organizations').doc(organizationId).get();
        if (!orgSnap.exists) throw new HttpsError('not-found', 'Organização não encontrada');

        const settings = resolveJurimetriaSettings(orgSnap.data());
        const config = settings.eproc;
        if (!config.ativa) {
            throw new HttpsError('failed-precondition', 'A busca no eproc está desligada na configuração da Jurimetria.');
        }

        // Página salva pelo navegador -------------------------------------
        if (typeof html === 'string' && html) {
            const bytes = Buffer.from(html, 'base64');
            if (bytes.length === 0 || bytes.length > MAX_HTML_BYTES) {
                throw new HttpsError('invalid-argument', 'Envie a página salva do eproc (até 15 MB).');
            }
            const leitura = lerPautaEproc(decodificarPagina(bytes));
            if (leitura.situacao !== 'ok') {
                throw new HttpsError(
                    'invalid-argument',
                    'Este arquivo não é a página de pauta do eproc com resultados. No eproc, faça a consulta, '
                    + 'espere a lista aparecer e salve com Ctrl+S ("Página da Web, completa" ou "somente HTML").'
                );
            }
            const sessoes = sessoesDaPauta(leitura.linhas, config.termo);
            const rotulo = config.competencias.find((c) => c.codigo === leitura.competencia)?.rotulo || '';
            return {
                origem: 'arquivo',
                termo: config.termo,
                resumo: [{ codigo: leitura.competencia, rotulo, registros: leitura.linhas.length, sessoes: sessoes.length }],
                linhas: linhasParaImportacao(sessoes, config.realizacao),
                fileName: `Pauta do eproc (arquivo ${String(fileName || '').slice(0, 120) || 'salvo'})`,
            };
        }

        // Consulta direta ao eproc -----------------------------------------
        const erro = validarIntervalo(dataInicio, dataFim);
        if (erro) throw new HttpsError('invalid-argument', erro);
        if (config.competencias.length === 0) {
            throw new HttpsError('failed-precondition', 'Nenhuma competência configurada para a busca no eproc.');
        }

        const porCompetencia = await consultarEproc(config, dataInicio as string, dataFim as string);
        // O mesmo júri pode aparecer em duas competências: a lista final não repete.
        const sessoes = sessoesDaPauta(porCompetencia.flatMap((c) => c.linhas), config.termo);

        return {
            origem: 'eproc',
            termo: config.termo,
            resumo: porCompetencia.map((c) => ({
                codigo: c.codigo,
                rotulo: c.rotulo,
                registros: c.registros,
                sessoes: sessoesDaPauta(c.linhas, config.termo).length,
            })),
            linhas: linhasParaImportacao(sessoes, config.realizacao),
            fileName: `Pauta do eproc ${isoParaBr(dataInicio as string)} a ${isoParaBr(dataFim as string)} `
                + `(${config.competencias.map((c) => c.codigo).join(', ')})`,
        };
    }
);
