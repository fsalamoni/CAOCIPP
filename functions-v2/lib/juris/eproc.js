"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buscarJurisEproc = void 0;
const vinculo_1 = require("../shared/vinculo");
const admin = require("../shared/admin");
const https_1 = require("firebase-functions/v2/https");
const jurimetria_1 = require("../shared/jurimetria");
const eprocPauta_1 = require("../shared/eprocPauta");
const MAX_HTML_BYTES = 15 * 1024 * 1024;
const TEMPO_POR_PEDIDO_MS = 45000;
const AGENTE = 'SIGO-Jurimetria/1.0 (consulta da pauta publica de audiencias)';
/** Em teste local (emulador), a pauta pode vir de um servidor falso. */
function urlDaPauta(config) {
    const teste = process.env.EPROC_URL_TESTE;
    if (teste && process.env.FUNCTIONS_EMULATOR === 'true')
        return teste;
    return config.url;
}
function indisponivel(detalhe) {
    return new https_1.HttpsError('unavailable', `O eproc não respondeu à consulta (${detalhe}). Tente de novo em alguns minutos ou, `
        + 'se continuar, faça a consulta no eproc, salve a página (Ctrl+S) e envie o arquivo aqui.');
}
async function pedir(url, init) {
    try {
        return await fetch(url, Object.assign(Object.assign({}, init), { redirect: 'follow', signal: AbortSignal.timeout(TEMPO_POR_PEDIDO_MS), headers: Object.assign({ 'User-Agent': AGENTE, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'pt-BR,pt;q=0.9' }, init.headers) }));
    }
    catch (err) {
        const nome = err === null || err === void 0 ? void 0 : err.name;
        throw indisponivel(nome === 'TimeoutError' ? 'demorou demais' : 'sem conexão');
    }
}
/** Um redirecionamento não pode levar o servidor para fora de um tribunal. */
function conferirDestino(res) {
    if (process.env.FUNCTIONS_EMULATOR === 'true' && process.env.EPROC_URL_TESTE)
        return;
    if (res.url && !(0, eprocPauta_1.urlEprocPermitida)(res.url)) {
        throw new https_1.HttpsError('failed-precondition', 'O eproc redirecionou a consulta para fora de um endereço .jus.br. Nada foi trazido.');
    }
}
async function lerResposta(res) {
    const bytes = Buffer.from(await res.arrayBuffer());
    return (0, eprocPauta_1.decodificarPagina)(bytes, res.headers.get('content-type') || '');
}
/** Cookies da sessão anônima que o eproc abre ao mostrar o formulário. */
function cookiesDe(res) {
    const lista = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return lista.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}
