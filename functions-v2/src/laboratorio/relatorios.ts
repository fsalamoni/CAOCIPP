import * as XLSX from 'xlsx';
import { hasOrgPermission } from '../shared/permissions';
import { hojeBrasil } from '../shared/secretaria';
import { configDe } from '../shared/fluxoRecursal';
import { linhaDoRegistro, COLUNA_REGISTRO } from '../shared/panoramaModulos';
import { NOME_SITUACAO_PE, restrito as restritoFonte } from '../shared/labFontes';
import { Grupo } from '../shared/labFerramentas';
import * as R from '../shared/labRelatorios';
import { AvisoFerramenta, CtxFerramentas, Quadro, Resultado, chamarTela, linkAba, linkPE, listarPE, pe, registrosDo, sec } from './ferramentas';

/**
 * 6.72: relatórios e planilhas do órgão pelo assistente (docs/LABORATORIO.md).
 *
 * Mesma regra das ferramentas (6.13): cada tema é lido pelo caminho da tela, com a identidade de quem pede; módulo
 * desligado no órgão ou fora do perfil é recusado; registro restrito só entra se o órgão marcou. O turno guarda só o
 * PEDIDO (`RelatorioTurno`): o arquivo é montado de novo, com os dados e os acessos do momento, quando a pessoa baixa.
 */

type Dados = Record<string, any>;
const NOME_QUADRO: Record<Quadro, string> = { consultas: 'Consultas', expedientes: 'Expedientes', parcerias: 'Parcerias' };
const ABA: Record<Quadro, string> = { consultas: 'processes', expedientes: 'expedientes', parcerias: 'parcerias' };
const GRUPO_DO_TEMA: Partial<Record<R.Tema, Grupo>> = {
    consultas: 'consultas', expedientes: 'expedientes', parcerias: 'parcerias', processo_eletronico: 'processo_eletronico', fluxo_recursal: 'fluxo_recursal', membros: 'estrutura',
};
const d10 = (v: unknown) => String(v || '').slice(0, 10);

interface Montado { linhas: R.Linha[]; colData: string; notas: string[]; link: string }
type Acesso = { permitidos: readonly string[]; ativos: Record<string, boolean> };

function exigir(tema: R.Tema, a: Acesso): void {
    const g = GRUPO_DO_TEMA[tema];
    if (!g) return;
    if (!a.ativos[g]) throw new AvisoFerramenta(`${R.NOME_TEMA[tema]}: o módulo não está ligado no órgão.`);
    if (!a.permitidos.includes(g)) throw new AvisoFerramenta(`${R.NOME_TEMA[tema]}: este perfil do assistente não tem a ferramenta desse módulo.`);
}

async function quadro(c: CtxFerramentas, m: Quadro): Promise<{ linhas: R.Linha[]; fora: number; cortado: boolean }> {
    const todos = await registrosDo(c, m);
    let fora = 0;
    const linhas: R.Linha[] = [];
    for (const x of todos) {
        if (restritoFonte(m, x.d) && !c.restrito) { fora++; continue; }
        const { [COLUNA_REGISTRO]: _fora, ...l } = linhaDoRegistro(m, x.id, x.d, false);
        linhas.push(l);
    }
    return { linhas, fora, cortado: todos.length >= 3000 };
}
const notaFora = (n: number) => (n ? [`${n} registro(s) com sigilo ou acesso restrito ficaram de fora (o órgão não liberou o uso deles pelo assistente).`] : []);

/** Quem vê o desempenho de todos: quem gere métricas ou a estrutura (o criador tem tudo). Os demais veem a própria linha. */
async function veTodos(c: CtxFerramentas): Promise<boolean> {
    const v = (await c.db.collection('userOrganizations').doc(`${c.uid}_${c.orgId}`).get()).data();
    return hasOrgPermission(v as any, 'manage_metrics') || hasOrgPermission(v as any, 'manage_structure');
}

