"use strict";
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pronto = pronto;
exports.consultarRelatorio = consultarRelatorio;
exports.arquivoRelatorio = arquivoRelatorio;
const XLSX = require("xlsx");
const permissions_1 = require("../shared/permissions");
const secretaria_1 = require("../shared/secretaria");
const fluxoRecursal_1 = require("../shared/fluxoRecursal");
const panoramaModulos_1 = require("../shared/panoramaModulos");
const labFontes_1 = require("../shared/labFontes");
const R = require("../shared/labRelatorios");
const ferramentas_1 = require("./ferramentas");
const NOME_QUADRO = { consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };
const ABA = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
const GRUPO_DO_TEMA = {
    consultas: 'consultas', expedientes: 'expedientes', parcerias: 'parcerias', processo_eletronico: 'processo_eletronico', fluxo_recursal: 'fluxo_recursal', membros: 'estrutura',
};
const d10 = (v) => String(v || '').slice(0, 10);
function exigir(tema, a) {
    const g = GRUPO_DO_TEMA[tema];
    if (!g)
        return;
    if (!a.ativos[g])
        throw new ferramentas_1.AvisoFerramenta(`${R.NOME_TEMA[tema]}: o módulo não está ligado no órgão.`);
    if (!a.permitidos.includes(g))
        throw new ferramentas_1.AvisoFerramenta(`${R.NOME_TEMA[tema]}: este perfil do assistente não tem a ferramenta desse módulo.`);
}
async function quadro(c, m) {
    const todos = await (0, ferramentas_1.registrosDo)(c, m);
    let fora = 0;
    const linhas = [];
    for (const x of todos) {
        if ((0, labFontes_1.restrito)(m, x.d) && !c.restrito) {
            fora++;
            continue;
        }
        const _a = (0, panoramaModulos_1.linhaDoRegistro)(m, x.id, x.d, false), _b = panoramaModulos_1.COLUNA_REGISTRO, _fora = _a[_b], l = __rest(_a, [typeof _b === "symbol" ? _b : _b + ""]);
        linhas.push(l);
    }
    return { linhas, fora, cortado: todos.length >= 3000 };
}
const notaFora = (n) => (n ? [`${n} registro(s) com sigilo ou acesso restrito ficaram de fora (o órgão não liberou o uso deles pelo assistente).`] : []);
/** Quem vê o desempenho de todos: quem gere métricas ou a estrutura (o criador tem tudo). Os demais veem a própria linha. */
async function veTodos(c) {
    const v = (await c.db.collection('userOrganizations').doc(`${c.uid}_${c.orgId}`).get()).data();
    return (0, permissions_1.hasOrgPermission)(v, 'manage_metrics') || (0, permissions_1.hasOrgPermission)(v, 'manage_structure');
}
async function montar(c, s, a) {
    exigir(s.sobre, a);
    switch (s.sobre) {
        case 'consultas':
        case 'expedientes':
        case 'parcerias': {
            const q = await quadro(c, s.sobre);
            return { linhas: q.linhas, colData: 'Entrada', notas: [...notaFora(q.fora), ...(q.cortado ? ['Lidos os primeiros 3.000 registros do módulo.'] : [])], link: (0, ferramentas_1.linkAba)(c, ABA[s.sobre]) };
        }
        case 'processo_eletronico': {
            const todos = await (0, ferramentas_1.listarPE)(c);
            let fora = 0;
            const linhas = todos.filter((p) => { if (p.sigilo === 'restrito' && !c.restrito) {
                fora++;
                return false;
            } return true; }).map((p) => ({
                'Número': String(p.numero || ''), 'Assunto': String(p.assunto || ''), 'Situação': labFontes_1.NOME_SITUACAO_PE[p.status] || String(p.status || ''), 'Tipo': String(p.tipo_nome || ''),
                'Fase': String(p.fase_nome || ''), 'Unidade': String(p.unidade_nome || ''), 'Autuação': d10(p.autuado_em), 'Próximo prazo': d10(p.proximo_vencimento),
                'Urgente': p.urgente ? 'Sim' : 'Não', 'Partes': (p.partes_nomes || []).join('; '),
            }));
            return { linhas, colData: 'Autuação', notas: [...notaFora(fora), 'Processos que você vê (até os 1.000 mais recentes).'], link: (0, ferramentas_1.linkPE)(c) };
        }
        case 'fluxo_recursal': {
            const r = await (0, ferramentas_1.pe)(c, { action: 'listarFluxo' });
            const nomeCol = new Map((0, fluxoRecursal_1.configDe)(c.org).colunas.map((x) => [x.id, x.nome]));
            let fora = 0;
            const linhas = (r.casos || []).filter((x) => { if (x.sigilo === 'restrito' && !c.restrito) {
                fora++;
                return false;
            } return true; }).map((x) => ({
                'Número': String(x.numero || ''), 'Assunto': String(x.assunto || ''), 'Coluna': String(nomeCol.get(String(x.coluna)) || x.fase_nome || '(sem coluna)'), 'Fase': String(x.fase_nome || ''),
                'Próximo prazo': d10(x.proximo_vencimento), 'Urgente': x.urgente ? 'Sim' : 'Não',
            }));
            return { linhas, colData: 'Próximo prazo', notas: [...notaFora(fora), 'Casos em andamento no painel.'], link: `/Organization?id=${encodeURIComponent(c.orgId)}&tab=fluxo-recursal-painel` };
        }
        case 'membros': {
            const r = await (0, ferramentas_1.sec)(c, { action: 'estrutura' });
            const unidades = (r.unidades || []).filter((u) => u.ativa !== false);
            // Nunca e-mail: nome, função e lotações.
            const linhas = (r.membros || []).map((m) => {
                const lot = unidades.filter((u) => (u.lotacoes || []).some((l) => l.uid === m.uid));
                return {
                    'Pessoa': String(m.nome || ''), 'Função': String(m.funcao || ''), 'Unidades': lot.map((u) => u.nome).join('; '),
                    'Gestor em': lot.filter((u) => (u.lotacoes || []).some((l) => l.uid === m.uid && l.gestor)).map((u) => u.nome).join('; '),
                };
            }).sort((x, y) => String(x['Pessoa']).localeCompare(String(y['Pessoa'])));
            return { linhas, colData: '', notas: ['Sem e-mails: nome, função e lotações.'], link: (0, ferramentas_1.linkAba)(c, 'info') };
        }
        case 'desempenho': {
            const mods = ['consultas', 'expedientes', 'parcerias'].filter((m) => a.ativos[m] && a.permitidos.includes(m));
            if (!mods.length)
                throw new ferramentas_1.AvisoFerramenta('Desempenho: nenhum dos módulos Consultas, Expedientes e Parcerias está ligado neste perfil e no órgão.');
            let fora = 0;
            const porModulo = [];
            for (const m of mods) {
                const q = await quadro(c, m);
                fora += q.fora;
                // O período do pedido vale sobre a Entrada de cada registro, antes de somar.
                porModulo.push({ modulo: NOME_QUADRO[m], linhas: R.filtrar(q.linhas, Object.assign(Object.assign({}, s), { responsavel: '', situacao: '', texto: '' }), 'Entrada') });
            }
            let linhas = R.desempenho(porModulo, (0, secretaria_1.hojeBrasil)());
            const notas = [...notaFora(fora), `Módulos: ${mods.map((m) => NOME_QUADRO[m]).join(', ')}. Concluído = com data de arquivamento.`];
            if (!(await veTodos(c))) {
                linhas = linhas.filter((l) => String(l['Responsável']) === c.nome);
                notas.push('Você vê só a sua linha: o desempenho de todos é de quem tem a atribuição de métricas ou de estrutura do órgão.');
            }
            return { linhas, colData: '', notas, link: `/Organization?id=${encodeURIComponent(c.orgId)}` };
        }
        case 'ia': {
            // A function da tela recusa quem não configura o Laboratório.
            const uso = await (0, ferramentas_1.chamarTela)(c, (await Promise.resolve().then(() => require('./provedores'))).laboratorioIA, { action: 'uso' });
            const linhas = (uso.linhas || []).map((l) => ({
                'Quando': String(l.em || '').slice(0, 16).replace('T', ' '), 'Pessoa': String(l.nome || ''), 'Finalidade': String(l.finalidade || ''), 'Modelo': String(l.modelo || ''),
                'Custo (R$)': Math.round((Number(l.custo_brl) || 0) * 10000) / 10000, 'Erro': String(l.erro || '').slice(0, 200),
            }));
            return { linhas, colData: 'Quando', notas: [`Chamadas a modelos em ${uso.mes}.`], link: `/Organization?id=${encodeURIComponent(c.orgId)}&tab=admin&secao=laboratorio&aba=uso` };
        }
    }
}
async function pronto(c, s, a) {
    const m = await montar(c, s, a);
    // No desempenho o período já foi aplicado por registro; os demais filtros valem nas linhas somadas.
    const linhas = R.filtrar(m.linhas, s.sobre === 'desempenho' ? Object.assign(Object.assign({}, s), { desde: '', ate: '' }) : s, m.colData);
    return Object.assign(Object.assign({}, m), { linhas, titulo: R.tituloDe(s), grupos: R.grupos(linhas, s, m.colData) });
}
/** A ferramenta `relatorio`: o modelo recebe o resumo; o turno guarda o pedido para a pessoa baixar o arquivo. */
async function consultarRelatorio(c, bruto, a) {
    const s = R.specLimpa(bruto);
    if (!s)
        throw new ferramentas_1.AvisoFerramenta(`Relatório: diga sobre o quê (${R.TEMAS.join(', ')}).`);
    const p = await pronto(c, s, a);
    return { titulo: p.titulo, texto: R.textoResumo(p.titulo, p.linhas, p.grupos, p.notas).slice(0, 6000), link: p.link, relatorio: { titulo: p.titulo, linhas: p.linhas.length, spec: s } };
}
/** O arquivo do relatório, refeito agora com a identidade de quem baixa. Word e PDF voltam em Markdown para o gerador de documentos. */
async function arquivoRelatorio(c, s, formato, a) {
    const p = await pronto(c, s, a);
    const em = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    if (formato === 'csv')
        return { titulo: p.titulo, buffer: Buffer.from(R.csv(p.linhas), 'utf8') };
    if (formato === 'xlsx') {
        const wb = XLSX.utils.book_new();
        for (const x of R.abas(p.titulo, p.linhas, p.grupos, p.notas, em))
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(x.aoa), x.nome);
        return { titulo: p.titulo, buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
    }
    return { titulo: p.titulo, markdown: R.markdown(p.linhas, p.grupos, p.notas, em) };
}
//# sourceMappingURL=relatorios.js.map