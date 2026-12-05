"use strict";
// ============================================================================
// Laboratório, etapa 14 (D6): ações automáticas, scripts e Conector de PC
// (docs/LABORATORIO.md, seção 6.17). Regras puras: o servidor
// (laboratorio/automacoes.ts e conectorPC.ts) e o teste chamam.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.VALIDADE_COMANDO_MS = exports.PRAZO_CODIGO_MS = exports.ALFABETO_CODIGO = exports.SITUACOES_COMANDO = exports.precisaAprovar = exports.nomeCofre = exports.credenciaisUsadas = exports.PASSOS_PC_ALTERAM = exports.NOME_PASSO = exports.PASSOS_PC = exports.PASSOS_WEB = exports.NOME_TIPO_SCRIPT = exports.TIPOS_SCRIPT = exports.mesDe = exports.NOME_ENTREGA = exports.ENTREGAS = exports.NOME_MODO_AUTO = exports.MODOS_AUTO = exports.FONTE_EVENTO = exports.NOME_EVENTO = exports.EVENTOS = exports.NOME_GATILHO = exports.GATILHOS = exports.LIMITES = exports.InvalidoAutomacao = void 0;
exports.relatorioLimpo = relatorioLimpo;
exports.specDaRodada = specDaRodada;
exports.automacaoLimpa = automacaoLimpa;
exports.proximaAgenda = proximaAgenda;
exports.rodaNaAutomacao = rodaNaAutomacao;
exports.versaoLimpa = versaoLimpa;
exports.preencherModelo = preencherModelo;
exports.passosPC = passosPC;
exports.extrairEntre = extrairEntre;
exports.politicaLimpa = politicaLimpa;
exports.assinarComando = assinarComando;
const crypto_1 = require("crypto");
const labConectores_1 = require("./labConectores");
const labRelatorios_1 = require("./labRelatorios");
class InvalidoAutomacao extends Error {
}
exports.InvalidoAutomacao = InvalidoAutomacao;
exports.LIMITES = { automacoes: 30, scripts: 50, passos: 20, cofre: 30, pedido: 4000, dispositivos_pessoa: 5 };
// ---------------------------------------------------------------- ações automáticas
exports.GATILHOS = ['agenda', 'evento', 'comando'];
exports.NOME_GATILHO = { agenda: 'Agenda (dias e hora)', evento: 'Evento (registro novo num módulo)', comando: 'Comando (botão Rodar agora)' };
exports.EVENTOS = ['pe_autuado', 'consulta_criada', 'expediente_criado', 'parceria_criada'];
exports.NOME_EVENTO = {
    pe_autuado: 'Processo eletrônico autuado', consulta_criada: 'Consulta criada', expediente_criado: 'Expediente criado', parceria_criada: 'Parceria criada',
};
/** Onde o evento é procurado (registro novo = criado depois da última rodada) e como vira contexto do turno. */
exports.FONTE_EVENTO = {
    pe_autuado: { colecao: 'secProcessos', campo: 'created_at', modulo: 'pe', rotulo: 'Processo' },
    consulta_criada: { colecao: 'processes', campo: 'created_at', modulo: 'consultas', rotulo: 'Consulta' },
    expediente_criado: { colecao: 'expedientes', campo: 'created_at', modulo: 'expedientes', rotulo: 'Expediente' },
    parceria_criada: { colecao: 'parcerias', campo: 'created_at', modulo: 'parcerias', rotulo: 'Parceria' },
};
exports.MODOS_AUTO = ['propor', 'reversiveis', 'tudo'];
exports.NOME_MODO_AUTO = {
    propor: 'Só propor (a pessoa responsável aprova)', reversiveis: 'Executar as reversíveis e propor o resto', tudo: 'Executar tudo (irreversíveis só com justificativa e a chave da plataforma)',
};
/** Relatório agendado (6.78): em vez do pedido ao assistente, a ação monta um relatório do 6.72, sem IA, e entrega. */
exports.ENTREGAS = ['notificacao', 'email', 'ambos'];
exports.NOME_ENTREGA = { notificacao: 'Notificação no SIGO', email: 'E-mail', ambos: 'Notificação e e-mail' };
/** Relatório limpo da ação (sem datas fixas: o período é "os últimos N dias", contado em cada rodada; 0 = tudo). */
function relatorioLimpo(v) {
    const spec = (0, labRelatorios_1.specLimpa)(Object.assign(Object.assign({}, ((v === null || v === void 0 ? void 0 : v.spec) || {})), { desde: '', ate: '' }));
    if (!spec)
        return null;
    return { spec, periodo_dias: Math.round(num(v === null || v === void 0 ? void 0 : v.periodo_dias, 0, 3650, 0)), entrega: exports.ENTREGAS.includes(v === null || v === void 0 ? void 0 : v.entrega) ? v.entrega : 'notificacao' };
}
/** O pedido de relatório desta rodada: `hoje` (AAAA-MM-DD, Brasília) menos o período vira o "desde". */
function specDaRodada(r, hoje) {
    if (!r.periodo_dias)
        return r.spec;
    return Object.assign(Object.assign({}, r.spec), { desde: new Date(Date.parse(`${hoje}T00:00:00Z`) - r.periodo_dias * 86400000).toISOString().slice(0, 10) });
}
const txt = (v, max) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const linha = (v, max) => txt(v, max).replace(/\s+/g, ' ');
const idOk = (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v || '')) ? String(v) : '');
const num = (v, min, max, padrao) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };
/** Automação limpa. `ids` = ids já usados (o novo recebe um id livre). Sem responsável ou pedido, recusa. */
function automacaoLimpa(v, idNovo) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const nome = linha(v === null || v === void 0 ? void 0 : v.nome, 80);
    if (!nome)
        throw new InvalidoAutomacao('Dê um nome à ação automática.');
    const relatorio = (v === null || v === void 0 ? void 0 : v.relatorio) ? relatorioLimpo(v.relatorio) : null;
    if ((v === null || v === void 0 ? void 0 : v.relatorio) && !relatorio)
        throw new InvalidoAutomacao('Escolha sobre o que é o relatório.');
    if (relatorio && ((_a = v === null || v === void 0 ? void 0 : v.gatilho) === null || _a === void 0 ? void 0 : _a.tipo) === 'evento')
        throw new InvalidoAutomacao('Relatório roda por agenda ou pelo botão, não por evento.');
    const pedido = txt(v === null || v === void 0 ? void 0 : v.pedido, exports.LIMITES.pedido);
    if (!pedido && !relatorio)
        throw new InvalidoAutomacao('Escreva o que o assistente deve fazer (o pedido).');
    const responsavel = idOk(v === null || v === void 0 ? void 0 : v.responsavel);
    if (!responsavel)
        throw new InvalidoAutomacao('Escolha a pessoa responsável (em nome de quem a ação roda).');
    const tipo = exports.GATILHOS.includes((_b = v === null || v === void 0 ? void 0 : v.gatilho) === null || _b === void 0 ? void 0 : _b.tipo) ? v.gatilho.tipo : 'comando';
    const dias = [...new Set((Array.isArray((_c = v === null || v === void 0 ? void 0 : v.gatilho) === null || _c === void 0 ? void 0 : _c.dias) ? v.gatilho.dias : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(String((_d = v === null || v === void 0 ? void 0 : v.gatilho) === null || _d === void 0 ? void 0 : _d.hora)) ? String(v.gatilho.hora) : '08:00';
    if (tipo === 'agenda' && !dias.length)
        throw new InvalidoAutomacao('Escolha ao menos um dia da semana na agenda.');
    const evento = exports.EVENTOS.includes((_e = v === null || v === void 0 ? void 0 : v.gatilho) === null || _e === void 0 ? void 0 : _e.evento) ? v.gatilho.evento : 'pe_autuado';
    const modo = exports.MODOS_AUTO.includes(v === null || v === void 0 ? void 0 : v.modo) ? v.modo : 'propor';
    const justificativa = txt(v === null || v === void 0 ? void 0 : v.justificativa, 500);
    if (modo === 'tudo' && !relatorio && justificativa.length < 20)
        throw new InvalidoAutomacao('No modo "Executar tudo", escreva a justificativa (ao menos 20 caracteres).');
    return {
        // Relatório: sem pedido, perfil, script nem ações (nada passa por modelo de IA).
        relatorio,
        id: idOk(v === null || v === void 0 ? void 0 : v.id) || idNovo, nome, finalidade: txt(v === null || v === void 0 ? void 0 : v.finalidade, 500), ativa: (v === null || v === void 0 ? void 0 : v.ativa) === true,
        gatilho: { tipo, dias, hora, evento }, pedido: relatorio ? '' : pedido, perfil: relatorio ? '' : idOk(v === null || v === void 0 ? void 0 : v.perfil), esforco: ['rapido', 'padrao', 'profundo'].includes(v === null || v === void 0 ? void 0 : v.esforco) ? v.esforco : 'padrao',
        modo: relatorio ? 'propor' : modo, justificativa: relatorio ? '' : justificativa, responsavel,
        disparam: [...new Set((Array.isArray(v === null || v === void 0 ? void 0 : v.disparam) ? v.disparam : []).map(idOk).filter(Boolean))].slice(0, 200),
        script: relatorio ? '' : idOk(v === null || v === void 0 ? void 0 : v.script),
        limites: {
            teto_execucao_brl: num((_f = v === null || v === void 0 ? void 0 : v.limites) === null || _f === void 0 ? void 0 : _f.teto_execucao_brl, 0.05, 50, 1),
            teto_mes_brl: num((_g = v === null || v === void 0 ? void 0 : v.limites) === null || _g === void 0 ? void 0 : _g.teto_mes_brl, 0.1, 5000, 20),
            max_itens: Math.round(num((_h = v === null || v === void 0 ? void 0 : v.limites) === null || _h === void 0 ? void 0 : _h.max_itens, 1, 50, 10)),
        },
    };
}
/**
 * Próxima rodada da agenda depois de `agora` (ms), no horário de Brasília.
 * ponytail: UTC−3 fixo (o Brasil não tem horário de verão desde 2019); fuso por órgão se um dia precisar.
 */
function proximaAgenda(dias, hora, agora) {
    if (!dias.length)
        return null;
    const [h, m] = hora.split(':').map(Number);
    const OFF = 3 * 3600000;
    const local = new Date(agora - OFF);
    for (let k = 0; k <= 7; k++) {
        const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + k, h, m));
        const t = d.getTime() + OFF;
        if (t > agora && dias.includes(d.getUTCDay()))
            return t;
    }
    return null;
}
/** Ação do catálogo roda sozinha numa automação? (reversível nos modos que executam; irreversível só em "tudo" com a chave da plataforma). */
function rodaNaAutomacao(modo, acao, irreversiveisLiberadas) {
    if (modo === 'propor')
        return false;
    if (acao.irreversivel)
        return modo === 'tudo' && irreversiveisLiberadas;
    return acao.reversivel;
}
/** Mês (AAAA-MM, horário de Brasília) para o teto mensal. */
const mesDe = (t) => new Date(t - 3 * 3600000).toISOString().slice(0, 7);
exports.mesDe = mesDe;
// ---------------------------------------------------------------- scripts
exports.TIPOS_SCRIPT = ['web', 'pc'];
exports.NOME_TIPO_SCRIPT = { web: 'Web (roda no servidor, só sites públicos dos domínios da lista)', pc: 'PC (roda no Conector de PC: pastas autorizadas e intranet)' };
exports.PASSOS_WEB = ['abrir', 'extrair', 'resultado'];
/** No PC também valem abrir/extrair/resultado (páginas da intranet que só o computador alcança). */
exports.PASSOS_PC = ['listar', 'ler', 'criar_pasta', 'mover', 'renomear', 'abrir', 'extrair', 'resultado'];
exports.NOME_PASSO = {
    abrir: 'Abrir endereço', extrair: 'Extrair texto', resultado: 'Resultado',
    listar: 'Listar pasta', ler: 'Ler arquivo de texto', criar_pasta: 'Criar pasta', mover: 'Mover arquivo', renomear: 'Renomear arquivo',
};
/** Passos de PC que mudam arquivos (pedem aprovação, salvo "sempre" do dono, e têm desfazer). */
exports.PASSOS_PC_ALTERAM = new Set(['criar_pasta', 'mover', 'renomear']);
const variavel = (v) => (/^[a-z][a-z0-9_]{0,30}$/.test(String(v || '')) ? String(v) : '');
/** Domínio da lista: nome com ponto (`*.` vale para os subdomínios); localhost e 127.0.0.1 só servem aos testes (o servidor recusa fora do emulador). */
const dominio = (v) => {
    const d = linha(v, 200).toLowerCase().replace(/^https?:\/\//, '').replace(/[/:?#].*$/, '');
    return /^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) || d === 'localhost' || d === '127.0.0.1' ? d : '';
};
const urlTeste = (u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u);
const caminho = (v) => {
    const c = linha(v, 400);
    if (/(^|[\\/])\.\.([\\/]|$)/.test(c))
        throw new InvalidoAutomacao(`Caminho com ".." não é aceito: ${c}`);
    return c;
};
/** Passos limpos do script (declarativos: nada de código livre). */
function versaoLimpa(v) {
    const tipo = (v === null || v === void 0 ? void 0 : v.tipo) === 'pc' ? 'pc' : 'web';
    const lista = Array.isArray(v === null || v === void 0 ? void 0 : v.passos) ? v.passos.slice(0, exports.LIMITES.passos) : [];
    const passos = lista.map((p, i) => {
        const t = String((p === null || p === void 0 ? void 0 : p.tipo) || '');
        const n = `Passo ${i + 1}`;
        if (!(tipo === 'web' ? exports.PASSOS_WEB : exports.PASSOS_PC).includes(t)) {
            throw new InvalidoAutomacao(`${n}: tipo de passo "${t}" não existe em script de ${tipo === 'web' ? 'web' : 'PC'}.`);
        }
        if (t === 'abrir' || t === 'extrair' || t === 'resultado') {
            if (tipo === 'pc' && /\{\{\s*cofre\./.test(JSON.stringify(p)))
                throw new InvalidoAutomacao(`${n}: credenciais do cofre não saem do servidor (scripts de PC não as usam).`);
            if (t === 'abrir') {
                const url = linha(p.url, 600);
                // Web: https (o servidor ainda confere o DNS). PC: http também, porque a intranet costuma não ter certificado.
                if (!(/^https:\/\//.test(url) || urlTeste(url) || (tipo === 'pc' && /^http:\/\//.test(url))))
                    throw new InvalidoAutomacao(`${n}: o endereço começa com https://${tipo === 'pc' ? ' ou http://' : ''}.`);
                const campos = Object.fromEntries(Object.entries(p.campos && typeof p.campos === 'object' ? p.campos : {}).slice(0, 20)
                    .map(([k, x]) => [linha(k, 60), linha(x, 300)]).filter(([k]) => k));
                return { tipo: t, url, metodo: p.metodo === 'POST' ? 'POST' : 'GET', campos, guardar_em: variavel(p.guardar_em) || 'pagina' };
            }
            if (t === 'extrair') {
                const de = variavel(p.de) || 'pagina';
                const inicio = linha(p.inicio, 200);
                const fim = linha(p.fim, 200);
                if (!inicio)
                    throw new InvalidoAutomacao(`${n}: diga o texto que vem antes do trecho.`);
                return { tipo: t, de, inicio, fim, guardar_em: variavel(p.guardar_em) || 'trecho' };
            }
            if (t === 'resultado') {
                const texto = txt(p.texto, 4000);
                if (/\{\{\s*cofre\./.test(texto))
                    throw new InvalidoAutomacao(`${n}: o resultado não pode levar credencial do cofre.`);
                return { tipo: t, texto: texto || '{{trecho}}' };
            }
        }
        const obrig = (v, o) => { if (!v)
            throw new InvalidoAutomacao(`${n}: diga ${o}.`); return v; };
        if (t === 'listar' || t === 'criar_pasta')
            return { tipo: t, pasta: obrig(caminho(p.pasta), 'a pasta') };
        if (t === 'ler')
            return { tipo: t, arquivo: obrig(caminho(p.arquivo), 'o arquivo') };
        if (t === 'mover')
            return { tipo: t, de: obrig(caminho(p.de), 'o arquivo de origem'), para: obrig(caminho(p.para), 'a pasta de destino') };
        const novo = linha(p.novo_nome, 200);
        if (!novo || /[\\/]/.test(novo))
            throw new InvalidoAutomacao(`${n}: o novo nome é obrigatório e não leva barra.`);
        return { tipo: t, arquivo: obrig(caminho(p.arquivo), 'o arquivo'), novo_nome: novo };
    });
    if (!passos.length)
        throw new InvalidoAutomacao('O script precisa de ao menos um passo.');
    const abre = passos.some((p) => p.tipo === 'abrir');
    const dominios = abre ? [...new Set((Array.isArray(v === null || v === void 0 ? void 0 : v.dominios) ? v.dominios : []).map(dominio).filter(Boolean))].slice(0, 20) : [];
    if (abre && !dominios.length)
        throw new InvalidoAutomacao('Diga os domínios que o script pode abrir (um por linha).');
    // O domínio de cada endereço é fixo e da lista (o Conector de PC confere de novo; no servidor, buscarSeguro também).
    passos.forEach((p, i) => {
        var _a;
        if (p.tipo !== 'abrir')
            return;
        const host = ((_a = /^https?:\/\/([^/?#]*)/i.exec(String(p.url))) === null || _a === void 0 ? void 0 : _a[1]) || '';
        if (host.includes('{{'))
            throw new InvalidoAutomacao(`Passo ${i + 1}: o domínio do endereço não pode ter variável.`);
        if (!(0, labConectores_1.dominioPermitido)(host.replace(/:\d+$/, ''), dominios))
            throw new InvalidoAutomacao(`Passo ${i + 1}: o domínio ${host} não está na lista do script.`);
    });
    const entradas = (Array.isArray(v === null || v === void 0 ? void 0 : v.entradas) ? v.entradas : []).slice(0, 10)
        .map((e) => ({ nome: variavel(e === null || e === void 0 ? void 0 : e.nome), rotulo: linha(e === null || e === void 0 ? void 0 : e.rotulo, 80), padrao: linha(e === null || e === void 0 ? void 0 : e.padrao, 300) }))
        .filter((e) => e.nome).map((e) => (Object.assign(Object.assign({}, e), { rotulo: e.rotulo || e.nome })));
    return { tipo, passos, dominios, entradas };
}
/** Troca {{nome}} pelas variáveis; {{cofre.X}} só onde `cofre` foi passado (nunca no resultado). */
function preencherModelo(t, vars, cofre, manter = false) {
    // manter: variáveis desconhecidas ficam como estão (p.ex. {{trecho}} de um script de PC, preenchido só no computador).
    return t.replace(/\{\{\s*(cofre\.)?([a-z][a-z0-9_]*)\s*\}\}/gi, (m, c, k) => (c ? (cofre && k in cofre ? cofre[k] : m) : (k in vars ? vars[k] : manter ? m : '')));
}
/** Passos de um script de PC com as entradas preenchidas (valor dado ou padrão); {{trecho}} e afins ficam para o computador. */
function passosPC(v, entradas) {
    const vals = Object.fromEntries(v.entradas.map((e) => { var _a; return [e.nome, JSON.stringify(String((_a = entradas[e.nome]) !== null && _a !== void 0 ? _a : e.padrao)).slice(1, -1)]; }));
    return versaoLimpa(Object.assign(Object.assign({}, v), { passos: JSON.parse(preencherModelo(JSON.stringify(v.passos), vals, undefined, true)) })).passos;
}
/** Credenciais do cofre que o script usa. */
const credenciaisUsadas = (v) => { var _a; return [...new Set(((_a = JSON.stringify(v.passos).match(/\{\{\s*cofre\.([a-z][a-z0-9_]*)\s*\}\}/gi)) === null || _a === void 0 ? void 0 : _a.map((m) => m.replace(/[{}\s]/g, '').slice(6))) || [])]; };
exports.credenciaisUsadas = credenciaisUsadas;
/** Trecho entre dois marcadores (sem diferenciar maiúsculas); sem fim, até 2.000 caracteres. */
function extrairEntre(texto, inicio, fim) {
    const baixo = texto.toLowerCase();
    const i = baixo.indexOf(inicio.toLowerCase());
    if (i < 0)
        return '';
    const de = i + inicio.length;
    const f = fim ? baixo.indexOf(fim.toLowerCase(), de) : -1;
    return texto.slice(de, f >= 0 ? f : de + 2000).trim();
}
const nomeCofre = (v) => (/^[a-z][a-z0-9_]{0,30}$/.test(String(v || '')) ? String(v) : '');
exports.nomeCofre = nomeCofre;
// ---------------------------------------------------------------- Conector de PC
/** Política do dono por tipo de passo que altera: "perguntar" (padrão) ou "sempre". Ler e listar não pedem. */
function politicaLimpa(v) {
    return Object.fromEntries([...exports.PASSOS_PC_ALTERAM].map((t) => [t, (v === null || v === void 0 ? void 0 : v[t]) === 'sempre' ? 'sempre' : 'perguntar']));
}
const precisaAprovar = (passos, politica) => passos.some((p) => exports.PASSOS_PC_ALTERAM.has(p.tipo) && politica[p.tipo] !== 'sempre');
exports.precisaAprovar = precisaAprovar;
exports.SITUACOES_COMANDO = ['aguardando', 'na_fila', 'executando', 'concluido', 'falhou', 'cancelado', 'recusado'];
/** Código de pareamento: 8 caracteres sem letras ambíguas, válido por 10 minutos. */
exports.ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
exports.PRAZO_CODIGO_MS = 10 * 60000;
exports.VALIDADE_COMANDO_MS = 15 * 60000;
/** Assinatura do comando ao Conector de PC: HMAC-SHA256 com o hash do token (o conector, que tem o token, calcula o mesmo). */
function assinarComando(tokenHash, c) {
    return (0, crypto_1.createHmac)('sha256', tokenHash).update(JSON.stringify({ id: c.id, passos: c.passos, dominios: c.dominios, expira_em: c.expira_em })).digest('hex');
}
//# sourceMappingURL=labAutomacoes.js.map