async function montar(c: CtxFerramentas, s: R.Spec, a: Acesso): Promise<Montado> {
    exigir(s.sobre, a);
    switch (s.sobre) {
        case 'consultas': case 'expedientes': case 'parcerias': {
            const q = await quadro(c, s.sobre);
            return { linhas: q.linhas, colData: 'Entrada', notas: [...notaFora(q.fora), ...(q.cortado ? ['Lidos os primeiros 3.000 registros do módulo.'] : [])], link: linkAba(c, ABA[s.sobre]) };
        }
        case 'processo_eletronico': {
            const todos = await listarPE(c);
            let fora = 0;
            const linhas = todos.filter((p) => { if (p.sigilo === 'restrito' && !c.restrito) { fora++; return false; } return true; }).map((p): R.Linha => ({
                'Número': String(p.numero || ''), 'Assunto': String(p.assunto || ''), 'Situação': NOME_SITUACAO_PE[p.status] || String(p.status || ''), 'Tipo': String(p.tipo_nome || ''),
                'Fase': String(p.fase_nome || ''), 'Unidade': String(p.unidade_nome || ''), 'Autuação': d10(p.autuado_em), 'Próximo prazo': d10(p.proximo_vencimento),
                'Urgente': p.urgente ? 'Sim' : 'Não', 'Partes': (p.partes_nomes || []).join('; '),
            }));
            return { linhas, colData: 'Autuação', notas: [...notaFora(fora), 'Processos que você vê (até os 1.000 mais recentes).'], link: linkPE(c) };
        }
        case 'fluxo_recursal': {
            const r = await pe(c, { action: 'listarFluxo' });
            const nomeCol = new Map(configDe(c.org).colunas.map((x) => [x.id, x.nome]));
            let fora = 0;
            const linhas = ((r.casos || []) as Dados[]).filter((x) => { if (x.sigilo === 'restrito' && !c.restrito) { fora++; return false; } return true; }).map((x): R.Linha => ({
                'Número': String(x.numero || ''), 'Assunto': String(x.assunto || ''), 'Coluna': String(nomeCol.get(String(x.coluna)) || x.fase_nome || '(sem coluna)'), 'Fase': String(x.fase_nome || ''),
                'Próximo prazo': d10(x.proximo_vencimento), 'Urgente': x.urgente ? 'Sim' : 'Não',
            }));
            return { linhas, colData: 'Próximo prazo', notas: [...notaFora(fora), 'Casos em andamento no painel.'], link: `/Organization?id=${encodeURIComponent(c.orgId)}&tab=fluxo-recursal-painel` };
        }
        case 'membros': {
            const r = await sec(c, { action: 'estrutura' });
            const unidades = ((r.unidades || []) as Dados[]).filter((u) => u.ativa !== false);
            // Nunca e-mail: nome, função e lotações.
            const linhas = ((r.membros || []) as Dados[]).map((m): R.Linha => {
                const lot = unidades.filter((u) => ((u.lotacoes || []) as Dados[]).some((l) => l.uid === m.uid));
                return {
                    'Pessoa': String(m.nome || ''), 'Função': String(m.funcao || ''), 'Unidades': lot.map((u) => u.nome).join('; '),
                    'Gestor em': lot.filter((u) => ((u.lotacoes || []) as Dados[]).some((l) => l.uid === m.uid && l.gestor)).map((u) => u.nome).join('; '),
                };
            }).sort((x, y) => String(x['Pessoa']).localeCompare(String(y['Pessoa'])));
            return { linhas, colData: '', notas: ['Sem e-mails: nome, função e lotações.'], link: linkAba(c, 'info') };
        }
        case 'desempenho': {
            const mods = (['consultas', 'expedientes', 'parcerias'] as Quadro[]).filter((m) => a.ativos[m] && a.permitidos.includes(m));
            if (!mods.length) throw new AvisoFerramenta('Desempenho: nenhum dos módulos Consultas, Expedientes e Parcerias está ligado neste perfil e no órgão.');
            let fora = 0;
            const porModulo: Array<{ modulo: string; linhas: R.Linha[] }> = [];
            for (const m of mods) {
                const q = await quadro(c, m);
                fora += q.fora;
                // O período do pedido vale sobre a Entrada de cada registro, antes de somar.
                porModulo.push({ modulo: NOME_QUADRO[m], linhas: R.filtrar(q.linhas, { ...s, responsavel: '', situacao: '', texto: '' }, 'Entrada') });
            }
            let linhas = R.desempenho(porModulo, hojeBrasil());
            const notas = [...notaFora(fora), `Módulos: ${mods.map((m) => NOME_QUADRO[m]).join(', ')}. Concluído = com data de arquivamento.`];
            if (!(await veTodos(c))) {
                linhas = linhas.filter((l) => String(l['Responsável']) === c.nome);
                notas.push('Você vê só a sua linha: o desempenho de todos é de quem tem a atribuição de métricas ou de estrutura do órgão.');
            }
            return { linhas, colData: '', notas, link: `/Organization?id=${encodeURIComponent(c.orgId)}` };
        }
        case 'ia': {
            // A function da tela recusa quem não configura o Laboratório.
            const uso = await chamarTela(c, (await import('./provedores')).laboratorioIA as never, { action: 'uso' });
            const linhas = ((uso.linhas || []) as Dados[]).map((l): R.Linha => ({
                'Quando': String(l.em || '').slice(0, 16).replace('T', ' '), 'Pessoa': String(l.nome || ''), 'Finalidade': String(l.finalidade || ''), 'Modelo': String(l.modelo || ''),
                'Custo (R$)': Math.round((Number(l.custo_brl) || 0) * 10000) / 10000, 'Erro': String(l.erro || '').slice(0, 200),
            }));
            return { linhas, colData: 'Quando', notas: [`Chamadas a modelos em ${uso.mes}.`], link: `/Organization?id=${encodeURIComponent(c.orgId)}&tab=admin&secao=laboratorio&aba=uso` };
        }
    }
}