async function consultarEproc(config, inicio, fim) {
    const url = urlDaPauta(config);
    const abertura = await pedir(url, { method: 'GET' });
    if (!abertura.ok)
        throw indisponivel(`código ${abertura.status}`);
    conferirDestino(abertura);
    const paginaInicial = await lerResposta(abertura);
    const campos = (0, eprocPauta_1.camposDoFormulario)(paginaInicial);
    if (Object.keys(campos).length === 0) {
        const situacao = (0, eprocPauta_1.lerPautaEproc)(paginaInicial).situacao;
        if (situacao === 'indisponivel')
            throw indisponivel('o eproc informou que está fora do ar');
        throw new https_1.HttpsError('failed-precondition', 'A página da pauta do eproc mudou e o SIGO não achou o formulário de consulta. '
            + 'Confira o endereço em Painel Administrativo → Jurimetria → Importação.');
    }
    const cookie = cookiesDe(abertura);
    const resultado = [];
    for (const comp of config.competencias) {
        const res = await pedir(url, {
            method: 'POST',
            body: (0, eprocPauta_1.corpoDaConsulta)(campos, comp.codigo, inicio, fim),
            headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded', Referer: url }, (cookie ? { Cookie: cookie } : {})),
        });
        if (!res.ok)
            throw indisponivel(`código ${res.status} na competência ${comp.codigo}`);
        conferirDestino(res);
        const leitura = (0, eprocPauta_1.lerPautaEproc)(await lerResposta(res));
        if (leitura.situacao === 'indisponivel')
            throw indisponivel('o eproc informou que está fora do ar');
        if (leitura.situacao === 'desconhecida') {
            throw new https_1.HttpsError('failed-precondition', `A resposta do eproc para a competência ${comp.codigo} veio num formato que o SIGO não reconhece. `
                + 'O eproc pode ter mudado a página; avise o suporte do SIGO.');
        }
        // Defesa: a página tem de ser a da competência pedida.
        if (leitura.competencia && leitura.competencia !== comp.codigo) {
            throw new https_1.HttpsError('failed-precondition', `O eproc devolveu a competência ${leitura.competencia} quando a pedida era ${comp.codigo}. Nada foi trazido.`);
        }
        resultado.push(Object.assign(Object.assign({}, comp), { registros: leitura.linhas.length, linhas: leitura.linhas }));
    }
    return resultado;
}
exports.buscarJurisEproc = (0, https_1.onCall)({
    region: 'southamerica-east1',
    memory: '512MiB',
    timeoutSeconds: 300,
}, async (request) => {
    var _a;
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'Usuário deve estar autenticado');
    }
    const { organizationId, dataInicio, dataFim, html, fileName } = request.data || {};
    if (!organizationId || typeof organizationId !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'organizationId é obrigatório');
    }
    const db = admin.firestore();
    const userId = request.auth.uid;
    const membershipSnap = await db.collection('userOrganizations').doc(`${userId}_${organizationId}`).get();
    if (!membershipSnap.exists || (0, vinculo_1.vinculoBloqueado)(membershipSnap.data())) {
        throw new https_1.HttpsError('permission-denied', 'Você não é membro desta organização');
    }
    const orgSnap = await db.collection('organizations').doc(organizationId).get();
    if (!orgSnap.exists)
        throw new https_1.HttpsError('not-found', 'Organização não encontrada');
    const settings = (0, jurimetria_1.resolveJurimetriaSettings)(orgSnap.data());
    const config = settings.eproc;
    if (!config.ativa) {
        throw new https_1.HttpsError('failed-precondition', 'A busca no eproc está desligada na configuração da Jurimetria.');
    }
    // Página salva pelo navegador -------------------------------------
    if (typeof html === 'string' && html) {
        const bytes = Buffer.from(html, 'base64');
        if (bytes.length === 0 || bytes.length > MAX_HTML_BYTES) {
            throw new https_1.HttpsError('invalid-argument', 'Envie a página salva do eproc (até 15 MB).');
        }
        const leitura = (0, eprocPauta_1.lerPautaEproc)((0, eprocPauta_1.decodificarPagina)(bytes));
        if (leitura.situacao !== 'ok') {
            throw new https_1.HttpsError('invalid-argument', 'Este arquivo não é a página de pauta do eproc com resultados. No eproc, faça a consulta, '
                + 'espere a lista aparecer e salve com Ctrl+S ("Página da Web, completa" ou "somente HTML").');
        }
        const sessoes = (0, eprocPauta_1.sessoesDaPauta)(leitura.linhas, config.termo);
        const rotulo = ((_a = config.competencias.find((c) => c.codigo === leitura.competencia)) === null || _a === void 0 ? void 0 : _a.rotulo) || '';
        return {
            origem: 'arquivo',
            termo: config.termo,
            resumo: [{ codigo: leitura.competencia, rotulo, registros: leitura.linhas.length, sessoes: sessoes.length }],
            linhas: (0, eprocPauta_1.linhasParaImportacao)(sessoes, config.realizacao),
            fileName: `Pauta do eproc (arquivo ${String(fileName || '').slice(0, 120) || 'salvo'})`,
        };
    }
    // Consulta direta ao eproc -----------------------------------------
    const erro = (0, eprocPauta_1.validarIntervalo)(dataInicio, dataFim);
    if (erro)
        throw new https_1.HttpsError('invalid-argument', erro);
    if (config.competencias.length === 0) {
        throw new https_1.HttpsError('failed-precondition', 'Nenhuma competência configurada para a busca no eproc.');
    }
    const porCompetencia = await consultarEproc(config, dataInicio, dataFim);
    // O mesmo júri pode aparecer em duas competências: a lista final não repete.
    const sessoes = (0, eprocPauta_1.sessoesDaPauta)(porCompetencia.flatMap((c) => c.linhas), config.termo);
    return {
        origem: 'eproc',
        termo: config.termo,
        resumo: porCompetencia.map((c) => ({
            codigo: c.codigo,
            rotulo: c.rotulo,
            registros: c.registros,
            sessoes: (0, eprocPauta_1.sessoesDaPauta)(c.linhas, config.termo).length,
        })),
        linhas: (0, eprocPauta_1.linhasParaImportacao)(sessoes, config.realizacao),
        fileName: `Pauta do eproc ${(0, eprocPauta_1.isoParaBr)(dataInicio)} a ${(0, eprocPauta_1.isoParaBr)(dataFim)} `
            + `(${config.competencias.map((c) => c.codigo).join(', ')})`,
    };
});
//# sourceMappingURL=eproc.js.map