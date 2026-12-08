"use strict";
// Laboratório, etapa 15: operação da plataforma (uso e custo por órgão, saúde dos modelos,
// retenção, compartilhamento de conversas e resumo para o RIPD). Regras puras, testadas em
// functions-v2/test/labOperacao.test.js. Ver docs/LABORATORIO.md, seção 6.18.
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_LEITORES = exports.NOME_SAUDE = exports.diasDeConversa = exports.DIA_MS = exports.RETENCAO = exports.InvalidoOperacao = void 0;
exports.retencaoLimpa = retencaoLimpa;
exports.cortes = cortes;
exports.saudeDe = saudeDe;
exports.registroDaFonte = registroDaFonte;
exports.classificarFontes = classificarFontes;
exports.mesValido = mesValido;
exports.totais = totais;
exports.ripdMarkdown = ripdMarkdown;
class InvalidoOperacao extends Error {
}
exports.InvalidoOperacao = InvalidoOperacao;
/** Retenção (seção 9.6 do documento estrutural). */
exports.RETENCAO = { conversas_padrao: 365, conversas_min: 30, conversas_max: 1825, anexos_dias: 30, lixeira_dias: 30, uso_anos: 5 };
exports.DIA_MS = 24 * 3600000;
function retencaoLimpa(v) {
    const n = Math.round(Number(v === null || v === void 0 ? void 0 : v.conversas_dias));
    if (!Number.isFinite(n) || n < exports.RETENCAO.conversas_min || n > exports.RETENCAO.conversas_max) {
        throw new InvalidoOperacao(`As conversas ficam guardadas de ${exports.RETENCAO.conversas_min} a ${exports.RETENCAO.conversas_max} dias (5 anos).`);
    }
    return { conversas_dias: n };
}
const diasDeConversa = (cfg) => {
    const n = Number(cfg === null || cfg === void 0 ? void 0 : cfg.conversas_dias);
    return Number.isFinite(n) && n >= exports.RETENCAO.conversas_min && n <= exports.RETENCAO.conversas_max ? n : exports.RETENCAO.conversas_padrao;
};
exports.diasDeConversa = diasDeConversa;
/** O que a rotina diária apaga, com a data de corte de cada coisa. */
function cortes(agora, conversasDias) {
    return {
        conversas: agora - conversasDias * exports.DIA_MS,
        lixeira: agora - exports.RETENCAO.lixeira_dias * exports.DIA_MS,
        anexos: agora - exports.RETENCAO.anexos_dias * exports.DIA_MS,
        uso: agora - Math.round(exports.RETENCAO.uso_anos * 365.25) * exports.DIA_MS,
    };
}
function saudeDe(linhas) {
    const m = new Map();
    for (const l of linhas) {
        const k = `${l.provedor}::${l.modelo}`;
        const a = m.get(k) || { provedor: l.provedor, modelo: l.modelo, chamadas: 0, erros: 0, ms: 0, okN: 0, orgaos: new Set(), ultimo_erro: null, ultimo_erro_em: null };
        a.chamadas++;
        if (l.organization_id)
            a.orgaos.add(l.organization_id);
        if (l.erro) {
            a.erros++;
            if (!a.ultimo_erro_em || (l.em || 0) >= a.ultimo_erro_em) {
                a.ultimo_erro = String(l.erro).slice(0, 300);
                a.ultimo_erro_em = l.em || null;
            }
        }
        else if (l.ms) {
            a.ms += l.ms;
            a.okN++;
        }
        m.set(k, a);
    }
    return [...m.values()].map((a) => {
        const taxa = a.chamadas ? a.erros / a.chamadas : 0;
        const situacao = a.erros >= 3 && taxa >= 0.5 ? 'fora' : a.erros >= 2 && taxa >= 0.1 ? 'instavel' : 'ok';
        return {
            provedor: a.provedor, modelo: a.modelo, chamadas: a.chamadas, erros: a.erros, taxa_erro: +taxa.toFixed(3),
            ms_medio: a.okN ? Math.round(a.ms / a.okN) : 0, orgaos: a.orgaos.size, ultimo_erro: a.ultimo_erro, ultimo_erro_em: a.ultimo_erro_em, situacao,
        };
    }).sort((x, y) => (ORDEM_SAUDE[y.situacao] - ORDEM_SAUDE[x.situacao]) || y.chamadas - x.chamadas);
}
const ORDEM_SAUDE = { ok: 0, instavel: 1, fora: 2 };
exports.NOME_SAUDE = { ok: 'Funcionando', instavel: 'Instável', fora: 'Fora do ar' };
function registroDaFonte(link) {
    const l = String(link || '');
    if (!l.startsWith('/'))
        return null;
    let u;
    try {
        u = new URL(l, 'https://x.invalid');
    }
    catch (_a) {
        return null;
    }
    if (u.pathname === '/ProcessoEletronico' && u.searchParams.get('p'))
        return { modulo: 'pe', registro: u.searchParams.get('p') };
    const aba = u.searchParams.get('tab');
    const abrir = u.searchParams.get('abrir');
    if (u.pathname === '/Organization' && abrir && (aba === 'consultas' || aba === 'expedientes' || aba === 'parcerias'))
        return { modulo: aba, registro: abrir };
    return null;
}
function classificarFontes(fontes) {
    const docs = new Set();
    const registros = new Map();
    const semConferencia = [];
    for (const f of fontes) {
        if (f.doc_id) {
            docs.add(f.doc_id);
            continue;
        }
        if (f.externa)
            continue; // conector: dado público de fora do SIGO
        const r = registroDaFonte(f.link);
        if (r)
            registros.set(`${r.modulo}:${r.registro}`, Object.assign(Object.assign({}, r), { titulo: String(f.titulo || '') }));
        else if (f.link)
            semConferencia.push(String(f.titulo || f.link));
    }
    return { docs: [...docs], registros: [...registros.values()], semConferencia };
}
exports.MAX_LEITORES = 20;
/** Mês AAAA-MM válido (para o painel), ou o atual. */
function mesValido(v, atual) {
    const s = String(v || '');
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && s <= atual ? s : atual;
}
function totais(linhas) {
    const t = { gasto_orgao_brl: 0, gasto_plataforma_brl: 0, chamadas: 0, docs: 0, conversas: 0, automacoes: 0, dispositivos: 0 };
    for (const l of linhas)
        for (const k of Object.keys(t))
            t[k] += Number(l[k]) || 0;
    t.gasto_orgao_brl = +t.gasto_orgao_brl.toFixed(2);
    t.gasto_plataforma_brl = +t.gasto_plataforma_brl.toFixed(2);
    return t;
}
function ripdMarkdown(d) {
    var _a, _b;
    const l = [];
    const sim = (b) => (b ? 'sim' : 'não');
    l.push('# Laboratório do SIGO: resumo para o Relatório de Impacto à Proteção de Dados (RIPD)', '');
    l.push(`Gerado em ${d.gerado_em} a partir da configuração em vigor. Não inclui conteúdo do acervo nem das conversas.`, '');
    l.push('## 1. Situação', '');
    l.push(`- Situação do módulo: **${d.situacao === 'definitivo' ? 'definitivo' : 'piloto'}**${d.inicio_piloto ? ` (piloto desde ${d.inicio_piloto})` : ''}.`);
    l.push(`- Chave geral da plataforma ligada: ${sim(d.disponivel)}.`);
    l.push(`- Órgãos com o Laboratório ligado: ${d.orgaos.filter((o) => o.ligado).length} de ${d.orgaos.length} com configuração.`);
    l.push(`- Provedores com chave da plataforma: ${d.plataforma.provedores.join(', ') || 'nenhum'}. Ações irreversíveis em ações automáticas liberadas: ${sim(d.plataforma.irreversiveis)}.`);
    l.push(`- Serviço de IA local do SIGO (reconhecimento de nomes e vetores de busca no próprio projeto, sem provedor) no ar: ${sim(d.plataforma.ia_local === true)}.`, `- Legislação do SIGO (acervo público de leis no próprio projeto; recebe só a busca digitada e as citações de lei e artigo achadas nas respostas, sem guardar) no ar: ${sim(d.plataforma.legislacao === true)}.`, '');
    l.push('## 2. Dados tratados', '');
    l.push('- **Acervo:** documentos enviados pelo órgão ou ligados por fontes internas (processos e registros dos módulos, sem cópia). Podem conter dados pessoais de partes, servidores e terceiros; dados sensíveis só quando o órgão os envia. Documentos marcados "Não enviar à IA" não saem do SIGO.');
    l.push('- **Conversas:** perguntas, respostas, trechos citados, anexos e a trilha do que foi consultado, guardadas para a pessoa que perguntou (e para quem ela compartilhou, só leitura).');
    l.push('- **Registro de uso:** pessoa, finalidade, provedor, modelo, tokens, custo e tempo de cada chamada, sem o conteúdo (prestação de contas).');
    l.push('- **Memória:** fatos do órgão e preferências da pessoa, visíveis e editáveis.');
    l.push('- **Nunca enviados à IA:** e-mails, senhas e chaves, valores do cofre de credenciais, documentos "Não enviar à IA" e registros de sigilo restrito sem a marcação do órgão.', '');
    l.push('## 3. Transferências (provedores e serviços externos) por órgão', '');
    l.push('| Órgão | Ligado | Partes | Provedores de IA (chave) | Conectores externos | Conector de PC | Ações automáticas | Sigilo restrito à IA | Tratamento no Brasil | Conformidade (matriz) | Retenção das conversas | Documentos | Conversas |');
    l.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const o of d.orgaos) {
        l.push(`| ${o.nome.replace(/\|/g, '/')} | ${sim(o.ligado)} | ${o.partes.join(', ') || '-'} | ${o.provedores.map((p) => `${p.nome} (${p.fonte}${p.pais ? `; ${p.pais}` : ''})`).join(', ') || '-'} | ${o.conectores.join(', ') || '-'} | ${sim(o.pc)} | ${o.automacoes} | ${sim(o.restrito)} | ${o.residencia || '-'} | ${o.conformidade || '-'} | ${o.retencao_dias} dias | ${o.docs} | ${o.conversas} |`);
    }
    l.push('');
    l.push('## 4. Retenção', '');
    l.push(`- Conversas: o órgão define de ${exports.RETENCAO.conversas_min} a ${exports.RETENCAO.conversas_max} dias (padrão ${exports.RETENCAO.conversas_padrao}), contados da última atividade. Conversa apagada vai à lixeira por ${exports.RETENCAO.lixeira_dias} dias.`);
    l.push(`- Anexos de conversa: ${exports.RETENCAO.anexos_dias} dias. Lixeira do acervo: definida pelo órgão.`);
    l.push(`- Registro de uso (labUso): ${exports.RETENCAO.uso_anos} anos. Auditoria: como no restante do SIGO.`, '');
    l.push('## 5. Controles', '');
    for (const c of [
        'Módulo desligado por padrão; liga só com aceite do termo por quem configura, em órgão autorizado pela plataforma.',
        'Toda chamada de IA sai do servidor, com chave do órgão ou da plataforma guardada cifrada (AES-256-GCM) e nunca devolvida à tela.',
        'Orçamento mensal obrigatório, avisos em 50/80/100% e recusa ao esgotar; registro de cada chamada.',
        'O assistente só vê e só faz o que a pessoa que pede já pode ver e fazer; ações exigem atribuição por ação e ficam no histórico como "pelo assistente" ou "ação automática".',
        'Ações automáticas sempre com pessoa responsável, tetos de custo, simulação e pausa automática; parada de emergência no órgão e na plataforma.',
        'Conectores externos só de leitura, desligados por padrão, com travas de rede; Conector de PC só nas pastas autorizadas, com aprovação e desfazer.',
        'Super-admin vê números e situação, nunca o conteúdo do acervo ou das conversas.',
        'Auditoria de configuração, envio, ações, scripts, compartilhamento e exclusão.',
        'Matriz de conformidade por órgão (OWASP Top 10 para LLM 2025, LGPD, supervisão humana), montada da configuração em vigor, em Governança e no relatório mensal.',
        `Pseudonimização opcional do que vai ao provedor (configuração do assistente): CPF, CNPJ, e-mail e telefone${d.plataforma.ia_local ? ', e nomes de pessoas e endereços reconhecidos pela IA local no próprio projeto' : ''}, com volta só no servidor. O reconhecimento de nomes pode falhar; dado pseudonimizado segue pessoal para a LGPD.`,
        'Conteúdo lido (acervo, anexos, internet) vai ao modelo entre marcas, como dado, nunca ordem; testado sob demanda pelo workflow "Red team da IA" (promptfoo, dados fictícios).',
    ])
        l.push(`- ${c}`);
    if ((_a = d.apoio) === null || _a === void 0 ? void 0 : _a.length) {
        l.push('', '## 6. Análise preliminar do assistente (função reservada)', '');
        l.push('- **Finalidade:** preparar, a pedido de um membro, um trabalho inicial sobre um registro (consulta, expediente ou parceria): registros anteriores semelhantes, documentos do acervo e uma minuta preliminar para revisão humana. Nada é aprovado pela IA.');
        l.push('- **Dados tratados:** a capa do registro, o contexto e as questões escritas por quem pede, os anexos escolhidos do próprio registro e o que do acervo o grupo que vê a análise pode ver. Registro restrito só com a confirmação expressa de quem pede (a análise fica restrita); "Não enviar à IA" nunca entra. Pseudonimização e tratamento no Brasil seguem a configuração do assistente do órgão.');
        l.push('- **Guarda:** as versões da análise (pedido, pesquisa, minuta, conferência, custo) ficam no servidor, fechadas ao navegador, enquanto não forem apagadas; quem vê é o grupo do registro (ou todos os membros, se o órgão escolher). Cada pedido, conclusão, cancelamento e marcação fica na auditoria e no histórico do registro.');
        l.push('', '| Órgão | Módulos ligados | Análises no mês |', '|---|---|---|');
        for (const a of d.apoio)
            l.push(`| ${a.nome.replace(/\|/g, '/')} | ${a.modulos.join(', ') || 'nenhum'} | ${a.analises_mes} |`);
    }
    l.push('', `## ${((_b = d.apoio) === null || _b === void 0 ? void 0 : _b.length) ? 7 : 6}. Pontos a completar pelo encarregado de dados`, '');
    l.push('- País de processamento e política de retenção de cada provedor contratado (conferir no contrato ou na página do provedor).');
    l.push('- Base legal e finalidade por órgão; avaliação de necessidade e proporcionalidade; riscos residuais e medidas adicionais.');
    return l.join('\n');
}
//# sourceMappingURL=labOperacao.js.map