export async function pronto(c: CtxFerramentas, s: R.Spec, a: Acesso) {
    const m = await montar(c, s, a);
    // No desempenho o período já foi aplicado por registro; os demais filtros valem nas linhas somadas.
    const linhas = R.filtrar(m.linhas, s.sobre === 'desempenho' ? { ...s, desde: '', ate: '' } : s, m.colData);
    return { ...m, linhas, titulo: R.tituloDe(s), grupos: R.grupos(linhas, s, m.colData) };
}

/** A ferramenta `relatorio`: o modelo recebe o resumo; o turno guarda o pedido para a pessoa baixar o arquivo. */
export async function consultarRelatorio(c: CtxFerramentas, bruto: unknown, a: Acesso): Promise<Resultado & { relatorio: Omit<R.RelatorioTurno, 'id'> }> {
    const s = R.specLimpa(bruto);
    if (!s) throw new AvisoFerramenta(`Relatório: diga sobre o quê (${R.TEMAS.join(', ')}).`);
    const p = await pronto(c, s, a);
    return { titulo: p.titulo, texto: R.textoResumo(p.titulo, p.linhas, p.grupos, p.notas).slice(0, 6000), link: p.link, relatorio: { titulo: p.titulo, linhas: p.linhas.length, spec: s } };
}

/** O arquivo do relatório, refeito agora com a identidade de quem baixa. Word e PDF voltam em Markdown para o gerador de documentos. */
export async function arquivoRelatorio(c: CtxFerramentas, s: R.Spec, formato: R.FormatoRelatorio, a: Acesso): Promise<{ titulo: string; buffer?: Buffer; markdown?: string }> {
    const p = await pronto(c, s, a);
    const em = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    if (formato === 'csv') return { titulo: p.titulo, buffer: Buffer.from(R.csv(p.linhas), 'utf8') };
    if (formato === 'xlsx') {
        const wb = XLSX.utils.book_new();
        for (const x of R.abas(p.titulo, p.linhas, p.grupos, p.notas, em)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(x.aoa), x.nome);
        return { titulo: p.titulo, buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer };
    }
    return { titulo: p.titulo, markdown: R.markdown(p.linhas, p.grupos, p.notas, em) };
}
